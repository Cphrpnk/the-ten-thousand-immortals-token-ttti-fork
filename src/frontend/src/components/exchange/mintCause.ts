import { pickDict } from "../../i18n/core/dict";
import { type Lang, getLang } from "../../i18n/core/lang";
import { BUY_MINT_CAUSE_TEXT } from "../../i18n/pages/buy";
import { formatDecimal } from "../../lib/token";

type CauseText = (typeof BUY_MINT_CAUSE_TEXT)["en"];

/** Marker the backend puts before the cause of a refused isolated mint call. */
const REFUSAL_MARKER = "mint refused: ";

type Rule = [
  RegExp,
  (t: CauseText, m: RegExpMatchArray, lang?: Lang, token?: string) => string,
];

const bpsPercent = (bps: string, lang?: Lang) =>
  formatDecimal(Number(bps) / 100, 0, 2, lang);

/**
 * Recognized English causes recorded by the backend (lib/liquidity-mint.mo
 * causeOf, swapCause, addLiquidityCause and the deposit mint causes), most
 * specific first.
 */
const CAUSE_RULES: Rule[] = [
  [/pool ratio moved/i, (t) => t.causePoolRatio],
  [
    /slippage tolerance exceeded: the pool moved beyond the tolerance of (\d+) bps/i,
    (t, m, lang) => t.causeSlippage(bpsPercent(m[1], lang)),
  ],
  [
    /slippage tolerance exceeded: the swap would return/i,
    (t) => t.causeSlippageSwap,
  ],
  [/slippage tolerance (?:of \d+ bps )?exceeded/i, (t) => t.causeSlippageSwap],
  [/slippage tolerance is above the maximum/i, (t) => t.causeInvalidSlippage],
  [
    /no receiving wallet is configured for ([A-Za-z0-9-]+)/i,
    (t, m) => t.causeNoWallet(m[1]),
  ],
  [/1 TTTI-T cap (?:is reached|leaves)/i, (t) => t.causeCapReached],
  [/^No fresh ([A-Za-z0-9-]+) USD rate/i, (t, m) => t.causeRateMissing(m[1])],
  [/No valid ([A-Za-z0-9]+)-USD rate/i, (t, m) => t.causeRateMissing(m[1])],
  [
    /USD rate of the pool tokens is missing or expired|hourly USD rate of .* is missing or expired/i,
    (t) => t.causeRateMissingPool,
  ],
  [
    /The ([A-Za-z0-9-]+) USD rate is not confirmed by both Coinbase and CoinGecko/i,
    (t, m) => t.causeRateDisagree(m[1]),
  ],
  [/deadline \(\d+ ns\) had passed/i, (t) => t.causeDeadline],
  [
    /Insufficient ([A-Za-z0-9-]+) allowance/i,
    (t, m) => t.causeInsufficientAllowance(m[1]),
  ],
  [/insufficient internal balance/i, (t) => t.causeInsufficientInternal],
  [
    /insufficient internal ([A-Za-z0-9-]+) balance/i,
    (t, m) => t.causeInsufficientBalance(m[1]),
  ],
  [
    /Insufficient ([A-Za-z0-9-]+) balance/i,
    (t, m) => t.causeInsufficientBalance(m[1]),
  ],
  [/it is not a TTTI-T pool of the paid token/i, (t) => t.causeOtherPair],
  [
    /Unknown pool #|it does not exist|the pool does not exist/i,
    (t) => t.causeUnknownPool,
  ],
  [
    /removal (?:of .* )?is (?:announced|in progress)|its removal is announced/i,
    (t) => t.causePoolRemoving,
  ],
  [/was removed/i, (t) => t.causePoolRemoved],
  [/No TTTI-T\/([A-Za-z0-9-]+) pool exists/i, (t, m) => t.causeNoPool(m[1])],
  [/another operation on this pool is in progress/i, (t) => t.causePoolBusy],
  [/pool is still filling/i, (t) => t.causePoolFilling],
  [/not enough liquidity for the balancing swap/i, (t) => t.causePoolShallow],
  [/below the swap threshold/i, (t) => t.causeBelowThreshold],
  [
    /wallet conditions have not been accepted|has not accepted the purchase acknowledgements/i,
    (t) => t.causeTerms,
  ],
  [
    /purchase or mint for this (?:principal|buyer) is in progress/i,
    (t) => t.causeInProgress,
  ],
  [/anonymous principal/i, (t) => t.causeAnonymous],
  [/^Sales are paused/i, (t) => t.causeSalesPaused],
  [/The DEX is paused/i, (t) => t.causeDexPaused],
  [/^The mint is over/i, (t) => t.causeMintEnded],
  [/below the minimum mint/i, (t) => t.causeBelowMinimum],
  [/has more than (\d+) decimals/i, (t, m) => t.causeTooManyDecimals(m[1])],
  [/No valid TTTI-T amount fits/i, (t) => t.causeInvalidAmount],
  [/pool minimums are not set/i, (t) => t.causeMinimumsNotSet],
  [
    /^The payment would be .* above (?:the|your) maximum/i,
    (t) => t.causeMaxPay,
  ],
  [/^Mint direction:/i, (t) => t.causeDirection],
  [/^Mint balance sheet:/i, (t) => t.causeBalanceSheet],
  [/reserve conversion deviates/i, (t) => t.causeReserveDeviation],
  [/^The reserve conversion failed/i, (t) => t.causeReserveFailed],
  [
    /^([A-Za-z0-9-]+) ledger error: (.*)$/s,
    (t, m) => t.causeLedger(m[1], m[2]),
  ],
];

/** What happened to the funds, as recorded after the cause ("; ..."). */
const OUTCOME_RULES: Rule[] = [
  [/^the (\S+) was refunded to the buyer$/i, (t, m) => t.fundsRefunded(m[1])],
  [
    /^refund in progress$/i,
    (t, _m, _lang, token) => t.fundsRefunding(token ?? ""),
  ],
  [
    /^refund failed, the (\S+) is in the buyer's DEX balance$/i,
    (t, m) => t.fundsRefundFailed(m[1]),
  ],
  [
    /^the (\S+) stays in your deposit account until the next automatic pass/i,
    (t, m) => t.fundsInDepositUntilRefund(m[1]),
  ],
  [
    /^the (\S+) stays in your deposit account$/i,
    (t, m) => t.fundsInDeposit(m[1]),
  ],
  [
    /^the (\S+) is being refunded to your wallet account/i,
    (t, m) => t.fundsBeingRefunded(m[1]),
  ],
  [
    /^the (\S+) will be refunded to your wallet account$/i,
    (t, m) => t.fundsWillRefund(m[1]),
  ],
  [/^the tokens are in the buyer's DEX balance$/i, (t) => t.fundsInDex],
  [/^mint again$/i, (t) => t.adviceRetry],
  [/^choose another pool and mint again$/i, (t) => t.advicePool],
  [/^choose a lower tolerance$/i, (t) => t.adviceTolerance],
  [/^raise the maximum or mint again$/i, (t) => t.adviceMax],
];

function applyRules(
  rules: Rule[],
  text: string,
  t: CauseText,
  lang?: Lang,
  token?: string,
): string | null {
  for (const [pattern, render] of rules) {
    const match = text.match(pattern);
    if (match) return render(t, match, lang, token);
  }
  return null;
}

/** The cause after the backend refusal marker, without trailing punctuation. */
export function stripRefusalMarker(raw: string): string {
  const index = raw.lastIndexOf(REFUSAL_MARKER);
  if (index < 0) return raw.trim();
  const tail = raw.slice(index + REFUSAL_MARKER.length).split("\n")[0];
  return tail.replace(/['. ]+$/, "").trim();
}

/** True when a thrown or rejected message carries a typed mint refusal cause. */
export function hasRefusalMarker(raw: string): boolean {
  return raw.includes(REFUSAL_MARKER);
}

/**
 * One backend cause in the language: recognized causes are translated, an
 * unknown cause is returned as received, in English. Empty means not recorded.
 */
export function translateMintCause(
  raw: string | null | undefined,
  lang: Lang = getLang(),
): string {
  const t = pickDict(BUY_MINT_CAUSE_TEXT, lang);
  const cause = raw ? stripRefusalMarker(raw) : "";
  if (cause === "") return t.notRecorded;
  // English is authoritative: the backend's own wording is kept as received.
  if (lang === "en") return cause;
  return applyRules(CAUSE_RULES, cause, t, lang) ?? cause;
}

/** Funds sentence of a refund outcome recorded on a deposit message. */
function outcomeOfMessage(
  rest: string,
  t: CauseText,
  token: string,
): string | null {
  const named = rest.match(/the (\S+) (?:was refunded|refund is|is in your)/i);
  const symbol = named?.[1] ?? token;
  if (/refund failed/i.test(rest)) {
    const held = rest.match(/the (\S+) is in your DEX balance/i);
    return t.fundsRefundFailed(held?.[1] ?? symbol);
  }
  if (/refund is in progress/i.test(rest)) return t.fundsRefunding(symbol);
  if (/was refunded to your account/i.test(rest))
    return t.fundsRefunded(symbol);
  return null;
}

/** Cause fields of a BTC or Ethereum deposit entry. */
export interface RecordedDepositCause {
  conversionCause?: string;
  errorMessage?: string;
}

/**
 * The raw recorded cause of a deposit entry, or undefined. The error message
 * is preferred when it starts with the mint's cause, because it then adds
 * what happened to the funds.
 */
export function recordedCauseOf(
  entry: RecordedDepositCause,
): string | undefined {
  const cause = entry.conversionCause?.trim() ?? "";
  const message = entry.errorMessage?.trim() ?? "";
  const raw =
    cause !== "" && message.startsWith(cause) ? message : cause || message;
  return raw === "" ? undefined : raw;
}

/** The recorded cause of a deposit entry, in the language, or undefined. */
export function depositEntryCause(
  entry: RecordedDepositCause,
  token: string,
  lang?: Lang,
): string | undefined {
  const raw = recordedCauseOf(entry);
  return raw === undefined
    ? undefined
    : describeRecordedCause(raw, token, lang);
}

/**
 * A cause recorded on a deposit entry (conversionCause or errorMessage):
 * the mint's cause first, then what happened to the funds, in the language.
 * `token` is the symbol of the deposited token. Unrecognized parts stay as
 * received, in English.
 */
export function describeRecordedCause(
  raw: string | null | undefined,
  token: string,
  lang?: Lang,
): string {
  const t = pickDict(BUY_MINT_CAUSE_TEXT, lang);
  const text = raw?.trim() ?? "";
  if (text === "") return t.notRecorded;

  const refused = text.match(
    /^The liquidity mint (\d+) was refused: (.*)\. Nothing was minted and (.*)$/s,
  );
  if (refused) {
    const [, id, cause, rest] = refused;
    const outcome = outcomeOfMessage(rest, t, token);
    return outcome === null
      ? text
      : t.mintRefused(id, translateMintCause(cause, lang), outcome);
  }

  const [first, ...others] = text.split("; ");
  const cause = translateMintCause(first, lang);
  if (others.length === 0) return cause;
  const outcomes = others.map((part) =>
    applyRules(OUTCOME_RULES, part.trim(), t, lang, token),
  );
  if (outcomes.some((o) => o === null)) {
    return `${cause}; ${others.join("; ")}`;
  }
  return t.withOutcome(cause, outcomes.join(" ").replace(/\s+/g, " "));
}
