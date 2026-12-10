import type en from "./en";

const ptBR: typeof en = {
  label: "O que é TTI",
  title: "TTI são os dez mil.",
  p1: "Organizado. Confiável. Intercambiável por design: cada unidade é idêntica, cada transferência é liquidada da mesma forma.",
  p2: "TTI faz uma única coisa, e a faz sem falhar: movimenta valor.",
  p3: "Um instrumento vale tanto quanto a mão que o segura.",
  vaultTitle: "Entendendo o TTI: o cofre e o mercado",
  vaultIntro:
    "O TTI é um experimento único de escassez on-chain, com limite rígido de exatamente 10.000 tokens. Mas como ele realmente mantém seu valor e é negociado? Pense nele em duas partes: o guarda-volumes e a concessionária.",
  reserveHeading: "1. A Reserva de garantia (o tíquete do guarda-volumes)",
  reserveText:
    "Quando você cunha TTI, um valor fixo do pagamento (10.000 USD por TTI inteiro) vai direto para a Reserva de garantia do contrato inteligente. Pense no seu TTI como um tíquete de guarda-volumes. Você pode devolver seu tíquete ao contrato a qualquer momento e receber até 10.000 USD por TTI: o menor entre 10.000 USD e sua parte dos ativos efetivamente mantidos na reserva, às taxas do momento. O TTI devolvido nunca é queimado; ele simplesmente volta ao contrato para ser leiloado mais tarde.",
  poolHeading: "2. O pool de liquidez (a concessionária de carros usados)",
  poolText1:
    "Para vender um único carro, basta publicar um anúncio classificado. Mas para manter uma concessionária onde qualquer pessoa possa entrar e negociar na hora, você precisa tanto de estoque quanto de dinheiro no caixa. É isso que o pool de liquidez do TTI é: um mercado compartilhado que contém tanto TTI quanto tokens de pagamento (como ckUSDC ou ckBTC).",
  poolText2:
    'Como o pool precisa dos dois lados para funcionar, o contrato exige "skin in the game" (comprometimento próprio). A cada cunhagem, uma parte obrigatória dos seus TTI recém-cunhados e da contrapartida em dólares é bloqueada no pool em seu nome (por até 3 meses) para garantir que o mercado sempre tenha profundidade. Para o restante dos seus tokens, a escolha é sua: fornecer mais liquidez para ganhar taxas ou guardá-los de reserva na sua carteira.',
  factsTitle: "Os fatos",
  factMaxSupply: "Oferta máxima: 10.000 TTI",
  factDecimals: "8 casas decimais",
  factSmallestUnit: "Menor unidade: 0,00000001 TTI",
  factLedger: "Ledger ICRC-3 com um canister de índice separado",
  ledgerStandards: "Padrões do ledger",
};

export default ptBR;
