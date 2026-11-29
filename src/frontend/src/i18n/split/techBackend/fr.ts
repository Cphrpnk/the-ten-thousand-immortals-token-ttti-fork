import type en from "./en";

const fr: typeof en = {
  oracleCoinbase:
    "Prix spot Coinbase pour ICP-USD, BTC-USD, USDC-USD et USDT-USD (https://api.coinbase.com/v2/prices/<PAIR>/spot)",
  oracleCoingecko:
    "Prix simple CoinGecko pour internet-computer, bitcoin, usd-coin et tether, si Coinbase est indisponible (https://api.coingecko.com/api/v3/simple/price)",
  refreshPolicy:
    "Juste avant chaque mint, chaque cession et chaque règlement d'enchère, le contrat lit lui-même les taux USD dont il a besoin, auprès de Coinbase et de CoinGecko en parallèle. Ce sont des appels HTTP non répliqués : un seul nœud du réseau fait chaque appel. Le taux utilisé a été lu moins de 30 secondes plus tôt, et l'autre source le confirme à 2 % près (lecture de moins de 5 minutes). Sans taux à jour et confirmé, l'opération est refusée et rien n'est prélevé. Les taux sont aussi rafraîchis une fois par heure pour l'affichage.",
  roundingRule:
    "Les montants en TTTI-T sont arrondis à l'inférieur à 1 unité de base (0.00000001 TTTI-T). Le coût d'un montant livré est arrondi au supérieur à 1 unité de base du jeton payé (ICP et ckBTC : 8 décimales ; ckUSDC et ckUSDT : 6 décimales).",
  excessPaymentHandling:
    "Aucun montant du jeton payé au-delà du coût de ce qui est livré n'est prélevé.",
  deliveryOrder:
    "Frappe nouvelle d'abord, jusqu'à l'offre maximale de 1 TTTI-T (100_000_000 unités de base) ; ce qui peut encore être frappé est l'offre maximale moins l'offre totale. Les jetons ne peuvent pas être brûlés. Les frais de transfert perçus sur le compte de frais appartiennent au créateur et ne sont jamais livrés aux acheteurs.",
};

export default fr;
