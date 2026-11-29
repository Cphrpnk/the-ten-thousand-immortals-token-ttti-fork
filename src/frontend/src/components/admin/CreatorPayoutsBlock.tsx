import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Send,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  type CreatorPayoutView,
  DexToken,
  type DexTransferStatus,
  type PayoutError,
} from "../../backend";
import {
  type CreatorPayoutBlocker,
  type CreatorPayoutRow,
  useCreatorPayoutRows,
} from "../../hooks/useReserveAdmin";
import { CREATOR_PAYOUT_TEXT as T } from "../../i18n/pages/admin";
import { Alert, AlertDescription } from "../ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Skeleton } from "../ui/skeleton";
import {
  AdminAccordion,
  RevealText,
  TokenGlyph,
  adminTokenSymbol,
  formatTokenAmount,
} from "./AdminUi";
import { formatTimestamp } from "./ConversionsCard";
import { PRIMARY_GOLD } from "./styles";

function payoutErrorText(error: PayoutError, token: DexToken): string {
  switch (error.__kind__) {
    case "paused":
      return T.errPaused;
    case "noWallet":
      return T.errNoWallet;
    case "nothingToPay":
      return T.errNothingToPay;
    case "payoutInProgress":
      return T.errInProgress;
    case "belowFee":
      return T.errBelowFee(
        formatTokenAmount(error.belowFee.held, token),
        formatTokenAmount(error.belowFee.fee, token),
      );
  }
}

function statusLabel(status: DexTransferStatus): string {
  switch (status.__kind__) {
    case "completed":
      return "Sent";
    case "inProgress":
      return "In progress";
    case "needsReview":
      return "Needs review";
    default:
      return "Failed";
  }
}

function blockerText(blocker: CreatorPayoutBlocker, token: DexToken): string {
  switch (blocker) {
    case "loading":
      return T.disabledLoading;
    case "error":
      return T.disabledError;
    case "noWallet":
      return token === DexToken.tttiT
        ? T.disabledNoWalletTttiT
        : T.disabledNoWallet;
    case "nothingHeld":
      return T.disabledNothingHeld;
    case "paying":
      return T.disabledPaying;
  }
}

type RowResult = { ok: true; text: string } | { ok: false; text: string };

function resultFromPayout(payout: CreatorPayoutView, token: DexToken): string {
  const block =
    payout.status.__kind__ === "completed"
      ? ` Block #${payout.status.completed.toString()}.`
      : "";
  return `${T.success(formatTokenAmount(payout.netAmount, token))} ${statusLabel(payout.status)} · ${payout.memoText}.${block}`;
}

interface PendingPayout {
  token: DexToken;
  held: bigint;
  destination: string;
}

/** Admin: creator share held per token, each row with a Pay out button. */
export function CreatorPayoutsBlock() {
  const payouts = useCreatorPayoutRows();
  const { rows, pay } = payouts;
  const [pending, setPending] = useState<PendingPayout | null>(null);
  const [results, setResults] = useState<Partial<Record<DexToken, RowResult>>>(
    {},
  );

  const setResult = (token: DexToken, result: RowResult | null) =>
    setResults((current) => {
      const next = { ...current };
      if (result === null) delete next[token];
      else next[token] = result;
      return next;
    });

  const onConfirm = () => {
    if (!pending) return;
    const { token } = pending;
    setResult(token, null);
    pay.mutate(token, {
      onSuccess: (outcome) => {
        setPending(null);
        if (outcome.__kind__ === "err") {
          const text = payoutErrorText(outcome.err, token);
          setResult(token, { ok: false, text });
          toast.error(text);
          return;
        }
        const text = resultFromPayout(outcome.ok, token);
        setResult(token, { ok: true, text });
        toast.success(text);
      },
      onError: (e) => {
        setPending(null);
        const text = e.message || T.unexpected;
        setResult(token, { ok: false, text });
        toast.error(text);
      },
    });
  };

  const loadError = payouts.holdingsError
    ? payouts.holdingsError.message || T.loadFailed
    : payouts.walletsError
      ? payouts.walletsError.message || T.walletsLoadFailed
      : null;

  return (
    <section
      className="space-y-5 rounded-lg border border-primary/30 bg-card p-5 md:p-6"
      aria-labelledby="creator-payouts-heading"
      data-ocid="admin.creator_payouts"
    >
      <div className="space-y-1.5">
        <h3
          id="creator-payouts-heading"
          className="flex items-center gap-2 font-display text-lg text-foreground"
        >
          <Send className="h-4 w-4 text-primary" aria-hidden="true" />
          Creator share · {T.payButton}
        </h3>
        <p className="text-sm text-muted-foreground">{T.description}</p>
      </div>

      {payouts.isLoading ? (
        <p
          className="flex items-center gap-2 text-sm text-muted-foreground"
          aria-live="polite"
          data-ocid="admin.creator_payouts_loading_state"
        >
          <Loader2
            className="h-4 w-4 motion-safe:animate-spin"
            aria-hidden="true"
          />
          {T.loading}
        </p>
      ) : null}

      {payouts.isError && loadError ? (
        <Alert
          variant="destructive"
          data-ocid="admin.creator_payouts_error_state"
        >
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          <AlertDescription className="flex flex-wrap items-center gap-3">
            <span className="min-w-0 break-words">{loadError}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={payouts.isRefetching}
              onClick={payouts.retry}
              data-ocid="admin.creator_payouts_retry_button"
            >
              {payouts.isRefetching ? (
                <Loader2
                  className="mr-1.5 h-4 w-4 motion-safe:animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <RefreshCw className="mr-1.5 h-4 w-4" aria-hidden="true" />
              )}
              {T.retry}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <ul
        className="divide-y divide-border"
        data-ocid="admin.creator_payouts_list"
      >
        {rows.map((row, i) => (
          <PayoutRowItem
            key={row.token}
            row={row}
            index={i + 1}
            busy={pay.pendingToken === row.token}
            result={results[row.token]}
            onPay={(destination, held) => {
              setResult(row.token, null);
              setPending({ token: row.token, held, destination });
            }}
          />
        ))}
      </ul>

      <AdminAccordion
        label={T.payoutsLabel}
        count={payouts.payouts.length}
        ocid="admin.creator_payouts_history"
      >
        {payouts.payouts.length === 0 ? (
          <p className="text-sm text-muted-foreground">{T.noPayouts}</p>
        ) : (
          <ul className="divide-y divide-border">
            {payouts.payouts.map((payout, i) => {
              const token = rows.find(
                (r) => adminTokenSymbol(r.token) === payout.symbol,
              )?.token;
              return (
                <li
                  key={payout.memoText}
                  className="grid gap-2 py-2 text-xs md:grid-cols-[1fr_1fr_auto] md:items-center"
                  data-ocid={`admin.creator_payouts_history.item.${i + 1}`}
                >
                  <span className="break-all font-mono text-muted-foreground">
                    {payout.memoText} · {formatTimestamp(payout.createdAt)}
                  </span>
                  <span className="font-mono tabular-nums">
                    {token === undefined
                      ? `${payout.netAmount.toString()} ${payout.symbol}`
                      : formatTokenAmount(payout.netAmount, token)}
                    {payout.status.__kind__ === "completed"
                      ? ` · #${payout.status.completed.toString()}`
                      : ""}
                  </span>
                  <Badge
                    variant={
                      payout.status.__kind__ === "completed" ||
                      payout.status.__kind__ === "inProgress"
                        ? "secondary"
                        : "destructive"
                    }
                  >
                    {statusLabel(payout.status)}
                  </Badge>
                </li>
              );
            })}
          </ul>
        )}
      </AdminAccordion>

      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open && !pay.isPending) setPending(null);
        }}
      >
        <AlertDialogContent data-ocid="admin.creator_payouts_dialog">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display">
              {pending ? T.confirmTitle(adminTokenSymbol(pending.token)) : ""}
            </AlertDialogTitle>
            <AlertDialogDescription>{T.confirmIntro}</AlertDialogDescription>
          </AlertDialogHeader>
          {pending ? (
            <dl className="grid gap-x-4 gap-y-1.5 text-xs sm:grid-cols-[auto_1fr] sm:items-center">
              <dt className="text-muted-foreground">{T.amountLabel}</dt>
              <dd className="font-mono tabular-nums">
                {formatTokenAmount(pending.held, pending.token)}
              </dd>
              <dt className="text-muted-foreground">{T.destinationLabel}</dt>
              <dd className="min-w-0">
                <RevealText
                  text={pending.destination}
                  label="payout destination"
                  ocid="admin.creator_payouts_destination"
                  head={18}
                  tail={10}
                />
              </dd>
            </dl>
          ) : null}
          {pending?.token === DexToken.tttiT ? (
            <p className="text-xs text-muted-foreground">{T.walletIcpNote}</p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={pay.isPending}
              data-ocid="admin.creator_payouts_cancel_button"
            >
              {T.cancelButton}
            </AlertDialogCancel>
            <AlertDialogAction
              className={PRIMARY_GOLD}
              disabled={pay.isPending}
              onClick={(e) => {
                e.preventDefault();
                onConfirm();
              }}
              data-ocid="admin.creator_payouts_confirm_button"
            >
              {pay.isPending ? (
                <Loader2
                  className="h-4 w-4 motion-safe:animate-spin"
                  aria-hidden="true"
                />
              ) : null}
              {pay.isPending ? T.payingButton : T.confirmButton}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function PayoutRowItem({
  row,
  index,
  busy,
  result,
  onPay,
}: {
  row: CreatorPayoutRow;
  index: number;
  busy: boolean;
  result: RowResult | undefined;
  onPay: (destination: string, held: bigint) => void;
}) {
  const symbol = row.view?.symbol ?? adminTokenSymbol(row.token);
  const reasonId = `creator-payout-reason-${row.token}`;
  const reason =
    row.blocker !== null && !busy ? blockerText(row.blocker, row.token) : null;
  const canPay =
    row.blocker === null && row.destination !== null && row.held !== undefined;

  return (
    <li
      className="space-y-2 py-4"
      data-ocid={`admin.creator_payouts.item.${index}`}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="flex min-w-[7rem] items-center gap-2 text-sm font-medium text-foreground">
          <TokenGlyph token={row.token} />
          {symbol}
        </span>
        <span className="min-w-0 flex-1 text-right font-mono text-sm tabular-nums">
          <span className="mr-2 text-xs text-muted-foreground">
            {T.heldLabel}
          </span>
          {row.held !== undefined ? (
            formatTokenAmount(row.held, row.token)
          ) : row.blocker === "loading" ? (
            <Skeleton className="inline-block h-4 w-24 align-middle" />
          ) : (
            "—"
          )}
        </span>
        <Button
          type="button"
          size="sm"
          className={PRIMARY_GOLD}
          disabled={!canPay}
          aria-describedby={reason ? reasonId : undefined}
          title={reason ?? undefined}
          onClick={() => {
            if (!canPay || row.destination === null || row.held === undefined)
              return;
            onPay(row.destination, row.held);
          }}
          data-ocid={`admin.creator_payouts.pay_button.${index}`}
        >
          {busy ? (
            <Loader2
              className="mr-1.5 h-4 w-4 motion-safe:animate-spin"
              aria-hidden="true"
            />
          ) : (
            <Send className="mr-1.5 h-4 w-4" aria-hidden="true" />
          )}
          {busy ? T.payingButton : T.payButton}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span>
          {T.walletLabel}
          {row.token === DexToken.tttiT ? " (ICP)" : ""}:
        </span>
        {row.destination !== null ? (
          <span className="min-w-0">
            <RevealText
              text={row.destination}
              label={`${symbol} payout wallet`}
              ocid={`admin.creator_payouts.wallet.${index}`}
              head={14}
              tail={8}
            />
          </span>
        ) : row.blocker === "noWallet" ? (
          <span
            className="flex items-center gap-1 text-destructive"
            data-ocid={`admin.creator_payouts.no_wallet.${index}`}
          >
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            {T.noWallet}
          </span>
        ) : (
          <span>—</span>
        )}
      </div>

      {reason ? (
        <p
          id={reasonId}
          className={
            row.blocker === "noWallet" || row.blocker === "error"
              ? "text-xs text-destructive"
              : "text-xs text-muted-foreground"
          }
          data-ocid={`admin.creator_payouts.disabled_reason.${index}`}
        >
          {reason}
        </p>
      ) : null}

      {result ? (
        <p
          className={
            result.ok
              ? "flex items-start gap-1.5 break-words text-xs text-success"
              : "break-words text-xs text-destructive"
          }
          role={result.ok ? "status" : "alert"}
          data-ocid={
            result.ok
              ? `admin.creator_payouts.success_state.${index}`
              : `admin.creator_payouts.error_state.${index}`
          }
        >
          {result.ok ? (
            <CheckCircle2
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
          ) : null}
          {result.text}
        </p>
      ) : null}
    </li>
  );
}
