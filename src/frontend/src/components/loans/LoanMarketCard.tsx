import { RefreshCw } from "lucide-react";
import { useFxFormat } from "../../hooks/useFxRates";
import { useLoanMarket } from "../../hooks/useLoans";
import { useDict, useLanguage } from "../../i18n/core";
import { LOANS_TEXT } from "../../i18n/pages/loans";
import { closedReasonText, formatRatio } from "../../lib/loans";
import { Button } from "../ui/button";
import { Skeleton } from "../ui/skeleton";
import { Stat } from "./LoanParts";

/** The three figures a borrower or a lender needs, and why borrowing is closed. */
export function LoanMarketCard() {
  const t = useDict(LOANS_TEXT);
  const { lang } = useLanguage();
  const market = useLoanMarket();
  const { formatUnitPrice } = useFxFormat();

  if (market.isPending) {
    return (
      <div aria-label={t.marketLoading} data-ocid="loans.market.loading_state">
        <Skeleton className="h-20 w-full" />
      </div>
    );
  }
  if (market.isError) {
    return (
      <div
        className="callout-danger flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
        data-ocid="loans.market.error_state"
      >
        <span>{t.marketLoadError}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void market.refetch()}
          className="min-h-11 sm:min-h-9"
          data-ocid="loans.market.retry_button"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          {t.retryButton}
        </Button>
      </div>
    );
  }
  const m = market.data;
  return (
    <section
      className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5"
      data-ocid="loans.market.card"
    >
      {m.unavailable !== undefined && (
        <p
          className="callout-warning px-4 py-3 text-sm"
          data-ocid="loans.market.closed"
        >
          {t.closedNotice(closedReasonText(t, m.unavailable))}
        </p>
      )}
      <dl className="grid grid-cols-1 gap-5 sm:grid-cols-3">
        <Stat
          label={t.collateralValueLabel}
          ocid="loans.market.collateral_value"
          accent
        >
          {m.collateralValueUsdE8 === undefined
            ? t.noValue
            : formatUnitPrice(m.collateralValueUsdE8)}
        </Stat>
        <Stat label={t.rateLabel} ocid="loans.market.rate">
          {formatRatio(m.rateBps, lang)}
        </Stat>
        <Stat label={t.useLabel} ocid="loans.market.use">
          {formatRatio(m.utilizationBps, lang)}
        </Stat>
      </dl>
    </section>
  );
}
