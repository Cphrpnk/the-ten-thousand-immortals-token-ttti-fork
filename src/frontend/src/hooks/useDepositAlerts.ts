import { type MutableRefObject, useEffect, useMemo, useRef } from "react";
import type {
  DepositEntry__1 as DepositEntry,
  DepositTracking__1 as DepositTracking,
  MyBtcDeposits,
} from "../backend";
import { Erc20Token } from "../backend";
import { recordedCauseOf } from "../components/exchange/mintCause";
import { useConnectedWallet } from "./useConnectedWallet";
import { useErc20AlertEvents } from "./useErc20AlertEvents";
import { useInternetIdentity } from "./useInternetIdentity";
import {
  useBtcWalletDepositsFor,
  useMyBtcDeposits,
  useWalletBtcDeposits,
} from "./useQueries";

/** Asset of the amount a deposit alert reports. */
export type DepositAlertAsset =
  | "ttti"
  | "ckbtc"
  | "ckusdt"
  | "ckusdc"
  | "cketh";

/** A deposit that has just been delivered (TTTI-T) or refunded (ck token). */
export interface DepositAlert {
  /** Stable identity of the event; one alert per id, ever. */
  id: string;
  type: "delivered" | "refunded";
  /** Base units of `asset`. */
  amount: bigint;
  asset: DepositAlertAsset;
  /** Which deposit path raised the alert. */
  channel: "btc" | "erc20";
  /** Raw cause the mint recorded on a refunded entry; undefined if none. */
  cause?: string;
}

type DepositSourceId = string;

interface AlertStore {
  /** Sources already observed once for this principal (silent baseline). */
  sources: DepositSourceId[];
  /** Alert ids already shown or silently marked as seen. */
  seen: string[];
}

const STORE_PREFIX = "ttti.depositAlerts.v1.";
const MAX_SEEN = 500;

function isStore(value: unknown): value is AlertStore {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<AlertStore>;
  return (
    Array.isArray(candidate.sources) &&
    Array.isArray(candidate.seen) &&
    candidate.seen.every((id) => typeof id === "string")
  );
}

/** Reads the principal's marks; the in-memory copy covers a blocked storage. */
function readStore(
  principal: string,
  fallback: Map<string, AlertStore>,
): AlertStore {
  try {
    const raw = window.localStorage.getItem(STORE_PREFIX + principal);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isStore(parsed)) return parsed;
    }
  } catch {
    // Storage unavailable or corrupt: use the in-memory copy.
  }
  return fallback.get(principal) ?? { sources: [], seen: [] };
}

function writeStore(
  principal: string,
  store: AlertStore,
  fallback: Map<string, AlertStore>,
) {
  const trimmed: AlertStore = {
    sources: store.sources,
    seen: store.seen.slice(-MAX_SEEN),
  };
  fallback.set(principal, trimmed);
  try {
    window.localStorage.setItem(
      STORE_PREFIX + principal,
      JSON.stringify(trimmed),
    );
  } catch {
    // Storage unavailable: the in-memory copy still prevents repeats.
  }
}

function alertOf(
  tracking: DepositTracking,
  entry: DepositEntry,
): DepositAlert | null {
  const key = `${tracking.kind}:${tracking.btcAddress}:${entry.index}`;
  switch (entry.stage.__kind__) {
    case "delivered":
      return {
        id: `${key}:delivered`,
        type: "delivered",
        amount: entry.tttiDelivered,
        asset: "ttti",
        channel: "btc",
      };
    case "refunded":
      return {
        id: `${key}:refunded`,
        type: "refunded",
        amount: entry.refundedSats,
        asset: "ckbtc",
        channel: "btc",
        cause: recordedCauseOf(entry),
      };
    default:
      return null;
  }
}

function terminalAlerts(trackings: DepositTracking[]): DepositAlert[] {
  const alerts: DepositAlert[] = [];
  for (const tracking of trackings) {
    // Oldest first, so several events of one pass are announced in order.
    for (const entry of [...tracking.deposits].reverse()) {
      const alert = alertOf(tracking, entry);
      if (alert) alerts.push(alert);
    }
  }
  return alerts;
}

function trackingsOfMy(
  data: MyBtcDeposits | undefined,
): DepositTracking[] | undefined {
  if (!data) return undefined;
  const list: DepositTracking[] = [];
  if (data.purchase) list.push(data.purchase);
  if (data.wallet) list.push(data.wallet);
  return list;
}

/**
 * Watches one source of deposit trackings for `principal`. The first time a
 * source is read for a principal, already final deposits are marked seen
 * without an alert; afterwards each newly delivered or refunded deposit is
 * reported once.
 */
function useSourceAlerts(
  principal: string | undefined,
  sourceId: DepositSourceId,
  events: DepositAlert[] | undefined,
  marks: MutableRefObject<Map<string, AlertStore>>,
  onAlert: (alert: DepositAlert) => void,
) {
  useEffect(() => {
    if (!principal || !events) return;
    const store = readStore(principal, marks.current);

    if (!store.sources.includes(sourceId)) {
      const known = new Set(store.seen);
      for (const event of events) known.add(event.id);
      writeStore(
        principal,
        { sources: [...store.sources, sourceId], seen: [...known] },
        marks.current,
      );
      return;
    }

    const fresh = events.filter((event) => !store.seen.includes(event.id));
    if (fresh.length === 0) return;
    writeStore(
      principal,
      {
        sources: store.sources,
        seen: [...store.seen, ...fresh.map((e) => e.id)],
      },
      marks.current,
    );
    for (const event of fresh) onAlert(event);
  }, [principal, sourceId, events, marks, onAlert]);
}

/**
 * Reports BTC deposits of the signed-in user (and of the connected external
 * wallet) that become delivered or refunded, once per event. Marks are kept
 * per principal in the browser; nothing is shared between users.
 */
export function useDepositAlerts(onAlert: (alert: DepositAlert) => void) {
  const { identity } = useInternetIdentity();
  const wallet = useConnectedWallet();
  const identityPrincipal = identity?.getPrincipal();
  const identityText =
    identityPrincipal && !identityPrincipal.isAnonymous()
      ? identityPrincipal.toText()
      : undefined;
  const walletPrincipal = wallet.principal ?? undefined;
  const walletText = walletPrincipal?.toText();
  const marks = useRef<Map<string, AlertStore>>(new Map());

  const mine = useMyBtcDeposits();
  const signed = useWalletBtcDeposits(true);
  const walletOnly = useBtcWalletDepositsFor(walletPrincipal);

  const myTrackings = useMemo(
    () => trimEvents(trackingsOfMy(mine.data)),
    [mine.data],
  );
  const signedTrackings = useMemo(
    () => trimEvents(trackingsOfMy(signed.data)),
    [signed.data],
  );
  const walletOnlyTrackings = useMemo(
    () =>
      walletOnly.data === undefined
        ? undefined
        : terminalAlerts(walletOnly.data ? [walletOnly.data] : []),
    [walletOnly.data],
  );
  const usdt = useErc20AlertEvents(Erc20Token.usdt);
  const usdc = useErc20AlertEvents(Erc20Token.usdc);
  const eth = useErc20AlertEvents(Erc20Token.eth);

  // Signing out clears the in-memory copy; the stored marks stay per principal.
  useEffect(() => {
    if (!identityText && !walletText) marks.current.clear();
  }, [identityText, walletText]);

  useSourceAlerts(identityText, "my", myTrackings, marks, onAlert);
  useSourceAlerts(walletText, "wallet", signedTrackings, marks, onAlert);
  useSourceAlerts(walletText, "for", walletOnlyTrackings, marks, onAlert);
  useSourceAlerts(identityText, "erc20-usdt-my", usdt.mine, marks, onAlert);
  useSourceAlerts(walletText, "erc20-usdt-wallet", usdt.signed, marks, onAlert);
  useSourceAlerts(
    walletText,
    "erc20-usdt-for",
    usdt.walletOnly,
    marks,
    onAlert,
  );
  useSourceAlerts(identityText, "erc20-usdc-my", usdc.mine, marks, onAlert);
  useSourceAlerts(walletText, "erc20-usdc-wallet", usdc.signed, marks, onAlert);
  useSourceAlerts(
    walletText,
    "erc20-usdc-for",
    usdc.walletOnly,
    marks,
    onAlert,
  );
  useSourceAlerts(identityText, "erc20-eth-my", eth.mine, marks, onAlert);
  useSourceAlerts(walletText, "erc20-eth-wallet", eth.signed, marks, onAlert);
  useSourceAlerts(walletText, "erc20-eth-for", eth.walletOnly, marks, onAlert);
}

function trimEvents(
  trackings: DepositTracking[] | undefined,
): DepositAlert[] | undefined {
  return trackings === undefined ? undefined : terminalAlerts(trackings);
}
