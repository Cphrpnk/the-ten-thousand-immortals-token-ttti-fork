import { AlertCircle, Loader2, RefreshCw, TrendingUp } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { RateUseKind } from "../../backend";
import type { PayToken, RateUse, TokenPrice } from "../../backend";
import {
  PRICE_SOURCE_LABELS,
  formatRateUsd,
  useGetTokenPrices,
  useRateUses,
  useRefreshTokenPrice,
} from "../../hooks/useQueries";
import { PAY_TOKEN_ORDER, payTokenSymbol } from "../../lib/token";
import { Alert, AlertDescription } from "../ui/alert";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../ui/card";
import { Skeleton } from "../ui/skeleton";
import { AdminAccordion } from "./AdminUi";
import { formatTimestamp } from "./ConversionsCard";
import { GOLD_CARD, SECONDARY_GOLD } from "./styles";

const RATE_USE_KIND_LABELS: Record<RateUseKind, string> = {
  [RateUseKind.mint]: "Mint",
  [RateUseKind.redemption]: "Cession leg",
  [RateUseKind.auctionSettlement]: "Auction settlement",
};

/** Seconds between two nanosecond timestamps, "—" when negative. */
function ageText(from: bigint, to: bigint): string {
  return to >= from ? `${(to - from) / 1_000_000_000n} s` : "—";
}

function RateUseRow({ use, index }: { use: RateUse; index: number }) {
  const r = use.rate;
  const pct = Number(r.differenceBps) / 100;
  return (
    <tr
      className="border-t border-border"
      data-ocid={`admin.rate_uses.item.${index}`}
    >
      <td className="py-2 pr-4 font-mono tabular-nums">#{use.n.toString()}</td>
      <td className="py-2 pr-4">
        {RATE_USE_KIND_LABELS[use.kind]} #{use.ref.toString()}
      </td>
      <td className="py-2 pr-4">{payTokenSymbol(r.token)}</td>
      <td className="py-2 pr-4 font-mono tabular-nums">
        {formatRateUsd(r.usdE8)} USD
        <span className="block text-xs text-muted-foreground">
          {PRICE_SOURCE_LABELS[r.source]}, read {ageText(r.readAt, use.usedAt)}{" "}
          before use
        </span>
      </td>
      <td className="py-2 pr-4 font-mono tabular-nums">
        {formatRateUsd(r.controlUsdE8)} USD
        <span className="block text-xs text-muted-foreground">
          {PRICE_SOURCE_LABELS[r.controlSource]}, read{" "}
          {ageText(r.controlReadAt, use.usedAt)} before use
        </span>
      </td>
      <td className="py-2 pr-4 font-mono tabular-nums">{pct.toFixed(2)} %</td>
      <td className="py-2 font-mono text-xs tabular-nums">
        {formatTimestamp(use.usedAt)}
      </td>
    </tr>
  );
}

/** Admin: the rates used to move funds, 25 per page, newest first. */
function RateUsesBlock() {
  const [cursors, setCursors] = useState<Array<bigint | null>>([null]);
  const cursor = cursors[cursors.length - 1] ?? null;
  const { data, isLoading, isError } = useRateUses(cursor);
  const items = data?.items ?? [];
  return (
    <AdminAccordion
      label="Rates used to move funds"
      count={cursors.length === 1 ? items.length : undefined}
      ocid="admin.rate_uses_accordion"
    >
      <p className="mb-3 text-sm text-muted-foreground">
        Each mint, cession leg and auction settlement keeps the rate it used,
        read just before the funds moved, with the control of the other source
        and the gap between the two.
      </p>
      {isLoading ? (
        <Skeleton className="h-16 w-full" />
      ) : isError ? (
        <p className="text-sm text-destructive">
          The rates used could not be loaded.
        </p>
      ) : items.length === 0 ? (
        <p
          className="text-sm text-muted-foreground"
          data-ocid="admin.rate_uses.empty_state"
        >
          No rate used yet.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="pb-2 pr-4 font-medium">No.</th>
                <th className="pb-2 pr-4 font-medium">Use</th>
                <th className="pb-2 pr-4 font-medium">Token</th>
                <th className="pb-2 pr-4 font-medium">Rate used</th>
                <th className="pb-2 pr-4 font-medium">Control</th>
                <th className="pb-2 pr-4 font-medium">Gap</th>
                <th className="pb-2 font-medium">Funds moved</th>
              </tr>
            </thead>
            <tbody>
              {items.map((use, i) => (
                <RateUseRow key={use.n.toString()} use={use} index={i + 1} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-3 flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={cursors.length === 1}
          onClick={() => setCursors((c) => c.slice(0, -1))}
          data-ocid="admin.rate_uses.newer_button"
        >
          Newer
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={data?.nextCursor === undefined}
          onClick={() => {
            const next = data?.nextCursor;
            if (next !== undefined) setCursors((c) => [...c, next]);
          }}
          data-ocid="admin.rate_uses.older_button"
        >
          Older
        </Button>
      </div>
    </AdminAccordion>
  );
}

interface RateRowProps {
  token: PayToken;
  price: TokenPrice | undefined;
  index: number;
  isRefreshing: boolean;
  refreshBusy: boolean;
  onRefresh: (token: PayToken) => void;
}

function RateRow({
  token,
  price,
  index,
  isRefreshing,
  refreshBusy,
  onRefresh,
}: RateRowProps) {
  const symbol = payTokenSymbol(token);
  const usable = price?.usable ?? false;
  const hasRate = !!price && price.usdE8 > 0n;

  return (
    <div
      className="space-y-4 border-t border-border pt-6 first:border-t-0 first:pt-0"
      data-ocid={`admin.rate.item.${index}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex min-w-16 flex-col">
            <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              {symbol}
            </span>
            {price?.pair && (
              <span
                className="font-mono text-xs text-muted-foreground"
                data-ocid={`admin.rate.pair.${index}`}
              >
                {price.pair}
              </span>
            )}
          </span>
          <p
            className="font-mono text-xl font-semibold tabular-nums tracking-tight text-primary"
            data-ocid={`admin.rate.price.${index}`}
          >
            {hasRate && price ? `${formatRateUsd(price.usdE8)} USD` : "—"}
          </p>
          <Badge variant="outline" data-ocid={`admin.rate.source.${index}`}>
            {price ? PRICE_SOURCE_LABELS[price.source] : "No rate"}
          </Badge>
          <Badge
            variant={usable ? "default" : "destructive"}
            data-ocid={`admin.rate.status.${index}`}
          >
            {usable ? "Usable" : hasRate ? "Expired" : "Absent"}
          </Badge>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className={SECONDARY_GOLD}
          onClick={() => onRefresh(token)}
          disabled={refreshBusy || usable}
          title={
            usable
              ? "Refresh is allowed only when the rate is expired or absent."
              : undefined
          }
          data-ocid={`admin.rate.refresh_button.${index}`}
        >
          {isRefreshing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Refreshing...
            </>
          ) : (
            <>
              <RefreshCw className="h-4 w-4" />
              Refresh {symbol}
            </>
          )}
        </Button>
      </div>

      <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[auto_1fr_auto_1fr]">
        <dt className="text-muted-foreground">Valid until</dt>
        <dd className="font-mono tabular-nums">
          {price && price.validUntil > 0n
            ? formatTimestamp(price.validUntil)
            : "—"}
        </dd>
        <dt className="text-muted-foreground">Last success</dt>
        <dd
          className="font-mono tabular-nums"
          data-ocid={`admin.rate.last_success.${index}`}
        >
          {price?.lastSuccessAt !== undefined && price.lastSuccessAt !== null
            ? formatTimestamp(price.lastSuccessAt)
            : "None"}
        </dd>
        <dt className="text-muted-foreground">Last error</dt>
        <dd
          className="min-w-0 sm:col-span-3"
          data-ocid={`admin.rate.last_error.${index}`}
        >
          {price?.lastError ? (
            <>
              <span className="break-words text-destructive">
                {price.lastError.message}
              </span>
              <span className="block font-mono text-xs tabular-nums text-muted-foreground">
                {formatTimestamp(price.lastError.at)}
              </span>
            </>
          ) : (
            "None"
          )}
        </dd>
      </dl>
    </div>
  );
}

/** Hourly USD rates of ICP, ckBTC, ckUSDC, ckUSDT and ckETH (ETH/USD) with per-token refresh. */
export function TokenRatesCard() {
  const { data: prices, isLoading, isError } = useGetTokenPrices();
  const refresh = useRefreshTokenPrice();

  const handleRefresh = (token: PayToken) => {
    const symbol = payTokenSymbol(token);
    refresh.mutate(token, {
      onSuccess: () => toast.success(`${symbol}/USD rate refreshed`),
      onError: (error) =>
        toast.error(error.message || `The ${symbol} rate refresh failed.`),
    });
  };

  return (
    <Card className={GOLD_CARD} data-ocid="admin.oracle_card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-display text-lg">
          <TrendingUp className="h-5 w-5 text-primary" />
          USD Rates
        </CardTitle>
        <CardDescription>
          Each rate is set once an hour from Coinbase, or from CoinGecko if
          Coinbase is unavailable, and read again just before each mint, cession
          and auction settlement (non-replicated calls: one node makes each
          call). Manual refresh is allowed only when a rate is expired or
          absent.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {isLoading ? (
          <div className="space-y-4" data-ocid="admin.oracle_loading_state">
            {PAY_TOKEN_ORDER.map((token) => (
              <Skeleton key={token} className="h-16 w-full" />
            ))}
          </div>
        ) : isError || !prices ? (
          <Alert variant="destructive" data-ocid="admin.oracle_error_state">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>The rates could not be loaded.</AlertDescription>
          </Alert>
        ) : (
          PAY_TOKEN_ORDER.map((token, i) => (
            <RateRow
              key={token}
              token={token}
              index={i + 1}
              price={prices.find((p) => p.token === token)}
              isRefreshing={refresh.isPending && refresh.variables === token}
              refreshBusy={refresh.isPending}
              onRefresh={handleRefresh}
            />
          ))
        )}
        <RateUsesBlock />
      </CardContent>
    </Card>
  );
}
