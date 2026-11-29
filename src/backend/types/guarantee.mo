import Map "mo:core/Map";
import Common "common";
import Dex "dex";
import Pay "pay-token";
import Retry "retry";

// PTM-11 / PTM-11b: the GUARANTEE RESERVE and its redemption. 10 000 USD per
// TTTI-T minted is held, in USD terms and without any conversion, in the token
// the minter paid in (ICP, ckBTC, ckETH, ckUSDC or ckUSDT) in the dedicated per-token
// internal guarantee accounts of the common custody. Any holder, minter or not, redeems
// TTTI-T against that reserve for at most 10 000 USD per TTTI-T, with no
// protocol fee; ledger fees are taken from the amounts remitted.
// Returned TTTI-T go to a dedicated contract-held account and stay out of
// circulation until the auctions; nothing is burned.
module {
  public type Account = Common.Account;
  public type PayToken = Pay.PayToken;
  public type DexToken = Dex.DexToken;
  public type Timestamp = Int; // ns (Time.now())
  public type RedemptionId = Nat; // the global transfer number n of the payout memo TTTI-GR-<n>
  public type TokenKey = Text; // "icp", "ckbtc", "ckusdc", "ckusdt"

  // Rule of a quote: parity (10 000 USD per TTTI-T) or the proportional share of the reserve, whichever is smaller.
  public type ReserveRedeemRule = { #parity; #reserveShare };

  // PTM-11: one payout line of a quote, in one reserve token (ICP, ckBTC, ckETH, ckUSDC, ckUSDT).
  // No protocol fee; the token ledger fee is taken from the amount remitted:
  // the reserve is debited `amount` (gross), the holder receives
  // netAmount = amount - ledgerFee. Only lines with amount > ledgerFee.
  public type ReservePayoutLine = {
    token : PayToken;
    amount : Nat; // gross token base units debited from the reserve
    ledgerFee : Nat; // token ledger fee, taken from `amount`
    netAmount : Nat; // amount - ledgerFee, received by the holder
    valueUsdE8 : Nat; // amount (gross) at rateUsdE8
    netValueUsdE8 : Nat; // netAmount at rateUsdE8
    rateUsdE8 : Nat; // USD e8 per whole token
  };

  // A token part whose gross amount is at or below its ledger fee: not paid,
  // left aside in the reserve (nothing debited, nothing sent).
  public type ReserveLeftAsideLine = {
    token : PayToken;
    amount : Nat; // gross token base units, <= ledgerFee
    ledgerFee : Nat;
    valueUsdE8 : Nat; // amount at the token rate
  };

  // PTM-11: preview of redeeming `tttiAmount` against the Guarantee reserve. No
  // protocol fee; ledger fees are taken from the amounts remitted. The TTTI-T
  // ledger fee of the pull is taken from tttiAmount: tttiNetAmount =
  // tttiAmount - tttiTransferFee reaches the contract and is the payout base.
  // payoutUsdE8 = min(parityUsdE8, proportionalUsdE8) on tttiNetAmount, split
  // over the reserve tokens in proportion to the reserve composition.
  public type RedeemQuote = {
    tttiAmount : Nat; // x, TTTI-T base units (e8) requested
    tttiTransferFee : Nat; // TTTI-T ledger fee of the pull, taken from x
    tttiNetAmount : Nat; // x - tttiTransferFee, TTTI-T reaching the contract, payout base
    tttiAllowanceRequired : Nat; // = tttiAmount (x), ICRC-2 approval to the contract
    rule : ReserveRedeemRule;
    parityUsdE8 : Nat; // 10 000 USD x tttiNetAmount
    proportionalUsdE8 : Nat; // (reserve USD / circulation outside the contract) x tttiNetAmount
    payoutUsdE8 : Nat; // min(parity, proportional share), gross
    netPayoutUsdE8 : Nat; // sum of the payout lines' netValueUsdE8
    reserveUsdE8 : Nat; // reserve value, all tokens
    reservePerTtti : ?Nat; // USD e8 per whole TTTI-T; null when the circulation is zero
    circulationOutside : Nat; // TTTI-T base units outside the contract
    payouts : [ReservePayoutLine]; // one per reserve token whose gross amount exceeds its ledger fee
    leftAside : [ReserveLeftAsideLine]; // token parts at or below their ledger fee, not paid
  };

  // Result of redeemGuarantee: the payouts (one Redemption per paid token) and
  // the token parts left aside because they did not exceed their ledger fee.
  public type RedeemResult = {
    redemptions : [Redemption];
    leftAside : [ReserveLeftAsideLine];
  };

  // PTM-11: one reserve token in the reserve view.
  public type ReserveTokenLine = {
    token : PayToken; // #icp, #ckbtc, #ckusdc or #ckusdt
    balance : Nat; // balance of the dedicated guarantee account, token base units
    rateUsdE8 : ?Nat; // null when absent or expired
    valueUsdE8 : Nat; // balance at rateUsdE8; 0 without a rate
  };

  // PTM-11: kept for compatibility; no longer used (ICP / ckBTC count in the reserve).
  public type LegacyGuaranteeBalance = {
    token : PayToken;
    balance : Nat;
  };

  // PTM-11: the Guarantee reserve. Invariant: reserveUsdE8 >= 10 000 USD x
  // TTTI-T in circulation outside the contract (requiredUsdE8).
  public type ReserveView = {
    perToken : [ReserveTokenLine];
    reserveUsdE8 : Nat;
    circulationOutside : Nat; // TTTI-T base units
    reservePerTtti : ?Nat; // USD e8 per whole TTTI-T; null when the circulation is zero
    requiredUsdE8 : Nat; // 10 000 USD x circulationOutside
    invariantHolds : Bool; // reserveUsdE8 >= requiredUsdE8
    shortfallUsdE8 : Nat; // requiredUsdE8 - reserveUsdE8, 0 when none
    legacyPending : [LegacyGuaranteeBalance]; // always empty: kept for compatibility
    // LOANS-1: perToken and reserveUsdE8 count the liquid guarantee accounts
    // plus the principal of the loans in progress (lent, per token). Only the
    // liquid part pays redemptions.
    liquidUsdE8 : Nat;
    lentUsdE8 : Nat;
    lent : [ReserveTokenLine];
  };

  // PTM-11: kept for compatibility; convertLegacyGuarantees converts nothing any more.
  public type LegacyConversion = {
    tokenIn : PayToken; // #icp or #ckbtc
    amountIn : Nat;
    amountOut : Nat; // ckUSDC credited to the Guarantee reserve
  };

  // A redemption pays one Redemption per reserve token (leg); the first leg
  // carries tttiAmount, the other legs carry tttiAmount = 0, all share the same
  // tttiPullBlock. Recorded with its memo and created_at_time before the first
  // await, in the same message as the TTTI-T pull, so the person never keeps
  // both. The payout is sent from the token custody account and resent /
  // renewed by lib/retry.mo (memo TTTI-GR-<n>, renewals -<m>); #needsReview
  // after 23 h of unknown outcome. thirdPartyFee is the token ledger fee, taken
  // from the gross amount; netAmount (gross - fee) is what the holder receives.
  // Gross = netAmount + thirdPartyFee (stored shape unchanged).
  public type Redemption = {
    id : RedemptionId;
    owner : Principal;
    account : Account; // TTTI-T pulled from, payout sent to
    token : PayToken;
    tttiAmount : Nat;
    tttiPullBlock : ?Nat; // TTTI-T ledger block of the pull to the returned account
    rateUsdE8 : ?Nat;
    thirdPartyFee : Nat;
    netAmount : Nat;
    createdAt : Timestamp;
    payout : Retry.DexTransferAttempt; // current attempt: memo, created_at_time, sends, outcome
    status : Dex.DexTransferStatus; // #completed carries the payout block
  };

  public type RedemptionStore = {
    redemptions : Map.Map<RedemptionId, Redemption>;
  };

  // Dedicated internal reserve account, one per token, in the common custody.
  // Stored: token key ("tttiT", "icp", "ckbtc", "ckusdc", "ckusdt") -> balance in
  // the token's base units. The mint and the auction settlement credit it; a
  // redemption debits only it. Funds stay in the common custody; this is the
  // internal account that owns them.
  public type GuaranteeAccountStore = Map.Map<TokenKey, Nat>;

  // Public: balance of the dedicated account of one token.
  public type GuaranteeAccountView = {
    token : DexToken;
    accountBalance : Nat;
  };

  public type GuaranteeError = {
    #anonymous;
    #salesPaused; // refused before any lock, transfer or external call
    #acknowledgementRequired; // the stored wallet-terms acceptance is not the current version; refused before any transfer
    #amountTooSmall; // zero, or a payout line would not cover its ledger fee
    #amountExceedsCirculation : { requested : Nat; circulation : Nat }; // PTM-11: the only refusal on the amount
    #reserveEmpty; // PTM-11: no reserve to pay from
    #rateUnavailable : PayToken; // a reserve token rate is absent or expired, refused before any transfer
    // ORACLE-JIT: a reserve token's rate could not be read fresh just before
    // the redemption (read less than 30 s ago, control from the other source
    // read less than 5 minutes ago and within 2 %), and the tokens with a fresh
    // rate do not cover 10 000 USD x the circulation alone. `detail` is the
    // exact cause in English. Refused before any transfer.
    #rateNotFresh : { token : PayToken; detail : Text };
    #tttiBalanceInsufficient : { balance : Nat; required : Nat };
    #allowanceInsufficient : { allowance : Nat; required : Nat };
    #slippage : { expectedPayoutUsdE8 : Nat; payoutUsdE8 : Nat }; // PTM-11
    #redemptionInProgress; // one redemption at a time per caller
    #payoutBelowLedgerFees : { leftAside : [ReserveLeftAsideLine] }; // no token part exceeds its ledger fee: amount too small to cover fees, refused before any transfer
    #nothingToConvert; // PTM-11: no legacy guarantee left to convert
    #conversionFailed : Text; // PTM-11: router conversion refused, nothing moved
    #pullFailed : Text;
    #callFailed : Text;
    // LOANS-1: part of the reserve is lent; its liquid part does not cover
    // this payout now. Nothing moved; the lent part comes back as the loans
    // are repaid or liquidated.
    #reserveLiquidityLent : { liquidUsdE8 : Nat; payoutUsdE8 : Nat };
  };

  // The Guarantee reserve gap, informational only. A shortfall no longer pauses the
  // DEX nor refuses the mint: the mint credits the reserve. Exposed to the admin
  // and publicly; never a blocking state.
  public type ReserveGapView = {
    reserveUsdE8 : Nat;
    requiredUsdE8 : Nat;
    shortfallUsdE8 : Nat;
    circulationOutside : Nat;
    bookValueUsdE8 : Nat; // sum(units x average entry rate), all reserve tokens
    coverageBps : ?Nat; // bookValueUsdE8 / requiredUsdE8 in basis points (10 000 = 100 %); null when the circulation is zero
    coverageShortfallUsdE8 : Nat; // requiredUsdE8 - bookValueUsdE8, 0 when the index is at or above 100 %
    coverageShortfall : Bool; // true only when coverageBps < 10 000
  };

  // Stored: token key ("icp", "ckbtc", "cketh", "ckusdc", "ckusdt") -> average
  // entry rate in USD e8 per whole token of the units held in the Guarantee
  // reserve. Weighted average updated on every inflow (mint, auction
  // settlement, admin top-up at the current rate): new = (units x avg + amount x
  // rate) / (units + amount). Outflows leave it unchanged. No per-entry
  // register. Never used to pay or value a redemption.
  public type ReserveEntryRateStore = Map.Map<TokenKey, Nat>;

  // Public: one reserve token in the coverage view.
  public type CoverageTokenLine = {
    token : PayToken; // #icp, #ckbtc, #cketh, #ckusdc or #ckusdt
    decimals : Nat;
    units : Nat; // held units, token base units (balance of the dedicated guarantee account)
    avgEntryRateUsdE8 : Nat; // USD e8 per whole token; 0 when nothing was ever recorded
    bookValueUsdE8 : Nat; // units x avgEntryRateUsdE8 / 10^decimals
    rateUsdE8 : ?Nat; // current usable stored rate; null when absent or expired
    marketValueUsdE8 : ?Nat; // units at rateUsdE8; null without a usable rate
    dropUsdE8 : ?Nat; // units x (avgEntryRateUsdE8 - rateUsdE8) / 10^decimals when the current rate is below the average entry rate, 0 otherwise; null without a usable rate. Informational: the share of the redemption gap caused by this token's drop
  };

  // Public: the coverage index of the Guarantee reserve.
  // coverage = sum(units x average entry rate) / (10 000 USD x TTTI-T
  // circulating outside the contract). Informational; the redemption payout
  // rule is unchanged and uses current rates only.
  public type ReserveCoverageView = {
    perToken : [CoverageTokenLine]; // ICP, ckBTC, ckETH, ckUSDC, ckUSDT
    bookValueUsdE8 : Nat; // sum of the book values
    marketValueUsdE8 : Nat; // sum of the market values at current rates (lines without a rate count 0)
    circulationOutside : Nat; // TTTI-T base units
    requiredUsdE8 : Nat; // 10 000 USD x circulationOutside
    coverageBps : ?Nat; // basis points, 10 000 = 100 %; null when the circulation is zero
    coverageE8 : ?Nat; // same ratio in e8 (100 000 000 = 100 %); null when the circulation is zero
    redemptionValuePerTtti : ?Nat; // USD e8 per whole TTTI-T = min(10 000 USD, market reserve / circulation); null when the circulation is zero
    shortfall : Bool; // true only when coverageBps < 10 000
    shortfallUsdE8 : Nat; // requiredUsdE8 - bookValueUsdE8, 0 when none
    redemptionGapPerTtti : ?Nat; // USD e8 per whole TTTI-T = 10 000 USD - redemptionValuePerTtti; 0 when redemptions pay the full 10 000 USD; null when the circulation is zero. Informational, never blocking
    dropUsdE8 : Nat; // sum of the per-token dropUsdE8 (lines without a rate count 0)
  };

  // Admin, read-only: for one reserve token, the amount that alone covers the
  // whole current shortfall at the current usable stored rate, rounded up.
  public type ReserveFillLine = {
    token : PayToken;
    decimals : Nat; // token decimals used for the conversion
    rateUsdE8 : ?Nat; // USD e8 per whole token; null when absent or expired
    amount : ?Nat; // token base units, ceil(shortfall x 10^decimals / rate); null without a usable rate; 0 when covered
    valueUsdE8 : ?Nat; // USD e8 value of amount at rateUsdE8 (>= shortfallUsdE8); null without a usable rate
    ledgerFee : Nat; // token ledger fee paid on top of amount by the transfer_from
    approveAmount : ?Nat; // amount + ledgerFee, the ICRC-2 approval to give; null without a usable rate; 0 when covered
    avgEntryRateUsdE8 : Nat; // current average entry rate of the token, USD e8 per whole token
    coverageAmount : ?Nat; // token base units that, credited at rateUsdE8, bring the coverage index back to 100 %: ceil(coverageShortfall x 10^decimals / rate); null without a usable rate; 0 when at or above 100 %
    coverageValueUsdE8 : ?Nat; // coverageAmount at rateUsdE8; null without a usable rate
    coverageApproveAmount : ?Nat; // coverageAmount + ledgerFee; null without a usable rate; 0 when at or above 100 %
  };

  // Admin, read-only: the current shortfall and, per reserve token, the amount
  // needed to fill it.
  public type ReserveFillView = {
    shortfallUsdE8 : Nat;
    reserveUsdE8 : Nat;
    requiredUsdE8 : Nat;
    lines : [ReserveFillLine]; // ICP, ckBTC, ckUSDC, ckUSDT, ckETH
    bookValueUsdE8 : Nat; // sum(units x average entry rate)
    coverageBps : ?Nat; // null when the circulation is zero
    coverageShortfallUsdE8 : Nat; // requiredUsdE8 - bookValueUsdE8, 0 when none
    coverageShortfall : Bool; // true only when coverageBps < 10 000
  };

  // Admin top-up of the Guarantee reserve: one ICRC-2 transfer_from of `amount`
  // from the admin's default account into the token's DEX custody account
  // (memo TTTI-RT-<id>); on success the contract's DEX balance and the
  // Guarantee reserve of that token are credited by `amount`. Recorded only
  // when the transfer succeeded.
  public type ReserveTopUp = {
    id : Nat; // global transfer number n of the memo TTTI-RT-<n>
    token : PayToken;
    amount : Nat; // token base units credited to the Guarantee reserve
    admin : Principal;
    at : Timestamp;
    block : Nat; // ledger block of the transfer_from
  };

  // Stored: id -> top-up.
  public type ReserveTopUpStore = Map.Map<Nat, ReserveTopUp>;

  public type ReserveTopUpError = {
    #notAdmin;
    #amountTooSmall; // zero
    #transferInProgress; // one top-up or DEX deposit per (caller, token) at a time
    #insufficientAllowance : { allowance : Nat; required : Nat }; // required = amount + ledger fee
    #insufficientFunds : { balance : Nat };
    #ledgerError : Text; // other ledger refusal, nothing credited
    #callFailed : Text; // no ledger reply: outcome unknown, nothing credited
  };
};
