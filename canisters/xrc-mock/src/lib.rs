use candid::{CandidType, Principal};
use ic_cdk::{init, post_upgrade, query, update};
use serde::{Deserialize, Serialize};
use std::cell::RefCell;
use std::collections::BTreeMap;

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum AssetClass {
    Cryptocurrency,
    FiatCurrency,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Asset {
    pub symbol: String,
    pub class: AssetClass,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct GetExchangeRateRequest {
    pub base_asset: Asset,
    pub quote_asset: Asset,
    pub timestamp: Option<u64>,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct ExchangeRateMetadata {
    pub decimals: u32,
    pub base_asset_num_received_rates: u64,
    pub base_asset_num_queried_sources: u64,
    pub quote_asset_num_received_rates: u64,
    pub quote_asset_num_queried_sources: u64,
    pub standard_deviation: u64,
    pub forex_timestamp: Option<u64>,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct ExchangeRate {
    pub base_asset: Asset,
    pub quote_asset: Asset,
    pub timestamp: u64,
    pub rate: u64,
    pub metadata: ExchangeRateMetadata,
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub enum ExchangeRateError {
    AnonymousPrincipalNotAllowed,
    Pending,
    CryptoBaseAssetNotFound,
    CryptoQuoteAssetNotFound,
    StablecoinRateNotFound,
    StablecoinRateTooFewRates,
    StablecoinRateZeroRate,
    ForexInvalidTimestamp,
    ForexBaseAssetNotFound,
    ForexQuoteAssetNotFound,
    ForexAssetsNotFound,
    RateLimited,
    NotEnoughCycles,
    FailedToAcceptCycles,
    InconsistentRatesReceived,
    Other { code: u32, description: String },
}

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub enum GetExchangeRateResult {
    Ok(ExchangeRate),
    Err(ExchangeRateError),
}

#[derive(Default)]
struct XrcMockState {
    owner: Option<Principal>,
    rates: BTreeMap<(String, String), (u64, u32)>,
}

thread_local! {
    static STATE: RefCell<XrcMockState> = RefCell::new(XrcMockState::default());
}

fn seed_default_rates(st: &mut XrcMockState) {
    st.rates
        .insert(("BTC".into(), "USD".into()), (100_000_00000000, 8));
    st.rates
        .insert(("ETH".into(), "USD".into()), (3_500_00000000, 8));
    st.rates
        .insert(("ICP".into(), "USD".into()), (10_00000000, 8));
    st.rates
        .insert(("USDC".into(), "USD".into()), (1_00000000, 8));
    st.rates
        .insert(("USDT".into(), "USD".into()), (1_00000000, 8));
}

#[init]
fn init(owner: Option<Principal>) {
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        st.owner = owner;
        seed_default_rates(&mut st);
    });
}

#[post_upgrade]
fn post_upgrade(owner: Option<Principal>) {
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        if owner.is_some() {
            st.owner = owner;
        }
        if st.rates.is_empty() {
            seed_default_rates(&mut st);
        }
    });
}

#[update]
fn set_rate(base_symbol: String, quote_symbol: String, rate: u64, decimals: u32) {
    let caller = ic_cdk::api::msg_caller();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        if let Some(owner) = st.owner {
            if caller != owner {
                ic_cdk::trap("xrc-mock: unauthorized set_rate");
            }
        }
        st.rates
            .insert((base_symbol, quote_symbol), (rate, decimals));
    });
}

#[query]
fn get_exchange_rate(req: GetExchangeRateRequest) -> GetExchangeRateResult {
    let now_secs = ic_cdk::api::time() / 1_000_000_000;
    STATE.with(|s| {
        let st = s.borrow();
        let key = (
            req.base_asset.symbol.clone(),
            req.quote_asset.symbol.clone(),
        );
        match st.rates.get(&key) {
            Some(&(rate, decimals)) => GetExchangeRateResult::Ok(ExchangeRate {
                base_asset: req.base_asset,
                quote_asset: req.quote_asset,
                timestamp: req.timestamp.unwrap_or(now_secs),
                rate,
                metadata: ExchangeRateMetadata {
                    decimals,
                    base_asset_num_received_rates: 7,
                    base_asset_num_queried_sources: 7,
                    quote_asset_num_received_rates: 7,
                    quote_asset_num_queried_sources: 7,
                    standard_deviation: 0,
                    forex_timestamp: None,
                },
            }),
            None => GetExchangeRateResult::Err(ExchangeRateError::CryptoBaseAssetNotFound),
        }
    })
}

ic_cdk::export_candid!();
