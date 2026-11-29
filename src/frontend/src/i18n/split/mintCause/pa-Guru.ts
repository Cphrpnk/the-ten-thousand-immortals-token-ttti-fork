import type en from "./en";

const paGuru: typeof en = {
  notRecorded: "ਕਾਰਨ ਦਰਜ ਨਹੀਂ ਹੈ",
  withOutcome: (cause: string, outcome: string) => `${cause}। ${outcome}`,
  sentence: (cause: string) => `${cause}।`,
  causeLine: (cause: string) => `ਕਾਰਨ: ${cause}`,

  fundsNothingTaken: "ਕੁਝ ਵੀ ਨਹੀਂ ਲਿਆ ਗਿਆ।",
  fundsRefunded: (token: string) => `${token} ਤੁਹਾਡੇ ਖਾਤੇ ਵਿੱਚ ਵਾਪਸ ਕਰ ਦਿੱਤਾ ਗਿਆ।`,
  fundsRefunding: (token: string) =>
    `${token} ਦੀ ਵਾਪਸੀ ਜਾਰੀ ਹੈ; ਇਹ ਨਿਪਟਣ ਤੱਕ ਦੁਬਾਰਾ ਭੇਜੀ ਜਾਂਦੀ ਹੈ।`,
  fundsRefundFailed: (token: string) =>
    `ਵਾਪਸੀ ਅਸਫਲ ਰਹੀ; ${token} ਤੁਹਾਡੇ DEX ਬਕਾਏ ਵਿੱਚ ਹੈ ਅਤੇ ਉੱਥੋਂ ਕਢਵਾਇਆ ਜਾ ਸਕਦਾ ਹੈ।`,
  fundsInDeposit: (token: string) => `${token} ਤੁਹਾਡੇ ਜਮ੍ਹਾਂ ਖਾਤੇ ਵਿੱਚ ਰਹਿੰਦਾ ਹੈ।`,
  fundsInDepositUntilRefund: (token: string) =>
    `${token} ਤੁਹਾਡੇ ਜਮ੍ਹਾਂ ਖਾਤੇ ਵਿੱਚ ਰਹਿੰਦਾ ਹੈ ਜਦੋਂ ਤੱਕ ਅਗਲਾ ਆਟੋਮੈਟਿਕ ਦੌਰ ਇਸਨੂੰ ਤੁਹਾਡੇ ਵਾਲਿਟ ਵਿੱਚ ਵਾਪਸ ਨਹੀਂ ਕਰਦਾ।`,
  fundsWillRefund: (token: string) =>
    `${token} ਤੁਹਾਡੇ ਵਾਲਿਟ ਵਿੱਚ ਵਾਪਸ ਕੀਤਾ ਜਾਵੇਗਾ।`,
  fundsBeingRefunded: (token: string) =>
    `${token} ਲੈਜਰ ਫੀਸ ਘਟਾ ਕੇ ਤੁਹਾਡੇ ਵਾਲਿਟ ਵਿੱਚ ਵਾਪਸ ਕੀਤਾ ਜਾ ਰਿਹਾ ਹੈ।`,
  fundsInDex: "ਟੋਕਨ ਤੁਹਾਡੇ DEX ਬਕਾਏ ਵਿੱਚ ਹਨ।",
  adviceRetry: "ਦੁਬਾਰਾ ਮਿੰਟ ਕਰੋ।",
  advicePool: "ਕੋਈ ਹੋਰ ਪੂਲ ਚੁਣੋ ਅਤੇ ਦੁਬਾਰਾ ਮਿੰਟ ਕਰੋ।",
  adviceTolerance: "ਘੱਟ ਸਹਿਣਸ਼ੀਲਤਾ ਚੁਣੋ।",
  adviceMax: "ਵੱਧ ਤੋਂ ਵੱਧ ਸੀਮਾ ਵਧਾਓ ਜਾਂ ਦੁਬਾਰਾ ਮਿੰਟ ਕਰੋ।",
  mintRefused: (id: string, cause: string, outcome: string) =>
    `ਮਿੰਟ #${id} ਰੱਦ ਕੀਤਾ ਗਿਆ: ${cause}। ਕੁਝ ਵੀ ਮਿੰਟ ਨਹੀਂ ਹੋਇਆ। ${outcome}`,

  depositRefunded: (cause: string, id: string) =>
    `ਪੂਲ ਵਿੱਚ ਜਮ੍ਹਾਂ ਅਸਫਲ ਰਹੀ: ${cause}। ਅਦਾਇਗੀ ਲੈਜਰ ਫੀਸਾਂ ਘਟਾ ਕੇ ਵਾਪਸ ਕਰ ਦਿੱਤੀ ਗਈ (ਮਿੰਟ #${id})।`,
  depositRefunding: (cause: string, id: string) =>
    `ਪੂਲ ਵਿੱਚ ਜਮ੍ਹਾਂ ਅਸਫਲ ਰਹੀ: ${cause}। ਅਦਾਇਗੀ ਵਾਪਸ ਕੀਤੀ ਜਾ ਰਹੀ ਹੈ ਅਤੇ ਇਸ ਦੌਰਾਨ ਤੁਹਾਡੇ ਵਾਲਿਟ ਬਕਾਏ ਵਿੱਚ ਰਹਿੰਦੀ ਹੈ (ਮਿੰਟ #${id})।`,
  depositRefundFailed: (cause: string, id: string) =>
    `ਪੂਲ ਵਿੱਚ ਜਮ੍ਹਾਂ ਅਸਫਲ ਰਹੀ: ${cause}। ਵਾਪਸੀ ਪੂਰੀ ਨਹੀਂ ਹੋਈ (ਮਿੰਟ #${id})। ਇਹ ਹਵਾਲਾ ਸੰਭਾਲ ਕੇ ਰੱਖੋ।`,
  unknownRefusal: (detail: string) => `ਮਿੰਟ ਰੱਦ ਕਰ ਦਿੱਤਾ ਗਿਆ: ${detail}।`,
  errPoolUnavailable: (message: string) =>
    `ਪੂਲ ਮਿੰਟ ਸਵੀਕਾਰ ਨਹੀਂ ਕਰ ਸਕਦਾ: ${message}।`,
  errFirstDepositBelowMinimum: (requested: string, minimum: string) =>
    `${requested} ਦੀ ਪਹਿਲੀ ਜਮ੍ਹਾਂ ${minimum} ਦੀ ਘੱਟੋ-ਘੱਟ ਸੀਮਾ ਤੋਂ ਘੱਟ ਹੈ।`,
  errReserveConversionFailed: (message: string) =>
    `ਰਿਜ਼ਰਵ ਦੀ ਤਬਦੀਲੀ ਅਸਫਲ ਰਹੀ: ${message}।`,
  errReserveConversionDeviation: (deviation: string, maximum: string) =>
    `ਰਿਜ਼ਰਵ ਦੀ ਤਬਦੀਲੀ ਘੰਟੇ ਦੀ ਔਸਤ ਤੋਂ ${deviation} % ਵੱਖ ਹੈ, ${maximum} % ਦੀ ਵੱਧ ਤੋਂ ਵੱਧ ਸੀਮਾ ਤੋਂ ਉੱਪਰ।`,
  errNoReceivingWallet: (token: string) =>
    `${token} ਲਈ ਕੋਈ ਪ੍ਰਾਪਤੀ ਵਾਲਿਟ ਸੈੱਟ ਨਹੀਂ ਹੈ।`,

  causePoolRatio: "ਜਮ੍ਹਾਂ ਦੌਰਾਨ ਪੂਲ ਦਾ ਅਨੁਪਾਤ ਬਦਲ ਗਿਆ",
  causeSlippage: (percent: string) =>
    `${percent} % ਦੀ ਸਲਿੱਪੇਜ ਸਹਿਣਸ਼ੀਲਤਾ ਪਾਰ ਹੋ ਗਈ: ਪੂਲ ਦੀ ਕੀਮਤ ਬਦਲ ਗਈ`,
  causeSlippageSwap: "ਸਲਿੱਪੇਜ ਸਹਿਣਸ਼ੀਲਤਾ ਪਾਰ ਹੋ ਗਈ: ਸੰਤੁਲਨ ਸਵੈਪ ਘੱਟੋ-ਘੱਟ ਤੋਂ ਘੱਟ ਵਾਪਸ ਕਰੇਗਾ",
  causeInvalidSlippage: "ਸਲਿੱਪੇਜ ਸਹਿਣਸ਼ੀਲਤਾ ਵੱਧ ਤੋਂ ਵੱਧ ਸੀਮਾ ਤੋਂ ਉੱਪਰ ਹੈ",
  causeCapReached: "1 TTTI-T ਦੀ ਸੀਮਾ ਪੂਰੀ ਹੋ ਗਈ ਹੈ",
  causeRateMissing: (token: string) =>
    `ਕੋਈ ਤਾਜ਼ਾ ${token}/USD ਦਰ ਨਹੀਂ: ਸੰਭਾਲੀ ਦਰ ਗੁੰਮ ਹੈ ਜਾਂ ਮਿਆਦ ਪੁੱਗ ਚੁੱਕੀ ਹੈ`,
  causeRateMissingPool: "ਪੂਲ ਦੇ ਟੋਕਨਾਂ ਦੀ ਕੋਈ USD ਦਰ ਗੁੰਮ ਹੈ ਜਾਂ ਮਿਆਦ ਪੁੱਗ ਚੁੱਕੀ ਹੈ",
  causeRateDisagree: (token: string) =>
    `${token}/USD ਦਰ ਦੀ ਸੀਮਾ ਅੰਦਰ Coinbase ਅਤੇ CoinGecko ਦੋਵਾਂ ਵੱਲੋਂ ਪੁਸ਼ਟੀ ਨਹੀਂ ਹੋਈ`,
  causeDeadline: "ਮਿੰਟ ਦੀ 5 ਮਿੰਟ ਦੀ ਸਮਾਂ-ਸੀਮਾ ਲੰਘ ਚੁੱਕੀ ਸੀ",
  causeInsufficientBalance: (token: string) => `${token} ਬਕਾਇਆ ਨਾਕਾਫ਼ੀ ਹੈ`,
  causeInsufficientInternal: "ਪੂਲਾਂ ਵਿੱਚ ਅੰਦਰੂਨੀ ਬਕਾਇਆ ਨਾਕਾਫ਼ੀ ਹੈ",
  causeInsufficientAllowance: (token: string) => `${token} ਦੀ ਮਨਜ਼ੂਰੀ ਬਹੁਤ ਘੱਟ ਹੈ`,
  causeUnknownPool: "ਚੁਣਿਆ ਪੂਲ ਮੌਜੂਦ ਨਹੀਂ ਹੈ",
  causeOtherPair: "ਚੁਣਿਆ ਪੂਲ ਅਦਾ ਕੀਤੇ ਟੋਕਨ ਦਾ TTTI-T ਪੂਲ ਨਹੀਂ ਹੈ",
  causePoolRemoving: "ਪੂਲ ਨੂੰ ਹਟਾਉਣ ਦਾ ਐਲਾਨ ਹੋ ਚੁੱਕਾ ਹੈ ਜਾਂ ਇਹ ਜਾਰੀ ਹੈ",
  causePoolRemoved: "ਪੂਲ ਹਟਾ ਦਿੱਤਾ ਗਿਆ",
  causeNoPool: (token: string) => `ਕੋਈ TTTI-T/${token} ਪੂਲ ਮੌਜੂਦ ਨਹੀਂ ਹੈ`,
  causePoolBusy: "ਇਸ ਪੂਲ 'ਤੇ ਕੋਈ ਹੋਰ ਕਾਰਵਾਈ ਜਾਰੀ ਹੈ",
  causePoolFilling: "ਪੂਲ ਅਜੇ ਭਰਿਆ ਜਾ ਰਿਹਾ ਹੈ",
  causePoolShallow: "ਪੂਲ ਵਿੱਚ ਸੰਤੁਲਨ ਸਵੈਪ ਲਈ ਕਾਫ਼ੀ ਤਰਲਤਾ ਨਹੀਂ ਹੈ",
  causeBelowThreshold: "ਪੂਲ ਦੀ ਡੂੰਘਾਈ ਸਵੈਪ ਸੀਮਾ ਤੋਂ ਘੱਟ ਹੈ",
  causeTerms: "ਵਾਲਿਟ ਦੀਆਂ ਸ਼ਰਤਾਂ ਸਵੀਕਾਰ ਨਹੀਂ ਕੀਤੀਆਂ ਗਈਆਂ",
  causeInProgress: "ਇਸ ਖਾਤੇ ਦੀ ਕੋਈ ਹੋਰ ਖਰੀਦ ਜਾਂ ਮਿੰਟ ਜਾਰੀ ਹੈ",
  causeNoWallet: (token: string) => `${token} ਲਈ ਕੋਈ ਪ੍ਰਾਪਤੀ ਵਾਲਿਟ ਸੈੱਟ ਨਹੀਂ ਹੈ`,
  causeAnonymous: "ਕਾਲ ਕਰਨ ਵਾਲਾ ਸਾਈਨ ਇਨ ਨਹੀਂ ਹੈ",
  causeSalesPaused: "ਮਿੰਟ ਰੋਕਿਆ ਹੋਇਆ ਹੈ",
  causeDexPaused: "ਪੂਲ ਰੋਕੇ ਹੋਏ ਹਨ",
  causeMintEnded: "ਮਿੰਟ ਖ਼ਤਮ ਹੋ ਗਿਆ ਹੈ",
  causeBelowMinimum: "ਰਕਮ ਘੱਟੋ-ਘੱਟ ਮਿੰਟ ਤੋਂ ਘੱਟ ਹੈ",
  causeTooManyDecimals: (max: string) => `ਰਕਮ ਵਿੱਚ ${max} ਤੋਂ ਵੱਧ ਦਸ਼ਮਲਵ ਅੰਕ ਹਨ`,
  causeInvalidAmount: "ਇਸ ਅਦਾਇਗੀ ਨਾਲ ਮੇਲ ਖਾਂਦੀ ਕੋਈ ਯੋਗ TTTI-T ਮਾਤਰਾ ਨਹੀਂ ਹੈ",
  causeMinimumsNotSet: "ਪੂਲ ਦੀਆਂ ਘੱਟੋ-ਘੱਟ ਸੀਮਾਵਾਂ ਸੈੱਟ ਨਹੀਂ ਹਨ",
  causeMaxPay: "ਅਦਾ ਕਰਨ ਵਾਲੀ ਰਕਮ ਪੂਰਵਦਰਸ਼ਨ ਤੋਂ ਤੈਅ ਵੱਧ ਤੋਂ ਵੱਧ ਸੀਮਾ ਤੋਂ ਉੱਪਰ ਹੈ",
  causeDirection: "ਪੂਲ ਦੀ ਕੀਮਤ 10,000 USD ਤੋਂ ਦੂਰ ਹੋ ਗਈ ਜਾਂ ਉਸ ਤੋਂ ਪਾਰ ਹੋ ਗਈ",
  causeBalanceSheet: "ਮਿੰਟ ਦੀ ਬਕਾਇਆ ਜਾਂਚ ਅਸਫਲ ਰਹੀ",
  causeReserveDeviation: "ਰਿਜ਼ਰਵ ਦੀ ਤਬਦੀਲੀ ਘੰਟੇ ਦੀ ਔਸਤ ਤੋਂ ਬਹੁਤ ਵੱਖ ਹੈ",
  causeReserveFailed: "ਰਿਜ਼ਰਵ ਦੀ ਤਬਦੀਲੀ ਅਸਫਲ ਰਹੀ",
  causeLedger: (token: string, message: string) =>
    `${token} ਲੈਜਰ ਗਲਤੀ: ${message}`,

  historyTitle: "ਰੱਦ ਕੀਤੇ ਜਾਂ ਵਾਪਸ ਕੀਤੇ ਮਿੰਟ",
  historyMint: (id: string) => `ਮਿੰਟ #${id}`,
  historyStatusRefunded: "ਵਾਪਸ ਕੀਤਾ ਗਿਆ",
  historyStatusRefunding: "ਵਾਪਸੀ ਜਾਰੀ ਹੈ",
  historyStatusRefundFailed: "ਵਾਪਸੀ ਅਸਫਲ",
};

export default paGuru;
