import Array "mo:core/Array";
import Int "mo:core/Int";
import List "mo:core/List";
import Map "mo:core/Map";
import Nat "mo:core/Nat";
import Result "mo:core/Result";
import Runtime "mo:core/Runtime";
import Set "mo:core/Set";
import Time "mo:core/Time";
import DexLib "dex";
import GuaranteeLib "guarantee";
import IcrcLib "icrc";
import PayTokenLib "pay-token";
import ProtocolFeesLib "protocol-fees";
import RetryLib "retry";
import DexTypes "../types/dex";
import GuaranteeTypes "../types/guarantee";
import Icrc "../types/icrc";
import ProtocolFeeTypes "../types/protocol-fees";
import Types "../types/loans";

// LOANS-1: loans against TTTI-T held in hand, paid from the Guarantee
// reserve, the debt counted in parts of the reserve (see types/loans.mo).
//
// Money paths:
// - Collateral: ICRC-2 transfer_from on the own TTTI-T ledger (synchronous)
//   from the borrower's wallet into the loan collateral account. Returned to
//   the wallet when the debt no longer needs it; sent to the returned account
//   (out of circulation) on liquidation. Never sold.
// - Loan: reserve tokens taken from the guarantee accounts (and the
//   contract's DEX balance that holds them), credited to the borrower's DEX
//   balance and sent at once to the borrower's wallet as WP payouts. The debt
//   is k = amount / b parts of the reserve: b does not move.
// - Repayment: each token of the reserve composition is pulled from the
//   wallet (DD deposit) and goes back to the guarantee account; k falls by the
//   value received / b: b does not move either.
// - Interest: every hour, taken from the collateral in TTTI-T at the 30-minute
//   price, earned by the engaged positions; credited once a day to their
//   owners' DEX balances (TTTI-T custody), with the pool fees.
module {
  public type LoanStore = Types.LoanStore;

  public type LoanContext = {
    store : Types.LoanStore;
    guarantee : GuaranteeLib.GuaranteeContext;
    prices : ProtocolFeeTypes.ConsolidatedPriceStore;
    locks : Set.Set<Text>; // transient: one loan operation per principal
    // Moves on the own TTTI-T ledger, signed by this canister (transfer from
    // its subaccounts; transfer_from as the approved spender). Synchronous.
    ttti : TttiMoves;
  };

  public type TttiMoves = {
    transfer : Icrc.TransferArgs -> Icrc.TransferResult;
    transferFrom : Icrc.TransferFromArgs -> Icrc.TransferFromResult;
  };

  // The moves on the actor's own ledger.
  public func ledgerMoves(ledger : IcrcLib.Ledger, canister : Principal) : TttiMoves {
    {
      transfer = func(args : Icrc.TransferArgs) : Icrc.TransferResult = IcrcLib.transfer(ledger, canister, canister, args);
      transferFrom = func(args : Icrc.TransferFromArgs) : Icrc.TransferFromResult = IcrcLib.transferFrom(ledger, canister, canister, args);
    };
  };

  // --- Constants ------------------------------------------------------------

  public let BORROW_LTV_BPS : Nat = 8_000;
  public let LIQUIDATION_LTV_BPS : Nat = 9_000;
  // Collateral taken by default: enough for a debt at 50 % of q x g.
  public let TARGET_LTV_BPS : Nat = 5_000;
  public let PRICE_WINDOW_NS : Int = 1_800_000_000_000; // 30 minutes
  public let TICK_NS : Int = 3_600_000_000_000; // 1 hour
  public let PAYOUT_NS : Int = 86_400_000_000_000; // 1 day
  let YEAR_NS : Nat = 31_536_000_000_000_000;
  let TTTI_UNIT : Nat = 100_000_000; // base units per whole TTTI-T
  let PARITY_E8 : Nat = 1_000_000_000_000; // 10 000 USD per whole TTTI-T, USD e8
  let E6 : Nat = 1_000_000;
  let E12 : Nat = 1_000_000_000_000;
  let BPS : Nat = 10_000;
  // Rate curve, per year, in millionths: 5.5 % at U = 0, 8 % at U = 80 %,
  // 30 % at U = 100 % and above.
  let RATE_AT_0 : Nat = 55_000;
  let RATE_AT_80 : Nat = 80_000;
  let RATE_AT_100 : Nat = 300_000;

  // Fixed 32-byte printable subaccount of the loan collateral account (owner =
  // this canister). Holds the collateral, the positions' interest not yet
  // credited and the reserve's interest not yet retired. Never change these bytes.
  public let COLLATERAL_SUBACCOUNT : Blob = "TTTI-T-LOAN-COLLATERAL-ACCT-0001";
  let INTEREST_MEMO : Blob = "TTTI-LOAN-INTEREST";
  let COLLATERAL_MEMO : Blob = "TTTI-LOAN-COLLATERAL";
  let SEIZURE_MEMO : Blob = "TTTI-LOAN-SEIZURE";
  let RESERVE_MEMO : Blob = "TTTI-LOAN-RESERVE-INTEREST";

  public func collateralAccount(canister : Principal) : Icrc.Account {
    { owner = canister; subaccount = ?COLLATERAL_SUBACCOUNT };
  };

  public func emptyStore() : Types.LoanStore {
    {
      var nextLoanId = 1;
      var nextEvent = 1;
      loans = Map.empty();
      engaged = Map.empty();
      interest = Map.empty();
      var reservePending = 0;
      var reserveRetiredTotal = 0;
      var lastTickAt = 0;
      var lastPayoutAt = 0;
      events = Map.empty();
    };
  };

  func sat(a : Nat, b : Nat) : Nat = if (a > b) Nat.sub(a, b) else 0;

  func ceilDiv(a : Nat, b : Nat) : Nat = if (b == 0) 0 else (a + b - 1) / b;

  func valueOf(token : Types.PayToken, amount : Nat, rate : Nat) : Nat {
    amount * rate / (10 ** PayTokenLib.expectedDecimals(token).toNat());
  };

  func lockKey(owner : Principal) : Text = "LN/" # owner.toText();

  // Sum of the debts k (TTTI-T base units of reserve).
  public func totalShares(store : Types.LoanStore) : Nat {
    var total = 0;
    for (loan in store.loans.values()) total += loan.debtShares;
    total;
  };

  public func isEngaged(store : Types.LoanStore, positionId : Nat) : Bool {
    store.engaged.get(positionId) != null;
  };

  // --- Pure rules ---------------------------------------------------------------

  // r(U) in millionths per year from the utilisation U in millionths.
  public func rateOfUtilisation(uE6 : Nat) : Nat {
    if (uE6 <= 800_000) {
      RATE_AT_0 + (RATE_AT_80 - RATE_AT_0) * uE6 / 800_000;
    } else if (uE6 < E6) {
      RATE_AT_80 + (RATE_AT_100 - RATE_AT_80) * (uE6 - 800_000) / 200_000;
    } else RATE_AT_100;
  };

  func utilisationE6(used : Nat, capacity : Nat) : Nat {
    if (capacity == 0) { if (used == 0) 0 else E6 } else used * E6 / capacity;
  };

  // The safe part of a loan, min(D, q x f), USD e8.
  public func safePart(debt : Nat, collateral : Nat, f : Nat) : Nat {
    Nat.min(debt, collateral * f / TTTI_UNIT);
  };

  // The floor f from the reserve per TTTI-T b: during the mint the lower of
  // 10 000 USD and b, after the mint b.
  public func floorOf(b : Nat, mintOngoing : Bool) : Nat {
    if (mintOngoing) Nat.min(PARITY_E8, b) else b;
  };

  // The largest debt allowed by `bps` of q x g (USD e8).
  public func debtLimit(collateral : Nat, g : Nat, bps : Nat) : Nat {
    collateral * g * bps / (BPS * TTTI_UNIT);
  };

  // D / (q x g) in basis points; a debt without collateral is maximal.
  public func ratioBps(debt : Nat, collateral : Nat, g : Nat) : Nat {
    let denom = collateral * g;
    if (denom == 0) { if (debt == 0) 0 else 1_000_000 } else debt * BPS * TTTI_UNIT / denom;
  };

  // The collateral that puts `debt` at `bps` of q x g, rounded up.
  public func collateralFor(debt : Nat, g : Nat, bps : Nat) : Nat {
    ceilDiv(debt * BPS * TTTI_UNIT, g * bps);
  };

  // The debt in USD e8 of `shares` parts of the reserve at b.
  public func debtOf(shares : Nat, b : Nat) : Nat = shares * b / TTTI_UNIT;

  // The parts of the reserve for `usd` USD e8 at b; rounded up for a new debt
  // (the reserve never gives more than it records), down for a repayment.
  public func sharesFor(usd : Nat, b : Nat, roundUp : Bool) : Nat {
    if (b == 0) return 0;
    if (roundUp) ceilDiv(usd * TTTI_UNIT, b) else usd * TTTI_UNIT / b;
  };

  // The interest of `debt` USD e8 at `rateE6` over `dtNs`, plus the carry,
  // converted to TTTI-T base units at `price` (USD e8 per whole TTTI-T).
  // Returns (units, new carry). The carry is in USD e8 x 1e8.
  public func interestUnits(debt : Nat, rateE6 : Nat, dtNs : Nat, carry : Nat, price : Nat) : (Nat, Nat) {
    if (price == 0) return (0, carry);
    let scaled = debt * rateE6 * dtNs * TTTI_UNIT / (E6 * YEAR_NS) + carry;
    (scaled / price, scaled % price);
  };

  // --- Engaged positions ----------------------------------------------------------

  // An engaged position with its TTTI-T now and its interest weight
  // (ttti x multiplier).
  type Lender = { positionId : Nat; owner : Principal; ttti : Nat; leaving : Bool; weight : Nat };

  // TTTI-T held by a position now (its share of the pool's TTTI-T reserve);
  // 0 when the position or its pool is gone or the pool is not a TTTI-T pair.
  func positionTtti(dex : DexTypes.DexStore, positionId : Nat) : Nat {
    let pos = switch (dex.positions.get(positionId)) { case (?p) p; case null return 0 };
    let pool = switch (dex.pools.get(pos.poolId)) { case (?p) p; case null return 0 };
    if (pool.kind != #tttiPair or pool.totalShares == 0 or pool.status == #removed or pool.removedAt != null) return 0;
    let tttiReserve = if (pool.token0.ledger == #internal) pool.reserve0 else pool.reserve1;
    pos.shares * tttiReserve / pool.totalShares;
  };

  // Splits an engagement against the TTTI-T the position holds now. The pending
  // withdrawal comes first, then the lent part; the rest is unlent. Keeping the
  // split in one place makes views and capacity agree after a pool move.
  public func lendingSplit(e : Types.Engagement, total : Nat) : { lent : Nat; unlent : Nat; withdraw : Nat } {
    let withdraw = Nat.min(e.withdrawTtti, total);
    let lent = Nat.min(e.lentTtti, Nat.sub(total, withdraw));
    { lent; unlent = Nat.sub(Nat.sub(total, withdraw), lent); withdraw };
  };

  func lenders(ctx : LoanContext, now : Int) : [Lender] {
    let dex = ctx.guarantee.dex.dex;
    let out = List.empty<Lender>();
    for (e in ctx.store.engaged.values()) {
      let total = positionTtti(dex, e.positionId);
      let s = lendingSplit(e, total);
      if (s.lent > 0) {
        let mult = multiplierE6(seniorityOf(dex, e, now), underGel(dex, e.positionId, now));
        out.add({ positionId = e.positionId; owner = e.owner; ttti = s.lent; leaving = e.exitRequestedAt != null; weight = s.lent * mult / E6 });
      };
    };
    out.toArray();
  };

  // --- Lending seniority (history) --------------------------------------------------
  //
  // Locks were removed. The deployed app reports `seniorityNs` as stored
  // history and gives every position the same interest share (x1). The old
  // counter is kept so legacy engagements keep their recorded history; its own
  // clock is the DEX lock, separate from the relay and the pool-fee clocks.

  // Time in [from, to] during which the position was under its current gel.
  func lockedOverlap(pos : DexTypes.Position, from : Int, to : Int) : Nat {
    let start = Int.max(from, pos.lockStartedAt);
    let end = Int.min(to, pos.unlockAt);
    if (end > start) Int.abs(end - start) else 0;
  };

  func underGel(dex : DexTypes.DexStore, positionId : Nat, now : Int) : Bool {
    switch (dex.positions.get(positionId)) {
      case (?pos) pos.unlockAt > now;
      case null false;
    };
  };

  // Lending seniority under gel of an engagement at `now` (ns).
  public func seniorityOf(dex : DexTypes.DexStore, e : Types.Engagement, now : Int) : Nat {
    switch (dex.positions.get(e.positionId)) {
      case (?pos) e.lentLockedNs + lockedOverlap(pos, e.countedAt, now);
      case null e.lentLockedNs;
    };
  };

  // Interest multiplier, E6 (1 000 000 = x1). Kept for API compatibility.
  public func multiplierE6(_seniorityNs : Nat, _locked : Bool) : Nat {
    // Locks were removed: every position earns the same share (x1). The
    // seniority stays as history in `seniorityNs` only.
    E6;
  };

  // Folds the seniority counted since `countedAt` into `lentLockedNs` (every
  // minute, so a gel that lapses and starts again is counted piece by piece).
  public func ageEngagements(ctx : LoanContext, now : Int) {
    let dex = ctx.guarantee.dex.dex;
    for (e in ctx.store.engaged.values().toArray().values()) {
      if (now > e.countedAt) {
        ctx.store.engaged.add(e.positionId, { e with lentLockedNs = seniorityOf(dex, e, now); countedAt = now });
      };
    };
  };

  // The exit queue, first in first out.
  func exitQueue(store : Types.LoanStore) : [Types.Engagement] {
    store.engaged.values().filter(func(e : Types.Engagement) : Bool = e.exitRequestedAt != null).toArray().sort(
      func(a : Types.Engagement, b : Types.Engagement) : { #less; #equal; #greater } {
        let ta = a.exitRequestedAt ?? 0;
        let tb = b.exitRequestedAt ?? 0;
        if (ta < tb) #less else if (ta > tb) #greater else Nat.compare(a.positionId, b.positionId);
      }
    );
  };

  // --- Market ---------------------------------------------------------------

  // Everything the rules need at one instant. USD e8 per whole TTTI-T for b,
  // f, p and g; USD e8 for amounts.
  public type Market = {
    now : Int;
    mintOngoing : Bool;
    b : ?Nat;
    f : ?Nat;
    p : ?Nat;
    g : ?Nat;
    missingRate : ?Types.PayToken;
    view : GuaranteeTypes.ReserveView;
    liquid : [GuaranteeTypes.ReserveTokenLine];
    shares : Nat; // sum of k
    lenders : [Lender];
    engagedTtti : Nat;
    activeCapacityUsd : Nat; // engaged positions not leaving
    leavingCapacityUsd : Nat; // positions waiting for their relay
    usedUsd : Nat; // sum of min(D, q x f)
    rateE6 : Nat;
  };

  public func market(ctx : LoanContext, now : Int) : Market {
    let g = ctx.guarantee;
    let view = GuaranteeLib.reserveView(g, now);
    let liquid = GuaranteeLib.liquidLines(g, now);
    let shares = ctx.guarantee.lentShares();
    var missing : ?Types.PayToken = null;
    for (l in liquid.values()) {
      if (l.balance > 0 and l.rateUsdE8 == null and missing == null) missing := ?l.token;
    };
    let mintOngoing = IcrcLib.mintableRemaining(g.ledger) > 0;
    let b = if (missing != null or shares >= view.circulationOutside) null else view.reservePerTtti;
    let f = switch (b) { case (?bb) ?floorOf(bb, mintOngoing); case null null };
    let p = DexLib.sampleWindow(ctx.prices.samples, now, PRICE_WINDOW_NS).average;
    let gv = switch (p, f) { case (?pp, ?ff) ?Nat.min(pp, ff); case _ null };
    let ls = lenders(ctx, now);
    let fv = f ?? 0;
    var active = 0;
    var leaving = 0;
    var engagedTtti = 0;
    for (l in ls.values()) {
      engagedTtti += l.ttti;
      if (l.leaving) leaving += l.ttti else active += l.ttti;
    };
    var used = 0;
    for (loan in ctx.store.loans.values()) {
      used += safePart(debtOf(loan.debtShares, b ?? 0), loan.collateral, fv);
    };
    let activeCap = fv * active / TTTI_UNIT;
    let leavingCap = fv * leaving / TTTI_UNIT;
    {
      now;
      mintOngoing;
      b;
      f;
      p;
      g = gv;
      missingRate = missing;
      view;
      liquid;
      shares;
      lenders = ls;
      engagedTtti;
      activeCapacityUsd = activeCap;
      leavingCapacityUsd = leavingCap;
      usedUsd = used;
      rateE6 = rateOfUtilisation(utilisationE6(used, activeCap + leavingCap));
    };
  };

  func debtNow(m : Market, loan : Types.Loan) : Nat = debtOf(loan.debtShares, m.b ?? 0);

  // Why a new loan cannot be opened now, null when it can.
  func unavailableOf(m : Market) : ?Types.LoanClosedReason {
    switch (m.missingRate) {
      case (?t) return ?#rateMissing(t);
      case null {};
    };
    if (m.b == null) return ?#noCirculation;
    if (m.p == null) return ?#noPrice;
    if (m.activeCapacityUsd <= m.usedUsd) return ?#noCapacity;
    if (m.view.lentUsdE8 >= m.view.liquidUsdE8) return ?#halfLent;
    null;
  };

  // --- Events -----------------------------------------------------------------

  func addEvent(ctx : LoanContext, owner : Principal, loanId : ?Nat, kind : Types.LoanEventKind, now : Int) {
    let n = ctx.store.nextEvent;
    ctx.store.nextEvent += 1;
    ctx.store.events.add(n, { n; loanId; owner; at = now; kind });
    if (n > Types.MAX_EVENTS) { ctx.store.events.remove(Nat.sub(n, Types.MAX_EVENTS)) };
  };

  // --- Interest ---------------------------------------------------------------

  func creditPosition(ctx : LoanContext, l : Lender, amount : Nat) {
    let cur = switch (ctx.store.interest.get(l.positionId)) {
      case (?i) i;
      case null ({ positionId = l.positionId; owner = l.owner; pending = 0; earnedTotal = 0; paidTotal = 0; lastPaidAt = null });
    };
    ctx.store.interest.add(l.positionId, { cur with owner = l.owner; pending = cur.pending + amount; earnedTotal = cur.earnedTotal + amount });
  };

  // Credits `units` TTTI-T of interest to the engaged positions pro rata of
  // their weight (TTTI-T x seniority multiplier), except the borrower's own
  // positions' share (and the rounding), which goes to the reserve. Without
  // any engaged position the whole amount goes to the reserve.
  func distribute(ctx : LoanContext, ls : [Lender], units : Nat, borrower : Principal) {
    if (units == 0) return;
    var total = 0;
    for (l in ls.values()) total += l.weight;
    if (total == 0) {
      ctx.store.reservePending += units;
      return;
    };
    var given = 0;
    for (l in ls.values()) {
      if (l.owner != borrower) {
        let share = units * l.weight / total;
        if (share > 0) {
          creditPosition(ctx, l, share);
          given += share;
        };
      };
    };
    ctx.store.reservePending += sat(units, given);
  };

  // Settles the interest of one loan up to now (taken from the collateral at
  // the market price, else at the floor). Returns the loan after.
  func settleLoan(ctx : LoanContext, m : Market, loan : Types.Loan) : Types.Loan {
    if (m.now <= loan.accruedAt) return loan;
    let price = switch (m.p, m.f) { case (?p, _) p; case (null, ?f) f; case _ return loan };
    if (m.missingRate != null or m.b == null) return loan;
    let dt = Int.abs(m.now - loan.accruedAt);
    let (units, carry) = interestUnits(debtNow(m, loan), m.rateE6, dt, loan.interestCarry, price);
    let taken = Nat.min(units, loan.collateral);
    distribute(ctx, m.lenders, taken, loan.borrower);
    let updated : Types.Loan = {
      loan with
      collateral = Nat.sub(loan.collateral, taken);
      accruedAt = m.now;
      interestCarry = if (taken < units) 0 else carry;
      interestPaidTtti = loan.interestPaidTtti + taken;
      interestPaidUsdE8 = loan.interestPaidUsdE8 + taken * price / TTTI_UNIT;
    };
    ctx.store.loans.add(loan.borrower, updated);
    updated;
  };

  func settleOne(ctx : LoanContext, m : Market, borrower : Principal) : ?Types.Loan {
    switch (ctx.store.loans.get(borrower)) {
      case null null;
      case (?loan) ?settleLoan(ctx, m, loan);
    };
  };

  // The hourly tick: settles every loan whose borrower is not in the middle of
  // an operation (that one is settled by the operation itself).
  public func tick(ctx : LoanContext, now : Int) {
    let m = market(ctx, now);
    for (loan in ctx.store.loans.values().toArray().values()) {
      if (not ctx.locks.contains(lockKey(loan.borrower))) ignore settleLoan(ctx, m, loan);
    };
    ctx.store.lastTickAt := now;
  };

  // --- Liquidation ----------------------------------------------------------------

  // Liquidates every loan whose debt reached 90 % of q x g. Nothing happens
  // without a price, a floor or every reserve rate: a loan is never liquidated
  // on a missing value.
  public func liquidationPass(ctx : LoanContext, now : Int) : Nat {
    let m = market(ctx, now);
    let g = switch (m.g) { case (?g) g; case null return 0 };
    if (m.missingRate != null) return 0;
    var count = 0;
    for (loan in ctx.store.loans.values().toArray().values()) {
      let d = debtNow(m, loan);
      if (d > 0 and not ctx.locks.contains(lockKey(loan.borrower)) and ratioBps(d, loan.collateral, g) >= LIQUIDATION_LTV_BPS) {
        liquidate(ctx, m, loan.borrower);
        count += 1;
      };
    };
    count;
  };

  // The whole collateral leaves the circulation (returned account, never the
  // market) and the debt k is cleared: with k <= q the reserve per TTTI-T
  // does not fall.
  func liquidate(ctx : LoanContext, m : Market, borrower : Principal) {
    let loan = switch (settleOne(ctx, m, borrower)) { case (?l) l; case null return };
    let g = m.g ?? 0;
    let d = debtNow(m, loan);
    let ratio = ratioBps(d, loan.collateral, g);
    let fee = IcrcLib.FIXED_FEE;
    let canister = ctx.guarantee.canister;
    if (loan.collateral > fee) {
      switch (
        ctx.ttti.transfer({
          from_subaccount = ?COLLATERAL_SUBACCOUNT;
          to = IcrcLib.returnedAccount(canister);
          amount = Nat.sub(loan.collateral, fee);
          fee = ?fee;
          memo = ?SEIZURE_MEMO;
          created_at_time = null;
        })
      ) {
        case (#Ok(_)) {};
        case (#Err(_)) Runtime.trap("The loan collateral account does not cover the seizure");
      };
    } else {
      ctx.store.reservePending += loan.collateral;
    };
    ctx.store.loans.remove(borrower);
    addEvent(ctx, borrower, ?loan.id, #liquidated({ debtUsdE8 = d; collateralSeized = loan.collateral; ratioBps = ratio; priceUsdE8 = m.p ?? 0; floorUsdE8 = m.f ?? 0 }), m.now);
  };

  // --- Daily credit of the interest -------------------------------------------------

  // Executes the parts released by the exit queue: splits the shares
  // proportional to withdrawTtti, takes them out of the pool and opens the
  // wallet payouts. Runs once a day, with the interest credit.
  public func settlePendingWithdrawals(ctx : LoanContext, now : Int) {
    let dex = ctx.guarantee.dex.dex;
    for (e in ctx.store.engaged.values().toArray().values()) {
      if (e.withdrawTtti == 0) continue;
      let total = positionTtti(dex, e.positionId);
      if (total == 0) continue;
      let s = lendingSplit(e, total);
      let pos = switch (dex.positions.get(e.positionId)) { case (?p) p; case null continue };
      if (s.withdraw >= total) {
        if (withdrawShares(ctx, pos, pos.shares, now)) {
          ctx.store.engaged.remove(e.positionId);
        };
        continue;
      };
      let raw = pos.shares * s.withdraw / total;
      let shares = if (raw == 0) 1 else raw;
      if (withdrawShares(ctx, pos, shares, now)) {
        let remaining = positionTtti(dex, e.positionId);
        let lent = Nat.min(e.lentTtti, remaining);
        if (lent == 0) {
          ctx.store.engaged.remove(e.positionId);
        } else {
          ctx.store.engaged.add(e.positionId, { e with lentTtti = lent; withdrawTtti = 0 });
        };
      };
    };
  };

  // Credits each position's pending interest to its owner's DEX balance in
  // TTTI-T, with the pool fees (feesCollected of the position): one transfer
  // from the collateral account to the TTTI-T custody, its fee shared pro rata.
  // The reserve's interest goes to the returned account. Own ledger: synchronous.
  public func payoutPass(ctx : LoanContext, now : Int) {
    let fee = IcrcLib.FIXED_FEE;
    let canister = ctx.guarantee.canister;
    let dexCtx = ctx.guarantee.dex;
    settlePendingWithdrawals(ctx, now);
    var total = 0;
    for (i in ctx.store.interest.values()) total += i.pending;
    if (total > fee * 2) {
      // Each share pays its part of the transfer fee (rounded up).
      let credits = List.empty<(Types.PositionInterest, Nat)>();
      var credited = 0;
      for (i in ctx.store.interest.values()) {
        if (i.pending > 0) {
          let part = sat(i.pending, ceilDiv(fee * i.pending, total));
          credits.add((i, part));
          credited += part;
        };
      };
      if (credited > 0) {
        switch (
          ctx.ttti.transfer({
            from_subaccount = ?COLLATERAL_SUBACCOUNT;
            to = DexLib.custodyAccount(canister, #tttiT);
            amount = credited;
            fee = ?fee;
            memo = ?INTEREST_MEMO;
            created_at_time = null;
          })
        ) {
          case (#Ok(_)) {
            for ((i, part) in credits.values()) {
              DexLib.credit(dexCtx.balances, i.owner, #tttiT, part);
              switch (dexCtx.dex.positions.get(i.positionId)) {
                case (?pos) {
                  let updated = if (isTttiSide0(dexCtx.dex, pos.poolId)) ({ pos with feesCollected0 = pos.feesCollected0 + part }) else ({ pos with feesCollected1 = pos.feesCollected1 + part });
                  dexCtx.dex.positions.add(i.positionId, updated);
                };
                case null {};
              };
              ctx.store.interest.add(i.positionId, { i with pending = 0; paidTotal = i.paidTotal + part; lastPaidAt = ?now });
            };
            // What the fee did not take of the shares stays with the reserve.
            ctx.store.reservePending += sat(total, credited + fee);
          };
          case (#Err(_)) {};
        };
      };
    };
    let r = ctx.store.reservePending;
    if (r > fee) {
      switch (
        ctx.ttti.transfer({
          from_subaccount = ?COLLATERAL_SUBACCOUNT;
          to = IcrcLib.returnedAccount(canister);
          amount = Nat.sub(r, fee);
          fee = ?fee;
          memo = ?RESERVE_MEMO;
          created_at_time = null;
        })
      ) {
        case (#Ok(_)) {
          ctx.store.reservePending := 0;
          ctx.store.reserveRetiredTotal += r;
        };
        case (#Err(_)) {};
      };
    };
    // Records of positions gone and fully paid are dropped.
    for (i in ctx.store.interest.values().toArray().values()) {
      if (i.pending == 0 and dexCtx.dex.positions.get(i.positionId) == null) ctx.store.interest.remove(i.positionId);
    };
    ctx.store.lastPayoutAt := now;
  };

  func isTttiSide0(dex : DexTypes.DexStore, poolId : Nat) : Bool {
    switch (dex.pools.get(poolId)) {
      case (?pool) pool.token0.ledger == #internal;
      case null true;
    };
  };

  // --- Exit queue (relay, part by part) --------------------------------------------

  // TTTI-T of lent capacity that may leave now. Only the first queued exit is
  // served, and only with the capacity the loans do not use; the rest keeps
  // lending.
  func spareLentTtti(m : Market, lent : Nat, ahead : Nat) : Nat {
    if (ahead > 0 or lent == 0) return 0;
    if (m.usedUsd == 0) return lent;
    let f = m.f ?? 0;
    if (f == 0) return 0;
    let capacity = m.activeCapacityUsd + m.leavingCapacityUsd;
    if (m.usedUsd >= capacity) return 0;
    let spare = capacity - m.usedUsd;
    Nat.min(lent, spare * TTTI_UNIT / f)
  };

  // Splits `shares` out of a position and opens the wallet payouts for both
  // sides. The rest of the position stays in the pool (and keeps lending).
  func withdrawShares(ctx : LoanContext, pos : DexTypes.Position, shares : Nat, now : Int) : Bool {
    let dexCtx = ctx.guarantee.dex;
    let take = Nat.min(shares, pos.shares);
    if (take == 0) return true;
    if (now < pos.unlockAt) return false;
    let targetId = if (take < pos.shares) {
      switch (DexLib.splitPosition(dexCtx.dex, pos.id, take, now)) {
        case (?split) split.id;
        case null return false;
      };
    } else { pos.id };
    let rateOf = ProtocolFeesLib.rateOf({ oracle = ctx.guarantee.oracle; tokenRates = ctx.guarantee.tokenRates }, now);
    switch (DexLib.removeLiquidity(dexCtx.dex, dexCtx.balances, ctx.guarantee.canister, pos.owner, targetId, rateOf, now)) {
      case (#ok(removed)) {
        switch (dexCtx.dex.pools.get(pos.poolId)) {
          case (?pool) {
            let source : DexTypes.WalletPayoutSource = #liquidity({ poolId = pos.poolId; positionId = pos.id });
            switch (DexLib.poolDexToken(pool.token0)) {
              case (?t) ignore RetryLib.openWalletPayout(dexCtx, pos.owner, t, removed.amount0, source);
              case null {};
            };
            switch (DexLib.poolDexToken(pool.token1)) {
              case (?t) ignore RetryLib.openWalletPayout(dexCtx, pos.owner, t, removed.amount1, source);
              case null {};
            };
          };
          case null {};
        };
        true;
      };
      // Its own lock is not over (extended since): it stays in its pool, free.
      case (#err(_)) false;
    };
  };

  // Requests an exit. When the first in line can release all its lent part now
  // the engagement ends (#free); otherwise the exit queues (#queued with its
  // rank, 1 = next) and the part the loans do not need is released at once.
  // `withdraws` = the release takes the position out of its pool to the wallet;
  // false = it only stops lending and stays in its pool.
  func requestExit(ctx : LoanContext, e : Types.Engagement, withdraws : Bool, now : Int) : { #free; #queued : Nat } {
    let positionId = e.positionId;
    var ahead = 0;
    label count for (q in exitQueue(ctx.store).values()) {
      if (q.positionId == positionId) break count;
      ahead += 1;
    };
    let m = market(ctx, now);
    let total = positionTtti(ctx.guarantee.dex.dex, positionId);
    let s = lendingSplit(e, total);
    let released = spareLentTtti(m, s.lent, ahead);
    let newLent = Nat.sub(s.lent, released);
    if (newLent == 0) {
      ctx.store.engaged.remove(positionId);
      addEvent(ctx, e.owner, null, #released({ positionId }), now);
      return #free;
    };
    let requestedAt = switch (e.exitRequestedAt) { case (?t) t; case null now };
    let newWithdraw = if (withdraws) s.withdraw + s.unlent + released else s.withdraw;
    ctx.store.engaged.add(positionId, {
      e with
      exitRequestedAt = ?requestedAt;
      exitWithdraws = withdraws;
      lentTtti = newLent;
      withdrawTtti = newWithdraw;
    });
    if (e.exitRequestedAt == null) addEvent(ctx, e.owner, null, #exitQueued({ positionId }), now);
    #queued(ahead + 1);
  };

  // Called by the DEX withdrawal of a position whose own lock is over. A
  // position not engaged, or engaged and fully replaceable now, leaves (#free;
  // its engagement ends). Otherwise its exit joins the queue (#queued with its
  // rank, 1 = next): it is withdrawn to the owner's wallet part by part when
  // other capacity takes over.
  public func exitOnWithdraw(ctx : LoanContext, positionId : Nat, now : Int) : { #free; #queued : Nat } {
    switch (ctx.store.engaged.get(positionId)) {
      case (?e) requestExit(ctx, e, true, now);
      case null #free;
    };
  };

  // Stops lending a position whose gel is over; it stays in its pool with its
  // fees. Done now when other capacity covers the loans, else queued; the part
  // the loans do not need stops lending at once.
  public func stopLending(ctx : LoanContext, caller : Principal, positionId : Nat, now : Int) : Result.Result<Types.StopLendingResult, Types.LoanError> {
    if (caller.isAnonymous()) return #err(#anonymous);
    let e = switch (ctx.store.engaged.get(positionId)) { case (?e) e; case null return #err(#notEngaged) };
    if (e.owner != caller) return #err(#notPositionOwner);
    // Locks were removed: stopping never waits for a gel.
    switch (requestExit(ctx, e, false, now)) {
      case (#free) #ok(#stopped);
      case (#queued(rank)) #ok(#queued(rank));
    };
  };

  // Serves the exit queue in order, part by part: the unlent part of a
  // withdrawal stops lending at once; the lent part is released as the loans
  // free capacity. Withdrawn parts wait for the daily payoutPass. A stop that
  // cannot end now stays queued with its released part already not lent.
  public func releasePass(ctx : LoanContext, now : Int) : Nat {
    var released = 0;
    label serve for (e in exitQueue(ctx.store).values()) {
      let m = market(ctx, now);
      let dexCtx = ctx.guarantee.dex;
      let pos = switch (dexCtx.dex.positions.get(e.positionId)) { case (?p) p; case null continue serve };
      if (e.exitWithdraws and dexCtx.locks.contains(DexLib.positionLockKey(e.positionId))) break serve;
      let total = positionTtti(dexCtx.dex, e.positionId);
      let s = lendingSplit(e, total);
      let spare = spareLentTtti(m, s.lent, 0);
      let newLent = Nat.sub(s.lent, spare);
      if (newLent > 0) {
        // Keep the rest lending; a withdrawal's released part waits for the
        // daily payout, a stop just stops that part now.
        let newWithdraw = if (e.exitWithdraws) s.withdraw + s.unlent + spare else s.withdraw;
        if (spare == 0 and not (e.exitWithdraws and s.unlent > 0)) continue serve;
        ctx.store.engaged.add(e.positionId, { e with lentTtti = newLent; withdrawTtti = newWithdraw });
        continue serve;
      };
      // No lent part is left: the exit is complete.
      if (e.exitWithdraws) {
        if (not withdrawShares(ctx, pos, pos.shares, now)) {
          // Keep the pending withdrawal for the next daily pass.
          ctx.store.engaged.add(e.positionId, { e with lentTtti = 0; withdrawTtti = total });
          continue serve;
        };
      };
      ctx.store.engaged.remove(e.positionId);
      addEvent(ctx, e.owner, null, #released({ positionId = e.positionId }), now);
      released += 1;
    };
    released;
  };

  // Drops the engagements of positions that no longer exist (pool removal).
  public func pruneEngaged(ctx : LoanContext) {
    for (e in ctx.store.engaged.values().toArray().values()) {
      if (ctx.guarantee.dex.dex.positions.get(e.positionId) == null) ctx.store.engaged.remove(e.positionId);
    };
  };

  public func tickDue(store : Types.LoanStore, now : Int) : Bool = now >= store.lastTickAt + TICK_NS;

  public func payoutDue(store : Types.LoanStore, now : Int) : Bool = now >= store.lastPayoutAt + PAYOUT_NS;

  // One-minute pass: hourly tick when due, liquidation check, exit queue,
  // daily credit when due, cleanup. Synchronous (own ledger and internal
  // balances only).
  public func minutePass(ctx : LoanContext, now : Int) {
    let s = ctx.store;
    if (s.engaged.size() > 0) ageEngagements(ctx, now);
    if (s.loans.size() == 0 and s.interest.size() == 0 and s.reservePending == 0 and exitQueue(s).size() == 0) {
      if (s.engaged.size() > 0) pruneEngaged(ctx);
      return;
    };
    if (tickDue(s, now)) tick(ctx, now);
    ignore liquidationPass(ctx, now);
    ignore releasePass(ctx, now);
    if (payoutDue(s, now)) payoutPass(ctx, now);
    pruneEngaged(ctx);
  };

  // --- Views ------------------------------------------------------------------

  func tokenAmounts(parts : [{ token : Types.PayToken; amount : Nat; rateUsdE8 : Nat }]) : [Types.TokenAmount] {
    parts.map(func(p : { token : Types.PayToken; amount : Nat; rateUsdE8 : Nat }) : Types.TokenAmount = { token = p.token; amount = p.amount; valueUsdE8 = valueOf(p.token, p.amount, p.rateUsdE8) });
  };

  public func marketView(ctx : LoanContext, m : Market) : Types.LoanMarketView {
    let canister = ctx.guarantee.canister;
    var booked = ctx.store.reservePending;
    for (l in ctx.store.loans.values()) booked += l.collateral;
    for (i in ctx.store.interest.values()) booked += i.pending;
    let all = m.activeCapacityUsd + m.leavingCapacityUsd;
    {
      computedAt = m.now;
      mintOngoing = m.mintOngoing;
      reservePerTttiUsdE8 = m.b;
      floorUsdE8 = m.f;
      priceUsdE8 = m.p;
      collateralValueUsdE8 = m.g;
      borrowLtvBps = BORROW_LTV_BPS;
      liquidationLtvBps = LIQUIDATION_LTV_BPS;
      targetLtvBps = TARGET_LTV_BPS;
      capacityUsdE8 = m.activeCapacityUsd;
      leavingUsdE8 = m.leavingCapacityUsd;
      usedUsdE8 = m.usedUsd;
      utilizationBps = utilisationE6(m.usedUsd, all) / 100;
      rateBps = m.rateE6 / 100;
      engagedTtti = m.engagedTtti;
      engagedPositions = ctx.store.engaged.size();
      exitQueue = exitQueue(ctx.store).size();
      loans = ctx.store.loans.size();
      reserveUsdE8 = m.view.reserveUsdE8;
      liquidUsdE8 = m.view.liquidUsdE8;
      lentUsdE8 = m.view.lentUsdE8;
      lentShareBps = if (m.view.reserveUsdE8 == 0) 0 else m.view.lentUsdE8 * BPS / m.view.reserveUsdE8;
      debtShares = m.shares;
      unavailable = unavailableOf(m);
      nextInterestAt = ctx.store.lastTickAt + TICK_NS;
      nextPayoutAt = ctx.store.lastPayoutAt + PAYOUT_NS;
      collateralAccountBalance = IcrcLib.balanceOf(ctx.guarantee.ledger, collateralAccount(canister));
      collateralBooked = booked;
    };
  };

  // The market price at which q x P x 90 % equals the debt (when the price is
  // the binding side of g, i.e. below f).
  func liquidationPrice(d : Nat, q : Nat, f : ?Nat) : ?Nat {
    if (q == 0 or d == 0) return null;
    let p = ceilDiv(d * BPS * TTTI_UNIT, q * LIQUIDATION_LTV_BPS);
    switch (f) {
      case (?ff) { if (p < ff) ?p else null };
      case null ?p;
    };
  };

  public func loanView(m : Market, loan : Types.Loan) : Types.LoanView {
    let d = debtNow(m, loan);
    let dt = if (m.now > loan.accruedAt) Int.abs(m.now - loan.accruedAt) else 0;
    {
      id = loan.id;
      collateral = loan.collateral;
      debtShares = loan.debtShares;
      debtUsdE8 = d;
      repayAll = tokenAmounts(GuaranteeLib.reserveParts(m.liquid, d, true));
      maxDebtUsdE8 = switch (m.g) { case (?g) ?debtLimit(loan.collateral, g, BORROW_LTV_BPS); case null null };
      liquidationDebtUsdE8 = switch (m.g) { case (?g) ?debtLimit(loan.collateral, g, LIQUIDATION_LTV_BPS); case null null };
      ratioBps = switch (m.g) { case (?g) ?ratioBps(d, loan.collateral, g); case null null };
      liquidationPriceUsdE8 = liquidationPrice(d, loan.collateral, m.f);
      interestDueUsdE8 = d * m.rateE6 * dt / (E6 * YEAR_NS);
      interestPaidTtti = loan.interestPaidTtti;
      interestPaidUsdE8 = loan.interestPaidUsdE8;
      rateBps = m.rateE6 / 100;
      openedAt = loan.openedAt;
      accruedAt = loan.accruedAt;
    };
  };

  // Lending state of `positionId` (null when it is not engaged).
  public func positionView(ctx : LoanContext, m : Market, positionId : Nat) : ?Types.PositionLendingView {
    let e = switch (ctx.store.engaged.get(positionId)) { case (?e) e; case null return null };
    let dex = ctx.guarantee.dex.dex;
    let t = positionTtti(dex, positionId);
    let s = lendingSplit(e, t);
    let seniority = seniorityOf(dex, e, m.now);
    let mult = multiplierE6(seniority, underGel(dex, positionId, m.now));
    var rank : ?Nat = null;
    if (e.exitRequestedAt != null) {
      var i = 0;
      label find for (q in exitQueue(ctx.store).values()) {
        i += 1;
        if (q.positionId == positionId) {
          rank := ?i;
          break find;
        };
      };
    };
    let acc = ctx.store.interest.get(positionId);
    ?{
      positionId;
      engaged = true;
      engagedAt = ?e.engagedAt;
      ttti = t;
      lentTtti = s.lent;
      unlentTtti = s.unlent;
      withdrawTtti = s.withdraw;
      capacityUsdE8 = (m.f ?? 0) * s.lent / TTTI_UNIT;
      exitRank = rank;
      exitWithdraws = rank != null and e.exitWithdraws;
      seniorityNs = seniority;
      multiplierBps = mult * BPS / E6;
      pending = switch (acc) { case (?a) a.pending; case null 0 };
      earnedTotal = switch (acc) { case (?a) a.earnedTotal; case null 0 };
    };
  };

  public func myView(ctx : LoanContext, owner : Principal, now : Int) : Types.MyLoanView {
    let m = market(ctx, now);
    let events = List.empty<Types.LoanEvent>();
    label scan for ((_, e) in ctx.store.events.reverseEntries()) {
      if (e.owner == owner) {
        events.add(e);
        if (events.size() >= 30) break scan;
      };
    };
    let positions = List.empty<Types.PositionLendingView>();
    for (e in ctx.store.engaged.values()) {
      if (e.owner == owner) {
        switch (positionView(ctx, m, e.positionId)) { case (?v) positions.add(v); case null {} };
      };
    };
    let byPool = Map.empty<Nat, { var lendable : Nat; var lent : Nat }>();
    for ((id, pos) in ctx.guarantee.dex.dex.positions.entries()) {
      if (pos.owner == owner) {
        let total = positionTtti(ctx.guarantee.dex.dex, id);
        if (total > 0) {
          let s = switch (ctx.store.engaged.get(id)) {
            case (?e) lendingSplit(e, total);
            case null { { lent = 0; unlent = total; withdraw = 0 } };
          };
          let cell = switch (byPool.get(pos.poolId)) {
            case (?c) c;
            case null {
              let c = { var lendable = 0; var lent = 0 };
              byPool.add(pos.poolId, c);
              c;
            };
          };
          cell.lendable += s.unlent;
          cell.lent += s.lent;
        };
      };
    };
    let lendable = byPool.entries().map(
      func((poolId, c)) : Types.LendableView = { poolId; lendableTtti = c.lendable; lentTtti = c.lent }
    ).toArray();
    let existing = ctx.store.loans.get(owner);
    let collateral = switch (existing) { case (?l) l.collateral; case null 0 };
    let debt = switch (existing) { case (?l) debtNow(m, l); case null 0 };
    let wallet = sat(IcrcLib.balanceOf(ctx.guarantee.ledger, { owner; subaccount = null }), IcrcLib.FIXED_FEE);
    {
      loan = switch (existing) { case (?l) ?loanView(m, l); case null null };
      market = marketView(ctx, m);
      lendable;
      maxBorrowUsdE8 = maxBorrow(m, debt, collateral + wallet);
      positions = positions.toArray();
      events = events.toArray();
    };
  };

  // --- Borrow -------------------------------------------------------------------

  type Plan = {
    payouts : [GuaranteeTypes.ReservePayoutLine];
    leftAside : [GuaranteeTypes.ReserveLeftAsideLine];
    grossUsd : Nat;
    netUsd : Nat;
  };

  // `amountUsd` in the reserve tokens pro rata of the liquid reserve, each
  // ledger fee taken from its amount; parts at or below their fee are left
  // aside (not lent). Same split as the redemption.
  public func planPayout(liquid : [GuaranteeTypes.ReserveTokenLine], amountUsd : Nat) : Plan {
    let split = GuaranteeLib.splitByLedgerFee(GuaranteeLib.reserveParts(liquid, amountUsd, false));
    var gross = 0;
    var net = 0;
    for (p in split.payouts.values()) {
      gross += p.valueUsdE8;
      net += p.netValueUsdE8;
    };
    { payouts = split.payouts; leftAside = split.leftAside; grossUsd = gross; netUsd = net };
  };

  type Checked = {
    plan : Plan;
    newShares : Nat;
    collateral : Nat;
    collateralAfter : Nat;
    debtBefore : Nat;
    debtAfter : Nat;
  };

  // Every rule of a borrowing (collateral added, amount) at market `m`.
  func checkBorrow(ctx : LoanContext, m : Market, caller : Principal, addCollateral : Nat, amountUsdE8 : Nat) : Result.Result<Checked, Types.LoanError> {
    let existing = ctx.store.loans.get(caller);
    let collateral = switch (existing) { case (?l) l.collateral; case null 0 };
    let shares = switch (existing) { case (?l) l.debtShares; case null 0 };
    let collateralAfter = collateral + addCollateral;
    let b = m.b ?? 0;
    let debtBefore = debtOf(shares, b);
    if (amountUsdE8 == 0) {
      return #ok({ plan = { payouts = []; leftAside = []; grossUsd = 0; netUsd = 0 }; newShares = 0; collateral; collateralAfter; debtBefore; debtAfter = debtBefore });
    };
    switch (unavailableOf(m)) {
      case (?r) return #err(#closed(r));
      case null {};
    };
    let g = m.g ?? 0;
    let f = m.f ?? 0;
    let plan = planPayout(m.liquid, amountUsdE8);
    if (plan.payouts.size() == 0) return #err(#payoutBelowLedgerFees);
    let newShares = sharesFor(plan.grossUsd, b, true);
    let debtAfter = debtOf(shares + newShares, b);
    if (debtAfter > debtLimit(collateralAfter, g, BORROW_LTV_BPS)) {
      return #err(#exceedsCollateralLimit({ maxBorrowUsdE8 = sat(debtLimit(collateralAfter, g, BORROW_LTV_BPS), debtBefore) }));
    };
    // I1 on the capacity that is not leaving: sum of min(D, q x f) <= K.
    let usedAfter = sat(m.usedUsd, safePart(debtBefore, collateral, f)) + safePart(debtAfter, collateralAfter, f);
    if (usedAfter > m.activeCapacityUsd) return #err(#exceedsCapacity({ availableUsdE8 = sat(m.activeCapacityUsd, m.usedUsd) }));
    // Lent share <= 50 % of the reserve: lent after <= liquid after.
    if (m.view.lentUsdE8 + plan.grossUsd > sat(m.view.liquidUsdE8, plan.grossUsd)) {
      return #err(#exceedsLendableLiquidity({ availableUsdE8 = sat(m.view.liquidUsdE8, m.view.lentUsdE8) / 2 }));
    };
    #ok({ plan; newShares; collateral; collateralAfter; debtBefore; debtAfter });
  };

  // Largest new borrowing with `collateral` TTTI-T in all (USD e8).
  func maxBorrow(m : Market, debt : Nat, collateral : Nat) : Nat {
    if (unavailableOf(m) != null) return 0;
    let g = m.g ?? 0;
    let byCollateral = sat(debtLimit(collateral, g, BORROW_LTV_BPS), debt);
    let byCapacity = sat(m.activeCapacityUsd, m.usedUsd);
    let byLiquidity = sat(m.view.liquidUsdE8, m.view.lentUsdE8) / 2;
    Nat.min(byCollateral, Nat.min(byCapacity, byLiquidity));
  };

  // Preview of a borrowing of `amountUsdE8`: the collateral to take from the
  // wallet (enough for 50 % of q x g, else what the wallet holds within 80 %),
  // the payout, the ratio, the liquidation price and the rate after.
  public func quoteBorrow(ctx : LoanContext, caller : Principal, amountUsdE8 : Nat, now : Int) : Result.Result<Types.BorrowQuote, Types.LoanError> {
    let m = market(ctx, now);
    let fee = IcrcLib.FIXED_FEE;
    let wallet = IcrcLib.balanceOf(ctx.guarantee.ledger, { owner = caller; subaccount = null });
    let usable = sat(wallet, fee);
    let existing = ctx.store.loans.get(caller);
    let collateral = switch (existing) { case (?l) l.collateral; case null 0 };
    let shares = switch (existing) { case (?l) l.debtShares; case null 0 };
    let b = m.b ?? 0;
    let g = m.g ?? 0;
    let debtBefore = debtOf(shares, b);
    let maxUsd = maxBorrow(m, debtBefore, collateral + usable);
    if (amountUsdE8 == 0) return #err(#amountTooSmall);
    switch (unavailableOf(m)) {
      case (?r) return #err(#closed(r));
      case null {};
    };
    let plan = planPayout(m.liquid, amountUsdE8);
    let debtAfter = debtOf(shares + sharesFor(plan.grossUsd, b, true), b);
    let target = collateralFor(debtAfter, g, TARGET_LTV_BPS);
    let add = if (collateral >= target) 0 else Nat.min(sat(target, collateral), usable);
    switch (checkBorrow(ctx, m, caller, add, amountUsdE8)) {
      case (#err(#exceedsCollateralLimit(_))) #err(#exceedsCollateralLimit({ maxBorrowUsdE8 = maxUsd }));
      case (#err(e)) #err(e);
      case (#ok(c)) {
        let allCap = m.activeCapacityUsd + m.leavingCapacityUsd;
        #ok({
          collateralToAdd = add;
          tttiFee = fee;
          walletTtti = wallet;
          collateralAfter = c.collateralAfter;
          debtBeforeUsdE8 = c.debtBefore;
          debtAfterUsdE8 = c.debtAfter;
          maxBorrowUsdE8 = maxUsd;
          payouts = c.plan.payouts;
          leftAside = c.plan.leftAside;
          netPayoutUsdE8 = c.plan.netUsd;
          ratioAfterBps = ratioBps(c.debtAfter, c.collateralAfter, g);
          liquidationDebtUsdE8 = debtLimit(c.collateralAfter, g, LIQUIDATION_LTV_BPS);
          liquidationPriceUsdE8 = liquidationPrice(c.debtAfter, c.collateralAfter, m.f);
          rateBps = rateOfUtilisation(utilisationE6(m.usedUsd + c.plan.grossUsd, allCap)) / 100;
        });
      };
    };
  };

  func dexOf(token : Types.PayToken) : DexTypes.DexToken = GuaranteeLib.dexOf(token);

  func tokenKeys(owner : Principal) : [Text] {
    GuaranteeLib.RESERVE_TOKENS.map(func(t : Types.PayToken) : Text = RetryLib.dexLockKey(owner, dexOf(t)));
  };

  func lockAll(ctx : LoanContext, keys : [Text]) : Bool {
    let locks = ctx.guarantee.dex.locks;
    for (i in keys.keys()) {
      if (not RetryLib.tryLock(locks, keys[i])) {
        var j = 0;
        while (j < i) {
          RetryLib.unlock(locks, keys[j]);
          j += 1;
        };
        return false;
      };
    };
    true;
  };

  func unlockAll(ctx : LoanContext, keys : [Text]) {
    for (k in keys.values()) RetryLib.unlock(ctx.guarantee.dex.locks, k);
  };

  func tttiPullError(e : Icrc.TransferFromError, required : Nat) : Types.LoanError {
    switch (e) {
      case (#InsufficientFunds({ balance })) #tttiBalanceInsufficient({ balance; required });
      case (#InsufficientAllowance({ allowance })) #allowanceInsufficient({ allowance; required });
      case (#GenericError({ message })) #pullFailed(message);
      case (_) #pullFailed("The TTTI-T transfer was refused");
    };
  };

  // Pulls `amount` TTTI-T from the caller's wallet into the collateral account
  // (own ledger, synchronous). The fee is paid on top: allowance amount + fee.
  func pullCollateral(ctx : LoanContext, caller : Principal, amount : Nat) : Result.Result<Nat, Types.LoanError> {
    let fee = IcrcLib.FIXED_FEE;
    switch (
      ctx.ttti.transferFrom({
        spender_subaccount = null;
        from = { owner = caller; subaccount = null };
        to = collateralAccount(ctx.guarantee.canister);
        amount;
        fee = ?fee;
        memo = ?COLLATERAL_MEMO;
        created_at_time = null;
      })
    ) {
      case (#Ok(block)) #ok(block);
      case (#Err(e)) #err(tttiPullError(e, amount + fee));
    };
  };

  // Sends `amount` TTTI-T of collateral back to `owner` (fee taken from it).
  func sendCollateral(ctx : LoanContext, owner : Principal, amount : Nat) : Result.Result<Nat, Types.LoanError> {
    let fee = IcrcLib.FIXED_FEE;
    if (amount <= fee) return #err(#amountTooSmall);
    switch (
      ctx.ttti.transfer({
        from_subaccount = ?COLLATERAL_SUBACCOUNT;
        to = { owner; subaccount = null };
        amount = Nat.sub(amount, fee);
        fee = ?fee;
        memo = ?COLLATERAL_MEMO;
        created_at_time = null;
      })
    ) {
      case (#Ok(block)) #ok(block);
      case (#Err(_)) #err(#transferFailed("The loan collateral account could not send the TTTI-T"));
    };
  };

  func commonChecks(ctx : LoanContext, caller : Principal) : ?Types.LoanError {
    if (caller.isAnonymous()) return ?#anonymous;
    if (GuaranteeLib.acknowledgementError(ctx.guarantee.acknowledgements, caller) != null) return ?#acknowledgementRequired;
    null;
  };

  public type Executed = {
    loanId : Nat;
    collateralBlock : ?Nat;
    opened : [(GuaranteeTypes.ReservePayoutLine, RetryLib.WalletOpen)];
    loan : Types.Loan;
  };

  // The synchronous core of `borrow` (after the fresh rate read): settles the
  // interest due, checks every rule, pulls the collateral, takes the reserve
  // tokens, opens the wallet payouts and records the debt k. A trap anywhere
  // undoes the whole message.
  public func executeBorrow(ctx : LoanContext, caller : Principal, args : Types.BorrowArgs, now : Int) : Result.Result<Executed, Types.LoanError> {
    ignore settleOne(ctx, market(ctx, now), caller);
    let m = market(ctx, now);
    let c = switch (checkBorrow(ctx, m, caller, args.addCollateral, args.amountUsdE8)) { case (#ok(c)) c; case (#err(e)) return #err(e) };
    if (args.amountUsdE8 > 0 and c.plan.netUsd < args.minNetPayoutUsdE8) {
      return #err(#slippage({ expectedPayoutUsdE8 = args.minNetPayoutUsdE8; payoutUsdE8 = c.plan.netUsd }));
    };
    // Every refusal is above. Funds move from here, in this message.
    let collateralBlock : ?Nat = if (args.addCollateral > 0) {
      switch (pullCollateral(ctx, caller, args.addCollateral)) {
        case (#ok(b)) ?b;
        case (#err(e)) return #err(e);
      };
    } else null;
    let existing = ctx.store.loans.get(caller);
    let loanId = switch (existing) {
      case (?l) l.id;
      case null {
        let id = ctx.store.nextLoanId;
        ctx.store.nextLoanId += 1;
        id;
      };
    };
    let dexCtx = ctx.guarantee.dex;
    let canister = ctx.guarantee.canister;
    let opened = List.empty<(GuaranteeTypes.ReservePayoutLine, RetryLib.WalletOpen)>();
    for (line in c.plan.payouts.values()) {
      let t = dexOf(line.token);
      if (not GuaranteeLib.debitAccount(ctx.guarantee.guaranteeAccount, line.token, line.amount)) {
        Runtime.trap("The reserve account does not cover the loan");
      };
      if (not DexLib.debit(dexCtx.balances, canister, t, line.amount)) {
        Runtime.trap("The contract balance does not cover the loan");
      };
      DexLib.credit(dexCtx.balances, caller, t, line.amount);
      opened.add((line, RetryLib.openWalletPayout(dexCtx, caller, t, line.amount, #loan({ loanId }))));
    };
    let loan : Types.Loan = switch (existing) {
      case (?l) ({ l with collateral = c.collateralAfter; debtShares = l.debtShares + c.newShares });
      case null ({
        id = loanId;
        borrower = caller;
        collateral = c.collateralAfter;
        debtShares = c.newShares;
        openedAt = now;
        accruedAt = now;
        interestCarry = 0;
        interestPaidTtti = 0;
        interestPaidUsdE8 = 0;
      });
    };
    ctx.store.loans.add(caller, loan);
    addEvent(ctx, caller, ?loanId, #borrowed({ usdE8 = c.plan.grossUsd; collateralAdded = args.addCollateral }), now);
    #ok({ loanId; collateralBlock; opened = opened.toArray(); loan });
  };

  // Adds collateral and / or borrows (quoteBorrow gives the collateral to
  // add). The collateral is pulled and the payouts recorded in one
  // synchronous block after the fresh rate read; the payouts are then sent to
  // the wallet (WP: resent by the timer until they arrive).
  public func borrow(ctx : LoanContext, caller : Principal, args : Types.BorrowArgs) : async Result.Result<Types.BorrowResult, Types.LoanError> {
    switch (commonChecks(ctx, caller)) { case (?e) return #err(e); case null {} };
    if (args.addCollateral == 0 and args.amountUsdE8 == 0) return #err(#amountTooSmall);
    if (args.amountUsdE8 > 0 and ctx.guarantee.sale.salesPaused) return #err(#salesPaused);
    if (args.amountUsdE8 > 0 and ctx.guarantee.dex.pause.paused) return #err(#dexPaused);
    let lk = lockKey(caller);
    if (not RetryLib.tryLock(ctx.locks, lk)) return #err(#operationInProgress);
    let keys = tokenKeys(caller);
    if (not lockAll(ctx, keys)) {
      RetryLib.unlock(ctx.locks, lk);
      return #err(#operationInProgress);
    };
    try {
      let fee = IcrcLib.FIXED_FEE;
      if (args.addCollateral > 0) {
        let held = IcrcLib.balanceOf(ctx.guarantee.ledger, { owner = caller; subaccount = null });
        if (held < args.addCollateral + fee) return #err(#tttiBalanceInsufficient({ balance = held; required = args.addCollateral + fee }));
      };
      // Rates read now; every amount is computed in the block that moves the funds.
      if (args.amountUsdE8 > 0) await ctx.guarantee.refreshRates(GuaranteeLib.RESERVE_TOKENS);
      let done = switch (executeBorrow(ctx, caller, args, Time.now())) { case (#ok(d)) d; case (#err(e)) return #err(e) };
      let dexCtx = ctx.guarantee.dex;
      // Sends (the owner / token DEX locks are held).
      let payouts = List.empty<Types.LoanPayout>();
      for ((line, open) in done.opened.values()) {
        let t = dexOf(line.token);
        let outcome : DexTypes.WalletSendOutcome = switch (open) {
          case (#nothing) #nothingToSend;
          case (#carried({ amount; fee })) #carriedToNextSend({ token = t; amount; fee });
          case (#opened(p)) {
            let netAmount = p.attempt.request.amount;
            if (not p.reserved) {
              #retrying({ token = t; transferN = p.n; netAmount; reason = "The balance could not be reserved; retried automatically" });
            } else {
              try {
                let sent = await RetryLib.sendWalletPayout(dexCtx, p.n);
                switch (sent.status, sent.attempt.outcome) {
                  case (#completed(blockIndex), _) #sent({ token = t; transferN = p.n; blockIndex; netAmount });
                  case (_, #failed(reason)) #retrying({ token = t; transferN = p.n; netAmount; reason });
                  case _ #pending({ token = t; transferN = p.n; netAmount });
                };
              } catch (_) {
                #pending({ token = t; transferN = p.n; netAmount });
              };
            };
          };
        };
        payouts.add({ token = line.token; amount = line.amount; netAmount = line.netAmount; outcome });
      };
      let mNow = market(ctx, Time.now());
      let current = ctx.store.loans.get(caller) ?? done.loan;
      #ok({ loanId = done.loanId; collateralBlock = done.collateralBlock; payouts = payouts.toArray(); loan = loanView(mNow, current) });
    } finally {
      unlockAll(ctx, keys);
      RetryLib.unlock(ctx.locks, lk);
    };
  };

  // --- Repay --------------------------------------------------------------------

  // The collateral a debt keeps after a repayment: what puts the debt left at
  // 50 % of q x g. A partial repayment first brings the ratio back to 50 %;
  // only the collateral beyond that goes back to the wallet. All of it goes
  // back when nothing is owed.
  public func collateralKept(debtAfter : Nat, collateral : Nat, g : ?Nat) : Nat {
    if (debtAfter == 0) return 0;
    switch (g) {
      case (?gv) { if (gv == 0) collateral else Nat.min(collateral, collateralFor(debtAfter, gv, TARGET_LTV_BPS)) };
      case null collateral;
    };
  };

  // Preview of repaying `fractionE6` (1 000 000 = all) of the debt: the tokens
  // pulled from the wallet (composition of the reserve now, rounded up) and the
  // collateral that comes back.
  public func quoteRepay(ctx : LoanContext, caller : Principal, fractionE6 : Nat, now : Int) : Result.Result<Types.RepayQuote, Types.LoanError> {
    let loan = switch (ctx.store.loans.get(caller)) { case (?l) l; case null return #err(#noLoan) };
    if (fractionE6 == 0) return #err(#amountTooSmall);
    let m = market(ctx, now);
    switch (m.missingRate) { case (?t) return #err(#closed(#rateMissing(t))); case null {} };
    let b = switch (m.b) { case (?b) b; case null return #err(#closed(#noCirculation)) };
    let all = fractionE6 >= E6;
    let shares = if (all) loan.debtShares else ceilDiv(loan.debtShares * fractionE6, E6);
    let value = debtOf(shares, b);
    let lines = tokenAmounts(GuaranteeLib.reserveParts(m.liquid, value, true));
    let left = sat(loan.debtShares, shares);
    let kept = collateralKept(debtOf(left, b), loan.collateral, m.g);
    #ok({ lines; valueUsdE8 = value; collateralReturned = sat(loan.collateral, kept); closes = left == 0 });
  };

  // Applies `amount` of `token` received from `caller` (already credited to
  // the caller's DEX balance by the deposit) at `rate`: moved to the contract
  // balance and the guarantee account; k falls by its value / b (rounded
  // down). `all`: the last part of a full repayment clears k. False when the
  // caller's DEX balance does not hold it (nothing changed).
  public func applyRepayment(ctx : LoanContext, caller : Principal, token : Types.PayToken, amount : Nat, rate : Nat, b : Nat, all : Bool) : Bool {
    let dexCtx = ctx.guarantee.dex;
    let t = dexOf(token);
    let cur = switch (ctx.store.loans.get(caller)) { case (?l) l; case null return false };
    if (amount == 0) return false;
    if (not DexLib.debit(dexCtx.balances, caller, t, amount)) return false;
    DexLib.credit(dexCtx.balances, ctx.guarantee.canister, t, amount);
    GuaranteeLib.creditAccount(ctx.guarantee.guaranteeAccount, token, amount);
    let paid = sharesFor(valueOf(token, amount, rate), b, false);
    ctx.store.loans.add(caller, { cur with debtShares = if (all) 0 else sat(cur.debtShares, paid) });
    true;
  };

  // After a repayment: the collateral beyond 50 % of q x g goes back to the
  // wallet, all of it when nothing is owed (the loan closes). Returns
  // (closed, TTTI-T returned after the fee, block).
  public func returnCollateral(ctx : LoanContext, caller : Principal, m : Market) : (Bool, Nat, ?Nat) {
    let cur = switch (ctx.store.loans.get(caller)) { case (?l) l; case null return (false, 0, null) };
    let kept = collateralKept(debtNow(m, cur), cur.collateral, m.g);
    let back = sat(cur.collateral, kept);
    let fee = IcrcLib.FIXED_FEE;
    var returned = 0;
    var block : ?Nat = null;
    if (back > fee) {
      switch (sendCollateral(ctx, caller, back)) {
        case (#ok(bk)) {
          block := ?bk;
          returned := Nat.sub(back, fee);
        };
        case (#err(_)) Runtime.trap("The loan collateral account could not return the collateral");
      };
    };
    let closes = cur.debtShares == 0;
    if (closes) {
      // A remainder at or below the fee stays with the reserve.
      if (back <= fee) ctx.store.reservePending += back;
      ctx.store.loans.remove(caller);
      addEvent(ctx, caller, ?cur.id, #closed({ collateralReturned = returned }), m.now);
    } else if (returned > 0) {
      ctx.store.loans.add(caller, { cur with collateral = kept });
    };
    (closes, returned, block);
  };

  // An unknown ledger outcome: the DD deposit is checked again by the timer;
  // if it arrived, the amount is in the borrower's DEX balance.
  let UNKNOWN_TEXT : Text = "The ledger did not answer; the transfer is checked again automatically and, if it went through, the amount goes to your DEX balance";

  // Repays `fractionE6` (1 000 000 = all) of the debt from the caller's wallet,
  // in the composition of the reserve now (one ICRC-2 transfer_from per token;
  // approve each amount of quoteRepay + its fee, with a small margin). Each
  // token received goes back to the guarantee account and lowers k by its
  // value. The collateral beyond 50 % then comes back to the wallet; all of it
  // when nothing is owed any more.
  public func repay(ctx : LoanContext, caller : Principal, fractionE6 : Nat) : async Result.Result<Types.RepayResult, Types.LoanError> {
    switch (commonChecks(ctx, caller)) { case (?e) return #err(e); case null {} };
    if (fractionE6 == 0) return #err(#amountTooSmall);
    if (ctx.guarantee.dex.pause.paused) return #err(#dexPaused);
    let lk = lockKey(caller);
    if (not RetryLib.tryLock(ctx.locks, lk)) return #err(#operationInProgress);
    let keys = tokenKeys(caller);
    if (not lockAll(ctx, keys)) {
      RetryLib.unlock(ctx.locks, lk);
      return #err(#operationInProgress);
    };
    try {
      if (ctx.store.loans.get(caller) == null) return #err(#noLoan);
      await ctx.guarantee.refreshRates(GuaranteeLib.RESERVE_TOKENS);
      let m0 = market(ctx, Time.now());
      let loan = switch (settleOne(ctx, m0, caller)) { case (?l) l; case null return #err(#noLoan) };
      switch (m0.missingRate) { case (?t) return #err(#closed(#rateMissing(t))); case null {} };
      let b = switch (m0.b) { case (?b) b; case null return #err(#closed(#noCirculation)) };
      let all = fractionE6 >= E6;
      let shares = if (all) loan.debtShares else ceilDiv(loan.debtShares * fractionE6, E6);
      let parts = GuaranteeLib.reserveParts(m0.liquid, debtOf(shares, b), true);
      let dexCtx = ctx.guarantee.dex;
      let lines = List.empty<Types.RepayLineOutcome>();
      var repaidUsd = 0;
      var received = 0;
      for (p in parts.values()) {
        let t = dexOf(p.token);
        let openedT = RetryLib.openDexDeposit(dexCtx, caller, t, p.amount);
        var reached = true;
        let (transfer, _) = try { await RetryLib.sendDexDepositDetailed(dexCtx, openedT.n) } catch (_) {
          reached := false;
          (openedT, null);
        };
        if (not reached) {
          lines.add({ token = p.token; amount = p.amount; outcome = #failed(UNKNOWN_TEXT) });
        } else switch (transfer.status) {
          case (#completed(block)) {
            received += 1;
            // The last part of a full repayment clears k when every part arrived.
            let last = all and received == parts.size();
            if (applyRepayment(ctx, caller, p.token, p.amount, p.rateUsdE8, b, last)) {
              repaidUsd += valueOf(p.token, p.amount, p.rateUsdE8);
              lines.add({ token = p.token; amount = p.amount; outcome = #ok({ block }) });
            } else {
              lines.add({ token = p.token; amount = p.amount; outcome = #failed("Received but not applied: it stays in your DEX balance") });
            };
          };
          case (#inProgress) {
            let text = if (transfer.attempt.outcome == #unknown) UNKNOWN_TEXT else transfer.attempt.lastError ?? "The transfer was refused";
            lines.add({ token = p.token; amount = p.amount; outcome = #failed(text) });
          };
          case (_) {
            lines.add({ token = p.token; amount = p.amount; outcome = #failed(transfer.attempt.lastError ?? "The transfer was refused") });
          };
        };
      };
      let now = Time.now();
      let m = market(ctx, now);
      var closed = false;
      var returned = 0;
      var collateralBlock : ?Nat = null;
      if (repaidUsd > 0) {
        let (c, r, bk) = returnCollateral(ctx, caller, m);
        closed := c;
        returned := r;
        collateralBlock := bk;
        addEvent(ctx, caller, ?loan.id, #repaid({ usdE8 = repaidUsd; collateralReturned = returned }), now);
      };
      #ok({
        lines = lines.toArray();
        repaidUsdE8 = repaidUsd;
        closed;
        collateralReturned = returned;
        collateralBlock;
        loan = switch (ctx.store.loans.get(caller)) { case (?l) ?loanView(m, l); case null null };
      });
    } finally {
      unlockAll(ctx, keys);
      RetryLib.unlock(ctx.locks, lk);
    };
  };

  // --- Lending: engage -------------------------------------------------------------

  // Engages a whole pool position of a native TTTI-T pool to lend (or keeps
  // it lending when its exit was waiting). It stays in its pool with its fees
  // and its own lock.
  public func engage(ctx : LoanContext, caller : Principal, positionId : Nat, now : Int) : Result.Result<Types.PositionLendingView, Types.LoanError> {
    if (caller.isAnonymous()) return #err(#anonymous);
    let dex = ctx.guarantee.dex.dex;
    let pos = switch (dex.positions.get(positionId)) { case (?p) p; case null return #err(#positionNotFound) };
    if (pos.owner != caller) return #err(#notPositionOwner);
    let pool = switch (dex.pools.get(pos.poolId)) { case (?p) p; case null return #err(#positionNotFound) };
    if (pool.kind != #tttiPair or pool.status == #removed or pool.removedAt != null) return #err(#notTttiPool);
    let total = positionTtti(dex, positionId);
    switch (ctx.store.engaged.get(positionId)) {
      case (?e) {
        let s = lendingSplit(e, total);
        if (e.exitRequestedAt == null and s.unlent == 0 and s.withdraw == 0) return #err(#alreadyEngaged);
        // Lends the whole position again and cancels any waiting exit.
        ctx.store.engaged.add(positionId, { e with exitRequestedAt = null; exitWithdraws = false; lentTtti = total; withdrawTtti = 0 });
      };
      case null {
        ctx.store.engaged.add(positionId, { positionId; owner = caller; engagedAt = now; exitRequestedAt = null; exitWithdraws = false; lentTtti = total; withdrawTtti = 0; lentLockedNs = 0; countedAt = now });
        addEvent(ctx, caller, null, #engaged({ positionId }), now);
      };
    };
    let m = market(ctx, now);
    switch (positionView(ctx, m, positionId)) {
      case (?v) #ok(v);
      case null #err(#positionNotFound);
    };
  };

  // Adds `amount` TTTI-T of a position to its lending engagement, opening the
  // engagement if needed. Returns false when the amount is not available in
  // that native TTTI-T pool position.
  public func lendPart(ctx : LoanContext, caller : Principal, positionId : Nat, amount : Nat, now : Int) : Bool {
    if (amount == 0) return false;
    let dex = ctx.guarantee.dex.dex;
    let pos = switch (dex.positions.get(positionId)) { case (?p) p; case null return false };
    if (pos.owner != caller) return false;
    let pool = switch (dex.pools.get(pos.poolId)) { case (?p) p; case null return false };
    if (pool.kind != #tttiPair or pool.status == #removed or pool.removedAt != null) return false;
    let total = positionTtti(dex, positionId);
    let s = switch (ctx.store.engaged.get(positionId)) {
      case (?e) lendingSplit(e, total);
      case null { { lent = 0; unlent = total; withdraw = 0 } };
    };
    // Only the unlent part can be lent; a pending withdrawal keeps its part.
    let give = Nat.min(amount, s.unlent);
    if (give == 0) return false;
    switch (ctx.store.engaged.get(positionId)) {
      case (?e) {
        ctx.store.engaged.add(positionId, { e with lentTtti = s.lent + give; exitRequestedAt = null; exitWithdraws = false });
      };
      case null {
        ctx.store.engaged.add(positionId, { positionId; owner = caller; engagedAt = now; exitRequestedAt = null; exitWithdraws = false; lentTtti = give; withdrawTtti = 0; lentLockedNs = 0; countedAt = now });
        addEvent(ctx, caller, null, #engaged({ positionId }), now);
      };
    };
    true;
  };

  // Lends a fraction of the caller's un-lent native TTTI-T positions. The last
  // position can be lent in part; positions are taken in id order.
  public func lendLiquidity(
    ctx : LoanContext,
    caller : Principal,
    poolId : ?Nat,
    fractionE6 : Nat,
    now : Int,
  ) : Result.Result<Types.LendResult, Types.LoanError> {
    if (caller.isAnonymous()) return #err(#anonymous);
    if (fractionE6 == 0) return #err(#amountTooSmall);
    let fraction = Nat.min(fractionE6, E6);
    let dex = ctx.guarantee.dex.dex;
    let candidates = List.empty<(Nat, Nat)>();
    var lendable = 0;
    for ((id, pos) in dex.positions.entries()) {
      let pool = switch (dex.pools.get(pos.poolId)) { case (?p) p; case null continue };
      let matches = switch (poolId) { case (?wanted) pos.poolId == wanted; case null true };
      if (pos.owner == caller and matches and pool.kind == #tttiPair and pool.status != #removed and pool.removedAt == null and pool.totalShares > 0) {
        let total = positionTtti(dex, id);
        let available = switch (ctx.store.engaged.get(id)) {
          case (?e) (lendingSplit(e, total)).unlent;
          case null total;
        };
        if (available > 0) {
          candidates.add((id, available));
          lendable += available;
        };
      };
    };
    if (lendable == 0) return #err(#nothingToLend);
    let target = lendable * fraction / E6;
    if (target == 0) return #err(#nothingToLend);
    let sorted = Array.sort(candidates.toArray(), func(a, b) = Nat.compare(a.0, b.0));
    let ids = List.empty<Nat>();
    var lent = 0;
    label take for ((id, available) in sorted.values()) {
      let remaining = Nat.sub(target, lent);
      if (remaining == 0) break take;
      let amount = Nat.min(remaining, available);
      if (lendPart(ctx, caller, id, amount, now)) {
        ids.add(id);
        lent += amount;
      };
    };
    if (ids.size() == 0) return #err(#nothingToLend);
    #ok({ lentTtti = lent; positionIds = ids.toArray() });
  };
};
