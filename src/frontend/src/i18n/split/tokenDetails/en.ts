const en = {
  label: "What TTI is",
  title: "TTI is the ten thousand.",
  p1: "Organized. Reliable. Interchangeable by design: every unit is identical, every transfer settles the same way.",
  p2: "TTI does one thing, and does it without fail: it moves value.",
  p3: "An instrument is only as good as the hand that holds it.",
  vaultTitle: "Understanding TTI: The Vault and the Market",
  vaultIntro:
    "TTI is a unique experiment in on-chain scarcity, hard-capped at exactly 10,000 tokens. But how does it actually hold its value and trade? Think of it in two parts: the Cloakroom and the Dealership.",
  reserveHeading: "1. The Guarantee Reserve (The Cloakroom Ticket)",
  reserveText:
    "When you mint TTI, a fixed amount of the payment (10,000 USD per full TTI) goes straight into the smart contract’s Guarantee Reserve. Think of your TTI like a cloakroom ticket. You can return your ticket to the contract at any time and receive up to 10,000 USD per TTI: the lower of 10,000 USD and its share of the assets actually held in the reserve, valued at current rates. The returned TTI is never burned; it simply goes back into the contract to be auctioned later.",
  poolHeading: "2. The Liquidity Pool (The Used Car Dealership)",
  poolText1:
    "To sell a single car, you just put up a classified ad. But to run a dealership where anyone can walk in and trade instantly, you need both inventory and cash in the register. That’s what the TTI liquidity pool is: a shared market holding both TTI and payment tokens (like ckUSDC or ckBTC).",
  poolText2:
    "Path A adds your newly minted TTI and its dollar counterpart to the TTI/asset pool in your name, with no lock. Path B sends the TTI to your wallet and pools a separate non-TTI pair. You can withdraw the pooled position under the pool rules.",
  factsTitle: "The facts",
  factMaxSupply: "Maximum supply: 10,000 TTI",
  factDecimals: "8 decimals",
  factSmallestUnit: "Smallest unit: 0.00000001 TTI",
  factLedger: "ICRC-3 ledger with a separate index canister",
  ledgerStandards: "Ledger standards",
};

export default en;
