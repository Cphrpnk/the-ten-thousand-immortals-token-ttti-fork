import type { ReactNode } from "react";
import type { PayToken, RedeemQuote } from "../../backend";
import { useFxFormat } from "../../hooks/useFxRates";
import { useDict, useLanguage } from "../../i18n/core";
import { GUARANTEE_TEXT } from "../../i18n/pages/guarantee";
import { formatTttiQuantity } from "../../lib/guarantee";
import {
  PAY_TOKEN_ORDER,
  formatPayAmount,
  payTokenSymbol,
} from "../../lib/token";

function Line({
  label,
  ocid,
  children,
}: {
  label: string;
  ocid: string;
  children: ReactNode;
}) {
  return (
    <div
      className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2 text-sm"
      data-ocid={ocid}
    >
      <dt className="min-w-0 text-muted-foreground">{label}</dt>
      <dd className="flex flex-col items-end font-mono tabular-nums">
        {children}
      </dd>
    </div>
  );
}

const byTokenOrder = (a: { token: PayToken }, b: { token: PayToken }) =>
  PAY_TOKEN_ORDER.indexOf(a.token) - PAY_TOKEN_ORDER.indexOf(b.token);

/**
 * Rows of a redemption quote: TTTI-T fee taken from x, then per reserve token
 * the gross amount, its ledger fee and the net received, then the parts left
 * aside. All values come from the backend quote.
 */
export function RedeemPayoutLines({
  quote,
  ocid,
}: {
  quote: RedeemQuote;
  ocid: string;
}) {
  const t = useDict(GUARANTEE_TEXT);
  const { lang } = useLanguage();
  const { formatValue } = useFxFormat();
  const payouts = [...quote.payouts].sort(byTokenOrder);
  const leftAside = [...quote.leftAside].sort(byTokenOrder);

  return (
    <>
      <Line label={t.previewTttiFee} ocid={`${ocid}.row.ttti_fee`}>
        <span>{formatTttiQuantity(quote.tttiTransferFee, lang)}</span>
      </Line>
      <Line label={t.previewTttiNet} ocid={`${ocid}.row.ttti_net`}>
        <span>{formatTttiQuantity(quote.tttiNetAmount, lang)}</span>
      </Line>
      {payouts.map((line) => (
        <Line
          key={line.token}
          label={t.previewPaidIn(payTokenSymbol(line.token))}
          ocid={`${ocid}.row.${line.token}`}
        >
          <span className="text-xs text-muted-foreground">
            {t.previewGross} {formatPayAmount(line.amount, line.token, lang)}
          </span>
          <span className="text-xs text-muted-foreground">
            {t.previewFee} − {formatPayAmount(line.ledgerFee, line.token, lang)}
          </span>
          <span>
            {t.previewReceived}{" "}
            {formatPayAmount(line.netAmount, line.token, lang)}
          </span>
          <span className="text-xs text-muted-foreground">
            ≈ {formatValue(line.netValueUsdE8)}
          </span>
        </Line>
      ))}
      {leftAside.map((line) => (
        <Line
          key={`aside-${line.token}`}
          label={t.previewLeftAside(payTokenSymbol(line.token))}
          ocid={`${ocid}.row.left_aside.${line.token}`}
        >
          <span>{formatPayAmount(line.amount, line.token, lang)}</span>
          <span className="text-xs text-muted-foreground">
            {t.leftAsideNote}
          </span>
        </Line>
      ))}
    </>
  );
}
