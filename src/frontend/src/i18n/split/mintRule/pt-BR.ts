import type en from "./en";

const share =
  "Cada cunhagem é precificada em 10.000 USD de principal da reserva mais a liquidez pareada, com uma taxa do criador de 1%. Não há bloqueio de liquidez.";
const remainder =
  "O caminho A coloca os TTI cunhados no pool com o ativo pareado e entrega IS a você. O caminho B envia os TTI para sua carteira e coloca um par não-TTI separado no pool.";
const payment =
  "A reserva sempre recebe exatamente 10.000 USD × q. O criador recebe 1% da base de 20.000 USD × q. O restante é a liquidez que você aporta, que permanece na sua posição.";
const redemption =
  "TTI pode ser cedido contra a reserva de garantia pelo menor valor entre 10.000 USD por TTI e sua parcela da reserva.";

const ptBR: typeof en = {
  share,
  remainder,
  payment,
  redemption,
  all: `${share} ${remainder} ${payment} ${redemption}`,
};

export default ptBR;
