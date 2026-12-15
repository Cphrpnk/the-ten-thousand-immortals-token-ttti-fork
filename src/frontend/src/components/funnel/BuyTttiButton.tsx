import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useBuyFunnel } from "../../hooks/useBuyFunnel";
import { useReserveConfig } from "../../hooks/useV24";
import { LAYOUT_TEXT } from "../../i18n/common/layout";
import { useDict } from "../../i18n/core";
import { SETUP_TEXT } from "../../i18n/pages/setup";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";

export type BuyTttiButtonSize = "sm" | "default" | "lg";
export type BuyTttiButtonVariant = "primary" | "outline";

export interface BuyTttiButtonProps {
  size?: BuyTttiButtonSize;
  variant?: BuyTttiButtonVariant;
  className?: string;
  /** Show the trailing arrow icon. */
  showIcon?: boolean;
  /** data-ocid marker; defaults to "buy_ttti.primary_button". */
  ocid?: string;
  /** Extra side effect run before the funnel starts (e.g. close a menu). */
  onClick?: () => void;
  /** Once the mint is over, render an Auction link to /auction instead. */
  auctionWhenMintEnded?: boolean;
  /** data-ocid marker used for the Auction link. */
  auctionOcid?: string;
}

const variantClass: Record<BuyTttiButtonVariant, string> = {
  primary:
    "border border-gold-strong bg-gradient-primary text-primary-foreground shadow-gold hover:shadow-gold-lg hover:brightness-110",
  outline:
    "border border-gold bg-transparent text-foreground hover:border-gold-strong hover:bg-primary/10 hover:text-foreground",
};

const sizeClass: Record<BuyTttiButtonSize, string> = {
  sm: "h-9 px-4 text-sm",
  default: "h-11 px-6 text-sm",
  lg: "h-12 px-8 text-base",
};

export function BuyTttiButton({
  size = "default",
  variant = "primary",
  className,
  showIcon = false,
  ocid = "buy_ttti.primary_button",
  onClick,
  auctionWhenMintEnded = false,
  auctionOcid = "buy_ttti.auction_link",
}: BuyTttiButtonProps) {
  const { startBuy } = useBuyFunnel();
  const { data: reserveData } = useReserveConfig();
  const t = useDict(SETUP_TEXT);
  const layoutText = useDict(LAYOUT_TEXT);

  const classes = cn(
    "group gap-2 rounded-md font-semibold tracking-wide transition-smooth active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    variantClass[variant],
    sizeClass[size],
    className,
  );
  const icon = showIcon && (
    <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
  );

  // The mint has ended only when the primary mint actually closes (remaining
  // supply below MIN_MINT) — not merely because governance advanced the phase.
  const mintEnded = Boolean(reserveData?.reserveConfig.primary_mint_closed);

  if (auctionWhenMintEnded && mintEnded) {
    return (
      <Button asChild className={classes}>
        <Link to="/auction" onClick={() => onClick?.()} data-ocid={auctionOcid}>
          <span>{layoutText.navAuction}</span>
          {icon}
        </Link>
      </Button>
    );
  }

  return (
    <Button
      type="button"
      onClick={() => {
        onClick?.();
        startBuy();
      }}
      className={classes}
      data-ocid={ocid}
    >
      <span>{t.buyTtti}</span>
      {icon}
    </Button>
  );
}
