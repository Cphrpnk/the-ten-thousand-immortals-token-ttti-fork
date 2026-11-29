import { usableBtcUsdE8, useEthUsdRate } from "../../hooks/useWallet";
import { useDict, useLanguage } from "../../i18n/core/dict";
import { BUY_ERC20_TEXT } from "../../i18n/pages/buy";
import { formatUnitPrice } from "../wallet/valuation";

/** Stored ETH/USD rate as one factual line; a missing or expired rate is stated. */
export function EthRateLine({ ocid }: { ocid: string }) {
  const t = useDict(BUY_ERC20_TEXT);
  const { lang } = useLanguage();
  const rate = useEthUsdRate();
  const usdE8 = usableBtcUsdE8(rate.data, Date.now());

  if (rate.isLoading) return null;
  return (
    <div
      className="flex flex-col gap-1 rounded-md border border-border bg-background/60 px-3 py-2.5 text-sm"
      data-ocid={ocid}
    >
      <p className="text-xs uppercase tracking-wider text-muted-foreground">
        {t.ethRateTitle}
      </p>
      {usdE8 !== null ? (
        <p className="font-mono tabular-nums text-foreground">
          {t.ethRateValue(formatUnitPrice(usdE8, lang))}
        </p>
      ) : (
        <p className="text-muted-foreground">{t.ethRateMissing}</p>
      )}
    </div>
  );
}
