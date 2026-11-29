import CorePrincipal "mo:core/Principal";
import Stripe "mo:caffeineai-stripe/stripe";
import BaseMap "mo:base/OrderedMap";
import BaseNat "mo:base/Nat";
import BaseText "mo:base/Text";

// Genesis migration for fresh deployments.
//
// 00000001_000000.mo was written for a canister converted from the original
// single-file actor, so its `OldActor` is that pre-conversion stable shape. On a
// fresh install there is no such state to read, and the chain would trap with
// "field `accessControlState` expected but not found in state".
//
// This file seeds those legacy fields with empty values so the rest of the
// chain can replay from `{}`. It is prepended to the chain: replayed on every
// fresh install, and skipped by canisters that already ran it.
//
// The type definitions mirror the `OldActor` in 00000001_000000.mo and must be
// kept in sync with it.

module {
  type OldTransaction = {
    from : CorePrincipal.Principal;
    to : CorePrincipal.Principal;
    amount : Nat;
    fee : Nat;
    timestamp : Nat64;
  };

  type OldOrderStatus = {
    #pending;
    #completed;
    #failed;
  };

  type OldPurchaseOrder = {
    buyer : CorePrincipal.Principal;
    amount : Nat;
    status : OldOrderStatus;
    sessionId : Text;
    timestamp : Nat64;
  };

  type OldUserProfile = {
    name : Text;
  };

  type OldUserRole = {
    #admin;
    #user;
    #guest;
  };

  type OldAccessControlState = {
    var adminAssigned : Bool;
    var userRoles : BaseMap.Map<CorePrincipal.Principal, OldUserRole>;
  };

  type OldActor = {
    var balances : BaseMap.Map<CorePrincipal.Principal, Nat>;
    var transactions : BaseMap.Map<Nat, OldTransaction>;
    var totalSupply : Nat;
    var transactionCount : Nat;
    var purchaseOrders : BaseMap.Map<Text, OldPurchaseOrder>;
    var stripeConfig : ?Stripe.StripeConfiguration;
    var accessControlState : OldAccessControlState;
    var userProfiles : BaseMap.Map<CorePrincipal.Principal, OldUserProfile>;
    var decimals : Nat;
    var maxSupply : Nat;
    var tokenName : Text;
    var tokenSymbol : Text;
  };

  public func migration(_ : {}) : OldActor {
    let principalMap = BaseMap.Make(CorePrincipal.compare);
    let natMap = BaseMap.Make(BaseNat.compare);
    let textMap = BaseMap.Make(BaseText.compare);

    {
      var balances = principalMap.empty();
      var transactions = natMap.empty();
      var totalSupply = 0;
      var transactionCount = 0;
      var purchaseOrders = textMap.empty();
      var stripeConfig = null;
      var accessControlState = {
        var adminAssigned = false;
        var userRoles = principalMap.empty();
      };
      var userProfiles = principalMap.empty();
      var decimals = 0;
      var maxSupply = 0;
      var tokenName = "";
      var tokenSymbol = "";
    };
  };
};
