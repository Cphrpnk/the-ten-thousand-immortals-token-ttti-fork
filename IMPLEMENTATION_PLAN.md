# Live Parity Implementation Plan

> **Superseded for new work.** The client's TTI v2.4 specification describes a
> new protocol, separate from this legacy TTTI-T app. The new roadmap is
> [docs/specs/TTI_v2.4_ROADMAP.md](docs/specs/TTI_v2.4_ROADMAP.md), with the
> full invariant/default/test matrix in
> [docs/specs/TTI_v2.4_CONFORMANCE_MATRIX.md](docs/specs/TTI_v2.4_CONFORMANCE_MATRIX.md).
> This file remains the legacy TTTI-T live-parity plan.

## 0. Current Status

The live source has been imported from the public Caffeine export:
`https://github.com/Cphrpnk/the-ten-thousand-immortals-token-ttti-fork-fork`.

- Full backend and frontend source is now in this fork.
- Local backend builds and is deployed with the full source.
- Local frontend builds and serves all 13 live routes.
- Local backend exposes all 238 live Candid methods.
- All Candid record field sets and variant key sets match the deployed
  service (0 diffs).
- The full backend test suite passes (31 tests), including new partial-lending,
  add-to-position, and split-position tests.
- The three methods absent from the public commit are implemented, including
  partial lending (`lentTtti`, `unlentTtti`, `withdrawTtti`, `lendable`) and
  part-by-part exits.
- Lending follows the deployed rules: interest multiplier ×1, seniority is
  history, `stopLending` never refuses because of a lock, and
  `PositionView.seniorityMultiplierBps` is 0.
- Public liquidity adds refuse locks with `#locksRemoved`, matching the
  deployed API.
- Local II auth is currently deployed against mainnet II after the local II
  channel issue; local II still needs a browser passkey test.
- Multi-token local ledgers and the audit remain open.

See `docs/live-reference/PROGRESS.md` for evidence.

> The phase checklists below are the original fallback plan. The public source
> import superseded most implementation work; the current status above and
> `docs/live-reference/PROGRESS.md` are authoritative. The remaining work is
> local infrastructure (II/ck ledgers), the main `addLiquidity` lock removal,
> differential fixtures, and audit.

## 1. Objective

Bring the local fork to functional parity with the live app at
`https://tenthousandimmortals.com` and its backend canister
`fagti-kaaaa-aaaap-qu6pq-cai`.

Parity means:

- the same user-facing routes and flows,
- the same token and ledger behavior,
- the same multi-token payments and reserve rules,
- the same pool, guarantee, loan, auction, DEX, fee, and admin behavior,
- the same public read models and history,
- the same access-control and upgrade guarantees.

It does not mean byte-identical UI or copying the live production wasm.

## 2. Known Gap

| Area | Local | Live |
| --- | --- | --- |
| Frontend routes | 8 | 13 |
| Backend Candid methods | 79 | 238 |
| Buy flow | Presale / exchange | Buy-to-mint |
| Payment assets | ICP | ICP, ckBTC, ckETH, ckUSDC, ckUSDT |
| Pools | No | Pools, indicators, requests, DEX |
| Guarantee | No | Cede and redeem against a reserve |
| Loans | No | Borrow, lend, interest, liquidation |
| Auction | No | Sealed-bid auction and settlement |
| Token cap | 10,000 TTTI-P | 1 TTTI-T |
| Burn | Supported | Not supported |
| i18n / currency | English only | Multiple languages and display currencies |

Live routes:

`/`, `/buy-icp`, `/buy`, `/exchange` → `/buy`, `/history`, `/guarantee`,
`/redeem` → `/guarantee`, `/loans`, `/auction`, `/admin`, `/transfer`,
`/wallet`, `/pools`, `/white-paper`.

Local routes:

`/`, `/buy-icp`, `/exchange`, `/history`, `/admin`, `/transfer`, `/wallet`,
`/white-paper`.

## 3. Reference Material

Pin the live reference before any implementation:

- backend canister: `fagti-kaaaa-aaaap-qu6pq-cai`
- module hash: `0xf63e03aa5226b101eefa71e9c1e24a54c6dd6a923e98c7c8083d627edae5238f`
- Candid service: fetched from `candid:service`
- API specification: `getApiDoc()` returns roughly 290 KB of behavioral rules
- technical details: `getTechnicalDetails()`
- live runtime config: `backend_host`, `project_id`, `ii_derivation_origin`
- live frontend bundles and i18n strings for route/UI inventory

Source maps are not published. The frontend must be rebuilt, not recovered
from the live bundle.

## 4. Decision Gates

### G1. Source access

**Preferred:** obtain the source from the Caffeine project
`01a147fe-c3d2-769c-8cba-135f4b37dd22` or the Git branch the live app was
built from. Merge that source into this fork.

**Fallback:** spec-driven rebuild from the Candid interface, `getApiDoc`,
public queries, and frontend behavior.

The rest of this plan assumes the fallback. If source access is granted,
phases 1–8 become a merge/integration exercise.

### G2. Token economics

The live contract documents a **1 TTTI-T cap** and **no burn**. The local
contract has a **10,000 TTTI-P cap** and supports burns.

Decide before migration:

- adopt the live 1-token supply, or
- keep the local 10,000-token supply and adapt the mint/guarantee math.

These are not compatible 1:1. A production migration needs an explicit
conversion policy and snapshot.

### G3. Chain and integration scope

Confirm which live integrations are in scope:

- ckBTC deposits through the ckBTC minter,
- ckETH, ckUSDC, ckUSDT payments,
- native BTC purchase deposits,
- USDT/USDC deposits from Ethereum,
- ICPSwap routing,
- ECB FX rates and price feeds.

Each integration adds external canister and failure-mode testing.

### G4. Security gate

The current local access-control bootstrap has a critical front-running
window (`_initialize_access_control` and the II sign-in path are publicly
exposed). The port must fix this before any production deployment. The live
contract is also upgradeable by its controllers; define who controls the
local canister and how upgrades are approved.

## 5. Target Architecture

Keep the backend as one Motoko canister to preserve the single-ledger
ICRC model, but split the source into domain modules:

- `ledger` — ICRC-1/2/3/10, fees, blocks, index-ng, transfer retry
- `sale` — mint, purchase acknowledgement, pricing, receiving wallets
- `rates` — USD prices, display FX, two-source rate rules
- `fees` — creator share, cycles reserve, permanent liquidity, public board
- `pools` — pair registry, liquidity positions, swaps, locks
- `dex` — custody, deposits, withdrawals, sweep, ICPSwap router
- `guarantee` — reserve accounting, cession and redemption
- `loans` — collateral, debt, interest, liquidation, lending positions
- `auction` — sealed bids, closing, settlement
- `history` — account transactions, payouts, conversions, admin history
- `access` — roles, bootstrap, admin checks

Frontend workstreams:

- shared app shell, navigation, i18n, display currency
- `/buy`
- `/pools`
- `/loans`
- `/auction`
- `/guarantee`
- redirects for `/exchange` and `/redeem`
- upgraded `/wallet`, `/history`, `/admin`, `/transfer`

## 6. Phases

### Phase 0 — Reference and setup (2–3 days)

- Capture the live Candid, `getApiDoc`, `getTechnicalDetails`, and route list.
- Freeze the live module hash and record it in the repo.
- Produce a method-by-method diff against the local Candid.
- Decide G1–G3.
- Create a local parity environment with local ledgers for all pay tokens.

Exit: signed-off scope, reference snapshot, method inventory.

### Phase 1 — Foundations (1 week)

- Extend Candid types and bindings for all domains.
- Add route shell placeholders for the five new pages and redirects.
- Add i18n and display-currency infrastructure.
- Add shared formatting for TTTI-T, ICP, ckBTC, ckETH, ckUSDC, ckUSDT.
- Add local test canisters/mocks for missing ledgers and price feeds.
- Define stable-state domains and migration chain strategy.

Exit: frontend routes render, backend compiles with placeholder methods,
local integration environment runs.

### Phase 2 — Ledger and token parity (1–2 weeks)

- Adopt the chosen supply cap and burn policy.
- Align ICRC-1/2/3 metadata, fee behavior, block schemas, and index-ng.
- Implement account history and paginated transaction reads.
- Decide and implement the local-data migration.
- Remove or disable admin mint/burn paths that contradict live behavior.

Exit: ICRC conformance tests pass, index-ng queries match fixtures.

### Phase 3 — Buy/mint and multi-token payments (2–3 weeks)

- Implement the buy-to-mint flow and purchase acknowledgement.
- Implement price selection, two-source rate rules, and stale-price handling.
- Support ICP, ckBTC, ckETH, ckUSDC, ckUSDT.
- Implement creator share, cycles reserve share, and receiving wallets.
- Add native BTC and ERC20 deposit paths if in scope.
- Add retry safety and idempotency for deposits and conversions.

Exit: mint amounts, fees, refunds, and reserve entries match live fixtures.

### Phase 4 — Pools and DEX (3–4 weeks)

- Pair registry, pair requests, approvals, refusals, and removal.
- Liquidity add/remove, locked positions, LP bonus, permanent liquidity.
- Internal DEX balances, custody accounts, deposits, withdrawals, sweeps.
- Constant-product pools, pricing, slippage, routed swaps.
- ICPSwap routing and reserve checks.
- Pool indicators, spreads, set-aside amounts, and pause controls.

Exit: pool invariants, swap quotes, custody balances, and fee splits match
the reference.

### Phase 5 — Guarantee reserve (1–2 weeks)

- Reserve accounting in all pay tokens.
- Cession, redemption, legacy conversion, and payout composition.
- Caps: 10,000 USD per TTTI-T and pro-rata reserve share.
- Solvency and balance guard-rails.

Exit: guarantee quotes and redemptions match reference fixtures; reserve
never becomes insolvent under fuzzed sequences.

### Phase 6 — Loans (2–3 weeks)

- Collateral valuation, LTV, liquidation threshold, interest accrual.
- Borrow, repay, lend, stop lending, withdrawal queue.
- Daily interest and position accounting.
- Oracle-failure and stale-price behavior.

Exit: loan lifecycle and liquidation tests pass; interest invariants hold.

### Phase 7 — Auction (1–2 weeks)

- Sealed-bid storage and privacy.
- Bid deposits, closing, winner selection, settlement.
- Refund and failed-settlement paths.

Exit: deterministic settlement and no double-payment under retries.

### Phase 8 — Admin, treasury, cycles, history (2 weeks)

- Public board, creator payouts, cycles autonomy and fee splits.
- Weekly allocations, DC batches, protocol liquidity history.
- Admin review and recovery paths.
- Upgrade readiness and canister-info endpoints.

Exit: admin and public read models match the live API doc.

### Phase 9 — Frontend parity (4–6 weeks, parallel)

For each page:

- `/buy`: mint form, token selection, quotes, acknowledgements, status
- `/pools`: pools, indicators, requests, liquidity positions
- `/loans`: borrow, lend, collateral, liquidation, withdrawal queue
- `/auction`: auction view, bids, settlement, results
- `/guarantee`: cede, redeem, reserve composition, legacy conversion
- `/exchange` → `/buy`; `/redeem` → `/guarantee`
- navigation, language and currency selectors
- wallet, history, explorer links, admin

Exit: every live route and flow is reachable and backed by the local canister.

### Phase 10 — Hardening and launch (3–4 weeks)

- Property-based and invariant tests.
- PocketIC integration tests with all ledgers and minters.
- Differential tests against live read-only query fixtures.
- Frontend end-to-end tests.
- Cycles and load testing.
- Independent security audit.
- Staged canary deployment and migration rehearsal.

Exit: audit findings closed, migration rehearsed, production runbook signed off.

## 7. Method Map

High-level grouping of the live 238-method interface:

| Domain | Representative methods |
| --- | --- |
| Ledger / identity | `icrc1_*`, `icrc2_*`, `icrc3_*`, `get_account_transactions`, `list_subaccounts`, `getCallerUserRole` |
| Sale / mint | `getSaleStatus`, `getMintAmountForPayment`, `getPayAmountForTtti`, `convertDepositWith`, `acceptPurchaseAcknowledgements` |
| Rates | `getIcpPrice`, `getBtcUsdRate`, `getEthUsdRate`, `getFxRates`, `getTokenPrices`, `refresh*` |
| Fees / treasury | `getCreatorHoldings`, `getCycles*`, `getPublicBoard`, `getReceivingWallets`, `topUpCycles` |
| Pools / DEX | `listDexPools`, `addLiquidity`, `removeLiquidity`, `swap`, `routedSwap`, `getDexIndicators`, `runDexSweep` |
| Guarantee | `quoteGuaranteeRedeem`, `redeemGuarantee`, `getMyGuarantees`, `getReserveView` |
| Loans | `quoteBorrow`, `borrow`, `repayLoan`, `lendLiquidity`, `stopLending`, `getLoanMarket` |
| Auction | `openAuction`, `placeAuctionBid`, `settleAuctionWinners`, `getAuctionResult` |
| History / admin | `list*`, `mark*`, `get*Page`, `getTechnicalDetails`, `getUpgradeReadiness` |

The exact 238-method list and type signatures must be checked into
`docs/live-reference/backend.did` and diffed against the local Candid.

## 8. Data and Migration

- Preserve local ledger history if the local canister is meant to keep its
  existing balances.
- If adopting the live 1-token supply, a 10,000-to-1 conversion needs an
  explicit snapshot and governance decision.
- Add stable-state migrations for every new domain; keep them self-contained.
- Never rewrite ICRC-3 blocks; append migration/epoch blocks instead.
- Keep admin keys and controller policy explicit from day one.

## 9. Testing Strategy

- Unit tests for every pricing, fee, reserve, loan, and auction formula.
- Property tests for conservation, pool invariants, reserve solvency, and
  loan interest.
- PocketIC scenarios for multi-canister flows and retries.
- Differential read-only tests against captured live responses.
- Fuzz state transitions around cession, liquidation, auction settlement,
  and deposit retries.
- Frontend e2e tests for every route, wallet connection, and approval path.
- Security review of access control, inter-canister calls, and upgrade paths.

## 10. Risks

| Risk | Mitigation |
| --- | --- |
| No source; 238-method rebuild is large | Get Caffeine source first; otherwise stage and audit each domain |
| Token economics change 10,000 → 1 | Decide early; explicit migration policy |
| External ledgers/minters unavailable locally | Mock ledgers in PocketIC; fixture-based tests |
| Financial logic errors | Invariants, differential tests, independent audit |
| DEX/ICPSwap behavior drift | Pin versions and record reference module hashes |
| Oracle manipulation / stale prices | Two-source rules, bounds, pause controls |
| Upgrade/state migration bugs | Rehearse migrations; keep stable types small and explicit |
| Frontend rewrite scope | Reuse local components; port page by page |
| Access-control bootstrap flaw | Fix before launch; controller-only initialization |

## 11. Effort

- **With live source access:** 2–4 weeks to integrate and audit.
- **Spec-driven fallback:** 12–18 weeks with two engineers, plus audit;
  one engineer should expect 5–7 months.
- Frontend and backend can run in parallel after Phase 1, but the guarantee,
  loan, and auction modules depend on the ledger and pricing foundations.

## 12. Definition of Done

- All 13 live routes exist locally with the same redirects.
- [x] All 238 Candid methods are implemented or explicitly marked out of scope.
- ICRC-1/2/3/10 and index-ng conformance tests pass.
- Multi-token mint, pool, guarantee, loan, and auction flows match the API
  spec and differential fixtures.
- No admin path can mint, burn, freeze, or move user funds outside the
  documented rules.
- Upgrade and migration rehearsal passes.
- Independent security audit is closed.
- Local and mainnet runbooks are documented.

## 13. Execution Checklist

### Decisions and reference

- [ ] Confirm whether the Caffeine project source can be exported.
- [ ] If not, approve the spec-driven rebuild and its risk.
- [ ] Decide the token cap: live 1 TTTI-T or local 10,000 TTTI-P.
- [ ] Decide the burn policy: live no-burn or local burn support.
- [ ] Confirm in-scope integrations: ckBTC, ckETH, ckUSDC, ckUSDT, native BTC, Ethereum USDT/USDC, ICPSwap.
- [ ] Confirm controller and admin ownership for the local canister.
- [x] Capture and commit the live Candid service.
- [x] Generate the 79-vs-238 method diff.
- [x] Capture and commit the live `getApiDoc` output.
- [x] Capture `getTechnicalDetails` and pin the live module hash.
- [ ] Record the live route and i18n inventory.

### Phase 1 — Foundations

- [ ] Add Candid types for every new domain.
- [x] Add route shells for `/buy`, `/pools`, `/loans`, `/auction`, `/guarantee`.
- [x] Add `/exchange` → `/buy` and `/redeem` → `/guarantee` redirects.
- [ ] Add i18n and display-currency infrastructure.
- [ ] Add shared token and amount formatters for every pay token.
- [ ] Create local mocks or ledgers for missing pay tokens.
- [ ] Define stable-state domains and migration chain layout.

### Phase 2 — Ledger and token parity

- [ ] Adopt the decided supply cap.
- [ ] Adopt the decided burn policy.
- [ ] Align ICRC-1 metadata and fee behavior.
- [ ] Align ICRC-2 approvals and transfer-from behavior.
- [ ] Align ICRC-3 block schemas, hashes, and tip certificates.
- [ ] Implement index-ng account history and pagination.
- [ ] Implement or disable admin mint/burn paths to match the live contract.
- [ ] Rehearse the ledger migration or reset policy.

### Phase 3 — Buy/mint and payments

- [ ] Implement buy-to-mint pricing.
- [ ] Implement purchase acknowledgement.
- [ ] Implement two-source rate selection and stale-price handling.
- [ ] Implement ICP payments.
- [ ] Implement ckBTC payments.
- [ ] Implement ckETH payments.
- [ ] Implement ckUSDC payments.
- [ ] Implement ckUSDT payments.
- [ ] Implement native BTC deposits, if in scope.
- [ ] Implement Ethereum USDT/USDC deposits, if in scope.
- [ ] Implement creator share, cycles reserve share, and receiving wallets.
- [ ] Add idempotent retry and refund paths.
- [ ] Add mini-mint and balance guard-rails.

### Phase 4 — Pools and DEX

- [ ] Implement pair registry and pair requests.
- [ ] Implement pair approval, refusal, and removal.
- [ ] Implement add/remove liquidity.
- [ ] Implement locked liquidity and LP bonuses.
- [ ] Implement permanent liquidity.
- [ ] Implement internal DEX balances and custody accounts.
- [ ] Implement DEX deposits and withdrawals.
- [ ] Implement DEX sweeps and reserve checks.
- [ ] Implement constant-product pools and quotes.
- [ ] Implement swaps and routed swaps.
- [ ] Implement ICPSwap routing, if in scope.
- [ ] Implement pool indicators, spreads, and set-aside amounts.
- [ ] Implement pause and recovery controls.

### Phase 5 — Guarantee reserve

- [ ] Implement reserve accounting per pay token.
- [ ] Implement cession quotes.
- [ ] Implement cession execution.
- [ ] Implement redemption and payout composition.
- [ ] Implement legacy guarantee conversion.
- [ ] Enforce the 10,000 USD cap and pro-rata reserve cap.
- [ ] Add reserve solvency and balance guard-rails.

### Phase 6 — Loans

- [x] Implement collateral valuation.
- [x] Implement LTV, liquidation threshold, and interest rules.
- [x] Implement borrow and quote-borrow.
- [x] Implement repay and quote-repay.
- [x] Implement lend, stop-lend, and withdrawal queue (part by part).
- [x] Implement daily interest accounting.
- [x] Implement liquidation.
- [ ] Add oracle-failure and stale-price behavior.

### Phase 7 — Auction

- [ ] Implement sealed-bid storage.
- [ ] Implement bid deposits.
- [ ] Implement auction closing.
- [ ] Implement winner selection and settlement.
- [ ] Implement refund and failed-settlement paths.
- [ ] Add double-payment and retry tests.

### Phase 8 — Admin, treasury, cycles, history

- [ ] Implement public board.
- [ ] Implement creator payouts.
- [ ] Implement cycles autonomy and fee splits.
- [ ] Implement weekly allocations and DC batches.
- [ ] Implement protocol liquidity history.
- [ ] Implement admin review and recovery paths.
- [ ] Implement upgrade readiness and canister-info reads.
- [ ] Implement paginated history and explorer links.

### Phase 9 — Frontend parity

- [ ] Build `/buy`.
- [ ] Build `/pools` with Pools, Indicators, and Requests tabs.
- [ ] Build `/loans`.
- [ ] Build `/auction`.
- [ ] Build `/guarantee`.
- [ ] Add redirects for `/exchange` and `/redeem`.
- [ ] Update navigation and footer.
- [ ] Add language selector.
- [ ] Add display-currency selector.
- [ ] Update `/wallet` for all pay tokens.
- [ ] Update `/history` for mint, pool, loan, auction, and guarantee events.
- [ ] Update `/admin` for new controls and review queues.
- [ ] Add explorer links.
- [ ] Add responsive and accessibility checks.

### Phase 10 — Testing and launch

- [ ] Add unit tests for every formula.
- [ ] Add property tests for conservation and solvency.
- [ ] Add pool invariant tests.
- [ ] Add loan interest and liquidation tests.
- [ ] Add auction settlement tests.
- [ ] Add PocketIC multi-canister scenarios.
- [ ] Add differential tests against live read-only fixtures.
- [ ] Add frontend end-to-end tests.
- [ ] Run cycles and load tests.
- [ ] Complete independent security audit.
- [ ] Rehearse upgrade and data migration.
- [ ] Run a staged canary.
- [ ] Write production runbook.

### Definition of done

- [ ] All 13 live routes exist with correct redirects.
- [x] All 238 Candid methods are implemented or explicitly out of scope.
- [ ] ICRC-1/2/3/10 and index-ng tests pass.
- [ ] Multi-token mint, pools, guarantee, loans, and auction match the reference.
- [ ] No admin path can move user funds outside the documented rules.
- [x] Access-control bootstrap is fixed.
- [ ] Upgrade migration rehearsal passes.
- [ ] Audit findings are closed.
- [ ] Local and mainnet runbooks are documented.

## 14. Immediate Next Steps

- [ ] Confirm source access.
- [ ] Capture the Candid and API doc.
- [ ] Generate the 79-vs-238 method diff.
- [ ] Decide token economics and integration scope.
- [x] Fix the access-control bootstrap.
- [ ] Start the Phase 1 route shell and shared types.
