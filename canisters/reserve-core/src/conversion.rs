use candid::{CandidType, Nat, Principal};
use ic_cdk::call::Call;
use icrc_ledger_types::icrc1::account::Account;
use icrc_ledger_types::icrc1::transfer::Memo;
use icrc_ledger_types::icrc2::approve::ApproveArgs;
use serde::{Deserialize, Serialize};
use tti_ic::{icrc2_approve_outcome, CallOutcome};
use tti_math::{mul_div_ceil, mul_div_floor, BPS_DENOMINATOR, SWAP_FEE_BPS};
use tti_types::{AssetKind, PoolPair, ProtocolError, QuarantineStatus};

use crate::state::{
    a_free_of, asset_fee, asset_ledger, emit_event, ensure_not_paused, ReserveState, STATE,
};
use crate::valuation;

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ConversionQueueEntryView {
    pub asset: AssetKind,
    pub a_liquid: Nat,
    pub a_free: Nat,
    pub a_transit: Nat,
    pub usd_value_e8s: Nat,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ConversionRunResult {
    pub asset: AssetKind,
    pub slice_in: Nat,
    pub ckbtc_out: Option<Nat>,
    pub deferred_reason: Option<String>,
}

struct ConversionFlagGuard;
impl Drop for ConversionFlagGuard {
    fn drop(&mut self) {
        STATE.with(|s| {
            s.borrow_mut().conversion_in_flight = false;
        });
    }
}

pub fn enqueue_for_conversion(st: &mut ReserveState, asset: AssetKind) {
    if asset != AssetKind::CkBtc && asset != AssetKind::Tti {
        st.conversion_queue.insert(asset);
    }
}

pub fn get_conversion_queue() -> Vec<ConversionQueueEntryView> {
    STATE.with(|s| {
        let st = s.borrow();
        st.conversion_queue
            .iter()
            .map(|asset| {
                let liq = st.a_liquid.get(asset).copied().unwrap_or(0);
                let free = a_free_of(&st, *asset);
                let transit = st.a_transit.get(asset).copied().unwrap_or(0);
                let usd = valuation::usd_value_floor(&st, *asset, liq + transit).unwrap_or(0);
                ConversionQueueEntryView {
                    asset: *asset,
                    a_liquid: liq.into(),
                    a_free: free.into(),
                    a_transit: transit.into(),
                    usd_value_e8s: usd.into(),
                }
            })
            .collect()
    })
}

/// Deferred Conversion Queue execution (`§5.2b`, `§16.4`, `T-48`, `T-57`, `T-58`).
/// Converts at most one slice per queued asset per epoch into `ckBTC` via `dex-core`.
pub async fn run_deferred_conversion() -> Result<Vec<ConversionRunResult>, ProtocolError> {
    let has_queue = STATE.with(|s| !s.borrow().conversion_queue.is_empty());
    if !has_queue {
        return Ok(Vec::new());
    }
    let mut involved: Vec<AssetKind> =
        STATE.with(|s| s.borrow().conversion_queue.iter().copied().collect());
    if !involved.contains(&AssetKind::CkBtc) {
        involved.push(AssetKind::CkBtc);
    }
    let _ = valuation::ensure_xrc_fresh_for(&involved).await;
    let now_ns = ic_cdk::api::time();
    let _ = valuation::fetch_live_dex_snapshot().await;

    let (can_run, queue, dex_id, max_impact_bps, slippage_bps, epoch_idx) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        if st.config.paused || st.conversion_in_flight {
            return (
                false,
                Vec::new(),
                Principal::anonymous(),
                100u128,
                150u128,
                0u64,
            );
        }
        if !valuation::xrc_fresh_for(&st, &involved, now_ns) {
            return (
                false,
                Vec::new(),
                Principal::anonymous(),
                100u128,
                150u128,
                0u64,
            );
        }
        st.conversion_in_flight = true;
        let q: Vec<AssetKind> = st.conversion_queue.iter().copied().collect();
        let ep = if st.config.epoch_duration_ns > 0 {
            now_ns.saturating_sub(st.config.epoch_start_ns) / st.config.epoch_duration_ns
        } else {
            0
        };
        (
            true,
            q,
            st.config.dex_core,
            st.config.max_deferred_slice_impact_bps,
            st.config.max_conversion_slippage_bps,
            ep,
        )
    });

    if !can_run {
        return Ok(Vec::new());
    }
    let _guard = ConversionFlagGuard;
    let mut results = Vec::new();

    for asset in queue {
        if asset == AssetKind::CkBtc || asset == AssetKind::Tti {
            STATE.with(|s| {
                s.borrow_mut().conversion_queue.remove(&asset);
            });
            continue;
        }

        let (free_amt, ledger_in, fee_in) = STATE.with(|s| {
            let st = s.borrow();
            let free = a_free_of(&st, asset);
            let lin = asset_ledger(&st, asset).ok();
            let fin = asset_fee(&st, asset);
            (free, lin, fin)
        });
        if free_amt <= fee_in || ledger_in.is_none() {
            if free_amt == 0 {
                STATE.with(|s| {
                    s.borrow_mut().conversion_queue.remove(&asset);
                });
            }
            continue;
        }
        let ledger_in = ledger_in.unwrap();

        // Query dex-core for max slice within `max_deferred_slice_impact_bps`
        let slice_res = Call::bounded_wait(dex_id, "quote_max_conversion_slice")
            .with_args(&(asset, max_impact_bps as u64))
            .await;
        let max_slice: u128 = match slice_res {
            Ok(r) => match r.candid::<Result<(Nat, Nat), ProtocolError>>() {
                Ok(Ok((s, _))) => s.0.try_into().unwrap_or(0),
                _ => 0,
            },
            Err(_) => 0,
        };
        let slice = free_amt.min(max_slice);
        if slice <= fee_in {
            results.push(ConversionRunResult {
                asset,
                slice_in: 0u64.into(),
                ckbtc_out: None,
                deferred_reason: Some("no internal healthy route or depth too small".into()),
            });
            continue;
        }

        // ICRC-2 charges the approve fee and the pull fee on top of the transferred amount.
        let pull_amt = slice.saturating_sub(fee_in.saturating_mul(2));
        if pull_amt == 0 {
            continue;
        }

        // The deferred queue converts in impact-bounded slices, so its floor is the current Core-pool
        // spot (not the XRC fair value): cumulative slicing would otherwise breach the XRC guard
        // before the queue could drain. Fall back to the XRC floor when there is no direct pair.
        let min_out = STATE.with(|s| {
            let st = s.borrow();
            if let Some(spot_out) = spot_expected_out(&st, asset, pull_amt) {
                return mul_div_floor(
                    spot_out,
                    BPS_DENOMINATOR.saturating_sub(slippage_bps),
                    BPS_DENOMINATOR,
                );
            }
            let slice_usd = valuation::usd_value_floor(&st, asset, pull_amt)?;
            let xrc_ckbtc = valuation::usd_to_asset_floor(&st, AssetKind::CkBtc, slice_usd)?;
            mul_div_floor(
                xrc_ckbtc,
                BPS_DENOMINATOR.saturating_sub(slippage_bps),
                BPS_DENOMINATOR,
            )
        })?;

        // Debit before await (`§16.4` line 1142): A_liquid -> A_transit so `b` stays flat during `await`
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            let liq = st.a_liquid.entry(asset).or_insert(0);
            *liq = liq.saturating_sub(slice);
            *st.a_transit.entry(asset).or_insert(0) += slice;
        });

        let memo_str = format!("CONV:{asset:?}:{epoch_idx}");
        let memo_bytes = memo_str.as_bytes()[..memo_str.len().min(32)].to_vec();

        // Approve dex-core to pull `pull_amt`
        let approve_args = ApproveArgs {
            from_subaccount: None,
            spender: Account {
                owner: dex_id,
                subaccount: None,
            },
            // ICRC-2 bills the pull fee against the allowance, so approve `pull_amt + fee`.
            amount: pull_amt.saturating_add(fee_in).into(),
            expected_allowance: None,
            expires_at: None,
            fee: Some(fee_in.into()),
            memo: Some(Memo::from(memo_bytes.clone())),
            created_at_time: Some(ic_cdk::api::time()),
        };

        let approve_ok = match icrc2_approve_outcome(ledger_in, approve_args).await {
            CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => true,
            CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
                STATE.with(|s| {
                    let mut st = s.borrow_mut();
                    let tr = st.a_transit.entry(asset).or_insert(0);
                    *tr = tr.saturating_sub(slice);
                    *st.a_liquid.entry(asset).or_insert(0) += slice;
                });
                emit_event(format!(
                    "ReserveConversionDeferred({asset:?}, slice={slice}, approve_err={msg})"
                ));
                results.push(ConversionRunResult {
                    asset,
                    slice_in: slice.into(),
                    ckbtc_out: None,
                    deferred_reason: Some(msg),
                });
                false
            }
        };
        if !approve_ok {
            continue;
        }

        let swap_call = Call::bounded_wait(dex_id, "reserve_swap_exact_in")
            .with_args(&(
                asset,
                Nat::from(pull_amt),
                AssetKind::CkBtc,
                Nat::from(min_out),
                max_impact_bps as u64,
                memo_bytes,
            ))
            .await;

        let swap_res: Result<u128, String> = match swap_call {
            Ok(r) => match r.candid::<Result<Nat, ProtocolError>>() {
                Ok(Ok(out_nat)) => Ok(out_nat.0.try_into().unwrap_or(0)),
                Ok(Err(e)) => Err(format!("{e:?}")),
                Err(e) => Err(format!("decode failed: {e}")),
            },
            Err(e) => Err(format!("call failed: {e}")),
        };

        match swap_res {
            Ok(out_ckbtc) => {
                STATE.with(|s| {
                    let mut st = s.borrow_mut();
                    let tr = st.a_transit.entry(asset).or_insert(0);
                    *tr = tr.saturating_sub(slice);
                    *st.a_liquid.entry(AssetKind::CkBtc).or_insert(0) += out_ckbtc;
                    if a_free_of(&st, asset) <= fee_in {
                        st.conversion_queue.remove(&asset);
                    }
                });
                emit_event(format!(
                    "ReserveConversionExecuted({asset:?}, slice={slice}, ckbtc_out={out_ckbtc})"
                ));
                results.push(ConversionRunResult {
                    asset,
                    slice_in: slice.into(),
                    ckbtc_out: Some(out_ckbtc.into()),
                    deferred_reason: None,
                });
            }
            Err(reason) => {
                STATE.with(|s| {
                    let mut st = s.borrow_mut();
                    let tr = st.a_transit.entry(asset).or_insert(0);
                    *tr = tr.saturating_sub(slice);
                    // Round-trip costs three ledger fees: approve, pull, and the dex refund transfer.
                    *st.a_liquid.entry(asset).or_insert(0) +=
                        slice.saturating_sub(fee_in.saturating_mul(3));
                });
                emit_event(format!(
                    "ReserveConversionDeferred({asset:?}, slice={slice}, reason={reason})"
                ));
                results.push(ConversionRunResult {
                    asset,
                    slice_in: slice.into(),
                    ckbtc_out: None,
                    deferred_reason: Some(reason),
                });
            }
        }
    }

    Ok(results)
}

/// Spot `ckBTC` output for `amount_in` of `asset` through the direct healthy Core pair.
fn spot_expected_out(st: &ReserveState, asset: AssetKind, amount_in: u128) -> Option<u128> {
    let (snap, _) = st.last_dex_snapshot.as_ref()?;
    let pair = PoolPair::canonical(asset, AssetKind::CkBtc).ok()?;
    let pool = snap
        .pools
        .iter()
        .find(|p| p.pair == pair && p.quarantine == QuarantineStatus::Healthy)?;
    let (res_in_nat, res_out_nat) = if pair.asset_a == asset {
        (pool.reserve_a.clone(), pool.reserve_b.clone())
    } else {
        (pool.reserve_b.clone(), pool.reserve_a.clone())
    };
    let res_in: u128 = res_in_nat.0.try_into().ok()?;
    let res_out: u128 = res_out_nat.0.try_into().ok()?;
    let fee = mul_div_ceil(amount_in, SWAP_FEE_BPS, BPS_DENOMINATOR).ok()?;
    let net_in = amount_in.saturating_sub(fee);
    let denom = res_in.checked_add(net_in)?;
    if denom == 0 || net_in == 0 {
        return None;
    }
    mul_div_floor(res_out, net_in, denom).ok()
}

pub fn governance_toggle_auto_convert(
    caller: Principal,
    enabled: bool,
) -> Result<(), ProtocolError> {
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        crate::state::ensure_governance(&st, caller)?;
        ensure_not_paused(&st)?;
        st.config.auto_convert_mint_reserve_to_ckbtc = enabled;
        Ok(())
    })
}
