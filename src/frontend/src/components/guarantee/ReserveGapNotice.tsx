import { useReserveCoverage } from "../../hooks/useGuarantee";
import { useDict, useLanguage } from "../../i18n/core";
import { GUARANTEE_TEXT } from "../../i18n/pages/guarantee";
import { formatUsdValue } from "../../lib/guarantee";
import { PAY_TOKEN_ORDER, payTokenSymbol } from "../../lib/token";

interface ReserveGapNoticeProps {
  ocid: string;
}

/**
 * Informational notice shown when a cession pays less than 10,000 USD per
 * TTTI-T: the redemption value, the drop of each reserve token since its
 * entry, and the cause. Every figure comes from the contract
 * (getReserveCoverage). Never blocking: no checkbox, no extra step; renders
 * nothing when there is no gap or no token drop to explain it.
 */
export function ReserveGapNotice({ ocid }: ReserveGapNoticeProps) {
  const t = useDict(GUARANTEE_TEXT);
  const { lang } = useLanguage();
  const coverage = useReserveCoverage();

  const view = coverage.data;
  if (
    !view ||
    view.redemptionValuePerTtti === undefined ||
    view.redemptionGapPerTtti === undefined ||
    view.redemptionGapPerTtti === 0n ||
    view.dropUsdE8 === 0n
  ) {
    return null;
  }

  const drops = view.perToken
    .filter(
      (line) =>
        line.dropUsdE8 !== undefined &&
        line.dropUsdE8 > 0n &&
        line.rateUsdE8 !== undefined,
    )
    .sort(
      (a, b) =>
        PAY_TOKEN_ORDER.indexOf(a.token) - PAY_TOKEN_ORDER.indexOf(b.token),
    );

  return (
    <div
      className="callout-info flex flex-col gap-2 px-3 py-2 text-sm"
      data-ocid={ocid}
    >
      <p data-ocid={`${ocid}.value`}>
        {t.gapNoticeValue(
          formatUsdValue(view.redemptionValuePerTtti, lang),
          formatUsdValue(view.redemptionGapPerTtti, lang),
        )}
      </p>
      {drops.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground">{t.gapNoticeTokens}</p>
          <ul
            className="flex flex-col gap-0.5 font-mono text-xs tabular-nums"
            data-ocid={`${ocid}.tokens`}
          >
            {drops.map((line) => (
              <li key={line.token} data-ocid={`${ocid}.token.${line.token}`}>
                {t.gapNoticeToken(
                  payTokenSymbol(line.token),
                  formatUsdValue(line.avgEntryRateUsdE8, lang),
                  formatUsdValue(line.rateUsdE8, lang),
                  formatUsdValue(line.dropUsdE8, lang),
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p data-ocid={`${ocid}.cause`}>{t.gapNoticeCause}</p>
    </div>
  );
}
