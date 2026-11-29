import { Clock, Loader2 } from "lucide-react";
import { Erc20Token } from "../../backend";
import { useErc20PurchaseDeposits } from "../../hooks/useErc20Deposits";
import { useDict } from "../../i18n/core/dict";
import { BUY_ERC20_TEXT } from "../../i18n/pages/buy";
import { isErc20InProgress } from "../../lib/erc20";

interface Erc20PendingStatusProps {
  /** Opens the Ethereum deposit panel on the token with a deposit. */
  onOpen: (token: Erc20Token) => void;
  disabled?: boolean;
}

/** Status line that reopens the tracking of a USDT or USDC deposit. */
export function Erc20PendingStatus({
  onOpen,
  disabled = false,
}: Erc20PendingStatusProps) {
  const t = useDict(BUY_ERC20_TEXT);
  const usdt = useErc20PurchaseDeposits(Erc20Token.usdt).data?.purchase;
  const usdc = useErc20PurchaseDeposits(Erc20Token.usdc).data?.purchase;
  const eth = useErc20PurchaseDeposits(Erc20Token.eth).data?.purchase;
  const candidates = [
    { token: Erc20Token.usdt, tracking: usdt },
    { token: Erc20Token.usdc, tracking: usdc },
    { token: Erc20Token.eth, tracking: eth },
  ];
  const pending = candidates.find((c) => isErc20InProgress(c.tracking));
  const waiting = candidates.find(
    (c) => c.tracking !== undefined && c.tracking.deposits.length > 0,
  );
  const open = pending ?? waiting;
  if (!open) return null;
  const isPending = pending !== undefined;
  return (
    <p
      className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-xs text-muted-foreground"
      aria-live="polite"
      data-ocid="exchange.erc20_pending.status"
      data-state={isPending ? "pending" : "waiting"}
    >
      {isPending ? (
        <Loader2
          className="h-3 w-3 animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        />
      ) : (
        <Clock className="h-3 w-3" aria-hidden="true" />
      )}
      <span>{isPending ? t.pendingStatus : t.waitingStatus}</span>
      <button
        type="button"
        onClick={() => onOpen(open.token)}
        disabled={disabled}
        className="font-medium text-primary underline-offset-4 transition-smooth hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        data-ocid="exchange.erc20_pending.link"
      >
        {isPending ? t.pendingLink : t.waitingLink}
      </button>
    </p>
  );
}
