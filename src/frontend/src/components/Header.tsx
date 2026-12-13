import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeftRight,
  BookOpen,
  ChevronDown,
  Coins,
  Droplets,
  Gavel,
  History,
  Home,
  Landmark,
  LogIn,
  LogOut,
  Menu,
  Scale,
  ScrollText,
  ShieldCheck,
  Wallet,
  WalletCards,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useBuyFunnel } from "../hooks/useBuyFunnel";
import { useConnectedWallet } from "../hooks/useConnectedWallet";
import { useInternetIdentity } from "../hooks/useInternetIdentity";
import { useV24, useV24Health } from "../hooks/useV24";
import { LAYOUT_TEXT } from "../i18n/common/layout";
import { useDict } from "../i18n/core";
import { SETUP_TEXT } from "../i18n/pages/setup";
import { CurrencyPicker } from "./CurrencyPicker";
import { FlatTokenIcon } from "./FlatTokenIcon";
import { LanguagePicker } from "./LanguagePicker";
import { ThemeToggle } from "./ThemeToggle";
import { useWalletTerms } from "./acceptance";
import { TestIcpFaucetDialog } from "./faucet/TestIcpFaucetDialog";
import { BuyTttiButton } from "./funnel/BuyTttiButton";
import { Button } from "./ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "./ui/collapsible";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "./ui/sheet";

type LayoutText = (typeof LAYOUT_TEXT)["en"];

type LayoutLabelKey = {
  [K in keyof LayoutText]: LayoutText[K] extends string ? K : never;
}[keyof LayoutText];

interface NavItem {
  to: string;
  labelKey: LayoutLabelKey;
  icon: React.ComponentType<{ className?: string }>;
  ocid: string;
  exact?: boolean;
}

const SECONDARY_NAV: Array<NavItem> = [
  {
    to: "/pools",
    labelKey: "navPools",
    icon: Droplets,
    ocid: "header.pools_link",
  },
  {
    to: "/loans",
    labelKey: "navLoans",
    icon: Landmark,
    ocid: "header.loans_link",
  },
  {
    to: "/auction",
    labelKey: "navAuction",
    icon: Gavel,
    ocid: "header.auction_link",
  },
  {
    to: "/transfer",
    labelKey: "navTransfer",
    icon: ArrowLeftRight,
    ocid: "header.transfer_link",
  },
  {
    to: "/history",
    labelKey: "navHistory",
    icon: History,
    ocid: "header.history_link",
  },
];

const ADMIN_NAV: NavItem = {
  to: "/admin",
  labelKey: "navAdmin",
  icon: ShieldCheck,
  ocid: "header.admin_link",
};

const mobileLinkClass =
  "flex min-h-11 items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium text-muted-foreground transition-smooth hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[status=active]:bg-secondary data-[status=active]:text-primary";

const authButtonClass =
  "gap-2 border-border bg-transparent text-foreground transition-smooth hover:border-primary/50 hover:bg-secondary hover:text-foreground";

export function Header() {
  const { login, clear, loginStatus, loginError, identity } =
    useInternetIdentity();
  const { principal: walletPrincipal, disconnect: disconnectWallet } =
    useConnectedWallet();
  const { principal: v24Principal, config: v24Config } = useV24();
  const { data: v24Health } = useV24Health();
  const queryClient = useQueryClient();
  const { openSetup, startBuy } = useBuyFunnel();
  const { open: openWalletTerms } = useWalletTerms();
  const [menuOpen, setMenuOpen] = useState(false);
  const [faucetOpen, setFaucetOpen] = useState(false);
  const [walletMenuOpen, setWalletMenuOpen] = useState(false);
  const authAttemptedRef = useRef(false);
  const t = useDict(LAYOUT_TEXT);
  const setupText = useDict(SETUP_TEXT);

  const isAuthenticated = !!identity || !!walletPrincipal;
  const isLoggingIn = loginStatus === "logging-in";
  const govPrincipal = v24Health?.dex?.governance?.toText();
  const isAdmin = Boolean(
    v24Principal && govPrincipal && v24Principal.toText() === govPrincipal,
  );
  const navItems =
    isAdmin || v24Config?.isLocal
      ? [...SECONDARY_NAV, ADMIN_NAV]
      : SECONDARY_NAV;

  useEffect(() => {
    if (!authAttemptedRef.current) return;
    if (loginStatus === "success") {
      authAttemptedRef.current = false;
    } else if (loginStatus === "loginError") {
      authAttemptedRef.current = false;
      toast.error(loginError?.message || "Internet Identity sign-in failed.");
    }
  }, [loginStatus, loginError]);

  const handleAuth = () => {
    if (isAuthenticated) {
      void (async () => {
        await clear();
        if (walletPrincipal) {
          await disconnectWallet();
        }
        queryClient.clear();
      })();
    } else {
      authAttemptedRef.current = true;
      login();
    }
  };

  const authLabel = isLoggingIn
    ? t.signingIn
    : isAuthenticated
      ? t.signOut
      : t.signIn;
  const AuthIcon = isAuthenticated ? LogOut : LogIn;

  return (
    <header className="sticky top-0 z-50 border-b border-border bg-card/95 shadow-subtle backdrop-blur-md supports-[backdrop-filter]:bg-card/85">
      <div className="container mx-auto flex h-[4.5rem] items-center justify-between gap-2 px-4 sm:gap-4 md:h-20">
        <Link
          to="/"
          className="group flex shrink-0 items-center gap-2 rounded-md sm:gap-3 transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          data-ocid="header.link"
        >
          <FlatTokenIcon
            alt={t.tokenAlt}
            className="h-10 w-10 shrink-0 transition-transform duration-300 group-hover:scale-105 md:h-11 md:w-11"
          />
          <span className="min-w-0">
            <span className="text-imperial block truncate text-lg leading-none text-gradient-gold 2xl:hidden">
              TTI
            </span>
            <span className="text-imperial hidden truncate text-[0.95rem] leading-none text-gradient-gold 2xl:block">
              The Ten Thousand Immortals
            </span>
          </span>
        </Link>

        <nav
          aria-label={t.mainNav}
          className="hidden items-center gap-5 xl:flex"
        >
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              activeOptions={{ exact: item.exact ?? false }}
              className="text-sm font-medium text-muted-foreground transition-smooth hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[status=active]:text-primary"
              data-ocid={`desktop_${item.ocid}`}
            >
              {t[item.labelKey]}
            </Link>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <LanguagePicker className="hidden xl:flex" ocid="header.language" />
          <CurrencyPicker className="hidden xl:flex" ocid="header.currency" />
          <ThemeToggle className="hidden xl:flex" ocid="header.theme" />
          <Button
            type="button"
            onClick={handleAuth}
            disabled={isLoggingIn}
            variant="outline"
            size="sm"
            className={`${authButtonClass} hidden h-9 xl:inline-flex`}
            data-ocid="header.auth_button"
          >
            <AuthIcon className="h-4 w-4" />
            <span>{authLabel}</span>
          </Button>
          <BuyTttiButton
            size="sm"
            className="px-3 sm:px-4"
            ocid="header.buy_ttti_button"
            auctionWhenMintEnded
            auctionOcid="header.auction_button"
          />
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t.openMenu}
                className="h-11 w-11 text-foreground transition-smooth hover:bg-secondary hover:text-primary"
                data-ocid="header.menu_button"
              >
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent
              side="right"
              className="w-80 border-l border-border bg-card"
              data-ocid="header.sheet"
            >
              <SheetHeader className="border-b border-border pb-4">
                <SheetTitle className="flex items-center gap-3">
                  <FlatTokenIcon className="h-9 w-9" />
                  <span className="text-imperial text-sm leading-tight text-gradient-gold">
                    The Ten Thousand Immortals
                  </span>
                </SheetTitle>
              </SheetHeader>
              <nav
                className="flex flex-col gap-1 px-4 pt-5"
                aria-label={t.mobileNav}
              >
                <SheetClose asChild>
                  <Link
                    to="/"
                    className={mobileLinkClass}
                    data-ocid="mobile_header.home_link"
                  >
                    <Home className="h-4 w-4" />
                    {t.navHome}
                  </Link>
                </SheetClose>
                <Collapsible
                  open={walletMenuOpen}
                  onOpenChange={setWalletMenuOpen}
                >
                  <CollapsibleTrigger asChild>
                    <button
                      type="button"
                      aria-label={t.toggleWalletMenu}
                      className={`${mobileLinkClass} w-full text-left`}
                      data-ocid="header.mobile_wallet_menu_toggle"
                    >
                      <Wallet className="h-4 w-4" />
                      <span className="flex-1">{t.navWallet}</span>
                      <ChevronDown
                        className={`h-4 w-4 transition-transform duration-200 ${walletMenuOpen ? "rotate-180" : ""}`}
                      />
                    </button>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="ml-4 mt-1 flex flex-col gap-1 border-l border-border pl-2">
                    <SheetClose asChild>
                      <Link
                        to="/wallet"
                        className={mobileLinkClass}
                        data-ocid="mobile_header.wallet_link"
                      >
                        <Wallet className="h-4 w-4" />
                        {t.navMyWallet}
                      </Link>
                    </SheetClose>
                    <SheetClose asChild>
                      <Link
                        to="/guarantee"
                        className={mobileLinkClass}
                        data-ocid="mobile_header.manage_reserve_link"
                      >
                        <Scale className="h-4 w-4" />
                        {t.navManageReserve}
                      </Link>
                    </SheetClose>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        openSetup();
                      }}
                      className={`${mobileLinkClass} w-full text-left`}
                      data-ocid="header.mobile_setup_wallet_button"
                    >
                      <WalletCards className="h-4 w-4" />
                      {t.setupWallet}
                    </button>
                  </CollapsibleContent>
                </Collapsible>
                {v24Config?.testIcpFaucet && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setFaucetOpen(true);
                    }}
                    className={`${mobileLinkClass} w-full text-left`}
                    data-ocid="header.mobile_faucet_button"
                  >
                    <Droplets className="h-4 w-4" />
                    {t.navFaucet}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    startBuy();
                  }}
                  className={`${mobileLinkClass} w-full text-left`}
                  data-ocid="header.mobile_buy_ttti_button"
                >
                  <Coins className="h-4 w-4" />
                  {setupText.buyTtti}
                </button>
                {navItems.map((item) => (
                  <SheetClose asChild key={item.to}>
                    <Link
                      to={item.to}
                      activeOptions={{ exact: item.exact ?? false }}
                      className={mobileLinkClass}
                      data-ocid={`mobile_${item.ocid}`}
                    >
                      <item.icon className="h-4 w-4" />
                      {t[item.labelKey]}
                    </Link>
                  </SheetClose>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    openWalletTerms();
                  }}
                  className={`${mobileLinkClass} w-full text-left`}
                  data-ocid="header.mobile_wallet_terms_button"
                >
                  <ScrollText className="h-4 w-4" />
                  {t.navWalletTerms}
                </button>
              </nav>
              <div className="mt-auto flex flex-col gap-3 border-t border-border p-4">
                <div className="flex items-center gap-1 self-start">
                  <LanguagePicker
                    buttonClassName="h-11 min-w-11 px-3"
                    ocid="header.mobile_language"
                  />
                  <CurrencyPicker
                    buttonClassName="h-11 min-w-11 px-3"
                    ocid="header.mobile_currency"
                  />
                  <ThemeToggle
                    buttonClassName="h-11 min-w-11 px-3"
                    ocid="header.mobile_theme"
                  />
                </div>
                <Button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void handleAuth();
                  }}
                  disabled={isLoggingIn}
                  variant="outline"
                  className={`${authButtonClass} h-11 w-full`}
                  data-ocid="header.mobile_auth_button"
                >
                  <AuthIcon className="h-4 w-4" />
                  <span>{authLabel}</span>
                </Button>
                <SheetClose asChild>
                  <Link
                    to="/white-paper"
                    className={mobileLinkClass}
                    data-ocid="mobile_header.white_paper_link"
                  >
                    <BookOpen className="h-4 w-4" />
                    {t.navWhitePaper}
                  </Link>
                </SheetClose>
              </div>
            </SheetContent>
          </Sheet>
          <TestIcpFaucetDialog open={faucetOpen} onOpenChange={setFaucetOpen} />
        </div>
      </div>
    </header>
  );
}
