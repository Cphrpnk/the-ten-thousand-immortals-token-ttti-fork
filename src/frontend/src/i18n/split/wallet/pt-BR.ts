import type en from "./en";

const ptBR: typeof en = {
  // Page
  title: "Carteira",
  intro: "Conecte sua carteira, consulte seus saldos e envie ou receba tokens.",
  activeIdentity: "Identidade ativa",
  connectedWith: (source: string) => `Conectado com ${source}`,
  noWalletYet: "Nenhuma carteira conectada ainda",
  account: "Conta",
  notConnected: "Não conectado",
  copy: "Copiar",
  signOutIi: "Sair do II",
  connectIi: "Conectar Internet Identity",
  disconnectPlug: "Desconectar Plug",
  connectPlug: "Conectar Plug",
  plugNotDetected:
    "Extensão Plug não detectada. Instale o Plug para conectar uma carteira de navegador.",
  balances: "Saldos",
  tokensUnavailable:
    "Lista de tokens indisponível. Os ledgers não responderam.",
  retry: "Tentar novamente",
  noTokens: "Ainda não há tokens disponíveis para esta carteira.",
  toastAccountCopiedClipboard: "Conta copiada para a área de transferência",
  toastCopyFailed: "Não foi possível copiar a conta",
  toastPlugConnected: "Carteira Plug conectada",
  toastPlugConnectFailed: "Não foi possível conectar o Plug",
  toastPlugDisconnected: "Carteira Plug desconectada",
  disconnectWallet: (name: string) => `Desconectar ${name}`,
  toastWalletDisconnected: (name: string) => `${name} desconectado`,
  toastIiSignedOut: "Sessão do Internet Identity encerrada",
  // Token balance card
  refreshBalance: (symbol: string) => `Atualizar saldo de ${symbol}`,
  connectToViewBalance: "Conecte uma carteira para ver este saldo.",
  balanceUnavailable: "Saldo indisponível. O ledger não respondeu.",
  // Send panel
  send: "Enviar",
  sending: "Enviando…",
  sendDescription: "Envie tokens da sua carteira conectada.",
  token: "Token",
  selectToken: "Selecione um token",
  recipientPrincipal: "Destinatário (principal ou conta ICRC-1)",
  amount: "Valor",
  fee: "Taxa:",
  balanceSuffix: (amount: string, symbol: string) =>
    ` · Saldo: ${amount} ${symbol}`,
  sendConnectHint:
    "Entre com Internet Identity ou conecte OISY, NFID Wallet ou Plug para enviar tokens.",
  errConnectWallet: "Conecte uma carteira antes de enviar.",
  errSelectToken: "Selecione um token para enviar.",
  errRecipient:
    "Informe um principal ou uma conta ICRC-1 válidos (principal-checksum.subconta).",
  errAmount: (symbol: string) => `Informe um valor de ${symbol} válido.`,
  errInsufficient: (symbol: string, have: string, need: string) =>
    `Saldo de ${symbol} insuficiente. Você tem ${have} ${symbol}, mas precisa de ${need} ${symbol}, incluindo a taxa.`,
  errTransferFailed: "Não foi possível concluir a transferência.",
  errBadFee: "O ledger recusou a taxa. Atualize e tente novamente.",
  errInsufficientFunds: "Saldo insuficiente para esta transferência.",
  errTooOld: "A transferência expirou. Tente novamente.",
  errCreatedInFuture:
    "O registro de data e hora da transferência é inválido. Tente novamente.",
  errDuplicate: "Esta transferência já foi enviada.",
  errTemporarilyUnavailable:
    "O ledger está temporariamente indisponível. Tente novamente em breve.",
  errGeneric: "O ledger recusou a transferência.",
  sentSuccess: (amount: string, symbol: string, to: string) =>
    `${amount} ${symbol} enviados para ${to}.`,
  toastSent: (symbol: string) => `${symbol} enviados`,
  // Receive panel
  receive: "Receber",
  receiveDescription: "Compartilhe sua conta para receber tokens.",
  receiveConnectHint: "Conecte uma carteira para ver sua conta.",
  copied: "Copiado",
  copyAccount: "Copiar conta",
  receivingTo: (symbol: string) => `Recebendo ${symbol} nesta conta.`,
  toastAccountCopied: "Conta copiada",
  // BTC → ckBTC panel
  btcFact: (minDeposit: string, confirmations: string) =>
    `Depósito mínimo ${minDeposit} · ${confirmations} confirmações de Bitcoin · os ckBTC chegam à sua carteira, sem taxa do app, sem criação de TTI.`,
  btcCreditedTo: (wallet: string) =>
    `Os ckBTC deste endereço são creditados em ${wallet}.`,
  btcWalletBalance: (wallet: string) => `Saldo de ckBTC de ${wallet}`,
  btcSignatureEachCheck: (wallet: string) =>
    `${wallet} pede uma assinatura a cada verificação.`,
  btcBalanceUnavailable: "Indisponível",
  btcAddressLabel: "Seu endereço Bitcoin",
  btcGetAddress: "Obter meu endereço Bitcoin",
  // Delivery address reminder
  deliveryTitle: "Nenhum endereço de entrega salvo",
  deliveryBody: (symbol: string) =>
    `Se quiser, adicione o Principal ID que receberá mais tarde seus tokens ${symbol}. Você pode alterá-lo a qualquer momento.`,
  deliveryAdd: "Adicionar endereço de entrega",
  // Purchase history
  historyTitle: "Histórico de compras",
  historyDate: "Data",
  historyStatus: "Status",
  historyPaidToken: "Token pago",
  historyPaid: "Quantidade paga (taxa incluída)",
  historyFee: "Taxa",
  historyNet: "Valor líquido trocado (sem a taxa)",
  historyReceived: "TTI recebidos",
  historyRatioTttiPerPaid: "TTI por 1 token pago",
  historyRatioPaidPerTtti: "Token pago por 1 TTI",
  historyStatusCompleted: "Concluída",
  historyStatusFailed: "Falhou",
  historyStatusRefunded: "Reembolsada",
  historyStatusRefundFailed: "Falha no reembolso",
  historyStatusRefundReview: "Reembolso em verificação",
  historyShowDetails: "Mostrar detalhes",
  historyHideDetails: "Ocultar detalhes",
  historyRecipient: "Endereço do destinatário",
  historyPaymentBlock: "Bloco de pagamento",
  historyMintBlock: "Bloco de criação",
  historyUnavailable: "Indisponível",
  historyEmpty: "Nenhuma compra ainda.",
  historyLoading: "Carregando o histórico de compras…",
  historyError: "Histórico de compras indisponível. O canister não respondeu.",
  // Summary, token list and history (OISY-like layout)
  totalValue: "Valor total",
  swap: "Trocar",
  tokens: "Tokens",
  priceHourlyAverage: "preço consolidado",
  isMarketPrice: "Mercado",
  isReservePrice: "Reserva",
  isPriceNote:
    "O valor de mercado é o valor LP da DEX. O valor de reserva é o valor prudencial do protocolo.",
  refreshPrice: "Atualizar o preço consolidado do TTI",
  totalNote:
    "O TTI é avaliado ao preço consolidado (média da hora), relido quando você o atualiza. Tokens sem cotação em USD não são contabilizados.",
  reserveLink: "Ceder TTI contra a garantia",
  tttiUnvalued:
    "O preço consolidado está indisponível, portanto o TTI não é avaliado.",
  historyButton: "Histórico",
  buy: "Comprar",
  advancedTransfer: "Transferência avançada",
  toastBuyCopied: "Endereço copiado — cole no Onramper",
  tokenActions: (symbol: string) => `Ações de ${symbol}`,
  tokenHistoryTitle: (symbol: string) => `Histórico de ${symbol}`,
  walletHistoryTitle: "Histórico",
  movementsTitle: "Movimentações de TTI",
  movementSent: "Enviado",
  movementReceived: "Recebido",
  movementMinted: "Criado",
  movementApproval: "Autorização",
  movementFrom: "De",
  movementTo: "Para",
  movementsEmpty: "Nenhuma movimentação de TTI ainda.",
  movementsLoading: "Carregando as movimentações de TTI…",
  movementsError: "Movimentações de TTI indisponíveis. O ledger não respondeu.",
  movementsConnect: "Conecte uma carteira para ver as movimentações de TTI.",
  pagePrevious: "Anterior",
  pageNext: "Próxima",
  pageNumber: (page: string) => `Página ${page}`,
  purchasesNeedIi:
    "O histórico de compras está disponível com o Internet Identity.",
  purchasesPaidWith: (symbol: string) => `Compras pagas com ${symbol}`,
  accountOnDashboard: (symbol: string) =>
    `Sua conta ${symbol} no ICP Dashboard`,
  // ICRC-1 recipient account (Send panel)
  errRecipientPrincipal: "O principal do endereço não é válido.",
  errRecipientChecksumFormat:
    "O checksum deve ter 7 caracteres base32 entre o principal e o ponto.",
  errRecipientChecksum:
    "O checksum do endereço não confere. Verifique o endereço. Nada foi enviado.",
  errRecipientHex:
    "A subconta depois do ponto só pode conter caracteres hexadecimais (0-9, a-f).",
  errRecipientHexCase:
    "Escreva a subconta depois do ponto em hexadecimal minúsculo.",
  errRecipientHexLength:
    "A subconta ultrapassa 32 bytes (64 caracteres hexadecimais).",
  errRecipientLeadingZeros:
    "Endereço não canônico: a subconta depois do ponto começa com zeros. Remova os zeros à esquerda.",
  errRecipientZeroSub:
    "Endereço não canônico: uma subconta toda em zeros é escrita apenas com o principal.",
  errSubaccountField:
    "O campo de subconta aceita até 64 caracteres hexadecimais (0-9, a-f).",
  errSubaccountConflict:
    "O endereço e o campo de subconta indicam subcontas diferentes. Limpe um dos dois.",
  subaccountLabel: "Subconta (hex)",
  subaccountOptional: "(opcional)",
  subaccountHint:
    "Até 32 bytes (64 caracteres hexadecimais), completados com zeros à esquerda. Usada quando o destinatário é apenas um principal.",
  recipientPreviewTitle: "A transferência vai para",
  recipientOwner: "Proprietário",
  recipientSubaccount: "Subconta",
  recipientDefaultSub: "padrão",
  appAccountCustody: (symbol: string) => `Custódia DEX · ${symbol}`,
  appAccountPool: (id: string) => `Pool DEX nº ${id}`,
  appAccountUserDeposit: (user: string) => `Conta de depósito DEX de ${user}`,
  appAccountRequest: "Depósitos de solicitações de pares DEX",
  appAccountProtocolFees: "Taxas do protocolo DEX",
  appAccountInjection: "Injeção de liquidez permanente",
  appAccountMintFee: "Conta das taxas do mint",
  appAccountCyclesReserve: "Reserva de ciclos",
  appAccountFeeCollector: "Coletor das taxas de transferência TTI",
  appAccountContract: "Contrato TTI (endereço de mint)",
  appAccountOther: "Conta do contrato TTI",
  feeModeLabel: "Taxa de transferência",
  feeIncluded: "Taxa incluída",
  feeOnTop: "Taxa à parte",
  feeIncludedHint:
    "A taxa é descontada do valor digitado: o destinatário recebe o valor menos a taxa.",
  feeOnTopHint:
    "A taxa é somada ao valor digitado: o destinatário recebe o valor digitado.",
  summaryTyped: "Valor digitado",
  summaryFee: "Taxa do ledger",
  summaryReceived: "O destinatário recebe",
  summaryTotal: "Total debitado",
  errAmountBelowFee: (fee: string, symbol: string) =>
    `Com a taxa incluída, o valor deve ser maior que a taxa do ledger (${fee} ${symbol}).`,
};

export default ptBR;
