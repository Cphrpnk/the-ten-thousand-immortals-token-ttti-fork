import type en from "./en";

const fr: typeof en = {
  title: "Prêts",
  summary:
    "Empruntez en mettant vos TTTI-T en garantie, versé directement dans votre portefeuille. Vos TTTI-T vous reviennent quand vous remboursez.",
  howTitle: "Comment ça marche",
  ruleValue:
    "Un TTTI-T en garantie vaut le plus bas de son prix au marché (moyenne sur 30 minutes) et du plancher de la réserve.",
  ruleLimits:
    "Vous empruntez jusqu'à 80 % de cette valeur. Par défaut, juste assez de TTTI-T est pris dans votre portefeuille pour rester à 50 %. À 90 %, le prêt est liquidé au complet : la garantie est gardée et la dette est effacée.",
  rulePayment:
    "Le prêt est versé dans les jetons de la réserve. Votre dette suit la réserve : vous remboursez dans ses jetons du jour.",
  ruleInterest:
    "Les intérêts se calculent chaque heure et sont prélevés sur la garantie, en TTTI-T. Le taux monte à mesure que la capacité de prêt est utilisée.",
  ruleLenders:
    "Pour prêter, utilisez Prêtez depuis vos pools ou appuyez sur Prêter sur une de vos positions de pool TTTI-T. Elle reste dans son pool et garde ses frais, et elle touche les intérêts, ajoutés à votre solde de l'échange chaque jour. Chaque TTTI-T prêté a la même part des intérêts.",
  ruleExit:
    "Une position prêtée peut arrêter de prêter (elle reste dans son pool) ou être retirée à tout moment. Elle est libérée partie par partie au fur et à mesure que des liquidités prêtées se libèrent, la demande la plus ancienne d'abord ; les parties retirées arrivent dans votre portefeuille une fois par jour. Ce qui reste prêté continue de rapporter.",
  marketLoading: "Chargement du marché des prêts…",
  marketLoadError: "Le marché des prêts n'a pas pu être chargé.",
  retryButton: "Réessayer",
  collateralValueLabel: "Valeur d'un TTTI-T en garantie",
  rateLabel: "Taux d'intérêt (par an)",
  useLabel: "Capacité de prêt utilisée",
  noValue: "—",
  closedNotice: (reason: string) =>
    `Les emprunts sont fermés pour le moment : ${reason}`,
  closedRate: (symbol: string) =>
    `aucun taux utilisable pour ${symbol} dans la réserve`,
  closedNoCirculation: "aucun TTTI-T en circulation pour l'instant",
  closedNoPrice: "pas encore de prix pour le TTTI-T (aucun pool ouvert)",
  closedNoCapacity: "aucune position de pool n'est encore prêtée",
  closedHalfLent: "la moitié de la réserve est déjà prêtée",
  signInPrompt: "Connectez-vous pour emprunter ou prêter.",
  myLoanTitle: "Mon prêt",
  collateralLabel: "Garantie",
  debtLabel: "Dû",
  ratioLabel: "Dette / valeur de la garantie",
  ratioHint: "Emprunt jusqu'à 80 %, liquidation à 90 %",
  liquidationLabel: "Liquidation",
  liquidationAtPrice: (price: string) =>
    `si le prix du TTTI-T tombe à ${price}`,
  liquidationAtDebt: (amount: string) => `si la dette atteint ${amount}`,
  interestPaidLabel: "Intérêts payés jusqu'ici",
  repayTitle: "Rembourser",
  repayAll: "Tout rembourser",
  repayShare: (percent: string) => `Rembourser ${percent}`,
  repayNote: (lines: string) =>
    `Pris dans votre portefeuille, dans les jetons de la réserve du jour (tout, aujourd'hui : ${lines}). La garantie au-delà de 50 % revient dans votre portefeuille.`,
  borrowTitle: "Emprunter",
  amountLabel: "Montant à emprunter (USD)",
  maxButton: "Max",
  maxBorrowNote: (amount: string) => `Vous pouvez emprunter jusqu'à ${amount}.`,
  previewTitle: "Vous recevez",
  previewCollateral: (amount: string) =>
    `Pris dans votre portefeuille en garantie : ${amount}`,
  previewNoCollateral: "Votre garantie couvre déjà ce montant.",
  previewOwed: (amount: string) => `Dû : ${amount}`,
  previewRatio: (ratio: string) => `Dette / valeur de la garantie : ${ratio}`,
  previewLiquidation: (price: string) => `Prix de liquidation : ${price}`,
  previewRate: (rate: string) => `Taux après ce prêt : ${rate} par an`,
  borrowButton: "Emprunter",
  approving: "Signature de l'autorisation…",
  sending: "Envoi…",
  borrowDone: "C'est fait. Les jetons s'en vont vers votre portefeuille.",
  repayDone: (amount: string) => `${amount} remboursés.`,
  repayReturned: (amount: string) =>
    `${amount} de retour dans votre portefeuille.`,
  repayClosed: (amount: string) =>
    `Prêt fermé. ${amount} de retour dans votre portefeuille.`,
  payoutPending: "Encore en route; l'envoi est repris automatiquement.",
  lendTitle: "Prêter",
  lendIntro:
    "On prête à partir de ses positions de pool TTTI-T : appuyez sur Prêter sur l'une d'elles. Vos positions prêtées s'affichent ici.",
  lendOpenPools: "Mes positions de pool",
  lendPoolsTitle: "Prêtez depuis vos pools",
  lendPoolsAvailable: (amount: string) =>
    `${amount} sont disponibles pour prêter sur vos positions TTTI-T.`,
  lendPercentSummary: (percent: string, amount: string) =>
    `${percent} % · ${amount}`,
  lendSubmit: (amount: string) => `Prêter ${amount}`,
  lendDoneAmount: (amount: string) => `Prêté ${amount}.`,
  lendNothing: "Aucun TTTI-T libre à prêter.",
  lendingPartial: (lent: string, unlent: string) =>
    `Prêté ${lent} · ${unlent} encore libres`,
  lendingWithdrawSoon: (amount: string) =>
    `${amount} seront envoyés à votre portefeuille au prochain paiement quotidien.`,
  noLentPositions: "Aucune de vos positions ne prête pour l'instant.",
  positionLine: (id: string, ttti: string) => `Position nº ${id} · ${ttti}`,
  lendButton: "Prêter",
  lendHint:
    "Elle gagne les intérêts des emprunteurs avec la même part que chaque TTTI-T prêté. La position reste dans son pool et garde ses frais.",
  lendingBadge: "Prêtée",
  lendingPending: (amount: string) =>
    `Intérêts à venir aujourd'hui : ${amount}`,
  lendingEarned: (amount: string) => `Intérêts gagnés : ${amount}`,
  lendingWaiting: (rank: string) =>
    `Sortie : nº ${rank} dans la file, envoyée à votre portefeuille une fois remplacée`,
  lendingExitHint:
    "Prêtée : Arrêter de prêter la garde dans le pool, Retirer la sort. Dans les deux cas, elle attend que d'autres liquidités prêtées la remplacent.",
  lendingMultiplier: (x: string) => `Part des intérêts : ${x}`,
  lendingStopping: (rank: string) =>
    `Arrêt : nº ${rank} dans la file, reste dans le pool une fois remplacée`,
  stopLendingButton: "Arrêter de prêter",
  stopLendingDone: "Cette position ne prête plus; elle reste dans son pool.",
  stopLendingQueued: (rank: string) =>
    `Arrêt demandé : nº ${rank} dans la file. Elle arrête de prêter dès que d'autres liquidités prêtées la remplacent.`,
  keepLendingButton: "Continuer de prêter",
  lendDone: "Cette position prête maintenant.",
  keepLendingDone: "Cette position continue de prêter.",
  historyTitle: "Historique des prêts",
  noHistory: "Rien pour l'instant.",
  eventBorrowed: (amount: string) => `Emprunt de ${amount}`,
  eventRepaid: (amount: string) => `Remboursement de ${amount}`,
  eventClosed: (amount: string) => `Prêt fermé, ${amount} rendus`,
  eventLiquidated: (amount: string, debt: string) =>
    `Liquidé : ${amount} gardés pour une dette de ${debt}`,
  eventEngaged: (id: string) => `Position nº ${id} prêtée`,
  eventExitQueued: (id: string) => `Position nº ${id} : fin du prêt demandée`,
  eventReleased: (id: string) => `Position nº ${id} : prêt terminé`,
  errAnonymous: "Connectez-vous d'abord.",
  errAcknowledgement: "Acceptez d'abord les conditions du portefeuille.",
  errSalesPaused: "Les emprunts sont en pause.",
  errDexPaused: "L'échange est en pause; réessayez plus tard.",
  errInProgress: "Une autre opération est en cours; réessayez dans un instant.",
  errAmountTooSmall: "Le montant est trop petit.",
  errNoLoan: "Vous n'avez aucun prêt.",
  errCollateralLimit: (max: string) =>
    `C'est trop pour vos TTTI-T : au plus ${max} dû.`,
  errCapacity: (amount: string) =>
    `La capacité de prêt restante est de ${amount}.`,
  errLiquidity: (amount: string) =>
    `La réserve peut encore prêter ${amount} pour le moment.`,
  errSlippage: "Le montant a changé; vérifiez le nouvel aperçu.",
  errBelowFees: "Le montant ne couvre pas les frais de réseau.",
  errTttiBalance: (balance: string, required: string) =>
    `Pas assez de TTTI-T : ${balance} dans le portefeuille, ${required} requis.`,
  errAllowance: "L'autorisation ne couvre pas le montant.",
  errPull: (detail: string) => `Le transfert a été refusé : ${detail}`,
  errRateNotFresh: (symbol: string) =>
    `Le taux du ${symbol} n'a pas pu être lu à l'instant; réessayez.`,
  errPositionNotFound: "Cette position n'existe plus.",
  errNothingToLend: "No free position is available to lend.",
  errNotOwner: "Cette position n'est pas à vous.",
  errNotTttiPool: "Seules les positions des pools TTTI-T peuvent prêter.",
  errAlreadyEngaged: "Cette position prête déjà.",
  errNotEngaged: "Cette position ne prête pas.",
  errLendingLocked: (date: string) =>
    `Cette position prête sous gel jusqu'au ${date}; elle pourra arrêter après.`,
  errTransfer: (detail: string) => `Le transfert a échoué : ${detail}`,
  errCall: (detail: string) => `Quelque chose n'a pas marché : ${detail}`,
};

export default fr;
