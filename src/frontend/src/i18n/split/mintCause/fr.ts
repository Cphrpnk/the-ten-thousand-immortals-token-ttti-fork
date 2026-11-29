import type en from "./en";

const fr: typeof en = {
  notRecorded: "cause non enregistrée",
  withOutcome: (cause: string, outcome: string) => `${cause}. ${outcome}`,
  sentence: (cause: string) => `${cause}.`,
  causeLine: (cause: string) => `Cause : ${cause}`,

  fundsNothingTaken: "Rien n'a été prélevé.",
  fundsRefunded: (token: string) =>
    `Le ${token} a été remboursé sur votre compte.`,
  fundsRefunding: (token: string) =>
    `Le remboursement du ${token} est en cours ; il est renvoyé jusqu'à son règlement.`,
  fundsRefundFailed: (token: string) =>
    `Le remboursement a échoué ; le ${token} est dans votre solde DEX et peut y être retiré.`,
  fundsInDeposit: (token: string) =>
    `Le ${token} reste dans votre compte de dépôt.`,
  fundsInDepositUntilRefund: (token: string) =>
    `Le ${token} reste dans votre compte de dépôt jusqu'à ce que le prochain passage automatique le rembourse sur votre portefeuille.`,
  fundsWillRefund: (token: string) =>
    `Le ${token} sera remboursé sur votre portefeuille.`,
  fundsBeingRefunded: (token: string) =>
    `Le ${token} est en cours de remboursement sur votre portefeuille, frais du ledger déduits.`,
  fundsInDex: "Les jetons sont dans votre solde DEX.",
  adviceRetry: "Relancez la frappe.",
  advicePool: "Choisissez un autre pool et relancez la frappe.",
  adviceTolerance: "Choisissez une tolérance plus basse.",
  adviceMax: "Relevez le maximum ou relancez la frappe.",
  mintRefused: (id: string, cause: string, outcome: string) =>
    `La frappe n° ${id} a été refusée : ${cause}. Rien n'a été frappé. ${outcome}`,

  depositRefunded: (cause: string, id: string) =>
    `Le dépôt dans le pool a échoué : ${cause}. Le paiement a été remboursé, frais du ledger déduits (frappe n° ${id}).`,
  depositRefunding: (cause: string, id: string) =>
    `Le dépôt dans le pool a échoué : ${cause}. Le paiement est en cours de retour et reste dans le solde de votre portefeuille en attendant (frappe n° ${id}).`,
  depositRefundFailed: (cause: string, id: string) =>
    `Le dépôt dans le pool a échoué : ${cause}. Le remboursement n'est pas terminé (frappe n° ${id}). Conservez cette référence.`,
  unknownRefusal: (detail: string) => `La frappe a été refusée : ${detail}.`,
  errPoolUnavailable: (message: string) =>
    `Le pool ne peut pas recevoir la frappe : ${message}.`,
  errFirstDepositBelowMinimum: (requested: string, minimum: string) =>
    `Le premier dépôt de ${requested} est inférieur au minimum de ${minimum}.`,
  errReserveConversionFailed: (message: string) =>
    `La conversion de la réserve a échoué : ${message}.`,
  errReserveConversionDeviation: (deviation: string, maximum: string) =>
    `La conversion de la réserve s'écarte de ${deviation} % de la moyenne de l'heure, au-delà du maximum de ${maximum} %.`,
  errNoReceivingWallet: (token: string) =>
    `Aucun portefeuille de réception n'est configuré pour ${token}.`,

  causePoolRatio: "le ratio du pool a changé pendant le dépôt",
  causeSlippage: (percent: string) =>
    `tolérance de glissement de ${percent} % dépassée : le prix du pool a bougé`,
  causeSlippageSwap:
    "tolérance de glissement dépassée : l'échange d'équilibrage rendrait moins que le minimum",
  causeInvalidSlippage: "la tolérance de glissement dépasse le maximum",
  causeCapReached: "le plafond de 1 TTTI-T est atteint",
  causeRateMissing: (token: string) =>
    `aucun taux ${token}/USD récent : le taux enregistré manque ou a expiré`,
  causeRateMissingPool: "un taux USD des jetons du pool manque ou a expiré",
  causeRateDisagree: (token: string) =>
    `le taux ${token}/USD n'est pas confirmé par Coinbase et CoinGecko dans la limite`,
  causeDeadline: "le délai de 5 minutes de la frappe était dépassé",
  causeInsufficientBalance: (token: string) => `solde ${token} insuffisant`,
  causeInsufficientInternal: "solde interne insuffisant dans les pools",
  causeInsufficientAllowance: (token: string) =>
    `l'autorisation ${token} est trop basse`,
  causeUnknownPool: "le pool choisi n'existe pas",
  causeOtherPair: "le pool choisi n'est pas un pool TTTI-T du jeton payé",
  causePoolRemoving: "le retrait du pool est annoncé ou en cours",
  causePoolRemoved: "le pool a été retiré",
  causeNoPool: (token: string) => `aucun pool TTTI-T/${token} n'existe`,
  causePoolBusy: "une autre opération sur ce pool est en cours",
  causePoolFilling: "le pool est encore en cours de remplissage",
  causePoolShallow:
    "le pool n'a pas assez de liquidité pour l'échange d'équilibrage",
  causeBelowThreshold: "la profondeur du pool est sous le seuil d'échange",
  causeTerms: "les conditions du portefeuille n'ont pas été acceptées",
  causeInProgress:
    "un autre achat ou une autre frappe de ce compte est en cours",
  causeNoWallet: (token: string) =>
    `aucun portefeuille de réception n'est configuré pour ${token}`,
  causeAnonymous: "l'appelant n'est pas connecté",
  causeSalesPaused: "la frappe est en pause",
  causeDexPaused: "les pools sont en pause",
  causeMintEnded: "la frappe est terminée",
  causeBelowMinimum: "le montant est inférieur au minimum de frappe",
  causeTooManyDecimals: (max: string) =>
    `le montant a plus de ${max} décimales`,
  causeInvalidAmount:
    "aucun montant de TTTI-T valide ne correspond à ce paiement",
  causeMinimumsNotSet: "les minimums du pool ne sont pas définis",
  causeMaxPay: "le montant à payer dépasse le maximum fixé d'après l'aperçu",
  causeDirection: "le prix du pool s'est éloigné de 10 000 USD ou l'a dépassé",
  causeBalanceSheet: "le contrôle du bilan de la frappe a échoué",
  causeReserveDeviation:
    "la conversion de la réserve s'écarte trop de la moyenne de l'heure",
  causeReserveFailed: "la conversion de la réserve a échoué",
  causeLedger: (token: string, message: string) =>
    `erreur du ledger ${token} : ${message}`,

  historyTitle: "Frappes refusées ou remboursées",
  historyMint: (id: string) => `Frappe n° ${id}`,
  historyStatusRefunded: "Remboursée",
  historyStatusRefunding: "Remboursement en cours",
  historyStatusRefundFailed: "Échec du remboursement",
};

export default fr;
