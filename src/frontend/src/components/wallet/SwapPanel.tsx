import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpDown,
  CheckCircle2,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import type { Account } from "../../backend";
import {
  useCoreSwapMutation,
  useSatelliteSwapMutation,
  useV24,
  useV24EscrowBalances,
  useV24PoolsData,
  useV24Tokens,
  useV24Valuation,
} from "../../hooks/useV24";
import { useWalletBalance } from "../../hooks/useWallet";
import { formatUnits, parseUnits, unitsInputValue } from "../../lib/token";
import type { TokenDescriptor } from "../../lib/tokenRegistry";
import {
  type CoreAssetKey,
  V24_ASSETS,
  V24_CORE_ASSET_ORDER,
  applySlippageMinOut,
  findCoreSwapQuote,
  isForbiddenPair,
  quoteSatelliteExactIn,
  resolveLedgerId,
} from "../../lib/v24";
import { AmountSlider } from "../AmountSlider";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import { Switch } from "../ui/switch";
import { TokenLogo } from "./TokenLogo";

const SLIPPAGE_PRESETS = ["0.1", "0.5", "1"] as const;
const DEFAULT_SLIPPAGE = "0.5";

interface SwapPanelProps {
  tokens: Array<TokenDescriptor>;
  account: Account | undefined;
  /** Ledger IDs preselected as source and destination. */
  initialFrom?: string;
  initialTo?: string;
}

function formatAmount(amount: bigint, decimals: number): string {
  return formatUnits(amount, decimals, 4);
}

function keyForLedgerId(
  ledgerId: string | undefined,
  tokens: Array<{ assetKey: CoreAssetKey; ledgerId?: string }>,
): CoreAssetKey | null {
  if (!ledgerId) return null;
  const hit = tokens.find((t) => t.ledgerId === ledgerId);
  return hit ? hit.assetKey : null;
}

/**
 * TTI Core & Phase-4 Satellite Swap Panel wired directly to `dex-core`.
 */
export function SwapPanel({
  tokens: rawTokens,
  account,
  initialFrom,
  initialTo,
}: SwapPanelProps) {
  const { config, principal, isAuthenticated } = useV24();
  const { data: v24Tokens = [] } = useV24Tokens();
  const { data: poolsData, isLoading: poolsLoading } = useV24PoolsData();
  const { data: escrowBalances = [] } = useV24EscrowBalances(principal);
  const { data: valuation } = useV24Valuation();
  const coreSwap = useCoreSwapMutation();
  const satelliteSwap = useSatelliteSwapMutation();

  const coreTokenInfos = useMemo(() => {
    return V24_CORE_ASSET_ORDER.map((key) => {
      const meta = V24_ASSETS[key];
      const v24 = v24Tokens.find((t) => t.assetKey === key);
      const ledgerId =
        v24?.canisterId.toText() ??
        (config ? resolveLedgerId(config, key) : undefined);
      const rawMatch = ledgerId
        ? rawTokens.find((t) => t.canisterId.toText() === ledgerId)
        : undefined;
      return {
        assetKey: key,
        symbol: meta.symbol,
        name: meta.name,
        decimals: v24?.decimals ?? rawMatch?.decimals ?? meta.decimals,
        fee: v24?.fee ?? rawMatch?.fee ?? meta.defaultFee,
        ledgerId,
        descriptor: v24 ?? rawMatch,
      };
    });
  }, [v24Tokens, rawTokens, config]);

  const initialFromKey = keyForLedgerId(initialFrom, coreTokenInfos) ?? "ICP";
  const initialToKey =
    keyForLedgerId(initialTo, coreTokenInfos) ??
    (initialFromKey === "TTI" ? "ICP" : "TTI");

  const [mode, setMode] = useState<"core" | "satellite">("core");
  const [fromKey, setFromKey] = useState<CoreAssetKey>(initialFromKey);
  const [toKey, setToKey] = useState<CoreAssetKey>(initialToKey);
  const [amount, setAmount] = useState("");
  const [slippage, setSlippage] = useState(DEFAULT_SLIPPAGE);
  const [fundFromWallet, setFundFromWallet] = useState(true);
  const [withdrawToWallet, setWithdrawToWallet] = useState(true);
  const [step, setStep] = useState<
    "approve" | "deposit" | "swap" | "withdraw" | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    amountOut: bigint;
    symbolOut: string;
    decimalsOut: number;
    deposited: bigint;
    withdrawnToWallet: boolean;
    withdrawError?: string;
  } | null>(null);

  // Phase-4 Satellite selector state. Satellite swaps stay hidden until
  // Phase 4 is active, even if an empty pool record exists.
  const dexPhase = poolsData?.dexConfig?.phase;
  const isPhase4Active =
    dexPhase !== undefined && "Phase4YieldAssets" in dexPhase;
  const satellitePools = isPhase4Active
    ? (poolsData?.satellitePools ?? [])
    : [];
  const [satPoolId, setSatPoolId] = useState<string>(
    satellitePools[0]?.id.toString() ?? "",
  );
  const [satDirection, setSatDirection] = useState<"aToB" | "bToA">("aToB");

  useEffect(() => {
    if (!satPoolId && satellitePools[0]) {
      setSatPoolId(satellitePools[0].id.toString());
    }
  }, [satPoolId, satellitePools]);

  useEffect(() => {
    if (!isPhase4Active && mode === "satellite") {
      setMode("core");
    }
  }, [isPhase4Active, mode]);

  const fromInfo = coreTokenInfos.find((t) => t.assetKey === fromKey);
  const toInfo = coreTokenInfos.find((t) => t.assetKey === toKey);

  const effectiveAccount = useMemo(
    () =>
      account ??
      (principal ? { owner: principal, subaccount: undefined } : undefined),
    [account, principal],
  );
  const { data: walletBalance } = useWalletBalance(
    fromInfo?.descriptor?.canisterId,
    effectiveAccount,
  );

  const fromEscrowEntry = escrowBalances.find((e) => e.assetKey === fromKey);
  const escrowAvailable = fromEscrowEntry?.escrow.available ?? 0n;

  const sameAsset = fromKey === toKey;
  const amountIn = fromInfo ? parseUnits(amount, fromInfo.decimals) : null;
  const slippageBps = parseUnits(slippage, 2);
  const slippageValid =
    slippageBps !== null && slippageBps >= 1n && slippageBps <= 5000n;

  const livePools = poolsData?.livePools ?? [];
  const quote = useMemo(() => {
    if (mode !== "core" || !amountIn || amountIn <= 0n || sameAsset) {
      return null;
    }
    return findCoreSwapQuote(livePools, fromKey, toKey, amountIn);
  }, [mode, livePools, fromKey, toKey, amountIn, sameAsset]);

  const minOut =
    quote && slippageValid
      ? applySlippageMinOut(quote.amountOut, slippageBps)
      : null;

  // Compute spendable limit for `fromKey`
  const walletSpendable =
    walletBalance !== undefined && fromInfo
      ? walletBalance > fromInfo.fee * 2n
        ? walletBalance - fromInfo.fee * 2n
        : 0n
      : 0n;
  const ttiFeeNeeded = fromKey === "TTI" ? 100n : 0n;
  const maxEscrowInput =
    escrowAvailable > ttiFeeNeeded ? escrowAvailable - ttiFeeNeeded : 0n;
  const totalMaxInput = fundFromWallet
    ? maxEscrowInput + walletSpendable
    : maxEscrowInput;

  const shortfall =
    quote && quote.escrowRequired > escrowAvailable
      ? quote.escrowRequired - escrowAvailable
      : 0n;
  const needsWalletDeposit = shortfall > 0n;
  const walletShort =
    needsWalletDeposit &&
    fromInfo !== undefined &&
    walletBalance !== undefined &&
    walletBalance < shortfall + fromInfo.fee * 2n;

  const running =
    step !== null || coreSwap.isPending || satelliteSwap.isPending;

  const flip = () => {
    setFromKey(toKey);
    setToKey(fromKey);
    setAmount("");
    setError(null);
    setResult(null);
  };

  const applyPercent = (pct: number) => {
    if (!fromInfo || totalMaxInput <= 0n) return;
    const target = (totalMaxInput * BigInt(pct)) / 100n;
    setAmount(unitsInputValue(target, fromInfo.decimals));
    setError(null);
    setResult(null);
  };

  const fromUsdRate = valuation?.ratesByAsset[fromKey];
  const toUsdRate = valuation?.ratesByAsset[toKey];

  const handleCoreSwap = async () => {
    if (
      !isAuthenticated ||
      !principal ||
      !fromInfo ||
      !toInfo ||
      !quote ||
      minOut === null ||
      running
    ) {
      return;
    }
    setError(null);
    setResult(null);
    try {
      const outcome = await coreSwap.mutateAsync({
        fromKey,
        toKey,
        amountIn: quote.amountIn,
        minOut,
        escrowAvailableIn: escrowAvailable,
        escrowRequired: quote.escrowRequired,
        fromLedgerId: fromInfo.ledgerId,
        fromFee: fromInfo.fee,
        fromDecimals: fromInfo.decimals,
        toFee: toInfo.fee,
        fundFromWallet,
        withdrawToWallet,
        onStep: setStep,
      });
      setResult({
        amountOut: outcome.amountOut,
        symbolOut: toInfo.symbol,
        decimalsOut: toInfo.decimals,
        deposited: outcome.deposited,
        withdrawnToWallet: outcome.withdrawnToWallet,
        withdrawError: outcome.withdrawError,
      });
      setAmount("");
      if (outcome.withdrawError) {
        toast.warning(
          `Swapped ${formatAmount(outcome.amountOut, toInfo.decimals)} ${toInfo.symbol} into DEX escrow (withdraw skipped: ${outcome.withdrawError}).`,
        );
      } else {
        toast.success(
          `Swapped for ${formatAmount(outcome.amountOut, toInfo.decimals)} ${toInfo.symbol}${outcome.withdrawnToWallet ? " (sent to wallet)" : " (in DEX escrow)"}.`,
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      toast.error(msg);
    } finally {
      setStep(null);
    }
  };

  // Satellite swap helpers
  const activeSatPool = satellitePools.find(
    (p) => p.id.toString() === satPoolId,
  );
  const satTokenIn = activeSatPool
    ? satDirection === "aToB"
      ? activeSatPool.token_a
      : activeSatPool.token_b
    : null;
  const satTokenOut = activeSatPool
    ? satDirection === "aToB"
      ? activeSatPool.token_b
      : activeSatPool.token_a
    : null;
  const satMetaIn = satTokenIn
    ? rawTokens.find((t) => t.canisterId.toText() === satTokenIn.toText())
    : undefined;
  const satMetaOut = satTokenOut
    ? rawTokens.find((t) => t.canisterId.toText() === satTokenOut.toText())
    : undefined;
  const satDecimalsIn = satMetaIn?.decimals ?? 8;
  const satDecimalsOut = satMetaOut?.decimals ?? 8;
  const satFeeIn = satMetaIn?.fee ?? 10_000n;
  const satFeeOut = satMetaOut?.fee ?? 10_000n;
  const satAmountIn = parseUnits(amount, satDecimalsIn);
  const satQuote =
    activeSatPool && satTokenIn && satAmountIn && satAmountIn > 0n
      ? quoteSatelliteExactIn(
          activeSatPool,
          satTokenIn.toText(),
          satAmountIn,
          satFeeOut,
        )
      : null;

  const handleSatelliteSwap = async () => {
    if (
      !activeSatPool ||
      !satTokenIn ||
      !satAmountIn ||
      !satQuote ||
      !slippageValid ||
      running
    ) {
      return;
    }
    setError(null);
    setResult(null);
    try {
      setStep("approve");
      const minSatOut = applySlippageMinOut(satQuote.netOut, slippageBps);
      const out = await satelliteSwap.mutateAsync({
        poolId: activeSatPool.id,
        tokenIn: satTokenIn,
        amountIn: satAmountIn,
        minOut: minSatOut,
        feeIn: satFeeIn,
        symbolIn: satMetaIn?.symbol ?? "TOKEN",
        decimalsIn: satDecimalsIn,
      });
      setResult({
        amountOut: out,
        symbolOut: satMetaOut?.symbol ?? "TOKEN",
        decimalsOut: satDecimalsOut,
        deposited: 0n,
        withdrawnToWallet: true,
      });
      setAmount("");
      toast.success(
        `Satellite swap received ${formatAmount(out, satDecimalsOut)} ${satMetaOut?.symbol ?? "tokens"}.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      toast.error(msg);
    } finally {
      setStep(null);
    }
  };

  const canExecuteCore =
    isAuthenticated &&
    !sameAsset &&
    amountIn !== null &&
    amountIn > 0n &&
    slippageValid &&
    quote !== null &&
    minOut !== null &&
    !walletShort &&
    (fundFromWallet || !needsWalletDeposit) &&
    !running;

  return (
    <div className="flex flex-col gap-4" data-ocid="wallet.swap.panel">
      {satellitePools.length > 0 && (
        <div className="flex rounded-lg border border-gold bg-muted/40 p-1 text-xs">
          <button
            type="button"
            onClick={() => {
              setMode("core");
              setError(null);
              setResult(null);
            }}
            className={`flex-1 rounded-md px-3 py-1.5 font-medium transition-smooth ${
              mode === "core"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Core IS Pools ({livePools.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("satellite");
              setError(null);
              setResult(null);
            }}
            className={`flex-1 rounded-md px-3 py-1.5 font-medium transition-smooth ${
              mode === "satellite"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Phase-4 Satellites ({satellitePools.length})
          </button>
        </div>
      )}

      {mode === "core" ? (
        <>
          {/* From Asset */}
          <div className="space-y-2 rounded-lg border border-gold/60 bg-background/60 p-3">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <Label htmlFor="swap-from-amount">From</Label>
              <span className="font-mono tabular-nums">
                Escrow:{" "}
                {fromInfo
                  ? formatAmount(escrowAvailable, fromInfo.decimals)
                  : "—"}{" "}
                · Wallet:{" "}
                {walletBalance !== undefined && fromInfo
                  ? formatAmount(walletBalance, fromInfo.decimals)
                  : "—"}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Select
                value={fromKey}
                onValueChange={(val) => {
                  setFromKey(val as CoreAssetKey);
                  setError(null);
                  setResult(null);
                }}
              >
                <SelectTrigger className="w-36 border-gold bg-card">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {coreTokenInfos.map((tk) => (
                    <SelectItem key={tk.assetKey} value={tk.assetKey}>
                      <span className="flex items-center gap-2">
                        <TokenLogo
                          symbol={tk.symbol}
                          canisterId={tk.ledgerId ?? tk.symbol}
                          className="h-5 w-5"
                        />
                        <span>{tk.symbol}</span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Input
                id="swap-from-amount"
                type="text"
                inputMode="decimal"
                placeholder="0.00"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setError(null);
                  setResult(null);
                }}
                disabled={running}
                className="border-gold/50 bg-background font-mono text-right text-base tabular-nums"
                data-ocid="wallet.swap.amount_input"
              />
            </div>

            {fromInfo && (
              <AmountSlider
                valueText={amount}
                onChangeText={(text) => {
                  setAmount(text);
                  setError(null);
                  setResult(null);
                }}
                decimals={fromInfo.decimals}
                max={totalMaxInput}
                disabled={running}
                label="Swap amount"
                formatValue={(value) =>
                  `${formatUnits(value, fromInfo.decimals, 0)} ${fromInfo.symbol}`
                }
                ocid="wallet.swap.amount_slider"
              />
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex gap-1">
                {[25, 50, 75, 100].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    disabled={running || totalMaxInput <= 0n}
                    onClick={() => applyPercent(pct)}
                    className="rounded border border-gold/40 px-2 py-0.5 font-mono text-[11px] text-muted-foreground transition-smooth hover:border-gold-strong hover:text-primary disabled:opacity-40"
                  >
                    {pct}%
                  </button>
                ))}
              </div>
              {amountIn && amountIn > 0n && fromUsdRate && (
                <span className="font-mono text-xs text-muted-foreground">
                  ≈ $
                  {formatUnits(
                    (amountIn * fromUsdRate) /
                      10n ** BigInt(fromInfo?.decimals ?? 8),
                    8,
                  )}{" "}
                  USD
                </span>
              )}
            </div>
          </div>

          <div className="-my-2 flex justify-center">
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={flip}
              disabled={running}
              className="h-8 w-8 rounded-full border-gold bg-card hover:border-gold-strong"
              aria-label="Flip swap direction"
              data-ocid="wallet.swap.flip_button"
            >
              <ArrowUpDown className="h-4 w-4" />
            </Button>
          </div>

          {/* To Asset */}
          <div className="space-y-2 rounded-lg border border-gold/60 bg-background/60 p-3">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>To (estimated)</span>
              <span className="font-mono tabular-nums">
                {quote
                  ? `${quote.hops.length}-hop via ${quote.pathKeys.join(" → ")}`
                  : "dex-core CPMM (0.30% fee)"}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Select
                value={toKey}
                onValueChange={(val) => {
                  setToKey(val as CoreAssetKey);
                  setError(null);
                  setResult(null);
                }}
              >
                <SelectTrigger className="w-36 border-gold bg-card">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {coreTokenInfos.map((tk) => (
                    <SelectItem key={tk.assetKey} value={tk.assetKey}>
                      <span className="flex items-center gap-2">
                        <TokenLogo
                          symbol={tk.symbol}
                          canisterId={tk.ledgerId ?? tk.symbol}
                          className="h-5 w-5"
                        />
                        <span>{tk.symbol}</span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <div className="flex-1 rounded-md border border-border bg-muted/30 px-3 py-2 text-right font-mono text-base font-semibold tabular-nums">
                {quote && toInfo
                  ? formatAmount(quote.amountOut, toInfo.decimals)
                  : "0.00"}
              </div>
            </div>

            {quote && toInfo && toUsdRate && (
              <div className="text-right font-mono text-xs text-muted-foreground">
                ≈ $
                {formatUnits(
                  (quote.amountOut * toUsdRate) /
                    10n ** BigInt(toInfo.decimals),
                  8,
                )}{" "}
                USD
              </div>
            )}
          </div>

          {/* Slippage & Escrow toggles */}
          <div className="space-y-2.5 rounded-lg border border-border bg-muted/20 p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Max slippage</span>
              <div className="flex items-center gap-1.5">
                {SLIPPAGE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSlippage(preset)}
                    className={`rounded border px-2 py-0.5 font-mono transition-smooth ${
                      slippage === preset
                        ? "border-gold-strong bg-primary/15 text-primary"
                        : "border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {preset}%
                  </button>
                ))}
                <Input
                  value={slippage}
                  onChange={(e) => setSlippage(e.target.value)}
                  className="h-7 w-16 px-2 text-right font-mono text-xs"
                  aria-label="Custom slippage percentage"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-medium text-foreground">
                  Auto-fund escrow shortfall from wallet
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {needsWalletDeposit && fromInfo
                    ? `Deposits ${formatAmount(shortfall, fromInfo.decimals)} ${fromInfo.symbol} via ICRC-2 if enabled`
                    : "Escrow covers this trade (0 ledger approve needed)"}
                </div>
              </div>
              <Switch
                checked={fundFromWallet}
                onCheckedChange={setFundFromWallet}
                disabled={running}
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-medium text-foreground">
                  Withdraw output directly to wallet
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Leave off to keep swapped output inside DEX escrow
                </div>
              </div>
              <Switch
                checked={withdrawToWallet}
                onCheckedChange={setWithdrawToWallet}
                disabled={running}
              />
            </div>
          </div>

          {/* Quote breakdown */}
          {quote && toInfo && fromInfo && minOut !== null && (
            <div className="space-y-1.5 rounded-lg border border-gold/40 bg-primary/5 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Route</span>
                <span className="flex items-center gap-1 font-mono font-medium">
                  {quote.pathKeys.map((k, idx) => (
                    <span key={k} className="inline-flex items-center gap-1">
                      {idx > 0 && (
                        <ArrowRight className="h-3 w-3 text-primary" />
                      )}
                      {k}
                    </span>
                  ))}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">
                  Minimum received ({slippage}% slippage)
                </span>
                <span className="font-mono tabular-nums">
                  {formatAmount(minOut, toInfo.decimals)} {toInfo.symbol}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">
                  Max hop price impact
                </span>
                <span className="font-mono tabular-nums">
                  {(Number(quote.maxImpactBps) / 100).toFixed(2)}%
                </span>
              </div>
              {quote.ttiFixedFee > 0n && (
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">
                    TTI protocol transfer fee
                  </span>
                  <span className="font-mono tabular-nums">
                    {formatAmount(quote.ttiFixedFee, 8)} TTI
                  </span>
                </div>
              )}
              {needsWalletDeposit && (
                <div className="flex items-center justify-between text-amber-400">
                  <span>Wallet deposit required</span>
                  <span className="font-mono tabular-nums">
                    {formatAmount(shortfall, fromInfo.decimals)}{" "}
                    {fromInfo.symbol}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Status Notices */}
          {!isAuthenticated && (
            <div className="rounded-lg border border-gold/50 bg-primary/5 p-3 text-xs text-muted-foreground">
              Sign in with Internet Identity to swap on dex-core.
            </div>
          )}
          {sameAsset && (
            <div className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0" />
              Select two different assets to swap.
            </div>
          )}
          {!sameAsset && isForbiddenPair(fromKey, toKey) && !quote && (
            <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
              Direct ckUSDC/ckUSDT pool is disabled (I-06). Swaps route across a
              2-hop hub (e.g. ckBTC / ICP / TTI) once healthy pools exist.
            </div>
          )}
          {!poolsLoading &&
            !sameAsset &&
            amountIn !== null &&
            amountIn > 0n &&
            !quote && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>
                  No healthy Core pool route currently connects {fromKey} and{" "}
                  {toKey}. Open a pool via /buy (Path A Mint) or /pools
                  (Bootstrap Vault).
                </span>
              </div>
            )}
          {walletShort && fromInfo && (
            <div className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0" />
              Insufficient {fromInfo.symbol} wallet + escrow balance (including
              ledger fees) for this swap.
            </div>
          )}
          {!fundFromWallet && needsWalletDeposit && fromInfo && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              Escrow short by {formatAmount(shortfall, fromInfo.decimals)}{" "}
              {fromInfo.symbol}. Enable auto-funding or deposit to DEX escrow
              first.
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-xs text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="break-words">{error}</span>
            </div>
          )}

          {result && (
            <div className="flex items-start gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/10 p-3 text-xs text-emerald-300">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                Swapped for{" "}
                <span className="font-mono font-semibold">
                  {formatAmount(result.amountOut, result.decimalsOut)}{" "}
                  {result.symbolOut}
                </span>{" "}
                (
                {result.withdrawnToWallet
                  ? "sent to wallet"
                  : "held in DEX escrow"}
                ).
                {result.withdrawError && (
                  <p className="mt-1 text-amber-300">
                    Withdraw note: {result.withdrawError}
                  </p>
                )}
              </div>
            </div>
          )}

          <Button
            type="button"
            onClick={() => void handleCoreSwap()}
            disabled={!canExecuteCore}
            className="w-full gap-2 border border-gold-strong bg-gradient-primary font-semibold text-primary-foreground shadow-gold"
            data-ocid="wallet.swap.submit_button"
          >
            {running ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {step === "approve"
                  ? "Approving ledger allowance..."
                  : step === "deposit"
                    ? "Depositing into DEX escrow..."
                    : step === "withdraw"
                      ? "Withdrawing output to wallet..."
                      : "Executing dex-core swap..."}
              </>
            ) : (
              <>
                <ArrowLeftRight className="h-4 w-4" />
                {needsWalletDeposit && fundFromWallet
                  ? `Deposit & Swap ${fromKey} → ${toKey}`
                  : `Instant Escrow Swap ${fromKey} → ${toKey}`}
              </>
            )}
          </Button>
        </>
      ) : (
        /* Phase-4 Satellite Pool Swap */
        <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-lg border border-gold/40 bg-primary/5 p-2.5 text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
            <span>
              Phase-4 Satellite swaps trade isolated token pairs directly via
              ICRC-2 allowance (never touches Global IS or Reserve).
            </span>
          </div>

          <div className="space-y-2">
            <Label className="text-xs">Satellite Pool</Label>
            <Select value={satPoolId} onValueChange={setSatPoolId}>
              <SelectTrigger className="border-gold bg-card">
                <SelectValue placeholder="Choose pool" />
              </SelectTrigger>
              <SelectContent>
                {satellitePools.map((p) => {
                  const sA =
                    rawTokens.find(
                      (t) => t.canisterId.toText() === p.token_a.toText(),
                    )?.symbol ?? p.token_a.toText().slice(0, 8);
                  const sB =
                    rawTokens.find(
                      (t) => t.canisterId.toText() === p.token_b.toText(),
                    )?.symbol ?? p.token_b.toText().slice(0, 8);
                  return (
                    <SelectItem key={p.id.toString()} value={p.id.toString()}>
                      Pool #{p.id.toString()}: {sA} / {sB}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>

          {activeSatPool && (
            <>
              <div className="flex items-center justify-between text-xs">
                <span>
                  {satDirection === "aToB"
                    ? `${satMetaIn?.symbol ?? "Token A"} → ${satMetaOut?.symbol ?? "Token B"}`
                    : `${satMetaIn?.symbol ?? "Token B"} → ${satMetaOut?.symbol ?? "Token A"}`}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setSatDirection((d) => (d === "aToB" ? "bToA" : "aToB"))
                  }
                >
                  <ArrowUpDown className="mr-1 h-3.5 w-3.5" />
                  Flip
                </Button>
              </div>
              <Input
                type="text"
                inputMode="decimal"
                placeholder={`Amount in (${satMetaIn?.symbol ?? "Token"})`}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={running}
                className="font-mono"
              />
              {satQuote && (
                <div className="rounded-lg border border-gold/40 bg-primary/5 p-3 text-xs">
                  Estimated net payout:{" "}
                  <span className="font-mono font-semibold">
                    {formatAmount(satQuote.netOut, satDecimalsOut)}{" "}
                    {satMetaOut?.symbol ?? "Token"}
                  </span>{" "}
                  (impact {(Number(satQuote.impactBps) / 100).toFixed(2)}%)
                </div>
              )}
              {error && (
                <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-xs text-destructive">
                  {error}
                </div>
              )}
              <Button
                type="button"
                disabled={
                  !isAuthenticated || !satQuote || !slippageValid || running
                }
                onClick={() => void handleSatelliteSwap()}
                className="w-full gap-2 border border-gold-strong bg-gradient-primary font-semibold text-primary-foreground"
              >
                {running ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Executing Satellite Swap...
                  </>
                ) : (
                  "Approve & Swap Satellite Pool"
                )}
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
