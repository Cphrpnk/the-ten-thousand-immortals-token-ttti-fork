import { AlertCircle, CheckCircle2, Undo2 } from "lucide-react";
import type { Erc20Token } from "../../backend";
import {
  Erc20Failure,
  erc20FailureMessage,
} from "../../hooks/useErc20Deposits";
import { useDict, useLanguage } from "../../i18n/core/dict";
import { BUY_ERC20_TEXT } from "../../i18n/pages/buy";
import { erc20Decimals, erc20Descriptor } from "../../lib/erc20";
import { formatTtti, formatUnits } from "../../lib/token";
import {
  MintRefusedError,
  describeMintCause,
  describeThrownMint,
} from "../exchange/liquidityMint";
import { describeRecordedCause } from "../exchange/mintCause";
import { Alert, AlertDescription, AlertTitle } from "../ui/alert";
import type { Erc20ConvertState } from "./erc20Mint";

/** Result of a held-token conversion, in the active language. */
export function Erc20ConvertNotice({
  state,
  token,
}: {
  state: Erc20ConvertState;
  token: Erc20Token;
}) {
  const t = useDict(BUY_ERC20_TEXT);
  const { lang } = useLanguage();
  const { ckSymbol, payToken } = erc20Descriptor(token);
  if (state.kind === "idle" || state.kind === "working") return null;
  const units = (value: bigint) =>
    `${formatUnits(value, erc20Decimals(token), 2, lang)} ${ckSymbol}`;

  if (state.kind === "failed") {
    const { error } = state;
    const message =
      error instanceof MintRefusedError
        ? describeMintCause(error.refusal, payToken, "mint", lang).message
        : error instanceof Erc20Failure
          ? erc20FailureMessage(error.code, lang)
          : error instanceof Error && error.message
            ? describeThrownMint(error.message, lang)
            : t.requestFailed;
    return (
      <Alert variant="destructive" data-ocid="exchange.final_mint.error_state">
        <AlertCircle className="h-4 w-4" />
        <AlertTitle>{t.convertFailedTitle}</AlertTitle>
        <AlertDescription className="space-y-1">
          <span className="block">{message}</span>
          <span className="block">{t.convertNothingTaken}</span>
        </AlertDescription>
      </Alert>
    );
  }

  const { delivered, refunded, stillHeld, cause } = state.summary;
  const nothing = delivered === 0n && refunded === 0n && stillHeld === 0n;
  return (
    <div className="space-y-3" data-ocid="exchange.final_mint.result">
      {delivered > 0n && (
        <Alert
          className="border-gold-strong bg-primary/10 shadow-gold"
          data-ocid="exchange.final_mint.success_state"
        >
          <CheckCircle2 className="h-4 w-4 text-primary" />
          <AlertTitle className="tabular-nums">
            {t.convertDelivered(formatTtti(delivered))}
          </AlertTitle>
        </Alert>
      )}
      {refunded > 0n && (
        <Alert
          className="border-warning/50 bg-warning/10"
          data-ocid="exchange.final_mint.refunded_state"
        >
          <Undo2 className="h-4 w-4 text-warning" />
          <AlertTitle className="tabular-nums">
            {t.convertRefunded(units(refunded))}
          </AlertTitle>
          {cause !== undefined && (
            <AlertDescription className="break-words">
              {t.refundCause(describeRecordedCause(cause, ckSymbol, lang))}
            </AlertDescription>
          )}
        </Alert>
      )}
      {stillHeld > 0n && (
        <Alert data-ocid="exchange.final_mint.held_state">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle className="tabular-nums">
            {t.convertStillHeld(units(stillHeld))}
          </AlertTitle>
          {cause !== undefined && (
            <AlertDescription className="break-words">
              {t.refundCause(describeRecordedCause(cause, ckSymbol, lang))}
            </AlertDescription>
          )}
        </Alert>
      )}
      {nothing && (
        <Alert data-ocid="exchange.final_mint.empty_state">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>{t.convertNothing}</AlertTitle>
        </Alert>
      )}
    </div>
  );
}
