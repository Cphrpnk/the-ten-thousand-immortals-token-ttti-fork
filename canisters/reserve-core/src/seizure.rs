use candid::{CandidType, Nat, Principal};
use icrc_ledger_types::icrc1::account::Account;
use icrc_ledger_types::icrc1::transfer::Memo;
use icrc_ledger_types::icrc2::transfer_from::TransferFromArgs;
use serde::{Deserialize, Serialize};
use tti_ic::{
    icrc1_transfer_outcome, icrc2_transfer_from_outcome, icrc3_get_blocks_full, CallOutcome,
};
use tti_math::{
    mul_div_ceil, mul_div_floor, BPS_DENOMINATOR, E8S_PER_UNIT, FEE_INDEX_SCALE,
    REVIVAL_GRACE_EPOCHS, REVIVAL_MAX_EPOCHS, REVIVAL_SLOPE_EPOCHS,
};
use tti_types::{
    borrower_default_vault_subaccount, lender_recovery_vault_subaccount,
    reserve_free_is_subaccount, AssetKind, ProtocolError, ProtocolPhase,
};

use crate::conversion;
use crate::state::{
    asset_ledger, emit_event, ensure_dex_or_governance, ensure_lending_or_governance,
    ensure_not_paused, DefaultRecord, DefaultRecordStatus, InFlightGuard, RecoveryReleaseItem,
    ReserveState, ReserveSubVault, STATE,
};
use crate::valuation;

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct SeizureVaultStatsView {
    pub reserve_free_is: Nat,
    pub borrower_default_vault_is: Nat,
    pub borrower_default_vault_shares: Nat,
    pub sigma_borrower_scaled: Nat,
    pub lender_recovery_vault_is: Nat,
    pub lender_recovery_vault_shares: Nat,
    pub sigma_lender_scaled: Nat,
    pub open_defaults_count: u64,
    pub fifo_len: u64,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct RevivalQuoteView {
    pub default_id: u64,
    pub sigma_scaled: Nat,
    pub shares_quoted: Nat,
    pub survived_is: Nat,
    pub survived_debt_usd_e8s: Nat,
    pub refund_guarantor_usd_e8s: Nat,
    pub debt_base_usd_e8s: Nat,
    pub penalty_usd_e8s: Nat,
    pub total_pay_usd_e8s: Nat,
    pub total_pay_debt_asset: Nat,
    pub debt_asset: AssetKind,
    pub billable_epochs: u64,
}

fn nat_u128(n: &Nat) -> u128 {
    n.0.clone().try_into().unwrap_or(0)
}

pub fn current_epoch(st: &ReserveState, now_ns: u64) -> u64 {
    if st.config.epoch_duration_ns == 0 {
        0
    } else {
        now_ns.saturating_sub(st.config.epoch_start_ns) / st.config.epoch_duration_ns
    }
}

pub fn vault_sigma_scaled(vault: &ReserveSubVault) -> u128 {
    if vault.total_shares == 0 {
        FEE_INDEX_SCALE
    } else {
        mul_div_floor(vault.total_is, FEE_INDEX_SCALE, vault.total_shares).unwrap_or(0)
    }
}

pub fn add_is_to_vault(vault: &mut ReserveSubVault, add_is: u128) -> Result<u128, ProtocolError> {
    if add_is == 0 {
        return Ok(0);
    }
    let new_shares = if vault.total_shares == 0 || vault.total_is == 0 {
        add_is
    } else {
        mul_div_floor(add_is, vault.total_shares, vault.total_is)?
    };
    vault.total_is = vault.total_is.saturating_add(add_is);
    vault.total_shares = vault.total_shares.saturating_add(new_shares);
    Ok(new_shares)
}

pub fn get_seizure_vault_stats() -> SeizureVaultStatsView {
    STATE.with(|s| {
        let st = s.borrow();
        let open_cnt = st
            .borrower_defaults
            .values()
            .filter(|r| {
                r.status == DefaultRecordStatus::Open
                    || r.status == DefaultRecordStatus::PaymentPending
            })
            .count() as u64;
        SeizureVaultStatsView {
            reserve_free_is: st.reserve_free_is.total_is.into(),
            borrower_default_vault_is: st.borrower_default_vault.total_is.into(),
            borrower_default_vault_shares: st.borrower_default_vault.total_shares.into(),
            sigma_borrower_scaled: vault_sigma_scaled(&st.borrower_default_vault).into(),
            lender_recovery_vault_is: st.lender_recovery_vault.total_is.into(),
            lender_recovery_vault_shares: st.lender_recovery_vault.total_shares.into(),
            sigma_lender_scaled: vault_sigma_scaled(&st.lender_recovery_vault).into(),
            open_defaults_count: open_cnt,
            fifo_len: st.defaults_fifo.len() as u64,
        }
    })
}

/// Records a loan seizure in `reserve-core` after `lending-core` moves IS to sub-vaults and forecloses collateral (`§16.6`).
#[allow(clippy::too_many_arguments)]
pub fn reserve_seize_on_default(
    caller: Principal,
    loan_id: u64,
    borrower: Principal,
    guarantor: Option<Principal>,
    debt_asset: AssetKind,
    retained_collateral: Vec<(AssetKind, Nat)>,
    debt_gap_usd_e8s: Nat,
    seize_borrower_is_for_fee: Nat,
    seize_is_for_deficit: Nat,
    seizure_epoch: u64,
) -> Result<u64, ProtocolError> {
    let gap_usd = nat_u128(&debt_gap_usd_e8s);
    let fee_is = nat_u128(&seize_borrower_is_for_fee);
    let deficit_is = nat_u128(&seize_is_for_deficit);

    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        ensure_lending_or_governance(&st, caller)?;
        if st.config.phase < ProtocolPhase::Phase3Credit && !st.config.lending_enabled {
            return Err(ProtocolError::PhaseNotActive(
                "seizure vaults require Phase 3 Credit".into(),
            ));
        }

        // Idempotent check by `loan_id`
        if let Some(existing) = st.borrower_defaults.values().find(|d| d.loan_id == loan_id) {
            return Ok(existing.id);
        }

        // Remove active loan lock from §10.4 accounting
        st.locked_loan_tti.remove(&loan_id);

        // Book retained foreclosed collateral (`§5.2c`, `T-37`, `T-58`)
        for (asset, amt_nat) in retained_collateral {
            let amt = nat_u128(&amt_nat);
            if amt == 0 {
                continue;
            }
            if asset == AssetKind::Tti {
                st.config.returned_tti_vault_e8s += amt;
                st.config.c_active_e8s = st.config.c_active_e8s.saturating_sub(amt);
            } else {
                *st.a_liquid.entry(asset).or_insert(0) += amt;
                conversion::enqueue_for_conversion(&mut st, asset);
            }
        }

        // Unpaid 3% default fee from borrower's own IS -> ReserveFreeIS (`D-10`, `T-62`)
        if fee_is > 0 {
            add_is_to_vault(&mut st.reserve_free_is, fee_is)?;
        }

        if gap_usd == 0 && deficit_is == 0 {
            return Ok(0);
        }

        let shares = if guarantor.is_none() {
            add_is_to_vault(&mut st.borrower_default_vault, deficit_is)?
        } else {
            add_is_to_vault(&mut st.lender_recovery_vault, deficit_is)?
        };

        let def_id = st.next_default_id.max(1);
        st.next_default_id = def_id + 1;
        let debt_gap_asset = valuation::usd_to_asset_ceil(&st, debt_asset, gap_usd).unwrap_or(0);
        let rec = DefaultRecord {
            id: def_id,
            loan_id,
            borrower,
            guarantor,
            debt_asset,
            base_deficit_e8s: debt_gap_asset,
            base_deficit_usd_e8s: gap_usd,
            initial_is: deficit_is,
            shares_remaining: shares,
            recovered_cash_e8s: 0,
            recovered_cash_usd_e8s: 0,
            seizure_epoch,
            status: DefaultRecordStatus::Open,
            locked_shares: 0,
            fee_seized_is: fee_is,
            pending_revival_memo: None,
            pending_revival_amount: 0,
            pending_revival_sigma: 0,
        };
        st.borrower_defaults.insert(def_id, rec);
        st.defaults_fifo.push_back(def_id);

        if let Some(g) = guarantor {
            let entry = st.guarantor_recovery.entry(g).or_default();
            entry.default_ids.push(def_id);
            entry.total_seized_shares = entry.total_seized_shares.saturating_add(shares);
        }

        emit_event(format!(
            "ISSeizedToProportionalVault(default_id={def_id}, loan_id={loan_id}, deficit_is={deficit_is}, fee_is={fee_is}, guarantor={guarantor:?})"
        ));
        Ok(def_id)
    })
}

/// Pure in-RAM FIFO expiry sweep (`§16.7`, `T-52`), returning `(moved_to_reserve_free_is, expired_count)`
/// so async callers can move `moved_to_reserve_free_is` on `is-ledger` from `BorrowerDefaultVault` -> `ReserveFreeIS`.
pub fn pop_expired_defaults_fifo_in_ram(
    st: &mut ReserveState,
    cur_ep: u64,
    max_steps: usize,
) -> (u128, usize) {
    let mut steps = 0usize;
    let mut total_moved_is = 0u128;

    while steps < max_steps {
        let Some(&id) = st.defaults_fifo.front() else {
            break;
        };
        let Some(rec) = st.borrower_defaults.get(&id).cloned() else {
            st.defaults_fifo.pop_front();
            continue;
        };
        if cur_ep.saturating_sub(rec.seizure_epoch) < REVIVAL_MAX_EPOCHS {
            break; // FIFO monotonic in `seizure_epoch`
        }
        if rec.locked_shares > 0 || rec.status == DefaultRecordStatus::PaymentPending {
            break;
        }
        st.defaults_fifo.pop_front();
        if rec.guarantor.is_none()
            && rec.shares_remaining > 0
            && st.borrower_default_vault.total_shares > 0
        {
            let rem_is = mul_div_floor(
                rec.shares_remaining,
                st.borrower_default_vault.total_is,
                st.borrower_default_vault.total_shares,
            )
            .unwrap_or(0)
            .min(st.borrower_default_vault.total_is);

            st.borrower_default_vault.total_is -= rem_is;
            st.borrower_default_vault.total_shares = st
                .borrower_default_vault
                .total_shares
                .saturating_sub(rec.shares_remaining);
            let _ = add_is_to_vault(&mut st.reserve_free_is, rem_is);
            total_moved_is = total_moved_is.saturating_add(rem_is);

            if let Some(r) = st.borrower_defaults.get_mut(&id) {
                r.shares_remaining = 0;
            }
            emit_event(format!(
                "DefaultExpiredToReserveFreeIS(id={id}, rem_is={rem_is})"
            ));
        }
        // Note: third-party guarantor record only closes the borrower's revival right;
        // guarantor IS stays in `LenderRecoveryVault` with no expiry (`§16.7`, `T-52`).
        if let Some(r) = st.borrower_defaults.get_mut(&id) {
            r.status = DefaultRecordStatus::Expired;
        }
        steps += 1;
    }

    (total_moved_is, steps)
}

pub async fn pop_expired_defaults_fifo_and_sync(cur_ep: u64, max_steps: usize) -> usize {
    let (moved_is, steps, is_ledger) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        let (moved, steps) = pop_expired_defaults_fifo_in_ram(&mut st, cur_ep, max_steps);
        (moved, steps, st.config.is_ledger)
    });
    if moved_is > 0 {
        let self_id = ic_cdk::api::canister_self();
        let args = icrc_ledger_types::icrc1::transfer::TransferArg {
            from_subaccount: Some(borrower_default_vault_subaccount()),
            to: Account {
                owner: self_id,
                subaccount: Some(reserve_free_is_subaccount()),
            },
            fee: Some(0u64.into()),
            created_at_time: Some(ic_cdk::api::time()),
            memo: Some(Memo::from(format!("EXPFIFO:{cur_ep}").into_bytes())),
            amount: moved_is.into(),
        };
        let _ = icrc1_transfer_outcome(is_ledger, args).await;
    }
    steps
}

/// Auto-Recovery settlement hook called idempotently by `dex-core` Pass 1 router (`§16.3`, `T-49`, `T-60`).
pub async fn record_guarantor_recovery(
    caller: Principal,
    closed_ep: u64,
    delivered: Vec<(AssetKind, Nat)>,
) -> Result<Vec<RecoveryReleaseItem>, ProtocolError> {
    if let Some(prev) = STATE.with(|s| {
        s.borrow()
            .processed_recovery_epochs
            .get(&closed_ep)
            .cloned()
    }) {
        return Ok(prev);
    }

    let _ = valuation::fetch_live_dex_snapshot().await;
    let now_ns = ic_cdk::api::time();

    let (plan_transfers, releases, is_ledger) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        ensure_dex_or_governance(&st, caller)?;
        if let Some(prev) = st.processed_recovery_epochs.get(&closed_ep).cloned() {
            return Ok::<_, ProtocolError>((Vec::new(), prev, st.config.is_ledger));
        }

        let m = valuation::compute_metrics(&st, now_ns);
        let r_redeem = m.r_redeem_usd_e8s;
        let v_is = m.v_is_reserve_usd_e8s.max(1);

        let mut total_recovered_usd = 0u128;
        for (asset, amt_nat) in delivered {
            let amt = nat_u128(&amt_nat);
            if amt == 0 {
                continue;
            }
            if asset == AssetKind::Tti {
                st.config.returned_tti_vault_e8s += amt;
                st.config.c_active_e8s = st.config.c_active_e8s.saturating_sub(amt);
                let usd = mul_div_floor(amt, r_redeem, E8S_PER_UNIT).unwrap_or(0);
                total_recovered_usd = total_recovered_usd.saturating_add(usd);
            } else {
                *st.a_liquid.entry(asset).or_insert(0) += amt;
                conversion::enqueue_for_conversion(&mut st, asset);
                let usd = valuation::usd_value_floor(&st, asset, amt).unwrap_or(0);
                total_recovered_usd = total_recovered_usd.saturating_add(usd);
            }
        }

        let sigma_lender = vault_sigma_scaled(&st.lender_recovery_vault);
        let mut total_guarantor_shares = 0u128;
        let mut guarantor_order: Vec<(Principal, u128)> = Vec::new();
        for (g, entry) in &st.guarantor_recovery {
            if entry.total_seized_shares > 0 {
                total_guarantor_shares =
                    total_guarantor_shares.saturating_add(entry.total_seized_shares);
                guarantor_order.push((*g, entry.total_seized_shares));
            }
        }

        let mut transfers: Vec<(Principal, u128)> = Vec::new();
        let mut releases: Vec<RecoveryReleaseItem> = Vec::new();

        if total_guarantor_shares > 0 && total_recovered_usd > 0 && sigma_lender > 0 {
            let total_buyback_is = mul_div_floor(total_recovered_usd, E8S_PER_UNIT, v_is)
                .unwrap_or(0)
                .min(st.lender_recovery_vault.total_is);

            let mut distributed_is = 0u128;
            for (idx, (g, g_shares)) in guarantor_order.iter().enumerate() {
                let g_surv_is =
                    mul_div_floor(*g_shares, sigma_lender, FEE_INDEX_SCALE).unwrap_or(0);
                let target_is = if idx + 1 == guarantor_order.len() {
                    total_buyback_is.saturating_sub(distributed_is)
                } else {
                    mul_div_floor(total_buyback_is, *g_shares, total_guarantor_shares).unwrap_or(0)
                }
                .min(g_surv_is);

                if target_is == 0 {
                    continue;
                }
                distributed_is += target_is;

                let release_shares = mul_div_floor(target_is, FEE_INDEX_SCALE, sigma_lender)
                    .unwrap_or(0)
                    .min(*g_shares);

                st.lender_recovery_vault.total_is =
                    st.lender_recovery_vault.total_is.saturating_sub(target_is);
                st.lender_recovery_vault.total_shares = st
                    .lender_recovery_vault
                    .total_shares
                    .saturating_sub(release_shares);

                let g_usd = mul_div_floor(target_is, v_is, E8S_PER_UNIT).unwrap_or(0);

                let mut remaining_share_to_reduce = release_shares;
                let mut remaining_usd_to_record = g_usd;
                if let Some(entry) = st.guarantor_recovery.get_mut(g) {
                    entry.total_seized_shares =
                        entry.total_seized_shares.saturating_sub(release_shares);
                    let def_ids = entry.default_ids.clone();
                    for did in def_ids {
                        if remaining_share_to_reduce == 0 && remaining_usd_to_record == 0 {
                            break;
                        }
                        let debt_asset = st
                            .borrower_defaults
                            .get(&did)
                            .map(|d| d.debt_asset)
                            .unwrap_or(AssetKind::CkBtc);
                        let add_asset =
                            valuation::usd_to_asset_floor(&st, debt_asset, remaining_usd_to_record)
                                .unwrap_or(0);
                        if let Some(rec) = st.borrower_defaults.get_mut(&did) {
                            let take = rec.shares_remaining.min(remaining_share_to_reduce);
                            rec.shares_remaining -= take;
                            remaining_share_to_reduce -= take;
                            rec.recovered_cash_usd_e8s += remaining_usd_to_record;
                            rec.recovered_cash_e8s += add_asset;
                            remaining_usd_to_record = 0;
                        }
                    }
                }

                let fully_recovered = st
                    .guarantor_recovery
                    .get(g)
                    .map(|e| e.total_seized_shares == 0)
                    .unwrap_or(true);

                transfers.push((*g, target_is));
                releases.push(RecoveryReleaseItem {
                    guarantor: *g,
                    released_is: target_is.into(),
                    fully_recovered,
                });
            }
        }

        st.processed_recovery_epochs
            .insert(closed_ep, releases.clone());
        emit_event(format!(
            "EpochAutoRecoveryExecuted(epoch={closed_ep}, releases={})",
            releases.len()
        ));
        Ok((transfers, releases, st.config.is_ledger))
    })?;

    for (g, amt) in plan_transfers {
        let args = icrc_ledger_types::icrc1::transfer::TransferArg {
            from_subaccount: Some(lender_recovery_vault_subaccount()),
            to: Account {
                owner: g,
                subaccount: None,
            },
            fee: Some(0u64.into()),
            created_at_time: Some(ic_cdk::api::time()),
            memo: Some(Memo::from(format!("AREC:{closed_ep}").into_bytes())),
            amount: amt.into(),
        };
        if !matches!(
            icrc1_transfer_outcome(is_ledger, args).await,
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_)
        ) {
            // Keep released IS tracked as claimable in lender vault if transfer fails
            emit_event(format!("AutoRecoveryTransferDeferred(g={g}, amt={amt})"));
        }
    }

    Ok(releases)
}

pub fn quote_revival_in_ram(
    st: &ReserveState,
    rec: &DefaultRecord,
    shares: u128,
    fraction_scaled: u128,
    cur_ep: u64,
    sigma_cap_scaled: u128,
) -> Result<(u128, u128, u128, u128, u128, u128, u64), ProtocolError> {
    let vault = if rec.guarantor.is_none() {
        &st.borrower_default_vault
    } else {
        &st.lender_recovery_vault
    };
    let sigma = vault_sigma_scaled(vault).min(sigma_cap_scaled);
    let survived_is = mul_div_floor(shares, sigma, FEE_INDEX_SCALE)?;
    let survived_debt_usd = if rec.initial_is > 0 {
        mul_div_ceil(rec.base_deficit_usd_e8s, survived_is, rec.initial_is)?
    } else {
        0
    };
    let refund_usd = if rec.guarantor.is_none() {
        0
    } else {
        mul_div_floor(rec.recovered_cash_usd_e8s, fraction_scaled, FEE_INDEX_SCALE)?
    };
    let debt_base_usd = survived_debt_usd.saturating_add(refund_usd);
    let elapsed = cur_ep.saturating_sub(rec.seizure_epoch);
    let billable = elapsed.saturating_sub(REVIVAL_GRACE_EPOCHS);
    let penalty_usd = mul_div_ceil(
        debt_base_usd,
        billable as u128,
        REVIVAL_SLOPE_EPOCHS as u128,
    )?;
    Ok((
        sigma,
        survived_is,
        survived_debt_usd,
        refund_usd,
        debt_base_usd,
        penalty_usd,
        billable,
    ))
}

pub fn get_borrower_revival_quote(
    default_id: u64,
    fraction_scaled: Nat,
) -> Result<RevivalQuoteView, ProtocolError> {
    let frac = nat_u128(&fraction_scaled);
    if frac == 0 || frac > FEE_INDEX_SCALE {
        return Err(ProtocolError::InvalidInput(
            "fraction must be in (0, 10^24]".into(),
        ));
    }
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| {
        let st = s.borrow();
        let rec = st
            .borrower_defaults
            .get(&default_id)
            .ok_or_else(|| ProtocolError::NotFound("default record not found".into()))?;
        if rec.status != DefaultRecordStatus::Open {
            return Err(ProtocolError::NotRevivable(
                "default record is not open".into(),
            ));
        }
        let cur_ep = current_epoch(&st, now_ns);
        if cur_ep.saturating_sub(rec.seizure_epoch) >= REVIVAL_MAX_EPOCHS {
            return Err(ProtocolError::WindowClosed(
                "3,296-epoch revival window has closed".into(),
            ));
        }
        let shares = mul_div_floor(rec.shares_remaining, frac, FEE_INDEX_SCALE)?;
        let (
            sigma,
            survived_is,
            survived_debt_usd,
            refund_usd,
            debt_base_usd,
            penalty_usd,
            billable,
        ) = quote_revival_in_ram(&st, rec, shares, frac, cur_ep, u128::MAX)?;
        let total_usd = debt_base_usd.saturating_add(penalty_usd);
        let total_debt_asset = valuation::usd_to_asset_ceil(&st, rec.debt_asset, total_usd)?;
        Ok(RevivalQuoteView {
            default_id,
            sigma_scaled: sigma.into(),
            shares_quoted: shares.into(),
            survived_is: survived_is.into(),
            survived_debt_usd_e8s: survived_debt_usd.into(),
            refund_guarantor_usd_e8s: refund_usd.into(),
            debt_base_usd_e8s: debt_base_usd.into(),
            penalty_usd_e8s: penalty_usd.into(),
            total_pay_usd_e8s: total_usd.into(),
            total_pay_debt_asset: total_debt_asset.into(),
            debt_asset: rec.debt_asset,
            billable_epochs: billable,
        })
    })
}

/// Lazy Borrower Revival (`§16.6`, `T-50`, `T-51`, `T-59`, `T-60`, `T-62`).
pub async fn revive_defaulted_position(
    caller: Principal,
    default_id: u64,
    fraction_scaled: Nat,
    max_pay: Nat,
) -> Result<RevivalQuoteView, ProtocolError> {
    let frac = nat_u128(&fraction_scaled);
    let max_p = nat_u128(&max_pay);
    if frac == 0 || frac > FEE_INDEX_SCALE {
        return Err(ProtocolError::InvalidInput(
            "fraction must be in (0, 10^24]".into(),
        ));
    }
    let _guard = InFlightGuard::acquire(caller)?;
    let now_ns = ic_cdk::api::time();

    enum PreCheck {
        Expired,
        Proceed {
            shares: u128,
            quote: RevivalQuoteView,
            ledger: Principal,
            cur_ep: u64,
            memo: Vec<u8>,
        },
    }

    let pre = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        let rec = st
            .borrower_defaults
            .get(&default_id)
            .cloned()
            .ok_or_else(|| ProtocolError::NotFound("default record not found".into()))?;
        if rec.status != DefaultRecordStatus::Open
            || rec.borrower != caller
            || rec.locked_shares > 0
        {
            return Err(ProtocolError::NotRevivable(
                "position cannot be revived (not owner, not open, or locked)".into(),
            ));
        }
        let cur_ep = current_epoch(&st, now_ns);
        if cur_ep.saturating_sub(rec.seizure_epoch) >= REVIVAL_MAX_EPOCHS {
            // Note: §16.6 / T-52: pop FIFO head and return Err normally (do NOT trap!)
            return Ok(PreCheck::Expired);
        }
        let shares = mul_div_floor(rec.shares_remaining, frac, FEE_INDEX_SCALE)?;
        let (
            sigma,
            survived_is,
            survived_debt_usd,
            refund_usd,
            debt_base_usd,
            penalty_usd,
            billable,
        ) = quote_revival_in_ram(&st, &rec, shares, frac, cur_ep, u128::MAX)?;
        let total_usd = debt_base_usd.saturating_add(penalty_usd);
        let total_asset = valuation::usd_to_asset_ceil(&st, rec.debt_asset, total_usd)?;
        if total_asset == 0 {
            return Err(ProtocolError::NotRevivable("nothing to revive".into()));
        }
        if total_asset > max_p {
            return Err(ProtocolError::SlippageExceeded(format!(
                "revival quote {total_asset} exceeds max_pay {max_p}"
            )));
        }
        let ledger = asset_ledger(&st, rec.debt_asset)?;
        let memo = format!("REV:{default_id}:{cur_ep}").into_bytes();

        // Debit / lock shares BEFORE `await` (`§16.6` line 1255)
        let r_mut = st.borrower_defaults.get_mut(&default_id).unwrap();
        r_mut.locked_shares = shares;
        r_mut.pending_revival_memo = Some(memo.clone());
        r_mut.pending_revival_amount = total_asset;
        r_mut.pending_revival_sigma = sigma;

        emit_event(format!(
            "RevivalLocked(default_id={default_id}, shares={shares}, total={total_asset})"
        ));

        Ok(PreCheck::Proceed {
            shares,
            quote: RevivalQuoteView {
                default_id,
                sigma_scaled: sigma.into(),
                shares_quoted: shares.into(),
                survived_is: survived_is.into(),
                survived_debt_usd_e8s: survived_debt_usd.into(),
                refund_guarantor_usd_e8s: refund_usd.into(),
                debt_base_usd_e8s: debt_base_usd.into(),
                penalty_usd_e8s: penalty_usd.into(),
                total_pay_usd_e8s: total_usd.into(),
                total_pay_debt_asset: total_asset.into(),
                debt_asset: rec.debt_asset,
                billable_epochs: billable,
            },
            ledger,
            cur_ep,
            memo,
        })
    })?;

    let (shares, quote, ledger, cur_ep, memo) = match pre {
        PreCheck::Expired => {
            let cur_ep = STATE.with(|s| current_epoch(&s.borrow(), now_ns));
            pop_expired_defaults_fifo_and_sync(cur_ep, 32).await;
            return Err(ProtocolError::WindowClosed(
                "3,296-epoch revival window expired; FIFO head popped".into(),
            ));
        }
        PreCheck::Proceed {
            shares,
            quote,
            ledger,
            cur_ep,
            memo,
        } => (shares, quote, ledger, cur_ep, memo),
    };

    let self_id = ic_cdk::api::canister_self();
    let total_quoted = nat_u128(&quote.total_pay_debt_asset);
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
        amount: total_quoted.into(),
        fee: None,
        memo: Some(Memo::from(memo.clone())),
        created_at_time: Some(now_ns),
    };

    match icrc2_transfer_from_outcome(ledger, pull_args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {}
        CallOutcome::Rejected(msg) => {
            STATE.with(|s| {
                if let Some(rec) = s.borrow_mut().borrower_defaults.get_mut(&default_id) {
                    rec.locked_shares = 0;
                    rec.pending_revival_memo = None;
                    rec.pending_revival_amount = 0;
                }
            });
            emit_event(format!("RevivalRolledBack(default_id={default_id})"));
            return Err(ProtocolError::LedgerError(format!(
                "revival payment rejected: {msg}"
            )));
        }
        CallOutcome::Unknown(msg) => {
            STATE.with(|s| {
                if let Some(rec) = s.borrow_mut().borrower_defaults.get_mut(&default_id) {
                    rec.status = DefaultRecordStatus::PaymentPending;
                }
            });
            return Err(ProtocolError::Pending(format!(
                "revival payment unknown; call resolve_revival({default_id}): {msg}"
            )));
        }
    }

    finalize_revival_settlement(
        default_id,
        shares,
        frac,
        total_quoted,
        nat_u128(&quote.sigma_scaled),
        cur_ep,
    )
    .await
}

async fn finalize_revival_settlement(
    default_id: u64,
    shares: u128,
    frac: u128,
    paid_amount: u128,
    sigma_cap: u128,
    cur_ep: u64,
) -> Result<RevivalQuoteView, ProtocolError> {
    let (quote2, is_ledger, release_to, release_sub, release_is) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        let rec = st
            .borrower_defaults
            .get(&default_id)
            .cloned()
            .ok_or_else(|| ProtocolError::NotFound("default record missing".into()))?;
        let (sigma2, survived_is2, survived_debt_usd2, refund_usd2, debt_base_usd2, penalty_usd2, billable) =
            quote_revival_in_ram(&st, &rec, shares, frac, cur_ep, sigma_cap)?;
        let total_usd2 = debt_base_usd2.saturating_add(penalty_usd2);
        let total_asset2 = valuation::usd_to_asset_ceil(&st, rec.debt_asset, total_usd2)?;

        let overpayment = paid_amount.saturating_sub(total_asset2);
        if overpayment > 0 {
            *st.claimable.entry((rec.borrower, rec.debt_asset)).or_insert(0) += overpayment;
        }

        let (release_to, release_sub) = if rec.guarantor.is_none() {
            st.borrower_default_vault.total_is =
                st.borrower_default_vault.total_is.saturating_sub(survived_is2);
            st.borrower_default_vault.total_shares =
                st.borrower_default_vault.total_shares.saturating_sub(shares);
            *st.a_liquid.entry(rec.debt_asset).or_insert(0) += total_asset2;
            conversion::enqueue_for_conversion(&mut st, rec.debt_asset);
            (rec.borrower, borrower_default_vault_subaccount())
        } else {
            let g = rec.guarantor.unwrap();
            st.lender_recovery_vault.total_is =
                st.lender_recovery_vault.total_is.saturating_sub(survived_is2);
            st.lender_recovery_vault.total_shares =
                st.lender_recovery_vault.total_shares.saturating_sub(shares);
            if let Some(ge) = st.guarantor_recovery.get_mut(&g) {
                ge.total_seized_shares = ge.total_seized_shares.saturating_sub(shares);
            }
            // Split: survivedDebt + 40% penalty -> Reserve; refund + 60% penalty -> Guarantor (`§16.6`, `T-60`)
            let to_reserve_pen_usd = penalty_usd2 * 40 / 100;
            let to_guar_pen_usd = penalty_usd2.saturating_sub(to_reserve_pen_usd);
            let to_reserve_amt = valuation::usd_to_asset_ceil(
                &st,
                rec.debt_asset,
                survived_debt_usd2.saturating_add(to_reserve_pen_usd),
            )?;
            let to_guar_amt = total_asset2.saturating_sub(to_reserve_amt);
            *st.a_liquid.entry(rec.debt_asset).or_insert(0) += to_reserve_amt;
            conversion::enqueue_for_conversion(&mut st, rec.debt_asset);
            if to_guar_amt > 0 {
                *st.claimable.entry((g, rec.debt_asset)).or_insert(0) += to_guar_amt;
            }
            let _ = to_guar_pen_usd;
            (g, lender_recovery_vault_subaccount())
        };

        let refund_asset =
            valuation::usd_to_asset_floor(&st, rec.debt_asset, refund_usd2).unwrap_or(0);
        if let Some(r) = st.borrower_defaults.get_mut(&default_id) {
            r.shares_remaining = r.shares_remaining.saturating_sub(shares);
            r.recovered_cash_usd_e8s = r.recovered_cash_usd_e8s.saturating_sub(refund_usd2);
            r.recovered_cash_e8s = r.recovered_cash_e8s.saturating_sub(refund_asset);
            r.locked_shares = 0;
            r.pending_revival_memo = None;
            r.pending_revival_amount = 0;
            if r.shares_remaining == 0 && r.recovered_cash_usd_e8s == 0 {
                r.status = DefaultRecordStatus::Revived;
            } else {
                r.status = DefaultRecordStatus::Open;
            }
        }

        let quote_view = RevivalQuoteView {
            default_id,
            sigma_scaled: sigma2.into(),
            shares_quoted: shares.into(),
            survived_is: survived_is2.into(),
            survived_debt_usd_e8s: survived_debt_usd2.into(),
            refund_guarantor_usd_e8s: refund_usd2.into(),
            debt_base_usd_e8s: debt_base_usd2.into(),
            penalty_usd_e8s: penalty_usd2.into(),
            total_pay_usd_e8s: total_usd2.into(),
            total_pay_debt_asset: total_asset2.into(),
            debt_asset: rec.debt_asset,
            billable_epochs: billable,
        };

        emit_event(format!(
            "BorrowerPositionRevivedLazy(id={default_id}, survived_is={survived_is2}, total_usd={total_usd2})"
        ));
        Ok::<_, ProtocolError>((
            quote_view,
            st.config.is_ledger,
            release_to,
            release_sub,
            survived_is2,
        ))
    })?;

    if release_is > 0 {
        let args = icrc_ledger_types::icrc1::transfer::TransferArg {
            from_subaccount: Some(release_sub),
            to: Account {
                owner: release_to,
                subaccount: None,
            },
            fee: Some(0u64.into()),
            created_at_time: Some(ic_cdk::api::time()),
            memo: Some(Memo::from(format!("REVREL:{default_id}").into_bytes())),
            amount: release_is.into(),
        };
        if !matches!(
            icrc1_transfer_outcome(is_ledger, args).await,
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_)
        ) {
            emit_event(format!(
                "RevivalReleaseTransferDeferred(id={default_id}, to={release_to}, is={release_is})"
            ));
        }
    }

    Ok(quote2)
}

/// Resolves a `PaymentPending` revival after checking `icrc3_get_blocks` for its memo (`§16.6`, `T-59`).
pub async fn resolve_revival(default_id: u64) -> Result<Option<RevivalQuoteView>, ProtocolError> {
    let (rec, ledger) = STATE.with(|s| {
        let st = s.borrow();
        let rec = st
            .borrower_defaults
            .get(&default_id)
            .cloned()
            .ok_or_else(|| ProtocolError::NotFound("default record not found".into()))?;
        if rec.status != DefaultRecordStatus::PaymentPending {
            return Err(ProtocolError::NotRevivable(
                "record is not PaymentPending".into(),
            ));
        }
        let ledger = asset_ledger(&st, rec.debt_asset)?;
        Ok::<_, ProtocolError>((rec, ledger))
    })?;

    let expected_memo = rec.pending_revival_memo.clone().unwrap_or_default();
    let (log_len, _) = icrc3_get_blocks_full(ledger, 0, 1).await?;
    let start = log_len.saturating_sub(200);
    let (_, blocks) = icrc3_get_blocks_full(ledger, start, 200).await?;

    let mut found = false;
    for b in blocks {
        if let icrc_ledger_types::icrc::generic_value::ICRC3Value::Map(m) = &b.block {
            if let Some(icrc_ledger_types::icrc::generic_value::ICRC3Value::Map(tx)) = m.get("tx") {
                if let Some(icrc_ledger_types::icrc::generic_value::ICRC3Value::Blob(bm)) =
                    tx.get("memo")
                {
                    if bm.as_slice() == expected_memo.as_slice() {
                        found = true;
                        break;
                    }
                }
            }
        }
    }

    let now_ns = ic_cdk::api::time();
    if found {
        let cur_ep = STATE.with(|s| current_epoch(&s.borrow(), now_ns));
        let frac = if rec.shares_remaining > 0 {
            mul_div_floor(rec.locked_shares, FEE_INDEX_SCALE, rec.shares_remaining)
                .unwrap_or(FEE_INDEX_SCALE)
        } else {
            FEE_INDEX_SCALE
        };
        let q = finalize_revival_settlement(
            default_id,
            rec.locked_shares,
            frac,
            rec.pending_revival_amount,
            rec.pending_revival_sigma,
            cur_ep,
        )
        .await?;
        Ok(Some(q))
    } else {
        STATE.with(|s| {
            if let Some(r) = s.borrow_mut().borrower_defaults.get_mut(&default_id) {
                r.locked_shares = 0;
                r.pending_revival_memo = None;
                r.pending_revival_amount = 0;
                r.status = DefaultRecordStatus::Open;
            }
        });
        emit_event(format!("RevivalRolledBack(default_id={default_id})"));
        Ok(None)
    }
}

pub fn list_borrower_defaults() -> Vec<DefaultRecord> {
    STATE.with(|s| s.borrow().borrower_defaults.values().cloned().collect())
}

#[allow(dead_code)]
const _BPS_CHECK: u128 = BPS_DENOMINATOR;
