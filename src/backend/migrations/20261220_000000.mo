// Guarantee reserve top-up by the admin: adds the empty `reserveTopUps` store
// (id = n of memo TTTI-RT-<n> -> top-up record). No other stable variable is
// read or changed; no balance, block or sale.reserved is touched.
import Map "mo:core/Map";

module {
  type PayToken = { #icp; #ckbtc; #ckusdc; #ckusdt; #cketh };
  type ReserveTopUp = {
    id : Nat;
    token : PayToken;
    amount : Nat;
    admin : Principal;
    at : Int;
    block : Nat;
  };

  type OldActor = {};
  type NewActor = { reserveTopUps : Map.Map<Nat, ReserveTopUp> };

  public func migration(_old : OldActor) : NewActor {
    { reserveTopUps = Map.empty() };
  };
};
