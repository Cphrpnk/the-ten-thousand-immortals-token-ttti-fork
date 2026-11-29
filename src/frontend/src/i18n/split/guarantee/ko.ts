import type en from "./en";

const ko: typeof en = {
  title: "준비금 대가로 TTTI-T 양도",
  ruleSummary:
    "1 TTTI-T를 양도하면 최대 10,000 USD를 받습니다. 프로토콜 수수료는 없으며, 원장 수수료는 지급액에서 차감됩니다.",
  rulePayout:
    "지급액은 다음 둘 중 더 작은 값입니다: 10,000 USD × x, 그리고 준비금 ÷ 컨트랙트 밖에서 유통되는 TTTI-T × x. 여기서 x는 양도하는 TTTI-T입니다.",
  rulePayment:
    "금액은 준비금의 구성 비율에 따라 ICP, ckBTC, ckETH, ckUSDC, ckUSDT로 지급됩니다. 양도는 컨트랙트 밖에서 유통되는 TTTI-T를 초과할 수 없습니다.",
  ruleAnyHolder:
    "보증 준비금은 모든 보유자가 공동으로 사용합니다. 민트한 적이 없는 보유자를 포함해 모든 보유자가 양도할 수 있습니다.",
  ruleMintLock:
    "민트 시 TTTI-T의 가변 비율 m은 풀에 넣어지고 민트한 사람의 이름으로 잠깁니다. 릴레이가 늦어도 3개월 후에 이를 해제합니다.",
  ruleMintChoice:
    "결제 전에 민트하는 사람은 나머지 (1 − m)를 풀에 넣을지(선택 A) 지갑에 보관할지(선택 B) 선택합니다.",
  ruleMintReserve:
    "선택과 관계없이 보증 준비금은 민트된 TTTI-T당 10,000 USD를 받습니다. 이 금액은 USD로 산정되며 지불한 토큰(ICP, ckBTC, ckETH, ckUSDC 또는 ckUSDT) 그대로 환전 없이 보관됩니다.",
  redeemHeldNote:
    "보유한 모든 TTTI-T는 보증 준비금을 대가로 최대 10,000 USD에 양도할 수 있으며, 선택 B에 따라 지갑에 보관한 TTTI-T도 포함됩니다.",
  signInPrompt: "TTTI-T를 양도하려면 로그인하세요.",
  loadError: "양도 내역을 불러오지 못했습니다.",
  retryButton: "다시 시도",
  reserveTitle: "준비금",
  reserveLoading: "준비금을 불러오는 중…",
  reserveLoadError: "준비금을 불러오지 못했습니다.",
  reserveTotalLabel: "준비금 (USD)",
  reserveTokenLabel: (symbol: string) => `${symbol} 준비금`,
  circulationLabel: "컨트랙트 밖에서 유통되는 TTTI-T",
  reservePerTtiLabel: "TTTI-T당 준비금",
  reservePerTtttiNone: "유통 중인 TTTI-T 없음",
  requiredLabel: "필요 금액 (10,000 USD × 유통량)",
  invariantLabel: "불변 조건",
  invariantHolds: "준비금이 필요 금액 이상입니다",
  invariantBroken: "준비금이 필요 금액보다 적습니다",
  shortfallLabel: "부족분",
  shortfallNone: "없음",
  reserveRateMissing: (symbol: string) => `${symbol} 환율 없음`,
  redeemTitle: "준비금 대가로 TTTI-T 양도",
  redeemIntro:
    "보증 준비금을 대가로 TTTI-T를 양도합니다. 서명하기 전에 미리보기에서 정확한 수령 금액을 확인할 수 있습니다.",
  amountLabel: "양도할 TTTI-T",
  amountPlaceholder: "0.0",
  maxButton: "최대",
  amountInvalid: "0보다 큰 금액을 입력하세요.",
  redeemButton: "준비금 대가로 TTTI-T 양도",
  redeemingButton: "양도 중…",
  previewTitle: "미리보기",
  previewLoading: "계산 중…",
  previewCap: "10,000 USD × x",
  previewReserveShare: "준비금 ÷ 컨트랙트 밖의 유통량 × x",
  previewPaidIn: (symbol: string) => `${symbol}(으)로 지급`,
  previewCirculation: "컨트랙트 밖에서 유통되는 TTTI-T",
  previewNet: "수령액 (둘 중 더 작은 값)",
  previewUsdNote: "USD 값은 이 미리보기의 환율을 사용합니다.",
  previewLedgerFeeNote:
    "프로토콜 수수료는 없으며, 원장 수수료는 지급액에서 차감됩니다.",
  returnedTttiNote:
    "양도된 TTTI-T는 컨트랙트가 보관하며 컨트랙트 밖의 유통량에서 제외됩니다. 소각되지 않습니다.",
  allowanceTitle: "TTTI-T 승인",
  allowanceExplain: (amount: string, fee: string, net: string) =>
    `TTTI-T를 양도하려면 양도 수량만큼의 ICRC-2 승인만 필요합니다: ${amount}. TTTI-T 원장 수수료(${fee})는 이 수량에서 차감되며, 지급에는 ${net}이(가) 반영됩니다.`,
  allowanceCurrent: (allowance: string) => `현재 승인: ${allowance}`,
  allowanceOk: "현재 승인으로 이 양도를 처리할 수 있습니다.",
  allowanceMissing: "현재 승인이 부족합니다. 양도 전에 승인이 요청됩니다.",
  approvingButton: "승인 중…",
  allowanceExpiryNote:
    "승인에는 항상 만료 시점이 있습니다. 확인하기 전에 지갑에서 금액과 날짜를 확인하세요.",
  historyTitle: "내 양도 내역",
  historyEmpty: "아직 양도 내역이 없습니다.",
  statusCompleted: "완료",
  statusInProgress: "진행 중",
  statusNeedsReview: "확인 필요",
  statusFailed: "실패",
  historyReturned: "양도한 TTTI-T",
  historyNet: "수령액",
  historyPullBlock: "TTTI-T 블록",
  historyPayoutBlock: "지급 블록",
  resultCompleted: (net: string) => `완료되었습니다. ${net}을(를) 받았습니다.`,
  resultInProgress: "지급이 진행 중입니다. 완료되면 아래 목록에 표시됩니다.",
  resultNeedsReview:
    "지급 확인이 필요합니다. 상태와 함께 아래 목록에 남아 있습니다.",
  resultFailed: "지급이 완료되지 않았습니다.",
  errAnonymous: "TTTI-T를 양도하려면 로그인하세요.",
  errSalesPaused: "양도가 일시 중지되었습니다.",
  errAmountTooSmall: "금액이 너무 작아 지급할 수 없습니다. 양도할 수 없습니다.",
  errAmountExceedsCirculation: (requested: string, circulation: string) =>
    `금액 ${requested}이(가) 컨트랙트 밖에서 유통되는 TTTI-T ${circulation}을(를) 초과합니다.`,
  errReserveEmpty: "준비금이 비어 있습니다. 양도할 수 없습니다.",
  errRateUnavailable: (symbol: string) =>
    `현재 ${symbol}의 환율을 사용할 수 없습니다. 나중에 다시 시도하세요.`,
  errRateNotFresh: (symbol: string, detail: string) =>
    `양도 직전에 ${symbol}의 최신 환율을 읽을 수 없었습니다. 아무것도 차감되지 않았습니다. 몇 초 후 다시 시도하세요. 세부 정보: ${detail}`,
  errPayoutBelowLedgerFees: (parts: string) =>
    `지급의 모든 부분이 해당 원장 수수료 이하입니다(${parts}). 받을 금액이 없습니다. 더 큰 수량을 입력하세요.`,
  leftAsideItem: (amount: string, fee: string) =>
    `${amount} (원장 수수료 ${fee})`,
  previewTttiFee: "TTTI-T 원장 수수료, 수량에서 차감",
  previewTttiNet: "지급에 반영되는 TTTI-T",
  previewGross: "총액",
  previewFee: "원장 수수료",
  previewReceived: "실수령액",
  previewNetTotal: "원장 수수료 차감 후 수령액",
  previewMinimum: "최소 수령액",
  previewMinimumTolerance: "(허용 오차 0.5%)",
  previewLeftAside: (symbol: string) => `보류된 ${symbol}`,
  leftAsideNote: "원장 수수료를 충당하기에 너무 작아 지급되지 않습니다.",
  resultLeftAside: (parts: string) =>
    `원장 수수료를 충당하기에 너무 작아 지급되지 않음: ${parts}.`,
  errTttiBalance: (balance: string, required: string) =>
    `TTTI-T 잔액은 ${balance}이며 ${required}이(가) 필요합니다.`,
  errAllowance: (allowance: string, required: string) =>
    `TTTI-T 승인은 ${allowance}이며 ${required}이(가) 필요합니다.`,
  errSlippage: (payout: string, expected: string) =>
    `수령액이 ${payout}(으)로, 미리보기의 ${expected}보다 낮아집니다. 미리보기를 새로 고친 후 다시 시도하세요.`,
  errRedemptionInProgress: "이미 진행 중인 양도가 있습니다.",
  errNothingToConvert: "이 작업에는 전환할 항목이 없습니다.",
  errConversionFailed: (detail: string) => `전환에 실패했습니다: ${detail}`,
  errPullFailed: (detail: string) => `TTTI-T를 수령하지 못했습니다: ${detail}`,
  errCallFailed: (detail: string) => `요청에 실패했습니다: ${detail}`,
  errReserveLiquidityLent: (liquid: string, payout: string) =>
    `현재 준비금의 일부가 대출되어 있습니다. 유동 부분(${liquid})이 이번 양도(${payout})를 충당하지 못합니다. 아무것도 이동하지 않았습니다. 더 적은 금액으로, 또는 대출이 상환된 뒤에 다시 시도하세요.`,
  errInvalidAmount: "올바른 금액을 입력하세요.",
  errAcknowledgementRequired:
    "양도하기 전에 지갑 약관에 동의해야 합니다. 동의 단계를 열어 약관에 동의한 뒤 다시 양도하세요.",
  acceptanceChecking: "지갑 약관을 확인하는 중…",
  acceptanceMissing:
    "이 계정은 지갑 약관에 동의하지 않았습니다. 양도하기 전에 동의해야 합니다.",
  openAcceptanceButton: "지갑 약관 확인 및 동의",
  percentShare: "양도 가능 금액의 비율",
  percentComputedOn:
    "양도 가능 금액 기준: 보유한 TTTI-T와 컨트랙트 밖에서 유통되는 TTTI-T 중 더 작은 값.",
  balanceNone: "이 지갑에는 양도할 수 있는 TTTI-T가 없습니다.",
  heldLabel: "보유한 TTTI-T",
  limitedByBalance: (held: string, max: string) =>
    `보유한 TTTI-T(${held})로 인해 금액이 ${max}(으)로 제한됩니다.`,
  limitedByCirculation: (circulation: string, max: string) =>
    `컨트랙트 밖에서 유통되는 TTTI-T(${circulation})로 인해 금액이 ${max}(으)로 제한됩니다.`,
  confirmTitle: "양도 확인",
  confirmIntro:
    "컨트랙트에 대한 TTTI-T ICRC-2 승인에 서명하면, 컨트랙트가 TTTI-T를 가져가고 표시된 금액을 준비금의 토큰(ICP, ckBTC, ckETH, ckUSDC, ckUSDT)으로 지급합니다.",
  confirmExpiry: "승인은 15분 후에 만료됩니다.",
  closeButton: "닫기",
  cancelButton: "취소",
  resultTitle: "결과",
  coverageStatusTitle: "준비금 상태",
  coverageIndexLabel: "커버리지 지수",
  coverageIndexNone: "컨트랙트 밖에서 유통되는 TTTI-T 없음",
  bookValueLabel: "진입 환율 기준 장부가치",
  marketValueLabel: "현재 시장가치",
  redemptionValueLabel: "TTTI-T당 상환 가치",
  redemptionValueNone: "컨트랙트 밖에서 유통되는 TTTI-T 없음",
  coverageExplain:
    "커버리지 지수는 준비금 토큰을 준비금에 들어온 평균 환율로 평가한 가치를 10,000 USD × 컨트랙트 밖에서 유통되는 TTTI-T로 나눈 값입니다. 현재 시장가치는 해당 시간의 환율을 사용합니다.",
  coverageExplainEntryRate:
    "각 토큰의 평균 진입 환율은 준비금에 들어올 때마다(민트, 경매 정산, 충전) 갱신됩니다. 이 환율은 양도의 지급이나 평가에 절대 사용되지 않습니다.",
  coverageExplainRedemption:
    "TTTI-T당 상환 가치는 10,000 USD와, 준비금의 현재 시장가치를 컨트랙트 밖에서 유통되는 TTTI-T로 나눈 값 중 더 낮은 값입니다.",
  gapNoticeValue: (value: string, gap: string) =>
    `TTTI-T당 상환 가치: ${value}, 10,000 USD보다 ${gap} 낮습니다.`,
  gapNoticeTokens:
    "준비금에 들어온 이후 준비금 토큰의 하락 (평균 진입 환율 → 현재 환율):",
  gapNoticeToken: (symbol: string, entry: string, now: string, drop: string) =>
    `${symbol}: ${entry} → ${now}, −${drop}`,
  gapNoticeCause:
    "차이는 준비금 토큰(BTC, ICP…)의 하락에서 비롯됩니다. TTTI-T당 10,000 USD 전액으로 상환하려면 먼저 이들 토큰의 가치가 회복되어야 합니다.",
};

export default ko;
