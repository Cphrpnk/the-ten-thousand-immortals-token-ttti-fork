use candid::{CandidType, Decode, Encode, Nat, Principal};
use ic_stable_structures::memory_manager::{MemoryId, MemoryManager, VirtualMemory};
use ic_stable_structures::reader::Reader;
use ic_stable_structures::writer::Writer;
use ic_stable_structures::{DefaultMemoryImpl, Memory};
use serde::{Deserialize, Serialize};
use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet, VecDeque};
use tti_math::{
    DEFAULT_FEE_BPS, FEE_INDEX_SCALE, ORIGINATION_MAX_LTV_BPS, SEIZURE_LTV_BPS, YELLOW_ZONE_LTV_BPS,
};
use tti_types::{
    tagged_principal_subaccount, AssetKind, AssetRegistryEntry, CanisterHealth, ClientTxKey,
    LendingRiskContext, ProtocolError, ProtocolPhase,
};

#[allow(dead_code)]
pub type VMem = VirtualMemory<DefaultMemoryImpl>;
pub const MEM_STATE_ID: MemoryId = MemoryId::new(0);

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct InitArgs {
    pub governance: Principal,
    pub reserve_core: Principal,
    pub dex_core: Principal,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, Default)]
pub struct UpgradeArgs {
    pub governance: Option<Principal>,
    pub reserve_core: Option<Principal>,
    pub dex_core: Option<Principal>,
    pub phase: Option<ProtocolPhase>,
    pub paused: Option<bool>,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct LendingConfig {
    pub governance: Principal,
    pub reserve_core: Principal,
    pub dex_core: Principal,
    pub is_ledger: Option<Principal>,
    pub tti_ledger: Option<Principal>,
    pub phase: ProtocolPhase,
    pub paused: bool,
    pub origin_max_ltv_bps: u128,
    pub yellow_zone_ltv_bps: u128,
    pub seizure_ltv_bps: u128,
    pub default_fee_bps: u128,
}

impl Default for LendingConfig {
    fn default() -> Self {
        Self {
            governance: Principal::anonymous(),
            reserve_core: Principal::anonymous(),
            dex_core: Principal::anonymous(),
            is_ledger: None,
            tti_ledger: None,
            phase: ProtocolPhase::Phase1Launch,
            paused: true, // Strictly paused & gated at Phase 1 genesis (`W7.5`, `T-45`)
            origin_max_ltv_bps: ORIGINATION_MAX_LTV_BPS,
            yellow_zone_ltv_bps: YELLOW_ZONE_LTV_BPS,
            seizure_ltv_bps: SEIZURE_LTV_BPS,
            default_fee_bps: DEFAULT_FEE_BPS,
        }
    }
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub enum LoanKind {
    Standard,
    SelfFinanced {
        tranche_a_usd_e8s: u128,
        tranche_b_usd_e8s: u128,
    },
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub enum LoanStatus {
    Active,
    YellowZoneMarginCall,
    Repaid,
    Defaulted { default_id: u64 },
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct LoanRecord {
    pub id: u64,
    pub borrower: Principal,
    pub guarantor: Option<Principal>,
    pub uses_lending_machine: bool,
    pub kind: LoanKind,
    pub debt_asset: AssetKind,
    pub principal_amount: u128,
    pub principal_usd_e8s: u128,
    pub tranche_a_amount: u128,
    pub tranche_b_amount: u128,
    pub accrued_interest_amount: u128,
    pub apr_bps: u64,
    pub last_accrual_ns: u64,
    pub maturity_ns: u64,
    pub created_at_ns: u64,
    pub collateral_non_is: Vec<(AssetKind, u128)>,
    pub borrower_pledged_is: u128,
    pub guarantor_pledged_is: u128,
    pub tti_locked_e8s: u128,
    pub status: LoanStatus,
    pub yellow_zone_flagged: bool,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct GuarantorExitRequest {
    pub id: u64,
    pub guarantor: Principal,
    pub amount_is: u128,
    pub requested_at_ns: u64,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct MachineExitRequest {
    pub id: u64,
    pub owner: Principal,
    pub shares: u128,
    pub requested_at_ns: u64,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, Default)]
pub struct LendingMachineState {
    pub total_is: u128,
    pub total_shares: u128,
    pub shares_by_user: BTreeMap<Principal, u128>,
    pub index_by_asset_scaled: BTreeMap<AssetKind, u128>,
    pub offset_by_user_asset: BTreeMap<(Principal, AssetKind), u128>,
    pub accrued_by_user_asset: BTreeMap<(Principal, AssetKind), u128>,
    pub outstanding_tranche_b_usd_e8s: u128,
    pub exit_queue: VecDeque<MachineExitRequest>,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct CachedTxOutcome {
    pub created_at_ns: u64,
    pub summary: String,
    pub value_e8s: u128,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, Default)]
pub struct LendingState {
    pub config: LendingConfig,
    pub asset_registry: BTreeMap<AssetKind, AssetRegistryEntry>,
    pub last_risk_ctx: Option<LendingRiskContext>,

    // Segregated borrower collateral (`I-15`, `T-36`)
    pub collateral_escrow: BTreeMap<(Principal, AssetKind), u128>,
    pub is_escrow: BTreeMap<Principal, u128>,

    // Third-party guarantor IS balances (`tagged_principal_subaccount(*b"GUA", p)`)
    pub guarantor_available_is: BTreeMap<Principal, u128>,
    pub guarantor_committed_is: BTreeMap<Principal, u128>,
    pub guarantor_exit_queue: VecDeque<GuarantorExitRequest>,
    pub impaired_guarantors: BTreeSet<Principal>,

    // Pooled Lending Machine (`§10.4`, `§16.8`)
    pub lending_machine: LendingMachineState,

    // Loans
    pub loans: BTreeMap<u64, LoanRecord>,
    pub next_loan_id: u64,
    pub next_exit_id: u64,
    pub total_borrowed_by_asset: BTreeMap<AssetKind, u128>,
    pub total_borrowed_usd_e8s: u128,

    // Claimable payouts / interest / refunds (`I-25`)
    pub claimable: BTreeMap<(Principal, AssetKind), u128>,
    pub claimable_is: BTreeMap<Principal, u128>,

    pub seen_tx_keys: BTreeMap<(Principal, u64, u64), CachedTxOutcome>,
    pub audit_events: VecDeque<String>,
}

thread_local! {
    static MEMORY_MANAGER: RefCell<MemoryManager<DefaultMemoryImpl>> =
        RefCell::new(MemoryManager::init(DefaultMemoryImpl::default()));
    pub static STATE: RefCell<LendingState> = RefCell::new(LendingState::default());
    static IN_FLIGHT: RefCell<BTreeSet<Principal>> = RefCell::new(BTreeSet::new());
    pub static AUDIT_EVENTS: RefCell<VecDeque<String>> = const { RefCell::new(VecDeque::new()) };
}

pub struct InFlightGuard(Principal);

impl InFlightGuard {
    pub fn acquire(principal: Principal) -> Result<Self, ProtocolError> {
        IN_FLIGHT.with(|s| {
            let mut set = s.borrow_mut();
            if set.contains(&principal) {
                return Err(ProtocolError::Busy(
                    "concurrent mutating operation already in flight for principal".into(),
                ));
            }
            set.insert(principal);
            Ok(Self(principal))
        })
    }
}

impl Drop for InFlightGuard {
    fn drop(&mut self) {
        IN_FLIGHT.with(|s| {
            s.borrow_mut().remove(&self.0);
        });
    }
}

pub fn borrower_collateral_subaccount(owner: Principal) -> [u8; 32] {
    tagged_principal_subaccount(*b"COL", owner)
}

pub fn guarantor_is_subaccount(guarantor: Principal) -> [u8; 32] {
    tagged_principal_subaccount(*b"GUA", guarantor)
}

pub fn save_state_to_stable() {
    AUDIT_EVENTS.with(|ev| {
        let copy = ev.borrow().clone();
        STATE.with(|s| {
            s.borrow_mut().audit_events = copy;
        });
    });
    let bytes = STATE.with(|s| Encode!(&*s.borrow()).expect("failed to encode LendingState"));
    MEMORY_MANAGER.with(|mm| {
        let mut mem = mm.borrow().get(MEM_STATE_ID);
        let len = bytes.len() as u64;
        let mut writer = Writer::new(&mut mem, 0);
        writer
            .write(&len.to_le_bytes())
            .expect("failed to write lending state length");
        writer
            .write(&bytes)
            .expect("failed to write lending state payload");
    });
}

pub fn load_state_from_stable() {
    MEMORY_MANAGER.with(|mm| {
        let mem = mm.borrow().get(MEM_STATE_ID);
        if mem.size() == 0 {
            return;
        }
        let mut reader = Reader::new(&mem, 0);
        let mut len_buf = [0u8; 8];
        if reader.read(&mut len_buf).is_err() {
            return;
        }
        let len = u64::from_le_bytes(len_buf) as usize;
        if len == 0 {
            return;
        }
        let mut payload = vec![0u8; len];
        if reader.read(&mut payload).is_err() {
            return;
        }
        if let Ok(decoded) = Decode!(&payload, LendingState) {
            let ev = decoded.audit_events.clone();
            STATE.with(|s| *s.borrow_mut() = decoded);
            AUDIT_EVENTS.with(|a| *a.borrow_mut() = ev);
        }
    });
}

pub fn emit_event(evt: String) {
    AUDIT_EVENTS.with(|ev| {
        let mut q = ev.borrow_mut();
        if q.len() >= 2_000 {
            q.pop_front();
        }
        q.push_back(evt);
    });
}

pub fn ensure_governance(st: &LendingState, caller: Principal) -> Result<(), ProtocolError> {
    if caller != st.config.governance {
        return Err(ProtocolError::Unauthorized("governance only".into()));
    }
    Ok(())
}

pub fn ensure_phase3_and_unpaused(st: &LendingState) -> Result<(), ProtocolError> {
    if st.config.phase < ProtocolPhase::Phase3Credit {
        return Err(ProtocolError::PhaseNotActive(format!(
            "lending-core requires Phase3Credit (active={:?})",
            st.config.phase
        )));
    }
    if st.config.paused {
        return Err(ProtocolError::Paused("lending-core is paused".into()));
    }
    Ok(())
}

pub fn asset_ledger(st: &LendingState, asset: AssetKind) -> Result<Principal, ProtocolError> {
    if asset == AssetKind::Tti {
        if let Some(id) = st.config.tti_ledger {
            return Ok(id);
        }
    }
    st.asset_registry
        .get(&asset)
        .filter(|e| e.enabled)
        .map(|e| e.ledger)
        .ok_or_else(|| {
            ProtocolError::InvalidInput(format!(
                "asset {asset:?} ledger not registered in lending-core"
            ))
        })
}

pub fn asset_decimals(st: &LendingState, asset: AssetKind) -> u8 {
    st.asset_registry
        .get(&asset)
        .map(|e| e.decimals)
        .unwrap_or_else(|| asset.default_decimals())
}

pub fn asset_fee(st: &LendingState, asset: AssetKind) -> u128 {
    st.asset_registry
        .get(&asset)
        .map(|e| e.transfer_fee)
        .unwrap_or_else(|| {
            if asset == AssetKind::Tti {
                tti_math::TTI_TRANSFER_FEE_E8S
            } else {
                0
            }
        })
}

pub fn is_ledger_id(st: &LendingState) -> Result<Principal, ProtocolError> {
    st.config.is_ledger.ok_or_else(|| {
        ProtocolError::InvalidInput("is_ledger not synced from reserve-core yet".into())
    })
}

pub fn check_tx_key(
    caller: Principal,
    key: &ClientTxKey,
) -> Result<Option<CachedTxOutcome>, ProtocolError> {
    if key.caller != caller {
        return Err(ProtocolError::Unauthorized(
            "ClientTxKey caller mismatch".into(),
        ));
    }
    let k = (key.caller, key.client_nonce, key.client_created_at_ns);
    Ok(STATE.with(|s| s.borrow().seen_tx_keys.get(&k).cloned()))
}

pub fn store_tx_outcome(key: &ClientTxKey, summary: String, value_e8s: u128, now_ns: u64) {
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        if st.seen_tx_keys.len() > 20_000 {
            if let Some(first) = st.seen_tx_keys.keys().next().cloned() {
                st.seen_tx_keys.remove(&first);
            }
        }
        st.seen_tx_keys.insert(
            (key.caller, key.client_nonce, key.client_created_at_ns),
            CachedTxOutcome {
                created_at_ns: now_ns,
                summary,
                value_e8s,
            },
        );
    });
}

pub fn apply_risk_ctx(st: &mut LendingState, ctx: &LendingRiskContext) {
    st.config.is_ledger = Some(ctx.is_ledger);
    st.config.tti_ledger = Some(ctx.tti_ledger);
    for e in &ctx.core_assets {
        st.asset_registry.insert(e.asset, e.clone());
    }
    st.last_risk_ctx = Some(ctx.clone());
}

pub fn nat_u128(n: &Nat) -> u128 {
    n.0.clone().try_into().unwrap_or(0)
}

pub fn sync_machine_user_accrual(st: &mut LendingState, user: Principal) {
    let own = st
        .lending_machine
        .shares_by_user
        .get(&user)
        .copied()
        .unwrap_or(0);
    let assets: Vec<AssetKind> = st
        .lending_machine
        .index_by_asset_scaled
        .keys()
        .copied()
        .collect();
    for asset in assets {
        let idx = st
            .lending_machine
            .index_by_asset_scaled
            .get(&asset)
            .copied()
            .unwrap_or(0);
        let offset = st
            .lending_machine
            .offset_by_user_asset
            .get(&(user, asset))
            .copied()
            .unwrap_or(0);
        let entitlement = tti_math::mul_div_floor(own, idx, FEE_INDEX_SCALE).unwrap_or(0);
        if entitlement > offset {
            let delta = entitlement - offset;
            *st.lending_machine
                .accrued_by_user_asset
                .entry((user, asset))
                .or_insert(0) += delta;
            st.lending_machine
                .offset_by_user_asset
                .insert((user, asset), entitlement);
        }
    }
}

pub fn health_snapshot() -> CanisterHealth {
    STATE.with(|s| {
        let cfg = &s.borrow().config;
        CanisterHealth {
            canister: "lending-core".to_string(),
            version: env!("CARGO_PKG_VERSION").to_string(),
            phase: cfg.phase,
            paused: cfg.paused,
            governance: cfg.governance,
        }
    })
}
