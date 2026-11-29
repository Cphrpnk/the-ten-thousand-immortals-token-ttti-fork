import Nat "mo:core/Nat";
import Nat64 "mo:core/Nat64";
import Principal "mo:core/Principal";
import ReviewAuto "../src/backend/lib/review-auto";
import RetryTypes "../src/backend/types/retry";

// REVUE-AUTO: the pure parts of the automatic review (page scanning, end of
// proof, row selection). The ledger and index calls need a replica.

let me = Principal.fromText("ryjl3-tyaaa-aaaaa-aaaba-cai");
let other = Principal.fromText("2vxsx-fae");
let memo : Blob = "TTTI-GR-7";
let created : Nat64 = 1_000_000_000_000_000;
let target : ReviewAuto.Target = { token = #ckusdc; memo; createdAt = created; amount = 500; to = { owner = me; subaccount = null } };
let bound : Nat64 = created - 600_000_000_000;

func tx(id : Nat, ts : Nat64, m : ?Blob, c : ?Nat64, amount : Nat, to : Principal) : ReviewAuto.IcrcTxWithId {
  { id; transaction = { kind = "transfer"; timestamp = ts; transfer = ?{ to = { owner = to; subaccount = null }; from = { owner = other; subaccount = null }; memo = m; created_at_time = c; amount } } };
};

// Found: same memo, created_at_time, amount and destination (a 32-zero-byte
// subaccount equals the default account).
switch (ReviewAuto.scanIcrc(target, bound, [tx(12, created + 5, ?"x", ?1, 1, me), tx(11, created + 1, ?memo, ?created, 500, me)])) {
  case (#found(#arrived(b))) assert b == 11;
  case _ assert false;
};
let zeroSubTarget = { target with to = { owner = me; subaccount = ?("\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00\00" : Blob) } };
switch (ReviewAuto.scanIcrc(zeroSubTarget, bound, [tx(11, created, ?memo, ?created, 500, me)])) {
  case (#found(#arrived(_))) {};
  case _ assert false;
};

// Same memo and time, other amount or destination: anomaly, never "not arrived".
switch (ReviewAuto.scanIcrc(target, bound, [tx(11, created, ?memo, ?created, 499, me)])) {
  case (#found(#anomaly(_))) {};
  case _ assert false;
};
switch (ReviewAuto.scanIcrc(target, bound, [tx(11, created, ?memo, ?created, 500, other)])) {
  case (#found(#anomaly(_))) {};
  case _ assert false;
};

// A transfer the decoder could not read stops the proof.
let unreadable : ReviewAuto.IcrcTxWithId = { id = 9; transaction = { kind = "transfer"; timestamp = created; transfer = null } };
switch (ReviewAuto.scanIcrc(target, bound, [unreadable])) {
  case (#found(#wait(_))) {};
  case _ assert false;
};
// Other kinds without a transfer (mint, approve) are skipped.
let approve : ReviewAuto.IcrcTxWithId = { id = 9; transaction = { kind = "approve"; timestamp = created; transfer = null } };
switch (ReviewAuto.scanIcrc(target, bound, [approve])) {
  case (#next(r)) assert not r.reachedBound and r.last == ?9;
  case _ assert false;
};

// No match on a page that reaches an older block: the proof is complete.
switch (ReviewAuto.scanIcrc(target, bound, [tx(20, created + 9, ?"y", ?2, 1, me), tx(3, bound - 1, ?"z", ?3, 1, me)])) {
  case (#next(r)) {
    assert r.reachedBound and r.last == ?3;
    assert ReviewAuto.proofComplete<Nat>(r.reachedBound, 2, null, r.last, Nat.equal);
  };
  case _ assert false;
};
// No match, page only newer blocks, more history may exist: not complete,
// even if the page is short (an index may cap max_results).
switch (ReviewAuto.scanIcrc(target, bound, [tx(20, created + 9, ?"y", ?2, 1, me)])) {
  case (#next(r)) {
    assert not r.reachedBound;
    assert not ReviewAuto.proofComplete<Nat>(r.reachedBound, 1, null, r.last, Nat.equal);
    assert not ReviewAuto.proofComplete<Nat>(r.reachedBound, 1, ?5, r.last, Nat.equal);
    // The oldest transaction of the account was read: complete.
    assert ReviewAuto.proofComplete<Nat>(r.reachedBound, 1, ?20, r.last, Nat.equal);
  };
  case _ assert false;
};
// An empty page (nothing older): complete.
assert ReviewAuto.proofComplete<Nat>(false, 0, null, null, Nat.equal);

// ICP: matched on memo, created_at_time and amount; unreadable operation waits.
let icpTarget = { target with token = #icp };
func icpTx(id : Nat64, m : ?Blob, c : ?Nat64, e8s : Nat64) : ReviewAuto.IcpTxWithId {
  { id; transaction = { icrc1_memo = m; operation = ?#Transfer({ amount = { e8s } }); created_at_time = switch (c) { case (?v) ?{ timestamp_nanos = v }; case null null }; timestamp = ?{ timestamp_nanos = created } } };
};
switch (ReviewAuto.scanIcp(icpTarget, bound, [icpTx(44, ?memo, ?created, 500)])) {
  case (#found(#arrived(b))) assert b == 44;
  case _ assert false;
};
switch (ReviewAuto.scanIcp(icpTarget, bound, [icpTx(44, ?memo, ?created, 501)])) {
  case (#found(#anomaly(_))) {};
  case _ assert false;
};
let icpUnreadable : ReviewAuto.IcpTxWithId = { id = 1; transaction = { icrc1_memo = null; operation = null; created_at_time = null; timestamp = null } };
switch (ReviewAuto.scanIcp(icpTarget, bound, [icpUnreadable])) {
  case (#found(#wait(_))) {};
  case _ assert false;
};

// Row selection.
func row(kind : RetryTypes.TransferKind, token : RetryTypes.DexToken, memoHex : ?Text, createdAt : ?Nat64) : RetryTypes.TransferReview {
  { kind; purchaseId = 1; block = null; collect = null; token; memoText = null; memoHex; createdAtTimeNs = createdAt; amount = 500; fee = null; destination = ?{ owner = me; subaccount = null }; sends = 3; lastError = null; buyer = null; depositIndex = null; conversionId = null; refundPurpose = null; outcome = null };
};
switch (ReviewAuto.targetOf(row(#GR, #ckusdc, ?"545454492d47522d37", ?created))) {
  case (#ok(t)) assert t.memo == memo and t.createdAt == created and t.amount == 500;
  case _ assert false;
};
switch (ReviewAuto.targetOf(row(#GR, #tttiT, ?"00", ?created))) { case (#manual(_)) {}; case _ assert false };
switch (ReviewAuto.targetOf(row(#IR, #ckusdc, ?"00", ?created))) { case (#manual(_)) {}; case _ assert false };
switch (ReviewAuto.targetOf(row(#PC, #ckusdc, ?"00", ?created))) { case (#manual(_)) {}; case _ assert false };
switch (ReviewAuto.targetOf(row(#GR, #ckusdc, null, ?created))) { case (#manual(_)) {}; case _ assert false };
switch (ReviewAuto.targetOf(row(#GR, #ckusdc, ?"0", ?created))) { case (#manual(_)) {}; case _ assert false };

// The window ends 24 h + 10 min after created_at_time.
assert ReviewAuto.windowEnd(created) == created.toNat() + 87_000_000_000_000;
