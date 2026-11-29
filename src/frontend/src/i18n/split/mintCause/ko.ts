import type en from "./en";

const ko: typeof en = {
  notRecorded: "원인이 기록되지 않음",
  withOutcome: (cause: string, outcome: string) => `${cause}. ${outcome}`,
  sentence: (cause: string) => `${cause}.`,
  causeLine: (cause: string) => `원인: ${cause}`,

  fundsNothingTaken: "아무것도 인출되지 않았습니다.",
  fundsRefunded: (token: string) => `${token}이(가) 계정으로 환불되었습니다.`,
  fundsRefunding: (token: string) =>
    `${token} 환불이 진행 중이며, 완료될 때까지 다시 전송됩니다.`,
  fundsRefundFailed: (token: string) =>
    `환불에 실패했습니다. ${token}은(는) DEX 잔액에 있으며 그곳에서 출금할 수 있습니다.`,
  fundsInDeposit: (token: string) =>
    `${token}은(는) 입금 계정에 남아 있습니다.`,
  fundsInDepositUntilRefund: (token: string) =>
    `${token}은(는) 다음 자동 처리에서 지갑으로 환불될 때까지 입금 계정에 남아 있습니다.`,
  fundsWillRefund: (token: string) => `${token}이(가) 지갑으로 환불됩니다.`,
  fundsBeingRefunded: (token: string) =>
    `${token}이(가) 원장 수수료를 제외하고 지갑으로 환불되는 중입니다.`,
  fundsInDex: "토큰은 DEX 잔액에 있습니다.",
  adviceRetry: "다시 발행하세요.",
  advicePool: "다른 풀을 선택하고 다시 발행하세요.",
  adviceTolerance: "더 낮은 허용치를 선택하세요.",
  adviceMax: "최대값을 높이거나 다시 발행하세요.",
  mintRefused: (id: string, cause: string, outcome: string) =>
    `발행 #${id}이(가) 거부되었습니다: ${cause}. 아무것도 발행되지 않았습니다. ${outcome}`,

  depositRefunded: (cause: string, id: string) =>
    `풀 예치에 실패했습니다: ${cause}. 결제금이 원장 수수료를 제외하고 환불되었습니다(발행 #${id}).`,
  depositRefunding: (cause: string, id: string) =>
    `풀 예치에 실패했습니다: ${cause}. 결제금이 반환되는 중이며, 그동안 지갑 잔액에 남아 있습니다(발행 #${id}).`,
  depositRefundFailed: (cause: string, id: string) =>
    `풀 예치에 실패했습니다: ${cause}. 환불이 완료되지 않았습니다(발행 #${id}). 이 번호를 보관하세요.`,
  unknownRefusal: (detail: string) => `발행이 거부되었습니다: ${detail}.`,
  errPoolUnavailable: (message: string) =>
    `풀이 발행을 받을 수 없습니다: ${message}.`,
  errFirstDepositBelowMinimum: (requested: string, minimum: string) =>
    `첫 예치 ${requested}은(는) 최소값 ${minimum}보다 적습니다.`,
  errReserveConversionFailed: (message: string) =>
    `준비금 전환에 실패했습니다: ${message}.`,
  errReserveConversionDeviation: (deviation: string, maximum: string) =>
    `준비금 전환이 시간 평균에서 ${deviation} % 벗어나 최대 ${maximum} %를 초과합니다.`,
  errNoReceivingWallet: (token: string) =>
    `${token}에 대해 설정된 수령 지갑이 없습니다.`,

  causePoolRatio: "예치 중에 풀 비율이 바뀌었습니다",
  causeSlippage: (percent: string) =>
    `${percent} % 슬리피지 허용치를 초과했습니다: 풀 가격이 움직였습니다`,
  causeSlippageSwap:
    "슬리피지 허용치를 초과했습니다: 균형 스왑이 최소값보다 적게 돌려줍니다",
  causeInvalidSlippage: "슬리피지 허용치가 최대값을 넘습니다",
  causeCapReached: "1 TTTI-T 상한에 도달했습니다",
  causeRateMissing: (token: string) =>
    `최신 ${token}/USD 환율이 없습니다: 저장된 환율이 없거나 만료되었습니다`,
  causeRateMissingPool: "풀 토큰의 USD 환율이 없거나 만료되었습니다",
  causeRateDisagree: (token: string) =>
    `${token}/USD 환율이 한도 내에서 Coinbase와 CoinGecko 모두에 의해 확인되지 않았습니다`,
  causeDeadline: "발행의 5분 기한이 지났습니다",
  causeInsufficientBalance: (token: string) => `${token} 잔액이 부족합니다`,
  causeInsufficientInternal: "풀의 내부 잔액이 부족합니다",
  causeInsufficientAllowance: (token: string) =>
    `${token} 승인 금액이 너무 적습니다`,
  causeUnknownPool: "선택한 풀이 존재하지 않습니다",
  causeOtherPair: "선택한 풀은 결제 토큰의 TTTI-T 풀이 아닙니다",
  causePoolRemoving: "풀 제거가 공지되었거나 진행 중입니다",
  causePoolRemoved: "풀이 제거되었습니다",
  causeNoPool: (token: string) => `TTTI-T/${token} 풀이 없습니다`,
  causePoolBusy: "이 풀에서 다른 작업이 진행 중입니다",
  causePoolFilling: "풀이 아직 채워지는 중입니다",
  causePoolShallow: "풀에 균형 스왑을 위한 유동성이 부족합니다",
  causeBelowThreshold: "풀 깊이가 스왑 기준치보다 낮습니다",
  causeTerms: "지갑 조건이 수락되지 않았습니다",
  causeInProgress: "이 계정의 다른 구매 또는 발행이 진행 중입니다",
  causeNoWallet: (token: string) =>
    `${token}에 대해 설정된 수령 지갑이 없습니다`,
  causeAnonymous: "호출자가 로그인하지 않았습니다",
  causeSalesPaused: "발행이 일시 중지되었습니다",
  causeDexPaused: "풀이 일시 중지되었습니다",
  causeMintEnded: "발행이 종료되었습니다",
  causeBelowMinimum: "금액이 최소 발행량보다 적습니다",
  causeTooManyDecimals: (max: string) =>
    `금액의 소수 자릿수가 ${max}자리를 넘습니다`,
  causeInvalidAmount: "이 결제에 맞는 유효한 TTTI-T 수량이 없습니다",
  causeMinimumsNotSet: "풀 최소값이 설정되지 않았습니다",
  causeMaxPay: "결제 금액이 미리보기에서 정한 최대값을 넘습니다",
  causeDirection: "풀 가격이 10,000 USD에서 멀어졌거나 이를 넘었습니다",
  causeBalanceSheet: "발행의 잔액 검증에 실패했습니다",
  causeReserveDeviation: "준비금 전환이 시간 평균에서 너무 많이 벗어납니다",
  causeReserveFailed: "준비금 전환에 실패했습니다",
  causeLedger: (token: string, message: string) =>
    `${token} 원장 오류: ${message}`,

  historyTitle: "거부되었거나 환불된 발행",
  historyMint: (id: string) => `발행 #${id}`,
  historyStatusRefunded: "환불됨",
  historyStatusRefunding: "환불 진행 중",
  historyStatusRefundFailed: "환불 실패",
};

export default ko;
