import Map "mo:core/Map";
import Dex "dex";
import Guarantee "guarantee";
import Pay "pay-token";

// LOANS-1: loans against TTTI-T held in hand, paid from the Guarantee reserve.
//
// A borrower puts TTTI-T from the wallet up as collateral and borrows reserve
// tokens, each pro rata of the liquid reserve. The debt is counted in parts
// of the reserve (debtShares k, D = k x b): it follows the reserve per TTTI-T
// at every instant and is repaid in the composition of the reserve at that
// time. Lenders engage native TTTI-T pool positions (a gesture of their own):
// the positions stay in their pools, cap the total lent (capacity K = f x
// TTTI-T of the engaged positions) and earn the interest. A pool position is
// never collateral. An engaged position leaves when other capacity takes its
// place (exit queue, first in, first out).
//
// Collateral value per TTTI-T: g = min(P, f), with P the 30-minute average of
// the consolidated TTTI-T price and f the floor (during the mint the lower of
// 10 000 USD and b; after the mint b). Borrowing up to 80 % of q x g (50 % by
// default); full liquidation at 90 % of q x g, so k <= 0.9 q at any seizure
// and the reserve per TTTI-T never falls on a loan.
//
// Interest r(U) on the whole debt, settled every hour: taken from the
// collateral in TTTI-T at the 30-minute price and earned by the engaged
// positions pro rata of their TTTI-T; credited once a day to their owners'
// DEX balances, with the pool fees.
module {
  public type PayToken = Pay.PayToken;
  public type Timestamp = Int; // ns (Time.now())

  // The single aggregated loan of a borrower. The debt is counted in parts
  // of the reserve: `debtShares` TTTI-T base units at the reserve per TTTI-T
  // b, so D = debtShares x b. It follows the reserve (its composition and its
  // value) at every instant, as if the loan were settled and borrowed again
  // continuously, at no cost; it is repaid in the composition of the reserve
  // at the time of repayment.
  public type Loan = {
    id : Nat;
    borrower : Principal;
    collateral : Nat; // TTTI-T base units held in the loan collateral account
    debtShares : Nat; // TTTI-T base units of reserve owed (k)
    openedAt : Timestamp;
    accruedAt : Timestamp; // interest settled up to this time
    // Interest below one TTTI-T base unit carried to the next settlement, in
    // USD e8 x 1e8 (independent of the TTTI-T price).
    interestCarry : Nat;
    interestPaidTtti : Nat; // cumulative TTTI-T taken from the collateral for interest
    interestPaidUsdE8 : Nat; // their USD value when taken
  };

  // A pool position engaged by its owner to lend, in whole or in part. It stays
  // in its pool. Its exit is queued when its owner withdraws it, or stops
  // lending, while the loans still need its capacity; the queue is served
  // first in, first out, part by part as other capacity takes over.
  // `exitWithdraws`: the exit takes the position out of its pool to the wallet
  // (Withdraw); false = it only stops lending and stays in its pool.
  //
  // Lending seniority: `lentLockedNs` = time lent while the position was under
  // its gel (lock), counted up to `countedAt`. It sets the interest multiplier
  // (x1 to x2 after 5 years) and is erased only when the engagement ends.
  public type Engagement = {
    positionId : Nat;
    owner : Principal;
    engagedAt : Timestamp;
    exitRequestedAt : ?Timestamp;
    exitWithdraws : Bool;
    // TTTI-T base units of the position actually lent. The position can be
    // larger; the remainder stays free in the pool.
    lentTtti : Nat;
    // TTTI-T base units released from lending and waiting for the daily
    // withdrawal to the owner's wallet. They earn no interest.
    withdrawTtti : Nat;
    lentLockedNs : Nat;
    countedAt : Timestamp;
  };

  // Interest earned by one engaged position, in TTTI-T base units. `pending`
  // sits in the loan collateral account until the daily credit to the owner's
  // DEX balance (with the position's fees).
  public type PositionInterest = {
    positionId : Nat;
    owner : Principal;
    pending : Nat;
    earnedTotal : Nat;
    paidTotal : Nat;
    lastPaidAt : ?Timestamp;
  };

  public type LoanEventKind = {
    #borrowed : { usdE8 : Nat; collateralAdded : Nat };
    #repaid : { usdE8 : Nat; collateralReturned : Nat };
    #closed : { collateralReturned : Nat };
    #liquidated : { debtUsdE8 : Nat; collateralSeized : Nat; ratioBps : Nat; priceUsdE8 : Nat; floorUsdE8 : Nat };
    #engaged : { positionId : Nat };
    #exitQueued : { positionId : Nat };
    #released : { positionId : Nat };
  };

  public type LoanEvent = {
    n : Nat;
    loanId : ?Nat;
    owner : Principal;
    at : Timestamp;
    kind : LoanEventKind;
  };

  public type LoanStore = {
    var nextLoanId : Nat;
    var nextEvent : Nat;
    loans : Map.Map<Principal, Loan>; // open loans, by borrower
    engaged : Map.Map<Nat, Engagement>; // by position id
    interest : Map.Map<Nat, PositionInterest>; // by position id
    // TTTI-T of interest owed to the reserve (a borrower's share as its own
    // lender, rounding, interest without any lender): sent to the returned
    // account with the daily credit, so it leaves the circulation.
    var reservePending : Nat;
    var reserveRetiredTotal : Nat;
    var lastTickAt : Timestamp;
    var lastPayoutAt : Timestamp;
    events : Map.Map<Nat, LoanEvent>; // by n; the oldest are dropped past MAX_EVENTS
  };

  // --- Arguments ------------------------------------------------------------

  // borrow: TTTI-T added to the collateral from the caller's wallet (ICRC-2,
  // approve addCollateral + the TTTI-T fee; quoteBorrow gives the amount) and
  // the USD amount borrowed. minNetPayoutUsdE8: slippage floor on the net
  // value received.
  public type BorrowArgs = {
    addCollateral : Nat;
    amountUsdE8 : Nat;
    minNetPayoutUsdE8 : Nat;
  };

  // --- Views ------------------------------------------------------------------

  public type TokenAmount = {
    token : PayToken;
    amount : Nat;
    valueUsdE8 : Nat;
  };

  public type LoanClosedReason = {
    #rateMissing : PayToken; // a reserve token with a balance has no usable rate
    #noCirculation; // no TTTI-T in circulation: no reserve per TTTI-T
    #noPrice; // no 30-minute TTTI-T price (no open native pool)
    #noCapacity; // no engaged pool position free to back a new loan
    #halfLent; // half of the reserve is already lent
  };

  // Public state of the loan market.
  public type LoanMarketView = {
    computedAt : Timestamp;
    mintOngoing : Bool;
    // Reserve per TTTI-T b and floor f, USD e8 per whole TTTI-T.
    reservePerTttiUsdE8 : ?Nat;
    floorUsdE8 : ?Nat;
    // P: 30-minute average of the consolidated TTTI-T price.
    priceUsdE8 : ?Nat;
    // g = min(P, f): value of one TTTI-T of collateral.
    collateralValueUsdE8 : ?Nat;
    borrowLtvBps : Nat; // 8 000
    liquidationLtvBps : Nat; // 9 000
    targetLtvBps : Nat; // 5 000: collateral taken by default
    capacityUsdE8 : Nat; // K of the engaged positions not leaving
    leavingUsdE8 : Nat; // capacity of the positions waiting for their relay
    usedUsdE8 : Nat; // sum of min(D, q x f)
    utilizationBps : Nat; // used / all engaged capacity
    rateBps : Nat; // r(U), per year
    engagedTtti : Nat;
    engagedPositions : Nat;
    exitQueue : Nat; // positions waiting for their relay
    loans : Nat;
    reserveUsdE8 : Nat; // liquid + lent
    liquidUsdE8 : Nat;
    lentUsdE8 : Nat;
    lentShareBps : Nat; // lent / reserve (at most 5 000 after a loan)
    debtShares : Nat; // sum of k
    unavailable : ?LoanClosedReason;
    nextInterestAt : Timestamp;
    nextPayoutAt : Timestamp;
    // Loan collateral account: ledger balance and what the records hold
    // (collateral + interest of the positions + reserve interest). Equal in steady state.
    collateralAccountBalance : Nat;
    collateralBooked : Nat;
  };

  public type LoanView = {
    id : Nat;
    collateral : Nat;
    debtShares : Nat;
    debtUsdE8 : Nat;
    // The tokens a full repayment takes now (composition of the reserve).
    repayAll : [TokenAmount];
    // 80 % and 90 % of q x g; null without a usable price.
    maxDebtUsdE8 : ?Nat;
    liquidationDebtUsdE8 : ?Nat;
    ratioBps : ?Nat; // D / (q x g)
    // TTTI-T price (30-minute average) at which the loan would be liquidated,
    // when the market price is the binding side of g; null otherwise.
    liquidationPriceUsdE8 : ?Nat;
    interestDueUsdE8 : Nat; // since the last settlement, not yet taken
    interestPaidTtti : Nat;
    interestPaidUsdE8 : Nat;
    rateBps : Nat;
    openedAt : Timestamp;
    accruedAt : Timestamp;
  };

  // Lending state of one pool position (for the position card).
  public type PositionLendingView = {
    positionId : Nat;
    engaged : Bool;
    engagedAt : ?Timestamp;
    ttti : Nat; // TTTI-T of the position now
    lentTtti : Nat;
    unlentTtti : Nat;
    withdrawTtti : Nat;
    capacityUsdE8 : Nat; // f x lentTtti
    // Waiting for its relay: rank in the exit queue (1 = next).
    exitRank : ?Nat;
    // The queued exit takes the position out of its pool (Withdraw); false =
    // it only stops lending.
    exitWithdraws : Bool;
    // Stored lending seniority (ns; history only) and the interest
    // multiplier, in basis points (10 000 = x1; locks were removed).
    seniorityNs : Nat;
    multiplierBps : Nat;
    pending : Nat; // interest earned, credited with the next daily credit
    earnedTotal : Nat;
  };

  // Stop lending: done now, or queued (rank 1 = next) until other lent
  // liquidity replaces the position; it stays in its pool either way.
  public type StopLendingResult = { #stopped; #queued : Nat };

  public type LendResult = {
    lentTtti : Nat;
    positionIds : [Nat];
  };

  public type LendableView = {
    poolId : Nat;
    lendableTtti : Nat;
    lentTtti : Nat;
  };

  public type MyLoanView = {
    loan : ?LoanView;
    market : LoanMarketView;
    lendable : [LendableView];
    // Largest amount the caller can borrow now with the TTTI-T of its wallet.
    maxBorrowUsdE8 : Nat;
    positions : [PositionLendingView]; // the caller's engaged positions
    events : [LoanEvent]; // newest first, at most 30
  };

  public type BorrowQuote = {
    // TTTI-T taken from the wallet: enough to reach the 50 % ratio when the
    // wallet holds it, otherwise what the wallet holds (at most 80 %).
    collateralToAdd : Nat;
    tttiFee : Nat; // TTTI-T ledger fee of the pull (approve collateralToAdd + fee)
    walletTtti : Nat;
    collateralAfter : Nat;
    debtBeforeUsdE8 : Nat;
    debtAfterUsdE8 : Nat;
    // Largest amount that can be borrowed now with the wallet's TTTI-T (80 %),
    // the capacity and the lendable liquidity, USD e8.
    maxBorrowUsdE8 : Nat;
    payouts : [Guarantee.ReservePayoutLine];
    leftAside : [Guarantee.ReserveLeftAsideLine];
    netPayoutUsdE8 : Nat;
    ratioAfterBps : Nat;
    liquidationDebtUsdE8 : Nat;
    liquidationPriceUsdE8 : ?Nat;
    rateBps : Nat; // r(U) after this loan
  };

  public type LoanPayout = {
    token : PayToken;
    amount : Nat; // gross, taken from the reserve
    netAmount : Nat; // sent to the wallet
    outcome : Dex.WalletSendOutcome;
  };

  public type BorrowResult = {
    loanId : Nat;
    collateralBlock : ?Nat;
    payouts : [LoanPayout];
    loan : LoanView;
  };

  public type RepayQuote = {
    lines : [TokenAmount]; // pulled from the wallet (approve amount + the token's fee)
    valueUsdE8 : Nat;
    collateralReturned : Nat; // TTTI-T sent back (before the TTTI-T fee)
    closes : Bool;
  };

  public type RepayLineOutcome = {
    token : PayToken;
    amount : Nat;
    // #ok: received and applied; #failed: nothing applied for this token.
    outcome : { #ok : { block : Nat }; #failed : Text };
  };

  public type RepayResult = {
    lines : [RepayLineOutcome];
    repaidUsdE8 : Nat;
    closed : Bool;
    collateralReturned : Nat; // TTTI-T sent back to the wallet (after the fee)
    collateralBlock : ?Nat;
    loan : ?LoanView;
  };

  public type LoanError = {
    #anonymous;
    #acknowledgementRequired;
    #salesPaused;
    #dexPaused;
    #operationInProgress;
    #amountTooSmall;
    #noLoan;
    #closed : LoanClosedReason;
    #exceedsCollateralLimit : { maxBorrowUsdE8 : Nat };
    #exceedsCapacity : { availableUsdE8 : Nat };
    #exceedsLendableLiquidity : { availableUsdE8 : Nat };
    #slippage : { expectedPayoutUsdE8 : Nat; payoutUsdE8 : Nat };
    #payoutBelowLedgerFees;
    #tttiBalanceInsufficient : { balance : Nat; required : Nat };
    #allowanceInsufficient : { allowance : Nat; required : Nat };
    #pullFailed : Text;
    #rateNotFresh : { token : PayToken; detail : Text };
    #positionNotFound;
    #notPositionOwner;
    #notTttiPool;
    #alreadyEngaged;
    #notEngaged;
    #nothingToLend;
    // Stopping lending waits for the end of the position's gel.
    #lendingLocked : { unlockAt : Timestamp };
    #transferFailed : Text;
  };

  public let MAX_EVENTS : Nat = 2_000;
};
