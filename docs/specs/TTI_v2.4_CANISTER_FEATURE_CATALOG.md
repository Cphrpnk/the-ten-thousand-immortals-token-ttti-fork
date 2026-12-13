# TTI v2.4 — Ordered Canister Feature Catalog

**Sources:** `docs/specs/TTI_Spec_v2.4.txt`, `docs/specs/TTI_v2.4_CONFORMANCE_MATRIX.md`, `docs/specs/TTI_v2.4_ROADMAP.md`, and client architectural alignment (standalone ICRC ledgers + custodial `dex-core` clearinghouse escrow + forward-compatible order-book/futures/perps/margin architecture).

**Build Order:**
1. [`tti-ledger`](../../icp.yaml) + `tti-index` & [`is-ledger`](../../icp.yaml) + `is-index` *(Deployed — Standard DFINITY ICRC-1/2/3)*
2. [`xrc-mock`](../../canisters/xrc-mock/src/lib.rs) *(Deployed — Local/test oracle)*
3. [`dex-core`](../../canisters/dex-core/src/lib.rs) *(Phase 1 — Build First)*
4. [`reserve-core`](../../canisters/reserve-core/src/lib.rs) *(Phase 1 core + Phase 2 auctions + Phase 3 Tier-2/seizure)*
5. [`lending-core`](../../canisters/lending-core/src/lib.rs) *(Phase 3 — Gated at Phase 1)*
6. **Phase-E Trading Machines** *(Future separate canisters: `spot-book` / `margin-core` / `futures-core` / `perps-core`, reusing `dex-core` escrow & `reserve-core` `VISreserve`)*

---

## 1. Standard Ledger Canisters (Already Deployed)

### 1A. `tti-ledger` + `tti-index` + Auto-Archive
1. **Standard ICRC-1/2/3 interface** (`icrc1_*`, `icrc2_*`, `icrc3_get_blocks`, `icrc1_minting_account`).
2. **Clean genesis:** `0` initial supply (`TotalMinted <= 10,000.00000000 TTI`), `8` decimals, no legacy import (`I-01`, `I-26`).
3. **Immutable minting account = `reserve-core`:** only `reserve-core` can mint; transfers to the minting account burn on-ledger (refused in UI) (`I-01`, `I-13`).
4. **Fixed TTI fee collector:** `100` base units (`0.000001 TTI`) per external transfer routed to `CREATOR_FEE_ACCOUNT` (`I-31`, `D-21`).
5. **ICRC-2 `approve` / `transfer_from`:** enabled for minting, redemption pull, and `dex-core` escrow deposits.

### 1B. `is-ledger` + `is-index` + Auto-Archive
1. **Standard ICRC-1/2/3 interface:** standalone `Immortal Soul` (`IS`) token, `8` decimals, `0` transfer fee, `0` initial supply, ICRC-2 enabled (`W2.1`).
2. **Immutable minting account = `dex-core`:** `dex-core` controls minting/burning on `is-ledger` (`W2.1`).
3. **Protocol subaccounts:** dedicated subaccounts for PPL (`PROTOCOL_LIQUIDITY_ACCOUNT`), Auto-Compound, Guarantor Recovery, and Reserve seizure vaults (`I-12`, `I-15`, `I-32`).
4. **ICRC-3 block log source:** queried by `dex-core` via `icrc3_get_blocks` + archive replay at epoch close for `Ha,e` fee distribution and `T-30` proof verification (`I-11`, `I-12`).

---

## 2. `xrc-mock` (Local/Test Oracle — Deployed)
1. **Exact DFINITY XRC Candid schema** (`get_exchange_rate`) seeded with `BTC/USD`, `ETH/USD`, `ICP/USD`, `USDC/USD`, `USDT/USD` (`8` decimals).
2. **Governance/owner rate overrides (`set_rate`)** for testing depeg (`> 2%` stablecoin, `> 15%` volatile), stale oracle (`> 120s`), and conversion bounds (`T-11`, `T-44`).

---

## 3. `dex-core` — Custodial Clearinghouse, AMM Pools, Zaps & Epoch Engine (Build 1st)

Organized in exact implementation order across `canisters/dex-core/src/`:

### D-01. Core State, Upgrade Persistence & Governance (`state.rs`, `lib.rs`)
1. **Stable memory persistence (`#[pre_upgrade]` / `#[post_upgrade]`):** serialize/restore config, asset ledger registry, escrow balances, pools, bootstrap vaults, epochs, PPL, idempotency cache, and claimable fallback balances without data loss.
2. **Core Asset Ledger Registry:** map `AssetKind` (`ckBTC`, `ckETH`, `ckUSDC`, `ckUSDT`, `ICP`, `TTI`, plus `IS`) to their ICRC ledger `Principal`s, decimals, and metadata; governance setters for asset ledgers before pool launch (`W2.3`).
3. **Phase Gate, Emergency Pause & Auth:** enforce `ProtocolPhase`, governance-controlled `paused` flag, `reserve_core` authorization, and non-reentrancy `in_flight` per-principal guards (`I-25`).
4. **Protocol-Favor Rounding & TTI Internal Fee:** implement `charge_tti_fixed_fee` (`100` base units on internal user TTI debits -> `creator_accrued[TTI]`; `0` for protocol accounts) checked before state mutation (`I-31`, §16.1).

### D-02. XRC Price Cache (`xrc.rs`)
1. **60s active-asset refresh + 120s max-age staleness check (`xrc_fresh`)** against `xrc_canister` (`D-09`, `T-44`). The active set is the live Core-pool and Bootstrapping-Vault legs (plus ckBTC as the no-pool fallback); cold assets are fetched on demand via `ensure_oracle`. When the canister is idle for 10 minutes the timer backs off to a 15-minute heartbeat. `reserve-core` merges `dex-core` prices first and only calls XRC directly for active assets that are still stale.
2. **USD valuation & impact math:** convert token amounts to/from 8-decimal USD (`usd_value`, `usd_to_token`), plus pool TWAP window tracking (4 closed epochs = 1 hour, `D-15`).
3. **Stale-oracle behavior:** pause pool creation, asymmetric/netted zaps, and `reserve-core` mint/conversion/redemption quotes when XRC age `> 120s`, while leaving raw-basket exits/claims live (`T-44`).

### D-03. Custodial Clearinghouse Escrow & Client-Added Order-Book Safety (`escrow.rs`)
*Incorporates standalone-token atomicity and the client's voice-note requirements for future order-book / spot / margin / futures / perps safety:*
1. **Strict `available` vs `locked` RAM balance split (`EscrowBalance`):**
   - `available`: freely withdrawable or usable for new orders/swaps/zaps.
   - `locked`: encumbered by open/pending DEX operations, epoch cooldowns, settlement awaits, or future Phase-E order-book/margin/futures/perps obligations (`I-15`).
2. **Deposit rails (`deposit`):** pull standalone ICRC tokens via `icrc2_transfer_from` with caller `ClientTxKey` (`memo` + `created_at_time`), credit `available` only after confirmed ledger receipt (`I-25`).
3. **DEX-authorized withdrawals — Zero User Clawback (`withdraw`):**
   - Reverses user-controlled pull logic: users cannot directly drain `locked` funds out of the DEX.
   - `withdraw` debits **strictly from `available` in RAM before `await`**; enforces one-epoch `mintedInEp` cooldown on `IS` withdrawals (`I-07`, `T-20`).
   - Prioritizes DEX / order-book state: open orders, margin, futures, or pending obligations remain `locked` and unwithdrawable until released by the DEX state machine.
4. **Zero-`await` RAM state transitions:** all internal balance moves (`available -> locked`, swaps, LP adds, fee credits) execute synchronously in RAM with zero interleaving `await`s (`§14.1`, `I-25`).
5. **Idempotency & failed-transfer recovery:**
   - `ClientTxKey` deduplication and `in_flight` lock guards across all mutating endpoints.
   - Failed or paused external ICRC ledger payouts land in `claimable[(user, asset)]` with `retry_claim_internal_subaccount` — never lost and never reverted mid-settlement (`I-25`, `T-42`, `T-43`).
6. **Sub-machine / Phase-E lock interface (forward-compatible):** internal/authorized `lock_for_obligation` / `unlock_obligation` / `settle_obligation` hooks keyed by `(machine_id, obligation_id)` so future order-book, margin, futures, and perpetuals canisters can reserve trader escrow cleanly without commingling (`I-15`, `I-21`).

### D-04. 14-Pair Blueprint & On-Demand Pool Instantiation (`bootstrap.rs`, `pools.rs`)
1. **Whitelist & Cross-Stable Firewall (`I-04`, `I-06`, `D-03`, `D-04`):**
   - Enforce the 6-asset, 14-pair Phase-1 Core blueprint (`MAX_CORE_POOLS = 16`, ceiling `20`).
   - Permanently ban `ckUSDC/ckUSDT` (`ForbiddenPair`).
   - Enforce zero `$0` pre-created pools at genesis (`T-47`).
2. **On-Demand Direct Open (`ensure_or_instantiate_core_pool`, §16.2):**
   - Requires fresh XRC, `>= $100.00` USD per side (`$200.00` total), and `<= ±50 bps` XRC parity (`D-17`).
   - Burns `MINIMUM_LIQUIDITY = 1,000` IS base units at first pool genesis (`I-05`, `T-14`).
3. **Bootstrapping Vault (`pledge_bootstrap_pool`, `withdraw_bootstrap_pledge`, `finalize_bootstrap_pool`):**
   - Allows single-sided or partial pledges into dormant whitelisted pairs from user escrow.
   - Auto-finalizes or allows permissionless finalize once both sides reach `$100+` within parity; refunds unmatched excess cleanly (`W2.5`, `T-47`).
4. **Read queries:** `list_live_core_is_pools`, `list_dormant_whitelisted_pairs`, `get_pool_weights_and_twaps`.

### D-05. Constant-Product AMM, Tracked Reserves & 70/20/10 Fee Split (`pools.rs`)
1. **Tracked Reserves (`k` Invariant & Donation Defense):** pool math uses internal `reserve_a`, `reserve_b` strictly; direct ICRC transfers to `dex-core` are ignored (`I-05`, `T-14`).
2. **Core Swaps (`swap_exact_in_core`, `swap_exact_out_core`):**
   - Executed from escrow `available` (or authorized `reserve-core` call) synchronously in RAM.
   - Uniform `30 bps` swap fee collected upfront (`ceil_div`), **never added to pool reserves** (`k' >= k`, `I-10`, `T-12`).
   - `split_swap_fee`: `20%` (`floor`) -> `creator_accrued[token]`, `10%` (`floor`) -> `ppl_basket[token]`, `70%` + rounding remainder -> `epoch_fee_pot[token]` (`I-10`, §16.1).
3. **Reserve Conversion Hook (`reserve_swap_exact_in` / `reserve_swap_exact_out`):**
   - Called by `reserve-core`: pulls input slice via ICRC-2, verifies `<= 2` healthy Core hops, `<= 150 bps` vs XRC, `<= 100 bps` slice impact, and `min_out` in RAM; applies `70/20/10` split; sends `ckBTC` back (`§16.4`, `T-07`, `T-57`).
4. **Ratio-Preserving Add/Remove Primitives (`I-35`):** used by zaps, PPL, and Tier-2 burns so liquidity changes never move pool price.

### D-06. Netted 50/50 In-Zap, Global IS Mint/Burn & Out-Zap (`zap.rs`)
1. **Conservative Valuation (`V_IS_market`):** compute `V_total_market / committed_total_is` (or `$20,000` genesis) using safe/conservative values so quarantined pools never freeze deposits or dilute LPs (`I-13`, `T-18`, `T-24`).
2. **Netted 50/50 In-Zap (`mint_is_with_5050_netted_zap`):**
   - Route deposits across live healthy Core pools (`w_k` weights; direct + netted allocation; at most one netted swap per deficit token across `<= 2` hops; `maxZapImpactBps = 100`, `I-07`, `T-15–T-17`).
   - Debit user escrow `available` -> lock synchronously, update `committed_total_is`, tag `minted_in_ep[caller]` for current epoch, and settle `is-ledger` mint idempotently (`I-05`, `I-25`).
3. **100% Pro-Rata Out-Zap (`burn_global_is`):**
   - Enforce same-epoch cooldown guard: block burning `min(amount, minted_in_ep[owner])` within the mint epoch (`I-07`, `T-20`).
   - Pull/burn `ΔIS` via `is-ledger` (`dex-core` minting account burn), unlock `σ = ΔIS / S_IS` of **every** live Core pool in RAM (`I-09`, `T-21`).
   - Support Modes A (raw pro-rata basket), B (single-asset swap across healthy pools), and C (bounded `<= 6` transfers), delivering quarantined slices in-kind without revert (`I-08`, `T-25`).
   - Expose `burn_reserve_is_in_kind` for `reserve-core` Tier-2 liquidation (`§16.5`, `T-33`).

### D-07. Quarantine & Pair Delisting (`quarantine.rs`, `pools.rs`)
1. **Quarantine Triggers (`D-11`, `I-06`, `I-08`, `T-11`, `T-23–T-26`):**
   - Stablecoin leg XRC deviation `> 2%` from `$1.00` -> quarantines only that stablecoin's live pools.
   - Volatile leg density drop `> 30%` or XRC depeg `> 15%`.
2. **Quarantine Behavior:** reject direct mints/in-zaps into quarantined pools, route healthy swaps/zaps around them, and deliver quarantined slices in-kind on Out-Zap and fee claims.
3. **Pair Delisting (`D-24`, `W2.16`):** 5-day notice (`PairDelistingAnnounced`), pro-rata claim index, and PPL re-deposit (`PairDelisted`).
4. **Read queries:** `get_pool_quarantine_status`.

### D-08. 15-Minute `token × time` Epoch Engine, PPL & Batched Router (`epochs.rs`, `ppl.rs`, `router.rs`)
1. **15-Minute Epoch Engine (`T = 900s`, `SCALE = 10^24`, `epochs.rs`):**
   - Track `(account, epoch)` weights across escrowed IS, sub-vaults, guarantor subaccounts, PPL, and external wallet IS (`I-12`).
   - On epoch close, replay `is-ledger` blocks via `icrc3_get_blocks` + archive sync so external wallet transfers update historical weights exactly and match off-chain replay (`T-30`, `I-11`).
   - Exclude `MINTING_ACCOUNT` from earning fees (`I-12`, `T-27`).
2. **Fee Routing & Claims (`set_fee_routing_mode`, `claim_fee_basket`, `claim_fees_as`, `get_closed_epoch_proof`, `get_fee_split_stats`):**
   - Distribute `epoch_fee_pot` strictly bounded by `Σ Ra,e <= Fe,k` (`I-11`).
   - Deliver quarantined fee tokens in-kind (`T-26`); support single-asset swap claim honoring `min_total_out` (`T-29`).
3. **Protocol Permanent Liquidity (`ppl.rs`, `I-32`, `T-53`):**
   - Deposit `ppl_basket` when `>= $1.00` into the shallowest live healthy Core pool, ratio-preserving (`I-35`).
   - Mint PPL IS strictly to `PROTOCOL_LIQUIDITY_ACCOUNT` (`dex-core` subaccount on `is-ledger`), non-transferable and non-burnable, excluded from `α_res`.
4. **Batched 15-Minute Router (`router.rs`, §16.3, `D-18`):**
   - Idempotent per closed epoch (`if closed_ep <= last_routed_ep { return }`).
   - Pass 2 (Phase 4 Auto-Compound, 0 bps, internal) -> Pass 3 (PPL deposit, internal) -> Pass 1 (Phase 3 Auto-Recovery async transfer to `reserve-core` with `pending_recovery` retry by `(closed_ep, memo)`).
5. **Phase-4 Isolation Stub:** `list_satellite_pools` (Phase-4 unvetted pairs isolated outside Global IS and Reserve valuation, §13).

---

## 4. `reserve-core` — Reserve Valuation, Minting, Conversion, Redemption & Auctions (Build 2nd)

Organized across `canisters/reserve-core/src/`:

### R-01. Reserve State, Liabilities & Look-Through Valuation (`state.rs`, `valuation.rs`)
1. **Stable memory persistence (`#[pre_upgrade]` / `#[post_upgrade]`):** Reserve asset balances (`A_liquid`, `A_transit`, `A_reserved`, `REDEMPTION_FEE_BUFFER`), `total_minted_e8s`, `c_active`, `returned_tti_vault`, `conversion_queue`, `redemption_queue`, seizure sub-vaults, auctions, and idempotency records.
2. **Segregated Accounting (`I-15`, `I-23`):** keep spendable `A_free = A_liquid - A_reserved`, `A_transit`, creator fees, and sub-vaults isolated with atomic cash reservation.
3. **Look-Through `b` (`get_intrinsic_b`, `get_is_valuations`, `get_acquisition_coverage`):**
   - Compute `R_eff`, `C_eff`, `α_res`, `A_transit`, `Liabilities_op`, `V_IS_reserve`, `V_IS_recoverable`, `Q`, and `E = A_free - Q - buffer(D-13)` (`I-14`, `I-34`, `I-37`).
   - Exclude TTI reached via Reserve-held IS from `C_eff` and never count unpaid revival penalties in `R_eff` (`I-14`).
   - Safe XRC + 4-epoch TWAP integration (`D-15`).

### R-02. Dual-Path Fractional Minting (`mint.rs`)
1. **Quotes (`get_mint_quote`):** calculate Path A and Path B amounts for `q in [0.0001 TTI, CAP_TTI - total_minted_e8s]` (`D-01`, `T-46`).
2. **Exact Backing & Creator Margin (`I-03`, `I-27`, §16.1):**
   - Exactly `$10,000 × q` principal routed to Reserve.
   - Creator margin `= ceil($20,000·q·100/99) - $20,000·q` converted to reserve-leg asset with `ceil_div` and paid directly to `creator_fee_account` on both Path A and Path B.
3. **Path A (`mint_tti_pooled_path_a`):** pull user funds via `icrc2_transfer_from`, mint `q` TTI into `dex-core` pool/zap, mint `$10,000 × q` worth of LP IS to minter (no LP lock), route `$10,000 × q` to Reserve (`T-01`, `T-46`).
4. **Path B (`mint_tti_unpooled_path_b`):** deliver `q` TTI to caller's wallet + LP IS for liquidity leg, pull reserve leg (`$10,000 × q`) + creator margin (`T-02`).
5. **Cap & Primary-Mint Close (`I-01`, `T-04`, `T-56`):** when remaining supply `< 0.0001 TTI`, set `primary_mint_closed = true`, emit `PrimaryMintClosed`, and hold remainder for the first Returned-TTI auction.

### R-03. One-Way ckBTC Conversion & Deferred Queue (`conversion.rs`, §16.4)
1. **Mint-Time Conversion (`W3.3`):** for non-ckBTC reserve legs, swap exact-out or exact-in via `dex-core` (`<= 2` healthy pools, `<= 150 bps` vs XRC, `min_out`).
2. **Non-Reverting Fallback (`W3.4`, `T-05`, `T-13`, `T-48`):** if no internal route exists or guard fails, hold the paid asset in `A_liquid[asset]` and enqueue it — mint never reverts.
3. **Deferred Conversion Queue Timer (`run_deferred_conversion`, `get_conversion_queue`):**
   - Once per epoch per asset in canonical order, swap at most one slice bounded by `MAX_SLICE_IMPACT_BPS = 100 bps`.
   - Track `A_transit[asset]` during `await` so `b` stays accurate; restore to `A_liquid` on failure (`I-33`, `T-57`, `T-58`).

### R-04. Two-Phase Redemption Waterfall (`redemption.rs`, §16.5)
1. **Entitlement & Rate (`get_redemption_rate`, `I-02`):** `min($10,000, b)` while primary mint open; `0.95 × b` after primary close (`T-31`, `T-32`); `0` redemption fee.
2. **Idempotent Execution (`redeem_tti`):** keyed by `(caller, client_nonce)`; pull user TTI via `icrc2_transfer_from` into `RETURNED_TTI_VAULT` (never burned), decrement `c_active`, fix payout `owed` in `ckBTC` (`usd_to_ckbtc_floor`).
3. **Tier 1 (Free Cash):** pay from `A_free` (`ckBTC` first, treasury FX via `dex-core` only when requested in another asset, `I-33`); ledger transfer fees paid from `REDEMPTION_FEE_BUFFER`; failed payouts stored claimably (`T-31`).
4. **Tier 2 (Phase-3 Priority IS Burn):** when `A_free == 0`, pop expired defaults FIFO (up to 64), burn strictly `ReserveFreeIS -> BorrowerDefaultVault -> LenderRecoveryVault` via `dex-core::burn_reserve_is_in_kind` sized on non-TTI value (`σ_vault` updates `O(1)`), move extracted TTI to `RETURNED_TTI_VAULT` (`I-19`, `T-33`, `T-51`).
5. **Tier 3 (FIFO Queue, `get_redemption_queue`):** remaining `owed` fixed in `ckBTC` enters `redemption_queue` (counted in `Liabilities_op`) and settles FIFO as cash/repayments arrive (`T-34`).

### R-05. Proportional Seizure Sub-Vaults (`seizure.rs` — Phase 3)
1. **`O(1)` Sub-Vaults (`get_seizure_vault_stats`):** maintain `ReserveFreeIS`, `BorrowerDefaultVault`, and `LenderRecoveryVault` with shared survival factor `σ_vault` (`I-18`, `I-29`).
2. **Auto-Recovery Settlement Hook (`record_guarantor_recovery`):** called idempotently by `dex-core` router Pass 1; converts/accounts recovered cash, routes TTI at `r_redeem` to `RETURNED_TTI_VAULT`, and signals `dex-core` to release `LenderRecoveryVault` IS at `V_IS_reserve` with `0%` penalty (`I-28`, `T-49`, `T-60`).
3. **FIFO Expiry Sweep (`pop_expired_defaults_fifo`, §16.7):** at `Δe >= 3,296`, move expired self-guaranteed IS to `ReserveFreeIS` (`T-52`).

### R-06. Auctions (`auctions.rs` — Phase 2 & Phase 3)
1. **Returned-TTI Sealed Auctions (Phase 2, `D-23`, `I-36`, `T-55`, `T-56`):**
   - Lifecycle: auto-open 24h auction when `returned_tti_vault > 0` and primary mint closed (`PrimaryMintClosed`); includes primary-mint remainder on Lot 1 (`mint_at_settlement`).
   - Sealed bids (`place_sealed_bid`, `withdraw_bid_deposit`, `get_auction_status`): min bid `0.001 TTI`, max `10` bids/principal, deposit `2 × price × qty / 0.99`, over-deposit masking, hidden until close then published.
   - Reserve price: `max($10,000, 24h average P_bar_TTI, P_bar_TTI at close)`; small-lot block sale rule.
   - Permissionless settlement (`settle_auction`): settle winning bids by mint rule (`2B / 0.99`), route `B` to Reserve, pair `TTI + B` into TTI pool (LP IS to winner), `1%` creator fee, refund losers (`T-55`).
2. **Seized-IS Reserve Auctions (Phase 3, `D-12`, `I-20`, `T-39`):**
   - Auction only unencumbered `ReserveFreeIS`, reserve floor `>= 95%` of `V_IS_recoverable`, non-TTI Core assets only (`TTI` bids banned).

---

## 5. `lending-core` — Second-Loss Credit, Revival & Self-Financed Loans (Build 3rd — Phase 3)

Remains `paused = true` and strictly gated behind `ProtocolPhase::Phase3Credit` (`W7.5`, `T-45`):

1. **Segregated Collateral & Haircuts (`W4.1`, `D-09`, `I-15`):** `ckUSDC/ckUSDT 2%`, `ckBTC/ckETH 10%`, `TTI 5%` on `r_redeem`, `ICP 15%`, `hIS 0%`; borrower collateral never counted in `A_liquid` (`T-36`).
2. **Second-Loss Credit Lifecycle (`originate_loan`, `repay_loan`, `liquidate_or_seize_loan`, `I-16–I-18`):**
   - Origination `<= 80%` LTV, Yellow Zone warning `87%`, default seizure `>= 90%` LTV or unpaid maturity.
   - Mandatory 1:1 IS guarantee (`V_IS_reserve`) from borrower or third-party guarantor (`D-07`), with non-rehypothecation registry & `65% R_eff` / `80%` aggregate machine cap (`I-21`, `T-41`).
   - Scarcity APR curve (`2% + 8%` to `80%` kink `+ 60%` jump `+ 3%`, `D-14`) + hard `NewLoanHeadroom = 0` stop (`I-24`, `T-40`).
   - 3% one-time non-refundable default fee (borrower collateral/IS only, never guarantor, `D-10`, `I-30`), oracle foreclosure with no market sale, surplus return, TTI to `RETURNED_TTI_VAULT`, and `O(1)` IS seizure to `BorrowerDefaultVault` / `LenderRecoveryVault` (`T-37`, `T-38`).
3. **Lazy Revival & Guarantor Recovery (`get_borrower_revival_quote`, `revive_defaulted_position`, `resolve_revival`, `get_guarantor_recovery_status`, `top_up_guarantor_recovery`, §16.6, `T-50–T-52`, `T-59`, `T-60`):**
   - 24h (`96` epochs) grace at seizure price, then `3%/day` (`÷ 3,200`/epoch) up to `3,296` epochs (`+100%`).
   - Lock shares before `await`, re-quote against live `σ_vault` (`sigma_cap`), handle `PaymentPending` safely, refund overpayment claimably, split `60%` guarantor / `40%` Reserve (`100%` Reserve if self-guaranteed).
4. **Self-Financed Loans & Lending Machine (`get_self_financed_quote`, `originate_self_financed_loan`, `join_lending_machine`, `request_machine_exit`, `get_machine_status`, §16.8, `I-37`, `I-38`, `T-63–T-66`):**
   - Tranche A: `<= 80% × r_redeem ×` contained TTI, `ckBTC` only, `0%` interest.
   - Tranche B: `A + B <= 80%` LTV on `V_IS_reserve`, scarcity APR (`50%` borrower rebate / `50%` machine participants, borrower's own shares excluded via `machineOffset`), amounts beyond `r_redeem ×` locked TTI gated by `E = A_free - Q - buffer` and 1:1 external machine capacity.

---

## 6. Future Phase-E Trading Machines (Compatibility Target Only)
*Not built in Phase 1–3; enforced architecturally by `dex-core` (`D-03`) and `reserve-core`:*
1. Separate canisters (`spot-book`, `margin-core`, `futures-core`, `perps-core`).
2. Read canonical `V_IS_reserve` from `reserve-core` and stay within the shared `80%` aggregate `R_eff` risk budget (`I-21`).
3. Segregate trader collateral, keep first-loss insurance & ADL ahead of IS guarantees (§13), and reserve funds via `dex-core` custodial `available`/`locked` escrow so users cannot withdraw against open order-book/margin/futures/perps obligations.
