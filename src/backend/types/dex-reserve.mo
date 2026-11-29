import List "mo:core/List";
import Dex "dex";
import Batch "dex-batch";

// DEX lot 6: reserve check (internal DEX totals against the ledger balances)
// and the DEX-specific pause. Separate from sale.salesPaused.
//
// Correctif (aperçu) : le contrôle de réserve des avoirs DEX ne lit plus le
// compte qui reçoit le frais de transfert du TTTI-T (FEE-COLLECTOR). Ce compte
// peut être vidé ou ses fonds transférés ailleurs, donc le contrat ne peut plus
// le voir. À la place, le montant attendu (owed) est ajusté après chaque
// transaction pour intégrer le frais réellement payé, sans dépendre du solde du
// compte qui reçoit le frais. Un écart de réserve n'est plus un #shortfall
// bloquant : il reste mesuré, enregistré et affiché à l'admin (information
// seulement), sans mettre le DEX en pause ni refuser la reprise ni le mint.
module {
  // Nanoseconds since the epoch (Time.now()).
  public type Timestamp = Int;

  // TTTI-T, ICP, ckBTC, ckETH, ckUSDC, ckUSDT.
  public type DexToken = Dex.DexToken;

  // #ok = ledger total equals the internal total; #surplus = ledger total is
  // higher; #shortfall = ledger total is lower than the internal total.
  public type ReserveStatus = { #ok; #surplus; #shortfall };

  // One token of a check, for the DEX holdings account of that token only.
  // internalTotal = pool reserves + protocol fee amounts + router set-aside +
  // user balances (available + reserved) of that token; ledgerTotal = the
  // balance of the custody account plus the legacy deposit and pool
  // subaccounts (and the TTTI-T injection account) on the token's ledger.
  public type TokenReserveResult = {
    token : DexToken;
    internalTotal : Nat; // base units
    ledgerTotal : Nat; // base units
    difference : Int; // ledgerTotal - internalTotal
    status : ReserveStatus;
  };

  // PTM-10d: per-token balance breakdown. `total` is the guard: what the
  // contract must hold of the token. total = poolReserves + guarantees +
  // creatorHoldings + dexBalances + permanentLiquidity + requestDeposits +
  // auctionDeposits + inFlight + feeAdjustment. All amounts are base units of
  // `token`. `guarantees` is the Guarantee reserve (ckUSDC / ckUSDT) plus the
  // legacy guarantee amounts of earlier mints, which are read-only history.
  //
  // Correctif : `feeAdjustment` is the TTTI-T transfer fee actually paid from a
  // counted account (0 for every other token). It is added to the owed side so
  // the ledger total — which no longer reads the fee-collector account — stays
  // symmetric. The fee-collector balance is never read.
  public type TokenBalanceBreakdown = {
    token : DexToken;
    poolReserves : Nat; // reserves of the native pools
    guarantees : Nat; // Guarantee reserve plus read-only legacy guarantee amounts
    creatorHoldings : Nat; // declared creator holdings and set-aside fees
    dexBalances : Nat; // user DEX balances (available + reserved)
    permanentLiquidity : Nat; // set aside, not yet injected into a pool
    requestDeposits : Nat; // pair-request deposits
    auctionDeposits : Nat; // auction bid deposits
    inFlight : Nat; // operations started and not settled
    feeAdjustment : Nat; // TTTI-T transfer fee paid from a counted account
    total : Nat; // sum of the nine parts above
    ledgerBalance : Nat; // balance read on the token's ledger
    difference : Int; // ledgerBalance - total
    status : ReserveStatus;
  };

  // Public snapshot of the breakdowns, one per token. checkedAt = time of the
  // check it comes from (0 before any check). complete = every account of the
  // check was read (false while a batched run is in progress or before a check).
  public type DexBalanceBreakdownSnapshot = {
    tokens : [TokenBalanceBreakdown];
    checkedAt : Timestamp;
    complete : Bool;
  };

  // Accounts compared separately, each against its own obligations only.
  // #dexHoldings = custody + legacy DEX subaccounts per token; #requestDeposits
  // = pair-request deposit account (TTTI-T); #mintFee = MINT_FEE account per
  // paid token; #protocolFees = PROTOCOL_FEES account (ICP); #auctionDeposits =
  // auction bid custody account per paid token (PTM-6a).
  public type AccountKind = { #dexHoldings; #requestDeposits; #mintFee; #protocolFees; #auctionDeposits };

  // The latest result of one account and token.
  // Correctif : `feeAdjustment` is the TTTI-T transfer fee paid from a counted
  // account, already included in `owed` (0 for every other token).
  public type AccountResult = {
    kind : AccountKind;
    accountLabel : Text; // English label shown on the admin screen
    token : DexToken;
    ledgerBalance : Nat; // base units
    owed : Nat; // base units, this account's own obligations (fee included)
    feeAdjustment : Nat; // TTTI-T transfer fee paid from a counted account
    difference : Int; // ledgerBalance - owed
    status : ReserveStatus;
    checkedAt : Timestamp;
  };

  public type AccountRef = {
    kind : AccountKind;
    accountLabel : Text;
    token : DexToken;
  };

  // A confirmed account mismatch kept in the account history (newest last).
  public type AccountMismatch = {
    id : Nat;
    at : Timestamp;
    kind : AccountKind;
    accountLabel : Text;
    token : DexToken;
    owed : Nat;
    ledgerBalance : Nat;
  };

  public type LastError = {
    message : Text; // exact text
    at : Timestamp;
  };

  // The last check. checkedAt = time of the last attempt. results = the
  // per-token results of the last check that read every ledger (a failed
  // attempt keeps the previous results, sets `error` and leaves lastSuccessAt
  // unchanged). A successful attempt clears `error`.
  public type ReserveCheck = {
    checkedAt : Timestamp;
    results : [TokenReserveResult];
    lastSuccessAt : ?Timestamp;
    error : ?LastError;
  };

  // A confirmed mismatch kept in the history (newest last, ids from 0).
  public type Mismatch = {
    id : Nat;
    at : Timestamp;
    token : DexToken;
    internalTotal : Nat;
    ledgerTotal : Nat;
  };

  // Why the DEX was paused.
  public type PauseReason = {
    token : DexToken;
    internalTotal : Nat;
    ledgerTotal : Nat;
    at : Timestamp;
  };

  // Who resumed the DEX and when (kept after the resume).
  public type ResumeRecord = {
    by : Principal;
    at : Timestamp;
  };

  // DEX-specific pause flag, kept across upgrades.
  public type PauseState = {
    var paused : Bool;
    var reason : ?PauseReason;
    var resumed : ?ResumeRecord;
  };

  // Stable state of the reserve check and the DEX pause.
  // lastCheck.results and history keep the per-token DEX holdings view; the
  // per-account view is in accounts and accountHistory.
  public type DexReserveStore = {
    var lastCheck : ?ReserveCheck;
    history : List.List<Mismatch>;
    pause : PauseState;
    var accounts : [AccountResult];
    accountHistory : List.List<AccountMismatch>;
    var pauseAccount : ?AccountRef;
  };

  // One check at a time. Transient.
  public type CheckLock = { var busy : Bool };

  // --- API boundary ----------------------------------------------------------

  public type DexPauseView = {
    paused : Bool;
    reason : ?PauseReason;
    resumed : ?ResumeRecord;
    account : ?AccountRef; // account that caused the pause
  };

  // Result of runDexReserveCheck: the stored check plus the latest result of
  // every account.
  public type ReserveCheckView = {
    checkedAt : Timestamp;
    results : [TokenReserveResult];
    lastSuccessAt : ?Timestamp;
    error : ?LastError;
    accounts : [AccountResult];
    // PTM-9e: where the batched run stands (one batch per call; the timer
    // resumes the cursor at the next tick).
    progress : Batch.ReserveProgress;
  };

  // Public: lets the pools page show a notice.
  public type PublicDexPause = {
    paused : Bool;
    reasonToken : ?DexToken;
  };

  public type DexReserveStatus = {
    lastCheck : ?ReserveCheck;
    // Accounts with #shortfall in accounts.
    unresolvedShortfallCount : Nat;
    checkInProgress : Bool;
    pause : DexPauseView;
    history : [Mismatch]; // oldest first
    accounts : [AccountResult];
    accountHistory : [AccountMismatch]; // oldest first
    // PTM-9e: cursor of the batched run and the alert raised when a run
    // finished with zero accounts compared while there were accounts to compare
    // (null when none; cleared by a later run that compares at least one).
    progress : Batch.ReserveProgress;
    alert : ?Batch.ReserveAlert;
    // PTM-9f: daily batched re-read of the accounts swept to zero.
    excludedReread : Batch.ExcludedRereadProgress;
    // Weekly full audit schedule and the last gap recorded per account (full
    // audit, payout-time check or post-movement re-read).
    schedule : AuditSchedule;
    lastGaps : [AccountGap];
    // Every payout-time read and every completed post-movement re-read, gap
    // zero included, oldest first (last 50, not kept across upgrades).
    reads : [ReserveRead];
  };

  public type ReadStage = { #payout; #reread };

  // One read of an account outside the full audit, base units.
  // #payout: `debit` = what leaves the paying account (amount sent + ledger
  // fee), `paying` = its real balance, `covered` = paying >= debit.
  // `compared` = the real balance of the account was compared with its own
  // obligations: `real`, `owed`, `gap` = owed - real (0 when real >= owed).
  // Not compared (DEX holdings read across several ledger accounts, or an
  // operation of the token in flight): `real` = paying, gap 0; the account is
  // queued and its comparison comes as a #reread record.
  // #reread: debit 0, paying = real, covered = real >= owed, compared = true.
  public type ReserveRead = {
    at : Timestamp;
    stage : ReadStage;
    kind : AccountKind;
    accountLabel : Text;
    token : DexToken;
    debit : Nat;
    paying : Nat;
    covered : Bool;
    compared : Bool;
    real : Nat;
    owed : Nat;
    gap : Nat;
  };

  // Full audit of every account: once every `intervalSeconds` (7 days), or on
  // demand by the admin. lastStartedAt = start of the last run; lastFullCheckAt
  // = end of the last finished run; nextFullCheckAt = lastStartedAt + interval
  // (null before any run: the next hourly tick starts one).
  public type AuditSchedule = {
    frequency : Text; // "weekly"
    intervalSeconds : Nat;
    lastStartedAt : ?Timestamp;
    lastFullCheckAt : ?Timestamp;
    nextFullCheckAt : ?Timestamp;
    pendingRereads : Nat; // accounts queued for the post-movement re-read
    lastRereadAt : ?Timestamp; // last post-movement re-read pass (not kept across upgrades)
  };

  // Last recorded gap of one account: real < owed (gap = owed - real), base units.
  public type AccountGap = {
    at : Timestamp;
    kind : AccountKind;
    accountLabel : Text;
    token : DexToken;
    real : Nat;
    owed : Nat;
    gap : Nat;
  };

  // Payout-time check of the paying account. #notCovered = its real ledger
  // balance is below the debit that leaves it (amount sent + ledger fee, in
  // `amount`): the payout is refused.
  public type PayoutCheck = {
    #covered;
    #notCovered : { accountBalance : Nat; amount : Nat };
  };

  // Reads the paying account of a payout just before it is sent. `debit` =
  // amount sent + ledger fee (what leaves the paying account).
  public type PayoutGuard = (kind : AccountKind, token : DexToken, debit : Nat) -> async PayoutCheck;

  // Late-bound guard for contexts built before the reserve context (transient).
  public type PayoutGuardRef = { var check : ?PayoutGuard };

  public type DexReserveError = {
    #unauthorized; // caller is not an admin
    #checkInProgress;
    #notPaused; // resumeDex while the DEX is not paused
    #checkFailed : Text; // a ledger balance could not be read
  };
};
