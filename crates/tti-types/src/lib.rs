use candid::{CandidType, Nat, Principal};
use serde::{Deserialize, Serialize};

/// Protocol rollout phases defined in TTI_Spec_v2.4.
#[derive(
    CandidType, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord,
)]
pub enum ProtocolPhase {
    Phase1Launch,
    Phase2Auctions,
    Phase3Credit,
    Phase4YieldAssets,
    PhaseEMachines,
}

/// Canonical Core assets supported at Phase 1 launch (D-01 / W2.3).
/// Excludes TTI itself when representing non-TTI Reserve/pair rules; Tti included for pair taxonomy.
#[derive(
    CandidType, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord,
)]
pub enum AssetKind {
    CkBtc,
    CkEth,
    CkUsdc,
    CkUsdt,
    Icp,
    Tti,
}

impl AssetKind {
    pub const ALL: [AssetKind; 6] = [
        Self::CkBtc,
        Self::CkEth,
        Self::CkUsdc,
        Self::CkUsdt,
        Self::Icp,
        Self::Tti,
    ];

    pub const NON_TTI: [AssetKind; 5] = [
        Self::CkBtc,
        Self::CkEth,
        Self::CkUsdc,
        Self::CkUsdt,
        Self::Icp,
    ];

    pub const fn symbol(&self) -> &'static str {
        match self {
            Self::CkBtc => "ckBTC",
            Self::CkEth => "ckETH",
            Self::CkUsdc => "ckUSDC",
            Self::CkUsdt => "ckUSDT",
            Self::Icp => "ICP",
            Self::Tti => "TTI",
        }
    }

    pub const fn xrc_symbol(&self) -> &'static str {
        match self {
            Self::CkBtc => "BTC",
            Self::CkEth => "ETH",
            Self::CkUsdc => "USDC",
            Self::CkUsdt => "USDT",
            Self::Icp => "ICP",
            Self::Tti => "TTI",
        }
    }

    pub const fn is_stablecoin(&self) -> bool {
        matches!(self, Self::CkUsdc | Self::CkUsdt)
    }

    pub const fn default_decimals(&self) -> u8 {
        match self {
            Self::CkEth => 18,
            Self::CkUsdc | Self::CkUsdt => 6,
            Self::CkBtc | Self::Icp | Self::Tti => 8,
        }
    }

    pub const fn collateral_haircut_bps(&self) -> u128 {
        match self {
            Self::CkUsdc | Self::CkUsdt => 200, // 2%
            Self::CkBtc | Self::CkEth => 1_000, // 10%
            Self::Tti => 500,                   // 5% on r_redeem
            Self::Icp => 1_500,                 // 15%
        }
    }
}

/// Escrow asset identifier supporting Core assets, Global IS, and Phase-4 Satellite tokens.
#[derive(
    CandidType, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord,
)]
pub enum EscrowAsset {
    Core(AssetKind),
    Is,
    Satellite(Principal),
}

/// Registry entry for a Core (or IS) ledger canister.
#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct AssetRegistryEntry {
    pub asset: AssetKind,
    pub ledger: Principal,
    pub decimals: u8,
    pub transfer_fee: u128,
    pub enabled: bool,
}

/// Ordered canonical pool pair `(asset_a < asset_b)` for the 14-pair Phase-1 blueprint.
/// Invariant I-04 / I-06 permanently forbids a direct `ckUSDC/ckUSDT` pool.
#[derive(
    CandidType, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord,
)]
pub struct PoolPair {
    pub asset_a: AssetKind,
    pub asset_b: AssetKind,
}

impl PoolPair {
    pub fn canonical(a: AssetKind, b: AssetKind) -> Result<Self, ProtocolError> {
        if a == b {
            return Err(ProtocolError::InvalidInput(
                "pair assets must differ".into(),
            ));
        }
        let (asset_a, asset_b) = if a < b { (a, b) } else { (b, a) };
        if matches!((asset_a, asset_b), (AssetKind::CkUsdc, AssetKind::CkUsdt)) {
            return Err(ProtocolError::ForbiddenPair(
                "ckUSDC/ckUSDT direct pool is permanently excluded (I-04/I-06)".into(),
            ));
        }
        Ok(Self { asset_a, asset_b })
    }

    pub fn contains(&self, a: AssetKind) -> bool {
        self.asset_a == a || self.asset_b == a
    }

    pub fn other(&self, a: AssetKind) -> Option<AssetKind> {
        if self.asset_a == a {
            Some(self.asset_b)
        } else if self.asset_b == a {
            Some(self.asset_a)
        } else {
            None
        }
    }
}

/// Enumerates all 14 canonical Phase-1 Core pairs (ckUSDC/ckUSDT excluded).
pub fn all_canonical_core_pairs() -> Vec<PoolPair> {
    let mut out = Vec::new();
    for i in 0..AssetKind::ALL.len() {
        for j in (i + 1)..AssetKind::ALL.len() {
            if let Ok(p) = PoolPair::canonical(AssetKind::ALL[i], AssetKind::ALL[j]) {
                out.push(p);
            }
        }
    }
    out
}

/// Custodial clearinghouse escrow balance for a `(user, asset)` pair inside `dex-core` (W2.19).
#[derive(CandidType, Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct EscrowBalance {
    pub available: Nat,
    pub locked: Nat,
}

/// Sub-machine obligation lock key for forward-compatible Phase-E / Phase-3 escrow reservations (D-03).
#[derive(
    CandidType, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord,
)]
pub struct ObligationLockKey {
    pub machine_id: Principal,
    pub obligation_id: u64,
}

/// Caller-supplied idempotency key to prevent duplicate execution across async boundaries (I-25).
#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq, Hash)]
pub struct ClientTxKey {
    pub caller: Principal,
    pub client_nonce: u64,
    pub client_created_at_ns: u64,
}

/// Account epoch fee routing preference (§9.2).
#[derive(CandidType, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum FeeRoutingMode {
    #[default]
    ManualClaim,
    AutoCompound,
    AutoRecoveryThenCompound,
}

/// Out-Zap burn mode (§7, T-21, T-25).
#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub enum OutZapMode {
    /// Mode A: deliver exact pro-rata pool token slices in-kind into user escrow.
    RawBasket,
    /// Mode B: swap healthy slices in RAM into `target_asset`, deliver quarantined slices in-kind.
    SingleAsset {
        target_asset: AssetKind,
        min_out: Nat,
    },
    /// Mode C: bounded <= 6 ledger transfers (reduces multi-pool slices cleanly to <= 6 outputs).
    BoundedTransfers { preferred_asset: AssetKind },
}

/// Pool quarantine state (D-07, D-11).
#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq, Default)]
pub enum QuarantineStatus {
    #[default]
    Healthy,
    Quarantined {
        reason: String,
        triggered_at_ns: u64,
    },
}

/// Snapshot of a live Core pool returned by `dex-core` queries & valuation snapshots.
#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct CorePoolView {
    pub pair: PoolPair,
    pub reserve_a: Nat,
    pub reserve_b: Nat,
    pub safe_reserve_a: Nat,
    pub safe_reserve_b: Nat,
    pub tvl_usd_e8s: Nat,
    pub safe_tvl_usd_e8s: Nat,
    pub weight_bps: u64,
    pub quarantine: QuarantineStatus,
    pub delisting_deadline_ns: Option<u64>,
    pub created_at_ns: u64,
}

/// Snapshot passed from `dex-core` to `reserve-core` for look-through `b`, `V_IS_reserve`, `alpha_res`, etc.
#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct DexValuationSnapshot {
    pub committed_total_is: Nat,
    pub total_is_supply: Nat,
    pub ppl_is_balance: Nat,
    pub auto_compound_is_balance: Nat,
    pub current_epoch: u64,
    pub p_bar_tti_usd_e8s: Option<Nat>,
    pub twap_tti_24h_usd_e8s: Option<Nat>,
    pub pools: Vec<CorePoolView>,
    pub xrc_prices_usd_e8s: Vec<(AssetKind, Nat, u64)>,
}

/// Basic canister status / health summary shared across v2.4 protocol canisters.
#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct CanisterHealth {
    pub canister: String,
    pub version: String,
    pub phase: ProtocolPhase,
    pub paused: bool,
    pub governance: Principal,
}

/// Shared valuation and risk snapshot served by `reserve-core` to `lending-core` (`I-13`, `I-24`, `§16.8`).
#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct LendingRiskContext {
    pub asset: AssetKind,
    pub r_redeem_usd_e8s: Nat,
    pub r_eff_usd_e8s: Nat,
    pub v_is_reserve_usd_e8s: Nat,
    pub v_is_recoverable_usd_e8s: Nat,
    pub headroom_usd_e8s: Nat,
    pub a_free_usd_e8s: Nat,
    pub excess_e_usd_e8s: Nat,
    pub excess_is_deficit: bool,
    pub xrc_fresh: bool,
    pub lending_enabled: bool,
    pub current_epoch: u64,
    pub epoch_duration_ns: u64,
    pub epoch_start_ns: u64,
    pub committed_total_is: Nat,
    pub pool_tti_safe_total_e8s: Nat,
    pub asset_prices_usd_e8s: Vec<(AssetKind, Nat)>,
    pub core_assets: Vec<AssetRegistryEntry>,
    pub is_ledger: Principal,
    pub tti_ledger: Principal,
}

/// Typed protocol errors shared by `dex-core`, `reserve-core`, and `lending-core`.
#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub enum ProtocolError {
    Unauthorized(String),
    Paused(String),
    PhaseNotActive(String),
    InvalidInput(String),
    ForbiddenPair(String),
    InsufficientEscrowBalance { required: Nat, available: Nat },
    DuplicateTx { key: String },
    Overflow(String),
    LedgerError(String),
    OracleStaleOrUnavailable(String),
    NotImplemented(String),
    Quarantined(String),
    BelowThreshold(String),
    OffParity(String),
    SlippageExceeded(String),
    ImpactExceeded(String),
    CooldownActive(String),
    Busy(String),
    CapReached(String),
    LiquidityLimit(String),
    MachineCapacity(String),
    NotRevivable(String),
    WindowClosed(String),
    PaymentPending(String),
    Pending(String),
    NotFound(String),
}

// ---------- Canonical XRC Candid Types ----------

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum XrcAssetClass {
    Cryptocurrency,
    FiatCurrency,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct XrcAsset {
    pub symbol: String,
    pub class: XrcAssetClass,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct GetExchangeRateRequest {
    pub base_asset: XrcAsset,
    pub quote_asset: XrcAsset,
    pub timestamp: Option<u64>,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct ExchangeRateMetadata {
    pub decimals: u32,
    pub base_asset_num_received_rates: u64,
    pub base_asset_num_queried_sources: u64,
    pub quote_asset_num_received_rates: u64,
    pub quote_asset_num_queried_sources: u64,
    pub standard_deviation: u64,
    pub forex_timestamp: Option<u64>,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct ExchangeRate {
    pub base_asset: XrcAsset,
    pub quote_asset: XrcAsset,
    pub timestamp: u64,
    pub rate: u64,
    pub metadata: ExchangeRateMetadata,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub enum ExchangeRateError {
    AnonymousPrincipalNotAllowed,
    Pending,
    CryptoBaseAssetNotFound,
    CryptoQuoteAssetNotFound,
    StablecoinRateNotFound,
    StablecoinRateTooFewRates,
    StablecoinRateZeroRate,
    ForexInvalidTimestamp,
    ForexBaseAssetNotFound,
    ForexQuoteAssetNotFound,
    ForexAssetsNotFound,
    RateLimited,
    NotEnoughCycles,
    FailedToAcceptCycles,
    InconsistentRatesReceived,
    Other { code: u32, description: String },
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub enum GetExchangeRateResult {
    Ok(ExchangeRate),
    Err(ExchangeRateError),
}

// ---------- Canonical Protocol Subaccount Constants ----------

/// Non-burnable subaccount on `tti-ledger` held by `reserve-core` for the Returned-TTI Vault.
pub const fn returned_tti_vault_subaccount() -> [u8; 32] {
    let mut b = [0u8; 32];
    b[0] = b'R';
    b[1] = b'T';
    b[2] = b'V';
    b[31] = 1;
    b
}

/// Non-transferable, non-burnable PPL subaccount on `is-ledger` owned by `dex-core`.
pub const fn ppl_subaccount() -> [u8; 32] {
    let mut b = [0u8; 32];
    b[0] = b'P';
    b[1] = b'P';
    b[2] = b'L';
    b[31] = 2;
    b
}

/// Mutualized Auto-Compound subaccount on `is-ledger` owned by `dex-core`.
pub const fn auto_compound_subaccount() -> [u8; 32] {
    let mut b = [0u8; 32];
    b[0] = b'A';
    b[1] = b'C';
    b[2] = b'V';
    b[31] = 3;
    b
}

/// Seizure sub-vault: ReserveFreeIS subaccount on `is-ledger` owned by `reserve-core`.
pub const fn reserve_free_is_subaccount() -> [u8; 32] {
    let mut b = [0u8; 32];
    b[0] = b'R';
    b[1] = b'F';
    b[2] = b'I';
    b[31] = 4;
    b
}

/// Seizure sub-vault: BorrowerDefaultVault subaccount on `is-ledger` owned by `reserve-core`.
pub const fn borrower_default_vault_subaccount() -> [u8; 32] {
    let mut b = [0u8; 32];
    b[0] = b'B';
    b[1] = b'D';
    b[2] = b'V';
    b[31] = 5;
    b
}

/// Seizure sub-vault: LenderRecoveryVault subaccount on `is-ledger` owned by `reserve-core`.
pub const fn lender_recovery_vault_subaccount() -> [u8; 32] {
    let mut b = [0u8; 32];
    b[0] = b'L';
    b[1] = b'R';
    b[2] = b'V';
    b[31] = 6;
    b
}

/// Lending machine pooled guarantor subaccount on `is-ledger` owned by `lending-core`.
pub const fn lending_machine_subaccount() -> [u8; 32] {
    let mut b = [0u8; 32];
    b[0] = b'L';
    b[1] = b'M';
    b[2] = b'A';
    b[31] = 7;
    b
}

/// Deterministic user/protocol subaccount derived from a tag + principal for guarantor/escrow accounts.
pub fn tagged_principal_subaccount(tag: [u8; 3], p: Principal) -> [u8; 32] {
    let mut b = [0u8; 32];
    b[0..3].copy_from_slice(&tag);
    let raw = p.as_slice();
    let len = raw.len().min(29);
    b[3..3 + len].copy_from_slice(&raw[..len]);
    b
}
