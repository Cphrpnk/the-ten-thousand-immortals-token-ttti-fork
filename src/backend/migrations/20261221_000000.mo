// Coverage index of the Guarantee reserve: adds the `reserveEntryRates` store
// (token key "icp", "ckbtc", "cketh", "ckusdc", "ckusdt" -> average entry rate
// in USD e8 per whole token of the units held in the reserve). No other stable
// variable is changed; no balance, block or sale.reserved is touched.
// Starts empty; the actor seeds the starting averages at its first start from
// the stored mints and auction settlements (weighted average; admin top-ups
// count at it), or the first usable current rate (main.mo
// seedReserveEntryRates). Reading those stores here would require re-declaring
// their full types; the seeding is the same computation, without rewriting them.
import Map "mo:core/Map";

module {
  type OldActor = {};
  type NewActor = { reserveEntryRates : Map.Map<Text, Nat> };

  public func migration(_old : OldActor) : NewActor {
    { reserveEntryRates = Map.empty() };
  };
};
