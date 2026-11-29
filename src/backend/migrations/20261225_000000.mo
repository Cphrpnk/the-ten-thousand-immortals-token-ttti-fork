// LOANS-1: adds the empty `loans` store (open loans by borrower, engaged pool
// positions and their exit queue, interest of the positions, reserve interest,
// tick and payout times, events) and widens the wallet payout source with #loan (the reserve tokens
// of a loan sent to the borrower's wallet). The existing wallet payouts are
// copied as they are; no balance, block or sale.reserved is touched.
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

  type OldWalletPayoutSource = {
    #liquidity : { poolId : Nat; positionId : Nat };
    #mintRefund : { mintId : Nat };
    #auctionReturn : { bidId : Nat };
    #balanceSweep;
  };
  type NewWalletPayoutSource = {
    #liquidity : { poolId : Nat; positionId : Nat };
    #mintRefund : { mintId : Nat };
    #auctionReturn : { bidId : Nat };
    #balanceSweep;
    #loan : { loanId : Nat };
  };
  type OldWalletPayout = {
    n : Nat;
    owner : Principal;
    token : DexToken;
    amount : Nat;
    carryIncluded : Nat;
    reserved : Bool;
    source : OldWalletPayoutSource;
    createdAt : Int;
    attempt : DexTransferAttempt;
    status : DexTransferStatus;
  };
  type NewWalletPayout = {
    n : Nat;
    owner : Principal;
    token : DexToken;
    amount : Nat;
    carryIncluded : Nat;
    reserved : Bool;
    source : NewWalletPayoutSource;
    createdAt : Int;
    attempt : DexTransferAttempt;
    status : DexTransferStatus;
  };
  type WalletCarry = { owner : Principal; token : DexToken; amount : Nat; updatedAt : Int };
  type OldWalletPayoutStore = {
    payouts : Map.Map<Nat, OldWalletPayout>;
    carries : Map.Map<Text, WalletCarry>;
    var balanceSweepAt : ?Int;
  };
  type NewWalletPayoutStore = {
    payouts : Map.Map<Nat, NewWalletPayout>;
    carries : Map.Map<Text, WalletCarry>;
    var balanceSweepAt : ?Int;
  };

  type Loan = {
    id : Nat;
    borrower : Principal;
    collateral : Nat;
    debtShares : Nat;
    openedAt : Int;
    accruedAt : Int;
    interestCarry : Nat;
    interestPaidTtti : Nat;
    interestPaidUsdE8 : Nat;
  };
  type Engagement = {
    positionId : Nat;
    owner : Principal;
    engagedAt : Int;
    exitRequestedAt : ?Int;
    exitWithdraws : Bool;
    lentLockedNs : Nat;
    countedAt : Int;
  };
  type PositionInterest = {
    positionId : Nat;
    owner : Principal;
    pending : Nat;
    earnedTotal : Nat;
    paidTotal : Nat;
    lastPaidAt : ?Int;
  };
  type LoanEventKind = {
    #borrowed : { usdE8 : Nat; collateralAdded : Nat };
    #repaid : { usdE8 : Nat; collateralReturned : Nat };
    #closed : { collateralReturned : Nat };
    #liquidated : { debtUsdE8 : Nat; collateralSeized : Nat; ratioBps : Nat; priceUsdE8 : Nat; floorUsdE8 : Nat };
    #engaged : { positionId : Nat };
    #exitQueued : { positionId : Nat };
    #released : { positionId : Nat };
  };
  type LoanEvent = { n : Nat; loanId : ?Nat; owner : Principal; at : Int; kind : LoanEventKind };
  type LoanStore = {
    var nextLoanId : Nat;
    var nextEvent : Nat;
    loans : Map.Map<Principal, Loan>;
    engaged : Map.Map<Nat, Engagement>;
    interest : Map.Map<Nat, PositionInterest>;
    var reservePending : Nat;
    var reserveRetiredTotal : Nat;
    var lastTickAt : Int;
    var lastPayoutAt : Int;
    events : Map.Map<Nat, LoanEvent>;
  };

  type OldActor = { walletPayouts : OldWalletPayoutStore };
  type NewActor = { walletPayouts : NewWalletPayoutStore; loans : LoanStore };

  public func migration(old : OldActor) : NewActor {
    let w = old.walletPayouts;
    {
      walletPayouts = {
        payouts = Map.map<Nat, OldWalletPayout, NewWalletPayout>(w.payouts, func(_ : Nat, p : OldWalletPayout) : NewWalletPayout = p);
        carries = w.carries;
        var balanceSweepAt = w.balanceSweepAt;
      };
      loans = {
        var nextLoanId = 1;
        var nextEvent = 1;
        loans = Map.empty();
        engaged = Map.empty();
        interest = Map.empty();
        var reservePending = 0;
        var reserveRetiredTotal = 0;
        var lastTickAt = 0;
        var lastPayoutAt = 0;
        events = Map.empty();
      };
    };
  };
};
