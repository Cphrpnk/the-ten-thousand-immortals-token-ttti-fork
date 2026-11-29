import type { MyWalletPayouts, WalletPayoutView } from "../../backend";
import { useDict } from "../../i18n/core";
import { formatNumber } from "../../i18n/core/lang";
import { DEX_TEXT } from "../../i18n/pages/dex";
import { fiatTokenOfDex, useDexFiatText } from "./DexFiat";
import { type DexText, dexTokenUnits, formatDexUnits } from "./dexFormat";

/** Status text the backend sets when a payout below the ledger fee becomes carry. */
const CARRY_FAILURE_PREFIX = "Below the ledger fee";

/** A payout turned into carry: its amount is already shown in the carry line. */
function isCarried(p: WalletPayoutView): boolean {
  return (
    p.status.__kind__ === "failed" &&
    p.status.failed.startsWith(CARRY_FAILURE_PREFIX)
  );
}

/** Payouts not yet confirmed as sent, without those moved to the carry. */
export function openPayouts(
  data: MyWalletPayouts | null | undefined,
): WalletPayoutView[] {
  return (data?.payouts ?? []).filter(
    (p) => p.status.__kind__ !== "completed" && !isCarried(p),
  );
}

function sourceText(t: DexText, p: WalletPayoutView): string {
  switch (p.source.__kind__) {
    case "liquidity":
      return t.payoutSourceLiquidity(
        formatNumber(p.source.liquidity.positionId),
      );
    case "mintRefund":
      return t.payoutSourceMintRefund(formatNumber(p.source.mintRefund.mintId));
    case "auctionReturn":
      return t.payoutSourceAuctionReturn(
        formatNumber(p.source.auctionReturn.bidId),
      );
    case "balanceSweep":
      return t.payoutSourceBalanceSweep;
    case "loan":
      return t.payoutSourceLoan(formatNumber(p.source.loan.loanId));
  }
}

function statusLine(t: DexText, p: WalletPayoutView): string {
  switch (p.status.__kind__) {
    case "completed":
      return t.payoutStatusSent;
    case "inProgress":
      return p.attempt > 1n
        ? t.payoutStatusRetrying(formatNumber(p.attempt))
        : t.payoutStatusSending;
    case "needsReview":
      return t.payoutStatusReview;
    case "failed":
      return t.payoutStatusFailed(p.status.failed);
  }
}

/** Sends to the wallet still under way, and small amounts carried to the next send. */
export function WalletPayouts({
  data,
  isError,
}: {
  data: MyWalletPayouts | null | undefined;
  isError: boolean;
}) {
  const t = useDict(DEX_TEXT);
  const fiatText = useDexFiatText();
  if (isError) {
    return (
      <p
        className="callout-danger px-3 py-2 text-sm"
        data-ocid="pools.payouts.error_state"
      >
        {t.payoutsLoadError}
      </p>
    );
  }
  const open = openPayouts(data);
  const carries = (data?.carries ?? []).filter((c) => c.amount > 0n);
  if (open.length === 0 && carries.length === 0) return null;
  const amountText = (amount: bigint, token: WalletPayoutView["token"]) =>
    `${formatDexUnits(amount, dexTokenUnits(token))} ${fiatText(fiatTokenOfDex(token), amount)}`;
  return (
    <div className="flex flex-col gap-2" data-ocid="pools.payouts.panel">
      <h4 className="text-sm font-medium">{t.payoutsTitle}</h4>
      <p className="text-xs text-muted-foreground">{t.payoutsNote}</p>
      <p
        className="text-xs text-muted-foreground"
        data-ocid="pools.payouts.not_covered_note"
      >
        {t.payoutNotCoveredNote}
      </p>
      {open.length > 0 && (
        <ul className="flex flex-col border-b border-border">
          {open.map((p, i) => (
            <li
              key={p.n.toString()}
              className="flex flex-col gap-0.5 border-t border-border py-2 text-sm sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
              data-ocid={`pools.payouts.item.${i + 1}`}
            >
              <span className="min-w-0 break-words">{sourceText(t, p)}</span>
              <span className="flex flex-col gap-0.5 tabular-nums sm:items-end">
                <span>{amountText(p.netAmount, p.token)}</span>
                <span className="break-words text-xs text-muted-foreground">
                  {statusLine(t, p)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {carries.map((c) => (
        <p
          key={c.token}
          className="text-xs text-muted-foreground tabular-nums"
          data-ocid={`pools.payouts.carry.${c.token}`}
        >
          {t.payoutCarry(amountText(c.amount, c.token))}
        </p>
      ))}
    </div>
  );
}
