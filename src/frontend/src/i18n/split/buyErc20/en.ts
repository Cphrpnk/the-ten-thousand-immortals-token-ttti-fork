const en = {
  optionSymbol: "USDT/USDC/ETH",
  optionHint: "via Ethereum",
  pathTitle: "Deposit USDT, USDC or ETH from Ethereum",
  introPurchase: (ttti: string) =>
    `Send USDT, USDC or ETH from Ethereum to the helper contract with your personal deposit subaccount. The deposit becomes ckUSDT, ckUSDC or ckETH on ICP, then you mint ${ttti} with the Mint button.`,
  introWallet:
    "Send USDT, USDC or ETH from Ethereum to the helper contract with your personal wallet subaccount. The deposit becomes ckUSDT, ckUSDC or ckETH and is credited to your wallet.",
  pickToken: "Token to deposit",
  instructionsTitle: "Deposit instructions",
  helperContract: "Helper contract address (Ethereum)",
  destinationPrincipal: "Destination principal (ICP)",
  principalBytes32: "Destination principal, 32-byte form",
  subaccountHex: "Deposit subaccount (hex)",
  subaccountBytes32: "Deposit subaccount, 32-byte form",
  tokenContract: (symbol: string) => `${symbol} token contract (Ethereum)`,
  copyAria: (label: string, value: string) => `Copy ${label}: ${value}`,
  copied: "Copied",
  clickToCopy: "Click a value to copy it.",
  copiedToast: (label: string) => `${label} copied`,
  copyFailedToast: "Could not copy. Select the value and copy it by hand.",
  helperMissing: "The helper contract address is not available yet.",
  infoLoading: "Loading the deposit instructions…",
  infoLoadFailed: "The deposit instructions could not be loaded.",
  retry: "Try again",
  noteSteps:
    "Use these values as the destination when you call the helper contract's deposit function.",
  noteFee: "The Ethereum transaction fee is paid in ETH by you.",
  noteMinimum: (amount: string) =>
    `Minimum deposit: ${amount}. A smaller deposit is not converted.`,
  noteRisk:
    "Sending any other token, or ETH, to the contract is at your own risk and may not be recoverable.",
  nativeEthNote:
    "ETH is native and has no token contract. Send it through the helper contract's deposit function for ETH, using the values above.",
  nativeEthRisk:
    "Sending ETH to the helper contract by a plain transfer is not credited and may not be recoverable. Sending any other token is at your own risk.",
  flowPurchase: (ck: string, ttti: string) => `${ck} → ${ttti} (purchase)`,
  flowWallet: (ck: string, from: string) => `${from} → ${ck} (wallet)`,
  progressAria: "Ethereum deposit progress",
  stepDetected: "Ethereum transaction detected",
  stepConfirmations: "Waiting for confirmations",
  stepReceived: (ck: string) => `${ck} received`,
  stepMinting: (ttti: string) => `Minting ${ttti}`,
  finalDelivered: "Delivered",
  finalRefunded: "Refunded",
  finalWallet: (ck: string) => `${ck} credited to your wallet`,
  keepPageOpen: "Keep this page open until your deposit is detected.",
  noDepositYet: "No deposit detected yet.",
  waitingNewTransfer: "Waiting for a new transfer.",
  lastChecked: (time: string) => `Last checked: ${time}`,
  notYet: "not yet",
  check: "Check now",
  checking: "Checking…",
  depositNumber: (n: string) => `Deposit ${n}`,
  depositFinished: (n: string, stage: string) => `Deposit ${n}: ${stage}`,
  waitForNew: "Wait for a new deposit",
  earlierDeposits: "Earlier deposits",
  otherDeposits: "Other deposits",
  detectedOn: (time: string) => `Detected: ${time}`,
  amountPaid: "Deposited",
  amountFee: "Fee",
  amountNet: "Net",
  amountReceived: (ttti: string) => `${ttti} received`,
  amountRefunded: "Refunded",
  ethTransaction: "Ethereum transaction",
  viewOnEtherscan: "View on Etherscan",
  icpTransaction: (ck: string) => `${ck} ledger transaction`,
  errValueTooSmall: (min: string) =>
    `The deposit is below the minimum of ${min} and was not converted.`,
  errMinterUnavailable:
    "The Ethereum minter is unavailable. The next check tries again.",
  errTokenNotSupported: "This token is not supported by the minter.",
  errReceivingWalletNotConfigured:
    "The receiving wallet is not configured. Nothing was minted.",
  errRefundFailed: "The automatic refund failed.",
  errUnrecoverable: (message: string | undefined) =>
    message ? `The deposit failed: ${message}` : "The deposit failed.",
  errOther: (message: string | undefined) =>
    message ? `Error: ${message}` : "An error occurred.",
  conversionCauseLine: (cause: string) => `Cause: ${cause}`,
  heldNote: (amount: string) =>
    `${amount} is held by the contract until you press Mint.`,
  refundedTitle: (amount: string) => `Refunded: ${amount}`,
  refundedDetail:
    "The mint was refused and the deposit was returned. Nothing was minted.",
  refundLedgerFee: (fee: string) =>
    `ICP ledger fee deducted from the refund: ${fee}.`,
  refundConvertBack: (ck: string, eth: string) =>
    `The refund is paid in ${ck} on ICP. Converting ${ck} back to Ethereum ${eth} is done by you.`,
  refundCause: (cause: string) => `Cause: ${cause}`,
  refundTxLabel: (ck: string) => `${ck} refund transaction`,
  refundSending: "The refund is being sent.",
  refundRetrying: "The refund transfer failed and is retried automatically.",
  refundFailed: (amount: string) =>
    `The automatic refund of ${amount} failed. The amount stays recorded for review.`,
  failMinterUnavailable:
    "The Ethereum minter is unavailable. Try again in a moment.",
  failTokenNotSupported: "This token is not supported.",
  failAnonymous: "Sign in to use the Ethereum deposit.",
  failPurchaseInProgress:
    "A purchase is already in progress. Try again when it ends.",
  failAckRequired: "Accept the wallet terms first.",
  requestFailed: "The request failed. Nothing was taken.",
  errorTitle: "Ethereum deposit",
  convertFailedTitle: "The mint was refused",
  convertNothingTaken: "No funds moved.",
  convertDelivered: (amount: string) => `Delivered: ${amount}`,
  convertRefunded: (amount: string) => `Refunded: ${amount}`,
  convertStillHeld: (amount: string) => `Still held by the contract: ${amount}`,
  convertNothing: "Nothing to mint from this deposit.",
  converting: (ck: string) => `Converting held ${ck}…`,
  tokenFormNote: (ck: string) =>
    `This balance is minted from the ${ck} payment form, which opens when you click Mint.`,
  historyTitle: (token: string) => `Ethereum deposits (${token})`,
  pendingStatus: "An Ethereum deposit is in progress.",
  waitingStatus: "An Ethereum deposit address is active.",
  pendingLink: "Open the deposit",
  waitingLink: "Open the deposit",
  walletTitle: "Deposit USDT, USDC or ETH from Ethereum",
  walletFact: (min: string) =>
    `The Ethereum transaction fee is paid in ETH by you. Minimum deposit: ${min}.`,
  walletCredited: (name: string) =>
    `The tokens are credited to your ${name} account.`,
  walletBalance: (name: string) => `${name} balance`,
  balanceUnavailable: "unavailable",
  signatureNote: (name: string) =>
    `${name} asks you to approve each check. Use Check now when you want one.`,
  alertDeliveredTitle: "Ethereum deposit delivered",
  alertDeliveredText: (amount: string) => `You received ${amount}.`,
  alertRefundedTitle: "Ethereum deposit refunded",
  alertRefundedText: (amount: string) => `${amount} was returned to you.`,
  alertViewHistory: "View history",
  alertViewDeposit: "View deposit",
  // Native ETH and ckETH
  pickerNative: "native",
  pickerErc20: "ERC-20",
  tokenTitle: (eth: string) => `Deposit ${eth} from Ethereum`,
  nativeEthSteps:
    "Call the helper contract's deposit function for ETH with the principal and subaccount values above, and send the amount as the value of the transaction.",
  nativeEthNoApproval: "No token approval is needed for ETH.",
  nativeEthMainnet: "Only ETH sent on Ethereum mainnet is credited.",
  ckEthLedgerFee: (fee: string) => `ckETH ledger transfer fee: ${fee}.`,
  ethRateTitle: "ETH/USD rate",
  ethRateValue: (rate: string) => `1 ETH = ${rate}`,
  ethRateMissing:
    "The ETH/USD rate is missing or has expired. USD equivalents are shown as a dash.",
  refundNativeEth:
    "An ETH deposit is refunded as ckETH on ICP, minus the ckETH ledger fee.",
  ckEthWalletNote: (fee: string) =>
    `ckETH is the ICP ledger token backed 1:1 by ETH. It has 18 decimals and a transfer fee of ${fee}.`,
  ckEthReceiveNote:
    "To receive ETH from Ethereum as ckETH, use the Ethereum deposit.",
  ckEthOpenDeposit: "Deposit ETH from Ethereum",
  // Ethereum wallet (MetaMask) signing
  ethPanelTitle: "Sign the deposit with your Ethereum wallet",
  ethPanelIntro:
    "Optional. MetaMask only signs the Ethereum deposit. Your sign-in, identity and principal do not change. The copy values below stay available.",
  ethConnectButton: "Connect my Ethereum wallet",
  ethConnecting: "Connecting…",
  ethConnectedLabel: "Connected Ethereum address",
  ethNetworkLabel: "Network",
  ethNetworkMainnet: "Ethereum mainnet",
  ethNetworkUnknown: (id: string) => `Chain ${id}`,
  ethDisconnect: "Disconnect",
  ethWrongNetwork: (network: string) =>
    `MetaMask is on ${network}. Ethereum mainnet is required for this deposit.`,
  ethSwitchNetwork: "Switch to Ethereum mainnet",
  ethSwitching: "Switching…",
  ethNoWallet:
    "MetaMask was not detected in this browser. Install it, then reload this page.",
  ethInstallLink: "Get MetaMask",
  ethConnectRefused:
    "The connection request was refused in MetaMask. Nothing changed.",
  ethRequestPending:
    "A MetaMask request is already open. Open MetaMask to answer it.",
  ethConnectFailed: (detail: string | undefined) =>
    detail
      ? `The wallet could not be connected: ${detail}`
      : "The wallet could not be connected.",
  ethAmountLabel: (symbol: string) => `Amount to deposit (${symbol})`,
  ethAmountHint: "Use . or , as the decimal separator.",
  ethAmountInvalid: "Enter a valid amount greater than zero.",
  ethBelowMinimum: (min: string) =>
    `The amount is below the minimum deposit of ${min}.`,
  ethBalanceLoading: "Reading the wallet balance…",
  ethBalanceUnavailable: "The wallet balance could not be read.",
  ethBalanceLine: (amount: string) => `Wallet balance: ${amount}`,
  ethBalanceCovers: "The balance covers this amount.",
  ethInsufficient: (balance: string) =>
    `Insufficient balance. The wallet holds ${balance}.`,
  ethGasNote:
    "You pay the Ethereum gas fee in ETH. MetaMask asks you to confirm each step.",
  ethSendNative: (symbol: string) => `Deposit ${symbol} with MetaMask`,
  ethSendErc20: (symbol: string) =>
    `Approve and deposit ${symbol} with MetaMask`,
  ethSending: "Waiting for MetaMask…",
  ethStepsAria: "Deposit steps",
  ethStepReset: (symbol: string) => `Reset the previous ${symbol} allowance`,
  ethStepApprove: (symbol: string) =>
    `Approve ${symbol} for the helper contract`,
  ethStepDeposit: "Send the deposit to the helper contract",
  ethStepPending: "Waiting",
  ethStepActive: "Confirm in MetaMask",
  ethStepConfirming: "Waiting for the Ethereum confirmation",
  ethStepDone: "Done",
  ethStepSkipped: "Skipped: the existing allowance covers the amount",
  ethStepFailed: "Failed",
  ethSentTitle: "Deposit transaction sent",
  ethSentTracking:
    "The deposit tracking below picks it up once Ethereum finalizes the transaction.",
  ethTxHash: "Ethereum transaction hash",
  ethApprovalHash: "Approval transaction hash",
  ethNewDeposit: "Prepare another deposit",
  ethTxRejected: "The transaction was rejected in MetaMask. Nothing was sent.",
  ethTxFailed: (detail: string | undefined) =>
    detail ? `The transaction failed: ${detail}` : "The transaction failed.",
  ethTxReverted:
    "Ethereum reverted the transaction. Check it on Etherscan before trying again.",
  ethTxInsufficientGas:
    "The wallet does not hold enough ETH for the amount and the gas fee.",
  ethTxTimeout:
    "The confirmation takes longer than expected. Check the transaction on Etherscan, then try again.",
  ethContractInvalid:
    "The helper contract address in the deposit instructions is not valid. Nothing was sent.",
};

export default en;
