import { defineDict } from "../core/dict";

/**
 * Fee, price and BTC payment sentences. English is the single source used by
 * PRICE_TEXT / CYCLES_FEE_TEXT (lib/token.ts) and BTC_PAYMENT_TEXT /
 * BTC_WALLET_CONVERSION_TEXT (components/btcPaymentText.ts). Numbers, fees and
 * symbols have identical values in every language; embedded numbers use each
 * language's local notation (en 10,000 · fr 10 000 · es/pt-BR 10.000 ·
 * zh-Hans/ko/pa-Guru 10,000; decimals 1.01 or 1,01 accordingly).
 */
export const FEE_TEXT = defineDict({
  en: {
    price:
      "Price: $10,000 of Reserve principal per TTI, plus the paired liquidity and a 1% creator fee. Minimum mint: 0.0001 TTI.",
    cyclesFee:
      "The creator receives 1% of the $20,000 × q base, paid in the reserve asset. The Reserve receives exactly $10,000 × q. The rest forms the liquidity position and IS. No extra TTI is created for pools. The Reserve keeps its own cycles reserve topped up; this does not change the mint cost or the creator fee.",
    btcDeposit: (minDeposit: string, confirmations: string) =>
      `Minimum deposit ${minDeposit}. ckBTC is created after ${confirmations} Bitcoin confirmations (about 1 hour). 1% goes to the creator after the cycles reserve. Refunds are made in ckBTC.`,
    btcPayment:
      "Paying in BTC goes through ckBTC. The app shows a personal Bitcoin deposit address that stays the same for this flow and is reused for every transfer. Each transfer is recorded by its transaction ID (txid) and tracked; the progress is kept when you leave the page. After the Bitcoin confirmations required by the ckBTC minter (about 6), the minter creates the equivalent ckBTC, which is minted into TTI under the mint rule (Path A pooled or Path B to wallet). 1% of the ckBTC goes to the creator, after the cycles reserve; the rest forms the minter's position and the Guarantee reserve (10,000 USD per TTI minted, held in ckBTC, with no conversion). Several transfers sent back-to-back are each converted as their confirmations arrive, oldest first. Refunds are made in ckBTC.",
    btcWalletConversion:
      "The wallet can also convert BTC to ckBTC alone, through a separate personal deposit address that also stays the same and is tracked in the same way; the ckBTC stays in your wallet. The app takes no fee on this conversion; the ckBTC minter's own fees apply.",
  },
  fr: {
    price:
      "Prix : 10 000 USD de principal de réserve par TTI, plus la liquidité appariée et une commission créateur de 1 %. Mint minimum : 0,0001 TTI.",
    cyclesFee:
      "Le créateur reçoit 1 % de la base de 20 000 USD × q, payés dans l'actif de réserve. La réserve reçoit exactement 10 000 USD × q. Le reste forme la position de liquidité et l'IS. Aucun TTI supplémentaire n'est créé pour les pools. La réserve maintient sa propre réserve de cycles ; cela ne change ni le coût du mint ni la commission du créateur.",
    btcDeposit: (minDeposit: string, confirmations: string) =>
      `Dépôt minimum ${minDeposit}. Le ckBTC est créé après ${confirmations} confirmations Bitcoin (environ 1 heure). 1% revient au créateur après la réserve de cycles. Les remboursements sont effectués en ckBTC.`,
    btcPayment:
      "Le paiement en BTC passe par le ckBTC. L'app affiche une adresse de dépôt Bitcoin personnelle, qui reste la même pour ce parcours et sert à chaque transfert. Chaque transfert est enregistré par son identifiant de transaction (txid) et suivi ; la progression est conservée lorsque vous quittez la page. Après les confirmations Bitcoin exigées par le minter ckBTC (environ 6), le minter crée l'équivalent en ckBTC, qui est minté en TTI selon la règle du mint (chemin A poolé ou chemin B vers le portefeuille). 1% du ckBTC revient au créateur, après la réserve de cycles ; le reste constitue la position du minter et la réserve de garantie (10 000 USD par TTI minté, détenus en ckBTC, sans conversion). Plusieurs transferts envoyés coup sur coup sont chacun convertis à mesure que leurs confirmations arrivent, du plus ancien au plus récent. Les remboursements sont effectués en ckBTC.",
    btcWalletConversion:
      "Le wallet peut aussi convertir uniquement du BTC en ckBTC, via une adresse de dépôt personnelle distincte qui reste elle aussi la même et est suivie de la même façon ; le ckBTC reste dans votre wallet. L'app ne prélève aucun frais sur cette conversion ; les frais propres du minter ckBTC s'appliquent.",
  },
  es: {
    price:
      "Precio: 10.000 USD de principal de reserva por TTI, más la liquidez emparejada y una comisión del creador del 1 %. Acuñación mínima: 0,0001 TTI.",
    cyclesFee:
      "El creador recibe el 1 % de la base de 20.000 USD × q, pagado en el activo de reserva. La reserva recibe exactamente 10.000 USD × q. El resto forma la posición de liquidez y el IS. No se crea ningún TTI adicional para los pools. La reserva mantiene su propia reserva de ciclos; esto no cambia el coste de acuñación ni la comisión del creador.",
    btcDeposit: (minDeposit: string, confirmations: string) =>
      `Depósito mínimo ${minDeposit}. El ckBTC se crea tras ${confirmations} confirmaciones de Bitcoin (aproximadamente 1 hora). El 1% corresponde al creador después de la reserva de cycles. Los reembolsos se realizan en ckBTC.`,
    btcPayment:
      "El pago en BTC pasa por ckBTC. La app muestra una dirección de depósito de Bitcoin personal, que se mantiene igual para este recorrido y se reutiliza en cada transferencia. Cada transferencia se registra por su identificador de transacción (txid) y se sigue; el progreso se conserva al salir de la página. Tras las confirmaciones de Bitcoin exigidas por el minter de ckBTC (aproximadamente 6), el minter crea el ckBTC equivalente, que se acuña en TTI según la regla de acuñación (ruta A en pool o ruta B a la billetera). El 1% del ckBTC corresponde al creador, después de la reserva de cycles; el resto forma la posición del minter y la reserva de garantía (10 000 USD por cada TTI acuñado, mantenidos en ckBTC, sin conversión). Varias transferencias enviadas una tras otra se convierten cada una a medida que llegan sus confirmaciones, de la más antigua a la más reciente. Los reembolsos se realizan en ckBTC.",
    btcWalletConversion:
      "El wallet también puede convertir solo BTC en ckBTC, mediante una dirección de depósito personal distinta que también se mantiene igual y se sigue del mismo modo; el ckBTC permanece en su wallet. La app no cobra ninguna comisión por esta conversión; se aplican las comisiones propias del minter de ckBTC.",
  },
  "zh-Hans": {
    price:
      "价格：每枚 TTI 10,000 USD 储备本金，加上配对流动性和 1% 创建者费用。最低铸造量：0.0001 TTI。",
    cyclesFee:
      "创建者获得 20,000 USD × q 基数的 1%，以储备资产支付。储备精确收到 10,000 USD × q。其余形成流动性仓位和 IS。不为池额外创建 TTI。储备维持自身的周期储备；这不会改变铸造成本或创建者费用。",
    btcDeposit: (minDeposit: string, confirmations: string) =>
      `最低存款 ${minDeposit}。ckBTC 在 ${confirmations} 次 Bitcoin 确认后创建（约 1 小时）。其中 1% 在 cycles 储备之后归创建者所有。退款以 ckBTC 进行。`,
    btcPayment:
      "以 BTC 支付需经由 ckBTC。应用会显示一个个人 Bitcoin 存款地址，该地址在此流程中保持不变，并用于每一笔转账。每笔转账按其交易 ID（txid）记录并跟踪；离开页面后进度仍会保留。在达到 ckBTC minter 要求的 Bitcoin 确认数（约 6 次）后，minter 创建等额的 ckBTC，并按铸造规则（路径 A 入池或路径 B 到钱包）铸造为 TTI。ckBTC 的 1% 在 cycles 储备之后归创建者所有，其余部分构成铸造者的头寸和担保储备（每铸造 1 个 TTI，有 10,000 USD 以 ckBTC 持有，不进行兑换）。连续发送的多笔转账会在各自的确认到达后分别兑换，按从早到晚的顺序进行。退款以 ckBTC 进行。",
    btcWalletConversion:
      "钱包也可以通过另一个同样保持不变、并以相同方式跟踪的个人存款地址，仅将 BTC 转换为 ckBTC；ckBTC 保留在您的钱包中。应用对此转换不收取任何费用；ckBTC minter 自身的费用适用。",
  },
  "pt-BR": {
    price:
      "Preço: 10.000 USD de principal da reserva por TTI, mais a liquidez pareada e uma taxa do criador de 1%. Cunhagem mínima: 0,0001 TTI.",
    cyclesFee:
      "O criador recebe 1% da base de 20.000 USD × q, pago no ativo da reserva. A reserva recebe exatamente 10.000 USD × q. O restante forma a posição de liquidez e o IS. Nenhum TTI adicional é criado para os pools. A reserva mantém sua própria reserva de ciclos; isso não altera o custo da cunhagem nem a taxa do criador.",
    btcDeposit: (minDeposit: string, confirmations: string) =>
      `Depósito mínimo ${minDeposit}. O ckBTC é criado após ${confirmations} confirmações de Bitcoin (cerca de 1 hora). 1% vai para o criador depois da reserva de cycles. Os reembolsos são feitos em ckBTC.`,
    btcPayment:
      "O pagamento em BTC passa pelo ckBTC. O app mostra um endereço de depósito de Bitcoin pessoal, que permanece o mesmo para este fluxo e é reutilizado em cada transferência. Cada transferência é registrada pelo seu identificador de transação (txid) e acompanhada; o progresso é mantido quando você sai da página. Após as confirmações de Bitcoin exigidas pelo minter de ckBTC (cerca de 6), o minter cria o ckBTC equivalente, que é cunhado em TTI conforme a regra de cunhagem (caminho A no pool ou caminho B para a carteira). 1% do ckBTC vai para o criador, depois da reserva de cycles; o restante forma a posição do minter e a reserva de garantia (10.000 USD por TTI mintado, mantidos em ckBTC, sem conversão). Várias transferências enviadas em sequência são convertidas, cada uma, à medida que suas confirmações chegam, da mais antiga para a mais recente. Os reembolsos são feitos em ckBTC.",
    btcWalletConversion:
      "O wallet também pode converter apenas BTC em ckBTC, por meio de um endereço de depósito pessoal separado, que também permanece o mesmo e é acompanhado da mesma forma; o ckBTC permanece no seu wallet. O app não cobra taxa nessa conversão; aplicam-se as taxas próprias do minter de ckBTC.",
  },
  ko: {
    price:
      "가격: TTI당 준비금 원금 10,000 USD에 대응 유동성과 창작자 수수료 1%를 더한 금액입니다. 최소 발행: 0.0001 TTI.",
    cyclesFee:
      "창작자는 20,000 USD × q 기준의 1%를 준비금 자산으로 받습니다. 준비금은 정확히 10,000 USD × q를 받습니다. 나머지는 유동성 포지션과 IS를 형성합니다. 풀을 위해 추가 TTI는 발행되지 않습니다. 준비금은 자체 사이클 준비금을 유지합니다. 이는 발행 비용이나 창작자 수수료를 바꾸지 않습니다.",
    btcDeposit: (minDeposit: string, confirmations: string) =>
      `최소 입금액 ${minDeposit}. ckBTC는 Bitcoin 확인 ${confirmations}회 후 생성됩니다(약 1시간). 1%는 cycles 준비금 이후 제작자에게 돌아갑니다. 환불은 ckBTC로 이루어집니다.`,
    btcPayment:
      "BTC 결제는 ckBTC를 거칩니다. 앱에 개인 Bitcoin 입금 주소가 표시되며, 이 주소는 이 흐름에서 동일하게 유지되고 모든 전송에 다시 사용됩니다. 각 전송은 거래 ID(txid)로 기록되고 추적되며, 페이지를 떠나도 진행 상황이 유지됩니다. ckBTC minter가 요구하는 Bitcoin 확인(약 6회) 후 minter가 동일한 양의 ckBTC를 생성하며, 이 ckBTC는 발행 규칙(경로 A 풀 또는 경로 B 지갑)에 따라 TTI로 발행됩니다. ckBTC의 1%는 cycles 준비금 이후 제작자에게 돌아가고, 나머지는 민터의 포지션과 보증 준비금(민트된 TTI 1개당 10,000 USD, ckBTC로 보관하며 전환 없음)을 구성합니다. 연이어 보낸 여러 전송은 각각 확인이 도착하는 대로 오래된 것부터 전환됩니다. 환불은 ckBTC로 이루어집니다.",
    btcWalletConversion:
      "지갑에서는 마찬가지로 동일하게 유지되고 같은 방식으로 추적되는 별도의 개인 입금 주소를 통해 BTC를 ckBTC로만 전환할 수도 있으며, ckBTC는 지갑에 남습니다. 앱은 이 전환에 수수료를 부과하지 않으며, ckBTC minter 자체 수수료가 적용됩니다.",
  },
  "pa-Guru": {
    price:
      "ਕੀਮਤ: ਪ੍ਰਤੀ TTI $10,000 ਰਿਜ਼ਰਵ ਪ੍ਰਿੰਸੀਪਲ, ਨਾਲ ਜੋੜੀ ਤਰਲਤਾ ਅਤੇ 1% ਸਿਰਜਣਹਾਰ ਫੀਸ। ਘੱਟੋ-ਘੱਟ ਮਿੰਟ: 0.0001 TTI।",
    cyclesFee:
      "ਸਿਰਜਣਹਾਰ ਨੂੰ $20,000 × q ਆਧਾਰ ਦਾ 1% ਰਿਜ਼ਰਵ ਸੰਪਤੀ ਵਿੱਚ ਮਿਲਦਾ ਹੈ। ਰਿਜ਼ਰਵ ਨੂੰ ਠੀਕ $10,000 × q ਮਿਲਦਾ ਹੈ। ਬਾਕੀ ਤਰਲਤਾ ਪੁਜ਼ੀਸ਼ਨ ਅਤੇ IS ਬਣਾਉਂਦਾ ਹੈ। ਪੂਲਾਂ ਲਈ ਕੋਈ ਵਾਧੂ TTI ਨਹੀਂ ਬਣਾਇਆ ਜਾਂਦਾ। ਰਿਜ਼ਰਵ ਆਪਣਾ ਸਾਈਕਲ ਰਿਜ਼ਰਵ ਭਰਦਾ ਰੱਖਦਾ ਹੈ; ਇਸ ਨਾਲ ਮਿੰਟ ਲਾਗਤ ਜਾਂ ਸਿਰਜਣਹਾਰ ਫੀਸ ਨਹੀਂ ਬਦਲਦੀ।",
    btcDeposit: (minDeposit: string, confirmations: string) =>
      `ਘੱਟੋ-ਘੱਟ ਜਮ੍ਹਾਂ ${minDeposit}। ckBTC, ${confirmations} Bitcoin ਪੁਸ਼ਟੀਆਂ ਤੋਂ ਬਾਅਦ ਬਣਦਾ ਹੈ (ਲਗਭਗ 1 ਘੰਟਾ)। 1% cycles ਰਿਜ਼ਰਵ ਤੋਂ ਬਾਅਦ ਸਿਰਜਣਹਾਰ ਨੂੰ ਜਾਂਦਾ ਹੈ। ਰਿਫੰਡ ckBTC ਵਿੱਚ ਕੀਤੇ ਜਾਂਦੇ ਹਨ।`,
    btcPayment:
      "BTC ਵਿੱਚ ਭੁਗਤਾਨ ckBTC ਰਾਹੀਂ ਹੁੰਦਾ ਹੈ। ਐਪ ਇੱਕ ਨਿੱਜੀ Bitcoin ਜਮ੍ਹਾਂ ਪਤਾ ਦਿਖਾਉਂਦੀ ਹੈ, ਜੋ ਇਸ ਪ੍ਰਕਿਰਿਆ ਲਈ ਇੱਕੋ ਰਹਿੰਦਾ ਹੈ ਅਤੇ ਹਰ ਟ੍ਰਾਂਸਫਰ ਲਈ ਦੁਬਾਰਾ ਵਰਤਿਆ ਜਾਂਦਾ ਹੈ। ਹਰ ਟ੍ਰਾਂਸਫਰ ਉਸਦੀ ਲੈਣ-ਦੇਣ ID (txid) ਨਾਲ ਦਰਜ ਅਤੇ ਟ੍ਰੈਕ ਕੀਤਾ ਜਾਂਦਾ ਹੈ; ਪੰਨਾ ਛੱਡਣ 'ਤੇ ਵੀ ਪ੍ਰਗਤੀ ਬਰਕਰਾਰ ਰਹਿੰਦੀ ਹੈ। ckBTC minter ਦੁਆਰਾ ਲੋੜੀਂਦੀਆਂ Bitcoin ਪੁਸ਼ਟੀਆਂ (ਲਗਭਗ 6) ਤੋਂ ਬਾਅਦ, minter ਬਰਾਬਰ ckBTC ਬਣਾਉਂਦਾ ਹੈ, ਜੋ ਮਿੰਟ ਨਿਯਮ (ਰਾਹ A ਪੂਲ ਜਾਂ ਰਾਹ B ਵਾਲਿਟ) ਅਨੁਸਾਰ TTI ਵਿੱਚ ਮਿੰਟ ਕੀਤਾ ਜਾਂਦਾ ਹੈ। ckBTC ਦਾ 1% cycles ਰਿਜ਼ਰਵ ਤੋਂ ਬਾਅਦ ਸਿਰਜਣਹਾਰ ਨੂੰ ਜਾਂਦਾ ਹੈ; ਬਾਕੀ ਮਿੰਟਰ ਦੀ ਪੁਜ਼ੀਸ਼ਨ ਅਤੇ ਗਾਰੰਟੀ ਰਿਜ਼ਰਵ (ਮਿੰਟ ਕੀਤੇ ਹਰ TTI ਪਿੱਛੇ 10,000 USD, ckBTC ਵਿੱਚ, ਬਿਨਾਂ ਤਬਦੀਲੀ ਦੇ) ਬਣਾਉਂਦਾ ਹੈ। ਲਗਾਤਾਰ ਭੇਜੇ ਗਏ ਕਈ ਟ੍ਰਾਂਸਫਰ ਹਰ ਇੱਕ ਆਪਣੀਆਂ ਪੁਸ਼ਟੀਆਂ ਆਉਣ 'ਤੇ, ਸਭ ਤੋਂ ਪੁਰਾਣੇ ਤੋਂ ਸ਼ੁਰੂ ਕਰਕੇ, ਬਦਲੇ ਜਾਂਦੇ ਹਨ। ਰਿਫੰਡ ckBTC ਵਿੱਚ ਕੀਤੇ ਜਾਂਦੇ ਹਨ।",
    btcWalletConversion:
      "ਵਾਲਿਟ ਇੱਕ ਵੱਖਰੇ ਨਿੱਜੀ ਜਮ੍ਹਾਂ ਪਤੇ ਰਾਹੀਂ, ਜੋ ਵੀ ਇੱਕੋ ਰਹਿੰਦਾ ਹੈ ਅਤੇ ਇਸੇ ਤਰ੍ਹਾਂ ਟ੍ਰੈਕ ਕੀਤਾ ਜਾਂਦਾ ਹੈ, ਸਿਰਫ਼ BTC ਨੂੰ ckBTC ਵਿੱਚ ਵੀ ਬਦਲ ਸਕਦਾ ਹੈ; ckBTC ਤੁਹਾਡੇ ਵਾਲਿਟ ਵਿੱਚ ਰਹਿੰਦਾ ਹੈ। ਐਪ ਇਸ ਪਰਿਵਰਤਨ 'ਤੇ ਕੋਈ ਫੀਸ ਨਹੀਂ ਲੈਂਦੀ; ckBTC minter ਦੀਆਂ ਆਪਣੀਆਂ ਫੀਸਾਂ ਲਾਗੂ ਹੁੰਦੀਆਂ ਹਨ।",
  },
});
