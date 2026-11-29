import { useSyncExternalStore } from "react";
import {
  EthError,
  MAINNET_CHAIN_ID,
  getChainId,
  getEthereumProvider,
  listAccounts,
  requestAccounts,
  revokePermissions,
  switchToMainnet as switchWalletToMainnet,
  toEthError,
} from "../lib/ethereum";
import type { Eip1193Provider } from "../lib/ethereum";

/**
 * MetaMask connection of this page. It is independent from the site session:
 * it never reads or changes the identity, the principal or the sign-in.
 */
export interface EthereumWalletState {
  account: string | null;
  chainId: string | null;
  connecting: boolean;
  switching: boolean;
  error: EthError | null;
}

const DISCONNECT_KEY = "ttti.ethWallet.disconnected";

function isDisconnected(): boolean {
  try {
    return window.localStorage.getItem(DISCONNECT_KEY) === "1";
  } catch {
    return false;
  }
}

function setDisconnected(value: boolean) {
  try {
    if (value) window.localStorage.setItem(DISCONNECT_KEY, "1");
    else window.localStorage.removeItem(DISCONNECT_KEY);
  } catch {
    // Storage can be blocked; the connection then only lasts for the page.
  }
}

let state: EthereumWalletState = {
  account: null,
  chainId: null,
  connecting: false,
  switching: false,
  error: null,
};
const listeners = new Set<() => void>();
let detach: (() => void) | null = null;

function update(patch: Partial<EthereumWalletState>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

async function restore(provider: Eip1193Provider) {
  try {
    const accounts = await listAccounts(provider);
    const chainId = await getChainId(provider);
    if (!isDisconnected()) update({ account: accounts[0] ?? null, chainId });
  } catch {
    // A silent restore never shows an error.
  }
}

function attach() {
  if (detach) return;
  const provider = getEthereumProvider();
  if (!provider) return;
  const onAccounts = (accounts: unknown) => {
    if (isDisconnected()) return;
    const first = Array.isArray(accounts) ? accounts[0] : undefined;
    update({ account: typeof first === "string" ? first : null });
  };
  const onChain = (id: unknown) => {
    if (typeof id === "string") update({ chainId: id.toLowerCase() });
  };
  provider.on?.("accountsChanged", onAccounts);
  provider.on?.("chainChanged", onChain);
  detach = () => {
    provider.removeListener?.("accountsChanged", onAccounts);
    provider.removeListener?.("chainChanged", onChain);
  };
  if (!isDisconnected()) void restore(provider);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) attach();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && detach) {
      detach();
      detach = null;
    }
  };
}

async function connect() {
  if (state.connecting) return;
  const provider = getEthereumProvider();
  if (!provider) {
    update({ error: new EthError("noWallet") });
    return;
  }
  attach();
  update({ connecting: true, error: null });
  try {
    setDisconnected(false);
    const accounts = await requestAccounts(provider);
    const chainId = await getChainId(provider);
    update({ account: accounts[0] ?? null, chainId, connecting: false });
  } catch (error) {
    update({ connecting: false, error: toEthError(error) });
  }
}

function disconnect() {
  setDisconnected(true);
  update({ account: null, error: null });
  const provider = getEthereumProvider();
  if (provider) void revokePermissions(provider).catch(() => undefined);
}

async function switchToMainnet() {
  const provider = getEthereumProvider();
  if (!provider || state.switching) return;
  update({ switching: true, error: null });
  try {
    await switchWalletToMainnet(provider);
    update({ chainId: await getChainId(provider), switching: false });
  } catch (error) {
    update({ switching: false, error: toEthError(error) });
  }
}

function getSnapshot(): EthereumWalletState {
  return state;
}

/** Shared MetaMask state: every panel sees the same connection. */
export function useEthereumWallet() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return {
    ...snapshot,
    available: getEthereumProvider() !== null,
    onMainnet: snapshot.chainId === MAINNET_CHAIN_ID,
    connect,
    disconnect,
    switchToMainnet,
  };
}
