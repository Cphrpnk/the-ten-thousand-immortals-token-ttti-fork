import { useMemo } from "react";
import { type LiquidityMint, MintStatus, type PayToken } from "../../backend";
import { useInternetIdentity } from "../../hooks/useInternetIdentity";
import { useMyLiquidityMints } from "../../hooks/useQueries";
import { type Lang, toIntlLocale, useDict, useLanguage } from "../../i18n/core";
import { BUY_MINT_CAUSE_TEXT } from "../../i18n/pages/buy";
import { formatPayAmount, payTokenSymbol } from "../../lib/token";
import { translateMintCause } from "../exchange/mintCause";
import { Badge } from "../ui/badge";

type CauseText = (typeof BUY_MINT_CAUSE_TEXT)["en"];

/** Statuses of a mint that did not complete and returned (or holds) the payment. */
const REFUSED: ReadonlySet<MintStatus> = new Set([
  MintStatus.refunded,
  MintStatus.refunding,
  MintStatus.refundFailed,
]);

const STATUS_CLASS: Partial<Record<MintStatus, string>> = {
  [MintStatus.refunded]: "border-border text-muted-foreground",
  [MintStatus.refunding]: "border-warning/50 text-warning",
  [MintStatus.refundFailed]: "border-destructive/50 text-destructive",
};

function statusLabel(status: MintStatus, c: CauseText): string {
  switch (status) {
    case MintStatus.refunding:
      return c.historyStatusRefunding;
    case MintStatus.refundFailed:
      return c.historyStatusRefundFailed;
    default:
      return c.historyStatusRefunded;
  }
}

function fundsText(mint: LiquidityMint, c: CauseText): string {
  const symbol = payTokenSymbol(mint.token);
  switch (mint.status) {
    case MintStatus.refunding:
      return c.fundsRefunding(symbol);
    case MintStatus.refundFailed:
      return c.fundsRefundFailed(symbol);
    default:
      return c.fundsRefunded(symbol);
  }
}

function mintDate(createdAt: bigint, lang: Lang): string {
  return new Date(Number(createdAt / 1_000_000n)).toLocaleString(
    toIntlLocale(lang),
    { dateStyle: "medium", timeStyle: "short" },
  );
}

/**
 * The signed-in user's refused or refunded mints, newest first: the recorded
 * cause ("cause not recorded" for legacy mints), then what happened to the
 * payment. Renders nothing when there is none.
 */
export function RefusedMints({ payToken }: { payToken?: PayToken }) {
  const c = useDict(BUY_MINT_CAUSE_TEXT);
  const { lang } = useLanguage();
  const { identity } = useInternetIdentity();
  const { data } = useMyLiquidityMints(identity?.getPrincipal().toText());

  const mints = useMemo(
    () =>
      (data ?? [])
        .filter(
          (m) =>
            REFUSED.has(m.status) &&
            (payToken === undefined || m.token === payToken),
        )
        .sort((a, b) => (b.id > a.id ? 1 : b.id < a.id ? -1 : 0)),
    [data, payToken],
  );
  if (mints.length === 0) return null;

  return (
    <div
      className="mt-4 flex flex-col gap-3 border-t border-border pt-4"
      data-ocid="wallet.history.refused_mints"
    >
      <h3 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
        {c.historyTitle}
      </h3>
      <ul className="flex flex-col gap-3">
        {mints.map((mint, i) => (
          <li
            key={mint.id.toString()}
            className="flex flex-col gap-2 rounded-lg border border-border bg-background/40 p-4"
            data-ocid={`wallet.history.refused_mint.${i + 1}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-foreground tabular-nums">
                {c.historyMint(mint.id.toString())} ·{" "}
                {mintDate(mint.createdAt, lang)}
              </p>
              <Badge
                variant="outline"
                className={`rounded-full font-mono ${STATUS_CLASS[mint.status] ?? ""}`}
              >
                {statusLabel(mint.status, c)}
              </Badge>
            </div>
            <p className="text-sm tabular-nums text-foreground">
              {formatPayAmount(mint.payAmount, mint.token, lang)}
            </p>
            <p className="break-words text-xs text-muted-foreground">
              {c.causeLine(translateMintCause(mint.refusalCause, lang))}
            </p>
            <p className="text-xs text-muted-foreground">
              {fundsText(mint, c)}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
