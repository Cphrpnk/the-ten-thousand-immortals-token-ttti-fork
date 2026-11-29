import type en from "./en";

const zhHans: typeof en = {
  label: "TTTI 是什么",
  title: "TTTI 就是那一万。",
  p1: "组织严密。可靠。设计上可互换：每个单位完全相同，每笔转账都以同样的方式结算。",
  p2: "TTTI 只做一件事，并且从不失手：转移价值。",
  p3: "工具的价值，取决于握着它的那只手。",
  vaultTitle: "理解 TTTI-T：金库与市场",
  vaultIntro:
    "TTTI-T 是一项独特的链上稀缺性实验，硬性上限恰好为 1 个代币。但它究竟如何保持价值、如何交易？可以把它分成两部分来理解：衣帽间和车行。",
  reserveHeading: "1. 担保储备（衣帽间寄存牌）",
  reserveText:
    "当您铸造 TTTI-T 时，付款中的固定金额（每个完整 TTTI-T 10,000 USD）会直接进入智能合约的担保储备。可以把您的 TTTI-T 想象成一张衣帽间寄存牌。您可以随时把寄存牌交还给合约，每个 TTTI-T 最多获得 10,000 USD：即 10,000 USD 与其在储备中实际持有资产里所占份额（按当前汇率计算）两者中的较低者。交还的 TTTI-T 永远不会被销毁；它只是回到合约中，日后再被拍卖。",
  poolHeading: "2. 流动性池（二手车行）",
  poolText1:
    "要卖一辆车，只需登一则分类广告。但要经营一家任何人都能走进来即时交易的车行，您既需要库存，也需要收银台里有现金。TTTI-T 流动性池就是这样：一个同时持有 TTTI-T 和支付代币（如 ckUSDC 或 ckBTC）的共享市场。",
  poolText2:
    "由于资金池需要两边才能运作，合约要求“利益共担”（skin in the game）。每次铸造时，您新铸造的 TTTI-T 中的一个强制份额及其对应的美元部分，会以您的名义锁定在池中（最长 3 个月），以确保市场始终有深度。其余代币由您选择：提供更多流动性以赚取手续费，或把它们留在钱包中备用。",
  factsTitle: "事实",
  factMaxSupply: "最大供应量：10,000 TTTI",
  factDecimals: "8 位小数",
  factSmallestUnit: "最小单位：0.00000001 TTTI",
  factLedger: "账本延续自早期测试版本（见技术详情）",
  ledgerStandards: "账本标准",
};

export default zhHans;
