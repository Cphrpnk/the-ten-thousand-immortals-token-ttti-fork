import {
  AlertTriangle,
  Check,
  Clock,
  Loader2,
  RefreshCw,
  Undo2,
} from "lucide-react";
import type { ReactNode } from "react";
import {
  type DepositEntry,
  DepositErrorKind,
  DepositKind,
  DepositStage,
  type DepositTracking,
} from "../../backend";
import { useErc20DepositInfo } from "../../hooks/useErc20Deposits";
import { useDict, useLanguage } from "../../i18n/core/dict";
import { BUY_ERC20_TEXT, BUY_EXPLORER_TEXT } from "../../i18n/pages/buy";
import {
  erc20Decimals,
  erc20Descriptor,
  erc20HeldAmount,
  latestErc20Deposit,
} from "../../lib/erc20";
import { tttiBlockTarget } from "../../lib/explorer";
import { formatInteger, formatUnits } from "../../lib/token";
import { ExplorerLink } from "../ExplorerLink";
import { Button } from "../ui/button";
import { Erc20EarlierList, formatErc20Time } from "./Erc20EarlierList";
import { Erc20RefundDetails, erc20Cause } from "./Erc20RefundDetails";
import {
  Erc20Amounts,
  Erc20Links,
  erc20ErrorText,
  erc20StageLabel,
} from "./Erc20Rows";
import type { Erc20View } from "./useErc20View";

type StepState = "done" | "current" | "failed" | "pending";

const STEP_ICON: Record<StepState, ReactNode> = {
  done: <Check className="h-3.5 w-3.5" />,
  current: (
    <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
  ),
  failed: <AlertTriangle className="h-3.5 w-3.5" />,
  pending: <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/60" />,
};

const STEP_CLASS: Record<StepState, string> = {
  done: "border-gold-strong bg-primary/15 text-primary",
  current: "border-gold text-primary",
  failed: "border-destructive bg-destructive/10 text-destructive",
  pending: "border-border text-muted-foreground",
};

/** Step where a deposit stands (purchase 0..4, wallet 0..2) and whether it is complete. */
function position(
  kind: DepositKind,
  entry: DepositEntry | null,
): { index: number; complete: boolean } {
  if (entry === null) return { index: 0, complete: false };
  const wallet = kind === DepositKind.wallet;
  switch (entry.stage) {
    case DepositStage.awaitingDeposit:
      return { index: 0, complete: false };
    case DepositStage.ethTxDetected:
    case DepositStage.confirming:
      return { index: 1, complete: false };
    case DepositStage.ckTokenReceived:
      return wallet
        ? { index: 3, complete: true }
        : { index: 3, complete: false };
    case DepositStage.minting:
      return { index: 3, complete: false };
    case DepositStage.delivered:
    case DepositStage.refunded:
      return { index: 5, complete: true };
    case DepositStage.error:
      if (entry.ledgerBlockIndex !== undefined && !wallet) {
        return { index: 3, complete: false };
      }
      return { index: entry.paidAmount > 0n ? 1 : 0, complete: false };
  }
}

interface Erc20DepositProgressProps {
  tracking: DepositTracking;
  view: Erc20View;
  onCheck: () => void;
  checking: boolean;
  ocidPrefix: string;
  /** TTTI-T ledger mint block of the newest delivered purchase. */
  tttiMintBlock?: bigint;
}

/** Step-by-step progress of an Ethereum deposit, with the others listed below. */
export function Erc20DepositProgress({
  tracking,
  view,
  onCheck,
  checking,
  ocidPrefix,
  tttiMintBlock,
}: Erc20DepositProgressProps) {
  const t = useDict(BUY_ERC20_TEXT);
  const tx = useDict(BUY_EXPLORER_TEXT);
  const { lang } = useLanguage();
  const { data: info } = useErc20DepositInfo(tracking.token);
  const { ckSymbol, ethSymbol } = erc20Descriptor(tracking.token);
  const minText = info
    ? `${formatUnits(info.minDepositAmount, info.decimals, 2, lang)} ${ethSymbol}`
    : ethSymbol;
  const { kind } = tracking;
  const purchase = kind === DepositKind.purchase;
  const entry = view.focus;
  const earlier = tracking.deposits.filter(
    (item) => entry === null || item.index !== entry.index,
  );
  const hasNewer =
    entry !== null && earlier.some((item) => item.index > entry.index);
  const newest = latestErc20Deposit(tracking);
  // An error that only mirrors the newest deposit belongs to that deposit.
  const trackingError =
    tracking.stage === DepositStage.error &&
    tracking.errorKind !== undefined &&
    !(
      newest?.stage === DepositStage.error &&
      newest.errorKind === tracking.errorKind
    );
  const failed = trackingError || entry?.stage === DepositStage.error;
  const failureText = trackingError
    ? erc20ErrorText(tracking.errorKind, tracking.errorMessage, minText, t)
    : erc20ErrorText(entry?.errorKind, entry?.errorMessage, minText, t);
  const { index, complete } = position(kind, entry);
  const refunded = entry?.stage === DepositStage.refunded;
  const cause =
    entry && entry.stage !== DepositStage.delivered
      ? erc20Cause(entry, lang)
      : undefined;

  const labels = [
    t.stepDetected,
    t.stepConfirmations,
    ...(purchase ? [t.stepReceived(ckSymbol), t.stepMinting("TTTI-T")] : []),
    !purchase
      ? t.finalWallet(ckSymbol)
      : refunded
        ? t.finalRefunded
        : t.finalDelivered,
  ];
  const stateOf = (step: number): StepState => {
    const last = labels.length - 1;
    const at = !purchase && index >= 2 ? last : Math.min(index, last);
    if (complete || step < at) return "done";
    if (step === at) return failed ? "failed" : "current";
    return "pending";
  };

  return (
    <section
      className="flex flex-col gap-5 rounded-lg border border-border bg-card p-5"
      aria-label={t.progressAria}
      data-ocid={`${ocidPrefix}.progress.panel`}
    >
      <ol
        className="flex flex-col gap-3"
        data-ocid={`${ocidPrefix}.progress.list`}
      >
        {labels.map((label, step) => {
          const state = stateOf(step);
          return (
            <li
              key={label}
              className="flex items-center gap-3"
              data-ocid={`${ocidPrefix}.progress.item.${step + 1}`}
              data-state={state}
            >
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-smooth ${STEP_CLASS[state]}`}
              >
                {STEP_ICON[state]}
              </span>
              <span
                className={
                  state === "pending"
                    ? "text-sm text-muted-foreground"
                    : "text-sm text-foreground"
                }
              >
                {label}
              </span>
            </li>
          );
        })}
      </ol>

      <p
        className="text-sm text-muted-foreground"
        data-ocid={`${ocidPrefix}.progress.keep_open`}
      >
        {t.keepPageOpen}
      </p>

      {failed ? (
        <p
          className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          role="alert"
          data-ocid={`${ocidPrefix}.progress.error_state`}
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {failureText}
        </p>
      ) : null}
      {cause !== undefined && !refunded ? (
        <p
          className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning"
          data-ocid={`${ocidPrefix}.progress.conversion_cause`}
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 break-words">
            {t.conversionCauseLine(cause)}
          </span>
        </p>
      ) : null}
      {entry !== null && purchase && refunded ? (
        <div
          className="flex flex-col gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm"
          data-ocid={`${ocidPrefix}.progress.refund_state`}
        >
          <p className="flex items-start gap-2 text-foreground">
            <Undo2 className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <span className="tabular-nums">
              {t.refundedTitle(
                `${formatUnits(entry.refundedAmount, erc20Decimals(entry.token), 2, lang)} ${ckSymbol}`,
              )}
            </span>
          </p>
          <Erc20RefundDetails
            entry={entry}
            ocid={`${ocidPrefix}.progress.refund_details`}
          />
        </div>
      ) : null}
      {entry !== null &&
      purchase &&
      entry.stage === DepositStage.ckTokenReceived &&
      erc20HeldAmount(entry) > 0n ? (
        <p
          className="text-xs text-muted-foreground"
          data-ocid={`${ocidPrefix}.progress.held_note`}
        >
          {t.heldNote(
            `${formatUnits(erc20HeldAmount(entry), erc20Decimals(entry.token), 2, lang)} ${ckSymbol}`,
          )}
        </p>
      ) : null}
      {entry !== null && entry.errorKind === DepositErrorKind.refundFailed ? (
        <p
          className="text-xs text-warning"
          data-ocid={`${ocidPrefix}.progress.refund_failed_state`}
        >
          {t.refundFailed(
            `${formatUnits(erc20HeldAmount(entry), erc20Decimals(entry.token), 2, lang)} ${ckSymbol}`,
          )}
        </p>
      ) : null}
      {entry === null && !failed ? (
        <p
          className="flex items-center gap-2 text-sm text-muted-foreground"
          data-ocid={`${ocidPrefix}.progress.empty_state`}
          data-waiting={view.waiting ? "true" : "false"}
        >
          <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
          {tracking.deposits.length === 0
            ? t.noDepositYet
            : t.waitingNewTransfer}
        </p>
      ) : null}
      {view.finished ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-gold bg-primary/10 px-3 py-2 text-sm"
          data-ocid={`${ocidPrefix}.progress.success_state`}
        >
          <output className="flex items-center gap-2 text-foreground">
            <Check className="h-4 w-4 shrink-0 text-primary" />
            {t.depositFinished(
              formatInteger(view.finished.index + 1n, lang),
              erc20StageLabel(view.finished, kind, minText, t),
            )}
          </output>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={view.returnToWaiting}
            className="h-8 rounded-lg px-2 text-xs text-primary hover:bg-primary/10"
            data-ocid={`${ocidPrefix}.wait_button`}
          >
            {t.waitForNew}
          </Button>
        </div>
      ) : null}

      {entry !== null ? (
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 border-t border-border pt-4 text-sm sm:grid-cols-2">
          <Erc20Amounts
            entry={entry}
            purchase={purchase}
            ocid={`${ocidPrefix}.progress`}
          />
        </dl>
      ) : null}

      {entry !== null &&
      (entry.ethTxHash ||
        entry.ledgerBlockIndex !== undefined ||
        tttiMintBlock !== undefined) ? (
        <dl
          className="flex flex-col gap-2 border-t border-border pt-4 text-sm"
          data-ocid={`${ocidPrefix}.progress.explorer_list`}
        >
          <Erc20Links entry={entry} ocid={`${ocidPrefix}.progress`} />
          {purchase && tttiMintBlock !== undefined ? (
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-muted-foreground">{tx.tttiMintBlock}</dt>
              <dd className="min-w-0 text-right">
                <ExplorerLink
                  target={tttiBlockTarget(tttiMintBlock)}
                  label={tx.viewBlockInHistory}
                  data-ocid={`${ocidPrefix}.progress.ttti_mint_link`}
                >
                  {tttiMintBlock.toString()}
                </ExplorerLink>
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      <Erc20EarlierList
        items={earlier}
        kind={kind}
        minText={minText}
        hasNewer={hasNewer}
        ocid={`${ocidPrefix}.progress`}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p
          className="text-xs text-muted-foreground"
          data-ocid={`${ocidPrefix}.progress.last_checked`}
        >
          {t.lastChecked(
            formatErc20Time(tracking.lastCheckedAt, t.notYet, lang),
          )}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onCheck}
          disabled={checking}
          className="rounded-lg"
          data-ocid={`${ocidPrefix}.check_button`}
        >
          <RefreshCw
            className={
              checking
                ? "mr-2 h-4 w-4 animate-spin motion-reduce:animate-none"
                : "mr-2 h-4 w-4"
            }
          />
          {checking ? t.checking : t.check}
        </Button>
      </div>
    </section>
  );
}
