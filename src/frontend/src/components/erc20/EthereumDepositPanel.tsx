import { Wallet } from "lucide-react";
import type { DepositKind, Erc20Token } from "../../backend";
import { useErc20DepositInfo } from "../../hooks/useErc20Deposits";
import { useEthereumWallet } from "../../hooks/useEthereumWallet";
import { useDict } from "../../i18n/core/dict";
import { BUY_ERC20_TEXT } from "../../i18n/pages/buy";
import { ErrorBoundary } from "../ErrorBoundary";
import { EthereumConnectBar } from "./EthereumConnectBar";
import { EthereumDepositForm } from "./EthereumDepositForm";

const noop = () => undefined;

interface EthereumDepositPanelProps {
  token: Erc20Token;
  kind: DepositKind;
  ocidPrefix: string;
  /** Optional hook called with the hash; tracking itself keeps polling. */
  onSent?: (hash: string) => void;
}

/**
 * "Connect my Ethereum wallet" and the signed deposit. The connection is
 * independent from the site session and only signs the Ethereum deposit.
 */
function EthereumDepositPanelInner({
  token,
  kind,
  ocidPrefix,
  onSent,
}: EthereumDepositPanelProps) {
  const t = useDict(BUY_ERC20_TEXT);
  const wallet = useEthereumWallet();
  const info = useErc20DepositInfo(token);
  const prefix = `${ocidPrefix}.metamask`;

  return (
    <section
      className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5"
      aria-label={t.ethPanelTitle}
      data-ocid={`${prefix}.panel`}
    >
      <div className="space-y-1">
        <h3 className="flex items-center gap-2 font-display text-base text-foreground">
          <Wallet className="h-4 w-4 text-primary" aria-hidden="true" />
          {t.ethPanelTitle}
        </h3>
        <p className="text-sm text-muted-foreground">{t.ethPanelIntro}</p>
      </div>
      <EthereumConnectBar wallet={wallet} ocidPrefix={prefix} />
      {wallet.account && wallet.onMainnet && info.data ? (
        <EthereumDepositForm
          key={`${token}-${wallet.account}`}
          token={token}
          kind={kind}
          info={info.data}
          account={wallet.account}
          ocidPrefix={prefix}
          onSent={onSent ?? noop}
        />
      ) : null}
    </section>
  );
}

/** Isolated so a wallet failure can never take the page down. */
export function EthereumDepositPanel(props: EthereumDepositPanelProps) {
  return (
    <ErrorBoundary name="ethereum-wallet">
      <EthereumDepositPanelInner {...props} />
    </ErrorBoundary>
  );
}
