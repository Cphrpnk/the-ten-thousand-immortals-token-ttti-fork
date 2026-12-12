use candid::{CandidType, Nat, Principal};
use ic_cdk::call::Call;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use std::time::Duration;
use tti_ic::xrc_get_usd_rate_e8s;
use tti_math::{
    mul_div_ceil, mul_div_floor, token_to_usd_ceil, token_to_usd_floor, usd_to_token_ceil,
    usd_to_token_floor, BPS_DENOMINATOR, E8S_PER_UNIT, FEE_INDEX_SCALE, GENESIS_IS_USD_E8S,
    PHASE2_PAYOUT_BPS, RESERVE_PER_TTI_USD_E8S, XRC_REFRESH_SECS,
};
use tti_types::{
    AssetKind, DexValuationSnapshot, LendingRiskContext, ProtocolError, QuarantineStatus,
};

use crate::state::{
    a_free_of, asset_decimals, emit_event, ensure_governance, note_oracle_demand, oracle_demand_ns,
    CachedXrcRate, ReserveState, STATE, XRC_TIMER_BUSY,
};

const ORACLE_IDLE_WINDOW_NS: u64 = 10 * 60 * 1_000_000_000;
const ORACLE_IDLE_REFRESH_NS: u64 = 15 * 60 * 1_000_000_000;

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct IntrinsicValuationView {
    pub b_usd_e8s: Nat,
    pub r_redeem_usd_e8s: Nat,
    pub r_eff_usd_e8s: Nat,
    pub c_eff_e8s: Nat,
    pub c_active_e8s: Nat,
    pub returned_tti_vault_e8s: Nat,
    pub alpha_res_scaled: Nat,
    pub a_liquid_usd_e8s: Nat,
    pub a_free_usd_e8s: Nat,
    pub a_transit_usd_e8s: Nat,
    pub l_net_usd_e8s: Nat,
    pub liabilities_op_usd_e8s: Nat,
    pub primary_mint_closed: bool,
    pub snapshot_age_ns: u64,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct IsValuationView {
    pub v_is_reserve_usd_e8s: Nat,
    pub v_is_recoverable_usd_e8s: Nat,
    pub non_tti_per_is_usd_e8s: Nat,
    pub r_redeem_usd_e8s: Nat,
    pub committed_total_is: Nat,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct AcquisitionCoverageView {
    pub reserve_value_in_ckbtc_e8s: Nat,
    pub active_acquired_ckbtc_basis_e8s: Nat,
    pub coverage_bps: Nat,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ReserveExcessView {
    pub a_free_usd_e8s: Nat,
    pub q_usd_e8s: Nat,
    pub buffer_d13_usd_e8s: Nat,
    pub excess_e_usd_e8s: Nat,
    pub is_deficit: bool,
}

pub fn start_timers() {
    ic_cdk_timers::set_timer_interval(Duration::from_secs(XRC_REFRESH_SECS), || async {
        let _ = tick_oracle_and_snapshot().await;
    });
    ic_cdk_timers::set_timer(Duration::from_secs(1), async {
        let _ = refresh_active_xrc_and_snapshot().await;
    });
    let epoch_ns = STATE.with(|s| s.borrow().config.epoch_duration_ns.max(1_000_000_000));
    ic_cdk_timers::set_timer_interval(Duration::from_nanos(epoch_ns), || async {
        let _ = crate::conversion::run_deferred_conversion().await;
    });
}

/// Assets whose prices affect Reserve valuation or an active flow.
///
/// Includes every asset with a segregated balance, a claim, a queued conversion, a pending
/// default, or a live Core-pool leg.  ckBTC and ICP are always kept warm as the conversion target
/// and primary reserve leg; cold assets are fetched on demand.
pub fn active_xrc_assets(st: &ReserveState) -> Vec<AssetKind> {
    let mut assets = BTreeSet::new();
    for map in [
        &st.a_liquid,
        &st.a_transit,
        &st.a_reserved,
        &st.redemption_fee_buffer,
    ] {
        for (asset, amt) in map {
            if *amt > 0 {
                assets.insert(*asset);
            }
        }
    }
    for (_, asset) in st.claimable.keys() {
        assets.insert(*asset);
    }
    for asset in &st.conversion_queue {
        assets.insert(*asset);
    }
    for rec in st.borrower_defaults.values() {
        assets.insert(rec.debt_asset);
    }
    if let Some((snap, _)) = &st.last_dex_snapshot {
        for pool in &snap.pools {
            assets.insert(pool.pair.asset_a);
            assets.insert(pool.pair.asset_b);
        }
    }
    // ICP is the primary Reserve leg. ckBTC is added only when it is held, queued, used as a
    // payout leg, or a live pool leg; redemption/conversion paths ensure it on demand.
    assets.insert(AssetKind::Icp);
    assets.remove(&AssetKind::Tti);
    assets.into_iter().collect()
}

fn assets_stale(st: &ReserveState, assets: &[AssetKind], now_ns: u64, max_age_ns: u64) -> bool {
    assets.iter().any(|asset| {
        st.xrc_cache
            .get(asset)
            .map(|c| c.price_usd_e8s == 0 || now_ns.saturating_sub(c.fetched_at_ns) > max_age_ns)
            .unwrap_or(true)
    })
}

async fn fetch_into_cache(asset: AssetKind, xrc_id: Principal) {
    if let Ok((price_usd_e8s, xrc_timestamp)) =
        xrc_get_usd_rate_e8s(xrc_id, asset.xrc_symbol()).await
    {
        let now_ns = ic_cdk::api::time();
        STATE.with(|s| {
            s.borrow_mut().xrc_cache.insert(
                asset,
                CachedXrcRate {
                    price_usd_e8s,
                    fetched_at_ns: now_ns,
                    xrc_timestamp,
                },
            );
        });
    }
}

async fn store_dex_snapshot(dex_id: Principal) {
    if let Ok(res) = Call::bounded_wait(dex_id, "get_dex_valuation_snapshot").await {
        if let Ok(snap) = res.candid::<DexValuationSnapshot>() {
            let now_ns = ic_cdk::api::time();
            STATE.with(|s| {
                s.borrow_mut().last_dex_snapshot = Some((snap, now_ns));
            });
        }
    }
}

struct XrcBusyGuard;

impl Drop for XrcBusyGuard {
    fn drop(&mut self) {
        XRC_TIMER_BUSY.with(|b| *b.borrow_mut() = false);
    }
}

fn acquire_xrc_busy() -> Option<XrcBusyGuard> {
    XRC_TIMER_BUSY.with(|b| {
        let mut busy = b.borrow_mut();
        if *busy {
            None
        } else {
            *busy = true;
            Some(XrcBusyGuard)
        }
    })
}

/// Timer path: pull the DEX snapshot first (it carries `dex-core`'s fresh prices), then call XRC
/// directly only for active assets that are still stale.  Back off to a 15-minute heartbeat when
/// the canister has been idle; user actions wake it immediately.
async fn tick_oracle_and_snapshot() -> Result<(), ProtocolError> {
    let now_ns = ic_cdk::api::time();
    let need_refresh = STATE.with(|s| {
        let st = s.borrow();
        let idle = now_ns.saturating_sub(oracle_demand_ns()) > ORACLE_IDLE_WINDOW_NS;
        let max_age = if idle {
            ORACLE_IDLE_REFRESH_NS
        } else {
            st.config.xrc_max_age_ns
        };
        let snapshot_stale = st
            .last_dex_snapshot
            .as_ref()
            .map(|(_, ts)| now_ns.saturating_sub(*ts) > max_age)
            .unwrap_or(true);
        snapshot_stale || assets_stale(&st, &active_xrc_assets(&st), now_ns, max_age)
    });
    if !need_refresh {
        return Ok(());
    }
    refresh_active_xrc_and_snapshot().await
}

pub async fn refresh_active_xrc_and_snapshot() -> Result<(), ProtocolError> {
    let _guard = match acquire_xrc_busy() {
        Some(guard) => guard,
        None => return Ok(()),
    };
    let dex_id = STATE.with(|s| s.borrow().config.dex_core);
    let _ = store_dex_snapshot(dex_id).await;

    let now_ns = ic_cdk::api::time();
    let (xrc_id, stale) = STATE.with(|s| {
        let st = s.borrow();
        let stale: Vec<AssetKind> = active_xrc_assets(&st)
            .into_iter()
            .filter(|asset| !xrc_fresh(&st, *asset, now_ns))
            .collect();
        (st.config.xrc_canister, stale)
    });
    for asset in stale {
        fetch_into_cache(asset, xrc_id).await;
    }
    Ok(())
}

/// Manual recovery path: refresh every supported Core asset and the DEX snapshot.
pub async fn refresh_all_xrc_and_snapshot() -> Result<(), ProtocolError> {
    note_oracle_demand();
    let (xrc_id, dex_id) = STATE.with(|s| {
        let st = s.borrow();
        (st.config.xrc_canister, st.config.dex_core)
    });

    for asset in AssetKind::NON_TTI {
        fetch_into_cache(asset, xrc_id).await;
    }
    store_dex_snapshot(dex_id).await;
    Ok(())
}

/// Automatic on-demand refresh used by quotes, mints, redemptions and conversions.  Checks the
/// cache first, merges `dex-core` prices, then fetches only assets that are still stale.
pub async fn ensure_xrc_fresh_for(assets: &[AssetKind]) -> Result<(), ProtocolError> {
    note_oracle_demand();
    let now_ns = ic_cdk::api::time();
    let stale: Vec<AssetKind> = STATE.with(|s| {
        let st = s.borrow();
        assets
            .iter()
            .copied()
            .filter(|asset| *asset != AssetKind::Tti && !xrc_fresh(&st, *asset, now_ns))
            .collect()
    });
    if stale.is_empty() {
        return Ok(());
    }

    let dex_id = STATE.with(|s| s.borrow().config.dex_core);
    let _ = store_dex_snapshot(dex_id).await;

    let now_ns = ic_cdk::api::time();
    let (xrc_id, still_stale) = STATE.with(|s| {
        let st = s.borrow();
        let still: Vec<AssetKind> = stale
            .into_iter()
            .filter(|asset| !xrc_fresh(&st, *asset, now_ns))
            .collect();
        (st.config.xrc_canister, still)
    });
    for asset in still_stale {
        fetch_into_cache(asset, xrc_id).await;
    }
    Ok(())
}

pub async fn fetch_live_dex_snapshot() -> Result<DexValuationSnapshot, ProtocolError> {
    let dex_id = STATE.with(|s| s.borrow().config.dex_core);
    let res = Call::bounded_wait(dex_id, "get_dex_valuation_snapshot")
        .await
        .map_err(|e| ProtocolError::LedgerError(format!("dex snapshot call failed: {e}")))?;
    let snap = res
        .candid::<DexValuationSnapshot>()
        .map_err(|e| ProtocolError::LedgerError(format!("dex snapshot decode failed: {e}")))?;
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        st.last_dex_snapshot = Some((snap.clone(), now_ns));
        // Also merge fresh XRC prices from dex snapshot if our cache lacks any
        for (a, p_nat, ts) in &snap.xrc_prices_usd_e8s {
            if let Ok(p) = p_nat.0.clone().try_into() {
                let replace = st
                    .xrc_cache
                    .get(a)
                    .map(|c| c.fetched_at_ns < *ts)
                    .unwrap_or(true);
                if replace && *ts > 0 {
                    st.xrc_cache.insert(
                        *a,
                        CachedXrcRate {
                            price_usd_e8s: p,
                            fetched_at_ns: *ts,
                            xrc_timestamp: *ts,
                        },
                    );
                }
            }
        }
    });
    Ok(snap)
}

pub fn price_usd_e8s(st: &ReserveState, asset: AssetKind) -> Option<u128> {
    if asset == AssetKind::Tti {
        return None;
    }
    st.xrc_cache.get(&asset).map(|c| c.price_usd_e8s)
}

pub fn xrc_fresh(st: &ReserveState, asset: AssetKind, now_ns: u64) -> bool {
    if asset == AssetKind::Tti {
        return xrc_fresh_all_non_tti(st, now_ns);
    }
    match st.xrc_cache.get(&asset) {
        Some(c) if c.price_usd_e8s > 0 => {
            now_ns.saturating_sub(c.fetched_at_ns) <= st.config.xrc_max_age_ns
        }
        _ => false,
    }
}

pub fn xrc_fresh_all_non_tti(st: &ReserveState, now_ns: u64) -> bool {
    AssetKind::NON_TTI.iter().all(|a| {
        st.xrc_cache
            .get(a)
            .map(|c| {
                c.price_usd_e8s > 0
                    && now_ns.saturating_sub(c.fetched_at_ns) <= st.config.xrc_max_age_ns
            })
            .unwrap_or(false)
    })
}

/// Freshness for the assets a specific operation touches.
pub fn xrc_fresh_for(st: &ReserveState, assets: &[AssetKind], now_ns: u64) -> bool {
    assets
        .iter()
        .filter(|a| **a != AssetKind::Tti)
        .all(|a| xrc_fresh(st, *a, now_ns))
}

/// Freshness for everything with current Reserve exposure.
pub fn xrc_fresh_active(st: &ReserveState, now_ns: u64) -> bool {
    xrc_fresh_for(st, &active_xrc_assets(st), now_ns)
}

pub fn usd_value_floor(
    st: &ReserveState,
    asset: AssetKind,
    amt: u128,
) -> Result<u128, ProtocolError> {
    if amt == 0 {
        return Ok(0);
    }
    let p = price_usd_e8s(st, asset).ok_or_else(|| {
        ProtocolError::OracleStaleOrUnavailable(format!("missing XRC for {asset:?}"))
    })?;
    token_to_usd_floor(amt, asset_decimals(st, asset), p)
}

pub fn usd_value_ceil(
    st: &ReserveState,
    asset: AssetKind,
    amt: u128,
) -> Result<u128, ProtocolError> {
    if amt == 0 {
        return Ok(0);
    }
    let p = price_usd_e8s(st, asset).ok_or_else(|| {
        ProtocolError::OracleStaleOrUnavailable(format!("missing XRC for {asset:?}"))
    })?;
    token_to_usd_ceil(amt, asset_decimals(st, asset), p)
}

pub fn usd_to_asset_floor(
    st: &ReserveState,
    asset: AssetKind,
    usd_e8s: u128,
) -> Result<u128, ProtocolError> {
    if usd_e8s == 0 {
        return Ok(0);
    }
    let p = price_usd_e8s(st, asset).ok_or_else(|| {
        ProtocolError::OracleStaleOrUnavailable(format!("missing XRC for {asset:?}"))
    })?;
    usd_to_token_floor(usd_e8s, asset_decimals(st, asset), p)
}

pub fn usd_to_asset_ceil(
    st: &ReserveState,
    asset: AssetKind,
    usd_e8s: u128,
) -> Result<u128, ProtocolError> {
    if usd_e8s == 0 {
        return Ok(0);
    }
    let p = price_usd_e8s(st, asset).ok_or_else(|| {
        ProtocolError::OracleStaleOrUnavailable(format!("missing XRC for {asset:?}"))
    })?;
    usd_to_token_ceil(usd_e8s, asset_decimals(st, asset), p)
}

pub fn total_map_usd_floor(
    st: &ReserveState,
    map: &std::collections::BTreeMap<AssetKind, u128>,
) -> u128 {
    let mut sum = 0u128;
    for (asset, amt) in map {
        if *amt > 0 && *asset != AssetKind::Tti {
            sum = sum.saturating_add(usd_value_floor(st, *asset, *amt).unwrap_or(0));
        }
    }
    sum
}

pub fn total_free_usd_floor(st: &ReserveState) -> u128 {
    let mut sum = 0u128;
    for asset in AssetKind::NON_TTI {
        let amt = a_free_of(st, asset);
        if amt > 0 {
            sum = sum.saturating_add(usd_value_floor(st, asset, amt).unwrap_or(0));
        }
    }
    sum
}

#[allow(dead_code)]
pub fn total_free_ckbtc_equiv(st: &ReserveState) -> u128 {
    let free_usd = total_free_usd_floor(st);
    usd_to_asset_floor(st, AssetKind::CkBtc, free_usd).unwrap_or(0)
}

pub struct ValuationMetrics {
    pub b_usd_e8s: u128,
    pub r_redeem_usd_e8s: u128,
    pub r_eff_usd_e8s: u128,
    pub c_eff_e8s: u128,
    pub alpha_res_scaled: u128,
    pub a_liquid_usd_e8s: u128,
    pub a_free_usd_e8s: u128,
    pub a_transit_usd_e8s: u128,
    pub l_net_usd_e8s: u128,
    pub liabilities_op_usd_e8s: u128,
    pub v_is_reserve_usd_e8s: u128,
    pub v_is_recoverable_usd_e8s: u128,
    pub non_tti_per_is_usd_e8s: u128,
    pub non_tti_per_is_ckbtc_scaled: u128,
    pub q_usd_e8s: u128,
    pub buffer_d13_usd_e8s: u128,
    pub committed_total_is: u128,
    pub pool_tti_safe_total_e8s: u128,
    pub snapshot_age_ns: u64,
}

fn nat_u128(n: &Nat) -> u128 {
    n.0.clone().try_into().unwrap_or(0)
}

pub fn compute_metrics(st: &ReserveState, now_ns: u64) -> ValuationMetrics {
    let a_liquid_usd_e8s = total_map_usd_floor(st, &st.a_liquid);
    let a_free_usd_e8s = total_free_usd_floor(st);
    let a_transit_usd_e8s = total_map_usd_floor(st, &st.a_transit);

    let l_net_usd_e8s: u128 = st
        .locked_loan_tti
        .values()
        .map(|l| l.principal_usd_e8s)
        .sum();

    let queued_ckbtc: u128 = st
        .redemption_queue
        .iter()
        .map(|q| q.remaining_ckbtc_e8s)
        .sum();
    let liabilities_op_usd_e8s = usd_value_ceil(st, AssetKind::CkBtc, queued_ckbtc).unwrap_or(0);

    let (snap_opt, snap_ts) = match &st.last_dex_snapshot {
        Some((s, ts)) => (Some(s), *ts),
        None => (None, 0),
    };
    let snapshot_age_ns = now_ns.saturating_sub(snap_ts);

    let s_is = snap_opt
        .map(|s| nat_u128(&s.committed_total_is))
        .unwrap_or(0);
    let is_res_total = st
        .reserve_free_is
        .total_is
        .saturating_add(st.borrower_default_vault.total_is)
        .saturating_add(st.lender_recovery_vault.total_is);

    let alpha_res_scaled = if s_is > 0 && is_res_total > 0 {
        mul_div_floor(is_res_total.min(s_is), FEE_INDEX_SCALE, s_is).unwrap_or(0)
    } else {
        0
    };

    let mut pool_tti_safe_total_e8s = 0u128;
    let mut pool_non_tti_safe_usd_total = 0u128;
    let mut pool_non_tti_recoverable_usd_total = 0u128;

    if let Some(snap) = snap_opt {
        for p in &snap.pools {
            let sa = nat_u128(&p.safe_reserve_a);
            let sb = nat_u128(&p.safe_reserve_b);
            let is_healthy = p.quarantine == QuarantineStatus::Healthy;
            if p.pair.asset_a == AssetKind::Tti {
                pool_tti_safe_total_e8s = pool_tti_safe_total_e8s.saturating_add(sa);
                let vb = usd_value_floor(st, p.pair.asset_b, sb).unwrap_or(0);
                pool_non_tti_safe_usd_total = pool_non_tti_safe_usd_total.saturating_add(vb);
                if is_healthy {
                    pool_non_tti_recoverable_usd_total =
                        pool_non_tti_recoverable_usd_total.saturating_add(vb);
                } else {
                    pool_non_tti_recoverable_usd_total =
                        pool_non_tti_recoverable_usd_total.saturating_add(vb / 2);
                }
            } else if p.pair.asset_b == AssetKind::Tti {
                pool_tti_safe_total_e8s = pool_tti_safe_total_e8s.saturating_add(sb);
                let va = usd_value_floor(st, p.pair.asset_a, sa).unwrap_or(0);
                pool_non_tti_safe_usd_total = pool_non_tti_safe_usd_total.saturating_add(va);
                if is_healthy {
                    pool_non_tti_recoverable_usd_total =
                        pool_non_tti_recoverable_usd_total.saturating_add(va);
                } else {
                    pool_non_tti_recoverable_usd_total =
                        pool_non_tti_recoverable_usd_total.saturating_add(va / 2);
                }
            } else {
                let va = usd_value_floor(st, p.pair.asset_a, sa).unwrap_or(0);
                let vb = usd_value_floor(st, p.pair.asset_b, sb).unwrap_or(0);
                pool_non_tti_safe_usd_total = pool_non_tti_safe_usd_total.saturating_add(va + vb);
                if is_healthy {
                    pool_non_tti_recoverable_usd_total =
                        pool_non_tti_recoverable_usd_total.saturating_add(va + vb);
                } else {
                    pool_non_tti_recoverable_usd_total =
                        pool_non_tti_recoverable_usd_total.saturating_add((va + vb) / 2);
                }
            }
        }
    }

    // §5.1 Look-through non-circular intrinsic backing b
    let alpha_pool_non_tti_usd = mul_div_floor(
        alpha_res_scaled,
        pool_non_tti_safe_usd_total,
        FEE_INDEX_SCALE,
    )
    .unwrap_or(0);
    let alpha_pool_tti_e8s =
        mul_div_ceil(alpha_res_scaled, pool_tti_safe_total_e8s, FEE_INDEX_SCALE).unwrap_or(0);

    let r_eff_usd_e8s = a_liquid_usd_e8s
        .saturating_add(a_transit_usd_e8s)
        .saturating_add(l_net_usd_e8s)
        .saturating_add(alpha_pool_non_tti_usd)
        .saturating_sub(liabilities_op_usd_e8s);

    let c_eff_e8s = st.config.c_active_e8s.saturating_sub(alpha_pool_tti_e8s);
    let b_usd_e8s = if c_eff_e8s > 0 {
        mul_div_floor(r_eff_usd_e8s, E8S_PER_UNIT, c_eff_e8s).unwrap_or(0)
    } else if r_eff_usd_e8s == 0 {
        RESERVE_PER_TTI_USD_E8S
    } else {
        RESERVE_PER_TTI_USD_E8S
    };

    // The Phase-2 switch is driven by the auction phase or by closing the primary mint (`§5.3`, `T-32`).
    let phase2 = st.config.primary_mint_closed
        || st.config.phase >= tti_types::ProtocolPhase::Phase2Auctions;
    let r_redeem_usd_e8s = if !phase2 {
        RESERVE_PER_TTI_USD_E8S.min(b_usd_e8s)
    } else {
        mul_div_floor(b_usd_e8s, PHASE2_PAYOUT_BPS, BPS_DENOMINATOR).unwrap_or(0)
    };

    let (v_is_reserve_usd_e8s, v_is_recoverable_usd_e8s, non_tti_per_is_usd_e8s) = if s_is == 0 {
        (GENESIS_IS_USD_E8S, GENESIS_IS_USD_E8S, GENESIS_IS_USD_E8S)
    } else {
        let tti_pool_usd =
            mul_div_floor(pool_tti_safe_total_e8s, r_redeem_usd_e8s, E8S_PER_UNIT).unwrap_or(0);
        let total_res_val = pool_non_tti_safe_usd_total.saturating_add(tti_pool_usd);
        let total_rec_val = pool_non_tti_recoverable_usd_total.saturating_add(tti_pool_usd);
        (
            mul_div_floor(total_res_val, E8S_PER_UNIT, s_is).unwrap_or(0),
            mul_div_floor(total_rec_val, E8S_PER_UNIT, s_is).unwrap_or(0),
            mul_div_floor(pool_non_tti_safe_usd_total, E8S_PER_UNIT, s_is).unwrap_or(0),
        )
    };

    let p_ckbtc = price_usd_e8s(st, AssetKind::CkBtc).unwrap_or(0);
    let non_tti_per_is_ckbtc_scaled = if p_ckbtc > 0 && non_tti_per_is_usd_e8s > 0 {
        mul_div_floor(non_tti_per_is_usd_e8s, FEE_INDEX_SCALE, p_ckbtc).unwrap_or(0)
    } else {
        0
    };

    // §10.4 Redeemable-value rule Q and Reserve excess E = A_free - Q - buffer(D-13)
    let locked_tti_total: u128 = st.locked_loan_tti.values().map(|l| l.tti_e8s).sum();
    let tti_free = st.config.c_active_e8s.saturating_sub(locked_tti_total);
    let mut q_usd_e8s = mul_div_ceil(r_redeem_usd_e8s, tti_free, E8S_PER_UNIT).unwrap_or(0);
    for l in st.locked_loan_tti.values() {
        let tti_val = mul_div_ceil(r_redeem_usd_e8s, l.tti_e8s, E8S_PER_UNIT).unwrap_or(0);
        q_usd_e8s = q_usd_e8s.saturating_add(tti_val.saturating_sub(l.principal_usd_e8s));
    }

    // D-13 buffer covers small pool-TTI arbitrage extractions without distorting loan-to-loan E accounting
    let pool_tti_at_redeem =
        mul_div_ceil(pool_tti_safe_total_e8s, r_redeem_usd_e8s, E8S_PER_UNIT).unwrap_or(0);
    let buffer_d13_usd_e8s = mul_div_ceil(
        pool_tti_at_redeem,
        st.config.buffer_d13_bps,
        BPS_DENOMINATOR,
    )
    .unwrap_or(0);

    ValuationMetrics {
        b_usd_e8s,
        r_redeem_usd_e8s,
        r_eff_usd_e8s,
        c_eff_e8s,
        alpha_res_scaled,
        a_liquid_usd_e8s,
        a_free_usd_e8s,
        a_transit_usd_e8s,
        l_net_usd_e8s,
        liabilities_op_usd_e8s,
        v_is_reserve_usd_e8s,
        v_is_recoverable_usd_e8s,
        non_tti_per_is_usd_e8s,
        non_tti_per_is_ckbtc_scaled,
        q_usd_e8s,
        buffer_d13_usd_e8s,
        committed_total_is: s_is,
        pool_tti_safe_total_e8s,
        snapshot_age_ns,
    }
}

pub fn get_intrinsic_b() -> IntrinsicValuationView {
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| {
        let st = s.borrow();
        let m = compute_metrics(&st, now_ns);
        IntrinsicValuationView {
            b_usd_e8s: m.b_usd_e8s.into(),
            r_redeem_usd_e8s: m.r_redeem_usd_e8s.into(),
            r_eff_usd_e8s: m.r_eff_usd_e8s.into(),
            c_eff_e8s: m.c_eff_e8s.into(),
            c_active_e8s: st.config.c_active_e8s.into(),
            returned_tti_vault_e8s: st.config.returned_tti_vault_e8s.into(),
            alpha_res_scaled: m.alpha_res_scaled.into(),
            a_liquid_usd_e8s: m.a_liquid_usd_e8s.into(),
            a_free_usd_e8s: m.a_free_usd_e8s.into(),
            a_transit_usd_e8s: m.a_transit_usd_e8s.into(),
            l_net_usd_e8s: m.l_net_usd_e8s.into(),
            liabilities_op_usd_e8s: m.liabilities_op_usd_e8s.into(),
            primary_mint_closed: st.config.primary_mint_closed,
            snapshot_age_ns: m.snapshot_age_ns,
        }
    })
}

pub fn get_redemption_rate() -> Nat {
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| compute_metrics(&s.borrow(), now_ns).r_redeem_usd_e8s.into())
}

pub fn get_is_valuations() -> IsValuationView {
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| {
        let st = s.borrow();
        let m = compute_metrics(&st, now_ns);
        IsValuationView {
            v_is_reserve_usd_e8s: m.v_is_reserve_usd_e8s.into(),
            v_is_recoverable_usd_e8s: m.v_is_recoverable_usd_e8s.into(),
            non_tti_per_is_usd_e8s: m.non_tti_per_is_usd_e8s.into(),
            r_redeem_usd_e8s: m.r_redeem_usd_e8s.into(),
            committed_total_is: m.committed_total_is.into(),
        }
    })
}

pub fn get_acquisition_coverage() -> AcquisitionCoverageView {
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| {
        let st = s.borrow();
        let m = compute_metrics(&st, now_ns);
        let ckbtc_equiv = usd_to_asset_floor(&st, AssetKind::CkBtc, m.r_eff_usd_e8s).unwrap_or(0);
        let basis = st.acquired_ckbtc_basis_e8s;
        let bps = if basis == 0 {
            BPS_DENOMINATOR
        } else {
            mul_div_floor(ckbtc_equiv, BPS_DENOMINATOR, basis).unwrap_or(0)
        };
        AcquisitionCoverageView {
            reserve_value_in_ckbtc_e8s: ckbtc_equiv.into(),
            active_acquired_ckbtc_basis_e8s: basis.into(),
            coverage_bps: bps.into(),
        }
    })
}

pub fn get_reserve_excess_e() -> ReserveExcessView {
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| {
        let st = s.borrow();
        let m = compute_metrics(&st, now_ns);
        let req = m.q_usd_e8s.saturating_add(m.buffer_d13_usd_e8s);
        let (excess, is_deficit) = if m.a_free_usd_e8s >= req {
            (m.a_free_usd_e8s - req, false)
        } else {
            (req - m.a_free_usd_e8s, true)
        };
        ReserveExcessView {
            a_free_usd_e8s: m.a_free_usd_e8s.into(),
            q_usd_e8s: m.q_usd_e8s.into(),
            buffer_d13_usd_e8s: m.buffer_d13_usd_e8s.into(),
            excess_e_usd_e8s: excess.into(),
            is_deficit,
        }
    })
}

/// Computes `NewLoanHeadroom_a(H)` in USD for `lending-core` (`§12`, `I-24`, `T-40`).
/// Subtracts active Tier-3 redemption queue + stressed 24h redemption horizon `H`.
/// Non-ckBTC loans may also draw on free `ckBTC` via Treasury FX (`I-33`).
/// Reserve IS sub-vaults are strictly excluded from headroom (`§12`).
pub fn compute_new_loan_headroom_usd_e8s(st: &ReserveState, asset: AssetKind, now_ns: u64) -> u128 {
    let free_a = a_free_of(st, asset);
    let free_a_usd = usd_value_floor(st, asset, free_a).unwrap_or(0);
    let free_supply_usd = if asset == AssetKind::CkBtc {
        free_a_usd
    } else {
        let free_btc = a_free_of(st, AssetKind::CkBtc);
        let free_btc_usd = usd_value_floor(st, AssetKind::CkBtc, free_btc).unwrap_or(0);
        free_a_usd.saturating_add(free_btc_usd)
    };
    let m = compute_metrics(st, now_ns);
    let total_free_usd = m.a_free_usd_e8s;
    let stressed_reserve_usd = mul_div_ceil(
        m.r_eff_usd_e8s,
        st.config.stressed_24h_horizon_bps,
        BPS_DENOMINATOR,
    )
    .unwrap_or(0);
    let global_headroom = total_free_usd
        .saturating_sub(m.liabilities_op_usd_e8s)
        .saturating_sub(stressed_reserve_usd);
    free_supply_usd.min(global_headroom)
}

pub fn get_lending_risk_context(asset: AssetKind) -> LendingRiskContext {
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| {
        let st = s.borrow();
        let m = compute_metrics(&st, now_ns);
        let headroom = if asset == AssetKind::Tti {
            0
        } else {
            compute_new_loan_headroom_usd_e8s(&st, asset, now_ns)
        };
        let req = m.q_usd_e8s.saturating_add(m.buffer_d13_usd_e8s);
        let (excess, is_deficit) = if m.a_free_usd_e8s >= req {
            (m.a_free_usd_e8s - req, false)
        } else {
            (req - m.a_free_usd_e8s, true)
        };
        let ep = crate::seizure::current_epoch(&st, now_ns);
        let prices = AssetKind::NON_TTI
            .iter()
            .filter_map(|a| {
                st.xrc_cache
                    .get(a)
                    .map(|c| (*a, Nat::from(c.price_usd_e8s)))
            })
            .collect();
        let assets = st.asset_registry.values().cloned().collect();
        LendingRiskContext {
            asset,
            r_redeem_usd_e8s: m.r_redeem_usd_e8s.into(),
            r_eff_usd_e8s: m.r_eff_usd_e8s.into(),
            v_is_reserve_usd_e8s: m.v_is_reserve_usd_e8s.into(),
            v_is_recoverable_usd_e8s: m.v_is_recoverable_usd_e8s.into(),
            headroom_usd_e8s: headroom.into(),
            a_free_usd_e8s: m.a_free_usd_e8s.into(),
            excess_e_usd_e8s: excess.into(),
            excess_is_deficit: is_deficit,
            xrc_fresh: xrc_fresh_active(&st, now_ns),
            lending_enabled: st.config.lending_enabled
                || st.config.phase >= tti_types::ProtocolPhase::Phase3Credit,
            current_epoch: ep,
            epoch_duration_ns: st.config.epoch_duration_ns,
            epoch_start_ns: st.config.epoch_start_ns,
            committed_total_is: m.committed_total_is.into(),
            pool_tti_safe_total_e8s: m.pool_tti_safe_total_e8s.into(),
            asset_prices_usd_e8s: prices,
            core_assets: assets,
            is_ledger: st.config.is_ledger,
            tti_ledger: st.config.tti_ledger,
        }
    })
}

// ---------- Cross-Machine Non-Rehypothecation & Exposure Registry (`I-21`, `D-16`, `T-41`) ----------

pub fn register_machine(
    caller: Principal,
    machine_id: Principal,
    name: String,
    exposure_cap_bps: u128,
) -> Result<(), ProtocolError> {
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_governance(&st, caller)?;
        let other_sum: u128 = st
            .registered_machines
            .iter()
            .filter(|(k, _)| *k != &machine_id)
            .map(|(_, m)| m.exposure_cap_bps)
            .sum();
        if other_sum.saturating_add(exposure_cap_bps) > st.config.aggregate_cap_bps {
            return Err(ProtocolError::CapReached(format!(
                "aggregate machine exposure cap {} bps exceeds D-16 bound {} bps",
                other_sum + exposure_cap_bps,
                st.config.aggregate_cap_bps
            )));
        }
        let is_lending = st.config.lending_core == Some(machine_id);
        if is_lending && exposure_cap_bps > st.config.lending_cap_bps {
            return Err(ProtocolError::CapReached(format!(
                "lending cap {} bps exceeds D-16 lending cap {} bps",
                exposure_cap_bps, st.config.lending_cap_bps
            )));
        }
        st.registered_machines.insert(
            machine_id,
            crate::state::MachineRegistration {
                machine_id,
                name,
                exposure_cap_bps,
                current_exposure_usd_e8s: 0,
                is_locks_by_owner: Default::default(),
            },
        );
        Ok(())
    })
}

pub fn lock_is_for_machine(
    caller: Principal,
    owner: Principal,
    amount_is: Nat,
    exposure_add_usd_e8s: Nat,
) -> Result<(), ProtocolError> {
    let amt_is: u128 = amount_is
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("amount_is overflow".into()))?;
    let exp_usd: u128 = exposure_add_usd_e8s
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("exposure_add overflow".into()))?;
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        let m = compute_metrics(&st, now_ns);
        let machine = st
            .registered_machines
            .get(&caller)
            .ok_or_else(|| ProtocolError::Unauthorized("unregistered machine".into()))?;

        // Check non-rehypothecation across ALL machines (`I-21`, `T-41`)
        for (mid, reg) in &st.registered_machines {
            if *mid != caller && reg.is_locks_by_owner.get(&owner).copied().unwrap_or(0) > 0 {
                return Err(ProtocolError::MachineCapacity(format!(
                    "IS collateral already locked by machine {mid} (I-21 non-rehypothecation)"
                )));
            }
        }

        // Check machine exposure budget <= exposure_cap_bps * R_eff and aggregate <= 80% R_eff
        let max_machine_usd =
            mul_div_floor(m.r_eff_usd_e8s, machine.exposure_cap_bps, BPS_DENOMINATOR)?;
        if machine.current_exposure_usd_e8s.saturating_add(exp_usd) > max_machine_usd {
            return Err(ProtocolError::CapReached(
                "machine exposure cap reached (I-21/D-16)".into(),
            ));
        }
        let total_exp: u128 = st
            .registered_machines
            .values()
            .map(|r| r.current_exposure_usd_e8s)
            .sum();
        let max_agg_usd = mul_div_floor(
            m.r_eff_usd_e8s,
            st.config.aggregate_cap_bps,
            BPS_DENOMINATOR,
        )?;
        if total_exp.saturating_add(exp_usd) > max_agg_usd {
            return Err(ProtocolError::CapReached(
                "aggregate 80% R_eff risk budget reached (I-21/D-16)".into(),
            ));
        }

        let reg = st.registered_machines.get_mut(&caller).unwrap();
        *reg.is_locks_by_owner.entry(owner).or_insert(0) += amt_is;
        reg.current_exposure_usd_e8s += exp_usd;
        Ok(())
    })
}

pub fn unlock_is_for_machine(
    caller: Principal,
    owner: Principal,
    amount_is: Nat,
    exposure_sub_usd_e8s: Nat,
) -> Result<(), ProtocolError> {
    let amt_is: u128 = amount_is
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("amount_is overflow".into()))?;
    let exp_usd: u128 = exposure_sub_usd_e8s
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("exposure_sub overflow".into()))?;
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        let reg = st
            .registered_machines
            .get_mut(&caller)
            .ok_or_else(|| ProtocolError::Unauthorized("unregistered machine".into()))?;
        let cur = reg.is_locks_by_owner.get(&owner).copied().unwrap_or(0);
        let new_amt = cur.saturating_sub(amt_is);
        if new_amt == 0 {
            reg.is_locks_by_owner.remove(&owner);
        } else {
            reg.is_locks_by_owner.insert(owner, new_amt);
        }
        reg.current_exposure_usd_e8s = reg.current_exposure_usd_e8s.saturating_sub(exp_usd);
        Ok(())
    })
}

/// Lending-core updates `locked_loan_tti` incrementally on origination/repayment/seizure (`§10.4`).
pub fn sync_loan_lock(
    caller: Principal,
    loan_id: u64,
    tti_e8s: Nat,
    principal_usd_e8s: Nat,
    active: bool,
) -> Result<(), ProtocolError> {
    let tti: u128 = tti_e8s
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("tti_e8s overflow".into()))?;
    let prin: u128 = principal_usd_e8s
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("principal overflow".into()))?;
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        crate::state::ensure_lending_or_governance(&st, caller)?;
        if active {
            st.locked_loan_tti.insert(
                loan_id,
                crate::state::LockedLoanTtiEntry {
                    loan_id,
                    tti_e8s: tti,
                    principal_usd_e8s: prin,
                },
            );
        } else {
            st.locked_loan_tti.remove(&loan_id);
        }
        emit_event(format!(
            "LoanLockSynced(id={loan_id}, active={active}, tti={tti}, principal_usd={prin})"
        ));
        Ok(())
    })
}
