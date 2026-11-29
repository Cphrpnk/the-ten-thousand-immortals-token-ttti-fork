import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { ThresholdBasis } from "../../backend";
import type { DexConfig, PoolView } from "../../backend";
import type { PoolReferenceState } from "../../hooks/useDex";
import { useFxFormat } from "../../hooks/useFxRates";
import { useDict } from "../../i18n/core";
import { formatNumber } from "../../i18n/core/lang";
import { DEX_TEXT } from "../../i18n/pages/dex";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../ui/collapsible";
import { Progress } from "../ui/progress";
import { DexPausedHint, useDexPaused } from "./DexPausedNotice";
import { DexPairLogos } from "./DexTokenLogo";
import { PoolRowDetails } from "./PoolRowDetails";
import { feeTierLabel, formatTokenAmount } from "./dexFormat";
import { formatUsdE8, thresholdPct, thresholdText } from "./liquidityFormat";
import {
  type PoolAction,
  RemovalNotice,
  poolDepthText,
  removalBlocksLiquidity,
  rowStatus,
  statusText,
  swapsBlockedByRemoval,
} from "./poolRowParts";

export {
  EstimatedShareValue,
  PendingPotDisplay,
  PendingPotValue,
  guaranteedDepthText,
  guaranteedReservesText,
  poolDepthText,
  removalBlocksLiquidity,
  removalLabel,
  swapClosedText,
  swapsBlockedByRemoval,
} from "./poolRowParts";
export type { PoolAction } from "./poolRowParts";

/** Part of the pool held by the user, in percent (two decimals). */
function sharePct(mine: bigint, total: bigint): number {
  return total === 0n ? 0 : Number((mine * 10_000n) / total) / 100;
}

export function PoolRow({
  pool,
  config,
  index,
  onAction,
  canTrade,
  tradeNote,
  reference,
  onDetailsOpenChange,
  myShares = 0n,
}: {
  pool: PoolView;
  config: DexConfig | undefined;
  index: number;
  onAction: (action: PoolAction) => void;
  /** Signed in and both pair tokens are DEX tokens. */
  canTrade: boolean;
  /** Why Add / Swap are unavailable, when they are. */
  tradeNote?: string;
  /** Reference price of this pool from the page's shared query. */
  reference?: PoolReferenceState;
  /** Told when the details open or close, so the page reads only what is shown. */
  onDetailsOpenChange?: (poolId: bigint, open: boolean) => void;
  /** Shares of the signed-in user's positions in this pool. */
  myShares?: bigint;
}) {
  const t = useDict(DEX_TEXT);
  const { formatValue } = useFxFormat();
  const paused = useDexPaused();
  const [open, setOpen] = useState(false);
  const status = rowStatus(pool);
  const removed = status === "removed";
  const empty = pool.totalShares === 0n;
  const swapBlocked = swapsBlockedByRemoval(pool);
  const addBlocked = removalBlocksLiquidity(pool);
  const removalKind = pool.removal.__kind__;
  const removalVisible =
    removalKind === "announced" || removalKind === "executing";
  const pct = thresholdPct(pool);
  const pairName = `${pool.token0.symbol}/${pool.token1.symbol}`;
  const usdE8 = pool.depth.usdE8 ?? null;
  const hasPosition = myShares > 0n;
  const myValue =
    usdE8 !== null && !empty ? (usdE8 * myShares) / pool.totalShares : null;
  const measured = pool.thresholdMeasuredUsdE8 ?? pool.gauge.currentUsdE8;
  let depthLine: string;
  if (measured === undefined) {
    depthLine = usdE8 === null ? poolDepthText(t, pool) : t.depthUnavailable;
  } else if (pool.thresholdBasis === ThresholdBasis.tttiSideAtPoolPrice) {
    depthLine = t.thresholdProgressTtti(
      formatUsdE8(measured),
      formatUsdE8(pool.swapThresholdUsdE8),
    );
  } else {
    depthLine = `${formatUsdE8(measured)} USD / ${thresholdText(t, pool)}`;
  }

  return (
    <Collapsible
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        onDetailsOpenChange?.(pool.id, next);
      }}
      asChild
    >
      <li
        className={cn("pool-row", removed && "opacity-80")}
        data-ocid={`pools.item.${index}`}
      >
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <span className="pool-pair min-w-0">
              <DexPairLogos token0={pool.token0} token1={pool.token1} />
              <span className="break-all">{pairName}</span>
            </span>
            {removalKind === "announced" && (
              <span
                className="rounded-full border border-border px-2 py-0.5 text-[0.6875rem] text-muted-foreground"
                data-ocid={`pools.removal_badge.${index}`}
              >
                {t.removalBadge}
              </span>
            )}
            {pool.newPairBadgeActive && (
              <span
                className="rounded-full border border-gold-strong px-2 py-0.5 text-[0.6875rem] text-primary"
                data-ocid={`pools.new_pair_badge.${index}`}
              >
                {t.newPairBadge}
              </span>
            )}
          </div>
          <p
            className="font-display text-xl tabular-nums tracking-wide"
            aria-label={t.poolValueLabel}
            data-ocid={`pools.value.${index}`}
          >
            {empty ? t.poolValueEmpty : formatValue(usdE8)}
          </p>
          {!empty && (
            <p className="break-words text-xs text-muted-foreground tabular-nums">
              {formatTokenAmount(pool.reserve0, pool.token0)} ·{" "}
              {formatTokenAmount(pool.reserve1, pool.token1)}
            </p>
          )}
          {hasPosition && (
            <p
              className="text-xs tabular-nums"
              data-ocid={`pools.my_share.${index}`}
            >
              <span className="text-muted-foreground">{t.myShareLabel}: </span>
              <span className="text-primary">
                {t.myShareValue(
                  formatNumber(sharePct(myShares, pool.totalShares), {
                    maximumFractionDigits: 2,
                  }),
                )}
              </span>
              {myValue !== null && <> · {formatValue(myValue)}</>}
            </p>
          )}
        </div>
        <span
          className="pool-status justify-self-end md:justify-self-start"
          data-status={status}
          data-ocid={`pools.status.${index}`}
        >
          {statusText(t, status)}
        </span>
        <div
          className="col-span-2 flex min-w-0 flex-col gap-1.5 md:col-span-1"
          title={depthLine}
        >
          <div className="flex items-center gap-2">
            <Progress
              value={pct}
              className="h-2.5 flex-1 border border-gold bg-background/60 [&>div]:bg-gradient-primary"
              aria-label={
                pool.thresholdBasis === ThresholdBasis.tttiSideAtPoolPrice
                  ? t.depthBarAriaLabel(pairName)
                  : t.depthBarAriaLabelDepth(pairName)
              }
              data-ocid={`pools.progress.${index}`}
            />
            <span
              className="font-mono text-xs tabular-nums text-primary"
              data-ocid={`pools.progress_percent.${index}`}
            >
              {formatNumber(pct, { maximumFractionDigits: 0 })}%
            </span>
          </div>
          <span
            className="break-words text-xs text-muted-foreground tabular-nums md:truncate"
            data-ocid={`pools.gauge.${index}`}
          >
            {depthLine}
          </span>
        </div>
        <span className="pool-fee">{feeTierLabel(t, pool.feeTier)}</span>
        <div className="col-span-2 flex min-w-0 flex-wrap items-center justify-start gap-2 md:col-span-1 md:justify-end">
          <DexPausedHint paused={paused}>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-full"
              onClick={() => onAction("swap")}
              disabled={!canTrade || paused || swapBlocked}
              data-ocid={`pools.swap_button.${index}`}
            >
              {t.swapButton}
            </Button>
          </DexPausedHint>
          {!removed && (
            <DexPausedHint paused={paused}>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="rounded-full border-primary/70 text-primary hover:bg-primary/10 hover:text-primary"
                onClick={() => onAction("add")}
                disabled={!canTrade || paused || addBlocked}
                data-ocid={`pools.add_liquidity_button.${index}`}
              >
                {t.addShort}
              </Button>
            </DexPausedHint>
          )}
          {hasPosition && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-full"
              onClick={() => onAction("withdraw")}
              data-ocid={`pools.withdraw_button.${index}`}
            >
              {t.withdrawShort}
            </Button>
          )}
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="gap-1 text-muted-foreground"
              data-ocid={`pools.details_toggle.${index}`}
            >
              {t.detailsLabel}
              <ChevronDown
                className={cn(
                  "h-4 w-4 transition-transform",
                  open && "rotate-180",
                )}
                aria-hidden="true"
              />
            </Button>
          </CollapsibleTrigger>
        </div>
        {removalVisible && (
          <div className="col-span-full">
            <RemovalNotice pool={pool} index={index} />
          </div>
        )}
        {tradeNote && !open && (
          <p className="col-span-full text-end text-xs text-muted-foreground">
            {tradeNote}
          </p>
        )}
        <CollapsibleContent
          className="pool-details"
          data-ocid={`pools.details.${index}`}
        >
          {open && (
            <PoolRowDetails
              pool={pool}
              config={config}
              index={index}
              reference={reference}
              tradeNote={tradeNote}
              onPositions={() => onAction("positions")}
            />
          )}
        </CollapsibleContent>
      </li>
    </Collapsible>
  );
}
