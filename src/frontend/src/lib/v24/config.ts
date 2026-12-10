import type { AssetKind, EscrowAsset } from "../../declarations/v24";

export type V24CanisterName =
  | "dex-core"
  | "reserve-core"
  | "lending-core"
  | "xrc-mock"
  | "tti-ledger"
  | "tti-index"
  | "is-ledger"
  | "is-index"
  | "icp-ledger"
  | "ckbtc-ledger"
  | "cketh-ledger"
  | "ckusdc-ledger"
  | "ckusdt-ledger";

export type V24CanisterIds = Partial<Record<V24CanisterName, string>> &
  Record<string, string | undefined>;

export interface V24RuntimeConfig {
  host: string;
  isLocal: boolean;
  canisters: V24CanisterIds;
  icRootKeyHex?: string;
  /** TEMPORARY: mainnet canary test-ICP faucet. */
  testIcpFaucet?: boolean;
}

export type V24AssetKey =
  | "TTI"
  | "IS"
  | "ICP"
  | "ckBTC"
  | "ckUSDC"
  | "ckUSDT"
  | "ckETH";

export type CoreAssetKey = Exclude<V24AssetKey, "IS">;

export interface V24AssetMeta {
  key: V24AssetKey;
  symbol: string;
  name: string;
  decimals: number;
  defaultFee: bigint;
  canisterKey: V24CanisterName;
  indexCanisterKey?: V24CanisterName;
  coreKind?: AssetKind;
  isCore: boolean;
  isStablecoin: boolean;
}

export const MAINNET_FALLBACK_CANISTERS: Partial<
  Record<V24CanisterName, string>
> = {
  "icp-ledger": "ryjl3-tyaaa-aaaaa-aaaba-cai",
  "ckbtc-ledger": "mxzaz-hqaaa-aaaar-qaada-cai",
  "ckusdc-ledger": "xevnm-gaaaa-aaaar-qafnq-cai",
  "ckusdt-ledger": "cngnf-vqaaa-aaaar-qag4q-cai",
  "cketh-ledger": "ss2fx-dyaaa-aaaar-qacoq-cai",
};

export const V24_ASSETS: Record<V24AssetKey, V24AssetMeta> = {
  TTI: {
    key: "TTI",
    symbol: "TTI",
    name: "Ten Thousand Immortals",
    decimals: 8,
    defaultFee: 100n,
    canisterKey: "tti-ledger",
    indexCanisterKey: "tti-index",
    coreKind: { Tti: null },
    isCore: true,
    isStablecoin: false,
  },
  IS: {
    key: "IS",
    symbol: "IS",
    name: "Immortal Soul",
    decimals: 8,
    defaultFee: 0n,
    canisterKey: "is-ledger",
    indexCanisterKey: "is-index",
    isCore: false,
    isStablecoin: false,
  },
  ICP: {
    key: "ICP",
    symbol: "ICP",
    name: "Internet Computer",
    decimals: 8,
    defaultFee: 10_000n,
    canisterKey: "icp-ledger",
    coreKind: { Icp: null },
    isCore: true,
    isStablecoin: false,
  },
  ckBTC: {
    key: "ckBTC",
    symbol: "ckBTC",
    name: "Chain-key Bitcoin",
    decimals: 8,
    defaultFee: 10n,
    canisterKey: "ckbtc-ledger",
    coreKind: { CkBtc: null },
    isCore: true,
    isStablecoin: false,
  },
  ckUSDC: {
    key: "ckUSDC",
    symbol: "ckUSDC",
    name: "Chain-key USDC",
    decimals: 6,
    defaultFee: 10_000n,
    canisterKey: "ckusdc-ledger",
    coreKind: { CkUsdc: null },
    isCore: true,
    isStablecoin: true,
  },
  ckUSDT: {
    key: "ckUSDT",
    symbol: "ckUSDT",
    name: "Chain-key USDT",
    decimals: 6,
    defaultFee: 10_000n,
    canisterKey: "ckusdt-ledger",
    coreKind: { CkUsdt: null },
    isCore: true,
    isStablecoin: true,
  },
  ckETH: {
    key: "ckETH",
    symbol: "ckETH",
    name: "Chain-key Ethereum",
    decimals: 18,
    defaultFee: 2_000_000_000_000n,
    canisterKey: "cketh-ledger",
    coreKind: { CkEth: null },
    isCore: true,
    isStablecoin: false,
  },
};

export const V24_WALLET_ORDER: ReadonlyArray<V24AssetKey> = [
  "TTI",
  "IS",
  "ICP",
  "ckBTC",
  "ckUSDC",
  "ckUSDT",
  "ckETH",
];

export const V24_CORE_ASSET_ORDER: ReadonlyArray<CoreAssetKey> = [
  "ICP",
  "ckBTC",
  "ckUSDC",
  "ckUSDT",
  "ckETH",
  "TTI",
];

export function assetKindKey(kind: AssetKind): CoreAssetKey {
  if ("Icp" in kind) return "ICP";
  if ("Tti" in kind) return "TTI";
  if ("CkBtc" in kind) return "ckBTC";
  if ("CkEth" in kind) return "ckETH";
  if ("CkUsdc" in kind) return "ckUSDC";
  return "ckUSDT";
}

export function assetKindFromKey(key: CoreAssetKey): AssetKind {
  switch (key) {
    case "ICP":
      return { Icp: null };
    case "TTI":
      return { Tti: null };
    case "ckBTC":
      return { CkBtc: null };
    case "ckETH":
      return { CkEth: null };
    case "ckUSDC":
      return { CkUsdc: null };
    case "ckUSDT":
      return { CkUsdt: null };
  }
}

export function escrowAssetFromKey(key: V24AssetKey): EscrowAsset {
  if (key === "IS") return { Is: null };
  return { Core: assetKindFromKey(key) };
}

export function xrcSymbolForKey(key: CoreAssetKey): string | null {
  switch (key) {
    case "ICP":
      return "ICP";
    case "ckBTC":
      return "BTC";
    case "ckETH":
      return "ETH";
    case "ckUSDC":
      return "USDC";
    case "ckUSDT":
      return "USDT";
    case "TTI":
      return null;
  }
}

interface EnvJsonShape {
  backend_host?: string;
  backend_canister_id?: string;
  canisters?: Record<string, string>;
  test_icp_faucet?: boolean;
}

function cleanValue(value: string | undefined | null): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed === "undefined" || trimmed === "null") {
    return undefined;
  }
  return trimmed;
}

function parseIcEnvCookie(): {
  canisters: Record<string, string>;
  rootKeyHex?: string;
} {
  if (typeof document === "undefined") return { canisters: {} };
  const cookies = document.cookie ? document.cookie.split(";") : [];
  const raw = cookies.map((c) => c.trim()).find((c) => c.startsWith("ic_env="));
  if (!raw) return { canisters: {} };
  const decoded = decodeURIComponent(raw.slice("ic_env=".length));
  const canisters: Record<string, string> = {};
  let rootKeyHex: string | undefined;
  for (const part of decoded.split("&")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const k = part.slice(0, eq);
    const v = part.slice(eq + 1);
    if (k === "ic_root_key" && v) {
      rootKeyHex = v;
    } else if (k.startsWith("PUBLIC_CANISTER_ID:") && v) {
      const name = k.slice("PUBLIC_CANISTER_ID:".length);
      canisters[name] = v;
    }
  }
  return { canisters, rootKeyHex };
}

function detectLocalNetwork(host: string | undefined): boolean {
  if (host && (host.includes("localhost") || host.includes("127.0.0.1"))) {
    return true;
  }
  if (typeof window !== "undefined") {
    const hn = window.location.hostname;
    if (hn === "localhost" || hn === "127.0.0.1" || hn.endsWith(".localhost")) {
      return true;
    }
  }
  return false;
}

let cachedConfigPromise: Promise<V24RuntimeConfig> | null = null;
let lastResolvedConfig: V24RuntimeConfig | null = null;

export function getCachedV24Config(): V24RuntimeConfig | null {
  return lastResolvedConfig;
}

export async function loadV24Config(
  forceRefresh = false,
): Promise<V24RuntimeConfig> {
  if (!forceRefresh && cachedConfigPromise) {
    return cachedConfigPromise;
  }
  cachedConfigPromise = (async () => {
    let envJson: EnvJsonShape = {};
    if (typeof fetch !== "undefined") {
      try {
        const res = await fetch("/env.json", { cache: "no-store" });
        if (res.ok) {
          const ct = res.headers.get("content-type") ?? "";
          if (ct.includes("application/json") || ct.includes("text/plain")) {
            envJson = (await res.json()) as EnvJsonShape;
          }
        }
      } catch {
        // Ignore fetch errors and fall back to ic_env cookie / host detection.
      }
    }

    const cookie = parseIcEnvCookie();
    const rawHost = cleanValue(envJson.backend_host);
    const isLocal = detectLocalNetwork(rawHost);
    const host =
      rawHost ?? (isLocal ? "http://localhost:8000" : "https://icp-api.io");

    const canisters: V24CanisterIds = {
      ...(isLocal ? {} : MAINNET_FALLBACK_CANISTERS),
      ...cookie.canisters,
      ...(envJson.canisters ?? {}),
    };

    const backendId = cleanValue(envJson.backend_canister_id);
    if (backendId && !canisters["dex-core"]) {
      canisters["dex-core"] = backendId;
    }

    const resolved: V24RuntimeConfig = {
      host,
      isLocal,
      canisters,
      icRootKeyHex: cookie.rootKeyHex,
      testIcpFaucet: envJson.test_icp_faucet === true,
    };
    lastResolvedConfig = resolved;
    return resolved;
  })();
  return cachedConfigPromise;
}

export function resolveLedgerId(
  config: V24RuntimeConfig,
  key: V24AssetKey,
): string | undefined {
  const meta = V24_ASSETS[key];
  return (
    config.canisters[meta.canisterKey] ??
    (config.isLocal ? undefined : MAINNET_FALLBACK_CANISTERS[meta.canisterKey])
  );
}

export function resolveIndexId(
  config: V24RuntimeConfig,
  key: V24AssetKey,
): string | undefined {
  const meta = V24_ASSETS[key];
  if (!meta.indexCanisterKey) return undefined;
  return config.canisters[meta.indexCanisterKey];
}
