import { Landmark } from "lucide-react";
import type { Erc20Token, RemainderChoice } from "../../backend";
import { useDict } from "../../i18n/core/dict";
import { BUY_ERC20_TEXT } from "../../i18n/pages/buy";
import { TTTI_SYMBOL } from "../../lib/token";
import { ErrorBoundary } from "../ErrorBoundary";
import { Erc20PurchaseBody } from "./Erc20PurchaseBody";
import { Erc20TokenPicker } from "./Erc20TokenPicker";

interface Erc20PurchasePanelProps {
  token: Erc20Token;
  onTokenChange: (token: Erc20Token) => void;
  closed: boolean;
  /** Opens the ckUSDT or ckUSDC payment form of the mint page. */
  onUseTokenForm: (token: Erc20Token) => void;
  poolId: bigint | null;
  choice: RemainderChoice;
  slippageBps: bigint | null;
}

/** USDT or USDC from Ethereum → ckUSDT or ckUSDC → TTTI-T, on the mint page. */
export function Erc20PurchasePanel({
  token,
  onTokenChange,
  closed,
  onUseTokenForm,
  poolId,
  choice,
  slippageBps,
}: Erc20PurchasePanelProps) {
  const t = useDict(BUY_ERC20_TEXT);
  return (
    <ErrorBoundary name="erc20-purchase">
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-lg border border-border bg-background/60 px-3 py-3 text-sm text-muted-foreground">
          <Landmark
            className="mt-0.5 h-4 w-4 shrink-0 text-primary"
            aria-hidden="true"
          />
          <p>{t.introPurchase(TTTI_SYMBOL)}</p>
        </div>
        <Erc20TokenPicker
          value={token}
          onChange={onTokenChange}
          name="erc20-purchase-token"
          ocidPrefix="erc20.purchase"
        />
        <Erc20PurchaseBody
          key={token}
          token={token}
          closed={closed}
          onUseTokenForm={() => onUseTokenForm(token)}
          poolId={poolId}
          choice={choice}
          slippageBps={slippageBps}
        />
      </div>
    </ErrorBoundary>
  );
}
