import { AlertTriangle, CheckCircle2, Loader2, PiggyBank } from "lucide-react";
import { useId, useState } from "react";
import { PayToken, type ReserveTopUpError } from "../../backend";
import { SIGNER_NAMES } from "../../hooks/useAccountSigner";
import {
  type ReserveTopUpFailure,
  useReserveFillAmounts,
  useTopUpGuaranteeReserve,
} from "../../hooks/useReserveAdmin";
import { RESERVE_TOP_UP_TEXT as T } from "../../i18n/pages/admin";
import { formatCoverageIndex, formatEntryRate } from "../../lib/guarantee";
import {
  PAY_TOKENS,
  formatUnits,
  formatUsdE8,
  parseUnits,
  unitsInputValue,
} from "../../lib/token";
import { TokenLogoMark } from "../../lib/tokenLogos";
import { Alert, AlertDescription, AlertTitle } from "../ui/alert";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import { AdminStat } from "./AdminUi";
import { PRIMARY_GOLD } from "./styles";

/** Tokens the Guarantee reserve accepts, in display order. */
const TOP_UP_TOKENS: ReadonlyArray<PayToken> = [
  PayToken.icp,
  PayToken.ckbtc,
  PayToken.ckusdc,
  PayToken.ckusdt,
  PayToken.cketh,
];

/** "1.25 ckUSDC" with every significant decimal, English format. */
function usdText(usdE8: bigint): string {
  return formatUsdE8(usdE8, 2, "en");
}

function amountText(amount: bigint, token: PayToken): string {
  const { decimals, symbol } = PAY_TOKENS[token];
  return `${formatUnits(amount, decimals, 2, "en")} ${symbol}`;
}

function topUpErrorText(error: ReserveTopUpError, token: PayToken): string {
  switch (error.__kind__) {
    case "notAdmin":
      return T.errNotAdmin;
    case "amountTooSmall":
      return T.errAmountTooSmall;
    case "insufficientFunds":
      return T.errInsufficientFunds(
        amountText(error.insufficientFunds.balance, token),
      );
    case "insufficientAllowance":
      return T.errInsufficientAllowance(
        amountText(error.insufficientAllowance.allowance, token),
        amountText(error.insufficientAllowance.required, token),
      );
    case "transferInProgress":
      return T.errTransferInProgress;
    case "ledgerError":
      return T.errLedgerError(error.ledgerError);
    case "callFailed":
      return T.errCallFailed(error.callFailed);
  }
}

function failureText(failure: ReserveTopUpFailure, token: PayToken): string {
  if (failure.kind === "approval") return T.approvalFailed(failure.message);
  if (failure.kind === "topUp") return topUpErrorText(failure.error, token);
  return failure.message;
}

/**
 * Admin: fill the Guarantee reserve from the admin wallet in one gesture. The
 * contract computes, per token, the amount that brings the coverage index back
 * to 100 % (coverageAmount, coverageApproveAmount); 'Fill reserve' refetches it
 * and opens the approval signature directly, followed by the top-up call.
 */
export function ReserveTopUpCard() {
  const amountId = useId();
  const tokenId = useId();
  const topUp = useTopUpGuaranteeReserve();
  const fill = useReserveFillAmounts();
  const [token, setToken] = useState<PayToken>(PayToken.icp);
  // null = follow the contract's figure; a string = the admin's own amount.
  const [draft, setDraft] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [submittedToken, setSubmittedToken] = useState<PayToken>(PayToken.icp);

  const pay = PAY_TOKENS[token];
  const view = fill.data;
  const line = view?.lines.find((l) => l.token === token);
  const decimals = line ? Number(line.decimals) : pay.decimals;
  // Index-based fill: every figure below comes from the contract.
  const covered = view !== undefined && !view.coverageShortfall;
  const needed = line?.coverageAmount;
  const neededValue = line?.coverageValueUsdE8;
  const approveTotal = line?.coverageApproveAmount;
  const rateMissing = view !== undefined && !covered && needed === undefined;
  const text =
    draft ??
    (needed !== undefined && needed > 0n
      ? unitsInputValue(needed, decimals)
      : "");
  const parsed = text.trim() === "" ? null : parseUnits(text, decimals);
  const amount = parsed !== null && parsed > 0n ? parsed : null;
  const invalid = text.trim() !== "" && amount === null;
  const busy = topUp.phase !== "idle";

  // One click: refetch the contract's figure, then open the wallet signature
  // straight away. The signature window is the explicit confirmation; the
  // amount, fee, approval total and destination are shown inline beforehand.
  const onFill = async () => {
    topUp.reset();
    setRefreshing(true);
    const fresh = await fill.refetch();
    setRefreshing(false);
    const latest = fresh.data;
    if (!latest || !latest.coverageShortfall) return;
    const freshLine = latest.lines.find((l) => l.token === token);
    const freshAmount = freshLine?.coverageAmount;
    if (!freshLine || freshAmount === undefined) return;
    const chosen =
      draft === null
        ? freshAmount
        : parseUnits(draft, Number(freshLine.decimals));
    if (chosen === null || chosen <= 0n) return;
    // The contract's coverageApproveAmount is the approval for its own
    // amount; a custom amount is approved with the ledger fee on top.
    const freshApprove = freshLine.coverageApproveAmount;
    const approveFee =
      chosen === freshAmount &&
      freshApprove !== undefined &&
      freshApprove >= freshAmount
        ? freshApprove - freshAmount
        : freshLine.ledgerFee;
    const chosenToken = token;
    setSubmittedToken(chosenToken);
    const ok = await topUp.submit(chosenToken, chosen, approveFee);
    if (ok) setDraft(null);
  };

  const useContractApproval =
    amount !== null &&
    amount === needed &&
    approveTotal !== undefined &&
    approveTotal >= amount;
  const fee =
    useContractApproval && amount !== null && approveTotal !== undefined
      ? approveTotal - amount
      : line?.ledgerFee;
  const showSummary =
    amount !== null &&
    needed !== undefined &&
    fee !== undefined &&
    !covered &&
    !rateMissing &&
    !invalid;

  const disabledReason = covered
    ? T.coverageCovered
    : rateMissing
      ? T.rateMissing(pay.symbol)
      : null;

  return (
    <div className="space-y-4" data-ocid="admin.reserve.topup_panel">
      {fill.isError ? (
        <Alert
          variant="destructive"
          data-ocid="admin.reserve.topup_fill_error_state"
        >
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          <AlertDescription className="flex flex-wrap items-center gap-3">
            {fill.error.message || T.loadFailed}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void fill.refetch()}
            >
              {T.retry}
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <div className="space-y-3">
          <div
            className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4"
            data-ocid="admin.reserve.topup_figures"
          >
            <AdminStat
              label={T.coverageIndexLabel}
              value={
                view ? (
                  <span
                    className={
                      view.coverageShortfall ? "text-destructive" : undefined
                    }
                  >
                    {formatCoverageIndex(view.coverageBps, "en")}
                  </span>
                ) : (
                  "…"
                )
              }
              ocid="admin.reserve.topup_coverage_index"
            />
            <AdminStat
              label={T.coverageShortfallLabel}
              value={
                !view ? (
                  "…"
                ) : view.coverageShortfall ? (
                  <span className="text-destructive">
                    {usdText(view.coverageShortfallUsdE8)}
                  </span>
                ) : (
                  usdText(0n)
                )
              }
              ocid="admin.reserve.topup_shortfall"
            />
            <AdminStat
              label={`${T.coverageNeededLabel} (${pay.symbol})`}
              value={
                !view
                  ? "…"
                  : covered
                    ? amountText(0n, token)
                    : needed === undefined
                      ? "—"
                      : amountText(needed, token)
              }
              hint={
                line
                  ? `${T.avgEntryRateLabel}: ${formatEntryRate(token, line.avgEntryRateUsdE8, "en")}`
                  : undefined
              }
              ocid="admin.reserve.topup_needed"
            />
            <AdminStat
              label={T.coverageNeededValueLabel}
              value={
                !view
                  ? "…"
                  : covered
                    ? usdText(0n)
                    : neededValue === undefined
                      ? "—"
                      : usdText(neededValue)
              }
              ocid="admin.reserve.topup_needed_usd"
            />
          </div>
          <p className="text-xs text-muted-foreground">{T.coverageFillNote}</p>
        </div>
      )}

      {covered ? (
        <Alert data-ocid="admin.reserve.topup_covered_state">
          <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
          <AlertTitle>{T.coverageCovered}</AlertTitle>
          <AlertDescription>{T.coverageCoveredNote}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-[12rem_minmax(0,16rem)_auto] sm:items-end">
        <div className="space-y-1.5">
          <Label htmlFor={tokenId}>{T.tokenLabel}</Label>
          <Select
            value={token}
            onValueChange={(value) => {
              setToken(value as PayToken);
              setDraft(null);
            }}
            disabled={busy || refreshing}
          >
            <SelectTrigger id={tokenId} data-ocid="admin.reserve.topup_select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TOP_UP_TOKENS.map((option) => (
                <SelectItem key={option} value={option}>
                  <span className="flex items-center gap-2">
                    <TokenLogoMark id={option} className="h-4 w-4" />
                    {PAY_TOKENS[option].symbol}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={amountId}>{T.amountLabel}</Label>
          <Input
            id={amountId}
            inputMode="decimal"
            autoComplete="off"
            placeholder={needed === undefined ? "—" : T.amountPlaceholder}
            value={text}
            onChange={(event) => setDraft(event.target.value)}
            disabled={busy || refreshing || covered || rateMissing}
            aria-invalid={invalid}
            aria-describedby={`${amountId}-hint`}
            className="font-mono tabular-nums"
            data-ocid="admin.reserve.topup_input"
          />
        </div>
        <Button
          type="button"
          className={PRIMARY_GOLD}
          disabled={
            amount === null ||
            busy ||
            refreshing ||
            !topUp.ready ||
            !view ||
            disabledReason !== null
          }
          onClick={() => void onFill()}
          data-ocid="admin.reserve.topup_open_modal_button"
        >
          {busy || refreshing ? (
            <Loader2
              className="mr-2 h-4 w-4 motion-safe:animate-spin"
              aria-hidden="true"
            />
          ) : (
            <PiggyBank className="mr-2 h-4 w-4" aria-hidden="true" />
          )}
          {T.openButton}
        </Button>
      </div>
      <p
        id={`${amountId}-hint`}
        className={`text-xs ${invalid || rateMissing ? "text-destructive" : "text-muted-foreground"}`}
        data-ocid={
          invalid
            ? "admin.reserve.topup_input_error"
            : rateMissing
              ? "admin.reserve.topup_rate_missing_state"
              : undefined
        }
      >
        {invalid
          ? T.amountInvalid(decimals)
          : rateMissing
            ? T.rateMissing(pay.symbol)
            : amount !== null && needed !== undefined && amount !== needed
              ? amount < needed
                ? T.partialBelow
                : T.partialAbove
              : T.amountHint}
      </p>

      {showSummary && amount !== null && fee !== undefined ? (
        <div
          className="space-y-3 rounded-md border border-border bg-muted/30 p-4 text-sm"
          data-ocid="admin.reserve.topup_summary"
        >
          <p className="font-medium">{T.confirmTitle}</p>
          <div className="space-y-1.5 text-muted-foreground">
            <p>{T.confirmIntro}</p>
            <p className="font-mono text-xs">
              {T.confirmApprove(
                amountText(amount, token),
                amountText(fee, token),
                amountText(amount + fee, token),
              )}
            </p>
            <p className="font-mono text-xs">
              {T.confirmTransfer(amountText(amount, token))}
            </p>
            {amount === needed && neededValue !== undefined ? (
              <p className="font-mono text-xs">
                {T.confirmValue(usdText(neededValue))}
              </p>
            ) : null}
            {topUp.signerKind ? (
              <p className="text-xs">
                {T.signerLabel(SIGNER_NAMES[topUp.signerKind])}
              </p>
            ) : null}
          </div>
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            <AlertTitle>{T.warningTitle}</AlertTitle>
            <AlertDescription className="space-y-1">
              <p>{T.warningIrreversible}</p>
              <p>{T.warningFee}</p>
            </AlertDescription>
          </Alert>
        </div>
      ) : null}

      {busy || refreshing ? (
        <p
          className="flex items-center gap-2 text-sm text-muted-foreground"
          aria-live="polite"
          data-ocid="admin.reserve.topup_loading_state"
        >
          <Loader2
            className="h-4 w-4 motion-safe:animate-spin"
            aria-hidden="true"
          />
          {refreshing
            ? T.refreshing
            : topUp.phase === "approving"
              ? T.approving
              : T.sending}
        </p>
      ) : null}

      {topUp.result ? (
        <Alert data-ocid="admin.reserve.topup_success_state">
          <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
          <AlertTitle>{T.successTitle}</AlertTitle>
          <AlertDescription className="font-mono text-xs">
            {T.successDetail(
              amountText(topUp.result.amount, topUp.result.token),
              topUp.result.block.toString(),
              topUp.result.id.toString(),
            )}
          </AlertDescription>
        </Alert>
      ) : null}

      {topUp.failure ? (
        <Alert
          variant="destructive"
          data-ocid="admin.reserve.topup_error_state"
        >
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          <AlertTitle>{T.failureTitle}</AlertTitle>
          <AlertDescription className="space-y-1">
            <p className="break-words">
              {failureText(topUp.failure, submittedToken)}
            </p>
            {topUp.failure.kind === "topUp" &&
            topUp.failure.error.__kind__ === "callFailed" ? (
              <p>{T.callFailedNote}</p>
            ) : (
              <p>{T.failureNothingCredited}</p>
            )}
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
