import { Principal } from "@icp-sdk/core/principal";
import {
  Clock3,
  Gavel,
  Loader2,
  Scale,
  ShieldAlert,
  Trophy,
  Wallet,
} from "lucide-react";
import { type FormEvent, useMemo, useState } from "react";
import { toast } from "sonner";
import type { SeizedIsAuction } from "../../../declarations/v24";
import { useCountdown } from "../../../hooks/useCountdown";
import { useInternetIdentity } from "../../../hooks/useInternetIdentity";
import {
  useReserveConfig,
  useV24,
  useV24Health,
  useV24Tokens,
  useV24Valuation,
} from "../../../hooks/useV24";
import {
  useBidSeizedIsAuctionMutation,
  useSettleSeizedIsAuctionMutation,
  useV24SeizedIsAuctions,
  useV24SeizureStats,
} from "../../../hooks/useV24Auctions";
import { isLendingPhaseActive, phaseLabel } from "../../../hooks/useV24Loans";
import { useWalletBalance } from "../../../hooks/useWallet";
import { formatUnits, parseUnits, spendableWithFees } from "../../../lib/token";
import {
  type BidDepositAsset,
  NON_TTI_CORE_KEYS,
  V24_ASSETS,
  assetKindKey,
  usdE8ToAssetCeil,
} from "../../../lib/v24";
import { AmountSlider } from "../../AmountSlider";
import { Alert, AlertDescription, AlertTitle } from "../../ui/alert";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../../ui/card";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../ui/table";

const CARD_CLASS =
  "rounded-xl border border-gold bg-gradient-surface shadow-elevated";
const GOLD_BUTTON =
  "min-h-11 gap-2 rounded-lg border border-gold-strong bg-gradient-primary font-semibold text-primary-foreground shadow-gold transition-smooth hover:shadow-gold-lg hover:brightness-110 active:scale-[0.99] disabled:shadow-none";

function formatUsd(usdE8: bigint): string {
  return `$${formatUnits(usdE8, 8, 2)}`;
}

function formatIs(e8s: bigint): string {
  return `${formatUnits(e8s, 8, 4)} IS`;
}

function shortPrincipal(text: string): string {
  return text.length <= 13 ? text : `${text.slice(0, 5)}…${text.slice(-4)}`;
}

function optAssetKey(
  opt: [] | [Parameters<typeof assetKindKey>[0]],
): ReturnType<typeof assetKindKey> | null {
  const kind = opt[0];
  if (!kind) return null;
  return assetKindKey(kind);
}

function minBidUsdE8(auction: SeizedIsAuction): bigint {
  if (auction.highest_bid_usd_e8s <= 0n) return auction.min_price_usd_e8s;
  const next = auction.highest_bid_usd_e8s + 1n;
  return next > auction.min_price_usd_e8s ? next : auction.min_price_usd_e8s;
}

function SeizedBidForm({
  auction,
  paused,
}: {
  auction: SeizedIsAuction;
  paused: boolean;
}) {
  const { login, loginStatus, isAuthenticated } = useInternetIdentity();
  const { config, principal } = useV24();
  const { data: tokens = [] } = useV24Tokens();
  const { data: valuation } = useV24Valuation();
  const placeBid = useBidSeizedIsAuctionMutation();

  const [asset, setAsset] = useState<BidDepositAsset>("ckUSDC");
  const [amountText, setAmountText] = useState("");

  const meta = tokens.find((token) => token.assetKey === asset) ?? null;
  const decimals = meta?.decimals ?? V24_ASSETS[asset].decimals;
  const fee = meta?.fee ?? V24_ASSETS[asset].defaultFee;
  const rate = valuation?.ratesByAsset[asset] ?? null;
  const symbol = V24_ASSETS[asset].symbol;

  const account = useMemo(
    () => (principal ? { owner: principal, subaccount: undefined } : undefined),
    [principal],
  );
  const ledgerPrincipal = useMemo(() => {
    if (!config) return undefined;
    const ledgerId = config.canisters[V24_ASSETS[asset].canisterKey];
    if (!ledgerId) return undefined;
    try {
      return Principal.fromText(ledgerId);
    } catch {
      return undefined;
    }
  }, [config, asset]);
  const balance = useWalletBalance(ledgerPrincipal, account);

  const requiredUsd = minBidUsdE8(auction);
  const minAsset =
    rate !== null && rate > 0n
      ? usdE8ToAssetCeil(requiredUsd, rate, decimals)
      : null;
  const amount = parseUnits(amountText, decimals);
  const spendable =
    balance.data !== undefined
      ? spendableWithFees(balance.data, fee, 2)
      : undefined;
  const amountValid =
    amount !== null && amount > 0n && minAsset !== null && amount >= minAsset;
  const balanceValid =
    spendable !== undefined &&
    amount !== null &&
    amount > 0n &&
    amount <= spendable;
  const canSubmit =
    isAuthenticated &&
    !!principal &&
    !paused &&
    amountValid &&
    balanceValid &&
    !placeBid.isPending;

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit || amount === null) return;
    try {
      await placeBid.mutateAsync({
        auctionId: auction.id,
        asset,
        amount,
        fee,
      });
      toast.success(
        `Bid placed on seized-IS lot #${auction.id.toString()}: ${formatUnits(amount, decimals, 4)} ${symbol}. Outbid deposits return to your Refundable balance.`,
      );
      setAmountText("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="rounded-lg border border-gold/40 bg-muted/30 px-4 py-4">
        <p className="text-sm text-muted-foreground">
          Sign in with Internet Identity to bid on seized IS.
        </p>
        <Button
          type="button"
          className={`${GOLD_BUTTON} mt-3`}
          disabled={loginStatus === "logging-in"}
          onClick={() => void login()}
          data-ocid="auction.seized_is.sign_in_button"
        >
          {loginStatus === "logging-in" ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Wallet className="h-4 w-4" aria-hidden="true" />
          )}
          Sign in to bid
        </Button>
      </div>
    );
  }

  return (
    <form
      className="space-y-4 rounded-lg border border-border/70 p-4"
      onSubmit={(event) => void onSubmit(event)}
      data-ocid="auction.seized_is.bid_form"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline" className="border-gold text-primary">
          Non-TTI bids only
        </Badge>
        <span className="text-xs text-muted-foreground">
          Highest bid wins; previous leader is refunded to their Refundable
          balance.
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`seized-is-asset-${auction.id}`}>Bid asset</Label>
          <Select
            value={asset}
            onValueChange={(value) => {
              setAsset(value as BidDepositAsset);
              setAmountText("");
            }}
            disabled={placeBid.isPending}
          >
            <SelectTrigger
              id={`seized-is-asset-${auction.id}`}
              className="min-h-11"
              data-ocid="auction.seized_is.asset_select"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {NON_TTI_CORE_KEYS.map((key) => (
                <SelectItem key={key} value={key}>
                  {V24_ASSETS[key].symbol} · {V24_ASSETS[key].name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            TTI is permanently banned on seized-IS auctions.
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor={`seized-is-amount-${auction.id}`}>
            Bid amount ({symbol})
          </Label>
          <Input
            id={`seized-is-amount-${auction.id}`}
            inputMode="decimal"
            value={amountText}
            onChange={(event) => setAmountText(event.target.value)}
            placeholder="0.00"
            disabled={placeBid.isPending}
            data-ocid="auction.seized_is.amount_input"
          />
          <p className="text-xs text-muted-foreground">
            Minimum bid:{" "}
            {minAsset !== null
              ? `${formatUnits(minAsset, decimals, 6)} ${symbol}`
              : "rate unavailable — refresh oracle"}
            {spendable !== undefined
              ? ` · Wallet: ${formatUnits(balance.data ?? 0n, decimals, 4)} ${symbol}`
              : ""}
          </p>
        </div>
      </div>

      <AmountSlider
        valueText={amountText}
        onChangeText={setAmountText}
        decimals={decimals}
        min={minAsset ?? 0n}
        max={spendable}
        disabled={placeBid.isPending}
        label={`Seized-IS bid amount (${symbol})`}
        formatValue={(value) => `${formatUnits(value, decimals, 0)} ${symbol}`}
        ocid={`auction.seized_is.bid_slider.${auction.id.toString()}`}
      />

      {rate === null && (
        <p className="text-sm text-warning">
          The oracle price for {symbol} is unavailable. Refresh the oracle and
          try again.
        </p>
      )}
      {amountText.trim() !== "" &&
        amount !== null &&
        minAsset !== null &&
        amount < minAsset && (
          <p className="text-sm text-destructive">
            Bid is below the minimum of{" "}
            {`${formatUnits(minAsset, decimals, 6)} ${symbol}`}.
          </p>
        )}
      {balance.isError && (
        <p className="text-sm text-destructive">
          Could not read the {symbol} wallet balance.
        </p>
      )}

      <Button
        type="submit"
        className={GOLD_BUTTON}
        disabled={!canSubmit}
        data-ocid="auction.seized_is.bid_button"
      >
        {placeBid.isPending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Gavel className="h-4 w-4" aria-hidden="true" />
        )}
        Approve &amp; bid
      </Button>
    </form>
  );
}

function SeizedAuctionCard({
  auction,
  paused,
  connectedPrincipal,
}: {
  auction: SeizedIsAuction;
  paused: boolean;
  connectedPrincipal: string | null;
}) {
  const countdown = useCountdown(auction.closes_at_ns);
  const settle = useSettleSeizedIsAuctionMutation();
  const bidder = auction.highest_bidder[0] ?? null;
  const bidAssetKey = optAssetKey(auction.highest_bid_asset);
  const bidAssetMeta = bidAssetKey ? V24_ASSETS[bidAssetKey] : null;
  const closed = countdown.reached;
  const isLeader =
    bidder !== null &&
    connectedPrincipal !== null &&
    bidder.toText() === connectedPrincipal;

  const onSettle = async () => {
    try {
      await settle.mutateAsync(auction.id);
      toast.success(
        `Seized-IS lot #${auction.id.toString()} settled. Winning IS went to the highest bidder; unsold IS returned to ReserveFreeIS.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Card
      className={CARD_CLASS}
      data-ocid={`auction.seized_is.lot.${auction.id.toString()}`}
    >
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className={
              closed
                ? "border-warning/60 text-warning"
                : "border-gold text-primary"
            }
          >
            {closed ? "Awaiting settlement" : "Open"}
          </Badge>
          <Badge
            variant="outline"
            className="border-border text-muted-foreground"
          >
            Phase 3 · Credit
          </Badge>
          {isLeader && (
            <Badge
              variant="outline"
              className="border-emerald-500/50 text-emerald-500"
            >
              You are the highest bidder
            </Badge>
          )}
        </div>
        <CardTitle className="flex items-center gap-2 font-display text-2xl">
          <Trophy className="h-5 w-5 text-primary" aria-hidden="true" />
          Seized IS lot #{auction.id.toString()}
        </CardTitle>
        <CardDescription>
          ReserveFreeIS only. Bids must be in a non-TTI Core asset at or above
          95% of the recoverable IS value. The highest bid at close wins the
          whole lot.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <dl className="grid gap-4 border-y border-border/70 py-4 sm:grid-cols-4">
          <div className="min-w-0">
            <dt className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
              IS lot
            </dt>
            <dd
              className="mt-1 font-mono text-base tabular-nums"
              data-ocid="auction.seized_is.lot_is"
            >
              {formatIs(auction.amount_is_e8s)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
              Floor (≥95% V_IS)
            </dt>
            <dd
              className="mt-1 font-mono text-base tabular-nums"
              data-ocid="auction.seized_is.floor"
            >
              {formatUsd(auction.min_price_usd_e8s)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
              Highest bid
            </dt>
            <dd
              className="mt-1 font-mono text-base tabular-nums"
              data-ocid="auction.seized_is.highest_bid"
            >
              {bidder && bidAssetMeta
                ? `${formatUnits(auction.highest_bid_amount, bidAssetMeta.decimals, 4)} ${bidAssetMeta.symbol}`
                : "No bids yet"}
            </dd>
            {bidder && (
              <dd className="mt-0.5 font-mono text-xs text-muted-foreground">
                {shortPrincipal(bidder.toText())} ·{" "}
                {formatUsd(auction.highest_bid_usd_e8s)}
              </dd>
            )}
          </div>
          <div className="min-w-0">
            <dt className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
              Closes
            </dt>
            <dd
              className="mt-1 font-mono text-base tabular-nums"
              data-ocid="auction.seized_is.countdown"
            >
              {countdown.reached
                ? "Countdown ended"
                : `${countdown.days > 0 ? `${countdown.days}d ` : ""}${countdown.hours
                    .toString()
                    .padStart(2, "0")}:${countdown.minutes
                    .toString()
                    .padStart(2, "0")}:${countdown.seconds
                    .toString()
                    .padStart(2, "0")}`}
            </dd>
          </div>
        </dl>

        {!closed ? (
          <SeizedBidForm auction={auction} paused={paused} />
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Countdown ended. Settlement is permissionless: the highest bidder
              receives the IS, or unsold IS returns to ReserveFreeIS.
            </p>
            <Button
              type="button"
              className={GOLD_BUTTON}
              disabled={settle.isPending}
              onClick={() => void onSettle()}
              data-ocid="auction.seized_is.settle_button"
            >
              {settle.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Scale className="h-4 w-4" aria-hidden="true" />
              )}
              Settle seized-IS auction
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SeizedHistoryTable({ auctions }: { auctions: SeizedIsAuction[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border/70">
      <Table data-ocid="auction.seized_is.history.table">
        <TableHeader>
          <TableRow>
            <TableHead>Lot</TableHead>
            <TableHead className="text-end">IS lot</TableHead>
            <TableHead className="text-end">Floor</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Winner / bid</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {auctions.map((auction) => {
            const bidder = auction.highest_bidder[0] ?? null;
            const bidAssetKey = optAssetKey(auction.highest_bid_asset);
            const bidAssetMeta = bidAssetKey ? V24_ASSETS[bidAssetKey] : null;
            return (
              <TableRow key={auction.id.toString()}>
                <TableCell className="font-mono tabular-nums">
                  #{auction.id.toString()}
                </TableCell>
                <TableCell className="text-end font-mono tabular-nums">
                  {formatIs(auction.amount_is_e8s)}
                </TableCell>
                <TableCell className="text-end font-mono tabular-nums">
                  {formatUsd(auction.min_price_usd_e8s)}
                </TableCell>
                <TableCell>
                  <Badge
                    variant="outline"
                    className="border-border text-muted-foreground"
                  >
                    {"Settled" in auction.status ? "Settled" : "Cancelled"}
                  </Badge>
                </TableCell>
                <TableCell className="font-mono text-xs">
                  {bidder && bidAssetMeta
                    ? `${shortPrincipal(bidder.toText())} · ${formatUnits(
                        auction.highest_bid_amount,
                        bidAssetMeta.decimals,
                        4,
                      )} ${bidAssetMeta.symbol} (${formatUsd(auction.highest_bid_usd_e8s)})`
                    : "No bids — IS returned"}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

export function SeizedIsAuctionsSection() {
  const health = useV24Health();
  const reserve = useReserveConfig();
  const { principal } = useV24();
  const { data: auctions = [] } = useV24SeizedIsAuctions();
  const { data: seizureStats } = useV24SeizureStats();
  const phase = health.data?.dexConfig?.phase ?? health.data?.reserve?.phase;
  const config = reserve.data?.reserveConfig;
  const lendingEnabled = config?.lending_enabled ?? false;
  const paused = config?.paused ?? false;
  const active = isLendingPhaseActive(phase) || lendingEnabled;
  const connectedPrincipal = principal?.toText() ?? null;
  const freeIs = seizureStats?.reserve_free_is ?? 0n;

  const openLots = auctions
    .filter((auction) => "Open" in auction.status)
    .sort((a, b) => Number(b.id - a.id));
  const history = auctions
    .filter((auction) => !("Open" in auction.status))
    .sort((a, b) => Number(b.id - a.id));

  return (
    <section
      className="flex flex-col gap-5"
      data-ocid="auction.seized_is.section"
    >
      <header className="flex flex-col gap-2">
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-primary">
          Phase 3 · Credit
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-display text-3xl uppercase tracking-[0.2em]">
            Seized IS auctions
          </h2>
          <Badge variant="outline" className="border-gold text-primary">
            {phaseLabel(phase)}
          </Badge>
          <Badge
            variant="outline"
            className="border-border text-muted-foreground"
          >
            ReserveFreeIS: {formatIs(freeIs)}
          </Badge>
        </div>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Liquidity comes only from unencumbered ReserveFreeIS (expired
          defaults), never from BorrowerDefaultVault or LenderRecoveryVault.
          Bids are non-TTI Core assets at or above 95% of the recoverable IS
          value; the highest bid wins the whole lot.
        </p>
      </header>

      {!active && (
        <Alert data-ocid="auction.seized_is.phase_notice">
          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          <AlertTitle>Seized-IS auctions open in Phase 3 · Credit</AlertTitle>
          <AlertDescription>
            The protocol is in {phaseLabel(phase)}. Once lending is active,
            defaults create ReserveFreeIS and governance can open a seized-IS
            lot. Bids and settlement stay locked until then.
          </AlertDescription>
        </Alert>
      )}

      {active && openLots.length === 0 && (
        <Card className={CARD_CLASS} data-ocid="auction.seized_is.empty_state">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display text-xl">
              <Scale className="h-5 w-5 text-primary" aria-hidden="true" />
              No seized-IS auction is open
            </CardTitle>
            <CardDescription>
              ReserveFreeIS currently holds {formatIs(freeIs)}. Governance can
              open a seized-IS lot from the admin page once ReserveFreeIS is
              non-zero; defaults fund it with the 3% default fee and expired
              defaults.
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {openLots.map((auction) => (
        <SeizedAuctionCard
          key={auction.id.toString()}
          auction={auction}
          paused={paused}
          connectedPrincipal={connectedPrincipal}
        />
      ))}

      {history.length > 0 && (
        <Card className={CARD_CLASS} data-ocid="auction.seized_is.history">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display text-xl">
              <Clock3 className="h-5 w-5 text-primary" aria-hidden="true" />
              Seized-IS history
            </CardTitle>
          </CardHeader>
          <CardContent>
            <SeizedHistoryTable auctions={history} />
          </CardContent>
        </Card>
      )}

      <p className="text-xs leading-relaxed text-muted-foreground">
        Outbid deposits are credited to your Refundable balance in the returned
        TTI section below. TTI bids are rejected; the winner receives the IS
        directly, while the winning bid asset credits the Reserve and joins the
        conversion queue.
      </p>
    </section>
  );
}
