import { useDict } from "../../i18n/core";
import { WALLET_TEXT } from "../../i18n/pages/wallet";
import { formatUnits } from "../../lib/token";

/** "included": fee taken from the typed amount; "onTop": fee added to it. */
export type SendFeeMode = "included" | "onTop";

export interface SendSplit {
  /** Amount passed to icrc1_transfer (what the recipient receives). */
  transfer: bigint;
  /** Amount leaving the sender's account (transfer + fee). */
  total: bigint;
}

/** Splits a typed amount; null when fees included and typed <= fee. */
export function sendSplit(
  typed: bigint,
  fee: bigint,
  mode: SendFeeMode,
): SendSplit | null {
  if (mode === "onTop") return { transfer: typed, total: typed + fee };
  if (typed <= fee) return null;
  return { transfer: typed - fee, total: typed };
}

interface FeeModeToggleProps {
  mode: SendFeeMode;
  onChange: (mode: SendFeeMode) => void;
  disabled?: boolean;
}

/** Two-option choice between fees included and fees on top. */
export function SendFeeModeToggle({
  mode,
  onChange,
  disabled,
}: FeeModeToggleProps) {
  const t = useDict(WALLET_TEXT);
  const options: Array<{ value: SendFeeMode; label: string }> = [
    { value: "included", label: t.feeIncluded },
    { value: "onTop", label: t.feeOnTop },
  ];
  return (
    <fieldset className="flex flex-col gap-1.5" disabled={disabled}>
      <legend className="mb-1.5 text-sm font-medium">{t.feeModeLabel}</legend>
      <div className="inline-flex w-full rounded-lg border border-border p-0.5">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={mode === option.value}
            onClick={() => onChange(option.value)}
            className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${
              mode === option.value
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
            data-ocid={`wallet.send.fee_mode.${option.value}.toggle`}
          >
            {option.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {mode === "included" ? t.feeIncludedHint : t.feeOnTopHint}
      </p>
    </fieldset>
  );
}

interface SummaryProps {
  typed: bigint;
  fee: bigint;
  mode: SendFeeMode;
  symbol: string;
  decimals: number;
}

/** Typed amount, fee, amount received and total debited before sending. */
export function SendFeeSummary({
  typed,
  fee,
  mode,
  symbol,
  decimals,
}: SummaryProps) {
  const t = useDict(WALLET_TEXT);
  const split = sendSplit(typed, fee, mode);
  const fmt = (value: bigint) => `${formatUnits(value, decimals, 0)} ${symbol}`;
  if (!split) {
    return (
      <p
        className="text-xs text-destructive"
        role="alert"
        data-ocid="wallet.send.fee_summary.error_state"
      >
        {t.errAmountBelowFee(formatUnits(fee, decimals, 0), symbol)}
      </p>
    );
  }
  const rows: Array<{ key: string; label: string; value: bigint }> = [
    { key: "typed", label: t.summaryTyped, value: typed },
    { key: "fee", label: t.summaryFee, value: fee },
    { key: "received", label: t.summaryReceived, value: split.transfer },
    { key: "total", label: t.summaryTotal, value: split.total },
  ];
  return (
    <dl
      className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-lg border border-border px-3 py-2 text-xs tabular-nums"
      data-ocid="wallet.send.fee_summary"
    >
      {rows.map((row) => (
        <div key={row.key} className="contents">
          <dt className="text-muted-foreground">{row.label}</dt>
          <dd
            className={`text-right font-mono ${row.key === "received" ? "font-semibold text-foreground" : ""}`}
            data-ocid={`wallet.send.fee_summary.${row.key}`}
          >
            {fmt(row.value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
