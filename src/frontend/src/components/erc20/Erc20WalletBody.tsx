import { AlertTriangle } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { DepositKind, type Erc20Token } from "../../backend";
import { useConnectedWallet } from "../../hooks/useConnectedWallet";
import {
  ERC20_CHECK_MS,
  SETTLED_CHECK_MS,
  isBenignErc20Failure,
  useErc20AutoCheck,
  useErc20DepositInfo,
  useErc20WalletPath,
} from "../../hooks/useErc20Deposits";
import { usePayTokenBalance } from "../../hooks/useWallet";
import { useDict, useLanguage } from "../../i18n/core/dict";
import { BUY_ERC20_TEXT } from "../../i18n/pages/buy";
import { erc20Descriptor, isErc20Terminal } from "../../lib/erc20";
import { formatPayAmount } from "../../lib/token";
import { FiatAmount } from "../FiatAmount";
import { Skeleton } from "../ui/skeleton";
import { Erc20DepositProgress } from "./Erc20DepositProgress";
import { Erc20InstructionsCard } from "./Erc20InstructionsCard";
import { EthereumDepositPanel } from "./EthereumDepositPanel";
import { useErc20View } from "./useErc20View";

/** Wallet-path instructions, progress and balance of one Ethereum token. */
export function Erc20WalletBody({ token }: { token: Erc20Token }) {
  const t = useDict(BUY_ERC20_TEXT);
  const { lang } = useLanguage();
  const { name: walletName } = useConnectedWallet();
  const {
    owner,
    external,
    check,
    tracking: stored,
    isLoading,
  } = useErc20WalletPath(token);
  const info = useErc20DepositInfo(token);
  const { payToken } = erc20Descriptor(token);
  const balance = usePayTokenBalance(payToken, owner ? { owner } : undefined);
  const [autoError, setAutoError] = useState<string | null>(null);

  const tracking = stored ?? check.data ?? undefined;
  const view = useErc20View(tracking);
  const settled = tracking !== undefined && isErc20Terminal(tracking);
  const pollMs = Math.max(
    Number(info.data?.suggestedPollSeconds ?? 60n) * 1000,
    ERC20_CHECK_MS,
  );
  const pendingRef = useRef(check.isPending);
  pendingRef.current = check.isPending;

  // Automatic checks while the panel is open and the tab visible, also for a
  // new transfer; much slower once every deposit is final.
  const intervalMs = settled ? Math.max(pollMs, SETTLED_CHECK_MS) : pollMs;
  useErc20AutoCheck(owner !== undefined, intervalMs, () => {
    if (pendingRef.current) return;
    check.mutate(undefined, {
      onSuccess: () => setAutoError(null),
      onError: (error) => {
        if (!isBenignErc20Failure(error)) setAutoError(error.message);
      },
    });
  });

  const handleCheck = () => {
    check.mutate(undefined, {
      onSuccess: () => setAutoError(null),
      onError: (error) => toast.error(error.message),
    });
  };

  return (
    <div className="flex flex-col gap-5">
      {external && walletName && !tracking ? (
        <p className="text-xs text-muted-foreground">
          {t.walletCredited(walletName)}
        </p>
      ) : null}
      <Erc20InstructionsCard
        token={token}
        kind={DepositKind.wallet}
        ocidPrefix="wallet.erc20.instructions"
      />
      <EthereumDepositPanel
        token={token}
        kind={DepositKind.wallet}
        ocidPrefix="wallet.erc20"
      />
      {isLoading ? (
        <Skeleton
          className="h-32 w-full rounded-lg"
          data-ocid="wallet.erc20.loading_state"
        />
      ) : tracking && tracking.deposits.length > 0 ? (
        <Erc20DepositProgress
          tracking={tracking}
          view={view}
          onCheck={handleCheck}
          checking={check.isPending}
          ocidPrefix="wallet.erc20"
        />
      ) : (
        <p
          className="text-sm text-muted-foreground"
          data-ocid="wallet.erc20.waiting_state"
        >
          {t.keepPageOpen}
        </p>
      )}
      {external && walletName ? (
        <div
          className="flex flex-col gap-2 rounded-lg border border-gold bg-primary/10 px-4 py-3 text-sm"
          data-ocid="wallet.erc20.internal_wallet.panel"
        >
          <p className="text-foreground">{t.walletCredited(walletName)}</p>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-muted-foreground">
              {t.walletBalance(walletName)}
            </span>
            {balance.isLoading ? (
              <Skeleton className="h-5 w-28" />
            ) : (
              <span
                className="font-mono font-semibold tabular-nums text-foreground"
                data-ocid="wallet.erc20.internal_balance"
              >
                {balance.data !== undefined
                  ? formatPayAmount(balance.data, payToken, lang)
                  : t.balanceUnavailable}
                {balance.data !== undefined && (
                  <FiatAmount
                    token={payToken}
                    amount={balance.data}
                    className="ml-2 font-sans"
                    ocid="wallet.erc20.internal_balance.fiat"
                  />
                )}
              </span>
            )}
          </div>
        </div>
      ) : null}
      {autoError ? (
        <p
          className="flex items-start gap-2 text-sm text-destructive"
          aria-live="polite"
          data-ocid="wallet.erc20.error_state"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {autoError}
        </p>
      ) : null}
    </div>
  );
}
