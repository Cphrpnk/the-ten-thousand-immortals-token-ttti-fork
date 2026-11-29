import type en from "./en";

const zhHans: typeof en = {
  notRecorded: "原因未记录",
  withOutcome: (cause: string, outcome: string) => `${cause}。${outcome}`,
  sentence: (cause: string) => `${cause}。`,
  causeLine: (cause: string) => `原因：${cause}`,

  fundsNothingTaken: "未扣取任何资金。",
  fundsRefunded: (token: string) => `${token} 已退还到您的账户。`,
  fundsRefunding: (token: string) =>
    `${token} 退款正在进行；将重复发送直至完成。`,
  fundsRefundFailed: (token: string) =>
    `退款失败；${token} 在您的 DEX 余额中，可在那里提取。`,
  fundsInDeposit: (token: string) => `${token} 保留在您的存款账户中。`,
  fundsInDepositUntilRefund: (token: string) =>
    `${token} 保留在您的存款账户中，直到下一次自动处理将其退还到您的钱包。`,
  fundsWillRefund: (token: string) => `${token} 将退还到您的钱包。`,
  fundsBeingRefunded: (token: string) =>
    `${token} 正在退还到您的钱包，扣除账本手续费。`,
  fundsInDex: "代币在您的 DEX 余额中。",
  adviceRetry: "请重新铸造。",
  advicePool: "请选择另一个池并重新铸造。",
  adviceTolerance: "请选择更低的容差。",
  adviceMax: "请提高上限或重新铸造。",
  mintRefused: (id: string, cause: string, outcome: string) =>
    `铸造 #${id} 被拒绝：${cause}。未铸造任何代币。${outcome}`,

  depositRefunded: (cause: string, id: string) =>
    `向池存入失败：${cause}。款项已退还（扣除账本手续费）（铸造 #${id}）。`,
  depositRefunding: (cause: string, id: string) =>
    `向池存入失败：${cause}。款项正在退还，在此期间仍保留在您的钱包余额中（铸造 #${id}）。`,
  depositRefundFailed: (cause: string, id: string) =>
    `向池存入失败：${cause}。退款未完成（铸造 #${id}）。请保留此编号。`,
  unknownRefusal: (detail: string) => `铸造被拒绝：${detail}。`,
  errPoolUnavailable: (message: string) => `该池无法接受铸造：${message}。`,
  errFirstDepositBelowMinimum: (requested: string, minimum: string) =>
    `首次存入 ${requested} 低于最低值 ${minimum}。`,
  errReserveConversionFailed: (message: string) => `储备转换失败：${message}。`,
  errReserveConversionDeviation: (deviation: string, maximum: string) =>
    `储备转换偏离每小时平均值 ${deviation} %，超过上限 ${maximum} %。`,
  errNoReceivingWallet: (token: string) => `${token} 未配置接收钱包。`,

  causePoolRatio: "存入期间池的比例发生了变化",
  causeSlippage: (percent: string) =>
    `超出 ${percent} % 的滑点容差：池价格发生了变动`,
  causeSlippageSwap: "超出滑点容差：平衡兑换的返回量将低于最低值",
  causeInvalidSlippage: "滑点容差超过上限",
  causeCapReached: "已达到 1 TTTI-T 的上限",
  causeRateMissing: (token: string) =>
    `没有最新的 ${token}/USD 汇率：存储的汇率缺失或已过期`,
  causeRateMissingPool: "池中代币的某个 USD 汇率缺失或已过期",
  causeRateDisagree: (token: string) =>
    `${token}/USD 汇率未在限度内同时得到 Coinbase 和 CoinGecko 的确认`,
  causeDeadline: "铸造的 5 分钟期限已过",
  causeInsufficientBalance: (token: string) => `${token} 余额不足`,
  causeInsufficientInternal: "池中的内部余额不足",
  causeInsufficientAllowance: (token: string) => `${token} 授权额度过低`,
  causeUnknownPool: "所选的池不存在",
  causeOtherPair: "所选的池不是所付代币的 TTTI-T 池",
  causePoolRemoving: "该池的移除已公告或正在进行",
  causePoolRemoved: "该池已被移除",
  causeNoPool: (token: string) => `不存在 TTTI-T/${token} 池`,
  causePoolBusy: "该池上的另一项操作正在进行",
  causePoolFilling: "该池仍在注入中",
  causePoolShallow: "该池的流动性不足以进行平衡兑换",
  causeBelowThreshold: "池深度低于兑换门槛",
  causeTerms: "尚未接受钱包条件",
  causeInProgress: "此账户的另一笔购买或铸造正在进行",
  causeNoWallet: (token: string) => `${token} 未配置接收钱包`,
  causeAnonymous: "调用者未登录",
  causeSalesPaused: "铸造已暂停",
  causeDexPaused: "池已暂停",
  causeMintEnded: "铸造已结束",
  causeBelowMinimum: "金额低于最低铸造量",
  causeTooManyDecimals: (max: string) => `金额超过 ${max} 位小数`,
  causeInvalidAmount: "没有符合此付款的有效 TTTI-T 数量",
  causeMinimumsNotSet: "池的最低值尚未设定",
  causeMaxPay: "应付金额超过根据预览设定的上限",
  causeDirection: "池价格偏离或越过了 10,000 USD",
  causeBalanceSheet: "铸造的平衡核对失败",
  causeReserveDeviation: "储备转换偏离每小时平均值过多",
  causeReserveFailed: "储备转换失败",
  causeLedger: (token: string, message: string) =>
    `${token} 账本错误：${message}`,

  historyTitle: "被拒绝或已退款的铸造",
  historyMint: (id: string) => `铸造 #${id}`,
  historyStatusRefunded: "已退款",
  historyStatusRefunding: "退款进行中",
  historyStatusRefundFailed: "退款失败",
};

export default zhHans;
