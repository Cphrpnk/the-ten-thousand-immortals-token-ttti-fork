import type en from "./en";

const ptBR: typeof en = {
  title: "Ceder TTTI contra a garantia",
  ruleSummary:
    "1 TTTI-T é cedido contra a garantia por no máximo 10.000 USD. Sem taxa do protocolo; as taxas do ledger são descontadas do valor pago.",
  rulePayout:
    "O valor pago é o menor entre 10.000 USD × x e a reserva dividida pelos TTTI-T em circulação fora do contrato × x, em que x são os TTTI-T cedidos.",
  rulePayment:
    "É pago em ICP, ckBTC, ckETH, ckUSDC e ckUSDT, na proporção da composição da reserva. Uma cessão não pode exceder os TTTI-T em circulação fora do contrato.",
  ruleAnyHolder:
    "A reserva de garantia é comum a todos os detentores. Qualquer detentor pode ceder TTTI-T contra a garantia, inclusive quem nunca fez mint.",
  ruleMintLock:
    "No mint, uma parte variável m dos TTTI-T é colocada no pool e bloqueada em nome de quem faz o mint. O revezamento a libera após 3 meses, no máximo.",
  ruleMintChoice:
    "Antes de pagar, quem faz o mint escolhe colocar o restante (1 − m) no pool (opção A) ou mantê-lo na carteira (opção B).",
  ruleMintReserve:
    "A reserva de garantia recebe 10.000 USD por TTTI-T mintado, qualquer que seja a escolha. É calculada em USD e mantida no token pago (ICP, ckBTC, ckETH, ckUSDC ou ckUSDT), sem conversão.",
  redeemHeldNote:
    "Qualquer TTTI-T mantido pode ser cedido contra a garantia por até 10.000 USD da reserva de garantia, inclusive o TTTI-T mantido na carteira na opção B.",
  signInPrompt: "Entre para ceder TTTI-T contra a garantia.",
  loadError: "Não foi possível carregar suas cessões.",
  retryButton: "Tentar novamente",
  reserveTitle: "Reserva",
  reserveLoading: "Carregando a reserva…",
  reserveLoadError: "Não foi possível carregar a reserva.",
  reserveTotalLabel: "Reserva (USD)",
  reserveTokenLabel: (symbol: string) => `Reserva em ${symbol}`,
  circulationLabel: "TTTI-T em circulação fora do contrato",
  reservePerTtiLabel: "Reserva por TTTI-T",
  reservePerTtttiNone: "Nenhum TTTI-T em circulação",
  requiredLabel: "Exigido (10.000 USD × circulação)",
  invariantLabel: "Invariante",
  invariantHolds: "Reserva pelo menos igual ao valor exigido",
  invariantBroken: "Reserva abaixo do valor exigido",
  shortfallLabel: "Déficit",
  shortfallNone: "Nenhum",
  reserveRateMissing: (symbol: string) => `sem taxa para ${symbol}`,
  redeemTitle: "Ceder TTTI contra a garantia",
  redeemIntro:
    "Devolva TTTI-T contra a reserva de garantia. A prévia mostra o valor exato recebido antes de qualquer assinatura.",
  amountLabel: "TTTI-T a ceder",
  amountPlaceholder: "0,0",
  maxButton: "Máx.",
  amountInvalid: "Informe um valor maior que zero.",
  redeemButton: "Ceder TTTI contra a garantia",
  redeemingButton: "Cedendo…",
  previewTitle: "Prévia",
  previewLoading: "Calculando…",
  previewCap: "10.000 USD × x",
  previewReserveShare: "Reserva ÷ circulação fora do contrato × x",
  previewPaidIn: (symbol: string) => `Pago em ${symbol}`,
  previewCirculation: "TTTI-T em circulação fora do contrato",
  previewNet: "Você recebe (o menor dos dois)",
  previewUsdNote: "Os valores em USD usam as taxas desta prévia.",
  previewLedgerFeeNote:
    "Sem taxa do protocolo; as taxas do ledger são descontadas do valor pago.",
  returnedTttiNote:
    "Os TTTI-T devolvidos ficam com o contrato e saem da circulação fora do contrato. Nada é queimado.",
  allowanceTitle: "Aprovação de TTTI-T",
  allowanceExplain: (amount: string, fee: string, net: string) =>
    `Devolver TTTI-T exige uma aprovação ICRC-2 somente do valor devolvido: ${amount}. A taxa do ledger do TTTI-T (${fee}) é tirada desse valor; ${net} conta para o pagamento.`,
  allowanceCurrent: (allowance: string) => `Aprovação atual: ${allowance}`,
  allowanceOk: "A aprovação atual cobre esta cessão.",
  allowanceMissing:
    "A aprovação atual não é suficiente. Ela é solicitada antes da cessão.",
  approvingButton: "Aprovando…",
  allowanceExpiryNote:
    "Uma aprovação sempre tem validade. Confira o valor e a data na sua carteira antes de confirmar.",
  historyTitle: "Minhas cessões",
  historyEmpty: "Nenhuma cessão ainda.",
  statusCompleted: "Concluído",
  statusInProgress: "Em andamento",
  statusNeedsReview: "A verificar",
  statusFailed: "Falhou",
  historyReturned: "TTTI-T devolvidos",
  historyNet: "Recebido",
  historyPullBlock: "Bloco TTTI-T",
  historyPayoutBlock: "Bloco do pagamento",
  resultCompleted: (net: string) => `Concluído. Você recebeu ${net}.`,
  resultInProgress:
    "O pagamento está em andamento. Ele aparece na lista abaixo quando concluído.",
  resultNeedsReview:
    "O pagamento precisa ser verificado. Ele permanece na lista abaixo com seu status.",
  resultFailed: "O pagamento não foi concluído.",
  errAnonymous: "Entre para ceder TTTI-T contra a garantia.",
  errSalesPaused: "As cessões estão pausadas.",
  errAmountTooSmall:
    "O valor é pequeno demais para ser pago. A cessão não é possível.",
  errAmountExceedsCirculation: (requested: string, circulation: string) =>
    `O valor ${requested} excede os TTTI-T em circulação fora do contrato: ${circulation}.`,
  errReserveEmpty: "A reserva está vazia. A cessão não é possível.",
  errRateUnavailable: (symbol: string) =>
    `Nenhuma taxa disponível para ${symbol} no momento. Tente novamente mais tarde.`,
  errRateNotFresh: (symbol: string, detail: string) =>
    `Não foi possível ler uma taxa atualizada de ${symbol} logo antes da cessão. Nada foi cobrado. Tente novamente em alguns segundos. Detalhes: ${detail}`,
  errPayoutBelowLedgerFees: (parts: string) =>
    `Cada parte do pagamento é igual ou inferior à sua taxa do ledger (${parts}); nada seria recebido. Informe um valor maior.`,
  leftAsideItem: (amount: string, fee: string) =>
    `${amount} (taxa do ledger ${fee})`,
  previewTttiFee: "Taxa do ledger do TTTI-T, tirada do valor",
  previewTttiNet: "TTTI-T contados para o pagamento",
  previewGross: "Bruto",
  previewFee: "Taxa do ledger",
  previewReceived: "Líquido recebido",
  previewNetTotal: "Você recebe após as taxas do ledger",
  previewMinimum: "Mínimo recebido",
  previewMinimumTolerance: "(tolerância de 0,5%)",
  previewLeftAside: (symbol: string) => `${symbol} deixado de lado`,
  leftAsideNote: "Pequeno demais para cobrir sua taxa do ledger; não é pago.",
  resultLeftAside: (parts: string) =>
    `Não pago, pequeno demais para cobrir a taxa do ledger: ${parts}.`,
  errTttiBalance: (balance: string, required: string) =>
    `O saldo de TTTI-T é ${balance}; são necessários ${required}.`,
  errAllowance: (allowance: string, required: string) =>
    `A aprovação de TTTI-T é ${allowance}; são necessários ${required}.`,
  errSlippage: (payout: string, expected: string) =>
    `O valor recebido seria ${payout}, inferior aos ${expected} mostrados na prévia. Atualize a prévia e tente novamente.`,
  errRedemptionInProgress: "Já há uma cessão em andamento.",
  errNothingToConvert: "Não há nada a converter para esta operação.",
  errConversionFailed: (detail: string) => `A conversão falhou: ${detail}`,
  errPullFailed: (detail: string) =>
    `Não foi possível coletar os TTTI-T: ${detail}`,
  errCallFailed: (detail: string) => `A solicitação falhou: ${detail}`,
  errReserveLiquidityLent: (liquid: string, payout: string) =>
    `Parte da reserva está emprestada agora: sua parte líquida (${liquid}) não cobre esta cessão (${payout}). Nada foi movido; tente um valor menor, ou mais tarde, à medida que os empréstimos forem pagos.`,
  errInvalidAmount: "Informe um valor válido.",
  errAcknowledgementRequired:
    "Os termos da carteira precisam ser aceitos antes de ceder TTTI-T contra a garantia. Abra a etapa de aceite, aceite os termos e ceda novamente.",
  acceptanceChecking: "Verificando os termos da carteira…",
  acceptanceMissing:
    "Os termos da carteira não foram aceitos para esta conta. Eles precisam ser aceitos antes de ceder TTTI-T contra a garantia.",
  openAcceptanceButton: "Revisar e aceitar os termos da carteira",
  percentShare: "Parte do valor cedível",
  percentComputedOn:
    "Calculado sobre o valor cedível: o menor entre os TTTI-T mantidos e os TTTI-T em circulação fora do contrato.",
  balanceNone: "Esta carteira não tem TTTI-T cedíveis.",
  heldLabel: "TTTI-T mantidos",
  limitedByBalance: (held: string, max: string) =>
    `Os TTTI-T mantidos (${held}) limitam o valor a ${max}.`,
  limitedByCirculation: (circulation: string, max: string) =>
    `Os TTTI-T em circulação fora do contrato (${circulation}) limitam o valor a ${max}.`,
  confirmTitle: "Confirmar cessão",
  confirmIntro:
    "Você assina uma aprovação ICRC-2 de TTTI-T para o contrato. Em seguida, o contrato coleta os TTTI-T e paga o valor mostrado, nos tokens da reserva (ICP, ckBTC, ckETH, ckUSDC e ckUSDT).",
  confirmExpiry: "A aprovação expira em 15 minutos.",
  closeButton: "Fechar",
  cancelButton: "Cancelar",
  resultTitle: "Resultado",
  coverageStatusTitle: "Situação da reserva",
  coverageIndexLabel: "Índice de cobertura",
  coverageIndexNone: "Nenhum TTTI-T em circulação fora do contrato",
  bookValueLabel: "Valor contábil às taxas de entrada",
  marketValueLabel: "Valor de mercado atual",
  redemptionValueLabel: "Valor de resgate por TTTI-T",
  redemptionValueNone: "Nenhum TTTI-T em circulação fora do contrato",
  coverageExplain:
    "O índice de cobertura é o valor dos tokens da reserva à taxa média com que entraram na reserva, dividido por 10.000 USD × os TTTI-T em circulação fora do contrato. O valor de mercado atual usa as taxas da hora.",
  coverageExplainEntryRate:
    "A taxa média de entrada de cada token é atualizada a cada entrada na reserva (mint, liquidação de leilão, recarga). Ela nunca é usada para pagar nem para avaliar uma cessão.",
  coverageExplainRedemption:
    "O valor de resgate por TTTI-T é o menor entre 10.000 USD e o valor de mercado atual da reserva dividido pelos TTTI-T em circulação fora do contrato.",
  gapNoticeValue: (value: string, gap: string) =>
    `Valor de resgate por TTTI-T: ${value}, ${gap} abaixo de 10.000 USD.`,
  gapNoticeTokens:
    "Queda dos tokens da reserva desde a entrada (taxa média de entrada → taxa atual):",
  gapNoticeToken: (symbol: string, entry: string, now: string, drop: string) =>
    `${symbol}: ${entry} → ${now}, −${drop}`,
  gapNoticeCause:
    "A diferença vem da queda dos tokens da reserva (BTC, ICP…). Para resgatar pelo valor integral de 10.000 USD por TTTI-T, o valor deles precisa se recuperar primeiro.",
};

export default ptBR;
