import Array "mo:core/Array";
import List "mo:core/List";
import Nat "mo:core/Nat";
import Result "mo:core/Result";
import Runtime "mo:core/Runtime";
import Set "mo:core/Set";
import Time "mo:core/Time";
import Timer "mo:core/Timer";
import CreatorFeesLib "creator-fees";
import CyclesReserveLib "cycles-reserve";
import DexLib "dex";
import IcrcLib "icrc";
import OracleLib "oracle";
import OracleTypes "../types/oracle";
import PayTokenLib "pay-token";
import RetryLib "retry";
import RouterLib "router";
import SaleLib "presale";
import DexTypes "../types/dex";
import Icrc "../types/icrc";
import Types "../types/guarantee";
import RetryTypes "../types/retry";
import SaleTypes "../types/presale";

// PTM-11 / PTM-11b: Guarantee reserve and redemption.
//
// The dedicated per-token internal guarantee accounts (ICP, ckBTC, ckETH,
// ckUSDC, ckUSDT) of the common custody ARE the reserve: 10 000 USD per TTTI-T
// minted, calculated in USD and held in the token paid, without conversion. Any holder,
// minter or not, returns x TTTI-T and is paid min(10 000 USD x x, reserve /
// circulation outside the contract x x), in the reserve tokens in proportion
// to the reserve composition. No protocol fee: the TTTI-T ledger fee is taken
// from x (x - fee is the payout base) and each payout's ledger fee is taken
// from the amount remitted; a token part at or below its fee is left aside.
//
// redeem: the wallet-terms acceptance is checked first. Then in ONE
// synchronous block (before the first await) the payouts are reserved in the
// contract's DEX balance, the reserve accounts are debited, the TTTI-T are
// pulled to the dedicated returned account on the own TTTI-T ledger and the
// payouts (memo TTTI-GR-<n>, created_at_time) are recorded. The payouts are
// then sent from the token custody account and resent / renewed with the DEX
// retry rules until they arrive or go to review after 23 h.
module {
  public type Redemption = Types.Redemption;

  // 10 000 USD per TTTI-T, in USD e8 per TTTI-T base unit (1 TTTI-T = 1e8
  // base units = 10 000 USD = 10_000e8 USD e8).
  public let USD_E8_PER_TTTI_UNIT : Nat = 10_000;
  public type GuaranteeContext = {
    // Dedicated internal reserve account per token, in the common custody.
    guaranteeAccount : Types.GuaranteeAccountStore;
    store : Types.RedemptionStore;
    sale : SaleLib.SaleStore;
    ledger : IcrcLib.Ledger;
    oracle : OracleLib.OracleStore;
    tokenRates : OracleLib.TokenRateStore;
    dex : RetryLib.DexContext;
    canister : Principal;
    locks : Set.Set<Text>; // transient: redemption locks
    // Not used by redemption: no protocol fee, ledger fees are taken from the
    // amount paid; the creator share never bears a redemption ledger fee.
    creatorFees : CreatorFeesLib.CreatorFeeStore;
    cyclesFees : CyclesReserveLib.CyclesFeeRouting;
    // Wallet-terms acceptances (same store as the mint checks): redemption needs a stored acceptance (any version).
    acknowledgements : SaleTypes.AcknowledgementStore;
    // ORACLE-JIT: second-source observations (controls of the fresh rates),
    // the fresh read of the given tokens' rates (never traps) and the record
    // of the rates used to move funds.
    secondRates : OracleTypes.SecondRateStore;
    refreshRates : [Types.PayToken] -> async ();
    rateUses : OracleLib.RateUseStore;
    // LOANS-1: the loans in progress, in parts of the reserve: TTTI-T base
    // units at the reserve per TTTI-T (sum of the debts k). The reserve per
    // TTTI-T is b = liquid / (circulation - k); the lent part (k x b) counts
    // in the reserve but only the liquid part pays the redemptions.
    lentShares : () -> Nat;
  };

  public func dexOf(token : Types.PayToken) : Types.DexToken {
    switch (token) {
      case (#icp) #icp;
      case (#ckbtc) #ckbtc;
      case (#ckusdc) #ckusdc;
      case (#ckusdt) #ckusdt;
      case (#cketh) #cketh;
    };
  };

  func payoutLockKey(id : Types.RedemptionId) : Text {
    "GR/" # id.toText();
  };

  // --- Reserve accounts (one per token, common custody) -------------------------

  // Keys of the account store: "tttiT", "icp", "ckbtc", "ckusdc", "ckusdt".
  public func accountKey(token : Types.DexToken) : Types.TokenKey {
    switch (token) {
      case (#tttiT) "tttiT";
      case (#icp) "icp";
      case (#ckbtc) "ckbtc";
      case (#ckusdc) "ckusdc";
      case (#ckusdt) "ckusdt";
      case (#cketh) "cketh";
    };
  };

  public func accountBalance(account : Types.GuaranteeAccountStore, token : Types.DexToken) : Nat {
    account.get(accountKey(token)) ?? 0;
  };

  // The mint and the auction settlement credit the reserve part they create.
  public func creditAccount(account : Types.GuaranteeAccountStore, token : Types.PayToken, amount : Nat) {
    if (amount == 0) return;
    let k = accountKey(dexOf(token));
    account.add(k, (account.get(k) ?? 0) + amount);
  };

  // Redemption debits only this account. False (nothing changed) when it
  // cannot cover the amount.
  public func debitAccount(account : Types.GuaranteeAccountStore, token : Types.PayToken, amount : Nat) : Bool {
    if (amount == 0) return true;
    let k = accountKey(dexOf(token));
    let balance = account.get(k) ?? 0;
    if (balance < amount) return false;
    account.add(k, Nat.sub(balance, amount));
    true;
  };

  // Public: per token, the balance of the dedicated account.
  public func accountViews(account : Types.GuaranteeAccountStore) : [Types.GuaranteeAccountView] {
    DexLib.DEX_TOKENS.map(
      func(token : Types.DexToken) : Types.GuaranteeAccountView {
        { token; accountBalance = accountBalance(account, token) };
      }
    );
  };

  func tttiErrorText(err : Icrc.TransferFromError) : Text {
    switch (err) {
      case (#InsufficientAllowance({ allowance })) "TTTI-T allowance too low (" # allowance.toText() # " base units)";
      case (#InsufficientFunds({ balance })) "Insufficient TTTI-T balance (" # balance.toText() # " base units)";
      case (#BadFee({ expected_fee })) "TTTI-T fee rejected (expected " # expected_fee.toText() # ")";
      case (#BadBurn(_)) "TTTI-T transfer refused as a burn";
      case (#TooOld) "TTTI-T transfer too old";
      case (#CreatedInFuture(_)) "TTTI-T transfer time rejected";
      case (#Duplicate({ duplicate_of })) "Duplicate TTTI-T transfer (block " # duplicate_of.toText() # ")";
      case (#TemporarilyUnavailable) "TTTI-T ledger temporarily unavailable";
      case (#GenericError({ message })) message;
    };
  };

  // --- Reads ------------------------------------------------------------------

  public func redemptionsOf(store : Types.RedemptionStore, owner : Principal) : [Types.Redemption] {
    store.redemptions.values().filter(func(r : Types.Redemption) : Bool = r.owner == owner).toArray().reverse();
  };

  // --- Guarantee reserve --------------------------------------------------------

  func sat(a : Nat, b : Nat) : Nat = if (a > b) Nat.sub(a, b) else 0;

  // The reserve tokens, in display order. The reserve is held in the token the
  // minter paid in (no conversion) and valued in USD at the oracle rates.
  public let RESERVE_TOKENS : [Types.PayToken] = [#icp, #ckbtc, #ckusdc, #ckusdt, #cketh];

  func valueUsdE8Of(token : Types.PayToken, amount : Nat, rateUsdE8 : Nat) : Nat {
    amount * rateUsdE8 / (10 ** PayTokenLib.expectedDecimals(token).toNat());
  };

  // TTTI-T minted and held outside the contract: ledger supply minus what the
  // contract holds (returned account, auction lots, unsold remainder). TTTI-T
  // base units.
  public func circulationOutside(ctx : GuaranteeContext) : Nat {
    sat(IcrcLib.totalSupply(ctx.ledger), IcrcLib.balanceOf(ctx.ledger, IcrcLib.returnedAccount(ctx.canister)));
  };

  func lineOf(token : Types.PayToken, balance : Nat, rate : ?Nat) : Types.ReserveTokenLine {
    let value = switch (rate) {
      case (?r) valueUsdE8Of(token, balance, r);
      case null 0;
    };
    { token; balance; rateUsdE8 = rate; valueUsdE8 = value };
  };

  // The liquid reserve: the guarantee accounts with their usable rate and USD value.
  public func liquidLines(ctx : GuaranteeContext, now : Int) : [Types.ReserveTokenLine] {
    RESERVE_TOKENS.map(
      func(token : Types.PayToken) : Types.ReserveTokenLine {
        lineOf(token, accountBalance(ctx.guaranteeAccount, dexOf(token)), OracleLib.usableRate(OracleLib.storeFor(ctx.oracle, ctx.tokenRates, token), now));
      }
    );
  };

  // Pure: the whole reserve (liquid + lent) per token. The loans are parts of
  // the reserve, so the lent part has the reserve's composition: each liquid
  // line x circulation / (circulation - shares). Unchanged without loans or
  // when the shares reach the circulation (no reserve per TTTI-T then).
  public func totalLinesOf(liquid : [Types.ReserveTokenLine], circulation : Nat, shares : Nat) : [Types.ReserveTokenLine] {
    if (shares == 0 or circulation <= shares) return liquid;
    let free = Nat.sub(circulation, shares);
    liquid.map(func(l : Types.ReserveTokenLine) : Types.ReserveTokenLine = lineOf(l.token, l.balance * circulation / free, l.rateUsdE8));
  };

  // Pure: per token, the lent part (whole minus liquid).
  public func lentLinesOf(liquid : [Types.ReserveTokenLine], total : [Types.ReserveTokenLine]) : [Types.ReserveTokenLine] {
    total.map(
      func(t : Types.ReserveTokenLine) : Types.ReserveTokenLine {
        var held = 0;
        for (l in liquid.values()) { if (l.token == t.token) held := l.balance };
        lineOf(t.token, sat(t.balance, held), t.rateUsdE8);
      }
    );
  };

  // The whole reserve (liquid + lent) with its usable rate and USD value.
  func reserveLines(ctx : GuaranteeContext, now : Int) : [Types.ReserveTokenLine] {
    totalLinesOf(liquidLines(ctx, now), circulationOutside(ctx), ctx.lentShares());
  };

  // Pure: the reserve view from the reserve lines, the circulation outside the
  // contract and the legacy balances.
  public func reserveViewOf(lines : [Types.ReserveTokenLine], circulation : Nat, legacy : [Types.LegacyGuaranteeBalance]) : Types.ReserveView {
    reserveViewSplit(lines, [], circulation, legacy);
  };

  // LOANS-1: `lines` = whole reserve (liquid + lent); `lent` = the lent part.
  public func reserveViewSplit(lines : [Types.ReserveTokenLine], lent : [Types.ReserveTokenLine], circulation : Nat, legacy : [Types.LegacyGuaranteeBalance]) : Types.ReserveView {
    var reserve : Nat = 0;
    for (l in lines.values()) { reserve += l.valueUsdE8 };
    var lentUsd : Nat = 0;
    for (l in lent.values()) { lentUsd += l.valueUsdE8 };
    let required = circulation * USD_E8_PER_TTTI_UNIT;
    {
      perToken = lines;
      reserveUsdE8 = reserve;
      circulationOutside = circulation;
      reservePerTtti = if (circulation == 0) null else ?(reserve * 100_000_000 / circulation);
      requiredUsdE8 = required;
      invariantHolds = reserve >= required;
      shortfallUsdE8 = sat(required, reserve);
      legacyPending = legacy;
      liquidUsdE8 = sat(reserve, lentUsd);
      lentUsdE8 = lentUsd;
      lent = lent.filter(func(l : Types.ReserveTokenLine) : Bool = l.balance > 0);
    };
  };

  // The Guarantee reserve: balance of the ICP, ckBTC, ckETH, ckUSDC and ckUSDT
  // guarantee accounts valued in USD at the stored rates, circulation outside the
  // contract, reserve per TTTI-T, invariant (reserve >= 10 000 USD x
  // circulation) and shortfall. legacyPending is always empty: nothing is
  // converted any more, ICP / ckBTC count in the reserve.
  public func reserveView(ctx : GuaranteeContext, now : Int) : Types.ReserveView {
    let liquid = liquidLines(ctx, now);
    let circulation = circulationOutside(ctx);
    let total = totalLinesOf(liquid, circulation, ctx.lentShares());
    reserveViewSplit(total, lentLinesOf(liquid, total), circulation, []);
  };

  // Pure: per reserve token, the base-unit amount that alone covers
  // `shortfallUsdE8` at the line's usable rate, rounded up (ceil). Null amount
  // when the rate is absent, expired or zero; zero when there is no shortfall.
  public func fillLinesOf(lines : [Types.ReserveTokenLine], shortfallUsdE8 : Nat, coverageShortfallUsdE8 : Nat, entryRates : Types.ReserveEntryRateStore) : [Types.ReserveFillLine] {
    lines.map(
      func(l : Types.ReserveTokenLine) : Types.ReserveFillLine {
        let decimals = PayTokenLib.expectedDecimals(l.token).toNat();
        let fee = PayTokenLib.expectedFee(l.token);
        // ceil(usd x 10^decimals / rate); null without a usable rate; 0 when nothing is missing.
        func amountFor(usd : Nat) : ?Nat {
          switch (l.rateUsdE8) {
            case (?rate) {
              if (rate == 0) null else if (usd == 0) ?0 else ?((usd * (10 ** decimals) + rate - 1) / rate);
            };
            case null null;
          };
        };
        func valueOf(amount : ?Nat) : ?Nat {
          switch (amount, l.rateUsdE8) {
            case (?a, ?rate) ?valueUsdE8Of(l.token, a, rate);
            case _ null;
          };
        };
        func approveOf(amount : ?Nat) : ?Nat {
          switch (amount) {
            case (?a) if (a == 0) ?0 else ?(a + fee);
            case null null;
          };
        };
        let amount = amountFor(shortfallUsdE8);
        let coverageAmount = amountFor(coverageShortfallUsdE8);
        {
          token = l.token;
          decimals;
          rateUsdE8 = l.rateUsdE8;
          amount;
          valueUsdE8 = valueOf(amount);
          ledgerFee = fee;
          approveAmount = approveOf(amount);
          avgEntryRateUsdE8 = avgOf(entryRates, l);
          coverageAmount;
          coverageValueUsdE8 = valueOf(coverageAmount);
          coverageApproveAmount = approveOf(coverageAmount);
        };
      }
    );
  };

  // Average entry rate of a reserve line (USD e8 per whole token). A token
  // holding units whose average is not seeded yet counts at its current usable
  // rate (0 without one) until the first usable rate seeds it.
  func avgOf(entryRates : Types.ReserveEntryRateStore, l : Types.ReserveTokenLine) : Nat {
    switch (entryRates.get(accountKey(dexOf(l.token)))) {
      case (?avg) avg;
      case null if (l.balance == 0) 0 else l.rateUsdE8 ?? 0;
    };
  };

  // Book value of the reserve: sum(units x average entry rate / 10^decimals).
  public func bookValueOf(lines : [Types.ReserveTokenLine], entryRates : Types.ReserveEntryRateStore) : Nat {
    var book : Nat = 0;
    for (l in lines.values()) {
      book += valueUsdE8Of(l.token, l.balance, avgOf(entryRates, l));
    };
    book;
  };

  // Inflow of `amount` units of `token` at `rateUsdE8` (USD e8 per whole
  // token). Call BEFORE creditAccount: the held units are the balance before
  // the inflow. new = (held x avg + amount x rate) / (held + amount). Units
  // held without a seeded average count at the incoming rate.
  public func recordEntry(entryRates : Types.ReserveEntryRateStore, account : Types.GuaranteeAccountStore, token : Types.PayToken, amount : Nat, rateUsdE8 : Nat) {
    if (amount == 0 or rateUsdE8 == 0) return;
    let k = accountKey(dexOf(token));
    let held = account.get(k) ?? 0;
    let avg = entryRates.get(k) ?? rateUsdE8;
    entryRates.add(k, (held * avg + amount * rateUsdE8) / (held + amount));
  };

  // One past reserve inflow: token, units credited and their USD e8 value at
  // the entry rate.
  public type PastEntry = { token : Types.PayToken; units : Nat; valueUsdE8 : Nat };

  // Seeds the average of every reserve token that has none yet: the weighted
  // average of the past mint and auction entries (all held units, admin
  // top-ups included, count at it); without any past entry, the current usable
  // rate; without a usable rate, left unseeded (retried later). Seeded
  // averages are never changed here.
  public func seedEntryRates(entryRates : Types.ReserveEntryRateStore, past : [PastEntry], rateOf : Types.PayToken -> ?Nat) {
    for (token in RESERVE_TOKENS.values()) {
      let k = accountKey(dexOf(token));
      if (entryRates.get(k) == null) {
        var units : Nat = 0;
        var value : Nat = 0;
        for (e in past.values()) {
          if (e.token == token) { units += e.units; value += e.valueUsdE8 };
        };
        if (units > 0) {
          entryRates.add(k, value * (10 ** PayTokenLib.expectedDecimals(token).toNat()) / units);
        } else {
          switch (rateOf(token)) {
            case (?r) if (r > 0) entryRates.add(k, r);
            case null {};
          };
        };
      };
    };
  };

  // True while a reserve token has no seeded average.
  public func entryRatesPending(entryRates : Types.ReserveEntryRateStore) : Bool {
    RESERVE_TOKENS.any(func(t : Types.PayToken) : Bool = entryRates.get(accountKey(dexOf(t))) == null);
  };

  // Public: the coverage index of the Guarantee reserve. Book value uses the
  // average entry rates; market value and the redemption value per TTTI-T use
  // the current usable rates (same rule as the redemption payout).
  public func coverageView(ctx : GuaranteeContext, entryRates : Types.ReserveEntryRateStore, now : Int) : Types.ReserveCoverageView {
    let lines = reserveLines(ctx, now);
    let circulation = circulationOutside(ctx);
    let view = reserveViewOf(lines, circulation, []);
    let perToken = lines.map(
      func(l : Types.ReserveTokenLine) : Types.CoverageTokenLine {
        let avg = avgOf(entryRates, l);
        {
          token = l.token;
          decimals = PayTokenLib.expectedDecimals(l.token).toNat();
          units = l.balance;
          avgEntryRateUsdE8 = avg;
          bookValueUsdE8 = valueUsdE8Of(l.token, l.balance, avg);
          rateUsdE8 = l.rateUsdE8;
          marketValueUsdE8 = switch (l.rateUsdE8) { case (?_) ?l.valueUsdE8; case null null };
          dropUsdE8 = switch (l.rateUsdE8) {
            case (?rate) ?(if (rate < avg) valueUsdE8Of(l.token, l.balance, avg - rate) else 0);
            case null null;
          };
        };
      }
    );
    var drop : Nat = 0;
    for (p in perToken.values()) { drop += p.dropUsdE8 ?? 0 };
    let redemptionValuePerTtti : ?Nat = if (circulation == 0) null else ?Nat.min(USD_E8_PER_TTTI_UNIT * 100_000_000, view.reserveUsdE8 * 100_000_000 / circulation);
    let book = bookValueOf(lines, entryRates);
    let required = view.requiredUsdE8;
    let coverageBps : ?Nat = if (required == 0) null else ?(book * 10_000 / required);
    {
      perToken;
      bookValueUsdE8 = book;
      marketValueUsdE8 = view.reserveUsdE8;
      circulationOutside = circulation;
      requiredUsdE8 = required;
      coverageBps;
      coverageE8 = if (required == 0) null else ?(book * 100_000_000 / required);
      redemptionValuePerTtti;
      shortfall = switch (coverageBps) { case (?b) b < 10_000; case null false };
      shortfallUsdE8 = sat(required, book);
      redemptionGapPerTtti = switch (redemptionValuePerTtti) {
        case (?v) ?sat(USD_E8_PER_TTTI_UNIT * 100_000_000, v);
        case null null;
      };
      dropUsdE8 = drop;
    };
  };

  // Admin: the reserve gap at current rates plus the coverage index fields.
  public func gapView(ctx : GuaranteeContext, entryRates : Types.ReserveEntryRateStore, now : Int) : Types.ReserveGapView {
    let f = fillView(ctx, entryRates, now);
    {
      reserveUsdE8 = f.reserveUsdE8;
      requiredUsdE8 = f.requiredUsdE8;
      shortfallUsdE8 = f.shortfallUsdE8;
      circulationOutside = f.requiredUsdE8 / USD_E8_PER_TTTI_UNIT;
      bookValueUsdE8 = f.bookValueUsdE8;
      coverageBps = f.coverageBps;
      coverageShortfallUsdE8 = f.coverageShortfallUsdE8;
      coverageShortfall = f.coverageShortfall;
    };
  };

  // The current shortfall and, per reserve token, the amount needed to fill it,
  // plus the coverage index (book value / required) and its shortfall.
  public func fillView(ctx : GuaranteeContext, entryRates : Types.ReserveEntryRateStore, now : Int) : Types.ReserveFillView {
    let lines = reserveLines(ctx, now);
    let view = reserveViewOf(lines, circulationOutside(ctx), []);
    let book = bookValueOf(lines, entryRates);
    let coverageBps : ?Nat = if (view.circulationOutside == 0 or view.requiredUsdE8 == 0) null else ?(book * 10_000 / view.requiredUsdE8);
    let coverageShortfallUsdE8 = sat(view.requiredUsdE8, book);
    {
      shortfallUsdE8 = view.shortfallUsdE8;
      reserveUsdE8 = view.reserveUsdE8;
      requiredUsdE8 = view.requiredUsdE8;
      lines = fillLinesOf(lines, view.shortfallUsdE8, coverageShortfallUsdE8, entryRates);
      bookValueUsdE8 = book;
      coverageBps;
      coverageShortfallUsdE8;
      coverageShortfall = switch (coverageBps) { case (?b) b < 10_000; case null false };
    };
  };

  // --- ORACLE-JIT: fresh reserve lines and the safe partial redemption ------------

  // The reserve lines valued at the fresh rates: a token's rate is kept only
  // when it was read at most 30 s ago and its control (the other source, read
  // at most 5 minutes ago) is within 2 %; otherwise the line has no rate.
  type FreshLine = { line : Types.ReserveTokenLine; rate : ?OracleTypes.FreshRate; cause : Text };

  func freshLines(ctx : GuaranteeContext, now : Int) : [FreshLine] {
    RESERVE_TOKENS.map(
      func(token : Types.PayToken) : FreshLine {
        let balance = accountBalance(ctx.guaranteeAccount, dexOf(token));
        switch (OracleLib.freshRateOf(ctx.oracle, ctx.tokenRates, ctx.secondRates, token, now, OracleLib.FRESH_MAX_AGE_NS)) {
          case (#ok(r)) ({ line = { token; balance; rateUsdE8 = ?r.usdE8; valueUsdE8 = valueUsdE8Of(token, balance, r.usdE8) }; rate = ?r; cause = "" });
          case (#err(cause)) ({ line = { token; balance; rateUsdE8 = null; valueUsdE8 = 0 }; rate = null; cause });
        };
      }
    );
  };

  // Pure: the payout plan with the safe partial rule. When every reserve token
  // that holds a balance has a rate, this is payoutPlan. Otherwise the tokens
  // with a rate alone must cover 10 000 USD x the circulation outside the
  // contract: the payout is then 10 000 USD x x, in those tokens only, in
  // proportion to their value; else #rateUnavailable (first token without rate).
  public func safePayoutPlan(lines : [Types.ReserveTokenLine], circulation : Nat, x : Nat) : Result.Result<{ rule : Types.ReserveRedeemRule; parityUsdE8 : Nat; proportionalUsdE8 : Nat; payoutUsdE8 : Nat; reserveUsdE8 : Nat; payouts : [Types.ReservePayoutLine]; leftAside : [Types.ReserveLeftAsideLine] }, Types.GuaranteeError> {
    safePayoutPlanSplit(lines, lines, circulation, x);
  };

  // LOANS-1: `lines` = whole reserve (liquid + lent), `liquid` = the guarantee
  // accounts (same tokens and rates). Valued on the whole reserve, paid from
  // the liquid part.
  public func safePayoutPlanSplit(lines : [Types.ReserveTokenLine], liquid : [Types.ReserveTokenLine], circulation : Nat, x : Nat) : Result.Result<{ rule : Types.ReserveRedeemRule; parityUsdE8 : Nat; proportionalUsdE8 : Nat; payoutUsdE8 : Nat; reserveUsdE8 : Nat; payouts : [Types.ReservePayoutLine]; leftAside : [Types.ReserveLeftAsideLine] }, Types.GuaranteeError> {
    var missing : ?Types.PayToken = null;
    var rated : Nat = 0;
    for (l in lines.values()) {
      if (l.balance > 0 and l.rateUsdE8 == null) {
        if (missing == null) missing := ?l.token;
      } else { rated += l.valueUsdE8 };
    };
    switch (missing) {
      case null payoutPlanSplit(lines, liquid, circulation, x);
      case (?token) {
        if (circulation == 0 or rated < circulation * USD_E8_PER_TTTI_UNIT) return #err(#rateUnavailable(token));
        // The rated part alone covers parity: payoutPlan over it gives min(parity, share) = parity.
        let hasRate = func(l : Types.ReserveTokenLine) : Bool = l.rateUsdE8 != null;
        payoutPlanSplit(lines.filter(hasRate), liquid.filter(hasRate), circulation, x);
      };
    };
  };

  // The quote of `redeem` at the fresh rates (same fields as `quote`).
  func freshQuote(ctx : GuaranteeContext, lines : [Types.ReserveTokenLine], liquid : [Types.ReserveTokenLine], x : Nat) : Result.Result<Types.RedeemQuote, Types.GuaranteeError> {
    if (x == 0) return #err(#amountTooSmall);
    let circulation = circulationOutside(ctx);
    if (x > circulation) return #err(#amountExceedsCirculation({ requested = x; circulation }));
    let fee = IcrcLib.FIXED_FEE;
    let net = tttiNetOf(x, fee) ?? return #err(#amountTooSmall);
    switch (safePayoutPlanSplit(lines, liquid, circulation, net)) {
      case (#err(e)) #err(e);
      case (#ok(p)) {
        var netPayout : Nat = 0;
        for (l in p.payouts.values()) { netPayout += l.netValueUsdE8 };
        #ok({
          tttiAmount = x;
          tttiTransferFee = fee;
          tttiNetAmount = net;
          tttiAllowanceRequired = x;
          rule = p.rule;
          parityUsdE8 = p.parityUsdE8;
          proportionalUsdE8 = p.proportionalUsdE8;
          payoutUsdE8 = p.payoutUsdE8;
          netPayoutUsdE8 = netPayout;
          reserveUsdE8 = p.reserveUsdE8;
          reservePerTtti = if (circulation == 0) null else ?(p.reserveUsdE8 * 100_000_000 / circulation);
          circulationOutside = circulation;
          payouts = p.payouts;
          leftAside = p.leftAside;
        });
      };
    };
  };

  // --- Quote ------------------------------------------------------------------

  // Pure: amount paid for a payout base of x TTTI-T (x = TTTI-T reaching the
  // contract, after the pull fee). USD = min(10 000 USD x x, reserve USD /
  // circulation x x); split between the reserve tokens in proportion to their
  // USD value, rounded down to the token unit (the dust stays in the reserve).
  // Each token part is then split by splitByLedgerFee: paid (gross > fee, net =
  // gross - fee) or left aside. #payoutBelowLedgerFees when nothing is paid.
  public func payoutPlan(lines : [Types.ReserveTokenLine], circulation : Nat, x : Nat) : Result.Result<{ rule : Types.ReserveRedeemRule; parityUsdE8 : Nat; proportionalUsdE8 : Nat; payoutUsdE8 : Nat; reserveUsdE8 : Nat; payouts : [Types.ReservePayoutLine]; leftAside : [Types.ReserveLeftAsideLine] }, Types.GuaranteeError> {
    payoutPlanSplit(lines, lines, circulation, x);
  };

  // LOANS-1: the payout is valued on the whole reserve `lines` (liquid + lent)
  // and split between the tokens of the liquid part `liquid` in proportion to
  // their liquid value. #reserveLiquidityLent when the liquid part does not
  // cover it. Without loans (liquid = lines) this is the plan above.
  public func payoutPlanSplit(lines : [Types.ReserveTokenLine], liquid : [Types.ReserveTokenLine], circulation : Nat, x : Nat) : Result.Result<{ rule : Types.ReserveRedeemRule; parityUsdE8 : Nat; proportionalUsdE8 : Nat; payoutUsdE8 : Nat; reserveUsdE8 : Nat; payouts : [Types.ReservePayoutLine]; leftAside : [Types.ReserveLeftAsideLine] }, Types.GuaranteeError> {
    if (x == 0) return #err(#amountTooSmall);
    if (x > circulation) return #err(#amountExceedsCirculation({ requested = x; circulation }));
    var reserve : Nat = 0;
    for (l in lines.values()) {
      if (l.balance > 0 and l.rateUsdE8 == null) return #err(#rateUnavailable(l.token));
      reserve += l.valueUsdE8;
    };
    if (reserve == 0) return #err(#reserveEmpty);
    let parity = x * USD_E8_PER_TTTI_UNIT;
    let proportional = reserve * x / circulation;
    let payout = Nat.min(parity, proportional);
    let rule : Types.ReserveRedeemRule = if (parity <= proportional) #parity else #reserveShare;
    var liquidValue : Nat = 0;
    for (l in liquid.values()) {
      if (l.balance > 0 and l.rateUsdE8 == null) return #err(#rateUnavailable(l.token));
      liquidValue += l.valueUsdE8;
    };
    if (liquidValue < payout) return #err(#reserveLiquidityLent({ liquidUsdE8 = liquidValue; payoutUsdE8 = payout }));
    let parts = reserveParts(liquid, payout, false);
    // The payout rounds to nothing in every token.
    if (parts.size() == 0) return #err(#amountTooSmall);
    let split = splitByLedgerFee(parts);
    if (split.payouts.size() == 0) return #err(#payoutBelowLedgerFees({ leftAside = split.leftAside }));
    #ok({
      rule;
      parityUsdE8 = parity;
      proportionalUsdE8 = proportional;
      payoutUsdE8 = payout;
      reserveUsdE8 = reserve;
      payouts = split.payouts;
      leftAside = split.leftAside;
    });
  };

  // Pure: `usd` (USD e8) split between the liquid reserve tokens in proportion
  // to their liquid value (the composition of the reserve), in token base
  // units at each line's rate. Rounded down and capped at the balance (what
  // the reserve pays: redemptions, loans), or rounded up when `roundUp` (what
  // the reserve receives: repayments). Shared by the redemption and the loans.
  public func reserveParts(liquid : [Types.ReserveTokenLine], usd : Nat, roundUp : Bool) : [{ token : Types.PayToken; amount : Nat; rateUsdE8 : Nat }] {
    var liquidValue : Nat = 0;
    for (l in liquid.values()) { if (l.rateUsdE8 != null) liquidValue += l.valueUsdE8 };
    let parts = List.empty<{ token : Types.PayToken; amount : Nat; rateUsdE8 : Nat }>();
    if (liquidValue == 0 or usd == 0) return [];
    for (l in liquid.values()) {
      switch (l.rateUsdE8) {
        case (?rate) {
          if (rate > 0 and l.valueUsdE8 > 0) {
            let scale = 10 ** PayTokenLib.expectedDecimals(l.token).toNat();
            let amount = if (roundUp) {
              let num = usd * l.valueUsdE8 * scale;
              let den = liquidValue * rate;
              (num + den - 1) / den;
            } else {
              Nat.min(l.balance, usd * l.valueUsdE8 / liquidValue * scale / rate);
            };
            if (amount > 0) parts.add({ token = l.token; amount; rateUsdE8 = rate });
          };
        };
        case null {};
      };
    };
    parts.toArray();
  };

  // Pure: splits the gross token parts { token; amount; rate } into payout
  // lines (amount > ledger fee: netAmount = amount - fee, values at rate) and
  // left-aside lines (amount <= ledger fee).
  public func splitByLedgerFee(parts : [{ token : Types.PayToken; amount : Nat; rateUsdE8 : Nat }]) : { payouts : [Types.ReservePayoutLine]; leftAside : [Types.ReserveLeftAsideLine] } {
    let payouts = List.empty<Types.ReservePayoutLine>();
    let leftAside = List.empty<Types.ReserveLeftAsideLine>();
    for (p in parts.values()) {
      let fee = PayTokenLib.expectedFee(p.token);
      if (p.amount > fee) {
        let net = Nat.sub(p.amount, fee);
        payouts.add({
          token = p.token;
          amount = p.amount;
          ledgerFee = fee;
          netAmount = net;
          valueUsdE8 = valueUsdE8Of(p.token, p.amount, p.rateUsdE8);
          netValueUsdE8 = valueUsdE8Of(p.token, net, p.rateUsdE8);
          rateUsdE8 = p.rateUsdE8;
        });
      } else {
        leftAside.add({ token = p.token; amount = p.amount; ledgerFee = fee; valueUsdE8 = valueUsdE8Of(p.token, p.amount, p.rateUsdE8) });
      };
    };
    { payouts = payouts.toArray(); leftAside = leftAside.toArray() };
  };

  // Pure: the TTTI-T reaching the contract when x is pulled with the TTTI-T
  // ledger fee taken from x: ?(x - fee), null when x <= fee (#amountTooSmall).
  public func tttiNetOf(x : Nat, fee : Nat) : ?Nat {
    if (x > fee) ?Nat.sub(x, fee) else null;
  };

  // Pure preview of redeeming x TTTI-T against the Guarantee reserve. The
  // TTTI-T ledger fee is taken from x: tttiNetAmount = x - fee is the payout
  // base and tttiAllowanceRequired = x. Amount in USD = min(10 000 USD x net,
  // reserve USD / circulation outside the contract x net), in the reserve
  // tokens in proportion to the reserve composition, each payout's ledger fee
  // taken from its amount. Refused with #amountExceedsCirculation when x
  // exceeds the circulation outside the contract (also #amountTooSmall,
  // #rateUnavailable, #reserveEmpty, #payoutBelowLedgerFees).
  public func quote(ctx : GuaranteeContext, x : Nat, now : Int) : Result.Result<Types.RedeemQuote, Types.GuaranteeError> {
    if (x == 0) return #err(#amountTooSmall);
    let circulation = circulationOutside(ctx);
    if (x > circulation) return #err(#amountExceedsCirculation({ requested = x; circulation }));
    let fee = IcrcLib.FIXED_FEE;
    let net = tttiNetOf(x, fee) ?? return #err(#amountTooSmall);
    let liquid = liquidLines(ctx, now);
    switch (payoutPlanSplit(totalLinesOf(liquid, circulation, ctx.lentShares()), liquid, circulation, net)) {
      case (#err(e)) #err(e);
      case (#ok(p)) {
        var netPayout : Nat = 0;
        for (l in p.payouts.values()) { netPayout += l.netValueUsdE8 };
        #ok({
          tttiAmount = x;
          tttiTransferFee = fee;
          tttiNetAmount = net;
          tttiAllowanceRequired = x;
          rule = p.rule;
          parityUsdE8 = p.parityUsdE8;
          proportionalUsdE8 = p.proportionalUsdE8;
          payoutUsdE8 = p.payoutUsdE8;
          netPayoutUsdE8 = netPayout;
          reserveUsdE8 = p.reserveUsdE8;
          reservePerTtti = if (circulation == 0) null else ?(p.reserveUsdE8 * 100_000_000 / circulation);
          circulationOutside = circulation;
          payouts = p.payouts;
          leftAside = p.leftAside;
        });
      };
    };
  };

  // --- Recording and payout -----------------------------------------------------

  type Open = {
    owner : Principal;
    token : Types.PayToken;
    tttiAmount : Nat;
    pullBlock : ?Nat;
    rate : ?Nat;
    third : Nat;
    net : Nat;
  };

  // Synchronous: opens the GR payout attempt (memo, created_at_time) and records
  // the redemption. The payout amount (net + third) is already reserved by the
  // caller.
  func record(ctx : GuaranteeContext, o : Open, now : Int) : Types.Redemption {
    let account : Types.Account = { owner = o.owner; subaccount = null };
    let request : RetryTypes.DexTransferRequest = {
      token = dexOf(o.token);
      from = DexLib.custodyAccount(ctx.canister, dexOf(o.token));
      to = account;
      amount = o.net;
      fee = ?o.third;
    };
    let attempt = RetryLib.newDexAttempt(ctx.dex.retry, #GR, null, request, RetryLib.dexNow());
    let r : Types.Redemption = {
      id = attempt.n;
      owner = o.owner;
      account;
      token = o.token;
      tttiAmount = o.tttiAmount;
      tttiPullBlock = o.pullBlock;
      rateUsdE8 = o.rate;
      thirdPartyFee = o.third;
      netAmount = o.net;
      createdAt = now;
      payout = attempt;
      status = #inProgress;
    };
    ctx.store.redemptions.add(r.id, r);
    r;
  };

  func reservedAmount(r : Types.Redemption) : Nat {
    r.payout.request.amount + (r.payout.request.fee ?? 0);
  };

  // Sends the current payout attempt of redemption `id` (the caller holds its
  // payout lock) and applies the classified outcome. Counts the send before
  // the await.
  func sendPayout(ctx : GuaranteeContext, id : Types.RedemptionId) : async Types.Redemption {
    let r = switch (ctx.store.redemptions.get(id)) {
      case (?r) r;
      case null Runtime.trap("Unknown redemption");
    };
    if (r.status != #inProgress) return r;
    let sending = { r.payout with sends = r.payout.sends + 1 };
    ctx.store.redemptions.add(id, { r with payout = sending });
    let done = await RetryLib.sendPayDexAttempt(sending);
    let cur = switch (ctx.store.redemptions.get(id)) {
      case (?c) c;
      case null return r;
    };
    if (cur.status != #inProgress or cur.payout.attempt != sending.attempt) return cur;
    let updated = switch (done.outcome) {
      case (#succeeded(block)) {
        DexLib.settleReserved(ctx.dex.balances, ctx.canister, dexOf(cur.token), reservedAmount(cur));
        { cur with payout = done; status = #completed(block) };
      };
      case (_) { { cur with payout = done } };
    };
    ctx.store.redemptions.add(id, updated);
    updated;
  };

  // --- Redeem ---------------------------------------------------------------------

  // Pure: #acknowledgementRequired unless the caller has a stored acceptance of
  // the wallet terms (any version).
  public func acknowledgementError(store : SaleTypes.AcknowledgementStore, caller : Principal) : ?Types.GuaranteeError {
    if (SaleLib.hasAccepted(store, caller)) null else ?#acknowledgementRequired;
  };

  func redeemLockKey(caller : Principal) : Text {
    "GR-CALLER/" # caller.toText();
  };

  // Kept for the existing tests only; redemption no longer uses it: the payout
  // ledger fee is taken from the amount remitted. Creator share first;
  // otherwise the contract balance outside the reserve; #none when neither.
  public func ledgerFeeSource(creatorHeld : Nat, surplus : Nat, fee : Nat) : { #creator; #surplus; #none } {
    if (creatorHeld >= fee) #creator else if (surplus >= fee) #surplus else #none;
  };

  // Returns x TTTI-T of any holder to the contract and pays the
  // quoted amount from the Guarantee reserve, one payout (Redemption) per reserve
  // token whose gross amount exceeds its ledger fee; the ledger fees are taken
  // from the amounts remitted (TTTI-T pull: x with its fee taken from x;
  // payout: gross - fee sent). Token parts at or below their fee are left
  // aside and reported. Everything up to the payout records is synchronous
  // (one message): reserve the payouts, debit the reserve accounts, pull the
  // TTTI-T on the own ledger, record the payouts. Refused with #slippage when
  // the net payout is lower than expectedPayoutUsdE8 (minimum accepted).
  public func redeem(ctx : GuaranteeContext, caller : Principal, x : Nat, expectedPayoutUsdE8 : Nat) : async Result.Result<Types.RedeemResult, Types.GuaranteeError> {
    if (caller.isAnonymous()) return #err(#anonymous);
    switch (acknowledgementError(ctx.acknowledgements, caller)) {
      case (?e) return #err(e);
      case null {};
    };
    if (ctx.sale.salesPaused) return #err(#salesPaused);
    let lk = redeemLockKey(caller);
    if (not RetryLib.tryLock(ctx.locks, lk)) return #err(#redemptionInProgress);
    let payKeys = List.empty<Text>();
    try {
      // ORACLE-JIT: free checks first, so only a holder of the TTTI-T to return
      // can trigger a rate read.
      if (x == 0) return #err(#amountTooSmall);
      let held = IcrcLib.balanceOf(ctx.ledger, { owner = caller; subaccount = null });
      if (held < x) return #err(#tttiBalanceInsufficient({ balance = held; required = x }));
      // ORACLE-JIT: every reserve token's rate is read now; the amounts are
      // computed at the fresh rates in the same block that moves the funds.
      await ctx.refreshRates(RESERVE_TOKENS);
      let now = Time.now();
      let fresh = freshLines(ctx, now);
      let liquidFresh = fresh.map(func(f : FreshLine) : Types.ReserveTokenLine = f.line);
      // LOANS-1: the lent part counts at the same fresh rates.
      let q = switch (freshQuote(ctx, totalLinesOf(liquidFresh, circulationOutside(ctx), ctx.lentShares()), liquidFresh, x)) {
        case (#ok(q)) q;
        case (#err(#rateUnavailable(token))) {
          var detail = "no fresh rate";
          for (f in fresh.values()) { if (f.line.token == token) detail := f.cause };
          return #err(#rateNotFresh({ token; detail }));
        };
        case (#err(e)) return #err(e);
      };
      // Slippage is checked on the NET payout value (sum of the paid lines'
      // netValueUsdE8, after each token ledger fee and without the left-aside
      // parts): that is what the holder actually receives.
      // expectedPayoutUsdE8 is the minimum accepted net payout (the app sends
      // the quote's netPayoutUsdE8 minus 0.5 %): pure lower bound, actual >= minimum.
      if (q.netPayoutUsdE8 < expectedPayoutUsdE8) {
        return #err(#slippage({ expectedPayoutUsdE8; payoutUsdE8 = q.netPayoutUsdE8 }));
      };
      // Every check that can refuse comes before the TTTI-T pull.
      for (line in q.payouts.values()) {
        let t = dexOf(line.token);
        let balance = accountBalance(ctx.guaranteeAccount, t);
        let avail = DexLib.available(ctx.dex.balances, ctx.canister, t);
        if (balance < line.amount or avail < line.amount) {
          return #err(#callFailed("The reserve held by the contract does not cover the payout"));
        };
      };
      // The TTTI-T ledger fee is taken from x: the allowance and the balance
      // needed are x; x - fee reaches the returned account.
      let fee = IcrcLib.FIXED_FEE;
      let block = switch (
        IcrcLib.transferFrom(
          ctx.ledger,
          ctx.canister,
          ctx.canister,
          {
            spender_subaccount = null;
            from = { owner = caller; subaccount = null };
            to = IcrcLib.returnedAccount(ctx.canister);
            amount = q.tttiNetAmount;
            fee = ?fee;
            memo = null;
            created_at_time = null;
          },
        )
      ) {
        case (#Ok(b)) b;
        case (#Err(#InsufficientFunds({ balance }))) return #err(#tttiBalanceInsufficient({ balance; required = x }));
        case (#Err(#InsufficientAllowance({ allowance }))) return #err(#allowanceInsufficient({ allowance; required = x }));
        case (#Err(e)) return #err(#pullFailed(tttiErrorText(e)));
      };
      let recs = List.empty<Types.Redemption>();
      var first = true;
      for (line in q.payouts.values()) {
        reservePayoutLine(ctx, line);
        let leg = record(ctx, {
          owner = caller;
          token = line.token;
          tttiAmount = if (first) x else 0;
          pullBlock = ?block;
          rate = ?line.rateUsdE8;
          third = line.ledgerFee;
          net = line.netAmount;
        }, now);
        recs.add(leg);
        // ORACLE-JIT: the rate used for this leg, kept with the redemption.
        for (f in fresh.values()) {
          switch (f.rate) {
            case (?used) { if (f.line.token == line.token) OracleLib.recordRateUse(ctx.rateUses, #redemption, leg.id, used, now) };
            case null {};
          };
        };
        first := false;
      };
      let out = List.empty<Types.Redemption>();
      for (r in recs.values()) {
        let k = payoutLockKey(r.id);
        if (RetryLib.tryLock(ctx.locks, k)) {
          payKeys.add(k);
          out.add(await sendPayout(ctx, r.id));
        } else {
          out.add(r);
        };
      };
      #ok({ redemptions = out.toArray(); leftAside = q.leftAside });
    } finally {
      RetryLib.unlock(ctx.locks, lk);
      for (k in payKeys.values()) { RetryLib.unlock(ctx.locks, k) };
    };
  };

  // Synchronous, after the TTTI-T pull: reserves the gross amount of one
  // payout line (netAmount sent + ledgerFee) in the contract's DEX balance and
  // debits the gross amount from the token's reserve account. No creator-share
  // or surplus fee source.
  func reservePayoutLine(ctx : GuaranteeContext, line : Types.ReservePayoutLine) {
    let t = dexOf(line.token);
    // Both checks passed before the pull in this same message; a failure here
    // traps and rolls the whole redemption back, pull included.
    if (not DexLib.reserve(ctx.dex.balances, ctx.canister, t, line.amount)) {
      Runtime.trap("The contract balance does not cover the payout");
    };
    if (not debitAccount(ctx.guaranteeAccount, line.token, line.amount)) {
      Runtime.trap("The reserve account does not cover the payout");
    };
  };

  // PTM-11: the reserve is held in the paid token (ICP, ckBTC, ckETH, ckUSDC, ckUSDT)
  // and valued in USD, so there is no legacy conversion any more. Kept so that
  // the public interface stays compatible: it moves nothing and always answers
  // #nothingToConvert. Guarantees already converted to ckUSDC stay as they are.
  public func convertLegacy(_ctx : GuaranteeContext, _router : RouterLib.RouterContext, _usdRateOf : DexLib.UsdRateOf) : async Result.Result<[Types.LegacyConversion], Types.GuaranteeError> {
    #err(#nothingToConvert);
  };

  // --- Retry timer -------------------------------------------------------------------

  // Resends / renews the payouts still in progress; the same memo and
  // created_at_time are resent for 23 h, then the payout goes to review. Does
  // nothing while sales are paused.
  public func runRetries(ctx : GuaranteeContext) : async () {
    await runRetriesWith(ctx, null);
  };

  // Same pass; with a watch (lib/retry.mo), only the unsettled redemptions
  // are read instead of the whole history.
  public func runRetriesWith(ctx : GuaranteeContext, w : ?RetryLib.Watch) : async () {
    if (ctx.sale.salesPaused) return;
    let now = RetryLib.dexNow();
    let ids = RetryLib.openValues(w, ctx.store.redemptions, func(r : Types.Redemption) : Bool = RetryLib.dexOpen(r.status)).filter(func(r : Types.Redemption) : Bool = r.status == #inProgress).map(func(r : Types.Redemption) : Types.RedemptionId = r.id).toArray();
    for (id in ids.values()) {
      let key = payoutLockKey(id);
      if (RetryLib.tryLock(ctx.locks, key)) {
        try {
          switch (ctx.store.redemptions.get(id)) {
            case (?r) {
              if (r.status == #inProgress) {
                switch (RetryLib.dexAction(r.payout, now)) {
                  case (#resend) { ignore await sendPayout(ctx, id) };
                  case (#newAttempt) {
                    let next = RetryLib.newDexAttempt(ctx.dex.retry, #GR, ?r.payout, r.payout.request, now);
                    ctx.store.redemptions.add(id, { r with payout = next });
                    ignore await sendPayout(ctx, id);
                  };
                  case (#needsReview) {
                    ctx.store.redemptions.add(id, { r with status = #needsReview });
                  };
                  case (#done) {};
                };
              };
            };
            case null {};
          };
        } catch (_) {} finally {
          RetryLib.unlock(ctx.locks, key);
        };
      };
    };
  };

  public func startTimer<system>(ctx : GuaranteeContext) {
    let w = RetryLib.newWatch();
    ignore Timer.recurringTimer<system>(
      #seconds(RetryLib.TIMER_INTERVAL_SECONDS),
      func() : async () { await runRetriesWith(ctx, ?w) },
    );
  };

  // --- Admin review (#GR) ----------------------------------------------------------------

  // Admin "To review" rows (#GR, purchaseId = redemption id): redemption payouts
  // whose outcome is unknown after 23 h.
  public func reviewRows(store : Types.RedemptionStore) : [RetryTypes.TransferReview] {
    store.redemptions.values().filter(func(r : Types.Redemption) : Bool = r.status == #needsReview).map(
      func(r : Types.Redemption) : RetryTypes.TransferReview = RetryLib.dexReview(#GR, r.id, r.owner, r.payout)
    ).toArray();
  };

  // Admin: the payout under review arrived in `block`: #completed, the reserved
  // payout is settled.
  public func markArrived(store : Types.RedemptionStore, balances : DexTypes.DexBalances, canister : Principal, id : Types.RedemptionId, block : Nat) : RetryTypes.ReviewResult {
    let r = switch (store.redemptions.get(id)) {
      case (?r) r;
      case null return #err(#notFound);
    };
    if (r.status != #needsReview) return #err(#notUnderReview);
    DexLib.settleReserved(balances, canister, dexOf(r.token), reservedAmount(r));
    store.redemptions.add(id, { r with status = #completed(block); payout = { r.payout with outcome = #succeeded(block) } });
    #ok(());
  };

  // Admin: the payout under review did not arrive: the attempt is marked
  // failed, the redemption is back in progress and the timer opens a new
  // attempt (new memo suffix and created_at_time).
  public func markNotArrived(store : Types.RedemptionStore, id : Types.RedemptionId) : RetryTypes.ReviewResult {
    let r = switch (store.redemptions.get(id)) {
      case (?r) r;
      case null return #err(#notFound);
    };
    if (r.status != #needsReview) return #err(#notUnderReview);
    let text = "Marked as not arrived by an administrator";
    store.redemptions.add(id, { r with status = #inProgress; payout = { r.payout with outcome = #failed(text); lastError = ?text } });
    #ok(());
  };
};
