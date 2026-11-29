import Int "mo:core/Int";
import List "mo:core/List";
import Map "mo:core/Map";
import Nat "mo:core/Nat";
import Principal "mo:core/Principal";
import Result "mo:core/Result";
import Set "mo:core/Set";
import Text "mo:core/Text";
import Time "mo:core/Time";
import Timer "mo:core/Timer";
import Types "../types/dex-reserve";
import DexTypes "../types/dex";
import BatchTypes "../types/dex-batch";
import InflightTypes "../types/inflight";
import RetryTypes "../types/retry";
import CreatorFeesLib "creator-fees";
import DexLib "dex";
import IcrcLib "icrc";
import PayTokenLib "pay-token";
import ProtocolFeesLib "protocol-fees";
import RetryLib "retry";
import InflightLib "inflight";
import RouterLib "router";
import AuctionLib "auction";
import AuctionTypes "../types/auction";
import GuaranteeLib "guarantee";
import GuaranteeTypes "../types/guarantee";

// DEX lot 6: reserve check and the DEX-specific pause. Each ledger account is
// compared only with its own obligations, never mixed with another account:
// DEX holdings per token, pair-request deposits, MINT_FEE per paid token and
// PROTOCOL_FEES. Reserves are bookkeeping only; nothing here corrects a
// difference, sends an alert or touches the sale.
module {
  // Weekly full audit of every account (7 days). The hourly timer only tests
  // whether it is due (no ledger read otherwise).
  public let CHECK_INTERVAL_SECONDS : Nat = 604_800;
  let AUDIT_INTERVAL_NS : Int = 604_800_000_000_000;
  // Post-movement re-read: accounts re-read per 60 s pass, and the longest
  // account listing read outside the full audit.
  let SPOT_PER_PASS : Nat = 6;
  let SPOT_MAX_ACCOUNTS : Nat = 10;
  // Short mismatch history.
  public let MAX_HISTORY : Nat = 50;

  let PAY_TOKENS : [DexTypes.DexToken] = [#icp, #ckbtc, #ckusdc, #ckusdt, #cketh];

  // Everything the check reads (references, no copy). Transient.
  public type ReserveContext = {
    store : Types.DexReserveStore;
    lock : Types.CheckLock;
    dex : RetryLib.DexContext;
    fees : ProtocolFeesLib.ProtocolFeeContext;
    router : RouterLib.RouterContext;
    auction : AuctionTypes.AuctionStore; // PTM-6a: bids and deposits in flight
    closing : AuctionTypes.ClosingStore; // PTM-6b: withdrawable and pending-settlement balances
    inflight : InflightTypes.InflightStore; // PTM-9e: stored index of unfinished operations
    batch : BatchTypes.BatchStore; // PTM-9e: stored cursor, batch size, alert, zeroed accounts
    guaranteeAccount : GuaranteeTypes.GuaranteeAccountStore; // PTM-10d: guarantee account per token (reference)
    breakdown : BreakdownCache; // PTM-10d: per-token breakdown of the check in progress and the last one (transient)
    spot : SpotState; // post-movement re-read queue (transient)
  };

  // Accounts touched by a pool movement, re-read at the next 60 s pass, and
  // the last payout-time reads and re-reads. Lost on upgrade (the weekly audit
  // still covers every account).
  public type SpotState = {
    queue : Map.Map<Text, Target>;
    reads : List.List<Types.ReserveRead>;
    var busy : Bool;
    var lastRereadAt : ?Int;
  };

  public func emptySpotState() : SpotState {
    { queue = Map.empty(); reads = List.empty(); var busy = false; var lastRereadAt = null };
  };

  // --- PTM-10d: per-token balance breakdown (transient, nothing stored) ------

  // Obligations of the DEX holdings of one token, split. Their sum equals
  // internalTotal, except when the guarantee account of the token is larger
  // than the contract's own internal balance: the gap is then counted in
  // `guarantees` on top, which makes the per-token total larger than the sum
  // of the account totals.
  //
  // Correctif : `feeAdjustment` is the TTTI-T transfer fee actually paid from a
  // counted account (0 for every other token). It replaces the fee-collector
  // balance that used to be read here.
  public type HoldingsParts = {
    poolReserves : Nat;
    guarantees : Nat;
    creatorHoldings : Nat;
    dexBalances : Nat;
    permanentLiquidity : Nat;
    feeAdjustment : Nat;
  };

  type HoldingsSlot = { parts : HoldingsParts; inFlight : Nat; ledger : Nat };
  type AmountSlot = { amount : Nat; ledger : Nat };
  // What one token gathered during the run: DEX holdings, request deposits and,
  // for the paid tokens, auction deposits. Each slot is the obligations
  // snapshot taken in the same step as the ledger read of that account.
  type TokenSlots = {
    var holdings : ?HoldingsSlot;
    var requests : ?AmountSlot;
    var auction : ?AmountSlot;
  };

  // Lost on upgrade: the breakdown is rebuilt by the next check. `runId` = the
  // run the slots belong to (they are dropped when a new run starts).
  public type BreakdownCache = {
    var runId : Nat;
    slots : Map.Map<Text, TokenSlots>;
    var openHoldings : ?{ parts : HoldingsParts; inFlight : Nat };
    var openAmount : ?Nat;
    var published : [Types.TokenBalanceBreakdown];
    var checkedAt : Int;
    var complete : Bool;
  };

  public func emptyBreakdownCache() : BreakdownCache {
    { var runId = 0; slots = Map.empty(); var openHoldings = null; var openAmount = null; var published = []; var checkedAt = 0; var complete = false };
  };

  type Account = { owner : Principal; subaccount : ?Blob };

  // A lock older than this is treated as released (a trap after an await cannot
  // leave the check locked for good).
  let LOCK_EXPIRY_NS : Int = 1_200_000_000_000; // 20 minutes
  // Continuation timer: resumes an active run batch by batch until it ends.
  public let RESUME_INTERVAL_SECONDS : Nat = 60;
  // Safety bound of a run completed in one call (resume).
  let MAX_BATCHES_PER_CALL : Nat = 400;

  public type Target = { kind : Types.AccountKind; token : DexTypes.DexToken };

  public func accountLabel(kind : Types.AccountKind) : Text {
    switch (kind) {
      case (#dexHoldings) "DEX holdings";
      case (#requestDeposits) "Pair-request deposits";
      case (#mintFee) "Mint fee account";
      case (#protocolFees) "Protocol fees account";
      case (#auctionDeposits) "Auction deposits";
    };
  };

  // Every account compared by a check, in display order.
  public func targets() : [Target] {
    let out = List.empty<Target>();
    for (token in DexLib.DEX_TOKENS.values()) {
      out.add({ kind = #dexHoldings; token });
    };
    // PTM-10c: one request deposit account per token (TTTI-T for earlier requests).
    out.add({ kind = #requestDeposits; token = #tttiT });
    for (token in PAY_TOKENS.values()) {
      out.add({ kind = #requestDeposits; token });
    };
    for (token in PAY_TOKENS.values()) {
      out.add({ kind = #mintFee; token });
    };
    out.add({ kind = #protocolFees; token = #icp });
    // PTM-6a: one auction custody account per paid token.
    for (token in PAY_TOKENS.values()) {
      out.add({ kind = #auctionDeposits; token });
    };
    out.toArray();
  };

  // --- Internal totals -------------------------------------------------------

  func isToken(t : DexTypes.PoolToken, token : DexTypes.DexToken) : Bool {
    DexLib.poolDexToken(t) == ?token;
  };

  // Amount held in the request deposit account of `token`: pending requests,
  // refused requests not yet moved to the set-aside (whatever the token, TTTI-T
  // included: held until the move into the permanent liquidity set-aside is
  // recorded) and approved requests whose DQ refund has not completed.
  // Requests without a payment record were deposited in TTTI-T.
  func heldRequestDeposits(ctx : ReserveContext, token : DexTypes.DexToken) : Nat {
    var total = 0;
    for (request in ctx.dex.dex.requests.values()) {
      if (RetryLib.depositTokenOf(ctx.dex.payments, request.id) == token) {
        if (requestDepositHeld(request, ctx.dex.payments.get(request.id), ctx.fees.refusedFeeds.get(request.id) != null)) {
          total += request.depositAmount;
        };
      };
    };
    total;
  };

  // Pure: whether the deposit of `request` is still held in its request
  // deposit account. `payment` is its PairPayDeposit record, `fed` whether a
  // legacy refusedFeeds record covers it (only read without a payment record).
  public func requestDepositHeld(request : DexTypes.PairRequest, payment : ?RetryTypes.PairPayDeposit, fed : Bool) : Bool {
    switch (request.status) {
      case (#pending) true;
      case (#refused(_)) {
        let moved = switch (payment) {
          case (?p) p.setAsideAt != null;
          case null fed;
        };
        request.refundBlock == null and not moved;
      };
      case (#approved(_)) {
        switch (request.refundStatus) {
          case (#inProgress or #needsReview) true;
          case (_) false;
        };
      };
    };
  };

  // Correctif : the TTTI-T transfer fee actually paid from a counted account
  // (0 for every other token). It is added to the owed side so the ledger total
  // — which no longer reads the fee-collector account — stays symmetric. The
  // fee-collector balance is never read.
  //
  // The fee is integrated through the creator holdings: every TTTI-T transfer
  // fee is swept from the fee-collector into the TTTI-T DEX custody (a counted
  // account) and credited to the creator with source #transferFee, which
  // CreatorFeesLib.owed already counts. The fee is therefore already part of
  // `owed` and of the counted ledger total; no separate adjustment is needed.
  public func feeAdjustmentOf(_ctx : ReserveContext, _token : DexTypes.DexToken) : Nat {
    0;
  };

  // Obligations of the DEX holdings of `token`: user balances (available +
  // reserved), pool reserves and protocol fee amounts, router set-aside
  // amounts. Request deposits, MINT_FEE and PROTOCOL_FEES are separate accounts.
  // Correctif : the TTTI-T transfer fee paid from a counted account is added
  // through feeAdjustmentOf; the fee-collector balance is never read.
  public func internalTotal(ctx : ReserveContext, token : DexTypes.DexToken) : Nat {
    var total = 0;
    let key = DexLib.tokenKey(token);
    for (inner in ctx.dex.balances.values()) {
      switch (inner.get(key)) {
        case (?b) { total += b.available + b.reserved };
        case null {};
      };
    };
    for (pool in ctx.dex.dex.pools.values()) {
      // PTM-9d: the pool's fee pot (pending and not yet credited) is owed too.
      let (pot0, pot1) = DexLib.potOwed(ctx.dex.dex, pool.id);
      if (isToken(pool.token0, token)) {
        total += pool.reserve0 + pool.protocolFee0 + pot0;
      };
      if (isToken(pool.token1, token)) {
        total += pool.reserve1 + pool.protocolFee1 + pot1;
      };
    };
    for ((poolId, sa) in ctx.router.store.setAside.entries()) {
      switch (ctx.dex.dex.pools.get(poolId)) {
        case (?pool) {
          if (isToken(pool.token0, token)) {
            total += sa.amount0;
          };
          if (isToken(pool.token1, token)) {
            total += sa.amount1;
          };
        };
        case null {};
      };
    };
    // PTM-4: creator holdings kept in the DEX custody (credited and not paid
    // out: held plus the payouts in flight, so a payout in flight stays
    // counted until it succeeds) and the permanent-liquidity set-aside.
    total += CreatorFeesLib.owed(ctx.fees.creator, token);
    total += ProtocolFeesLib.permanentAmount(ctx.fees.permanent, token);
    // Correctif : the TTTI-T transfer fee paid from a counted account is
    // integrated through feeAdjustmentOf (0 in steady state: the fee is swept
    // into custody and credited to the creator, already counted above). The
    // fee-collector account is never read.
    total += feeAdjustmentOf(ctx, token);
    total;
  };

  func mintFeeKey(token : DexTypes.DexToken) : Text {
    switch (token) {
      case (#icp) "icp";
      case (#ckbtc) "ckbtc";
      case (#ckusdc) "ckusdc";
      case (#ckusdt) "ckusdt";
      case (#cketh) "cketh";
      case (#tttiT) "";
    };
  };

  // Claimable mint-fee balances plus the set-aside amount of the paid token.
  func mintFeeOwed(ctx : ReserveContext, token : DexTypes.DexToken) : Nat {
    let key = mintFeeKey(token);
    var total = 0;
    for (inner in ctx.fees.mintFees.claimable.values()) {
      switch (inner.get(key)) {
        case (?n) { total += n };
        case null {};
      };
    };
    switch (ctx.fees.mintFees.setAside.get(key)) {
      case (?s) { total += s.amount };
      case null {};
    };
    total;
  };

  // ICP behind the claimable LP bonuses plus the cycles ICP held.
  func protocolFeesOwed(ctx : ReserveContext) : Nat {
    var total = ctx.fees.store.cyclesHeldE8s;
    for (n in ctx.fees.store.bonusClaimable.values()) {
      total += n;
    };
    total;
  };

  // What the account of `target` owes, from its own obligations only.
  func owedOf(ctx : ReserveContext, target : Target) : Nat {
    switch (target.kind) {
      case (#dexHoldings) internalTotal(ctx, target.token);
      case (#requestDeposits) heldRequestDeposits(ctx, target.token);
      case (#mintFee) mintFeeOwed(ctx, target.token);
      case (#protocolFees) protocolFeesOwed(ctx);
      case (#auctionDeposits) AuctionLib.heldDeposits(ctx.auction, ctx.closing, ctx.dex, target.token);
    };
  };

  // --- Ledger accounts and balances ------------------------------------------

  // The ledger accounts that make up one compared account. DEX holdings: the
  // custody account, every legacy user deposit subaccount, the DEX-POOL
  // subaccounts of the token and, for TTTI-T, the injection account.
  // PTM-9e: the deposit accounts already swept to zero are left out (`excluded`
  // counts them). The custody account is read first.
  type Listing = { accounts : [Account]; excluded : Nat };

  // Mark written by the sweep: the account was swept to zero. PTM-9f: it has
  // no expiry; the account stays excluded until new DEX activity or the daily
  // re-read removes the mark.
  func zeroedAccount(ctx : ReserveContext, token : DexTypes.DexToken, suffix : Text) : Bool {
    ctx.batch.zeroed.containsKey(DexLib.tokenKey(token) # "/" # suffix);
  };

  func accountsOf(ctx : ReserveContext, target : Target) : Listing {
    let canister = ctx.dex.canister;
    switch (target.kind) {
      case (#requestDeposits) {
        { accounts = [{ owner = canister; subaccount = DexLib.requestDepositAccountOf(canister, target.token).subaccount }]; excluded = 0 };
      };
      case (#mintFee) {
        { accounts = [{ owner = canister; subaccount = ?ProtocolFeesLib.MINT_FEE_ACCOUNT_SUBACCOUNT }]; excluded = 0 };
      };
      case (#protocolFees) {
        { accounts = [{ owner = canister; subaccount = ?ProtocolFeesLib.PROTOCOL_FEES_SUBACCOUNT }]; excluded = 0 };
      };
      case (#auctionDeposits) {
        { accounts = [{ owner = canister; subaccount = RetryLib.auctionCustodyAccount(canister, target.token).subaccount }]; excluded = 0 };
      };
      case (#dexHoldings) {
        let token = target.token;
        var excluded = 0;
        let accounts = List.empty<Account>();
        accounts.add({ owner = canister; subaccount = DexLib.custodyAccount(canister, token).subaccount });
        let owners = Set.empty<Principal>();
        for (owner in ctx.dex.balances.keys()) {
          owners.add(owner);
        };
        for (t in ctx.dex.transfers.deposits.values()) {
          owners.add(t.owner);
        };
        for (t in ctx.dex.transfers.withdrawals.values()) {
          owners.add(t.owner);
        };
        for (owner in owners.values()) {
          if (zeroedAccount(ctx, token, owner.toText())) {
            excluded += 1;
          } else {
            accounts.add({ owner = canister; subaccount = ?DexLib.userDepositSubaccount(owner) });
          };
        };
        for (pool in ctx.dex.dex.pools.values()) {
          if (isToken(pool.token0, token) or isToken(pool.token1, token)) {
            if (zeroedAccount(ctx, token, "P" # pool.id.toText())) {
              excluded += 1;
            } else {
              accounts.add({ owner = canister; subaccount = ?pool.subaccount });
            };
          };
        };
        if (token == #tttiT) {
          accounts.add({ owner = canister; subaccount = ?ProtocolFeesLib.INJECTION_SUBACCOUNT });
          // Correctif : the fee-collector account is NEVER read here (it can be
          // emptied or its funds moved elsewhere, so the contract cannot see
          // it); the fee is accounted for on the owed side through
          // feeAdjustmentOf.
        };
        { accounts = accounts.toArray(); excluded };
      };
    };
  };

  // Ledger balance of one account. The error text is the exact text of the
  // failed ledger call.
  func readOne(ctx : ReserveContext, token : DexTypes.DexToken, account : Account) : async { #ok : Nat; #err : Text } {
    switch (token) {
      case (#tttiT) #ok(IcrcLib.balanceOf(ctx.dex.ledger, account));
      case (_) {
        let pay = switch (RetryLib.dexPayToken(token)) {
          case (?p) p;
          case null return #err("No ledger for token " # DexLib.tokenKey(token));
        };
        await PayTokenLib.balanceOf(PayTokenLib.ledger(pay), account);
      };
    };
  };

  // Fresh read of the whole ledger total of one compared account (used only to
  // confirm a shortfall).
  func readLedger(ctx : ReserveContext, target : Target) : async { #ok : Nat; #err : Text } {
    var total = 0;
    for (account in accountsOf(ctx, target).accounts.values()) {
      switch (await readOne(ctx, target.token, account)) {
        case (#ok(n)) { total += n };
        case (#err(e)) return #err(e);
      };
    };
    #ok(total);
  };

  // --- Operations in flight --------------------------------------------------

  func unsettled(status : DexTypes.DexTransferStatus) : Bool {
    switch (status) {
      case (#inProgress or #needsReview) true;
      case (_) false;
    };
  };

  // True while an operation that moves funds of `token` is running or
  // unresolved: DD / DW / DQ transfers and locks, router swaps, and fee and
  // injection processing. The token check is deferred then.
  public func tokenInFlight(ctx : ReserveContext, token : DexTypes.DexToken) : Bool {
    if (ctx.fees.locks.size() > 0 or ctx.router.locks.size() > 0) return true;
    let suffix = "/" # DexLib.tokenKey(token);
    for (k in ctx.dex.locks.values()) {
      if (k.startsWith(#text "DQ/")) {
        if (token == #tttiT) return true;
      } else if (k.endsWith(#text suffix)) {
        return true;
      };
    };
    // PTM-9e: deposits, withdrawals and swaps come from the in-flight index
    // (sweep transfers do not change the total of the account), never from
    // the whole history.
    InflightLib.syncTransfers(ctx.inflight, ctx.dex.transfers);
    var open = false;
    InflightLib.forEachOfToken(
      ctx.inflight,
      token,
      func(e : InflightTypes.Entry) {
        if (e.kind != #sweep) open := true;
      },
    );
    if (open) return true;
    // WP automatic wallet payouts sent or being sent (reserved, unsettled).
    for (t in ctx.dex.wallet.payouts.values()) {
      if (t.token == token and t.reserved and unsettled(t.status)) return true;
    };
    // DQ refunds in flight, per token the deposit was paid in.
    for (request in ctx.dex.dex.requests.values()) {
      if (RetryLib.depositTokenOf(ctx.dex.payments, request.id) == token) {
        switch (request.refundStatus) {
          case (#inProgress or #needsReview) return true;
          case (_) {};
        };
      };
    };
    // PTM-10c / PTM-11b: a move of a refused deposit into the set-aside whose
    // outcome is pending or unknown (a known failure moved nothing: the amount
    // is still counted as held in the request deposit account).
    for (payment in ctx.dex.payments.values()) {
      if (payment.token == token and payment.setAsideAt == null) {
        switch (payment.setAside) {
          case (?attempt) {
            switch (attempt.outcome) {
              case (#failed(_)) {};
              case (_) return true;
            };
          };
          case null {};
        };
      };
    };
    if (token == #icp) {
      for (send in ctx.fees.store.dcSends.values()) {
        if (unsettled(send.status)) return true;
      };
      if (ctx.fees.store.dcLegs.size() > 0) return true;
    };
    false;
  };

  // PTM-10d: funds of `token` moved by operations started and not settled:
  // unfinished DD deposits (auction deposits excluded: they are counted in the
  // auction account) and routed swaps whose input has not left the custody yet
  // (#recorded, #movingIn). A token with such an operation is deferred by the
  // check, so a compared breakdown carries 0 here.
  public func inFlightAmount(ctx : ReserveContext, token : DexTypes.DexToken) : Nat {
    InflightLib.syncTransfers(ctx.inflight, ctx.dex.transfers);
    var total = 0;
    InflightLib.forEachOfToken(
      ctx.inflight,
      token,
      func(e : InflightTypes.Entry) {
        switch (e.kind) {
          case (#deposit) {
            switch (ctx.dex.transfers.deposits.get(e.n)) {
              case (?t) { if (t.token == token and not RetryLib.isAuctionDeposit(t)) total += t.amount };
              case null {};
            };
          };
          case (#swap) {
            switch (ctx.router.store.swaps.get(e.n)) {
              case (?s) { if (s.tokenIn == token and (s.stage == #recorded or s.stage == #movingIn)) total += s.amountIn };
              case null {};
            };
          };
          case (_) {};
        };
      },
    );
    total;
  };

  // --- Results ---------------------------------------------------------------

  func statusOf(owed : Nat, ledger : Nat) : Types.ReserveStatus {
    if (ledger == owed) #ok else if (ledger > owed) #surplus else #shortfall;
  };

  func accountResultOf(target : Target, owed : Nat, ledger : Nat, now : Int) : Types.AccountResult {
    {
      kind = target.kind;
      accountLabel = accountLabel(target.kind);
      token = target.token;
      ledgerBalance = ledger;
      owed;
      // Correctif : the TTTI-T transfer fee is integrated into `owed` through
      // the creator holdings (feeAdjustmentOf is 0); the fee-collector account
      // is never read.
      feeAdjustment = 0;
      difference = ledger.toInt() - owed.toInt();
      status = statusOf(owed, ledger);
      checkedAt = now;
    };
  };

  func tokenResultOf(r : Types.AccountResult) : Types.TokenReserveResult {
    {
      token = r.token;
      internalTotal = r.owed;
      ledgerTotal = r.ledgerBalance;
      difference = r.difference;
      status = r.status;
    };
  };

  func upsert(results : [Types.TokenReserveResult], r : Types.TokenReserveResult) : [Types.TokenReserveResult] {
    let out = List.empty<Types.TokenReserveResult>();
    for (token in DexLib.DEX_TOKENS.values()) {
      if (token == r.token) {
        out.add(r);
      } else {
        for (x in results.values()) {
          if (x.token == token) out.add(x);
        };
      };
    };
    out.toArray();
  };

  // Replaces the result of the same account and token, in display order.
  func upsertAccount(results : [Types.AccountResult], r : Types.AccountResult) : [Types.AccountResult] {
    let out = List.empty<Types.AccountResult>();
    for (target in targets().values()) {
      if (target.kind == r.kind and target.token == r.token) {
        out.add(r);
      } else {
        for (x in results.values()) {
          if (x.kind == target.kind and x.token == target.token) out.add(x);
        };
      };
    };
    out.toArray();
  };

  func worstOf(statuses : [Types.ReserveStatus]) : ?Types.ReserveStatus {
    if (statuses.size() == 0) return null;
    if (statuses.any(func s = s == #shortfall)) return ?#shortfall;
    if (statuses.any(func s = s == #surplus)) return ?#surplus;
    ?#ok;
  };

  // Accounts with a shortfall in the last check. Before the first per-account
  // check the per-token results are used.
  public func shortfallCount(store : Types.DexReserveStore) : Nat {
    if (store.accounts.size() > 0) {
      return store.accounts.filter(func r = r.status == #shortfall).size();
    };
    switch (store.lastCheck) {
      case (?c) c.results.filter(func r = r.status == #shortfall).size();
      case null 0;
    };
  };

  // Worst status over all accounts of the last check (#shortfall, then
  // #surplus, else #ok).
  public func worstStatus(store : Types.DexReserveStore) : ?Types.ReserveStatus {
    if (store.accounts.size() > 0) {
      return worstOf(store.accounts.map(func r = r.status));
    };
    switch (store.lastCheck) {
      case (?c) worstOf(c.results.map(func r = r.status));
      case null null;
    };
  };

  func trim<T>(list : List.List<T>) {
    let size = list.size();
    if (size > MAX_HISTORY) {
      let all = list.toArray();
      list.clear();
      var i = 0;
      for (m in all.values()) {
        if (i + MAX_HISTORY >= size) list.add(m);
        i += 1;
      };
    };
  };

  func recordMismatch(store : Types.DexReserveStore, r : Types.AccountResult, now : Int) {
    var duplicate = false;
    for (m in store.accountHistory.values()) {
      // The latest record of the account and token with the same amounts is the same mismatch.
      if (m.kind == r.kind and m.token == r.token) {
        duplicate := m.owed == r.owed and m.ledgerBalance == r.ledgerBalance;
      };
    };
    if (duplicate) return;
    let id = switch (store.accountHistory.last()) {
      case (?m) m.id + 1;
      case null 0;
    };
    store.accountHistory.add({ id; at = now; kind = r.kind; accountLabel = r.accountLabel; token = r.token; owed = r.owed; ledgerBalance = r.ledgerBalance });
    trim(store.accountHistory);
    // The per-token history keeps the DEX holdings mismatches.
    if (r.kind == #dexHoldings) {
      let legacyId = switch (store.history.last()) {
        case (?m) m.id + 1;
        case null 0;
      };
      store.history.add({ id = legacyId; at = now; token = r.token; internalTotal = r.owed; ledgerTotal = r.ledgerBalance });
      trim(store.history);
    };
  };

  // --- Check -----------------------------------------------------------------

  // --- Check (PTM-9e: batched, persisted cursor) -----------------------------
  //
  // The synchronous core below moves the cursor and records the results; the
  // async driver further down feeds it with the ledger reads. Splitting the two
  // keeps the logic testable in the interpreter without a ledger.

  func resetCursor(run : BatchTypes.ReserveRun) {
    run.accountIndex := 0;
    run.partialLedger := 0;
    run.owedSnapshot := null;
  };

  func advanceTarget(run : BatchTypes.ReserveRun) {
    run.targetIndex += 1;
    resetCursor(run);
  };

  // Starts a new run (the previous summary is replaced).
  public func beginRun(batch : BatchTypes.BatchStore, now : Int) {
    let run = batch.reserve;
    run.active := true;
    run.runId += 1;
    run.startedAt := ?now;
    run.targetIndex := 0;
    resetCursor(run);
    run.accountsToCompare := 0;
    run.accountsCompared := 0;
    run.excludedZero := 0;
    run.unreadable := 0;
    run.batches := 0;
    run.totalBatches := 0;
  };

  // PTM-9f: a batch of the run starts. `batches` counts the batches started
  // (the batch being read, or the last one read between two ticks), so the
  // status reads "in progress (batch batches of totalBatches)". The alert is
  // never decided here: only finishRun decides it, at the end of the run.
  public func startBatch(batch : BatchTypes.BatchStore, now : Int) {
    let run = batch.reserve;
    if (not run.active) return;
    run.batches += 1;
    run.lastBatchAt := ?now;
    if (run.totalBatches < run.batches) {
      run.totalBatches := run.batches;
    };
  };

  // First step of a compared account: counts it, applies the zero exclusion and
  // the in-flight deferral, and takes the snapshot of its obligations. This is
  // the moment of the first ledger read: the snapshot is never taken earlier in
  // the run. `accountCount` = ledger accounts left to read after the exclusion.
  public func openTarget(batch : BatchTypes.BatchStore, accountCount : Nat, excluded : Nat, inFlight : Bool, owedNow : Nat) : { #skipped; #reading } {
    let run = batch.reserve;
    run.excludedZero += excluded;
    if (accountCount == 0) {
      advanceTarget(run);
      return #skipped;
    };
    run.accountsToCompare += 1;
    if (inFlight) {
      run.unreadable += 1;
      advanceTarget(run);
      return #skipped;
    };
    run.owedSnapshot := ?owedNow;
    run.partialLedger := 0;
    run.accountIndex := 0;
    // PTM-9f: estimate of the batches of the whole run: those already started
    // before this one, plus ceil((ledger accounts of this target + one read per
    // later target) / batchSize). Only ever raised; finishRun fixes the exact
    // number.
    let size = Nat.max(1, batch.batchSize);
    let later = Nat.sub(targets().size(), Nat.min(targets().size(), run.targetIndex + 1));
    let before = if (run.batches > 0) run.batches - 1 else 0;
    let estimate = before + (accountCount + later + size - 1) / size;
    if (run.totalBatches < estimate) {
      run.totalBatches := estimate;
    };
    #reading;
  };

  // One ledger balance of the current compared account has been read.
  public func recordBalance(batch : BatchTypes.BatchStore, balance : Nat) {
    let run = batch.reserve;
    run.partialLedger += balance;
    run.accountIndex += 1;
  };

  // The current compared account could not be compared (failed read, in flight).
  public func skipTarget(batch : BatchTypes.BatchStore) {
    let run = batch.reserve;
    run.unreadable += 1;
    advanceTarget(run);
  };

  // The error of the run in progress, if any (first one wins).
  func runError(store : Types.DexReserveStore, run : BatchTypes.ReserveRun) : ?Types.LastError {
    switch (store.lastCheck, run.startedAt) {
      case (?c, ?started) {
        switch (c.error) {
          case (?e) { if (e.at >= started) ?e else null };
          case null null;
        };
      };
      case _ null;
    };
  };

  func noteError(store : Types.DexReserveStore, run : BatchTypes.ReserveRun, message : Text, now : Int) {
    if (runError(store, run) != null) return;
    let prev = store.lastCheck;
    store.lastCheck := ?{
      checkedAt = now;
      results = switch (prev) { case (?c) c.results; case null [] };
      lastSuccessAt = switch (prev) { case (?c) c.lastSuccessAt; case null null };
      error = ?{ message; at = now };
    };
  };

  // Compares the current compared account with the snapshot taken when its
  // balance was read. A ledger total below the snapshot is a shortfall only
  // after a second read: #needsConfirm asks the driver for it (a fresh
  // snapshot `owed` and a fresh total `ledger`, passed back as `confirm`).
  // Records the result and the mismatch, and moves to the next compared
  // account. Correctif : a shortfall is recorded but never pauses the DEX.
  public func compareTarget(
    batch : BatchTypes.BatchStore,
    store : Types.DexReserveStore,
    target : Target,
    now : Int,
    confirm : ?{ owed : Nat; ledger : Nat },
  ) : { #needsConfirm; #compared : Types.AccountResult } {
    let run = batch.reserve;
    let snapshot = switch (run.owedSnapshot) { case (?o) o; case null 0 };
    var owed = snapshot;
    var ledger = run.partialLedger;
    switch (confirm) {
      case (?c) {
        owed := c.owed;
        ledger := c.ledger;
      };
      case null { if (ledger < owed) return #needsConfirm };
    };
    let r = accountResultOf(target, owed, ledger, now);
    store.accounts := upsertAccount(store.accounts, r);
    if (target.kind == #dexHoldings) {
      let prev = store.lastCheck;
      store.lastCheck := ?{
        checkedAt = switch (prev) { case (?c) c.checkedAt; case null now };
        results = upsert(switch (prev) { case (?c) c.results; case null [] }, tokenResultOf(r));
        lastSuccessAt = switch (prev) { case (?c) c.lastSuccessAt; case null null };
        error = switch (prev) { case (?c) c.error; case null null };
      };
    };
    run.accountsCompared += 1;
    if (r.status == #shortfall) {
      // A reserve gap is measured, recorded and displayed, but no longer pauses
      // the DEX: the mint credits the reserve.
      recordMismatch(store, r, now);
    };
    advanceTarget(run);
    #compared(r);
  };

  // Ends the run. Zero accounts compared while there were accounts to compare
  // raises the visible alert (never a silent success); a run that compares at
  // least one account clears it. A run with nothing to compare raises nothing.
  public func finishRun(batch : BatchTypes.BatchStore, store : Types.DexReserveStore, now : Int) {
    let run = batch.reserve;
    if (not run.active) return;
    run.active := false;
    run.lastBatchAt := ?now;
    // PTM-9f: the run is complete: the total is the number of batches taken.
    if (run.batches > 0) {
      run.totalBatches := run.batches;
    };
    let failed = runError(store, run);
    if (run.accountsToCompare > 0 and run.accountsCompared == 0) {
      let id = batch.nextAlertId;
      batch.nextAlertId += 1;
      let alert : BatchTypes.ReserveAlert = {
        id;
        at = now;
        runId = run.runId;
        accountsToCompare = run.accountsToCompare;
        accountsCompared = 0;
        message = "Reserve check #" # run.runId.toText() # " compared 0 of " # run.accountsToCompare.toText() # " accounts (" # run.unreadable.toText() # " left uncompared: read failed or operations in flight). The reserve was not verified.";
      };
      batch.alert := ?alert;
      batch.alertHistory.add(alert);
      trim(batch.alertHistory);
    } else if (run.accountsCompared > 0) {
      batch.alert := null;
    };
    if (run.accountsCompared > 0 or failed != null) {
      let prev = store.lastCheck;
      store.lastCheck := ?{
        checkedAt = now;
        results = switch (prev) { case (?c) c.results; case null [] };
        lastSuccessAt = if (failed == null) ?now else (switch (prev) { case (?c) c.lastSuccessAt; case null null });
        error = failed;
      };
    };
  };

  // --- PTM-10d: per-token balance breakdown ----------------------------------

  // The DEX holdings obligations of `token`, split (see HoldingsParts).
  public func holdingsParts(ctx : ReserveContext, token : DexTypes.DexToken) : HoldingsParts {
    let key = DexLib.tokenKey(token);
    var others = 0;
    var own = 0;
    for ((owner, inner) in ctx.dex.balances.entries()) {
      switch (inner.get(key)) {
        case (?b) {
          if (owner == ctx.dex.canister) { own += b.available + b.reserved } else { others += b.available + b.reserved };
        };
        case null {};
      };
    };
    var pools = 0;
    for (pool in ctx.dex.dex.pools.values()) {
      let (pot0, pot1) = DexLib.potOwed(ctx.dex.dex, pool.id);
      if (isToken(pool.token0, token)) {
        pools += pool.reserve0 + pool.protocolFee0 + pot0;
      };
      if (isToken(pool.token1, token)) {
        pools += pool.reserve1 + pool.protocolFee1 + pot1;
      };
    };
    for ((poolId, sa) in ctx.router.store.setAside.entries()) {
      switch (ctx.dex.dex.pools.get(poolId)) {
        case (?pool) {
          if (isToken(pool.token0, token)) { pools += sa.amount0 };
          if (isToken(pool.token1, token)) { pools += sa.amount1 };
        };
        case null {};
      };
    };
    // The guarantee is also kept as a DEX balance of the contract: it is
    // counted once, in `guarantees`; the rest of the contract balance is a
    // plain DEX balance.
    let guarantees = GuaranteeLib.accountBalance(ctx.guaranteeAccount, token);
    // Correctif : the TTTI-T transfer fee paid from a counted account is
    // integrated through feeAdjustmentOf (0 in steady state: the fee is swept
    // into custody and credited to the creator, already counted in
    // creatorHoldings). The fee-collector account is never read.
    let feeAdjustment = feeAdjustmentOf(ctx, token);
    {
      poolReserves = pools;
      guarantees;
      creatorHoldings = CreatorFeesLib.owed(ctx.fees.creator, token);
      dexBalances = others + (if (own > guarantees) own - guarantees else 0);
      permanentLiquidity = ProtocolFeesLib.permanentAmount(ctx.fees.permanent, token);
      feeAdjustment;
    };
  };

  func auctionOwed(ctx : ReserveContext, token : DexTypes.DexToken) : Nat {
    if (token == #tttiT) 0 else AuctionLib.heldDeposits(ctx.auction, ctx.closing, ctx.dex, token);
  };

  func rowOf(token : DexTypes.DexToken, parts : HoldingsParts, inFlight : Nat, requests : Nat, auction : Nat, ledger : Nat) : Types.TokenBalanceBreakdown {
    let total = parts.poolReserves + parts.guarantees + parts.creatorHoldings + parts.dexBalances + parts.permanentLiquidity + requests + auction + inFlight + parts.feeAdjustment;
    {
      token;
      poolReserves = parts.poolReserves;
      guarantees = parts.guarantees;
      creatorHoldings = parts.creatorHoldings;
      dexBalances = parts.dexBalances;
      permanentLiquidity = parts.permanentLiquidity;
      requestDeposits = requests;
      auctionDeposits = auction;
      inFlight;
      feeAdjustment = parts.feeAdjustment;
      total;
      ledgerBalance = ledger;
      difference = ledger.toInt() - total.toInt();
      status = statusOf(total, ledger);
    };
  };

  // The breakdown of `token` from the current obligations against a given
  // ledger balance (the sum of the token's compared accounts: DEX holdings,
  // request deposits and, for paid tokens, auction deposits). Pure read.
  public func breakdownOf(ctx : ReserveContext, token : DexTypes.DexToken, ledgerBalance : Nat) : Types.TokenBalanceBreakdown {
    rowOf(token, holdingsParts(ctx, token), inFlightAmount(ctx, token), heldRequestDeposits(ctx, token), auctionOwed(ctx, token), ledgerBalance);
  };

  func syncRun(ctx : ReserveContext) {
    let c = ctx.breakdown;
    let id = ctx.batch.reserve.runId;
    if (c.runId != id) {
      c.runId := id;
      c.slots.clear();
      c.openHoldings := null;
      c.openAmount := null;
    };
  };

  // Called in the same synchronous step as the obligations snapshot of a
  // compared account, so the breakdown comes from the same snapshot.
  func captureOpen(ctx : ReserveContext, target : Target, owed : Nat) {
    syncRun(ctx);
    switch (target.kind) {
      case (#dexHoldings) {
        ctx.breakdown.openHoldings := ?{ parts = holdingsParts(ctx, target.token); inFlight = inFlightAmount(ctx, target.token) };
      };
      case (#requestDeposits or #auctionDeposits) { ctx.breakdown.openAmount := ?owed };
      case (_) {};
    };
  };

  // Called when an account has been compared: stores its captured snapshot and
  // its ledger total in the slots of the token.
  func recordSlot(ctx : ReserveContext, target : Target, r : Types.AccountResult) {
    syncRun(ctx);
    let c = ctx.breakdown;
    let key = DexLib.tokenKey(target.token);
    let slots : TokenSlots = switch (c.slots.get(key)) {
      case (?s) s;
      case null {
        let s : TokenSlots = { var holdings = null; var requests = null; var auction = null };
        c.slots.add(key, s);
        s;
      };
    };
    switch (target.kind) {
      case (#dexHoldings) {
        switch (c.openHoldings) {
          case (?o) { slots.holdings := ?{ parts = o.parts; inFlight = o.inFlight; ledger = r.ledgerBalance } };
          case null {};
        };
        c.openHoldings := null;
      };
      case (#requestDeposits) {
        switch (c.openAmount) {
          case (?a) { slots.requests := ?{ amount = a; ledger = r.ledgerBalance } };
          case null {};
        };
        c.openAmount := null;
      };
      case (#auctionDeposits) {
        switch (c.openAmount) {
          case (?a) { slots.auction := ?{ amount = a; ledger = r.ledgerBalance } };
          case null {};
        };
        c.openAmount := null;
      };
      case (_) {};
    };
  };

  // The breakdown of `token` from this run's slots; null when one of its
  // accounts was not compared in this run.
  func slotRow(ctx : ReserveContext, token : DexTypes.DexToken) : ?Types.TokenBalanceBreakdown {
    let slots = switch (ctx.breakdown.slots.get(DexLib.tokenKey(token))) {
      case (?s) s;
      case null return null;
    };
    switch (slots.holdings, slots.requests) {
      case (?h, ?r) {
        if (token == #tttiT) {
          ?rowOf(token, h.parts, h.inFlight, r.amount, 0, h.ledger + r.ledger);
        } else {
          switch (slots.auction) {
            case (?a) ?rowOf(token, h.parts, h.inFlight, r.amount, a.amount, h.ledger + r.ledger + a.ledger);
            case null null;
          };
        };
      };
      case (_) null;
    };
  };

  // A per-token shortfall is confirmed like an account shortfall: a fresh
  // obligations snapshot and a second ledger read of the token's accounts.
  // Null when the token is now in flight or a read failed (nothing decided).
  func confirmRow(ctx : ReserveContext, token : DexTypes.DexToken, id : Nat) : async ?Types.TokenBalanceBreakdown {
    if (tokenInFlight(ctx, token)) return null;
    let parts = holdingsParts(ctx, token);
    let inFlight = inFlightAmount(ctx, token);
    let requests = heldRequestDeposits(ctx, token);
    let auction = auctionOwed(ctx, token);
    let kinds : [Types.AccountKind] = if (token == #tttiT) [#dexHoldings, #requestDeposits] else [#dexHoldings, #requestDeposits, #auctionDeposits];
    var ledger = 0;
    for (kind in kinds.values()) {
      let read = await readLedger(ctx, { kind; token });
      if (ctx.batch.reserve.runId != id) return null;
      switch (read) {
        case (#ok(n)) { ledger += n };
        case (#err(e)) {
          noteError(ctx.store, ctx.batch.reserve, "Per-token balance " # DexLib.tokenKey(token) # ": " # e, Time.now());
          return null;
        };
      };
    };
    ?rowOf(token, parts, inFlight, requests, auction, ledger);
  };

  // A confirmed per-token shortfall is recorded (information only; it never
  // pauses the DEX). Skipped when an account of the token already recorded it.
  func raiseShortfall(ctx : ReserveContext, r : Types.TokenBalanceBreakdown, now : Int) {
    for (a in ctx.store.accounts.values()) {
      if (a.token == r.token and a.status == #shortfall and (a.kind == #dexHoldings or a.kind == #requestDeposits or a.kind == #auctionDeposits)) return;
    };
    let result : Types.AccountResult = {
      kind = #dexHoldings;
      accountLabel = "DEX per-token total";
      token = r.token;
      ledgerBalance = r.ledgerBalance;
      owed = r.total;
      feeAdjustment = r.feeAdjustment;
      difference = r.difference;
      status = #shortfall;
      checkedAt = now;
    };
    recordMismatch(ctx.store, result, now);
  };

  // End of a complete run: builds the per-token breakdowns from the slots,
  // confirms and raises any shortfall, and publishes them. A token that was not
  // fully compared keeps its previous row and marks the snapshot incomplete.
  func settleBreakdown(ctx : ReserveContext) : async () {
    let run = ctx.batch.reserve;
    let id = run.runId;
    syncRun(ctx);
    let cache = ctx.breakdown;
    let rows = List.empty<Types.TokenBalanceBreakdown>();
    var complete = true;
    for (token in DexLib.DEX_TOKENS.values()) {
      var row : ?Types.TokenBalanceBreakdown = slotRow(ctx, token);
      switch (row) {
        case (?first) {
          if (first.status == #shortfall) {
            row := await confirmRow(ctx, token, id);
            if (run.runId != id) return;
          };
        };
        case null {};
      };
      switch (row) {
        case (?r) {
          rows.add(r);
          if (r.status == #shortfall) raiseShortfall(ctx, r, Time.now());
        };
        case null {
          complete := false;
          for (p in cache.published.values()) {
            if (p.token == token) rows.add(p);
          };
        };
      };
    };
    cache.published := rows.toArray();
    cache.checkedAt := Time.now();
    cache.complete := complete;
  };

  // Public view: the breakdown of the last complete run, with the time of the
  // check and whether every token was compared (false while a run is in
  // progress). After an upgrade, before the first run, the rows are rebuilt from
  // the current obligations and the ledger totals of the stored account
  // results, and flagged incomplete.
  public func breakdownSnapshot(ctx : ReserveContext) : Types.DexBalanceBreakdownSnapshot {
    let c = ctx.breakdown;
    if (c.published.size() > 0) {
      return { tokens = c.published; checkedAt = c.checkedAt; complete = c.complete and not ctx.batch.reserve.active };
    };
    if (ctx.store.accounts.size() == 0) return { tokens = []; checkedAt = 0; complete = false };
    let rows = List.empty<Types.TokenBalanceBreakdown>();
    var checkedAt : Int = 0;
    for (token in DexLib.DEX_TOKENS.values()) {
      var ledger = 0;
      var seen = false;
      for (a in ctx.store.accounts.values()) {
        if (a.token == token and (a.kind == #dexHoldings or a.kind == #requestDeposits or a.kind == #auctionDeposits)) {
          ledger += a.ledgerBalance;
          if (a.kind == #dexHoldings) seen := true;
          if (a.checkedAt > checkedAt) checkedAt := a.checkedAt;
        };
      };
      if (seen) rows.add(breakdownOf(ctx, token, ledger));
    };
    { tokens = rows.toArray(); checkedAt; complete = false };
  };

  // --- Async driver ----------------------------------------------------------

  // Reads up to `budget` ledger balances of the current compared account and
  // moves the cursor; compares the account once all of them are read. Returns
  // the number of ledger reads made.
  func stepTarget(ctx : ReserveContext, target : Target, budget : Nat) : async Nat {
    let run = ctx.batch.reserve;
    let id = run.runId;
    let token = target.token;
    let errPrefix = accountLabel(target.kind) # " " # DexLib.tokenKey(token) # ": ";
    if (run.owedSnapshot == null) {
      let listing = accountsOf(ctx, target);
      // The snapshot is taken here, in the same step as the first read.
      let owedNow = owedOf(ctx, target);
      switch (openTarget(ctx.batch, listing.accounts.size(), listing.excluded, tokenInFlight(ctx, token), owedNow)) {
        case (#skipped) return 0;
        case (#reading) { captureOpen(ctx, target, owedNow) };
      };
    };
    let accounts = accountsOf(ctx, target).accounts;
    var used = 0;
    while (used < budget and run.accountIndex < accounts.size()) {
      switch (await readOne(ctx, token, accounts[run.accountIndex])) {
        case (#ok(n)) {
          if (run.runId != id) return used;
          recordBalance(ctx.batch, n);
          used += 1;
        };
        case (#err(e)) {
          if (run.runId != id) return used;
          noteError(ctx.store, run, errPrefix # e, Time.now());
          skipTarget(ctx.batch);
          return used + 1;
        };
      };
    };
    // Rest of the accounts at the next tick.
    if (run.accountIndex < accounts.size()) return used;
    switch (compareTarget(ctx.batch, ctx.store, target, Time.now(), null)) {
      case (#compared(r)) {
        recordSlot(ctx, target, r);
        return used;
      };
      case (#needsConfirm) {};
    };
    // Possible shortfall: a second, fresh snapshot and a second full read.
    if (tokenInFlight(ctx, token)) {
      skipTarget(ctx.batch);
      return used;
    };
    let fresh = owedOf(ctx, target);
    captureOpen(ctx, target, fresh);
    let second = await readLedger(ctx, target);
    if (run.runId != id) return used;
    switch (second) {
      case (#err(e)) {
        noteError(ctx.store, run, errPrefix # e, Time.now());
        skipTarget(ctx.batch);
      };
      case (#ok(ledger)) {
        switch (compareTarget(ctx.batch, ctx.store, target, Time.now(), ?{ owed = fresh; ledger })) {
          case (#compared(r)) recordSlot(ctx, target, r);
          case (#needsConfirm) {};
        };
      };
    };
    used + 1;
  };

  // One batch: up to batchSize ledger reads, then the cursor is stored and the
  // next tick resumes. Finishes the run when the last compared account is done.
  // PTM-10d: the per-token breakdown is settled before the run ends.
  func completeRun(ctx : ReserveContext) : async () {
    let run = ctx.batch.reserve;
    let id = run.runId;
    await settleBreakdown(ctx);
    if (run.active and run.runId == id) finishRun(ctx.batch, ctx.store, Time.now());
  };

  func reserveBatch(ctx : ReserveContext) : async () {
    let run = ctx.batch.reserve;
    startBatch(ctx.batch, Time.now());
    let all = targets();
    var budget = if (ctx.batch.batchSize == 0) 1 else ctx.batch.batchSize;
    var rounds = 0;
    while (run.active and budget > 0 and rounds < 128) {
      rounds += 1;
      if (run.targetIndex >= all.size()) {
        await completeRun(ctx);
      } else {
        let used = await stepTarget(ctx, all[run.targetIndex], budget);
        budget := Nat.sub(budget, Nat.min(used, budget));
      };
    };
    if (run.active and run.targetIndex >= all.size()) {
      await completeRun(ctx);
    };
  };

  // One check at a time. A lock left by a trap expires after LOCK_EXPIRY_NS.
  func takeLock(ctx : ReserveContext) : Bool {
    let now = Time.now();
    if (ctx.lock.busy) {
      let stale = switch (ctx.batch.reserve.lastBatchAt) {
        case (?t) now - t > LOCK_EXPIRY_NS;
        case null false;
      };
      if (not stale) return false;
    };
    ctx.lock.busy := true;
    ctx.batch.reserve.lastBatchAt := ?now;
    true;
  };

  // Continues the run in progress, or starts a new one. A started run is never
  // restarted: the 60 s pass takes it to the end, batch by batch.
  func ensureRun(ctx : ReserveContext) {
    if (not ctx.batch.reserve.active) beginRun(ctx.batch, Time.now());
  };

  // --- Weekly schedule -------------------------------------------------------

  // True when no run is active and the last one started 7 days ago or more
  // (or never started).
  public func auditDue(batch : BatchTypes.BatchStore, now : Int) : Bool {
    if (batch.reserve.active) return false;
    switch (batch.reserve.startedAt) {
      case (?s) now - s >= AUDIT_INTERVAL_NS;
      case null true;
    };
  };

  // Hourly tick: starts the weekly full audit when it is due; otherwise does
  // nothing (no ledger read).
  public func runScheduledAudit(ctx : ReserveContext) : async () {
    if (auditDue(ctx.batch, Time.now())) {
      ignore await runCheck(ctx);
    };
  };

  public func scheduleView(ctx : ReserveContext) : Types.AuditSchedule {
    let started = ctx.batch.reserve.startedAt;
    {
      frequency = "weekly";
      intervalSeconds = CHECK_INTERVAL_SECONDS;
      lastStartedAt = started;
      lastFullCheckAt = switch (ctx.store.lastCheck) { case (?c) ?c.checkedAt; case null null };
      nextFullCheckAt = switch (started) { case (?s) ?(s + AUDIT_INTERVAL_NS); case null null };
      pendingRereads = ctx.spot.queue.size();
      lastRereadAt = ctx.spot.lastRereadAt;
    };
  };

  // --- Payout-time check and post-movement re-read ---------------------------
  //
  // Same rule as the full audit: each account is compared with its own
  // obligations. A ledger fee leaves the paying account together with the
  // amount, and the internal debit is the whole amount (fee included), so the
  // fee never shows as a gap; the fee-receiving account is never read.

  func spotKey(target : Target) : Text {
    accountLabel(target.kind) # "/" # DexLib.tokenKey(target.token);
  };

  // Pure: the payout is covered when the paying account holds the whole debit
  // that leaves it (amount sent + ledger fee).
  public func payoutCovered(accountBalance : Nat, debit : Nat) : Types.PayoutCheck {
    if (accountBalance >= debit) #covered else #notCovered({ accountBalance; amount = debit });
  };

  func gapOf(owed : Nat, real : Nat) : Nat = if (real >= owed) 0 else Nat.sub(owed, real);

  func addRead(spot : SpotState, r : Types.ReserveRead) {
    spot.reads.add(r);
    trim(spot.reads);
  };

  // Pure: records the payout-time read of the paying account, covered or not,
  // gap zero included. `owed` = obligations of the account when its real
  // balance is compared at once (single ledger account, nothing in flight);
  // null = not compared now (queued for the re-read). Never records a mismatch:
  // a gap is confirmed by the re-read first.
  public func recordPayoutRead(spot : SpotState, target : Target, debit : Nat, paying : Nat, owed : ?Nat, now : Int) : Types.ReserveRead {
    let (compared, owedNow) = switch (owed) { case (?o) (true, o); case null (false, 0) };
    let r : Types.ReserveRead = {
      at = now;
      stage = #payout;
      kind = target.kind;
      accountLabel = accountLabel(target.kind);
      token = target.token;
      debit;
      paying;
      covered = paying >= debit;
      compared;
      real = paying;
      owed = owedNow;
      gap = if (compared) gapOf(owedNow, paying) else 0;
    };
    addRead(spot, r);
    r;
  };

  // Pure: records a completed re-read (gap zero included); a gap (real below
  // owed) also goes to the account history. Information only, nothing is
  // blocked.
  public func recordReread(store : Types.DexReserveStore, spot : SpotState, target : Target, owed : Nat, real : Nat, now : Int) : Types.ReserveRead {
    let r : Types.ReserveRead = {
      at = now;
      stage = #reread;
      kind = target.kind;
      accountLabel = accountLabel(target.kind);
      token = target.token;
      debit = 0;
      paying = real;
      covered = real >= owed;
      compared = true;
      real;
      owed;
      gap = gapOf(owed, real);
    };
    addRead(spot, r);
    if (r.gap > 0) recordMismatch(store, accountResultOf(target, owed, real, now), now);
    r;
  };

  // Last recorded gap of every account (from the account history).
  public func lastGaps(store : Types.DexReserveStore) : [Types.AccountGap] {
    let latest = Map.empty<Text, Types.AccountGap>();
    for (m in store.accountHistory.values()) {
      if (m.ledgerBalance < m.owed) {
        latest.add(
          spotKey({ kind = m.kind; token = m.token }),
          { at = m.at; kind = m.kind; accountLabel = m.accountLabel; token = m.token; real = m.ledgerBalance; owed = m.owed; gap = Nat.sub(m.owed, m.ledgerBalance) },
        );
      };
    };
    latest.values().toArray();
  };

  // Queues the DEX holdings account of each token for the next 60 s pass.
  // Synchronous and read-free: the movement itself is never slowed.
  public func queueMovement(spot : SpotState, tokens : [DexTypes.DexToken]) {
    for (token in tokens.values()) {
      let target : Target = { kind = #dexHoldings; token };
      spot.queue.add(spotKey(target), target);
    };
  };

  func readAccounts(ctx : ReserveContext, token : DexTypes.DexToken, accounts : [Account]) : async ?Nat {
    var total = 0;
    for (account in accounts.values()) {
      switch (await readOne(ctx, token, account)) {
        case (#ok(n)) { total += n };
        case (#err(_)) return null;
      };
    };
    ?total;
  };

  // Compares one account with its own obligations, outside the full audit.
  // `known` = the balance just read when the account is a single ledger
  // account. Skipped while an operation of the token is in flight, or when the
  // listing is longer than SPOT_MAX_ACCOUNTS. A possible gap is confirmed by a
  // fresh read and fresh obligations before it is recorded.
  func spotCompare(ctx : ReserveContext, target : Target, known : ?Nat) : async () {
    let token = target.token;
    if (tokenInFlight(ctx, token)) return;
    let listing = accountsOf(ctx, target);
    let real = switch (known) {
      case (?n) { if (listing.accounts.size() == 1) n else return };
      case null {
        if (listing.accounts.size() > SPOT_MAX_ACCOUNTS) return;
        switch (await readAccounts(ctx, token, listing.accounts)) {
          case (?n) n;
          case null return;
        };
      };
    };
    if (tokenInFlight(ctx, token)) return;
    let owed = owedOf(ctx, target);
    if (real >= owed) {
      ignore recordReread(ctx.store, ctx.spot, target, owed, real, Time.now());
      return;
    };
    let again = accountsOf(ctx, target).accounts;
    if (again.size() > SPOT_MAX_ACCOUNTS) return;
    let second = switch (await readAccounts(ctx, token, again)) {
      case (?n) n;
      case null return;
    };
    if (tokenInFlight(ctx, token)) return;
    ignore recordReread(ctx.store, ctx.spot, target, owedOf(ctx, target), second, Time.now());
  };

  // Just before a payout: reads the real balance of the paying account only
  // (the custody account for DEX holdings) and records the read (covered or
  // not, gap zero included). `debit` = amount sent + ledger fee. Not covered
  // = #notCovered (the caller refuses the payout, takes nothing). Covered: a
  // single-account obligation is compared at once and a gap is confirmed by a
  // second read (recorded only); DEX holdings, or a token with an operation
  // in flight, are queued for the next 60 s re-read. An unreadable balance
  // pays as before (the ledger itself refuses a transfer above the balance).
  public func checkPayout(ctx : ReserveContext, kind : Types.AccountKind, token : DexTypes.DexToken, debit : Nat) : async Types.PayoutCheck {
    let target : Target = { kind; token };
    let listing = accountsOf(ctx, target);
    if (listing.accounts.size() == 0) return #covered;
    let paying = switch (await readOne(ctx, token, listing.accounts[0])) {
      case (#ok(n)) n;
      case (#err(_)) return #covered;
    };
    let owed = if (listing.accounts.size() == 1 and not tokenInFlight(ctx, token)) ?owedOf(ctx, target) else null;
    let read = recordPayoutRead(ctx.spot, target, debit, paying, owed, Time.now());
    switch (payoutCovered(paying, debit)) {
      case (#notCovered(x)) return #notCovered(x);
      case (#covered) {};
    };
    if (not read.compared) {
      ctx.spot.queue.add(spotKey(target), target);
    } else if (read.gap > 0) {
      try { await spotCompare(ctx, target, ?paying) } catch (_) {};
    };
    #covered;
  };

  public func spotDue(ctx : ReserveContext) : Bool = ctx.spot.queue.size() > 0 and not ctx.spot.busy;

  // 60 s pass: re-reads up to SPOT_PER_PASS queued accounts. An account of a
  // token with an operation in flight stays queued (no read). Empty queue = no
  // ledger read.
  public func runSpotRereads(ctx : ReserveContext) : async () {
    if (not spotDue(ctx)) return;
    ctx.spot.busy := true;
    try {
      let todo = ctx.spot.queue.entries().toArray();
      var done = 0;
      for ((k, target) in todo.values()) {
        if (done < SPOT_PER_PASS and not tokenInFlight(ctx, target.token)) {
          ctx.spot.queue.remove(k);
          done += 1;
          try { await spotCompare(ctx, target, null) } catch (_) {};
        };
      };
      ctx.spot.lastRereadAt := ?Time.now();
    } finally {
      ctx.spot.busy := false;
    };
  };

  func checkView(ctx : ReserveContext) : Types.ReserveCheckView {
    let now = Time.now();
    switch (ctx.store.lastCheck) {
      case (?c) {
        { checkedAt = c.checkedAt; results = c.results; lastSuccessAt = c.lastSuccessAt; error = c.error; accounts = ctx.store.accounts; progress = progressOf(ctx) };
      };
      case null {
        { checkedAt = now; results = []; lastSuccessAt = null; error = null; accounts = ctx.store.accounts; progress = progressOf(ctx) };
      };
    };
  };

  // On demand and timer entry: reads ONE batch of ledger accounts and keeps the
  // cursor; the next call (or the continuation timer) resumes it. One check at
  // a time (the check lock).
  public func runCheck(ctx : ReserveContext) : async Result.Result<Types.ReserveCheckView, Types.DexReserveError> {
    if (not takeLock(ctx)) return #err(#checkInProgress);
    try {
      ensureRun(ctx);
      await reserveBatch(ctx);
      #ok(checkView(ctx));
    } finally {
      ctx.lock.busy := false;
    };
  };

  // Clears the pause after a fresh check (a new run taken to the end).
  // Correctif : a reserve gap never refuses the resume. The pause is cleared
  // once the fresh check completes; a remaining gap is recorded and displayed
  // to the admin (information only), never returned as a refusal.
  public func resume(ctx : ReserveContext, caller : Principal) : async Result.Result<Types.DexPauseView, Types.DexReserveError> {
    if (not ctx.store.pause.paused) return #err(#notPaused);
    if (not takeLock(ctx)) return #err(#checkInProgress);
    try {
      let run = ctx.batch.reserve;
      beginRun(ctx.batch, Time.now());
      var batches = 0;
      while (run.active and batches < MAX_BATCHES_PER_CALL) {
        await reserveBatch(ctx);
        batches += 1;
      };
      if (run.active) return #err(#checkFailed("The reserve check did not finish; try again"));
      switch (runError(ctx.store, run)) {
        case (?e) return #err(#checkFailed(e.message));
        case null {};
      };
      if (run.accountsCompared == 0) {
        return #err(#checkFailed("DEX operations are in flight; no token could be re-checked now"));
      };
      // Correctif : a remaining reserve gap is measured, recorded and displayed
      // to the admin (information only); it never refuses the resume. The pause
      // is cleared once the fresh check completes.
      ctx.store.pause.paused := false;
      ctx.store.pause.resumed := ?{ by = caller; at = Time.now() };
      #ok(pauseView(ctx.store));
    } finally {
      ctx.lock.busy := false;
    };
  };

  // --- Views -----------------------------------------------------------------

  public func pauseView(store : Types.DexReserveStore) : Types.DexPauseView {
    { paused = store.pause.paused; reason = store.pause.reason; resumed = store.pause.resumed; account = store.pauseAccount };
  };

  public func publicPause(store : Types.DexReserveStore) : Types.PublicDexPause {
    {
      paused = store.pause.paused;
      reasonToken = if (store.pause.paused) {
        switch (store.pause.reason) {
          case (?r) ?r.token;
          case null null;
        };
      } else null;
    };
  };

  // PTM-9e: the cursor of the batched run, for the status views.
  public func progressView(batch : BatchTypes.BatchStore) : BatchTypes.ReserveProgress {
    let r = batch.reserve;
    let phase : BatchTypes.ReservePhase = if (r.active) #inProgress else if (r.runId > 0) #finished else #idle;
    {
      phase;
      // Batches started: the batch being read (or the last one read between two
      // ticks) while in progress, at least 1; the batches of the run once done.
      batch = if (r.active) Nat.max(1, r.batches) else r.batches;
      totalBatches = r.totalBatches;
      alertDecided = not r.active and r.runId > 0;
      active = r.active;
      runId = r.runId;
      startedAt = r.startedAt;
      targetIndex = r.targetIndex;
      targetCount = targets().size();
      accountIndex = r.accountIndex;
      accountsToCompare = r.accountsToCompare;
      accountsCompared = r.accountsCompared;
      excludedZero = r.excludedZero;
      unreadable = r.unreadable;
      batchSize = batch.batchSize;
      lastBatchAt = r.lastBatchAt;
    };
  };

  public func progressOf(ctx : ReserveContext) : BatchTypes.ReserveProgress = progressView(ctx.batch);

  // PTM-9f: state of the daily re-read of the excluded accounts.
  public func rereadView(batch : BatchTypes.BatchStore) : BatchTypes.ExcludedRereadProgress {
    let r = batch.reread;
    {
      active = r.active;
      runId = r.runId;
      startedAt = r.startedAt;
      excludedCount = batch.zeroed.size();
      read = r.read;
      reincluded = r.reincluded;
      unreadable = r.unreadable;
      batchSize = batch.batchSize;
      lastBatchAt = r.lastBatchAt;
      lastFinishedAt = r.lastFinishedAt;
      nextRunAt = switch (r.lastFinishedAt) {
        case (?t) ?(t + BatchTypes.REREAD_INTERVAL_NS);
        case null null;
      };
    };
  };

  // PTM-9e: gains `batch` (progress and alert). Weekly schedule and last gap
  // per account added.
  public func status(ctx : ReserveContext) : Types.DexReserveStatus {
    let store = ctx.store;
    let batch = ctx.batch;
    {
      lastCheck = store.lastCheck;
      unresolvedShortfallCount = shortfallCount(store);
      checkInProgress = ctx.lock.busy;
      pause = pauseView(store);
      history = store.history.toArray();
      accounts = store.accounts;
      accountHistory = store.accountHistory.toArray();
      progress = progressView(batch);
      alert = batch.alert;
      excludedReread = rereadView(batch);
      schedule = scheduleView(ctx);
      lastGaps = lastGaps(store);
      reads = ctx.spot.reads.toArray();
    };
  };

  // True while a check run is in progress (the one-minute resume has work).
  public func resumeDue(ctx : ReserveContext) : Bool = ctx.batch.reserve.active;

  // One-minute resume step: continues the active run, nothing otherwise.
  public func runResume(ctx : ReserveContext) : async () {
    if (resumeDue(ctx)) {
      try {
        ignore await runCheck(ctx);
      } catch (_) {};
    };
  };

  // Hourly due-test of the weekly audit (no ledger read unless due) and the
  // one-minute continuation timer (resumes an active run at the next batch).
  // main.mo runs the same steps from its own timers.
  public func startReserveTimer<system>(ctx : ReserveContext) {
    ignore Timer.recurringTimer<system>(
      #seconds 3_600,
      func() : async () {
        try {
          await runScheduledAudit(ctx);
        } catch (_) {};
      },
    );
    ignore Timer.recurringTimer<system>(
      #seconds RESUME_INTERVAL_SECONDS,
      func() : async () {
        if (resumeDue(ctx)) {
          try {
            ignore await runCheck(ctx);
          } catch (_) {};
        };
      },
    );
  };
};
