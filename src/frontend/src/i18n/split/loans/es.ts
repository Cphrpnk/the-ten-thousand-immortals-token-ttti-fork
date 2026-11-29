import type en from "./en";

const es: typeof en = {
  title: "Préstamos",
  summary:
    "Pide prestado con tus TTTI-T en garantía, pagado directamente en tu billetera. Tus TTTI-T vuelven cuando reembolsas.",
  howTitle: "Cómo funciona",
  ruleValue:
    "Un TTTI-T en garantía vale lo menor entre su precio de mercado (promedio de 30 minutos) y el piso de la reserva.",
  ruleLimits:
    "Pides prestado hasta el 80 % de ese valor. Por defecto, se toman de tu billetera solo los TTTI-T necesarios para quedar en el 50 %. Al 90 %, el préstamo se liquida por completo: la garantía se conserva y la deuda se cancela.",
  rulePayment:
    "El préstamo se paga en los tokens de la reserva. Tu deuda sigue a la reserva: reembolsas en sus tokens del día.",
  ruleInterest:
    "Los intereses se calculan cada hora y se toman de la garantía, en TTTI-T. La tasa sube a medida que se usa más capacidad de préstamo.",
  ruleLenders:
    "Para prestar, usa Presta desde tus pools o pulsa Prestar en una de tus posiciones de pool TTTI-T. Sigue en su pool y conserva sus comisiones, y cobra los intereses, añadidos cada día a tu saldo del intercambio. Cada TTTI-T prestado tiene la misma parte de los intereses.",
  ruleExit:
    "Una posición prestada puede dejar de prestar (se queda en su pool) o retirarse en cualquier momento. Se libera parte por parte a medida que se libera liquidez prestada, primero la solicitud más antigua; las partes retiradas llegan a tu billetera una vez al día. Lo que sigue prestado sigue ganando.",
  marketLoading: "Cargando el mercado de préstamos…",
  marketLoadError: "No se pudo cargar el mercado de préstamos.",
  retryButton: "Reintentar",
  collateralValueLabel: "Valor de un TTTI-T en garantía",
  rateLabel: "Tasa de interés (anual)",
  useLabel: "Capacidad de préstamo usada",
  noValue: "—",
  closedNotice: (reason: string) =>
    `Los préstamos están cerrados por ahora: ${reason}`,
  closedRate: (symbol: string) =>
    `no hay tasa utilizable para ${symbol} en la reserva`,
  closedNoCirculation: "todavía no hay TTTI-T en circulación",
  closedNoPrice: "todavía no hay precio del TTTI-T (ningún pool abierto)",
  closedNoCapacity: "todavía no hay ninguna posición de pool prestada",
  closedHalfLent: "la mitad de la reserva ya está prestada",
  signInPrompt: "Inicia sesión para pedir prestado o prestar.",
  myLoanTitle: "Mi préstamo",
  collateralLabel: "Garantía",
  debtLabel: "Adeudado",
  ratioLabel: "Deuda / valor de la garantía",
  ratioHint: "Préstamo hasta el 80 %, liquidación al 90 %",
  liquidationLabel: "Liquidación",
  liquidationAtPrice: (price: string) =>
    `si el precio del TTTI-T baja a ${price}`,
  liquidationAtDebt: (amount: string) => `si la deuda llega a ${amount}`,
  interestPaidLabel: "Intereses pagados hasta ahora",
  repayTitle: "Reembolsar",
  repayAll: "Reembolsar todo",
  repayShare: (percent: string) => `Reembolsar ${percent}`,
  repayNote: (lines: string) =>
    `Se toma de tu billetera en los tokens de la reserva del día (todo, hoy: ${lines}). La garantía por encima del 50 % vuelve a tu billetera.`,
  borrowTitle: "Pedir prestado",
  amountLabel: "Monto a pedir prestado (USD)",
  maxButton: "Máx.",
  maxBorrowNote: (amount: string) => `Puedes pedir prestado hasta ${amount}.`,
  previewTitle: "Recibes",
  previewCollateral: (amount: string) =>
    `Tomado de tu billetera como garantía: ${amount}`,
  previewNoCollateral: "Tu garantía ya lo cubre.",
  previewOwed: (amount: string) => `Adeudado: ${amount}`,
  previewRatio: (ratio: string) => `Deuda / valor de la garantía: ${ratio}`,
  previewLiquidation: (price: string) => `Precio de liquidación: ${price}`,
  previewRate: (rate: string) => `Tasa después de este préstamo: ${rate} anual`,
  borrowButton: "Pedir prestado",
  approving: "Firmando la autorización…",
  sending: "Enviando…",
  borrowDone: "Listo. Los tokens van en camino a tu billetera.",
  repayDone: (amount: string) => `${amount} reembolsados.`,
  repayReturned: (amount: string) => `${amount} de vuelta en tu billetera.`,
  repayClosed: (amount: string) =>
    `Préstamo cerrado. ${amount} de vuelta en tu billetera.`,
  payoutPending: "Aún en camino; el envío se reintenta automáticamente.",
  lendTitle: "Prestar",
  lendIntro:
    "Se presta desde tus posiciones de pool TTTI-T: pulsa Prestar en una de ellas. Tus posiciones prestadas aparecen aquí.",
  lendOpenPools: "Mis posiciones de pool",
  lendPoolsTitle: "Presta desde tus pools",
  lendPoolsAvailable: (amount: string) =>
    `${amount} disponibles para prestar en tus posiciones TTTI-T.`,
  lendPercentSummary: (percent: string, amount: string) =>
    `${percent} % · ${amount}`,
  lendSubmit: (amount: string) => `Prestar ${amount}`,
  lendDoneAmount: (amount: string) => `Prestado ${amount}.`,
  lendNothing: "No hay TTTI-T libres para prestar.",
  lendingPartial: (lent: string, unlent: string) =>
    `Prestado ${lent} · ${unlent} aún libres`,
  lendingWithdrawSoon: (amount: string) =>
    `${amount} se enviarán a tu billetera en el próximo pago diario.`,
  noLentPositions: "Ninguna de tus posiciones presta todavía.",
  positionLine: (id: string, ttti: string) => `Posición #${id} · ${ttti}`,
  lendButton: "Prestar",
  lendHint:
    "Gana los intereses de los prestatarios con la misma parte que cada TTTI-T prestado. La posición sigue en su pool y conserva sus comisiones.",
  lendingBadge: "Prestada",
  lendingPending: (amount: string) => `Intereses por llegar hoy: ${amount}`,
  lendingEarned: (amount: string) => `Intereses ganados: ${amount}`,
  lendingWaiting: (rank: string) =>
    `Saliendo: n.º ${rank} en la fila, se envía a tu billetera al ser reemplazada`,
  lendingExitHint:
    "Prestada: Dejar de prestar la mantiene en el pool, Retirar la saca. En ambos casos espera a que otra liquidez prestada la reemplace.",
  lendingMultiplier: (x: string) => `Parte de los intereses: ${x}`,
  lendingStopping: (rank: string) =>
    `Deteniéndose: n.º ${rank} en la fila, se queda en el pool al ser reemplazada`,
  stopLendingButton: "Dejar de prestar",
  stopLendingDone: "Esta posición ya no presta; se queda en su pool.",
  stopLendingQueued: (rank: string) =>
    `Parada solicitada: n.º ${rank} en la fila. Deja de prestar en cuanto otra liquidez prestada la reemplace.`,
  keepLendingButton: "Seguir prestando",
  lendDone: "Esta posición ahora presta.",
  keepLendingDone: "Esta posición sigue prestando.",
  historyTitle: "Historial de préstamos",
  noHistory: "Nada por ahora.",
  eventBorrowed: (amount: string) => `Préstamo de ${amount}`,
  eventRepaid: (amount: string) => `Reembolso de ${amount}`,
  eventClosed: (amount: string) => `Préstamo cerrado, ${amount} devueltos`,
  eventLiquidated: (amount: string, debt: string) =>
    `Liquidado: ${amount} conservados por una deuda de ${debt}`,
  eventEngaged: (id: string) => `Posición #${id} prestada`,
  eventExitQueued: (id: string) =>
    `Posición #${id}: fin del préstamo solicitado`,
  eventReleased: (id: string) => `Posición #${id}: préstamo terminado`,
  errAnonymous: "Inicia sesión primero.",
  errAcknowledgement: "Acepta primero los términos de la billetera.",
  errSalesPaused: "Los préstamos están en pausa.",
  errDexPaused: "El intercambio está en pausa; inténtalo más tarde.",
  errInProgress: "Hay otra operación en curso; inténtalo en un momento.",
  errAmountTooSmall: "El monto es demasiado pequeño.",
  errNoLoan: "No tienes ningún préstamo.",
  errCollateralLimit: (max: string) =>
    `Es demasiado para tus TTTI-T: como máximo ${max} adeudado.`,
  errCapacity: (amount: string) =>
    `La capacidad de préstamo restante es de ${amount}.`,
  errLiquidity: (amount: string) =>
    `La reserva puede prestar ${amount} más por ahora.`,
  errSlippage: "El monto cambió; revisa la nueva vista previa.",
  errBelowFees: "El monto no cubre las comisiones de red.",
  errTttiBalance: (balance: string, required: string) =>
    `No hay suficientes TTTI-T: ${balance} en la billetera, se necesitan ${required}.`,
  errAllowance: "La autorización no cubre el monto.",
  errPull: (detail: string) => `La transferencia fue rechazada: ${detail}`,
  errRateNotFresh: (symbol: string) =>
    `No se pudo leer la tasa de ${symbol} ahora mismo; inténtalo de nuevo.`,
  errPositionNotFound: "Esta posición ya no existe.",
  errNothingToLend: "No free position is available to lend.",
  errNotOwner: "Esta posición no es tuya.",
  errNotTttiPool: "Solo las posiciones de pools TTTI-T pueden prestar.",
  errAlreadyEngaged: "Esta posición ya presta.",
  errNotEngaged: "Esta posición no presta.",
  errLendingLocked: (date: string) =>
    `Esta posición presta con bloqueo hasta el ${date}; después podrá dejar de prestar.`,
  errTransfer: (detail: string) => `La transferencia falló: ${detail}`,
  errCall: (detail: string) => `Algo salió mal: ${detail}`,
};

export default es;
