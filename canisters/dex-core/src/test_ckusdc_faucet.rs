//! TEMPORARY test-only ckUSDC faucet.
//!
//! This module is deliberately transient and is not part of the protocol:
//! it lets the canary distribute test ckUSDC from the test ICRC ledger to users.
//! Remove this module and its exported methods after testing.

use candid::{CandidType, Nat, Principal};
use icrc_ledger_types::icrc1::account::Account;
use icrc_ledger_types::icrc1::transfer::TransferArg;
use serde::{Deserialize, Serialize};
use std::cell::RefCell;
use std::collections::BTreeMap;
use tti_ic::icrc1_transfer;
use tti_types::ProtocolError;

use crate::state::{ensure_not_paused, STATE};

/// Test ckUSDC ledger created for the canary (not the real ckUSDC ledger).
pub const TEST_CKUSDC_LEDGER: &str = "5bjk6-eaaaa-aaaai-ayjbq-cai";
/// 10,000 test ckUSDC per claim (6 decimals).
pub const TEST_CKUSDC_FAUCET_AMOUNT: u128 = 10_000_000_000;
/// One claim per principal per 30 minutes.
pub const TEST_CKUSDC_FAUCET_COOLDOWN_NS: u64 = 30 * 60 * 1_000_000_000;
pub const TEST_CKUSDC_LEDGER_FEE: u64 = 10_000;

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct TestCkusdcFaucetStatus {
    pub amount: Nat,
    pub claimed_at: Option<u64>,
    pub can_claim_at: Option<u64>,
}

thread_local! {
    /// Transient claims. Resets on upgrade, which is acceptable for a test faucet.
    static CLAIMS: RefCell<BTreeMap<Principal, u64>> = RefCell::new(BTreeMap::new());
}

pub fn status_for(caller: Principal) -> TestCkusdcFaucetStatus {
    let now = ic_cdk::api::time();
    let claimed_at = CLAIMS.with(|c| c.borrow().get(&caller).copied());
    let can_claim_at = claimed_at.map(|at| at.saturating_add(TEST_CKUSDC_FAUCET_COOLDOWN_NS));
    TestCkusdcFaucetStatus {
        amount: Nat::from(TEST_CKUSDC_FAUCET_AMOUNT),
        claimed_at,
        can_claim_at: can_claim_at.filter(|at| *at > now),
    }
}

pub async fn claim(caller: Principal) -> Result<Nat, ProtocolError> {
    if caller == Principal::anonymous() {
        return Err(ProtocolError::Unauthorized(
            "test ckUSDC faucet: sign in first".into(),
        ));
    }
    STATE.with(|s| ensure_not_paused(&s.borrow()))?;

    let now = ic_cdk::api::time();
    if let Some(last) = CLAIMS.with(|c| c.borrow().get(&caller).copied()) {
        let next = last.saturating_add(TEST_CKUSDC_FAUCET_COOLDOWN_NS);
        if now < next {
            return Err(ProtocolError::CooldownActive(format!(
                "test ckUSDC faucet: next claim after {next} ns"
            )));
        }
    }

    let ledger = Principal::from_text(TEST_CKUSDC_LEDGER)
        .map_err(|e| ProtocolError::InvalidInput(format!("invalid test ckUSDC ledger: {e}")))?;
    let args = TransferArg {
        from_subaccount: None,
        to: Account {
            owner: caller,
            subaccount: None,
        },
        amount: Nat::from(TEST_CKUSDC_FAUCET_AMOUNT),
        fee: Some(Nat::from(TEST_CKUSDC_LEDGER_FEE)),
        memo: Some(b"TTI-TEST-CKUSDC".to_vec().into()),
        created_at_time: Some(now),
    };
    let _block = icrc1_transfer(ledger, args).await?;
    CLAIMS.with(|c| c.borrow_mut().insert(caller, now));
    Ok(Nat::from(TEST_CKUSDC_FAUCET_AMOUNT))
}
