mod interest;
mod loans;
mod machine;
mod state;

use candid::{Nat, Principal};
use ic_cdk::{init, post_upgrade, pre_upgrade, query, update};
use loans::{GuarantorStatusView, LoanHealthView};
use machine::{MachineStatusView, SelfFinancedQuoteView};
use state::{
    emit_event, ensure_governance, ensure_phase3_and_unpaused, health_snapshot,
    load_state_from_stable, save_state_to_stable, InitArgs, LendingConfig, LoanRecord, UpgradeArgs,
    STATE,
};
use std::time::Duration;
use tti_types::{
    AssetKind, AssetRegistryEntry, CanisterHealth, ClientTxKey, ProtocolError, ProtocolPhase,
};

fn start_timers() {
    ic_cdk_timers::set_timer_interval(Duration::from_secs(60), || async {
        let active = STATE.with(|s| ensure_phase3_and_unpaused(&s.borrow()).is_ok());
        if !active {
            return;
        }
        let _ = loans::process_guarantor_exit_queue(10).await;
        let _ = machine::process_machine_exit_queue(10).await;
        let loan_ids: Vec<u64> = STATE.with(|s| {
            s.borrow()
                .loans
                .iter()
                .filter(|(_, l)| {
                    matches!(
                        l.status,
                        state::LoanStatus::Active | state::LoanStatus::YellowZoneMarginCall
                    )
                })
                .map(|(id, _)| *id)
                .take(25)
                .collect()
        });
        for id in loan_ids {
            let _ = loans::check_loan_health(id).await;
        }
    });
}

// ---------- Lifecycle ----------

#[init]
fn init(args: InitArgs) {
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        st.config = LendingConfig {
            governance: args.governance,
            reserve_core: args.reserve_core,
            dex_core: args.dex_core,
            ..LendingConfig::default()
        };
        st.next_loan_id = 1;
        st.next_exit_id = 1;
    });
    start_timers();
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
                cfg.reserve_core = r;
            }
            if let Some(d) = u.dex_core {
                cfg.dex_core = d;
            }
            if let Some(phase) = u.phase {
                cfg.phase = phase;
            }
            if let Some(paused) = u.paused {
                cfg.paused = paused;
            }
        });
    }
    start_timers();
}

// ---------- Queries ----------

#[query]
fn health() -> CanisterHealth {
    health_snapshot()
}

#[query]
fn get_config() -> LendingConfig {
    STATE.with(|s| s.borrow().config.clone())
}

#[query]
fn get_scarcity_apr_bps(utilization_bps: u64) -> u64 {
    interest::compute_scarcity_apr_bps(utilization_bps as u128)
}

#[query]
fn get_loan(loan_id: u64) -> Option<LoanRecord> {
    loans::get_loan(loan_id)
}

#[query]
fn list_loans(borrower: Option<Principal>) -> Vec<LoanRecord> {
    loans::list_loans(borrower)
}

#[query]
fn get_collateral_balance(owner: Principal, asset: AssetKind) -> Nat {
    loans::get_collateral_balance(owner, asset)
}

#[query]
fn get_is_escrow_balance(owner: Principal) -> Nat {
    loans::get_is_escrow_balance(owner)
}

#[query]
fn get_guarantor_status(guarantor: Principal) -> GuarantorStatusView {
    loans::get_guarantor_status(guarantor)
}

#[query]
fn get_claimable(owner: Principal, asset: AssetKind) -> Nat {
    loans::get_claimable(owner, asset)
}

#[query]
fn get_claimable_is(owner: Principal) -> Nat {
    loans::get_claimable_is(owner)
}

#[query]
fn get_machine_status(owner: Option<Principal>) -> MachineStatusView {
    machine::get_machine_status(owner)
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

// ---------- Collateral, Guarantor Escrow & Claims ----------

#[update]
async fn deposit_collateral(
    asset: AssetKind,
    amount: Nat,
    tx_key: ClientTxKey,
) -> Result<Nat, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    loans::deposit_collateral(caller, asset, amount, tx_key).await
}

#[update]
async fn withdraw_collateral(asset: AssetKind, amount: Nat) -> Result<Nat, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    loans::withdraw_collateral(caller, asset, amount).await
}

#[update]
async fn deposit_is(
    amount: Nat,
    for_guarantor: bool,
    tx_key: ClientTxKey,
) -> Result<Nat, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    loans::deposit_is(caller, amount, for_guarantor, tx_key).await
}

#[update]
async fn withdraw_is(amount: Nat) -> Result<Nat, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    loans::withdraw_is(caller, amount).await
}

#[update]
fn request_guarantor_exit(amount: Nat) -> Result<u64, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    loans::request_guarantor_exit(caller, amount)
}

#[update]
async fn process_guarantor_exit_queue(max_steps: u64) -> Result<u64, ProtocolError> {
    loans::process_guarantor_exit_queue(max_steps).await
}

#[update]
async fn claim_lending_payout(asset: AssetKind) -> Result<Nat, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    loans::claim_lending_payout(caller, asset).await
}

#[update]
async fn claim_is_payout() -> Result<Nat, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    loans::claim_is_payout(caller).await
}

// ---------- Standard Loan Lifecycle (§10.1, §10.2) ----------

#[update]
#[allow(clippy::too_many_arguments)]
async fn originate_loan(
    debt_asset: AssetKind,
    amount: Nat,
    collateral_assets: Vec<(AssetKind, Nat)>,
    borrower_is_pledge: Nat,
    guarantor: Option<Principal>,
    duration_ns: u64,
    tx_key: ClientTxKey,
) -> Result<LoanRecord, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    loans::originate_loan(
        caller,
        debt_asset,
        amount,
        collateral_assets,
        borrower_is_pledge,
        guarantor,
        duration_ns,
        tx_key,
    )
    .await
}

#[update]
async fn repay_loan(
    loan_id: u64,
    repay_asset: AssetKind,
    amount: Nat,
    tx_key: ClientTxKey,
) -> Result<LoanRecord, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    loans::repay_loan(caller, loan_id, repay_asset, amount, tx_key).await
}

#[update]
async fn check_loan_health(loan_id: u64) -> Result<LoanHealthView, ProtocolError> {
    loans::check_loan_health(loan_id).await
}

#[update]
async fn liquidate_or_seize_loan(loan_id: u64) -> Result<u64, ProtocolError> {
    loans::liquidate_or_seize_loan(loan_id).await
}

// ---------- Lending Machine & Self-Financed Tranches (§10.4, §16.8) ----------

#[update]
async fn join_lending_machine(amount_is: Nat, tx_key: ClientTxKey) -> Result<Nat, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    machine::join_lending_machine(caller, amount_is, tx_key).await
}

#[update]
fn request_machine_exit(shares: Nat) -> Result<u64, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    machine::request_machine_exit(caller, shares)
}

#[update]
async fn process_machine_exit_queue(max_steps: u64) -> Result<u64, ProtocolError> {
    machine::process_machine_exit_queue(max_steps).await
}

#[update]
async fn claim_machine_interest(asset: AssetKind) -> Result<Nat, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    machine::claim_machine_interest(caller, asset).await
}

#[update]
async fn get_self_financed_quote(
    is_pledged: Nat,
    want_a_usd_e8s: Nat,
    want_b_usd_e8s: Nat,
) -> Result<SelfFinancedQuoteView, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    machine::get_self_financed_quote(caller, is_pledged, want_a_usd_e8s, want_b_usd_e8s).await
}

#[update]
#[allow(clippy::too_many_arguments)]
async fn originate_self_financed_loan(
    is_pledged: Nat,
    want_a_amount: Nat,
    tranche_a_asset: AssetKind,
    want_b_amount: Nat,
    tranche_b_asset: AssetKind,
    duration_ns: u64,
    tx_key: ClientTxKey,
) -> Result<LoanRecord, ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    machine::originate_self_financed_loan(
        caller,
        is_pledged,
        want_a_amount,
        tranche_a_asset,
        want_b_amount,
        tranche_b_asset,
        duration_ns,
        tx_key,
    )
    .await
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
        emit_event(format!("PhaseSet({phase:?})"));
        Ok(())
    })
}

#[update]
fn set_reserve_core(reserve_core: Principal) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_governance(&st, caller)?;
        st.config.reserve_core = reserve_core;
        emit_event(format!("ReserveCoreSet({reserve_core})"));
        Ok(())
    })
}

#[update]
fn set_dex_core(dex_core: Principal) -> Result<(), ProtocolError> {
    let caller = ic_cdk::api::msg_caller();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_governance(&st, caller)?;
        st.config.dex_core = dex_core;
        emit_event(format!("DexCoreSet({dex_core})"));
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

ic_cdk::export_candid!();
