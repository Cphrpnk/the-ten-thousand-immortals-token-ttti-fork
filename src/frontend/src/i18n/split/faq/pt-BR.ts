import type en from "./en";

const ptBR: typeof en = {
  label: "Perguntas",
  title: "Antes de cunhar",
  intro:
    "Respostas claras sobre o token, as carteiras e como funciona a cunhagem.",
  whatQ: "O que é TTTI-T?",
  whatA:
    "TTTI-T é a versão de teste do TTTI, uma moeda de troca no Internet Computer. O ledger usa 8 casas decimais, e esta versão de teste contém um token. O pagamento é feito em ICP, ckBTC, ckETH, ckUSDC ou ckUSDT, conforme a regra do mint explicada na pergunta seguinte.",
  mintRuleQ: "Como é calculado o pagamento de um mint?",
  noReturns: "Não há promessa de retorno de qualquer tipo.",
  icpQ: "Como consigo um token de pagamento?",
  icpBefore:
    "O TTTI-T é cunhado com ICP, ckBTC, ckETH, ckUSDC ou ckUSDT, ou por um depósito de BTC ou Ethereum. Se você ainda não tem nenhum, acesse primeiro ",
  icpLink: "Obter ICP",
  icpAfter:
    " para conhecer formas confiáveis de comprar ICP e enviá-lo à sua carteira; depois volte para cunhar.",
  btcQ: "Posso pagar em BTC?",
  rateQ: "Como a cotação em USD é definida?",
  rateA:
    "Logo antes de cada cunhagem e de cada cessão, o contrato lê a cotação em USD dos tokens envolvidos (ICP, BTC, ETH, USDC, USDT) na Coinbase e na CoinGecko; um único nó da rede faz cada chamada. A cotação usada tem menos de 30 segundos e as duas fontes devem concordar com diferença de no máximo 2 %. Caso contrário, a operação é recusada e nada é cobrado.",
  walletsQ: "Quais carteiras são compatíveis?",
  walletsA:
    "A carteira integrada é a opção padrão. Você também pode conectar Plug, OISY ou NFID Wallet. O MetaMask serve apenas para assinar depósitos de Ethereum. O app lê seus saldos e você mesmo assina cada transferência.",
  whereQ: "Onde aparecem os tokens cunhados?",
  whereBefore:
    "O TTTI-T cunhado é entregue na conta com a qual você entrou. Ele aparece em TTTI-T na ",
  whereLink: "página Carteira",
  whereAfter:
    ". Se preferir, você pode adicionar um endereço de entrega opcional (um Principal ID) antes de cunhar — ele nunca é obrigatório.",
  supplyQ: "Quantos tokens podem existir?",
  supplyIntro: "TTTI é a versão futura; TTTI-T é o teste em andamento.",
  liquidityQ: "Como funcionam os pools de liquidez?",
  liquidityA:
    "Qualquer pessoa pode fornecer liquidez e retirá-la. As posições de liquidez são públicas e vinculadas ao identificador no TTTI. O protocolo nunca coloca uma ordem vinculada ao preço e não cria nenhum TTTI-T. A liquidez permanente é uma gestão de profundidade: um reequilíbrio mecânico e público da parte do protocolo, nunca condicionado ao preço. Apenas o rendimento observado, ou seja, as taxas efetivamente pagas nos últimos 30 dias, é exibido. Não há promessa de retorno.",
  privacyQ: "O que é público e o que o app guarda?",
  privacyA:
    "Cada cunhagem e cada transferência é registrada de forma pública e permanente no ledger do token utilizado: ICP, ckBTC, ckETH, ckUSDC, ckUSDT ou TTTI-T. Qualquer pessoa pode ver os valores, as contas e os horários. As transferências de Bitcoin e Ethereum são públicas em suas próprias blockchains: qualquer pessoa pode ver seus identificadores de transação, seus endereços e seus valores. As posições de liquidez são públicas e vinculadas ao seu identificador. Além disso, o app guarda apenas seus registros de cunhagem com seus valores e números de bloco, seu endereço de entrega, a data em que você aceitou os termos da carteira, seus acompanhamentos de depósitos BTC e Ethereum (endereço de depósito, identificadores de transação e status de cada depósito) e seu catálogo de endereços privado.",
};

export default ptBR;
