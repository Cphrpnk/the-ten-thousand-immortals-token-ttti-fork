import type { Erc20Token } from "../../backend";
import { useDict } from "../../i18n/core/dict";
import { BUY_ERC20_TEXT } from "../../i18n/pages/buy";
import { ERC20_TOKENS, erc20Descriptor } from "../../lib/erc20";

interface Erc20TokenPickerProps {
  value: Erc20Token;
  onChange: (token: Erc20Token) => void;
  name: string;
  ocidPrefix: string;
  disabled?: boolean;
}

const OPTION_CLASS =
  "flex min-h-12 cursor-pointer flex-col items-center justify-center rounded-lg border border-border bg-background/60 px-2 py-2 text-center transition-smooth hover:border-gold peer-checked:border-gold-strong peer-checked:bg-primary/15 peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background peer-disabled:cursor-not-allowed peer-disabled:opacity-50";

/** Radio choice between USDT, USDC and native ETH. */
export function Erc20TokenPicker({
  value,
  onChange,
  name,
  ocidPrefix,
  disabled = false,
}: Erc20TokenPickerProps) {
  const t = useDict(BUY_ERC20_TEXT);
  return (
    <fieldset
      className="grid grid-cols-3 gap-1.5"
      disabled={disabled}
      data-ocid={`${ocidPrefix}.token.select`}
    >
      <legend className="mb-2 text-sm text-muted-foreground">
        {t.pickToken}
      </legend>
      {ERC20_TOKENS.map((token) => {
        const { ethSymbol } = erc20Descriptor(token);
        const checked = value === token;
        return (
          <label key={token} className="relative block min-w-0">
            <input
              type="radio"
              name={name}
              value={token}
              checked={checked}
              onChange={() => onChange(token)}
              className="peer sr-only"
              data-ocid={`${ocidPrefix}.token.radio.${token}`}
            />
            <span className={OPTION_CLASS}>
              <span
                className={
                  checked
                    ? "font-mono text-sm font-semibold text-primary"
                    : "font-mono text-sm font-semibold text-foreground"
                }
              >
                {ethSymbol}
              </span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
