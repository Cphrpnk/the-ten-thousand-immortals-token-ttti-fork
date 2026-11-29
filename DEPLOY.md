# Deploying TTTI

This project deploys with [icp-cli](https://cli.internetcomputer.org). The
configuration lives in `icp.yaml`; canister IDs are tracked by icp-cli, not by
`dfx.json` or Caffeine.

- `backend` — Motoko ICRC ledger + presale + treasury (`src/backend`)
- `frontend` — Vite SPA uploaded to a certified-assets canister (`src/frontend`)

## Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| `icp` | 1.8+ | `npm install -g @icp-sdk/icp-cli@latest` |
| `mops` | 3.8+ | `npm install -g ic-mops@latest`; required by the Motoko recipe |
| Node + pnpm | Node 20+, pnpm 10 | the frontend build uses `pnpm install --frozen-lockfile` |

Check the machine with:

```bash
icp --version && mops --version && pnpm --version
```

## Local deployment

```bash
icp network start -d      # replica + gateway on http://127.0.0.1:8000
icp deploy                # builds backend and frontend, creates and installs both
```

Output ends with the URLs:

```
Frontends (serving http_request):
  frontend: http://frontend.local.localhost:8000/

Backends (Candid UI):
  backend: http://<backend-id>.localhost:8000/?id=...
```

`icp canister list` prints the environment's canister IDs, also stored in
`.icp/cache/mappings/local.ids.json`.

Every `icp deploy` rebuilds both canisters and upgrades them in place. If the
CLI reports `No canisters have sync steps configured` and the backend module
hash does not change after a source edit, the build cache is stale: delete
`.icp/cache/artifacts/backend` (or `frontend`) and deploy again, or install the
built wasm directly:

```bash
icp canister install backend --mode upgrade --wasm src/backend/dist/backend.wasm
```

Stop the network with `icp network stop`.

### Runtime configuration

The frontend reads `env.json` at runtime. `scripts/write-env.mjs` runs as the
static-site recipe's `presync` step — after the canisters exist — and writes:

```json
{
  "backend_host": "http://127.0.0.1:8000",
  "backend_canister_id": "<backend canister id>",
  "project_id": "undefined",
  "ii_derivation_origin": "undefined",
  "storage_gateway_url": "undefined"
}
```

On any non-local network `backend_host` stays `"undefined"`, so the agent talks
to the IC API endpoint. Override the local replica URL with `BACKEND_HOST` if the
gateway is not on port 8000.

`icp build` on its own leaves the placeholder `src/frontend/dist/env.json`;
presync fills it in at deploy time.

### First-run admin setup

The deployer is the canister controller, so one call claims admin:

```bash
icp canister call backend _initialize_access_control '()'
```

Later calls register the caller as a regular user instead. Verify with an
admin-only query:

```bash
icp canister call backend getTreasuryConfig '()' --query
```

The live app uses the on-chain rate feeds and the receiving-wallet settings;
refresh the local rates after the first deploy:

```bash
icp canister call backend refreshIcpPrice '()'
icp canister call backend refreshTokenPrice '(variant { ckbtc })'
icp canister call backend refreshTokenPrice '(variant { cketh })'
icp canister call backend refreshTokenPrice '(variant { ckusdc })'
icp canister call backend refreshTokenPrice '(variant { ckusdt })'
icp canister call backend refreshFxRates '()'
```

The local network ships an ICP ledger at `ryjl3-tyaaa-aaaaa-aaaba-cai` with
seeded balances. The local II canister is enabled in `icp.yaml` and is served
at `http://id.ai.localhost:8000`; the production static build points at
`https://id.ai`.

Other admin switches are in the live API docs (`getApiDoc`) and the
`docs/live-reference/api-doc.md` snapshot.

## Mainnet deployment

Create an identity, fund it with cycles, then deploy:

```bash
icp identity new deployer
icp identity default deployer
icp identity principal            # fund this principal with ICP
icp cycles mint --icp 5 -n ic
icp deploy -e ic
```

Canister IDs for connected networks are recorded in
`.icp/data/mappings/ic.ids.json`. **Commit that file** after the first mainnet
deploy so later deploys upgrade the same canisters instead of creating new ones.

Then run the same admin bootstrap against mainnet:

```bash
icp canister call backend _initialize_access_control '()' -e ic
```

## Notes and limitations

- **Fresh lineage.** `src/backend/migrations/00000000_000000.mo` seeds the
  pre-conversion shape that `00000001_000000.mo` expects, so a brand-new
  canister can replay the whole migration chain from `{}`. It makes this repo
  deployable from scratch; it does **not** migrate the original Caffeine-hosted
  canister, whose chain has a different history. Keep this file first in the
  chain — its filename is its migration identity.
- **White paper upload.** Publishing a document to object storage uses the
  Caffeine-hosted storage gateway (`storage_gateway_url`). Standalone that value
  is unset, so the admin publish path is unavailable; the public page falls back
  to the bundled `public/assets/ttti-white-paper-original.docx`, which is fully
  served by the frontend canister.
- **Candid bindings.** `src/frontend/src/backend.ts` and
  `src/frontend/src/declarations/` are committed and are not regenerated during
  deploy. Run `pnpm bindgen` after an interface change (requires
  `@caffeineai/bindgen`).
- **Checks.** `mops check` validates the migration chain and lint. The
  `pocket-ic` based `check-wasm`/`check-deploy` steps were removed from
  `mops.toml` because they require a platform sidecar; the stable baseline
  (`check-stable`) was removed because this deployment starts a new lineage.
