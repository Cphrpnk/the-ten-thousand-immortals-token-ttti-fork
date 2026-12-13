import type en from "./en";

const fr: typeof en = {
  label: "Ce qu'est TTI",
  title: "TTI, ce sont les dix mille.",
  p1: "Organisé. Fiable. Interchangeable par conception : chaque unité est identique, chaque transfert se règle de la même manière.",
  p2: "TTI fait une seule chose, et la fait sans faillir : il fait circuler la valeur.",
  p3: "Un instrument ne vaut que par la main qui le tient.",
  vaultTitle: "Comprendre TTI : le coffre et le marché",
  vaultIntro:
    "TTI est une expérience unique de rareté on-chain, plafonnée à exactement 10 000 jetons. Mais comment conserve-t-il réellement sa valeur et comment s'échange-t-il ? Voyez-le en deux parties : le vestiaire et le concessionnaire.",
  reserveHeading: "1. La Réserve de garantie (le ticket de vestiaire)",
  reserveText:
    "Lorsque vous mintez des TTI, un montant fixe du paiement (10 000 USD par TTI entier) va directement dans la Réserve de garantie du smart contract. Voyez votre TTI comme un ticket de vestiaire. Vous pouvez rendre votre ticket au contrat à tout moment et recevoir jusqu'à 10 000 USD par TTI : le plus bas de 10 000 USD et de sa part des actifs réellement détenus dans la réserve, aux taux du moment. Le TTI rendu n'est jamais brûlé ; il retourne simplement dans le contrat pour être mis aux enchères plus tard.",
  poolHeading:
    "2. Le pool de liquidité (le concessionnaire de voitures d'occasion)",
  poolText1:
    "Pour vendre une seule voiture, il suffit de passer une petite annonce. Mais pour tenir une concession où chacun peut entrer et échanger instantanément, il faut à la fois du stock et de l'argent dans la caisse. C'est ce qu'est le pool de liquidité TTI : un marché commun qui détient à la fois des TTI et des jetons de paiement (comme ckUSDC ou ckBTC).",
  poolText2:
    "Le chemin A ajoute vos TTI nouvellement mintés et leur contrepartie en dollars au pool TTI/actif en votre nom, sans verrouillage. Le chemin B envoie les TTI dans votre portefeuille et met en pool une paire non-TTI distincte. Vous pouvez retirer la position poolée selon les règles du pool.",
  factsTitle: "Les faits",
  factMaxSupply: "Offre maximale : 10,000 TTI",
  factDecimals: "8 décimales",
  factSmallestUnit: "Plus petite unité : 0.00000001 TTI",
  factLedger: "Ledger ICRC-3 avec un canister d'index séparé",
  ledgerStandards: "Standards du ledger",
};

export default fr;
