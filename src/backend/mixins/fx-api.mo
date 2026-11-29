import Result "mo:core/Result";
import Runtime "mo:core/Runtime";
import OutCall "mo:caffeineai-http-outcalls/outcall";
import AccessControl "mo:caffeineai-authorization/access-control";
import Fx "../types/fx";
import FxLib "../lib/fx";

// `transform` is the actor-level query declared in main.mo.
mixin (
  fxStore : Fx.FxStore,
  accessControlState : AccessControl.AccessControlState,
  transform : OutCall.Transform,
) {
  // Stored ECB rates for the 12 supported currencies. Public; never performs an outcall.
  public query func getFxRates() : async Fx.FxRatesView {
    FxLib.view(fxStore);
  };

  // Admin-only immediate read of the ECB file.
  public shared ({ caller }) func refreshFxRates() : async Result.Result<Fx.FxRatesView, Text> {
    if (not AccessControl.isAdmin(accessControlState, caller)) {
      Runtime.trap("Unauthorized: only admins can refresh the exchange rates");
    };
    await FxLib.refresh(fxStore, transform);
  };
};
