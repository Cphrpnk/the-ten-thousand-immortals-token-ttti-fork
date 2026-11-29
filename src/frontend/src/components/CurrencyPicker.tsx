import { Coins } from "lucide-react";
import { SITE_TEXT } from "../i18n/common/site";
import { CURRENCIES, useCurrency, useDict, useLanguage } from "../i18n/core";
import { Button } from "./ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";

interface CurrencyPickerProps {
  /** Layout classes for the trigger wrapper (e.g. responsive visibility). */
  className?: string;
  /** Size classes for the trigger button. */
  buttonClassName?: string;
  /** data-ocid prefix, e.g. "header.currency" or "header.mobile_currency". */
  ocid: string;
}

/**
 * Compact currency submenu: the trigger shows the selected currency code; the
 * menu lists the 12 supported currencies. Applies instantly and remembers the
 * visitor's choice. It only changes the equivalents shown next to crypto
 * amounts, never amounts fixed in USD by the protocol.
 */
export function CurrencyPicker({
  className = "",
  buttonClassName = "h-9 px-1.5",
  ocid,
}: CurrencyPickerProps) {
  const { currency, setCurrency } = useCurrency();
  const { lang } = useLanguage();
  const t = useDict(SITE_TEXT);

  return (
    <div className={`flex items-center ${className}`}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`${t.currencyPicker}: ${currency}`}
            title={t.currencyTooltip}
            className={`${buttonClassName} gap-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground transition-smooth hover:bg-secondary hover:text-foreground data-[state=open]:text-primary`}
            data-ocid={`${ocid}.toggle`}
          >
            <Coins aria-hidden="true" className="h-3.5 w-3.5" />
            <span>{currency}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" data-ocid={`${ocid}.dropdown_menu`}>
          <DropdownMenuLabel
            lang={lang}
            className="max-w-56 text-xs font-normal text-muted-foreground"
          >
            {t.currencyTooltip}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuRadioGroup value={currency}>
            {CURRENCIES.map((code) => (
              <DropdownMenuRadioItem
                key={code}
                value={code}
                onSelect={() => setCurrency(code)}
                className="text-sm tabular-nums"
                data-ocid={`${ocid}.${code.toLowerCase()}_button`}
              >
                {code}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
