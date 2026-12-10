//! TEMPORARY test-only ICP faucet.
//!
//! This module is deliberately transient and is not part of the v2.4 protocol:
//! it lets a canary distribute test ICP from a test ICRC ledger to users.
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

/// Test ICP ledger created for the canary (not the official ICP ledger).
pub const TEST_ICP_LEDGER: &str = "sgb3d-6iaaa-aaaam-ajueq-cai";
/// 1,000 test ICP per claim (8 decimals).
pub const TEST_ICP_FAUCET_AMOUNT: u128 = 100_000_000_000;
/// One claim per principal per 30 minutes.
pub const TEST_ICP_FAUCET_COOLDOWN_NS: u64 = 30 * 60 * 1_000_000_000;
pub const TEST_ICP_LEDGER_FEE: u64 = 10_000;

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct TestIcpFaucetStatus {
    pub amount: Nat,
    pub claimed_at: Option<u64>,
    pub can_claim_at: Option<u64>,
}

thread_local! {
    /// Transient claims. Resets on upgrade, which is acceptable for a test faucet.
    static CLAIMS: RefCell<BTreeMap<Principal, u64>> = RefCell::new(BTreeMap::new());
}

pub fn status_for(caller: Principal) -> TestIcpFaucetStatus {
    let now = ic_cdk::api::time();
    let claimed_at = CLAIMS.with(|c| c.borrow().get(&caller).copied());
    let can_claim_at = claimed_at.map(|at| at.saturating_add(TEST_ICP_FAUCET_COOLDOWN_NS));
    TestIcpFaucetStatus {
        amount: Nat::from(TEST_ICP_FAUCET_AMOUNT),
        claimed_at,
        can_claim_at: can_claim_at.filter(|at| *at > now),
    }
}

pub async fn claim(caller: Principal) -> Result<Nat, ProtocolError> {
    if caller == Principal::anonymous() {
        return Err(ProtocolError::Unauthorized(
            "test ICP faucet: sign in first".into(),
        ));
    }
    STATE.with(|s| ensure_not_paused(&s.borrow()))?;

    let now = ic_cdk::api::time();
    if let Some(last) = CLAIMS.with(|c| c.borrow().get(&caller).copied()) {
        let next = last.saturating_add(TEST_ICP_FAUCET_COOLDOWN_NS);
        if now < next {
            return Err(ProtocolError::CooldownActive(format!(
                "test ICP faucet: next claim after {next} ns"
            )));
        }
    }

    let ledger = Principal::from_text(TEST_ICP_LEDGER)
        .map_err(|e| ProtocolError::InvalidInput(format!("invalid test ICP ledger: {e}")))?;
    let args = TransferArg {
        from_subaccount: None,
        to: Account {
            owner: caller,
            subaccount: None,
        },
        amount: Nat::from(TEST_ICP_FAUCET_AMOUNT),
        fee: Some(Nat::from(TEST_ICP_LEDGER_FEE)),
        memo: Some(b"TTI-TEST-ICP-FAUCET".to_vec().into()),
        created_at_time: Some(now),
    };
    let _block = icrc1_transfer(ledger, args).await?;
    CLAIMS.with(|c| c.borrow_mut().insert(caller, now));
    Ok(Nat::from(TEST_ICP_FAUCET_AMOUNT))
}
