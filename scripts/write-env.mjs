// Writes src/frontend/dist/env.json with the runtime configuration the app
// reads on load (`loadV24Config()` in src/frontend/src/lib/v24/config.ts).
//
// Runs as a `presync` step of the static-site recipe, after icp-cli has created
// the target canisters, so canister IDs are available either in
// `.icp/cache/mappings/<env>.ids.json` or via `ICP_CLI_CID_*` env vars.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const distDir = join(root, "src", "frontend", "dist");

// TEMPORARY test ledgers used by the mainnet canary. Remove these overrides
// when the app is pointed back at the official ledgers.
const TEST_ICP_LEDGER_ID = "sgb3d-6iaaa-aaaam-ajueq-cai";
const TEST_CKUSDC_LEDGER_ID = "5bjk6-eaaaa-aaaai-ayjbq-cai";

const KNOWN_CANISTERS = [
  "tti-ledger",
  "tti-index",
  "is-ledger",
  "is-index",
  "dex-core",
  "reserve-core",
  "lending-core",
  "xrc-mock",
  "ckbtc-ledger",
  "cketh-ledger",
  "ckusdc-ledger",
  "ckusdt-ledger",
  "icp-ledger",
  "frontend",
];

const envName = (
  process.env.ICP_CLI_ENVIRONMENT ??
  process.env.ICP_ENVIRONMENT ??
  process.env.ICP_CLI_NETWORK ??
  "local"
).toLowerCase();

const networkName = (
  process.env.ICP_CLI_NETWORK ??
  envName
).toLowerCase();

const isLocal = networkName === "local" || envName === "local";
const backendHost = isLocal
  ? (process.env.BACKEND_HOST ?? "http://localhost:8000")
  : "undefined";

if (
  !isLocal &&
  (backendHost.includes("localhost") ||
    backendHost.includes("127.0.0.1") ||
    backendHost.includes("0.0.0.0"))
) {
  console.error(
    "write-env: refusing to write a local backend host for a non-local deployment",
  );
  process.exit(1);
}

const mappingCandidates = [
  join(root, ".icp", "data", "mappings", `${envName}.ids.json`),
  join(root, ".icp", "cache", "mappings", `${envName}.ids.json`),
];
const mappingPath = mappingCandidates.find((p) => existsSync(p));
const canisters = mappingPath
  ? JSON.parse(readFileSync(mappingPath, "utf8"))
  : {};

for (const name of KNOWN_CANISTERS) {
  const envKey = `ICP_CLI_CID_${name.toUpperCase().replace(/-/g, "_")}`;
  const val = process.env[envKey];
  if (val && !canisters[name]) {
    canisters[name] = val;
  }
}

if (process.env.ICP_CLI_CID && !canisters.frontend) {
  canisters.frontend = process.env.ICP_CLI_CID;
}

const backendCanisterId =
  canisters["dex-core"] ?? process.env.ICP_CLI_CID_BACKEND ?? "undefined";

// The app treats the literal string "undefined" as "not configured".
const canisterEnv = {
  ...canisters,
  ...(isLocal
    ? {}
    : {
        "icp-ledger": TEST_ICP_LEDGER_ID,
        "ckusdc-ledger": TEST_CKUSDC_LEDGER_ID,
      }),
};

const config = {
  backend_host: backendHost,
  backend_canister_id: backendCanisterId,
  canisters: canisterEnv,
  test_icp_faucet: !isLocal,
  project_id: "undefined",
  ii_derivation_origin: "undefined",
  storage_gateway_url: "undefined",
};

mkdirSync(distDir, { recursive: true });
writeFileSync(
  join(distDir, "env.json"),
  `${JSON.stringify(config, null, 2)}\n`,
);

console.log(
  `wrote env.json (env: ${envName}, host: ${backendHost}, canisters: ${Object.keys(canisters).join(", ") || "none"})`,
);
