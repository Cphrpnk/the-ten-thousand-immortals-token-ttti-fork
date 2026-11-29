import type en from "./en";

const paGuru: typeof en = {
  title: "ਗਾਰੰਟੀ ਦੇ ਬਦਲੇ TTTI ਸੌਂਪੋ",
  ruleSummary:
    "1 TTTI-T ਗਾਰੰਟੀ ਦੇ ਬਦਲੇ ਵੱਧ ਤੋਂ ਵੱਧ 10,000 USD ਵਿੱਚ ਸੌਂਪਿਆ ਜਾ ਸਕਦਾ ਹੈ। ਕੋਈ ਪ੍ਰੋਟੋਕੋਲ ਫੀਸ ਨਹੀਂ; ਲੈਜਰ ਫੀਸਾਂ ਭੁਗਤਾਨ ਕੀਤੀ ਰਕਮ ਵਿੱਚੋਂ ਕੱਟੀਆਂ ਜਾਂਦੀਆਂ ਹਨ।",
  rulePayout:
    "ਅਦਾ ਕੀਤੀ ਰਕਮ ਇਨ੍ਹਾਂ ਦੋਵਾਂ ਵਿੱਚੋਂ ਘੱਟ ਹੁੰਦੀ ਹੈ: 10,000 USD × x, ਅਤੇ ਰਿਜ਼ਰਵ ÷ ਕੰਟਰੈਕਟ ਤੋਂ ਬਾਹਰ ਚੱਲ ਰਹੇ TTTI-T × x, ਜਿੱਥੇ x ਗਾਰੰਟੀ ਦੇ ਬਦਲੇ ਸੌਂਪੇ ਗਏ TTTI-T ਹਨ।",
  rulePayment:
    "ਰਕਮ ਰਿਜ਼ਰਵ ਦੀ ਬਣਤਰ ਦੇ ਅਨੁਪਾਤ ਵਿੱਚ ICP, ckBTC, ckETH, ckUSDC ਅਤੇ ckUSDT ਵਿੱਚ ਅਦਾ ਕੀਤੀ ਜਾਂਦੀ ਹੈ। ਇੱਕ ਸੌਂਪਣਾ ਕੰਟਰੈਕਟ ਤੋਂ ਬਾਹਰ ਚੱਲ ਰਹੇ TTTI-T ਤੋਂ ਵੱਧ ਨਹੀਂ ਹੋ ਸਕਦਾ।",
  ruleAnyHolder:
    "ਗਾਰੰਟੀ ਰਿਜ਼ਰਵ ਸਾਰੇ ਧਾਰਕਾਂ ਲਈ ਸਾਂਝਾ ਹੈ। ਕੋਈ ਵੀ ਧਾਰਕ ਗਾਰੰਟੀ ਦੇ ਬਦਲੇ TTTI-T ਸੌਂਪ ਸਕਦਾ ਹੈ, ਉਹ ਵੀ ਜਿਸਨੇ ਕਦੇ ਮਿੰਟ ਨਹੀਂ ਕੀਤਾ।",
  ruleMintLock:
    "ਮਿੰਟ ਸਮੇਂ, TTTI-T ਦਾ ਇੱਕ ਬਦਲਦਾ ਹਿੱਸਾ m ਪੂਲ ਵਿੱਚ ਪਾਇਆ ਜਾਂਦਾ ਹੈ ਅਤੇ ਮਿੰਟ ਕਰਨ ਵਾਲੇ ਦੇ ਨਾਮ 'ਤੇ ਲਾਕ ਕੀਤਾ ਜਾਂਦਾ ਹੈ। ਰਿਲੇ ਇਸਨੂੰ ਵੱਧ ਤੋਂ ਵੱਧ 3 ਮਹੀਨਿਆਂ ਬਾਅਦ ਜਾਰੀ ਕਰਦਾ ਹੈ।",
  ruleMintChoice:
    "ਭੁਗਤਾਨ ਤੋਂ ਪਹਿਲਾਂ, ਮਿੰਟ ਕਰਨ ਵਾਲਾ ਬਾਕੀ ਹਿੱਸਾ (1 − m) ਪੂਲ ਵਿੱਚ ਪਾਉਣ (ਵਿਕਲਪ A) ਜਾਂ ਵਾਲੇਟ ਵਿੱਚ ਰੱਖਣ (ਵਿਕਲਪ B) ਦੀ ਚੋਣ ਕਰਦਾ ਹੈ।",
  ruleMintReserve:
    "ਚੋਣ ਜੋ ਵੀ ਹੋਵੇ, ਗਾਰੰਟੀ ਰਿਜ਼ਰਵ ਨੂੰ ਹਰ ਮਿੰਟ ਕੀਤੇ TTTI-T ਪਿੱਛੇ 10,000 USD ਮਿਲਦੇ ਹਨ। ਇਹ USD ਵਿੱਚ ਗਿਣੀ ਜਾਂਦੀ ਹੈ ਅਤੇ ਅਦਾ ਕੀਤੇ ਟੋਕਨ (ICP, ckBTC, ckETH, ckUSDC ਜਾਂ ckUSDT) ਵਿੱਚ ਬਿਨਾਂ ਤਬਦੀਲੀ ਦੇ ਰੱਖੀ ਜਾਂਦੀ ਹੈ।",
  redeemHeldNote:
    "ਰੱਖਿਆ ਹੋਇਆ ਕੋਈ ਵੀ TTTI-T ਗਾਰੰਟੀ ਰਿਜ਼ਰਵ ਤੋਂ ਵੱਧ ਤੋਂ ਵੱਧ 10,000 USD ਵਿੱਚ ਗਾਰੰਟੀ ਦੇ ਬਦਲੇ ਸੌਂਪਿਆ ਜਾ ਸਕਦਾ ਹੈ, ਵਿਕਲਪ B ਅਧੀਨ ਵਾਲੇਟ ਵਿੱਚ ਰੱਖਿਆ TTTI-T ਵੀ ਸ਼ਾਮਲ।",
  signInPrompt: "ਗਾਰੰਟੀ ਦੇ ਬਦਲੇ TTTI-T ਸੌਂਪਣ ਲਈ ਸਾਈਨ ਇਨ ਕਰੋ।",
  loadError: "ਤੁਹਾਡੇ ਸੌਂਪਣੇ ਲੋਡ ਨਹੀਂ ਹੋ ਸਕੇ।",
  retryButton: "ਮੁੜ ਕੋਸ਼ਿਸ਼ ਕਰੋ",
  reserveTitle: "ਰਿਜ਼ਰਵ",
  reserveLoading: "ਰਿਜ਼ਰਵ ਲੋਡ ਹੋ ਰਿਹਾ ਹੈ…",
  reserveLoadError: "ਰਿਜ਼ਰਵ ਲੋਡ ਨਹੀਂ ਹੋ ਸਕਿਆ।",
  reserveTotalLabel: "ਰਿਜ਼ਰਵ (USD)",
  reserveTokenLabel: (symbol: string) => `${symbol} ਵਿੱਚ ਰਿਜ਼ਰਵ`,
  circulationLabel: "ਕੰਟਰੈਕਟ ਤੋਂ ਬਾਹਰ ਚੱਲ ਰਹੇ TTTI-T",
  reservePerTtiLabel: "ਪ੍ਰਤੀ TTTI-T ਰਿਜ਼ਰਵ",
  reservePerTtttiNone: "ਕੋਈ TTTI-T ਚੱਲ ਨਹੀਂ ਰਿਹਾ",
  requiredLabel: "ਲੋੜੀਂਦਾ (10,000 USD × ਚਲਦੇ TTTI-T)",
  invariantLabel: "ਸਥਿਰ ਸ਼ਰਤ",
  invariantHolds: "ਰਿਜ਼ਰਵ ਲੋੜੀਂਦੀ ਰਕਮ ਦੇ ਬਰਾਬਰ ਜਾਂ ਵੱਧ ਹੈ",
  invariantBroken: "ਰਿਜ਼ਰਵ ਲੋੜੀਂਦੀ ਰਕਮ ਤੋਂ ਘੱਟ ਹੈ",
  shortfallLabel: "ਘਾਟ",
  shortfallNone: "ਕੋਈ ਨਹੀਂ",
  reserveRateMissing: (symbol: string) => `${symbol} ਲਈ ਕੋਈ ਦਰ ਨਹੀਂ`,
  redeemTitle: "ਗਾਰੰਟੀ ਦੇ ਬਦਲੇ TTTI ਸੌਂਪੋ",
  redeemIntro:
    "ਗਾਰੰਟੀ ਰਿਜ਼ਰਵ ਦੇ ਵਿਰੁੱਧ TTTI-T ਵਾਪਸ ਕਰੋ। ਪੂਰਵ-ਦਰਸ਼ਨ ਕੋਈ ਵੀ ਦਸਤਖਤ ਕਰਨ ਤੋਂ ਪਹਿਲਾਂ ਮਿਲਣ ਵਾਲੀ ਸਹੀ ਰਕਮ ਦਿਖਾਉਂਦਾ ਹੈ।",
  amountLabel: "ਸੌਂਪਣ ਲਈ TTTI-T",
  amountPlaceholder: "0.0",
  maxButton: "ਵੱਧ ਤੋਂ ਵੱਧ",
  amountInvalid: "ਸਿਫ਼ਰ ਤੋਂ ਵੱਡੀ ਰਕਮ ਦਰਜ ਕਰੋ।",
  redeemButton: "ਗਾਰੰਟੀ ਦੇ ਬਦਲੇ TTTI ਸੌਂਪੋ",
  redeemingButton: "ਸੌਂਪਿਆ ਜਾ ਰਿਹਾ ਹੈ…",
  previewTitle: "ਪੂਰਵ-ਦਰਸ਼ਨ",
  previewLoading: "ਗਣਨਾ ਹੋ ਰਹੀ ਹੈ…",
  previewCap: "10,000 USD × x",
  previewReserveShare: "ਰਿਜ਼ਰਵ ÷ ਕੰਟਰੈਕਟ ਤੋਂ ਬਾਹਰ ਚਲਤ ਮਾਤਰਾ × x",
  previewPaidIn: (symbol: string) => `${symbol} ਵਿੱਚ ਭੁਗਤਾਨ`,
  previewCirculation: "ਕੰਟਰੈਕਟ ਤੋਂ ਬਾਹਰ ਚੱਲ ਰਹੇ TTTI-T",
  previewNet: "ਤੁਹਾਨੂੰ ਮਿਲੇਗਾ (ਦੋਵਾਂ ਵਿੱਚੋਂ ਘੱਟ)",
  previewUsdNote: "USD ਮੁੱਲ ਇਸ ਪੂਰਵ-ਦਰਸ਼ਨ ਦੀ ਦਰ ਵਰਤਦੇ ਹਨ।",
  previewLedgerFeeNote:
    "ਕੋਈ ਪ੍ਰੋਟੋਕੋਲ ਫੀਸ ਨਹੀਂ; ਲੈਜਰ ਫੀਸਾਂ ਭੁਗਤਾਨ ਕੀਤੀ ਰਕਮ ਵਿੱਚੋਂ ਕੱਟੀਆਂ ਜਾਂਦੀਆਂ ਹਨ।",
  returnedTttiNote:
    "ਵਾਪਸ ਕੀਤੇ TTTI-T ਕੰਟਰੈਕਟ ਕੋਲ ਰਹਿੰਦੇ ਹਨ ਅਤੇ ਕੰਟਰੈਕਟ ਤੋਂ ਬਾਹਰ ਦੀ ਚਲਤ ਮਾਤਰਾ ਤੋਂ ਨਿਕਲ ਜਾਂਦੇ ਹਨ। ਕੁਝ ਵੀ ਸਾੜਿਆ ਨਹੀਂ ਜਾਂਦਾ।",
  allowanceTitle: "TTTI-T ਮਨਜ਼ੂਰੀ",
  allowanceExplain: (amount: string, fee: string, net: string) =>
    `TTTI-T ਵਾਪਸ ਕਰਨ ਲਈ ਸਿਰਫ਼ ਵਾਪਸ ਕੀਤੀ ਰਕਮ ਦੀ ICRC-2 ਮਨਜ਼ੂਰੀ ਲੋੜੀਂਦੀ ਹੈ: ${amount}. TTTI-T ਲੈਜਰ ਫੀਸ (${fee}) ਇਸ ਰਕਮ ਵਿੱਚੋਂ ਲਈ ਜਾਂਦੀ ਹੈ; ਭੁਗਤਾਨ ਲਈ ${net} ਗਿਣਿਆ ਜਾਂਦਾ ਹੈ।`,
  allowanceCurrent: (allowance: string) => `ਮੌਜੂਦਾ ਮਨਜ਼ੂਰੀ: ${allowance}`,
  allowanceOk: "ਮੌਜੂਦਾ ਮਨਜ਼ੂਰੀ ਇਸ ਸੌਂਪਣੇ ਨੂੰ ਕਵਰ ਕਰਦੀ ਹੈ।",
  allowanceMissing: "ਮੌਜੂਦਾ ਮਨਜ਼ੂਰੀ ਕਾਫ਼ੀ ਨਹੀਂ ਹੈ। ਇਹ ਸੌਂਪਣੇ ਤੋਂ ਪਹਿਲਾਂ ਮੰਗੀ ਜਾਂਦੀ ਹੈ।",
  approvingButton: "ਮਨਜ਼ੂਰ ਹੋ ਰਿਹਾ ਹੈ…",
  allowanceExpiryNote:
    "ਮਨਜ਼ੂਰੀ ਦੀ ਹਮੇਸ਼ਾ ਮਿਆਦ ਹੁੰਦੀ ਹੈ। ਪੁਸ਼ਟੀ ਕਰਨ ਤੋਂ ਪਹਿਲਾਂ ਵਾਲੇਟ ਵਿੱਚ ਰਕਮ ਅਤੇ ਤਾਰੀਖ਼ ਦੀ ਜਾਂਚ ਕਰੋ।",
  historyTitle: "ਮੇਰੇ ਸੌਂਪਣੇ",
  historyEmpty: "ਅਜੇ ਕੋਈ ਸੌਂਪਣਾ ਨਹੀਂ।",
  statusCompleted: "ਪੂਰਾ ਹੋਇਆ",
  statusInProgress: "ਜਾਰੀ ਹੈ",
  statusNeedsReview: "ਜਾਂਚ ਲਈ",
  statusFailed: "ਅਸਫਲ",
  historyReturned: "ਵਾਪਸ ਕੀਤੇ TTTI-T",
  historyNet: "ਪ੍ਰਾਪਤ",
  historyPullBlock: "TTTI-T ਬਲਾਕ",
  historyPayoutBlock: "ਭੁਗਤਾਨ ਬਲਾਕ",
  resultCompleted: (net: string) => `ਪੂਰਾ ਹੋਇਆ। ਤੁਹਾਨੂੰ ${net} ਮਿਲਿਆ।`,
  resultInProgress: "ਭੁਗਤਾਨ ਜਾਰੀ ਹੈ। ਪੂਰਾ ਹੋਣ 'ਤੇ ਇਹ ਹੇਠਾਂ ਸੂਚੀ ਵਿੱਚ ਦਿਖਾਈ ਦੇਵੇਗਾ।",
  resultNeedsReview:
    "ਭੁਗਤਾਨ ਦੀ ਜਾਂਚ ਲੋੜੀਂਦੀ ਹੈ। ਇਹ ਆਪਣੀ ਸਥਿਤੀ ਸਮੇਤ ਹੇਠਾਂ ਸੂਚੀ ਵਿੱਚ ਰਹਿੰਦਾ ਹੈ।",
  resultFailed: "ਭੁਗਤਾਨ ਪੂਰਾ ਨਹੀਂ ਹੋਇਆ।",
  errAnonymous: "ਗਾਰੰਟੀ ਦੇ ਬਦਲੇ TTTI-T ਸੌਂਪਣ ਲਈ ਸਾਈਨ ਇਨ ਕਰੋ।",
  errSalesPaused: "ਸੌਂਪਣੇ ਰੋਕੇ ਗਏ ਹਨ।",
  errAmountTooSmall: "ਰਕਮ ਇੰਨੀ ਛੋਟੀ ਹੈ ਕਿ ਅਦਾ ਨਹੀਂ ਕੀਤੀ ਜਾ ਸਕਦੀ। ਸੌਂਪਣਾ ਸੰਭਵ ਨਹੀਂ।",
  errAmountExceedsCirculation: (requested: string, circulation: string) =>
    `ਰਕਮ ${requested} ਕੰਟਰੈਕਟ ਤੋਂ ਬਾਹਰ ਚੱਲ ਰਹੇ TTTI-T ${circulation} ਤੋਂ ਵੱਧ ਹੈ।`,
  errReserveEmpty: "ਰਿਜ਼ਰਵ ਖਾਲੀ ਹੈ। ਸੌਂਪਣਾ ਸੰਭਵ ਨਹੀਂ।",
  errRateUnavailable: (symbol: string) =>
    `ਇਸ ਸਮੇਂ ${symbol} ਲਈ ਕੋਈ ਦਰ ਉਪਲਬਧ ਨਹੀਂ। ਬਾਅਦ ਵਿੱਚ ਕੋਸ਼ਿਸ਼ ਕਰੋ।`,
  errRateNotFresh: (symbol: string, detail: string) =>
    `ਸੌਂਪਣੇ ਤੋਂ ਠੀਕ ਪਹਿਲਾਂ ${symbol} ਲਈ ਤਾਜ਼ਾ ਦਰ ਨਹੀਂ ਪੜ੍ਹੀ ਜਾ ਸਕੀ। ਕੁਝ ਵੀ ਨਹੀਂ ਲਿਆ ਗਿਆ। ਕੁਝ ਸਕਿੰਟਾਂ ਬਾਅਦ ਦੁਬਾਰਾ ਕੋਸ਼ਿਸ਼ ਕਰੋ। ਵੇਰਵੇ: ${detail}`,
  errPayoutBelowLedgerFees: (parts: string) =>
    `ਭੁਗਤਾਨ ਦਾ ਹਰ ਹਿੱਸਾ ਆਪਣੀ ਲੈਜਰ ਫੀਸ ਦੇ ਬਰਾਬਰ ਜਾਂ ਘੱਟ ਹੈ (${parts}); ਕੁਝ ਨਹੀਂ ਮਿਲੇਗਾ। ਵੱਡੀ ਰਕਮ ਦਰਜ ਕਰੋ।`,
  leftAsideItem: (amount: string, fee: string) => `${amount} (ਲੈਜਰ ਫੀਸ ${fee})`,
  previewTttiFee: "TTTI-T ਲੈਜਰ ਫੀਸ, ਰਕਮ ਵਿੱਚੋਂ ਲਈ ਗਈ",
  previewTttiNet: "ਭੁਗਤਾਨ ਲਈ ਗਿਣੇ ਗਏ TTTI-T",
  previewGross: "ਕੁੱਲ",
  previewFee: "ਲੈਜਰ ਫੀਸ",
  previewReceived: "ਸ਼ੁੱਧ ਪ੍ਰਾਪਤ",
  previewNetTotal: "ਲੈਜਰ ਫੀਸਾਂ ਤੋਂ ਬਾਅਦ ਤੁਹਾਨੂੰ ਮਿਲਦਾ ਹੈ",
  previewMinimum: "ਘੱਟੋ-ਘੱਟ ਪ੍ਰਾਪਤ",
  previewMinimumTolerance: "(0.5% ਸਹਿਣਸ਼ੀਲਤਾ)",
  previewLeftAside: (symbol: string) => `ਪਾਸੇ ਰੱਖਿਆ ${symbol}`,
  leftAsideNote: "ਆਪਣੀ ਲੈਜਰ ਫੀਸ ਪੂਰੀ ਕਰਨ ਲਈ ਬਹੁਤ ਛੋਟਾ; ਭੁਗਤਾਨ ਨਹੀਂ ਕੀਤਾ ਜਾਂਦਾ।",
  resultLeftAside: (parts: string) =>
    `ਭੁਗਤਾਨ ਨਹੀਂ ਹੋਇਆ, ਲੈਜਰ ਫੀਸ ਪੂਰੀ ਕਰਨ ਲਈ ਬਹੁਤ ਛੋਟਾ: ${parts}।`,
  errTttiBalance: (balance: string, required: string) =>
    `TTTI-T ਬਕਾਇਆ ${balance} ਹੈ; ${required} ਲੋੜੀਂਦਾ ਹੈ।`,
  errAllowance: (allowance: string, required: string) =>
    `TTTI-T ਮਨਜ਼ੂਰੀ ${allowance} ਹੈ; ${required} ਲੋੜੀਂਦੀ ਹੈ।`,
  errSlippage: (payout: string, expected: string) =>
    `ਮਿਲਣ ਵਾਲੀ ਰਕਮ ${payout} ਹੋਵੇਗੀ, ਜੋ ਪੂਰਵ-ਦਰਸ਼ਨ ਵਿੱਚ ਦਿਖਾਈ ${expected} ਤੋਂ ਘੱਟ ਹੈ। ਪੂਰਵ-ਦਰਸ਼ਨ ਤਾਜ਼ਾ ਕਰੋ ਅਤੇ ਮੁੜ ਕੋਸ਼ਿਸ਼ ਕਰੋ।`,
  errRedemptionInProgress: "ਇੱਕ ਸੌਂਪਣਾ ਪਹਿਲਾਂ ਹੀ ਜਾਰੀ ਹੈ।",
  errNothingToConvert: "ਇਸ ਕਾਰਵਾਈ ਲਈ ਬਦਲਣ ਲਈ ਕੁਝ ਨਹੀਂ ਹੈ।",
  errConversionFailed: (detail: string) => `ਤਬਦੀਲੀ ਅਸਫਲ ਰਹੀ: ${detail}`,
  errPullFailed: (detail: string) => `TTTI-T ਲਏ ਨਹੀਂ ਜਾ ਸਕੇ: ${detail}`,
  errCallFailed: (detail: string) => `ਬੇਨਤੀ ਅਸਫਲ ਰਹੀ: ${detail}`,
  errReserveLiquidityLent: (liquid: string, payout: string) =>
    `ਇਸ ਵੇਲੇ ਰਿਜ਼ਰਵ ਦਾ ਕੁਝ ਹਿੱਸਾ ਉਧਾਰ ਦਿੱਤਾ ਹੋਇਆ ਹੈ: ਇਸ ਦਾ ਤਰਲ ਹਿੱਸਾ (${liquid}) ਇਸ ਸੌਂਪਣ (${payout}) ਨੂੰ ਪੂਰਾ ਨਹੀਂ ਕਰਦਾ। ਕੁਝ ਵੀ ਨਹੀਂ ਹਿੱਲਿਆ; ਛੋਟੀ ਰਕਮ ਨਾਲ ਜਾਂ ਕਰਜ਼ੇ ਵਾਪਸ ਹੋਣ ਤੋਂ ਬਾਅਦ ਦੁਬਾਰਾ ਕੋਸ਼ਿਸ਼ ਕਰੋ।`,
  errInvalidAmount: "ਵੈਧ ਰਕਮ ਦਰਜ ਕਰੋ।",
  errAcknowledgementRequired:
    "ਗਾਰੰਟੀ ਦੇ ਬਦਲੇ TTTI-T ਸੌਂਪਣ ਤੋਂ ਪਹਿਲਾਂ ਵਾਲੇਟ ਦੀਆਂ ਸ਼ਰਤਾਂ ਮੰਨਣੀਆਂ ਲਾਜ਼ਮੀ ਹਨ। ਮਨਜ਼ੂਰੀ ਵਾਲਾ ਪੜਾਅ ਖੋਲ੍ਹੋ, ਸ਼ਰਤਾਂ ਮੰਨੋ ਅਤੇ ਫਿਰ ਮੁੜ ਕੋਸ਼ਿਸ਼ ਕਰੋ।",
  acceptanceChecking: "ਵਾਲੇਟ ਦੀਆਂ ਸ਼ਰਤਾਂ ਦੀ ਜਾਂਚ ਹੋ ਰਹੀ ਹੈ…",
  acceptanceMissing:
    "ਇਸ ਖਾਤੇ ਲਈ ਵਾਲੇਟ ਦੀਆਂ ਸ਼ਰਤਾਂ ਮੰਨੀਆਂ ਨਹੀਂ ਗਈਆਂ। ਗਾਰੰਟੀ ਦੇ ਬਦਲੇ TTTI-T ਸੌਂਪਣ ਤੋਂ ਪਹਿਲਾਂ ਇਹ ਮੰਨਣੀਆਂ ਲਾਜ਼ਮੀ ਹਨ।",
  openAcceptanceButton: "ਵਾਲਿਟ ਦੀਆਂ ਸ਼ਰਤਾਂ ਵੇਖੋ ਅਤੇ ਮਨਜ਼ੂਰ ਕਰੋ",
  percentShare: "ਗਾਰੰਟੀ ਦੇ ਬਦਲੇ ਸੌਂਪਣਯੋਗ ਰਕਮ ਦਾ ਹਿੱਸਾ",
  percentComputedOn:
    "ਗਾਰੰਟੀ ਦੇ ਬਦਲੇ ਸੌਂਪਣਯੋਗ ਰਕਮ ਉੱਤੇ ਗਿਣਿਆ: ਰੱਖੇ TTTI-T ਅਤੇ ਕੰਟਰੈਕਟ ਤੋਂ ਬਾਹਰ ਚੱਲ ਰਹੇ TTTI-T ਵਿੱਚੋਂ ਘੱਟ।",
  balanceNone: "ਇਸ ਵਾਲਿਟ ਵਿੱਚ ਗਾਰੰਟੀ ਦੇ ਬਦਲੇ ਸੌਂਪਣ ਲਈ ਕੋਈ TTTI-T ਨਹੀਂ ਹੈ।",
  heldLabel: "ਰੱਖੇ TTTI-T",
  limitedByBalance: (held: string, max: string) =>
    `ਰੱਖੇ TTTI-T (${held}) ਰਕਮ ਨੂੰ ${max} ਤੱਕ ਸੀਮਤ ਕਰਦੇ ਹਨ।`,
  limitedByCirculation: (circulation: string, max: string) =>
    `ਕੰਟਰੈਕਟ ਤੋਂ ਬਾਹਰ ਚੱਲ ਰਹੇ TTTI-T (${circulation}) ਰਕਮ ਨੂੰ ${max} ਤੱਕ ਸੀਮਤ ਕਰਦੇ ਹਨ।`,
  confirmTitle: "ਸੌਂਪਣੇ ਦੀ ਪੁਸ਼ਟੀ ਕਰੋ",
  confirmIntro:
    "ਤੁਸੀਂ ਕੰਟਰੈਕਟ ਲਈ TTTI-T ਦੀ ICRC-2 ਮਨਜ਼ੂਰੀ ਉੱਤੇ ਦਸਤਖ਼ਤ ਕਰਦੇ ਹੋ; ਫਿਰ ਕੰਟਰੈਕਟ TTTI-T ਲੈਂਦਾ ਹੈ ਅਤੇ ਦਿਖਾਈ ਗਈ ਰਕਮ ਰਿਜ਼ਰਵ ਦੇ ਟੋਕਨਾਂ (ICP, ckBTC, ckETH, ckUSDC ਅਤੇ ckUSDT) ਵਿੱਚ ਅਦਾ ਕਰਦਾ ਹੈ।",
  confirmExpiry: "ਮਨਜ਼ੂਰੀ 15 ਮਿੰਟ ਵਿੱਚ ਖ਼ਤਮ ਹੋ ਜਾਂਦੀ ਹੈ।",
  closeButton: "ਬੰਦ ਕਰੋ",
  cancelButton: "ਰੱਦ ਕਰੋ",
  resultTitle: "ਨਤੀਜਾ",
  coverageStatusTitle: "ਰਿਜ਼ਰਵ ਦੀ ਸਥਿਤੀ",
  coverageIndexLabel: "ਕਵਰੇਜ ਸੂਚਕ",
  coverageIndexNone: "ਕੰਟਰੈਕਟ ਤੋਂ ਬਾਹਰ ਕੋਈ TTTI-T ਚੱਲ ਨਹੀਂ ਰਿਹਾ",
  bookValueLabel: "ਦਾਖ਼ਲਾ ਦਰਾਂ 'ਤੇ ਬੁੱਕ ਮੁੱਲ",
  marketValueLabel: "ਮੌਜੂਦਾ ਬਾਜ਼ਾਰ ਮੁੱਲ",
  redemptionValueLabel: "ਪ੍ਰਤੀ TTTI-T ਵਾਪਸੀ ਮੁੱਲ",
  redemptionValueNone: "ਕੰਟਰੈਕਟ ਤੋਂ ਬਾਹਰ ਕੋਈ TTTI-T ਚੱਲ ਨਹੀਂ ਰਿਹਾ",
  coverageExplain:
    "ਕਵਰੇਜ ਸੂਚਕ ਰਿਜ਼ਰਵ ਦੇ ਟੋਕਨਾਂ ਦਾ ਉਸ ਔਸਤ ਦਰ 'ਤੇ ਮੁੱਲ ਹੈ ਜਿਸ 'ਤੇ ਉਹ ਰਿਜ਼ਰਵ ਵਿੱਚ ਦਾਖ਼ਲ ਹੋਏ, 10,000 USD × ਕੰਟਰੈਕਟ ਤੋਂ ਬਾਹਰ ਚੱਲ ਰਹੇ TTTI-T ਨਾਲ ਭਾਗ ਕੀਤਾ। ਮੌਜੂਦਾ ਬਾਜ਼ਾਰ ਮੁੱਲ ਇਸ ਘੰਟੇ ਦੀਆਂ ਦਰਾਂ ਵਰਤਦਾ ਹੈ।",
  coverageExplainEntryRate:
    "ਹਰ ਟੋਕਨ ਦੀ ਔਸਤ ਦਾਖ਼ਲਾ ਦਰ ਰਿਜ਼ਰਵ ਵਿੱਚ ਹਰ ਦਾਖ਼ਲੇ (ਮਿੰਟ, ਨਿਲਾਮੀ ਨਿਪਟਾਰਾ, ਟੌਪ-ਅੱਪ) 'ਤੇ ਅੱਪਡੇਟ ਹੁੰਦੀ ਹੈ। ਇਹ ਕਦੇ ਵੀ ਕਿਸੇ ਸੌਂਪਣ ਦੀ ਅਦਾਇਗੀ ਜਾਂ ਮੁਲਾਂਕਣ ਲਈ ਨਹੀਂ ਵਰਤੀ ਜਾਂਦੀ।",
  coverageExplainRedemption:
    "ਪ੍ਰਤੀ TTTI-T ਵਾਪਸੀ ਮੁੱਲ 10,000 USD ਅਤੇ ਰਿਜ਼ਰਵ ਦੇ ਮੌਜੂਦਾ ਬਾਜ਼ਾਰ ਮੁੱਲ ਨੂੰ ਕੰਟਰੈਕਟ ਤੋਂ ਬਾਹਰ ਚੱਲ ਰਹੇ TTTI-T ਨਾਲ ਭਾਗ ਕਰਨ ਵਿੱਚੋਂ ਘੱਟ ਵਾਲਾ ਹੈ।",
  gapNoticeValue: (value: string, gap: string) =>
    `ਪ੍ਰਤੀ TTTI-T ਵਾਪਸੀ ਮੁੱਲ: ${value}, 10,000 USD ਤੋਂ ${gap} ਘੱਟ।`,
  gapNoticeTokens:
    "ਰਿਜ਼ਰਵ ਵਿੱਚ ਆਉਣ ਤੋਂ ਬਾਅਦ ਰਿਜ਼ਰਵ ਟੋਕਨਾਂ ਦੀ ਗਿਰਾਵਟ (ਔਸਤ ਦਾਖਲਾ ਦਰ → ਮੌਜੂਦਾ ਦਰ):",
  gapNoticeToken: (symbol: string, entry: string, now: string, drop: string) =>
    `${symbol}: ${entry} → ${now}, −${drop}`,
  gapNoticeCause:
    "ਇਹ ਫ਼ਰਕ ਰਿਜ਼ਰਵ ਟੋਕਨਾਂ (BTC, ICP…) ਦੀ ਗਿਰਾਵਟ ਕਾਰਨ ਹੈ। ਪ੍ਰਤੀ TTTI-T ਪੂਰੇ 10,000 USD 'ਤੇ ਵਾਪਸੀ ਲਈ ਪਹਿਲਾਂ ਉਨ੍ਹਾਂ ਦੀ ਕੀਮਤ ਮੁੜ ਵਧਣੀ ਚਾਹੀਦੀ ਹੈ।",
};

export default paGuru;
