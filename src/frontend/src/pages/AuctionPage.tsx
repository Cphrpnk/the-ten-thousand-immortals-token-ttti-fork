import { Principal } from "@icp-sdk/core/principal";
import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock3,
  Gavel,
  Loader2,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  Trophy,
  Wallet,
} from "lucide-react";
import { type FormEvent, useMemo, useState } from "react";
import { toast } from "sonner";
import { AmountSlider } from "../components/AmountSlider";
import { SeizedIsAuctionsSection } from "../components/auction/v24/SeizedIsAuctionsSection";
import { Alert, AlertDescription, AlertTitle } from "../components/ui/alert";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { Skeleton } from "../components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import type {
  AuctionStatusView,
  ProtocolPhase,
  SealedBid,
} from "../declarations/v24";
import { useCountdown } from "../hooks/useCountdown";
import { useInternetIdentity } from "../hooks/useInternetIdentity";
import {
  useReserveConfig,
  useV24,
  useV24Health,
  useV24Tokens,
  useV24Valuation,
} from "../hooks/useV24";
import {
  useClaimAuctionRefundMutation,
  useOpenReturnedTtiAuctionMutation,
  usePlaceSealedBidMutation,
  useSettleAuctionMutation,
  useV24Auctions,
  useV24Claimables,
} from "../hooks/useV24Auctions";
import { useWalletBalance } from "../hooks/useWallet";
import { formatUnits, parseUnits, unitsInputValue } from "../lib/token";
import {
  type BidDepositAsset,
  type BidOutcome,
  MAX_BIDS_PER_PRINCIPAL,
  MIN_SEALED_BID_TTI_E8S,
  NON_TTI_CORE_KEYS,
  TTI_AUCTION_RESERVE_FLOOR_USD_E8S,
  V24_ASSETS,
  auctionStatusLabel,
  bidOutcome,
  bidValueUsdE8,
  bidsFor,
  isAuctionAwaitingSettlement,
  isAuctionOpen,
  isAuctionPhaseActive,
  isAuctionSettled,
  requiredBidDepositUsdE8,
  suggestedBidDeposit,
  totalLotE8s,
  usdE8ToAssetCeil,
} from "../lib/v24";

const CARD_CLASS =
  "rounded-xl border border-gold bg-gradient-surface shadow-elevated";
const GOLD_BUTTON =
  "min-h-11 gap-2 rounded-lg border border-gold-strong bg-gradient-primary font-semibold text-primary-foreground shadow-gold transition-smooth hover:shadow-gold-lg hover:brightness-110 active:scale-[0.99] disabled:shadow-none";

function formatUsd(usdE8: bigint): string {
  return `$${formatUnits(usdE8, 8, 2)}`;
}

function formatTti(e8s: bigint): string {
  return `${formatUnits(e8s, 8, 4)} TTI`;
}

function formatDateTime(ns: bigint): string {
  const ms = Number(ns / 1_000_000n);
  if (!Number.isFinite(ms)) return "—";
  return new Date(ms).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function shortPrincipal(text: string): string {
  return text.length <= 13 ? text : `${text.slice(0, 5)}…${text.slice(-4)}`;
}

function phaseLabel(phase: ProtocolPhase | undefined): string {
  if (!phase) return "Unknown phase";
  if ("Phase1Launch" in phase) return "Phase 1 · Launch";
  if ("Phase2Auctions" in phase) return "Phase 2 · Auctions";
  if ("Phase3Credit" in phase) return "Phase 3 · Credit";
  if ("Phase4YieldAssets" in phase) return "Phase 4 · Yield assets";
  if ("PhaseEMachines" in phase) return "Phase E · Machines";
  return "Unknown phase";
}

function outcomeLabel(outcome: BidOutcome): string {
  switch (outcome) {
    case "sealed":
      return "Sealed";
    case "awaiting-settlement":
      return "Awaiting settlement";
    case "won":
      return "Won";
    case "not-filled":
      return "Not filled";
  }
}

function outcomeTone(outcome: BidOutcome): string {
  switch (outcome) {
    case "won":
      return "border-emerald-500/50 text-emerald-500";
    case "not-filled":
      return "border-border text-muted-foreground";
    default:
      return "border-gold text-primary";
  }
}

function statusTone(auction: AuctionStatusView): string {
  if (isAuctionSettled(auction)) return "border-border text-muted-foreground";
  if (isAuctionAwaitingSettlement(auction))
    return "border-warning/60 text-warning";
  return "border-gold text-primary";
}

function Stat({
  label,
  value,
  ocid,
}: {
  label: string;
  value: React.ReactNode;
  ocid?: string;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </dt>
      <dd
        className="mt-1 truncate font-mono text-base tabular-nums text-foreground"
        data-ocid={ocid}
      >
        {value}
      </dd>
    </div>
  );
}

function BidStatusBadge({ outcome }: { outcome: BidOutcome }) {
  return (
    <Badge variant="outline" className={outcomeTone(outcome)}>
      {outcomeLabel(outcome)}
    </Badge>
  );
}

function PublishedBidTable({ auction }: { auction: AuctionStatusView }) {
  return (
    <div className="overflow-x-auto">
      <Table data-ocid={`auction.history.bids.${auction.id.toString()}`}>
        <TableHeader>
          <TableRow>
            <TableHead>Bidder</TableHead>
            <TableHead className="text-end">Quantity</TableHead>
            <TableHead className="text-end">Price</TableHead>
            <TableHead className="text-end">Deposit</TableHead>
            <TableHead>Outcome</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {auction.visible_bids.map((bid) => {
            const meta = V24_ASSETS[assetKey(bid)];
            return (
              <TableRow key={bid.bid_id.toString()}>
                <TableCell
                  className="font-mono text-xs"
                  title={bid.bidder.toText()}
                >
                  {shortPrincipal(bid.bidder.toText())}
                </TableCell>
                <TableCell className="text-end font-mono tabular-nums">
                  {formatUnits(bid.qty_tti_e8s, 8, 4)}
                </TableCell>
                <TableCell className="text-end font-mono tabular-nums">
                  {formatUsd(bid.price_usd_e8s)}
                </TableCell>
                <TableCell className="text-end font-mono tabular-nums">
                  {formatUnits(bid.deposit_amount, meta.decimals, 4)}{" "}
                  {meta.symbol}
                </TableCell>
                <TableCell>
                  <BidStatusBadge outcome={bidOutcome(bid, auction)} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function assetKey(bid: SealedBid): BidDepositAsset {
  const kind = bid.deposit_asset;
  if ("CkBtc" in kind) return "ckBTC";
  if ("CkEth" in kind) return "ckETH";
  if ("CkUsdc" in kind) return "ckUSDC";
  if ("CkUsdt" in kind) return "ckUSDT";
  return "ICP";
}

function RefundsCard({ principalText }: { principalText: string | null }) {
  const { principal } = useV24();
  const claimables = useV24Claimables(principal);
  const claim = useClaimAuctionRefundMutation();
  const rows = claimables.filter((entry) => entry.amount > 0n);

  if (!principal || rows.length === 0) return null;

  const onClaim = async (asset: BidDepositAsset) => {
    try {
      const amount = await claim.mutateAsync(asset);
      toast.success(
        `Claimed ${formatUnits(amount, V24_ASSETS[asset].decimals, 4)} ${V24_ASSETS[asset].symbol}.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Card className={CARD_CLASS} data-ocid="auction.refunds">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-display text-xl">
          <Wallet className="h-5 w-5 text-primary" aria-hidden="true" />
          Refundable balance
        </CardTitle>
        <CardDescription>
          Losing bids, the 1% deposit buffer and any excess are credited here
          after settlement. Claiming an asset withdraws the full refundable
          balance for {principalText ? "your account" : "the signed-in account"}
          .
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {rows.map((entry) => (
          <div
            key={entry.assetKey}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 px-4 py-3"
            data-ocid={`auction.refunds.item.${entry.assetKey}`}
          >
            <div>
              <p className="font-medium">{V24_ASSETS[entry.assetKey].name}</p>
              <p className="font-mono text-sm tabular-nums text-muted-foreground">
                {formatUnits(
                  entry.amount,
                  V24_ASSETS[entry.assetKey].decimals,
                  4,
                )}{" "}
                {V24_ASSETS[entry.assetKey].symbol}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              className="min-h-10 border-gold"
              disabled={claim.isPending}
              onClick={() => void onClaim(entry.assetKey)}
              data-ocid={`auction.refunds.claim.${entry.assetKey}`}
            >
              {claim.isPending && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              Claim
            </Button>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function MyBidsCard({
  auctions,
  principalText,
}: {
  auctions: AuctionStatusView[];
  principalText: string | null;
}) {
  if (!principalText) return null;
  const rows = auctions
    .flatMap((auction) =>
      bidsFor(auction, principalText).map((bid) => ({ auction, bid })),
    )
    .sort((a, b) =>
      a.bid.created_at_ns < b.bid.created_at_ns
        ? 1
        : a.bid.created_at_ns > b.bid.created_at_ns
          ? -1
          : 0,
    );

  if (rows.length === 0) return null;

  return (
    <Card className={CARD_CLASS} data-ocid="auction.my_bids">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-display text-xl">
          <LockKeyhole className="h-5 w-5 text-primary" aria-hidden="true" />
          Your sealed bids
        </CardTitle>
        <CardDescription>
          Other bidders cannot see your quantity or price until the lot closes.
          Bids are firm while a lot is open.
        </CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Lot</TableHead>
              <TableHead className="text-end">Quantity</TableHead>
              <TableHead className="text-end">Price</TableHead>
              <TableHead className="text-end">Deposit</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Placed</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(({ auction, bid }) => {
              const meta = V24_ASSETS[assetKey(bid)];
              return (
                <TableRow
                  key={`${auction.id.toString()}-${bid.bid_id.toString()}`}
                  data-ocid={`auction.my_bids.item.${auction.id.toString()}.${bid.bid_id.toString()}`}
                >
                  <TableCell className="font-mono tabular-nums">
                    #{auction.id.toString()}
                  </TableCell>
                  <TableCell className="text-end font-mono tabular-nums">
                    {formatUnits(bid.qty_tti_e8s, 8, 4)}
                  </TableCell>
                  <TableCell className="text-end font-mono tabular-nums">
                    {formatUsd(bid.price_usd_e8s)}
                  </TableCell>
                  <TableCell className="text-end font-mono tabular-nums">
                    {formatUnits(bid.deposit_amount, meta.decimals, 4)}{" "}
                    {meta.symbol}
                  </TableCell>
                  <TableCell>
                    <BidStatusBadge outcome={bidOutcome(bid, auction)} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {formatDateTime(bid.created_at_ns)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function SettlementCard({ auction }: { auction: AuctionStatusView }) {
  const settle = useSettleAuctionMutation();
  const countdown = useCountdown(auction.closes_at_ns);
  const total = totalLotE8s(auction);

  const onSettle = async () => {
    try {
      const winners = await settle.mutateAsync(auction.id);
      toast.success(
        `Lot #${auction.id.toString()} settled: ${winners.toString()} winning bid${winners === 1n ? "" : "s"}.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Card className={CARD_CLASS} data-ocid="auction.settlement">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className={statusTone(auction)}>
            {auctionStatusLabel(auction.status)}
          </Badge>
          <Badge variant="outline" className="border-gold text-primary">
            Permissionless
          </Badge>
        </div>
        <CardTitle className="flex items-center gap-2 font-display text-2xl">
          <Clock3 className="h-5 w-5 text-primary" aria-hidden="true" />
          Lot #{auction.id.toString()} is closed
        </CardTitle>
        <CardDescription>
          The countdown has ended. Settlement publishes every bid and returns
          losing deposits to the refundable balance. Anyone can settle.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <dl className="grid gap-4 border-y border-border/70 py-4 sm:grid-cols-3">
          <Stat
            label="Lot"
            value={formatTti(total)}
            ocid="auction.settlement.lot"
          />
          <Stat
            label="Bids"
            value={auction.bids_count.toString()}
            ocid="auction.settlement.bids"
          />
          <Stat
            label="Closed"
            value={formatDateTime(auction.closes_at_ns)}
            ocid="auction.settlement.closed_at"
          />
        </dl>
        {!countdown.reached && (
          <p className="text-sm text-warning">
            Settlement unlocks when the countdown reaches zero.
          </p>
        )}
        <Button
          type="button"
          className={GOLD_BUTTON}
          disabled={settle.isPending || !countdown.reached}
          onClick={() => void onSettle()}
          data-ocid="auction.settlement.settle_button"
        >
          {settle.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Trophy className="h-4 w-4" aria-hidden="true" />
          )}
          Settle auction
        </Button>
      </CardContent>
    </Card>
  );
}

function SealedBidForm({
  auction,
  phaseActive,
  paused,
}: {
  auction: AuctionStatusView;
  phaseActive: boolean;
  paused: boolean;
}) {
  const { login, loginStatus, isAuthenticated } = useInternetIdentity();
  const { config, principal } = useV24();
  const { data: tokens = [] } = useV24Tokens();
  const { data: valuation } = useV24Valuation();
  const placeBid = usePlaceSealedBidMutation();

  const [asset, setAsset] = useState<BidDepositAsset>("ckUSDC");
  const [qtyText, setQtyText] = useState("");
  const [priceText, setPriceText] = useState("10000");
  const [depositOverride, setDepositOverride] = useState<string | null>(null);

  const totalLot = totalLotE8s(auction);
  const blockSale = totalLot < MIN_SEALED_BID_TTI_E8S;
  const myBids = principal ? bidsFor(auction, principal.toText()) : [];
  const capReached = myBids.length >= Number(MAX_BIDS_PER_PRINCIPAL);

  const meta = tokens.find((token) => token.assetKey === asset) ?? null;
  const decimals = meta?.decimals ?? V24_ASSETS[asset].decimals;
  const fee = meta?.fee ?? V24_ASSETS[asset].defaultFee;
  const rate = valuation?.ratesByAsset[asset] ?? null;
  const marketTti = valuation?.ratesByAsset.TTI ?? null;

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

  const qty = blockSale ? totalLot : parseUnits(qtyText, 8);
  const price = parseUnits(priceText, 8);
  const bidValue =
    qty !== null && price !== null ? bidValueUsdE8(price, qty) : 0n;
  const requiredUsd =
    qty !== null && price !== null ? requiredBidDepositUsdE8(price, qty) : 0n;
  const requiredAsset =
    rate !== null && requiredUsd > 0n
      ? usdE8ToAssetCeil(requiredUsd, rate, decimals)
      : null;
  const suggested =
    rate !== null && qty !== null && price !== null
      ? suggestedBidDeposit(price, qty, rate, decimals)
      : null;
  const autoDeposit =
    suggested !== null ? unitsInputValue(suggested, decimals) : "";
  const depositValue = depositOverride ?? autoDeposit;
  const deposit = parseUnits(depositValue, decimals);

  const qtyValid =
    qty !== null &&
    qty > 0n &&
    qty <= totalLot &&
    (blockSale || qty >= MIN_SEALED_BID_TTI_E8S);
  const priceValid = price !== null && price > 0n;
  const depositValid =
    deposit !== null && requiredAsset !== null && deposit >= requiredAsset;
  const balanceKnown = balance.data !== undefined;
  const sufficientBalance =
    balanceKnown &&
    deposit !== null &&
    balance.data !== undefined &&
    balance.data >= deposit + fee * 2n;
  const belowFloor =
    price !== null && price < TTI_AUCTION_RESERVE_FLOOR_USD_E8S;

  const canSubmit =
    !!principal &&
    isAuthenticated &&
    phaseActive &&
    !paused &&
    !capReached &&
    qtyValid &&
    priceValid &&
    depositValid &&
    !!sufficientBalance &&
    !placeBid.isPending;

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit || qty === null || price === null || deposit === null) {
      return;
    }
    try {
      const bidId = await placeBid.mutateAsync({
        auctionId: auction.id,
        qtyTtiE8s: qty,
        priceUsdE8s: price,
        depositAsset: asset,
        depositAmount: deposit,
        fee,
      });
      toast.success(
        `Sealed bid #${bidId.toString()} placed. Your quantity and price stay hidden until the lot closes.`,
      );
      setQtyText(blockSale ? unitsInputValue(totalLot, 8) : "");
      setDepositOverride(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Card className={CARD_CLASS} data-ocid="auction.bid_form">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-display text-2xl">
          <Gavel className="h-5 w-5 text-primary" aria-hidden="true" />
          Place a sealed bid
        </CardTitle>
        <CardDescription>
          Bid for part of the {formatTti(totalLot)} lot. The deposit is{" "}
          <span className="font-medium text-foreground">
            2 × price × quantity ÷ 0.99
          </span>
          ; the 1% margin covers the creator and is not returned as TTI.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex flex-wrap gap-2">
          <Badge variant="outline" className="border-gold text-primary">
            Your bids: {myBids.length.toString()} /{" "}
            {MAX_BIDS_PER_PRINCIPAL.toString()}
          </Badge>
          <Badge
            variant="outline"
            className="border-border text-muted-foreground"
          >
            All bids: {auction.bids_count.toString()}
          </Badge>
          {blockSale && (
            <Badge variant="outline" className="border-gold text-primary">
              Block sale · full lot
            </Badge>
          )}
          {belowFloor && (
            <Badge variant="outline" className="border-warning/60 text-warning">
              Below the {formatUsd(TTI_AUCTION_RESERVE_FLOOR_USD_E8S)} floor
            </Badge>
          )}
        </div>

        {!isAuthenticated ? (
          <div className="rounded-lg border border-gold/40 bg-muted/30 px-4 py-4">
            <p className="text-sm text-muted-foreground">
              Sign in with Internet Identity to place a sealed bid.
            </p>
            <Button
              type="button"
              className={`${GOLD_BUTTON} mt-3`}
              disabled={loginStatus === "logging-in"}
              onClick={() => void login()}
              data-ocid="auction.bid_form.sign_in_button"
            >
              {loginStatus === "logging-in" ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Wallet className="h-4 w-4" aria-hidden="true" />
              )}
              Sign in to bid
            </Button>
          </div>
        ) : (
          <form
            className="space-y-5"
            onSubmit={(event) => void onSubmit(event)}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="auction-qty">Quantity (TTI)</Label>
                <Input
                  id="auction-qty"
                  inputMode="decimal"
                  value={blockSale ? unitsInputValue(totalLot, 8) : qtyText}
                  onChange={(event) => setQtyText(event.target.value)}
                  placeholder="0.01"
                  disabled={blockSale || placeBid.isPending}
                  data-ocid="auction.bid_form.qty_input"
                />
                <p className="text-xs text-muted-foreground">
                  {blockSale
                    ? "This lot is a block sale: the full lot must be taken."
                    : `Minimum ${formatTti(MIN_SEALED_BID_TTI_E8S)} · maximum ${formatTti(totalLot)}.`}
                </p>
                <AmountSlider
                  valueText={qtyText}
                  onChangeText={setQtyText}
                  decimals={8}
                  min={MIN_SEALED_BID_TTI_E8S}
                  max={totalLot}
                  disabled={placeBid.isPending}
                  label="Bid quantity (TTI)"
                  formatValue={(value) => formatTti(value)}
                  ocid="auction.bid_form.qty_slider"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="auction-price">Price (USD per TTI)</Label>
                <Input
                  id="auction-price"
                  inputMode="decimal"
                  value={priceText}
                  onChange={(event) => setPriceText(event.target.value)}
                  placeholder="10000"
                  disabled={placeBid.isPending}
                  data-ocid="auction.bid_form.price_input"
                />
                <p className="text-xs text-muted-foreground">
                  Bid value {formatUsd(bidValue)}. The final reserve price is
                  set at settlement.
                  {marketTti !== null && marketTti > 0n && (
                    <>
                      {" "}
                      <button
                        type="button"
                        className="text-primary underline-offset-2 hover:underline"
                        onClick={() =>
                          setPriceText(unitsInputValue(marketTti, 8))
                        }
                        data-ocid="auction.bid_form.use_market_button"
                      >
                        Use market {formatUsd(marketTti)}
                      </button>
                    </>
                  )}
                </p>
                <AmountSlider
                  valueText={priceText}
                  onChangeText={setPriceText}
                  decimals={8}
                  min={TTI_AUCTION_RESERVE_FLOOR_USD_E8S}
                  max={
                    marketTti !== null &&
                    marketTti > TTI_AUCTION_RESERVE_FLOOR_USD_E8S
                      ? marketTti * 2n
                      : TTI_AUCTION_RESERVE_FLOOR_USD_E8S * 4n
                  }
                  scale="log"
                  disabled={placeBid.isPending}
                  label="Bid price (USD per TTI)"
                  formatValue={(value) => formatUsd(value)}
                  ocid="auction.bid_form.price_slider"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="auction-deposit-asset">Deposit asset</Label>
              <Select
                value={asset}
                onValueChange={(value) => {
                  setAsset(value as BidDepositAsset);
                  setDepositOverride(null);
                }}
                disabled={placeBid.isPending}
              >
                <SelectTrigger
                  id="auction-deposit-asset"
                  className="min-h-11"
                  data-ocid="auction.bid_form.deposit_asset_select"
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
            </div>

            <div className="space-y-2">
              <Label htmlFor="auction-deposit">
                Deposit ({meta?.symbol ?? V24_ASSETS[asset].symbol})
              </Label>
              <Input
                id="auction-deposit"
                inputMode="decimal"
                value={depositValue}
                onChange={(event) => setDepositOverride(event.target.value)}
                placeholder={autoDeposit || "0"}
                disabled={placeBid.isPending}
                data-ocid="auction.bid_form.deposit_input"
              />
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span>
                  Minimum at the current rate:{" "}
                  {requiredAsset !== null
                    ? `${formatUnits(requiredAsset, decimals, 4)} ${V24_ASSETS[asset].symbol}`
                    : "price unavailable"}
                </span>
                {balance.data !== undefined && (
                  <span>
                    Wallet:{" "}
                    {`${formatUnits(balance.data, decimals, 4)} ${V24_ASSETS[asset].symbol}`}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                The default includes a 1% rate buffer. Any excess is credited to
                your refundable balance after settlement.
              </p>
            </div>

            {!phaseActive && (
              <p className="text-sm text-warning">
                Auctions are not active in this phase.
              </p>
            )}
            {paused && (
              <p className="text-sm text-warning">
                The protocol is paused; bids cannot be placed.
              </p>
            )}
            {capReached && (
              <p className="text-sm text-warning">
                This account has reached the cap of{" "}
                {MAX_BIDS_PER_PRINCIPAL.toString()} bids for this lot.
              </p>
            )}
            {!qtyValid && qtyText.trim() !== "" && !blockSale && (
              <p className="text-sm text-destructive">
                Enter a quantity between {formatTti(MIN_SEALED_BID_TTI_E8S)} and{" "}
                {formatTti(totalLot)}.
              </p>
            )}
            {!priceValid && priceText.trim() !== "" && (
              <p className="text-sm text-destructive">
                Enter a positive USD price per TTI.
              </p>
            )}
            {rate === null && (
              <p className="text-sm text-warning">
                The oracle price for {V24_ASSETS[asset].symbol} is unavailable.
                Refresh the oracle and try again.
              </p>
            )}
            {deposit !== null &&
              requiredAsset !== null &&
              deposit < requiredAsset && (
                <p className="text-sm text-destructive">
                  The deposit is below the required{" "}
                  {`${formatUnits(requiredAsset, decimals, 4)} ${V24_ASSETS[asset].symbol}`}
                  .
                </p>
              )}
            {deposit !== null && balanceKnown && !sufficientBalance && (
              <p className="text-sm text-destructive">
                The wallet balance must cover the deposit plus ledger fees.
              </p>
            )}
            {balance.isError && (
              <p className="text-sm text-destructive">
                Could not read the {V24_ASSETS[asset].symbol} wallet balance.
              </p>
            )}

            <Button
              type="submit"
              className={GOLD_BUTTON}
              disabled={!canSubmit}
              data-ocid="auction.bid_form.submit_button"
            >
              {placeBid.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <LockKeyhole className="h-4 w-4" aria-hidden="true" />
              )}
              Approve &amp; place sealed bid
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function LotCard({
  auction,
  vaultE8s,
  remainderE8s,
  mintClosed,
  phaseActive,
  paused,
  opening,
  onOpen,
}: {
  auction: AuctionStatusView | undefined;
  vaultE8s: bigint;
  remainderE8s: bigint;
  mintClosed: boolean;
  phaseActive: boolean;
  paused: boolean;
  opening: boolean;
  onOpen: () => void;
}) {
  const countdown = useCountdown(auction?.closes_at_ns);
  const total = auction ? totalLotE8s(auction) : vaultE8s + remainderE8s;
  const canOpen =
    phaseActive && mintClosed && !paused && !auction && total > 0n && !opening;

  return (
    <Card className={CARD_CLASS} data-ocid="auction.lot">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="border-gold text-primary">
            Returned TTI
          </Badge>
          {auction && (
            <Badge variant="outline" className={statusTone(auction)}>
              {auctionStatusLabel(auction.status)}
            </Badge>
          )}
          {mintClosed && (
            <Badge variant="outline" className="border-gold text-primary">
              Primary mint closed
            </Badge>
          )}
        </div>
        <CardTitle className="font-display text-2xl">
          {auction
            ? `Lot #${auction.id.toString()}`
            : total > 0n
              ? mintClosed
                ? "Next lot is ready"
                : "Next lot waits for the mint to close"
              : "No lot yet"}
        </CardTitle>
        <CardDescription>
          {auction
            ? "Sealed bids stay hidden until the countdown ends. The highest price wins; ties go to the larger bid value, then the earlier bid."
            : total > 0n
              ? mintClosed
                ? "Returned TTI and the primary-mint remainder are ready to be offered as one sealed-bid lot."
                : "Returned TTI is accumulating in the vault. The first auction opens only after the primary mint closes, and its lot includes the mint remainder."
              : "Returned TTI accumulates in the vault when holders redeem or when the protocol seizes collateral. The mint remainder joins the first lot."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <dl className="grid gap-4 border-y border-border/70 py-4 sm:grid-cols-4">
          <Stat
            label="Vault leg"
            value={formatTti(auction?.lot_from_vault_e8s ?? vaultE8s)}
            ocid="auction.lot.vault"
          />
          <Stat
            label="Mint remainder"
            value={formatTti(auction?.lot_mint_remainder_e8s ?? remainderE8s)}
            ocid="auction.lot.remainder"
          />
          <Stat
            label="Total lot"
            value={formatTti(total)}
            ocid="auction.lot.total"
          />
          <Stat
            label={auction ? "Bids" : "Reserve floor"}
            value={
              auction
                ? auction.bids_count.toString()
                : formatUsd(TTI_AUCTION_RESERVE_FLOOR_USD_E8S)
            }
            ocid="auction.lot.meta"
          />
        </dl>

        {auction && isAuctionOpen(auction) && (
          <div
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gold/40 bg-muted/20 px-4 py-3"
            data-ocid="auction.lot.countdown"
          >
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Clock3 className="h-4 w-4 text-primary" aria-hidden="true" />
              {countdown.reached ? "Countdown ended" : "Closes in"}
            </div>
            <p className="font-mono text-lg tabular-nums text-foreground">
              {countdown.days > 0 ? `${countdown.days}d ` : ""}
              {`${countdown.hours.toString().padStart(2, "0")}:${countdown.minutes
                .toString()
                .padStart(2, "0")}:${countdown.seconds
                .toString()
                .padStart(2, "0")}`}
            </p>
          </div>
        )}

        {auction && (
          <p className="text-xs text-muted-foreground">
            Opened {formatDateTime(auction.opened_at_ns)} · closes{" "}
            {formatDateTime(auction.closes_at_ns)}
            {auction.reserve_price_usd_e8s[0] !== undefined &&
              ` · reserve ${formatUsd(auction.reserve_price_usd_e8s[0])}`}
          </p>
        )}

        {mintClosed ? (
          <p className="text-sm leading-relaxed text-muted-foreground">
            The primary mint is closed.
            {remainderE8s > 0n
              ? ` The remaining ${formatTti(remainderE8s)} joins the lot and is minted only at settlement, for the winner.`
              : " No mint remainder is left; the lot is made up of returned TTI."}
          </p>
        ) : (
          <p className="text-sm leading-relaxed text-muted-foreground">
            The primary mint is open. Returned TTI accumulates in the auction
            vault; when the mint closes, its remainder joins the first lot.
          </p>
        )}

        {!auction && total === 0n && (
          <p
            className="text-sm text-muted-foreground"
            data-ocid="auction.empty_state"
          >
            No auction is open. There is no returned TTI or mint remainder to
            offer yet.
          </p>
        )}

        {canOpen && (
          <Button
            type="button"
            className={GOLD_BUTTON}
            onClick={() => void onOpen()}
            data-ocid="auction.lot.open_button"
          >
            {opening ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Gavel className="h-4 w-4" aria-hidden="true" />
            )}
            Open the next lot
          </Button>
        )}
        {!phaseActive && total > 0n && (
          <p className="text-sm text-warning">
            Auctions are gated until Phase 2 · Auctions.
          </p>
        )}
        {phaseActive && !mintClosed && total > 0n && (
          <p
            className="text-sm text-warning"
            data-ocid="auction.lot.mint_open_note"
          >
            Auctions open after the primary mint closes.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function HistoryCard({ auctions }: { auctions: AuctionStatusView[] }) {
  if (auctions.length === 0) return null;
  return (
    <Card className={CARD_CLASS} data-ocid="auction.history">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-display text-xl">
          <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
          Closed lots
        </CardTitle>
        <CardDescription>
          Every bid is published after close. Winning TTI is deposited into the
          winner&apos;s TTI pool position at settlement.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {auctions.map((auction) => (
          <details
            key={auction.id.toString()}
            className="rounded-lg border border-border/70 px-4 py-3"
            data-ocid={`auction.history.item.${auction.id.toString()}`}
          >
            <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 text-sm">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-medium">
                  Lot #{auction.id.toString()}
                </span>
                <Badge variant="outline" className={statusTone(auction)}>
                  {auctionStatusLabel(auction.status)}
                </Badge>
              </span>
              <span className="text-muted-foreground">
                {formatTti(totalLotE8s(auction))} ·{" "}
                {auction.settled_tti_e8s > 0n
                  ? `${formatTti(auction.settled_tti_e8s)} settled`
                  : `${auction.bids_count.toString()} bids`}
              </span>
            </summary>
            <div className="mt-3 space-y-2">
              <p className="text-xs text-muted-foreground">
                Closed {formatDateTime(auction.closes_at_ns)}
                {auction.reserve_price_usd_e8s[0] !== undefined &&
                  ` · reserve ${formatUsd(auction.reserve_price_usd_e8s[0])}`}
              </p>
              {auction.visible_bids.length > 0 ? (
                <PublishedBidTable auction={auction} />
              ) : (
                <p className="text-sm text-muted-foreground">
                  No bids were placed.
                </p>
              )}
            </div>
          </details>
        ))}
      </CardContent>
    </Card>
  );
}

export function AuctionPage() {
  const health = useV24Health();
  const reserve = useReserveConfig();
  const auctions = useV24Auctions();
  const { principal } = useV24();
  const openAuction = useOpenReturnedTtiAuctionMutation();

  const phase = health.data?.dexConfig?.phase ?? health.data?.reserve?.phase;
  const phaseActive = isAuctionPhaseActive(phase);
  const config = reserve.data?.reserveConfig;
  const vaultE8s = config?.returned_tti_vault_e8s ?? 0n;
  const remainderE8s = config?.primary_mint_remainder_e8s ?? 0n;
  const mintClosed = config?.primary_mint_closed ?? false;
  const auctionsEnabled = phaseActive && mintClosed;
  const remainingMintableE8s = reserve.data?.remainingMintableE8s ?? 0n;
  const paused = config?.paused ?? false;
  const list = auctions.data ?? [];

  const openLots = list.filter(isAuctionOpen);
  const awaitingSettlement = list.filter(isAuctionAwaitingSettlement);
  const settledLots = list.filter(isAuctionSettled);
  const openLot = openLots[0];
  const principalText = principal?.toText() ?? null;
  const loading =
    (reserve.isLoading && !reserve.data) ||
    (auctions.isLoading && !auctions.data);
  const error = reserve.error ?? auctions.error;

  const refresh = () => {
    void reserve.refetch();
    void auctions.refetch();
    void health.refetch();
  };

  const onOpenLot = async () => {
    try {
      const id = await openAuction.mutateAsync();
      toast.success(`Opened returned-TTI lot #${id.toString()}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div
      className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-8 px-4 py-10 md:py-14"
      data-ocid="auction.page"
    >
      <header className="flex flex-col gap-3">
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-primary">
          Returned TTI
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-4xl uppercase tracking-[0.25em] md:text-5xl">
            Auction
          </h1>
          <Badge variant="outline" className="border-gold text-primary">
            {phaseLabel(phase)}
          </Badge>
          {paused && (
            <Badge variant="outline" className="border-warning text-warning">
              Protocol paused
            </Badge>
          )}
        </div>
        <p className="max-w-2xl text-muted-foreground">
          Sealed-bid lots of TTI returned to the protocol. Bids stay hidden
          until the countdown ends, then every bid is published and settlement
          is permissionless.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-10 border-gold"
            onClick={refresh}
            disabled={auctions.isFetching || reserve.isFetching}
            data-ocid="auction.refresh_button"
          >
            <RefreshCw
              className={`h-4 w-4 ${auctions.isFetching || reserve.isFetching ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
          <Button asChild variant="outline" className="min-h-10">
            <Link to="/buy">
              Go to mint
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </header>

      {error && (
        <Alert variant="destructive" data-ocid="auction.error_state">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
          <AlertTitle>Could not load the auction</AlertTitle>
          <AlertDescription>
            {error instanceof Error ? error.message : String(error)}
          </AlertDescription>
        </Alert>
      )}

      {loading ? (
        <Card className={CARD_CLASS} data-ocid="auction.loading_state">
          <CardContent className="space-y-3 py-6">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-24 w-full" />
          </CardContent>
        </Card>
      ) : (
        <>
          <LotCard
            auction={openLot ?? awaitingSettlement[0]}
            vaultE8s={vaultE8s}
            remainderE8s={remainderE8s}
            mintClosed={mintClosed}
            phaseActive={phaseActive}
            paused={paused}
            opening={openAuction.isPending}
            onOpen={() => void onOpenLot()}
          />

          {!phaseActive && (
            <Alert data-ocid="auction.phase_notice">
              <Clock3 className="h-4 w-4" aria-hidden="true" />
              <AlertTitle>Auctions open in Phase 2</AlertTitle>
              <AlertDescription>
                The protocol is currently in {phaseLabel(phase)}. The canister
                gate opens when governance advances to Phase 2 · Auctions.
                Returned TTI and the mint remainder can still accumulate in the
                meantime.
              </AlertDescription>
            </Alert>
          )}

          {phaseActive && !mintClosed && (
            <Alert data-ocid="auction.mint_open_notice">
              <Clock3 className="h-4 w-4" aria-hidden="true" />
              <AlertTitle>
                Auctions open after the primary mint closes
              </AlertTitle>
              <AlertDescription>
                {formatTti(remainingMintableE8s)} of the 10,000 TTI cap is still
                open to mint. Returned TTI accumulates in the vault; the first
                lot opens once the mint closes and includes the mint remainder.
              </AlertDescription>
            </Alert>
          )}

          {auctionsEnabled && openLot && (
            <SealedBidForm
              key={openLot.id.toString()}
              auction={openLot}
              phaseActive={auctionsEnabled}
              paused={paused}
            />
          )}

          {phaseActive &&
            awaitingSettlement.map((auction) => (
              <SettlementCard key={auction.id.toString()} auction={auction} />
            ))}

          <SeizedIsAuctionsSection />

          {principalText && (
            <MyBidsCard auctions={list} principalText={principalText} />
          )}
          <RefundsCard principalText={principalText} />
          <HistoryCard auctions={[...settledLots, ...awaitingSettlement]} />
        </>
      )}

      <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
        <CheckCircle2
          className="mt-0.5 h-4 w-4 shrink-0 text-primary"
          aria-hidden="true"
        />
        Bids are accepted below the reserve floor but never fill; those deposits
        are refundable after settlement. The deposit rule is 2 × price ×
        quantity ÷ 0.99, and the 1% margin is paid to the creator.
      </p>
    </div>
  );
}
