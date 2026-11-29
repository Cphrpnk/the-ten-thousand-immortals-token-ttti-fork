/**
 * English copy of the admin Reserve section. The admin screen is English-only,
 * so these strings are plain constants rather than a translated dictionary.
 */
export const RESERVE_ADMIN_TEXT = {
  title: "Reserve",
  intro:
    "The Guarantee reserve backing the redemption of TTTI-T, held in the contract's custody account per token.",

  gapTitle: "Reserve gap",
  gapDescription:
    "Reserve value in USD, the amount required for the circulation outside the contract, and the difference between them.",
  reserveLabel: "Reserve (USD)",
  requiredLabel: "Required (USD)",
  shortfallLabel: "Shortfall at entry rates (USD)",
  surplusLabel: "Surplus at entry rates (USD)",
  marketDifferenceLabel: "Market value minus required (USD)",
  circulationLabel: "Circulation outside the contract",
  invariantHolds:
    "The coverage index is at or above 100 %: the reserve covers the required amount.",
  invariantShort:
    "The coverage index is below 100 %: the reserve is below the required amount.",

  coverageTitle: "Coverage index",
  coverageDescription:
    "Book value of the reserve at the average entry rate of each token, divided by 10,000 USD × the TTTI-T in circulation outside the contract. The average entry rate is never used to pay or value a redemption.",
  coverageIndexLabel: "Coverage index",
  coverageNone: "No TTTI-T in circulation outside the contract",
  bookValueLabel: "Book value at entry rates (USD)",
  marketValueLabel: "Market value at current rates (USD)",
  coverageShortfallLabel: "Coverage shortfall (USD)",
  coverageFull: "The coverage index is at or above 100 %.",
  coverageBelow: "The coverage index is below 100 %.",
  perTokenTitle: "Reserve per token",
  tokenColumn: "Token",
  heldUnitsLabel: "Held units",
  avgEntryRateLabel: "Average entry rate (USD per unit)",
  avgEntryRateNote:
    "Weighted average of the rates at which units entered the reserve (mint, auction settlement, admin top-up at the current rate). Units paid out by redemptions leave without changing the average.",
  avgEntryRateNone: "No entry yet",
  tokenBookValueLabel: "Book value (USD)",
  currentRateLabel: "Current rate (USD per unit)",
  rateMissing: "No valid rate",

  checkTitle: "Reserve check",
  checkDescription:
    "Compares the internal DEX totals with the ledger balances, account by account.",
  checkStatusLabel: "Status",
  checkRunning: "Running",
  checkPaused: "Paused",
  checkInProgress: "A check is running",
  checkIdle: "Idle",
  checkLastLabel: "Last check",
  checkLastSuccessLabel: "Last successful check",
  checkShortfallsLabel: "Unresolved shortfalls",
  checkNever: "Never",
  checkNone: "None",

  addressesTitle: "Reserve deposit addresses",
  addressesDescription:
    "The contract's custody account per token. Direct sends to these addresses are not credited to the Guarantee reserve; they only appear in 'To review' as unattributed surplus. Use 'Top up reserve' instead.",
  addressLabel: "Deposit address",
  addressCopyLabel: "Copy deposit address",
  addressCopied: "Deposit address copied",
  addressCopyFailed: "The address could not be copied.",
  balanceLabel: "Balance",

  noteTitle: "What a reserve gap means",
  noteNoBlock:
    "A reserve gap no longer blocks the mint or the DEX. Minting keeps feeding the reserve.",
  noteMintFeeds:
    "Every mint adds to the reserve, so the gap closes as TTTI-T is minted.",

  loading: "Loading the reserve…",
  error: "The reserve could not be loaded.",
  retry: "Retry",
  empty: "No reserve data yet.",
} as const;

export type ReserveAdminText = typeof RESERVE_ADMIN_TEXT;

/** English copy of the admin Guarantee reserve top-up (admin screen). */
export const RESERVE_TOP_UP_TEXT = {
  title: "Top up reserve",
  description:
    "Fills the Guarantee reserve shortfall from your admin wallet in the chosen token. The contract computes the amount needed; you can change it for a partial top-up.",
  openButton: "Fill reserve",
  shortfallLabel: "Current shortfall (USD)",
  neededLabel: "Amount needed",
  neededValueLabel: "Value (USD)",
  covered: "Reserve fully covered",
  coveredNote:
    "The Guarantee reserve covers the required amount. Nothing to fill.",
  rateMissing: (symbol: string) =>
    `No valid ${symbol} rate right now, so the amount needed cannot be computed. Choose another token or try again after the next hourly rate update.`,
  loadFailed: "The amount needed could not be loaded.",
  retry: "Retry",
  partialBelow: "Partial top-up: below the amount needed.",
  partialAbove:
    "Above the amount needed: the surplus also stays in the reserve.",
  tokenLabel: "Token",
  amountLabel: "Amount",
  amountPlaceholder: "0.00",
  amountHint:
    "Prefilled with the amount needed. Use '.' or ',' as the decimal separator.",
  amountInvalid: (decimals: number) =>
    `Enter an amount above zero with at most ${decimals} decimals.`,
  refreshing: "Reading the latest shortfall…",

  fillBasisLabel: "Fill to",
  fillBasisCoverage: "Coverage index 100 %",
  fillBasisMarket: "Market value shortfall",
  coverageIndexLabel: "Coverage index",
  coverageShortfallLabel: "Coverage shortfall (USD)",
  coverageNeededLabel: "Amount to reach a 100 % index",
  coverageNeededValueLabel: "Book value added (USD)",
  coverageFillNote:
    "Computed by the contract at the current rate: a top-up enters the reserve at the current rate, which becomes part of the token's average entry rate.",
  coverageCovered: "Coverage index at or above 100 %",
  coverageCoveredNote:
    "The book value at entry rates covers 10,000 USD × the circulation outside the contract. Nothing to fill for the index.",
  avgEntryRateLabel: "Average entry rate (USD per unit)",

  confirmTitle: "Fill the Guarantee reserve",
  confirmIntro: "One signature with your admin wallet completes the top-up:",
  confirmApprove: (amount: string, fee: string, total: string) =>
    `An ICRC-2 approval for the contract of ${total} (${amount} plus the ${fee} ledger fee), expiring in 15 minutes.`,
  confirmTransfer: (amount: string) =>
    `The contract then moves ${amount} from your wallet to the token's custody account and credits it to the Guarantee reserve, in the same action.`,
  confirmValue: (usd: string) => `Value: ${usd}.`,
  warningTitle: "Warning",
  warningIrreversible:
    "A top-up cannot be withdrawn: the funds stay in the Guarantee reserve and back the redemption of TTTI-T.",
  warningFee: "The ledger fee is paid by your wallet on top of the amount.",
  confirmButton: "Sign and fill reserve",
  cancelButton: "Cancel",
  signerLabel: (name: string) => `Signed by: ${name}`,

  approving: "Waiting for the approval signature…",
  sending: "Filling the Guarantee reserve…",

  successTitle: "Reserve topped up",
  successDetail: (amount: string, block: string, id: string) =>
    `${amount} credited to the Guarantee reserve. Block ${block}, top-up #${id}.`,
  failureTitle: "Top-up refused",
  failureNothingCredited:
    "No funds were taken and nothing was credited to the Guarantee reserve.",
  callFailedNote:
    "The outcome is unknown: check the custody account balance or 'To review' before trying again.",
  approvalFailed: (message: string) =>
    `The signature was rejected or cancelled: ${message}`,
  errNotAdmin: "Only an administrator can top up the reserve.",
  errAmountTooSmall: "The amount is too small: it must be above zero.",
  errInsufficientFunds: (balance: string) =>
    `Insufficient funds in the admin wallet (balance ${balance}).`,
  errInsufficientAllowance: (allowance: string, required: string) =>
    `Insufficient allowance: ${allowance} approved, ${required} required.`,
  errTransferInProgress:
    "A top-up or DEX deposit for this token is already in progress. Try again when it ends.",
  errLedgerError: (text: string) => `The ledger refused the transfer: ${text}`,
  errCallFailed: (text: string) => `The ledger did not reply: ${text}`,
  notReady: "The contract is not ready yet. Try again in a moment.",
  noSigner:
    "No wallet holding the admin account is available to sign. Sign in with that wallet and try again.",
  unexpected: "The top-up could not be completed.",
} as const;

/** English copy of the admin Treasury creator payouts (admin screen). */
export const CREATOR_PAYOUT_TEXT = {
  title: "Creator holdings",
  description:
    "Fees held by the contract for the creator, per token. 'Pay out' sends the held amount to the token's receiving wallet; TTTI-T uses the ICP receiving wallet.",
  heldLabel: "Held",
  heldAmount: (amount: string) => `Held: ${amount}`,
  payButton: "Pay out",
  payingButton: "Paying out…",
  noWallet: "No receiving wallet configured",
  walletLabel: "Receiving wallet",
  walletIcpNote: "TTTI-T uses the ICP receiving wallet.",
  loading: "Loading the creator holdings…",
  rowLoading: "Loading…",
  loadFailed: "The creator holdings could not be loaded.",
  walletsLoadFailed: "The receiving wallets could not be loaded.",
  retry: "Retry",
  disabledNoWallet:
    "Pay out unavailable: no receiving wallet is set for this token.",
  disabledNoWalletTttiT:
    "Pay out unavailable: no ICP receiving wallet is set (TTTI-T uses the ICP wallet).",
  disabledNothingHeld: "Pay out unavailable: nothing is held for this token.",
  disabledLoading:
    "Pay out unavailable while the holdings and receiving wallets load.",
  disabledError:
    "Pay out unavailable: the holdings or receiving wallets could not be loaded. Retry first.",
  disabledPaying: "Pay out unavailable while another payout is in progress.",
  payoutsLabel: "Recent payouts",
  noPayouts: "No payout yet.",
  confirmTitle: (symbol: string) => `Pay out the ${symbol} held?`,
  confirmIntro:
    "The contract sends the held amount to the receiving wallet below, ledger fee deducted. Ledger sends cannot be undone.",
  amountLabel: "Amount",
  destinationLabel: "Destination",
  confirmButton: "Pay out",
  cancelButton: "Cancel",
  success: (amount: string) => `${amount} paid out.`,
  errPaused: "Payouts are paused. Try again once the contract resumes.",
  errNoWallet:
    "No receiving wallet configured for this token. Set it in the Treasury token's receiving wallet first.",
  errNothingToPay: "Nothing to pay: no amount is held for this token.",
  errBelowFee: (held: string, fee: string) =>
    `The held amount (${held}) is not above the ledger fee (${fee}), so nothing can be sent yet.`,
  errInProgress:
    "A payout for this token is already in progress. Wait for it to end.",
  unexpected: "The payout could not be completed.",
} as const;
