import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import type { FxRatesView } from "../backend";
import { NO_VALUE } from "../components/wallet/valuation";
import {
  type Currency,
  ZERO_DECIMAL_CURRENCIES,
  useCurrency,
} from "../i18n/core/currency";
import { type Lang, toIntlLocale, useLanguage } from "../i18n/core/index";
import { PRICE_SCALE } from "../lib/token";
import { useActor } from "./useActor";

/** Rates are published hourly by the contract; re-read about every hour. */
const FX_REFETCH_MS = 60 * 60 * 1000;

/** Public ECB-based rates per 1 EUR (rateE8), read from the backend. */
export function useFxRatesView() {
  const { actor, isFetching } = useActor();
  return useQuery<FxRatesView>({
    queryKey: ["fxRates"],
    queryFn: async () => {
      if (!actor) throw new Error("Actor not available");
      return actor.getFxRates();
    },
    enabled: !!actor && !isFetching,
    staleTime: FX_REFETCH_MS,
    refetchInterval: FX_REFETCH_MS,
    refetchOnMount: true,
  });
}

/** Converts USD amounts to the selected display currency. */
export interface FxConverter {
  /** Selected display currency. */
  currency: Currency;
  /**
   * `usdE8` (USD scaled by 10^8) in the selected currency, also scaled by 10^8:
   * amount x rateE8(currency) / rateE8(USD). Null when a rate is missing;
   * USD needs no rate. Never uses a fallback rate.
   */
  convertUsdE8: (usdE8: bigint) => bigint | null;
}

function positiveRate(view: FxRatesView | undefined, code: string) {
  const rate = view?.rates.find((entry) => entry.code === code)?.rateE8;
  return rate !== undefined && rate > 0n ? rate : null;
}

/** Converter for the selected currency, from the stored per-EUR rates. */
export function useFxRates(): FxConverter {
  const { currency } = useCurrency();
  const { data } = useFxRatesView();
  return useMemo(() => {
    if (currency === "USD") {
      return { currency, convertUsdE8: (usdE8: bigint) => usdE8 };
    }
    const target = positiveRate(data, currency);
    const usd = positiveRate(data, "USD");
    return {
      currency,
      convertUsdE8: (usdE8: bigint) =>
        target === null || usd === null ? null : (usdE8 * target) / usd,
    };
  }, [currency, data]);
}

/** Currency text for a value scaled by 10^8, in the locale of `lang`. */
export function formatCurrencyE8(
  valueE8: bigint,
  currency: Currency,
  maxFractionDigits: number,
  lang: Lang,
): string {
  const zeroDecimals = ZERO_DECIMAL_CURRENCIES.includes(currency);
  return new Intl.NumberFormat(toIntlLocale(lang), {
    style: "currency",
    currency,
    // The USD look is unchanged ("$"); other codes keep a distinguishing symbol.
    currencyDisplay: currency === "USD" ? "narrowSymbol" : "symbol",
    minimumFractionDigits: zeroDecimals ? 0 : 2,
    maximumFractionDigits: zeroDecimals ? 0 : maxFractionDigits,
  }).format(Number(valueE8) / Number(PRICE_SCALE));
}

/** Equivalent of `usdE8` in the selected currency; a dash when unavailable. */
export function formatFxValue(
  fx: FxConverter,
  usdE8: bigint | null,
  lang: Lang,
): string {
  if (usdE8 === null) return NO_VALUE;
  const value = fx.convertUsdE8(usdE8);
  if (value === null) return NO_VALUE;
  // Under one cent, keep four decimals so the value does not read as 0.00.
  const tiny = value !== 0n && value < 1_000_000n && value > -1_000_000n;
  return formatCurrencyE8(value, fx.currency, tiny ? 4 : 2, lang);
}

/** Unit price in the selected currency: 2 decimals from 1 unit, 4 below. */
export function formatFxUnitPrice(
  fx: FxConverter,
  usdE8: bigint | null,
  lang: Lang,
): string {
  if (usdE8 === null) return NO_VALUE;
  const value = fx.convertUsdE8(usdE8);
  if (value === null) return NO_VALUE;
  return formatCurrencyE8(
    value,
    fx.currency,
    value >= PRICE_SCALE ? 2 : 4,
    lang,
  );
}

/** Formatters bound to the selected currency and the active language. */
export function useFxFormat(): {
  formatValue: (usdE8: bigint | null) => string;
  formatUnitPrice: (usdE8: bigint | null) => string;
} {
  const fx = useFxRates();
  const { lang } = useLanguage();
  const formatValue = useCallback(
    (usdE8: bigint | null) => formatFxValue(fx, usdE8, lang),
    [fx, lang],
  );
  const formatUnitPrice = useCallback(
    (usdE8: bigint | null) => formatFxUnitPrice(fx, usdE8, lang),
    [fx, lang],
  );
  return { formatValue, formatUnitPrice };
}
