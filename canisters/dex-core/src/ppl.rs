use candid::{CandidType, Nat, Principal};
use icrc_ledger_types::icrc1::account::Account;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use tti_math::{mul_div_floor, BATCH_FLOOR_USD_E8S, BPS_DENOMINATOR, SWAP_FEE_BPS};
use tti_types::{ppl_subaccount, AssetKind, PoolPair, ProtocolError, QuarantineStatus};

use crate::pools::{add_liquidity_ratio_preserving_in_ram, swap_route_exact_in_in_ram};
use crate::state::{emit_event, AccountKey, DexState, STATE};
use crate::xrc;
use crate::zap::{compute_v_is_market_usd_e8s, mint_is_shares_accounting_at_v_is};

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct PplStatusView {
    pub ppl_account: Account,
    pub ppl_is_balance: Nat,
    pub pending_basket: Vec<(AssetKind, Nat)>,
    pub pending_basket_usd_e8s: Nat,
}

pub fn ppl_icrc_account() -> Account {
    Account {
        owner: ic_cdk::api::canister_self(),
        subaccount: Some(ppl_subaccount()),
    }
}

pub fn get_ppl_status() -> PplStatusView {
    let ppl_account = ppl_icrc_account();
    STATE.with(|s| {
        let st = s.borrow();
        let usd: u128 = st
            .ppl_basket
            .iter()
            .filter_map(|(a, v)| xrc::usd_value_floor(&st, *a, *v).ok())
            .sum();
        let basket = st
            .ppl_basket
            .iter()
            .filter(|(_, v)| **v > 0)
            .map(|(a, v)| (*a, (*v).into()))
            .collect();
        PplStatusView {
            ppl_account,
            ppl_is_balance: st.ppl_is_balance.into(),
            pending_basket: basket,
            pending_basket_usd_e8s: usd.into(),
        }
    })
}

/// Returns the shallowest live healthy Core pool (`I-32`, `§16.3` Pass 3).
pub fn shallowest_live_healthy_pool(st: &DexState, now_ns: u64) -> Option<PoolPair> {
    let mut best: Option<(u128, PoolPair)> = None;
    for (pair, pool) in &st.pools {
        if pool.quarantine != QuarantineStatus::Healthy
            || pool.reserve_a == 0
            || pool.reserve_b == 0
        {
            continue;
        }
        if !xrc::xrc_fresh(st, pair.asset_a, now_ns) || !xrc::xrc_fresh(st, pair.asset_b, now_ns) {
            continue;
        }
        if let Ok(tvl) = xrc::pool_tvl_usd_e8s(st, pool) {
            if best.as_ref().map(|(b_tvl, _)| tvl < *b_tvl).unwrap_or(true) {
                best = Some((tvl, *pair));
            }
        }
    }
    best.map(|(_, p)| p)
}

/// Deposits `st.ppl_basket` (when >= `$1.00`) into the shallowest live healthy Core pool in RAM,
/// preserving pool ratio (`I-35`) and minting `IS` strictly to `PROTOCOL_LIQUIDITY_ACCOUNT` (`I-32`).
/// Returns `Ok(Some((target_pair, minted_is)))` if deposited, `Ok(None)` if below `$1` floor or no healthy pool.
pub fn deposit_ppl_basket_in_ram(
    st: &mut DexState,
    closed_ep: u64,
    now_ns: u64,
) -> Result<Option<(PoolPair, u128)>, ProtocolError> {
    let basket_usd: u128 = st
        .ppl_basket
        .iter()
        .filter_map(|(a, amt)| xrc::usd_value_floor(st, *a, *amt).ok())
        .sum();
    if basket_usd < BATCH_FLOOR_USD_E8S {
        return Ok(None);
    }

    let Some(target_pair) = shallowest_live_healthy_pool(st, now_ns) else {
        return Ok(None);
    };

    let pre_v_is = compute_v_is_market_usd_e8s(st)?;
    let mut working = std::mem::take(&mut st.ppl_basket);
    let mut unroutable: BTreeMap<AssetKind, u128> = BTreeMap::new();

    // Step 1: Convert healthy non-target tokens into `target_pair.asset_a` or `target_pair.asset_b`.
    let non_target: Vec<(AssetKind, u128)> = working
        .iter()
        .filter(|(a, v)| **v > 0 && **a != target_pair.asset_a && **a != target_pair.asset_b)
        .map(|(a, v)| (*a, *v))
        .collect();

    for (src, amt) in non_target {
        working.remove(&src);
        let cur_a_usd = xrc::usd_value_floor(
            st,
            target_pair.asset_a,
            working.get(&target_pair.asset_a).copied().unwrap_or(0),
        )
        .unwrap_or(0);
        let cur_b_usd = xrc::usd_value_floor(
            st,
            target_pair.asset_b,
            working.get(&target_pair.asset_b).copied().unwrap_or(0),
        )
        .unwrap_or(0);
        let preferred = if cur_a_usd <= cur_b_usd {
            target_pair.asset_a
        } else {
            target_pair.asset_b
        };
        let fallback = if preferred == target_pair.asset_a {
            target_pair.asset_b
        } else {
            target_pair.asset_a
        };

        if let Ok((out, _)) = swap_route_exact_in_in_ram(st, src, preferred, amt, 1, None) {
            *working.entry(preferred).or_insert(0) += out;
        } else if let Ok((out, _)) = swap_route_exact_in_in_ram(st, src, fallback, amt, 1, None) {
            *working.entry(fallback).or_insert(0) += out;
        } else {
            *unroutable.entry(src).or_insert(0) += amt;
        }
    }

    // Step 2: Balance `(amt_a, amt_b)` toward target pool's reserve ratio with at most one swap if skewed.
    let mut amt_a = working.remove(&target_pair.asset_a).unwrap_or(0);
    let mut amt_b = working.remove(&target_pair.asset_b).unwrap_or(0);

    if let Some(pool) = st.pools.get(&target_pair).cloned() {
        if pool.reserve_a > 0 && pool.reserve_b > 0 {
            let b_needed_for_a = mul_div_floor(amt_a, pool.reserve_b, pool.reserve_a).unwrap_or(0);
            if amt_a > 0 && amt_b < b_needed_for_a {
                // Excess A relative to B: swap ~half of A excess into B
                let a_matched = mul_div_floor(amt_b, pool.reserve_a, pool.reserve_b).unwrap_or(0);
                let excess_a = amt_a.saturating_sub(a_matched);
                let swap_in = excess_a / 2;
                if swap_in > 0 {
                    if let Ok((out_b, _)) = swap_route_exact_in_in_ram(
                        st,
                        target_pair.asset_a,
                        target_pair.asset_b,
                        swap_in,
                        1,
                        None,
                    ) {
                        amt_a -= swap_in;
                        amt_b += out_b;
                    }
                }
            } else {
                let a_needed_for_b =
                    mul_div_floor(amt_b, pool.reserve_a, pool.reserve_b).unwrap_or(0);
                if amt_b > 0 && amt_a < a_needed_for_b {
                    let b_matched =
                        mul_div_floor(amt_a, pool.reserve_b, pool.reserve_a).unwrap_or(0);
                    let excess_b = amt_b.saturating_sub(b_matched);
                    let swap_in = excess_b / 2;
                    if swap_in > 0 {
                        if let Ok((out_a, _)) = swap_route_exact_in_in_ram(
                            st,
                            target_pair.asset_b,
                            target_pair.asset_a,
                            swap_in,
                            1,
                            None,
                        ) {
                            amt_b -= swap_in;
                            amt_a += out_a;
                        }
                    }
                }
            }
        }
    }

    let _ = (BPS_DENOMINATOR, SWAP_FEE_BPS);

    if amt_a == 0 || amt_b == 0 {
        if amt_a > 0 {
            *unroutable.entry(target_pair.asset_a).or_insert(0) += amt_a;
        }
        if amt_b > 0 {
            *unroutable.entry(target_pair.asset_b).or_insert(0) += amt_b;
        }
        st.ppl_basket = unroutable;
        return Ok(None);
    }

    let (used_a, used_b) = add_liquidity_ratio_preserving_in_ram(st, target_pair, amt_a, amt_b)?;
    let rem_a = amt_a.saturating_sub(used_a);
    let rem_b = amt_b.saturating_sub(used_b);
    if rem_a > 0 {
        *unroutable.entry(target_pair.asset_a).or_insert(0) += rem_a;
    }
    if rem_b > 0 {
        *unroutable.entry(target_pair.asset_b).or_insert(0) += rem_b;
    }
    st.ppl_basket = unroutable;

    let added_usd = xrc::usd_value_floor(st, target_pair.asset_a, used_a)?
        .saturating_add(xrc::usd_value_floor(st, target_pair.asset_b, used_b)?);
    if added_usd == 0 {
        return Ok(None);
    }

    let ppl_acct = AccountKey::from_icrc(&ppl_icrc_account());
    let (minted_is, _) = mint_is_shares_accounting_at_v_is(st, ppl_acct, added_usd, pre_v_is)?;
    st.ppl_is_balance = st.ppl_is_balance.saturating_add(minted_is);

    emit_event(format!(
        "PPLDeposited(ep={}, pair={:?}/{:?}, used_a={}, used_b={}, minted_is={})",
        closed_ep, target_pair.asset_a, target_pair.asset_b, used_a, used_b, minted_is
    ));
    Ok(Some((target_pair, minted_is)))
}

/// Permanently blocks transferring or burning `PROTOCOL_LIQUIDITY_ACCOUNT` IS (`I-32`, `T-53`).
pub fn reject_ppl_transfer_or_burn(_caller: Principal) -> Result<(), ProtocolError> {
    Err(ProtocolError::Unauthorized(
        "PPL IS in PROTOCOL_LIQUIDITY_ACCOUNT is permanent, non-transferable, and non-burnable (I-32)".into(),
    ))
}
