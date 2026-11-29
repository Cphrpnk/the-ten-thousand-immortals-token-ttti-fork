import Blob "mo:core/Blob";
import Error "mo:core/Error";
import Map "mo:core/Map";
import Nat "mo:core/Nat";
import Nat64 "mo:core/Nat64";
import Principal "mo:core/Principal";
import Time "mo:core/Time";
import Timer "mo:core/Timer";
import VarArray "mo:core/VarArray";
import Common "../types/common";
import PayTypes "../types/pay-token";
import DexTypes "../types/dex";
import RetryTypes "../types/retry";
import PayTokenLib "pay-token";
import RouterLib "router";
import TransferReviewLib "transfer-review";

// REVUE-AUTO: deterministic review of the transfers under review, from the
// paying ledger's own history. No admin judgment and no admin button moves
// funds for the kinds handled here.
//
// A row is under review after 23 h of identical resends (same memo, same
// created_at_time). The ledger refuses that transaction for good once
// created_at_time is older than its deduplication window (24 h) plus its
// permitted drift; WINDOW_END_NS adds a 10-minute margin. After that moment:
//   1. the ledger's block count L is read (every block that can hold the
//      transaction has an index below L);
//   2. the ledger's official index must have synced at least L blocks;
//      otherwise wait and read again later;
//   3. the destination account's history is read from the index, newest
//      first, down to blocks older than created_at_time - 10 min;
//   4. a transfer with the same memo and created_at_time, the same amount and
//      the same destination => arrived in that block; same memo and
//      created_at_time but another amount or destination => anomaly, nothing
//      is done; nothing found => not arrived, a new attempt (new memo, new
//      created_at_time) is opened by the kind's own rule.
// Never concluded on incomplete data: an index behind, a call that fails, a
// transaction the decoder cannot read, a history longer than the read limit,
// all mean "wait". A wrong "not arrived" is the only way to pay twice.
module {
  public let WINDOW_END_NS : Nat = 87_000_000_000_000; // 24 h + 10 min, in ns
  let LOWER_MARGIN_NS : Nat64 = 600_000_000_000; // 10 min
  let PAGE : Nat = 100;
  let MAX_PAGES : Nat = 50;
  public let INTERVAL_SECONDS : Nat = 900; // 15 min
  let MAX_ROWS_PER_PASS : Nat = 10;

  // Kinds whose row is one ICRC-1 transfer sent by the contract with a memo
  // and a fixed created_at_time, and whose "not arrived" rule is safe once the
  // ledger history proves it. #IR: only while the IR transfer itself has an
  // unknown outcome; after it succeeded, the funds are on the ICPSwap balance
  // and RouterLib.recoverStuck handles the row. Not handled (manual, as
  // before): #PC and #BM (no transfer), #CS (surplus, no transfer), #ER
  // (Ethereum) and every TTTI-T row (own ledger).
  public func isAutomatic(kind : RetryTypes.TransferKind) : Bool {
    switch (kind) {
      case (#FW or #SH or #RF or #BR or #BC or #GR or #DD or #DW or #DQ or #LQ or #WP or #DC or #DL or #MF or #ST or #SW or #OW or #SR or #IR) true;
      case _ false;
    };
  };

  public type Verdict = {
    #arrived : Nat; // block index on the paying ledger
    #notArrived;
    #wait : Text; // why no conclusion yet
    #anomaly : Text; // contradiction; nothing is done, the admin is alerted
    #manual : Text; // kind or row not handled automatically
    #recovered : Text; // ICPSwap balance recovered by the kind's own rule
  };

  public type Check = {
    kind : RetryTypes.TransferKind;
    purchaseId : Nat;
    checkedAt : Int;
    verdict : Verdict;
    applied : ?RetryTypes.ReviewResult; // result of the kind's rule, when a verdict was applied
  };

  // Transient: the last check of each row, keyed "<kind>-<purchaseId>".
  public type CheckStore = Map.Map<Text, Check>;

  public func newCheckStore() : CheckStore = Map.empty();

  public func keyOf(kind : RetryTypes.TransferKind, purchaseId : Nat) : Text {
    kindText(kind) # "-" # purchaseId.toText();
  };

  func kindText(kind : RetryTypes.TransferKind) : Text {
    switch (kind) {
      case (#FW) "FW"; case (#SH) "SH"; case (#RF) "RF"; case (#PC) "PC";
      case (#BR) "BR"; case (#ER) "ER"; case (#BC) "BC"; case (#BM) "BM";
      case (#GR) "GR"; case (#DD) "DD"; case (#DW) "DW"; case (#DQ) "DQ";
      case (#DC) "DC"; case (#DL) "DL"; case (#OW) "OW"; case (#SR) "SR";
      case (#MF) "MF"; case (#IR) "IR"; case (#ST) "ST"; case (#SW) "SW";
      case (#LQ) "LQ"; case (#CS) "CS"; case (#WP) "WP";
    };
  };

  // --- Ledger and index interfaces (only the fields used) -------------------------

  public type IcrcAccount = { owner : Principal; subaccount : ?Blob };
  public type IcrcTransfer = { to : IcrcAccount; from : IcrcAccount; memo : ?Blob; created_at_time : ?Nat64; amount : Nat };
  public type IcrcTx = { kind : Text; timestamp : Nat64; transfer : ?IcrcTransfer };
  type IcrcPage = {
    #Ok : { transactions : [{ id : Nat; transaction : IcrcTx }]; oldest_tx_id : ?Nat };
    #Err : { message : Text };
  };
  type IcrcIndex = actor {
    get_account_transactions : shared query { account : IcrcAccount; start : ?Nat; max_results : Nat } -> async IcrcPage;
    status : shared query () -> async { num_blocks_synced : Nat };
  };
  type IcrcLedger = actor {
    icrc3_get_blocks : shared query [{ start : Nat; length : Nat }] -> async { log_length : Nat };
  };

  public type IcpTimestamp = { timestamp_nanos : Nat64 };
  public type IcpOperation = {
    #Approve : {};
    #Burn : {};
    #Mint : {};
    #Transfer : { amount : { e8s : Nat64 } };
  };
  public type IcpTx = { icrc1_memo : ?Blob; operation : ?IcpOperation; created_at_time : ?IcpTimestamp; timestamp : ?IcpTimestamp };
  type IcpPage = {
    #Ok : { transactions : [{ id : Nat64; transaction : IcpTx }]; oldest_tx_id : ?Nat64 };
    #Err : { message : Text };
  };
  type IcpIndex = actor {
    get_account_transactions : shared query { account : IcrcAccount; start : ?Nat; max_results : Nat } -> async IcpPage;
    status : shared query () -> async { num_blocks_synced : Nat64 };
  };
  type IcpLedger = actor {
    query_blocks : shared query { start : Nat64; length : Nat64 } -> async { chain_length : Nat64 };
  };

  // Official index canisters (same IDs as the wallet history, lib/ledgerIndex.ts).
  public let ICP_INDEX_ID = "qhbym-qaaaa-aaaaa-aaafq-cai";
  public let CKBTC_INDEX_ID = "n5wcd-faaaa-aaaar-qaaea-cai";
  public let CKUSDC_INDEX_ID = "xrs4b-hiaaa-aaaar-qafoa-cai";
  public let CKUSDT_INDEX_ID = "cefgz-dyaaa-aaaar-qag5a-cai";
  public let CKETH_INDEX_ID = "s3zol-vqaaa-aaaar-qacpa-cai";

  func icrcIndexOf(token : DexTypes.DexToken) : ?Text {
    switch (token) {
      case (#ckbtc) ?CKBTC_INDEX_ID;
      case (#ckusdc) ?CKUSDC_INDEX_ID;
      case (#ckusdt) ?CKUSDT_INDEX_ID;
      case (#cketh) ?CKETH_INDEX_ID;
      case _ null;
    };
  };

  func payOf(token : DexTypes.DexToken) : ?PayTypes.PayToken {
    switch (token) {
      case (#icp) ?#icp; case (#ckbtc) ?#ckbtc; case (#ckusdc) ?#ckusdc;
      case (#ckusdt) ?#ckusdt; case (#cketh) ?#cketh; case (#tttiT) null;
    };
  };

  func zeroSub() : Blob = Blob.fromVarArray(VarArray.repeat<Nat8>(0, 32));

  func sameAccount(a : IcrcAccount, b : Common.Account) : Bool {
    a.owner == b.owner and (a.subaccount ?? zeroSub()) == (b.subaccount ?? zeroSub());
  };

  // --- Verification ---------------------------------------------------------------

  public type Target = {
    token : DexTypes.DexToken;
    memo : Blob;
    createdAt : Nat64;
    amount : Nat;
    to : Common.Account;
  };

  // The target of a row, or why the row is not handled automatically.
  public func targetOf(row : RetryTypes.TransferReview) : { #ok : Target; #manual : Text } {
    if (not isAutomatic(row.kind)) return #manual("This kind is reviewed by hand");
    if (row.token == #tttiT) return #manual("TTTI-T transfers are reviewed by hand");
    if (row.kind == #IR and row.outcome != ?#unknown and row.outcome != ?#pending) {
      return #manual("Funds on the ICPSwap balance: recovered by the ICPSwap pass");
    };
    let memo = switch (row.memoHex) {
      case (?h) switch (fromHex(h)) { case (?b) b; case null return #manual("Unreadable memo") };
      case null return #manual("Legacy transfer without memo");
    };
    let createdAt = switch (row.createdAtTimeNs) {
      case (?t) t;
      case null return #manual("Legacy transfer without created_at_time");
    };
    let to = switch (row.destination) {
      case (?d) d;
      case null return #manual("No destination recorded");
    };
    #ok({ token = row.token; memo; createdAt; amount = row.amount; to });
  };

  // ns at which the ledger refuses the transaction for good.
  public func windowEnd(createdAt : Nat64) : Int = createdAt.toNat() + WINDOW_END_NS;

  // Reads the paying ledger's history. Never traps: a failed call is a #wait.
  public func verify(target : Target, now : Int) : async* Verdict {
    if (now <= windowEnd(target.createdAt)) {
      return #wait("The ledger deduplication window is still open");
    };
    try {
      switch (target.token) {
        case (#icp) await* verifyIcp(target);
        case (_) {
          switch (icrcIndexOf(target.token), payOf(target.token)) {
            case (?indexId, ?pay) await* verifyIcrc(target, indexId, PayTokenLib.ledgerId(pay).toText());
            case _ #manual("No index for this token");
          };
        };
      };
    } catch (e) {
      #wait("Ledger or index call failed: " # e.message());
    };
  };

  func lowerBound(createdAt : Nat64) : Nat64 {
    if (createdAt > LOWER_MARGIN_NS) createdAt - LOWER_MARGIN_NS else 0;
  };

  func verifyIcrc(target : Target, indexId : Text, ledgerId : Text) : async* Verdict {
    let ledger : IcrcLedger = actor (ledgerId);
    let index : IcrcIndex = actor (indexId);
    let length = (await ledger.icrc3_get_blocks([{ start = 0; length = 0 }])).log_length;
    let synced = (await index.status()).num_blocks_synced;
    if (synced < length) return #wait("The index is behind the ledger");
    let account = { owner = target.to.owner; subaccount = target.to.subaccount };
    let bound = lowerBound(target.createdAt);
    var start : ?Nat = null;
    var pages = 0;
    while (pages < MAX_PAGES) {
      let page = switch (await index.get_account_transactions({ account; start; max_results = PAGE })) {
        case (#Ok(p)) p;
        case (#Err(e)) return #wait("Index error: " # e.message);
      };
      let (reachedBound, last) = switch (scanIcrc(target, bound, page.transactions)) {
        case (#found(v)) return v;
        case (#next(r)) (r.reachedBound, r.last);
      };
      // End of the proof: a block older than the lower bound was read, the
      // oldest transaction of the account was read, or nothing older exists.
      // A short page alone proves nothing (an index may cap max_results).
      if (proofComplete<Nat>(reachedBound, page.transactions.size(), page.oldest_tx_id, last, Nat.equal)) return #notArrived;
      start := last;
      pages += 1;
    };
    #wait("The account history is longer than the read limit");
  };

  // Result of reading one page: a verdict reached inside it, or what is
  // needed to decide whether to read on.
  public type Scan<Id> = { #found : Verdict; #next : { reachedBound : Bool; last : ?Id } };

  public type IcrcTxWithId = { id : Nat; transaction : IcrcTx };
  public type IcpTxWithId = { id : Nat64; transaction : IcpTx };

  // Pure: one page of an ICRC index-ng history, newest first.
  public func scanIcrc(target : Target, bound : Nat64, txs : [IcrcTxWithId]) : Scan<Nat> {
    var reachedBound = false;
    var last : ?Nat = null;
    for (t in txs.values()) {
      last := ?t.id;
      if (t.transaction.timestamp < bound) reachedBound := true;
      switch (t.transaction.transfer) {
        case (?x) {
          if (x.memo == ?target.memo and x.created_at_time == ?target.createdAt) {
            if (x.amount == target.amount and sameAccount(x.to, target.to)) return #found(#arrived(t.id));
            return #found(#anomaly("Same memo and created_at_time in block " # t.id.toText() # " with another amount or destination"));
          };
        };
        case null {
          if (t.transaction.kind == "transfer") return #found(#wait("A transfer of the history could not be read"));
        };
      };
    };
    #next({ reachedBound; last });
  };

  // Pure: one page of the ICP index history, newest first. The history is
  // the destination's own and the ICP index gives account identifiers, so a
  // transfer with the same memo and created_at_time is matched on the amount.
  public func scanIcp(target : Target, bound : Nat64, txs : [IcpTxWithId]) : Scan<Nat64> {
    var reachedBound = false;
    var last : ?Nat64 = null;
    for (t in txs.values()) {
      last := ?t.id;
      switch (t.transaction.timestamp) {
        case (?ts) if (ts.timestamp_nanos < bound) reachedBound := true;
        case null {};
      };
      let created = switch (t.transaction.created_at_time) { case (?c) ?c.timestamp_nanos; case null null };
      switch (t.transaction.operation) {
        case (?#Transfer(x)) {
          if (t.transaction.icrc1_memo == ?target.memo and created == ?target.createdAt) {
            if (x.amount.e8s.toNat() == target.amount) return #found(#arrived(t.id.toNat()));
            return #found(#anomaly("Same memo and created_at_time in block " # t.id.toText() # " with another amount"));
          };
        };
        case (?_) {};
        case null return #found(#wait("A transaction of the history could not be read"));
      };
    };
    #next({ reachedBound; last });
  };

  // Pure: once a page is read without a verdict, true when the history is
  // proven complete down to the lower bound.
  public func proofComplete<Id>(reachedBound : Bool, pageSize : Nat, oldest : ?Id, last : ?Id, eq : (Id, Id) -> Bool) : Bool {
    if (reachedBound or pageSize == 0) return true;
    switch (oldest, last) {
      case (?o, ?l) eq(o, l);
      case _ false;
    };
  };

  func verifyIcp(target : Target) : async* Verdict {
    let ledger : IcpLedger = actor (PayTokenLib.ICP_LEDGER_ID);
    let index : IcpIndex = actor (ICP_INDEX_ID);
    let length = (await ledger.query_blocks({ start = 0; length = 0 })).chain_length;
    let synced = (await index.status()).num_blocks_synced;
    if (synced < length) return #wait("The index is behind the ledger");
    let account = { owner = target.to.owner; subaccount = target.to.subaccount };
    let bound = lowerBound(target.createdAt);
    var start : ?Nat = null;
    var pages = 0;
    while (pages < MAX_PAGES) {
      let page = switch (await index.get_account_transactions({ account; start; max_results = PAGE })) {
        case (#Ok(p)) p;
        case (#Err(e)) return #wait("Index error: " # e.message);
      };
      let (reachedBound, last) = switch (scanIcp(target, bound, page.transactions)) {
        case (#found(v)) return v;
        case (#next(r)) (r.reachedBound, r.last);
      };
      // End of the proof (same rule as above).
      if (proofComplete<Nat64>(reachedBound, page.transactions.size(), page.oldest_tx_id, last, Nat64.equal)) return #notArrived;
      start := switch (last) { case (?l) ?l.toNat(); case null null };
      pages += 1;
    };
    #wait("The account history is longer than the read limit");
  };

  // --- Applying a verdict ------------------------------------------------------------

  // Rows being checked, so a timer pass and an admin check never act on the
  // same row at once.
  public type Running = Map.Map<Text, ()>;

  public func newRunning() : Running = Map.empty();

  // Checks one row and applies the verdict with the kind's own rule:
  // #arrived -> the kind's "arrived" rule with the block found; #notArrived ->
  // the kind's "not arrived" rule (a new attempt, new memo and
  // created_at_time). #wait, #anomaly and #manual change nothing. If the row
  // left review in the meantime, the rule answers #notUnderReview and nothing
  // moves.
  public func checkRow(ctx : TransferReviewLib.ReviewContext, store : CheckStore, running : Running, row : RetryTypes.TransferReview) : async Check {
    let key = keyOf(row.kind, row.purchaseId);
    if (running.get(key) != null) {
      return { kind = row.kind; purchaseId = row.purchaseId; checkedAt = Time.now(); verdict = #wait("A check of this row is already running"); applied = null };
    };
    running.add(key, ());
    try {
      if (row.kind == #IR and RouterLib.isStuckOnIcpswap(ctx.routerContext, row.purchaseId)) {
        await runIcpswapRecovery(ctx, store);
        return switch (store.get(key)) {
          case (?c) c;
          case null { { kind = row.kind; purchaseId = row.purchaseId; checkedAt = Time.now(); verdict = #wait("No ICPSwap recovery result"); applied = null } };
        };
      };
      let verdict = switch (targetOf(row)) {
        case (#manual(reason)) #manual(reason);
        case (#ok(target)) await* verify(target, Time.now());
      };
      let applied : ?RetryTypes.ReviewResult = switch (verdict) {
        case (#arrived(block)) ?(await TransferReviewLib.arrived(ctx, row.kind, row.purchaseId, block));
        case (#notArrived) ?(await TransferReviewLib.notArrived(ctx, row.kind, row.purchaseId));
        case _ null;
      };
      let check = { kind = row.kind; purchaseId = row.purchaseId; checkedAt = Time.now(); verdict; applied };
      store.add(key, check);
      check;
    } finally {
      running.remove(key);
    };
  };

  // ICPSWAP-AUTO: recovers the stuck routed swaps (RouterLib.recoverStuck)
  // and records one check per row.
  public func runIcpswapRecovery(ctx : TransferReviewLib.ReviewContext, store : CheckStore) : async () {
    let outcomes = await RouterLib.recoverStuck(ctx.routerContext);
    let now = Time.now();
    for (o in outcomes.values()) {
      let verdict : Verdict = switch (o.verdict) {
        case (#recovered(t)) #recovered(t);
        case (#wait(t)) #wait(t);
        case (#anomaly(t)) #anomaly(t);
      };
      store.add(keyOf(#IR, o.id), { kind = #IR; purchaseId = o.id; checkedAt = now; verdict; applied = null });
    };
  };

  // One automatic pass: the handled rows whose deduplication window has
  // ended, at most MAX_ROWS_PER_PASS, the least recently checked first.
  public func runPass(ctx : TransferReviewLib.ReviewContext, store : CheckStore, running : Running) : async () {
    let now = Time.now();
    let due = TransferReviewLib.rows(ctx).filter(
      func(row : RetryTypes.TransferReview) : Bool {
        switch (targetOf(row)) {
          case (#ok(t)) now > windowEnd(t.createdAt);
          case (#manual(_)) false;
        };
      }
    ).sort(
      func(a : RetryTypes.TransferReview, b : RetryTypes.TransferReview) : { #less; #equal; #greater } {
        let ta = switch (store.get(keyOf(a.kind, a.purchaseId))) { case (?c) c.checkedAt; case null 0 };
        let tb = switch (store.get(keyOf(b.kind, b.purchaseId))) { case (?c) c.checkedAt; case null 0 };
        if (ta < tb) #less else if (ta > tb) #greater else #equal;
      }
    );
    var done = 0;
    for (row in due.values()) {
      if (done < MAX_ROWS_PER_PASS) {
        done += 1;
        try { ignore await checkRow(ctx, store, running, row) } catch (_) {};
      };
    };
    try { await runIcpswapRecovery(ctx, store) } catch (_) {};
  };

  // Drops the checks of rows that are no longer under review.
  public func prune(ctx : TransferReviewLib.ReviewContext, store : CheckStore) {
    let live = Map.empty<Text, ()>();
    for (row in TransferReviewLib.rows(ctx).values()) live.add(keyOf(row.kind, row.purchaseId), ());
    let stale = store.keys().filter(func(k : Text) : Bool = live.get(k) == null).toArray();
    for (k in stale.values()) store.remove(k);
  };

  public func startTimer<system>(ctx : TransferReviewLib.ReviewContext, store : CheckStore, running : Running) {
    ignore Timer.recurringTimer<system>(
      #seconds(INTERVAL_SECONDS),
      func() : async () {
        await runPass(ctx, store, running);
        prune(ctx, store);
      },
    );
  };

  func fromHex(h : Text) : ?Blob {
    let chars = h.toArray();
    if (chars.size() % 2 != 0) return null;
    func nibble(c : Char) : ?Nat8 {
      let n = c.toNat32();
      if (n >= 48 and n <= 57) ?(n - 48).toNat().toNat8() else if (n >= 97 and n <= 102) ?(n - 87).toNat().toNat8() else if (n >= 65 and n <= 70) ?(n - 55).toNat().toNat8() else null;
    };
    let out = VarArray.repeat<Nat8>(0, chars.size() / 2);
    var i = 0;
    while (i < out.size()) {
      switch (nibble(chars[2 * i]), nibble(chars[2 * i + 1])) {
        case (?a, ?b) out[i] := a * 16 + b;
        case _ return null;
      };
      i += 1;
    };
    ?Blob.fromVarArray(out);
  };
};
