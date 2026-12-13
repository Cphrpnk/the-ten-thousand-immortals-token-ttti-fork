mod auctions;
mod conversion;
mod mint;
mod redemption;
mod seizure;
mod state;
mod valuation;

use auctions::{AuctionStatusView, DEFAULT_TTI_AUCTION_DURATION_NS};
use candid::{Nat, Principal};
use conversion::{ConversionQueueEntryView, ConversionRunResult};
use ic_cdk::{init, post_upgrade, pre_upgrade, query, update};
use mint::{MintQuoteView, MintReceipt};
use redemption::RedemptionQueueView;
use seizure::{RevivalQuoteView, SeizureVaultStatsView};
use state::{
    a_free_of, emit_event, ensure_governance, load_state_from_stable, save_state_to_stable,
    seed_default_tti_registry, DefaultRecord, InitArgs, RecoveryReleaseItem, RedemptionReceipt,
    ReserveConfig, SeizedIsAuction, UpgradeArgs, STATE,
};
use tti_math::TTI_CAP_E8S;
use tti_types::{
    AssetKind, AssetRegistryEntry, CanisterHealth, ClientTxKey, LendingRiskContext, ProtocolError,
    ProtocolPhase,
};
use valuation::{
    AcquisitionCoverageView, IntrinsicValuationView, IsValuationView, ReserveExcessView,
};

// ---------- Lifecycle ----------

#[init]
fn init(args: InitArgs) {
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        st.config = ReserveConfig {
            governance: args.governance,
            tti_ledger: args.tti_ledger,
            is_ledger: args.is_ledger,
            dex_core: args.dex_core,
            xrc_canister: args.xrc_canister,
            creator_fee_account: args.creator_fee_account,
            epoch_start_ns: now_ns,
            ..ReserveConfig::default()
        };
        st.tti_auction_duration_ns = DEFAULT_TTI_AUCTION_DURATION_NS;
        st.next_default_id = 1;
        st.next_tti_auction_id = 1;
        st.next_is_auction_id = 1;

        seed_default_tti_registry(&mut st, args.tti_ledger);
        if let Some(assets) = args.core_assets {
            for entry in assets {
                st.asset_registry.insert(entry.asset, entry);
            }
        }
    });
    state::note_oracle_demand();
    valuation::start_timers();
}

#[pre_upgrade]
fn pre_upgrade() {
    save_state_to_stable();
}

#[post_upgrade]
fn post_upgrade(args: Option<UpgradeArgs>) {
    load_state_from_stable();
    if let Some(u) = args {
        STATE.with(|s| {
            let cfg = &mut s.borrow_mut().config;
            if let Some(g) = u.governance {
                cfg.governance = g;
            }
            if let Some(d) = u.dex_core {
                cfg.dex_core = d;
            }
            if let Some(x) = u.xrc_canister {
                cfg.xrc_canister = x;
            }
            if let Some(c) = u.creator_fee_account {
                cfg.creator_fee_account = c;
            }
            if let Some(p) = u.paused {
                cfg.paused = p;
            }
            if let Some(ph) = u.phase {
                cfg.phase = ph;
            }
        });
    }
    state::note_oracle_demand();
    valuation::start_timers();
}

// ---------- Health & Valuation Queries ----------

#[query]
fn health() -> CanisterHealth {
    state::health_snapshot()
}

#[query]
fn get_config() -> ReserveConfig {
    STATE.with(|s| s.borrow().config.clone())
}

#[query]
fn total_minted_e8s() -> Nat {
    STATE.with(|s| s.borrow().config.total_minted_e8s.into())
}

#[query]
fn remaining_mintable_e8s() -> Nat {
    STATE.with(|s| {
        let minted = s.borrow().config.total_minted_e8s;
        TTI_CAP_E8S.saturating_sub(minted).into()
    })
}

#[query]
fn get_intrinsic_b() -> IntrinsicValuationView {
    valuation::get_intrinsic_b()
}

#[query]
fn get_redemption_rate() -> Nat {
    valuation::get_redemption_rate()
}

#[query]
fn get_is_valuations() -> IsValuationView {
    valuation::get_is_valuations()
}

#[query]
fn get_acquisition_coverage() -> AcquisitionCoverageView {
    valuation::get_acquisition_coverage()
}

#[query]
fn get_reserve_excess_e() -> ReserveExcessView {
    valuation::get_reserve_excess_e()
}

#[query]
fn compute_new_loan_headroom(asset: AssetKind) -> Nat {
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| valuation::compute_new_loan_headroom_usd_e8s(&s.borrow(), asset, now_ns).into())
}

#[query]
fn get_lending_risk_context(asset: AssetKind) -> LendingRiskContext {
    valuation::get_lending_risk_context(asset)
}

#[query]
fn get_a_liquid_summary() -> Vec<(AssetKind, Nat, Nat, Nat)> {
    STATE.with(|s| {
        let st = s.borrow();
        AssetKind::NON_TTI
            .iter()
            .map(|a| {
                let liq = st.a_liquid.get(a).copied().unwrap_or(0);
                let free = a_free_of(&st, *a);
                let transit = st.a_transit.get(a).copied().unwrap_or(0);
                (*a, liq.into(), free.into(), transit.into())
            })
            .collect()
    })
}

#[query]
fn get_claimable(owner: Principal, asset: AssetKind) -> Nat {
    STATE.with(|s| {
        s.borrow()
            .claimable
            .get(&(owner, asset))
            .copied()
            .unwrap_or(0)
            .into()
    })
}

#[query]
fn get_audit_events(offset: u64, limit: u64) -> Vec<String> {
    let lim = limit.min(200) as usize;
    state::AUDIT_EVENTS.with(|a| {
        a.borrow()
            .iter()
            .skip(offset as usize)
            .take(lim)
            .cloned()
            .collect()
    })
}

#[update]
async fn refresh_valuation() -> Result<IntrinsicValuationView, ProtocolError> {
    // Governance recovery path; user flows use `ensure_oracle` and fetch only stale assets.
    let caller = ic_cdk::api::msg_caller();
    STATE.with(|s| state::ensure_governance(&s.borrow(), caller))?;
    valuation::refresh_all_xrc_and_snapshot().await?;
    Ok(valuation::get_intrinsic_b())
}

/// Automatic quote/user-flow wake-up.  An empty vector refreshes the active set; otherwise only
/// the requested assets are considered.
#[update]
async fn ensure_oracle(assets: Vec<AssetKind>) -> Result<(), ProtocolError> {
    let list = if assets.is_empty() {
        STATE.with(|s| valuation::active_xrc_assets(&s.borrow()))
    } else {
        assets
    };
    valuation::ensure_xrc_fresh_for(&list).await
}

// ---------- Primary Minting (§4) ----------

#[query]
fn get_mint_quote(
    q_tti: Nat,
    reserve_asset: AssetKind,
    liquidity_asset_a: AssetKind,
    liquidity_asset_b: AssetKind,
) -> Result<MintQuoteView, ProtocolError> {
    mint::get_mint_quote(q_tti, reserve_asset, liquidity_asset_a, liquidity_asset_b)
}

#[update]
async fn mint_tti_pooled_path_a(
    reserve_asset: AssetKind,
    pool_counter_asset: AssetKind,
    q_tti: Nat,
    tx_key: ClientTxKey,
) -> Result<MintReceipt, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    mint::mint_tti_pooled_path_a(caller, reserve_asset, pool_counter_asset, q_tti, tx_key).await
}

#[update]
async fn mint_tti_unpooled_path_b(
    reserve_asset: AssetKind,
    liq_asset_a: AssetKind,
    liq_asset_b: AssetKind,
    q_tti: Nat,
    tx_key: ClientTxKey,
) -> Result<MintReceipt, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    mint::mint_tti_unpooled_path_b(
        caller,
        reserve_asset,
        liq_asset_a,
        liq_asset_b,
        q_tti,
        tx_key,
    )
    .await
}

// ---------- Deferred Conversion (§5.2b, §16.4) ----------

#[query]
fn get_conversion_queue() -> Vec<ConversionQueueEntryView> {
    conversion::get_conversion_queue()
}

#[update]
async fn run_deferred_conversion() -> Result<Vec<ConversionRunResult>, ProtocolError> {
    conversion::run_deferred_conversion().await
}

// ---------- Three-Tier Redemption & Claims (§5.3, §5.4, §16.5) ----------

#[query]
fn get_redemption_queue() -> RedemptionQueueView {
    redemption::get_redemption_queue()
}

#[query]
fn get_redemption_receipt(id: String) -> Option<RedemptionReceipt> {
    STATE.with(|s| s.borrow().redemptions.get(&id).cloned())
}

#[update]
async fn redeem_tti(
    amount_tti: Nat,
    payout_asset: AssetKind,
    tx_key: ClientTxKey,
) -> Result<RedemptionReceipt, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    redemption::redeem_tti(caller, amount_tti, payout_asset, tx_key).await
}

#[update]
async fn process_redemption_queue(max_entries: u64) -> Result<u64, ProtocolError> {
    redemption::process_redemption_queue(max_entries).await
}

#[update]
async fn retry_claim(asset: AssetKind) -> Result<Nat, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    redemption::retry_claim(caller, asset).await
}

#[update]
async fn fund_redemption_fee_buffer(asset: AssetKind, amount: Nat) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    redemption::fund_redemption_fee_buffer(caller, asset, amount).await
}

// ---------- Seizure Sub-Vaults, Auto-Recovery & Lazy Revival (§10, §16.6, §16.7) ----------

#[query]
fn get_seizure_vault_stats() -> SeizureVaultStatsView {
    seizure::get_seizure_vault_stats()
}

#[query]
fn list_borrower_defaults() -> Vec<DefaultRecord> {
    seizure::list_borrower_defaults()
}

#[query]
fn get_borrower_revival_quote(
    default_id: u64,
    fraction_scaled: Nat,
) -> Result<RevivalQuoteView, ProtocolError> {
    seizure::get_borrower_revival_quote(default_id, fraction_scaled)
}

#[update]
async fn revive_defaulted_position(
    default_id: u64,
    fraction_scaled: Nat,
    max_pay: Nat,
) -> Result<RevivalQuoteView, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    seizure::revive_defaulted_position(caller, default_id, fraction_scaled, max_pay).await
}

#[update]
async fn resolve_revival(default_id: u64) -> Result<Option<RevivalQuoteView>, ProtocolError> {
    seizure::resolve_revival(default_id).await
}

#[update]
async fn pop_expired_defaults_fifo(max_steps: u64) -> u64 {
    let now_ns = ic_cdk::api::time();
    let cur_ep = STATE.with(|s| seizure::current_epoch(&s.borrow(), now_ns));
    seizure::pop_expired_defaults_fifo_and_sync(cur_ep, max_steps.clamp(1, 256) as usize).await
        as u64
}

#[update]
async fn record_guarantor_recovery(
    closed_ep: u64,
    delivered: Vec<(AssetKind, Nat)>,
) -> Result<Vec<RecoveryReleaseItem>, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    seizure::record_guarantor_recovery(caller, closed_ep, delivered).await
}

#[update]
#[allow(clippy::too_many_arguments)]
fn reserve_seize_on_default(
    loan_id: u64,
    borrower: Principal,
    guarantor: Option<Principal>,
    debt_asset: AssetKind,
    retained_collateral: Vec<(AssetKind, Nat)>,
    debt_gap_usd_e8s: Nat,
    seize_borrower_is_for_fee: Nat,
    seize_is_for_deficit: Nat,
    seizure_epoch: u64,
) -> Result<u64, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    seizure::reserve_seize_on_default(
        caller,
        loan_id,
        borrower,
        guarantor,
        debt_asset,
        retained_collateral,
        debt_gap_usd_e8s,
        seize_borrower_is_for_fee,
        seize_is_for_deficit,
        seizure_epoch,
    )
}

// ---------- Lending Custody & Cross-Machine Hooks (§10.4, §12, I-21) ----------

#[update]
#[allow(clippy::too_many_arguments)]
async fn disburse_loan_from_reserve(
    loan_id: u64,
    borrower: Principal,
    asset: AssetKind,
    amount: Nat,
    principal_usd_e8s: Nat,
    tti_locked_e8s: Nat,
    enforce_headroom: bool,
) -> Result<Nat, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    redemption::disburse_loan_from_reserve(
        caller,
        loan_id,
        borrower,
        asset,
        amount,
        principal_usd_e8s,
        tti_locked_e8s,
        enforce_headroom,
    )
    .await
}

#[update]
fn credit_loan_repayment_to_reserve(
    loan_id: u64,
    asset: AssetKind,
    amount: Nat,
    new_tti_locked_e8s: Nat,
    new_principal_usd_e8s: Nat,
    active: bool,
) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    redemption::credit_loan_repayment_to_reserve(
        caller,
        loan_id,
        asset,
        amount,
        new_tti_locked_e8s,
        new_principal_usd_e8s,
        active,
    )
}

#[update]
fn sync_loan_lock(
    loan_id: u64,
    tti_e8s: Nat,
    principal_usd_e8s: Nat,
    active: bool,
) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    valuation::sync_loan_lock(caller, loan_id, tti_e8s, principal_usd_e8s, active)
}

#[update]
fn lock_is_for_machine(
    owner: Principal,
    amount_is: Nat,
    exposure_add_usd_e8s: Nat,
) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    valuation::lock_is_for_machine(caller, owner, amount_is, exposure_add_usd_e8s)
}

#[update]
fn unlock_is_for_machine(
    owner: Principal,
    amount_is: Nat,
    exposure_sub_usd_e8s: Nat,
) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    valuation::unlock_is_for_machine(caller, owner, amount_is, exposure_sub_usd_e8s)
}

// ---------- Phase-2 Returned-TTI & Phase-3 Seized-IS Auctions (§11) ----------

#[query]
fn get_auction_status(auction_id: u64) -> Result<AuctionStatusView, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    auctions::get_auction_status(caller, auction_id)
}

#[query]
fn list_returned_tti_auctions(limit: u64) -> Vec<AuctionStatusView> {
    let caller = ic_cdk::api::msg_caller();
    auctions::list_auctions(caller, limit)
}

#[update]
fn open_returned_tti_auction() -> Result<u64, ProtocolError> {
    auctions::open_returned_tti_auction()
}

#[update]
async fn place_sealed_bid(
    auction_id: u64,
    qty_tti: Nat,
    price_usd_e8s: Nat,
    deposit_asset: AssetKind,
    deposit_amount: Nat,
) -> Result<u64, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    auctions::place_sealed_bid(
        caller,
        auction_id,
        qty_tti,
        price_usd_e8s,
        deposit_asset,
        deposit_amount,
    )
    .await
}

#[update]
async fn withdraw_bid_deposit(auction_id: u64, bid_id: u64) -> Result<Nat, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    auctions::withdraw_bid_deposit(caller, auction_id, bid_id).await
}

#[update]
async fn settle_auction(auction_id: u64) -> Result<u64, ProtocolError> {
    auctions::settle_auction(auction_id).await
}

#[query]
fn get_seized_is_auction(auction_id: u64) -> Result<SeizedIsAuction, ProtocolError> {
    auctions::get_seized_is_auction(auction_id)
}

#[query]
fn list_seized_is_auctions() -> Vec<SeizedIsAuction> {
    auctions::list_seized_is_auctions()
}

#[update]
fn open_seized_is_auction(amount_is: Nat, duration_ns: Option<u64>) -> Result<u64, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    auctions::open_seized_is_auction(caller, amount_is, duration_ns)
}

#[update]
async fn bid_seized_is_auction(
    auction_id: u64,
    bid_asset: AssetKind,
    bid_amount: Nat,
) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    auctions::bid_seized_is_auction(caller, auction_id, bid_asset, bid_amount).await
}

#[update]
async fn settle_seized_is_auction(auction_id: u64) -> Result<(), ProtocolError> {
    auctions::settle_seized_is_auction(auction_id).await
}

// ---------- Governance Controls ----------

#[update]
fn set_paused(paused: bool) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_governance(&st, caller)?;
        st.config.paused = paused;
        emit_event(format!("PausedSet({paused})"));
        Ok(())
    })
}

#[update]
fn set_phase(phase: ProtocolPhase) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_governance(&st, caller)?;
        st.config.phase = phase;
        if phase >= ProtocolPhase::Phase3Credit {
            st.config.lending_enabled = true;
        }
        emit_event(format!("PhaseSet({phase:?})"));
        Ok(())
    })
}

#[update]
fn set_lending_core(lending_core: Principal) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_governance(&st, caller)?;
        st.config.lending_core = Some(lending_core);
        emit_event(format!("LendingCoreSet({lending_core})"));
        Ok(())
    })
}

#[update]
fn set_lending_enabled(enabled: bool) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_governance(&st, caller)?;
        st.config.lending_enabled = enabled;
        emit_event(format!("LendingEnabledSet({enabled})"));
        Ok(())
    })
}

#[update]
fn register_core_asset(entry: AssetRegistryEntry) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_governance(&st, caller)?;
        st.asset_registry.insert(entry.asset, entry);
        Ok(())
    })
}

#[update]
fn register_machine(
    machine_id: Principal,
    name: String,
    exposure_cap_bps: u64,
) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    valuation::register_machine(caller, machine_id, name, exposure_cap_bps as u128)
}

#[update]
fn set_tti_auction_duration_ns(duration_ns: u64) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_governance(&st, caller)?;
        st.tti_auction_duration_ns = duration_ns;
        Ok(())
    })
}

#[update]
fn set_xrc_max_age_ns(max_age_ns: u64) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_governance(&st, caller)?;
        st.config.xrc_max_age_ns = max_age_ns;
        Ok(())
    })
}

#[update]
fn governance_toggle_auto_convert(enabled: bool) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    conversion::governance_toggle_auto_convert(caller, enabled)
}

ic_cdk::export_candid!();
