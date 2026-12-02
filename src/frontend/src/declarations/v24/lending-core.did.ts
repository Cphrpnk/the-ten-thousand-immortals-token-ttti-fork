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
  ProtocolPhase,
} from "./dex-core.did";

export interface GuarantorStatusView {
  committed_is: bigint;
  available_is: bigint;
  claimable_payouts: Array<[AssetKind, bigint]>;
  guarantor: Principal;
}

export interface LendingConfig {
  origin_max_ltv_bps: bigint;
  tti_ledger: Opt<Principal>;
  is_ledger: Opt<Principal>;
  yellow_zone_ltv_bps: bigint;
  dex_core: Principal;
  reserve_core: Principal;
  phase: ProtocolPhase;
  seizure_ltv_bps: bigint;
  governance: Principal;
  default_fee_bps: bigint;
  paused: boolean;
}

export type LoanStatus =
  | { Repaid: null }
  | { Active: null }
  | { YellowZoneMarginCall: null }
  | { Defaulted: { default_id: bigint } };

export interface LoanHealthView {
  status: LoanStatus;
  loan_id: bigint;
  ltv_bps: bigint;
  collateral_usd_e8s: bigint;
  liquidatable: boolean;
  yellow_zone: boolean;
  total_debt_usd_e8s: bigint;
}

export type LoanKind =
  | {
      SelfFinanced: { tranche_b_usd_e8s: bigint; tranche_a_usd_e8s: bigint };
    }
  | { Standard: null };

export interface LoanRecord {
  id: bigint;
  status: LoanStatus;
  principal_amount: bigint;
  yellow_zone_flagged: boolean;
  maturity_ns: bigint;
  borrower_pledged_is: bigint;
  tranche_a_amount: bigint;
  debt_asset: AssetKind;
  kind: LoanKind;
  collateral_non_is: Array<[AssetKind, bigint]>;
  guarantor_pledged_is: bigint;
  tranche_b_amount: bigint;
  apr_bps: bigint;
  borrower: Principal;
  created_at_ns: bigint;
  guarantor: Opt<Principal>;
  last_accrual_ns: bigint;
  uses_lending_machine: boolean;
  tti_locked_e8s: bigint;
  accrued_interest_amount: bigint;
  principal_usd_e8s: bigint;
}

export interface MachineStatusView {
  exit_queue_len: bigint;
  outstanding_tranche_b_usd_e8s: bigint;
  user_accrued_interest: Array<[AssetKind, bigint]>;
  total_shares: bigint;
  total_is: bigint;
  user_shares: bigint;
  user_is_equivalent: bigint;
}

export interface SelfFinancedQuoteView {
  beyond_usd_e8s: bigint;
  contained_tti_e8s: bigint;
  external_machine_capacity_usd_e8s: bigint;
  cap_a_usd_e8s: bigint;
  reserve_excess_e_usd_e8s: bigint;
  is_pledged: bigint;
  neutral_usd_e8s: bigint;
  b_usd_e8s: bigint;
  cap_ab_usd_e8s: bigint;
  a_usd_e8s: bigint;
}

export interface LendingCoreService {
  check_loan_health: (loanId: bigint) => Promise<DexResult<LoanHealthView>>;
  claim_is_payout: () => Promise<DexResult<bigint>>;
  claim_lending_payout: (asset: AssetKind) => Promise<DexResult<bigint>>;
  claim_machine_interest: (asset: AssetKind) => Promise<DexResult<bigint>>;
  deposit_collateral: (
    asset: AssetKind,
    amount: bigint,
    txKey: ClientTxKey,
  ) => Promise<DexResult<bigint>>;
  deposit_is: (
    amount: bigint,
    asGuarantor: boolean,
    txKey: ClientTxKey,
  ) => Promise<DexResult<bigint>>;
  get_audit_events: (offset: bigint, limit: bigint) => Promise<Array<string>>;
  get_claimable: (owner: Principal, asset: AssetKind) => Promise<bigint>;
  get_claimable_is: (owner: Principal) => Promise<bigint>;
  get_collateral_balance: (
    owner: Principal,
    asset: AssetKind,
  ) => Promise<bigint>;
  get_config: () => Promise<LendingConfig>;
  get_guarantor_status: (owner: Principal) => Promise<GuarantorStatusView>;
  get_is_escrow_balance: (owner: Principal) => Promise<bigint>;
  get_loan: (loanId: bigint) => Promise<Opt<LoanRecord>>;
  get_machine_status: (owner: Opt<Principal>) => Promise<MachineStatusView>;
  get_scarcity_apr_bps: (utilizationBps: bigint) => Promise<bigint>;
  get_self_financed_quote: (
    requestedUsdE8s: bigint,
    isPledged: bigint,
    horizonDays: bigint,
  ) => Promise<DexResult<SelfFinancedQuoteView>>;
  health: () => Promise<CanisterHealth>;
  join_lending_machine: (
    amount: bigint,
    txKey: ClientTxKey,
  ) => Promise<DexResult<bigint>>;
  liquidate_or_seize_loan: (loanId: bigint) => Promise<DexResult<bigint>>;
  list_loans: (borrower: Opt<Principal>) => Promise<Array<LoanRecord>>;
  originate_loan: (
    debtAsset: AssetKind,
    amount: bigint,
    collateral: Array<[AssetKind, bigint]>,
    pledgedIs: bigint,
    guarantor: Opt<Principal>,
    maturityDays: bigint,
    txKey: ClientTxKey,
  ) => Promise<DexResult<LoanRecord>>;
  originate_self_financed_loan: (
    isPledged: bigint,
    trancheAPlusBUsdE8s: bigint,
    debtAsset: AssetKind,
    amount: bigint,
    payoutAsset: AssetKind,
    maturityDays: bigint,
    txKey: ClientTxKey,
  ) => Promise<DexResult<LoanRecord>>;
  process_guarantor_exit_queue: (maxItems: bigint) => Promise<DexResult<bigint>>;
  process_machine_exit_queue: (maxItems: bigint) => Promise<DexResult<bigint>>;
  register_core_asset: (entry: AssetRegistryEntry) => Promise<DexResult<null>>;
  repay_loan: (
    loanId: bigint,
    asset: AssetKind,
    amount: bigint,
    txKey: ClientTxKey,
  ) => Promise<DexResult<LoanRecord>>;
  request_guarantor_exit: (amount: bigint) => Promise<DexResult<bigint>>;
  request_machine_exit: (shares: bigint) => Promise<DexResult<bigint>>;
  set_dex_core: (canister: Principal) => Promise<DexResult<null>>;
  set_paused: (paused: boolean) => Promise<DexResult<null>>;
  set_phase: (phase: ProtocolPhase) => Promise<DexResult<null>>;
  set_reserve_core: (canister: Principal) => Promise<DexResult<null>>;
  withdraw_collateral: (
    asset: AssetKind,
    amount: bigint,
  ) => Promise<DexResult<bigint>>;
  withdraw_is: (amount: bigint) => Promise<DexResult<bigint>>;
}

export type LendingCoreActor = ActorSubclass<LendingCoreService>;

export const lendingCoreIdlFactory: IDL.InterfaceFactory = ({ IDL }) => {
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
  const LoanStatus = IDL.Variant({
    Repaid: IDL.Null,
    Active: IDL.Null,
    YellowZoneMarginCall: IDL.Null,
    Defaulted: IDL.Record({ default_id: IDL.Nat64 }),
  });
  const LoanHealthView = IDL.Record({
    status: LoanStatus,
    loan_id: IDL.Nat64,
    ltv_bps: IDL.Nat,
    collateral_usd_e8s: IDL.Nat,
    liquidatable: IDL.Bool,
    yellow_zone: IDL.Bool,
    total_debt_usd_e8s: IDL.Nat,
  });
  const Result = IDL.Variant({ Ok: LoanHealthView, Err: ProtocolError });
  const Result_1 = IDL.Variant({ Ok: IDL.Nat, Err: ProtocolError });
  const SelfFinancedQuoteView = IDL.Record({
    beyond_usd_e8s: IDL.Nat,
    contained_tti_e8s: IDL.Nat,
    external_machine_capacity_usd_e8s: IDL.Nat,
    cap_a_usd_e8s: IDL.Nat,
    reserve_excess_e_usd_e8s: IDL.Nat,
    is_pledged: IDL.Nat,
    neutral_usd_e8s: IDL.Nat,
    b_usd_e8s: IDL.Nat,
    cap_ab_usd_e8s: IDL.Nat,
    a_usd_e8s: IDL.Nat,
  });
  const Result_2 = IDL.Variant({
    Ok: SelfFinancedQuoteView,
    Err: ProtocolError,
  });
  const Result_3 = IDL.Variant({ Ok: IDL.Nat64, Err: ProtocolError });
  const LoanKind = IDL.Variant({
    SelfFinanced: IDL.Record({
      tranche_b_usd_e8s: IDL.Nat,
      tranche_a_usd_e8s: IDL.Nat,
    }),
    Standard: IDL.Null,
  });
  const LoanRecord = IDL.Record({
    id: IDL.Nat64,
    status: LoanStatus,
    principal_amount: IDL.Nat,
    yellow_zone_flagged: IDL.Bool,
    maturity_ns: IDL.Nat64,
    borrower_pledged_is: IDL.Nat,
    tranche_a_amount: IDL.Nat,
    debt_asset: AssetKind,
    kind: LoanKind,
    collateral_non_is: IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat)),
    guarantor_pledged_is: IDL.Nat,
    tranche_b_amount: IDL.Nat,
    apr_bps: IDL.Nat64,
    borrower: IDL.Principal,
    created_at_ns: IDL.Nat64,
    guarantor: IDL.Opt(IDL.Principal),
    last_accrual_ns: IDL.Nat64,
    uses_lending_machine: IDL.Bool,
    tti_locked_e8s: IDL.Nat,
    accrued_interest_amount: IDL.Nat,
    principal_usd_e8s: IDL.Nat,
  });
  const Result_4 = IDL.Variant({ Ok: LoanRecord, Err: ProtocolError });
  const Result_5 = IDL.Variant({ Ok: IDL.Null, Err: ProtocolError });
  const ProtocolPhase = IDL.Variant({
    Phase3Credit: IDL.Null,
    Phase2Auctions: IDL.Null,
    Phase4YieldAssets: IDL.Null,
    PhaseEMachines: IDL.Null,
    Phase1Launch: IDL.Null,
  });
  const LendingConfig = IDL.Record({
    origin_max_ltv_bps: IDL.Nat,
    tti_ledger: IDL.Opt(IDL.Principal),
    is_ledger: IDL.Opt(IDL.Principal),
    yellow_zone_ltv_bps: IDL.Nat,
    dex_core: IDL.Principal,
    reserve_core: IDL.Principal,
    phase: ProtocolPhase,
    seizure_ltv_bps: IDL.Nat,
    governance: IDL.Principal,
    default_fee_bps: IDL.Nat,
    paused: IDL.Bool,
  });
  const GuarantorStatusView = IDL.Record({
    committed_is: IDL.Nat,
    available_is: IDL.Nat,
    claimable_payouts: IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat)),
    guarantor: IDL.Principal,
  });
  const MachineStatusView = IDL.Record({
    exit_queue_len: IDL.Nat64,
    outstanding_tranche_b_usd_e8s: IDL.Nat,
    user_accrued_interest: IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat)),
    total_shares: IDL.Nat,
    total_is: IDL.Nat,
    user_shares: IDL.Nat,
    user_is_equivalent: IDL.Nat,
  });
  const CanisterHealth = IDL.Record({
    version: IDL.Text,
    canister: IDL.Text,
    phase: ProtocolPhase,
    governance: IDL.Principal,
    paused: IDL.Bool,
  });
  const ClientTxKey = IDL.Record({
    caller: IDL.Principal,
    client_created_at_ns: IDL.Nat64,
    client_nonce: IDL.Nat64,
  });

  return IDL.Service({
    check_loan_health: IDL.Func([IDL.Nat64], [Result], []),
    claim_is_payout: IDL.Func([], [Result_1], []),
    claim_lending_payout: IDL.Func([AssetKind], [Result_1], []),
    claim_machine_interest: IDL.Func([AssetKind], [Result_1], []),
    deposit_collateral: IDL.Func(
      [AssetKind, IDL.Nat, ClientTxKey],
      [Result_1],
      [],
    ),
    deposit_is: IDL.Func([IDL.Nat, IDL.Bool, ClientTxKey], [Result_1], []),
    get_audit_events: IDL.Func(
      [IDL.Nat64, IDL.Nat64],
      [IDL.Vec(IDL.Text)],
      ["query"],
    ),
    get_claimable: IDL.Func([IDL.Principal, AssetKind], [IDL.Nat], ["query"]),
    get_claimable_is: IDL.Func([IDL.Principal], [IDL.Nat], ["query"]),
    get_collateral_balance: IDL.Func(
      [IDL.Principal, AssetKind],
      [IDL.Nat],
      ["query"],
    ),
    get_config: IDL.Func([], [LendingConfig], ["query"]),
    get_guarantor_status: IDL.Func(
      [IDL.Principal],
      [GuarantorStatusView],
      ["query"],
    ),
    get_is_escrow_balance: IDL.Func([IDL.Principal], [IDL.Nat], ["query"]),
    get_loan: IDL.Func([IDL.Nat64], [IDL.Opt(LoanRecord)], ["query"]),
    get_machine_status: IDL.Func(
      [IDL.Opt(IDL.Principal)],
      [MachineStatusView],
      ["query"],
    ),
    get_scarcity_apr_bps: IDL.Func([IDL.Nat64], [IDL.Nat64], ["query"]),
    get_self_financed_quote: IDL.Func(
      [IDL.Nat, IDL.Nat, IDL.Nat],
      [Result_2],
      [],
    ),
    health: IDL.Func([], [CanisterHealth], ["query"]),
    join_lending_machine: IDL.Func([IDL.Nat, ClientTxKey], [Result_1], []),
    liquidate_or_seize_loan: IDL.Func([IDL.Nat64], [Result_3], []),
    list_loans: IDL.Func(
      [IDL.Opt(IDL.Principal)],
      [IDL.Vec(LoanRecord)],
      ["query"],
    ),
    originate_loan: IDL.Func(
      [
        AssetKind,
        IDL.Nat,
        IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat)),
        IDL.Nat,
        IDL.Opt(IDL.Principal),
        IDL.Nat64,
        ClientTxKey,
      ],
      [Result_4],
      [],
    ),
    originate_self_financed_loan: IDL.Func(
      [
        IDL.Nat,
        IDL.Nat,
        AssetKind,
        IDL.Nat,
        AssetKind,
        IDL.Nat64,
        ClientTxKey,
      ],
      [Result_4],
      [],
    ),
    process_guarantor_exit_queue: IDL.Func([IDL.Nat64], [Result_3], []),
    process_machine_exit_queue: IDL.Func([IDL.Nat64], [Result_3], []),
    register_core_asset: IDL.Func([AssetRegistryEntry], [Result_5], []),
    repay_loan: IDL.Func(
      [IDL.Nat64, AssetKind, IDL.Nat, ClientTxKey],
      [Result_4],
      [],
    ),
    request_guarantor_exit: IDL.Func([IDL.Nat], [Result_3], []),
    request_machine_exit: IDL.Func([IDL.Nat], [Result_3], []),
    set_dex_core: IDL.Func([IDL.Principal], [Result_5], []),
    set_paused: IDL.Func([IDL.Bool], [Result_5], []),
    set_phase: IDL.Func([ProtocolPhase], [Result_5], []),
    set_reserve_core: IDL.Func([IDL.Principal], [Result_5], []),
    withdraw_collateral: IDL.Func([AssetKind, IDL.Nat], [Result_1], []),
    withdraw_is: IDL.Func([IDL.Nat], [Result_1], []),
  });
};
