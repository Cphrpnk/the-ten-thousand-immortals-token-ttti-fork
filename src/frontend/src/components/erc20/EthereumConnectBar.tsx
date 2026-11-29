import { AlertCircle, ExternalLink, Loader2, Wallet } from "lucide-react";
import type { useEthereumWallet } from "../../hooks/useEthereumWallet";
import { useDict } from "../../i18n/core/dict";
import { BUY_ERC20_TEXT } from "../../i18n/pages/buy";
import {
  MAINNET_CHAIN_ID,
  chainIdDecimal,
  knownNetworkName,
  shortAddress,
} from "../../lib/ethereum";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { ethErrorText } from "./ethErrorText";

interface EthereumConnectBarProps {
  wallet: ReturnType<typeof useEthereumWallet>;
  ocidPrefix: string;
}

/** Connect button, connected address and network, wrong-network recovery. */
export function EthereumConnectBar({
  wallet,
  ocidPrefix,
}: EthereumConnectBarProps) {
  const t = useDict(BUY_ERC20_TEXT);
  const { account, chainId, error } = wallet;

  const networkName =
    chainId === MAINNET_CHAIN_ID
      ? t.ethNetworkMainnet
      : chainId
        ? (knownNetworkName(chainId) ??
          t.ethNetworkUnknown(chainIdDecimal(chainId)))
        : "";

  const errorNode = error ? (
    <Alert
      variant="destructive"
      data-ocid={`${ocidPrefix}.connect.error_state`}
    >
      <AlertCircle className="h-4 w-4" />
      <AlertDescription className="flex flex-wrap items-center gap-3">
        <span>{ethErrorText(t, error, "connect", networkName)}</span>
        {error.kind === "noWallet" ? (
          <a
            href="https://metamask.io/download/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-primary underline underline-offset-4"
            data-ocid={`${ocidPrefix}.install.link`}
          >
            {t.ethInstallLink}
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        ) : null}
      </AlertDescription>
    </Alert>
  ) : null;

  if (!account) {
    return (
      <div className="flex flex-col gap-3">
        <div>
          <Button
            type="button"
            onClick={() => void wallet.connect()}
            disabled={wallet.connecting}
            data-ocid={`${ocidPrefix}.connect.primary_button`}
          >
            {wallet.connecting ? (
              <Loader2
                className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : (
              <Wallet className="mr-2 h-4 w-4" aria-hidden="true" />
            )}
            {wallet.connecting ? t.ethConnecting : t.ethConnectButton}
          </Button>
        </div>
        {errorNode}
      </div>
    );
  }

  const wrongNetwork = chainId !== MAINNET_CHAIN_ID;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-background/60 px-3 py-2.5">
        <dl className="grid min-w-0 gap-x-6 gap-y-1 text-sm sm:grid-flow-col">
          <div className="min-w-0">
            <dt className="text-xs uppercase tracking-wider text-muted-foreground">
              {t.ethConnectedLabel}
            </dt>
            <dd
              className="truncate font-mono text-foreground"
              title={account}
              data-ocid={`${ocidPrefix}.account`}
            >
              {shortAddress(account)}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-muted-foreground">
              {t.ethNetworkLabel}
            </dt>
            <dd className="text-foreground" data-ocid={`${ocidPrefix}.network`}>
              {networkName}
            </dd>
          </div>
        </dl>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={wallet.disconnect}
          data-ocid={`${ocidPrefix}.disconnect.button`}
        >
          {t.ethDisconnect}
        </Button>
      </div>
      {wrongNetwork ? (
        <Alert
          variant="destructive"
          data-ocid={`${ocidPrefix}.wrong_network.error_state`}
        >
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="flex flex-wrap items-center gap-3">
            <span>{t.ethWrongNetwork(networkName)}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void wallet.switchToMainnet()}
              disabled={wallet.switching}
              data-ocid={`${ocidPrefix}.switch_network.button`}
            >
              {wallet.switching ? t.ethSwitching : t.ethSwitchNetwork}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      {errorNode}
    </div>
  );
}
