import { Principal } from "@icp-sdk/core/principal";
import {
  AlertCircle,
  ArrowLeftRight,
  CheckCircle2,
  Coins,
  Droplets,
  Flame,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Sprout,
  Wallet,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AmountSlider } from "../components/AmountSlider";
import { Alert, AlertDescription, AlertTitle } from "../components/ui/alert";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Progress } from "../components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { Skeleton } from "../components/ui/skeleton";
import { Switch } from "../components/ui/switch";
import { SwapPanel } from "../components/wallet/SwapPanel";
import { TokenLogo } from "../components/wallet/TokenLogo";
import type {
  AssetKind,
  BootstrapStatusView,
  CorePoolView,
  OutZapMode,
  PoolPair,
  ProtocolPhase,
  SatellitePool,
} from "../declarations/v24";
import { useInternetIdentity } from "../hooks/useInternetIdentity";
import {
  type EscrowAssetEntry,
  type V24TokenDescriptor,
  useAddSatelliteLiquidityMutation,
  useBootstrapPledgeMutation,
  useBootstrapStatuses,
  useBurnGlobalIsMutation,
  useClaimFeeBasketMutation,
  useClaimFeesAsMutation,
  useCreateSatellitePoolMutation,
  useFinalizeBootstrapPoolMutation,
  useNettedZapMintIsMutation,
  useRemoveSatelliteLiquidityMutation,
  useV24,
  useV24EscrowBalances,
  useV24PoolsData,
  useV24Tokens,
  useV24Valuation,
  useWithdrawAutoCompoundIsMutation,
  useWithdrawBootstrapPledgeMutation,
} from "../hooks/useV24";
import { useWalletBalance } from "../hooks/useWallet";
import {
  formatDecimal,
  formatInteger,
  formatUnits,
  parseUnits,
  unitsInputValue,
} from "../lib/token";
import {
  ALL_CANONICAL_CORE_KEYS,
  type CoreAssetKey,
  NON_TTI_CORE_KEYS,
  POOL_OPEN_SIDE_USD_E8S,
  type V24AssetKey,
  V24_ASSETS,
  V24_CORE_ASSET_ORDER,
  applySlippageMinOut,
  assetKindFromKey,
  assetKindKey,
  coreAmountToUsdE8,
  isForbiddenPair,
  isPoolHealthy,
  makeCanonicalPoolPair,
  pairKeyString,
  resolveLedgerId,
  usdE8ToCoreAmountCeil,
} from "../lib/v24";

const CARD_CLASS =
  "rounded-xl border border-gold bg-gradient-surface shadow-elevated";
const GOLD_BUTTON =
  "gap-2 rounded-lg border border-gold-strong bg-gradient-primary font-semibold text-primary-foreground shadow-gold transition-smooth hover:shadow-gold-lg hover:brightness-110 disabled:shadow-none";

function formatUsdE8(usdE8: bigint): string {
  return `$${formatUnits(usdE8, 8, 2)}`;
}

function phaseLabel(phase: ProtocolPhase | undefined): string {
  if (!phase) return "Unknown";
  if ("Phase1Launch" in phase) return "Phase 1 · Launch";
  if ("Phase2Auctions" in phase) return "Phase 2 · Auctions";
  if ("Phase3Credit" in phase) return "Phase 3 · Credit";
  if ("Phase4YieldAssets" in phase) return "Phase 4 · Yield Assets";
  return "Phase E · Machines";
}

function progressPct(valUsdE8: bigint): number {
  if (valUsdE8 <= 0n) return 0;
  const pct = Number((valUsdE8 * 100n) / POOL_OPEN_SIDE_USD_E8S);
  return Math.max(0, Math.min(100, pct));
}

function shortPrincipal(p: Principal): string {
  const s = p.toText();
  return s.length <= 16 ? s : `${s.slice(0, 7)}…${s.slice(-5)}`;
}

function tokenByKeyMap(
  v24Tokens: Array<V24TokenDescriptor>,
  configLedgers: (key: V24AssetKey) => string | undefined,
): Record<
  V24AssetKey,
  {
    symbol: string;
    decimals: number;
    fee: bigint;
    ledgerId?: string;
    descriptor?: V24TokenDescriptor;
  }
> {
  const map = {} as Record<
    V24AssetKey,
    {
      symbol: string;
      decimals: number;
      fee: bigint;
      ledgerId?: string;
      descriptor?: V24TokenDescriptor;
    }
  >;
  for (const key of Object.keys(V24_ASSETS) as Array<V24AssetKey>) {
    const meta = V24_ASSETS[key];
    const tok = v24Tokens.find((t) => t.assetKey === key);
    map[key] = {
      symbol: meta.symbol,
      decimals: tok?.decimals ?? meta.decimals,
      fee: tok?.fee ?? meta.defaultFee,
      ledgerId: tok?.canisterId.toText() ?? configLedgers(key),
      descriptor: tok,
    };
  }
  return map;
}

export function PoolsPage() {
  const { login, loginStatus } = useInternetIdentity();
  const { config, principal, isAuthenticated, dexCore } = useV24();
  const { data: v24Tokens = [] } = useV24Tokens();
  const poolsQuery = useV24PoolsData();
  const { data: valuation } = useV24Valuation();
  const { data: escrowEntries = [] } = useV24EscrowBalances(principal);

  const poolsData = poolsQuery.data;
  const livePools = useMemo(() => {
    const weighted = poolsData?.weightedPools ?? [];
    const live = poolsData?.livePools ?? [];
    return weighted.length > 0 ? weighted : live;
  }, [poolsData]);
  const dormantPairs = poolsData?.dormantPairs ?? [];
  const bootstrapQuery = useBootstrapStatuses(dormantPairs);

  const bootstrapByPair = useMemo(() => {
    const map = new Map<string, BootstrapStatusView>();
    for (const st of bootstrapQuery.data ?? []) {
      map.set(pairKeyString(st.pair), st);
    }
    return map;
  }, [bootstrapQuery.data]);

  const escrowByKey = useMemo(() => {
    const m = new Map<V24AssetKey, EscrowAssetEntry>();
    for (const entry of escrowEntries) {
      m.set(entry.assetKey, entry);
    }
    return m;
  }, [escrowEntries]);

  const tokenMeta = useMemo(
    () =>
      tokenByKeyMap(v24Tokens, (key) =>
        config ? resolveLedgerId(config, key) : undefined,
      ),
    [v24Tokens, config],
  );

  const account = useMemo(
    () => (principal ? { owner: principal, subaccount: undefined } : undefined),
    [principal],
  );

  const isLedgerPrincipal = useMemo(() => {
    if (!tokenMeta.IS.ledgerId) return undefined;
    try {
      return Principal.fromText(tokenMeta.IS.ledgerId);
    } catch {
      return undefined;
    }
  }, [tokenMeta.IS.ledgerId]);
  const isWalletQuery = useWalletBalance(isLedgerPrincipal, account);

  const withdrawAutoCompound = useWithdrawAutoCompoundIsMutation();
  const claimFeeBasket = useClaimFeeBasketMutation();
  const claimFeesAs = useClaimFeesAsMutation();
  const finalizeBootstrap = useFinalizeBootstrapPoolMutation();

  const [autoWithdrawText, setAutoWithdrawText] = useState("");
  const [claimAsAsset, setClaimAsAsset] = useState<CoreAssetKey>("ICP");
  const [claimAsMinOutText, setClaimAsMinOutText] = useState("0");

  // Modals state
  const [swapInitial, setSwapInitial] = useState<{
    from?: string;
    to?: string;
  } | null>(null);
  const [zapPair, setZapPair] = useState<[CoreAssetKey, CoreAssetKey] | null>(
    null,
  );
  const [burnOpen, setBurnOpen] = useState(false);
  const [pledgePair, setPledgePair] = useState<PoolPair | null>(null);
  const [withdrawPair, setWithdrawPair] = useState<PoolPair | null>(null);
  const [satCreateOpen, setSatCreateOpen] = useState(false);
  const [satAddPool, setSatAddPool] = useState<SatellitePool | null>(null);
  const [satRemovePool, setSatRemovePool] = useState<SatellitePool | null>(
    null,
  );

  const dexConfig = poolsData?.dexConfig;
  const globalIsMeta = poolsData?.globalIsMeta;
  const pplStatus = poolsData?.pplStatus;
  const feeStats = poolsData?.feeStats;
  const autoCompound = poolsData?.autoCompoundPosition;
  const satellitePools = poolsData?.satellitePools ?? [];
  const isPhase4Active =
    dexConfig !== undefined &&
    dexConfig !== null &&
    "Phase4YieldAssets" in dexConfig.phase;
  const autoCompoundEnabled = dexConfig?.auto_compound_enabled ?? false;
  const hasAutoCompoundPosition =
    (autoCompound?.shares ?? 0n) > 0n ||
    (globalIsMeta?.auto_compound_is_balance ?? 0n) > 0n;
  const showAutoCompound =
    autoCompoundEnabled || isPhase4Active || hasAutoCompoundPosition;
  const showSatellitePools = isPhase4Active || satellitePools.length > 0;

  const isEscrowAvail = escrowByKey.get("IS")?.escrow.available ?? 0n;
  const isWalletBal = isWalletQuery.data ?? 0n;

  const handleWithdrawAutoCompound = async () => {
    const shares = parseUnits(autoWithdrawText, 8);
    if (!shares || shares <= 0n) {
      toast.error("Enter a valid share amount to withdraw.");
      return;
    }
    try {
      const received = await withdrawAutoCompound.mutateAsync(shares);
      toast.success(
        `Withdrew ${formatUnits(received, 8, 4)} IS from Auto-Compound vault.`,
      );
      setAutoWithdrawText("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleClaimFeeBasket = async () => {
    try {
      const claimed = await claimFeeBasket.mutateAsync();
      if (claimed.length === 0) {
        toast.info("No pending IS fee basket available to claim.");
      } else {
        const summary = claimed
          .map(([k, amt]) => {
            const ak = assetKindKey(k);
            return `${formatUnits(amt, tokenMeta[ak].decimals, 4)} ${ak}`;
          })
          .join(", ");
        toast.success(`Claimed fee basket into DEX escrow: ${summary}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleClaimFeesAs = async () => {
    const minOut =
      parseUnits(claimAsMinOutText || "0", tokenMeta[claimAsAsset].decimals) ??
      0n;
    try {
      const claimed = await claimFeesAs.mutateAsync({
        targetAsset: claimAsAsset,
        minOut,
      });
      const summary = claimed
        .map(([k, amt]) => {
          const ak = assetKindKey(k);
          return `${formatUnits(amt, tokenMeta[ak].decimals, 4)} ${ak}`;
        })
        .join(", ");
      toast.success(
        summary
          ? `Claimed fees into DEX escrow: ${summary}`
          : "Fee claim completed.",
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleFinalizeBootstrap = async (pair: PoolPair) => {
    try {
      await finalizeBootstrap.mutateAsync(pair);
      toast.success(
        `Finalized ${pairKeyString(pair)} into a live Core IS pool!`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const epochMinutes = globalIsMeta
    ? Number(globalIsMeta.epoch_duration_ns / 60_000_000_000n)
    : 15;

  const signingIn = loginStatus === "logging-in";

  return (
    <div
      className="mx-auto flex w-full max-w-6xl flex-col gap-8"
      data-ocid="pools.page"
    >
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className="border-gold bg-primary/10 text-primary"
            >
              Multi-Pool Core
            </Badge>
            {dexConfig && (
              <Badge variant="outline" className="border-border">
                {phaseLabel(dexConfig.phase)}
              </Badge>
            )}
          </div>
          <h1 className="font-display text-3xl uppercase tracking-[0.2em] md:text-4xl">
            Core Liquidity & Global IS Pools
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Provide 50/50 liquidity across 14 Core pairs to mint unified{" "}
            <span className="font-semibold text-foreground">
              Immortal Soul (IS)
            </span>{" "}
            LP shares, bootstrap dormant pairs ($100 + $100), or trade via the
            multi-hop AMM router.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void poolsQuery.refetch();
              void bootstrapQuery.refetch();
            }}
            disabled={poolsQuery.isFetching}
            className="gap-1.5"
          >
            <RefreshCw
              className={`h-4 w-4 ${poolsQuery.isFetching ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
          {!isAuthenticated && (
            <Button
              type="button"
              size="sm"
              onClick={() => login()}
              disabled={signingIn}
              className={GOLD_BUTTON}
            >
              {signingIn ? "Connecting..." : "Sign in to Manage LP"}
            </Button>
          )}
        </div>
      </header>

      {dexConfig?.paused && (
        <Alert variant="destructive">
          <ShieldAlert className="h-4 w-4" />
          <AlertTitle>DEX Core is paused</AlertTitle>
          <AlertDescription>
            Governance has temporarily paused swaps and liquidity operations on{" "}
            <code>dex-core</code>.
          </AlertDescription>
        </Alert>
      )}

      {poolsQuery.isError && (
        <Alert variant="destructive" data-ocid="pools.error_state">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Failed to load pools from dex-core</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {poolsQuery.error instanceof Error
                ? poolsQuery.error.message
                : String(poolsQuery.error)}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void poolsQuery.refetch()}
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Global IS & Fee Stats Strip */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className={CARD_CLASS}>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs uppercase tracking-wider">
              Global IS market price
            </CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums text-primary">
              {globalIsMeta
                ? `${formatUsdE8(globalIsMeta.v_is_market_usd_e8s)} / IS`
                : "—"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Reserve value:{" "}
            {valuation?.isReserveValuation
              ? formatUsdE8(valuation.isReserveValuation.v_is_reserve_usd_e8s)
              : "—"}
            <span className="mt-1 block text-[10px]">
              Market uses DEX TTI; reserve uses redemption parity.
            </span>
          </CardContent>
        </Card>

        <Card className={CARD_CLASS}>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs uppercase tracking-wider">
              Committed Global IS
            </CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {globalIsMeta
                ? `${formatUnits(globalIsMeta.committed_total_is, 8, 2)} IS`
                : "—"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            PPL permanent IS:{" "}
            {globalIsMeta
              ? `${formatUnits(globalIsMeta.ppl_is_balance, 8, 2)} IS`
              : "—"}
          </CardContent>
        </Card>

        <Card className={CARD_CLASS}>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs uppercase tracking-wider">
              Live Core Pools
            </CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {globalIsMeta
                ? `${globalIsMeta.live_pools_count.toString()} / 14`
                : `${livePools.length} / 14`}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {dormantPairs.length} dormant whitelisted pairs
          </CardContent>
        </Card>

        <Card className={CARD_CLASS}>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs uppercase tracking-wider">
              Current Fee Epoch
            </CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {globalIsMeta ? `#${globalIsMeta.current_epoch.toString()}` : "—"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {epochMinutes} min epochs · PPL pending:{" "}
            {pplStatus
              ? formatUsdE8(pplStatus.pending_basket_usd_e8s)
              : "$0.00"}
          </CardContent>
        </Card>
      </section>

      {/* Primary Action Strip + LP Rewards & Auto-Compound Management */}
      <section className="grid gap-6 lg:grid-cols-12">
        <Card className={`lg:col-span-5 ${CARD_CLASS}`}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display text-lg">
              <Sparkles className="h-5 w-5 text-primary" />
              Global IS & Swap Actions
            </CardTitle>
            <CardDescription>
              Mint or burn Global IS across live Core pools, or trade using the
              1-hop / 2-hop router.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Button
              type="button"
              onClick={() => setSwapInitial({})}
              className={GOLD_BUTTON}
              disabled={!dexCore}
            >
              <ArrowLeftRight className="h-4 w-4" />
              {showSatellitePools
                ? "Swap Tokens (Core / Satellite)"
                : "Swap Tokens"}
            </Button>

            <div className="grid grid-cols-2 gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => setZapPair(["ICP", "TTI"])}
                disabled={!dexCore || livePools.length === 0}
                className="gap-1.5 border-gold hover:bg-primary/10"
              >
                <Droplets className="h-4 w-4 text-primary" />
                Mint IS (Zap)
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setBurnOpen(true)}
                disabled={!dexCore || livePools.length === 0}
                className="gap-1.5 border-gold hover:bg-primary/10"
              >
                <Flame className="h-4 w-4 text-orange-400" />
                Burn IS
              </Button>
            </div>

            {livePools.length === 0 && (
              <p className="rounded-lg border border-border/60 bg-muted/30 p-3 text-xs text-muted-foreground">
                No Core pools are live yet. Bootstrap at least one dormant pair
                below ($100 + $100) or use Path B on{" "}
                <a href="/buy" className="underline text-primary">
                  /buy
                </a>{" "}
                to activate Netted Zap & IS burning.
              </p>
            )}

            {feeStats && (
              <div className="mt-1 space-y-1.5 rounded-lg border border-border/60 bg-muted/20 p-3 text-xs">
                <div className="font-medium text-foreground">
                  Cumulative Protocol Fee Totals
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>TTI Fixed Fees Collected</span>
                  <span className="font-mono text-foreground">
                    {formatUnits(feeStats.total_tti_fixed_fees, 8, 4)} TTI
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground">
                  <span>LP Fees:</span>
                  {feeStats.total_lp_fees.length === 0 ? (
                    <span>None yet</span>
                  ) : (
                    feeStats.total_lp_fees.map(([k, amt]) => {
                      const ak = assetKindKey(k);
                      return (
                        <span key={ak} className="font-mono text-foreground">
                          {formatUnits(amt, tokenMeta[ak].decimals, 4)} {ak}
                        </span>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className={`lg:col-span-7 ${CARD_CLASS}`}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display text-lg">
              <Coins className="h-5 w-5 text-primary" />
              {showAutoCompound
                ? "My IS Position, Auto-Compound & Fee Claims"
                : "My IS Position & Fee Claims"}
            </CardTitle>
            <CardDescription>
              {showAutoCompound
                ? "Claim accrued fee baskets into your DEX escrow or withdraw auto-compounded IS vault shares."
                : "Claim accrued fee baskets into your DEX escrow."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!isAuthenticated ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
                <span>
                  {showAutoCompound
                    ? "Sign in with Internet Identity to view your IS balances, auto-compound shares, and fee claims."
                    : "Sign in with Internet Identity to view your IS balances and fee claims."}
                </span>
                <Button type="button" size="sm" onClick={() => login()}>
                  Sign in
                </Button>
              </div>
            ) : (
              <>
                <div
                  className={`grid gap-3 ${showAutoCompound ? "sm:grid-cols-3" : "sm:grid-cols-1"}`}
                >
                  <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
                    <div className="text-xs text-muted-foreground">
                      IS Wallet + Escrow
                    </div>
                    <div className="mt-1 font-mono text-sm font-semibold">
                      {formatUnits(isWalletBal, 8, 4)} IS
                    </div>
                    <div className="font-mono text-xs text-muted-foreground">
                      Escrow: {formatUnits(isEscrowAvail, 8, 4)} IS
                    </div>
                  </div>

                  {showAutoCompound && (
                    <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
                      <div className="text-xs text-muted-foreground">
                        Auto-Compound Shares
                      </div>
                      <div className="mt-1 font-mono text-sm font-semibold">
                        {autoCompound
                          ? formatUnits(autoCompound.shares, 8, 4)
                          : "0.0000"}
                      </div>
                      <div className="font-mono text-xs text-muted-foreground">
                        Est. value:{" "}
                        {autoCompound
                          ? `${formatUnits(autoCompound.estimated_is, 8, 4)} IS`
                          : "0 IS"}
                      </div>
                    </div>
                  )}

                  {showAutoCompound && (
                    <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
                      <div className="text-xs text-muted-foreground">
                        Total Vault IS
                      </div>
                      <div className="mt-1 font-mono text-sm font-semibold">
                        {globalIsMeta
                          ? `${formatUnits(globalIsMeta.auto_compound_is_balance, 8, 2)} IS`
                          : "—"}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Auto-compound{" "}
                        {dexConfig?.auto_compound_enabled ? "enabled" : "off"}
                      </div>
                    </div>
                  )}
                </div>

                {/* Withdraw Auto-Compound IS */}
                {showAutoCompound && (
                  <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border/60 p-3">
                    <div className="min-w-[180px] flex-1 space-y-1">
                      <Label
                        htmlFor="auto-withdraw-shares"
                        className="text-xs text-muted-foreground"
                      >
                        Withdraw Auto-Compound Shares
                      </Label>
                      {!autoCompoundEnabled && (
                        <p className="text-[11px] text-muted-foreground">
                          Auto-Compound is currently off.
                        </p>
                      )}
                      <div className="flex gap-1.5">
                        <Input
                          id="auto-withdraw-shares"
                          value={autoWithdrawText}
                          onChange={(e) => setAutoWithdrawText(e.target.value)}
                          placeholder="0.0000"
                          inputMode="decimal"
                          className="font-mono"
                          disabled={!autoCompoundEnabled}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={
                            !autoCompoundEnabled ||
                            !autoCompound ||
                            autoCompound.shares === 0n
                          }
                          onClick={() => {
                            if (autoCompound) {
                              setAutoWithdrawText(
                                unitsInputValue(autoCompound.shares, 8),
                              );
                            }
                          }}
                        >
                          Max
                        </Button>
                      </div>
                      <AmountSlider
                        valueText={autoWithdrawText}
                        onChangeText={setAutoWithdrawText}
                        decimals={8}
                        max={autoCompound?.shares}
                        disabled={!autoCompoundEnabled}
                        label="Auto-Compound shares to withdraw"
                        formatValue={(value) =>
                          `${formatUnits(value, 8, 0)} shares`
                        }
                        ocid="pools.auto_withdraw.slider"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={
                        !autoCompoundEnabled ||
                        withdrawAutoCompound.isPending ||
                        !autoCompound ||
                        autoCompound.shares === 0n
                      }
                      onClick={() => void handleWithdrawAutoCompound()}
                    >
                      {withdrawAutoCompound.isPending && (
                        <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                      )}
                      Withdraw IS
                    </Button>
                  </div>
                )}

                {/* Claim Fees */}
                <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-border/60 p-3">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={claimFeeBasket.isPending}
                    onClick={() => void handleClaimFeeBasket()}
                    className="border-gold"
                  >
                    {claimFeeBasket.isPending && (
                      <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                    )}
                    Claim Raw Fee Basket
                  </Button>

                  <div className="flex flex-wrap items-end gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">
                        Claim Fees As Single Asset
                      </Label>
                      <div className="flex items-center gap-1.5">
                        <Select
                          value={claimAsAsset}
                          onValueChange={(v) =>
                            setClaimAsAsset(v as CoreAssetKey)
                          }
                        >
                          <SelectTrigger className="w-[110px]">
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
                          value={claimAsMinOutText}
                          onChange={(e) => setClaimAsMinOutText(e.target.value)}
                          placeholder="Min out (0)"
                          className="w-28 font-mono text-xs"
                          aria-label="Minimum output"
                        />
                        <Button
                          type="button"
                          size="sm"
                          disabled={
                            claimFeesAs.isPending || livePools.length === 0
                          }
                          onClick={() => void handleClaimFeesAs()}
                        >
                          {claimFeesAs.isPending && (
                            <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                          )}
                          Claim As {claimAsAsset}
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </section>

      {/* Live Core IS Pools */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl">Live Core IS Pools</h2>
            <p className="text-xs text-muted-foreground">
              Active AMM pools contributing TVL and 0.30% swap fees to the
              Global IS basket.
            </p>
          </div>
        </div>

        {poolsQuery.isLoading ? (
          <div className="space-y-2" data-ocid="pools.loading_state">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : livePools.length === 0 ? (
          <Card className={CARD_CLASS} data-ocid="pools.empty_state">
            <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
              <Droplets className="h-8 w-8 text-primary/70" />
              <div className="space-y-1">
                <p className="font-medium">No Live Core IS Pools Yet</p>
                <p className="max-w-md text-xs text-muted-foreground">
                  Pledge $100 of each side into any dormant whitelisted pair
                  below and finalize it, or mint TTI via Path B on the Buy page
                  to open the first Core pool.
                </p>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3" data-ocid="pools.list">
            {livePools.map((pool) => {
              const keyA = assetKindKey(pool.pair.asset_a);
              const keyB = assetKindKey(pool.pair.asset_b);
              const metaA = tokenMeta[keyA];
              const metaB = tokenMeta[keyB];
              const healthy = isPoolHealthy(pool);
              const quarantineReason =
                "Quarantined" in pool.quarantine
                  ? pool.quarantine.Quarantined.reason
                  : null;
              const weightPct = Number(pool.weight_bps) / 100;

              return (
                <Card key={pairKeyString(pool.pair)} className={CARD_CLASS}>
                  <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
                    <div className="flex items-center gap-3">
                      <div className="flex -space-x-2">
                        {metaA.ledgerId && (
                          <TokenLogo
                            canisterId={metaA.ledgerId}
                            symbol={metaA.symbol}
                            className="h-7 w-7"
                          />
                        )}
                        {metaB.ledgerId && (
                          <TokenLogo
                            canisterId={metaB.ledgerId}
                            symbol={metaB.symbol}
                            className="h-7 w-7"
                          />
                        )}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-base font-semibold">
                            {keyA} / {keyB}
                          </span>
                          <Badge
                            variant="outline"
                            className={
                              healthy
                                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                                : "border-amber-500/40 bg-amber-500/10 text-amber-400"
                            }
                            title={quarantineReason ?? undefined}
                          >
                            {healthy ? "Healthy" : "Quarantined"}
                          </Badge>
                          <Badge
                            variant="outline"
                            className="font-mono text-xs"
                          >
                            Weight {weightPct.toFixed(2)}%
                          </Badge>
                        </div>
                        <div className="mt-1 font-mono text-xs text-muted-foreground">
                          Reserves:{" "}
                          {formatUnits(pool.reserve_a, metaA.decimals, 4)}{" "}
                          {keyA} +{" "}
                          {formatUnits(pool.reserve_b, metaB.decimals, 4)}{" "}
                          {keyB}
                        </div>
                        {quarantineReason && (
                          <div className="mt-1 text-xs text-amber-400">
                            Quarantine reason: {quarantineReason}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4">
                      <div className="text-right">
                        <div className="text-xs text-muted-foreground">
                          Pool TVL
                        </div>
                        <div className="font-mono text-base font-semibold text-primary">
                          {formatUsdE8(pool.tvl_usd_e8s)}
                        </div>
                        <div className="font-mono text-[11px] text-muted-foreground">
                          Safe TVL: {formatUsdE8(pool.safe_tvl_usd_e8s)}
                        </div>
                      </div>

                      <div className="flex gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setSwapInitial({
                              from: metaA.ledgerId,
                              to: metaB.ledgerId,
                            })
                          }
                        >
                          <ArrowLeftRight className="mr-1.5 h-3.5 w-3.5" />
                          Swap
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          className={GOLD_BUTTON}
                          onClick={() => setZapPair([keyA, keyB])}
                        >
                          <Droplets className="h-3.5 w-3.5" />
                          Zap Liquidity
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Dormant Whitelisted Pairs & Bootstrapping Vaults */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl">
              Dormant Whitelisted Pairs & Bootstrapping Vaults
            </h2>
            <p className="text-xs text-muted-foreground">
              Every dormant pair activates once each side holds at least{" "}
              <span className="font-semibold text-foreground">$100.00</span> in
              the bootstrapping vault (within ±0.50% spot parity) and is
              finalized.
            </p>
          </div>
          <Badge variant="outline" className="font-mono">
            {dormantPairs.length} dormant
          </Badge>
        </div>

        {dormantPairs.length === 0 ? (
          <Card className={CARD_CLASS}>
            <CardContent className="py-6 text-center text-sm text-muted-foreground">
              All 14 whitelisted Core pairs are currently live!
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {dormantPairs.map((pair) => {
              const label = pairKeyString(pair);
              const keyA = assetKindKey(pair.asset_a);
              const keyB = assetKindKey(pair.asset_b);
              const status = bootstrapByPair.get(label);
              const valA = status?.val_a_usd_e8s ?? 0n;
              const valB = status?.val_b_usd_e8s ?? 0n;
              const pctA = progressPct(valA);
              const pctB = progressPct(valB);
              const ready = status?.ready_to_finalize ?? false;

              return (
                <Card key={label} className={CARD_CLASS}>
                  <CardContent className="space-y-3 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="flex -space-x-2">
                          {tokenMeta[keyA].ledgerId && (
                            <TokenLogo
                              canisterId={tokenMeta[keyA].ledgerId}
                              symbol={tokenMeta[keyA].symbol}
                              className="h-7 w-7"
                            />
                          )}
                          {tokenMeta[keyB].ledgerId && (
                            <TokenLogo
                              canisterId={tokenMeta[keyB].ledgerId}
                              symbol={tokenMeta[keyB].symbol}
                              className="h-7 w-7"
                            />
                          )}
                        </div>
                        <span className="font-display text-base font-semibold">
                          {label}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {status && (
                          <Badge
                            variant="outline"
                            className="font-mono text-xs"
                          >
                            {status.contributors_count.toString()} backers
                          </Badge>
                        )}
                        {ready ? (
                          <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-500/40">
                            Ready to Finalize
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-xs">
                            Dormant
                          </Badge>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="space-y-1">
                        <div className="flex justify-between">
                          <span className="font-medium">{keyA}</span>
                          <span className="font-mono text-muted-foreground">
                            {formatUsdE8(valA)} / $100
                          </span>
                        </div>
                        <Progress value={pctA} />
                        <div className="font-mono text-[11px] text-muted-foreground">
                          {status
                            ? `${formatUnits(status.total_a, tokenMeta[keyA].decimals, 4)} ${keyA}`
                            : `0 ${keyA}`}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between">
                          <span className="font-medium">{keyB}</span>
                          <span className="font-mono text-muted-foreground">
                            {formatUsdE8(valB)} / $100
                          </span>
                        </div>
                        <Progress value={pctB} />
                        <div className="font-mono text-[11px] text-muted-foreground">
                          {status
                            ? `${formatUnits(status.total_b, tokenMeta[keyB].decimals, 4)} ${keyB}`
                            : `0 ${keyB}`}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!isAuthenticated}
                        onClick={() => setWithdrawPair(pair)}
                      >
                        Withdraw Pledge
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="border-gold"
                        disabled={!isAuthenticated}
                        onClick={() => setPledgePair(pair)}
                      >
                        Pledge Liquidity
                      </Button>
                      {ready && (
                        <Button
                          type="button"
                          size="sm"
                          className={GOLD_BUTTON}
                          disabled={
                            !isAuthenticated || finalizeBootstrap.isPending
                          }
                          onClick={() => void handleFinalizeBootstrap(pair)}
                        >
                          {finalizeBootstrap.isPending ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          Finalize Pool
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Phase-4 Satellite Pools */}
      {showSatellitePools && (
        <section className="space-y-4 pb-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-2xl">
                  Phase-4 Satellite Yield Pools
                </h2>
                <Badge
                  variant="outline"
                  className={
                    isPhase4Active
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                      : "border-border text-muted-foreground"
                  }
                >
                  {isPhase4Active ? "Phase 4 Active" : "Unlocks at Phase 4"}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Permissionless constant-product pools for non-Core tokens (TTI
                and IS cannot be paired in Satellite pools).
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 border-gold"
              disabled={!isAuthenticated || !isPhase4Active}
              onClick={() => setSatCreateOpen(true)}
            >
              <Plus className="h-4 w-4" />
              Create Satellite Pool
            </Button>
          </div>

          {satellitePools.length === 0 ? (
            <Card className={CARD_CLASS}>
              <CardContent className="flex items-center justify-between gap-3 py-6 text-sm text-muted-foreground">
                <span className="flex items-center gap-2">
                  <Sprout className="h-4 w-4 text-primary" />
                  No Satellite pools deployed yet.
                </span>
                {!isPhase4Active && (
                  <span className="text-xs">
                    Current phase: {phaseLabel(dexConfig?.phase)}
                  </span>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-3">
              {satellitePools.map((pool) => {
                const tokA = v24Tokens.find(
                  (t) => t.canisterId.toText() === pool.token_a.toText(),
                );
                const tokB = v24Tokens.find(
                  (t) => t.canisterId.toText() === pool.token_b.toText(),
                );
                const symA = tokA?.symbol ?? shortPrincipal(pool.token_a);
                const symB = tokB?.symbol ?? shortPrincipal(pool.token_b);
                const decA = tokA?.decimals ?? 8;
                const decB = tokB?.decimals ?? 8;
                const myShares = principal
                  ? (pool.lp_shares.find(
                      ([p]) => p.toText() === principal.toText(),
                    )?.[1] ?? 0n)
                  : 0n;

                return (
                  <Card key={pool.id.toString()} className={CARD_CLASS}>
                    <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <Layers className="h-4 w-4 text-primary" />
                          <span className="font-display font-semibold">
                            Satellite #{pool.id.toString()} · {symA} / {symB}
                          </span>
                        </div>
                        <div className="font-mono text-xs text-muted-foreground">
                          Reserves: {formatUnits(pool.reserve_a, decA, 4)}{" "}
                          {symA} + {formatUnits(pool.reserve_b, decB, 4)} {symB}{" "}
                          · Total shares: {formatInteger(pool.total_shares)}
                        </div>
                        {principal && myShares > 0n && (
                          <div className="font-mono text-xs text-primary">
                            Your shares: {formatInteger(myShares)}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={!isAuthenticated || !isPhase4Active}
                          onClick={() =>
                            setSwapInitial({
                              from: pool.token_a.toText(),
                              to: pool.token_b.toText(),
                            })
                          }
                        >
                          <ArrowLeftRight className="mr-1.5 h-3.5 w-3.5" />
                          Swap
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={!isAuthenticated || !isPhase4Active}
                          onClick={() => setSatAddPool(pool)}
                        >
                          Add Liquidity
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={
                            !isAuthenticated ||
                            !isPhase4Active ||
                            myShares === 0n
                          }
                          onClick={() => setSatRemovePool(pool)}
                        >
                          Remove Liquidity
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Dialog: Swap */}
      <Dialog
        open={swapInitial !== null}
        onOpenChange={(open) => {
          if (!open) setSwapInitial(null);
        }}
      >
        <DialogContent className="max-w-lg border-gold bg-card">
          <DialogHeader>
            <DialogTitle className="font-display">Token Swap</DialogTitle>
            <DialogDescription>
              {showSatellitePools
                ? "Direct Core AMM routing (1-hop or 2-hop) and Phase-4 Satellite pools."
                : "Direct Core AMM routing (1-hop or 2-hop)."}
            </DialogDescription>
          </DialogHeader>
          {swapInitial && (
            <SwapPanel
              tokens={v24Tokens}
              account={
                principal
                  ? { owner: principal, subaccount: undefined }
                  : undefined
              }
              initialFrom={swapInitial.from}
              initialTo={swapInitial.to}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Dialog: Mint Global IS (50/50 Netted Zap) */}
      {zapPair && (
        <ZapMintIsDialog
          initialPair={zapPair}
          livePools={livePools}
          tokenMeta={tokenMeta}
          escrowByKey={escrowByKey}
          xrcRates={valuation?.ratesByAsset}
          onClose={() => setZapPair(null)}
        />
      )}

      {/* Dialog: Burn Global IS */}
      <BurnIsDialog
        open={burnOpen}
        onClose={() => setBurnOpen(false)}
        isEscrowAvail={isEscrowAvail}
        isWalletBal={isWalletBal}
        tokenMeta={tokenMeta}
      />

      {/* Dialog: Pledge Bootstrap Pool */}
      {pledgePair && (
        <BootstrapPledgeDialog
          pair={pledgePair}
          status={bootstrapByPair.get(pairKeyString(pledgePair))}
          tokenMeta={tokenMeta}
          escrowByKey={escrowByKey}
          xrcRates={valuation?.ratesByAsset}
          onClose={() => setPledgePair(null)}
        />
      )}

      {/* Dialog: Withdraw Bootstrap Pledge */}
      {withdrawPair && (
        <WithdrawBootstrapDialog
          pair={withdrawPair}
          tokenMeta={tokenMeta}
          onClose={() => setWithdrawPair(null)}
        />
      )}

      {/* Dialog: Create Satellite Pool */}
      {showSatellitePools && (
        <SatelliteCreateDialog
          open={satCreateOpen}
          onClose={() => setSatCreateOpen(false)}
        />
      )}

      {/* Dialog: Add Satellite Liquidity */}
      {showSatellitePools && satAddPool && (
        <SatelliteAddLiqDialog
          pool={satAddPool}
          v24Tokens={v24Tokens}
          onClose={() => setSatAddPool(null)}
        />
      )}

      {/* Dialog: Remove Satellite Liquidity */}
      {showSatellitePools && satRemovePool && (
        <SatelliteRemoveLiqDialog
          pool={satRemovePool}
          principal={principal}
          onClose={() => setSatRemovePool(null)}
        />
      )}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Sub-dialogs
// -----------------------------------------------------------------------------

type TokenMetaMap = ReturnType<typeof tokenByKeyMap>;

function ZapMintIsDialog({
  initialPair,
  livePools,
  tokenMeta,
  escrowByKey,
  xrcRates,
  onClose,
}: {
  initialPair: [CoreAssetKey, CoreAssetKey];
  livePools: Array<CorePoolView>;
  tokenMeta: TokenMetaMap;
  escrowByKey: Map<V24AssetKey, EscrowAssetEntry>;
  xrcRates?: Record<V24AssetKey, bigint | null>;
  onClose: () => void;
}) {
  const zapMutation = useNettedZapMintIsMutation();
  const [assetA, setAssetA] = useState<CoreAssetKey>(initialPair[0]);
  const [assetB, setAssetB] = useState<CoreAssetKey>(initialPair[1]);
  const [amtAText, setAmtAText] = useState("");
  const [amtBText, setAmtBText] = useState("");
  const [slippageBps, setSlippageBps] = useState("100");
  const [fundFromWallet, setFundFromWallet] = useState(true);

  const pairValid = !isForbiddenPair(assetA, assetB);
  const metaA = tokenMeta[assetA];
  const metaB = tokenMeta[assetB];
  const amountA = parseUnits(amtAText || "0", metaA.decimals) ?? 0n;
  const amountB = parseUnits(amtBText || "0", metaB.decimals) ?? 0n;
  const escrowA = escrowByKey.get(assetA)?.escrow.available ?? 0n;
  const escrowB = escrowByKey.get(assetB)?.escrow.available ?? 0n;

  const usdA =
    amountA > 0n ? coreAmountToUsdE8(assetA, amountA, xrcRates?.[assetA]) : 0n;
  const usdB =
    amountB > 0n ? coreAmountToUsdE8(assetB, amountB, xrcRates?.[assetB]) : 0n;
  const totalUsdE8 = (usdA ?? 0n) + (usdB ?? 0n);

  const isPriceUsdE8 = xrcRates?.IS ?? null;
  const estimatedIs = useMemo(() => {
    if (!isPriceUsdE8 || isPriceUsdE8 <= 0n || totalUsdE8 <= 0n) return null;
    // Slight 0.30% internal balance swap margin in worst case
    return (totalUsdE8 * 100_000_000n) / isPriceUsdE8;
  }, [totalUsdE8, isPriceUsdE8]);

  const matchRatioFromAmountA = () => {
    if (amountA <= 0n) return;
    const rateA = xrcRates?.[assetA];
    const rateB = xrcRates?.[assetB];
    const pool = pairValid
      ? livePools.find(
          (p) =>
            pairKeyString(p.pair) ===
            pairKeyString(makeCanonicalPoolPair(assetA, assetB)),
        )
      : undefined;
    if (pool && pool.reserve_a > 0n && pool.reserve_b > 0n) {
      const pA = assetKindKey(pool.pair.asset_a);
      const resA = pA === assetA ? pool.reserve_a : pool.reserve_b;
      const resB = pA === assetA ? pool.reserve_b : pool.reserve_a;
      const bOut = (amountA * resB) / resA;
      setAmtBText(unitsInputValue(bOut, metaB.decimals));
      return;
    }
    if (rateA && rateB) {
      const valUsd = coreAmountToUsdE8(assetA, amountA, rateA);
      if (valUsd) {
        const bAmt = usdE8ToCoreAmountCeil(assetB, valUsd, rateB);
        if (bAmt) setAmtBText(unitsInputValue(bAmt, metaB.decimals));
      }
    }
  };

  const handleSubmit = async () => {
    if (!pairValid) {
      toast.error("ckUSDC/ckUSDT pair is forbidden.");
      return;
    }
    if (amountA <= 0n && amountB <= 0n) {
      toast.error("Enter an amount for at least one asset.");
      return;
    }
    const bps = BigInt(
      Math.max(0, Number.parseInt(slippageBps || "100", 10) || 0),
    );
    const minIsOut = estimatedIs ? applySlippageMinOut(estimatedIs, bps) : 0n;

    try {
      const mintedIs = await zapMutation.mutateAsync({
        assetA,
        assetB,
        amountA,
        amountB,
        minIsOut,
        escrowA,
        escrowB,
        feeA: metaA.fee,
        feeB: metaB.fee,
        fundFromWallet,
      });
      toast.success(
        `Minted ${formatUnits(mintedIs, 8, 4)} IS via 50/50 Netted Zap!`,
      );
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg border-gold bg-card">
        <DialogHeader>
          <DialogTitle className="font-display">
            Mint Global IS (50/50 Netted In-Zap)
          </DialogTitle>
          <DialogDescription>
            Provide either balanced 50/50 or single-sided liquidity. Any
            imbalance is netted inside the pool before minting IS.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Asset A</Label>
              <Select
                value={assetA}
                onValueChange={(v) => setAssetA(v as CoreAssetKey)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ALL_CANONICAL_CORE_KEYS.map((k) => (
                    <SelectItem key={k} value={k}>
                      {k}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Asset B</Label>
              <Select
                value={assetB}
                onValueChange={(v) => setAssetB(v as CoreAssetKey)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ALL_CANONICAL_CORE_KEYS.map((k) => (
                    <SelectItem key={k} value={k}>
                      {k}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {!pairValid && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>
                {assetA === assetB
                  ? "Select two different assets."
                  : "ckUSDC / ckUSDT is forbidden by protocol invariant."}
              </AlertDescription>
            </Alert>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <Label htmlFor="zap-amt-a">{assetA} Amount</Label>
              <span className="font-mono text-muted-foreground">
                Escrow: {formatUnits(escrowA, metaA.decimals, 4)} {assetA}
              </span>
            </div>
            <Input
              id="zap-amt-a"
              value={amtAText}
              onChange={(e) => setAmtAText(e.target.value)}
              placeholder="0.0"
              className="font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <Label htmlFor="zap-amt-b">{assetB} Amount</Label>
              <div className="flex items-center gap-2">
                <span className="font-mono text-muted-foreground">
                  Escrow: {formatUnits(escrowB, metaB.decimals, 4)} {assetB}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 px-2 text-xs text-primary"
                  onClick={matchRatioFromAmountA}
                  disabled={amountA <= 0n}
                >
                  Match 50/50
                </Button>
              </div>
            </div>
            <Input
              id="zap-amt-b"
              value={amtBText}
              onChange={(e) => setAmtBText(e.target.value)}
              placeholder="0.0"
              className="font-mono"
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border/60 p-3 text-xs">
            <div>
              <div className="font-medium">Auto-fund escrow from wallet</div>
              <div className="text-muted-foreground">
                Approves & deposits any DEX escrow shortfall automatically
              </div>
            </div>
            <Switch
              checked={fundFromWallet}
              onCheckedChange={setFundFromWallet}
            />
          </div>

          <div className="flex items-center justify-between gap-3 text-xs">
            <Label htmlFor="zap-slippage">Max Slippage (bps)</Label>
            <Input
              id="zap-slippage"
              value={slippageBps}
              onChange={(e) => setSlippageBps(e.target.value)}
              className="w-24 font-mono"
            />
          </div>

          {estimatedIs !== null && (
            <div className="rounded-lg border border-gold/40 bg-primary/5 p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Est. Deposit USD</span>
                <span className="font-mono font-semibold">
                  {formatUsdE8(totalUsdE8)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Est. IS Minted</span>
                <span className="font-mono font-semibold text-primary">
                  ~{formatUnits(estimatedIs, 8, 4)} IS
                </span>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            className={GOLD_BUTTON}
            disabled={!pairValid || zapMutation.isPending}
            onClick={() => void handleSubmit()}
          >
            {zapMutation.isPending && (
              <Loader2 className="h-4 w-4 animate-spin" />
            )}
            Mint Global IS
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BurnIsDialog({
  open,
  onClose,
  isEscrowAvail,
  isWalletBal,
  tokenMeta,
}: {
  open: boolean;
  onClose: () => void;
  isEscrowAvail: bigint;
  isWalletBal: bigint;
  tokenMeta: TokenMetaMap;
}) {
  const burnMutation = useBurnGlobalIsMutation();
  const [amountText, setAmountText] = useState("");
  const [modeKind, setModeKind] = useState<
    "RawBasket" | "BoundedTransfers" | "SingleAsset"
  >("RawBasket");
  const [targetAsset, setTargetAsset] = useState<CoreAssetKey>("ICP");
  const [minOutText, setMinOutText] = useState("0");

  const amountIs = parseUnits(amountText || "0", 8) ?? 0n;
  const totalAvailableIs = isEscrowAvail + isWalletBal;

  const handleSubmit = async () => {
    if (amountIs <= 0n) {
      toast.error("Enter an IS amount greater than zero.");
      return;
    }
    const mode: OutZapMode =
      modeKind === "RawBasket"
        ? { RawBasket: null }
        : modeKind === "BoundedTransfers"
          ? {
              BoundedTransfers: {
                preferred_asset: assetKindFromKey(targetAsset),
              },
            }
          : {
              SingleAsset: {
                target_asset: assetKindFromKey(targetAsset),
                min_out:
                  parseUnits(
                    minOutText || "0",
                    tokenMeta[targetAsset].decimals,
                  ) ?? 0n,
              },
            };

    try {
      const outs = await burnMutation.mutateAsync({
        amountIs,
        mode,
        isEscrowAvailable: isEscrowAvail,
      });
      const summary = outs
        .map(([k, amt]) => {
          const ak = assetKindKey(k);
          return `${formatUnits(amt, tokenMeta[ak].decimals, 4)} ${ak}`;
        })
        .join(", ");
      toast.success(`Burned IS! Credited DEX escrow with: ${summary}`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg border-gold bg-card">
        <DialogHeader>
          <DialogTitle className="font-display">
            Burn Global IS (Out-Zap)
          </DialogTitle>
          <DialogDescription>
            Redeem IS shares for your pro-rata basket of pool reserves. Payouts
            credit your DEX escrow (same-epoch newly minted IS has a 1-epoch
            cooldown).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <Label htmlFor="burn-is-amount">Amount of IS to Burn</Label>
              <span className="font-mono text-muted-foreground">
                Escrow: {formatUnits(isEscrowAvail, 8, 4)} · Wallet:{" "}
                {formatUnits(isWalletBal, 8, 4)}
              </span>
            </div>
            <div className="flex gap-2">
              <Input
                id="burn-is-amount"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
                placeholder="0.0000"
                className="font-mono"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={totalAvailableIs === 0n}
                onClick={() =>
                  setAmountText(
                    unitsInputValue(
                      isEscrowAvail > 0n ? isEscrowAvail : isWalletBal,
                      8,
                    ),
                  )
                }
              >
                Max
              </Button>
            </div>
            <AmountSlider
              valueText={amountText}
              onChangeText={setAmountText}
              decimals={8}
              max={isEscrowAvail > 0n ? isEscrowAvail : isWalletBal}
              disabled={burnMutation.isPending}
              label="Amount of IS to burn"
              formatValue={(value) => `${formatUnits(value, 8, 0)} IS`}
              ocid="pools.burn_is.slider"
            />
          </div>

          <div className="space-y-1.5">
            <Label>Out-Zap Settlement Mode</Label>
            <Select
              value={modeKind}
              onValueChange={(v) =>
                setModeKind(
                  v as "RawBasket" | "BoundedTransfers" | "SingleAsset",
                )
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="RawBasket">
                  RawBasket (All underlying core assets)
                </SelectItem>
                <SelectItem value="BoundedTransfers">
                  BoundedTransfers (Consolidate minor legs)
                </SelectItem>
                <SelectItem value="SingleAsset">
                  SingleAsset (Swap basket to one target asset)
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {modeKind !== "RawBasket" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Target / Preferred Asset</Label>
                <Select
                  value={targetAsset}
                  onValueChange={(v) => setTargetAsset(v as CoreAssetKey)}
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
              </div>
              {modeKind === "SingleAsset" && (
                <div className="space-y-1.5">
                  <Label>Min {targetAsset} Out</Label>
                  <Input
                    value={minOutText}
                    onChange={(e) => setMinOutText(e.target.value)}
                    placeholder="0"
                    className="font-mono"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            className={GOLD_BUTTON}
            disabled={burnMutation.isPending || amountIs <= 0n}
            onClick={() => void handleSubmit()}
          >
            {burnMutation.isPending && (
              <Loader2 className="h-4 w-4 animate-spin" />
            )}
            Burn Global IS
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BootstrapPledgeDialog({
  pair,
  status,
  tokenMeta,
  escrowByKey,
  xrcRates,
  onClose,
}: {
  pair: PoolPair;
  status?: BootstrapStatusView;
  tokenMeta: TokenMetaMap;
  escrowByKey: Map<V24AssetKey, EscrowAssetEntry>;
  xrcRates?: Record<V24AssetKey, bigint | null>;
  onClose: () => void;
}) {
  const pledgeMutation = useBootstrapPledgeMutation();
  const keyA = assetKindKey(pair.asset_a);
  const keyB = assetKindKey(pair.asset_b);
  const metaA = tokenMeta[keyA];
  const metaB = tokenMeta[keyB];

  const [amtAText, setAmtAText] = useState("");
  const [amtBText, setAmtBText] = useState("");
  const [fundFromWallet, setFundFromWallet] = useState(true);

  const amountA = parseUnits(amtAText || "0", metaA.decimals) ?? 0n;
  const amountB = parseUnits(amtBText || "0", metaB.decimals) ?? 0n;
  const escrowA = escrowByKey.get(keyA)?.escrow.available ?? 0n;
  const escrowB = escrowByKey.get(keyB)?.escrow.available ?? 0n;

  const fillOneHundredUsd = () => {
    const rateA = xrcRates?.[keyA];
    const rateB = xrcRates?.[keyB];
    const remUsdA =
      status && status.val_a_usd_e8s < POOL_OPEN_SIDE_USD_E8S
        ? POOL_OPEN_SIDE_USD_E8S - status.val_a_usd_e8s
        : POOL_OPEN_SIDE_USD_E8S;
    const remUsdB =
      status && status.val_b_usd_e8s < POOL_OPEN_SIDE_USD_E8S
        ? POOL_OPEN_SIDE_USD_E8S - status.val_b_usd_e8s
        : POOL_OPEN_SIDE_USD_E8S;

    if (rateA) {
      const a = usdE8ToCoreAmountCeil(keyA, remUsdA, rateA);
      if (a) setAmtAText(unitsInputValue(a, metaA.decimals));
    }
    if (rateB) {
      const b = usdE8ToCoreAmountCeil(keyB, remUsdB, rateB);
      if (b) setAmtBText(unitsInputValue(b, metaB.decimals));
    }
  };

  const handleSubmit = async () => {
    if (amountA <= 0n && amountB <= 0n) {
      toast.error("Enter a pledge amount for at least one side.");
      return;
    }
    try {
      const nextStatus = await pledgeMutation.mutateAsync({
        pair,
        amountA,
        amountB,
        escrowA,
        escrowB,
        feeA: metaA.fee,
        feeB: metaB.fee,
        fundFromWallet,
      });
      toast.success(
        nextStatus.ready_to_finalize
          ? `Pledged to ${pairKeyString(pair)} — Ready to finalize!`
          : `Pledged to ${pairKeyString(pair)} bootstrapping vault.`,
      );
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg border-gold bg-card">
        <DialogHeader>
          <DialogTitle className="font-display">
            Pledge to {pairKeyString(pair)} Bootstrap Vault
          </DialogTitle>
          <DialogDescription>
            Both sides must reach at least $100.00 USD before the pool can be
            finalized into a live Core IS pool.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={fillOneHundredUsd}
              className="text-xs border-gold"
            >
              Fill remaining to $100 / side
            </Button>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <Label htmlFor="pledge-a">{keyA} Amount</Label>
              <span className="font-mono text-muted-foreground">
                Escrow: {formatUnits(escrowA, metaA.decimals, 4)} {keyA}
              </span>
            </div>
            <Input
              id="pledge-a"
              value={amtAText}
              onChange={(e) => setAmtAText(e.target.value)}
              placeholder="0.0"
              className="font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <Label htmlFor="pledge-b">{keyB} Amount</Label>
              <span className="font-mono text-muted-foreground">
                Escrow: {formatUnits(escrowB, metaB.decimals, 4)} {keyB}
              </span>
            </div>
            <Input
              id="pledge-b"
              value={amtBText}
              onChange={(e) => setAmtBText(e.target.value)}
              placeholder="0.0"
              className="font-mono"
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border/60 p-3 text-xs">
            <div>
              <div className="font-medium">Auto-fund escrow from wallet</div>
              <div className="text-muted-foreground">
                Deposits any escrow shortfall via ICRC-2 approve
              </div>
            </div>
            <Switch
              checked={fundFromWallet}
              onCheckedChange={setFundFromWallet}
            />
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            className={GOLD_BUTTON}
            disabled={pledgeMutation.isPending}
            onClick={() => void handleSubmit()}
          >
            {pledgeMutation.isPending && (
              <Loader2 className="h-4 w-4 animate-spin" />
            )}
            Confirm Pledge
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function WithdrawBootstrapDialog({
  pair,
  tokenMeta,
  onClose,
}: {
  pair: PoolPair;
  tokenMeta: TokenMetaMap;
  onClose: () => void;
}) {
  const withdrawMutation = useWithdrawBootstrapPledgeMutation();
  const keyA = assetKindKey(pair.asset_a);
  const keyB = assetKindKey(pair.asset_b);

  const [selectedKey, setSelectedKey] = useState<CoreAssetKey>(keyA);
  const [amountText, setAmountText] = useState("");

  const meta = tokenMeta[selectedKey];
  const amount = parseUnits(amountText || "0", meta.decimals) ?? 0n;

  const handleSubmit = async () => {
    if (amount <= 0n) {
      toast.error("Enter an amount greater than zero.");
      return;
    }
    const asset: AssetKind = selectedKey === keyA ? pair.asset_a : pair.asset_b;
    try {
      await withdrawMutation.mutateAsync({ pair, asset, amount });
      toast.success(
        `Withdrew ${formatUnits(amount, meta.decimals, 4)} ${selectedKey} pledge back to DEX escrow.`,
      );
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md border-gold bg-card">
        <DialogHeader>
          <DialogTitle className="font-display">
            Withdraw {pairKeyString(pair)} Pledge
          </DialogTitle>
          <DialogDescription>
            Reclaims your pledged tokens from the bootstrapping vault back into
            your available DEX escrow.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Asset</Label>
            <Select
              value={selectedKey}
              onValueChange={(v) => setSelectedKey(v as CoreAssetKey)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={keyA}>{keyA}</SelectItem>
                <SelectItem value={keyB}>{keyB}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="withdraw-pledge-amt">Amount ({selectedKey})</Label>
            <Input
              id="withdraw-pledge-amt"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
              placeholder="0.0"
              className="font-mono"
            />
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            className={GOLD_BUTTON}
            disabled={withdrawMutation.isPending || amount <= 0n}
            onClick={() => void handleSubmit()}
          >
            {withdrawMutation.isPending && (
              <Loader2 className="h-4 w-4 animate-spin" />
            )}
            Withdraw Pledge
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SatelliteCreateDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const createMutation = useCreateSatellitePoolMutation();
  const [tokenAText, setTokenAText] = useState("");
  const [tokenBText, setTokenBText] = useState("");

  const handleSubmit = async () => {
    try {
      const tokenA = Principal.fromText(tokenAText.trim());
      const tokenB = Principal.fromText(tokenBText.trim());
      const poolId = await createMutation.mutateAsync({ tokenA, tokenB });
      toast.success(`Created Satellite Pool #${poolId.toString()}!`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md border-gold bg-card">
        <DialogHeader>
          <DialogTitle className="font-display">
            Create Phase-4 Satellite Pool
          </DialogTitle>
          <DialogDescription>
            Enter two distinct ICRC ledger canister IDs (TTI and IS are
            prohibited).
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="sat-token-a">Token A Canister ID</Label>
            <Input
              id="sat-token-a"
              value={tokenAText}
              onChange={(e) => setTokenAText(e.target.value)}
              placeholder="xxxxx-xxxxx-xxxxx-xxxxx-cai"
              className="font-mono text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sat-token-b">Token B Canister ID</Label>
            <Input
              id="sat-token-b"
              value={tokenBText}
              onChange={(e) => setTokenBText(e.target.value)}
              placeholder="yyyyy-yyyyy-yyyyy-yyyyy-cai"
              className="font-mono text-xs"
            />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            className={GOLD_BUTTON}
            disabled={createMutation.isPending}
            onClick={() => void handleSubmit()}
          >
            {createMutation.isPending && (
              <Loader2 className="h-4 w-4 animate-spin" />
            )}
            Create Pool
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SatelliteAddLiqDialog({
  pool,
  v24Tokens,
  onClose,
}: {
  pool: SatellitePool;
  v24Tokens: Array<V24TokenDescriptor>;
  onClose: () => void;
}) {
  const addMutation = useAddSatelliteLiquidityMutation();
  const tokA = v24Tokens.find(
    (t) => t.canisterId.toText() === pool.token_a.toText(),
  );
  const tokB = v24Tokens.find(
    (t) => t.canisterId.toText() === pool.token_b.toText(),
  );
  const symA = tokA?.symbol ?? shortPrincipal(pool.token_a);
  const symB = tokB?.symbol ?? shortPrincipal(pool.token_b);
  const decA = tokA?.decimals ?? 8;
  const decB = tokB?.decimals ?? 8;
  const feeA = tokA?.fee ?? 10_000n;
  const feeB = tokB?.fee ?? 10_000n;

  const [amtAText, setAmtAText] = useState("");
  const [amtBText, setAmtBText] = useState("");
  const amountA = parseUnits(amtAText || "0", decA) ?? 0n;
  const amountB = parseUnits(amtBText || "0", decB) ?? 0n;

  const handleSubmit = async () => {
    if (amountA <= 0n || amountB <= 0n) {
      toast.error("Both amounts must be greater than zero.");
      return;
    }
    try {
      const shares = await addMutation.mutateAsync({
        poolId: pool.id,
        tokenA: pool.token_a,
        tokenB: pool.token_b,
        amountA,
        amountB,
        feeA,
        feeB,
        symbolA: symA,
        symbolB: symB,
        decimalsA: decA,
        decimalsB: decB,
      });
      toast.success(`Added liquidity (+${formatInteger(shares)} shares).`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md border-gold bg-card">
        <DialogHeader>
          <DialogTitle className="font-display">
            Add Liquidity · Satellite #{pool.id.toString()}
          </DialogTitle>
          <DialogDescription>
            Approves {symA} and {symB} directly from your wallet.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="sat-add-a">{symA} Amount</Label>
            <Input
              id="sat-add-a"
              value={amtAText}
              onChange={(e) => setAmtAText(e.target.value)}
              placeholder="0.0"
              className="font-mono"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sat-add-b">{symB} Amount</Label>
            <Input
              id="sat-add-b"
              value={amtBText}
              onChange={(e) => setAmtBText(e.target.value)}
              placeholder="0.0"
              className="font-mono"
            />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            className={GOLD_BUTTON}
            disabled={addMutation.isPending}
            onClick={() => void handleSubmit()}
          >
            {addMutation.isPending && (
              <Loader2 className="h-4 w-4 animate-spin" />
            )}
            Add Liquidity
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SatelliteRemoveLiqDialog({
  pool,
  principal,
  onClose,
}: {
  pool: SatellitePool;
  principal: Principal | null;
  onClose: () => void;
}) {
  const removeMutation = useRemoveSatelliteLiquidityMutation();
  const myShares = principal
    ? (pool.lp_shares.find(([p]) => p.toText() === principal.toText())?.[1] ??
      0n)
    : 0n;
  const [sharesText, setSharesText] = useState(myShares.toString());

  const handleSubmit = async () => {
    let shares = 0n;
    try {
      shares = BigInt(sharesText.trim());
    } catch {
      toast.error("Enter a valid integer share count.");
      return;
    }
    if (shares <= 0n) {
      toast.error("Shares must be greater than zero.");
      return;
    }
    try {
      await removeMutation.mutateAsync({ poolId: pool.id, shares });
      toast.success("Removed Satellite pool liquidity.");
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md border-gold bg-card">
        <DialogHeader>
          <DialogTitle className="font-display">
            Remove Liquidity · Satellite #{pool.id.toString()}
          </DialogTitle>
          <DialogDescription>
            Available shares: {formatInteger(myShares)}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="sat-rem-shares">LP Shares (raw integer units)</Label>
          <Input
            id="sat-rem-shares"
            value={sharesText}
            onChange={(e) => setSharesText(e.target.value)}
            className="font-mono"
          />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            className={GOLD_BUTTON}
            disabled={removeMutation.isPending}
            onClick={() => void handleSubmit()}
          >
            {removeMutation.isPending && (
              <Loader2 className="h-4 w-4 animate-spin" />
            )}
            Remove Liquidity
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
