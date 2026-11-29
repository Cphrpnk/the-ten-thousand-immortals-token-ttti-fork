// Automatic wallet payouts (WP): adds the `walletPayouts` store (payouts keyed
// by number, per-owner per-token carries below the ledger fee, and the date of
// the one-time send of the available DEX balances). Starts empty; no other
// stable variable is changed; no balance, block or sale.reserved is touched.
import Map "mo:core/Map";

module {
  type DexToken = { #tttiT; #icp; #ckbtc; #ckusdc; #ckusdt; #cketh };
  type Account = { owner : Principal; subaccount : ?Blob };
  type AttemptOutcome = { #pending; #unknown; #failed : Text; #succeeded : Nat };
  type DexTransferRequest = {
    token : DexToken;
    from : Account;
    to : Account;
    amount : Nat;
    fee : ?Nat;
  };
  type DexTransferAttempt = {
    n : Nat;
    attempt : Nat;
    memo : Blob;
    created_at_time : Nat64;
    request : DexTransferRequest;
    sends : Nat;
    lastError : ?Text;
    outcome : AttemptOutcome;
  };
  type DexTransferStatus = { #inProgress; #needsReview; #completed : Nat; #failed : Text };
  type WalletPayoutSource = {
    #liquidity : { poolId : Nat; positionId : Nat };
    #mintRefund : { mintId : Nat };
    #auctionReturn : { bidId : Nat };
    #balanceSweep;
  };
  type WalletPayout = {
    n : Nat;
    owner : Principal;
    token : DexToken;
    amount : Nat;
    carryIncluded : Nat;
    reserved : Bool;
    source : WalletPayoutSource;
    createdAt : Int;
    attempt : DexTransferAttempt;
    status : DexTransferStatus;
  };
  type WalletCarry = { owner : Principal; token : DexToken; amount : Nat; updatedAt : Int };
  type WalletPayoutStore = {
    payouts : Map.Map<Nat, WalletPayout>;
    carries : Map.Map<Text, WalletCarry>;
    var balanceSweepAt : ?Int;
  };

  type OldActor = {};
  type NewActor = { walletPayouts : WalletPayoutStore };

  public func migration(_old : OldActor) : NewActor {
    { walletPayouts = { payouts = Map.empty(); carries = Map.empty(); var balanceSweepAt = null } };
  };
};
