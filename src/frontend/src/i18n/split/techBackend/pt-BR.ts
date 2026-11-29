import type en from "./en";

const ptBR: typeof en = {
  oracleCoinbase:
    "Preço spot da Coinbase para ICP-USD, BTC-USD, USDC-USD e USDT-USD (https://api.coinbase.com/v2/prices/<PAIR>/spot)",
  oracleCoingecko:
    "Preço simples da CoinGecko para internet-computer, bitcoin, usd-coin e tether, se a Coinbase estiver indisponível (https://api.coingecko.com/api/v3/simple/price)",
  refreshPolicy:
    "Logo antes de cada cunhagem, cada cessão e cada liquidação de leilão, o contrato lê ele mesmo as cotações em USD de que precisa, na Coinbase e na CoinGecko em paralelo. São chamadas HTTP não replicadas: um único nó da rede faz cada chamada. A cotação usada foi lida menos de 30 segundos antes, e a outra fonte a confirma com diferença de no máximo 2 % (leitura com menos de 5 minutos). Sem uma cotação atualizada e confirmada, a operação é recusada e nada é cobrado. As cotações também são atualizadas uma vez por hora para exibição.",
  roundingRule:
    "Os valores em TTTI-T são arredondados para baixo a 1 unidade base (0,00000001 TTTI-T). O custo de um valor entregue é arredondado para cima a 1 unidade base do token pago (ICP e ckBTC: 8 casas decimais; ckUSDC e ckUSDT: 6 casas decimais).",
  excessPaymentHandling:
    "Nenhum valor do token pago além do custo do que é entregue é retirado.",
  deliveryOrder:
    "Primeiro a cunhagem nova, até a oferta máxima de 1 TTTI-T (100_000_000 unidades base); o que ainda pode ser cunhado é a oferta máxima menos a oferta total. Os tokens não podem ser queimados. As taxas de transferência cobradas na conta de taxas pertencem ao criador e nunca são entregues aos compradores.",
};

export default ptBR;
