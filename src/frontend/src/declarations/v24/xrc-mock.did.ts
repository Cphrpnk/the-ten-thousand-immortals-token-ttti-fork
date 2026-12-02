import type { ActorSubclass } from "@icp-sdk/core/agent";
import type { IDL } from "@icp-sdk/core/candid";

export type Opt<T> = [] | [T];

export type AssetClass = { Cryptocurrency: null } | { FiatCurrency: null };

export interface XrcAsset {
  class: AssetClass;
  symbol: string;
}

export interface ExchangeRateMetadata {
  decimals: number;
  forex_timestamp: Opt<bigint>;
  quote_asset_num_received_rates: bigint;
  base_asset_num_received_rates: bigint;
  base_asset_num_queried_sources: bigint;
  standard_deviation: bigint;
  quote_asset_num_queried_sources: bigint;
}

export interface ExchangeRate {
  metadata: ExchangeRateMetadata;
  rate: bigint;
  timestamp: bigint;
  quote_asset: XrcAsset;
  base_asset: XrcAsset;
}

export type ExchangeRateError =
  | { AnonymousPrincipalNotAllowed: null }
  | { CryptoQuoteAssetNotFound: null }
  | { FailedToAcceptCycles: null }
  | { ForexBaseAssetNotFound: null }
  | { CryptoBaseAssetNotFound: null }
  | { StablecoinRateTooFewRates: null }
  | { ForexAssetsNotFound: null }
  | { InconsistentRatesReceived: null }
  | { RateLimited: null }
  | { StablecoinRateZeroRate: null }
  | { Other: { code: number; description: string } }
  | { ForexInvalidTimestamp: null }
  | { NotEnoughCycles: null }
  | { ForexQuoteAssetNotFound: null }
  | { StablecoinRateNotFound: null }
  | { Pending: null };

export interface GetExchangeRateRequest {
  timestamp: Opt<bigint>;
  quote_asset: XrcAsset;
  base_asset: XrcAsset;
}

export type GetExchangeRateResult =
  | { Ok: ExchangeRate }
  | { Err: ExchangeRateError };

export interface XrcMockService {
  get_exchange_rate: (
    req: GetExchangeRateRequest,
  ) => Promise<GetExchangeRateResult>;
  set_rate: (
    baseSymbol: string,
    quoteSymbol: string,
    rate: bigint,
    decimals: number,
  ) => Promise<void>;
}

export type XrcMockActor = ActorSubclass<XrcMockService>;

export const xrcMockIdlFactory: IDL.InterfaceFactory = ({ IDL }) => {
  const AssetClass = IDL.Variant({
    Cryptocurrency: IDL.Null,
    FiatCurrency: IDL.Null,
  });
  const Asset = IDL.Record({ class: AssetClass, symbol: IDL.Text });
  const GetExchangeRateRequest = IDL.Record({
    timestamp: IDL.Opt(IDL.Nat64),
    quote_asset: Asset,
    base_asset: Asset,
  });
  const ExchangeRateMetadata = IDL.Record({
    decimals: IDL.Nat32,
    forex_timestamp: IDL.Opt(IDL.Nat64),
    quote_asset_num_received_rates: IDL.Nat64,
    base_asset_num_received_rates: IDL.Nat64,
    base_asset_num_queried_sources: IDL.Nat64,
    standard_deviation: IDL.Nat64,
    quote_asset_num_queried_sources: IDL.Nat64,
  });
  const ExchangeRate = IDL.Record({
    metadata: ExchangeRateMetadata,
    rate: IDL.Nat64,
    timestamp: IDL.Nat64,
    quote_asset: Asset,
    base_asset: Asset,
  });
  const ExchangeRateError = IDL.Variant({
    AnonymousPrincipalNotAllowed: IDL.Null,
    CryptoQuoteAssetNotFound: IDL.Null,
    FailedToAcceptCycles: IDL.Null,
    ForexBaseAssetNotFound: IDL.Null,
    CryptoBaseAssetNotFound: IDL.Null,
    StablecoinRateTooFewRates: IDL.Null,
    ForexAssetsNotFound: IDL.Null,
    InconsistentRatesReceived: IDL.Null,
    RateLimited: IDL.Null,
    StablecoinRateZeroRate: IDL.Null,
    Other: IDL.Record({ code: IDL.Nat32, description: IDL.Text }),
    ForexInvalidTimestamp: IDL.Null,
    NotEnoughCycles: IDL.Null,
    ForexQuoteAssetNotFound: IDL.Null,
    StablecoinRateNotFound: IDL.Null,
    Pending: IDL.Null,
  });
  const GetExchangeRateResult = IDL.Variant({
    Ok: ExchangeRate,
    Err: ExchangeRateError,
  });
  return IDL.Service({
    get_exchange_rate: IDL.Func(
      [GetExchangeRateRequest],
      [GetExchangeRateResult],
      ["query"],
    ),
    set_rate: IDL.Func([IDL.Text, IDL.Text, IDL.Nat64, IDL.Nat32], [], []),
  });
};
