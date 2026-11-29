import { type DepositEntry, Erc20Token } from "../../backend";
import { useErc20DepositInfo } from "../../hooks/useErc20Deposits";
import { useDict, useLanguage } from "../../i18n/core/dict";
import type { Lang } from "../../i18n/core/lang";
import { BUY_ERC20_TEXT, BUY_EXPLORER_TEXT } from "../../i18n/pages/buy";
import {
  erc20Decimals,
  erc20Descriptor,
  erc20LedgerTxUrl,
} from "../../lib/erc20";
import { formatUnits } from "../../lib/token";
import { ExplorerLink } from "../ExplorerLink";
import { depositEntryCause } from "../exchange/mintCause";

/** Cause recorded for an entry, in the language, when it has one. */
export function erc20Cause(
  entry: DepositEntry,
  lang?: Lang,
): string | undefined {
  return depositEntryCause(entry, erc20Descriptor(entry.token).ckSymbol, lang);
}

/**
 * Automatic refund of one Ethereum deposit: what came back, the ledger fee
 * deducted, the cause and the ledger transaction link once it succeeded.
 */
export function Erc20RefundDetails({
  entry,
  ocid,
}: {
  entry: DepositEntry;
  ocid: string;
}) {
  const t = useDict(BUY_ERC20_TEXT);
  const tx = useDict(BUY_EXPLORER_TEXT);
  const { lang } = useLanguage();
  const info = useErc20DepositInfo(entry.token);
  const { ckSymbol, ethSymbol } = erc20Descriptor(entry.token);
  const refund = entry.refund;
  const cause = erc20Cause(entry, lang);
  if (!refund && cause === undefined) return null;

  const outcome = refund?.attempt.outcome;
  const block = outcome?.__kind__ === "succeeded" ? outcome.succeeded : null;
  const fee = refund?.attempt.request.fee ?? info.data?.ledgerFee;

  return (
    <div
      className="flex flex-col gap-1 text-xs text-muted-foreground"
      data-ocid={ocid}
    >
      {refund ? <p>{t.refundedDetail}</p> : null}
      {refund && fee !== undefined ? (
        <p>
          {t.refundLedgerFee(
            `${formatUnits(fee, erc20Decimals(entry.token), 2, lang)} ${ckSymbol}`,
          )}
        </p>
      ) : null}
      {refund && entry.token === Erc20Token.eth ? (
        <p>{t.refundNativeEth}</p>
      ) : null}
      {refund ? <p>{t.refundConvertBack(ckSymbol, ethSymbol)}</p> : null}
      {cause !== undefined && (
        <p className="min-w-0 break-words">{t.refundCause(cause)}</p>
      )}
      {block !== null ? (
        <p className="flex flex-wrap items-baseline gap-2">
          <span>{t.refundTxLabel(ckSymbol)}</span>
          <ExplorerLink
            target={erc20LedgerTxUrl(entry.token, block)}
            label={tx.viewOnIcpDashboard}
            className="text-xs"
            data-ocid={`${ocid}.tx_link`}
          >
            {block.toString()}
          </ExplorerLink>
        </p>
      ) : refund && outcome?.__kind__ === "failed" ? (
        <p>{t.refundRetrying}</p>
      ) : refund ? (
        <p>{t.refundSending}</p>
      ) : null}
    </div>
  );
}
