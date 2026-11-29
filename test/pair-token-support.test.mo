import Principal "mo:core/Principal";
import DexLib "../src/backend/lib/dex";

// Pair requests: only tokens with internal DEX balances may form a pool.
//
//  1. ICP, ckBTC, ckUSDC and ckUSDT are accepted.
//  2. ckETH (no pools are built for it) and any other ledger are refused.
//  3. A refused ledger is exactly one that would give a pool without internal
//     balances (DexLib.poolDexToken returns null for it).

let ICP = Principal.fromText("ryjl3-tyaaa-aaaaa-aaaba-cai");
let CKBTC = Principal.fromText("mxzaz-hqaaa-aaaar-qaada-cai");
let CKUSDC = Principal.fromText("xevnm-gaaaa-aaaar-qafnq-cai");
let CKUSDT = Principal.fromText("cngnf-vqaaa-aaaar-qag4q-cai");
let CKETH = Principal.fromText("ss2fx-dyaaa-aaaar-qacoq-cai");
let OTHER = Principal.fromText("2ouva-viaaa-aaaaq-aaamq-cai");

for (p in [ICP, CKBTC, CKUSDC, CKUSDT].values()) {
  assert DexLib.isTradableLedger(p);
};
assert not DexLib.isTradableLedger(CKETH);
assert not DexLib.isTradableLedger(OTHER);

for (p in [ICP, CKBTC, CKUSDC, CKUSDT, CKETH, OTHER].values()) {
  let token = { ledger = #external(p); symbol = "X"; decimals : Nat8 = 8 };
  assert DexLib.isTradableLedger(p) == (DexLib.poolDexToken(token) != null);
};

assert DexLib.UNSUPPORTED_TOKEN_MESSAGE.size() > 0;
