use candid::{CandidType, Nat, Principal};
use ic_cdk::call::Call;
use icrc_ledger_types::icrc1::account::Account;
use icrc_ledger_types::icrc1::transfer::{Memo, TransferArg};
use icrc_ledger_types::icrc2::approve::ApproveArgs;
use icrc_ledger_types::icrc2::transfer_from::TransferFromArgs;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use tti_ic::{
    icrc1_transfer_outcome, icrc2_approve_outcome, icrc2_transfer_from_outcome, CallOutcome,
};
use tti_math::{mul_div_ceil, mul_div_floor, BPS_DENOMINATOR, E8S_PER_UNIT, FEE_INDEX_SCALE};
use tti_types::{
    borrower_default_vault_subaccount, lender_recovery_vault_subaccount,
    reserve_free_is_subaccount, returned_tti_vault_subaccount, AssetKind, ClientTxKey,
    ProtocolError,
};

use crate::conversion;
use crate::seizure;
use crate::state::{
    a_free_of, asset_fee, asset_ledger, check_tx_key, emit_event, ensure_not_paused,
    store_tx_outcome, InFlightGuard, PendingTier2Burn, QueuedRedemption, RedemptionReceipt, STATE,
};
use crate::valuation;

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct RedemptionQueueView {
    pub total_queued_ckbtc_e8s: Nat,
    pub entries: Vec<QueuedRedemption>,
}

fn nat_u128(n: &Nat) -> u128 {
    n.0.clone().try_into().unwrap_or(0)
}

pub fn get_redemption_queue() -> RedemptionQueueView {
    STATE.with(|s| {
        let st = s.borrow();
        let total: u128 = st
            .redemption_queue
            .iter()
            .map(|e| e.remaining_ckbtc_e8s)
            .sum();
        RedemptionQueueView {
            total_queued_ckbtc_e8s: total.into(),
            entries: st.redemption_queue.iter().cloned().collect(),
        }
    })
}

async fn transfer_with_fee_buffer(
    recipient: Principal,
    asset: AssetKind,
    amount: u128,
    memo: Vec<u8>,
) -> bool {
    if amount == 0 {
        return true;
    }
    let (ledger, fee, send_amt) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        let Ok(ledger) = asset_ledger(&st, asset) else {
            return (Principal::anonymous(), 0, 0);
        };
        let fee = asset_fee(&st, asset);
        let buf = st.redemption_fee_buffer.get(&asset).copied().unwrap_or(0);
        let send_amt = if buf >= fee {
            st.redemption_fee_buffer.insert(asset, buf - fee);
            amount
        } else {
            // If creator hasn't topped up buffer yet, ensure transfer stays within balance
            amount.saturating_sub(fee)
        };
        (ledger, fee, send_amt)
    });
    if ledger == Principal::anonymous() || send_amt == 0 {
        STATE.with(|s| {
            *s.borrow_mut()
                .claimable
                .entry((recipient, asset))
                .or_insert(0) += amount;
        });
        return false;
    }

    let args = TransferArg {
        from_subaccount: None,
        to: Account {
            owner: recipient,
            subaccount: None,
        },
        fee: Some(fee.into()),
        created_at_time: Some(ic_cdk::api::time()),
        memo: Some(Memo::from(memo)),
        amount: send_amt.into(),
    };
    match icrc1_transfer_outcome(ledger, args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => true,
        CallOutcome::Rejected(_) | CallOutcome::Unknown(_) => {
            STATE.with(|s| {
                *s.borrow_mut()
                    .claimable
                    .entry((recipient, asset))
                    .or_insert(0) += send_amt;
            });
            false
        }
    }
}

/// Treasury FX payout conversion (`I-33`): swaps `ckBTC` to requested `target_asset` via `dex-core`,
/// or delivers `ckBTC` directly when `target_asset == AssetKind::CkBtc`.
async fn dispatch_ckbtc_or_fx_payout(
    recipient: Principal,
    ckbtc_amount: u128,
    target_asset: AssetKind,
    memo: Vec<u8>,
) {
    if ckbtc_amount == 0 {
        return;
    }
    if target_asset == AssetKind::CkBtc {
        transfer_with_fee_buffer(recipient, AssetKind::CkBtc, ckbtc_amount, memo).await;
        return;
    }

    let (dex_id, ckbtc_ledger, ckbtc_fee, slip_bps, min_out) = STATE.with(|s| {
        let st = s.borrow();
        let l = asset_ledger(&st, AssetKind::CkBtc).unwrap_or(Principal::anonymous());
        let f = asset_fee(&st, AssetKind::CkBtc);
        let usd = valuation::usd_value_floor(&st, AssetKind::CkBtc, ckbtc_amount).unwrap_or(0);
        let fair_out = valuation::usd_to_asset_floor(&st, target_asset, usd).unwrap_or(0);
        let min_o = mul_div_floor(
            fair_out,
            BPS_DENOMINATOR.saturating_sub(st.config.max_conversion_slippage_bps),
            BPS_DENOMINATOR,
        )
        .unwrap_or(0);
        (
            st.config.dex_core,
            l,
            f,
            st.config.max_conversion_slippage_bps,
            min_o,
        )
    });

    if ckbtc_ledger != Principal::anonymous() && ckbtc_amount > ckbtc_fee {
        // ICRC-2 charges the approve fee and the pull fee on top of the transferred amount.
        let swap_in = ckbtc_amount.saturating_sub(ckbtc_fee.saturating_mul(2));
        let app_args = ApproveArgs {
            from_subaccount: None,
            spender: Account {
                owner: dex_id,
                subaccount: None,
            },
            // ICRC-2 bills the pull fee against the allowance, so approve `swap_in + ckbtc_fee`.
            amount: swap_in.saturating_add(ckbtc_fee).into(),
            expected_allowance: None,
            expires_at: None,
            fee: Some(ckbtc_fee.into()),
            memo: Some(Memo::from(memo.clone())),
            created_at_time: Some(ic_cdk::api::time()),
        };
        if matches!(
            icrc2_approve_outcome(ckbtc_ledger, app_args).await,
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_)
        ) {
            let _ = slip_bps;
            if let Ok(r) = Call::bounded_wait(dex_id, "reserve_swap_exact_in")
                .with_args(&(
                    AssetKind::CkBtc,
                    Nat::from(swap_in),
                    target_asset,
                    Nat::from(min_out),
                    500u64,
                    memo.clone(),
                ))
                .await
            {
                if let Ok(Ok(out_nat)) = r.candid::<Result<Nat, ProtocolError>>() {
                    let out_amt = nat_u128(&out_nat);
                    transfer_with_fee_buffer(recipient, target_asset, out_amt, memo).await;
                    return;
                }
            }
        }
    }

    // Fallback: deliver ckBTC directly so value is never stuck (`I-25`)
    transfer_with_fee_buffer(recipient, AssetKind::CkBtc, ckbtc_amount, memo).await;
}

/// Two-phase, three-tier TTI redemption (`§5.3`, `§5.4`, `§16.5`, `T-31`–`T-35`, `T-51`).
pub async fn redeem_tti(
    caller: Principal,
    amount_tti: Nat,
    payout_asset: AssetKind,
    tx_key: ClientTxKey,
) -> Result<RedemptionReceipt, ProtocolError> {
    let amount = nat_u128(&amount_tti);
    if amount == 0 || payout_asset == AssetKind::Tti {
        return Err(ProtocolError::InvalidInput(
            "redemption amount must be > 0 and payout asset non-TTI".into(),
        ));
    }
    if tx_key.caller != caller {
        return Err(ProtocolError::Unauthorized(
            "ClientTxKey caller mismatch".into(),
        ));
    }
    let rid = format!("R:{caller}:{}", tx_key.client_nonce);
    if let Some(prev) = STATE.with(|s| s.borrow().redemptions.get(&rid).cloned()) {
        return Ok(prev);
    }
    if check_tx_key(caller, &tx_key)?.is_some() {
        if let Some(prev) = STATE.with(|s| s.borrow().redemptions.get(&rid).cloned()) {
            return Ok(prev);
        }
    }

    let _guard = InFlightGuard::acquire(caller)?;
    let involved = STATE.with(|s| {
        let st = s.borrow();
        let mut assets = valuation::active_xrc_assets(&st);
        if !assets.contains(&payout_asset) {
            assets.push(payout_asset);
        }
        if !assets.contains(&AssetKind::CkBtc) {
            assets.push(AssetKind::CkBtc);
        }
        assets
    });
    let _ = valuation::ensure_xrc_fresh_for(&involved).await;
    let _ = valuation::fetch_live_dex_snapshot().await?;
    let now_ns = ic_cdk::api::time();

    let tti_ledger = STATE.with(|s| {
        let st = s.borrow();
        ensure_not_paused(&st)?;
        if !valuation::xrc_fresh_for(&st, &involved, now_ns) {
            return Err(ProtocolError::OracleStaleOrUnavailable(
                "XRC cache stale; redemptions paused (T-44)".into(),
            ));
        }
        Ok::<_, ProtocolError>(st.config.tti_ledger)
    })?;

    let self_id = ic_cdk::api::canister_self();
    // Unique, short ledger memo: the full redemption id is longer than the 32-byte memo limit and
    // truncating it made retries look like duplicate transfers to the ledger.
    let memo_bytes = {
        let mut m = b"R:".to_vec();
        m.extend_from_slice(&tx_key.client_nonce.to_be_bytes());
        m.extend_from_slice(&caller.as_slice()[..caller.as_slice().len().min(8)]);
        m
    };

    // Pull user's TTI into non-burnable `RETURNED_TTI_VAULT` (`I-01`, `§16.5`)
    let pull_args = TransferFromArgs {
        spender_subaccount: None,
        from: Account {
            owner: caller,
            subaccount: None,
        },
        to: Account {
            owner: self_id,
            subaccount: Some(returned_tti_vault_subaccount()),
        },
        amount: amount.into(),
        fee: None,
        memo: Some(Memo::from(memo_bytes.clone())),
        created_at_time: Some(tx_key.client_created_at_ns),
    };
    match icrc2_transfer_from_outcome(tti_ledger, pull_args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {}
        CallOutcome::Rejected(msg) => {
            return Err(ProtocolError::LedgerError(format!(
                "TTI transfer_from rejected: {msg}"
            )));
        }
        CallOutcome::Unknown(msg) => {
            return Err(ProtocolError::Pending(format!(
                "TTI transfer_from unknown (retry with same nonce): {msg}"
            )));
        }
    }

    // Reserve Tier 1 free cash in RAM before any payout/burn `await` (`§16.5`)
    let (rate_usd, total_owed_ckbtc, mut owed_ckbtc, mut reserved_payouts, lending_enabled, cur_ep) =
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            let m = valuation::compute_metrics(&st, now_ns);
            let rate = m.r_redeem_usd_e8s;
            let owed_usd = mul_div_floor(rate, amount, E8S_PER_UNIT)?;
            let total_ckbtc = valuation::usd_to_asset_floor(&st, AssetKind::CkBtc, owed_usd)?;

            let c_before = st.config.c_active_e8s.max(amount);
            let basis_dec =
                mul_div_ceil(st.acquired_ckbtc_basis_e8s, amount, c_before).unwrap_or(0);
            st.acquired_ckbtc_basis_e8s = st.acquired_ckbtc_basis_e8s.saturating_sub(basis_dec);
            st.config.c_active_e8s = st.config.c_active_e8s.saturating_sub(amount);
            st.config.returned_tti_vault_e8s += amount;

            let mut remaining_ckbtc = total_ckbtc;
            let mut payouts: BTreeMap<AssetKind, u128> = BTreeMap::new();

            // Tier 1a: free `ckBTC` first
            let free_btc = a_free_of(&st, AssetKind::CkBtc);
            let take_btc = remaining_ckbtc.min(free_btc);
            if take_btc > 0 {
                *st.a_reserved.entry(AssetKind::CkBtc).or_insert(0) += take_btc;
                *payouts.entry(AssetKind::CkBtc).or_insert(0) += take_btc;
                remaining_ckbtc -= take_btc;
            }

            // Tier 1b: remaining non-ckBTC `A_free` assets if `ckBTC` exhausted
            if remaining_ckbtc > 0 {
                let rem_usd =
                    valuation::usd_value_floor(&st, AssetKind::CkBtc, remaining_ckbtc).unwrap_or(0);
                let mut rem_u = rem_usd;
                for asset in AssetKind::NON_TTI {
                    if asset == AssetKind::CkBtc || rem_u == 0 {
                        continue;
                    }
                    let free_a = a_free_of(&st, asset);
                    if free_a == 0 {
                        continue;
                    }
                    let want_a = valuation::usd_to_asset_floor(&st, asset, rem_u).unwrap_or(0);
                    let take_a = free_a.min(want_a);
                    if take_a > 0 {
                        let usd_taken = valuation::usd_value_floor(&st, asset, take_a).unwrap_or(0);
                        let btc_taken =
                            valuation::usd_to_asset_floor(&st, AssetKind::CkBtc, usd_taken)
                                .unwrap_or(0);
                        *st.a_reserved.entry(asset).or_insert(0) += take_a;
                        *payouts.entry(asset).or_insert(0) += take_a;
                        rem_u = rem_u.saturating_sub(usd_taken);
                        remaining_ckbtc = remaining_ckbtc.saturating_sub(btc_taken);
                    }
                }
            }

            let lend_on = st.config.lending_enabled;
            let ep = seizure::current_epoch(&st, now_ns);
            Ok::<_, ProtocolError>((rate, total_ckbtc, remaining_ckbtc, payouts, lend_on, ep))
        })?;

    // Tier 2 (Phase 3): burn Reserve IS sub-vaults strictly in priority order when A_free is exhausted
    if owed_ckbtc > 0 && lending_enabled {
        seizure::pop_expired_defaults_fifo_and_sync(cur_ep, 64).await;
        let _ = valuation::fetch_live_dex_snapshot().await;

        let tier2_plan = STATE.with(|s| {
            let mut st = s.borrow_mut();
            let m = valuation::compute_metrics(&st, ic_cdk::api::time());
            let per_is_ckbtc = m.non_tti_per_is_ckbtc_scaled;
            if per_is_ckbtc == 0 {
                return None;
            }
            let need_is = mul_div_ceil(owed_ckbtc, FEE_INDEX_SCALE, per_is_ckbtc).unwrap_or(0);
            let from_free = need_is.min(st.reserve_free_is.total_is);
            let from_borrower = (need_is - from_free).min(st.borrower_default_vault.total_is);
            let from_lender =
                (need_is - from_free - from_borrower).min(st.lender_recovery_vault.total_is);
            let total_burn = from_free + from_borrower + from_lender;
            if total_burn == 0 {
                return None;
            }
            // Debit vault totals BEFORE `await` (`§16.5`, records untouched -> σ falls O(1)!)
            st.reserve_free_is.total_is -= from_free;
            st.borrower_default_vault.total_is -= from_borrower;
            st.lender_recovery_vault.total_is -= from_lender;
            Some((
                from_free,
                from_borrower,
                from_lender,
                st.config.is_ledger,
                st.config.dex_core,
            ))
        });

        if let Some((from_free, from_borrower, from_lender, is_ledger, dex_id)) = tier2_plan {
            let legs = [
                (reserve_free_is_subaccount(), from_free, b'F'),
                (borrower_default_vault_subaccount(), from_borrower, b'B'),
                (lender_recovery_vault_subaccount(), from_lender, b'L'),
            ];

            for (sub, burn_amt, tag) in legs {
                if burn_amt == 0 {
                    continue;
                }
                let mut sub_memo = memo_bytes.clone();
                if sub_memo.len() < 31 {
                    sub_memo.push(tag);
                }

                let app_args = ApproveArgs {
                    from_subaccount: Some(sub),
                    spender: Account {
                        owner: dex_id,
                        subaccount: None,
                    },
                    amount: burn_amt.into(),
                    expected_allowance: None,
                    expires_at: None,
                    fee: Some(0u64.into()),
                    memo: Some(Memo::from(sub_memo.clone())),
                    created_at_time: Some(ic_cdk::api::time()),
                };
                let app_res = icrc2_approve_outcome(is_ledger, app_args).await;
                if !matches!(app_res, CallOutcome::Ok(_) | CallOutcome::Duplicate(_)) {
                    // Restore unburned leg
                    STATE.with(|s| {
                        let mut st = s.borrow_mut();
                        if tag == b'F' {
                            st.reserve_free_is.total_is += burn_amt;
                        } else if tag == b'B' {
                            st.borrower_default_vault.total_is += burn_amt;
                        } else {
                            st.lender_recovery_vault.total_is += burn_amt;
                        }
                    });
                    continue;
                }

                let burn_call = Call::bounded_wait(dex_id, "burn_reserve_is_in_kind")
                    .with_args(&(Some(sub), Nat::from(burn_amt), sub_memo))
                    .await;
                match burn_call {
                    Ok(r) => match r.candid::<Result<Vec<(AssetKind, Nat)>, ProtocolError>>() {
                        Ok(Ok(slices)) => {
                            STATE.with(|s| {
                                let mut st = s.borrow_mut();
                                let mut covered_usd = 0u128;
                                for (asset, amt_nat) in slices {
                                    let amt = nat_u128(&amt_nat);
                                    if amt == 0 {
                                        continue;
                                    }
                                    if asset == AssetKind::Tti {
                                        st.config.returned_tti_vault_e8s += amt;
                                        st.config.c_active_e8s =
                                            st.config.c_active_e8s.saturating_sub(amt);
                                    } else {
                                        *st.a_liquid.entry(asset).or_insert(0) += amt;
                                        let u = valuation::usd_value_floor(&st, asset, amt)
                                            .unwrap_or(0);
                                        covered_usd = covered_usd.saturating_add(u);
                                        let btc_eq =
                                            valuation::usd_to_asset_floor(&st, AssetKind::CkBtc, u)
                                                .unwrap_or(0);
                                        let pay_btc = btc_eq.min(owed_ckbtc);
                                        let reserve_asset_amt = if pay_btc == btc_eq {
                                            amt
                                        } else {
                                            let pay_u = valuation::usd_value_floor(
                                                &st,
                                                AssetKind::CkBtc,
                                                pay_btc,
                                            )
                                            .unwrap_or(0);
                                            valuation::usd_to_asset_floor(&st, asset, pay_u)
                                                .unwrap_or(0)
                                                .min(amt)
                                        };
                                        if reserve_asset_amt > 0 {
                                            *st.a_reserved.entry(asset).or_insert(0) +=
                                                reserve_asset_amt;
                                            *reserved_payouts.entry(asset).or_insert(0) +=
                                                reserve_asset_amt;
                                            owed_ckbtc = owed_ckbtc.saturating_sub(pay_btc);
                                        }
                                        if amt > reserve_asset_amt {
                                            conversion::enqueue_for_conversion(&mut st, asset);
                                        }
                                    }
                                }
                                let _ = covered_usd;
                            });
                        }
                        Ok(Err(_)) => {
                            STATE.with(|s| {
                                let mut st = s.borrow_mut();
                                if tag == b'F' {
                                    st.reserve_free_is.total_is += burn_amt;
                                } else if tag == b'B' {
                                    st.borrower_default_vault.total_is += burn_amt;
                                } else {
                                    st.lender_recovery_vault.total_is += burn_amt;
                                }
                            });
                        }
                        Err(_) => {
                            STATE.with(|s| {
                                s.borrow_mut().pending_burns.insert(
                                    format!("{rid}:{}", tag as char),
                                    PendingTier2Burn {
                                        rid: rid.clone(),
                                        from_free: if tag == b'F' { burn_amt } else { 0 },
                                        from_borrower: if tag == b'B' { burn_amt } else { 0 },
                                        from_lender: if tag == b'L' { burn_amt } else { 0 },
                                    },
                                );
                            });
                        }
                    },
                    Err(_) => {
                        STATE.with(|s| {
                            s.borrow_mut().pending_burns.insert(
                                format!("{rid}:{}", tag as char),
                                PendingTier2Burn {
                                    rid: rid.clone(),
                                    from_free: if tag == b'F' { burn_amt } else { 0 },
                                    from_borrower: if tag == b'B' { burn_amt } else { 0 },
                                    from_lender: if tag == b'L' { burn_amt } else { 0 },
                                },
                            );
                        });
                    }
                }
            }
        }
    }

    // Tier 3: FIFO redemption queue for any unpaid remainder
    let paid_ckbtc = total_owed_ckbtc.saturating_sub(owed_ckbtc);
    let receipt = RedemptionReceipt {
        id: rid.clone(),
        caller,
        tti_amount_e8s: amount,
        rate_usd_e8s: rate_usd,
        total_owed_ckbtc_e8s: total_owed_ckbtc,
        paid_ckbtc_e8s: paid_ckbtc,
        queued_ckbtc_e8s: owed_ckbtc,
        payout_asset,
        created_at_ns: now_ns,
    };

    STATE.with(|s| {
        let mut st = s.borrow_mut();
        if owed_ckbtc > 0 {
            st.redemption_queue.push_back(QueuedRedemption {
                id: rid.clone(),
                caller,
                payout_asset,
                remaining_ckbtc_e8s: owed_ckbtc,
                created_at_ns: now_ns,
            });
        }
        st.redemptions.insert(rid.clone(), receipt.clone());
    });

    // Release reserved payouts & dispatch transfers
    for (asset, amt) in reserved_payouts {
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            let resv = st.a_reserved.entry(asset).or_insert(0);
            *resv = resv.saturating_sub(amt);
            let liq = st.a_liquid.entry(asset).or_insert(0);
            *liq = liq.saturating_sub(amt);
        });
        if asset == AssetKind::CkBtc && payout_asset != AssetKind::CkBtc {
            dispatch_ckbtc_or_fx_payout(caller, amt, payout_asset, memo_bytes.clone()).await;
        } else {
            transfer_with_fee_buffer(caller, asset, amt, memo_bytes.clone()).await;
        }
    }

    store_tx_outcome(&tx_key, format!("redeem:{rid}"), total_owed_ckbtc, now_ns);
    emit_event(format!(
        "TTIRedeemed(id={rid}, caller={caller}, tti={amount}, paid_ckbtc={paid_ckbtc}, queued_ckbtc={owed_ckbtc})"
    ));
    Ok(receipt)
}

/// Settles queued Tier-3 FIFO redemptions as Reserve cash arrives (`§5.4`, `T-34`).
pub async fn process_redemption_queue(max_entries: u64) -> Result<u64, ProtocolError> {
    let mut settled_count = 0u64;
    let limit = max_entries.clamp(1, 50) as usize;

    for _ in 0..limit {
        let next_step = STATE.with(|s| {
            let mut st = s.borrow_mut();
            let Some(mut front) = st.redemption_queue.pop_front() else {
                return None;
            };
            let free_btc = a_free_of(&st, AssetKind::CkBtc);
            if free_btc == 0 {
                st.redemption_queue.push_front(front);
                return None;
            }
            let pay = free_btc.min(front.remaining_ckbtc_e8s);
            let liq = st.a_liquid.entry(AssetKind::CkBtc).or_insert(0);
            *liq = liq.saturating_sub(pay);
            front.remaining_ckbtc_e8s -= pay;
            let done = front.remaining_ckbtc_e8s == 0;
            if let Some(rec) = st.redemptions.get_mut(&front.id) {
                rec.paid_ckbtc_e8s += pay;
                rec.queued_ckbtc_e8s = front.remaining_ckbtc_e8s;
            }
            let rid = front.id.clone();
            let caller = front.caller;
            let target = front.payout_asset;
            if !done {
                st.redemption_queue.push_front(front);
            }
            Some((rid, caller, pay, target))
        });

        let Some((rid, caller, pay, target)) = next_step else {
            break;
        };
        let memo = rid.as_bytes()[..rid.len().min(32)].to_vec();
        dispatch_ckbtc_or_fx_payout(caller, pay, target, memo).await;
        settled_count += 1;
    }

    Ok(settled_count)
}

/// Retry claiming failed payouts, auction refunds, or guarantor recovery credits (`I-25`).
pub async fn retry_claim(caller: Principal, asset: AssetKind) -> Result<Nat, ProtocolError> {
    let _guard = InFlightGuard::acquire(caller)?;
    let (amt, ledger, fee) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        let amt = st.claimable.remove(&(caller, asset)).unwrap_or(0);
        if amt == 0 {
            return Err(ProtocolError::NotFound("no claimable balance".into()));
        }
        let ledger = asset_ledger(&st, asset)?;
        let fee = asset_fee(&st, asset);
        if amt <= fee {
            st.claimable.insert((caller, asset), amt);
            return Err(ProtocolError::BelowThreshold(
                "claimable below ledger transfer fee".into(),
            ));
        }
        Ok::<_, ProtocolError>((amt, ledger, fee))
    })?;

    let send_amt = amt - fee;
    let args = TransferArg {
        from_subaccount: None,
        to: Account {
            owner: caller,
            subaccount: None,
        },
        fee: Some(fee.into()),
        created_at_time: Some(ic_cdk::api::time()),
        memo: Some(Memo::from(b"RCLAIM".to_vec())),
        amount: send_amt.into(),
    };
    match icrc1_transfer_outcome(ledger, args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => Ok(send_amt.into()),
        CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
            STATE.with(|s| {
                *s.borrow_mut().claimable.entry((caller, asset)).or_insert(0) += amt;
            });
            Err(ProtocolError::LedgerError(format!(
                "retry_claim failed; balance restored: {msg}"
            )))
        }
    }
}

pub async fn fund_redemption_fee_buffer(
    caller: Principal,
    asset: AssetKind,
    amount: Nat,
) -> Result<(), ProtocolError> {
    if asset == AssetKind::Tti {
        return Err(ProtocolError::InvalidInput(
            "fee buffer must be funded in a non-TTI asset".into(),
        ));
    }
    let amt = nat_u128(&amount);
    if amt == 0 {
        return Err(ProtocolError::InvalidInput("amount must be > 0".into()));
    }
    let ledger = STATE.with(|s| {
        let st = s.borrow();
        ensure_not_paused(&st)?;
        asset_ledger(&st, asset)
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
        amount: amt.into(),
        fee: None,
        memo: Some(Memo::from(b"FEEBUF".to_vec())),
        created_at_time: Some(ic_cdk::api::time()),
    };
    match icrc2_transfer_from_outcome(ledger, pull_args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {
            STATE.with(|s| {
                *s.borrow_mut()
                    .redemption_fee_buffer
                    .entry(asset)
                    .or_insert(0) += amt;
            });
            emit_event(format!(
                "FeeBufferFunded(caller={caller}, asset={asset:?}, amt={amt})"
            ));
            Ok(())
        }
        CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => Err(ProtocolError::LedgerError(
            format!("fee buffer transfer_from failed: {msg}"),
        )),
    }
}

/// Disburses settled, unencumbered Reserve cash (`A_free`) for an approved Phase-3 loan (`I-22`, `I-33`).
#[allow(clippy::too_many_arguments)]
pub async fn disburse_loan_from_reserve(
    caller: Principal,
    loan_id: u64,
    borrower: Principal,
    asset: AssetKind,
    amount: Nat,
    principal_usd_e8s: Nat,
    tti_locked_e8s: Nat,
    enforce_headroom: bool,
) -> Result<Nat, ProtocolError> {
    if asset == AssetKind::Tti {
        return Err(ProtocolError::InvalidInput(
            "loans cannot be disbursed in TTI".into(),
        ));
    }
    let amt = nat_u128(&amount);
    let prin_usd = nat_u128(&principal_usd_e8s);
    let tti_locked = nat_u128(&tti_locked_e8s);
    if amt == 0 {
        return Err(ProtocolError::InvalidInput(
            "disbursement amount must be > 0".into(),
        ));
    }

    let _guard = InFlightGuard::acquire(borrower)?;
    let _ = valuation::ensure_xrc_fresh_for(&[asset, AssetKind::CkBtc]).await;
    let _ = valuation::fetch_live_dex_snapshot().await;
    let now_ns = ic_cdk::api::time();

    enum Plan {
        Direct,
        WithFx {
            direct_a: u128,
            shortfall_a: u128,
            btc_in: u128,
            btc_ledger: Principal,
            btc_fee: u128,
            dex_id: Principal,
        },
    }

    let plan = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        crate::state::ensure_lending_or_governance(&st, caller)?;
        if st.config.phase < tti_types::ProtocolPhase::Phase3Credit && !st.config.lending_enabled {
            return Err(ProtocolError::PhaseNotActive(
                "loan disbursement requires Phase 3 Credit".into(),
            ));
        }
        if !valuation::xrc_fresh_for(&st, &[asset, AssetKind::CkBtc], now_ns) {
            return Err(ProtocolError::OracleStaleOrUnavailable(
                "XRC stale for loan disbursement".into(),
            ));
        }
        if enforce_headroom {
            let headroom_usd = valuation::compute_new_loan_headroom_usd_e8s(&st, asset, now_ns);
            if prin_usd > headroom_usd {
                return Err(ProtocolError::LiquidityLimit(format!(
                    "requested USD {prin_usd} exceeds NewLoanHeadroom {headroom_usd}"
                )));
            }
        }

        let free_a = a_free_of(&st, asset);
        if free_a >= amt {
            let liq = st.a_liquid.entry(asset).or_insert(0);
            *liq = liq.saturating_sub(amt);
            let entry =
                st.locked_loan_tti
                    .entry(loan_id)
                    .or_insert(crate::state::LockedLoanTtiEntry {
                        loan_id,
                        tti_e8s: 0,
                        principal_usd_e8s: 0,
                    });
            entry.tti_e8s = entry.tti_e8s.saturating_add(tti_locked);
            entry.principal_usd_e8s = entry.principal_usd_e8s.saturating_add(prin_usd);
            return Ok::<_, ProtocolError>(Plan::Direct);
        }

        if asset == AssetKind::CkBtc {
            return Err(ProtocolError::LiquidityLimit(format!(
                "insufficient free ckBTC ({free_a} < {amt})"
            )));
        }

        // Treasury FX swap from free ckBTC (`I-33`)
        let shortfall_a = amt - free_a;
        let shortfall_usd = valuation::usd_value_ceil(&st, asset, shortfall_a)?;
        let btc_fair = valuation::usd_to_asset_ceil(&st, AssetKind::CkBtc, shortfall_usd)?;
        let slip = mul_div_ceil(
            btc_fair,
            st.config.max_conversion_slippage_bps,
            BPS_DENOMINATOR,
        )?;
        let btc_fee = asset_fee(&st, AssetKind::CkBtc);
        let btc_max = btc_fair
            .saturating_add(slip)
            .saturating_add(btc_fee.saturating_mul(2));
        let free_btc = a_free_of(&st, AssetKind::CkBtc);
        if free_btc < btc_max {
            return Err(ProtocolError::LiquidityLimit(format!(
                "insufficient free ckBTC for Treasury FX ({free_btc} < {btc_max})"
            )));
        }

        let btc_ledger = asset_ledger(&st, AssetKind::CkBtc)?;
        if free_a > 0 {
            let liq_a = st.a_liquid.entry(asset).or_insert(0);
            *liq_a = liq_a.saturating_sub(free_a);
            *st.a_reserved.entry(asset).or_insert(0) += free_a;
        }
        let liq_b = st.a_liquid.entry(AssetKind::CkBtc).or_insert(0);
        *liq_b = liq_b.saturating_sub(btc_max);
        *st.a_transit.entry(AssetKind::CkBtc).or_insert(0) += btc_max;

        Ok(Plan::WithFx {
            direct_a: free_a,
            shortfall_a,
            btc_in: btc_max,
            btc_ledger,
            btc_fee,
            dex_id: st.config.dex_core,
        })
    })?;

    let memo = format!("LOAN:{loan_id}").into_bytes();
    let total_send = match plan {
        Plan::Direct => amt,
        Plan::WithFx {
            direct_a,
            shortfall_a,
            btc_in,
            btc_ledger,
            btc_fee,
            dex_id,
        } => {
            // ICRC-2 charges the approve fee and the pull fee on top of the transferred amount.
            let swap_max = btc_in.saturating_sub(btc_fee.saturating_mul(2));
            let app_args = ApproveArgs {
                from_subaccount: None,
                spender: Account {
                    owner: dex_id,
                    subaccount: None,
                },
                // ICRC-2 bills the pull fee against the allowance, so approve `swap_max + btc_fee`.
                amount: swap_max.saturating_add(btc_fee).into(),
                expected_allowance: None,
                expires_at: None,
                fee: Some(btc_fee.into()),
                memo: Some(Memo::from(memo.clone())),
                created_at_time: Some(ic_cdk::api::time()),
            };
            let approved = matches!(
                icrc2_approve_outcome(btc_ledger, app_args).await,
                CallOutcome::Ok(_) | CallOutcome::Duplicate(_)
            );
            let mut fx_out = None;
            if approved {
                if let Ok(r) = Call::bounded_wait(dex_id, "reserve_swap_exact_out")
                    .with_args(&(
                        AssetKind::CkBtc,
                        Nat::from(swap_max),
                        asset,
                        Nat::from(shortfall_a),
                        memo.clone(),
                    ))
                    .await
                {
                    if let Ok(Ok((gross_in_nat, exact_out_nat))) =
                        r.candid::<Result<(Nat, Nat), ProtocolError>>()
                    {
                        fx_out = Some((nat_u128(&gross_in_nat), nat_u128(&exact_out_nat)));
                    }
                }
            }

            let Some((gross_in, exact_out)) = fx_out else {
                STATE.with(|s| {
                    let mut st = s.borrow_mut();
                    let tr = st.a_transit.entry(AssetKind::CkBtc).or_insert(0);
                    *tr = tr.saturating_sub(btc_in);
                    *st.a_liquid.entry(AssetKind::CkBtc).or_insert(0) += btc_in;
                    if direct_a > 0 {
                        let resv = st.a_reserved.entry(asset).or_insert(0);
                        *resv = resv.saturating_sub(direct_a);
                        *st.a_liquid.entry(asset).or_insert(0) += direct_a;
                    }
                });
                return Err(ProtocolError::LiquidityLimit(
                    "Treasury FX swap for loan disbursement failed".into(),
                ));
            };

            STATE.with(|s| {
                let mut st = s.borrow_mut();
                let tr = st.a_transit.entry(AssetKind::CkBtc).or_insert(0);
                *tr = tr.saturating_sub(btc_in);
                let unspent_btc = swap_max.saturating_sub(gross_in);
                if unspent_btc > 0 {
                    *st.a_liquid.entry(AssetKind::CkBtc).or_insert(0) += unspent_btc;
                }
                if direct_a > 0 {
                    let resv = st.a_reserved.entry(asset).or_insert(0);
                    *resv = resv.saturating_sub(direct_a);
                }
                let entry =
                    st.locked_loan_tti
                        .entry(loan_id)
                        .or_insert(crate::state::LockedLoanTtiEntry {
                            loan_id,
                            tti_e8s: 0,
                            principal_usd_e8s: 0,
                        });
                entry.tti_e8s = entry.tti_e8s.saturating_add(tti_locked);
                entry.principal_usd_e8s = entry.principal_usd_e8s.saturating_add(prin_usd);
            });
            direct_a.saturating_add(exact_out)
        }
    };

    transfer_with_fee_buffer(borrower, asset, total_send, memo).await;
    emit_event(format!(
        "LoanDisbursedFromReserve(loan_id={loan_id}, borrower={borrower}, asset={asset:?}, amt={total_send})"
    ));
    Ok(total_send.into())
}

/// Credits loan principal & Reserve interest share back to `A_liquid` (`§10.4`, `I-22`).
pub fn credit_loan_repayment_to_reserve(
    caller: Principal,
    loan_id: u64,
    asset: AssetKind,
    amount: Nat,
    new_tti_locked_e8s: Nat,
    new_principal_usd_e8s: Nat,
    active: bool,
) -> Result<(), ProtocolError> {
    if asset == AssetKind::Tti {
        return Err(ProtocolError::InvalidInput(
            "loan repayment cash cannot be TTI".into(),
        ));
    }
    let amt = nat_u128(&amount);
    let tti_locked = nat_u128(&new_tti_locked_e8s);
    let prin_usd = nat_u128(&new_principal_usd_e8s);
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        crate::state::ensure_lending_or_governance(&st, caller)?;
        if amt > 0 {
            *st.a_liquid.entry(asset).or_insert(0) += amt;
            conversion::enqueue_for_conversion(&mut st, asset);
        }
        if active {
            st.locked_loan_tti.insert(
                loan_id,
                crate::state::LockedLoanTtiEntry {
                    loan_id,
                    tti_e8s: tti_locked,
                    principal_usd_e8s: prin_usd,
                },
            );
        } else {
            st.locked_loan_tti.remove(&loan_id);
        }
        emit_event(format!(
            "LoanRepaymentCredited(loan_id={loan_id}, asset={asset:?}, amt={amt}, active={active})"
        ));
        Ok(())
    })
}
