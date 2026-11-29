import { Principal } from "@icp-sdk/core/principal";
import type { Account } from "../../backend";
import { DexToken } from "../../backend";
import type { DexCustodyAccount } from "../../hooks/useLedgerCounterparties";
import type walletEn from "../../i18n/split/wallet/en";
import {
  type AccountTextError,
  decodeAccountText,
  parseSubaccountHex,
} from "../../lib/token";

type WalletDict = typeof walletEn;

export type RecipientResolution =
  | { ok: true; account: Account }
  | { ok: false; message: string };

/** Refusal message for an address or sub-account decoding error. */
export function accountErrorMessage(
  reason: AccountTextError,
  t: WalletDict,
): string {
  switch (reason) {
    case "empty":
    case "malformed":
      return t.errRecipient;
    case "invalidPrincipal":
      return t.errRecipientPrincipal;
    case "checksumFormat":
      return t.errRecipientChecksumFormat;
    case "badChecksum":
      return t.errRecipientChecksum;
    case "hexInvalid":
      return t.errRecipientHex;
    case "hexUppercase":
      return t.errRecipientHexCase;
    case "hexTooLong":
      return t.errRecipientHexLength;
    case "leadingZeros":
      return t.errRecipientLeadingZeros;
    case "zeroSubaccount":
      return t.errRecipientZeroSub;
  }
}

function isZero(sub: Uint8Array | undefined): boolean {
  return !sub || sub.every((b) => b === 0);
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/**
 * Recipient account from the address text (plain principal or ICRC-1 long
 * form) and the optional sub-account hex field. A sub-account given both in
 * the address and in the field must be identical.
 */
export function resolveRecipient(
  addressText: string,
  subaccountText: string,
  t: WalletDict,
): RecipientResolution {
  const decoded = decodeAccountText(addressText);
  if (!decoded.ok) {
    return { ok: false, message: accountErrorMessage(decoded.reason, t) };
  }
  const field = parseSubaccountHex(subaccountText);
  if (!field.ok) return { ok: false, message: t.errSubaccountField };
  const fromAddress = decoded.account.subaccount;
  const fromField =
    field.subaccount && !isZero(field.subaccount) ? field.subaccount : null;
  if (decoded.longForm && fromAddress) {
    if (fromField && !sameBytes(fromField, fromAddress)) {
      return { ok: false, message: t.errSubaccountConflict };
    }
    return { ok: true, account: decoded.account };
  }
  return {
    ok: true,
    account: fromField
      ? { owner: decoded.account.owner, subaccount: fromField }
      : { owner: decoded.account.owner },
  };
}

const DEX_SYMBOLS: Record<DexToken, string> = {
  [DexToken.icp]: "ICP",
  [DexToken.tttiT]: "TTTI-T",
  [DexToken.ckbtc]: "ckBTC",
  [DexToken.cketh]: "ckETH",
  [DexToken.ckusdc]: "ckUSDC",
  [DexToken.ckusdt]: "ckUSDT",
};

const USER_DEPOSIT_TAG = 0xdd;

function asciiOf(sub: Uint8Array): string | null {
  if (!sub.every((b) => b >= 0x20 && b < 0x7f)) return null;
  return String.fromCharCode(...sub);
}

/**
 * Label of one of the app's own accounts (owner = the contract), or null when
 * the account belongs to someone else. Custody accounts are matched against
 * getDexCustodyAccounts first, then by their known ASCII prefixes.
 */
export function appAccountLabel(
  account: Account,
  contractText: string | undefined,
  custody: ReadonlyArray<DexCustodyAccount>,
  t: WalletDict,
): string | null {
  if (!contractText || account.owner.toText() !== contractText) return null;
  const sub = account.subaccount;
  if (!sub || isZero(sub)) return t.appAccountContract;
  for (const entry of custody) {
    const other = entry.account.subaccount;
    if (
      other &&
      entry.account.owner.toText() === contractText &&
      sameBytes(other, sub)
    ) {
      return t.appAccountCustody(DEX_SYMBOLS[entry.token]);
    }
  }
  if (sub[0] === USER_DEPOSIT_TAG) {
    const len = sub[1] ?? 0;
    if (len > 0 && len <= 29) {
      try {
        const user = Principal.fromUint8Array(sub.slice(2, 2 + len)).toText();
        return t.appAccountUserDeposit(user);
      } catch {
        return t.appAccountOther;
      }
    }
    return t.appAccountOther;
  }
  const ascii = asciiOf(sub);
  if (!ascii) return t.appAccountOther;
  if (ascii.startsWith("DEX-CUSTODY-")) {
    const symbol = ascii.slice("DEX-CUSTODY-".length).split("-")[0];
    return t.appAccountCustody(symbol);
  }
  if (ascii.startsWith("DEX-POOL-")) {
    const digits = ascii.slice("DEX-POOL-".length);
    return /^\d+$/.test(digits)
      ? t.appAccountPool(BigInt(digits).toString())
      : t.appAccountOther;
  }
  if (ascii.startsWith("DEX-REQUEST-")) return t.appAccountRequest;
  if (ascii.startsWith("DEX-PROTOCOL-")) return t.appAccountProtocolFees;
  if (ascii.startsWith("DEX-INJECTION-")) return t.appAccountInjection;
  if (ascii.startsWith("MINT-FEE-")) return t.appAccountMintFee;
  if (ascii.startsWith("CYCLES-RESERVE") || ascii.startsWith("CYCLES_RESERVE"))
    return t.appAccountCyclesReserve;
  if (ascii.startsWith("FEE-COLLECTOR-")) return t.appAccountFeeCollector;
  return t.appAccountOther;
}
