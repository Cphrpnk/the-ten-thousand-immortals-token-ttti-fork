import type en from "./en";

const es: typeof en = {
  notRecorded: "causa no registrada",
  withOutcome: (cause: string, outcome: string) => `${cause}. ${outcome}`,
  sentence: (cause: string) => `${cause}.`,
  causeLine: (cause: string) => `Causa: ${cause}`,

  fundsNothingTaken: "No se tomó nada.",
  fundsRefunded: (token: string) => `El ${token} se reembolsó a su cuenta.`,
  fundsRefunding: (token: string) =>
    `El reembolso del ${token} está en curso; se reenvía hasta que se liquide.`,
  fundsRefundFailed: (token: string) =>
    `El reembolso falló; el ${token} está en su saldo del DEX y puede retirarse allí.`,
  fundsInDeposit: (token: string) =>
    `El ${token} permanece en su cuenta de depósito.`,
  fundsInDepositUntilRefund: (token: string) =>
    `El ${token} permanece en su cuenta de depósito hasta que la próxima pasada automática lo reembolse a su billetera.`,
  fundsWillRefund: (token: string) =>
    `El ${token} se reembolsará a su billetera.`,
  fundsBeingRefunded: (token: string) =>
    `El ${token} se está reembolsando a su billetera, menos la comisión del ledger.`,
  fundsInDex: "Los tokens están en su saldo del DEX.",
  adviceRetry: "Vuelva a acuñar.",
  advicePool: "Elija otro pool y vuelva a acuñar.",
  adviceTolerance: "Elija una tolerancia más baja.",
  adviceMax: "Suba el máximo o vuelva a acuñar.",
  mintRefused: (id: string, cause: string, outcome: string) =>
    `La acuñación n.º ${id} fue rechazada: ${cause}. No se acuñó nada. ${outcome}`,

  depositRefunded: (cause: string, id: string) =>
    `El depósito en el pool falló: ${cause}. El pago se reembolsó, menos las comisiones del ledger (acuñación n.º ${id}).`,
  depositRefunding: (cause: string, id: string) =>
    `El depósito en el pool falló: ${cause}. El pago se está devolviendo y mientras tanto permanece en el saldo de su billetera (acuñación n.º ${id}).`,
  depositRefundFailed: (cause: string, id: string) =>
    `El depósito en el pool falló: ${cause}. El reembolso no se completó (acuñación n.º ${id}). Conserve esta referencia.`,
  unknownRefusal: (detail: string) => `La acuñación fue rechazada: ${detail}.`,
  errPoolUnavailable: (message: string) =>
    `El pool no puede recibir la acuñación: ${message}.`,
  errFirstDepositBelowMinimum: (requested: string, minimum: string) =>
    `El primer depósito de ${requested} es inferior al mínimo de ${minimum}.`,
  errReserveConversionFailed: (message: string) =>
    `La conversión de la reserva falló: ${message}.`,
  errReserveConversionDeviation: (deviation: string, maximum: string) =>
    `La conversión de la reserva se desvía un ${deviation} % del promedio de la hora, por encima del máximo de ${maximum} %.`,
  errNoReceivingWallet: (token: string) =>
    `No hay ninguna billetera de recepción configurada para ${token}.`,

  causePoolRatio: "la proporción del pool cambió durante el depósito",
  causeSlippage: (percent: string) =>
    `tolerancia de deslizamiento del ${percent} % superada: el precio del pool se movió`,
  causeSlippageSwap:
    "tolerancia de deslizamiento superada: el intercambio de equilibrio devolvería menos que el mínimo",
  causeInvalidSlippage: "la tolerancia de deslizamiento supera el máximo",
  causeCapReached: "se alcanzó el tope de 1 TTTI-T",
  causeRateMissing: (token: string) =>
    `no hay una tasa ${token}/USD reciente: la tasa guardada falta o expiró`,
  causeRateMissingPool: "falta o expiró una tasa en USD de los tokens del pool",
  causeRateDisagree: (token: string) =>
    `la tasa ${token}/USD no está confirmada por Coinbase y CoinGecko dentro del límite`,
  causeDeadline: "el plazo de 5 minutos de la acuñación había vencido",
  causeInsufficientBalance: (token: string) => `saldo de ${token} insuficiente`,
  causeInsufficientInternal: "saldo interno insuficiente en los pools",
  causeInsufficientAllowance: (token: string) =>
    `la aprobación de ${token} es demasiado baja`,
  causeUnknownPool: "el pool elegido no existe",
  causeOtherPair: "el pool elegido no es un pool TTTI-T del token pagado",
  causePoolRemoving: "la retirada del pool está anunciada o en curso",
  causePoolRemoved: "el pool fue retirado",
  causeNoPool: (token: string) => `no existe ningún pool TTTI-T/${token}`,
  causePoolBusy: "otra operación en este pool está en curso",
  causePoolFilling: "el pool todavía se está llenando",
  causePoolShallow:
    "el pool no tiene suficiente liquidez para el intercambio de equilibrio",
  causeBelowThreshold:
    "la profundidad del pool está por debajo del umbral de intercambio",
  causeTerms: "no se aceptaron las condiciones de la billetera",
  causeInProgress: "otra compra o acuñación de esta cuenta está en curso",
  causeNoWallet: (token: string) =>
    `no hay ninguna billetera de recepción configurada para ${token}`,
  causeAnonymous: "el solicitante no ha iniciado sesión",
  causeSalesPaused: "la acuñación está en pausa",
  causeDexPaused: "los pools están en pausa",
  causeMintEnded: "la acuñación ha terminado",
  causeBelowMinimum: "el monto es inferior al mínimo de acuñación",
  causeTooManyDecimals: (max: string) =>
    `el monto tiene más de ${max} decimales`,
  causeInvalidAmount: "ningún monto válido de TTTI-T corresponde a este pago",
  causeMinimumsNotSet: "los mínimos del pool no están definidos",
  causeMaxPay:
    "el monto a pagar supera el máximo fijado a partir de la vista previa",
  causeDirection: "el precio del pool se alejó de 10 000 USD o lo sobrepasó",
  causeBalanceSheet: "el control del balance de la acuñación falló",
  causeReserveDeviation:
    "la conversión de la reserva se desvía demasiado del promedio de la hora",
  causeReserveFailed: "la conversión de la reserva falló",
  causeLedger: (token: string, message: string) =>
    `error del ledger de ${token}: ${message}`,

  historyTitle: "Acuñaciones rechazadas o reembolsadas",
  historyMint: (id: string) => `Acuñación n.º ${id}`,
  historyStatusRefunded: "Reembolsada",
  historyStatusRefunding: "Reembolso en curso",
  historyStatusRefundFailed: "Reembolso fallido",
};

export default es;
