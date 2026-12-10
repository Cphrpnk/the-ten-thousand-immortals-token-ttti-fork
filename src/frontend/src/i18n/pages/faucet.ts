import { defineDict } from "../core/dict";

const en = {
  title: "Test ICP faucet",
  description:
    "Get 1,000 test ICP for the TTI v2.4 mainnet canary. One claim per principal every 30 minutes.",
  manualNote:
    "Nothing is claimed automatically. Press the claim button to receive test ICP.",
  amountLabel: "Amount per claim",
  lastClaimed: (date: string) => `Last claimed: ${date}`,
  nextClaim: (date: string) => `Next claim: ${date}`,
  available: "You can claim now.",
  signIn: "Sign in to claim test ICP.",
  signInAction: "Sign in",
  signingIn: "Signing in…",
  loading: "Loading faucet…",
  claimButton: (amount: string) => `Claim ${amount}`,
  claiming: "Claiming…",
  claimed: (amount: string) => `Claimed ${amount}.`,
  cooldown: (date: string) => `Already claimed. Try again after ${date}.`,
  unavailable: "The test faucet is not enabled in this environment.",
  testOnly: "Test ICP has no value. It is only for the canary.",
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
