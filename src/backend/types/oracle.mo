import Map "mo:core/Map";
import Pay "pay-token";

module {
  // USD rate domain types. Rates are set once an hour by a canister timer
  // (Coinbase first, then CoinGecko) and apply to every purchase in that
  // hour. No price is fetched during a purchase.

  public type PayToken = Pay.PayToken;

  // Nanoseconds since the Unix epoch (Time.now()). 0 = never.
  public type Timestamp = Int;

  // Which feed produced the stored rate. #none while no rate exists.
  public type PriceSource = {
    #none;
    #coinbase;
    #coingecko;
  };

  // The last failed fetch: the exact error text and when it happened.
  public type PriceError = {
    message : Text;
    at : Timestamp;
  };

  // The stored ICP/USD rate.
  // `usdE8` = USD price of 1 whole ICP * 10^8 (0 while no rate exists).
  // `fetchedAt` = when the rate was fetched (0 = never).
  // `validUntil` = fetchedAt + 1 hour (0 = never).
  // `usable` = a rate exists and now <= validUntil + 5 minutes; purchases are
  // refused with #priceUnavailable otherwise.
  // `lastError` = last failed fetch (exact text, date); `lastSuccessAt` = date
  // of the last successful fetch.
  public type IcpPrice = {
    usdE8 : Nat;
    source : PriceSource;
    fetchedAt : Timestamp;
    validUntil : Timestamp;
    usable : Bool;
    lastError : ?PriceError;
    lastSuccessAt : ?Timestamp;
  };

  // Result of refreshIcpPrice: the new rate, or an error text (including the
  // refusal "rate still valid until <time>" when no fetch was made).
  public type PriceResult = {
    #Ok : IcpPrice;
    #Err : Text;
  };

  // PTM-10d: the rate the other feed returned in the same fetch. `source` is
  // #coinbase or #coingecko and differs from the main rate's source; the
  // main rate is the first feed that answered, this is the second one.
  public type SecondSourceObservation = {
    source : PriceSource;
    usdE8 : Nat; // USD per whole token * 10^8
    fetchedAt : Timestamp;
  };

  // Stable store of the second-source observation per pay token (null = none
  // stored). Separate from the main rate stores, which keep their shape.
  public type SecondRateStore = {
    var icp : ?SecondSourceObservation;
    var ckbtc : ?SecondSourceObservation;
    var ckusdc : ?SecondSourceObservation;
    var ckusdt : ?SecondSourceObservation;
    var cketh : ?SecondSourceObservation; // ETH-USD (20261217_000000)
  };

  // One pay token's stored USD rate (ICP-USD, BTC-USD, USDC-USD, USDT-USD),
  // same fields and rules as IcpPrice, plus the second-source observation.
  public type TokenPrice = {
    secondSource : ?SecondSourceObservation; // null while no second rate is stored
    token : PayToken;
    pair : Text; // e.g. "BTC-USD"
    usdE8 : Nat; // USD per whole token * 10^8, 0 = no rate
    source : PriceSource;
    fetchedAt : Timestamp;
    validUntil : Timestamp; // fetchedAt + 1 h
    usable : Bool; // rate exists and now <= validUntil + 5 minutes
    lastError : ?PriceError;
    lastSuccessAt : ?Timestamp;
  };

  // The stored hourly BTC/USD rate, same shape as the stored ICP/USD rate.
  // Display-only (wallet USD value of ckBTC); never used by purchases.
  public type BtcUsdRate = {
    usdE8 : Nat; // USD per whole BTC * 10^8
    source : PriceSource;
    fetchedAt : Timestamp;
    validUntil : Timestamp; // fetchedAt + 1 h
  };

  // The stored hourly ETH/USD rate (Coinbase ETH-USD, then CoinGecko
  // "ethereum"), same shape as BtcUsdRate. null from getEthUsdRate while no
  // rate was fetched. The ckETH mint additionally requires a fresh rate that
  // agrees with the second source within 2 percent (no fallback rate).
  public type EthUsdRate = {
    usdE8 : Nat; // USD per whole ETH * 10^8
    source : PriceSource;
    fetchedAt : Timestamp;
    validUntil : Timestamp; // fetchedAt + 1 h
  };

  // Result of refreshTokenPrice (refused with #Err while the rate is valid).
  public type TokenPriceResult = {
    #Ok : TokenPrice;
    #Err : Text;
  };

  // ORACLE-JIT: a rate read just before funds move, with its control (the
  // other source). usdE8 values are USD per whole token * 10^8.
  public type FreshRate = {
    token : PayToken;
    usdE8 : Nat;
    source : PriceSource;
    readAt : Timestamp;
    controlSource : PriceSource;
    controlUsdE8 : Nat;
    controlReadAt : Timestamp;
    differenceBps : Nat; // gap between the two sources, rounded up
  };

  // What a recorded rate was used for and the record it belongs to: the mint
  // id, the redemption id (one record per paid reserve token) or the bid id.
  public type RateUseKind = { #mint; #redemption; #auctionSettlement };

  // ORACLE-JIT: one rate used to move funds, kept for the admin (append only).
  public type RateUse = {
    n : Nat; // sequence number
    kind : RateUseKind;
    ref : Nat;
    rate : FreshRate;
    usedAt : Timestamp; // when the funds moved
  };

  public type RateUseStore = {
    var next : Nat;
    uses : Map.Map<Nat, RateUse>;
  };
};
