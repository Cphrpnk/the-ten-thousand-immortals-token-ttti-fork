import type {
  LoanClosedReason,
  LoanError,
  LoanEvent,
  TokenAmount,
} from "../backend";
import type { Lang } from "../i18n/core";
import { formatNumber } from "../i18n/core/lang";
import type en from "../i18n/split/loans/en";
import { formatTokenQuantity, formatTttiQuantity } from "./guarantee";
import { formatBps, formatUsdE8, payTokenSymbol } from "./token";

type LoansText = typeof en;

/** Thrown by the loan hooks when the backend refuses. */
export class LoanFailure extends Error {
  readonly error: LoanError;
  constructor(error: LoanError) {
    super(error.__kind__);
    this.name = "LoanFailure";
    this.error = error;
  }
}

/** USD e8 per whole dollar. */
export const USD_E8 = 100_000_000n;

/** 1 000 000 = everything, as repayLoan expects. */
export const FRACTION_ALL = 1_000_000n;

/** Borrowing limit and liquidation threshold, in basis points of the collateral value. */
export const BORROW_LTV_BPS = 8_000n;
export const LIQUIDATION_LTV_BPS = 9_000n;

/** Approval margin over the repayment quote (rates are read again just before). */
export function withMargin(amount: bigint): bigint {
  return amount + amount / 100n + 1n;
}

/** "12.5%" from basis points. */
export function formatRatio(bps: bigint | undefined, lang: Lang): string {
  return bps === undefined ? "—" : formatBps(bps, lang);
}

/** "×1,45" from the interest multiplier in basis points (10 000 = ×1). */
export function formatMultiplier(bps: bigint, lang: Lang): string {
  return `×${formatNumber(Number(bps) / 10_000, { minimumFractionDigits: 2, maximumFractionDigits: 2 }, lang)}`;
}

/** Date of a timestamp in ns, in the user's language. */
function formatDate(ns: bigint, lang: Lang): string {
  return new Date(Number(ns / 1_000_000n)).toLocaleDateString(lang, {
    dateStyle: "medium",
  });
}

/** USD amount typed by the user ("1 234.56" or "1234,56") to USD e8; null when invalid. */
export function parseUsd(text: string): bigint | null {
  const clean = text.trim().replace(/\s/g, "").replace(",", ".");
  if (clean === "") return null;
  if (!/^\d+(\.\d{0,8})?$/.test(clean)) return null;
  const [whole, fraction = ""] = clean.split(".");
  return BigInt(whole) * USD_E8 + BigInt(fraction.padEnd(8, "0"));
}

/** Plain USD text for an input field (no grouping, at most 2 decimals, rounded down). */
export function usdInputValue(usdE8: bigint): string {
  const cents = usdE8 / 1_000_000n;
  const whole = cents / 100n;
  const rest = (cents % 100n).toString().padStart(2, "0");
  return rest === "00" ? whole.toString() : `${whole}.${rest}`;
}

/** "0.001 ckBTC + 50 ckUSDC" for token amounts. */
export function formatTokenAmounts(
  lines: ReadonlyArray<TokenAmount>,
  lang: Lang,
): string {
  if (lines.length === 0) return "—";
  return lines
    .map((line) => formatTokenQuantity(line.amount, line.token, lang))
    .join(" + ");
}

/** Why borrowing is closed, in the user's language. */
export function closedReasonText(
  t: LoansText,
  reason: LoanClosedReason,
): string {
  switch (reason.__kind__) {
    case "rateMissing":
      return t.closedRate(payTokenSymbol(reason.rateMissing));
    case "noCirculation":
      return t.closedNoCirculation;
    case "noPrice":
      return t.closedNoPrice;
    case "noCapacity":
      return t.closedNoCapacity;
    case "halfLent":
      return t.closedHalfLent;
  }
}

/** Text of one loan event. */
export function loanEventText(
  t: LoansText,
  event: LoanEvent,
  lang: Lang,
): string {
  const kind = event.kind;
  switch (kind.__kind__) {
    case "borrowed":
      return t.eventBorrowed(formatUsdE8(kind.borrowed.usdE8, 2, lang));
    case "repaid":
      return t.eventRepaid(formatUsdE8(kind.repaid.usdE8, 2, lang));
    case "closed":
      return t.eventClosed(
        formatTttiQuantity(kind.closed.collateralReturned, lang),
      );
    case "liquidated":
      return t.eventLiquidated(
        formatTttiQuantity(kind.liquidated.collateralSeized, lang),
        formatUsdE8(kind.liquidated.debtUsdE8, 2, lang),
      );
    case "engaged":
      return t.eventEngaged(kind.engaged.positionId.toString());
    case "exitQueued":
      return t.eventExitQueued(kind.exitQueued.positionId.toString());
    case "released":
      return t.eventReleased(kind.released.positionId.toString());
  }
}

/** Message for every LoanError variant. */
export function loanErrorMessage(
  t: LoansText,
  error: LoanError,
  lang: Lang,
): string {
  switch (error.__kind__) {
    case "anonymous":
      return t.errAnonymous;
    case "acknowledgementRequired":
      return t.errAcknowledgement;
    case "salesPaused":
      return t.errSalesPaused;
    case "dexPaused":
      return t.errDexPaused;
    case "operationInProgress":
      return t.errInProgress;
    case "amountTooSmall":
      return t.errAmountTooSmall;
    case "noLoan":
      return t.errNoLoan;
    case "closed":
      return t.closedNotice(closedReasonText(t, error.closed));
    case "exceedsCollateralLimit":
      return t.errCollateralLimit(
        formatUsdE8(error.exceedsCollateralLimit.maxBorrowUsdE8, 2, lang),
      );
    case "exceedsCapacity":
      return t.errCapacity(
        formatUsdE8(error.exceedsCapacity.availableUsdE8, 2, lang),
      );
    case "exceedsLendableLiquidity":
      return t.errLiquidity(
        formatUsdE8(error.exceedsLendableLiquidity.availableUsdE8, 2, lang),
      );
    case "slippage":
      return t.errSlippage;
    case "payoutBelowLedgerFees":
      return t.errBelowFees;
    case "tttiBalanceInsufficient":
      return t.errTttiBalance(
        formatTttiQuantity(error.tttiBalanceInsufficient.balance, lang),
        formatTttiQuantity(error.tttiBalanceInsufficient.required, lang),
      );
    case "allowanceInsufficient":
      return t.errAllowance;
    case "pullFailed":
      return t.errPull(error.pullFailed);
    case "rateNotFresh":
      return t.errRateNotFresh(payTokenSymbol(error.rateNotFresh.token));
    case "positionNotFound":
      return t.errPositionNotFound;
    case "notPositionOwner":
      return t.errNotOwner;
    case "notTttiPool":
      return t.errNotTttiPool;
    case "alreadyEngaged":
      return t.errAlreadyEngaged;
    case "notEngaged":
      return t.errNotEngaged;
    case "lendingLocked":
      return t.errLendingLocked(formatDate(error.lendingLocked.unlockAt, lang));
    case "transferFailed":
      return t.errTransfer(error.transferFailed);
    case "nothingToLend":
      return t.errNothingToLend;
  }
}

/** Message for any failure thrown by a loan hook. */
export function loanFailureMessage(
  t: LoansText,
  failure: unknown,
  lang: Lang,
): string {
  if (failure instanceof LoanFailure)
    return loanErrorMessage(t, failure.error, lang);
  const text = failure instanceof Error ? failure.message : String(failure);
  return t.errCall(text);
}
