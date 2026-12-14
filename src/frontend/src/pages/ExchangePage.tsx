import { Principal } from "@icp-sdk/core/principal";
import {
  AlertCircle,
  ArrowDownUp,
  ArrowRight,
  CheckCircle2,
  Coins,
  Layers,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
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
import { Progress } from "../components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { TokenLogo } from "../components/wallet/TokenLogo";
import type { MintReceipt } from "../declarations/v24";
import { useInternetIdentity } from "../hooks/useInternetIdentity";
import {
  useMintPathAMutation,
  useMintPathBMutation,
  useRefreshOraclesMutation,
  useReserveConfig,
  useV24,
  useV24MintQuote,
  useV24Tokens,
  useV24Valuation,
} from "../hooks/useV24";
import { useWalletBalance } from "../hooks/useWallet";
import {
  formatUnits,
  parseUnits,
  spendableWithFees,
  unitsInputValue,
} from "../lib/token";
import {
  type CoreAssetKey,
  MIN_MINT_TTI_E8S,
  NON_TTI_CORE_KEYS,
  POOL_OPEN_SIDE_USD_E8S,
  TTI_CAP_E8S,
  V24_ASSETS,
  assetKindKey,
  isForbiddenPair,
  pairKeyString,
  resolveLedgerId,
} from "../lib/v24";

type NonTtiAsset = Exclude<CoreAssetKey, "TTI">;
type MintPath = "pathA" | "pathB";

const CARD_CLASS =
  "rounded-xl border border-gold bg-gradient-surface shadow-elevated transition-smooth";
const GOLD_BUTTON =
  "min-h-12 gap-2 rounded-lg border border-gold-strong bg-gradient-primary text-base font-semibold tracking-wide text-primary-foreground shadow-gold transition-smooth hover:shadow-gold-lg hover:brightness-110 active:scale-[0.99] disabled:shadow-none";

const Q_PRESETS = ["0.001", "0.01", "0.05", "0.1", "1"] as const;

function formatUsdE8(usdE8: bigint): string {
  return `$${formatUnits(usdE8, 8, 2)}`;
}

/** USD with at most two decimals, for compact helper lines. */
function formatUsd2(usdE8: bigint): string {
  return formatUsdE8((usdE8 / 1_000_000n) * 1_000_000n);
}

/**
 * USD e8 per TTI, including the 1.5% conversion buffer:
 * 10,000 reserve + 10,000 pool + 202.02 margin + 150 buffer.
 */
const USD_PER_TTI_E8S = 2_035_202_000_000n;
/** $1 per TTI of headroom so the wallet check cannot fail on protocol rounding. */
const USD_PER_TTI_TOTAL_SAFE_E8S = USD_PER_TTI_E8S + 100_000_000n;
/** Path B: Reserve + margin + buffer only; the non-TTI pair is paid separately. */
const USD_PER_TTI_RESERVE_SAFE_E8S = 1_035_302_000_000n;

/** TTI e8 bought by `payBase` at `rateUsdE8` per whole pay token. */
function qE8FromPay(
  payBase: bigint,
  rateUsdE8: bigint,
  decimals: number,
  usdPerTtiE8: bigint,
): bigint | null {
  if (rateUsdE8 <= 0n) return null;
  const usdE8 = (payBase * rateUsdE8) / 10n ** BigInt(decimals);
  return (usdE8 * 100_000_000n) / usdPerTtiE8;
}

/** Pay-token base units for `qE8s` at `rateUsdE8` per whole pay token. */
function payBaseFromQ(
  qE8s: bigint,
  rateUsdE8: bigint,
  decimals: number,
  usdPerTtiE8: bigint,
): bigint | null {
  if (rateUsdE8 <= 0n) return null;
  const usdE8 = (qE8s * usdPerTtiE8) / 100_000_000n;
  return (usdE8 * 10n ** BigInt(decimals)) / rateUsdE8;
}

export function ExchangePage() {
  const { login, loginStatus } = useInternetIdentity();
  const { config, principal, isAuthenticated, reserveCore } = useV24();
  const { data: v24Tokens = [] } = useV24Tokens();
  const { data: reserveData, isLoading: reserveLoading } = useReserveConfig();
  const { data: valuation } = useV24Valuation();

  const mintPathA = useMintPathAMutation();
  const mintPathB = useMintPathBMutation();
  const refreshOracles = useRefreshOraclesMutation();

  const [path, setPath] = useState<MintPath>("pathA");
  const [qText, setQText] = useState("0.01");
  const [amountSource, setAmountSource] = useState<"tti" | "pay">("tti");
  const [payText, setPayText] = useState("");
  const [reserveAsset, setReserveAsset] = useState<NonTtiAsset>("ICP");
  const [counterAsset, setCounterAsset] = useState<NonTtiAsset>("ICP");
  const [pairAssetA, setPairAssetA] = useState<NonTtiAsset>("ckBTC");
  const [pairAssetB, setPairAssetB] = useState<NonTtiAsset>("ICP");

  const [step, setStep] = useState<"approving" | "minting" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<MintReceipt | null>(null);

  const account = useMemo(
    () => (principal ? { owner: principal, subaccount: undefined } : undefined),
    [principal],
  );

  const feesAndLedgers = useMemo(() => {
    const fees: Partial<Record<CoreAssetKey, bigint>> = {};
    const ledgers: Partial<Record<CoreAssetKey, Principal>> = {};
    for (const key of NON_TTI_CORE_KEYS) {
      const tok = v24Tokens.find((t) => t.assetKey === key);
      const cid =
        tok?.canisterId.toText() ??
        (config ? resolveLedgerId(config, key) : undefined);
      fees[key] = tok?.fee ?? V24_ASSETS[key].defaultFee;
      if (cid) {
        try {
          ledgers[key] = Principal.fromText(cid);
        } catch {
          // ignore invalid principal
        }
      }
    }
    return { fees, ledgers };
  }, [v24Tokens, config]);

  // Read live wallet balances for all potentially involved assets
  const icpBal = useWalletBalance(feesAndLedgers.ledgers.ICP, account);
  const btcBal = useWalletBalance(feesAndLedgers.ledgers.ckBTC, account);
  const usdcBal = useWalletBalance(feesAndLedgers.ledgers.ckUSDC, account);
  const usdtBal = useWalletBalance(feesAndLedgers.ledgers.ckUSDT, account);
  const ethBal = useWalletBalance(feesAndLedgers.ledgers.ckETH, account);

  const balanceByAsset = useMemo<Record<NonTtiAsset, bigint | undefined>>(
    () => ({
      ICP: icpBal.data,
      ckBTC: btcBal.data,
      ckUSDC: usdcBal.data,
      ckUSDT: usdtBal.data,
      ckETH: ethBal.data,
    }),
    [icpBal.data, btcBal.data, usdcBal.data, usdtBal.data, ethBal.data],
  );

  // The two amounts are linked like a wallet quote. The field last edited is
  // the source; the other is derived through the same protocol cost formula.
  const payIsTotal = path === "pathA" && reserveAsset === counterAsset;
  const usdPerTtiE8 = payIsTotal
    ? USD_PER_TTI_TOTAL_SAFE_E8S
    : USD_PER_TTI_RESERVE_SAFE_E8S;
  const payMeta = V24_ASSETS[reserveAsset];
  const payRate = valuation?.ratesByAsset[reserveAsset] ?? null;
  const payBase = parseUnits(payText, payMeta.decimals);
  const qFromPay =
    payBase !== null && payRate !== null && payRate > 0n
      ? qE8FromPay(payBase, payRate, payMeta.decimals, usdPerTtiE8)
      : null;

  const qTtiE8s = amountSource === "tti" ? parseUnits(qText, 8) : qFromPay;

  const derivedPayBase =
    amountSource === "tti" &&
    qTtiE8s !== null &&
    qTtiE8s > 0n &&
    payRate !== null &&
    payRate > 0n
      ? payBaseFromQ(qTtiE8s, payRate, payMeta.decimals, usdPerTtiE8)
      : null;
  const derivedPayText =
    derivedPayBase !== null
      ? unitsInputValue(derivedPayBase, payMeta.decimals)
      : "";

  const ttiInputValue =
    amountSource === "tti"
      ? qText
      : qFromPay !== null
        ? unitsInputValue(qFromPay, 8)
        : "";
  const payInputValue = amountSource === "pay" ? payText : derivedPayText;

  const displayedPayBase = parseUnits(payInputValue, payMeta.decimals);
  const displayedPayUsdE8 =
    displayedPayBase !== null && payRate !== null && payRate > 0n
      ? (displayedPayBase * payRate) / 10n ** BigInt(payMeta.decimals)
      : null;
  const payRateMissing =
    amountSource === "pay" &&
    payInputValue.trim() !== "" &&
    (payRate === null || payRate <= 0n);

  const belowMin =
    qTtiE8s !== null && qTtiE8s > 0n && qTtiE8s < MIN_MINT_TTI_E8S;

  const resetToTti = () => {
    if (amountSource === "pay" && qFromPay !== null) {
      setQText(unitsInputValue(qFromPay, 8));
    }
    setAmountSource("tti");
    setPayText("");
  };

  const pairAForQuote: CoreAssetKey = path === "pathA" ? "TTI" : pairAssetA;
  const pairBForQuote: CoreAssetKey =
    path === "pathA" ? counterAsset : pairAssetB;
  const invalidPair =
    path === "pathB" && isForbiddenPair(pairAssetA, pairAssetB);

  const quoteQuery = useV24MintQuote({
    qTtiE8s: qTtiE8s && qTtiE8s >= MIN_MINT_TTI_E8S ? qTtiE8s : null,
    reserveAsset,
    pairAssetA: pairAForQuote,
    pairAssetB: pairBForQuote,
    enabled: !invalidPair,
  });

  const quote = quoteQuery.data;

  // Dormant pair preflight: opening a dormant Core pool requires >= $100 per side on first open
  // (>= 0.01 TTI), or >= $200 per side (>= 0.02 TTI) once other live pools exist because Case-2
  // 50/50 zap allocates 50% to open the new pool and routes 50% into live pools.
  const hasOtherHealthyPools = (valuation?.dexSnapshot?.pools ?? []).some(
    (p) => "Healthy" in p.quarantine,
  );
  const requiredOpenSideUsdE8s = hasOtherHealthyPools
    ? POOL_OPEN_SIDE_USD_E8S * 2n
    : POOL_OPEN_SIDE_USD_E8S;
  const dormantBelowOpenThreshold =
    quote !== undefined &&
    !quote.pool_is_live &&
    quote.reserve_usd_e8s < requiredOpenSideUsdE8s;

  // Per-ledger required funding breakdown
  const fundingBreakdown = useMemo(() => {
    if (!quote) return [];
    const totals = new Map<
      NonTtiAsset,
      {
        asset: NonTtiAsset;
        reserveLeg: bigint;
        marginLeg: bigint;
        slippageBuffer: bigint;
        liquidityLeg: bigint;
        feeEstimate: bigint;
      }
    >();
    const ensure = (asset: NonTtiAsset) => {
      let row = totals.get(asset);
      if (!row) {
        row = {
          asset,
          reserveLeg: 0n,
          marginLeg: 0n,
          slippageBuffer: 0n,
          liquidityLeg: 0n,
          feeEstimate: 0n,
        };
        totals.set(asset, row);
      }
      return row;
    };

    const resRow = ensure(reserveAsset);
    const resFee =
      feesAndLedgers.fees[reserveAsset] ?? V24_ASSETS[reserveAsset].defaultFee;
    resRow.reserveLeg += quote.reserve_amount;
    resRow.marginLeg += quote.creator_margin_amount;
    resRow.slippageBuffer += quote.max_conversion_slippage_amount;
    resRow.feeEstimate += resFee * 4n;

    if (path === "pathA") {
      const pairA = assetKindKey(quote.liquidity_pair.asset_a);
      const counterAmt =
        pairA === counterAsset
          ? quote.liquidity_amount_a
          : quote.liquidity_amount_b;
      const liqRow = ensure(counterAsset);
      const liqFee =
        feesAndLedgers.fees[counterAsset] ??
        V24_ASSETS[counterAsset].defaultFee;
      liqRow.liquidityLeg += counterAmt;
      liqRow.feeEstimate += liqFee * 3n;
    } else {
      const aKey = assetKindKey(quote.liquidity_pair.asset_a) as NonTtiAsset;
      const bKey = assetKindKey(quote.liquidity_pair.asset_b) as NonTtiAsset;
      const rowA = ensure(aKey);
      rowA.liquidityLeg += quote.liquidity_amount_a;
      rowA.feeEstimate +=
        (feesAndLedgers.fees[aKey] ?? V24_ASSETS[aKey].defaultFee) * 3n;
      const rowB = ensure(bKey);
      rowB.liquidityLeg += quote.liquidity_amount_b;
      rowB.feeEstimate +=
        (feesAndLedgers.fees[bKey] ?? V24_ASSETS[bKey].defaultFee) * 3n;
    }

    return Array.from(totals.values()).map((r) => {
      const totalRequired =
        r.reserveLeg +
        r.marginLeg +
        r.slippageBuffer +
        r.liquidityLeg +
        r.feeEstimate;
      const walletBal = balanceByAsset[r.asset];
      const sufficient =
        walletBal !== undefined ? walletBal >= totalRequired : true;
      return { ...r, totalRequired, walletBal, sufficient };
    });
  }, [
    quote,
    reserveAsset,
    counterAsset,
    path,
    feesAndLedgers.fees,
    balanceByAsset,
  ]);

  const anyInsufficient = fundingBreakdown.some(
    (row) => row.walletBal !== undefined && !row.sufficient,
  );

  const reserveConfig = reserveData?.reserveConfig;
  const totalMinted = reserveConfig?.total_minted_e8s ?? 0n;
  const remainingMintable =
    reserveData?.remainingMintableE8s ?? TTI_CAP_E8S - totalMinted;
  const mintClosed = reserveConfig?.primary_mint_closed ?? false;
  const protocolPaused = reserveConfig?.paused ?? false;
  const capPct =
    TTI_CAP_E8S > 0n ? Number((totalMinted * 10_000n) / TTI_CAP_E8S) / 100 : 0;

  const busy = step !== null || mintPathA.isPending || mintPathB.isPending;

  const canSubmit =
    isAuthenticated &&
    !!reserveCore &&
    !mintClosed &&
    !protocolPaused &&
    !invalidPair &&
    !dormantBelowOpenThreshold &&
    !anyInsufficient &&
    quote !== undefined &&
    qTtiE8s !== null &&
    qTtiE8s >= MIN_MINT_TTI_E8S &&
    !busy;

  const minDormantPayBase =
    payIsTotal && payRate !== null && payRate > 0n
      ? payBaseFromQ(1_000_000n, payRate, payMeta.decimals, usdPerTtiE8)
      : null;
  const minMintPayBase =
    payIsTotal && payRate !== null && payRate > 0n
      ? payBaseFromQ(MIN_MINT_TTI_E8S, payRate, payMeta.decimals, usdPerTtiE8)
      : null;
  const minDormantText =
    minDormantPayBase !== null
      ? `${formatUnits(minDormantPayBase, payMeta.decimals, 2)} ${payMeta.symbol}`
      : null;
  const minMintText =
    minMintPayBase !== null
      ? `${formatUnits(minMintPayBase, payMeta.decimals, 2)} ${payMeta.symbol}`
      : null;

  const submitHint = mintClosed
    ? "The primary mint is closed."
    : protocolPaused
      ? "Primary minting is paused."
      : !reserveCore
        ? "The mint canister is unavailable."
        : invalidPair
          ? "Choose two different, allowed assets for the liquidity pair."
          : payRateMissing
            ? "The USD rate is unavailable — enter the TTI amount instead."
            : dormantBelowOpenThreshold
              ? `The first pool needs at least ${
                  minDormantText ?? "the opening minimum"
                } total.`
              : qTtiE8s === null || qTtiE8s < MIN_MINT_TTI_E8S
                ? minMintText
                  ? `The minimum mint is ${minMintText} total (0.0001 TTI).`
                  : "Enter at least 0.0001 TTI."
                : quote === undefined
                  ? "Waiting for the live quote..."
                  : anyInsufficient
                    ? "Your wallet does not cover the required amount."
                    : null;

  const handleMint = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit || !quote || qTtiE8s === null) return;
    setError(null);
    setReceipt(null);
    try {
      const res =
        path === "pathA"
          ? await mintPathA.mutateAsync({
              qTtiE8s,
              reserveAsset,
              counterAsset,
              quote,
              feesByAsset: feesAndLedgers.fees,
              onStep: setStep,
            })
          : await mintPathB.mutateAsync({
              qTtiE8s,
              reserveAsset,
              pairAssetA,
              pairAssetB,
              quote,
              feesByAsset: feesAndLedgers.fees,
              onStep: setStep,
            });
      setReceipt(res);
      toast.success(
        `Minted ${formatUnits(res.q_tti_e8s, 8)} TTI + ${formatUnits(res.minted_is, 8)} IS (${res.path}).`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      toast.error(msg);
    } finally {
      setStep(null);
    }
  };

  return (
    <div
      className="mx-auto flex w-full max-w-5xl flex-col gap-8"
      data-ocid="buy.page"
    >
      {/* Header & Protocol Mint Cap */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Badge
              variant="outline"
              className="mb-2 border-gold bg-primary/10 text-primary"
            >
              TTI Reserve Core Primary Mint
            </Badge>
            <h1 className="text-imperial text-gradient-gold text-3xl md:text-4xl">
              Primary TTI Mint
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              10,000 TTI hard cap. Each TTI uses a $10,000 Reserve deposit and
              $10,000 of paired liquidity.
            </p>
          </div>
          {valuation?.intrinsicB && (
            <div className="rounded-lg border border-gold/50 bg-card/80 px-4 py-2.5 text-right">
              <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Reserve Intrinsic B
              </div>
              <div className="font-mono text-lg font-semibold text-primary tabular-nums">
                {formatUsd2(valuation.intrinsicB.b_usd_e8s)}
              </div>
            </div>
          )}
        </div>

        <Card className={CARD_CLASS}>
          <CardContent className="grid gap-4 p-4 sm:grid-cols-3 sm:items-center">
            <div className="sm:col-span-2 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">
                  Primary Mint Cap Progress
                </span>
                <span className="font-mono tabular-nums">
                  {reserveLoading
                    ? "Loading..."
                    : `${formatUnits(totalMinted, 8)} / 10,000 TTI (${capPct.toFixed(2)}%)`}
                </span>
              </div>
              <Progress value={capPct} className="h-2" />
            </div>
            <div className="flex items-center justify-between sm:flex-col sm:items-end">
              <span className="text-xs text-muted-foreground">
                Remaining Mintable
              </span>
              <span className="font-mono text-sm font-semibold text-primary tabular-nums">
                {formatUnits(remainingMintable, 8)} TTI
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {protocolPaused && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Reserve Core Paused</AlertTitle>
          <AlertDescription>
            Primary minting is temporarily paused by governance.
          </AlertDescription>
        </Alert>
      )}
      {mintClosed && (
        <Alert>
          <ShieldCheck className="h-4 w-4" />
          <AlertTitle>Primary Mint Permanently Closed</AlertTitle>
          <AlertDescription>
            The 10,000 TTI hard cap has been reached. Acquire TTI via DEX swaps
            or Phase-2 auctions.
          </AlertDescription>
        </Alert>
      )}

      {/* Main Mint Form + Live Quote Breakdown */}
      <form
        onSubmit={(e) => void handleMint(e)}
        className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]"
      >
        <Card className={CARD_CLASS}>
          <CardHeader className="pb-4">
            <CardTitle className="font-display text-xl">
              Configure Mint Order
            </CardTitle>
            <CardDescription>
              Choose how the minted TTI is placed.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-6">
            {/* Path Selector */}
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-gold/60 bg-background/60 p-1">
              <button
                type="button"
                onClick={() => {
                  setPath("pathA");
                  resetToTti();
                  setError(null);
                  setReceipt(null);
                }}
                className={`flex flex-col items-start rounded-md px-3 py-2 text-left transition-smooth ${
                  path === "pathA"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                data-ocid="buy.path_a_button"
              >
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  <Layers className="h-4 w-4" />
                  Path A · Pooled
                </span>
                <span
                  className={`text-[11px] ${
                    path === "pathA"
                      ? "text-primary-foreground/85"
                      : "text-muted-foreground"
                  }`}
                >
                  Pairs TTI into pool → receives IS
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPath("pathB");
                  resetToTti();
                  setError(null);
                  setReceipt(null);
                }}
                className={`flex flex-col items-start rounded-md px-3 py-2 text-left transition-smooth ${
                  path === "pathB"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                data-ocid="buy.path_b_button"
              >
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  <Coins className="h-4 w-4" />
                  Path B · Unpooled
                </span>
                <span
                  className={`text-[11px] ${
                    path === "pathB"
                      ? "text-primary-foreground/85"
                      : "text-muted-foreground"
                  }`}
                >
                  Sends TTI to wallet + non-TTI pool → IS
                </span>
              </button>
            </div>

            {/* Linked amounts: total pay and TTI received */}
            <div className="space-y-2">
              <div className="rounded-xl border-2 border-gold-strong bg-card p-4 shadow-gold transition-smooth focus-within:border-primary focus-within:shadow-gold-lg">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label
                    htmlFor="mint-pay"
                    className="text-sm font-semibold text-foreground"
                  >
                    {path === "pathA" ? "You pay" : "Reserve payment"}
                  </Label>
                  <span className="font-mono text-xs text-muted-foreground">
                    Balance:{" "}
                    {balanceByAsset[reserveAsset] !== undefined
                      ? `${formatUnits(
                          balanceByAsset[reserveAsset] ?? 0n,
                          payMeta.decimals,
                          2,
                        )} ${payMeta.symbol}`
                      : "—"}
                  </span>
                </div>
                <div className="relative mt-2">
                  <Input
                    id="mint-pay"
                    type="text"
                    inputMode="decimal"
                    value={payInputValue}
                    onFocus={(e) => {
                      if (amountSource !== "pay") {
                        e.currentTarget.select();
                      }
                    }}
                    onChange={(e) => {
                      setAmountSource("pay");
                      setPayText(e.target.value);
                      setError(null);
                    }}
                    disabled={busy}
                    placeholder="0.00"
                    className="h-16 border-0 bg-transparent px-0 pr-24 font-mono text-3xl font-semibold tracking-tight text-foreground tabular-nums shadow-none focus-visible:ring-0"
                    data-ocid="buy.pay_input"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-0 -translate-y-1/2 font-mono text-lg font-semibold text-primary">
                    {payMeta.symbol}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2 text-[11px] text-muted-foreground">
                  <span>
                    {displayedPayUsdE8 !== null
                      ? `${formatUsd2(displayedPayUsdE8)} ${
                          path === "pathA" ? "total" : "reserve payment"
                        }`
                      : payRateMissing
                        ? "USD rate unavailable — enter TTI instead"
                        : path === "pathA"
                          ? "Total payment"
                          : "Reserve payment"}
                  </span>
                  <span className="text-right">
                    {path === "pathA"
                      ? "Reserve + pool + 1% fee"
                      : "Reserve + 1% fee; pair below"}
                  </span>
                </div>
                <AmountSlider
                  valueText={payInputValue}
                  onChangeText={(text) => {
                    setAmountSource("pay");
                    setPayText(text);
                    setError(null);
                  }}
                  decimals={payMeta.decimals}
                  max={
                    balanceByAsset[reserveAsset] !== undefined
                      ? spendableWithFees(
                          balanceByAsset[reserveAsset] ?? 0n,
                          feesAndLedgers.fees[reserveAsset] ??
                            payMeta.defaultFee,
                          2,
                        )
                      : undefined
                  }
                  disabled={busy}
                  label="Amount you pay"
                  formatValue={(value) =>
                    `${formatUnits(value, payMeta.decimals, 0)} ${payMeta.symbol}`
                  }
                  ocid="buy.pay_slider"
                />
              </div>

              <div className="flex justify-center">
                <div
                  className="rounded-full border border-border bg-card p-1.5 text-primary"
                  aria-hidden="true"
                >
                  <ArrowDownUp className="h-3.5 w-3.5" />
                </div>
              </div>

              <div className="rounded-xl border-2 border-gold-strong bg-card p-4 shadow-gold transition-smooth focus-within:border-primary focus-within:shadow-gold-lg">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label
                    htmlFor="mint-q-tti"
                    className="text-sm font-semibold text-foreground"
                  >
                    {path === "pathA"
                      ? "TTI added to pool"
                      : "TTI to your wallet"}
                  </Label>
                  <span className="font-mono text-xs text-muted-foreground">
                    {amountSource === "pay"
                      ? "Derived from the amount you pay"
                      : quote?.pool_is_live
                        ? "Min: 0.0001 TTI"
                        : `Min: ${
                            hasOtherHealthyPools ? "0.02" : "0.01"
                          } TTI (pool opening)`}
                  </span>
                </div>
                <div className="relative mt-2">
                  <Input
                    id="mint-q-tti"
                    type="text"
                    inputMode="decimal"
                    value={ttiInputValue}
                    onFocus={(e) => {
                      if (amountSource !== "tti") {
                        e.currentTarget.select();
                      }
                    }}
                    onChange={(e) => {
                      setAmountSource("tti");
                      setQText(e.target.value);
                      setError(null);
                    }}
                    disabled={busy}
                    placeholder="0.01"
                    className="h-16 border-0 bg-transparent px-0 pr-20 font-mono text-3xl font-semibold tracking-tight text-foreground tabular-nums shadow-none focus-visible:ring-0"
                    data-ocid="buy.amount_input"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-0 -translate-y-1/2 font-mono text-lg font-semibold text-primary">
                    TTI
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2 text-[11px] text-muted-foreground">
                  <span>
                    {qTtiE8s !== null && qTtiE8s > 0n
                      ? path === "pathA"
                        ? "You receive IS — your pool share"
                        : "You receive IS for the non-TTI pair"
                      : "Edit either amount"}
                  </span>
                  <span>10,000 TTI hard cap</span>
                </div>
                <AmountSlider
                  valueText={ttiInputValue}
                  onChangeText={(text) => {
                    setAmountSource("tti");
                    setQText(text);
                    setError(null);
                  }}
                  decimals={8}
                  min={MIN_MINT_TTI_E8S}
                  max={remainingMintable}
                  scale="log"
                  disabled={busy}
                  label="TTI amount"
                  formatValue={(value) => `${formatUnits(value, 8, 0)} TTI`}
                  ocid="buy.amount_slider"
                />
              </div>

              {path === "pathB" && (
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  Reserve leg only. The non-TTI pair is paid below.
                </p>
              )}

              <div className="flex flex-wrap gap-1.5">
                {Q_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setAmountSource("tti");
                      setQText(preset);
                      setError(null);
                    }}
                    className={`rounded-md border px-3 py-1.5 font-mono text-sm transition-smooth ${
                      amountSource === "tti" && qText === preset
                        ? "border-gold-strong bg-primary/15 text-primary"
                        : "border-border text-muted-foreground hover:border-gold hover:text-foreground"
                    }`}
                  >
                    {preset} TTI
                  </button>
                ))}
              </div>

              {belowMin && (
                <p className="text-xs text-destructive">
                  Minimum mint amount is 0.0001 TTI (10,000 e8s).
                </p>
              )}
            </div>

            {/* Reserve Asset */}
            <div className="space-y-2">
              <Label>Reserve asset</Label>
              <Select
                value={reserveAsset}
                onValueChange={(v) => setReserveAsset(v as NonTtiAsset)}
                disabled={busy}
              >
                <SelectTrigger className="h-11 border-gold bg-background/60">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {NON_TTI_CORE_KEYS.map((key) => (
                    <SelectItem key={key} value={key}>
                      <span className="flex items-center gap-2">
                        <TokenLogo
                          symbol={V24_ASSETS[key].symbol}
                          canisterId={
                            feesAndLedgers.ledgers[key]?.toText() ?? key
                          }
                          className="h-5 w-5"
                        />
                        <span>{V24_ASSETS[key].symbol}</span>
                        <span className="text-xs text-muted-foreground">
                          ({V24_ASSETS[key].name})
                        </span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {reserveAsset !== "ckBTC" &&
                reserveConfig?.auto_convert_mint_reserve_to_ckbtc && (
                  <p className="text-[11px] text-muted-foreground">
                    Auto-convert to ckBTC: on (max{" "}
                    {(
                      Number(reserveConfig.max_conversion_slippage_bps) / 100
                    ).toFixed(2)}
                    % slippage; unused refunded).
                  </p>
                )}
            </div>

            {/* Pool Pairing Selection */}
            {path === "pathA" ? (
              <div className="space-y-2">
                <Label>Pool pair</Label>
                <Select
                  value={counterAsset}
                  onValueChange={(v) => {
                    setCounterAsset(v as NonTtiAsset);
                    resetToTti();
                    setError(null);
                  }}
                  disabled={busy}
                >
                  <SelectTrigger className="h-11 border-gold bg-background/60">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {NON_TTI_CORE_KEYS.map((key) => (
                      <SelectItem key={key} value={key}>
                        <span className="flex items-center gap-2">
                          <TokenLogo
                            symbol={V24_ASSETS[key].symbol}
                            canisterId={
                              feesAndLedgers.ledgers[key]?.toText() ?? key
                            }
                            className="h-5 w-5"
                          />
                          <span>TTI / {V24_ASSETS[key].symbol}</span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="space-y-2">
                <Label>Liquidity pair (TTI to your wallet)</Label>
                <div className="grid grid-cols-2 gap-3">
                  <Select
                    value={pairAssetA}
                    onValueChange={(v) => {
                      setPairAssetA(v as NonTtiAsset);
                      resetToTti();
                      setError(null);
                    }}
                    disabled={busy}
                  >
                    <SelectTrigger className="h-11 border-gold bg-background/60">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {NON_TTI_CORE_KEYS.map((key) => (
                        <SelectItem key={key} value={key}>
                          {V24_ASSETS[key].symbol}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Select
                    value={pairAssetB}
                    onValueChange={(v) => setPairAssetB(v as NonTtiAsset)}
                    disabled={busy}
                  >
                    <SelectTrigger className="h-11 border-gold bg-background/60">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {NON_TTI_CORE_KEYS.map((key) => (
                        <SelectItem key={key} value={key}>
                          {V24_ASSETS[key].symbol}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {invalidPair && (
                  <p className="text-xs text-destructive">
                    {pairAssetA === pairAssetB
                      ? "Choose two different assets for the liquidity pair."
                      : "ckUSDC / ckUSDT pool is permanently forbidden (I-06). Choose another pair."}
                  </p>
                )}
              </div>
            )}

            {/* Submit / Auth */}
            {!isAuthenticated ? (
              <Button
                type="button"
                onClick={() => login()}
                disabled={loginStatus === "logging-in"}
                className={`w-full ${GOLD_BUTTON}`}
                data-ocid="buy.signin_button"
              >
                <Wallet className="h-4 w-4" />
                {loginStatus === "logging-in"
                  ? "Signing in..."
                  : "Sign in with Internet Identity to Mint"}
              </Button>
            ) : (
              <>
                <Button
                  type="submit"
                  disabled={!canSubmit}
                  className={`w-full ${GOLD_BUTTON}`}
                  data-ocid="buy.submit_button"
                >
                  {busy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {step === "approving"
                        ? "Approving ICRC-2 Allowances..."
                        : "Minting via reserve-core..."}
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Approve & Mint {formatUnits(qTtiE8s ?? 0n, 8, 0)} TTI (
                      {path === "pathA" ? "Path A" : "Path B"})
                    </>
                  )}
                </Button>
                {!canSubmit && submitHint && (
                  <p
                    className="text-center text-xs text-muted-foreground"
                    data-ocid="buy.submit_hint"
                  >
                    {submitHint}
                  </p>
                )}
              </>
            )}

            {error && (
              <Alert variant="destructive" data-ocid="buy.error_alert">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Mint Failed</AlertTitle>
                <AlertDescription className="break-words text-xs">
                  {error}
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>

        {/* Live Quote & Wallet Sufficiency */}
        <div className="space-y-6">
          <Card className={CARD_CLASS}>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="font-display text-lg">
                  Live Reserve Quote
                </CardTitle>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  onClick={() => void quoteQuery.refetch()}
                  disabled={quoteQuery.isFetching}
                  aria-label="Refresh quote"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${quoteQuery.isFetching ? "animate-spin" : ""}`}
                  />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              {quoteQuery.isLoading ? (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Querying reserve-core.get_mint_quote...
                </div>
              ) : quoteQuery.isError ? (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertTitle>Quote Unavailable</AlertTitle>
                  <AlertDescription className="space-y-2 text-xs break-words">
                    <p>
                      {quoteQuery.error instanceof Error
                        ? quoteQuery.error.message
                        : "Failed to fetch quote."}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-9 gap-2"
                      onClick={() => refreshOracles.mutate()}
                      disabled={refreshOracles.isPending}
                      data-ocid="buy.refresh_oracle_button"
                    >
                      <RefreshCw
                        className={`h-4 w-4 ${refreshOracles.isPending ? "animate-spin" : ""}`}
                      />
                      Refresh oracle
                    </Button>
                    <p className="text-muted-foreground">
                      If the oracle is stale, refresh it. If the canisters are
                      low on cycles, top them up.
                    </p>
                  </AlertDescription>
                </Alert>
              ) : quote ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Target Pool</span>
                    <span className="flex items-center gap-2 font-mono font-semibold">
                      {pairKeyString(quote.liquidity_pair)}
                      <Badge
                        variant="outline"
                        className={
                          quote.pool_is_live
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                            : "border-amber-500/40 bg-amber-500/10 text-amber-300"
                        }
                      >
                        {quote.pool_is_live ? "Live Pool" : "Dormant Pool"}
                      </Badge>
                    </span>
                  </div>

                  {dormantBelowOpenThreshold && (
                    <Alert variant="destructive">
                      <AlertCircle className="h-4 w-4" />
                      <AlertTitle>Pool opening minimum</AlertTitle>
                      <AlertDescription className="text-xs">
                        {hasOtherHealthyPools
                          ? "This pool needs $200 per side (0.02 TTI) because other pools are live. Increase the amount or pick a live pool."
                          : "The first pool needs $100 per side (0.01 TTI). Increase the amount."}
                      </AlertDescription>
                    </Alert>
                  )}

                  <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        Reserve ({formatUsd2(quote.reserve_usd_e8s)})
                      </span>
                      <span className="font-mono">
                        {formatUnits(
                          quote.reserve_amount,
                          V24_ASSETS[reserveAsset].decimals,
                        )}{" "}
                        {reserveAsset}
                      </span>
                    </div>
                    {quote.max_conversion_slippage_amount > 0n && (
                      <div className="flex justify-between text-muted-foreground">
                        <span>Slippage buffer</span>
                        <span className="font-mono">
                          +
                          {formatUnits(
                            quote.max_conversion_slippage_amount,
                            V24_ASSETS[reserveAsset].decimals,
                          )}{" "}
                          {reserveAsset}
                        </span>
                      </div>
                    )}
                    <div className="border-t border-border pt-2 flex justify-between">
                      <span className="text-muted-foreground">
                        Pool A ({assetKindKey(quote.liquidity_pair.asset_a)})
                      </span>
                      <span className="font-mono">
                        {formatUnits(
                          quote.liquidity_amount_a,
                          V24_ASSETS[assetKindKey(quote.liquidity_pair.asset_a)]
                            .decimals,
                        )}{" "}
                        {assetKindKey(quote.liquidity_pair.asset_a)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        Pool B ({assetKindKey(quote.liquidity_pair.asset_b)})
                      </span>
                      <span className="font-mono">
                        {formatUnits(
                          quote.liquidity_amount_b,
                          V24_ASSETS[assetKindKey(quote.liquidity_pair.asset_b)]
                            .decimals,
                        )}{" "}
                        {assetKindKey(quote.liquidity_pair.asset_b)}
                      </span>
                    </div>
                  </div>

                  {/* Per-ledger approval & balance summary */}
                  <div className="space-y-2">
                    <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Wallet check
                    </div>
                    {fundingBreakdown.map((row) => (
                      <div
                        key={row.asset}
                        className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                          row.sufficient
                            ? "border-border bg-background/40"
                            : "border-destructive/50 bg-destructive/10"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <TokenLogo
                            symbol={V24_ASSETS[row.asset].symbol}
                            canisterId={
                              feesAndLedgers.ledgers[row.asset]?.toText() ??
                              row.asset
                            }
                            className="h-4 w-4"
                          />
                          <span className="font-medium">{row.asset}</span>
                        </div>
                        <div className="text-right font-mono tabular-nums">
                          <div>
                            Need{" "}
                            {formatUnits(
                              row.totalRequired,
                              V24_ASSETS[row.asset].decimals,
                            )}
                          </div>
                          <div
                            className={`text-[11px] ${
                              row.sufficient
                                ? "text-muted-foreground"
                                : "text-destructive"
                            }`}
                          >
                            Wallet:{" "}
                            {row.walletBal !== undefined
                              ? formatUnits(
                                  row.walletBal,
                                  V24_ASSETS[row.asset].decimals,
                                )
                              : "—"}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Enter a valid TTI quantity (≥ 0.0001 TTI) to view quote.
                </p>
              )}
            </CardContent>
          </Card>

          {receipt && (
            <Card
              className="rounded-xl border border-emerald-500/50 bg-emerald-500/10 shadow-elevated"
              data-ocid="buy.receipt_card"
            >
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 font-display text-lg text-emerald-300">
                  <CheckCircle2 className="h-5 w-5" />
                  Mint Confirmed ({receipt.path})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Minted TTI</span>
                  <span className="font-mono font-semibold text-emerald-200">
                    {formatUnits(receipt.q_tti_e8s, 8)} TTI{" "}
                    {receipt.path === "PathB" ? "(to wallet)" : "(into pool)"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    Minted Global IS
                  </span>
                  <span className="font-mono font-semibold text-emerald-200">
                    {formatUnits(receipt.minted_is, 8)} IS
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    Reserve Settlement
                  </span>
                  <span className="font-mono">
                    {receipt.converted_to_ckbtc
                      ? `${formatUnits(receipt.ckbtc_credited_e8s, 8)} ckBTC credited`
                      : `${formatUnits(
                          receipt.held_in_asset_amount,
                          V24_ASSETS[assetKindKey(receipt.reserve_asset)]
                            .decimals,
                        )} ${assetKindKey(receipt.reserve_asset)} queued`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    Total Protocol Minted
                  </span>
                  <span className="font-mono">
                    {formatUnits(receipt.total_minted_e8s, 8)} / 10,000 TTI
                  </span>
                </div>
                <div className="pt-2 flex gap-2">
                  <Button
                    asChild
                    size="sm"
                    variant="outline"
                    className="text-xs"
                  >
                    <a href="/wallet">
                      View Wallet <ArrowRight className="ml-1 h-3 w-3" />
                    </a>
                  </Button>
                  <Button
                    asChild
                    size="sm"
                    variant="outline"
                    className="text-xs"
                  >
                    <a href="/pools">
                      View Pools <ArrowRight className="ml-1 h-3 w-3" />
                    </a>
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </form>
    </div>
  );
}
