import type en from "./en";

const es: typeof en = {
  title: "Ceder TTTI contra la garantía",
  ruleSummary:
    "1 TTTI-T se cede contra la garantía por un máximo de 10 000 USD. Sin comisión del protocolo; las comisiones del ledger se descuentan del importe pagado.",
  rulePayout:
    "El importe pagado es el menor entre 10 000 USD × x y la reserva dividida entre los TTTI-T en circulación fuera del contrato × x, donde x son los TTTI-T cedidos.",
  rulePayment:
    "Se paga en ICP, ckBTC, ckETH, ckUSDC y ckUSDT, en proporción a la composición de la reserva. Una cesión no puede superar los TTTI-T en circulación fuera del contrato.",
  ruleAnyHolder:
    "La reserva de garantía es común a todos los titulares. Cualquier titular puede ceder TTTI contra la garantía, incluido quien nunca hizo mint.",
  ruleMintLock:
    "En un mint, una parte variable m de los TTTI-T se aporta al pool y se bloquea a nombre de quien hace el mint. El relevo la libera como máximo a los 3 meses.",
  ruleMintChoice:
    "Antes de pagar, quien hace el mint elige aportar el resto (1 − m) al pool (opción A) o conservarlo en el wallet (opción B).",
  ruleMintReserve:
    "La reserva de garantía recibe 10 000 USD por cada TTTI-T del que se hace mint, sea cual sea la opción. Se calcula en USD y se mantiene en el token pagado (ICP, ckBTC, ckETH, ckUSDC o ckUSDT), sin conversión.",
  redeemHeldNote:
    "Cualquier TTTI-T en posesión puede cederse contra la garantía por hasta 10 000 USD de la reserva de garantía, incluido el TTTI-T conservado en el wallet con la opción B.",
  signInPrompt: "Inicia sesión para ceder TTTI contra la garantía.",
  loadError: "No se pudieron cargar tus cesiones.",
  retryButton: "Reintentar",
  reserveTitle: "Reserva",
  reserveLoading: "Cargando la reserva…",
  reserveLoadError: "No se pudo cargar la reserva.",
  reserveTotalLabel: "Reserva (USD)",
  reserveTokenLabel: (symbol: string) => `Reserva en ${symbol}`,
  circulationLabel: "TTTI-T en circulación fuera del contrato",
  reservePerTtiLabel: "Reserva por TTTI-T",
  reservePerTtttiNone: "Ningún TTTI-T en circulación",
  requiredLabel: "Requerido (10 000 USD × circulación)",
  invariantLabel: "Invariante",
  invariantHolds: "Reserva al menos igual al importe requerido",
  invariantBroken: "Reserva inferior al importe requerido",
  shortfallLabel: "Déficit",
  shortfallNone: "Ninguno",
  reserveRateMissing: (symbol: string) => `sin tasa para ${symbol}`,
  redeemTitle: "Ceder TTTI contra la garantía",
  redeemIntro:
    "Devuelve TTTI-T contra la reserva de garantía. La vista previa muestra el importe exacto recibido antes de firmar nada.",
  amountLabel: "TTTI-T a ceder",
  amountPlaceholder: "0,0",
  maxButton: "Máx.",
  amountInvalid: "Introduce un importe mayor que cero.",
  redeemButton: "Ceder TTTI contra la garantía",
  redeemingButton: "Cediendo…",
  previewTitle: "Vista previa",
  previewLoading: "Calculando…",
  previewCap: "10 000 USD × x",
  previewReserveShare: "Reserva ÷ circulación fuera del contrato × x",
  previewPaidIn: (symbol: string) => `Pagado en ${symbol}`,
  previewCirculation: "TTTI-T en circulación fuera del contrato",
  previewNet: "Recibes (el menor de los dos)",
  previewUsdNote: "Los valores en USD usan las tasas de esta vista previa.",
  previewLedgerFeeNote:
    "Sin comisión del protocolo; las comisiones del ledger se descuentan del importe pagado.",
  returnedTttiNote:
    "Los TTTI-T devueltos quedan en poder del contrato y salen de la circulación fuera del contrato. No se quema nada.",
  allowanceTitle: "Aprobación de TTTI-T",
  allowanceExplain: (amount: string, fee: string, net: string) =>
    `Devolver TTTI-T requiere una aprobación ICRC-2 solo por el importe devuelto: ${amount}. La comisión del ledger de TTTI-T (${fee}) se toma de este importe; ${net} cuenta para el pago.`,
  allowanceCurrent: (allowance: string) => `Aprobación actual: ${allowance}`,
  allowanceOk: "La aprobación actual cubre esta cesión.",
  allowanceMissing:
    "La aprobación actual no basta. Se solicita antes de la cesión.",
  approvingButton: "Aprobando…",
  allowanceExpiryNote:
    "Una aprobación siempre tiene caducidad. Comprueba el importe y la fecha en tu wallet antes de confirmar.",
  historyTitle: "Mis cesiones",
  historyEmpty: "Aún no hay cesiones.",
  statusCompleted: "Completado",
  statusInProgress: "En curso",
  statusNeedsReview: "Por revisar",
  statusFailed: "Fallido",
  historyReturned: "TTTI-T devueltos",
  historyNet: "Recibido",
  historyPullBlock: "Bloque TTTI-T",
  historyPayoutBlock: "Bloque del pago",
  resultCompleted: (net: string) => `Completado. Recibiste ${net}.`,
  resultInProgress:
    "El pago está en curso. Aparece en la lista de abajo cuando se complete.",
  resultNeedsReview:
    "El pago debe verificarse. Permanece en la lista de abajo con su estado.",
  resultFailed: "El pago no se completó.",
  errAnonymous: "Inicia sesión para ceder TTTI contra la garantía.",
  errSalesPaused: "Las cesiones están en pausa.",
  errAmountTooSmall:
    "El importe es demasiado pequeño para pagarse. La cesión no es posible.",
  errAmountExceedsCirculation: (requested: string, circulation: string) =>
    `El importe ${requested} supera los TTTI-T en circulación fuera del contrato: ${circulation}.`,
  errReserveEmpty: "La reserva está vacía. La cesión no es posible.",
  errRateUnavailable: (symbol: string) =>
    `No hay tasa disponible para ${symbol} en este momento. Inténtalo más tarde.`,
  errRateNotFresh: (symbol: string, detail: string) =>
    `No se pudo leer una tasa actualizada de ${symbol} justo antes de la cesión. No se ha cobrado nada. Inténtalo de nuevo en unos segundos. Detalles: ${detail}`,
  errPayoutBelowLedgerFees: (parts: string) =>
    `Cada parte del pago es igual o inferior a su comisión del ledger (${parts}); no se recibiría nada. Introduzca un importe mayor.`,
  leftAsideItem: (amount: string, fee: string) =>
    `${amount} (comisión del ledger ${fee})`,
  previewTttiFee: "Comisión del ledger de TTTI-T, tomada del importe",
  previewTttiNet: "TTTI-T contados para el pago",
  previewGross: "Bruto",
  previewFee: "Comisión del ledger",
  previewReceived: "Neto recibido",
  previewNetTotal: "Recibe tras las comisiones del ledger",
  previewMinimum: "Mínimo recibido",
  previewMinimumTolerance: "(tolerancia del 0,5 %)",
  previewLeftAside: (symbol: string) => `${symbol} apartado`,
  leftAsideNote:
    "Demasiado pequeño para cubrir su comisión del ledger; no se paga.",
  resultLeftAside: (parts: string) =>
    `No pagado, demasiado pequeño para cubrir la comisión del ledger: ${parts}.`,
  errTttiBalance: (balance: string, required: string) =>
    `El saldo de TTTI-T es ${balance}; se necesitan ${required}.`,
  errAllowance: (allowance: string, required: string) =>
    `La aprobación de TTTI-T es ${allowance}; se necesitan ${required}.`,
  errSlippage: (payout: string, expected: string) =>
    `El importe recibido sería ${payout}, inferior a los ${expected} mostrados en la vista previa. Actualiza la vista previa e inténtalo de nuevo.`,
  errRedemptionInProgress: "Ya hay una cesión en curso.",
  errNothingToConvert: "No hay nada que convertir para esta operación.",
  errConversionFailed: (detail: string) => `La conversión falló: ${detail}`,
  errPullFailed: (detail: string) =>
    `No se pudieron cobrar los TTTI-T: ${detail}`,
  errCallFailed: (detail: string) => `La solicitud falló: ${detail}`,
  errReserveLiquidityLent: (liquid: string, payout: string) =>
    `Parte de la reserva está prestada ahora mismo: su parte líquida (${liquid}) no cubre esta cesión (${payout}). No se movió nada; prueba un monto menor, o más tarde, a medida que se reembolsen los préstamos.`,
  errInvalidAmount: "Introduce un importe válido.",
  errAcknowledgementRequired:
    "Hay que aceptar las condiciones del wallet antes de ceder TTTI contra la garantía. Abre el paso de aceptación, acepta las condiciones y vuelve a intentar la cesión.",
  acceptanceChecking: "Comprobando las condiciones del wallet…",
  acceptanceMissing:
    "Las condiciones del wallet no se han aceptado para esta cuenta. Deben aceptarse antes de ceder TTTI contra la garantía.",
  openAcceptanceButton: "Revisar y aceptar las condiciones del wallet",
  percentShare: "Parte del importe cedible",
  percentComputedOn:
    "Calculado sobre el importe cedible: el menor entre los TTTI-T en posesión y los TTTI-T en circulación fuera del contrato.",
  balanceNone: "Este wallet no tiene TTTI-T cedibles.",
  heldLabel: "TTTI-T en posesión",
  limitedByBalance: (held: string, max: string) =>
    `Los TTTI-T en posesión (${held}) limitan el importe a ${max}.`,
  limitedByCirculation: (circulation: string, max: string) =>
    `Los TTTI-T en circulación fuera del contrato (${circulation}) limitan el importe a ${max}.`,
  confirmTitle: "Confirmar la cesión",
  confirmIntro:
    "Firmas una aprobación ICRC-2 de TTTI-T para el contrato. Después el contrato cobra los TTTI-T y paga el importe mostrado, en los tokens de la reserva (ICP, ckBTC, ckETH, ckUSDC y ckUSDT).",
  confirmExpiry: "La aprobación caduca a los 15 minutos.",
  closeButton: "Cerrar",
  cancelButton: "Cancelar",
  resultTitle: "Resultado",
  coverageStatusTitle: "Estado de la reserva",
  coverageIndexLabel: "Índice de cobertura",
  coverageIndexNone: "Ningún TTTI-T en circulación fuera del contrato",
  bookValueLabel: "Valor contable a los tipos de entrada",
  marketValueLabel: "Valor de mercado actual",
  redemptionValueLabel: "Valor de rescate por TTTI-T",
  redemptionValueNone: "Ningún TTTI-T en circulación fuera del contrato",
  coverageExplain:
    "El índice de cobertura es el valor de los tokens de la reserva al tipo medio al que entraron en la reserva, dividido por 10 000 USD × los TTTI-T en circulación fuera del contrato. El valor de mercado actual usa los tipos de la hora.",
  coverageExplainEntryRate:
    "El tipo medio de entrada de cada token se actualiza en cada entrada en la reserva (mint, liquidación de subasta, recarga). Nunca se usa para pagar ni para valorar una cesión.",
  coverageExplainRedemption:
    "El valor de rescate por TTTI-T es el menor entre 10 000 USD y el valor de mercado actual de la reserva dividido por los TTTI-T en circulación fuera del contrato.",
  gapNoticeValue: (value: string, gap: string) =>
    `Valor de rescate por TTTI-T: ${value}, ${gap} por debajo de 10.000 USD.`,
  gapNoticeTokens:
    "Caída de los tokens de la reserva desde su entrada (tipo medio de entrada → tipo actual):",
  gapNoticeToken: (symbol: string, entry: string, now: string, drop: string) =>
    `${symbol}: ${entry} → ${now}, −${drop}`,
  gapNoticeCause:
    "La diferencia se debe a la caída de los tokens de la reserva (BTC, ICP…). Para rescatar al valor pleno de 10.000 USD por TTTI-T, su valor primero debe recuperarse.",
};

export default es;
