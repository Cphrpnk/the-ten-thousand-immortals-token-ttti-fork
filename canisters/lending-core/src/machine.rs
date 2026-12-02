use candid::{CandidType, Nat, Principal};
use ic_cdk::call::Call;
use icrc_ledger_types::icrc1::account::Account;
use icrc_ledger_types::icrc1::transfer::{Memo, TransferArg};
use icrc_ledger_types::icrc2::transfer_from::TransferFromArgs;
use serde::{Deserialize, Serialize};
use tti_ic::{icrc1_transfer_outcome, icrc2_transfer_from_outcome, CallOutcome};
use tti_math::{mul_div_floor, token_to_usd_ceil, BPS_DENOMINATOR, E8S_PER_UNIT, FEE_INDEX_SCALE};
use tti_types::{
    lending_machine_subaccount, AssetKind, ClientTxKey, LendingRiskContext, ProtocolError,
};

use crate::interest;
use crate::loans::{fetch_risk_context, price_from_ctx};
use crate::state::{
    asset_decimals, asset_fee, asset_ledger, check_tx_key, emit_event, ensure_phase3_and_unpaused,
    is_ledger_id, nat_u128, store_tx_outcome, sync_machine_user_accrual, InFlightGuard,
    LendingState, LoanKind, LoanRecord, LoanStatus, MachineExitRequest, STATE,
};

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct SelfFinancedQuoteView {
    pub is_pledged: Nat,
    pub contained_tti_e8s: Nat,
    pub cap_a_usd_e8s: Nat,
    pub cap_ab_usd_e8s: Nat,
    pub a_usd_e8s: Nat,
    pub b_usd_e8s: Nat,
    pub neutral_usd_e8s: Nat,
    pub beyond_usd_e8s: Nat,
    pub reserve_excess_e_usd_e8s: Nat,
    pub external_machine_capacity_usd_e8s: Nat,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct MachineStatusView {
    pub total_is: Nat,
    pub total_shares: Nat,
    pub outstanding_tranche_b_usd_e8s: Nat,
    pub exit_queue_len: u64,
    pub user_shares: Nat,
    pub user_is_equivalent: Nat,
    pub user_accrued_interest: Vec<(AssetKind, Nat)>,
}

fn machine_user_is_equivalent(st: &LendingState, user: Principal) -> u128 {
    let shares = st
        .lending_machine
        .shares_by_user
        .get(&user)
        .copied()
        .unwrap_or(0);
    if shares == 0 || st.lending_machine.total_shares == 0 {
        return 0;
    }
    mul_div_floor(
        shares,
        st.lending_machine.total_is,
        st.lending_machine.total_shares,
    )
    .unwrap_or(0)
}

fn external_machine_capacity_usd(
    st: &LendingState,
    ctx: &LendingRiskContext,
    caller: Principal,
) -> u128 {
    let own_is = machine_user_is_equivalent(st, caller);
    let ext_is = st.lending_machine.total_is.saturating_sub(own_is);
    let v_is = nat_u128(&ctx.v_is_reserve_usd_e8s);
    let cap = mul_div_floor(ext_is, v_is, E8S_PER_UNIT).unwrap_or(0);
    cap.saturating_sub(st.lending_machine.outstanding_tranche_b_usd_e8s)
}

pub async fn join_lending_machine(
    caller: Principal,
    amount_is: Nat,
    tx_key: ClientTxKey,
) -> Result<Nat, ProtocolError> {
    let amt = nat_u128(&amount_is);
    if amt == 0 {
        return Err(ProtocolError::InvalidInput("amount_is must be > 0".into()));
    }
    if check_tx_key(caller, &tx_key)?.is_some() {
        return Err(ProtocolError::DuplicateTx {
            key: format!("mjoin:{}:{}", caller, tx_key.client_nonce),
        });
    }
    let _guard = InFlightGuard::acquire(caller)?;
    let _ = fetch_risk_context(AssetKind::CkBtc).await?;

    let is_ledger = STATE.with(|s| {
        let st = s.borrow();
        ensure_phase3_and_unpaused(&st)?;
        is_ledger_id(&st)
    })?;

    let self_id = ic_cdk::api::canister_self();
    let args = TransferFromArgs {
        spender_subaccount: None,
        from: Account {
            owner: caller,
            subaccount: None,
        },
        to: Account {
            owner: self_id,
            subaccount: Some(lending_machine_subaccount()),
        },
        amount: amt.into(),
        fee: None,
        memo: Some(Memo::from(
            format!("MJOIN:{}", tx_key.client_nonce).into_bytes(),
        )),
        created_at_time: Some(tx_key.client_created_at_ns),
    };
    match icrc2_transfer_from_outcome(is_ledger, args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {}
        CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
            return Err(ProtocolError::LedgerError(format!(
                "join_lending_machine transfer_from failed: {msg}"
            )));
        }
    }

    let minted_shares = STATE.with(|s| {
        let mut st = s.borrow_mut();
        sync_machine_user_accrual(&mut st, caller);

        let new_shares = if st.lending_machine.total_shares == 0 || st.lending_machine.total_is == 0
        {
            amt
        } else {
            mul_div_floor(
                amt,
                st.lending_machine.total_shares,
                st.lending_machine.total_is,
            )
            .unwrap_or(0)
        };
        st.lending_machine.total_is += amt;
        st.lending_machine.total_shares += new_shares;
        *st.lending_machine.shares_by_user.entry(caller).or_insert(0) += new_shares;

        let new_own = st
            .lending_machine
            .shares_by_user
            .get(&caller)
            .copied()
            .unwrap_or(0);
        let indices: Vec<(AssetKind, u128)> = st
            .lending_machine
            .index_by_asset_scaled
            .iter()
            .map(|(a, i)| (*a, *i))
            .collect();
        for (a, idx) in indices {
            let new_off = mul_div_floor(new_own, idx, FEE_INDEX_SCALE).unwrap_or(0);
            st.lending_machine
                .offset_by_user_asset
                .insert((caller, a), new_off);
        }
        new_shares
    });

    store_tx_outcome(&tx_key, format!("mjoin:{amt}"), amt, ic_cdk::api::time());
    emit_event(format!(
        "LendingMachineJoined(user={caller}, is={amt}, shares={minted_shares})"
    ));
    Ok(minted_shares.into())
}

pub fn request_machine_exit(caller: Principal, shares: Nat) -> Result<u64, ProtocolError> {
    let sh = nat_u128(&shares);
    if sh == 0 {
        return Err(ProtocolError::InvalidInput("shares must be > 0".into()));
    }
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_phase3_and_unpaused(&st)?;
        let own = st
            .lending_machine
            .shares_by_user
            .get(&caller)
            .copied()
            .unwrap_or(0);
        if own < sh {
            return Err(ProtocolError::InsufficientEscrowBalance {
                required: sh.into(),
                available: own.into(),
            });
        }
        let id = st.next_exit_id.max(1);
        st.next_exit_id = id + 1;
        st.lending_machine.exit_queue.push_back(MachineExitRequest {
            id,
            owner: caller,
            shares: sh,
            requested_at_ns: now_ns,
        });
        Ok(id)
    })
}

pub async fn process_machine_exit_queue(max_steps: u64) -> Result<u64, ProtocolError> {
    let ctx = fetch_risk_context(AssetKind::CkBtc).await?;
    let v_is = nat_u128(&ctx.v_is_reserve_usd_e8s);
    let limit = max_steps.clamp(1, 50) as usize;
    let mut processed = 0u64;

    for _ in 0..limit {
        let step = STATE.with(|s| {
            let mut st = s.borrow_mut();
            if ensure_phase3_and_unpaused(&st).is_err() {
                return None;
            }
            let req = st.lending_machine.exit_queue.front()?.clone();
            let own = st
                .lending_machine
                .shares_by_user
                .get(&req.owner)
                .copied()
                .unwrap_or(0);
            let burn_sh = req.shares.min(own);
            if burn_sh == 0 || st.lending_machine.total_shares == 0 {
                st.lending_machine.exit_queue.pop_front();
                return None;
            }
            let out_is = mul_div_floor(
                burn_sh,
                st.lending_machine.total_is,
                st.lending_machine.total_shares,
            )
            .unwrap_or(0);
            let rem_is = st.lending_machine.total_is.saturating_sub(out_is);
            let rem_cap_usd = mul_div_floor(rem_is, v_is, E8S_PER_UNIT).unwrap_or(0);
            if rem_cap_usd < st.lending_machine.outstanding_tranche_b_usd_e8s {
                return None;
            }
            let Ok(is_ledger) = is_ledger_id(&st) else {
                return None;
            };
            sync_machine_user_accrual(&mut st, req.owner);
            st.lending_machine.exit_queue.pop_front();
            st.lending_machine.total_is = rem_is;
            st.lending_machine.total_shares =
                st.lending_machine.total_shares.saturating_sub(burn_sh);
            st.lending_machine
                .shares_by_user
                .insert(req.owner, own - burn_sh);
            let new_own = own - burn_sh;
            let indices: Vec<(AssetKind, u128)> = st
                .lending_machine
                .index_by_asset_scaled
                .iter()
                .map(|(a, i)| (*a, *i))
                .collect();
            for (a, idx) in indices {
                let new_off = mul_div_floor(new_own, idx, FEE_INDEX_SCALE).unwrap_or(0);
                st.lending_machine
                    .offset_by_user_asset
                    .insert((req.owner, a), new_off);
            }
            Some((req.id, req.owner, out_is, is_ledger))
        });

        let Some((exit_id, owner, out_is, is_ledger)) = step else {
            break;
        };
        let args = TransferArg {
            from_subaccount: Some(lending_machine_subaccount()),
            to: Account {
                owner,
                subaccount: None,
            },
            fee: Some(0u64.into()),
            created_at_time: Some(ic_cdk::api::time()),
            memo: Some(Memo::from(format!("MEXIT:{exit_id}").into_bytes())),
            amount: out_is.into(),
        };
        if !matches!(
            icrc1_transfer_outcome(is_ledger, args).await,
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_)
        ) {
            STATE.with(|s| {
                *s.borrow_mut().claimable_is.entry(owner).or_insert(0) += out_is;
            });
        }
        processed += 1;
    }
    Ok(processed)
}

pub async fn claim_machine_interest(
    caller: Principal,
    asset: AssetKind,
) -> Result<Nat, ProtocolError> {
    let _guard = InFlightGuard::acquire(caller)?;
    let (amt, ledger, fee) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_phase3_and_unpaused(&st)?;
        sync_machine_user_accrual(&mut st, caller);
        let amt = st
            .lending_machine
            .accrued_by_user_asset
            .remove(&(caller, asset))
            .unwrap_or(0);
        if amt == 0 {
            return Err(ProtocolError::NotFound(
                "no machine interest accrued".into(),
            ));
        }
        let ledger = asset_ledger(&st, asset)?;
        let fee = asset_fee(&st, asset);
        if amt <= fee {
            st.lending_machine
                .accrued_by_user_asset
                .insert((caller, asset), amt);
            return Err(ProtocolError::BelowThreshold(
                "accrued interest below transfer fee".into(),
            ));
        }
        Ok::<_, ProtocolError>((amt, ledger, fee))
    })?;

    let send = amt - fee;
    let args = TransferArg {
        from_subaccount: None,
        to: Account {
            owner: caller,
            subaccount: None,
        },
        fee: Some(fee.into()),
        created_at_time: Some(ic_cdk::api::time()),
        memo: Some(Memo::from(b"MINTCLAIM".to_vec())),
        amount: send.into(),
    };
    match icrc1_transfer_outcome(ledger, args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => Ok(send.into()),
        CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
            STATE.with(|s| {
                *s.borrow_mut().claimable.entry((caller, asset)).or_insert(0) += amt;
            });
            Err(ProtocolError::LedgerError(format!(
                "claim_machine_interest failed: {msg}"
            )))
        }
    }
}

pub fn get_machine_status(owner_opt: Option<Principal>) -> MachineStatusView {
    STATE.with(|s| {
        let st = s.borrow();
        let owner = owner_opt.unwrap_or_else(Principal::anonymous);
        let shares = st
            .lending_machine
            .shares_by_user
            .get(&owner)
            .copied()
            .unwrap_or(0);
        let eq_is = machine_user_is_equivalent(&st, owner);
        let mut accrued = Vec::new();
        for asset in AssetKind::NON_TTI {
            let idx = st
                .lending_machine
                .index_by_asset_scaled
                .get(&asset)
                .copied()
                .unwrap_or(0);
            let off = st
                .lending_machine
                .offset_by_user_asset
                .get(&(owner, asset))
                .copied()
                .unwrap_or(0);
            let ent = mul_div_floor(shares, idx, FEE_INDEX_SCALE).unwrap_or(0);
            let stored = st
                .lending_machine
                .accrued_by_user_asset
                .get(&(owner, asset))
                .copied()
                .unwrap_or(0);
            let tot = stored.saturating_add(ent.saturating_sub(off));
            if tot > 0 {
                accrued.push((asset, Nat::from(tot)));
            }
        }
        MachineStatusView {
            total_is: st.lending_machine.total_is.into(),
            total_shares: st.lending_machine.total_shares.into(),
            outstanding_tranche_b_usd_e8s: st.lending_machine.outstanding_tranche_b_usd_e8s.into(),
            exit_queue_len: st.lending_machine.exit_queue.len() as u64,
            user_shares: shares.into(),
            user_is_equivalent: eq_is.into(),
            user_accrued_interest: accrued,
        }
    })
}

fn eval_self_financed_quote_in_ram(
    st: &LendingState,
    ctx: &LendingRiskContext,
    caller: Principal,
    is_pledged: u128,
    want_a_usd: u128,
    want_b_usd: u128,
) -> Result<SelfFinancedQuoteView, ProtocolError> {
    if is_pledged == 0 {
        return Err(ProtocolError::InvalidInput("is_pledged must be > 0".into()));
    }
    let s_is = nat_u128(&ctx.committed_total_is);
    let pool_tti = nat_u128(&ctx.pool_tti_safe_total_e8s);
    let x = if s_is > 0 {
        mul_div_floor(is_pledged, pool_tti, s_is)?
    } else {
        0
    };
    let r = nat_u128(&ctx.r_redeem_usd_e8s);
    let v_is = nat_u128(&ctx.v_is_reserve_usd_e8s);

    let r_x_usd = mul_div_floor(r, x, E8S_PER_UNIT)?;
    let cap_a = mul_div_floor(r_x_usd, st.config.origin_max_ltv_bps, BPS_DENOMINATOR)?;
    let total_is_usd = mul_div_floor(v_is, is_pledged, E8S_PER_UNIT)?;
    let cap_ab = mul_div_floor(total_is_usd, st.config.origin_max_ltv_bps, BPS_DENOMINATOR)?;

    let a_usd = want_a_usd.min(cap_a);
    let b_usd = want_b_usd.min(cap_ab.saturating_sub(a_usd));
    let neutral = r_x_usd.saturating_sub(a_usd);
    let beyond = b_usd.saturating_sub(neutral);

    let excess = if ctx.excess_is_deficit {
        0
    } else {
        nat_u128(&ctx.excess_e_usd_e8s)
    };
    if beyond > excess {
        return Err(ProtocolError::LiquidityLimit(format!(
            "Tranche B beyond neutral ({beyond}) exceeds Reserve excess E ({excess})"
        )));
    }
    let ext_cap = external_machine_capacity_usd(st, ctx, caller);
    if b_usd > ext_cap {
        return Err(ProtocolError::MachineCapacity(format!(
            "Tranche B ({b_usd}) exceeds external lending machine capacity ({ext_cap}); own shares excluded"
        )));
    }

    Ok(SelfFinancedQuoteView {
        is_pledged: is_pledged.into(),
        contained_tti_e8s: x.into(),
        cap_a_usd_e8s: cap_a.into(),
        cap_ab_usd_e8s: cap_ab.into(),
        a_usd_e8s: a_usd.into(),
        b_usd_e8s: b_usd.into(),
        neutral_usd_e8s: neutral.into(),
        beyond_usd_e8s: beyond.into(),
        reserve_excess_e_usd_e8s: excess.into(),
        external_machine_capacity_usd_e8s: ext_cap.into(),
    })
}

pub async fn get_self_financed_quote(
    caller: Principal,
    is_pledged: Nat,
    want_a_usd_e8s: Nat,
    want_b_usd_e8s: Nat,
) -> Result<SelfFinancedQuoteView, ProtocolError> {
    let ctx = fetch_risk_context(AssetKind::CkBtc).await?;
    STATE.with(|s| {
        let st = s.borrow();
        ensure_phase3_and_unpaused(&st)?;
        eval_self_financed_quote_in_ram(
            &st,
            &ctx,
            caller,
            nat_u128(&is_pledged),
            nat_u128(&want_a_usd_e8s),
            nat_u128(&want_b_usd_e8s),
        )
    })
}

/// Originates a Self-Financed loan (`§10.4`, `§16.8`, `I-37`, `I-38`, `T-63`–`T-66`).
#[allow(clippy::too_many_arguments)]
pub async fn originate_self_financed_loan(
    caller: Principal,
    is_pledged: Nat,
    want_a_amount: Nat,
    tranche_a_asset: AssetKind,
    want_b_amount: Nat,
    tranche_b_asset: AssetKind,
    duration_ns: u64,
    tx_key: ClientTxKey,
) -> Result<LoanRecord, ProtocolError> {
    let is_amt = nat_u128(&is_pledged);
    let a_amt = nat_u128(&want_a_amount);
    let b_amt = nat_u128(&want_b_amount);

    if a_amt > 0 && tranche_a_asset != AssetKind::CkBtc {
        return Err(ProtocolError::InvalidInput(
            "Tranche A is ckBTC only (I-37/T-63)".into(),
        ));
    }
    if tranche_b_asset == AssetKind::Tti {
        return Err(ProtocolError::InvalidInput(
            "Tranche B cannot be denominated in TTI".into(),
        ));
    }
    if (a_amt == 0 && b_amt == 0) || duration_ns == 0 {
        return Err(ProtocolError::InvalidInput(
            "loan amount and duration must be > 0".into(),
        ));
    }
    if check_tx_key(caller, &tx_key)?.is_some() {
        return Err(ProtocolError::DuplicateTx {
            key: format!("sfloan:{}:{}", caller, tx_key.client_nonce),
        });
    }
    let _guard = InFlightGuard::acquire(caller)?;

    let ctx = fetch_risk_context(tranche_b_asset).await?;
    let now_ns = ic_cdk::api::time();

    let (loan_id, x_tti, a_usd, b_usd, apr_bps, reserve_id) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_phase3_and_unpaused(&st)?;
        if !ctx.lending_enabled || !ctx.xrc_fresh {
            return Err(ProtocolError::OracleStaleOrUnavailable(
                "reserve lending disabled or XRC stale".into(),
            ));
        }

        let avail_is = st.is_escrow.get(&caller).copied().unwrap_or(0);
        if avail_is < is_amt {
            return Err(ProtocolError::InsufficientEscrowBalance {
                required: is_amt.into(),
                available: avail_is.into(),
            });
        }

        let p_btc = price_from_ctx(&ctx, AssetKind::CkBtc)?;
        let a_usd_req = token_to_usd_ceil(a_amt, 8, p_btc)?;
        let p_b = price_from_ctx(&ctx, tranche_b_asset)?;
        let b_dec = asset_decimals(&st, tranche_b_asset);
        let b_usd_req = token_to_usd_ceil(b_amt, b_dec, p_b)?;

        let q = eval_self_financed_quote_in_ram(&st, &ctx, caller, is_amt, a_usd_req, b_usd_req)?;
        let q_a_usd = nat_u128(&q.a_usd_e8s);
        let q_b_usd = nat_u128(&q.b_usd_e8s);
        if a_usd_req > q_a_usd || b_usd_req > q_b_usd {
            return Err(ProtocolError::BelowThreshold(format!(
                "requested (A={a_usd_req}, B={b_usd_req}) exceeds quote caps (capA={}, maxB={q_b_usd})",
                q.cap_a_usd_e8s
            )));
        }

        let headroom = nat_u128(&ctx.headroom_usd_e8s);
        let util_bps = interest::compute_utilization_bps(st.total_borrowed_usd_e8s, headroom);
        let apr_bps = if b_amt > 0 {
            interest::compute_scarcity_apr_bps(util_bps)
        } else {
            0
        };

        // Reserve IS & machine capacity BEFORE `await`
        st.is_escrow.insert(caller, avail_is - is_amt);
        st.lending_machine.outstanding_tranche_b_usd_e8s = st
            .lending_machine
            .outstanding_tranche_b_usd_e8s
            .saturating_add(b_usd_req);

        let loan_id = st.next_loan_id.max(1);
        st.next_loan_id = loan_id + 1;

        Ok::<_, ProtocolError>((
            loan_id,
            nat_u128(&q.contained_tti_e8s),
            a_usd_req,
            b_usd_req,
            apr_bps,
            st.config.reserve_core,
        ))
    })?;

    let total_usd = a_usd.saturating_add(b_usd);

    // Non-rehypothecation & machine risk budget (`I-21`)
    let lock_res = Call::bounded_wait(reserve_id, "lock_is_for_machine")
        .with_args(&(caller, Nat::from(is_amt), Nat::from(total_usd)))
        .await
        .map_err(|e| ProtocolError::LedgerError(format!("lock_is_for_machine call failed: {e}")))?
        .candid::<Result<(), ProtocolError>>()
        .map_err(|e| {
            ProtocolError::LedgerError(format!("lock_is_for_machine decode failed: {e}"))
        })?;

    if let Err(e) = lock_res {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            *st.is_escrow.entry(caller).or_insert(0) += is_amt;
            st.lending_machine.outstanding_tranche_b_usd_e8s = st
                .lending_machine
                .outstanding_tranche_b_usd_e8s
                .saturating_sub(b_usd);
        });
        return Err(e);
    }

    // Disburse Tranche A (`ckBTC`, `tti_locked = x_tti`)
    if a_amt > 0 {
        let disb_a = Call::bounded_wait(reserve_id, "disburse_loan_from_reserve")
            .with_args(&(
                loan_id,
                caller,
                AssetKind::CkBtc,
                Nat::from(a_amt),
                Nat::from(a_usd),
                Nat::from(x_tti),
                false,
            ))
            .await
            .ok()
            .and_then(|r| r.candid::<Result<Nat, ProtocolError>>().ok());

        if !matches!(disb_a, Some(Ok(_))) {
            let _ = Call::bounded_wait(reserve_id, "unlock_is_for_machine")
                .with_args(&(caller, Nat::from(is_amt), Nat::from(total_usd)))
                .await;
            STATE.with(|s| {
                let mut st = s.borrow_mut();
                *st.is_escrow.entry(caller).or_insert(0) += is_amt;
                st.lending_machine.outstanding_tranche_b_usd_e8s = st
                    .lending_machine
                    .outstanding_tranche_b_usd_e8s
                    .saturating_sub(b_usd);
            });
            return Err(ProtocolError::LiquidityLimit(
                "Tranche A ckBTC disbursement failed".into(),
            ));
        }
    }

    // Disburse Tranche B (`tranche_b_asset`, additive `tti_locked = if a_amt == 0 { x_tti } else { 0 }`)
    if b_amt > 0 {
        let tti_b = if a_amt == 0 { x_tti } else { 0 };
        let disb_b = Call::bounded_wait(reserve_id, "disburse_loan_from_reserve")
            .with_args(&(
                loan_id,
                caller,
                tranche_b_asset,
                Nat::from(b_amt),
                Nat::from(b_usd),
                Nat::from(tti_b),
                false,
            ))
            .await
            .ok()
            .and_then(|r| r.candid::<Result<Nat, ProtocolError>>().ok());

        if !matches!(disb_b, Some(Ok(_))) {
            if a_amt == 0 {
                let _ = Call::bounded_wait(reserve_id, "unlock_is_for_machine")
                    .with_args(&(caller, Nat::from(is_amt), Nat::from(total_usd)))
                    .await;
                STATE.with(|s| {
                    let mut st = s.borrow_mut();
                    *st.is_escrow.entry(caller).or_insert(0) += is_amt;
                    st.lending_machine.outstanding_tranche_b_usd_e8s = st
                        .lending_machine
                        .outstanding_tranche_b_usd_e8s
                        .saturating_sub(b_usd);
                });
                return Err(ProtocolError::LiquidityLimit(
                    "Tranche B disbursement failed".into(),
                ));
            }
            // If Tranche A already succeeded, drop Tranche B cleanly (`b_amt = 0`)
            STATE.with(|s| {
                let mut st = s.borrow_mut();
                st.lending_machine.outstanding_tranche_b_usd_e8s = st
                    .lending_machine
                    .outstanding_tranche_b_usd_e8s
                    .saturating_sub(b_usd);
            });
            return Err(ProtocolError::LiquidityLimit(
                "Tranche B disbursement failed after Tranche A".into(),
            ));
        }
    }

    let loan = LoanRecord {
        id: loan_id,
        borrower: caller,
        guarantor: None,
        uses_lending_machine: b_amt > 0,
        kind: LoanKind::SelfFinanced {
            tranche_a_usd_e8s: a_usd,
            tranche_b_usd_e8s: b_usd,
        },
        debt_asset: if b_amt > 0 {
            tranche_b_asset
        } else {
            AssetKind::CkBtc
        },
        principal_amount: a_amt.saturating_add(b_amt),
        principal_usd_e8s: total_usd,
        tranche_a_amount: a_amt,
        tranche_b_amount: b_amt,
        accrued_interest_amount: 0,
        apr_bps,
        last_accrual_ns: now_ns,
        maturity_ns: now_ns.saturating_add(duration_ns),
        created_at_ns: now_ns,
        collateral_non_is: Vec::new(),
        borrower_pledged_is: is_amt,
        guarantor_pledged_is: 0,
        tti_locked_e8s: x_tti,
        status: LoanStatus::Active,
        yellow_zone_flagged: false,
    };

    STATE.with(|s| {
        let mut st = s.borrow_mut();
        if a_amt > 0 {
            *st.total_borrowed_by_asset
                .entry(AssetKind::CkBtc)
                .or_insert(0) += a_amt;
        }
        if b_amt > 0 {
            *st.total_borrowed_by_asset
                .entry(tranche_b_asset)
                .or_insert(0) += b_amt;
        }
        st.total_borrowed_usd_e8s = st.total_borrowed_usd_e8s.saturating_add(total_usd);
        st.loans.insert(loan_id, loan.clone());
    });
    store_tx_outcome(&tx_key, format!("sfloan:{loan_id}"), total_usd, now_ns);
    emit_event(format!(
        "SelfFinancedLoanOriginated(id={loan_id}, borrower={caller}, a_usd={a_usd}, b_usd={b_usd}, x_tti={x_tti})"
    ));
    Ok(loan)
}
