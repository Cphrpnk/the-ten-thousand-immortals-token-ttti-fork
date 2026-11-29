import type { Principal } from "@icp-sdk/core/principal";
import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { Erc20DepositErrorCode } from "../backend";
import type {
  Backend,
  DepositMintParams,
  DepositTracking,
  Erc20DepositInfo,
  Erc20DepositInfoResult,
  Erc20DepositResult,
  Erc20Token,
  MyErc20Deposits,
} from "../backend";
import { pickDict } from "../i18n/core/dict";
import { type Lang, getLang } from "../i18n/core/lang";
import { BUY_ERC20_TEXT } from "../i18n/pages/buy";
import { isErc20Terminal } from "../lib/erc20";
import { useActor } from "./useActor";
import { useConnectedWallet } from "./useConnectedWallet";
import { useInternetIdentity } from "./useInternetIdentity";

/** Poll period while a deposit is open, and while only waiting for one. */
const ACTIVE_POLL_MS = 20_000;
const IDLE_POLL_MS = 60_000;
/** Automatic checks never run more often than this. */
export const ERC20_CHECK_MS = 30_000;
/** Deposit checks (update calls) once every deposit of the tracking is final. */
export const SETTLED_CHECK_MS = 5 * 60_000;

type Erc20Actor = Backend;

/** Sentence for each deposit error code, in `lang`. */
export function erc20FailureMessage(
  code: Erc20DepositErrorCode,
  lang: Lang = getLang(),
): string {
  const t = pickDict(BUY_ERC20_TEXT, lang);
  switch (code) {
    case Erc20DepositErrorCode.anonymousCaller:
      return t.failAnonymous;
    case Erc20DepositErrorCode.acknowledgementRequired:
      return t.failAckRequired;
    case Erc20DepositErrorCode.purchaseInProgress:
      return t.failPurchaseInProgress;
    case Erc20DepositErrorCode.minterUnavailable:
      return t.failMinterUnavailable;
    case Erc20DepositErrorCode.tokenNotSupported:
      return t.failTokenNotSupported;
    case Erc20DepositErrorCode.noDepositYet:
      return t.noDepositYet;
  }
}

/** Error thrown by the Ethereum deposit calls, carrying the backend code. */
export class Erc20Failure extends Error {
  readonly code: Erc20DepositErrorCode;
  constructor(code: Erc20DepositErrorCode) {
    super(erc20FailureMessage(code));
    this.name = "Erc20Failure";
    this.code = code;
  }
}

/** Failures that need no message: nothing deposited yet, or a purchase running. */
export function isBenignErc20Failure(error: unknown): boolean {
  return (
    error instanceof Erc20Failure &&
    (error.code === Erc20DepositErrorCode.noDepositYet ||
      error.code === Erc20DepositErrorCode.purchaseInProgress)
  );
}

/** Tracking of a call result; null while the backend sees no deposit yet. */
function unwrapTracking(result: Erc20DepositResult): DepositTracking | null {
  if (result.__kind__ === "Ok") return result.Ok;
  if (result.Err.code === Erc20DepositErrorCode.noDepositYet) return null;
  throw new Erc20Failure(result.Err.code);
}

function unwrapInfo(result: Erc20DepositInfoResult): Erc20DepositInfo {
  if (result.__kind__ === "Err") throw new Erc20Failure(result.Err.code);
  return result.Ok;
}

function pollMs(trackings: Array<DepositTracking | null | undefined>): number {
  const open = trackings.some(
    (tracking) => tracking != null && !isErc20Terminal(tracking),
  );
  return open ? ACTIVE_POLL_MS : IDLE_POLL_MS;
}

function useActivePrincipal() {
  const { principal: external } = useConnectedWallet();
  const { identity } = useInternetIdentity();
  const own = identity?.getPrincipal();
  const owner: Principal | undefined =
    external ?? (own && !own.isAnonymous() ? own : undefined);
  return { owner, external: external !== null, ownerText: owner?.toText() };
}

/** Deposit instructions of the signed-in account for `token` (read-only). */
export function useErc20DepositInfo(token: Erc20Token) {
  const { actor, isFetching } = useActor();
  const { owner, ownerText } = useActivePrincipal();

  return useQuery<Erc20DepositInfo>({
    queryKey: ["erc20Info", token, ownerText],
    queryFn: async () => {
      if (!actor || !owner) throw new Error("Actor not available");
      return unwrapInfo(await actor.getErc20DepositInfoFor(owner, token));
    },
    enabled: !!actor && !isFetching && !!owner,
    staleTime: 60 * 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
}

/** The caller's stored purchase and wallet trackings (built-in wallet). */
export function useMyErc20Deposits(token: Erc20Token, enabled = true) {
  const { actor, isFetching } = useActor();
  const { ownerText } = useActivePrincipal();

  return useQuery<MyErc20Deposits>({
    queryKey: ["myErc20Deposits", token, ownerText],
    queryFn: async () => {
      if (!actor) throw new Error("Actor not available");
      return actor.getMyErc20Deposits(token);
    },
    enabled: enabled && !!actor && !isFetching && !!ownerText,
    refetchInterval: (query) =>
      pollMs([query.state.data?.purchase, query.state.data?.wallet]),
  });
}

/**
 * Trackings of the connected external wallet through its signed backend. Plug
 * signs silently, so it is loaded and polled; OISY and NFID open a window per
 * call, so their tracking only comes from signed call results.
 */
export function useWalletErc20Deposits(token: Erc20Token, enabled: boolean) {
  const { kind, principal, getBackend } = useConnectedWallet();
  const plug = kind === "plug";

  return useQuery<MyErc20Deposits>({
    queryKey: ["walletErc20Deposits", token, kind, principal?.toText()],
    queryFn: async () => (await getBackend()).getMyErc20Deposits(token),
    enabled: enabled && !!principal && plug,
    retry: plug ? 1 : false,
    refetchInterval: (query) =>
      plug
        ? pollMs([query.state.data?.purchase, query.state.data?.wallet])
        : false,
  });
}

/** Wallet-path tracking of `owner`, read without a signature. */
export function useErc20WalletDepositsFor(
  owner: Principal | undefined,
  token: Erc20Token,
) {
  const { actor, isFetching } = useActor();
  const ownerText = owner?.toText();

  return useQuery<DepositTracking | null>({
    queryKey: ["erc20WalletDepositsFor", token, ownerText],
    queryFn: async () => {
      if (!actor || !owner) throw new Error("Actor not available");
      return actor.getMyErc20DepositsFor(owner, token);
    },
    enabled: !!actor && !isFetching && !!owner,
    refetchInterval: (query) => pollMs([query.state.data]),
  });
}

const REFRESH_KEYS = [
  "myErc20Deposits",
  "walletErc20Deposits",
  "erc20WalletDepositsFor",
  "saleStatus",
  "conversions",
  "myConversions",
  "icrc3GetBlocks",
  "walletBalance",
  "icrc1BalanceOf",
];

function refreshErc20(queryClient: QueryClient) {
  for (const key of REFRESH_KEYS) {
    void queryClient.invalidateQueries({ queryKey: [key] });
  }
}

/** One signed or unsigned call returning a tracking (null: no deposit yet). */
function useErc20Call<V>(
  source: "actor" | "signed",
  call: (backend: Erc20Actor, variables: V) => Promise<Erc20DepositResult>,
  store: (queryClient: QueryClient, tracking: DepositTracking) => void,
) {
  const { actor } = useActor();
  const { getBackend } = useConnectedWallet();
  const queryClient = useQueryClient();

  return useMutation<DepositTracking | null, Error, V>({
    mutationFn: async (variables: V) => {
      const backend = source === "signed" ? await getBackend() : actor;
      if (!backend) throw new Error("Actor not available");
      return unwrapTracking(await call(backend, variables));
    },
    onSuccess: (tracking) => {
      // Only a tracking with deposits is stored; an unsaved one stays local.
      if (tracking && tracking.deposits.length > 0)
        store(queryClient, tracking);
    },
    onSettled: () => refreshErc20(queryClient),
  });
}

function storePurchase(key: readonly unknown[]) {
  return (queryClient: QueryClient, tracking: DepositTracking) => {
    queryClient.setQueryData<MyErc20Deposits>(key, (prev) => ({
      ...prev,
      purchase: tracking,
    }));
  };
}

/** Purchase-path deposits of the signed-in account for `token`. */
export function useErc20PurchaseDeposits(token: Erc20Token) {
  const { external } = useActivePrincipal();
  const mine = useMyErc20Deposits(token, !external);
  const signed = useWalletErc20Deposits(token, external);
  return external ? signed : mine;
}

/** Asks the minter for new purchase-path deposits (signed by the account). */
export function useErc20PurchaseCheck(token: Erc20Token) {
  const { external, ownerText } = useActivePrincipal();
  const { kind } = useConnectedWallet();
  const mine = useErc20Call<void>(
    "actor",
    (backend) => backend.checkErc20Deposit(token),
    storePurchase(["myErc20Deposits", token, ownerText]),
  );
  const signed = useErc20Call<void>(
    "signed",
    (backend) => backend.checkErc20Deposit(token),
    storePurchase(["walletErc20Deposits", token, kind, ownerText]),
  );
  return external ? signed : mine;
}

/** Converts the ck tokens the contract holds for the caller into TTTI-T. */
export function useErc20PurchaseConvert(token: Erc20Token) {
  const { external, ownerText } = useActivePrincipal();
  const { kind } = useConnectedWallet();
  const mine = useErc20Call<DepositMintParams>(
    "actor",
    (backend, params) => backend.convertMyHeldErc20(token, params),
    storePurchase(["myErc20Deposits", token, ownerText]),
  );
  const signed = useErc20Call<DepositMintParams>(
    "signed",
    (backend, params) => backend.convertMyHeldErc20(token, params),
    storePurchase(["walletErc20Deposits", token, kind, ownerText]),
  );
  return external ? signed : mine;
}

/** Wallet-path state of the signed-in account: tracking, loading and check. */
export function useErc20WalletPath(token: Erc20Token) {
  const { owner, external, ownerText } = useActivePrincipal();
  const mine = useMyErc20Deposits(token, !external);
  const forOwner = useErc20WalletDepositsFor(owner, token);
  const check = useErc20Call<void>(
    "actor",
    (backend) => {
      if (!owner) throw new Erc20Failure(Erc20DepositErrorCode.anonymousCaller);
      return backend.checkErc20DepositFor(owner, token);
    },
    (queryClient, tracking) =>
      queryClient.setQueryData<DepositTracking | null>(
        ["erc20WalletDepositsFor", token, ownerText],
        tracking,
      ),
  );
  return {
    owner,
    external,
    check,
    tracking: (external ? forOwner.data : mine.data?.wallet) ?? undefined,
    isLoading: external ? !forOwner.isFetched : mine.isLoading,
  };
}

function subscribeVisibility(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

/** True while the tab is visible; re-renders on every visibility change. */
export function usePageVisible(): boolean {
  return useSyncExternalStore(
    subscribeVisibility,
    () => document.visibilityState === "visible",
    () => true,
  );
}

/**
 * Runs `run` every `intervalMs` while enabled and the tab is visible. Nothing
 * runs while hidden; on return the next run comes once `intervalMs` has passed
 * since the previous one. `immediate`: the very first run happens at once.
 */
export function useVisibleAutoCheck(
  enabled: boolean,
  intervalMs: number,
  run: () => void,
  immediate: boolean,
) {
  const visible = usePageVisible();
  const runRef = useRef(run);
  runRef.current = run;
  const lastRunRef = useRef<number | null>(null);
  useEffect(() => {
    if (!enabled || !visible) return;
    let timer = 0;
    const tick = () => {
      lastRunRef.current = Date.now();
      runRef.current();
      timer = window.setTimeout(tick, intervalMs);
    };
    const last = lastRunRef.current;
    const delay =
      last === null
        ? immediate
          ? 0
          : intervalMs
        : Math.max(0, intervalMs - (Date.now() - last));
    timer = window.setTimeout(tick, delay);
    return () => window.clearTimeout(timer);
  }, [enabled, visible, intervalMs, immediate]);
}

/** Runs `run` at once, then every `intervalMs` while enabled and visible. */
export function useErc20AutoCheck(
  enabled: boolean,
  intervalMs: number,
  run: () => void,
) {
  useVisibleAutoCheck(enabled, intervalMs, run, true);
}
