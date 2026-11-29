import RetryTypes "../types/retry";
import GuaranteeTypes "../types/guarantee";
import RetryLib "retry";
import BtcDepositLib "btc-deposit";
import Erc20DepositLib "erc20-deposit";
import LiquidityMintLib "liquidity-mint";
import GuaranteeLib "guarantee";
import ProtocolFeesLib "protocol-fees";
import RouterLib "router";
import SettlementLib "settlement";
import DexSweepLib "dex-sweep";

// "To review" dispatch, shared by the admin API (mixins/transfer-review-api)
// and the automatic review (lib/review-auto). Each function routes a kind to
// the library that owns the transfer; the rules of each kind are unchanged.
module {
  public type ReviewContext = {
    transferContext : RetryLib.TransferContext;
    btcDeposits : BtcDepositLib.BtcDepositStore;
    erc20Deposits : Erc20DepositLib.Erc20DepositStore;
    redemptions : GuaranteeTypes.RedemptionStore;
    dexContext : RetryLib.DexContext;
    protocolFeeContext : ProtocolFeesLib.ProtocolFeeContext;
    routerContext : RouterLib.RouterContext;
    settlementContext : SettlementLib.SettlementContext;
    sweepContext : DexSweepLib.SweepContext;
    mintContext : LiquidityMintLib.MintContext;
  };

  // Every row under review, all kinds.
  public func rows(ctx : ReviewContext) : [RetryTypes.TransferReview] {
    RetryLib.toReview(ctx.transferContext).concat(BtcDepositLib.btcReview(ctx.btcDeposits, ctx.transferContext)).concat(Erc20DepositLib.erc20Review(ctx.erc20Deposits)).concat(GuaranteeLib.reviewRows(ctx.redemptions)).concat(RetryLib.dexToReview(ctx.dexContext)).concat(ProtocolFeesLib.toReview(ctx.protocolFeeContext)).concat(RouterLib.toReview(ctx.routerContext)).concat(SettlementLib.toReview(ctx.settlementContext)).concat(DexSweepLib.toReview(ctx.sweepContext));
  };

  // The transfer arrived in `block` (see the admin API for each kind).
  public func arrived(ctx : ReviewContext, kind : RetryTypes.TransferKind, purchaseId : Nat, block : Nat) : async RetryTypes.ReviewResult {
    switch (kind) {
      case (#BR or #BC or #BM) { BtcDepositLib.markBtcArrived(ctx.btcDeposits, ctx.mintContext, ctx.transferContext, kind, purchaseId, block) };
      case (#ER) { Erc20DepositLib.markErc20Arrived(ctx.erc20Deposits, kind, purchaseId, block) };
      case (#GR) { GuaranteeLib.markArrived(ctx.redemptions, ctx.dexContext.balances, ctx.transferContext.canister, purchaseId, block) };
      case (#DD or #DW or #DQ or #LQ or #WP) { RetryLib.markDexArrived(ctx.dexContext, kind, purchaseId, block) };
      case (#DC or #DL or #MF) { ProtocolFeesLib.markArrived(ctx.protocolFeeContext, kind, purchaseId, block) };
      case (#IR) { await RouterLib.markArrived(ctx.routerContext, purchaseId, block) };
      case (#ST) { SettlementLib.markArrived(ctx.settlementContext, purchaseId, block) };
      case (#SW or #CS) { DexSweepLib.markArrived(ctx.sweepContext, kind, purchaseId, block) };
      case (_) { RetryLib.markArrived(ctx.transferContext, kind, purchaseId, block) };
    };
  };

  // The transfer did not arrive (see the admin API for each kind).
  public func notArrived(ctx : ReviewContext, kind : RetryTypes.TransferKind, purchaseId : Nat) : async RetryTypes.ReviewResult {
    switch (kind) {
      case (#BR or #BC or #BM) { BtcDepositLib.markBtcNotArrived(ctx.btcDeposits, ctx.transferContext, kind, purchaseId) };
      case (#ER) { Erc20DepositLib.markErc20NotArrived(ctx.erc20Deposits, ctx.transferContext, kind, purchaseId) };
      case (#GR) { GuaranteeLib.markNotArrived(ctx.redemptions, purchaseId) };
      case (#DD or #DW or #DQ or #LQ or #WP) { RetryLib.markDexNotArrived(ctx.dexContext, kind, purchaseId) };
      case (#DC or #DL or #MF) { ProtocolFeesLib.markNotArrived(ctx.protocolFeeContext, kind, purchaseId) };
      case (#IR) { await RouterLib.markNotArrived(ctx.routerContext, purchaseId) };
      case (#ST) { SettlementLib.markNotArrived(ctx.settlementContext, purchaseId) };
      case (#SW or #CS) { DexSweepLib.markNotArrived(ctx.sweepContext, kind, purchaseId) };
      case (_) { RetryLib.markNotArrived(ctx.transferContext, kind, purchaseId) };
    };
  };

  // Refunded by hand in `block` (#RF, #PC, #BM only).
  public func refunded(ctx : ReviewContext, kind : RetryTypes.TransferKind, purchaseId : Nat, block : Nat) : RetryTypes.ReviewResult {
    switch (kind) {
      case (#BR or #BC or #BM) { BtcDepositLib.markBtcRefunded(ctx.btcDeposits, ctx.transferContext, kind, purchaseId, block) };
      case (#RF) {
        let result = RetryLib.markRefunded(ctx.transferContext, kind, purchaseId, block);
        // The same BTC cost may also be listed as a BM cost to refund.
        if (result == #ok) ignore BtcDepositLib.costRefunded(ctx.btcDeposits, purchaseId, block);
        result;
      };
      case (#ER or #DC or #DL or #MF or #IR or #ST or #SW or #LQ or #CS or #WP) { #err(#notApplicable) };
      case (_) { RetryLib.markRefunded(ctx.transferContext, kind, purchaseId, block) };
    };
  };
};
