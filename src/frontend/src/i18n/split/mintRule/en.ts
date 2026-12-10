const share =
  "Each mint is priced at $10,000 of Reserve principal plus the paired liquidity, with a 1% creator fee. There is no liquidity lock.";
const remainder =
  "Path A pools the minted TTI with the paired asset and gives you IS. Path B sends the TTI to your wallet and pools a separate non-TTI pair.";
const payment =
  "The Reserve always receives exactly $10,000 × q. The creator receives 1% of the $20,000 × q base. The rest is the liquidity you contribute, which stays in your position.";
const redemption =
  "TTI can be ceded against the Guarantee reserve for the lower of $10,000 per TTI and its share of the reserve.";

/** The four parts and their joined form. */
const en = {
  share,
  remainder,
  payment,
  redemption,
  all: `${share} ${remainder} ${payment} ${redemption}`,
};

export default en;
