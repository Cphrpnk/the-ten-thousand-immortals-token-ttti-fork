import { AlertCircle, Loader2 } from "lucide-react";
import { useRef, useState } from "react";
import {
  DepositKind,
  Erc20DepositErrorCode,
  type Erc20Token,
  type RemainderChoice,
} from "../../backend";
import {
  isSignerKind,
  useConnectedWallet,
} from "../../hooks/useConnectedWallet";
import {
  ERC20_CHECK_MS,
  Erc20Failure,
  SETTLED_CHECK_MS,
  erc20FailureMessage,
  isBenignErc20Failure,
  useErc20AutoCheck,
  useErc20DepositInfo,
  useErc20PurchaseCheck,
  useErc20PurchaseDeposits,
} from "../../hooks/useErc20Deposits";
import { useMyConversions } from "../../hooks/useQueries";
import { useDict, useLanguage } from "../../i18n/core/dict";
import { BUY_ERC20_TEXT } from "../../i18n/pages/buy";
import { isErc20Terminal } from "../../lib/erc20";
import { WalletTermsOpenButton } from "../acceptance";
import { Alert, AlertDescription, AlertTitle } from "../ui/alert";
import { Button } from "../ui/button";
import { Erc20DepositProgress } from "./Erc20DepositProgress";
import { Erc20InstructionsCard } from "./Erc20InstructionsCard";
import { Erc20MintSection } from "./Erc20MintSection";
import { EthereumDepositPanel } from "./EthereumDepositPanel";
import { useErc20View } from "./useErc20View";

interface Erc20PurchaseBodyProps {
  token: Erc20Token;
  closed: boolean;
  onUseTokenForm: () => void;
  poolId: bigint | null;
  choice: RemainderChoice;
  slippageBps: bigint | null;
}

/** Deposit instructions, progress and Mint button of one Ethereum token. */
export function Erc20PurchaseBody({
  token,
  closed,
  onUseTokenForm,
  poolId,
  choice,
  slippageBps,
}: Erc20PurchaseBodyProps) {
  const t = useDict(BUY_ERC20_TEXT);
  const { lang } = useLanguage();
  const connected = useConnectedWallet();
  const external = connected.principal !== null;
  const signer = external && isSignerKind(connected.kind);
  const deposits = useErc20PurchaseDeposits(token);
  const info = useErc20DepositInfo(token);
  const check = useErc20PurchaseCheck(token);
  // The raw failure is kept so its text follows a language switch.
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);

  const tracking = deposits.data?.purchase ?? check.data ?? undefined;
  const view = useErc20View(tracking);
  const settled = tracking !== undefined && isErc20Terminal(tracking);
  const pollMs = Math.max(
    Number(info.data?.suggestedPollSeconds ?? 60n) * 1000,
    ERC20_CHECK_MS,
  );
  const checkingRef = useRef(check.isPending);
  checkingRef.current = check.isPending;

  // Automatic checks while the panel is open and the tab visible, also for a
  // new transfer. OISY/NFID open a window per signed call: manual checks only.
  useErc20AutoCheck(
    !signer && !deposits.isLoading,
    settled ? Math.max(pollMs, SETTLED_CHECK_MS) : pollMs,
    () => {
      if (checkingRef.current) return;
      check.mutate(undefined, {
        onSuccess: () => setFailure(null),
        onError: (error) => {
          if (!isBenignErc20Failure(error)) setFailure({ error });
        },
      });
    },
  );

  const handleCheck = () => {
    setFailure(null);
    const release = external ? connected.beginSession() : () => {};
    check.mutate(undefined, {
      onError: (error) => setFailure({ error }),
      onSettled: () => release(),
    });
  };

  // TTTI-T mint block of the shown delivered deposit.
  const conversions = useMyConversions();
  const conversionId = view.focus?.conversionId;
  const tttiMintBlock =
    !external && conversionId !== undefined
      ? conversions.data?.find((c) => c.id === conversionId)?.mintBlock
      : undefined;

  const error = failure
    ? failure.error instanceof Erc20Failure
      ? erc20FailureMessage(failure.error.code, lang)
      : failure.error instanceof Error && failure.error.message
        ? failure.error.message
        : t.requestFailed
    : null;
  const termsRefused =
    failure?.error instanceof Erc20Failure &&
    failure.error.code === Erc20DepositErrorCode.acknowledgementRequired;

  return (
    <div className="space-y-4" data-ocid="erc20.purchase.panel">
      <Erc20InstructionsCard
        token={token}
        kind={DepositKind.purchase}
        ocidPrefix="erc20.purchase.instructions"
      />
      <EthereumDepositPanel
        token={token}
        kind={DepositKind.purchase}
        ocidPrefix="erc20.purchase"
      />
      {error !== null && (
        <>
          <Alert variant="destructive" data-ocid="erc20.purchase.error_state">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>{t.errorTitle}</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
          {termsRefused && (
            <WalletTermsOpenButton ocid="erc20.purchase.terms.open_button" />
          )}
        </>
      )}
      {deposits.isLoading ? null : tracking && tracking.deposits.length > 0 ? (
        <Erc20DepositProgress
          tracking={tracking}
          view={view}
          onCheck={handleCheck}
          checking={check.isPending}
          ocidPrefix="erc20.purchase"
          tttiMintBlock={tttiMintBlock}
        />
      ) : (
        <div
          className="space-y-3 rounded-lg border border-border bg-background/60 p-4"
          data-ocid="erc20.purchase.waiting_state"
        >
          <p className="text-sm text-muted-foreground">{t.keepPageOpen}</p>
          <p className="text-sm text-foreground">
            {check.isSuccess ? t.noDepositYet : t.waitingNewTransfer}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCheck}
            disabled={check.isPending}
            data-ocid="erc20.purchase.check.button"
          >
            {check.isPending && (
              <Loader2
                className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            )}
            {check.isPending ? t.checking : t.check}
          </Button>
        </div>
      )}
      <Erc20MintSection
        token={token}
        closed={closed}
        onUseTokenForm={onUseTokenForm}
        poolId={poolId}
        choice={choice}
        slippageBps={slippageBps}
      />
    </div>
  );
}
