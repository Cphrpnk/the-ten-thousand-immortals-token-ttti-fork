// Writes src/frontend/dist/env.json with the runtime configuration the app
// reads on load (see @caffeineai/core-infrastructure loadConfig).
//
// Runs as a `presync` step of the static-site recipe, after icp-cli has created
// the canisters, so the canister IDs are available in the environment:
//   ICP_CLI_CID             frontend canister principal
//   ICP_CLI_CID_BACKEND     backend canister principal
//   ICP_CLI_NETWORK         local | ic
//
// Override the replica URL for local development with BACKEND_HOST, e.g. when
// the gateway is not on the default port.

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const distDir = join(root, "src", "frontend", "dist");

const backendCanisterId = process.env.ICP_CLI_CID_BACKEND;
if (!backendCanisterId) {
  console.error(
    "write-env: ICP_CLI_CID_BACKEND is not set. Deploy the backend canister " +
      "together with the frontend (icp deploy), or export the variable.",
  );
  process.exit(1);
}

const isLocal = (process.env.ICP_CLI_NETWORK ?? "").toLowerCase() === "local";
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

// The app treats the literal string "undefined" as "not configured".
const config = {
  backend_host: backendHost,
  backend_canister_id: backendCanisterId,
  project_id: "undefined",
  ii_derivation_origin: "undefined",
  storage_gateway_url: "undefined",
};

writeFileSync(
  join(distDir, "env.json"),
  `${JSON.stringify(config, null, 2)}\n`,
);

console.log(
  `wrote env.json (backend: ${backendCanisterId}, host: ${backendHost})`,
);
