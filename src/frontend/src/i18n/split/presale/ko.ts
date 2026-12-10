import mintRule from "../mintRule/ko";
import type en from "./en";

const ko: typeof en = {
  label: "1차 발행",
  intro:
    "TTI는 보증 준비금에 대한 비례 청구권입니다. 예치하면 TTI를 받습니다. 이 토큰은 무기명이며, 보유자는 이를 돌려주고 공동 준비금에서 자신의 몫을 되찾을 수 있습니다. 1차 발행이 열려 있는 동안 TTI당 최대 10,000 USD입니다. TTI는 다른 토큰으로 전환되지 않습니다.",
  errorText: "실시간 할당 수치를 일시적으로 사용할 수 없습니다.",
  retry: "다시 시도",
  statusComplete: "발행 종료 — 남은 수량은 봉인 경매로 넘어갑니다",
  statusPaused: "발행 일시 중지",
  statusCurrent: "현재 발행",
  pricePerToken: "TTI당 가격 (수수료 제외)",
  totalSupply: "총 공급량",
  remaining: "남은 수량",
  progressAria: (percent: string) => `총 공급량: 최대 공급량의 ${percent}%`,
  totalSupplyLine: (
    total: string,
    max: string,
    symbol: string,
    percent: string,
  ) => `총 공급량: ${total} / ${max} ${symbol} (${percent}%)`,
  disclosuresTitle: "창작자 고지",
  disclosure1: `${mintRule.all} 거절된 페어 요청의 보증금은 토큰(TTI 포함)과 관계없이 따로 보관되는 영구 유동성으로 들어갑니다. 창작자의 보유량은 공시되며 공개됩니다. 창작자를 위해 보유된 금액은 토큰별로 Pools 페이지에 표시됩니다. 창작자는 가격을 방어하지 않고 거래량을 만들기 위해 거래하지 않습니다. 창작자를 포함한 누구나 자신의 재량으로 유동성을 공급할 수 있으며 잠금 규칙에 따라 회수할 수 있습니다. 직접 확인할 수 있는 것만 신뢰하세요.`,
  disclosure2:
    "TTI와 THAT은 창작자가 같습니다. TTI는 THAT과 아무 관련이 없습니다: THAT으로 교환할 수 없고, THAT 안에서 사용할 수 없으며, 다른 어떤 것으로도 전환할 수 없습니다.",
};

export default ko;
