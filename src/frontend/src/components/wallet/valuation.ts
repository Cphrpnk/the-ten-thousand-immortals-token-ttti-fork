import { useMemo } from "react";
import { PayToken } from "../../backend";
import type { FiatToken } from "../../hooks/useFiatValue";
import { useV24, useV24Valuation } from "../../hooks/useV24";
import type { Lang } from "../../i18n/core";
import {
  PAY_TOKENS,
  PAY_TOKEN_ORDER,
  PRICE_SCALE,
  formatUsdE8,
} from "../../lib/token";
import type { TokenDescriptor } from "../../lib/tokenRegistry";
import { isIsToken, isTttiToken } from "../../lib/ttti-token";
import {
  type V24RuntimeConfig,
  getCachedV24Config,
  resolveLedgerId,
} from "../../lib/v24";

/** Pay token whose ledger is `canisterId`; null for TTI, IS, or unknown ledgers. */
export function payTokenForLedger(
  canisterId: string,
  config?: V24RuntimeConfig | null,
): PayToken | null {
  const mainnet = PAY_TOKEN_ORDER.find(
    (token) => PAY_TOKENS[token].ledgerCanisterId === canisterId,
  );
  if (mainnet) return mainnet;

  const cfg = config ?? getCachedV24Config();
  if (!cfg) return null;
  if (canisterId === resolveLedgerId(cfg, "ICP")) return PayToken.icp;
  if (canisterId === resolveLedgerId(cfg, "ckBTC")) return PayToken.ckbtc;
  if (canisterId === resolveLedgerId(cfg, "ckUSDC")) return PayToken.ckusdc;
  if (canisterId === resolveLedgerId(cfg, "ckUSDT")) return PayToken.ckusdt;
  if (canisterId === resolveLedgerId(cfg, "ckETH")) return PayToken.cketh;
  return null;
}

/** Fiat token of a wallet token (pay token, TTI, or IS); null when unmapped. */
export function fiatTokenOfDescriptor(
  token: TokenDescriptor,
  config?: V24RuntimeConfig | null,
): FiatToken | null {
  if (isTttiToken(token)) return "ttti";
  if (isIsToken(token)) return "is";
  return payTokenForLedger(token.canisterId.toText(), config);
}

/**
 * Current TTI USD unit price (usdE8 per whole token):
 * DEX p_bar if available, otherwise Reserve redemption parity r_redeem / B.
 */
export function useConsolidatedTttiUsdE8(): bigint | null {
  const { data } = useV24Valuation();
  const rate = data?.ratesByAsset.TTI;
  return rate !== undefined && rate !== null && rate > 0n ? rate : null;
}

/** Current IS USD unit price (usdE8 per whole token): DEX v_is or Reserve v_is_reserve. */
export function useIsUsdE8(): bigint | null {
  const { data } = useV24Valuation();
  const rate = data?.ratesByAsset.IS;
  return rate !== undefined && rate !== null && rate > 0n ? rate : null;
}

/**
 * USD unit price (usdE8 per whole token) of each wallet token, keyed by
 * ledger canister ID; null when the rate is unavailable.
 */
export function useTokenUsdRates(
  tokens: Array<TokenDescriptor>,
): Map<string, bigint | null> {
  const { config } = useV24();
  const { data: valuation } = useV24Valuation();

  return useMemo(() => {
    const rates = new Map<string, bigint | null>();
    const v24Rates = valuation?.ratesByAsset;
    for (const token of tokens) {
      const id = token.canisterId.toText();
      if (isTttiToken(token)) {
        rates.set(id, v24Rates?.TTI ?? null);
        continue;
      }
      if (isIsToken(token)) {
        rates.set(id, v24Rates?.IS ?? null);
        continue;
      }
      const byCid = valuation?.ratesByCanisterId.get(id);
      if (byCid !== undefined) {
        rates.set(id, byCid);
        continue;
      }
      switch (payTokenForLedger(id, config)) {
        case PayToken.icp:
          rates.set(id, v24Rates?.ICP ?? null);
          break;
        case PayToken.ckbtc:
          rates.set(id, v24Rates?.ckBTC ?? null);
          break;
        case PayToken.cketh:
          rates.set(id, v24Rates?.ckETH ?? null);
          break;
        case PayToken.ckusdc:
        case PayToken.ckusdt:
          rates.set(id, PRICE_SCALE);
          break;
        default:
          rates.set(id, null);
      }
    }
    return rates;
  }, [tokens, valuation, config]);
}

/** USD value (usdE8) of a base-unit balance at a usdE8 unit price. */
export function usdValueE8(
  balance: bigint,
  decimals: number,
  rateUsdE8: bigint,
): bigint {
  return (balance * rateUsdE8) / 10n ** BigInt(decimals);
}

/** Unit price: 2 decimals from 1 USD, up to 4 below. */
export function formatUnitPrice(rateUsdE8: bigint, lang: Lang): string {
  return formatUsdE8(rateUsdE8, rateUsdE8 >= PRICE_SCALE ? 2 : 4, lang);
}

/** Wallet USD value with 2 decimals. */
export function formatUsdValue(valueUsdE8: bigint, lang: Lang): string {
  return formatUsdE8(valueUsdE8, 2, lang);
}

/** Shown in place of an unknown price or value. */
export const NO_VALUE = "—";
