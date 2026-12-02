use candid::Principal;
use tti_math::{
    abs_diff_bps, deviation_bps, floor_sqrt_u128, mul_div_floor, DELIST_NOTICE_NS,
    DENSITY_DROP_BPS, STABLE_DEPEG_BPS, USD_SCALE, VOLATILE_DEPEG_BPS,
};
use tti_types::{PoolPair, ProtocolError, QuarantineStatus};

use crate::escrow;
use crate::state::{emit_event, ensure_governance, DelistingRecord, DexState, STATE};
use crate::xrc;

#[allow(dead_code)]
pub fn is_pool_healthy(st: &DexState, pair: &PoolPair) -> bool {
    match st.pools.get(pair) {
        Some(p) => p.quarantine == QuarantineStatus::Healthy,
        None => false,
    }
}

/// Evaluates all live Core pools for quarantine triggers (`D-07`, `D-11`, `I-06`, `T-11`).
pub fn evaluate_quarantine(now_ns: u64) {
    STATE.with(|s| {
        let mut st = s.borrow_mut();

        // Snapshot XRC prices first
        let mut trigger_reasons: Vec<(PoolPair, String)> = Vec::new();
        let pairs: Vec<PoolPair> = st.pools.keys().copied().collect();

        for pair in pairs {
            let mut reasons = Vec::new();

            for asset in [pair.asset_a, pair.asset_b] {
                if asset.is_stablecoin() {
                    if let Some(c) = st.xrc_cache.get(&asset) {
                        if let Ok(dev) = deviation_bps(c.price_usd_e8s, USD_SCALE) {
                            if dev > STABLE_DEPEG_BPS {
                                reasons.push(format!(
                                    "{:?} stablecoin depeg {} bps (> {} bps)",
                                    asset, dev, STABLE_DEPEG_BPS
                                ));
                            }
                        }
                    }
                }
            }

            if let Some(pool) = st.pools.get(&pair) {
                if let (Ok(va), Ok(vb)) = (
                    xrc::usd_value_floor(&st, pair.asset_a, pool.reserve_a),
                    xrc::usd_value_floor(&st, pair.asset_b, pool.reserve_b),
                ) {
                    let _tvl = va.saturating_add(vb);
                    // Spot vs XRC deviation check for volatile dislocation (> 15%)
                    if !pair.asset_a.is_stablecoin() && !pair.asset_b.is_stablecoin() {
                        if let Ok(spot_diff) = abs_diff_bps(va, vb) {
                            if spot_diff > VOLATILE_DEPEG_BPS {
                                reasons.push(format!(
                                    "volatile XRC spot divergence {} bps (> {} bps)",
                                    spot_diff, VOLATILE_DEPEG_BPS
                                ));
                            }
                        }
                    }
                    // Density drop > 30% from the geometric liquidity baseline (`D-11`). Price moves do
                    // not change `reserve_a * reserve_b`, so only real withdrawals trigger it.
                    let k_now = pool.reserve_a.saturating_mul(pool.reserve_b);
                    let reference_k = if pool.reference_k > 0 {
                        pool.reference_k
                    } else {
                        k_now
                    };
                    if reference_k > 0 && k_now < reference_k {
                        // Density = sqrt(k_now / reference_k): proportional withdrawals map 1:1 onto
                        // TVL, while swaps and price moves stay near parity.
                        let ratio_bps_sq =
                            mul_div_floor(k_now, 100_000_000, reference_k).unwrap_or(0);
                        let density_bps = floor_sqrt_u128(ratio_bps_sq).min(10_000);
                        let drop_bps = 10_000u128.saturating_sub(density_bps);
                        if drop_bps > DENSITY_DROP_BPS {
                            reasons.push(format!(
                                "density drop {} bps (> {} bps)",
                                drop_bps, DENSITY_DROP_BPS
                            ));
                        }
                    }
                }
            }

            if !reasons.is_empty() {
                trigger_reasons.push((pair, reasons.join("; ")));
            }
        }

        for (pair, reason) in trigger_reasons {
            if let Some(pool) = st.pools.get_mut(&pair) {
                if matches!(pool.quarantine, QuarantineStatus::Healthy) {
                    pool.quarantine = QuarantineStatus::Quarantined {
                        reason: reason.clone(),
                        triggered_at_ns: now_ns,
                    };
                    emit_event(format!(
                        "PoolQuarantined({:?}/{:?}: {})",
                        pair.asset_a, pair.asset_b, reason
                    ));
                }
            }
        }

        // Update reference TVL / liquidity upward for healthy pools
        let live_pairs: Vec<PoolPair> = st.pools.keys().copied().collect();
        for pair in live_pairs {
            let Some(pool) = st.pools.get(&pair) else {
                continue;
            };
            if !matches!(pool.quarantine, QuarantineStatus::Healthy) {
                continue;
            }
            let tvl = xrc::pool_tvl_usd_e8s(&st, pool).ok();
            let k_now = pool.reserve_a.saturating_mul(pool.reserve_b);
            if let Some(p_mut) = st.pools.get_mut(&pair) {
                if let Some(tvl) = tvl {
                    if tvl > p_mut.reference_tvl_usd_e8s {
                        p_mut.reference_tvl_usd_e8s = tvl;
                    }
                }
                if k_now > p_mut.reference_k {
                    p_mut.reference_k = k_now;
                }
            }
        }
    });
}

pub fn set_quarantine_status(
    caller: Principal,
    pair: PoolPair,
    quarantine: QuarantineStatus,
) -> Result<(), ProtocolError> {
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_governance(&st, caller)?;
        let pool = st
            .pools
            .get_mut(&pair)
            .ok_or_else(|| ProtocolError::NotFound("pool not instantiated".into()))?;
        pool.quarantine = quarantine.clone();
        if matches!(quarantine, QuarantineStatus::Healthy) {
            // Reset reference TVL to current healthy baseline when explicitly un-quarantined
            let p_clone = pool.clone();
            if let Ok(tvl) = xrc::pool_tvl_usd_e8s(&st, &p_clone) {
                if let Some(p_mut) = st.pools.get_mut(&pair) {
                    p_mut.reference_tvl_usd_e8s = tvl;
                    p_mut.reference_k = p_clone.reserve_a.saturating_mul(p_clone.reserve_b);
                }
            }
        }
        emit_event(format!(
            "QuarantineUpdated({:?}/{:?}, {:?}, at={})",
            pair.asset_a, pair.asset_b, quarantine, now_ns
        ));
        Ok(())
    })
}

pub fn get_pool_quarantine_status(pair: PoolPair) -> Result<QuarantineStatus, ProtocolError> {
    STATE.with(|s| {
        s.borrow()
            .pools
            .get(&pair)
            .map(|p| p.quarantine.clone())
            .ok_or_else(|| ProtocolError::NotFound("pool not instantiated".into()))
    })
}

pub fn announce_pair_delisting(caller: Principal, pair: PoolPair) -> Result<u64, ProtocolError> {
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_governance(&st, caller)?;
        if !st.pools.contains_key(&pair) {
            return Err(ProtocolError::NotFound("pool not instantiated".into()));
        }
        if st.delistings.contains_key(&pair) {
            return Err(ProtocolError::InvalidInput(
                "delisting already announced".into(),
            ));
        }
        let cur_ep = st.epochs.current_epoch;
        let deadline_ns = now_ns + DELIST_NOTICE_NS;
        st.delistings.insert(
            pair,
            DelistingRecord {
                pair,
                announced_at_ns: now_ns,
                deadline_ns,
                executed: false,
                dissolved_reserve_a: 0,
                dissolved_reserve_b: 0,
                snapshot_eligible_is: 0,
                snapshot_epoch: cur_ep,
                claimed_accounts: Default::default(),
            },
        );
        emit_event(format!(
            "PairDelistingAnnounced({:?}/{:?}, deadline={})",
            pair.asset_a, pair.asset_b, deadline_ns
        ));
        Ok(deadline_ns)
    })
}

/// Executes delisting once the 5-day notice expires (`D-24`, `§6.4`).
pub fn execute_pair_delisting(caller: Principal, pair: PoolPair) -> Result<(), ProtocolError> {
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_governance(&st, caller)?;
        let rec = st
            .delistings
            .get(&pair)
            .cloned()
            .ok_or_else(|| ProtocolError::NotFound("delisting not announced".into()))?;
        if rec.executed {
            return Err(ProtocolError::InvalidInput(
                "delisting already executed".into(),
            ));
        }
        if now_ns < rec.deadline_ns {
            return Err(ProtocolError::CooldownActive(format!(
                "delisting 5-day notice active until {}",
                rec.deadline_ns
            )));
        }
        let pool = st
            .pools
            .remove(&pair)
            .ok_or_else(|| ProtocolError::NotFound("pool already removed".into()))?;

        let total_is = st.config.committed_total_is;
        let ppl_is = st.ppl_is_balance;
        let eligible_is = total_is.saturating_sub(ppl_is);

        let (ppl_a, ppl_b) = if total_is > 0 && ppl_is > 0 {
            (
                mul_div_floor(pool.reserve_a, ppl_is, total_is)?,
                mul_div_floor(pool.reserve_b, ppl_is, total_is)?,
            )
        } else {
            (0, 0)
        };

        let holders_a = pool.reserve_a.saturating_sub(ppl_a);
        let holders_b = pool.reserve_b.saturating_sub(ppl_b);

        // Route PPL share back to `ppl_basket` (to be re-deposited ratio-preserving at epoch pass / router).
        *st.ppl_basket.entry(pair.asset_a).or_insert(0) += ppl_a;
        *st.ppl_basket.entry(pair.asset_b).or_insert(0) += ppl_b;

        let cur_ep = st.epochs.current_epoch;
        if let Some(d_mut) = st.delistings.get_mut(&pair) {
            d_mut.executed = true;
            d_mut.dissolved_reserve_a = holders_a;
            d_mut.dissolved_reserve_b = holders_b;
            d_mut.snapshot_eligible_is = eligible_is;
            d_mut.snapshot_epoch = cur_ep;
        }
        emit_event(format!(
            "PairDelisted({:?}/{:?}, holders_a={}, holders_b={}, ppl_a={}, ppl_b={})",
            pair.asset_a, pair.asset_b, holders_a, holders_b, ppl_a, ppl_b
        ));
        Ok(())
    })
}

/// Allows eligible IS holders to claim their pro-rata in-kind share of a dissolved delisted pool (`§6.4`).
pub fn claim_delisted_pool(
    caller: Principal,
    pair: PoolPair,
) -> Result<(u128, u128), ProtocolError> {
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        let rec = st
            .delistings
            .get(&pair)
            .cloned()
            .ok_or_else(|| ProtocolError::NotFound("delisting record not found".into()))?;
        if !rec.executed {
            return Err(ProtocolError::CooldownActive(
                "delisting not executed yet".into(),
            ));
        }
        if rec.claimed_accounts.contains(&caller) {
            return Err(ProtocolError::DuplicateTx {
                key: format!(
                    "delist_claim:{}:{:?}:{:?}",
                    caller, pair.asset_a, pair.asset_b
                ),
            });
        }
        if rec.snapshot_eligible_is == 0 {
            return Err(ProtocolError::NotFound("zero eligible IS snapshot".into()));
        }
        // User's IS balance from tracked ledger + escrow
        let ledger_bal = st
            .epochs
            .tracked_balances
            .get(&crate::state::AccountKey::main(caller))
            .copied()
            .unwrap_or(0);
        let esc_bal: u128 = st
            .is_escrow
            .get(&caller)
            .map(|e| {
                let a: u128 = e.available.0.clone().try_into().unwrap_or(0);
                let l: u128 = e.locked.0.clone().try_into().unwrap_or(0);
                a + l
            })
            .unwrap_or(0);
        let user_is = ledger_bal + esc_bal;
        if user_is == 0 {
            return Err(ProtocolError::BelowThreshold(
                "no IS balance to claim".into(),
            ));
        }
        let share_a = mul_div_floor(rec.dissolved_reserve_a, user_is, rec.snapshot_eligible_is)?;
        let share_b = mul_div_floor(rec.dissolved_reserve_b, user_is, rec.snapshot_eligible_is)?;

        escrow::credit_available(&mut st, caller, pair.asset_a, share_a)?;
        escrow::credit_available(&mut st, caller, pair.asset_b, share_b)?;
        if let Some(d_mut) = st.delistings.get_mut(&pair) {
            d_mut.claimed_accounts.insert(caller);
        }
        Ok((share_a, share_b))
    })
}
