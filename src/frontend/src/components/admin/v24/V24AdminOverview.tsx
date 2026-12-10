import { Activity, Check, Copy, Link2, RefreshCw, Zap } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  type V24AdminSnapshot,
  phaseToKey,
  useV24AdminMutations,
} from "../../../hooks/useV24Admin";
import { useLanguage } from "../../../i18n/core";
import { formatUnits, formatUsdE8 } from "../../../lib/token";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../../ui/card";

function CopyPrincipal({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Failed to copy principal");
    }
  };
  return (
    <button
      type="button"
      onClick={() => void copy()}
      className="inline-flex items-center gap-1 rounded border border-border/60 bg-background/60 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground hover:border-primary/50 hover:text-foreground"
      title={value}
    >
      <span className="max-w-[180px] truncate">{value}</span>
      {copied ? (
        <Check className="h-3 w-3 text-success" />
      ) : (
        <Copy className="h-3 w-3" />
      )}
    </button>
  );
}

export function V24AdminOverview({
  snapshot,
  isGovernance,
  canisterIds,
}: {
  snapshot: V24AdminSnapshot;
  isGovernance: boolean;
  canisterIds: Record<string, string | undefined>;
}) {
  const { lang } = useLanguage();
  const {
    refreshXrcAndValuation,
    syncEpochsAndRoute,
    wireCanistersFromConfig,
  } = useV24AdminMutations();

  const canisters = [
    {
      name: "dex-core",
      id: canisterIds["dex-core"],
      health: snapshot.dexHealth,
      extra: snapshot.dexConfig
        ? `Epoch #${snapshot.globalIs?.current_epoch.toString() ?? "0"} · Pools: ${snapshot.pools.length}`
        : "Config unavailable",
    },
    {
      name: "reserve-core",
      id: canisterIds["reserve-core"],
      health: snapshot.reserveHealth,
      extra: snapshot.reserveConfig
        ? `Minted: ${formatUnits(snapshot.reserveConfig.total_minted_e8s, 8, 2, lang)} TTI`
        : "Config unavailable",
    },
    {
      name: "lending-core",
      id: canisterIds["lending-core"],
      health: snapshot.lendingHealth,
      extra: snapshot.lendingConfig
        ? `Max LTV: ${(Number(snapshot.lendingConfig.origin_max_ltv_bps) / 100).toFixed(0)}% / Seize: ${(Number(snapshot.lendingConfig.seizure_ltv_bps) / 100).toFixed(0)}%`
        : "Config unavailable",
    },
  ];

  const wiringMismatch = Boolean(
    (canisterIds["reserve-core"] &&
      snapshot.dexConfig?.reserve_core?.[0]?.toText() !==
        canisterIds["reserve-core"]) ||
      (canisterIds["lending-core"] &&
        snapshot.dexConfig?.lending_core?.[0]?.toText() !==
          canisterIds["lending-core"]) ||
      (canisterIds["lending-core"] &&
        snapshot.reserveConfig?.lending_core?.[0]?.toText() !==
          canisterIds["lending-core"]),
  );

  const b = snapshot.intrinsicB;
  const isVal = snapshot.isValuations;
  const excess = snapshot.reserveExcess;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        {canisters.map((c) => {
          const paused = c.health?.paused ?? false;
          const phase = phaseToKey(c.health?.phase);
          return (
            <Card
              key={c.name}
              className="rounded-lg border-border bg-card shadow-subtle"
              data-ocid={`admin.canister.${c.name}`}
            >
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="font-display text-base">
                    {c.name}
                  </CardTitle>
                  <Badge
                    variant={paused ? "destructive" : "secondary"}
                    className="font-mono text-[10px]"
                  >
                    {paused ? "Paused" : "Active"}
                  </Badge>
                </div>
                <CardDescription className="flex flex-wrap items-center gap-1.5 pt-1">
                  {c.id ? <CopyPrincipal value={c.id} /> : <span>—</span>}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Phase</span>
                  <Badge variant="outline" className="font-mono text-[11px]">
                    {phase}
                  </Badge>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Governance</span>
                  {c.health?.governance ? (
                    <CopyPrincipal value={c.health.governance.toText()} />
                  ) : (
                    <span>—</span>
                  )}
                </div>
                <p className="pt-1 text-muted-foreground">{c.extra}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card className="rounded-lg border-border bg-card shadow-subtle">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 font-display text-base">
              <Activity className="h-4 w-4 text-primary" />
              Protocol Valuation &amp; Actions
            </CardTitle>
            <CardDescription>
              Live Intrinsic B, Reserve Redemption Floor, Global IS &amp; PPL
              state.
            </CardDescription>
          </div>
          {isGovernance && (
            <div className="flex flex-wrap gap-2">
              {wiringMismatch && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void wireCanistersFromConfig
                      .mutateAsync()
                      .then(() =>
                        toast.success("Cross-canister wiring synchronized."),
                      )
                      .catch((err: Error) => toast.error(err.message))
                  }
                  disabled={wireCanistersFromConfig.isPending}
                  data-ocid="admin.wire_canisters_button"
                >
                  <Link2 className="mr-1.5 h-3.5 w-3.5" />
                  Sync Canister Wiring
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  void syncEpochsAndRoute
                    .mutateAsync()
                    .then((ep) =>
                      toast.success(
                        `Synced fee epochs cleanly (epoch #${ep.toString()}).`,
                      ),
                    )
                    .catch((err: Error) => toast.error(err.message))
                }
                disabled={syncEpochsAndRoute.isPending}
                data-ocid="admin.sync_epochs_button"
              >
                <Zap className="mr-1.5 h-3.5 w-3.5" />
                Sync Epochs &amp; Route
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  void refreshXrcAndValuation
                    .mutateAsync()
                    .then(() =>
                      toast.success("Refreshed XRC & reserve valuation."),
                    )
                    .catch((err: Error) => toast.error(err.message))
                }
                disabled={refreshXrcAndValuation.isPending}
                data-ocid="admin.refresh_valuation_button"
              >
                <RefreshCw
                  className={`mr-1.5 h-3.5 w-3.5 ${refreshXrcAndValuation.isPending ? "animate-spin" : ""}`}
                />
                Refresh XRC &amp; Valuation
              </Button>
            </div>
          )}
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-border bg-muted/20 p-3">
              <p className="admin-stat-label">Intrinsic B / TTI</p>
              <p className="admin-stat-value">
                {b ? formatUsdE8(b.b_usd_e8s, 4, lang) : "—"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Redeem floor:{" "}
                {b ? formatUsdE8(b.r_redeem_usd_e8s, 4, lang) : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-muted/20 p-3">
              <p className="admin-stat-label">Effective Reserve (R_eff)</p>
              <p className="admin-stat-value">
                {b ? formatUsdE8(b.r_eff_usd_e8s, 2, lang) : "—"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                A_free: {b ? formatUsdE8(b.a_free_usd_e8s, 2, lang) : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-muted/20 p-3">
              <p className="admin-stat-label">Global IS Committed</p>
              <p className="admin-stat-value">
                {snapshot.globalIs
                  ? `${formatUnits(snapshot.globalIs.committed_total_is, 8, 2, lang)} IS`
                  : "—"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                V_IS_res:{" "}
                {isVal ? formatUsdE8(isVal.v_is_reserve_usd_e8s, 2, lang) : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-muted/20 p-3">
              <p className="admin-stat-label">Reserve Excess (E)</p>
              <p className="admin-stat-value">
                {excess
                  ? `${excess.is_deficit ? "-" : ""}${formatUsdE8(excess.excess_e_usd_e8s, 2, lang)}`
                  : "—"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                PPL IS:{" "}
                {snapshot.pplStatus
                  ? formatUnits(snapshot.pplStatus.ppl_is_balance, 8, 2, lang)
                  : "—"}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
