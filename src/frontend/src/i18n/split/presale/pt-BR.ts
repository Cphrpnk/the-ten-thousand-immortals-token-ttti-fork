import mintRule from "../mintRule/pt-BR";
import type en from "./en";

const ptBR: typeof en = {
  label: "Cunhagem primária",
  intro:
    "TTI é um direito proporcional sobre a reserva de garantia. Você faz um depósito e recebe TTI. O token é ao portador: quem o tem pode devolvê-lo e recuperar sua parte da reserva comum, limitada a 10.000 USD por TTI enquanto a cunhagem primária estiver aberta. TTI não se converte em outro token.",
  errorText:
    "Os números da alocação ao vivo estão temporariamente indisponíveis.",
  retry: "Tentar novamente",
  statusComplete: "Cunhagem encerrada — o restante vai para leilões selados",
  statusPaused: "Cunhagem pausada",
  statusCurrent: "Cunhagem em andamento",
  pricePerToken: "Preço por TTI (antes da taxa)",
  totalSupply: "Oferta total",
  remaining: "Restante",
  progressAria: (percent: string) =>
    `Oferta total: ${percent}% da oferta máxima`,
  totalSupplyLine: (
    total: string,
    max: string,
    symbol: string,
    percent: string,
  ) => `Oferta total: ${total} / ${max} ${symbol} (${percent}%)`,
  disclosuresTitle: "Declarações do criador",
  disclosure1: `${mintRule.all} O depósito de uma solicitação de par recusada, em qualquer token (inclusive TTI), vai para a liquidez permanente reservada. As posições do criador são declaradas e públicas: os valores mantidos para o criador, por token, constam na página Pools. O criador não defende nenhum preço nem negocia para gerar volume. Qualquer pessoa, inclusive o criador, pode fornecer liquidez a seu critério e retirá-la conforme as regras de bloqueio. Confie apenas no que você puder verificar.`,
  disclosure2:
    "TTI e THAT têm o mesmo criador. TTI não tem nenhum vínculo com THAT: não pode ser trocado por THAT, nem usado dentro de THAT, nem convertido em qualquer outra coisa.",
};

export default ptBR;
