import type { Principal } from "@icp-sdk/core/principal";
import { useState } from "react";
import type { DexConfig, PoolView, PositionView } from "../../backend";
import { useDexPositionsOf, useMyDexEstimatedShares } from "../../hooks/useDex";
import { useDict } from "../../i18n/core";
import { DEX_TEXT } from "../../i18n/pages/dex";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Skeleton } from "../ui/skeleton";
import { ExtendLockDialog } from "./ExtendLockDialog";
import { MyPositionItem } from "./MyPositionItem";

/** The signed-in user's positions in one pool: one-click Withdraw to the wallet and Extend lock. */
export function MyPoolPositionsDialog({
  pool,
  owner,
  config,
  onClose,
}: {
  pool: PoolView;
  owner: Principal;
  config: DexConfig | undefined;
  onClose: () => void;
}) {
  const t = useDict(DEX_TEXT);
  const positions = useDexPositionsOf(owner);
  const shares = useMyDexEstimatedShares(owner.toText());
  const [extending, setExtending] = useState<PositionView | null>(null);
  const pair = `${pool.token0.symbol}/${pool.token1.symbol}`;
  const ownerText = owner.toText();
  const rows = (positions.data ?? [])
    .filter((p) => p.poolId === pool.id && p.shares > 0n)
    .sort((a, b) => (a.id === b.id ? 0 : a.id < b.id ? -1 : 1));

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-xl"
        data-ocid="pools.my_positions.dialog"
      >
        <DialogHeader>
          <DialogTitle className="font-display">
            {t.myPositionsTitle(pair)}
          </DialogTitle>
          <DialogDescription>{t.myPositionsNote}</DialogDescription>
        </DialogHeader>
        {positions.isPending ? (
          <Skeleton
            className="h-32 rounded-md"
            aria-label={t.positionsLoading}
            data-ocid="pools.my_positions.loading_state"
          />
        ) : positions.isError ? (
          <p
            className="callout-danger px-3 py-2 text-sm"
            data-ocid="pools.my_positions.error_state"
          >
            {t.positionsLoadError}
          </p>
        ) : rows.length === 0 ? (
          <p
            className="text-sm text-muted-foreground"
            data-ocid="pools.my_positions.empty_state"
          >
            {t.myPositionsEmpty}
          </p>
        ) : (
          <ul className="flex flex-col" data-ocid="pools.my_positions.list">
            {rows.map((p, i) => (
              <MyPositionItem
                key={p.id.toString()}
                position={p}
                pool={pool}
                index={i + 1}
                share={shares.data?.find((s) => s.positionId === p.id)}
                canExtend={!!config && p.owner.toText() === ownerText}
                onExtend={() => setExtending(p)}
              />
            ))}
          </ul>
        )}
        {rows.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {t.estimatedShareNote}
          </p>
        )}
      </DialogContent>
      {extending && config && (
        <ExtendLockDialog
          position={extending}
          minLockNs={config.minLockNs}
          maxLockNs={config.maxLockNs}
          onClose={() => setExtending(null)}
        />
      )}
    </Dialog>
  );
}
