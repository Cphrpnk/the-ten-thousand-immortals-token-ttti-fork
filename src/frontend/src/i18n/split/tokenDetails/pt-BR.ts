import type en from "./en";

const ptBR: typeof en = {
  label: "O que é TTTI",
  title: "TTTI são os dez mil.",
  p1: "Organizado. Confiável. Intercambiável por design: cada unidade é idêntica, cada transferência é liquidada da mesma forma.",
  p2: "TTTI faz uma única coisa, e a faz sem falhar: movimenta valor.",
  p3: "Um instrumento vale tanto quanto a mão que o segura.",
  vaultTitle: "Entendendo o TTTI-T: o cofre e o mercado",
  vaultIntro:
    "O TTTI-T é um experimento único de escassez on-chain, com limite rígido de exatamente 1 token. Mas como ele realmente mantém seu valor e é negociado? Pense nele em duas partes: o guarda-volumes e a concessionária.",
  reserveHeading: "1. A Reserva de garantia (o tíquete do guarda-volumes)",
  reserveText:
    "Quando você cunha TTTI-T, um valor fixo do pagamento (10.000 USD por TTTI-T inteiro) vai direto para a Reserva de garantia do contrato inteligente. Pense no seu TTTI-T como um tíquete de guarda-volumes. Você pode devolver seu tíquete ao contrato a qualquer momento e receber até 10.000 USD por TTTI-T: o menor entre 10.000 USD e sua parte dos ativos efetivamente mantidos na reserva, às taxas do momento. O TTTI-T devolvido nunca é queimado; ele simplesmente volta ao contrato para ser leiloado mais tarde.",
  poolHeading: "2. O pool de liquidez (a concessionária de carros usados)",
  poolText1:
    "Para vender um único carro, basta publicar um anúncio classificado. Mas para manter uma concessionária onde qualquer pessoa possa entrar e negociar na hora, você precisa tanto de estoque quanto de dinheiro no caixa. É isso que o pool de liquidez do TTTI-T é: um mercado compartilhado que contém tanto TTTI-T quanto tokens de pagamento (como ckUSDC ou ckBTC).",
  poolText2:
    'Como o pool precisa dos dois lados para funcionar, o contrato exige "skin in the game" (comprometimento próprio). A cada cunhagem, uma parte obrigatória dos seus TTTI-T recém-cunhados e da contrapartida em dólares é bloqueada no pool em seu nome (por até 3 meses) para garantir que o mercado sempre tenha profundidade. Para o restante dos seus tokens, a escolha é sua: fornecer mais liquidez para ganhar taxas ou guardá-los de reserva na sua carteira.',
  factsTitle: "Os fatos",
  factMaxSupply: "Oferta máxima: 10.000 TTTI",
  factDecimals: "8 casas decimais",
  factSmallestUnit: "Menor unidade: 0,00000001 TTTI",
  factLedger:
    "Ledger continuado a partir de versões de teste anteriores (veja Detalhes técnicos)",
  ledgerStandards: "Padrões do ledger",
};

export default ptBR;
