use std::time::Duration;

use tti_math::{
    token_to_usd_ceil, token_to_usd_floor, usd_to_token_ceil, usd_to_token_floor, E8S_PER_UNIT,
    EPOCH_DURATION_SECS, RESERVE_PER_TTI_USD_E8S, XRC_REFRESH_SECS,
};
use tti_types::{AssetKind, ProtocolError, QuarantineStatus};

use crate::epochs;
use crate::quarantine;
use crate::state::{asset_decimals, CachedXrcRate, DexState, STATE, XRC_TIMER_BUSY};

pub fn start_timers() {
    ic_cdk_timers::set_timer_interval(Duration::from_secs(XRC_REFRESH_SECS), || async {
        let _ = refresh_all_xrc().await;
    });

    // Also trigger an immediate initial XRC fetch right after init/post_upgrade (1s delay).
    ic_cdk_timers::set_timer(Duration::from_secs(1), async {
        let _ = refresh_all_xrc().await;
    });

    let epoch_secs = STATE.with(|s| {
        let ns = s.borrow().config.epoch_duration_ns;
        (ns / 1_000_000_000).max(1)
    });
    ic_cdk_timers::set_timer_interval(
        Duration::from_secs(epoch_secs.min(EPOCH_DURATION_SECS.max(epoch_secs))),
        || async {
            let _ = epochs::on_epoch_timer().await;
        },
    );
}

pub async fn refresh_all_xrc_now() -> Result<(), ProtocolError> {
    let xrc_id = STATE.with(|s| s.borrow().config.xrc_canister);
    let mut fetched = Vec::new();

    for asset in AssetKind::NON_TTI {
        if let Ok((price_usd_e8s, ts)) =
            tti_ic::xrc_get_usd_rate_e8s(xrc_id, asset.xrc_symbol()).await
        {
            fetched.push((asset, price_usd_e8s, ts));
        }
    }

    let now_ns = ic_cdk::api::time();
    if !fetched.is_empty() {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            for (asset, price_usd_e8s, xrc_timestamp) in fetched {
                st.xrc_cache.insert(
                    asset,
                    CachedXrcRate {
                        price_usd_e8s,
                        fetched_at_ns: now_ns,
                        xrc_timestamp,
                    },
                );
            }
        });
        quarantine::evaluate_quarantine(now_ns);
    }
    Ok(())
}

pub async fn refresh_all_xrc() -> Result<(), ProtocolError> {
    let busy = XRC_TIMER_BUSY.with(|b| {
        let mut guard = b.borrow_mut();
        if *guard {
            true
        } else {
            *guard = true;
            false
        }
    });
    if busy {
        return Ok(());
    }

    let res = refresh_all_xrc_now().await;
    XRC_TIMER_BUSY.with(|b| *b.borrow_mut() = false);
    res
}

/// Checks if `asset`'s cached XRC price is fresh (`age <= xrc_max_age_ns`).
pub fn xrc_fresh(st: &DexState, asset: AssetKind, now_ns: u64) -> bool {
    if asset == AssetKind::Tti {
        // Fresh if all counterpart assets in live TTI pools are fresh (or CkBtc is fresh if none exist).
        let tti_counterparts: Vec<AssetKind> = st
            .pools
            .keys()
            .filter_map(|p| p.other(AssetKind::Tti))
            .collect();
        if tti_counterparts.is_empty() {
            return xrc_fresh(st, AssetKind::CkBtc, now_ns);
        }
        return tti_counterparts
            .into_iter()
            .all(|other| xrc_fresh(st, other, now_ns));
    }
    match st.xrc_cache.get(&asset) {
        Some(c) => {
            c.price_usd_e8s > 0
                && now_ns.saturating_sub(c.fetched_at_ns) <= st.config.xrc_max_age_ns
        }
        None => false,
    }
}

#[allow(dead_code)]
pub fn xrc_fresh_all(st: &DexState, now_ns: u64) -> bool {
    AssetKind::NON_TTI.iter().all(|a| xrc_fresh(st, *a, now_ns))
}

/// Consolidated market price `P_bar_TTI` (8-decimal USD) across live `TTI/*` pools.
/// Prefers healthy pools; falls back to all live TTI pools; returns `None` if no TTI pool exists yet.
pub fn consolidated_p_bar_tti_usd_e8s(st: &DexState) -> Option<u128> {
    let mut sum_tti: u128 = 0;
    let mut sum_counterpart_usd: u128 = 0;

    for (pair, pool) in &st.pools {
        if pool.quarantine != QuarantineStatus::Healthy {
            continue;
        }
        if let Some(other) = pair.other(AssetKind::Tti) {
            let tti_res = pool.reserve_of(AssetKind::Tti).unwrap_or(0);
            let other_res = pool.reserve_of(other).unwrap_or(0);
            if tti_res == 0 || other_res == 0 {
                continue;
            }
            if let Some(other_price) = st.xrc_cache.get(&other).map(|c| c.price_usd_e8s) {
                let dec = asset_decimals(st, other);
                if let Ok(usd) = token_to_usd_floor(other_res, dec, other_price) {
                    sum_tti = sum_tti.saturating_add(tti_res);
                    sum_counterpart_usd = sum_counterpart_usd.saturating_add(usd);
                }
            }
        }
    }

    if sum_tti == 0 {
        for (pair, pool) in &st.pools {
            if let Some(other) = pair.other(AssetKind::Tti) {
                let tti_res = pool.reserve_of(AssetKind::Tti).unwrap_or(0);
                let other_res = pool.reserve_of(other).unwrap_or(0);
                if tti_res == 0 || other_res == 0 {
                    continue;
                }
                if let Some(other_price) = st.xrc_cache.get(&other).map(|c| c.price_usd_e8s) {
                    let dec = asset_decimals(st, other);
                    if let Ok(usd) = token_to_usd_floor(other_res, dec, other_price) {
                        sum_tti = sum_tti.saturating_add(tti_res);
                        sum_counterpart_usd = sum_counterpart_usd.saturating_add(usd);
                    }
                }
            }
        }
    }

    if sum_tti == 0 {
        return None;
    }
    tti_math::mul_div_floor(sum_counterpart_usd, E8S_PER_UNIT, sum_tti).ok()
}

/// Returns 8-decimal USD price for `asset` used in pool opening/spot math:
/// for `TTI`: `P_bar_TTI` if a TTI pool is live, else `RESERVE_PER_TTI_USD_E8S` (`$10,000`).
pub fn price_usd_e8s(st: &DexState, asset: AssetKind) -> Result<u128, ProtocolError> {
    if asset == AssetKind::Tti {
        return Ok(consolidated_p_bar_tti_usd_e8s(st).unwrap_or(RESERVE_PER_TTI_USD_E8S));
    }
    st.xrc_cache
        .get(&asset)
        .filter(|c| c.price_usd_e8s > 0)
        .map(|c| c.price_usd_e8s)
        .ok_or_else(|| {
            ProtocolError::OracleStaleOrUnavailable(format!("no XRC rate cached for {:?}", asset))
        })
}

pub fn price_usd_e8s_fresh(
    st: &DexState,
    asset: AssetKind,
    now_ns: u64,
) -> Result<u128, ProtocolError> {
    if !xrc_fresh(st, asset, now_ns) {
        return Err(ProtocolError::OracleStaleOrUnavailable(format!(
            "XRC cache stale (>120s) for {:?}",
            asset
        )));
    }
    price_usd_e8s(st, asset)
}

pub fn usd_value_floor(
    st: &DexState,
    asset: AssetKind,
    amount: u128,
) -> Result<u128, ProtocolError> {
    if amount == 0 {
        return Ok(0);
    }
    let price = price_usd_e8s(st, asset)?;
    let dec = asset_decimals(st, asset);
    token_to_usd_floor(amount, dec, price)
}

pub fn usd_value_ceil(
    st: &DexState,
    asset: AssetKind,
    amount: u128,
) -> Result<u128, ProtocolError> {
    if amount == 0 {
        return Ok(0);
    }
    let price = price_usd_e8s(st, asset)?;
    let dec = asset_decimals(st, asset);
    token_to_usd_ceil(amount, dec, price)
}

pub fn usd_to_asset_floor(
    st: &DexState,
    asset: AssetKind,
    usd_e8s: u128,
) -> Result<u128, ProtocolError> {
    let price = price_usd_e8s(st, asset)?;
    let dec = asset_decimals(st, asset);
    usd_to_token_floor(usd_e8s, dec, price)
}

pub fn usd_to_asset_ceil(
    st: &DexState,
    asset: AssetKind,
    usd_e8s: u128,
) -> Result<u128, ProtocolError> {
    let price = price_usd_e8s(st, asset)?;
    let dec = asset_decimals(st, asset);
    usd_to_token_ceil(usd_e8s, dec, price)
}

pub fn pool_tvl_usd_e8s(
    st: &DexState,
    pool: &crate::state::CorePool,
) -> Result<u128, ProtocolError> {
    let va = usd_value_floor(st, pool.pair.asset_a, pool.reserve_a)?;
    let vb = usd_value_floor(st, pool.pair.asset_b, pool.reserve_b)?;
    Ok(va.saturating_add(vb))
}

pub fn pool_safe_tvl_usd_e8s(
    st: &DexState,
    pool: &crate::state::CorePool,
) -> Result<u128, ProtocolError> {
    let (sa, sb) = pool.safe_reserves();
    let va = usd_value_floor(st, pool.pair.asset_a, sa)?;
    let vb = usd_value_floor(st, pool.pair.asset_b, sb)?;
    Ok(va.saturating_add(vb))
}

/// 24h average `P_bar_TTI` over up to 96 closed epoch samples (used by Phase-2 auction reserve price).
pub fn avg_24h_p_bar_tti_usd_e8s(st: &DexState) -> Option<u128> {
    if st.tti_price_history.is_empty() {
        return consolidated_p_bar_tti_usd_e8s(st);
    }
    let sum: u128 = st.tti_price_history.iter().map(|(_, p)| *p).sum();
    Some(sum / (st.tti_price_history.len() as u128))
}
