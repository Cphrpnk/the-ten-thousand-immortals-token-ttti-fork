import { useLocation } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  Clock,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import {
  Erc20Token,
  type MintArgs,
  PayToken,
  PriceSource,
  RemainderChoice,
} from "../backend";
import { FiatAmount } from "../components/FiatAmount";
import { FlatTokenIcon } from "../components/FlatTokenIcon";
import {
  WalletTermsBlock,
  WalletTermsOpenButton,
} from "../components/acceptance";
import {
  SlippageField,
  defaultSlippageText,
} from "../components/dex/SlippageField";
import { DEFAULT_SLIPPAGE_BPS } from "../components/dex/liquidityFormat";
import { Erc20ConvertNotice } from "../components/erc20/Erc20ConvertNotice";
import { Erc20PendingStatus } from "../components/erc20/Erc20PendingStatus";
import { Erc20PurchasePanel } from "../components/erc20/Erc20PurchasePanel";
import {
  useErc20Conversion,
  useErc20MintSources,
} from "../components/erc20/erc20Mint";
import { BtcPurchasePanel } from "../components/exchange/BtcPurchasePanel";
import { DeliveryAddressCard } from "../components/exchange/DeliveryAddressCard";
import {
  ConvertNotice,
  FinalMintButton,
} from "../components/exchange/FinalMintButton";
import { GetIcpFirstPanel } from "../components/exchange/GetIcpFirstPanel";
import { MigrationNotice } from "../components/exchange/MigrationNotice";
import {
  MintOutcomeAlerts,
  type MintOutcomeSource,
} from "../components/exchange/MintOutcomeAlerts";
import { MintPaymentBreakdown } from "../components/exchange/MintPaymentBreakdown";
import { MintPoolSelector } from "../components/exchange/MintPoolSelector";
import {
  type OrderMode,
  OrderModeToggle,
} from "../components/exchange/OrderModeToggle";
import { PayTokenSelector } from "../components/exchange/PayTokenSelector";
import { PoolCapRatio } from "../components/exchange/PoolCapRatio";
import { PresaleProgress } from "../components/exchange/PresaleProgress";
import {
  type TokenRate,
  TokenRateCard,
} from "../components/exchange/TokenRateCard";
import { WalletPercentBar } from "../components/exchange/WalletPercentBar";
import { ZeroBalanceTransferOffer } from "../components/exchange/ZeroBalanceTransferOffer";
import {
  MINT_QUOTE_DEBOUNCE_MS,
  describeMintError,
  formatMinimumUsd,
  formatMintTtti,
  isTermsRequiredError,
  maxPayWithTolerance,
  mintDeadline,
  mintInputKey,
  parseMintInput,
} from "../components/exchange/liquidityMint";
import { MINT_RESERVE_TEXT } from "../components/exchange/mintReserveText";
import {
  type MintSourceKind,
  dexTokenOf,
  planHeldConversion,
  useHeldBtcConversion,
  useMintSources,
} from "../components/exchange/mintSources";
import { Alert, AlertDescription, AlertTitle } from "../components/ui/alert";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Skeleton } from "../components/ui/skeleton";
import { useBuyFunnel } from "../hooks/useBuyFunnel";
import {
  type ConnectedWalletKind,
  useConnectedWallet,
} from "../hooks/useConnectedWallet";
import { usePayTokenApprove } from "../hooks/useIcpApprove";
import { useInternetIdentity } from "../hooks/useInternetIdentity";
import {
  useMintAmountForPayment,
  useMintPoolSelection,
  useMintPricePreview,
} from "../hooks/useMintPreview";
import { useNativeWalletSwap } from "../hooks/useNativeSwap";
import {
  useWalletAcceptPurchaseAcknowledgements,
  useWalletApprove,
  useWalletMintLiquidity,
  useWalletPurchaseAcknowledgement,
} from "../hooks/usePlugPurchase";
import {
  findPayTokenStatus,
  formatTokenRateLine,
  isDepositInProgress,
  useAcceptPurchaseAcknowledgements,
  useGetDeliveryAddress,
  useGetMyPurchaseAcknowledgement,
  useGetSaleStatus,
  useLiquidityMintQuote,
  useMintLiquidity,
  useMintPoolPreview,
  useMyBtcDeposits,
  useRefreshOnDepositProgress,
  useWalletBtcDeposits,
} from "../hooks/useQueries";
import { walletFailureMessage } from "../hooks/useSignerWallet";
import { usePayTokenBalance } from "../hooks/useWallet";
import { useDict, useLanguage } from "../i18n/core/dict";
import {
  BUY_BTC_TEXT,
  BUY_LIQUIDITY_TEXT,
  BUY_MINT_POOL_TEXT,
  BUY_PAGE_TEXT,
} from "../i18n/pages/buy";
import { DEX_TEXT, PLAIN_RULES_TEXT } from "../i18n/pages/dex";
import { erc20Descriptor, erc20TokenOfPay } from "../lib/erc20";
import { requiredTokenBalance } from "../lib/icpLedger";
import {
  BTC_PAY_OPTION,
  PAY_TOKENS,
  type SetupPayChoice,
  TTTI_DECIMALS,
  TTTI_SYMBOL,
  encodeAccountText,
  formatPayAmount,
  tokenForWalletPercent,
  unitsInputValue,
} from "../lib/token";
import { cn } from "../lib/utils";

const DISPLAY_SYMBOL = "TTTI-T";
const BALANCE_POLL_MS = 5_000;
/** The backend never uses a rate beyond validUntil + 5 minutes. */
const RATE_GRACE_MS = 5 * 60_000;

/** Gold & Obsidian surface and action styles shared across this page. */
const CARD_CLASS =
  "rounded-xl border border-gold bg-gradient-surface shadow-elevated transition-smooth";
const GOLD_BUTTON =
  "min-h-12 gap-2 rounded-lg border border-gold-strong bg-gradient-primary text-base font-semibold tracking-wide text-primary-foreground shadow-gold transition-smooth hover:shadow-gold-lg hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-[0.99] disabled:shadow-none";
const OUTLINE_BUTTON =
  "rounded-lg border-gold bg-transparent text-foreground transition-smooth hover:border-gold-strong hover:bg-primary/10 hover:text-primary focus-visible:ring-2 focus-visible:ring-ring";
const AMOUNT_INPUT =
  "h-14 border-gold bg-background/60 pr-20 font-mono text-xl tabular-nums transition-smooth focus-visible:border-gold-strong focus-visible:ring-2 focus-visible:ring-ring";

type ActiveWallet = ConnectedWalletKind | "internetIdentity";
/** A refused input shown as an alert, in the active language. */
type Validation = { title: string; message: string };

export function ExchangePage() {
  const t = useDict(BUY_PAGE_TEXT);
  const tl = useDict(BUY_LIQUIDITY_TEXT);
  const plain = useDict(PLAIN_RULES_TEXT);
  const reserve = useDict(MINT_RESERVE_TEXT);
  const tb = useDict(BUY_BTC_TEXT);
  const tpool = useDict(BUY_MINT_POOL_TEXT);
  const tdex = useDict(DEX_TEXT);
  const { lang } = useLanguage();
  const { identity } = useInternetIdentity();
  const connected = useConnectedWallet();
  const externalPrincipal = connected.principal;
  const { openSetup, consumePreselectedPayChoice, payChoiceVersion } =
    useBuyFunnel();
  const iiPrincipal =
    identity && !identity.getPrincipal().isAnonymous()
      ? identity.getPrincipal()
      : null;
  const wallet: ActiveWallet | null =
    connected.kind && externalPrincipal
      ? connected.kind
      : iiPrincipal
        ? "internetIdentity"
        : null;
  const isExternal = !!wallet && wallet !== "internetIdentity";
  const activePrincipal = externalPrincipal ?? iiPrincipal;
  const activePrincipalText = activePrincipal?.toText() ?? null;

  const [token, setToken] = useState<PayToken>(PayToken.icp);
  // BTC settles as ckBTC; the token value is set to ckBTC while BTC is chosen.
  const [btcSelected, setBtcSelected] = useState(false);
  // USDT or USDC from Ethereum settles as ckUSDT or ckUSDC.
  const [ethSelected, setEthSelected] = useState(false);
  const [erc20Pick, setErc20Pick] = useState<Erc20Token>(Erc20Token.usdt);
  const descriptor = PAY_TOKENS[token];
  const symbol = descriptor.symbol;
  const decimals = descriptor.decimals;

  const statusQuery = useGetSaleStatus();
  const status = statusQuery.data;
  const balanceQuery = usePayTokenBalance(
    token,
    activePrincipal ? { owner: activePrincipal } : undefined,
  );
  const { refetch: refetchBalance } = balanceQuery;
  const iiAddress = useGetDeliveryAddress();
  const approve = usePayTokenApprove();
  const walletApprove = useWalletApprove();
  const mintLiquidity = useMintLiquidity();
  const walletMintLiquidity = useWalletMintLiquidity();
  // Acknowledgements are read and recorded by the same principal that buys.
  const iiAckQuery = useGetMyPurchaseAcknowledgement(
    wallet === "internetIdentity",
  );
  const walletAckQuery = useWalletPurchaseAcknowledgement(isExternal);
  const iiAcceptAck = useAcceptPurchaseAcknowledgements();
  const walletAcceptAck = useWalletAcceptPurchaseAcknowledgements();
  const ackQuery = isExternal ? walletAckQuery : iiAckQuery;
  const acceptAck = isExternal ? walletAcceptAck : iiAcceptAck;

  // The single checkbox of the wallet terms block.
  const [termsChecked, setTermsChecked] = useState(false);
  const [amount, setAmount] = useState("");
  const [tttiAmount, setTttiAmount] = useState("");
  const [mode, setMode] = useState<OrderMode>("ttti");
  const [slippageText, setSlippageText] = useState(defaultSlippageText);
  const [slippageBps, setSlippageBps] = useState<bigint | null>(
    DEFAULT_SLIPPAGE_BPS,
  );
  // A chosen wallet percentage drives the TTTI-T amount from the live balance.
  const [percent, setPercent] = useState<number | null>(null);
  const [step, setStep] = useState<
    "idle" | "accepting" | "approving" | "buying" | "moving"
  >("idle");
  const [outcomeSource, setOutcome] = useState<MintOutcomeSource | null>(null);
  // The last mint came from the final button: its result shows under that button.
  const [outcomeFromFinal, setOutcomeFromFinal] = useState(false);
  const [finalNotice, setFinalNotice] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  // One-click mint from the DEX balance: withdrawal first, then the wallet mint.
  const [dexPhase, setDexPhase] = useState<"withdraw" | "mint" | null>(null);
  const dexChainRunning = useRef(false);
  // ckUSDT, ckUSDC and ckETH held by the contract come from the Ethereum
  // deposits; ckBTC held by the contract from the Bitcoin deposits.
  const heldErc20 = erc20TokenOfPay(token);
  const baseSources = useMintSources(token);
  const erc20Sources = useErc20MintSources(heldErc20 ?? erc20Pick);
  const mintSources = heldErc20 !== null ? erc20Sources : baseSources;
  const heldConversion = useHeldBtcConversion();
  const erc20Conversion = useErc20Conversion(heldErc20 ?? erc20Pick);
  const nativeSwap = useNativeWalletSwap(activePrincipal);
  const [now, setNow] = useState(() => Date.now());
  const [mintInfoOpen, setMintInfoOpen] = useState(false);
  // Remainder choice: A keeps it in the pool position, B keeps it in the wallet.
  const [remainderChoice, setRemainderChoice] = useState<RemainderChoice>(
    RemainderChoice.pool,
  );
  const busy = step !== "idle";

  // Re-evaluate rate expiry without waiting for the next status poll.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  // Poll the balance so the form appears as soon as funds arrive.
  useEffect(() => {
    if (!activePrincipalText || busy) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refetchBalance();
    }, BALANCE_POLL_MS);
    return () => window.clearInterval(timer);
  }, [activePrincipalText, busy, refetchBalance]);

  const locationHash = useLocation({ select: (loc) => loc.hash });
  useEffect(() => {
    const target =
      locationHash === "delivery-address" ||
      window.location.hash === "#delivery-address";
    if (!wallet || !target) return;
    const timer = window.setTimeout(() => {
      document
        .getElementById("delivery-address")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [wallet, locationHash]);

  const tokenAvailable = (t: PayToken) =>
    t === PayToken.icp ||
    findPayTokenStatus(status, t)?.treasuryConfigured === true;
  const selectedAvailable = tokenAvailable(token);
  // BTC deposits: any signed-in wallet, once the ckBTC treasury is configured.
  const btcAvailable = !!wallet && tokenAvailable(PayToken.ckbtc);
  const btcActive = btcSelected && btcAvailable;
  const ethAvailable =
    !!wallet &&
    (tokenAvailable(PayToken.ckusdt) ||
      tokenAvailable(PayToken.ckusdc) ||
      tokenAvailable(PayToken.cketh));
  const ethActive = ethSelected && ethAvailable;
  // Pool of the mint: the backend recommendation, preselected on arrival and
  // on every pay token change; a manual pick holds until the token changes.
  const poolSelection = useMintPoolSelection(token, selectedAvailable);
  const poolId = poolSelection.selectedPoolId;

  // ICP stays selected on arrival; a BTC purchase address with deposits is
  // signalled by a status line (in progress or waiting) that opens its tracking.
  // External wallets read it through their signed backend (Plug only polls).
  const iiBtcDeposits = useMyBtcDeposits(!isExternal);
  const walletBtcDeposits = useWalletBtcDeposits(isExternal);
  const myBtcDeposits = isExternal ? walletBtcDeposits : iiBtcDeposits;
  const btcPurchaseTracking = myBtcDeposits.data?.purchase;
  const btcPending = btcAvailable && isDepositInProgress(btcPurchaseTracking);
  const btcWaiting =
    btcAvailable &&
    !btcPending &&
    btcPurchaseTracking !== undefined &&
    btcPurchaseTracking.deposits.length > 0;
  useRefreshOnDepositProgress(btcPurchaseTracking);

  const tokenStatus = findPayTokenStatus(status, token);
  const rate: TokenRate | null = tokenStatus
    ? {
        usdE8: tokenStatus.priceUsdE8,
        source: tokenStatus.priceSource,
        fetchedAt: tokenStatus.priceFetchedAt,
        validUntil: tokenStatus.priceValidUntil,
        usable: tokenStatus.priceUsable,
      }
    : token === PayToken.icp && status
      ? {
          usdE8: status.priceUsdE8,
          source: status.priceSource,
          fetchedAt: status.priceFetchedAt,
          validUntil: status.priceValidUntil,
          usable: status.priceUsable,
        }
      : null;
  const price = rate?.usdE8 ?? 0n;
  const rateExpired =
    !rate ||
    rate.validUntil <= 0n ||
    Number(rate.validUntil / 1_000_000n) + RATE_GRACE_MS < now;
  // Quotes use the hourly rate, the same value the backend uses for the
  // purchase; without a valid rate the purchase is refused and nothing is taken.
  const priceAvailable =
    !!rate &&
    rate.usable &&
    price > 0n &&
    rate.source !== PriceSource.none &&
    !rateExpired;
  const rateLine = priceAvailable ? formatTokenRateLine(token, rate) : "";

  const closed = !!status?.salesPaused;
  const balance = balanceQuery.data;
  // DEX balance that one Mint click withdraws to the wallet (ledger fee kept
  // out); it counts toward the amount cap and the percentage bar.
  const dexHeld = mintSources.dex ?? 0n;
  const dexUsable = dexHeld > descriptor.fee ? dexHeld - descriptor.fee : 0n;
  const spendableBalance =
    balance !== undefined ? balance + dexUsable : undefined;
  // Anything held for this token (DEX, or ckBTC kept by the contract) keeps
  // the amount form available.
  const heldElsewhere = dexHeld > 0n || mintSources.held > 0n;

  // Every mint figure on this screen comes from the backend queries.
  const mintPreview = useMintPricePreview().data;
  const minimumTtti = mintPreview?.minimumTtti;

  // A wallet percentage turns the spendable token amount into TTTI-T; the
  // backend answers with the quantity that amount pays for.
  const percentPay =
    percent !== null && spendableBalance !== undefined
      ? tokenForWalletPercent(spendableBalance, token, percent)
      : null;
  const percentQuery = useMintAmountForPayment(
    token,
    percentPay,
    remainderChoice,
    poolId,
  );
  const percentResult =
    percentQuery.data?.__kind__ === "ok" ? percentQuery.data.ok : null;
  const percentTtti = percentResult?.tttiAmount ?? null;
  // TTTI-T that one whole unit of the selected token pays for.
  const oneTokenQuery = useMintAmountForPayment(
    token,
    10n ** BigInt(decimals),
    remainderChoice,
    poolId,
  );
  const oneTokenBuys =
    oneTokenQuery.data?.__kind__ === "ok"
      ? oneTokenQuery.data.ok.tttiAmount
      : null;
  const typedText =
    mode === "usd"
      ? amount
      : percentTtti !== null
        ? unitsInputValue(percentTtti, TTTI_DECIMALS)
        : tttiAmount;
  const mintInput = parseMintInput(mode, typedText, minimumTtti);
  const inputKey = mintInputKey(token, mintInput);

  // The preview is requested once typing pauses; both modes share one quote.
  const [settledKey, setSettledKey] = useState(inputKey);
  useEffect(() => {
    const timer = window.setTimeout(
      () => setSettledKey(inputKey),
      MINT_QUOTE_DEBOUNCE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [inputKey]);
  const settled = settledKey === inputKey;
  const settledAmount =
    mintInput.kind === "ready" && settled ? mintInput.amount : null;
  const quoteQuery = useLiquidityMintQuote(
    token,
    settledAmount,
    remainderChoice,
    poolId,
  );
  const poolPreviewQuery = useMintPoolPreview(
    token,
    settledAmount,
    remainderChoice,
    poolId,
  );
  const poolPreviewData =
    settled && mintInput.kind === "ready" ? poolPreviewQuery.data : undefined;
  const poolPreview =
    poolPreviewData?.__kind__ === "ok" ? poolPreviewData.ok : null;
  const quoteData =
    settled && mintInput.kind === "ready" ? quoteQuery.data : undefined;
  const previewQuote = quoteData?.__kind__ === "ok" ? quoteData.ok : null;
  const previewError =
    quoteData?.__kind__ === "err"
      ? describeMintError(quoteData.err, token, "preview", lang, mintPreview)
      : mintInput.kind === "ready" && settled && quoteQuery.isError
        ? { title: tl.previewFailedTitle, message: t.purchaseNotSubmitted }
        : null;
  const previewLoading =
    mintInput.kind === "ready" &&
    (!settled || quoteQuery.isFetching) &&
    previewQuote === null;
  const orderPay = previewQuote?.totalPayAmount ?? 0n;
  const hasAmount = previewQuote !== null;
  const required = hasAmount ? requiredTokenBalance(token, orderPay) : 0n;

  let validation: Validation | null = null;
  let insufficient = false;
  if (typedText.trim() !== "" && mintInput.kind === "invalid") {
    validation = {
      title: t.invalidAmountTitle,
      message: mode === "usd" ? tl.invalidUsd : tl.invalidTtti,
    };
  } else if (typedText.trim() !== "" && mintInput.kind === "belowMinimum") {
    validation = {
      title: t.belowMinimumTitle,
      message: tl.errBelowMinimum(
        minimumTtti !== undefined ? formatMintTtti(minimumTtti) : "—",
        formatMinimumUsd(mintPreview),
      ),
    };
  } else if (hasAmount && balance !== undefined && balance < required) {
    insufficient = true;
    validation = {
      title: t.insufficientTitle(
        symbol,
        formatPayAmount(descriptor.fee, token),
      ),
      message: t.insufficientMessage(formatPayAmount(required, token)),
    };
  }

  // A short wallet balance is not a problem when the DEX balance covers it.
  const dexCovers =
    insufficient &&
    spendableBalance !== undefined &&
    spendableBalance >= required;
  const showIcpPanel = insufficient && !dexCovers && token === PayToken.icp;
  // The transfer offer shows only when neither the wallet nor the DEX nor the
  // contract holds this token.
  const zeroIcp =
    token === PayToken.icp && balance === 0n && !busy && !heldElsewhere;
  // ckBTC, ckUSDC, ckUSDT: a loaded zero balance shows the transfer offer.
  const zeroToken =
    token !== PayToken.icp &&
    balance === 0n &&
    !busy &&
    selectedAvailable &&
    !heldElsewhere;
  const walletAddress = activePrincipal
    ? encodeAccountText({ owner: activePrincipal })
    : "";
  const canPurchase =
    !!wallet &&
    !closed &&
    selectedAvailable &&
    poolId !== null &&
    previewQuote !== null &&
    slippageBps !== null &&
    !validation &&
    !busy;
  // The acknowledgement status is read for the active wallet's principal.
  const ackKnown = !!wallet && ackQuery.data !== undefined;
  const needsAck = !!wallet && ackQuery.data?.accepted === false;
  const canSubmit = canPurchase && ackKnown && (!needsAck || termsChecked);
  // Same checks without the wallet balance (a DEX balance is withdrawn first).
  const canSubmitAfterWithdraw =
    !!wallet &&
    !closed &&
    selectedAvailable &&
    poolId !== null &&
    previewQuote !== null &&
    slippageBps !== null &&
    (!validation || insufficient) &&
    ackKnown &&
    (!needsAck || termsChecked);

  const resetAttempt = () => {
    setOutcome(null);
    setFinalNotice(null);
  };

  const handleTokenChange = (next: PayToken) => {
    if (next === token && !btcSelected && !ethSelected) return;
    setBtcSelected(false);
    setEthSelected(false);
    setToken(next);
    setPercent(null);
    setAmount("");
    resetAttempt();
  };

  const handleEthSelect = (pick: Erc20Token = erc20Pick) => {
    if (ethSelected && pick === erc20Pick) return;
    setErc20Pick(pick);
    setEthSelected(true);
    setBtcSelected(false);
    setToken(erc20Descriptor(pick).payToken);
    setPercent(null);
    setAmount("");
    resetAttempt();
  };

  const handleBtcSelect = () => {
    if (btcSelected) return;
    setBtcSelected(true);
    setEthSelected(false);
    setToken(PayToken.ckbtc);
    setPercent(null);
    setAmount("");
    resetAttempt();
  };

  // The setup flow's payment choice is read once on arrival (and again each
  // time the flow finishes while this page is mounted), then applied once the
  // wallet and token availability are known; unavailable choices keep ICP.
  const setupChoice = useRef<SetupPayChoice | null | undefined>(undefined);
  const setupChoiceApplied = useRef(false);
  const seenPayChoiceVersion = useRef(payChoiceVersion);
  const availabilityKnown =
    !!wallet && (statusQuery.data !== undefined || statusQuery.isError);
  useEffect(() => {
    if (seenPayChoiceVersion.current !== payChoiceVersion) {
      seenPayChoiceVersion.current = payChoiceVersion;
      setupChoice.current = undefined;
      setupChoiceApplied.current = false;
    }
    if (setupChoiceApplied.current) return;
    if (setupChoice.current === undefined) {
      setupChoice.current = consumePreselectedPayChoice();
    }
    const choice = setupChoice.current;
    if (choice === null) {
      setupChoiceApplied.current = true;
      return;
    }
    if (!availabilityKnown) return;
    setupChoiceApplied.current = true;
    if (choice === BTC_PAY_OPTION.id) {
      if (btcAvailable) handleBtcSelect();
    } else if (choice !== PayToken.icp && tokenAvailable(choice)) {
      handleTokenChange(choice);
    }
  });

  /** Switch mode, carrying the previewed equivalent into the other field. */
  const handleModeChange = (next: OrderMode) => {
    if (next === mode) return;
    if (previewQuote) {
      if (next === "usd") {
        setAmount(unitsInputValue(previewQuote.payUsdE8, 8));
      } else {
        setTttiAmount(unitsInputValue(previewQuote.tttiAmount, TTTI_DECIMALS));
      }
    }
    setPercent(null);
    setMode(next);
    resetAttempt();
  };

  const handlePercent = (value: number) => {
    setPercent(value);
    setMode("ttti");
    resetAttempt();
  };

  /**
   * Mints the amount shown in the preview. `walletBalance` is the freshly read
   * wallet balance after a DEX withdrawal; it replaces the cached balance.
   * Resolves true only when the mint was recorded.
   */
  const handleMint = async (
    event?: FormEvent,
    fromFinal = false,
    walletBalance?: bigint,
  ): Promise<boolean> => {
    event?.preventDefault();
    const allowed =
      walletBalance === undefined ? canSubmit : canSubmitAfterWithdraw;
    if (!wallet || !allowed || !previewQuote || slippageBps === null) {
      return false;
    }
    const mintToken = token;
    const targetPoolId = poolId;
    if (targetPoolId === null) return false;
    const frozen = previewQuote;
    const tolerance = slippageBps;
    const payBalance = walletBalance ?? balance;
    // OISY/NFID: open the wallet window now, from the click, for the calls below.
    const releaseSession = isExternal ? connected.beginSession() : () => {};
    setOutcome(null);
    setFinalNotice(null);
    setOutcomeFromFinal(fromFinal);
    try {
      if (needsAck) {
        setStep("accepting");
        await acceptAck.mutateAsync();
      }
      setStep("approving");
      const approval = isExternal
        ? await walletApprove.mutateAsync({
            token: mintToken,
            amount: frozen.totalPayAmount,
            balance: payBalance,
          })
        : await approve.mutateAsync({
            token: mintToken,
            amount: frozen.totalPayAmount,
            balance: payBalance,
            wallet: "internetIdentity",
          });
      if (!approval.ok) {
        setOutcome({
          kind: "approval",
          token: mintToken,
          message: approval.message,
        });
        return false;
      }
      setStep("buying");
      const args: MintArgs = {
        token: mintToken,
        quantity: {
          __kind__: "baseUnits",
          baseUnits: frozen.tttiAmount,
        },
        maxPayAmount: maxPayWithTolerance(frozen.totalPayAmount, tolerance),
        slippageBps: tolerance,
        deadline: mintDeadline(),
        choice: remainderChoice,
        targetPoolId,
      };
      const result = isExternal
        ? await walletMintLiquidity.mutateAsync(args)
        : await mintLiquidity.mutateAsync(args);
      if (result.__kind__ === "ok") {
        setOutcome({ kind: "minted", result: result.ok, token: mintToken });
        setAmount("");
        setTttiAmount("");
        setPercent(null);
        return true;
      }
      setOutcome({ kind: "refused", error: result.err, token: mintToken });
      // A refused pool: read the list again so the user picks from it.
      if (result.err.__kind__ === "invalidTargetPool") poolSelection.retry();
      return false;
    } catch (error) {
      setOutcome({
        kind: "thrown",
        message: error instanceof Error && error.message ? error.message : null,
      });
      return false;
    } finally {
      releaseSession();
      setStep("idle");
      void refetchBalance();
    }
  };

  // Why the wallet mint cannot start yet, in words (the form shows the rest).
  // With `ignoreBalance`, a short wallet balance is not a reason (the DEX
  // balance is withdrawn first).
  const finalBlockReason = (ignoreBalance = false): string | null => {
    if (ignoreBalance ? canSubmitAfterWithdraw : canSubmit) return null;
    if (validation && !(ignoreBalance && insufficient)) {
      return validation.message;
    }
    if (previewQuote === null) return t.finalEnterAmount;
    if (needsAck && !termsChecked) return t.ackTickAll;
    if (!ackKnown) return t.finalChecking;
    return t.finalEnterAmount;
  };

  // DEX balance: one action withdraws it to the wallet, then mints the
  // previewed amount from the wallet. Nothing is minted when the withdrawal
  // fails; after a failed mint the funds stay in the wallet and the next click
  // mints from the wallet.
  const mintFromDex = async () => {
    if (dexChainRunning.current || busy) return;
    const dexAmount = mintSources.dex ?? 0n;
    if (dexAmount <= 0n) return;
    const reason = finalBlockReason(true);
    if (reason !== null) {
      setFinalNotice({ ok: false, text: reason });
      return;
    }
    const available =
      (balance ?? 0n) +
      (dexAmount > descriptor.fee ? dexAmount - descriptor.fee : 0n);
    if (available < required) {
      setFinalNotice({
        ok: false,
        text: t.finalDexTooLow(
          formatPayAmount(available, token),
          formatPayAmount(required, token),
        ),
      });
      return;
    }
    dexChainRunning.current = true;
    setOutcome(null);
    setFinalNotice(null);
    setOutcomeFromFinal(true);
    setDexPhase("withdraw");
    setStep("moving");
    try {
      let withdrawal: { kind: "done" } | { kind: "failed"; detail: string };
      try {
        withdrawal = await nativeSwap.withdrawDex(dexTokenOf(token), dexAmount);
      } catch (failure) {
        withdrawal = {
          kind: "failed",
          detail:
            walletFailureMessage(failure) ??
            (failure instanceof Error ? failure.message : ""),
        };
      }
      if (withdrawal.kind === "failed") {
        setFinalNotice({
          ok: false,
          text: t.finalDexFailed(withdrawal.detail),
        });
        return;
      }
      // Fresh wallet balance and preview before the mint.
      const [refreshed] = await Promise.all([
        refetchBalance(),
        quoteQuery.refetch(),
        poolPreviewQuery.refetch(),
      ]);
      const fresh = refreshed.data ?? available;
      if (fresh < required) {
        setFinalNotice({
          ok: false,
          text: t.finalDexShort(
            formatPayAmount(fresh, token),
            formatPayAmount(required, token),
          ),
        });
        return;
      }
      setDexPhase("mint");
      const minted = await handleMint(undefined, true, fresh);
      if (!minted) {
        setFinalNotice({
          ok: false,
          text: t.finalDexMintKept(formatPayAmount(fresh, token)),
        });
      }
    } finally {
      dexChainRunning.current = false;
      setDexPhase(null);
      setStep("idle");
      void refetchBalance();
    }
  };

  const handleFinalMint = (source: MintSourceKind) => {
    setFinalNotice(null);
    if (source === "contract") {
      setOutcome(null);
      const plan = planHeldConversion({
        held: mintSources.held,
        poolId,
        choice: remainderChoice,
        slippageBps,
      });
      if (plan.kind !== "ready") {
        heldConversion.reset();
        erc20Conversion.reset();
        setFinalNotice({
          ok: false,
          text: plan.kind === "noPool" ? tpool.noPool : tdex.slippageInvalid,
        });
        return;
      }
      if (heldErc20 !== null) {
        erc20Conversion.convert(mintSources.heldIndexes, plan.params);
      } else {
        heldConversion.convert(mintSources.heldIndexes, plan.params);
      }
      return;
    }
    if (source === "dex") {
      void mintFromDex();
      return;
    }
    heldConversion.reset();
    erc20Conversion.reset();
    const reason = finalBlockReason();
    if (reason !== null) {
      setFinalNotice({ ok: false, text: reason });
      return;
    }
    void handleMint(undefined, true);
  };

  const finalBusyLabel =
    heldConversion.state.kind === "working" ||
    erc20Conversion.state.kind === "working"
      ? t.finalConverting
      : dexPhase === "withdraw"
        ? t.finalDexWithdrawing
        : dexPhase === "mint"
          ? t.finalDexMinting
          : step === "moving"
            ? t.finalMoving
            : busy
              ? t.finalMinting
              : null;

  const buyLabel =
    step === "accepting"
      ? t.recordingAcks
      : step === "moving"
        ? t.finalMoving
        : step === "approving"
          ? t.approving(symbol)
          : step === "buying"
            ? t.buying
            : status?.salesPaused
              ? t.salesPaused
              : !selectedAvailable
                ? t.tokenUnavailable(symbol)
                : t.buyWith(symbol);

  // A mint refused for a missing acceptance offers the acceptance dialog.
  const termsRefused =
    outcomeSource?.kind === "refused" &&
    isTermsRequiredError(outcomeSource.error);
  const outcomeAlerts = (
    <>
      <MintOutcomeAlerts source={outcomeSource} />
      {termsRefused && (
        <WalletTermsOpenButton ocid="exchange.terms.open_button" />
      )}
    </>
  );

  const formOutcomeAlerts = outcomeFromFinal ? null : outcomeAlerts;

  const unitSuffix = (text: string) => (
    <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center font-mono text-sm font-semibold text-muted-foreground">
      {text}
    </span>
  );

  // Shared by the token form and the BTC panel: asked once, at the first purchase.
  const acknowledgementBlock = (
    <>
      {!!wallet && ackQuery.isLoading && (
        <Skeleton
          className="h-24 w-full"
          data-ocid="exchange.acknowledgements.loading_state"
        />
      )}

      {!!wallet && ackQuery.isError && (
        <Alert
          variant="destructive"
          data-ocid="exchange.acknowledgements.error_state"
        >
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>{t.ackStatusUnavailable}</AlertTitle>
          <AlertDescription>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className={cn("mt-1", OUTLINE_BUTTON)}
              onClick={() => void ackQuery.refetch()}
              disabled={ackQuery.isFetching}
              data-ocid="exchange.acknowledgements.retry_button"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {t.retry}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {needsAck && (
        <WalletTermsBlock
          checked={termsChecked}
          onCheckedChange={setTermsChecked}
          disabled={busy || closed}
          ocidPrefix="exchange.acknowledgements"
        />
      )}
    </>
  );

  const purchaseCard = !wallet ? (
    <Card className={CARD_CLASS} data-ocid="exchange.connect_card">
      <CardContent className="flex flex-col items-center gap-6 px-6 py-12 text-center">
        <FlatTokenIcon className="h-14 w-14 rounded-full" alt="" />
        <Button
          type="button"
          className={cn(GOLD_BUTTON, "w-full max-w-xs")}
          onClick={openSetup}
          data-ocid="exchange.buy_ttti.primary_button"
        >
          {t.buyTtti}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </CardContent>
    </Card>
  ) : (
    <Card className={CARD_CLASS} data-ocid="exchange.form_card">
      <CardHeader className="space-y-4 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="font-display text-xl">{t.buyHeading}</CardTitle>
          <Badge
            variant="outline"
            className="rounded-full border-gold bg-primary/10 text-primary"
            data-ocid="exchange.wallet_badge"
          >
            {wallet === "internetIdentity"
              ? t.walletBuiltIn
              : wallet === "plug"
                ? t.walletPlug
                : connected.name}
          </Badge>
        </div>
        <PayTokenSelector
          value={token}
          onChange={handleTokenChange}
          available={tokenAvailable}
          disabled={busy}
          btc={{
            selected: btcActive,
            onSelect: handleBtcSelect,
            available: btcAvailable,
          }}
          erc20={{
            selected: ethActive,
            onSelect: () => handleEthSelect(),
            available: ethAvailable,
          }}
        />
        {wallet && !ethActive && (
          <Erc20PendingStatus onOpen={handleEthSelect} disabled={busy} />
        )}
        {(btcPending || btcWaiting) && !btcActive && (
          <p
            className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-xs text-muted-foreground"
            aria-live="polite"
            data-ocid="exchange.btc_pending.status"
            data-state={btcPending ? "pending" : "waiting"}
          >
            {btcPending ? (
              <Loader2
                className="h-3 w-3 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : (
              <Clock className="h-3 w-3" aria-hidden="true" />
            )}
            <span>
              {btcPending ? tb.pendingDepositStatus : tb.waitingDepositStatus}
            </span>
            <button
              type="button"
              onClick={handleBtcSelect}
              disabled={busy}
              className="font-medium text-primary underline-offset-4 transition-smooth hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              data-ocid="exchange.btc_pending.link"
            >
              {btcPending ? tb.pendingDepositLink : tb.waitingDepositLink}
            </button>
          </p>
        )}
        {!btcActive && !ethActive && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background/60 px-3 py-2 text-sm">
            <span className="text-muted-foreground">
              {t.balanceLabel(symbol)}
            </span>
            {balanceQuery.isLoading ? (
              <Skeleton
                className="h-5 w-28"
                data-ocid="exchange.balance.loading_state"
              />
            ) : (
              <span
                className="inline-flex items-center gap-2 font-mono font-semibold tabular-nums text-foreground"
                data-ocid="exchange.icp_balance"
              >
                {balanceQuery.isFetching && (
                  <Loader2
                    className="h-3 w-3 animate-spin text-muted-foreground"
                    aria-hidden="true"
                  />
                )}
                {balance !== undefined ? (
                  <>
                    {formatPayAmount(balance, token)}
                    <FiatAmount
                      token={token}
                      amount={balance}
                      ocid="exchange.balance.fiat"
                    />
                  </>
                ) : (
                  t.unavailable
                )}
              </span>
            )}
          </div>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {ethActive ? (
          <Erc20PurchasePanel
            token={erc20Pick}
            onTokenChange={handleEthSelect}
            closed={closed}
            onUseTokenForm={(pick) => {
              setEthSelected(false);
              setToken(erc20Descriptor(pick).payToken);
              resetAttempt();
            }}
            poolId={poolId}
            choice={remainderChoice}
            slippageBps={slippageBps}
          />
        ) : btcActive ? (
          <BtcPurchasePanel
            acknowledgements={acknowledgementBlock}
            ackKnown={ackKnown}
            needsAck={needsAck}
            allChecked={termsChecked}
            onAccept={() => acceptAck.mutateAsync()}
            closed={closed}
            closedLabel={status?.complete ? t.saleComplete : t.salesPaused}
            onUseTokenForm={() => handleTokenChange(PayToken.ckbtc)}
            poolId={poolId}
            choice={remainderChoice}
            slippageBps={slippageBps}
          />
        ) : (
          <>
            {!selectedAvailable && !statusQuery.isLoading && (
              <Alert data-ocid="exchange.token_unavailable_state">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>{t.tokenUnavailable(symbol)}</AlertTitle>
                <AlertDescription>{t.noTreasury(symbol)}</AlertDescription>
              </Alert>
            )}
            {zeroIcp && !closed ? (
              <>
                <ZeroBalanceTransferOffer symbol={symbol} />
                <GetIcpFirstPanel address={walletAddress} balanceE8s={0n} />
                {formOutcomeAlerts}
              </>
            ) : zeroToken && !closed ? (
              <>
                <ZeroBalanceTransferOffer
                  symbol={symbol}
                  address={walletAddress}
                />
                {formOutcomeAlerts}
              </>
            ) : (
              <form onSubmit={handleMint} className="space-y-4" noValidate>
                <OrderModeToggle
                  mode={mode}
                  onChange={handleModeChange}
                  disabled={closed || busy}
                />
                <div className="space-y-2">
                  <Label
                    htmlFor="mint-amount"
                    className="text-muted-foreground"
                  >
                    {mode === "usd" ? tl.usdLabel : tl.tttiLabel}
                  </Label>
                  <div className="relative">
                    <Input
                      id="mint-amount"
                      type="text"
                      inputMode="decimal"
                      placeholder={mode === "usd" ? "0.00" : "0.0001"}
                      value={typedText}
                      onChange={(e) => {
                        setPercent(null);
                        if (mode === "usd") setAmount(e.target.value);
                        else setTttiAmount(e.target.value);
                        resetAttempt();
                      }}
                      disabled={closed || busy}
                      autoComplete="off"
                      className={cn(AMOUNT_INPUT, "pr-24")}
                      aria-invalid={!!validation}
                      aria-describedby="mint-amount-hint"
                      data-ocid={
                        mode === "usd"
                          ? "exchange.amount_input"
                          : "exchange.ttti_amount_input"
                      }
                    />
                    {unitSuffix(mode === "usd" ? "USD" : DISPLAY_SYMBOL)}
                  </div>
                  <p
                    id="mint-amount-hint"
                    className="px-1 text-xs text-muted-foreground"
                  >
                    {mode === "usd" ? tl.usdHint : tl.tttiHint}
                  </p>
                </div>

                <MintPoolSelector
                  selection={poolSelection}
                  disabled={closed || busy}
                />

                <MintPaymentBreakdown
                  token={token}
                  quote={previewQuote}
                  loading={previewLoading}
                  error={previewError}
                  poolPreview={poolPreview}
                  choice={remainderChoice}
                  onChoiceChange={setRemainderChoice}
                  choiceDisabled={busy}
                />

                <WalletPercentBar
                  token={token}
                  balance={spendableBalance}
                  walletConnected={!!wallet}
                  percent={percent}
                  currentAmount={orderPay}
                  disabled={closed || busy}
                  quote={(pay) => (pay === percentPay ? percentTtti : null)}
                  onSelect={handlePercent}
                />

                <SlippageField
                  value={slippageText}
                  onChange={(text, bps) => {
                    setSlippageText(text);
                    setSlippageBps(bps);
                    resetAttempt();
                  }}
                  disabled={closed || busy}
                  ocidPrefix="exchange.slippage"
                />
                {previewQuote && slippageBps !== null && (
                  <p
                    className="px-1 text-xs tabular-nums text-muted-foreground"
                    data-ocid="exchange.max_pay"
                  >
                    {tl.maxPayLabel}:{" "}
                    <span className="font-mono text-foreground">
                      {formatPayAmount(
                        maxPayWithTolerance(
                          previewQuote.totalPayAmount,
                          slippageBps,
                        ),
                        token,
                      )}
                    </span>{" "}
                    <FiatAmount
                      token={token}
                      amount={maxPayWithTolerance(
                        previewQuote.totalPayAmount,
                        slippageBps,
                      )}
                      ocid="exchange.max_pay.fiat"
                    />
                    . {tl.expiryNote}
                  </p>
                )}

                {validation && !showIcpPanel && !dexCovers && (
                  <Alert
                    variant="destructive"
                    data-ocid="exchange.validation_error"
                  >
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>{validation.title}</AlertTitle>
                    <AlertDescription className="space-y-2">
                      <p>{validation.message}</p>
                    </AlertDescription>
                  </Alert>
                )}

                {showIcpPanel && balance !== undefined && (
                  <GetIcpFirstPanel
                    address={walletAddress}
                    balanceE8s={balance}
                    requiredE8s={required}
                  />
                )}

                {formOutcomeAlerts}

                {acknowledgementBlock}

                {canPurchase && needsAck && !termsChecked && (
                  <p
                    className="text-xs text-muted-foreground"
                    data-ocid="exchange.acknowledgements.hint"
                  >
                    {t.ackTickAll}
                  </p>
                )}

                <Button
                  type="submit"
                  className={cn(GOLD_BUTTON, "w-full")}
                  disabled={!canSubmit}
                  aria-busy={busy}
                  data-ocid="exchange.submit_button"
                >
                  {busy && (
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      data-ocid="exchange.loading_state"
                    />
                  )}
                  {buyLabel}
                </Button>
              </form>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div
      className="mx-auto flex max-w-6xl flex-col gap-6 md:gap-10"
      data-ocid="exchange.page"
    >
      <header className="space-y-3">
        <h1 className="text-imperial text-gradient-gold text-3xl font-bold md:text-5xl">
          {t.title(DISPLAY_SYMBOL)}
        </h1>
        <p
          className="max-w-3xl text-sm text-muted-foreground"
          data-ocid="exchange.price_statement"
        >
          {tl.priceStatement}
        </p>
        <p className="text-xs text-muted-foreground">{t.noExtraTaken}</p>
        <p
          className="text-xs text-muted-foreground"
          data-ocid="exchange.token_identity_note"
        >
          {t.shownAs(TTTI_SYMBOL)}
        </p>
        <div className="divider-gold max-w-xs" />
      </header>

      {wallet === "internetIdentity" && iiAddress.data === null && (
        <MigrationNotice />
      )}

      <div className="grid gap-6 lg:grid-cols-5 lg:items-start">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-3">
          {purchaseCard}
          <div className="-mt-3 px-1" data-ocid="exchange.mint_info.section">
            <button
              type="button"
              onClick={() => setMintInfoOpen((open) => !open)}
              aria-expanded={mintInfoOpen}
              aria-controls="exchange-mint-info"
              className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground underline-offset-4 transition-smooth hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              data-ocid="exchange.mint_info.toggle"
            >
              {t.mintInfoToggle}
              <ChevronDown
                className={cn(
                  "h-3 w-3 transition-transform",
                  mintInfoOpen && "rotate-180",
                )}
                aria-hidden="true"
              />
            </button>
            {mintInfoOpen && (
              <div
                id="exchange-mint-info"
                className="mt-2 max-w-3xl space-y-2 text-xs text-muted-foreground"
                data-ocid="exchange.mint_info.panel"
              >
                <p>{t.mintInfoBody1}</p>
                <p>{t.mintInfoBody2}</p>
                <p data-ocid="exchange.mint_cost.statement">{tl.paymentRule}</p>
                <p data-ocid="exchange.mint_locked.statement">
                  {tl.lockedRule}
                </p>
                <p>{plain.chance}</p>
                <p>
                  <span className="font-medium">{plain.zapTitle}. </span>
                  {plain.zap}
                </p>
                <p>
                  <span className="font-medium">{reserve.ruleTitle}. </span>
                  {reserve.rule}
                </p>
              </div>
            )}
          </div>
          {wallet && (
            <DeliveryAddressCard
              key={wallet}
              wallet={wallet}
              walletPrincipal={externalPrincipal}
            />
          )}
        </div>

        <aside className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          <PresaleProgress status={status} isLoading={statusQuery.isLoading} />
          <TokenRateCard
            token={token}
            rate={rate}
            rateLine={rateLine}
            priceAvailable={priceAvailable}
            isLoading={statusQuery.isLoading}
            oneTokenBuys={oneTokenBuys}
            minimumText={
              minimumTtti !== undefined ? formatMintTtti(minimumTtti) : "—"
            }
            className={CARD_CLASS}
          />
          <PoolCapRatio className={CARD_CLASS} />
        </aside>
      </div>

      {!btcActive && !ethActive && wallet && (
        <div className={cn(CARD_CLASS, "p-4 md:p-6")}>
          <FinalMintButton
            token={token}
            symbol={symbol}
            sources={mintSources}
            busyLabel={finalBusyLabel}
            blocked={closed || !selectedAvailable}
            preview={
              previewQuote
                ? t.finalPreview(
                    `${formatMintTtti(previewQuote.tttiAmount)} ${TTTI_SYMBOL}`,
                    formatPayAmount(previewQuote.totalPayAmount, token),
                  )
                : undefined
            }
            onMint={handleFinalMint}
            notice={
              <>
                {finalNotice && (
                  <p
                    className={cn(
                      "px-1 text-sm",
                      finalNotice.ok
                        ? "text-foreground"
                        : "text-muted-foreground",
                    )}
                    role={finalNotice.ok ? "status" : "alert"}
                    data-ocid="exchange.final_mint.notice"
                  >
                    {finalNotice.text}
                  </p>
                )}
                {outcomeFromFinal && outcomeAlerts}
                {heldErc20 !== null ? (
                  <Erc20ConvertNotice
                    state={erc20Conversion.state}
                    token={heldErc20}
                  />
                ) : (
                  <ConvertNotice state={heldConversion.state} />
                )}
              </>
            }
            ocidPrefix="exchange.final_mint"
          />
        </div>
      )}
    </div>
  );
}
