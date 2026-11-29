import { defineSplitDict } from "../core/dict";
import type en from "../split/loans/en";

/**
 * Loans screen (route /loans): borrowing against TTTI-T held in hand, the
 * caller's loan, repayment, collateral withdrawal, lending by freezing a pool
 * position, the loan history and every LoanError. Amounts, USD values, rates
 * and token symbols are passed in already formatted; never translated.
 *
 * Split per language under i18n/split/loans/.
 */
export const LOANS_TEXT = defineSplitDict<typeof en>("loans");
