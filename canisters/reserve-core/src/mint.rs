use candid::{CandidType, Nat, Principal};
use ic_cdk::call::Call;
use icrc_ledger_types::icrc1::account::Account;
use icrc_ledger_types::icrc1::transfer::{Memo, TransferArg};
use icrc_ledger_types::icrc2::approve::ApproveArgs;
use icrc_ledger_types::icrc2::transfer_from::TransferFromArgs;
use serde::{Deserialize, Serialize};
use tti_ic::{
    icrc1_transfer_outcome, icrc2_approve_outcome, icrc2_transfer_from_outcome, CallOutcome,
};
use tti_math::{
    creator_margin_usd_e8s, mul_div_ceil, BPS_DENOMINATOR, E8S_PER_UNIT, MIN_MINT_TTI_E8S,
    POOL_OPEN_SIDE_USD_E8S, RESERVE_PER_TTI_USD_E8S, TTI_CAP_E8S,
};
use tti_types::{
    AssetKind, ClientTxKey, DexValuationSnapshot, PoolPair, ProtocolError, QuarantineStatus,
};

use crate::conversion;
use crate::state::{
    asset_fee, asset_ledger, check_tx_key, emit_event, ensure_not_paused, store_tx_outcome,
    InFlightGuard, STATE,
};
use crate::valuation;

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct MintQuoteView {
    pub q_tti_e8s: Nat,
    pub reserve_asset: AssetKind,
    pub reserve_usd_e8s: Nat,
    pub reserve_amount: Nat,
    pub creator_margin_usd_e8s: Nat,
    pub creator_margin_amount: Nat,
    pub max_conversion_slippage_amount: Nat,
    pub liquidity_pair: PoolPair,
    pub liquidity_amount_a: Nat,
    pub liquidity_amount_b: Nat,
    pub pool_is_live: bool,
    pub remaining_mintable_e8s: Nat,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct MintReceipt {
    pub path: String,
    pub q_tti_e8s: Nat,
    pub reserve_asset: AssetKind,
    pub reserve_principal_usd_e8s: Nat,
    pub creator_margin_usd_e8s: Nat,
    pub creator_margin_amount: Nat,
    pub converted_to_ckbtc: bool,
    pub ckbtc_credited_e8s: Nat,
    pub held_in_asset_amount: Nat,
    pub minted_is: Nat,
    pub total_minted_e8s: Nat,
    pub primary_mint_closed: bool,
}

fn nat_u128(n: &Nat) -> u128 {
    n.0.clone().try_into().unwrap_or(0)
}

fn validate_q_e8s(q: u128, total_minted: u128, primary_closed: bool) -> Result<(), ProtocolError> {
    if primary_closed {
        return Err(ProtocolError::WindowClosed(
            "primary minting is permanently closed".into(),
        ));
    }
    if q < MIN_MINT_TTI_E8S {
        return Err(ProtocolError::BelowThreshold(format!(
            "minimum mint is {} base units (0.0001 TTI)",
            MIN_MINT_TTI_E8S
        )));
    }
    let remaining = TTI_CAP_E8S.saturating_sub(total_minted);
    if q > remaining {
        return Err(ProtocolError::CapReached(format!(
            "requested {q} exceeds remaining mintable {remaining}"
        )));
    }
    Ok(())
}

pub fn get_mint_quote(
    q_tti: Nat,
    reserve_asset: AssetKind,
    liquidity_asset_a: AssetKind,
    liquidity_asset_b: AssetKind,
) -> Result<MintQuoteView, ProtocolError> {
    if reserve_asset == AssetKind::Tti {
        return Err(ProtocolError::InvalidInput(
            "reserve_asset cannot be TTI".into(),
        ));
    }
    let q = nat_u128(&q_tti);
    let now_ns = ic_cdk::api::time();
    let pair = PoolPair::canonical(liquidity_asset_a, liquidity_asset_b)?;

    STATE.with(|s| {
        let st = s.borrow();
        validate_q_e8s(q, st.config.total_minted_e8s, st.config.primary_mint_closed)?;
        if !valuation::xrc_fresh_all_non_tti(&st, now_ns) {
            return Err(ProtocolError::OracleStaleOrUnavailable(
                "XRC cache stale or unavailable".into(),
            ));
        }

        let reserve_usd_e8s = mul_div_ceil(RESERVE_PER_TTI_USD_E8S, q, E8S_PER_UNIT)?;
        let margin_usd_e8s = creator_margin_usd_e8s(q)?;
        let reserve_amount = valuation::usd_to_asset_ceil(&st, reserve_asset, reserve_usd_e8s)?;
        let creator_margin_amount =
            valuation::usd_to_asset_ceil(&st, reserve_asset, margin_usd_e8s)?;
        let max_conv_slip =
            if reserve_asset == AssetKind::CkBtc || !st.config.auto_convert_mint_reserve_to_ckbtc {
                0
            } else {
                mul_div_ceil(
                    reserve_amount,
                    st.config.max_conversion_slippage_bps,
                    BPS_DENOMINATOR,
                )?
            };

        let liq_amount_a = if pair.asset_a == AssetKind::Tti {
            q
        } else {
            valuation::usd_to_asset_ceil(&st, pair.asset_a, reserve_usd_e8s)?
        };
        let liq_amount_b = if pair.asset_b == AssetKind::Tti {
            q
        } else {
            valuation::usd_to_asset_ceil(&st, pair.asset_b, reserve_usd_e8s)?
        };

        let pool_is_live = st
            .last_dex_snapshot
            .as_ref()
            .map(|(snap, _)| snap.pools.iter().any(|p| p.pair == pair))
            .unwrap_or(false);

        Ok(MintQuoteView {
            q_tti_e8s: q.into(),
            reserve_asset,
            reserve_usd_e8s: reserve_usd_e8s.into(),
            reserve_amount: reserve_amount.into(),
            creator_margin_usd_e8s: margin_usd_e8s.into(),
            creator_margin_amount: creator_margin_amount.into(),
            max_conversion_slippage_amount: max_conv_slip.into(),
            liquidity_pair: pair,
            liquidity_amount_a: liq_amount_a.into(),
            liquidity_amount_b: liq_amount_b.into(),
            pool_is_live,
            remaining_mintable_e8s: TTI_CAP_E8S
                .saturating_sub(st.config.total_minted_e8s)
                .into(),
        })
    })
}

fn check_pool_preflight(
    snap: &DexValuationSnapshot,
    pair: PoolPair,
    reserve_usd_e8s: u128,
) -> Result<(), ProtocolError> {
    if let Some(pool) = snap.pools.iter().find(|p| p.pair == pair) {
        if pool.quarantine != QuarantineStatus::Healthy {
            return Err(ProtocolError::Quarantined(
                "target pool is quarantined".into(),
            ));
        }
        return Ok(());
    }
    if reserve_usd_e8s < POOL_OPEN_SIDE_USD_E8S {
        return Err(ProtocolError::BelowThreshold(format!(
            "dormant pair {:?}/{:?} requires >= $100 per side on first open",
            pair.asset_a, pair.asset_b
        )));
    }
    Ok(())
}

async fn pull_creator_margin_and_reserve_leg(
    caller: Principal,
    reserve_asset: AssetKind,
    reserve_usd_e8s: u128,
    margin_usd_e8s: u128,
    memo_bytes: Vec<u8>,
) -> Result<(u128, bool, u128, u128), ProtocolError> {
    let (res_ledger, res_fee, creator_acct, dex_id, auto_conv, slip_bps, res_amt, margin_amt) =
        STATE.with(|s| {
            let st = s.borrow();
            let rl = asset_ledger(&st, reserve_asset)?;
            let rf = asset_fee(&st, reserve_asset);
            let res_amt = valuation::usd_to_asset_ceil(&st, reserve_asset, reserve_usd_e8s)?;
            let margin_amt = valuation::usd_to_asset_ceil(&st, reserve_asset, margin_usd_e8s)?;
            Ok::<_, ProtocolError>((
                rl,
                rf,
                st.config.creator_fee_account,
                st.config.dex_core,
                st.config.auto_convert_mint_reserve_to_ckbtc,
                st.config.max_conversion_slippage_bps,
                res_amt,
                margin_amt,
            ))
        })?;

    let self_id = ic_cdk::api::canister_self();
    let now_ns = ic_cdk::api::time();

    // 1. Pull creator margin straight from caller -> CREATOR_FEE_ACCOUNT (`I-03`, `I-27`).
    if margin_amt > 0 {
        let mut margin_memo = memo_bytes.clone();
        if margin_memo.len() < 30 {
            margin_memo.extend_from_slice(b"CM");
        }
        let pull_margin = TransferFromArgs {
            spender_subaccount: None,
            from: Account {
                owner: caller,
                subaccount: None,
            },
            to: Account {
                owner: creator_acct,
                subaccount: None,
            },
            amount: margin_amt.into(),
            fee: None,
            memo: Some(Memo::from(margin_memo)),
            created_at_time: Some(now_ns),
        };
        match icrc2_transfer_from_outcome(res_ledger, pull_margin).await {
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {}
            CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
                return Err(ProtocolError::LedgerError(format!(
                    "creator margin pull failed: {msg}"
                )));
            }
        }
    }

    // 2. Pull reserve principal (`$10,000 * q`) and optionally attempt mint-time ckBTC conversion (`§5.2a`, `T-07`, `T-13`).
    let mut reserve_memo = memo_bytes.clone();
    if reserve_memo.len() < 30 {
        reserve_memo.extend_from_slice(b"RS");
    }

    if reserve_asset == AssetKind::CkBtc || !auto_conv {
        let pull_res = TransferFromArgs {
            spender_subaccount: None,
            from: Account {
                owner: caller,
                subaccount: None,
            },
            to: Account {
                owner: self_id,
                subaccount: None,
            },
            amount: res_amt.into(),
            fee: None,
            memo: Some(Memo::from(reserve_memo)),
            created_at_time: Some(now_ns),
        };
        match icrc2_transfer_from_outcome(res_ledger, pull_res).await {
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {}
            CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
                return Err(ProtocolError::LedgerError(format!(
                    "reserve principal pull failed (margin already settled or retry with same nonce): {msg}"
                )));
            }
        }
        if reserve_asset == AssetKind::CkBtc {
            STATE.with(|s| {
                let mut st = s.borrow_mut();
                *st.a_liquid.entry(AssetKind::CkBtc).or_insert(0) += res_amt;
                st.acquired_ckbtc_basis_e8s = st.acquired_ckbtc_basis_e8s.saturating_add(res_amt);
            });
            return Ok((margin_amt, false, res_amt, 0));
        } else {
            let ckbtc_eq = STATE.with(|s| {
                let mut st = s.borrow_mut();
                *st.a_liquid.entry(reserve_asset).or_insert(0) += res_amt;
                conversion::enqueue_for_conversion(&mut st, reserve_asset);
                let eq = valuation::usd_to_asset_floor(&st, AssetKind::CkBtc, reserve_usd_e8s)
                    .unwrap_or(0);
                st.acquired_ckbtc_basis_e8s = st.acquired_ckbtc_basis_e8s.saturating_add(eq);
                eq
            });
            let _ = ckbtc_eq;
            return Ok((margin_amt, false, 0, res_amt));
        }
    }

    // Non-ckBTC asset with autoConvertMintReserveToCkBTC = true:
    // First pull `res_amt` cleanly, and check if user also approved slippage extra for exactOut conversion.
    let slip_extra = mul_div_ceil(res_amt, slip_bps, BPS_DENOMINATOR)?;
    let max_with_slip = res_amt
        .saturating_add(slip_extra)
        .saturating_add(res_fee.saturating_mul(2));

    let mut try_extra_memo = reserve_memo.clone();
    if try_extra_memo.len() < 31 {
        try_extra_memo.push(b'X');
    }
    let pull_max = TransferFromArgs {
        spender_subaccount: None,
        from: Account {
            owner: caller,
            subaccount: None,
        },
        to: Account {
            owner: self_id,
            subaccount: None,
        },
        amount: max_with_slip.into(),
        fee: None,
        memo: Some(Memo::from(try_extra_memo)),
        created_at_time: Some(now_ns),
    };

    let (pulled_amt, allow_mint_conv) =
        match icrc2_transfer_from_outcome(res_ledger, pull_max).await {
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => (max_with_slip, true),
            CallOutcome::Rejected(_) => {
                // Fall back to pulling exact `res_amt` and enqueueing passively (`T-05`, `T-13`, `T-48`)
                let pull_exact = TransferFromArgs {
                    spender_subaccount: None,
                    from: Account {
                        owner: caller,
                        subaccount: None,
                    },
                    to: Account {
                        owner: self_id,
                        subaccount: None,
                    },
                    amount: res_amt.into(),
                    fee: None,
                    memo: Some(Memo::from(reserve_memo)),
                    created_at_time: Some(now_ns),
                };
                match icrc2_transfer_from_outcome(res_ledger, pull_exact).await {
                    CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => (res_amt, false),
                    CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
                        return Err(ProtocolError::LedgerError(format!(
                            "reserve principal pull failed: {msg}"
                        )));
                    }
                }
            }
            CallOutcome::Unknown(msg) => {
                return Err(ProtocolError::Pending(format!(
                    "reserve principal pull unknown: {msg}"
                )));
            }
        };

    let target_ckbtc = STATE
        .with(|s| valuation::usd_to_asset_floor(&s.borrow(), AssetKind::CkBtc, reserve_usd_e8s))?;

    if allow_mint_conv && target_ckbtc > 0 {
        let approve_amt = pulled_amt.saturating_sub(res_fee.saturating_mul(2));
        let app_args = ApproveArgs {
            from_subaccount: None,
            spender: Account {
                owner: dex_id,
                subaccount: None,
            },
            // ICRC-2 bills the pull fee against the allowance, so approve `approve_amt + fee`.
            amount: approve_amt.saturating_add(res_fee).into(),
            expected_allowance: None,
            expires_at: None,
            fee: Some(res_fee.into()),
            memo: Some(Memo::from(memo_bytes.clone())),
            created_at_time: Some(ic_cdk::api::time()),
        };
        if matches!(
            icrc2_approve_outcome(res_ledger, app_args).await,
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_)
        ) {
            let swap_call = Call::bounded_wait(dex_id, "reserve_swap_exact_out")
                .with_args(&(
                    reserve_asset,
                    Nat::from(approve_amt),
                    AssetKind::CkBtc,
                    Nat::from(target_ckbtc),
                    memo_bytes.clone(),
                ))
                .await;
            let swap_res: Result<(u128, u128), String> = match swap_call {
                Ok(r) => match r.candid::<Result<(Nat, Nat), ProtocolError>>() {
                    Ok(Ok((gross_in_nat, out_nat))) => {
                        Ok((nat_u128(&gross_in_nat), nat_u128(&out_nat)))
                    }
                    Ok(Err(e)) => Err(format!("{e:?}")),
                    Err(e) => Err(format!("decode failed: {e}")),
                },
                Err(e) => Err(format!("call failed: {e:?}")),
            };
            match swap_res {
                Ok((gross_in, ckbtc_out)) => {
                    // Refund any unused slippage buffer back to caller (or claimable)
                    let unspent = approve_amt.saturating_sub(gross_in);
                    if unspent > res_fee {
                        let ref_amt = unspent - res_fee;
                        let ref_args = TransferArg {
                            from_subaccount: None,
                            to: Account {
                                owner: caller,
                                subaccount: None,
                            },
                            fee: Some(res_fee.into()),
                            created_at_time: Some(ic_cdk::api::time()),
                            memo: Some(Memo::from(memo_bytes)),
                            amount: ref_amt.into(),
                        };
                        if !matches!(
                            icrc1_transfer_outcome(res_ledger, ref_args).await,
                            CallOutcome::Ok(_) | CallOutcome::Duplicate(_)
                        ) {
                            STATE.with(|s| {
                                *s.borrow_mut()
                                    .claimable
                                    .entry((caller, reserve_asset))
                                    .or_insert(0) += ref_amt;
                            });
                        }
                    }
                    STATE.with(|s| {
                        let mut st = s.borrow_mut();
                        *st.a_liquid.entry(AssetKind::CkBtc).or_insert(0) += ckbtc_out;
                        st.acquired_ckbtc_basis_e8s =
                            st.acquired_ckbtc_basis_e8s.saturating_add(ckbtc_out);
                    });
                    emit_event(format!(
                        "ReserveConversionExecuted(mint, {reserve_asset:?}->CkBtc, in={gross_in}, out={ckbtc_out})"
                    ));
                    return Ok((margin_amt, true, ckbtc_out, 0));
                }
                Err(reason) => emit_event(format!(
                    "ReserveConversionGuardSkipped(mint, {reserve_asset:?}, err={reason})"
                )),
            }
        } else {
            emit_event(format!(
                "ReserveConversionApproveFailed(mint, {reserve_asset:?})"
            ));
        }

        // Mint-time conversion skipped or failed guard (`T-13`): hold `res_amt`, refund any excess above `res_amt`
        let excess = pulled_amt
            .saturating_sub(res_amt)
            .saturating_sub(res_fee.saturating_mul(2));
        if excess > res_fee {
            let ref_args = TransferArg {
                from_subaccount: None,
                to: Account {
                    owner: caller,
                    subaccount: None,
                },
                fee: Some(res_fee.into()),
                created_at_time: Some(ic_cdk::api::time()),
                memo: Some(Memo::from(memo_bytes)),
                amount: (excess - res_fee).into(),
            };
            let _ = icrc1_transfer_outcome(res_ledger, ref_args).await;
        }
    }

    // Hold exactly `res_amt` (`$10,000 * q`) and enqueue for Deferred Conversion (`§5.2a`, `T-05`, `T-13`, `T-48`)
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        *st.a_liquid.entry(reserve_asset).or_insert(0) += res_amt;
        conversion::enqueue_for_conversion(&mut st, reserve_asset);
        st.acquired_ckbtc_basis_e8s = st.acquired_ckbtc_basis_e8s.saturating_add(target_ckbtc);
    });
    emit_event(format!(
        "ReserveConversionDeferred(mint, {reserve_asset:?}, amt={res_amt})"
    ));
    Ok((margin_amt, false, 0, res_amt))
}

fn finalize_mint_counters_in_ram(q: u128) -> (u128, bool) {
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        st.config.total_minted_e8s += q;
        st.config.c_active_e8s += q;
        let remaining = TTI_CAP_E8S.saturating_sub(st.config.total_minted_e8s);
        if remaining < MIN_MINT_TTI_E8S && !st.config.primary_mint_closed {
            st.config.primary_mint_closed = true;
            st.config.primary_mint_remainder_e8s = remaining;
            emit_event(format!(
                "PrimaryMintClosed(total_minted={}, remainder={remaining})",
                st.config.total_minted_e8s
            ));
        }
        (st.config.total_minted_e8s, st.config.primary_mint_closed)
    })
}

/// Path A fractional pooled mint (`§4`, `R-02`, `T-01`, `T-07`, `T-46`):
/// Pairs minted `q` TTI + `$10,000 * q` counterpart into `TTI/counter_asset` via `dex-core`.
pub async fn mint_tti_pooled_path_a(
    caller: Principal,
    reserve_asset: AssetKind,
    pool_counter_asset: AssetKind,
    q_tti: Nat,
    tx_key: ClientTxKey,
) -> Result<MintReceipt, ProtocolError> {
    if reserve_asset == AssetKind::Tti || pool_counter_asset == AssetKind::Tti {
        return Err(ProtocolError::InvalidInput(
            "reserve_asset and pool_counter_asset must be non-TTI".into(),
        ));
    }
    let q = nat_u128(&q_tti);
    if check_tx_key(caller, &tx_key)?.is_some() {
        return Err(ProtocolError::DuplicateTx {
            key: format!("mintA:{}:{}", caller, tx_key.client_nonce),
        });
    }
    let _guard = InFlightGuard::acquire(caller)?;

    let snap = valuation::fetch_live_dex_snapshot().await?;
    let now_ns = ic_cdk::api::time();
    let pair = PoolPair::canonical(AssetKind::Tti, pool_counter_asset)?;

    let (
        reserve_usd_e8s,
        margin_usd_e8s,
        counter_amt,
        counter_ledger,
        counter_fee,
        tti_ledger,
        dex_id,
    ) = STATE.with(|s| {
        let st = s.borrow();
        ensure_not_paused(&st)?;
        validate_q_e8s(q, st.config.total_minted_e8s, st.config.primary_mint_closed)?;
        if !valuation::xrc_fresh_all_non_tti(&st, now_ns) {
            return Err(ProtocolError::OracleStaleOrUnavailable(
                "XRC cache stale or unavailable".into(),
            ));
        }
        let reserve_usd_e8s = mul_div_ceil(RESERVE_PER_TTI_USD_E8S, q, E8S_PER_UNIT)?;
        check_pool_preflight(&snap, pair, reserve_usd_e8s)?;
        let margin_usd_e8s = creator_margin_usd_e8s(q)?;
        let counter_amt = valuation::usd_to_asset_ceil(&st, pool_counter_asset, reserve_usd_e8s)?;
        let counter_ledger = asset_ledger(&st, pool_counter_asset)?;
        let counter_fee = asset_fee(&st, pool_counter_asset);
        Ok::<_, ProtocolError>((
            reserve_usd_e8s,
            margin_usd_e8s,
            counter_amt,
            counter_ledger,
            counter_fee,
            st.config.tti_ledger,
            st.config.dex_core,
        ))
    })?;

    let memo_str = format!("MA:{}", tx_key.client_nonce);
    let memo_bytes = memo_str.as_bytes()[..memo_str.len().min(28)].to_vec();

    // 1. Pull liquidity counterpart leg from caller BEFORE mutating Reserve principal (if fails, nothing changed yet!)
    // ICRC-2 charges the approve fee and the later pull fee on top of the transferred amount, so pull
    // both up front and let the pool receive exactly the quoted liquidity amount (`T-01`).
    let counter_pull_amt = counter_amt.saturating_add(counter_fee.saturating_mul(2));
    let self_id = ic_cdk::api::canister_self();
    let mut liq_memo = memo_bytes.clone();
    liq_memo.extend_from_slice(b"LQ");
    let pull_counter = TransferFromArgs {
        spender_subaccount: None,
        from: Account {
            owner: caller,
            subaccount: None,
        },
        to: Account {
            owner: self_id,
            subaccount: None,
        },
        amount: counter_pull_amt.into(),
        fee: None,
        memo: Some(Memo::from(liq_memo)),
        created_at_time: Some(now_ns),
    };
    match icrc2_transfer_from_outcome(counter_ledger, pull_counter).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {}
        CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
            return Err(ProtocolError::LedgerError(format!(
                "Path A liquidity leg pull failed: {msg}"
            )));
        }
    }

    // 2. Pull creator margin + reserve leg (attempting mint-time ckBTC conversion if applicable)
    let (margin_amt, converted, ckbtc_credited, held_amt) =
        match pull_creator_margin_and_reserve_leg(
            caller,
            reserve_asset,
            reserve_usd_e8s,
            margin_usd_e8s,
            memo_bytes.clone(),
        )
        .await
        {
            Ok(v) => v,
            Err(e) => {
                // Refund pulled liquidity counterpart back to caller or claimable
                let ref_amt = counter_pull_amt.saturating_sub(counter_fee);
                if ref_amt > 0 {
                    let ref_args = TransferArg {
                        from_subaccount: None,
                        to: Account {
                            owner: caller,
                            subaccount: None,
                        },
                        fee: Some(counter_fee.into()),
                        created_at_time: Some(ic_cdk::api::time()),
                        memo: Some(Memo::from(memo_bytes)),
                        amount: ref_amt.into(),
                    };
                    if !matches!(
                        icrc1_transfer_outcome(counter_ledger, ref_args).await,
                        CallOutcome::Ok(_) | CallOutcome::Duplicate(_)
                    ) {
                        STATE.with(|s| {
                            *s.borrow_mut()
                                .claimable
                                .entry((caller, pool_counter_asset))
                                .or_insert(0) += ref_amt;
                        });
                    }
                }
                return Err(e);
            }
        };

    // 3. Approve `dex-core` for `counter_amt` and mint `q` TTI directly to `dex-core`
    // The allowance must cover the pull amount plus the ledger fee (`T-01`).
    let app_amt = counter_amt;
    let app_args = ApproveArgs {
        from_subaccount: None,
        spender: Account {
            owner: dex_id,
            subaccount: None,
        },
        // ICRC-2 bills the pull fee against the allowance, so approve `app_amt + fee`.
        amount: app_amt.saturating_add(counter_fee).into(),
        expected_allowance: None,
        expires_at: None,
        fee: Some(counter_fee.into()),
        memo: Some(Memo::from(memo_bytes.clone())),
        created_at_time: Some(ic_cdk::api::time()),
    };
    icrc2_approve_outcome(counter_ledger, app_args).await;

    let mint_tti_args = TransferArg {
        from_subaccount: None, // Mint from `(reserve-core, None)` -> `0` fee!
        to: Account {
            owner: dex_id,
            subaccount: None,
        },
        fee: None,
        created_at_time: Some(ic_cdk::api::time()),
        memo: Some(Memo::from(memo_bytes.clone())),
        amount: q.into(),
    };
    match icrc1_transfer_outcome(tti_ledger, mint_tti_args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {}
        CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
            return Err(ProtocolError::LedgerError(format!(
                "TTI mint to dex-core failed: {msg}"
            )));
        }
    }

    let mint_is_call = Call::bounded_wait(dex_id, "reserve_mint_is_for_user")
        .with_args(&(
            caller,
            AssetKind::Tti,
            pool_counter_asset,
            Nat::from(q),
            Nat::from(app_amt),
            false,
            memo_bytes.clone(),
        ))
        .await;

    let mint_is_res = match mint_is_call {
        Ok(r) => match r.candid::<Result<Nat, ProtocolError>>() {
            Ok(Ok(v)) => Ok(v),
            Ok(Err(e)) => Err(e),
            Err(e) => Err(ProtocolError::LedgerError(format!(
                "reserve_mint_is_for_user decode failed: {e}"
            ))),
        },
        Err(e) => Err(ProtocolError::LedgerError(format!(
            "reserve_mint_is_for_user call failed: {e}"
        ))),
    };

    let mint_is_res = match mint_is_res {
        Ok(v) => v,
        Err(e) => {
            let mut rec_memo = memo_bytes.clone();
            if rec_memo.len() < 30 {
                rec_memo.extend_from_slice(b"RC");
            }
            let rec_net = match Call::bounded_wait(dex_id, "reserve_recover_tti")
                .with_args(&(Nat::from(q), rec_memo))
                .await
            {
                Ok(r) => match r.candid::<Result<Nat, ProtocolError>>() {
                    Ok(Ok(n)) => nat_u128(&n),
                    _ => 0,
                },
                Err(_) => 0,
            };
            STATE.with(|s| {
                let mut st = s.borrow_mut();
                st.config.total_minted_e8s += q;
                st.config.returned_tti_vault_e8s += rec_net;
                let remaining = TTI_CAP_E8S.saturating_sub(st.config.total_minted_e8s);
                if remaining < MIN_MINT_TTI_E8S && !st.config.primary_mint_closed {
                    st.config.primary_mint_closed = true;
                    st.config.primary_mint_remainder_e8s = remaining;
                }
            });
            let ref_amt = counter_pull_amt.saturating_sub(counter_fee);
            if ref_amt > 0 {
                let ref_args = TransferArg {
                    from_subaccount: None,
                    to: Account {
                        owner: caller,
                        subaccount: None,
                    },
                    fee: Some(counter_fee.into()),
                    created_at_time: Some(ic_cdk::api::time()),
                    memo: Some(Memo::from(memo_bytes)),
                    amount: ref_amt.into(),
                };
                if !matches!(
                    icrc1_transfer_outcome(counter_ledger, ref_args).await,
                    CallOutcome::Ok(_) | CallOutcome::Duplicate(_)
                ) {
                    STATE.with(|s| {
                        *s.borrow_mut()
                            .claimable
                            .entry((caller, pool_counter_asset))
                            .or_insert(0) += ref_amt;
                    });
                }
            }
            return Err(e);
        }
    };

    let (total_minted, primary_closed) = finalize_mint_counters_in_ram(q);
    store_tx_outcome(&tx_key, format!("mint_path_a:{q}"), q, ic_cdk::api::time());
    emit_event(format!(
        "MintPathA(caller={caller}, q={q}, reserve={reserve_asset:?}, counter={pool_counter_asset:?}, is={mint_is_res})"
    ));

    Ok(MintReceipt {
        path: "PathA".into(),
        q_tti_e8s: q.into(),
        reserve_asset,
        reserve_principal_usd_e8s: reserve_usd_e8s.into(),
        creator_margin_usd_e8s: margin_usd_e8s.into(),
        creator_margin_amount: margin_amt.into(),
        converted_to_ckbtc: converted,
        ckbtc_credited_e8s: ckbtc_credited.into(),
        held_in_asset_amount: held_amt.into(),
        minted_is: mint_is_res,
        total_minted_e8s: total_minted.into(),
        primary_mint_closed: primary_closed,
    })
}

/// Path B fractional unpooled mint (`§4`, `R-02`, `T-02`, `T-46`):
/// Delivers `q` TTI straight to caller's wallet, pairs `$10k*q + $10k*q` in a non-TTI Core pair -> IS to caller.
pub async fn mint_tti_unpooled_path_b(
    caller: Principal,
    reserve_asset: AssetKind,
    liq_asset_a: AssetKind,
    liq_asset_b: AssetKind,
    q_tti: Nat,
    tx_key: ClientTxKey,
) -> Result<MintReceipt, ProtocolError> {
    if reserve_asset == AssetKind::Tti
        || liq_asset_a == AssetKind::Tti
        || liq_asset_b == AssetKind::Tti
    {
        return Err(ProtocolError::InvalidInput(
            "Path B reserve and liquidity assets must all be non-TTI".into(),
        ));
    }
    let q = nat_u128(&q_tti);
    if check_tx_key(caller, &tx_key)?.is_some() {
        return Err(ProtocolError::DuplicateTx {
            key: format!("mintB:{}:{}", caller, tx_key.client_nonce),
        });
    }
    let _guard = InFlightGuard::acquire(caller)?;

    let snap = valuation::fetch_live_dex_snapshot().await?;
    let now_ns = ic_cdk::api::time();
    let pair = PoolPair::canonical(liq_asset_a, liq_asset_b)?;

    let (
        reserve_usd_e8s,
        margin_usd_e8s,
        amt_a,
        amt_b,
        ledger_a,
        ledger_b,
        fee_a,
        fee_b,
        tti_ledger,
        dex_id,
    ) = STATE.with(|s| {
        let st = s.borrow();
        ensure_not_paused(&st)?;
        validate_q_e8s(q, st.config.total_minted_e8s, st.config.primary_mint_closed)?;
        if !valuation::xrc_fresh_all_non_tti(&st, now_ns) {
            return Err(ProtocolError::OracleStaleOrUnavailable(
                "XRC cache stale or unavailable".into(),
            ));
        }
        let reserve_usd_e8s = mul_div_ceil(RESERVE_PER_TTI_USD_E8S, q, E8S_PER_UNIT)?;
        check_pool_preflight(&snap, pair, reserve_usd_e8s)?;
        let margin_usd_e8s = creator_margin_usd_e8s(q)?;
        let aa = valuation::usd_to_asset_ceil(&st, pair.asset_a, reserve_usd_e8s)?;
        let ab = valuation::usd_to_asset_ceil(&st, pair.asset_b, reserve_usd_e8s)?;
        Ok::<_, ProtocolError>((
            reserve_usd_e8s,
            margin_usd_e8s,
            aa,
            ab,
            asset_ledger(&st, pair.asset_a)?,
            asset_ledger(&st, pair.asset_b)?,
            asset_fee(&st, pair.asset_a),
            asset_fee(&st, pair.asset_b),
            st.config.tti_ledger,
            st.config.dex_core,
        ))
    })?;

    let memo_str = format!("MB:{}", tx_key.client_nonce);
    let memo_bytes = memo_str.as_bytes()[..memo_str.len().min(28)].to_vec();
    let self_id = ic_cdk::api::canister_self();

    // 1. Pull non-TTI liquidity legs from caller -> reserve-core
    let mut pulled_a = 0u128;
    for (idx, (asset, ledger, amt, fee)) in [
        (pair.asset_a, ledger_a, amt_a, fee_a),
        (pair.asset_b, ledger_b, amt_b, fee_b),
    ]
    .into_iter()
    .enumerate()
    {
        let mut lm = memo_bytes.clone();
        lm.push(if idx == 0 { b'A' } else { b'B' });
        let args = TransferFromArgs {
            spender_subaccount: None,
            from: Account {
                owner: caller,
                subaccount: None,
            },
            to: Account {
                owner: self_id,
                subaccount: None,
            },
            // ICRC-2 bills the approve fee and the pull fee on top of the transferred amount.
            amount: amt.saturating_add(fee.saturating_mul(2)).into(),
            fee: None,
            memo: Some(Memo::from(lm)),
            created_at_time: Some(now_ns),
        };
        match icrc2_transfer_from_outcome(ledger, args).await {
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {
                if idx == 0 {
                    pulled_a = amt;
                }
            }
            CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
                if pulled_a > fee_a {
                    let ref_args = TransferArg {
                        from_subaccount: None,
                        to: Account {
                            owner: caller,
                            subaccount: None,
                        },
                        fee: Some(fee_a.into()),
                        created_at_time: Some(ic_cdk::api::time()),
                        memo: Some(Memo::from(memo_bytes)),
                        amount: (pulled_a - fee_a).into(),
                    };
                    let _ = icrc1_transfer_outcome(ledger_a, ref_args).await;
                }
                return Err(ProtocolError::LedgerError(format!(
                    "Path B liquidity leg {asset:?} pull failed: {msg}"
                )));
            }
        }
    }

    // 2. Pull creator margin + reserve leg
    let (margin_amt, converted, ckbtc_credited, held_amt) = pull_creator_margin_and_reserve_leg(
        caller,
        reserve_asset,
        reserve_usd_e8s,
        margin_usd_e8s,
        memo_bytes.clone(),
    )
    .await?;

    // 3. Approve dex-core for both non-TTI liquidity legs & mint Global IS to caller
    let app_a = amt_a;
    let app_b = amt_b;
    for (ledger, fee, app_amt, tag) in [
        (ledger_a, fee_a, app_a, b'A'),
        (ledger_b, fee_b, app_b, b'B'),
    ] {
        let mut am = memo_bytes.clone();
        am.push(tag);
        let app_args = ApproveArgs {
            from_subaccount: None,
            spender: Account {
                owner: dex_id,
                subaccount: None,
            },
            // ICRC-2 bills the pull fee against the allowance, so approve `app_amt + fee`.
            amount: app_amt.saturating_add(fee).into(),
            expected_allowance: None,
            expires_at: None,
            fee: Some(fee.into()),
            memo: Some(Memo::from(am)),
            created_at_time: Some(ic_cdk::api::time()),
        };
        icrc2_approve_outcome(ledger, app_args).await;
    }

    let mint_is_res = Call::bounded_wait(dex_id, "reserve_mint_is_for_user")
        .with_args(&(
            caller,
            pair.asset_a,
            pair.asset_b,
            Nat::from(app_a),
            Nat::from(app_b),
            false,
            memo_bytes.clone(),
        ))
        .await
        .map_err(|e| {
            ProtocolError::LedgerError(format!("reserve_mint_is_for_user call failed: {e}"))
        })?
        .candid::<Result<Nat, ProtocolError>>()
        .map_err(|e| {
            ProtocolError::LedgerError(format!("reserve_mint_is_for_user decode failed: {e}"))
        })??;

    // 4. Mint `q` TTI straight to caller's wallet (`from_subaccount: None`, `fee: None`)
    let mut tti_memo = memo_bytes;
    tti_memo.extend_from_slice(b"WT");
    let mint_tti_args = TransferArg {
        from_subaccount: None,
        to: Account {
            owner: caller,
            subaccount: None,
        },
        fee: None,
        created_at_time: Some(ic_cdk::api::time()),
        memo: Some(Memo::from(tti_memo)),
        amount: q.into(),
    };
    match icrc1_transfer_outcome(tti_ledger, mint_tti_args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {}
        CallOutcome::Rejected(_) | CallOutcome::Unknown(_) => {
            // Keep wallet TTI claimable if direct transfer fails (`I-25`)
            STATE.with(|s| {
                *s.borrow_mut()
                    .claimable
                    .entry((caller, AssetKind::Tti))
                    .or_insert(0) += q;
            });
        }
    }

    let (total_minted, primary_closed) = finalize_mint_counters_in_ram(q);
    store_tx_outcome(&tx_key, format!("mint_path_b:{q}"), q, ic_cdk::api::time());
    emit_event(format!(
        "MintPathB(caller={caller}, q={q}, reserve={reserve_asset:?}, pair={:?}/{:?}, is={mint_is_res})",
        pair.asset_a, pair.asset_b
    ));

    Ok(MintReceipt {
        path: "PathB".into(),
        q_tti_e8s: q.into(),
        reserve_asset,
        reserve_principal_usd_e8s: reserve_usd_e8s.into(),
        creator_margin_usd_e8s: margin_usd_e8s.into(),
        creator_margin_amount: margin_amt.into(),
        converted_to_ckbtc: converted,
        ckbtc_credited_e8s: ckbtc_credited.into(),
        held_in_asset_amount: held_amt.into(),
        minted_is: mint_is_res,
        total_minted_e8s: total_minted.into(),
        primary_mint_closed: primary_closed,
    })
}
