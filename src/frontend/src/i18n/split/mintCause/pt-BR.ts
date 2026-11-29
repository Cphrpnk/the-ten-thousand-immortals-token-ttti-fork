import type en from "./en";

const ptBR: typeof en = {
  notRecorded: "causa não registrada",
  withOutcome: (cause: string, outcome: string) => `${cause}. ${outcome}`,
  sentence: (cause: string) => `${cause}.`,
  causeLine: (cause: string) => `Causa: ${cause}`,

  fundsNothingTaken: "Nada foi retirado.",
  fundsRefunded: (token: string) =>
    `O ${token} foi reembolsado para a sua conta.`,
  fundsRefunding: (token: string) =>
    `O reembolso do ${token} está em andamento; ele é reenviado até ser liquidado.`,
  fundsRefundFailed: (token: string) =>
    `O reembolso falhou; o ${token} está no seu saldo do DEX e pode ser sacado lá.`,
  fundsInDeposit: (token: string) =>
    `O ${token} permanece na sua conta de depósito.`,
  fundsInDepositUntilRefund: (token: string) =>
    `O ${token} permanece na sua conta de depósito até que a próxima passagem automática o reembolse para a sua carteira.`,
  fundsWillRefund: (token: string) =>
    `O ${token} será reembolsado para a sua carteira.`,
  fundsBeingRefunded: (token: string) =>
    `O ${token} está sendo reembolsado para a sua carteira, menos a taxa do ledger.`,
  fundsInDex: "Os tokens estão no seu saldo do DEX.",
  adviceRetry: "Cunhe novamente.",
  advicePool: "Escolha outro pool e cunhe novamente.",
  adviceTolerance: "Escolha uma tolerância menor.",
  adviceMax: "Aumente o máximo ou cunhe novamente.",
  mintRefused: (id: string, cause: string, outcome: string) =>
    `A cunhagem n.º ${id} foi recusada: ${cause}. Nada foi cunhado. ${outcome}`,

  depositRefunded: (cause: string, id: string) =>
    `O depósito no pool falhou: ${cause}. O pagamento foi reembolsado, menos as taxas do ledger (cunhagem n.º ${id}).`,
  depositRefunding: (cause: string, id: string) =>
    `O depósito no pool falhou: ${cause}. O pagamento está sendo devolvido e, enquanto isso, permanece no saldo da sua carteira (cunhagem n.º ${id}).`,
  depositRefundFailed: (cause: string, id: string) =>
    `O depósito no pool falhou: ${cause}. O reembolso não foi concluído (cunhagem n.º ${id}). Guarde esta referência.`,
  unknownRefusal: (detail: string) => `A cunhagem foi recusada: ${detail}.`,
  errPoolUnavailable: (message: string) =>
    `O pool não pode receber a cunhagem: ${message}.`,
  errFirstDepositBelowMinimum: (requested: string, minimum: string) =>
    `O primeiro depósito de ${requested} é inferior ao mínimo de ${minimum}.`,
  errReserveConversionFailed: (message: string) =>
    `A conversão da reserva falhou: ${message}.`,
  errReserveConversionDeviation: (deviation: string, maximum: string) =>
    `A conversão da reserva se desvia ${deviation} % da média da hora, acima do máximo de ${maximum} %.`,
  errNoReceivingWallet: (token: string) =>
    `Nenhuma carteira de recebimento está configurada para ${token}.`,

  causePoolRatio: "a proporção do pool mudou durante o depósito",
  causeSlippage: (percent: string) =>
    `tolerância de slippage de ${percent} % excedida: o preço do pool mudou`,
  causeSlippageSwap:
    "tolerância de slippage excedida: a troca de equilíbrio devolveria menos que o mínimo",
  causeInvalidSlippage: "a tolerância de slippage está acima do máximo",
  causeCapReached: "o teto de 1 TTTI-T foi atingido",
  causeRateMissing: (token: string) =>
    `nenhuma taxa ${token}/USD recente: a taxa registrada está ausente ou expirou`,
  causeRateMissingPool:
    "uma taxa em USD dos tokens do pool está ausente ou expirou",
  causeRateDisagree: (token: string) =>
    `a taxa ${token}/USD não é confirmada pela Coinbase e pela CoinGecko dentro do limite`,
  causeDeadline: "o prazo de 5 minutos da cunhagem tinha passado",
  causeInsufficientBalance: (token: string) => `saldo de ${token} insuficiente`,
  causeInsufficientInternal: "saldo interno insuficiente nos pools",
  causeInsufficientAllowance: (token: string) =>
    `a aprovação de ${token} é baixa demais`,
  causeUnknownPool: "o pool escolhido não existe",
  causeOtherPair: "o pool escolhido não é um pool TTTI-T do token pago",
  causePoolRemoving: "a remoção do pool está anunciada ou em andamento",
  causePoolRemoved: "o pool foi removido",
  causeNoPool: (token: string) => `não existe nenhum pool TTTI-T/${token}`,
  causePoolBusy: "outra operação neste pool está em andamento",
  causePoolFilling: "o pool ainda está sendo preenchido",
  causePoolShallow:
    "o pool não tem liquidez suficiente para a troca de equilíbrio",
  causeBelowThreshold: "a profundidade do pool está abaixo do limite de troca",
  causeTerms: "as condições da carteira não foram aceitas",
  causeInProgress: "outra compra ou cunhagem desta conta está em andamento",
  causeNoWallet: (token: string) =>
    `nenhuma carteira de recebimento está configurada para ${token}`,
  causeAnonymous: "o solicitante não está conectado",
  causeSalesPaused: "a cunhagem está pausada",
  causeDexPaused: "os pools estão pausados",
  causeMintEnded: "a cunhagem terminou",
  causeBelowMinimum: "o valor é inferior ao mínimo de cunhagem",
  causeTooManyDecimals: (max: string) =>
    `o valor tem mais de ${max} casas decimais`,
  causeInvalidAmount:
    "nenhum valor válido de TTTI-T corresponde a este pagamento",
  causeMinimumsNotSet: "os mínimos do pool não estão definidos",
  causeMaxPay:
    "o valor a pagar está acima do máximo definido a partir da prévia",
  causeDirection: "o preço do pool se afastou de 10.000 USD ou o ultrapassou",
  causeBalanceSheet: "o controle do balanço da cunhagem falhou",
  causeReserveDeviation:
    "a conversão da reserva se desvia demais da média da hora",
  causeReserveFailed: "a conversão da reserva falhou",
  causeLedger: (token: string, message: string) =>
    `erro do ledger de ${token}: ${message}`,

  historyTitle: "Cunhagens recusadas ou reembolsadas",
  historyMint: (id: string) => `Cunhagem n.º ${id}`,
  historyStatusRefunded: "Reembolsada",
  historyStatusRefunding: "Reembolso em andamento",
  historyStatusRefundFailed: "Falha no reembolso",
};

export default ptBR;
