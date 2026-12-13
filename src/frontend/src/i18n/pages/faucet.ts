import { defineDict } from "../core/dict";

const en = {
  title: "Test faucet",
  description:
    "Get test ICP and test ckUSDC for the TTI mainnet canary. One claim per asset per principal every 30 minutes.",
  manualNote:
    "Nothing is claimed automatically. Choose a token and press its claim button.",
  amountLabel: "Amount per claim",
  icpTab: "Test ICP",
  ckusdcTab: "Test ckUSDC",
  lastClaimed: (date: string) => `Last claimed: ${date}`,
  nextClaim: (date: string) => `Next claim: ${date}`,
  available: "You can claim now.",
  signIn: "Sign in to claim test tokens.",
  signInAction: "Sign in",
  signingIn: "Signing in…",
  loading: "Loading faucet…",
  claimButton: (amount: string) => `Claim ${amount}`,
  claiming: "Claiming…",
  claimed: (amount: string) => `Claimed ${amount}.`,
  cooldown: (date: string) => `Already claimed. Try again after ${date}.`,
  unavailable: "The test faucet is not enabled in this environment.",
  testOnly: "Test tokens have no value. They are only for the canary.",
  ledger: (id: string) => `Test ledger: ${id}`,
  error: (detail: string) => `Faucet error: ${detail}`,
  close: "Close",
};

export const FAUCET_TEXT = defineDict({
  en,
  fr: en,
  es: en,
  "zh-Hans": en,
  "pt-BR": en,
  ko: en,
  "pa-Guru": en,
});
