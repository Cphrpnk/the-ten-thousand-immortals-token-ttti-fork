import type en from "./en";

const ko: typeof en = {
  oracleCoinbase:
    "ICP-USD, BTC-USD, USDC-USD 및 USDT-USD에 대한 Coinbase 현물 가격 (https://api.coinbase.com/v2/prices/<PAIR>/spot)",
  oracleCoingecko:
    "Coinbase를 사용할 수 없는 경우, internet-computer, bitcoin, usd-coin 및 tether에 대한 CoinGecko 단순 가격 (https://api.coingecko.com/api/v3/simple/price)",
  refreshPolicy:
    "각 발행, 각 양도, 각 경매 정산 직전에 계약은 필요한 USD 환율을 Coinbase와 CoinGecko에서 병렬로 직접 읽습니다. 이는 복제되지 않는 HTTP 호출로, 각 호출은 네트워크의 노드 하나가 수행합니다. 사용되는 환율은 30초 이내에 읽은 것이며, 다른 출처가 2 % 이내로 이를 확인합니다(5분 이내의 판독). 최신이며 확인된 환율이 없으면 작업이 거부되고 아무것도 차감되지 않습니다. 환율은 표시를 위해 한 시간에 한 번도 갱신됩니다.",
  roundingRule:
    "TTTI-T 금액은 기본 단위 1개(0.00000001 TTTI-T) 단위로 내림합니다. 지급되는 금액의 비용은 결제 토큰의 기본 단위 1개 단위로 올림합니다(ICP 및 ckBTC: 소수점 8자리, ckUSDC 및 ckUSDT: 소수점 6자리).",
  excessPaymentHandling:
    "지급되는 것의 비용을 초과하는 결제 토큰은 전혀 가져가지 않습니다.",
  deliveryOrder:
    "먼저 신규 발행이 이루어지며, 최대 공급량 1 TTTI-T(기본 단위 100_000_000개)까지입니다. 아직 발행 가능한 수량은 최대 공급량에서 총 공급량을 뺀 값입니다. 토큰은 소각할 수 없습니다. 수수료 계정에 징수된 전송 수수료는 창작자에게 귀속되며 구매자에게 절대 지급되지 않습니다.",
};

export default ko;
