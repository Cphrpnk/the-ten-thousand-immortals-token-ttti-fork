import type en from "./en";

const es: typeof en = {
  oracleCoinbase:
    "Precio spot de Coinbase para ICP-USD, BTC-USD, USDC-USD y USDT-USD (https://api.coinbase.com/v2/prices/<PAIR>/spot)",
  oracleCoingecko:
    "Precio simple de CoinGecko para internet-computer, bitcoin, usd-coin y tether, si Coinbase no está disponible (https://api.coingecko.com/api/v3/simple/price)",
  refreshPolicy:
    "Justo antes de cada acuñación, cada cesión y cada liquidación de subasta, el contrato lee por sí mismo los tipos de cambio en USD que necesita, de Coinbase y CoinGecko en paralelo. Son llamadas HTTP no replicadas: un solo nodo de la red hace cada llamada. El tipo usado se leyó menos de 30 segundos antes, y la otra fuente lo confirma con una diferencia máxima del 2 % (lectura de menos de 5 minutos). Sin un tipo actualizado y confirmado, la operación se rechaza y no se cobra nada. Los tipos también se actualizan una vez por hora para su visualización.",
  roundingRule:
    "Los importes de TTTI-T se redondean a la baja a 1 unidad base (0.00000001 TTTI-T). El coste de un importe entregado se redondea al alza a 1 unidad base del token pagado (ICP y ckBTC: 8 decimales; ckUSDC y ckUSDT: 6 decimales).",
  excessPaymentHandling:
    "No se toma ninguna cantidad del token pagado por encima del coste de lo que se entrega.",
  deliveryOrder:
    "Primero la acuñación nueva, hasta el suministro máximo de 1 TTTI-T (100_000_000 unidades base); lo que aún puede acuñarse es el suministro máximo menos el suministro total. Los tokens no se pueden quemar. Las comisiones de transferencia cobradas en la cuenta de comisiones pertenecen al creador y nunca se entregan a los compradores.",
};

export default es;
