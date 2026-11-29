import type en from "./en";

const ptBR: typeof en = {
  title: "Empréstimos",
  summary:
    "Tome emprestado com seus TTTI-T em garantia, pago direto na sua carteira. Seus TTTI-T voltam quando você reembolsa.",
  howTitle: "Como funciona",
  ruleValue:
    "Um TTTI-T em garantia vale o menor entre o preço de mercado (média de 30 minutos) e o piso da reserva.",
  ruleLimits:
    "Você toma emprestado até 80 % desse valor. Por padrão, só os TTTI-T necessários para ficar em 50 % são retirados da sua carteira. Em 90 %, o empréstimo é liquidado por inteiro: a garantia fica retida e a dívida é quitada.",
  rulePayment:
    "O empréstimo é pago nos tokens da reserva. Sua dívida acompanha a reserva: você reembolsa nos tokens dela do dia.",
  ruleInterest:
    "Os juros são calculados a cada hora e retirados da garantia, em TTTI-T. A taxa sobe conforme mais capacidade de empréstimo é usada.",
  ruleLenders:
    "Para emprestar, use Empreste dos seus pools ou toque em Emprestar em uma das suas posições de pool TTTI-T. Ela continua no pool e mantém suas taxas, e recebe os juros, somados todo dia ao seu saldo da troca. Cada TTTI-T emprestado tem a mesma parte dos juros.",
  ruleExit:
    "Uma posição emprestada pode parar de emprestar (fica no pool) ou ser retirada a qualquer momento. Ela é liberada parte por parte conforme a liquidez emprestada se libera, o pedido mais antigo primeiro; as partes retiradas chegam à sua carteira uma vez por dia. O que continua emprestado continua rendendo.",
  marketLoading: "Carregando o mercado de empréstimos…",
  marketLoadError: "Não foi possível carregar o mercado de empréstimos.",
  retryButton: "Tentar novamente",
  collateralValueLabel: "Valor de um TTTI-T em garantia",
  rateLabel: "Taxa de juros (ao ano)",
  useLabel: "Capacidade de empréstimo usada",
  noValue: "—",
  closedNotice: (reason: string) =>
    `Os empréstimos estão fechados no momento: ${reason}`,
  closedRate: (symbol: string) =>
    `nenhuma taxa utilizável para ${symbol} na reserva`,
  closedNoCirculation: "ainda não há TTTI-T em circulação",
  closedNoPrice: "ainda não há preço do TTTI-T (nenhum pool aberto)",
  closedNoCapacity: "nenhuma posição de pool está emprestada ainda",
  closedHalfLent: "metade da reserva já está emprestada",
  signInPrompt: "Entre para tomar emprestado ou emprestar.",
  myLoanTitle: "Meu empréstimo",
  collateralLabel: "Garantia",
  debtLabel: "Devido",
  ratioLabel: "Dívida / valor da garantia",
  ratioHint: "Empréstimo até 80 %, liquidação em 90 %",
  liquidationLabel: "Liquidação",
  liquidationAtPrice: (price: string) =>
    `se o preço do TTTI-T cair para ${price}`,
  liquidationAtDebt: (amount: string) => `se a dívida chegar a ${amount}`,
  interestPaidLabel: "Juros pagos até agora",
  repayTitle: "Reembolsar",
  repayAll: "Reembolsar tudo",
  repayShare: (percent: string) => `Reembolsar ${percent}`,
  repayNote: (lines: string) =>
    `Retirado da sua carteira nos tokens da reserva do dia (tudo, hoje: ${lines}). A garantia acima de 50 % volta para a sua carteira.`,
  borrowTitle: "Tomar emprestado",
  amountLabel: "Valor a tomar emprestado (USD)",
  maxButton: "Máx.",
  maxBorrowNote: (amount: string) =>
    `Você pode tomar emprestado até ${amount}.`,
  previewTitle: "Você recebe",
  previewCollateral: (amount: string) =>
    `Retirado da sua carteira como garantia: ${amount}`,
  previewNoCollateral: "Sua garantia já cobre o valor.",
  previewOwed: (amount: string) => `Devido: ${amount}`,
  previewRatio: (ratio: string) => `Dívida / valor da garantia: ${ratio}`,
  previewLiquidation: (price: string) => `Preço de liquidação: ${price}`,
  previewRate: (rate: string) => `Taxa depois deste empréstimo: ${rate} ao ano`,
  borrowButton: "Tomar emprestado",
  approving: "Assinando a autorização…",
  sending: "Enviando…",
  borrowDone: "Pronto. Os tokens estão a caminho da sua carteira.",
  repayDone: (amount: string) => `${amount} reembolsados.`,
  repayReturned: (amount: string) => `${amount} de volta na sua carteira.`,
  repayClosed: (amount: string) =>
    `Empréstimo encerrado. ${amount} de volta na sua carteira.`,
  payoutPending: "Ainda a caminho; o envio é refeito automaticamente.",
  lendTitle: "Emprestar",
  lendIntro:
    "Empresta-se a partir das suas posições de pool TTTI-T: toque em Emprestar em uma delas. Suas posições emprestadas aparecem aqui.",
  lendOpenPools: "Minhas posições de pool",
  lendPoolsTitle: "Empreste dos seus pools",
  lendPoolsAvailable: (amount: string) =>
    `${amount} estão livres para emprestar nas suas posições TTTI-T.`,
  lendPercentSummary: (percent: string, amount: string) =>
    `${percent}% · ${amount}`,
  lendSubmit: (amount: string) => `Emprestar ${amount}`,
  lendDoneAmount: (amount: string) => `${amount} emprestados.`,
  lendNothing: "Nenhum TTTI-T livre para emprestar.",
  lendingPartial: (lent: string, unlent: string) =>
    `Emprestado ${lent} · ${unlent} ainda livres`,
  lendingWithdrawSoon: (amount: string) =>
    `${amount} serão enviados para sua carteira no próximo pagamento diário.`,
  noLentPositions: "Nenhuma das suas posições empresta ainda.",
  positionLine: (id: string, ttti: string) => `Posição #${id} · ${ttti}`,
  lendButton: "Emprestar",
  lendHint:
    "Ganha os juros dos tomadores com a mesma parte de cada TTTI-T emprestado. A posição continua no pool e mantém suas taxas.",
  lendingBadge: "Emprestada",
  lendingPending: (amount: string) => `Juros a receber hoje: ${amount}`,
  lendingEarned: (amount: string) => `Juros ganhos: ${amount}`,
  lendingWaiting: (rank: string) =>
    `Saindo: nº ${rank} na fila, enviada à sua carteira quando substituída`,
  lendingExitHint:
    "Emprestada: Parar de emprestar a mantém no pool, Retirar a tira. Nos dois casos, espera outra liquidez emprestada substituí-la.",
  lendingMultiplier: (x: string) => `Parte dos juros: ${x}`,
  lendingStopping: (rank: string) =>
    `Parando: nº ${rank} na fila, fica no pool quando substituída`,
  stopLendingButton: "Parar de emprestar",
  stopLendingDone: "Esta posição não empresta mais; fica no seu pool.",
  stopLendingQueued: (rank: string) =>
    `Parada pedida: nº ${rank} na fila. Ela para de emprestar assim que outra liquidez emprestada a substituir.`,
  keepLendingButton: "Continuar emprestando",
  lendDone: "Esta posição agora empresta.",
  keepLendingDone: "Esta posição continua emprestando.",
  historyTitle: "Histórico de empréstimos",
  noHistory: "Nada por enquanto.",
  eventBorrowed: (amount: string) => `Empréstimo de ${amount}`,
  eventRepaid: (amount: string) => `Reembolso de ${amount}`,
  eventClosed: (amount: string) => `Empréstimo encerrado, ${amount} devolvidos`,
  eventLiquidated: (amount: string, debt: string) =>
    `Liquidado: ${amount} retidos por uma dívida de ${debt}`,
  eventEngaged: (id: string) => `Posição #${id} emprestada`,
  eventExitQueued: (id: string) => `Posição #${id}: fim do empréstimo pedido`,
  eventReleased: (id: string) => `Posição #${id}: empréstimo encerrado`,
  errAnonymous: "Entre primeiro.",
  errAcknowledgement: "Aceite primeiro os termos da carteira.",
  errSalesPaused: "Os empréstimos estão pausados.",
  errDexPaused: "A troca está pausada; tente mais tarde.",
  errInProgress: "Outra operação está em andamento; tente em instantes.",
  errAmountTooSmall: "O valor é pequeno demais.",
  errNoLoan: "Você não tem nenhum empréstimo.",
  errCollateralLimit: (max: string) =>
    `É demais para seus TTTI-T: no máximo ${max} devido.`,
  errCapacity: (amount: string) =>
    `A capacidade de empréstimo restante é de ${amount}.`,
  errLiquidity: (amount: string) =>
    `A reserva pode emprestar mais ${amount} por enquanto.`,
  errSlippage: "O valor mudou; confira a nova prévia.",
  errBelowFees: "O valor não cobre as taxas de rede.",
  errTttiBalance: (balance: string, required: string) =>
    `TTTI-T insuficientes: ${balance} na carteira, ${required} necessários.`,
  errAllowance: "A autorização não cobre o valor.",
  errPull: (detail: string) => `A transferência foi recusada: ${detail}`,
  errRateNotFresh: (symbol: string) =>
    `Não foi possível ler a taxa de ${symbol} agora; tente de novo.`,
  errPositionNotFound: "Esta posição não existe mais.",
  errNothingToLend: "No free position is available to lend.",
  errNotOwner: "Esta posição não é sua.",
  errNotTttiPool: "Só posições de pools TTTI-T podem emprestar.",
  errAlreadyEngaged: "Esta posição já empresta.",
  errNotEngaged: "Esta posição não empresta.",
  errLendingLocked: (date: string) =>
    `Esta posição empresta com bloqueio até ${date}; depois poderá parar.`,
  errTransfer: (detail: string) => `A transferência falhou: ${detail}`,
  errCall: (detail: string) => `Algo deu errado: ${detail}`,
};

export default ptBR;
