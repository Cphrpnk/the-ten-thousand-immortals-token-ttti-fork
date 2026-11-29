import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import {
  PoolKind,
  PoolStatus,
  type PoolView,
  type PositionView,
} from "../../backend";
import { useRemoveLiquidityToWallet } from "../../hooks/useDex";
import {
  useEngageLending,
  usePositionLending,
  useStopLending,
} from "../../hooks/useLoans";
import { useDict, useLanguage } from "../../i18n/core";
import { formatNumber } from "../../i18n/core/lang";
import { DEX_TEXT } from "../../i18n/pages/dex";
import { LOANS_TEXT } from "../../i18n/pages/loans";
import { formatTttiQuantity } from "../../lib/guarantee";
import { formatMultiplier, loanFailureMessage } from "../../lib/loans";
import { Button } from "../ui/button";
import { DexTokenAmount, useDexUnitsText } from "./DexFiat";
import { formatDexDate } from "./dexFormat";
import {
  formatRemainingTime,
  removeLiquidityErrorText,
  removeToWalletText,
} from "./liquidityFormat";
import { EstimatedShareValue, removalBlocksLiquidity } from "./poolRowParts";

type Feedback = { tone: "info" | "danger"; text: string };

/**
 * One of the user's positions in a pool: amounts, lock, Withdraw, Extend lock
 * and, in a TTTI-T pool, Lend. Once its gel is over, a lent position can stop
 * lending (it stays in its pool) or be withdrawn; either waits until other
 * lent liquidity replaces it.
 */
export function MyPositionItem({
  position: p,
  pool,
  index,
  share,
  canExtend,
  onExtend,
}: {
  position: PositionView;
  pool: PoolView;
  index: number;
  share: Parameters<typeof EstimatedShareValue>[0]["share"];
  canExtend: boolean;
  onExtend: () => void;
}) {
  const t = useDict(DEX_TEXT);
  const loansText = useDict(LOANS_TEXT);
  const { lang } = useLanguage();
  const unitsText = useDexUnitsText();
  const queryClient = useQueryClient();
  const remove = useRemoveLiquidityToWallet();
  const engage = useEngageLending();
  const stop = useStopLending();
  const lending = usePositionLending(p.id);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const noLock = p.lockDurationNs === 0n;
  const busy = remove.isPending || engage.isPending || stop.isPending;
  const canLend =
    pool.kind === PoolKind.tttiPair && pool.status !== PoolStatus.removed;
  const leaving = lending?.exitRank !== undefined;

  const onLend = () => {
    setFeedback(null);
    engage.mutate(p.id, {
      onSuccess: () =>
        setFeedback({
          tone: "info",
          text: leaving ? loansText.keepLendingDone : loansText.lendDone,
        }),
      onError: (err) =>
        setFeedback({
          tone: "danger",
          text: loanFailureMessage(loansText, err, lang),
        }),
    });
  };
  const onStop = () => {
    setFeedback(null);
    stop.mutate(p.id, {
      onSuccess: (r) =>
        setFeedback({
          tone: "info",
          text:
            r.__kind__ === "stopped"
              ? loansText.stopLendingDone
              : loansText.stopLendingQueued(formatNumber(r.queued)),
        }),
      onError: (err) =>
        setFeedback({
          tone: "danger",
          text: loanFailureMessage(loansText, err, lang),
        }),
    });
  };
  const extendAllowed = canExtend && !removalBlocksLiquidity(pool);

  const onWithdraw = () => {
    setFeedback(null);
    remove.mutate(p.id, {
      onSuccess: (outcome) =>
        setFeedback(
          outcome.__kind__ === "ok"
            ? {
                tone: "info",
                text: removeToWalletText(
                  t,
                  outcome.ok,
                  (amount) => unitsText(amount, pool.token0),
                  (amount) => unitsText(amount, pool.token1),
                ),
              }
            : {
                // A lent position waiting for its relief is not a failure.
                tone:
                  outcome.err.__kind__ === "awaitingRelay" ? "info" : "danger",
                text: removeLiquidityErrorText(t, outcome.err, lang),
              },
        ),
      onError: (err) =>
        setFeedback({ tone: "danger", text: t.errCall(err.message) }),
      onSettled: () =>
        void queryClient.invalidateQueries({ queryKey: ["myLoan"] }),
    });
  };

  return (
    <li
      className="flex flex-col gap-3 border-t border-border py-4 text-sm first:border-t-0 first:pt-0"
      data-ocid={`pools.my_positions.item.${index}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium">
          {t.positionLabel(formatNumber(p.id))}
        </span>
        <span className="flex flex-wrap gap-2">
          {lending && (
            <span
              className="rounded-full border border-primary px-2 py-0.5 text-xs text-primary"
              data-ocid={`pools.my_positions.lending_badge.${index}`}
            >
              {loansText.lendingBadge}
            </span>
          )}
          {p.isCreator && (
            <span className="rounded-full border border-gold-strong px-2 py-0.5 text-xs text-primary">
              {t.creatorBadge}
            </span>
          )}
        </span>
      </div>
      <dl className="grid gap-1 tabular-nums">
        <div>
          <dt className="inline text-muted-foreground">{t.colAmounts}: </dt>
          <dd className="inline">
            <DexTokenAmount amount={p.amount0} token={pool.token0} /> ·{" "}
            <DexTokenAmount amount={p.amount1} token={pool.token1} />
          </dd>
        </div>
        <div>
          <dt className="inline text-muted-foreground">
            {t.positionFeesCollected}:{" "}
          </dt>
          <dd className="inline">
            <DexTokenAmount amount={p.feesCollected0} token={pool.token0} /> ·{" "}
            <DexTokenAmount amount={p.feesCollected1} token={pool.token1} />
          </dd>
        </div>
        {!noLock && (
          <div>
            <dt className="inline text-muted-foreground">
              {t.positionTimeRemaining}:{" "}
            </dt>
            <dd className="inline">{formatRemainingTime(t, p.remainingNs)}</dd>
          </div>
        )}
        <div>
          <dt className="inline text-muted-foreground">
            {t.estimatedShareLabel}:{" "}
          </dt>
          <dd className="inline">
            <EstimatedShareValue
              share={share}
              pool={pool}
              ocid={`pools.my_positions.estimated_share.${index}`}
            />
          </dd>
        </div>
      </dl>
      {lending && (
        <div
          className="flex flex-col gap-1 text-xs text-muted-foreground"
          data-ocid={`pools.my_positions.lending.${index}`}
        >
          <span>
            {loansText.lendingMultiplier(
              formatMultiplier(lending.multiplierBps, lang),
            )}
          </span>
          <span>
            {loansText.lendingPending(
              formatTttiQuantity(lending.pending, lang),
            )}
          </span>
          <span>
            {loansText.lendingEarned(
              formatTttiQuantity(lending.earnedTotal, lang),
            )}
          </span>
          {lending.exitRank !== undefined && (
            <span className="text-foreground">
              {lending.exitWithdraws
                ? loansText.lendingWaiting(formatNumber(lending.exitRank))
                : loansText.lendingStopping(formatNumber(lending.exitRank))}
            </span>
          )}
        </div>
      )}
      {!leaving && (
        <p
          className="text-xs text-muted-foreground"
          data-ocid={`pools.my_positions.withdrawable.${index}`}
        >
          {p.withdrawable
            ? lending
              ? loansText.lendingExitHint
              : noLock
                ? t.lockNoneHint
                : `${t.unlockedLabel} · ${t.removedWithdrawOpen}`
            : t.lockedUntil(formatDexDate(p.unlockAt, lang))}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          onClick={onWithdraw}
          disabled={!p.withdrawable || busy}
          data-ocid={`pools.my_positions.withdraw_button.${index}`}
        >
          {busy && (
            <Loader2
              className="h-4 w-4 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          )}
          {busy ? t.withdrawingPosition : t.withdrawPosition}
        </Button>
        {canLend && (!lending || leaving) && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onLend}
            disabled={busy}
            title={loansText.lendHint}
            data-ocid={`pools.my_positions.lend_button.${index}`}
          >
            {leaving ? loansText.keepLendingButton : loansText.lendButton}
          </Button>
        )}
        {lending && !leaving && p.withdrawable && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onStop}
            disabled={busy}
            data-ocid={`pools.my_positions.stop_lending_button.${index}`}
          >
            {loansText.stopLendingButton}
          </Button>
        )}
        {extendAllowed && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onExtend}
            disabled={busy}
            data-ocid={`pools.my_positions.extend_button.${index}`}
          >
            {t.extendLockButton}
          </Button>
        )}
      </div>
      {canLend && !lending && (
        <p className="text-xs text-muted-foreground">{loansText.lendHint}</p>
      )}
      {feedback && (
        <p
          aria-live="polite"
          className={`${feedback.tone === "info" ? "callout-info text-foreground" : "callout-danger"} px-3 py-2 text-sm break-words`}
          data-ocid={
            feedback.tone === "info"
              ? "pools.my_positions.success_state"
              : "pools.my_positions.error_state"
          }
        >
          {feedback.text}
        </p>
      )}
    </li>
  );
}
