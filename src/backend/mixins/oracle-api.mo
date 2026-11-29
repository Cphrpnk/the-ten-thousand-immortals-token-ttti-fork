import Principal "mo:core/Principal";
import Runtime "mo:core/Runtime";
import Time "mo:core/Time";
import OutCall "mo:caffeineai-http-outcalls/outcall";
import AccessControl "mo:caffeineai-authorization/access-control";
import Oracle "../types/oracle";
import OracleLib "../lib/oracle";
import PageTypes "../types/page";

// `transform` is the actor-level query declared in main.mo.
mixin (
  oracle : OracleLib.OracleStore,
  accessControlState : AccessControl.AccessControlState,
  transform : OutCall.Transform,
  tokenRates : OracleLib.TokenRateStore,
  secondRates : Oracle.SecondRateStore,
  rateUses : Oracle.RateUseStore,
) {
  // Returns the stored ICP/USD rate. Callable by anyone, including anonymous.
  // Never performs an outcall.
  public query func getIcpPrice() : async Oracle.IcpPrice {
    OracleLib.getPrice(oracle, Time.now());
  };

  // Every pay token's stored USD rate (ICP, BTC, USDC, USDT, ETH). Public; never
  // performs an outcall.
  public query func getTokenPrices() : async [Oracle.TokenPrice] {
    OracleLib.allPrices(oracle, tokenRates, secondRates, Time.now());
  };

  // The stored hourly BTC/USD rate, null while none has been fetched. Public,
  // display-only; never performs an outcall.
  public query func getBtcUsdRate() : async ?Oracle.BtcUsdRate {
    OracleLib.getBtcUsdRate(tokenRates);
  };

  // The stored hourly ETH/USD rate (Coinbase, then CoinGecko), null while none
  // has been fetched. Public; never performs an outcall. The same rate is part
  // of getTokenPrices (#cketh) and is refreshed by refreshTokenPrice(#cketh).
  public query func getEthUsdRate() : async ?Oracle.EthUsdRate {
    OracleLib.getEthUsdRate(tokenRates);
  };

  // Admin-only. Allowed only when the current rate is absent or past
  // validUntil; otherwise refused with #Err and no outcall.
  public shared ({ caller }) func refreshIcpPrice() : async Oracle.PriceResult {
    if (not AccessControl.isAdmin(accessControlState, caller)) {
      Runtime.trap("Unauthorized: only admins can refresh the ICP price");
    };
    await OracleLib.adminRefresh(oracle, secondRates, transform);
  };

  // ORACLE-JIT: admin only. The rates used to move funds (mints, redemption
  // legs, auction settlements), newest first, one page (rules of types/page.mo):
  // the rate, its feed and reading time, the control of the other source and
  // the gap between the two. Never performs an outcall.
  public query ({ caller }) func getRateUses(cursor : ?Nat, limit : Nat) : async PageTypes.Page<Oracle.RateUse> {
    if (not AccessControl.isAdmin(accessControlState, caller)) {
      Runtime.trap("Unauthorized: only admins can read the rates used");
    };
    OracleLib.rateUsesPage(rateUses, cursor, limit);
  };

  // Admin-only refresh of one pay token's rate; same rule as refreshIcpPrice.
  public shared ({ caller }) func refreshTokenPrice(token : Oracle.PayToken) : async Oracle.TokenPriceResult {
    if (not AccessControl.isAdmin(accessControlState, caller)) {
      Runtime.trap("Unauthorized: only admins can refresh token prices");
    };
    await OracleLib.adminRefreshToken(oracle, tokenRates, secondRates, token, transform);
  };
};
