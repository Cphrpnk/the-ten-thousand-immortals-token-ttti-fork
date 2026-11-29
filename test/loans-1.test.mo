import Array "mo:core/Array";
import Debug "mo:core/Debug";
import Blob "mo:core/Blob";
import List "mo:core/List";
import Map "mo:core/Map";
import Nat8 "mo:core/Nat8";
import Principal "mo:core/Principal";
import Set "mo:core/Set";
import Time "mo:core/Time";
import DexLib "../src/backend/lib/dex";
import GuaranteeLib "../src/backend/lib/guarantee";
import IcrcLib "../src/backend/lib/icrc";
import IcrcTypes "../src/backend/types/icrc";
import LoansLib "../src/backend/lib/loans";
import OracleLib "../src/backend/lib/oracle";
import RetryLib "../src/backend/lib/retry";
import CyclesReserveLib "../src/backend/lib/cycles-reserve";
import BatchTypes "../src/backend/types/dex-batch";
import DexTypes "../src/backend/types/dex";
import GuaranteeTypes "../src/backend/types/guarantee";
import IndicatorTypes "../src/backend/types/dex-indicators";
import LoanTypes "../src/backend/types/loans";
import ReserveTypes "../src/backend/types/dex-reserve";
import RetryTypes "../src/backend/types/retry";

// LOANS-1: the loan rules on real stores (ledger, guarantee accounts, DEX
// pool and balances, price samples). The async parts (fresh rate read, wallet
// sends, DD deposits) cannot run in the interpreter: their synchronous cores
// executeBorrow, applyRepayment and closeIfRepaid are called directly.

func indicatorsStore() : IndicatorTypes.IndicatorsStore {
  {
    var snapshot = null;
    var lastComputedAt = null;
    var lastError = null;
    var lastSuccessAt = null;
    var recordingSince = null;
    activity = Map.empty<Nat, IndicatorTypes.PoolActivity>();
  };
};

func newBatch() : BatchTypes.BatchStore {
  {
    var batchSize = 25;
    reserve = {
      var active = false;
      var runId = 0;
      var startedAt = null;
      var targetIndex = 0;
      var accountIndex = 0;
      var partialLedger = 0;
      var owedSnapshot = null;
      var accountsToCompare = 0;
      var accountsCompared = 0;
      var excludedZero = 0;
      var unreadable = 0;
      var lastBatchAt = null;
      var batches = 0;
      var totalBatches = 0;
    };
    sweep = {
      var active = false;
      var runId = 0;
      var startedAt = null;
      var tokenIndex = 0;
      var accountIndex = 0;
      var batches = 0;
      var lastBatchAt = null;
      progress = Map.empty();
    };
    var alert = null;
    var nextAlertId = 0;
    alertHistory = List.empty();
    zeroed = Map.empty();
    reread = {
      var active = false;
      var runId = 0;
      var startedAt = null;
      var lastKey = null;
      var read = 0;
      var reincluded = 0;
      var unreadable = 0;
      var lastBatchAt = null;
      var lastFinishedAt = null;
    };
  };
};

func newReserveStore() : ReserveTypes.DexReserveStore {
  {
    var lastCheck = null;
    history = List.empty();
    pause = { var paused = false; var reason = null; var resumed = null };
    var accounts = [];
    accountHistory = List.empty();
    var pauseAccount = null;
  };
};

let ONE : Nat = 100_000_000; // one whole TTTI-T in base units
let USD : Nat = 100_000_000; // one USD in USD e8
let USDC : Nat = 1_000_000; // one ckUSDC in base units
let HOUR : Int = 3_600_000_000_000;

let canister = Principal.fromText("xevnm-gaaaa-aaaar-qafnq-cai");
func who(i : Nat) : Principal = Principal.fromBlob(Blob.fromArray([7, Nat8.fromNat(i)]));
let borrower = who(1);
let lender = who(2);
let holder = who(3);
let lender2 = who(4);

let tttiToken : DexTypes.PoolToken = { ledger = #internal; symbol = "TTTI-T"; decimals = 8 };
let usdcToken : DexTypes.PoolToken = { ledger = #external(Principal.fromText("xevnm-gaaaa-aaaar-qafnq-cai")); symbol = "ckUSDC"; decimals = 6 };

func oracleStore() : OracleLib.OracleStore {
  { var usdE8 = 0; var source = #none; var fetchedAt = 0; var validUntil = 0; var lastError = null; var lastSuccessAt = null };
};

type World = {
  ctx : LoansLib.LoanContext;
  ledger : IcrcLib.Ledger;
  dex : DexTypes.DexStore;
  balances : DexTypes.DexBalances;
  account : GuaranteeTypes.GuaranteeAccountStore;
  prices : List.List<{ at : Int; priceUsdE8 : Nat }>;
  usdcRate : OracleLib.OracleStore;
  allowances : Map.Map<Principal, Nat>;
};

// A world at time `now`: 0.5 TTTI-T minted (0.1 to the borrower, 0.4 to a
// holder), 5 000 USD of ckUSDC in the reserve (10 000 USD per TTTI-T), one
// TTTI-T / ckUSDC pool with 0.3 TTTI-T of which the lender's position (100)
// holds 90 % and the second lender's (101) 10 %, and a 30-minute price of
// `priceUsd` USD.
func world(now : Int, priceUsd : Nat) : World {
  let ledger : IcrcLib.Ledger = {
    balances = Map.empty();
    approvals = Map.empty();
    blocks = Map.empty();
    state = { var totalSupply = 0; var fee = 0; var nextBlockIndex = 0; legacyBlockBoundary = 0; var lastBlockHash = null };
    dedup = Map.empty();
    dedupQueue = Map.empty();
  };
  // Balances set directly: writing a block certifies the tip, which the
  // interpreter cannot do.
  mint(ledger, borrower, ONE / 10);
  mint(ledger, holder, 4 * ONE / 10);
  let account = Map.empty<GuaranteeTypes.TokenKey, Nat>();
  GuaranteeLib.creditAccount(account, #ckusdc, 5_000 * USDC);
  let balances : DexTypes.DexBalances = Map.empty();
  let pools = Map.empty<Nat, DexTypes.Pool>();
  pools.add(1, {
    id = 1;
    token0 = tttiToken;
    token1 = usdcToken;
    feeTier = #bps30;
    kind = #tttiPair;
    status = #active;
    createdAt = 0;
    subaccount = Blob.fromArray([]);
    minimumLocked = { token0 = null; token1 = null };
    newPairBadgeUntil = null;
    requestId = null;
    removedAt = null;
    reserve0 = 3 * ONE / 10;
    reserve1 = 3_000 * USDC;
    totalShares = 1_000;
    lockedShares = 100;
    protocolFee0 = 0;
    protocolFee1 = 0;
    lockedFeesPaid0 = 0;
    lockedFeesPaid1 = 0;
  });
  let positions = Map.empty<Nat, DexTypes.Position>();
  positions.add(100, {
    id = 100;
    poolId = 1;
    owner = lender;
    shares = 900;
    createdAt = 0;
    lockDurationNs = 0;
    unlockAt = 0;
    isCreator = false;
    lockStartedAt = 0;
    relayReceivedNs = 0;
    feesCollected0 = 0;
    feesCollected1 = 0;
    mintShareE6 = 0;
  });
  positions.add(101, {
    id = 101;
    poolId = 1;
    owner = lender2;
    shares = 100;
    createdAt = 0;
    lockDurationNs = 0;
    unlockAt = 0;
    isCreator = false;
    lockStartedAt = 0;
    relayReceivedNs = 0;
    feesCollected0 = 0;
    feesCollected1 = 0;
    mintShareE6 = 0;
  });
  let dex : DexTypes.DexStore = {
    pools;
    requests = Map.empty();
    lastRefusalAt = Map.empty();
    var nextPoolId = 2;
    var nextRequestId = 1;
    positions;
    var nextPositionId = 102;
    removals = Map.empty();
    icpswapSamples = Map.empty();
    referenceReadings = Map.empty();
    poolPositions = Map.empty();
    fees = { var dayStart = 0; var nextSharingAt = 0; pots = Map.empty(); locks = Map.empty(); unpaid = Map.empty() };
  };
  // The contract's own DEX balance holds the reserve.
  RetryLib_credit(balances, canister, #ckusdc, 5_000 * USDC);
  let retry : RetryTypes.RetryStore = { var nextN = 0; forwards = Map.empty(); shares = Map.empty(); refunds = Map.empty(); traces = Map.empty(); toRefund = Map.empty(); btcCosts = Map.empty() };
  let reserve = newReserveStore();
  let dexContext : RetryLib.DexContext = {
    retry;
    transfers = { deposits = Map.empty(); withdrawals = Map.empty(); pairRefunds = Map.empty(); liquidations = Map.empty() };
    balances;
    dex;
    payments = Map.empty();
    ledger;
    locks = Set.empty<Text>();
    canister;
    pause = reserve.pause;
    indicators = indicatorsStore();
    batch = newBatch();
    onWithdrawal = func(_ : Nat, _ : DexTypes.DexTransferStatus) {};
    wallet = { payouts = Map.empty(); carries = Map.empty(); var balanceSweepAt = null };
  };
  let usdcRate = oracleStore();
  usdcRate.usdE8 := USD;
  usdcRate.fetchedAt := now;
  usdcRate.validUntil := now + 1_000 * HOUR;
  let tokenRates : OracleLib.TokenRateStore = { ckbtc = oracleStore(); ckusdc = usdcRate; ckusdt = oracleStore(); cketh = oracleStore() };
  let store = LoansLib.emptyStore();
  let acks = Map.empty<Principal, { acceptedAt : Int; version : Nat }>();
  acks.add(borrower, { acceptedAt = 0; version = 1 });
  let g : GuaranteeLib.GuaranteeContext = {
    guaranteeAccount = account;
    store = { redemptions = Map.empty() };
    sale = { var sold = 0; var reserved = 0; var salesPaused = false };
    ledger;
    oracle = oracleStore();
    tokenRates;
    dex = dexContext;
    canister;
    locks = Set.empty<Text>();
    creatorFees = { totals = Map.empty(); payouts = Map.empty() };
    cyclesFees = {
      reserve = { var reserveBalanceE8s = 0; var lastTopUp = null; withdrawals = List.empty(); shares = Map.empty(); var pendingTopUp = null };
      autonomy = { samples = List.empty(); var cyclesShareBps = 500; var lastShareAdjustAt = null; shareHistory = List.empty() };
      fees = CyclesReserveLib.emptyFeeStore();
    };
    acknowledgements = acks;
    secondRates = { var icp = null; var ckbtc = null; var ckusdc = null; var ckusdt = null; var cketh = null };
    refreshRates = refreshNothing;
    rateUses = OracleLib.newRateUseStore();
    lentShares = func() : Nat = LoansLib.totalShares(store);
  };
  let prices = List.empty<{ at : Int; priceUsdE8 : Nat }>();
  prices.add({ at = now - 60_000_000_000; priceUsdE8 = priceUsd * USD });
  let allowances = Map.empty<Principal, Nat>();
  let ctx : LoansLib.LoanContext = { store; guarantee = g; prices = { samples = prices }; locks = Set.empty<Text>(); ttti = fakeMoves(ledger, allowances) };
  { ctx; ledger; dex; balances; account; prices; usdcRate; allowances };
};

func mint(ledger : IcrcLib.Ledger, owner : Principal, amount : Nat) {
  let a = { owner; subaccount = null };
  ledger.balances.add(a, (ledger.balances.get(a) ?? 0) + amount);
  ledger.state.totalSupply += amount;
};

func norm(a : { owner : Principal; subaccount : ?Blob }) : { owner : Principal; subaccount : ?Blob } {
  switch (a.subaccount) {
    case (?s) { if (s == Blob.fromArray(Array.repeat<Nat8>(0, 32))) ({ owner = a.owner; subaccount = null }) else a };
    case null a;
  };
};

// The same balance effects as the own ledger (fee to the fee collector), no block.
func move(ledger : IcrcLib.Ledger, from : { owner : Principal; subaccount : ?Blob }, to : { owner : Principal; subaccount : ?Blob }, amount : Nat) : Bool {
  let fee = IcrcLib.FIXED_FEE;
  let f = norm(from);
  let have = ledger.balances.get(f) ?? 0;
  if (have < amount + fee) return false;
  ledger.balances.add(f, have - amount - fee);
  let t = norm(to);
  ledger.balances.add(t, (ledger.balances.get(t) ?? 0) + amount);
  let c = IcrcLib.feeCollectorAccount(canister);
  ledger.balances.add(c, (ledger.balances.get(c) ?? 0) + fee);
  true;
};

var nextBlock = 0;

func fakeMoves(ledger : IcrcLib.Ledger, allowances : Map.Map<Principal, Nat>) : LoansLib.TttiMoves {
  {
    transfer = func(args : IcrcTypes.TransferArgs) : IcrcTypes.TransferResult {
      if (move(ledger, { owner = canister; subaccount = args.from_subaccount }, args.to, args.amount)) {
        nextBlock += 1;
        #Ok(nextBlock);
      } else #Err(#InsufficientFunds({ balance = ledger.balances.get(norm({ owner = canister; subaccount = args.from_subaccount })) ?? 0 }));
    };
    transferFrom = func(args : IcrcTypes.TransferFromArgs) : IcrcTypes.TransferFromResult {
      let allowance = allowances.get(args.from.owner) ?? 0;
      if (allowance < args.amount + IcrcLib.FIXED_FEE) return #Err(#InsufficientAllowance({ allowance }));
      if (move(ledger, args.from, args.to, args.amount)) {
        allowances.add(args.from.owner, allowance - args.amount - IcrcLib.FIXED_FEE);
        nextBlock += 1;
        #Ok(nextBlock);
      } else #Err(#InsufficientFunds({ balance = ledger.balances.get(norm(args.from)) ?? 0 }));
    };
  };
};

func RetryLib_credit(balances : DexTypes.DexBalances, owner : Principal, token : DexTypes.DexToken, amount : Nat) {
  DexLib.credit(balances, owner, token, amount);
};

func DexLibCredit(balances : DexTypes.DexBalances, owner : Principal, token : DexTypes.DexToken, amount : Nat) {
  DexLib.credit(balances, owner, token, amount);
};

func refreshNothing(_ : [GuaranteeTypes.PayToken]) : async () {};

func setPrice(w : World, now : Int, priceUsd : Nat) {
  w.prices.clear();
  w.prices.add({ at = now - 60_000_000_000; priceUsdE8 = priceUsd * USD });
};

func approve(w : World, owner : Principal, amount : Nat) {
  w.allowances.add(owner, amount);
};

func bal(w : World, owner : Principal) : Nat = IcrcLib.balanceOf(w.ledger, { owner; subaccount = null });

func collateralBalance(w : World) : Nat = IcrcLib.balanceOf(w.ledger, LoansLib.collateralAccount(canister));

// Ledger balance of the collateral account = what the records hold.
func booked(w : World) : Bool {
  let v = LoansLib.marketView(w.ctx, LoansLib.market(w.ctx, Time.now()));
  v.collateralAccountBalance == v.collateralBooked;
};

// Borrows `usd` with the collateral the quote takes from the wallet.
func borrowNow(w : World, now : Int, usd : Nat) : Result<LoansLib.Executed, LoanTypes.LoanError> {
  let add = switch (LoansLib.quoteBorrow(w.ctx, borrower, usd * USD, now)) {
    case (#ok(q)) q.collateralToAdd;
    case (#err(e)) return #err(e);
  };
  if (add > 0) approve(w, borrower, add + IcrcLib.FIXED_FEE);
  LoansLib.executeBorrow(w.ctx, borrower, { addCollateral = add; amountUsdE8 = usd * USD; minNetPayoutUsdE8 = 0 }, now);
};

func loanOf(w : World) : LoanTypes.Loan {
  switch (w.ctx.store.loans.get(borrower)) { case (?l) l; case null { assert false; loop {} } };
};

func bOf(w : World, now : Int) : Nat {
  switch (GuaranteeLib.reserveView(w.ctx.guarantee, now).reservePerTtti) { case (?b) b; case null 0 };
};

type Result<A, E> = { #ok : A; #err : E };

let T0 : Int = Time.now();

// --- Pure rules ----------------------------------------------------------------

do {
  // Rate curve: 5.5 % at 0, 8 % at 80 %, 30 % at 100 % and above.
  assert LoansLib.rateOfUtilisation(0) == 55_000;
  assert LoansLib.rateOfUtilisation(400_000) == 67_500;
  assert LoansLib.rateOfUtilisation(800_000) == 80_000;
  assert LoansLib.rateOfUtilisation(900_000) == 190_000;
  assert LoansLib.rateOfUtilisation(1_000_000) == 300_000;
  assert LoansLib.rateOfUtilisation(2_000_000) == 300_000;
  // 80 % to borrow, 90 % to liquidate, 50 % by default, on g = min(P, f).
  assert LoansLib.debtLimit(ONE, 10_000 * USD, 8_000) == 8_000 * USD;
  assert LoansLib.debtLimit(ONE, 10_000 * USD, 9_000) == 9_000 * USD;
  assert LoansLib.ratioBps(9_000 * USD, ONE, 10_000 * USD) == 9_000;
  assert LoansLib.ratioBps(1, 0, 10_000 * USD) >= 9_000;
  assert LoansLib.collateralFor(400 * USD, 10_000 * USD, 5_000) == 8 * ONE / 100;
  // The floor: during the mint min(10 000, b), after the mint b.
  assert LoansLib.floorOf(12_000 * USD, true) == 10_000 * USD;
  assert LoansLib.floorOf(8_000 * USD, true) == 8_000 * USD;
  assert LoansLib.floorOf(12_000 * USD, false) == 12_000 * USD;
  // Parts of the reserve: a new debt is rounded up, a repayment down.
  assert LoansLib.sharesFor(700 * USD, 10_000 * USD, true) == 7 * ONE / 100;
  assert LoansLib.sharesFor(1, 10_000 * USD, true) == 1;
  assert LoansLib.sharesFor(1, 10_000 * USD, false) == 0;
  assert LoansLib.debtOf(7 * ONE / 100, 10_000 * USD) == 700 * USD;
  // After a repayment the collateral beyond 50 % comes back; all of it at zero debt.
  assert LoansLib.collateralKept(350 * USD, ONE / 10, ?(10_000 * USD)) == 7 * ONE / 100;
  assert LoansLib.collateralKept(600 * USD, ONE / 10, ?(10_000 * USD)) == ONE / 10;
  assert LoansLib.collateralKept(0, ONE / 10, ?(10_000 * USD)) == 0;
  // Interest of 10 000 USD at 5.5 % for a year at 10 000 USD per TTTI-T:
  // 550 USD = 0.055 TTTI-T, no carry.
  let (u, c) = LoansLib.interestUnits(10_000 * USD, 55_000, 31_536_000_000_000_000, 0, 10_000 * USD);
  assert u == 5_500_000;
  assert c == 0;
  // Below one base unit the interest is carried, not lost.
  let (u2, c2) = LoansLib.interestUnits(1 * USD, 55_000, 3_600_000_000_000, 0, 10_000 * USD);
  assert u2 == 0;
  assert c2 > 0;
};

// --- The lent part of the reserve and the redemption ----------------------------------

do {
  let line = func(amount : Nat) : GuaranteeTypes.ReserveTokenLine = {
    token = #ckusdc;
    balance = amount;
    rateUsdE8 = ?USD;
    valueUsdE8 = amount * USD / USDC;
  };
  // 1 000 liquid, 0.5 TTTI-T in circulation, 0.4 TTTI-T of parts lent: the
  // reserve is 1 000 x 0.5 / 0.1 = 5 000, b = 10 000.
  let liquid = [line(1_000 * USDC)];
  let total = GuaranteeLib.totalLinesOf(liquid, ONE / 2, 4 * ONE / 10);
  assert total[0].balance == 5_000 * USDC;
  assert GuaranteeLib.lentLinesOf(liquid, total)[0].balance == 4_000 * USDC;
  // 0.05 TTTI-T is worth 500 USD: paid from the liquid part.
  switch (GuaranteeLib.payoutPlanSplit(total, liquid, ONE / 2, ONE / 20)) {
    case (#ok(p)) {
      assert p.payoutUsdE8 == 500 * USD;
      assert p.payouts[0].amount == 500 * USDC;
    };
    case (#err(_)) assert false;
  };
  // 0.25 TTTI-T would need 2 500 USD: more than the liquid part, refused.
  switch (GuaranteeLib.payoutPlanSplit(total, liquid, ONE / 2, ONE / 4)) {
    case (#err(#reserveLiquidityLent({ liquidUsdE8; payoutUsdE8 }))) {
      assert liquidUsdE8 == 1_000 * USD;
      assert payoutUsdE8 == 2_500 * USD;
    };
    case (_) assert false;
  };
  // Without loans the split plan is the plan.
  switch (GuaranteeLib.payoutPlan([line(5_000 * USDC)], ONE / 2, ONE / 4)) {
    case (#ok(p)) assert p.payoutUsdE8 == 2_500 * USD;
    case (#err(_)) assert false;
  };
};

// --- Engaging, borrowing, interest, daily credit ----------------------------------------

do {
  let w = world(T0, 12_000);
  let m0 = LoansLib.market(w.ctx, T0);
  assert m0.mintOngoing;
  assert m0.f == ?(10_000 * USD);
  assert m0.p == ?(12_000 * USD);
  assert m0.g == ?(10_000 * USD);
  // Nothing engaged: no capacity, borrowing closed.
  switch (borrowNow(w, T0, 100)) {
    case (#err(#closed(#noCapacity))) {};
    case (_) assert false;
  };
  // Only the owner engages; once.
  switch (LoansLib.engage(w.ctx, borrower, 100, T0)) { case (#err(#notPositionOwner)) {}; case (_) assert false };
  switch (LoansLib.engage(w.ctx, lender, 100, T0)) { case (#ok(v)) assert v.ttti == 27 * ONE / 100; case (_) assert false };
  switch (LoansLib.engage(w.ctx, lender, 100, T0)) { case (#err(#alreadyEngaged)) {}; case (_) assert false };
  assert LoansLib.isEngaged(w.ctx.store, 100);
  // K = f x 0.27 TTTI-T = 2 700 USD.
  let m1 = LoansLib.market(w.ctx, T0);
  assert m1.activeCapacityUsd == 2_700 * USD;
  // The quote takes the collateral for 50 %: 400 USD need 0.08 TTTI-T.
  switch (LoansLib.quoteBorrow(w.ctx, borrower, 400 * USD, T0)) {
    case (#ok(q)) {
      assert q.collateralToAdd == 8 * ONE / 100;
      assert q.ratioAfterBps == 5_000;
      assert q.debtAfterUsdE8 == 400 * USD;
      assert q.payouts[0].amount == 400 * USDC;
    };
    case (#err(_)) assert false;
  };
  // 700 USD would need 0.14 TTTI-T for 50 %: the wallet's 0.1 (minus the fee) is taken, within 80 %.
  let usable = ONE / 10 - IcrcLib.FIXED_FEE;
  switch (LoansLib.quoteBorrow(w.ctx, borrower, 700 * USD, T0)) {
    case (#ok(q)) {
      assert q.collateralToAdd == usable;
      assert q.ratioAfterBps >= 7_000 and q.ratioAfterBps < 8_000;
      assert q.maxBorrowUsdE8 == LoansLib.debtLimit(usable, 10_000 * USD, 8_000);
    };
    case (#err(_)) assert false;
  };
  // 900 USD is beyond 80 % of what the wallet holds.
  switch (LoansLib.quoteBorrow(w.ctx, borrower, 900 * USD, T0)) {
    case (#err(#exceedsCollateralLimit({ maxBorrowUsdE8 }))) assert maxBorrowUsdE8 == LoansLib.debtLimit(usable, 10_000 * USD, 8_000);
    case (_) assert false;
  };
  // Without the allowance the pull is refused and nothing moves.
  switch (LoansLib.executeBorrow(w.ctx, borrower, { addCollateral = usable; amountUsdE8 = 700 * USD; minNetPayoutUsdE8 = 0 }, T0)) {
    case (#err(#allowanceInsufficient(_))) {};
    case (_) assert false;
  };
  assert GuaranteeLib.accountBalance(w.account, #ckusdc) == 5_000 * USDC;
  let bBefore = bOf(w, T0);
  assert bBefore == 10_000 * USD;
  // Borrow 700 USD: k = 0.07 TTTI-T of reserve.
  switch (borrowNow(w, T0, 700)) {
    case (#ok(e)) {
      assert e.loan.collateral == usable;
      assert e.loan.debtShares == 7 * ONE / 100;
      assert e.opened.size() == 1;
    };
    case (#err(e)) { Debug.print(debug_show e); assert false };
  };
  assert bal(w, borrower) == 0;
  assert collateralBalance(w) == usable;
  assert booked(w);
  // The reserve: 4 300 liquid + 700 lent = 5 000; b unchanged.
  assert GuaranteeLib.accountBalance(w.account, #ckusdc) == 4_300 * USDC;
  let view = GuaranteeLib.reserveView(w.ctx.guarantee, T0);
  assert view.liquidUsdE8 == 4_300 * USD;
  assert view.lentUsdE8 >= 699 * USD and view.lentUsdE8 <= 700 * USD;
  assert bOf(w, T0) + 2 >= bBefore and bOf(w, T0) <= bBefore;
  // The 700 ckUSDC wait in a wallet payout (reserved in the borrower's DEX balance).
  switch (w.ctx.guarantee.dex.wallet.payouts.values().next()) {
    case (?p) {
      assert p.owner == borrower;
      assert p.amount == 700 * USDC;
      assert p.source == #loan({ loanId = 1 });
    };
    case null assert false;
  };
  // A redemption with a loan out: 0.01 TTTI-T still pays b, from the liquid part.
  switch (GuaranteeLib.quote(w.ctx.guarantee, ONE / 100 + IcrcLib.FIXED_FEE, T0)) {
    case (#ok(q)) assert q.payoutUsdE8 + 2 * USD >= 100 * USD and q.payoutUsdE8 <= 100 * USD;
    case (#err(e)) { Debug.print(debug_show e); assert false };
  };
  let m2 = LoansLib.market(w.ctx, T0);
  assert m2.usedUsd + 2 >= 700 * USD and m2.usedUsd <= 700 * USD;

  // --- One hour of interest, taken from the collateral, earned by the position.
  let T1 = T0 + HOUR;
  setPrice(w, T1, 12_000);
  LoansLib.tick(w.ctx, T1);
  let loan1 = loanOf(w);
  assert loan1.interestPaidTtti > 0;
  assert loan1.collateral == usable - loan1.interestPaidTtti;
  let pending = switch (w.ctx.store.interest.get(100)) { case (?a) a.pending; case null 0 };
  assert pending > 0;
  assert pending + w.ctx.store.reservePending == loan1.interestPaidTtti;
  assert booked(w);

  // --- Daily credit: the interest reaches the lender's DEX balance, with the position's fees.
  let custodyBefore = IcrcLib.balanceOf(w.ledger, DexLib.custodyAccount(canister, #tttiT));
  LoansLib.payoutPass(w.ctx, T1);
  let credited = DexLib.available(w.balances, lender, #tttiT);
  if (pending > 3 * IcrcLib.FIXED_FEE) {
    assert credited > 0 and credited < pending;
    assert IcrcLib.balanceOf(w.ledger, DexLib.custodyAccount(canister, #tttiT)) == custodyBefore + credited;
    switch (w.dex.positions.get(100)) { case (?p) assert p.feesCollected0 == credited; case null assert false };
  };
  assert booked(w);

  // --- Leaving needs a relay: the loans use the whole capacity.
  switch (LoansLib.exitOnWithdraw(w.ctx, 100, T1)) { case (#queued(rank)) assert rank == 1; case (#free) assert false };
  let m3 = LoansLib.market(w.ctx, T1);
  assert m3.activeCapacityUsd == 0;
  // Part by part: the 2 000 USD of capacity the loan does not use is released
  // at once; the 700 USD it still uses keeps lending.
  assert m3.leavingCapacityUsd == 700 * USD;
  switch (LoansLib.positionView(w.ctx, m3, 100)) {
    case (?v) {
      assert v.lentTtti > 0;
      assert v.withdrawTtti > 0;
      assert v.lentTtti + v.withdrawTtti + v.unlentTtti == v.ttti;
    };
    case null assert false;
  };
  // New loans do not use the capacity that is leaving.
  switch (LoansLib.quoteBorrow(w.ctx, borrower, 10 * USD, T1)) { case (#err(#closed(#noCapacity))) {}; case (_) assert false };
  // A second lender brings 300 USD of capacity: not enough to replace 2 700.
  switch (LoansLib.engage(w.ctx, lender2, 101, T1)) { case (#ok(_)) {}; case (_) assert false };
  assert LoansLib.releasePass(w.ctx, T1) == 0;
  assert w.dex.positions.get(100) != null;

  // --- Repaying half brings the ratio down to 50 % before any collateral comes back.
  let b1 = switch (LoansLib.market(w.ctx, T1).b) { case (?b) b; case null 0 };
  DexLibCredit(w.balances, borrower, #ckusdc, 700 * USDC);
  assert LoansLib.applyRepayment(w.ctx, borrower, #ckusdc, 350 * USDC, USD, b1, false);
  let afterHalf = loanOf(w);
  assert afterHalf.debtShares <= 35 * ONE / 1000 + 1;
  let (closedHalf, backHalf, _) = LoansLib.returnCollateral(w.ctx, borrower, LoansLib.market(w.ctx, T1));
  assert not closedHalf;
  // 350 USD at 50 % keep 0.07 TTTI-T; the rest came back (minus the fee).
  assert backHalf > 0;
  assert loanOf(w).collateral >= 7 * ONE / 100 and loanOf(w).collateral <= 7 * ONE / 100 + 1_000;
  assert booked(w);
  // The loans now use about 350 USD: the second lender's 300 is not enough yet.
  assert LoansLib.releasePass(w.ctx, T1) == 0;
  // A third of what is left repaid: about 233 USD used, 300 can take over.
  assert LoansLib.applyRepayment(w.ctx, borrower, #ckusdc, 120 * USDC, USD, b1, false);
  let payoutsBefore = w.ctx.guarantee.dex.wallet.payouts.size();
  assert LoansLib.releasePass(w.ctx, T1) == 1;
  // The position left its pool; both sides go to the lender's wallet (WP).
  assert w.dex.positions.get(100) == null;
  assert not LoansLib.isEngaged(w.ctx.store, 100);
  assert w.ctx.guarantee.dex.wallet.payouts.size() == payoutsBefore + 2;
  assert booked(w);

  // --- Repaying the rest closes the loan: all the collateral comes back.
  let rest = loanOf(w).debtShares * b1 / ONE + USD;
  DexLibCredit(w.balances, borrower, #ckusdc, rest * USDC / USD);
  assert LoansLib.applyRepayment(w.ctx, borrower, #ckusdc, rest * USDC / USD, USD, b1, true);
  assert loanOf(w).debtShares == 0;
  let collateralLeft = loanOf(w).collateral;
  let borrowerBefore = bal(w, borrower);
  let (closed, returned, _) = LoansLib.returnCollateral(w.ctx, borrower, LoansLib.market(w.ctx, T1));
  assert closed;
  assert returned == collateralLeft - IcrcLib.FIXED_FEE;
  assert bal(w, borrower) == borrowerBefore + returned;
  assert w.ctx.store.loans.get(borrower) == null;
  assert booked(w);
  assert GuaranteeLib.reserveView(w.ctx.guarantee, T1).lentUsdE8 == 0;
};

// --- Liquidation: the reserve per TTTI-T does not fall ---------------------------------

do {
  let w = world(T0, 12_000);
  switch (LoansLib.engage(w.ctx, lender, 100, T0)) { case (#ok(_)) {}; case (_) assert false };
  switch (borrowNow(w, T0, 700)) { case (#ok(_)) {}; case (#err(_)) assert false };
  let q = loanOf(w).collateral;
  let returnedBefore = IcrcLib.balanceOf(w.ledger, IcrcLib.returnedAccount(canister));
  let bBefore = bOf(w, T0);
  // No price: no liquidation.
  w.prices.clear();
  assert LoansLib.liquidationPass(w.ctx, T0) == 0;
  // The price falls to 7 000 USD: 90 % x q x 7 000 < 700, liquidated.
  setPrice(w, T0, 7_000);
  assert LoansLib.liquidationPass(w.ctx, T0) == 1;
  assert w.ctx.store.loans.get(borrower) == null;
  assert IcrcLib.balanceOf(w.ledger, IcrcLib.returnedAccount(canister)) == returnedBefore + q - IcrcLib.FIXED_FEE;
  let after = GuaranteeLib.reserveView(w.ctx.guarantee, T0);
  assert after.lentUsdE8 == 0;
  assert bOf(w, T0) >= bBefore;
  assert booked(w);
  // Nothing used any more: the lender leaves at once.
  switch (LoansLib.exitOnWithdraw(w.ctx, 100, T0)) { case (#free) {}; case (#queued(_)) assert false };
  assert not LoansLib.isEngaged(w.ctx.store, 100);
};

// --- Lendable liquidity: the lent part never exceeds half of the reserve -------------

do {
  let w = world(T0, 12_000);
  switch (LoansLib.engage(w.ctx, lender, 100, T0)) { case (#ok(_)) {}; case (_) assert false };
  // Another loan holds 0.2 TTTI-T of parts (2 000 USD): 3 000 liquid, 2 000 lent.
  assert GuaranteeLib.debitAccount(w.account, #ckusdc, 2_000 * USDC);
  w.ctx.store.loans.add(holder, {
    id = 9;
    borrower = holder;
    collateral = 3 * ONE / 10;
    debtShares = 2 * ONE / 10;
    openedAt = T0;
    accruedAt = T0;
    interestCarry = 0;
    interestPaidTtti = 0;
    interestPaidUsdE8 = 0;
  });
  assert bOf(w, T0) == 10_000 * USD;
  // At most (3 000 - 2 000) / 2 = 500 more.
  switch (LoansLib.quoteBorrow(w.ctx, borrower, 600 * USD, T0)) {
    case (#err(#exceedsLendableLiquidity({ availableUsdE8 }))) assert availableUsdE8 == 500 * USD;
    case (#err(e)) { Debug.print(debug_show e); assert false };
    case (#ok(_)) assert false;
  };
};

// --- Lending seniority: x1 to x2 under gel; stopping lending keeps the position in its pool ---

do {
  let FIVE = DexLib.FIVE_YEARS;
  let YEAR : Nat = 31_536_000_000_000_000;
  // Locks were removed: every position earns the same share (x1); seniority is
  // kept as history only.
  assert LoansLib.multiplierE6(0, true) == 1_000_000;
  assert LoansLib.multiplierE6(FIVE / 4, true) == 1_000_000;
  assert LoansLib.multiplierE6(FIVE, true) == 1_000_000;
  assert LoansLib.multiplierE6(2 * FIVE, true) == 1_000_000;
  assert LoansLib.multiplierE6(FIVE, false) == 1_000_000;

  let w = world(T0, 12_000);
  // Position 100 is under gel for 2 years from T0; 101 stays free.
  switch (w.dex.positions.get(100)) {
    case (?p) w.dex.positions.add(100, { p with lockStartedAt = T0; lockDurationNs = 2 * YEAR; unlockAt = T0 + 2 * YEAR });
    case null assert false;
  };
  switch (LoansLib.engage(w.ctx, lender, 100, T0)) {
    case (#ok(v)) { assert v.seniorityNs == 0; assert v.multiplierBps == 10_000 };
    case (_) assert false;
  };
  switch (LoansLib.engage(w.ctx, lender2, 101, T0)) { case (#ok(_)) {}; case (_) assert false };

  // Locks were removed: stopping never waits for the gel. With nothing lent
  // out, position 100 stops at once and stays in its pool.
  switch (LoansLib.stopLending(w.ctx, lender, 100, T0)) {
    case (#ok(#stopped)) {};
    case (_) assert false;
  };
  switch (LoansLib.engage(w.ctx, lender, 100, T0)) { case (#ok(_)) {}; case (_) assert false };
  switch (LoansLib.stopLending(w.ctx, lender, 101, T0)) { case (#err(#notPositionOwner)) {}; case (_) assert false };
  switch (LoansLib.stopLending(w.ctx, lender, 999, T0)) { case (#err(#notEngaged)) {}; case (_) assert false };

  // One year under gel: seniority = 1 year (history); the share stays x1.
  let TY = T0 + YEAR;
  LoansLib.ageEngagements(w.ctx, TY);
  let my = LoansLib.market(w.ctx, TY);
  switch (LoansLib.positionView(w.ctx, my, 100)) {
    case (?v) {
      assert v.seniorityNs == YEAR;
      assert v.multiplierBps == 10_000;
    };
    case null assert false;
  };
  switch (LoansLib.positionView(w.ctx, my, 101)) {
    case (?v) { assert v.seniorityNs == 0; assert v.multiplierBps == 10_000 };
    case null assert false;
  };

  // The interest follows the lent TTTI-T: position 100 has 9 x the TTTI-T of
  // 101, so it earns 9 x what 101 earns (the multiplier is x1 everywhere).
  let D30 : Nat = 2_592_000_000_000_000;
  switch (w.ctx.store.engaged.get(100)) {
    case (?e) w.ctx.store.engaged.add(100, { e with lentLockedNs = FIVE / 4 - D30; countedAt = T0 });
    case null assert false;
  };
  switch (borrowNow(w, T0, 700)) { case (#ok(_)) {}; case (#err(e)) { Debug.print(debug_show e); assert false } };
  let T1 = T0 + D30;
  setPrice(w, T1, 12_000);
  LoansLib.tick(w.ctx, T1);
  let p100 = switch (w.ctx.store.interest.get(100)) { case (?a) a.pending; case null 0 };
  let p101 = switch (w.ctx.store.interest.get(101)) { case (?a) a.pending; case null 0 };
  assert p101 > 1_000;
  assert p100 * 1_000 >= p101 * 8_950 and p100 * 1_000 <= p101 * 9_050;
  assert booked(w);

  // Past its gel, 101 stops lending: the loans still need its capacity only if
  // 100 cannot cover them; here 100 covers them, so it stops at once and stays in its pool.
  switch (LoansLib.stopLending(w.ctx, lender2, 101, T1)) { case (#ok(#stopped)) {}; case (_) assert false };
  assert not LoansLib.isEngaged(w.ctx.store, 101);
  assert w.dex.positions.get(101) != null;

  // A free position that the loans need: stopping is queued, then served
  // without leaving the pool, and "keep lending" cancels a waiting stop.
  let w2 = world(T0, 12_000);
  switch (LoansLib.engage(w2.ctx, lender, 100, T0)) { case (#ok(_)) {}; case (_) assert false };
  switch (borrowNow(w2, T0, 700)) { case (#ok(_)) {}; case (#err(_)) assert false };
  switch (LoansLib.stopLending(w2.ctx, lender, 100, T0)) { case (#ok(#queued(rank))) assert rank == 1; case (_) assert false };
  switch (LoansLib.positionView(w2.ctx, LoansLib.market(w2.ctx, T0), 100)) {
    case (?v) { assert v.exitRank == ?1; assert not v.exitWithdraws };
    case null assert false;
  };
  switch (LoansLib.engage(w2.ctx, lender, 100, T0)) { case (#ok(v)) assert v.exitRank == null; case (_) assert false };
  switch (LoansLib.stopLending(w2.ctx, lender, 100, T0)) { case (#ok(#queued(_))) {}; case (_) assert false };
  // Another lender takes over: the stop is served, the position stays in its pool.
  switch (w2.dex.positions.get(101)) {
    case (?p) w2.dex.positions.add(101, { p with shares = 900 });
    case null assert false;
  };
  // The added shares are free until lent; lend them (the whole position).
  switch (LoansLib.engage(w2.ctx, lender2, 101, T0)) { case (#ok(_)) {}; case (_) assert false };
  switch (w2.dex.positions.get(100)) {
    case (?p) w2.dex.positions.add(100, { p with shares = 100 });
    case null assert false;
  };
  let payoutsBefore = w2.ctx.guarantee.dex.wallet.payouts.size();
  assert LoansLib.releasePass(w2.ctx, T0) == 1;
  assert not LoansLib.isEngaged(w2.ctx.store, 100);
  assert w2.dex.positions.get(100) != null;
  assert w2.ctx.guarantee.dex.wallet.payouts.size() == payoutsBefore;
};

// --- Partial lending: lendLiquidity takes the last position in part ---------------

do {
  let w = world(T0, 12_000);
  let half : Nat = 13_500_000; // 0.135 TTTI-T of the lender's 0.27
  switch (LoansLib.lendLiquidity(w.ctx, lender, null, 500_000, T0)) {
    case (#ok(r)) {
      assert r.lentTtti == half;
      assert r.positionIds == [100];
    };
    case (#err(e)) { Debug.print(debug_show e); assert false };
  };
  switch (LoansLib.positionView(w.ctx, LoansLib.market(w.ctx, T0), 100)) {
    case (?v) {
      assert v.lentTtti == half;
      assert v.unlentTtti == half;
      assert v.withdrawTtti == 0;
      assert v.lentTtti + v.unlentTtti + v.withdrawTtti == v.ttti;
    };
    case null assert false;
  };
  // The caller view groups the free and lent parts by pool.
  let mine = LoansLib.myView(w.ctx, lender, T0);
  assert mine.lendable.size() == 1;
  let pool = mine.lendable[0];
  assert pool.poolId == 1;
  assert pool.lendableTtti == half;
  assert pool.lentTtti == half;
  // The rest is lent by a second call; nothing is left after it.
  switch (LoansLib.lendLiquidity(w.ctx, lender, ?1, 1_000_000, T0)) {
    case (#ok(r)) assert r.lentTtti == half and r.positionIds == [100];
    case (#err(e)) { Debug.print(debug_show e); assert false };
  };
  switch (LoansLib.lendLiquidity(w.ctx, lender, null, 1_000_000, T0)) {
    case (#err(#nothingToLend)) {};
    case (_) assert false;
  };
  // A part cannot exceed the unlent remainder.
  assert not LoansLib.lendPart(w.ctx, lender, 100, 1, T0);
  switch (LoansLib.engage(w.ctx, lender, 100, T0)) { case (#err(#alreadyEngaged)) {}; case (_) assert false };

  // Adding shares to a lent position keeps the existing part lent; the added
  // shares stay free until lendPart takes them.
  switch (w.dex.positions.get(100)) {
    case (?p) w.dex.positions.add(100, { p with shares = 910 });
    case null assert false;
  };
  switch (LoansLib.positionView(w.ctx, LoansLib.market(w.ctx, T0), 100)) {
    case (?v) {
      assert v.lentTtti == 27_000_000; // the old lent amount, unchanged
      assert v.unlentTtti > 0;
      assert v.lentTtti + v.unlentTtti + v.withdrawTtti == v.ttti;
    };
    case null assert false;
  };
};
