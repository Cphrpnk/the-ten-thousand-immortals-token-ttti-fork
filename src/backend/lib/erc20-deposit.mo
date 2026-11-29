import Array "mo:core/Array";
import Int "mo:core/Int";
import Iter "mo:core/Iter";
import List "mo:core/List";
import Map "mo:core/Map";
import Nat "mo:core/Nat";
import Nat8 "mo:core/Nat8";
import Order "mo:core/Order";
import Principal "mo:core/Principal";
import Set "mo:core/Set";
import Text "mo:core/Text";
import Time "mo:core/Time";
import Timer "mo:core/Timer";
import Erc20 "../types/erc20-deposit";
import MintTypes "../types/liquidity-mint";
import Pay "../types/pay-token";
import RetryTypes "../types/retry";
import SaleLib "presale";
import RetryLib "retry";
import MinterLib "ckerc20-minter";
import PayTokenLib "pay-token";
import DexLib "dex";
import LiquidityMintLib "liquidity-mint";

// USDT and USDC deposits from Ethereum through the ckETH minter and its
// ckERC20 helper contract. The user sends the ERC-20 to the helper contract
// with this canister (purchase) or their own principal (wallet) and a 32 byte
// subaccount; the minter mints ckUSDT / ckUSDC to that account. Deposits are
// detected from the ledger balance of the destination, never from a minter
// call, and each ledger credit is tracked exactly once. Mirrors
// lib/btc-deposit.mo.
module {
  public type Erc20DepositStore = Erc20.Erc20DepositStore;
  public type DepositTracking = Erc20.DepositTracking;
  public type Erc20Token = Erc20.Erc20Token;
  public type Erc20DepositResult = Erc20.Erc20DepositResult;
  public type MyErc20Deposits = Erc20.MyErc20Deposits;
  public type Erc20DepositInfoResult = Erc20.Erc20DepositInfoResult;

  public let MINTER_ID : Text = MinterLib.MINTER_ID;
  public let SUGGESTED_POLL_SECONDS : Nat = 60;
  public let RETRY_TIMER_SECONDS : Nat = 600;
  // At most this many ledger checks per timer tick.
  public let MAX_CHECKS_PER_TICK : Nat = 25;
  // The timer skips a tracking checked less than 5 minutes ago (ns).
  let RECENT_CHECK_NS : Int = 300_000_000_000;
  // A temporary cause that lasts longer than 24 hours since the first
  // detection ends in the automatic refund.
  let TEMP_CAUSE_WINDOW_NS : Int = 86_400_000_000_000;
  // First byte of every deposit subaccount (BTC uses 0xBD).
  let SUBACCOUNT_TAG : Nat8 = 0xE2;

  let TOKENS : [Erc20Token] = [#usdt, #usdc, #eth];

  let EMPTY : Erc20.TokenTrackings = { usdt = null; usdc = null; eth = null };

  // Defaults while the minter was never read.
  let USDT_ETH : Text = "0xdAC17F958D2ee523a2206206994597C13D831ec7";
  let USDC_ETH : Text = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";

  type TransferContext = RetryLib.TransferContext;

  // --- ckETH minter client (never traps; a rejected call becomes #err) -------

  public type Minter = MinterLib.Minter;

  public func minter() : Minter = MinterLib.minter();

  public func getMinterInfo() : async { #ok : Erc20.MinterInfo; #err : Text } {
    await MinterLib.getMinterInfo();
  };

  func symbolToken(symbol : Text) : ?Erc20Token {
    switch (symbol) {
      case "ckUSDT" ?#usdt;
      case "ckUSDC" ?#usdc;
      case "ckETH" ?#eth;
      case _ null;
    };
  };

  // Re-reads get_minter_info into store.minterInfo; keeps the old cache on failure.
  // Calls the minter directly (one message, no self-call wrapper).
  public func refreshMinterInfo(store : Erc20DepositStore) : async* () {
    let read : { #ok : Erc20.MinterInfo; #err : Text } = try { #ok(await MinterLib.minter().get_minter_info()) } catch (e) { #err(e.message()) };
    switch (read) {
      case (#ok(info)) {
        let supported = switch (info.supported_ckerc20_tokens) {
          case (?s) s;
          case null return;
        };
        let minimums = switch (info.minimum_deposit_amounts) { case (?m) m; case null [] };
        let facts = List.empty<Erc20.TokenFacts>();
        for (s in supported.values()) {
          switch (symbolToken(s.ckerc20_token_symbol)) {
            case (?token) {
              let wanted = s.erc20_contract_address.toLower();
              let min = switch (minimums.find(func(m : Erc20.MinimumDepositAmount) : Bool = m.erc20_contract_address.toLower() == wanted)) {
                case (?m) ?m.minimum_deposit_amount;
                case null null;
              };
              facts.add({
                token;
                symbol = s.ckerc20_token_symbol;
                ethContractAddress = s.erc20_contract_address;
                ledgerId = s.ledger_canister_id;
                minDepositAmount = min;
              });
            };
            case null {};
          };
        };
        // Native ETH (ckETH) has no ERC-20 contract: its fact carries the ckETH
        // ledger and the ETH minimum deposit (wei) from get_minter_info.
        switch (info.cketh_ledger_id) {
          case (?ledger) {
            facts.add({
              token = #eth;
              symbol = "ckETH";
              ethContractAddress = "";
              ledgerId = ledger;
              minDepositAmount = info.minimum_eth_deposit_amount;
            });
          };
          case null {};
        };
        store.minterInfo := ?{
          helperContractAddress = info.deposit_with_subaccount_helper_contract_address;
          ethHelperContractAddress = info.eth_helper_contract_address;
          tokens = facts.toArray();
          fetchedAt = Time.now();
        };
      };
      case (#err(_)) {};
    };
  };

  // get_minter_info is read again only when the cached copy is older than 1 h (ns).
  let MINTER_INFO_TTL_NS : Int = 3_600_000_000_000;

  // Reads get_minter_info only when the cached copy is absent or older than 1 h.
  func refreshMinterInfoIfStale(store : Erc20DepositStore) : async* () {
    let stale = switch (store.minterInfo) {
      case (?info) { Time.now() - info.fetchedAt >= MINTER_INFO_TTL_NS };
      case null { true };
    };
    if (stale) await* refreshMinterInfo(store);
  };

  // --- Facts and derivations --------------------------------------------------

  // ckUSDT for #usdt, ckUSDC for #usdc, ckETH for #eth.
  public func payToken(token : Erc20Token) : Pay.PayToken {
    switch (token) { case (#usdt) #ckusdt; case (#usdc) #ckusdc; case (#eth) #cketh };
  };

  func dexToken(token : Erc20Token) : RetryTypes.DexToken {
    switch (token) { case (#usdt) #ckusdt; case (#usdc) #ckusdc; case (#eth) #cketh };
  };

  func blockLedger(token : Erc20Token) : MinterLib.BlockLedger {
    actor (PayTokenLib.ledgerId(payToken(token)).toText());
  };

  func ledgerFee(token : Erc20Token) : Nat = PayTokenLib.expectedFee(payToken(token));

  // 32 bytes: [0xE2, principal length, principal bytes, zero padding].
  public func depositSubaccount(owner : Principal) : Blob {
    let bytes = owner.toBlob().toArray();
    let n = bytes.size();
    Array.tabulate<Nat8>(
      32,
      func i = if (i == 0) SUBACCOUNT_TAG else if (i == 1) n.toNat8() else if (i < n + 2) bytes[Nat.sub(i, 2)] else 0,
    ).toBlob();
  };

  // The principal as the helper contract takes it: [length, bytes, zero padding].
  func principalBytes32(p : Principal) : Blob {
    let bytes = p.toBlob().toArray();
    let n = bytes.size();
    Array.tabulate<Nat8>(32, func i = if (i == 0) n.toNat8() else if (i <= n) bytes[Nat.sub(i, 1)] else 0).toBlob();
  };

  func zeroSubaccount() : Blob = Array.tabulate<Nat8>(32, func _ = 0).toBlob();

  func destination(owner : Principal, subaccount : Blob) : Erc20.Destination {
    let sub = RetryLib.hex(subaccount);
    {
      owner;
      subaccountHex = sub;
      ownerBytes32 = "0x" # RetryLib.hex(principalBytes32(owner));
      subaccountBytes32 = "0x" # sub;
    };
  };

  func factsOf(store : Erc20DepositStore, token : Erc20Token) : ?Erc20.TokenFacts {
    switch (store.minterInfo) {
      case (?c) { c.tokens.find(func(f : Erc20.TokenFacts) : Bool = f.token == token) };
      case null null;
    };
  };

  func failure(code : Erc20.Erc20DepositErrorCode, message : Text) : Erc20DepositResult {
    #Err({ code; message });
  };

  func supportedCheck(store : Erc20DepositStore, token : Erc20Token) : ?Erc20DepositResult {
    switch (store.minterInfo) {
      case (?_) {
        if (factsOf(store, token) == null) {
          ?failure(#tokenNotSupported, "The ckETH minter does not list " # PayTokenLib.symbol(payToken(token)) # " for deposits");
        } else null;
      };
      case null null;
    };
  };

  public func depositInfo(store : Erc20DepositStore, canister : Principal, owner : Principal, token : Erc20Token) : async* Erc20DepositInfoResult {
    if (owner.isAnonymous()) {
      return #Err({ code = #anonymousCaller; message = "Please sign in to get a deposit destination" });
    };
    await* refreshMinterInfoIfStale(store);
    let pt = payToken(token);
    let facts = factsOf(store, token);
    if (store.minterInfo != null and facts == null) {
      return #Err({ code = #tokenNotSupported; message = "The ckETH minter does not list " # PayTokenLib.symbol(pt) # " for deposits" });
    };
    let (ethContract, ledgerId, minimum) = switch (facts) {
      case (?f) { (f.ethContractAddress, f.ledgerId, f.minDepositAmount ?? 0) };
      case null { ((switch (token) { case (#usdt) USDT_ETH; case (#usdc) USDC_ETH; case (#eth) "" }), PayTokenLib.ledgerId(pt), 0) };
    };
    #Ok({
      token;
      symbol = PayTokenLib.symbol(pt);
      minterCanisterId = Principal.fromText(MINTER_ID);
      // #eth: the helper that takes principal and subaccount (the personal
      // deposit subaccount needs it), else the plain native ETH helper.
      helperContractAddress = switch (store.minterInfo) {
        case (?c) {
          switch (token) {
            case (#eth) { if (c.helperContractAddress != null) c.helperContractAddress else c.ethHelperContractAddress };
            case (_) c.helperContractAddress;
          };
        };
        case null null;
      };
      ethContractAddress = ethContract;
      ledgerId;
      decimals = PayTokenLib.expectedDecimals(pt);
      ledgerFee = ledgerFee(token);
      minDepositAmount = minimum;
      purchase = destination(canister, depositSubaccount(owner));
      wallet = destination(owner, zeroSubaccount());
      purchaseFeeBps = PayTokenLib.feeBps(pt);
      suggestedPollSeconds = SUGGESTED_POLL_SECONDS;
      infoFetchedAt = switch (store.minterInfo) { case (?c) ?c.fetchedAt; case null null };
    });
  };

  // --- Storage helpers -----------------------------------------------------------

  // Every tracking of both flows with its principal (OQL rows).
  public func trackingRows(store : Erc20DepositStore) : Iter.Iter<(Principal, DepositTracking)> {
    let out = List.empty<(Principal, DepositTracking)>();
    for (m in [store.purchases, store.wallets].values()) {
      for ((p, slots) in m.entries()) {
        switch (slots.usdt) { case (?t) out.add((p, t)); case null {} };
        switch (slots.usdc) { case (?t) out.add((p, t)); case null {} };
        switch (slots.eth) { case (?t) out.add((p, t)); case null {} };
      };
    };
    out.values();
  };

  public func kindText(k : Erc20.DepositKind) : Text {
    switch (k) { case (#purchase) "purchase"; case (#wallet) "wallet" };
  };

  public func tokenText(k : Erc20Token) : Text {
    switch (k) { case (#usdt) "usdt"; case (#usdc) "usdc"; case (#eth) "eth" };
  };

  public func stageText(s : Erc20.DepositStage) : Text {
    switch (s) {
      case (#awaitingDeposit) "awaitingDeposit";
      case (#ethTxDetected) "ethTxDetected";
      case (#confirming) "confirming";
      case (#ckTokenReceived) "ckTokenReceived";
      case (#minting) "minting";
      case (#delivered) "delivered";
      case (#refunded) "refunded";
      case (#error) "error";
    };
  };

  public func errorKindText(k : ?Erc20.DepositErrorKind) : ?Text {
    switch (k) {
      case (?#valueTooSmall) ?"valueTooSmall";
      case (?#minterUnavailable) ?"minterUnavailable";
      case (?#tokenNotSupported) ?"tokenNotSupported";
      case (?#other) ?"other";
      case (?#unrecoverable) ?"unrecoverable";
      case (?#refundFailed) ?"refundFailed";
      case (?#receivingWalletNotConfigured) ?"receivingWalletNotConfigured";
      case null null;
    };
  };

  // Newest conversion cause of a tracking (OQL), and whether any entry's is permanent.
  public func trackingCause(t : DepositTracking) : ?Text {
    switch (t.deposits.find(func(e : Erc20.DepositEntry) : Bool = e.conversionCause != null)) {
      case (?e) e.conversionCause;
      case null null;
    };
  };

  public func trackingCausePermanent(t : DepositTracking) : Bool {
    t.deposits.any(func(e : Erc20.DepositEntry) : Bool = e.causePermanent);
  };

  // Sum of one per-deposit amount over every entry of a tracking.
  public func total(t : DepositTracking, f : Erc20.DepositEntry -> Nat) : Nat {
    t.deposits.foldLeft(0, func(acc, e) = acc + f(e));
  };

  func slotOf(m : Erc20.TokenTrackings, token : Erc20Token) : ?DepositTracking {
    switch (token) { case (#usdt) m.usdt; case (#usdc) m.usdc; case (#eth) m.eth };
  };

  func getT(map : Map.Map<Principal, Erc20.TokenTrackings>, p : Principal, token : Erc20Token) : ?DepositTracking {
    switch (map.get(p)) { case (?m) slotOf(m, token); case null null };
  };

  func putT(map : Map.Map<Principal, Erc20.TokenTrackings>, p : Principal, token : Erc20Token, t : DepositTracking) {
    let m = map.get(p) ?? EMPTY;
    map.add(
      p,
      switch (token) {
        case (#usdt) { { m with usdt = ?t } };
        case (#usdc) { { m with usdc = ?t } };
        case (#eth) { { m with eth = ?t } };
      },
    );
  };

  func newTracking(kind : Erc20.DepositKind, token : Erc20Token, depositOwner : Principal, subaccount : Blob) : DepositTracking {
    {
      kind;
      token;
      depositOwner;
      depositSubaccountHex = RetryLib.hex(subaccount);
      stage = #awaitingDeposit;
      deposits = [];
      createdAt = Time.now();
      lastCheckedAt = null;
      errorKind = null;
      errorMessage = null;
    };
  };

  func newEntry(token : Erc20Token, index : Nat, paid : Nat, block : ?Nat, tx : ?Text) : Erc20.DepositEntry {
    let now = Time.now();
    {
      index;
      token;
      stage = #ckTokenReceived;
      paidAmount = paid;
      feeAmount = 0;
      netAmount = 0;
      tttiReceived = 0;
      refundedAmount = 0;
      conversionId = null;
      ledgerBlockIndex = block;
      ethTxHash = tx;
      detectedAt = now;
      updatedAt = now;
      errorKind = null;
      errorMessage = null;
      refund = null;
      conversionCause = null;
      causePermanent = false;
    };
  };

  func nextIndex(t : DepositTracking) : Nat {
    if (t.deposits.size() == 0) 0 else t.deposits[0].index + 1;
  };

  // Replaces the entry with the same index, else prepends it (newest first).
  func setEntry(t : DepositTracking, entry : Erc20.DepositEntry) : DepositTracking {
    let e = { entry with updatedAt = Time.now() };
    let deposits = if (t.deposits.any(func(d : Erc20.DepositEntry) : Bool = d.index == e.index)) {
      t.deposits.map(func(d : Erc20.DepositEntry) : Erc20.DepositEntry = if (d.index == e.index) e else d);
    } else [e].concat(t.deposits);
    { t with stage = deposits[0].stage; deposits };
  };

  func entryOf(store : Erc20DepositStore, caller : Principal, token : Erc20Token, index : Nat) : ?Erc20.DepositEntry {
    switch (getT(store.purchases, caller, token)) {
      case (?t) { t.deposits.find(func(e : Erc20.DepositEntry) : Bool = e.index == index) };
      case null null;
    };
  };

  func updateEntry(store : Erc20DepositStore, caller : Principal, token : Erc20Token, index : Nat, f : Erc20.DepositEntry -> Erc20.DepositEntry) {
    switch (getT(store.purchases, caller, token)) {
      case (?t) {
        switch (t.deposits.find(func(e : Erc20.DepositEntry) : Bool = e.index == index)) {
          case (?e) { putT(store.purchases, caller, token, setEntry(t, f(e))) };
          case null {};
        };
      };
      case null {};
    };
  };

  // --- Accounting of what the deposit subaccount holds ----------------------------

  func refundOpen(e : Erc20.DepositEntry) : Bool {
    switch (e.refund) {
      case (?r) {
        switch (r.attempt.outcome) { case (#succeeded(_)) false; case (_) true };
      };
      case null false;
    };
  };

  // Tokens of this entry still to convert into TTTI-T (its own amount).
  func toConvert(e : Erc20.DepositEntry) : Nat {
    switch (e.stage) {
      case (#ckTokenReceived or #minting) {
        if (e.conversionId == null and e.refund == null) e.paidAmount else 0;
      };
      case (_) 0;
    };
  };

  // Tokens this entry still accounts for in the deposit subaccount.
  func held(e : Erc20.DepositEntry) : Nat {
    let pending = switch (e.refund) {
      case (?r) {
        if (refundOpen(e)) r.attempt.request.amount + (r.attempt.request.fee ?? 0) else 0;
      };
      case null 0;
    };
    Nat.max(pending, toConvert(e));
  };

  func refundActive(e : Erc20.DepositEntry, now : Nat64) : Bool {
    switch (e.refund) {
      case (?r) {
        switch (RetryLib.nextAction(r.attempt, now)) {
          case (#resend or #newAttempt) true;
          case (_) false;
        };
      };
      case null false;
    };
  };

  func needsFinalize(t : DepositTracking) : Bool {
    let now = RetryLib.now64();
    let fee = ledgerFee(t.token);
    t.deposits.any(func(e : Erc20.DepositEntry) : Bool = toConvert(e) > fee or refundActive(e, now));
  };

  // --- Refunds (ER) through lib/retry.mo -------------------------------------------

  // Refund of `debit` tokens from the buyer's deposit subaccount to the default
  // account of `caller`: debit - fee, explicit fee; null when debit <= fee.
  func refundRequest(caller : Principal, token : Erc20Token, debit : Nat) : ?RetryTypes.TransferRequest {
    let fee = ledgerFee(token);
    if (debit <= fee) return null;
    ?{ token = payToken(token); from_subaccount = ?depositSubaccount(caller); to = { owner = caller; subaccount = null }; amount = Nat.sub(debit, fee); fee = ?fee };
  };

  // New ER attempt (memo TTTI-ER-<n>-<m>), recorded before the first send.
  func openRefund(tctx : TransferContext, caller : Principal, token : Erc20Token, debit : Nat) : ?Erc20.Erc20Refund {
    switch (refundRequest(caller, token, debit)) {
      case (?r) { ?{ attempt = RetryLib.newErc20RefundAttempt(tctx.retry, null, r, RetryLib.now64()) } };
      case null null;
    };
  };

  func refundArrived(e : Erc20.DepositEntry, r : Erc20.Erc20Refund, block : Nat) : Erc20.DepositEntry {
    let base = {
      e with
      refund = ?{ attempt = { r.attempt with outcome = #succeeded(block) } };
      refundedAmount = e.refundedAmount + r.attempt.request.amount;
    };
    if (e.conversionId == null) {
      { base with stage = #refunded; errorKind = null; errorMessage = ?("The " # PayTokenLib.symbol(r.attempt.request.token) # " was refunded to your account minus the ledger fee (block " # block.toText() # ")") };
    } else {
      { base with errorKind = null; errorMessage = null };
    };
  };

  func refundNotDone(e : Erc20.DepositEntry, r : Erc20.Erc20Refund) : Erc20.DepositEntry {
    let reason = r.attempt.lastError ?? "outcome unknown";
    if (e.conversionId == null) {
      { e with refund = ?r; errorMessage = ?("The purchase was not possible and the refund is not confirmed yet: " # reason) };
    } else {
      { e with refund = ?r; errorKind = ?#refundFailed; errorMessage = ?("The refund of the unused amount is not confirmed yet and is retried: " # reason) };
    };
  };

  // One step of the rule for the ER refund of entry (caller, token, index): at
  // most one send, only when the deposit subaccount balance covers amount plus
  // fee, under the transfer lock (released in a finally). Also sent while sales
  // are paused: the tokens go back to the buyer.
  func stepRefund(store : Erc20DepositStore, tctx : TransferContext, caller : Principal, token : Erc20Token, index : Nat) : async () {
    let e = entryOf(store, caller, token, index) ?? (return);
    let r = e.refund ?? (return);
    let now = RetryLib.now64();
    let attempt = switch (RetryLib.nextAction(r.attempt, now)) {
      case (#done or #needsReview) { return };
      case (#resend) { r.attempt };
      case (#newAttempt) {
        let fresh = RetryLib.newErc20RefundAttempt(tctx.retry, ?r.attempt, r.attempt.request, now);
        updateEntry(store, caller, token, index, func x = { x with refund = ?{ attempt = fresh } });
        fresh;
      };
    };
    let key = RetryLib.lockKey(#ER, attempt.n);
    if (not RetryLib.tryLock(tctx.locks, key)) return;
    try {
      let fee = attempt.request.fee ?? ledgerFee(token);
      let account = { owner = tctx.canister; subaccount = attempt.request.from_subaccount };
      switch (await PayTokenLib.balanceOf(PayTokenLib.ledger(attempt.request.token), account)) {
        case (#ok(balance)) {
          if (balance < attempt.request.amount + fee) return;
        };
        case (#err(_)) { return };
      };
      // Re-read after the balance await: send only the attempt still recorded.
      let cur = entryOf(store, caller, token, index) ?? (return);
      let latest = cur.refund ?? (return);
      if (latest.attempt.n != attempt.n or latest.attempt.attempt != attempt.attempt) return;
      switch (latest.attempt.outcome) {
        case (#succeeded(_)) { return };
        case (_) {};
      };
      let sending = { latest.attempt with sends = latest.attempt.sends + 1 };
      updateEntry(store, caller, token, index, func x = { x with refund = ?{ attempt = sending } });
      let result = await RetryLib.sendBtcCounted(sending);
      let done = { attempt = result };
      updateEntry(
        store,
        caller,
        token,
        index,
        func x = switch (result.outcome) {
          case (#succeeded(b)) { refundArrived(x, done, b) };
          case (_) { refundNotDone(x, done) };
        },
      );
    } catch (_) {} finally {
      RetryLib.unlock(tctx.locks, key);
    };
  };

  // --- Cost sends (deposit subaccount -> DEX custody) of the conversion -----------

  // The cost send of entry (token, index) is recorded in the retry map under
  // ERC20_COST_BASE + 2 * index + (0 usdt, 1 usdc); #eth uses
  // ERC20_COST_BASE + ETH_COST_OFFSET + index so existing ids never change.
  let ETH_COST_OFFSET : Nat = 1_000_000_000_000;

  func costCode(token : Erc20Token, index : Nat) : Nat {
    switch (token) {
      case (#usdt) index * 2;
      case (#usdc) index * 2 + 1;
      case (#eth) ETH_COST_OFFSET + index;
    };
  };

  func costOpen(tctx : TransferContext, caller : Principal, token : Erc20Token, index : Nat) : Bool {
    let id = LiquidityMintLib.ERC20_COST_BASE + costCode(token, index);
    for (c in tctx.retry.btcCosts.values()) {
      if (c.buyer == caller and c.depositIndex == id) {
        switch (c.attempt.outcome) {
          case (#succeeded(_)) {};
          case (_) { return true };
        };
      };
    };
    false;
  };

  // Cost send `n` arrived (unknown first outcome): the payment is in the DEX
  // custody, credited to the buyer's DEX balance (withdrawable; the mint was
  // not made), and the deposit entry no longer accounts for it.
  func costArrived(store : Erc20DepositStore, mctx : LiquidityMintLib.MintContext, tctx : TransferContext, n : Nat, block : Nat) {
    let c = tctx.retry.btcCosts.get(n) ?? (return);
    if (c.depositIndex < LiquidityMintLib.ERC20_COST_BASE) return;
    let code = Nat.sub(c.depositIndex, LiquidityMintLib.ERC20_COST_BASE);
    let (token : Erc20Token, index) = if (code >= ETH_COST_OFFSET) (#eth, Nat.sub(code, ETH_COST_OFFSET)) else ((if (code % 2 == 0) #usdt else #usdc), code / 2);
    let req = c.attempt.request;
    if (req.to == DexLib.custodyAccount(mctx.canister, dexToken(token))) {
      DexLib.credit(mctx.dex.balances, c.buyer, dexToken(token), req.amount);
    };
    tctx.retry.btcCosts.remove(n);
    updateEntry(
      store,
      c.buyer,
      token,
      index,
      func e = {
        e with
        stage = #error;
        errorKind = ?#other;
        errorMessage = ?("The " # PayTokenLib.symbol(payToken(token)) # " moved to your DEX balance (block " # block.toText() # ") but the mint was not made; withdraw it there");
        conversionCause = ?"The conversion payment arrived after an unknown first outcome; the tokens are in the buyer's DEX balance";
        causePermanent = false;
      },
    );
  };

  func stepCost(store : Erc20DepositStore, mctx : LiquidityMintLib.MintContext, tctx : TransferContext, n : Nat) : async () {
    let c = tctx.retry.btcCosts.get(n) ?? (return);
    switch (RetryLib.nextAction(c.attempt, RetryLib.now64())) {
      case (#resend) {};
      case (_) { return };
    };
    let key = RetryLib.lockKey(#PC, n);
    if (not RetryLib.tryLock(tctx.locks, key)) return;
    try {
      let sending = { c.attempt with sends = c.attempt.sends + 1 };
      RetryLib.setBtcCostAttempt(tctx, n, sending);
      let result = await RetryLib.sendBtcCounted(sending);
      RetryLib.setBtcCostAttempt(tctx, n, result);
      switch (result.outcome) {
        case (#succeeded(b)) { costArrived(store, mctx, tctx, n, b) };
        case (_) {};
      };
    } catch (_) {} finally {
      RetryLib.unlock(tctx.locks, key);
    };
  };

  // Timer pass over every unsettled ERC20 cost send (not while sales are paused).
  // A send that the BTC pass already resent and marked succeeded is credited here.
  func retryCosts(store : Erc20DepositStore, ctx : SaleLib.PurchaseContext, mctx : LiquidityMintLib.MintContext) : async* () {
    if (ctx.sale.salesPaused) return;
    let tctx = ctx.transfers;
    let ids = List.empty<Nat>();
    for ((n, c) in tctx.retry.btcCosts.entries()) {
      if (c.depositIndex >= LiquidityMintLib.ERC20_COST_BASE) ids.add(n);
    };
    for (n in ids.values()) {
      switch (tctx.retry.btcCosts.get(n)) {
        case (?c) {
          switch (c.attempt.outcome) {
            case (#succeeded(b)) { costArrived(store, mctx, tctx, n, b) };
            case (_) { await stepCost(store, mctx, tctx, n) };
          };
        };
        case null {};
      };
    };
  };

  // --- Conversion ---------------------------------------------------------------------

  func mintCauseText(sym : Text, err : MintTypes.LiquidityMintError) : Text {
    switch (err) {
      case (#anonymousCaller) "The buyer is the anonymous principal";
      case (#purchaseInProgress) "Another purchase or mint for this buyer is in progress (purchase lock held)";
      case (#acknowledgementRequired) "The buyer has not accepted the purchase acknowledgements";
      case (#belowMinimum(b)) "The " # sym # " amount buys " # b.requestedTtti.toText() # " TTTI-T base units, below the minimum mint of 0.0001 TTTI-T (" # b.minimumTtti.toText() # " base units)";
      case (#aboveCap(c)) "The 1 TTTI-T cap leaves " # c.remainingTtti.toText() # " TTTI-T base units to mint, " # c.requestedTtti.toText() # " needed for this deposit";
      case (#invalidAmount) "No valid TTTI-T amount fits this " # sym # " amount (nothing left to mint or the split is invalid)";
      case (#invalidTargetPool(_)) LiquidityMintLib.causeOf(err) # "; choose another pool and mint again";
      case (#deadlineExpired(_)) LiquidityMintLib.causeOf(err) # " before the conversion started; mint again";
      case (#maxPayExceeded(m)) "The payment would be " # m.payAmount.toText() # " " # sym # " base units, above your maximum of " # m.maxPayAmount.toText() # "; raise the maximum or mint again";
      case (#invalidSlippage(_)) LiquidityMintLib.causeOf(err) # "; choose a lower tolerance";
      case (#slippageExceeded(_)) LiquidityMintLib.causeOf(err) # "; mint again";
      case (_) LiquidityMintLib.causeOf(err);
    };
  };

  // Temporary causes can succeed on their own; every other cause is permanent
  // and the tokens are refunded to the buyer's wallet automatically.
  func mintCausePermanent(err : MintTypes.LiquidityMintError) : Bool {
    switch (err) {
      case (#rateUnavailable(_) or #rateSourcesDiverge(_) or #rateNotFresh(_) or #purchaseInProgress or #ledgerError(_) or #invalidTargetPool(_) or #deadlineExpired(_) or #maxPayExceeded(_) or #invalidSlippage(_) or #slippageExceeded(_)) false;
      case (_) true;
    };
  };

  // Converts each held purchase entry for its own amount, oldest first, one at a
  // time (excess beyond the delivered amount is refunded), then drives the
  // refunds. `params` null (timer) mints nothing: the tokens stay held for the
  // user, who converts them with their own parameters (convertHeld), or are
  // refunded under the cause rules. The caller holds the purchase lock.
  func finalize(store : Erc20DepositStore, ctx : SaleLib.PurchaseContext, mctx : LiquidityMintLib.MintContext, caller : Principal, token : Erc20Token, t : DepositTracking, params : ?MintTypes.DepositMintParams) : async* DepositTracking {
    let pt = payToken(token);
    let fee = ledgerFee(token);
    let sym = PayTokenLib.symbol(pt);
    let subaccount = depositSubaccount(caller);
    let payLedger = PayTokenLib.ledger(pt);
    let depositAccount = { owner = ctx.canister; subaccount = ?subaccount };
    let tctx = ctx.transfers;
    func current() : DepositTracking = getT(store.purchases, caller, token) ?? t;
    func entryAt(index : Nat) : ?Erc20.DepositEntry {
      current().deposits.find(func(e : Erc20.DepositEntry) : Bool = e.index == index);
    };
    func save(index : Nat, f : Erc20.DepositEntry -> Erc20.DepositEntry) {
      switch (entryAt(index)) {
        case (?e) { putT(store.purchases, caller, token, setEntry(current(), f(e))) };
        case null {};
      };
    };
    func tooOld(i : Nat) : Bool {
      switch (entryAt(i)) { case (?e) { Time.now() - e.detectedAt > TEMP_CAUSE_WINDOW_NS }; case null false };
    };

    // R2: the refund attempt is recorded before its send.
    func autoRefund(i : Nat, amount : Nat, cause : Text, message : Text) : async* () {
      let hasRefund = switch (entryAt(i)) { case (?e) { e.refund != null }; case null true };
      let refund = if (hasRefund) null else openRefund(tctx, caller, token, amount);
      switch (refund) {
        case (?r) {
          save(i, func e = { e with stage = #error; errorKind = ?#unrecoverable; errorMessage = ?message; conversionCause = ?cause; causePermanent = true; refund = ?r });
          await stepRefund(store, tctx, caller, token, i);
        };
        case null {
          save(i, func e = { e with stage = #ckTokenReceived; errorKind = null; errorMessage = ?(cause # "; the " # sym # " stays in your deposit account"); conversionCause = ?cause; causePermanent = true });
        };
      };
    };

    let queue = current().deposits.filter(func(e : Erc20.DepositEntry) : Bool = toConvert(e) > fee and not costOpen(tctx, caller, token, e.index)).reverse();
    for (queued in queue.values()) {
      let i = queued.index;
      let wanted = switch (entryAt(i)) { case (?e) { if (costOpen(tctx, caller, token, i)) 0 else toConvert(e) }; case null 0 };
      if (wanted > fee) {
        let balance = switch (await PayTokenLib.balanceOf(payLedger, depositAccount)) {
          case (#ok(b)) b;
          case (#err(message)) {
            save(i, func e = { e with conversionCause = ?("The " # sym # " ledger balance of the deposit account could not be read: " # message); causePermanent = false });
            return current();
          };
        };
        let amount = Nat.min(wanted, balance);
        if (amount > fee) {
          switch (params) {
            case null {
              let recorded = switch (entryAt(i)) {
                case (?e) { if (e.conversionCause != null and (e.causePermanent or tooOld(i))) e.conversionCause else null };
                case null null;
              };
              switch (recorded) {
                case (?cause) {
                  await* autoRefund(i, amount, cause, cause # "; the " # sym # " is being refunded to your wallet account minus the ledger fee");
                };
                case null {};
              };
            };
            case (?mintParams) {
              switch (await LiquidityMintLib.mintFromDepositToken(mctx, pt, caller, subaccount, costCode(token, i), amount, mintParams)) {
                case (#ok(minted)) {
                  // The mint moved totalPaid + the ledger fee out of the deposit account.
                  let spent = minted.totalPaid + fee;
                  let excess = if (amount > spent) Nat.sub(amount, spent) else 0;
                  let appFee = minted.payAmount * PayTokenLib.feeBps(pt) / 10_000;
                  let refund = openRefund(tctx, caller, token, excess);
                  save(
                    i,
                    func e = {
                      e with
                      stage = #delivered;
                      feeAmount = appFee;
                      netAmount = Nat.sub(minted.payAmount, appFee);
                      tttiReceived = e.tttiReceived + minted.tttiAmount;
                      conversionId = ?minted.mintId;
                      errorKind = null;
                      errorMessage = null;
                      conversionCause = null;
                      causePermanent = false;
                      refund = switch (refund) { case (?r) ?r; case null e.refund };
                    },
                  );
                  if (refund != null) await stepRefund(store, tctx, caller, token, i);
                };
                case (#err(#depositFailedRefunded(r))) {
                  save(i, func e = { e with stage = #refunded; refundedAmount = amount; errorKind = null; errorMessage = ?("The liquidity mint " # r.mintId.toText() # " was refused: " # r.cause # ". Nothing was minted and the " # sym # " was refunded to your account"); conversionCause = ?(r.cause # "; the " # sym # " was refunded to the buyer"); causePermanent = false });
                };
                case (#err(#depositFailedRefunding(r))) {
                  save(i, func e = { e with stage = #error; errorKind = ?#other; errorMessage = ?("The liquidity mint " # r.mintId.toText() # " was refused: " # r.cause # ". Nothing was minted and the " # sym # " refund is in progress; it is resent until it settles"); conversionCause = ?(r.cause # "; refund in progress"); causePermanent = false });
                };
                case (#err(#depositFailedRefundFailed(r))) {
                  save(i, func e = { e with stage = #error; errorKind = ?#unrecoverable; errorMessage = ?("The liquidity mint " # r.mintId.toText() # " was refused: " # r.cause # ". Nothing was minted and the refund failed; the " # sym # " is in your DEX balance and can be withdrawn there"); conversionCause = ?(r.cause # "; refund failed, the " # sym # " is in the buyer's DEX balance"); causePermanent = false });
                };
                case (#err(err)) {
                  let cause = mintCauseText(sym, err);
                  let permanent = mintCausePermanent(err);
                  if (permanent or tooOld(i)) {
                    await* autoRefund(i, amount, cause, cause # "; the " # sym # " is being refunded to your wallet account minus the ledger fee");
                  } else {
                    save(i, func e = { e with stage = #ckTokenReceived; errorKind = null; errorMessage = ?(cause # "; the " # sym # " stays in your deposit account"); conversionCause = ?cause; causePermanent = false });
                  };
                };
              };
            };
          };
        } else {
          save(i, func e = { e with conversionCause = ?("The deposit account holds " # balance.toText() # " base units, at or below the ledger fee, so there is nothing to convert"); causePermanent = false });
        };
      };
    };

    // Every ER attempt still to send follows the lib/retry.mo rule (same request
    // resent for 23 h, new attempt only after a known Err); also while sales
    // are paused (a refund is not blocked by the pause).
    let now = RetryLib.now64();
    for (e in current().deposits.values()) {
      if (refundActive(e, now)) {
        await stepRefund(store, tctx, caller, token, e.index);
      };
    };
    current();
  };

  // --- Detection ------------------------------------------------------------------------

  func hasBlock(t : DepositTracking, index : Nat) : Bool {
    t.deposits.any(func(e : Erc20.DepositEntry) : Bool = e.ledgerBlockIndex == ?index);
  };

  // Purchase path: the ledger balance of the buyer's deposit subaccount minus
  // what the tracked entries already account for is new money. Mint blocks not
  // yet tracked explain it, newest first while each fits; the rest becomes an
  // entry without a block.
  func detectPurchase(canister : Principal, caller : Principal, token : Erc20Token, t : DepositTracking) : async* { #ok : DepositTracking; #err : Text } {
    let pt = payToken(token);
    let fee = ledgerFee(token);
    let subaccount = depositSubaccount(caller);
    let balance = switch (await PayTokenLib.balanceOf(PayTokenLib.ledger(pt), { owner = canister; subaccount = ?subaccount })) {
      case (#ok(b)) b;
      case (#err(m)) return #err(m);
    };
    let accounted = t.deposits.foldLeft(0, func(acc, e) = acc + held(e));
    if (balance <= accounted + fee) return #ok(t);
    var remaining = Nat.sub(balance, accounted);
    let blocks = switch (await MinterLib.mintsTo(blockLedger(token), canister, ?subaccount)) {
      case (#ok(b)) b;
      case (#err(_)) [];
    };
    let unused = blocks.filter(func(b : MinterLib.MintBlock) : Bool = not hasBlock(t, b.index));
    var picked : [MinterLib.MintBlock] = [];
    for (b in unused.reverse().values()) {
      if (b.amount <= remaining) {
        picked := picked.concat([b]);
        remaining := Nat.sub(remaining, b.amount);
      };
    };
    var cur = t;
    for (b in picked.reverse().values()) {
      cur := setEntry(cur, newEntry(token, nextIndex(cur), b.amount, ?b.index, MinterLib.ethTxHash(b.memo, RetryLib.hex)));
    };
    if (remaining > fee) {
      cur := setEntry(cur, newEntry(token, nextIndex(cur), remaining, null, null));
    };
    #ok(cur);
  };

  // --- Public flows ----------------------------------------------------------------------

  // Purchase path: detect, mint and convert the caller's deposit of `token`.
  public func checkPurchase(store : Erc20DepositStore, ctx : SaleLib.PurchaseContext, mctx : LiquidityMintLib.MintContext, caller : Principal, token : Erc20Token) : async* Erc20DepositResult {
    if (caller.isAnonymous()) {
      return failure(#anonymousCaller, "Please sign in to check a deposit");
    };
    let existing = getT(store.purchases, caller, token);
    if (existing == null and not SaleLib.hasAccepted(ctx.acknowledgements, caller)) {
      return failure(#acknowledgementRequired, "Please accept the purchase acknowledgements first");
    };
    switch (existing) {
      case (?t) { if (checkedJustNow(t)) return #Ok(t) };
      case null {};
    };
    await* refreshMinterInfoIfStale(store);
    switch (supportedCheck(store, token)) {
      case (?err) { return err };
      case null {};
    };
    let latest = existing ?? newTracking(#purchase, token, ctx.canister, depositSubaccount(caller));
    let detected = switch (await* detectPurchase(ctx.canister, caller, token, latest)) {
      case (#ok(d)) d;
      case (#err(m)) {
        return failure(#minterUnavailable, "The " # PayTokenLib.symbol(payToken(token)) # " ledger could not be read: " # m);
      };
    };
    let updated = { detected with lastCheckedAt = ?Time.now(); errorKind = null; errorMessage = null };
    if (existing == null and updated.deposits.size() == 0) {
      return #Ok(updated);
    };
    putT(store.purchases, caller, token, updated);
    #Ok(await* finalize(store, ctx, mctx, caller, token, updated, null));
  };

  // Converts the caller's held ckUSDT / ckUSDC into TTTI-T, or refunds it to
  // the caller's wallet account when the cause is permanent.
  public func convertHeld(store : Erc20DepositStore, ctx : SaleLib.PurchaseContext, mctx : LiquidityMintLib.MintContext, caller : Principal, token : Erc20Token, params : MintTypes.DepositMintParams) : async* Erc20DepositResult {
    if (caller.isAnonymous()) {
      return failure(#anonymousCaller, "Please sign in to convert your held deposit");
    };
    let tracking = switch (getT(store.purchases, caller, token)) {
      case (?t) t;
      case null return failure(#noDepositYet, "No purchase deposit is tracked for this account; nothing is held to convert");
    };
    if (not needsFinalize(tracking)) {
      return #Ok(tracking);
    };
    #Ok(await* finalize(store, ctx, mctx, caller, token, tracking, ?params));
  };

  // Wallet path: ckUSDT / ckUSDC minted to `owner`'s own account (subaccount
  // null). Records progress only; each mint block is tracked once.
  public func checkWallet(store : Erc20DepositStore, owner : Principal, token : Erc20Token) : async* Erc20DepositResult {
    if (owner.isAnonymous()) {
      return failure(#anonymousCaller, "Please sign in to check a deposit");
    };
    let existing = getT(store.wallets, owner, token);
    switch (existing) {
      case (?t) { if (checkedJustNow(t)) return #Ok(t) };
      case null {};
    };
    await* refreshMinterInfoIfStale(store);
    switch (supportedCheck(store, token)) {
      case (?err) { return err };
      case null {};
    };
    let latest = existing ?? newTracking(#wallet, token, owner, zeroSubaccount());
    let blocks = switch (await MinterLib.mintsTo(blockLedger(token), owner, null)) {
      case (#ok(b)) b;
      case (#err(m)) {
        return failure(#minterUnavailable, "The " # PayTokenLib.symbol(payToken(token)) # " ledger could not be read: " # m);
      };
    };
    var cur = latest;
    for (b in blocks.values()) {
      if (not hasBlock(cur, b.index)) {
        cur := setEntry(cur, newEntry(token, nextIndex(cur), b.amount, ?b.index, MinterLib.ethTxHash(b.memo, RetryLib.hex)));
      };
    };
    let updated = { cur with lastCheckedAt = ?Time.now(); errorKind = null; errorMessage = null };
    if (existing != null or updated.deposits.size() > 0) {
      putT(store.wallets, owner, token, updated);
    };
    #Ok(updated);
  };

  public func myDeposits(store : Erc20DepositStore, caller : Principal, token : Erc20Token) : MyErc20Deposits {
    {
      purchase = getT(store.purchases, caller, token);
      wallet = getT(store.wallets, caller, token);
    };
  };

  public func walletDeposits(store : Erc20DepositStore, owner : Principal, token : Erc20Token) : ?DepositTracking {
    getT(store.wallets, owner, token);
  };

  // --- Timer --------------------------------------------------------------------------------

  func checkedRecently(t : DepositTracking, now : Int) : Bool {
    switch (t.lastCheckedAt) {
      case (?at) { now - at < RECENT_CHECK_NS };
      case null false;
    };
  };

  // A user check repeated within 30 s of a successful one returns the stored
  // tracking without a new ledger or minter call.
  let USER_RECHECK_NS : Int = 30_000_000_000;

  // A tracking whose deposits changed in the last 6 hours is still polled (ns).
  let ACTIVE_WINDOW_NS : Int = 21_600_000_000_000;

  func checkedJustNow(t : DepositTracking) : Bool {
    if (t.errorKind != null) return false;
    switch (t.lastCheckedAt) {
      case (?at) { Time.now() - at < USER_RECHECK_NS };
      case null false;
    };
  };

  // A deposit was detected in the last 6 hours (detection time only, so a
  // finished tracking stops being polled even when its entries are re-saved).
  func activeRecently(t : DepositTracking, now : Int) : Bool {
    t.deposits.any(func(e : Erc20.DepositEntry) : Bool = now - e.detectedAt < ACTIVE_WINDOW_NS);
  };

  // Work finalize does without user parameters: a recorded cause that now ends
  // in the automatic refund, or a refund still to send. Held tokens without
  // such a cause wait for the user's own conversion.
  func timerWork(t : DepositTracking, now : Int) : Bool {
    let now64 = RetryLib.now64();
    let fee = ledgerFee(t.token);
    t.deposits.any(
      func(e : Erc20.DepositEntry) : Bool = (toConvert(e) > fee and e.conversionCause != null and (e.causePermanent or now - e.detectedAt > TEMP_CAUSE_WINDOW_NS)) or refundActive(e, now64)
    );
  };

  type Candidate = {
    principal : Principal;
    token : Erc20Token;
    activeAt : Int;
  };

  func lastActivity(t : DepositTracking) : Int {
    var at : Int = t.lastCheckedAt ?? 0;
    for (e in t.deposits.values()) {
      at := Int.max(at, Int.max(e.updatedAt, e.detectedAt));
    };
    at;
  };

  func mostRecentFirst(a : Candidate, b : Candidate) : Order.Order {
    Int.compare(b.activeAt, a.activeAt);
  };

  // An error of one buyer's check or conversion is recorded on that buyer's
  // newest entry and never stops the tick.
  func recordFailure(store : Erc20DepositStore, buyer : Principal, token : Erc20Token, message : Text) {
    switch (getT(store.purchases, buyer, token)) {
      case (?t) {
        if (t.deposits.size() > 0) {
          let text = "Unexpected error during the conversion: " # message;
          let short = if (text.size() > 300) Text.fromIter(text.chars().take(300)) else text;
          putT(store.purchases, buyer, token, setEntry(t, { t.deposits[0] with conversionCause = ?short }));
        };
      };
      case null {};
    };
  };

  func finalizeLocked(store : Erc20DepositStore, ctx : SaleLib.PurchaseContext, mctx : LiquidityMintLib.MintContext, inFlight : Set.Set<Principal>, principal : Principal, token : Erc20Token) : async* () {
    switch (getT(store.purchases, principal, token)) {
      case (?t) {
        if (not timerWork(t, Time.now())) return;
        let stamp = switch (LiquidityMintLib.takePurchaseLock(mctx.lockTimes, inFlight, principal)) {
          case (?s) s;
          case null return;
        };
        try {
          ignore await* finalize(store, ctx, mctx, principal, token, t, null);
        } catch (e) {
          recordFailure(store, principal, token, e.message());
        } finally {
          LiquidityMintLib.releasePurchaseLock(mctx.lockTimes, inFlight, principal, stamp);
        };
      };
      case null {};
    };
  };

  // Background watch of the stored trackings (each has at least one deposit).
  // The ledger is read only for a tracking with a deposit detected in the last
  // 6 hours (further deposits on the same account); trackings checked in the
  // last 5 minutes are skipped. At most MAX_CHECKS_PER_TICK ledger checks,
  // purchases first, each group from the most recently active. Any other
  // purchase with refund work (timerWork) is finalized without a detection
  // read, and pending cost sends are driven. A tick with nothing pending makes
  // no call.
  public func retryPending(store : Erc20DepositStore, ctx : SaleLib.PurchaseContext, mctx : LiquidityMintLib.MintContext, inFlight : Set.Set<Principal>) : async* () {
    let now = Time.now();
    let purchasePolls = List.empty<Candidate>();
    let walletPolls = List.empty<Candidate>();
    let finalizeOnly = List.empty<(Principal, Erc20Token)>();
    for ((principal, slots) in store.purchases.entries()) {
      for (token in TOKENS.values()) {
        switch (slotOf(slots, token)) {
          case (?t) {
            if (t.deposits.size() > 0) {
              if (not checkedRecently(t, now) and activeRecently(t, now)) {
                purchasePolls.add({ principal; token; activeAt = lastActivity(t) });
              } else if (timerWork(t, now)) {
                finalizeOnly.add((principal, token));
              };
            };
          };
          case null {};
        };
      };
    };
    for ((principal, slots) in store.wallets.entries()) {
      for (token in TOKENS.values()) {
        switch (slotOf(slots, token)) {
          case (?t) {
            if (t.deposits.size() > 0 and not checkedRecently(t, now) and activeRecently(t, now)) {
              walletPolls.add({ principal; token; activeAt = lastActivity(t) });
            };
          };
          case null {};
        };
      };
    };
    var calls = 0;
    for (c in purchasePolls.toArray().sort(mostRecentFirst).values()) {
      if (calls < MAX_CHECKS_PER_TICK) {
        switch (LiquidityMintLib.takePurchaseLock(mctx.lockTimes, inFlight, c.principal)) {
          case (?stamp) {
            calls += 1;
            try {
              ignore await* checkPurchase(store, ctx, mctx, c.principal, c.token);
            } catch (e) {
              recordFailure(store, c.principal, c.token, e.message());
            } finally {
              LiquidityMintLib.releasePurchaseLock(mctx.lockTimes, inFlight, c.principal, stamp);
            };
          };
          case null {};
        };
      } else {
        await* finalizeLocked(store, ctx, mctx, inFlight, c.principal, c.token);
      };
    };
    for (c in walletPolls.toArray().sort(mostRecentFirst).values()) {
      if (calls < MAX_CHECKS_PER_TICK) {
        calls += 1;
        try {
          ignore await* checkWallet(store, c.principal, c.token);
        } catch (_) {};
      };
    };
    for ((principal, token) in finalizeOnly.values()) {
      await* finalizeLocked(store, ctx, mctx, inFlight, principal, token);
    };
    try {
      await* retryCosts(store, ctx, mctx);
    } catch (_) {};
  };

  // Re-armed on every install and upgrade from the actor body. A tick with
  // nothing pending makes no call; the minter info is read by the checks and
  // depositInfo themselves, at most once an hour.
  public func startTimer<system>(store : Erc20DepositStore, ctx : SaleLib.PurchaseContext, mctx : LiquidityMintLib.MintContext, inFlight : Set.Set<Principal>) : () {
    ignore Timer.setTimer<system>(
      #seconds 0,
      func() : async () {
        await* retryPending(store, ctx, mctx, inFlight);
      },
    );
    ignore Timer.recurringTimer<system>(
      #seconds RETRY_TIMER_SECONDS,
      func() : async () {
        await* retryPending(store, ctx, mctx, inFlight);
      },
    );
  };

  // --- Admin To review (ER refunds) -----------------------------------------------------------

  // Refunds whose outcome stayed unknown after the 23 h retry window.
  public func erc20Review(store : Erc20DepositStore) : [RetryTypes.TransferReview] {
    let now = RetryLib.now64();
    let rows = List.empty<RetryTypes.TransferReview>();
    for ((p, t) in trackingRows(store)) {
      if (t.kind == #purchase) {
        for (e in t.deposits.values()) {
          switch (e.refund) {
            case (?r) {
              let a = r.attempt;
              if (RetryLib.nextAction(a, now) == #needsReview) {
                let noMemo = a.memo.size() == 0;
                rows.add({
                  kind = #ER;
                  purchaseId = a.n;
                  block = null;
                  collect = null;
                  token = a.request.token;
                  memoText = if (noMemo) null else a.memo.decodeUtf8();
                  memoHex = if (noMemo) null else ?RetryLib.hex(a.memo);
                  createdAtTimeNs = if (a.created_at_time == 0) null else ?a.created_at_time;
                  amount = a.request.amount;
                  fee = a.request.fee;
                  destination = ?a.request.to;
                  sends = a.sends;
                  lastError = a.lastError;
                  buyer = ?p;
                  depositIndex = ?e.index;
                  conversionId = e.conversionId;
                  refundPurpose = null;
                  outcome = ?a.outcome;
                });
              };
            };
            case null {};
          };
        };
      };
    };
    rows.toArray();
  };

  func findEr(store : Erc20DepositStore, n : Nat) : ?(Principal, Erc20Token, Erc20.DepositEntry, Erc20.Erc20Refund) {
    for ((p, slots) in store.purchases.entries()) {
      for (token in TOKENS.values()) {
        switch (slotOf(slots, token)) {
          case (?t) {
            for (e in t.deposits.values()) {
              switch (e.refund) {
                case (?r) { if (r.attempt.n == n) return ?(p, token, e, r) };
                case null {};
              };
            };
          };
          case null {};
        };
      };
    };
    null;
  };

  // Admin: ER (id = attempt n) under review arrived in `block`.
  public func markErc20Arrived(store : Erc20DepositStore, kind : RetryTypes.TransferKind, id : Nat, block : Nat) : RetryTypes.ReviewResult {
    switch (kind) {
      case (#ER) {
        let (p, token, e, r) = findEr(store, id) ?? (return #err(#notFound));
        if (RetryLib.nextAction(r.attempt, RetryLib.now64()) != #needsReview) {
          return #err(#notUnderReview);
        };
        updateEntry(store, p, token, e.index, func x = refundArrived(x, r, block));
        #ok;
      };
      case (_) { #err(#notApplicable) };
    };
  };

  // Admin: ER did not arrive -> a new attempt (new memo and created_at_time)
  // sent by the timer.
  public func markErc20NotArrived(store : Erc20DepositStore, tctx : TransferContext, kind : RetryTypes.TransferKind, id : Nat) : RetryTypes.ReviewResult {
    switch (kind) {
      case (#ER) {
        let (p, token, e, r) = findEr(store, id) ?? (return #err(#notFound));
        let now = RetryLib.now64();
        if (RetryLib.nextAction(r.attempt, now) != #needsReview) {
          return #err(#notUnderReview);
        };
        let fresh = RetryLib.newErc20RefundAttempt(tctx.retry, ?r.attempt, r.attempt.request, now);
        updateEntry(store, p, token, e.index, func x = { x with refund = ?{ attempt = fresh } });
        #ok;
      };
      case (_) { #err(#notApplicable) };
    };
  };
};
