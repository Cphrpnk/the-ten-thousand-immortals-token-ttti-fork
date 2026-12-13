use candid::{CandidType, Nat, Principal};
use icrc_ledger_types::icrc1::account::Account;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use tti_math::{
    abs_diff_bps, mul_div_floor, POOL_OPEN_PARITY_BPS, POOL_OPEN_SIDE_USD_E8S, TTI_TRANSFER_FEE_E8S,
};
use tti_types::{AssetKind, ClientTxKey, PoolPair, ProtocolError, ProtocolPhase};

use crate::escrow;
use crate::pools::ensure_or_instantiate_core_pool;
use crate::state::{
    charge_tti_fixed_fee, check_or_record_tx_key, emit_event, ensure_not_paused,
    is_protocol_account, store_tx_outcome, AccountKey, BootstrapVault, DexState, InFlightGuard,
    STATE,
};
use crate::xrc;
use crate::zap::{dispatch_minted_is, mint_is_shares_accounting};

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct BootstrapStatusView {
    pub pair: PoolPair,
    pub is_live: bool,
    pub total_a: Nat,
    pub total_b: Nat,
    pub val_a_usd_e8s: Nat,
    pub val_b_usd_e8s: Nat,
    pub ready_to_finalize: bool,
    pub contributors_count: u64,
}

fn status_view(st: &DexState, pair: PoolPair) -> BootstrapStatusView {
    let is_live = st.pools.contains_key(&pair);
    let vault = st.bootstrap_vaults.get(&pair).cloned().unwrap_or_default();
    let val_a = xrc::usd_value_floor(st, pair.asset_a, vault.total_a).unwrap_or(0);
    let val_b = xrc::usd_value_floor(st, pair.asset_b, vault.total_b).unwrap_or(0);
    let matched_usd = val_a.min(val_b);
    let now_ns = ic_cdk::api::time();
    let ready = !is_live
        && matched_usd >= POOL_OPEN_SIDE_USD_E8S
        && xrc::xrc_fresh(st, pair.asset_a, now_ns)
        && xrc::xrc_fresh(st, pair.asset_b, now_ns);
    let mut owners: BTreeSet<Principal> = vault.pledges_a.keys().copied().collect();
    owners.extend(vault.pledges_b.keys().copied());
    BootstrapStatusView {
        pair,
        is_live,
        total_a: vault.total_a.into(),
        total_b: vault.total_b.into(),
        val_a_usd_e8s: val_a.into(),
        val_b_usd_e8s: val_b.into(),
        ready_to_finalize: ready,
        contributors_count: owners.len() as u64,
    }
}

pub fn get_bootstrap_status(pair: PoolPair) -> Result<BootstrapStatusView, ProtocolError> {
    let canonical = PoolPair::canonical(pair.asset_a, pair.asset_b)?;
    Ok(STATE.with(|s| status_view(&s.borrow(), canonical)))
}

/// Attempts to finalize a ready Bootstrapping Vault in RAM, returning IS payouts `(owner, is_amount)` to dispatch.
fn try_finalize_in_ram(
    st: &mut DexState,
    pair: PoolPair,
    now_ns: u64,
) -> Result<Option<Vec<(Principal, u128)>>, ProtocolError> {
    if st.pools.contains_key(&pair) {
        return Ok(None);
    }
    let Some(vault) = st.bootstrap_vaults.get(&pair).cloned() else {
        return Ok(None);
    };
    if vault.total_a == 0 || vault.total_b == 0 {
        return Ok(None);
    }
    if !xrc::xrc_fresh(st, pair.asset_a, now_ns) || !xrc::xrc_fresh(st, pair.asset_b, now_ns) {
        return Ok(None);
    }
    let val_a = xrc::usd_value_floor(st, pair.asset_a, vault.total_a)?;
    let val_b = xrc::usd_value_floor(st, pair.asset_b, vault.total_b)?;
    if val_a < POOL_OPEN_SIDE_USD_E8S || val_b < POOL_OPEN_SIDE_USD_E8S {
        return Ok(None);
    }
    // Parity is enforced, never silently trimmed: an off-oracle vault must be rebalanced by its
    // contributors before it can open (`D-04`, `T-47`).
    let parity_bps = abs_diff_bps(val_a, val_b)?;
    if parity_bps > POOL_OPEN_PARITY_BPS {
        return Err(ProtocolError::OffParity(format!(
            "bootstrap pledge parity {} bps exceeds +-{} bps",
            parity_bps, POOL_OPEN_PARITY_BPS
        )));
    }

    let mut owners: BTreeSet<Principal> = vault.pledges_a.keys().copied().collect();
    owners.extend(vault.pledges_b.keys().copied());

    let mut used_a_map: BTreeMap<Principal, u128> = BTreeMap::new();
    let mut used_b_map: BTreeMap<Principal, u128> = BTreeMap::new();

    let mut actual_a: u128 = 0;
    let mut actual_b: u128 = 0;

    for owner in &owners {
        let pa = vault.pledges_a.get(owner).copied().unwrap_or(0);
        let pb = vault.pledges_b.get(owner).copied().unwrap_or(0);
        if pa > 0 {
            used_a_map.insert(*owner, pa);
            actual_a += pa;
        }
        if pb > 0 {
            used_b_map.insert(*owner, pb);
            actual_b += pb;
        }
    }

    let check_va = xrc::usd_value_floor(st, pair.asset_a, actual_a)?;
    let check_vb = xrc::usd_value_floor(st, pair.asset_b, actual_b)?;
    if check_va < POOL_OPEN_SIDE_USD_E8S || check_vb < POOL_OPEN_SIDE_USD_E8S {
        return Ok(None);
    }

    let saved_pools = st.pools.clone();
    let saved_committed = st.config.committed_total_is;
    let saved_ep = st.minted_in_ep.clone();

    let newly = match ensure_or_instantiate_core_pool(st, pair, actual_a, actual_b, now_ns, false) {
        Ok(v) => v,
        Err(e) => {
            st.pools = saved_pools;
            return Err(e);
        }
    };

    let added_usd = check_va.saturating_add(check_vb);
    let (total_user_is, burned_min) = match mint_is_shares_accounting(
        st,
        AccountKey::main(ic_cdk::api::canister_self()),
        added_usd,
    ) {
        Ok(v) => v,
        Err(e) => {
            st.pools = saved_pools;
            st.config.committed_total_is = saved_committed;
            st.minted_in_ep = saved_ep;
            return Err(e);
        }
    };

    // Undo placeholder tag on self and distribute shares & cooldowns per contributor
    st.minted_in_ep = saved_ep;
    let mut payouts: Vec<(Principal, u128)> = Vec::new();
    let mut contrib_usds: Vec<(Principal, u128)> = Vec::new();
    let mut sum_contrib_usd: u128 = 0;

    for owner in &owners {
        let ua = used_a_map.get(owner).copied().unwrap_or(0);
        let ub = used_b_map.get(owner).copied().unwrap_or(0);
        let cu = xrc::usd_value_floor(st, pair.asset_a, ua)
            .unwrap_or(0)
            .saturating_add(xrc::usd_value_floor(st, pair.asset_b, ub).unwrap_or(0));
        if cu > 0 {
            contrib_usds.push((*owner, cu));
            sum_contrib_usd = sum_contrib_usd.saturating_add(cu);
        }
    }

    let mut distributed_is: u128 = 0;
    for (idx, (owner, cu)) in contrib_usds.iter().enumerate() {
        let share = if idx + 1 == contrib_usds.len() {
            total_user_is.saturating_sub(distributed_is)
        } else if sum_contrib_usd > 0 {
            mul_div_floor(total_user_is, *cu, sum_contrib_usd)?
        } else {
            0
        };
        if share > 0 {
            distributed_is += share;
            escrow::tag_minted_in_ep(st, AccountKey::main(*owner), share);
            payouts.push((*owner, share));
        }
    }

    // Remove vault now that every pledge became pool liquidity
    st.bootstrap_vaults.remove(&pair);

    if newly {
        emit_event(format!(
            "BootstrapPoolFinalized({:?}/{:?}, a={}, b={}, is_minted={}, burned_min={})",
            pair.asset_a, pair.asset_b, actual_a, actual_b, total_user_is, burned_min
        ));
    }

    Ok(Some(payouts))
}

/// Pledges tokens from `caller`'s custodial `available` escrow into a dormant Core pair's Bootstrapping Vault (`D-04`, `T-47`).
/// Auto-finalizes the pool and mints Global IS pro rata if the $100 + $100 threshold is met.
pub async fn pledge_bootstrap_pool(
    caller: Principal,
    pair: PoolPair,
    amount_a: Nat,
    amount_b: Nat,
    tx_key: ClientTxKey,
) -> Result<BootstrapStatusView, ProtocolError> {
    let amt_a: u128 = amount_a
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("amount_a overflow".into()))?;
    let amt_b: u128 = amount_b
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("amount_b overflow".into()))?;
    if amt_a == 0 && amt_b == 0 {
        return Err(ProtocolError::InvalidInput(
            "pledge amounts cannot both be zero".into(),
        ));
    }
    if let Some(_) = check_or_record_tx_key(caller, &tx_key)? {
        return get_bootstrap_status(pair);
    }
    let _guard = InFlightGuard::acquire(caller)?;

    let canonical = PoolPair::canonical(pair.asset_a, pair.asset_b)?;
    let (in_a, in_b) = if canonical.asset_a == pair.asset_a {
        (amt_a, amt_b)
    } else {
        (amt_b, amt_a)
    };

    let now_ns = ic_cdk::api::time();
    let (view, finalized_payouts, is_ledger) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        if st.config.phase < ProtocolPhase::Phase1Launch {
            return Err(ProtocolError::PhaseNotActive("phase not active".into()));
        }
        if st.pools.contains_key(&canonical) {
            return Err(ProtocolError::InvalidInput(
                "pool is already live; use mint_is_with_5050_netted_zap".into(),
            ));
        }

        let tti_amt = if canonical.asset_a == AssetKind::Tti {
            in_a
        } else if canonical.asset_b == AssetKind::Tti {
            in_b
        } else {
            0
        };
        if tti_amt > 0 && !is_protocol_account(&st, caller) {
            let avail_tti = escrow::available_u128(&st, caller, AssetKind::Tti)?;
            if avail_tti < tti_amt + TTI_TRANSFER_FEE_E8S {
                return Err(ProtocolError::InsufficientEscrowBalance {
                    required: (tti_amt + TTI_TRANSFER_FEE_E8S).into(),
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
        if let Err(e) = escrow::debit_available(&mut st, caller, canonical.asset_a, in_a)
            .and_then(|_| escrow::debit_available(&mut st, caller, canonical.asset_b, in_b))
        {
            st.escrow = saved_escrow;
            st.creator_accrued = saved_creator;
            st.fee_stats = saved_stats;
            return Err(e);
        }

        let vault = st
            .bootstrap_vaults
            .entry(canonical)
            .or_insert_with(BootstrapVault::default);
        if in_a > 0 {
            vault.total_a += in_a;
            *vault.pledges_a.entry(caller).or_insert(0) += in_a;
        }
        if in_b > 0 {
            vault.total_b += in_b;
            *vault.pledges_b.entry(caller).or_insert(0) += in_b;
        }

        emit_event(format!(
            "BootstrapPledgeUpdated({:?}/{:?}, caller={}, a={}, b={})",
            canonical.asset_a, canonical.asset_b, caller, in_a, in_b
        ));

        // Instantiation is explicit via `finalize_bootstrap_pool` (`T-47`).
        let payouts: Option<Vec<(Principal, u128)>> = None;
        let view = status_view(&st, canonical);
        Ok::<_, ProtocolError>((view, payouts, st.config.is_ledger))
    })?;

    if let Some(payouts) = finalized_payouts {
        for (idx, (owner, is_amt)) in payouts.into_iter().enumerate() {
            dispatch_minted_is(
                is_ledger,
                Account {
                    owner,
                    subaccount: None,
                },
                is_amt,
                b"BOOT",
                tx_key.client_nonce.wrapping_add(idx as u64),
            )
            .await?;
        }
    }

    store_tx_outcome(
        &tx_key,
        format!("pledge_bootstrap:{canonical:?}"),
        1,
        now_ns,
    );
    Ok(view)
}

/// Fee-free withdrawal of a contributor's pledge while the pair remains dormant (`T-47`).
pub fn withdraw_bootstrap_pledge(
    caller: Principal,
    pair: PoolPair,
    asset: AssetKind,
    amount: Nat,
) -> Result<BootstrapStatusView, ProtocolError> {
    let amt: u128 = amount
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("withdraw amount overflow".into()))?;
    if amt == 0 {
        return Err(ProtocolError::InvalidInput("amount must be > 0".into()));
    }
    let canonical = PoolPair::canonical(pair.asset_a, pair.asset_b)?;
    if !canonical.contains(asset) {
        return Err(ProtocolError::InvalidInput("asset not part of pair".into()));
    }
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        if st.pools.contains_key(&canonical) {
            return Err(ProtocolError::InvalidInput(
                "pair already instantiated; IS was already minted".into(),
            ));
        }
        let vault = st
            .bootstrap_vaults
            .get_mut(&canonical)
            .ok_or_else(|| ProtocolError::NotFound("no bootstrap vault for pair".into()))?;
        let pledged = if asset == canonical.asset_a {
            vault.pledges_a.get(&caller).copied().unwrap_or(0)
        } else {
            vault.pledges_b.get(&caller).copied().unwrap_or(0)
        };
        if pledged < amt {
            return Err(ProtocolError::InsufficientEscrowBalance {
                required: amt.into(),
                available: pledged.into(),
            });
        }
        if asset == canonical.asset_a {
            vault.total_a -= amt;
            let rem = pledged - amt;
            if rem == 0 {
                vault.pledges_a.remove(&caller);
            } else {
                vault.pledges_a.insert(caller, rem);
            }
        } else {
            vault.total_b -= amt;
            let rem = pledged - amt;
            if rem == 0 {
                vault.pledges_b.remove(&caller);
            } else {
                vault.pledges_b.insert(caller, rem);
            }
        }
        escrow::credit_available(&mut st, caller, asset, amt)?;
        emit_event(format!(
            "BootstrapPledgeUpdated({:?}/{:?}, caller={}, withdrawn={:?}:{})",
            canonical.asset_a, canonical.asset_b, caller, asset, amt
        ));
        Ok(status_view(&st, canonical))
    })
}

/// Permissionless finalization of a Bootstrapping Vault once both sides reach `$100+` (`D-04`, `T-47`).
pub async fn finalize_bootstrap_pool(
    caller: Principal,
    pair: PoolPair,
) -> Result<BootstrapStatusView, ProtocolError> {
    let _guard = InFlightGuard::acquire(caller)?;
    let canonical = PoolPair::canonical(pair.asset_a, pair.asset_b)?;
    // A pair can enter the active set between timer ticks; fetch its legs now so finalization
    // does not wait for the next refresh.
    let _ = xrc::ensure_xrc_fresh_for(&[canonical.asset_a, canonical.asset_b]).await;
    let now_ns = ic_cdk::api::time();
    let (payouts, view, is_ledger) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        if st.pools.contains_key(&canonical) {
            return Err(ProtocolError::InvalidInput(
                "pool already instantiated".into(),
            ));
        }
        if !xrc::xrc_fresh(&st, canonical.asset_a, now_ns)
            || !xrc::xrc_fresh(&st, canonical.asset_b, now_ns)
        {
            return Err(ProtocolError::OracleStaleOrUnavailable(
                "XRC cache stale (>120s)".into(),
            ));
        }
        let Some(payouts) = try_finalize_in_ram(&mut st, canonical, now_ns)? else {
            return Err(ProtocolError::BelowThreshold(
                "bootstrap vault has not reached balanced $100+$100 parity threshold".into(),
            ));
        };
        Ok::<_, ProtocolError>((payouts, status_view(&st, canonical), st.config.is_ledger))
    })?;

    for (idx, (owner, is_amt)) in payouts.into_iter().enumerate() {
        dispatch_minted_is(
            is_ledger,
            Account {
                owner,
                subaccount: None,
            },
            is_amt,
            b"FINB",
            now_ns.wrapping_add(idx as u64),
        )
        .await?;
    }

    Ok(view)
}
