import { Landmark } from "lucide-react";
import { useState } from "react";
import { Erc20Token } from "../../backend";
import { useDict } from "../../i18n/core/dict";
import { BUY_ERC20_TEXT } from "../../i18n/pages/buy";
import { ErrorBoundary } from "../ErrorBoundary";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../ui/card";
import { Erc20TokenPicker } from "./Erc20TokenPicker";
import { Erc20WalletBody } from "./Erc20WalletBody";

/** USDT or USDC from Ethereum → ckUSDT or ckUSDC into the active wallet. */
export function Erc20WalletPanel() {
  const t = useDict(BUY_ERC20_TEXT);
  const [token, setToken] = useState<Erc20Token>(Erc20Token.usdt);
  return (
    <Card
      id="wallet-erc20"
      className="scroll-mt-24 rounded-lg border-gold bg-card shadow-subtle"
      data-ocid="wallet.erc20.panel"
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-display text-lg">
          <Landmark className="h-5 w-5 text-primary" />
          {t.walletTitle}
        </CardTitle>
        <CardDescription>{t.introWallet}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <ErrorBoundary name="erc20-wallet">
          <Erc20TokenPicker
            value={token}
            onChange={setToken}
            name="erc20-wallet-token"
            ocidPrefix="wallet.erc20"
          />
          <Erc20WalletBody key={token} token={token} />
        </ErrorBoundary>
      </CardContent>
    </Card>
  );
}
