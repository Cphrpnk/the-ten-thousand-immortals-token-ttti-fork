// Partial lending: engagements gain `lentTtti` and `withdrawTtti`. Existing
// engagements were whole-position; their lent amount is reset to zero here
// because the DEX store is not available in the migration. Owners can
// re-engage them.
import Map "mo:core/Map";

module {
  type OldEngagement = {
    positionId : Nat;
    owner : Principal;
    engagedAt : Int;
    exitRequestedAt : ?Int;
    exitWithdraws : Bool;
    lentLockedNs : Nat;
    countedAt : Int;
  };

  type NewEngagement = {
    positionId : Nat;
    owner : Principal;
    engagedAt : Int;
    exitRequestedAt : ?Int;
    exitWithdraws : Bool;
    lentTtti : Nat;
    withdrawTtti : Nat;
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

  type OldLoanStore = {
    var nextLoanId : Nat;
    var nextEvent : Nat;
    loans : Map.Map<Principal, Loan>;
    engaged : Map.Map<Nat, OldEngagement>;
    interest : Map.Map<Nat, PositionInterest>;
    var reservePending : Nat;
    var reserveRetiredTotal : Nat;
    var lastTickAt : Int;
    var lastPayoutAt : Int;
    events : Map.Map<Nat, LoanEvent>;
  };
  type NewLoanStore = {
    var nextLoanId : Nat;
    var nextEvent : Nat;
    loans : Map.Map<Principal, Loan>;
    engaged : Map.Map<Nat, NewEngagement>;
    interest : Map.Map<Nat, PositionInterest>;
    var reservePending : Nat;
    var reserveRetiredTotal : Nat;
    var lastTickAt : Int;
    var lastPayoutAt : Int;
    events : Map.Map<Nat, LoanEvent>;
  };

  type OldActor = { loans : OldLoanStore };
  type NewActor = { loans : NewLoanStore };

  public func migration(old : OldActor) : NewActor {
    let engaged = Map.map<Nat, OldEngagement, NewEngagement>(
      old.loans.engaged,
      func(_ : Nat, e : OldEngagement) : NewEngagement = {
        positionId = e.positionId;
        owner = e.owner;
        engagedAt = e.engagedAt;
        exitRequestedAt = e.exitRequestedAt;
        exitWithdraws = e.exitWithdraws;
        lentTtti = 0;
        withdrawTtti = 0;
        lentLockedNs = e.lentLockedNs;
        countedAt = e.countedAt;
      },
    );
    {
      loans = {
        var nextLoanId = old.loans.nextLoanId;
        var nextEvent = old.loans.nextEvent;
        loans = old.loans.loans;
        engaged;
        interest = old.loans.interest;
        var reservePending = old.loans.reservePending;
        var reserveRetiredTotal = old.loans.reserveRetiredTotal;
        var lastTickAt = old.loans.lastTickAt;
        var lastPayoutAt = old.loans.lastPayoutAt;
        events = old.loans.events;
      };
    };
  };
};
