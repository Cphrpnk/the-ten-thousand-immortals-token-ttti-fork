import type {
  CorePoolView,
  PoolPair,
  SatellitePool,
} from "../../declarations/v24";
import {
  type CoreAssetKey,
  V24_ASSETS,
  assetKindFromKey,
  assetKindKey,
} from "./config";

export const BPS_DENOMINATOR = 10_000n;
export const SWAP_FEE_BPS = 30n; // 0.30%
export const TTI_TRANSFER_FEE_E8S = 100n;
export const MIN_MINT_TTI_E8S = 10_000n; // 0.0001 TTI
export const TTI_CAP_E8S = 1_000_000_000_000n; // 10,000.00000000 TTI
export const E8S_PER_UNIT = 100_000_000n;
export const RESERVE_PER_TTI_USD_E8S = 1_000_000_000_000n; // $10,000.00000000
export const FEE_BASE_PER_TTI_USD_E8S = 2_000_000_000_000n; // $20,000.00000000
export const POOL_OPEN_SIDE_USD_E8S = 10_000_000_000n; // $100.00000000
export const POOL_OPEN_PARITY_BPS = 50n; // +-0.50%
export const MAX_ZAP_IMPACT_BPS = 100n; // 1.00%

/**
 * Matches the Rust `Ord` derive order of `tti_types::AssetKind`:
 * `CkBtc (0) < CkEth (1) < CkUsdc (2) < CkUsdt (3) < Icp (4) < Tti (5)`.
 */
export const CANONICAL_ASSET_RANK: Record<CoreAssetKey, number> = {
  ckBTC: 0,
  ckETH: 1,
  ckUSDC: 2,
  ckUSDT: 3,
  ICP: 4,
  TTI: 5,
};

export const ALL_CANONICAL_CORE_KEYS: ReadonlyArray<CoreAssetKey> = [
  "ckBTC",
  "ckETH",
  "ckUSDC",
  "ckUSDT",
  "ICP",
  "TTI",
];

export const NON_TTI_CORE_KEYS: ReadonlyArray<Exclude<CoreAssetKey, "TTI">> = [
  "ICP",
  "ckBTC",
  "ckUSDC",
  "ckUSDT",
  "ckETH",
];

export function isForbiddenPair(a: CoreAssetKey, b: CoreAssetKey): boolean {
  if (a === b) return true;
  return (
    (a === "ckUSDC" && b === "ckUSDT") || (a === "ckUSDT" && b === "ckUSDC")
  );
}

export function canonicalPairKeys(
  a: CoreAssetKey,
  b: CoreAssetKey,
): [CoreAssetKey, CoreAssetKey] {
  return CANONICAL_ASSET_RANK[a] <= CANONICAL_ASSET_RANK[b] ? [a, b] : [b, a];
}

export function makeCanonicalPoolPair(
  a: CoreAssetKey,
  b: CoreAssetKey,
): PoolPair {
  if (isForbiddenPair(a, b)) {
    throw new Error(`Pair ${a}/${b} is forbidden by protocol invariant I-06.`);
  }
  const [first, second] = canonicalPairKeys(a, b);
  return {
    asset_a: assetKindFromKey(first),
    asset_b: assetKindFromKey(second),
  };
}

export function pairKeyString(pair: PoolPair): string {
  const [a, b] = canonicalPairKeys(
    assetKindKey(pair.asset_a),
    assetKindKey(pair.asset_b),
  );
  return `${a}/${b}`;
}

export function ceilDiv(num: bigint, denom: bigint): bigint {
  if (denom <= 0n) throw new Error("Division by zero");
  if (num <= 0n) return 0n;
  return (num - 1n) / denom + 1n;
}

export function mulDivFloor(a: bigint, b: bigint, denom: bigint): bigint {
  if (denom <= 0n) throw new Error("Division by zero");
  if (a <= 0n || b <= 0n) return 0n;
  return (a * b) / denom;
}

export function mulDivCeil(a: bigint, b: bigint, denom: bigint): bigint {
  if (denom <= 0n) throw new Error("Division by zero");
  if (a <= 0n || b <= 0n) return 0n;
  return ceilDiv(a * b, denom);
}

/**
 * Matches `tti_math::constant_product_exact_in`:
 * `fee = ceil(amountIn * 30 / 10_000)`, `netIn = amountIn - fee`,
 * `amountOut = floor(netIn * reserveOut / (reserveIn + netIn))`.
 */
export function constantProductExactIn(
  amountIn: bigint,
  reserveIn: bigint,
  reserveOut: bigint,
): { amountOut: bigint; fee: bigint; netIn: bigint; impactBps: bigint } {
  if (amountIn <= 0n || reserveIn <= 0n || reserveOut <= 0n) {
    return { amountOut: 0n, fee: 0n, netIn: 0n, impactBps: 0n };
  }
  const fee = mulDivCeil(amountIn, SWAP_FEE_BPS, BPS_DENOMINATOR);
  const netIn = amountIn > fee ? amountIn - fee : 0n;
  if (netIn <= 0n) {
    return { amountOut: 0n, fee, netIn: 0n, impactBps: 0n };
  }
  const denom = reserveIn + netIn;
  const amountOut = mulDivFloor(netIn, reserveOut, denom);
  const impactBps = mulDivCeil(netIn, BPS_DENOMINATOR, denom);
  return { amountOut, fee, netIn, impactBps };
}

/**
 * Matches `tti_math::constant_product_exact_out`.
 */
export function constantProductExactOut(
  amountOut: bigint,
  reserveIn: bigint,
  reserveOut: bigint,
): { amountIn: bigint; fee: bigint } | null {
  if (
    amountOut <= 0n ||
    reserveIn <= 0n ||
    reserveOut <= 0n ||
    amountOut >= reserveOut
  ) {
    return null;
  }
  const remainingOut = reserveOut - amountOut;
  const netIn = mulDivCeil(reserveIn, amountOut, remainingOut);
  const amountIn = mulDivCeil(
    netIn,
    BPS_DENOMINATOR,
    BPS_DENOMINATOR - SWAP_FEE_BPS,
  );
  return { amountIn, fee: amountIn - netIn };
}

export function isPoolHealthy(pool: CorePoolView): boolean {
  return (
    "Healthy" in pool.quarantine && pool.reserve_a > 0n && pool.reserve_b > 0n
  );
}

export function getCorePoolReserves(
  pool: CorePoolView,
  tokenIn: CoreAssetKey,
): { reserveIn: bigint; reserveOut: bigint } | null {
  const a = assetKindKey(pool.pair.asset_a);
  const b = assetKindKey(pool.pair.asset_b);
  if (a === tokenIn) {
    return { reserveIn: pool.reserve_a, reserveOut: pool.reserve_b };
  }
  if (b === tokenIn) {
    return { reserveIn: pool.reserve_b, reserveOut: pool.reserve_a };
  }
  return null;
}

export interface CoreSwapHop {
  pairLabel: string;
  pool: CorePoolView;
  fromKey: CoreAssetKey;
  toKey: CoreAssetKey;
  amountIn: bigint;
  amountOut: bigint;
  feeIn: bigint;
  impactBps: bigint;
}

export interface CoreSwapQuote {
  fromKey: CoreAssetKey;
  toKey: CoreAssetKey;
  amountIn: bigint;
  amountOut: bigint;
  hops: Array<CoreSwapHop>;
  pathKeys: Array<CoreAssetKey>;
  maxImpactBps: bigint;
  /** Fixed 100 e8s TTI protocol fee charged when `fromKey === "TTI"`. */
  ttiFixedFee: bigint;
  /** Total available escrow required in `dex-core`: `amountIn + ttiFixedFee`. */
  escrowRequired: bigint;
}

/**
 * Exact client-side replica of `dex-core::pools::find_healthy_route` + `swap_route_exact_in_in_ram`:
 * 1) 1-hop direct healthy pool if available
 * 2) Else 2-hop route via hub maximizing bottleneck `min(pool1.tvl_usd_e8s, pool2.tvl_usd_e8s)`.
 */
export function findCoreSwapQuote(
  pools: ReadonlyArray<CorePoolView>,
  fromKey: CoreAssetKey,
  toKey: CoreAssetKey,
  amountIn: bigint,
): CoreSwapQuote | null {
  if (fromKey === toKey || amountIn <= 0n) return null;

  const poolMap = new Map<string, CorePoolView>();
  for (const p of pools) {
    poolMap.set(pairKeyString(p.pair), p);
  }

  const findHealthy = (
    a: CoreAssetKey,
    b: CoreAssetKey,
  ): CorePoolView | null => {
    if (isForbiddenPair(a, b)) return null;
    const [first, second] = canonicalPairKeys(a, b);
    const pool = poolMap.get(`${first}/${second}`);
    return pool && isPoolHealthy(pool) ? pool : null;
  };

  let routePools: Array<{
    pool: CorePoolView;
    hopIn: CoreAssetKey;
    hopOut: CoreAssetKey;
  }> | null = null;

  const direct = findHealthy(fromKey, toKey);
  if (direct) {
    routePools = [{ pool: direct, hopIn: fromKey, hopOut: toKey }];
  } else {
    let bestBottleneck = -1n;
    for (const mid of ALL_CANONICAL_CORE_KEYS) {
      if (mid === fromKey || mid === toKey) continue;
      const p1 = findHealthy(fromKey, mid);
      const p2 = findHealthy(mid, toKey);
      if (!p1 || !p2) continue;
      const bottleneck =
        p1.tvl_usd_e8s < p2.tvl_usd_e8s ? p1.tvl_usd_e8s : p2.tvl_usd_e8s;
      if (bottleneck > bestBottleneck) {
        bestBottleneck = bottleneck;
        routePools = [
          { pool: p1, hopIn: fromKey, hopOut: mid },
          { pool: p2, hopIn: mid, hopOut: toKey },
        ];
      }
    }
  }

  if (!routePools) return null;

  let curAmount = amountIn;
  let maxImpactBps = 0n;
  const hops: Array<CoreSwapHop> = [];
  const pathKeys: Array<CoreAssetKey> = [fromKey];

  for (const step of routePools) {
    const res = getCorePoolReserves(step.pool, step.hopIn);
    if (!res) return null;
    const sim = constantProductExactIn(
      curAmount,
      res.reserveIn,
      res.reserveOut,
    );
    if (sim.amountOut <= 0n) return null;
    if (sim.impactBps > maxImpactBps) maxImpactBps = sim.impactBps;
    hops.push({
      pairLabel: pairKeyString(step.pool.pair),
      pool: step.pool,
      fromKey: step.hopIn,
      toKey: step.hopOut,
      amountIn: curAmount,
      amountOut: sim.amountOut,
      feeIn: sim.fee,
      impactBps: sim.impactBps,
    });
    curAmount = sim.amountOut;
    pathKeys.push(step.hopOut);
  }

  const ttiFixedFee = fromKey === "TTI" ? TTI_TRANSFER_FEE_E8S : 0n;
  return {
    fromKey,
    toKey,
    amountIn,
    amountOut: curAmount,
    hops,
    pathKeys,
    maxImpactBps,
    ttiFixedFee,
    escrowRequired: amountIn + ttiFixedFee,
  };
}

/** Minimum guaranteed output given a slippage tolerance in bps (e.g. 50 = 0.50%). */
export function applySlippageMinOut(
  expectedOut: bigint,
  slippageBps: bigint,
): bigint {
  if (expectedOut <= 0n) return 0n;
  if (slippageBps <= 0n) return expectedOut;
  if (slippageBps >= BPS_DENOMINATOR) return 1n;
  const floorOut = mulDivFloor(
    expectedOut,
    BPS_DENOMINATOR - slippageBps,
    BPS_DENOMINATOR,
  );
  return floorOut > 0n ? floorOut : 1n;
}

/** Quote a Phase-4 Satellite Pool swap (`30 bps` fee, minus `feeOut` payout transfer fee). */
export function quoteSatelliteExactIn(
  pool: SatellitePool,
  tokenInText: string,
  amountIn: bigint,
  feeOut: bigint,
): {
  grossOut: bigint;
  netOut: bigint;
  feeIn: bigint;
  impactBps: bigint;
} | null {
  if (amountIn <= 0n || pool.reserve_a <= 0n || pool.reserve_b <= 0n) {
    return null;
  }
  const isA = pool.token_a.toText() === tokenInText;
  const isB = pool.token_b.toText() === tokenInText;
  if (!isA && !isB) return null;
  const resIn = isA ? pool.reserve_a : pool.reserve_b;
  const resOut = isA ? pool.reserve_b : pool.reserve_a;
  const sim = constantProductExactIn(amountIn, resIn, resOut);
  if (sim.amountOut <= feeOut) return null;
  return {
    grossOut: sim.amountOut,
    netOut: sim.amountOut - feeOut,
    feeIn: sim.fee,
    impactBps: sim.impactBps,
  };
}

/**
 * Helper to estimate USD value (8 decimals) of an amount given XRC rate in 8-decimal USD.
 */
export function coreAmountToUsdE8(
  key: CoreAssetKey,
  amount: bigint,
  usdPriceE8: bigint | null | undefined,
): bigint | null {
  if (!usdPriceE8 || usdPriceE8 <= 0n) return null;
  const decimals = V24_ASSETS[key].decimals;
  const unit = 10n ** BigInt(decimals);
  return mulDivFloor(amount, usdPriceE8, unit);
}

/**
 * Helper to convert 8-decimal USD into base units of a core asset (`ceil`).
 */
export function usdE8ToCoreAmountCeil(
  key: CoreAssetKey,
  usdE8: bigint,
  usdPriceE8: bigint | null | undefined,
): bigint | null {
  if (!usdPriceE8 || usdPriceE8 <= 0n) return null;
  const decimals = V24_ASSETS[key].decimals;
  const unit = 10n ** BigInt(decimals);
  return mulDivCeil(usdE8, unit, usdPriceE8);
}
