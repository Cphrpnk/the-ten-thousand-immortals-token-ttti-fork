import { AlertCircle, AlertTriangle, Check, Copy, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DepositKind, Erc20Token } from "../../backend";
import { useErc20DepositInfo } from "../../hooks/useErc20Deposits";
import { useDict, useLanguage } from "../../i18n/core/dict";
import { BUY_ERC20_TEXT } from "../../i18n/pages/buy";
import {
  erc20Descriptor,
  principalBytes32,
  subaccountBytes32,
} from "../../lib/erc20";
import { formatUnits } from "../../lib/token";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { Skeleton } from "../ui/skeleton";
import { EthRateLine } from "./EthRateLine";

interface CopyRowProps {
  label: string;
  value: string;
  ocid: string;
}

/** One deposit value; a click copies it. */
function CopyRow({ label, value, ocid }: CopyRowProps) {
  const t = useDict(BUY_ERC20_TEXT);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(t.copiedToast(label));
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t.copyFailedToast);
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <button
        type="button"
        onClick={() => void handleCopy()}
        className="group flex w-full min-w-0 items-start gap-3 rounded-md border border-border bg-background/60 px-3 py-2.5 text-left transition-smooth hover:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        aria-label={t.copyAria(label, value)}
        data-ocid={`${ocid}.copy_button`}
      >
        <span className="min-w-0 flex-1 break-all font-mono text-sm text-foreground">
          {value}
        </span>
        {copied ? (
          <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
        ) : (
          <Copy className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-smooth group-hover:text-primary" />
        )}
      </button>
    </div>
  );
}

interface Erc20InstructionsCardProps {
  token: Erc20Token;
  /** Purchase uses the contract's destination, wallet the user's own. */
  kind: DepositKind;
  ocidPrefix: string;
}

/** Exact Ethereum deposit instructions, each value copyable on one click. */
export function Erc20InstructionsCard({
  token,
  kind,
  ocidPrefix,
}: Erc20InstructionsCardProps) {
  const t = useDict(BUY_ERC20_TEXT);
  const { lang } = useLanguage();
  const info = useErc20DepositInfo(token);
  const { ethSymbol, ckSymbol } = erc20Descriptor(token);
  const native = token === Erc20Token.eth;

  if (info.isLoading) {
    return (
      <div className="space-y-2" data-ocid={`${ocidPrefix}.loading_state`}>
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (info.isError || !info.data) {
    return (
      <Alert variant="destructive" data-ocid={`${ocidPrefix}.error_state`}>
        <AlertCircle className="h-4 w-4" />
        <AlertDescription className="flex flex-wrap items-center gap-3">
          <span>{t.infoLoadFailed}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void info.refetch()}
            disabled={info.isFetching}
            data-ocid={`${ocidPrefix}.retry_button`}
          >
            {info.isFetching && (
              <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />
            )}
            {t.retry}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const data = info.data;
  const destination = kind === DepositKind.wallet ? data.wallet : data.purchase;
  const minimum = `${formatUnits(data.minDepositAmount, data.decimals, 2, lang)} ${ethSymbol}`;
  const flow =
    kind === DepositKind.wallet
      ? t.flowWallet(ckSymbol, ethSymbol)
      : t.flowPurchase(ckSymbol, "TTTI-T");

  return (
    <section
      className="flex flex-col gap-4 rounded-lg border border-gold bg-card p-5"
      aria-label={t.instructionsTitle}
      data-ocid={`${ocidPrefix}.card`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-base text-foreground">
          {t.instructionsTitle}
        </h3>
        <p
          className="w-fit rounded-full border border-gold px-2.5 py-0.5 font-mono text-xs text-primary"
          data-ocid={`${ocidPrefix}.flow_label`}
        >
          {flow}
        </p>
      </div>
      {data.helperContractAddress ? (
        <CopyRow
          label={t.helperContract}
          value={data.helperContractAddress}
          ocid={`${ocidPrefix}.helper`}
        />
      ) : (
        <p className="text-sm text-muted-foreground">{t.helperMissing}</p>
      )}
      {native ? null : (
        <CopyRow
          label={t.destinationPrincipal}
          value={destination.owner.toText()}
          ocid={`${ocidPrefix}.principal`}
        />
      )}
      <CopyRow
        label={t.principalBytes32}
        value={principalBytes32(destination.owner)}
        ocid={`${ocidPrefix}.principal_bytes32`}
      />
      {native ? null : (
        <CopyRow
          label={t.subaccountHex}
          value={destination.subaccountHex}
          ocid={`${ocidPrefix}.subaccount`}
        />
      )}
      <CopyRow
        label={t.subaccountBytes32}
        value={subaccountBytes32(destination.subaccountHex)}
        ocid={`${ocidPrefix}.subaccount_bytes32`}
      />
      {native ? (
        <>
          <EthRateLine ocid={`${ocidPrefix}.eth_rate`} />
          <div
            className="flex items-start gap-3 rounded-md border border-warning/50 bg-warning/10 px-3 py-2.5 text-sm text-foreground"
            role="note"
            data-ocid={`${ocidPrefix}.native_eth_warning`}
          >
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-warning"
              aria-hidden="true"
            />
            <div className="min-w-0 space-y-1">
              <p>{t.nativeEthRisk}</p>
              <p>{t.nativeEthSteps}</p>
            </div>
          </div>
        </>
      ) : (
        <CopyRow
          label={t.tokenContract(ethSymbol)}
          value={data.ethContractAddress}
          ocid={`${ocidPrefix}.token_contract`}
        />
      )}
      <p className="text-xs text-muted-foreground">{t.clickToCopy}</p>
      <ul
        className="list-disc space-y-1 pl-5 text-sm text-foreground/80"
        data-ocid={`${ocidPrefix}.notes`}
      >
        {native ? (
          <>
            <li>{t.nativeEthNoApproval}</li>
            <li>{t.nativeEthMainnet}</li>
          </>
        ) : (
          <li>{t.noteSteps}</li>
        )}
        <li>{t.noteFee}</li>
        {native ? (
          <li>
            {t.ckEthLedgerFee(
              `${formatUnits(data.ledgerFee, data.decimals, 2, lang)} ${ckSymbol}`,
            )}
          </li>
        ) : null}
        <li>{t.noteMinimum(minimum)}</li>
        {native ? null : <li>{t.noteRisk}</li>}
      </ul>
    </section>
  );
}
