import Result "mo:core/Result";
import Time "mo:core/Time";
import LoansLib "../lib/loans";
import Types "../types/loans";

// LOANS-1 endpoints: borrowing against TTTI-T held in hand (collateral taken
// from the wallet, payout in the reserve tokens to the wallet), repayment from
// the wallet, and lending by engaging a native pool position. Leaving goes
// through the usual withdrawal of the position (exit queue when the loans
// still need it). The rules are in lib/loans.mo and types/loans.mo.
mixin (loanContext : LoansLib.LoanContext) {
  // Public: the loan market now (floor, 30-minute price, capacity, use, rate,
  // lent and liquid parts of the reserve, why borrowing is closed if it is).
  public query func getLoanMarket() : async Types.LoanMarketView {
    LoansLib.marketView(loanContext, LoansLib.market(loanContext, Time.now()));
  };

  // The caller's loan (if any), the market, the most the caller can borrow
  // now, the caller's engaged positions and the caller's last 30 loan events.
  public shared query ({ caller }) func getMyLoan() : async Types.MyLoanView {
    LoansLib.myView(loanContext, caller, Time.now());
  };

  // Preview of borrowing amountUsdE8: the collateral to take from the wallet
  // (enough for a 50 % ratio when the wallet holds it), the payout per reserve
  // token (gross owed, net received), the ratio, the liquidation price and the
  // rate after. Same refusals as borrow.
  public shared query ({ caller }) func quoteBorrow(amountUsdE8 : Nat) : async Result.Result<Types.BorrowQuote, Types.LoanError> {
    LoansLib.quoteBorrow(loanContext, caller, amountUsdE8, Time.now());
  };

  // Adds args.addCollateral TTTI-T from the caller's wallet (approve
  // addCollateral + the TTTI-T fee to this canister first) and borrows
  // args.amountUsdE8, paid to the caller's wallet in the reserve tokens pro
  // rata, each ledger fee taken from its amount. Refused with #slippage when
  // the net value received is below args.minNetPayoutUsdE8.
  public shared ({ caller }) func borrow(args : Types.BorrowArgs) : async Result.Result<Types.BorrowResult, Types.LoanError> {
    await LoansLib.borrow(loanContext, caller, args);
  };

  // Preview of repaying fractionE6 (1 000 000 = all): the tokens pulled from
  // the wallet and the collateral that comes back.
  public shared query ({ caller }) func quoteRepay(fractionE6 : Nat) : async Result.Result<Types.RepayQuote, Types.LoanError> {
    LoansLib.quoteRepay(loanContext, caller, fractionE6, Time.now());
  };

  // Repays fractionE6 (1 000 000 = all) of the debt from the caller's wallet
  // (approve each token of quoteRepay + its ledger fee to this canister first,
  // with a small margin for the rate read). The collateral beyond a 50 % ratio
  // comes back to the wallet; all of it when nothing is owed any more.
  public shared ({ caller }) func repayLoan(fractionE6 : Nat) : async Result.Result<Types.RepayResult, Types.LoanError> {
    await LoansLib.repay(loanContext, caller, fractionE6);
  };

  // Engages one of the caller's native TTTI-T pool positions to lend (or keeps
  // it lending when its exit was waiting for a relay).
  public shared ({ caller }) func engageLendingPosition(positionId : Nat) : async Result.Result<Types.PositionLendingView, Types.LoanError> {
    LoansLib.engage(loanContext, caller, positionId, Time.now());
  };

  // Stops lending one of the caller's engaged positions whose gel is over; it
  // stays in its pool. Done now, or queued until other lent liquidity
  // replaces it.
  public shared ({ caller }) func stopLending(positionId : Nat) : async Result.Result<Types.StopLendingResult, Types.LoanError> {
    LoansLib.stopLending(loanContext, caller, positionId, Time.now());
  };

  // Lends a fraction (1 000 000 = all) of the caller's free native TTTI-T
  // positions. Positions are engaged whole, in id order, until covered.
  public shared ({ caller }) func lendLiquidity(poolId : ?Nat, fractionE6 : Nat) : async Result.Result<Types.LendResult, Types.LoanError> {
    LoansLib.lendLiquidity(loanContext, caller, poolId, fractionE6, Time.now());
  };
};
