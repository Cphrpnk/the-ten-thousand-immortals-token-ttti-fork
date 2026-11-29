// ECB reference rates for the display-currency selector: adds the empty
// `fxStore`. No other stable variable is read or changed; no balance, block or
// sale.reserved is touched. No rate exists until the first successful read.
module {
  type FxRate = { code : Text; rateE8 : Nat };
  type FxStore = {
    var rates : [FxRate];
    var ecbDate : ?Text;
    var fetchedAt : ?Int;
    var lastAttemptAt : ?Int;
    var lastError : ?Text;
  };

  type OldActor = {};
  type NewActor = { fxStore : FxStore };

  public func migration(_old : OldActor) : NewActor {
    {
      fxStore = {
        var rates = [];
        var ecbDate = null;
        var fetchedAt = null;
        var lastAttemptAt = null;
        var lastError = null;
      };
    };
  };
};
