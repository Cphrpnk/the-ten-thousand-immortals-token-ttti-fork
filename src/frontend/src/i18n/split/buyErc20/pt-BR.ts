import type en from "./en";

const ptBR: typeof en = {
  optionSymbol: "USDT/USDC/ETH",
  optionHint: "via Ethereum",
  pathTitle: "Depositar USDT, USDC ou ETH a partir do Ethereum",
  introPurchase: (ttti) =>
    `Envie USDT, USDC ou ETH do Ethereum para o contrato auxiliar com a sua subconta de depósito pessoal. O depósito vira ckUSDT, ckUSDC ou ckETH na ICP e depois você cunha ${ttti} com o botão Mint.`,
  introWallet:
    "Envie USDT, USDC ou ETH do Ethereum para o contrato auxiliar com a sua subconta de carteira pessoal. O depósito vira ckUSDT, ckUSDC ou ckETH e é creditado na sua carteira.",
  pickToken: "Token a depositar",
  instructionsTitle: "Instruções de depósito",
  helperContract: "Endereço do contrato auxiliar (Ethereum)",
  destinationPrincipal: "Principal de destino (ICP)",
  principalBytes32: "Principal de destino, forma de 32 bytes",
  subaccountHex: "Subconta de depósito (hexadecimal)",
  subaccountBytes32: "Subconta de depósito, forma de 32 bytes",
  tokenContract: (symbol) => `Contrato do token ${symbol} (Ethereum)`,
  copyAria: (label, value) => `Copiar ${label}: ${value}`,
  copied: "Copiado",
  clickToCopy: "Clique em um valor para copiá-lo.",
  copiedToast: (label) => `${label} copiado`,
  copyFailedToast: "Não foi possível copiar. Selecione o valor e copie à mão.",
  helperMissing: "O endereço do contrato auxiliar ainda não está disponível.",
  infoLoading: "Carregando as instruções de depósito…",
  infoLoadFailed: "Não foi possível carregar as instruções de depósito.",
  retry: "Tentar novamente",
  noteSteps:
    "Use estes valores como destino ao chamar a função de depósito do contrato auxiliar.",
  noteFee: "A taxa da transação Ethereum é paga por você em ETH.",
  noteMinimum: (amount) =>
    `Depósito mínimo: ${amount}. Um depósito menor não é convertido.`,
  noteRisk:
    "Enviar qualquer outro token, ou ETH, ao contrato é por sua conta e risco e pode não ser recuperável.",
  nativeEthNote:
    "O ETH é nativo e não tem contrato de token. Envie-o pela função de depósito de ETH do contrato auxiliar, usando os valores acima.",
  nativeEthRisk:
    "Um envio de ETH ao contrato auxiliar por transferência simples não é creditado e pode não ser recuperável. Enviar qualquer outro token é por sua conta e risco.",
  flowPurchase: (ck, ttti) => `${ck} → ${ttti} (compra)`,
  flowWallet: (ck, from) => `${from} → ${ck} (carteira)`,
  progressAria: "Andamento do depósito Ethereum",
  stepDetected: "Transação Ethereum detectada",
  stepConfirmations: "Aguardando confirmações",
  stepReceived: (ck) => `${ck} recebido`,
  stepMinting: (ttti) => `Cunhando ${ttti}`,
  finalDelivered: "Entregue",
  finalRefunded: "Reembolsado",
  finalWallet: (ck) => `${ck} creditado na sua carteira`,
  keepPageOpen: "Mantenha esta página aberta até o seu depósito ser detectado.",
  noDepositYet: "Nenhum depósito detectado ainda.",
  waitingNewTransfer: "Aguardando uma nova transferência.",
  lastChecked: (time) => `Última verificação: ${time}`,
  notYet: "ainda não",
  check: "Verificar agora",
  checking: "Verificando…",
  depositNumber: (n) => `Depósito ${n}`,
  depositFinished: (n, stage) => `Depósito ${n}: ${stage}`,
  waitForNew: "Aguardar um novo depósito",
  earlierDeposits: "Depósitos anteriores",
  otherDeposits: "Outros depósitos",
  detectedOn: (time) => `Detectado: ${time}`,
  amountPaid: "Depositado",
  amountFee: "Taxa",
  amountNet: "Líquido",
  amountReceived: (ttti) => `${ttti} recebido`,
  amountRefunded: "Reembolsado",
  ethTransaction: "Transação Ethereum",
  viewOnEtherscan: "Ver no Etherscan",
  icpTransaction: (ck) => `Transação do livro-razão ${ck}`,
  errValueTooSmall: (min) =>
    `O depósito está abaixo do mínimo de ${min} e não foi convertido.`,
  errMinterUnavailable:
    "O minter Ethereum está indisponível. A próxima verificação tenta de novo.",
  errTokenNotSupported: "Este token não é aceito pelo minter.",
  errReceivingWalletNotConfigured:
    "A carteira receptora não está configurada. Nada foi cunhado.",
  errRefundFailed: "O reembolso automático falhou.",
  errUnrecoverable: (message) =>
    message ? `O depósito falhou: ${message}` : "O depósito falhou.",
  errOther: (message) => (message ? `Erro: ${message}` : "Ocorreu um erro."),
  conversionCauseLine: (cause) => `Causa: ${cause}`,
  heldNote: (amount) =>
    `${amount} fica retido pelo contrato até você pressionar Mint.`,
  refundedTitle: (amount) => `Reembolsado: ${amount}`,
  refundedDetail:
    "A cunhagem foi recusada e o depósito foi devolvido. Nada foi cunhado.",
  refundLedgerFee: (fee) =>
    `Taxa do livro-razão da ICP descontada do reembolso: ${fee}.`,
  refundConvertBack: (ck, eth) =>
    `O reembolso é pago em ${ck} na ICP. Converter ${ck} de volta para ${eth} no Ethereum fica por sua conta.`,
  refundCause: (cause) => `Causa: ${cause}`,
  refundTxLabel: (ck) => `Transação de reembolso ${ck}`,
  refundSending: "O reembolso está sendo enviado.",
  refundRetrying:
    "A transferência do reembolso falhou e será repetida automaticamente.",
  refundFailed: (amount) =>
    `O reembolso automático de ${amount} falhou. O valor continua registrado para revisão.`,
  failMinterUnavailable:
    "O minter Ethereum está indisponível. Tente de novo em instantes.",
  failTokenNotSupported: "Este token não é aceito.",
  failAnonymous: "Entre na sua conta para usar o depósito Ethereum.",
  failPurchaseInProgress:
    "Já há uma compra em andamento. Tente de novo quando ela terminar.",
  failAckRequired: "Aceite primeiro os termos da carteira.",
  requestFailed: "A solicitação falhou. Nada foi cobrado.",
  errorTitle: "Depósito Ethereum",
  convertFailedTitle: "A cunhagem foi recusada",
  convertNothingTaken: "Nenhum fundo foi movido.",
  convertDelivered: (amount) => `Entregue: ${amount}`,
  convertRefunded: (amount) => `Reembolsado: ${amount}`,
  convertStillHeld: (amount) => `Ainda retido pelo contrato: ${amount}`,
  convertNothing: "Nada a cunhar a partir deste depósito.",
  converting: (ck: string) => `Convertendo ${ck} retido…`,
  tokenFormNote: (ck: string) =>
    `Este saldo é cunhado pelo formulário de pagamento em ${ck}, que abre ao clicar em Mint.`,
  historyTitle: (token: string) => `Depósitos Ethereum (${token})`,
  pendingStatus: "Há um depósito Ethereum em andamento.",
  waitingStatus: "Há um endereço de depósito Ethereum ativo.",
  pendingLink: "Abrir o depósito",
  waitingLink: "Abrir o depósito",
  walletTitle: "Depositar USDT, USDC ou ETH a partir do Ethereum",
  walletFact: (min) =>
    `A taxa da transação Ethereum é paga por você em ETH. Depósito mínimo: ${min}.`,
  walletCredited: (name) => `Os tokens são creditados na sua conta ${name}.`,
  walletBalance: (name) => `Saldo ${name}`,
  balanceUnavailable: "indisponível",
  signatureNote: (name) =>
    `${name} pede que você aprove cada verificação. Use Verificar agora quando quiser uma.`,
  alertDeliveredTitle: "Depósito Ethereum entregue",
  alertDeliveredText: (amount) => `Você recebeu ${amount}.`,
  alertRefundedTitle: "Depósito Ethereum reembolsado",
  alertRefundedText: (amount) => `${amount} foi devolvido a você.`,
  alertViewHistory: "Ver histórico",
  alertViewDeposit: "Ver depósito",
  // Native ETH and ckETH
  pickerNative: "nativo",
  pickerErc20: "ERC-20",
  tokenTitle: (eth) => `Depositar ${eth} a partir do Ethereum`,
  nativeEthSteps:
    "Chame a função de depósito de ETH do contrato auxiliar com os valores de principal e subconta acima e envie o valor como value da transação.",
  nativeEthNoApproval: "Não é preciso aprovar nenhum token para ETH.",
  nativeEthMainnet:
    "Somente o ETH enviado na rede principal do Ethereum é creditado.",
  ckEthLedgerFee: (fee) => `Taxa de transferência do ledger ckETH: ${fee}.`,
  ethRateTitle: "Taxa ETH/USD",
  ethRateValue: (rate) => `1 ETH = ${rate}`,
  ethRateMissing:
    "A taxa ETH/USD não está disponível ou expirou. Os equivalentes em USD aparecem como um traço.",
  refundNativeEth:
    "Um depósito de ETH é reembolsado como ckETH na ICP, menos a taxa do ledger ckETH.",
  ckEthWalletNote: (fee) =>
    `O ckETH é o token do ledger da ICP lastreado 1:1 em ETH. Tem 18 casas decimais e taxa de transferência de ${fee}.`,
  ckEthReceiveNote:
    "Para receber ETH do Ethereum como ckETH, use o depósito Ethereum.",
  ckEthOpenDeposit: "Depositar ETH do Ethereum",
  // Ethereum wallet (MetaMask) signing
  ethPanelTitle: "Assine o depósito com sua carteira Ethereum",
  ethPanelIntro:
    "Opcional. O MetaMask apenas assina o depósito Ethereum. Seu login, identidade e principal não mudam. Os valores para copiar abaixo continuam disponíveis.",
  ethConnectButton: "Conectar minha carteira Ethereum",
  ethConnecting: "Conectando…",
  ethConnectedLabel: "Endereço Ethereum conectado",
  ethNetworkLabel: "Rede",
  ethNetworkMainnet: "Ethereum mainnet",
  ethNetworkUnknown: (id: string) => `Cadeia ${id}`,
  ethDisconnect: "Desconectar",
  ethWrongNetwork: (network: string) =>
    `O MetaMask está em ${network}. Este depósito exige a Ethereum mainnet.`,
  ethSwitchNetwork: "Mudar para a Ethereum mainnet",
  ethSwitching: "Mudando de rede…",
  ethNoWallet:
    "O MetaMask não foi detectado neste navegador. Instale-o e recarregue esta página.",
  ethInstallLink: "Obter o MetaMask",
  ethConnectRefused:
    "O pedido de conexão foi recusado no MetaMask. Nada foi alterado.",
  ethRequestPending:
    "Já há um pedido do MetaMask aberto. Abra o MetaMask para respondê-lo.",
  ethConnectFailed: (detail: string | undefined) =>
    detail
      ? `Não foi possível conectar a carteira: ${detail}`
      : "Não foi possível conectar a carteira.",
  ethAmountLabel: (symbol: string) => `Valor a depositar (${symbol})`,
  ethAmountHint: "Use . ou , como separador decimal.",
  ethAmountInvalid: "Informe um valor válido maior que zero.",
  ethBelowMinimum: (min: string) =>
    `O valor está abaixo do depósito mínimo de ${min}.`,
  ethBalanceLoading: "Lendo o saldo da carteira…",
  ethBalanceUnavailable: "Não foi possível ler o saldo da carteira.",
  ethBalanceLine: (amount: string) => `Saldo da carteira: ${amount}`,
  ethBalanceCovers: "O saldo cobre este valor.",
  ethInsufficient: (balance: string) =>
    `Saldo insuficiente. A carteira tem ${balance}.`,
  ethGasNote:
    "Você paga a taxa de gas do Ethereum em ETH. O MetaMask pede que você confirme cada etapa.",
  ethSendNative: (symbol: string) => `Depositar ${symbol} com o MetaMask`,
  ethSendErc20: (symbol: string) =>
    `Aprovar e depositar ${symbol} com o MetaMask`,
  ethSending: "Aguardando o MetaMask…",
  ethStepsAria: "Etapas do depósito",
  ethStepReset: (symbol: string) =>
    `Redefinir a autorização anterior de ${symbol}`,
  ethStepApprove: (symbol: string) =>
    `Aprovar ${symbol} para o contrato helper`,
  ethStepDeposit: "Enviar o depósito ao contrato helper",
  ethStepPending: "Aguardando",
  ethStepActive: "Confirme no MetaMask",
  ethStepConfirming: "Aguardando a confirmação do Ethereum",
  ethStepDone: "Concluído",
  ethStepSkipped: "Ignorado: a autorização existente cobre o valor",
  ethStepFailed: "Falhou",
  ethSentTitle: "Transação de depósito enviada",
  ethSentTracking:
    "O acompanhamento do depósito abaixo a reconhece quando o Ethereum finalizar a transação.",
  ethTxHash: "Hash da transação Ethereum",
  ethApprovalHash: "Hash da transação de aprovação",
  ethNewDeposit: "Preparar outro depósito",
  ethTxRejected: "A transação foi rejeitada no MetaMask. Nada foi enviado.",
  ethTxFailed: (detail: string | undefined) =>
    detail ? `A transação falhou: ${detail}` : "A transação falhou.",
  ethTxReverted:
    "O Ethereum reverteu a transação. Verifique-a no Etherscan antes de tentar novamente.",
  ethTxInsufficientGas:
    "A carteira não tem ETH suficiente para o valor e a taxa de gas.",
  ethTxTimeout:
    "A confirmação está demorando mais que o esperado. Verifique a transação no Etherscan e tente novamente.",
  ethContractInvalid:
    "O endereço do contrato helper nas instruções de depósito não é válido. Nada foi enviado.",
};

export default ptBR;
