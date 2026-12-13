import type en from "./en";

const ko: typeof en = {
  // Page
  title: "지갑",
  intro: "지갑을 연결하고 잔액을 확인하며 토큰을 보내거나 받으세요.",
  activeIdentity: "활성 ID",
  connectedWith: (source: string) => `${source}(으)로 연결됨`,
  noWalletYet: "아직 연결된 지갑이 없습니다",
  account: "계정",
  notConnected: "연결되지 않음",
  copy: "복사",
  signOutIi: "II에서 로그아웃",
  connectIi: "Internet Identity 연결",
  disconnectPlug: "Plug 연결 해제",
  connectPlug: "Plug 연결",
  plugNotDetected:
    "Plug 확장 프로그램이 감지되지 않았습니다. 브라우저 지갑을 연결하려면 Plug를 설치하세요.",
  balances: "잔액",
  tokensUnavailable:
    "토큰 목록을 사용할 수 없습니다. ledger가 응답하지 않았습니다.",
  retry: "다시 시도",
  noTokens: "이 지갑에서 아직 사용할 수 있는 토큰이 없습니다.",
  toastAccountCopiedClipboard: "계정이 클립보드에 복사되었습니다",
  toastCopyFailed: "계정을 복사할 수 없습니다",
  toastPlugConnected: "Plug 지갑이 연결되었습니다",
  toastPlugConnectFailed: "Plug를 연결할 수 없습니다",
  toastPlugDisconnected: "Plug 지갑 연결이 해제되었습니다",
  disconnectWallet: (name: string) => `${name} 연결 해제`,
  toastWalletDisconnected: (name: string) => `${name} 연결이 해제되었습니다`,
  toastIiSignedOut: "Internet Identity에서 로그아웃되었습니다",
  // Token balance card
  refreshBalance: (symbol: string) => `${symbol} 잔액 새로고침`,
  connectToViewBalance: "이 잔액을 보려면 지갑을 연결하세요.",
  balanceUnavailable:
    "잔액을 사용할 수 없습니다. ledger가 응답하지 않았습니다.",
  // Send panel
  send: "보내기",
  sending: "보내는 중…",
  sendDescription: "연결된 지갑에서 토큰을 보냅니다.",
  token: "토큰",
  selectToken: "토큰 선택",
  recipientPrincipal: "수신자 (principal 또는 ICRC-1 계정)",
  amount: "수량",
  fee: "수수료:",
  balanceSuffix: (amount: string, symbol: string) =>
    ` · 잔액: ${amount} ${symbol}`,
  sendConnectHint:
    "토큰을 보내려면 Internet Identity로 로그인하거나 OISY, NFID Wallet 또는 Plug를 연결하세요.",
  errConnectWallet: "보내기 전에 지갑을 연결하세요.",
  errSelectToken: "보낼 토큰을 선택하세요.",
  errRecipient:
    "유효한 principal 또는 ICRC-1 계정(principal-checksum.하위계정)을 입력하세요.",
  errAmount: (symbol: string) => `유효한 ${symbol} 수량을 입력하세요.`,
  errInsufficient: (symbol: string, have: string, need: string) =>
    `${symbol} 잔액이 부족합니다. 보유: ${have} ${symbol}, 필요(수수료 포함): ${need} ${symbol}.`,
  errTransferFailed: "전송을 완료할 수 없습니다.",
  errBadFee: "ledger가 수수료를 거부했습니다. 새로고침 후 다시 시도하세요.",
  errInsufficientFunds: "이 전송에 필요한 잔액이 부족합니다.",
  errTooOld: "전송이 만료되었습니다. 다시 시도하세요.",
  errCreatedInFuture: "전송 타임스탬프가 유효하지 않습니다. 다시 시도하세요.",
  errDuplicate: "이 전송은 이미 제출되었습니다.",
  errTemporarilyUnavailable:
    "ledger를 일시적으로 사용할 수 없습니다. 잠시 후 다시 시도하세요.",
  errGeneric: "ledger가 전송을 거부했습니다.",
  sentSuccess: (amount: string, symbol: string, to: string) =>
    `${to}(으)로 ${amount} ${symbol}을(를) 보냈습니다.`,
  toastSent: (symbol: string) => `${symbol} 전송 완료`,
  // Receive panel
  receive: "받기",
  receiveDescription: "토큰을 받으려면 계정을 공유하세요.",
  receiveConnectHint: "계정을 보려면 지갑을 연결하세요.",
  copied: "복사됨",
  copyAccount: "계정 복사",
  receivingTo: (symbol: string) => `이 계정으로 ${symbol}을(를) 받습니다.`,
  toastAccountCopied: "계정이 복사되었습니다",
  // BTC → ckBTC panel
  btcFact: (minDeposit: string, confirmations: string) =>
    `최소 입금 ${minDeposit} · Bitcoin 확인 ${confirmations}회 · ckBTC가 지갑에 입금되며, 앱 수수료 없음, TTI 생성 없음.`,
  btcCreditedTo: (wallet: string) =>
    `이 주소의 ckBTC는 ${wallet}에 입금됩니다.`,
  btcWalletBalance: (wallet: string) => `${wallet} ckBTC 잔액`,
  btcSignatureEachCheck: (wallet: string) =>
    `${wallet}은(는) 확인할 때마다 서명을 요청합니다.`,
  btcBalanceUnavailable: "사용할 수 없음",
  btcAddressLabel: "내 Bitcoin 주소",
  btcGetAddress: "내 Bitcoin 주소 받기",
  // Delivery address reminder
  deliveryTitle: "저장된 수령 주소가 없습니다",
  deliveryBody: (symbol: string) =>
    `나중에 ${symbol} 토큰을 받을 Principal ID를 선택적으로 추가할 수 있습니다. 언제든지 변경할 수 있습니다.`,
  deliveryAdd: "수령 주소 추가",
  // Purchase history
  historyTitle: "구매 내역",
  historyDate: "날짜",
  historyStatus: "상태",
  historyPaidToken: "결제 토큰",
  historyPaid: "결제 수량(수수료 포함)",
  historyFee: "수수료",
  historyNet: "순 교환 수량(수수료 제외)",
  historyReceived: "받은 TTI",
  historyRatioTttiPerPaid: "결제 토큰 1개당 TTI",
  historyRatioPaidPerTtti: "TTI 1개당 결제 토큰",
  historyStatusCompleted: "완료",
  historyStatusFailed: "실패",
  historyStatusRefunded: "환불됨",
  historyStatusRefundFailed: "환불 실패",
  historyStatusRefundReview: "환불 검토 중",
  historyShowDetails: "세부 정보 보기",
  historyHideDetails: "세부 정보 숨기기",
  historyRecipient: "수신자 주소",
  historyPaymentBlock: "결제 블록",
  historyMintBlock: "발행 블록",
  historyUnavailable: "사용할 수 없음",
  historyEmpty: "아직 구매 내역이 없습니다.",
  historyLoading: "구매 내역을 불러오는 중…",
  historyError:
    "구매 내역을 사용할 수 없습니다. canister가 응답하지 않았습니다.",
  // Summary, token list and history (OISY-like layout)
  totalValue: "총 가치",
  swap: "스왑",
  tokens: "토큰",
  priceHourlyAverage: "통합 가격",
  isMarketPrice: "시장",
  isReservePrice: "준비금",
  isPriceNote:
    "시장 가치는 DEX LP 가치입니다. 준비금 가치는 프로토콜의 보수적 가치입니다.",
  refreshPrice: "TTI 통합 가격 새로고침",
  totalNote:
    "TTI는 통합 가격(1시간 평균)으로 평가되며, 이 가격은 새로고침할 때 다시 읽습니다. USD 시세가 없는 토큰은 합산되지 않습니다.",
  reserveLink: "준비금 대가로 TTI 양도",
  tttiUnvalued: "통합 가격을 사용할 수 없어 TTI는 평가되지 않습니다.",
  historyButton: "내역",
  buy: "구매",
  advancedTransfer: "고급 전송",
  toastBuyCopied: "주소가 복사되었습니다 — Onramper에 붙여넣으세요",
  tokenActions: (symbol: string) => `${symbol} 작업`,
  tokenHistoryTitle: (symbol: string) => `${symbol} 내역`,
  walletHistoryTitle: "내역",
  movementsTitle: "TTI 이동 내역",
  movementSent: "보냄",
  movementReceived: "받음",
  movementMinted: "발행됨",
  movementApproval: "승인",
  movementFrom: "보낸 계정",
  movementTo: "받는 계정",
  movementsEmpty: "아직 TTI 이동 내역이 없습니다.",
  movementsLoading: "TTI 이동 내역을 불러오는 중…",
  movementsError:
    "TTI 이동 내역을 사용할 수 없습니다. ledger가 응답하지 않았습니다.",
  movementsConnect: "TTI 이동 내역을 보려면 지갑을 연결하세요.",
  pagePrevious: "이전",
  pageNext: "다음",
  pageNumber: (page: string) => `${page}페이지`,
  purchasesNeedIi: "구매 내역은 Internet Identity로 확인할 수 있습니다.",
  purchasesPaidWith: (symbol: string) => `${symbol}(으)로 결제한 구매`,
  accountOnDashboard: (symbol: string) => `ICP Dashboard의 내 ${symbol} 계정`,
  // ICRC-1 recipient account (Send panel)
  errRecipientPrincipal: "주소의 principal이 유효하지 않습니다.",
  errRecipientChecksumFormat:
    "체크섬은 principal과 점 사이의 base32 문자 7개여야 합니다.",
  errRecipientChecksum:
    "주소 체크섬이 일치하지 않습니다. 주소를 확인하세요. 아무것도 전송되지 않았습니다.",
  errRecipientHex:
    "점 뒤의 하위 계정에는 16진수 문자(0-9, a-f)만 사용할 수 있습니다.",
  errRecipientHexCase: "점 뒤의 하위 계정은 소문자 16진수로 쓰세요.",
  errRecipientHexLength: "하위 계정이 32바이트(16진수 64자)를 넘습니다.",
  errRecipientLeadingZeros:
    "정규 형식이 아닌 주소: 점 뒤의 하위 계정이 0으로 시작합니다. 앞의 0을 지우세요.",
  errRecipientZeroSub:
    "정규 형식이 아닌 주소: 모두 0인 하위 계정은 principal만으로 씁니다.",
  errSubaccountField:
    "하위 계정 필드에는 16진수 문자(0-9, a-f)를 최대 64자까지 입력할 수 있습니다.",
  errSubaccountConflict:
    "주소와 하위 계정 필드의 하위 계정이 서로 다릅니다. 둘 중 하나를 비우세요.",
  subaccountLabel: "하위 계정 (hex)",
  subaccountOptional: "(선택)",
  subaccountHint:
    "최대 32바이트(16진수 64자)이며 왼쪽을 0으로 채웁니다. 수신자가 principal만일 때 사용됩니다.",
  recipientPreviewTitle: "전송 대상",
  recipientOwner: "소유자",
  recipientSubaccount: "하위 계정",
  recipientDefaultSub: "기본",
  appAccountCustody: (symbol: string) => `DEX 보관 · ${symbol}`,
  appAccountPool: (id: string) => `DEX 풀 #${id}`,
  appAccountUserDeposit: (user: string) => `${user}의 DEX 입금 계정`,
  appAccountRequest: "DEX 페어 요청 보증금",
  appAccountProtocolFees: "DEX 프로토콜 수수료",
  appAccountInjection: "영구 유동성 투입",
  appAccountMintFee: "민트 수수료 계정",
  appAccountCyclesReserve: "사이클 준비금",
  appAccountFeeCollector: "TTI 전송 수수료 수취 계정",
  appAccountContract: "TTI 컨트랙트 (민트 주소)",
  appAccountOther: "TTI 컨트랙트 계정",
  feeModeLabel: "전송 수수료",
  feeIncluded: "수수료 포함",
  feeOnTop: "수수료 별도",
  feeIncludedHint:
    "수수료는 입력한 금액에서 차감됩니다. 수취인은 금액에서 수수료를 뺀 만큼 받습니다.",
  feeOnTopHint:
    "수수료는 입력한 금액에 더해집니다. 수취인은 입력한 금액을 받습니다.",
  summaryTyped: "입력한 금액",
  summaryFee: "원장 수수료",
  summaryReceived: "수취인 수령액",
  summaryTotal: "총 차감액",
  errAmountBelowFee: (fee: string, symbol: string) =>
    `수수료 포함을 선택하면 금액이 원장 수수료(${fee} ${symbol})보다 커야 합니다.`,
};

export default ko;
