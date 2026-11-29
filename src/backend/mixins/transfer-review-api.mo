import Result "mo:core/Result";
import Runtime "mo:core/Runtime";
import AccessControl "mo:caffeineai-authorization/access-control";
import RetryTypes "../types/retry";
import GuaranteeTypes "../types/guarantee";
import RetryLib "../lib/retry";
import BtcDepositLib "../lib/btc-deposit";
import Erc20DepositLib "../lib/erc20-deposit";
import LiquidityMintLib "../lib/liquidity-mint";
import GuaranteeLib "../lib/guarantee";
import IcrcLib "../lib/icrc";
import ProtocolFeesLib "../lib/protocol-fees";
import RouterLib "../lib/router";
import SettlementLib "../lib/settlement";
import DexSweepLib "../lib/dex-sweep";
import AdminHistoryLib "../lib/admin-history";
import HistoryTypes "../types/admin-history";
import TransferReviewLib "../lib/transfer-review";
import ReviewAutoLib "../lib/review-auto";

// Admin review ("To review") of forwards (FW), reserve shares (SH) and
// purchase refunds (RF), USDT / USDC refunds from Ethereum (ER) whose outcome is unknown after 23 h, payments to
// refund (PC), BTC refunds (BR) and BTC cost sends to the treasury (BC) under
// review, BTC costs of delivery-and-refund failures to refund by hand (BM),
// and guarantee redemption payouts (GR) under review.
mixin (
  transferContext : RetryLib.TransferContext,
  btcDeposits : BtcDepositLib.BtcDepositStore,
  // USDT / USDC from Ethereum: ER refunds under review.
  erc20Deposits : Erc20DepositLib.Erc20DepositStore,
  accessControlState : AccessControl.AccessControlState,
  redemptions : GuaranteeTypes.RedemptionStore,
  ledger : IcrcLib.Ledger,
  dexContext : RetryLib.DexContext,
  // DEX lot 4: DC sends and DL claims (`purchaseId` = n). Mint revenue
  // correction: MF mint-fee claims (`purchaseId` = n); OW owner sends
  // (`purchaseId` = owner send id) and SR reserve top-up (attempt n) go
  // through RetryLib.
  protocolFeeContext : ProtocolFeesLib.ProtocolFeeContext,
  // DEX lot 5: IR ICPSwap route transfers (`purchaseId` = routed swap id).
  routerContext : RouterLib.RouterContext,
  // Mint revenue routing: ST fee-account moves (`purchaseId` = n); revenue
  // and settlement owner sends are OW rows.
  settlementContext : SettlementLib.SettlementContext,
  // DEX-1: SW sweep transfers (`purchaseId` = n) and CS custody surplus rows
  // (`purchaseId` = token index in DexLib.DEX_TOKENS).
  sweepContext : DexSweepLib.SweepContext,
  // PTM-1: a BC cost send that arrived credits the DEX custody balance.
  mintContext : LiquidityMintLib.MintContext,
  // REVUE-AUTO: the same stores as above, for the shared dispatch, and the
  // last automatic check of each row.
  reviewContext : TransferReviewLib.ReviewContext,
  reviewChecks : ReviewAutoLib.CheckStore,
  reviewRunning : ReviewAutoLib.Running,
) {
  func allReviewRows() : [RetryTypes.TransferReview] {
    TransferReviewLib.rows(reviewContext);
  };

  func requireReviewAdmin(caller : Principal) {
    if (not AccessControl.isAdmin(accessControlState, caller)) {
      Runtime.trap("Unauthorized: only admins can review transfers");
    };
  };

  // REVUE-AUTO: true when the row is reviewed automatically (no admin action).
  func automated(kind : RetryTypes.TransferKind, purchaseId : Nat) : Bool {
    // #IR: always automatic (ledger proof for the IR transfer, guarded
    // ICPSwap recovery afterwards).
    if (kind == #IR) return true;
    switch (allReviewRows().find(func(r : RetryTypes.TransferReview) : Bool = r.kind == kind and r.purchaseId == purchaseId)) {
      case (?row) switch (ReviewAutoLib.targetOf(row)) { case (#ok(_)) true; case (#manual(_)) false };
      case null ReviewAutoLib.isAutomatic(kind);
    };
  };

  // Admin only, read-only: the last automatic check of each row under review
  // (verdict, time, and the result of the rule applied when there was one).
  public query ({ caller }) func listReviewChecks() : async [ReviewAutoLib.Check] {
    requireReviewAdmin(caller);
    reviewChecks.values().toArray();
  };

  // Admin only: runs the automatic check of one row now. The verdict comes
  // only from the paying ledger's history (see lib/review-auto); the admin
  // chooses nothing. #notFound when the row is not under review.
  public shared ({ caller }) func checkTransferUnderReview(kind : RetryTypes.TransferKind, purchaseId : Nat) : async Result.Result<ReviewAutoLib.Check, RetryTypes.ReviewError> {
    if (not AccessControl.isAdmin(accessControlState, caller)) {
      return #err(#notAdmin);
    };
    switch (allReviewRows().find(func(r : RetryTypes.TransferReview) : Bool = r.kind == kind and r.purchaseId == purchaseId)) {
      case (?row) #ok(await ReviewAutoLib.checkRow(reviewContext, reviewChecks, reviewRunning, row));
      case null #err(#notFound);
    };
  };

  // Admin only: every FW, SH, RF transfer needing review, every payment to
  // refund, every BR / BC send under review, every BM cost to refund and
  // every GR redemption payout to check, plus DEX DD / DW / DQ rows to review.
  public query ({ caller }) func listTransfersToReview() : async [RetryTypes.TransferReview] {
    if (not AccessControl.isAdmin(accessControlState, caller)) {
      Runtime.trap("Unauthorized: only admins can review transfers");
    };
    allReviewRows();
  };

  // Admin only: the same list filtered by kinds (empty = all) and token.
  public query ({ caller }) func listTransfersToReviewFiltered(filter : HistoryTypes.ReviewFilter) : async [RetryTypes.TransferReview] {
    if (not AccessControl.isAdmin(accessControlState, caller)) {
      Runtime.trap("Unauthorized: only admins can review transfers");
    };
    AdminHistoryLib.filterReview(allReviewRows(), filter);
  };

  // Admin only, only on a #FW / #SH / #RF / #BR / #BC / #GR transfer needing
  // review: it arrived in `block` (#RF sets the purchase #refunded; #GR
  // completes the redemption payout).
  // #SW: the sweep transfer reached custody (#CS surplus rows -> #notApplicable).
  // #DD credits the DEX balance; #DW is the final debit; #DQ sets the request
  // refunded. #PC / #BM -> #notApplicable.
  public shared ({ caller }) func markTransferArrived(kind : RetryTypes.TransferKind, purchaseId : Nat, block : Nat) : async RetryTypes.ReviewResult {
    if (not AccessControl.isAdmin(accessControlState, caller)) {
      return #err(#notAdmin);
    };
    // REVUE-AUTO: rows reviewed from the ledger history take no admin verdict.
    if (automated(kind, purchaseId)) return #err(#automated);
    await TransferReviewLib.arrived(reviewContext, kind, purchaseId, block);
  };

  // Admin only, only on an item under review. #FW / #SH / #RF / #BR: it did
  // not arrive; opens a new attempt that the timer sends. #BC: nothing was
  // moved; the cost send and its payment to refund are removed and the
  // deposit is converted again by the timer. #PC (`purchaseId` = trace
  // number n): the payment never happened; it is removed from the list. #GR
  // (`purchaseId` = redemption id): the attempt is marked failed and renewed. #DD: nothing credited; #DW: the balance is given
  // back; #DQ (`purchaseId` = request id): new attempt sent by the timer. #SW:
  // the transfer is closed as failed and a later sweep run moves the balance
  // again. #CS -> #notApplicable.
  // #BM -> #notApplicable.
  public shared ({ caller }) func markTransferNotArrived(kind : RetryTypes.TransferKind, purchaseId : Nat) : async RetryTypes.ReviewResult {
    if (not AccessControl.isAdmin(accessControlState, caller)) {
      return #err(#notAdmin);
    };
    // REVUE-AUTO: no admin button opens a new payment for an automated row.
    if (automated(kind, purchaseId)) return #err(#automated);
    await TransferReviewLib.notArrived(reviewContext, kind, purchaseId);
  };

  // Admin only, only on a #RF refund under review (`purchaseId` = conversion
  // id), a #PC payment to refund (`purchaseId` = trace number n) or a #BM
  // cost to refund (`purchaseId` = conversion id): refunded by hand in
  // `block`. #RF sets the purchase #refunded; #BM records the block on the
  // deposit entry; all remove the item. #FW / #SH / #BR / #BC / #GR ->
  // #notApplicable.
  public shared ({ caller }) func markRefundedManually(kind : RetryTypes.TransferKind, purchaseId : Nat, block : Nat) : async RetryTypes.ReviewResult {
    if (not AccessControl.isAdmin(accessControlState, caller)) {
      return #err(#notAdmin);
    };
    TransferReviewLib.refunded(reviewContext, kind, purchaseId, block);
  };
};
