import mintRule from "../mintRule/zh-Hans";
import type en from "./en";

const zhHans: typeof en = {
  label: "首次铸造",
  intro:
    "TTI 是对担保储备的比例索取权。您存入资金并获得 TTI。该代币为不记名形式：持有人可以将其交还，并取回自己在公共储备中的份额，在首次铸造开放期间每枚 TTI 上限为 10,000 USD。TTI 不会转换为其他代币。",
  errorText: "实时分配数据暂时不可用。",
  retry: "重试",
  statusComplete: "铸造已结束——剩余部分进入密封拍卖",
  statusPaused: "铸造已暂停",
  statusCurrent: "当前铸造",
  pricePerToken: "每枚 TTI 价格（不含手续费）",
  totalSupply: "总供应量",
  remaining: "剩余",
  progressAria: (percent: string) => `总供应量：最大供应量的 ${percent}%`,
  totalSupplyLine: (
    total: string,
    max: string,
    symbol: string,
    percent: string,
  ) => `总供应量：${total} / ${max} ${symbol}（${percent}%）`,
  disclosuresTitle: "创建者声明",
  disclosure1: `${mintRule.all} 被拒绝的交易对申请押金，无论何种代币（包括 TTI），都进入预留的永久流动性。创建者的持有量已申报并公开：为创建者持有的金额按代币列在 Pools 页面上。创建者不维护任何价格，也不为制造交易量而交易。任何人，包括创建者，均可自行决定提供流动性，并可按锁定规则撤回。只相信您能够验证的内容。`,
  disclosure2:
    "TTI 与 THAT 出自同一创建者。TTI 与 THAT 没有任何关联：它不能兑换为 THAT，不能在 THAT 中使用，也不能转换为任何其他东西。",
};

export default zhHans;
