# TTI v2.4 — Implementation Roadmap

**Status:** All backend protocol canisters (`dex-core`, `reserve-core`, `lending-core`, `xrc-mock`) and standard ICRC token suites (`tti-ledger`, `is-ledger` + index/archive) are implemented across Phases 1–4, with all 10 PocketIC suites (`01`–`10`, covering `T-01`–`T-66` and `I-01`–`I-38`), Cargo workspace unit tests, and Candid checks passing (`pnpm test:pocketic`). Frontend integration (`src/frontend/`, W6/W8.6) was intentionally deferred, and external security audits / mainnet governance rollout remain pending.
**Source:** `docs/specs/TTI_Spec_v2.4.pdf` (30 pages, v2.4, 26 November 2026).
**Companion:** `docs/specs/TTI_v2.4_CONFORMANCE_MATRIX.md` (all 38 invariants, 26 launch defaults and 66 acceptance tests).
**Baseline:** the current repository is the legacy **TTTI-T / TTTI-P** app. The v2.4 specification is a new protocol, not a parameter change.

---

## 1. Classification

Every task is tagged:

| Tag | Meaning |
| --- | --- |
| **NEW** | No equivalent exists in the current app. Build from scratch. |
| **MOD** | An existing concept/module must be substantially redesigned. |
| **REUSE** | Current code or patterns can be retained with limited changes. |
| **LEGACY** | Current app/data preserved read-only; no new protocol work. |

A clean-genesis deployment means even reused ledger/pool code runs in **new canisters with new state**. "REUSE" never means importing old balances or history.

---

## 2. Target architecture

> **Architecture & stack freeze (W0.8 / W0.14):**
> - **Standard ICRC token canisters (`ledger-suite-icrc-2026-03-09`):** Both `tti-ledger` and `is-ledger` are deployed as **standalone standard DFINITY ICRC-1/2/3 ledger canisters**, paired with standard `ic-icrc1-index-ng` canisters and auto-spawned ICRC-3 archives (configured inline in `icp.yaml` with `candid/init/*.did`).
> - **Rust protocol canisters (`@dfinity/rust@v3.4.0`):** `dex-core`, `reserve-core`, `lending-core` (Phase 3), and future Phase-E machines are implemented in a **Rust Cargo workspace**.
> - **Custodial clearinghouse escrow in `dex-core`:** Because `is-ledger` and all NNS/TTI tokens are standalone canisters, `dex-core` maintains a custodial clearinghouse escrow (`available` vs `locked` user balances; DEX authorizes withdrawals; zero-`await` RAM state transitions; idempotent async settlement) and reconciles external wallet `IS` movements via `is-ledger`'s `icrc3_get_blocks` log at epoch close.

| Canister | Stack / Modules | Responsibility |
| --- | --- | --- |
| `tti-ledger` (+ `tti-index` / auto-archive) | Standard DFINITY ICRC-1/2/3 suite | TTI balances, ICRC-3 history, fixed fee (`100` base units) to creator, minting account held by `reserve-core`, clean genesis (`0` initial supply). |
| `is-ledger` (+ `is-index` / auto-archive) | Standard DFINITY ICRC-1/2/3 suite | Global IS balances, ICRC-3 history, clean genesis (`0` transfer fee, ICRC-2 enabled), minting/burning authority held by `dex-core`; PPL and seizure vaults held in dedicated protocol subaccounts. |
| `dex-core` | Rust: `escrow`, `dex`, `is-zap`, `bootstrap-vault`, `fee-split`, `ppl`, `epoch_engine`, `router` | Custodial DEX escrow & clearinghouse (`available`/`locked`), on-demand Core pools, swaps, netted zap, Out-Zap, `committedTotalIS` sync, `mintedInEp` cooldown guard on Out-Zap/withdraw, fee split, PPL subaccount, quarantine, 15-minute `icrc3_get_blocks` epoch reconciliation (`Ha,e` for both escrowed and wallet `IS`, `I-12`). |
| `reserve-core` | Rust: `liquidity-mint`, `reserve-valuation`, `ckbtc-conversion`, `guarantee`, `seizure-vaults`, `treasury-fx`, `credit-liquidity`, `auction`, `is-auction`, `protocol-fees` | TTI cap and mint, Reserve valuation, one-way ckBTC conversion, redemption waterfall, `O(1)` internal seizure sub-vault accounting, auctions. |
| `lending-core` (Phase 3) | Rust: `loans`, `collateral-assets`, `currency-rates` | 80/87/90 credit, IS guarantees, seizure, revival, self-financed tranches A/B, lending machine. |
| Phase-E machines | Rust: `margin-core`, `futures-core`, `perps-core` | Separate specification; full order-book / spot / margin / futures / perps integration using the same custodial `available`/`locked` escrow pattern and `reserve-valuation` under the aggregate risk budget (`I-15`, `I-21`). |

**Two instruments**

- **TTI** — 10,000 cap, 8 decimals, standard ICRC-1/2/3 (`tti-ledger`), fixed `0.000001 TTI` (`100` base units) fee, proportional claim on the ckBTC-based Reserve.
- **Global IS** — one fungible, unlocked LP token across every live Core pool (deployed on standalone standard `is-ledger`), genesis reference `1 IS = $20,000 LP NAV`, 8 decimals, `0` transfer fee, `MINIMUM_LIQUIDITY = 1,000` base units burned at genesis.

---

## 3. Rollout phases

The spec defines Phases 1–4 and E. A Phase 0 is added here because the spec is not implementable until the blocking decisions are frozen.

| Phase | Scope | Exit gate |
| --- | --- | --- |
| **0 — Decisions & design freeze** | New project identity, genesis, legacy policy, Rust + standard ICRC token stack (`tti-ledger`, `is-ledger` + index/archive; `dex-core` escrow), XRC, sealed-bid model, governance, exact math, Candid interfaces, PocketIC harness plan. | Written decisions; Candid and math specs signed off; audit plan agreed. |
| **1 — Launch** | Standard `tti-ledger` & `is-ledger` (+ index/auto-archive); Rust `dex-core` & `reserve-core`; Path A/B fractional mint; Reserve with ckBTC conversion + deferred queue; redemption Tier 1 + Tier 3; `dex-core` custodial escrow (`available`/`locked`), on-demand pools, Bootstrapping Vaults, swaps, Netted Zap, fee split, PPL, quarantine, XRC cache; core frontend. | T-01–T-03, T-05–T-08, T-09–T-35 (Phase-1 parts), T-45–T-48, T-53–T-54, T-57 pass; Phase-1 audit clean. |
| **2 — Auctions** | Returned-TTI sealed auctions; primary-mint close and remainder; Phase-2 redemption switch; auction UI. | T-04, T-55, T-56 pass; auction security review closed. |
| **3 — Credit** | Rust `lending-core`; 80/87/90; second-loss IS guarantees; seizure sub-vaults; Tier-2 auto-burn; lazy revival; Auto-Recovery; seized-IS auctions; foreclosed-collateral conversion. | T-36–T-44, T-49–T-52, T-58–T-66 pass; independent credit audit closed. |
| **4 — Yield & assets** | Auto-Compound (router Pass 2); Satellite pools; Core asset expansion to 8. | T-49 (auto-compound parts), T-30, Phase-4 tests pass. |
| **E — Machines** | Separate specification for order books, margin, futures and perpetuals (reusing custodial `available`/`locked` escrow isolation). | Separate approval and audit. |

---

## 4. Workstreams and task list

### W0 — Decisions, genesis and architecture freeze

| ID | Task | Type | Depends | Evidence / acceptance |
| --- | --- | --- | --- | --- |
| W0.1 | Confirm this is a new TTI ledger/canister set, not an upgrade of the legacy TTTI-T app. | NEW | — | Written decision; new canister names and `legacy-ttti` snapshot branch recorded (done). |
| W0.2 | Confirm clean genesis and the legacy TTTI-T manual-settlement policy. | NEW | W0.1 | Decision on old ledger, pools, loans and auctions being read-only; settlement owner/process documented. |
| W0.3 | Confirm TTI name, ticker, decimals, branding and wallet symbol. | NEW | W0.1 | Branding decision; old TTTI-P symbol not reused (`"Ten Thousand Immortals"` / `"TTI"`). |
| W0.4 | Confirm Phase-1 delivery scope and whether Phases 2–4 are in the same programme. | NEW | W0.1 | Signed phase scope. |
| W0.5 | Confirm governance: multisig/SNS, controllers, timelock, upgrade-only parameters. | NEW | W0.1 | Role/controller matrix; timelock design. |
| W0.6 | Confirm XRC source/provider, cache semantics and mock-XRC strategy. | NEW | W0.1 | Source and fallback documented; stale-cache behavior matches Section 8. |
| W0.7 | Confirm the sealed-bid secrecy model (canister-private state vs commit-reveal). | NEW | W0.1 | Threat model and auction design signed off. |
| W0.8 | Confirm Global IS standard and custody: standalone standard DFINITY `is-ledger` (+ index/auto-archive), `dex-core` custodial escrow (`available`/`locked`, DEX-controlled withdrawals), protocol subaccounts for PPL/seizure, `mintedInEp` enforcement on Out-Zap/withdraw, and `icrc3_get_blocks` epoch sync for `Ha,e`. | NEW | W0.1 | Aligned: standard ICRC `is-ledger` + Rust `dex-core` escrow; finalize `.did` & `Ha,e` sync rules. |
| W0.9 | Confirm allowed reserve-leg assets and the Path-B non-TTI pair selection rule. | NEW | W0.1 | Asset list and pair-selection rule. |
| W0.10 | Freeze creator-margin rounding and asset-conversion math. | NEW | W0.1 | Integer formulas and worked examples for q = 0.0001 and q = 1. |
| W0.11 | Produce full Candid interfaces and event schemas for all v2.4 endpoints (`tti-ledger`, `is-ledger`, `dex-core`, `reserve-core`, `lending-core`). | NEW | W0.5, W0.8 | Official ICRC `.did` vendored; review custom Rust canister `.did` drafts & event list. |
| W0.12 | Produce exact math/model spec: `b`, `Reff`, `Ceff`, `Q`, `E`, buffer, headroom, fee index, σ, revival. | NEW | W0.10 | Formula document with test vectors. |
| W0.13 | Produce the threat model and audit plan from Section 20. | NEW | W0.7, W0.11 | Audit scope and vendor plan. |
| W0.14 | Create the Rust + standard ICRC project workspace (single root `icp.yaml`, `candid/init/*.did`, Cargo workspace for `dex-core`/`reserve-core`/`lending-core`) and deployment environments. | NEW | W0.1 | Token configs in `icp.yaml` + `icp build` done; Cargo workspace & Rust canisters next. |
| W0.15 | Freeze and back up the legacy app and historical data. | LEGACY | W0.2 | `legacy-ttti` branch created; legacy canisters read-only; no new writes. |

### W1 — TTI ledger and token

| ID | Task | Type | Depends | Evidence / acceptance |
| --- | --- | --- | --- | --- |
| W1.1 | Deploy standard ICRC-1/2/3 TTI ledger with clean genesis. | NEW | W0.3, W0.14 | Configs ready (`icp.yaml` + `candid/init/tti-{ledger,index}.did`); `TotalMinted = 0`. |
| W1.2 | Configure 8 decimals, fee `100` base units, fee collector `CREATOR_FEE_ACCOUNT`, minting account `reserve-core`. | NEW | W1.1 | `icrc1_fee`, `icrc1_fee_collector`, minting account verified via `render-init-args.mjs`. |
| W1.3 | Implement `TotalMinted`, `Cactive` and `Returned-TTI Vault` accounting. | NEW | W1.1 | I-01; cap and post-close sum invariant. |
| W1.4 | Enforce no protocol burn; transfers to the minting account are burns; frontend refuses that destination. | NEW | W1.1 | I-01, I-13; UI guard test. |
| W1.5 | Add ICRC-3 history, metadata and archive behavior. | REUSE | W1.1 | Blocks/transactions readable; explorer links. |
| W1.6 | Integrate `reserve-core` mint, `icrc2_transfer_from`, fee collector and deduplication. | NEW | W1.2 | Mint and redemption transfers pass. |
| W1.7 | Add ledger conformance tests and T-04, T-45, T-54 coverage. | NEW | W1.6 | Tests pass. |

### W2 — Standalone Global IS ledger (`is-ledger`) and Rust `dex-core`

| ID | Task | Type | Depends | Evidence / acceptance |
| --- | --- | --- | --- | --- |
| W2.1 | Deploy standalone standard DFINITY `is-ledger` canister (+ `is-index` & auto-spawned ICRC-3 archive): 8 decimals, genesis `1 IS = $20,000`, `MINIMUM_LIQUIDITY = 1,000` burned, ICRC-1/2/3 history, `dex-core` as `minting_account`. | NEW | W0.8, W0.14 | Token configs ready (`icp.yaml` + `candid/init/is-{ledger,index}.did`); genesis supply & I-05 verified. |
| W2.2 | Implement `dex-core` IS coordination & guards over standard `is-ledger`: one-epoch `mintedInEp` cooldown on Out-Zap/escrow withdraw, non-transferable PPL subaccount (`I-32`), `O(1)` seizure vault accounting (`reserve-core`), `icrc3_get_blocks` + archive sync for external wallet transfers, and escrowed IS owner accrual (`I-12`). | NEW | W2.1 | I-05, I-12, I-32; cooldown, subaccount, and `icrc3_get_blocks` sync tests. |
| W2.3 | Whitelist 6 assets and the 14-pair blueprint; permanently exclude `ckUSDT/ckUSDC`. | NEW | W0.9 | I-04, I-06; roster tests. |
| W2.4 | Implement on-demand pool instantiation at `$100 + $100`, ±50 bps XRC parity, no `$0` pools. | NEW | W2.3, W0.6 | T-14, T-47; I-04. |
| W2.5 | Implement the Bootstrapping Vault: pledge, withdraw, finalize, progress, unmatched excess. | NEW | W2.4 | T-47; refund path. |
| W2.6 | Implement constant-product pools, `exactIn`/`exactOut`, 30 bps fee, tracked reserves ignoring donations. | REUSE / MOD | W2.4 | I-10, I-35; T-12, T-14. |
| W2.7 | Implement fee skimming and 70/20/10 split; remainders to LPs. | NEW | W2.6 | I-10; T-12. |
| W2.8 | Implement Netted 50/50 In-Zap inside `dex-core`: weights, direct/allocation, one netted swap per deficit asset, ≤2 hops, `maxZapImpactBps = 100`, executed from escrowed `available` → `locked` in one zero-`await` step before async `is-ledger` mint settlement. | NEW | W2.6, W2.7, W2.19 | I-07, I-25; T-15–T-19. |
| W2.9 | Implement 100% pro-rata Out-Zap modes A/B/C: escrow/burn IS on `is-ledger` first, then single zero-`await` DEX pool unlock + claimable settlement (`≤6` ledger transfers; in-kind quarantined slices). | NEW | W2.6, W2.19 | I-09, I-25; T-21, T-25, T-26. |
| W2.10 | Implement IS share minting at `VISmarket` using `dex-core`'s synchronous `committedTotalIS`, donation defense, minimum liquidity, and idempotent `is-ledger` mint settlement. | NEW | W2.1, W2.6, W2.19 | I-05, I-13; T-18, T-22. |
| W2.11 | Implement the 15-minute token × time epoch engine inside `dex-core` (escrowed IS owner weights + `is-ledger` `icrc3_get_blocks` replay at epoch close), `SCALE = 10^24`, fee modes and claims. | NEW | W2.2, W2.7 | I-11, I-12, I-28; T-27–T-29. |
| W2.12 | Implement fee routing modes, batch floor `$1.00`, auto-compound (Phase 4) and claims. | NEW | W2.11 | T-27, T-49. |
| W2.13 | Implement the batched router: Pass 1 Auto-Recovery, Pass 2 Auto-Compound, Pass 3 PPL; idempotent by epoch. | NEW | W2.11, W4.6 | I-28; T-49. |
| W2.14 | Implement Protocol Permanent Liquidity: 3 bps basket, shallowest live healthy pool, ratio-preserving, locked in `dex-core` PPL subaccount on `is-ledger`, excluded from `αres`. | NEW | W2.10, W2.13 | I-32; T-53. |
| W2.15 | Implement quarantine: stablecoin depeg >2%, volatile density/deped triggers, healthy routing, conservative denominator. | NEW | W2.8 | I-06, I-07, I-08; T-11, T-23–T-26. |
| W2.16 | Implement pair delisting: 5-day notice, pro-rata claim index, PPL re-deposit. | NEW | W2.9, W2.14 | T-?; delisting test. |
| W2.17 | Implement XRC cache: 60 s refresh, 120 s maximum age, stale behavior. | NEW | W0.6 | T-44. |
| W2.18 | Add DEX/IS endpoints, events and tests for T-09–T-30 and T-53. | NEW | W2.1–W2.17, W2.19 | Tests pass; ICRC-3 epoch proof replay. |
| W2.19 | Implement `dex-core` custodial clearinghouse escrow: deposit/withdraw rails for standalone tokens (`tti-ledger`, `is-ledger`, NNS ledgers), `available` vs `locked` RAM balances, DEX-authorized withdrawals (zero user clawback of open/pending obligations), zero-`await` state transitions, idempotent retry/claims (`I-15`, `I-25`), and forward-compatible Phase-E isolation. | NEW | W0.8, W2.1 | I-15, I-25; escrow concurrency & failure-injection tests. |

### W3 — `reserve-core`: mint, `b`, conversion and redemption

| ID | Task | Type | Depends | Evidence / acceptance |
| --- | --- | --- | --- | --- |
| W3.1 | Implement `getMintQuote`, Path A and Path B fractional mint. | NEW | W1.6, W2.10 | T-01, T-02, T-46. |
| W3.2 | Implement creator margin exactly on `$20,000 × q`; both paths; paid in the reserve-leg asset. | NEW | W0.10, W3.1 | I-03; T-01, T-02, T-04. |
| W3.3 | Implement mint-time ckBTC conversion through internal pools, `swapExactOutCore`, 150 bps guard, minOut. | NEW | W2.8, W3.1 | T-07, T-13. |
| W3.4 | Implement fallback: if no route/guard fails, hold the paid asset and enqueue; mint never reverts. | NEW | W3.3 | T-05, T-13, T-48. |
| W3.5 | Implement the Deferred Conversion Queue: one slice per asset per epoch, ≤100 bps impact, `Atransit`. | NEW | W3.4, W2.17 | T-48, T-57. |
| W3.6 | Implement look-through `b`: `Reff`, `Ceff`, `αres`, safe TWAP, `Atransit`, `Liabilitiesop`; exclude Reserve-held IS TTI. | NEW | W0.12, W2.14 | I-14; T-22, T-31, T-32. |
| W3.7 | Implement acquisition-coverage endpoint and invariant. | NEW | W3.6 | I-34; T-61. |
| W3.8 | Implement Phase-1 and Phase-2 redemption entitlement and rate selection. | NEW | W3.6 | I-02; T-31, T-32, T-56. |
| W3.9 | Implement Tier 1 free-cash payout, ckBTC first, ledger fee from `REDEMPTION_FEE_BUFFER`. | NEW | W3.6 | T-31, T-33. |
| W3.10 | Implement Tier 2 priority burn: `ReserveFreeIS → BorrowerDefaultVault → LenderRecoveryVault`, non-TTI value sizing, TTI to Returned Vault. | NEW | W3.16, W2.9 | I-19; T-33, T-51. |
| W3.11 | Implement Tier 3 FIFO queue, ckBTC-fixed entries and `Liabilitiesop`. | NEW | W3.6 | T-34. |
| W3.12 | Implement the three seizure sub-vaults, `σvault`, survival index and FIFO expiry. | NEW | W3.6 | I-29, I-30; T-51, T-52. |
| W3.13 | Implement the Returned-TTI Vault and TTI extraction from pool slices; no TTI burn. | NEW | W3.10, W2.9 | I-01, I-19. |
| W3.14 | Implement treasury FX and `Afree = Aliquid - Areserved`, only for redemption/loan in a requested asset. | NEW | W3.6, W2.8 | I-33; T-34, T-35. |
| W3.15 | Implement primary-mint close, remainder handling and Phase-2 switch. | NEW | W3.1, W5.6 | T-56; I-01. |
| W3.16 | Add Reserve endpoints, events and tests for T-31–T-35, T-45, T-57, T-58. | NEW | W3.1–W3.15 | Tests pass. |

### W4 — `lending-core`: second-loss credit and revival (Phase 3)

| ID | Task | Type | Depends | Evidence / acceptance |
| --- | --- | --- | --- | --- |
| W4.1 | Implement collateral assets, haircuts (`ckUSDC/ckUSDT 2%`, `ckBTC/ckETH 10%`, TTI 5%, ICP 15%, `hIS 0%`) and segregated escrow. | NEW | W3.6, W0.6 | I-15, I-13; T-36. |
| W4.2 | Implement 80% origination, 87% Yellow Zone, 90% seizure, interest installments and maturity. | NEW | W4.1 | I-16; T-36, T-50. |
| W4.3 | Implement scarcity APR curve, `NewLoanHeadroom`, 65% `Reff` cap, 80% aggregate risk budget. | NEW | W3.6, W0.12 | I-21, I-24; T-40, T-41. |
| W4.4 | Implement 3% default fee, foreclosure order, no market sale, surplus return, retained-collateral conversion, TTI to Returned Vault. | NEW | W4.2, W3.13 | I-17, I-18; T-37, T-62. |
| W4.5 | Implement IS seizure into vaults, `σ` and O(1) title moves. | NEW | W3.12, W4.4 | I-18, I-29; T-38. |
| W4.6 | Implement Auto-Recovery Pass 1: 0% penalty, fees + 60% interest, cash to Reserve, TTI to Returned Vault. | NEW | W4.5, W2.13 | I-28; T-49. |
| W4.7 | Implement lazy revival: 24 h grace, 3%/day, 3,296 epochs, quote, lock, re-quote, overpayment refund, `PaymentPending`. | NEW | W4.5, W3.6 | I-30; T-50, T-59. |
| W4.8 | Implement FIFO expiry sweep and third-party settlement: guarantor IS, recovered-cash refund, 60/40 penalty split. | NEW | W4.7 | I-30; T-52, T-60. |
| W4.9 | Implement self-financed tranche A: 80% × `rredeem` × TTI contained, ckBTC only, 0% interest. | NEW | W3.6, W4.1 | I-37; T-63. |
| W4.10 | Implement tranche B and the lending machine: 80% LTV, scarcity APR, 50/50 interest, own-share exclusion, 1:1 capacity. | NEW | W4.9, W4.3 | I-38; T-64, T-65. |
| W4.11 | Implement `Q`, `E = Afree - Q - buffer`, redeemable-value rule and buffer. | NEW | W3.6, W4.9 | I-37; T-63, T-64. |
| W4.12 | Implement the borrow–mint loop constraints and tests. | NEW | W4.9, W4.10, W3.1 | T-66. |
| W4.13 | Implement the non-rehypothecation registry and aggregate 80% cap. | NEW | W4.3 | I-21; T-41. |
| W4.14 | Add credit dashboard, events, alerts and full Phase-3 test coverage. | NEW | W4.1–W4.13 | T-36–T-44, T-49–T-52, T-58–T-66. |

### W5 — Auctions

| ID | Task | Type | Depends | Evidence / acceptance |
| --- | --- | --- | --- | --- |
| W5.1 | Implement returned-TTI auction lifecycle: lots, 24 h, accumulation, new auction when non-empty. | NEW | W3.13, W3.15 | I-36; T-55. |
| W5.2 | Implement sealed bids and the chosen secrecy model; publish all bids at close. | NEW | W0.7 | Secrecy review. |
| W5.3 | Implement bid deposits `2 × price × quantity ÷ 0.99`, asset valuation, over-deposit masking, refunds. | NEW | W5.2, W0.6 | T-55; underfunding rule. |
| W5.4 | Implement reserve price, ranking, small-lot block sale and bid limits (0.001 TTI, max 10/principal). | NEW | W5.1 | T-55. |
| W5.5 | Implement settlement by the mint rule: `2B ÷ 0.99`; B to Reserve, TTI + B into TTI pool, 1% creator; permissionless settlement. | NEW | W5.3, W3.3 | T-55. |
| W5.6 | Implement primary-mint remainder allocation to the first lot and mint-at-settlement. | NEW | W5.1, W3.15 | T-56. |
| W5.7 | Implement seized-IS auctions: ReserveFreeIS only, non-TTI bids, ≥95% `VISrecoverable`. | NEW | W3.12 | T-39. |
| W5.8 | Add auction UI, keeper, events and tests. | NEW | W5.1–W5.7 | T-55, T-39, T-04. |

### W6 — Frontend

| ID | Task | Type | Depends | Evidence / acceptance |
| --- | --- | --- | --- | --- |
| W6.1 | Establish TTI brand, navigation, design tokens; keep the restrained gold-accent language. | MOD | W0.3 | Design review. |
| W6.2 | Build the fractional mint screen: 0.0001–remaining, Path A/B, reserve leg, creator margin, liquidity leg, approvals. | NEW | W3.1, W3.2 | T-01, T-02, T-46 UI. |
| W6.3 | Build the Reserve/redemption screen: phase, `b`, coverage, conversion queue, tiers, queue, payout asset. | NEW | W3.6–W3.15 | T-31–T-34 UI. |
| W6.4 | Build the pools/IS dashboard: on-demand pairs, dormant pairs, bootstrap progress, zap, IS balance, fees, PPL. | NEW | W2.4–W2.14 | T-15–T-30 UI. |
| W6.5 | Build pool detail: quarantine, delisting notice, claims, ratio/preview, slippage. | NEW | W2.15, W2.16 | Quarantine/delisting UI. |
| W6.6 | Build the auction UI: lot, reserve price, countdown, sealed bid, published bids, refunds, settlement. | NEW | W5.1–W5.7 | T-55 UI. |
| W6.7 | Build the credit dashboard: collateral, LTV, Yellow Zone, revival quote, guarantor recovery, machine. | NEW | W4.1–W4.14 | T-50–T-66 UI. |
| W6.8 | Update wallet/history for TTI, IS, all Core assets, ICRC-3 events and explorer links. | MOD | W1.5, W2.1 | Wallet/history review. |
| W6.9 | Add the legacy TTTI-T read-only view and link. | LEGACY | W0.2 | Old data visible; no writes. |
| W6.10 | Add 7-language support, display currencies, accessibility and responsive checks. | REUSE / MOD | W6.1 | i18n/a11y review. |
| W6.11 | Add frontend end-to-end tests for mint, redeem, pool, auction, credit. | NEW | W6.2–W6.8 | E2E pass. |

### W7 — Governance, operations and security

| ID | Task | Type | Depends | Evidence / acceptance |
| --- | --- | --- | --- | --- |
| W7.1 | Implement multisig/SNS governance, roles, proposal flow and 48–72 h timelock. | NEW | W0.5 | Governance test. |
| W7.2 | Encode upgrade-only vs timelocked parameters (creator margin, fee split, fixed fee, Phase-2 ratio, auction floor). | NEW | W7.1 | Parameter matrix. |
| W7.3 | Configure canister controllers, cycles funding and top-up policy. | NEW | W0.14 | Ops runbook. |
| W7.4 | Add monitoring: Reserve coverage, conversion queue, liabilities, vault health, router, oracle staleness, auction state. | NEW | W3.6, W2.11 | Alerts. |
| W7.5 | Implement emergency pause and phase gating: unshipped endpoints reject. | NEW | W7.1 | Phase-gate tests. |
| W7.6 | Close the Section 20 security matrix: off-market creation, vault griefing, zombie defaults, auction timing, rounding, async races, conversion manipulation, redemption retry, loan drain, self-dealing. | NEW | W0.13 | Security review. |
| W7.7 | Coordinate independent audits (Phase 1 and Phase 3) and publish findings. | NEW | W7.6 | Audit reports; fixes closed. |
| W7.8 | Write the production runbook: upgrades, migration, incident response, key management, cycles. | NEW | W7.3–W7.5 | Runbook reviewed. |

### W8 — Conformance, audit and launch

| ID | Task | Type | Depends | Evidence / acceptance |
| --- | --- | --- | --- | --- |
| W8.1 | Build the PocketIC multi-canister harness with live ICRC-1/2 ledgers and mock XRC. | NEW | W0.6, W1.1, W2.1 | Harness in CI. |
| W8.2 | Map and implement T-01–T-66 by phase; unshipped modules assert rejection. | NEW | W8.1 | All tests pass. |
| W8.3 | Implement invariant checks I-01–I-38 in CI and on-chain where practical. | NEW | W0.12 | Invariant report. |
| W8.4 | Add failure/unknown-outcome injection, duplicate memos, async re-entrancy fuzzing. | NEW | W8.1 | T-43, T-59, T-61 pass. |
| W8.5 | Add unit/property tests for all formulas: margin, b, Q/E, σ, revival, fee index, machine interest. | NEW | W0.12 | Coverage report. |
| W8.6 | Add frontend end-to-end tests and visual checks. | NEW | W6.11 | E2E pass. |
| W8.7 | Run load/cycles tests for 15-minute router and conversion queue. | NEW | W2.13, W3.5 | Load report. |
| W8.8 | Complete independent audit and close all findings. | NEW | W7.7, W8.2–W8.5 | Audit closure. |
| W8.9 | Staged canary/mainnet launch with rollback and monitoring. | NEW | W8.8, W7.8 | Launch checklist. |

### W9 — Legacy preservation and manual settlement

| ID | Task | Type | Depends | Evidence / acceptance |
| --- | --- | --- | --- | --- |
| W9.1 | Freeze the legacy TTTI-T app, pools, loans and auctions read-only. | LEGACY | W0.2 | No new writes; status page. |
| W9.2 | Back up ledger, stable state, transaction history and frontend assets. | LEGACY | W9.1 | Restore test. |
| W9.3 | Add the legacy read-only frontend view. | LEGACY | W9.1, W6.9 | Old history accessible. |
| W9.4 | Document the manual legacy-holder settlement process (owner, evidence, rate, tax/legal). | LEGACY | W0.2 | Signed process. |
| W9.5 | Audit that no v2.4 Candid interface exposes a legacy import endpoint. | NEW | W0.11 | Candid audit; I-26. |
| W9.6 | Prepare holder communications and cutover notice. | LEGACY | W9.4 | Comms approved. |

---

## 5. Phase task mapping

| Phase | Workstreams | Key gates |
| --- | --- | --- |
| 0 | W0, W9.1–W9.4 | Decisions, Candid, math, audit plan, legacy freeze. |
| 1 | W1, W2 (except Auto-Compound), W3.1–W3.9 and W3.11–W3.16, W6.1–W6.5, W6.8–W6.10, W7.1–W7.5, W8.1–W8.7 | T-01–T-03, T-05–T-08, T-09–T-35 (Phase-1 portions), T-45–T-48, T-53–T-54, T-57. |
| 2 | W5, W3.15, W6.6, W8.2 | T-04, T-55, T-56; auction security review. |
| 3 | W4, W3.10, W3.12, W2.13 Pass 1, W5.7, W6.7, W7.7, W8.8 | T-36–T-44, T-49 (Pass 1), T-50–T-52, T-58–T-66; credit audit. |
| 4 | W2.12 (Auto-Compound), W2.16, W2.3 expansion, W6.4 | Auto-Compound and satellite/expansion tests. |
| E | Separate specification | Separate approval. |

---

## 6. Critical path

1. **W0 decisions** — nothing should be built until the new project identity, genesis, IS standalone/escrow design, XRC, sealed-bid model, governance and exact math are frozen.
2. **W1 + W2.1–W2.7 + W2.19** — standalone `tti-ledger` and `is-ledger` (+ archive/index), `dex-core` custodial escrow (`available`/`locked`), pools, swaps and fee split.
3. **W3.1–W3.9** — mint, conversion, `b`, Tier 1/3 redemption.
4. **W2.8–W2.14 + W6.2–W6.4** — zap, IS dashboard, mint and Reserve UI; this is the Phase-1 vertical slice.
5. **W5 + W3.15** — auctions and primary-mint close (Phase 2).
6. **W4 + W3.10/W3.12 + W5.7** — credit, Tier 2 and seized-IS auctions (Phase 3).
7. **W4.10–W4.12** — tranche B, machine and borrow–mint loop.
8. **W8.8** — independent audit before Phase 3 launch.

---

## 7. Blocking decisions before implementation

These are also tracked in the Stash project.

1. New TTI ledger/canister set vs upgrade; legacy settlement and branding.
2. Exact creator-margin integer math and asset conversion; reconcile `$202.02` vs `$202.02020203`.
3. Global IS standalone standard ICRC canister (`is-ledger` + `is-index` / auto-archive), `dex-core` custodial clearinghouse escrow (`available`/`locked`, DEX-authorized withdrawals, zero-`await` RAM transitions), genesis supply, first-pool formula, `MINIMUM_LIQUIDITY`, ICRC-2 support, protocol subaccounts, and `icrc3_get_blocks` epoch sync for `Ha,e`. *(Stack frozen: standard DFINITY `ledger-suite-icrc-2026-03-09` + Rust canisters; finalize `.did` & sync rules in W0.11/W0.12.)*
4. `b`/`Reff`/`Ceff` definitions: `Lnet`, `Liabilitiesop`, `αres`, safe values, `Atransit`.
5. `Q`, `E`, 10% buffer and 24 h headroom formula.
6. Fixed TTI fee and internal TTI custody; double-charge/protocol-account rules.
7. Sealed-bid secrecy model.
8. XRC source/cache and conversion route/minOut/impact formulas.
9. Auction deposit valuation, TTI-pool choice, primary-remainder allocation.
10. Tier-2 burn atomicity and proof of `b' ≥ b`.
11. Revival boundary, `recoveredCash` underflow, `PaymentPending` resolution, Auto-Recovery record updates.
12. Tranche-B/machine formulas: `ttiPerIS_safe`, capacity excluding own shares, zero other participants, `capAB` underflow.
13. Token × time index and intra-epoch claim math.
14. Governance roles, timelock and upgrade process.
15. Full Candid interfaces, event schemas and PocketIC fixtures.
16. Phase scope and whether Phase 4/E are in the same delivery.

---

## 8. Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Spec is high-level pseudo-code, not implementable as-is. | Rework and audit findings. | Freeze exact math/Candid in Phase 0; build test vectors first. |
| Clean genesis conflicts with historical-data preservation. | Loss of legacy access or user confusion. | Keep legacy app read-only; new frontend legacy view; manual settlement. |
| Standalone standard `is-ledger` + Rust `dex-core` split introduces cross-canister async boundaries and omits custom ledger hooks. | State drift between pool reserves, `TotalIS`, `Ha,e` fees, `mintedInEp`, or user withdrawals. | Custodial DEX escrow (`available`/`locked`), DEX-authorized withdrawals, single zero-`await` RAM transitions, idempotent `is-ledger` mint/burn settlement, protocol subaccounts, and `icrc3_get_blocks` + archive replay at epoch close. |
| Global IS cross-pool accounting is complex. | NAV errors, dilution, fee misallocation. | Formal model, property tests, independent review. |
| Tier-2 burn and revival are cross-canister async flows. | Lost funds or double settlement. | Escrow/idempotency design, failure injection, T-43/T-59/T-61. |
| Sealed auctions may not be truly secret on-chain. | Bid leakage and market abuse. | Decide commit-reveal vs canister-private; audit. |
| XRC/oracle dependency. | Stale prices, failed conversions/redemptions. | 60 s cache, 120 s max age, explicit pause paths, mock XRC. |
| 66-test PocketIC suite is large. | Late discovery of integration bugs. | Build harness in Phase 1; map tests by phase. |
| Governance and upgrade keys are high-risk. | Protocol takeover or stuck upgrades. | Multisig/SNS, timelock, runbook, key ceremony. |
| Economic model changes are large. | Wrong incentives or insolvency. | Simulation, invariant tests, audit, staged launch. |

---

## 9. Definition of done

- [ ] All Phase-0 decisions recorded and signed off.
- [ ] Standalone standard ICRC `tti-ledger` (+ `tti-index`/archive) and `is-ledger` (+ `is-index`/archive) deployed with clean genesis *(configured in `icp.yaml` / `candid/init/*.did` and verified in PocketIC; mainnet deployment pending)*.
- [x] `dex-core` custodial clearinghouse escrow (`available`/`locked`, DEX-authorized withdrawals, zero-`await` transitions, idempotent settlement) verified against concurrency and failure injection.
- [x] Path A and Path B mint exactly satisfy I-03/I-27.
- [x] Reserve `b`, `Reff`, `Ceff`, `Atransit` and coverage match the formal model.
- [x] One-way ckBTC conversion, deferred queue and fallback pass T-05/T-07/T-13/T-48/T-57.
- [x] Phase-1/Phase-2 redemption, Tier 1/2/3 waterfall and FIFO queue pass T-31–T-35.
- [x] On-demand pools, bootstrap, zap, fee split, PPL, quarantine and delisting pass T-09–T-30/T-53.
- [x] Returned-TTI and seized-IS auctions pass T-55/T-39/T-56.
- [x] 80/87/90 credit, seizure vaults, Tier-2 burn, revival and self-financed loans pass T-36–T-44/T-49–T-52/T-58–T-66.
- [x] All 38 invariants (`I-01`–`I-38`) checked on-chain and in Rust/PocketIC test suites.
- [x] All 66 acceptance tests (`T-01`–`T-66`) pass in PocketIC with live ledgers and mock XRC.
- [ ] Independent Phase-1 and Phase-3 audits closed.
- [ ] Frontend covers mint, Reserve/redemption, pools/IS, auctions, credit, wallet/history, legacy view.
- [ ] Governance, timelock, monitoring, runbook and key management in place.
- [ ] Legacy TTTI-T app and history preserved read-only; manual settlement documented.
- [x] No legacy import endpoint exists in any v2.4 Candid interface.
- [ ] Staged launch and rollback rehearsed.

---

## 10. Spec coverage map

| Spec section | Workstream |
| --- | --- |
| 0. Change log & phases | W0, phase plan |
| 1. Vision & topology | W0, architecture |
| 2. TTI asset, precision, fee, cap | W1 |
| 3. Fee economics & creator revenue | W2.7, W3.2, W5.5 |
| 4. Dual-path fractional mint | W3.1–W3.5 |
| 5. Reserve, `b`, conversion, redemption | W3.6–W3.15 |
| 6. Global IS, 14 pairs, on-demand pools, admission/delisting | W2.1–W2.5, W2.16 |
| 7. Liquidity routing, zap, quarantine | W2.8–W2.9, W2.15 |
| 8. Dual valuation & risk kernel | W3.6, W4.1 |
| 9. Fee engine & batched router | W2.11–W2.13 |
| 10. Second-loss credit, vaults, revival, self-financed | W4 |
| 11. Auctions | W5 |
| 12. Treasury FX, scarcity APR, headroom | W3.14, W4.3 |
| 13. Satellite pools & Phase E | W2.16, Phase 4/E |
| 14. Async safety, governance, genesis | W0, W7, W9 |
| 15. Interfaces, events, UI | W0.11, W6 |
| 16. Reference pseudo-code | W0.12, all implementation |
| 17. Invariants I-01–I-38 | Conformance matrix |
| 18. Defaults D-01–D-26 | Conformance matrix |
| 19. Design rationale | W0, risk review |
| 20. Security matrix | W7.6 |
| 21. Engineering checklist | This roadmap |
| 22. Tests T-01–T-66 | Conformance matrix, W8 |

---

## 11. Immediate next actions

1. Copy/confirm the spec archive (`docs/specs/TTI_Spec_v2.4.pdf`, checksum in `docs/specs/README.md`).
2. Create the Stash project and roadmap list (done).
3. Hold a Phase-0 decision review; resolve the 16 blocking items.
4. Produce the Candid interfaces and exact math document.
5. Build the PocketIC harness and a mock-XRC Phase-1 vertical slice in a new workspace.
6. Keep the legacy TTTI-T app untouched and read-only.
