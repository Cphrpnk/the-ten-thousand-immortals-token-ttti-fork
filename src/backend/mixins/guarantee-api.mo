import Map "mo:core/Map";
import Result "mo:core/Result";
import Runtime "mo:core/Runtime";
import Time "mo:core/Time";
import AccessControl "mo:caffeineai-authorization/access-control";
import DexLib "../lib/dex";
import GuaranteeLib "../lib/guarantee";
import OracleLib "../lib/oracle";
import RetryLib "../lib/retry";
import RouterLib "../lib/router";
import DexTypes "../types/dex";
import Types "../types/guarantee";

// Endpoints of the Guarantee reserve and its redemption. The reserve is public;
// any holder redeems TTTI-T against it. The context carries the stores, the
// TTTI-T ledger, the stored rates, the wallet-terms acceptances, the DEX
// context used for the payout and the transient redemption locks.
// guaranteeAccount is the dedicated internal reserve account per token
// (balance in the common custody); reserveTopUps records the admin top-ups.
mixin (
  guaranteeContext : GuaranteeLib.GuaranteeContext,
  guaranteeAccount : Types.GuaranteeAccountStore,
  reserveTopUps : Types.ReserveTopUpStore,
  reserveEntryRates : Types.ReserveEntryRateStore,
  accessControlState : AccessControl.AccessControlState,
  router : RouterLib.RouterContext,
  oracle : OracleLib.OracleStore,
  tokenRates : OracleLib.TokenRateStore,
) {
  // Same USD rates as mixins/router-api.mo (oracle rates; TTTI-T has none).
  func legacyUsdRateOf(token : DexTypes.PoolToken) : ?Nat {
    switch (DexLib.poolDexToken(token)) {
      case (?#tttiT) null;
      case (?t) {
        switch (RetryLib.dexPayToken(t)) {
          case (?pay) OracleLib.usableRate(OracleLib.storeFor(oracle, tokenRates, pay), Time.now());
          case null null;
        };
      };
      case null null;
    };
  };

  func requireGuaranteeAdmin(caller : Principal) {
    if (not AccessControl.isAdmin(accessControlState, caller)) {
      Runtime.trap("Unauthorized: admin only");
    };
  };

  // Public, no authentication: per token (TTTI-T, ICP, ckBTC, ckETH, ckUSDC, ckUSDT),
  // the balance of the dedicated internal account. The ckUSDC and ckUSDT
  // balances are the Guarantee reserve.
  public query func getGuaranteeAccounts() : async [Types.GuaranteeAccountView] {
    GuaranteeLib.accountViews(guaranteeAccount);
  };

  // Public, no authentication: the Guarantee reserve. Reserve value in
  // USD per token (ckUSDC, ckUSDT), TTTI-T in circulation outside the
  // contract, reserve per TTTI-T, invariant (reserve >= 10 000 USD x
  // circulation) and shortfall (0 when none).
  public query func getReserveView() : async Types.ReserveView {
    GuaranteeLib.reserveView(guaranteeContext, Time.now());
  };

  // Admin only. The current Guarantee reserve gap: reserve value in USD, the
  // required value (10 000 USD x circulation outside the contract) and the
  // shortfall (0 when none). Informational only: a gap never pauses the DEX nor
  // refuses the mint; the mint credits the reserve.
  public query ({ caller }) func getReserveGap() : async Types.ReserveGapView {
    requireGuaranteeAdmin(caller);
    GuaranteeLib.gapView(guaranteeContext, reserveEntryRates, Time.now());
  };

  // Public, no authentication: the coverage index of the Guarantee reserve,
  // per token held units, average entry rate, book value and market value at
  // current rates, redemption value per TTTI-T and the shortfall flag (true
  // only below 100 %). Informational; redemption payouts are unchanged.
  public query func getReserveCoverage() : async Types.ReserveCoverageView {
    GuaranteeLib.coverageView(guaranteeContext, reserveEntryRates, Time.now());
  };

  // Admin only (traps for a non-admin, like getReserveGap). The current
  // shortfall and, per reserve token (ICP, ckBTC, ckUSDC, ckUSDT, ckETH), the
  // base-unit amount that alone covers it at the current usable stored rate,
  // rounded up; null without a usable rate, 0 when the reserve is covered.
  // Each line also carries coverageAmount, the amount that brings the
  // coverage index back to 100 %.
  public query ({ caller }) func getReserveFillAmounts() : async Types.ReserveFillView {
    requireGuaranteeAdmin(caller);
    GuaranteeLib.fillView(guaranteeContext, reserveEntryRates, Time.now());
  };

  // Public, no authentication: preview of redeeming tttiAmount (TTTI-T
  // base units) against the Guarantee reserve. No protocol fee; ledger fees
  // are taken from the amounts remitted. The TTTI-T ledger fee is taken from
  // tttiAmount (tttiNetAmount = tttiAmount - fee is the payout base;
  // tttiAllowanceRequired = tttiAmount). Amount in USD = min(10 000 USD x net,
  // reserve USD / circulation outside the contract x net), in the reserve
  // tokens in proportion to the reserve composition; per token gross, ledger
  // fee and net (gross - fee); parts at or below their fee are left aside.
  public query func quoteGuaranteeRedeem(tttiAmount : Nat) : async Result.Result<Types.RedeemQuote, Types.GuaranteeError> {
    GuaranteeLib.quote(guaranteeContext, tttiAmount, Time.now());
  };

  // Returns tttiAmount of TTTI-T (any the caller holds, minter or not) to the
  // contract and pays the quoted amount from the Guarantee reserve, one
  // Redemption per reserve token whose amount exceeds its ledger fee, each
  // sent net of its ledger fee; parts at or below their fee are reported in
  // leftAside. Refused with #payoutBelowLedgerFees when no part exceeds its
  // fee, with #acknowledgementRequired, before any transfer, unless the caller
  // accepted the wallet terms, and with #slippage when the net payout in USD e8
  // is lower than expectedPayoutUsdE8, the minimum accepted net payout. The pull, the reserve debit and the
  // recorded payouts happen before the first await.
  public shared ({ caller }) func redeemGuarantee(tttiAmount : Nat, expectedPayoutUsdE8 : Nat) : async Result.Result<Types.RedeemResult, Types.GuaranteeError> {
    await GuaranteeLib.redeem(guaranteeContext, caller, tttiAmount, expectedPayoutUsdE8);
  };

  // Admin only. Kept for compatibility: the reserve is held in the paid token
  // (ICP and ckBTC included) and nothing is converted, so this moves nothing and
  // answers #nothingToConvert.
  public shared ({ caller }) func convertLegacyGuarantees() : async Result.Result<[Types.LegacyConversion], Types.GuaranteeError> {
    requireGuaranteeAdmin(caller);
    await GuaranteeLib.convertLegacy(guaranteeContext, router, legacyUsdRateOf);
  };

  // Admin only (#err(#notAdmin) otherwise). Tops up the Guarantee reserve of
  // `token` (ICP, ckBTC, ckUSDC, ckUSDT, ckETH): ICRC-2 transfer_from of
  // `amount` from the caller's default account into the token's DEX custody
  // account; the caller approves amount + ledger fee to the contract first. On
  // success the contract's DEX balance and the Guarantee reserve are credited
  // by `amount` and the top-up is recorded; on any failure nothing is credited.
  // One top-up or DEX deposit per (caller, token) at a time; refused while the
  // DEX is paused.
  public shared ({ caller }) func topUpGuaranteeReserve(token : Types.PayToken, amount : Nat) : async Result.Result<Types.ReserveTopUp, Types.ReserveTopUpError> {
    if (not AccessControl.isAdmin(accessControlState, caller)) {
      return #err(#notAdmin);
    };
    let dex = guaranteeContext.dex;
    if (dex.pause.paused) {
      Runtime.trap(DexLib.PAUSED_MESSAGE);
    };
    if (amount == 0) {
      return #err(#amountTooSmall);
    };
    let dexToken = GuaranteeLib.dexOf(token);
    let key = RetryLib.dexLockKey(caller, dexToken);
    if (not RetryLib.tryLock(dex.locks, key)) {
      return #err(#transferInProgress);
    };
    try {
      let fee = RetryLib.dexFee(dex, dexToken);
      let (n, outcome) = await RetryLib.sendGuaranteeTopUp(dex, caller, dexToken, amount);
      switch (outcome) {
        case (#ok(block)) {
          DexLib.credit(dex.balances, dex.canister, dexToken, amount);
          // Entry rate of a top-up: the current usable rate; without one the
          // units join at the current average.
          switch (OracleLib.usableRate(OracleLib.storeFor(oracle, tokenRates, token), Time.now())) {
            case (?rate) GuaranteeLib.recordEntry(reserveEntryRates, guaranteeAccount, token, amount, rate);
            case null {};
          };
          GuaranteeLib.creditAccount(guaranteeAccount, token, amount);
          let topUp : Types.ReserveTopUp = { id = n; token; amount; admin = caller; at = Time.now(); block };
          reserveTopUps.add(n, topUp);
          #ok(topUp);
        };
        case (#ledgerError(#InsufficientAllowance({ allowance }), _)) #err(#insufficientAllowance({ allowance; required = amount + fee }));
        case (#ledgerError(#InsufficientFunds({ balance }), _)) #err(#insufficientFunds({ balance }));
        case (#ledgerError(_, text)) #err(#ledgerError(text));
        case (#unreachable(text)) #err(#callFailed(text));
      };
    } finally {
      RetryLib.unlock(dex.locks, key);
    };
  };

  // The caller's redemptions (one entry per payout): status, amounts, blocks,
  // outcome.
  public shared query ({ caller }) func listMyRedemptions() : async [Types.Redemption] {
    GuaranteeLib.redemptionsOf(guaranteeContext.store, caller);
  };
};
