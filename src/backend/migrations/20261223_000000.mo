// Persisted ledger index: adds the `ixCache` store (per-account block ids and
// the indexing cursor), until now transient and rebuilt from block 0 after
// every upgrade. Starts empty; from now on an upgrade indexes only the blocks
// written since. No other stable variable is changed; no balance, block or
// sale.reserved is touched.
import Map "mo:core/Map";
import List "mo:core/List";

module {
  type IndexCache = {
    var cursor : Nat;
    accounts : Map.Map<Principal, Map.Map<Blob, List.List<Nat>>>;
  };

  type OldActor = {};
  type NewActor = { ixCache : IndexCache };

  public func migration(_old : OldActor) : NewActor {
    { ixCache = { var cursor = 0; accounts = Map.empty() } };
  };
};
