import Runtime "mo:core/Runtime";
import Time "mo:core/Time";
import Principal "mo:core/Principal";
import AccessControl "mo:caffeineai-authorization/access-control";
import Types "../types/protocol-fees";
import ProtocolFeesLib "../lib/protocol-fees";
import MintFeeTypes "../types/mint-fee";
import PayTypes "../types/pay-token";
import PayTokenLib "../lib/pay-token";
import DexReserveTypes "../types/dex-reserve";

// DC batch history (admin, read-only: no new batch runs), protocol liquidity
// locked forever (public), the permanent-liquidity journal and summary (public), the caller's already-earned locked-LP bonus (DL),
// mint-fee LP balances, set-aside amounts and liquidity injections.
mixin (
  protocolFeeContext : ProtocolFeesLib.ProtocolFeeContext,
  accessControlState : AccessControl.AccessControlState,
  payoutGuard : DexReserveTypes.PayoutGuard,
) {
  // Admin only: DC batches, newest first, including waits for price deviation.
  public query ({ caller }) func listDcBatches() : async [Types.DcBatch] {
    if (not AccessControl.isAdmin(accessControlState, caller)) {
      Runtime.trap("Unauthorized: only admins can read the DC batches");
    };
    ProtocolFeesLib.batches(protocolFeeContext.store);
  };

  // Public: protocol-owned liquidity per pool (locked forever).
  public query func getProtocolLiquidity() : async [Types.ProtocolLiquidityView] {
    ProtocolFeesLib.protocolLiquidity(protocolFeeContext);
  };

  // Signed-in caller: claimable and claimed bonus, weights of the caller's
  // locked TTTI-T-pair positions and claims. Anonymous: zero view.
  public query ({ caller }) func getMyLpBonus() : async Types.LpBonusView {
    if (caller.isAnonymous()) {
      return { claimableE8s = 0; claimedE8s = 0; positions = []; claims = [] };
    };
    ProtocolFeesLib.myBonus(protocolFeeContext, caller, Time.now());
  };

  // Signed-in caller: claims the whole claimable bonus in ICP (memo TTTI-DL-<n>).
  // Just before the payout, the real ICP balance of PROTOCOL_FEES is read:
  // when it does not cover the claim, #err(#payoutNotCovered) and the
  // claimable balance is unchanged.
  public shared ({ caller }) func claimLpBonus() : async Types.ClaimBonusResult {
    let amount = if (caller.isAnonymous()) 0 else (protocolFeeContext.store.bonusClaimable.get(caller) ?? 0);
    if (amount >= ProtocolFeesLib.MIN_CLAIM_E8S and amount > 0) {
      switch (await payoutGuard(#protocolFees, #icp, amount)) {
        case (#notCovered(x)) return #err(#payoutNotCovered(x));
        case (#covered) {};
      };
    };
    await ProtocolFeesLib.claimBonus(protocolFeeContext, caller);
  };

  // --- Mint fees: 1 % of the amount paid goes to the creator after the cycles
  // reserve; the routing fee is split 70 % LP / 30 % protocol. LP balances,
  // set-aside amounts, injections ---------

  // Signed-in caller: claimable and claimed mint-fee balances per pay token
  // and claims. Anonymous: empty view.
  public query ({ caller }) func getMyMintFees() : async MintFeeTypes.MintFeeLpView {
    if (caller.isAnonymous()) {
      return { balances = []; claims = [] };
    };
    ProtocolFeesLib.myMintFees(protocolFeeContext, caller);
  };

  // Signed-in caller: claims the whole claimable balance of `token`
  // (no threshold beyond the ledger fee; memo TTTI-MF-<n>). Just before the
  // payout, the real balance of the MINT_FEE account is read: when it does not
  // cover the claim, #err(#payoutNotCovered) and the balance is unchanged.
  public shared ({ caller }) func claimMintFee(token : PayTypes.PayToken) : async MintFeeTypes.ClaimMintFeeResult {
    let amount = if (caller.isAnonymous()) 0 else ProtocolFeesLib.mintFeeClaimable(protocolFeeContext, caller, token);
    if (amount > PayTokenLib.expectedFee(token)) {
      switch (await payoutGuard(#mintFee, ProtocolFeesLib.mintFeeDexToken(token), amount)) {
        case (#notCovered(x)) return #err(#payoutNotCovered(x));
        case (#covered) {};
      };
    };
    await ProtocolFeesLib.claimMintFee(protocolFeeContext, caller, token);
  };

  // Public: set-aside amount per pay token, value and threshold.
  public query func getSetAsideAmounts() : async [MintFeeTypes.SetAsideView] {
    ProtocolFeesLib.setAsideViews(protocolFeeContext, Time.now());
  };

  // Public: liquidity injections, newest first, `limit` capped at 100.
  public query func listLiquidityInjections(offset : Nat, limit : Nat) : async MintFeeTypes.InjectionPage {
    ProtocolFeesLib.injections(protocolFeeContext, offset, limit);
  };

  // --- PTM-4: permanent liquidity journal (public) --------------------------

  // Public: permanent-liquidity operations, newest first, `limit` capped at 100.
  public query func listPermanentLiquidityLog(offset : Nat, limit : Nat) : async Types.PermanentLogPage {
    ProtocolFeesLib.listPermanentLog(protocolFeeContext.permanent, offset, limit);
  };

  // Public: contract-locked shares and value per pool, set-aside amounts and
  // the next injection target.
  public query func getPermanentLiquiditySummary() : async Types.PermanentSummary {
    ProtocolFeesLib.permanentSummary(protocolFeeContext, Time.now());
  };
};
