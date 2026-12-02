import { Principal } from "@icp-sdk/core/principal";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  type Account,
  type BtcUsdRate,
  type EthUsdRate,
  type GetTransactions,
  PayToken,
  PriceSource,
} from "../backend";
import type { IcrcAccount } from "../declarations/v24";
import { PAY_TOKENS } from "../lib/token";
import { type TokenDescriptor, withMetadata } from "../lib/tokenRegistry";
import { type CoreAssetKey, resolveIndexId, resolveLedgerId } from "../lib/v24";
import { useV24, useV24Tokens, useV24Valuation } from "./useV24";

export type { TokenDescriptor };

function payTokenToCoreAsset(token: PayToken): CoreAssetKey {
  switch (token) {
    case PayToken.icp:
      return "ICP";
    case PayToken.ckbtc:
      return "ckBTC";
    case PayToken.ckusdc:
      return "ckUSDC";
    case PayToken.ckusdt:
      return "ckUSDT";
    case PayToken.cketh:
      return "ckETH";
  }
}

function toIcrcAccount(account: Account): IcrcAccount {
  return {
    owner: account.owner,
    subaccount: account.subaccount ? [account.subaccount] : [],
  };
}

/** Wallet tokens from the v2.4 runtime registry, described by each ledger. */
export function useListTokens() {
  return useV24Tokens();
}

/** Read a single registry token's metadata from its ledger. */
export function useTokenMetadata(canisterId: Principal | undefined) {
  const { data: tokens } = useV24Tokens();
  const { config, getLedgerActor } = useV24();

  return useQuery<TokenDescriptor | null>({
    queryKey: ["tokenMetadata", canisterId?.toText(), config?.canisters],
    queryFn: async () => {
      if (!canisterId) return null;
      const existing = tokens?.find(
        (t) => t.canisterId.toText() === canisterId.toText(),
      );
      if (existing) return existing;
      const ledger = await getLedgerActor(canisterId.toText(), false);
      const rawMeta = await ledger.icrc1_metadata();
      const base: TokenDescriptor = {
        canisterId,
        name: canisterId.toText(),
        symbol: "TOKEN",
        decimals: 8,
        fee: 0n,
      };
      return withMetadata(base, rawMeta as Parameters<typeof withMetadata>[1]);
    },
    enabled: !!config && !!canisterId,
    staleTime: 10 * 60_000,
  });
}

/** Read a token balance for an account directly from its ledger via v2.4 runtime config. */
export function useWalletBalance(
  canisterId: Principal | undefined,
  account: Account | undefined,
) {
  const { config, getLedgerActor } = useV24();

  return useQuery<bigint>({
    queryKey: [
      "walletBalance",
      canisterId?.toText(),
      account?.owner.toText(),
      account?.subaccount ? Array.from(account.subaccount) : null,
    ],
    queryFn: async () => {
      if (!canisterId || !account) {
        throw new Error("Account or ledger not initialized");
      }
      const ledger = await getLedgerActor(canisterId.toText(), false);
      return ledger.icrc1_balance_of(toIcrcAccount(account));
    },
    enabled: !!config && !!canisterId && !!account,
    staleTime: 15_000,
  });
}

/**
 * Balances of several tokens for one account, sharing the query keys of
 * useWalletBalance so each ledger is read once.
 */
export function useWalletBalances(
  canisterIds: Array<Principal>,
  account: Account | undefined,
) {
  const { config, getLedgerActor } = useV24();

  return useQueries({
    queries: canisterIds.map((canisterId) => ({
      queryKey: [
        "walletBalance",
        canisterId.toText(),
        account?.owner.toText(),
        account?.subaccount ? Array.from(account.subaccount) : null,
      ],
      queryFn: async (): Promise<bigint> => {
        if (!account) throw new Error("Account not initialized");
        const ledger = await getLedgerActor(canisterId.toText(), false);
        return ledger.icrc1_balance_of(toIcrcAccount(account));
      },
      enabled: !!config && !!account,
      staleTime: 15_000,
    })),
  });
}

/** Rates are valid until fetchedAt + grace window; kept compatible with legacy checks. */
const BTC_RATE_GRACE_MS = 5 * 60_000;

/**
 * usdE8 of a stored BTC/USD or ETH/USD rate, or null when the rate is absent, not
 * positive or past validUntil + 5 minutes at `nowMs`.
 */
export function usableBtcUsdE8(
  rate: BtcUsdRate | EthUsdRate | null | undefined,
  nowMs: number,
): bigint | null {
  if (!rate || rate.usdE8 <= 0n) return null;
  const validUntilMs = Number(rate.validUntil / 1_000_000n);
  if (validUntilMs <= 0 || validUntilMs + BTC_RATE_GRACE_MS < nowMs) {
    return null;
  }
  return rate.usdE8;
}

/** Stored BTC/USD rate sourced from dex-core / xrc-mock v2.4 valuation. */
export function useBtcUsdRate() {
  const valuation = useV24Valuation();
  const usdE8 = valuation.data?.ratesByAsset.ckBTC ?? null;
  const xrcEntry = valuation.data?.xrcPrices.find(
    (entry) => entry.assetKey === "ckBTC",
  );
  const data: BtcUsdRate | null =
    usdE8 && usdE8 > 0n
      ? {
          usdE8,
          source: PriceSource.none,
          fetchedAt: xrcEntry?.fetchedAtNs ?? 0n,
          validUntil: BigInt(Date.now() + 10 * 60_000) * 1_000_000n,
        }
      : null;

  return {
    data,
    isLoading: valuation.isLoading,
    isError: valuation.isError,
    isFetching: valuation.isFetching,
    refetch: valuation.refetch,
  };
}

/** Stored ETH/USD rate sourced from dex-core / xrc-mock v2.4 valuation. */
export function useEthUsdRate() {
  const valuation = useV24Valuation();
  const usdE8 = valuation.data?.ratesByAsset.ckETH ?? null;
  const xrcEntry = valuation.data?.xrcPrices.find(
    (entry) => entry.assetKey === "ckETH",
  );
  const data: EthUsdRate | null =
    usdE8 && usdE8 > 0n
      ? {
          usdE8,
          source: PriceSource.none,
          fetchedAt: xrcEntry?.fetchedAtNs ?? 0n,
          validUntil: BigInt(Date.now() + 10 * 60_000) * 1_000_000n,
        }
      : null;

  return {
    data,
    isLoading: valuation.isLoading,
    isError: valuation.isError,
    isFetching: valuation.isFetching,
    refetch: valuation.refetch,
  };
}

/** Entries per wallet history page. */
export const WALLET_HISTORY_PAGE_SIZE = 25;

/**
 * One page of TTI ledger transactions involving `account`, newest first,
 * from the standalone v2.4 `tti-index` canister.
 */
export function useTttiAccountTransactions(
  account: Account | undefined,
  start: bigint | undefined,
) {
  const { config, getIndexActor } = useV24();
  const ttiIndexId = config ? resolveIndexId(config, "TTI") : undefined;

  return useQuery<GetTransactions>({
    queryKey: [
      "tttiAccountTransactions",
      ttiIndexId,
      account?.owner.toText(),
      account?.subaccount ? Array.from(account.subaccount) : null,
      start?.toString() ?? "latest",
    ],
    queryFn: async () => {
      if (!ttiIndexId || !account) {
        throw new Error("TTI index canister not configured");
      }
      const index = await getIndexActor(ttiIndexId);
      const res = await index.get_account_transactions({
        account: toIcrcAccount(account),
        start: start !== undefined ? [start] : [],
        max_results: BigInt(WALLET_HISTORY_PAGE_SIZE),
      });
      if ("Err" in res) throw new Error(res.Err.message);

      const convertAcc = (a: IcrcAccount): Account => ({
        owner: a.owner,
        subaccount: a.subaccount[0],
      });

      return {
        balance: res.Ok.balance,
        oldest_tx_id: res.Ok.oldest_tx_id[0],
        transactions: res.Ok.transactions.map(({ id, transaction: tx }) => {
          const transfer = tx.transfer[0];
          const approve = tx.approve[0];
          const mint = tx.mint[0];
          const burn = tx.burn[0];
          return {
            id,
            transaction: {
              kind: tx.kind,
              timestamp: tx.timestamp,
              transfer: transfer
                ? {
                    from: convertAcc(transfer.from),
                    to: convertAcc(transfer.to),
                    amount: transfer.amount,
                    fee: transfer.fee[0],
                    memo: transfer.memo[0],
                    created_at_time: transfer.created_at_time[0],
                    spender: transfer.spender[0]
                      ? convertAcc(transfer.spender[0])
                      : undefined,
                  }
                : undefined,
              approve: approve
                ? {
                    from: convertAcc(approve.from),
                    spender: convertAcc(approve.spender),
                    amount: approve.amount,
                    fee: approve.fee[0],
                    memo: approve.memo[0],
                    created_at_time: approve.created_at_time[0],
                    expected_allowance: approve.expected_allowance[0],
                    expires_at: approve.expires_at[0],
                  }
                : undefined,
              mint: mint
                ? {
                    to: convertAcc(mint.to),
                    amount: mint.amount,
                    memo: mint.memo[0],
                    created_at_time: mint.created_at_time[0],
                  }
                : undefined,
              burn: burn
                ? {
                    from: convertAcc(burn.from),
                    amount: burn.amount,
                    memo: burn.memo[0],
                    created_at_time: burn.created_at_time[0],
                    spender: burn.spender[0]
                      ? convertAcc(burn.spender[0])
                      : undefined,
                  }
                : undefined,
            },
          };
        }),
      };
    },
    enabled: !!ttiIndexId && !!account,
    staleTime: 10_000,
  });
}

/** Balance of a pay token (ICP, ckBTC, ckETH, ckUSDC, ckUSDT) read from its active ledger. */
export function usePayTokenBalance(
  token: PayToken,
  account: Account | undefined,
) {
  const { config } = useV24();
  const ledgerId = useMemo(() => {
    if (config) {
      return resolveLedgerId(config, payTokenToCoreAsset(token));
    }
    return PAY_TOKENS[token].ledgerCanisterId;
  }, [config, token]);
  const canisterId = useMemo(
    () => (ledgerId ? Principal.fromText(ledgerId) : undefined),
    [ledgerId],
  );
  return useWalletBalance(canisterId, account);
}
