import { RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { useFxFormat } from "../../hooks/useFxRates";
import { useReserveCoverage } from "../../hooks/useGuarantee";
import { useDict, useLanguage } from "../../i18n/core";
import { GUARANTEE_TEXT } from "../../i18n/pages/guarantee";
import {
  formatCoverageIndex,
  formatTokenQuantity,
  formatTttiQuantity,
  formatUsdValue,
} from "../../lib/guarantee";
import { PAY_TOKEN_ORDER, payTokenSymbol } from "../../lib/token";
import { Button } from "../ui/button";
import { Skeleton } from "../ui/skeleton";

function Stat({
  label,
  ocid,
  accent = false,
  children,
}: {
  label: string;
  ocid: string;
  accent?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-xs uppercase tracking-wider text-muted-foreground">
        {label}
      </dt>
      <dd
        className={`break-words font-mono text-lg tabular-nums ${accent ? "text-primary" : ""}`}
        data-ocid={ocid}
      >
        {children}
      </dd>
    </div>
  );
}

/**
 * Public view of the Guarantee reserve: coverage index as the reserve status,
 * book value at entry rates, market value, redemption value per TTTI-T,
 * per-token composition and circulation. All figures come from the contract.
 */
export function ReserveSummary() {
  const t = useDict(GUARANTEE_TEXT);
  const { lang } = useLanguage();
  const coverage = useReserveCoverage();
  const { formatValue } = useFxFormat();

  if (coverage.isPending) {
    return (
      <div
        className="flex flex-col gap-3"
        aria-label={t.reserveLoading}
        data-ocid="guarantee.reserve.loading_state"
      >
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (coverage.isError) {
    return (
      <div
        className="callout-danger flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
        data-ocid="guarantee.reserve.error_state"
      >
        <span>{t.reserveLoadError}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void coverage.refetch()}
          className="min-h-11 sm:min-h-9"
          data-ocid="guarantee.reserve.retry_button"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          {t.retryButton}
        </Button>
      </div>
    );
  }

  const view = coverage.data;
  const lines = [...view.perToken].sort(
    (a, b) =>
      PAY_TOKEN_ORDER.indexOf(a.token) - PAY_TOKEN_ORDER.indexOf(b.token),
  );

  return (
    <section
      className="flex flex-col gap-6 rounded-lg border border-border bg-card p-5 md:p-6"
      aria-labelledby="guarantee-reserve-title"
      data-ocid="guarantee.reserve.card"
    >
      <h2
        id="guarantee-reserve-title"
        className="font-display text-xl tracking-wide md:text-2xl"
      >
        {t.reserveTitle}
      </h2>

      <div
        className="flex flex-col gap-4"
        data-ocid="guarantee.reserve.coverage.panel"
      >
        <h3 className="text-sm uppercase tracking-wider text-muted-foreground">
          {t.coverageStatusTitle}
        </h3>
        <dl className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Stat
            label={t.coverageIndexLabel}
            ocid="guarantee.reserve.coverage_index"
            accent
          >
            {view.coverageBps === undefined ? (
              <span className="font-sans text-base">{t.coverageIndexNone}</span>
            ) : (
              formatCoverageIndex(view.coverageBps, lang)
            )}
          </Stat>
          <Stat
            label={t.redemptionValueLabel}
            ocid="guarantee.reserve.redemption_value"
          >
            {view.redemptionValuePerTtti === undefined ? (
              <span className="font-sans text-base">
                {t.redemptionValueNone}
              </span>
            ) : (
              formatUsdValue(view.redemptionValuePerTtti, lang)
            )}
          </Stat>
          <Stat label={t.bookValueLabel} ocid="guarantee.reserve.book_value">
            {formatUsdValue(view.bookValueUsdE8, lang)}
          </Stat>
          <Stat
            label={t.marketValueLabel}
            ocid="guarantee.reserve.market_value"
          >
            {formatUsdValue(view.marketValueUsdE8, lang)}
          </Stat>
        </dl>
      </div>

      <dl className="grid grid-cols-1 gap-5 border-t border-border pt-5 sm:grid-cols-2">
        <Stat label={t.circulationLabel} ocid="guarantee.reserve.circulation">
          {formatTttiQuantity(view.circulationOutside, lang)}
        </Stat>
        <Stat label={t.requiredLabel} ocid="guarantee.reserve.required">
          {formatUsdValue(view.requiredUsdE8, lang)}
        </Stat>
        {lines.map((line) => (
          <Stat
            key={line.token}
            label={t.reserveTokenLabel(payTokenSymbol(line.token))}
            ocid={`guarantee.reserve.${line.token}`}
          >
            {formatValue(line.marketValueUsdE8 ?? null)}
            <span className="block text-xs text-muted-foreground">
              {formatTokenQuantity(line.units, line.token, lang)}
              {line.rateUsdE8 === undefined && (
                <> · {t.reserveRateMissing(payTokenSymbol(line.token))}</>
              )}
            </span>
          </Stat>
        ))}
      </dl>

      <div
        className="flex flex-col gap-2 text-sm text-muted-foreground"
        data-ocid="guarantee.reserve.coverage_explain"
      >
        <p>{t.coverageExplain}</p>
        <p>{t.coverageExplainEntryRate}</p>
        <p>{t.coverageExplainRedemption}</p>
      </div>
    </section>
  );
}
