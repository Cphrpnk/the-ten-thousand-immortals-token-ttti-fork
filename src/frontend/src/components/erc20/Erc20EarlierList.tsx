import { Loader2 } from "lucide-react";
import { type DepositEntry, DepositKind } from "../../backend";
import { toIntlLocale } from "../../i18n/core";
import type { Lang } from "../../i18n/core";
import { useDict, useLanguage } from "../../i18n/core/dict";
import { BUY_ERC20_TEXT } from "../../i18n/pages/buy";
import { isErc20EntryTerminal } from "../../lib/erc20";
import { formatInteger, timestampToDate } from "../../lib/token";
import { Erc20Amounts, Erc20Links, erc20StageLabel } from "./Erc20Rows";

/** Date and time in the user's local format, or `fallback` before a timestamp. */
export function formatErc20Time(
  timestamp: bigint | undefined,
  fallback: string,
  lang: Lang,
): string {
  const date = timestampToDate(timestamp);
  return date
    ? date.toLocaleString(toIntlLocale(lang), {
        dateStyle: "short",
        timeStyle: "short",
      })
    : fallback;
}

/** Compact list of the deposits other than the one in the main progress. */
export function Erc20EarlierList({
  items,
  kind,
  minText,
  hasNewer,
  ocid,
}: {
  items: DepositEntry[];
  kind: DepositKind;
  minText: string;
  hasNewer: boolean;
  ocid: string;
}) {
  const t = useDict(BUY_ERC20_TEXT);
  const { lang } = useLanguage();
  if (items.length === 0) return null;
  return (
    <div
      className="flex flex-col gap-3 border-t border-border pt-4"
      data-ocid={`${ocid}.earlier.list`}
    >
      <h4 className="text-xs uppercase tracking-wider text-muted-foreground">
        {hasNewer ? t.otherDeposits : t.earlierDeposits}
      </h4>
      <ul className="flex flex-col gap-3">
        {items.map((item, i) => {
          const itemOcid = `${ocid}.earlier.item.${i + 1}`;
          const open = !isErc20EntryTerminal(item, kind);
          return (
            <li
              key={item.index.toString()}
              className="flex flex-col gap-2 rounded-md border border-border bg-background/60 px-3 py-2.5 text-sm"
              data-ocid={itemOcid}
              data-state={open ? "open" : "final"}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="font-medium text-foreground">
                  {t.depositNumber(formatInteger(item.index + 1n, lang))}
                </span>
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  {open ? (
                    <Loader2
                      className="h-3 w-3 animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                  ) : null}
                  {erc20StageLabel(item, kind, minText, t)}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                {t.detectedOn(formatErc20Time(item.detectedAt, t.notYet, lang))}
              </p>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
                <Erc20Amounts
                  entry={item}
                  purchase={kind === DepositKind.purchase}
                  ocid={`${itemOcid}.amount`}
                />
              </dl>
              <dl className="flex flex-col gap-1 text-xs">
                <Erc20Links entry={item} ocid={itemOcid} />
              </dl>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
