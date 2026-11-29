import type en from "./en";

const ko: typeof en = {
  title: "대출",
  summary:
    "TTTI-T를 담보로 빌리세요. 대출금은 지갑으로 바로 지급되고, 상환하면 TTTI-T가 돌아옵니다.",
  howTitle: "작동 방식",
  ruleValue:
    "담보 TTTI-T 1개의 가치는 시장 가격(30분 평균)과 준비금 바닥 가격 중 낮은 쪽입니다.",
  ruleLimits:
    "그 가치의 최대 80 %까지 빌릴 수 있습니다. 기본으로 50 %를 유지하는 데 필요한 만큼만 지갑에서 TTTI-T를 가져갑니다. 90 %에 도달하면 대출이 전액 청산됩니다. 담보는 회수되고 부채는 소멸됩니다.",
  rulePayment:
    "대출금은 준비금의 토큰으로 지급됩니다. 부채는 준비금을 따라가며, 그날 준비금의 토큰으로 상환합니다.",
  ruleInterest:
    "이자는 매시간 계산되어 담보에서 TTTI-T로 차감됩니다. 대출 용량을 많이 쓸수록 금리가 올라갑니다.",
  ruleLenders:
    "빌려주려면 위의 풀에서 대여하기를 사용하거나 TTTI-T 풀 포지션에서 빌려주기를 누르세요. 포지션은 풀에 남아 수수료를 계속 받고 이자도 받습니다. 이자는 매일 거래소 잔액에 더해집니다. 빌려준 TTTI-T는 모두 같은 이자 몫을 받습니다.",
  ruleExit:
    "빌려준 포지션은 언제든지 빌려주기를 멈추거나(풀에 남음) 인출할 수 있습니다. 대출 유동성이 확보되는 만큼 오래된 요청부터 부분적으로 풀려나며, 인출된 부분은 하루에 한 번 지갑으로 전송됩니다. 계속 빌려준 부분은 계속 이자를 받습니다.",
  marketLoading: "대출 시장을 불러오는 중…",
  marketLoadError: "대출 시장을 불러올 수 없습니다.",
  retryButton: "다시 시도",
  collateralValueLabel: "담보 TTTI-T 1개의 가치",
  rateLabel: "이자율(연)",
  useLabel: "사용된 대출 용량",
  noValue: "—",
  closedNotice: (reason: string) => `지금은 대출이 닫혀 있습니다: ${reason}`,
  closedRate: (symbol: string) =>
    `준비금의 ${symbol}에 사용 가능한 환율이 없습니다`,
  closedNoCirculation: "아직 유통 중인 TTTI-T가 없습니다",
  closedNoPrice: "아직 TTTI-T 가격이 없습니다(열린 풀 없음)",
  closedNoCapacity: "아직 대출에 제공된 풀 포지션이 없습니다",
  closedHalfLent: "준비금의 절반이 이미 대출되었습니다",
  signInPrompt: "대출을 받거나 제공하려면 로그인하세요.",
  myLoanTitle: "내 대출",
  collateralLabel: "담보",
  debtLabel: "갚을 금액",
  ratioLabel: "부채 / 담보 가치",
  ratioHint: "80 %까지 대출, 90 %에서 청산",
  liquidationLabel: "청산",
  liquidationAtPrice: (price: string) => `TTTI-T 가격이 ${price}까지 떨어지면`,
  liquidationAtDebt: (amount: string) => `부채가 ${amount}에 이르면`,
  interestPaidLabel: "지금까지 낸 이자",
  repayTitle: "상환",
  repayAll: "전액 상환",
  repayShare: (percent: string) => `${percent} 상환`,
  repayNote: (lines: string) =>
    `그날 준비금의 토큰으로 지갑에서 가져갑니다(오늘 전액: ${lines}). 50 %를 넘는 담보는 지갑으로 돌아옵니다.`,
  borrowTitle: "빌리기",
  amountLabel: "빌릴 금액(USD)",
  maxButton: "최대",
  maxBorrowNote: (amount: string) => `최대 ${amount}까지 빌릴 수 있습니다.`,
  previewTitle: "받는 금액",
  previewCollateral: (amount: string) => `담보로 지갑에서 가져감: ${amount}`,
  previewNoCollateral: "기존 담보로 충분합니다.",
  previewOwed: (amount: string) => `갚을 금액: ${amount}`,
  previewRatio: (ratio: string) => `부채 / 담보 가치: ${ratio}`,
  previewLiquidation: (price: string) => `청산 가격: ${price}`,
  previewRate: (rate: string) => `이 대출 후 금리: 연 ${rate}`,
  borrowButton: "빌리기",
  approving: "승인 서명 중…",
  sending: "보내는 중…",
  borrowDone: "완료되었습니다. 토큰이 지갑으로 가는 중입니다.",
  repayDone: (amount: string) => `${amount} 상환했습니다.`,
  repayReturned: (amount: string) => `${amount}이(가) 지갑으로 돌아왔습니다.`,
  repayClosed: (amount: string) =>
    `대출이 종료되었습니다. ${amount}이(가) 지갑으로 돌아왔습니다.`,
  payoutPending: "아직 전송 중이며, 자동으로 다시 보냅니다.",
  lendTitle: "빌려주기",
  lendIntro:
    "빌려주기는 TTTI-T 풀 포지션에서 합니다. 포지션 하나에서 빌려주기를 누르세요. 빌려준 포지션이 여기에 표시됩니다.",
  lendOpenPools: "내 풀 포지션",
  lendPoolsTitle: "풀에서 대여하기",
  lendPoolsAvailable: (amount: string) =>
    `${amount}을(를) TTTI-T 포지션에서 대여할 수 있습니다.`,
  lendPercentSummary: (percent: string, amount: string) =>
    `${percent}% · ${amount}`,
  lendSubmit: (amount: string) => `${amount} 대여`,
  lendDoneAmount: (amount: string) => `${amount}을(를) 대여했습니다.`,
  lendNothing: "대여할 수 있는 여유 TTTI-T가 없습니다.",
  lendingPartial: (lent: string, unlent: string) =>
    `대여 ${lent} · ${unlent} 남음`,
  lendingWithdrawSoon: (amount: string) =>
    `${amount}은(는) 다음 일일 지급 때 지갑으로 전송됩니다.`,
  noLentPositions: "아직 빌려준 포지션이 없습니다.",
  positionLine: (id: string, ttti: string) => `포지션 #${id} · ${ttti}`,
  lendButton: "빌려주기",
  lendHint:
    "빌린 TTTI-T와 같은 이자 몫을 받습니다. 포지션은 풀에 남아 수수료를 계속 받습니다.",
  lendingBadge: "빌려주는 중",
  lendingPending: (amount: string) => `오늘 받을 이자: ${amount}`,
  lendingEarned: (amount: string) => `받은 이자: ${amount}`,
  lendingWaiting: (rank: string) =>
    `빠지는 중: 대기 ${rank}번째, 대체되면 지갑으로 보내집니다`,
  lendingExitHint:
    "빌려주는 중: 빌려주기 중단은 풀에 남기고, 인출은 풀에서 뺍니다. 어느 경우든 다른 대출 유동성이 대신할 때까지 기다립니다.",
  lendingMultiplier: (x: string) => `이자 몫: ${x}`,
  lendingStopping: (rank: string) =>
    `중단 중: 대기 ${rank}번째, 대체되면 풀에 남습니다`,
  stopLendingButton: "빌려주기 중단",
  stopLendingDone: "이 포지션은 더 이상 빌려주지 않으며 풀에 남습니다.",
  stopLendingQueued: (rank: string) =>
    `중단 요청됨: 대기 ${rank}번째. 다른 대출 유동성이 대신하면 빌려주기를 멈춥니다.`,
  keepLendingButton: "계속 빌려주기",
  lendDone: "이 포지션은 이제 빌려주는 중입니다.",
  keepLendingDone: "이 포지션은 계속 빌려줍니다.",
  historyTitle: "대출 기록",
  noHistory: "아직 없습니다.",
  eventBorrowed: (amount: string) => `${amount} 대출`,
  eventRepaid: (amount: string) => `${amount} 상환`,
  eventClosed: (amount: string) => `대출 종료, ${amount} 반환`,
  eventLiquidated: (amount: string, debt: string) =>
    `청산됨: ${debt}의 부채에 대해 ${amount} 회수`,
  eventEngaged: (id: string) => `포지션 #${id} 빌려줌`,
  eventExitQueued: (id: string) => `포지션 #${id}: 대출 종료 요청`,
  eventReleased: (id: string) => `포지션 #${id}: 대출 종료됨`,
  errAnonymous: "먼저 로그인하세요.",
  errAcknowledgement: "먼저 지갑 약관에 동의하세요.",
  errSalesPaused: "대출이 일시 중지되었습니다.",
  errDexPaused: "거래소가 일시 중지되었습니다. 나중에 다시 시도하세요.",
  errInProgress: "다른 작업이 진행 중입니다. 잠시 후 다시 시도하세요.",
  errAmountTooSmall: "금액이 너무 작습니다.",
  errNoLoan: "대출이 없습니다.",
  errCollateralLimit: (max: string) =>
    `보유한 TTTI-T로는 너무 많습니다. 최대 ${max}까지 빌릴 수 있습니다.`,
  errCapacity: (amount: string) => `남은 대출 용량은 ${amount}입니다.`,
  errLiquidity: (amount: string) =>
    `지금 준비금은 ${amount}을(를) 더 빌려줄 수 있습니다.`,
  errSlippage: "금액이 바뀌었습니다. 새 미리보기를 확인하세요.",
  errBelowFees: "금액이 네트워크 수수료를 충당하지 못합니다.",
  errTttiBalance: (balance: string, required: string) =>
    `TTTI-T가 부족합니다. 지갑에 ${balance}, 필요한 양 ${required}.`,
  errAllowance: "승인 금액이 부족합니다.",
  errPull: (detail: string) => `전송이 거부되었습니다: ${detail}`,
  errRateNotFresh: (symbol: string) =>
    `방금 ${symbol} 환율을 읽지 못했습니다. 다시 시도하세요.`,
  errPositionNotFound: "이 포지션은 더 이상 존재하지 않습니다.",
  errNothingToLend: "No free position is available to lend.",
  errNotOwner: "본인의 포지션이 아닙니다.",
  errNotTttiPool: "TTTI-T 풀 포지션만 빌려줄 수 있습니다.",
  errAlreadyEngaged: "이 포지션은 이미 빌려주는 중입니다.",
  errNotEngaged: "이 포지션은 빌려주고 있지 않습니다.",
  errLendingLocked: (date: string) =>
    `이 포지션은 ${date}까지 잠금 상태로 빌려줍니다. 그 후에 멈출 수 있습니다.`,
  errTransfer: (detail: string) => `전송에 실패했습니다: ${detail}`,
  errCall: (detail: string) => `문제가 발생했습니다: ${detail}`,
};

export default ko;
