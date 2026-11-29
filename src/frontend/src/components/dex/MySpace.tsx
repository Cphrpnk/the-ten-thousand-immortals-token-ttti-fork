import type { Principal } from "@icp-sdk/core/principal";
import { TriangleAlert } from "lucide-react";
import type { PoolView } from "../../backend";
import {
  useDexPositionsOf,
  useMyLpBonus,
  useMyPoolSpreadAlerts,
  useMyWalletPayouts,
} from "../../hooks/useDex";
import { useDict } from "../../i18n/core";
import { DEX_TEXT } from "../../i18n/pages/dex";
import { formatSignedBps } from "./ConsolidatedPrice";
import { DexAccordionGroup } from "./DexAccordion";
import { DexActivityHistory } from "./DexActivityHistory";
import { RewardsPanel } from "./RewardsPanel";
import { WalletPayouts, openPayouts } from "./WalletPayouts";
import { formatUsdE8, percentText } from "./liquidityFormat";

/** Pools where the user holds a position and the spread exceeds the threshold. */
function SpreadAlerts({
  owner,
  pools,
}: { owner: Principal; pools: ReadonlyArray<PoolView> }) {
  const t = useDict(DEX_TEXT);
  const alerts = useMyPoolSpreadAlerts(owner.toText());
  if (!alerts.data || alerts.data.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2" data-ocid="pools.spread_alerts.list">
      {alerts.data.map((alert, i) => {
        const pool = pools.find((p) => p.id === alert.poolId);
        const name = pool
          ? `${pool.token0.symbol}/${pool.token1.symbol}`
          : `TTTI-T/${alert.counterSymbol}`;
        return (
          <li
            key={alert.poolId.toString()}
            className="callout-warning flex flex-col gap-1 px-3 py-2 text-xs break-words"
            data-ocid={`pools.spread_alerts.item.${i + 1}`}
          >
            <p className="flex items-center gap-1.5 font-medium">
              <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t.spreadAlertTitle}
            </p>
            <p>
              {t.spreadAlert(
                name,
                formatSignedBps(alert.spreadBps),
                percentText(alert.thresholdBps),
              )}
            </p>
            <p className="tabular-nums text-muted-foreground">
              {t.spreadAlertPrices(
                formatUsdE8(alert.poolPriceUsdE8),
                formatUsdE8(alert.consolidatedPriceUsdE8),
              )}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * "My space" at the top of the pool list, for a signed-in user, shown only
 * when there is something to look at: a position, fees to claim, an alert
 * or a send to the wallet still under way.
 */
export function MySpace({
  owner,
  pools,
}: {
  owner: Principal;
  pools: ReadonlyArray<PoolView>;
}) {
  const t = useDict(DEX_TEXT);
  const ownerText = owner.toText();
  const positions = useDexPositionsOf(owner);
  const bonus = useMyLpBonus(ownerText);
  const alerts = useMyPoolSpreadAlerts(ownerText);
  const payouts = useMyWalletPayouts(ownerText);

  const hasPositions = (positions.data ?? []).some((p) => p.shares > 0n);
  const hasBonus =
    !!bonus.data &&
    (bonus.data.claimableE8s > 0n || bonus.data.claimedE8s > 0n);
  const hasAlerts = (alerts.data?.length ?? 0) > 0;
  const hasPayouts =
    payouts.isError ||
    openPayouts(payouts.data).length > 0 ||
    (payouts.data?.carries ?? []).some((c) => c.amount > 0n);
  if (!hasPositions && !hasBonus && !hasAlerts && !hasPayouts) return null;

  return (
    <div
      className="flex flex-col gap-6 rounded-lg border border-border bg-card p-5 md:p-6"
      data-ocid="pools.my_space.panel"
    >
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-xl tracking-wide">{t.mySpaceTitle}</h2>
        <p
          className="text-xs text-muted-foreground"
          data-ocid="pools.my_space.privacy"
        >
          {t.privacyPositions} {t.privacyDeposit}
        </p>
      </div>
      <SpreadAlerts owner={owner} pools={pools} />
      <WalletPayouts data={payouts.data} isError={payouts.isError} />
      {(hasPositions || hasBonus) && (
        <RewardsPanel owner={owner} pools={pools} />
      )}
      <DexAccordionGroup>
        <DexActivityHistory owner={owner} />
      </DexAccordionGroup>
    </div>
  );
}
