/**
 * Hand-encoded Ethereum calldata (ABI encoding of static types only).
 * Selectors are the first four bytes of keccak256 of the signature.
 */

/** approve(address,uint256) */
const SELECTOR_APPROVE = "095ea7b3";
/** allowance(address,address) */
const SELECTOR_ALLOWANCE = "dd62ed3e";
/** balanceOf(address) */
const SELECTOR_BALANCE_OF = "70a08231";
/** depositEth(bytes32,bytes32) on the deposit-with-subaccount helper */
const SELECTOR_DEPOSIT_ETH = "17c819c4";
/** depositErc20(address,uint256,bytes32,bytes32) on the same helper */
const SELECTOR_DEPOSIT_ERC20 = "db9751af";

const UINT256_LIMIT = 2n ** 256n;

function encodeAddress(address: string): string {
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
    throw new Error("Invalid Ethereum address");
  }
  return address.slice(2).toLowerCase().padStart(64, "0");
}

function encodeUint(value: bigint): string {
  if (value < 0n || value >= UINT256_LIMIT) {
    throw new Error("Amount out of range");
  }
  return value.toString(16).padStart(64, "0");
}

function encodeBytes32(value: string): string {
  if (!/^0x[0-9a-fA-F]{64}$/.test(value)) {
    throw new Error("Invalid 32-byte value");
  }
  return value.slice(2).toLowerCase();
}

export function encodeBalanceOf(owner: string): string {
  return `0x${SELECTOR_BALANCE_OF}${encodeAddress(owner)}`;
}

export function encodeAllowance(owner: string, spender: string): string {
  return `0x${SELECTOR_ALLOWANCE}${encodeAddress(owner)}${encodeAddress(spender)}`;
}

export function encodeApprove(spender: string, amount: bigint): string {
  return `0x${SELECTOR_APPROVE}${encodeAddress(spender)}${encodeUint(amount)}`;
}

/** Native ETH deposit; the amount travels as the transaction value. */
export function encodeDepositEth(
  principalBytes32: string,
  subaccountBytes32: string,
): string {
  return `0x${SELECTOR_DEPOSIT_ETH}${encodeBytes32(principalBytes32)}${encodeBytes32(subaccountBytes32)}`;
}

export function encodeDepositErc20(
  tokenContract: string,
  amount: bigint,
  principalBytes32: string,
  subaccountBytes32: string,
): string {
  return `0x${SELECTOR_DEPOSIT_ERC20}${encodeAddress(tokenContract)}${encodeUint(amount)}${encodeBytes32(principalBytes32)}${encodeBytes32(subaccountBytes32)}`;
}
