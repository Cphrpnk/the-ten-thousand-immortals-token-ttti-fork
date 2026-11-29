import type { Principal } from "@icp-sdk/core/principal";
import type { LoanView, RepayResult } from "../../backend";
import { useFxFormat } from "../../hooks/useFxRates";
import { useLoanActions } from "../../hooks/useLoans";
import { useDict, useLanguage } from "../../i18n/core";
import type { Lang } from "../../i18n/core";
import { LOANS_TEXT } from "../../i18n/pages/loans";
import type en from "../../i18n/split/loans/en";
import { formatTttiQuantity } from "../../lib/guarantee";
import {
  BORROW_LTV_BPS,
  FRACTION_ALL,
  LIQUIDATION_LTV_BPS,
  formatRatio,
  formatTokenAmounts,
} from "../../lib/loans";
import { Button } from "../ui/button";
import { LoanCard, LoanDoneNotice, LoanErrorNotice, Stat } from "./LoanParts";

/** Bar of the debt / collateral value ratio, with the 80 % and 90 % marks. */
function RatioBar({ bps }: { bps: bigint | undefined }) {
  const value = bps === undefined ? 0 : Math.min(100, Number(bps) / 100);
  const danger = bps !== undefined && bps >= BORROW_LTV_BPS;
  return (
    <div
      className="relative h-3 w-full overflow-hidden rounded-full bg-secondary"
      aria-hidden="true"
    >
      <div
        className={`h-full ${danger ? "bg-destructive" : "bg-primary"}`}
        style={{ width: `${value}%` }}
      />
      <div
        className="absolute inset-y-0 w-px bg-foreground/60"
        style={{ left: `${Number(BORROW_LTV_BPS) / 100}%` }}
      />
      <div
        className="absolute inset-y-0 w-px bg-destructive"
        style={{ left: `${Number(LIQUIDATION_LTV_BPS) / 100}%` }}
      />
    </div>
  );
}

const SHARES: ReadonlyArray<[string, bigint]> = [
  ["25 %", 250_000n],
  ["50 %", 500_000n],
];

type LoansText = typeof en;

function repayText(
  t: LoansText,
  r: RepayResult,
  lang: Lang,
  formatValue: (v: bigint) => string,
): string {
  const parts: string[] = [];
  if (r.closed) {
    parts.push(t.repayClosed(formatTttiQuantity(r.collateralReturned, lang)));
  } else {
    parts.push(t.repayDone(formatValue(r.repaidUsdE8)));
    if (r.collateralReturned > 0n)
      parts.push(
        t.repayReturned(formatTttiQuantity(r.collateralReturned, lang)),
      );
  }
  for (const line of r.lines) {
    if (line.outcome.__kind__ === "failed")
      parts.push(t.errTransfer(line.outcome.failed));
  }
  return parts.join(" ");
}

/**
 * The caller's loan: figures and repayment by share, each in one gesture.
 * Stays mounted after the loan closes so the confirmation is shown.
 */
export function MyLoanCard({
  owner,
  loan,
}: { owner: Principal; loan: LoanView | undefined }) {
  const t = useDict(LOANS_TEXT);
  const { lang } = useLanguage();
  const { formatValue, formatUnitPrice } = useFxFormat();
  const flow = useLoanActions(owner);
  const busy = flow.phase !== "idle";

  const done =
    flow.result?.kind === "repay"
      ? repayText(t, flow.result.value, lang, formatValue)
      : null;

  if (!loan) {
    if (!done && !flow.error) return null;
    return (
      <LoanCard title={t.myLoanTitle} ocid="loans.my_loan.card">
        <LoanErrorNotice error={flow.error} ocid="loans.my_loan.error" />
        <LoanDoneNotice text={done} ocid="loans.my_loan.done" />
      </LoanCard>
    );
  }

  const hasDebt = loan.debtShares > 0n;

  return (
    <LoanCard title={t.myLoanTitle} ocid="loans.my_loan.card">
      <dl className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <Stat label={t.debtLabel} ocid="loans.my_loan.debt" accent>
          {formatValue(loan.debtUsdE8)}
        </Stat>
        <Stat label={t.collateralLabel} ocid="loans.my_loan.collateral">
          {formatTttiQuantity(loan.collateral, lang)}
        </Stat>
        <Stat label={t.ratioLabel} ocid="loans.my_loan.ratio">
          <span className="flex flex-col gap-2">
            <span>{formatRatio(loan.ratioBps, lang)}</span>
            <RatioBar bps={loan.ratioBps} />
            <span className="text-xs text-muted-foreground">{t.ratioHint}</span>
          </span>
        </Stat>
        <Stat label={t.liquidationLabel} ocid="loans.my_loan.liquidation">
          {!hasDebt
            ? t.noValue
            : loan.liquidationPriceUsdE8 !== undefined
              ? t.liquidationAtPrice(
                  formatUnitPrice(loan.liquidationPriceUsdE8),
                )
              : loan.liquidationDebtUsdE8 !== undefined
                ? t.liquidationAtDebt(formatValue(loan.liquidationDebtUsdE8))
                : t.noValue}
        </Stat>
        <Stat label={t.rateLabel} ocid="loans.my_loan.rate">
          {formatRatio(loan.rateBps, lang)}
        </Stat>
        <Stat label={t.interestPaidLabel} ocid="loans.my_loan.interest_paid">
          {`${formatTttiQuantity(loan.interestPaidTtti, lang)} · ${formatValue(loan.interestPaidUsdE8)}`}
        </Stat>
      </dl>

      {hasDebt && (
        <div className="flex flex-col gap-3" data-ocid="loans.repay.panel">
          <h3 className="text-sm uppercase tracking-wider text-muted-foreground">
            {t.repayTitle}
          </h3>
          <div className="flex flex-wrap gap-2">
            {SHARES.map(([label, fraction]) => (
              <Button
                key={label}
                type="button"
                variant="outline"
                disabled={busy || !flow.ready}
                onClick={() => void flow.repay(fraction)}
                className="min-h-11"
                data-ocid={`loans.repay.share_${fraction}`}
              >
                {t.repayShare(label)}
              </Button>
            ))}
            <Button
              type="button"
              disabled={busy || !flow.ready}
              onClick={() => void flow.repay(FRACTION_ALL)}
              className="min-h-11"
              data-ocid="loans.repay.all_button"
            >
              {busy
                ? flow.phase === "approving"
                  ? t.approving
                  : t.sending
                : t.repayAll}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {t.repayNote(formatTokenAmounts(loan.repayAll, lang))}
          </p>
        </div>
      )}

      <LoanErrorNotice error={flow.error} ocid="loans.my_loan.error" />
      <LoanDoneNotice text={done} ocid="loans.my_loan.done" />
    </LoanCard>
  );
}
