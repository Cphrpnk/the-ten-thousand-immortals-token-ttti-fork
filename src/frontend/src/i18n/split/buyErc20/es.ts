import type en from "./en";

const es: typeof en = {
  optionSymbol: "USDT/USDC/ETH",
  optionHint: "vía Ethereum",
  pathTitle: "Depositar USDT, USDC o ETH desde Ethereum",
  introPurchase: (ttti) =>
    `Envíe USDT, USDC o ETH desde Ethereum al contrato auxiliar con su subcuenta de depósito personal. El depósito se convierte en ckUSDT, ckUSDC o ckETH en ICP y después acuña ${ttti} con el botón Mint.`,
  introWallet:
    "Envíe USDT, USDC o ETH desde Ethereum al contrato auxiliar con su subcuenta de monedero personal. El depósito se convierte en ckUSDT, ckUSDC o ckETH y se acredita en su monedero.",
  pickToken: "Token que desea depositar",
  instructionsTitle: "Instrucciones de depósito",
  helperContract: "Dirección del contrato auxiliar (Ethereum)",
  destinationPrincipal: "Principal de destino (ICP)",
  principalBytes32: "Principal de destino, forma de 32 bytes",
  subaccountHex: "Subcuenta de depósito (hexadecimal)",
  subaccountBytes32: "Subcuenta de depósito, forma de 32 bytes",
  tokenContract: (symbol) => `Contrato del token ${symbol} (Ethereum)`,
  copyAria: (label, value) => `Copiar ${label}: ${value}`,
  copied: "Copiado",
  clickToCopy: "Haga clic en un valor para copiarlo.",
  copiedToast: (label) => `${label} copiado`,
  copyFailedToast: "No se pudo copiar. Seleccione el valor y cópielo a mano.",
  helperMissing: "La dirección del contrato auxiliar aún no está disponible.",
  infoLoading: "Cargando las instrucciones de depósito…",
  infoLoadFailed: "No se pudieron cargar las instrucciones de depósito.",
  retry: "Reintentar",
  noteSteps:
    "Use estos valores como destino cuando llame a la función de depósito del contrato auxiliar.",
  noteFee: "La comisión de la transacción de Ethereum la paga usted en ETH.",
  noteMinimum: (amount) =>
    `Depósito mínimo: ${amount}. Un depósito menor no se convierte.`,
  noteRisk:
    "Enviar cualquier otro token, o ETH, al contrato es bajo su propio riesgo y puede no ser recuperable.",
  nativeEthNote:
    "El ETH es nativo y no tiene contrato de token. Envíelo con la función de depósito de ETH del contrato auxiliar, usando los valores anteriores.",
  nativeEthRisk:
    "Un envío de ETH al contrato auxiliar mediante una transferencia simple no se acredita y puede no ser recuperable. Enviar cualquier otro token es bajo su propio riesgo.",
  flowPurchase: (ck, ttti) => `${ck} → ${ttti} (compra)`,
  flowWallet: (ck, from) => `${from} → ${ck} (monedero)`,
  progressAria: "Progreso del depósito de Ethereum",
  stepDetected: "Transacción de Ethereum detectada",
  stepConfirmations: "Esperando confirmaciones",
  stepReceived: (ck) => `${ck} recibido`,
  stepMinting: (ttti) => `Acuñando ${ttti}`,
  finalDelivered: "Entregado",
  finalRefunded: "Reembolsado",
  finalWallet: (ck) => `${ck} acreditado en su monedero`,
  keepPageOpen:
    "Mantenga esta página abierta hasta que se detecte su depósito.",
  noDepositYet: "Aún no se ha detectado ningún depósito.",
  waitingNewTransfer: "Esperando una nueva transferencia.",
  lastChecked: (time) => `Última comprobación: ${time}`,
  notYet: "todavía no",
  check: "Comprobar ahora",
  checking: "Comprobando…",
  depositNumber: (n) => `Depósito ${n}`,
  depositFinished: (n, stage) => `Depósito ${n}: ${stage}`,
  waitForNew: "Esperar un nuevo depósito",
  earlierDeposits: "Depósitos anteriores",
  otherDeposits: "Otros depósitos",
  detectedOn: (time) => `Detectado: ${time}`,
  amountPaid: "Depositado",
  amountFee: "Comisión",
  amountNet: "Neto",
  amountReceived: (ttti) => `${ttti} recibido`,
  amountRefunded: "Reembolsado",
  ethTransaction: "Transacción de Ethereum",
  viewOnEtherscan: "Ver en Etherscan",
  icpTransaction: (ck) => `Transacción del libro mayor de ${ck}`,
  errValueTooSmall: (min) =>
    `El depósito es inferior al mínimo de ${min} y no se convirtió.`,
  errMinterUnavailable:
    "El minter de Ethereum no está disponible. La próxima comprobación lo reintentará.",
  errTokenNotSupported: "El minter no admite este token.",
  errReceivingWalletNotConfigured:
    "El monedero receptor no está configurado. No se acuñó nada.",
  errRefundFailed: "El reembolso automático falló.",
  errUnrecoverable: (message) =>
    message ? `El depósito falló: ${message}` : "El depósito falló.",
  errOther: (message) =>
    message ? `Error: ${message}` : "Se produjo un error.",
  conversionCauseLine: (cause) => `Causa: ${cause}`,
  heldNote: (amount) => `El contrato retiene ${amount} hasta que pulse Mint.`,
  refundedTitle: (amount) => `Reembolsado: ${amount}`,
  refundedDetail:
    "Se rechazó la acuñación y se devolvió el depósito. No se acuñó nada.",
  refundLedgerFee: (fee) =>
    `Comisión del libro mayor de ICP deducida del reembolso: ${fee}.`,
  refundConvertBack: (ck, eth) =>
    `El reembolso se paga en ${ck} en ICP. Convertir ${ck} de nuevo a ${eth} en Ethereum corre por su cuenta.`,
  refundCause: (cause) => `Causa: ${cause}`,
  refundTxLabel: (ck) => `Transacción de reembolso de ${ck}`,
  refundSending: "El reembolso se está enviando.",
  refundRetrying:
    "La transferencia del reembolso falló y se reintenta automáticamente.",
  refundFailed: (amount) =>
    `El reembolso automático de ${amount} falló. El importe queda registrado para su revisión.`,
  failMinterUnavailable:
    "El minter de Ethereum no está disponible. Inténtelo de nuevo en un momento.",
  failTokenNotSupported: "Este token no está admitido.",
  failAnonymous: "Inicie sesión para usar el depósito de Ethereum.",
  failPurchaseInProgress:
    "Ya hay una compra en curso. Inténtelo de nuevo cuando termine.",
  failAckRequired: "Acepte primero los términos del monedero.",
  requestFailed: "La solicitud falló. No se cobró nada.",
  errorTitle: "Depósito de Ethereum",
  convertFailedTitle: "Se rechazó la acuñación",
  convertNothingTaken: "No se movieron fondos.",
  convertDelivered: (amount) => `Entregado: ${amount}`,
  convertRefunded: (amount) => `Reembolsado: ${amount}`,
  convertStillHeld: (amount) => `Aún retenido por el contrato: ${amount}`,
  convertNothing: "No hay nada que acuñar con este depósito.",
  converting: (ck: string) => `Convirtiendo ${ck} retenido…`,
  tokenFormNote: (ck: string) =>
    `Este saldo se acuña desde el formulario de pago en ${ck}, que se abre al pulsar Mint.`,
  historyTitle: (token: string) => `Depósitos de Ethereum (${token})`,
  pendingStatus: "Hay un depósito de Ethereum en curso.",
  waitingStatus: "Hay una dirección de depósito de Ethereum activa.",
  pendingLink: "Abrir el depósito",
  waitingLink: "Abrir el depósito",
  walletTitle: "Depositar USDT, USDC o ETH desde Ethereum",
  walletFact: (min) =>
    `La comisión de la transacción de Ethereum la paga usted en ETH. Depósito mínimo: ${min}.`,
  walletCredited: (name) => `Los tokens se acreditan en su cuenta de ${name}.`,
  walletBalance: (name) => `Saldo de ${name}`,
  balanceUnavailable: "no disponible",
  signatureNote: (name) =>
    `${name} le pide aprobar cada comprobación. Use Comprobar ahora cuando quiera una.`,
  alertDeliveredTitle: "Depósito de Ethereum entregado",
  alertDeliveredText: (amount) => `Ha recibido ${amount}.`,
  alertRefundedTitle: "Depósito de Ethereum reembolsado",
  alertRefundedText: (amount) => `Se le devolvieron ${amount}.`,
  alertViewHistory: "Ver historial",
  alertViewDeposit: "Ver depósito",
  // Native ETH and ckETH
  pickerNative: "nativo",
  pickerErc20: "ERC-20",
  tokenTitle: (eth) => `Depositar ${eth} desde Ethereum`,
  nativeEthSteps:
    "Llame a la función de depósito de ETH del contrato auxiliar con los valores de principal y subcuenta anteriores, y envíe el importe como valor de la transacción.",
  nativeEthNoApproval: "No se necesita aprobar ningún token para ETH.",
  nativeEthMainnet:
    "Solo se acredita el ETH enviado en la red principal de Ethereum.",
  ckEthLedgerFee: (fee) =>
    `Comisión de transferencia del ledger ckETH: ${fee}.`,
  ethRateTitle: "Tasa ETH/USD",
  ethRateValue: (rate) => `1 ETH = ${rate}`,
  ethRateMissing:
    "La tasa ETH/USD no está disponible o ha caducado. Los equivalentes en USD se muestran como un guion.",
  refundNativeEth:
    "Un depósito de ETH se reembolsa como ckETH en ICP, menos la comisión del ledger ckETH.",
  ckEthWalletNote: (fee) =>
    `ckETH es el token del ledger de ICP respaldado 1:1 por ETH. Tiene 18 decimales y una comisión de transferencia de ${fee}.`,
  ckEthReceiveNote:
    "Para recibir ETH desde Ethereum como ckETH, use el depósito de Ethereum.",
  ckEthOpenDeposit: "Depositar ETH desde Ethereum",
  // Ethereum wallet (MetaMask) signing
  ethPanelTitle: "Firma el depósito con tu wallet de Ethereum",
  ethPanelIntro:
    "Opcional. MetaMask solo firma el depósito de Ethereum. Tu inicio de sesión, identidad y principal no cambian. Los valores para copiar de abajo siguen disponibles.",
  ethConnectButton: "Conectar mi wallet de Ethereum",
  ethConnecting: "Conectando…",
  ethConnectedLabel: "Dirección de Ethereum conectada",
  ethNetworkLabel: "Red",
  ethNetworkMainnet: "Ethereum mainnet",
  ethNetworkUnknown: (id: string) => `Cadena ${id}`,
  ethDisconnect: "Desconectar",
  ethWrongNetwork: (network: string) =>
    `MetaMask está en ${network}. Este depósito requiere Ethereum mainnet.`,
  ethSwitchNetwork: "Cambiar a Ethereum mainnet",
  ethSwitching: "Cambiando de red…",
  ethNoWallet:
    "No se detectó MetaMask en este navegador. Instálalo y recarga esta página.",
  ethInstallLink: "Obtener MetaMask",
  ethConnectRefused:
    "La solicitud de conexión fue rechazada en MetaMask. Nada ha cambiado.",
  ethRequestPending:
    "Ya hay una solicitud de MetaMask abierta. Abre MetaMask para responderla.",
  ethConnectFailed: (detail: string | undefined) =>
    detail
      ? `No se pudo conectar la wallet: ${detail}`
      : "No se pudo conectar la wallet.",
  ethAmountLabel: (symbol: string) => `Importe a depositar (${symbol})`,
  ethAmountHint: "Usa . o , como separador decimal.",
  ethAmountInvalid: "Introduce un importe válido mayor que cero.",
  ethBelowMinimum: (min: string) =>
    `El importe es inferior al depósito mínimo de ${min}.`,
  ethBalanceLoading: "Leyendo el saldo de la wallet…",
  ethBalanceUnavailable: "No se pudo leer el saldo de la wallet.",
  ethBalanceLine: (amount: string) => `Saldo de la wallet: ${amount}`,
  ethBalanceCovers: "El saldo cubre este importe.",
  ethInsufficient: (balance: string) =>
    `Saldo insuficiente. La wallet tiene ${balance}.`,
  ethGasNote:
    "Pagas la comisión de gas de Ethereum en ETH. MetaMask te pide confirmar cada paso.",
  ethSendNative: (symbol: string) => `Depositar ${symbol} con MetaMask`,
  ethSendErc20: (symbol: string) =>
    `Aprobar y depositar ${symbol} con MetaMask`,
  ethSending: "Esperando a MetaMask…",
  ethStepsAria: "Pasos del depósito",
  ethStepReset: (symbol: string) =>
    `Restablecer la autorización anterior de ${symbol}`,
  ethStepApprove: (symbol: string) =>
    `Aprobar ${symbol} para el contrato helper`,
  ethStepDeposit: "Enviar el depósito al contrato helper",
  ethStepPending: "En espera",
  ethStepActive: "Confirma en MetaMask",
  ethStepConfirming: "Esperando la confirmación de Ethereum",
  ethStepDone: "Hecho",
  ethStepSkipped: "Omitido: la autorización existente cubre el importe",
  ethStepFailed: "Error",
  ethSentTitle: "Transacción de depósito enviada",
  ethSentTracking:
    "El seguimiento del depósito de abajo la recoge cuando Ethereum finaliza la transacción.",
  ethTxHash: "Hash de la transacción de Ethereum",
  ethApprovalHash: "Hash de la transacción de aprobación",
  ethNewDeposit: "Preparar otro depósito",
  ethTxRejected: "La transacción fue rechazada en MetaMask. No se envió nada.",
  ethTxFailed: (detail: string | undefined) =>
    detail ? `La transacción falló: ${detail}` : "La transacción falló.",
  ethTxReverted:
    "Ethereum revirtió la transacción. Compruébala en Etherscan antes de volver a intentarlo.",
  ethTxInsufficientGas:
    "La wallet no tiene suficiente ETH para el importe y la comisión de gas.",
  ethTxTimeout:
    "La confirmación tarda más de lo esperado. Comprueba la transacción en Etherscan y vuelve a intentarlo.",
  ethContractInvalid:
    "La dirección del contrato helper en las instrucciones de depósito no es válida. No se envió nada.",
};

export default es;
