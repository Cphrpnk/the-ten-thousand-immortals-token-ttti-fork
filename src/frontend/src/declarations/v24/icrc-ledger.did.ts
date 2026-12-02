import type { ActorSubclass } from "@icp-sdk/core/agent";
import type { IDL } from "@icp-sdk/core/candid";
import type { Principal } from "@icp-sdk/core/principal";

export type Opt<T> = [] | [T];

export interface IcrcAccount {
  owner: Principal;
  subaccount: Opt<Uint8Array>;
}

export interface TransferArg {
  from_subaccount: Opt<Uint8Array>;
  to: IcrcAccount;
  amount: bigint;
  fee: Opt<bigint>;
  memo: Opt<Uint8Array>;
  created_at_time: Opt<bigint>;
}

export type TransferError =
  | { BadFee: { expected_fee: bigint } }
  | { BadBurn: { min_burn_amount: bigint } }
  | { InsufficientFunds: { balance: bigint } }
  | { TooOld: null }
  | { CreatedInFuture: { ledger_time: bigint } }
  | { TemporarilyUnavailable: null }
  | { Duplicate: { duplicate_of: bigint } }
  | { GenericError: { error_code: bigint; message: string } };

export type TransferResult = { Ok: bigint } | { Err: TransferError };

export interface ApproveArgs {
  fee: Opt<bigint>;
  memo: Opt<Uint8Array>;
  from_subaccount: Opt<Uint8Array>;
  created_at_time: Opt<bigint>;
  amount: bigint;
  expected_allowance: Opt<bigint>;
  expires_at: Opt<bigint>;
  spender: IcrcAccount;
}

export type ApproveError =
  | { GenericError: { message: string; error_code: bigint } }
  | { TemporarilyUnavailable: null }
  | { Duplicate: { duplicate_of: bigint } }
  | { BadFee: { expected_fee: bigint } }
  | { AllowanceChanged: { current_allowance: bigint } }
  | { CreatedInFuture: { ledger_time: bigint } }
  | { TooOld: null }
  | { Expired: { ledger_time: bigint } }
  | { InsufficientFunds: { balance: bigint } };

export type ApproveResult = { Ok: bigint } | { Err: ApproveError };

export interface AllowanceArgs {
  account: IcrcAccount;
  spender: IcrcAccount;
}

export interface Allowance {
  allowance: bigint;
  expires_at: Opt<bigint>;
}

export interface TransferFromArgs {
  spender_subaccount: Opt<Uint8Array>;
  from: IcrcAccount;
  to: IcrcAccount;
  amount: bigint;
  fee: Opt<bigint>;
  memo: Opt<Uint8Array>;
  created_at_time: Opt<bigint>;
}

export type TransferFromError =
  | { BadFee: { expected_fee: bigint } }
  | { BadBurn: { min_burn_amount: bigint } }
  | { InsufficientFunds: { balance: bigint } }
  | { InsufficientAllowance: { allowance: bigint } }
  | { TooOld: null }
  | { CreatedInFuture: { ledger_time: bigint } }
  | { Duplicate: { duplicate_of: bigint } }
  | { TemporarilyUnavailable: null }
  | { GenericError: { error_code: bigint; message: string } };

export type TransferFromResult = { Ok: bigint } | { Err: TransferFromError };

export type MetadataValue =
  | { Nat: bigint }
  | { Int: bigint }
  | { Text: string }
  | { Blob: Uint8Array };

export interface StandardRecord {
  url: string;
  name: string;
}

export interface ArchiveInfo {
  canister_id: Principal;
  block_range_start: bigint;
  block_range_end: bigint;
}

export interface GetBlocksArgs {
  start: bigint;
  length: bigint;
}

export type Icrc3Value =
  | { Blob: Uint8Array }
  | { Text: string }
  | { Nat: bigint }
  | { Int: bigint }
  | { Array: Array<Icrc3Value> }
  | { Map: Array<[string, Icrc3Value]> };

export interface GetBlocksResult {
  log_length: bigint;
  blocks: Array<{ id: bigint; block: Icrc3Value }>;
  archived_blocks: Array<{
    args: Array<GetBlocksArgs>;
    callback: unknown;
  }>;
}

export interface Icrc3DataCertificate {
  certificate: Uint8Array;
  hash_tree: Uint8Array;
}

export type GetIndexPrincipalResult =
  | { Ok: Principal }
  | {
      Err:
        | { IndexPrincipalNotSet: null }
        | { GenericError: { error_code: bigint; description: string } };
    };

export interface IcrcLedgerService {
  archives: () => Promise<Array<ArchiveInfo>>;
  icrc1_name: () => Promise<string>;
  icrc1_symbol: () => Promise<string>;
  icrc1_decimals: () => Promise<number>;
  icrc1_metadata: () => Promise<Array<[string, MetadataValue]>>;
  icrc1_total_supply: () => Promise<bigint>;
  icrc1_fee: () => Promise<bigint>;
  icrc1_minting_account: () => Promise<Opt<IcrcAccount>>;
  icrc1_balance_of: (account: IcrcAccount) => Promise<bigint>;
  icrc1_transfer: (args: TransferArg) => Promise<TransferResult>;
  icrc1_supported_standards: () => Promise<Array<StandardRecord>>;
  icrc2_approve: (args: ApproveArgs) => Promise<ApproveResult>;
  icrc2_allowance: (args: AllowanceArgs) => Promise<Allowance>;
  icrc2_transfer_from: (args: TransferFromArgs) => Promise<TransferFromResult>;
  icrc3_get_tip_certificate: () => Promise<Opt<Icrc3DataCertificate>>;
  icrc3_get_blocks: (args: Array<GetBlocksArgs>) => Promise<GetBlocksResult>;
  icrc3_supported_block_types: () => Promise<
    Array<{ block_type: string; url: string }>
  >;
  icrc10_supported_standards: () => Promise<Array<StandardRecord>>;
  icrc106_get_index_principal: () => Promise<GetIndexPrincipalResult>;
  is_ledger_ready: () => Promise<boolean>;
}

export type IcrcLedgerActor = ActorSubclass<IcrcLedgerService>;

export const icrcLedgerIdlFactory: IDL.InterfaceFactory = ({ IDL }) => {
  const ICRC3Value = IDL.Rec();
  const GetBlocksResult = IDL.Rec();

  const Subaccount = IDL.Vec(IDL.Nat8);
  const Account = IDL.Record({
    owner: IDL.Principal,
    subaccount: IDL.Opt(Subaccount),
  });
  const Tokens = IDL.Nat;
  const BlockIndex = IDL.Nat;
  const Timestamp = IDL.Nat64;

  const TransferArg = IDL.Record({
    from_subaccount: IDL.Opt(Subaccount),
    to: Account,
    amount: Tokens,
    fee: IDL.Opt(Tokens),
    memo: IDL.Opt(IDL.Vec(IDL.Nat8)),
    created_at_time: IDL.Opt(Timestamp),
  });

  const TransferError = IDL.Variant({
    BadFee: IDL.Record({ expected_fee: Tokens }),
    BadBurn: IDL.Record({ min_burn_amount: Tokens }),
    InsufficientFunds: IDL.Record({ balance: Tokens }),
    TooOld: IDL.Null,
    CreatedInFuture: IDL.Record({ ledger_time: Timestamp }),
    TemporarilyUnavailable: IDL.Null,
    Duplicate: IDL.Record({ duplicate_of: BlockIndex }),
    GenericError: IDL.Record({ error_code: IDL.Nat, message: IDL.Text }),
  });
  const TransferResult = IDL.Variant({
    Ok: BlockIndex,
    Err: TransferError,
  });

  const ApproveArgs = IDL.Record({
    fee: IDL.Opt(IDL.Nat),
    memo: IDL.Opt(IDL.Vec(IDL.Nat8)),
    from_subaccount: IDL.Opt(IDL.Vec(IDL.Nat8)),
    created_at_time: IDL.Opt(Timestamp),
    amount: IDL.Nat,
    expected_allowance: IDL.Opt(IDL.Nat),
    expires_at: IDL.Opt(Timestamp),
    spender: Account,
  });

  const ApproveError = IDL.Variant({
    GenericError: IDL.Record({ message: IDL.Text, error_code: IDL.Nat }),
    TemporarilyUnavailable: IDL.Null,
    Duplicate: IDL.Record({ duplicate_of: BlockIndex }),
    BadFee: IDL.Record({ expected_fee: IDL.Nat }),
    AllowanceChanged: IDL.Record({ current_allowance: IDL.Nat }),
    CreatedInFuture: IDL.Record({ ledger_time: Timestamp }),
    TooOld: IDL.Null,
    Expired: IDL.Record({ ledger_time: Timestamp }),
    InsufficientFunds: IDL.Record({ balance: IDL.Nat }),
  });
  const ApproveResult = IDL.Variant({
    Ok: BlockIndex,
    Err: ApproveError,
  });

  const AllowanceArgs = IDL.Record({
    account: Account,
    spender: Account,
  });
  const Allowance = IDL.Record({
    allowance: IDL.Nat,
    expires_at: IDL.Opt(Timestamp),
  });

  const TransferFromArgs = IDL.Record({
    spender_subaccount: IDL.Opt(Subaccount),
    from: Account,
    to: Account,
    amount: Tokens,
    fee: IDL.Opt(Tokens),
    memo: IDL.Opt(IDL.Vec(IDL.Nat8)),
    created_at_time: IDL.Opt(Timestamp),
  });
  const TransferFromError = IDL.Variant({
    BadFee: IDL.Record({ expected_fee: Tokens }),
    BadBurn: IDL.Record({ min_burn_amount: Tokens }),
    InsufficientFunds: IDL.Record({ balance: Tokens }),
    InsufficientAllowance: IDL.Record({ allowance: Tokens }),
    TooOld: IDL.Null,
    CreatedInFuture: IDL.Record({ ledger_time: Timestamp }),
    Duplicate: IDL.Record({ duplicate_of: BlockIndex }),
    TemporarilyUnavailable: IDL.Null,
    GenericError: IDL.Record({ error_code: IDL.Nat, message: IDL.Text }),
  });
  const TransferFromResult = IDL.Variant({
    Ok: BlockIndex,
    Err: TransferFromError,
  });

  const MetadataValue = IDL.Variant({
    Nat: IDL.Nat,
    Int: IDL.Int,
    Text: IDL.Text,
    Blob: IDL.Vec(IDL.Nat8),
  });

  const StandardRecord = IDL.Record({
    url: IDL.Text,
    name: IDL.Text,
  });

  const ArchiveInfo = IDL.Record({
    canister_id: IDL.Principal,
    block_range_start: BlockIndex,
    block_range_end: BlockIndex,
  });

  const GetBlocksArgs = IDL.Record({
    start: BlockIndex,
    length: IDL.Nat,
  });

  ICRC3Value.fill(
    IDL.Variant({
      Blob: IDL.Vec(IDL.Nat8),
      Text: IDL.Text,
      Nat: IDL.Nat,
      Int: IDL.Int,
      Array: IDL.Vec(ICRC3Value),
      Map: IDL.Vec(IDL.Tuple(IDL.Text, ICRC3Value)),
    }),
  );

  GetBlocksResult.fill(
    IDL.Record({
      log_length: IDL.Nat,
      blocks: IDL.Vec(IDL.Record({ id: IDL.Nat, block: ICRC3Value })),
      archived_blocks: IDL.Vec(
        IDL.Record({
          args: IDL.Vec(GetBlocksArgs),
          callback: IDL.Func([IDL.Vec(GetBlocksArgs)], [GetBlocksResult], [
            "query",
          ]),
        }),
      ),
    }),
  );

  const ICRC3DataCertificate = IDL.Record({
    certificate: IDL.Vec(IDL.Nat8),
    hash_tree: IDL.Vec(IDL.Nat8),
  });

  const GetIndexPrincipalError = IDL.Variant({
    IndexPrincipalNotSet: IDL.Null,
    GenericError: IDL.Record({
      error_code: IDL.Nat,
      description: IDL.Text,
    }),
  });
  const GetIndexPrincipalResult = IDL.Variant({
    Ok: IDL.Principal,
    Err: GetIndexPrincipalError,
  });

  return IDL.Service({
    archives: IDL.Func([], [IDL.Vec(ArchiveInfo)], ["query"]),
    icrc1_name: IDL.Func([], [IDL.Text], ["query"]),
    icrc1_symbol: IDL.Func([], [IDL.Text], ["query"]),
    icrc1_decimals: IDL.Func([], [IDL.Nat8], ["query"]),
    icrc1_metadata: IDL.Func(
      [],
      [IDL.Vec(IDL.Tuple(IDL.Text, MetadataValue))],
      ["query"],
    ),
    icrc1_total_supply: IDL.Func([], [Tokens], ["query"]),
    icrc1_fee: IDL.Func([], [Tokens], ["query"]),
    icrc1_minting_account: IDL.Func([], [IDL.Opt(Account)], ["query"]),
    icrc1_balance_of: IDL.Func([Account], [Tokens], ["query"]),
    icrc1_transfer: IDL.Func([TransferArg], [TransferResult], []),
    icrc1_supported_standards: IDL.Func([], [IDL.Vec(StandardRecord)], [
      "query",
    ]),
    icrc2_approve: IDL.Func([ApproveArgs], [ApproveResult], []),
    icrc2_allowance: IDL.Func([AllowanceArgs], [Allowance], ["query"]),
    icrc2_transfer_from: IDL.Func([TransferFromArgs], [TransferFromResult], []),
    icrc3_get_tip_certificate: IDL.Func(
      [],
      [IDL.Opt(ICRC3DataCertificate)],
      ["query"],
    ),
    icrc3_get_blocks: IDL.Func(
      [IDL.Vec(GetBlocksArgs)],
      [GetBlocksResult],
      ["query"],
    ),
    icrc3_supported_block_types: IDL.Func(
      [],
      [IDL.Vec(IDL.Record({ block_type: IDL.Text, url: IDL.Text }))],
      ["query"],
    ),
    icrc10_supported_standards: IDL.Func([], [IDL.Vec(StandardRecord)], [
      "query",
    ]),
    icrc106_get_index_principal: IDL.Func([], [GetIndexPrincipalResult], [
      "query",
    ]),
    is_ledger_ready: IDL.Func([], [IDL.Bool], ["query"]),
  });
};
