import RouterLib "../src/backend/lib/router";

// ICPSWAP-AUTO: a stuck ICPSwap balance is withdrawn only when the unused
// balance covers every stuck swap of the pool, per token.
let A = "ryjl3-tyaaa-aaaaa-aaaba-cai";
let B = "xevnm-gaaaa-aaaar-qafnq-cai";
assert RouterLib.balanceCovers([(A, 100), (A, 50), (B, 7)], A, B, 150, 7) == null;
assert RouterLib.balanceCovers([(A, 100), (A, 50)], A, B, 149, 1_000) != null;
assert RouterLib.balanceCovers([(B, 8)], A, B, 1_000, 7) != null;
assert RouterLib.balanceCovers([("other", 1)], A, B, 1_000, 1_000) != null;
assert RouterLib.balanceCovers([], A, B, 0, 0) == null;
