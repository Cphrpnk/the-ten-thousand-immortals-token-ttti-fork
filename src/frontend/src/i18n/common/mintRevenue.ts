import { defineDict } from "../core/dict";

/**
 * Mint revenue: mint price (10,000 USD per TTI), the creator share (1% of
 * the amount paid, after the cycles reserve), the router fee following the
 * swap fee split (70% to liquidity providers, the 30% protocol share two thirds
 * to the creator and one third to permanent liquidity), cycles top-up,
 * set-aside amounts, liquidity injections and the "Legacy" label for mint fee
 * payouts already paid. Shared by the mint page, the Pools page and the
 * corrected white paper. English is authoritative.
 * Numbers, fees and symbols keep identical values in every language; amounts,
 * dates and symbols are passed in already formatted.
 */
export const MINT_REVENUE_TEXT = defineDict({
  en: {
    // Fee rule (mint page, white paper, landing)
    feeHeading: "Mint fee",
    priceRule:
      "Mint cost: $10,000 of Reserve principal per TTI plus the paired liquidity and a 1% creator fee.",
    ownerShare:
      "The creator receives 1% of the $20,000 × q base, paid in the reserve asset.",
    ownerAccumulates:
      "The reserve asset's ledger fee is deducted from that share; every send is recorded with its status.",
    feeShare:
      "The creator fee is charged on top of the Reserve principal and does not reduce it.",
    noTttiCreated: "No extra TTI is created for pools.",
    cyclesRule:
      "The Reserve keeps its own cycles reserve topped up; this does not change the mint cost or the creator fee.",
    // Mint page breakdown
    routerFeeRule:
      "The 0.1% router fee follows the swap fee split: 70% to liquidity providers; the 30% protocol share goes two thirds to the creator and one third to permanent liquidity. When the native pool has no liquidity provider, the 70% goes to the liquidity providers of the TTI pool with the least liquidity.",
    // Pools page: swap fees and bonuses
    swapFeeSplit:
      "Swap fees: 70% goes to liquidity providers. The 30% protocol share goes two thirds to the creator and one third to permanent liquidity.",
    bonusEarnedNote:
      "ICP bonuses already earned remain claimable. Swap fees add no new bonus.",
    // Pools page: mint fee payouts already paid (history only)
    legacyLabel: "Legacy",
    colToken: "Token",
    statusPending: "Pending",
    statusSent: "Sent",
    statusReview: "Under review",
    statusFailed: "Failed",
    // Pools page: set-aside amounts
    setAsideTitle: "Set-aside amounts",
    setAsideScope:
      "Amounts waiting to be added as permanent liquidity: deposits of refused pair requests, in the token paid, and the one-third protocol share of the router fee.",
    setAsideThreshold: (usd: string) =>
      `Added once worth ${usd} USD (0.001 TTI).`,
    setAsideLoading: "Loading set-aside amounts…",
    setAsideLoadError: "The set-aside amounts could not be loaded.",
    setAsideEmpty: "Nothing set aside.",
    colAmount: "Amount",
    colValue: "Value",
    colReceived: "Received in total",
    colInjected: "Added in total",
    colLastInjection: "Last addition",
    colTargetPool: "Target pool",
    valueUnavailable: "Value momentarily unavailable",
    waitingBelowThreshold: (value: string, threshold: string) =>
      `Waiting: ${value} of ${threshold} USD.`,
    // Pools page: liquidity injections
    injectionsTitle: "Liquidity injections",
    injectionsLoading: "Loading injections…",
    injectionsLoadError: "The injections could not be loaded.",
    injectionsEmpty: "No injection yet.",
    colDate: "Date",
    colPool: "Pool",
    colVenue: "Swap venue",
    colSwapped: "Swapped",
    colTttiReceived: "TTI received",
    colShares: "Shares added",
    colStatus: "Status",
    venueIcpswap: "ICPSwap",
    venueNative: "Native pool",
    injSwapping: "Swapping",
    injAdding: "Adding liquidity",
    injCompleted: "Completed",
    previous: "Previous",
    next: "Next",
    pageOf: (page: string, total: string) => `Page ${page} of ${total}`,
    // Corrected white paper
    wpContentsRevenue: "Mint revenue & fees",
    wpRevenueHeading: "Mint revenue & fees",
  },
  fr: {
    feeHeading: "Frais de mint",
    priceRule:
      "Coût du mint : 10 000 USD de principal de réserve par TTI, plus la liquidité appariée et une commission créateur de 1 %.",
    ownerShare:
      "Le créateur reçoit 1 % de la base de 20 000 USD × q, payés dans l'actif de réserve.",
    ownerAccumulates:
      "Les frais du ledger de l'actif de réserve sont déduits de cette part ; chaque envoi est enregistré avec son statut.",
    feeShare:
      "La commission du créateur s'ajoute au principal de réserve et ne le réduit pas.",
    noTttiCreated: "Aucun TTI supplémentaire n'est créé pour les pools.",
    cyclesRule:
      "La réserve maintient sa propre réserve de cycles ; cela ne change ni le coût du mint ni la commission du créateur.",
    routerFeeRule:
      "Les frais de routeur de 0,1 % suivent la répartition des frais d'échange : 70 % aux fournisseurs de liquidité ; la part de 30 % du protocole va pour deux tiers au créateur et pour un tiers à la liquidité permanente. Quand le pool natif n'a aucun fournisseur de liquidité, les 70 % vont aux fournisseurs de liquidité du pool TTI le moins liquide.",
    swapFeeSplit:
      "Frais d'échange : 70 % vont aux fournisseurs de liquidité. La part de 30 % du protocole va pour deux tiers au créateur et pour un tiers à la liquidité permanente.",
    bonusEarnedNote:
      "Les bonus en ICP déjà gagnés restent réclamables. Les frais d'échange n'ajoutent aucun nouveau bonus.",
    legacyLabel: "Ancien",
    colToken: "Jeton",
    statusPending: "En attente",
    statusSent: "Envoyé",
    statusReview: "À vérifier",
    statusFailed: "Échec",
    setAsideTitle: "Montants mis de côté",
    setAsideScope:
      "Montants en attente d'ajout en liquidité permanente : dépôts des demandes de paire refusées, dans le token payé, et part protocole d'un tiers des frais du routeur.",
    setAsideThreshold: (usd: string) =>
      `Ajouté dès qu'il vaut ${usd} USD (0,001 TTI).`,
    setAsideLoading: "Chargement des montants mis de côté…",
    setAsideLoadError: "Les montants mis de côté n'ont pas pu être chargés.",
    setAsideEmpty: "Rien n'est mis de côté.",
    colAmount: "Montant",
    colValue: "Valeur",
    colReceived: "Reçu au total",
    colInjected: "Ajouté au total",
    colLastInjection: "Dernier ajout",
    colTargetPool: "Pool cible",
    valueUnavailable: "Valeur momentanément indisponible",
    waitingBelowThreshold: (value: string, threshold: string) =>
      `En attente : ${value} sur ${threshold} USD.`,
    injectionsTitle: "Injections de liquidité",
    injectionsLoading: "Chargement des injections…",
    injectionsLoadError: "Les injections n'ont pas pu être chargées.",
    injectionsEmpty: "Aucune injection pour l'instant.",
    colDate: "Date",
    colPool: "Pool",
    colVenue: "Lieu d'échange",
    colSwapped: "Échangé",
    colTttiReceived: "TTI reçus",
    colShares: "Parts ajoutées",
    colStatus: "Statut",
    venueIcpswap: "ICPSwap",
    venueNative: "Pool natif",
    injSwapping: "Échange en cours",
    injAdding: "Ajout de liquidité",
    injCompleted: "Terminé",
    previous: "Précédent",
    next: "Suivant",
    pageOf: (page: string, total: string) => `Page ${page} sur ${total}`,
    wpContentsRevenue: "Revenus du mint et frais",
    wpRevenueHeading: "Revenus du mint et frais",
  },
  es: {
    feeHeading: "Comisión de mint",
    priceRule:
      "Coste de acuñación: 10.000 USD de principal de reserva por TTI, más la liquidez emparejada y una comisión del creador del 1 %.",
    ownerShare:
      "El creador recibe el 1 % de la base de 20.000 USD × q, pagado en el activo de reserva.",
    ownerAccumulates:
      "La comisión del ledger del activo de reserva se deduce de esa parte; cada envío se registra con su estado.",
    feeShare:
      "La comisión del creador se cobra además del principal de reserva y no lo reduce.",
    noTttiCreated: "No se crea ningún TTI adicional para los pools.",
    cyclesRule:
      "La reserva mantiene su propia reserva de ciclos; esto no cambia el coste de acuñación ni la comisión del creador.",
    routerFeeRule:
      "La comisión del enrutador del 0,1 % sigue el reparto de las comisiones de intercambio: 70 % para los proveedores de liquidez; la parte del 30 % del protocolo va en dos tercios al creador y en un tercio a la liquidez permanente. Cuando el pool nativo no tiene ningún proveedor de liquidez, el 70 % va a los proveedores de liquidez del pool TTI con menos liquidez.",
    swapFeeSplit:
      "Comisiones de intercambio: el 70 % va a los proveedores de liquidez. La parte del 30 % del protocolo va en dos tercios al creador y en un tercio a la liquidez permanente.",
    bonusEarnedNote:
      "Los bonos en ICP ya ganados siguen siendo reclamables. Las comisiones de intercambio no añaden ningún bono nuevo.",
    legacyLabel: "Antiguo",
    colToken: "Token",
    statusPending: "Pendiente",
    statusSent: "Enviado",
    statusReview: "Por revisar",
    statusFailed: "Fallido",
    setAsideTitle: "Importes apartados",
    setAsideScope:
      "Importes pendientes de añadirse como liquidez permanente: depósitos de solicitudes de par rechazadas, en el token pagado, y la parte de protocolo de un tercio de la comisión del enrutador.",
    setAsideThreshold: (usd: string) =>
      `Se añade cuando vale ${usd} USD (0,001 TTI).`,
    setAsideLoading: "Cargando los importes apartados…",
    setAsideLoadError: "No se pudieron cargar los importes apartados.",
    setAsideEmpty: "No hay nada apartado.",
    colAmount: "Importe",
    colValue: "Valor",
    colReceived: "Recibido en total",
    colInjected: "Añadido en total",
    colLastInjection: "Última adición",
    colTargetPool: "Pool de destino",
    valueUnavailable: "Valor momentáneamente no disponible",
    waitingBelowThreshold: (value: string, threshold: string) =>
      `En espera: ${value} de ${threshold} USD.`,
    injectionsTitle: "Inyecciones de liquidez",
    injectionsLoading: "Cargando las inyecciones…",
    injectionsLoadError: "No se pudieron cargar las inyecciones.",
    injectionsEmpty: "Todavía no hay inyecciones.",
    colDate: "Fecha",
    colPool: "Pool",
    colVenue: "Lugar de intercambio",
    colSwapped: "Intercambiado",
    colTttiReceived: "TTI recibidos",
    colShares: "Participaciones añadidas",
    colStatus: "Estado",
    venueIcpswap: "ICPSwap",
    venueNative: "Pool nativo",
    injSwapping: "Intercambiando",
    injAdding: "Añadiendo liquidez",
    injCompleted: "Completada",
    previous: "Anterior",
    next: "Siguiente",
    pageOf: (page: string, total: string) => `Página ${page} de ${total}`,
    wpContentsRevenue: "Ingresos del mint y comisiones",
    wpRevenueHeading: "Ingresos del mint y comisiones",
  },
  "zh-Hans": {
    feeHeading: "铸造费用",
    priceRule:
      "铸造成本：每枚 TTI 10,000 USD 储备本金，加上配对流动性和 1% 创建者费用。",
    ownerShare: "创建者获得 20,000 USD × q 基数的 1%，以储备资产支付。",
    ownerAccumulates:
      "从该份额中扣除储备资产的账本手续费；每笔发送都记录其状态。",
    feeShare: "创建者费用在储备本金之外收取，不会减少本金。",
    noTttiCreated: "不为池额外创建 TTI。",
    cyclesRule: "储备维持自身的周期储备；这不会改变铸造成本或创建者费用。",
    routerFeeRule:
      "0.1% 的路由费用遵循兑换费用的分配：70% 归流动性提供者；协议的 30% 份额中，三分之二归创建者，三分之一归永久流动性。原生池没有流动性提供者时，70% 归流动性最低的 TTI 池的流动性提供者。",
    swapFeeSplit:
      "兑换费用：70% 归流动性提供者。协议的 30% 份额中，三分之二归创建者，三分之一归永久流动性。",
    bonusEarnedNote: "已获得的 ICP 加成仍可领取。兑换费用不再产生新的加成。",
    legacyLabel: "旧版",
    colToken: "代币",
    statusPending: "待处理",
    statusSent: "已发送",
    statusReview: "待核查",
    statusFailed: "失败",
    setAsideTitle: "留存金额",
    setAsideScope:
      "等待作为永久流动性加入的金额：被拒绝的交易对申请的押金（以已支付的代币计），以及路由器费用中协议份额的三分之一。",
    setAsideThreshold: (usd: string) =>
      `价值达到 ${usd} USD（0.001 TTI）后加入。`,
    setAsideLoading: "正在加载留存金额…",
    setAsideLoadError: "无法加载留存金额。",
    setAsideEmpty: "暂无留存。",
    colAmount: "金额",
    colValue: "价值",
    colReceived: "累计收到",
    colInjected: "累计加入",
    colLastInjection: "最近一次加入",
    colTargetPool: "目标资金池",
    valueUnavailable: "价值暂时不可用",
    waitingBelowThreshold: (value: string, threshold: string) =>
      `等待中：${value} / ${threshold} USD。`,
    injectionsTitle: "流动性注入",
    injectionsLoading: "正在加载注入记录…",
    injectionsLoadError: "无法加载注入记录。",
    injectionsEmpty: "暂无注入。",
    colDate: "日期",
    colPool: "资金池",
    colVenue: "兑换场所",
    colSwapped: "已兑换",
    colTttiReceived: "收到的 TTI",
    colShares: "加入的份额",
    colStatus: "状态",
    venueIcpswap: "ICPSwap",
    venueNative: "原生资金池",
    injSwapping: "兑换中",
    injAdding: "正在加入流动性",
    injCompleted: "已完成",
    previous: "上一页",
    next: "下一页",
    pageOf: (page: string, total: string) => `第 ${page} 页，共 ${total} 页`,
    wpContentsRevenue: "铸造收入与费用",
    wpRevenueHeading: "铸造收入与费用",
  },
  "pt-BR": {
    feeHeading: "Taxa de mint",
    priceRule:
      "Custo da cunhagem: 10.000 USD de principal da reserva por TTI, mais a liquidez pareada e uma taxa do criador de 1%.",
    ownerShare:
      "O criador recebe 1% da base de 20.000 USD × q, pago no ativo da reserva.",
    ownerAccumulates:
      "A taxa do ledger do ativo da reserva é deduzida dessa parte; cada envio é registrado com seu status.",
    feeShare:
      "A taxa do criador é cobrada além do principal da reserva e não o reduz.",
    noTttiCreated: "Nenhum TTI adicional é criado para os pools.",
    cyclesRule:
      "A reserva mantém sua própria reserva de ciclos; isso não altera o custo da cunhagem nem a taxa do criador.",
    routerFeeRule:
      "A taxa do roteador de 0,1 % segue a divisão das taxas de troca: 70 % para os provedores de liquidez; a parte de 30 % do protocolo vai, em dois terços, para o criador e, em um terço, para a liquidez permanente. Quando o pool nativo não tem nenhum provedor de liquidez, os 70 % vão para os provedores de liquidez do pool TTI com menor liquidez.",
    swapFeeSplit:
      "Taxas de troca: 70 % vão para os provedores de liquidez. A parte de 30 % do protocolo vai, em dois terços, para o criador e, em um terço, para a liquidez permanente.",
    bonusEarnedNote:
      "Os bônus em ICP já ganhos continuam resgatáveis. As taxas de troca não adicionam nenhum bônus novo.",
    legacyLabel: "Legado",
    colToken: "Token",
    statusPending: "Pendente",
    statusSent: "Enviado",
    statusReview: "A verificar",
    statusFailed: "Falhou",
    setAsideTitle: "Valores reservados",
    setAsideScope:
      "Valores aguardando ser adicionados como liquidez permanente: depósitos de solicitações de par recusadas, no token pago, e a parte de protocolo de um terço da taxa do roteador.",
    setAsideThreshold: (usd: string) =>
      `Adicionado quando vale ${usd} USD (0,001 TTI).`,
    setAsideLoading: "Carregando os valores reservados…",
    setAsideLoadError: "Não foi possível carregar os valores reservados.",
    setAsideEmpty: "Nada reservado.",
    colAmount: "Valor",
    colValue: "Valor em USD",
    colReceived: "Recebido no total",
    colInjected: "Adicionado no total",
    colLastInjection: "Última adição",
    colTargetPool: "Pool de destino",
    valueUnavailable: "Valor momentaneamente indisponível",
    waitingBelowThreshold: (value: string, threshold: string) =>
      `Aguardando: ${value} de ${threshold} USD.`,
    injectionsTitle: "Injeções de liquidez",
    injectionsLoading: "Carregando as injeções…",
    injectionsLoadError: "Não foi possível carregar as injeções.",
    injectionsEmpty: "Ainda não há injeções.",
    colDate: "Data",
    colPool: "Pool",
    colVenue: "Local da troca",
    colSwapped: "Trocado",
    colTttiReceived: "TTI recebidos",
    colShares: "Cotas adicionadas",
    colStatus: "Status",
    venueIcpswap: "ICPSwap",
    venueNative: "Pool nativo",
    injSwapping: "Trocando",
    injAdding: "Adicionando liquidez",
    injCompleted: "Concluída",
    previous: "Anterior",
    next: "Próxima",
    pageOf: (page: string, total: string) => `Página ${page} de ${total}`,
    wpContentsRevenue: "Receita do mint e taxas",
    wpRevenueHeading: "Receita do mint e taxas",
  },
  ko: {
    feeHeading: "민트 수수료",
    priceRule:
      "발행 비용: TTI당 준비금 원금 10,000 USD에 대응 유동성과 창작자 수수료 1%를 더한 금액입니다.",
    ownerShare: "창작자는 20,000 USD × q 기준의 1%를 준비금 자산으로 받습니다.",
    ownerAccumulates:
      "준비금 자산의 원장 수수료가 해당 몫에서 차감됩니다. 모든 송금은 상태와 함께 기록됩니다.",
    feeShare:
      "창작자 수수료는 준비금 원금 위에 부과되며 원금을 줄이지 않습니다.",
    noTttiCreated: "풀을 위해 추가 TTI는 발행되지 않습니다.",
    cyclesRule:
      "준비금은 자체 사이클 준비금을 유지합니다. 이는 발행 비용이나 창작자 수수료를 바꾸지 않습니다.",
    routerFeeRule:
      "0.1%의 라우터 수수료는 스왑 수수료 배분을 따릅니다. 70%는 유동성 공급자에게 갑니다. 프로토콜 몫인 30% 중 3분의 2는 창작자에게, 3분의 1은 영구 유동성에 배정됩니다. 네이티브 풀에 유동성 공급자가 없으면 70%는 유동성이 가장 낮은 TTI 풀의 유동성 공급자에게 갑니다.",
    swapFeeSplit:
      "스왑 수수료: 70%는 유동성 공급자에게 돌아갑니다. 프로토콜 몫인 30% 중 3분의 2는 창작자에게, 3분의 1은 영구 유동성에 배정됩니다.",
    bonusEarnedNote:
      "이미 획득한 ICP 보너스는 계속 청구할 수 있습니다. 스왑 수수료는 새 보너스를 추가하지 않습니다.",
    legacyLabel: "이전 방식",
    colToken: "토큰",
    statusPending: "대기 중",
    statusSent: "전송됨",
    statusReview: "확인 필요",
    statusFailed: "실패",
    setAsideTitle: "따로 보관된 금액",
    setAsideScope:
      "영구 유동성으로 추가되기를 기다리는 금액입니다: 거절된 페어 요청의 예치금(지불한 토큰 기준)과 라우터 수수료 중 프로토콜 몫의 3분의 1.",
    setAsideThreshold: (usd: string) =>
      `${usd} USD(0.001 TTI)의 가치에 도달하면 추가됩니다.`,
    setAsideLoading: "따로 보관된 금액을 불러오는 중…",
    setAsideLoadError: "따로 보관된 금액을 불러올 수 없습니다.",
    setAsideEmpty: "따로 보관된 금액이 없습니다.",
    colAmount: "금액",
    colValue: "가치",
    colReceived: "총 수령액",
    colInjected: "총 추가액",
    colLastInjection: "마지막 추가",
    colTargetPool: "대상 풀",
    valueUnavailable: "가치를 일시적으로 확인할 수 없음",
    waitingBelowThreshold: (value: string, threshold: string) =>
      `대기 중: ${threshold} USD 중 ${value}.`,
    injectionsTitle: "유동성 주입",
    injectionsLoading: "주입 내역을 불러오는 중…",
    injectionsLoadError: "주입 내역을 불러올 수 없습니다.",
    injectionsEmpty: "아직 주입 내역이 없습니다.",
    colDate: "날짜",
    colPool: "풀",
    colVenue: "스왑 장소",
    colSwapped: "교환됨",
    colTttiReceived: "받은 TTI",
    colShares: "추가된 지분",
    colStatus: "상태",
    venueIcpswap: "ICPSwap",
    venueNative: "기본 풀",
    injSwapping: "교환 중",
    injAdding: "유동성 추가 중",
    injCompleted: "완료",
    previous: "이전",
    next: "다음",
    pageOf: (page: string, total: string) => `${total}페이지 중 ${page}페이지`,
    wpContentsRevenue: "민트 수익 및 수수료",
    wpRevenueHeading: "민트 수익 및 수수료",
  },
  "pa-Guru": {
    feeHeading: "ਮਿੰਟ ਫੀਸ",
    priceRule:
      "ਮਿੰਟ ਲਾਗਤ: ਪ੍ਰਤੀ TTI $10,000 ਰਿਜ਼ਰਵ ਪ੍ਰਿੰਸੀਪਲ, ਨਾਲ ਜੋੜੀ ਤਰਲਤਾ ਅਤੇ 1% ਸਿਰਜਣਹਾਰ ਫੀਸ।",
    ownerShare: "ਸਿਰਜਣਹਾਰ ਨੂੰ $20,000 × q ਆਧਾਰ ਦਾ 1% ਰਿਜ਼ਰਵ ਸੰਪਤੀ ਵਿੱਚ ਮਿਲਦਾ ਹੈ।",
    ownerAccumulates:
      "ਰਿਜ਼ਰਵ ਸੰਪਤੀ ਦੀ ਲੈਜਰ ਫੀਸ ਉਸ ਹਿੱਸੇ ਵਿੱਚੋਂ ਕੱਟੀ ਜਾਂਦੀ ਹੈ; ਹਰ ਭੇਜਣਾ ਇਸਦੀ ਸਥਿਤੀ ਨਾਲ ਦਰਜ ਹੁੰਦਾ ਹੈ।",
    feeShare: "ਸਿਰਜਣਹਾਰ ਫੀਸ ਰਿਜ਼ਰਵ ਪ੍ਰਿੰਸੀਪਲ ਉੱਤੇ ਲਈ ਜਾਂਦੀ ਹੈ ਅਤੇ ਇਸਨੂੰ ਘਟਾਉਂਦੀ ਨਹੀਂ।",
    noTttiCreated: "ਪੂਲਾਂ ਲਈ ਕੋਈ ਵਾਧੂ TTI ਨਹੀਂ ਬਣਾਇਆ ਜਾਂਦਾ।",
    cyclesRule:
      "ਰਿਜ਼ਰਵ ਆਪਣਾ ਸਾਈਕਲ ਰਿਜ਼ਰਵ ਭਰਦਾ ਰੱਖਦਾ ਹੈ; ਇਸ ਨਾਲ ਮਿੰਟ ਲਾਗਤ ਜਾਂ ਸਿਰਜਣਹਾਰ ਫੀਸ ਨਹੀਂ ਬਦਲਦੀ।",
    routerFeeRule:
      "0.1% ਰਾਊਟਰ ਫੀਸ ਸਵੈਪ ਫੀਸਾਂ ਦੀ ਵੰਡ ਦੀ ਪਾਲਣਾ ਕਰਦੀ ਹੈ: 70% ਲਿਕਵਿਡਿਟੀ ਪ੍ਰਦਾਤਾਵਾਂ ਨੂੰ; ਪ੍ਰੋਟੋਕੋਲ ਦੇ 30% ਹਿੱਸੇ ਦਾ ਦੋ ਤਿਹਾਈ ਨਿਰਮਾਤਾ ਨੂੰ ਅਤੇ ਇੱਕ ਤਿਹਾਈ ਸਥਾਈ ਲਿਕਵਿਡਿਟੀ ਨੂੰ ਜਾਂਦਾ ਹੈ। ਜਦੋਂ ਨੇਟਿਵ ਪੂਲ ਵਿੱਚ ਕੋਈ ਲਿਕਵਿਡਿਟੀ ਪ੍ਰਦਾਤਾ ਨਹੀਂ ਹੁੰਦਾ, 70% ਸਭ ਤੋਂ ਘੱਟ ਲਿਕਵਿਡਿਟੀ ਵਾਲੇ TTI ਪੂਲ ਦੇ ਲਿਕਵਿਡਿਟੀ ਪ੍ਰਦਾਤਾਵਾਂ ਨੂੰ ਜਾਂਦਾ ਹੈ।",
    swapFeeSplit:
      "ਸਵੈਪ ਫੀਸਾਂ: 70% ਲਿਕਵਿਡਿਟੀ ਪ੍ਰਦਾਤਾਵਾਂ ਨੂੰ ਜਾਂਦਾ ਹੈ। ਪ੍ਰੋਟੋਕੋਲ ਦੇ 30% ਹਿੱਸੇ ਦਾ ਦੋ ਤਿਹਾਈ ਨਿਰਮਾਤਾ ਨੂੰ ਅਤੇ ਇੱਕ ਤਿਹਾਈ ਸਥਾਈ ਲਿਕਵਿਡਿਟੀ ਨੂੰ ਜਾਂਦਾ ਹੈ।",
    bonusEarnedNote:
      "ਪਹਿਲਾਂ ਕਮਾਏ ICP ਬੋਨਸ ਕਲੇਮ ਕੀਤੇ ਜਾ ਸਕਦੇ ਹਨ। ਸਵੈਪ ਫੀਸਾਂ ਕੋਈ ਨਵਾਂ ਬੋਨਸ ਨਹੀਂ ਜੋੜਦੀਆਂ।",
    legacyLabel: "ਪੁਰਾਣਾ",
    colToken: "ਟੋਕਨ",
    statusPending: "ਬਕਾਇਆ",
    statusSent: "ਭੇਜਿਆ ਗਿਆ",
    statusReview: "ਜਾਂਚ ਅਧੀਨ",
    statusFailed: "ਅਸਫਲ",
    setAsideTitle: "ਵੱਖ ਰੱਖੀਆਂ ਰਕਮਾਂ",
    setAsideScope:
      "ਸਥਾਈ ਲਿਕਵਿਡਿਟੀ ਵਜੋਂ ਜੋੜੇ ਜਾਣ ਦੀ ਉਡੀਕ ਕਰ ਰਹੀਆਂ ਰਕਮਾਂ: ਰੱਦ ਕੀਤੀਆਂ ਜੋੜੀ ਬੇਨਤੀਆਂ ਦੇ ਡਿਪਾਜ਼ਿਟ (ਅਦਾ ਕੀਤੇ ਟੋਕਨ ਵਿੱਚ), ਅਤੇ ਰਾਊਟਰ ਫੀਸ ਦੇ ਪ੍ਰੋਟੋਕੋਲ ਹਿੱਸੇ ਦਾ ਇੱਕ ਤਿਹਾਈ।",
    setAsideThreshold: (usd: string) =>
      `${usd} USD (0.001 TTI) ਦੇ ਮੁੱਲ ਤੱਕ ਪਹੁੰਚਣ 'ਤੇ ਜੋੜਿਆ ਜਾਂਦਾ ਹੈ।`,
    setAsideLoading: "ਵੱਖ ਰੱਖੀਆਂ ਰਕਮਾਂ ਲੋਡ ਹੋ ਰਹੀਆਂ ਹਨ…",
    setAsideLoadError: "ਵੱਖ ਰੱਖੀਆਂ ਰਕਮਾਂ ਲੋਡ ਨਹੀਂ ਹੋ ਸਕੀਆਂ।",
    setAsideEmpty: "ਕੁਝ ਵੀ ਵੱਖ ਨਹੀਂ ਰੱਖਿਆ ਗਿਆ।",
    colAmount: "ਰਕਮ",
    colValue: "ਮੁੱਲ",
    colReceived: "ਕੁੱਲ ਪ੍ਰਾਪਤ",
    colInjected: "ਕੁੱਲ ਜੋੜਿਆ",
    colLastInjection: "ਆਖਰੀ ਜੋੜ",
    colTargetPool: "ਟੀਚਾ ਪੂਲ",
    valueUnavailable: "ਮੁੱਲ ਫਿਲਹਾਲ ਉਪਲਬਧ ਨਹੀਂ",
    waitingBelowThreshold: (value: string, threshold: string) =>
      `ਉਡੀਕ ਵਿੱਚ: ${threshold} USD ਵਿੱਚੋਂ ${value}।`,
    injectionsTitle: "ਲਿਕਵਿਡਿਟੀ ਇੰਜੈਕਸ਼ਨ",
    injectionsLoading: "ਇੰਜੈਕਸ਼ਨ ਲੋਡ ਹੋ ਰਹੇ ਹਨ…",
    injectionsLoadError: "ਇੰਜੈਕਸ਼ਨ ਲੋਡ ਨਹੀਂ ਹੋ ਸਕੇ।",
    injectionsEmpty: "ਹਾਲੇ ਕੋਈ ਇੰਜੈਕਸ਼ਨ ਨਹੀਂ।",
    colDate: "ਮਿਤੀ",
    colPool: "ਪੂਲ",
    colVenue: "ਸਵੈਪ ਸਥਾਨ",
    colSwapped: "ਬਦਲਿਆ ਗਿਆ",
    colTttiReceived: "ਪ੍ਰਾਪਤ TTI",
    colShares: "ਜੋੜੇ ਗਏ ਸ਼ੇਅਰ",
    colStatus: "ਸਥਿਤੀ",
    venueIcpswap: "ICPSwap",
    venueNative: "ਮੂਲ ਪੂਲ",
    injSwapping: "ਬਦਲਿਆ ਜਾ ਰਿਹਾ ਹੈ",
    injAdding: "ਲਿਕਵਿਡਿਟੀ ਜੋੜੀ ਜਾ ਰਹੀ ਹੈ",
    injCompleted: "ਪੂਰਾ ਹੋਇਆ",
    previous: "ਪਿਛਲਾ",
    next: "ਅਗਲਾ",
    pageOf: (page: string, total: string) => `ਪੰਨਾ ${page} / ${total}`,
    wpContentsRevenue: "ਮਿੰਟ ਆਮਦਨ ਅਤੇ ਫੀਸਾਂ",
    wpRevenueHeading: "ਮਿੰਟ ਆਮਦਨ ਅਤੇ ਫੀਸਾਂ",
  },
});
