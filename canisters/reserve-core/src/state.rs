use candid::{CandidType, Decode, Encode, Nat, Principal};
use ic_stable_structures::memory_manager::{MemoryId, MemoryManager, VirtualMemory};
use ic_stable_structures::reader::Reader;
use ic_stable_structures::writer::Writer;
use ic_stable_structures::{DefaultMemoryImpl, Memory};
use serde::{Deserialize, Serialize};
use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet, VecDeque};
use tti_math::{
    EPOCH_DURATION_NS, MAX_CONV_SLIPPAGE_BPS, MAX_SLICE_IMPACT_BPS, TTI_DECIMALS, XRC_MAX_AGE_NS,
};
use tti_types::{
    AssetKind, AssetRegistryEntry, CanisterHealth, DexValuationSnapshot, ProtocolError,
    ProtocolPhase,
};

#[allow(dead_code)]
pub type VMem = VirtualMemory<DefaultMemoryImpl>;
pub const MEM_STATE_ID: MemoryId = MemoryId::new(0);

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct InitArgs {
    pub governance: Principal,
    pub tti_ledger: Principal,
    pub is_ledger: Principal,
    pub dex_core: Principal,
    pub xrc_canister: Principal,
    pub creator_fee_account: Principal,
    pub core_assets: Option<Vec<AssetRegistryEntry>>,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, Default)]
pub struct UpgradeArgs {
    pub governance: Option<Principal>,
    pub dex_core: Option<Principal>,
    pub xrc_canister: Option<Principal>,
    pub creator_fee_account: Option<Principal>,
    pub paused: Option<bool>,
    pub phase: Option<ProtocolPhase>,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct ReserveConfig {
    pub governance: Principal,
    pub tti_ledger: Principal,
    pub is_ledger: Principal,
    pub dex_core: Principal,
    pub lending_core: Option<Principal>,
    pub xrc_canister: Principal,
    pub creator_fee_account: Principal,
    pub phase: ProtocolPhase,
    pub paused: bool,
    pub total_minted_e8s: u128,
    pub c_active_e8s: u128,
    pub returned_tti_vault_e8s: u128,
    pub primary_mint_closed: bool,
    pub primary_mint_remainder_e8s: u128,
    pub auto_convert_mint_reserve_to_ckbtc: bool,
    pub lending_enabled: bool,
    pub epoch_duration_ns: u64,
    pub epoch_start_ns: u64,
    pub xrc_max_age_ns: u64,
    pub max_conversion_slippage_bps: u128,
    pub max_deferred_slice_impact_bps: u128,
    pub buffer_d13_bps: u128,
    pub stressed_24h_horizon_bps: u128,
    pub lending_cap_bps: u128,
    pub aggregate_cap_bps: u128,
}

impl Default for ReserveConfig {
    fn default() -> Self {
        Self {
            governance: Principal::anonymous(),
            tti_ledger: Principal::anonymous(),
            is_ledger: Principal::anonymous(),
            dex_core: Principal::anonymous(),
            lending_core: None,
            xrc_canister: Principal::anonymous(),
            creator_fee_account: Principal::anonymous(),
            phase: ProtocolPhase::Phase1Launch,
            paused: false,
            total_minted_e8s: 0,
            c_active_e8s: 0,
            returned_tti_vault_e8s: 0,
            primary_mint_closed: false,
            primary_mint_remainder_e8s: 0,
            auto_convert_mint_reserve_to_ckbtc: true,
            lending_enabled: false,
            epoch_duration_ns: EPOCH_DURATION_NS,
            epoch_start_ns: 0,
            xrc_max_age_ns: XRC_MAX_AGE_NS,
            max_conversion_slippage_bps: MAX_CONV_SLIPPAGE_BPS,
            max_deferred_slice_impact_bps: MAX_SLICE_IMPACT_BPS,
            buffer_d13_bps: 1_000, // 10% D-13
            stressed_24h_horizon_bps: 1_000,
            lending_cap_bps: tti_math::LENDING_CAP_R_EFF_BPS,
            aggregate_cap_bps: tti_math::AGGREGATE_CAP_R_EFF_BPS,
        }
    }
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct CachedXrcRate {
    pub price_usd_e8s: u128,
    pub fetched_at_ns: u64,
    pub xrc_timestamp: u64,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, Default)]
pub struct ReserveSubVault {
    pub total_is: u128,
    pub total_shares: u128,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub enum DefaultRecordStatus {
    Open,
    PaymentPending,
    Revived,
    Expired,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct DefaultRecord {
    pub id: u64,
    pub loan_id: u64,
    pub borrower: Principal,
    pub guarantor: Option<Principal>,
    pub debt_asset: AssetKind,
    pub base_deficit_e8s: u128,
    pub base_deficit_usd_e8s: u128,
    pub initial_is: u128,
    pub shares_remaining: u128,
    pub recovered_cash_e8s: u128,
    pub recovered_cash_usd_e8s: u128,
    pub seizure_epoch: u64,
    pub status: DefaultRecordStatus,
    pub locked_shares: u128,
    pub fee_seized_is: u128,
    pub pending_revival_memo: Option<Vec<u8>>,
    pub pending_revival_amount: u128,
    pub pending_revival_sigma: u128,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct RecoveryReleaseItem {
    pub guarantor: Principal,
    pub released_is: Nat,
    pub fully_recovered: bool,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, Default)]
pub struct GuarantorRecoveryEntry {
    pub default_ids: Vec<u64>,
    pub total_seized_shares: u128,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct RedemptionReceipt {
    pub id: String,
    pub caller: Principal,
    pub tti_amount_e8s: u128,
    pub rate_usd_e8s: u128,
    pub total_owed_ckbtc_e8s: u128,
    pub paid_ckbtc_e8s: u128,
    pub queued_ckbtc_e8s: u128,
    pub payout_asset: AssetKind,
    pub created_at_ns: u64,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct QueuedRedemption {
    pub id: String,
    pub caller: Principal,
    pub payout_asset: AssetKind,
    pub remaining_ckbtc_e8s: u128,
    pub created_at_ns: u64,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct PendingTier2Burn {
    pub rid: String,
    pub from_free: u128,
    pub from_borrower: u128,
    pub from_lender: u128,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, Default)]
pub struct LockedLoanTtiEntry {
    pub loan_id: u64,
    pub tti_e8s: u128,
    pub principal_usd_e8s: u128,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct MachineRegistration {
    pub machine_id: Principal,
    pub name: String,
    pub exposure_cap_bps: u128,
    pub current_exposure_usd_e8s: u128,
    pub is_locks_by_owner: BTreeMap<Principal, u128>,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct SealedBid {
    pub bid_id: u64,
    pub bidder: Principal,
    pub qty_tti_e8s: u128,
    pub price_usd_e8s: u128,
    pub deposit_asset: AssetKind,
    pub deposit_amount: u128,
    pub created_at_ns: u64,
    pub bid_order: u64,
    pub settled: bool,
    pub refunded: bool,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub enum TtiAuctionStatus {
    Open,
    Closed,
    Settled,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct ReturnedTtiAuction {
    pub id: u64,
    pub lot_from_vault_e8s: u128,
    pub lot_mint_remainder_e8s: u128,
    pub opened_at_ns: u64,
    pub closes_at_ns: u64,
    pub status: TtiAuctionStatus,
    pub reserve_price_usd_e8s: Option<u128>,
    pub bids: Vec<SealedBid>,
    pub next_bid_id: u64,
    pub settled_tti_e8s: u128,
    pub minted_remainder_used_e8s: u128,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub enum IsAuctionStatus {
    Open,
    Settled,
    Cancelled,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct SeizedIsAuction {
    pub id: u64,
    pub amount_is_e8s: u128,
    pub min_price_usd_e8s: u128,
    pub opened_at_ns: u64,
    pub closes_at_ns: u64,
    pub highest_bidder: Option<Principal>,
    pub highest_bid_asset: Option<AssetKind>,
    pub highest_bid_amount: u128,
    pub highest_bid_usd_e8s: u128,
    pub status: IsAuctionStatus,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct CachedTxOutcome {
    pub created_at_ns: u64,
    pub summary: String,
    pub value_e8s: u128,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, Default)]
pub struct ReserveState {
    pub config: ReserveConfig,
    pub asset_registry: BTreeMap<AssetKind, AssetRegistryEntry>,
    pub xrc_cache: BTreeMap<AssetKind, CachedXrcRate>,
    pub last_dex_snapshot: Option<(DexValuationSnapshot, u64)>,

    // Segregated asset books (`I-15`)
    pub a_liquid: BTreeMap<AssetKind, u128>,
    pub a_transit: BTreeMap<AssetKind, u128>,
    pub a_reserved: BTreeMap<AssetKind, u128>,
    pub redemption_fee_buffer: BTreeMap<AssetKind, u128>,
    pub acquired_ckbtc_basis_e8s: u128,

    // One-way conversion state (§5.2, §16.4)
    pub conversion_queue: BTreeSet<AssetKind>,
    pub conversion_in_flight: bool,

    // Redemptions & claimable payouts (§5.3, §5.4, §16.5)
    pub redemptions: BTreeMap<String, RedemptionReceipt>,
    pub redemption_queue: VecDeque<QueuedRedemption>,
    pub pending_burns: BTreeMap<String, PendingTier2Burn>,
    pub claimable: BTreeMap<(Principal, AssetKind), u128>,

    // Incremental §10.4 redeemable-value rule & cross-machine registry (`I-21`, `I-37`)
    pub locked_loan_tti: BTreeMap<u64, LockedLoanTtiEntry>,
    pub registered_machines: BTreeMap<Principal, MachineRegistration>,

    // Seizure vaults & lazy revival (`§10.2`, `§10.3`, `§16.6`, `§16.7`)
    pub reserve_free_is: ReserveSubVault,
    pub borrower_default_vault: ReserveSubVault,
    pub lender_recovery_vault: ReserveSubVault,
    pub borrower_defaults: BTreeMap<u64, DefaultRecord>,
    pub defaults_fifo: VecDeque<u64>,
    pub next_default_id: u64,
    pub guarantor_recovery: BTreeMap<Principal, GuarantorRecoveryEntry>,
    pub processed_recovery_epochs: BTreeMap<u64, Vec<RecoveryReleaseItem>>,

    // Phase-2 & Phase-3 Auctions (§11.1, §11.2)
    pub returned_tti_auctions: BTreeMap<u64, ReturnedTtiAuction>,
    pub next_tti_auction_id: u64,
    pub active_tti_auction_id: Option<u64>,
    pub tti_auction_duration_ns: u64,
    pub seized_is_auctions: BTreeMap<u64, SeizedIsAuction>,
    pub next_is_auction_id: u64,

    pub seen_tx_keys: BTreeMap<(Principal, u64, u64), CachedTxOutcome>,
    pub audit_events: VecDeque<String>,
}

thread_local! {
    static MEMORY_MANAGER: RefCell<MemoryManager<DefaultMemoryImpl>> =
        RefCell::new(MemoryManager::init(DefaultMemoryImpl::default()));
    pub static STATE: RefCell<ReserveState> = RefCell::new(ReserveState::default());
    static IN_FLIGHT: RefCell<BTreeSet<Principal>> = RefCell::new(BTreeSet::new());
    /// Prevents overlapping timer refreshes from multiplying oracle calls.
    pub static XRC_TIMER_BUSY: RefCell<bool> = const { RefCell::new(false) };
    /// Transient oracle-demand marker; a restart simply starts warm.
    pub static ORACLE_META: RefCell<OracleMeta> = const { RefCell::new(OracleMeta { last_demand_ns: 0 }) };
}

#[derive(Clone, Copy, Default)]
pub struct OracleMeta {
    pub last_demand_ns: u64,
}

pub fn note_oracle_demand() {
    let now_ns = ic_cdk::api::time();
    ORACLE_META.with(|m| m.borrow_mut().last_demand_ns = now_ns);
}

pub fn oracle_demand_ns() -> u64 {
    ORACLE_META.with(|m| m.borrow().last_demand_ns)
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

pub fn save_state_to_stable() {
    AUDIT_EVENTS.with(|ev| {
        let copy = ev.borrow().clone();
        STATE.with(|s| {
            s.borrow_mut().audit_events = copy;
        });
    });
    let bytes = STATE.with(|s| Encode!(&*s.borrow()).expect("failed to encode ReserveState"));
    MEMORY_MANAGER.with(|mm| {
        let mut mem = mm.borrow().get(MEM_STATE_ID);
        let len = bytes.len() as u64;
        let mut writer = Writer::new(&mut mem, 0);
        writer
            .write(&len.to_le_bytes())
            .expect("failed to write reserve state length");
        writer
            .write(&bytes)
            .expect("failed to write reserve state payload");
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
        if let Ok(decoded) = Decode!(&payload, ReserveState) {
            let ev = decoded.audit_events.clone();
            STATE.with(|s| *s.borrow_mut() = decoded);
            AUDIT_EVENTS.with(|a| *a.borrow_mut() = ev);
        }
    });
}

pub fn seed_default_tti_registry(st: &mut ReserveState, tti_ledger: Principal) {
    st.asset_registry
        .entry(AssetKind::Tti)
        .or_insert(AssetRegistryEntry {
            asset: AssetKind::Tti,
            ledger: tti_ledger,
            decimals: TTI_DECIMALS,
            transfer_fee: tti_math::TTI_TRANSFER_FEE_E8S,
            enabled: true,
        });
}

thread_local! {
    pub static AUDIT_EVENTS: RefCell<VecDeque<String>> = const { RefCell::new(VecDeque::new()) };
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

pub fn ensure_not_paused(st: &ReserveState) -> Result<(), ProtocolError> {
    if st.config.paused {
        return Err(ProtocolError::Paused("reserve-core is paused".into()));
    }
    Ok(())
}

pub fn ensure_governance(st: &ReserveState, caller: Principal) -> Result<(), ProtocolError> {
    if caller != st.config.governance {
        return Err(ProtocolError::Unauthorized("governance only".into()));
    }
    Ok(())
}

pub fn ensure_dex_or_governance(st: &ReserveState, caller: Principal) -> Result<(), ProtocolError> {
    if caller != st.config.dex_core && caller != st.config.governance {
        return Err(ProtocolError::Unauthorized(
            "dex-core or governance only".into(),
        ));
    }
    Ok(())
}

pub fn ensure_lending_or_governance(
    st: &ReserveState,
    caller: Principal,
) -> Result<(), ProtocolError> {
    if st.config.lending_core != Some(caller) && caller != st.config.governance {
        return Err(ProtocolError::Unauthorized(
            "lending-core or governance only".into(),
        ));
    }
    Ok(())
}

pub fn a_free_of(st: &ReserveState, asset: AssetKind) -> u128 {
    st.a_liquid
        .get(&asset)
        .copied()
        .unwrap_or(0)
        .saturating_sub(st.a_reserved.get(&asset).copied().unwrap_or(0))
}

pub fn asset_decimals(st: &ReserveState, asset: AssetKind) -> u8 {
    st.asset_registry
        .get(&asset)
        .map(|e| e.decimals)
        .unwrap_or_else(|| asset.default_decimals())
}

pub fn asset_ledger(st: &ReserveState, asset: AssetKind) -> Result<Principal, ProtocolError> {
    st.asset_registry
        .get(&asset)
        .filter(|e| e.enabled)
        .map(|e| e.ledger)
        .ok_or_else(|| {
            ProtocolError::InvalidInput(format!("asset {:?} ledger not registered", asset))
        })
}

pub fn asset_fee(st: &ReserveState, asset: AssetKind) -> u128 {
    st.asset_registry
        .get(&asset)
        .map(|e| e.transfer_fee)
        .unwrap_or(0)
}

pub fn check_tx_key(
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

pub fn health_snapshot() -> CanisterHealth {
    STATE.with(|s| {
        let cfg = &s.borrow().config;
        CanisterHealth {
            canister: "reserve-core".to_string(),
            version: env!("CARGO_PKG_VERSION").to_string(),
            phase: cfg.phase,
            paused: cfg.paused,
            governance: cfg.governance,
        }
    })
}
