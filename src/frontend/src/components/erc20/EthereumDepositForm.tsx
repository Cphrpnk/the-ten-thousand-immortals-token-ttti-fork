import { Loader2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { DepositKind, Erc20Token } from "../../backend";
import type { Erc20DepositInfo } from "../../backend";
import { useEthereumBalance } from "../../hooks/useEthereumBalance";
import { useEthereumDeposit } from "../../hooks/useEthereumDeposit";
import { useDict, useLanguage } from "../../i18n/core/dict";
import { BUY_ERC20_TEXT } from "../../i18n/pages/buy";
import {
  erc20Descriptor,
  etherscanTxUrl,
  principalBytes32,
  subaccountBytes32,
} from "../../lib/erc20";
import { isAddress } from "../../lib/ethereum";
import { formatUnits, parseUnits } from "../../lib/token";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { EthereumDepositSteps } from "./EthereumDepositSteps";
import { ethErrorText } from "./ethErrorText";

interface EthereumDepositFormProps {
  token: Erc20Token;
  kind: DepositKind;
  info: Erc20DepositInfo;
  account: string;
  ocidPrefix: string;
  /** Called with the Ethereum transaction hash once the deposit is sent. */
  onSent: (hash: string) => void;
}

/** Amount, balance check and the wallet steps of one Ethereum deposit. */
export function EthereumDepositForm({
  token,
  kind,
  info,
  account,
  ocidPrefix,
  onSent,
}: EthereumDepositFormProps) {
  const t = useDict(BUY_ERC20_TEXT);
  const { lang } = useLanguage();
  const { ethSymbol } = erc20Descriptor(token);
  const native = token === Erc20Token.eth;
  const destination = kind === DepositKind.wallet ? info.wallet : info.purchase;
  const helper = info.helperContractAddress ?? "";
  const tokenContract = native ? "" : info.ethContractAddress;
  const contractsOk = isAddress(helper) && (native || isAddress(tokenContract));

  const [amountText, setAmountText] = useState("");
  const amount = parseUnits(amountText, info.decimals);
  const balance = useEthereumBalance(
    account,
    contractsOk,
    native ? null : tokenContract,
  );
  const { run, start, reset } = useEthereumDeposit(onSent);

  const running = run.phase === "running";
  const sent = run.phase === "sent";
  const typed = amountText.trim() !== "";
  const invalid = typed && (amount === null || amount === 0n);
  const valid = amount !== null && amount > 0n;
  const belowMinimum = valid && amount < info.minDepositAmount;
  const insufficient =
    valid && balance.data !== undefined && amount > balance.data;
  const covered = valid && balance.data !== undefined && !insufficient;
  const format = (value: bigint) =>
    `${formatUnits(value, info.decimals, 2, lang)} ${ethSymbol}`;

  const canSend =
    contractsOk &&
    valid &&
    !belowMinimum &&
    !insufficient &&
    !balance.isLoading &&
    !running &&
    !sent;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSend || amount === null) return;
    void start({
      account,
      native,
      usdt: token === Erc20Token.usdt,
      helper,
      tokenContract,
      principalBytes32: principalBytes32(destination.owner),
      subaccountBytes32: subaccountBytes32(destination.subaccountHex),
      amount,
    });
  };

  const handleNew = () => {
    reset();
    setAmountText("");
    void balance.refetch();
  };

  const fieldMessage = !typed
    ? null
    : invalid
      ? { text: t.ethAmountInvalid, tone: "error" as const }
      : belowMinimum
        ? {
            text: t.ethBelowMinimum(format(info.minDepositAmount)),
            tone: "error" as const,
          }
        : null;

  if (!contractsOk) {
    return (
      <p
        className="text-sm text-destructive"
        data-ocid={`${ocidPrefix}.contract.error_state`}
      >
        {helper ? t.ethContractInvalid : t.helperMissing}
      </p>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      noValidate
      data-ocid={`${ocidPrefix}.form`}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${ocidPrefix}-amount`}>
          {t.ethAmountLabel(ethSymbol)}
        </Label>
        <Input
          id={`${ocidPrefix}-amount`}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={amountText}
          onChange={(event) => setAmountText(event.target.value)}
          disabled={running || sent}
          aria-invalid={fieldMessage !== null || insufficient}
          aria-describedby={`${ocidPrefix}-amount-hint`}
          placeholder="0.0"
          className="font-mono"
          data-ocid={`${ocidPrefix}.amount.input`}
        />
        <p
          id={`${ocidPrefix}-amount-hint`}
          className="text-xs text-muted-foreground"
        >
          {t.ethAmountHint}
        </p>
        {fieldMessage ? (
          <p
            className="text-sm text-destructive"
            role="alert"
            data-ocid={`${ocidPrefix}.amount.error_state`}
          >
            {fieldMessage.text}
          </p>
        ) : null}
      </div>

      <div
        className="space-y-1 text-sm"
        aria-live="polite"
        data-ocid={`${ocidPrefix}.balance`}
      >
        {balance.isLoading ? (
          <p className="text-muted-foreground">{t.ethBalanceLoading}</p>
        ) : balance.data === undefined ? (
          <p className="text-muted-foreground">{t.ethBalanceUnavailable}</p>
        ) : (
          <p className="text-foreground">
            {t.ethBalanceLine(format(balance.data))}
          </p>
        )}
        {covered ? <p className="text-success">{t.ethBalanceCovers}</p> : null}
        {insufficient && balance.data !== undefined ? (
          <p
            className="text-destructive"
            data-ocid={`${ocidPrefix}.insufficient.error_state`}
          >
            {t.ethInsufficient(format(balance.data))}
          </p>
        ) : null}
      </div>

      <p className="text-xs text-muted-foreground">{t.ethGasNote}</p>

      {run.phase !== "idle" ? (
        <EthereumDepositSteps
          run={run}
          native={native}
          symbol={ethSymbol}
          ocidPrefix={ocidPrefix}
        />
      ) : null}

      {run.error ? (
        <Alert variant="destructive" data-ocid={`${ocidPrefix}.tx.error_state`}>
          <AlertDescription>
            {ethErrorText(t, run.error, "transaction")}
          </AlertDescription>
        </Alert>
      ) : null}

      {sent && run.depositHash ? (
        <div
          className="space-y-2 rounded-md border border-gold bg-primary/10 px-3 py-3 text-sm"
          data-ocid={`${ocidPrefix}.sent.success_state`}
        >
          <p className="font-medium text-foreground">{t.ethSentTitle}</p>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">
            {t.ethTxHash}
          </p>
          <a
            href={etherscanTxUrl(run.depositHash)}
            target="_blank"
            rel="noopener noreferrer"
            className="block break-all font-mono text-primary underline underline-offset-4"
            data-ocid={`${ocidPrefix}.tx.link`}
          >
            {run.depositHash}
          </a>
          <p className="text-muted-foreground">{t.ethSentTracking}</p>
        </div>
      ) : null}

      {sent ? (
        <div>
          <Button
            type="button"
            variant="outline"
            onClick={handleNew}
            data-ocid={`${ocidPrefix}.new.secondary_button`}
          >
            {t.ethNewDeposit}
          </Button>
        </div>
      ) : (
        <div>
          <Button
            type="submit"
            disabled={!canSend}
            data-ocid={`${ocidPrefix}.submit_button`}
          >
            {running ? (
              <Loader2
                className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : null}
            {running
              ? t.ethSending
              : native
                ? t.ethSendNative(ethSymbol)
                : t.ethSendErc20(ethSymbol)}
          </Button>
        </div>
      )}
    </form>
  );
}
