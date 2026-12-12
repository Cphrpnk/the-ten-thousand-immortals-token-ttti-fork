import type { ActorSubclass } from "@icp-sdk/core/agent";
import type { IDL } from "@icp-sdk/core/candid";
import type { Principal } from "@icp-sdk/core/principal";

export type Opt<T> = [] | [T];

export interface AccountKey {
  owner: Principal;
  subaccount: Opt<Uint8Array>;
}

export type AssetKind =
  | { Icp: null }
  | { Tti: null }
  | { CkUsdc: null }
  | { CkUsdt: null }
  | { CkBtc: null }
  | { CkEth: null };

export interface AssetRegistryEntry {
  decimals: number;
  asset: AssetKind;
  transfer_fee: bigint;
  enabled: boolean;
  ledger: Principal;
}

export interface AutoCompoundPositionView {
  shares: bigint;
  estimated_is: bigint;
  total_shares: bigint;
  total_vault_is: bigint;
}

export interface PoolPair {
  asset_a: AssetKind;
  asset_b: AssetKind;
}

export interface BootstrapStatusView {
  is_live: boolean;
  total_a: bigint;
  total_b: bigint;
  pair: PoolPair;
  contributors_count: bigint;
  val_b_usd_e8s: bigint;
  val_a_usd_e8s: bigint;
  ready_to_finalize: boolean;
}

export interface CachedXrcRate {
  fetched_at_ns: bigint;
  price_usd_e8s: bigint;
  xrc_timestamp: bigint;
}

export type ProtocolPhase =
  | { Phase3Credit: null }
  | { Phase2Auctions: null }
  | { Phase4YieldAssets: null }
  | { PhaseEMachines: null }
  | { Phase1Launch: null };

export interface CanisterHealth {
  version: string;
  canister: string;
  phase: ProtocolPhase;
  governance: Principal;
  paused: boolean;
}

export interface ClientTxKey {
  caller: Principal;
  client_created_at_ns: bigint;
  client_nonce: bigint;
}

export interface ClosedEpochRecord {
  start_ns: bigint;
  fee_pot: Array<[AssetKind, bigint]>;
  epoch: bigint;
  account_integrals: Array<[AccountKey, bigint]>;
  synced_block_tip: bigint;
  total_integral: bigint;
  distributed_totals: Array<[AssetKind, bigint]>;
  end_ns: bigint;
}

export type QuarantineStatus =
  | { Healthy: null }
  | { Quarantined: { triggered_at_ns: bigint; reason: string } };

export interface CorePoolView {
  tvl_usd_e8s: bigint;
  pair: PoolPair;
  delisting_deadline_ns: Opt<bigint>;
  weight_bps: bigint;
  safe_tvl_usd_e8s: bigint;
  created_at_ns: bigint;
  reserve_a: bigint;
  reserve_b: bigint;
  safe_reserve_a: bigint;
  safe_reserve_b: bigint;
  quarantine: QuarantineStatus;
}

export interface DexConfig {
  lending_core: Opt<Principal>;
  committed_total_is: bigint;
  tti_ledger: Principal;
  is_ledger: Principal;
  epoch_duration_ns: bigint;
  lending_enabled: boolean;
  max_core_pools: bigint;
  xrc_canister: Principal;
  auto_compound_enabled: boolean;
  reserve_core: Opt<Principal>;
  phase: ProtocolPhase;
  governance: Principal;
  paused: boolean;
  creator_fee_account: Principal;
  xrc_max_age_ns: bigint;
  max_zap_impact_bps: bigint;
}

export interface DexValuationSnapshot {
  committed_total_is: bigint;
  current_epoch: bigint;
  auto_compound_is_balance: bigint;
  ppl_is_balance: bigint;
  total_is_supply: bigint;
  p_bar_tti_usd_e8s: Opt<bigint>;
  twap_tti_24h_usd_e8s: Opt<bigint>;
  pools: Array<CorePoolView>;
  xrc_prices_usd_e8s: Array<[AssetKind, bigint, bigint]>;
}

export type EscrowAsset =
  | { Is: null }
  | { Core: AssetKind }
  | { Satellite: Principal };

export interface EscrowBalance {
  locked: bigint;
  available: bigint;
}

export interface TestIcpFaucetStatus {
  amount: bigint;
  claimed_at: Opt<bigint>;
  can_claim_at: Opt<bigint>;
}

export interface TestCkusdcFaucetStatus {
  amount: bigint;
  claimed_at: Opt<bigint>;
  can_claim_at: Opt<bigint>;
}

export type FeeRoutingMode =
  | { ManualClaim: null }
  | { AutoRecoveryThenCompound: null }
  | { AutoCompound: null };

export interface FeeStats {
  total_tti_fixed_fees: bigint;
  total_ppl_fees: Array<[AssetKind, bigint]>;
  total_lp_fees: Array<[AssetKind, bigint]>;
  total_creator_fees: Array<[AssetKind, bigint]>;
}

export interface GlobalIsMetadata {
  committed_total_is: bigint;
  live_pools_count: bigint;
  current_epoch: bigint;
  auto_compound_is_balance: bigint;
  is_ledger: Principal;
  ppl_is_balance: bigint;
  epoch_duration_ns: bigint;
  v_is_market_usd_e8s: bigint;
}

export interface ObligationLockKey {
  obligation_id: bigint;
  machine_id: Principal;
}

export type OutZapMode =
  | { RawBasket: null }
  | { BoundedTransfers: { preferred_asset: AssetKind } }
  | { SingleAsset: { min_out: bigint; target_asset: AssetKind } };

export interface PplStatusView {
  ppl_is_balance: bigint;
  ppl_account: AccountKey;
  pending_basket_usd_e8s: bigint;
  pending_basket: Array<[AssetKind, bigint]>;
}

export type ProtocolError =
  | { PhaseNotActive: string }
  | { CapReached: string }
  | { Overflow: string }
  | { Paused: string }
  | { InvalidInput: string }
  | { Busy: string }
  | { LiquidityLimit: string }
  | { DuplicateTx: { key: string } }
  | { CooldownActive: string }
  | { NotFound: string }
  | { InsufficientEscrowBalance: { available: bigint; required: bigint } }
  | { NotRevivable: string }
  | { BelowThreshold: string }
  | { LedgerError: string }
  | { Unauthorized: string }
  | { MachineCapacity: string }
  | { OffParity: string }
  | { PaymentPending: string }
  | { ForbiddenPair: string }
  | { WindowClosed: string }
  | { OracleStaleOrUnavailable: string }
  | { ImpactExceeded: string }
  | { NotImplemented: string }
  | { Quarantined: string }
  | { SlippageExceeded: string }
  | { Pending: string };

export type DexResult<T> = { Ok: T } | { Err: ProtocolError };

export interface SatellitePool {
  id: bigint;
  token_a: Principal;
  token_b: Principal;
  total_shares: bigint;
  reserve_a: bigint;
  reserve_b: bigint;
  lp_shares: Array<[Principal, bigint]>;
}

export interface DexCoreService {
  add_satellite_liquidity: (
    poolId: bigint,
    amountA: bigint,
    amountB: bigint,
  ) => Promise<DexResult<bigint>>;
  announce_pair_delisting: (pair: PoolPair) => Promise<DexResult<bigint>>;
  attempt_burn_or_transfer_ppl_is: () => Promise<DexResult<null>>;
  burn_global_is: (
    amount: bigint,
    mode: OutZapMode,
    txKey: ClientTxKey,
  ) => Promise<DexResult<Array<[AssetKind, bigint]>>>;
  burn_reserve_is_in_kind: (
    subaccount: Opt<Uint8Array>,
    amount: bigint,
    memo: Uint8Array,
  ) => Promise<DexResult<Array<[AssetKind, bigint]>>>;
  claim_creator_fees: (
    txKey: ClientTxKey,
  ) => Promise<DexResult<Array<[AssetKind, bigint]>>>;
  claim_delisted_pool: (
    pair: PoolPair,
  ) => Promise<DexResult<[bigint, bigint]>>;
  claim_fee_basket: () => Promise<DexResult<Array<[AssetKind, bigint]>>>;
  claim_test_icp: () => Promise<DexResult<bigint>>;
  claim_test_ckusdc: () => Promise<DexResult<bigint>>;
  claim_fees_as: (
    targetAsset: AssetKind,
    minOut: bigint,
  ) => Promise<DexResult<Array<[AssetKind, bigint]>>>;
  create_satellite_pool: (
    tokenA: Principal,
    tokenB: Principal,
  ) => Promise<DexResult<bigint>>;
  credit_recovery_interest: (
    user: Principal,
    asset: AssetKind,
    amount: bigint,
  ) => Promise<DexResult<null>>;
  deposit: (
    asset: AssetKind,
    amount: bigint,
    txKey: ClientTxKey,
  ) => Promise<DexResult<bigint>>;
  deposit_is: (amount: bigint, txKey: ClientTxKey) => Promise<DexResult<bigint>>;
  execute_pair_delisting: (pair: PoolPair) => Promise<DexResult<null>>;
  finalize_bootstrap_pool: (
    pair: PoolPair,
  ) => Promise<DexResult<BootstrapStatusView>>;
  get_asset_registry: () => Promise<Array<AssetRegistryEntry>>;
  get_test_icp_faucet_status: () => Promise<TestIcpFaucetStatus>;
  get_test_ckusdc_faucet_status: () => Promise<TestCkusdcFaucetStatus>;
  get_audit_events: () => Promise<Array<string>>;
  get_auto_compound_position: (
    owner: Principal,
  ) => Promise<AutoCompoundPositionView>;
  get_bootstrap_status: (
    pair: PoolPair,
  ) => Promise<DexResult<BootstrapStatusView>>;
  get_claimable_balance: (
    owner: Principal,
    asset: EscrowAsset,
  ) => Promise<bigint>;
  get_closed_epoch_proof: (
    epoch: bigint,
  ) => Promise<DexResult<ClosedEpochRecord>>;
  get_config: () => Promise<DexConfig>;
  get_dex_valuation_snapshot: () => Promise<DexValuationSnapshot>;
  get_escrow_balance: (
    owner: Principal,
    asset: AssetKind,
  ) => Promise<EscrowBalance>;
  get_fee_split_stats: () => Promise<FeeStats>;
  get_global_is_metadata: () => Promise<GlobalIsMetadata>;
  get_is_escrow_balance: (owner: Principal) => Promise<EscrowBalance>;
  get_pool_quarantine_status: (
    pair: PoolPair,
  ) => Promise<DexResult<QuarantineStatus>>;
  get_pool_weights_and_twaps: () => Promise<Array<CorePoolView>>;
  get_ppl_status: () => Promise<PplStatusView>;
  get_xrc_prices: () => Promise<Array<[AssetKind, CachedXrcRate]>>;
  health: () => Promise<CanisterHealth>;
  list_dormant_whitelisted_pairs: () => Promise<Array<PoolPair>>;
  list_live_core_is_pools: () => Promise<Array<CorePoolView>>;
  list_satellite_pools: () => Promise<Array<SatellitePool>>;
  lock_for_obligation: (
    key: ObligationLockKey,
    owner: Principal,
    asset: AssetKind,
    amount: bigint,
  ) => Promise<DexResult<null>>;
  mint_is_with_5050_netted_zap: (
    assetA: AssetKind,
    assetB: AssetKind,
    amountA: bigint,
    amountB: bigint,
    minIsOut: bigint,
    txKey: ClientTxKey,
  ) => Promise<DexResult<bigint>>;
  pledge_bootstrap_pool: (
    pair: PoolPair,
    amountA: bigint,
    amountB: bigint,
    txKey: ClientTxKey,
  ) => Promise<DexResult<BootstrapStatusView>>;
  quote_max_conversion_slice: (
    asset: AssetKind,
    maxImpactBps: bigint,
  ) => Promise<DexResult<[bigint, bigint]>>;
  ensure_oracle: (assets: Array<AssetKind>) => Promise<DexResult<null>>;
  refresh_xrc_now: () => Promise<DexResult<null>>;
  register_core_asset: (entry: AssetRegistryEntry) => Promise<DexResult<null>>;
  remove_satellite_liquidity: (
    poolId: bigint,
    shares: bigint,
  ) => Promise<DexResult<[bigint, bigint]>>;
  reserve_mint_is_for_user: (
    owner: Principal,
    assetA: AssetKind,
    assetB: AssetKind,
    amountA: bigint,
    amountB: bigint,
    allowCreate: boolean,
    memo: Uint8Array,
  ) => Promise<DexResult<bigint>>;
  reserve_recover_tti: (
    amount: bigint,
    memo: Uint8Array,
  ) => Promise<DexResult<bigint>>;
  reserve_swap_exact_in: (
    fromAsset: AssetKind,
    amountIn: bigint,
    toAsset: AssetKind,
    minOut: bigint,
    maxImpactBps: bigint,
    memo: Uint8Array,
  ) => Promise<DexResult<bigint>>;
  reserve_swap_exact_out: (
    fromAsset: AssetKind,
    maxIn: bigint,
    toAsset: AssetKind,
    amountOut: bigint,
    memo: Uint8Array,
  ) => Promise<DexResult<[bigint, bigint]>>;
  retry_claim_internal_subaccount: (asset: EscrowAsset) => Promise<DexResult<bigint>>;
  set_auto_compound_enabled: (enabled: boolean) => Promise<DexResult<null>>;
  set_creator_fee_account: (account: Principal) => Promise<DexResult<null>>;
  set_epoch_duration_ns: (durationNs: bigint) => Promise<DexResult<null>>;
  set_fee_routing_mode: (mode: FeeRoutingMode) => Promise<DexResult<null>>;
  set_guarantor_impairment: (
    guarantor: Principal,
    impaired: boolean,
  ) => Promise<DexResult<null>>;
  set_lending_core: (canister: Principal) => Promise<DexResult<null>>;
  set_lending_enabled: (enabled: boolean) => Promise<DexResult<null>>;
  set_paused: (paused: boolean) => Promise<DexResult<null>>;
  set_phase: (phase: ProtocolPhase) => Promise<DexResult<null>>;
  set_quarantine_status: (
    pair: PoolPair,
    status: QuarantineStatus,
  ) => Promise<DexResult<null>>;
  set_reserve_core: (canister: Principal) => Promise<DexResult<null>>;
  set_xrc_max_age_ns: (maxAgeNs: bigint) => Promise<DexResult<null>>;
  settle_obligation: (
    key: ObligationLockKey,
    recipient: Principal,
    amount: bigint,
  ) => Promise<DexResult<null>>;
  swap_exact_in_core: (
    fromAsset: AssetKind,
    toAsset: AssetKind,
    amountIn: bigint,
    minOut: bigint,
    txKey: ClientTxKey,
  ) => Promise<DexResult<bigint>>;
  swap_exact_out_core: (
    fromAsset: AssetKind,
    toAsset: AssetKind,
    amountOut: bigint,
    maxIn: bigint,
    txKey: ClientTxKey,
  ) => Promise<DexResult<bigint>>;
  swap_satellite_exact_in: (
    poolId: bigint,
    tokenIn: Principal,
    amountIn: bigint,
    minOut: bigint,
  ) => Promise<DexResult<bigint>>;
  sync_epochs_and_route: () => Promise<DexResult<bigint>>;
  unlock_obligation: (key: ObligationLockKey) => Promise<DexResult<null>>;
  whitelist_extra_asset: (ledger: Principal) => Promise<DexResult<null>>;
  withdraw: (
    asset: AssetKind,
    amount: bigint,
    txKey: ClientTxKey,
  ) => Promise<DexResult<bigint>>;
  withdraw_auto_compound_is: (shares: bigint) => Promise<DexResult<bigint>>;
  withdraw_bootstrap_pledge: (
    pair: PoolPair,
    asset: AssetKind,
    amount: bigint,
  ) => Promise<DexResult<BootstrapStatusView>>;
  withdraw_is: (amount: bigint, txKey: ClientTxKey) => Promise<DexResult<bigint>>;
}

export type DexCoreActor = ActorSubclass<DexCoreService>;

export const dexCoreIdlFactory: IDL.InterfaceFactory = ({ IDL }) => {
  const AssetKind = IDL.Variant({
    Icp: IDL.Null,
    Tti: IDL.Null,
    CkUsdc: IDL.Null,
    CkUsdt: IDL.Null,
    CkBtc: IDL.Null,
    CkEth: IDL.Null,
  });
  const AssetRegistryEntry = IDL.Record({
    decimals: IDL.Nat8,
    asset: AssetKind,
    transfer_fee: IDL.Nat,
    enabled: IDL.Bool,
    ledger: IDL.Principal,
  });
  const PoolPair = IDL.Record({ asset_a: AssetKind, asset_b: AssetKind });
  const ProtocolError = IDL.Variant({
    PhaseNotActive: IDL.Text,
    CapReached: IDL.Text,
    Overflow: IDL.Text,
    Paused: IDL.Text,
    InvalidInput: IDL.Text,
    Busy: IDL.Text,
    LiquidityLimit: IDL.Text,
    DuplicateTx: IDL.Record({ key: IDL.Text }),
    CooldownActive: IDL.Text,
    NotFound: IDL.Text,
    InsufficientEscrowBalance: IDL.Record({
      available: IDL.Nat,
      required: IDL.Nat,
    }),
    NotRevivable: IDL.Text,
    BelowThreshold: IDL.Text,
    LedgerError: IDL.Text,
    Unauthorized: IDL.Text,
    MachineCapacity: IDL.Text,
    OffParity: IDL.Text,
    PaymentPending: IDL.Text,
    ForbiddenPair: IDL.Text,
    WindowClosed: IDL.Text,
    OracleStaleOrUnavailable: IDL.Text,
    ImpactExceeded: IDL.Text,
    NotImplemented: IDL.Text,
    Quarantined: IDL.Text,
    SlippageExceeded: IDL.Text,
    Pending: IDL.Text,
  });
  const Result = IDL.Variant({ Ok: IDL.Nat, Err: ProtocolError });
  const Result_1 = IDL.Variant({ Ok: IDL.Nat64, Err: ProtocolError });
  const Result_2 = IDL.Variant({ Ok: IDL.Null, Err: ProtocolError });
  const Result_3 = IDL.Variant({
    Ok: IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat)),
    Err: ProtocolError,
  });
  const Result_4 = IDL.Variant({
    Ok: IDL.Tuple(IDL.Nat, IDL.Nat),
    Err: ProtocolError,
  });
  const BootstrapStatusView = IDL.Record({
    is_live: IDL.Bool,
    total_a: IDL.Nat,
    total_b: IDL.Nat,
    pair: PoolPair,
    contributors_count: IDL.Nat64,
    val_b_usd_e8s: IDL.Nat,
    val_a_usd_e8s: IDL.Nat,
    ready_to_finalize: IDL.Bool,
  });
  const Result_5 = IDL.Variant({
    Ok: BootstrapStatusView,
    Err: ProtocolError,
  });
  const AccountKey = IDL.Record({
    owner: IDL.Principal,
    subaccount: IDL.Opt(IDL.Vec(IDL.Nat8)),
  });
  const ClosedEpochRecord = IDL.Record({
    start_ns: IDL.Nat64,
    fee_pot: IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat)),
    epoch: IDL.Nat64,
    account_integrals: IDL.Vec(IDL.Tuple(AccountKey, IDL.Nat)),
    synced_block_tip: IDL.Nat64,
    total_integral: IDL.Nat,
    distributed_totals: IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat)),
    end_ns: IDL.Nat64,
  });
  const Result_6 = IDL.Variant({
    Ok: ClosedEpochRecord,
    Err: ProtocolError,
  });
  const QuarantineStatus = IDL.Variant({
    Healthy: IDL.Null,
    Quarantined: IDL.Record({ triggered_at_ns: IDL.Nat64, reason: IDL.Text }),
  });
  const Result_7 = IDL.Variant({
    Ok: QuarantineStatus,
    Err: ProtocolError,
  });
  const TestIcpFaucetStatus = IDL.Record({
    amount: IDL.Nat,
    claimed_at: IDL.Opt(IDL.Nat64),
    can_claim_at: IDL.Opt(IDL.Nat64),
  });
  const TestCkusdcFaucetStatus = IDL.Record({
    amount: IDL.Nat,
    claimed_at: IDL.Opt(IDL.Nat64),
    can_claim_at: IDL.Opt(IDL.Nat64),
  });
  const ClientTxKey = IDL.Record({
    caller: IDL.Principal,
    client_created_at_ns: IDL.Nat64,
    client_nonce: IDL.Nat64,
  });
  const OutZapMode = IDL.Variant({
    RawBasket: IDL.Null,
    BoundedTransfers: IDL.Record({ preferred_asset: AssetKind }),
    SingleAsset: IDL.Record({ min_out: IDL.Nat, target_asset: AssetKind }),
  });
  const AutoCompoundPositionView = IDL.Record({
    shares: IDL.Nat,
    estimated_is: IDL.Nat,
    total_shares: IDL.Nat,
    total_vault_is: IDL.Nat,
  });
  const EscrowAsset = IDL.Variant({
    Is: IDL.Null,
    Core: AssetKind,
    Satellite: IDL.Principal,
  });
  const ProtocolPhase = IDL.Variant({
    Phase3Credit: IDL.Null,
    Phase2Auctions: IDL.Null,
    Phase4YieldAssets: IDL.Null,
    PhaseEMachines: IDL.Null,
    Phase1Launch: IDL.Null,
  });
  const DexConfig = IDL.Record({
    lending_core: IDL.Opt(IDL.Principal),
    committed_total_is: IDL.Nat,
    tti_ledger: IDL.Principal,
    is_ledger: IDL.Principal,
    epoch_duration_ns: IDL.Nat64,
    lending_enabled: IDL.Bool,
    max_core_pools: IDL.Nat64,
    xrc_canister: IDL.Principal,
    auto_compound_enabled: IDL.Bool,
    reserve_core: IDL.Opt(IDL.Principal),
    phase: ProtocolPhase,
    governance: IDL.Principal,
    paused: IDL.Bool,
    creator_fee_account: IDL.Principal,
    xrc_max_age_ns: IDL.Nat64,
    max_zap_impact_bps: IDL.Nat,
  });
  const CorePoolView = IDL.Record({
    tvl_usd_e8s: IDL.Nat,
    pair: PoolPair,
    delisting_deadline_ns: IDL.Opt(IDL.Nat64),
    weight_bps: IDL.Nat64,
    safe_tvl_usd_e8s: IDL.Nat,
    created_at_ns: IDL.Nat64,
    reserve_a: IDL.Nat,
    reserve_b: IDL.Nat,
    safe_reserve_a: IDL.Nat,
    safe_reserve_b: IDL.Nat,
    quarantine: QuarantineStatus,
  });
  const DexValuationSnapshot = IDL.Record({
    committed_total_is: IDL.Nat,
    current_epoch: IDL.Nat64,
    auto_compound_is_balance: IDL.Nat,
    ppl_is_balance: IDL.Nat,
    total_is_supply: IDL.Nat,
    p_bar_tti_usd_e8s: IDL.Opt(IDL.Nat),
    twap_tti_24h_usd_e8s: IDL.Opt(IDL.Nat),
    pools: IDL.Vec(CorePoolView),
    xrc_prices_usd_e8s: IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat, IDL.Nat64)),
  });
  const EscrowBalance = IDL.Record({ locked: IDL.Nat, available: IDL.Nat });
  const FeeStats = IDL.Record({
    total_tti_fixed_fees: IDL.Nat,
    total_ppl_fees: IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat)),
    total_lp_fees: IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat)),
    total_creator_fees: IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat)),
  });
  const GlobalIsMetadata = IDL.Record({
    committed_total_is: IDL.Nat,
    live_pools_count: IDL.Nat64,
    current_epoch: IDL.Nat64,
    auto_compound_is_balance: IDL.Nat,
    is_ledger: IDL.Principal,
    ppl_is_balance: IDL.Nat,
    epoch_duration_ns: IDL.Nat64,
    v_is_market_usd_e8s: IDL.Nat,
  });
  const PplStatusView = IDL.Record({
    ppl_is_balance: IDL.Nat,
    ppl_account: AccountKey,
    pending_basket_usd_e8s: IDL.Nat,
    pending_basket: IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat)),
  });
  const CachedXrcRate = IDL.Record({
    fetched_at_ns: IDL.Nat64,
    price_usd_e8s: IDL.Nat,
    xrc_timestamp: IDL.Nat64,
  });
  const CanisterHealth = IDL.Record({
    version: IDL.Text,
    canister: IDL.Text,
    phase: ProtocolPhase,
    governance: IDL.Principal,
    paused: IDL.Bool,
  });
  const SatellitePool = IDL.Record({
    id: IDL.Nat64,
    token_a: IDL.Principal,
    token_b: IDL.Principal,
    total_shares: IDL.Nat,
    reserve_a: IDL.Nat,
    reserve_b: IDL.Nat,
    lp_shares: IDL.Vec(IDL.Tuple(IDL.Principal, IDL.Nat)),
  });
  const ObligationLockKey = IDL.Record({
    obligation_id: IDL.Nat64,
    machine_id: IDL.Principal,
  });
  const FeeRoutingMode = IDL.Variant({
    ManualClaim: IDL.Null,
    AutoRecoveryThenCompound: IDL.Null,
    AutoCompound: IDL.Null,
  });

  return IDL.Service({
    add_satellite_liquidity: IDL.Func([IDL.Nat64, IDL.Nat, IDL.Nat], [Result], []),
    announce_pair_delisting: IDL.Func([PoolPair], [Result_1], []),
    attempt_burn_or_transfer_ppl_is: IDL.Func([], [Result_2], []),
    burn_global_is: IDL.Func([IDL.Nat, OutZapMode, ClientTxKey], [Result_3], []),
    burn_reserve_is_in_kind: IDL.Func(
      [IDL.Opt(IDL.Vec(IDL.Nat8)), IDL.Nat, IDL.Vec(IDL.Nat8)],
      [Result_3],
      [],
    ),
    claim_creator_fees: IDL.Func([ClientTxKey], [Result_3], []),
    claim_delisted_pool: IDL.Func([PoolPair], [Result_4], []),
    claim_fee_basket: IDL.Func([], [Result_3], []),
    claim_test_icp: IDL.Func([], [Result], []),
    claim_test_ckusdc: IDL.Func([], [Result], []),
    claim_fees_as: IDL.Func([AssetKind, IDL.Nat], [Result_3], []),
    create_satellite_pool: IDL.Func(
      [IDL.Principal, IDL.Principal],
      [Result_1],
      [],
    ),
    credit_recovery_interest: IDL.Func(
      [IDL.Principal, AssetKind, IDL.Nat],
      [Result_2],
      [],
    ),
    deposit: IDL.Func([AssetKind, IDL.Nat, ClientTxKey], [Result], []),
    deposit_is: IDL.Func([IDL.Nat, ClientTxKey], [Result], []),
    execute_pair_delisting: IDL.Func([PoolPair], [Result_2], []),
    finalize_bootstrap_pool: IDL.Func([PoolPair], [Result_5], []),
    get_asset_registry: IDL.Func([], [IDL.Vec(AssetRegistryEntry)], ["query"]),
    get_test_icp_faucet_status: IDL.Func([], [TestIcpFaucetStatus], ["query"]),
    get_test_ckusdc_faucet_status: IDL.Func([], [TestCkusdcFaucetStatus], ["query"]),
    get_audit_events: IDL.Func([], [IDL.Vec(IDL.Text)], ["query"]),
    get_auto_compound_position: IDL.Func(
      [IDL.Principal],
      [AutoCompoundPositionView],
      ["query"],
    ),
    get_bootstrap_status: IDL.Func([PoolPair], [Result_5], ["query"]),
    get_claimable_balance: IDL.Func(
      [IDL.Principal, EscrowAsset],
      [IDL.Nat],
      ["query"],
    ),
    get_closed_epoch_proof: IDL.Func([IDL.Nat64], [Result_6], ["query"]),
    get_config: IDL.Func([], [DexConfig], ["query"]),
    get_dex_valuation_snapshot: IDL.Func([], [DexValuationSnapshot], ["query"]),
    get_escrow_balance: IDL.Func(
      [IDL.Principal, AssetKind],
      [EscrowBalance],
      ["query"],
    ),
    get_fee_split_stats: IDL.Func([], [FeeStats], ["query"]),
    get_global_is_metadata: IDL.Func([], [GlobalIsMetadata], ["query"]),
    get_is_escrow_balance: IDL.Func([IDL.Principal], [EscrowBalance], ["query"]),
    get_pool_quarantine_status: IDL.Func([PoolPair], [Result_7], ["query"]),
    get_pool_weights_and_twaps: IDL.Func([], [IDL.Vec(CorePoolView)], ["query"]),
    get_ppl_status: IDL.Func([], [PplStatusView], ["query"]),
    get_xrc_prices: IDL.Func(
      [],
      [IDL.Vec(IDL.Tuple(AssetKind, CachedXrcRate))],
      ["query"],
    ),
    health: IDL.Func([], [CanisterHealth], ["query"]),
    list_dormant_whitelisted_pairs: IDL.Func([], [IDL.Vec(PoolPair)], ["query"]),
    list_live_core_is_pools: IDL.Func([], [IDL.Vec(CorePoolView)], ["query"]),
    list_satellite_pools: IDL.Func([], [IDL.Vec(SatellitePool)], ["query"]),
    lock_for_obligation: IDL.Func(
      [ObligationLockKey, IDL.Principal, AssetKind, IDL.Nat],
      [Result_2],
      [],
    ),
    mint_is_with_5050_netted_zap: IDL.Func(
      [AssetKind, AssetKind, IDL.Nat, IDL.Nat, IDL.Nat, ClientTxKey],
      [Result],
      [],
    ),
    pledge_bootstrap_pool: IDL.Func(
      [PoolPair, IDL.Nat, IDL.Nat, ClientTxKey],
      [Result_5],
      [],
    ),
    quote_max_conversion_slice: IDL.Func(
      [AssetKind, IDL.Nat64],
      [Result_4],
      ["query"],
    ),
    ensure_oracle: IDL.Func([IDL.Vec(AssetKind)], [Result_2], []),
    refresh_xrc_now: IDL.Func([], [Result_2], []),
    register_core_asset: IDL.Func([AssetRegistryEntry], [Result_2], []),
    remove_satellite_liquidity: IDL.Func([IDL.Nat64, IDL.Nat], [Result_4], []),
    reserve_mint_is_for_user: IDL.Func(
      [
        IDL.Principal,
        AssetKind,
        AssetKind,
        IDL.Nat,
        IDL.Nat,
        IDL.Bool,
        IDL.Vec(IDL.Nat8),
      ],
      [Result],
      [],
    ),
    reserve_recover_tti: IDL.Func([IDL.Nat, IDL.Vec(IDL.Nat8)], [Result], []),
    reserve_swap_exact_in: IDL.Func(
      [AssetKind, IDL.Nat, AssetKind, IDL.Nat, IDL.Nat64, IDL.Vec(IDL.Nat8)],
      [Result],
      [],
    ),
    reserve_swap_exact_out: IDL.Func(
      [AssetKind, IDL.Nat, AssetKind, IDL.Nat, IDL.Vec(IDL.Nat8)],
      [Result_4],
      [],
    ),
    retry_claim_internal_subaccount: IDL.Func([EscrowAsset], [Result], []),
    set_auto_compound_enabled: IDL.Func([IDL.Bool], [Result_2], []),
    set_creator_fee_account: IDL.Func([IDL.Principal], [Result_2], []),
    set_epoch_duration_ns: IDL.Func([IDL.Nat64], [Result_2], []),
    set_fee_routing_mode: IDL.Func([FeeRoutingMode], [Result_2], []),
    set_guarantor_impairment: IDL.Func(
      [IDL.Principal, IDL.Bool],
      [Result_2],
      [],
    ),
    set_lending_core: IDL.Func([IDL.Principal], [Result_2], []),
    set_lending_enabled: IDL.Func([IDL.Bool], [Result_2], []),
    set_paused: IDL.Func([IDL.Bool], [Result_2], []),
    set_phase: IDL.Func([ProtocolPhase], [Result_2], []),
    set_quarantine_status: IDL.Func([PoolPair, QuarantineStatus], [Result_2], []),
    set_reserve_core: IDL.Func([IDL.Principal], [Result_2], []),
    set_xrc_max_age_ns: IDL.Func([IDL.Nat64], [Result_2], []),
    settle_obligation: IDL.Func(
      [ObligationLockKey, IDL.Principal, IDL.Nat],
      [Result_2],
      [],
    ),
    swap_exact_in_core: IDL.Func(
      [AssetKind, AssetKind, IDL.Nat, IDL.Nat, ClientTxKey],
      [Result],
      [],
    ),
    swap_exact_out_core: IDL.Func(
      [AssetKind, AssetKind, IDL.Nat, IDL.Nat, ClientTxKey],
      [Result],
      [],
    ),
    swap_satellite_exact_in: IDL.Func(
      [IDL.Nat64, IDL.Principal, IDL.Nat, IDL.Nat],
      [Result],
      [],
    ),
    sync_epochs_and_route: IDL.Func([], [Result_1], []),
    unlock_obligation: IDL.Func([ObligationLockKey], [Result_2], []),
    whitelist_extra_asset: IDL.Func([IDL.Principal], [Result_2], []),
    withdraw: IDL.Func([AssetKind, IDL.Nat, ClientTxKey], [Result], []),
    withdraw_auto_compound_is: IDL.Func([IDL.Nat], [Result], []),
    withdraw_bootstrap_pledge: IDL.Func(
      [PoolPair, AssetKind, IDL.Nat],
      [Result_5],
      [],
    ),
    withdraw_is: IDL.Func([IDL.Nat, ClientTxKey], [Result], []),
  });
};
