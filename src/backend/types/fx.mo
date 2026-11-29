module {
  // Nanoseconds since the Unix epoch, as returned by Time.now().
  public type Timestamp = Int;

  // Fixed-point scale of every stored rate: rateE8 = rate * 100_000_000.
  // Example: 1 EUR = 1.1081 USD is stored as 110_810_000. EUR is always 100_000_000.
  public type RateE8 = Nat;

  // One currency code among USD, EUR, GBP, CAD, AUD, CHF, JPY, CNY, INR, BRL, MXN, KRW.
  // Units of that currency per 1 EUR, as published by the ECB.
  public type FxRate = {
    code : Text;
    rateE8 : RateE8;
  };

  // Stored state (stable). Holds the last successfully received rates; a failed
  // read never clears them.
  public type FxStore = {
    var rates : [FxRate];
    var ecbDate : ?Text; // ECB publication date, "YYYY-MM-DD"
    var fetchedAt : ?Timestamp; // last successful read
    var lastAttemptAt : ?Timestamp;
    var lastError : ?Text; // null after a successful read
  };

  // Public view of one of the 12 supported currencies; rateE8 is null when none was ever received.
  public type FxRateView = {
    code : Text;
    rateE8 : ?RateE8;
  };

  public type FxRatesView = {
    rates : [FxRateView]; // always the 12 supported currencies, in a fixed order
    ecbDate : ?Text;
    fetchedAt : ?Timestamp;
    lastAttemptAt : ?Timestamp;
    lastError : ?Text;
  };
};
