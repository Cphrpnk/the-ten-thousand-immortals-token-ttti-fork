import type { Principal } from "@icp-sdk/core/principal";
import { useState } from "react";
import { useFxFormat } from "../../hooks/useFxRates";
import { useBorrowQuote, useLoanActions } from "../../hooks/useLoans";
import { useDict, useLanguage } from "../../i18n/core";
import { LOANS_TEXT } from "../../i18n/pages/loans";
import { formatTokenQuantity, formatTttiQuantity } from "../../lib/guarantee";
import {
  LoanFailure,
  formatRatio,
  loanErrorMessage,
  parseUsd,
  usdInputValue,
} from "../../lib/loans";
import { formatUsdE8 } from "../../lib/token";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { LoanCard, LoanDoneNotice, LoanErrorNotice } from "./LoanParts";

/**
 * Borrow in one gesture: type an amount, and the collateral it needs is taken
 * from the wallet (just enough to stay at 50 %).
 */
export function BorrowCard({
  owner,
  maxBorrowUsdE8,
  closed,
}: { owner: Principal; maxBorrowUsdE8: bigint; closed: boolean }) {
  const t = useDict(LOANS_TEXT);
  const { lang } = useLanguage();
  const { formatValue, formatUnitPrice } = useFxFormat();
  const flow = useLoanActions(owner);
  const busy = flow.phase !== "idle";
  const [amountText, setAmountText] = useState("");

  const amountUsdE8 = parseUsd(amountText) ?? 0n;
  const invalidAmount = amountText !== "" && parseUsd(amountText) === null;
  const quote = useBorrowQuote(closed ? 0n : amountUsdE8);
  const quoteError =
    quote.error instanceof LoanFailure
      ? loanErrorMessage(t, quote.error.error, lang)
      : null;
  const canSend =
    flow.ready &&
    !busy &&
    !closed &&
    amountUsdE8 > 0n &&
    !invalidAmount &&
    quote.isSuccess;

  const send = async () => {
    if (!quote.data) return;
    const r = await flow.borrow(quote.data, amountUsdE8);
    if (r) setAmountText("");
  };

  const done = (() => {
    const r = flow.result;
    if (!r || r.kind !== "borrow") return null;
    const pending = r.value.payouts.some(
      (p) =>
        p.outcome.__kind__ !== "sent" && p.outcome.__kind__ !== "nothingToSend",
    );
    return pending ? `${t.borrowDone} ${t.payoutPending}` : t.borrowDone;
  })();

  const q = amountUsdE8 > 0n ? quote.data : undefined;

  return (
    <LoanCard title={t.borrowTitle} ocid="loans.borrow.card">
      <div className="flex flex-col gap-2">
        <Label htmlFor="loans-amount">{t.amountLabel}</Label>
        <div className="flex gap-2">
          <Input
            id="loans-amount"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={amountText}
            disabled={closed}
            aria-invalid={invalidAmount}
            onChange={(e) => setAmountText(e.target.value)}
            data-ocid="loans.borrow.amount_input"
          />
          <Button
            type="button"
            variant="outline"
            disabled={busy || closed || maxBorrowUsdE8 === 0n}
            onClick={() => setAmountText(usdInputValue(maxBorrowUsdE8))}
            className="min-h-11"
            data-ocid="loans.borrow.amount_max"
          >
            {t.maxButton}
          </Button>
        </div>
        {!closed && (
          <p className="text-xs text-muted-foreground">
            {t.maxBorrowNote(formatUsdE8(maxBorrowUsdE8, 2, lang))}
          </p>
        )}
      </div>

      {q && (
        <div
          className="flex flex-col gap-1 rounded-md border border-border p-4 text-sm"
          data-ocid="loans.borrow.preview"
        >
          <span className="text-xs uppercase tracking-wider text-muted-foreground">
            {t.previewTitle}
          </span>
          <span className="font-mono text-lg">
            {formatValue(q.netPayoutUsdE8)}
          </span>
          <span className="text-muted-foreground">
            {q.payouts
              .map((p) => formatTokenQuantity(p.netAmount, p.token, lang))
              .join(" + ")}
          </span>
          <span>
            {q.collateralToAdd > 0n
              ? t.previewCollateral(formatTttiQuantity(q.collateralToAdd, lang))
              : t.previewNoCollateral}
          </span>
          <span>{t.previewOwed(formatValue(q.debtAfterUsdE8))}</span>
          <span>{t.previewRatio(formatRatio(q.ratioAfterBps, lang))}</span>
          {q.liquidationPriceUsdE8 !== undefined && (
            <span>
              {t.previewLiquidation(formatUnitPrice(q.liquidationPriceUsdE8))}
            </span>
          )}
          <span>{t.previewRate(formatRatio(q.rateBps, lang))}</span>
        </div>
      )}
      {quoteError && amountUsdE8 > 0n && (
        <p
          className="text-sm text-destructive"
          role="alert"
          data-ocid="loans.borrow.quote_error"
        >
          {quoteError}
        </p>
      )}

      <Button
        type="button"
        disabled={!canSend}
        onClick={() => void send()}
        className="min-h-11 self-start"
        data-ocid="loans.borrow.submit_button"
      >
        {busy
          ? flow.phase === "approving"
            ? t.approving
            : t.sending
          : t.borrowButton}
      </Button>

      <LoanErrorNotice error={flow.error} ocid="loans.borrow.error" />
      <LoanDoneNotice text={done} ocid="loans.borrow.done" />
    </LoanCard>
  );
}
