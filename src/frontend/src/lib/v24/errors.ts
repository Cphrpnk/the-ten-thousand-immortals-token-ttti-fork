import type { Principal } from "@icp-sdk/core/principal";
import type {
  ApproveError,
  ClientTxKey,
  DexResult,
  ProtocolError,
  TransferError,
} from "../../declarations/v24";
import { formatUnits } from "../token";

let txNonceCounter = 0n;

/**
 * Build a unique deterministic-shape ClientTxKey for idempotent v2.4 canister updates
 * (deposit, deposit_is, withdraw, withdraw_is, mint, swap, pledge, burn).
 */
export function newClientTxKey(caller: Principal): ClientTxKey {
  txNonceCounter += 1n;
  const entropy = BigInt(Math.floor(Math.random() * 1_000_000));
  return {
    caller,
    client_created_at_ns: BigInt(Date.now()) * 1_000_000n,
    client_nonce: txNonceCounter * 1_000_000n + entropy,
  };
}

export function formatProtocolError(err: ProtocolError): string {
  if ("PhaseNotActive" in err) {
    return `Protocol phase not active: ${err.PhaseNotActive}`;
  }
  if ("CapReached" in err) return `Cap reached: ${err.CapReached}`;
  if ("Overflow" in err) return `Arithmetic overflow: ${err.Overflow}`;
  if ("Paused" in err) return `Protocol paused: ${err.Paused}`;
  if ("InvalidInput" in err) return `Invalid input: ${err.InvalidInput}`;
  if ("Busy" in err) return `Canister busy — please retry: ${err.Busy}`;
  if ("LiquidityLimit" in err) {
    return `Liquidity limit reached: ${err.LiquidityLimit}`;
  }
  if ("DuplicateTx" in err) {
    return `Transaction already submitted (key: ${err.DuplicateTx.key}).`;
  }
  if ("CooldownActive" in err) {
    return `Cooldown active: ${err.CooldownActive}`;
  }
  if ("NotFound" in err) return `Not found: ${err.NotFound}`;
  if ("InsufficientEscrowBalance" in err) {
    return `Insufficient DEX escrow balance (available: ${err.InsufficientEscrowBalance.available.toString()}, required: ${err.InsufficientEscrowBalance.required.toString()}).`;
  }
  if ("NotRevivable" in err) return `Not revivable: ${err.NotRevivable}`;
  if ("BelowThreshold" in err) return `Below threshold: ${err.BelowThreshold}`;
  if ("LedgerError" in err) return `Ledger call failed: ${err.LedgerError}`;
  if ("Unauthorized" in err) return `Unauthorized: ${err.Unauthorized}`;
  if ("MachineCapacity" in err) {
    return `Machine capacity exceeded: ${err.MachineCapacity}`;
  }
  if ("OffParity" in err) return `Off parity: ${err.OffParity}`;
  if ("PaymentPending" in err) {
    return `Payment already pending: ${err.PaymentPending}`;
  }
  if ("ForbiddenPair" in err) return `Forbidden pair: ${err.ForbiddenPair}`;
  if ("WindowClosed" in err) return `Window closed: ${err.WindowClosed}`;
  if ("OracleStaleOrUnavailable" in err) {
    return `Oracle price stale or unavailable: ${err.OracleStaleOrUnavailable}`;
  }
  if ("ImpactExceeded" in err) {
    return `Price impact exceeded: ${err.ImpactExceeded}`;
  }
  if ("NotImplemented" in err) return `Not implemented: ${err.NotImplemented}`;
  if ("Quarantined" in err) return `Pool quarantined: ${err.Quarantined}`;
  if ("SlippageExceeded" in err) {
    return `Slippage exceeded: ${err.SlippageExceeded}`;
  }
  if ("Pending" in err) return `Operation pending: ${err.Pending}`;
  return "Unknown protocol error.";
}

export function unwrapDexResult<T>(res: DexResult<T>): T {
  if ("Err" in res) {
    throw new Error(formatProtocolError(res.Err));
  }
  return res.Ok;
}

export function formatTransferError(
  err: TransferError,
  symbol: string,
  decimals: number,
): string {
  if ("BadFee" in err) {
    return `Unexpected ledger fee for ${symbol}: expected ${formatUnits(err.BadFee.expected_fee, decimals)} ${symbol}.`;
  }
  if ("BadBurn" in err) {
    return `Burn amount below minimum (${formatUnits(err.BadBurn.min_burn_amount, decimals)} ${symbol}).`;
  }
  if ("InsufficientFunds" in err) {
    return `Insufficient ${symbol} balance (available: ${formatUnits(err.InsufficientFunds.balance, decimals)} ${symbol}).`;
  }
  if ("TooOld" in err) return "Transfer request timestamp expired; retry.";
  if ("CreatedInFuture" in err) {
    return "Transfer timestamp is ahead of ledger time.";
  }
  if ("TemporarilyUnavailable" in err) {
    return `${symbol} ledger temporarily unavailable; please retry.`;
  }
  if ("Duplicate" in err) {
    return `Duplicate transfer (already executed at block #${err.Duplicate.duplicate_of.toString()}).`;
  }
  if ("GenericError" in err) {
    return `${symbol} ledger error (${err.GenericError.error_code.toString()}): ${err.GenericError.message}`;
  }
  return `Transfer failed on ${symbol} ledger.`;
}

export function formatApproveError(
  err: ApproveError,
  symbol: string,
  decimals: number,
): string {
  if ("InsufficientFunds" in err) {
    return `Insufficient ${symbol} to pay the approval fee (balance: ${formatUnits(err.InsufficientFunds.balance, decimals)} ${symbol}).`;
  }
  if ("BadFee" in err) {
    return `Expected approval fee ${formatUnits(err.BadFee.expected_fee, decimals)} ${symbol}.`;
  }
  if ("AllowanceChanged" in err) {
    return `Allowance changed concurrently to ${formatUnits(err.AllowanceChanged.current_allowance, decimals)} ${symbol}; please retry.`;
  }
  if ("Expired" in err) return "Approval request expired; retry.";
  if ("TooOld" in err) return "Approval timestamp too old; retry.";
  if ("CreatedInFuture" in err) {
    return "Approval timestamp is ahead of ledger time.";
  }
  if ("Duplicate" in err) {
    return `Duplicate approval (block #${err.Duplicate.duplicate_of.toString()}).`;
  }
  if ("TemporarilyUnavailable" in err) {
    return `${symbol} ledger temporarily unavailable.`;
  }
  if ("GenericError" in err) {
    return `${symbol} approval error (${err.GenericError.error_code.toString()}): ${err.GenericError.message}`;
  }
  return `Approval failed on ${symbol} ledger.`;
}

function normalizeSubaccount(sub: Uint8Array | undefined): Uint8Array | null {
  if (!sub || sub.length === 0 || sub.every((b) => b === 0)) return null;
  return sub;
}

/**
 * True when `target` resolves to the exact same (owner, subaccount) pair as `mintingAccount`
 * returned by `icrc1_minting_account()`, treating absent and all-zero subaccounts equivalently.
 */
export function isMintingAccountTarget(
  target: { owner: Principal; subaccount?: Uint8Array },
  mintingAccount:
    | { owner: Principal; subaccount: [] | [Uint8Array] }
    | null
    | undefined,
): boolean {
  if (!mintingAccount) return false;
  if (target.owner.toText() !== mintingAccount.owner.toText()) return false;
  const targetSub = normalizeSubaccount(target.subaccount);
  const mintSub = normalizeSubaccount(mintingAccount.subaccount[0]);
  if (!targetSub && !mintSub) return true;
  if (!targetSub || !mintSub || targetSub.length !== mintSub.length) {
    return false;
  }
  return targetSub.every((b, i) => b === mintSub[i]);
}
