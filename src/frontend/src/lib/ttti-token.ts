import {
  IS_SYMBOL,
  TOKEN_NAME,
  TTI_V24_SYMBOL,
  TTTI_DECIMALS,
  TTTI_SYMBOL,
} from "./token";
import type { TokenDescriptor } from "./tokenRegistry";

/** True for this app's governance/exchange token (v2.4 "TTI" or legacy "TTTI*"). */
export function isTttiToken(token: Pick<TokenDescriptor, "symbol">): boolean {
  const upper = token.symbol.toUpperCase();
  return upper === TTI_V24_SYMBOL || upper.startsWith("TTTI");
}

/** True for Immortal Soul ("IS"). */
export function isIsToken(token: Pick<TokenDescriptor, "symbol">): boolean {
  return token.symbol.toUpperCase() === IS_SYMBOL;
}

/** Normalize legacy TTTI-P descriptor while preserving canonical v2.4 TTI / IS metadata. */
export function normalizeToken(token: TokenDescriptor): TokenDescriptor {
  if (!isTttiToken(token)) return token;
  if (token.symbol.toUpperCase() === TTI_V24_SYMBOL) {
    return {
      ...token,
      decimals: token.decimals || TTTI_DECIMALS,
    };
  }
  return {
    ...token,
    name: TOKEN_NAME,
    symbol: TTTI_SYMBOL,
    decimals: TTTI_DECIMALS,
  };
}
