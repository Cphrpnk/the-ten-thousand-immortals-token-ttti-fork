import { Principal } from "@icp-sdk/core/principal";
import { Coins, Database, RefreshCw, Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  type V24AdminSnapshot,
  useV24AdminMutations,
} from "../../../hooks/useV24Admin";
import { useLanguage } from "../../../i18n/core";
import { formatUnits, formatUsdE8, parseUnits } from "../../../lib/token";
import {
  type CoreAssetKey,
  type V24RuntimeConfig,
  V24_ASSETS,
  V24_CORE_ASSET_ORDER,
  assetKindFromKey,
  assetKindKey,
  resolveLedgerId,
  xrcSymbolForKey,
} from "../../../lib/v24";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../ui/table";

export function V24RegistryAndOracle({
  snapshot,
  config,
  isGovernance,
}: {
  snapshot: V24AdminSnapshot;
  config: V24RuntimeConfig | null;
  isGovernance: boolean;
}) {
  const { lang } = useLanguage();
  const {
    syncAllCoreAssetsFromConfig,
    registerCoreAsset,
    whitelistExtraAsset,
    refreshXrcAndValuation,
    setMockXrcRate,
  } = useV24AdminMutations();

  const [assetKey, setAssetKey] = useState<CoreAssetKey>("ICP");
  const [ledgerInput, setLedgerInput] = useState("");
  const [feeInput, setFeeInput] = useState("10000");
  const [extraAssetInput, setExtraAssetInput] = useState("");

  const [mockAsset, setMockAsset] =
    useState<Exclude<CoreAssetKey, "TTI">>("ICP");
  const [mockPriceUsd, setMockPriceUsd] = useState("10.00");

  const registryByKey = new Map(
    snapshot.assetRegistry.map((e) => [assetKindKey(e.asset), e]),
  );

  const hasMismatch = V24_CORE_ASSET_ORDER.some((k) => {
    const entry = registryByKey.get(k);
    const expected = config ? resolveLedgerId(config, k) : undefined;
    return (
      !entry ||
      !entry.enabled ||
      (expected && entry.ledger.toText() !== expected)
    );
  });

  const handleRegisterCustom = () => {
    try {
      const ledger = Principal.fromText(ledgerInput.trim());
      const transfer_fee = BigInt(feeInput.trim() || "0");
      const decimals = V24_ASSETS[assetKey].decimals;
      void registerCoreAsset
        .mutateAsync({
          target: "all",
          entry: {
            asset: assetKindFromKey(assetKey),
            ledger,
            decimals,
            transfer_fee,
            enabled: true,
          },
        })
        .then(() => {
          toast.success(`Registered ${assetKey} across all core canisters.`);
          setLedgerInput("");
        })
        .catch((e: Error) => toast.error(e.message));
    } catch {
      toast.error("Provide a valid Principal ID and integer transfer fee.");
    }
  };

  const handleWhitelistExtra = () => {
    try {
      const p = Principal.fromText(extraAssetInput.trim());
      void whitelistExtraAsset
        .mutateAsync(p)
        .then(() => {
          toast.success("Whitelisted satellite asset in dex-core.");
          setExtraAssetInput("");
        })
        .catch((e: Error) => toast.error(e.message));
    } catch {
      toast.error("Invalid ledger Principal ID.");
    }
  };

  const handleSetMockRate = () => {
    const symbol = xrcSymbolForKey(mockAsset);
    if (!symbol) return;
    const rateE8s = parseUnits(mockPriceUsd.trim(), 8);
    if (rateE8s === null || rateE8s <= 0n) {
      toast.error("Enter a positive USD price (up to 8 decimals).");
      return;
    }
    void setMockXrcRate
      .mutateAsync({ symbol, rateE8s })
      .then(() =>
        toast.success(`Updated xrc-mock ${symbol}/USD = $${mockPriceUsd}`),
      )
      .catch((e: Error) => toast.error(e.message));
  };

  return (
    <div className="space-y-6">
      <Card className="rounded-lg border-border bg-card shadow-subtle">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 font-display text-base">
              <Database className="h-4 w-4 text-primary" />
              Core Asset Registry
            </CardTitle>
            <CardDescription>
              Registered ledgers inside dex-core compared against frontend
              runtime canister IDs.
            </CardDescription>
          </div>
          {isGovernance && (
            <Button
              type="button"
              size="sm"
              variant={hasMismatch ? "default" : "outline"}
              disabled={syncAllCoreAssetsFromConfig.isPending}
              onClick={() =>
                void syncAllCoreAssetsFromConfig
                  .mutateAsync()
                  .then(() =>
                    toast.success(
                      "Synced all 5 collateral ledgers across dex, reserve & lending.",
                    ),
                  )
                  .catch((e: Error) => toast.error(e.message))
              }
              data-ocid="admin.sync_assets_button"
            >
              Sync 5 Collateral Ledgers
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="overflow-x-auto rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Asset</TableHead>
                  <TableHead>Registered Ledger</TableHead>
                  <TableHead>Decimals</TableHead>
                  <TableHead>Fee</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {V24_CORE_ASSET_ORDER.map((k) => {
                  const entry = registryByKey.get(k);
                  const expected = config
                    ? resolveLedgerId(config, k)
                    : undefined;
                  const matches = Boolean(
                    entry && expected && entry.ledger.toText() === expected,
                  );
                  return (
                    <TableRow key={k}>
                      <TableCell className="font-medium">{k}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {entry ? entry.ledger.toText() : "Not registered"}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {entry ? entry.decimals : V24_ASSETS[k].decimals}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {entry
                          ? formatUnits(
                              entry.transfer_fee,
                              entry.decimals,
                              6,
                              lang,
                            )
                          : "—"}
                      </TableCell>
                      <TableCell>
                        {!entry ? (
                          <Badge variant="destructive" className="text-[10px]">
                            Missing
                          </Badge>
                        ) : !entry.enabled ? (
                          <Badge variant="secondary" className="text-[10px]">
                            Disabled
                          </Badge>
                        ) : matches ? (
                          <Badge
                            variant="outline"
                            className="border-success/50 text-[10px] text-success"
                          >
                            Synced
                          </Badge>
                        ) : (
                          <Badge variant="destructive" className="text-[10px]">
                            Mismatch
                          </Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {isGovernance && (
            <div className="grid gap-6 border-t border-border pt-4 lg:grid-cols-2">
              <div className="space-y-3">
                <Label>Register / Update Core Asset (All 3 Canisters)</Label>
                <div className="grid gap-2 sm:grid-cols-[120px_1fr_110px]">
                  <Select
                    value={assetKey}
                    onValueChange={(v) => setAssetKey(v as CoreAssetKey)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {V24_CORE_ASSET_ORDER.map((k) => (
                        <SelectItem key={k} value={k}>
                          {k}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    placeholder="Ledger canister principal"
                    value={ledgerInput}
                    onChange={(e) => setLedgerInput(e.target.value)}
                    className="font-mono text-xs"
                  />
                  <Input
                    placeholder="Fee (e8s)"
                    value={feeInput}
                    onChange={(e) => setFeeInput(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={registerCoreAsset.isPending}
                  onClick={handleRegisterCustom}
                >
                  Register Core Asset
                </Button>
              </div>

              <div className="space-y-3">
                <Label htmlFor="admin-whitelist-extra">
                  Whitelist Satellite Extra Asset (Phase 4+)
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="admin-whitelist-extra"
                    placeholder="ICRC ledger principal"
                    value={extraAssetInput}
                    onChange={(e) => setExtraAssetInput(e.target.value)}
                    className="font-mono text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={whitelistExtraAsset.isPending}
                    onClick={handleWhitelistExtra}
                  >
                    Whitelist
                  </Button>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="rounded-lg border-border bg-card shadow-subtle">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 font-display text-base">
              <Coins className="h-4 w-4 text-primary" />
              Oracle Cache (XRC){config?.isLocal ? " & Local Mock Control" : ""}
            </CardTitle>
            <CardDescription>
              Cached USD spot prices in dex-core
              {config?.isLocal
                ? " and direct xrc-mock rate injection for local replica testing."
                : "."}
            </CardDescription>
          </div>
          {isGovernance && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={refreshXrcAndValuation.isPending}
              onClick={() =>
                void refreshXrcAndValuation
                  .mutateAsync()
                  .then(() => toast.success("Refreshed XRC cache & valuation."))
                  .catch((e: Error) => toast.error(e.message))
              }
            >
              <RefreshCw
                className={`mr-1.5 h-3.5 w-3.5 ${refreshXrcAndValuation.isPending ? "animate-spin" : ""}`}
              />
              Refresh XRC Now
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {snapshot.xrcPrices.map(([kind, rate]) => {
              const key = assetKindKey(kind);
              const fetchedMs = Number(rate.fetched_at_ns / 1_000_000n);
              return (
                <div
                  key={key}
                  className="rounded-lg border border-border bg-muted/20 p-3"
                >
                  <p className="text-xs font-medium text-muted-foreground">
                    {key} / USD
                  </p>
                  <p className="mt-1 font-mono text-base font-semibold tabular-nums">
                    {formatUsdE8(
                      rate.price_usd_e8s,
                      key === "ckUSDC" || key === "ckUSDT" ? 4 : 2,
                      lang,
                    )}
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {new Date(fetchedMs).toLocaleTimeString()}
                  </p>
                </div>
              );
            })}
            {snapshot.xrcPrices.length === 0 && (
              <p className="col-span-full text-sm text-muted-foreground">
                No cached XRC prices found yet.
              </p>
            )}
          </div>

          {config?.isLocal && config.canisters["xrc-mock"] && (
            <div
              className="space-y-3 rounded-lg border border-dashed border-gold bg-muted/20 p-4"
              data-ocid="admin.xrc_mock_panel"
            >
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                <span className="text-sm font-semibold">
                  Local `xrc-mock` Rate Override
                </span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {config.canisters["xrc-mock"]}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Updates the local XRC mock spot rate and immediately triggers{" "}
                <code className="font-mono">refresh_xrc_now</code> &amp;{" "}
                <code className="font-mono">refresh_valuation</code>.
              </p>
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-36 space-y-1">
                  <Label>Asset</Label>
                  <Select
                    value={mockAsset}
                    onValueChange={(v) =>
                      setMockAsset(v as Exclude<CoreAssetKey, "TTI">)
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {V24_CORE_ASSET_ORDER.filter((k) => k !== "TTI").map(
                        (k) => (
                          <SelectItem key={k} value={k}>
                            {k}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                </div>
                <div className="w-44 space-y-1">
                  <Label htmlFor="admin-mock-usd">USD Price</Label>
                  <Input
                    id="admin-mock-usd"
                    value={mockPriceUsd}
                    onChange={(e) => setMockPriceUsd(e.target.value)}
                    placeholder="100000.00"
                    className="font-mono text-xs"
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={setMockXrcRate.isPending}
                  onClick={handleSetMockRate}
                  data-ocid="admin.xrc_mock_apply_button"
                >
                  Set Mock Rate &amp; Sync
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
