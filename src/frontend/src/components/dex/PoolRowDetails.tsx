import { DepthBasis, PoolKind } from "../../backend";
import type { DexConfig, PoolTokenView, PoolView } from "../../backend";
import { type PoolReferenceState, usePoolSpreads } from "../../hooks/useDex";
import { useDict, useLanguage } from "../../i18n/core";
import { formatNumber } from "../../i18n/core/lang";
import { DEX_TEXT } from "../../i18n/pages/dex";
import { Button } from "../ui/button";
import { DexTokenAmount, useDexFiatText, useDexUnitsText } from "./DexFiat";
import { ReferencePriceBlock } from "./IcpswapReference";
import { formatTttiAmount } from "./dexFormat";
import { formatUsdE8, thresholdText } from "./liquidityFormat";
import {
  Detail,
  PendingPotValue,
  PermanentLiquidity,
  RemovalNotice,
  SpreadLine,
  guaranteedDepthText,
  guaranteedReservesText,
  isRemoved,
  poolDepthText,
  removalBlocksLiquidity,
  swapClosedText,
} from "./poolRowParts";

/** Technical details of one pool, shown inside the closed Details disclosure. */
export function PoolRowDetails({
  pool,
  config,
  index,
  reference,
  tradeNote,
  onPositions,
}: {
  pool: PoolView;
  config: DexConfig | undefined;
  index: number;
  reference?: PoolReferenceState;
  tradeNote?: string;
  onPositions: () => void;
}) {
  const t = useDict(DEX_TEXT);
  const { lang } = useLanguage();
  const unitsText = useDexUnitsText();
  const fiatText = useDexFiatText();
  const spreads = usePoolSpreads();
  const spread = spreads.data?.pools.find((p) => p.poolId === pool.id);
  const isTtti = pool.kind === PoolKind.tttiPair;
  const removed = isRemoved(pool);
  const addBlocked = removalBlocksLiquidity(pool);
  const closedReason = swapClosedText(t, pool, lang);
  const removalKind = pool.removal.__kind__;
  const removalVisible =
    removalKind === "announced" || removalKind === "executing";
  const sides: Array<{ token: PoolTokenView; min: bigint | undefined }> = [
    { token: pool.token0, min: pool.minimumLocked.token0 },
    { token: pool.token1, min: pool.minimumLocked.token1 },
  ];
  const tttiMin =
    sides.find((s) => s.token.isTttiT)?.min ?? config?.tttiMinimumLocked;

  return (
    <>
      <dl className="flex flex-col gap-2 text-sm">
        <Detail label={t.depthLabel}>
          <span data-ocid={`pools.depth.${index}`}>
            {poolDepthText(t, pool)}
          </span>
        </Detail>
        <Detail label={t.guaranteedDepthLabel}>
          <span
            className="flex flex-col gap-0.5 sm:items-end"
            data-ocid={`pools.guaranteed_depth.${index}`}
          >
            <span>{guaranteedDepthText(t, pool)}</span>
            <span>{guaranteedReservesText(t, pool, unitsText)}</span>
            <span className="text-xs text-muted-foreground">
              {t.guaranteedDepthHint}
            </span>
          </span>
        </Detail>
        <Detail label={t.swapStateLabel}>
          <span data-ocid={`pools.swap_state.${index}`}>
            {pool.swapState.open ? t.swapStateOpen : t.swapStateClosed}
          </span>
        </Detail>
        {isTtti && (
          <>
            <Detail label={t.poolPriceLabel}>
              <span data-ocid={`pools.pool_price.${index}`}>
                {spread?.priceUsdE8 !== undefined
                  ? t.consolidatedUsd(formatUsdE8(spread.priceUsdE8))
                  : "—"}
              </span>
            </Detail>
            <Detail label={t.spreadLabel}>
              <SpreadLine
                index={index}
                spread={spread}
                thresholdBps={spreads.data?.thresholdBps}
                pending={spreads.isPending}
                failed={spreads.isError}
              />
            </Detail>
          </>
        )}
        <Detail label={t.thresholdLabel}>{thresholdText(t, pool)}</Detail>
        <Detail label={t.poolSubaccount}>
          <span className="font-mono text-xs break-all">
            {pool.subaccountText || `DEX-POOL-${pool.id.toString()}`}
          </span>
        </Detail>
        <Detail label={t.totalShares}>{formatNumber(pool.totalShares)}</Detail>
        <Detail label={t.minimumLocked}>
          {isTtti ? (
            tttiMin !== undefined &&
            t.minimumTttiSide(
              `${formatTttiAmount(tttiMin)} ${fiatText("ttti", tttiMin)}`,
            )
          ) : (
            <span className="flex flex-col gap-0.5">
              {sides.map(({ token, min }) => (
                <span key={token.ledgerId.toText()}>
                  {token.symbol}{" "}
                  {min !== undefined ? (
                    <DexTokenAmount amount={min} token={token} />
                  ) : (
                    t.minimumNotSet
                  )}
                </span>
              ))}
            </span>
          )}
        </Detail>
        <Detail label={t.permanentLiquidity}>
          <PermanentLiquidity pool={pool} />
        </Detail>
        <Detail label={t.pendingPotLabel}>
          <PendingPotValue pool={pool} ocid={`pools.pending_pot.${index}`} />
        </Detail>
      </dl>
      {pool.depth.usdE8 !== undefined && (
        <p className="mt-3 text-xs text-muted-foreground">
          {pool.depth.basis === DepthBasis.twiceNonTttiSide
            ? t.depthBasisTwice
            : t.depthBasisSum}
        </p>
      )}
      {closedReason && (
        <p
          className="callout-info mt-3 px-3 py-2 text-xs text-foreground"
          data-ocid={`pools.swap_closed_reason.${index}`}
        >
          {closedReason}
        </p>
      )}
      {pool.newPairBadgeActive && (
        <p className="mt-3 text-xs text-muted-foreground">
          {t.approvalNotRecommendation}
        </p>
      )}
      {!removalVisible && removalKind !== "none" && (
        <div className="mt-3">
          <RemovalNotice pool={pool} index={index} />
        </div>
      )}
      {removed && removalKind !== "completed" && (
        <p
          className="callout-danger mt-3 px-3 py-2 text-xs"
          data-ocid={`pools.removed_notice.${index}`}
        >
          {t.removedNotice}
        </p>
      )}
      {pool.totalShares === 0n && !addBlocked && (
        <div className="mt-3">
          <ReferencePriceBlock pool={pool} shared={reference} />
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onPositions}
          data-ocid={`pools.positions_button.${index}`}
        >
          {t.positionsButton}
        </Button>
        {tradeNote && (
          <span className="text-xs text-muted-foreground">{tradeNote}</span>
        )}
      </div>
    </>
  );
}
