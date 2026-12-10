use candid::{CandidType, Nat, Principal};
use ic_cdk::call::Call;
use icrc_ledger_types::icrc1::account::Account;
use icrc_ledger_types::icrc1::transfer::{Memo, TransferArg};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use tti_ic::{icrc1_transfer_outcome, CallOutcome};
use tti_math::{mul_div_floor, BATCH_FLOOR_USD_E8S, BPS_DENOMINATOR};
use tti_types::{
    auto_compound_subaccount, ppl_subaccount, returned_tti_vault_subaccount, AssetKind,
    FeeRoutingMode, ProtocolError, QuarantineStatus,
};

use crate::epochs::take_epoch_payout_for_account;
use crate::escrow;
use crate::pools::{add_liquidity_ratio_preserving_in_ram, swap_route_exact_in_in_ram};
use crate::ppl::{deposit_ppl_basket_in_ram, ppl_icrc_account};
use crate::state::{asset_ledger, emit_event, AccountKey, DexState, PendingRecoveryRecord, STATE};
use crate::xrc;
use crate::zap::{
    compute_v_is_market_usd_e8s, dispatch_minted_is, mint_is_shares_accounting_at_v_is,
};

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct RecoveryReleaseItem {
    pub guarantor: Principal,
    pub released_is: Nat,
    pub fully_recovered: bool,
}

fn auto_compound_icrc_account() -> Account {
    Account {
        owner: ic_cdk::api::canister_self(),
        subaccount: Some(auto_compound_subaccount()),
    }
}

/// Pass 2 (Mutualized Auto-Compound, Phase 4 / `auto_compound_enabled`):
/// Deposits accrued Auto-Compound fees proportionally across all live healthy Core pools (`0 bps` fee).
fn run_pass_2_auto_compound_in_ram(
    st: &mut DexState,
    closed_ep: u64,
    now_ns: u64,
) -> Result<u128, ProtocolError> {
    if !st.config.auto_compound_enabled {
        return Ok(0);
    }

    let ac_acct = AccountKey::from_icrc(&auto_compound_icrc_account());
    let mut eligible_accts: Vec<(AccountKey, bool)> = vec![(ac_acct.clone(), true)];
    for (acct, mode) in &st.fee_routing_modes {
        let is_ac = match mode {
            FeeRoutingMode::AutoCompound => true,
            FeeRoutingMode::AutoRecoveryThenCompound => {
                !st.impaired_guarantors.contains(&acct.owner)
            }
            FeeRoutingMode::ManualClaim => false,
        };
        if is_ac && acct != &ac_acct {
            eligible_accts.push((acct.clone(), false));
        }
    }

    let mut per_acct_pot: BTreeMap<AccountKey, BTreeMap<AssetKind, u128>> = BTreeMap::new();
    let mut combined_pot: BTreeMap<AssetKind, u128> = BTreeMap::new();

    // Check USD before taking so small batches roll over cleanly cleanly
    let mut potential_usd: u128 = 0;
    for (acct, _) in &eligible_accts {
        for asset in AssetKind::ALL {
            let amt = crate::epochs::compute_epoch_payout_for_account(st, acct, closed_ep, asset);
            if amt > 0 {
                potential_usd =
                    potential_usd.saturating_add(xrc::usd_value_floor(st, asset, amt).unwrap_or(0));
            }
        }
    }

    let healthy_pools: Vec<_> = st
        .pools
        .values()
        .filter(|p| {
            p.quarantine == QuarantineStatus::Healthy
                && p.reserve_a > 0
                && p.reserve_b > 0
                && xrc::xrc_fresh(st, p.pair.asset_a, now_ns)
                && xrc::xrc_fresh(st, p.pair.asset_b, now_ns)
        })
        .map(|p| p.pair)
        .collect();

    if potential_usd < BATCH_FLOOR_USD_E8S || healthy_pools.is_empty() {
        return Ok(0);
    }

    let saved_epochs = st.epochs.clone();
    let saved_pools = st.pools.clone();
    let saved_creator = st.creator_accrued.clone();
    let saved_ppl = st.ppl_basket.clone();
    let saved_stats = st.fee_stats.clone();

    for (acct, _) in &eligible_accts {
        for asset in AssetKind::ALL {
            let amt = take_epoch_payout_for_account(st, acct, closed_ep, asset);
            if amt > 0 {
                *combined_pot.entry(asset).or_insert(0) += amt;
                *per_acct_pot
                    .entry(acct.clone())
                    .or_default()
                    .entry(asset)
                    .or_insert(0) += amt;
            }
        }
    }

    let total_healthy_tvl: u128 = healthy_pools
        .iter()
        .filter_map(|p| st.pools.get(p))
        .filter_map(|p| xrc::pool_tvl_usd_e8s(st, p).ok())
        .sum();
    if total_healthy_tvl == 0 {
        st.epochs = saved_epochs;
        return Ok(0);
    }

    let pot_usd: u128 = combined_pot
        .iter()
        .filter_map(|(a, v)| xrc::usd_value_floor(st, *a, *v).ok())
        .sum();
    if pot_usd == 0 {
        st.epochs = saved_epochs;
        return Ok(0);
    }

    let pre_v_is = compute_v_is_market_usd_e8s(st)?;

    // Proportional allocation across all live healthy pools (`Σ w_p = 1`, `0 bps` imbalance fee, `I-10`).
    let mut shopping: BTreeMap<AssetKind, u128> = BTreeMap::new();
    let mut needs = Vec::new();
    for pair in &healthy_pools {
        let pool = st.pools.get(pair).unwrap();
        let tvl = xrc::pool_tvl_usd_e8s(st, pool)?;
        if tvl == 0 {
            continue;
        }
        let alloc_usd = mul_div_floor(pot_usd, tvl, total_healthy_tvl)?;
        if alloc_usd == 0 {
            continue;
        }
        let va = xrc::usd_value_floor(st, pair.asset_a, pool.reserve_a)?;
        let vb = xrc::usd_value_floor(st, pair.asset_b, pool.reserve_b)?;
        let sum_v = (va + vb).max(1);
        let na = mul_div_floor(
            pool.reserve_a,
            mul_div_floor(alloc_usd, va, sum_v)?,
            va.max(1),
        )?;
        let nb = mul_div_floor(
            pool.reserve_b,
            mul_div_floor(alloc_usd, vb, sum_v)?,
            vb.max(1),
        )?;
        *shopping.entry(pair.asset_a).or_insert(0) += na;
        *shopping.entry(pair.asset_b).or_insert(0) += nb;
        needs.push((*pair, na, nb));
    }

    let mut deficits = Vec::new();
    let mut surpluses = Vec::new();
    for a in AssetKind::ALL {
        let need = shopping.get(&a).copied().unwrap_or(0);
        let have = combined_pot.get(&a).copied().unwrap_or(0);
        if need > have {
            deficits.push((a, need - have));
        } else if have > need {
            surpluses.push((a, have - need));
        }
    }

    for (def_asset, def_amt) in deficits {
        if def_amt == 0 {
            continue;
        }
        let def_usd = xrc::usd_value_ceil(st, def_asset, def_amt).unwrap_or(0);
        for (sur_asset, sur_avail) in surpluses.iter_mut() {
            if *sur_avail == 0 || def_amt == 0 {
                continue;
            }
            let Ok(want) = xrc::usd_to_asset_floor(st, *sur_asset, def_usd) else {
                continue;
            };
            let swap_in = want.min(*sur_avail);
            if swap_in == 0 {
                continue;
            }
            if let Ok((out, _)) =
                swap_route_exact_in_in_ram(st, *sur_asset, def_asset, swap_in, 1, None)
            {
                *sur_avail -= swap_in;
                *combined_pot.get_mut(sur_asset).unwrap() -= swap_in;
                *combined_pot.entry(def_asset).or_insert(0) += out;
                let _ = def_amt.saturating_sub(out);
                break;
            }
        }
    }

    let mut added_usd_total: u128 = 0;
    for (pair, na, nb) in needs {
        let aa = combined_pot
            .get(&pair.asset_a)
            .copied()
            .unwrap_or(0)
            .min(na);
        let ab = combined_pot
            .get(&pair.asset_b)
            .copied()
            .unwrap_or(0)
            .min(nb);
        if aa == 0 || ab == 0 {
            continue;
        }
        if let Ok((ua, ub)) = add_liquidity_ratio_preserving_in_ram(st, pair, aa, ab) {
            *combined_pot.get_mut(&pair.asset_a).unwrap() -= ua;
            *combined_pot.get_mut(&pair.asset_b).unwrap() -= ub;
            added_usd_total += xrc::usd_value_floor(st, pair.asset_a, ua).unwrap_or(0)
                + xrc::usd_value_floor(st, pair.asset_b, ub).unwrap_or(0);
        }
    }

    if added_usd_total == 0 {
        st.epochs = saved_epochs;
        st.pools = saved_pools;
        st.creator_accrued = saved_creator;
        st.ppl_basket = saved_ppl;
        st.fee_stats = saved_stats;
        return Ok(0);
    }

    let (minted_is, _) =
        mint_is_shares_accounting_at_v_is(st, ac_acct.clone(), added_usd_total, pre_v_is)?;

    // Credit new shares for individual opted-in accounts + keep vault's share growth in `total_is`.
    let ac_own_usd: u128 = per_acct_pot
        .get(&ac_acct)
        .map(|m| {
            m.iter()
                .filter_map(|(a, v)| xrc::usd_value_floor(st, *a, *v).ok())
                .sum()
        })
        .unwrap_or(0);
    let ac_own_is = if pot_usd > 0 {
        mul_div_floor(minted_is, ac_own_usd, pot_usd)?
    } else {
        0
    };
    let mut new_user_is = minted_is.saturating_sub(ac_own_is);

    let prev_total_is = st.auto_compound.total_is;
    st.auto_compound.total_is = prev_total_is.saturating_add(minted_is);
    let base_is_after_vault = prev_total_is.saturating_add(ac_own_is);

    for (acct, m) in per_acct_pot {
        if acct == ac_acct {
            continue;
        }
        let u_usd: u128 = m
            .iter()
            .filter_map(|(a, v)| xrc::usd_value_floor(st, *a, *v).ok())
            .sum();
        if u_usd == 0 || new_user_is == 0 {
            continue;
        }
        let u_is = mul_div_floor(minted_is, u_usd, pot_usd)?.min(new_user_is);
        new_user_is -= u_is;
        let new_shares = if st.auto_compound.total_shares == 0 || base_is_after_vault == 0 {
            u_is
        } else {
            mul_div_floor(u_is, st.auto_compound.total_shares, base_is_after_vault)?
        };
        if new_shares > 0 {
            st.auto_compound.total_shares += new_shares;
            *st.auto_compound.user_shares.entry(acct.owner).or_insert(0) += new_shares;
        }
    }

    let _ = BPS_DENOMINATOR;
    emit_event(format!(
        "EpochAutoCompoundExecuted(ep={}, minted_is={})",
        closed_ep, minted_is
    ));
    Ok(minted_is)
}

async fn send_recovery_transfers(
    closed_ep: u64,
    epoch_start_ns: u64,
    reserve_core: Principal,
    transfers: BTreeMap<AssetKind, u128>,
    ledgers: BTreeMap<AssetKind, (Principal, u128)>,
) -> (
    BTreeMap<AssetKind, u128>,
    BTreeMap<AssetKind, u128>,
    BTreeMap<AssetKind, u128>,
) {
    let mut delivered = BTreeMap::new();
    let mut rejected = BTreeMap::new();
    let mut unknown = BTreeMap::new();

    for (asset, amt) in transfers {
        let Some(&(ledger, fee)) = ledgers.get(&asset) else {
            rejected.insert(asset, amt);
            continue;
        };
        if amt <= fee {
            continue;
        }
        let net = amt - fee;
        let to = if asset == AssetKind::Tti {
            // TTI goes to RETURNED_TTI_VAULT, never burned! (`I-01`, `I-28`)
            Account {
                owner: reserve_core,
                subaccount: Some(returned_tti_vault_subaccount()),
            }
        } else {
            Account {
                owner: reserve_core,
                subaccount: None,
            }
        };
        let mut memo_bytes = b"REC".to_vec();
        memo_bytes.extend_from_slice(&closed_ep.to_le_bytes());
        let args = TransferArg {
            from_subaccount: None,
            to,
            fee: Some(fee.into()),
            created_at_time: Some(epoch_start_ns),
            memo: Some(Memo::from(memo_bytes)),
            amount: net.into(),
        };
        match icrc1_transfer_outcome(ledger, args).await {
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {
                delivered.insert(asset, net);
            }
            CallOutcome::Rejected(_) => {
                rejected.insert(asset, amt);
            }
            CallOutcome::Unknown(_) => {
                unknown.insert(asset, amt);
            }
        }
    }

    (delivered, rejected, unknown)
}

async fn settle_recovery_with_reserve(
    closed_ep: u64,
    reserve_core: Principal,
    delivered: BTreeMap<AssetKind, u128>,
) -> Result<(), ProtocolError> {
    let payload: Vec<(AssetKind, Nat)> = delivered.iter().map(|(a, v)| (*a, (*v).into())).collect();
    let res = Call::bounded_wait(reserve_core, "record_guarantor_recovery")
        .with_args(&(closed_ep, payload))
        .await
        .map_err(|e| {
            ProtocolError::LedgerError(format!("record_guarantor_recovery call failed: {e}"))
        })?;
    let parsed = res
        .candid::<Result<Vec<RecoveryReleaseItem>, ProtocolError>>()
        .map_err(|e| ProtocolError::LedgerError(format!("recovery decode failed: {e}")))??;

    STATE.with(|s| {
        let mut st = s.borrow_mut();
        for item in &parsed {
            if item.fully_recovered {
                st.impaired_guarantors.remove(&item.guarantor);
            }
        }
        emit_event(format!(
            "EpochAutoRecoveryExecuted(ep={}, releases={})",
            closed_ep,
            parsed.len()
        ));
    });
    Ok(())
}

/// Pass 1 (Guarantor Auto-Recovery, Phase 3 / `lending_enabled`): retries earlier pending epochs
/// and batches current closed epoch's impaired guarantor fees + 60% interest share (`§16.3`).
async fn run_pass_1_auto_recovery(closed_ep: u64) -> Result<(), ProtocolError> {
    let (lending_enabled, reserve_opt, pending_keys, ledgers) = STATE.with(|s| {
        let st = s.borrow();
        let mut lmap = BTreeMap::new();
        for asset in AssetKind::ALL {
            if let Ok(l) = asset_ledger(&st, asset) {
                let fee = st
                    .asset_registry
                    .get(&asset)
                    .map(|e| e.transfer_fee)
                    .unwrap_or(0);
                lmap.insert(asset, (l, fee));
            }
        }
        (
            st.config.lending_enabled,
            st.config.reserve_core,
            st.epochs
                .pending_recovery
                .keys()
                .copied()
                .collect::<Vec<_>>(),
            lmap,
        )
    });

    if !lending_enabled {
        emit_event(format!(
            "AutoRecoverySkip(ep={closed_ep}, reason=lending_disabled)"
        ));
        return Ok(());
    }
    let Some(reserve_core) = reserve_opt else {
        emit_event(format!(
            "AutoRecoverySkip(ep={closed_ep}, reason=no_reserve)"
        ));
        return Ok(());
    };

    // 1. Retry pending recovery epochs (`§16.3`)
    for pend_ep in pending_keys {
        let rec_opt = STATE.with(|s| s.borrow().epochs.pending_recovery.get(&pend_ep).cloned());
        let Some(mut rec) = rec_opt else {
            continue;
        };
        if !rec.pending_transfers.is_empty() {
            let (deliv, _rej, unk) = send_recovery_transfers(
                rec.closed_ep,
                rec.epoch_start_ns,
                reserve_core,
                rec.pending_transfers.clone(),
                ledgers.clone(),
            )
            .await;
            for (a, v) in deliv {
                *rec.delivered.entry(a).or_insert(0) += v;
                rec.needs_reserve_record = true;
            }
            rec.pending_transfers = unk;
            STATE.with(|s| {
                s.borrow_mut()
                    .epochs
                    .pending_recovery
                    .insert(pend_ep, rec.clone());
            });
        }
        if rec.needs_reserve_record && !rec.delivered.is_empty() {
            if settle_recovery_with_reserve(pend_ep, reserve_core, rec.delivered.clone())
                .await
                .is_ok()
            {
                STATE.with(|s| {
                    let mut st = s.borrow_mut();
                    if let Some(r) = st.epochs.pending_recovery.get_mut(&pend_ep) {
                        r.needs_reserve_record = false;
                        if r.pending_transfers.is_empty() {
                            st.epochs.pending_recovery.remove(&pend_ep);
                        }
                    }
                });
            }
        }
    }

    // 2. Collect newly accrued fees + recovery_interest_pot for impaired guarantors for `closed_ep`
    let (epoch_start_ns, basket, owner_breakdown) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        let start_ns = st
            .epochs
            .closed_epochs
            .get(&closed_ep)
            .map(|r| r.start_ns)
            .unwrap_or_else(ic_cdk::api::time);
        let impaired: Vec<Principal> = st.impaired_guarantors.iter().copied().collect();
        let mut potential_basket: BTreeMap<AssetKind, u128> = BTreeMap::new();
        let mut owners: Vec<(Principal, BTreeMap<AssetKind, u128>)> = Vec::new();

        for g in &impaired {
            let acct = AccountKey::main(*g);
            let mode = st.fee_routing_modes.get(&acct).copied().unwrap_or_default();
            if mode != FeeRoutingMode::AutoRecoveryThenCompound {
                continue;
            }
            let mut g_map: BTreeMap<AssetKind, u128> = BTreeMap::new();
            for asset in AssetKind::ALL {
                let fee_amt =
                    crate::epochs::compute_epoch_payout_for_account(&st, &acct, closed_ep, asset);
                let int_amt = st
                    .recovery_interest_pot
                    .get(&(*g, asset))
                    .copied()
                    .unwrap_or(0);
                let tot = fee_amt + int_amt;
                if tot > 0 {
                    *g_map.entry(asset).or_insert(0) += tot;
                    *potential_basket.entry(asset).or_insert(0) += tot;
                }
            }
            if !g_map.is_empty() {
                owners.push((*g, g_map));
            }
        }

        let usd_val: u128 = potential_basket
            .iter()
            .filter_map(|(a, v)| xrc::usd_value_floor(&st, *a, *v).ok())
            .sum();
        if usd_val < BATCH_FLOOR_USD_E8S {
            return (start_ns, BTreeMap::new(), Vec::new());
        }

        // Debit before await (`I-25`)
        for (g, _) in &owners {
            let acct = AccountKey::main(*g);
            for asset in AssetKind::ALL {
                let _ = take_epoch_payout_for_account(&mut st, &acct, closed_ep, asset);
                st.recovery_interest_pot.remove(&(*g, asset));
            }
        }
        st.epochs.pending_recovery.insert(
            closed_ep,
            PendingRecoveryRecord {
                closed_ep,
                epoch_start_ns: start_ns,
                pending_transfers: potential_basket.clone(),
                delivered: BTreeMap::new(),
                needs_reserve_record: false,
            },
        );
        (start_ns, potential_basket, owners)
    });

    if basket.is_empty() {
        return Ok(());
    }

    let (delivered, rejected, unknown) =
        send_recovery_transfers(closed_ep, epoch_start_ns, reserve_core, basket, ledgers).await;

    // Restore definitively rejected tokens back to owners' escrow `available`
    if !rejected.is_empty() {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            for (asset, rej_amt) in rejected {
                emit_event(format!(
                    "AutoRecoveryRejected(ep={closed_ep}, asset={asset:?}, amt={rej_amt})"
                ));
                if let Some((first_owner, _)) = owner_breakdown.first() {
                    let _ = escrow::credit_available(&mut st, *first_owner, asset, rej_amt);
                }
            }
        });
    }

    STATE.with(|s| {
        let mut st = s.borrow_mut();
        if let Some(rec) = st.epochs.pending_recovery.get_mut(&closed_ep) {
            rec.pending_transfers = unknown.clone();
            rec.delivered = delivered.clone();
            rec.needs_reserve_record = !delivered.is_empty();
        }
    });

    if !delivered.is_empty() {
        match settle_recovery_with_reserve(closed_ep, reserve_core, delivered).await {
            Ok(()) => {
                STATE.with(|s| {
                    let mut st = s.borrow_mut();
                    if let Some(r) = st.epochs.pending_recovery.get_mut(&closed_ep) {
                        r.needs_reserve_record = false;
                        if r.pending_transfers.is_empty() {
                            st.epochs.pending_recovery.remove(&closed_ep);
                        }
                    }
                });
            }
            Err(e) => {
                emit_event(format!("AutoRecoverySettleErr(ep={closed_ep}, err={e:?})"));
            }
        }
    } else {
        emit_event(format!(
            "AutoRecoveryNoDelivered(ep={closed_ep}, unk={})",
            unknown.len()
        ));
    }

    Ok(())
}

/// Idempotent 15-minute batched router (`§16.3`, `D-18`, `I-28`, `T-49`):
/// Executes Passes 2 (Auto-Compound) and 3 (PPL) synchronously first, then dispatches IS mints,
/// then runs Pass 1 (Auto-Recovery).
pub async fn run_epoch_router(closed_ep: u64, now_ns: u64) -> Result<(), ProtocolError> {
    let (should_run, ac_mint_is, ppl_mint_is, is_ledger) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        if st
            .epochs
            .last_routed_epoch
            .map(|last| closed_ep <= last)
            .unwrap_or(false)
        {
            return Ok::<_, ProtocolError>((false, 0, 0, st.config.is_ledger));
        }
        st.epochs.last_routed_epoch = Some(closed_ep);

        // Sweep PPL's own accrued epoch fees into `ppl_basket` (`I-32`, §3.3)
        let ppl_acct = AccountKey::from_icrc(&ppl_icrc_account());
        for asset in AssetKind::ALL {
            let amt = take_epoch_payout_for_account(&mut st, &ppl_acct, closed_ep, asset);
            if amt > 0 {
                *st.ppl_basket.entry(asset).or_insert(0) += amt;
            }
        }

        // Pass 2: Mutualized Auto-Compound (no await)
        let ac_is = run_pass_2_auto_compound_in_ram(&mut st, closed_ep, now_ns)?;

        // Pass 3: Protocol Permanent Liquidity (no await)
        let ppl_is = match deposit_ppl_basket_in_ram(&mut st, closed_ep, now_ns)? {
            Some((_, minted)) => minted,
            None => 0,
        };

        Ok((true, ac_is, ppl_is, st.config.is_ledger))
    })?;

    if !should_run {
        return Ok(());
    }

    if ac_mint_is > 0 {
        dispatch_minted_is(
            is_ledger,
            auto_compound_icrc_account(),
            ac_mint_is,
            b"ACMP",
            closed_ep,
        )
        .await?;
    }
    if ppl_mint_is > 0 {
        let _ = ppl_subaccount();
        dispatch_minted_is(
            is_ledger,
            ppl_icrc_account(),
            ppl_mint_is,
            b"PPLM",
            closed_ep,
        )
        .await?;
    }

    // Pass 1: Auto-Recovery (only pass with inter-canister transfers)
    let _ = run_pass_1_auto_recovery(closed_ep).await;
    Ok(())
}
