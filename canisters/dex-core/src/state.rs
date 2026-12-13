use candid::{CandidType, Decode, Encode, Nat, Principal};
use ic_stable_structures::memory_manager::{MemoryId, MemoryManager, VirtualMemory};
use ic_stable_structures::reader::Reader;
use ic_stable_structures::writer::Writer;
use ic_stable_structures::{DefaultMemoryImpl, Memory};
use icrc_ledger_types::icrc1::account::Account;
use serde::{Deserialize, Serialize};
use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet, VecDeque};
use tti_math::{
    EPOCH_DURATION_NS, FEE_INDEX_SCALE, GENESIS_IS_USD_E8S, TTI_DECIMALS, TTI_TRANSFER_FEE_E8S,
    XRC_MAX_AGE_NS,
};
use tti_types::{
    auto_compound_subaccount, borrower_default_vault_subaccount, lender_recovery_vault_subaccount,
    lending_machine_subaccount, ppl_subaccount, reserve_free_is_subaccount,
    returned_tti_vault_subaccount, AssetKind, AssetRegistryEntry, CanisterHealth, EscrowAsset,
    EscrowBalance, FeeRoutingMode, ObligationLockKey, PoolPair, ProtocolError, ProtocolPhase,
    QuarantineStatus,
};

#[allow(dead_code)]
pub type VMem = VirtualMemory<DefaultMemoryImpl>;

pub const MEM_STATE_ID: MemoryId = MemoryId::new(0);

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct InitArgs {
    pub governance: Principal,
    pub is_ledger: Principal,
    pub tti_ledger: Principal,
    pub reserve_core: Option<Principal>,
    pub xrc_canister: Principal,
    pub creator_fee_account: Option<Principal>,
    pub core_assets: Option<Vec<AssetRegistryEntry>>,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, Default)]
pub struct UpgradeArgs {
    pub governance: Option<Principal>,
    pub reserve_core: Option<Principal>,
    pub xrc_canister: Option<Principal>,
    pub paused: Option<bool>,
    pub phase: Option<ProtocolPhase>,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct DexConfig {
    pub governance: Principal,
    pub is_ledger: Principal,
    pub tti_ledger: Principal,
    pub reserve_core: Option<Principal>,
    pub lending_core: Option<Principal>,
    pub xrc_canister: Principal,
    pub creator_fee_account: Principal,
    pub phase: ProtocolPhase,
    pub paused: bool,
    pub committed_total_is: u128,
    pub epoch_duration_ns: u64,
    pub xrc_max_age_ns: u64,
    pub max_core_pools: usize,
    pub max_zap_impact_bps: u128,
    pub auto_compound_enabled: bool,
    pub lending_enabled: bool,
}

impl Default for DexConfig {
    fn default() -> Self {
        Self {
            governance: Principal::anonymous(),
            is_ledger: Principal::anonymous(),
            tti_ledger: Principal::anonymous(),
            reserve_core: None,
            lending_core: None,
            xrc_canister: Principal::anonymous(),
            creator_fee_account: Principal::anonymous(),
            phase: ProtocolPhase::Phase1Launch,
            paused: false,
            committed_total_is: 0,
            epoch_duration_ns: EPOCH_DURATION_NS,
            xrc_max_age_ns: XRC_MAX_AGE_NS,
            max_core_pools: tti_math::MAX_CORE_POOLS,
            max_zap_impact_bps: tti_math::MAX_ZAP_IMPACT_BPS,
            auto_compound_enabled: false,
            lending_enabled: false,
        }
    }
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct CachedXrcRate {
    pub price_usd_e8s: u128,
    pub fetched_at_ns: u64,
    pub xrc_timestamp: u64,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct TwapSample {
    pub epoch: u64,
    pub reserve_a: u128,
    pub reserve_b: u128,
    pub p_bar_tti_usd_e8s: Option<u128>,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct CorePool {
    pub pair: PoolPair,
    pub reserve_a: u128,
    pub reserve_b: u128,
    pub created_at_ns: u64,
    pub reference_tvl_usd_e8s: u128,
    /// Geometric liquidity baseline `reserve_a * reserve_b`; price moves leave it unchanged while
    /// proportional withdrawals reduce it, so it measures real density (`D-11`).
    #[serde(default)]
    pub reference_k: u128,
    pub quarantine: QuarantineStatus,
    pub twap_samples: VecDeque<TwapSample>,
}

impl CorePool {
    pub fn safe_reserves(&self) -> (u128, u128) {
        if self.twap_samples.is_empty() {
            return (self.reserve_a, self.reserve_b);
        }
        let n = self.twap_samples.len() as u128;
        let sum_a: u128 = self.twap_samples.iter().map(|s| s.reserve_a).sum();
        let sum_b: u128 = self.twap_samples.iter().map(|s| s.reserve_b).sum();
        (self.reserve_a.min(sum_a / n), self.reserve_b.min(sum_b / n))
    }

    pub fn reserve_of(&self, asset: AssetKind) -> Option<u128> {
        if self.pair.asset_a == asset {
            Some(self.reserve_a)
        } else if self.pair.asset_b == asset {
            Some(self.reserve_b)
        } else {
            None
        }
    }
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, Default)]
pub struct BootstrapVault {
    pub total_a: u128,
    pub total_b: u128,
    pub pledges_a: BTreeMap<Principal, u128>,
    pub pledges_b: BTreeMap<Principal, u128>,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct DelistingRecord {
    pub pair: PoolPair,
    pub announced_at_ns: u64,
    pub deadline_ns: u64,
    pub executed: bool,
    pub dissolved_reserve_a: u128,
    pub dissolved_reserve_b: u128,
    pub snapshot_eligible_is: u128,
    pub snapshot_epoch: u64,
    pub claimed_accounts: BTreeSet<Principal>,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct ObligationLockRecord {
    pub key: ObligationLockKey,
    pub owner: Principal,
    pub asset: AssetKind,
    pub amount: u128,
    pub created_at_ns: u64,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct SatellitePool {
    pub id: u64,
    pub token_a: Principal,
    pub token_b: Principal,
    pub reserve_a: u128,
    pub reserve_b: u128,
    pub total_shares: u128,
    pub lp_shares: BTreeMap<Principal, u128>,
}

#[derive(
    CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Hash,
)]
pub struct AccountKey {
    pub owner: Principal,
    pub subaccount: Option<[u8; 32]>,
}

impl AccountKey {
    pub fn main(owner: Principal) -> Self {
        Self {
            owner,
            subaccount: None,
        }
    }

    pub fn from_icrc(acct: &Account) -> Self {
        Self {
            owner: acct.owner,
            subaccount: acct.subaccount,
        }
    }

    #[allow(dead_code)]
    pub fn to_icrc(&self) -> Account {
        Account {
            owner: self.owner,
            subaccount: self.subaccount,
        }
    }
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, Default)]
pub struct ClosedEpochRecord {
    pub epoch: u64,
    pub start_ns: u64,
    pub end_ns: u64,
    pub total_integral: u128,
    pub fee_pot: BTreeMap<AssetKind, u128>,
    pub account_integrals: BTreeMap<AccountKey, u128>,
    pub distributed_totals: BTreeMap<AssetKind, u128>,
    pub synced_block_tip: u64,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct PendingRecoveryRecord {
    pub closed_ep: u64,
    pub epoch_start_ns: u64,
    pub pending_transfers: BTreeMap<AssetKind, u128>,
    pub delivered: BTreeMap<AssetKind, u128>,
    pub needs_reserve_record: bool,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, Default)]
pub struct EpochEngineState {
    pub current_epoch: u64,
    pub epoch_start_ns: u64,
    pub last_synced_block: u64,
    pub last_routed_epoch: Option<u64>,
    pub tracked_balances: BTreeMap<AccountKey, u128>,
    pub active_total_balance: u128,
    pub total_integral: u128,
    pub last_total_update_ns: u64,
    pub account_integrals: BTreeMap<AccountKey, u128>,
    pub last_account_update_ns: BTreeMap<AccountKey, u64>,
    pub current_fee_pot: BTreeMap<AssetKind, u128>,
    pub closed_epochs: BTreeMap<u64, ClosedEpochRecord>,
    pub claimed_epochs: BTreeSet<(AccountKey, u64, AssetKind)>,
    pub pending_recovery: BTreeMap<u64, PendingRecoveryRecord>,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, Default)]
pub struct AutoCompoundState {
    pub total_shares: u128,
    pub user_shares: BTreeMap<Principal, u128>,
    pub total_is: u128,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct CachedTxOutcome {
    pub created_at_ns: u64,
    pub summary: String,
    pub value_e8s: u128,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, Default)]
pub struct FeeStats {
    pub total_lp_fees: BTreeMap<AssetKind, u128>,
    pub total_creator_fees: BTreeMap<AssetKind, u128>,
    pub total_ppl_fees: BTreeMap<AssetKind, u128>,
    pub total_tti_fixed_fees: u128,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct DexState {
    pub config: DexConfig,
    pub asset_registry: BTreeMap<AssetKind, AssetRegistryEntry>,
    pub xrc_cache: BTreeMap<AssetKind, CachedXrcRate>,
    pub tti_price_history: VecDeque<(u64, u128)>,
    pub escrow: BTreeMap<(Principal, AssetKind), EscrowBalance>,
    pub is_escrow: BTreeMap<Principal, EscrowBalance>,
    pub satellite_escrow: BTreeMap<(Principal, Principal), EscrowBalance>,
    pub obligation_locks: BTreeMap<ObligationLockKey, ObligationLockRecord>,
    pub claimable: BTreeMap<(Principal, EscrowAsset), u128>,
    pub pools: BTreeMap<PoolPair, CorePool>,
    pub bootstrap_vaults: BTreeMap<PoolPair, BootstrapVault>,
    pub delistings: BTreeMap<PoolPair, DelistingRecord>,
    pub whitelisted_extra_assets: BTreeSet<Principal>,
    pub next_satellite_id: u64,
    pub satellite_pools: BTreeMap<u64, SatellitePool>,
    pub creator_accrued: BTreeMap<AssetKind, u128>,
    pub ppl_basket: BTreeMap<AssetKind, u128>,
    pub ppl_is_balance: u128,
    pub auto_compound: AutoCompoundState,
    pub fee_routing_modes: BTreeMap<AccountKey, FeeRoutingMode>,
    pub impaired_guarantors: BTreeSet<Principal>,
    pub recovery_interest_pot: BTreeMap<(Principal, AssetKind), u128>,
    pub minted_in_ep: BTreeMap<AccountKey, (u64, u128)>,
    pub epochs: EpochEngineState,
    pub fee_stats: FeeStats,
    pub seen_tx_keys: BTreeMap<(Principal, u64, u64), CachedTxOutcome>,
    pub reserve_burn_memos: BTreeMap<String, Vec<(AssetKind, Nat)>>,
    pub audit_events: VecDeque<String>,
    pub is_minting_fee_index_scale: u128,
    pub last_genesis_usd_per_is: u128,
}

impl Default for DexState {
    fn default() -> Self {
        Self {
            config: DexConfig::default(),
            asset_registry: BTreeMap::new(),
            xrc_cache: BTreeMap::new(),
            tti_price_history: VecDeque::new(),
            escrow: BTreeMap::new(),
            is_escrow: BTreeMap::new(),
            satellite_escrow: BTreeMap::new(),
            obligation_locks: BTreeMap::new(),
            claimable: BTreeMap::new(),
            pools: BTreeMap::new(),
            bootstrap_vaults: BTreeMap::new(),
            delistings: BTreeMap::new(),
            whitelisted_extra_assets: BTreeSet::new(),
            next_satellite_id: 1,
            satellite_pools: BTreeMap::new(),
            creator_accrued: BTreeMap::new(),
            ppl_basket: BTreeMap::new(),
            ppl_is_balance: 0,
            auto_compound: AutoCompoundState::default(),
            fee_routing_modes: BTreeMap::new(),
            impaired_guarantors: BTreeSet::new(),
            recovery_interest_pot: BTreeMap::new(),
            minted_in_ep: BTreeMap::new(),
            epochs: EpochEngineState::default(),
            fee_stats: FeeStats::default(),
            seen_tx_keys: BTreeMap::new(),
            reserve_burn_memos: BTreeMap::new(),
            audit_events: VecDeque::new(),
            is_minting_fee_index_scale: FEE_INDEX_SCALE,
            last_genesis_usd_per_is: GENESIS_IS_USD_E8S,
        }
    }
}

thread_local! {
    pub static MEMORY_MANAGER: RefCell<MemoryManager<DefaultMemoryImpl>> =
        RefCell::new(MemoryManager::init(DefaultMemoryImpl::default()));

    pub static STATE: RefCell<DexState> = RefCell::new(DexState::default());

    /// Transient per-principal re-entrancy lock (never serialized across upgrades).
    pub static IN_FLIGHT: RefCell<BTreeSet<Principal>> = RefCell::new(BTreeSet::new());

    /// Transient flag preventing overlapping timer ticks.
    pub static EPOCH_TIMER_BUSY: RefCell<bool> = const { RefCell::new(false) };
    pub static XRC_TIMER_BUSY: RefCell<bool> = const { RefCell::new(false) };
    /// Transient oracle-demand marker. Never serialized; a restart simply starts warm.
    pub static ORACLE_META: RefCell<OracleMeta> = const { RefCell::new(OracleMeta { last_demand_ns: 0 }) };
    pub static AUDIT_EVENTS: RefCell<VecDeque<String>> = const { RefCell::new(VecDeque::new()) };
}

#[derive(Clone, Copy, Default)]
pub struct OracleMeta {
    pub last_demand_ns: u64,
}

/// Marks that a user-facing flow needs a warm oracle.  The 60s timer uses this to stay on the
/// cheap active set while recently used, then backs off when the canister is idle.
pub fn note_oracle_demand() {
    let now_ns = ic_cdk::api::time();
    ORACLE_META.with(|m| m.borrow_mut().last_demand_ns = now_ns);
}

pub fn oracle_demand_ns() -> u64 {
    ORACLE_META.with(|m| m.borrow().last_demand_ns)
}

pub struct InFlightGuard(Principal);

impl InFlightGuard {
    pub fn acquire(caller: Principal) -> Result<Self, ProtocolError> {
        IN_FLIGHT.with(|f| {
            let mut set = f.borrow_mut();
            if !set.insert(caller) {
                return Err(ProtocolError::Busy(
                    "concurrent mutating operation in flight for caller".into(),
                ));
            }
            Ok(Self(caller))
        })
    }
}

impl Drop for InFlightGuard {
    fn drop(&mut self) {
        IN_FLIGHT.with(|f| {
            f.borrow_mut().remove(&self.0);
        });
    }
}

pub fn save_state_to_stable() {
    AUDIT_EVENTS.with(|ev| {
        let copy = ev.borrow().clone();
        STATE.with(|s| {
            s.borrow_mut().audit_events = copy;
        });
    });
    STATE.with(|s| {
        let bytes = Encode!(&*s.borrow()).expect("failed to candid-encode DexState");
        let len = bytes.len() as u64;
        MEMORY_MANAGER.with(|m| {
            let mut mem = m.borrow().get(MEM_STATE_ID);
            let mut writer = Writer::new(&mut mem, 0);
            writer
                .write(&len.to_le_bytes())
                .expect("stable length write failed");
            writer.write(&bytes).expect("stable state write failed");
        });
    });
}

pub fn load_state_from_stable() {
    MEMORY_MANAGER.with(|m| {
        let mem = m.borrow().get(MEM_STATE_ID);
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
        let mut buf = vec![0u8; len];
        if reader.read(&mut buf).is_err() {
            return;
        }
        if let Ok(decoded) = Decode!(&buf, DexState) {
            let ev = decoded.audit_events.clone();
            STATE.with(|s| *s.borrow_mut() = decoded);
            AUDIT_EVENTS.with(|a| *a.borrow_mut() = ev);
        }
    });
}

pub fn emit_event(event: String) {
    AUDIT_EVENTS.with(|ev| {
        let mut q = ev.borrow_mut();
        if q.len() >= 1_000 {
            q.pop_front();
        }
        q.push_back(event);
    });
}

pub fn seed_default_tti_registry(st: &mut DexState, tti_ledger: Principal) {
    st.asset_registry.insert(
        AssetKind::Tti,
        AssetRegistryEntry {
            asset: AssetKind::Tti,
            ledger: tti_ledger,
            decimals: TTI_DECIMALS,
            transfer_fee: TTI_TRANSFER_FEE_E8S,
            enabled: true,
        },
    );
}

pub fn is_protocol_account(st: &DexState, acct: Principal) -> bool {
    let self_id = ic_cdk::api::canister_self();
    if acct == self_id {
        return true;
    }
    if Some(acct) == st.config.reserve_core || Some(acct) == st.config.lending_core {
        return true;
    }
    false
}

/// Checks if an ICRC Account is a protocol-internal account exempt from `TTI_FIXED_FEE` or excluded from epoch fees.
pub fn is_minting_account(acct: &AccountKey, dex_id: Principal) -> bool {
    acct.owner == dex_id && acct.subaccount.is_none()
}

#[allow(dead_code)]
pub fn is_ppl_account(acct: &AccountKey, dex_id: Principal) -> bool {
    acct.owner == dex_id && acct.subaccount == Some(ppl_subaccount())
}

#[allow(dead_code)]
pub fn is_auto_compound_account(acct: &AccountKey, dex_id: Principal) -> bool {
    acct.owner == dex_id && acct.subaccount == Some(auto_compound_subaccount())
}

#[allow(dead_code)]
pub fn is_protocol_subaccount_for_seizure_or_reserve(
    acct: &AccountKey,
    reserve_id: Option<Principal>,
    lending_id: Option<Principal>,
) -> bool {
    if Some(acct.owner) == reserve_id {
        return matches!(
            acct.subaccount,
            Some(s) if s == reserve_free_is_subaccount()
                || s == borrower_default_vault_subaccount()
                || s == lender_recovery_vault_subaccount()
                || s == returned_tti_vault_subaccount()
        );
    }
    if Some(acct.owner) == lending_id {
        return acct.subaccount == Some(lending_machine_subaccount());
    }
    false
}

/// Charges internal TTI fixed fee (`100` base units -> `creator_accrued[TTI]`) before debiting a user's TTI (`I-31`, `§16.1`).
/// Protocol accounts pay `0`. Fails BEFORE any state mutation if user lacks `TTI_FIXED_FEE`.
pub fn charge_tti_fixed_fee(st: &mut DexState, account: Principal) -> Result<u128, ProtocolError> {
    if is_protocol_account(st, account) {
        return Ok(0);
    }
    let bal = st
        .escrow
        .get(&(account, AssetKind::Tti))
        .cloned()
        .unwrap_or_default();
    let avail: u128 = bal
        .available
        .0
        .try_into()
        .map_err(|_| ProtocolError::Overflow("TTI available balance overflow".into()))?;
    if avail < TTI_TRANSFER_FEE_E8S {
        return Err(ProtocolError::InsufficientEscrowBalance {
            required: TTI_TRANSFER_FEE_E8S.into(),
            available: avail.into(),
        });
    }
    let new_avail = avail - TTI_TRANSFER_FEE_E8S;
    let entry = st.escrow.entry((account, AssetKind::Tti)).or_default();
    entry.available = new_avail.into();
    *st.creator_accrued.entry(AssetKind::Tti).or_insert(0) += TTI_TRANSFER_FEE_E8S;
    st.fee_stats.total_tti_fixed_fees += TTI_TRANSFER_FEE_E8S;
    Ok(TTI_TRANSFER_FEE_E8S)
}

pub fn ensure_not_paused(st: &DexState) -> Result<(), ProtocolError> {
    if st.config.paused {
        return Err(ProtocolError::Paused("dex-core is paused".into()));
    }
    Ok(())
}

pub fn ensure_governance(st: &DexState, caller: Principal) -> Result<(), ProtocolError> {
    if caller != st.config.governance {
        return Err(ProtocolError::Unauthorized("governance only".into()));
    }
    Ok(())
}

pub fn ensure_reserve_core(st: &DexState, caller: Principal) -> Result<(), ProtocolError> {
    if st.config.reserve_core != Some(caller) {
        return Err(ProtocolError::Unauthorized("reserve-core only".into()));
    }
    Ok(())
}

pub fn check_or_record_tx_key(
    caller: Principal,
    key: &tti_types::ClientTxKey,
) -> Result<Option<CachedTxOutcome>, ProtocolError> {
    note_oracle_demand();
    if key.caller != caller {
        return Err(ProtocolError::Unauthorized(
            "ClientTxKey caller mismatch".into(),
        ));
    }
    let k = (key.caller, key.client_nonce, key.client_created_at_ns);
    Ok(STATE.with(|s| s.borrow().seen_tx_keys.get(&k).cloned()))
}

pub fn store_tx_outcome(
    key: &tti_types::ClientTxKey,
    summary: String,
    value_e8s: u128,
    now_ns: u64,
) {
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        if st.seen_tx_keys.len() > 20_000 {
            if let Some(first_key) = st.seen_tx_keys.keys().next().cloned() {
                st.seen_tx_keys.remove(&first_key);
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

pub fn asset_decimals(st: &DexState, asset: AssetKind) -> u8 {
    st.asset_registry
        .get(&asset)
        .map(|e| e.decimals)
        .unwrap_or_else(|| asset.default_decimals())
}

pub fn asset_ledger(st: &DexState, asset: AssetKind) -> Result<Principal, ProtocolError> {
    st.asset_registry
        .get(&asset)
        .filter(|e| e.enabled)
        .map(|e| e.ledger)
        .ok_or_else(|| {
            ProtocolError::InvalidInput(format!("asset {:?} ledger not registered", asset))
        })
}

pub fn health_snapshot() -> CanisterHealth {
    STATE.with(|s| {
        let cfg = &s.borrow().config;
        CanisterHealth {
            canister: "dex-core".to_string(),
            version: env!("CARGO_PKG_VERSION").to_string(),
            phase: cfg.phase,
            paused: cfg.paused,
            governance: cfg.governance,
        }
    })
}
