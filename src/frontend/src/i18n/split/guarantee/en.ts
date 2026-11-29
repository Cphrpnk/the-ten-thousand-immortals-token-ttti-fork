const en = {
  title: "Cede TTTI against the guarantee",
  ruleSummary:
    "1 TTTI-T can be ceded against the guarantee for at most 10,000 USD. No protocol fee; ledger fees are deducted from the amount paid out.",
  rulePayout:
    "The amount paid is the lower of 10,000 USD × x and the reserve divided by the TTTI-T in circulation outside the contract × x, where x is the TTTI-T ceded against the guarantee.",
  rulePayment:
    "It is paid in ICP, ckBTC, ckETH, ckUSDC and ckUSDT, in proportion to the composition of the reserve. A cession cannot exceed the TTTI-T in circulation outside the contract.",
  ruleAnyHolder:
    "The Guarantee reserve is common to all holders. Any holder can cede TTTI-T against the guarantee, including one who never minted.",
  ruleMintLock:
    "At a mint, a variable share m of the TTTI-T is pooled and locked in the minter's name. The relay releases it after 3 months at the latest.",
  ruleMintChoice:
    "Before paying, the minter chooses to pool the remainder (1 − m) (choice A) or to keep it in the wallet (choice B).",
  ruleMintReserve:
    "The Guarantee reserve receives 10,000 USD per TTTI-T minted, whatever the choice. It is calculated in USD and held in the token paid (ICP, ckBTC, ckETH, ckUSDC or ckUSDT), without conversion.",
  redeemHeldNote:
    "Any held TTTI-T can be ceded against the guarantee at up to 10,000 USD from the Guarantee reserve, including TTTI-T kept in the wallet under choice B.",
  signInPrompt: "Sign in to cede TTTI-T against the guarantee.",
  loadError: "Your cessions could not be loaded.",
  retryButton: "Retry",
  reserveTitle: "Reserve",
  reserveLoading: "Loading the reserve…",
  reserveLoadError: "The reserve could not be loaded.",
  reserveTotalLabel: "Reserve (USD)",
  reserveTokenLabel: (symbol: string) => `Reserve in ${symbol}`,
  circulationLabel: "TTTI-T in circulation outside the contract",
  reservePerTtiLabel: "Reserve per TTTI-T",
  reservePerTtttiNone: "No TTTI-T in circulation",
  requiredLabel: "Required (10,000 USD × circulation)",
  invariantLabel: "Invariant",
  invariantHolds: "Reserve at least equal to the required amount",
  invariantBroken: "Reserve below the required amount",
  shortfallLabel: "Shortfall",
  shortfallNone: "None",
  reserveRateMissing: (symbol: string) => `no rate for ${symbol}`,
  redeemTitle: "Cede TTTI against the guarantee",
  redeemIntro:
    "Return TTTI-T against the Guarantee reserve. The preview shows the exact amount received before anything is signed.",
  amountLabel: "TTTI-T to cede",
  amountPlaceholder: "0.0",
  maxButton: "Max",
  amountInvalid: "Enter an amount greater than zero.",
  redeemButton: "Cede TTTI against the guarantee",
  redeemingButton: "Ceding…",
  previewTitle: "Preview",
  previewLoading: "Calculating…",
  previewCap: "10,000 USD × x",
  previewReserveShare: "Reserve ÷ circulation outside the contract × x",
  previewPaidIn: (symbol: string) => `Paid in ${symbol}`,
  previewCirculation: "TTTI-T in circulation outside the contract",
  previewNet: "You receive (the lower of the two)",
  previewUsdNote: "USD values use the rates of this preview.",
  previewLedgerFeeNote:
    "No protocol fee; ledger fees are deducted from the amount paid out.",
  returnedTttiNote:
    "Returned TTTI-T are held by the contract and leave the circulation outside the contract. Nothing is burned.",
  allowanceTitle: "TTTI-T approval",
  allowanceExplain: (amount: string, fee: string, net: string) =>
    `Returning TTTI-T requires an ICRC-2 approval of the amount returned only: ${amount}. The TTTI-T ledger fee (${fee}) is taken from this amount; ${net} counts for the payout.`,
  allowanceCurrent: (allowance: string) => `Current approval: ${allowance}`,
  allowanceOk: "The current approval covers this cession.",
  allowanceMissing:
    "The current approval is not enough. It is requested before the cession.",
  approvingButton: "Approving…",
  allowanceExpiryNote:
    "An approval always has an expiration. Check the amount and the date in your wallet before confirming.",
  historyTitle: "My cessions",
  historyEmpty: "No cession yet.",
  statusCompleted: "Completed",
  statusInProgress: "In progress",
  statusNeedsReview: "Needs review",
  statusFailed: "Failed",
  historyReturned: "TTTI-T returned",
  historyNet: "Received",
  historyPullBlock: "TTTI-T block",
  historyPayoutBlock: "Payout block",
  resultCompleted: (net: string) => `Completed. You received ${net}.`,
  resultInProgress:
    "The payout is in progress. It appears in the list below once completed.",
  resultNeedsReview:
    "The payout needs to be checked. It stays in the list below with its status.",
  resultFailed: "The payout did not complete.",
  errAnonymous: "Sign in to cede TTTI-T against the guarantee.",
  errSalesPaused: "Cessions are paused.",
  errAmountTooSmall:
    "The amount is too small to be paid out. The cession is not possible.",
  errAmountExceedsCirculation: (requested: string, circulation: string) =>
    `The amount ${requested} exceeds the TTTI-T in circulation outside the contract: ${circulation}.`,
  errReserveEmpty: "The reserve is empty. The cession is not possible.",
  errRateUnavailable: (symbol: string) =>
    `No rate is available for ${symbol} right now. Try again later.`,
  errRateNotFresh: (symbol: string, detail: string) =>
    `No fresh rate could be read for ${symbol} just before the cession. Nothing was taken. Try again in a few seconds. Details: ${detail}`,
  errPayoutBelowLedgerFees: (parts: string) =>
    `Each part of the payout is at or below its ledger fee (${parts}); nothing would be received. Enter a larger amount.`,
  leftAsideItem: (amount: string, fee: string) =>
    `${amount} (ledger fee ${fee})`,
  previewTttiFee: "TTTI-T ledger fee, taken from the amount",
  previewTttiNet: "TTTI-T counted for the payout",
  previewGross: "Gross",
  previewFee: "Ledger fee",
  previewReceived: "Net received",
  previewNetTotal: "You receive after ledger fees",
  previewMinimum: "Minimum received",
  previewMinimumTolerance: "(0.5 % tolerance)",
  previewLeftAside: (symbol: string) => `${symbol} left aside`,
  leftAsideNote: "Too small to cover its ledger fee; not paid out.",
  resultLeftAside: (parts: string) =>
    `Not paid out, too small to cover the ledger fee: ${parts}.`,
  errTttiBalance: (balance: string, required: string) =>
    `The TTTI-T balance is ${balance}; ${required} is required.`,
  errAllowance: (allowance: string, required: string) =>
    `The TTTI-T approval is ${allowance}; ${required} is required.`,
  errSlippage: (payout: string, expected: string) =>
    `The amount received would be ${payout}, lower than the ${expected} shown in the preview. Refresh the preview and try again.`,
  errRedemptionInProgress: "A cession is already in progress.",
  errNothingToConvert: "There is nothing to convert for this operation.",
  errConversionFailed: (detail: string) => `The conversion failed: ${detail}`,
  errPullFailed: (detail: string) =>
    `The TTTI-T could not be collected: ${detail}`,
  errCallFailed: (detail: string) => `The request failed: ${detail}`,
  errReserveLiquidityLent: (liquid: string, payout: string) =>
    `Part of the reserve is lent right now: its liquid part (${liquid}) does not cover this cession (${payout}). Nothing moved; try a smaller amount, or later as loans are repaid.`,
  errInvalidAmount: "Enter a valid amount.",
  errAcknowledgementRequired:
    "The wallet terms must be accepted before ceding TTTI-T against the guarantee. Open the acceptance step, accept the terms, then try again.",
  acceptanceChecking: "Checking the wallet terms…",
  acceptanceMissing:
    "The wallet terms have not been accepted for this account. They must be accepted before ceding TTTI-T against the guarantee.",
  openAcceptanceButton: "Review and accept the wallet terms",
  percentShare: "Share of the amount that can be ceded against the guarantee",
  percentComputedOn:
    "Computed on the amount that can be ceded against the guarantee: the lower of the TTTI-T held and the TTTI-T in circulation outside the contract.",
  balanceNone:
    "This wallet holds no TTTI-T that can be ceded against the guarantee.",
  heldLabel: "TTTI-T held",
  limitedByBalance: (held: string, max: string) =>
    `The TTTI-T held (${held}) limit the amount to ${max}.`,
  limitedByCirculation: (circulation: string, max: string) =>
    `The TTTI-T in circulation outside the contract (${circulation}) limit the amount to ${max}.`,
  confirmTitle: "Confirm cession",
  confirmIntro:
    "You sign an ICRC-2 approval of TTTI-T for the contract. The contract then collects the TTTI-T and pays the amount shown, in the tokens of the reserve (ICP, ckBTC, ckETH, ckUSDC and ckUSDT).",
  confirmExpiry: "The approval expires after 15 minutes.",
  closeButton: "Close",
  cancelButton: "Cancel",
  resultTitle: "Result",
  coverageStatusTitle: "Reserve status",
  coverageIndexLabel: "Coverage index",
  coverageIndexNone: "No TTTI-T in circulation outside the contract",
  bookValueLabel: "Book value at entry rates",
  marketValueLabel: "Current market value",
  redemptionValueLabel: "Redemption value per TTTI-T",
  redemptionValueNone: "No TTTI-T in circulation outside the contract",
  coverageExplain:
    "The coverage index is the value of the reserve tokens at the average rate at which they entered the reserve, divided by 10,000 USD × the TTTI-T in circulation outside the contract. The current market value uses the rates of the hour.",
  coverageExplainEntryRate:
    "The average entry rate of each token is updated at every entry into the reserve (mint, auction settlement, top-up). It is never used to pay or value a cession.",
  coverageExplainRedemption:
    "The redemption value per TTTI-T is the lower of 10,000 USD and the current market value of the reserve divided by the TTTI-T in circulation outside the contract.",
  gapNoticeValue: (value: string, gap: string) =>
    `Redemption value per TTTI-T: ${value}, ${gap} below 10,000 USD.`,
  gapNoticeTokens:
    "Drop of the reserve tokens since their entry (average entry rate → current rate):",
  gapNoticeToken: (symbol: string, entry: string, now: string, drop: string) =>
    `${symbol}: ${entry} → ${now}, −${drop}`,
  gapNoticeCause:
    "The gap comes from the drop in the reserve tokens (BTC, ICP…). Redeeming at the full 10,000 USD per TTTI-T requires their value to recover first.",
};

export default en;
