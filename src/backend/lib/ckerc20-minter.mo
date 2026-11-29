import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Principal "mo:core/Principal";
import Erc20 "../types/erc20-deposit";

// ckETH minter (ckERC20 helper contract facts) and ICRC-3 ledger block reads.
// Every call is caught: a rejected call becomes #err and never traps.
module {
  public let MINTER_ID : Text = "sv3dd-oaaaa-aaaar-qacoa-cai";

  public type Minter = actor {
    get_minter_info : shared query () -> async Erc20.MinterInfo;
  };

  public func minter() : Minter = actor (MINTER_ID);

  public func getMinterInfo() : async { #ok : Erc20.MinterInfo; #err : Text } {
    try {
      #ok(await minter().get_minter_info());
    } catch (e) {
      #err(e.message());
    };
  };

  // --- ICRC-3 block reads (subset) -------------------------------------------

  public type Value = {
    #Blob : Blob;
    #Text : Text;
    #Nat : Nat;
    #Int : Int;
    #Array : [Value];
    #Map : [(Text, Value)];
  };

  public type BlockRange = { start : Nat; length : Nat };

  public type BlocksResult = {
    log_length : Nat;
    blocks : [{ id : Nat; block : Value }];
  };

  public type BlockLedger = actor {
    icrc3_get_blocks : shared query [BlockRange] -> async BlocksResult;
  };

  // A mint block of the ckUSDT / ckUSDC ledger.
  public type MintBlock = {
    index : Nat;
    owner : Blob;
    subaccount : ?Blob; // null = default account
    amount : Nat;
    memo : ?Blob;
  };

  // Blocks scanned from the end of the ledger log per check.
  public let SCAN_WINDOW : Nat = 500;

  func field(entries : [(Text, Value)], name : Text) : ?Value {
    switch (entries.find(func((k, _) : (Text, Value)) : Bool = k == name)) {
      case (?(_, v)) { ?v };
      case null { null };
    };
  };

  func isZero(b : Blob) : Bool = b.toArray().all(func x = x == 0);

  func parseMint(index : Nat, block : Value) : ?MintBlock {
    let top = switch (block) { case (#Map(m)) m; case (_) return null };
    let tx = switch (field(top, "tx")) {
      case (?#Map(m)) m;
      case (_) return null;
    };
    let btype = switch (field(top, "btype")) { case (?#Text(t)) ?t; case (_) null };
    let op = switch (field(tx, "op")) { case (?#Text(t)) ?t; case (_) null };
    if (btype != ?"1mint" and op != ?"mint") return null;
    let (owner, subaccount) = switch (field(tx, "to")) {
      case (?#Array(parts)) {
        if (parts.size() == 0) return null;
        let o = switch (parts[0]) { case (#Blob(b)) b; case (_) return null };
        let s : ?Blob = if (parts.size() > 1) {
          switch (parts[1]) { case (#Blob(b)) { if (isZero(b)) null else ?b }; case (_) null };
        } else null;
        (o, s);
      };
      case (_) return null;
    };
    let amount = switch (field(tx, "amt")) { case (?#Nat(n)) n; case (_) return null };
    let memo = switch (field(tx, "memo")) { case (?#Blob(b)) ?b; case (_) null };
    ?{ index; owner; subaccount; amount; memo };
  };

  // The newest mint blocks (at most SCAN_WINDOW blocks from the end of the log)
  // credited to {owner, subaccount}, oldest first. #err when the ledger cannot
  // be read: callers keep working from the ledger balance alone.
  public func mintsTo(ledger : BlockLedger, owner : Principal, subaccount : ?Blob) : async { #ok : [MintBlock]; #err : Text } {
    try {
      let head = await ledger.icrc3_get_blocks([{ start = 0; length = 0 }]);
      let total = head.log_length;
      let start = if (total > SCAN_WINDOW) Nat.sub(total, SCAN_WINDOW) else 0;
      let page = await ledger.icrc3_get_blocks([{ start; length = Nat.sub(total, start) }]);
      let ownerBytes = owner.toBlob();
      let wanted = switch (subaccount) {
        case (?s) { if (isZero(s)) null else ?s };
        case null null;
      };
      var out : [MintBlock] = [];
      for (b in page.blocks.values()) {
        switch (parseMint(b.id, b.block)) {
          case (?m) {
            if (m.owner == ownerBytes and m.subaccount == wanted) {
              out := out.concat([m]);
            };
          };
          case null {};
        };
      };
      #ok(out.sort(func(a, b) = Nat.compare(a.index, b.index)));
    } catch (e) {
      #err(e.message());
    };
  };

  // Ethereum transaction hash of a ckERC20 mint, read from the CBOR memo of the
  // mint block: the first 32-byte byte string (0x58 0x20 + 32 bytes). Null when
  // the memo has no such string.
  public func ethTxHash(memo : ?Blob, hex : Blob -> Text) : ?Text {
    let bytes = switch (memo) { case (?m) m.toArray(); case null return null };
    let n = bytes.size();
    var i = 0;
    while (i + 34 <= n) {
      if (bytes[i] == 0x58 and bytes[i + 1] == 0x20) {
        let hash = Array.tabulate(32, func k = bytes[i + 2 + k]).toBlob();
        return ?("0x" # hex(hash));
      };
      i += 1;
    };
    null;
  };
};
