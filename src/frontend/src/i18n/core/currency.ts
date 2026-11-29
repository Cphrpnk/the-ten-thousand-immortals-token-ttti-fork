/**
 * Display-currency store shared by React (useCurrency) and non-React code
 * (getCurrency). It only selects the currency of the USD equivalents shown next
 * to crypto amounts. A saved choice in localStorage (ttti.currency) wins;
 * otherwise the region of the first browser language that carries a known
 * region (navigator.languages) picks the currency, else USD. Only an explicit
 * setCurrency() call is persisted.
 */

import { useSyncExternalStore } from "react";

/** ISO 4217 codes of the supported display currencies, in picker order. */
export const CURRENCIES = [
  "USD",
  "EUR",
  "GBP",
  "CAD",
  "AUD",
  "CHF",
  "JPY",
  "CNY",
  "INR",
  "BRL",
  "MXN",
  "KRW",
] as const;

export type Currency = (typeof CURRENCIES)[number];

export const DEFAULT_CURRENCY: Currency = "USD";

export const CURRENCY_STORAGE_KEY = "ttti.currency";

/** Currencies shown without fraction digits. */
export const ZERO_DECIMAL_CURRENCIES: ReadonlyArray<Currency> = ["JPY", "KRW"];

const EURO_ZONE_REGIONS = [
  "AT",
  "BE",
  "BG",
  "CY",
  "DE",
  "EE",
  "ES",
  "FI",
  "FR",
  "GR",
  "HR",
  "IE",
  "IT",
  "LT",
  "LU",
  "LV",
  "MT",
  "NL",
  "PT",
  "SI",
  "SK",
  "AD",
  "MC",
  "SM",
  "VA",
  "ME",
];

const CURRENCY_BY_REGION: Readonly<Record<string, Currency>> = {
  US: "USD",
  GB: "GBP",
  CA: "CAD",
  AU: "AUD",
  CH: "CHF",
  LI: "CHF",
  JP: "JPY",
  CN: "CNY",
  IN: "INR",
  BR: "BRL",
  MX: "MXN",
  KR: "KRW",
  ...Object.fromEntries(
    EURO_ZONE_REGIONS.map((region) => [region, "EUR" as Currency]),
  ),
};

export function isCurrency(value: unknown): value is Currency {
  return (
    typeof value === "string" &&
    (CURRENCIES as ReadonlyArray<string>).includes(value)
  );
}

function readStoredCurrency(): Currency | null {
  try {
    const stored = window.localStorage.getItem(CURRENCY_STORAGE_KEY);
    return isCurrency(stored) ? stored : null;
  } catch {
    return null;
  }
}

/** Region subtag (two letters) of a BCP 47 tag, upper-cased; null when absent. */
function regionOfTag(tag: string): string | null {
  const parts = tag.trim().replace(/_/g, "-").split("-").slice(1);
  for (const part of parts) {
    if (/^[A-Za-z]{2}$/.test(part)) return part.toUpperCase();
  }
  return null;
}

/**
 * Currency suggested by the browser: navigator.languages scanned in order; the
 * first tag whose region is known decides (fr-FR gives EUR, en-CA gives CAD,
 * ja-JP gives JPY...). USD when no tag has a recognised region.
 */
export function detectBrowserCurrency(): Currency {
  if (typeof navigator === "undefined") return DEFAULT_CURRENCY;
  const tags =
    navigator.languages && navigator.languages.length > 0
      ? navigator.languages
      : [navigator.language ?? ""];
  for (const tag of tags) {
    const region = regionOfTag(tag ?? "");
    const match = region === null ? undefined : CURRENCY_BY_REGION[region];
    if (match) return match;
  }
  return DEFAULT_CURRENCY;
}

function initialCurrency(): Currency {
  if (typeof window === "undefined") return DEFAULT_CURRENCY;
  return readStoredCurrency() ?? detectBrowserCurrency();
}

let current: Currency = initialCurrency();
const listeners = new Set<() => void>();

/** Active display currency, readable from hooks, lib helpers and handlers. */
export function getCurrency(): Currency {
  return current;
}

/** Switch currency without a reload and remember the visitor's choice. */
export function setCurrency(currency: Currency): void {
  try {
    window.localStorage.setItem(CURRENCY_STORAGE_KEY, currency);
  } catch {
    // Storage unavailable (private mode): the choice lasts for this visit.
  }
  if (currency === current) return;
  current = currency;
  for (const listener of listeners) listener();
}

export function subscribeCurrency(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Active display currency and its setter; re-renders on a switch. */
export function useCurrency(): {
  currency: Currency;
  setCurrency: (currency: Currency) => void;
} {
  const currency = useSyncExternalStore(
    subscribeCurrency,
    getCurrency,
    getCurrency,
  );
  return { currency, setCurrency };
}
