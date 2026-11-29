const en = {
  oracleCoinbase:
    "Coinbase spot price for ICP-USD, BTC-USD, USDC-USD and USDT-USD (https://api.coinbase.com/v2/prices/<PAIR>/spot)",
  oracleCoingecko:
    "CoinGecko simple price for internet-computer, bitcoin, usd-coin and tether, if Coinbase is unavailable (https://api.coingecko.com/api/v3/simple/price)",
  refreshPolicy:
    "Just before each mint, each cession and each auction settlement, the contract reads the USD rates it needs itself, from Coinbase and CoinGecko in parallel. These are non-replicated HTTP calls: one network node makes each call. The rate used was read less than 30 seconds earlier, and the other source confirms it within 2 % (a reading less than 5 minutes old). Without a fresh, confirmed rate the operation is refused and nothing is taken. The rates are also refreshed once an hour for display.",
  roundingRule:
    "TTTI-T amounts are rounded down to 1 base unit (0.00000001 TTTI-T). The cost of a delivered amount is rounded up to 1 base unit of the paid token (ICP and ckBTC: 8 decimals; ckUSDC and ckUSDT: 6 decimals).",
  excessPaymentHandling:
    "No amount of the paid token beyond the cost of what is delivered is taken.",
  deliveryOrder:
    "Fresh minting first, up to the 1 TTTI-T max supply (100_000_000 base units); what can still be minted is the max supply minus the total supply. Tokens cannot be burned. Transfer fees collected in the fee account belong to the creator and are never delivered to buyers.",
};

export default en;
