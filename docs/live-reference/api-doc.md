# TTTI-T Backend API

## Purpose

This canister is the TTTI-T (test version) token ledger and its buy-to-mint
sale. TTTI-T is an ICRC-1 / ICRC-2 / ICRC-3 / ICRC-10 token with 8 decimals
and a maximum supply of 1 TTTI-T (100_000_000 base units). Tokens cannot be
burned, so total supply never decreases and never exceeds the cap. Base
price: 1 TTTI-T = 10 000 USD. TTTI-T is minted with ICP, ckBTC, ckETH, ckUSDC or
ckUSDT through the liquidity mint (see Liquidity mint). Of the amount paid,
1% is the creator share, taken after the cycles reserve share; the rest forms
the minter's position in the TTTI-T pool of the paid token and 10 000 USD per
TTTI-T goes to the Guarantee reserve (held in the paid token, ICP, ckBTC, ckETH, ckUSDC or ckUSDT, valued in USD, never converted, see Common
reserve and redemption). Nothing accumulates in the contract and there is no
withdraw endpoint for mint revenue. The records of earlier mints remain
readable as history (see Mint revenue).
New TTTI-T is
created only by the purchase logic. The backend keeps only the core
contract: buying, balances, transfers, history and the token standards, plus
a few admin controls (pause sales, refresh rates, the test transfer fee,
the balance snapshot export).

Nobody, admin included, can mint outside the purchase logic, freeze
transfers, move other holders' tokens, or withdraw the TTTI-T
transfer-fee collector. Nobody can burn tokens. ICP, ckBTC, ckETH, ckUSDC and
ckUSDT move only by the automatic rules below. There is no withdrawal
from the legacy mint fee account, the cycles reserve, the protocol fee account
or protocol liquidity; the admin only chooses the receiving wallet of
each pay token.

This canister can be upgraded by its controllers. `getTechnicalDetails`
publishes the current controllers and module hash (see Canister info), so
the guarantees above describe the code identified by that module hash.

## Authentication and identity

- Users sign in through the app frontend with Internet Identity or the Plug
  wallet. Every call is identified only by its caller principal. An Internet
  Identity principal and a Plug principal are different principals: balances,
  delivery addresses, acknowledgements and roles never carry over.
- The app's frontend pins an Internet Identity derivation origin, published at
  `/.well-known/ii-derivation-origin` when available. An agent already holding
  the user's Internet Identity authorization derives the correct per-app
  principal against that origin (for example
  `icp identity link web <name> --app <host>`). Warning: such a delegation acts
  with the user's full authority in this app (it can spend the user's TTTI-T
  and buy with their ICP approval) until it expires.
- Signed (non-anonymous) caller required: `icrc1_transfer`, `icrc2_approve`,
  `icrc2_transfer_from` (they act on the caller's own accounts),
  `convertDeposit` and `convertDepositWith` (anonymous -> `#Err` code
  `#anonymousCaller`), `acceptPurchaseAcknowledgements` (anonymous ->
  `#err(#anonymousCaller)`), `setDeliveryAddress` (anonymous -> `#Err` code
  `#anonymousCaller`), `getBtcPurchaseAddress`, `checkBtcPurchaseDeposit`,
  `convertMyHeldBtc`,
  `getBtcWalletAddress` and `checkBtcWalletDeposit` (anonymous -> `#Err` code
  `#anonymousCaller`).
- No signature needed: `getBtcWalletAddressFor(owner)`,
  `checkBtcWalletDepositFor(owner)` and `getBtcWalletDepositsFor(owner)`
  accept any caller, anonymous included (see Native BTC deposits).
- None of these need registration. A role matters only for admin endpoints.

### Registration and roles

- Roles are `#admin` or `#user`. Registration happens only when a caller signs
  in through this app's own frontend (the frontend calls the authorization
  library's sign-in hooks). A principal that never did so is unregistered even
  when it belongs to the app's owner, and a caller derived against a different
  origin is a different principal than the one the frontend registered.
- A direct API caller registers by calling `_initialize_access_control` once
  as a signed-in caller. It grants `#admin` only while no admin has been
  assigned yet; every later caller becomes `#user`. Anonymous calls register
  nothing.
- `getCallerUserRole`, `isCallerAdmin`, `assignCallerUserRole` come from the
  authorization library. `getCallerUserRole` and `isCallerAdmin` trap with
  `User is not registered` for an unregistered signed-in caller.
- Admin-only endpoints trap for any other caller. A registered non-admin gets
  `Unauthorized: only admins ...` (the exact message is listed per endpoint).
  An unregistered caller may get the library trap `User is not registered`
  instead. Treat any trap from an admin endpoint as "not authorized".

### Public vs caller-scoped vs admin

- Public (anyone, including anonymous): all ICRC-1/2/3/10 queries, the
  index-ng queries (`get_account_transactions`, `list_subaccounts`,
  `status`, `ledger_id`),
  `getFeeCollector`, `getBurnAccount`, `getLegacyBlockInfo`, `get_fee`,
  `get_fee_bounds`, `get_max_supply`, `getSaleStatus`, `getTechnicalDetails`,
  `getPublicBoard`, `getCreatorHoldings`, `getReserveCoverage`, `topUpCycles`,
  `listPermanentLiquidityLog`, `getPermanentLiquiditySummary`,
  `getIcpPrice`, `getTokenPrices`, `getBtcUsdRate`, `getPublicTreasuryInfo`,
  `getCanisterPrincipal`,
  `getCyclesStatus`, `getBtcDepositInfo`, `getBtcWalletAddressFor`,
  `checkBtcWalletDepositFor`, `getBtcWalletDepositsFor`, `schema`, `execute`
  and `getApiDoc`.
- Caller-scoped: `getMyPurchaseAcknowledgement`,
  `acceptPurchaseAcknowledgements`, `getDeliveryAddress`,
  `setDeliveryAddress`, `clearDeliveryAddress`, `convertDeposit`,
  `convertDepositWith`, `getBtcPurchaseAddress`, `checkBtcPurchaseDeposit`,
  `getBtcWalletAddress`, `checkBtcWalletDeposit`, `getMyBtcDeposits`,
  `getMyConversions`, `listMyContacts`, `addContact`, `updateContact`,
  `deleteContact`.
  Only the three wallet-path `*For(owner)` endpoints read or trigger another
  principal's BTC deposits; none touches purchase-path data.
- Admin-only reads: `getTreasuryConfig`, `getConversions`,
  `exportBalanceSnapshot`, `getCyclesAutonomy`, `getCyclesShare`,
  `getCyclesShareHistory`, `getMintTreasuryAccounts`,
  `getLastWeeklyAllocation`, `listWeeklyAllocations`, `listDcBatches`,
  `getReceivingWallets`, `getSettlementStatus`, `getMintFeeAccount`,
  `listAdminHistory`, `listTransfersToReview`, `diagnoseBtcMint` and
  `finishBtcMint` (admin updates),
  `listTransfersToReviewFiltered`, `listCyclesFeeSettlements`,
  `listCyclesFeeSplits`, `listCyclesFeeSettlementsToReview`,
  `listCreatorPayoutsToReview`, `getReserveFillAmounts`, and the history reads
  `listTreasuryWithdrawals`, `listOwnerSends`, `getOwnerAccumulated`,
  `getTreasurySweepStatus`.
- Public (lot 4): `getProtocolLiquidity`. Caller-scoped (lot 4):
  `getMyLpBonus`, `claimLpBonus`.
- Admin-only writes: `setSalesPaused`, `refreshIcpPrice`,
  `refreshTokenPrice`, `setReceivingWallet`, `payCreatorFees`,
  `markCreatorPayoutArrived`, `markCreatorPayoutNotArrived`,
  `markCyclesFeeSettlementArrived`, `markCyclesFeeSettlementNotArrived`.
  `set_fee` no longer exists: the transfer fee is fixed.
  `withdrawTreasury` and `getTreasuryBalances` no longer exist.
  `setTreasuryConfig`, `setPayTokenAccount` and `withdrawReserveExcess`
  were removed in DEX lot 4 and no longer exist. There is no admin mint,
  no burn endpoint, no transfer freeze and no withdrawal of the TTTI-T fee
  collector, the cycles reserve, the mint treasuries or protocol liquidity.

## Units and encodings

- TTTI-T amounts are base units, 8 decimals (1 TTTI-T = 100_000_000; the
  minimum purchase 0.0001 TTTI-T = 10_000). Amounts are rounded down to
  1 base unit. Exception: legacy blocks below the legacy boundary (see
  ICRC-3) use 4 decimals.
- ICP amounts are e8s (1 ICP = 100_000_000). ICP ledger fee: 10_000 e8s.
- Pay-token amounts (`payAmount`, `allowance`, `balance`,
  `maximumPayAmount`) are always in that token's base units:
  - `#icp`: ledger `ryjl3-tyaaa-aaaaa-aaaba-cai`, 8 decimals, fee 10_000.
  - `#ckbtc`: ledger `mxzaz-hqaaa-aaaar-qaada-cai`, 8 decimals, fee 10.
  - `#ckusdc`: ledger `xevnm-gaaaa-aaaar-qafnq-cai`, 6 decimals, fee 10_000.
  - `#ckusdt`: ledger `cngnf-vqaaa-aaaar-qag4q-cai`, 6 decimals, fee 10_000.
  - `#cketh`: ledger `ss2fx-dyaaa-aaaar-qacoq-cai`, 18 decimals (wei), fee
    2_000_000_000_000. A ckETH mint needs a fresh ETH-USD rate that agrees
    with the second source within 2 percent (see USD rates); otherwise it is
    refused before any funds are taken. No ckETH pools exist.
- Prices: `usdE8` / `priceUsdE8` = USD per whole pay token * 10^8;
  `usdMicro` = USD * 10^6. `liveRate` is TTTI-T base units per whole pay
  token at the stored hourly rate (fee included; null when no rate).
  `cyclesFeeBps` / `feeBps` are basis points (100 = 1%).
- Timestamps: nanoseconds since the Unix epoch. Conversion and snapshot
  timestamps are Candid `nat64`; rate timestamps of every pay token
  (`fetchedAt`,
  `validUntil`, `lastError.at`, `lastSuccessAt`, `priceFetchedAt`,
  `priceValidUntil`) and acknowledgement `acceptedAt` are Candid `int`;
  cycles reserve timestamps are Candid `int`; ICRC-3 block `ts` is `Nat`. 0 means
  never.
- Accounts: ICRC-1 `{ owner : Principal; subaccount : ?Blob }` (32-byte
  subaccount). An all-zero subaccount is treated as `null`.
- Optional values are Candid `opt`; variants are Candid variants.

## Special accounts

- Fee collector: `{ owner = <this canister>; subaccount = <fixed 32-byte
  ASCII identifier> }`, unchanged since launch; read it from
  `getFeeCollector() : { account; balance }`. Every charged transfer /
  transfer_from / approve fee is credited here. No caller, admin included,
  can transfer or approve from it; its tokens are sold again against ICP,
  only once fresh minting reached the cap.
- Minting account (contract address): `{ owner = <this canister>;
  subaccount = null }`, returned by `icrc1_minting_account()` and
  `getBurnAccount()` (name kept for compatibility). Tokens cannot be burned:
  `icrc1_transfer` and `icrc2_transfer_from` to it return
  `#GenericError { error_code = 8; message = "Tokens cannot be burned;
  transfers to the contract address are refused." }` before any debit, fee,
  allowance change, dedup entry or block. Transfers and approvals from it are
  refused too.

## ICRC-1 / ICRC-2

- Metadata: `icrc1_name` = "The Ten Thousand Immortals", `icrc1_symbol` =
  "TTTI-T", `icrc1_decimals` = 8, `icrc1_fee`, `icrc1_total_supply`,
  `icrc1_balance_of`, `icrc1_metadata` (`icrc1:name`, `icrc1:symbol`,
  `icrc1:decimals`, `icrc1:fee`, `icrc1:max_memo_length` = 32,
  `icrc1:max_supply`, `icrc1:logo` = PNG data URI).
- `icrc1_supported_standards` and `icrc10_supported_standards` both return
  ICRC-1, ICRC-2, ICRC-3 and ICRC-10 as `{ name; url }`.
- `icrc1_transfer`, `icrc2_approve`, `icrc2_allowance`, `icrc2_transfer_from`.

Rules (checked in this order: memo, created_at_time, then the rest):

- `memo` is at most 32 bytes, else `#GenericError { error_code = 4 }`.
- Transfer and transfer_from with `amount = 0` return
  `#GenericError { error_code = 5 }`. `icrc2_approve` with `amount = 0` is
  accepted: it charges the fee, writes a block and removes the allowance.
- `fee`: pass `null` or exactly the current fee, else
  `#BadFee { expected_fee }`.
- To the minting account -> `#GenericError { error_code = 8 }` (checked
  right after memo and created_at_time, before amount and fee).
- From the minting account -> `#GenericError { error_code = 6 }`. Approving
  a spender with the same owner principal -> `#GenericError { error_code = 7 }`.
  From the fee collector -> `#GenericError { error_code = 2 }`.
- Insufficient balance -> `#InsufficientFunds { balance }` (amount + fee for
  transfers; only the fee for approve).

Deduplication (only when `created_at_time` is set):

- Window 24 h, permitted drift 2 min. Too old -> `#TooOld`; more than 2 min
  ahead -> `#CreatedInFuture { ledger_time }`.
- An identical request inside the window returns
  `#Duplicate { duplicate_of = <original block index> }` and changes nothing.
  Set `created_at_time` to make retries of a transfer/approve safe. Without it
  every call is a new transaction.

Approvals (ICRC-2):

- `expires_at <= now` -> `#Expired { ledger_time }`. A mismatching
  `expected_allowance` -> `#AllowanceChanged { current_allowance }`. A new
  approve replaces the amount and the expiry.
- `icrc2_allowance` reports `{ allowance = 0; expires_at = null }` for a
  missing or expired approval.
- `icrc2_transfer_from` needs allowance >= amount + fee (else
  `#InsufficientAllowance { allowance }`). The remaining allowance keeps its
  original `expires_at` and is removed when it reaches 0.

## ICRC-3 block log

- `icrc3_get_blocks(vec { record { start; length } })` ->
  `{ log_length; blocks = vec { record { id; block } }; archived_blocks }`.
  Ranges are served in request order, each ascending and clipped to
  `log_length`, with at most 100 blocks in total per call. Blocks beyond the
  cap are omitted, so request again from the last returned `id + 1`.
- No archives: `archived_blocks = []`, `icrc3_get_archives` returns `[]`. The
  log is append-only and stays in this canister.
- `icrc3_supported_block_types` -> `1xfer`, `2xfer`, `2approve`, `1mint`, `1burn`.
  `icrc2_transfer_from` writes `2xfer` blocks (tx with `spender`); older
  `transfer_from` blocks are `1xfer` with a `spender`, kept as they are.
  No new `1burn` block can be written; the type stays listed so blocks
  written by earlier test versions still decode.
- Standard blocks are ICRC-3 `Value` maps: `btype`, `ts` (ns), optional `fee`
  (present only when the caller omitted `tx.fee`), optional `fee_col`,
  `phash`, and `tx` (`from`, `to`, `spender` as `Array [Blob owner, Blob
  subaccount?]`, `amt`, optional `fee`, `memo`, `created_at_time`,
  `expires_at`, `expected_allowance`).
- Sale deliveries are `1mint` blocks while fresh minting is below the cap;
  after the cap, deliveries from the fee collector are `1xfer` blocks with
  top-level `fee = 0` and no `fee_col`.
- Legacy history written before the ICRC-3 upgrade is preserved at the same
  indexes as colon-separated `Text` values. `getLegacyBlockInfo() : {
  boundaryIndex; legacyDecimals = 4; currentDecimals = 8 }`: blocks with
  index < `boundaryIndex` use 4 decimals. Decode by index, not by shape.
- Hashes use the ICRC-3 representation-independent hash. The first standard
  block chains to the SHA-256 of the last legacy text block.
- `icrc3_get_tip_certificate()` -> `opt { certificate; hash_tree }` with
  `last_block_hash` and `last_block_index`; `null` for an empty log or when
  called as an update. Verify it against the IC root key.

## ICRC index-ng

This canister is also its own ICRC index (index-ng interface, official
Candid shapes). Answers are derived from the full ICRC-3 block log, so
they are always in sync: a per-account list of block ids (kept across
upgrades, never a balance or a block) speeds up the reads, and the blocks
it does not cover yet are decoded at query time, so results never depend
on how far it has caught up. It is extended only when new blocks exist
(at start-up and within the one-minute pass); an upgrade indexes only the
blocks written since. All are public
queries (anonymous allowed) and never change state.

- `ledger_id() : principal` returns this canister's own principal (the
  ledger and the index are the same canister).
- `status() : { num_blocks_synced : nat }` equals the ledger block count
  (`icrc3_get_blocks` `log_length`).
- `icrc1_balance_of(account)` is the ledger's own balance query.
- `get_account_transactions({ account; start : opt nat; max_results : nat })`
  -> `variant { Ok : { balance; transactions : vec { id; transaction };
  oldest_tx_id : opt nat }; Err : { message } }`. Transactions involving the
  account (as from, to or spender) are returned newest first. `start` is an
  exclusive upper bound: only ids strictly below it are returned. Page with
  `start = <last returned id>` until the last id equals `oldest_tx_id` or a
  page is empty. `max_results` is capped at 500. `balance` equals
  `icrc1_balance_of`. `Err` is not produced today.
- `Transaction` = `{ kind ("transfer" | "approve" | "mint" | "burn");
  timestamp : nat64 (ns); transfer; approve; mint; burn; fee_collector;
  authorized_mint; authorized_burn }` with exactly one of the first four set;
  the last three are always null. Transfer `{ from; to; spender; amount; fee;
  memo; created_at_time }`, Approve adds `expected_allowance` and
  `expires_at`, Burn has optional `spender` (`burn` appears only for blocks
  written by earlier test versions). `fee` is the caller's `tx.fee`,
  else the block's top-level fee.
- `list_subaccounts({ owner; start : opt blob })` -> subaccounts the owner
  used in any block, ascending, strictly after `start`, at most 500 per call.
  The default account is reported as 32 zero bytes.
- Legacy text blocks are included. Amounts and fees of legacy blocks below
  `boundaryIndex` (4 decimals) are converted to current 8-decimal units
  (multiplied by 10_000). Legacy `legacy:index:amount` records carry no
  account and therefore appear in no account's history.
- An all-zero subaccount is the same account as `null`.
- Not provided: `get_blocks`, `get_fee_collectors_ranges` (use
  `icrc3_get_blocks` and `getFeeCollector`).

## Supply and fee

- There is no mint endpoint and no burn endpoint. `get_max_supply()` and
  `icrc1:max_supply` are 100_000_000 (1 TTTI-T).
  `mintableRemaining = max(0, maxSupply - icrc1_total_supply)`. The TTTI-T
  available at the mint is `mintableRemaining - reserved` only: transfer
  fees never count in it and the mint only mints new tokens, up to the cap.
  The mint is over when what remains to mint is below the minimum of one
  mint; that remainder joins the first auction lot and is minted only at
  settlement, for the winner, pooled with the winner's mass. Every purchase
  mint is refused if `totalSupply + minted` would exceed the max supply.
  Tokens cannot be burned, so once 1 TTTI-T has been minted
  `mintableRemaining` is 0 and stays 0.
- The TTTI-T transfer fee is fixed at 0.000001 TTTI-T (100 base units) per
  transfer and cannot be changed: there is no `set_fee` endpoint. It is paid
  into the fee collector account, which belongs to the creator: the
  collected fees are really paid to the creator (moved to the TTTI-T DEX
  custody and credited with source `transferFee`, see
  Creator fees and the public board). `get_fee()` returns 100 and
  `get_fee_bounds()` returns `{ min = 100; max = 100 }`; a transfer with
  another fee fails with `BadFee { expected_fee = 100 }`. Public queries,
  no authentication. `get_max_supply()` is unchanged.

## Creator fees, permanent liquidity, cycles fees and the public board (PTM-4)

The creator is never named in the API: it is only called the creator.
All amounts are base units of the token (ICP e8s, TTTI-T e8s, ckBTC sats,
ckUSDC / ckUSDT 6 decimals); timestamps are nanoseconds (Candid `int`).

### Where the fees go

- Protocol share (30 % of the native swap fee and 30 % of the 0.1 % routed
  through ICPSwap): two thirds are credited to the creator holdings, one
  third goes to permanent liquidity.
- 1 % mint fee: the part received in ICP first fills the
  cycles reserve, until it holds one year of measured consumption (the
  2 ICP floor while no consumption is measured or the top-up rate is
  unknown); the rest is credited to the creator. Fees in another token go to the creator
  entirely. The split is recorded with each fee entry; entries from before
  PTM-4 keep their previous meaning. A redemption against the Guarantee reserve
  has no protocol fee, ledger fees deducted from the amount paid out.
- TTTI-T transfer fee: fixed 100 base units (0.000001 TTTI-T) per transfer,
  held in the fee collector account for the creator.

### Cycles reserve fee routing

- `topUpCycles() : TopUpResult` (public update, any caller, anonymous
  included): runs the same top-up pass as the 6-hour timer, with the same
  lock and the same 20 T threshold. When no top-up is needed (cycles balance
  at or above the threshold and no top-up transfer or notify pending), the
  canister's ingress check rejects the call before it runs, so the caller
  gets an error and no cycles are consumed. `TopUpResult = #notNeeded
  { cyclesBalance; threshold } | #busy | #ran { cyclesBalance;
  reserveBalanceE8s; lastTopUp; attemptOpen }`. It only converts reserve ICP
  to cycles for this canister;
  nothing leaves it. Retry safe: a repeat while a pass runs returns
  `#busy`, and an open top-up attempt is resumed, not duplicated. The
  reserve balance floor (2 ICP) still applies.
- The ICP cycles share of the 1 % fees stays in the contract's ICP DEX
  balance until a settlement (memo `TTTI-CY-<n>`, every 10 minutes, at
  least the minimum amount) sends it to the reserve account. The identical
  request is resent for 23 h, then it needs admin review.
- Admin only (trap `Unauthorized: ...` otherwise):
  `listCyclesFeeSettlements(offset, limit) : [CyclesFeeSettlement]` (newest
  first; `{ n; grossE8s; netE8s; createdAt; attempt; status }`),
  `listCyclesFeeSplits(source : #mint | #buyback, offset, limit) :
  [{ id; source; split : { cyclesE8s; creator } }]`,
  `listCyclesFeeSettlementsToReview() : [CyclesFeeSettlement]`,
  `markCyclesFeeSettlementArrived(n, block) : { #ok; #err : Text }` and
  `markCyclesFeeSettlementNotArrived(n) : { #ok; #err : Text }`. `#err`
  when the settlement is unknown or not waiting for review. Check the ICP
  ledger for the `TTTI-CY-<n>` memo before marking: a wrong "Not arrived"
  sends the amount again. Marking the same settlement twice returns `#err`.

### Creator fees

- `getCreatorHoldings() : CreatorHoldingsView` (public query): `{ tokens :
  [{ token; symbol; held; paidOut; inFlight; swapFeeShare; routerShare;
  mintFee; buybackFee; transferFee; lastCreditAt : ?Int }];
  transferFeeCollectorE8s; payouts : [CreatorPayoutView] }` (one row per DEX
  token; latest 20 payouts, newest first). `held` = credited - paidOut -
  inFlight. `transferFeeCollectorE8s` is the read-only TTTI-T balance of the
  fee collector account (the transfer fees received and not yet moved); it
  is not part of the `transferFee` credit and is never counted twice. The
  `transferFee` column is the sum of the real credits with source
  `transferFee`, made when the collector balance is moved to the creator.
- `payCreatorFees(token : DexToken) : PayoutResult` (admin, update; trap
  `Unauthorized: only admins can manage the creator fees`): sends the whole
  held amount of the token, minus the ledger fee, to the receiving wallet
  configured for the token (TTTI-T goes to the ICP wallet). Memo
  `TTTI-CF-<n>`; the request is recorded before the first await. `#ok
  CreatorPayoutView | #err (#paused | #noWallet | #nothingToPay |
  #belowFee { held; fee } | #payoutInProgress)`. Treasury payout: the admin
  pays out each token (TTTI-T, ICP, ckBTC, ckUSDC, ckUSDT, ckETH) with one
  call per token; the held amount is shown by `getCreatorHoldings` and the
  configured wallets by `getReceivingWallets`. No-wallet refusal: when no
  receiving wallet is configured for the token (for TTTI-T, no wallet set for
  ICP, since TTTI-T is paid to the wallet set for ICP), the call returns
  `#err(#noWallet)` before any transfer or record; nothing moves and the
  amount stays held. Set the wallet with `setReceivingWallet`, then call
  again. Retry safety: one open
  payout per token; an unknown outcome is resent identically for 23 h
  (a ledger duplicate counts as arrived), then needs review. Never pays
  twice.
- `listCreatorPayoutsToReview() : [CreatorPayoutView]` (admin query),
  `markCreatorPayoutArrived(n, block)` and `markCreatorPayoutNotArrived(n)`
  (admin updates, `{ #ok; #err : Text }`). Verify the ledger memo
  `TTTI-CF-<n>` first; "Not arrived" makes the amount held again.

### Permanent liquidity

- The one third of each protocol share is set aside per token. A 10-minute
  pass rebalances it on the best route (native pool or ICPSwap, at most
  2 % below the average of the last hour) once the set-aside is worth at
  least 1 ICP, then injects it into the least liquid TTTI-T pool as shares
  locked by the contract. They are never withdrawable. Every operation is
  written to a public journal. The DEX pause stops the pass.
- `listPermanentLiquidityLog(offset, limit) : { total; entries }` (public
  query, newest first, limit capped at 100). Entry: `{ id; at; kind
  (#accrued | #rebalanced | #injected | #waiting | #failed); token; amount;
  otherToken : ?DexToken; otherAmount; route : ?(#native poolId |
  #icpswap principal); poolId : ?Nat; shares; reason : ?Text }`. A waiting
  or failed reason is logged once, not repeated.
- `getPermanentLiquiditySummary() : PermanentSummary` (public query):
  `{ pools : [{ poolId; token0Symbol; token1Symbol; lockedShares;
  totalShares; amount0; amount1; valueUsdE8 : ?Nat }]; totalLockedShares;
  setAside : [{ token; symbol; amount; valueIcpE8s : ?Nat }];
  setAsideValueIcpE8s; thresholdIcpE8s; maxDeviationBps; targetPoolId :
  ?Nat }`.

### Public board

- `getPublicBoard() : PublicBoard` (public query, anonymous allowed, no
  state of its own): `{ cycles : { cyclesBalance; reserveBalanceE8s;
  pendingFeeShareE8s; coverage : ?ReserveCoverage }; permanentLiquidity :
  { summary : PermanentSummary; journalEntries; latestEntries (newest
  first, at most 10) }; creator : { tokens : [CreatorTokenView];
  transferFeeCollectorE8s } }`. `coverage` is null while no consumption can
  be measured; otherwise `monthsCoveredX100` is the reserve in months of
  consumption times 100, `yearTargetCycles` / `yearTargetE8s` the one-year
  target and `fillBps` the fill in basis points (10_000 = 100 %). Polling:
  values change at most every 10 minutes; once a minute is plenty.
- OQL tables (PTM-4): `creatorFeeTotal`, `permanentLiquidityLog` and
  `permanentSetAside` (public); `creatorPayout`, `cyclesFeeSettlement` and
  `cyclesFeeSplit` (admin only).

## USD rates (ICP, BTC, ETH, USDC, USDT)

The USD rate of each pay token (pairs ICP-USD, BTC-USD, ETH-USD, USDC-USD, USDT-USD;
`getEthUsdRate() : ?EthUsdRate` returns the stored ETH rate or null; `refreshTokenPrice(#cketh)` is the admin refresh; ETH uses Coinbase then CoinGecko, one hour validity, no fallback rate)
is set once an hour from Coinbase, or from CoinGecko if Coinbase is
unavailable, and applies to every purchase in that token in that hour. If
no valid rate exists for the paid token, the purchase is refused and
nothing is taken. Each token has its own stored rate; ckUSDC and ckUSDT use
their own fetched rate, never an assumed 1 USD.

- Only the canister fetches prices: from its own timers, from the guarded
  admin refreshes, and (ORACLE-JIT) just before funds move. No query ever
  fetches a price.
- Fresh rates (ORACLE-JIT): just before each mint (wallet, DEX balance,
  BTC, ETH, USDC and USDT deposits), each redemption, each auction closing
  and each auction settlement, the canister reads the rates it needs itself:
  Coinbase and CoinGecko in parallel, one more try for a feed that fails,
  every token in parallel (the mint and the settlement read all five pay
  tokens, so the counter tokens that give m are fresh too; the redemption
  reads the reserve tokens). A rate read less than 25 s ago is reused
  without a new call; one token is read at most once every 10 s. The rate
  used for the amounts was read at most 30 s before the amounts are
  computed, and at most 2 minutes before the funds move; the other feed is
  its control: read at the same time when it answers, otherwise its last
  reading of less than 5 minutes, and the two differ by at most 2 % (200
  bps). Without a valid control there is no fresh rate: no fallback rate.
  The free checks (anonymous caller, wallet terms, deadline, slippage, a
  mint already in progress for the caller; for a redemption the caller's
  TTTI-T balance) come before any read. The HTTP calls are non-replicated
  (library caffeineai-http-outcalls): one node makes each call. The hourly
  timers below stay for the display, the pool thresholds, the indicators,
  the pair-request deposit and the admin reserve top-up; a fresh reading also
  becomes the stored rate. Refusals: `#rateNotFresh { token; detail }`
  (mint, `LiquidityMintError`; redemption, `GuaranteeError`), `detail` being
  the exact cause in English; nothing is taken. A BTC, ETH, USDC or USDT
  deposit waiting for a fresh rate stays in its deposit account (temporary
  cause, refunded only after 24 hours like the other temporary causes); an
  auction closing or settlement without a fresh rate waits for the next pass.
- Safe partial redemption (ORACLE-JIT): when a reserve token holding a
  balance has no fresh rate, the redemption still goes through if the tokens
  with a fresh rate alone cover 10 000 USD x the circulation outside the
  contract; it is then paid 10 000 USD per TTTI-T, in those tokens only, in
  proportion to their value. Otherwise `#rateNotFresh`.
- `getRateUses(cursor : ?Nat, limit : Nat) : Page<RateUse>` (admin query;
  trap `Unauthorized: only admins can read the rates used`): the rates used
  to move funds, newest first (shared page rules). `RateUse { n; kind
  (#mint | #redemption | #auctionSettlement); ref (mint id, redemption id of
  the paid leg, or bid id); rate : FreshRate { token; usdE8; source; readAt;
  controlSource; controlUsdE8; controlReadAt; differenceBps }; usedAt }`.
- Timers: armed on every install and upgrade (one for ICP, one for the four
  ck tokens ckBTC, ckUSDC, ckUSDT and ckETH). Each checks immediately, then every
  5 minutes, and fetches when no rate exists or less than 5 minutes of
  validity remain. A successful rate is therefore refetched once an hour; if
  both sources fail, the fetch is retried every 5 minutes until one succeeds.
- Order: when the main rate is due, both feeds are read in parallel: Coinbase
  spot `<PAIR>` and CoinGecko simple price (`internet-computer`, `bitcoin`,
  `usd-coin`, `tether`, `ethereum`); Coinbase gives the main rate, the
  CoinGecko value is used if Coinbase fails.
  Between refreshes only a missing or stale second feed is re-read.
  On success: `usdE8`, `source` (#coinbase/#coingecko), `fetchedAt` = now,
  `validUntil` = fetchedAt + 1 hour, `lastSuccessAt` = now. On a source
  failure `lastError = { message; at }` stores the exact error text and its
  date (`Coinbase: <text>`, or `Coinbase: <text>; CoinGecko: <text>` when both
  fail); the previous rate is kept but follows the validity window.
- Validity: a rate is usable while now <= validUntil + 5 minutes; after that
  it is never used. There is no fallback rate and no margin.
- `getIcpPrice() : IcpPrice` (public query, never an outcall): `{ usdE8;
  source (#none/#coinbase/#coingecko); fetchedAt; validUntil; usable;
  lastError : ?{ message; at }; lastSuccessAt : ?Int }`. 0 / #none = no rate.
- `getTokenPrices() : [TokenPrice]` (public query, never an outcall): one
  entry per pay token in the order #icp, #ckbtc, #ckusdc, #ckusdt, each
  `{ token; pair; usdE8; source; fetchedAt; validUntil; usable; lastError;
  lastSuccessAt }`.
- `getBtcUsdRate() : ?{ usdE8; source; fetchedAt; validUntil }` (public
  query, no authentication, anonymous allowed, never an outcall): the stored
  hourly BTC/USD rate, the same value as the `#ckbtc` entry of
  `getTokenPrices`. `usdE8` = USD per whole BTC * 10^8; `source` is
  `#coinbase` or `#coingecko`; `fetchedAt` and `validUntil` (= fetchedAt +
  1 hour) are nanoseconds since the Unix epoch (Candid `int`). `null` before
  the first successful fetch. Display-only (wallet USD value of ckBTC): it is
  never used for purchases, conversions or balances. Polling: the rate
  changes at most once an hour; polling more than every few minutes gains
  nothing.
- `refreshIcpPrice() : PriceResult` (admin; trap `Unauthorized: only admins
  can refresh the ICP price`). While the current rate exists and now <=
  validUntil it returns `#Err("Refresh refused: the current ICP/USD rate is
  still valid until <ns> ...; no fetch was made")` and makes no outcall.
  Otherwise it runs the same fetch as the timer: `#Ok(IcpPrice)` or
  `#Err(<combined error text>)`.
- `refreshTokenPrice(token) : { #Ok : TokenPrice; #Err : Text }` (admin;
  trap `Unauthorized: only admins can refresh token prices`). Same rule:
  refused with `#Err("Refresh refused: the current <PAIR> rate is still
  valid until ...")` and no outcall while that token's rate is valid.
- `transform` is the outcall transform callback and is not for clients. It
  drops all headers and replaces the body with only the extracted price,
  rounded to 0.001 USD (for example `3.125`), so every node sees an identical
  response; an unparsable or non-200 response gets an empty body. For the
  ECB exchange-rate file (see below) it keeps only the publication date and
  the 11 rates.

## Display-currency exchange rates (ECB)

Used only to show equivalents next to crypto amounts in the chosen display
currency. Amounts the protocol fixes in USD (10,000 USD per TTTI-T, the 5 USD
deposit, the 1 USD mint minimum, the 10 USD threshold) stay in USD and are
never converted. The rates never enter a purchase, conversion or balance.

- Source: the European Central Bank daily reference rates
  (`https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml`), published
  once per working day. A canister timer checks every hour (first check about
  10 seconds after each install or upgrade) but reads the file only when the
  stored ECB date differs from the expected publication day (cut-off 16:00
  UTC), so there is no read on weekends or after a successful read that day.
  No other provider and
  no fallback rate is used; the browser never reads the ECB itself.
- `getFxRates() : FxRatesView` (public query; anonymous allowed; never makes
  an outcall) returns `{ rates; ecbDate; fetchedAt; lastAttemptAt;
  lastError }`. `rates` always lists the 12 currencies in this order: USD,
  EUR, GBP, CAD, AUD, CHF, JPY, CNY, INR, BRL, MXN, KRW, each as `{ code :
  Text; rateE8 : ?Nat }`. `rateE8` is the amount of that currency per 1 EUR
  multiplied by 100,000,000 (1 EUR = 1.1081 USD is `110810000`; EUR itself is
  `100000000`). It is `null` (`[]` in Candid) while no rate was ever received
  for that currency: show a dash. To convert a USD amount to currency X:
  amountX = amountUSD * rateE8(X) / rateE8(USD). `ecbDate` is the ECB
  publication date (`YYYY-MM-DD`); `fetchedAt` and `lastAttemptAt` are
  nanoseconds since the Unix epoch (`fetchedAt` is the last successful read);
  `lastError` is the text of the last failed read, `null` after a success.
- On any failure (network error, HTTP status other than 200, unparsable
  file) the stored rates are kept untouched, `lastError` and `lastAttemptAt`
  are recorded and the next hourly read retries. A currency missing from the
  ECB file keeps its stored value. Because the ECB publishes once a day, the
  values change at most once a day; polling more than hourly gains nothing.
- `refreshFxRates() : { #ok : FxRatesView; #err : Text }` (admin only; a
  non-admin caller traps with `Unauthorized: only admins can refresh the
  exchange rates`). Performs the same read as the timer immediately. Safe to
  retry: it only overwrites the stored rates with the latest ECB values; on
  failure it returns `#err(<text>)` and changes nothing but `lastError` and
  `lastAttemptAt`.
- The stored rates are also queryable through OQL as the public table
  `fxRate` (`code`, `rateE8`).

## Sale status and details

- `getSaleStatus() : SaleStatus` returns `{ maxSupply; totalSupply;
  mintableRemaining (max(0, maxSupply - totalSupply)); feeAccountBalance;
  sold; reserved; available
  (mintableRemaining - reserved); complete; minPurchase
  (10_000); tokenPriceUsd (10_000); cyclesFeeBps (100);
  salesPaused; priceUsdE8 (the stored
  ICP rate, exactly the one an ICP purchase applies); priceSource;
  priceFetchedAt; priceValidUntil;
  priceUsable (now <= priceValidUntil + 5 minutes); liveRate; payTokens }`.
- `payTokens : [PayTokenStatus]` (order #icp, #ckbtc, #ckusdc, #ckusdt):
  `{ token; symbol; ledgerCanisterId; decimals; ledgerFee; feeBps (100
  for every token); minimumUsdE8 (101_000_000 for every token);
  fundsCycles (true only for ICP);
  treasuryConfigured; priceUsdE8; priceSource; priceFetchedAt;
  priceValidUntil; priceUsable; liveRate }`.
- `maxRateAgeSeconds` in `getTechnicalDetails` is 3_900 (1 h + 5 min).
- `getTechnicalDetails() : TechnicalDetails` (public) returns the ledger
  canister ID, token name and symbol, decimals, standards, the ICP ledger
  canister ID, oracle sources, refresh policy, max rate age, price, fee
  (`tokenPriceUsd` 10_000 and `cyclesFeeBps` 100),
  minimum purchase, smallest unit, rounding rule, excess payment handling,
  delivery order, current transfer fee, max and total supply, the fee account
  and its balance, `cyclesReserveAccount`, `reserveFloorE8s` (200_000_000)
  and `reserveRule` (the reserve rule text), plus `controllers`,
  `moduleHash`, `canisterInfoFetchedAt`, `legacyBlockBoundary` (see
  Canister info) and `payTokens` (as above). `excessPaymentHandling` states
  that payment beyond the cost of what is delivered is never taken.
- `setSalesPaused(Bool)` (admin; trap `Unauthorized: only admins can manage
  the TTTI-T sale`). Idempotent.
- Pause scope: while sales are paused, purchases, mints, guarantee
  redemptions (`redeemGuarantee`) are refused with `#salesPaused`; the
  automatic redemption payout retries, the FW/SH/RF transfer retries and all
  BTC refunds (BR) are not sent. Recorded attempts are kept and sent after
  the pause. The cycles top-up continues during the pause.
- The price and the 1% fee (every pay token) are code constants; nobody
  can change them.

## Purchase acknowledgement (versioned, per principal)

- Each principal has at most one stored record `{ acceptedAt : Int; version :
  Nat }` (`acceptedAt` in nanoseconds). The acceptance is one-time: a record
  of any version counts as accepted. The `version` field records which text
  of the wallet terms was shown at acceptance (new acceptances store the
  latest version); a later version bump does not require anyone to accept
  again.
- `acceptPurchaseAcknowledgements() : { #ok : PurchaseAcknowledgement; #err :
  #anonymousCaller }` records that the caller accepted the wallet terms.
  Idempotent for anyone who already has a record, whatever its version: a
  repeat call keeps the existing record with its first `acceptedAt` and its
  version as the proof. A caller without a record gets
  `{ acceptedAt = now; version = <latest> }`.
- `getMyPurchaseAcknowledgement() : { accepted : Bool; acceptedAt : ?Int }`
  (query, never traps): `accepted = true` and `acceptedAt` set for a stored
  record of any version; anonymous or no record -> `{ accepted = false;
  acceptedAt = null }`.
- These controls refuse a caller without a stored record (anonymous
  included) with `#acknowledgementRequired` before any token is taken or any
  lock set: `mintLiquidity`, the deposit-mint (`mintFromDeposit` path), the
  BTC purchase conversion and gates (`getBtcPurchaseAddress`,
  `checkBtcPurchaseDeposit` without a stored tracking), and `redeemGuarantee`
  (error `GuaranteeError.#acknowledgementRequired`). Quotes and reads are not
  gated.

## Pools, yield and rules in plain words (lot PTM-7)

Rules only; no text describes an expected price or effect.

- The protocol never places a price-linked order. Permanent liquidity is
  depth management: a mechanical, public rebalancing of the protocol share,
  never conditioned on price (journal: `listLiquidityInjections`).
- No reward is created. Everything paid out was first paid by someone
  (minters, traders, transfers), and anyone can verify it on the ledgers and
  in the public records.
- TTTI-T generates nothing by itself; swap fees pay the liquidity provided,
  and only the fees actually paid over the past 30 days are shown, as a
  recorded fact. No projection is computed.
- No text here promises or aims at a price rise (protocol statement, as
  returned by the DEX: "The protocol never places a price-linked order.
  Permanent liquidity is depth management: a mechanical, public rebalancing
  of the protocol share, never conditioned on price. No reward is created:
  everything paid out was first paid by someone (minters, traders,
  transfers), and anyone can verify it. TTTI-T generates nothing by itself;
  swap fees pay the liquidity provided, and only the fees actually paid
  over the past 30 days are shown. No text here promises or aims at a price
  rise.")
- Wallet total: valued at the consolidated price (the hourly average of the
  5-minute samples), not at a fixed 10_000 USD; the Guarantee reserve is
  shown separately and is not added into the total.
- Impermanent loss: a liquidity position holds a share of the pool, not a
  fixed amount of each token. When the pool price moves, the position can
  be worth less than the same tokens held outside the pool, whatever the
  fees collected.
- Exposure: through its pools (TTTI-T/ICP, TTTI-T/ckBTC, TTTI-T/ckUSDC,
  TTTI-T/ckUSDT) the TTTI-T side of a position is exposed to the value of
  BTC and ICP.
- Mint zap: an automatic swap in the target pool, made with the minter's
  own money at the moment of the mint, at the pool's market price and fee,
  so that the rest can be deposited at the pool ratio.
- Guarantee reserve: 10 000 USD per TTTI-T minted is held in the token the
  minter paid in (ICP, ckBTC, ckETH, ckUSDC or ckUSDT), without conversion, in the
  guarantee accounts of the contract, and valued in USD at the oracle rates. Any holder can redeem TTTI-T
  against it at the lower of 10 000 USD x x and (reserve / circulation) x x,
  with no protocol fee, ledger fees deducted from the amount paid out; the
  reserve is public and can be short (see `getReserveView`),
  so the payout is not a promise of value.
- Chance: at the mint every minter has an equal chance (same price, no bid,
  no priority). At auctions the highest bids win, in price order, until the
  lot is sold.
- No lock: every pool position is free and withdrawable at any time by its
  owner (see Pool locks removed). There is no relay.
- LP fees: the whole LP fee stays in the pool reserves, pro rata to shares;
  only fees actually paid.
- Auctions: sealed bids; each bidder pays their own bid; the reserve is the
  highest of 10_000 USD, the 24 h average of the consolidated price and the
  current consolidated price; nothing is reissued below 10_000 USD.
- The creator's holdings are declared and public (`getCreatorHoldings`);
  the creator is not named.

## Pool locks removed (migration 20261227_000000)

This section takes precedence over any older lock wording below.
- Migration 20261227_000000 released every current lock: for each position,
  unlockAt = min(unlockAt, upgrade time). Shares, owners, fees collected,
  balances, ledger blocks, pool reserves, permanent shares and
  sale.reserved are unchanged.
- Every position is withdrawable at any time by its owner
  (`removeLiquidity`, `removeLiquidityToWallet`, partial removals): no
  unlockAt check, `#positionLocked` is no longer returned.
- A lock request (`lockDurationNs` > 0 in `addLiquidity`,
  `addLiquidityToPosition`, `addLiquidityAndLend`) is refused with
  `#locksRemoved` before anything
  is taken. `lockDurationNs` null or 0 is accepted (free position).
  `extendLock` always returns `#err(#locksRemoved)` and changes nothing.
- No relay: no position is shortened by another; `relay` results are all
  zero. Position fields `lockDurationNs`, `unlockAt`, `lockStartedAt`,
  `relayReceivedNs` remain in the records and OQL table `dexPosition` as
  history (OQL column `withdrawable` is always true).
- LP fees: swaps and the router's LP part now credit the whole LP fee to
  the pool reserves, pro rata to shares (`lockedFeeSharePercent` = 0). The
  fee pot pending at the release is shared one last time by the daily
  sharing pass, pro rata to weight x lock time up to the release; after
  that the pots receive nothing new.
- Guaranteed depth = permanent liquidity only (contract shares); no unlock
  schedule in the indicators.
- Mint and auction settlement: the share m is pooled as a free position
  (`lockedPositionId` still records that position; it is withdrawable at
  any time).
- Lending: interest weight = lent TTTI-T (multiplier x1,
  `multiplierBps` = 10 000; `seniorityNs` shows the stored history only).
  `stopLending` never refuses because of a lock.
- The DL bonus of locked LPs is kept as history; it no longer accrues.

## Liquidity mint (lot PTM-1) — replaces the purchase for every new mint

`convertDeposit` and `convertDepositWith` no longer sell anything: they return
`#Err` with code `#replacedByLiquidityMint` before any lock or external call
(nothing is taken). TTTI-T already sold, balances and
blocks are untouched. New TTTI-T are minted only through `mintLiquidity` (and
the BTC deposit path below). Total supply grows by exactly q per mint; nothing
is burned; nothing is minted outside the mint.

Units: TTTI-T amounts are Nat in 8-decimal base units (1 TTTI-T = 100_000_000).
USD amounts are Nat in USD e8 (1 USD = 100_000_000). Token amounts are Nat in
the paid token's own base units. Timestamps are Int nanoseconds.

Rules for q TTTI-T (PTM-10b): price 10 000 USD per TTTI-T for everyone, redeemable
10 000 USD at any time; pay token ICP, ckBTC, ckETH, ckUSDC or ckUSDT at the stored hourly
rate. Locked share m (scale 10^6, 500_000 = 50 %, from the pool/capitalisation
ratio of `getPoolCapRatio`, between 0 and 50 %) is read at the moment of payment:
if it differs from the quote or the preview, the mint uses the value at payment
time (a `maxPayAmount` below the payment at that m is refused before funds move).
m x q TTTI-T with m x 10 000 USD x q of the paid token (rounded up) are pooled in
the pool TTTI-T/<paid token> in the minter's name as a free position (no lock,
withdrawable at any time); m is recorded
with that position (`mintShareE6`). With m = 0 no such position is created.
The remainder (1 - m) is chosen BEFORE paying, with the required `choice` field:
`#pool` (A) pools also (1 - m) x q TTTI-T and (1 - m) x 10 000 USD x q, with no lock
(withdrawable at any time; a lock request is refused with `#locksRemoved`);
`#wallet` (B) keeps (1 - m) x q TTTI-T out of the pool: they are delivered to the
minter's DEX balance (wallet) and the minter does not pay the matching liquidity.
TTTI-T never enters a pool without its counterpart dollars. Payment:
payAmount = (10 000 USD + L) x q / 0.99 in the paid token (rounded up), with
L = 10 000 USD (choice #pool) or m x 10 000 USD (choice #wallet). Position (pooled
counterpart) = L x q (rounded down for the free part, up for the locked part);
reserve part = 10 000 USD x q, always paid into the Guarantee reserve (held in the paid token, ICP, ckBTC,
ckUSDC or ckUSDT, without conversion, see Guarantee reserve and redemption); creator set-aside = 1 % of
payAmount (rounded down), taken after the cycles reserve share. Balance sheet:
payAmount = reserve + L x q + creator + rounding dust, and q minted (+ TTTI-T bought
by the zap) = pooled + in hand (+ sold by the zap). For 1 TTTI-T at m = 50 %: choice
#pool costs 20 202,02 USD (20 000 / 0,99), choice #wallet 15 151,52 USD (15 000 /
0,99) and leaves 0,5 TTTI-T in the wallet; at m = 0 choice #wallet costs 10 101,01 USD,
pools nothing and leaves the whole TTTI-T in the wallet. The creator fee is taken at
the mint only; a redemption has no protocol fee, ledger fees deducted from the amount paid
out. Rounding dust stays on the pool side of the deposit.
Records (after the PTM-10b upgrade): stored mints, DEX positions, auction bids and
settlements carry the new fields `mShareE6`, `choice`, `lockedPositionId`, `lockedTokenAmount`,
`lockedTttiAmount`, `handTttiAmount` (bids: `choice`; settlements: `mShareE6`, `lockedAmount`,
`handE8s`). Records created before the upgrade read m = 0 and choice #pool; no balance or block
is rewritten. The OQL tables `liquidityMint`, `auctionBid`, `bidSettlement` and `dexPosition`
expose these fields.
Reserve part, no conversion: whatever the paid token (ICP, ckBTC, ckETH, ckUSDC or
ckUSDT), the reserve part (10 000 USD x q) is credited as is, in the paid token,
to the Guarantee reserve, with no pool and no swap. `conversionCost` is always 0,
so `totalPayAmount` = `payAmount`. `reserve.applies` is always false. The errors
`#reserveConversionFailed` and `#reserveConversionDeviation` stay in the type for
compatibility and are no longer returned.
Minimum 1 USD = 0.0001 TTTI-T (10_000 base units); granularity 1 base unit; more than 8
decimals is refused (`#tooManyDecimals`), never rounded; total cap 1 TTTI-T
counting TTTI-T already sold and TTTI-T that will be returned to the contract
(`#aboveCap`).

Zap: the side of the pair (q TTTI-T, 10 000 USD x q of the token) that does not
fit the pool ratio is swapped in that same pool at the market price (the pool's
swap rules and fee), then the rest is deposited at the pool ratio, all in one
operation with the minter's money. The first deposit of an empty pool is a 1:1
mint at 10 000 USD per TTTI-T; there is no first-deposit minimum (any mint
at or above the mint minimum succeeds and gives the minter non-zero shares;
`#firstDepositBelowMinimum` stays in the type for compatibility but is never
returned). If the pool
cannot be balanced by a swap, the pool being closed to swaps (below the
10 USD threshold), the mint is never refused for that reason: no zap swap is made, the
deposit is made at the pool ratio and the unmatched side stays on the
minter's DEX balance. The 10 USD swap-opening threshold applies to swaps
only. The minimum mint is 1 USD (0.0001 TTTI-T). Other pool errors are
`#poolUnavailable { message }`.

- `quoteLiquidityMint(args : { token; amount : #ttti(#baseUnits n | #decimal
  "0.0001") | #usd e8; choice : #pool | #wallet; targetPoolId : ?PoolId })` (query, anonymous allowed) returns
  `#ok(quote)` with mShareE6 (m now), choice, `choices : { pool; wallet }` (both
  choices for the same q, each with payAmount, payUsdE8, totalPayAmount, conversionCost,
  liquidityUsdE8, pooledTokenAmount, pooledTttiAmount, lockedTokenAmount, lockedTttiAmount,
  freeTokenAmount, freeTttiAmount, handTttiAmount, creatorAmount, dustAmount),
  handTttiAmount, lockedTokenAmount and lockedTttiAmount of the selected choice, then
  (selected choice) payAmount, payUsdE8, positionTokenAmount, positionTttiAmount, guaranteeAmount,
  reserve { applies; reserveToken; reserveAmount; conversionInput;
  conversionCost; route; maxDeviationBps } (reserve share; applies false, conversionCost 0, route null, maxDeviationBps 0),
  totalPayAmount (payAmount + conversionCost, what `maxPayAmount` is compared to),
  creatorAmount, dustAmount, ledgerFee, poolId, firstDeposit, priceBefore,
  priceAfter (pool price before the zap and after zap + deposit; detail of the
  target pool only), consolidatedPriceBefore and consolidatedPriceAfter
  (`#available(usdE8)` | `#unavailable(#noOpenPool | #noValidRate)`: the
  reference price in USD x 1e8: the consolidated TTTI-T price of the open
  native pools OTHER than the target pool, depth-weighted, at the current
  oracle rates; it excludes the target pool, so it is the same before and
  after the zap and the pool reserves after the zap do not influence it;
  never a trap, an unusable price is `#unavailable`), noIndependentReference
  (true when no other pool is open: both prices are `#unavailable` and the
  gap is absent, not 0), zap, shares,
  rateUsdE8, rateValidUntil. A query cannot read ledgers: wallet balance and
  allowance errors come only from `mintLiquidity`. `#usd e8` gives q =
  floor(e8 x 99 / (10^6 + c)) base units, c = 10^6 for #pool and m for #wallet
  (scale 10^6), rounded down; the screen shows: price 10 000 USD per TTTI-T redeemable
  10 000 USD at any time, liquidity contributed (stays the minter's, in the position),
  fee 1 %, total.
- Choice of the target pool (`targetPoolId : ?PoolId`, in `quoteLiquidityMint`,
  `getMintPoolPreview`, `getMintAmountForPayment`, `getPayAmountForTtti` and
  `mintLiquidity`). null = the backend recommendation: the eligible TTTI-T pool of the
  paid token with the lowest liquidity (lowest pool id on a tie). `?id` = that exact pool,
  which then receives the zap and the deposit; the user has the last word. A chosen pool
  must exist, be a TTTI-T pool of the paid token, not be removed and have no removal
  announced or running; otherwise `#invalidTargetPool { poolId; reason }` with reason
  `#unknownPool | #otherPair | #removed | #removalAnnounced { effectiveAt }` (ns), returned
  before anything is taken. Fee tiers differ per pool: two pools of the same pair can exist.
  `mintLiquidity` checks the chosen pool again inside the isolated mint; if it became
  ineligible meanwhile, the mint is refused and the payment refunded like any refused
  core. `poolId` in the quote, the mint record and the result is the chosen pool. All the
  existing controls (cap, slippage, balances, rate check within 2 percent between
  sources, reserve checks) apply to the chosen pool. The choice at the settlement of
  auctions is not affected (they keep the recommendation).
- `listMintPools(token : #icp | #ckbtc | #ckusdc | #ckusdt)` (query, anonymous allowed)
  returns `{ token; pools; recommendedPoolId : ?PoolId; consolidatedPrice; computedAt }`.
  pools = every eligible TTTI-T pool of the pair, the recommended one first, then the
  rest by pool id; each `{ poolId; feeBps; depthUsdE8 : ?Nat; price : { reserveTtti;
  reserveToken; tokenPerTtti : ?Nat; usdPerTtti : ?Nat }; gapBps : ?Int;
  referencePrice : #available(usdE8) | #unavailable(...); noIndependentReference : Bool;
  recommended }`. referencePrice is the consolidated price of the other open pools (without
  this pool); the top-level consolidatedPrice stays the global one.
  gapBps = (pool USD per TTTI-T - referencePrice) x 10000 / referencePrice, signed (positive:
  the pool is above the reference), null when the pool price or the reference is unavailable
  (noIndependentReference true when no other pool is open: absent, not 0). pools is empty and recommendedPoolId null when none
  is eligible. Prices are USD x 1e8 per whole TTTI-T. Never a trap.
- `getMintPoolPreview(args : same as quoteLiquidityMint)` (query, anonymous allowed)
  returns `#ok { token; poolId; feeBps; isRecommended; recommendedPoolId; tttiAmount;
  priceBefore; priceAfter; consolidatedPriceBefore; consolidatedPriceAfter;
  noIndependentReference; gapBeforeBps : ?Int; gapAfterBps : ?Int; zap; firstDeposit;
  quotedAt }` for the chosen pool (the recommendation when targetPoolId is null): the pool
  price before and after the zap and the deposit, and the signed gaps against the reference,
  i.e. the consolidated price without the target pool (equal before and after; absent, not
  0, when no other pool is open). Amounts, split and mint rules are unchanged. Same errors
  as `quoteLiquidityMint`, including `#invalidTargetPool`. Preview only: it moves nothing.
- `getMintPricePreview()` (query, anonymous allowed) returns the mint price figures
  computed by the backend; a client never recomputes them. Fields:
  mintCostPer100UsdE8 and prepaidRedemptionCostPer100UsdE8 (what 100 USD of
  value costs at the mint: 100 USD / 0.99 = 101.01 USD, USD x 1e8, rounded up),
  mShareE6 (locked share m now), pricePerTttiUsdE8 (choice #pool: one whole
  TTTI-T, 20 000 USD / 0.99, USD x 1e8, rounded up), pricePerTttiWalletUsdE8 and
  minimumMintWalletUsdE8 (choice #wallet at the current m), minimumTtti (base units), minimumMintUsdE8, computedAt (ns) and `tokens`,
  one entry per pay token (icp, ckbtc, ckusdc, ckusdt) with: token; rateUsdE8 and
  rateValidUntil (ns); payAmountPerTtti, conversionCostPerTtti and
  totalPayAmountPerTtti for one whole TTTI-T; minimumPayAmount,
  minimumConversionCost and minimumTotalPayAmount for the minimum mint (token
  base units), and for choice #wallet walletPayAmountPerTtti,
  walletTotalPayAmountPerTtti, walletMinimumPayAmount, walletMinimumTotalPayAmount.
  (The fields without "wallet" are choice #pool.) Every per-token optional is null when the stored rate is absent,
  expired, or its two sources disagree: never a fallback rate. The conversion
  cost fields are always 0 (the reserve is not converted, whatever the token).
  totalPayAmount = payAmount + conversionCost, the same as
  `quoteLiquidityMint`.
- `getMintAmountForPayment(args : { token; payAmount; choice; targetPoolId : ?PoolId })` (query, anonymous allowed;
  payAmount = the total the payer gives, token base units) returns `#ok` with
  token, payAmountGiven, tttiAmount (base units, the largest amount whose total
  fits the payment, rounded down, for the given choice), choice, mShareE6, payAmount (paid for tttiAmount, rounded up
  in favour of the pool), payUsdE8, conversionCost, totalPayAmount (<=
  payAmountGiven), rateUsdE8, rateValidUntil. tttiAmount is bounded by the 1
  TTTI-T cap and what remains to mint. Errors (`#err`, the existing
  LiquidityMintError): rateUnavailable (rate absent or expired),
  rateSourcesDiverge, rateNotFresh { token; detail } (mintLiquidity only: no
  fresh rate just before the mint), belowMinimum (payment under the 0.0001 TTTI-T minimum),
  salesPaused, dexPaused, mintEnded (reserveConversionFailed and
  reserveConversionDeviation remain in the type, never returned).
- `getPayAmountForTtti(args : { token; tttiAmount; choice; targetPoolId : ?PoolId })` (query, anonymous allowed;
  tttiAmount in base units) returns `#ok` with token, tttiAmount, payAmount
  ((10 000 USD + L) x q / 0.99 in the token, rounded up; also choice and mShareE6), payUsdE8, conversionCost,
  totalPayAmount (what the mint charges), rateUsdE8, rateValidUntil. Errors as
  above, plus aboveCap (over 1 TTTI-T or what remains). Both queries read the
  stored rates only and move nothing.
- `mintLiquidity(args : { token; quantity : #baseUnits | #decimal; choice : #pool | #wallet; maxPayAmount;
  targetPoolId : ?PoolId; slippageBps : ?Nat (default 50); deadline : Int ns; recipient : ?Principal })`
  (signed-in, acknowledgements accepted). The caller first calls icrc2_approve
  on the paid token's ledger for `totalPayAmount` + ledger fee with this canister as
  spender. Everything is checked before any funds are taken: rate present and
  valid, minimum, decimals, cap, sales and DEX not paused, acknowledgement,
  maxPayAmount, slippage, deadline and the target pool. Then the payment is
  collected by ICRC-2 transfer_from (memo `TTTI-DD-<n>`, created_at_time) into
  the caller's internal DEX balance (committed, never undone by a later
  failure), then the isolated mint runs (see Atomic mint below): q
  TTTI-T are minted, the pool is balanced and the positions are created: the
  m position (m x q, free, `lockedPositionId`, null when m = 0) and, with
  choice #pool, the free position (`freePositionId`), both belonging to `recipient`
  or the caller. Both are removed at any time with
  `removeLiquidity(positionId)` (no lock since migration 20261227_000000). The reserve part belongs to
  the Guarantee reserve, not to the minter. `choice` is required and decided before
  paying; the same call twice is two mints. Returns `#ok` with
  mintId, paymentBlock, poolId, positionId (the free position, else the locked
  one), lockedPositionId, freePositionId, mShareE6 (m used, read at payment
  time), choice, lockedTokenAmount, lockedTttiAmount, handTttiAmount (TTTI-T left
  in the minter's DEX balance), shares, amounts (guaranteeAmount, reserveToken,
  reserveAmount, conversionCost (0), totalPaid) and prices. A refused core refunds
  the payment and takes nothing.
- Errors (`#err`): anonymousCaller, purchaseInProgress (one purchase in flight
  per principal, shared with the BTC finalization), acknowledgementRequired,
  salesPaused, dexPaused, rateUnavailable, rateSourcesDiverge { token;
  coinbaseUsdE8 : ?Nat; coingeckoUsdE8 : ?Nat; differenceBps : ?Nat;
  maximumBps } (see Balance guard-rails), belowMinimum, tooManyDecimals,
  invalidAmount, aboveCap, poolNotFound, poolRemoved, removalAnnounced,
  invalidTargetPool { poolId; reason } (chosen pool unknown, of another pair, removed or
  removal announced), minimumsNotSet, poolUnavailable, firstDepositBelowMinimum, insufficientBalance,
  insufficientAllowance, maxPayExceeded { payAmount (the total charged, conversion cost
  included, always without conversion cost); maxPayAmount }, reserveConversionFailed { message } and
  reserveConversionDeviation { deviationBps; maximumBps } (kept in the type, never returned), invalidSlippage, slippageExceeded,
  deadlineExpired, ledgerError, depositFailedRefunded { mintId; cause }
  (the isolated mint was refused, nothing was minted and the payment went back
  to the caller), depositFailedRefunding { mintId; cause } (refused; the refund
  withdrawal is not settled yet and is resent by the timer until it settles;
  the mint status follows it), depositFailedRefundFailed { mintId; cause } (refused;
  the refund failed and the payment stays in the caller's internal DEX balance,
  where it can be withdrawn). Never both TTTI-T and the payment. `cause : Text`
  is the real refusal cause, identical to the mint record's `refusalCause`
  (English, at most 300 characters): the concrete check that failed with its
  values (slippage tolerance exceeded with expected and actual amounts, pool
  ratio moved, cap reached, rate missing, expired or sources disagreeing,
  insufficient balance, unknown or removed pool, mint direction with reserves,
  balance-sheet check), or the raw reject text when the trap came from outside
  the mint checks (for example a DEX deposit trap). Show it as is, then the
  fund outcome given by the variant.
- Atomic mint (all or nothing): after the payment is credited, the whole
  synchronous core (mint of TTTI-T, credit, balancing swap, liquidity deposit,
  credit of the Guarantee reserve in the paid token, creator set-aside, fee split and fee credits) runs
  as one isolated self-call of the canister, `liquidityMintCore`, which only the
  canister itself may call (any other caller traps with "Unauthorized: reserved
  to the canister itself"; do not call it). It re-checks everything itself
  (sales and DEX not paused, deadline, the 1 TTTI-T cap, slippage on shares, the
  payer's internal balance, the pool), because other messages may run between
  the payment credit and the call. Every refusal inside is a trap, so the state
  of that message is rolled back as a whole: nothing is minted, no pool, balance,
  reserve or fee changes. The payment is then refunded from the payer's
  internal balance by a DW withdrawal. The cause of the refusal (short text,
  at most 300 characters, from the trap message) is kept in the mint's
  `refusalCause`. The mint record has `refundWithdrawalN : ?Nat` (the DW
  withdrawal of the refund) and `refusalCause : ?Text`, both null for mints
  that were not refused (and null for refused mints recorded before causes
  were kept: the cause was not recorded).
- Locks: one mint in flight per principal (the purchase lock and the DEX lock
  keys of the payer). They are released on every exit and also release
  themselves 10 minutes after they were taken if a cleanup was missed, so a
  missed cleanup never blocks minting.
- Retry safety: the payment and any refund use the DEX retry rules (same memo and
  created_at_time resent identically for 23 h; a Duplicate counts as success), so
  a transfer is never applied twice. Calling `mintLiquidity` again after
  `#err` before payment is safe (nothing taken). After a timeout or reject, read
  `getMyLiquidityMints` before retrying: a second call is a second mint.
- `getMyLiquidityMints()` (signed-in; anonymous gets []) returns the caller's
  mints (as payer or owner), newest first, each with positionId, lockedPositionId, mShareE6, choice, lockedTokenAmount,
  lockedTttiAmount, handTttiAmount (zero and #pool for mints made before PTM-10b), status
  (`#inProgress`, `#completed`, `#refunding` (refused, refund withdrawal in
  progress), `#refunded`, `#refundFailed`), paymentBlock, refundWithdrawalN and
  refusalCause. `#refunding` means the payment is being sent back to the
  payer's wallet as an automatic wallet payout (WP, `refundWithdrawalN`); it
  becomes `#refunded` when it arrives (or with the admin review Arrived). A
  known ledger Err keeps it in progress and the timer retries it. Older
  `#refundFailed` mints are resent automatically once to the payer's wallet
  (status back to `#refunding`).
- Mint history (read-only): `getMyGuarantees()` (signed-in) returns the caller's
  guarantees { mintId, owner, token, amount, createdAt } recorded by mints made
  before the Guarantee reserve. No new guarantee record is written: a mint now
  credits the Guarantee reserve directly (see Guarantee reserve and redemption). A
  record is readable only by its owner and an admin. `listGuarantees(offset,
  limit)` and `listCreatorSetAsides(offset, limit)` are admin only and trap with
  "Unauthorized: only admins can list these records" otherwise. Creator
  amounts are kept in the paid token in the contract's DEX custody (internal
  balance of the canister); the creator split (PTM-4) is not part of this API.
- BTC deposit path: `checkBtcPurchaseDeposit` now continues into the same mint
  with ckBTC: the largest q whose payAmount + ledger fee fits the deposited
  ckBTC (minimum 0.0001 TTTI-T) is minted into a position owned by the
  depositor; the rest is refunded as an excess to the caller's own account. If
  the move of ckBTC into the custody has an unknown outcome it is resent
  identically and, when it arrives, credited to the depositor's DEX balance.
  It uses the same isolated mint and refund (BTC slippage tolerance 100 bps).
  If the isolated mint is refused the ckBTC is refunded from the DEX balance:
  `depositFailedRefunded` -> deposit entry stage `#refunded`; refund still in
  progress -> stage `#error` (kind `#other`, never delivered, never converted
  again) until the withdrawal settles, with the mint status as the outcome;
  `depositFailedRefundFailed` -> stage `#error` kind `#unrecoverable`, the
  ckBTC stays withdrawable in the depositor's DEX balance. In every case the
  entry's `conversionCause` and `errorMessage` start with the mint's recorded
  `cause`, followed by the fund outcome (refunded, refund in progress, refund
  failed). The same applies to ckUSDT, ckUSDC and ckETH Ethereum deposits.
  Refusals before any payment carry their concrete cause, followed by where the
  tokens are (held in the deposit account, or being refunded to the wallet).
- OQL tables `liquidityMint` (with status, refundWithdrawalN and refusalCause) and `guarantee` are scoped to their owner (and
  admin); `creatorSetAside` is admin only.

(Historical, replaced by the liquidity mint above — both calls now return `#replacedByLiquidityMint`.)

## Purchase: `convertDepositWith(token, recipient, payAmount, tttiTarget)` and
## `convertDeposit(recipient, icpAmount)`

`convertDepositWith(token : PayToken, recipient : ?Account, payAmount : Nat,
tttiTarget : ?Nat)` buys TTTI-T with `#icp`, `#ckbtc`, `#ckusdc` or `#ckusdt`;
`payAmount` is in that token's base units. `tttiTarget = null` buys what
`payAmount` pays for. `tttiTarget = ?n` delivers exactly `n` TTTI-T base units:
`payAmount` is then the approved maximum and only the rounded-up cost of `n`
is collected; the conversion's `tttiAmount` is `n`. When that cost exceeds
`payAmount` the call is refused with `#invalidAmount` before any ledger call;
when `n` exceeds `available` it is refused with `#aboveRemaining { token;
maximumTtti = available; maximumPayAmount; requestedTtti = n }` (never cut
down). `convertDeposit(recipient, icpAmount)` is exactly
`convertDepositWith(#icp, recipient, icpAmount, null)`.

1. On the pay token's ledger call `icrc2_approve` with spender
   `{ owner = getCanisterPrincipal(); subaccount = null }` for at least
   `payAmount` + that ledger's fee (10_000 for ICP, ckUSDC, ckUSDT; 10 for
   ckBTC). Clients are expected to set `expires_at` to now + 15 minutes
   (nanoseconds) so an unused approval lapses quickly.
2. Call `convertDepositWith` (or `convertDeposit`) as the signed-in buyer.
   The token is pulled from the caller's default account on that ledger.
3. Refusals before anything is taken (`conversion = null`), in order:
   `#purchaseInProgress` (the same principal already has a purchase in
   flight through either endpoint; one lock covers both; refused
   immediately with no ledger call; the lock is released when the first
   call ends, whatever its outcome), `#anonymousCaller`,
   `#acknowledgementRequired`, `#notConfigured` (no stored legacy treasury
   configuration), `#tokenNotConfigured { token }` (kept in the type; no
  longer returned since DEX lot 4), `#invalidAmount` (0), `#salesPaused`, `#saleComplete`,
   `#receivingWalletNotConfigured { token }` (no receiving wallet for the
   paid token; message "Minting with <SYM> is not available yet: no
   receiving wallet is configured for <SYM>; no <SYM> was taken"); then
   the stored hourly rate of the paid token is read (no price fetch):
   absent or past validUntil + 5 minutes -> `#priceUnavailable { token }`
   before any ledger call. Then the pay ledger's `icrc1_decimals` and
   `icrc1_fee` are read: values different from the table in Units ->
   `#ledgerMismatch { token; expectedDecimals; actualDecimals; expectedFee;
   actualFee }`; an unreachable ledger -> `#ledgerError { token }`. The
   checks above are repeated after that read, then `#belowMinimum {
   minimumTtti; requestedTtti }` and `#aboveRemaining { token; maximumTtti =
   0; maximumPayAmount = 0; requestedTtti }` (everything left is reserved by
   in-flight purchases). A delivery account equal to the fee account or the
   minting account is refused with `#invalidAmount`.
4. Price (with `tttiTarget = null`): TTTI-T = floor(payAmount * usdE8 / (10^decimals * (10_000 +
   feeBps))) base units, with feeBps 100 for ICP, ckBTC, ckETH, ckUSDC and
   ckUSDT (10_100 USD per TTTI-T), capped at
   `available`. The minimum is 0.0001 TTTI-T (10_000 base units), that is
   1.01 USD in every pay token, fee included. A
   buyer may take the whole remainder when it is below the minimum. Only
   the cost of the delivered TTTI-T (rounded up, in pay-token base units)
   is collected; any excess is never pulled.
5. Before the first ledger transfer a purchase trace is written: global
   number `n`, buyer, token, amount, the reserved TTTI-T amount,
   `created_at_time` and memo `TTTI-PC-<n>`. It reserves the TTTI-T (no
   overselling). The token is collected with `icrc2_transfer_from` into the
   canister's own account on that ledger, always with that memo and
   `created_at_time` (the BTC path payment send uses them too). The
   reservation belongs to the trace and is released in one single place,
   when the trace is removed; no trace, nothing released, never twice.
   Purchase recorded: trace removed. Ledger refusals (trace removed) return
   `#approvalMissing { token; allowance }`, `#insufficientBalance { token;
   balance }` or `#ledgerError { token }`, and nothing is taken. Unknown
   outcome (rejected call) or a trap after the debit: the trace becomes a
   payment to refund (collect `#confirmed` with its block, or `#unknown`),
   reservation released, `#Err #ledgerError` with `conversion = null`. A
   trace left by a crash or upgrade is handled the same way by the retry timer.
6. Delivery goes to `recipient`, else the stored delivery address, else
   `{ owner = caller; subaccount = null }`: freshly minted first, from the fee
   account only once minting reached the cap. No TTTI-T fee is charged.
7. Refund: if delivery fails, the record is written as `#refundFailed`
   with a refund attempt (RF, memo `TTTI-RF-<n>`, recorded
   `created_at_time`) of the collected amount minus that ledger's fee to the
   buyer's default account on the same ledger, sent once by the call:
   `#Err` code `#deliveryFailedRefunded` (record `#refunded`) or
   `#deliveryFailedRefundFailed` (record `#refundFailed`, retried by the
   timer, or `#refundReview` for admin review), both with
   `conversion = ?<record>`. BTC path: no automatic refund, the record is
   `#refundReview` with `#deliveryFailedRefundFailed`.
8. Success records a `#completed` conversion and returns `#Ok(Conversion)`.

`PurchaseResult` is `#Ok(Conversion)` or `#Err({ code; message; conversion })`.
`Conversion` is `{ id; depositor; recipient; payToken; payAmount (pay-token
base units collected); feeBps (the fee applied when the purchase was made:
100 for new purchases; earlier ICP records keep their recorded value); icpAmount (e8s collected; equals payAmount for ICP,
0 for ck tokens); tttiAmount; status; timestamp; priceUsdE8 (USD rate of the
paid token at purchase time, USD per whole pay token * 10^8; audit data
only, not the purchase basis); usedFallback (true only on historical
records); minted; fromCollector; forward; message; feeAmount; netAmount;
paymentBlock; mintBlock }`. Purchases never trap; `message` is
user-facing English text.

Exact purchase quantities (Candid `opt nat`, `null` on every record created
before they were kept; never recomputed afterwards):

- `feeAmount`: the 1% sale fee, in pay-token base units,
  `floor(payAmount * feeBps / (10_000 + feeBps))`. Never refundable. It is
  recorded for purchases made before the liquidity mint (see Mint revenue).
- `netAmount`: the net pay-token base units converted, fee excluded;
  `payAmount = netAmount + feeAmount`. The only refundable basis.
- `paymentBlock`: block index on the pay-token ledger of the payment
  collection (`icrc2_transfer_from`, or the BTC deposit subaccount
  transfer to this canister's default ckBTC account).
- `mintBlock`: block index on this TTTI-T ledger of the delivery: the
  `1mint` block, or the fee-collector `1xfer` block when the delivery came
  only from the fee account; `null` when no TTTI-T was delivered.
- The paid-to-received ratio is `payAmount` (or `netAmount`) per
  `tttiAmount`, both in base units.

### Purchase retry safety

Purchases are NOT idempotent: every successful call is a new purchase, up to
the remaining approval. After a timeout or lost response do not blindly
retry; first check `icrc1_balance_of` of the delivery account or recent
`icrc3_get_blocks` entries crediting it. Refusals with `conversion = null`
(including `#purchaseInProgress`, `#acknowledgementRequired`,
`#tokenNotConfigured`, `#ledgerMismatch` and `#priceUnavailable`) took
nothing and are safe to retry once the cause is fixed; retry
`#purchaseInProgress` only after the earlier call has replied.

## Delivery address (optional)

- `setDeliveryAddress(principalText) : DeliveryAddressResult` stores
  `{ owner; subaccount = null }` for the caller, replacing any previous one.
  Error codes: `#anonymousCaller`, `#empty`, `#accountIdentifier` (a 64-hex
  account ID was pasted), `#invalidPrincipal`, `#anonymousPrincipal`.
- `getDeliveryAddress() : ?Account`. `clearDeliveryAddress() : Bool` returns
  true when an address was removed. All three are safe to repeat.

## Receiving accounts (internal mint treasuries, history)

- Since the mint revenue correction, new mints no longer forward to the
  internal mint treasuries (no FW, no SH reserve share): see Mint revenue
  below. The internal accounts of this canister, one per pay token, are
  `{ owner = <this canister>; subaccount = <32 ASCII bytes> }` with
  subaccounts "MINT-TREASURY-ICP-TTTI-T-0000001",
  "MINT-TREASURY-CKBTC-TTTI-T-00001", "MINT-TREASURY-CKUSDC-TTTI-T-0001"
  and "MINT-TREASURY-CKUSDT-TTTI-T-0001" (on each token's own ledger).
  No endpoint withdraws from them; their balances are emptied once by the
  one-time settlement of each token (see Mint revenue).
- Funds already sent to the old external receiving accounts stay where
  they are; nothing is moved back. The old accounts remain readable as
  `legacyExternalAccount` and are no longer settable: `setTreasuryConfig`
  and `setPayTokenAccount` no longer exist.
- `getMintTreasuryAccounts() : [MintTreasuryAccount]` (admin; trap
  `Unauthorized: only admins can manage the treasury`): `{ token; account;
  balance : ?Nat (cached at the last weekly run before the correction, base
  units; null before);
  legacyExternalAccount : ?Account }` in the order #icp, #ckbtc, #ckusdc,
  #ckusdt. Read the live balance with `icrc1_balance_of(account)`.
- `getTreasuryConfig() : ?TreasuryConfig` (admin, same trap): the stored
  legacy configuration. Purchases are refused with `#notConfigured` while
  it is absent.
- `getPublicTreasuryInfo() : ?{ icpAccount; tokenAccounts : [{ token;
  account : ?Account }] }` (public query) still returns the legacy external
  accounts (null when no legacy config); new payments do not go there.
- Earlier purchases (before the mint revenue correction) keep their
  recorded FW forward and ICP reserve share (SH) unchanged; open ones are
  still finished by the retry timer. New mints record `forward =
  #notRequired` and send no SH.
- `forward` is `#notRequired` (zero amount, or a mint made after the
  correction),
  `#pending` (an attempt is open, sent or resent by the 10-minute timer),
  `#forwarded(blockIndex on the pay-token ledger)`, `#needsReview` (unknown
  outcome after 23 h, admin verification required) or `#failed(reason)`
  (legacy records only). A forward or reserve transfer never undoes the
  buyer's credit. Forwards (FW) and ICP reserve shares (SH) follow the
  transfer retry rule below. There is no manual forward endpoint.
- `getConversions() : [Conversion]` (admin): the purchase history.
- `getMyConversions() : [Conversion]` (query, any caller, never traps):
  only the conversions where the caller is the `depositor` or the
  `recipient.owner`, sorted by `id` descending (newest first). An anonymous
  caller gets `[]`. No registration needed. Safe to poll; it changes only
  when a purchase is recorded or its `forward` status is updated.
- `getCanisterPrincipal()` (public): the ICRC-2 spender to approve on every
  pay-token ledger. Read balances directly on each ledger (`icrc1_balance_of`
  query).

## Transfer retry (forwards FW, reserve shares SH, refunds RF, traces PC)

Outgoing ledger transfers go through one shared retry module.

- Before the first await, each attempt is recorded: global number `n`,
  attempt number `m`, `memo`, `created_at_time` and the full request
  (source subaccount, full destination account, amount, fee). Every send
  uses the recorded request unchanged; `created_at_time` is always set.
- Memo: ASCII text `TTTI-<prefix>-<n>` (first attempt) or
  `TTTI-<prefix>-<n>-<m>` (later attempts), at most 32 bytes, never a
  principal. `n` is one global counter shared by all prefixes. Prefixes:
  PC, RF, FW, SH, GR, BR, DD, DW, DQ, DC, DL, OW, SR, MF; PC (purchase
  collect), RF (purchase refund), FW (legacy treasury forward), SH (legacy
  ICP reserve share), DC (history only), DL (LP bonus claim), OW (owner
  send), SR (one-time reserve top-up of the sweep) and MF (mint-fee claim)
  are among the ones in use.
- Outcomes: `Ok` or `#Duplicate` = succeeded, block index recorded. Any other
  ledger `Err` = known failure: a new attempt is allowed. A rejected call or
  trap = unknown outcome; it stays unknown until an `Ok`, a `#Duplicate` or
  the admin verification, even if a resend receives an `Err`.
- For 23 h after its `created_at_time`, a pending or unknown attempt is
  resent identically (same memo, same `created_at_time`, same request), so
  the ledger deduplicates it. After 23 h an unknown outcome becomes
  `#needsReview` ("to review").
- Only a new attempt may change the destination, amount or fee, and it
  always gets a new memo (`m + 1`) and a new `created_at_time`.
- One lock per transfer (type + purchase id), released in a `finally`; a
  transfer already in flight is skipped.
- FW and SH are history: purchases made before the mint revenue correction
  sent them once each; new mints create neither. A 10-minute timer, re-armed
  on every install and upgrade, applies the rule to every remaining
  `#pending` FW/SH (resend, new attempt, or `#needsReview`); funds already
  at old external accounts stay there.
  A zero-amount forward is `#notRequired`.
- Reserve share `transfer` is `#pending`, `#transferred(icpBlockIndex)`,
  `#needsReview` or `#failed(reason)` (legacy only).
- Records from before this rule: old `#pending` -> `#needsReview`; old
  `#failed` carrying a ledger `Err` -> `#pending` with no recorded attempt
  (the timer opens and sends a new attempt); every other old `#failed` ->
  `#needsReview`; a forward whose amount does not cover the ledger fee ->
  `#notRequired`. Balances and blocks are unchanged.
- Refunds (RF, conversion `#refundFailed`): the timer resends a pending RF
  only when the canister's balance on that ledger covers amount plus fee;
  otherwise it waits without sending. `Ok` or `#Duplicate` -> `#refunded`;
  known `Err` -> new attempt; unknown outcome past 23 h -> `#refundReview`.
  Old `#refundFailed` records: with a ledger `Err` they became pending RF
  attempts; all others (including the BTC path, never refunded) became
  `#refundReview`.
- Payments to refund (PC): purchase traces whose collect outcome is unknown
  or confirmed without a recorded purchase. Never sent automatically; the
  admin reviews them.

Admin review endpoints (admin = `#admin` role of the access control):

REVUE-AUTO. Rows of kinds FW, SH, RF, BR, BC, GR, DD, DW, DQ, LQ, WP, DC, DL,
MF, ST, SW, OW and SR that carry a memo, a `created_at_time` and a destination
(all but TTTI-T and legacy rows) are reviewed automatically from the paying
ledger's history; `markTransferArrived` and `markTransferNotArrived` answer
`#err(#automated)` for them. Every 15 minutes, for each such row whose
`created_at_time` is older than 24 h + 10 min (the ledger deduplication
window plus a margin, after which the ledger refuses that transaction for
good), the contract reads the ledger's block count L (`icrc3_get_blocks`, or
`query_blocks` for ICP), requires the official index to have synced at least
L blocks (`status`), then reads the destination account's history
(`get_account_transactions`, newest first) down to blocks older than
`created_at_time` - 10 min. Same memo and `created_at_time` with the same
amount and destination: the kind's arrived rule with that block. Same memo
and time with another amount or destination: anomaly, nothing is done. Not
found with the proof complete: the kind's not-arrived rule (new attempt, new
memo and `created_at_time`). Anything else (index behind, call failed,
unreadable transaction, more than 5 000 transactions to read): wait.
- `listReviewChecks() : [Check]` (admin query): the last check of each row,
  `{ kind; purchaseId; checkedAt; verdict : #arrived(block) | #notArrived |
  #wait(text) | #anomaly(text) | #manual(text); applied : ?ReviewResult }`.
  Transient: recomputed after an upgrade.
- `checkTransferUnderReview(kind, purchaseId) : Result<Check, ReviewError>`
  (admin): runs the same check for one row now; the admin chooses nothing.
  `#notFound` when the row is not under review.
#IR rows are always automatic: while the IR transfer has an unknown outcome,
by the ledger proof above; after it succeeded, funds left on this canister's
ICPSwap balance are withdrawn by each swap's own rule only when no swap of
the pool is in progress, no permanent-liquidity operation runs, and the
pool's `getUserUnusedBalance` covers, per token, the sum needed by every
stuck swap of the pool (otherwise `#anomaly`, nothing moves). New ICPSwap
swaps on that pool answer `#operationInProgress` during the recovery.
- `markRefundedManually` is unchanged (it records a refund made by hand; the
  contract pays nothing).

- `listTransfersToReview() : [TransferReview]` (query; non-admins trap with
  `Unauthorized: only admins can review transfers`). Each row: `{ kind
  (#FW | #SH | #RF | #PC); purchaseId (conversion id; trace number `n` for
  #PC); token; memoText : ?Text; memoHex :
  ?Text (lowercase); createdAtTimeNs : ?nat64 (ns); amount; fee : ?Nat;
  destination : ?Account; sends (number of sends of the attempt);
  lastError : ?Text; block : ?Nat; collect : ?(#confirmed | #unknown) }`.
  Rows: FW/SH `#needsReview`, RF `#refundReview`, every PC payment to
  refund; `block` and `collect` are set only on PC rows. Memo and
  `created_at_time` are null for a legacy
  transfer sent without them. Read-only, safe to poll.
- `markTransferArrived(kind, purchaseId, block) : Result<(), ReviewError>`:
  the admin checked the ledger and the transfer arrived in `block`; the
  status becomes `#forwarded(block)` / `#transferred(block)` / `#refunded`
  (RF). `#PC` returns `#notApplicable`.
- `markTransferNotArrived(kind, purchaseId) : Result<(), ReviewError>`: it
  did not arrive; a new attempt is opened (new memo, new `created_at_time`,
  status `#pending`, RF: `#refundFailed`) and sent by the next timer run,
  not by this call. `#PC`: the payment never happened; it is removed.
- `markRefundedManually(kind, purchaseId, block) : Result<(), ReviewError>`:
  the admin refunded by hand in `block`. RF: record `#refunded` with that
  block; PC: the payment to refund is removed. Both leave the list. FW/SH
  return `#notApplicable`.
- BTC review kinds. `#BR` (id = BR attempt `n`): a BTC refund with an
  unknown outcome after 23 h; Arrived(block) records it refunded, Not
  arrived opens a new attempt (new memo and `created_at_time`) sent by
  the timer. `#BC` (id = trace `n`): a BTC cost send with an unknown
  outcome after 23 h; Arrived(block) confirms the payment to refund with
  that block; Not arrived removes the send and its payment to refund, and
  the deposit is converted again later. `#BM` (id = conversion id): the
  ckBTC cost of a delivery failure, to refund by hand;
  `markRefundedManually(#BM, id, block)` records the block and removes the
  row; Arrived / Not arrived return `#notApplicable`. BR/BC rows carry
  `buyer`, `depositIndex`, `conversionId`, `refundPurpose` (BR) and
  `outcome`; BM rows carry `buyer`, `depositIndex`, `conversionId`. These
  fields are null on FW/SH/RF/PC rows. BC sends are also exposed to OQL as
  the admin-only `btcCostSend` entity.
- DEX lot 4 review kinds (id = the global `n` of the send). `#DC`: a DC
  send recorded before the mint revenue correction (history; no new DC
  sends are created) with an unknown outcome after 23 h; Arrived(block) records it completed;
  Not arrived opens a new attempt to the same destination (new memo and
  `created_at_time`), sent by the 10-minute retry timer. `#DL`: an LP bonus
  claim with an unknown outcome after 23 h; Arrived(block) records it
  claimed; Not arrived closes the claim and returns its amount to the
  owner's claimable bonus. `markRefundedManually` on DC/DL returns
  `#notApplicable`.
- Mint revenue review kinds. `#OW` (id = owner send id): an owner send
  with an unknown outcome after 23 h; Arrived(block) records it `#sent`;
  Not arrived opens a new attempt to the same destination (new memo and
  `created_at_time`), sent by the 10-minute retry timer.
  `#SR` (id = attempt `n`): the one-time sweep reserve top-up; Arrived
  records it and the sweep continues; Not arrived opens a new attempt.
  `#MF` (id = claim `n`): a mint-fee claim; Arrived(block) records it
  claimed; Not arrived closes the claim and returns its amount to the
  owner's claimable mint-fee balance. `#ST` (id = fee move `n`): a move
  into the mint fee account (mint fee or settlement leg) with an unknown
  outcome after 23 h; Arrived(block) records it `#sent` and refreshes the
  settlement; Not arrived opens a new attempt (new memo and
  `created_at_time`) sent by the 10-minute retry timer.
  `markRefundedManually` on OW/SR/MF/ST returns `#notApplicable`.
- `listTransfersToReviewFiltered({ kinds : [TransferKind]; token :
  ?DexToken }) : [TransferReview]` (admin query, same trap): the same rows
  as `listTransfersToReview`, keeping only the listed kinds (empty = every
  kind) and the given token (null = every token). Read-only, safe to poll.
- `ReviewError`: `#notAdmin`, `#notFound` (no such purchase, share or
  payment to refund), `#notApplicable` (action not valid for that kind),
  `#notUnderReview` (the transfer is not under review). All mark calls
  are allowed only on a transfer to review, so a repeated call returns
  `#notUnderReview` and changes nothing. Check the ledger (memo and
  `created_at_time`) before marking: a wrong "Not arrived" sends again.

## Cycles reserve

The 1% fee on every mint follows the creator-fee rule (see Creator fees):
the part received in ICP first fills this reserve, the rest is the creator
share. Earlier ICP purchases (before the liquidity mint) sent a share of their
cost there (history). The
reserve ICP is converted to cycles automatically when the cycles balance
is below 20 T cycles. The one-time treasury sweep tops the reserve up once
to 2 ICP from MINT-TREASURY-ICP (`#SR`). DC sends and weekly treasury ICP
no longer happen (history only). There is no withdrawal from the
reserve: `withdrawReserveExcess` was removed in DEX lot 4; the reserve ICP
is used only for cycles top-ups; the 2 ICP floor stays available for cycles.

- Reserve account (ICP ledger): `{ owner = <this canister>; subaccount =
  "CYCLES-RESERVE-TTTI-T-0000000001" }` (32 ASCII bytes, fixed). Also in
  `getCyclesStatus().reserveAccount` and `getTechnicalDetails()`.
- Constants: floor `RESERVE_FLOOR_E8S` = 200_000_000 e8s (2 ICP); top-up
  threshold 20_000_000_000_000 cycles (20 T); each top-up targets about
  2_000_000_000_000 cycles; minimum top-up 100_000 e8s.
- Automatic top-up: a timer, re-armed on every install and upgrade, runs
  immediately and then every 6 hours (21_600 s). If the cycles balance is
  below the threshold it reads `get_icp_xdr_conversion_rate` from the CMC
  (`rkp4c-7iaaa-aaaaa-aaaca-cai`), computes `icpE8s = 2_000_000_000_000 *
  10_000 * 10^8 / (xdr_permyriad_per_icp * 10^12)` (1 XDR = 10^12 cycles),
  capped at the
  reserve balance minus 10_000 e8s. The top-up may go below the floor
  (`reserveFloorE8s` is kept for display only). It sends
  `icrc1_transfer` from the reserve subaccount to the CMC account `{ owner =
  CMC; subaccount = [principal length, principal bytes, zero padding] }` of
  this canister, with memo `TPUP` = 1347768404 as 8 little-endian bytes and
  `created_at_time` set. The block index is stored (status `#transferred`)
  BEFORE `notify_top_up { block_index; canister_id = this canister }`.
- Notify outcome: `#Ok cycles` -> `#notified { cycles }`. `#Processing`, a
  CMC `#Other` error or a failed call keep `#transferred` with `lastError`;
  the next run retries notify with the same block index and never makes a
  second transfer while one awaits notification. `#Refunded`,
  `#InvalidTransaction` or `#TransactionTooOld` -> `#failed(reason)`, after
  which a later run may make a new transfer. The timer never traps.
- Stored attempt (shared retry rule): the top-up transfer is recorded in
  stable state before the first await (amount, TPUP memo, fixed
  `created_at_time`, full request) and survives upgrades. A rejected or
  trapped send is an unknown outcome: the same request is resent unchanged
  for 23 h (`#Duplicate` counts as arrived), then the attempt needs admin
  review and is no longer resent. A known ledger Err allows a new attempt.
  Once the block is known, `notify_top_up` is retried with that block and
  no second transfer is made.
- `getCyclesStatus() : CyclesStatus` (public query): `{ cyclesBalance;
  topUpThreshold; reserveAccount; reserveBalanceE8s; reserveFloorE8s;
  lastTopUp : ?{ timestamp; icpE8s; blockIndex; status
  (#transferred | #notified { cycles } | #failed : Text); lastError };
  withdrawals : [{ timestamp; amountE8s; blockIndex }];
  pendingFeeShareE8s : Nat; coverage : ?ReserveCoverage }`.
  `pendingFeeShareE8s` = ICP e8s of the 1 % mint fees (and former buyback fees) recorded
  for the reserve and not yet received by the reserve account (waiting or
  being sent). `coverage` = `{ dailyConsumptionCycles; monthlyConsumptionCycles;
  totalCycles; monthsCoveredX100; yearTargetCycles; yearTargetE8s : ?Nat;
  fillBps; rateKnown }`, or null while no consumption can be measured.
  `monthsCoveredX100` is the coverage in months times 100 (1250 = 12.5
  months; month = 30 days) and `fillBps` = totalCycles / one-year target
  in basis points, capped at 10_000. `withdrawals` is
  the history of withdrawals made before DEX lot 4; no new entry is added.
  `reserveBalanceE8s`
  is a cache refreshed from the ICP ledger by the timer and after each
  reserve movement; read `icrc1_balance_of(reserveAccount)` on the ICP ledger
  for the live value. Timestamps are nanoseconds (Candid `int`), ICP in
  e8s, cycles as plain Nat.
- Polling: the cycles status changes at most every 6 hours (plus purchases
  and DC sends); polling `getCyclesStatus` more than once a minute gains
  nothing.

## Canister info

- The canister reads its own `canister_info` from the management canister
  right after every install and upgrade, then once a day (86_400 s), and
  caches the result. `getTechnicalDetails` serves the cache (no call):
  `controllers : ?vec principal` and `moduleHash : ?text` (lowercase hex
  SHA-256 of the installed Wasm module), both null until the first
  successful read; `canisterInfoFetchedAt : ?int` (ns) of the last success.
  A failed read keeps the previous values.
- `legacyBlockBoundary : nat`: blocks with index below it come from earlier
  test versions of the contract and use 4 decimals; the earliest record
  amounts without accounts. Same value as `getLegacyBlockInfo().boundaryIndex`.
- Polling: these values change only on upgrade or controller change; reading
  them more than once an hour gains nothing.

## Native BTC deposits (ckBTC minter)

Two flows use the ckBTC minter `mqygn-kiaaa-aaaar-qaadq-cai` and the ckBTC
ledger `mxzaz-hqaaa-aaaar-qaada-cai`. BTC and ckBTC amounts are satoshis
(8 decimals); TTTI-T amounts are base units (e8). Timestamps are ns.

- Purchase (BTC -> ckBTC -> TTTI-T): `getBtcPurchaseAddress() :
  BtcDepositResult` (signed caller with accepted wallet terms)
  returns tracking whose `btcAddress` is the minter address for owner = this
  canister and a 32-byte subaccount derived from the caller principal
  ([0xBD, principal length, principal bytes, zero padding]); it is stable
  per buyer and differs from the fee collector and cycles reserve accounts.
  `checkBtcPurchaseDeposit()` calls the minter `update_balance` for that
  subaccount, then converts each minted entry for its own amount
  (`ckbtcPendingSats`, else its `ckbtcMintedSats`; capped by the
  subaccount balance), oldest first, one at a time, into TTTI-T at the
  stored hourly BTC
  rate with the 1% fee, under the ckBTC purchase rules (minimum, remaining
  supply, sales paused, treasury configured). TTTI-T goes to the caller's
  current delivery address (else the caller's own account). The ckBTC cost
  moves from the subaccount to this canister's default ckBTC account (then
  routed as Mint revenue); ckBTC beyond the
  remaining supply is refunded to the caller's own ckBTC account minus the
  10 sat ledger fee. A Conversion is recorded as for other purchases.
- Wallet (BTC -> ckBTC only): `getBtcWalletAddress()` returns the minter
  address for owner = caller, no subaccount. `checkBtcWalletDeposit()` calls
  `update_balance` for the caller; ckBTC is minted directly to the caller's
  own account. No TTTI-T and no app fee.
- Wallet path for a given owner (for Plug, OISY or NFID principals known to
  the frontend): `getBtcWalletAddressFor(owner : Principal) :
  BtcDepositResult`, `checkBtcWalletDepositFor(owner : Principal) :
  BtcDepositResult` and `getBtcWalletDepositsFor(owner : Principal) :
  ?DepositTracking` (query). They act exactly like `getBtcWalletAddress`,
  `checkBtcWalletDeposit` and the `wallet` field of `getMyBtcDeposits` called
  by `owner`: same minter account (owner = `owner`, no subaccount), same
  stored tracking and same Bitcoin address as `owner`'s own wallet path.
  No signature is needed: ckBTC is minted only to `owner`'s own account, so a
  caller can only trigger a conversion that credits `owner`. They never read
  or create purchase-path data. `owner` equal to the anonymous principal or
  to this canister is refused with `#Err` code `#anonymousCaller` (message
  "The anonymous principal and this canister cannot own a Bitcoin wallet
  deposit address"); the query returns null for them and for an owner
  without a stored wallet tracking. Trackings created this way are
  watched by the background timer like any other. The BTC purchase path
  (`getBtcPurchaseAddress`, `checkBtcPurchaseDeposit`) stays caller-signed
  and requires the caller's accepted wallet terms.
- Stable address: exactly one Bitcoin address per principal per flow,
  derived deterministically by the minter. The address endpoints
  (`getBtcPurchaseAddress`, `getBtcWalletAddress`, `getBtcWalletAddressFor`)
  return it without storing anything: with a stored tracking they return
  it; otherwise they ask the minter and return an unsaved tracking
  (`stage = #addressShown`, `deposits = []`, `lastCheckedAt = null`). The
  address is never rotated, before or after its deposits are spent, and
  can be reused for any number of deposits.
- Tracking creation: a tracking is stored only when a check
  (`checkBtcPurchaseDeposit`, `checkBtcWalletDeposit`,
  `checkBtcWalletDepositFor`) detects a deposit (`update_balance` returns
  UTXO statuses, or `NoNewUtxos` with pending UTXOs or current
  confirmations). Without a stored tracking the check derives the address
  (purchase: accepted wallet terms required), calls `update_balance` and, when
  nothing is detected, stores nothing and returns "no deposit yet":
  `#Ok` with an unsaved tracking (`stage = #addressShown`, `deposits = []`,
  `lastCheckedAt` set). Later checks update the stored tracking. The
  lot 7 upgrade removed every stored tracking without a deposit.
- `getMyBtcDeposits() : { purchase : ?DepositTracking; wallet : ?DepositTracking }`
  (query) returns only the caller's stored trackings (null until a check
  detected a deposit).
- `getBtcDepositInfo()` (public query): minter id, ckBTC ledger id,
  `minConfirmations`, `depositMinSats`, `checkFeeSats`, `purchaseFeeBps`
  (100), `suggestedPollSeconds` (60), `infoFetchedAt` (null = defaults
  6 / 10_000 / 100 until `get_minter_info` is first read; the deposit checks
  read it only when the cached copy is absent or older than 1 hour
  (`MINTER_INFO_TTL_NS` = 1 h), for both the ckBTC minter and the ckETH minter).
- `DepositTracking`: `{ kind (#purchase | #wallet); btcAddress; stage;
  deposits : [DepositEntry]; createdAt; lastCheckedAt; errorKind;
  errorMessage }`. `stage` is the newest entry's stage, or `#addressShown`
  when no deposit was seen. `errorKind` / `errorMessage` describe the last
  check (for example the minter unreachable) and are cleared by the next
  successful check.
- `deposits` is newest first. Each `DepositEntry` is one Bitcoin transfer
  (transaction) to the address: `{ index; stage; btcDetectedSats; ckbtcMintedSats (after the
  minter check fee); ckbtcPendingSats (purchase: this entry's ckBTC still in the
  subaccount); tttiDelivered; refundedSats; conversionId; btcTxids;
  ckbtcMintBlockIndex; detectedAt; updatedAt; errorKind; errorMessage;
  btcRefund; costToRefund; conversionCause : ?Text; causePermanent : Bool }`.
  `conversionCause` is the real cause text of the last failed or skipped
  ckBTC -> TTTI-T conversion (null = none recorded, cleared on success).
  `causePermanent` = true when the cause cannot fix itself (mint ended,
  cap reached, amount invalid or below the minimum, acknowledgements
  missing): the 10-minute timer then stops retrying that entry, and it
  appears in the admin "To review" list (`listTransfersToReview`, kind
  `#PC`, `lastError` = the cause) until an admin finishes or refunds it.
  Transient causes (rate unavailable or unconfirmed, sales or DEX paused,
  pool unavailable, purchase in progress, ledger error) keep retrying with
  the cause recorded.
  `index` is 0-based and increases per address (the oldest entry is 0).
  UTXOs are attributed to entries by Bitcoin txid: a UTXO of a new
  transaction always opens a new entry, even while an earlier entry is
  confirming, minted or in error, and it confirms, mints and converts
  independently of the others. Final entries: purchase `#delivered`,
  `#refunded` or `#error`; wallet `#minted` or `#error`. Trackings created
  before entries existed carry their earlier content as entry 0.
- `btcTxids : [Text]` (per entry): Bitcoin transaction ids of that
  deposit's UTXOs reported by the minter (`update_balance` results and
  pending UTXOs), lowercase hex in standard display order (the minter
  outpoint txid bytes reversed), usable directly in Bitcoin explorers;
  added as soon as the deposit is seen, deduplicated, in detection order.
- `ckbtcMintBlockIndex : ?Nat` (per entry): ckBTC ledger
  (`mxzaz-hqaaa-aaaar-qaada-cai`) block index of that deposit's latest mint
  (`#Minted` `block_index`); null until a mint is reported.
- Stages (per entry): `#depositDetected` -> `#confirming { current;
  required }` -> `#minted` (wallet: final) -> `#delivered` or `#refunded`
  (purchase). `#pendingRate`: ckBTC is in the subaccount but no valid hourly
  BTC rate exists; nothing is transferred and no fallback rate is used.
  `#error` with `errorKind` `#valueTooSmall` or `#tainted` (no ckBTC
  minted), or `#unrecoverable` (purchase: the full refund is not confirmed,
  or delivery failed after the ckBTC cost was sent; `ckbtcPendingSats` is
  the ckBTC still held); older records may show `#other` with the same
  meaning. Refund failure on a delivered purchase: stage `#delivered`,
  `errorKind` `#refundFailed`, `errorMessage` the reason and
  `ckbtcPendingSats` the ckBTC still held on that entry.
- BTC refunds (BR) go through the shared retry rule (see Transfer retry):
  R1 the excess after a purchase, R2 the full refund (`#saleComplete`,
  `#belowMinimum`), and the excess of a delivery failure. The attempt
  (memo `TTTI-BR-<n>-<m>`, `created_at_time`, full request) is stored on
  the deposit entry before the send. Destination: the default ckBTC
  account of the principal who created the tracking; amount = held - 10
  sat fee; 10 sat or less is never refunded; a send happens only when the
  deposit subaccount balance covers amount plus fee. `checkBtcPurchaseDeposit`
  and the 600 s timer resend the same request for 23 h (also while sales
  are paused), then the refund is listed to review. Success: R2 sets
  `#refunded`; the excess clears `errorKind`/`ckbtcPendingSats`.
- Entries from before this rule (no `created_at_time`): a failure that
  is a ledger `Err` gets a new BR attempt; a reject, trap or ambiguous
  message (e.g. `could not be reached`) is an unknown outcome listed to
  review without a resend. A legacy delivery failure's excess gets a new
  attempt; its ckBTC cost becomes a BM cost to refund by hand.
- BTC cost send (BC): the purchase cost moves to this canister's default ckBTC account with
  memo `TTTI-PC-<n>` and its `created_at_time`, stored in the retry state.
  `Ok`/`#Duplicate` -> purchase recorded; ledger `Err` -> nothing taken,
  trace closed; unknown -> payment to refund (PC, unknown) and the 600 s
  timer resends the identical request for 23 h; on success the payment is
  confirmed with its block; after 23 h it is listed to review (BC). The
  entry is not converted again while its BC send is unsettled.
  `#addressShown` appears only at tracking level; tracking-level
  `errorKind` may be `#minterUnavailable` or `#other`.
- Errors (`#Err { code; message }`): `#anonymousCaller`,
  `#acknowledgementRequired`, `#purchaseInProgress` (one purchase per
  principal, shared with `convertDeposit*` and the background timer),
  `#minterUnavailable` (minter unreachable and no further stage reached).
  `#noAddressYet` is returned only by `convertMyHeldBtc` (no tracked deposit).
- Background watch: runs in the start-up pass after every install and
  upgrade, then in the merged 10-minute pass. Each tick watches only stored
  trackings (all
  have at least one deposit): it calls the minter `update_balance` for
  purchase trackings first, then wallet trackings, each group from the
  most recently active (latest deposit `updatedAt` / `detectedAt` or
  `lastCheckedAt`) to the least; purchase ckBTC is then converted into
  TTTI-T exactly as by `checkBtcPurchaseDeposit`, and `#pendingRate` is
  finalized once a valid rate exists. Trackings checked in the last 5
  minutes are skipped, at most 25 minter calls are made per tick, and a
  principal with a purchase in progress is skipped. A first deposit to an
  address without a stored tracking is detected only by a check call; a
  later deposit may appear up to about 10 minutes (longer with many
  trackings) after its confirmations without any client call.
- Polling: BTC needs about 6 confirmations (about one hour). While the
  widget is open, call the check endpoint every `suggestedPollSeconds` (60 s)
  at most until a deposit is detected; after that, the check endpoint or
  `getMyBtcDeposits` / `getBtcWalletDepositsFor` (queries) with the timer
  progressing the
  deposit. An entry is done once final (see above); the address stays in
  use, so keep watching it (the timer does) for a new transfer, which
  appears as a new entry.
- Retry safety: all check calls (including `checkBtcWalletDepositFor`) are
  idempotent and safe to repeat; repeated or concurrent calls (yours, other
  callers' for the same owner and the timer's) never mint or deliver twice
  for the same UTXO or ckBTC: the minter answers a concurrent
  `update_balance` for the same account with `AlreadyProcessing`, which
  leaves the tracking unchanged. `#purchaseInProgress` means the
  timer or another call is finishing that purchase; retry a few seconds
  later. The address endpoints are safe to repeat and return the same
  address.
- Retry and lock behaviour: the per-principal purchase lock is shared by
  `checkBtcPurchaseDeposit`, the timer, `mintLiquidity` and the admin
  recovery. Every lock is stamped when taken and expires by itself after
  10 minutes; a lock found without a stamp is stamped at once so it
  expires instead of blocking retries forever. In the timer, an error for
  one buyer is recorded on that buyer's newest entry (`conversionCause`)
  and never stops the tick for the other buyers.

## Automatic refund and `convertMyHeldBtc` (BTC -> ckBTC -> TTTI-T)

A purchase deposit never stays held in the contract subaccount for good:
every minted entry ends `#delivered` (TTTI-T) or `#refunded` (ckBTC sent to
the buyer's own default account `{ owner = buyer; subaccount = null }`,
minus the 10 sat ledger fee; a remainder of 10 sat or less is ignored). No
admin action is needed in the normal path.

- Permanent cause (mint ended, amount below the minimum or above the cap,
  sales paused, DEX paused, pool unavailable, acknowledgements missing, any
  other non-temporary refusal): the conversion refunds the full held
  amount at once through the BR mechanism (memo `TTTI-BR-<n>-<index>`,
  `created_at_time`, same request resent identically for 23 hours, then
  `To review`). Entry: `stage = #error`, `btcRefund` set, `conversionCause`
  = the real cause, `ckbtcPendingSats` = refunded debit; `#refunded` once the
  ledger confirms. A deposit refund is sent even while sales are paused.
- Temporary cause (no fresh rate, two rate sources disagree, purchase in
  progress, ledger error): the entry stays `#minted` or `#pendingRate` with
  `ckbtcPendingSats` = the held amount and is retried every 10 minutes by
  the timer. When the cause lasts more than 24 hours after the deposit was
  first detected (`detectedAt`), it is refunded like a permanent one.
- Deposits already held with a recorded cause are picked up by the same
  timer: the real ledger balance of the subaccount is read first; the
  timer does not convert, it only refunds under the rules above.
  No balance or block is ever rewritten.
- `convertMyHeldBtc(params : DepositMintParams) : BtcDepositResult` (update
  call, signed caller only): acts only on the caller's own purchase
  tracking, under the purchase lock, without calling the minter. It is the
  only way to mint TTTI-T from held ckBTC. `DepositMintParams` has five
  required fields, the same choices as `mintLiquidity`:
  `targetPoolId : Nat` (the pool you choose; an unknown pool, a pool of
  another pair, a removed pool or a pool with an announced removal gives
  the invalid target pool cause, never a silent fallback to the
  recommendation), `choice : RemainderChoice` (`#pool` = A, the remainder is
  pooled without lock; `#wallet` = B, the remainder stays in your wallet),
  `slippageBps : Nat` (tolerance on the balancing swap and the deposit
  ratio; above 10000 is refused), `maxPayAmount : Nat` (payment cap in ckBTC
  base units, conversion cost included; a higher total payment is refused)
  and `deadline : Int` (nanoseconds since the epoch, supplied by the caller,
  normally now + 5 minutes; checked before anything moves and again by the
  isolated mint core).
  The conversion mints for the largest amount that fits the held ckBTC under
  your choice, with the isolated mint core (any failure rolls back, nothing
  is minted). When a rule refuses (price outside tolerance, cap exceeded,
  deadline passed, invalid pool, mint ceiling), nothing is taken: the ckBTC
  stays held and the cause is written to `conversionCause` (read it in
  `deposits[].conversionCause` and `errorMessage`); call again with new
  parameters, no admin needed. Refusals caused by your own parameters are
  temporary: the ckBTC is refunded to your wallet only after 24 hours from
  the first detection. A permanent system cause opens the automatic refund.
  If the isolated core refuses after the payment moved, the payment is
  returned through the existing refund path (mint status in
  `getMyLiquidityMints`). Returns `#Ok(tracking)` (read `deposits[].stage`,
  `ckbtcPendingSats`, `conversionCause`, `btcRefund`),
  `#Err(#anonymousCaller)` for the anonymous principal,
  `#Err(#noAddressYet)` without any tracked deposit, or
  `#Err(#purchaseInProgress)` when the lock is held (retry in a few
  seconds). Safe to repeat: a delivered or already refunding entry is never
  converted or refunded twice. The amount held for the button is the sum of
  `ckbtcPendingSats` of entries in stage `#minted` or `#pendingRate`.
- The timer, the background deposit check (`checkBtcPurchaseDeposit`) and
  the admin finish pass no user parameters: they mint nothing. The ckBTC
  stays held and mintable by you with `convertMyHeldBtc`; only the refund
  rules above (permanent cause recorded earlier, or 24 hours) can return it
  to your wallet.

## Admin recovery of a stuck ckBTC -> TTTI-T mint

Both endpoints are admin only: an anonymous or non-admin caller traps with
`Unauthorized: only admins can ...`. `input` is either the buyer principal
text or the 64-hex-character deposit subaccount of the contract (byte 0xbd,
a length byte, the principal bytes, zero padding to 32 bytes); both give the
same buyer. An invalid input traps in `diagnoseBtcMint` and returns
`#refused(message)` in `finishBtcMint`, with a plain English message.

- `diagnoseBtcMint(input : Text) : BtcMintDiagnosis` (update call, because
  it reads the real ckBTC ledger balance of the deposit subaccount; it
  changes no state and is safe to repeat). Fields: `buyer`,
  `depositSubaccountHex`, `trackingStage`, `lastErrorKind`, `lastErrorText`,
  `conversionCause`, `causePermanent`, `pendingCkbtcSats`,
  `subaccountBalanceSats`, `purchaseLockHeld`, `costAttemptOpen`,
  `mintableRemaining` (TTTI-T base units), `minimumMint` (10_000 base
  units), `salesPaused`, `dexPaused`, `validRateAvailable`, `verdictCode`,
  `verdictText` and `recommendedAction` (`#finishMint | #refund | #none`).
  It looks at the newest entry that still has ckBTC to convert, else the
  newest entry. Verdict codes: `noDeposit`, `waitingForBtc`,
  `alreadyDone`, `terminalStage`, `balanceAtFee` (balance at or below the
  10 sat fee), `balanceUnreadable`, `mintEnded` (remaining supply below the
  minimum mint; refund), `capReached` (sellable supply below the minimum;
  refund), `salesPaused`, `dexPaused`, `noRate`, `rateSourcesDiverge`,
  `acknowledgementRequired`, `costOpen` (an unsettled ckBTC cost or refund
  send), `lockHeld`, `lockUnstamped`, `lockExpired` (stale lock, no purchase
  running; finishMint), `previousCause` (an earlier attempt recorded a
  cause and nothing blocks now; finishMint) and `ok` (nothing blocking;
  finishMint).
- `finishBtcMint(input : Text, refund : Bool) : FinishMintResult` with
  `#minted { tttiOut; conversionId } | #alreadyDone Text | #refundOpened
  { refundSats } | #refused Text`. With `refund = false` it checks
  everything without any external call (mint ended, cap, sales and DEX
  pause, rate and its two-source confirmation, acknowledgements, open cost
  attempt, lock); a failed check returns `#refused` with the exact reason
  and records it as `conversionCause` on the entry. A lock without stamp or
  past its 10-minute expiry is released only when no purchase is actually
  running (no open cost attempt, no DEX lock). It then runs the same
  finalize and mint path as the automatic conversion under the normal rate,
  minimum, cap and pool rules; ignoring the timer's "permanent cause" stop.
  If nothing is left to convert it answers `#alreadyDone` and mints nothing
  (no duplicate mint). With `refund = true` (explicit confirmation) and a
  permanent cause (recorded, or found live: mint ended, cap reached,
  acknowledgements missing) it opens the full ckBTC refund to the buyer
  principal (balance minus the 10 sat fee) through the existing BR refund
  mechanism and returns `#refundOpened`; a second call finds the refund
  and returns `#alreadyDone`, so a refund is never sent twice. Both modes
  are safe to repeat. They never change `sale.reserved`, balances or blocks.
  `refund = false` only records the cause; the timer then converts the
  ckBTC or refunds it to the buyer's wallet on its next pass.

- Identity gotcha: the address is derived from the caller principal. The
  draft and live domains of the app give different Internet Identity
  principals, hence different trackings and different Bitcoin addresses;
  a deposit sent to one domain's address is visible only when signed in on
  that domain. The same applies to Internet Identity versus Plug.

## Address book

Private list of saved recipients, one list per caller principal. It only
stores contacts; it sends nothing and holds no tokens.

- Types: `Contact = { id : Nat; nickname : Text; principal : Principal;
  memo : ?Blob; createdAt : Int; updatedAt : Int }`,
  `ContactInput = { nickname : Text; principal : Principal; memo : ?Blob }`.
  Timestamps are nanoseconds since the Unix epoch. `memo` is raw bytes (at
  most 32), meant as the default ICRC-1 `memo` of a transfer to the contact.
- `listMyContacts() : Result<[Contact], AddressBookError>` (query): the
  caller's contacts sorted by nickname (case-insensitive).
- `addContact(input) : Result<Contact, AddressBookError>`: creates a contact
  with `createdAt = updatedAt = now`.
- `updateContact(id, input) : Result<Contact, AddressBookError>`: replaces
  nickname, principal and memo; keeps `createdAt`, sets `updatedAt = now`.
- `deleteContact(id) : Result<(), AddressBookError>`.
- Authentication: a signed (non-anonymous) caller, Internet Identity or
  Plug. Anonymous callers get `#err(#anonymous)` on all four methods. No
  registration is needed.
- Authorization: the owner is always the caller principal; no argument
  selects another owner. A contact id of another principal returns
  `#err(#notFound)`.
- Validation (add and update): the nickname is trimmed, must be non-empty
  (`#invalidInput(#nicknameEmpty)`), at most 64 characters
  (`#invalidInput(#nicknameTooLong { maxChars = 64 })`) and unique per owner
  ignoring case (`#duplicateNickname`; on update the edited contact is
  excluded). A memo over 32 bytes gives `#invalidInput(#memoTooLong
  { maxBytes = 32 })`. The principal must not be anonymous, the caller or
  the TTTI-T minting account (this canister):
  `#invalidInput(#principalNotAllowed)`.
- Limit: 200 contacts per owner; `addContact` beyond it gives
  `#err(#limitReached { max = 200 })`.
- Retry safety: `addContact` is not idempotent; a retry after an unknown
  outcome may return `#duplicateNickname` because the first call succeeded.
  Re-read with `listMyContacts`. `updateContact` with the same input is safe
  to repeat. `deleteContact` is destructive; a repeat returns `#notFound`.
- ICRC-2 approvals: this canister does not create, store or revoke
  approvals for contacts. The user sends `icrc2_approve` directly to each
  token ledger (ICP, ckBTC, ckETH, ckUSDC, ckUSDT, TTTI-T) with the contact as
  spender. An approval lets the spender move up to the approved amount from
  the user's account until it expires or is replaced by an approval of 0.

## Guarantee reserve and redemption

Guarantee reserve: 10 000 USD per TTTI-T minted is held, calculated in USD at the
oracle rates, in the token the minter paid in (ICP, ckBTC, ckETH, ckUSDC or ckUSDT)
in the dedicated internal reserve accounts of the contract (one per token, in
the common custody). Every liquidity mint and every auction settlement pays
10 000 USD x q into it in the paid token, as is, with no conversion (see
Liquidity mint and Auctions). Guarantees already converted to ckUSDC stay as
they are; any ICP or ckBTC in the accounts counts in the reserve.
The reserve is common and public: it is not tied to a person. Any holder of
TTTI-T, minter or not, redeems TTTI-T against it. Each TTTI-T is redeemable at
up to 10 000 USD; a redemption has no protocol fee, ledger fees deducted from
the amount paid out. The guarantee records of mints
made before the Guarantee reserve stay readable as history only (see Liquidity
mint); nothing is written to them any more and no balance or block is rewritten.

Redeeming x TTTI-T: the TTTI-T ledger fee of the pull is taken from x, so
x' = x - fee reaches the contract and is the payout base. The gross payout,
in the reserve tokens, is the lower of:
- parity: 10 000 USD x x'; and
- reserve share: (reserve USD / circulation outside the contract) x x'.
So the gross payout is min(10 000 USD x x', reserve / circulation outside the
contract x x'). Circulation outside the contract = TTTI-T total supply minus the balance of
the contract's returned-TTTI-T account (the TTTI-T already returned). The payout
is split pro rata over the reserve tokens in proportion to the reserve
composition, valued at the rates read just before the redemption (the preview,
  a query, uses the stored rates). No protocol fee, ledger fees
deducted from the amount paid out: each token part is debited gross from the
reserve and the holder receives it minus that token's ledger fee. A part at or
below its ledger fee is not paid and stays in the reserve (`leftAside`). The
creator share and the contract surplus never pay redemption ledger fees.
A redemption is refused only when x exceeds the circulation outside the
contract (`#amountExceedsCirculation`), apart from the technical refusals below.
While the reserve is at least 10 000 USD x circulation the payout is the parity
amount; when the reserve is short (shortfall > 0) every holder shares the
shortfall in proportion and the payout is the reserve share. Nothing in this
API promises a value.

Wallet terms: `redeemGuarantee` requires the caller's stored acceptance of the
wallet terms (a record of any version, see Purchase acknowledgement). Otherwise it
returns `#err #acknowledgementRequired` before any lock, transfer or ledger
call. `quoteGuaranteeRedeem` is not gated.

The holder's balance decreases by x: x - fee TTTI-T (the TTTI-T ledger fee of
the pull taken from x) move to a dedicated
contract-held account on the TTTI-T ledger, `{ owner = this canister;
subaccount = "RETURNED-TTTI-T-OUT-OF-CIRC-0001" (32 bytes) }`, distinct from
the minting account and the fee collector, and are not counted as available
to mint. They stay out of circulation until the auctions. Nothing is burned
and the total supply is unchanged.

- Units: TTTI-T 8 decimals; token amounts in base units of each token (ICP,
  ckBTC 8 decimals; ckUSDC, ckUSDT 6); USD values are USD e8 (1 USD =
  100_000_000); rates are USD e8 per whole token; timestamps are nanoseconds
  (Int); ids and amounts are Nat. A value without a usable stored rate is null
  or 0 in the views, never invented.
- Authentication: `getReserveView`, `getReserveCoverage`, `quoteGuaranteeRedeem` and
  `getGuaranteeAccounts` are public (anonymous allowed). `redeemGuarantee` and
  `listMyRedemptions` require a signed (non-anonymous) caller (`#anonymous`
  otherwise) and act on the caller's own account only. Use the principal
  derived against the app's Internet Identity derivation origin (see above).
  `convertLegacyGuarantees` is admin only and converts nothing any more.

Endpoints:
- `getReserveView() : ReserveView` (public query): `perToken` (for #icp, #ckbtc,
  #ckusdc and #ckusdt: `balance` of the reserve account in base units,
  `rateUsdE8 : ?Nat` null when absent or expired, `valueUsdE8`, the balance in
  USD at that rate), `reserveUsdE8` (sum of the values, in USD),
  `circulationOutside` (TTTI-T base units), `reservePerTtti : ?Nat` (USD e8 per
  whole TTTI-T, null when the circulation is zero), `requiredUsdE8` (10 000 USD
  x circulation), `invariantHolds` (reserveUsdE8 >= requiredUsdE8),
  `shortfallUsdE8` (requiredUsdE8 - reserveUsdE8, 0 when none) and
  `legacyPending` (always empty: ICP and ckBTC are counted in `perToken`).
- `getReserveGap() : ReserveGapView` (admin only; a non-admin caller traps
  with `Unauthorized: admin only`): the current Guarantee reserve gap,
  informational only. `{ reserveUsdE8; requiredUsdE8; shortfallUsdE8;
  circulationOutside }`. A gap never pauses the DEX nor refuses the mint:
  the mint credits the reserve.
- `getReserveFillAmounts() : ReserveFillView` (admin only, query; a non-admin
  caller traps with `Unauthorized: admin only`). Read-only, from the stored
  rates; no external call, nothing changes. `{ shortfallUsdE8; reserveUsdE8;
  requiredUsdE8; lines }`, USD values in USD e8 (1 USD = 100 000 000).
  `lines` has one `ReserveFillLine` per reserve token, in the order #icp,
  #ckbtc, #ckusdc, #ckusdt, #cketh: `{ token; decimals; rateUsdE8 : ?Nat;
  amount : ?Nat; valueUsdE8 : ?Nat; ledgerFee; approveAmount : ?Nat }`.
  `amount` is the token amount in base units that ALONE covers the whole
  shortfall at the current usable stored rate (USD e8 per whole token),
  rounded up: ceil(shortfallUsdE8 x 10^decimals / rateUsdE8); `valueUsdE8` is
  that amount at the same rate (>= shortfallUsdE8 because of the rounding).
  The lines are alternatives, not a split: filling with one token is enough.
  When the token's rate is absent or expired, `rateUsdE8`, `amount`,
  `valueUsdE8` and `approveAmount` are null (no fallback rate). When the
  shortfall is zero (reserve covered), `amount`, `valueUsdE8` and
  `approveAmount` are 0. `ledgerFee` is the token ledger fee and
  `approveAmount` = `amount` + `ledgerFee`. Rates change hourly and the
  circulation changes with mints and redemptions, so re-read just before
  filling.
- One-gesture fill flow (admin): (1) call `getReserveFillAmounts` and pick a
  token whose `amount` is non-null and > 0; (2) call `icrc2_approve` on that
  token's ledger with this canister as spender, amount >= `approveAmount`
  (`amount` + ledger fee), with an `expires_at`; (3) call
  `topUpGuaranteeReserve(token, amount)` with the same `amount`. On `#ok` the
  Guarantee reserve of that token is credited by `amount`; re-read
  `getReserveGap` or `getReserveFillAmounts` to confirm the shortfall is 0.
- Average entry rates: for each reserve token (ICP, ckBTC, ckETH, ckUSDC,
  ckUSDT) the contract stores one average entry rate (USD e8 per whole
  token) of the units held, with no per-entry register. On every inflow
  (mint: the mint rate; auction settlement: the closing rate that converted
  10 000 USD x q; admin top-up: the current usable rate) new average =
  (held units x average + incoming units x entry rate) / (held units +
  incoming units). Units paid out by a redemption leave the held units and
  do not change the average. Starting averages were seeded once from past
  mints and settled auction winners (weighted by reserve units; past
  top-ups count at that average); a token without any uses the first usable
  current rate.
- `getReserveCoverage() : ReserveCoverageView` (public query, anonymous
  allowed; read-only, stored rates, no external call). `perToken` lines
  `{ token; decimals; units; avgEntryRateUsdE8; bookValueUsdE8 (units x
  average); rateUsdE8 : ?Nat; marketValueUsdE8 : ?Nat }`, then
  `bookValueUsdE8`, `marketValueUsdE8`, `circulationOutside`,
  `requiredUsdE8` (10 000 USD x circulation outside the contract),
  `coverageBps : ?Nat` (coverage index = bookValueUsdE8 / requiredUsdE8,
  10 000 = 100 %), `coverageE8 : ?Nat` (same, 100 000 000 = 100 %),
  `redemptionValuePerTtti : ?Nat` (USD e8 per whole TTTI-T = min(10 000
  USD, market reserve / circulation)), `shortfall` (true only below 100 %)
  and `shortfallUsdE8` (requiredUsdE8 - bookValueUsdE8, 0 when none).
  Optional fields are null when the circulation is zero. The index is
  informational: a shortfall never blocks the mint nor the DEX.
- Index-based fill: `getReserveGap` and `getReserveFillAmounts` also
  return `bookValueUsdE8`, `coverageBps`, `coverageShortfallUsdE8` and
  `coverageShortfall`; each `ReserveFillLine` adds `avgEntryRateUsdE8`,
  `coverageAmount` (base units that, credited at the current rate, bring
  the index back to 100 %: ceil(coverageShortfallUsdE8 x 10^decimals /
  rateUsdE8)), `coverageValueUsdE8` and `coverageApproveAmount`
  (coverageAmount + ledger fee). Null without a usable rate; 0 at or above
  100 %. Use `coverageApproveAmount` for `icrc2_approve` and
  `coverageAmount` for `topUpGuaranteeReserve`.
- Redemption is unchanged: the payout is the lower of 10 000 USD x q and
  (reserve / TTTI-T circulating outside the contract) x q at current rates,
  split by the current composition. The average entry rate is never used
  to pay or value a redemption.
- `quoteGuaranteeRedeem(tttiAmount : Nat)` (public query) : `#ok RedeemQuote`
  or `#err GuaranteeError`. Read-only, from the stored rates; no external call.
  `RedeemQuote` carries `tttiAmount` (x), `tttiTransferFee` (TTTI-T ledger fee,
  taken from x), `tttiNetAmount` (x - fee, the payout base),
  `tttiAllowanceRequired` (= `tttiAmount`, x only), `rule` (`#parity` or
  `#reserveShare`, the lower one), `parityUsdE8`, `proportionalUsdE8`,
  `payoutUsdE8` (gross), `netPayoutUsdE8` (sum of the paid lines' net values),
  `reserveUsdE8`, `reservePerTtti`, `circulationOutside`, `payouts` (one line
  per reserve token whose gross amount exceeds its ledger fee: `token`,
  `amount` (gross, debited from the reserve), `ledgerFee` (taken from
  `amount`), `netAmount` (= amount - ledgerFee, received by the holder),
  `valueUsdE8` (gross), `netValueUsdE8`, `rateUsdE8`) and `leftAside`
  (`ReserveLeftAsideLine { token; amount; ledgerFee; valueUsdE8 }`: parts at
  or below their ledger fee, not paid, left in the reserve). Errors:
  `#amountTooSmall` (zero, x not above the TTTI-T fee, or every part rounds to
  zero), `#payoutBelowLedgerFees { leftAside }` (no token part exceeds its
  ledger fee: the amount is too small to cover the fees), `#amountExceedsCirculation { requested;
  circulation }`, `#reserveEmpty`, `#rateUnavailable(token)`.
- `redeemGuarantee` reads the reserve tokens' rates just before computing
  the payout (see Fresh rates); without a fresh rate and without the safe
  partial rule it returns `#rateNotFresh { token; detail }` before any transfer.
- `redeemGuarantee(tttiAmount : Nat, expectedPayoutUsdE8 : Nat)` : returns
  `#ok RedeemResult { redemptions : [Redemption]; leftAside :
  [ReserveLeftAsideLine] }` (one `Redemption` per reserve token paid) or
  `#err GuaranteeError`.
  Prerequisites: the caller accepted the wallet terms (any version)
  (`acceptPurchaseAcknowledgements`), and called `icrc2_approve` on the TTTI-T
  ledger with this canister as spender, amount >= `tttiAllowanceRequired` (x;
  the TTTI-T fee is taken from x, nothing on top), with
  an `expires_at`. TTTI-T are pulled from the caller's default account and the
  payouts are sent to it. Refused with `#acknowledgementRequired` (terms not
  accepted), `#slippage { expectedPayoutUsdE8;
  payoutUsdE8 }` when the NET payout (`netPayoutUsdE8`, after ledger fees, left-aside
  parts excluded) is lower than `expectedPayoutUsdE8`. `expectedPayoutUsdE8` is the
  MINIMUM accepted net payout (pure lower bound: the call succeeds when the actual
  net payout >= this value, and pays the actual net payout computed at redemption
  time under the payout rule, never more). The app applies a 0.5 % tolerance to the
  preview: it sends the quote's `netPayoutUsdE8` minus 0.5 % (floor of
  netPayoutUsdE8 x 9_950 / 10_000); pass 0 to accept any amount. On `#slippage`
  nothing is taken. Also refused with the quote errors,
  `#salesPaused`, `#redemptionInProgress` (one redemption at a time per caller),
  `#payoutBelowLedgerFees { leftAside }`, `#tttiBalanceInsufficient`
  (required = x), `#allowanceInsufficient` (required = x),
  `#pullFailed(text)` (nothing recorded, may be requested again) or
  `#callFailed(text)`. In one synchronous step before the first await, the
  payouts are reserved, the reserve accounts debited, the TTTI-T pulled and
  the payouts recorded (memo `TTTI-GR-<n>`, `created_at_time`, request), so the
  holder never holds both the TTTI-T and the payout. Each payout is then sent
  from the contract's custody. A successful send (Ok or `#Duplicate`) completes
  the redemption (`#completed`, block set). A ledger Err or an unknown outcome
  leaves it `#inProgress`: a 10-minute timer resends the same attempt
  identically for 23 hours, creates the next attempt (memo `TTTI-GR-<n>-<m>`,
  new `created_at_time`) after a known Err, and shows the payout under review
  (`#needsReview`) after 23 hours of unknown outcome. A `Redemption` record is
  `{ id; owner; account; token; tttiAmount; tttiPullBlock; rateUsdE8;
  thirdPartyFee; netAmount; createdAt; payout; status }`. The returned records
  show the outcome at the time of the reply; `tttiAmount` and `tttiPullBlock`
  are set on the first record, the other records carry `tttiAmount = 0`,
  `netAmount` is the amount paid to the holder in the token's base units and
  `thirdPartyFee` the token ledger fee taken from the gross amount (gross =
  netAmount + thirdPartyFee). `leftAside` lists the parts not paid.
- `listMyRedemptions()` (query, signed-in) : the caller's redemptions, newest
  first, with status, amounts, `tttiPullBlock` and the payout attempt
  (`outcome`, `sends`, `lastError`).
- `convertLegacyGuarantees()` : ADMIN ONLY (trap `Unauthorized: admin only`).
  Kept for compatibility: the reserve is held in the paid token (ICP and ckBTC
  included) and nothing is converted any more. It moves nothing and always
  returns `#err(#nothingToConvert)`. Guarantees already converted to ckUSDC
  stay in place; no balance or block is changed.
- `getGuaranteeAccounts() : [GuaranteeAccountView]` (public query): for each
  token `{ token; accountBalance }`. `accountBalance` is the balance of the
  dedicated reserve account (the Guarantee reserve, for every token).
- `topUpGuaranteeReserve(token : PayToken, amount : Nat)` : ADMIN ONLY. Returns
  `#ok ReserveTopUp` or `#err ReserveTopUpError`. `token` is `#icp`, `#ckbtc`,
  `#ckusdc`, `#ckusdt` or `#cketh`; `amount` in that token's base units (> 0).
  Prerequisite: the admin calls `icrc2_approve` on the token's ledger with this
  canister as spender, amount >= `amount` + the ledger fee, with an
  `expires_at`. The call does one ICRC-2 `transfer_from` of `amount` from the
  caller's default account into the token's DEX custody account (the ledger
  fee is paid on top by the caller), memo `TTTI-RT-<n>`, `created_at_time` =
  now. On success the contract's internal DEX balance and the Guarantee reserve
  of that token are both credited by `amount` immediately (same accounting as
  the reserve part of a mint), so the DEX reserve check stays balanced, and
  the top-up is recorded: `ReserveTopUp = { id; token; amount; admin; at;
  block }` (`id` = n of the memo, `at` in nanoseconds, `block` = ledger block).
  On any failure nothing is credited or recorded. Errors: `#notAdmin`,
  `#amountTooSmall` (zero), `#transferInProgress` (one top-up or DEX deposit
  per (caller, token) at a time), `#insufficientAllowance { allowance;
  required }` (required = amount + fee), `#insufficientFunds { balance }`,
  `#ledgerError(text)` (other ledger refusal, with its cause) and
  `#callFailed(text)` (no ledger reply). Traps with the DEX paused message
  while the DEX is paused. Retry safety: after an `#err` other than
  `#callFailed` nothing moved and the call may be repeated. After
  `#callFailed` the outcome is unknown: check the custody account balance or
  the admin "To review" list before retrying, because a new call is a new
  transfer (new memo and `created_at_time`) and is not deduplicated. Each
  successful call is a separate top-up. Top-ups appear in `listAdminHistory`
  under kind `#reserveTopUp` and in the admin-only OQL entity `reserveTopUp`.
- Direct sends: tokens sent directly (icrc1_transfer) to a custody address are
  not credited to the Guarantee reserve nor to any balance; they show only in
  the admin "To review" list as unattributed surplus of the custody account.
  Use `topUpGuaranteeReserve` to add funds to the Guarantee reserve.
- Admin "To review": `listTransfersToReview` includes kind `#GR` rows
  (`purchaseId` = redemption id) for payouts of unknown outcome after 23
  hours. `markTransferArrived(#GR, id, block)` completes the redemption;
  `markTransferNotArrived(#GR, id)` puts it back in progress and the timer
  opens a new attempt.

Lifecycle: `#inProgress` -> `#completed` (payout block set) or
`#needsReview` -> `#completed` / back to `#inProgress`. Calls return after
the first sends; poll `listMyRedemptions` after a lost reply or while a
redemption is `#inProgress`. Retry safety: `redeemGuarantee` is not
idempotent (each success is a new redemption and pulls TTTI-T again; re-read
`listMyRedemptions` before repeating after an unknown outcome). A resend uses
the attempt's own memo and `created_at_time`, so a duplicate is detected by the
ledger and recorded as arrived. Pause: while sales are paused,
`redeemGuarantee` returns `#salesPaused` before any lock or ledger call and the
automatic payout retry waits; the cycles top-up continues.
Gotchas: the TTTI-T allowance and balance needed are x only (the TTTI-T
ledger fee is taken from x, so x - fee is the payout base); each token part is
paid minus its ledger fee; the quote and the
redemption use the rates stored at the time, so pass `expectedPayoutUsdE8`
(the minimum accepted net payout; the app uses the quote's `netPayoutUsdE8`
minus 0.5 %) to guard against a move between the two calls;
a quote is not a reservation.

## Loans (LOANS-1)

Borrowing against TTTI-T held in hand, paid from the Guarantee reserve;
lending by engaging a native TTTI-T pool position (a gesture of its own). A
pool position is never collateral.

- The debt is counted in parts of the reserve: k TTTI-T base units at the
  reserve per TTTI-T b, D = k x b. b = liquid reserve / (circulation - sum of
  k): a loan, a repayment or a redemption leaves b unchanged. The debt follows
  the reserve continuously and is repaid in its composition at that time.
- Collateral value per TTTI-T: g = min(P, f). P = 30-minute average of the
  consolidated TTTI-T price; f = floor = during the mint min(10 000 USD, b),
  after the mint b. Borrowing up to 80 % of q x g (the quote takes the
  collateral for 50 % from the wallet when it holds it); full liquidation at
  90 % of q x g (checked every minute; never without a price, a floor and
  every reserve rate): the collateral goes to the returned account, never to
  the market, and k is cleared.
- Capacity: K = f x TTTI-T of the engaged positions not leaving; sum of
  min(D, q x f) <= K for a new loan. Rate r(U) per year on the whole engaged
  capacity: 5.5 % at U = 0, 8 % at 80 %, 30 % at 100 % and above. The lent
  part never exceeds the liquid part (half of the reserve). Redemptions are
  valued on the whole reserve and paid from the liquid part;
  #reserveLiquidityLent when it does not cover one.
- Partial exits: an exit (withdrawal or stopLending) is served, oldest
  request first, with the capacity the loans do not use, part by part: the
  released shares stop lending at once; for a withdrawal they leave the pool
  to the wallet once a day. The rate counts only the capacity not leaving,
  so a queue raises it.
- Leaving: `removeLiquidity` / `removeLiquidityToWallet` of an engaged
  position leaves at once when the capacity left
  covers the loans; otherwise its exit joins the queue (#awaitingRelay, rank)
  and the position is withdrawn to the owner's wallet automatically when
  other capacity takes over, first in, first out. `stopLending` (any time)
  uses the same queue but the position stays in its pool. `engageLendingPosition`
  on a waiting position keeps it lending.
- Interest: settled every hour on the whole debt, taken from the collateral in
  TTTI-T at P (else f), earned by the engaged positions pro rata of their
  lent TTTI-T (multiplier x1 for every position since pool locks were removed;
  `multiplierBps` = 10 000, `seniorityNs` = stored history only; a borrower's
  own positions' share, rounding and interest without
  any position go to the returned account); credited once a day to the
  owners' DEX balances in TTTI-T, added to the positions' feesCollected.
- Collateral and interest not yet credited sit in the loan collateral account
  (this canister, subaccount "TTTI-T-LOAN-COLLATERAL-ACCT-0001").

Endpoints:
- `getLoanMarket() : LoanMarketView` (public query).
- `getMyLoan() : MyLoanView` (caller query): loan, market, the most the caller
  can borrow now, engaged positions, last 30 events.
- `quoteBorrow(amountUsdE8, targetLtvBps : ?Nat)` (ratio aimed at: 50 %
  when null, 80 % at most), `quoteRepay(fractionE6)` (caller queries).
- `borrow({ addCollateral; amountUsdE8; minNetPayoutUsdE8 })`: approve
  addCollateral (the quote's collateralToAdd) + the TTTI-T fee first.
- `repayLoan(fractionE6)` (1 000 000 = all): approve each token of quoteRepay
  + its fee first (with a small margin); the collateral beyond 50 % comes
  back, all of it when nothing is owed.
- `addLiquidityAndLend(positionId : ?Nat, args)` (TTTI-T pairs): adds as
  `addLiquidity` / `addLiquidityToPosition` and lends the added shares in
  the same call (lending from the wallet).
- `lendLiquidity(poolId : ?Nat, fractionE6)`: lends that share of the
  caller's liquidity not lent yet in one native TTTI-T pool or all of them,
  by position id ascending, the last position in part (#nothingToLend when there
  is none). `getMyLoan().lendable`: per pool, lendableTtti and lentTtti.
- `engageLendingPosition(positionId)`; `stopLending(positionId) :
  { #stopped; #queued : rank }` (never refused because of a lock).
## Upgrade readiness (admin)

- `getUpgradeReadiness() : UpgradeReadiness` (admin query; others trap
  `Unauthorized: admin only`): `{ salesPaused; purchasesInFlightCount;
  purchasesInFlight : [Principal]; btcLockHeld (the BTC finalization uses
  the same purchase lock, true when it is not empty); redemptionsInFlightCount;
  redemptionsInFlight : [Text] (guarantee redemption lock keys); reserveLockBusy;
  pendingTopUp : ?TopUpAttempt (stored cycles top-up attempt);
  openTraceCount; openTraces : [PurchaseTrace]; reserved (current
  sale.reserved, TTTI-T base units); lastReconciliation;
  protocolFeeLocks : [Text] (DEX lot 4 locks held: `DC-<n>`, `DL-<principal>`,
  `WEEKLY`); dcSendsInFlight : [Nat] (DC sends in progress, by `n`);
  bonusClaimsInFlight : [Nat] (DL claims in progress, by `n`) }`. In-flight
  sets and locks
  are transient and empty right after an upgrade; DC/DL sends in progress
  are stored and resent by the retry timer. Before an upgrade, pause
  sales and wait until the counts are 0, `reserveLockBusy` is false and
  the three lot 4 lists are empty.
- `reconcileReserved() : Result<ReservedReconciliation, ReconcileError>`
  (admin): sets `sale.reserved` to 0 and records `{ previousReserved;
  reconciledAt (ns); by }` as the last reconciliation and in the history,
  so the previous value stays visible. Refusals, nothing changed:
  `#notAdmin`, `#notPaused` (sales not paused), `#purchaseInFlight`
  (a purchase or BTC finalization holds the lock), `#openTraces` (open
  purchase traces). A repeat records a new entry with `previousReserved` 0.

## Background cadence

All background work runs from canister timers re-armed on every install
and upgrade; no rule, amount or record depends on the grouping below.

- One-minute pass: indexes new ledger blocks when any exist, runs the
  auction step and settlements only when due, resumes an active reserve
  check, and persists the opening of filling pools while a pool is filling.
- Ten-minute pass, in this order: transfer retries (FW / SH / RF, owner
  sends), DEX retries (pair removals included) and reinjection of removed
  pairs, DL / MF fee retries and the fee pass, guarantee payouts (GR), mint
  revenue settlement, sweep resends and the daily re-read (only with work),
  the one-time balance sweep (until done), router set-aside payments,
  creator fee retries and permanent liquidity, cycles fee settlement, then
  BTC and Ethereum deposit checks (no outside call when nothing is pending).
  Retries read only the records that can still need work. A step that has
  nothing to do returns at once, so status fields still change at most
  every 10 minutes after the event that opened the work.
- Five minutes: price samples and, when due, ICPSwap reference samples.
- Hourly: USD and ECB rates, public indicators, the due check of the weekly
  DEX reserve audit (starts a run only once 7 days have passed), then the LP
  fee sharing (the day roll only once `nextSharingAt` is reached, slices
  only for pools whose sharing is running). Every 6 hours: cycles top-up.
  Daily: `canister_info`.
- Polling these results more often than their cadence returns the same
  values; once a minute is plenty.

## Other endpoints

- `exportBalanceSnapshot() : { exportedAt; totalSupply; decimals; holders }`
  (admin query; trap `Unauthorized: only admins can manage the TTTI-T sale`).
  Each holder is `{ account; balance; deliveryAddress; needsMigration; kind
  (#holder/#feeCollector) }`; zero balances are excluded.
- Data intelligence (OQL): `schema()` and `execute(qJson)` expose four
  tables. `conversion` (primary key `id`; columns id, depositor,
  recipientOwner, payToken, payAmount, feeAmount, netAmount, feeBps,
  icpAmount, tttiAmount, status, timestamp, priceUsdE8, usedFallback,
  minted, fromCollector, forward, message, paymentBlock, mintBlock).
  `btcDepositTracking` (primary key `key` = "<principal>:<kind>"; columns
  key, principal, kind, btcAddress, stage, depositCount, btcDetectedSats,
  ckbtcMintedSats, ckbtcPendingSats, tttiDelivered, refundedSats (sums over
  all deposit entries), createdAt, lastCheckedAt, errorKind, errorMessage,
  conversionCause (newest recorded cause text), causePermanent (any entry)).
  `addressBookContact` (primary key `id`; columns id, owner, nickname,
  principal, memoBytes, createdAt, updatedAt).
  `redemption` (primary key `id`; columns id, owner, token, tttiAmount,
  tttiPullBlock, rateUsdE8, thirdPartyFee, netAmount, createdAt, status
  (inProgress, needsReview, completed, failed)). `redemption` is read by
  controllers, app admins and the signed-in owner of each row; one row per
  reserve token paid. The public
  table `guaranteeAccount` (primary key `symbol`; columns symbol,
  accountBalance) exposes the balance of each reserve account, that
  is the reserve held in the paid token (ICP, ckBTC, ckETH, ckUSDC or ckUSDT), without
  conversion; `getReserveView` gives the
  invariant and shortfall.
  `reserveTopUp` (admin only; primary key `id`; columns id, token, amount,
  admin, at, block) lists the admin Guarantee reserve top-ups.
  `reservedReconciliation` (primary key `reconciledAt`; columns
  reconciledAt, previousReserved, by) and `cyclesTopUpAttempt` (primary key
  `createdAtTime`; at most one row, the stored top-up attempt; columns
  createdAtTime, memo, amount, fee, toOwner, blockIndex, createdAt, sends,
  lastError, outcome, needsReview): controllers and app admins only.
  DEX lot 4 tables. Controllers and app admins only: `cyclesSample` (key
  `at`; cyclesBalance, toppedUpCycles), `cyclesShareChange` (key `at`;
  oldShareBps, newShareBps, autonomyDays), `weeklyAllocation` (key `id`;
  at, autonomyDays, treasury*/stockCap*/liquidity*/waiting* per token,
  toCyclesReserveE8s, surplusE8s, toBonusE8s, poolAddCount, skippedCount,
  note), `mintTreasuryBalance` (key `token`; balance cached at the last
  weekly run, lastRunAt), `dcBatch` (key `id`; at, trigger, legCount,
  convertedLegs, toCyclesE8s, toBonusE8s, status, block), `dcSend` (key
  `n`; batchId (0 = weekly send), token, toOwner, amount, fee, attempt,
  memo, createdAtTime, sends, lastError, outcome, status, block),
  `lpBonusDistribution` (key `id`; at, source fees|treasury, totalE8s,
  totalWeight, positions), `protocolFeeBucket` (key `poolId`; cycles0/1,
  bonus0/1, recycle0/1). Owner (signed-in) or app admin: `lpBonusClaim`
  (key `n`; owner, amountE8s, createdAt, attempt, memo, createdAtTime,
  sends, lastError, outcome, status, block) and `lpBonusBalance` (key
  `owner`; claimableE8s, claimedE8s). Public: `protocolLiquidity` (key
  `poolId`; shares, fromFees0/1, fromTreasury0/1, lastAddedAt) and
  `poolPriceSample` (key `<poolId>/<at>`; poolId, at, reserve0, reserve1)
  and `consolidatedPriceSample` (key `at`; at, priceUsdE8).
  Mint revenue routing tables, controllers and app admins only:
  `receivingWallet` (key `token`; token, owner, accountText, setAt, setBy),
  `walletChange` (key `id`; token, oldAccountText (null = first
  configuration), newOwner, newAccountText, at, by), `revenueSettlement`
  (key `token`; status pendingWallet|sending|sent|failed|toReview,
  destinationText, legCount, ownerAmount, feeAmount, startedAt,
  completedAt, lastError) and `feeMove` (key `n`; token, purpose
  mintFee|settlement:feePending|settlement:feeLegacy, conversionId, amount,
  fee, attempt, memo, createdAtTime, sends, lastError, outcome, status,
  block, createdAt, updatedAt). Other tables are listed in their sections.
  Variants appear as their tag text, null optional values as null. Only
  canister controllers and app admins read conversion and BTC tracking
  rows. Address book rows are read only by their signed-in owner (and
  canister controllers); app admins do not see them. Any other
  signed-in caller sees no rows and anonymous callers are refused. No other
  app data is exposed.

## DEX pair registry (lot 1)

Purpose: a registry of v2 constant-product pools and of public pair
requests. This lot creates no liquidity, no LP shares and no swaps. The
protocol places no price-linked order and creates no TTTI-T; permanent
liquidity is injected at the pool ratio without any price condition (see
Permanent liquidity).

Units and encodings: amounts are token base units (TTTI-T in e8s, so
50_000 = 0.0005 TTTI-T and 10_000 = 0.0001 TTTI-T); fees are basis points
(`FeeTier` `#bps5` = 5, `#bps30` = 30, `#bps100` = 100); timestamps are
Int nanoseconds since the epoch. Pool accounts are `{ owner = this
canister; subaccount }` where the subaccount is the 32-byte ASCII text
`DEX-POOL-` followed by the pool id zero-padded to 23 digits (pool 1 =
`DEX-POOL-00000000000000000000001`). Request deposits are held in one
subaccount of this canister per token, on that token's ledger (32 ASCII
bytes, listed in `getDexConfig().requestDepositAccounts`): ICP, ckBTC,
ckUSDC and ckUSDT for new requests; `DEX-REQUEST-DEPOSIT-TTTI-T-00001`
on the TTTI-T ledger for earlier requests. `#internal` token ledger = this canister's
TTTI-T ledger; `#external(p)` = ledger canister p.

Authentication and authorization: queries are open to everyone,
anonymous included. `requestPair` needs a signed-in caller; anonymous
callers get `#anonymous`. `approvePair`, `refusePair`, `removePair`,
`cancelPairRemoval` and `setUtilityPairMinimums` are admin-only and return `#notAuthorized` to
any other caller, with nothing changed. The caller principal is the one
derived against the app's Internet Identity derivation origin (see
above); a principal derived elsewhere is a different requester.

Queries:
- `listDexPools() : [PoolView]`, `getDexPool(poolId) : ?PoolView`. A
  `PoolView` carries tokens (ledgerId, symbol, decimals, isTttiT), feeTier,
  feeBps, kind (`#tttiPair` / `#utilityPair`), status
  (`#filling` / `#active` / `#removed`; a stored lifecycle label only: swap
  opening is decided by `swapState`, never by this label), subaccount and
  subaccountText, poolAccount, minimumLocked (per token, null = not set),
  firstDepositMinimum (no longer enforced: 0 once the minimum is set, null
  otherwise; kept for compatibility), minimumsSet,
  lockedSharesStatement ("The minimum locked shares √(A×B) belong to
  the contract forever."), newPairBadgeUntil / newPairBadgeActive (30
  days after approval), approvalStatement ("Approval of a pair is not a
  recommendation.", only on pools created from a request), requestId,
  removedAt and the flags acceptsSwaps (= swapState.open), acceptsDeposits
  (false when the pool is removed, when minimums are not set, or while a
  pair removal is announced or executing; `addLiquidity` then refuses with
  `#removalAnnounced`) and acceptsWithdrawals (stays true: voluntary
  withdrawals remain allowed; positions have no lock).
  DEX-2 fields, all public and computed
  at read time: `depth { usdE8 : ?Nat; basis : #twiceNonTttiSide |
  #sumOfSides; missingRate { token0; token1 } }`, `swapThresholdUsdE8`
  (1_000_000_000 = 10 USD, swaps only), `thresholdBasis`
  (`#tttiSideAtPoolPrice` for TTTI-T pairs, `#sumOfSides` for utility
  pairs), `thresholdMeasuredUsdE8 : ?Nat` (the current value compared with
  the threshold; null when a rate is missing or expired),
  `swapState { open; reason }` with reason
  `#open`, `#belowThreshold { depthUsdE8; thresholdUsdE8 }` (depthUsdE8 =
  the threshold measure, not the displayed depth),
  `#rateUnavailable`, `#removalAnnounced { effectiveAt }`,
  `#removalExecuting` or `#removed`, and `removal` (`#none`, `#announced`,
  `#cancelled`, `#executing`, `#completed`, each with reason, announcedAt
  and effectiveAt, plus cancelledAt / startedAt / completedAt). The old
  `launchMinimumTotalUsdE8` field is kept for compatibility and is always 0:
  there is no USD threshold at the first deposit.
- The 7 starting pools (ids 1-7, fee tier `#bps30`, status
  `#filling`): TTTI-T/ICP, TTTI-T/ckBTC, TTTI-T/ckUSDC,
  TTTI-T/ckUSDT (TTTI-T pairs, TTTI-T side minimum 10_000) and ckBTC/ICP,
  ckUSDC/ICP, ckUSDT/ICP (utility pairs; minimums null until the admin sets
  them with `setUtilityPairMinimums`).
- `getDexConfig() : DexConfig`: requestDeposit (50_000 = 0.0005 TTTI-T,
  the value the deposit stands for), depositAccount (the TTTI-T account
  of earlier requests), requestDepositUsdE8 (500_000_000 = 5 USD, which is
  0.0005 TTTI-T at the mint price of 10,000 USD), requestDepositAccounts
  (one account per paid token),
  maxPendingPerUser (2), refusalCooldownNs (7 days), messageMaxChars and
  reasonMaxChars (280), newPairBadgeNs (30 days), tttiMinimumLocked
  (10_000), firstDepositMultiplier (0: no longer enforced, kept for
  compatibility), feeTiers and the three statements,
  plus: usdRateScale (100_000_000: USD values are USD x 1e8, like the
  stored usdE8 rates), rateValidForNs (1 hour), rateGraceNs (5 minutes),
  minLockNs, maxLockNs and relayDivisor (kept for compatibility; every lock
  request is refused with `#locksRemoved`), lockedFeeSharePercent (0),
  swapThresholdUsdE8 (1_000_000_000), defaultSlippageBps (50),
  referenceToleranceBps (200), removalNoticeNs (5 days) and
  launchDepthStatement. launchMinimumTotalUsdE8 and tttiTUsdE8 are
  deprecated and always 0 (TTTI-T has no fixed USD value). All are
  computed constants, not stored state.
- `listPairRequests() : [PairRequestView]` (all requests, ascending id)
  and `getMyPairRequests()` (the caller's). Each view shows the token
  metadata read from its ledger, the counter token, fee tier, message,
  checks `{ icrc1; icrc2; metadataRead; pairUnique; copiedSymbolOf }`,
  copiedSymbol (true when the symbol copies a known token: flagged, not
  rejected), depositToken (the token the deposit was paid in: ICP, ckBTC,
  ckUSDC or ckUSDT; TTTI-T for requests made before the deposit moved to
  accepted tokens), depositAmount and depositBlock (in that token), status
  and refundBlock.

Request lifecycle: `#pending` -> `#approved { poolId; at }` or
`#refused { reason; at }` (the reason is public). Both are final.

- `requestPair({ ledgerId; counter; feeTier; message; payToken }) :
  Result<PairRequestView, RequestPairError>`. `counter` is `#icp`,
  `#ckbtc`, `#ckusdc`, `#ckusdt`, `#tttiT` or `#poolToken(ledger)` (a
  token of a non-removed pool). `payToken` is `#icp`, `#ckbtc`, `#ckusdc`
  or `#ckusdt`; `#tttiT` is refused with `#payTokenNotAccepted(text)`. The
  deposit is the value of 0.0005 TTTI-T at the mint price, 5 USD, converted
  at the current hourly rate of that token and rounded up to base units.
  Before calling, the caller must `icrc2_approve` this canister on the
  ledger of `payToken` for at least the deposit plus one transfer fee of
  that token; the `depositAmount` of the answer is the amount taken. Checks,
  in order, all before any deposit is taken: anonymous, pay token, message length, pending
  limit (2), refusal cooldown (7 days after the caller's last refusal),
  ledger validity, counter token, pair uniqueness (same two ledgers in
  either order with the same fee tier, among pools and non-refused
  requests), ICRC-1 and ICRC-2 in `icrc1_supported_standards` (or
  `icrc10_supported_standards`), metadata (name, symbol, decimals, fee);
  limits and uniqueness are checked again after the ledger reads, under a
  lock per caller and per requested ledger, together with the rate (absent
  or expired: `#rateUnavailable(text)`, nothing taken). Then the deposit is
  taken with icrc2 transfer_from (memo `TTTI-PQ-<request number>`) into the
  request deposit account of `payToken` and the request is recorded
  `#pending` with the token, amount and block. Errors:
  `#anonymous`, `#messageTooLong { max }`, `#tooManyPending { max }`,
  `#cooldown { until }`, `#invalidToken(text)` (TTTI-T itself, anonymous
  or same ledger on both sides), `#unknownCounterToken`,
  `#pairExists { poolId; requestId }`, `#ledgerUnreachable(text)`,
  `#missingStandards { icrc1; icrc2 }`, `#metadataUnavailable(text)`,
  `#insufficientAllowance { allowance; required }`,
  `#insufficientFunds { balance }`, `#depositFailed(text)`,
  `#payTokenNotAccepted(text)`, `#rateUnavailable(text)` and
  `#requestInProgress` (another request of the caller, or for the same
  ledger, is being recorded). Retry safety:
  not idempotent. Every error leaves nothing taken and nothing recorded,
  so it can be retried; a successful call followed by a repeat returns
  `#pairExists` (the pending request) instead of a second deposit.
- `approvePair(requestId, minimums : ?{ token0; token1 }) :
  Result<PoolView, ApprovePairError>` (admin). TTTI-T pairs take null
  (TTTI-T side minimum 10_000; TTTI-T is token0); utility pairs require
  both minimums > 0 (token0 = the requested token, token1 = the counter
  token). The pool is created `#filling` with the new-pair
  badge for 30 days and the request becomes `#approved` with
  refundStatus `#inProgress`. Then the deposit minus one transfer fee of
  the token it was paid in (TTTI-T for earlier requests) is refunded (DQ,
  see lot 2) from the request deposit account of that token to the
  requester's default account; approval and the pool do not depend on the
  refund outcome. Errors: `#notAuthorized`, `#requestNotFound`,
  `#notPending`, `#minimumsRequired`, `#minimumsNotAllowed`,
  `#invalidMinimums`, `#pairExists { poolId }`. Retry safety: a repeat
  after success returns `#notPending`; no second refund or pool.
- `refusePair(requestId, reason) : Result<PairRequestView,
  RefusePairError>` (admin): the deposit stays in the deposit
  subaccount as protocol TTTI-T stock, the reason is public and the
  requester's cooldown starts. Errors: `#notAuthorized`,
  `#requestNotFound`, `#notPending`, `#reasonRequired`,
  `#reasonTooLong { max }`.
- `removePair(poolId, reason : Text) : Result<PoolView, RemovePairError>`
  (admin). It no longer removes a pair at once: it publicly announces the
  removal with the admin's reason (trimmed, 1 to 280 characters) and an
  effective date `announcedAt + 5 days`. From the announcement swaps and
  liquidity adds are suspended in that pool; voluntary `removeLiquidity`
  stays allowed (positions have no lock). Errors: `#notAuthorized`,
  `#poolNotFound`, `#alreadyRemoved`, `#alreadyAnnounced { effectiveAt }`,
  `#reasonEmpty`, `#reasonTooLong { maximumChars }`. Retry safety: a repeat
  returns `#alreadyAnnounced`; the date and reason do not change.
- `cancelPairRemoval(poolId) : Result<PoolView, CancelRemovalError>` (admin).
  Cancels an announced removal before its effective date; the pool resumes
  normally and the cancellation stays visible in `removal` (`#cancelled`).
  Errors: `#notAuthorized`, `#poolNotFound`, `#noAnnouncement`,
  `#alreadyCancelled`, `#alreadyExecuting`, `#alreadyCompleted`. Retry
  safety: a repeat returns `#alreadyCancelled`.
- Effective date: at `effectiveAt` the 10-minute retry timer liquidates every
  remaining position of the pool (shares burned, reserves
  debited, the owner credited once), and sends both tokens to each owner's
  wallet (the owner principal's default account on each ledger) as
  liquidation payouts (LQ, memo `TTTI-LQ-<n>`, `created_at_time` set, retry
  rules of lib/retry.mo: Ok or `#Duplicate` = sent; a known Err opens a new
  attempt; an unknown outcome is resent identically for 23 h). A payout
  that still fails goes to the admin "To review" list as kind `LQ` with
  `conversionId` = the pool id and `depositIndex` = the position id (the
  review record has no pool or position field). When no position remains
  the pool becomes `#removed` (`removedAt` set, `removal` = `#completed`).
  At finishRemoval of a TTTI-T pair, the reserves of the contract-held
  shares (permanent liquidity) are reinjected with injectPermanent into the
  least liquid TTTI-T pool, right after the removal finishes (the router run
  is the retry path), with a line in the public permanent liquidity log
  (`listPermanentLiquidityLog`). They never go to a wallet and never stay
  locked in the removed pool.
  Nothing runs while the DEX is paused; the work resumes afterwards and
  after an upgrade. Positions have no lock (see Pool locks removed).
- `getReferencePrice(poolId) : ?ReferencePrice` (public query): see the
  reference price rule below. `refreshReferenceSources() : Nat` (admin
  update; others trap `Unauthorized: only an admin can refresh the
  reference sources`): reads the ICPSwap TTTI-T pairs now and returns how
  many were readable. The same read runs from a timer at least hourly. It
  only reads; it places no order and creates no TTTI-T.
- `getReferenceReadings() : [ReferenceReadingEntry]` (admin query; others
  trap `Unauthorized: only an admin can read the reference readings`): the
  last ICPSwap reading of each pair (ICP, ckBTC, ckETH, ckUSDC, ckUSDT, in that
  order). `#notReadYet { counter }` until a refresh has run; otherwise
  `#read { counter; poolCanister : ?Principal; readAt : Int (ns); outcome }`
  where `outcome` is `#ok { counterPerTttiE8; method : #spot | #quote }`
  (counter whole tokens x 1e8 per whole TTTI-T) or `#failed { step; detail :
  ?Text }` with `step` one of `#poolLookup`, `#metadata`, `#spotPrice`,
  `#quote`, `#reserve`. Every refresh updates every pair, also when a call
  rejects or traps; a failed reading keeps the previous price sample. The
  readings are also queryable through OQL as `dexReferenceReading`
  (controller only).
- Consolidated TTTI-T price and pool spread (PTM-5). Public queries, no
  sign-in; the identity is only read by `getMyPoolSpreadAlerts`. All
  amounts are USD x 1e8 (`priceUsdE8`: USD per one whole TTTI-T) and all
  spreads are signed basis points (10_000 = 100 %); timestamps are
  nanoseconds (Int). Nothing is stored by these calls and they are safe to
  repeat or poll (the price changes with the reserves and the hourly
  rates; polling about once a minute is enough).
  `getConsolidatedTttiPrice() : ConsolidatedPrice { computedAt; price :
  #available(Nat) | #unavailable(#noOpenPool | #noValidRate);
  hourlyAverageUsdE8 : ?Nat; hourlySamples; dailyAverageUsdE8 : ?Nat;
  dailySamples; sources }`. The price is the average of the USD prices of
  all open native TTTI-T pools (ICP, ckBTC, ckETH, ckUSDC, ckUSDT), weighted by
  their depth. A pool USD price comes from its reserves (counter-token
  reserve x current oracle rate / TTTI-T reserve); depth is 2 x the USD
  value of the counter side. An empty pool, a pool not open for swaps
  (below the 10 USD swap-opening threshold, removal announced or executing) and a pool whose
  rate is absent or expired are left out. `sources` lists the pools used
  (poolId, counterSymbol, priceUsdE8, depthUsdE8, weightBps summing to
  10_000). With no usable pool the price is `#unavailable` (`#noOpenPool`
  or `#noValidRate`) and no price is invented. The averages are the mean
  of the 5-minute consolidated samples of the last hour and of the last
  24 h, with their sample counts; null while no sample is in the window
  (no sample is taken while the price is unavailable; samples older than
  24 h are dropped). Every reader of a TTTI-T price in the protocol (the
  rebalance swap guard of the permanent liquidity, the valuation of TTTI-T
  in ICP) uses the consolidated hourly average; without it they wait. The
  guard accepts the consolidated hourly average only when the samples of
  the last hour reach back at least 30 minutes (oldest sample at least 30
  minutes old), the same rule as the pool average used by `referenceOut`;
  before that it treats the price as absent and waits. The
  `hourlyAverageUsdE8` field of `getConsolidatedTttiPrice` is shown as soon
  as one sample is in the hour, without that coverage requirement.
  `getPoolSpreads() : PoolSpreadReport { computedAt;
  consolidatedPriceUsdE8 : ?Nat; thresholdBps = 200; pools }`: for each
  native TTTI-T pool (removed pools excluded) `PoolSpread { poolId;
  counterSymbol; status : #ok | #empty | #notOpen | #noRate |
  #noIndependentReference | #noConsolidatedPrice (no longer produced);
  priceUsdE8 : ?Nat; referencePriceUsdE8 : ?Nat; spreadBps : ?Int;
  exceedsThreshold }`. The spread of a pool is measured against an
  independent reference: the consolidated price of the OTHER open native
  TTTI-T pools (leave-one-out, depth-weighted, current oracle rates), given
  as `referencePriceUsdE8`, so the pool never sets its own reference.
  spreadBps = (pool price - reference) x 10_000 / reference, rounded toward
  zero; negative = the pool is cheaper. With no other open pool the status
  is `#noIndependentReference`, spreadBps and referencePriceUsdE8 are null
  and exceedsThreshold is false: this is not a spread of 0 bps. spreadBps is
  null unless status is `#ok`. exceedsThreshold is true when |spreadBps| is
  strictly above 200. The `consolidatedPriceUsdE8` of the report and
  `getConsolidatedTttiPrice` stay the global consolidated price, unchanged.
  `PoolView.spread : ?PoolSpread` (in `listDexPools`, `getDexPool` and every
  returned PoolView) carries the same value as `getPoolSpreads`; it is null
  for utility pairs and removed pools.
  `getMyPoolSpreadAlerts() : [PoolSpreadAlert { poolId; counterSymbol;
  positionIds; spreadBps; poolPriceUsdE8; consolidatedPriceUsdE8;
  thresholdBps; computedAt }]`: the native TTTI-T pools where the caller
  holds a liquidity position and whose independent spread exceeds 200 bps
  now (`consolidatedPriceUsdE8` of an alert is the independent reference of
  that pool; no alert is raised without an independent reference). The
  caller is the signed-in principal (derived from the Internet Identity
  delegation); an anonymous caller gets an empty array. The alert is
  computed on each call and stored nowhere, so it disappears once the
  spread is back to 200 bps or less. No call here can trap on its own.
- `getPoolCapRatio() : PoolCapRatioView` (query, no sign-in; computed on
  each call, the call stores nothing; the mint and the auction settlement read m from it).
  `PoolCapRatioView { computedAt : Int (ns); poolsValueUsdE8 : ?Nat;
  poolCount : Nat; circulatingTttiT : Nat; consolidatedPriceUsdE8 : ?Nat;
  capitalisationReferenceUsdE8 : Nat; capitalisationReference : #targetPrice;
  capitalisationUsdE8 : ?Nat; currentRatio : ?Nat; averageRatio24h : ?Nat;
  samples : Nat; retainedRatio : ?Nat; targetRatio : Nat; lockedShare :
  Nat; ratioScale : Nat; lockedShareScale : Nat }`. Units: amounts in USD
  x 1e8; `circulatingTttiT` in base units (8 decimals); ratios are fixed
  point with `ratioScale` = 10^12 (10^12 = 100 %; `targetRatio` =
  500_000_000_000 = 50 %); `lockedShare` (m) has `lockedShareScale` =
  10^6 (10^6 = 100 %, so 500_000 = 50 %). Pools value: for each native
  TTTI-T pool that is not removed and holds a counterpart reserve (ICP,
  ckBTC, ckETH, ckUSDC or ckUSDT), 2 x the counterpart reserve at the oracle
  rate of that token, summed; every share counts (free, locked and
  permanent liquidity are all in the reserves). `poolsValueUsdE8` is null
  when a needed rate is absent or expired (no fallback rate); `poolCount`
  counts the pools used. Capitalisation: circulating TTTI-T (total
  supply minus the TTTI-T the contract keeps for auctions) x the target
  price of 10_000 USD per TTTI-T (`capitalisationReferenceUsdE8` =
  10_000 x 10^8, `capitalisationReference` = `#targetPrice`), a reference
  that does not depend on the pool reserves. The pools value uses oracle
  rates of the counterpart tokens only, so neither side of the ratio is
  derived from a price set by the same reserves. `consolidatedPriceUsdE8`
  is shown for information and is not used in the ratio.
  `currentRatio` = pools value / capitalisation (exact integer arithmetic,
  rounded down), null when either is unavailable or the capitalisation is
  zero. Sampling: the 5-minute price sampling timer (`recordPriceSamples`)
  appends one ratio sample when the ratio is available and drops samples
  older than 24 h; `averageRatio24h` is their mean (null without sample)
  and `samples` their number. `retainedRatio` is the lower of
  `currentRatio` and `averageRatio24h` (the current ratio alone without
  sample; null without a current ratio). Locked share m = 50 % x (50 % -
  retainedRatio) / 50 %, clamped between 0 and 50 % and rounded upward at
  1e-6: 50 %, 30 %, 10 % and 0 % at a ratio of 0 %, 20 %, 40 % and 50 %
  or more. m is 50 % without circulating TTTI-T, without any pool, and
  when the pools value, the capitalisation or the retained ratio is
  unavailable. The samples are also queryable as the public OQL entity
  `poolCapRatioSample` (key, at, ratio).
- `setUtilityPairMinimums(poolId, { token0; token1 }) : Result<PoolView,
  SetMinimumsError>` (admin, utility pairs before any liquidity: refused
  with `#liquidityAlreadyAdded` once totalShares > 0 or the pool is open). Errors:
  `#notAuthorized`, `#poolNotFound`, `#notUtilityPair`, `#poolRemoved`,
  `#liquidityAlreadyAdded`, `#invalidMinimums` (a zero minimum).

Reference price and first deposit (DEX-2). There is no minimum and no USD
threshold on pool creation, first deposit, adding or removing liquidity,
buying or the mint (the 10 USD threshold applies to swaps only); every
deposit grows the pool capitalisation. The first deposit receives
sqrt(A x B) shares, of which the minimum locked shares stay with the
contract, never more than half of them. The first deposit into an empty pool
must have its ratio (amount1 per amount0) within 2 % (200 bps) of the
pool's reference ratio, otherwise `addLiquidity` returns
`#referenceOutOfBand { deviationBps; toleranceBps; expected }` and nothing
changes.
- ICPSwap reading rule: the price of a pair is the spot price from the
  pool's `sqrtPriceX96` ((sqrtPriceX96 / 2^96)^2, converted with the token
  order and decimals of the pair). When `sqrtPriceX96` is absent or
  unusable, the price is a quote on 1 % of the pool's TTTI-T reserve (never
  below 100 e8s) with the pool fee added back. There is no fixed probe
  amount. The counter-side reserve still gives the depth.
- TTTI-T pairs: the reference TTTI-T price is the average, weighted by
  depth, of the TTTI-T prices of the ICPSwap TTTI-T pairs last read (at most
  6 hours old) plus the already open native TTTI-T pools other than this one,
  each converted to USD at the hourly rate. `getReferencePrice(poolId)`
  shows publicly `tttiPriceUsdE8`, the expected ratio, `toleranceBps` and
  every source (kind `#icpswap` or `#native`, label, tttiPriceUsdE8,
  depthUsdE8 = 2 x the USD value of the non-TTTI-T side, weightBps summing
  to 10_000, readAt). With no readable source the first deposit is refused
  with `#referenceUnavailable(#noReadableSource)`.
- Utility pairs: the reference ratio is the ratio of the two hourly rates
  (no sources).
- An absent or expired hourly rate refuses the first deposit with
  `#referenceUnavailable(#rateUnavailable { token0; token1 })`. Hourly rates
  are valid 1 hour after the fetch plus 5 minutes of grace.

Depth and swap opening (DEX-2). Depth is measured at the pool's own price
from the current reserves: TTTI-T pairs = 2 x the USD value of the
non-TTTI-T side (TTTI-T is never counted at a fixed USD value); utility
pairs = the sum of both sides at the hourly rates. A side's USD value is
amount x usdE8 / 10^decimals, rounded down. This displayed depth is
unchanged. The 10 USD swap-opening threshold (`swapThresholdUsdE8`) uses
its own measure (`thresholdBasis`, `thresholdMeasuredUsdE8`): TTTI-T pairs =
10 USD of TTTI-T, i.e. the TTTI-T side valued at the pool price, which
equals the counterpart reserve at the oracle rate (half the displayed
depth); utility pairs = 10 USD of total depth (sum of both sides). A swap is
accepted only when that measure is at least 10 USD, the rate is
valid and the pool is neither removed nor in removal. The check runs at
every call: a pool below the threshold is refused with a clear message and
reopens as soon as the threshold is reached, and an active pool whose measure
falls back below it is closed again. A missing or expired rate refuses the
swap (`#rateUnavailable`). Adding liquidity is suspended while a pair
removal is announced or executing; voluntary withdrawals stay allowed
(positions have no lock).

Gotchas: a removed pool still reports acceptsWithdrawals = true (a pair
removal pays the owners itself);
approval is not a recommendation; the copied-symbol flag does not block a request;
the protocol places no price-linked order and creates no TTTI-T; permanent
liquidity is injected at the pool ratio without any price condition (see
Permanent liquidity).
OQL tables `dexPool` (primary key `id`) and `dexPairRequest` (primary key
`id`; columns include status, reason, poolId, decidedAt, copiedSymbolOf)
are read by controllers and app admins; requesters read their own
request rows.

## DEX deposits, internal balances and withdrawals (lot 2)

Supported tokens: exactly TTTI-T (this canister's ledger), ICP, ckBTC,
ckUSDC, ckUSDT (`DexToken` `#tttiT`, `#icp`, `#ckbtc`, `#ckusdc`,
`#ckusdt`, `#cketh`: ckETH is held and withdrawn like the others but has no pool). Amounts are each token's smallest units (TTTI-T, ICP and
ckBTC 8 decimals; ckUSDC and ckUSDT 6; ckETH 18). Timestamps (`createdAtTimeNs`)
are Nat64 nanoseconds since the epoch.

Deposit subaccount: each principal has one DEX deposit account `{ owner =
this canister; subaccount }` on every token's ledger. The 32-byte
subaccount is derived without any secret, so anyone can recompute it:
byte 0 = 0xDD, byte 1 = length of the principal's bytes, then the
principal's bytes, zero-padded to 32. The 0xDD tag differs from every
other subaccount of this canister and from the ASCII `DEX-POOL-<id>` and
`DEX-REQUEST-DEPOSIT-...` subaccounts. Deposits stay on the chain in that
account and are publicly visible.

Internal balances: per principal and token, `available` (usable) and
`reserved` (a withdrawal in flight). Balances and transfers are public:
liquidity positions are public and linked to the identifier on TTTI.
What is public for a position: the principal, the shares, the amounts and
the former lock fields (history only; no lock applies).

Queries (open to everyone, anonymous included):
- `getDexTokens() : [DexTokenInfo]`: token, symbol, ledgerId, decimals,
  fee (ledger fee), minimumDeposit and minimumWithdrawal (fee + 1).
- `getDexDepositAccount(owner) : DexAccount` for any principal.
- `getDexPoolAccount(poolId) : ?DexAccount` (null for an unknown pool).
- `getDexBalances(owner) : [DexBalanceView]`: one row per token (zero
  when nothing is held).
- `getDexTransfers(owner) : [DexTransferView]`: deposits and withdrawals,
  newest first, with n, direction, amount, ledgerAmount, fee, from, to,
  memoText, createdAtTimeNs, attempt, sends, status (`#inProgress`,
  `#needsReview`, `#completed(block)`, `#failed(text)`) and lastError.
  Not paged: kept for the existing frontend; prefer the paged query below.
- `getDexTransfersPage(owner, cursor : ?Nat, limit : Nat) :
  Page<DexTransferView>` (PTM-9f query, open to everyone, anonymous
  included): the same deposits and withdrawals as `getDexTransfers`
  (auction bid deposits left out), newest first, `{ items; nextCursor : ?Nat }`.
  The cursor is the transfer number `n`, global and unique across deposits
  and withdrawals: `cursor = null` returns the newest `limit` transfers,
  `cursor = ?c` those with `n` strictly below `c`. `limit` 0 means 50 and any
  `limit` above 100 is cut to 100. `nextCursor` is the `n` of the last returned
  transfer while older ones remain and null on the last page: pass it back
  unchanged. Each transfer appears exactly once across the pages, also when
  new ones are created between two calls. A query: no state change, safe to
  repeat.

Updates (signed-in caller; anonymous gets `#anonymous`):
- `depositToDex({ token; amount }) : Result<DexTransferView,
  DexDepositError>` (DD). First `icrc2_approve` this canister on the
  token's ledger for amount + one ledger fee. The canister calls
  `icrc2_transfer_from` from the caller's default account into the
  caller's deposit account with memo `TTTI-DD-<n>` (global n) and
  created_at_time set; the attempt is recorded before the call. Ok or
  `#Duplicate` credits `available` exactly once (`#completed(block)`); a
  ledger Err credits nothing. Errors: `#amountTooSmall { minimum }` (zero
  or not above the fee, no ledger call), `#transferInProgress`,
  `#insufficientAllowance { allowance; required }`,
  `#insufficientFunds { balance }`, `#ledgerError(text)`. An unreachable
  ledger returns `#ok` with status `#inProgress` (outcome unknown).
- `withdrawFromDex({ token; amount }) : Result<DexTransferView,
  DexWithdrawError>` (DW). Only the caller's own balance, always to the
  caller's default account, whatever the pool status. `amount` is reserved
  first; the ledger receives amount - fee with memo `TTTI-DW-<n>` and
  created_at_time set. Ok or `#Duplicate` is the final debit; a ledger Err
  gives the balance back. Errors (no ledger call): `#amountTooSmall
  { minimum }` (not above the fee), `#insufficientBalance { available }`,
  `#transferInProgress`; after the call `#ledgerError(text)`.
- One deposit or withdrawal in flight per principal and token; the lock
  is released on every exit.

Pair deposit refund (DQ): `approvePair` refunds the deposit minus one
ledger fee of the token it was paid in (ICP, ckBTC, ckETH, ckUSDC or ckUSDT;
TTTI-T for requests made when the deposit was 50_000 TTTI-T) from the
request deposit account of that token with memo `TTTI-DQ-<n>`
(n = the pair request number, i.e. the PairRequest id, never the global
transfer counter) and created_at_time, under one lock per request. The request's refundStatus
is `#none` (refused or pending), `#inProgress`, `#needsReview` or
`#refunded(block)` (refundBlock filled). Never refunded twice.

Retry and dedup: ledgers deduplicate on (memo, created_at_time). An
unknown outcome (rejected call) is resent identically by a 10-minute
timer (re-armed on every install and upgrade) for 23 h, then becomes
`#needsReview`. A DQ ledger Err opens a new attempt (`TTTI-DQ-<n>-<m>`,
n = the pair request number, m = attempt number, new created_at_time;
attempts already recorded keep their memo). Admin "To review" (`listTransfersToReview`) lists
DD, DW and DQ rows (kind `#DD`/`#DW`/`#DQ`; purchaseId = n, or the
pair request number for DQ). `markTransferArrived`: DD credits the balance once,
DW finalizes the debit, DQ marks the request refunded.
`markTransferNotArrived`: DD becomes `#failed` with no credit, DW gives
the balance back, DQ opens a new attempt sent by the timer.

Polling: poll `getDexTransfersPage` (first page) and `getDexBalances` every 10-30 s while
a row is `#inProgress`; it changes at most every 10 minutes after an
unknown outcome. Retry safety: a new `depositToDex` or `withdrawFromDex`
call is a new transfer with a new memo; do not repeat a call whose row is
still `#inProgress`. OQL tables `dexBalance` (primary key `key` =
`<principal>/<symbol>`) and `dexTransfer` (primary key `key` = `DD-<n>`,
`DW-<n>` or `DQ-<request id>`; memo, createdAtTime, sends, outcome,
block, status) are public.

Refused pair-request deposits: a refused request keeps its deposit, in the
token it was paid in. The 10-minute pass moves it, minus one ledger fee,
from the request deposit account of that token to the DEX custody account
of the token (memo `TTTI-RD-<pair request number>`) and counts it in the
permanent liquidity set-aside of that token, with a public journal line
(`accrued`). The router then rebalances it like the rest of the set-aside
(best route, at most 2 % from the hourly average) and `injectPermanent`
adds it at the pool ratio, with its own journal line. Nothing is added to a
pool on one side only, so a refused deposit never changes the price of any
pool. The move and the set-aside credit are recorded in the same step, so
each refused deposit is counted once; an unknown outcome is resent
identically for 23 h, then waits for review (the amount stays in the request
deposit account and stays owed by the reserve check). Pending requests and
approved requests (deposit refunded) are not touched. A refused request
deposited in TTTI-T (request made in an earlier version) follows the same path: moved from `DEX-REQUEST-DEPOSIT-TTTI-T-00001`
to the TTTI-T custody (a record `PairPayDeposit` with token `#tttiT` is
created when its move starts), counted in the permanent liquidity set-aside
of TTTI-T, rebalanced by the router and injected at the pool ratio. The
protocol creates no TTTI-T and places no price-linked order. TTTI-T deposits
fed before this change stay as history in the OQL table `refusedDepositFeed` (primary key
`requestId`; poolId, amount, fee, block, at; admin only). OQL table
`pairPayDeposit` (primary key `requestId`; token, setAsideAmount, moveSends,
setAsideAt; admin only) lists deposits paid in accepted tokens and their
move to the set-aside; `dexPairRequest` shows depositToken.

## DEX liquidity, positions and swaps (lot 3)

Units: token amounts, reserves and shares are base units (TTTI-T, ICP,
ckBTC 8 decimals = e8; ckUSDC, ckUSDT 6). USD values are USD x 1e8.
Timestamps (`createdAt`, `unlockAt`, `deadline`, `newUnlockAt`) are Int
nanoseconds since the epoch; durations (`lockDurationNs`) are Nat ns.
Fees, price impact and slippage are basis points (1 bps = 0.01 %).

Pool lifecycle: an approved pool starts `#filling` and stays open to
liquidity adds. Swap opening is dynamic and depends only on the threshold
measure (see Depth and swap opening above): measure >= 10 USD, a valid rate and no
removal. The `gauge` (currentUsdE8 = threshold measure, targetUsdE8 = 1_000_000_000,
remainingUsdE8, valueAvailable, missingRate { token0; token1 }) is kept for
display. TTTI-T is never counted at a fixed USD value. `PoolView` adds
reserve0, reserve1, totalShares, lockedShares, protocolFee0, protocolFee1,
`gauge`, `depth`, `guaranteedDepth { lockedPositionShares;
permanentShares; amount0; amount1; depth }` (since pool locks were removed:
the contract-held permanent shares only, lockedPositionShares = 0, with the
same depth rule),
`lockedFeesPaid0` / `lockedFeesPaid1` (cumulative set-aside fees credited to
formerly locked positions, history plus the last pot sharing), `swapThresholdUsdE8`, `swapState` and `removal`.
`#removed` (after the effective date of an announced removal): no adds or
swaps; the positions have been paid out. No instantaneous pool price is
used as an oracle; the protocol places no price-based order and creates no
TTTI-T.

Authentication: queries are open to everyone (anonymous included);
updates need a signed-in caller (anonymous gets `#anonymous`). The owner
of a position or balance is the caller principal derived against the
app's Internet Identity derivation origin (see above). There is no admin
function on other users' positions. All amounts move between internal
DEX balances (lot 2); no ledger transfer happens in these calls.

Rounding always favors the pool: counter amounts and fees round up;
minted shares, withdrawals and amountOut round down.

- `quoteAddLiquidity({ poolId; side; amount; counterAmount; slippageBps }) :
  Result<AddLiquidityQuote, AddLiquidityError>` (query, no change):
  isFirstDeposit, amount0, amount1, shares, lockedShares, totalSharesAfter,
  gaugeAfter, opensPool, counterSide, counterAmount (the computed amount of
  the other side), slippageBps, depthAfterUsdE8 and referenceCheck (first
  deposit only). Same computation as `addLiquidity`.
- `addLiquidityToPosition(positionId, args)`: same as `addLiquidity`, into
  one of the caller's positions of that pool (#positionNotFound,
  #notPositionOwner otherwise). The new shares join that free position
  (lending included). `lockDurationNs` > 0 is refused with `#locksRemoved`
  before anything is taken. PositionView.seniorityMultiplierBps is 0.
- `addLiquidity({ poolId; side; amount; counterAmount; slippageBps;
  lockDurationNs }) : Result<AddLiquidityResult, AddLiquidityError>`.
  `side` and `amount` fix one side; the other side is computed at execution
  at the pool ratio (ceil(amount x reserveOther / reserveSide)), after the
  funds have arrived: any shortfall of either pool token is first pulled
  from the caller's wallet into the internal balance by ICRC-2
  transfer_from (the caller must have approved this canister), then the
  pool ratio is read again. `counterAmount` is the amount the caller
  expects (the quote); the add is refused with `#slippageExceeded {
  expectedCounterAmount; actualCounterAmount; toleranceBps }` when the
  computed amount is outside the tolerance `slippageBps` (null = 50 =
  0.5 %, at most 10_000, else `#invalidSlippage { maximumBps }`). On
  refusal nothing is added and the funds stay in the internal balance,
  where they remain available; likewise any surplus of either side stays
  there (`surplus0`, `surplus1` in the result). First add (totalShares =
  0): `counterAmount` is required and fixes the ratio, which must be
  within 2 % of the reference ratio; there is no minimum amount; it mints
  floor(sqrt(amount0 x amount1)) shares, of
  which lockedShares (the shares holding the minimum locked amounts,
  rounded up, capped at half of the shares created, at least 1 when 2 or
  more shares are created) belong to the contract forever and are never
  withdrawable; the depositor receives the rest, never zero. Later adds: shares =
  min(amount0 x total / reserve0, amount1 x total / reserve1), rounded
  down. Each add creates its own free position, withdrawable at any time:
  `lockDurationNs` null or 0 is accepted; any value > 0 is refused with
  `#locksRemoved` before any funds move (pool locks were removed by
  migration 20261227_000000). There is no relay: the result's
  `relay { weight; relayWeight; shortenedWeight; positionsShortened;
  positionsFreed }` is all zero; it also carries the updated `pool`.
  isCreator = the caller had the admin role at add time. Suspended from
  the announcement of a pair removal (`#removalAnnounced { effectiveAt }`).
  Errors: `#anonymous`, `#poolNotFound`, `#poolRemoved`,
  `#removalAnnounced`, `#minimumsNotSet`, `#unsupportedToken`,
  `#zeroAmount`, `#counterAmountRequired`, `#insufficientBalance { token;
  available; required }`, `#belowMinimum` (kept in the type, never returned),
  `#slippageExceeded`, `#invalidSlippage`, `#referenceOutOfBand`,
  `#referenceUnavailable`, `#locksRemoved` (any lock request; `#lockTooShort`
  and `#lockTooLong` are kept in the type, no longer returned), `#zeroShares`,
  `#operationInProgress`. Retry safety: not idempotent; each success is a
  new position. Errors change no pool state; funds already pulled stay in
  the internal balance and are not pulled twice.
- `removeLiquidity(positionId) : Result<RemoveLiquidityResult,
  RemoveLiquidityError>`. Owner only, at any time, in every pool
  state (an announced removal and a removed pool included): positions
  have no lock, formerly locked ones included. Burns the
  position's shares and credits shares x reserve / totalShares of each
  token (rounded down) to the owner's `available` balances; the position
  is deleted. Errors: `#anonymous`, `#positionNotFound`,
  `#notPositionOwner`, `#poolNotFound` (`#positionLocked` kept in the
  type, never returned),
  `#operationInProgress`. Retry safety: a repeat after success returns
  `#positionNotFound`; never paid twice.
- `removeLiquidityToWallet(positionId) : Result<RemoveLiquidityToWalletResult,
  RemoveLiquidityError>`: removal and withdrawal in one call. Requires a
  signed (non-anonymous) caller; position owner only (the creator of a
  pool removing their own position included, same rules). Step 1 removes
  the position exactly as `removeLiquidity` (at any time, no lock, same
  pro-rata amounts rounded down, pool
  status unchanged; the minimum locked shares sqrt(A x B) stay with the
  contract forever). Step 2 sends each token, token0 then token1, from the
  token's DEX custody account to the caller's wallet account
  `{ owner = caller; subaccount = null }` (the caller principal as derived
  by the app's frontend) as an automatic wallet payout (WP, see "Automatic
  wallet payouts"): memo TTTI-WP-<n>, created_at_time, ledger fee deducted
  from the delivered amount. Amounts are token base units. Nothing is left
  for the caller to withdraw by hand.
  `RemoveLiquidityToWalletResult { positionId; poolId; shares; amount0;
  amount1; pool : PoolView; send0 : WalletSendOutcome; send1 :
  WalletSendOutcome }`. `WalletSendOutcome`: `#sent { token; transferN;
  blockIndex; netAmount }` (netAmount = amount - fee, carry included);
  `#retrying { token; transferN; netAmount; reason }` (known ledger Err or
  balance not reservable yet: the payout stays in progress and the 10-minute
  timer retries it with a new attempt until it arrives); `#pending { token;
  transferN; netAmount }` (unknown outcome: stays reserved, resent
  identically by the retry timer, "To review" after 23 h);
  `#carriedToNextSend { token; amount; fee }` (amount, carry included, at or
  below the ledger fee: kept as the caller's carry for that token and added
  to the next wallet payout of the same token); `#nothingToSend` (zero
  amount). `#keptInDex` is no longer returned (kept in the type for older
  clients). Errors (nothing
  removed): `#anonymous`, `#positionNotFound`, `#notPositionOwner`,
  `#poolNotFound`, `#operationInProgress`
  (another operation holds the position or the caller's token locks).
  Retry safety: a repeat after success returns `#positionNotFound`; the
  sends are deduplicated by memo and created_at_time, never paid twice.

### Automatic wallet payouts (WP)

- Every user payout is sent automatically to the owner's wallet account
  `{ owner; subaccount = null }`: liquidity withdrawal sides
  (`removeLiquidityToWallet`), auction returns (unserved bids, unserved parts,
  deposit excess, settlement failures), mint refunds, and a one-time send of
  the available DEX balances that existed before this version.
- Each payout reserves the internal DEX balance, then sends amount - fee
  (memo `TTTI-WP-<n>`, renewals `TTTI-WP-<n>-<m>`, created_at_time always
  set). Ok or `#Duplicate`: the reserved amount is debited, status
  `#completed(block)`. Known ledger Err or balance not reservable: stays
  `#inProgress`; the 10-minute timer opens a new attempt (new memo and
  created_at_time) until it arrives. Unknown outcome (reject, trap): resent
  identically; `#needsReview` 23 h after created_at_time, listed in the
  admin "To review" screen as kind `WP` (Arrived / Not arrived; Not arrived
  opens a new attempt).
- Carry: a payout whose amount is at or below the ledger fee is not sent;
  it stays reserved for the owner as a per-owner per-token carry and is added
  to that owner's next wallet payout of the same token. Carries are never
  part of the available balance.
- One-time balance send: after the upgrade the timer sends once every
  available DEX balance above the ledger fee to its owner's wallet (amounts
  at or below the fee become the owner's carry). Recorded, it never runs
  twice. Total supply and ledger blocks are unchanged.
- `getMyWalletPayouts() : MyWalletPayouts` (query, signed-in caller; the
  anonymous principal gets empty lists): `{ payouts : [WalletPayoutView];
  carries : [WalletCarryView] }`. `WalletPayoutView { n; token; amount;
  netAmount; fee; carryIncluded; source; status; sends; attempt; lastError;
  createdAt }` (newest first, at most 50; amount = debited incl. carry;
  createdAt in ns); `source : WalletPayoutSource` = `#liquidity { poolId;
  positionId }`, `#mintRefund { mintId }`, `#auctionReturn { bidId }` or
  `#balanceSweep`; `status : DexTransferStatus`. `WalletCarryView { token;
  amount; fee }`. Poll every 10-30 s while a payout is `#inProgress`.
- `withdrawFromDex` (DW) stays available for internal balances (one-click
  mint from a DEX balance, balance left after a swap).
- OQL: tables `walletCarry` and `dexTransfer` (kind `WP`) expose these.
- `extendLock(positionId, newUnlockAt : Int) : Result<ExtendLockResult,
  ExtendLockError>`: kept for compatibility. Pool locks were removed, so it
  always returns `#err(#locksRemoved)` and changes nothing, for any caller
  and any arguments. The other `ExtendLockError` variants and
  `ExtendLockResult` remain in the types and are no longer returned. Retry
  safety: every call is the same refusal.
- Positions are public: `getDexPosition(positionId) : ?PositionView`,
  `listPoolPositions(poolId)`, `listDexPositionsOf(owner)`. A PositionView
  has id, poolId, owner (principal), shares, amount0, amount1 (pro rata,
  rounded down), token symbols, createdAt, lockDurationNs, unlockAt,
  lockStartedAt and relayReceivedNs (stored history of the former locks),
  isCreator, unlocked = true, withdrawable = true, locked = false,
  remainingNs = 0, and feesCollected0 / feesCollected1 (set-aside LP fees
  credited to the position, per pool token). The contract-owned
  lockedShares have no position.
  A position is public and linked to the identifier on TTTI: principal,
  shares and amounts. Only observed yield is mentioned:
  the fees actually earned by a position, stated as a recorded fact (the
  LP part of each swap fee is shared as described in the swap fees below).
- Daily sharing of the LP fee pots (last sharing only). Swaps add nothing to
  the pots any more; the pot pending at the release of the locks is shared
  one last time, then the pots stay empty. Queries (no caller needed except the
  last one):
  `getDexPendingPots() : [PendingPotView]` and `getDexPendingPot(poolId) :
  ?PendingPotView` (null when the pool does not exist): poolId, pending0 and
  pending1 (the pot of the next sharing, in the pool's two tokens, base
  units), dayStart, nextSharingAt (ns since epoch) and sharingRunning (true
  while the sharing of the previous pot has slices left).
  `getDexEstimatedShare(positionId) : ?EstimatedShareView` (null when the
  position does not exist) and `getMyDexEstimatedShares() :
  [EstimatedShareView]` (the caller's positions; empty for an anonymous
  caller): positionId, poolId, owner, weight, lockedNs (ns locked so far in
  the current day), dayFractionBps (lockedNs as basis points of one day),
  estimated0 and estimated1 (the share the position would receive if the
  pending pot were shared now; 0 for a free position) and nextSharingAt.
  Rule: once a day the day roll freezes the pending pot of every pool and
  starts its sharing, then each pool is shared in slices of at most 5 000
  positions per message (a first pass sums the products, a second pass
  credits them). For this last sharing the weight of a position is capital (its shares) x
  (1 + sqrt(time served / 5 years)), time served = now - lockStartedAt
  capped at 5 years, taken at the start of the day or at the
  start of the lock when the lock begins during the day; a position's
  product is weight x the fraction of the day it was locked, up to the
  release (unlockAt, set to the upgrade time by the migration), and its share
  is floor(frozen pot x its product / sum of the products of the pool),
  credited to the owner's internal DEX balance in the pool's two tokens and
  added to feesCollected0/1 and to the pool lockedFeesPaid0/1. The total paid
  does not depend on the slice size. A position removed during the day keeps
  its product, and its share is paid to its owner at the next sharing. The
  rounding remainder goes to the pool reserves; when no position was locked
  during the day the whole pot goes to the pool reserves. The pot amounts
  are outside the pool reserves and are counted as owed by the reserve
  checks and the custody sweep. The day roll and the slices are run by a
  canister timer (checked hourly and one minute after every install and
  upgrade; the roll itself happens once a day, at the first check after
  nextSharingAt, which is anchored to the previous boundary). `startDexDayRoll() : DayRollReport`
  (rolled, dayStart, nextSharingAt, poolsStarted) and `runDexPotSlice(poolId)
  : PotSliceReport` (poolId, phase, processed, more, paid0, paid1) are
  callable from outside by an admin only; the first does nothing before
  nextSharingAt, the second does nothing when no sharing runs for the pool,
  so a repeated call has no extra effect. The OQL entities `dexPoolPot` and
  `dexPositionLock` are public; `dexUnpaidShare` (owner and pool) is
  readable only by its owner.
- `quoteSwap(poolId, tokenIn, amountIn, slippageBps) : Result<SwapQuote,
  SwapError>` (query): tokenOut, amountOut, fee, lpFee, protocolFee,
  feeBps, priceImpactBps (versus the reserve ratio, rounded up),
  slippageBps, minimumReceived = floor(amountOut x (10_000 - slippageBps)
  / 10_000) and maxDeadlineNs (now + 5 minutes). slippageBps <= 10_000.
- `swap(poolId, tokenIn, amountIn, minAmountOut, deadline : Int) :
  Result<SwapResult, SwapError>`. Exact input from the caller's internal
  balance, constant product v2: fee = ceil(amountIn x feeBps / 10_000),
  amountOut = floor(reserveOut x net / (reserveIn + net)) with net =
  amountIn - fee. Fee: 30 bps on the 7 starting pairs; added pairs use their
  tier (5, 30 or 100 bps). Of each fee, 70 % (lpFee) is for LPs: the whole
  lpFee stays in the pool reserves, pro rata to shares (nothing is added to
  the pending pot since pool locks were removed).
  A swap no longer reads or changes any position: it only changes the pool
  reserves and the protocol fee. Only fees actually paid
  are shared. The LP share of routed (0.1 %) fees is credited in full pro
  rata to the shares of all positions. 30 % (protocolFee = floor(fee x 30 / 100)) is added to
  protocolFee0 / protocolFee1, kept outside the reserves and not used in
  pricing until it is added as permanent liquidity (see Mint revenue). Refused with no state change when
  amountOut < minAmountOut (`#slippageExceeded { amountOut; minAmountOut
  }`), when now > deadline (`#deadlineExceeded { deadline; now }`) or when
  deadline > now + 5 minutes (`#deadlineTooFar { maximum }`). Other errors:
  `#anonymous`, `#poolNotFound`, `#depthBelowThreshold { depthUsdE8;
  thresholdUsdE8 }` (threshold measure under 10 USD: the swap reopens as soon as the
  threshold is reached), `#rateUnavailable` (a needed hourly rate is absent
  or expired), `#removalInProgress { effectiveAt }` (pair removal announced
  or running), `#poolRemoved`, `#unsupportedToken`, `#tokenNotInPool`,
  `#zeroAmount`,
  `#invalidSlippage { maximumBps }` (quote), `#insufficientBalance {
  available }`, `#insufficientLiquidity`, `#operationInProgress`. Retry
  safety: not idempotent; each success is a new swap, but the deadline
  bounds a late resend to 5 minutes and minAmountOut bounds its price.

Concurrency: one operation at a time per position and per owner token;
a concurrent call returns `#operationInProgress`. Polling: re-read
`getDexPool` / `quoteSwap` before each swap; reserves change with every
swap and add. OQL table `dexPool` adds reserve and share columns; table
`dexPosition` (primary key `id`; poolId, owner, shares, createdAt,
lockDurationNs, unlockAt, isCreator, lockStartedAt, relayReceivedNs (lock
history only), withdrawable (always true),
feesCollected0, feesCollected1) is public; `dexPool` also has
lockedFeesPaid0 and lockedFeesPaid1.

## Mint revenue: current rule, earlier records (history) and liquidity injections

Current rule: 1% of the amount paid on a mint goes to the creator after the
cycles reserve share (see Liquidity mint and Creator fees); the rest forms
the minter's position and the Guarantee reserve part. Nothing accumulates in the contract
and no endpoint withdraws mint revenue. The sub-sections below describe the
earlier model of mints made before the liquidity mint (the amount paid was
split into a mint fee, `feeAmount`, and an owner share, `netAmount` = cost -
feeAmount) and the history, balances and endpoints
that remain from it. Both stayed in the paid token (BTC counts as ckBTC).
No TTTI-T was created for pools, no order depended on the TTTI-T price and
nothing was sent to the cycles
reserve. Token keys are "icp", "ckbtc", "ckusdc", "ckusdt".

### Receiving wallets (admin, one per pay token)

- The admin sets one receiving wallet per pay token (#icp, #ckbtc,
  #ckusdc, #ckusdt). BTC mints are ckBTC mints and use the ckBTC wallet.
  No wallet is derived from a login principal.
- `setReceivingWallet(token, account : Account) : Result<ReceivingWalletView,
  TreasuryError>` (admin update): validates and stores the wallet, records
  a wallet change (History filter Destination) and, on the first
  configuration of the token, starts its one-time settlement and sends its
  first legs in the same call. Errors, nothing stored: `#notAdmin`,
  `#anonymousOwner`, `#invalidSubaccount` (not 32 bytes), `#contractAccount`
  (any account of this canister, the fee account included). Retry safety:
  repeating the same call records another wallet change and changes
  nothing else; a later change only affects later sends, never a
  completed settlement or an attempt already recorded.
- `getReceivingWallets() : Result<[ReceivingWalletView], TreasuryError>`
  (admin query): every pay token `{ token; wallet : ?Account (null = not
  configured: mints in this token are refused); accountText : ?Text (ICRC-1
  textual account); setAt : ?Int (ns); setBy : ?Principal }`.

### Direct owner send at each mint (earlier model, history)

- These sends applied to mints made before the liquidity mint; new mints
  make none. The records and the endpoints below stay readable.
- Every mint path (`convertDeposit`, `convertDepositWith`, BTC purchase
  finalization) first checks the wallet of the paid token. Without one it
  returns `#receivingWalletNotConfigured { token }` before any ledger call:
  no funds taken, no reservation, no trace. A BTC deposit refused this way
  keeps its ckBTC in the deposit subaccount (`errorKind`
  `#receivingWalletNotConfigured`) and is converted by a later check once
  the ckBTC wallet exists.
- After delivery, the owner share `net` is recorded as an owner send (OW,
  source `#mint(conversionId)`, memo `TTTI-OW-<n>`, `created_at_time` set)
  before the first await and sent at once from the default account to the
  wallet: the wallet receives `net - ledger fee` (a share not above the
  ledger fee is not sent). Lib/retry.mo rules: Ok or `#Duplicate` =
  `#sent(block)`; a known Err opens a new attempt; an unknown outcome is
  resent identically by the 10-minute retry timer for 23 h, then goes to
  To review as `#OW`. The buyer's credit is never undone by these sends.
- Nothing accumulates in the contract: there is no withdraw endpoint
  (`withdrawTreasury` and `getTreasuryBalances` were removed).

### Dedicated mint fee account (legacy, never withdrawable)

- In the earlier model, the mint fee of each mint, minus the ledger fee, was moved from the
  default account to `{ owner = <this canister>; subaccount = <fixed
  32-byte fee subaccount> }` on the paid token's ledger (FeeMove, memo
  `TTTI-ST-<n>`, same retry rules, To review as `#ST`) and the moved amount
  is redistributed by the established rule (half A to the LPs of the
  least liquid TTTI-T pair of that token, half B set aside for permanent
  liquidity; see below). No endpoint, admin included, can withdraw it.
- `getMintFeeAccount() : Result<FeeAccountView, TreasuryError>` (admin
  update call, it reads the ledgers): `{ owner; subaccountHex; accountText;
  tokens : [{ token; balance : ?Nat (null = read failed); received (sent
  moves); setAside; redistributedToLps; injected }]; readAt }`. Read-only.

### One-time settlement (per token)

- Starts when the token's wallet is first configured (then continued by a
  10-minute settlement timer, lock `SETTLEMENT`, re-armed on every install
  and upgrade, waiting while sales are paused). Legs, each recorded before
  its send: `#ownerAccumulated` (earlier accumulated owner shares in the
  default account, counter cleared) and `#ownerMintTreasury` (legacy
  MINT-TREASURY balance minus unsettled withdrawals and minus its fee part)
  go to the wallet as OW sends with source `#settlement`; `#feePending`
  (set-aside and unclaimed LP mint-fee amounts) and `#feeLegacy` (fee part
  of the legacy MINT-TREASURY) go to the fee account as ST moves. Each
  leg's ledger fee is deducted from it (for `#feePending`, from the
  set-aside amount); a leg not above the ledger fee is not sent. LP
  credits are unchanged. A completed settlement is never sent again, even
  after a wallet change.
- `getSettlementStatus() : Result<[TokenSettlementView], TreasuryError>`
  (admin query): per token `{ token; status (#pendingWallet | #sending |
  #sent([blocks]) | #failed(text) | #toReview); destination; ownerAmount;
  feeAmount; legs : [{ purpose; amount; destination; status; block;
  memoText }]; startedAt; completedAt; lastError }`. Poll at most every
  30 s; it changes when a leg is sent or at the 10-minute pass.

### Revenue history reads (admin)

- `listOwnerSends(offset, limit) : { items; total; offset }` (admin query,
  newest first, limit capped at 100): every OW send. Item: `{ id; token;
  amount; fee; destination; source (#mint(conversionId) | #accumulated |
  #treasurySweep | #withdrawal { by; from } | #settlement { from });
  status (#pending | #sent(block) | #needsReview | #failed(text)); block;
  memoText; createdAtTimeNs : nat64; attempt; sends; lastError; createdAt;
  updatedAt }`.
- `listTreasuryWithdrawals(offset, limit)` (admin query, newest first,
  limit capped at 100): earlier admin withdrawals (history; no new entry).
- `getOwnerAccumulated() : [{ token; amount }]` (admin query): amounts
  still counted as accumulated (0 once settled).
- `getTreasurySweepStatus() : TreasurySweepView` (admin query): record of
  the earlier one-time sweep (history; it no longer starts).
- Owner sends and fee moves wait while sales are paused.

### Unified admin history

- `listAdminHistory(filter, token : ?HistoryToken, offset, limit) :
  Result<HistoryPage, HistoryError>` (admin query; `#err(#notAdmin)`
  otherwise). `filter`: `#all | #mintDeposit | #revenueSent | #refund |
  #redemption | #swap | #liquidity | #destination | #reserveTopUp`; `token`:
  `#icp | #ckbtc | #ckusdc | #ckusdt | #cketh | #tttiT` or null for every token.
  Rows are newest
  first; `limit` 0 means 25 and is capped at 100; page with `offset`.
  Page: `{ items; total (rows matching the filter); offset; limit }`. Row:
  `{ id ("<prefix>-<id>", unique across kinds; prefixes CV, RF, BD, BR,
  OW, GR, RS, LP, IN, RD, ST, WC, DH, RT); kind; token; amount (base units);
  counterparty : ?Text; status; memo; block; timestamp (ns); detail }`.
  `#reserveTopUp` rows (id `RT-<n>`) are the admin Guarantee reserve top-ups
  (`topUpGuaranteeReserve`): token, amount, admin principal as counterparty,
  memo `TTTI-RT-<n>`, ledger block and time.
  Swap rows are routed swaps only (native pool swaps have no per-swap
  record); liquidity removals have no stored record. Built from stored
  records at each call; read-only and safe to poll.

### Earlier mint fee: LP balances and set-aside amounts

- The mint fee routing no longer runs for new mints. Existing LP claimable
  balances, claims and set-aside amounts stay readable, and balances stay
  claimable. The routing below describes how that history was produced.
- The fee (minus the paid ledger's fee when it was moved first, as for
  BTC mints) is routed at delivery, in the paid token, to the TTTI-T pair
  of that token with the lowest USD liquidity: half A (floor(fee / 2)) to
  that pair's LP positions pro rata to their shares (to the set-aside
  amount when the pair has no LP, rounding remainders included), half B
  to the set-aside amount. The routing is accounting on the amount moved
  into the mint fee account (above).
- `getMyMintFees() : { balances : [{ token; claimable; claimed }]; claims :
  [{ n; token; amount; createdAt; memoText; status }] }` (query; anonymous
  gets empty lists).
- `claimMintFee(token) : #ok(MintFeeClaimView) | #err(ClaimMintFeeError)`
  (signed caller): claims the whole claimable balance of `token`; the
  caller receives amount - ledger fee at `{ owner = caller; subaccount =
  null }` on that token's ledger, memo `TTTI-MF-<n>`, `created_at_time`
  set, recorded before the first await. Errors: `#anonymous`,
  `#nothingToClaim`, `#belowLedgerFee { fee }`, `#claimInProgress` (one of
  the caller's claims of that token is in progress or to review). Unknown
  outcome: identical resend for 23 h, then To review (`#MF`); a known
  ledger Err returns the amount to the claimable balance. Retry safety: a
  repeat after success returns `#nothingToClaim`.
- `getSetAsideAmounts() : [SetAsideView]` (public query): `{ token; amount;
  valueUsdE8 : ?Nat (null = rate missing or expired); thresholdUsdE8
  (1_000_000_000 = 10 USD = 0.001 TTTI-T); totalReceived; totalInjected;
  lastInjectionAt; targetPoolId }`.

### Liquidity injections

- A 10-minute timer checks each set-aside amount. When it is worth at
  least 10 USD (0.001 TTTI-T) at a valid stored rate, 50 % is swapped into
  TTTI-T with bounded slippage (at most 100 bps below the quote) and the
  TTTI-T is paired with the other 50 % as permanent locked liquidity
  (contract-held shares, no position, never withdrawable) in the native
  TTTI-T pair. Venue: ICPSwap while the native pair is not open (TTTI-T
  withdrawn to subaccount "DEX-INJECTION-TTTI-T-00000000001"), else the
  native pool. A missing or expired rate means waiting; never conditioned
  on the TTTI-T price; one pass at a time.
- `listLiquidityInjections(offset, limit) : { items; total; offset }`
  (public query, newest first, limit capped at 100). Item: `{ id; token;
  poolId; amountIn; swapAmountIn; pairAmountIn; venue (#icpswap(pool) |
  #native(poolId)); minTttiOut; tttiReceived; liquidityShares; used0;
  used1; status (#swapping | #addingLiquidity | #completed | #needsReview
  | #failed(text)); error; startedAt; updatedAt }`. An injection
  interrupted by an upgrade becomes `#needsReview` with its amounts kept.

### Native swap fees

- 70 % of each native swap fee stays in the reserves for LPs; 30 % is the
  protocol share, split two thirds to the creator (credited to the creator
  holdings, see Creator fees) and one third to permanent liquidity (set
  aside per token and injected into the least liquid TTTI-T pool as
  contract-locked shares, see Permanent liquidity). Nothing is recycled
  into the same pool and nothing goes to cycles.
  `getProtocolLiquidity()` (public) shows the protocol-owned shares.

### Admin data, polling and gotchas

- `getUpgradeReadiness` adds `ownerSendsInFlight : [Nat]` (pending OW ids,
  every source), `revenueSendsInFlight : [Nat]` (pending OW ids with
  source `#mint` or `#settlement`), `settlementsInFlight : [Text]` (token
  keys whose settlement is `#sending`),
  `sweepStatus`, `mintFeeClaimsInFlight : [Nat]` (claims `#inProgress`) and
  `injectionsInFlight : [Nat]` (`#swapping` / `#addingLiquidity`). Before
  an upgrade wait until these lists are empty.
- OQL tables: `ownerSend` (settlement and legacy withdrawals included),
  `treasurySweep`, `receivingWallet`, `walletChange`, `revenueSettlement`,
  `feeMove`, `mintFeeRouting`, `routerRedirect` (admin only); `mintFeeBalance`, `mintFeeClaim` (owner
  or admin); `setAsideAmount`, `liquidityInjection` (public).
- Poll `getMyMintFees`, `listOwnerSends` and `getSetAsideAmounts` every
  10-30 s at most; they change at most every 10 minutes after a mint.
- Timers re-armed on every install and upgrade: retries (FW / SH / RF / OW
  / SR / ST) every 10 minutes, the settlement pass every 10 minutes, DL /
  MF retries, refused-deposit set-aside, pool fee splits and injections every 10
  minutes, price
  samples every 5 minutes.
- A wrong "Not arrived" on OW, ST or MF sends again: check the ledger for
  the memo first.
- Configure every receiving wallet before opening mints in that token:
  until then the mint is refused with `#receivingWalletNotConfigured`.

## DEX lot 4 history: DC, cycles share and weekly allocation (read-only)

DC batches, the dynamic cycles share, the DL bonus credited from swap
fees and the weekly allocation no longer run since the mint revenue
correction. Their records stay readable as history; bonuses already
earned stay claimable with `claimLpBonus`; ICP held for cycles stays
recorded. The descriptions below describe how that history was produced.
All constants below are fixed in the code; no endpoint changes them. The
protocol places no price-linked order and creates no TTTI-T, and permanent
liquidity is injected at the pool ratio without any price condition (see
Permanent liquidity). Figures are observed values only;
no yield projection is computed.

### Cycles autonomy (admin)

- Samples: the 6-hour cycles timer records `{ at; cyclesBalance;
  toppedUpCycles }` (also after each top-up). Consumption between two
  samples = previous balance + toppedUpCycles - balance. Samples are kept
  31 days (at most 500); an average needs a span of at least 6 hours.
- Autonomy (days) = (cycles balance + reserve ICP converted at the CMC
  rate) / max(7-day average, 30-day average) cycles per day. Null while no
  average exists. Target: 90 days.
- `getCyclesAutonomy() : AutonomyView` (admin; trap `Unauthorized: only the
  administrator can read the cycles autonomy`): computedAt, cyclesBalance,
  reserveBalanceE8s, reserveCyclesEstimate : ?Nat, totalCycles,
  avg7dCyclesPerDay : ?Nat, avg30dCyclesPerDay : ?Nat, autonomyDays : ?Nat,
  targetDays (90), sampleCount, oldestSampleAt : ?Int.
- Cycles share (history; swap fees no longer feed the cycles reserve; basis
  points of the former pool protocol share):
  between 500 (5 %) and 4000 (40 %); 4000 below 45 days of autonomy, 500
  above 180 days, linear in between. Adjusted at most once a day, by at
  most 1000 bps (10 percentage points) per adjustment; starts at 4000.
  `getCyclesShare() : CyclesShareView` (admin, same trap): shareBps,
  targetShareBps, minShareBps, maxShareBps, lowAutonomyDays,
  highAutonomyDays, maxStepBps, minAdjustIntervalNs, lastAdjustAt,
  nextAdjustAfter, autonomyDays. `getCyclesShareHistory() : [ShareChange]`
  (admin, same trap; newest first): `{ at; oldShareBps; newShareBps;
  autonomyDays }`.

### Split of the protocol share of each swap fee (history)

Until PTM-4, swaps kept the protocol share of each fee in
pool.protocolFee0/1 (lot 3). Every hour the
DC check moves them into per-pool buckets, in this order: 1) recycling
= ceil(amount x 10 %) (fixed, in favour of the pool); 2) cycles =
min(rest, floor(amount x cyclesShareBps / 10_000)); 3) bonus = the rest,
TTTI-T pairs only (utility pairs: cycles = rest, no bonus). Recycle
buckets are added as protocol liquidity at the pool ratio; the part beyond
the ratio waits in the bucket.

### DC batches (fee conversion to ICP)

- A batch runs when 1 day has passed since the last one (`#daily`) or when
  the ICP-equivalent waiting reaches 1 ICP (100_000_000 e8s,
  `#threshold`); checked every hour. Non-ICP cycles/bonus amounts are
  converted fee-free in the app's own pool with ICP. Reference price: the
  average of the pool reserve samples (taken every 5 minutes) of the last
  60 minutes, covering at least 30 minutes; no conversion before that.
- 2 % rule: a leg whose execution output deviates more than 200 bps from
  the reference output is not converted and waits for the next batch
  (status `#waitingPriceDeviation`).
- Every conversion moves on the ledgers (memo `TTTI-DC-<n>`): a fee token
  from another pool is sent from its `DEX-POOL-<id>` subaccount into the
  converting ICP pool subaccount (minus that ledger's fee), and the ICP
  output minus the 10_000 e8s ledger fee is sent from the converting pool
  subaccount to the protocol fee account `{ owner = <this canister>;
  subaccount = "DEX-PROTOCOL-FEES-ICP-0000000001" }`; ICP fees go there
  directly. Pool reserves change only by what enters or leaves their
  subaccount. When a leg arrives, its bonus ICP is credited to the DL bonus
  and its cycles ICP was held in the protocol fee account and later sent
  on (memo `TTTI-DC-<n>`); this no longer happens. Legs that get a known ledger Err get a new attempt from
  the retry timer. A cycles send that gets a known ledger Err is closed
  (`#failed`) and its ICP stays held for the next batch; a weekly send
  (batchId 0) gets a new attempt from the retry timer.
- `listDcBatches() : [DcBatch]` (admin; trap `Unauthorized: only admins can
  read the DC batches`; newest first): `{ id; at; trigger (#daily |
  #threshold); legs : [{ poolId; tokenSymbol; amountIn;
  referenceIcpOutE8s; executionIcpOutE8s; deviationBps; converted }];
  toCyclesE8s; toBonusE8s; status (#nothingToConvert |
  #waitingPriceDeviation | #sending | #sent(block) | #needsReview |
  #failed(reason)) }`.

### DL bonus of locked LPs (TTTI-T pairs, history)

- Pool locks were removed: no position is locked any more, so no new
  weight accrues; already credited claimable amounts stay claimable.
- Former rule: eligible were locked positions of TTTI-T pairs. Weight = position value in
  ICP e8s (average price) x min(remaining lock, 5 years) / 5 years. Each
  credit is split by weight, rounded down; the remainder stays
  undistributed and is added to the next credit.
- `getMyLpBonus() : LpBonusView` (query; anonymous gets an all-zero view):
  `{ claimableE8s; claimedE8s; positions : [{ positionId; poolId;
  valueIcpE8s; remainingLockNs; weight }]; claims : [{ n; amountE8s;
  createdAt; memoText; status }] }`. Observed amounts only.
- `claimLpBonus() : ClaimBonusResult` (signed caller): claims the whole
  claimable amount; the caller receives it minus the 10_000 e8s ICP fee at
  `{ owner = caller; subaccount = null }`, memo `TTTI-DL-<n>`, from the
  protocol fee account. Minimum claim: 2 x ICP fee = 20_000 e8s. Errors:
  `#anonymous`, `#nothingToClaim`, `#belowMinimum { minimumE8s }`,
  `#claimInProgress` (a claim of the caller is in progress or to review).
  The claim is recorded before the first await; an unknown outcome is
  resent identically for 23 h, then goes to To review; a known ledger Err
  returns the amount to the claimable bonus. Retry safety: a repeated call
  while one is open returns `#claimInProgress`; after success
  `#nothingToClaim`.

### Protocol liquidity (locked forever)

- Recycled fees and weekly treasury amounts are added at the pool ratio,
  with no swap, never into an empty or not yet open pool. Shares rounded
  down, amounts used rounded up. The shares count in pool.totalShares with
  no position and have no withdrawal path.
- `getProtocolLiquidity() : [ProtocolLiquidityView]` (public query): `{
  poolId; token0Symbol; token1Symbol; shares; totalShares; amount0;
  amount1 (current pro-rata share of the reserves); fromFees0; fromFees1;
  fromTreasury0; fromTreasury1; lastAddedAt : ?Int }`.

### Weekly allocation of the mint treasuries (admin read, history)

- Checked daily, runs at most once per 7 days. It reads the live mint
  treasury balances, the autonomy, cycles per day = max(7-day, 30-day
  average) and the live CMC rate (else the last known estimate).
- Rules: the accumulated stock at the first run is paid out at most 1/12
  per week. Below 90 days of autonomy, treasury ICP was first set for
  cycles (memo TTTI-DC); this no longer runs. ICP beyond about 100 days is surplus:
  50 % to the DL bonus, 50 % fixed protocol liquidity at the pool ratio
  with no swap, preferably in the utility pairs (ckBTC/ICP, ckUSDC/ICP,
  ckUSDT/ICP). TTTI-T pairs receive fixed liquidity only from TTTI-T
  fees; no TTTI-T is created for them and no order depends on the price
  (the mint fee buys TTTI-T without any price condition, see Mint revenue).
  Amounts beyond the ratio
  or without an open pool wait for the next week.
- `getLastWeeklyAllocation() : ?WeeklyAllocation` and
  `listWeeklyAllocations() : [WeeklyAllocation]` (admin; trap
  `Unauthorized: only admins can manage the treasury`): `{ id; at;
  autonomyDays; treasuryBalances; stockPayoutCap; toCyclesReserveE8s;
  surplusE8s; toBonusE8s; toLiquidity; poolAdds : [{ poolId; amount0;
  amount1; shares }]; skipped : [{ poolId; reason }]; waiting; note }`.
  TokenAmounts are `{ icp; ckbtc; ckusdc; ckusdt }` in base units (no ckETH column: ckETH revenue is not held by the legacy mint treasury).

### Lot 4 transfers, retry and gotchas

- DC and DL sends use the shared retry rule (recorded before the first
  await, memo `TTTI-DC-<n>` / `TTTI-DL-<n>` with `-<m>` on later attempts,
  `created_at_time` always set, identical resend every 10 minutes for 23 h,
  then To review as `#DC` / `#DL`). One lock per send.
- Timers today (re-armed on every install and upgrade): price samples every
  5 minutes, DL / MF retries (and resends of recorded DC attempts) every 10
  minutes, cycles every 6 hours. No DC check and no weekly check run.
- Price samples, buckets, batches, claims and allocations are stable state
  and survive upgrades. A new pool has no average price for 30 minutes.
  With no autonomy value yet, the target cycles share is 4000 bps.

## DEX router: native pool or ICPSwap (lot 5)

- `quoteRoutedSwap({ tokenIn; tokenOut; amountIn; slippageBps })` (update
  call, signed-in callers only, changes no state) works on a registry pair. It
  compares the native pool (its fee tier, 0.3 % for the 7 starting pairs,
  internal balances, no ledger fee) with the ICPSwap pool of the same pair
  found through the ICPSwap factory (ICPSwap's own fee, plus a 0.1 % protocol
  fee taken from the input before the ICPSwap swap, plus the input and output
  ledger fees). It returns exactly one `route` (`#native { poolId }` or
  `#icpswap { poolCanisterId }`), the amount received net of every fee, the
  fees, `minimumReceived = amountOut x (10_000 - slippageBps) / 10_000`, the
  other route in `alternative` for information, `reason` and `maxDeadline`
  (now + 5 min, ns). On equal amounts the native route wins.
- A native pool that is empty, below the 10 USD swap-opening threshold or too shallow
  (`reason = #nativeUnavailable`) goes through ICPSwap. With no ICPSwap pool or
  quote only an open native pool is offered (`#icpswapUnavailable`). With
  neither: `#noRouteAvailable`. Not a registry pair: `#pairNotFound`; a pair
  removed by the admin is refused on both routes with `#pairRemoved`.
- `routedSwap({ tokenIn; tokenOut; amountIn; minAmountOut; deadline; route })`
  runs the whole order on the given route only (never split). It is refused
  with no change when `now > deadline` (`#deadlineExceeded`), when
  `deadline > now + 5 min` (`#deadlineTooFar`), when the expected amount is
  below `minAmountOut` (`#slippageExceeded`), on `#insufficientBalance`, and
  with `#routeMismatch { expected }` when the route is not the pair's native
  pool or the factory's ICPSwap pool of the pair. `#operationInProgress` while
  a deposit, withdrawal or swap of the caller holds either token.
- Both routes debit the caller's internal DEX balance of `tokenIn` and credit
  `tokenOut` to the internal balance. ICPSwap route steps: record and debit,
  IR transfer from the caller's DEX deposit subaccount to the ICPSwap pool's
  deposit subaccount of this canister, `deposit`, `swap` with
  `amountOutMinimum = minAmountOut + output ledger fee`, `withdrawToSubaccount`
  of the output to the caller's DEX deposit subaccount, then credit.
- Every ledger move of the ICPSwap route made by this canister carries memo
  `TTTI-IR-<n>` (global n) and `created_at_time`. An unknown outcome is resent
  once with the same memo and time (deduplicated by the ledger).
- Errors after the record: `#icpswapFailed { id; message; fundsReturned }`. A
  refused IR transfer or a failed ICPSwap swap returns the input to the
  internal balance (`fundsReturned = true`; after a deposit only what ICPSwap
  gives back net of ledger fees, plus the 0.1 %). `#outcomeUnknown { id }`: the
  swap is `#needsReview` and listed in To review as kind `#IR`
  (`purchaseId` = routed swap id). Arrived at the withdrawal stage credits
  the expected output; earlier, the input stayed on ICPSwap and only the 0.1 %
  is credited back. Not arrived (only for the IR transfer itself) credits the
  whole input back.
- The 0.1 % of a completed ICPSwap route goes to the pair's native pool: 70 %
  credited to its LPs' internal balances pro rata on their position shares,
  30 % (plus rounding dust) is the protocol share, split like the native
  swap fee protocol share: two thirds to the creator holdings, one third to
  permanent liquidity (set aside, rebalanced on the best route, then
  injected). With no LP in the native
  pool, the 70 % goes to the LPs of the least liquid TTTI-T pool (pro rata
  on their shares, recorded per pool in OQL table `routerRedirect`); if that
  pool has no LP either, the 70 % is set aside per pool and paid to the LPs
  once the first LP arrives (checked on every routed swap and every 10
  minutes).
- `getMyRoutedSwaps(cursor : ?Nat, limit : Nat) : Page<RoutedSwap>` lists the
  caller's own routed swaps (both routes), newest first, one page (see
  "Pagination, batches and the in-flight index"). Admin only
  (`#err(#notAuthorized)` otherwise): `adminListRoutedSwaps(cursor : ?Nat,
  limit : Nat) : Result<Page<RoutedSwap>, RouterAdminError>` (ICPSwap routed
  swaps with stage and status, newest first) and `adminGetRouterFees()`
  (0.1 % totals per native pool and the set-aside).
- Retry safety: `routedSwap` is not idempotent; each call is a new order. After
  an error or a timeout, read `getMyRoutedSwaps()` before calling again. The
  protocol never places an order by itself and never creates TTTI-T.

## DEX reserve check and pause (lot 6)

- Purpose: per DEX token (TTTI-T, ICP, ckBTC, ckETH, ckUSDC, ckUSDT) the backend
  compares the internal total the DEX owes (user balances available +
  reserved, pool reserves, protocol fees, router set-aside, pair request
  deposits, ICP held in the protocol fee account) with the real ledger
  balance summed over the DEX-controlled accounts (user deposit
  subaccounts, pool subaccounts, request deposit, injection and protocol
  fee accounts). The fee-collector account is never read: it can be emptied
  or its funds moved elsewhere, so the contract cannot see it. The TTTI-T
  transfer fee the contract pays from a counted account is integrated on the
  owed side instead (the fee is swept into custody and credited to the
  creator, so it is already counted in the creator holdings).
  Reserves are bookkeeping, so only the per-token sum is
  compared. Nothing is corrected automatically and `sale.reserved` is not
  touched. A confirmed shortfall records a mismatch (alert) but no longer
  pauses the DEX and no longer refuses minting: the mint credits the
  reserve. Since PTM-10d
  the check also compares one balance sheet per token (see "Per-token
  balance breakdown in the reserve check").
- Statuses: `#ok` (equal), `#surplus` (ledger higher, reported only),
  `#shortfall` (ledger lower). A shortfall counts as a mismatch only after a
  second fresh ledger read confirms it. Amounts are base units of the token;
  `difference = ledgerTotal - internalTotal` (Int); timestamps are
  nanoseconds since the epoch.
- A ledger read failure is stored as `error : ?{ message (exact text); at }`
  and is never a mismatch and never pauses the DEX; the previous results
  and `lastSuccessAt` are kept. A token is skipped (previous result kept)
  while DD/DW/DQ transfers, router swaps, fee or injection processing that
  move its funds are in flight, so a transient difference is not reported.
- Schedule: the full audit of all DEX accounts starts automatically once every
  7 days (an hourly timer only checks whether 7 days have passed since the last
  start; re-armed on every install and upgrade) and on demand with
  `runDexReserveCheck` (admin). A started run continues batch by batch from the
  60 s pass until every account is read (second fresh read on a gap, per-token
  breakdown at the end). Outside an active run the 60 s pass makes no ledger
  read for the audit. There is no automatic restart of an old run. One run at a
  time (`#checkInProgress`). The last check, last successful check date and the
  mismatch history (the 50 latest, oldest first) persist across upgrades.
  `getDexReserveStatus().schedule = { frequency ("weekly"); intervalSeconds
  (604 800); lastStartedAt; lastFullCheckAt; nextFullCheckAt; pendingRereads;
  lastRereadAt }` (ns timestamps, optional) and `lastGaps : [{ at; kind;
  accountLabel; token; real; owed; gap }]` (last recorded gap per account,
  information only).
- Payout-time check: just before each payout from a DEX account
  (`withdrawFromDex`, `claimLpBonus`, `claimMintFee`, auction returns,
  pair-request deposit refunds) the real ledger balance of only the paying
  account is read and compared with what is owed on it. Real below owed only
  records a gap (see `lastGaps`). If the real balance cannot cover the payout,
  only that payout is refused: `withdrawFromDex`, `claimLpBonus` and
  `claimMintFee` return `#err(#payoutNotCovered({ accountBalance; amount }))`
  (base units); nothing is taken and the internal balance is unchanged, so the
  call can be retried later. An auction return or a pair refund that is not
  covered is simply not sent and retried by its next pass. A ledger read
  failure never refuses a payout. The guarantee redemption keeps its own check.
- Post-movement re-read: after each deposit, swap, routed swap, add or remove
  liquidity, the touched token's DEX holdings account is queued (transient,
  lost on upgrade) and re-read by the next 60 s pass. A gap is only recorded;
  the movement itself is never delayed or refused, and mint, swaps and adding
  liquidity are never blocked by a gap.
- Ledger fees: the internal debit of a payout equals the amount sent plus the
  ledger fee, so the fee leaving the account lowers both the real and the owed
  side and is never a gap; deposit fees are paid by the depositor; swaps and
  liquidity moves are internal bookkeeping. The fee-receiving account is never
  read.
- Admin endpoints (a non-admin caller gets `#err(#unauthorized)`):
  `runDexReserveCheck() : Result<ReserveCheck, DexReserveError>`;
  `getDexReserveStatus() : Result<DexReserveStatus, DexReserveError>`
  (query: last check, `unresolvedShortfallCount`, `checkInProgress`,
  pause view, history); `resumeDex() : Result<DexPauseView,
  DexReserveError>` runs a fresh check first and clears the pause once it
  completes, recording `{ by; at }`. A remaining reserve gap is recorded and
  displayed to the admin (information only) and never refuses the resume.
  Errors: `#unauthorized`,
  `#checkInProgress`, `#notPaused`, `#checkFailed(text)` (ledger read
  failure, or nothing could be re-checked now).
- Public: `getDexPauseStatus() : { paused; reasonToken : ?DexToken }`.
- A confirmed shortfall records the mismatch and the reason `{ token;
  internalTotal; ledgerTotal; at }` but no longer pauses the DEX: the pause
  flag is never set by the reserve check, so `swap`, `routedSwap`,
  `depositToDex`, `addLiquidity`, `requestPair`, `approvePair` and the mint
  are never refused for a reserve gap. `getDexPauseStatus().paused` stays
  false. `withdrawFromDex`, `removeLiquidity`, `extendLock`,
  refusals, quotes and the DD/DW/DQ transfer retries stay available.
- `getUpgradeReadiness` adds `dexPaused`, `dexPauseReason`,
  `lastReserveCheckAt`, `lastReserveCheckStatus` (worst status of the last
  check), `unresolvedShortfallCount`, `dexOperationsInFlight : [Text]`
  (held DD/DW/DQ and IR lock keys) and `dexReady`, false while the DEX is
  paused, a shortfall is unresolved or DEX operations are in flight.
- Per-account check (DEX-1): the same check also compares each account with its own obligations only: `#dexHoldings` (custody plus the legacy DEX accounts per token, against the DEX total owed), `#requestDeposits` (pair-request deposits, one account per token: TTTI-T for earlier requests, ICP, ckBTC, ckUSDC, ckUSDT), `#mintFee` (MINT_FEE account per paid token) and `#protocolFees` (PROTOCOL_FEES, ICP). `AccountResult = { kind; accountLabel; token; ledgerBalance; owed; feeAdjustment; difference; status; checkedAt }` with `difference = ledgerBalance - owed` (Int) and `feeAdjustment` the TTTI-T transfer fee paid from a counted account, already included in `owed` (0 for every other token). The status fields are additive: `ReserveCheckView.accounts`, `DexReserveStatus.accounts` and `accountHistory` (confirmed account mismatches, oldest first), and `DexPauseView.account`. A confirmed shortfall (second fresh read) on any account records the mismatch and names that account (`account : ?{ kind; accountLabel; token }`) but no longer pauses the DEX. Surplus is reported only. `claimLpBonus` pays from PROTOCOL_FEES and `claimMintFee` from MINT_FEE, both unchanged.
- OQL (admin only): `dexReserveResult`, `dexReserveMismatch`, `dexPause`, `dexReserveAccount`.

## DEX custody account and sweep (DEX-1)

- Custody account: each DEX token (TTTI-T, ICP, ckBTC, ckETH, ckUSDC, ckUSDT) has one
  DEX custody account on its own ledger, owned by this canister. `getDexCustodyAccounts() : [{ token; account }]` (public query) returns the five accounts. Deposits, swap and addLiquidity inputs, withdrawals and ICPSwap router outputs all use it; the internal balances, positions and blocks are unchanged by this. `getDexDepositAccount(owner)` still returns the legacy per-user deposit account, not the custody account.
- Automatic deposit: `depositToDex`, and the shortfall of the input token in `swap` and of either pool token in `addLiquidity`, are pulled from the caller's default account into custody by ICRC-2 `transfer_from` (memo DD). The caller must first call `icrc2_approve` on that token's ledger to this canister for at least the amount plus the ledger fee. The internal balance is credited only after the ledger confirms the transfer.
- Without enough allowance or balance: `depositToDex` returns `#err(#insufficientAllowance({ allowance; required }))` or `#err(#insufficientFunds({ balance }))`; `swap` and `addLiquidity` return `#err(#insufficientBalance(...))`, where `available` is the internal balance plus what the allowance or balance would still allow (token and required in addLiquidity). Nothing is credited on a refusal. `withdrawFromDex` (memo DW) and router outputs are paid from the custody account.
- Retry safety: pulls carry `created_at_time` and are retried as recorded, so a duplicate answer from the ledger is not a second transfer. After an error or timeout read `getDexTransfers(owner)` before calling again; `#transferInProgress` / `#operationInProgress` mean a call for the same owner and token is running.
- Sweep: funds that arrived earlier on the legacy accounts (user deposit subaccounts, DEX-POOL-id subaccounts) are moved to custody by an admin sweep. It reads the real ledger balance and transfers balance minus the ledger fee with the memo `TTTI-SW-<n>`, recorded with `created_at_time` before the first ledger call. A balance not above the fee is skipped and noted. Running again moves nothing once the balances are swept, and moves new inflows (for example refused deposits set aside as permanent liquidity). The sweep never changes internal balances, positions, ledger blocks or `sale.reserved`, and is not blocked by the DEX pause.
- Admin endpoints (a non-admin caller traps with `Unauthorized: only admins can use the DEX sweep`, except where a typed error is shown): `runDexSweep() : Result<[TokenState], { #notAdmin; #alreadyRunning }>` (one run at a time; resends unsettled sweep transfers as recorded first, sweeps, then compares custody with the total owed); `resendDexSweepTransfers() : Result<[TokenState], { #notAdmin }>` (also run by a timer every 10 minutes, re-armed on every install and upgrade); `getDexSweepState() : [TokenState]` (query: per token legacy accounts found, amounts swept, pending and unknown-outcome transfers, notes, comparison); `getDexCustodyComparison() : [{ token; comparison : ?Comparison }]` (query; null before the first comparison); `listDexSweepTransfers(cursor : ?Nat, limit : Nat) : Page<SweepTransferView>` (query, newest first, one page; the cursor is the transfer number `n`); `getDexSweepProgress() : SweepProgress` (query: whether a run is active, run id, current token and account position, batches taken, batch size, last batch time and per-token progress: accounts listed, read, with balance, skipped, unreadable, in flight, excluded as zero, done). Amounts are base units; timestamps are nanoseconds since the epoch.
- Comparison: custody ledger balance versus the total owed (user balances, pool reserves, protocol fees, router set-aside). A surplus is credited to no one, has no automatic action and is listed in To review as a `CS` row (purchaseId = token index, amount = surplus). A shortfall is reported in the comparison only.
- Review: a sweep transfer with unknown outcome after 23 hours is listed in To review as an `SW` row. `markTransferArrived(SW, n, block)` closes it as completed; `markTransferNotArrived(SW, n)` closes it as failed, the legacy account keeps its balance and a later `runDexSweep` moves it with a new transfer. Check the custody ledger for the `TTTI-SW-<n>` memo first. `CS` rows accept neither action (`#err(#notApplicable)`).
- OQL (admin only): `dexSweepTransfer` (primary key `n`), `dexSweepReport` (primary key `token`), `dexReserveAccount` (primary key `key` = kind/token).

## DEX indicators (lot 7)

- Purpose: facts about the DEX pools, computed once per hour from the stored
  state and stored. No yield projection, no price-linked order.
- `getDexIndicators() : ?DexIndicatorsSnapshot` (public query) returns the
  stored snapshot only (null before the first computation). A read never
  recomputes. `computedAt` is the time of the computation (nanoseconds since
  the epoch); the data is as old as that time.
- `getDexIndicatorsStatus() : Result<IndicatorsStatus, DexIndicatorsError>`
  (admin only query, `#err(#unauthorized)` otherwise): `snapshotAt`,
  `lastComputedAt`, `lastResult : ?{ #ok; #failed }`, `lastError : ?{ message
  (exact text); at }` and `lastSuccessAt`.
- Timer: one computation per hour, re-armed on every install and upgrade,
  and one shortly after start when no snapshot exists. On failure the
  previous snapshot stays with its original `computedAt`; the error text and
  its date are stored and cleared by the next success.
- Units: percentages are basis points (10_000 = 100 %); token amounts are
  base units of the token concerned; `...UsdE8` values are USD with 8
  decimals. TTTI-T has no USD value (no fixed price; pool values are 2 x the
  non-TTTI-T side) and other tokens use the
  hourly stored rate within its validity (1 hour plus 5 minutes). A USD value
  is null when a needed rate is absent or expired; the other figures still
  compute.
- `proofs`: per token, `internalTotal`, `ledgerTotal`, `difference`
  (`ledgerTotal - internalTotal`) and `status` copied from the latest
  successful DEX reserve check (`reserveCheckedAt`); empty before a check.
- `pools` (one row per pool that is not removed): reserves, `valueUsdE8`,
  `isOpen` (true when swaps are open).
  - `depth`: at 1, 2 and 5 percent and per direction (`token0In`, `token1In`),
    the largest input `amountIn` (and the `amountOut` it buys) after which the
    constant-product price has moved by at most that percent, pool fee
    included, rounding in favour of the pool. 0 for an empty pool and for a
    pool that is not open.
  - `liquidity`: firm shares = permanent protocol minimum shares + protocol
    liquidity shares (pool locks were removed); free shares = all position
    shares; firm + free = total shares. Amounts and
    `firmBps` / `freeBps` are given. Creator positions follow the same rules.
  - `unlock`: no unlock schedule any more: `thisWeek`, `days30`, `days90`,
    `year1` and `overYear1` are 0; `permanent` holds the permanent shares;
    the buckets plus free shares equal the total shares.
  - `concentration`: `positionCount`, `largestPositionBps`, `topFiveBps`
    (shares of total shares) and `permanentProtocolBps`.
  - `activity`: swap count and volume (amount swapped in) per token over
    `last24h` and `last7d`, plus `volumeUsdE8` when the rates are available.
    Windows are the current hour plus the previous 23 (or 167) hourly
    buckets. Only native pool swaps are recorded, from the moment recording
    started (`fees.cumulativeSince`).
  - `fees`: fees collected per token over the last 7 days and cumulative
    since recording, with the 70 % LP part and the 30 % protocol part
    (two thirds creator, one third permanent liquidity) computed on the
    collected amount (rounded down), and
    `observed`: the fees of the period over the pool value in basis points,
    a plain figure for `periodDays` (7), null without USD values.
- Reading the indicators moves no balance and changes no pool or position.
- OQL (public): `dexIndicator`, one flat row per pool of the stored snapshot.
- OQL (public): `dexSwapActivity`, hourly swap-activity buckets per pool
  (`poolId`, `hour`, `swapCount`, `volume0`, `volume1`, `fee0`, `fee1`),
  kept for 7 days.

## Sealed-bid auction: offers and closing (lots PTM-6a and PTM-6b)

- Scope: offers (PTM-6a) and closing (PTM-6b). The withdrawal of the
  withdrawable balance, the settlement of the served deposits and the
  re-issuing of the returned TTTI-T are not part of this version: no
  endpoint pays out a balance, and no amount recorded at closing is sent
  anywhere. Nothing is burned or sent; total supply and the cap are
  unchanged, and no ledger balance or block is rewritten.
- Lot: all TTTI-T held on the returned account that is not committed to an
  earlier lot. An auction opens as soon as that amount is non-empty and no
  auction is open, and lasts 24 hours (`closesAt = openedAt + 24 h`). The
  lot size is fixed when the auction opens; TTTI-T returned while an auction
  is open forms the next lot. Opening comes from a canister timer (every
  minute, re-armed on every install and upgrade), from `openAuction` and
  lazily from `placeAuctionBid`. Opening is not done while the DEX is paused.
- First lot and end of mint (PTM-9b): the part of the mint left below the
  minimum of one mint joins the first auction lot (`remainderE8s`); it is
  minted only at settlement, for the winner, pooled with the winner's mass.
- Lot below the minimum of one bid (0.001 TTTI-T): it is sold as a block
  (`blockSale` true). Each bid is a price per TTTI-T for the whole lot; the
  quantity must equal the lot, else error `#wholeLotRequired { lotSizeE8s }`.
  The best bid wins the whole lot, same reserve, pooled like the others.
- Units: quantities in TTTI-T e8s (1 TTTI-T = 100_000_000); `priceB` in the
  smallest unit of the chosen token per whole TTTI-T; deposits in the
  token's smallest unit; the reserve fields in USD x 10^8 per whole TTTI-T;
  timestamps in nanoseconds since the epoch. Tokens: `#icp`, `#ckbtc`,
  `#ckusdc`, `#ckusdt`.
- `getAuctionView() : AuctionView` (query, public): `open`, `auctionId`,
  `lotSizeE8s`, `openedAt`, `closesAt`, `pendingLotE8s` (next lot),
  `reservePriceUsdE8` (the effective reserve, see below), `reserveFloorUsdE8`
  (10_000 USD x 10^8), `consolidatedPriceUsdE8` (`?Nat`, current consolidated
  price), `dailyAverageUsdE8` (`?Nat`, 24 h average of the consolidated
  price), `reserveBinding` (`#floor`, `#consolidated` or `#dailyAverage`:
  which of the three is the reserve now), `reservePrices` (per token, the
  effective reserve in the token at its current rate, `null` when that
  token's rate is absent or expired), `minQuantityE8s` (100_000),
  `maxBidsPerPerson` (10) and `guaranteeRecoverable` (true: any holder can
  redeem against the Guarantee reserve). It carries no
  bid, no number of bids, no deposit total and no participation.
- Reserve price: the highest of three values, computed on every read and
  stored nowhere: 10_000 USD per TTTI-T; the 24 h average of the
  consolidated TTTI-T price (`dailyAverageUsdE8` of
  `getConsolidatedTttiPrice`); and the current consolidated price. A
  component that is unavailable (no open pool, no valid rate, no samples) is
  ignored, so the reserve never falls below 10_000 USD. On a tie the order is
  floor, then current consolidated price, then 24 h average. When the market
  is under 10_000 USD the reserve stays at 10_000 USD: no offer below it
  passes and nothing is reissued below 10_000 USD (the lot stays in the
  contract). The per-token equivalent is
  `ceil(reserveUsdE8 x 10^decimals / rate)` at the stored hourly rate of
  each token; a token without a valid rate has `price = null`, never an
  invented value. While the winners of a closed auction are being pooled at
  settlement (from its closing until its last final settlement), samples taken
  in that period are left out of the 24 h average and the current price is the
  last sample taken before the settlement started (no sample before: unavailable,
  so the floor applies), so pooling the winners does not raise the market part.
  Afterwards the live price is read again. Nothing is stored for this. At the closing the reserve is the value
  computed at the closing time, not the value shown while bidding. The
  reserve does not change the bid rules or the deposit.
- `getMyAuctionBids() : [Bid]` (query, signed-in callers; empty for an
  anonymous caller): only the caller's own bids.
- Deposit formula: the winner at price B for q TTTI-T pays
  `payment = ceil((10 000 USD + L) x q / (10^8 x 0.99))`, in integers, in the
  chosen token, with L = B (choice #pool, A) or m x B (choice #wallet, B) per
  whole TTTI-T (B in the token's smallest unit, q in e8s, m the locked share
  of `getPoolCapRatio`, scale 10^6, read at settlement time). The bid carries
  its `choice`, stored with it and used at settlement. ENCHERE-A: auctions
  accept only choice #pool (A); `quoteAuctionDeposit` and `placeAuctionBid`
  refuse #wallet with `#poolChoiceOnly` before anything is taken, and a bid
  stored with #wallet before the rule is not served at the closing (outcome
  `#notServed`, whole deposit returned). The mint keeps both choices.
  `quoteAuctionDeposit(token, priceB,
  quantityE8s, choice) :
  Result<DepositQuote, BidError>` (query, public) returns `required` (the
  deposit to send: `payment`, since `conversionBuffer` is 0), `payment`,
  `positionAmount` (B x q), `reserveAmount` (10 000 USD x q, rounded down),
  `creatorAmount` (1 % of payment), `reserveToken` (the paid token),
  `conversionApplies` (always false), `conversionBuffer` (always 0) and `rateUsdE8`;
  and for the asked choice at the current m: mShareE6, choicePayment,
  choicePooledAmount, lockedAmount (m x B x q), handE8s ((1 - m) x q for #wallet).
  Errors: `#invalidPrice`, `#quantityBelowMinimum`, `#rateUnavailable { token }`
  (no usable rate: the 10 000 USD cannot be priced, nothing is taken).
  `placeAuctionBid` uses the same function: `depositAmount` must be at least
  `required`.
- `placeAuctionBid(token, quantityE8s, priceB, depositAmount, choice) :
  Result<Bid, BidError>` (signed-in callers only). Checked before any ledger
  call, so a refused bid takes no funds: anonymous, paused, no open auction
  or past `closesAt`, quantity under 0.001 TTTI-T, zero or oversized price
  or quantity, an 11th bid by the same principal in the auction,
  `depositAmount` below the required deposit, a bid price under 10_000 USD
  per whole TTTI-T at the current rate of the bid token (also refused when
  that token has no usable rate), a deposit below the ledger fee of the bid
  token. The caller must first approve
  the canister on the token ledger (ICRC-2) for `depositAmount` plus the
  ledger fee. The full `depositAmount` is then pulled with
  `icrc2_transfer_from` into the token's auction custody account, memo
  `TTTI-AB-<n>`. A deposit above the required amount hides the budget; the
  excess is sent to the bidder's wallet at the closing (automatic wallet
  payout, see "Automatic wallet payouts"). Bids are firm:
  there is no withdrawal or change.
- `BidError`: `#anonymous`, `#paused`, `#noOpenAuction`,
  `#quantityBelowMinimum{minimum}`, `#invalidPrice`, `#tooManyBids{maximum}`,
  `#depositBelowRequired{required; deposited}`,
  `#allowanceInsufficient{allowance; required}`,
  `#insufficientFunds{balance; required}`, `#bidInProgress` (one bid at a
  time per caller), `#ledgerError(text)`, `#wholeLotRequired{lotSizeE8s}`,
  `#priceBelowMinimum{minimumUsdE8; bidUsdE8}` (minimumUsdE8 = 10_000 USD x
  10^8 per whole TTTI-T; bidUsdE8 is the converted bid price, null when the
  token has no usable rate) and `#depositBelowLedgerFee{fee; deposited}`.
  Both new refusals are decided before any ledger call: no funds are taken.
- Dust: a withdrawable auction balance not above the ledger fee of its
  token is dust. It stays in the balance (nothing is rewritten), is skipped
  by the return sweep (no lock, no move) and is added to the next return of
  the same person and token. The OQL entity `auctionDust` (owner, token,
  amount) mirrors it for reading, is owner-only and is not counted on top
  of the balance. Moves are indexed by bidder, finished moves leave the
  active list, and a fully settled auction is skipped by the settlement run.
- Retry safety: a known ledger error records nothing. An unknown outcome
  (`#ledgerError` saying the reply is unknown) keeps the deposit recorded;
  the same transfer is resent (same memo and created_at_time, so the ledger
  deduplicates it), and after 23 hours it appears in To review. The bid is
  recorded as soon as the deposit is confirmed; do not place it again. A
  repeated `placeAuctionBid` creates a new bid and a new deposit.
- `openAuction() : Result<Auction, OpenAuctionError>` (any caller):
  `#paused`, `#alreadyOpen`, `#emptyLot`.
- Privacy: bids of an open auction stay hidden until the closing. No
  endpoint lists, counts or reads other people's open bids. The OQL entity
  `auctionBid` (open bids) is owner-only: a
  signed-in user reads only their own rows; it is not readable through the
  controller's public query path. A deposit in flight is not listed in the
  DEX history or the DEX transfer entity; an unresolved one appears only in
  To review (admin), under the existing DD kind.
- Reserve check: the weekly DEX reserve audit compares each auction custody
  account (`auctionDeposits`, one per paid token) with the deposits of the
  open bids, the deposits in flight, and after closing every withdrawable and
  pending-settlement balance of that token, separately from the other
  accounts.
- Closing: the canister timer (every minute, not while the DEX is paused)
  closes the current auction once `closesAt` has passed, under a lock so it
  runs once. It needs a valid (unexpired) oracle rate for every payment
  token used by an offer. Without one, `getAuctionView().closingPending` is
  true and nothing is closed, served or returned; the next tick tries
  again, and no rate is invented. With the rates available, closing runs in
  one step without an `await`, and no ledger balance or block is rewritten.
- Reserve at closing: the highest of 10_000 USD, the 24 h average of the
  consolidated TTTI-T price and the consolidated price at closing, in USD x
  10^8 per whole TTTI-T. A market under 10_000 USD gives a reserve of
  10_000 USD, and an offer priced at 10_000 USD or more passes. The three
  compared values (`reserve.floorUsdE8`, `consolidatedUsdE8`,
  `dailyAverageUsdE8`; outside settlement of a previous auction, see the reserve
  price rule above), the applied `reserve.reserveUsdE8` and the rate of
  each payment token (`rates`, `usdE8` null when unusable) are stored in the
  `ClosedAuction`.
- Ordering: each offer price is converted to USD at the closing rate of its
  token; an offer under the reserve (or of a token without a rate) is
  `#discardedBelowReserve`. The others are ordered by price in USD
  (descending), then by volume (quantity x price in USD, descending), then
  by age (`createdAt` ascending, then bid id), and served in that order
  until the lot is exhausted. The last served offer may be served in part
  (`#partiallyServed`). If the remaining quantity of the lot is under
  100_000 e8s it is not served. An offer not reached is `#notServed`.
- Own-price payment: each served offer pays its own price
  (`pricePaidB = priceB`); there is no uniform price.
- Deposits at closing: `servedDeposit` is the required deposit for the
  served quantity at the offer's own price (same formula as the bid
  deposit); it is added to the bidder's `pendingSettlement` in that token.
  The rest of the deposit (`returned = deposited - servedDeposit`, the whole
  deposit for `#notServed` and `#discardedBelowReserve` offers) is credited
  to the bidder's `withdrawable` balance in that token. `pendingSettlement`
  is only recorded and shown; it is not withdrawable (see Settlement of the
  winners). A deposit confirmed after its auction closed is credited whole to
  `withdrawable`. Everything in `withdrawable` is moved on the ledger from the
  auction custody to the DEX custody and credited to the bidder's DEX internal
  balance (net of the ledger fee of that internal move, which is deducted from
  the credited amount only); `withdrawable` then drops by the gross amount.
- Carry-over: the unsold quantity (lot size minus served quantity) is
  released from the committed returned TTTI-T and joins the next lot; served
  quantities stay committed. With no valid offer the status is `#unsold` and
  the whole lot stays in the contract for the next lot. `status`:
  `#fullySold`, `#partiallySold` or `#unsold`. After closing there is no
  current auction until the next one opens (same timer tick, when a
  non-empty lot exists).
- `getClosedAuctions() : [ClosedAuction]` (query, public): every closed
  auction, newest first, with `id`, `openedAt`, `closesAt`, `closedAt`,
  `lotSizeE8s`, `reserve`, `rates`, `bidCount`, `servedE8s`,
  `carriedOverE8s` and `status`. No bids.
- `getAuctionResult(auctionId) : ?AuctionResult` (query, public): the
  closed auction and ALL its bids with `bidder`, `quantityE8s`, `priceB`,
  `token`, `outcome` (`#served`, `#partiallyServed`, `#notServed`,
  `#discardedBelowReserve`), `servedE8s`, `pricePaidB`, `servedDeposit` and
  `returned`, plus `settlement` (status `#notRequired`, `#pending`, `#settled`
  or `#failed`, `settledE8s`, `takenAmount`, `creatorShare`, `positionAmount`,
  `guaranteeAmount` (paid into the Guarantee reserve), `surplusReturned`,
  `carriedE8s`, `positionId`,
  `failureReason`, `attemptedAt`, `settledAt`). The auction carries a
  `settlement` summary (`pendingCount`, `settledCount`, `failedCount`,
  `settledE8s`, `failedCarriedE8s`). `getClosedAuctions` also carries it. null
  for an unknown auction and while the auction is open.
- `getMyWithdrawable() : [MyBalance]` (query, signed-in callers; empty for
  an anonymous caller): the caller's non-zero balances, one entry per
  deposit token, with `withdrawable` and `pendingSettlement`.
- OQL (public): `closedAuction`, `closedBid` and `bidSettlement` (the
  published results and settlements).
  OQL (owner-only): `bidderBalance` and `auctionMove` (deposit moves to the
  DEX custody: gross, credited, status), a signed-in user reads only their own.
- Retry safety: the queries are read-only; closing is run by the timer, not
  by a call, and runs once per auction.

## Settlement of the winners (lot PTM-6c)

- Trigger: automatic after closing (the same 1-minute timer resends moves in
  progress, settles every closed auction with a pending winner and moves the
  returns) and on demand with
  `settleAuctionWinners(auctionId) : Result<SettleReport, SettleError>` (any
  caller, signed in or not). One run per auction at a time (`#inProgress`);
  `#paused` while the DEX is paused; `#unknownAuction`; `#nothingToSettle`
  when no served bid is pending. `SettleReport`: `auctionId`, `attempted`,
  `settled`, `failed`, `remaining` (still pending, e.g. a move waiting for
  the ledger), `settledE8s`, `carriedE8s`.
- Order: winners are settled ONE AT A TIME in ranking order (price in USD at
  the closing rate descending, volume descending, age ascending, id).
- Custody: deposits sit on the auction custody account, DEX balances on the
  DEX custody account. Step 1 moves the served deposit of the winner with a
  recorded ledger transfer (memo `TTTI-SW-<n>`, created_at_time fixed before
  the first await, resent as recorded until Ok or Duplicate, listed as to
  review after 23 h) and then credits the winner's DEX balance, net of the
  ledger fee of the move (see Fee of the internal move). Step 2 is an isolated, all-or-nothing self-call
  (`auctionSettleCore`, reserved to the canister) that debits the winner's DEX
  balance.
- Amounts for q served at price B in the paid token: `takenAmount` =
  (10 000 USD + L) x q / 0.99 (rounded up, in favor of the pools; L = B for the
  choice #pool, m x B for #wallet); 1 % of it is
  `creatorShare`; of the rest, L x q (`positionAmount`) forms the
  winner's liquidity position(s) in the TTTI-T/paid-token pool: m x B x q with m x q
  TTTI-T pooled as a free position (`lockedAmount`, `lockedPositionId`, m recorded as
  `mShareE6`) and, with #pool, the rest free; with #wallet (1 - m) x q TTTI-T
  stay in the winner's DEX balance (`handE8s`), never pooled without dollars
  (zap as at the mint; the position belongs to the winner) and 10 000 USD x q
  (`guaranteeAmount`) is paid into the Guarantee reserve in the paid token, as is,
  with no conversion (ICP, ckBTC, ckETH, ckUSDC and ckUSDT alike). The q TTTI-T come from the returned TTTI-T held by the
  contract (plus, for the first lot, the end-of-mint remainder minted now
  for the winner and pooled with the winner's mass); nothing is burned.
  The reserve part is credited to the dedicated guarantee account of its
  reserve token (the paid token).
  `surplusReturned` is the credited
  deposit left in the winner's DEX balance after the amount charged.
- Fee of the internal move: the ledger fee of the move from the auction
  custody to the DEX custody is taken from the moved amount, on the pooled
  side: the rounding dust first, then the position. Only the served deposit
  is moved. A winner whose deposit equals `takenAmount` (the exact deposit, no
  excess) settles. The winner's DEX balance is charged `takenAmount` less the
  move fee; `creatorShare` (1 % of `takenAmount`) and `guaranteeAmount`
  (10 000 USD x q) stay whole; `positionAmount` is L x q less the part of the
  fee the dust did not cover. The custody balances still match (the fee
  leaves the ledger once, from the pooled side).
- Failure: if the move fee exceeds the position plus the dust, or the
  credited deposit is lower than `takenAmount` less the move fee, or the isolated call is refused
  (pool, slippage, rate, balances), nothing is created and no TTTI-T moves:
  the status is `#failed`, `failureReason` is set, the whole credited deposit
  stays in the winner's DEX balance (withdrawable) and `carriedE8s` joins the
  next lot (`failedCarriedE8s` of the auction). The other winners are not
  touched. A `#failed` or `#settled` bid is final.
- Recovery: unserved deposits, surplus and failed settlements are sent
  automatically from the auction custody to the bidder's wallet account
  (memo TTTI-SW for unserved deposits, TTTI-WP for settlement returns), ledger
  fee deducted, retried by the timer; amounts at or below the ledger fee stay
  as dust added to the bidder's next return. No button is needed.
  `getMyWithdrawable` lists what has not yet been sent.
- Secondary market: pools, ICPSwap and transfers do not require pooling.
- Retry safety: calling `settleAuctionWinners` again is safe; final bids are
  skipped and a recorded move is resent with its original memo and time.

## Balance guard-rails (lot PTM-10d)

Each rule below is enforced in code. A violated rule is a trap, so the whole
message is rolled back: no balance, pool reserve, share or block is left
changed. None of these rules adds an endpoint that writes state.

### One ratio-preserving liquidity function

- Only a swap changes the price of a pool. Every other change of a pool's
  `reserve0` / `reserve1` goes through two functions of the DEX module:
  `depositAtRatio` (add) and `withdrawAtRatio` (remove). This covers a
  user's position (`addLiquidity`, `removeLiquidity`), the part of a mint
  deposited after the zap, an auction settlement, permanent liquidity and
  its reinjection, a refused deposit, and the removal and liquidation of a
  position or pool.
- After the change, the function checks that `reserve0 / reserve1` did not
  move beyond one unit of rounding (cross-product test). If it moved, the
  call traps with "Liquidity deposit refused: it would move the price of
  pool #<id> ..." or "Liquidity withdrawal refused: it would move the price
  of pool #<id> ...". A withdrawal larger than a reserve also traps. The
  first deposit of an empty pool (no shares, or a reserve at zero) has no
  ratio to preserve and is the only exception.
- A caller holding more of one side than the pool ratio allows deposits only
  the part that fits (rounded down); the rest stays where it was (internal
  balance or pending pot). Only the reserves are written by these functions.
  The public methods keep their signatures; a ratio trap reaches the caller
  as a reject with the message above.

### Mint balance sheet and direction (trap, whole mint rolled back)

- These checks run inside the isolated mint core (`liquidityMintCore`), for
  `mintLiquidity`, the BTC deposit path and auction winners' settlements. A
  failure is a trap: nothing is minted, no pool, balance, reserve or
  fee changes, and the payment is refunded as described in Atomic mint (the
  cause is kept in `refusalCause`).
- Payment: amount paid = position counterpart + reserve part + fees (creator
  share and rounding remainder) + ledger fee (+ the conversion cost for ICP and
  ckBTC), and the position counterpart,
  measured before the zap, equals the reserve part. Refusal texts start with
  "Mint balance sheet: ...".
- TTTI-T: the TTTI-T minted equals the TTTI-T in the position plus the TTTI-T
  left in the minter's hand (the zap's sold and bought TTTI-T taken into
  account), and the minter's TTTI-T never decreases. Refusal texts start with
  "Mint balance sheet: ...".
- Direction: after a mint, the price of the targeted pool is closer to
  10 000 USD per TTTI-T than before, or equal, and never passes 10 000 USD to
  the other side. A gap of at most 16 base units of the paid token plus the
  mint's rounding dust counts as on target; an empty pool before the mint
  counts as on target. Refusal text: "Mint direction: the pool price moved
  away from 10 000 USD or passed it".

### Two-source rate rule (mint)

- The rate of the paid token must be fresh (the usual validity: one hour
  plus 5 minutes) and confirmed by the other source: Coinbase and CoinGecko
  must agree within 2 % (200 bps; difference = |a - b| x 10 000 / lower
  rate, rounded up). The other source's latest observation per paid token is
  stored beside the main rate (stable field `secondRates`, filled by the
  same hourly timers and the admin refresh calls) and must itself be fresh.
- The rule is checked in `mintLiquidity` before anything is taken and again
  inside the isolated mint core. If the rate itself is absent or expired the
  refusal is `#rateUnavailable { token }`. If the other source is missing or
  stale, or the two differ by more than 2 %, the refusal is
  `#rateSourcesDiverge { token; coinbaseUsdE8 : ?Nat; coingeckoUsdE8 : ?Nat;
  differenceBps : ?Nat; maximumBps = 200 }` (`differenceBps` is null when a
  source is missing). Nothing is taken from the payer; the message reads "The
  <SYM> rate is not confirmed by both Coinbase and CoinGecko within 200 bps
  (difference ...); nothing was taken". Retrying after the next hourly rate
  or an admin refresh is safe.

### Per-token balance breakdown in the reserve check

- In addition to the per-account comparison (DEX reserve check and pause),
  each check builds one breakdown per DEX token: `total` = `poolReserves`
  (native pools) + `guarantees` (Guarantee reserve and legacy guarantees) +
  `creatorHoldings` (declared creator holdings and set-aside fees) +
  `dexBalances` (user DEX balances, available + reserved) +
  `permanentLiquidity` (set aside, not yet injected) + `requestDeposits`
  (pair-request deposits) + `auctionDeposits` (bid deposits) + `inFlight`
  (operations started and not settled) + `feeAdjustment` (the TTTI-T
  transfer fee paid from a counted account, 0 for every other token; the
  fee-collector account is never read). It is compared with `ledgerBalance`,
  the balance read on the token's ledger; `difference = ledgerBalance -
  total` (Int); `status` is the same reserve status as for accounts. Amounts
  are base units of the token.
- A confirmed shortfall records the mismatch but no longer raises a DEX
  pause (pause state: `getDexPauseStatus`, always false). A token that could
  not be compared fully keeps its previous row and the snapshot is marked
  incomplete. Nothing is corrected automatically.
- `getDexBalanceBreakdown() : { tokens : [TokenBalanceBreakdown]; checkedAt :
  Int; complete : Bool }` (public query, no sign-in; it never recomputes and
  stores nothing). Each `TokenBalanceBreakdown` is `{ token; poolReserves;
  guarantees; creatorHoldings; dexBalances; permanentLiquidity;
  requestDeposits; auctionDeposits; inFlight; feeAdjustment; total;
  ledgerBalance; difference; status }`. `checkedAt` is the time (nanoseconds)
  of the check
  it comes from, 0 before any check. `complete` is false while a batched run
  is in progress, before the first check, when a token could not be
  compared, and after an upgrade until the next check (the breakdown is kept
  in memory only).

## Short-lived caches (speed)

Five read-only queries are served from caches that never change a balance,
block or ledger entry. The per-account ledger index is stored in stable memory
and kept across upgrades; the other caches (for example the 5-second DEX view
cache and the BTC address cache) stay in memory only and are never stored.
Their signatures, arguments
and results are unchanged; a cache only makes the reply faster.

- `get_account_transactions` and `list_subaccounts` read a per-account index
  of the ledger blocks. The index is stored in stable memory and kept across
  upgrades; it has no timer of its own. The merged 60-second pass extends it
  by up to 5000 blocks, only when new ledger blocks exist after its cursor.
  At start-up it catches up one 5000-block slice per message, only for blocks
  written since the stored cursor. A query decodes the blocks the index has
  not covered yet, so the
  reply is complete and identical whatever the index has caught up to; right
  after an upgrade the first calls can be slower until the index catches up.
  Block ids, ordering, paging (`start`, `oldest_tx_id`, 500 per call) and the
  legacy-block conversion are the same as before.
- `listDexPools`, `getDexPool` and `getConsolidatedTttiPrice` reuse a cached
  result for at most 5 seconds, and only while the pools and the consolidated
  samples are unchanged (checked by a fingerprint). The cache is refreshed by
  calls that change a pool (deposits, liquidity, swaps, pair changes) and
  recomputed on demand otherwise, so a reply never shows reserves older than
  the last pool-changing call. Time-dependent fields (such as `computedAt`)
  can be up to 5 seconds old.
- Safe to call and poll as before; nothing is stored, nothing needs a retry
  policy, and no call needs to wait for a cache.

## Polling guidance

- Purchases, transfers and approvals are synchronous: the reply is final.
  There is no background job to poll, except native BTC deposits (above)
  and the FW/SH transfer retry: a `#pending` forward changes at most every
  10 minutes, when the retry timer runs.
- Poll cheap queries (`getSaleStatus`, `getIcpPrice`, `getTokenPrices`,
  `icrc1_balance_of`) every 10-30 s at most. Each stored rate changes only
  when its hourly timer (or its 5-minute retry) or an allowed admin refresh
  succeeds; polling the prices more than once a minute gains nothing.
- Follow the block log by calling `icrc3_get_blocks` from the last known
  `log_length`, in pages of up to 100.
- Read token balances and metadata directly on each ledger with the
  `icrc1_balance_of` and `icrc1_metadata` queries.

## Gotchas

- The charged rate is exactly the stored `usdE8` of the paid token shown by
  `getTokenPrices` (ICP also by `getIcpPrice` and
  `getSaleStatus().priceUsdE8`) at the time of the call.
- Amounts are in the paid token's base units: ckUSDC and ckUSDT have 6
  decimals, ICP and ckBTC 8. ckBTC's ledger fee is 10, not 10_000.
- Approve on the ledger of the token you pay with; an ICP approval does not
  cover a ck purchase.
- The price is 10_100 USD per TTTI-T for every pay token; `liveRate` differs
  per token because each token has its own USD rate.
- `getSaleStatus().available` already subtracts in-flight reservations.
- Legacy blocks are text and use 4 decimals below `boundaryIndex`.
- An all-zero subaccount is the same account as `null`.
- There are no wallet helper endpoints and no ICP balance endpoint on this
  canister. Read balances and metadata with the `icrc1_balance_of` and
  `icrc1_metadata` queries directly on the TTTI-T ledger (this canister) and
  the ICP ledger, and build `icrc1_transfer` arguments client-side.
- `icrc1_total_supply` never decreases (no burns) and never exceeds
  `get_max_supply()`. A transfer to the canister principal with a null or
  all-zero subaccount is always refused with error code 8.
- BTC deposits below the minter minimum or refused by its check mint no
  ckBTC. ckBTC refunds go to the caller's own account, not to the delivery
  address. `#pendingRate` keeps the ckBTC in the subaccount until a rate
  exists.
- Admin endpoints trap (reject) instead of returning `#Err`, except
  `markTransferArrived` / `markTransferNotArrived` / `markRefundedManually`,
  `setReceivingWallet`, `getReceivingWallets`, `getSettlementStatus`,
  `getMintFeeAccount`, `listTreasuryWithdrawals` and `listAdminHistory`
  (`#err(#notAdmin)`); ICRC,
  purchase, acknowledgement and delivery-address endpoints return typed errors.
- A wrong "Not arrived" on a PC payment drops a real refund obligation;
  check the pay-token ledger for the `TTTI-PC-<n>` memo first.
- Before the liquidity mint (earlier model), the receiving wallet received
  each mint's owner share minus the paid ledger's fee, in the paid token;
  the legacy mint fee account balance is never withdrawable and is not
  part of any admin balance.
- `listAdminHistory` returns `#err(#notAdmin)` instead of trapping; its
  `limit` 0 means 25, not an empty page.

## Pagination, batches and the in-flight index (PTM-9e)

- Paginated lists: `getMyRoutedSwaps(cursor : ?Nat, limit : Nat)`,
  `adminListRoutedSwaps(cursor : ?Nat, limit : Nat)` and
  `listDexSweepTransfers(cursor : ?Nat, limit : Nat)` return
  `{ items : [T]; nextCursor : ?Nat }`. Newest first. `cursor = null` returns the
  newest items; `cursor = ?c` returns the items whose id (swap id, or sweep
  transfer number `n`) is strictly below `c`. `limit` 0 means the default of 50;
  any `limit` above 100 is cut to the maximum of 100. `nextCursor` is the id of
  the last returned item while older items may remain and null on the last page:
  pass it back unchanged as the next `cursor`. All three are queries (no state
  change, safe to repeat); a page read while new items arrive never repeats or
  skips an older item. Callers: `getMyRoutedSwaps` needs a signed-in caller
  (anonymous gets an empty page); `adminListRoutedSwaps` returns
  `#err(#notAuthorized)` to a non-admin; `listDexSweepTransfers` traps with
  `Unauthorized: only admins can use the DEX sweep` for a non-admin.
- Owner index: each routed swap id is also recorded under its owner when the swap
  is created, so `getMyRoutedSwaps` reads only the caller's own swap ids and never
  scans the whole registry. The index is bookkeeping only; no swap, balance or
  block is altered by it. It is queryable as OQL table `routerOwnerSwap`
  (a user sees only their own rows, the controller sees all).
- Reserve check in batches: a run reads at most 25 ledger balances per batch and
  keeps a persisted cursor (`progress`: run id, target and account position,
  accounts to compare, compared, excluded as zero, unreadable, batch size, last
  batch time). `runDexReserveCheck` (admin) starts a full run (or reads the next
  batch of the active one); the 60 s pass continues the run until it finishes,
  and a new automatic run starts once every 7 days. Each account is compared with a snapshot of its
  obligations taken when its balance is read, so DEX activity during a long run
  does not invalidate the comparison. Deposit accounts already swept to zero are
  excluded and counted in `excludedZero`; an account that is used again is
  included again (see PTM-9f below). `getDexReserveStatus` (admin query,
  `#err(#unauthorized)` otherwise) returns `progress`, `alert` and
  `excludedReread`.
- Zero-compared alert: a run that finishes with zero accounts compared while
  there were accounts to compare raises `alert : ?{ id; at; runId;
  accountsToCompare; accountsCompared; message }` (never a silent success). The
  alert stays until a later run compares at least one account; the short history
  is in OQL table `dexReserveAlert`. This zero-compared alert does not pause the DEX by itself; a confirmed shortfall does (see "DEX reserve check and pause").
- Sweep in batches: `runDexSweep` (admin) takes the SWEEP lock for one batch
  only and reads at most the batch size of ledger balances from the persisted
  cursor (`getDexSweepProgress`); call it again, or let the timer continue (every
  10 minutes, up to 4 batches per tick), until `active` is false. Accounts already
  swept to zero are excluded (`excludedZero`). The lock is released between
  batches, and a lock older than 20 minutes is taken over, so it never stays
  held for hours. A second concurrent call returns `#err(#alreadyRunning)`.
  Running again moves nothing more once balances are swept: it is safe to repeat.
- In-flight index: the unfinished DD/DW deposit and withdrawal transfers, sweep
  transfers and routed swaps (status in progress or needs review) are kept in a
  separate index, filled once from the existing records after the upgrade and
  updated as records are created and finish. Resending pending transfers and the
  per-token busy and unsettled-sweep checks read only this index, never the whole
  history. Transfer numbers are assigned in increasing order, so a newer record
  is always found. The index is queryable as OQL table `inflightEntry` (admin).
  `paySetAside` (router, every 10 minutes) visits only the positions of the pool
  concerned and removes zero entries.
- Units: amounts are base units of the token; timestamps are nanoseconds since the
  epoch (Int); ids and counters are Nat.

## Paged DEX history, reserve progress and excluded accounts (PTM-9f)

- `getDexTransfersPage(owner, cursor, limit)`: see the DEX queries above. Open to
  every caller, any principal can be read; no identity is derived from the caller.
- Reserve check progress: `getDexReserveStatus().progress` has `phase`
  (`#idle` before the first run, `#inProgress` while the cursor has not
  finished, `#finished` after a complete run), `batch` (the batch being read, or
  the last one read between two timer ticks, at least 1 while in progress),
  `totalBatches` (an estimate while in progress, exact once finished) and
  `alertDecided`. Read it as in progress (batch x of y). Poll at most once a
  minute: the continuation timer runs every 60 seconds. `batch` and
  `totalBatches` are also OQL columns of table `dexReserveRun`.
- The zero-compared alert is decided only when the complete run has ended: no
  alert is raised or evaluated after the first batch or during the run, and
  `alertDecided` is true only after the run has finished. During a run a visible
  `alert` is the one of an earlier run; a finished run that compared at least one
  account clears it. The status is a query and safe to repeat; a failed or
  interrupted batch resumes from the stored cursor at the next tick.
- No 30-day exclusion any more. An account swept to zero stays excluded from the
  reserve check and the sweep until it is re-included, in two ways: (1) at once,
  when the DEX records a new deposit (`depositToDex`), pair request
  (`requestPair`), swap (`swap`, `routedSwap`, including routed swaps) or
  withdrawal (`withdrawFromDex`) for that owner and token, so the account is read
  again at the next reserve check and sweep; (2) by the daily re-read below. The
  re-inclusion only removes the exclusion mark: no balance, block or
  `sale.reserved` is changed.
- Daily re-read of the excluded accounts: a timer (every 10 minutes, re-armed on
  every install and upgrade) starts a pass when 24 hours have passed since the
  last complete pass (or there has been none), then reads the ledger balance of
  the excluded accounts in batches of the batch size from a persisted cursor. A
  non-zero balance removes the exclusion at once (counted in `reincluded`); a
  zero balance keeps it; a failed read keeps it and is counted in `unreadable`.
  The SWEEP lock is taken for one batch only and released between batches (a
  lock older than 20 minutes is taken over), so a pass never holds it for hours.
  The pass only reads ledgers and moves nothing, so like the reserve check and the
  sweep it also runs while the DEX is paused. Its state is
  `getDexReserveStatus().excludedReread` (admin): `active`, `runId`, `startedAt`,
  `excludedCount`, `read`, `reincluded`, `unreadable`, `batchSize`,
  `lastBatchAt`, `lastFinishedAt` and `nextRunAt` (lastFinishedAt + 24 h; null
  before the first pass), also OQL table `dexExcludedReread` (admin). The
  excluded accounts are OQL table `dexZeroedAccount` (admin). Running a pass
  twice is harmless.

## USDT and USDC deposits from Ethereum

Ethereum USDT and USDC reach the app as ckUSDT / ckUSDC through the chain-key
ckETH minter (`sv3dd-oaaaa-aaaar-qacoa-cai`) and its ckERC20 deposit helper
contract. Native ETH reaches the app as ckETH through the minter's native ETH
deposit helper contract (its address is read from the minter and cached). Other
ERC-20 tokens are not supported. Token
argument: `Erc20Token` = `#usdt`, `#usdc` or `#eth`. For `#eth` the same endpoints, stages,
errors, refunds and notifications apply, the Ethereum token contract address is the empty
text, the ledger is `ss2fx-dyaaa-aaaar-qacoq-cai` (18 decimals, wei, fee 2_000_000_000_000),
and the minimum deposit is the minter's ETH minimum. Amounts are in token base units
(6 decimals for ckUSDT and ckUSDC), TTTI-T in e8 base units, timestamps in
nanoseconds (Int), counters Nat.

- Native ETH (`#eth`): the user sends ETH from an Ethereum wallet to the minter's
  native ETH deposit helper contract (`helperContractAddress` of the info; the
  variant that takes a principal and a subaccount), with `ownerBytes32` as the
  principal and `subaccountBytes32` as the personal deposit subaccount. The minter
  mints ckETH (18 decimals, wei) into that subaccount after the Ethereum
  confirmations; the check detects it by the ckETH ledger balance (or the mint
  block) of the subaccount. Viewing the info records nothing: tracking starts only
  when `checkErc20Deposit(#eth)` detects a deposit. A deposit that cannot be minted
  into TTTI-T is refunded automatically as ckETH to the user's wallet, minus the
  ckETH ledger fee (retry-safe: the same request is resent with the same memo and
  created_at_time). Poll every `suggestedPollSeconds`; the 10 minute timer also
  follows tracked deposits. A ckETH mint needs a fresh ETH-USD rate (Coinbase then
  CoinGecko, valid one hour, the two sources within 2%); without one the mint is
  refused before any funds are taken and the ckETH stays held (convert later with
  `convertMyHeldErc20(#eth, params)`) or is refunded under the cause rules. There
  is no fallback rate and no ckETH pool.
- Two destinations per user and token, both stable and recomputable (no
  secret). Purchase path: owner = this canister, subaccount =
  [0xE2, principal length, principal bytes, zero padding] of the caller
  (derived from the caller's principal; the tag differs from the BTC 0xBD
  subaccount). Wallet path: owner = the user's own principal, zero
  subaccount; the ckUSDT / ckUSDC lands in the user's wallet, no TTTI-T and
  no app fee.
- `getErc20DepositInfo(token : Erc20Token) : Erc20DepositInfoResult` (update
  call, signed caller only: the anonymous principal gets `#Err` with code
  `#anonymousCaller`): helper contract address (read from the minter
  and cached, refreshed by a timer; null before the first read), destination
  principal, subaccount as 64 hex characters and as the 32 byte form
  (`0x` + 64 hex) the helper contract takes (`ownerBytes32`,
  `subaccountBytes32`), Ethereum token contract address, ledger id (ckUSDT
  `cngnf-vqaaa-aaaar-qag4q-cai`, ckUSDC `xevnm-gaaaa-aaaar-qafnq-cai`),
  decimals, ledger fee and minimum deposit amount, `purchaseFeeBps` and
  `suggestedPollSeconds`. Never traps; a minter that cannot be reached
  leaves the last cached or default values.
- `checkErc20Deposit(token) : Erc20DepositResult` (update call, signed caller
  only; one purchase at a time per principal, otherwise `#Err` with code
  `#purchaseInProgress`): reads the ckUSDT / ckUSDC ledger balance of the
  caller's deposit subaccount and tracks each new balance as its own deposit
  (several back-to-back deposits are each processed once). The Ethereum
  transaction hash is read from the mint block memo when it can be decoded,
  else `ethTxHash` is null. It does not mint TTTI-T by itself.
- `convertMyHeldErc20(token, params : DepositMintParams) : Erc20DepositResult`
  (update call, signed caller only, purchase lock): converts the caller's own
  held ckUSDT / ckUSDC into TTTI-T with the same PTM-10b rules, parameters,
  slippage tolerance, payment cap, deadline, 1 USD minimum and 1 TTTI-T
  ceiling as `convertMyHeldBtc` (USDT and USDC valued in USD like the
  existing ckUSDT / ckUSDC mint), with the 1% app fee. A refused mint takes
  nothing; the cause is in `deposits[].conversionCause`. A caller without a
  tracked deposit gets `#Err` with code `#noDepositYet`; missing purchase
  acknowledgements give `#acknowledgementRequired`. Calling it again is safe:
  each deposit is converted or refunded at most once.
- `getMyErc20Deposits(token) : { purchase : ?DepositTracking; wallet :
  ?DepositTracking }` (query): only the caller's own tracking.
- Wallet-path `*For` endpoints take `owner : Principal` and never touch
  purchase data: `getErc20DepositInfoFor(owner, token)`,
  `checkErc20DepositFor(owner, token)` (reads the owner's own ckUSDT /
  ckUSDC balance only) and `getMyErc20DepositsFor(owner, token) :
  ?DepositTracking` (query). The anonymous principal and this canister are
  refused (`#Err` / null), like the BTC `*For` endpoints.
- Stages of `DepositEntry.stage`: `awaitingDeposit`, `ethTxDetected`,
  `confirming`, `ckTokenReceived`, `minting`, `delivered`, `refunded`,
  `error` (see `errorKind` and `errorMessage`). Each entry has
  `paidAmount`, `feeAmount`, `netAmount`, `tttiReceived`, `refundedAmount`,
  `ledgerBlockIndex`, `ethTxHash`, `conversionId`, `conversionCause`,
  `causePermanent` and the current `refund` attempt. The paid / received
  ratio is `netAmount` against `tttiReceived`.
- Polling: send the ERC-20 to the helper contract with the values above,
  wait for Ethereum finality and the minter mint (several minutes), then
  poll `checkErc20Deposit` / `getMyErc20Deposits` about every
  `suggestedPollSeconds`. A background timer also checks balances and
  retries pending conversions and refunds every 10 minutes and is re-armed
  on every install and upgrade.
- Refunds: when a conversion fails after the ledger credit in a permanent
  way (ceiling reached, refused mint kept beyond 24 h, trap), the net amount
  is sent back automatically to the caller's own wallet account with a
  unique memo (prefix ER) and `created_at_time`; the ledger fee is deducted
  from the refunded amount and recorded. A refund whose outcome stays
  unknown after 23 h is listed as admin review kind `#ER` (id = refund
  attempt `n`): Arrived(block) records it refunded, Not arrived opens a new
  attempt sent by the timer; `markRefundedManually` returns
  `#notApplicable` for `#ER`. Retrying is safe: the ledger deduplicates by
  memo and `created_at_time`.
- History and OQL: deposits and refunds appear in the admin history (ids
  `ED-...` and `ER-...`) with paid, fee, net and TTTI-T received amounts and
  the paid / received ratio. OQL table `erc20DepositTracking`: a signed
  caller sees their own rows, admins see all rows.
- Errors: `#Err({ code; message })` with `anonymousCaller`,
  `acknowledgementRequired`, `purchaseInProgress`, `noDepositYet`,
  `minterUnavailable` or `tokenNotSupported`. Respect `minDepositAmount`:
  a smaller Ethereum deposit is not credited by the minter.

- Errors and gotchas: a non-admin call to an admin endpoint above returns the
  typed error or traps as described for that endpoint; `getDexTransfersPage` never
  fails (an unknown owner or cursor 0 gives an empty page). Timestamps are
  nanoseconds (Int); counters and transfer numbers are Nat.
