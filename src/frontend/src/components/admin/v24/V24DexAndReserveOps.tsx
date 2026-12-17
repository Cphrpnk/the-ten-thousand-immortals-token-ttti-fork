import { AlertTriangle, Gavel, Layers, ScrollText, Vault } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  type V24AdminSnapshot,
  useV24AdminMutations,
} from "../../../hooks/useV24Admin";
import { useLanguage } from "../../../i18n/core";
import { formatUnits, formatUsdE8, parseUnits } from "../../../lib/token";
import { V24_ASSETS, assetKindKey, pairKeyString } from "../../../lib/v24";
import { AmountSlider } from "../../AmountSlider";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../../ui/card";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../ui/tabs";

export function V24DexAndReserveOps({
  snapshot,
  isGovernance,
}: {
  snapshot: V24AdminSnapshot;
  isGovernance: boolean;
}) {
  const { lang } = useLanguage();
  const {
    setPoolQuarantine,
    announceDelisting,
    executeDelisting,
    claimCreatorFees,
    runDeferredConversion,
    openReturnedTtiAuction,
    openSeizedIsAuction,
    processRedemptionQueue,
  } = useV24AdminMutations();

  const [auditTab, setAuditTab] = useState<"dex" | "reserve" | "lending">(
    "dex",
  );
  const [seizedAmountText, setSeizedAmountText] = useState("");
  const [seizedDurationMin, setSeizedDurationMin] = useState("10");

  const cov = snapshot.acquisitionCoverage;
  const seizure = snapshot.seizureStats;
  const rQueue = snapshot.redemptionQueue;
  const seizedAmount = parseUnits(seizedAmountText, 8);
  const seizedDurationMins = Number(seizedDurationMin);
  const seizedDurationNs =
    Number.isFinite(seizedDurationMins) && seizedDurationMins > 0
      ? BigInt(Math.round(seizedDurationMins)) * 60n * 1_000_000_000n
      : undefined;
  const canOpenSeizedIs =
    seizedAmount !== null &&
    seizedAmount > 0n &&
    seizure !== null &&
    seizedAmount <= seizure.reserve_free_is;

  return (
    <div className="space-y-6">
      <Card className="rounded-lg border-border bg-card shadow-subtle">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 font-display text-base">
              <Layers className="h-4 w-4 text-primary" />
              Core IS Pools &amp; Fee Routing
            </CardTitle>
            <CardDescription>
              Live Core pools, quarantine status, delisting controls, and
              cumulative fee splits.
            </CardDescription>
          </div>
          {isGovernance && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={claimCreatorFees.isPending}
              onClick={() =>
                void claimCreatorFees
                  .mutateAsync()
                  .then((claimed) =>
                    toast.success(
                      `Claimed creator fees (${claimed.length} asset buckets).`,
                    ),
                  )
                  .catch((e: Error) => toast.error(e.message))
              }
            >
              Claim Creator Fees
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="overflow-x-auto rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Pair</TableHead>
                  <TableHead>TVL</TableHead>
                  <TableHead>Safe TVL</TableHead>
                  <TableHead>Weight</TableHead>
                  <TableHead>Status</TableHead>
                  {isGovernance && (
                    <TableHead className="text-right">Controls</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {snapshot.pools.map((pool) => {
                  const key = pairKeyString(pool.pair);
                  const isHealthy = "Healthy" in pool.quarantine;
                  const delisting = pool.delisting_deadline_ns.length > 0;
                  return (
                    <TableRow key={key}>
                      <TableCell className="font-medium">{key}</TableCell>
                      <TableCell className="font-mono text-xs tabular-nums">
                        {formatUsdE8(pool.tvl_usd_e8s, 2, lang)}
                      </TableCell>
                      <TableCell className="font-mono text-xs tabular-nums">
                        {formatUsdE8(pool.safe_tvl_usd_e8s, 2, lang)}
                      </TableCell>
                      <TableCell className="font-mono text-xs tabular-nums">
                        {(Number(pool.weight_bps) / 100).toFixed(2)}%
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          <Badge
                            variant={isHealthy ? "outline" : "destructive"}
                            className="text-[10px]"
                          >
                            {isHealthy ? "Healthy" : "Quarantined"}
                          </Badge>
                          {delisting && (
                            <Badge variant="secondary" className="text-[10px]">
                              Delisting
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      {isGovernance && (
                        <TableCell className="text-right">
                          <div className="inline-flex gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={setPoolQuarantine.isPending}
                              onClick={() =>
                                void setPoolQuarantine
                                  .mutateAsync({
                                    pair: pool.pair,
                                    quarantine: isHealthy
                                      ? {
                                          Quarantined: {
                                            triggered_at_ns:
                                              BigInt(Date.now()) * 1_000_000n,
                                            reason: "Governance manual review",
                                          },
                                        }
                                      : { Healthy: null },
                                  })
                                  .then(() =>
                                    toast.success(
                                      `${key} marked ${isHealthy ? "Quarantined" : "Healthy"}.`,
                                    ),
                                  )
                                  .catch((e: Error) => toast.error(e.message))
                              }
                            >
                              {isHealthy ? "Quarantine" : "Clear"}
                            </Button>
                            {!delisting ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={announceDelisting.isPending}
                                onClick={() =>
                                  void announceDelisting
                                    .mutateAsync(pool.pair)
                                    .then(() =>
                                      toast.success(
                                        `Announced delisting for ${key}.`,
                                      ),
                                    )
                                    .catch((e: Error) => toast.error(e.message))
                                }
                              >
                                Announce Delist
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                disabled={executeDelisting.isPending}
                                onClick={() =>
                                  void executeDelisting
                                    .mutateAsync(pool.pair)
                                    .then(() =>
                                      toast.success(
                                        `Executed delisting for ${key}.`,
                                      ),
                                    )
                                    .catch((e: Error) => toast.error(e.message))
                                }
                              >
                                Execute Delist
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
                {snapshot.pools.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={isGovernance ? 6 : 5}
                      className="text-center text-sm text-muted-foreground"
                    >
                      No live Core IS pools yet ({snapshot.dormantPairs.length}{" "}
                      dormant whitelisted pairs ready for bootstrap).
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          {snapshot.feeStats && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs">
                <p className="text-muted-foreground">TTI Fixed Swap Fees</p>
                <p className="mt-1 font-mono text-sm font-semibold">
                  {formatUnits(
                    snapshot.feeStats.total_tti_fixed_fees,
                    8,
                    4,
                    lang,
                  )}{" "}
                  TTI
                </p>
              </div>
              <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs">
                <p className="text-muted-foreground">LP Fee Buckets</p>
                <p className="mt-1 font-mono text-xs">
                  {snapshot.feeStats.total_lp_fees.length > 0
                    ? snapshot.feeStats.total_lp_fees
                        .map(([k, v]) => {
                          const ak = assetKindKey(k);
                          return `${formatUnits(v, V24_ASSETS[ak].decimals, 4, lang)} ${ak}`;
                        })
                        .join(" · ")
                    : "None yet"}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs">
                <p className="text-muted-foreground">Creator Fee Buckets</p>
                <p className="mt-1 font-mono text-xs">
                  {snapshot.feeStats.total_creator_fees.length > 0
                    ? snapshot.feeStats.total_creator_fees
                        .map(([k, v]) => {
                          const ak = assetKindKey(k);
                          return `${formatUnits(v, V24_ASSETS[ak].decimals, 4, lang)} ${ak}`;
                        })
                        .join(" · ")
                    : "None yet"}
                </p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="rounded-lg border-border bg-card shadow-subtle">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 font-display text-base">
                <Vault className="h-4 w-4 text-primary" />
                Reserve Queues &amp; Coverage
              </CardTitle>
              <CardDescription>
                ckBTC conversion queue, redemption queue, and acquisition
                coverage.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border bg-muted/20 p-3">
                <p className="text-muted-foreground">
                  ckBTC Acquisition Coverage
                </p>
                <p className="mt-1 font-mono text-sm font-semibold">
                  {cov
                    ? `${(Number(cov.coverage_bps) / 100).toFixed(2)}%`
                    : "—"}
                </p>
                <p className="mt-1 text-muted-foreground">
                  Reserve:{" "}
                  {cov
                    ? `${formatUnits(cov.reserve_value_in_ckbtc_e8s, 8, 4, lang)} ckBTC`
                    : "—"}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-muted/20 p-3">
                <p className="text-muted-foreground">Redemption Queue</p>
                <p className="mt-1 font-mono text-sm font-semibold">
                  {rQueue ? `${rQueue.entries.length} queued` : "—"}
                </p>
                <p className="mt-1 text-muted-foreground">
                  Total owed:{" "}
                  {rQueue
                    ? `${formatUnits(rQueue.total_queued_ckbtc_e8s, 8, 4, lang)} ckBTC`
                    : "—"}
                </p>
              </div>
            </div>

            {snapshot.conversionQueue.length > 0 && (
              <div className="rounded-md border border-border p-3">
                <p className="mb-2 font-medium">Deferred Conversion Queue</p>
                <div className="space-y-1 font-mono">
                  {snapshot.conversionQueue.map((c) => {
                    const ak = assetKindKey(c.asset);
                    return (
                      <div key={ak} className="flex justify-between">
                        <span>{ak}</span>
                        <span>
                          free{" "}
                          {formatUnits(
                            c.a_free,
                            V24_ASSETS[ak].decimals,
                            4,
                            lang,
                          )}{" "}
                          · {formatUsdE8(c.usd_value_e8s, 2, lang)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {isGovernance && (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={runDeferredConversion.isPending}
                  onClick={() =>
                    void runDeferredConversion
                      .mutateAsync()
                      .then((runs) =>
                        toast.success(
                          `Conversion pass complete (${runs.length} assets checked).`,
                        ),
                      )
                      .catch((e: Error) => toast.error(e.message))
                  }
                >
                  Run Deferred Conversion
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={processRedemptionQueue.isPending}
                  onClick={() =>
                    void processRedemptionQueue
                      .mutateAsync(25n)
                      .then((n) =>
                        toast.success(
                          `Processed ${n.toString()} queued redemption(s).`,
                        ),
                      )
                      .catch((e: Error) => toast.error(e.message))
                  }
                >
                  Process Redemption Queue
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-lg border-border bg-card shadow-subtle">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display text-base">
              <Gavel className="h-4 w-4 text-primary" />
              Returned-TTI Auctions &amp; Seizure Vaults
            </CardTitle>
            <CardDescription>
              Returned-TTI vault balance, Phase 2 auction launcher, and default
              seizure vaults.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border bg-muted/20 p-3">
                <p className="text-muted-foreground">Returned TTI Vault</p>
                <p className="mt-1 font-mono text-sm font-semibold">
                  {snapshot.reserveConfig
                    ? `${formatUnits(snapshot.reserveConfig.returned_tti_vault_e8s, 8, 4, lang)} TTI`
                    : "—"}
                </p>
                <p className="mt-1 text-muted-foreground">
                  Remainder:{" "}
                  {snapshot.reserveConfig
                    ? `${formatUnits(snapshot.reserveConfig.primary_mint_remainder_e8s, 8, 4, lang)} TTI`
                    : "—"}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-muted/20 p-3">
                <p className="text-muted-foreground">Seizure Vaults</p>
                <p className="mt-1 font-mono text-sm font-semibold">
                  {seizure
                    ? `${seizure.open_defaults_count.toString()} open default(s)`
                    : "—"}
                </p>
                <p className="mt-1 text-muted-foreground">
                  Reserve Free IS:{" "}
                  {seizure
                    ? `${formatUnits(seizure.reserve_free_is, 8, 2, lang)} IS`
                    : "—"}
                </p>
              </div>
            </div>

            {isGovernance && (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={openReturnedTtiAuction.isPending}
                  onClick={() =>
                    void openReturnedTtiAuction
                      .mutateAsync()
                      .then((id) =>
                        toast.success(
                          `Opened returned-TTI auction #${id.toString()}.`,
                        ),
                      )
                      .catch((e: Error) => toast.error(e.message))
                  }
                >
                  Open Returned-TTI Auction
                </Button>
                {snapshot.reserveHealth &&
                  "Phase1Launch" in snapshot.reserveHealth.phase && (
                    <span className="inline-flex items-center gap-1 text-muted-foreground">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                      Requires Phase2Auctions+
                    </span>
                  )}
              </div>
            )}

            {isGovernance && (
              <div
                className="space-y-3 rounded-lg border border-border bg-muted/20 p-3"
                data-ocid="admin.seized_is.panel"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium text-foreground">
                    Open Seized-IS Auction
                  </p>
                  <span className="font-mono text-muted-foreground">
                    Available ReserveFreeIS:{" "}
                    {seizure
                      ? `${formatUnits(seizure.reserve_free_is, 8, 4, lang)} IS`
                      : "—"}
                  </span>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[160px] flex-1 space-y-1">
                    <Label htmlFor="admin-seized-is-amount">IS amount</Label>
                    <Input
                      id="admin-seized-is-amount"
                      inputMode="decimal"
                      value={seizedAmountText}
                      onChange={(event) =>
                        setSeizedAmountText(event.target.value)
                      }
                      placeholder="0.00"
                      className="h-9 border-gold bg-background/60 font-mono"
                      data-ocid="admin.seized_is.amount_input"
                    />
                  </div>
                  <div className="w-28 space-y-1">
                    <Label htmlFor="admin-seized-is-duration">
                      Duration (min)
                    </Label>
                    <Input
                      id="admin-seized-is-duration"
                      inputMode="numeric"
                      value={seizedDurationMin}
                      onChange={(event) =>
                        setSeizedDurationMin(event.target.value)
                      }
                      placeholder="10"
                      className="h-9 border-gold bg-background/60 font-mono"
                      data-ocid="admin.seized_is.duration_input"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={openSeizedIsAuction.isPending || !canOpenSeizedIs}
                    onClick={() => {
                      if (seizedAmount === null) return;
                      void openSeizedIsAuction
                        .mutateAsync({
                          amountIs: seizedAmount,
                          durationNs: seizedDurationNs,
                        })
                        .then((id) => {
                          toast.success(
                            `Opened seized-IS auction #${id.toString()}.`,
                          );
                          setSeizedAmountText("");
                        })
                        .catch((e: Error) => toast.error(e.message));
                    }}
                    data-ocid="admin.seized_is.open_button"
                  >
                    {openSeizedIsAuction.isPending
                      ? "Opening..."
                      : "Open Seized-IS Auction"}
                  </Button>
                </div>
                <AmountSlider
                  valueText={seizedAmountText}
                  onChangeText={setSeizedAmountText}
                  decimals={8}
                  max={seizure?.reserve_free_is}
                  disabled={openSeizedIsAuction.isPending}
                  label="Seized-IS lot size"
                  formatValue={(value) =>
                    `${formatUnits(value, 8, 4, lang)} IS`
                  }
                  ocid="admin.seized_is.amount_slider"
                />
                <p className="text-muted-foreground">
                  Draws only from ReserveFreeIS. The floor is 95% of
                  V_IS_recoverable; settlement is in non-TTI Core assets and TTI
                  bids are banned. Empty duration uses the 24h default.
                </p>
                {seizure && seizure.reserve_free_is === 0n && (
                  <p className="text-muted-foreground">
                    No ReserveFreeIS yet — defaults (3% fee) and expired
                    defaults fund it.
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="rounded-lg border-border bg-card shadow-subtle">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-display text-base">
            <ScrollText className="h-4 w-4 text-primary" />
            Protocol Audit Log
          </CardTitle>
          <CardDescription>
            Recent on-chain audit strings emitted by dex-core, reserve-core, and
            lending-core.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs
            value={auditTab}
            onValueChange={(v) =>
              setAuditTab(v as "dex" | "reserve" | "lending")
            }
          >
            <TabsList>
              <TabsTrigger value="dex">
                dex-core ({snapshot.dexEvents.length})
              </TabsTrigger>
              <TabsTrigger value="reserve">
                reserve-core ({snapshot.reserveEvents.length})
              </TabsTrigger>
              <TabsTrigger value="lending">
                lending-core ({snapshot.lendingEvents.length})
              </TabsTrigger>
            </TabsList>
            {(
              [
                { key: "dex", rows: snapshot.dexEvents },
                { key: "reserve", rows: snapshot.reserveEvents },
                { key: "lending", rows: snapshot.lendingEvents },
              ] as const
            ).map((tab) => (
              <TabsContent key={tab.key} value={tab.key} className="mt-3">
                {tab.rows.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No audit events recorded on {tab.key}-core yet.
                  </p>
                ) : (
                  <div className="max-h-72 space-y-1.5 overflow-y-auto rounded-md border border-border bg-muted/20 p-3 font-mono text-xs">
                    {[...tab.rows].reverse().map((line, i) => (
                      <div
                        key={`${tab.key}-${i}-${line.slice(0, 24)}`}
                        className="border-b border-border/40 pb-1 last:border-b-0 last:pb-0"
                      >
                        {line}
                      </div>
                    ))}
                  </div>
                )}
              </TabsContent>
            ))}
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
