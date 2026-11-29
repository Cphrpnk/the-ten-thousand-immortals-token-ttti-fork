/**
 * Minimal EIP-1193 client for the injected browser wallet (MetaMask).
 * No dependency: every call goes through `provider.request`.
 */

export const MAINNET_CHAIN_ID = "0x1";

export interface Eip1193Provider {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
  on?(event: string, listener: (...args: unknown[]) => void): void;
  removeListener?(event: string, listener: (...args: unknown[]) => void): void;
  isMetaMask?: boolean;
  providers?: Eip1193Provider[];
}

export type EthErrorKind =
  | "noWallet"
  | "rejected"
  | "wrongNetwork"
  | "requestPending"
  | "insufficientFunds"
  | "reverted"
  | "timeout"
  | "cancelled"
  | "failed";

/** Failure of a wallet call, reduced to a kind the UI can translate. */
export class EthError extends Error {
  readonly kind: EthErrorKind;
  readonly detail: string | undefined;
  constructor(kind: EthErrorKind, detail?: string) {
    super(detail ?? kind);
    this.name = "EthError";
    this.kind = kind;
    this.detail = detail;
  }
}

function readField(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

/** Maps any thrown value (EIP-1193 error codes first) to an EthError. */
export function toEthError(error: unknown): EthError {
  if (error instanceof EthError) return error;
  const code = readField(error, "code");
  const message = readField(error, "message");
  const text = typeof message === "string" ? message : "";
  if (code === 4001 || code === "ACTION_REJECTED") {
    return new EthError("rejected");
  }
  if (code === -32002) return new EthError("requestPending");
  if (/insufficient funds/i.test(text))
    return new EthError("insufficientFunds");
  return new EthError("failed", text ? text.slice(0, 180) : undefined);
}

/** The injected provider, preferring MetaMask when several wallets inject. */
export function getEthereumProvider(): Eip1193Provider | null {
  if (typeof window === "undefined") return null;
  const injected = (window as unknown as { ethereum?: Eip1193Provider })
    .ethereum;
  if (!injected) return null;
  if (Array.isArray(injected.providers)) {
    const metaMask = injected.providers.find((p) => p.isMetaMask === true);
    if (metaMask) return metaMask;
  }
  return injected;
}

async function request(
  provider: Eip1193Provider,
  method: string,
  params?: unknown[],
): Promise<unknown> {
  try {
    return await provider.request({ method, params });
  } catch (error) {
    throw toEthError(error);
  }
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string")
    : [];
}

/** Opens the wallet's connection prompt. */
export async function requestAccounts(p: Eip1193Provider): Promise<string[]> {
  return stringList(await request(p, "eth_requestAccounts"));
}

/** Already authorised accounts; never opens a prompt. */
export async function listAccounts(p: Eip1193Provider): Promise<string[]> {
  return stringList(await request(p, "eth_accounts"));
}

export async function getChainId(p: Eip1193Provider): Promise<string> {
  const id = await request(p, "eth_chainId");
  return typeof id === "string" ? id.toLowerCase() : "";
}

export async function switchToMainnet(p: Eip1193Provider): Promise<void> {
  await request(p, "wallet_switchEthereumChain", [
    { chainId: MAINNET_CHAIN_ID },
  ]);
}

/** Drops the site's permission in the wallet; failures are not important. */
export async function revokePermissions(p: Eip1193Provider): Promise<void> {
  await request(p, "wallet_revokePermissions", [{ eth_accounts: {} }]);
}

/** Quantity form "0x…" of a non-negative integer. */
export function toQuantity(value: bigint): string {
  return `0x${value.toString(16)}`;
}

/** Integer behind an eth_call or eth_getBalance result. */
export function hexToBigInt(value: unknown): bigint {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]*$/.test(value)) {
    throw new EthError("failed");
  }
  return value === "0x" ? 0n : BigInt(value);
}

export async function ethCall(
  p: Eip1193Provider,
  to: string,
  data: string,
): Promise<bigint> {
  return hexToBigInt(await request(p, "eth_call", [{ to, data }, "latest"]));
}

export async function getEthBalance(
  p: Eip1193Provider,
  account: string,
): Promise<bigint> {
  return hexToBigInt(await request(p, "eth_getBalance", [account, "latest"]));
}

export interface EthTransaction {
  from: string;
  to: string;
  data: string;
  /** Quantity "0x…" of wei to send. */
  value?: string;
}

/** Asks the wallet to sign and send; resolves with the transaction hash. */
export async function sendTransaction(
  p: Eip1193Provider,
  tx: EthTransaction,
): Promise<string> {
  const hash = await request(p, "eth_sendTransaction", [tx]);
  if (typeof hash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(hash)) {
    throw new EthError("failed");
  }
  return hash;
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/** Polls until the transaction is mined; throws "reverted" on status 0. */
export async function waitForReceipt(
  p: Eip1193Provider,
  hash: string,
  isCancelled: () => boolean,
  timeoutMs = 10 * 60_000,
  intervalMs = 4_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (isCancelled()) throw new EthError("cancelled");
    const receipt = await request(p, "eth_getTransactionReceipt", [hash]);
    if (receipt) {
      if (readField(receipt, "status") === "0x0") {
        throw new EthError("reverted");
      }
      return;
    }
    await sleep(intervalMs);
  }
  throw new EthError("timeout");
}

export function isAddress(value: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(value);
}

/** "0x1234…abcd" form of an address. */
export function shortAddress(address: string): string {
  return address.length > 12
    ? `${address.slice(0, 6)}…${address.slice(-4)}`
    : address;
}

const NETWORK_NAMES: Record<string, string> = {
  "0xaa36a7": "Sepolia",
  "0x89": "Polygon",
  "0xa": "OP Mainnet",
  "0xa4b1": "Arbitrum One",
  "0x2105": "Base",
  "0x38": "BNB Smart Chain",
};

/** Proper name of a known non-mainnet network, or null. */
export function knownNetworkName(chainId: string): string | null {
  return NETWORK_NAMES[chainId] ?? null;
}

/** Decimal chain id text, or the raw value when it does not parse. */
export function chainIdDecimal(chainId: string): string {
  const parsed = Number.parseInt(chainId, 16);
  return Number.isNaN(parsed) ? chainId : String(parsed);
}
