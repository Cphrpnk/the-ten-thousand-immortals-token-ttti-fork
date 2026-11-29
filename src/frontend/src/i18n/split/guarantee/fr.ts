import type en from "./en";

const fr: typeof en = {
  title: "Cédez des TTTI contre la garantie",
  ruleSummary:
    "1 TTTI-T peut être cédé contre la garantie pour au plus 10 000 USD. Sans frais du protocole ; les frais du ledger sont retirés du montant versé.",
  rulePayout:
    "Le montant payé est le plus bas de 10 000 USD × x et de la réserve divisée par les TTTI-T en circulation hors du contrat × x, où x est le nombre de TTTI-T cédés.",
  rulePayment:
    "Il est payé en ICP, ckBTC, ckETH, ckUSDC et ckUSDT, en proportion de la composition de la réserve. Une cession ne peut pas dépasser les TTTI-T en circulation hors du contrat.",
  ruleAnyHolder:
    "La réserve de garantie est commune à tous les détenteurs. N'importe quel détenteur peut céder des TTTI contre la garantie, y compris celui qui n'a jamais minté.",
  ruleMintLock:
    "Au mint, une part variable m des TTTI-T est mise en pool et verrouillée au nom du minteur. Le relais la libère au plus tard après 3 mois.",
  ruleMintChoice:
    "Avant de payer, le minteur choisit de mettre le reste (1 − m) en pool (choix A) ou de le garder dans le portefeuille (choix B).",
  ruleMintReserve:
    "La réserve de garantie reçoit 10 000 USD par TTTI-T minté, quel que soit le choix. Elle est calculée en USD et détenue dans le jeton payé (ICP, ckBTC, ckETH, ckUSDC ou ckUSDT), sans conversion.",
  redeemHeldNote:
    "Tout TTTI-T détenu peut être cédé contre la garantie jusqu'à 10 000 USD depuis la réserve de garantie, y compris le TTTI-T gardé dans le portefeuille au choix B.",
  signInPrompt: "Connectez-vous pour céder des TTTI contre la garantie.",
  loadError: "Vos cessions n'ont pas pu être chargées.",
  retryButton: "Réessayer",
  reserveTitle: "Réserve",
  reserveLoading: "Chargement de la réserve…",
  reserveLoadError: "La réserve n'a pas pu être chargée.",
  reserveTotalLabel: "Réserve (USD)",
  reserveTokenLabel: (symbol: string) => `Réserve en ${symbol}`,
  circulationLabel: "TTTI-T en circulation hors du contrat",
  reservePerTtiLabel: "Réserve par TTTI-T",
  reservePerTtttiNone: "Aucun TTTI-T en circulation",
  requiredLabel: "Requis (10 000 USD × circulation)",
  invariantLabel: "Invariant",
  invariantHolds: "Réserve au moins égale au montant requis",
  invariantBroken: "Réserve inférieure au montant requis",
  shortfallLabel: "Manque",
  shortfallNone: "Aucun",
  reserveRateMissing: (symbol: string) => `aucun taux pour ${symbol}`,
  redeemTitle: "Cédez des TTTI contre la garantie",
  redeemIntro:
    "Rendez du TTTI-T contre la réserve de garantie. L'aperçu indique le montant exact reçu avant toute signature.",
  amountLabel: "TTTI-T à céder contre la garantie",
  amountPlaceholder: "0,0",
  maxButton: "Max",
  amountInvalid: "Saisissez un montant supérieur à zéro.",
  redeemButton: "Cédez des TTTI contre la garantie",
  redeemingButton: "Cession en cours…",
  previewTitle: "Aperçu",
  previewLoading: "Calcul en cours…",
  previewCap: "10 000 USD × x",
  previewReserveShare: "Réserve ÷ circulation hors du contrat × x",
  previewPaidIn: (symbol: string) => `Payé en ${symbol}`,
  previewCirculation: "TTTI-T en circulation hors du contrat",
  previewNet: "Vous recevez (le plus bas des deux)",
  previewUsdNote: "Les valeurs en USD utilisent les taux de cet aperçu.",
  previewLedgerFeeNote:
    "Sans frais du protocole ; les frais du ledger sont retirés du montant versé.",
  returnedTttiNote:
    "Les TTTI-T rendus sont gardés par le contrat et sortent de la circulation hors du contrat. Rien n'est brûlé.",
  allowanceTitle: "Autorisation TTTI-T",
  allowanceExplain: (amount: string, fee: string, net: string) =>
    `Rendre du TTTI-T demande une autorisation ICRC-2 du seul montant rendu : ${amount}. Les frais du ledger TTTI-T (${fee}) sont pris sur ce montant ; ${net} compte pour le versement.`,
  allowanceCurrent: (allowance: string) =>
    `Autorisation actuelle : ${allowance}`,
  allowanceOk: "L'autorisation actuelle couvre cette cession.",
  allowanceMissing:
    "L'autorisation actuelle ne suffit pas. Elle est demandée avant la cession.",
  approvingButton: "Autorisation en cours…",
  allowanceExpiryNote:
    "Une autorisation a toujours une expiration. Vérifiez le montant et la date dans votre wallet avant de confirmer.",
  historyTitle: "Mes cessions",
  historyEmpty: "Aucune cession pour l'instant.",
  statusCompleted: "Terminé",
  statusInProgress: "En cours",
  statusNeedsReview: "À vérifier",
  statusFailed: "Échoué",
  historyReturned: "TTTI-T rendus",
  historyNet: "Reçu",
  historyPullBlock: "Bloc TTTI-T",
  historyPayoutBlock: "Bloc du paiement",
  resultCompleted: (net: string) => `Terminé. Vous avez reçu ${net}.`,
  resultInProgress:
    "Le paiement est en cours. Il apparaît dans la liste ci-dessous une fois terminé.",
  resultNeedsReview:
    "Le paiement doit être vérifié. Il reste dans la liste ci-dessous avec son statut.",
  resultFailed: "Le paiement n'a pas abouti.",
  errAnonymous: "Connectez-vous pour céder des TTTI contre la garantie.",
  errSalesPaused: "Les cessions sont suspendues.",
  errAmountTooSmall:
    "Le montant est trop petit pour être payé. La cession est impossible.",
  errAmountExceedsCirculation: (requested: string, circulation: string) =>
    `Le montant ${requested} dépasse les TTTI-T en circulation hors du contrat : ${circulation}.`,
  errReserveEmpty: "La réserve est vide. La cession est impossible.",
  errRateUnavailable: (symbol: string) =>
    `Aucun taux n'est disponible pour ${symbol} pour le moment. Réessayez plus tard.`,
  errRateNotFresh: (symbol: string, detail: string) =>
    `Aucun taux à jour n'a pu être lu pour ${symbol} juste avant la cession. Rien n'a été prélevé. Réessayez dans quelques secondes. Détails : ${detail}`,
  errPayoutBelowLedgerFees: (parts: string) =>
    `Chaque part du versement est inférieure ou égale à ses frais du ledger (${parts}) ; rien ne serait reçu. Saisissez un montant plus élevé.`,
  leftAsideItem: (amount: string, fee: string) =>
    `${amount} (frais du ledger ${fee})`,
  previewTttiFee: "Frais du ledger TTTI-T, pris sur le montant",
  previewTttiNet: "TTTI-T comptés pour le versement",
  previewGross: "Brut",
  previewFee: "Frais du ledger",
  previewReceived: "Net reçu",
  previewNetTotal: "Vous recevez après les frais du ledger",
  previewMinimum: "Minimum reçu",
  previewMinimumTolerance: "(tolérance 0,5 %)",
  previewLeftAside: (symbol: string) => `${symbol} mis de côté`,
  leftAsideNote: "Trop petit pour couvrir ses frais du ledger ; non versé.",
  resultLeftAside: (parts: string) =>
    `Non versé, trop petit pour couvrir les frais du ledger : ${parts}.`,
  errTttiBalance: (balance: string, required: string) =>
    `Le solde de TTTI-T est ${balance} ; ${required} sont nécessaires.`,
  errAllowance: (allowance: string, required: string) =>
    `L'autorisation TTTI-T est de ${allowance} ; ${required} sont nécessaires.`,
  errSlippage: (payout: string, expected: string) =>
    `Le montant reçu serait de ${payout}, inférieur aux ${expected} affichés dans l'aperçu. Actualisez l'aperçu et réessayez.`,
  errRedemptionInProgress: "Une cession est déjà en cours.",
  errNothingToConvert: "Il n'y a rien à convertir pour cette opération.",
  errConversionFailed: (detail: string) => `La conversion a échoué : ${detail}`,
  errPullFailed: (detail: string) =>
    `Les TTTI-T n'ont pas pu être prélevés : ${detail}`,
  errCallFailed: (detail: string) => `La requête a échoué : ${detail}`,
  errReserveLiquidityLent: (liquid: string, payout: string) =>
    `Une partie de la réserve est prêtée en ce moment : sa part liquide (${liquid}) ne couvre pas cette cession (${payout}). Rien n'a bougé ; essayez un montant plus petit, ou plus tard, au fil des remboursements.`,
  errInvalidAmount: "Saisissez un montant valide.",
  errAcknowledgementRequired:
    "Les conditions du portefeuille doivent être acceptées avant de céder des TTTI contre la garantie. Ouvrez l'étape d'acceptation, acceptez les conditions, puis recommencez la cession.",
  acceptanceChecking: "Vérification des conditions du portefeuille…",
  acceptanceMissing:
    "Les conditions du portefeuille n'ont pas été acceptées pour ce compte. Elles doivent l'être avant de céder des TTTI contre la garantie.",
  openAcceptanceButton: "Lire et accepter les conditions du portefeuille",
  percentShare: "Part du montant cessible contre la garantie",
  percentComputedOn:
    "Calculé sur le montant cessible contre la garantie : le plus bas des TTTI-T détenus et des TTTI-T en circulation hors du contrat.",
  balanceNone: "Ce wallet ne détient aucun TTTI-T cessible contre la garantie.",
  heldLabel: "TTTI-T détenus",
  limitedByBalance: (held: string, max: string) =>
    `Les TTTI-T détenus (${held}) limitent le montant à ${max}.`,
  limitedByCirculation: (circulation: string, max: string) =>
    `Les TTTI-T en circulation hors du contrat (${circulation}) limitent le montant à ${max}.`,
  confirmTitle: "Confirmer la cession",
  confirmIntro:
    "Vous signez une autorisation ICRC-2 de TTTI-T pour le contrat. Le contrat prélève ensuite les TTTI-T et paie le montant affiché, dans les jetons de la réserve (ICP, ckBTC, ckETH, ckUSDC et ckUSDT).",
  confirmExpiry: "L'autorisation expire après 15 minutes.",
  closeButton: "Fermer",
  cancelButton: "Annuler",
  resultTitle: "Résultat",
  coverageStatusTitle: "État de la réserve",
  coverageIndexLabel: "Indice de couverture",
  coverageIndexNone: "Aucun TTTI-T en circulation hors du contrat",
  bookValueLabel: "Valeur comptable aux taux d'entrée",
  marketValueLabel: "Valeur de marché actuelle",
  redemptionValueLabel: "Valeur de rachat par TTTI-T",
  redemptionValueNone: "Aucun TTTI-T en circulation hors du contrat",
  coverageExplain:
    "L'indice de couverture est la valeur des jetons de la réserve au taux moyen auquel ils sont entrés dans la réserve, divisée par 10 000 USD × les TTTI-T en circulation hors du contrat. La valeur de marché actuelle utilise les taux de l'heure.",
  coverageExplainEntryRate:
    "Le taux d'entrée moyen de chaque jeton est mis à jour à chaque entrée dans la réserve (mint, règlement d'enchère, recharge). Il ne sert jamais à payer ni à évaluer une cession.",
  coverageExplainRedemption:
    "La valeur de rachat par TTTI-T est la plus basse entre 10 000 USD et la valeur de marché actuelle de la réserve divisée par les TTTI-T en circulation hors du contrat.",
  gapNoticeValue: (value: string, gap: string) =>
    `Valeur de rachat par TTTI-T : ${value}, soit ${gap} sous 10 000 USD.`,
  gapNoticeTokens:
    "Baisse des jetons de la réserve depuis leur entrée (taux d'entrée moyen → taux actuel) :",
  gapNoticeToken: (symbol: string, entry: string, now: string, drop: string) =>
    `${symbol} : ${entry} → ${now}, −${drop}`,
  gapNoticeCause:
    "L'écart vient de la baisse des jetons de la réserve (BTC, ICP…). Pour racheter à la pleine valeur de 10 000 $ par TTTI-T, leur valeur doit d'abord remonter.",
};

export default fr;
