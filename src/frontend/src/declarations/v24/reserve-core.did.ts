import type { ActorSubclass } from "@icp-sdk/core/agent";
import type { IDL } from "@icp-sdk/core/candid";
import type { Principal } from "@icp-sdk/core/principal";
import type {
  AssetKind,
  AssetRegistryEntry,
  CanisterHealth,
  ClientTxKey,
  DexResult,
  Opt,
  PoolPair,
  ProtocolPhase,
} from "./dex-core.did";

export interface AcquisitionCoverageView {
  reserve_value_in_ckbtc_e8s: bigint;
  active_acquired_ckbtc_basis_e8s: bigint;
  coverage_bps: bigint;
}

export type TtiAuctionStatus =
  | { Open: null }
  | { Closed: null }
  | { Settled: null };

export interface SealedBid {
  deposit_asset: AssetKind;
  settled: boolean;
  price_usd_e8s: bigint;
  deposit_amount: bigint;
  refunded: boolean;
  created_at_ns: bigint;
  bid_order: bigint;
  qty_tti_e8s: bigint;
  bid_id: bigint;
  bidder: Principal;
}

export interface AuctionStatusView {
  id: bigint;
  status: TtiAuctionStatus;
  closes_at_ns: bigint;
  opened_at_ns: bigint;
  bids_count: bigint;
  reserve_price_usd_e8s: Opt<bigint>;
  total_lot_e8s: bigint;
  lot_from_vault_e8s: bigint;
  bids_visible: boolean;
  visible_bids: Array<SealedBid>;
  lot_mint_remainder_e8s: bigint;
  settled_tti_e8s: bigint;
}

export interface ConversionQueueEntryView {
  a_liquid: bigint;
  asset: AssetKind;
  a_transit: bigint;
  usd_value_e8s: bigint;
  a_free: bigint;
}

export interface ConversionRunResult {
  ckbtc_out: Opt<bigint>;
  asset: AssetKind;
  slice_in: bigint;
  deferred_reason: Opt<string>;
}

export type DefaultRecordStatus =
  | { Open: null }
  | { PaymentPending: null }
  | { Revived: null }
  | { Expired: null };

export interface DefaultRecord {
  id: bigint;
  pending_revival_amount: bigint;
  status: DefaultRecordStatus;
  base_deficit_usd_e8s: bigint;
  loan_id: bigint;
  pending_revival_sigma: bigint;
  debt_asset: AssetKind;
  recovered_cash_e8s: bigint;
  locked_shares: bigint;
  pending_revival_memo: Opt<Uint8Array>;
  borrower: Principal;
  seizure_epoch: bigint;
  guarantor: Opt<Principal>;
  fee_seized_is: bigint;
  recovered_cash_usd_e8s: bigint;
  shares_remaining: bigint;
  base_deficit_e8s: bigint;
  initial_is: bigint;
}

export interface IntrinsicValuationView {
  r_eff_usd_e8s: bigint;
  primary_mint_closed: boolean;
  c_active_e8s: bigint;
  liabilities_op_usd_e8s: bigint;
  a_free_usd_e8s: bigint;
  r_redeem_usd_e8s: bigint;
  l_net_usd_e8s: bigint;
  a_liquid_usd_e8s: bigint;
  alpha_res_scaled: bigint;
  b_usd_e8s: bigint;
  a_transit_usd_e8s: bigint;
  snapshot_age_ns: bigint;
  returned_tti_vault_e8s: bigint;
  c_eff_e8s: bigint;
}

export type IsAuctionStatus =
  | { Open: null }
  | { Cancelled: null }
  | { Settled: null };

export interface IsValuationView {
  v_is_reserve_usd_e8s: bigint;
  committed_total_is: bigint;
  r_redeem_usd_e8s: bigint;
  non_tti_per_is_usd_e8s: bigint;
  v_is_recoverable_usd_e8s: bigint;
}

export interface LendingRiskContext {
  r_eff_usd_e8s: bigint;
  v_is_reserve_usd_e8s: bigint;
  committed_total_is: bigint;
  headroom_usd_e8s: bigint;
  current_epoch: bigint;
  asset: AssetKind;
  tti_ledger: Principal;
  asset_prices_usd_e8s: Array<[AssetKind, bigint]>;
  is_ledger: Principal;
  excess_e_usd_e8s: bigint;
  epoch_duration_ns: bigint;
  epoch_start_ns: bigint;
  a_free_usd_e8s: bigint;
  lending_enabled: boolean;
  xrc_fresh: boolean;
  r_redeem_usd_e8s: bigint;
  core_assets: Array<AssetRegistryEntry>;
  excess_is_deficit: boolean;
  pool_tti_safe_total_e8s: bigint;
  v_is_recoverable_usd_e8s: bigint;
}

export interface MintQuoteView {
  pool_is_live: boolean;
  q_tti_e8s: bigint;
  reserve_amount: bigint;
  remaining_mintable_e8s: bigint;
  liquidity_amount_a: bigint;
  liquidity_amount_b: bigint;
  max_conversion_slippage_amount: bigint;
  reserve_asset: AssetKind;
  liquidity_pair: PoolPair;
  reserve_usd_e8s: bigint;
  creator_margin_amount: bigint;
  creator_margin_usd_e8s: bigint;
}

export interface MintReceipt {
  total_minted_e8s: bigint;
  primary_mint_closed: boolean;
  converted_to_ckbtc: boolean;
  q_tti_e8s: bigint;
  path: string;
  ckbtc_credited_e8s: bigint;
  reserve_asset: AssetKind;
  reserve_principal_usd_e8s: bigint;
  held_in_asset_amount: bigint;
  creator_margin_amount: bigint;
  minted_is: bigint;
  creator_margin_usd_e8s: bigint;
}

export interface QueuedRedemption {
  id: string;
  payout_asset: AssetKind;
  created_at_ns: bigint;
  remaining_ckbtc_e8s: bigint;
  caller: Principal;
}

export interface RecoveryReleaseItem {
  guarantor: Principal;
  fully_recovered: boolean;
  released_is: bigint;
}

export interface RedemptionQueueView {
  entries: Array<QueuedRedemption>;
  total_queued_ckbtc_e8s: bigint;
}

export interface RedemptionReceipt {
  id: string;
  payout_asset: AssetKind;
  tti_amount_e8s: bigint;
  paid_ckbtc_e8s: bigint;
  total_owed_ckbtc_e8s: bigint;
  queued_ckbtc_e8s: bigint;
  created_at_ns: bigint;
  rate_usd_e8s: bigint;
  caller: Principal;
}

export interface ReserveConfig {
  lending_core: Opt<Principal>;
  total_minted_e8s: bigint;
  max_conversion_slippage_bps: bigint;
  tti_ledger: Principal;
  primary_mint_closed: boolean;
  c_active_e8s: bigint;
  is_ledger: Principal;
  epoch_duration_ns: bigint;
  epoch_start_ns: bigint;
  stressed_24h_horizon_bps: bigint;
  aggregate_cap_bps: bigint;
  lending_enabled: boolean;
  buffer_d13_bps: bigint;
  xrc_canister: Principal;
  lending_cap_bps: bigint;
  max_deferred_slice_impact_bps: bigint;
  primary_mint_remainder_e8s: bigint;
  dex_core: Principal;
  phase: ProtocolPhase;
  governance: Principal;
  paused: boolean;
  auto_convert_mint_reserve_to_ckbtc: boolean;
  returned_tti_vault_e8s: bigint;
  creator_fee_account: Principal;
  xrc_max_age_ns: bigint;
}

export interface ReserveExcessView {
  buffer_d13_usd_e8s: bigint;
  q_usd_e8s: bigint;
  excess_e_usd_e8s: bigint;
  a_free_usd_e8s: bigint;
  is_deficit: boolean;
}

export interface RevivalQuoteView {
  penalty_usd_e8s: bigint;
  default_id: bigint;
  debt_asset: AssetKind;
  refund_guarantor_usd_e8s: bigint;
  debt_base_usd_e8s: bigint;
  total_pay_debt_asset: bigint;
  billable_epochs: bigint;
  shares_quoted: bigint;
  survived_is: bigint;
  total_pay_usd_e8s: bigint;
  survived_debt_usd_e8s: bigint;
  sigma_scaled: bigint;
}

export interface SeizedIsAuction {
  id: bigint;
  status: IsAuctionStatus;
  highest_bid_usd_e8s: bigint;
  closes_at_ns: bigint;
  highest_bid_asset: Opt<AssetKind>;
  opened_at_ns: bigint;
  highest_bid_amount: bigint;
  highest_bidder: Opt<Principal>;
  amount_is_e8s: bigint;
  min_price_usd_e8s: bigint;
}

export interface SeizureVaultStatsView {
  open_defaults_count: bigint;
  sigma_borrower_scaled: bigint;
  lender_recovery_vault_shares: bigint;
  sigma_lender_scaled: bigint;
  borrower_default_vault_is: bigint;
  borrower_default_vault_shares: bigint;
  lender_recovery_vault_is: bigint;
  reserve_free_is: bigint;
  fifo_len: bigint;
}

export interface ReserveCoreService {
  bid_seized_is_auction: (
    auctionId: bigint,
    asset: AssetKind,
    amount: bigint,
  ) => Promise<DexResult<null>>;
  compute_new_loan_headroom: (asset: AssetKind) => Promise<bigint>;
  credit_loan_repayment_to_reserve: (
    loanId: bigint,
    asset: AssetKind,
    principal: bigint,
    reserveInterest: bigint,
    penalty: bigint,
    wasImpaired: boolean,
  ) => Promise<DexResult<null>>;
  disburse_loan_from_reserve: (
    loanId: bigint,
    borrower: Principal,
    asset: AssetKind,
    amount: bigint,
    principalUsdE8s: bigint,
    ttiLockedE8s: bigint,
    usesLendingMachine: boolean,
  ) => Promise<DexResult<bigint>>;
  fund_redemption_fee_buffer: (
    asset: AssetKind,
    amount: bigint,
  ) => Promise<DexResult<null>>;
  get_a_liquid_summary: () => Promise<
    Array<[AssetKind, bigint, bigint, bigint]>
  >;
  get_acquisition_coverage: () => Promise<AcquisitionCoverageView>;
  get_auction_status: (
    auctionId: bigint,
  ) => Promise<DexResult<AuctionStatusView>>;
  get_audit_events: (offset: bigint, limit: bigint) => Promise<Array<string>>;
  get_borrower_revival_quote: (
    defaultId: bigint,
    shares: bigint,
  ) => Promise<DexResult<RevivalQuoteView>>;
  get_claimable: (owner: Principal, asset: AssetKind) => Promise<bigint>;
  get_config: () => Promise<ReserveConfig>;
  get_conversion_queue: () => Promise<Array<ConversionQueueEntryView>>;
  get_intrinsic_b: () => Promise<IntrinsicValuationView>;
  get_is_valuations: () => Promise<IsValuationView>;
  get_lending_risk_context: (asset: AssetKind) => Promise<LendingRiskContext>;
  get_mint_quote: (
    qTtiE8s: bigint,
    reserveAsset: AssetKind,
    poolAssetA: AssetKind,
    poolAssetB: AssetKind,
  ) => Promise<DexResult<MintQuoteView>>;
  get_redemption_queue: () => Promise<RedemptionQueueView>;
  get_redemption_rate: () => Promise<bigint>;
  get_redemption_receipt: (id: string) => Promise<Opt<RedemptionReceipt>>;
  get_reserve_excess_e: () => Promise<ReserveExcessView>;
  get_seized_is_auction: (
    auctionId: bigint,
  ) => Promise<DexResult<SeizedIsAuction>>;
  get_seizure_vault_stats: () => Promise<SeizureVaultStatsView>;
  governance_toggle_auto_convert: (
    enabled: boolean,
  ) => Promise<DexResult<null>>;
  health: () => Promise<CanisterHealth>;
  list_borrower_defaults: () => Promise<Array<DefaultRecord>>;
  list_returned_tti_auctions: (
    limit: bigint,
  ) => Promise<Array<AuctionStatusView>>;
  list_seized_is_auctions: () => Promise<Array<SeizedIsAuction>>;
  lock_is_for_machine: (
    user: Principal,
    amount: bigint,
    loanId: bigint,
  ) => Promise<DexResult<null>>;
  mint_tti_pooled_path_a: (
    reserveAsset: AssetKind,
    pairCounterAsset: AssetKind,
    qTtiE8s: bigint,
    txKey: ClientTxKey,
  ) => Promise<DexResult<MintReceipt>>;
  mint_tti_unpooled_path_b: (
    reserveAsset: AssetKind,
    pairAssetA: AssetKind,
    pairAssetB: AssetKind,
    qTtiE8s: bigint,
    txKey: ClientTxKey,
  ) => Promise<DexResult<MintReceipt>>;
  open_returned_tti_auction: () => Promise<DexResult<bigint>>;
  open_seized_is_auction: (
    amountIsE8s: bigint,
    durationNs: Opt<bigint>,
  ) => Promise<DexResult<bigint>>;
  place_sealed_bid: (
    auctionId: bigint,
    qtyTtiE8s: bigint,
    priceUsdE8s: bigint,
    depositAsset: AssetKind,
    depositAmount: bigint,
  ) => Promise<DexResult<bigint>>;
  pop_expired_defaults_fifo: (maxItems: bigint) => Promise<bigint>;
  process_redemption_queue: (maxItems: bigint) => Promise<DexResult<bigint>>;
  record_guarantor_recovery: (
    defaultId: bigint,
    recovered: Array<[AssetKind, bigint]>,
  ) => Promise<DexResult<Array<RecoveryReleaseItem>>>;
  redeem_tti: (
    ttiAmountE8s: bigint,
    payoutAsset: AssetKind,
    txKey: ClientTxKey,
  ) => Promise<DexResult<RedemptionReceipt>>;
  ensure_oracle: (assets: Array<AssetKind>) => Promise<DexResult<null>>;
  refresh_valuation: () => Promise<DexResult<IntrinsicValuationView>>;
  register_core_asset: (entry: AssetRegistryEntry) => Promise<DexResult<null>>;
  register_machine: (
    machine: Principal,
    name: string,
    capBps: bigint,
  ) => Promise<DexResult<null>>;
  remaining_mintable_e8s: () => Promise<bigint>;
  reserve_seize_on_default: (
    loanId: bigint,
    borrower: Principal,
    guarantor: Opt<Principal>,
    debtAsset: AssetKind,
    collateral: Array<[AssetKind, bigint]>,
    baseDeficitE8s: bigint,
    baseDeficitUsdE8s: bigint,
    seizedIs: bigint,
    seizureEpoch: bigint,
  ) => Promise<DexResult<bigint>>;
  resolve_revival: (
    defaultId: bigint,
  ) => Promise<DexResult<Opt<RevivalQuoteView>>>;
  retry_claim: (asset: AssetKind) => Promise<DexResult<bigint>>;
  revive_defaulted_position: (
    defaultId: bigint,
    shares: bigint,
    maxPay: bigint,
  ) => Promise<DexResult<RevivalQuoteView>>;
  run_deferred_conversion: () => Promise<DexResult<Array<ConversionRunResult>>>;
  set_lending_core: (canister: Principal) => Promise<DexResult<null>>;
  set_lending_enabled: (enabled: boolean) => Promise<DexResult<null>>;
  set_paused: (paused: boolean) => Promise<DexResult<null>>;
  set_phase: (phase: ProtocolPhase) => Promise<DexResult<null>>;
  set_tti_auction_duration_ns: (durationNs: bigint) => Promise<DexResult<null>>;
  set_xrc_max_age_ns: (maxAgeNs: bigint) => Promise<DexResult<null>>;
  settle_auction: (auctionId: bigint) => Promise<DexResult<bigint>>;
  settle_seized_is_auction: (auctionId: bigint) => Promise<DexResult<null>>;
  sync_loan_lock: (
    loanId: bigint,
    deltaPrincipalUsdE8s: bigint,
    deltaTtiE8s: bigint,
    release: boolean,
  ) => Promise<DexResult<null>>;
  total_minted_e8s: () => Promise<bigint>;
  unlock_is_for_machine: (
    user: Principal,
    amount: bigint,
    loanId: bigint,
  ) => Promise<DexResult<null>>;
  withdraw_bid_deposit: (
    auctionId: bigint,
    bidId: bigint,
  ) => Promise<DexResult<bigint>>;
}

export type ReserveCoreActor = ActorSubclass<ReserveCoreService>;

export const reserveCoreIdlFactory: IDL.InterfaceFactory = ({ IDL }) => {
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
  const Result = IDL.Variant({ Ok: IDL.Null, Err: ProtocolError });
  const Result_1 = IDL.Variant({ Ok: IDL.Nat, Err: ProtocolError });
  const TtiAuctionStatus = IDL.Variant({
    Open: IDL.Null,
    Closed: IDL.Null,
    Settled: IDL.Null,
  });
  const SealedBid = IDL.Record({
    deposit_asset: AssetKind,
    settled: IDL.Bool,
    price_usd_e8s: IDL.Nat,
    deposit_amount: IDL.Nat,
    refunded: IDL.Bool,
    created_at_ns: IDL.Nat64,
    bid_order: IDL.Nat64,
    qty_tti_e8s: IDL.Nat,
    bid_id: IDL.Nat64,
    bidder: IDL.Principal,
  });
  const AuctionStatusView = IDL.Record({
    id: IDL.Nat64,
    status: TtiAuctionStatus,
    closes_at_ns: IDL.Nat64,
    opened_at_ns: IDL.Nat64,
    bids_count: IDL.Nat64,
    reserve_price_usd_e8s: IDL.Opt(IDL.Nat),
    total_lot_e8s: IDL.Nat,
    lot_from_vault_e8s: IDL.Nat,
    bids_visible: IDL.Bool,
    visible_bids: IDL.Vec(SealedBid),
    lot_mint_remainder_e8s: IDL.Nat,
    settled_tti_e8s: IDL.Nat,
  });
  const Result_2 = IDL.Variant({
    Ok: AuctionStatusView,
    Err: ProtocolError,
  });
  const RevivalQuoteView = IDL.Record({
    penalty_usd_e8s: IDL.Nat,
    default_id: IDL.Nat64,
    debt_asset: AssetKind,
    refund_guarantor_usd_e8s: IDL.Nat,
    debt_base_usd_e8s: IDL.Nat,
    total_pay_debt_asset: IDL.Nat,
    billable_epochs: IDL.Nat64,
    shares_quoted: IDL.Nat,
    survived_is: IDL.Nat,
    total_pay_usd_e8s: IDL.Nat,
    survived_debt_usd_e8s: IDL.Nat,
    sigma_scaled: IDL.Nat,
  });
  const Result_3 = IDL.Variant({
    Ok: RevivalQuoteView,
    Err: ProtocolError,
  });
  const PoolPair = IDL.Record({ asset_a: AssetKind, asset_b: AssetKind });
  const MintQuoteView = IDL.Record({
    pool_is_live: IDL.Bool,
    q_tti_e8s: IDL.Nat,
    reserve_amount: IDL.Nat,
    remaining_mintable_e8s: IDL.Nat,
    liquidity_amount_a: IDL.Nat,
    liquidity_amount_b: IDL.Nat,
    max_conversion_slippage_amount: IDL.Nat,
    reserve_asset: AssetKind,
    liquidity_pair: PoolPair,
    reserve_usd_e8s: IDL.Nat,
    creator_margin_amount: IDL.Nat,
    creator_margin_usd_e8s: IDL.Nat,
  });
  const Result_4 = IDL.Variant({ Ok: MintQuoteView, Err: ProtocolError });
  const IsAuctionStatus = IDL.Variant({
    Open: IDL.Null,
    Cancelled: IDL.Null,
    Settled: IDL.Null,
  });
  const SeizedIsAuction = IDL.Record({
    id: IDL.Nat64,
    status: IsAuctionStatus,
    highest_bid_usd_e8s: IDL.Nat,
    closes_at_ns: IDL.Nat64,
    highest_bid_asset: IDL.Opt(AssetKind),
    opened_at_ns: IDL.Nat64,
    highest_bid_amount: IDL.Nat,
    highest_bidder: IDL.Opt(IDL.Principal),
    amount_is_e8s: IDL.Nat,
    min_price_usd_e8s: IDL.Nat,
  });
  const Result_5 = IDL.Variant({
    Ok: SeizedIsAuction,
    Err: ProtocolError,
  });
  const MintReceipt = IDL.Record({
    total_minted_e8s: IDL.Nat,
    primary_mint_closed: IDL.Bool,
    converted_to_ckbtc: IDL.Bool,
    q_tti_e8s: IDL.Nat,
    path: IDL.Text,
    ckbtc_credited_e8s: IDL.Nat,
    reserve_asset: AssetKind,
    reserve_principal_usd_e8s: IDL.Nat,
    held_in_asset_amount: IDL.Nat,
    creator_margin_amount: IDL.Nat,
    minted_is: IDL.Nat,
    creator_margin_usd_e8s: IDL.Nat,
  });
  const Result_6 = IDL.Variant({ Ok: MintReceipt, Err: ProtocolError });
  const Result_7 = IDL.Variant({ Ok: IDL.Nat64, Err: ProtocolError });
  const RecoveryReleaseItem = IDL.Record({
    guarantor: IDL.Principal,
    fully_recovered: IDL.Bool,
    released_is: IDL.Nat,
  });
  const Result_8 = IDL.Variant({
    Ok: IDL.Vec(RecoveryReleaseItem),
    Err: ProtocolError,
  });
  const RedemptionReceipt = IDL.Record({
    id: IDL.Text,
    payout_asset: AssetKind,
    tti_amount_e8s: IDL.Nat,
    paid_ckbtc_e8s: IDL.Nat,
    total_owed_ckbtc_e8s: IDL.Nat,
    queued_ckbtc_e8s: IDL.Nat,
    created_at_ns: IDL.Nat64,
    rate_usd_e8s: IDL.Nat,
    caller: IDL.Principal,
  });
  const Result_9 = IDL.Variant({
    Ok: RedemptionReceipt,
    Err: ProtocolError,
  });
  const IntrinsicValuationView = IDL.Record({
    r_eff_usd_e8s: IDL.Nat,
    primary_mint_closed: IDL.Bool,
    c_active_e8s: IDL.Nat,
    liabilities_op_usd_e8s: IDL.Nat,
    a_free_usd_e8s: IDL.Nat,
    r_redeem_usd_e8s: IDL.Nat,
    l_net_usd_e8s: IDL.Nat,
    a_liquid_usd_e8s: IDL.Nat,
    alpha_res_scaled: IDL.Nat,
    b_usd_e8s: IDL.Nat,
    a_transit_usd_e8s: IDL.Nat,
    snapshot_age_ns: IDL.Nat64,
    returned_tti_vault_e8s: IDL.Nat,
    c_eff_e8s: IDL.Nat,
  });
  const Result_10 = IDL.Variant({
    Ok: IntrinsicValuationView,
    Err: ProtocolError,
  });
  const Result_11 = IDL.Variant({
    Ok: IDL.Opt(RevivalQuoteView),
    Err: ProtocolError,
  });
  const ConversionRunResult = IDL.Record({
    ckbtc_out: IDL.Opt(IDL.Nat),
    asset: AssetKind,
    slice_in: IDL.Nat,
    deferred_reason: IDL.Opt(IDL.Text),
  });
  const Result_12 = IDL.Variant({
    Ok: IDL.Vec(ConversionRunResult),
    Err: ProtocolError,
  });
  const AcquisitionCoverageView = IDL.Record({
    reserve_value_in_ckbtc_e8s: IDL.Nat,
    active_acquired_ckbtc_basis_e8s: IDL.Nat,
    coverage_bps: IDL.Nat,
  });
  const ProtocolPhase = IDL.Variant({
    Phase3Credit: IDL.Null,
    Phase2Auctions: IDL.Null,
    Phase4YieldAssets: IDL.Null,
    PhaseEMachines: IDL.Null,
    Phase1Launch: IDL.Null,
  });
  const ReserveConfig = IDL.Record({
    lending_core: IDL.Opt(IDL.Principal),
    total_minted_e8s: IDL.Nat,
    max_conversion_slippage_bps: IDL.Nat,
    tti_ledger: IDL.Principal,
    primary_mint_closed: IDL.Bool,
    c_active_e8s: IDL.Nat,
    is_ledger: IDL.Principal,
    epoch_duration_ns: IDL.Nat64,
    epoch_start_ns: IDL.Nat64,
    stressed_24h_horizon_bps: IDL.Nat,
    aggregate_cap_bps: IDL.Nat,
    lending_enabled: IDL.Bool,
    buffer_d13_bps: IDL.Nat,
    xrc_canister: IDL.Principal,
    lending_cap_bps: IDL.Nat,
    max_deferred_slice_impact_bps: IDL.Nat,
    primary_mint_remainder_e8s: IDL.Nat,
    dex_core: IDL.Principal,
    phase: ProtocolPhase,
    governance: IDL.Principal,
    paused: IDL.Bool,
    auto_convert_mint_reserve_to_ckbtc: IDL.Bool,
    returned_tti_vault_e8s: IDL.Nat,
    creator_fee_account: IDL.Principal,
    xrc_max_age_ns: IDL.Nat64,
  });
  const ConversionQueueEntryView = IDL.Record({
    a_liquid: IDL.Nat,
    asset: AssetKind,
    a_transit: IDL.Nat,
    usd_value_e8s: IDL.Nat,
    a_free: IDL.Nat,
  });
  const IsValuationView = IDL.Record({
    v_is_reserve_usd_e8s: IDL.Nat,
    committed_total_is: IDL.Nat,
    r_redeem_usd_e8s: IDL.Nat,
    non_tti_per_is_usd_e8s: IDL.Nat,
    v_is_recoverable_usd_e8s: IDL.Nat,
  });
  const LendingRiskContext = IDL.Record({
    r_eff_usd_e8s: IDL.Nat,
    v_is_reserve_usd_e8s: IDL.Nat,
    committed_total_is: IDL.Nat,
    headroom_usd_e8s: IDL.Nat,
    current_epoch: IDL.Nat64,
    asset: AssetKind,
    tti_ledger: IDL.Principal,
    asset_prices_usd_e8s: IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat)),
    is_ledger: IDL.Principal,
    excess_e_usd_e8s: IDL.Nat,
    epoch_duration_ns: IDL.Nat64,
    epoch_start_ns: IDL.Nat64,
    a_free_usd_e8s: IDL.Nat,
    lending_enabled: IDL.Bool,
    xrc_fresh: IDL.Bool,
    r_redeem_usd_e8s: IDL.Nat,
    core_assets: IDL.Vec(AssetRegistryEntry),
    excess_is_deficit: IDL.Bool,
    pool_tti_safe_total_e8s: IDL.Nat,
    v_is_recoverable_usd_e8s: IDL.Nat,
  });
  const QueuedRedemption = IDL.Record({
    id: IDL.Text,
    payout_asset: AssetKind,
    created_at_ns: IDL.Nat64,
    remaining_ckbtc_e8s: IDL.Nat,
    caller: IDL.Principal,
  });
  const RedemptionQueueView = IDL.Record({
    entries: IDL.Vec(QueuedRedemption),
    total_queued_ckbtc_e8s: IDL.Nat,
  });
  const ReserveExcessView = IDL.Record({
    buffer_d13_usd_e8s: IDL.Nat,
    q_usd_e8s: IDL.Nat,
    excess_e_usd_e8s: IDL.Nat,
    a_free_usd_e8s: IDL.Nat,
    is_deficit: IDL.Bool,
  });
  const SeizureVaultStatsView = IDL.Record({
    open_defaults_count: IDL.Nat64,
    sigma_borrower_scaled: IDL.Nat,
    lender_recovery_vault_shares: IDL.Nat,
    sigma_lender_scaled: IDL.Nat,
    borrower_default_vault_is: IDL.Nat,
    borrower_default_vault_shares: IDL.Nat,
    lender_recovery_vault_is: IDL.Nat,
    reserve_free_is: IDL.Nat,
    fifo_len: IDL.Nat64,
  });
  const CanisterHealth = IDL.Record({
    version: IDL.Text,
    canister: IDL.Text,
    phase: ProtocolPhase,
    governance: IDL.Principal,
    paused: IDL.Bool,
  });
  const DefaultRecordStatus = IDL.Variant({
    Open: IDL.Null,
    PaymentPending: IDL.Null,
    Revived: IDL.Null,
    Expired: IDL.Null,
  });
  const DefaultRecord = IDL.Record({
    id: IDL.Nat64,
    pending_revival_amount: IDL.Nat,
    status: DefaultRecordStatus,
    base_deficit_usd_e8s: IDL.Nat,
    loan_id: IDL.Nat64,
    pending_revival_sigma: IDL.Nat,
    debt_asset: AssetKind,
    recovered_cash_e8s: IDL.Nat,
    locked_shares: IDL.Nat,
    pending_revival_memo: IDL.Opt(IDL.Vec(IDL.Nat8)),
    borrower: IDL.Principal,
    seizure_epoch: IDL.Nat64,
    guarantor: IDL.Opt(IDL.Principal),
    fee_seized_is: IDL.Nat,
    recovered_cash_usd_e8s: IDL.Nat,
    shares_remaining: IDL.Nat,
    base_deficit_e8s: IDL.Nat,
    initial_is: IDL.Nat,
  });
  const ClientTxKey = IDL.Record({
    caller: IDL.Principal,
    client_created_at_ns: IDL.Nat64,
    client_nonce: IDL.Nat64,
  });

  return IDL.Service({
    bid_seized_is_auction: IDL.Func([IDL.Nat64, AssetKind, IDL.Nat], [Result], []),
    compute_new_loan_headroom: IDL.Func([AssetKind], [IDL.Nat], ["query"]),
    credit_loan_repayment_to_reserve: IDL.Func(
      [IDL.Nat64, AssetKind, IDL.Nat, IDL.Nat, IDL.Nat, IDL.Bool],
      [Result],
      [],
    ),
    disburse_loan_from_reserve: IDL.Func(
      [
        IDL.Nat64,
        IDL.Principal,
        AssetKind,
        IDL.Nat,
        IDL.Nat,
        IDL.Nat,
        IDL.Bool,
      ],
      [Result_1],
      [],
    ),
    fund_redemption_fee_buffer: IDL.Func([AssetKind, IDL.Nat], [Result], []),
    get_a_liquid_summary: IDL.Func(
      [],
      [IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat, IDL.Nat, IDL.Nat))],
      ["query"],
    ),
    get_acquisition_coverage: IDL.Func(
      [],
      [AcquisitionCoverageView],
      ["query"],
    ),
    get_auction_status: IDL.Func([IDL.Nat64], [Result_2], ["query"]),
    get_audit_events: IDL.Func(
      [IDL.Nat64, IDL.Nat64],
      [IDL.Vec(IDL.Text)],
      ["query"],
    ),
    get_borrower_revival_quote: IDL.Func(
      [IDL.Nat64, IDL.Nat],
      [Result_3],
      ["query"],
    ),
    get_claimable: IDL.Func([IDL.Principal, AssetKind], [IDL.Nat], ["query"]),
    get_config: IDL.Func([], [ReserveConfig], ["query"]),
    get_conversion_queue: IDL.Func(
      [],
      [IDL.Vec(ConversionQueueEntryView)],
      ["query"],
    ),
    get_intrinsic_b: IDL.Func([], [IntrinsicValuationView], ["query"]),
    get_is_valuations: IDL.Func([], [IsValuationView], ["query"]),
    get_lending_risk_context: IDL.Func(
      [AssetKind],
      [LendingRiskContext],
      ["query"],
    ),
    get_mint_quote: IDL.Func(
      [IDL.Nat, AssetKind, AssetKind, AssetKind],
      [Result_4],
      ["query"],
    ),
    get_redemption_queue: IDL.Func([], [RedemptionQueueView], ["query"]),
    get_redemption_rate: IDL.Func([], [IDL.Nat], ["query"]),
    get_redemption_receipt: IDL.Func(
      [IDL.Text],
      [IDL.Opt(RedemptionReceipt)],
      ["query"],
    ),
    get_reserve_excess_e: IDL.Func([], [ReserveExcessView], ["query"]),
    get_seized_is_auction: IDL.Func([IDL.Nat64], [Result_5], ["query"]),
    get_seizure_vault_stats: IDL.Func([], [SeizureVaultStatsView], ["query"]),
    governance_toggle_auto_convert: IDL.Func([IDL.Bool], [Result], []),
    health: IDL.Func([], [CanisterHealth], ["query"]),
    list_borrower_defaults: IDL.Func([], [IDL.Vec(DefaultRecord)], ["query"]),
    list_returned_tti_auctions: IDL.Func(
      [IDL.Nat64],
      [IDL.Vec(AuctionStatusView)],
      ["query"],
    ),
    list_seized_is_auctions: IDL.Func([], [IDL.Vec(SeizedIsAuction)], ["query"]),
    lock_is_for_machine: IDL.Func(
      [IDL.Principal, IDL.Nat, IDL.Nat],
      [Result],
      [],
    ),
    mint_tti_pooled_path_a: IDL.Func(
      [AssetKind, AssetKind, IDL.Nat, ClientTxKey],
      [Result_6],
      [],
    ),
    mint_tti_unpooled_path_b: IDL.Func(
      [AssetKind, AssetKind, AssetKind, IDL.Nat, ClientTxKey],
      [Result_6],
      [],
    ),
    open_returned_tti_auction: IDL.Func([], [Result_7], []),
    open_seized_is_auction: IDL.Func(
      [IDL.Nat, IDL.Opt(IDL.Nat64)],
      [Result_7],
      [],
    ),
    place_sealed_bid: IDL.Func(
      [IDL.Nat64, IDL.Nat, IDL.Nat, AssetKind, IDL.Nat],
      [Result_7],
      [],
    ),
    pop_expired_defaults_fifo: IDL.Func([IDL.Nat64], [IDL.Nat64], []),
    process_redemption_queue: IDL.Func([IDL.Nat64], [Result_7], []),
    record_guarantor_recovery: IDL.Func(
      [IDL.Nat64, IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat))],
      [Result_8],
      [],
    ),
    redeem_tti: IDL.Func([IDL.Nat, AssetKind, ClientTxKey], [Result_9], []),
    ensure_oracle: IDL.Func([IDL.Vec(AssetKind)], [Result], []),
    refresh_valuation: IDL.Func([], [Result_10], []),
    register_core_asset: IDL.Func([AssetRegistryEntry], [Result], []),
    register_machine: IDL.Func(
      [IDL.Principal, IDL.Text, IDL.Nat64],
      [Result],
      [],
    ),
    remaining_mintable_e8s: IDL.Func([], [IDL.Nat], ["query"]),
    reserve_seize_on_default: IDL.Func(
      [
        IDL.Nat64,
        IDL.Principal,
        IDL.Opt(IDL.Principal),
        AssetKind,
        IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat)),
        IDL.Nat,
        IDL.Nat,
        IDL.Nat,
        IDL.Nat64,
      ],
      [Result_7],
      [],
    ),
    resolve_revival: IDL.Func([IDL.Nat64], [Result_11], []),
    retry_claim: IDL.Func([AssetKind], [Result_1], []),
    revive_defaulted_position: IDL.Func(
      [IDL.Nat64, IDL.Nat, IDL.Nat],
      [Result_3],
      [],
    ),
    run_deferred_conversion: IDL.Func([], [Result_12], []),
    set_lending_core: IDL.Func([IDL.Principal], [Result], []),
    set_lending_enabled: IDL.Func([IDL.Bool], [Result], []),
    set_paused: IDL.Func([IDL.Bool], [Result], []),
    set_phase: IDL.Func([ProtocolPhase], [Result], []),
    set_tti_auction_duration_ns: IDL.Func([IDL.Nat64], [Result], []),
    set_xrc_max_age_ns: IDL.Func([IDL.Nat64], [Result], []),
    settle_auction: IDL.Func([IDL.Nat64], [Result_7], []),
    settle_seized_is_auction: IDL.Func([IDL.Nat64], [Result], []),
    sync_loan_lock: IDL.Func(
      [IDL.Nat64, IDL.Nat, IDL.Nat, IDL.Bool],
      [Result],
      [],
    ),
    total_minted_e8s: IDL.Func([], [IDL.Nat], ["query"]),
    unlock_is_for_machine: IDL.Func(
      [IDL.Principal, IDL.Nat, IDL.Nat],
      [Result],
      [],
    ),
    withdraw_bid_deposit: IDL.Func([IDL.Nat64, IDL.Nat64], [Result_1], []),
  });
};
