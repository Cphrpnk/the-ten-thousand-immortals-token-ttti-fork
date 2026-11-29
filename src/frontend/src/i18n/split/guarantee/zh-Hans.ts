import type en from "./en";

const zhHans: typeof en = {
  title: "转让 TTTI-T 以换取担保",
  ruleSummary:
    "每转让 1 TTTI-T，最多可换取 10,000 USD 的担保。不收取协议费用；账本费用从支付金额中扣除。",
  rulePayout:
    "支付金额为以下两者中较小者：10,000 USD × x，以及储备除以合约之外流通的 TTTI-T 数量 × x，其中 x 为转让的 TTTI-T 数量。",
  rulePayment:
    "金额以 ICP、ckBTC、ckETH、ckUSDC 和 ckUSDT 支付，按储备的构成比例分配。单次转让不能超过合约之外流通的 TTTI-T 数量。",
  ruleAnyHolder:
    "担保储备由所有持有者共有。任何持有者都可以转让 TTTI-T 以换取担保，包括从未铸造过的持有者。",
  ruleMintLock:
    "铸造时，TTTI-T 的可变份额 m 会以铸造者的名义存入资金池并锁定。中继最迟在 3 个月后将其释放。",
  ruleMintChoice:
    "付款前，铸造者选择将其余部分 (1 − m) 存入资金池（选项 A）或保留在钱包中（选项 B）。",
  ruleMintReserve:
    "无论选择哪一项，担保储备每铸造 1 个 TTTI-T 都会收到 10,000 USD。该金额按美元计算，以所付代币（ICP、ckBTC、ckETH、ckUSDC 或 ckUSDT）原样保存，不作兑换。",
  redeemHeldNote:
    "任何持有的 TTTI-T 都可以转让，以从担保储备中换取担保，最高 10,000 USD，包括选项 B 下保留在钱包中的 TTTI-T。",
  signInPrompt: "请登录后转让 TTTI-T 以换取担保。",
  loadError: "无法加载你的转让记录。",
  retryButton: "重试",
  reserveTitle: "储备",
  reserveLoading: "正在加载储备…",
  reserveLoadError: "无法加载储备。",
  reserveTotalLabel: "储备 (USD)",
  reserveTokenLabel: (symbol: string) => `${symbol} 储备`,
  circulationLabel: "合约之外流通的 TTTI-T",
  reservePerTtiLabel: "每个 TTTI-T 的储备",
  reservePerTtttiNone: "没有流通的 TTTI-T",
  requiredLabel: "所需 (10,000 USD × 流通量)",
  invariantLabel: "不变条件",
  invariantHolds: "储备不低于所需金额",
  invariantBroken: "储备低于所需金额",
  shortfallLabel: "缺口",
  shortfallNone: "无",
  reserveRateMissing: (symbol: string) => `${symbol} 暂无汇率`,
  redeemTitle: "转让 TTTI-T 以换取担保",
  redeemIntro:
    "将 TTTI-T 退还给担保储备。预览会在签署任何内容之前显示确切的到账金额。",
  amountLabel: "转让的 TTTI-T",
  amountPlaceholder: "0.0",
  maxButton: "最大",
  amountInvalid: "请输入大于零的金额。",
  redeemButton: "转让 TTTI-T 以换取担保",
  redeemingButton: "正在转让…",
  previewTitle: "预览",
  previewLoading: "正在计算…",
  previewCap: "10,000 USD × x",
  previewReserveShare: "储备 ÷ 合约之外的流通量 × x",
  previewPaidIn: (symbol: string) => `以 ${symbol} 支付`,
  previewCirculation: "合约之外流通的 TTTI-T",
  previewNet: "你将收到（两者中较小者）",
  previewUsdNote: "USD 价值使用此预览的汇率。",
  previewLedgerFeeNote: "不收取协议费用；账本费用从支付金额中扣除。",
  returnedTttiNote:
    "退还的 TTTI-T 由合约持有，不再计入合约之外的流通量。不会销毁任何代币。",
  allowanceTitle: "TTTI-T 授权",
  allowanceExplain: (amount: string, fee: string, net: string) =>
    `退还 TTTI-T 只需要一份金额为退还数量的 ICRC-2 授权：${amount}。TTTI-T 账本费用（${fee}）从该数量中扣除；计入支付的数量为 ${net}。`,
  allowanceCurrent: (allowance: string) => `当前授权：${allowance}`,
  allowanceOk: "当前授权足以覆盖本次转让。",
  allowanceMissing: "当前授权不足。将在转让之前请求授权。",
  approvingButton: "正在授权…",
  allowanceExpiryNote: "授权始终有有效期。确认前请在钱包中核对金额和日期。",
  historyTitle: "我的转让",
  historyEmpty: "暂无转让记录。",
  statusCompleted: "已完成",
  statusInProgress: "进行中",
  statusNeedsReview: "待核查",
  statusFailed: "失败",
  historyReturned: "退还的 TTTI-T",
  historyNet: "已收到",
  historyPullBlock: "TTTI-T 区块",
  historyPayoutBlock: "支付区块",
  resultCompleted: (net: string) => `已完成。你收到了 ${net}。`,
  resultInProgress: "支付正在进行。完成后会显示在下方列表中。",
  resultNeedsReview: "支付需要核查。它会连同状态保留在下方列表中。",
  resultFailed: "支付未完成。",
  errAnonymous: "请登录后再转让 TTTI-T。",
  errSalesPaused: "转让已暂停。",
  errAmountTooSmall: "金额过小，无法支付。无法转让。",
  errAmountExceedsCirculation: (requested: string, circulation: string) =>
    `金额 ${requested} 超过合约之外流通的 TTTI-T：${circulation}。`,
  errReserveEmpty: "储备为空。无法转让。",
  errRateUnavailable: (symbol: string) =>
    `目前没有 ${symbol} 的汇率。请稍后再试。`,
  errRateNotFresh: (symbol: string, detail: string) =>
    `转让前未能读取 ${symbol} 的最新汇率。未扣除任何款项。请几秒后重试。详情：${detail}`,
  errPayoutBelowLedgerFees: (parts: string) =>
    `支付的每一部分都不超过其账本费用（${parts}）；将收不到任何款项。请输入更大的数量。`,
  leftAsideItem: (amount: string, fee: string) =>
    `${amount}（账本费用 ${fee}）`,
  previewTttiFee: "TTTI-T 账本费用，从数量中扣除",
  previewTttiNet: "计入支付的 TTTI-T",
  previewGross: "总额",
  previewFee: "账本费用",
  previewReceived: "净到账",
  previewNetTotal: "扣除账本费用后您收到",
  previewMinimum: "最低收到",
  previewMinimumTolerance: "（容差 0.5%）",
  previewLeftAside: (symbol: string) => `搁置的 ${symbol}`,
  leftAsideNote: "金额太小，不足以支付其账本费用；不予支付。",
  resultLeftAside: (parts: string) =>
    `未支付，金额太小，不足以支付账本费用：${parts}。`,
  errTttiBalance: (balance: string, required: string) =>
    `TTTI-T 余额为 ${balance}；需要 ${required}。`,
  errAllowance: (allowance: string, required: string) =>
    `TTTI-T 授权为 ${allowance}；需要 ${required}。`,
  errSlippage: (payout: string, expected: string) =>
    `到账金额将为 ${payout}，低于预览中显示的 ${expected}。请刷新预览后重试。`,
  errRedemptionInProgress: "已有一笔转让正在进行。",
  errNothingToConvert: "此操作没有需要转换的内容。",
  errConversionFailed: (detail: string) => `转换失败：${detail}`,
  errPullFailed: (detail: string) => `无法收取 TTTI-T：${detail}`,
  errCallFailed: (detail: string) => `请求失败：${detail}`,
  errReserveLiquidityLent: (liquid: string, payout: string) =>
    `储备的一部分目前已借出：其流动部分（${liquid}）不足以支付此次让与（${payout}）。未发生任何转账；请尝试较小的金额，或待借款归还后再试。`,
  errInvalidAmount: "请输入有效金额。",
  errAcknowledgementRequired:
    "转让前必须先接受钱包条款。请打开接受步骤，接受条款后再次转让。",
  acceptanceChecking: "正在检查钱包条款…",
  acceptanceMissing: "此账户尚未接受钱包条款。转让前必须先接受。",
  openAcceptanceButton: "查看并接受钱包条款",
  percentShare: "可转让数量的比例",
  percentComputedOn:
    "按可转让数量计算：持有的 TTTI-T 与合约之外流通的 TTTI-T 中较小者。",
  balanceNone: "此钱包没有可转让的 TTTI-T。",
  heldLabel: "持有的 TTTI-T",
  limitedByBalance: (held: string, max: string) =>
    `持有的 TTTI-T（${held}）将金额限制为 ${max}。`,
  limitedByCirculation: (circulation: string, max: string) =>
    `合约之外流通的 TTTI-T（${circulation}）将金额限制为 ${max}。`,
  confirmTitle: "确认转让",
  confirmIntro:
    "你为合约签署一份 TTTI-T 的 ICRC-2 授权。随后合约收取 TTTI-T，并以储备中的代币（ICP、ckBTC、ckETH、ckUSDC 和 ckUSDT）支付所示金额。",
  confirmExpiry: "授权在 15 分钟后过期。",
  closeButton: "关闭",
  cancelButton: "取消",
  resultTitle: "结果",
  coverageStatusTitle: "储备状态",
  coverageIndexLabel: "覆盖指数",
  coverageIndexNone: "合约之外没有流通的 TTTI-T",
  bookValueLabel: "按入账汇率计算的账面价值",
  marketValueLabel: "当前市场价值",
  redemptionValueLabel: "每个 TTTI-T 的赎回价值",
  redemptionValueNone: "合约之外没有流通的 TTTI-T",
  coverageExplain:
    "覆盖指数是储备中各代币按其进入储备时的平均汇率计算的价值，除以 10,000 USD × 合约之外流通的 TTTI-T。当前市场价值使用本小时的汇率。",
  coverageExplainEntryRate:
    "每种代币的平均入账汇率在每次进入储备时更新（铸造、拍卖结算、补充）。它从不用于支付或评估一次转让。",
  coverageExplainRedemption:
    "每个 TTTI-T 的赎回价值为 10,000 USD 与储备当前市场价值除以合约之外流通的 TTTI-T 两者中的较低者。",
  gapNoticeValue: (value: string, gap: string) =>
    `每个 TTTI-T 的赎回价值：${value}，比 10,000 USD 低 ${gap}。`,
  gapNoticeTokens: "储备代币自进入储备以来的跌幅（平均进入汇率 → 当前汇率）：",
  gapNoticeToken: (symbol: string, entry: string, now: string, drop: string) =>
    `${symbol}：${entry} → ${now}，−${drop}`,
  gapNoticeCause:
    "差额来自储备代币（BTC、ICP……）的下跌。要按每个 TTTI-T 10,000 USD 的全额赎回，必须先等这些代币的价值回升。",
};

export default zhHans;
