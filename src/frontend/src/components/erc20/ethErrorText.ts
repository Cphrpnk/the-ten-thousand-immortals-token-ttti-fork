import type en from "../../i18n/split/buyErc20/en";
import type { EthError } from "../../lib/ethereum";

type Texts = typeof en;

/** Sentence for a wallet failure, in the language of `t`. */
export function ethErrorText(
  t: Texts,
  error: EthError,
  context: "connect" | "transaction",
  networkName = "",
): string {
  switch (error.kind) {
    case "noWallet":
      return t.ethNoWallet;
    case "rejected":
      return context === "connect" ? t.ethConnectRefused : t.ethTxRejected;
    case "requestPending":
      return t.ethRequestPending;
    case "wrongNetwork":
      return t.ethWrongNetwork(networkName);
    case "insufficientFunds":
      return t.ethTxInsufficientGas;
    case "reverted":
      return t.ethTxReverted;
    case "timeout":
      return t.ethTxTimeout;
    default:
      return context === "connect"
        ? t.ethConnectFailed(error.detail)
        : t.ethTxFailed(error.detail);
  }
}
