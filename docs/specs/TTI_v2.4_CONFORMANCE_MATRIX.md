# TTI v2.4 — Conformance Matrix

**Source:** `docs/specs/TTI_Spec_v2.4.pdf` (30 pages, v2.4, 26 November 2026).
**Use:** this is the complete checklist behind `TTI_v2.4_ROADMAP.md`. Every invariant, launch default and acceptance test from the specification is listed here with its phase and primary workstream.

---

## 1. Invariants I-01 – I-38

| ID | Mandatory invariant | Phase | Primary workstream |
| --- | --- | --- | --- |
| I-01 | `TotalMinted ≤ 10,000.00000000 TTI`; fractional mints from `0.0001 TTI`; no protocol burn; returned TTI re-issued only by auction; after primary close `Cactive + Returned-TTI Vault = 10,000 TTI`. | 1–2 | W1, W3.13, W5 |
| I-02 | Only active TTI redeems: `min($10,000, b)` while primary mint is open; `0.95 × b` after it closes; no redemption fee. | 1–2 | W3.8–W3.11 |
| I-03 | Exactly `$10,000 × q` reaches the Reserve; creator margin `= ceil($20,000·q·100/99) − $20,000·q` on both paths, paid on top and never from Reserve principal. | 1 | W3.2 |
| I-04 | No Core pool pre-created at `$0`; dormant pairs instantiate only at `≥ $100.00` per side at XRC parity; unvetted tokens stay in Satellite pools. | 1 | W2.4–W2.5 |
| I-05 | No LP lock; `MINIMUM_LIQUIDITY = 1,000` IS burned at genesis; tracked reserves ignore direct ledger donations. | 1 | W2.1, W2.2, W2.6 |
| I-06 | `ckUSDT/ckUSDC` permanently banned; a `> 2%` XRC stablecoin deviation quarantines only that stablecoin’s live pools. | 1 | W2.3, W2.15 |
| I-07 | Netted 50/50 Zap only across live healthy pools; at most one netted swap per deficit asset; `fref(1 − wk)` fee; conservative market NAV; one-epoch `mintedInEp` guard. | 1 | W2.8–W2.10 |
| I-08 | Quarantined pools reject direct mints, skip In-Zaps, deliver pro-rata in-kind slices on burn and fee claims. | 1 | W2.9, W2.15 |
| I-09 | Burning `ΔIS` unlocks `σ = ΔIS/SIS` of every live Core pool before shortest-hop RAM swaps; `≤ 6` ledger transfers. | 1 | W2.9 |
| I-10 | Swap fees never enter pool reserves (`k' ≥ k`); every fee splits 70% LPs / 20% creator / 10% PPL; remainders to LPs; no double collection on burn. | 1 | W2.7, W2.9 |
| I-11 | Epoch payouts satisfy `Σa Ra,ek ≤ Fek` for every token and epoch; verifiable via ICRC-3 logs. | 1 | W2.11 |
| I-12 | Wallets, the 3 seizure sub-vaults, guarantor subaccounts, the Auto-Compound vault and PPL accrue epoch fees; only `MINTING_ACCOUNT` is excluded. | 1, 3, 4 | W2.11, W3.12 |
| I-13 | DEX mintIS, Auto-Compound and PPL use `VISmarket`; Reserve, lending, Auto-Recovery and Phase-E use `VISreserve`; TTI collateral is valued at `rredeem`. | 1, 3 | W2.10, W3.6, W4.1 |
| I-14 | TTI reached through Reserve IS is removed from `Ceff`, not counted as an asset; the Returned-TTI Vault is outside `Cactive`; unpaid revival penalties never enter `Reff`. | 1, 3 | W3.6, W4.7 |
| I-15 | Spendable cash, borrower/trader escrows, IS sub-vaults, PPL and creator accrued fees never commingle. | 1, 3 | W3.6, W4.1 |
| I-16 | Loans originate `≤ 80%` LTV; Yellow Zone at `87%`; foreclosure/seizure at `90%`. | 3 | W4.2 |
| I-17 | Guarantor IS is seized into `LenderRecoveryVault` only for a verified post-foreclosure `Deficit > 0`. | 3 | W4.5 |
| I-18 | IS seizure moves ledger title to proportional sub-vaults in O(1) without burning IS or removing AMM depth; foreclosure never sells collateral on a market. | 3 | W4.4–W4.5 |
| I-19 | Tier-2 burn only when free cash `= 0`; burns `ReserveFreeIS → BorrowerDefaultVault → LenderRecoveryVault`; sized on non-TTI value; extracted pool TTI moves to the Returned-TTI Vault, never retired. | 3 | W3.10, W3.13 |
| I-20 | Seized-IS auctions draw only from unencumbered `ReserveFreeIS` and ban TTI bids. | 3 | W5.7 |
| I-21 | One IS unit never backs two machines at once; `Σm ExposureCapm ≤ 80% of Reff`. | 3 | W4.13 |
| I-22 | Every loan disburses settled, unencumbered Reserve cash; no synthetic assets. | 3 | W4.3 |
| I-23 | Concurrent loans, redemptions, conversions and treasury swaps never double-reserve the same cash or AMM depth. | 1, 3 | W3.14, W4.3 |
| I-24 | Scarcity APR premiums never override a `NewLoanHeadroom = 0` hard stop. | 3 | W4.3 |
| I-25 | Debit or lock before await; locks released on every path; ICRC-1 deduplication; idempotency keys for every cross-canister settlement; no trap after a change that must persist; unknown outcomes resolved, never blindly restored. | All | W0.12, W2, W3, W4 |
| I-26 | Clean genesis: ledger, pools, Reserve, auctions and loans start empty; no legacy state imported; no import endpoint. | 1 | W0.2, W9.5 |
| I-27 | Path A (~`$2.0202` at `0.0001 TTI`) and Path B (~`$3.0202`) keep exact `$10,000 × q` Reserve backing, the same creator margin per TTI, and 100% minter ownership of committed capital. | 1 | W3.1–W3.2 |
| I-28 | Each epoch routes at most once; Auto-Recovery buys back `LenderRecoveryVault` IS at 0% penalty; Auto-Compound and PPL deposits are single-batch O(1). | 1, 3, 4 | W2.13, W4.6 |
| I-29 | Any Tier-2 burn scales surviving IS and base buyback debt identically through `σvault`, locked revival shares included. | 3 | W3.12, W4.7 |
| I-30 | Every default charges the borrower a 3% fee once, never a guarantor; revival costs the seizure value for 24 h, then `ceil(DebtBase × (Δe − 96)/3,200)` more, on demand only; revived IS goes to its owner (borrower if self-guaranteed, guarantor otherwise); the Reserve is never paid twice for the same deficit; expiry at `Δe = 3,296` in strict FIFO order moves only self-guaranteed IS to `ReserveFreeIS`. | 3 | W4.4, W4.7–W4.8 |
| I-31 | `0.000001 TTI` per TTI ledger transfer and per internal debit of a user’s TTI, to `CREATOR_FEE_ACCOUNT`. | 1 | W1.2, W2.7 |
| I-32 | PPL IS is non-transferable and non-burnable, deposited only into live healthy pools, and excluded from Reserve accounting. | 1 | W2.14 |
| I-33 | The Reserve converts only non-ckBTC → ckBTC, only through internal Core pools, within 150 bps of XRC; it sells ckBTC only to pay a redemption or disburse a loan in a requested asset. | 1, 3 | W3.3–W3.5, W3.14 |
| I-34 | Reserve valued in ckBTC ÷ ckBTC acquired with the principal of active TTI `≥ 1`, except through credit losses beyond second-loss guarantees or relative moves of assets not yet converted; published live. | 1, 3 | W3.7, W4.4 |
| I-35 | Only swaps move a pool price; every liquidity add or remove (users, Auto-Compound, PPL, Tier-2 burns, delisting) preserves the pool ratio within rounding or reverts. | 1, 3 | W2.6, W2.9, W3.10 |
| I-36 | Returned-TTI auctions start only after the primary mint closes; nothing is re-issued below `$10,000` or the reserve price; settlement follows the mint rule (`2B ÷ 0.99`, pooled). | 2 | W5.1–W5.6 |
| I-37 | Tranche A `≤ 80% × rredeem ×` the TTI contained in pledged IS, in ckBTC, no interest; the part beyond `rredeem ×` locked TTI is disbursed only from `E = Afree − Q − buffer`; no self-financed loan can leave the Reserve unable to pay every free TTI’s redemption value. | 3 | W4.9, W4.11 |
| I-38 | Self-financed loans pay the Reserve nothing; tranche-B interest splits 50% rebated to the borrower and 50% to machine participants pro rata, the borrower’s own shares excluded; outstanding tranche B `≤` machine capacity at 1:1, own shares not counted. | 3 | W4.10, W4.12 |

---

## 2. Launch defaults D-01 – D-26

| ID | Parameter | Launch default | Permitted bound / change rule |
| --- | --- | --- | --- |
| D-01 | Fractional mint & creator margin | `MIN_MINT_TTI = 0.0001 TTI` (`$1.00` Reserve); exact `$10,000 × q`; 1% gross on `$20,000 × q` both paths; `1 IS = $20k` genesis. | 10,000 TTI immutable; `MIN_MINT` `10^-5–10^-2` TTI; margin upgrade-only. |
| D-02 | One-way ckBTC conversion | At mint on; deferred queue on (passive holdings, foreclosed collateral, non-ckBTC proceeds); internal pools only, ≤2 hops; ≤150 bps vs XRC; slice impact ≤100 bps; one slice/asset/epoch. | Toggle via 48–72 h timelock; slippage ≤150 bps; slice impact 25–200 bps. |
| D-03 | Eligible Core blueprint | 6 NNS assets, up to 14 uniform `x·y=k` pairs created on demand; no `$0` pools. | `MAX_CORE_POOLS = 16` (ceiling 20); `MAX_CORE_ASSETS = 8`; hub-anchored expansion. |
| D-04 | Cross-stable firewall | `ckUSDT/ckUSDC` permanently excluded from `PCore`. | Explicit protocol upgrade. |
| D-05 | Epoch length `T` | 15 minutes (`900,000,000,000 ns`; 96/day). | 5 min–24 h; only while no default record is open, or with an upgrade converting stored epochs; `REVIVAL_MAX_EPOCHS` rescaled. |
| D-06 | Swap fee, split & zap impact | 30 bps uniform; 70% LPs / 20% creator / 10% PPL; `maxZapImpactBps = 100`. | Fee 5–100 bps; split upgrade-only; zap impact 25–300 bps. |
| D-07 | Second-loss IS mandate | Mandatory 1:1 IS guarantee (self-pledged or third-party) at `VISreserve`. | Optional standalone tier ≤50% LTV via governance. |
| D-08 | Loan & revival split | 60% guarantor / 40% Reserve on loan interest and revival penalties. | 40% ≤ guarantor share ≤ 80%. |
| D-09 | Haircuts & XRC cache | ckUSDC/ckUSDT 2%; ckBTC/ckETH 10%; TTI 5% on `rredeem`; ICP 15%; `hIS 0%`; XRC timer 60 s for active pool/vault legs, max age 120 s; cold assets are fetched on demand; idle heartbeat 15 min. | Collateral haircuts 0–40%; `hIS` 0–20%. |
| D-10 | Default fee | 3.0% of debt, once, non-refundable → Reserve: non-IS collateral first, then borrower’s own IS; never a third-party guarantor. | 3.0–8.0%; below 3% the 24 h grace becomes exploitable. |
| D-11 | Quarantine triggers | Volatile: density drop >30% or XRC depeg >15%; stablecoin leg: XRC deviation >2% from `$1.00`. | Volatile 5–25%; stablecoin 1–5%. |
| D-12 | `ReserveFreeIS` auction floor | 95% of `VISrecoverable`; non-TTI Core assets only. | Floor ≥80%; TTI bids permanently banned. |
| D-13 | Credit protection horizon `H` | 24 h stressed window + 10% free-cash buffer. | 1 h–7 d; buffer 5–25%. |
| D-14 | Scarcity APR curve | 2% base + 8% slope to 80% kink + 60% jump + 3% second-loss fee. | Hard APR cap ≤100%. |
| D-15 | TWAP window | 4 closed epochs (1 hour). | 2–96 epochs. |
| D-16 | Aggregate DeFi risk budget | Lending cap = 65% of `Reff`; aggregate multi-machine cap ≤80% of `Reff`. | Strictly ≤85% of `Reff`. |
| D-17 | Pool opening threshold | `$100.00` per side (`$200.00` total) at XRC parity (±50 bps), one transaction or Bootstrapping Vault. | `$50 ≤ SideUSD ≤ $10,000`; parity 10–100 bps. |
| D-18 | Batched router | Every 15 minutes, at most once per epoch; batch floor `$1.00`; Auto-Recovery penalty 0%; PPL pass on. | Floor `$0.10–$50.00`; Auto-Recovery penalty fixed at 0%. |
| D-19 | Yellow-Zone margin call | 87.0% LTV warning (80% origination / 90% seizure). | 82% ≤ Yellow Zone ≤ 89%. |
| D-20 | Lazy revival curve | 24 h at seizure price (96 epochs), then 3.00%/day (`÷ 3,200` per 15-min epoch); FIFO closure at +100% (34 d 8 h). | Grace ≤24 h; 3–5%/day; max premium 50–200%. |
| D-21 | Fixed TTI fee | `0.000001 TTI` (100 base units) → creator. | Protocol upgrade only. |
| D-22 | Phase-2 payout | 95% of `b`. | Protocol upgrade only. |
| D-23 | Returned-TTI auctions | Sealed, pay-as-bid, 24 h; min bid `0.001 TTI`; ≤10 bids/principal; floor `$10,000`; reserve price `max($10,000, 24h average P̄TTI, P̄TTI at close)`; deposit `2 × price × qty ÷ 0.99`. | Duration/bid limits via timelock; floor and settlement rule upgrade-only. |
| D-24 | Pair delisting notice | 5 days. | ≥5 days. |
| D-25 | Self-financed tranche A | `80% × rredeem ×` TTI contained in pledged IS; ckBTC only; no interest. | Ratio 50–80%; no interest upgrade-only. |
| D-26 | Self-financed tranche B & machine | `A + B ≤ 80%` LTV on `VISreserve`; scarcity APR; 50% borrower / 50% machine; coverage 1:1, own shares excluded; beyond locked TTI redemption value only from `E`. | LTV ≤80%; split upgrade-only; coverage ≥1:1. |

---

## 3. Acceptance tests T-01 – T-66

### Group A — Dual-path minting, creator margin, cap and ckBTC Reserve

| ID | Phase | Scenario / mandatory assertion |
| --- | --- | --- |
| T-01 | 1 | Path A pooled mint (1 TTI, `$20,202.02`): exactly `$10,000.00` ckBTC to Reserve; `$202.02` ckBTC to creator; `$20,000` IS minted; no lock. |
| T-02 | 1 | Path B unpooled mint (1 TTI, `$30,202.02`): same Reserve and creator amounts; 1 TTI in wallet + `$20,000` IS; net cost `$202.02` + zap fees. |
| T-03 | 1 | Non-holder direct IS entry: `$10k` ckETH + `$10k` ICP into ckETH/ICP; no creator margin; IS at `VISmarket`; 50% zap deepens live TTI pools; 70/20/10 split. |
| T-04 | 1–2 | Mint exactly 10,000 TTI in 1-TTI mints; creator total `$2,020,202.02`; extra mint rejects; redeem 50 TTI and re-auction restores `Cactive` without changing `TotalMinted`. |
| T-05 | 1 | Mint 500 TTI with 100% ICP reserve legs and no ICP→ckBTC route: all mints succeed; ICP held and queued for conversion. |
| T-06 | 1 | No DCA: 100% ckBTC Reserve over 90 days and ±60% XRC swings with no flows: ckBTC balance bit-for-bit unchanged. |
| T-07 | 1 | Mint 1 TTI paying reserve leg in ICP with live ckBTC/ICP pool: Reserve receives exactly `$10,000` ckBTC via `swapExactOutCore`; creator `$202.02` ICP; 30 bps split 70/20/10 internally; no external call. |
| T-08 | 1 | No LP lock: mint IS, advance 15 min + 1 s, burnGlobalIS succeeds 100% with no penalty. |

### Group B — Uniform engine, cross-stable firewall and contagion wall

| ID | Phase | Scenario / mandatory assertion |
| --- | --- | --- |
| T-09 | 1 | TTI/MemeCoin or MemeCoin/ckUSDC in `PCore` rejected; MemeCoin/ckUSDC only as isolated Satellite pool. |
| T-10 | 1 | Instantiate all 14 launch pairs + 2 hub pairs for a new asset; 16 succeed, 17th rejected; ckUSDT/ckUSDC always rejected. |
| T-11 | 1 | Drop mock XRC ckUSDT to `$0.96` while ckUSDC `$1.00`: only `*/ckUSDT` pools quarantine; `*/ckUSDC` and volatile pools stay live; no ckUSDC drain. |
| T-12 | 1 | 200 random exactIn/exactOut swaps: `k' ≥ k` on every pool; exactly 70% fees to `rawFees`, 20% creator, 10% PPL; remainders to LPs. |
| T-13 | 1 | Push ckBTC/ICP spot 2.5% off XRC, mint paying ICP with conversion on: conversion skipped; mint succeeds; exactly `$10,000 × q` ICP held and queued. |
| T-14 | 1 | First mint + `$500k` direct token donation + second `$100` mint: 1,000 units burned at genesis; donation ignored by tracked reserves; second minter gets exact fair shares. |

### Group C — Netted basket 50/50 Zap, anti-arbitrage and dual valuation

| ID | Phase | Scenario / mandatory assertion |
| --- | --- | --- |
| T-15 | 1 | First pool routes 100% direct (no swap); opening second pool with `w2 = 0` routes 50% direct / 50% to first. |
| T-16 | 1 | `$50k` ckBTC + `$50k` ICP across 14 live pools: at most one netted swap per deficit token; no opposing swaps; instructions <15% of 40B DTS limit. |
| T-17 | 1 | 200 sequential deposits across 3 chosen pairs (60/25/15): live pool weights converge smoothly to organic deposit shares. |
| T-18 | 1 | `$300k` non-TTI deposit and raw-basket exit at TTI spot `$20k` / `$5k`: `VISmarket` prevents dilution at `$20k` and never freezes deposits at `$5k`. |
| T-19 | 1 | Deposit into a 10%-weight pool, wait one epoch, exit single-asset: 27 bps imbalance fee skimmed 70/20/10; round trip costs more than a direct swap. |
| T-20 | 1 | Same-epoch burn blocked; only `min(amount, mintedInEp[from])` carries the cooldown tag; a 1-unit transfer to a whale leaves the whale’s old IS freely burnable. |
| T-21 | 1 | Burn 5% of `SIS` across 14 pools in Modes A/B/C: exactly 5% unlocked per pool; Mode C dispatches ≤6 ICRC ledger transfers with no swap fee. |
| T-22 | 1 | Compare mintIS and lending valuations at TTI spot `$20k`, `b = $10k`: DEX uses `VISmarket`; Reserve/lending/Auto-Recovery use `VISreserve`; TTI collateral at `rredeem`. |

### Groups D & E — Quarantine continuity and token × time fees

| ID | Phase | Scenario / mandatory assertion |
| --- | --- | --- |
| T-23 | 1 | Quarantine `*/ckUSDT`; direct mint to quarantined pool rejected; healthy mint routes 0 to `*/ckUSDT` and re-weights healthy pools. |
| T-24 | 1 | Mint and burn during `*/ckUSDT` quarantine: quarantined conservative NAV stays in `Vtotalmarket`; healthy legs not diluted. |
| T-25 | 1 | `burnGlobalIS(ckBTC)` during quarantine: healthy slices swap to ckBTC; quarantined slices arrive in kind in an internal subaccount. |
| T-26 | 1 | `claimFeesAs(ckBTC)` during quarantine: healthy fees swap to ckBTC; ckUSDT fees arrive in kind without revert. |
| T-27 | 1 | 50 accounts over 20 epochs; one whale vs 10 split wallets; PPL holds IS: `Σ Ra,ek ≤ Fek`; no Sybil gain; `MINTING_ACCOUNT` earns 0; PPL accrues. |
| T-28 | 1 | JIT bot mints 10× `SIS` 2 s before a swap and exits after boundary: captures ≤0.25% of epoch fees and loses money net of imbalance/exit fees. |
| T-29 | 1 | Swap across pools, burn 10% of IS, `claimFeesAs(ckUSDC)`: burn returns principal only; claim swaps all 6 tokens in RAM respecting `minTotalOut`; no double fee. |
| T-30 | 1/4 | Off-chain replay of 100 epochs via `icrc3_get_blocks` + `getClosedEpochProof`: balances match on-chain to base unit for every account, vault, PPL and creator. |

### Groups F, G & H — Redemption, second-loss credit and async resilience

| ID | Phase | Scenario / mandatory assertion |
| --- | --- | --- |
| T-31 | 1 | Phase 1 cap: pump TTI spot to `$500k` at 3,000 TTI (`b = $12.5k`), redeem 1 TTI: payout capped at `$10,000`; TWAP ignores spike; buffer >125%. |
| T-32 | 2 | Phase 2 payout: close primary mint at `b = $13,800`, `Ceff = 10,000`, redeem 1 TTI: pays `$13,110` (95%); remaining `b` rises to `$13,800.07`. |
| T-33 | 3 | Tier 1 → Tier 2 zero cash: claim `0.50` ckBTC with free cash `0.20`; burn minimum `ReserveFreeIS` covering `0.30` non-TTI value; extracted TTI to Returned Vault; `b' ≥ b`. |
| T-34 | 1/3 | Exhaust cash and all Reserve IS; queue R1/R2; request loan: loan rejected; R1/R2 fixed in ckBTC and settle FIFO as repayments arrive. |
| T-35 | 1/3 | Concurrent redemption, loan, conversion and FX swap on last `0.50` ckBTC: atomic reservation prevents overdraft and double-counted AMM depth. |
| T-36 | 3 | `$8.5k` vs `$8k` loan on `$10k` ckETH: 85% rejected, 80% approved; borrower escrow adds `$0` to `Aliquid`. |
| T-37 | 3 | Clean non-IS foreclosure (`Deficit = 0`): ckETH at 90.4% LTV recovering `$8,600` on `$8k` debt; `$8,240` (debt + 3% fee) retained; `$360` surplus returned; retained ckETH queued; guarantor IS intact. |
| T-38 | 3 | Residual deficit: gap recovery to `$6,400` on `$8k` debt, `VISrecoverable = $20k`, guarantor pledged 1.0 IS: 0.08 IS to `LenderRecoveryVault`; 0.92 IS free; fee never charged to guarantor; `b` preserved. |
| T-39 | 3 | Try to auction active `BorrowerDefaultVault` IS or bid TTI: both rejected; ckBTC bid on `ReserveFreeIS` settles cleanly. |
| T-40 | 3 | Push ckBTC utilization to 92%, then headroom to 0: APR jumps on kinked curve; zero headroom blocks new loans regardless of APR. |
| T-41 | 3 | Double-pledge IS across lending + mock perps, or exceed 80% budget: both rejected; same `VISreserve` served to both canisters. |
| T-42 | 3 | Pause mock ckETH during `burnGlobalIS`, then unpause and retry: 5 healthy tokens arrive immediately; ckETH claimed via `retryClaimInternalSubaccount`. |
| T-43 | 1–3 | 10 concurrent mutating calls (mint, redeem, revive, settle auction) with duplicate-memo retries: single execution, no double payout, every `inFlight` lock released. |
| T-44 | 1–3 | Freeze XRC >120 s: originations, asymmetric mints, redemptions and conversions pause; repayments, revivals and raw-basket exits succeed. |
| T-45 | 1 | Fresh deployment: TTI ledger without initial balances; `TotalMinted = 0`; no pools; empty Reserve, auction and loan books; no legacy import endpoint in any Candid interface. |

### Group I — Fractional minting, on-demand pools, batched router and lazy revival

| ID | Phase | Scenario / mandatory assertion |
| --- | --- | --- |
| T-46 | 1 | Fractional micro-mint on live pools: `0.0001 TTI` Path A ~`$2.0202`, Path B ~`$3.0202`; exactly `$1.00` Reserve + ceiling margin `$0.02020203`; Path A `$2.00` IS; Path B `0.0001 TTI` wallet + `$2.00` IS. |
| T-47 | 1 | Verify 0 active pools at deployment; dormant pairs hidden with 0% zap weight; off-oracle open rejected; balanced `$100 + $100` instantiates atomically, distributes IS pro rata, enables `$2` micro-mints. |
| T-48 | 1 | New asset X before ckBTC/X route: mint succeeds with exactly `$10,000 × q` X held/queued, no external call, no backing loss; once ckBTC/X opens, queue converts in impact-bounded slices. |
| T-49 | 1/3/4 | 20 impaired guarantors, 200 holders, 12 epochs, each timer fired twice: each epoch routes once; ≤1 recovery settlement (0% penalty), one Auto-Compound deposit (0 bps), one PPL deposit; recovered guarantors flip to Auto-Compound; duplicates change nothing. |
| T-50 | 3 | Self-guaranteed Yellow Zone: 88% alert, cure to 79%, then 90.5% seizure at `e0` (3% fee to `ReserveFreeIS`); 960 idle epochs; revive: pays `SurvivedDebt + ceil(SurvivedDebt × (960−96)/3,200)` (+27%), 100% to Reserve; fee stays; IS returns; `Reff` excludes unpaid penalty. |
| T-51 | 3 | `ReserveFreeIS` 1.0 IS, `BorrowerDefaultVault` 10.0, `LenderRecoveryVault` 10.0, `Rliquid = 0`, Tier-2 need 4.2 IS: burn 1.0 free, 3.2 borrower (σ=0.68), 0 lender; TTI to Returned Vault; borrower revives exactly 68% IS for 68% debt + premium on 68%. |
| T-52 | 3 | Seize self-guaranteed B1 and third-party B3 at `e0`, self-guaranteed B2 at `e0+2,700`; advance to `e0+3,296`; B1 revival rejects cleanly and head pop persists; B1 IS to `ReserveFreeIS`; B3 revival right ends but guarantor IS stays in `LenderRecoveryVault`; B2 (`Δe=596`) stays revivable. |

### Group J — v2.4 realignment

| ID | Phase | Scenario / mandatory assertion |
| --- | --- | --- |
| T-53 | 1 | 200 swaps then epoch close: PPL basket deposited into shallowest live healthy pool with ratio unchanged; IS minted to `PROTOCOL_LIQUIDITY_ACCOUNT`; transfer/burn rejected; PPL excluded from `αres`. |
| T-54 | 1 | 10 TTI ledger transfers + 10 internal TTI debits + 10 protocol-internal moves + one under-funded user: creator gets exactly `20 × 0.000001 = 0.00002 TTI`; protocol moves pay 0; ICRC-3 shows fee collector; under-funded rejected before state change. |
| T-55 | 2 | Lot 3 TTI, reserve `$12,000`; bids A 1 @ `$15,000`, B 2 @ `$13,000`, C 1 @ `$13,000` (earlier), D 1 @ `$11,500`: bids hidden then published; ranking A, B, C; D loses; A pays `$30,303.03` (B `$15,000` Reserve + TTI/B into IS + `$303.03` creator); B pays `$52,525.25`; C/D refunded; `Cactive +3`, `TotalMinted` unchanged. |
| T-56 | 2 | Mint to `9,999.99995 TTI` (remainder `0.00005 < MIN_MINT`): `PrimaryMintClosed`; redemption switches to 95% `b`; remainder joins first lot and is minted only at settlement; `TotalMinted` ends exactly 10,000. |
| T-57 | 1 | Reserve holds `$50,000` ICP passively; open ckBTC/ICP `$200,000/side`; run epochs: one slice/epoch, impact ≤100 bps, execution within 150 bps XRC; ICP reaches 0; `b` counts in-transit; no external call; Reserve cost = fees + impact. |
| T-58 | 3 | After T-37, convert retained `$8,240` ckETH through ckBTC/ckETH or two hops within guards; while quarantined or guard breached, waits untouched. |
| T-59 | 3 | 100% revival; during `pullICRC2` a Tier-2 burn cuts `σborrower` by 32% and a second revival call arrives: second rejected; after payment borrower gets 68% IS for 68% debt + penalty; overpayment refunded; rejected payment unlocks; unknown outcome leaves `PaymentPending` until `resolveRevival`. |
| T-60 | 3 | Third-party G backs loan; `$1,600` deficit seizes 0.08 IS (`V=$20k`); Auto-Recovery bought 40% (0.032 IS for `$640`); borrower revives 100% at `Δe=416` (+10%): pays `$960 + $640 + $160 = $1,760`; G gets remaining 0.048 IS, `$640` refund, `$96` (60% penalty); Reserve gets `$960 + $64`; borrower gets no IS. |
| T-61 | 1–3 | 1,000 random operations with failures/unknown outcomes at every await: I-01, I-10, I-11, I-14, I-25, I-34, I-35 hold after every operation. |
| T-62 | 3 | Self-guaranteed `$10,000` debt at `VISrecoverable=$20k`, revive at `Δe=95`: pays `$10,000`, gets 0.5 IS, fee stays; at `Δe=192`: pays `$10,300` (+3%); third-party loan with ckETH covering debt but not whole fee: unpaid fee waived, guarantor IS untouched; all loans closed. |
| T-63 | 3 | Pledge 1 IS = 1 TTI + `$10,000` (`rredeem=$10,000`), borrow tranche A `$8,000` ckBTC: no interest; `Afree` and `Q` both fall by `$8,000` (`E` unchanged); A in ckUSDC rejected; every free TTI paid in Tier 1. |
| T-64 | 3 | Same IS; request B `$8,000` with `E=$3,000`: rejected (`$6,000` beyond); with `E=$7,000`: approved, `E` falls `$6,000`; own-shares-only coverage rejected; first `$2,000` of B neutral. |
| T-65 | 3 | `$1,000` tranche-B interest; borrower holds 25% of machine shares: `$500` rebated; `$500` to other participants pro rata (75%); borrower’s machine cut 0; Reserve gets 0. |
| T-66 | 3 | From 1 TTI minted Path A (`$20,202.02`), repeat pledge/borrow A/mint Path A: each turn mints 0.396× prior; total converges to ~1.656 TTI; `E` unchanged; injected default leaves `b' ≥ b`. |

---

## 4. Test-to-workstream map

| Tests | Primary workstream |
| --- | --- |
| T-01–T-08 | W1, W3.1–W3.5 |
| T-09–T-14 | W2.3–W2.6, W2.15 |
| T-15–T-22 | W2.8–W2.10 |
| T-23–T-30 | W2.9, W2.11–W2.15 |
| T-31–T-35 | W3.6–W3.15 |
| T-36–T-44 | W4.1–W4.5, W3.14 |
| T-45 | W0.2, W9.5 |
| T-46–T-48 | W3.1–W3.5, W2.4 |
| T-49 | W2.13, W4.6 |
| T-50–T-52 | W3.12, W4.7–W4.8 |
| T-53 | W2.14 |
| T-54 | W1.2, W2.7 |
| T-55–T-56 | W5.1–W5.6 |
| T-57–T-58 | W3.4–W3.5 |
| T-59–T-60 | W4.7–W4.8 |
| T-61 | All |
| T-62 | W4.4, W4.7 |
| T-63–T-66 | W4.9–W4.12 |
