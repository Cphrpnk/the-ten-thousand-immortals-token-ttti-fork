use candid::{CandidType, Nat, Principal};
use icrc_ledger_types::icrc::generic_value::ICRC3Value;
use icrc_ledger_types::icrc1::account::Account;
use icrc_ledger_types::icrc1::transfer::{Memo, TransferArg};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use tti_ic::{
    icrc1_transfer_outcome, icrc3_get_blocks_full, icrc3_nat, parse_icrc3_account, CallOutcome,
};
use tti_math::{mul_div_floor, BPS_DENOMINATOR, E8S_PER_UNIT, MAX_OUT_ZAP_TRANSFERS, TWAP_EPOCHS};
use tti_types::{
    auto_compound_subaccount, borrower_default_vault_subaccount, lender_recovery_vault_subaccount,
    ppl_subaccount, reserve_free_is_subaccount, tagged_principal_subaccount, AssetKind,
    ClientTxKey, EscrowAsset, FeeRoutingMode, ProtocolError, QuarantineStatus,
};

use crate::escrow;
use crate::pools::swap_route_exact_in_in_ram;
use crate::router;
use crate::state::{
    asset_ledger, check_or_record_tx_key, emit_event, ensure_governance, ensure_not_paused,
    is_minting_account, store_tx_outcome, AccountKey, ClosedEpochRecord, DexState, FeeStats,
    InFlightGuard, TwapSample, EPOCH_TIMER_BUSY, STATE,
};
use crate::xrc;

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct AutoCompoundPositionView {
    pub shares: Nat,
    pub total_shares: Nat,
    pub estimated_is: Nat,
    pub total_vault_is: Nat,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
struct ParsedIsTx {
    ts_ns: u64,
    op: String,
    from: Option<Account>,
    to: Option<Account>,
    amt: u128,
    fee: u128,
}

fn parse_icrc3_block(block: &ICRC3Value) -> Option<ParsedIsTx> {
    let map = match block {
        ICRC3Value::Map(m) => m,
        _ => return None,
    };
    let ts_ns = map
        .get("ts")
        .and_then(icrc3_nat)
        .and_then(|v| u64::try_from(v).ok())?;
    let btype = match map.get("btype") {
        Some(ICRC3Value::Text(s)) => s.as_str(),
        _ => "",
    };
    let tx_map = match map.get("tx") {
        Some(ICRC3Value::Map(m)) => m,
        _ => return None,
    };
    let op = match tx_map.get("op") {
        Some(ICRC3Value::Text(s)) => s.clone(),
        _ => {
            if btype.contains("mint") {
                "mint".to_string()
            } else if btype.contains("burn") {
                "burn".to_string()
            } else if btype.contains("approve") {
                "approve".to_string()
            } else {
                "xfer".to_string()
            }
        }
    };
    if op == "approve" {
        return None;
    }
    let amt = tx_map.get("amt").and_then(icrc3_nat).unwrap_or(0);
    let fee = tx_map.get("fee").and_then(icrc3_nat).unwrap_or(0);
    let from = tx_map.get("from").and_then(parse_icrc3_account);
    let to = tx_map.get("to").and_then(parse_icrc3_account);
    Some(ParsedIsTx {
        ts_ns,
        op,
        from,
        to,
        amt,
        fee,
    })
}

fn flush_account_until(st: &mut DexState, acct: &AccountKey, until_ns: u64) {
    let bal = st.epochs.tracked_balances.get(acct).copied().unwrap_or(0);
    let last_ts = st
        .epochs
        .last_account_update_ns
        .get(acct)
        .copied()
        .unwrap_or(st.epochs.epoch_start_ns);
    if until_ns > last_ts && bal > 0 {
        let dt = (until_ns - last_ts) as u128;
        let delta = bal.saturating_mul(dt);
        let entry = st.epochs.account_integrals.entry(acct.clone()).or_insert(0);
        *entry = entry.saturating_add(delta);
    }
    st.epochs
        .last_account_update_ns
        .insert(acct.clone(), until_ns);
}

fn flush_total_until(st: &mut DexState, until_ns: u64) {
    let last = st.epochs.last_total_update_ns;
    if until_ns > last && st.epochs.active_total_balance > 0 {
        let dt = (until_ns - last) as u128;
        let delta = st.epochs.active_total_balance.saturating_mul(dt);
        st.epochs.total_integral = st.epochs.total_integral.saturating_add(delta);
    }
    st.epochs.last_total_update_ns = until_ns;
}

fn adjust_tracked_balance(
    st: &mut DexState,
    acct: AccountKey,
    delta_add: i128,
    ts_ns: u64,
    dex_id: Principal,
) {
    if is_minting_account(&acct, dex_id) {
        return;
    }
    let clamped_ts = ts_ns
        .max(st.epochs.epoch_start_ns)
        .min(st.epochs.epoch_start_ns + st.config.epoch_duration_ns);
    flush_total_until(st, clamped_ts);
    flush_account_until(st, &acct, clamped_ts);

    let cur = st.epochs.tracked_balances.get(&acct).copied().unwrap_or(0);
    let new_bal = if delta_add >= 0 {
        cur.saturating_add(delta_add as u128)
    } else {
        cur.saturating_sub(delta_add.unsigned_abs())
    };
    if new_bal == 0 {
        st.epochs.tracked_balances.remove(&acct);
    } else {
        st.epochs.tracked_balances.insert(acct, new_bal);
    }
    st.epochs.active_total_balance = if new_bal >= cur {
        st.epochs.active_total_balance.saturating_add(new_bal - cur)
    } else {
        st.epochs.active_total_balance.saturating_sub(cur - new_bal)
    };
}

fn apply_parsed_tx_in_epoch(st: &mut DexState, tx: &ParsedIsTx, dex_id: Principal) {
    let ts = tx.ts_ns;
    match tx.op.as_str() {
        "mint" => {
            if let Some(to) = &tx.to {
                let k = AccountKey::from_icrc(to);
                adjust_tracked_balance(st, k, tx.amt as i128, ts, dex_id);
            }
        }
        "burn" => {
            if let Some(from) = &tx.from {
                let k = AccountKey::from_icrc(from);
                adjust_tracked_balance(st, k, -((tx.amt + tx.fee) as i128), ts, dex_id);
            }
        }
        _ => {
            if let Some(from) = &tx.from {
                let k_from = AccountKey::from_icrc(from);
                if !is_minting_account(&k_from, dex_id) {
                    adjust_tracked_balance(st, k_from, -((tx.amt + tx.fee) as i128), ts, dex_id);
                }
            }
            if let Some(to) = &tx.to {
                let k_to = AccountKey::from_icrc(to);
                if !is_minting_account(&k_to, dex_id) {
                    adjust_tracked_balance(st, k_to, tx.amt as i128, ts, dex_id);
                }
            }
        }
    }
}

fn close_current_epoch_in_ram(st: &mut DexState, end_ns: u64, synced_tip: u64) -> u64 {
    flush_total_until(st, end_ns);
    let active_accts: Vec<AccountKey> = st.epochs.tracked_balances.keys().cloned().collect();
    for acct in &active_accts {
        flush_account_until(st, acct, end_ns);
    }

    let closed_ep = st.epochs.current_epoch;
    let start_ns = st.epochs.epoch_start_ns;
    let fee_pot = std::mem::take(&mut st.epochs.current_fee_pot);
    let total_integral = st.epochs.total_integral;
    let account_integrals = if fee_pot.is_empty() {
        st.epochs.account_integrals.clear();
        BTreeMap::new()
    } else {
        std::mem::take(&mut st.epochs.account_integrals)
    };

    st.epochs.closed_epochs.insert(
        closed_ep,
        ClosedEpochRecord {
            epoch: closed_ep,
            start_ns,
            end_ns,
            total_integral,
            fee_pot,
            account_integrals,
            distributed_totals: BTreeMap::new(),
            synced_block_tip: synced_tip,
        },
    );

    // Record TWAP sample on every live Core pool (`TWAP_EPOCHS = 4`, `D-15`).
    let p_bar = xrc::consolidated_p_bar_tti_usd_e8s(st);
    for pool in st.pools.values_mut() {
        if pool.twap_samples.len() >= TWAP_EPOCHS {
            pool.twap_samples.pop_front();
        }
        pool.twap_samples.push_back(TwapSample {
            epoch: closed_ep,
            reserve_a: pool.reserve_a,
            reserve_b: pool.reserve_b,
            p_bar_tti_usd_e8s: p_bar,
        });
    }
    if let Some(p) = p_bar {
        if st.tti_price_history.len() >= 96 {
            st.tti_price_history.pop_front();
        }
        st.tti_price_history.push_back((closed_ep, p));
    }

    // Advance epoch counters
    st.epochs.current_epoch = closed_ep + 1;
    st.epochs.epoch_start_ns = end_ns;
    st.epochs.total_integral = 0;
    st.epochs.last_total_update_ns = end_ns;
    st.epochs.last_account_update_ns.clear();
    for acct in active_accts {
        st.epochs.last_account_update_ns.insert(acct, end_ns);
    }

    closed_ep
}

struct EpochBusyGuard;

impl Drop for EpochBusyGuard {
    fn drop(&mut self) {
        EPOCH_TIMER_BUSY.with(|b| *b.borrow_mut() = false);
    }
}

/// Syncs `is-ledger` blocks via ICRC-3 (`icrc3_get_blocks` + archives), closes any elapsed epochs,
/// and invokes the idempotent batched router (`§16.3`, `I-11`, `I-12`, `T-30`, `T-49`).
pub async fn on_epoch_timer() -> Result<u64, ProtocolError> {
    let busy = EPOCH_TIMER_BUSY.with(|b| {
        let mut g = b.borrow_mut();
        if *g {
            true
        } else {
            *g = true;
            false
        }
    });
    if busy {
        // A concurrent tick closes nothing new this epoch (`T-49`).
        return Ok(0);
    }
    let _guard = EpochBusyGuard;

    let (is_ledger, mut cursor) = STATE.with(|s| {
        let st = s.borrow();
        (st.config.is_ledger, st.epochs.last_synced_block)
    });

    // Fetch all new ICRC-3 blocks since `last_synced_block`
    let mut fetched_blocks: Vec<(u64, ParsedIsTx)> = Vec::new();
    for _ in 0..20 {
        let Ok((log_len, blocks)) = icrc3_get_blocks_full(is_ledger, cursor, 1_000).await else {
            break;
        };
        if blocks.is_empty() {
            break;
        }
        for b in blocks {
            let bid: u64 = b.id.0.try_into().unwrap_or(cursor);
            if let Some(tx) = parse_icrc3_block(&b.block) {
                fetched_blocks.push((bid, tx));
            }
            cursor = cursor.max(bid + 1);
        }
        if cursor >= log_len {
            break;
        }
    }

    let now_ns = ic_cdk::api::time();
    let dex_id = ic_cdk::api::canister_self();

    let closed_epochs_to_route = STATE.with(|s| {
        let mut st = s.borrow_mut();
        if st.epochs.epoch_start_ns == 0 {
            st.epochs.epoch_start_ns = now_ns;
            st.epochs.last_total_update_ns = now_ns;
        }
        let dur = st.config.epoch_duration_ns.max(1);
        let mut block_idx = 0usize;
        let mut closed_list = Vec::new();

        while now_ns >= st.epochs.epoch_start_ns.saturating_add(dur) {
            let end_ns = st.epochs.epoch_start_ns + dur;
            while block_idx < fetched_blocks.len() && fetched_blocks[block_idx].0 < cursor {
                let (bid, ref tx) = fetched_blocks[block_idx];
                if tx.ts_ns >= end_ns {
                    break;
                }
                apply_parsed_tx_in_epoch(&mut st, tx, dex_id);
                st.epochs.last_synced_block = st.epochs.last_synced_block.max(bid + 1);
                block_idx += 1;
            }
            let tip = st.epochs.last_synced_block;
            let ep = close_current_epoch_in_ram(&mut st, end_ns, tip);
            closed_list.push(ep);
        }

        // Apply remaining blocks belonging to the current active epoch.
        while block_idx < fetched_blocks.len() {
            let (bid, ref tx) = fetched_blocks[block_idx];
            apply_parsed_tx_in_epoch(&mut st, tx, dex_id);
            st.epochs.last_synced_block = st.epochs.last_synced_block.max(bid + 1);
            block_idx += 1;
        }
        if cursor > st.epochs.last_synced_block {
            st.epochs.last_synced_block = cursor;
        }
        closed_list
    });

    let newly_closed = closed_epochs_to_route.len() as u64;
    if !closed_epochs_to_route.is_empty() {
        let needs_xrc_refresh = STATE.with(|s| {
            let st = s.borrow();
            xrc::active_xrc_assets(&st)
                .iter()
                .any(|a| !xrc::xrc_fresh(&st, *a, now_ns))
        });
        if needs_xrc_refresh {
            let _ = xrc::refresh_active_xrc_now().await;
        }
        let route_now_ns = ic_cdk::api::time();
        for ep in closed_epochs_to_route {
            let _ = router::run_epoch_router(ep, route_now_ns).await;
        }
    }

    // Returns the number of epochs closed by this tick, so a duplicate call is observably idempotent (`T-49`).
    Ok(newly_closed)
}

/// Computes exact unpaid payout for `(acct, ep, token)` respecting `Σ_a R_{a,e,k} <= F_{e,k}` (`I-11`).
pub fn compute_epoch_payout_for_account(
    st: &DexState,
    acct: &AccountKey,
    ep: u64,
    token: AssetKind,
) -> u128 {
    if st
        .epochs
        .claimed_epochs
        .contains(&(acct.clone(), ep, token))
    {
        return 0;
    }
    let Some(rec) = st.epochs.closed_epochs.get(&ep) else {
        return 0;
    };
    if rec.total_integral == 0 {
        return 0;
    }
    let Some(&acct_int) = rec.account_integrals.get(acct) else {
        return 0;
    };
    let pot = rec.fee_pot.get(&token).copied().unwrap_or(0);
    if pot == 0 || acct_int == 0 {
        return 0;
    }
    let already_dist = rec.distributed_totals.get(&token).copied().unwrap_or(0);
    let remaining_pot = pot.saturating_sub(already_dist);
    let raw = mul_div_floor(pot, acct_int, rec.total_integral).unwrap_or(0);
    raw.min(remaining_pot)
}

/// Claims a single `(acct, ep, token)` payout in RAM, marking it claimed and checking conservation.
pub fn take_epoch_payout_for_account(
    st: &mut DexState,
    acct: &AccountKey,
    ep: u64,
    token: AssetKind,
) -> u128 {
    let amt = compute_epoch_payout_for_account(st, acct, ep, token);
    if amt > 0 {
        st.epochs.claimed_epochs.insert((acct.clone(), ep, token));
        if let Some(rec) = st.epochs.closed_epochs.get_mut(&ep) {
            *rec.distributed_totals.entry(token).or_insert(0) += amt;
        }
    }
    amt
}

fn caller_claim_accounts(
    caller: Principal,
    dex_id: Principal,
    reserve_id: Option<Principal>,
) -> Vec<AccountKey> {
    let mut out = vec![
        AccountKey::main(caller),
        AccountKey {
            owner: dex_id,
            subaccount: Some(tagged_principal_subaccount(*b"ESC", caller)),
        },
        AccountKey {
            owner: dex_id,
            subaccount: Some(tagged_principal_subaccount(*b"GUA", caller)),
        },
    ];
    if Some(caller) == reserve_id {
        out.push(AccountKey {
            owner: caller,
            subaccount: Some(reserve_free_is_subaccount()),
        });
        out.push(AccountKey {
            owner: caller,
            subaccount: Some(borrower_default_vault_subaccount()),
        });
        out.push(AccountKey {
            owner: caller,
            subaccount: Some(lender_recovery_vault_subaccount()),
        });
    }
    out
}

pub fn set_fee_routing_mode(caller: Principal, mode: FeeRoutingMode) -> Result<(), ProtocolError> {
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        let key = AccountKey::main(caller);
        st.fee_routing_modes.insert(key, mode);
        Ok(())
    })
}

/// Claims all unclaimed fee payouts across closed epochs directly into `caller`'s custodial `available` escrow (`I-11`, `T-26`).
pub fn claim_fee_basket(caller: Principal) -> Result<Vec<(AssetKind, Nat)>, ProtocolError> {
    let dex_id = ic_cdk::api::canister_self();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        let accts = caller_claim_accounts(caller, dex_id, st.config.reserve_core);
        let ep_ids: Vec<u64> = st.epochs.closed_epochs.keys().copied().collect();
        let mut totals: BTreeMap<AssetKind, u128> = BTreeMap::new();

        for ep in ep_ids {
            for acct in &accts {
                for asset in AssetKind::ALL {
                    let amt = take_epoch_payout_for_account(&mut st, acct, ep, asset);
                    if amt > 0 {
                        *totals.entry(asset).or_insert(0) += amt;
                    }
                }
            }
        }

        for (asset, amt) in &totals {
            escrow::credit_available(&mut st, caller, *asset, *amt)?;
        }
        Ok(totals.into_iter().map(|(a, v)| (a, v.into())).collect())
    })
}

/// Claims all unclaimed fee payouts swapped into `target_asset` for healthy fee tokens, while
/// delivering quarantined fee tokens in-kind without revert (`T-26`, `T-29`).
pub fn claim_fees_as(
    caller: Principal,
    target_asset: AssetKind,
    min_total_out: Nat,
) -> Result<Vec<(AssetKind, Nat)>, ProtocolError> {
    let min_out: u128 = min_total_out
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("min_total_out overflow".into()))?;
    let dex_id = ic_cdk::api::canister_self();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        let accts = caller_claim_accounts(caller, dex_id, st.config.reserve_core);
        let ep_ids: Vec<u64> = st.epochs.closed_epochs.keys().copied().collect();

        let saved_epochs = st.epochs.clone();
        let saved_pools = st.pools.clone();
        let saved_creator = st.creator_accrued.clone();
        let saved_ppl = st.ppl_basket.clone();
        let saved_stats = st.fee_stats.clone();

        let mut raw_totals: BTreeMap<AssetKind, u128> = BTreeMap::new();
        for ep in ep_ids {
            for acct in &accts {
                for asset in AssetKind::ALL {
                    let amt = take_epoch_payout_for_account(&mut st, acct, ep, asset);
                    if amt > 0 {
                        *raw_totals.entry(asset).or_insert(0) += amt;
                    }
                }
            }
        }

        let mut delivered: BTreeMap<AssetKind, u128> = BTreeMap::new();
        for (src, amt) in raw_totals {
            if src == target_asset {
                *delivered.entry(target_asset).or_insert(0) += amt;
                continue;
            }
            // Check if `src` is quarantined across all pools -> if so or no healthy route, deliver in-kind (`T-26`)
            let has_healthy_pool = st
                .pools
                .values()
                .any(|p| p.pair.contains(src) && p.quarantine == QuarantineStatus::Healthy);
            if has_healthy_pool {
                if let Ok((out, _)) =
                    swap_route_exact_in_in_ram(&mut st, src, target_asset, amt, 1, None)
                {
                    *delivered.entry(target_asset).or_insert(0) += out;
                    continue;
                }
            }
            *delivered.entry(src).or_insert(0) += amt;
        }

        let got_target = delivered.get(&target_asset).copied().unwrap_or(0);
        if got_target < min_out {
            st.epochs = saved_epochs;
            st.pools = saved_pools;
            st.creator_accrued = saved_creator;
            st.ppl_basket = saved_ppl;
            st.fee_stats = saved_stats;
            return Err(ProtocolError::SlippageExceeded(format!(
                "claim_fees_as {} < min_total_out {}",
                got_target, min_out
            )));
        }

        for (asset, amt) in &delivered {
            escrow::credit_available(&mut st, caller, *asset, *amt)?;
        }
        Ok(delivered.into_iter().map(|(a, v)| (a, v.into())).collect())
    })
}

pub fn get_closed_epoch_proof(epoch: u64) -> Result<ClosedEpochRecord, ProtocolError> {
    STATE.with(|s| {
        s.borrow()
            .epochs
            .closed_epochs
            .get(&epoch)
            .cloned()
            .ok_or_else(|| ProtocolError::NotFound(format!("closed epoch {epoch} not found")))
    })
}

pub fn get_fee_split_stats() -> FeeStats {
    STATE.with(|s| s.borrow().fee_stats.clone())
}

pub fn get_auto_compound_position(owner: Principal) -> AutoCompoundPositionView {
    STATE.with(|s| {
        let st = s.borrow();
        let shares = st
            .auto_compound
            .user_shares
            .get(&owner)
            .copied()
            .unwrap_or(0);
        let total_shares = st.auto_compound.total_shares;
        let total_vault_is = st.auto_compound.total_is;
        let est = if total_shares > 0 && shares > 0 {
            mul_div_floor(shares, total_vault_is, total_shares).unwrap_or(0)
        } else {
            0
        };
        AutoCompoundPositionView {
            shares: shares.into(),
            total_shares: total_shares.into(),
            estimated_is: est.into(),
            total_vault_is: total_vault_is.into(),
        }
    })
}

/// Phase-4 Auto-Compound withdrawal: burns user's vault shares and transfers IS from `auto_compound_subaccount()`.
pub async fn withdraw_auto_compound_is(
    caller: Principal,
    shares: Nat,
) -> Result<Nat, ProtocolError> {
    let sh: u128 = shares
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("shares overflow".into()))?;
    if sh == 0 {
        return Err(ProtocolError::InvalidInput("shares must be > 0".into()));
    }
    let _guard = InFlightGuard::acquire(caller)?;

    let (out_is, is_ledger) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        if !st.config.auto_compound_enabled {
            return Err(ProtocolError::PhaseNotActive(
                "Auto-Compound requires Phase 4".into(),
            ));
        }
        let held = st
            .auto_compound
            .user_shares
            .get(&caller)
            .copied()
            .unwrap_or(0);
        if sh > held || st.auto_compound.total_shares == 0 {
            return Err(ProtocolError::InsufficientEscrowBalance {
                required: sh.into(),
                available: held.into(),
            });
        }
        let out_is = mul_div_floor(sh, st.auto_compound.total_is, st.auto_compound.total_shares)?;
        st.auto_compound.total_shares -= sh;
        st.auto_compound.total_is = st.auto_compound.total_is.saturating_sub(out_is);
        let rem = held - sh;
        if rem == 0 {
            st.auto_compound.user_shares.remove(&caller);
        } else {
            st.auto_compound.user_shares.insert(caller, rem);
        }
        Ok::<_, ProtocolError>((out_is, st.config.is_ledger))
    })?;

    if out_is > 0 {
        let args = TransferArg {
            from_subaccount: Some(auto_compound_subaccount()),
            to: Account {
                owner: caller,
                subaccount: None,
            },
            fee: Some(0u64.into()),
            created_at_time: Some(ic_cdk::api::time()),
            memo: Some(Memo::from(b"ACWD".to_vec())),
            amount: out_is.into(),
        };
        if !matches!(
            icrc1_transfer_outcome(is_ledger, args).await,
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_)
        ) {
            STATE.with(|s| {
                escrow::credit_claimable(&mut s.borrow_mut(), caller, EscrowAsset::Is, out_is);
            });
        }
    }

    Ok(out_is.into())
}

pub fn set_guarantor_impairment(
    caller: Principal,
    guarantor: Principal,
    impaired: bool,
) -> Result<(), ProtocolError> {
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        let ok = caller == st.config.governance
            || Some(caller) == st.config.reserve_core
            || Some(caller) == st.config.lending_core;
        if !ok {
            return Err(ProtocolError::Unauthorized(
                "unauthorized impairment setter".into(),
            ));
        }
        if impaired {
            st.impaired_guarantors.insert(guarantor);
        } else {
            st.impaired_guarantors.remove(&guarantor);
        }
        Ok(())
    })
}

pub fn credit_recovery_interest(
    caller: Principal,
    guarantor: Principal,
    asset: AssetKind,
    amount: u128,
) -> Result<(), ProtocolError> {
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        let ok = caller == st.config.governance
            || Some(caller) == st.config.reserve_core
            || Some(caller) == st.config.lending_core;
        if !ok {
            return Err(ProtocolError::Unauthorized(
                "unauthorized interest credit".into(),
            ));
        }
        if st.impaired_guarantors.contains(&guarantor) {
            *st.recovery_interest_pot
                .entry((guarantor, asset))
                .or_insert(0) += amount;
        } else {
            escrow::credit_available(&mut st, guarantor, asset, amount)?;
        }
        Ok(())
    })
}

/// Allows `creator_fee_account` or governance to withdraw accrued creator fees (`20%` swap split + `TTI_FIXED_FEE`).
pub async fn claim_creator_fees(
    caller: Principal,
    tx_key: ClientTxKey,
) -> Result<Vec<(AssetKind, Nat)>, ProtocolError> {
    if let Some(_) = check_or_record_tx_key(caller, &tx_key)? {
        return Ok(Vec::new());
    }
    let _guard = InFlightGuard::acquire(caller)?;

    let (recipient, payouts) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        if caller != st.config.governance && caller != st.config.creator_fee_account {
            return Err(ProtocolError::Unauthorized(
                "only creator_fee_account or governance may claim creator fees".into(),
            ));
        }
        let recipient = st.config.creator_fee_account;
        let mut list = Vec::new();
        for asset in AssetKind::ALL {
            let amt = st.creator_accrued.get(&asset).copied().unwrap_or(0);
            let fee = st
                .asset_registry
                .get(&asset)
                .map(|e| e.transfer_fee)
                .unwrap_or(0);
            if amt > fee {
                if let Ok(ledger) = asset_ledger(&st, asset) {
                    st.creator_accrued.insert(asset, 0);
                    list.push((asset, ledger, amt, fee));
                }
            }
        }
        Ok::<_, ProtocolError>((recipient, list))
    })?;

    let now_ns = ic_cdk::api::time();
    let mut sent = Vec::new();
    for (asset, ledger, amt, fee) in payouts {
        let net = amt - fee;
        let args = TransferArg {
            from_subaccount: None,
            to: Account {
                owner: recipient,
                subaccount: None,
            },
            fee: Some(fee.into()),
            created_at_time: Some(tx_key.client_created_at_ns),
            memo: Some(Memo::from(b"CRTR".to_vec())),
            amount: net.into(),
        };
        match icrc1_transfer_outcome(ledger, args).await {
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {
                sent.push((asset, net.into()));
            }
            CallOutcome::Rejected(_) | CallOutcome::Unknown(_) => {
                STATE.with(|s| {
                    *s.borrow_mut().creator_accrued.entry(asset).or_insert(0) += amt;
                });
            }
        }
    }
    let _ = (
        BPS_DENOMINATOR,
        E8S_PER_UNIT,
        MAX_OUT_ZAP_TRANSFERS,
        auto_compound_subaccount,
        ppl_subaccount,
        ensure_governance,
    );
    store_tx_outcome(
        &tx_key,
        "claim_creator_fees".into(),
        sent.len() as u128,
        now_ns,
    );
    emit_event(format!("CreatorFeesClaimed(count={})", sent.len()));
    Ok(sent)
}
