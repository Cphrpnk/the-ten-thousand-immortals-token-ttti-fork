import { PayToken } from "../backend";
import {
  CKBTC_LEDGER_CANISTER_ID,
  CKETH_LEDGER_CANISTER_ID,
  CKUSDC_LEDGER_CANISTER_ID,
  CKUSDT_LEDGER_CANISTER_ID,
  ICP_LEDGER_ID,
  IS_SYMBOL,
  PAY_TOKENS,
  TTI_V24_SYMBOL,
  TTTI_SYMBOL,
} from "./token";
import { getCachedV24Config } from "./v24";

/**
 * Pure URL helpers for transaction and canister explorers.
 * ICP Dashboard for ICP, ckBTC, ckETH, ckUSDC and ckUSDT; mempool.space for Bitcoin;
 * the in-app History page for TTTI-T/TTI blocks. On local replicas external dashboard links are suppressed.
 */

const ICP_DASHBOARD = "https://dashboard.internetcomputer.org";
const MEMPOOL = "https://mempool.space";

export function isLocalExplorerHost(): boolean {
  const cfg = getCachedV24Config();
  if (cfg) return cfg.isLocal;
  if (typeof window === "undefined") return false;
  const hn = window.location.hostname;
  return hn === "localhost" || hn === "127.0.0.1" || hn.endsWith(".localhost");
}

/** ICP Dashboard transaction path prefix, keyed by ledger canister ID. */
const DASHBOARD_TX_PREFIX: Readonly<Record<string, string>> = {
  [ICP_LEDGER_ID]: `${ICP_DASHBOARD}/transaction/`,
  [CKBTC_LEDGER_CANISTER_ID]: `${ICP_DASHBOARD}/bitcoin/transaction/`,
  [CKUSDC_LEDGER_CANISTER_ID]: `${ICP_DASHBOARD}/ethereum/${CKUSDC_LEDGER_CANISTER_ID}/transaction/`,
  [CKUSDT_LEDGER_CANISTER_ID]: `${ICP_DASHBOARD}/ethereum/${CKUSDT_LEDGER_CANISTER_ID}/transaction/`,
  [CKETH_LEDGER_CANISTER_ID]: `${ICP_DASHBOARD}/ethereum/transaction/`,
};

const PAY_TOKEN_VALUES = new Set<string>(Object.values(PayToken));

/** Ledger canister ID for a pay token, token symbol or ledger ID; null otherwise. */
export function payLedgerId(ledger: PayToken | string): string | null {
  if (PAY_TOKEN_VALUES.has(ledger)) {
    return PAY_TOKENS[ledger as PayToken].ledgerCanisterId;
  }
  if (DASHBOARD_TX_PREFIX[ledger] !== undefined) return ledger;
  const bySymbol = Object.values(PAY_TOKENS).find(
    (token) => token.symbol.toLowerCase() === ledger.toLowerCase(),
  );
  return bySymbol ? bySymbol.ledgerCanisterId : null;
}

/**
 * ICP Dashboard transaction URL for a block of the ICP, ckBTC, ckETH, ckUSDC or
 * ckUSDT ledger (by pay token, symbol or ledger canister ID); null on local networks or otherwise.
 */
export function icpDashboardTxUrl(
  ledger: PayToken | string,
  blockIndex: bigint,
): string | null {
  if (isLocalExplorerHost()) return null;
  const id = payLedgerId(ledger);
  if (id === null) return null;
  return `${DASHBOARD_TX_PREFIX[id]}${blockIndex.toString()}`;
}

/** ICP Dashboard page of a canister. */
export function icpDashboardCanisterUrl(canisterId: string): string {
  return `${ICP_DASHBOARD}/canister/${encodeURIComponent(canisterId)}`;
}

/** Anchor id of a TTTI-T block row on the History page: "block-42". */
export function blockAnchorId(blockIndex: bigint | number): string {
  return `block-${blockIndex.toString()}`;
}

/** Block index from a History page hash ("#block-42" or "block-42"); null otherwise. */
export function blockIndexFromHash(hash: string): bigint | null {
  const match = /^#?block-(\d+)$/.exec(hash);
  return match ? BigInt(match[1]) : null;
}

/** In-app History path of a TTTI-T block: "/history#block-42". */
export function tttiBlockHistoryPath(blockIndex: bigint | number): string {
  return `/history#${blockAnchorId(blockIndex)}`;
}

/** mempool.space page of a Bitcoin transaction. */
export function mempoolTxUrl(txid: string): string {
  return `${MEMPOOL}/tx/${encodeURIComponent(txid)}`;
}

/** mempool.space page of a Bitcoin address. */
export function mempoolAddressUrl(address: string): string {
  return `${MEMPOOL}/address/${encodeURIComponent(address)}`;
}

/** Where a block link points: an external explorer or the in-app History page. */
export type BlockLinkTarget =
  | { kind: "external"; href: string }
  | { kind: "history"; to: "/history"; hash: string; path: string };

/** In-app History target of a TTTI-T block. */
export function tttiBlockTarget(blockIndex: bigint): BlockLinkTarget {
  return {
    kind: "history",
    to: "/history",
    hash: blockAnchorId(blockIndex),
    path: tttiBlockHistoryPath(blockIndex),
  };
}

/**
 * Link target of a block: the ICP Dashboard for ICP, ckBTC, ckETH, ckUSDC and
 * ckUSDT (when on mainnet), the in-app History page for TTTI-T/TTI. Null for local non-TTI ledgers or IS.
 */
export function blockLinkTarget(
  ledger: PayToken | string,
  blockIndex: bigint,
  tttiLedgerId?: string,
): BlockLinkTarget | null {
  const upper = ledger.toUpperCase();
  const cfg = getCachedV24Config();
  const ttiId = cfg?.canisters["tti-ledger"] ?? tttiLedgerId;
  const isId = cfg?.canisters["is-ledger"];
  if (upper === IS_SYMBOL || (isId !== undefined && ledger === isId)) {
    return null;
  }
  if (
    ledger === TTTI_SYMBOL ||
    upper === TTI_V24_SYMBOL ||
    upper === "TTTI" ||
    (ttiId !== undefined && ledger === ttiId)
  ) {
    return isLocalExplorerHost() ? null : tttiBlockTarget(blockIndex);
  }
  const href = icpDashboardTxUrl(ledger, blockIndex);
  return href === null ? null : { kind: "external", href };
}
