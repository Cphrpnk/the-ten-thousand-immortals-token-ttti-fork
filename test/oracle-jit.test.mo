import OracleLib "../src/backend/lib/oracle";
import OracleTypes "../src/backend/types/oracle";
import GuaranteeLib "../src/backend/lib/guarantee";
import Types "../src/backend/types/guarantee";

// ORACLE-JIT: pure rules of the fresh rates (lib/oracle.mo) and of the safe
// partial redemption (lib/guarantee.mo), run in the interpreter.

let S : Int = 1_000_000_000; // 1 s in ns
let NOW : Int = 1_800_000_000 * S;
let USD : Nat = 100_000_000; // 1 USD, USD e8

func store(usdE8 : Nat, source : OracleTypes.PriceSource, fetchedAt : Int) : OracleLib.OracleStore {
  {
    var usdE8;
    var source;
    var fetchedAt;
    var validUntil = fetchedAt + OracleLib.VALID_FOR_NS;
    var lastError = null;
    var lastSuccessAt = ?fetchedAt;
  };
};

func obs(usdE8 : Nat, source : OracleTypes.PriceSource, fetchedAt : Int) : ?OracleTypes.SecondSourceObservation {
  ?{ source; usdE8; fetchedAt };
};

func isOk(r : { #ok : OracleTypes.FreshRate; #err : Text }) : Bool {
  switch (r) { case (#ok(_)) true; case (#err(_)) false };
};

// --- gapBps ---------------------------------------------------------------------
assert OracleLib.gapBps(100, 100) == 0;
assert OracleLib.gapBps(100, 102) == 200;
assert OracleLib.gapBps(102, 100) == 200;
assert OracleLib.gapBps(1_000_000, 1_020_001) == 201; // rounded up
assert OracleLib.gapBps(0, 5) == 10_000;

// --- freshRate --------------------------------------------------------------------
let MAX = OracleLib.FRESH_MAX_AGE_NS;
// Read 10 s ago, control from the other feed read now, 1 % apart: fresh.
do {
  let r = OracleLib.freshRate(store(10 * USD, #coinbase, NOW - 10 * S), obs(1010 * USD / 100, #coingecko, NOW), #icp, NOW, MAX);
  switch (r) {
    case (#ok(f)) {
      assert f.usdE8 == 10 * USD;
      assert f.source == #coinbase;
      assert f.controlSource == #coingecko;
      assert f.differenceBps == 100;
      assert f.readAt == NOW - 10 * S;
    };
    case (#err(_)) assert false;
  };
};
// Exactly 30 s old: accepted; 31 s: refused.
assert isOk(OracleLib.freshRate(store(10 * USD, #coinbase, NOW - 30 * S), obs(10 * USD, #coingecko, NOW), #icp, NOW, MAX));
assert not isOk(OracleLib.freshRate(store(10 * USD, #coinbase, NOW - 31 * S), obs(10 * USD, #coingecko, NOW), #icp, NOW, MAX));
// No control, or a control from the same feed: refused.
assert not isOk(OracleLib.freshRate(store(10 * USD, #coinbase, NOW), null, #icp, NOW, MAX));
assert not isOk(OracleLib.freshRate(store(10 * USD, #coinbase, NOW), obs(10 * USD, #coinbase, NOW), #icp, NOW, MAX));
// Control read 5 minutes ago: accepted; 5 minutes and 1 s: refused.
assert isOk(OracleLib.freshRate(store(10 * USD, #coinbase, NOW), obs(10 * USD, #coingecko, NOW - 300 * S), #icp, NOW, MAX));
assert not isOk(OracleLib.freshRate(store(10 * USD, #coinbase, NOW), obs(10 * USD, #coingecko, NOW - 301 * S), #icp, NOW, MAX));
// Sources 2 % apart: accepted; above 2 %: refused.
assert isOk(OracleLib.freshRate(store(100 * USD, #coingecko, NOW), obs(102 * USD, #coinbase, NOW), #ckbtc, NOW, MAX));
assert not isOk(OracleLib.freshRate(store(100 * USD, #coingecko, NOW), obs(10_201 * USD / 100, #coinbase, NOW), #ckbtc, NOW, MAX));
// No rate at all: refused.
assert not isOk(OracleLib.freshRate(store(0, #none, 0), obs(10 * USD, #coingecko, NOW), #icp, NOW, MAX));

// --- needsFreshRead ------------------------------------------------------------------
// Main read 20 s ago and control read 1 minute ago: reused.
assert not OracleLib.needsFreshRead(store(10 * USD, #coinbase, NOW - 20 * S), obs(10 * USD, #coingecko, NOW - 60 * S), NOW);
// Main read 26 s ago (beyond the 25 s reuse window): read again.
assert OracleLib.needsFreshRead(store(10 * USD, #coinbase, NOW - 26 * S), obs(10 * USD, #coingecko, NOW), NOW);
// Control older than 5 minutes, missing or from the same feed: read again.
assert OracleLib.needsFreshRead(store(10 * USD, #coinbase, NOW), obs(10 * USD, #coingecko, NOW - 301 * S), NOW);
assert OracleLib.needsFreshRead(store(10 * USD, #coinbase, NOW), null, NOW);
assert OracleLib.needsFreshRead(store(10 * USD, #coinbase, NOW), obs(10 * USD, #coinbase, NOW), NOW);

// --- rateUsesPage --------------------------------------------------------------------
do {
  let uses = OracleLib.newRateUseStore();
  let rate : OracleTypes.FreshRate = { token = #icp; usdE8 = 10 * USD; source = #coinbase; readAt = NOW; controlSource = #coingecko; controlUsdE8 = 10 * USD; controlReadAt = NOW; differenceBps = 0 };
  for (i in [1, 2, 3, 4, 5].values()) { OracleLib.recordRateUse(uses, #mint, i, rate, NOW) };
  let p1 = OracleLib.rateUsesPage(uses, null, 2);
  assert p1.items.size() == 2;
  assert p1.items[0].n == 5;
  assert p1.items[1].n == 4;
  assert p1.nextCursor == ?4;
  let p2 = OracleLib.rateUsesPage(uses, p1.nextCursor, 2);
  assert p2.items[0].n == 3;
  let p3 = OracleLib.rateUsesPage(uses, ?2, 2);
  assert p3.items.size() == 1;
  assert p3.items[0].ref == 1;
  assert p3.nextCursor == null;
};

// --- safePayoutPlan ------------------------------------------------------------------
let TOKEN : Nat = 1_000_000; // 1 ckUSDC / ckUSDT (6 decimals, rate 1e8 = 1 USD)
let ONE : Nat = 100_000_000; // 1 TTTI-T

func line(token : Types.PayToken, tokens : Nat, rate : ?Nat) : Types.ReserveTokenLine {
  let value = switch (rate) {
    case (?r) tokens * TOKEN * r / TOKEN;
    case null 0;
  };
  { token; balance = tokens * TOKEN; rateUsdE8 = rate; valueUsdE8 = value };
};

// Every token with a balance has a rate: same answer as payoutPlan.
do {
  let lines = [line(#ckusdc, 6_000, ?USD), line(#ckusdt, 6_000, ?USD)];
  let a = GuaranteeLib.safePayoutPlan(lines, ONE, ONE);
  let b = GuaranteeLib.payoutPlan(lines, ONE, ONE);
  switch (a, b) {
    case (#ok(x), #ok(y)) {
      assert x.payoutUsdE8 == y.payoutUsdE8;
      assert x.payoutUsdE8 == 10_000 * USD;
      assert x.payouts.size() == y.payouts.size();
    };
    case _ assert false;
  };
};
// ckUSDT without a fresh rate, but ckUSDC alone covers 10 000 USD x the
// circulation: paid 10 000 USD per TTTI-T, in ckUSDC only.
do {
  let lines = [line(#ckusdc, 12_000, ?USD), line(#ckusdt, 3_000, null)];
  switch (GuaranteeLib.safePayoutPlan(lines, ONE, ONE / 2)) {
    case (#ok(p)) {
      assert p.payoutUsdE8 == 5_000 * USD;
      assert p.payouts.size() == 1;
      assert p.payouts[0].token == #ckusdc;
    };
    case (#err(_)) assert false;
  };
};
// The tokens with a fresh rate do not cover 10 000 USD x the circulation:
// refused, naming the token without a rate.
do {
  let lines = [line(#ckusdc, 9_000, ?USD), line(#ckusdt, 3_000, null)];
  switch (GuaranteeLib.safePayoutPlan(lines, ONE, ONE / 2)) {
    case (#err(#rateUnavailable(t))) assert t == #ckusdt;
    case _ assert false;
  };
};
// A token without a rate but without a balance does not matter.
do {
  let lines = [line(#ckusdc, 8_000, ?USD), line(#ckusdt, 0, null)];
  switch (GuaranteeLib.safePayoutPlan(lines, ONE, ONE)) {
    case (#ok(p)) assert p.payoutUsdE8 == 8_000 * USD; // reserve share below parity
    case (#err(_)) assert false;
  };
};
