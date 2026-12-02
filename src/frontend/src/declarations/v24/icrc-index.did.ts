import type { ActorSubclass } from "@icp-sdk/core/agent";
import type { IDL } from "@icp-sdk/core/candid";
import type { Principal } from "@icp-sdk/core/principal";
import type { IcrcAccount, Opt } from "./icrc-ledger.did";

export interface IndexApprove {
  fee: Opt<bigint>;
  from: IcrcAccount;
  memo: Opt<Uint8Array>;
  created_at_time: Opt<bigint>;
  amount: bigint;
  expected_allowance: Opt<bigint>;
  expires_at: Opt<bigint>;
  spender: IcrcAccount;
}

export interface IndexBurn {
  from: IcrcAccount;
  memo: Opt<Uint8Array>;
  created_at_time: Opt<bigint>;
  amount: bigint;
  spender: Opt<IcrcAccount>;
  fee: Opt<bigint>;
}

export interface IndexMint {
  to: IcrcAccount;
  memo: Opt<Uint8Array>;
  created_at_time: Opt<bigint>;
  amount: bigint;
  fee: Opt<bigint>;
}

export interface IndexTransfer {
  to: IcrcAccount;
  fee: Opt<bigint>;
  from: IcrcAccount;
  memo: Opt<Uint8Array>;
  created_at_time: Opt<bigint>;
  amount: bigint;
  spender: Opt<IcrcAccount>;
}

export interface IndexFeeCollector {
  caller: Opt<Principal>;
  fee_collector: Opt<IcrcAccount>;
  ts: Opt<bigint>;
  mthd: Opt<string>;
}

export interface IndexTransaction {
  burn: Opt<IndexBurn>;
  kind: string;
  mint: Opt<IndexMint>;
  approve: Opt<IndexApprove>;
  fee_collector: Opt<IndexFeeCollector>;
  timestamp: bigint;
  transfer: Opt<IndexTransfer>;
}

export interface IndexTransactionWithId {
  id: bigint;
  transaction: IndexTransaction;
}

export interface GetAccountTransactionsArgs {
  account: IcrcAccount;
  start: Opt<bigint>;
  max_results: bigint;
}

export interface GetIndexTransactions {
  balance: bigint;
  transactions: Array<IndexTransactionWithId>;
  oldest_tx_id: Opt<bigint>;
}

export type GetTransactionsResult =
  | { Ok: GetIndexTransactions }
  | { Err: { message: string } };

export interface IndexStatus {
  num_blocks_synced: bigint;
}

export interface IcrcIndexService {
  get_account_transactions: (
    args: GetAccountTransactionsArgs,
  ) => Promise<GetTransactionsResult>;
  icrc1_balance_of: (account: IcrcAccount) => Promise<bigint>;
  ledger_id: () => Promise<Principal>;
  list_subaccounts: (args: {
    owner: Principal;
    start: Opt<Uint8Array>;
  }) => Promise<Array<Uint8Array>>;
  status: () => Promise<IndexStatus>;
}

export type IcrcIndexActor = ActorSubclass<IcrcIndexService>;

export const icrcIndexIdlFactory: IDL.InterfaceFactory = ({ IDL }) => {
  const Tokens = IDL.Nat;
  const BlockIndex = IDL.Nat;
  const SubAccount = IDL.Vec(IDL.Nat8);
  const Account = IDL.Record({
    owner: IDL.Principal,
    subaccount: IDL.Opt(SubAccount),
  });

  const Approve = IDL.Record({
    fee: IDL.Opt(Tokens),
    from: Account,
    memo: IDL.Opt(IDL.Vec(IDL.Nat8)),
    created_at_time: IDL.Opt(IDL.Nat64),
    amount: Tokens,
    expected_allowance: IDL.Opt(Tokens),
    expires_at: IDL.Opt(IDL.Nat64),
    spender: Account,
  });

  const Burn = IDL.Record({
    from: Account,
    memo: IDL.Opt(IDL.Vec(IDL.Nat8)),
    created_at_time: IDL.Opt(IDL.Nat64),
    amount: Tokens,
    spender: IDL.Opt(Account),
    fee: IDL.Opt(IDL.Nat),
  });

  const Mint = IDL.Record({
    to: Account,
    memo: IDL.Opt(IDL.Vec(IDL.Nat8)),
    created_at_time: IDL.Opt(IDL.Nat64),
    amount: Tokens,
    fee: IDL.Opt(IDL.Nat),
  });

  const Transfer = IDL.Record({
    to: Account,
    fee: IDL.Opt(Tokens),
    from: Account,
    memo: IDL.Opt(IDL.Vec(IDL.Nat8)),
    created_at_time: IDL.Opt(IDL.Nat64),
    amount: Tokens,
    spender: IDL.Opt(Account),
  });

  const FeeCollector = IDL.Record({
    caller: IDL.Opt(IDL.Principal),
    fee_collector: IDL.Opt(Account),
    ts: IDL.Opt(IDL.Nat64),
    mthd: IDL.Opt(IDL.Text),
  });

  const Transaction = IDL.Record({
    burn: IDL.Opt(Burn),
    kind: IDL.Text,
    mint: IDL.Opt(Mint),
    approve: IDL.Opt(Approve),
    fee_collector: IDL.Opt(FeeCollector),
    timestamp: IDL.Nat64,
    transfer: IDL.Opt(Transfer),
  });

  const TransactionWithId = IDL.Record({
    id: BlockIndex,
    transaction: Transaction,
  });

  const GetAccountTransactionsArgs = IDL.Record({
    account: Account,
    start: IDL.Opt(BlockIndex),
    max_results: IDL.Nat,
  });

  const GetTransactions = IDL.Record({
    balance: Tokens,
    transactions: IDL.Vec(TransactionWithId),
    oldest_tx_id: IDL.Opt(BlockIndex),
  });

  const GetTransactionsErr = IDL.Record({ message: IDL.Text });
  const GetTransactionsResult = IDL.Variant({
    Ok: GetTransactions,
    Err: GetTransactionsErr,
  });

  const ListSubaccountsArgs = IDL.Record({
    owner: IDL.Principal,
    start: IDL.Opt(SubAccount),
  });

  const Status = IDL.Record({
    num_blocks_synced: BlockIndex,
  });

  return IDL.Service({
    get_account_transactions: IDL.Func(
      [GetAccountTransactionsArgs],
      [GetTransactionsResult],
      ["query"],
    ),
    icrc1_balance_of: IDL.Func([Account], [Tokens], ["query"]),
    ledger_id: IDL.Func([], [IDL.Principal], ["query"]),
    list_subaccounts: IDL.Func(
      [ListSubaccountsArgs],
      [IDL.Vec(SubAccount)],
      ["query"],
    ),
    status: IDL.Func([], [Status], ["query"]),
  });
};
