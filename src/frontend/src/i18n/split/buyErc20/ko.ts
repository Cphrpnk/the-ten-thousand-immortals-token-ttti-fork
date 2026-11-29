import type en from "./en";

const ko: typeof en = {
  optionSymbol: "USDT/USDC/ETH",
  optionHint: "이더리움 경유",
  pathTitle: "이더리움에서 USDT, USDC 또는 ETH 입금",
  introPurchase: (ttti) =>
    `개인 입금 서브계정을 사용해 이더리움에서 도우미 컨트랙트로 USDT, USDC 또는 ETH를 보내세요. 입금은 ICP에서 ckUSDT, ckUSDC 또는 ckETH가 되며, 이후 Mint 버튼으로 ${ttti}를 발행합니다.`,
  introWallet:
    "개인 지갑 서브계정을 사용해 이더리움에서 도우미 컨트랙트로 USDT, USDC 또는 ETH를 보내세요. 입금은 ckUSDT, ckUSDC 또는 ckETH가 되어 지갑에 입금됩니다.",
  pickToken: "입금할 토큰",
  instructionsTitle: "입금 안내",
  helperContract: "도우미 컨트랙트 주소(이더리움)",
  destinationPrincipal: "대상 principal(ICP)",
  principalBytes32: "대상 principal, 32바이트 형식",
  subaccountHex: "입금 서브계정(16진수)",
  subaccountBytes32: "입금 서브계정, 32바이트 형식",
  tokenContract: (symbol) => `${symbol} 토큰 컨트랙트(이더리움)`,
  copyAria: (label, value) => `${label} 복사: ${value}`,
  copied: "복사됨",
  clickToCopy: "값을 클릭하면 복사됩니다.",
  copiedToast: (label) => `${label} 복사됨`,
  copyFailedToast: "복사할 수 없습니다. 값을 선택해 직접 복사하세요.",
  helperMissing: "도우미 컨트랙트 주소를 아직 사용할 수 없습니다.",
  infoLoading: "입금 안내를 불러오는 중…",
  infoLoadFailed: "입금 안내를 불러오지 못했습니다.",
  retry: "다시 시도",
  noteSteps:
    "도우미 컨트랙트의 입금 함수를 호출할 때 이 값들을 대상으로 사용하세요.",
  noteFee: "이더리움 거래 수수료는 사용자가 ETH로 지불합니다.",
  noteMinimum: (amount) =>
    `최소 입금액: ${amount}. 그보다 적은 입금은 변환되지 않습니다.`,
  noteRisk:
    "컨트랙트로 다른 토큰이나 ETH를 보내는 것은 본인 책임이며 복구되지 않을 수 있습니다.",
  nativeEthNote:
    "ETH는 네이티브 자산이라 토큰 컨트랙트가 없습니다. 위의 값을 사용해 도우미 컨트랙트의 ETH 입금 함수로 보내세요.",
  nativeEthRisk:
    "도우미 컨트랙트로 ETH를 일반 전송하면 입금 처리되지 않으며 복구되지 않을 수 있습니다. 다른 토큰을 보내는 것은 본인 책임입니다.",
  flowPurchase: (ck, ttti) => `${ck} → ${ttti}(구매)`,
  flowWallet: (ck, from) => `${from} → ${ck}(지갑)`,
  progressAria: "이더리움 입금 진행 상황",
  stepDetected: "이더리움 트랜잭션 감지됨",
  stepConfirmations: "확인 대기 중",
  stepReceived: (ck) => `${ck} 수신됨`,
  stepMinting: (ttti) => `${ttti} 발행 중`,
  finalDelivered: "전달됨",
  finalRefunded: "환불됨",
  finalWallet: (ck) => `${ck}가 지갑에 입금됨`,
  keepPageOpen: "입금이 감지될 때까지 이 페이지를 열어 두세요.",
  noDepositYet: "아직 감지된 입금이 없습니다.",
  waitingNewTransfer: "새 전송을 기다리는 중입니다.",
  lastChecked: (time) => `마지막 확인: ${time}`,
  notYet: "아직 없음",
  check: "지금 확인",
  checking: "확인 중…",
  depositNumber: (n) => `입금 ${n}`,
  depositFinished: (n, stage) => `입금 ${n}: ${stage}`,
  waitForNew: "새 입금 기다리기",
  earlierDeposits: "이전 입금",
  otherDeposits: "다른 입금",
  detectedOn: (time) => `감지 시각: ${time}`,
  amountPaid: "입금액",
  amountFee: "수수료",
  amountNet: "순액",
  amountReceived: (ttti) => `수신한 ${ttti}`,
  amountRefunded: "환불액",
  ethTransaction: "이더리움 트랜잭션",
  viewOnEtherscan: "Etherscan에서 보기",
  icpTransaction: (ck) => `${ck} 원장 트랜잭션`,
  errValueTooSmall: (min) =>
    `입금액이 최소 ${min}보다 적어 변환되지 않았습니다.`,
  errMinterUnavailable:
    "이더리움 minter를 사용할 수 없습니다. 다음 확인 때 다시 시도합니다.",
  errTokenNotSupported: "이 토큰은 minter에서 지원하지 않습니다.",
  errReceivingWalletNotConfigured:
    "수령 지갑이 설정되지 않았습니다. 아무것도 발행되지 않았습니다.",
  errRefundFailed: "자동 환불에 실패했습니다.",
  errUnrecoverable: (message) =>
    message ? `입금 실패: ${message}` : "입금에 실패했습니다.",
  errOther: (message) =>
    message ? `오류: ${message}` : "오류가 발생했습니다.",
  conversionCauseLine: (cause) => `원인: ${cause}`,
  heldNote: (amount) => `${amount}는 Mint를 누를 때까지 컨트랙트가 보관합니다.`,
  refundedTitle: (amount) => `환불됨: ${amount}`,
  refundedDetail:
    "발행이 거부되어 입금이 반환되었습니다. 아무것도 발행되지 않았습니다.",
  refundLedgerFee: (fee) => `환불에서 차감된 ICP 원장 수수료: ${fee}.`,
  refundConvertBack: (ck, eth) =>
    `환불은 ICP의 ${ck}로 지급됩니다. ${ck}를 이더리움의 ${eth}로 되돌리는 일은 사용자가 직접 합니다.`,
  refundCause: (cause) => `원인: ${cause}`,
  refundTxLabel: (ck) => `${ck} 환불 트랜잭션`,
  refundSending: "환불을 보내는 중입니다.",
  refundRetrying: "환불 전송이 실패했으며 자동으로 다시 시도됩니다.",
  refundFailed: (amount) =>
    `${amount}의 자동 환불에 실패했습니다. 해당 금액은 검토를 위해 기록되어 있습니다.`,
  failMinterUnavailable:
    "이더리움 minter를 사용할 수 없습니다. 잠시 후 다시 시도하세요.",
  failTokenNotSupported: "지원하지 않는 토큰입니다.",
  failAnonymous: "이더리움 입금을 사용하려면 로그인하세요.",
  failPurchaseInProgress: "이미 구매가 진행 중입니다. 끝난 후 다시 시도하세요.",
  failAckRequired: "먼저 지갑 약관에 동의하세요.",
  requestFailed: "요청에 실패했습니다. 아무것도 차감되지 않았습니다.",
  errorTitle: "이더리움 입금",
  convertFailedTitle: "발행이 거부되었습니다",
  convertNothingTaken: "자금이 이동하지 않았습니다.",
  convertDelivered: (amount) => `전달됨: ${amount}`,
  convertRefunded: (amount) => `환불됨: ${amount}`,
  convertStillHeld: (amount) => `컨트랙트가 아직 보관 중: ${amount}`,
  convertNothing: "이 입금으로 발행할 항목이 없습니다.",
  converting: (ck: string) => `보관 중인 ${ck} 변환 중…`,
  tokenFormNote: (ck: string) =>
    `이 잔액은 Mint를 누르면 열리는 ${ck} 결제 양식에서 발행됩니다.`,
  historyTitle: (token: string) => `이더리움 입금 (${token})`,
  pendingStatus: "이더리움 입금이 진행 중입니다.",
  waitingStatus: "이더리움 입금 주소가 활성화되어 있습니다.",
  pendingLink: "입금 열기",
  waitingLink: "입금 열기",
  walletTitle: "이더리움에서 USDT, USDC 또는 ETH 입금",
  walletFact: (min) =>
    `이더리움 거래 수수료는 사용자가 ETH로 지불합니다. 최소 입금액: ${min}.`,
  walletCredited: (name) => `토큰은 ${name} 계정에 입금됩니다.`,
  walletBalance: (name) => `${name} 잔액`,
  balanceUnavailable: "사용할 수 없음",
  signatureNote: (name) =>
    `${name}에서 확인할 때마다 승인을 요청합니다. 필요할 때 지금 확인을 사용하세요.`,
  alertDeliveredTitle: "이더리움 입금 전달됨",
  alertDeliveredText: (amount) => `${amount}를 받았습니다.`,
  alertRefundedTitle: "이더리움 입금 환불됨",
  alertRefundedText: (amount) => `${amount}가 반환되었습니다.`,
  alertViewHistory: "내역 보기",
  alertViewDeposit: "입금 보기",
  // Native ETH and ckETH
  pickerNative: "네이티브",
  pickerErc20: "ERC-20",
  tokenTitle: (eth) => `이더리움에서 ${eth} 입금`,
  nativeEthSteps:
    "위의 principal과 서브계정 값으로 도우미 컨트랙트의 ETH 입금 함수를 호출하고, 금액을 트랜잭션의 value로 보내세요.",
  nativeEthNoApproval: "ETH에는 토큰 승인이 필요하지 않습니다.",
  nativeEthMainnet: "이더리움 메인넷에서 보낸 ETH만 입금 처리됩니다.",
  ckEthLedgerFee: (fee) => `ckETH 원장 전송 수수료: ${fee}.`,
  ethRateTitle: "ETH/USD 환율",
  ethRateValue: (rate) => `1 ETH = ${rate}`,
  ethRateMissing:
    "ETH/USD 환율이 없거나 만료되었습니다. USD 환산값은 대시로 표시됩니다.",
  refundNativeEth:
    "ETH 입금은 ICP의 ckETH로 환불되며 ckETH 원장 수수료가 차감됩니다.",
  ckEthWalletNote: (fee) =>
    `ckETH는 ETH로 1:1 뒷받침되는 ICP 원장 토큰입니다. 소수점 18자리이며 전송 수수료는 ${fee}입니다.`,
  ckEthReceiveNote:
    "이더리움의 ETH를 ckETH로 받으려면 이더리움 입금을 사용하세요.",
  ckEthOpenDeposit: "이더리움에서 ETH 입금",
  // Ethereum wallet (MetaMask) signing
  ethPanelTitle: "이더리움 지갑으로 입금 서명",
  ethPanelIntro:
    "선택 사항입니다. MetaMask는 이더리움 입금에만 서명합니다. 로그인, 신원, principal은 바뀌지 않습니다. 아래의 복사용 값도 계속 사용할 수 있습니다.",
  ethConnectButton: "내 이더리움 지갑 연결",
  ethConnecting: "연결 중…",
  ethConnectedLabel: "연결된 이더리움 주소",
  ethNetworkLabel: "네트워크",
  ethNetworkMainnet: "이더리움 메인넷",
  ethNetworkUnknown: (id: string) => `체인 ${id}`,
  ethDisconnect: "연결 해제",
  ethWrongNetwork: (network: string) =>
    `MetaMask가 ${network}에 있습니다. 이 입금에는 이더리움 메인넷이 필요합니다.`,
  ethSwitchNetwork: "이더리움 메인넷으로 전환",
  ethSwitching: "전환 중…",
  ethNoWallet:
    "이 브라우저에서 MetaMask를 찾을 수 없습니다. 설치한 후 이 페이지를 새로고침하세요.",
  ethInstallLink: "MetaMask 받기",
  ethConnectRefused:
    "MetaMask에서 연결 요청이 거부되었습니다. 변경된 내용은 없습니다.",
  ethRequestPending:
    "이미 열려 있는 MetaMask 요청이 있습니다. MetaMask를 열어 응답하세요.",
  ethConnectFailed: (detail: string | undefined) =>
    detail
      ? `지갑을 연결할 수 없습니다: ${detail}`
      : "지갑을 연결할 수 없습니다.",
  ethAmountLabel: (symbol: string) => `입금할 금액 (${symbol})`,
  ethAmountHint: "소수점 구분자로 . 또는 ,를 사용할 수 있습니다.",
  ethAmountInvalid: "0보다 큰 올바른 금액을 입력하세요.",
  ethBelowMinimum: (min: string) => `금액이 최소 입금액 ${min}보다 작습니다.`,
  ethBalanceLoading: "지갑 잔액을 읽는 중…",
  ethBalanceUnavailable: "지갑 잔액을 읽을 수 없습니다.",
  ethBalanceLine: (amount: string) => `지갑 잔액: ${amount}`,
  ethBalanceCovers: "잔액이 이 금액을 충당합니다.",
  ethInsufficient: (balance: string) =>
    `잔액이 부족합니다. 지갑에는 ${balance}이 있습니다.`,
  ethGasNote:
    "이더리움 가스 수수료는 ETH로 직접 지불합니다. MetaMask가 각 단계마다 확인을 요청합니다.",
  ethSendNative: (symbol: string) => `MetaMask로 ${symbol} 입금`,
  ethSendErc20: (symbol: string) => `MetaMask로 ${symbol} 승인 및 입금`,
  ethSending: "MetaMask 대기 중…",
  ethStepsAria: "입금 단계",
  ethStepReset: (symbol: string) => `이전 ${symbol} 승인 한도 초기화`,
  ethStepApprove: (symbol: string) => `helper 컨트랙트에 ${symbol} 승인`,
  ethStepDeposit: "helper 컨트랙트로 입금 전송",
  ethStepPending: "대기 중",
  ethStepActive: "MetaMask에서 확인하세요",
  ethStepConfirming: "이더리움 확인 대기 중",
  ethStepDone: "완료",
  ethStepSkipped: "건너뜀: 기존 승인 한도가 금액을 충당합니다",
  ethStepFailed: "실패",
  ethSentTitle: "입금 트랜잭션을 전송했습니다",
  ethSentTracking:
    "이더리움이 트랜잭션을 확정하면 아래의 입금 추적이 이를 인식합니다.",
  ethTxHash: "이더리움 트랜잭션 해시",
  ethApprovalHash: "승인 트랜잭션 해시",
  ethNewDeposit: "다른 입금 준비",
  ethTxRejected:
    "MetaMask에서 트랜잭션이 거부되었습니다. 전송된 내용은 없습니다.",
  ethTxFailed: (detail: string | undefined) =>
    detail ? `트랜잭션이 실패했습니다: ${detail}` : "트랜잭션이 실패했습니다.",
  ethTxReverted:
    "이더리움이 트랜잭션을 되돌렸습니다. 다시 시도하기 전에 Etherscan에서 확인하세요.",
  ethTxInsufficientGas: "지갑의 ETH가 금액과 가스 수수료에 부족합니다.",
  ethTxTimeout:
    "확인에 예상보다 오래 걸리고 있습니다. Etherscan에서 트랜잭션을 확인한 후 다시 시도하세요.",
  ethContractInvalid:
    "입금 안내의 helper 컨트랙트 주소가 올바르지 않습니다. 전송된 내용은 없습니다.",
};

export default ko;
