#!/usr/bin/env node
/**
 * Synchronizes local v2.4 canister runtime configuration after `icp deploy` / replica start:
 *   1. Registers all 5 collateral ledgers (ckBTC, ckETH, ckUSDC, ckUSDT, ICP) on
 *      `dex-core`, `reserve-core`, and `lending-core`.
 *   2. Wires `lending-core` onto `dex-core` and `reserve-core`.
 *   3. Refreshes `dex-core` XRC cache and `reserve-core` valuation snapshot.
 *   4. Optionally mints local test collateral to a target principal when `--seed <principal>` is passed.
 *
 * Usage:
 *   node scripts/sync-local-state.mjs
 *   node scripts/sync-local-state.mjs --seed <principal>
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const val = argv[i + 1];
    if (val && !val.startsWith("--")) {
      out[key] = val;
      i += 1;
    } else {
      out[key] = "true";
    }
  }
  return out;
}

function callCanister(canister, method, arg = "()") {
  return execFileSync("icp", ["canister", "call", "-e", "local", canister, method, arg], {
    cwd: root,
    encoding: "utf8",
  }).trim();
}

const args = parseArgs(process.argv.slice(2));
const mappingPath = join(root, ".icp", "cache", "mappings", "local.ids.json");
if (!existsSync(mappingPath)) {
  console.error(`Missing ${mappingPath}. Run \`icp deploy\` first.`);
  process.exit(1);
}

const ids = JSON.parse(readFileSync(mappingPath, "utf8"));
const assets = [
  { variant: "CkBtc", ledgerKey: "ckbtc-ledger", decimals: 8, fee: "10", seedAmount: "2_000_000_000" },
  { variant: "CkEth", ledgerKey: "cketh-ledger", decimals: 18, fee: "2_000_000_000_000", seedAmount: "50_000_000_000_000_000_000" },
  { variant: "CkUsdc", ledgerKey: "ckusdc-ledger", decimals: 6, fee: "10_000", seedAmount: "50_000_000_000" },
  { variant: "CkUsdt", ledgerKey: "ckusdt-ledger", decimals: 6, fee: "10_000", seedAmount: "50_000_000_000" },
  { variant: "Icp", ledgerKey: "icp-ledger", decimals: 8, fee: "10_000", seedAmount: "10_000_000_000_000" },
];

for (const canister of ["dex-core", "reserve-core", "lending-core"]) {
  if (!ids[canister]) continue;
  for (const asset of assets) {
    const ledgerId = ids[asset.ledgerKey];
    if (!ledgerId) {
      console.warn(`Skipping ${asset.variant} on ${canister}: ${asset.ledgerKey} missing from local.ids.json`);
      continue;
    }
    const arg = `(record { asset = variant { ${asset.variant} }; ledger = principal "${ledgerId}"; decimals = ${asset.decimals} : nat8; transfer_fee = ${asset.fee} : nat; enabled = true; })`;
    const res = callCanister(canister, "register_core_asset", arg);
    console.log(`${canister}.register_core_asset(${asset.variant}) -> ${res}`);
  }
}

if (ids["lending-core"]) {
  for (const canister of ["dex-core", "reserve-core"]) {
    if (!ids[canister]) continue;
    const res = callCanister(canister, "set_lending_core", `(principal "${ids["lending-core"]}")`);
    console.log(`${canister}.set_lending_core -> ${res}`);
  }
}

if (ids["dex-core"]) {
  console.log(`dex-core.refresh_xrc_now -> ${callCanister("dex-core", "refresh_xrc_now")}`);
}
if (ids["reserve-core"]) {
  console.log(`reserve-core.refresh_valuation -> ${callCanister("reserve-core", "refresh_valuation")}`);
}

if (args.seed) {
  const recipient = args.seed;
  for (const asset of assets) {
    const ledgerId = ids[asset.ledgerKey];
    if (!ledgerId) continue;
    const transferArg = `(record { to = record { owner = principal "${recipient}"; subaccount = null }; amount = ${asset.seedAmount} : nat })`;
    const res = callCanister(asset.ledgerKey, "icrc1_transfer", transferArg);
    console.log(`seed ${asset.ledgerKey} -> ${recipient}: ${res}`);
  }
}
