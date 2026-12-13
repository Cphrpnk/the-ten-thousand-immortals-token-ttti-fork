import type {
  AuctionStatusView,
  ProtocolPhase,
  SealedBid,
  TtiAuctionStatus,
} from "../../declarations/v24";
import type { CoreAssetKey } from "./config";
import { RESERVE_PER_TTI_USD_E8S, ceilDiv } from "./math";

/** Minimum sealed bid and bid cap per principal (`D-23`, `T-55`). */
export const MIN_SEALED_BID_TTI_E8S = 100_000n; // 0.001 TTI
export const MAX_BIDS_PER_PRINCIPAL = 10n;

/** The Reserve price floor at settlement is `max($10,000, P̄24h, P̄close)`. */
export const TTI_AUCTION_RESERVE_FLOOR_USD_E8S: bigint =
  RESERVE_PER_TTI_USD_E8S;

/** `B = price × quantity`, in USD e8. */
export function bidValueUsdE8(priceUsdE8: bigint, qtyTtiE8s: bigint): bigint {
  if (priceUsdE8 <= 0n || qtyTtiE8s <= 0n) return 0n;
  return ceilDiv(priceUsdE8 * qtyTtiE8s, 100_000_000n);
}

/**
 * Minimum bid deposit `2 × B ÷ 0.99`, in USD e8. This is the same
 * `2B + gross_margin_2b(2B)` rule the canister enforces at bid time.
 */
export function requiredBidDepositUsdE8(
  priceUsdE8: bigint,
  qtyTtiE8s: bigint,
): bigint {
  const bUsd = bidValueUsdE8(priceUsdE8, qtyTtiE8s);
  if (bUsd <= 0n) return 0n;
  return ceilDiv(bUsd * 2n * 100n, 99n);
}

/** Convert USD e8 to token base units with the canister's ceiling rule. */
export function usdE8ToAssetCeil(
  usdE8: bigint,
  rateUsdE8: bigint,
  decimals: number,
): bigint | null {
  if (usdE8 <= 0n) return 0n;
  if (rateUsdE8 <= 0n) return null;
  return ceilDiv(usdE8 * 10n ** BigInt(decimals), rateUsdE8);
}

/**
 * Suggested deposit in token base units: the exact minimum plus a 1% buffer
 * for oracle movement. Any excess is credited back after settlement.
 */
export function suggestedBidDeposit(
  priceUsdE8: bigint,
  qtyTtiE8s: bigint,
  rateUsdE8: bigint,
  decimals: number,
): bigint | null {
  const requiredUsd = requiredBidDepositUsdE8(priceUsdE8, qtyTtiE8s);
  const requiredAsset = usdE8ToAssetCeil(requiredUsd, rateUsdE8, decimals);
  if (requiredAsset === null || requiredAsset === 0n) return requiredAsset;
  return requiredAsset + ceilDiv(requiredAsset, 100n) + 1n;
}

export function isAuctionOpen(auction: AuctionStatusView): boolean {
  return "Open" in auction.status;
}

export function isAuctionAwaitingSettlement(
  auction: AuctionStatusView,
): boolean {
  return "Closed" in auction.status;
}

export function isAuctionSettled(auction: AuctionStatusView): boolean {
  return "Settled" in auction.status;
}

export function auctionStatusLabel(status: TtiAuctionStatus): string {
  if ("Open" in status) return "Open";
  if ("Closed" in status) return "Awaiting settlement";
  return "Settled";
}

export function isAuctionPhaseActive(
  phase: ProtocolPhase | undefined,
): boolean {
  if (!phase || typeof phase !== "object") return false;
  return (
    "Phase2Auctions" in phase ||
    "Phase3Credit" in phase ||
    "Phase4YieldAssets" in phase ||
    "PhaseEMachines" in phase
  );
}

export type BidOutcome =
  | "sealed"
  | "awaiting-settlement"
  | "won"
  | "refunded"
  | "refund-available";

/**
 * Outcome of one bid. `settled` is set by settlement for winners; losing or
 * underfunded bids are credited to `claimable` and can be claimed by asset.
 */
export function bidOutcome(
  bid: SealedBid,
  auction: AuctionStatusView,
): BidOutcome {
  if (isAuctionSettled(auction)) {
    if (bid.settled) return "won";
    return bid.refunded ? "refunded" : "refund-available";
  }
  if (isAuctionAwaitingSettlement(auction)) return "awaiting-settlement";
  return "sealed";
}

/** The caller's bids in a view, whether sealed or published. */
export function bidsFor(
  auction: AuctionStatusView,
  bidder: string,
): SealedBid[] {
  return auction.visible_bids.filter((bid) => bid.bidder.toText() === bidder);
}

/** Total lot across the returned-TTI vault leg and the mint remainder leg. */
export function totalLotE8s(auction: AuctionStatusView): bigint {
  return auction.lot_from_vault_e8s + auction.lot_mint_remainder_e8s;
}

/** Assets a bid deposit may use: every Core asset except TTI itself. */
export type BidDepositAsset = Exclude<CoreAssetKey, "TTI">;
