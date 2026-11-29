# Port progress

## Source

The live source is available in the public Caffeine export:

- `https://github.com/Cphrpnk/the-ten-thousand-immortals-token-ttti-fork-fork`
- Imported into this fork, preserving the local `icp.yaml`, deployment
  scripts, reference docs, access-control hardening, and local SPA fallback.

The export is older than the deployed module: it has 235 methods and an
old whole-position lending model. The three methods below were reconstructed
from the deployed Candid types and `getApiDoc()`, then implemented.

## Completed

- [x] Imported the full live backend source (177 files, 80+ migrations).
- [x] Imported the full live frontend source (all 13 live routes, 7 languages,
  currency selector, pools, loans, auction, guarantee, wallet, history, admin).
- [x] Preserved the local genesis migration and installed/reinstalled the
  local backend successfully.
- [x] Replaced the unguarded authorization mixin with a local guarded copy.
- [x] Bootstrapped the local backend admin as the controller.
- [x] Built the backend and frontend locally.
- [x] Deployed the full app to the local network.
- [x] Verified the live route set:
  `/`, `/buy`, `/exchange`, `/pools`, `/loans`, `/auction`, `/guarantee`,
  `/redeem`, `/history`, `/wallet`, `/transfer`, `/white-paper`.
- [x] Refreshed ICP, ckBTC, ckETH, ckUSDC, ckUSDT and ECB rates on the local
  backend; `/buy` and `/pools` read live local data.
- [x] Ported `addLiquidityToPosition`, `addLiquidityAndLend`, and
  `lendLiquidity`.
- [x] Added partial lending: an engagement stores `lentTtti` and
  `withdrawTtti`; `PositionLendingView` reports `ttti`, `lentTtti`,
  `unlentTtti`, and `withdrawTtti`; `MyLoanView` reports `lendable` per pool.
- [x] `lendLiquidity` lends free TTTI-T by position id ascending and takes
  the last position in part; `addLiquidityAndLend` lends only the shares
  added to an existing position.
- [x] Partial exits: a withdrawal or stop is served part by part with the
  capacity the loans do not use. Released withdrawal parts wait for the daily
  payout; a stop keeps the position in its pool.
- [x] Aligned lending with the deployed rules: interest multiplier ×1
  (`multiplierBps` = 10 000), `seniorityNs` is history only, `stopLending`
  never refuses because of a lock, and `PositionView.seniorityMultiplierBps`
  is 0.
- [x] Added a frontend lending panel with 25/50/75/100 % of the free
  TTTI-T, per-position partial state, withdrawal-soon state, and
  engage/stop actions.
- [x] Added a "Lend this position" option to the pool add-liquidity dialog;
  it calls `addLiquidityAndLend` and lends only the new shares.
- [x] Added tests for partial lending and for adding to / splitting a
  position.
- [x] The public `addLiquidity`, `addLiquidityToPosition`, and
  `addLiquidityAndLend` paths refuse `lockDurationNs > 0` with
  `#locksRemoved`, as the deployed API documents. Legacy lock records remain
  readable and `extendLock` is kept for compatibility.

## Verification

```text
mops check --no-check-limit
✓ backend
✓ Lint succeeded

mops test
Tests passed — 31 tests

pnpm typecheck
✓ frontend

pnpm parity:diff
local=238 live=238 missing=0 localOnly=0 records=0 variants=0
```

Candid record and variant shapes were compared against
`docs/live-reference/backend.did`: all record field sets and variant key sets
match (0 diffs). `getMyLoan` now returns `lendable`, and positions expose
`lentTtti`, `unlentTtti`, `withdrawTtti`.

Local canister after the upgrade:

```text
Canister Id: 4caro-hl777-77775-aaaba-cai
Module hash: 0xb204ffe620461de0115dca8a98f2f5b4bf4daf8551b17f4695640065ca47a96f

icp canister call backend isCallerAdmin '()' --query
(true)
icp canister call backend getCallerUserRole '()' --query
(variant { admin })

icp canister call backend getMyLoan '()'
record {
  loan = null;
  lendable = vec {};
  positions = vec {};
  ...
}

icp canister call backend addLiquidityAndLend '(null, record { ... lockDurationNs = opt 1 })'
(variant { err = variant { locksRemoved } })
icp canister call backend addLiquidityToPosition '(999, record { ... })'
(variant { err = variant { positionNotFound } })
icp canister call backend lendLiquidity '(null, 1_000_000)'
(variant { err = variant { nothingToLend } })
```

Frontend `/loans` renders the new partial-exit wording:

```text
released part by part -> true
What is still lent keeps earning -> true
Every lent TTTI-T has the same share -> true
```

## Remaining

- [ ] Local Internet Identity popup still needs a real-browser passkey test;
  local auth is currently deployed against mainnet II.
- [ ] Local ckBTC/ckETH/ckUSDC/ckUSDT ledgers are not provisioned, so multi-token
  mint/pool operations are not end-to-end locally.
- [ ] Run differential fixtures against the live read-only endpoints and a
  security audit.
- [ ] Decide production token economics (live cap is 1 TTTI-T; the local
  genesis and migration history must be reviewed before any production use).
