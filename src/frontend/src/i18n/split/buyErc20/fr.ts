import type en from "./en";

const fr: typeof en = {
  optionSymbol: "USDT/USDC/ETH",
  optionHint: "via Ethereum",
  pathTitle: "Déposer des USDT, USDC ou ETH depuis Ethereum",
  introPurchase: (ttti) =>
    `Envoyez des USDT, USDC ou ETH depuis Ethereum au contrat auxiliaire avec votre sous-compte de dépôt personnel. Le dépôt devient du ckUSDT, du ckUSDC ou du ckETH sur ICP, puis vous mintez du ${ttti} avec le bouton Mint.`,
  introWallet:
    "Envoyez des USDT, USDC ou ETH depuis Ethereum au contrat auxiliaire avec votre sous-compte de portefeuille personnel. Le dépôt devient du ckUSDT, du ckUSDC ou du ckETH et est crédité sur votre portefeuille.",
  pickToken: "Jeton à déposer",
  instructionsTitle: "Instructions de dépôt",
  helperContract: "Adresse du contrat auxiliaire (Ethereum)",
  destinationPrincipal: "Principal de destination (ICP)",
  principalBytes32: "Principal de destination, forme sur 32 octets",
  subaccountHex: "Sous-compte de dépôt (hexadécimal)",
  subaccountBytes32: "Sous-compte de dépôt, forme sur 32 octets",
  tokenContract: (symbol) => `Contrat du jeton ${symbol} (Ethereum)`,
  copyAria: (label, value) => `Copier ${label} : ${value}`,
  copied: "Copié",
  clickToCopy: "Cliquez sur une valeur pour la copier.",
  copiedToast: (label) => `${label} copié`,
  copyFailedToast:
    "Copie impossible. Sélectionnez la valeur et copiez-la à la main.",
  helperMissing: "L'adresse du contrat auxiliaire n'est pas encore disponible.",
  infoLoading: "Chargement des instructions de dépôt…",
  infoLoadFailed: "Les instructions de dépôt n'ont pas pu être chargées.",
  retry: "Réessayer",
  noteSteps:
    "Utilisez ces valeurs comme destination lorsque vous appelez la fonction de dépôt du contrat auxiliaire.",
  noteFee: "Les frais de transaction Ethereum sont payés en ETH par vous.",
  noteMinimum: (amount) =>
    `Dépôt minimal : ${amount}. Un dépôt plus petit n'est pas converti.`,
  noteRisk:
    "Envoyer un autre jeton, ou de l'ETH, au contrat se fait à vos risques et peut être irrécupérable.",
  nativeEthNote:
    "L'ETH est natif et n'a pas de contrat de jeton. Envoyez-le via la fonction de dépôt d'ETH du contrat auxiliaire, avec les valeurs ci-dessus.",
  nativeEthRisk:
    "Un envoi d'ETH au contrat auxiliaire par simple transfert n'est pas crédité et peut être irrécupérable. Envoyer un autre jeton se fait à vos risques.",
  flowPurchase: (ck, ttti) => `${ck} → ${ttti} (achat)`,
  flowWallet: (ck, from) => `${from} → ${ck} (portefeuille)`,
  progressAria: "Progression du dépôt Ethereum",
  stepDetected: "Transaction Ethereum détectée",
  stepConfirmations: "Attente des confirmations",
  stepReceived: (ck) => `${ck} reçu`,
  stepMinting: (ttti) => `Mint de ${ttti}`,
  finalDelivered: "Livré",
  finalRefunded: "Remboursé",
  finalWallet: (ck) => `${ck} crédité sur votre portefeuille`,
  keepPageOpen:
    "Gardez cette page ouverte jusqu'à la détection de votre dépôt.",
  noDepositYet: "Aucun dépôt détecté pour l'instant.",
  waitingNewTransfer: "En attente d'un nouveau transfert.",
  lastChecked: (time) => `Dernière vérification : ${time}`,
  notYet: "pas encore",
  check: "Vérifier maintenant",
  checking: "Vérification…",
  depositNumber: (n) => `Dépôt ${n}`,
  depositFinished: (n, stage) => `Dépôt ${n} : ${stage}`,
  waitForNew: "Attendre un nouveau dépôt",
  earlierDeposits: "Dépôts précédents",
  otherDeposits: "Autres dépôts",
  detectedOn: (time) => `Détecté : ${time}`,
  amountPaid: "Déposé",
  amountFee: "Frais",
  amountNet: "Net",
  amountReceived: (ttti) => `${ttti} reçu`,
  amountRefunded: "Remboursé",
  ethTransaction: "Transaction Ethereum",
  viewOnEtherscan: "Voir sur Etherscan",
  icpTransaction: (ck) => `Transaction du registre ${ck}`,
  errValueTooSmall: (min) =>
    `Le dépôt est inférieur au minimum de ${min} et n'a pas été converti.`,
  errMinterUnavailable:
    "Le minter Ethereum est indisponible. La prochaine vérification réessaiera.",
  errTokenNotSupported: "Ce jeton n'est pas pris en charge par le minter.",
  errReceivingWalletNotConfigured:
    "Le portefeuille de réception n'est pas configuré. Rien n'a été minté.",
  errRefundFailed: "Le remboursement automatique a échoué.",
  errUnrecoverable: (message) =>
    message ? `Le dépôt a échoué : ${message}` : "Le dépôt a échoué.",
  errOther: (message) =>
    message ? `Erreur : ${message}` : "Une erreur s'est produite.",
  conversionCauseLine: (cause) => `Cause : ${cause}`,
  heldNote: (amount) =>
    `${amount} est détenu par le contrat jusqu'à ce que vous appuyiez sur Mint.`,
  refundedTitle: (amount) => `Remboursé : ${amount}`,
  refundedDetail:
    "Le mint a été refusé et le dépôt a été restitué. Rien n'a été minté.",
  refundLedgerFee: (fee) =>
    `Frais du registre ICP déduits du remboursement : ${fee}.`,
  refundConvertBack: (ck, eth) =>
    `Le remboursement est versé en ${ck} sur ICP. La conversion de ${ck} vers ${eth} sur Ethereum est faite par vous.`,
  refundCause: (cause) => `Cause : ${cause}`,
  refundTxLabel: (ck) => `Transaction de remboursement ${ck}`,
  refundSending: "Le remboursement est en cours d'envoi.",
  refundRetrying:
    "Le transfert de remboursement a échoué et sera retenté automatiquement.",
  refundFailed: (amount) =>
    `Le remboursement automatique de ${amount} a échoué. Le montant reste enregistré pour examen.`,
  failMinterUnavailable:
    "Le minter Ethereum est indisponible. Réessayez dans un instant.",
  failTokenNotSupported: "Ce jeton n'est pas pris en charge.",
  failAnonymous: "Connectez-vous pour utiliser le dépôt Ethereum.",
  failPurchaseInProgress:
    "Un achat est déjà en cours. Réessayez lorsqu'il sera terminé.",
  failAckRequired: "Acceptez d'abord les conditions du portefeuille.",
  requestFailed: "La requête a échoué. Rien n'a été prélevé.",
  errorTitle: "Dépôt Ethereum",
  convertFailedTitle: "Le mint a été refusé",
  convertNothingTaken: "Aucun fonds n'a bougé.",
  convertDelivered: (amount) => `Livré : ${amount}`,
  convertRefunded: (amount) => `Remboursé : ${amount}`,
  convertStillHeld: (amount) => `Toujours détenu par le contrat : ${amount}`,
  convertNothing: "Rien à minter pour ce dépôt.",
  converting: (ck: string) => `Conversion des ${ck} détenus…`,
  tokenFormNote: (ck: string) =>
    `Ce solde est minté depuis le formulaire de paiement en ${ck}, qui s'ouvre au clic sur Mint.`,
  historyTitle: (token: string) => `Dépôts Ethereum (${token})`,
  pendingStatus: "Un dépôt Ethereum est en cours.",
  waitingStatus: "Une adresse de dépôt Ethereum est active.",
  pendingLink: "Ouvrir le dépôt",
  waitingLink: "Ouvrir le dépôt",
  walletTitle: "Déposer des USDT, USDC ou ETH depuis Ethereum",
  walletFact: (min) =>
    `Les frais de transaction Ethereum sont payés en ETH par vous. Dépôt minimal : ${min}.`,
  walletCredited: (name) =>
    `Les jetons sont crédités sur votre compte ${name}.`,
  walletBalance: (name) => `Solde ${name}`,
  balanceUnavailable: "indisponible",
  signatureNote: (name) =>
    `${name} vous demande d'approuver chaque vérification. Utilisez Vérifier maintenant quand vous en voulez une.`,
  alertDeliveredTitle: "Dépôt Ethereum livré",
  alertDeliveredText: (amount) => `Vous avez reçu ${amount}.`,
  alertRefundedTitle: "Dépôt Ethereum remboursé",
  alertRefundedText: (amount) => `${amount} vous a été restitué.`,
  alertViewHistory: "Voir l'historique",
  alertViewDeposit: "Voir le dépôt",
  // Native ETH and ckETH
  pickerNative: "natif",
  pickerErc20: "ERC-20",
  tokenTitle: (eth) => `Déposer ${eth} depuis Ethereum`,
  nativeEthSteps:
    "Appelez la fonction de dépôt d'ETH du contrat auxiliaire avec les valeurs de principal et de sous-compte ci-dessus, et envoyez le montant comme valeur de la transaction.",
  nativeEthNoApproval:
    "Aucune approbation de jeton n'est nécessaire pour l'ETH.",
  nativeEthMainnet:
    "Seul l'ETH envoyé sur le réseau principal d'Ethereum est crédité.",
  ckEthLedgerFee: (fee) => `Frais de transfert du ledger ckETH : ${fee}.`,
  ethRateTitle: "Taux ETH/USD",
  ethRateValue: (rate) => `1 ETH = ${rate}`,
  ethRateMissing:
    "Le taux ETH/USD est absent ou expiré. Les équivalents en USD s'affichent sous forme de tiret.",
  refundNativeEth:
    "Un dépôt d'ETH est remboursé en ckETH sur ICP, moins les frais du ledger ckETH.",
  ckEthWalletNote: (fee) =>
    `Le ckETH est le jeton du ledger ICP adossé 1:1 à l'ETH. Il a 18 décimales et des frais de transfert de ${fee}.`,
  ckEthReceiveNote:
    "Pour recevoir de l'ETH depuis Ethereum sous forme de ckETH, utilisez le dépôt Ethereum.",
  ckEthOpenDeposit: "Déposer de l'ETH depuis Ethereum",
  // Ethereum wallet (MetaMask) signing
  ethPanelTitle: "Signer le dépôt avec votre wallet Ethereum",
  ethPanelIntro:
    "Facultatif. MetaMask signe uniquement le dépôt Ethereum. Votre connexion, votre identité et votre principal ne changent pas. Les valeurs à copier ci-dessous restent disponibles.",
  ethConnectButton: "Connecter mon wallet Ethereum",
  ethConnecting: "Connexion…",
  ethConnectedLabel: "Adresse Ethereum connectée",
  ethNetworkLabel: "Réseau",
  ethNetworkMainnet: "Ethereum mainnet",
  ethNetworkUnknown: (id: string) => `Chaîne ${id}`,
  ethDisconnect: "Déconnecter",
  ethWrongNetwork: (network: string) =>
    `MetaMask est sur ${network}. Ethereum mainnet est requis pour ce dépôt.`,
  ethSwitchNetwork: "Passer sur Ethereum mainnet",
  ethSwitching: "Changement de réseau…",
  ethNoWallet:
    "MetaMask n'a pas été détecté dans ce navigateur. Installez-le, puis rechargez cette page.",
  ethInstallLink: "Obtenir MetaMask",
  ethConnectRefused:
    "La demande de connexion a été refusée dans MetaMask. Rien n'a changé.",
  ethRequestPending:
    "Une demande MetaMask est déjà ouverte. Ouvrez MetaMask pour y répondre.",
  ethConnectFailed: (detail: string | undefined) =>
    detail
      ? `Le wallet n'a pas pu être connecté : ${detail}`
      : "Le wallet n'a pas pu être connecté.",
  ethAmountLabel: (symbol: string) => `Montant à déposer (${symbol})`,
  ethAmountHint: "Utilisez . ou , comme séparateur décimal.",
  ethAmountInvalid: "Saisissez un montant valide supérieur à zéro.",
  ethBelowMinimum: (min: string) =>
    `Le montant est inférieur au dépôt minimum de ${min}.`,
  ethBalanceLoading: "Lecture du solde du wallet…",
  ethBalanceUnavailable: "Le solde du wallet n'a pas pu être lu.",
  ethBalanceLine: (amount: string) => `Solde du wallet : ${amount}`,
  ethBalanceCovers: "Le solde couvre ce montant.",
  ethInsufficient: (balance: string) =>
    `Solde insuffisant. Le wallet contient ${balance}.`,
  ethGasNote:
    "Vous payez les frais de gas Ethereum en ETH. MetaMask vous demande de confirmer chaque étape.",
  ethSendNative: (symbol: string) => `Déposer ${symbol} avec MetaMask`,
  ethSendErc20: (symbol: string) =>
    `Approuver et déposer ${symbol} avec MetaMask`,
  ethSending: "En attente de MetaMask…",
  ethStepsAria: "Étapes du dépôt",
  ethStepReset: (symbol: string) =>
    `Réinitialiser l'allocation ${symbol} précédente`,
  ethStepApprove: (symbol: string) =>
    `Approuver ${symbol} pour le contrat helper`,
  ethStepDeposit: "Envoyer le dépôt au contrat helper",
  ethStepPending: "En attente",
  ethStepActive: "Confirmez dans MetaMask",
  ethStepConfirming: "En attente de la confirmation Ethereum",
  ethStepDone: "Terminé",
  ethStepSkipped: "Ignoré : l'allocation existante couvre le montant",
  ethStepFailed: "Échec",
  ethSentTitle: "Transaction de dépôt envoyée",
  ethSentTracking:
    "Le suivi du dépôt ci-dessous la prend en compte une fois la transaction finalisée par Ethereum.",
  ethTxHash: "Hash de la transaction Ethereum",
  ethApprovalHash: "Hash de la transaction d'approbation",
  ethNewDeposit: "Préparer un autre dépôt",
  ethTxRejected:
    "La transaction a été rejetée dans MetaMask. Rien n'a été envoyé.",
  ethTxFailed: (detail: string | undefined) =>
    detail ? `La transaction a échoué : ${detail}` : "La transaction a échoué.",
  ethTxReverted:
    "Ethereum a annulé la transaction. Vérifiez-la sur Etherscan avant de réessayer.",
  ethTxInsufficientGas:
    "Le wallet ne contient pas assez d'ETH pour le montant et les frais de gas.",
  ethTxTimeout:
    "La confirmation prend plus de temps que prévu. Vérifiez la transaction sur Etherscan, puis réessayez.",
  ethContractInvalid:
    "L'adresse du contrat helper dans les instructions de dépôt n'est pas valide. Rien n'a été envoyé.",
};

export default fr;
