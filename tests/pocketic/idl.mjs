import { IDL } from "@icp-sdk/core/candid";

export const AssetKind = IDL.Variant({
  Icp: IDL.Null,
  Tti: IDL.Null,
  CkUsdc: IDL.Null,
  CkUsdt: IDL.Null,
  CkBtc: IDL.Null,
  CkEth: IDL.Null,
});

export const ProtocolPhase = IDL.Variant({
  Phase1Launch: IDL.Null,
  Phase2Auctions: IDL.Null,
  Phase3Credit: IDL.Null,
  Phase4YieldAssets: IDL.Null,
  PhaseEMachines: IDL.Null,
});

export const ProtocolError = IDL.Variant({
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
  InsufficientEscrowBalance: IDL.Record({ available: IDL.Nat, required: IDL.Nat }),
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

export const AssetRegistryEntry = IDL.Record({
  decimals: IDL.Nat8,
  asset: AssetKind,
  transfer_fee: IDL.Nat,
  enabled: IDL.Bool,
  ledger: IDL.Principal,
});

export const CanisterHealth = IDL.Record({
  version: IDL.Text,
  canister: IDL.Text,
  phase: ProtocolPhase,
  governance: IDL.Principal,
  paused: IDL.Bool,
});

export const ClientTxKey = IDL.Record({
  caller: IDL.Principal,
  client_created_at_ns: IDL.Nat64,
  client_nonce: IDL.Nat64,
});

export const Account = IDL.Record({
  owner: IDL.Principal,
  subaccount: IDL.Opt(IDL.Vec(IDL.Nat8)),
});

export const PoolPair = IDL.Record({
  asset_a: AssetKind,
  asset_b: AssetKind,
});

export const QuarantineStatus = IDL.Variant({
  Healthy: IDL.Null,
  Quarantined: IDL.Record({ triggered_at_ns: IDL.Nat64, reason: IDL.Text }),
});

export const OutZapMode = IDL.Variant({
  RawBasket: IDL.Null,
  BoundedTransfers: IDL.Record({ preferred_asset: AssetKind }),
  SingleAsset: IDL.Record({ min_out: IDL.Nat, target_asset: AssetKind }),
});

export const EscrowAsset = IDL.Variant({
  Is: IDL.Null,
  Core: AssetKind,
  Satellite: IDL.Principal,
});

export const FeeRoutingMode = IDL.Variant({
  ManualClaim: IDL.Null,
  AutoRecoveryThenCompound: IDL.Null,
  AutoCompound: IDL.Null,
});

export const ObligationLockKey = IDL.Record({
  obligation_id: IDL.Nat64,
  machine_id: IDL.Principal,
});

// ---------- ICRC Ledger IDL ----------
export const icrcLedgerInitIdl = () => {
  const ArchiveOptions = IDL.Record({
    num_blocks_to_archive: IDL.Nat64,
    max_transactions_per_response: IDL.Opt(IDL.Nat64),
    trigger_threshold: IDL.Nat64,
    more_controller_ids: IDL.Opt(IDL.Vec(IDL.Principal)),
    max_message_size_bytes: IDL.Opt(IDL.Nat64),
    cycles_for_archive_creation: IDL.Opt(IDL.Nat64),
    node_max_memory_size_bytes: IDL.Opt(IDL.Nat64),
    controller_id: IDL.Principal,
  });
  const Value = IDL.Rec();
  Value.fill(
    IDL.Variant({
      Int: IDL.Int,
      Map: IDL.Vec(IDL.Tuple(IDL.Text, Value)),
      Nat: IDL.Nat,
      Nat64: IDL.Nat64,
      Blob: IDL.Vec(IDL.Nat8),
      Text: IDL.Text,
      Array: IDL.Vec(Value),
    }),
  );
  const InitArgs = IDL.Record({
    decimals: IDL.Opt(IDL.Nat8),
    token_symbol: IDL.Text,
    transfer_fee: IDL.Nat,
    metadata: IDL.Vec(IDL.Tuple(IDL.Text, Value)),
    minting_account: Account,
    initial_balances: IDL.Vec(IDL.Tuple(Account, IDL.Nat)),
    fee_collector_account: IDL.Opt(Account),
    archive_options: ArchiveOptions,
    max_memo_length: IDL.Opt(IDL.Nat16),
    token_name: IDL.Text,
    feature_flags: IDL.Opt(IDL.Record({ icrc2: IDL.Bool })),
    index_principal: IDL.Opt(IDL.Principal),
  });
  const LedgerArg = IDL.Variant({
    Init: InitArgs,
    Upgrade: IDL.Opt(IDL.Null),
  });
  return [LedgerArg];
};

export const icrcLedgerIdl = ({ IDL: _IDL }) => {
  const TransferArg = IDL.Record({
    to: Account,
    fee: IDL.Opt(IDL.Nat),
    memo: IDL.Opt(IDL.Vec(IDL.Nat8)),
    from_subaccount: IDL.Opt(IDL.Vec(IDL.Nat8)),
    created_at_time: IDL.Opt(IDL.Nat64),
    amount: IDL.Nat,
  });
  const TransferError = IDL.Variant({
    GenericError: IDL.Record({ message: IDL.Text, error_code: IDL.Nat }),
    TemporarilyUnavailable: IDL.Null,
    BadBurn: IDL.Record({ min_burn_amount: IDL.Nat }),
    Duplicate: IDL.Record({ duplicate_of: IDL.Nat }),
    BadFee: IDL.Record({ expected_fee: IDL.Nat }),
    CreatedInFuture: IDL.Record({ ledger_time: IDL.Nat64 }),
    TooOld: IDL.Null,
    InsufficientFunds: IDL.Record({ balance: IDL.Nat }),
  });
  const ApproveArgs = IDL.Record({
    fee: IDL.Opt(IDL.Nat),
    memo: IDL.Opt(IDL.Vec(IDL.Nat8)),
    from_subaccount: IDL.Opt(IDL.Vec(IDL.Nat8)),
    created_at_time: IDL.Opt(IDL.Nat64),
    amount: IDL.Nat,
    expected_allowance: IDL.Opt(IDL.Nat),
    expires_at: IDL.Opt(IDL.Nat64),
    spender: Account,
  });
  const ApproveError = IDL.Variant({
    GenericError: IDL.Record({ message: IDL.Text, error_code: IDL.Nat }),
    TemporarilyUnavailable: IDL.Null,
    Duplicate: IDL.Record({ duplicate_of: IDL.Nat }),
    BadFee: IDL.Record({ expected_fee: IDL.Nat }),
    AllowanceChanged: IDL.Record({ current_allowance: IDL.Nat }),
    CreatedInFuture: IDL.Record({ ledger_time: IDL.Nat64 }),
    TooOld: IDL.Null,
    Expired: IDL.Record({ ledger_time: IDL.Nat64 }),
    InsufficientFunds: IDL.Record({ balance: IDL.Nat }),
  });
  const AllowanceArgs = IDL.Record({ account: Account, spender: Account });
  const Allowance = IDL.Record({
    allowance: IDL.Nat,
    expires_at: IDL.Opt(IDL.Nat64),
  });
  const TransferFromArgs = IDL.Record({
    spender_subaccount: IDL.Opt(IDL.Vec(IDL.Nat8)),
    from: Account,
    to: Account,
    amount: IDL.Nat,
    fee: IDL.Opt(IDL.Nat),
    memo: IDL.Opt(IDL.Vec(IDL.Nat8)),
    created_at_time: IDL.Opt(IDL.Nat64),
  });
  const TransferFromError = IDL.Variant({
    GenericError: IDL.Record({ message: IDL.Text, error_code: IDL.Nat }),
    TemporarilyUnavailable: IDL.Null,
    InsufficientAllowance: IDL.Record({ allowance: IDL.Nat }),
    BadFee: IDL.Record({ expected_fee: IDL.Nat }),
    Duplicate: IDL.Record({ duplicate_of: IDL.Nat }),
    CreatedInFuture: IDL.Record({ ledger_time: IDL.Nat64 }),
    TooOld: IDL.Null,
    InsufficientFunds: IDL.Record({ balance: IDL.Nat }),
  });
  const ICRC3Value = IDL.Rec();
  ICRC3Value.fill(
    IDL.Variant({
      Int: IDL.Int,
      Map: IDL.Vec(IDL.Tuple(IDL.Text, ICRC3Value)),
      Nat: IDL.Nat,
      Blob: IDL.Vec(IDL.Nat8),
      Text: IDL.Text,
      Array: IDL.Vec(ICRC3Value),
    }),
  );
  const BlockWithId = IDL.Record({ id: IDL.Nat, block: ICRC3Value });
  const GetBlocksResult = IDL.Record({
    log_length: IDL.Nat,
    blocks: IDL.Vec(BlockWithId),
    archived_blocks: IDL.Vec(
      IDL.Record({
        args: IDL.Vec(IDL.Record({ start: IDL.Nat, length: IDL.Nat })),
        callback: IDL.Func([], [], ["query"]),
      }),
    ),
  });
  return IDL.Service({
    icrc1_balance_of: IDL.Func([Account], [IDL.Nat], ["query"]),
    icrc1_total_supply: IDL.Func([], [IDL.Nat], ["query"]),
    icrc1_fee: IDL.Func([], [IDL.Nat], ["query"]),
    icrc1_minting_account: IDL.Func([], [IDL.Opt(Account)], ["query"]),
    icrc1_transfer: IDL.Func(
      [TransferArg],
      [IDL.Variant({ Ok: IDL.Nat, Err: TransferError })],
      [],
    ),
    icrc2_approve: IDL.Func(
      [ApproveArgs],
      [IDL.Variant({ Ok: IDL.Nat, Err: ApproveError })],
      [],
    ),
    icrc2_allowance: IDL.Func([AllowanceArgs], [Allowance], ["query"]),
    icrc2_transfer_from: IDL.Func(
      [TransferFromArgs],
      [IDL.Variant({ Ok: IDL.Nat, Err: TransferFromError })],
      [],
    ),
    icrc3_get_blocks: IDL.Func(
      [IDL.Vec(IDL.Record({ start: IDL.Nat, length: IDL.Nat }))],
      [GetBlocksResult],
      ["query"],
    ),
  });
};

// ---------- XRC Mock IDL ----------
export const xrcMockInitIdl = () => [IDL.Opt(IDL.Principal)];
export const xrcMockIdl = () => {
  const AssetClass = IDL.Variant({
    Cryptocurrency: IDL.Null,
    FiatCurrency: IDL.Null,
  });
  const Asset = IDL.Record({ class: AssetClass, symbol: IDL.Text });
  const ExchangeRateMetadata = IDL.Record({
    decimals: IDL.Nat32,
    forex_timestamp: IDL.Opt(IDL.Nat64),
    quote_asset_num_received_rates: IDL.Nat64,
    base_asset_num_received_rates: IDL.Nat64,
    base_asset_num_queried_sources: IDL.Nat64,
    standard_deviation: IDL.Nat64,
    quote_asset_num_queried_sources: IDL.Nat64,
  });
  const ExchangeRate = IDL.Record({
    metadata: ExchangeRateMetadata,
    rate: IDL.Nat64,
    timestamp: IDL.Nat64,
    quote_asset: Asset,
    base_asset: Asset,
  });
  const ExchangeRateError = IDL.Variant({
    AnonymousPrincipalNotAllowed: IDL.Null,
    CryptoQuoteAssetNotFound: IDL.Null,
    FailedToAcceptCycles: IDL.Null,
    ForexBaseAssetNotFound: IDL.Null,
    CryptoBaseAssetNotFound: IDL.Null,
    StablecoinRateTooFewRates: IDL.Null,
    ForexAssetsNotFound: IDL.Null,
    InconsistentRatesReceived: IDL.Null,
    RateLimited: IDL.Null,
    StablecoinRateZeroRate: IDL.Null,
    Other: IDL.Record({ code: IDL.Nat32, description: IDL.Text }),
    ForexInvalidTimestamp: IDL.Null,
    NotEnoughCycles: IDL.Null,
    ForexQuoteAssetNotFound: IDL.Null,
    StablecoinRateNotFound: IDL.Null,
    Pending: IDL.Null,
  });
  return IDL.Service({
    set_rate: IDL.Func([IDL.Text, IDL.Text, IDL.Nat64, IDL.Nat32], [], []),
    get_exchange_rate: IDL.Func(
      [IDL.Record({ timestamp: IDL.Opt(IDL.Nat64), quote_asset: Asset, base_asset: Asset })],
      [IDL.Variant({ Ok: ExchangeRate, Err: ExchangeRateError })],
      ["query"],
    ),
  });
};

// ---------- dex-core IDL ----------
export const dexCoreInitIdl = () => [
  IDL.Record({
    tti_ledger: IDL.Principal,
    is_ledger: IDL.Principal,
    core_assets: IDL.Opt(IDL.Vec(AssetRegistryEntry)),
    xrc_canister: IDL.Principal,
    reserve_core: IDL.Opt(IDL.Principal),
    governance: IDL.Principal,
    creator_fee_account: IDL.Opt(IDL.Principal),
  }),
];

export const dexCoreIdl = () => {
  const ResUnit = IDL.Variant({ Ok: IDL.Null, Err: ProtocolError });
  const ResNat = IDL.Variant({ Ok: IDL.Nat, Err: ProtocolError });
  const ResU64 = IDL.Variant({ Ok: IDL.Nat64, Err: ProtocolError });
  const ResPairNat = IDL.Variant({ Ok: IDL.Tuple(IDL.Nat, IDL.Nat), Err: ProtocolError });
  const ResAssetVec = IDL.Variant({
    Ok: IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat)),
    Err: ProtocolError,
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
  const EscrowBalance = IDL.Record({ locked: IDL.Nat, available: IDL.Nat });
  const ClosedEpochRecord = IDL.Record({
    start_ns: IDL.Nat64,
    fee_pot: IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat)),
    epoch: IDL.Nat64,
    account_integrals: IDL.Vec(IDL.Tuple(Account, IDL.Nat)),
    synced_block_tip: IDL.Nat64,
    total_integral: IDL.Nat,
    distributed_totals: IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat)),
    end_ns: IDL.Nat64,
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
    ppl_account: Account,
    pending_basket_usd_e8s: IDL.Nat,
    pending_basket: IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat)),
  });
  const FeeStats = IDL.Record({
    total_tti_fixed_fees: IDL.Nat,
    total_ppl_fees: IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat)),
    total_lp_fees: IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat)),
    total_creator_fees: IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat)),
  });
  const AutoCompoundPositionView = IDL.Record({
    shares: IDL.Nat,
    estimated_is: IDL.Nat,
    total_shares: IDL.Nat,
    total_vault_is: IDL.Nat,
  });
  const CachedXrcRate = IDL.Record({
    fetched_at_ns: IDL.Nat64,
    price_usd_e8s: IDL.Nat,
    xrc_timestamp: IDL.Nat64,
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
  return IDL.Service({
    health: IDL.Func([], [CanisterHealth], ["query"]),
    get_config: IDL.Func([], [DexConfig], ["query"]),
    get_global_is_metadata: IDL.Func([], [GlobalIsMetadata], ["query"]),
    get_dex_valuation_snapshot: IDL.Func([], [DexValuationSnapshot], ["query"]),
    get_pool_weights_and_twaps: IDL.Func([], [IDL.Vec(CorePoolView)], ["query"]),
    list_live_core_is_pools: IDL.Func([], [IDL.Vec(CorePoolView)], ["query"]),
    list_dormant_whitelisted_pairs: IDL.Func([], [IDL.Vec(PoolPair)], ["query"]),
    list_satellite_pools: IDL.Func([], [IDL.Vec(SatellitePool)], ["query"]),
    get_bootstrap_status: IDL.Func(
      [PoolPair],
      [IDL.Variant({ Ok: BootstrapStatusView, Err: ProtocolError })],
      ["query"],
    ),
    get_escrow_balance: IDL.Func([IDL.Principal, AssetKind], [EscrowBalance], ["query"]),
    get_is_escrow_balance: IDL.Func([IDL.Principal], [EscrowBalance], ["query"]),
    get_claimable_balance: IDL.Func([IDL.Principal, EscrowAsset], [IDL.Nat], ["query"]),
    get_ppl_status: IDL.Func([], [PplStatusView], ["query"]),
    get_fee_split_stats: IDL.Func([], [FeeStats], ["query"]),
    get_auto_compound_position: IDL.Func([IDL.Principal], [AutoCompoundPositionView], ["query"]),
    get_closed_epoch_proof: IDL.Func(
      [IDL.Nat64],
      [IDL.Variant({ Ok: ClosedEpochRecord, Err: ProtocolError })],
      ["query"],
    ),
    get_pool_quarantine_status: IDL.Func(
      [PoolPair],
      [IDL.Variant({ Ok: QuarantineStatus, Err: ProtocolError })],
      ["query"],
    ),
    get_xrc_prices: IDL.Func([], [IDL.Vec(IDL.Tuple(AssetKind, CachedXrcRate))], ["query"]),
    get_audit_events: IDL.Func([], [IDL.Vec(IDL.Text)], ["query"]),
    get_asset_registry: IDL.Func([], [IDL.Vec(AssetRegistryEntry)], ["query"]),
    quote_max_conversion_slice: IDL.Func([AssetKind, IDL.Nat64], [ResPairNat], ["query"]),

    deposit: IDL.Func([AssetKind, IDL.Nat, ClientTxKey], [ResNat], []),
    deposit_is: IDL.Func([IDL.Nat, ClientTxKey], [ResNat], []),
    withdraw: IDL.Func([AssetKind, IDL.Nat, ClientTxKey], [ResNat], []),
    withdraw_is: IDL.Func([IDL.Nat, ClientTxKey], [ResNat], []),
    retry_claim_internal_subaccount: IDL.Func([EscrowAsset], [ResNat], []),
    pledge_bootstrap_pool: IDL.Func(
      [PoolPair, IDL.Nat, IDL.Nat, ClientTxKey],
      [IDL.Variant({ Ok: BootstrapStatusView, Err: ProtocolError })],
      [],
    ),
    withdraw_bootstrap_pledge: IDL.Func(
      [PoolPair, AssetKind, IDL.Nat],
      [IDL.Variant({ Ok: BootstrapStatusView, Err: ProtocolError })],
      [],
    ),
    finalize_bootstrap_pool: IDL.Func(
      [PoolPair],
      [IDL.Variant({ Ok: BootstrapStatusView, Err: ProtocolError })],
      [],
    ),
    mint_is_with_5050_netted_zap: IDL.Func(
      [AssetKind, AssetKind, IDL.Nat, IDL.Nat, IDL.Nat, ClientTxKey],
      [ResNat],
      [],
    ),
    burn_global_is: IDL.Func([IDL.Nat, OutZapMode, ClientTxKey], [ResAssetVec], []),
    swap_exact_in_core: IDL.Func([AssetKind, AssetKind, IDL.Nat, IDL.Nat, ClientTxKey], [ResNat], []),
    swap_exact_out_core: IDL.Func([AssetKind, AssetKind, IDL.Nat, IDL.Nat, ClientTxKey], [ResNat], []),
    sync_epochs_and_route: IDL.Func([], [ResU64], []),
    set_fee_routing_mode: IDL.Func([FeeRoutingMode], [ResUnit], []),
    claim_fee_basket: IDL.Func([], [ResAssetVec], []),
    claim_fees_as: IDL.Func([AssetKind, IDL.Nat], [ResAssetVec], []),
    claim_creator_fees: IDL.Func([ClientTxKey], [ResAssetVec], []),
    withdraw_auto_compound_is: IDL.Func([IDL.Nat], [ResNat], []),
    create_satellite_pool: IDL.Func([IDL.Principal, IDL.Principal], [ResU64], []),
    add_satellite_liquidity: IDL.Func([IDL.Nat64, IDL.Nat, IDL.Nat], [ResNat], []),
    remove_satellite_liquidity: IDL.Func([IDL.Nat64, IDL.Nat], [ResPairNat], []),
    swap_satellite_exact_in: IDL.Func([IDL.Nat64, IDL.Principal, IDL.Nat, IDL.Nat], [ResNat], []),
    whitelist_extra_asset: IDL.Func([IDL.Principal], [ResUnit], []),
    register_core_asset: IDL.Func([AssetRegistryEntry], [ResUnit], []),
    refresh_xrc_now: IDL.Func([], [ResUnit], []),
    attempt_burn_or_transfer_ppl_is: IDL.Func([], [ResUnit], []),
    announce_pair_delisting: IDL.Func([PoolPair], [ResU64], []),
    execute_pair_delisting: IDL.Func([PoolPair], [ResUnit], []),
    claim_delisted_pool: IDL.Func([PoolPair], [ResPairNat], []),
    set_reserve_core: IDL.Func([IDL.Principal], [ResUnit], []),
    set_lending_core: IDL.Func([IDL.Principal], [ResUnit], []),
    set_lending_enabled: IDL.Func([IDL.Bool], [ResUnit], []),
    set_phase: IDL.Func([ProtocolPhase], [ResUnit], []),
    set_paused: IDL.Func([IDL.Bool], [ResUnit], []),
    set_epoch_duration_ns: IDL.Func([IDL.Nat64], [ResUnit], []),
    set_xrc_max_age_ns: IDL.Func([IDL.Nat64], [ResUnit], []),
    set_auto_compound_enabled: IDL.Func([IDL.Bool], [ResUnit], []),
    set_guarantor_impairment: IDL.Func([IDL.Principal, IDL.Bool], [ResUnit], []),
    set_quarantine_status: IDL.Func([PoolPair, QuarantineStatus], [ResUnit], []),
    lock_for_obligation: IDL.Func([ObligationLockKey, IDL.Principal, AssetKind, IDL.Nat], [ResUnit], []),
    unlock_obligation: IDL.Func([ObligationLockKey], [ResUnit], []),
    settle_obligation: IDL.Func([ObligationLockKey, IDL.Principal, IDL.Nat], [ResUnit], []),
  });
};

// ---------- reserve-core IDL ----------
export const reserveCoreInitIdl = () => [
  IDL.Record({
    tti_ledger: IDL.Principal,
    is_ledger: IDL.Principal,
    core_assets: IDL.Opt(IDL.Vec(AssetRegistryEntry)),
    xrc_canister: IDL.Principal,
    dex_core: IDL.Principal,
    governance: IDL.Principal,
    creator_fee_account: IDL.Principal,
  }),
];

export const reserveCoreIdl = () => {
  const ResUnit = IDL.Variant({ Ok: IDL.Null, Err: ProtocolError });
  const ResNat = IDL.Variant({ Ok: IDL.Nat, Err: ProtocolError });
  const ResU64 = IDL.Variant({ Ok: IDL.Nat64, Err: ProtocolError });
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
  const IsValuationView = IDL.Record({
    v_is_reserve_usd_e8s: IDL.Nat,
    committed_total_is: IDL.Nat,
    r_redeem_usd_e8s: IDL.Nat,
    non_tti_per_is_usd_e8s: IDL.Nat,
    v_is_recoverable_usd_e8s: IDL.Nat,
  });
  const ReserveExcessView = IDL.Record({
    buffer_d13_usd_e8s: IDL.Nat,
    q_usd_e8s: IDL.Nat,
    excess_e_usd_e8s: IDL.Nat,
    a_free_usd_e8s: IDL.Nat,
    is_deficit: IDL.Bool,
  });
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
  const ConversionQueueEntryView = IDL.Record({
    a_liquid: IDL.Nat,
    asset: AssetKind,
    a_transit: IDL.Nat,
    usd_value_e8s: IDL.Nat,
    a_free: IDL.Nat,
  });
  const ConversionRunResult = IDL.Record({
    ckbtc_out: IDL.Opt(IDL.Nat),
    asset: AssetKind,
    slice_in: IDL.Nat,
    deferred_reason: IDL.Opt(IDL.Text),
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
  const TtiAuctionStatus = IDL.Variant({ Open: IDL.Null, Closed: IDL.Null, Settled: IDL.Null });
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
  const IsAuctionStatus = IDL.Variant({ Open: IDL.Null, Cancelled: IDL.Null, Settled: IDL.Null });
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
  const AcquisitionCoverageView = IDL.Record({
    reserve_value_in_ckbtc_e8s: IDL.Nat,
    active_acquired_ckbtc_basis_e8s: IDL.Nat,
    coverage_bps: IDL.Nat,
  });
  return IDL.Service({
    health: IDL.Func([], [CanisterHealth], ["query"]),
    get_config: IDL.Func([], [ReserveConfig], ["query"]),
    total_minted_e8s: IDL.Func([], [IDL.Nat], ["query"]),
    remaining_mintable_e8s: IDL.Func([], [IDL.Nat], ["query"]),
    get_intrinsic_b: IDL.Func([], [IntrinsicValuationView], ["query"]),
    get_redemption_rate: IDL.Func([], [IDL.Nat], ["query"]),
    get_is_valuations: IDL.Func([], [IsValuationView], ["query"]),
    get_reserve_excess_e: IDL.Func([], [ReserveExcessView], ["query"]),
    get_acquisition_coverage: IDL.Func([], [AcquisitionCoverageView], ["query"]),
    compute_new_loan_headroom: IDL.Func([AssetKind], [IDL.Nat], ["query"]),
    get_lending_risk_context: IDL.Func([AssetKind], [LendingRiskContext], ["query"]),
    get_a_liquid_summary: IDL.Func(
      [],
      [IDL.Vec(IDL.Tuple(AssetKind, IDL.Nat, IDL.Nat, IDL.Nat))],
      ["query"],
    ),
    get_claimable: IDL.Func([IDL.Principal, AssetKind], [IDL.Nat], ["query"]),
    get_mint_quote: IDL.Func(
      [IDL.Nat, AssetKind, AssetKind, AssetKind],
      [IDL.Variant({ Ok: MintQuoteView, Err: ProtocolError })],
      ["query"],
    ),
    get_redemption_queue: IDL.Func([], [RedemptionQueueView], ["query"]),
    get_redemption_receipt: IDL.Func([IDL.Text], [IDL.Opt(RedemptionReceipt)], ["query"]),
    get_conversion_queue: IDL.Func([], [IDL.Vec(ConversionQueueEntryView)], ["query"]),
    get_seizure_vault_stats: IDL.Func([], [SeizureVaultStatsView], ["query"]),
    list_borrower_defaults: IDL.Func([], [IDL.Vec(DefaultRecord)], ["query"]),
    get_borrower_revival_quote: IDL.Func(
      [IDL.Nat64, IDL.Nat],
      [IDL.Variant({ Ok: RevivalQuoteView, Err: ProtocolError })],
      ["query"],
    ),
    get_auction_status: IDL.Func(
      [IDL.Nat64],
      [IDL.Variant({ Ok: AuctionStatusView, Err: ProtocolError })],
      ["query"],
    ),
    get_seized_is_auction: IDL.Func(
      [IDL.Nat64],
      [IDL.Variant({ Ok: SeizedIsAuction, Err: ProtocolError })],
      ["query"],
    ),
    list_seized_is_auctions: IDL.Func([], [IDL.Vec(SeizedIsAuction)], ["query"]),
    list_returned_tti_auctions: IDL.Func(
      [IDL.Nat64],
      [IDL.Vec(AuctionStatusView)],
      ["query"],
    ),
    get_audit_events: IDL.Func([IDL.Nat64, IDL.Nat64], [IDL.Vec(IDL.Text)], ["query"]),

    refresh_valuation: IDL.Func(
      [],
      [IDL.Variant({ Ok: IntrinsicValuationView, Err: ProtocolError })],
      [],
    ),
    mint_tti_pooled_path_a: IDL.Func(
      [AssetKind, AssetKind, IDL.Nat, ClientTxKey],
      [IDL.Variant({ Ok: MintReceipt, Err: ProtocolError })],
      [],
    ),
    mint_tti_unpooled_path_b: IDL.Func(
      [AssetKind, AssetKind, AssetKind, IDL.Nat, ClientTxKey],
      [IDL.Variant({ Ok: MintReceipt, Err: ProtocolError })],
      [],
    ),
    run_deferred_conversion: IDL.Func(
      [],
      [IDL.Variant({ Ok: IDL.Vec(ConversionRunResult), Err: ProtocolError })],
      [],
    ),
    redeem_tti: IDL.Func(
      [IDL.Nat, AssetKind, ClientTxKey],
      [IDL.Variant({ Ok: RedemptionReceipt, Err: ProtocolError })],
      [],
    ),
    process_redemption_queue: IDL.Func([IDL.Nat64], [ResU64], []),
    retry_claim: IDL.Func([AssetKind], [ResNat], []),
    fund_redemption_fee_buffer: IDL.Func([AssetKind, IDL.Nat], [ResUnit], []),
    revive_defaulted_position: IDL.Func(
      [IDL.Nat64, IDL.Nat, IDL.Nat],
      [IDL.Variant({ Ok: RevivalQuoteView, Err: ProtocolError })],
      [],
    ),
    resolve_revival: IDL.Func(
      [IDL.Nat64],
      [IDL.Variant({ Ok: IDL.Opt(RevivalQuoteView), Err: ProtocolError })],
      [],
    ),
    pop_expired_defaults_fifo: IDL.Func([IDL.Nat64], [IDL.Nat64], []),
    open_returned_tti_auction: IDL.Func([], [ResU64], []),
    place_sealed_bid: IDL.Func([IDL.Nat64, IDL.Nat, IDL.Nat, AssetKind, IDL.Nat], [ResU64], []),
    withdraw_bid_deposit: IDL.Func([IDL.Nat64, IDL.Nat64], [ResNat], []),
    settle_auction: IDL.Func([IDL.Nat64], [ResU64], []),
    open_seized_is_auction: IDL.Func([IDL.Nat, IDL.Opt(IDL.Nat64)], [ResU64], []),
    bid_seized_is_auction: IDL.Func([IDL.Nat64, AssetKind, IDL.Nat], [ResUnit], []),
    settle_seized_is_auction: IDL.Func([IDL.Nat64], [ResUnit], []),
    lock_is_for_machine: IDL.Func([IDL.Principal, IDL.Nat, IDL.Nat], [ResUnit], []),
    unlock_is_for_machine: IDL.Func([IDL.Principal, IDL.Nat, IDL.Nat], [ResUnit], []),
    register_machine: IDL.Func([IDL.Principal, IDL.Text, IDL.Nat64], [ResUnit], []),
    register_core_asset: IDL.Func([AssetRegistryEntry], [ResUnit], []),
    set_lending_core: IDL.Func([IDL.Principal], [ResUnit], []),
    set_lending_enabled: IDL.Func([IDL.Bool], [ResUnit], []),
    set_paused: IDL.Func([IDL.Bool], [ResUnit], []),
    set_phase: IDL.Func([ProtocolPhase], [ResUnit], []),
    set_tti_auction_duration_ns: IDL.Func([IDL.Nat64], [ResUnit], []),
    set_xrc_max_age_ns: IDL.Func([IDL.Nat64], [ResUnit], []),
    governance_toggle_auto_convert: IDL.Func([IDL.Bool], [ResUnit], []),
  });
};

// ---------- lending-core IDL ----------
export const lendingCoreInitIdl = () => [
  IDL.Record({
    governance: IDL.Principal,
    reserve_core: IDL.Principal,
    dex_core: IDL.Principal,
  }),
];

export const lendingCoreIdl = () => {
  const ResUnit = IDL.Variant({ Ok: IDL.Null, Err: ProtocolError });
  const ResNat = IDL.Variant({ Ok: IDL.Nat, Err: ProtocolError });
  const ResU64 = IDL.Variant({ Ok: IDL.Nat64, Err: ProtocolError });
  const LoanKind = IDL.Variant({
    Standard: IDL.Null,
    SelfFinanced: IDL.Record({ tranche_b_usd_e8s: IDL.Nat, tranche_a_usd_e8s: IDL.Nat }),
  });
  const LoanStatus = IDL.Variant({
    Repaid: IDL.Null,
    Active: IDL.Null,
    YellowZoneMarginCall: IDL.Null,
    Defaulted: IDL.Record({ default_id: IDL.Nat64 }),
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
  const LoanHealthView = IDL.Record({
    status: LoanStatus,
    loan_id: IDL.Nat64,
    ltv_bps: IDL.Nat,
    collateral_usd_e8s: IDL.Nat,
    liquidatable: IDL.Bool,
    yellow_zone: IDL.Bool,
    total_debt_usd_e8s: IDL.Nat,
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
  return IDL.Service({
    health: IDL.Func([], [CanisterHealth], ["query"]),
    get_config: IDL.Func([], [LendingConfig], ["query"]),
    get_scarcity_apr_bps: IDL.Func([IDL.Nat64], [IDL.Nat64], ["query"]),
    get_loan: IDL.Func([IDL.Nat64], [IDL.Opt(LoanRecord)], ["query"]),
    list_loans: IDL.Func([IDL.Opt(IDL.Principal)], [IDL.Vec(LoanRecord)], ["query"]),
    get_collateral_balance: IDL.Func([IDL.Principal, AssetKind], [IDL.Nat], ["query"]),
    get_is_escrow_balance: IDL.Func([IDL.Principal], [IDL.Nat], ["query"]),
    get_guarantor_status: IDL.Func([IDL.Principal], [GuarantorStatusView], ["query"]),
    get_claimable: IDL.Func([IDL.Principal, AssetKind], [IDL.Nat], ["query"]),
    get_claimable_is: IDL.Func([IDL.Principal], [IDL.Nat], ["query"]),
    get_machine_status: IDL.Func([IDL.Opt(IDL.Principal)], [MachineStatusView], ["query"]),
    get_audit_events: IDL.Func([IDL.Nat64, IDL.Nat64], [IDL.Vec(IDL.Text)], ["query"]),

    deposit_collateral: IDL.Func([AssetKind, IDL.Nat, ClientTxKey], [ResNat], []),
    withdraw_collateral: IDL.Func([AssetKind, IDL.Nat], [ResNat], []),
    deposit_is: IDL.Func([IDL.Nat, IDL.Bool, ClientTxKey], [ResNat], []),
    withdraw_is: IDL.Func([IDL.Nat], [ResNat], []),
    request_guarantor_exit: IDL.Func([IDL.Nat], [ResU64], []),
    process_guarantor_exit_queue: IDL.Func([IDL.Nat64], [ResU64], []),
    claim_lending_payout: IDL.Func([AssetKind], [ResNat], []),
    claim_is_payout: IDL.Func([], [ResNat], []),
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
      [IDL.Variant({ Ok: LoanRecord, Err: ProtocolError })],
      [],
    ),
    repay_loan: IDL.Func(
      [IDL.Nat64, AssetKind, IDL.Nat, ClientTxKey],
      [IDL.Variant({ Ok: LoanRecord, Err: ProtocolError })],
      [],
    ),
    check_loan_health: IDL.Func(
      [IDL.Nat64],
      [IDL.Variant({ Ok: LoanHealthView, Err: ProtocolError })],
      [],
    ),
    liquidate_or_seize_loan: IDL.Func([IDL.Nat64], [ResU64], []),
    join_lending_machine: IDL.Func([IDL.Nat, ClientTxKey], [ResNat], []),
    request_machine_exit: IDL.Func([IDL.Nat], [ResU64], []),
    process_machine_exit_queue: IDL.Func([IDL.Nat64], [ResU64], []),
    claim_machine_interest: IDL.Func([AssetKind], [ResNat], []),
    get_self_financed_quote: IDL.Func(
      [IDL.Nat, IDL.Nat, IDL.Nat],
      [IDL.Variant({ Ok: SelfFinancedQuoteView, Err: ProtocolError })],
      [],
    ),
    originate_self_financed_loan: IDL.Func(
      [IDL.Nat, IDL.Nat, AssetKind, IDL.Nat, AssetKind, IDL.Nat64, ClientTxKey],
      [IDL.Variant({ Ok: LoanRecord, Err: ProtocolError })],
      [],
    ),
    set_paused: IDL.Func([IDL.Bool], [ResUnit], []),
    set_phase: IDL.Func([ProtocolPhase], [ResUnit], []),
    set_reserve_core: IDL.Func([IDL.Principal], [ResUnit], []),
    set_dex_core: IDL.Func([IDL.Principal], [ResUnit], []),
    register_core_asset: IDL.Func([AssetRegistryEntry], [ResUnit], []),
  });
};
