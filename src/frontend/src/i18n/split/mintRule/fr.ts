import type en from "./en";

const share =
  "Chaque mint est tarifé à 10 000 USD de principal de réserve plus la liquidité appariée, avec une commission créateur de 1 %. Il n'y a aucun verrouillage de liquidité.";
const remainder =
  "Le chemin A met en pool les TTI mintés avec l'actif apparié et vous donne de l'IS. Le chemin B envoie les TTI dans votre portefeuille et met en pool une paire non-TTI distincte.";
const payment =
  "La réserve reçoit toujours exactement 10 000 USD × q. Le créateur reçoit 1 % de la base de 20 000 USD × q. Le reste est la liquidité que vous apportez, qui reste dans votre position.";
const redemption =
  "Le TTI peut être cédé contre la réserve de garantie pour le plus faible de 10 000 USD par TTI et de sa part de la réserve.";

const fr: typeof en = {
  share,
  remainder,
  payment,
  redemption,
  all: `${share} ${remainder} ${payment} ${redemption}`,
};

export default fr;
