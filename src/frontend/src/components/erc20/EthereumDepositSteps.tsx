import { Check, Circle, Loader2, Minus, X } from "lucide-react";
import type { DepositRun, StepStatus } from "../../hooks/useEthereumDeposit";
import { useDict } from "../../i18n/core/dict";
import { BUY_ERC20_TEXT } from "../../i18n/pages/buy";
import { etherscanTxUrl } from "../../lib/erc20";

interface Row {
  id: "reset" | "approve" | "deposit";
  label: string;
  status: StepStatus;
  hash: string | null;
}

interface EthereumDepositStepsProps {
  run: DepositRun;
  native: boolean;
  symbol: string;
  ocidPrefix: string;
}

function StepIcon({ status }: { status: StepStatus }) {
  const base = "mt-0.5 h-4 w-4 shrink-0";
  switch (status) {
    case "active":
      return (
        <Loader2
          className={`${base} animate-spin text-primary motion-reduce:animate-none`}
          aria-hidden="true"
        />
      );
    case "done":
      return <Check className={`${base} text-success`} aria-hidden="true" />;
    case "skipped":
      return (
        <Minus className={`${base} text-muted-foreground`} aria-hidden="true" />
      );
    case "failed":
      return <X className={`${base} text-destructive`} aria-hidden="true" />;
    default:
      return (
        <Circle
          className={`${base} text-muted-foreground`}
          aria-hidden="true"
        />
      );
  }
}

/** Status of each wallet step of an Ethereum deposit. */
export function EthereumDepositSteps({
  run,
  native,
  symbol,
  ocidPrefix,
}: EthereumDepositStepsProps) {
  const t = useDict(BUY_ERC20_TEXT);

  const rows: Row[] = [];
  if (run.reset !== "skipped") {
    rows.push({
      id: "reset",
      label: t.ethStepReset(symbol),
      status: run.reset,
      hash: null,
    });
  }
  if (!native) {
    rows.push({
      id: "approve",
      label: t.ethStepApprove(symbol),
      status: run.approve,
      hash: run.approveHash,
    });
  }
  rows.push({
    id: "deposit",
    label: t.ethStepDeposit,
    status: run.deposit,
    hash: null,
  });

  const statusText = (row: Row): string => {
    switch (row.status) {
      case "active":
        return row.id !== "deposit" && run.confirming
          ? t.ethStepConfirming
          : t.ethStepActive;
      case "done":
        return t.ethStepDone;
      case "skipped":
        return t.ethStepSkipped;
      case "failed":
        return t.ethStepFailed;
      default:
        return t.ethStepPending;
    }
  };

  return (
    <ol
      className="flex flex-col gap-2"
      aria-label={t.ethStepsAria}
      aria-live="polite"
      data-ocid={`${ocidPrefix}.steps.list`}
    >
      {rows.map((row) => (
        <li
          key={row.id}
          className="flex items-start gap-3 text-sm"
          data-ocid={`${ocidPrefix}.step.${row.id}`}
        >
          <StepIcon status={row.status} />
          <div className="min-w-0">
            <p className="text-foreground">{row.label}</p>
            <p className="text-xs text-muted-foreground">
              {statusText(row)}
              {row.hash ? (
                <>
                  {" · "}
                  <a
                    href={etherscanTxUrl(row.hash)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary underline underline-offset-4"
                    data-ocid={`${ocidPrefix}.step.${row.id}.link`}
                  >
                    {t.viewOnEtherscan}
                  </a>
                </>
              ) : null}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
