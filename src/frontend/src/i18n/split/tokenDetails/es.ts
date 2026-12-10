import type en from "./en";

const es: typeof en = {
  label: "Qué es TTI",
  title: "TTI son los diez mil.",
  p1: "Organizado. Fiable. Intercambiable por diseño: cada unidad es idéntica, cada transferencia se liquida de la misma manera.",
  p2: "TTI hace una sola cosa, y la hace sin fallar: mueve valor.",
  p3: "Un instrumento solo vale lo que la mano que lo sostiene.",
  vaultTitle: "Entender TTI: la bóveda y el mercado",
  vaultIntro:
    "TTI es un experimento único de escasez on-chain, con un tope fijo de exactamente 10.000 tokens. Pero ¿cómo conserva realmente su valor y cómo se negocia? Piénselo en dos partes: el guardarropa y el concesionario.",
  reserveHeading: "1. La Reserva de garantía (el tique del guardarropa)",
  reserveText:
    "Cuando usted acuña TTI, una cantidad fija del pago (10.000 USD por TTI completo) va directamente a la Reserva de garantía del contrato inteligente. Piense en su TTI como un tique de guardarropa. Puede devolver su tique al contrato en cualquier momento y recibir hasta 10.000 USD por TTI: el menor entre 10.000 USD y su parte de los activos realmente mantenidos en la reserva, a los tipos del momento. El TTI devuelto nunca se quema; simplemente vuelve al contrato para subastarse más adelante.",
  poolHeading: "2. El pool de liquidez (el concesionario de coches usados)",
  poolText1:
    "Para vender un solo coche, basta con poner un anuncio clasificado. Pero para llevar un concesionario donde cualquiera pueda entrar y negociar al instante, hacen falta tanto existencias como dinero en la caja. Eso es el pool de liquidez de TTI: un mercado compartido que contiene tanto TTI como tokens de pago (como ckUSDC o ckBTC).",
  poolText2:
    'Como el pool necesita ambos lados para funcionar, el contrato exige "skin in the game" (implicación propia). En cada acuñación, una parte obligatoria de sus TTI recién acuñados y de su contrapartida en dólares se bloquea en el pool a su nombre (hasta 3 meses) para garantizar que el mercado tenga siempre profundidad. Para el resto de sus tokens, la elección es suya: aportar más liquidez para ganar comisiones o guardarlos en reserva en su wallet.',
  factsTitle: "Los hechos",
  factMaxSupply: "Suministro máximo: 10,000 TTI",
  factDecimals: "8 decimales",
  factSmallestUnit: "Unidad más pequeña: 0.00000001 TTI",
  factLedger: "Ledger ICRC-3 con un canister de índice separado",
  ledgerStandards: "Estándares del ledger",
};

export default es;
