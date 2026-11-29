const en = {
  title: "Loans",
  summary:
    "Borrow against your TTTI-T, paid straight to your wallet. Your TTTI-T come back when you repay.",
  howTitle: "How it works",
  ruleValue:
    "One TTTI-T of collateral is worth the lower of its market price (30-minute average) and the floor of the reserve.",
  ruleLimits:
    "You borrow up to 80 % of that value. By default, just enough TTTI-T is taken from your wallet to stay at 50 %. At 90 %, the loan is liquidated in full: the collateral is kept and the debt is cleared.",
  rulePayment:
    "The loan is paid in the reserve's tokens. Your debt follows the reserve: you repay in its tokens of the day.",
  ruleInterest:
    "Interest is counted every hour and taken from the collateral in TTTI-T. The rate goes up as more of the lending capacity is used.",
  ruleLenders:
    "To lend, use Lend from your pools above or press Lend on one of your TTTI-T pool positions. It stays in its pool and keeps its fees, and it earns the interest, added to your exchange balance every day. Every lent TTTI-T has the same share of the interest.",
  ruleExit:
    "A lent position can stop lending (it stays in its pool) or be withdrawn at any time. It is released part by part as lent liquidity frees up, the oldest request first; withdrawn parts reach your wallet once a day. What is still lent keeps earning.",
  marketLoading: "Loading the loan market…",
  marketLoadError: "The loan market could not be loaded.",
  retryButton: "Retry",
  collateralValueLabel: "Value of one TTTI-T of collateral",
  rateLabel: "Interest rate (per year)",
  useLabel: "Lending capacity used",
  noValue: "—",
  closedNotice: (reason: string) => `Borrowing is closed for now: ${reason}`,
  closedRate: (symbol: string) => `no usable rate for ${symbol} in the reserve`,
  closedNoCirculation: "no TTTI-T in circulation yet",
  closedNoPrice: "no TTTI-T price yet (no open pool)",
  closedNoCapacity: "no pool position is lent yet",
  closedHalfLent: "half of the reserve is already lent",
  signInPrompt: "Sign in to borrow or lend.",
  myLoanTitle: "My loan",
  collateralLabel: "Collateral",
  debtLabel: "Owed",
  ratioLabel: "Debt / collateral value",
  ratioHint: "Borrowing up to 80 %, liquidation at 90 %",
  liquidationLabel: "Liquidation",
  liquidationAtPrice: (price: string) =>
    `if the TTTI-T price falls to ${price}`,
  liquidationAtDebt: (amount: string) => `if the debt reaches ${amount}`,
  interestPaidLabel: "Interest paid so far",
  repayTitle: "Repay",
  repayAll: "Repay everything",
  repayShare: (percent: string) => `Repay ${percent}`,
  repayNote: (lines: string) =>
    `Taken from your wallet in the reserve's tokens of the day (everything today: ${lines}). The collateral beyond 50 % comes back to your wallet.`,
  borrowTitle: "Borrow",
  amountLabel: "Amount to borrow (USD)",
  maxButton: "Max",
  maxBorrowNote: (amount: string) => `You can borrow up to ${amount}.`,
  previewTitle: "You receive",
  previewCollateral: (amount: string) =>
    `Taken from your wallet as collateral: ${amount}`,
  previewNoCollateral: "Your collateral already covers it.",
  previewOwed: (amount: string) => `Owed: ${amount}`,
  previewRatio: (ratio: string) => `Debt / collateral value: ${ratio}`,
  previewLiquidation: (price: string) => `Liquidation price: ${price}`,
  previewRate: (rate: string) => `Rate after this loan: ${rate} per year`,
  borrowButton: "Borrow",
  approving: "Signing the approval…",
  sending: "Sending…",
  borrowDone: "Done. The tokens are on their way to your wallet.",
  repayDone: (amount: string) => `Repaid ${amount}.`,
  repayReturned: (amount: string) => `${amount} back in your wallet.`,
  repayClosed: (amount: string) =>
    `Loan closed. ${amount} back in your wallet.`,
  payoutPending: "Still on its way; it is sent again automatically.",
  lendTitle: "Lend",
  lendIntro:
    "Lending is done from your TTTI-T pool positions: press Lend on one of them. Your lent positions show here.",
  lendOpenPools: "My pool positions",
  lendPoolsTitle: "Lend from your pools",
  lendPoolsAvailable: (amount: string) =>
    `${amount} is free to lend across your TTTI-T positions.`,
  lendPercentSummary: (percent: string, amount: string) =>
    `${percent} % · ${amount}`,
  lendSubmit: (amount: string) => `Lend ${amount}`,
  lendDoneAmount: (amount: string) => `Lent ${amount}.`,
  lendNothing: "No free TTTI-T is available to lend.",
  lendingPartial: (lent: string, unlent: string) =>
    `Lent ${lent} · ${unlent} still free`,
  lendingWithdrawSoon: (amount: string) =>
    `${amount} will be withdrawn to your wallet on the next daily payout.`,
  noLentPositions: "None of your positions lends yet.",
  positionLine: (id: string, ttti: string) => `Position #${id} · ${ttti}`,
  lendButton: "Lend",
  lendHint:
    "Earns the borrowers' interest with the same share as every lent TTTI-T. The position stays in its pool and keeps its fees.",
  lendingBadge: "Lending",
  lendingPending: (amount: string) => `Interest coming today: ${amount}`,
  lendingEarned: (amount: string) => `Interest earned: ${amount}`,
  lendingWaiting: (rank: string) =>
    `Leaving: #${rank} in line, sent to your wallet once replaced`,
  lendingExitHint:
    "Lent: Stop lending keeps it in the pool, Withdraw takes it out. Either way it waits until other lent liquidity replaces it.",
  lendingMultiplier: (x: string) => `Share of the interest: ${x}`,
  lendingStopping: (rank: string) =>
    `Stopping: #${rank} in line, stays in the pool once replaced`,
  stopLendingButton: "Stop lending",
  stopLendingDone: "This position no longer lends; it stays in its pool.",
  stopLendingQueued: (rank: string) =>
    `Stop requested: #${rank} in line. It stops lending once other lent liquidity replaces it.`,
  keepLendingButton: "Keep lending",
  lendDone: "This position now lends.",
  keepLendingDone: "This position keeps lending.",
  historyTitle: "Loan history",
  noHistory: "Nothing yet.",
  eventBorrowed: (amount: string) => `Borrowed ${amount}`,
  eventRepaid: (amount: string) => `Repaid ${amount}`,
  eventClosed: (amount: string) => `Loan closed, ${amount} returned`,
  eventLiquidated: (amount: string, debt: string) =>
    `Liquidated: ${amount} kept for a debt of ${debt}`,
  eventEngaged: (id: string) => `Position #${id} lent`,
  eventExitQueued: (id: string) => `Position #${id}: end of lending requested`,
  eventReleased: (id: string) => `Position #${id}: lending ended`,
  errAnonymous: "Sign in first.",
  errAcknowledgement: "Accept the wallet terms first.",
  errSalesPaused: "Borrowing is paused.",
  errDexPaused: "The exchange is paused; try again later.",
  errInProgress: "Another operation is under way; try again in a moment.",
  errAmountTooSmall: "The amount is too small.",
  errNoLoan: "You have no loan.",
  errCollateralLimit: (max: string) =>
    `Too much for your TTTI-T: at most ${max} owed.`,
  errCapacity: (amount: string) => `The lending capacity left is ${amount}.`,
  errLiquidity: (amount: string) =>
    `The reserve can lend ${amount} more for now.`,
  errSlippage: "The amount changed; check the new preview.",
  errBelowFees: "The amount does not cover the network fees.",
  errTttiBalance: (balance: string, required: string) =>
    `Not enough TTTI-T: ${balance} in the wallet, ${required} needed.`,
  errAllowance: "The approval does not cover the amount.",
  errPull: (detail: string) => `The transfer was refused: ${detail}`,
  errRateNotFresh: (symbol: string) =>
    `The ${symbol} rate could not be read just now; try again.`,
  errPositionNotFound: "This position does not exist any more.",
  errNothingToLend: "No free position is available to lend.",
  errNotOwner: "This position is not yours.",
  errNotTttiPool: "Only TTTI-T pool positions can lend.",
  errAlreadyEngaged: "This position already lends.",
  errNotEngaged: "This position does not lend.",
  errLendingLocked: (date: string) =>
    `This position lends under gel until ${date}; it can stop after that.`,
  errTransfer: (detail: string) => `The transfer failed: ${detail}`,
  errCall: (detail: string) => `Something went wrong: ${detail}`,
};

export default en;
