import { useEffect, useState } from "react";
import type { DepositEntry, DepositTracking } from "../../backend";
import { latestErc20Deposit, pendingErc20Deposits } from "../../lib/erc20";

/** What an Ethereum deposit widget shows: the open deposit, a summary or waiting. */
export interface Erc20View {
  /** Deposit shown in the main progress; null while waiting for a transfer. */
  focus: DepositEntry | null;
  /** Newest deposit, final, while its completion summary is shown. */
  finished: DepositEntry | null;
  /** All deposits are final and the widget waits for a new transfer. */
  waiting: boolean;
  returnToWaiting: () => void;
}

/** How long the completion summary stays before the widget waits again. */
const SUMMARY_MS = 20_000;

/**
 * Display state of an Ethereum deposit widget: the oldest open deposit first;
 * once all are final, the newest is summarised briefly, then the widget waits.
 */
export function useErc20View(tracking: DepositTracking | undefined): Erc20View {
  const pending = tracking ? pendingErc20Deposits(tracking) : [];
  const inProgress = pending[pending.length - 1] ?? null;
  const newest = tracking ? latestErc20Deposit(tracking) : null;
  const final = inProgress === null ? newest : null;
  const finalKey =
    tracking && final
      ? `${tracking.depositSubaccountHex}:${final.index}`
      : null;
  const [dismissed, setDismissed] = useState<string | null>(null);

  useEffect(() => {
    if (finalKey === null || dismissed === finalKey) return;
    const timer = window.setTimeout(() => setDismissed(finalKey), SUMMARY_MS);
    return () => window.clearTimeout(timer);
  }, [finalKey, dismissed]);

  const waiting = finalKey !== null && dismissed === finalKey;
  return {
    focus: inProgress ?? (waiting ? null : final),
    finished: waiting ? null : final,
    waiting: waiting || (tracking !== undefined && newest === null),
    returnToWaiting: () => {
      if (finalKey !== null) setDismissed(finalKey);
    },
  };
}
