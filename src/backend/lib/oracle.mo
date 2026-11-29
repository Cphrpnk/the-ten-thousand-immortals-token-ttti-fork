import Nat "mo:core/Nat";
import Nat32 "mo:core/Nat32";
import Char "mo:core/Char";
import Text "mo:core/Text";
import Int "mo:core/Int";
import Time "mo:core/Time";
import Timer "mo:core/Timer";
import Error "mo:core/Error";
import List "mo:core/List";
import Map "mo:core/Map";
import OutCall "mo:caffeineai-http-outcalls/outcall";
import Oracle "../types/oracle";
import PageTypes "../types/page";

module {
  public type IcpPrice = Oracle.IcpPrice;
  public type PriceResult = Oracle.PriceResult;
  public type PriceSource = Oracle.PriceSource;
  public type PriceError = Oracle.PriceError;
  public type Timestamp = Oracle.Timestamp;
  public type TokenPrice = Oracle.TokenPrice;
  public type TokenPriceResult = Oracle.TokenPriceResult;
  public type PayToken = Oracle.PayToken;
  public type SecondSourceObservation = Oracle.SecondSourceObservation;
  public type SecondRateStore = Oracle.SecondRateStore;

  // Stable rate state. fetchedAt / validUntil are 0 while no rate exists.
  public type OracleStore = {
    var usdE8 : Nat;
    var source : PriceSource;
    var fetchedAt : Timestamp;
    var validUntil : Timestamp;
    var lastError : ?PriceError;
    var lastSuccessAt : ?Timestamp;
  };

  // Stable rate state of the ck pay tokens (BTC-USD, USDC-USD, USDT-USD);
  // the ICP-USD rate stays in the actor's `oracle` store.
  public type TokenRateStore = {
    ckbtc : OracleStore;
    ckusdc : OracleStore;
    ckusdt : OracleStore;
    cketh : OracleStore; // ETH-USD (20261217_000000)
  };

  // --- Multi-token rates -----------------------------------------------------

  // The rate pair of `token`: "ICP-USD", "BTC-USD", "USDC-USD", "USDT-USD".
  func pairOf(token : PayToken) : Text {
    switch (token) {
      case (#icp) "ICP-USD";
      case (#ckbtc) "BTC-USD";
      case (#ckusdc) "USDC-USD";
      case (#ckusdt) "USDT-USD";
      case (#cketh) "ETH-USD";
    };
  };

  // https://api.coinbase.com/v2/prices/<PAIR>-USD/spot for the token.
  public func coinbaseUrl(token : PayToken) : Text {
    "https://api.coinbase.com/v2/prices/" # pairOf(token) # "/spot";
  };

  // CoinGecko simple price for internet-computer | bitcoin | usd-coin | tether.
  public func coingeckoUrl(token : PayToken) : Text {
    let id = switch (token) {
      case (#icp) "internet-computer";
      case (#ckbtc) "bitcoin";
      case (#ckusdc) "usd-coin";
      case (#ckusdt) "tether";
      case (#cketh) "ethereum";
    };
    "https://api.coingecko.com/api/v3/simple/price?ids=" # id # "&vs_currencies=usd";
  };

  // The store holding `token`'s rate (#icp -> oracle).
  public func storeFor(oracle : OracleStore, rates : TokenRateStore, token : PayToken) : OracleStore {
    switch (token) {
      case (#icp) oracle;
      case (#ckbtc) rates.ckbtc;
      case (#ckusdc) rates.ckusdc;
      case (#ckusdt) rates.ckusdt;
      case (#cketh) rates.cketh;
    };
  };

  // PTM-10d: the observation of the other feed stored with `token`'s rate.
  public func secondFor(seconds : SecondRateStore, token : PayToken) : ?SecondSourceObservation {
    switch (token) {
      case (#icp) seconds.icp;
      case (#ckbtc) seconds.ckbtc;
      case (#ckusdc) seconds.ckusdc;
      case (#ckusdt) seconds.ckusdt;
      case (#cketh) seconds.cketh;
    };
  };

  func setSecond(seconds : SecondRateStore, token : PayToken, value : ?SecondSourceObservation) {
    switch (token) {
      case (#icp) { seconds.icp := value };
      case (#ckbtc) { seconds.ckbtc := value };
      case (#ckusdc) { seconds.ckusdc := value };
      case (#ckusdt) { seconds.ckusdt := value };
      case (#cketh) { seconds.cketh := value };
    };
  };

  // Public view of one token's rate at `now`. Never performs an outcall.
  public func getTokenPrice(store : OracleStore, seconds : SecondRateStore, token : PayToken, now : Timestamp) : TokenPrice {
    {
      secondSource = secondFor(seconds, token);
      token;
      pair = pairOf(token);
      usdE8 = store.usdE8;
      source = store.source;
      fetchedAt = store.fetchedAt;
      validUntil = store.validUntil;
      usable = isUsable(store, now);
      lastError = store.lastError;
      lastSuccessAt = store.lastSuccessAt;
    };
  };

  // Every pay token's rate (#icp, #ckbtc, #ckusdc, #ckusdt, #cketh in that order).
  public func allPrices(oracle : OracleStore, rates : TokenRateStore, seconds : SecondRateStore, now : Timestamp) : [TokenPrice] {
    [
      getTokenPrice(oracle, seconds, #icp, now),
      getTokenPrice(rates.ckbtc, seconds, #ckbtc, now),
      getTokenPrice(rates.ckusdc, seconds, #ckusdc, now),
      getTokenPrice(rates.ckusdt, seconds, #ckusdt, now),
      getTokenPrice(rates.cketh, seconds, #cketh, now),
    ];
  };

  // The stored BTC/USD rate (rates.ckbtc) as { usdE8; source; fetchedAt;
  // validUntil }, or null while no rate has been fetched. Never an outcall.
  public func getBtcUsdRate(rates : TokenRateStore) : ?Oracle.BtcUsdRate {
    let store = rates.ckbtc;
    if (store.fetchedAt == 0 or store.usdE8 == 0) return null;
    ?{
      usdE8 = store.usdE8;
      source = store.source;
      fetchedAt = store.fetchedAt;
      validUntil = store.validUntil;
    };
  };

  // The stored ETH/USD rate (rates.cketh) as { usdE8; source; fetchedAt;
  // validUntil }, or null while no rate has been fetched. Never an outcall.
  public func getEthUsdRate(rates : TokenRateStore) : ?Oracle.EthUsdRate {
    let store = rates.cketh;
    if (store.fetchedAt == 0 or store.usdE8 == 0) return null;
    ?{
      usdE8 = store.usdE8;
      source = store.source;
      fetchedAt = store.fetchedAt;
      validUntil = store.validUntil;
    };
  };

  // PTM-10d: Coinbase AND CoinGecko are fetched each time. The main rate is the
  // first feed that answered (Coinbase first); the other feed's value is
  // stored as the second-source observation. When exactly one feed fails the
  // second observation is the last valid observation of the failed feed (the
  // previous main rate or the previous second, whichever came from that feed;
  // null when none), so the 2 % rule always compares two different sources
  // (its age is checked by the mint, 1 h + 5 min at most). Never traps.
  // ORACLE-JIT: both feeds are read in parallel (two futures, then the two
  // awaits); which one becomes the main rate is still decided by priority
  // (Coinbase first), once both answers are in.
  public func fetchAndStoreToken(store : OracleStore, seconds : SecondRateStore, token : PayToken, transform : OutCall.Transform) : async PriceResult {
    let coinbaseCall = fetchPrice(coinbaseUrl(token), transform);
    let coingeckoCall = fetchPrice(coingeckoUrl(token), transform);
    let coinbase = await coinbaseCall;
    let coingecko = await coingeckoCall;
    storeFetched(store, seconds, token, coinbase, coingecko);
  };

  // Stores the answers of one read of both feeds: the main rate (Coinbase
  // first), the other feed as the second-source observation, the error text of
  // a failed feed. Synchronous; never traps.
  func storeFetched(store : OracleStore, seconds : SecondRateStore, token : PayToken, coinbase : { #ok : Nat; #err : Text }, coingecko : { #ok : Nat; #err : Text }) : PriceResult {
    switch (coinbase, coingecko) {
      case (#ok(a), #ok(b)) {
        let stored = storeRate(store, a, #coinbase);
        setSecond(seconds, token, ?{ source = #coingecko; usdE8 = b; fetchedAt = store.fetchedAt });
        #Ok(stored);
      };
      case (#ok(a), #err(message)) {
        let kept = lastObservation(store, secondFor(seconds, token), #coingecko);
        let stored = storeRate(store, a, #coinbase);
        setSecond(seconds, token, kept);
        store.lastError := ?{ message = "CoinGecko: " # message; at = Time.now() };
        #Ok(stored);
      };
      case (#err(message), #ok(b)) {
        let kept = lastObservation(store, secondFor(seconds, token), #coinbase);
        store.lastError := ?{ message = "Coinbase: " # message; at = Time.now() };
        let stored = storeRate(store, b, #coingecko);
        setSecond(seconds, token, kept);
        #Ok(stored);
      };
      case (#err(a), #err(b)) {
        let combined = "Coinbase: " # a # "; CoinGecko: " # b;
        store.lastError := ?{ message = combined; at = Time.now() };
        #Err(combined);
      };
    };
  };

  // --- ORACLE-JIT: fresh rates just before funds move ----------------------------
  //
  // Just before a mint, a redemption, an auction closing or an auction
  // settlement, the contract reads the rates it needs itself: Coinbase and
  // CoinGecko in parallel, one more try for a feed that fails, every token in
  // parallel. A rate read less than 25 s ago is reused without a new call. The
  // rate used for the amounts is under 30 s when the amounts are computed; the other source is
  // the control (2 % at most): read at the same time when it answers,
  // otherwise its last reading of less than 5 minutes. No fallback rate. The
  // HTTP calls are non-replicated: one node makes each call.

  // A rate read less than 25 s ago is reused without a new call, so that the
  // rate used for the amounts is always under 30 s when it is checked (the
  // call itself takes a moment).
  public let FRESH_REUSE_NS : Nat = 25_000_000_000; // 25 s
  // Oldest main rate accepted when the amounts are computed.
  public let FRESH_MAX_AGE_NS : Nat = 30_000_000_000; // 30 s
  // Oldest control reading (the other source) accepted.
  public let CONTROL_MAX_AGE_NS : Nat = 300_000_000_000; // 5 min
  // Oldest rate accepted when the funds move (read, then payment collection,
  // then the isolated core).
  public let EXEC_MAX_AGE_NS : Nat = 120_000_000_000; // 2 min
  // One fresh read of a token at most every 10 s (in flight or just done).
  public let FRESH_READ_SPACING_NS : Int = 10_000_000_000;
  // Largest gap between the two sources.
  public let FRESH_MAX_DIFFERENCE_BPS : Nat = 200;

  // Every pay token, in display order.
  public let ALL_TOKENS : [PayToken] = [#icp, #ckbtc, #ckusdc, #ckusdt, #cketh];

  // Transient: when the last fresh read of each token started (spam guard).
  public type FreshReads = Map.Map<Text, Int>;

  // The rate used by one operation, with its control.
  public type FreshRate = Oracle.FreshRate;

  type Feed = { #ok : Nat; #err : Text };

  func ageOf(now : Timestamp, at : Timestamp) : Nat = if (now > at) Int.abs(now - at) else 0;

  // True when the stored main rate is older than 25 s (the reuse window), or
  // the control reading is missing, from the same source or older than 5 minutes.
  public func needsFreshRead(store : OracleStore, second : ?SecondSourceObservation, now : Timestamp) : Bool {
    if (store.usdE8 == 0 or store.fetchedAt == 0 or ageOf(now, store.fetchedAt) > FRESH_REUSE_NS) return true;
    switch (second) {
      case (?o) { o.usdE8 == 0 or o.source == store.source or ageOf(now, o.fetchedAt) > CONTROL_MAX_AGE_NS };
      case null true;
    };
  };

  // Reads now, in parallel, every token of `tokens` whose rate needs it (see
  // needsFreshRead) and stores the answers: both feeds of every token are
  // started together, then a feed that failed is tried once more (the
  // retries in parallel too). A token whose last fresh read started less than
  // 10 s ago is not read again. `onRateStored` runs after each stored rate.
  // Never traps: a failed read leaves the stored rate as it was, with the
  // exact error in lastError; the caller then checks freshRate. async*: runs
  // inside the caller's message, only the outcalls are separate calls.
  public func refreshFresh(oracle : OracleStore, rates : TokenRateStore, seconds : SecondRateStore, tokens : [PayToken], transform : OutCall.Transform, reads : FreshReads, onRateStored : () -> ()) : async* () {
    let now = Time.now();
    let started = List.empty<(PayToken, async Feed, async Feed)>();
    for (token in tokens.values()) {
      var already = false;
      for ((t, _, _) in started.values()) { if (t == token) already := true };
      let recent = switch (reads.get(pairOf(token))) {
        case (?at) now - at < FRESH_READ_SPACING_NS;
        case null false;
      };
      if (not already and not recent and needsFreshRead(storeFor(oracle, rates, token), secondFor(seconds, token), now)) {
        reads.add(pairOf(token), now);
        started.add((token, fetchPrice(coinbaseUrl(token), transform), fetchPrice(coingeckoUrl(token), transform)));
      };
    };
    // First answers.
    let first = List.empty<(PayToken, Feed, Feed)>();
    for ((token, coinbaseCall, coingeckoCall) in started.values()) {
      let coinbase : Feed = try { await coinbaseCall } catch (e) { #err("read not completed: " # e.message()) };
      let coingecko : Feed = try { await coingeckoCall } catch (e) { #err("read not completed: " # e.message()) };
      first.add((token, coinbase, coingecko));
    };
    // One more try for every feed that failed, all in parallel.
    let retried = List.empty<(PayToken, Feed, ?(async Feed), Feed, ?(async Feed))>();
    for ((token, coinbase, coingecko) in first.values()) {
      let againCoinbase = switch (coinbase) { case (#err(_)) ?fetchPrice(coinbaseUrl(token), transform); case (#ok(_)) null };
      let againCoingecko = switch (coingecko) { case (#err(_)) ?fetchPrice(coingeckoUrl(token), transform); case (#ok(_)) null };
      retried.add((token, coinbase, againCoinbase, coingecko, againCoingecko));
    };
    for ((token, coinbase, againCoinbase, coingecko, againCoingecko) in retried.values()) {
      let finalCoinbase : Feed = switch (againCoinbase) {
        case null coinbase;
        case (?call) { combineTries(coinbase, try { await call } catch (e) { #err("read not completed: " # e.message()) }) };
      };
      let finalCoingecko : Feed = switch (againCoingecko) {
        case null coingecko;
        case (?call) { combineTries(coingecko, try { await call } catch (e) { #err("read not completed: " # e.message()) }) };
      };
      switch (storeFetched(storeFor(oracle, rates, token), seconds, token, finalCoinbase, finalCoingecko)) {
        case (#Ok(_)) { onRateStored() };
        case (#Err(_)) {};
      };
    };
  };

  // The final answer of a feed after its second try.
  func combineTries(first : Feed, second : Feed) : Feed {
    switch (second, first) {
      case (#ok(v), _) #ok(v);
      case (#err(again), #err(firstError)) #err(firstError # "; second try: " # again);
      case (#err(again), #ok(_)) #err(again);
    };
  };

  // Gap between two rates in bps, rounded up, measured against the lower one.
  public func gapBps(a : Nat, b : Nat) : Nat {
    let low = Nat.min(a, b);
    let high = Nat.max(a, b);
    if (low == 0) return 10_000;
    ((high - low) * 10_000 + low - 1) / low;
  };

  func secondsText(ns : Nat) : Text = (ns / 1_000_000_000).toText() # " s";

  func feedName(source : PriceSource) : Text {
    switch (source) {
      case (#coinbase) "Coinbase";
      case (#coingecko) "CoinGecko";
      case (#none) "no source";
    };
  };

  func lastErrorText(store : OracleStore) : Text {
    switch (store.lastError) {
      case (?e) { "; last read error: " # e.message };
      case null "";
    };
  };

  // The fresh-rate verdict at `now`: #ok when the main rate was read at most
  // `maxAgeNs` ago and the control (the other source, read at most 5 minutes
  // ago) differs by at most 2 %; otherwise #err with the exact cause in
  // English. Pure; never an outcall.
  public func freshRate(store : OracleStore, second : ?SecondSourceObservation, token : PayToken, now : Timestamp, maxAgeNs : Nat) : { #ok : FreshRate; #err : Text } {
    let pair = pairOf(token);
    if (store.usdE8 == 0 or store.fetchedAt == 0) return #err("No " # pair # " rate could be read" # lastErrorText(store));
    let age = ageOf(now, store.fetchedAt);
    if (age > maxAgeNs) {
      return #err("The " # pair # " rate was read " # secondsText(age) # " ago (at most " # secondsText(maxAgeNs) # ")" # lastErrorText(store));
    };
    let control = switch (second) {
      case (?o) {
        if (o.usdE8 == 0 or o.source == store.source) return #err("No control rate from the second source for " # pair # lastErrorText(store));
        o;
      };
      case null return #err("No control rate from the second source for " # pair # lastErrorText(store));
    };
    let controlAge = ageOf(now, control.fetchedAt);
    if (controlAge > CONTROL_MAX_AGE_NS) {
      return #err("The control rate of " # pair # " (" # feedName(control.source) # ") was read " # secondsText(controlAge) # " ago (at most " # secondsText(CONTROL_MAX_AGE_NS) # ")" # lastErrorText(store));
    };
    let gap = gapBps(store.usdE8, control.usdE8);
    if (gap > FRESH_MAX_DIFFERENCE_BPS) {
      return #err("The two sources of " # pair # " differ by " # gap.toText() # " bps (at most " # FRESH_MAX_DIFFERENCE_BPS.toText() # " bps)");
    };
    #ok({ token; usdE8 = store.usdE8; source = store.source; readAt = store.fetchedAt; controlSource = control.source; controlUsdE8 = control.usdE8; controlReadAt = control.fetchedAt; differenceBps = gap });
  };

  // freshRate of `token` read from the actor's stores.
  public func freshRateOf(oracle : OracleStore, rates : TokenRateStore, seconds : SecondRateStore, token : PayToken, now : Timestamp, maxAgeNs : Nat) : { #ok : FreshRate; #err : Text } {
    freshRate(storeFor(oracle, rates, token), secondFor(seconds, token), token, now, maxAgeNs);
  };

  // --- ORACLE-JIT: record of the rates used to move funds ----------------------------

  public type RateUse = Oracle.RateUse;
  public type RateUseKind = Oracle.RateUseKind;
  public type RateUseStore = Oracle.RateUseStore;

  public func newRateUseStore() : RateUseStore {
    { var next = 1; uses = Map.empty() };
  };

  // Appends one record. Synchronous: call it in the block that moves the funds,
  // so a trap there removes the record with the rest.
  public func recordRateUse(store : RateUseStore, kind : RateUseKind, ref : Nat, rate : FreshRate, now : Timestamp) {
    let n = store.next;
    store.next += 1;
    store.uses.add(n, { n; kind; ref; rate; usedAt = now });
  };

  // One page of the records, newest first; `cursor` = n of the last item of
  // the previous page (shared page rules of types/page.mo).
  public func rateUsesPage(store : RateUseStore, cursor : ?Nat, limit : Nat) : PageTypes.Page<RateUse> {
    let size = PageTypes.clampLimit(limit);
    let it = switch (cursor) {
      case null store.uses.reverseEntries();
      case (?0) return PageTypes.emptyPage<RateUse>();
      case (?c) store.uses.reverseEntriesFrom(c - 1);
    };
    let items = List.empty<RateUse>();
    var more = false;
    label scan for ((_, u) in it) {
      if (items.size() == size) {
        more := true;
        break scan;
      };
      items.add(u);
    };
    let count = items.size();
    { items = items.toArray(); nextCursor = if (more and count > 0) ?(items.at(count - 1).n) else null };
  };

  // The last valid observation of `source`, read before the main rate is
  // overwritten: the current main rate when it came from `source`, else the
  // current second when it came from `source`, else null.
  func lastObservation(store : OracleStore, second : ?SecondSourceObservation, source : PriceSource) : ?SecondSourceObservation {
    if (store.source == source and store.fetchedAt > 0 and store.usdE8 > 0) {
      return ?{ source; usdE8 = store.usdE8; fetchedAt = store.fetchedAt };
    };
    switch (second) {
      case (?o) { if (o.source == source) ?o else null };
      case null { null };
    };
  };

  // Admin refresh of one token: refused (no outcall) while its rate is valid.
  public func adminRefreshToken(oracle : OracleStore, rates : TokenRateStore, seconds : SecondRateStore, token : PayToken, transform : OutCall.Transform) : async TokenPriceResult {
    let store = storeFor(oracle, rates, token);
    let now = Time.now();
    if (store.fetchedAt > 0 and store.usdE8 > 0 and now <= store.validUntil) {
      return #Err("Refresh refused: the current " # pairOf(token) # " rate is still valid until " # store.validUntil.toText() # " (nanoseconds since the Unix epoch); no fetch was made");
    };
    switch (await fetchAndStoreToken(store, seconds, token, transform)) {
      case (#Ok(_)) { #Ok(getTokenPrice(store, seconds, token, Time.now())) };
      case (#Err(message)) { #Err(message) };
    };
  };

  // True when no rate exists or less than 5 minutes of validity remain: both
  // feeds are read (fetchAndStoreToken).
  func mainNeedsFetch(store : OracleStore, now : Timestamp) : Bool {
    store.fetchedAt == 0 or store.usdE8 == 0 or now + RETRY_SECONDS * 1_000_000_000 > store.validUntil;
  };

  // PTM-10d: true while the second-source observation is absent, has less
  // than 5 minutes of validity left, or is older than the main rate (the last
  // fetch had one feed failing). Only that feed is re-read, every 5 minutes.
  func secondNeedsFetch(store : OracleStore, second : ?SecondSourceObservation, now : Timestamp) : Bool {
    switch (second) {
      case (?o) o.fetchedAt < store.fetchedAt or now + RETRY_SECONDS * 1_000_000_000 > o.fetchedAt + VALID_FOR_NS;
      case null true;
    };
  };

  // Cycle saving: re-reads only the feed other than the main rate's source and
  // stores it as the second-source observation (fetchedAt = now); the main
  // rate is unchanged. On failure the observation is kept and lastError holds
  // the exact text. One outcall instead of two. Never traps.
  func fetchSecondOnly(store : OracleStore, seconds : SecondRateStore, token : PayToken, transform : OutCall.Transform) : async Bool {
    let (source, url, name) : (PriceSource, Text, Text) = switch (store.source) {
      case (#coingecko) { (#coinbase, coinbaseUrl(token), "Coinbase") };
      case _ { (#coingecko, coingeckoUrl(token), "CoinGecko") };
    };
    switch (await fetchPrice(url, transform)) {
      case (#ok(usdE8)) {
        setSecond(seconds, token, ?{ source; usdE8; fetchedAt = Time.now() });
        true;
      };
      case (#err(message)) {
        store.lastError := ?{ message = name # ": " # message; at = Time.now() };
        false;
      };
    };
  };

  // One timer check of `token`: both feeds when the main rate is absent or
  // about to expire, only the missing feed when just the second observation
  // is missing or stale, nothing otherwise. True when something was stored.
  func refreshToken(store : OracleStore, seconds : SecondRateStore, token : PayToken, transform : OutCall.Transform) : async Bool {
    let now = Time.now();
    if (mainNeedsFetch(store, now)) {
      switch (await fetchAndStoreToken(store, seconds, token, transform)) {
        case (#Ok(_)) { true };
        case (#Err(_)) { false };
      };
    } else if (secondNeedsFetch(store, secondFor(seconds, token), now)) {
      await fetchSecondOnly(store, seconds, token, transform);
    } else {
      false;
    };
  };

  // Arms the ck-token rate timers (called from the actor body on every install
  // and upgrade): immediate check, then every 5 minutes; fetches when a rate
  // is absent or under 5 minutes of validity remain.
  // `onRateStored` runs synchronously after each newly stored rate (the actor
  // uses it to persist the opening of filling pools); it is not an import of
  // the DEX modules, so there is no import cycle.
  public func startTokenTimers<system>(rates : TokenRateStore, seconds : SecondRateStore, transform : OutCall.Transform, onRateStored : () -> ()) : () {
    func tick() : async () {
      for ((store, token) in [(rates.ckbtc, #ckbtc), (rates.ckusdc, #ckusdc), (rates.ckusdt, #ckusdt), (rates.cketh, #cketh)].values()) {
        if (await refreshToken(store, seconds, token, transform)) { onRateStored() };
      };
    };
    ignore Timer.setTimer<system>(#seconds(0), tick);
    ignore Timer.recurringTimer<system>(#seconds(RETRY_SECONDS), tick);
  };

  // USD price scale: prices are stored as USD * 10^8.
  public let PRICE_SCALE : Nat = 100_000_000;

  // A rate is valid for 1 hour after it was fetched (ns).
  public let VALID_FOR_NS : Nat = 3_600_000_000_000;

  // A rate is still usable up to 5 minutes after validUntil (ns).
  public let GRACE_NS : Nat = 300_000_000_000;

  // Maximum age at which a rate is used: VALID_FOR_NS + GRACE_NS (ns).
  public let MAX_RATE_AGE_NS : Nat = 3_900_000_000_000;

  // Timer period: hourly fetch; retry every 5 minutes when every source fails.
  public let REFRESH_SECONDS : Nat = 3_600;
  public let RETRY_SECONDS : Nat = 300;

  // Primary feed: Coinbase spot, JSON `{"data":{"amount":"N.NN",...}}` (string).
  public let COINBASE_URL = "https://api.coinbase.com/v2/prices/ICP-USD/spot";

  // Backup feed: CoinGecko simple price, JSON `{"internet-computer":{"usd":N.NN}}`.
  public let COINGECKO_URL = "https://api.coingecko.com/api/v3/simple/price?ids=internet-computer&vs_currencies=usd";

  // Response ceiling for the price outcalls (headers included). Bodies are
  // 34-60 bytes (Coinbase spot, CoinGecko simple price, probed 2026-11-17);
  // 8 000 leaves room for the provider headers and halves the byte charge.
  let MAX_RESPONSE_BYTES : Nat64 = 8_000;

  // 0.001 USD in usdE8 units.
  let ROUNDING_UNIT : Nat = 100_000;

  // The stored rate as the public view (usable computed against `now`).
  // Never performs an outcall.
  public func getPrice(store : OracleStore, now : Timestamp) : IcpPrice {
    {
      usdE8 = store.usdE8;
      source = store.source;
      fetchedAt = store.fetchedAt;
      validUntil = store.validUntil;
      usable = isUsable(store, now);
      lastError = store.lastError;
      lastSuccessAt = store.lastSuccessAt;
    };
  };

  // True when a rate exists and now <= validUntil + 5 minutes.
  public func isUsable(store : OracleStore, now : Timestamp) : Bool {
    store.usdE8 > 0 and store.fetchedAt > 0 and now <= store.validUntil + GRACE_NS;
  };

  // The stored usdE8 when usable at `now`, otherwise null. Used by purchases;
  // never performs an outcall.
  public func usableRate(store : OracleStore, now : Timestamp) : ?Nat {
    if (isUsable(store, now)) ?store.usdE8 else null;
  };

  // Fetches Coinbase, then CoinGecko; on success stores { usdE8; source;
  // fetchedAt = now; validUntil = now + 1 h } and lastSuccessAt; on failure
  // records lastError (exact text, date) and keeps the stored rate. Timer
  // context only (update). Never traps.
  public func fetchAndStore(store : OracleStore, seconds : SecondRateStore, transform : OutCall.Transform) : async PriceResult {
    await fetchAndStoreToken(store, seconds, #icp, transform);
  };

  func storeRate(store : OracleStore, usdE8 : Nat, source : PriceSource) : IcpPrice {
    let now = Time.now();
    store.usdE8 := usdE8;
    store.source := source;
    store.fetchedAt := now;
    store.validUntil := now + VALID_FOR_NS;
    store.lastSuccessAt := ?now;
    getPrice(store, now);
  };

  // Admin refresh: refuses with #Err("... rate still valid until <time>")
  // and no outcall while now <= validUntil; otherwise fetchAndStore.
  public func adminRefresh(store : OracleStore, seconds : SecondRateStore, transform : OutCall.Transform) : async PriceResult {
    let now = Time.now();
    if (store.fetchedAt > 0 and store.usdE8 > 0 and now <= store.validUntil) {
      return #Err("Refresh refused: the current ICP/USD rate is still valid until " # store.validUntil.toText() # " (nanoseconds since the Unix epoch); no fetch was made");
    };
    await fetchAndStore(store, seconds, transform);
  };

  // Arms the rate timer (called from the actor body, so on every install and
  // upgrade): an immediate first check, then a check every 5 minutes. A check
  // fetches when no rate exists or less than 5 minutes of validity remain, so
  // a successful rate is refetched once an hour and a failed fetch is retried
  // every 5 minutes.
  // `onRateStored` runs synchronously after each newly stored rate.
  public func startTimer<system>(store : OracleStore, seconds : SecondRateStore, transform : OutCall.Transform, onRateStored : () -> ()) : () {
    func tick() : async () {
      if (await refreshToken(store, seconds, #icp, transform)) { onRateStored() };
    };
    ignore Timer.setTimer<system>(#seconds(0), tick);
    ignore Timer.recurringTimer<system>(#seconds(RETRY_SECONDS), tick);
  };

  // Transform helper for the actor's `transform` query: keeps only the price
  // extracted from the body, rounded to 0.001 USD (no headers, no other JSON).
  // The calls of caffeineai-http-outcalls are non-replicated (one node makes
  // each call, no consensus between replicas): here the transform only
  // reduces the response to the rounded price, which also lowers the cost.
  public func transform(input : OutCall.TransformationInput) : OutCall.TransformationOutput {
    let response = input.response;
    let price : ?Nat = if (response.status != 200) null else switch (response.body.decodeUtf8()) {
      case (?text) {
        switch (priceAfter(text, "\"amount\":")) {
          case (?p) ?p;
          case null priceAfter(text, "\"usd\":");
        };
      };
      case null null;
    };
    let body = switch (price) {
      case (?p) formatE8Milli((p + ROUNDING_UNIT / 2) / ROUNDING_UNIT * ROUNDING_UNIT);
      case null "";
    };
    { status = response.status; headers = []; body = body.encodeUtf8() };
  };

  // The number following `marker` in `text`, in usdE8 units.
  func priceAfter(text : Text, marker : Text) : ?Nat {
    let parts = text.split(#text marker);
    ignore parts.next();
    switch (parts.next()) {
      case (?rest) parseDecimalE8(rest);
      case null null;
    };
  };

  // usdE8 (a multiple of 0.001 USD) as canonical "W.FFF" text.
  func formatE8Milli(value : Nat) : Text {
    let milli = (value % PRICE_SCALE) / ROUNDING_UNIT;
    let pad = if (milli < 10) "00" else if (milli < 100) "0" else "";
    (value / PRICE_SCALE).toText() # "." # pad # milli.toText();
  };

  // GETs `url`; the transform reduces the body to the canonical price text.
  // #err carries the exact failure text.
  func fetchPrice(url : Text, transform : OutCall.Transform) : async { #ok : Nat; #err : Text } {
    try {
      let response = await OutCall.httpRequest({
        url;
        method = #get;
        headers = [{ name = "Accept"; value = "application/json" }];
        body = null;
        maxResponseBytes = MAX_RESPONSE_BYTES;
        transform;
      });
      if (response.status != 200) {
        return #err("HTTP status " # response.status.toText());
      };
      let body = response.body.decodeUtf8() ?? "";
      switch (parseDecimalE8(body)) {
        case (?price) {
          if (price == 0) #err("price not found in the response body") else #ok(price);
        };
        case null { #err("price not found in the response body") };
      };
    } catch (e) {
      #err("outcall rejected: " # e.message());
    };
  };

  // Parses a leading decimal number (optionally preceded by spaces / a quote)
  // into units of 10^-8, truncating digits beyond the 8th decimal.
  func parseDecimalE8(text : Text) : ?Nat {
    var whole = 0;
    var frac = 0;
    var fracDigits = 0;
    var digits = 0;
    var seenDot = false;
    for (c in text.chars()) {
      let code = c.toNat32().toNat();
      if (code >= 48 and code <= 57) {
        let value : Int = code - 48;
        let d = value.toNat();
        if (seenDot) {
          if (fracDigits < 8) {
            frac := frac * 10 + d;
            fracDigits += 1;
          };
        } else {
          whole := whole * 10 + d;
        };
        digits += 1;
      } else if (c == '.' and not seenDot) {
        seenDot := true;
      } else if (digits == 0 and not seenDot and (c == ' ' or c == '\"')) {
        // skip leading whitespace / opening quote
      } else {
        break;
      };
    };
    if (digits == 0) {
      return null;
    };
    while (fracDigits < 8) {
      frac := frac * 10;
      fracDigits += 1;
    };
    ?(whole * PRICE_SCALE + frac);
  };
};
