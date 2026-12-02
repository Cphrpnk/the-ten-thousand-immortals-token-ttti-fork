import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  RefreshCw,
} from "lucide-react";
import { useState } from "react";
import type { Account } from "../../backend";
import type { IcrcAccount, IndexTransaction } from "../../declarations/v24";
import {
  V24_INDEX_PAGE_SIZE,
  useV24,
  useV24IndexTransactions,
} from "../../hooks/useV24";
import { type Lang, toIntlLocale, useDict, useLanguage } from "../../i18n/core";
import { WALLET_EXPLORER_TEXT, WALLET_TEXT } from "../../i18n/pages/wallet";
import { blockLinkTarget } from "../../lib/explorer";
import {
  IS_DECIMALS,
  IS_SYMBOL,
  TTI_V24_SYMBOL,
  TTTI_DECIMALS,
  encodeAccountText,
  formatUnits,
} from "../../lib/token";
import { resolveIndexId } from "../../lib/v24";
import { ExplorerLink } from "../ExplorerLink";
import { FiatAmount } from "../FiatAmount";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Skeleton } from "../ui/skeleton";
import { HistoryPager } from "./HistoryPager";

type WalletText = (typeof WALLET_TEXT)["en"];

interface Movement {
  label: string;
  incoming: boolean | null;
  amount: bigint;
  counterpartyLabel: string | null;
  counterparty: Account | null;
}

function toLegacyAccount(acc: {
  owner: Account["owner"];
  subaccount: [] | [Uint8Array];
}): Account {
  return { owner: acc.owner, subaccount: acc.subaccount[0] };
}

function describe(tx: IndexTransaction, own: string, t: WalletText): Movement {
  const transfer = tx.transfer[0];
  if (transfer) {
    const from = toLegacyAccount(transfer.from);
    const to = toLegacyAccount(transfer.to);
    const outgoing = encodeAccountText(from) === own;
    return {
      label: outgoing ? t.movementSent : t.movementReceived,
      incoming: !outgoing,
      amount: transfer.amount,
      counterpartyLabel: outgoing ? t.movementTo : t.movementFrom,
      counterparty: outgoing ? to : from,
    };
  }
  const mint = tx.mint[0];
  if (mint) {
    return {
      label: t.movementMinted,
      incoming: true,
      amount: mint.amount,
      counterpartyLabel: null,
      counterparty: null,
    };
  }
  const burn = tx.burn[0];
  if (burn) {
    return {
      label: t.movementSent,
      incoming: false,
      amount: burn.amount,
      counterpartyLabel: null,
      counterparty: null,
    };
  }
  const approve = tx.approve[0];
  if (approve) {
    return {
      label: t.movementApproval,
      incoming: null,
      amount: approve.amount,
      counterpartyLabel: t.movementTo,
      counterparty: toLegacyAccount(approve.spender),
    };
  }
  return {
    label: tx.kind,
    incoming: null,
    amount: 0n,
    counterpartyLabel: null,
    counterparty: null,
  };
}

function formatNanos(nanos: bigint, lang: Lang): string {
  return new Date(Number(nanos / 1_000_000n)).toLocaleString(
    toIntlLocale(lang),
    { dateStyle: "medium", timeStyle: "short" },
  );
}

function MovementRow({
  id,
  tx: transaction,
  asset,
  own,
  index,
}: {
  id: bigint;
  tx: IndexTransaction;
  asset: "TTI" | "IS";
  own: string;
  index: number;
}) {
  const t = useDict(WALLET_TEXT);
  const txText = useDict(WALLET_EXPLORER_TEXT);
  const { lang } = useLanguage();
  const m = describe(transaction, own, t);
  const Icon = m.incoming === false ? ArrowUpRight : ArrowDownLeft;
  const sign = m.incoming === true ? "+" : m.incoming === false ? "−" : "";
  const decimals = asset === "IS" ? IS_DECIMALS : TTTI_DECIMALS;
  const symbol = asset === "IS" ? IS_SYMBOL : TTI_V24_SYMBOL;
  const target = asset === "TTI" ? blockLinkTarget("TTI", id) : null;

  return (
    <li
      className="flex items-start gap-3 rounded-lg border border-gold bg-muted/30 p-3"
      data-ocid={`wallet.movements.item.${index}`}
    >
      <span
        className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gold text-primary"
        aria-hidden="true"
      >
        <Icon className="h-4 w-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="font-semibold text-foreground">{m.label}</span>
          <span className="font-semibold text-foreground tabular-nums">
            {sign}
            {formatUnits(m.amount, decimals, 2, lang)} {symbol}
            <FiatAmount
              token={asset === "IS" ? "is" : "ttti"}
              amount={m.amount}
              className="ml-2"
              ocid={`wallet.movements.fiat.${index}`}
            />
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span>{formatNanos(transaction.timestamp, lang)}</span>
          {target ? (
            <ExplorerLink
              target={target}
              label={txText.viewBlockInHistory}
              data-ocid={`wallet.movements.block_link.${index}`}
            >
              {txText.block} {id.toString()}
            </ExplorerLink>
          ) : (
            <span
              className="font-mono text-muted-foreground"
              data-ocid={`wallet.movements.block.${index}`}
            >
              {txText.block} {id.toString()}
            </span>
          )}
        </div>
        {m.counterparty && m.counterpartyLabel && (
          <p className="break-all font-mono text-xs text-muted-foreground">
            {m.counterpartyLabel}: {encodeAccountText(m.counterparty)}
          </p>
        )}
      </div>
    </li>
  );
}

/**
 * TTI and IS ledger movements involving `account`, 25 per page, newest first,
 * read directly from standalone `tti-index` / `is-index`.
 */
export function TttiMovements({
  account,
  initialAsset = "TTI",
  hideAssetSwitch = false,
}: {
  account: Account | undefined;
  initialAsset?: "TTI" | "IS";
  hideAssetSwitch?: boolean;
}) {
  const t = useDict(WALLET_TEXT);
  const { config } = useV24();
  const [asset, setAsset] = useState<"TTI" | "IS">(initialAsset);
  const [starts, setStarts] = useState<Array<bigint | undefined>>([undefined]);
  const start = starts[starts.length - 1];

  const icrcAccount: IcrcAccount | undefined = account
    ? {
        owner: account.owner,
        subaccount: account.subaccount ? [account.subaccount] : [],
      }
    : undefined;

  const indexConfigured = config
    ? Boolean(resolveIndexId(config, asset))
    : false;
  const { data, isError, isFetching, refetch } = useV24IndexTransactions(
    asset,
    icrcAccount,
    start,
  );
  const own = account ? encodeAccountText(account) : "";
  const items = data?.transactions ?? [];
  const last = items[items.length - 1];
  const oldestTxId = data?.oldest_tx_id[0];
  const hasNext =
    items.length >= V24_INDEX_PAGE_SIZE && !!last && oldestTxId !== last.id;

  const handleAssetChange = (next: "TTI" | "IS") => {
    setAsset(next);
    setStarts([undefined]);
  };

  return (
    <Card
      className="rounded-lg border-gold bg-card shadow-subtle"
      data-ocid="wallet.movements.section"
    >
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle className="font-display text-lg">
          {asset === "IS" ? "IS ledger movements" : "TTI ledger movements"}
        </CardTitle>
        {!hideAssetSwitch && (
          <div className="inline-flex rounded-lg border border-border bg-background p-1">
            {(["TTI", "IS"] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => handleAssetChange(key)}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-smooth ${
                  asset === key
                    ? "bg-primary text-primary-foreground shadow-subtle"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                data-ocid={`wallet.movements.tab.${key}`}
              >
                {key}
              </button>
            ))}
          </div>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!account ? (
          <p className="text-sm text-muted-foreground">{t.movementsConnect}</p>
        ) : !indexConfigured ? (
          <p className="rounded-lg border border-dashed border-gold py-8 text-center text-sm text-muted-foreground">
            {asset} index canister is not configured in `/env.json`.
          </p>
        ) : isError ? (
          <div
            className="flex flex-col items-center gap-4 py-8 text-center"
            data-ocid="wallet.movements.error_state"
          >
            <p
              className="flex items-center gap-2 text-sm text-destructive"
              aria-live="polite"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {t.movementsError}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-lg border-gold transition-smooth hover:border-gold-strong hover:bg-primary/10 hover:text-foreground"
              onClick={() => void refetch()}
              disabled={isFetching}
              data-ocid="wallet.movements.retry_button"
            >
              <RefreshCw
                className={`h-4 w-4 ${isFetching ? "animate-spin motion-reduce:animate-none" : ""}`}
              />
              {t.retry}
            </Button>
          </div>
        ) : data === undefined ? (
          <div
            className="flex flex-col gap-3"
            aria-busy="true"
            data-ocid="wallet.movements.loading_state"
          >
            <span className="sr-only">{t.movementsLoading}</span>
            {["m-1", "m-2", "m-3"].map((id) => (
              <Skeleton key={id} className="h-16 w-full rounded-lg" />
            ))}
          </div>
        ) : items.length === 0 && starts.length === 1 ? (
          <p
            className="rounded-lg border border-dashed border-gold py-8 text-center text-muted-foreground"
            data-ocid="wallet.movements.empty_state"
          >
            {t.movementsEmpty}
          </p>
        ) : (
          <ul className="flex flex-col gap-2" data-ocid="wallet.movements.list">
            {items.map((item, i) => (
              <MovementRow
                key={`${asset}-${item.id.toString()}`}
                id={item.id}
                tx={item.transaction}
                asset={asset}
                own={own}
                index={(starts.length - 1) * V24_INDEX_PAGE_SIZE + i + 1}
              />
            ))}
          </ul>
        )}
        {account && indexConfigured && (starts.length > 1 || hasNext) && (
          <HistoryPager
            page={starts.length}
            hasNext={hasNext}
            onPrevious={() => setStarts((s) => s.slice(0, -1))}
            onNext={() => last && setStarts((s) => [...s, last.id])}
            disabled={isFetching}
            ocid="wallet.movements"
          />
        )}
      </CardContent>
    </Card>
  );
}
