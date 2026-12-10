use candid::{Nat, Principal};
use icrc_ledger_types::icrc1::account::Account;
use icrc_ledger_types::icrc1::transfer::TransferArg;
use icrc_ledger_types::icrc2::transfer_from::TransferFromArgs;
use std::collections::VecDeque;
use tti_ic::{icrc1_fee, icrc1_transfer_outcome, icrc2_transfer_from_outcome, CallOutcome};
use tti_math::{
    abs_diff_bps, constant_product_exact_in, constant_product_exact_out,
    constant_product_impact_bps, floor_sqrt_u128, mul_div_floor, split_swap_fee, BPS_DENOMINATOR,
    MAX_CONV_SLIPPAGE_BPS, POOL_OPEN_PARITY_BPS, POOL_OPEN_SIDE_USD_E8S, SWAP_FEE_BPS,
};
use tti_types::{
    all_canonical_core_pairs, AssetKind, ClientTxKey, CorePoolView, PoolPair, ProtocolError,
    ProtocolPhase, QuarantineStatus,
};

use crate::escrow;
use crate::state::{
    asset_ledger, charge_tti_fixed_fee, check_or_record_tx_key, emit_event, ensure_not_paused,
    ensure_reserve_core, store_tx_outcome, CorePool, DexState, InFlightGuard, STATE,
};
use crate::xrc;

pub fn list_live_core_is_pools() -> Vec<CorePoolView> {
    STATE.with(|s| {
        let st = s.borrow();
        let total_healthy_tvl: u128 = st
            .pools
            .values()
            .filter(|p| p.quarantine == QuarantineStatus::Healthy)
            .filter_map(|p| xrc::pool_tvl_usd_e8s(&st, p).ok())
            .sum();

        st.pools
            .values()
            .map(|p| {
                let (sa, sb) = p.safe_reserves();
                let tvl = xrc::pool_tvl_usd_e8s(&st, p).unwrap_or(0);
                let safe_tvl = xrc::pool_safe_tvl_usd_e8s(&st, p).unwrap_or(0);
                let weight_bps =
                    if p.quarantine == QuarantineStatus::Healthy && total_healthy_tvl > 0 {
                        mul_div_floor(tvl, BPS_DENOMINATOR, total_healthy_tvl).unwrap_or(0) as u64
                    } else {
                        0
                    };
                let delist_deadline = st.delistings.get(&p.pair).map(|d| d.deadline_ns);
                CorePoolView {
                    pair: p.pair,
                    reserve_a: p.reserve_a.into(),
                    reserve_b: p.reserve_b.into(),
                    safe_reserve_a: sa.into(),
                    safe_reserve_b: sb.into(),
                    tvl_usd_e8s: tvl.into(),
                    safe_tvl_usd_e8s: safe_tvl.into(),
                    weight_bps,
                    quarantine: p.quarantine.clone(),
                    delisting_deadline_ns: delist_deadline,
                    created_at_ns: p.created_at_ns,
                }
            })
            .collect()
    })
}

pub fn list_dormant_whitelisted_pairs() -> Vec<PoolPair> {
    STATE.with(|s| {
        let st = s.borrow();
        all_canonical_core_pairs()
            .into_iter()
            .filter(|p| !st.pools.contains_key(p))
            .collect()
    })
}

/// Applies 70/20/10 split for any Core swap, internal conversion, or weight-deviation fee (`§16.1`, `I-10`).
pub fn record_split_fee(st: &mut DexState, token: AssetKind, fee: u128) {
    if fee == 0 {
        return;
    }
    let (to_lps, to_creator, to_ppl) = split_swap_fee(fee);
    *st.epochs.current_fee_pot.entry(token).or_insert(0) += to_lps;
    *st.creator_accrued.entry(token).or_insert(0) += to_creator;
    *st.ppl_basket.entry(token).or_insert(0) += to_ppl;

    *st.fee_stats.total_lp_fees.entry(token).or_insert(0) += to_lps;
    *st.fee_stats.total_creator_fees.entry(token).or_insert(0) += to_creator;
    *st.fee_stats.total_ppl_fees.entry(token).or_insert(0) += to_ppl;
}

/// Atomic on-demand Core pool check / instantiation (`$100 + $100` at `+-50 bps` parity, `§16.2`).
/// Does NOT mint IS itself; returns `true` if newly instantiated, `false` if already live & healthy.
pub fn ensure_or_instantiate_core_pool(
    st: &mut DexState,
    pair: PoolPair,
    supplied_a: u128,
    supplied_b: u128,
    now_ns: u64,
    skip_parity: bool,
) -> Result<bool, ProtocolError> {
    // Re-verify canonical & cross-stable firewall (`I-04`, `I-06`)
    let canonical = PoolPair::canonical(pair.asset_a, pair.asset_b)?;
    if canonical != pair {
        return Err(ProtocolError::InvalidInput(
            "non-canonical pair ordering".into(),
        ));
    }
    if let Some(pool) = st.pools.get(&pair) {
        if pool.quarantine != QuarantineStatus::Healthy {
            return Err(ProtocolError::Quarantined(format!(
                "pool {:?}/{:?} is quarantined",
                pair.asset_a, pair.asset_b
            )));
        }
        return Ok(false);
    }
    if st.pools.len() >= st.config.max_core_pools {
        return Err(ProtocolError::CapReached(format!(
            "MAX_CORE_POOLS ({}) reached",
            st.config.max_core_pools
        )));
    }
    if supplied_a == 0 || supplied_b == 0 {
        return Err(ProtocolError::BelowThreshold(
            "pool opening requires non-zero deposits on both sides".into(),
        ));
    }
    // Check XRC freshness for both sides
    let _pa = xrc::price_usd_e8s_fresh(st, pair.asset_a, now_ns)?;
    let _pb = xrc::price_usd_e8s_fresh(st, pair.asset_b, now_ns)?;
    let val_a = xrc::usd_value_floor(st, pair.asset_a, supplied_a)?;
    let val_b = xrc::usd_value_floor(st, pair.asset_b, supplied_b)?;

    if val_a < POOL_OPEN_SIDE_USD_E8S || val_b < POOL_OPEN_SIDE_USD_E8S {
        return Err(ProtocolError::BelowThreshold(format!(
            "opening threshold is $100/side (got val_a={}, val_b={} e8s USD)",
            val_a, val_b
        )));
    }
    if !skip_parity {
        let diff_bps = abs_diff_bps(val_a, val_b)?;
        if diff_bps > POOL_OPEN_PARITY_BPS {
            return Err(ProtocolError::OffParity(format!(
                "opening parity deviation {} bps exceeds +-{} bps",
                diff_bps, POOL_OPEN_PARITY_BPS
            )));
        }
    }

    let tvl = val_a.saturating_add(val_b);
    let _ = SWAP_FEE_BPS;
    st.pools.insert(
        pair,
        CorePool {
            pair,
            reserve_a: supplied_a,
            reserve_b: supplied_b,
            created_at_ns: now_ns,
            reference_tvl_usd_e8s: tvl,
            reference_k: supplied_a.saturating_mul(supplied_b),
            quarantine: QuarantineStatus::Healthy,
            twap_samples: VecDeque::new(),
        },
    );
    Ok(true)
}

/// Finds a healthy `1`-hop or `2`-hop route between `asset_in` and `asset_out`.
pub fn find_healthy_route(
    st: &DexState,
    asset_in: AssetKind,
    asset_out: AssetKind,
) -> Option<Vec<(PoolPair, AssetKind, AssetKind)>> {
    if asset_in == asset_out {
        return None;
    }
    if let Ok(direct) = PoolPair::canonical(asset_in, asset_out) {
        if let Some(p) = st.pools.get(&direct) {
            if p.quarantine == QuarantineStatus::Healthy && p.reserve_a > 0 && p.reserve_b > 0 {
                return Some(vec![(direct, asset_in, asset_out)]);
            }
        }
    }
    // Check 2-hop routes via hubs (`CkBtc`, `Tti`, `Icp`, `CkEth`, `CkUsdc`, `CkUsdt`), pick deepest bottleneck USD TVL.
    let mut best: Option<(u128, Vec<(PoolPair, AssetKind, AssetKind)>)> = None;
    for mid in AssetKind::ALL {
        if mid == asset_in || mid == asset_out {
            continue;
        }
        let (Ok(p1), Ok(p2)) = (
            PoolPair::canonical(asset_in, mid),
            PoolPair::canonical(mid, asset_out),
        ) else {
            continue;
        };
        let (Some(pool1), Some(pool2)) = (st.pools.get(&p1), st.pools.get(&p2)) else {
            continue;
        };
        if pool1.quarantine != QuarantineStatus::Healthy
            || pool2.quarantine != QuarantineStatus::Healthy
            || pool1.reserve_a == 0
            || pool1.reserve_b == 0
            || pool2.reserve_a == 0
            || pool2.reserve_b == 0
        {
            continue;
        }
        let tvl1 = xrc::pool_tvl_usd_e8s(st, pool1).unwrap_or(0);
        let tvl2 = xrc::pool_tvl_usd_e8s(st, pool2).unwrap_or(0);
        let bottleneck = tvl1.min(tvl2);
        if best.as_ref().map(|(b, _)| bottleneck > *b).unwrap_or(true) {
            best = Some((bottleneck, vec![(p1, asset_in, mid), (p2, mid, asset_out)]));
        }
    }
    best.map(|(_, r)| r)
}

pub fn get_pool_reserves(
    pool: &CorePool,
    token_in: AssetKind,
) -> Result<(u128, u128), ProtocolError> {
    if pool.pair.asset_a == token_in {
        Ok((pool.reserve_a, pool.reserve_b))
    } else if pool.pair.asset_b == token_in {
        Ok((pool.reserve_b, pool.reserve_a))
    } else {
        Err(ProtocolError::InvalidInput("token not in pool".into()))
    }
}

pub fn apply_swap_exact_in_single_hop_in_ram(
    st: &mut DexState,
    pair: PoolPair,
    token_in: AssetKind,
    amount_in: u128,
) -> Result<(u128, u128, u128), ProtocolError> {
    let pool = st
        .pools
        .get(&pair)
        .ok_or_else(|| ProtocolError::NotFound("pool not instantiated".into()))?;
    if pool.quarantine != QuarantineStatus::Healthy {
        return Err(ProtocolError::Quarantined("pool quarantined".into()));
    }
    let (res_in, res_out) = get_pool_reserves(pool, token_in)?;
    let (amount_out, fee) = constant_product_exact_in(amount_in, res_in, res_out)?;
    if amount_out == 0 {
        return Err(ProtocolError::BelowThreshold(
            "swap output rounds to zero".into(),
        ));
    }
    let impact = constant_product_impact_bps(amount_in - fee, res_in)?;
    let net_in = amount_in - fee;

    let pool_mut = st.pools.get_mut(&pair).unwrap();
    if pool_mut.pair.asset_a == token_in {
        pool_mut.reserve_a += net_in;
        pool_mut.reserve_b -= amount_out;
    } else {
        pool_mut.reserve_b += net_in;
        pool_mut.reserve_a -= amount_out;
    }
    record_split_fee(st, token_in, fee);
    Ok((amount_out, fee, impact))
}

/// Executes a `1`- or `2`-hop `exact_in` route atomically in RAM, returning `(amount_out, max_hop_impact_bps)`.
pub fn swap_route_exact_in_in_ram(
    st: &mut DexState,
    asset_in: AssetKind,
    asset_out: AssetKind,
    amount_in: u128,
    min_out: u128,
    max_impact_bps: Option<u128>,
) -> Result<(u128, u128), ProtocolError> {
    let route = find_healthy_route(st, asset_in, asset_out).ok_or_else(|| {
        ProtocolError::NotFound(format!(
            "no healthy Core route for {:?} -> {:?}",
            asset_in, asset_out
        ))
    })?;
    // Clone pools snapshot so if 2nd hop or guard fails, pool state rolls back cleanly in RAM (`I-25`).
    let saved_pools = st.pools.clone();
    let saved_creator = st.creator_accrued.clone();
    let saved_ppl = st.ppl_basket.clone();
    let saved_fee_pot = st.epochs.current_fee_pot.clone();
    let saved_stats = st.fee_stats.clone();

    let mut cur_amount = amount_in;
    let mut max_imp = 0u128;
    for (pair, hop_in, _hop_out) in route {
        match apply_swap_exact_in_single_hop_in_ram(st, pair, hop_in, cur_amount) {
            Ok((out, _fee, imp)) => {
                cur_amount = out;
                max_imp = max_imp.max(imp);
                if let Some(limit) = max_impact_bps {
                    if imp > limit {
                        st.pools = saved_pools;
                        st.creator_accrued = saved_creator;
                        st.ppl_basket = saved_ppl;
                        st.epochs.current_fee_pot = saved_fee_pot;
                        st.fee_stats = saved_stats;
                        return Err(ProtocolError::ImpactExceeded(format!(
                            "hop impact {} bps > {} bps",
                            imp, limit
                        )));
                    }
                }
            }
            Err(e) => {
                st.pools = saved_pools;
                st.creator_accrued = saved_creator;
                st.ppl_basket = saved_ppl;
                st.epochs.current_fee_pot = saved_fee_pot;
                st.fee_stats = saved_stats;
                return Err(e);
            }
        }
    }

    if cur_amount < min_out {
        st.pools = saved_pools;
        st.creator_accrued = saved_creator;
        st.ppl_basket = saved_ppl;
        st.epochs.current_fee_pot = saved_fee_pot;
        st.fee_stats = saved_stats;
        return Err(ProtocolError::SlippageExceeded(format!(
            "amount_out {} < min_out {}",
            cur_amount, min_out
        )));
    }
    Ok((cur_amount, max_imp))
}

/// Executes a `1`- or `2`-hop `exact_out` swap atomically in RAM, returning `(amount_in_gross, total_fee_first_hop)`.
pub fn swap_route_exact_out_in_ram(
    st: &mut DexState,
    asset_in: AssetKind,
    asset_out: AssetKind,
    amount_out: u128,
    max_in: u128,
) -> Result<u128, ProtocolError> {
    let route = find_healthy_route(st, asset_in, asset_out).ok_or_else(|| {
        ProtocolError::NotFound(format!(
            "no healthy Core route for {:?} -> {:?}",
            asset_in, asset_out
        ))
    })?;
    let saved_pools = st.pools.clone();
    let saved_creator = st.creator_accrued.clone();
    let saved_ppl = st.ppl_basket.clone();
    let saved_fee_pot = st.epochs.current_fee_pot.clone();
    let saved_stats = st.fee_stats.clone();

    // Solve exact_out backwards across hops
    let mut hop_amounts: Vec<(PoolPair, AssetKind, u128, u128, u128)> = Vec::new();
    let mut needed_out = amount_out;
    for (pair, hop_in, _) in route.iter().rev() {
        let pool = st.pools.get(pair).unwrap();
        let (res_in, res_out) = get_pool_reserves(pool, *hop_in)?;
        let (in_gross, fee) = match constant_product_exact_out(needed_out, res_in, res_out) {
            Ok(v) => v,
            Err(e) => {
                return Err(e);
            }
        };
        hop_amounts.push((*pair, *hop_in, in_gross, needed_out, fee));
        needed_out = in_gross;
    }
    if needed_out > max_in {
        return Err(ProtocolError::SlippageExceeded(format!(
            "required input {} > max_in {}",
            needed_out, max_in
        )));
    }

    // Apply forward
    for (pair, hop_in, in_gross, hop_out, fee) in hop_amounts.into_iter().rev() {
        let net_in = in_gross - fee;
        if let Some(pool_mut) = st.pools.get_mut(&pair) {
            if pool_mut.pair.asset_a == hop_in {
                pool_mut.reserve_a += net_in;
                pool_mut.reserve_b -= hop_out;
            } else {
                pool_mut.reserve_b += net_in;
                pool_mut.reserve_a -= hop_out;
            }
        } else {
            st.pools = saved_pools;
            st.creator_accrued = saved_creator;
            st.ppl_basket = saved_ppl;
            st.epochs.current_fee_pot = saved_fee_pot;
            st.fee_stats = saved_stats;
            return Err(ProtocolError::NotFound("pool missing".into()));
        }
        record_split_fee(st, hop_in, fee);
    }

    Ok(needed_out)
}

/// Public Core swap (`exact_in`) executed synchronously against `caller`'s custodial `available` escrow.
pub fn swap_exact_in_core(
    caller: Principal,
    asset_in: AssetKind,
    asset_out: AssetKind,
    amount_in: Nat,
    min_out: Nat,
    tx_key: ClientTxKey,
) -> Result<Nat, ProtocolError> {
    let amt_in: u128 = amount_in
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("amount_in overflow".into()))?;
    let min_o: u128 = min_out
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("min_out overflow".into()))?;
    if amt_in == 0 || asset_in == asset_out {
        return Err(ProtocolError::InvalidInput(
            "invalid swap assets or amount".into(),
        ));
    }
    if let Some(prev) = check_or_record_tx_key(caller, &tx_key)? {
        return Ok(prev.value_e8s.into());
    }

    let now_ns = ic_cdk::api::time();
    let out = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        let avail = escrow::available_u128(&st, caller, asset_in)?;
        let needed_total =
            if asset_in == AssetKind::Tti && !crate::state::is_protocol_account(&st, caller) {
                amt_in
                    .checked_add(tti_math::TTI_TRANSFER_FEE_E8S)
                    .ok_or_else(|| ProtocolError::Overflow("TTI fee add overflow".into()))?
            } else {
                amt_in
            };
        if avail < needed_total {
            return Err(ProtocolError::InsufficientEscrowBalance {
                required: needed_total.into(),
                available: avail.into(),
            });
        }
        // Snapshot & charge fixed TTI fee if applicable (`I-31`, `T-54`)
        let saved_escrow = st.escrow.clone();
        let saved_creator = st.creator_accrued.clone();
        let saved_stats = st.fee_stats.clone();
        if asset_in == AssetKind::Tti {
            charge_tti_fixed_fee(&mut st, caller)?;
        }
        if let Err(e) = escrow::debit_available(&mut st, caller, asset_in, amt_in) {
            st.escrow = saved_escrow;
            st.creator_accrued = saved_creator;
            st.fee_stats = saved_stats;
            return Err(e);
        }
        match swap_route_exact_in_in_ram(&mut st, asset_in, asset_out, amt_in, min_o, None) {
            Ok((out, _)) => {
                escrow::credit_available(&mut st, caller, asset_out, out)?;
                Ok(out)
            }
            Err(e) => {
                st.escrow = saved_escrow;
                st.creator_accrued = saved_creator;
                st.fee_stats = saved_stats;
                Err(e)
            }
        }
    })?;

    store_tx_outcome(
        &tx_key,
        format!("swap_in:{asset_in:?}->{asset_out:?}"),
        out,
        now_ns,
    );
    Ok(out.into())
}

/// Public Core swap (`exact_out`) executed synchronously against `caller`'s custodial `available` escrow.
pub fn swap_exact_out_core(
    caller: Principal,
    asset_in: AssetKind,
    asset_out: AssetKind,
    amount_out: Nat,
    max_in: Nat,
    tx_key: ClientTxKey,
) -> Result<Nat, ProtocolError> {
    let amt_out: u128 = amount_out
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("amount_out overflow".into()))?;
    let max_i: u128 = max_in
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("max_in overflow".into()))?;
    if amt_out == 0 || asset_in == asset_out {
        return Err(ProtocolError::InvalidInput(
            "invalid swap assets or amount".into(),
        ));
    }
    if let Some(prev) = check_or_record_tx_key(caller, &tx_key)? {
        return Ok(prev.value_e8s.into());
    }

    let now_ns = ic_cdk::api::time();
    let gross_in = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        let avail = escrow::available_u128(&st, caller, asset_in)?;

        let needed_max = max_i
            .checked_add(
                if asset_in == AssetKind::Tti && !crate::state::is_protocol_account(&st, caller) {
                    tti_math::TTI_TRANSFER_FEE_E8S
                } else {
                    0
                },
            )
            .ok_or_else(|| ProtocolError::Overflow("max_in fee add overflow".into()))?;
        if avail < needed_max {
            return Err(ProtocolError::InsufficientEscrowBalance {
                required: needed_max.into(),
                available: avail.into(),
            });
        }

        let saved_pools = st.pools.clone();
        let saved_escrow = st.escrow.clone();
        let saved_creator = st.creator_accrued.clone();
        let saved_ppl = st.ppl_basket.clone();
        let saved_pot = st.epochs.current_fee_pot.clone();
        let saved_stats = st.fee_stats.clone();
        let tti_fee = if asset_in == AssetKind::Tti {
            charge_tti_fixed_fee(&mut st, caller)?
        } else {
            0
        };

        let gross_in =
            match swap_route_exact_out_in_ram(&mut st, asset_in, asset_out, amt_out, max_i) {
                Ok(v) => v,
                Err(e) => {
                    st.pools = saved_pools;
                    st.escrow = saved_escrow;
                    st.creator_accrued = saved_creator;
                    st.ppl_basket = saved_ppl;
                    st.epochs.current_fee_pot = saved_pot;
                    st.fee_stats = saved_stats;
                    return Err(e);
                }
            };

        if let Err(e) = escrow::debit_available(&mut st, caller, asset_in, gross_in) {
            st.pools = saved_pools;
            st.escrow = saved_escrow;
            st.creator_accrued = saved_creator;
            st.ppl_basket = saved_ppl;
            st.epochs.current_fee_pot = saved_pot;
            st.fee_stats = saved_stats;
            let _ = tti_fee;
            return Err(e);
        }
        escrow::credit_available(&mut st, caller, asset_out, amt_out)?;
        Ok(gross_in)
    })?;

    store_tx_outcome(
        &tx_key,
        format!("swap_out:{asset_in:?}->{asset_out:?}"),
        gross_in,
        now_ns,
    );
    Ok(gross_in.into())
}

/// Ratio-preserving liquidity addition (`I-35`). Returns exact `(used_a, used_b)` consumed.
pub fn add_liquidity_ratio_preserving_in_ram(
    st: &mut DexState,
    pair: PoolPair,
    amt_a: u128,
    amt_b: u128,
) -> Result<(u128, u128), ProtocolError> {
    let pool = st
        .pools
        .get_mut(&pair)
        .ok_or_else(|| ProtocolError::NotFound("pool not instantiated".into()))?;
    if pool.quarantine != QuarantineStatus::Healthy {
        return Err(ProtocolError::Quarantined("pool quarantined".into()));
    }
    if pool.reserve_a == 0 || pool.reserve_b == 0 {
        return Err(ProtocolError::InvalidInput("empty pool reserves".into()));
    }
    // Maximize balanced deposit without exceeding `(amt_a, amt_b)`:
    let b_for_a = mul_div_floor(amt_a, pool.reserve_b, pool.reserve_a)?;
    let (used_a, used_b) = if b_for_a <= amt_b {
        (amt_a, b_for_a)
    } else {
        let a_for_b = mul_div_floor(amt_b, pool.reserve_a, pool.reserve_b)?;
        (a_for_b, amt_b)
    };
    pool.reserve_a += used_a;
    pool.reserve_b += used_b;
    Ok((used_a, used_b))
}

/// Returns maximum `amount_in` for `asset_in -> CkBtc` honoring `max_impact_bps` across the first hop (`D-02`, `R-03`).
pub fn quote_max_conversion_slice(
    asset_in: AssetKind,
    max_impact_bps: u64,
) -> Result<(Nat, Nat), ProtocolError> {
    if asset_in == AssetKind::CkBtc || asset_in == AssetKind::Tti {
        return Ok((0u64.into(), 0u64.into()));
    }
    STATE.with(|s| {
        let st = s.borrow();
        let Some(route) = find_healthy_route(&st, asset_in, AssetKind::CkBtc) else {
            return Ok((0u64.into(), 0u64.into()));
        };
        let (first_pair, hop_in, _) = route[0];
        let pool = st.pools.get(&first_pair).unwrap();
        let (res_in, _) = get_pool_reserves(pool, hop_in)?;
        let max_in = tti_math::max_input_for_impact_bps(res_in, max_impact_bps as u128)?;
        let usd = xrc::usd_value_floor(&st, asset_in, max_in).unwrap_or(0);
        Ok((max_in.into(), usd.into()))
    })
}

/// Reserve one-way `ckBTC` exact-in conversion hook called by `reserve-core` (`§16.4`, `T-57`, `T-58`).
pub async fn reserve_swap_exact_in(
    caller: Principal,
    asset_in: AssetKind,
    amount_in: Nat,
    asset_out: AssetKind,
    min_out: Nat,
    max_impact_bps: u64,
    memo: Vec<u8>,
) -> Result<Nat, ProtocolError> {
    let amt_in: u128 = amount_in
        .0
        .clone()
        .try_into()
        .map_err(|_| ProtocolError::Overflow("amount_in overflow".into()))?;
    let min_o: u128 = min_out
        .0
        .clone()
        .try_into()
        .map_err(|_| ProtocolError::Overflow("min_out overflow".into()))?;
    if amt_in == 0 || asset_in == AssetKind::Tti {
        return Err(ProtocolError::InvalidInput(
            "invalid reserve conversion asset".into(),
        ));
    }
    let _guard = InFlightGuard::acquire(caller)?;

    let (ledger_in, ledger_out, fee_out) = STATE.with(|s| {
        let st = s.borrow();
        ensure_not_paused(&st)?;
        ensure_reserve_core(&st, caller)?;
        let lin = asset_ledger(&st, asset_in)?;
        let lout = asset_ledger(&st, asset_out)?;
        let fout = st
            .asset_registry
            .get(&asset_out)
            .map(|e| e.transfer_fee)
            .unwrap_or(0);
        Ok::<_, ProtocolError>((lin, lout, fout))
    })?;

    let self_id = ic_cdk::api::canister_self();
    let now_ns = ic_cdk::api::time();
    let pull_args = TransferFromArgs {
        spender_subaccount: None,
        from: Account {
            owner: caller,
            subaccount: None,
        },
        to: Account {
            owner: self_id,
            subaccount: None,
        },
        amount: amount_in.clone(),
        fee: None,
        memo: Some(icrc_ledger_types::icrc1::transfer::Memo::from(memo.clone())),
        created_at_time: Some(now_ns),
    };

    match icrc2_transfer_from_outcome(ledger_in, pull_args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {}
        CallOutcome::Rejected(msg) => return Err(ProtocolError::LedgerError(msg)),
        CallOutcome::Unknown(msg) => return Err(ProtocolError::Pending(msg)),
    }

    let now_after = ic_cdk::api::time();
    let swap_res = STATE.with(|s| {
        let mut st = s.borrow_mut();
        if !xrc::xrc_fresh(&st, asset_in, now_after) || !xrc::xrc_fresh(&st, asset_out, now_after) {
            return Err(ProtocolError::OracleStaleOrUnavailable(
                "XRC cache stale during reserve conversion".into(),
            ));
        }

        let (out, _imp) = swap_route_exact_in_in_ram(
            &mut st,
            asset_in,
            asset_out,
            amt_in,
            min_o,
            Some(max_impact_bps as u128),
        )?;

        // The caller (reserve-core) owns the XRC-floor policy and passes an explicit `min_out`; the
        // dex only enforces that floor plus the per-slice impact cap.
        Ok(out)
    });

    match swap_res {
        Ok(out) => {
            let send_amt = out.saturating_sub(fee_out);
            let out_args = TransferArg {
                from_subaccount: None,
                to: Account {
                    owner: caller,
                    subaccount: None,
                },
                fee: Some(fee_out.into()),
                created_at_time: Some(ic_cdk::api::time()),
                memo: Some(icrc_ledger_types::icrc1::transfer::Memo::from(memo)),
                amount: send_amt.into(),
            };
            match icrc1_transfer_outcome(ledger_out, out_args).await {
                CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {
                    emit_event(format!(
                        "ReserveSwapExactIn({:?}->{:?}, in={}, out={})",
                        asset_in, asset_out, amt_in, send_amt
                    ));
                    Ok(send_amt.into())
                }
                CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
                    STATE.with(|s| {
                        escrow::credit_claimable(
                            &mut s.borrow_mut(),
                            caller,
                            tti_types::EscrowAsset::Core(asset_out),
                            out,
                        );
                    });
                    Err(ProtocolError::LedgerError(msg))
                }
            }
        }
        Err(swap_err) => {
            // Return pulled input untouched back to `reserve-core` (`§16.4`, `T-13`).
            let fee_in = STATE.with(|s| {
                s.borrow()
                    .asset_registry
                    .get(&asset_in)
                    .map(|e| e.transfer_fee)
                    .unwrap_or(0)
            });
            let refund_amt = amt_in.saturating_sub(fee_in);
            let refund_args = TransferArg {
                from_subaccount: None,
                to: Account {
                    owner: caller,
                    subaccount: None,
                },
                fee: Some(fee_in.into()),
                created_at_time: Some(ic_cdk::api::time()),
                memo: Some(icrc_ledger_types::icrc1::transfer::Memo::from(memo)),
                amount: refund_amt.into(),
            };
            let _ = icrc1_transfer_outcome(ledger_in, refund_args).await;
            Err(swap_err)
        }
    }
}

/// Reserve one-way `ckBTC` exact-out conversion at mint time (`§5.2a`, `T-07`, `T-13`).
/// Pulls `max_in` from `reserve-core`, swaps for exact `amount_out`, sends `amount_out` + unspent `asset_in` back.
pub async fn reserve_swap_exact_out(
    caller: Principal,
    asset_in: AssetKind,
    max_in: Nat,
    asset_out: AssetKind,
    amount_out: Nat,
    memo: Vec<u8>,
) -> Result<(Nat, Nat), ProtocolError> {
    let max_i: u128 = max_in
        .0
        .clone()
        .try_into()
        .map_err(|_| ProtocolError::Overflow("max_in overflow".into()))?;
    let amt_out: u128 = amount_out
        .0
        .clone()
        .try_into()
        .map_err(|_| ProtocolError::Overflow("amount_out overflow".into()))?;
    if max_i == 0 || amt_out == 0 || asset_in == AssetKind::Tti {
        return Err(ProtocolError::InvalidInput(
            "invalid reserve exact_out".into(),
        ));
    }
    let _guard = InFlightGuard::acquire(caller)?;

    let (ledger_in, ledger_out, fee_in, fee_out) = STATE.with(|s| {
        let st = s.borrow();
        ensure_not_paused(&st)?;
        ensure_reserve_core(&st, caller)?;
        let lin = asset_ledger(&st, asset_in)?;
        let lout = asset_ledger(&st, asset_out)?;
        let fin = st
            .asset_registry
            .get(&asset_in)
            .map(|e| e.transfer_fee)
            .unwrap_or(0);
        let fout = st
            .asset_registry
            .get(&asset_out)
            .map(|e| e.transfer_fee)
            .unwrap_or(0);
        Ok::<_, ProtocolError>((lin, lout, fin, fout))
    })?;

    let self_id = ic_cdk::api::canister_self();
    let pull_args = TransferFromArgs {
        spender_subaccount: None,
        from: Account {
            owner: caller,
            subaccount: None,
        },
        to: Account {
            owner: self_id,
            subaccount: None,
        },
        amount: max_in.clone(),
        fee: None,
        memo: Some(icrc_ledger_types::icrc1::transfer::Memo::from(memo.clone())),
        created_at_time: Some(ic_cdk::api::time()),
    };

    match icrc2_transfer_from_outcome(ledger_in, pull_args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {}
        CallOutcome::Rejected(msg) => return Err(ProtocolError::LedgerError(msg)),
        CallOutcome::Unknown(msg) => return Err(ProtocolError::Pending(msg)),
    }

    let now_after = ic_cdk::api::time();
    let res = STATE.with(|s| {
        let mut st = s.borrow_mut();
        if !xrc::xrc_fresh(&st, asset_in, now_after) || !xrc::xrc_fresh(&st, asset_out, now_after) {
            return Err(ProtocolError::OracleStaleOrUnavailable("XRC stale".into()));
        }
        let target_out_gross = amt_out + fee_out;
        let expected_usd = xrc::usd_value_ceil(&st, asset_out, amt_out)?;
        let xrc_in_fair = xrc::usd_to_asset_ceil(&st, asset_in, expected_usd)?;
        let max_xrc_guarded = tti_math::mul_div_ceil(
            xrc_in_fair,
            BPS_DENOMINATOR + MAX_CONV_SLIPPAGE_BPS,
            BPS_DENOMINATOR,
        )?;
        let effective_max = max_i.min(max_xrc_guarded);

        let gross_in = swap_route_exact_out_in_ram(
            &mut st,
            asset_in,
            asset_out,
            target_out_gross,
            effective_max,
        )?;
        Ok((gross_in, target_out_gross))
    });

    match res {
        Ok((gross_in, target_out_gross)) => {
            let out_args = TransferArg {
                from_subaccount: None,
                to: Account {
                    owner: caller,
                    subaccount: None,
                },
                fee: Some(fee_out.into()),
                created_at_time: Some(ic_cdk::api::time()),
                memo: Some(icrc_ledger_types::icrc1::transfer::Memo::from(memo.clone())),
                amount: amt_out.into(),
            };
            let _ = icrc1_transfer_outcome(ledger_out, out_args).await;
            let _ = target_out_gross;
            let refund = max_i.saturating_sub(gross_in);
            if refund > fee_in {
                let refund_args = TransferArg {
                    from_subaccount: None,
                    to: Account {
                        owner: caller,
                        subaccount: None,
                    },
                    fee: Some(fee_in.into()),
                    created_at_time: Some(ic_cdk::api::time()),
                    memo: Some(icrc_ledger_types::icrc1::transfer::Memo::from(memo)),
                    amount: (refund - fee_in).into(),
                };
                let _ = icrc1_transfer_outcome(ledger_in, refund_args).await;
            }
            Ok((gross_in.into(), amt_out.into()))
        }
        Err(swap_err) => {
            if max_i > fee_in {
                let refund_args = TransferArg {
                    from_subaccount: None,
                    to: Account {
                        owner: caller,
                        subaccount: None,
                    },
                    fee: Some(fee_in.into()),
                    created_at_time: Some(ic_cdk::api::time()),
                    memo: Some(icrc_ledger_types::icrc1::transfer::Memo::from(memo)),
                    amount: (max_i - fee_in).into(),
                };
                let _ = icrc1_transfer_outcome(ledger_in, refund_args).await;
            }
            Err(swap_err)
        }
    }
}

/// Phase-4 Satellite Pool endpoints (`§13`, isolated outside Global IS and Reserve valuation).
pub fn create_satellite_pool(
    caller: Principal,
    token_a: Principal,
    token_b: Principal,
) -> Result<u64, ProtocolError> {
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        if st.config.phase < ProtocolPhase::Phase4YieldAssets {
            return Err(ProtocolError::PhaseNotActive(
                "Satellite pools require Phase 4 Yield & Assets".into(),
            ));
        }
        if token_a == token_b {
            return Err(ProtocolError::InvalidInput("tokens must differ".into()));
        }
        // Contagion wall: protocol tokens never enter an unvetted Satellite pool (`I-04`, `T-09`).
        let tti = st.config.tti_ledger;
        let is = st.config.is_ledger;
        if [token_a, token_b].contains(&tti) || [token_a, token_b].contains(&is) {
            return Err(ProtocolError::ForbiddenPair(
                "Satellite pools cannot include TTI or IS".into(),
            ));
        }
        let id = st.next_satellite_id;
        st.next_satellite_id += 1;
        st.satellite_pools.insert(
            id,
            crate::state::SatellitePool {
                id,
                token_a,
                token_b,
                reserve_a: 0,
                reserve_b: 0,
                total_shares: 0,
                lp_shares: Default::default(),
            },
        );
        let _ = caller;
        Ok(id)
    })
}

pub fn list_satellite_pools() -> Vec<crate::state::SatellitePool> {
    STATE.with(|s| s.borrow().satellite_pools.values().cloned().collect())
}

fn satellite_subaccount(pool_id: u64) -> [u8; 32] {
    let mut sub = [0u8; 32];
    sub[..4].copy_from_slice(b"SATP");
    sub[24..32].copy_from_slice(&pool_id.to_be_bytes());
    sub
}

fn ensure_phase4_satellite(st: &DexState) -> Result<(), ProtocolError> {
    ensure_not_paused(st)?;
    if st.config.phase < ProtocolPhase::Phase4YieldAssets {
        return Err(ProtocolError::PhaseNotActive(
            "Satellite pool liquidity/swaps require Phase 4 Yield & Assets".into(),
        ));
    }
    Ok(())
}

/// Phase-4 Satellite Pool liquidity deposit (`§13`, isolated outside Global IS and Reserve).
pub async fn add_satellite_liquidity(
    caller: Principal,
    pool_id: u64,
    amount_a: Nat,
    amount_b: Nat,
) -> Result<Nat, ProtocolError> {
    let amt_a: u128 = amount_a
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("amount_a overflow".into()))?;
    let amt_b: u128 = amount_b
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("amount_b overflow".into()))?;
    if amt_a == 0 || amt_b == 0 {
        return Err(ProtocolError::InvalidInput(
            "satellite deposit amounts must be > 0".into(),
        ));
    }
    let _guard = InFlightGuard::acquire(caller)?;

    let (token_a, token_b) = STATE.with(|s| {
        let st = s.borrow();
        ensure_phase4_satellite(&st)?;
        let p = st
            .satellite_pools
            .get(&pool_id)
            .ok_or_else(|| ProtocolError::NotFound("satellite pool not found".into()))?;
        Ok::<_, ProtocolError>((p.token_a, p.token_b))
    })?;

    let fee_a = icrc1_fee(token_a)
        .await
        .ok()
        .and_then(|f| u128::try_from(f.0).ok())
        .unwrap_or(0);
    let fee_b = icrc1_fee(token_b)
        .await
        .ok()
        .and_then(|f| u128::try_from(f.0).ok())
        .unwrap_or(0);

    let self_id = ic_cdk::api::canister_self();
    let sat_sub = satellite_subaccount(pool_id);
    let now_ns = ic_cdk::api::time();

    let pull_a = TransferFromArgs {
        spender_subaccount: None,
        from: Account {
            owner: caller,
            subaccount: None,
        },
        to: Account {
            owner: self_id,
            subaccount: Some(sat_sub),
        },
        amount: amt_a.into(),
        fee: None,
        memo: Some(icrc_ledger_types::icrc1::transfer::Memo::from(
            format!("SATADA:{pool_id}").into_bytes(),
        )),
        created_at_time: Some(now_ns),
    };
    match icrc2_transfer_from_outcome(token_a, pull_a).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {}
        CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
            return Err(ProtocolError::LedgerError(format!(
                "satellite token_a pull failed: {msg}"
            )));
        }
    }

    let pull_b = TransferFromArgs {
        spender_subaccount: None,
        from: Account {
            owner: caller,
            subaccount: None,
        },
        to: Account {
            owner: self_id,
            subaccount: Some(sat_sub),
        },
        amount: amt_b.into(),
        fee: None,
        memo: Some(icrc_ledger_types::icrc1::transfer::Memo::from(
            format!("SATADB:{pool_id}").into_bytes(),
        )),
        created_at_time: Some(now_ns),
    };
    match icrc2_transfer_from_outcome(token_b, pull_b).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {}
        CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
            if amt_a > fee_a {
                let ref_args = TransferArg {
                    from_subaccount: Some(sat_sub),
                    to: Account {
                        owner: caller,
                        subaccount: None,
                    },
                    fee: Some(fee_a.into()),
                    created_at_time: Some(ic_cdk::api::time()),
                    memo: None,
                    amount: (amt_a - fee_a).into(),
                };
                let _ = icrc1_transfer_outcome(token_a, ref_args).await;
            }
            return Err(ProtocolError::LedgerError(format!(
                "satellite token_b pull failed: {msg}"
            )));
        }
    }

    let (minted, unused_a, unused_b) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        let pool = st
            .satellite_pools
            .get_mut(&pool_id)
            .ok_or_else(|| ProtocolError::NotFound("satellite pool not found".into()))?;
        if pool.total_shares == 0 {
            let shares = floor_sqrt_u128(amt_a.saturating_mul(amt_b));
            if shares == 0 {
                return Err(ProtocolError::BelowThreshold(
                    "satellite initial liquidity too small".into(),
                ));
            }
            pool.reserve_a = amt_a;
            pool.reserve_b = amt_b;
            pool.total_shares = shares;
            *pool.lp_shares.entry(caller).or_insert(0) += shares;
            Ok::<_, ProtocolError>((shares, 0u128, 0u128))
        } else {
            let sa = mul_div_floor(amt_a, pool.total_shares, pool.reserve_a)?;
            let sb = mul_div_floor(amt_b, pool.total_shares, pool.reserve_b)?;
            let minted = sa.min(sb);
            if minted == 0 {
                return Err(ProtocolError::BelowThreshold(
                    "satellite liquidity shares round to zero".into(),
                ));
            }
            let used_a = mul_div_floor(minted, pool.reserve_a, pool.total_shares)?;
            let used_b = mul_div_floor(minted, pool.reserve_b, pool.total_shares)?;
            pool.reserve_a += used_a;
            pool.reserve_b += used_b;
            pool.total_shares += minted;
            *pool.lp_shares.entry(caller).or_insert(0) += minted;
            Ok((
                minted,
                amt_a.saturating_sub(used_a),
                amt_b.saturating_sub(used_b),
            ))
        }
    })?;

    if unused_a > fee_a {
        let _ = icrc1_transfer_outcome(
            token_a,
            TransferArg {
                from_subaccount: Some(sat_sub),
                to: Account {
                    owner: caller,
                    subaccount: None,
                },
                fee: Some(fee_a.into()),
                created_at_time: Some(ic_cdk::api::time()),
                memo: None,
                amount: (unused_a - fee_a).into(),
            },
        )
        .await;
    }
    if unused_b > fee_b {
        let _ = icrc1_transfer_outcome(
            token_b,
            TransferArg {
                from_subaccount: Some(sat_sub),
                to: Account {
                    owner: caller,
                    subaccount: None,
                },
                fee: Some(fee_b.into()),
                created_at_time: Some(ic_cdk::api::time()),
                memo: None,
                amount: (unused_b - fee_b).into(),
            },
        )
        .await;
    }

    emit_event(format!(
        "SatelliteLiquidityAdded(pool_id={pool_id}, caller={caller}, shares={minted})"
    ));
    Ok(minted.into())
}

/// Phase-4 Satellite Pool pro-rata liquidity withdrawal.
pub async fn remove_satellite_liquidity(
    caller: Principal,
    pool_id: u64,
    shares: Nat,
) -> Result<(Nat, Nat), ProtocolError> {
    let sh: u128 = shares
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("shares overflow".into()))?;
    if sh == 0 {
        return Err(ProtocolError::InvalidInput("shares must be > 0".into()));
    }
    let _guard = InFlightGuard::acquire(caller)?;

    let (token_a, token_b, out_a, out_b) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_phase4_satellite(&st)?;
        let pool = st
            .satellite_pools
            .get_mut(&pool_id)
            .ok_or_else(|| ProtocolError::NotFound("satellite pool not found".into()))?;
        let held = pool.lp_shares.get(&caller).copied().unwrap_or(0);
        if sh > held || pool.total_shares == 0 {
            return Err(ProtocolError::InsufficientEscrowBalance {
                required: sh.into(),
                available: held.into(),
            });
        }
        let out_a = mul_div_floor(pool.reserve_a, sh, pool.total_shares)?;
        let out_b = mul_div_floor(pool.reserve_b, sh, pool.total_shares)?;
        pool.reserve_a -= out_a;
        pool.reserve_b -= out_b;
        pool.total_shares -= sh;
        let rem = held - sh;
        if rem == 0 {
            pool.lp_shares.remove(&caller);
        } else {
            pool.lp_shares.insert(caller, rem);
        }
        Ok::<_, ProtocolError>((pool.token_a, pool.token_b, out_a, out_b))
    })?;

    let sat_sub = satellite_subaccount(pool_id);
    let fee_a = icrc1_fee(token_a)
        .await
        .ok()
        .and_then(|f| u128::try_from(f.0).ok())
        .unwrap_or(0);
    let fee_b = icrc1_fee(token_b)
        .await
        .ok()
        .and_then(|f| u128::try_from(f.0).ok())
        .unwrap_or(0);

    let mut sent_a = 0u128;
    if out_a > fee_a {
        let send = out_a - fee_a;
        if matches!(
            icrc1_transfer_outcome(
                token_a,
                TransferArg {
                    from_subaccount: Some(sat_sub),
                    to: Account {
                        owner: caller,
                        subaccount: None
                    },
                    fee: Some(fee_a.into()),
                    created_at_time: Some(ic_cdk::api::time()),
                    memo: None,
                    amount: send.into(),
                }
            )
            .await,
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_)
        ) {
            sent_a = send;
        }
    }
    let mut sent_b = 0u128;
    if out_b > fee_b {
        let send = out_b - fee_b;
        if matches!(
            icrc1_transfer_outcome(
                token_b,
                TransferArg {
                    from_subaccount: Some(sat_sub),
                    to: Account {
                        owner: caller,
                        subaccount: None
                    },
                    fee: Some(fee_b.into()),
                    created_at_time: Some(ic_cdk::api::time()),
                    memo: None,
                    amount: send.into(),
                }
            )
            .await,
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_)
        ) {
            sent_b = send;
        }
    }

    emit_event(format!(
        "SatelliteLiquidityRemoved(pool_id={pool_id}, caller={caller}, a={sent_a}, b={sent_b})"
    ));
    Ok((sent_a.into(), sent_b.into()))
}

/// Phase-4 Satellite Pool swap (30 bps retained in Satellite reserves; never touches Global IS or Reserve).
pub async fn swap_satellite_exact_in(
    caller: Principal,
    pool_id: u64,
    token_in: Principal,
    amount_in: Nat,
    min_out: Nat,
) -> Result<Nat, ProtocolError> {
    let amt_in: u128 = amount_in
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("amount_in overflow".into()))?;
    let min_o: u128 = min_out
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("min_out overflow".into()))?;
    if amt_in == 0 {
        return Err(ProtocolError::InvalidInput("amount_in must be > 0".into()));
    }
    let _guard = InFlightGuard::acquire(caller)?;

    let token_out = STATE.with(|s| {
        let st = s.borrow();
        ensure_phase4_satellite(&st)?;
        let pool = st
            .satellite_pools
            .get(&pool_id)
            .ok_or_else(|| ProtocolError::NotFound("satellite pool not found".into()))?;
        if pool.reserve_a == 0 || pool.reserve_b == 0 {
            return Err(ProtocolError::BelowThreshold(
                "satellite pool has zero reserves".into(),
            ));
        }
        if token_in == pool.token_a {
            Ok(pool.token_b)
        } else if token_in == pool.token_b {
            Ok(pool.token_a)
        } else {
            Err(ProtocolError::InvalidInput(
                "token_in not part of satellite pool".into(),
            ))
        }
    })?;

    let fee_in = icrc1_fee(token_in)
        .await
        .ok()
        .and_then(|f| u128::try_from(f.0).ok())
        .unwrap_or(0);
    let fee_out = icrc1_fee(token_out)
        .await
        .ok()
        .and_then(|f| u128::try_from(f.0).ok())
        .unwrap_or(0);

    let self_id = ic_cdk::api::canister_self();
    let sat_sub = satellite_subaccount(pool_id);
    let pull_args = TransferFromArgs {
        spender_subaccount: None,
        from: Account {
            owner: caller,
            subaccount: None,
        },
        to: Account {
            owner: self_id,
            subaccount: Some(sat_sub),
        },
        amount: amt_in.into(),
        fee: None,
        memo: Some(icrc_ledger_types::icrc1::transfer::Memo::from(
            format!("SATSWP:{pool_id}").into_bytes(),
        )),
        created_at_time: Some(ic_cdk::api::time()),
    };
    match icrc2_transfer_from_outcome(token_in, pull_args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {}
        CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
            return Err(ProtocolError::LedgerError(format!(
                "satellite swap pull failed: {msg}"
            )));
        }
    }

    let swap_res = STATE.with(|s| {
        let mut st = s.borrow_mut();
        let pool = st
            .satellite_pools
            .get_mut(&pool_id)
            .ok_or_else(|| ProtocolError::NotFound("satellite pool not found".into()))?;
        let is_a_in = token_in == pool.token_a;
        let (r_in, r_out) = if is_a_in {
            (pool.reserve_a, pool.reserve_b)
        } else {
            (pool.reserve_b, pool.reserve_a)
        };
        let (out, _fee) = constant_product_exact_in(amt_in, r_in, r_out)?;
        if out <= fee_out || out.saturating_sub(fee_out) < min_o {
            return Err(ProtocolError::SlippageExceeded(format!(
                "satellite swap output {out} below min_out {min_o}"
            )));
        }
        if is_a_in {
            pool.reserve_a += amt_in;
            pool.reserve_b -= out;
        } else {
            pool.reserve_b += amt_in;
            pool.reserve_a -= out;
        }
        Ok::<_, ProtocolError>(out)
    });

    match swap_res {
        Ok(out) => {
            let send = out - fee_out;
            let t_args = TransferArg {
                from_subaccount: Some(sat_sub),
                to: Account {
                    owner: caller,
                    subaccount: None,
                },
                fee: Some(fee_out.into()),
                created_at_time: Some(ic_cdk::api::time()),
                memo: None,
                amount: send.into(),
            };
            match icrc1_transfer_outcome(token_out, t_args).await {
                CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => Ok(send.into()),
                CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
                    Err(ProtocolError::LedgerError(format!(
                        "satellite swap payout transfer failed: {msg}"
                    )))
                }
            }
        }
        Err(e) => {
            if amt_in > fee_in {
                let _ = icrc1_transfer_outcome(
                    token_in,
                    TransferArg {
                        from_subaccount: Some(sat_sub),
                        to: Account {
                            owner: caller,
                            subaccount: None,
                        },
                        fee: Some(fee_in.into()),
                        created_at_time: Some(ic_cdk::api::time()),
                        memo: None,
                        amount: (amt_in - fee_in).into(),
                    },
                )
                .await;
            }
            Err(e)
        }
    }
}
