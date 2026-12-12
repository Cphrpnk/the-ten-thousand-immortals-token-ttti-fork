mod bootstrap;
mod epochs;
mod escrow;
mod pools;
mod ppl;
mod quarantine;
mod router;
mod state;
mod test_ckusdc_faucet;
mod test_icp_faucet;
mod xrc;
mod zap;

use candid::{CandidType, Nat, Principal};
use ic_cdk::{init, post_upgrade, pre_upgrade, query, update};
use serde::{Deserialize, Serialize};
use tti_math::E8S_PER_UNIT;
use tti_types::{
    AssetKind, AssetRegistryEntry, CanisterHealth, ClientTxKey, CorePoolView, DexValuationSnapshot,
    EscrowAsset, EscrowBalance, FeeRoutingMode, ObligationLockKey, OutZapMode, PoolPair,
    ProtocolError, ProtocolPhase, QuarantineStatus,
};

use bootstrap::BootstrapStatusView;
use epochs::AutoCompoundPositionView;
use ppl::PplStatusView;
use state::{
    ensure_governance, ensure_not_paused, load_state_from_stable, save_state_to_stable,
    seed_default_tti_registry, CachedXrcRate, ClosedEpochRecord, DexConfig, FeeStats, InitArgs,
    SatellitePool, UpgradeArgs, STATE,
};

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct GlobalIsMetadata {
    pub is_ledger: Principal,
    pub committed_total_is: Nat,
    pub v_is_market_usd_e8s: Nat,
    pub ppl_is_balance: Nat,
    pub auto_compound_is_balance: Nat,
    pub current_epoch: u64,
    pub epoch_duration_ns: u64,
    pub live_pools_count: u64,
}

#[init]
fn init(args: InitArgs) {
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        st.config = DexConfig {
            governance: args.governance,
            is_ledger: args.is_ledger,
            tti_ledger: args.tti_ledger,
            reserve_core: args.reserve_core,
            xrc_canister: args.xrc_canister,
            creator_fee_account: args.creator_fee_account.unwrap_or(args.governance),
            ..DexConfig::default()
        };
        st.epochs.epoch_start_ns = now_ns;
        st.epochs.last_total_update_ns = now_ns;
        seed_default_tti_registry(&mut st, args.tti_ledger);
        if let Some(entries) = args.core_assets {
            for e in entries {
                st.asset_registry.insert(e.asset, e);
            }
        }
    });
    state::note_oracle_demand();
    xrc::start_timers();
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
            if let Some(r) = u.reserve_core {
                cfg.reserve_core = Some(r);
            }
            if let Some(x) = u.xrc_canister {
                cfg.xrc_canister = x;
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
    xrc::start_timers();
}

// ---------- Queries ----------

#[query]
fn health() -> CanisterHealth {
    state::health_snapshot()
}

#[query]
fn get_config() -> DexConfig {
    STATE.with(|s| s.borrow().config.clone())
}

#[query]
fn get_asset_registry() -> Vec<AssetRegistryEntry> {
    STATE.with(|s| s.borrow().asset_registry.values().cloned().collect())
}

#[query]
fn get_test_icp_faucet_status() -> test_icp_faucet::TestIcpFaucetStatus {
    test_icp_faucet::status_for(ic_cdk::api::msg_caller())
}

#[query]
fn get_test_ckusdc_faucet_status() -> test_ckusdc_faucet::TestCkusdcFaucetStatus {
    test_ckusdc_faucet::status_for(ic_cdk::api::msg_caller())
}

#[query]
fn get_escrow_balance(owner: Principal, asset: AssetKind) -> EscrowBalance {
    escrow::balance_of(owner, asset)
}

#[query]
fn get_is_escrow_balance(owner: Principal) -> EscrowBalance {
    STATE.with(|s| {
        s.borrow()
            .is_escrow
            .get(&owner)
            .cloned()
            .unwrap_or_default()
    })
}

#[query]
fn get_claimable_balance(owner: Principal, asset: EscrowAsset) -> Nat {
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
fn get_global_is_metadata() -> GlobalIsMetadata {
    STATE.with(|s| {
        let st = s.borrow();
        let v_is = zap::compute_v_is_market_usd_e8s(&st).unwrap_or(tti_math::GENESIS_IS_USD_E8S);
        GlobalIsMetadata {
            is_ledger: st.config.is_ledger,
            committed_total_is: st.config.committed_total_is.into(),
            v_is_market_usd_e8s: v_is.into(),
            ppl_is_balance: st.ppl_is_balance.into(),
            auto_compound_is_balance: st.auto_compound.total_is.into(),
            current_epoch: st.epochs.current_epoch,
            epoch_duration_ns: st.config.epoch_duration_ns,
            live_pools_count: st.pools.len() as u64,
        }
    })
}

#[query]
fn list_live_core_is_pools() -> Vec<CorePoolView> {
    pools::list_live_core_is_pools()
}

#[query]
fn list_dormant_whitelisted_pairs() -> Vec<PoolPair> {
    pools::list_dormant_whitelisted_pairs()
}

#[query]
fn get_bootstrap_status(pair: PoolPair) -> Result<BootstrapStatusView, ProtocolError> {
    bootstrap::get_bootstrap_status(pair)
}

#[query]
fn list_satellite_pools() -> Vec<SatellitePool> {
    pools::list_satellite_pools()
}

#[query]
fn get_pool_weights_and_twaps() -> Vec<CorePoolView> {
    pools::list_live_core_is_pools()
}

#[query]
fn get_pool_quarantine_status(pair: PoolPair) -> Result<QuarantineStatus, ProtocolError> {
    quarantine::get_pool_quarantine_status(pair)
}

#[query]
fn get_xrc_prices() -> Vec<(AssetKind, CachedXrcRate)> {
    STATE.with(|s| {
        s.borrow()
            .xrc_cache
            .iter()
            .map(|(a, r)| (*a, r.clone()))
            .collect()
    })
}

#[query]
fn get_dex_valuation_snapshot() -> DexValuationSnapshot {
    let pools = pools::list_live_core_is_pools();
    STATE.with(|s| {
        let st = s.borrow();
        let xrc_prices_usd_e8s = st
            .xrc_cache
            .iter()
            .map(|(a, r)| (*a, Nat::from(r.price_usd_e8s), r.fetched_at_ns))
            .collect();
        DexValuationSnapshot {
            committed_total_is: st.config.committed_total_is.into(),
            total_is_supply: st.config.committed_total_is.into(),
            ppl_is_balance: st.ppl_is_balance.into(),
            auto_compound_is_balance: st.auto_compound.total_is.into(),
            current_epoch: st.epochs.current_epoch,
            p_bar_tti_usd_e8s: xrc::consolidated_p_bar_tti_usd_e8s(&st).map(Nat::from),
            twap_tti_24h_usd_e8s: xrc::avg_24h_p_bar_tti_usd_e8s(&st).map(Nat::from),
            pools,
            xrc_prices_usd_e8s,
        }
    })
}

#[query]
fn quote_max_conversion_slice(
    asset_in: AssetKind,
    max_impact_bps: u64,
) -> Result<(Nat, Nat), ProtocolError> {
    pools::quote_max_conversion_slice(asset_in, max_impact_bps)
}

#[query]
fn get_auto_compound_position(owner: Principal) -> AutoCompoundPositionView {
    epochs::get_auto_compound_position(owner)
}

#[query]
fn get_closed_epoch_proof(epoch: u64) -> Result<ClosedEpochRecord, ProtocolError> {
    epochs::get_closed_epoch_proof(epoch)
}

#[query]
fn get_fee_split_stats() -> FeeStats {
    epochs::get_fee_split_stats()
}

#[query]
fn get_ppl_status() -> PplStatusView {
    ppl::get_ppl_status()
}

#[query]
fn get_audit_events() -> Vec<String> {
    state::AUDIT_EVENTS.with(|a| a.borrow().iter().cloned().collect())
}

// ---------- Escrow & Clearinghouse Updates ----------

#[update]
async fn deposit(asset: AssetKind, amount: Nat, tx_key: ClientTxKey) -> Result<Nat, ProtocolError> {
    escrow::deposit(ic_cdk::api::msg_caller(), asset, amount, tx_key).await
}

#[update]
async fn withdraw(
    asset: AssetKind,
    amount: Nat,
    tx_key: ClientTxKey,
) -> Result<Nat, ProtocolError> {
    escrow::withdraw(ic_cdk::api::msg_caller(), asset, amount, tx_key).await
}

#[update]
async fn deposit_is(amount: Nat, tx_key: ClientTxKey) -> Result<Nat, ProtocolError> {
    escrow::deposit_is(ic_cdk::api::msg_caller(), amount, tx_key).await
}

#[update]
async fn withdraw_is(amount: Nat, tx_key: ClientTxKey) -> Result<Nat, ProtocolError> {
    escrow::withdraw_is(ic_cdk::api::msg_caller(), amount, tx_key).await
}

#[update]
async fn retry_claim_internal_subaccount(asset: EscrowAsset) -> Result<Nat, ProtocolError> {
    escrow::retry_claim_internal_subaccount(ic_cdk::api::msg_caller(), asset).await
}

#[update]
fn lock_for_obligation(
    key: ObligationLockKey,
    owner: Principal,
    asset: AssetKind,
    amount: Nat,
) -> Result<(), ProtocolError> {
    let amt: u128 = amount
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("lock amount overflow".into()))?;
    escrow::lock_for_obligation(ic_cdk::api::msg_caller(), key, owner, asset, amt)
}

#[update]
fn unlock_obligation(key: ObligationLockKey) -> Result<(), ProtocolError> {
    escrow::unlock_obligation(ic_cdk::api::msg_caller(), key)
}

#[update]
fn settle_obligation(
    key: ObligationLockKey,
    recipient: Principal,
    debit_amount: Nat,
) -> Result<(), ProtocolError> {
    let amt: u128 = debit_amount
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("debit_amount overflow".into()))?;
    escrow::settle_obligation(ic_cdk::api::msg_caller(), key, recipient, amt)
}

// ---------- Bootstrapping Vault & Core Pools / Zaps ----------

#[update]
async fn pledge_bootstrap_pool(
    pair: PoolPair,
    amount_a: Nat,
    amount_b: Nat,
    tx_key: ClientTxKey,
) -> Result<BootstrapStatusView, ProtocolError> {
    bootstrap::pledge_bootstrap_pool(ic_cdk::api::msg_caller(), pair, amount_a, amount_b, tx_key)
        .await
}

#[update]
fn withdraw_bootstrap_pledge(
    pair: PoolPair,
    asset: AssetKind,
    amount: Nat,
) -> Result<BootstrapStatusView, ProtocolError> {
    bootstrap::withdraw_bootstrap_pledge(ic_cdk::api::msg_caller(), pair, asset, amount)
}

#[update]
async fn finalize_bootstrap_pool(pair: PoolPair) -> Result<BootstrapStatusView, ProtocolError> {
    bootstrap::finalize_bootstrap_pool(ic_cdk::api::msg_caller(), pair).await
}

#[update]
fn swap_exact_in_core(
    asset_in: AssetKind,
    asset_out: AssetKind,
    amount_in: Nat,
    min_out: Nat,
    tx_key: ClientTxKey,
) -> Result<Nat, ProtocolError> {
    pools::swap_exact_in_core(
        ic_cdk::api::msg_caller(),
        asset_in,
        asset_out,
        amount_in,
        min_out,
        tx_key,
    )
}

#[update]
fn swap_exact_out_core(
    asset_in: AssetKind,
    asset_out: AssetKind,
    amount_out: Nat,
    max_in: Nat,
    tx_key: ClientTxKey,
) -> Result<Nat, ProtocolError> {
    pools::swap_exact_out_core(
        ic_cdk::api::msg_caller(),
        asset_in,
        asset_out,
        amount_out,
        max_in,
        tx_key,
    )
}

#[update]
async fn mint_is_with_5050_netted_zap(
    asset_a: AssetKind,
    asset_b: AssetKind,
    amount_a: Nat,
    amount_b: Nat,
    min_is_out: Nat,
    tx_key: ClientTxKey,
) -> Result<Nat, ProtocolError> {
    zap::mint_is_with_5050_netted_zap(
        ic_cdk::api::msg_caller(),
        asset_a,
        asset_b,
        amount_a,
        amount_b,
        min_is_out,
        tx_key,
    )
    .await
}

#[update]
async fn burn_global_is(
    amount_is: Nat,
    mode: OutZapMode,
    tx_key: ClientTxKey,
) -> Result<Vec<(AssetKind, Nat)>, ProtocolError> {
    zap::burn_global_is(ic_cdk::api::msg_caller(), amount_is, mode, tx_key).await
}

#[update]
fn create_satellite_pool(token_a: Principal, token_b: Principal) -> Result<u64, ProtocolError> {
    pools::create_satellite_pool(ic_cdk::api::msg_caller(), token_a, token_b)
}

#[update]
async fn add_satellite_liquidity(
    pool_id: u64,
    amount_a: Nat,
    amount_b: Nat,
) -> Result<Nat, ProtocolError> {
    pools::add_satellite_liquidity(ic_cdk::api::msg_caller(), pool_id, amount_a, amount_b).await
}

#[update]
async fn remove_satellite_liquidity(
    pool_id: u64,
    shares: Nat,
) -> Result<(Nat, Nat), ProtocolError> {
    pools::remove_satellite_liquidity(ic_cdk::api::msg_caller(), pool_id, shares).await
}

#[update]
async fn swap_satellite_exact_in(
    pool_id: u64,
    token_in: Principal,
    amount_in: Nat,
    min_out: Nat,
) -> Result<Nat, ProtocolError> {
    pools::swap_satellite_exact_in(
        ic_cdk::api::msg_caller(),
        pool_id,
        token_in,
        amount_in,
        min_out,
    )
    .await
}

// ---------- Reserve-Core Authorized Cross-Canister Hooks ----------

#[update]
async fn reserve_swap_exact_in(
    asset_in: AssetKind,
    amount_in: Nat,
    asset_out: AssetKind,
    min_out: Nat,
    max_impact_bps: u64,
    memo: Vec<u8>,
) -> Result<Nat, ProtocolError> {
    pools::reserve_swap_exact_in(
        ic_cdk::api::msg_caller(),
        asset_in,
        amount_in,
        asset_out,
        min_out,
        max_impact_bps,
        memo,
    )
    .await
}

#[update]
async fn reserve_swap_exact_out(
    asset_in: AssetKind,
    max_in: Nat,
    asset_out: AssetKind,
    amount_out: Nat,
    memo: Vec<u8>,
) -> Result<(Nat, Nat), ProtocolError> {
    pools::reserve_swap_exact_out(
        ic_cdk::api::msg_caller(),
        asset_in,
        max_in,
        asset_out,
        amount_out,
        memo,
    )
    .await
}

#[update]
async fn reserve_mint_is_for_user(
    recipient: Principal,
    asset_a: AssetKind,
    asset_b: AssetKind,
    amt_a: Nat,
    amt_b: Nat,
    directed_only: bool,
    memo: Vec<u8>,
) -> Result<Nat, ProtocolError> {
    zap::reserve_mint_is_for_user(
        ic_cdk::api::msg_caller(),
        recipient,
        asset_a,
        asset_b,
        amt_a,
        amt_b,
        directed_only,
        memo,
    )
    .await
}

#[update]
async fn reserve_recover_tti(amount_tti: Nat, memo: Vec<u8>) -> Result<Nat, ProtocolError> {
    zap::reserve_recover_tti(ic_cdk::api::msg_caller(), amount_tti, memo).await
}

#[update]
async fn burn_reserve_is_in_kind(
    from_subaccount: Option<[u8; 32]>,
    amount_is: Nat,
    memo: Vec<u8>,
) -> Result<Vec<(AssetKind, Nat)>, ProtocolError> {
    zap::burn_reserve_is_in_kind(ic_cdk::api::msg_caller(), from_subaccount, amount_is, memo).await
}

// ---------- Epoch Engine, Fee Claims, PPL & Router ----------

#[update]
fn set_fee_routing_mode(mode: FeeRoutingMode) -> Result<(), ProtocolError> {
    epochs::set_fee_routing_mode(ic_cdk::api::msg_caller(), mode)
}

#[update]
async fn withdraw_auto_compound_is(shares: Nat) -> Result<Nat, ProtocolError> {
    epochs::withdraw_auto_compound_is(ic_cdk::api::msg_caller(), shares).await
}

#[update]
fn claim_fee_basket() -> Result<Vec<(AssetKind, Nat)>, ProtocolError> {
    epochs::claim_fee_basket(ic_cdk::api::msg_caller())
}

#[update]
fn claim_fees_as(
    target_asset: AssetKind,
    min_total_out: Nat,
) -> Result<Vec<(AssetKind, Nat)>, ProtocolError> {
    epochs::claim_fees_as(ic_cdk::api::msg_caller(), target_asset, min_total_out)
}

#[update]
async fn claim_creator_fees(tx_key: ClientTxKey) -> Result<Vec<(AssetKind, Nat)>, ProtocolError> {
    epochs::claim_creator_fees(ic_cdk::api::msg_caller(), tx_key).await
}

#[update]
async fn sync_epochs_and_route() -> Result<u64, ProtocolError> {
    epochs::on_epoch_timer().await
}

#[update]
async fn refresh_xrc_now() -> Result<(), ProtocolError> {
    // Governance recovery path.  It forces all five assets because tests and depeg drills change
    // the mock rate while the cache is still inside its normal freshness window.  User flows use
    // `ensure_oracle`, which only fetches stale assets.
    let caller = ic_cdk::api::msg_caller();
    STATE.with(|s| state::ensure_governance(&s.borrow(), caller))?;
    xrc::refresh_all_xrc().await
}

/// Automatic quote/user-flow wake-up.  An empty vector refreshes the active set; otherwise only
/// the requested assets are considered.
#[update]
async fn ensure_oracle(assets: Vec<AssetKind>) -> Result<(), ProtocolError> {
    xrc::ensure_oracle_for(assets).await
}

// TEMPORARY test-only faucet. Remove this endpoint and `test_icp_faucet` after
// mainnet/canary testing.
#[update]
async fn claim_test_icp() -> Result<Nat, ProtocolError> {
    test_icp_faucet::claim(ic_cdk::api::msg_caller()).await
}

#[update]
async fn claim_test_ckusdc() -> Result<Nat, ProtocolError> {
    test_ckusdc_faucet::claim(ic_cdk::api::msg_caller()).await
}

#[update]
fn attempt_burn_or_transfer_ppl_is() -> Result<(), ProtocolError> {
    ppl::reject_ppl_transfer_or_burn(ic_cdk::api::msg_caller())
}

#[update]
fn set_guarantor_impairment(guarantor: Principal, impaired: bool) -> Result<(), ProtocolError> {
    epochs::set_guarantor_impairment(ic_cdk::api::msg_caller(), guarantor, impaired)
}

#[update]
fn credit_recovery_interest(
    guarantor: Principal,
    asset: AssetKind,
    amount: Nat,
) -> Result<(), ProtocolError> {
    let amt: u128 = amount
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("interest amount overflow".into()))?;
    epochs::credit_recovery_interest(ic_cdk::api::msg_caller(), guarantor, asset, amt)
}

// ---------- Governance Setters ----------

#[update]
fn set_paused(paused: bool) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_governance(&st, caller)?;
        st.config.paused = paused;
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
        Ok(())
    })
}

#[update]
fn set_reserve_core(reserve_core: Principal) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_governance(&st, caller)?;
        st.config.reserve_core = Some(reserve_core);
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
        Ok(())
    })
}

#[update]
fn set_creator_fee_account(account: Principal) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_governance(&st, caller)?;
        st.config.creator_fee_account = account;
        Ok(())
    })
}

#[update]
fn register_core_asset(entry: AssetRegistryEntry) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_governance(&st, caller)?;
        if !st.asset_registry.contains_key(&entry.asset)
            && st.asset_registry.len() >= tti_math::MAX_CORE_ASSETS
        {
            return Err(ProtocolError::CapReached(format!(
                "MAX_CORE_ASSETS ({}) reached",
                tti_math::MAX_CORE_ASSETS
            )));
        }
        st.asset_registry.insert(entry.asset, entry);
        Ok(())
    })
}

#[update]
fn whitelist_extra_asset(machine_or_token: Principal) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_governance(&st, caller)?;
        ensure_not_paused(&st)?;
        st.whitelisted_extra_assets.insert(machine_or_token);
        Ok(())
    })
}

#[update]
fn set_quarantine_status(
    pair: PoolPair,
    quarantine: QuarantineStatus,
) -> Result<(), ProtocolError> {
    quarantine::set_quarantine_status(ic_cdk::api::msg_caller(), pair, quarantine)
}

#[update]
fn announce_pair_delisting(pair: PoolPair) -> Result<u64, ProtocolError> {
    quarantine::announce_pair_delisting(ic_cdk::api::msg_caller(), pair)
}

#[update]
fn execute_pair_delisting(pair: PoolPair) -> Result<(), ProtocolError> {
    quarantine::execute_pair_delisting(ic_cdk::api::msg_caller(), pair)
}

#[update]
fn claim_delisted_pool(pair: PoolPair) -> Result<(Nat, Nat), ProtocolError> {
    let (a, b) = quarantine::claim_delisted_pool(ic_cdk::api::msg_caller(), pair)?;
    Ok((a.into(), b.into()))
}

#[update]
fn set_auto_compound_enabled(enabled: bool) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_governance(&st, caller)?;
        st.config.auto_compound_enabled = enabled;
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
        Ok(())
    })
}

#[update]
fn set_epoch_duration_ns(epoch_duration_ns: u64) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    if !(300_000_000_000..=86_400_000_000_000).contains(&epoch_duration_ns) {
        return Err(ProtocolError::InvalidInput(
            "D-05 epoch duration bound is [5 min, 24 h]".into(),
        ));
    }
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_governance(&st, caller)?;
        st.config.epoch_duration_ns = epoch_duration_ns;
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

#[allow(dead_code)]
const _SCALE_CHECK: u128 = E8S_PER_UNIT;

ic_cdk::export_candid!();
