import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect } from "react";
import { SITE_TEXT } from "../i18n/common/site";
import { useDict, useLanguage } from "../i18n/core";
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

/** Browser chrome colour per mode; matches the page background token. */
const THEME_COLOR = { dark: "#0f0d0a", light: "#f6f1e6" } as const;

type ThemeChoice = "light" | "dark" | "system";

/** Keeps the theme-color meta consistent with the active mode. */
export function ThemeColorSync() {
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) return;
    meta.setAttribute(
      "content",
      resolvedTheme === "light" ? THEME_COLOR.light : THEME_COLOR.dark,
    );
  }, [resolvedTheme]);

  return null;
}

interface ThemeToggleProps {
  /** Layout classes for the trigger wrapper (e.g. responsive visibility). */
  className?: string;
  /** Size classes for the trigger button. */
  buttonClassName?: string;
  /** data-ocid prefix, e.g. "header.theme" or "header.mobile_theme". */
  ocid: string;
}

/**
 * Compact light / dark / system submenu. "System" follows the browser
 * color-scheme preference; the explicit choice is remembered (ttti.theme).
 */
export function ThemeToggle({
  className = "",
  buttonClassName = "h-9 px-1.5",
  ocid,
}: ThemeToggleProps) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const { lang } = useLanguage();
  const t = useDict(SITE_TEXT);

  const current: ThemeChoice =
    theme === "light" || theme === "dark" ? theme : "system";
  const labels: Record<ThemeChoice, string> = {
    light: t.themeLight,
    dark: t.themeDark,
    system: t.themeSystem,
  };
  const TriggerIcon = resolvedTheme === "light" ? Sun : Moon;

  return (
    <div className={`flex items-center ${className}`}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`${t.themePicker}: ${labels[current]}`}
            title={t.themeTooltip}
            className={`${buttonClassName} gap-1 text-xs font-semibold text-muted-foreground transition-smooth hover:bg-secondary hover:text-foreground data-[state=open]:text-primary`}
            data-ocid={`${ocid}.toggle`}
          >
            <TriggerIcon aria-hidden="true" className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" data-ocid={`${ocid}.dropdown_menu`}>
          <DropdownMenuLabel
            lang={lang}
            className="max-w-56 text-xs font-normal text-muted-foreground"
          >
            {t.themeTooltip}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuRadioGroup value={current}>
            <DropdownMenuRadioItem
              value="light"
              onSelect={() => setTheme("light")}
              className="gap-2 text-sm"
              data-ocid={`${ocid}.light_button`}
            >
              <Sun aria-hidden="true" className="h-3.5 w-3.5" />
              {t.themeLight}
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem
              value="dark"
              onSelect={() => setTheme("dark")}
              className="gap-2 text-sm"
              data-ocid={`${ocid}.dark_button`}
            >
              <Moon aria-hidden="true" className="h-3.5 w-3.5" />
              {t.themeDark}
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem
              value="system"
              onSelect={() => setTheme("system")}
              className="gap-2 text-sm"
              data-ocid={`${ocid}.system_button`}
            >
              <Monitor aria-hidden="true" className="h-3.5 w-3.5" />
              {t.themeSystem}
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
