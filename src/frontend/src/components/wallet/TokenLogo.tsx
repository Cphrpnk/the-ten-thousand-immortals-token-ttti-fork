import { TokenLogoMark } from "../../lib/tokenLogos";
import { isIsToken, isTttiToken } from "../../lib/ttti-token";
import { cn } from "../../lib/utils";
import { FlatTokenIcon } from "../FlatTokenIcon";
import { payTokenForLedger } from "./valuation";

/** Round token logo: flat TTTI medallion for TTI/TTTI-T, gold soul emblem for IS, brand mark for core pay tokens. */
export function TokenLogo({
  canisterId,
  symbol,
  className,
}: {
  canisterId: string;
  symbol: string;
  className?: string;
}) {
  if (isTttiToken({ symbol })) {
    return <FlatTokenIcon className={cn("h-10 w-10", className)} alt="" />;
  }
  if (isIsToken({ symbol })) {
    return (
      <span
        className={cn(
          "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-gold-strong bg-gradient-to-br from-amber-500/25 via-primary/15 to-amber-900/30 font-display text-xs font-bold tracking-wider text-primary shadow-subtle",
          className,
        )}
        aria-hidden="true"
      >
        IS
      </span>
    );
  }
  const payToken = payTokenForLedger(canisterId);
  return (
    <span
      className={cn(
        "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-gold bg-muted text-primary",
        className,
      )}
      aria-hidden="true"
    >
      {payToken ? (
        <TokenLogoMark id={payToken} className="h-5 w-5" />
      ) : (
        <span className="font-mono text-xs">{symbol.slice(0, 2)}</span>
      )}
    </span>
  );
}
