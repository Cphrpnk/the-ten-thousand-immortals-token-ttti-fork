import { Link } from "@tanstack/react-router";
import { useState } from "react";
import type { LendableView, PositionLendingView } from "../backend";
import { BorrowCard } from "../components/loans/BorrowCard";
import { LoanMarketCard } from "../components/loans/LoanMarketCard";
import { LoanCard } from "../components/loans/LoanParts";
import { MyLoanCard } from "../components/loans/MyLoanCard";
import { Button } from "../components/ui/button";
import { useInternetIdentity } from "../hooks/useInternetIdentity";
import {
  useEngageLending,
  useLendLiquidity,
  useMyLoan,
  useStopLending,
} from "../hooks/useLoans";
import { LAYOUT_TEXT } from "../i18n/common/layout";
import { useDict, useLanguage } from "../i18n/core";
import { formatNumber } from "../i18n/core/lang";
import { LOANS_TEXT } from "../i18n/pages/loans";
import { formatTttiQuantity } from "../lib/guarantee";
import {
  formatMultiplier,
  loanEventText,
  loanFailureMessage,
} from "../lib/loans";

/** Lends a share of every free TTTI-T position the caller holds. */
function LendPoolsCard({ total }: { total: bigint }) {
  const t = useDict(LOANS_TEXT);
  const { lang } = useLanguage();
  const lend = useLendLiquidity();
  const [percent, setPercent] = useState(100);
  const [feedback, setFeedback] = useState<string | null>(null);
  const amount = (total * BigInt(percent)) / 100n;

  const submit = () => {
    setFeedback(null);
    lend.mutate(
      { poolId: null, fractionE6: BigInt(percent) * 10_000n },
      {
        onSuccess: (r) =>
          setFeedback(t.lendDoneAmount(formatTttiQuantity(r.lentTtti, lang))),
        onError: (failure) => setFeedback(loanFailureMessage(t, failure, lang)),
      },
    );
  };

  if (total === 0n) {
    return (
      <p
        className="text-sm text-muted-foreground"
        data-ocid="loans.lend.nothing"
      >
        {t.lendNothing}
      </p>
    );
  }

  return (
    <div
      className="flex flex-col gap-3 rounded-md border border-border bg-background/40 p-4"
      data-ocid="loans.lend.pools"
    >
      <p className="text-sm" data-ocid="loans.lend.available">
        {t.lendPoolsAvailable(formatTttiQuantity(total, lang))}
      </p>
      <div className="flex flex-wrap gap-2">
        {[25, 50, 75, 100].map((value) => (
          <Button
            key={value}
            type="button"
            size="sm"
            variant={percent === value ? "default" : "outline"}
            aria-pressed={percent === value}
            onClick={() => {
              setPercent(value);
              setFeedback(null);
            }}
            data-ocid={`loans.lend.percent_${value}`}
          >
            {value}%
          </Button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground tabular-nums">
        {t.lendPercentSummary(
          formatNumber(percent),
          formatTttiQuantity(amount, lang),
        )}
      </p>
      <Button
        type="button"
        className="min-h-11 self-start"
        onClick={submit}
        disabled={lend.isPending || amount === 0n}
        data-ocid="loans.lend.submit_button"
      >
        {t.lendSubmit(formatTttiQuantity(amount, lang))}
      </Button>
      {feedback && (
        <p
          className="text-sm text-muted-foreground"
          aria-live="polite"
          data-ocid="loans.lend.feedback"
        >
          {feedback}
        </p>
      )}
    </div>
  );
}

/** One lent position: its parts, its exit state, and the two lending actions. */
function LendingRow({ p }: { p: PositionLendingView }) {
  const t = useDict(LOANS_TEXT);
  const { lang } = useLanguage();
  const engage = useEngageLending();
  const stop = useStopLending();
  const [feedback, setFeedback] = useState<string | null>(null);
  const leaving = p.exitRank !== undefined;
  const canLend = leaving || p.unlentTtti > 0n;
  const canStop = !leaving && p.lentTtti > 0n;
  const busy = engage.isPending || stop.isPending;

  const runEngage = () => {
    setFeedback(null);
    engage.mutate(p.positionId, {
      onSuccess: () => setFeedback(leaving ? t.keepLendingDone : t.lendDone),
      onError: (failure) => setFeedback(loanFailureMessage(t, failure, lang)),
    });
  };

  const runStop = () => {
    setFeedback(null);
    stop.mutate(p.positionId, {
      onSuccess: (r) =>
        setFeedback(
          r.__kind__ === "stopped"
            ? t.stopLendingDone
            : t.stopLendingQueued(formatNumber(r.queued)),
        ),
      onError: (failure) => setFeedback(loanFailureMessage(t, failure, lang)),
    });
  };

  return (
    <li className="flex flex-col gap-1 border-b border-border pb-3 last:border-0 last:pb-0">
      <span className="font-medium">
        {t.positionLine(
          formatNumber(p.positionId),
          formatTttiQuantity(p.ttti, lang),
        )}
      </span>
      <span className="text-muted-foreground">
        {t.lendingMultiplier(formatMultiplier(p.multiplierBps, lang))}
        {" · "}
        {t.lendingPending(formatTttiQuantity(p.pending, lang))}
        {" · "}
        {t.lendingEarned(formatTttiQuantity(p.earnedTotal, lang))}
      </span>
      {p.unlentTtti > 0n && (
        <span className="text-muted-foreground">
          {t.lendingPartial(
            formatTttiQuantity(p.lentTtti, lang),
            formatTttiQuantity(p.unlentTtti, lang),
          )}
        </span>
      )}
      {p.withdrawTtti > 0n && (
        <span className="text-muted-foreground">
          {t.lendingWithdrawSoon(formatTttiQuantity(p.withdrawTtti, lang))}
        </span>
      )}
      {p.exitRank !== undefined && (
        <span>
          {p.exitWithdraws
            ? t.lendingWaiting(formatNumber(p.exitRank))
            : t.lendingStopping(formatNumber(p.exitRank))}
        </span>
      )}
      {(canLend || canStop) && (
        <div className="flex flex-wrap gap-2">
          {canLend && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={runEngage}
              disabled={busy}
              data-ocid={`loans.lend.engage_button.${p.positionId}`}
            >
              {leaving ? t.keepLendingButton : t.lendButton}
            </Button>
          )}
          {canStop && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={runStop}
              disabled={busy}
              data-ocid={`loans.lend.stop_button.${p.positionId}`}
            >
              {t.stopLendingButton}
            </Button>
          )}
        </div>
      )}
      {feedback && (
        <p
          className="text-sm text-muted-foreground"
          aria-live="polite"
          data-ocid={`loans.lend.feedback.${p.positionId}`}
        >
          {feedback}
        </p>
      )}
    </li>
  );
}

/** The caller's lending: free liquidity to lend, then each lent position. */
function LendingSummary({
  positions,
  lendable,
}: {
  positions: ReadonlyArray<PositionLendingView>;
  lendable: ReadonlyArray<LendableView>;
}) {
  const t = useDict(LOANS_TEXT);
  const free = lendable.reduce((sum, p) => sum + p.lendableTtti, 0n);
  return (
    <LoanCard title={t.lendTitle} ocid="loans.lend.card">
      <p className="text-sm text-muted-foreground">{t.lendIntro}</p>
      <LendPoolsCard total={free} />
      {positions.length === 0 ? (
        <p className="text-sm" data-ocid="loans.lend.empty_state">
          {t.noLentPositions}
        </p>
      ) : (
        <ul className="flex flex-col gap-3 text-sm" data-ocid="loans.lend.list">
          {positions.map((p) => (
            <LendingRow key={p.positionId.toString()} p={p} />
          ))}
        </ul>
      )}
      <Button
        asChild
        variant="outline"
        className="min-h-11 self-start"
        data-ocid="loans.lend.pools_link"
      >
        <Link to="/pools">{t.lendOpenPools}</Link>
      </Button>
    </LoanCard>
  );
}

/** Loans: borrow against TTTI-T in one gesture, repay by share, see what you lend. */
export function LoansPage() {
  const t = useDict(LOANS_TEXT);
  const layout = useDict(LAYOUT_TEXT);
  const { lang } = useLanguage();
  const { identity, login, loginStatus } = useInternetIdentity();
  const principal = identity?.getPrincipal();
  const owner = principal && !principal.isAnonymous() ? principal : undefined;
  const mine = useMyLoan();

  return (
    <div
      className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-8 px-4 py-10 md:py-14"
      data-ocid="loans.page"
    >
      <header className="flex flex-col gap-3">
        <h1 className="font-display text-4xl uppercase tracking-[0.25em] md:text-5xl">
          {t.title}
        </h1>
        <p className="max-w-2xl text-lg" data-ocid="loans.summary">
          {t.summary}
        </p>
      </header>

      <LoanMarketCard />

      {!owner ? (
        <div
          className="flex flex-col items-start gap-4 rounded-lg border border-border bg-card p-6"
          data-ocid="loans.signin_state"
        >
          <p className="text-sm text-muted-foreground">{t.signInPrompt}</p>
          <Button
            type="button"
            onClick={() => login()}
            disabled={loginStatus === "logging-in"}
            className="min-h-11"
            data-ocid="loans.signin_button"
          >
            {layout.signIn}
          </Button>
        </div>
      ) : mine.data ? (
        <>
          <MyLoanCard owner={owner} loan={mine.data.loan} />
          <BorrowCard
            owner={owner}
            maxBorrowUsdE8={mine.data.maxBorrowUsdE8}
            closed={mine.data.market.unavailable !== undefined}
          />
          <LendingSummary
            positions={mine.data.positions}
            lendable={mine.data.lendable}
          />
          {mine.data.events.length > 0 && (
            <LoanCard title={t.historyTitle} ocid="loans.history.card">
              <ul
                className="flex flex-col gap-2 text-sm"
                data-ocid="loans.history.list"
              >
                {mine.data.events.map((e) => (
                  <li
                    key={e.n.toString()}
                    className="flex flex-wrap justify-between gap-2 border-b border-border pb-2 last:border-0"
                  >
                    <span>{loanEventText(t, e, lang)}</span>
                    <span className="text-muted-foreground">
                      {new Date(Number(e.at / 1_000_000n)).toLocaleString(
                        lang,
                        { dateStyle: "medium", timeStyle: "short" },
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </LoanCard>
          )}
        </>
      ) : null}

      <details
        className="rounded-lg border border-border bg-card p-5 text-sm"
        data-ocid="loans.rules"
      >
        <summary className="cursor-pointer font-medium">{t.howTitle}</summary>
        <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 text-muted-foreground">
          <li>{t.ruleValue}</li>
          <li>{t.ruleLimits}</li>
          <li>{t.rulePayment}</li>
          <li>{t.ruleInterest}</li>
          <li>{t.ruleLenders}</li>
          <li>{t.ruleExit}</li>
        </ul>
      </details>
    </div>
  );
}
