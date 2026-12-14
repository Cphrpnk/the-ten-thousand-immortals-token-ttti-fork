import { Principal } from "@icp-sdk/core/principal";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Coins,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { type FormEvent, useMemo, useState } from "react";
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
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { Skeleton } from "../components/ui/skeleton";
import { TokenLogo } from "../components/wallet/TokenLogo";
import type { RedemptionReceipt } from "../declarations/v24";
import { useInternetIdentity } from "../hooks/useInternetIdentity";
import { useV24, useV24Tokens, useV24Valuation } from "../hooks/useV24";
import {
  type NonTtiCoreAsset,
  loadStoredRedemptionReceipts,
  useV24GuaranteeSnapshot,
  useV24ProcessRedemptionQueueMutation,
  useV24RedeemTtiMutation,
  useV24RetryReserveClaimMutation,
} from "../hooks/useV24Guarantee";
import { useWalletBalance } from "../hooks/useWallet";
import { formatUnits, parseUnits, spendableWithFees } from "../lib/token";
import {
  NON_TTI_CORE_KEYS,
  V24_ASSETS,
  assetKindKey,
  mulDivFloor,
  resolveLedgerId,
} from "../lib/v24";

const CARD_CLASS =
  "rounded-xl border border-gold bg-gradient-surface shadow-elevated transition-smooth";
const GOLD_BUTTON =
  "min-h-12 gap-2 rounded-lg border border-gold-strong bg-gradient-primary text-base font-semibold tracking-wide text-primary-foreground shadow-gold transition-smooth hover:shadow-gold-lg hover:brightness-110 active:scale-[0.99] disabled:shadow-none";

const REDEEM_PRESETS = ["0.001", "0.005", "0.01", "0.05"] as const;

function formatUsdE8(usdE8: bigint): string {
  return `$${formatUnits(usdE8, 8, 2)}`;
}

function shortPrincipal(p: Principal): string {
  const txt = p.toText();
  if (txt.length <= 16) return txt;
  return `${txt.slice(0, 7)}…${txt.slice(-5)}`;
}

export function GuaranteePage() {
  const { login, loginStatus } = useInternetIdentity();
  const { config, principal, isAuthenticated } = useV24();
  const { data: v24Tokens = [] } = useV24Tokens();
  const { data: valuation } = useV24Valuation();
  const snapshotQuery = useV24GuaranteeSnapshot();
  const snapshot = snapshotQuery.data;

  const redeemMutation = useV24RedeemTtiMutation();
  const processQueueMutation = useV24ProcessRedemptionQueueMutation();
  const retryClaimMutation = useV24RetryReserveClaimMutation();

  const [amountText, setAmountText] = useState("0.001");
  const [payoutAsset, setPayoutAsset] = useState<NonTtiCoreAsset>("ckBTC");
  const [step, setStep] = useState<"approving" | "redeeming" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = useState<RedemptionReceipt | null>(
    null,
  );

  const account = useMemo(
    () => (principal ? { owner: principal, subaccount: undefined } : undefined),
    [principal],
  );

  const ttiToken = useMemo(
    () => v24Tokens.find((t) => t.assetKey === "TTI"),
    [v24Tokens],
  );
  const ttiLedgerPrincipal = useMemo(() => {
    if (ttiToken) return ttiToken.canisterId;
    const cid = config ? resolveLedgerId(config, "TTI") : undefined;
    if (!cid) return undefined;
    try {
      return Principal.fromText(cid);
    } catch {
      return undefined;
    }
  }, [ttiToken, config]);

  const ttiFee = ttiToken?.fee ?? V24_ASSETS.TTI.defaultFee;
  const ttiBalanceQuery = useWalletBalance(ttiLedgerPrincipal, account);
  const ttiBalance = ttiBalanceQuery.data;

  const amountE8s = parseUnits(amountText, 8);
  const intrinsic = snapshot?.intrinsic ?? valuation?.intrinsicB ?? null;
  const rRedeemUsdE8 = intrinsic?.r_redeem_usd_e8s ?? 0n;
  const intrinsicBUsdE8 = intrinsic?.b_usd_e8s ?? 0n;

  const estimatedOwedUsdE8 = useMemo(() => {
    if (!amountE8s || amountE8s <= 0n || rRedeemUsdE8 <= 0n) return null;
    return mulDivFloor(rRedeemUsdE8, amountE8s, 100_000_000n);
  }, [amountE8s, rRedeemUsdE8]);

  const payoutRateUsdE8 = valuation?.ratesByAsset[payoutAsset] ?? null;
  const estimatedPayoutUnits = useMemo(() => {
    if (!estimatedOwedUsdE8 || !payoutRateUsdE8 || payoutRateUsdE8 <= 0n) {
      return null;
    }
    const unit = 10n ** BigInt(V24_ASSETS[payoutAsset].decimals);
    return mulDivFloor(estimatedOwedUsdE8, unit, payoutRateUsdE8);
  }, [estimatedOwedUsdE8, payoutRateUsdE8, payoutAsset]);

  // User needs `amountE8s + ttiFee (approve) + ttiFee (transfer_from)` on tti-ledger
  const requiredWalletTti =
    amountE8s && amountE8s > 0n ? amountE8s + ttiFee * 2n : 0n;
  const insufficientTti =
    isAuthenticated &&
    ttiBalance !== undefined &&
    amountE8s !== null &&
    amountE8s > 0n &&
    ttiBalance < requiredWalletTti;

  const isPaused = Boolean(snapshot?.reserveConfig?.paused);
  const canRedeem =
    isAuthenticated &&
    !isPaused &&
    amountE8s !== null &&
    amountE8s > 0n &&
    !insufficientTti &&
    !redeemMutation.isPending;

  const storedReceipts = useMemo(() => {
    const reserveId = config?.canisters["reserve-core"];
    const pText = principal?.toText();
    const saved = loadStoredRedemptionReceipts(reserveId, pText);
    if (!lastReceipt) return saved;
    return [lastReceipt, ...saved.filter((r) => r.id !== lastReceipt.id)];
  }, [config, principal, lastReceipt]);

  const busy = redeemMutation.isPending;

  const handleSetMax = () => {
    if (ttiBalance === undefined) return;
    const maxRedeemable =
      ttiBalance > ttiFee * 2n ? ttiBalance - ttiFee * 2n : 0n;
    setAmountText(
      formatUnits(maxRedeemable, 8, 8).replace(/\.?0+$/, "") || "0",
    );
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canRedeem || !amountE8s) return;
    setError(null);
    setLastReceipt(null);
    try {
      const receipt = await redeemMutation.mutateAsync({
        ttiAmountE8s: amountE8s,
        payoutAsset,
        ttiFee,
        onStep: (s) => setStep(s),
      });
      setLastReceipt(receipt);
      toast.success(`Redeemed ${formatUnits(receipt.tti_amount_e8s, 8)} TTI`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to redeem TTI.";
      setError(msg);
      toast.error(msg);
    } finally {
      setStep(null);
    }
  };

  const handleProcessQueue = async () => {
    try {
      const count = await processQueueMutation.mutateAsync(10n);
      toast.success(`Processed ${count.toString()} queued entry step(s).`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to process queue.",
      );
    }
  };

  const handleRetryClaim = async (assetKey: NonTtiCoreAsset) => {
    try {
      const claimed = await retryClaimMutation.mutateAsync(assetKey);
      toast.success(
        `Claimed ${formatUnits(claimed, V24_ASSETS[assetKey].decimals)} ${assetKey}.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Retry claim failed.");
    }
  };

  return (
    <div
      className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 md:py-10"
      data-ocid="guarantee.page"
    >
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-imperial text-gradient-gold text-2xl leading-tight md:text-3xl">
              Reserve Guarantee &amp; Redemption
            </h1>
            <Badge
              variant="outline"
              className="border-primary/40 bg-primary/10 text-primary"
            >
              <ShieldCheck className="mr-1 h-3 w-3" />
              r_redeem Floor
            </Badge>
          </div>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Redeem TTI at any time against the non-burnable Reserve at the
            parity floor{" "}
            <span className="font-mono text-foreground">
              r_redeem = min($10,000, B)
            </span>
            . Payouts draw from free <span className="font-mono">ckBTC</span>{" "}
            first, then free non-ckBTC <span className="font-mono">A_free</span>{" "}
            assets, or enter the deterministic FIFO queue.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void snapshotQuery.refetch()}
          disabled={snapshotQuery.isFetching}
          className="gap-1.5"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${snapshotQuery.isFetching ? "animate-spin" : ""}`}
          />
          Refresh
        </Button>
      </header>

      {snapshotQuery.isError && (
        <Alert variant="destructive" data-ocid="guarantee.error_state">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Reserve Query Error</AlertTitle>
          <AlertDescription>
            {snapshotQuery.error instanceof Error
              ? snapshotQuery.error.message
              : "Could not load reserve-core guarantee state."}
          </AlertDescription>
        </Alert>
      )}

      {isPaused && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Reserve Paused</AlertTitle>
          <AlertDescription>
            `reserve-core` is currently paused by governance. Redemptions are
            temporarily halted.
          </AlertDescription>
        </Alert>
      )}

      {/* Key Valuation Metrics */}
      {snapshotQuery.isLoading && !snapshot ? (
        <div
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          data-ocid="guarantee.loading_state"
        >
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : (
        <div
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          data-ocid="guarantee.summary.card"
        >
          <Card className={CARD_CLASS}>
            <CardContent className="p-4">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">
                Redemption Rate (r_redeem)
              </p>
              <p
                className="mt-1 font-mono text-xl font-bold text-primary"
                data-ocid="guarantee.redeem_rate"
              >
                {intrinsic ? `${formatUsdE8(rRedeemUsdE8)} / TTI` : "—"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Intrinsic B:{" "}
                <span className="font-mono">
                  {intrinsic ? formatUsdE8(intrinsicBUsdE8) : "—"}
                </span>
              </p>
            </CardContent>
          </Card>

          <Card className={CARD_CLASS}>
            <CardContent className="p-4">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">
                Free Reserve Cash (A_free)
              </p>
              <p
                className="mt-1 font-mono text-xl font-bold"
                data-ocid="guarantee.a_free"
              >
                {intrinsic ? formatUsdE8(intrinsic.a_free_usd_e8s) : "—"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Liquid Reserve:{" "}
                <span className="font-mono">
                  {intrinsic ? formatUsdE8(intrinsic.a_liquid_usd_e8s) : "—"}
                </span>
              </p>
            </CardContent>
          </Card>

          <Card className={CARD_CLASS}>
            <CardContent className="p-4">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">
                Active Circulation (C_active)
              </p>
              <p className="mt-1 font-mono text-xl font-bold">
                {intrinsic
                  ? `${formatUnits(intrinsic.c_active_e8s, 8, 4)} TTI`
                  : "—"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Returned Vault:{" "}
                <span className="font-mono">
                  {intrinsic
                    ? `${formatUnits(intrinsic.returned_tti_vault_e8s, 8, 4)} TTI`
                    : "—"}
                </span>
              </p>
            </CardContent>
          </Card>

          <Card className={CARD_CLASS}>
            <CardContent className="p-4">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">
                Acquisition Coverage
              </p>
              <p className="mt-1 font-mono text-xl font-bold">
                {snapshot?.coverage
                  ? `${(Number(snapshot.coverage.coverage_bps) / 100).toFixed(2)}%`
                  : "—"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Effective Reserve:{" "}
                <span className="font-mono">
                  {intrinsic ? formatUsdE8(intrinsic.r_eff_usd_e8s) : "—"}
                </span>
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Main Redeem + Reserve Composition */}
      <div className="grid gap-6 lg:grid-cols-5">
        {/* Left: Redeem Form */}
        <Card
          className={`${CARD_CLASS} lg:col-span-3`}
          data-ocid="guarantee.redeem.card"
        >
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display text-xl">
              <Coins className="h-5 w-5 text-primary" />
              Redeem TTI from Reserve
            </CardTitle>
            <CardDescription>
              Approves `reserve-core` via ICRC-2, deposits TTI into the
              non-burnable Returned TTI Vault, and pays out in ckBTC or via DEX
              FX conversion.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Quantity */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <Label htmlFor="redeem-tti-amount">
                    TTI Amount to Redeem
                  </Label>
                  {isAuthenticated && (
                    <span className="font-mono text-muted-foreground">
                      Balance:{" "}
                      {ttiBalance !== undefined
                        ? `${formatUnits(ttiBalance, 8, 6)} TTI`
                        : "…"}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Input
                    id="redeem-tti-amount"
                    type="text"
                    inputMode="decimal"
                    value={amountText}
                    onChange={(e) => {
                      setAmountText(e.target.value);
                      setError(null);
                    }}
                    disabled={busy}
                    placeholder="0.001"
                    className="h-12 border-gold bg-background/60 pr-24 font-mono text-lg tabular-nums"
                    data-ocid="guarantee.amount_input"
                  />
                  <div className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1.5">
                    {isAuthenticated && ttiBalance !== undefined && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 font-mono text-xs text-primary"
                        onClick={handleSetMax}
                        disabled={busy}
                      >
                        MAX
                      </Button>
                    )}
                    <span className="pr-2 font-mono text-sm font-semibold text-primary">
                      TTI
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {REDEEM_PRESETS.map((preset) => (
                    <Button
                      key={preset}
                      type="button"
                      variant={amountText === preset ? "secondary" : "outline"}
                      size="sm"
                      className="h-7 font-mono text-xs"
                      onClick={() => {
                        setAmountText(preset);
                        setError(null);
                      }}
                      disabled={busy}
                    >
                      {preset} TTI
                    </Button>
                  ))}
                </div>
                <AmountSlider
                  valueText={amountText}
                  onChangeText={(text) => {
                    setAmountText(text);
                    setError(null);
                  }}
                  decimals={8}
                  max={
                    ttiBalance !== undefined
                      ? spendableWithFees(ttiBalance, ttiFee, 2)
                      : undefined
                  }
                  disabled={busy}
                  label="TTI amount to redeem"
                  formatValue={(value) => `${formatUnits(value, 8, 0)} TTI`}
                  ocid="guarantee.amount_slider"
                />
              </div>

              {/* Payout Asset */}
              <div className="space-y-2">
                <Label>Payout Asset</Label>
                <Select
                  value={payoutAsset}
                  onValueChange={(v) => {
                    setPayoutAsset(v as NonTtiCoreAsset);
                    setError(null);
                  }}
                  disabled={busy}
                >
                  <SelectTrigger data-ocid="guarantee.payout_select">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {NON_TTI_CORE_KEYS.map((key) => (
                      <SelectItem key={key} value={key}>
                        <span className="flex items-center gap-2">
                          <TokenLogo
                            symbol={V24_ASSETS[key].symbol}
                            canisterId={
                              (config
                                ? resolveLedgerId(config, key)
                                : undefined) ?? key
                            }
                            className="h-4 w-4"
                          />
                          <span>{key}</span>
                          <span className="text-xs text-muted-foreground">
                            {key === "ckBTC"
                              ? "(Direct Reserve payout)"
                              : "(FX payout via DEX)"}
                          </span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Quote Breakdown */}
              <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    Redemption Parity (r_redeem)
                  </span>
                  <span className="font-mono">
                    {rRedeemUsdE8 > 0n
                      ? `${formatUsdE8(rRedeemUsdE8)} / TTI`
                      : "—"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    Estimated Claim Value
                  </span>
                  <span className="font-mono font-semibold text-foreground">
                    {estimatedOwedUsdE8 !== null
                      ? formatUsdE8(estimatedOwedUsdE8)
                      : "—"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    Estimated Gross Payout ({payoutAsset})
                  </span>
                  <span className="font-mono font-semibold text-primary">
                    {estimatedPayoutUnits !== null
                      ? `≈ ${formatUnits(
                          estimatedPayoutUnits,
                          V24_ASSETS[payoutAsset].decimals,
                          6,
                        )} ${payoutAsset}`
                      : "—"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    TTI Ledger Fee Allowance
                  </span>
                  <span className="font-mono">
                    {formatUnits(ttiFee * 2n, 8, 8)} TTI
                  </span>
                </div>
              </div>

              {insufficientTti && (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertTitle>Insufficient TTI Balance</AlertTitle>
                  <AlertDescription className="text-xs">
                    Need {formatUnits(requiredWalletTti, 8, 6)} TTI (including
                    ledger approve/transfer fees), have{" "}
                    {formatUnits(ttiBalance ?? 0n, 8, 6)} TTI.
                  </AlertDescription>
                </Alert>
              )}

              {error && (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertTitle>Redemption Error</AlertTitle>
                  <AlertDescription className="text-xs break-words">
                    {error}
                  </AlertDescription>
                </Alert>
              )}

              {lastReceipt && (
                <Alert
                  className="border-emerald-500/40 bg-emerald-500/10"
                  data-ocid="guarantee.redeem_success"
                >
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  <AlertTitle className="text-emerald-300">
                    Redemption Settled
                  </AlertTitle>
                  <AlertDescription className="space-y-1 text-xs">
                    <p>
                      Redeemed{" "}
                      <span className="font-mono font-semibold">
                        {formatUnits(lastReceipt.tti_amount_e8s, 8, 6)} TTI
                      </span>{" "}
                      at {formatUsdE8(lastReceipt.rate_usd_e8s)}/TTI (Requested{" "}
                      {assetKindKey(lastReceipt.payout_asset)}).
                    </p>
                    <p className="font-mono">
                      Paid now: {formatUnits(lastReceipt.paid_ckbtc_e8s, 8, 8)}{" "}
                      ckBTC eq · Queued:{" "}
                      {formatUnits(lastReceipt.queued_ckbtc_e8s, 8, 8)} ckBTC eq
                    </p>
                  </AlertDescription>
                </Alert>
              )}

              {!isAuthenticated ? (
                <Button
                  type="button"
                  onClick={() => login()}
                  disabled={loginStatus === "logging-in"}
                  className={`w-full ${GOLD_BUTTON}`}
                  data-ocid="guarantee.signin_button"
                >
                  <Wallet className="h-4 w-4" />
                  {loginStatus === "logging-in"
                    ? "Connecting..."
                    : "Sign In to Redeem"}
                </Button>
              ) : (
                <Button
                  type="submit"
                  disabled={!canRedeem}
                  className={`w-full ${GOLD_BUTTON}`}
                  data-ocid="guarantee.redeem_button"
                >
                  {busy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {step === "approving"
                        ? "Approving TTI..."
                        : "Redeeming against Reserve..."}
                    </>
                  ) : (
                    <>
                      Approve &amp; Redeem TTI
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>
              )}
            </form>
          </CardContent>
        </Card>

        {/* Right: Reserve Backing & Claimables */}
        <Card className={`${CARD_CLASS} lg:col-span-2`}>
          <CardHeader>
            <CardTitle className="font-display text-lg">
              Reserve Assets (A_liquid / A_free)
            </CardTitle>
            <CardDescription>
              Live custody balances tracked by `reserve-core`.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {snapshot?.assets && snapshot.assets.length > 0 ? (
              <div className="space-y-2.5">
                {snapshot.assets.map((row) => (
                  <div
                    key={row.assetKey}
                    className="flex items-center justify-between rounded-lg border border-border bg-muted/20 p-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <TokenLogo
                        symbol={V24_ASSETS[row.assetKey].symbol}
                        canisterId={
                          (config
                            ? resolveLedgerId(config, row.assetKey)
                            : undefined) ?? row.assetKey
                        }
                        className="h-4 w-4"
                      />
                      <div>
                        <p className="font-semibold">{row.assetKey}</p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          Free:{" "}
                          {formatUnits(
                            row.free,
                            V24_ASSETS[row.assetKey].decimals,
                            6,
                          )}
                        </p>
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <p>
                        {formatUnits(
                          row.liquid,
                          V24_ASSETS[row.assetKey].decimals,
                          6,
                        )}
                      </p>
                      {row.transit > 0n && (
                        <p className="text-[11px] text-amber-300">
                          Transit:{" "}
                          {formatUnits(
                            row.transit,
                            V24_ASSETS[row.assetKey].decimals,
                            6,
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                No reserve assets held yet. Mint TTI on /buy to seed Reserve
                backing.
              </p>
            )}

            {/* Claimable Retry Payouts */}
            {snapshot?.claimable && snapshot.claimable.length > 0 && (
              <div className="space-y-2 border-t border-border pt-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                  Claimable Redemption Payouts
                </p>
                {snapshot.claimable.map((c) => (
                  <div
                    key={c.assetKey}
                    className="flex items-center justify-between rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs"
                  >
                    <span className="font-mono">
                      {formatUnits(c.amount, V24_ASSETS[c.assetKey].decimals)}{" "}
                      {c.assetKey}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleRetryClaim(c.assetKey)}
                      disabled={retryClaimMutation.isPending}
                    >
                      Retry Claim
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* FIFO Queue & History */}
      <div className="grid gap-6 md:grid-cols-2">
        <Card className={CARD_CLASS} data-ocid="guarantee.queue.card">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="font-display text-lg">
                Redemption Queue
              </CardTitle>
              <CardDescription>
                Pending Tier-1/Tier-2 redemptions when free cash is exhausted.
              </CardDescription>
            </div>
            {(snapshot?.redemptionQueue?.entries.length ?? 0) > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleProcessQueue()}
                disabled={processQueueMutation.isPending}
              >
                {processQueueMutation.isPending
                  ? "Processing..."
                  : "Process Queue"}
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex justify-between rounded-md bg-muted/20 p-2.5 font-mono">
              <span className="text-muted-foreground">Total Queued</span>
              <span>
                {snapshot?.redemptionQueue
                  ? `${formatUnits(snapshot.redemptionQueue.total_queued_ckbtc_e8s, 8, 8)} ckBTC eq`
                  : "0 ckBTC"}
              </span>
            </div>
            {snapshot?.redemptionQueue &&
            snapshot.redemptionQueue.entries.length > 0 ? (
              <ul className="space-y-2">
                {snapshot.redemptionQueue.entries.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center justify-between rounded-md border border-border p-2.5 font-mono"
                  >
                    <div>
                      <p className="font-semibold">
                        {shortPrincipal(entry.caller)} ·{" "}
                        {assetKindKey(entry.payout_asset)}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {entry.id}
                      </p>
                    </div>
                    <span>
                      {formatUnits(entry.remaining_ckbtc_e8s, 8, 8)} ckBTC eq
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                Queue is empty — redemptions currently settle immediately.
              </p>
            )}
          </CardContent>
        </Card>

        <Card className={CARD_CLASS} data-ocid="guarantee.conversion.card">
          <CardHeader>
            <CardTitle className="font-display text-lg">
              Conversion Queue
            </CardTitle>
            <CardDescription>
              Non-ckBTC reserve assets waiting to convert into ckBTC through
              internal pools, one slice per asset per epoch.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {snapshot?.conversionQueue &&
            snapshot.conversionQueue.length > 0 ? (
              <ul className="space-y-2">
                {snapshot.conversionQueue.map((entry) => {
                  const key = assetKindKey(entry.asset);
                  const meta = V24_ASSETS[key];
                  return (
                    <li
                      key={key}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-2.5 font-mono"
                    >
                      <div>
                        <p className="font-semibold">{key}</p>
                        <p className="text-[11px] text-muted-foreground">
                          Value {formatUsdE8(entry.usd_value_e8s)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p>
                          {formatUnits(entry.a_liquid, meta.decimals, 6)} {key}
                        </p>
                        {entry.a_transit > 0n && (
                          <p className="text-[11px] text-amber-300">
                            Transit{" "}
                            {formatUnits(entry.a_transit, meta.decimals, 6)}
                          </p>
                        )}
                        <p className="text-[11px] text-muted-foreground">
                          Free {formatUnits(entry.a_free, meta.decimals, 6)}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                Nothing queued — non-ckBTC reserve assets convert at mint or are
                held ready for conversion.
              </p>
            )}
          </CardContent>
        </Card>

        <Card className={CARD_CLASS} data-ocid="guarantee.history.card">
          <CardHeader>
            <CardTitle className="font-display text-lg">
              Redemption Activity
            </CardTitle>
            <CardDescription>
              Your recent receipts and `reserve-core` audit events.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {storedReceipts.length > 0 && (
              <div className="space-y-2">
                <p className="font-semibold text-foreground">Your Receipts</p>
                {storedReceipts.slice(0, 5).map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded-md border border-border bg-muted/20 p-2.5 font-mono"
                  >
                    <div>
                      <p className="font-semibold">
                        {formatUnits(r.tti_amount_e8s, 8, 6)} TTI →{" "}
                        {assetKindKey(r.payout_asset)}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Rate {formatUsdE8(r.rate_usd_e8s)}/TTI
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-emerald-400">
                        Paid {formatUnits(r.paid_ckbtc_e8s, 8, 8)} ckBTC eq
                      </p>
                      {r.queued_ckbtc_e8s > 0n && (
                        <p className="text-amber-300">
                          Queued {formatUnits(r.queued_ckbtc_e8s, 8, 8)}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {snapshot?.recentAuditEvents &&
            snapshot.recentAuditEvents.length > 0 ? (
              <div className="space-y-1.5">
                <p className="font-semibold text-foreground">
                  Reserve Audit Events
                </p>
                <ul className="max-h-48 space-y-1 overflow-y-auto font-mono text-[11px] text-muted-foreground">
                  {snapshot.recentAuditEvents.map((ev, idx) => (
                    <li
                      key={`${idx}-${ev.slice(0, 24)}`}
                      className="rounded border border-border/60 bg-background/40 px-2 py-1 break-all"
                    >
                      {ev}
                    </li>
                  ))}
                </ul>
              </div>
            ) : storedReceipts.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No redemptions recorded yet.
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
