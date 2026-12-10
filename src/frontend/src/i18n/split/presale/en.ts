import mintRule from "../mintRule/en";

const en = {
  label: "Primary mint",
  intro:
    "TTI is a proportional claim on the Guarantee reserve. You make a deposit and receive TTI. The token is to bearer: whoever holds it can return it and take back their share of the common reserve, capped at 10,000 USD per TTI while the primary mint is open. TTI does not convert into another token.",
  errorText: "Live allocation figures are temporarily unavailable.",
  retry: "Try again",
  statusComplete: "Mint ended — the remainder goes to sealed auctions",
  statusPaused: "Mint paused",
  statusCurrent: "Current mint",
  pricePerToken: "Price per TTI (before the fee)",
  totalSupply: "Total supply",
  remaining: "Remaining",
  progressAria: (percent: string) =>
    `Total supply: ${percent}% of the maximum supply`,
  totalSupplyLine: (
    total: string,
    max: string,
    symbol: string,
    percent: string,
  ) => `Total supply: ${total} / ${max} ${symbol} (${percent}%)`,
  disclosuresTitle: "Creator disclosures",
  disclosure1: `${mintRule.all} A refused pair-request deposit, in any token (TTI included), goes to the permanent liquidity set aside. The creator's holdings are declared and public: the amounts held for the creator, per token, are listed on the Pools page. The creator does not defend a price or trade to create volume. Anyone, the creator included, may provide liquidity at their discretion and withdraw it under the pool rules. Trust only what you can verify.`,
  disclosure2:
    "TTI and THAT have the same creator. TTI has no link to THAT: it cannot be exchanged for THAT, used inside THAT, or converted into anything else.",
};

export default en;
