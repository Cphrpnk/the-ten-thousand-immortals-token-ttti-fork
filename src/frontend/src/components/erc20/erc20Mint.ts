import { useState } from "react";
import type {
  DepositMintParams,
  DepositTracking,
  Erc20Token,
} from "../../backend";
import { DepositStage } from "../../backend";
import { useConnectedWallet } from "../../hooks/useConnectedWallet";
import {
  useErc20PurchaseConvert,
  useErc20PurchaseDeposits,
} from "../../hooks/useErc20Deposits";
import {
  erc20Descriptor,
  erc20HeldAmount,
  erc20HeldEntries,
} from "../../lib/erc20";
import { recordedCauseOf } from "../exchange/mintCause";
import { type MintSources, useMintSources } from "../exchange/mintSources";

/** Wallet, DEX and contract-held balances behind the Ethereum Mint button. */
export function useErc20MintSources(token: Erc20Token): MintSources {
  const base = useMintSources(erc20Descriptor(token).payToken);
  const deposits = useErc20PurchaseDeposits(token);
  const held = erc20HeldEntries(deposits.data?.purchase);
  return {
    ...base,
    held: held.reduce((sum, entry) => sum + erc20HeldAmount(entry), 0n),
    heldIndexes: held.map((entry) => entry.index.toString()),
    known: base.known && !deposits.isLoading,
  };
}

/** What a held-token conversion produced, amounts as reported by the backend. */
export interface Erc20ConvertSummary {
  delivered: bigint;
  refunded: bigint;
  stillHeld: bigint;
  cause: string | undefined;
}

export type Erc20ConvertState =
  | { kind: "idle" }
  | { kind: "working" }
  | { kind: "done"; summary: Erc20ConvertSummary }
  | { kind: "failed"; error: unknown };

function summarize(
  tracking: DepositTracking | null,
  indexes: ReadonlyArray<string>,
): Erc20ConvertSummary {
  const summary: Erc20ConvertSummary = {
    delivered: 0n,
    refunded: 0n,
    stillHeld: 0n,
    cause: undefined,
  };
  for (const entry of tracking?.deposits ?? []) {
    if (!indexes.includes(entry.index.toString())) continue;
    if (entry.stage === DepositStage.delivered) {
      summary.delivered += entry.tttiReceived;
    }
    if (entry.stage === DepositStage.refunded) {
      summary.refunded += entry.refundedAmount;
    }
    if (entry.stage === DepositStage.ckTokenReceived) {
      summary.stillHeld += erc20HeldAmount(entry);
    }
    summary.cause ??= recordedCauseOf(entry);
  }
  return summary;
}

/** convertMyHeldErc20 for the signed-in account (built-in or external wallet). */
export function useErc20Conversion(token: Erc20Token) {
  const connected = useConnectedWallet();
  const external = connected.principal !== null;
  const mutation = useErc20PurchaseConvert(token);
  const [state, setState] = useState<Erc20ConvertState>({ kind: "idle" });

  const convert = (
    heldIndexes: ReadonlyArray<string>,
    params: DepositMintParams,
  ) => {
    if (state.kind === "working") return;
    // OISY/NFID: the wallet window opens from the click, before any await.
    const release = external ? connected.beginSession() : () => {};
    setState({ kind: "working" });
    mutation.mutate(params, {
      onSuccess: (tracking) =>
        setState({ kind: "done", summary: summarize(tracking, heldIndexes) }),
      onError: (error) => setState({ kind: "failed", error }),
      onSettled: () => release(),
    });
  };

  return { state, convert, reset: () => setState({ kind: "idle" }) };
}
