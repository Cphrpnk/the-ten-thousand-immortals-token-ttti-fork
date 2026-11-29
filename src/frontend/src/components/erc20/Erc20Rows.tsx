import { DepositErrorKind, DepositKind, DepositStage } from "../../backend";
import type { DepositEntry } from "../../backend";
import { useDict, useLanguage } from "../../i18n/core/dict";
import { BUY_ERC20_TEXT, BUY_EXPLORER_TEXT } from "../../i18n/pages/buy";
import {
  erc20Decimals,
  erc20Descriptor,
  erc20LedgerTxUrl,
  etherscanTxUrl,
} from "../../lib/erc20";
import { formatTtti, formatUnits } from "../../lib/token";
import { ExplorerLink } from "../ExplorerLink";
import { FiatAmount, type FiatToken } from "../FiatAmount";

export type Erc20Text = (typeof BUY_ERC20_TEXT)["en"];

/** Sentence for an error kind; `min` is the formatted minimum deposit. */
export function erc20ErrorText(
  kind: DepositErrorKind | undefined,
  message: string | undefined,
  min: string,
  t: Erc20Text,
): string {
  switch (kind) {
    case DepositErrorKind.valueTooSmall:
      return t.errValueTooSmall(min);
    case DepositErrorKind.minterUnavailable:
      return t.errMinterUnavailable;
    case DepositErrorKind.tokenNotSupported:
      return t.errTokenNotSupported;
    case DepositErrorKind.receivingWalletNotConfigured:
      return t.errReceivingWalletNotConfigured;
    case DepositErrorKind.refundFailed:
      return t.errRefundFailed;
    case DepositErrorKind.unrecoverable:
      return t.errUnrecoverable(message);
    default:
      return t.errOther(message);
  }
}

/** Short stage label of a deposit. */
export function erc20StageLabel(
  entry: DepositEntry,
  kind: DepositKind,
  min: string,
  t: Erc20Text,
): string {
  const { ckSymbol } = erc20Descriptor(entry.token);
  switch (entry.stage) {
    case DepositStage.awaitingDeposit:
      return t.noDepositYet;
    case DepositStage.ethTxDetected:
      return t.stepDetected;
    case DepositStage.confirming:
      return t.stepConfirmations;
    case DepositStage.ckTokenReceived:
      return kind === DepositKind.wallet
        ? t.finalWallet(ckSymbol)
        : t.stepReceived(ckSymbol);
    case DepositStage.minting:
      return t.stepMinting("TTTI-T");
    case DepositStage.delivered:
      return t.finalDelivered;
    case DepositStage.refunded:
      return t.finalRefunded;
    case DepositStage.error:
      return erc20ErrorText(entry.errorKind, entry.errorMessage, min, t);
  }
}

interface AmountRow {
  id: string;
  label: string;
  value: string;
  token: FiatToken;
  amount: bigint;
}

/** Paid, fee, net and received (or refunded) amounts of one deposit. */
export function Erc20Amounts({
  entry,
  purchase,
  ocid,
}: {
  entry: DepositEntry;
  purchase: boolean;
  ocid: string;
}) {
  const t = useDict(BUY_ERC20_TEXT);
  const { lang } = useLanguage();
  const { ckSymbol, payToken } = erc20Descriptor(entry.token);
  const ckRow = (id: string, label: string, amount: bigint): AmountRow => ({
    id,
    label,
    value: `${formatUnits(amount, erc20Decimals(entry.token), 2, lang)} ${ckSymbol}`,
    token: payToken,
    amount,
  });
  const rows: AmountRow[] = [
    ckRow("paid", t.amountPaid, entry.paidAmount),
    ckRow("fee", t.amountFee, entry.feeAmount),
    ckRow("net", t.amountNet, entry.netAmount),
  ];
  if (purchase && entry.refundedAmount > 0n) {
    rows.push(ckRow("refunded", t.amountRefunded, entry.refundedAmount));
  } else if (purchase) {
    rows.push({
      id: "ttti",
      label: t.amountReceived("TTTI-T"),
      value: `${formatTtti(entry.tttiReceived)} TTTI-T`,
      token: "ttti",
      amount: entry.tttiReceived,
    });
  }
  return (
    <>
      {rows.map((row) => (
        <div
          key={row.id}
          className="flex items-baseline justify-between gap-3"
          data-ocid={`${ocid}.${row.id}`}
        >
          <dt className="text-muted-foreground">{row.label}</dt>
          <dd className="font-mono tabular-nums text-foreground">
            {row.value}
            <FiatAmount
              token={row.token}
              amount={row.amount}
              className="ml-1.5"
              ocid={`${ocid}.${row.id}_fiat`}
            />
          </dd>
        </div>
      ))}
    </>
  );
}

/** Etherscan link of the Ethereum transaction, ICP Explorer link of the ledger one. */
export function Erc20Links({
  entry,
  ocid,
}: {
  entry: DepositEntry;
  ocid: string;
}) {
  const t = useDict(BUY_ERC20_TEXT);
  const tx = useDict(BUY_EXPLORER_TEXT);
  const { ckSymbol } = erc20Descriptor(entry.token);
  const hash = entry.ethTxHash;
  const block = entry.ledgerBlockIndex;
  if (!hash && block === undefined) return null;
  return (
    <>
      {hash ? (
        <div className="flex flex-col gap-1">
          <dt className="text-muted-foreground">{t.ethTransaction}</dt>
          <dd className="min-w-0">
            <ExplorerLink
              target={etherscanTxUrl(hash)}
              label={t.viewOnEtherscan}
              className="text-xs"
              data-ocid={`${ocid}.eth_tx_link`}
            >
              {hash}
            </ExplorerLink>
          </dd>
        </div>
      ) : null}
      {block !== undefined ? (
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-muted-foreground">
            {t.icpTransaction(ckSymbol)}
          </dt>
          <dd className="min-w-0 text-right">
            <ExplorerLink
              target={erc20LedgerTxUrl(entry.token, block)}
              label={tx.viewOnIcpDashboard}
              data-ocid={`${ocid}.icp_tx_link`}
            >
              {block.toString()}
            </ExplorerLink>
          </dd>
        </div>
      ) : null}
    </>
  );
}
