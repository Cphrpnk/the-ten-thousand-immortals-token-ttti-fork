import type en from "./en";

const share =
  "각 발행은 TTI당 준비금 원금 10,000 USD에 대응 유동성을 더하고 창작자 수수료 1%를 적용해 가격이 정해집니다. 유동성 잠금은 없습니다.";
const remainder =
  "경로 A는 발행된 TTI를 대응 자산과 함께 풀에 넣고 IS를 지급합니다. 경로 B는 TTI를 지갑으로 보내고 별도의 비-TTI 페어를 풀에 넣습니다.";
const payment =
  "준비금은 항상 정확히 10,000 USD × q를 받습니다. 창작자는 20,000 USD × q 기준의 1%를 받습니다. 나머지는 귀하가 제공하는 유동성으로, 귀하의 포지션에 남습니다.";
const redemption =
  "TTI는 TTI당 10,000 USD와 보증 준비금 중 해당 몫 가운데 낮은 금액으로 보증 준비금에 양도할 수 있습니다.";

const ko: typeof en = {
  share,
  remainder,
  payment,
  redemption,
  all: `${share} ${remainder} ${payment} ${redemption}`,
};

export default ko;
