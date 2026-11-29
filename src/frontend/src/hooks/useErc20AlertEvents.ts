import { useMemo } from "react";
import {
  DepositKind,
  DepositStage,
  type DepositTracking,
  Erc20Token,
} from "../backend";
import { recordedCauseOf } from "../components/exchange/mintCause";
import { erc20HeldAmount } from "../lib/erc20";
import { useConnectedWallet } from "./useConnectedWallet";
import type { DepositAlert } from "./useDepositAlerts";
import {
  useErc20WalletDepositsFor,
  useMyErc20Deposits,
  useWalletErc20Deposits,
} from "./useErc20Deposits";

/** Alert events of the final deposits of `trackings`, oldest first. */
export function erc20AlertEvents(
  trackings: Array<DepositTracking | null | undefined>,
): DepositAlert[] {
  const events: DepositAlert[] = [];
  for (const tracking of trackings) {
    if (!tracking) continue;
    const asset =
      tracking.token === Erc20Token.usdt
        ? "ckusdt"
        : tracking.token === Erc20Token.eth
          ? "cketh"
          : "ckusdc";
    for (const entry of [...tracking.deposits].reverse()) {
      const key = `erc20:${tracking.token}:${tracking.kind}:${tracking.depositSubaccountHex}:${entry.index}`;
      if (entry.stage === DepositStage.delivered) {
        events.push({
          id: `${key}:delivered`,
          type: "delivered",
          amount: entry.tttiReceived,
          asset: "ttti",
          channel: "erc20",
        });
      } else if (entry.stage === DepositStage.refunded) {
        events.push({
          id: `${key}:refunded`,
          type: "refunded",
          amount: entry.refundedAmount,
          asset,
          channel: "erc20",
          cause: recordedCauseOf(entry),
        });
      } else if (
        entry.stage === DepositStage.ckTokenReceived &&
        tracking.kind === DepositKind.wallet
      ) {
        // Wallet path: the ck tokens credited to the account are the delivery.
        events.push({
          id: `${key}:delivered`,
          type: "delivered",
          amount: erc20HeldAmount(entry),
          asset,
          channel: "erc20",
        });
      }
    }
  }
  return events;
}

/**
 * Alert events of the Ethereum deposits of `token`, per source: the built-in
 * account, the signed external wallet (Plug) and the external wallet's own
 * unsigned wallet path. Undefined while a source is not read yet.
 */
export function useErc20AlertEvents(token: Erc20Token) {
  const { principal } = useConnectedWallet();
  const external = principal !== null;
  const mine = useMyErc20Deposits(token, !external);
  const signed = useWalletErc20Deposits(token, external);
  const walletOnly = useErc20WalletDepositsFor(principal ?? undefined, token);

  const mineEvents = useMemo(
    () =>
      external || !mine.data
        ? undefined
        : erc20AlertEvents([mine.data.purchase, mine.data.wallet]),
    [external, mine.data],
  );
  const signedEvents = useMemo(
    () =>
      signed.data
        ? erc20AlertEvents([signed.data.purchase, signed.data.wallet])
        : undefined,
    [signed.data],
  );
  const walletOnlyEvents = useMemo(
    () =>
      walletOnly.data === undefined
        ? undefined
        : erc20AlertEvents([walletOnly.data]),
    [walletOnly.data],
  );
  return {
    mine: mineEvents,
    signed: signedEvents,
    walletOnly: walletOnlyEvents,
  };
}
