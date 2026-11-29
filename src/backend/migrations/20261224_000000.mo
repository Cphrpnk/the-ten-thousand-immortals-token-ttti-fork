// ORACLE-JIT: adds the empty `rateUses` store, the record of the rates used to
// move funds (mints, redemption legs, auction settlements): the rate, its feed
// and reading time, the control of the other source and the gap between the
// two. No other stable variable is read or changed; no balance, block or
// sale.reserved is touched.
import Map "mo:core/Map";

module {
  type PayToken = { #icp; #ckbtc; #ckusdc; #ckusdt; #cketh };
  type PriceSource = { #none; #coinbase; #coingecko };
  type FreshRate = {
    token : PayToken;
    usdE8 : Nat;
    source : PriceSource;
    readAt : Int;
    controlSource : PriceSource;
    controlUsdE8 : Nat;
    controlReadAt : Int;
    differenceBps : Nat;
  };
  type RateUseKind = { #mint; #redemption; #auctionSettlement };
  type RateUse = {
    n : Nat;
    kind : RateUseKind;
    ref : Nat;
    rate : FreshRate;
    usedAt : Int;
  };
  type RateUseStore = {
    var next : Nat;
    uses : Map.Map<Nat, RateUse>;
  };

  type OldActor = {};
  type NewActor = { rateUses : RateUseStore };

  public func migration(_old : OldActor) : NewActor {
    { rateUses = { var next = 1; uses = Map.empty() } };
  };
};
