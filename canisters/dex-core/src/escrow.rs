use candid::{Nat, Principal};
use icrc_ledger_types::icrc1::account::Account;
use icrc_ledger_types::icrc1::transfer::{Memo, TransferArg};
use icrc_ledger_types::icrc2::transfer_from::TransferFromArgs;
use tti_ic::{icrc1_transfer_outcome, icrc2_transfer_from_outcome, CallOutcome};
use tti_types::{
    tagged_principal_subaccount, AssetKind, ClientTxKey, EscrowAsset, EscrowBalance,
    ObligationLockKey, ProtocolError,
};

use crate::state::{
    asset_ledger, check_or_record_tx_key, emit_event, ensure_not_paused, store_tx_outcome,
    AccountKey, DexState, InFlightGuard, ObligationLockRecord, STATE,
};

pub fn balance_of(owner: Principal, asset: AssetKind) -> EscrowBalance {
    STATE.with(|s| {
        s.borrow()
            .escrow
            .get(&(owner, asset))
            .cloned()
            .unwrap_or_default()
    })
}

pub fn available_u128(
    st: &DexState,
    owner: Principal,
    asset: AssetKind,
) -> Result<u128, ProtocolError> {
    let bal = st.escrow.get(&(owner, asset)).cloned().unwrap_or_default();
    bal.available
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("available exceeds u128".into()))
}

#[allow(dead_code)]
pub fn locked_u128(
    st: &DexState,
    owner: Principal,
    asset: AssetKind,
) -> Result<u128, ProtocolError> {
    let bal = st.escrow.get(&(owner, asset)).cloned().unwrap_or_default();
    bal.locked
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("locked exceeds u128".into()))
}

pub fn credit_available(
    st: &mut DexState,
    owner: Principal,
    asset: AssetKind,
    amount: u128,
) -> Result<(), ProtocolError> {
    if amount == 0 {
        return Ok(());
    }
    let entry = st.escrow.entry((owner, asset)).or_default();
    let cur: u128 = entry
        .available
        .0
        .clone()
        .try_into()
        .map_err(|_| ProtocolError::Overflow("escrow available overflow".into()))?;
    let next = cur
        .checked_add(amount)
        .ok_or_else(|| ProtocolError::Overflow("escrow available add overflow".into()))?;
    entry.available = next.into();
    Ok(())
}

pub fn debit_available(
    st: &mut DexState,
    owner: Principal,
    asset: AssetKind,
    amount: u128,
) -> Result<(), ProtocolError> {
    if amount == 0 {
        return Ok(());
    }
    let entry = st.escrow.entry((owner, asset)).or_default();
    let cur: u128 = entry
        .available
        .0
        .clone()
        .try_into()
        .map_err(|_| ProtocolError::Overflow("escrow available overflow".into()))?;
    if cur < amount {
        return Err(ProtocolError::InsufficientEscrowBalance {
            required: amount.into(),
            available: cur.into(),
        });
    }
    entry.available = (cur - amount).into();
    Ok(())
}

pub fn credit_is_available(
    st: &mut DexState,
    owner: Principal,
    amount: u128,
) -> Result<(), ProtocolError> {
    if amount == 0 {
        return Ok(());
    }
    let entry = st.is_escrow.entry(owner).or_default();
    let cur: u128 = entry
        .available
        .0
        .clone()
        .try_into()
        .map_err(|_| ProtocolError::Overflow("is_escrow available overflow".into()))?;
    let next = cur
        .checked_add(amount)
        .ok_or_else(|| ProtocolError::Overflow("is_escrow add overflow".into()))?;
    entry.available = next.into();
    Ok(())
}

pub fn debit_is_available(
    st: &mut DexState,
    owner: Principal,
    amount: u128,
) -> Result<(), ProtocolError> {
    if amount == 0 {
        return Ok(());
    }
    let entry = st.is_escrow.entry(owner).or_default();
    let cur: u128 = entry
        .available
        .0
        .clone()
        .try_into()
        .map_err(|_| ProtocolError::Overflow("is_escrow available overflow".into()))?;
    if cur < amount {
        return Err(ProtocolError::InsufficientEscrowBalance {
            required: amount.into(),
            available: cur.into(),
        });
    }
    entry.available = (cur - amount).into();
    Ok(())
}

pub fn cooldown_locked_is(st: &DexState, owner: &AccountKey) -> u128 {
    match st.minted_in_ep.get(owner) {
        Some((ep, amt)) if *ep == st.epochs.current_epoch => *amt,
        _ => 0,
    }
}

pub fn tag_minted_in_ep(st: &mut DexState, owner: AccountKey, amount: u128) {
    let ep = st.epochs.current_epoch;
    let entry = st.minted_in_ep.entry(owner).or_insert((ep, 0));
    if entry.0 != ep {
        *entry = (ep, amount);
    } else {
        entry.1 = entry.1.saturating_add(amount);
    }
}

pub fn credit_claimable(st: &mut DexState, owner: Principal, asset: EscrowAsset, amount: u128) {
    if amount == 0 {
        return;
    }
    *st.claimable.entry((owner, asset)).or_insert(0) += amount;
}

pub fn tx_memo(prefix: &[u8; 4], nonce: u64) -> Memo {
    let mut bytes = Vec::with_capacity(12);
    bytes.extend_from_slice(prefix);
    bytes.extend_from_slice(&nonce.to_le_bytes());
    Memo::from(bytes)
}

/// Deposits a Core ICRC-2 token into `caller`'s custodial `available` escrow balance (`I-25`).
pub async fn deposit(
    caller: Principal,
    asset: AssetKind,
    amount: Nat,
    tx_key: ClientTxKey,
) -> Result<Nat, ProtocolError> {
    let amt_u128: u128 = amount
        .0
        .clone()
        .try_into()
        .map_err(|_| ProtocolError::Overflow("deposit amount exceeds u128".into()))?;
    if amt_u128 == 0 {
        return Err(ProtocolError::InvalidInput(
            "deposit amount must be > 0".into(),
        ));
    }
    if let Some(prev) = check_or_record_tx_key(caller, &tx_key)? {
        return Ok(prev.value_e8s.into());
    }
    let _guard = InFlightGuard::acquire(caller)?;

    let ledger = STATE.with(|s| {
        let st = s.borrow();
        ensure_not_paused(&st)?;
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
            subaccount: None,
        },
        amount: amount.clone(),
        fee: None,
        memo: Some(tx_memo(b"DEPO", tx_key.client_nonce)),
        created_at_time: Some(tx_key.client_created_at_ns),
    };

    match icrc2_transfer_from_outcome(ledger, args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {
            let now_ns = ic_cdk::api::time();
            let new_avail = STATE.with(|s| {
                let mut st = s.borrow_mut();
                credit_available(&mut st, caller, asset, amt_u128)?;
                available_u128(&st, caller, asset)
            })?;
            store_tx_outcome(&tx_key, format!("deposit:{asset:?}"), new_avail, now_ns);
            Ok(new_avail.into())
        }
        CallOutcome::Rejected(msg) => Err(ProtocolError::LedgerError(msg)),
        CallOutcome::Unknown(msg) => Err(ProtocolError::Pending(format!(
            "deposit outcome unknown (retry with same ClientTxKey): {msg}"
        ))),
    }
}

/// DEX-authorized withdrawal strictly from `available` (never `locked`, zero user clawback, `D-03`, `I-25`).
pub async fn withdraw(
    caller: Principal,
    asset: AssetKind,
    amount: Nat,
    tx_key: ClientTxKey,
) -> Result<Nat, ProtocolError> {
    let amt_u128: u128 = amount
        .0
        .clone()
        .try_into()
        .map_err(|_| ProtocolError::Overflow("withdraw amount exceeds u128".into()))?;
    if amt_u128 == 0 {
        return Err(ProtocolError::InvalidInput(
            "withdraw amount must be > 0".into(),
        ));
    }
    if let Some(prev) = check_or_record_tx_key(caller, &tx_key)? {
        return Ok(prev.value_e8s.into());
    }
    let _guard = InFlightGuard::acquire(caller)?;

    let (ledger, fee) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        let ledger = asset_ledger(&st, asset)?;
        let fee = st
            .asset_registry
            .get(&asset)
            .map(|e| e.transfer_fee)
            .unwrap_or(0);
        if amt_u128 <= fee {
            return Err(ProtocolError::InvalidInput(format!(
                "withdraw amount {amt_u128} must exceed ledger transfer fee {fee}"
            )));
        }
        // Debit strictly from `available` BEFORE await (`I-25`).
        debit_available(&mut st, caller, asset, amt_u128)?;
        Ok((ledger, fee))
    })?;

    let net_send = amt_u128 - fee;
    let args = TransferArg {
        from_subaccount: None,
        to: Account {
            owner: caller,
            subaccount: None,
        },
        fee: Some(fee.into()),
        created_at_time: Some(tx_key.client_created_at_ns),
        memo: Some(tx_memo(b"WDRW", tx_key.client_nonce)),
        amount: net_send.into(),
    };

    let now_ns = ic_cdk::api::time();
    match icrc1_transfer_outcome(ledger, args).await {
        CallOutcome::Ok(blk) | CallOutcome::Duplicate(blk) => {
            let blk_u128: u128 = blk.0.try_into().unwrap_or(0);
            store_tx_outcome(&tx_key, format!("withdraw:{asset:?}"), blk_u128, now_ns);
            Ok(net_send.into())
        }
        CallOutcome::Rejected(msg) => {
            // Definitive reject: external ledger did not send; restore `available` cleanly or leave claimable.
            STATE.with(|s| {
                let mut st = s.borrow_mut();
                let _ = credit_available(&mut st, caller, asset, amt_u128);
            });
            Err(ProtocolError::LedgerError(msg))
        }
        CallOutcome::Unknown(msg) => {
            // Do not blindly restore on unknown outcome (`I-25`), leave claimable note / pending.
            store_tx_outcome(&tx_key, format!("withdraw_unknown:{asset:?}"), 0, now_ns);
            Err(ProtocolError::Pending(format!(
                "withdraw transfer outcome unknown (do not double-withdraw): {msg}"
            )))
        }
    }
}

/// Deposits Global IS via ICRC-2 into `dex-core` internal escrow.
pub async fn deposit_is(
    caller: Principal,
    amount: Nat,
    tx_key: ClientTxKey,
) -> Result<Nat, ProtocolError> {
    let amt_u128: u128 = amount
        .0
        .clone()
        .try_into()
        .map_err(|_| ProtocolError::Overflow("deposit_is overflow".into()))?;
    if amt_u128 == 0 {
        return Err(ProtocolError::InvalidInput(
            "deposit_is amount must be > 0".into(),
        ));
    }
    if let Some(prev) = check_or_record_tx_key(caller, &tx_key)? {
        return Ok(prev.value_e8s.into());
    }
    let _guard = InFlightGuard::acquire(caller)?;

    let is_ledger = STATE.with(|s| {
        let st = s.borrow();
        ensure_not_paused(&st)?;
        Ok::<_, ProtocolError>(st.config.is_ledger)
    })?;
    let self_id = ic_cdk::api::canister_self();
    let esc_sub = tagged_principal_subaccount(*b"ESC", caller);
    let args = TransferFromArgs {
        spender_subaccount: None,
        from: Account {
            owner: caller,
            subaccount: None,
        },
        to: Account {
            owner: self_id,
            subaccount: Some(esc_sub),
        },
        amount: amount.clone(),
        fee: Some(0u64.into()),
        memo: Some(tx_memo(b"DPIS", tx_key.client_nonce)),
        created_at_time: Some(tx_key.client_created_at_ns),
    };
    match icrc2_transfer_from_outcome(is_ledger, args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {
            let now_ns = ic_cdk::api::time();
            let new_avail = STATE.with(|s| {
                let mut st = s.borrow_mut();
                credit_is_available(&mut st, caller, amt_u128)?;
                let b: u128 = st
                    .is_escrow
                    .get(&caller)
                    .map(|e| e.available.0.clone().try_into().unwrap_or(0))
                    .unwrap_or(0);
                Ok::<_, ProtocolError>(b)
            })?;
            store_tx_outcome(&tx_key, "deposit_is".into(), new_avail, now_ns);
            Ok(new_avail.into())
        }
        CallOutcome::Rejected(msg) => Err(ProtocolError::LedgerError(msg)),
        CallOutcome::Unknown(msg) => Err(ProtocolError::Pending(msg)),
    }
}

/// Withdraws Global IS from internal escrow to wallet, respecting 1-epoch `minted_in_ep` cooldown (`I-07`, `T-20`).
pub async fn withdraw_is(
    caller: Principal,
    amount: Nat,
    tx_key: ClientTxKey,
) -> Result<Nat, ProtocolError> {
    let amt_u128: u128 = amount
        .0
        .clone()
        .try_into()
        .map_err(|_| ProtocolError::Overflow("withdraw_is overflow".into()))?;
    if amt_u128 == 0 {
        return Err(ProtocolError::InvalidInput(
            "withdraw_is amount must be > 0".into(),
        ));
    }
    if let Some(prev) = check_or_record_tx_key(caller, &tx_key)? {
        return Ok(prev.value_e8s.into());
    }
    let _guard = InFlightGuard::acquire(caller)?;

    let is_ledger = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        let cooldown = cooldown_locked_is(&st, &AccountKey::main(caller));
        let cur: u128 = st
            .is_escrow
            .get(&caller)
            .map(|e| e.available.0.clone().try_into().unwrap_or(0))
            .unwrap_or(0);
        if cur < amt_u128 {
            return Err(ProtocolError::InsufficientEscrowBalance {
                required: amt_u128.into(),
                available: cur.into(),
            });
        }
        if cur.saturating_sub(cooldown) < amt_u128 {
            return Err(ProtocolError::CooldownActive(
                "IS minted in current epoch cannot be withdrawn until next epoch".into(),
            ));
        }
        debit_is_available(&mut st, caller, amt_u128)?;
        Ok(st.config.is_ledger)
    })?;

    let esc_sub = tagged_principal_subaccount(*b"ESC", caller);
    let args = TransferArg {
        from_subaccount: Some(esc_sub),
        to: Account {
            owner: caller,
            subaccount: None,
        },
        fee: Some(0u64.into()),
        created_at_time: Some(tx_key.client_created_at_ns),
        memo: Some(tx_memo(b"WDIS", tx_key.client_nonce)),
        amount: amount.clone(),
    };
    let now_ns = ic_cdk::api::time();
    match icrc1_transfer_outcome(is_ledger, args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {
            store_tx_outcome(&tx_key, "withdraw_is".into(), amt_u128, now_ns);
            Ok(amount)
        }
        CallOutcome::Rejected(msg) => {
            STATE.with(|s| {
                let mut st = s.borrow_mut();
                let _ = credit_is_available(&mut st, caller, amt_u128);
            });
            Err(ProtocolError::LedgerError(msg))
        }
        CallOutcome::Unknown(msg) => Err(ProtocolError::Pending(msg)),
    }
}

/// Retries claiming a previously failed external ICRC payout (`I-25`, `T-42`, `T-43`).
pub async fn retry_claim_internal_subaccount(
    caller: Principal,
    asset: EscrowAsset,
) -> Result<Nat, ProtocolError> {
    let _guard = InFlightGuard::acquire(caller)?;
    let (ledger, amount, fee) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        let amt = st.claimable.remove(&(caller, asset)).unwrap_or(0);
        if amt == 0 {
            return Err(ProtocolError::NotFound(
                "nothing claimable for asset".into(),
            ));
        }
        let (ledger, fee) = match asset {
            EscrowAsset::Core(k) => (
                asset_ledger(&st, k)?,
                st.asset_registry
                    .get(&k)
                    .map(|e| e.transfer_fee)
                    .unwrap_or(0),
            ),
            EscrowAsset::Is => (st.config.is_ledger, 0),
            EscrowAsset::Satellite(p) => (p, 0),
        };
        if amt <= fee {
            // Put back and allow accruing or credit escrow if Core
            st.claimable.insert((caller, asset), amt);
            return Err(ProtocolError::BelowThreshold(
                "claimable amount <= transfer fee".into(),
            ));
        }
        Ok((ledger, amt, fee))
    })?;

    let net = amount - fee;
    let now_ns = ic_cdk::api::time();
    let args = TransferArg {
        from_subaccount: None,
        to: Account {
            owner: caller,
            subaccount: None,
        },
        fee: Some(fee.into()),
        created_at_time: Some(now_ns),
        memo: Some(Memo::from(b"CLAIM".to_vec())),
        amount: net.into(),
    };
    match icrc1_transfer_outcome(ledger, args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => Ok(net.into()),
        CallOutcome::Rejected(msg) => {
            STATE.with(|s| {
                credit_claimable(&mut s.borrow_mut(), caller, asset, amount);
            });
            Err(ProtocolError::LedgerError(msg))
        }
        CallOutcome::Unknown(msg) => Err(ProtocolError::Pending(msg)),
    }
}

/// Forward-compatible sub-machine obligation lock (`D-03`, `I-15`, `I-21`):
/// Moves `amount` from `available` -> `locked` synchronously in RAM with zero awaits.
pub fn lock_for_obligation(
    caller: Principal,
    key: ObligationLockKey,
    owner: Principal,
    asset: AssetKind,
    amount: u128,
) -> Result<(), ProtocolError> {
    if amount == 0 {
        return Err(ProtocolError::InvalidInput(
            "lock amount must be > 0".into(),
        ));
    }
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        let authorized = caller == st.config.governance
            || Some(caller) == st.config.reserve_core
            || Some(caller) == st.config.lending_core
            || st.whitelisted_extra_assets.contains(&caller);
        if !authorized || key.machine_id != caller && caller != st.config.governance {
            return Err(ProtocolError::Unauthorized(
                "unauthorized obligation lock caller".into(),
            ));
        }
        if st.obligation_locks.contains_key(&key) {
            return Err(ProtocolError::DuplicateTx {
                key: format!("{}:{}", key.machine_id, key.obligation_id),
            });
        }
        debit_available(&mut st, owner, asset, amount)?;
        let entry = st.escrow.entry((owner, asset)).or_default();
        let cur_locked: u128 = entry.locked.0.clone().try_into().unwrap_or(0);
        entry.locked = (cur_locked + amount).into();
        st.obligation_locks.insert(
            key,
            ObligationLockRecord {
                key,
                owner,
                asset,
                amount,
                created_at_ns: now_ns,
            },
        );
        emit_event(format!(
            "ObligationLocked(machine={}, id={}, owner={}, asset={:?}, amt={})",
            key.machine_id, key.obligation_id, owner, asset, amount
        ));
        Ok(())
    })
}

/// Releases a sub-machine obligation back from `locked` -> `available` in RAM.
pub fn unlock_obligation(caller: Principal, key: ObligationLockKey) -> Result<(), ProtocolError> {
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        let rec = st
            .obligation_locks
            .get(&key)
            .cloned()
            .ok_or_else(|| ProtocolError::NotFound("obligation lock not found".into()))?;
        if caller != st.config.governance && caller != rec.key.machine_id {
            return Err(ProtocolError::Unauthorized(
                "unauthorized obligation unlock caller".into(),
            ));
        }
        st.obligation_locks.remove(&key);
        let entry = st.escrow.entry((rec.owner, rec.asset)).or_default();
        let cur_locked: u128 = entry.locked.0.clone().try_into().unwrap_or(0);
        entry.locked = cur_locked.saturating_sub(rec.amount).into();
        credit_available(&mut st, rec.owner, rec.asset, rec.amount)?;
        Ok(())
    })
}

/// Settles an obligation lock, transferring locked funds to `recipient`'s `available` escrow in RAM.
pub fn settle_obligation(
    caller: Principal,
    key: ObligationLockKey,
    recipient: Principal,
    debit_amount: u128,
) -> Result<(), ProtocolError> {
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        let rec = st
            .obligation_locks
            .get(&key)
            .cloned()
            .ok_or_else(|| ProtocolError::NotFound("obligation lock not found".into()))?;
        if caller != st.config.governance && caller != rec.key.machine_id {
            return Err(ProtocolError::Unauthorized(
                "unauthorized obligation settle caller".into(),
            ));
        }
        if debit_amount > rec.amount {
            return Err(ProtocolError::InvalidInput(
                "debit_amount exceeds locked obligation amount".into(),
            ));
        }
        st.obligation_locks.remove(&key);
        let entry = st.escrow.entry((rec.owner, rec.asset)).or_default();
        let cur_locked: u128 = entry.locked.0.clone().try_into().unwrap_or(0);
        entry.locked = cur_locked.saturating_sub(rec.amount).into();
        let refund = rec.amount - debit_amount;
        credit_available(&mut st, rec.owner, rec.asset, refund)?;
        credit_available(&mut st, recipient, rec.asset, debit_amount)?;
        Ok(())
    })
}
