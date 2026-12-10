use candid::{CandidType, Nat, Principal};
use ic_cdk::call::Call;
use icrc_ledger_types::icrc1::account::Account;
use icrc_ledger_types::icrc1::transfer::{Memo, TransferArg};
use icrc_ledger_types::icrc2::transfer_from::TransferFromArgs;
use serde::{Deserialize, Serialize};
use tti_ic::{icrc1_transfer_outcome, icrc2_transfer_from_outcome, CallOutcome};
use tti_math::{
    mul_div_ceil, mul_div_floor, token_to_usd_ceil, token_to_usd_floor, usd_to_token_ceil,
    BPS_DENOMINATOR, E8S_PER_UNIT,
};
use tti_types::{
    borrower_default_vault_subaccount, lender_recovery_vault_subaccount,
    lending_machine_subaccount, reserve_free_is_subaccount, returned_tti_vault_subaccount,
    AssetKind, ClientTxKey, LendingRiskContext, ProtocolError,
};

use crate::interest;
use crate::state::{
    apply_risk_ctx, asset_decimals, asset_fee, asset_ledger, borrower_collateral_subaccount,
    check_tx_key, emit_event, ensure_phase3_and_unpaused, guarantor_is_subaccount, is_ledger_id,
    nat_u128, store_tx_outcome, sync_machine_user_accrual, GuarantorExitRequest, InFlightGuard,
    LendingState, LoanKind, LoanRecord, LoanStatus, STATE,
};

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct LoanHealthView {
    pub loan_id: u64,
    pub total_debt_usd_e8s: Nat,
    pub collateral_usd_e8s: Nat,
    pub ltv_bps: Nat,
    pub status: LoanStatus,
    pub yellow_zone: bool,
    pub liquidatable: bool,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct GuarantorStatusView {
    pub guarantor: Principal,
    pub available_is: Nat,
    pub committed_is: Nat,
    pub claimable_payouts: Vec<(AssetKind, Nat)>,
}

pub async fn fetch_risk_context(asset: AssetKind) -> Result<LendingRiskContext, ProtocolError> {
    let reserve_id = STATE.with(|s| s.borrow().config.reserve_core);
    let res = Call::bounded_wait(reserve_id, "get_lending_risk_context")
        .with_args(&(asset,))
        .await
        .map_err(|e| ProtocolError::LedgerError(format!("get_lending_risk_context failed: {e}")))?;
    let ctx = res.candid::<LendingRiskContext>().map_err(|e| {
        ProtocolError::LedgerError(format!("get_lending_risk_context decode failed: {e}"))
    })?;
    STATE.with(|s| apply_risk_ctx(&mut s.borrow_mut(), &ctx));
    Ok(ctx)
}

pub fn price_from_ctx(ctx: &LendingRiskContext, asset: AssetKind) -> Result<u128, ProtocolError> {
    if asset == AssetKind::Tti {
        return Ok(nat_u128(&ctx.r_redeem_usd_e8s));
    }
    ctx.asset_prices_usd_e8s
        .iter()
        .find(|(a, _)| *a == asset)
        .map(|(_, p)| nat_u128(p))
        .ok_or_else(|| {
            ProtocolError::OracleStaleOrUnavailable(format!("missing XRC for {asset:?}"))
        })
}

pub fn collateral_value_haircut_usd(
    st: &LendingState,
    ctx: &LendingRiskContext,
    non_is: &[(AssetKind, u128)],
    is_amt: u128,
) -> Result<(u128, u128, u128), ProtocolError> {
    let mut non_is_haircut_usd = 0u128;
    let mut tti_in_collateral = 0u128;
    for (asset, amt) in non_is {
        if *amt == 0 {
            continue;
        }
        let price = price_from_ctx(ctx, *asset)?;
        let dec = asset_decimals(st, *asset);
        let raw_usd = token_to_usd_floor(*amt, dec, price)?;
        let hc_bps = asset.collateral_haircut_bps();
        let net_usd = mul_div_floor(raw_usd, BPS_DENOMINATOR - hc_bps, BPS_DENOMINATOR)?;
        non_is_haircut_usd = non_is_haircut_usd.saturating_add(net_usd);
        if *asset == AssetKind::Tti {
            tti_in_collateral = tti_in_collateral.saturating_add(*amt);
        }
    }

    let v_is = nat_u128(&ctx.v_is_reserve_usd_e8s);
    let is_usd = mul_div_floor(is_amt, v_is, E8S_PER_UNIT)?;
    let s_is = nat_u128(&ctx.committed_total_is);
    let pool_tti = nat_u128(&ctx.pool_tti_safe_total_e8s);
    let is_tti_locked = if s_is > 0 && is_amt > 0 {
        mul_div_floor(is_amt, pool_tti, s_is).unwrap_or(0)
    } else {
        0
    };
    Ok((
        non_is_haircut_usd.saturating_add(is_usd),
        tti_in_collateral.saturating_add(is_tti_locked),
        is_usd,
    ))
}

pub fn debt_usd_ceil(
    st: &LendingState,
    ctx: &LendingRiskContext,
    loan: &LoanRecord,
) -> Result<u128, ProtocolError> {
    match loan.kind {
        LoanKind::Standard => {
            let p = price_from_ctx(ctx, loan.debt_asset)?;
            let dec = asset_decimals(st, loan.debt_asset);
            token_to_usd_ceil(
                loan.principal_amount
                    .saturating_add(loan.accrued_interest_amount),
                dec,
                p,
            )
        }
        LoanKind::SelfFinanced { .. } => {
            let p_btc = price_from_ctx(ctx, AssetKind::CkBtc)?;
            let a_usd = token_to_usd_ceil(loan.tranche_a_amount, 8, p_btc)?;
            let p_b = price_from_ctx(ctx, loan.debt_asset)?;
            let b_dec = asset_decimals(st, loan.debt_asset);
            let b_usd = token_to_usd_ceil(
                loan.tranche_b_amount
                    .saturating_add(loan.accrued_interest_amount),
                b_dec,
                p_b,
            )?;
            Ok(a_usd.saturating_add(b_usd))
        }
    }
}

// ---------- Collateral & Guarantor Escrow ----------

pub async fn deposit_collateral(
    caller: Principal,
    asset: AssetKind,
    amount: Nat,
    tx_key: ClientTxKey,
) -> Result<Nat, ProtocolError> {
    let amt = nat_u128(&amount);
    if amt == 0 {
        return Err(ProtocolError::InvalidInput("amount must be > 0".into()));
    }
    if check_tx_key(caller, &tx_key)?.is_some() {
        return Err(ProtocolError::DuplicateTx {
            key: format!("coldep:{}:{}", caller, tx_key.client_nonce),
        });
    }
    let _guard = InFlightGuard::acquire(caller)?;
    let _ = fetch_risk_context(AssetKind::CkBtc).await;

    let ledger = STATE.with(|s| {
        let st = s.borrow();
        ensure_phase3_and_unpaused(&st)?;
        asset_ledger(&st, asset)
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
            subaccount: Some(borrower_collateral_subaccount(caller)),
        },
        amount: amt.into(),
        fee: None,
        memo: Some(Memo::from(
            format!("CDEP:{}", tx_key.client_nonce).into_bytes(),
        )),
        created_at_time: Some(tx_key.client_created_at_ns),
    };
    match icrc2_transfer_from_outcome(ledger, args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {}
        CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
            return Err(ProtocolError::LedgerError(format!(
                "collateral deposit failed: {msg}"
            )));
        }
    }

    let new_bal = STATE.with(|s| {
        let mut st = s.borrow_mut();
        let bal = st.collateral_escrow.entry((caller, asset)).or_insert(0);
        *bal += amt;
        *bal
    });
    store_tx_outcome(
        &tx_key,
        format!("coldep:{asset:?}:{amt}"),
        amt,
        ic_cdk::api::time(),
    );
    emit_event(format!(
        "CollateralDeposited(owner={caller}, asset={asset:?}, amt={amt})"
    ));
    Ok(new_bal.into())
}

pub async fn withdraw_collateral(
    caller: Principal,
    asset: AssetKind,
    amount: Nat,
) -> Result<Nat, ProtocolError> {
    let amt = nat_u128(&amount);
    if amt == 0 {
        return Err(ProtocolError::InvalidInput("amount must be > 0".into()));
    }
    let _guard = InFlightGuard::acquire(caller)?;

    let (ledger, fee) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_phase3_and_unpaused(&st)?;
        let cur = st
            .collateral_escrow
            .get(&(caller, asset))
            .copied()
            .unwrap_or(0);
        if cur < amt {
            return Err(ProtocolError::InsufficientEscrowBalance {
                required: amt.into(),
                available: cur.into(),
            });
        }
        let ledger = asset_ledger(&st, asset)?;
        let fee = asset_fee(&st, asset);
        if amt <= fee {
            return Err(ProtocolError::BelowThreshold(
                "withdraw amount must exceed ledger transfer fee".into(),
            ));
        }
        st.collateral_escrow.insert((caller, asset), cur - amt);
        Ok::<_, ProtocolError>((ledger, fee))
    })?;

    let send = amt - fee;
    let args = TransferArg {
        from_subaccount: Some(borrower_collateral_subaccount(caller)),
        to: Account {
            owner: caller,
            subaccount: None,
        },
        fee: Some(fee.into()),
        created_at_time: Some(ic_cdk::api::time()),
        memo: Some(Memo::from(b"CWDR".to_vec())),
        amount: send.into(),
    };
    match icrc1_transfer_outcome(ledger, args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => Ok(send.into()),
        CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
            STATE.with(|s| {
                *s.borrow_mut()
                    .collateral_escrow
                    .entry((caller, asset))
                    .or_insert(0) += amt;
            });
            Err(ProtocolError::LedgerError(format!(
                "collateral withdraw failed: {msg}"
            )))
        }
    }
}

pub async fn deposit_is(
    caller: Principal,
    amount: Nat,
    for_guarantor: bool,
    tx_key: ClientTxKey,
) -> Result<Nat, ProtocolError> {
    let amt = nat_u128(&amount);
    if amt == 0 {
        return Err(ProtocolError::InvalidInput("amount must be > 0".into()));
    }
    if check_tx_key(caller, &tx_key)?.is_some() {
        return Err(ProtocolError::DuplicateTx {
            key: format!("isdep:{}:{}", caller, tx_key.client_nonce),
        });
    }
    let _guard = InFlightGuard::acquire(caller)?;
    let _ = fetch_risk_context(AssetKind::CkBtc).await;

    let is_ledger = STATE.with(|s| {
        let st = s.borrow();
        ensure_phase3_and_unpaused(&st)?;
        is_ledger_id(&st)
    })?;

    let sub = if for_guarantor {
        guarantor_is_subaccount(caller)
    } else {
        borrower_collateral_subaccount(caller)
    };
    let self_id = ic_cdk::api::canister_self();
    let args = TransferFromArgs {
        spender_subaccount: None,
        from: Account {
            owner: caller,
            subaccount: None,
        },
        to: Account {
            owner: self_id,
            subaccount: Some(sub),
        },
        amount: amt.into(),
        fee: None,
        memo: Some(Memo::from(
            format!("ISDEP:{}", tx_key.client_nonce).into_bytes(),
        )),
        created_at_time: Some(tx_key.client_created_at_ns),
    };
    match icrc2_transfer_from_outcome(is_ledger, args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {}
        CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
            return Err(ProtocolError::LedgerError(format!(
                "IS deposit failed: {msg}"
            )));
        }
    }

    let bal = STATE.with(|s| {
        let mut st = s.borrow_mut();
        if for_guarantor {
            let b = st.guarantor_available_is.entry(caller).or_insert(0);
            *b += amt;
            *b
        } else {
            let b = st.is_escrow.entry(caller).or_insert(0);
            *b += amt;
            *b
        }
    });
    store_tx_outcome(
        &tx_key,
        format!("isdep:{for_guarantor}:{amt}"),
        amt,
        ic_cdk::api::time(),
    );
    Ok(bal.into())
}

pub async fn withdraw_is(caller: Principal, amount: Nat) -> Result<Nat, ProtocolError> {
    let amt = nat_u128(&amount);
    if amt == 0 {
        return Err(ProtocolError::InvalidInput("amount must be > 0".into()));
    }
    let _guard = InFlightGuard::acquire(caller)?;
    let is_ledger = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_phase3_and_unpaused(&st)?;
        let cur = st.is_escrow.get(&caller).copied().unwrap_or(0);
        if cur < amt {
            return Err(ProtocolError::InsufficientEscrowBalance {
                required: amt.into(),
                available: cur.into(),
            });
        }
        let ledger = is_ledger_id(&st)?;
        st.is_escrow.insert(caller, cur - amt);
        Ok::<_, ProtocolError>(ledger)
    })?;

    let args = TransferArg {
        from_subaccount: Some(borrower_collateral_subaccount(caller)),
        to: Account {
            owner: caller,
            subaccount: None,
        },
        fee: Some(0u64.into()),
        created_at_time: Some(ic_cdk::api::time()),
        memo: Some(Memo::from(b"ISWDR".to_vec())),
        amount: amt.into(),
    };
    match icrc1_transfer_outcome(is_ledger, args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => Ok(amt.into()),
        CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
            STATE.with(|s| {
                *s.borrow_mut().is_escrow.entry(caller).or_insert(0) += amt;
            });
            Err(ProtocolError::LedgerError(format!(
                "IS withdraw failed: {msg}"
            )))
        }
    }
}

pub fn request_guarantor_exit(caller: Principal, amount: Nat) -> Result<u64, ProtocolError> {
    let amt = nat_u128(&amount);
    if amt == 0 {
        return Err(ProtocolError::InvalidInput("amount must be > 0".into()));
    }
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_phase3_and_unpaused(&st)?;
        let avail = st.guarantor_available_is.get(&caller).copied().unwrap_or(0);
        let comm = st.guarantor_committed_is.get(&caller).copied().unwrap_or(0);
        if avail + comm < amt {
            return Err(ProtocolError::InsufficientEscrowBalance {
                required: amt.into(),
                available: (avail + comm).into(),
            });
        }
        let id = st.next_exit_id.max(1);
        st.next_exit_id = id + 1;
        st.guarantor_exit_queue.push_back(GuarantorExitRequest {
            id,
            guarantor: caller,
            amount_is: amt,
            requested_at_ns: now_ns,
        });
        Ok(id)
    })
}

pub async fn process_guarantor_exit_queue(max_steps: u64) -> Result<u64, ProtocolError> {
    let limit = max_steps.clamp(1, 50) as usize;
    let mut processed = 0u64;
    for _ in 0..limit {
        let step = STATE.with(|s| {
            let mut st = s.borrow_mut();
            if ensure_phase3_and_unpaused(&st).is_err() {
                return None;
            }
            let req = st.guarantor_exit_queue.front()?.clone();
            let avail = st
                .guarantor_available_is
                .get(&req.guarantor)
                .copied()
                .unwrap_or(0);
            if avail < req.amount_is {
                return None;
            }
            let Ok(is_ledger) = is_ledger_id(&st) else {
                return None;
            };
            st.guarantor_exit_queue.pop_front();
            st.guarantor_available_is
                .insert(req.guarantor, avail - req.amount_is);
            Some((req, is_ledger))
        });
        let Some((req, is_ledger)) = step else {
            break;
        };
        let args = TransferArg {
            from_subaccount: Some(guarantor_is_subaccount(req.guarantor)),
            to: Account {
                owner: req.guarantor,
                subaccount: None,
            },
            fee: Some(0u64.into()),
            created_at_time: Some(ic_cdk::api::time()),
            memo: Some(Memo::from(format!("GEXIT:{}", req.id).into_bytes())),
            amount: req.amount_is.into(),
        };
        if !matches!(
            icrc1_transfer_outcome(is_ledger, args).await,
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_)
        ) {
            STATE.with(|s| {
                *s.borrow_mut()
                    .claimable_is
                    .entry(req.guarantor)
                    .or_insert(0) += req.amount_is;
            });
        }
        processed += 1;
    }
    Ok(processed)
}

pub async fn claim_lending_payout(
    caller: Principal,
    asset: AssetKind,
) -> Result<Nat, ProtocolError> {
    let _guard = InFlightGuard::acquire(caller)?;
    let (amt, ledger, fee) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_phase3_and_unpaused(&st)?;
        let amt = st.claimable.remove(&(caller, asset)).unwrap_or(0);
        if amt == 0 {
            return Err(ProtocolError::NotFound("no claimable balance".into()));
        }
        let ledger = asset_ledger(&st, asset)?;
        let fee = asset_fee(&st, asset);
        if amt <= fee {
            st.claimable.insert((caller, asset), amt);
            return Err(ProtocolError::BelowThreshold(
                "claimable below transfer fee".into(),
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
        memo: Some(Memo::from(b"LCLAIM".to_vec())),
        amount: send.into(),
    };
    match icrc1_transfer_outcome(ledger, args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => Ok(send.into()),
        CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
            STATE.with(|s| {
                *s.borrow_mut().claimable.entry((caller, asset)).or_insert(0) += amt;
            });
            Err(ProtocolError::LedgerError(format!(
                "claim_lending_payout failed: {msg}"
            )))
        }
    }
}

pub async fn claim_is_payout(caller: Principal) -> Result<Nat, ProtocolError> {
    let _guard = InFlightGuard::acquire(caller)?;
    let (amt, is_ledger) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_phase3_and_unpaused(&st)?;
        let amt = st.claimable_is.remove(&caller).unwrap_or(0);
        if amt == 0 {
            return Err(ProtocolError::NotFound("no claimable IS balance".into()));
        }
        let ledger = is_ledger_id(&st)?;
        Ok::<_, ProtocolError>((amt, ledger))
    })?;

    let args = TransferArg {
        from_subaccount: None,
        to: Account {
            owner: caller,
            subaccount: None,
        },
        fee: Some(0u64.into()),
        created_at_time: Some(ic_cdk::api::time()),
        memo: Some(Memo::from(b"ISCLAIM".to_vec())),
        amount: amt.into(),
    };
    match icrc1_transfer_outcome(is_ledger, args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => Ok(amt.into()),
        CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
            STATE.with(|s| {
                *s.borrow_mut().claimable_is.entry(caller).or_insert(0) += amt;
            });
            Err(ProtocolError::LedgerError(format!(
                "claim_is_payout failed: {msg}"
            )))
        }
    }
}

pub fn get_claimable(owner: Principal, asset: AssetKind) -> Nat {
    STATE.with(|s| {
        s.borrow()
            .claimable
            .get(&(owner, asset))
            .copied()
            .unwrap_or(0)
            .into()
    })
}

pub fn get_claimable_is(owner: Principal) -> Nat {
    STATE.with(|s| {
        s.borrow()
            .claimable_is
            .get(&owner)
            .copied()
            .unwrap_or(0)
            .into()
    })
}

// ---------- Standard Loan Lifecycle (§10.1, I-16–I-18, I-21, I-24) ----------

#[allow(clippy::too_many_arguments)]
pub async fn originate_loan(
    caller: Principal,
    debt_asset: AssetKind,
    amount: Nat,
    collateral_assets: Vec<(AssetKind, Nat)>,
    borrower_is_pledge: Nat,
    guarantor: Option<Principal>,
    duration_ns: u64,
    tx_key: ClientTxKey,
) -> Result<LoanRecord, ProtocolError> {
    if debt_asset == AssetKind::Tti {
        return Err(ProtocolError::InvalidInput(
            "loans cannot be denominated in TTI".into(),
        ));
    }
    let amt = nat_u128(&amount);
    let b_is = nat_u128(&borrower_is_pledge);
    if amt == 0 || duration_ns == 0 {
        return Err(ProtocolError::InvalidInput(
            "loan amount and duration must be > 0".into(),
        ));
    }
    if check_tx_key(caller, &tx_key)?.is_some() {
        return Err(ProtocolError::DuplicateTx {
            key: format!("loan:{}:{}", caller, tx_key.client_nonce),
        });
    }
    let _guard = InFlightGuard::acquire(caller)?;

    let ctx = fetch_risk_context(debt_asset).await?;
    let now_ns = ic_cdk::api::time();

    let (
        loan_id,
        prin_usd,
        tti_locked,
        g_is_req,
        apr_bps,
        reserve_id,
        is_owner_for_lock,
        total_is_for_lock,
        non_is_vec,
    ) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_phase3_and_unpaused(&st)?;
        if !ctx.lending_enabled || !ctx.xrc_fresh {
            return Err(ProtocolError::OracleStaleOrUnavailable(
                "reserve lending disabled or XRC stale".into(),
            ));
        }

        let headroom_usd = nat_u128(&ctx.headroom_usd_e8s);
        if headroom_usd == 0 {
            return Err(ProtocolError::LiquidityLimit(
                "NewLoanHeadroom = 0 (I-24 hard stop)".into(),
            ));
        }

        let p_debt = price_from_ctx(&ctx, debt_asset)?;
        let d_dec = asset_decimals(&st, debt_asset);
        let prin_usd = token_to_usd_ceil(amt, d_dec, p_debt)?;
        if prin_usd > headroom_usd {
            return Err(ProtocolError::LiquidityLimit(format!(
                "loan USD {prin_usd} exceeds NewLoanHeadroom {headroom_usd}"
            )));
        }

        let mut col_vec: Vec<(AssetKind, u128)> = Vec::new();
        for (a, n) in &collateral_assets {
            let v = nat_u128(n);
            if v == 0 {
                continue;
            }
            let avail = st
                .collateral_escrow
                .get(&(caller, *a))
                .copied()
                .unwrap_or(0);
            if avail < v {
                return Err(ProtocolError::InsufficientEscrowBalance {
                    required: v.into(),
                    available: avail.into(),
                });
            }
            col_vec.push((*a, v));
        }

        if b_is > 0 {
            let avail_is = st.is_escrow.get(&caller).copied().unwrap_or(0);
            if avail_is < b_is {
                return Err(ProtocolError::InsufficientEscrowBalance {
                    required: b_is.into(),
                    available: avail_is.into(),
                });
            }
        }

        let (v_borrower_usd, tti_locked, is_usd) =
            collateral_value_haircut_usd(&st, &ctx, &col_vec, b_is)?;
        // The 80% LTV band is measured on non-IS collateral; the 1:1 IS guarantee is a separate
        // second-loss constraint (`D-07`), not extra LTV headroom (`T-36`).
        let v_non_is_usd = v_borrower_usd.saturating_sub(is_usd);
        let max_ltv_usd =
            mul_div_floor(v_non_is_usd, st.config.origin_max_ltv_bps, BPS_DENOMINATOR)?;
        if prin_usd > max_ltv_usd {
            return Err(ProtocolError::BelowThreshold(format!(
                "LTV > 80%: loan USD {prin_usd} > 80% collateral {max_ltv_usd}"
            )));
        }

        // Mandatory 1:1 IS guarantee (`D-07`, `I-17`):
        // If guarantor is Some(g), g pledges 1:1 IS; otherwise borrower's own IS must cover >= D_approved (`self-guaranteed`).
        let v_is = nat_u128(&ctx.v_is_reserve_usd_e8s).max(1);
        let need_is = mul_div_ceil(prin_usd, E8S_PER_UNIT, v_is)?;
        let g_is_req = if let Some(g) = guarantor {
            if g == caller {
                return Err(ProtocolError::InvalidInput(
                    "third-party guarantor cannot be borrower".into(),
                ));
            }
            let g_avail = st.guarantor_available_is.get(&g).copied().unwrap_or(0);
            if g_avail < need_is {
                return Err(ProtocolError::InsufficientEscrowBalance {
                    required: need_is.into(),
                    available: g_avail.into(),
                });
            }
            need_is
        } else {
            if b_is < need_is {
                return Err(ProtocolError::BelowThreshold(format!(
                    "self-guaranteed loan requires >= {need_is} IS (1:1 D-07); only {b_is} pledged"
                )));
            }
            0
        };

        let util_bps = interest::compute_utilization_bps(st.total_borrowed_usd_e8s, headroom_usd);
        let apr_bps = interest::compute_scarcity_apr_bps(util_bps);

        // Reserve collateral & guarantor IS BEFORE `await` (`§14.1`)
        for (a, v) in &col_vec {
            let e = st.collateral_escrow.entry((caller, *a)).or_insert(0);
            *e = e.saturating_sub(*v);
        }
        if b_is > 0 {
            let e = st.is_escrow.entry(caller).or_insert(0);
            *e = e.saturating_sub(b_is);
        }
        if let Some(g) = guarantor {
            let ga = st.guarantor_available_is.entry(g).or_insert(0);
            *ga = ga.saturating_sub(g_is_req);
            *st.guarantor_committed_is.entry(g).or_insert(0) += g_is_req;
        }

        let loan_id = st.next_loan_id.max(1);
        st.next_loan_id = loan_id + 1;

        let is_owner = guarantor.unwrap_or(caller);
        let total_is_lock = if guarantor.is_some() { g_is_req } else { b_is };

        Ok::<_, ProtocolError>((
            loan_id,
            prin_usd,
            tti_locked,
            g_is_req,
            apr_bps,
            st.config.reserve_core,
            is_owner,
            total_is_lock,
            col_vec,
        ))
    })?;

    // Check cross-machine non-rehypothecation & 65% R_eff lending risk budget (`I-21`, `D-16`, `T-41`)
    if total_is_for_lock > 0 {
        let lock_res = Call::bounded_wait(reserve_id, "lock_is_for_machine")
            .with_args(&(
                is_owner_for_lock,
                Nat::from(total_is_for_lock),
                Nat::from(prin_usd),
            ))
            .await
            .map_err(|e| {
                ProtocolError::LedgerError(format!("lock_is_for_machine call failed: {e}"))
            })?
            .candid::<Result<(), ProtocolError>>()
            .map_err(|e| {
                ProtocolError::LedgerError(format!("lock_is_for_machine decode failed: {e}"))
            })?;
        if let Err(e) = lock_res {
            rollback_loan_reservations(caller, guarantor, &non_is_vec, b_is, g_is_req);
            return Err(e);
        }
    }

    // Disburse settled Reserve cash (`A_free`) from `reserve-core` (`I-22`)
    let disb_res = Call::bounded_wait(reserve_id, "disburse_loan_from_reserve")
        .with_args(&(
            loan_id,
            caller,
            debt_asset,
            Nat::from(amt),
            Nat::from(prin_usd),
            Nat::from(tti_locked),
            true,
        ))
        .await;

    let disb_ok = match disb_res {
        Ok(r) => match r.candid::<Result<Nat, ProtocolError>>() {
            Ok(Ok(_)) => Ok(()),
            Ok(Err(e)) => Err(e),
            Err(e) => Err(ProtocolError::LedgerError(format!("disburse decode: {e}"))),
        },
        Err(e) => Err(ProtocolError::LedgerError(format!("disburse call: {e}"))),
    };

    if let Err(e) = disb_ok {
        if total_is_for_lock > 0 {
            let _ = Call::bounded_wait(reserve_id, "unlock_is_for_machine")
                .with_args(&(
                    is_owner_for_lock,
                    Nat::from(total_is_for_lock),
                    Nat::from(prin_usd),
                ))
                .await;
        }
        rollback_loan_reservations(caller, guarantor, &non_is_vec, b_is, g_is_req);
        return Err(e);
    }

    let loan = LoanRecord {
        id: loan_id,
        borrower: caller,
        guarantor,
        uses_lending_machine: false,
        kind: LoanKind::Standard,
        debt_asset,
        principal_amount: amt,
        principal_usd_e8s: prin_usd,
        tranche_a_amount: 0,
        tranche_b_amount: 0,
        accrued_interest_amount: 0,
        apr_bps,
        last_accrual_ns: now_ns,
        maturity_ns: now_ns.saturating_add(duration_ns),
        created_at_ns: now_ns,
        collateral_non_is: non_is_vec,
        borrower_pledged_is: b_is,
        guarantor_pledged_is: g_is_req,
        tti_locked_e8s: tti_locked,
        status: LoanStatus::Active,
        yellow_zone_flagged: false,
    };

    STATE.with(|s| {
        let mut st = s.borrow_mut();
        *st.total_borrowed_by_asset.entry(debt_asset).or_insert(0) += amt;
        st.total_borrowed_usd_e8s = st.total_borrowed_usd_e8s.saturating_add(prin_usd);
        st.loans.insert(loan_id, loan.clone());
    });
    store_tx_outcome(&tx_key, format!("loan_orig:{loan_id}"), amt, now_ns);
    emit_event(format!(
        "LoanOriginated(id={loan_id}, borrower={caller}, asset={debt_asset:?}, amt={amt}, apr_bps={apr_bps})"
    ));
    Ok(loan)
}

fn rollback_loan_reservations(
    borrower: Principal,
    guarantor: Option<Principal>,
    non_is: &[(AssetKind, u128)],
    b_is: u128,
    g_is: u128,
) {
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        for (a, v) in non_is {
            *st.collateral_escrow.entry((borrower, *a)).or_insert(0) += *v;
        }
        if b_is > 0 {
            *st.is_escrow.entry(borrower).or_insert(0) += b_is;
        }
        if let Some(g) = guarantor {
            let gc = st.guarantor_committed_is.entry(g).or_insert(0);
            *gc = gc.saturating_sub(g_is);
            *st.guarantor_available_is.entry(g).or_insert(0) += g_is;
        }
    });
}

/// Repays a loan (interest first, then principal) in `repay_asset`.
/// For Self-Financed loans with both Tranche A (`ckBTC`) and Tranche B (`debt_asset`),
/// paying in `debt_asset` clears Tranche B interest+principal first (then Tranche A if `ckBTC`);
/// paying in `CkBtc` when `debt_asset != CkBtc` clears Tranche A directly.
pub async fn repay_loan(
    caller: Principal,
    loan_id: u64,
    repay_asset: AssetKind,
    amount: Nat,
    tx_key: ClientTxKey,
) -> Result<LoanRecord, ProtocolError> {
    let pay_amt = nat_u128(&amount);
    if pay_amt == 0 {
        return Err(ProtocolError::InvalidInput(
            "repay amount must be > 0".into(),
        ));
    }
    if check_tx_key(caller, &tx_key)?.is_some() {
        return Err(ProtocolError::DuplicateTx {
            key: format!("repay:{}:{}", caller, tx_key.client_nonce),
        });
    }
    let _guard = InFlightGuard::acquire(caller)?;
    let _ = fetch_risk_context(repay_asset).await?;
    let now_ns = ic_cdk::api::time();

    let (ledger, reserve_id, reserve_fee) = STATE.with(|s| {
        let st = s.borrow();
        ensure_phase3_and_unpaused(&st)?;
        let loan = st
            .loans
            .get(&loan_id)
            .ok_or_else(|| ProtocolError::NotFound("loan not found".into()))?;
        if matches!(
            loan.status,
            LoanStatus::Repaid | LoanStatus::Defaulted { .. }
        ) {
            return Err(ProtocolError::InvalidInput("loan is already closed".into()));
        }
        match loan.kind {
            LoanKind::Standard => {
                if repay_asset != loan.debt_asset {
                    return Err(ProtocolError::InvalidInput(format!(
                        "repay asset must match loan debt asset {:?}",
                        loan.debt_asset
                    )));
                }
            }
            LoanKind::SelfFinanced { .. } => {
                if repay_asset != loan.debt_asset && repay_asset != AssetKind::CkBtc {
                    return Err(ProtocolError::InvalidInput(
                        "self-financed loan accepts Tranche B asset or ckBTC (Tranche A)".into(),
                    ));
                }
            }
        }
        let l = asset_ledger(&st, repay_asset)?;
        let f = asset_fee(&st, repay_asset);
        Ok::<_, ProtocolError>((l, st.config.reserve_core, f))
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
        amount: pay_amt.into(),
        fee: None,
        memo: Some(Memo::from(format!("REPAY:{loan_id}").into_bytes())),
        created_at_time: Some(tx_key.client_created_at_ns),
    };
    match icrc2_transfer_from_outcome(ledger, pull_args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {}
        CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
            return Err(ProtocolError::LedgerError(format!(
                "repayment pull rejected: {msg}"
            )));
        }
    }

    let (
        updated_loan,
        to_reserve_amt,
        new_prin_usd,
        new_tti_locked,
        fully_repaid,
        unlock_owner,
        unlock_is,
        unlock_usd,
        tranche_b_paid_usd,
        auto_recover,
    ) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        let ctx = st.last_risk_ctx.clone().unwrap();
        let mut loan = st.loans.get(&loan_id).unwrap().clone();
        interest::accrue_loan_interest_in_ram(&mut loan, now_ns);
        let old_prin_usd = loan.principal_usd_e8s;

        let mut to_res = 0u128;
        let mut rem = pay_amt;
        let mut b_paid_usd = 0u128;
        let mut repaid_by_asset: Vec<(AssetKind, u128)> = Vec::new();
        let mut auto_rec: Option<(Principal, Principal, AssetKind, u128)> = None;

        match loan.kind {
            LoanKind::Standard => {
                let paid_int = rem.min(loan.accrued_interest_amount);
                loan.accrued_interest_amount -= paid_int;
                rem -= paid_int;

                let paid_prin = rem.min(loan.principal_amount);
                loan.principal_amount -= paid_prin;
                rem -= paid_prin;
                if paid_prin > 0 {
                    repaid_by_asset.push((loan.debt_asset, paid_prin));
                }

                if let Some(g) = loan.guarantor {
                    // D-08: 60% guarantor / 40% Reserve on loan interest
                    let to_g = paid_int * 60 / 100;
                    let to_r_int = paid_int.saturating_sub(to_g);
                    if to_g > 0 {
                        if st.impaired_guarantors.contains(&g) {
                            auto_rec = Some((g, st.config.dex_core, loan.debt_asset, to_g));
                        } else {
                            *st.claimable.entry((g, loan.debt_asset)).or_insert(0) += to_g;
                        }
                    }
                    to_res = paid_prin.saturating_add(to_r_int);
                } else {
                    to_res = paid_prin.saturating_add(paid_int);
                }
            }
            LoanKind::SelfFinanced { .. } => {
                if repay_asset == loan.debt_asset {
                    let paid_int = rem.min(loan.accrued_interest_amount);
                    loan.accrued_interest_amount -= paid_int;
                    rem -= paid_int;
                    if paid_int > 0 {
                        interest::route_tranche_b_interest_in_ram(&mut st, &loan, paid_int);
                    }
                    let paid_b = rem.min(loan.tranche_b_amount);
                    loan.tranche_b_amount -= paid_b;
                    loan.principal_amount = loan.principal_amount.saturating_sub(paid_b);
                    rem -= paid_b;
                    to_res = to_res.saturating_add(paid_b);
                    if paid_b > 0 {
                        repaid_by_asset.push((loan.debt_asset, paid_b));
                        let p_b = price_from_ctx(&ctx, loan.debt_asset).unwrap_or(0);
                        let dec = asset_decimals(&st, loan.debt_asset);
                        b_paid_usd = token_to_usd_floor(paid_b, dec, p_b).unwrap_or(0);
                    }
                }
                if repay_asset == AssetKind::CkBtc && rem > 0 {
                    let paid_a = rem.min(loan.tranche_a_amount);
                    loan.tranche_a_amount -= paid_a;
                    loan.principal_amount = loan.principal_amount.saturating_sub(paid_a);
                    rem -= paid_a;
                    to_res = to_res.saturating_add(paid_a);
                    if paid_a > 0 {
                        repaid_by_asset.push((AssetKind::CkBtc, paid_a));
                    }
                }
            }
        }

        if rem > 0 {
            *st.claimable.entry((caller, repay_asset)).or_insert(0) += rem;
        }

        let fully_repaid = loan.principal_amount == 0 && loan.accrued_interest_amount == 0;
        let new_prin_usd = if fully_repaid {
            0
        } else {
            debt_usd_ceil(&st, &ctx, &loan).unwrap_or(0)
        };
        loan.principal_usd_e8s = new_prin_usd;

        let prin_delta_usd = old_prin_usd.saturating_sub(new_prin_usd);
        for (a, amt) in repaid_by_asset {
            let cur_borrowed = st.total_borrowed_by_asset.entry(a).or_insert(0);
            *cur_borrowed = cur_borrowed.saturating_sub(amt);
        }
        st.total_borrowed_usd_e8s = st.total_borrowed_usd_e8s.saturating_sub(prin_delta_usd);

        if b_paid_usd > 0 {
            st.lending_machine.outstanding_tranche_b_usd_e8s = st
                .lending_machine
                .outstanding_tranche_b_usd_e8s
                .saturating_sub(b_paid_usd);
        }

        let (unlock_owner, unlock_is) = if fully_repaid {
            loan.status = LoanStatus::Repaid;
            for (a, v) in &loan.collateral_non_is {
                *st.collateral_escrow.entry((loan.borrower, *a)).or_insert(0) += *v;
            }
            if loan.borrower_pledged_is > 0 {
                *st.is_escrow.entry(loan.borrower).or_insert(0) += loan.borrower_pledged_is;
            }
            if let Some(g) = loan.guarantor {
                let gc = st.guarantor_committed_is.entry(g).or_insert(0);
                *gc = gc.saturating_sub(loan.guarantor_pledged_is);
                *st.guarantor_available_is.entry(g).or_insert(0) += loan.guarantor_pledged_is;
                (g, loan.guarantor_pledged_is)
            } else {
                (loan.borrower, loan.borrower_pledged_is)
            }
        } else {
            (loan.borrower, 0)
        };

        let new_tti_locked = if fully_repaid { 0 } else { loan.tti_locked_e8s };
        st.loans.insert(loan_id, loan.clone());

        (
            loan,
            to_res,
            new_prin_usd,
            new_tti_locked,
            fully_repaid,
            unlock_owner,
            unlock_is,
            old_prin_usd,
            b_paid_usd,
            auto_rec,
        )
    });

    let _ = tranche_b_paid_usd;

    // Transfer Reserve share (`principal + Reserve interest share`) to `reserve-core`
    let mut credited_net = 0u128;
    if to_reserve_amt > reserve_fee {
        let send = to_reserve_amt - reserve_fee;
        let t_args = TransferArg {
            from_subaccount: None,
            to: Account {
                owner: reserve_id,
                subaccount: None,
            },
            fee: Some(reserve_fee.into()),
            created_at_time: Some(ic_cdk::api::time()),
            memo: Some(Memo::from(format!("RREP:{loan_id}").into_bytes())),
            amount: send.into(),
        };
        if matches!(
            icrc1_transfer_outcome(ledger, t_args).await,
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_)
        ) {
            credited_net = send;
        }
    }

    let _ = Call::bounded_wait(reserve_id, "credit_loan_repayment_to_reserve")
        .with_args(&(
            loan_id,
            repay_asset,
            Nat::from(credited_net),
            Nat::from(new_tti_locked),
            Nat::from(new_prin_usd),
            !fully_repaid,
        ))
        .await;

    if let Some((g, dex_id, g_asset, g_amt)) = auto_recover {
        let mut routed = false;
        if g_amt > reserve_fee {
            let send = g_amt - reserve_fee;
            let d_args = TransferArg {
                from_subaccount: None,
                to: Account {
                    owner: dex_id,
                    subaccount: None,
                },
                fee: Some(reserve_fee.into()),
                created_at_time: Some(ic_cdk::api::time()),
                memo: Some(Memo::from(format!("GREC:{loan_id}").into_bytes())),
                amount: send.into(),
            };
            if matches!(
                icrc1_transfer_outcome(ledger, d_args).await,
                CallOutcome::Ok(_) | CallOutcome::Duplicate(_)
            ) {
                if let Ok(r) = Call::bounded_wait(dex_id, "credit_recovery_interest")
                    .with_args(&(g, g_asset, Nat::from(send)))
                    .await
                {
                    if matches!(r.candid::<Result<(), ProtocolError>>(), Ok(Ok(()))) {
                        routed = true;
                    }
                }
            }
        }
        if !routed {
            STATE.with(|s| {
                *s.borrow_mut().claimable.entry((g, g_asset)).or_insert(0) += g_amt;
            });
        }
    }

    if fully_repaid && unlock_is > 0 {
        let _ = Call::bounded_wait(reserve_id, "unlock_is_for_machine")
            .with_args(&(unlock_owner, Nat::from(unlock_is), Nat::from(unlock_usd)))
            .await;
    }

    store_tx_outcome(
        &tx_key,
        format!("repay:{loan_id}:{pay_amt}"),
        pay_amt,
        now_ns,
    );
    emit_event(format!(
        "LoanRepaid(id={loan_id}, paid={pay_amt}, fully_repaid={fully_repaid})"
    ));
    Ok(updated_loan)
}

pub async fn check_loan_health(loan_id: u64) -> Result<LoanHealthView, ProtocolError> {
    let ctx = fetch_risk_context(AssetKind::CkBtc).await?;
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_phase3_and_unpaused(&st)?;
        let mut loan = st
            .loans
            .get(&loan_id)
            .ok_or_else(|| ProtocolError::NotFound("loan not found".into()))?
            .clone();
        if matches!(
            loan.status,
            LoanStatus::Repaid | LoanStatus::Defaulted { .. }
        ) {
            return Ok(LoanHealthView {
                loan_id,
                total_debt_usd_e8s: 0u64.into(),
                collateral_usd_e8s: 0u64.into(),
                ltv_bps: 0u64.into(),
                status: loan.status,
                yellow_zone: false,
                liquidatable: false,
            });
        }
        interest::accrue_loan_interest_in_ram(&mut loan, now_ns);
        let debt_usd = debt_usd_ceil(&st, &ctx, &loan)?;
        let (col_usd, _, is_usd) = collateral_value_haircut_usd(
            &st,
            &ctx,
            &loan.collateral_non_is,
            loan.borrower_pledged_is,
        )?;
        // LTV bands for Standard loans are measured on non-IS collateral; IS pledge is second-loss (`D-07`).
        // Self-Financed loans have no non-IS collateral and are collateralized by the pledged IS at V_IS_reserve (`§10.4`).
        let col_basis_usd = match loan.kind {
            LoanKind::Standard => col_usd.saturating_sub(is_usd),
            LoanKind::SelfFinanced { .. } => is_usd,
        };
        let ltv_bps = if col_basis_usd == 0 {
            BPS_DENOMINATOR
        } else {
            mul_div_ceil(debt_usd, BPS_DENOMINATOR, col_basis_usd).unwrap_or(BPS_DENOMINATOR)
        };
        let yellow =
            ltv_bps >= st.config.yellow_zone_ltv_bps && ltv_bps < st.config.seizure_ltv_bps;
        let liquidatable = ltv_bps >= st.config.seizure_ltv_bps || now_ns >= loan.maturity_ns;
        if yellow && !loan.yellow_zone_flagged {
            loan.yellow_zone_flagged = true;
            loan.status = LoanStatus::YellowZoneMarginCall;
            emit_event(format!(
                "YellowZoneMarginCall(loan_id={loan_id}, ltv_bps={ltv_bps})"
            ));
        } else if !yellow && !liquidatable && loan.status == LoanStatus::YellowZoneMarginCall {
            loan.yellow_zone_flagged = false;
            loan.status = LoanStatus::Active;
            emit_event(format!(
                "YellowZoneCured(loan_id={loan_id}, ltv_bps={ltv_bps})"
            ));
        }
        st.loans.insert(loan_id, loan.clone());
        Ok(LoanHealthView {
            loan_id,
            total_debt_usd_e8s: debt_usd.into(),
            collateral_usd_e8s: col_usd.into(),
            ltv_bps: ltv_bps.into(),
            status: loan.status,
            yellow_zone: yellow,
            liquidatable,
        })
    })
}

/// Oracle foreclosure & O(1) proportional IS seizure (`§10.1`, `§10.2`, `D-10`, `T-37`, `T-38`).
pub async fn liquidate_or_seize_loan(loan_id: u64) -> Result<u64, ProtocolError> {
    let debt_asset = STATE.with(|s| {
        let st = s.borrow();
        ensure_phase3_and_unpaused(&st)?;
        st.loans
            .get(&loan_id)
            .map(|l| l.debt_asset)
            .ok_or_else(|| ProtocolError::NotFound("loan not found".into()))
    })?;
    let ctx = fetch_risk_context(debt_asset).await?;
    let now_ns = ic_cdk::api::time();

    let (
        loan,
        reserve_id,
        is_ledger,
        retained_to_reserve,
        surplus_to_borrower,
        debt_gap_usd,
        borrower_fee_is,
        borrower_deficit_is,
        guarantor_deficit_is,
        machine_deficit_is,
        cur_ep,
        total_is_unlock_owner,
        total_is_unlock,
    ) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_phase3_and_unpaused(&st)?;
        let mut loan = st
            .loans
            .get(&loan_id)
            .ok_or_else(|| ProtocolError::NotFound("loan not found".into()))?
            .clone();
        if matches!(
            loan.status,
            LoanStatus::Repaid | LoanStatus::Defaulted { .. }
        ) {
            return Err(ProtocolError::InvalidInput(
                "loan already closed or defaulted".into(),
            ));
        }
        interest::accrue_loan_interest_in_ram(&mut loan, now_ns);
        let debt_usd = debt_usd_ceil(&st, &ctx, &loan)?;
        let (col_usd, _, is_usd) = collateral_value_haircut_usd(
            &st,
            &ctx,
            &loan.collateral_non_is,
            loan.borrower_pledged_is,
        )?;
        // Seizure LTV ignores the IS pledge on Standard loans (second-loss, `D-07`/`T-37`),
        // and uses pledged IS for SelfFinanced loans (`§10.4`).
        let col_basis_usd = match loan.kind {
            LoanKind::Standard => col_usd.saturating_sub(is_usd),
            LoanKind::SelfFinanced { .. } => is_usd,
        };
        let ltv_bps = if col_basis_usd == 0 {
            BPS_DENOMINATOR
        } else {
            mul_div_ceil(debt_usd, BPS_DENOMINATOR, col_basis_usd).unwrap_or(BPS_DENOMINATOR)
        };
        if ltv_bps < st.config.seizure_ltv_bps && now_ns < loan.maturity_ns {
            return Err(ProtocolError::BelowThreshold(format!(
                "LTV {ltv_bps} bps < seizure threshold {} bps and before maturity",
                st.config.seizure_ltv_bps
            )));
        }

        // 3% non-refundable default fee on debt (`D-10`, `I-30`)
        let default_fee_usd = mul_div_ceil(debt_usd, st.config.default_fee_bps, BPS_DENOMINATOR)?;

        // Step 1: Foreclose segregated non-IS collateral at oracle XRC (no market sale, `I-18`, `T-37`):
        // Covers debt first, then 3% fee; any surplus returns to borrower!
        let mut rem_debt_usd = debt_usd;
        let mut rem_fee_usd = default_fee_usd;
        let mut retained: Vec<(AssetKind, u128)> = Vec::new();
        let mut surplus: Vec<(AssetKind, u128)> = Vec::new();

        for (asset, amt) in &loan.collateral_non_is {
            if *amt == 0 {
                continue;
            }
            let p = price_from_ctx(&ctx, *asset)?;
            let dec = asset_decimals(&st, *asset);
            let leg_usd = token_to_usd_floor(*amt, dec, p)?;
            let need_usd = rem_debt_usd.saturating_add(rem_fee_usd);
            if leg_usd <= need_usd {
                retained.push((*asset, *amt));
                let cov_debt = leg_usd.min(rem_debt_usd);
                rem_debt_usd -= cov_debt;
                let left_u = leg_usd - cov_debt;
                rem_fee_usd = rem_fee_usd.saturating_sub(left_u);
            } else {
                let take_amt = usd_to_token_ceil(need_usd, dec, p)?.min(*amt);
                retained.push((*asset, take_amt));
                let left_amt = amt.saturating_sub(take_amt);
                if left_amt > 0 {
                    surplus.push((*asset, left_amt));
                }
                rem_debt_usd = 0;
                rem_fee_usd = 0;
            }
        }

        // Step 2: Seize IS at `V_IS_recoverable` (`§10.1` line 724)
        let v_is_rec = nat_u128(&ctx.v_is_recoverable_usd_e8s).max(1);
        let mut borrower_is_left = loan.borrower_pledged_is;

        let b_def_is = if rem_debt_usd > 0 && borrower_is_left > 0 {
            let want = mul_div_ceil(rem_debt_usd, E8S_PER_UNIT, v_is_rec)?;
            let take = want.min(borrower_is_left);
            borrower_is_left -= take;
            let cov_u = mul_div_floor(take, v_is_rec, E8S_PER_UNIT).unwrap_or(0);
            rem_debt_usd = rem_debt_usd.saturating_sub(cov_u);
            take
        } else {
            0
        };

        // Unpaid 3% default fee from borrower's own IS ONLY (`I-30`, never guarantor!) -> ReserveFreeIS
        let fee_is = if rem_fee_usd > 0 && borrower_is_left > 0 {
            let want = mul_div_ceil(rem_fee_usd, E8S_PER_UNIT, v_is_rec)?;
            let take = want.min(borrower_is_left);
            borrower_is_left -= take;
            take
        } else {
            0
        };

        // Return any excess borrower IS
        if borrower_is_left > 0 {
            *st.is_escrow.entry(loan.borrower).or_insert(0) += borrower_is_left;
        }

        // Step 3: Remaining deficit covered by guarantor or Lending Machine (`§10.1`, `§10.4`)
        let (g_def_is, m_def_is) = if rem_debt_usd > 0 {
            let want = mul_div_ceil(rem_debt_usd, E8S_PER_UNIT, v_is_rec)?;
            if let Some(g) = loan.guarantor {
                let take = want.min(loan.guarantor_pledged_is);
                let gc = st.guarantor_committed_is.entry(g).or_insert(0);
                *gc = gc.saturating_sub(loan.guarantor_pledged_is);
                let release_g = loan.guarantor_pledged_is.saturating_sub(take);
                if release_g > 0 {
                    *st.guarantor_available_is.entry(g).or_insert(0) += release_g;
                }
                (take, 0)
            } else if loan.uses_lending_machine {
                let take = want.min(st.lending_machine.total_is);
                st.lending_machine.total_is = st.lending_machine.total_is.saturating_sub(take);
                (0, take)
            } else {
                (0, 0)
            }
        } else {
            if let Some(g) = loan.guarantor {
                let gc = st.guarantor_committed_is.entry(g).or_insert(0);
                *gc = gc.saturating_sub(loan.guarantor_pledged_is);
                *st.guarantor_available_is.entry(g).or_insert(0) += loan.guarantor_pledged_is;
            }
            (0, 0)
        };

        if let LoanKind::SelfFinanced {
            tranche_b_usd_e8s, ..
        } = loan.kind
        {
            let _ = tranche_b_usd_e8s;
            let p_b = price_from_ctx(&ctx, loan.debt_asset).unwrap_or(0);
            let dec = asset_decimals(&st, loan.debt_asset);
            let rem_b_usd = token_to_usd_floor(loan.tranche_b_amount, dec, p_b).unwrap_or(0);
            st.lending_machine.outstanding_tranche_b_usd_e8s = st
                .lending_machine
                .outstanding_tranche_b_usd_e8s
                .saturating_sub(rem_b_usd);
        }

        match loan.kind {
            LoanKind::Standard => {
                let cur_borrowed = st
                    .total_borrowed_by_asset
                    .entry(loan.debt_asset)
                    .or_insert(0);
                *cur_borrowed =
                    cur_borrowed.saturating_sub(loan.principal_amount.min(*cur_borrowed));
            }
            LoanKind::SelfFinanced { .. } => {
                if loan.tranche_b_amount > 0 {
                    let cur_b = st
                        .total_borrowed_by_asset
                        .entry(loan.debt_asset)
                        .or_insert(0);
                    *cur_b = cur_b.saturating_sub(loan.tranche_b_amount.min(*cur_b));
                }
                if loan.tranche_a_amount > 0 {
                    let cur_a = st
                        .total_borrowed_by_asset
                        .entry(AssetKind::CkBtc)
                        .or_insert(0);
                    *cur_a = cur_a.saturating_sub(loan.tranche_a_amount.min(*cur_a));
                }
            }
        }
        st.total_borrowed_usd_e8s = st
            .total_borrowed_usd_e8s
            .saturating_sub(loan.principal_usd_e8s);

        let gap_usd = debt_usd.saturating_sub(
            retained
                .iter()
                .filter_map(|(a, v)| {
                    let p = price_from_ctx(&ctx, *a).ok()?;
                    let d = asset_decimals(&st, *a);
                    token_to_usd_floor(*v, d, p).ok()
                })
                .sum::<u128>(),
        );

        let is_l = is_ledger_id(&st)?;
        let unlock_owner = loan.guarantor.unwrap_or(loan.borrower);
        let unlock_is = if loan.guarantor.is_some() {
            loan.guarantor_pledged_is
        } else {
            loan.borrower_pledged_is
        };

        loan.status = LoanStatus::Defaulted { default_id: 0 };
        st.loans.insert(loan_id, loan.clone());

        Ok::<_, ProtocolError>((
            loan,
            st.config.reserve_core,
            is_l,
            retained,
            surplus,
            gap_usd,
            fee_is,
            b_def_is,
            g_def_is,
            m_def_is,
            ctx.current_epoch,
            unlock_owner,
            unlock_is,
        ))
    })?;

    // Return surplus non-IS collateral to borrower's available escrow (`T-37`)
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        for (a, amt) in &surplus_to_borrower {
            *st.collateral_escrow.entry((loan.borrower, *a)).or_insert(0) += *amt;
        }
    });

    // Transfer retained non-IS collateral to `reserve-core` (`RETURNED_TTI_VAULT` for TTI, main for others)
    let mut delivered_retained: Vec<(AssetKind, Nat)> = Vec::new();
    for (asset, amt) in retained_to_reserve {
        if amt == 0 {
            continue;
        }
        let (ledger, fee) = STATE.with(|s| {
            let st = s.borrow();
            (asset_ledger(&st, asset), asset_fee(&st, asset))
        });
        let Ok(ledger) = ledger else {
            continue;
        };
        if amt <= fee {
            continue;
        }
        let send = amt - fee;
        let to_sub = if asset == AssetKind::Tti {
            Some(returned_tti_vault_subaccount())
        } else {
            None
        };
        let args = TransferArg {
            from_subaccount: Some(borrower_collateral_subaccount(loan.borrower)),
            to: Account {
                owner: reserve_id,
                subaccount: to_sub,
            },
            fee: Some(fee.into()),
            created_at_time: Some(ic_cdk::api::time()),
            memo: Some(Memo::from(format!("FORE:{loan_id}").into_bytes())),
            amount: send.into(),
        };
        if matches!(
            icrc1_transfer_outcome(ledger, args).await,
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_)
        ) {
            delivered_retained.push((asset, send.into()));
        }
    }

    // Move IS on `is-ledger` in O(1) directly to `reserve-core`'s seizure sub-vaults (`§10.1`)
    if borrower_fee_is > 0 {
        let args = TransferArg {
            from_subaccount: Some(borrower_collateral_subaccount(loan.borrower)),
            to: Account {
                owner: reserve_id,
                subaccount: Some(reserve_free_is_subaccount()),
            },
            fee: Some(0u64.into()),
            created_at_time: Some(ic_cdk::api::time()),
            memo: Some(Memo::from(format!("SEZFEE:{loan_id}").into_bytes())),
            amount: borrower_fee_is.into(),
        };
        let _ = icrc1_transfer_outcome(is_ledger, args).await;
    }

    if borrower_deficit_is > 0 {
        let args = TransferArg {
            from_subaccount: Some(borrower_collateral_subaccount(loan.borrower)),
            to: Account {
                owner: reserve_id,
                subaccount: Some(borrower_default_vault_subaccount()),
            },
            fee: Some(0u64.into()),
            created_at_time: Some(ic_cdk::api::time()),
            memo: Some(Memo::from(format!("SEZBOR:{loan_id}").into_bytes())),
            amount: borrower_deficit_is.into(),
        };
        let _ = icrc1_transfer_outcome(is_ledger, args).await;
    }

    let third_party_deficit_is = guarantor_deficit_is.saturating_add(machine_deficit_is);
    if guarantor_deficit_is > 0 {
        if let Some(g) = loan.guarantor {
            let args = TransferArg {
                from_subaccount: Some(guarantor_is_subaccount(g)),
                to: Account {
                    owner: reserve_id,
                    subaccount: Some(lender_recovery_vault_subaccount()),
                },
                fee: Some(0u64.into()),
                created_at_time: Some(ic_cdk::api::time()),
                memo: Some(Memo::from(format!("SEZGUA:{loan_id}").into_bytes())),
                amount: guarantor_deficit_is.into(),
            };
            let _ = icrc1_transfer_outcome(is_ledger, args).await;
        }
    }
    if machine_deficit_is > 0 {
        let args = TransferArg {
            from_subaccount: Some(lending_machine_subaccount()),
            to: Account {
                owner: reserve_id,
                subaccount: Some(lender_recovery_vault_subaccount()),
            },
            fee: Some(0u64.into()),
            created_at_time: Some(ic_cdk::api::time()),
            memo: Some(Memo::from(format!("SEZMAC:{loan_id}").into_bytes())),
            amount: machine_deficit_is.into(),
        };
        let _ = icrc1_transfer_outcome(is_ledger, args).await;
    }

    if total_is_unlock > 0 {
        let _ = Call::bounded_wait(reserve_id, "unlock_is_for_machine")
            .with_args(&(
                total_is_unlock_owner,
                Nat::from(total_is_unlock),
                Nat::from(loan.principal_usd_e8s),
            ))
            .await;
    }

    let (seize_guarantor_arg, total_deficit_is) = if third_party_deficit_is > 0 {
        (
            Some(loan.guarantor.unwrap_or(ic_cdk::api::canister_self())),
            third_party_deficit_is,
        )
    } else {
        (None, borrower_deficit_is)
    };

    let def_id = Call::bounded_wait(reserve_id, "reserve_seize_on_default")
        .with_args(&(
            loan_id,
            loan.borrower,
            seize_guarantor_arg,
            loan.debt_asset,
            delivered_retained,
            Nat::from(debt_gap_usd),
            Nat::from(borrower_fee_is),
            Nat::from(total_deficit_is),
            cur_ep,
        ))
        .await
        .map_err(|e| {
            ProtocolError::LedgerError(format!("reserve_seize_on_default call failed: {e}"))
        })?
        .candid::<Result<u64, ProtocolError>>()
        .map_err(|e| {
            ProtocolError::LedgerError(format!("reserve_seize_on_default decode failed: {e}"))
        })??;

    let dex_id_opt = STATE.with(|s| {
        let mut st = s.borrow_mut();
        if let Some(l) = st.loans.get_mut(&loan_id) {
            l.status = LoanStatus::Defaulted { default_id: def_id };
        }
        sync_machine_user_accrual(&mut st, loan.borrower);
        if guarantor_deficit_is > 0 {
            if let Some(g) = loan.guarantor {
                st.impaired_guarantors.insert(g);
                return Some((st.config.dex_core, g));
            }
        }
        None
    });
    if let Some((dex_id, g)) = dex_id_opt {
        let _ = Call::bounded_wait(dex_id, "set_guarantor_impairment")
            .with_args(&(g, true))
            .await;
    }
    emit_event(format!(
        "LoanLiquidated(loan_id={loan_id}, default_id={def_id}, borrower_is={borrower_deficit_is}, fee_is={borrower_fee_is}, third_party_is={third_party_deficit_is})"
    ));
    Ok(def_id)
}

pub fn get_loan(loan_id: u64) -> Option<LoanRecord> {
    STATE.with(|s| s.borrow().loans.get(&loan_id).cloned())
}

pub fn list_loans(borrower_opt: Option<Principal>) -> Vec<LoanRecord> {
    STATE.with(|s| {
        s.borrow()
            .loans
            .values()
            .filter(|l| borrower_opt.map(|b| l.borrower == b).unwrap_or(true))
            .cloned()
            .collect()
    })
}

pub fn get_collateral_balance(owner: Principal, asset: AssetKind) -> Nat {
    STATE.with(|s| {
        s.borrow()
            .collateral_escrow
            .get(&(owner, asset))
            .copied()
            .unwrap_or(0)
            .into()
    })
}

pub fn get_is_escrow_balance(owner: Principal) -> Nat {
    STATE.with(|s| {
        s.borrow()
            .is_escrow
            .get(&owner)
            .copied()
            .unwrap_or(0)
            .into()
    })
}

pub fn get_guarantor_status(guarantor: Principal) -> GuarantorStatusView {
    STATE.with(|s| {
        let st = s.borrow();
        let avail = st
            .guarantor_available_is
            .get(&guarantor)
            .copied()
            .unwrap_or(0);
        let comm = st
            .guarantor_committed_is
            .get(&guarantor)
            .copied()
            .unwrap_or(0);
        let payouts = AssetKind::NON_TTI
            .iter()
            .filter_map(|a| {
                let v = st.claimable.get(&(guarantor, *a)).copied().unwrap_or(0);
                if v > 0 {
                    Some((*a, Nat::from(v)))
                } else {
                    None
                }
            })
            .collect();
        GuarantorStatusView {
            guarantor,
            available_is: avail.into(),
            committed_is: comm.into(),
            claimable_payouts: payouts,
        }
    })
}
