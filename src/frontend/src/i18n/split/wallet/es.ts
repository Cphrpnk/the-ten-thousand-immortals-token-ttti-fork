import type en from "./en";

const es: typeof en = {
  // Page
  title: "Billetera",
  intro: "Conecte su wallet, consulte sus saldos y envíe o reciba tokens.",
  activeIdentity: "Identidad activa",
  connectedWith: (source: string) => `Conectado con ${source}`,
  noWalletYet: "Todavía no hay ningún wallet conectado",
  account: "Cuenta",
  notConnected: "No conectado",
  copy: "Copiar",
  signOutIi: "Cerrar sesión de II",
  connectIi: "Conectar Internet Identity",
  disconnectPlug: "Desconectar Plug",
  connectPlug: "Conectar Plug",
  plugNotDetected:
    "No se detectó la extensión Plug. Instale Plug para conectar un wallet de navegador.",
  balances: "Saldos",
  tokensUnavailable:
    "Lista de tokens no disponible. Los ledgers no respondieron.",
  retry: "Reintentar",
  noTokens: "Todavía no hay tokens disponibles para este wallet.",
  toastAccountCopiedClipboard: "Cuenta copiada al portapapeles",
  toastCopyFailed: "No se pudo copiar la cuenta",
  toastPlugConnected: "Wallet Plug conectado",
  toastPlugConnectFailed: "No se pudo conectar Plug",
  toastPlugDisconnected: "Wallet Plug desconectado",
  disconnectWallet: (name: string) => `Desconectar ${name}`,
  toastWalletDisconnected: (name: string) => `${name} desconectado`,
  toastIiSignedOut: "Sesión de Internet Identity cerrada",
  // Token balance card
  refreshBalance: (symbol: string) => `Actualizar el saldo de ${symbol}`,
  connectToViewBalance: "Conecte un wallet para ver este saldo.",
  balanceUnavailable: "Saldo no disponible. El ledger no respondió.",
  // Send panel
  send: "Enviar",
  sending: "Enviando…",
  sendDescription: "Envíe tokens desde su wallet conectado.",
  token: "Token",
  selectToken: "Seleccione un token",
  recipientPrincipal: "Destinatario (principal o cuenta ICRC-1)",
  amount: "Importe",
  fee: "Comisión:",
  balanceSuffix: (amount: string, symbol: string) =>
    ` · Saldo: ${amount} ${symbol}`,
  sendConnectHint:
    "Inicie sesión con Internet Identity o conecte OISY, NFID Wallet o Plug para enviar tokens.",
  errConnectWallet: "Conecte un wallet antes de enviar.",
  errSelectToken: "Seleccione un token para enviar.",
  errRecipient:
    "Introduzca un principal o una cuenta ICRC-1 válidos (principal-checksum.subcuenta).",
  errAmount: (symbol: string) => `Introduzca un importe de ${symbol} válido.`,
  errInsufficient: (symbol: string, have: string, need: string) =>
    `Saldo de ${symbol} insuficiente. Tiene ${have} ${symbol}, pero necesita ${need} ${symbol}, comisión incluida.`,
  errTransferFailed: "No se pudo completar la transferencia.",
  errBadFee: "El ledger rechazó la comisión. Actualice e inténtelo de nuevo.",
  errInsufficientFunds: "Saldo insuficiente para esta transferencia.",
  errTooOld: "La transferencia ha caducado. Inténtelo de nuevo.",
  errCreatedInFuture:
    "La marca de tiempo de la transferencia no es válida. Inténtelo de nuevo.",
  errDuplicate: "Esta transferencia ya se envió.",
  errTemporarilyUnavailable:
    "El ledger no está disponible temporalmente. Inténtelo de nuevo en breve.",
  errGeneric: "El ledger rechazó la transferencia.",
  sentSuccess: (amount: string, symbol: string, to: string) =>
    `Se enviaron ${amount} ${symbol} a ${to}.`,
  toastSent: (symbol: string) => `${symbol} enviados`,
  // Receive panel
  receive: "Recibir",
  receiveDescription: "Comparta su cuenta para recibir tokens.",
  receiveConnectHint: "Conecte un wallet para ver su cuenta.",
  copied: "Copiado",
  copyAccount: "Copiar cuenta",
  receivingTo: (symbol: string) => `Recepción de ${symbol} en esta cuenta.`,
  toastAccountCopied: "Cuenta copiada",
  // BTC → ckBTC panel
  btcFact: (minDeposit: string, confirmations: string) =>
    `Depósito mínimo ${minDeposit} · ${confirmations} confirmaciones de Bitcoin · los ckBTC llegan a su wallet, sin comisión de la app, sin creación de TTI.`,
  btcCreditedTo: (wallet: string) =>
    `Los ckBTC de esta dirección se abonan en ${wallet}.`,
  btcWalletBalance: (wallet: string) => `Saldo de ckBTC de ${wallet}`,
  btcSignatureEachCheck: (wallet: string) =>
    `${wallet} pide una firma en cada verificación.`,
  btcBalanceUnavailable: "No disponible",
  btcAddressLabel: "Su dirección Bitcoin",
  btcGetAddress: "Obtener mi dirección Bitcoin",
  // Delivery address reminder
  deliveryTitle: "No hay ninguna dirección de entrega guardada",
  deliveryBody: (symbol: string) =>
    `Si lo desea, añada el Principal ID que recibirá más adelante sus tokens ${symbol}. Puede cambiarlo en cualquier momento.`,
  deliveryAdd: "Añadir dirección de entrega",
  // Purchase history
  historyTitle: "Historial de compras",
  historyDate: "Fecha",
  historyStatus: "Estado",
  historyPaidToken: "Token pagado",
  historyPaid: "Cantidad pagada (comisión incluida)",
  historyFee: "Comisión",
  historyNet: "Importe neto intercambiado (sin comisión)",
  historyReceived: "TTI recibidos",
  historyRatioTttiPerPaid: "TTI por 1 token pagado",
  historyRatioPaidPerTtti: "Token pagado por 1 TTI",
  historyStatusCompleted: "Completada",
  historyStatusFailed: "Fallida",
  historyStatusRefunded: "Reembolsada",
  historyStatusRefundFailed: "Reembolso fallido",
  historyStatusRefundReview: "Reembolso en revisión",
  historyShowDetails: "Mostrar detalles",
  historyHideDetails: "Ocultar detalles",
  historyRecipient: "Dirección del destinatario",
  historyPaymentBlock: "Bloque de pago",
  historyMintBlock: "Bloque de creación",
  historyUnavailable: "No disponible",
  historyEmpty: "Todavía no hay compras.",
  historyLoading: "Cargando el historial de compras…",
  historyError: "Historial de compras no disponible. El canister no respondió.",
  // Summary, token list and history (OISY-like layout)
  totalValue: "Valor total",
  swap: "Intercambiar",
  tokens: "Tokens",
  priceHourlyAverage: "precio consolidado",
  isMarketPrice: "Mercado",
  isReservePrice: "Reserva",
  isPriceNote:
    "El valor de mercado es el valor LP del DEX. El valor de reserva es el valor prudencial del protocolo.",
  refreshPrice: "Actualizar el precio consolidado del TTI",
  totalNote:
    "El TTI se valora al precio consolidado (promedio de la hora), que se vuelve a leer cuando lo actualizas. Los tokens sin cotización en USD no se contabilizan.",
  reserveLink: "Ceder TTI contra la garantía",
  tttiUnvalued:
    "El precio consolidado no está disponible, por lo que el TTI no se valora.",
  historyButton: "Historial",
  buy: "Comprar",
  advancedTransfer: "Transferencia avanzada",
  toastBuyCopied: "Dirección copiada: pégala en Onramper",
  tokenActions: (symbol: string) => `Acciones de ${symbol}`,
  tokenHistoryTitle: (symbol: string) => `Historial de ${symbol}`,
  walletHistoryTitle: "Historial",
  movementsTitle: "Movimientos de TTI",
  movementSent: "Enviado",
  movementReceived: "Recibido",
  movementMinted: "Creado",
  movementApproval: "Autorización",
  movementFrom: "De",
  movementTo: "A",
  movementsEmpty: "Todavía no hay movimientos de TTI.",
  movementsLoading: "Cargando los movimientos de TTI…",
  movementsError: "Movimientos de TTI no disponibles. El ledger no respondió.",
  movementsConnect: "Conecte un wallet para ver los movimientos de TTI.",
  pagePrevious: "Anterior",
  pageNext: "Siguiente",
  pageNumber: (page: string) => `Página ${page}`,
  purchasesNeedIi:
    "El historial de compras está disponible con Internet Identity.",
  purchasesPaidWith: (symbol: string) => `Compras pagadas con ${symbol}`,
  accountOnDashboard: (symbol: string) =>
    `Su cuenta ${symbol} en el ICP Dashboard`,
  // ICRC-1 recipient account (Send panel)
  errRecipientPrincipal: "El principal de la dirección no es válido.",
  errRecipientChecksumFormat:
    "El checksum debe tener 7 caracteres base32 entre el principal y el punto.",
  errRecipientChecksum:
    "El checksum de la dirección no coincide. Revise la dirección. No se envió nada.",
  errRecipientHex:
    "La subcuenta después del punto solo puede contener caracteres hexadecimales (0-9, a-f).",
  errRecipientHexCase:
    "Escriba la subcuenta después del punto en hexadecimal en minúsculas.",
  errRecipientHexLength:
    "La subcuenta supera los 32 bytes (64 caracteres hexadecimales).",
  errRecipientLeadingZeros:
    "Dirección no canónica: la subcuenta después del punto empieza con ceros. Quite los ceros iniciales.",
  errRecipientZeroSub:
    "Dirección no canónica: una subcuenta toda en ceros se escribe solo con el principal.",
  errSubaccountField:
    "El campo de subcuenta admite hasta 64 caracteres hexadecimales (0-9, a-f).",
  errSubaccountConflict:
    "La dirección y el campo de subcuenta indican subcuentas distintas. Vacíe uno de los dos.",
  subaccountLabel: "Subcuenta (hex)",
  subaccountOptional: "(opcional)",
  subaccountHint:
    "Hasta 32 bytes (64 caracteres hexadecimales), completados con ceros a la izquierda. Se usa cuando el destinatario es solo un principal.",
  recipientPreviewTitle: "La transferencia va a",
  recipientOwner: "Propietario",
  recipientSubaccount: "Subcuenta",
  recipientDefaultSub: "predeterminada",
  appAccountCustody: (symbol: string) => `Custodia DEX · ${symbol}`,
  appAccountPool: (id: string) => `Pool DEX n.º ${id}`,
  appAccountUserDeposit: (user: string) => `Cuenta de depósito DEX de ${user}`,
  appAccountRequest: "Depósitos de solicitudes de pares DEX",
  appAccountProtocolFees: "Comisiones del protocolo DEX",
  appAccountInjection: "Inyección de liquidez permanente",
  appAccountMintFee: "Cuenta de comisiones del mint",
  appAccountCyclesReserve: "Reserva de ciclos",
  appAccountFeeCollector: "Recaudador de comisiones de transferencia TTI",
  appAccountContract: "Contrato TTI (dirección de mint)",
  appAccountOther: "Cuenta del contrato TTI",
  feeModeLabel: "Comisión de transferencia",
  feeIncluded: "Comisión incluida",
  feeOnTop: "Comisión aparte",
  feeIncludedHint:
    "La comisión se descuenta del importe introducido: el destinatario recibe el importe menos la comisión.",
  feeOnTopHint:
    "La comisión se suma al importe introducido: el destinatario recibe el importe introducido.",
  summaryTyped: "Importe introducido",
  summaryFee: "Comisión del ledger",
  summaryReceived: "El destinatario recibe",
  summaryTotal: "Total debitado",
  errAmountBelowFee: (fee: string, symbol: string) =>
    `Con la comisión incluida, el importe debe ser mayor que la comisión del ledger (${fee} ${symbol}).`,
};

export default es;
