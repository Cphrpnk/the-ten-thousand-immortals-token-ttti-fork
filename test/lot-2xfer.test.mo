import Map "mo:core/Map";
import Principal "mo:core/Principal";
import Runtime "mo:core/Runtime";
import IcrcLib "../src/backend/lib/icrc";
import IndexLib "../src/backend/lib/index";

// Lot 2XFER. The interpreter cannot run CertifiedData.set, so blocks are not
// appended through transferFrom here; the test checks the declared block
// types and that the index decodes a "2xfer" block (and an old "1xfer" with
// a spender) for its three accounts. transferFrom writing "2xfer" with the
// unchanged "1xfer" dedup key is checked in lib/icrc.mo by review.

let owner = Principal.fromText("2vxsx-fae");
let spender = Principal.fromText("rrkah-fqaaa-aaaaa-aaaaq-cai");
let target = Principal.fromText("ryjl3-tyaaa-aaaaa-aaaba-cai");

assert IcrcLib.supportedBlockTypes().any(func(t : { block_type : Text; url : Text }) : Bool = t.block_type == "2xfer");
assert IcrcLib.supportedBlockTypes().any(func(t : { block_type : Text; url : Text }) : Bool = t.block_type == "1xfer");

let ledger : IcrcLib.Ledger = {
  balances = Map.empty();
  approvals = Map.empty();
  blocks = Map.empty();
  state = { var totalSupply = 0; var fee = 0; var nextBlockIndex = 2; legacyBlockBoundary = 0; var lastBlockHash = null };
  dedup = Map.empty();
  dedupQueue = Map.empty();
};

func acct(p : Principal) : IcrcLib.Value = #Array([#Blob(p.toBlob())]);
func block(btype : Text) : IcrcLib.Value {
  #Map([
    ("btype", #Text(btype)),
    ("ts", #Nat(1_000)),
    ("tx", #Map([("from", acct(owner)), ("to", acct(target)), ("spender", acct(spender)), ("amt", #Nat(5))])),
  ]);
};
ledger.blocks.add(0, block("1xfer"));
ledger.blocks.add(1, block("2xfer"));

let cache = IndexLib.newCache();
IndexLib.extend(ledger, cache, 100);
for (p in [owner, spender, target].values()) {
  switch (IndexLib.getAccountTransactions(ledger, cache, { account = { owner = p; subaccount = null }; start = null; max_results = 10 })) {
    case (#Ok(r)) {
      assert r.transactions.size() == 2;
      for (t in r.transactions.values()) {
        assert t.transaction.kind == "transfer";
        switch (t.transaction.transfer) {
          case (?x) assert x.spender == ?{ owner = spender; subaccount = null };
          case null Runtime.trap("transfer missing");
        };
      };
    };
    case (#Err(e)) Runtime.trap(e.message);
  };
};
