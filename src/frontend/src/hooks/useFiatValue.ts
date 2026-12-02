import { useMemo } from "react";
import { PayToken } from "../backend";
import { NO_VALUE, usdValueE8 } from "../components/wallet/valuation";
import { type Lang, useLanguage } from "../i18n/core";
import {
  IS_DECIMALS,
  PAY_TOKENS,
  PRICE_SCALE,
  TTTI_DECIMALS,
} from "../lib/token";
import { type FxConverter, formatFxValue, useFxRates } from "./useFxRates";
import { useV24Valuation } from "./useV24";

export { NO_VALUE };

/** Token whose amount can be shown in USD: ICP, ckBTC, ckETH, ckUSDC, ckUSDT, TTI, or IS. */
export type FiatToken = PayToken | "ttti" | "is";

/** USD unit prices (usdE8 per whole token) of the supported tokens. */
export interface FiatRates {
  /** usdE8 per whole token; null while the rate is missing or expired. */
  usdE8PerToken: (token: FiatToken) => bigint | null;
  /** Converter from USD to the selected display currency. */
  fx: FxConverter;
}

/** Result of {@link useFiatValue}. */
export interface FiatValue {
  /** USD value scaled by 10^8; null when the rate or the amount is missing. */
  usdE8: bigint | null;
  /** Equivalent text in the selected currency and active language, or a dash. */
  text: string;
}

/** Decimals of the ledger unit of `token`. */
function decimalsOf(token: FiatToken): number {
  if (token === "ttti") return TTTI_DECIMALS;
  if (token === "is") return IS_DECIMALS;
  return PAY_TOKENS[token].decimals;
}

/**
 * Current USD unit prices of every supported v2.4 token (TTI, IS, ICP, ckBTC,
 * ckETH, ckUSDC, ckUSDT) from dex-core / reserve-core / xrc-mock.
 */
export function useFiatRates(): FiatRates {
  const { data: valuation } = useV24Valuation();
  const fx = useFxRates();

  return useMemo(
    () => ({
      usdE8PerToken: (token: FiatToken) => {
        const rates = valuation?.ratesByAsset;
        switch (token) {
          case "ttti":
            return rates?.TTI ?? null;
          case "is":
            return rates?.IS ?? null;
          case PayToken.icp:
            return rates?.ICP ?? null;
          case PayToken.ckbtc:
            return rates?.ckBTC ?? null;
          case PayToken.cketh:
            return rates?.ckETH ?? null;
          case PayToken.ckusdc:
            return rates?.ckUSDC ?? PRICE_SCALE;
          case PayToken.ckusdt:
            return rates?.ckUSDT ?? PRICE_SCALE;
        }
      },
      fx,
    }),
    [valuation, fx],
  );
}

/** USD value (usdE8) of `amount` base units of `token`; null when unknown. */
export function fiatUsdE8(
  rates: FiatRates,
  token: FiatToken,
  amount: bigint | null | undefined,
): bigint | null {
  if (amount === null || amount === undefined) return null;
  const rate = rates.usdE8PerToken(token);
  if (rate === null || rate <= 0n) return null;
  return usdValueE8(amount, decimalsOf(token), rate);
}

/**
 * Plain-text equivalent of `amount` base units of `token` in the selected
 * currency, in `lang`'s number format; a dash when a rate or the amount is
 * missing.
 */
export function formatFiatText(
  rates: FiatRates,
  token: FiatToken,
  amount: bigint | null | undefined,
  lang: Lang,
): string {
  return formatFxValue(rates.fx, fiatUsdE8(rates, token, amount), lang);
}

/**
 * Equivalent in the selected currency of `amount` (raw base units, using the token's decimals) in
 * the active language. Same text as {@link formatFiatText}.
 */
export function useFiatValue(
  token: FiatToken,
  amount: bigint | null | undefined,
): FiatValue {
  const rates = useFiatRates();
  const { lang } = useLanguage();
  return useMemo(
    () => ({
      usdE8: fiatUsdE8(rates, token, amount),
      text: formatFiatText(rates, token, amount, lang),
    }),
    [rates, token, amount, lang],
  );
}
