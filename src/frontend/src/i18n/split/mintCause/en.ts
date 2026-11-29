/**
 * Causes of a refused or failed mint, then what happened to the funds.
 * Read through BUY_MINT_CAUSE_TEXT (i18n/pages/buy.ts). English is
 * authoritative; token symbols, numbers and raw backend causes stay unchanged.
 */
const en = {
  notRecorded: "cause not recorded",
  /** A cause followed by one or more full sentences on the funds. */
  withOutcome: (cause: string, outcome: string) => `${cause}. ${outcome}`,
  /** A cause shown alone, as a sentence. */
  sentence: (cause: string) => `${cause}.`,
  causeLine: (cause: string) => `Cause: ${cause}`,

  fundsNothingTaken: "Nothing was taken.",
  fundsRefunded: (token: string) =>
    `The ${token} was refunded to your account.`,
  fundsRefunding: (token: string) =>
    `The ${token} refund is in progress; it is resent until it settles.`,
  fundsRefundFailed: (token: string) =>
    `The refund failed; the ${token} is in your DEX balance and can be withdrawn there.`,
  fundsInDeposit: (token: string) =>
    `The ${token} stays in your deposit account.`,
  fundsInDepositUntilRefund: (token: string) =>
    `The ${token} stays in your deposit account until the next automatic pass refunds it to your wallet account.`,
  fundsWillRefund: (token: string) =>
    `The ${token} will be refunded to your wallet account.`,
  fundsBeingRefunded: (token: string) =>
    `The ${token} is being refunded to your wallet account, minus the ledger fee.`,
  fundsInDex: "The tokens are in your DEX balance.",
  adviceRetry: "Mint again.",
  advicePool: "Choose another pool and mint again.",
  adviceTolerance: "Choose a lower tolerance.",
  adviceMax: "Raise the maximum or mint again.",
  mintRefused: (id: string, cause: string, outcome: string) =>
    `Mint #${id} was refused: ${cause}. Nothing was minted. ${outcome}`,

  depositRefunded: (cause: string, id: string) =>
    `The deposit into the pool failed: ${cause}. The payment was refunded, minus ledger fees (mint #${id}).`,
  depositRefunding: (cause: string, id: string) =>
    `The deposit into the pool failed: ${cause}. The payment is being returned and remains in your wallet balance in the meantime (mint #${id}).`,
  depositRefundFailed: (cause: string, id: string) =>
    `The deposit into the pool failed: ${cause}. The refund did not complete (mint #${id}). Keep this reference.`,
  unknownRefusal: (detail: string) => `The mint was refused: ${detail}.`,
  errPoolUnavailable: (message: string) =>
    `The pool cannot take the mint: ${message}.`,
  errFirstDepositBelowMinimum: (requested: string, minimum: string) =>
    `The first deposit of ${requested} is below the minimum of ${minimum}.`,
  errReserveConversionFailed: (message: string) =>
    `The reserve conversion failed: ${message}.`,
  errReserveConversionDeviation: (deviation: string, maximum: string) =>
    `The reserve conversion deviates ${deviation} % from the hourly average, above the maximum of ${maximum} %.`,
  errNoReceivingWallet: (token: string) =>
    `No receiving wallet is configured for ${token}.`,

  causePoolRatio: "the pool ratio changed during the deposit",
  causeSlippage: (percent: string) =>
    `slippage tolerance of ${percent} % exceeded: the pool price moved`,
  causeSlippageSwap:
    "slippage tolerance exceeded: the balancing swap would return less than the minimum",
  causeInvalidSlippage: "the slippage tolerance is above the maximum",
  causeCapReached: "the 1 TTTI-T cap is reached",
  causeRateMissing: (token: string) =>
    `no fresh ${token}/USD rate: the stored rate is missing or expired`,
  causeRateMissingPool: "a USD rate of the pool tokens is missing or expired",
  causeRateDisagree: (token: string) =>
    `the ${token}/USD rate is not confirmed by both Coinbase and CoinGecko within the limit`,
  causeDeadline: "the 5-minute mint deadline had passed",
  causeInsufficientBalance: (token: string) => `insufficient ${token} balance`,
  causeInsufficientInternal: "insufficient internal balance in the pools",
  causeInsufficientAllowance: (token: string) =>
    `the ${token} approval is too low`,
  causeUnknownPool: "the chosen pool does not exist",
  causeOtherPair: "the chosen pool is not a TTTI-T pool of the paid token",
  causePoolRemoving: "the removal of the pool is announced or in progress",
  causePoolRemoved: "the pool was removed",
  causeNoPool: (token: string) => `no TTTI-T/${token} pool exists`,
  causePoolBusy: "another operation on this pool is in progress",
  causePoolFilling: "the pool is still filling",
  causePoolShallow: "the pool has not enough liquidity for the balancing swap",
  causeBelowThreshold: "the pool depth is below the swap threshold",
  causeTerms: "the wallet conditions have not been accepted",
  causeInProgress: "another purchase or mint from this account is in progress",
  causeNoWallet: (token: string) =>
    `no receiving wallet is configured for ${token}`,
  causeAnonymous: "the caller is not signed in",
  causeSalesPaused: "minting is paused",
  causeDexPaused: "the pools are paused",
  causeMintEnded: "the mint is over",
  causeBelowMinimum: "the amount is below the minimum mint",
  causeTooManyDecimals: (max: string) =>
    `the amount has more than ${max} decimals`,
  causeInvalidAmount: "no valid TTTI-T amount fits this payment",
  causeMinimumsNotSet: "the pool minimums are not set",
  causeMaxPay: "the amount payable is above the maximum set from the preview",
  causeDirection: "the pool price moved away from 10,000 USD or passed it",
  causeBalanceSheet: "the balance check of the mint failed",
  causeReserveDeviation:
    "the reserve conversion deviates too far from the hourly average",
  causeReserveFailed: "the reserve conversion failed",
  causeLedger: (token: string, message: string) =>
    `${token} ledger error: ${message}`,

  historyTitle: "Refused or refunded mints",
  historyMint: (id: string) => `Mint #${id}`,
  historyStatusRefunded: "Refunded",
  historyStatusRefunding: "Refund in progress",
  historyStatusRefundFailed: "Refund failed",
};

export default en;
