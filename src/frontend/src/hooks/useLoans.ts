import type { Principal } from "@icp-sdk/core/principal";
import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";
import type {
  BorrowQuote,
  BorrowResult,
  LendResult,
  LoanMarketView,
  MyLoanView,
  PositionLendingView,
  RepayResult,
  StopLendingResult,
} from "../backend";
import { buildApproveArgs } from "../lib/icpLedger";
import { LoanFailure, withMargin } from "../lib/loans";
import { TTTI_SYMBOL, payTokenSymbol } from "../lib/token";
import { useAccountSigner } from "./useAccountSigner";
import { useActor } from "./useActor";
import { useInternetIdentity } from "./useInternetIdentity";
import { useGetCanisterPrincipal } from "./useQueries";
import { useListTokens } from "./useWallet";

/** Refresh everything a loan operation can change. */
function invalidateLoans(queryClient: QueryClient) {
  for (const key of [
    "loanMarket",
    "myLoan",
    "borrowQuote",
    "reserveView",
    "reserveCoverage",
    "guaranteeQuote",
    "icrc1BalanceOf",
    "walletBalance",
    "icrc2Allowance",
    "myWalletPayouts",
    "dexPositionsOf",
    "dexPools",
    "dexBalances",
  ]) {
    void queryClient.invalidateQueries({ queryKey: [key] });
  }
}

function useCallerText(): string | undefined {
  const { identity } = useInternetIdentity();
  const principal = identity?.getPrincipal();
  return principal && !principal.isAnonymous() ? principal.toText() : undefined;
}

/** Public: the loan market, refreshed every minute. */
export function useLoanMarket() {
  const { actor, isFetching } = useActor();
  return useQuery<LoanMarketView, Error>({
    queryKey: ["loanMarket"],
    queryFn: async () => {
      if (!actor) throw new Error("Actor not available");
      return actor.getLoanMarket();
    },
    enabled: !!actor && !isFetching,
    refetchInterval: 60_000,
  });
}

/** The caller's loan, engaged positions and activity, refreshed every 30 seconds. */
export function useMyLoan() {
  const { actor, isFetching } = useActor();
  const caller = useCallerText();
  return useQuery<MyLoanView, Error>({
    queryKey: ["myLoan", caller],
    queryFn: async () => {
      if (!actor) throw new Error("Actor not available");
      return actor.getMyLoan();
    },
    enabled: !!actor && !isFetching && !!caller,
    refetchInterval: 30_000,
  });
}

/** Lending state of one of the caller's positions (undefined when not engaged). */
export function usePositionLending(
  positionId: bigint,
): PositionLendingView | undefined {
  const mine = useMyLoan();
  return mine.data?.positions.find((p) => p.positionId === positionId);
}

/** Preview of a borrowing; rejects with a LoanFailure when it would be refused. */
export function useBorrowQuote(amountUsdE8: bigint) {
  const { actor, isFetching } = useActor();
  const caller = useCallerText();
  return useQuery<BorrowQuote, Error>({
    queryKey: ["borrowQuote", caller, amountUsdE8.toString()],
    queryFn: async () => {
      if (!actor) throw new Error("Actor not available");
      const result = await actor.quoteBorrow(amountUsdE8);
      if (result.__kind__ === "err") throw new LoanFailure(result.err);
      return result.ok;
    },
    enabled: !!actor && !isFetching && !!caller && amountUsdE8 > 0n,
    refetchInterval: 60_000,
    retry: (count, error) => !(error instanceof LoanFailure) && count < 2,
  });
}

export type LoanPhase = "idle" | "approving" | "sending";

/**
 * Wallet flows of the loan screen, each in one gesture: the ICRC-2 approvals
 * it needs are signed first (silent with Internet Identity), then the
 * contract is called. Failures are kept in `error`; the last result in `result`.
 */
export function useLoanActions(owner: Principal | undefined) {
  const { actor } = useActor();
  const queryClient = useQueryClient();
  const signer = useAccountSigner(owner);
  const spender = useGetCanisterPrincipal();
  const tokens = useListTokens();
  const [phase, setPhase] = useState<LoanPhase>("idle");
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<
    | { kind: "borrow"; value: BorrowResult }
    | { kind: "repay"; value: RepayResult }
    | null
  >(null);

  const ready = !!actor && !!spender.data && !!tokens.data;

  async function approve(symbol: string, amount: bigint) {
    const token = tokens.data?.find((d) => d.symbol === symbol);
    if (!token || !spender.data) throw new Error(`${symbol} not available`);
    const outcome = await signer.approve(
      token,
      buildApproveArgs(spender.data, amount, token.fee),
    );
    if (!outcome.ok) throw new Error(outcome.message);
  }

  async function run<T>(work: () => Promise<T>): Promise<T | undefined> {
    setError(null);
    setResult(null);
    const release = signer.begin();
    try {
      return await work();
    } catch (failure) {
      setError(failure);
      return undefined;
    } finally {
      release();
      setPhase("idle");
      invalidateLoans(queryClient);
    }
  }

  /** Takes the quoted collateral from the wallet and borrows, in one gesture. */
  const borrow = (quote: BorrowQuote, amountUsdE8: bigint) =>
    run(async () => {
      if (!actor) throw new Error("Actor not available");
      if (quote.collateralToAdd > 0n) {
        setPhase("approving");
        await approve(TTTI_SYMBOL, quote.collateralToAdd);
      }
      setPhase("sending");
      const r = await actor.borrow({
        addCollateral: quote.collateralToAdd,
        amountUsdE8,
        // The previewed net value minus 0.5 %.
        minNetPayoutUsdE8: (quote.netPayoutUsdE8 * 995n) / 1000n,
      });
      if (r.__kind__ === "err") throw new LoanFailure(r.err);
      setResult({ kind: "borrow", value: r.ok });
      return r.ok;
    });

  /** Repays `fractionE6` of the debt from the wallet, in one gesture. */
  const repay = (fractionE6: bigint) =>
    run(async () => {
      if (!actor) throw new Error("Actor not available");
      const quote = await actor.quoteRepay(fractionE6);
      if (quote.__kind__ === "err") throw new LoanFailure(quote.err);
      setPhase("approving");
      for (const line of quote.ok.lines) {
        await approve(payTokenSymbol(line.token), withMargin(line.amount));
      }
      setPhase("sending");
      const r = await actor.repayLoan(fractionE6);
      if (r.__kind__ === "err") throw new LoanFailure(r.err);
      setResult({ kind: "repay", value: r.ok });
      return r.ok;
    });

  return { ready, phase, error, result, borrow, repay };
}

/**
 * Lends a pool position, or keeps it lending while its exit waits: one call,
 * no approval. Rejects with a LoanFailure when refused.
 */
export function useEngageLending() {
  const { actor } = useActor();
  const queryClient = useQueryClient();
  return useMutation<PositionLendingView, Error, bigint>({
    mutationFn: async (positionId) => {
      if (!actor) throw new Error("Actor not available");
      const r = await actor.engageLendingPosition(positionId);
      if (r.__kind__ === "err") throw new LoanFailure(r.err);
      return r.ok;
    },
    onSettled: () => invalidateLoans(queryClient),
  });
}

/**
 * Stops lending a position whose gel is over (it stays in its pool): done now,
 * or queued until other lent liquidity replaces it. Rejects with a LoanFailure.
 */
export function useStopLending() {
  const { actor } = useActor();
  const queryClient = useQueryClient();
  return useMutation<StopLendingResult, Error, bigint>({
    mutationFn: async (positionId) => {
      if (!actor) throw new Error("Actor not available");
      const r = await actor.stopLending(positionId);
      if (r.__kind__ === "err") throw new LoanFailure(r.err);
      return r.ok;
    },
    onSettled: () => invalidateLoans(queryClient),
  });
}

/** Lends a share (1 000 000 = all) of the free TTTI-T in the caller's pools. */
export function useLendLiquidity() {
  const { actor } = useActor();
  const queryClient = useQueryClient();
  return useMutation<
    LendResult,
    Error,
    { poolId: bigint | null; fractionE6: bigint }
  >({
    mutationFn: async ({ poolId, fractionE6 }) => {
      if (!actor) throw new Error("Actor not available");
      const r = await actor.lendLiquidity(poolId, fractionE6);
      if (r.__kind__ === "err") throw new LoanFailure(r.err);
      return r.ok;
    },
    onSettled: () => invalidateLoans(queryClient),
  });
}
