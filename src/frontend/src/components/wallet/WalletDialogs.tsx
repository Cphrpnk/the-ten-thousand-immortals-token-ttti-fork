import type { Account } from "../../backend";
import { useV24Config } from "../../hooks/useV24";
import { useDict } from "../../i18n/core";
import { SWAP_TEXT } from "../../i18n/pages/swap";
import { WALLET_EXPLORER_TEXT, WALLET_TEXT } from "../../i18n/pages/wallet";
import type { TokenDescriptor } from "../../lib/tokenRegistry";
import { isIsToken, isTttiToken } from "../../lib/ttti-token";
import { ExplorerLink } from "../ExplorerLink";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { ReceivePanel } from "./ReceivePanel";
import { SendPanel } from "./SendPanel";
import { SwapPanel } from "./SwapPanel";
import { TttiMovements } from "./TttiMovements";
import { dashboardAccountUrl } from "./accountExplorer";
import { payTokenForLedger } from "./valuation";

/** Which wallet dialog is open, with the token chosen from a row (if any). */
export type WalletDialogState =
  | { kind: "send"; tokenId?: string }
  | { kind: "receive"; tokenId?: string }
  | { kind: "history"; tokenId: string }
  | { kind: "swap"; from?: string; to?: string }
  | null;

interface WalletDialogsProps {
  state: WalletDialogState;
  onClose: () => void;
  tokens: Array<TokenDescriptor>;
  account: Account | undefined;
  /** Purchase history is read for the Internet Identity caller only. */
  hasIi: boolean;
  /** Opens the Ethereum deposit panel from the ckETH Receive view. */
  onOpenEthDeposit?: () => void;
}

export function WalletDialogs({
  state,
  onClose,
  tokens,
  account,
  hasIi: _hasIi,
  onOpenEthDeposit,
}: WalletDialogsProps) {
  const t = useDict(WALLET_TEXT);
  const ts = useDict(SWAP_TEXT);
  const open = state !== null;
  const historyToken =
    state?.kind === "history"
      ? tokens.find((tk) => tk.canisterId.toText() === state.tokenId)
      : undefined;
  const key = !state
    ? "closed"
    : state.kind === "swap"
      ? `swap-${state.from ?? ""}-${state.to ?? ""}`
      : `${state.kind}-${state.tokenId ?? "all"}`;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-lg"
        data-ocid="wallet.dialog"
      >
        {state?.kind === "send" && (
          <>
            <DialogHeader>
              <DialogTitle className="font-display">{t.send}</DialogTitle>
              <DialogDescription>{t.sendDescription}</DialogDescription>
            </DialogHeader>
            <SendPanel
              key={key}
              tokens={tokens}
              account={account}
              initialTokenId={state.tokenId}
            />
          </>
        )}
        {state?.kind === "receive" && (
          <>
            <DialogHeader>
              <DialogTitle className="font-display">{t.receive}</DialogTitle>
              <DialogDescription>{t.receiveDescription}</DialogDescription>
            </DialogHeader>
            <ReceivePanel
              key={key}
              tokens={tokens}
              account={account}
              initialTokenId={state.tokenId}
              onOpenEthDeposit={onOpenEthDeposit}
            />
          </>
        )}
        {state?.kind === "history" && historyToken && (
          <>
            <DialogHeader>
              <DialogTitle className="font-display">
                {t.tokenHistoryTitle(historyToken.symbol)}
              </DialogTitle>
              <DialogDescription className="sr-only">
                {t.tokenHistoryTitle(historyToken.symbol)}
              </DialogDescription>
            </DialogHeader>
            <TokenHistory token={historyToken} account={account} />
          </>
        )}
        {state?.kind === "swap" && (
          <>
            <DialogHeader>
              <DialogTitle className="font-display">{t.swap}</DialogTitle>
              <DialogDescription>{ts.unifiedDescription}</DialogDescription>
            </DialogHeader>
            <SwapPanel
              key={key}
              tokens={tokens}
              account={account}
              initialFrom={state.from}
              initialTo={state.to}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function TokenHistory({
  token,
  account,
}: {
  token: TokenDescriptor;
  account: Account | undefined;
}) {
  const t = useDict(WALLET_TEXT);
  const tx = useDict(WALLET_EXPLORER_TEXT);
  const config = useV24Config();
  const payToken = payTokenForLedger(token.canisterId.toText(), config);

  if (isTttiToken(token) || isIsToken(token)) {
    return (
      <TttiMovements
        key={token.symbol}
        account={account}
        initialAsset={isIsToken(token) ? "IS" : "TTI"}
        hideAssetSwitch
      />
    );
  }

  const dashboardUrl =
    payToken && account ? dashboardAccountUrl(payToken, account.owner) : null;

  return (
    <div className="flex flex-col gap-4">
      {dashboardUrl ? (
        <ExplorerLink
          target={dashboardUrl}
          label={tx.viewOnIcpDashboard}
          className="self-start text-sm"
          data-ocid="wallet.token_history.dashboard_link"
        >
          {t.accountOnDashboard(token.symbol)}
        </ExplorerLink>
      ) : (
        <p className="rounded-lg border border-dashed border-gold py-6 text-center text-sm text-muted-foreground">
          {config?.isLocal
            ? `${token.symbol} account history is available via ICP Dashboard on mainnet.`
            : t.purchasesNeedIi}
        </p>
      )}
    </div>
  );
}
