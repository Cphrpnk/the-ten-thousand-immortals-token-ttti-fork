# TTI v2.4 — Mainnet deployment

**Date:** 2026-12-04
**Network:** IC mainnet (`ic`)
**Identity:** `tti` (`uul2z-5jzp5-nu5ha-iqlru-2zlvy-jykrv-nmawe-365kb-epm6j-sckpa-4ae`)
**Frontend:** https://tdecf-uaaaa-aaaai-ayibq-cai.icp0.io/

## Cycle allocation

| Canister | Created with | Remaining cycles (approx.) | Module |
| --- | ---: | ---: | --- |
| `dex-core` | 3.0 TC | 2.48 TC | `0xbe7eb1f9706c2a04c1c39e926ce828e850ee4fdbbd533702daf79af3e6ff7d72` |
| `reserve-core` | 3.0 TC | 2.49 TC | `0x4eca8a6ee45c30d995d87195b925a81fd7a7a7e3c19ad08f85ce9e4f0a281ac4` |
| `lending-core` | 2.2 TC | 1.70 TC | `0xa437e12945224e62f02c09aa9df489ea6eef8bd76fcb19007939c1a04e4ca67f` |
| `tti-ledger` | 2.0 TC | 1.49 TC | `0x354dd6ecfdc72b5409805b31dea22c9db11df6e14095a5a68924eb63535e6d8a` |
| `is-ledger` | 2.0 TC | 1.50 TC | `0x354dd6ecfdc72b5409805b31dea22c9db11df6e14095a5a68924eb63535e6d8a` |
| `tti-index` | 2.0 TC | 1.50 TC | `0xdab6808d0dfc06e5e88336d0c3d3e45e5448c6e36c2a781f3e9e09bd450f528c` |
| `is-index` | 2.0 TC | 1.50 TC | `0xdab6808d0dfc06e5e88336d0c3d3e45e5448c6e36c2a781f3e9e09bd450f528c` |
| `frontend` | 1.5 TC (earlier) | 0.89 TC | `0x1b518cfbaec12ff9873151472b8a009182cdd14e4b3517b9fd5048b598fd5ab1` |

Wallet buffer: **0.4476 TC**.

Each canister creation consumed the standard **0.5 TC** creation fee; the remaining amount is the canister's operational balance.

## Canister IDs

| Name | Principal |
| --- | --- |
| `tti-ledger` | `sso42-miaaa-aaaai-ayiea-cai` |
| `tti-index` | `svp2o-bqaaa-aaaai-ayieq-cai` |
| `is-ledger` | `s4mrs-xyaaa-aaaai-ayifa-cai` |
| `is-index` | `s3nxg-2aaaa-aaaai-ayifq-cai` |
| `dex-core` | `sokgl-3iaaa-aaaai-ayiga-cai` |
| `reserve-core` | `sjla7-wqaaa-aaaai-ayigq-cai` |
| `lending-core` | `saild-ayaaa-aaaai-ayiha-cai` |
| `frontend` | `tdecf-uaaaa-aaaai-ayibq-cai` |

All canisters are controlled by the `tti` principal.

## Verified configuration

### TTI ledger

- Name: `Ten Thousand Immortals`
- Symbol: `TTI`
- Decimals: `8`
- Fee: `100` base units (`0.000001 TTI`)
- Total supply: `0`
- Minting account: `sjla7-wqaaa-aaaai-ayigq-cai` (`reserve-core`)
- Fee collector: `uul2z-...-kae` (`tti`)
- Archive creation budget: `1 TC`
- Index: `svp2o-bqaaa-aaaai-ayieq-cai`

### IS ledger

- Name: `Immortal Soul`
- Symbol: `IS`
- Decimals: `8`
- Fee: `0`
- Total supply: `0`
- Minting account: `sokgl-3iaaa-aaaai-ayiga-cai` (`dex-core`)
- Archive creation budget: `1 TC`
- Index: `s3nxg-2aaaa-aaaai-ayifq-cai`

### Protocol configuration

- `dex-core` phase: `Phase1Launch`, paused: `false`
- `reserve-core` phase: `Phase1Launch`, paused: `false`, `auto_convert_mint_reserve_to_ckbtc = true`
- `lending-core` phase: `Phase1Launch`, paused: `true` (Phase 3 gate)
- `dex-core` and `reserve-core` are linked to `lending-core`
- `lending-core` is linked to `dex-core` and `reserve-core`
- XRC: `uf6dk-hyaaa-aaaaq-qaaaq-cai` (mainnet); first refresh succeeded
- Reserve `b`: `$1,000,000,000,000` e8s (`$10,000`) at zero circulation
- `IS` valuation: `$20,000` per IS at genesis

### Asset registry

`dex-core` and `reserve-core` register all six Phase-1 assets:

| Asset | Mainnet ledger | Decimals | Transfer fee |
| --- | --- | ---: | ---: |
| `TTI` | `sso42-miaaa-aaaai-ayiea-cai` | 8 | 100 |
| `ckBTC` | `mxzaz-hqaaa-aaaar-qaada-cai` | 8 | 10 |
| `ckETH` | `ss2fx-dyaaa-aaaar-qacoq-cai` | 18 | 2,000,000,000,000 |
| `ckUSDC` | `xevnm-gaaaa-aaaar-qafnq-cai` | 6 | 10,000 |
| `ckUSDT` | `cngnf-vqaaa-aaaar-qag4q-cai` | 6 | 10,000 |
| `ICP` | `ryjl3-tyaaa-aaaaa-aaaba-cai` | 8 | 10,000 |

> During the first install, `dex-core` and `reserve-core` only picked up `Tti` and a mislabelled `CkBtc` entry. The full registry was applied with governance `register_core_asset` calls after deployment. The init-args rendering path should be rechecked before any future reinstall.

## Frontend

- Build: `pnpm --dir src/frontend build`
- Runtime env: `ICP_CLI_ENVIRONMENT=ic node scripts/write-env.mjs`
- Synced: `icp sync -e ic frontend` (153 assets)
- `/env.json` now points at all seven protocol canisters
- Root and `/buy`, `/pools`, `/loans` return `200`

## Remaining launch checks

- [ ] Bootstrap or open the first Core pool (`$100 + $100`) before minting is usable.
- [ ] Fund the TTI/IS ledgers for archive creation (`1 TC` each) as they approach 2,000 blocks.
- [ ] Monitor `dex-core` / `reserve-core` XRC timer burn; top up before the 60s refresh drains their cycles.
- [ ] Reconcile the frontend's legacy “Mint TTTI-T” nav label and the `/loans` “Unknown” phase display.
- [ ] Harden the init-args path so a reinstall cannot drop the core asset registry.
- [ ] Phase-1 acceptance run against mainnet with real XRC.


## Canary test ICP ledger

A standalone test ICP ledger was created for mainnet canary testing. It is **not** the official ICP ledger and must only be used by a canary deployment.

| Field | Value |
| --- | --- |
| Canister | `sgb3d-6iaaa-aaaam-ajueq-cai` |
| Controller | `tti` (`uul2z-...-kae`) |
| Ledger wasm | DFINITY `ic-icrc1-ledger` (`0x354dd6...`) |
| Name / symbol | `Internet Computer (Test)` / `ICP` |
| Decimals / fee | `8` / `10,000` |
| Total supply | `100,000 ICP` (test only) |
| Minting account | `tti` |
| ICRC-2 | enabled |
| Cycles | ~`0.98 TC` |
| Init args | `candid/init/test-icp-ledger.did` |
| Funding | created with `0.587 TC` from `tti`; topped up with `0.9 TC` from the `icdev` legacy wallet |

The canister was created detached, so it is not part of the production `ic` environment and will not be touched by `icp deploy -e ic`.


## Temporary test-ICP faucet

The mainnet canary now uses the test ICP ledger `sgb3d-6iaaa-aaaam-ajueq-cai` in the `Icp` asset slot.

- `dex-core` and `reserve-core` both have `Icp` registered to the test ledger.
- The frontend `/env.json` maps `icp-ledger` to the test ledger, so wallet and pool balances use test ICP.
- `dex-core` was seeded with **10,000 test ICP** from the `tti` account.
- A temporary `claim_test_icp()` method on `dex-core` sends **1,000 test ICP** to the caller, once per principal per 30 minutes.
- The frontend does **not** auto-claim. The **Faucet** menu tab opens a dialog; the user must press **Claim** explicitly. The backend enforces the 30-minute cooldown.
- The `get_test_icp_faucet_status()` query returns the amount, last claim and next claim time.

Verified with `firstid`:

```text
claim_test_icp -> Ok(100_000_000_000)
test ICP balance -> 100_000_000_000
second claim -> CooldownActive
```

Temporary source files:

- `canisters/dex-core/src/test_icp_faucet.rs`
- `candid/init/test-icp-ledger.did`

To revert to real ICP later:

1. Remove the faucet module/methods and rebuild `dex-core`.
2. Register the official ICP ledger `ryjl3-tyaaa-aaaaa-aaaba-cai` as `Icp` on `dex-core` and `reserve-core`.
3. Remove the `TEST_ICP_LEDGER_ID` override and `test_icp_faucet` flag from `scripts/write-env.mjs`.
4. Rebuild and sync the frontend.


## Cycle alert (2026-12-07)

Current cycles after the faucet upgrade and mainnet timer burn:

| Canister | Cycles |
| --- | ---: |
| `dex-core` | ~841B (~0.84 TC) |
| `reserve-core` | ~808B (~0.81 TC) |
| `lending-core` | ~1.62 TC |
| `tti` identity | ~0.000854 TC |
| `icdev` legacy wallet | ~3.006 TC |

`dex-core` and `reserve-core` run 60-second XRC refresh timers. At the observed
burn rate they will need a top-up or a longer XRC refresh interval before
extended testing. They can be topped up from the `icdev` legacy wallet with
`dfx canister deposit-cycles`.

## XRC cycle optimization and timer incident (2026-12-11)

`reserve-core` was found with a ~10-hour-old XRC cache. Its logs showed the
`ic-cdk-timers` low-liquid-cycle retry loop (`unable to schedule timer: not
enough liquid cycles`, upstream `dfinity/cdk-rs#706`); the 60s timer had
stopped and the canister did not recover after the balance recovered. A manual
`refresh_valuation()` worked (258M cycles, 16s) but the cache expired again
after the 120s window, so the canary was only usable temporarily.

Measured idle costs before the change:

| Work | Cycles |
| --- | ---: |
| `dex-core` 5-asset XRC refresh | 147.6M per minute |
| `reserve-core` 5-asset XRC refresh + dex snapshot | 258.1M per minute |
| One epoch close + router (zero fees) | 17.4M |
| Combined XRC at 60s | ~0.585 TC/day |

The optimization now deployed in source (not yet live):

1. **Active-asset refresh only.** `dex-core` refreshes live Core-pool and
   Bootstrapping-Vault legs; the live TTI/ICP canary needs only ICP. Cold assets
   are fetched by `ensure_oracle`.
2. **Reserve reuses dex prices.** The 60s timer pulls the dex valuation snapshot
   first and only calls XRC directly for active assets that remain stale.
3. **Automatic wake-up.** `ensure_oracle(assets)` is a public update that fetches
   only stale/missing assets. Mint, redeem, swap, zap, auction and bootstrap
   paths call it before their oracle gate; the mint quote hook retries once after
   an `OracleStaleOrUnavailable` response. No manual refresh click is required.
4. **Idle backoff.** After 10 minutes without oracle demand, the timer backs off
   to a 15-minute heartbeat. A user action wakes it immediately.
5. **Recovery and hardening.** `refresh_xrc_now` / `refresh_valuation` remain
   force-all governance recovery paths. Busy flags now use RAII guards. The
   timer's epoch path uses the unguarded active refresh so it cannot skip the
   oracle refresh when the 60s timer holds the busy flag.
6. **Empty conversion queue** returns before the dex snapshot call.

Expected steady-state cost on the live TTI/ICP canary is roughly
**0.05–0.08 TC/day combined**, versus ~0.5 TC/day before. All 10 PocketIC suites
pass after the change. Deploying it requires upgrading both core canisters and
topping up `reserve-core` first; the live canary remains on the old build until
then.


## Naming and white paper (2026-12-07)

- The live frontend now uses **TTI** throughout: navigation, mint, wallet, DEX, guarantee, loans, auction, FAQ, landing and the faucet. The legacy `TTTI-T` and `TTTI` labels are gone from the live UI.
- The white paper route now serves the v2.4 specification PDF at `/assets/docs/TTI_Spec_v2.4.pdf`. The old corrected-edition HTML was retired; the original draft remains available as the **legacy edition (DOCX)** download.
- The first **Mint TTI** click no longer redirects to the white paper; it goes straight to setup or `/buy`.
- Internal identifiers (`TTTI_SYMBOL`, `TTTI_DECIMALS`, legacy block decoding and the mock backend fixtures) keep their names so ledger history and tests stay intact.
- Some pre-v2.4 economic copy on the marketing pages still describes the old single-path/locked-share model. The `/buy` page already quotes the v2.4 dual-path rules; the remaining copy needs a dedicated content pass.


## Repository alignment and deployment status (2026-12-10)

- Local `main`, `origin/main`, `v24-base` and `deployed-tree` now carry identical trees. Landing PR #59 (`v24-base` → `main`) is merged (merge commit `1f4ecac`); slice PRs #52–#57 and reconcile PR #58 are merged into `v24-base`.
- Implemented in code but **not yet deployed**: homepage token-card/presale migration (#1, #2), auction Phase 1 page (#4), oracle refresh guard (#6, partial), Phase-4 gating (#13). Deploying them requires a frontend sync, plus a `dex-core` upgrade for the satellite-create guard.
- XRC recovery (used 2026-12-09): call `dex-core.refresh_xrc_now()` and `reserve-core.refresh_valuation()`, then re-read the quote. If timers are starved of cycles, top up from the `icdev` legacy wallet:
  `dfx canister deposit-cycles 1000000000000 <canister-id> --network ic --identity icdev`
  (1 TC each was deposited to `dex-core` and `reserve-core` on 2026-12-09.)
- Faucet remains manual only: 1,000 test ICP per principal every 30 minutes (`TEST_ICP_FAUCET_AMOUNT = 100_000_000_000` base units).
- Path B remains untestable with only test ICP; the test ckUSDC/ckUSDT ledger work (#7/#8) is deferred and closed as not planned for now.
