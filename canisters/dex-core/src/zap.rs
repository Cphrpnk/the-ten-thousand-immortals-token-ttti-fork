use candid::{Nat, Principal};
use ic_cdk::call::Call;
use icrc_ledger_types::icrc1::account::Account;
use icrc_ledger_types::icrc1::transfer::{Memo, TransferArg};
use icrc_ledger_types::icrc2::transfer_from::TransferFromArgs;
use std::collections::BTreeMap;
use tti_ic::{icrc1_transfer_outcome, icrc2_transfer_from_outcome, CallOutcome};
use tti_math::{
    mul_div_ceil, mul_div_floor, BPS_DENOMINATOR, E8S_PER_UNIT, GENESIS_IS_USD_E8S,
    MAX_OUT_ZAP_TRANSFERS, MINIMUM_IS_LIQUIDITY, SWAP_FEE_BPS, TTI_TRANSFER_FEE_E8S,
};
use tti_types::{
    returned_tti_vault_subaccount, AssetKind, ClientTxKey, EscrowAsset, OutZapMode, PoolPair,
    ProtocolError, QuarantineStatus,
};

use crate::escrow;
use crate::pools::{
    add_liquidity_ratio_preserving_in_ram, ensure_or_instantiate_core_pool, record_split_fee,
    swap_route_exact_in_in_ram,
};
use crate::state::{
    asset_ledger, charge_tti_fixed_fee, check_or_record_tx_key, emit_event, ensure_not_paused,
    ensure_reserve_core, is_protocol_account, store_tx_outcome, AccountKey, DexState,
    InFlightGuard, STATE,
};
use crate::xrc;

/// Total conservative USD value across ALL live Core pools (`P_live`, quarantined included, `I-07`, `T-24`).
pub fn compute_v_total_market_usd_e8s(st: &DexState) -> Result<u128, ProtocolError> {
    let mut total: u128 = 0;
    for pool in st.pools.values() {
        let safe_tvl = xrc::pool_safe_tvl_usd_e8s(st, pool)?;
        total = total.saturating_add(safe_tvl);
    }
    Ok(total)
}

/// Conservative `V_IS^market` in 8-decimal USD per `1.00000000 IS` (`I-13`, `D-01`).
pub fn compute_v_is_market_usd_e8s(st: &DexState) -> Result<u128, ProtocolError> {
    if st.config.committed_total_is == 0 || st.pools.is_empty() {
        return Ok(GENESIS_IS_USD_E8S);
    }
    let total_usd = compute_v_total_market_usd_e8s(st)?;
    let v = mul_div_floor(total_usd, E8S_PER_UNIT, st.config.committed_total_is)?;
    Ok(v.max(1))
}

/// Computes newly minted IS using an explicit pre-deposit `v_is_market_usd_e8s` and updates `committed_total_is` + `minted_in_ep` (`I-05`, `I-07`).
pub fn mint_is_shares_accounting_at_v_is(
    st: &mut DexState,
    recipient: AccountKey,
    added_usd_e8s: u128,
    pre_v_is_market_usd_e8s: u128,
) -> Result<(u128, u128), ProtocolError> {
    if added_usd_e8s == 0 {
        return Err(ProtocolError::BelowThreshold(
            "zero USD liquidity value cannot mint IS".into(),
        ));
    }
    if st.config.committed_total_is == 0 {
        let total_minted = mul_div_floor(added_usd_e8s, E8S_PER_UNIT, GENESIS_IS_USD_E8S)?;
        if total_minted <= MINIMUM_IS_LIQUIDITY {
            return Err(ProtocolError::BelowThreshold(
                "genesis IS mint must exceed MINIMUM_LIQUIDITY (1,000)".into(),
            ));
        }
        let user_is = total_minted - MINIMUM_IS_LIQUIDITY;
        st.config.committed_total_is = total_minted;
        escrow::tag_minted_in_ep(st, recipient, user_is);
        Ok((user_is, MINIMUM_IS_LIQUIDITY))
    } else {
        let v_is = pre_v_is_market_usd_e8s.max(1);
        let user_is = mul_div_floor(added_usd_e8s, E8S_PER_UNIT, v_is)?;
        if user_is == 0 {
            return Err(ProtocolError::BelowThreshold(
                "minted IS rounds to zero".into(),
            ));
        }
        st.config.committed_total_is = st
            .config
            .committed_total_is
            .checked_add(user_is)
            .ok_or_else(|| ProtocolError::Overflow("committed_total_is overflow".into()))?;
        escrow::tag_minted_in_ep(st, recipient, user_is);
        Ok((user_is, 0))
    }
}

/// Computes newly minted IS and updates `committed_total_is` + `minted_in_ep` (`I-05`, `I-07`).
#[allow(dead_code)]
pub fn mint_is_shares_accounting(
    st: &mut DexState,
    recipient: AccountKey,
    added_usd_e8s: u128,
) -> Result<(u128, u128), ProtocolError> {
    let v_is = compute_v_is_market_usd_e8s(st)?;
    mint_is_shares_accounting_at_v_is(st, recipient, added_usd_e8s, v_is)
}

/// Dispatches freshly minted IS from `dex-core`'s minting account on `is-ledger` to `to`.
/// On failure, stores into `claimable[(to.owner, EscrowAsset::Is)]` so funds are never lost (`I-25`).
pub async fn dispatch_minted_is(
    is_ledger: Principal,
    to: Account,
    amount_is: u128,
    memo_tag: &[u8; 4],
    nonce: u64,
) -> Result<(), ProtocolError> {
    if amount_is == 0 {
        return Ok(());
    }
    let args = TransferArg {
        from_subaccount: None,
        to,
        fee: Some(0u64.into()),
        created_at_time: Some(ic_cdk::api::time()),
        memo: Some(escrow::tx_memo(memo_tag, nonce)),
        amount: amount_is.into(),
    };
    match icrc1_transfer_outcome(is_ledger, args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => Ok(()),
        CallOutcome::Rejected(_) | CallOutcome::Unknown(_) => {
            STATE.with(|s| {
                escrow::credit_claimable(&mut s.borrow_mut(), to.owner, EscrowAsset::Is, amount_is);
            });
            Ok(())
        }
    }
}

/// Core 50/50 Netted In-Zap algorithm in RAM (`§7`, `I-07`, `T-15`–`T-17`, `T-19`).
/// Consumes `(amt_a, amt_b)` of `(target_pair.asset_a, target_pair.asset_b)` already debited from caller/vault.
/// Returns `(user_is_minted, unused_refund_map)`.
pub fn execute_netted_in_zap_in_ram(
    st: &mut DexState,
    target_pair: PoolPair,
    amt_a: u128,
    amt_b: u128,
    min_is_out: u128,
    recipient: AccountKey,
    skip_imbalance_fee: bool,
    now_ns: u64,
) -> Result<(u128, BTreeMap<AssetKind, u128>), ProtocolError> {
    let canonical = PoolPair::canonical(target_pair.asset_a, target_pair.asset_b)?;
    if canonical != target_pair {
        return Err(ProtocolError::InvalidInput("non-canonical pair".into()));
    }
    if let Some(pool) = st.pools.get(&target_pair) {
        if pool.quarantine != QuarantineStatus::Healthy {
            return Err(ProtocolError::Quarantined(
                "direct mint/in-zap to quarantined pool rejected (I-08/T-23)".into(),
            ));
        }
    }

    if !xrc::xrc_fresh(st, target_pair.asset_a, now_ns)
        || !xrc::xrc_fresh(st, target_pair.asset_b, now_ns)
    {
        return Err(ProtocolError::OracleStaleOrUnavailable(
            "XRC cache stale (>120s) for target pair".into(),
        ));
    }

    let healthy_pools: Vec<PoolPair> = st
        .pools
        .values()
        .filter(|p| p.quarantine == QuarantineStatus::Healthy && p.reserve_a > 0 && p.reserve_b > 0)
        .map(|p| p.pair)
        .collect();

    let is_target_dormant = !st.pools.contains_key(&target_pair);

    // Case 1: First genesis pool (|P_healthy| == 0 and target dormant) -> 100% direct open
    if healthy_pools.is_empty() && is_target_dormant {
        let saved_pools = st.pools.clone();
        let saved_committed = st.config.committed_total_is;
        let saved_ep = st.minted_in_ep.clone();
        let pre_v_is = compute_v_is_market_usd_e8s(st)?;
        let newly = ensure_or_instantiate_core_pool(
            st,
            target_pair,
            amt_a,
            amt_b,
            now_ns,
            skip_imbalance_fee,
        )?;
        let tvl = xrc::pool_tvl_usd_e8s(st, st.pools.get(&target_pair).unwrap())?;
        let (user_is, burned) =
            match mint_is_shares_accounting_at_v_is(st, recipient, tvl, pre_v_is) {
                Ok(v) => v,
                Err(e) => {
                    st.pools = saved_pools;
                    st.config.committed_total_is = saved_committed;
                    st.minted_in_ep = saved_ep;
                    return Err(e);
                }
            };
        if user_is < min_is_out {
            st.pools = saved_pools;
            st.config.committed_total_is = saved_committed;
            st.minted_in_ep = saved_ep;
            return Err(ProtocolError::SlippageExceeded(format!(
                "user_is {} < min_is_out {}",
                user_is, min_is_out
            )));
        }
        if newly {
            emit_event(format!(
                "CorePoolInstantiatedOnDemand({:?}/{:?}, a={}, b={}, burned_min={})",
                target_pair.asset_a, target_pair.asset_b, amt_a, amt_b, burned
            ));
        }
        return Ok((user_is, BTreeMap::new()));
    }

    // Snapshot for atomic RAM rollback on any failure (`I-25`).
    let saved_pools = st.pools.clone();
    let saved_creator = st.creator_accrued.clone();
    let saved_ppl = st.ppl_basket.clone();
    let saved_pot = st.epochs.current_fee_pot.clone();
    let saved_stats = st.fee_stats.clone();
    let saved_committed = st.config.committed_total_is;
    let saved_ep = st.minted_in_ep.clone();
    let pre_v_is = compute_v_is_market_usd_e8s(st)?;

    let mut basket: BTreeMap<AssetKind, u128> = BTreeMap::new();
    if amt_a > 0 {
        *basket.entry(target_pair.asset_a).or_insert(0) += amt_a;
    }
    if amt_b > 0 {
        *basket.entry(target_pair.asset_b).or_insert(0) += amt_b;
    }

    // Case 2: Dormant target pair when >= 1 healthy pool already exists -> 50% opens target, 50% goes to P_healthy (`T-15`)
    let mut added_usd_total: u128 = 0;
    if is_target_dormant {
        let half_a = amt_a / 2;
        let half_b = amt_b / 2;
        let open_res = ensure_or_instantiate_core_pool(
            st,
            target_pair,
            half_a,
            half_b,
            now_ns,
            skip_imbalance_fee,
        );
        if let Err(e) = open_res {
            st.pools = saved_pools;
            return Err(e);
        }
        *basket.get_mut(&target_pair.asset_a).unwrap() -= half_a;
        *basket.get_mut(&target_pair.asset_b).unwrap() -= half_b;
        let opened_usd = xrc::pool_tvl_usd_e8s(st, st.pools.get(&target_pair).unwrap())?;
        added_usd_total += opened_usd;
        // Weight-deviation fee on w_k = 0: 30 bps * (1 - 0) = 30 bps on the 50% routing into P_healthy
        if !skip_imbalance_fee {
            let rem_a = basket.get(&target_pair.asset_a).copied().unwrap_or(0);
            let rem_b = basket.get(&target_pair.asset_b).copied().unwrap_or(0);
            let fee_a = mul_div_ceil(rem_a, SWAP_FEE_BPS, BPS_DENOMINATOR)?;
            let fee_b = mul_div_ceil(rem_b, SWAP_FEE_BPS, BPS_DENOMINATOR)?;
            if fee_a > 0 {
                *basket.get_mut(&target_pair.asset_a).unwrap() -= fee_a;
                record_split_fee(st, target_pair.asset_a, fee_a);
            }
            if fee_b > 0 {
                *basket.get_mut(&target_pair.asset_b).unwrap() -= fee_b;
                record_split_fee(st, target_pair.asset_b, fee_b);
            }
        }
    } else {
        // Case 3: Target pool is already live and healthy
        // Apply weight-deviation fee: f_ref * (1 - w_k) (`I-07`, `T-19`)
        if healthy_pools.len() > 1 && !skip_imbalance_fee {
            let total_healthy_tvl: u128 = healthy_pools
                .iter()
                .filter_map(|p| st.pools.get(p))
                .filter_map(|p| xrc::pool_tvl_usd_e8s(st, p).ok())
                .sum();
            let target_tvl = st
                .pools
                .get(&target_pair)
                .and_then(|p| xrc::pool_tvl_usd_e8s(st, p).ok())
                .unwrap_or(0);
            let w_k_bps = if total_healthy_tvl > 0 {
                mul_div_floor(target_tvl, BPS_DENOMINATOR, total_healthy_tvl)?
            } else {
                0
            };
            let imb_bps = mul_div_ceil(
                SWAP_FEE_BPS,
                BPS_DENOMINATOR.saturating_sub(w_k_bps),
                BPS_DENOMINATOR,
            )?;
            let cur_a = basket.get(&target_pair.asset_a).copied().unwrap_or(0);
            let cur_b = basket.get(&target_pair.asset_b).copied().unwrap_or(0);
            let fee_a = mul_div_ceil(cur_a, imb_bps, BPS_DENOMINATOR)?;
            let fee_b = mul_div_ceil(cur_b, imb_bps, BPS_DENOMINATOR)?;
            if fee_a > 0 {
                *basket.get_mut(&target_pair.asset_a).unwrap() -= fee_a;
                record_split_fee(st, target_pair.asset_a, fee_a);
            }
            if fee_b > 0 {
                *basket.get_mut(&target_pair.asset_b).unwrap() -= fee_b;
                record_split_fee(st, target_pair.asset_b, fee_b);
            }
        }
    }

    // Now allocate `basket` across `healthy_pools` (`P_healthy`):
    // - If `is_target_dormant`: `healthy_pools` contains existing live healthy pools (weighted proportionally `w_j`).
    // - Else if `healthy_pools.len() == 1`: 100% into `target_pair`.
    // - Else: `theta_k = (1 + w_k)/2`, `theta_j = 0.5 * w_j`.
    let total_rem_usd: u128 = basket
        .iter()
        .filter_map(|(a, amt)| xrc::usd_value_floor(st, *a, *amt).ok())
        .sum();

    if total_rem_usd > 0 && !healthy_pools.is_empty() {
        let mut pool_weights: Vec<(PoolPair, u128)> = Vec::new();
        let total_healthy_tvl: u128 = healthy_pools
            .iter()
            .filter_map(|p| st.pools.get(p))
            .filter_map(|p| xrc::pool_tvl_usd_e8s(st, p).ok())
            .sum();

        for p in &healthy_pools {
            let tvl = st
                .pools
                .get(p)
                .and_then(|cp| xrc::pool_tvl_usd_e8s(st, cp).ok())
                .unwrap_or(0);
            let w_bps = if total_healthy_tvl > 0 {
                mul_div_floor(tvl, BPS_DENOMINATOR, total_healthy_tvl)?
            } else {
                0
            };
            let theta_bps = if is_target_dormant {
                w_bps
            } else if healthy_pools.len() == 1 {
                BPS_DENOMINATOR
            } else if *p == target_pair {
                (BPS_DENOMINATOR + w_bps) / 2
            } else {
                w_bps / 2
            };
            pool_weights.push((*p, theta_bps));
        }

        // Normalize weights so sum == BPS_DENOMINATOR
        let sum_theta: u128 = pool_weights.iter().map(|(_, t)| *t).sum();
        if sum_theta > 0 {
            // Compute Master Shopping List of token quantities needed across healthy_pools
            let mut shopping_list: BTreeMap<AssetKind, u128> = BTreeMap::new();
            let mut per_pool_needs: Vec<(PoolPair, u128, u128)> = Vec::new();
            for (pair, theta) in &pool_weights {
                let pool = st.pools.get(pair).unwrap();
                let tvl = xrc::pool_tvl_usd_e8s(st, pool)?;
                if tvl == 0 {
                    continue;
                }
                let usd_alloc = mul_div_floor(total_rem_usd, *theta, sum_theta)?;
                if usd_alloc == 0 {
                    continue;
                }
                let tvl_a = xrc::usd_value_floor(st, pair.asset_a, pool.reserve_a)?;
                let tvl_b = xrc::usd_value_floor(st, pair.asset_b, pool.reserve_b)?;
                let tvl_sum = (tvl_a + tvl_b).max(1);
                let need_a = mul_div_floor(
                    pool.reserve_a,
                    mul_div_floor(usd_alloc, tvl_a, tvl_sum)?,
                    tvl_a.max(1),
                )?;
                let need_b = mul_div_floor(
                    pool.reserve_b,
                    mul_div_floor(usd_alloc, tvl_b, tvl_sum)?,
                    tvl_b.max(1),
                )?;
                *shopping_list.entry(pair.asset_a).or_insert(0) += need_a;
                *shopping_list.entry(pair.asset_b).or_insert(0) += need_b;
                per_pool_needs.push((*pair, need_a, need_b));
            }

            // Master Shopping List Netting: <= 1 netted swap per deficit token (`I-07`, `T-16`)
            let mut deficits: Vec<(AssetKind, u128)> = Vec::new();
            let mut surpluses: Vec<(AssetKind, u128)> = Vec::new();
            for asset in AssetKind::ALL {
                let need = shopping_list.get(&asset).copied().unwrap_or(0);
                let have = basket.get(&asset).copied().unwrap_or(0);
                if need > have {
                    deficits.push((asset, need - have));
                } else if have > need {
                    surpluses.push((asset, have - need));
                }
            }

            // Execute at most one netted swap per deficit token from available surplus (`<= max_zap_impact_bps`).
            let max_imp = Some(st.config.max_zap_impact_bps);
            for (def_asset, def_amt) in deficits {
                if def_amt == 0 {
                    continue;
                }
                let def_usd = xrc::usd_value_ceil(st, def_asset, def_amt)?;
                // Account for ~30 bps swap fee so target need is met cleanly
                let target_in_usd =
                    mul_div_ceil(def_usd, BPS_DENOMINATOR, BPS_DENOMINATOR - SWAP_FEE_BPS)?;
                for (sur_asset, sur_avail) in surpluses.iter_mut() {
                    if *sur_avail == 0 || def_amt == 0 {
                        continue;
                    }
                    let Ok(want_sur) = xrc::usd_to_asset_floor(st, *sur_asset, target_in_usd)
                    else {
                        continue;
                    };
                    let swap_in = want_sur.min(*sur_avail);
                    if swap_in == 0 {
                        continue;
                    }
                    if let Ok((out_amt, _imp)) =
                        swap_route_exact_in_in_ram(st, *sur_asset, def_asset, swap_in, 1, max_imp)
                    {
                        *sur_avail -= swap_in;
                        *basket.get_mut(sur_asset).unwrap() -= swap_in;
                        *basket.entry(def_asset).or_insert(0) += out_amt;
                        let _ = def_amt.saturating_sub(out_amt);
                        break; // <= 1 netted swap per deficit asset (`I-07`)
                    }
                }
            }

            // Deposit ratio-preserving into each healthy pool (`I-35`).
            for (pair, need_a, need_b) in per_pool_needs {
                let avail_a = basket.get(&pair.asset_a).copied().unwrap_or(0);
                let avail_b = basket.get(&pair.asset_b).copied().unwrap_or(0);
                let req_a = need_a.min(avail_a);
                let req_b = need_b.min(avail_b);
                if req_a == 0 || req_b == 0 {
                    continue;
                }
                let (used_a, used_b) =
                    match add_liquidity_ratio_preserving_in_ram(st, pair, req_a, req_b) {
                        Ok(u) => u,
                        Err(e) => {
                            st.pools = saved_pools;
                            st.creator_accrued = saved_creator;
                            st.ppl_basket = saved_ppl;
                            st.epochs.current_fee_pot = saved_pot;
                            st.fee_stats = saved_stats;
                            st.config.committed_total_is = saved_committed;
                            st.minted_in_ep = saved_ep;
                            return Err(e);
                        }
                    };
                *basket.get_mut(&pair.asset_a).unwrap() -= used_a;
                *basket.get_mut(&pair.asset_b).unwrap() -= used_b;
                let ua_usd = xrc::usd_value_floor(st, pair.asset_a, used_a)?;
                let ub_usd = xrc::usd_value_floor(st, pair.asset_b, used_b)?;
                added_usd_total = added_usd_total.saturating_add(ua_usd + ub_usd);
            }
        }
    }

    if added_usd_total == 0 {
        st.pools = saved_pools;
        st.creator_accrued = saved_creator;
        st.ppl_basket = saved_ppl;
        st.epochs.current_fee_pot = saved_pot;
        st.fee_stats = saved_stats;
        st.config.committed_total_is = saved_committed;
        st.minted_in_ep = saved_ep;
        return Err(ProtocolError::BelowThreshold(
            "deposit added zero pool liquidity (check balances/pair impact)".into(),
        ));
    }

    let (user_is, _burned) =
        match mint_is_shares_accounting_at_v_is(st, recipient, added_usd_total, pre_v_is) {
            Ok(v) => v,
            Err(e) => {
                st.pools = saved_pools;
                st.creator_accrued = saved_creator;
                st.ppl_basket = saved_ppl;
                st.epochs.current_fee_pot = saved_pot;
                st.fee_stats = saved_stats;
                st.config.committed_total_is = saved_committed;
                st.minted_in_ep = saved_ep;
                return Err(e);
            }
        };

    if user_is < min_is_out {
        st.pools = saved_pools;
        st.creator_accrued = saved_creator;
        st.ppl_basket = saved_ppl;
        st.epochs.current_fee_pot = saved_pot;
        st.fee_stats = saved_stats;
        st.config.committed_total_is = saved_committed;
        st.minted_in_ep = saved_ep;
        return Err(ProtocolError::SlippageExceeded(format!(
            "minted IS {} < min_is_out {}",
            user_is, min_is_out
        )));
    }

    // Retain only non-zero leftover dust for refund to caller's escrow
    basket.retain(|_, v| *v > 0);
    let _ = healthy_pools.len();
    Ok((user_is, basket))
}

/// Public Netted 50/50 In-Zap over caller's custodial escrow (`D-06`, `T-03`, `T-15`–`T-19`).
pub async fn mint_is_with_5050_netted_zap(
    caller: Principal,
    asset_a: AssetKind,
    asset_b: AssetKind,
    amount_a: Nat,
    amount_b: Nat,
    min_is_out: Nat,
    tx_key: ClientTxKey,
) -> Result<Nat, ProtocolError> {
    let amt_a: u128 = amount_a
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("amount_a overflow".into()))?;
    let amt_b: u128 = amount_b
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("amount_b overflow".into()))?;
    let min_out: u128 = min_is_out
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("min_is_out overflow".into()))?;
    if amt_a == 0 && amt_b == 0 {
        return Err(ProtocolError::InvalidInput(
            "deposit amounts cannot both be 0".into(),
        ));
    }
    if let Some(prev) = check_or_record_tx_key(caller, &tx_key)? {
        return Ok(prev.value_e8s.into());
    }
    let _guard = InFlightGuard::acquire(caller)?;
    // Automatic wake-up for a pair that may not be in the active set yet.
    let _ = xrc::ensure_xrc_fresh_for(&[asset_a, asset_b]).await;

    let pair = PoolPair::canonical(asset_a, asset_b)?;
    let (in_a, in_b) = if pair.asset_a == asset_a {
        (amt_a, amt_b)
    } else {
        (amt_b, amt_a)
    };

    let now_ns = ic_cdk::api::time();
    let (user_is, is_ledger) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;

        // Quarantined targets reject direct mints before any escrow is touched (`I-08`, `T-23`).
        if let Some(pool) = st.pools.get(&pair) {
            if pool.quarantine != QuarantineStatus::Healthy {
                return Err(ProtocolError::Quarantined(
                    "target pool is quarantined (I-08/T-23)".into(),
                ));
            }
        }

        // Check balances + fixed TTI fee if TTI is supplied (`I-31`, `T-54`)
        let tti_amt = if pair.asset_a == AssetKind::Tti {
            in_a
        } else if pair.asset_b == AssetKind::Tti {
            in_b
        } else {
            0
        };
        if tti_amt > 0 && !is_protocol_account(&st, caller) {
            let avail_tti = escrow::available_u128(&st, caller, AssetKind::Tti)?;
            if avail_tti < tti_amt + tti_math::TTI_TRANSFER_FEE_E8S {
                return Err(ProtocolError::InsufficientEscrowBalance {
                    required: (tti_amt + tti_math::TTI_TRANSFER_FEE_E8S).into(),
                    available: avail_tti.into(),
                });
            }
        }

        let saved_escrow = st.escrow.clone();
        let saved_creator = st.creator_accrued.clone();
        let saved_stats = st.fee_stats.clone();

        if tti_amt > 0 {
            charge_tti_fixed_fee(&mut st, caller)?;
        }
        if let Err(e) = escrow::debit_available(&mut st, caller, pair.asset_a, in_a)
            .and_then(|_| escrow::debit_available(&mut st, caller, pair.asset_b, in_b))
        {
            st.escrow = saved_escrow;
            st.creator_accrued = saved_creator;
            st.fee_stats = saved_stats;
            return Err(e);
        }

        let res = execute_netted_in_zap_in_ram(
            &mut st,
            pair,
            in_a,
            in_b,
            min_out,
            AccountKey::main(caller),
            false,
            now_ns,
        );
        match res {
            Ok((minted_is, leftovers)) => {
                for (asset, amt) in leftovers {
                    escrow::credit_available(&mut st, caller, asset, amt)?;
                }
                Ok((minted_is, st.config.is_ledger))
            }
            Err(e) => {
                st.escrow = saved_escrow;
                st.creator_accrued = saved_creator;
                st.fee_stats = saved_stats;
                Err(e)
            }
        }
    })?;

    dispatch_minted_is(
        is_ledger,
        Account {
            owner: caller,
            subaccount: None,
        },
        user_is,
        b"MZAP",
        tx_key.client_nonce,
    )
    .await?;

    store_tx_outcome(&tx_key, "mint_is_5050_zap".into(), user_is, now_ns);
    Ok(user_is.into())
}

/// Authorized cross-canister hook called by `reserve-core` during Path A/B minting and Phase-2 auction settlement.
/// Pulls `(amt_a, amt_b)` from `reserve-core` via ICRC-2, runs Netted 50/50 Zap (or directed deposit), and mints IS to `recipient`.
pub async fn reserve_mint_is_for_user(
    caller: Principal,
    recipient: Principal,
    asset_a: AssetKind,
    asset_b: AssetKind,
    amt_a: Nat,
    amt_b: Nat,
    directed_only: bool,
    memo: Vec<u8>,
) -> Result<Nat, ProtocolError> {
    let a_u128: u128 = amt_a
        .0
        .clone()
        .try_into()
        .map_err(|_| ProtocolError::Overflow("amt_a overflow".into()))?;
    let b_u128: u128 = amt_b
        .0
        .clone()
        .try_into()
        .map_err(|_| ProtocolError::Overflow("amt_b overflow".into()))?;
    let pair = PoolPair::canonical(asset_a, asset_b)?;
    let (in_a, in_b) = if pair.asset_a == asset_a {
        (a_u128, b_u128)
    } else {
        (b_u128, a_u128)
    };

    // reserve-core may be warm while dex-core has idled and backed its oracle off. Wake the
    // pair before the freshness gate so a Path A mint cannot fail on a cold dex cache.
    let _ = xrc::ensure_xrc_fresh_for(&[pair.asset_a, pair.asset_b]).await;

    let now_ns = ic_cdk::api::time();
    let (ledger_a, fee_a, ledger_b, fee_b, is_ledger, tti_ledger) = STATE.with(|s| {
        let st = s.borrow();
        ensure_not_paused(&st)?;
        ensure_reserve_core(&st, caller)?;
        if let Some(pool) = st.pools.get(&pair) {
            if pool.quarantine != QuarantineStatus::Healthy {
                return Err(ProtocolError::Quarantined(
                    "direct mint/in-zap to quarantined pool rejected (I-08/T-23)".into(),
                ));
            }
        }
        if !xrc::xrc_fresh(&st, pair.asset_a, now_ns) || !xrc::xrc_fresh(&st, pair.asset_b, now_ns)
        {
            return Err(ProtocolError::OracleStaleOrUnavailable(
                "XRC cache stale (>120s) for target pair".into(),
            ));
        }
        let fa = st
            .asset_registry
            .get(&pair.asset_a)
            .map(|e| e.transfer_fee)
            .unwrap_or(0);
        let fb = st
            .asset_registry
            .get(&pair.asset_b)
            .map(|e| e.transfer_fee)
            .unwrap_or(0);
        Ok::<_, ProtocolError>((
            asset_ledger(&st, pair.asset_a)?,
            fa,
            asset_ledger(&st, pair.asset_b)?,
            fb,
            st.config.is_ledger,
            st.config.tti_ledger,
        ))
    })?;
    let _ = tti_ledger;

    let self_id = ic_cdk::api::canister_self();
    let mut pulled: Vec<(AssetKind, Principal, u128, u128)> = Vec::new();
    for (asset, ledger, fee, amt) in [
        (pair.asset_a, ledger_a, fee_a, in_a),
        (pair.asset_b, ledger_b, fee_b, in_b),
    ] {
        if amt == 0 || asset == AssetKind::Tti {
            continue;
        }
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
            amount: amt.into(),
            fee: None,
            memo: Some(Memo::from(memo.clone())),
            created_at_time: Some(now_ns),
        };
        match icrc2_transfer_from_outcome(ledger, pull_args).await {
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {
                pulled.push((asset, ledger, fee, amt));
            }
            CallOutcome::Rejected(msg) => {
                refund_reserve_pulled_legs(caller, pulled, &memo).await;
                return Err(ProtocolError::LedgerError(format!(
                    "{asset:?} pull of {amt} failed: {msg}"
                )));
            }
            CallOutcome::Unknown(msg) => {
                return Err(ProtocolError::Pending(msg));
            }
        }
    }

    let now_after = ic_cdk::api::time();
    let minted_res = STATE.with(|s| {
        let mut st = s.borrow_mut();
        let (minted, leftovers) = execute_netted_in_zap_in_ram(
            &mut st,
            pair,
            in_a,
            in_b,
            1,
            AccountKey::main(recipient),
            directed_only,
            now_after,
        )?;
        for (asset, amt) in leftovers {
            escrow::credit_available(&mut st, recipient, asset, amt)?;
        }
        Ok::<_, ProtocolError>(minted)
    });

    let minted_is = match minted_res {
        Ok(m) => m,
        Err(e) => {
            refund_reserve_pulled_legs(caller, pulled, &memo).await;
            return Err(e);
        }
    };

    dispatch_minted_is(
        is_ledger,
        Account {
            owner: recipient,
            subaccount: None,
        },
        minted_is,
        b"RMNT",
        now_after,
    )
    .await?;

    Ok(minted_is.into())
}

async fn refund_reserve_pulled_legs(
    reserve_core: Principal,
    pulled: Vec<(AssetKind, Principal, u128, u128)>,
    memo: &[u8],
) {
    for (asset, ledger, fee, amt) in pulled {
        if amt <= fee {
            continue;
        }
        let send = amt - fee;
        let args = TransferArg {
            from_subaccount: None,
            to: Account {
                owner: reserve_core,
                subaccount: None,
            },
            fee: Some(fee.into()),
            created_at_time: Some(ic_cdk::api::time()),
            memo: Some(Memo::from(memo.to_vec())),
            amount: send.into(),
        };
        if !matches!(
            icrc1_transfer_outcome(ledger, args).await,
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_)
        ) {
            STATE.with(|s| {
                escrow::credit_claimable(
                    &mut s.borrow_mut(),
                    reserve_core,
                    EscrowAsset::Core(asset),
                    amt,
                );
            });
        }
    }
}

/// Authorized TTI recovery hook called by `reserve-core` if a Path-A mint or Returned-TTI auction
/// transferred TTI to `(dex-core, None)` and `reserve_mint_is_for_user` could not complete (`I-01`, `I-25`).
/// Moves `amount_tti - TTI_TRANSFER_FEE_E8S` into `(reserve_core, Some(returned_tti_vault_subaccount()))`
/// so TTI is never stranded in `dex-core`.
pub async fn reserve_recover_tti(
    caller: Principal,
    amount_tti: Nat,
    memo: Vec<u8>,
) -> Result<Nat, ProtocolError> {
    let amt: u128 = amount_tti
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("amount_tti overflow".into()))?;
    let tti_ledger = STATE.with(|s| {
        let st = s.borrow();
        ensure_not_paused(&st)?;
        ensure_reserve_core(&st, caller)?;
        Ok::<_, ProtocolError>(st.config.tti_ledger)
    })?;
    if amt <= TTI_TRANSFER_FEE_E8S {
        return Ok(0u64.into());
    }
    let net = amt - TTI_TRANSFER_FEE_E8S;
    let args = TransferArg {
        from_subaccount: None,
        to: Account {
            owner: caller,
            subaccount: Some(returned_tti_vault_subaccount()),
        },
        fee: Some(TTI_TRANSFER_FEE_E8S.into()),
        created_at_time: Some(ic_cdk::api::time()),
        memo: Some(Memo::from(memo)),
        amount: net.into(),
    };
    match icrc1_transfer_outcome(tti_ledger, args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => Ok(net.into()),
        CallOutcome::Rejected(msg) => Err(ProtocolError::LedgerError(format!(
            "reserve_recover_tti rejected: {msg}"
        ))),
        CallOutcome::Unknown(msg) => Err(ProtocolError::Pending(msg)),
    }
}

/// Unlocks `sigma = delta_is / committed_total_is` ratio-preserving across every live Core pool (`I-09`, `I-35`).
fn unlock_pro_rata_pools_in_ram(
    st: &mut DexState,
    delta_is: u128,
) -> Result<(BTreeMap<AssetKind, u128>, BTreeMap<AssetKind, u128>), ProtocolError> {
    let total_is = st.config.committed_total_is;
    if total_is == 0 || delta_is > total_is {
        return Err(ProtocolError::InvalidInput(
            "burn amount exceeds committed_total_is".into(),
        ));
    }
    let mut healthy_slices: BTreeMap<AssetKind, u128> = BTreeMap::new();
    let mut quarantined_slices: BTreeMap<AssetKind, u128> = BTreeMap::new();

    for pool in st.pools.values_mut() {
        let out_a = mul_div_floor(pool.reserve_a, delta_is, total_is)?;
        let out_b = mul_div_floor(pool.reserve_b, delta_is, total_is)?;
        pool.reserve_a -= out_a;
        pool.reserve_b -= out_b;
        if pool.quarantine == QuarantineStatus::Healthy {
            *healthy_slices.entry(pool.pair.asset_a).or_insert(0) += out_a;
            *healthy_slices.entry(pool.pair.asset_b).or_insert(0) += out_b;
        } else {
            // Quarantined slices MUST stay in-kind without swap (`I-08`, `T-25`)
            *quarantined_slices.entry(pool.pair.asset_a).or_insert(0) += out_a;
            *quarantined_slices.entry(pool.pair.asset_b).or_insert(0) += out_b;
        }
    }
    st.config.committed_total_is -= delta_is;
    Ok((healthy_slices, quarantined_slices))
}

/// 100% pro-rata Global IS burn & Out-Zap (Modes A / B / C, `D-06`, `I-07`–`I-09`, `T-20`, `T-21`, `T-25`, `T-29`).
pub async fn burn_global_is(
    caller: Principal,
    amount_is: Nat,
    mode: OutZapMode,
    tx_key: ClientTxKey,
) -> Result<Vec<(AssetKind, Nat)>, ProtocolError> {
    let delta_is: u128 = amount_is
        .0
        .clone()
        .try_into()
        .map_err(|_| ProtocolError::Overflow("amount_is overflow".into()))?;
    if delta_is == 0 {
        return Err(ProtocolError::InvalidInput(
            "burn amount must be > 0".into(),
        ));
    }
    if let Some(prev) = check_or_record_tx_key(caller, &tx_key)? {
        return Ok(vec![(AssetKind::CkBtc, prev.value_e8s.into())]);
    }
    let _guard = InFlightGuard::acquire(caller)?;
    let active_assets = STATE.with(|s| xrc::active_xrc_assets(&s.borrow()));
    let _ = xrc::ensure_xrc_fresh_for(&active_assets).await;

    let (cooldown, esc_avail, is_ledger) = STATE.with(|s| {
        let st = s.borrow();
        ensure_not_paused(&st)?;
        let cooldown = escrow::cooldown_locked_is(&st, &AccountKey::main(caller));
        let esc_avail: u128 = st
            .is_escrow
            .get(&caller)
            .map(|e| e.available.0.clone().try_into().unwrap_or(0))
            .unwrap_or(0);
        Ok::<_, ProtocolError>((cooldown, esc_avail, st.config.is_ledger))
    })?;

    // `minted_in_ep` lives in RAM and is only meaningful against the spendable balance, so read the
    // live wallet balance when the burn comes from the `is-ledger` (`I-07`, `T-20`).
    let use_escrow = esc_avail >= delta_is;
    if cooldown > 0 {
        let spendable = if use_escrow {
            esc_avail
        } else {
            let bal = Call::bounded_wait(is_ledger, "icrc1_balance_of")
                .with_arg(Account {
                    owner: caller,
                    subaccount: None,
                })
                .await
                .map_err(|e| {
                    ProtocolError::LedgerError(format!("is-ledger balance query failed: {e}"))
                })?
                .candid::<Nat>()
                .map_err(|e| {
                    ProtocolError::LedgerError(format!("is-ledger balance decode failed: {e}"))
                })?;
            bal.0.try_into().unwrap_or(0)
        };
        if spendable.saturating_sub(cooldown) < delta_is {
            return Err(ProtocolError::CooldownActive(
                "same-epoch burn blocked by mintedInEp guard (I-07/T-20)".into(),
            ));
        }
    }
    if use_escrow {
        STATE.with(|s| escrow::debit_is_available(&mut s.borrow_mut(), caller, delta_is))?;
    }

    let self_id = ic_cdk::api::canister_self();
    if !use_escrow {
        // Pull IS directly to `(dex_core, None)` (minting account) -> ICRC-1 ledger burns it atomically!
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
            amount: amount_is.clone(),
            fee: Some(0u64.into()),
            memo: Some(escrow::tx_memo(b"BURN", tx_key.client_nonce)),
            created_at_time: Some(tx_key.client_created_at_ns),
        };
        match icrc2_transfer_from_outcome(is_ledger, pull_args).await {
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {}
            CallOutcome::Rejected(msg) => return Err(ProtocolError::LedgerError(msg)),
            CallOutcome::Unknown(msg) => return Err(ProtocolError::Pending(msg)),
        }
    } else {
        // Burn internal escrow balance on `is-ledger` by transferring from `ESC` subaccount to minting account
        let esc_sub = tti_types::tagged_principal_subaccount(*b"ESC", caller);
        let burn_args = TransferArg {
            from_subaccount: Some(esc_sub),
            to: Account {
                owner: self_id,
                subaccount: None,
            },
            fee: Some(0u64.into()),
            created_at_time: Some(tx_key.client_created_at_ns),
            memo: Some(escrow::tx_memo(b"BRNE", tx_key.client_nonce)),
            amount: amount_is.clone(),
        };
        let _ = icrc1_transfer_outcome(is_ledger, burn_args).await;
    }

    let now_ns = ic_cdk::api::time();
    let payouts = STATE.with(|s| {
        let mut st = s.borrow_mut();
        let saved_pools = st.pools.clone();
        let saved_committed = st.config.committed_total_is;
        let saved_creator = st.creator_accrued.clone();
        let saved_ppl = st.ppl_basket.clone();
        let saved_pot = st.epochs.current_fee_pot.clone();
        let saved_stats = st.fee_stats.clone();

        let (mut healthy_slices, quarantined_slices) =
            match unlock_pro_rata_pools_in_ram(&mut st, delta_is) {
                Ok(v) => v,
                Err(e) => {
                    if use_escrow {
                        let _ = escrow::credit_is_available(&mut st, caller, delta_is);
                    }
                    return Err(e);
                }
            };

        let mut delivered: BTreeMap<AssetKind, u128> = BTreeMap::new();
        // Quarantined slices are ALWAYS delivered in-kind (`I-08`, `T-25`)
        for (asset, amt) in quarantined_slices {
            if amt > 0 {
                *delivered.entry(asset).or_insert(0) += amt;
            }
        }

        match &mode {
            OutZapMode::RawBasket => {
                // Mode A: works even when XRC is stale (`T-44`), 0 extra swap fee (`I-10`, `T-29`)
                for (asset, amt) in healthy_slices {
                    if amt > 0 {
                        *delivered.entry(asset).or_insert(0) += amt;
                    }
                }
            }
            OutZapMode::SingleAsset {
                target_asset,
                min_out,
            } => {
                if !xrc::xrc_fresh(&st, *target_asset, now_ns) {
                    st.pools = saved_pools;
                    st.config.committed_total_is = saved_committed;
                    if use_escrow {
                        let _ = escrow::credit_is_available(&mut st, caller, delta_is);
                    }
                    return Err(ProtocolError::OracleStaleOrUnavailable(
                        "SingleAsset Out-Zap requires fresh XRC".into(),
                    ));
                }
                let target_amt = healthy_slices.remove(target_asset).unwrap_or(0);
                let mut total_target = target_amt;
                for (src, amt) in healthy_slices {
                    if amt == 0 {
                        continue;
                    }
                    if let Ok((out, _)) =
                        swap_route_exact_in_in_ram(&mut st, src, *target_asset, amt, 1, None)
                    {
                        total_target += out;
                    } else {
                        // If no healthy route exists for one asset, deliver in-kind without revert (`I-08`)
                        *delivered.entry(src).or_insert(0) += amt;
                    }
                }
                let min_o: u128 = min_out.0.clone().try_into().unwrap_or(0);
                if total_target < min_o {
                    st.pools = saved_pools;
                    st.config.committed_total_is = saved_committed;
                    st.creator_accrued = saved_creator;
                    st.ppl_basket = saved_ppl;
                    st.epochs.current_fee_pot = saved_pot;
                    st.fee_stats = saved_stats;
                    if use_escrow {
                        let _ = escrow::credit_is_available(&mut st, caller, delta_is);
                    }
                    return Err(ProtocolError::SlippageExceeded(format!(
                        "SingleAsset Out-Zap {} < min_out {}",
                        total_target, min_o
                    )));
                }
                if total_target > 0 {
                    *delivered.entry(*target_asset).or_insert(0) += total_target;
                }
            }
            OutZapMode::BoundedTransfers { preferred_asset } => {
                // Mode C: ensure distinct transfers <= MAX_OUT_ZAP_TRANSFERS (6)
                let mut pairs: Vec<(AssetKind, u128)> =
                    healthy_slices.into_iter().filter(|(_, v)| *v > 0).collect();
                // Always keep preferred_asset + largest outputs; merge excess if > 6
                let total_distinct = pairs.len() + delivered.len();
                if total_distinct > MAX_OUT_ZAP_TRANSFERS {
                    let excess = total_distinct - MAX_OUT_ZAP_TRANSFERS;
                    pairs.sort_by_key(|(a, amt)| {
                        if a == preferred_asset {
                            u128::MAX
                        } else {
                            *amt
                        }
                    });
                    for (idx, (src, amt)) in pairs.into_iter().enumerate() {
                        if idx < excess && src != *preferred_asset {
                            if let Ok((out, _)) = swap_route_exact_in_in_ram(
                                &mut st,
                                src,
                                *preferred_asset,
                                amt,
                                1,
                                None,
                            ) {
                                *delivered.entry(*preferred_asset).or_insert(0) += out;
                            } else {
                                *delivered.entry(src).or_insert(0) += amt;
                            }
                        } else {
                            *delivered.entry(src).or_insert(0) += amt;
                        }
                    }
                } else {
                    for (asset, amt) in pairs {
                        *delivered.entry(asset).or_insert(0) += amt;
                    }
                }
            }
        }

        // Credit delivered slices into caller's custodial escrow `available`
        for (asset, amt) in &delivered {
            escrow::credit_available(&mut st, caller, *asset, *amt)?;
        }

        Ok::<_, ProtocolError>(
            delivered
                .into_iter()
                .map(|(a, v)| (a, v.into()))
                .collect::<Vec<_>>(),
        )
    })?;

    store_tx_outcome(&tx_key, "burn_global_is".into(), delta_is, now_ns);
    Ok(payouts)
}

/// Authorized Tier-2 in-kind burn hook called by `reserve-core` (`§16.5`, `I-19`, `T-33`).
/// Burns `amount_is` from `reserve-core`, unlocks pro-rata pool slices without swaps, sends
/// non-TTI slices to `reserve-core` and TTI slices to `RETURNED_TTI_VAULT` (never burned!).
pub async fn burn_reserve_is_in_kind(
    caller: Principal,
    from_subaccount: Option<[u8; 32]>,
    amount_is: Nat,
    memo: Vec<u8>,
) -> Result<Vec<(AssetKind, Nat)>, ProtocolError> {
    let delta_is: u128 = amount_is
        .0
        .clone()
        .try_into()
        .map_err(|_| ProtocolError::Overflow("amount_is overflow".into()))?;
    if delta_is == 0 {
        return Err(ProtocolError::InvalidInput(
            "burn amount must be > 0".into(),
        ));
    }
    let memo_key: String = memo.iter().map(|b| format!("{b:02x}")).collect();
    if let Some(prev) = STATE.with(|s| s.borrow().reserve_burn_memos.get(&memo_key).cloned()) {
        return Ok(prev);
    }
    let _guard = InFlightGuard::acquire(caller)?;
    let active_assets = STATE.with(|s| xrc::active_xrc_assets(&s.borrow()));
    let _ = xrc::ensure_xrc_fresh_for(&active_assets).await;

    let is_ledger = STATE.with(|s| {
        let st = s.borrow();
        ensure_not_paused(&st)?;
        ensure_reserve_core(&st, caller)?;
        Ok::<_, ProtocolError>(st.config.is_ledger)
    })?;

    let self_id = ic_cdk::api::canister_self();
    let now_ns = ic_cdk::api::time();
    let pull_args = TransferFromArgs {
        spender_subaccount: None,
        from: Account {
            owner: caller,
            subaccount: from_subaccount,
        },
        to: Account {
            owner: self_id,
            subaccount: None,
        },
        amount: amount_is.clone(),
        fee: Some(0u64.into()),
        memo: Some(Memo::from(memo.clone())),
        created_at_time: Some(now_ns),
    };
    match icrc2_transfer_from_outcome(is_ledger, pull_args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {}
        CallOutcome::Rejected(msg) => return Err(ProtocolError::LedgerError(msg)),
        CallOutcome::Unknown(msg) => return Err(ProtocolError::Pending(msg)),
    }

    let (slices, ledgers) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        let (healthy, quarantined) = unlock_pro_rata_pools_in_ram(&mut st, delta_is)?;
        let mut combined: BTreeMap<AssetKind, u128> = BTreeMap::new();
        for (a, v) in healthy.into_iter().chain(quarantined.into_iter()) {
            if v > 0 {
                *combined.entry(a).or_insert(0) += v;
            }
        }
        let mut ledgers = BTreeMap::new();
        for asset in combined.keys() {
            if let Ok(l) = asset_ledger(&st, *asset) {
                let fee = st
                    .asset_registry
                    .get(asset)
                    .map(|e| e.transfer_fee)
                    .unwrap_or(0);
                ledgers.insert(*asset, (l, fee));
            }
        }
        Ok::<_, ProtocolError>((combined, ledgers))
    })?;

    let mut out_vec = Vec::new();
    for (asset, amt) in slices {
        let Some((ledger, fee)) = ledgers.get(&asset).copied() else {
            continue;
        };
        if amt <= fee {
            continue;
        }
        let net = amt - fee;
        let to = if asset == AssetKind::Tti {
            // Extracted TTI moves strictly to `RETURNED_TTI_VAULT` (non-burnable subaccount, `I-01`, `I-19`)
            Account {
                owner: caller,
                subaccount: Some(returned_tti_vault_subaccount()),
            }
        } else {
            Account {
                owner: caller,
                subaccount: None,
            }
        };
        let t_args = TransferArg {
            from_subaccount: None,
            to,
            fee: Some(fee.into()),
            created_at_time: Some(ic_cdk::api::time()),
            memo: Some(Memo::from(memo.clone())),
            amount: net.into(),
        };
        match icrc1_transfer_outcome(ledger, t_args).await {
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {
                out_vec.push((asset, net.into()));
            }
            CallOutcome::Rejected(_) | CallOutcome::Unknown(_) => {
                STATE.with(|s| {
                    escrow::credit_claimable(
                        &mut s.borrow_mut(),
                        caller,
                        EscrowAsset::Core(asset),
                        amt,
                    );
                });
            }
        }
    }

    STATE.with(|s| {
        s.borrow_mut()
            .reserve_burn_memos
            .insert(memo_key, out_vec.clone());
    });
    Ok(out_vec)
}
