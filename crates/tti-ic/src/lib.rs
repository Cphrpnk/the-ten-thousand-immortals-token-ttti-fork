//! Typed async IC canister client helpers for ICRC-1/2/3 ledgers and XRC.

use candid::{Nat, Principal};
use ic_cdk::call::{Call, CallFailed, RejectCode};
use icrc_ledger_types::icrc::generic_value::ICRC3Value;
use icrc_ledger_types::icrc1::account::Account;
use icrc_ledger_types::icrc1::transfer::{BlockIndex, TransferArg, TransferError};
use icrc_ledger_types::icrc2::approve::{ApproveArgs, ApproveError};
use icrc_ledger_types::icrc2::transfer_from::{TransferFromArgs, TransferFromError};
use icrc_ledger_types::icrc3::blocks::{BlockWithId, GetBlocksRequest, GetBlocksResult};
use tti_types::{
    GetExchangeRateRequest, GetExchangeRateResult, ProtocolError, XrcAsset, XrcAssetClass,
};

/// Distinguishes definitive rejections (target did NOT mutate) from unknown outcomes
/// where ledger deduplication (`memo` + `created_at_time`) must resolve state (`I-25`).
#[derive(Clone, Debug)]
pub enum CallOutcome<T> {
    Ok(T),
    Duplicate(BlockIndex),
    Rejected(String),
    Unknown(String),
}

pub fn reject_code_is_definitive(
    code: &Result<RejectCode, ic_cdk::call::UnrecognizedRejectCode>,
) -> bool {
    !matches!(code, Ok(RejectCode::SysUnknown) | Err(_))
}

fn classify_call_err(context: &str, err: CallFailed) -> (bool, String) {
    match err {
        CallFailed::CallRejected(rej) => {
            let code = rej.reject_code();
            let definitive_reject = reject_code_is_definitive(&code);
            (
                definitive_reject,
                format!(
                    "{context} rejected ({:?}): {}",
                    code,
                    rej.reject_message()
                ),
            )
        }
        other => (
            false,
            format!("{context} unknown/transport failure: {other}"),
        ),
    }
}

pub async fn icrc1_balance_of(ledger: Principal, account: Account) -> Result<Nat, ProtocolError> {
    let res = Call::bounded_wait(ledger, "icrc1_balance_of")
        .with_arg(account)
        .await
        .map_err(|e| ProtocolError::LedgerError(format!("icrc1_balance_of call failed: {e}")))?;
    res.candid::<Nat>()
        .map_err(|e| ProtocolError::LedgerError(format!("icrc1_balance_of decode failed: {e}")))
}

pub async fn icrc1_fee(ledger: Principal) -> Result<Nat, ProtocolError> {
    let res = Call::bounded_wait(ledger, "icrc1_fee")
        .await
        .map_err(|e| ProtocolError::LedgerError(format!("icrc1_fee call failed: {e}")))?;
    res.candid::<Nat>()
        .map_err(|e| ProtocolError::LedgerError(format!("icrc1_fee decode failed: {e}")))
}

pub async fn icrc1_decimals(ledger: Principal) -> Result<u8, ProtocolError> {
    let res = Call::bounded_wait(ledger, "icrc1_decimals")
        .await
        .map_err(|e| ProtocolError::LedgerError(format!("icrc1_decimals call failed: {e}")))?;
    res.candid::<u8>()
        .map_err(|e| ProtocolError::LedgerError(format!("icrc1_decimals decode failed: {e}")))
}

pub async fn icrc1_minting_account(ledger: Principal) -> Result<Option<Account>, ProtocolError> {
    let res = Call::bounded_wait(ledger, "icrc1_minting_account")
        .await
        .map_err(|e| {
            ProtocolError::LedgerError(format!("icrc1_minting_account call failed: {e}"))
        })?;
    res.candid::<Option<Account>>().map_err(|e| {
        ProtocolError::LedgerError(format!("icrc1_minting_account decode failed: {e}"))
    })
}

pub async fn icrc1_transfer(
    ledger: Principal,
    args: TransferArg,
) -> Result<BlockIndex, ProtocolError> {
    let res = Call::bounded_wait(ledger, "icrc1_transfer")
        .with_arg(args)
        .await
        .map_err(|e| ProtocolError::LedgerError(format!("icrc1_transfer call failed: {e}")))?;
    let out = res
        .candid::<Result<BlockIndex, TransferError>>()
        .map_err(|e| ProtocolError::LedgerError(format!("icrc1_transfer decode failed: {e}")))?;
    match out {
        Ok(idx) => Ok(idx),
        Err(TransferError::Duplicate { duplicate_of }) => Ok(duplicate_of),
        Err(e) => Err(ProtocolError::LedgerError(format!(
            "icrc1_transfer rejected: {e:?}"
        ))),
    }
}

/// Outcome-aware `icrc1_transfer` preserving definitive reject vs unknown (`I-25`).
pub async fn icrc1_transfer_outcome(
    ledger: Principal,
    args: TransferArg,
) -> CallOutcome<BlockIndex> {
    let res = match Call::bounded_wait(ledger, "icrc1_transfer")
        .with_arg(args)
        .await
    {
        Ok(r) => r,
        Err(e) => {
            let (definitive_reject, msg) = classify_call_err("icrc1_transfer", e);
            return if definitive_reject {
                CallOutcome::Rejected(msg)
            } else {
                CallOutcome::Unknown(msg)
            };
        }
    };
    match res.candid::<Result<BlockIndex, TransferError>>() {
        Ok(Ok(idx)) => CallOutcome::Ok(idx),
        Ok(Err(TransferError::Duplicate { duplicate_of })) => CallOutcome::Duplicate(duplicate_of),
        Ok(Err(e)) => CallOutcome::Rejected(format!("icrc1_transfer rejected: {e:?}")),
        Err(e) => CallOutcome::Unknown(format!("icrc1_transfer decode failed: {e}")),
    }
}

pub async fn icrc2_approve(
    ledger: Principal,
    args: ApproveArgs,
) -> Result<BlockIndex, ProtocolError> {
    let res = Call::bounded_wait(ledger, "icrc2_approve")
        .with_arg(args)
        .await
        .map_err(|e| ProtocolError::LedgerError(format!("icrc2_approve call failed: {e}")))?;
    let out = res
        .candid::<Result<BlockIndex, ApproveError>>()
        .map_err(|e| ProtocolError::LedgerError(format!("icrc2_approve decode failed: {e}")))?;
    match out {
        Ok(idx) => Ok(idx),
        Err(ApproveError::Duplicate { duplicate_of }) => Ok(duplicate_of),
        Err(e) => Err(ProtocolError::LedgerError(format!(
            "icrc2_approve rejected: {e:?}"
        ))),
    }
}

/// Outcome-aware `icrc2_approve` preserving definitive reject vs unknown (`I-25`).
pub async fn icrc2_approve_outcome(
    ledger: Principal,
    args: ApproveArgs,
) -> CallOutcome<BlockIndex> {
    let res = match Call::bounded_wait(ledger, "icrc2_approve")
        .with_arg(args)
        .await
    {
        Ok(r) => r,
        Err(e) => {
            let (definitive_reject, msg) = classify_call_err("icrc2_approve", e);
            return if definitive_reject {
                CallOutcome::Rejected(msg)
            } else {
                CallOutcome::Unknown(msg)
            };
        }
    };
    match res.candid::<Result<BlockIndex, ApproveError>>() {
        Ok(Ok(idx)) => CallOutcome::Ok(idx),
        Ok(Err(ApproveError::Duplicate { duplicate_of })) => CallOutcome::Duplicate(duplicate_of),
        Ok(Err(e)) => CallOutcome::Rejected(format!("icrc2_approve rejected: {e:?}")),
        Err(e) => CallOutcome::Unknown(format!("icrc2_approve decode failed: {e}")),
    }
}

pub async fn icrc2_transfer_from(
    ledger: Principal,
    args: TransferFromArgs,
) -> Result<BlockIndex, ProtocolError> {
    let res = Call::bounded_wait(ledger, "icrc2_transfer_from")
        .with_arg(args)
        .await
        .map_err(|e| ProtocolError::LedgerError(format!("icrc2_transfer_from call failed: {e}")))?;
    let out = res
        .candid::<Result<BlockIndex, TransferFromError>>()
        .map_err(|e| {
            ProtocolError::LedgerError(format!("icrc2_transfer_from decode failed: {e}"))
        })?;
    match out {
        Ok(idx) => Ok(idx),
        Err(TransferFromError::Duplicate { duplicate_of }) => Ok(duplicate_of),
        Err(e) => Err(ProtocolError::LedgerError(format!(
            "icrc2_transfer_from rejected: {e:?}"
        ))),
    }
}

/// Outcome-aware `icrc2_transfer_from` distinguishing rejected vs unknown (`I-25`).
pub async fn icrc2_transfer_from_outcome(
    ledger: Principal,
    args: TransferFromArgs,
) -> CallOutcome<BlockIndex> {
    let res = match Call::bounded_wait(ledger, "icrc2_transfer_from")
        .with_arg(args)
        .await
    {
        Ok(r) => r,
        Err(e) => {
            let (definitive_reject, msg) = classify_call_err("icrc2_transfer_from", e);
            return if definitive_reject {
                CallOutcome::Rejected(msg)
            } else {
                CallOutcome::Unknown(msg)
            };
        }
    };
    match res.candid::<Result<BlockIndex, TransferFromError>>() {
        Ok(Ok(idx)) => CallOutcome::Ok(idx),
        Ok(Err(TransferFromError::Duplicate { duplicate_of })) => {
            CallOutcome::Duplicate(duplicate_of)
        }
        Ok(Err(e)) => CallOutcome::Rejected(format!("icrc2_transfer_from rejected: {e:?}")),
        Err(e) => CallOutcome::Unknown(format!("icrc2_transfer_from decode failed: {e}")),
    }
}

/// Fetches ICRC-3 blocks starting at `start` (up to `length`) including archived ranges.
pub async fn icrc3_get_blocks_full(
    ledger: Principal,
    start: u64,
    length: u64,
) -> Result<(u64, Vec<BlockWithId>), ProtocolError> {
    let req = vec![GetBlocksRequest {
        start: start.into(),
        length: length.into(),
    }];
    let res = Call::bounded_wait(ledger, "icrc3_get_blocks")
        .with_arg(req)
        .await
        .map_err(|e| ProtocolError::LedgerError(format!("icrc3_get_blocks call failed: {e}")))?;
    let parsed = res
        .candid::<GetBlocksResult>()
        .map_err(|e| ProtocolError::LedgerError(format!("icrc3_get_blocks decode failed: {e}")))?;
    let log_length: u64 = parsed
        .log_length
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("log_length exceeds u64".into()))?;
    let mut all_blocks = Vec::new();
    for arch in parsed.archived_blocks {
        let can_id = arch.callback.canister_id;
        let method = arch.callback.method.clone();
        let a_res = Call::bounded_wait(can_id, &method)
            .with_arg(arch.args)
            .await
            .map_err(|e| ProtocolError::LedgerError(format!("archive fetch failed: {e}")))?;
        let a_parsed = a_res
            .candid::<GetBlocksResult>()
            .map_err(|e| ProtocolError::LedgerError(format!("archive decode failed: {e}")))?;
        all_blocks.extend(a_parsed.blocks);
    }
    all_blocks.extend(parsed.blocks);
    all_blocks.sort_by(|a, b| a.id.cmp(&b.id));
    Ok((log_length, all_blocks))
}

/// Helper to query XRC USD price normalized to 8 decimals.
pub async fn xrc_get_usd_rate_e8s(
    xrc: Principal,
    base_symbol: &str,
) -> Result<(u128, u64), ProtocolError> {
    let req = GetExchangeRateRequest {
        base_asset: XrcAsset {
            symbol: base_symbol.to_string(),
            class: XrcAssetClass::Cryptocurrency,
        },
        quote_asset: XrcAsset {
            symbol: "USD".to_string(),
            class: XrcAssetClass::FiatCurrency,
        },
        timestamp: None,
    };
    let res = Call::bounded_wait(xrc, "get_exchange_rate")
        .with_arg(req)
        .with_cycles(1_000_000_000)
        .await
        .map_err(|e| {
            ProtocolError::OracleStaleOrUnavailable(format!("xrc get_exchange_rate failed: {e}"))
        })?;
    let parsed = res
        .candid::<GetExchangeRateResult>()
        .map_err(|e| ProtocolError::OracleStaleOrUnavailable(format!("xrc decode failed: {e}")))?;
    match parsed {
        GetExchangeRateResult::Ok(rate) => {
            let dec = rate.metadata.decimals;
            let raw = rate.rate as u128;
            let norm = if dec == 8 {
                raw
            } else if dec < 8 {
                raw * 10u128.pow(8 - dec)
            } else {
                raw / 10u128.pow(dec - 8)
            };
            Ok((norm, rate.timestamp))
        }
        GetExchangeRateResult::Err(err) => Err(ProtocolError::OracleStaleOrUnavailable(format!(
            "xrc returned error for {base_symbol}/USD: {err:?}"
        ))),
    }
}

/// Extracts an `Account` (`owner` + optional 32-byte `subaccount`) from an ICRC-3 `ICRC3Value` Array.
pub fn parse_icrc3_account(val: &ICRC3Value) -> Option<Account> {
    let arr = match val {
        ICRC3Value::Array(a) => a,
        _ => return None,
    };
    let owner = match arr.first()? {
        ICRC3Value::Blob(b) => Principal::try_from_slice(b.as_slice()).ok()?,
        _ => return None,
    };
    let subaccount = match arr.get(1) {
        Some(ICRC3Value::Blob(b)) if b.len() == 32 => {
            let mut s = [0u8; 32];
            s.copy_from_slice(b.as_slice());
            Some(s)
        }
        _ => None,
    };
    Some(Account { owner, subaccount })
}

pub fn icrc3_nat(val: &ICRC3Value) -> Option<u128> {
    match val {
        ICRC3Value::Nat(n) => n.0.clone().try_into().ok(),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sys_unknown_is_not_definitive_reject_i25() {
        assert!(!reject_code_is_definitive(&Ok(RejectCode::SysUnknown)));
        assert!(reject_code_is_definitive(&Ok(RejectCode::CanisterReject)));
        assert!(reject_code_is_definitive(&Ok(RejectCode::CanisterError)));
        assert!(reject_code_is_definitive(&Ok(RejectCode::DestinationInvalid)));
        assert!(reject_code_is_definitive(&Ok(RejectCode::SysFatal)));
    }
}
