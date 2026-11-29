import type en from "./en";

const zhHans: typeof en = {
  oracleCoinbase:
    "Coinbase 的 ICP-USD、BTC-USD、USDC-USD 和 USDT-USD 现货价格（https://api.coinbase.com/v2/prices/<PAIR>/spot）",
  oracleCoingecko:
    "Coinbase 不可用时，使用 CoinGecko 的 internet-computer、bitcoin、usd-coin 和 tether 简单价格（https://api.coingecko.com/api/v3/simple/price）",
  refreshPolicy:
    "在每次铸造、每次转让和每次拍卖结算之前，合约会自行从 Coinbase 和 CoinGecko 并行读取所需的美元汇率。这些是非复制的 HTTP 调用：每次调用由网络中的单个节点完成。所用汇率在 30 秒内读取，另一来源须在 2 % 以内确认（其读取时间不超过 5 分钟）。没有最新且经确认的汇率时，操作将被拒绝，且不扣除任何款项。汇率也会每小时刷新一次用于显示。",
  roundingRule:
    "TTTI-T 金额向下取整至 1 个基本单位（0.00000001 TTTI-T）。所交付金额的费用向上取整至所支付代币的 1 个基本单位（ICP 和 ckBTC：8 位小数；ckUSDC 和 ckUSDT：6 位小数）。",
  excessPaymentHandling: "所支付代币中超出所交付内容费用的部分一概不收取。",
  deliveryOrder:
    "先进行新铸造，直至 1 TTTI-T 的最大供应量（100_000_000 个基本单位）；仍可铸造的数量为最大供应量减去总供应量。代币无法销毁。手续费账户中收取的转账手续费归创建者所有，绝不会交付给买方。",
};

export default zhHans;
