import { Principal } from "@icp-sdk/core/principal";
import {
  type QueryClient,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type {
  AuctionStatusView,
  SeizedIsAuction,
  SeizureVaultStatsView,
} from "../declarations/v24";
import {
  type BidDepositAsset,
  NON_TTI_CORE_KEYS,
  V24_ASSETS,
  assetKindFromKey,
  resolveLedgerId,
  unwrapDexResult,
} from "../lib/v24";
import { ensureSpenderAllowance, useV24 } from "./useV24";

const AUCTION_LIST_LIMIT = 12n;

const AUCTION_KEYS = {
  list: "v24Auctions",
  seizedIs: "v24SeizedIsAuctions",
  seizureStats: "v24SeizureStats",
  claimable: "v24Claimable",
} as const;

/** Older reserve-core deployments do not expose the auction discovery query. */
function isMissingAuctionListMethod(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /no (query|update) method|method not found|has no .*method/i.test(
    message,
  );
}

function invalidateAuctionState(queryClient: QueryClient) {
  for (const key of [
    AUCTION_KEYS.list,
    AUCTION_KEYS.seizedIs,
    AUCTION_KEYS.seizureStats,
    AUCTION_KEYS.claimable,
    "v24ReserveConfig",
    "v24Valuation",
    "v24PoolsData",
    "v24Health",
    "v24LoansSnapshot",
    "walletBalance",
  ]) {
    void queryClient.invalidateQueries({ queryKey: [key] });
  }
}

/**
 * Recent returned-TTI auctions, newest first, with the active lot pinned
 * first by the canister. Bids stay caller-sealed while a lot is open.
 */
export function useV24Auctions(enabled = true) {
  const { reserveCore, config, principal } = useV24();

  return useQuery<AuctionStatusView[]>({
    // The caller is part of the key: sealed bids are caller-scoped, so a
    // different identity must never reuse the previous caller's cached list.
    queryKey: [
      AUCTION_KEYS.list,
      config?.canisters["reserve-core"],
      principal?.toText() ?? "anon",
    ],
    queryFn: async () => {
      if (!reserveCore) return [];
      try {
        return await reserveCore.list_returned_tti_auctions(AUCTION_LIST_LIMIT);
      } catch (err) {
        if (isMissingAuctionListMethod(err)) return [];
        throw err;
      }
    },
    enabled: !!reserveCore && enabled,
    staleTime: 10_000,
    refetchInterval: 15_000,
  });
}

export interface V24ClaimableEntry {
  assetKey: BidDepositAsset;
  amount: bigint;
  isLoading: boolean;
  isError: boolean;
}

/** Refundable balances per Core asset, including auction refunds. */
export function useV24Claimables(
  owner: Principal | null | undefined,
): V24ClaimableEntry[] {
  const { reserveCore, config } = useV24();
  const results = useQueries({
    queries: NON_TTI_CORE_KEYS.map((assetKey) => ({
      queryKey: [
        AUCTION_KEYS.claimable,
        config?.canisters["reserve-core"],
        owner?.toText() ?? "anon",
        assetKey,
      ],
      queryFn: async (): Promise<bigint> => {
        if (!reserveCore || !owner) return 0n;
        return reserveCore.get_claimable(owner, assetKindFromKey(assetKey));
      },
      enabled: !!reserveCore && !!owner,
      staleTime: 10_000,
      refetchInterval: 20_000,
    })),
  });

  return NON_TTI_CORE_KEYS.map((assetKey, index) => {
    const result = results[index];
    return {
      assetKey,
      amount: result?.data ?? 0n,
      isLoading: result?.isLoading ?? false,
      isError: result?.isError ?? false,
    };
  });
}

/** Permissionless opening of the next returned-TTI lot. */
export function useOpenReturnedTtiAuctionMutation() {
  const { reserveCore } = useV24();
  const queryClient = useQueryClient();

  return useMutation<bigint, Error, void>({
    mutationFn: async () => {
      if (!reserveCore) throw new Error("reserve-core actor unavailable.");
      return unwrapDexResult(await reserveCore.open_returned_tti_auction());
    },
    onSuccess: () => invalidateAuctionState(queryClient),
  });
}

export interface PlaceSealedBidInput {
  auctionId: bigint;
  qtyTtiE8s: bigint;
  priceUsdE8s: bigint;
  depositAsset: BidDepositAsset;
  depositAmount: bigint;
  fee: bigint;
}

/**
 * Approves the Reserve canister for the deposit and places a sealed bid.
 * The approval includes one ledger fee; the deposit itself is pulled by
 * `place_sealed_bid`.
 */
export function usePlaceSealedBidMutation() {
  const { reserveCore, config, principal, getLedgerActor } = useV24();
  const queryClient = useQueryClient();

  return useMutation<bigint, Error, PlaceSealedBidInput>({
    mutationFn: async (input) => {
      if (!reserveCore || !config || !principal) {
        throw new Error("Sign in with Internet Identity first.");
      }
      const reserveCanisterId = config.canisters["reserve-core"];
      if (!reserveCanisterId) {
        throw new Error("reserve-core canister ID is not configured.");
      }
      const ledgerId = resolveLedgerId(config, input.depositAsset);
      if (!ledgerId) {
        throw new Error(
          `${V24_ASSETS[input.depositAsset].symbol} ledger is not configured.`,
        );
      }
      const meta = V24_ASSETS[input.depositAsset];
      await ensureSpenderAllowance({
        getLedgerActor,
        owner: principal,
        ledgerId,
        spender: Principal.fromText(reserveCanisterId),
        neededAmount: input.depositAmount,
        fee: input.fee,
        symbol: meta.symbol,
        decimals: meta.decimals,
      });

      return unwrapDexResult(
        await reserveCore.place_sealed_bid(
          input.auctionId,
          input.qtyTtiE8s,
          input.priceUsdE8s,
          assetKindFromKey(input.depositAsset),
          input.depositAmount,
        ),
      );
    },
    onSuccess: () => invalidateAuctionState(queryClient),
  });
}

/** Permissionless settlement once the lot countdown has elapsed. */
export function useSettleAuctionMutation() {
  const { reserveCore } = useV24();
  const queryClient = useQueryClient();

  return useMutation<bigint, Error, bigint>({
    mutationFn: async (auctionId) => {
      if (!reserveCore) throw new Error("reserve-core actor unavailable.");
      return unwrapDexResult(await reserveCore.settle_auction(auctionId));
    },
    onSuccess: () => invalidateAuctionState(queryClient),
  });
}

/** Claims auction refunds (and any other Reserve claimable balance). */
export function useClaimAuctionRefundMutation() {
  const { reserveCore, principal } = useV24();
  const queryClient = useQueryClient();

  return useMutation<bigint, Error, BidDepositAsset>({
    mutationFn: async (assetKey) => {
      if (!reserveCore || !principal) {
        throw new Error("Sign in with Internet Identity first.");
      }
      return unwrapDexResult(
        await reserveCore.retry_claim(assetKindFromKey(assetKey)),
      );
    },
    onSuccess: () => invalidateAuctionState(queryClient),
  });
}

/** Seized-IS auctions (Phase 3): ReserveFreeIS lots, floors and highest bids. */
export function useV24SeizedIsAuctions(enabled = true) {
  const { reserveCore, config } = useV24();

  return useQuery<SeizedIsAuction[]>({
    queryKey: [AUCTION_KEYS.seizedIs, config?.canisters["reserve-core"]],
    queryFn: async () => {
      if (!reserveCore) return [];
      return reserveCore.list_seized_is_auctions();
    },
    enabled: !!reserveCore && enabled,
    staleTime: 10_000,
    refetchInterval: 15_000,
  });
}

/** Reserve seizure vault balances, including the ReserveFreeIS available to auction. */
export function useV24SeizureStats(enabled = true) {
  const { reserveCore, config } = useV24();

  return useQuery<SeizureVaultStatsView>({
    queryKey: [AUCTION_KEYS.seizureStats, config?.canisters["reserve-core"]],
    queryFn: async () => {
      if (!reserveCore) {
        throw new Error("reserve-core actor unavailable.");
      }
      return reserveCore.get_seizure_vault_stats();
    },
    enabled: !!reserveCore && enabled,
    staleTime: 10_000,
    refetchInterval: 20_000,
  });
}

export interface BidSeizedIsAuctionInput {
  auctionId: bigint;
  asset: BidDepositAsset;
  amount: bigint;
  fee: bigint;
}

/** Approves a non-TTI Core asset and places the highest bid on a seized-IS lot. */
export function useBidSeizedIsAuctionMutation() {
  const { reserveCore, config, principal, getLedgerActor } = useV24();
  const queryClient = useQueryClient();

  return useMutation<null, Error, BidSeizedIsAuctionInput>({
    mutationFn: async (input) => {
      if (!reserveCore || !config || !principal) {
        throw new Error("Sign in with Internet Identity first.");
      }
      const reserveCanisterId = config.canisters["reserve-core"];
      if (!reserveCanisterId) {
        throw new Error("reserve-core canister ID is not configured.");
      }
      const ledgerId = resolveLedgerId(config, input.asset);
      if (!ledgerId) {
        throw new Error(
          `${V24_ASSETS[input.asset].symbol} ledger is not configured.`,
        );
      }
      const meta = V24_ASSETS[input.asset];
      await ensureSpenderAllowance({
        getLedgerActor,
        owner: principal,
        ledgerId,
        spender: Principal.fromText(reserveCanisterId),
        neededAmount: input.amount,
        fee: input.fee,
        symbol: meta.symbol,
        decimals: meta.decimals,
      });
      return unwrapDexResult(
        await reserveCore.bid_seized_is_auction(
          input.auctionId,
          assetKindFromKey(input.asset),
          input.amount,
        ),
      );
    },
    onSuccess: () => invalidateAuctionState(queryClient),
  });
}

/** Permissionless settlement of a closed seized-IS lot. */
export function useSettleSeizedIsAuctionMutation() {
  const { reserveCore } = useV24();
  const queryClient = useQueryClient();

  return useMutation<null, Error, bigint>({
    mutationFn: async (auctionId) => {
      if (!reserveCore) throw new Error("reserve-core actor unavailable.");
      return unwrapDexResult(
        await reserveCore.settle_seized_is_auction(auctionId),
      );
    },
    onSuccess: () => invalidateAuctionState(queryClient),
  });
}
