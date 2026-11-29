import type { Principal } from "@icp-sdk/core/principal";
import {
  DepositErrorKind,
  DepositKind,
  DepositStage,
  Erc20Token,
  PayToken,
} from "../backend";
import type { DepositEntry, DepositTracking } from "../backend";
import { icpDashboardTxUrl } from "./explorer";

/** Tokens offered on the Ethereum deposit path, in display order. */
export const ERC20_TOKENS: readonly Erc20Token[] = [
  Erc20Token.usdt,
  Erc20Token.usdc,
  Erc20Token.eth,
];

/** Decimals of USDT, USDC, ckUSDT and ckUSDC. */
export const ERC20_DECIMALS = 6;
/** Decimals of native ETH and ckETH. */
export const ETH_DECIMALS = 18;

/** Decimals of the Ethereum asset behind `token`. */
export function erc20Decimals(token: Erc20Token): number {
  return token === Erc20Token.eth ? ETH_DECIMALS : ERC20_DECIMALS;
}

export interface Erc20Descriptor {
  token: Erc20Token;
  /** Symbol on Ethereum. */
  ethSymbol: string;
  /** Symbol of the ICP token the deposit becomes. */
  ckSymbol: string;
  /** Pay token the mint page uses for the converted amount. */
  payToken: PayToken;
}

const DESCRIPTORS: Record<Erc20Token, Erc20Descriptor> = {
  [Erc20Token.usdt]: {
    token: Erc20Token.usdt,
    ethSymbol: "USDT",
    ckSymbol: "ckUSDT",
    payToken: PayToken.ckusdt,
  },
  [Erc20Token.usdc]: {
    token: Erc20Token.usdc,
    ethSymbol: "USDC",
    ckSymbol: "ckUSDC",
    payToken: PayToken.ckusdc,
  },
  [Erc20Token.eth]: {
    token: Erc20Token.eth,
    ethSymbol: "ETH",
    ckSymbol: "ckETH",
    payToken: PayToken.cketh,
  },
};

export function erc20Descriptor(token: Erc20Token): Erc20Descriptor {
  return DESCRIPTORS[token];
}

/** Erc20 token behind a pay token, or null for ICP and ckBTC. */
export function erc20TokenOfPay(pay: PayToken): Erc20Token | null {
  if (pay === PayToken.ckusdt) return Erc20Token.usdt;
  if (pay === PayToken.ckusdc) return Erc20Token.usdc;
  if (pay === PayToken.cketh) return Erc20Token.eth;
  return null;
}

/** Etherscan page of an Ethereum transaction. */
export function etherscanTxUrl(hash: string): string {
  return `https://etherscan.io/tx/${encodeURIComponent(hash)}`;
}

/** Newest deposit on the tracking, or null before any deposit. */
export function latestErc20Deposit(
  tracking: DepositTracking,
): DepositEntry | null {
  return tracking.deposits[0] ?? null;
}

/** True when one deposit of a `kind` flow is final. */
export function isErc20EntryTerminal(
  entry: DepositEntry,
  kind: DepositKind,
): boolean {
  switch (entry.stage) {
    case DepositStage.delivered:
    case DepositStage.refunded:
      return true;
    case DepositStage.ckTokenReceived:
      return kind === DepositKind.wallet;
    case DepositStage.error:
      return (
        entry.errorKind === DepositErrorKind.unrecoverable ||
        entry.errorKind === DepositErrorKind.valueTooSmall ||
        entry.errorKind === DepositErrorKind.tokenNotSupported
      );
    default:
      return false;
  }
}

/** Deposits that are not final yet, newest first. */
export function pendingErc20Deposits(
  tracking: DepositTracking,
): DepositEntry[] {
  return tracking.deposits.filter(
    (entry) => !isErc20EntryTerminal(entry, tracking.kind),
  );
}

/** True when every deposit is final; false with no deposit or a transient failure. */
export function isErc20Terminal(tracking: DepositTracking): boolean {
  if (latestErc20Deposit(tracking) === null) return false;
  if (
    tracking.stage === DepositStage.error &&
    tracking.errorKind === DepositErrorKind.minterUnavailable
  ) {
    return false;
  }
  return pendingErc20Deposits(tracking).length === 0;
}

/** A deposit was received and the newest one is not final yet. */
export function isErc20InProgress(
  tracking: DepositTracking | undefined,
): boolean {
  return (
    tracking !== undefined &&
    latestErc20Deposit(tracking) !== null &&
    !isErc20Terminal(tracking)
  );
}

/**
 * Amount of a held deposit still to convert. The backend fills netAmount only
 * at the delivered stage, so the held amount is paidAmount (set at detection).
 */
export function erc20HeldAmount(entry: DepositEntry): bigint {
  return entry.paidAmount;
}

/** Purchase deposits whose ck tokens the contract holds until the user mints. */
export function erc20HeldEntries(
  tracking: DepositTracking | undefined,
): DepositEntry[] {
  if (!tracking || tracking.kind !== DepositKind.purchase) return [];
  return tracking.deposits.filter(
    (entry) =>
      entry.stage === DepositStage.ckTokenReceived &&
      entry.conversionId === undefined &&
      entry.refund === undefined &&
      erc20HeldAmount(entry) > 0n,
  );
}

function stripHexPrefix(value: string): string {
  return value.startsWith("0x") || value.startsWith("0X")
    ? value.slice(2)
    : value;
}

/** 32-byte form "0x…" of a subaccount given in hex (left-padded with zeros). */
export function subaccountBytes32(hex: string): string {
  return `0x${stripHexPrefix(hex).toLowerCase().padStart(64, "0")}`;
}

/** ICP Dashboard page of a ledger transaction of the ck token behind `token`. */
export function erc20LedgerTxUrl(token: Erc20Token, block: bigint): string {
  return (
    icpDashboardTxUrl(DESCRIPTORS[token].payToken, block) ??
    "https://dashboard.internetcomputer.org"
  );
}

/** 32-byte form "0x…" of a principal: length byte, bytes, zero padding. */
export function principalBytes32(principal: Principal): string {
  const bytes = principal.toUint8Array();
  const padded = new Uint8Array(32);
  padded[0] = bytes.length;
  padded.set(bytes.slice(0, 31), 1);
  return `0x${Array.from(padded, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}
