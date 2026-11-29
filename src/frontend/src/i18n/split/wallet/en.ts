const en = {
  // Page
  title: "Wallet",
  intro: "Connect your wallet, review balances and send or receive tokens.",
  activeIdentity: "Active Identity",
  connectedWith: (source: string) => `Connected with ${source}`,
  noWalletYet: "No wallet connected yet",
  account: "Account",
  notConnected: "Not connected",
  copy: "Copy",
  signOutIi: "Sign out of II",
  connectIi: "Connect Internet Identity",
  disconnectPlug: "Disconnect Plug",
  disconnectWallet: (name: string) => `Disconnect ${name}`,
  toastWalletDisconnected: (name: string) => `${name} disconnected`,
  connectPlug: "Connect Plug",
  plugNotDetected:
    "Plug extension not detected. Install Plug to connect a browser wallet.",
  balances: "Balances",
  tokensUnavailable: "Token list unavailable. The ledgers did not respond.",
  retry: "Retry",
  noTokens: "No tokens are available for this wallet yet.",
  toastAccountCopiedClipboard: "Account copied to clipboard",
  toastCopyFailed: "Unable to copy the account",
  toastPlugConnected: "Plug wallet connected",
  toastPlugConnectFailed: "Unable to connect Plug",
  toastPlugDisconnected: "Plug wallet disconnected",
  toastIiSignedOut: "Signed out of Internet Identity",
  // Token balance card
  refreshBalance: (symbol: string) => `Refresh ${symbol} balance`,
  connectToViewBalance: "Connect a wallet to view this balance.",
  balanceUnavailable: "Balance unavailable. The ledger did not respond.",
  // Send panel
  send: "Send",
  sending: "Sending…",
  sendDescription: "Send tokens from your connected wallet.",
  token: "Token",
  selectToken: "Select a token",
  recipientPrincipal: "Recipient (principal or ICRC-1 account)",
  amount: "Amount",
  fee: "Fee:",
  balanceSuffix: (amount: string, symbol: string) =>
    ` · Balance: ${amount} ${symbol}`,
  sendConnectHint:
    "Sign in with Internet Identity or connect OISY, NFID Wallet or Plug to send tokens.",
  errConnectWallet: "Connect a wallet before sending.",
  errSelectToken: "Select a token to send.",
  errRecipient:
    "Enter a valid principal or ICRC-1 account (principal-checksum.subaccount).",
  errAmount: (symbol: string) => `Enter a valid ${symbol} amount.`,
  errInsufficient: (symbol: string, have: string, need: string) =>
    `Insufficient ${symbol} balance. You have ${have} ${symbol} but need ${need} ${symbol} including the fee.`,
  errTransferFailed: "The transfer could not be completed.",
  errBadFee: "The ledger rejected the fee. Refresh and try again.",
  errInsufficientFunds: "Insufficient balance for this transfer.",
  errTooOld: "The transfer expired. Please try again.",
  errCreatedInFuture: "The transfer timestamp is invalid. Please try again.",
  errDuplicate: "This transfer was already submitted.",
  errTemporarilyUnavailable:
    "The ledger is temporarily unavailable. Try again shortly.",
  errGeneric: "The ledger rejected the transfer.",
  sentSuccess: (amount: string, symbol: string, to: string) =>
    `Sent ${amount} ${symbol} to ${to}.`,
  toastSent: (symbol: string) => `Sent ${symbol}`,
  // Receive panel
  receive: "Receive",
  receiveDescription: "Share your account to receive tokens.",
  receiveConnectHint: "Connect a wallet to view your account.",
  copied: "Copied",
  copyAccount: "Copy account",
  receivingTo: (symbol: string) => `Receiving ${symbol} to this account.`,
  toastAccountCopied: "Account copied",
  // BTC → ckBTC panel
  btcFact: (minDeposit: string, confirmations: string) =>
    `Minimum deposit ${minDeposit} · ${confirmations} Bitcoin confirmations · ckBTC arrive in your wallet, no app fee, no TTTI-T created.`,
  btcCreditedTo: (wallet: string) =>
    `ckBTC from this address are credited to ${wallet}.`,
  btcWalletBalance: (wallet: string) => `${wallet} ckBTC balance`,
  btcSignatureEachCheck: (wallet: string) =>
    `${wallet} asks for a signature on each check.`,
  btcBalanceUnavailable: "Unavailable",
  btcAddressLabel: "Your Bitcoin address",
  btcGetAddress: "Get my Bitcoin address",
  // Delivery address reminder
  deliveryTitle: "No delivery address saved",
  deliveryBody: (symbol: string) =>
    `Optionally add the Principal ID that should receive your ${symbol} tokens later. You can change it any time.`,
  deliveryAdd: "Add delivery address",
  // Purchase history
  historyTitle: "Purchase history",
  historyDate: "Date",
  historyStatus: "Status",
  historyPaidToken: "Paid token",
  historyPaid: "Quantity paid (fee included)",
  historyFee: "Fee",
  historyNet: "Net amount exchanged (fee excluded)",
  historyReceived: "TTTI-T received",
  historyRatioTttiPerPaid: "TTTI-T per 1 paid token",
  historyRatioPaidPerTtti: "Paid token per 1 TTTI-T",
  historyStatusCompleted: "Completed",
  historyStatusFailed: "Failed",
  historyStatusRefunded: "Refunded",
  historyStatusRefundFailed: "Refund failed",
  historyStatusRefundReview: "Refund under review",
  historyShowDetails: "Show details",
  historyHideDetails: "Hide details",
  historyRecipient: "Recipient address",
  historyPaymentBlock: "Payment block",
  historyMintBlock: "Mint block",
  historyUnavailable: "Unavailable",
  historyEmpty: "No purchases yet.",
  historyLoading: "Loading purchase history…",
  historyError: "Purchase history unavailable. The canister did not respond.",
  // Summary, token list and history (OISY-like layout)
  totalValue: "Total value",
  swap: "Swap",
  tokens: "Tokens",
  priceHourlyAverage: "Consolidated price",
  refreshPrice: "Refresh the consolidated TTTI-T price",
  totalNote:
    "TTTI-T is valued at the consolidated price (hourly average), re-read when you refresh it. Tokens without a USD rate are not counted.",
  reserveLink: "Cede TTTI-T against the guarantee",
  tttiUnvalued:
    "The consolidated price is unavailable, so TTTI-T is not valued.",
  historyButton: "History",
  buy: "Buy",
  advancedTransfer: "Advanced transfer",
  toastBuyCopied: "Address copied — paste it in Onramper",
  tokenActions: (symbol: string) => `${symbol} actions`,
  tokenHistoryTitle: (symbol: string) => `${symbol} history`,
  walletHistoryTitle: "History",
  movementsTitle: "TTTI-T movements",
  movementSent: "Sent",
  movementReceived: "Received",
  movementMinted: "Minted",
  movementApproval: "Approval",
  movementFrom: "From",
  movementTo: "To",
  movementsEmpty: "No TTTI-T movements yet.",
  movementsLoading: "Loading TTTI-T movements…",
  movementsError: "TTTI-T movements unavailable. The ledger did not respond.",
  movementsConnect: "Connect a wallet to view TTTI-T movements.",
  pagePrevious: "Previous",
  pageNext: "Next",
  pageNumber: (page: string) => `Page ${page}`,
  purchasesNeedIi: "Purchase history is available with Internet Identity.",
  purchasesPaidWith: (symbol: string) => `Purchases paid with ${symbol}`,
  accountOnDashboard: (symbol: string) =>
    `Your ${symbol} account on the ICP Dashboard`,
  // ICRC-1 recipient account (Send panel)
  errRecipientPrincipal: "The principal in the address is not valid.",
  errRecipientChecksumFormat:
    "The checksum must be 7 base32 characters between the principal and the dot.",
  errRecipientChecksum:
    "The address checksum does not match. Check the address. Nothing was sent.",
  errRecipientHex:
    "The sub-account after the dot may contain only hexadecimal characters (0-9, a-f).",
  errRecipientHexCase:
    "Write the sub-account after the dot in lowercase hexadecimal.",
  errRecipientHexLength:
    "The sub-account is longer than 32 bytes (64 hexadecimal characters).",
  errRecipientLeadingZeros:
    "Non-canonical address: the sub-account after the dot starts with zeros. Remove the leading zeros.",
  errRecipientZeroSub:
    "Non-canonical address: an all-zero sub-account is written as the plain principal.",
  errSubaccountField:
    "The sub-account field accepts up to 64 hexadecimal characters (0-9, a-f).",
  errSubaccountConflict:
    "The address and the sub-account field give different sub-accounts. Clear one of them.",
  subaccountLabel: "Sub-account (hex)",
  subaccountOptional: "(optional)",
  subaccountHint:
    "Up to 32 bytes (64 hexadecimal characters), left-padded with zeros. Used when the recipient is a plain principal.",
  recipientPreviewTitle: "The transfer goes to",
  recipientOwner: "Owner",
  recipientSubaccount: "Sub-account",
  recipientDefaultSub: "default",
  appAccountCustody: (symbol: string) => `DEX custody · ${symbol}`,
  appAccountPool: (id: string) => `DEX pool #${id}`,
  appAccountUserDeposit: (user: string) => `DEX deposit account of ${user}`,
  appAccountRequest: "DEX pair-request deposits",
  appAccountProtocolFees: "DEX protocol fees",
  appAccountInjection: "Permanent liquidity injection",
  appAccountMintFee: "Mint fee account",
  appAccountCyclesReserve: "Cycles reserve",
  appAccountFeeCollector: "TTTI-T transfer fee collector",
  appAccountContract: "TTTI contract (mint address)",
  appAccountOther: "TTTI contract account",
  feeModeLabel: "Transfer fee",
  feeIncluded: "Fees included",
  feeOnTop: "Fees on top",
  feeIncludedHint:
    "The fee is taken from the typed amount: the recipient receives the amount minus the fee.",
  feeOnTopHint:
    "The fee is added to the typed amount: the recipient receives the typed amount.",
  summaryTyped: "Amount typed",
  summaryFee: "Ledger fee",
  summaryReceived: "Recipient receives",
  summaryTotal: "Total debited",
  errAmountBelowFee: (fee: string, symbol: string) =>
    `With fees included, the amount must be greater than the ledger fee (${fee} ${symbol}).`,
};

export default en;
