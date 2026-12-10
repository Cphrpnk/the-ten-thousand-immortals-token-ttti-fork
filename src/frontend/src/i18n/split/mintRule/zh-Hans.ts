import type en from "./en";

const share =
  "每次铸造的价格为 10,000 USD 储备本金加上配对流动性，并收取 1% 创建者费用。没有流动性锁定。";
const remainder =
  "路径 A 将铸造的 TTI 与配对资产放入池中，并向您发放 IS。路径 B 将 TTI 发送到您的钱包，并将一个单独的非 TTI 交易对放入池中。";
const payment =
  "储备始终精确收到 10,000 USD × q。创建者获得 20,000 USD × q 基数的 1%。其余为您的流动性，保留在您的仓位中。";
const redemption =
  "TTI 可按每枚 TTI 10,000 USD 与其在储备中所占份额两者中的较低者，向担保储备转让。";

const zhHans: typeof en = {
  share,
  remainder,
  payment,
  redemption,
  all: `${share} ${remainder} ${payment} ${redemption}`,
};

export default zhHans;
