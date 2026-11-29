import { DepositKind, Erc20Token } from "../../backend";
import {
  useErc20DepositInfo,
  useErc20PurchaseDeposits,
} from "../../hooks/useErc20Deposits";
import { useDict, useLanguage } from "../../i18n/core/dict";
import { BUY_ERC20_TEXT } from "../../i18n/pages/buy";
import { erc20Descriptor } from "../../lib/erc20";
import { formatUnits } from "../../lib/token";
import { ErrorBoundary } from "../ErrorBoundary";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Erc20EarlierList } from "./Erc20EarlierList";

function TokenHistory({ token }: { token: Erc20Token }) {
  const t = useDict(BUY_ERC20_TEXT);
  const { lang } = useLanguage();
  const deposits = useErc20PurchaseDeposits(token);
  const info = useErc20DepositInfo(token);
  const { ethSymbol } = erc20Descriptor(token);
  const items = deposits.data?.purchase?.deposits ?? [];
  if (items.length === 0) return null;
  const minText = info.data
    ? `${formatUnits(info.data.minDepositAmount, info.data.decimals, 2, lang)} ${ethSymbol}`
    : ethSymbol;
  return (
    <Card
      className="rounded-lg border-gold bg-card shadow-subtle"
      data-ocid={`wallet.erc20_history.${token}.card`}
    >
      <CardHeader>
        <CardTitle className="font-display text-lg">
          {t.historyTitle(ethSymbol)}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <Erc20EarlierList
          items={items}
          kind={DepositKind.purchase}
          minText={minText}
          hasNewer={false}
          ocid={`wallet.erc20_history.${token}`}
        />
      </CardContent>
    </Card>
  );
}

/** Personal history of the USDT and USDC deposits, with paid, fee, net and received amounts. */
export function Erc20DepositHistory() {
  return (
    <ErrorBoundary name="erc20-history">
      <TokenHistory token={Erc20Token.usdt} />
      <TokenHistory token={Erc20Token.usdc} />
      <TokenHistory token={Erc20Token.eth} />
    </ErrorBoundary>
  );
}
