import { Principal } from "@icp-sdk/core/principal";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  type Account__3,
  type CreatorTokenView,
  DexToken,
  PayToken,
  type ReceivingWalletView,
  type ReserveFillView,
  type ReserveGapView,
  type ReserveTopUp,
  type ReserveTopUpError,
} from "../backend";
import { RESERVE_TOP_UP_TEXT } from "../i18n/pages/admin";
import { buildApproveArgs } from "../lib/icpLedger";
import { PAY_TOKENS, encodeAccountText } from "../lib/token";
import { useAccountSigner } from "./useAccountSigner";
import { useActor } from "./useActor";
import { ADMIN_TREASURY_KEYS, useReceivingWallets } from "./useAdminTreasury";
import { useConnectedWallet } from "./useConnectedWallet";
import { DEX_RESERVE_KEYS } from "./useDexReserve";
import { RESERVE_COVERAGE_KEY } from "./useGuarantee";
import { useInternetIdentity } from "./useInternetIdentity";
import {
  useCreatorHoldings,
  useGetCanisterPrincipal,
  useIsCallerAdmin,
  usePayCreatorFees,
} from "./useQueries";

/** React Query keys of the admin Reserve section. */
export const RESERVE_ADMIN_KEYS = {
  gap: ["reserveGap"],
  fill: ["reserveFillAmounts"],
  custodyAccounts: ["reserveCustodyAccounts"],
} as const;

export type ReserveTopUpPhase = "idle" | "approving" | "sending";

export type ReserveTopUpFailure =
  | { kind: "approval"; message: string }
  | { kind: "topUp"; error: ReserveTopUpError }
  | { kind: "unexpected"; message: string };

/**
 * Admin: top up the Guarantee reserve. Signs an ICRC-2 approval (amount plus
 * the ledger fee, with expiration) for the contract with the wallet that holds
 * the admin account, then calls topUpGuaranteeReserve with that wallet's
 * backend client. On any failure nothing is credited.
 */
export function useTopUpGuaranteeReserve() {
  const { actor } = useActor();
  const { identity } = useInternetIdentity();
  const connected = useConnectedWallet();
  const iiPrincipal = identity?.getPrincipal();
  const owner =
    iiPrincipal && !iiPrincipal.isAnonymous()
      ? iiPrincipal
      : (connected.principal ?? undefined);
  const signer = useAccountSigner(owner);
  const spender = useGetCanisterPrincipal();
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<ReserveTopUpPhase>("idle");
  const [failure, setFailure] = useState<ReserveTopUpFailure | null>(null);
  const [result, setResult] = useState<ReserveTopUp | null>(null);

  const refresh = () => {
    for (const queryKey of [
      RESERVE_ADMIN_KEYS.gap,
      RESERVE_ADMIN_KEYS.fill,
      RESERVE_ADMIN_KEYS.custodyAccounts,
      RESERVE_COVERAGE_KEY,
      DEX_RESERVE_KEYS.status,
      ADMIN_TREASURY_KEYS.adminHistory,
      ["reserveView"],
      ["dexBalanceBreakdown"],
    ]) {
      void queryClient.invalidateQueries({ queryKey });
    }
  };

  const submit = async (
    token: PayToken,
    amount: bigint,
    ledgerFee?: bigint,
  ): Promise<boolean> => {
    setFailure(null);
    setResult(null);
    if (!spender.data || !owner) {
      setFailure({
        kind: "unexpected",
        message: RESERVE_TOP_UP_TEXT.notReady,
      });
      return false;
    }
    const pay = PAY_TOKENS[token];
    const fee = ledgerFee ?? pay.fee;
    const release = signer.begin();
    try {
      setPhase("approving");
      const outcome = await signer.approve(
        {
          canisterId: Principal.fromText(pay.ledgerCanisterId),
          name: pay.name,
          symbol: pay.symbol,
          decimals: pay.decimals,
          fee,
        },
        buildApproveArgs(spender.data, amount, fee),
      );
      if (!outcome.ok) {
        setFailure({ kind: "approval", message: outcome.message });
        return false;
      }
      setPhase("sending");
      let backend: Pick<NonNullable<typeof actor>, "topUpGuaranteeReserve">;
      if (signer.kind === "ii") {
        if (!actor) throw new Error(RESERVE_TOP_UP_TEXT.notReady);
        backend = actor;
      } else if (
        signer.kind !== null &&
        connected.kind === signer.kind &&
        connected.principal?.toText() === owner.toText()
      ) {
        backend = await connected.getBackend();
      } else {
        throw new Error(RESERVE_TOP_UP_TEXT.noSigner);
      }
      const response = await backend.topUpGuaranteeReserve(token, amount);
      if (response.__kind__ === "err") {
        setFailure({ kind: "topUp", error: response.err });
        return false;
      }
      setResult(response.ok);
      return true;
    } catch (error) {
      setFailure({
        kind: "unexpected",
        message:
          error instanceof Error && error.message
            ? error.message
            : RESERVE_TOP_UP_TEXT.unexpected,
      });
      return false;
    } finally {
      release();
      setPhase("idle");
      refresh();
    }
  };

  const reset = () => {
    setFailure(null);
    setResult(null);
  };

  return {
    phase,
    failure,
    result,
    submit,
    reset,
    signerKind: signer.kind,
    ready: !!spender.data && !!owner,
  };
}

/**
 * Admin: the amount of each reserve token that fills the current shortfall,
 * computed by the contract (rounded up, approveAmount = amount + ledger fee,
 * no amount when the token's rate is missing or expired). Each line also
 * carries the token's average entry rate and the index-based fill
 * (coverageAmount, coverageValueUsdE8, coverageApproveAmount: the amount that
 * brings the coverage index back to 100 %); the view adds bookValueUsdE8,
 * coverageBps, coverageShortfallUsdE8 and coverageShortfall. The frontend does
 * no rate math. Refreshed every minute.
 */
export function useReserveFillAmounts() {
  const { actor, isFetching } = useActor();
  const { data: isAdmin } = useIsCallerAdmin();
  return useQuery<ReserveFillView>({
    queryKey: RESERVE_ADMIN_KEYS.fill,
    queryFn: async () => {
      if (!actor) throw new Error("Actor not available");
      return actor.getReserveFillAmounts();
    },
    enabled: !!actor && !isFetching && isAdmin === true,
    refetchInterval: 60_000,
  });
}

/** One reserve token's deposit address: the contract's custody account. */
export interface ReserveCustodyAccount {
  token: DexToken;
  account: Account__3;
}

/**
 * Admin: the current reserve gap — reserve in USD, required amount, shortfall
 * and the circulation outside the contract, plus the coverage index figures
 * (bookValueUsdE8 at average entry rates, coverageBps, coverageShortfallUsdE8,
 * coverageShortfall). Refreshed every minute.
 */
export function useReserveGap() {
  const { actor, isFetching } = useActor();
  const { data: isAdmin } = useIsCallerAdmin();
  return useQuery<ReserveGapView>({
    queryKey: RESERVE_ADMIN_KEYS.gap,
    queryFn: async () => {
      if (!actor) throw new Error("Actor not available");
      return actor.getReserveGap();
    },
    enabled: !!actor && !isFetching && isAdmin === true,
    refetchInterval: 60_000,
  });
}

/**
 * Admin: the deposit address of the reserve per token — the contract's custody
 * account (owner = the contract, ASCII subaccount DEX-CUSTODY-<sym>-000…).
 * Public on the backend, but only surfaced inside the admin section.
 */
export function useReserveCustodyAccounts() {
  const { actor, isFetching } = useActor();
  const { data: isAdmin } = useIsCallerAdmin();
  return useQuery<Array<ReserveCustodyAccount>>({
    queryKey: RESERVE_ADMIN_KEYS.custodyAccounts,
    queryFn: async () => {
      if (!actor) throw new Error("Actor not available");
      return actor.getDexCustodyAccounts();
    },
    enabled: !!actor && !isFetching && isAdmin === true,
  });
}

// --- Creator Pay out rows (admin Treasury) -----------------------------------

/** Creator payout tokens, in display order: one Pay out row each. */
export const CREATOR_PAYOUT_TOKENS: ReadonlyArray<DexToken> = [
  DexToken.tttiT,
  DexToken.icp,
  DexToken.ckbtc,
  DexToken.ckusdc,
  DexToken.ckusdt,
  DexToken.cketh,
];

/** Receiving wallet used by each creator payout token: TTTI-T uses the ICP wallet. */
export const CREATOR_PAYOUT_WALLET_TOKEN: Record<DexToken, PayToken> = {
  [DexToken.tttiT]: PayToken.icp,
  [DexToken.icp]: PayToken.icp,
  [DexToken.ckbtc]: PayToken.ckbtc,
  [DexToken.ckusdc]: PayToken.ckusdc,
  [DexToken.ckusdt]: PayToken.ckusdt,
  [DexToken.cketh]: PayToken.cketh,
};

/** Why a Pay out button is disabled; null when it can be pressed. */
export type CreatorPayoutBlocker =
  | "loading"
  | "error"
  | "noWallet"
  | "nothingHeld"
  | "paying";

export interface CreatorPayoutRow {
  token: DexToken;
  /** Holdings line from the contract; undefined until the first load succeeds. */
  view: CreatorTokenView | undefined;
  /** Held amount in base units; undefined until loaded. */
  held: bigint | undefined;
  /** Pay token whose receiving wallet gets the payout. */
  walletToken: PayToken;
  /** Receiving wallet as ICRC-1 text; null when none is set or not yet loaded. */
  destination: string | null;
  blocker: CreatorPayoutBlocker | null;
}

function receivingWalletText(
  token: PayToken,
  wallets: ReadonlyArray<ReceivingWalletView> | undefined,
): string | null {
  const view = wallets?.find((w) => w.token === token);
  if (!view?.wallet) return null;
  return view.accountText ?? encodeAccountText(view.wallet);
}

/**
 * Admin: one row per creator payout token (TTTI-T, ICP, ckBTC, ckUSDC, ckUSDT,
 * ckETH), always present so the rows stay visible while the holdings or the
 * receiving wallets load and after a load error. Each row gives the held
 * amount, the checked receiving wallet and the reason its Pay out button is
 * disabled. `retry` refetches both sources; `pay` is the payout mutation.
 */
export function useCreatorPayoutRows() {
  const holdings = useCreatorHoldings();
  const wallets = useReceivingWallets();
  const pay = usePayCreatorFees();
  const { actor, isFetching: actorFetching } = useActor();

  // Loading also covers the moment the actor is not ready yet or a query has
  // not run once (disabled queries report isLoading false).
  const sourcesLoading =
    !actor ||
    actorFetching ||
    (!holdings.data && (holdings.isLoading || !holdings.isFetched)) ||
    (!wallets.data && (wallets.isLoading || !wallets.isFetched));
  const sourcesError =
    (holdings.isError && !holdings.data) || (wallets.isError && !wallets.data);

  const rows: Array<CreatorPayoutRow> = CREATOR_PAYOUT_TOKENS.map((token) => {
    const view = holdings.data?.tokens.find((t) => t.token === token);
    const walletToken = CREATOR_PAYOUT_WALLET_TOKEN[token];
    const destination = receivingWalletText(walletToken, wallets.data);
    let blocker: CreatorPayoutBlocker | null = null;
    if (pay.pendingToken !== null) blocker = "paying";
    else if (sourcesError) blocker = "error";
    else if (sourcesLoading || !pay.ready) blocker = "loading";
    else if (destination === null) blocker = "noWallet";
    else if (!view || view.held <= 0n) blocker = "nothingHeld";
    return { token, view, held: view?.held, walletToken, destination, blocker };
  });

  const retry = () => {
    void holdings.refetch();
    void wallets.refetch();
  };

  return {
    rows,
    payouts: holdings.data?.payouts ?? [],
    isLoading: sourcesLoading,
    isError: holdings.isError || wallets.isError,
    holdingsError: holdings.error,
    walletsError: wallets.error,
    isRefetching: holdings.isRefetching || wallets.isRefetching,
    retry,
    pay,
  };
}
