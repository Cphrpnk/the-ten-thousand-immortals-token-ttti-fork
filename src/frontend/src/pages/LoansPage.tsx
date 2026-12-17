import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  Landmark,
  Loader2,
  Lock,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { Skeleton } from "../components/ui/skeleton";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../components/ui/tabs";
import { TokenLogo } from "../components/wallet/TokenLogo";
import type {
  LoanHealthView,
  LoanRecord,
  LoanStatus,
  SelfFinancedQuoteView,
} from "../declarations/v24";
import { useInternetIdentity } from "../hooks/useInternetIdentity";
import { useV24 } from "../hooks/useV24";
import {
  type NonTtiCoreAsset,
  isLendingPhaseActive,
  phaseLabel,
  useV24CheckLoanHealthMutation,
  useV24ClaimLendingPayoutsMutation,
  useV24ClaimMachineInterestMutation,
  useV24DepositCollateralMutation,
  useV24DepositIsEscrowMutation,
  useV24JoinMachineMutation,
  useV24LiquidateOrSeizeLoanMutation,
  useV24LoansSnapshot,
  useV24OriginateLoanMutation,
  useV24OriginateSelfFinancedLoanMutation,
  useV24RepayLoanMutation,
  useV24RequestMachineExitMutation,
  useV24SelfFinancedQuoteMutation,
  useV24WithdrawCollateralMutation,
  useV24WithdrawIsEscrowMutation,
} from "../hooks/useV24Loans";
import { formatUnits, parseUnits } from "../lib/token";
import {
  type CoreAssetKey,
  NON_TTI_CORE_KEYS,
  V24_ASSETS,
  V24_CORE_ASSET_ORDER,
  assetKindKey,
  resolveLedgerId,
} from "../lib/v24";

const CARD_CLASS =
  "rounded-xl border border-gold bg-gradient-surface shadow-elevated transition-smooth";
const GOLD_BUTTON =
  "min-h-11 gap-2 rounded-lg border border-gold-strong bg-gradient-primary font-semibold tracking-wide text-primary-foreground shadow-gold transition-smooth hover:shadow-gold-lg hover:brightness-110 active:scale-[0.99] disabled:shadow-none";

function formatUsdE8(usdE8: bigint): string {
  return `$${formatUnits(usdE8, 8, 2)}`;
}

function loanStatusLabel(status: LoanStatus): {
  text: string;
  tone: string;
} {
  if ("Active" in status) {
    return {
      text: "Active",
      tone: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
    };
  }
  if ("YellowZoneMarginCall" in status) {
    return {
      text: "Yellow Zone",
      tone: "border-amber-500/40 bg-amber-500/10 text-amber-300",
    };
  }
  if ("Repaid" in status) {
    return {
      text: "Repaid",
      tone: "border-border bg-muted/40 text-muted-foreground",
    };
  }
  return {
    text: `Defaulted #${status.Defaulted.default_id.toString()}`,
    tone: "border-destructive/50 bg-destructive/10 text-destructive",
  };
}

function LoanCardItem({
  loan,
  operational,
}: {
  loan: LoanRecord;
  operational: boolean;
}) {
  const debtKey = assetKindKey(loan.debt_asset) as NonTtiCoreAsset;
  const dec = V24_ASSETS[debtKey].decimals;
  const statusInfo = loanStatusLabel(loan.status);
  const isClosed = "Repaid" in loan.status || "Defaulted" in loan.status;
  const totalOwed = loan.principal_amount + loan.accrued_interest_amount;

  const [repayAsset, setRepayAsset] = useState<NonTtiCoreAsset>(debtKey);
  const [repayText, setRepayText] = useState(
    formatUnits(totalOwed, dec, dec).replace(/\.?0+$/, "") || "0",
  );
  const [healthView, setHealthView] = useState<LoanHealthView | null>(null);

  const checkHealth = useV24CheckLoanHealthMutation();
  const repayLoan = useV24RepayLoanMutation();
  const liquidateLoan = useV24LiquidateOrSeizeLoanMutation();

  const isSelfFinanced = "SelfFinanced" in loan.kind;
  const repayAmtUnits = parseUnits(repayText, V24_ASSETS[repayAsset].decimals);

  const handleHealth = async () => {
    try {
      const h = await checkHealth.mutateAsync(loan.id);
      setHealthView(h);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Health check failed.");
    }
  };

  const handleLiquidate = async () => {
    try {
      const defaultId = await liquidateLoan.mutateAsync(loan.id);
      toast.success(
        `Loan #${loan.id.toString()} liquidated / seized (default #${defaultId.toString()}).`,
      );
      setHealthView(null);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Liquidation / seizure failed.",
      );
    }
  };

  const handleRepay = async (e: FormEvent) => {
    e.preventDefault();
    if (!repayAmtUnits || repayAmtUnits <= 0n) return;
    try {
      await repayLoan.mutateAsync({
        loanId: loan.id,
        repayAsset,
        amount: repayAmtUnits,
      });
      toast.success(`Repayment submitted for loan #${loan.id.toString()}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Repayment failed.");
    }
  };

  return (
    <Card className={CARD_CLASS} data-ocid={`loans.loan.${loan.id}`}>
      <CardContent className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-bold">
                Loan #{loan.id.toString()}
              </span>
              <Badge variant="outline" className={statusInfo.tone}>
                {statusInfo.text}
              </Badge>
              <Badge variant="secondary" className="text-[11px]">
                {isSelfFinanced ? "Self-Financed (A+B)" : "Standard"}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Principal:{" "}
              <span className="font-mono text-foreground">
                {formatUnits(loan.principal_amount, dec, 6)} {debtKey}
              </span>{" "}
              ({formatUsdE8(loan.principal_usd_e8s)}) · APR{" "}
              <span className="font-mono">
                {(Number(loan.apr_bps) / 100).toFixed(2)}%
              </span>
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleHealth()}
            disabled={!operational || checkHealth.isPending}
          >
            {checkHealth.isPending ? "Checking..." : "Check Health"}
          </Button>
        </div>

        <div className="grid gap-2 rounded-lg border border-border bg-muted/20 p-3 text-xs sm:grid-cols-3">
          <div>
            <p className="text-muted-foreground">Accrued Interest</p>
            <p className="font-mono font-semibold">
              {formatUnits(loan.accrued_interest_amount, dec, 6)} {debtKey}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Pledged IS</p>
            <p className="font-mono font-semibold">
              {formatUnits(loan.borrower_pledged_is, 8, 6)} IS
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Maturity</p>
            <p className="font-mono">
              {new Date(
                Number(loan.maturity_ns / 1_000_000n),
              ).toLocaleDateString()}
            </p>
          </div>
        </div>

        {healthView && (
          <div className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs font-mono">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>LTV: {(Number(healthView.ltv_bps) / 100).toFixed(2)}%</span>
              <span>
                Collateral: {formatUsdE8(healthView.collateral_usd_e8s)}
              </span>
              <span>Debt: {formatUsdE8(healthView.total_debt_usd_e8s)}</span>
              {healthView.liquidatable && (
                <span className="text-destructive">Liquidatable</span>
              )}
            </div>
            {healthView.liquidatable && (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={!operational || liquidateLoan.isPending}
                onClick={() => void handleLiquidate()}
                data-ocid={`loans.loan.${loan.id.toString()}.liquidate_button`}
              >
                {liquidateLoan.isPending ? "Seizing..." : "Liquidate / Seize"}
              </Button>
            )}
          </div>
        )}

        {!isClosed && (
          <form
            onSubmit={handleRepay}
            className="flex flex-wrap items-end gap-2 border-t border-border pt-3"
          >
            <div className="min-w-[120px] space-y-1">
              <Label className="text-xs">Repay Asset</Label>
              <Select
                value={repayAsset}
                onValueChange={(v) => setRepayAsset(v as NonTtiCoreAsset)}
                disabled={!isSelfFinanced || repayLoan.isPending}
              >
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={debtKey}>{debtKey}</SelectItem>
                  {isSelfFinanced && debtKey !== "ckBTC" && (
                    <SelectItem value="ckBTC">ckBTC (Tranche A)</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-[160px] flex-1 space-y-1">
              <Label className="text-xs">Amount</Label>
              <Input
                value={repayText}
                onChange={(e) => setRepayText(e.target.value)}
                disabled={repayLoan.isPending}
                className="h-9 font-mono"
              />
              <AmountSlider
                valueText={repayText}
                onChangeText={setRepayText}
                decimals={V24_ASSETS[repayAsset].decimals}
                max={repayAsset === debtKey ? totalOwed : undefined}
                disabled={repayLoan.isPending}
                label="Repayment amount"
                formatValue={(value) =>
                  `${formatUnits(value, V24_ASSETS[repayAsset].decimals, 0)} ${V24_ASSETS[repayAsset].symbol}`
                }
                ocid={`loans.loan.${loan.id.toString()}.repay_slider`}
              />
            </div>
            <Button
              type="submit"
              size="sm"
              disabled={
                !operational ||
                repayLoan.isPending ||
                !repayAmtUnits ||
                repayAmtUnits <= 0n
              }
            >
              {repayLoan.isPending ? "Repaying..." : "Approve & Repay"}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

export function LoansPage() {
  const { login, loginStatus } = useInternetIdentity();
  const { config, isAuthenticated } = useV24();
  const snapshotQuery = useV24LoansSnapshot();
  const snapshot = snapshotQuery.data;

  // Collateral escrow form
  const [colAsset, setColAsset] = useState<CoreAssetKey>("ICP");
  const [colAmtText, setColAmtText] = useState("");
  const [isEscrowAmtText, setIsEscrowAmtText] = useState("");
  const [asGuarantor, setAsGuarantor] = useState(false);

  // Loan origination form
  const [loanMode, setLoanMode] = useState<"standard" | "selfFinanced">(
    "standard",
  );
  const [debtAsset, setDebtAsset] = useState<NonTtiCoreAsset>("ckUSDC");
  const [borrowAmtText, setBorrowAmtText] = useState("100");
  const [colUseAsset, setColUseAsset] = useState<CoreAssetKey>("ICP");
  const [colUseAmtText, setColUseAmtText] = useState("");
  const [pledgedIsText, setPledgedIsText] = useState("0");
  const [guarantorText, setGuarantorText] = useState("");
  const [durationDays, setDurationDays] = useState("30");

  // Self-financed fields
  const [trancheAAmtText, setTrancheAAmtText] = useState("0");
  const [sfQuote, setSfQuote] = useState<SelfFinancedQuoteView | null>(null);

  // Machine form
  const [machineIsText, setMachineIsText] = useState("");
  const [machineExitSharesText, setMachineExitSharesText] = useState("");

  const depositCol = useV24DepositCollateralMutation();
  const withdrawCol = useV24WithdrawCollateralMutation();
  const depositIs = useV24DepositIsEscrowMutation();
  const withdrawIs = useV24WithdrawIsEscrowMutation();
  const originateLoan = useV24OriginateLoanMutation();
  const sfQuoteMut = useV24SelfFinancedQuoteMutation();
  const originateSf = useV24OriginateSelfFinancedLoanMutation();
  const joinMachine = useV24JoinMachineMutation();
  const exitMachine = useV24RequestMachineExitMutation();
  const claimMachineInt = useV24ClaimMachineInterestMutation();
  const claimPayout = useV24ClaimLendingPayoutsMutation();

  const lendingConfig = snapshot?.lendingConfig;
  const reserveConfig = snapshot?.reserveConfig;
  const phaseActive = isLendingPhaseActive(lendingConfig?.phase);
  const isPaused = Boolean(lendingConfig?.paused);
  const reserveLendingEnabled = Boolean(reserveConfig?.lending_enabled);
  const operational =
    isAuthenticated && phaseActive && !isPaused && reserveLendingEnabled;

  const currentPhaseLabel = phaseLabel(lendingConfig?.phase);

  const handleDepositCollateral = async () => {
    const amt = parseUnits(colAmtText, V24_ASSETS[colAsset].decimals);
    if (!amt || amt <= 0n) {
      toast.error("Enter a valid collateral amount.");
      return;
    }
    try {
      await depositCol.mutateAsync({ assetKey: colAsset, amount: amt });
      toast.success(`Deposited ${colAmtText} ${colAsset} collateral.`);
      setColAmtText("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Deposit failed.");
    }
  };

  const handleWithdrawCollateral = async () => {
    const amt = parseUnits(colAmtText, V24_ASSETS[colAsset].decimals);
    if (!amt || amt <= 0n) {
      toast.error("Enter a valid collateral amount.");
      return;
    }
    try {
      await withdrawCol.mutateAsync({ assetKey: colAsset, amount: amt });
      toast.success(`Withdrew ${colAmtText} ${colAsset} collateral.`);
      setColAmtText("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Withdraw failed.");
    }
  };

  const handleDepositIs = async () => {
    const amt = parseUnits(isEscrowAmtText, 8);
    if (!amt || amt <= 0n) {
      toast.error("Enter a valid IS amount.");
      return;
    }
    try {
      await depositIs.mutateAsync({ amount: amt, asGuarantor });
      toast.success(
        `Deposited ${isEscrowAmtText} IS (${asGuarantor ? "Guarantor" : "Borrower"} escrow).`,
      );
      setIsEscrowAmtText("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "IS deposit failed.");
    }
  };

  const handleWithdrawIs = async () => {
    const amt = parseUnits(isEscrowAmtText, 8);
    if (!amt || amt <= 0n) {
      toast.error("Enter a valid IS amount.");
      return;
    }
    try {
      await withdrawIs.mutateAsync({ amount: amt, asGuarantor });
      toast.success(
        asGuarantor
          ? "Guarantor IS exit requested."
          : `Withdrew ${isEscrowAmtText} IS from borrower escrow.`,
      );
      setIsEscrowAmtText("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "IS withdraw failed.");
    }
  };

  const handleOriginateLoan = async (e: FormEvent) => {
    e.preventDefault();
    const debtAmt = parseUnits(borrowAmtText, V24_ASSETS[debtAsset].decimals);
    const pledgedIs = parseUnits(pledgedIsText || "0", 8) ?? 0n;
    const days = Math.max(1, Number.parseInt(durationDays || "30", 10) || 30);

    if (!debtAmt || debtAmt <= 0n) {
      toast.error("Enter a valid borrow amount.");
      return;
    }

    try {
      if (loanMode === "standard") {
        const colAmt =
          parseUnits(colUseAmtText || "0", V24_ASSETS[colUseAsset].decimals) ??
          0n;
        const collateral: Array<[CoreAssetKey, bigint]> =
          colAmt > 0n ? [[colUseAsset, colAmt]] : [];
        const loan = await originateLoan.mutateAsync({
          debtAsset,
          amount: debtAmt,
          collateral,
          pledgedIs,
          guarantorText: guarantorText || undefined,
          durationDays: days,
        });
        toast.success(`Originated standard loan #${loan.id.toString()}`);
      } else {
        const trancheA = parseUnits(trancheAAmtText || "0", 8) ?? 0n;
        const loan = await originateSf.mutateAsync({
          isPledged: pledgedIs,
          wantAAmount: trancheA,
          trancheAAsset: "ckBTC",
          wantBAmount: debtAmt,
          trancheBAsset: debtAsset,
          durationDays: days,
        });
        toast.success(`Originated self-financed loan #${loan.id.toString()}`);
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Loan origination failed.",
      );
    }
  };

  const handlePreviewSfQuote = async () => {
    const pledgedIs = parseUnits(pledgedIsText || "0", 8) ?? 0n;
    const aUsd = parseUnits(trancheAAmtText || "0", 8) ?? 0n;
    const bUsd = parseUnits(borrowAmtText || "0", 8) ?? 0n;
    try {
      const q = await sfQuoteMut.mutateAsync({
        isPledged: pledgedIs,
        wantAUsdE8s: aUsd,
        wantBUsdE8s: bUsd,
      });
      setSfQuote(q);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Self-financed quote failed.",
      );
    }
  };

  const totalClaimsPending = useMemo(
    () =>
      (snapshot?.claimableIs ?? 0n) > 0n ||
      (snapshot?.claimableAssets.length ?? 0) > 0,
    [snapshot],
  );

  return (
    <div
      className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 md:py-10"
      data-ocid="loans.page"
    >
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-imperial text-gradient-gold text-2xl leading-tight md:text-3xl">
              Credit, Collateral &amp; Lending Machine
            </h1>
            <Badge
              variant="outline"
              className={
                phaseActive && !isPaused && reserveLendingEnabled
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-300"
              }
            >
              {currentPhaseLabel}
              {isPaused ? " · Paused" : ""}
            </Badge>
          </div>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Backed by `lending-core` and `reserve-core` risk budgets:
            haircut-adjusted Core collateral + Global IS second-loss escrow,
            fixed scarcity-curve APR, and the Tranche B IS Lending Machine.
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
        <Alert variant="destructive" data-ocid="loans.error_state">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Lending Market Unavailable</AlertTitle>
          <AlertDescription>
            {snapshotQuery.error instanceof Error
              ? snapshotQuery.error.message
              : "Could not reach lending-core canister."}
          </AlertDescription>
        </Alert>
      )}

      {/* Phase-3 Gate Notice (informational, never a load failure) */}
      {(!phaseActive || isPaused || !reserveLendingEnabled) && (
        <Alert
          className="border-amber-500/40 bg-amber-500/10"
          data-ocid="loans.phase_gate"
        >
          <Lock className="h-4 w-4 text-amber-300" />
          <AlertTitle className="text-amber-200">
            Credit Origination Gated ({currentPhaseLabel})
          </AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3 text-xs text-amber-100/90">
            <span>
              By protocol invariant, `lending-core` starts in Phase 1 (Paused)
              until governance enables lending on `reserve-core`, advances the
              phase to `Phase 3 · Credit`, and unpauses `lending-core`.
            </span>
            {config?.isLocal && (
              <Button asChild size="sm" variant="outline">
                <Link to="/admin">Open Local Admin Controls</Link>
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      {/* Protocol Credit Metrics */}
      {snapshotQuery.isLoading && !snapshot ? (
        <div
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          data-ocid="loans.loading_state"
        >
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : (
        <div
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          data-ocid="loans.market.card"
        >
          <Card className={CARD_CLASS}>
            <CardContent className="p-4">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">
                LTV Policy Bands
              </p>
              <p className="mt-1 font-mono text-lg font-bold text-primary">
                {lendingConfig
                  ? `${Number(lendingConfig.origin_max_ltv_bps) / 100}% Max`
                  : "80% Max"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground font-mono">
                Yellow:{" "}
                {lendingConfig
                  ? `${Number(lendingConfig.yellow_zone_ltv_bps) / 100}%`
                  : "85%"}{" "}
                · Seize:{" "}
                {lendingConfig
                  ? `${Number(lendingConfig.seizure_ltv_bps) / 100}%`
                  : "90%"}
              </p>
            </CardContent>
          </Card>

          <Card className={CARD_CLASS}>
            <CardContent className="p-4">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">
                New Loan Headroom
              </p>
              <p className="mt-1 font-mono text-lg font-bold">
                {snapshot?.riskContext
                  ? formatUsdE8(snapshot.riskContext.headroom_usd_e8s)
                  : "—"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Reserve Lending:{" "}
                <span className="font-mono">
                  {reserveLendingEnabled ? "Enabled" : "Disabled"}
                </span>
              </p>
            </CardContent>
          </Card>

          <Card className={CARD_CLASS}>
            <CardContent className="p-4">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">
                Reserve Excess E
              </p>
              <p className="mt-1 font-mono text-lg font-bold">
                {snapshot?.reserveExcess
                  ? `${snapshot.reserveExcess.is_deficit ? "-" : ""}${formatUsdE8(snapshot.reserveExcess.excess_e_usd_e8s)}`
                  : "—"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                D13 Buffer:{" "}
                <span className="font-mono">
                  {snapshot?.reserveExcess
                    ? formatUsdE8(snapshot.reserveExcess.buffer_d13_usd_e8s)
                    : "—"}
                </span>
              </p>
            </CardContent>
          </Card>

          <Card className={CARD_CLASS}>
            <CardContent className="p-4">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">
                Lending Machine Pool
              </p>
              <p className="mt-1 font-mono text-lg font-bold">
                {snapshot?.machineStatus
                  ? `${formatUnits(snapshot.machineStatus.total_is, 8, 4)} IS`
                  : "0 IS"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Tranche B Out:{" "}
                <span className="font-mono">
                  {snapshot?.machineStatus
                    ? formatUsdE8(
                        snapshot.machineStatus.outstanding_tranche_b_usd_e8s,
                      )
                    : "$0.00"}
                </span>
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {!isAuthenticated && (
        <Card className={CARD_CLASS} data-ocid="loans.signin_state">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="space-y-1">
              <p className="font-semibold">
                Connect Wallet for Personal Credit
              </p>
              <p className="text-sm text-muted-foreground">
                Sign in with Internet Identity (or Local Dev Wallet) to inspect
                escrow balances, originate loans, or join the Lending Machine.
              </p>
            </div>
            <Button
              type="button"
              onClick={() => login()}
              disabled={loginStatus === "logging-in"}
              className={GOLD_BUTTON}
              data-ocid="loans.signin_button"
            >
              <Wallet className="h-4 w-4" />
              {loginStatus === "logging-in" ? "Connecting..." : "Sign In"}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Main Lending Workspace */}
      <Tabs defaultValue="borrow" className="w-full">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="borrow">Escrow &amp; Borrow</TabsTrigger>
          <TabsTrigger value="positions">
            My Loans ({snapshot?.loans.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="machine">
            Lending Machine &amp; Claims
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Escrow & Borrow */}
        <TabsContent value="borrow" className="mt-4 grid gap-6 lg:grid-cols-2">
          {/* Escrow Manager */}
          <Card className={CARD_CLASS}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-display text-lg">
                <ShieldCheck className="h-5 w-5 text-primary" />
                Collateral &amp; Second-Loss IS Escrow
              </CardTitle>
              <CardDescription>
                Deposit haircut-weighted Core collateral and Global IS before
                originating a loan.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {/* Current Escrow Summary */}
              {isAuthenticated && snapshot && (
                <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3 text-xs">
                  <div className="flex justify-between font-mono">
                    <span className="text-muted-foreground">
                      Borrower IS Escrow
                    </span>
                    <span className="font-semibold">
                      {formatUnits(snapshot.isEscrowBalance, 8, 6)} IS
                    </span>
                  </div>
                  {snapshot.guarantorStatus && (
                    <div className="flex justify-between font-mono">
                      <span className="text-muted-foreground">
                        Guarantor IS (Avail / Committed)
                      </span>
                      <span>
                        {formatUnits(
                          snapshot.guarantorStatus.available_is,
                          8,
                          4,
                        )}{" "}
                        /{" "}
                        {formatUnits(
                          snapshot.guarantorStatus.committed_is,
                          8,
                          4,
                        )}{" "}
                        IS
                      </span>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {snapshot.collateralBalances
                      .filter((c) => c.amount > 0n)
                      .map((c) => (
                        <Badge
                          key={c.assetKey}
                          variant="outline"
                          className="font-mono text-[11px]"
                        >
                          {formatUnits(
                            c.amount,
                            V24_ASSETS[c.assetKey].decimals,
                            6,
                          )}{" "}
                          {c.assetKey}
                        </Badge>
                      ))}
                  </div>
                </div>
              )}

              {/* Collateral Deposit / Withdraw */}
              <div className="space-y-2.5 border-t border-border pt-3">
                <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Core Asset Collateral
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  <Select
                    value={colAsset}
                    onValueChange={(v) => setColAsset(v as CoreAssetKey)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {V24_CORE_ASSET_ORDER.map((k) => (
                        <SelectItem key={k} value={k}>
                          <span className="flex items-center gap-2">
                            <TokenLogo
                              symbol={V24_ASSETS[k].symbol}
                              canisterId={
                                (config
                                  ? resolveLedgerId(config, k)
                                  : undefined) ?? k
                              }
                              className="h-4 w-4"
                            />
                            <span>{k}</span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    value={colAmtText}
                    onChange={(e) => setColAmtText(e.target.value)}
                    placeholder="Amount"
                    className="font-mono"
                  />
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void handleDepositCollateral()}
                    disabled={!operational || depositCol.isPending}
                    className="flex-1"
                  >
                    {depositCol.isPending
                      ? "Depositing..."
                      : "Approve & Deposit"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleWithdrawCollateral()}
                    disabled={!operational || withdrawCol.isPending}
                    className="flex-1"
                  >
                    {withdrawCol.isPending ? "Withdrawing..." : "Withdraw"}
                  </Button>
                </div>
              </div>

              {/* IS Deposit / Withdraw */}
              <div className="space-y-2.5 border-t border-border pt-3">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    IS Second-Loss Escrow
                  </Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-2 text-xs"
                    onClick={() => setAsGuarantor((v) => !v)}
                  >
                    Role:{" "}
                    <span className="ml-1 font-semibold text-primary">
                      {asGuarantor ? "Guarantor" : "Borrower"}
                    </span>
                  </Button>
                </div>
                <Input
                  value={isEscrowAmtText}
                  onChange={(e) => setIsEscrowAmtText(e.target.value)}
                  placeholder="IS amount"
                  className="font-mono"
                />
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void handleDepositIs()}
                    disabled={!operational || depositIs.isPending}
                    className="flex-1"
                  >
                    {depositIs.isPending
                      ? "Depositing..."
                      : "Approve & Deposit IS"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleWithdrawIs()}
                    disabled={!operational || withdrawIs.isPending}
                    className="flex-1"
                  >
                    {asGuarantor ? "Request Exit" : "Withdraw IS"}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Borrow Origination Card */}
          <Card className={CARD_CLASS}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-display text-lg">
                <Landmark className="h-5 w-5 text-primary" />
                Originate Loan
              </CardTitle>
              <CardDescription>
                Borrow non-TTI Reserve assets up to 80% LTV within
                `NewLoanHeadroom`.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleOriginateLoan} className="space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={loanMode === "standard" ? "default" : "outline"}
                    onClick={() => setLoanMode("standard")}
                  >
                    Standard Loan
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      loanMode === "selfFinanced" ? "default" : "outline"
                    }
                    onClick={() => setLoanMode("selfFinanced")}
                  >
                    Self-Financed (A+B)
                  </Button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">
                      {loanMode === "standard"
                        ? "Debt Asset"
                        : "Tranche B Asset"}
                    </Label>
                    <Select
                      value={debtAsset}
                      onValueChange={(v) => setDebtAsset(v as NonTtiCoreAsset)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {NON_TTI_CORE_KEYS.map((k) => (
                          <SelectItem key={k} value={k}>
                            {k}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Borrow Amount</Label>
                    <Input
                      value={borrowAmtText}
                      onChange={(e) => setBorrowAmtText(e.target.value)}
                      className="font-mono"
                    />
                  </div>
                </div>

                {loanMode === "standard" ? (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Collateral Asset</Label>
                      <Select
                        value={colUseAsset}
                        onValueChange={(v) => setColUseAsset(v as CoreAssetKey)}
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
                    <div className="space-y-1">
                      <Label className="text-xs">Collateral From Escrow</Label>
                      <Input
                        value={colUseAmtText}
                        onChange={(e) => setColUseAmtText(e.target.value)}
                        placeholder="0"
                        className="font-mono"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Label className="text-xs">
                      Tranche A ckBTC Amount (self-financed by Reserve excess)
                    </Label>
                    <div className="flex gap-2">
                      <Input
                        value={trancheAAmtText}
                        onChange={(e) => setTrancheAAmtText(e.target.value)}
                        placeholder="0"
                        className="font-mono"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handlePreviewSfQuote()}
                        disabled={sfQuoteMut.isPending}
                      >
                        {sfQuoteMut.isPending ? "Quoting..." : "Quote Split"}
                      </Button>
                    </div>
                    {sfQuote && (
                      <div className="rounded border border-border bg-muted/20 p-2.5 text-[11px] font-mono">
                        <p>
                          Tranche A: {formatUsdE8(sfQuote.a_usd_e8s)} · Tranche
                          B: {formatUsdE8(sfQuote.b_usd_e8s)}
                        </p>
                        <p>
                          Cap A: {formatUsdE8(sfQuote.cap_a_usd_e8s)} · Machine
                          Cap:{" "}
                          {formatUsdE8(
                            sfQuote.external_machine_capacity_usd_e8s,
                          )}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Pledged IS (from escrow)</Label>
                    <Input
                      value={pledgedIsText}
                      onChange={(e) => setPledgedIsText(e.target.value)}
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Duration (Days)</Label>
                    <Input
                      value={durationDays}
                      onChange={(e) => setDurationDays(e.target.value)}
                      className="font-mono"
                    />
                  </div>
                </div>

                {loanMode === "standard" && (
                  <div className="space-y-1">
                    <Label className="text-xs">
                      Optional Guarantor Principal
                    </Label>
                    <Input
                      value={guarantorText}
                      onChange={(e) => setGuarantorText(e.target.value)}
                      placeholder="Leave empty if self-backed"
                      className="font-mono text-xs"
                    />
                  </div>
                )}

                <Button
                  type="submit"
                  disabled={
                    !operational ||
                    originateLoan.isPending ||
                    originateSf.isPending
                  }
                  className={`w-full ${GOLD_BUTTON}`}
                  data-ocid="loans.borrow.submit_button"
                >
                  {originateLoan.isPending || originateSf.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Originating...
                    </>
                  ) : (
                    <>
                      <Coins className="h-4 w-4" />
                      {loanMode === "standard"
                        ? "Originate Standard Loan"
                        : "Originate Self-Financed Loan"}
                    </>
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: My Loans */}
        <TabsContent value="positions" className="mt-4 space-y-4">
          {snapshot?.loans && snapshot.loans.length > 0 ? (
            <div className="space-y-4">
              {snapshot.loans.map((loan) => (
                <LoanCardItem
                  key={loan.id.toString()}
                  loan={loan}
                  operational={operational}
                />
              ))}
            </div>
          ) : (
            <Card className={CARD_CLASS}>
              <CardContent className="p-6 text-sm text-muted-foreground">
                {isAuthenticated
                  ? "No loans originated for this principal yet."
                  : "Sign in to view your loans."}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Tab 3: Lending Machine & Claims */}
        <TabsContent value="machine" className="mt-4 grid gap-6 lg:grid-cols-2">
          <Card className={CARD_CLASS}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-display text-lg">
                <Sparkles className="h-5 w-5 text-primary" />
                Tranche B IS Lending Machine
              </CardTitle>
              <CardDescription>
                Stake Global IS to fund Tranche B self-financed credit and earn
                borrower interest.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {snapshot?.machineStatus && (
                <div className="space-y-1.5 rounded-lg border border-border bg-muted/20 p-3 text-xs font-mono">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Your Shares</span>
                    <span>
                      {snapshot.machineStatus.user_shares.toString()} (
                      {formatUnits(
                        snapshot.machineStatus.user_is_equivalent,
                        8,
                        6,
                      )}{" "}
                      IS eq)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Exit Queue</span>
                    <span>
                      {snapshot.machineStatus.exit_queue_len.toString()} pending
                    </span>
                  </div>
                  {snapshot.machineStatus.user_accrued_interest.length > 0 && (
                    <div className="space-y-1.5 border-t border-border pt-2">
                      <p className="text-muted-foreground">Accrued Interest</p>
                      {snapshot.machineStatus.user_accrued_interest.map(
                        ([kind, amt]) => {
                          const k = assetKindKey(kind) as NonTtiCoreAsset;
                          return (
                            <div
                              key={k}
                              className="flex items-center justify-between"
                            >
                              <span>
                                {formatUnits(amt, V24_ASSETS[k].decimals, 6)}{" "}
                                {k}
                              </span>
                              {amt > 0n && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    void claimMachineInt.mutateAsync(k)
                                  }
                                  disabled={
                                    !operational || claimMachineInt.isPending
                                  }
                                >
                                  Claim
                                </Button>
                              )}
                            </div>
                          );
                        },
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <Label className="text-xs">Join Machine (IS Amount)</Label>
                <div className="flex gap-2">
                  <Input
                    value={machineIsText}
                    onChange={(e) => setMachineIsText(e.target.value)}
                    placeholder="0.01"
                    className="font-mono"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={!operational || joinMachine.isPending}
                    onClick={async () => {
                      const amt = parseUnits(machineIsText, 8);
                      if (!amt || amt <= 0n) return;
                      try {
                        await joinMachine.mutateAsync(amt);
                        toast.success("Joined Lending Machine.");
                        setMachineIsText("");
                      } catch (err) {
                        toast.error(
                          err instanceof Error ? err.message : "Join failed.",
                        );
                      }
                    }}
                  >
                    {joinMachine.isPending ? "Joining..." : "Approve & Join"}
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-xs">Request Machine Exit (Shares)</Label>
                <div className="flex gap-2">
                  <Input
                    value={machineExitSharesText}
                    onChange={(e) => setMachineExitSharesText(e.target.value)}
                    placeholder="Shares"
                    className="font-mono"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!operational || exitMachine.isPending}
                    onClick={async () => {
                      try {
                        const shares = BigInt(machineExitSharesText.trim());
                        await exitMachine.mutateAsync(shares);
                        toast.success("Machine exit requested.");
                        setMachineExitSharesText("");
                      } catch (err) {
                        toast.error(
                          err instanceof Error ? err.message : "Exit failed.",
                        );
                      }
                    }}
                  >
                    {exitMachine.isPending ? "Requesting..." : "Request Exit"}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className={CARD_CLASS}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-display text-lg">
                <CheckCircle2 className="h-5 w-5 text-primary" />
                Claimable Payouts &amp; Audit Events
              </CardTitle>
              <CardDescription>
                Retry any fallback payouts held by `lending-core`.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              {totalClaimsPending ? (
                <div className="space-y-2">
                  {(snapshot?.claimableIs ?? 0n) > 0n && (
                    <div className="flex items-center justify-between rounded border border-amber-500/30 bg-amber-500/10 p-2.5 font-mono">
                      <span>
                        {formatUnits(snapshot?.claimableIs ?? 0n, 8, 6)} IS
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={claimPayout.isPending}
                        onClick={() =>
                          void claimPayout.mutateAsync({ kind: "IS" })
                        }
                      >
                        Claim IS
                      </Button>
                    </div>
                  )}
                  {snapshot?.claimableAssets.map((c) => (
                    <div
                      key={c.assetKey}
                      className="flex items-center justify-between rounded border border-amber-500/30 bg-amber-500/10 p-2.5 font-mono"
                    >
                      <span>
                        {formatUnits(c.amount, V24_ASSETS[c.assetKey].decimals)}{" "}
                        {c.assetKey}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={claimPayout.isPending}
                        onClick={() =>
                          void claimPayout.mutateAsync({
                            kind: "ASSET",
                            assetKey: c.assetKey,
                          })
                        }
                      >
                        Claim {c.assetKey}
                      </Button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No unclaimed payouts pending.
                </p>
              )}

              {snapshot?.auditEvents && snapshot.auditEvents.length > 0 && (
                <div className="space-y-1.5 border-t border-border pt-3">
                  <p className="font-semibold text-foreground">
                    Lending Audit Events
                  </p>
                  <ul className="max-h-48 space-y-1 overflow-y-auto font-mono text-[11px] text-muted-foreground">
                    {snapshot.auditEvents.map((ev, idx) => (
                      <li
                        key={`${idx}-${ev.slice(0, 24)}`}
                        className="rounded border border-border/60 bg-background/40 px-2 py-1 break-all"
                      >
                        {ev}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
