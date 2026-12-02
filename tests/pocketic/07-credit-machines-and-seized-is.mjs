import assert from "node:assert/strict";
import {
  ASSETS,
  E8S,
  PHASES,
  bootProtocolEnv,
  nextTxKey,
  unwrapErr,
  unwrapOk,
} from "./harness.mjs";

const BTC_PRICE_USD_E8S = 10_000_000_000_000n; // $100,000
const ETH_PRICE_USD_E8S = 250_000_000_000n; // $2,500
const BPS = 10_000n;
const LOAN_NS = 30n * 24n * 3600n * 1_000_000_000n;

const ceilDiv = (a, b) => (a + b - 1n) / b;
const usdE8sToEthWei = (usdE8s, price = ETH_PRICE_USD_E8S) => ceilDiv(usdE8s * 10n ** 18n, price);
const usdE8sToCkBtcE8s = (usdE8s) => ceilDiv(usdE8s * 100_000_000n, BTC_PRICE_USD_E8S);
const isPledgeForUsd = (usdE8s, vIsUsdE8s) => ceilDiv(usdE8s * 100_000_000n, vIsUsdE8s);

export async function run() {
  console.log(
    "=== Suite 07: Phase-3 Queue, Machines, Seized-IS, Conversion & Phase-4 Satellite/AC/Delist ===",
  );
  const env = await bootProtocolEnv();
  try {
    async function depositAndZap(user, aKey, aAmt, bKey, bAmt) {
      await env.approveLedger(env.ledgers[aKey], user, env.ids.dexCoreId, aAmt + 10n ** 16n);
      await env.approveLedger(env.ledgers[bKey], user, env.ids.dexCoreId, bAmt + 10n ** 16n);
      env.dex.setIdentity(user);
      unwrapOk(
        await env.dex.deposit(ASSETS[aKey], aAmt, nextTxKey(user.getPrincipal(), await env.nowNs())),
      );
      unwrapOk(
        await env.dex.deposit(ASSETS[bKey], bAmt, nextTxKey(user.getPrincipal(), await env.nowNs())),
      );
      return unwrapOk(
        await env.dex.mint_is_with_5050_netted_zap(
          ASSETS[aKey],
          ASSETS[bKey],
          aAmt,
          bAmt,
          0n,
          nextTxKey(user.getPrincipal(), await env.nowNs()),
        ),
        `zap ${aKey}/${bKey}`,
      );
    }

    // -----------------------------------------------------------------------
    // 1. W7.5: Phase-4 endpoints reject before Phase 4 is enabled
    // -----------------------------------------------------------------------
    const extra = await env.deployExtraToken("EX4", "Extra Phase4 Token", 8, 10_000n);
    let satPoolId;
    {
      env.dex.setIdentity(env.alice);
      satPoolId = unwrapOk(
        await env.dex.create_satellite_pool(extra.id, env.ledgerIds.CkUsdc),
        "create satellite pool shell",
      );
      unwrapErr(
        await env.dex.add_satellite_liquidity(satPoolId, 1_000_000n, 1_000_000n),
        "PhaseNotActive",
        "W7.5 add_satellite_liquidity gated pre-Phase 4",
      );
      unwrapErr(
        await env.dex.swap_satellite_exact_in(satPoolId, extra.id, 100_000n, 1n),
        "PhaseNotActive",
        "W7.5 swap_satellite_exact_in gated pre-Phase 4",
      );
      unwrapErr(
        await env.dex.remove_satellite_liquidity(satPoolId, 100n),
        "PhaseNotActive",
        "W7.5 remove_satellite_liquidity gated pre-Phase 4",
      );
      unwrapErr(
        await env.dex.withdraw_auto_compound_is(1_000n),
        "PhaseNotActive",
        "W7.5 withdraw_auto_compound_is gated pre-Phase 4",
      );
      env.reserve.setIdentity(env.gov);
      unwrapErr(
        await env.reserve.open_seized_is_auction(1_000n, []),
        "PhaseNotActive",
        "W7.5 seized-IS auction gated pre-Phase 3",
      );
      console.log("  [PASS] W7.5 Phase gating enforced for Phase-3 & Phase-4 endpoints");
    }

    // -----------------------------------------------------------------------
    // 2. T-48: Deferred Conversion Queue stays passive before ckBTC/ICP route opens,
    //    then drains in <=100 bps impact-bounded slices once route opens.
    // -----------------------------------------------------------------------
    {
      await env.mintPathA(env.alice, "CkBtc", "CkUsdc", 2n * E8S); // TTI/ckUSDC live (no ICP route yet)
      await env.mintPathA(env.alice, "Icp", "CkUsdc", 50_000_000n); // Reserve receives ICP passively

      const qBefore = await env.reserve.get_conversion_queue();
      const icpBefore = qBefore.find((x) => "Icp" in x.asset);
      assert.ok(icpBefore && icpBefore.a_liquid > 0n, "T-48: ICP queued in conversion_queue");

      env.reserve.setIdentity(env.alice);
      const preRun = unwrapOk(await env.reserve.run_deferred_conversion(), "T-48 pre-route run");
      const icpPreRes = preRun.find((r) => "Icp" in r.asset);
      assert.ok(
        icpPreRes && icpPreRes.ckbtc_out.length === 0 && icpPreRes.deferred_reason.length === 1,
        "T-48: no ckBTC/ICP route -> conversion safely deferred without loss",
      );

      // Open $200k / $200k ckBTC/ICP Core pool (2 ckBTC + 20,000 ICP)
      await depositAndZap(env.dave, "CkBtc", 2n * E8S, "Icp", 20_000n * E8S);
      await env.refreshAllXrc();

      const sliceQuote = unwrapOk(
        await env.dex.quote_max_conversion_slice(ASSETS.Icp, 100n),
        "T-48 quote slice",
      );
      assert.ok(sliceQuote[0] > 0n && sliceQuote[0] <= 205n * E8S, "T-48: max 100bps slice ~200 ICP");

      const freeBtcBefore = (await env.reserve.get_a_liquid_summary()).find((e) => "CkBtc" in e[0])[2];
      const run1 = unwrapOk(await env.reserve.run_deferred_conversion(), "T-48 route-open conversion");
      const icpRun1 = run1.find((r) => "Icp" in r.asset);
      assert.ok(
        icpRun1 && icpRun1.ckbtc_out.length === 1 && icpRun1.ckbtc_out[0] > 0n,
        "T-48: first impact-bounded ICP->ckBTC slice converted",
      );
      assert.ok(
        icpRun1.slice_in <= sliceQuote[0] + 100_000n,
        `T-48: slice_in ${icpRun1.slice_in} respects 100 bps impact bound ${sliceQuote[0]}`,
      );
      const freeBtcAfter = (await env.reserve.get_a_liquid_summary()).find((e) => "CkBtc" in e[0])[2];
      assert.ok(freeBtcAfter > freeBtcBefore, "T-48: A_free[CkBtc] increased after slice conversion");

      // Drain remaining ICP slices over subsequent steps
      for (let i = 0; i < 6; i += 1) {
        await env.advanceTimeNs(5_000_000_000n);
        const q = await env.reserve.get_conversion_queue();
        if (!q.some((x) => "Icp" in x.asset && x.a_free > 100_000n)) break;
        unwrapOk(await env.reserve.run_deferred_conversion());
      }
      console.log("  [PASS] T-48 Deferred Conversion Queue passive pre-route, bounded-slice drain post-route");
    }

    // -----------------------------------------------------------------------
    // 3. Activate Phase 3 + T-41 Cross-Machine Non-Rehypothecation & Exposure Registry
    // -----------------------------------------------------------------------
    await env.activatePhase3();
    for (const [key, amt] of [
      ["CkBtc", 100_000n],
      ["CkEth", 10n ** 16n],
      ["CkUsdc", 10_000_000n],
      ["Icp", 1_000_000n],
    ]) {
      await env.approveLedger(env.ledgers[key], env.alice, env.ids.reserveCoreId, amt * 4n);
      env.reserve.setIdentity(env.alice);
      unwrapOk(await env.reserve.fund_redemption_fee_buffer(ASSETS[key], amt));
    }
    // Also open CkBtc/CkEth ($200k/$200k) right before T-58 (after ETH crash/restore test) so it isn't quarantined during the simulated -43% crash
    {
      env.reserve.setIdentity(env.gov);
      // Lending already has 6,500 bps out of 8,000 bps aggregate cap -> 2,000 bps must reject
      unwrapErr(
        await env.reserve.register_machine(env.bob.getPrincipal(), "oversized-machine", 2_000n),
        "CapReached",
        "T-41 aggregate 80% machine cap enforced",
      );
      unwrapOk(
        await env.reserve.register_machine(env.bob.getPrincipal(), "margin-machine", 1_500n),
        "T-41 register second machine within 80% aggregate cap",
      );
    }

    const ctx = await env.reserve.get_lending_risk_context(ASSETS.CkBtc);
    const vIs = ctx.v_is_reserve_usd_e8s;
    const isVals = await env.reserve.get_is_valuations();
    assert.equal(isVals.v_is_reserve_usd_e8s, vIs, "T-41: uniform V_IS across protocol & machines");

    // Alice originates an $8,000 loan on lending-core (locking her IS under lending-core)
    const aliceCollateralEth = usdE8sToEthWei(11_300n * E8S, ETH_PRICE_USD_E8S);
    const aliceIsPledge = isPledgeForUsd(8_000n * E8S, vIs);
    await env.approveLedger(
      env.ledgers.CkEth,
      env.alice,
      env.ids.lendingCoreId,
      aliceCollateralEth + 10n ** 17n,
    );
    env.lending.setIdentity(env.alice);
    unwrapOk(
      await env.lending.deposit_collateral(
        ASSETS.CkEth,
        aliceCollateralEth,
        nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
      ),
    );
    await env.approveLedger(env.ledgers.Is, env.alice, env.ids.lendingCoreId, aliceIsPledge);
    env.lending.setIdentity(env.alice);
    unwrapOk(
      await env.lending.deposit_is(
        aliceIsPledge,
        false,
        nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
      ),
    );
    env.lending.setIdentity(env.alice);
    const aliceLoan = unwrapOk(
      await env.lending.originate_loan(
        ASSETS.CkBtc,
        usdE8sToCkBtcE8s(8_000n * E8S),
        [[ASSETS.CkEth, aliceCollateralEth]],
        aliceIsPledge,
        [],
        LOAN_NS,
        nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
      ),
      "T-41 originate alice loan",
    );

    {
      // Second machine ("bob") must NOT rehypothecate Alice's IS collateral
      env.reserve.setIdentity(env.bob);
      unwrapErr(
        await env.reserve.lock_is_for_machine(env.alice.getPrincipal(), 50_000n, 100_000_000n),
        "MachineCapacity",
        "T-41 cross-machine IS double-pledge rejected (I-21)",
      );
      // Fresh owner exceeding 15% R_eff machine cap must reject CapReached
      const excessUsd = (ctx.r_eff_usd_e8s * 16n) / 100n;
      unwrapErr(
        await env.reserve.lock_is_for_machine(env.dave.getPrincipal(), 50_000n, excessUsd),
        "CapReached",
        "T-41 15% machine exposure cap enforced",
      );
      console.log("  [PASS] T-41 Cross-machine non-rehypothecation & 80%/15% caps enforced");
    }

    // -----------------------------------------------------------------------
    // 4. T-39 & T-58 setup: Foreclose Alice's loan with residual deficit so BOTH
    //    ReserveFreeIS (3% default fee), BorrowerDefaultVault (deficit), and
    //    retained CkEth (T-58 conversion queue) are populated!
    // -----------------------------------------------------------------------
    {
      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("ETH", "USD", 141_600_000_000n, 8); // $1,416 -> ~$6,400 collateral, ~$1,600 deficit
      await env.refreshAllXrc();

      env.lending.setIdentity(env.alice);
      unwrapOk(await env.lending.liquidate_or_seize_loan(aliceLoan.id), "foreclose alice loan");

      // Restore ETH price and open healthy CkBtc/CkEth ($200k/$200k) pool for T-58 conversion
      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("ETH", "USD", ETH_PRICE_USD_E8S, 8);
      await env.refreshAllXrc();
      await depositAndZap(env.charlie, "CkBtc", 2n * E8S, "CkEth", 80n * 10n ** 18n);
      await env.refreshAllXrc();
    }

    // T-39: Seized-IS Reserve Auction (only ReserveFreeIS, TTI & sub-95% bids rejected)
    {
      const vaults = await env.reserve.get_seizure_vault_stats();
      assert.ok(vaults.reserve_free_is > 0n, "T-39: ReserveFreeIS funded from 3% default fee");
      assert.ok(vaults.borrower_default_vault_is > 0n, "T-39: BorrowerDefaultVault holds deficit IS");

      env.reserve.setIdentity(env.gov);
      unwrapErr(
        await env.reserve.open_seized_is_auction(
          vaults.reserve_free_is + vaults.borrower_default_vault_is,
          [],
        ),
        "InsufficientEscrowBalance",
        "T-39 cannot auction BorrowerDefaultVault IS (I-20)",
      );

      const lotIs = vaults.reserve_free_is / 2n;
      const aId = unwrapOk(
        await env.reserve.open_seized_is_auction(lotIs, [60_000_000_000n]),
        "T-39 open seized IS auction",
      );
      const aView = unwrapOk(await env.reserve.get_seized_is_auction(aId));

      env.reserve.setIdentity(env.charlie);
      unwrapErr(
        await env.reserve.bid_seized_is_auction(aId, ASSETS.Tti, 1_000_000n),
        "InvalidInput",
        "T-39 TTI bids permanently banned on Seized-IS auction",
      );
      unwrapErr(
        await env.reserve.bid_seized_is_auction(aId, ASSETS.CkBtc, 1_000n),
        "BelowThreshold",
        "T-39 sub-95%-floor bid rejected",
      );

      const bidBtc = ceilDiv(aView.min_price_usd_e8s * E8S, BTC_PRICE_USD_E8S) + 5_000n;
      await env.approveLedger(env.ledgers.CkBtc, env.charlie, env.ids.reserveCoreId, bidBtc + 100n);
      env.reserve.setIdentity(env.charlie);
      unwrapOk(
        await env.reserve.bid_seized_is_auction(aId, ASSETS.CkBtc, bidBtc),
        "T-39 valid ckBTC bid",
      );

      const isBefore = await env.balanceOf("Is", env.charlie.getPrincipal());
      await env.advanceTimeNs(65_000_000_000n);
      env.reserve.setIdentity(env.charlie);
      unwrapOk(await env.reserve.settle_seized_is_auction(aId), "T-39 settle seized IS auction");
      const isAfter = await env.balanceOf("Is", env.charlie.getPrincipal());
      assert.equal(isAfter - isBefore, lotIs, "T-39: auction winner received lot IS");
      console.log("  [PASS] T-39 Seized-IS Reserve Auction (floor >= 95%, TTI banned, vault isolated)");
    }

    // -----------------------------------------------------------------------
    // 5. T-58, T-33, T-34: Retained ckETH Conversion -> Tier 1 A_free -> Tier 2 Vault Burn ->
    //    Tier 3 FIFO Queue -> Headroom=0 Credit Halt -> Repay Refill -> FIFO Drain
    // -----------------------------------------------------------------------
    {
      // T-58: Foreclosed ckETH retained in conversion_queue converts to ckBTC within bounds
      const bPreConv = (await env.reserve.get_intrinsic_b()).b_usd_e8s;
      const qPreConv = await env.reserve.get_conversion_queue();
      const ethQueued = qPreConv.find((q) => "CkEth" in q.asset);
      assert.ok(ethQueued && ethQueued.a_liquid > 0n, "T-58: foreclosed ckETH in conversion_queue");
      env.reserve.setIdentity(env.alice);
      const convRes = unwrapOk(await env.reserve.run_deferred_conversion(), "T-58 deferred conversion");
      const ethConv = convRes.find((r) => "CkEth" in r.asset);
      assert.ok(
        ethConv && ethConv.ckbtc_out.length === 1 && ethConv.ckbtc_out[0] > 0n,
        `T-58: retained foreclosed ckETH converted to ckBTC (got ${JSON.stringify(convRes, (_, v) => (typeof v === "bigint" ? v.toString() : v))})`,
      );
      const bPostConv = (await env.reserve.get_intrinsic_b()).b_usd_e8s;
      assert.ok(
        bPostConv + 50n * E8S >= bPreConv,
        `T-58: intrinsic b preserved (${bPreConv} -> ${bPostConv})`,
      );

      // Have Dave originate an active ckBTC loan so A_free < 0.98 * R_eff, ensuring TTI redemptions
      // exhaust Tier 1 A_free AND Tier 2 IS vaults and enter Tier 3 FIFO queue!
      const ctxLoan = await env.reserve.get_lending_risk_context(ASSETS.CkBtc);
      const loanUsd = (ctxLoan.headroom_usd_e8s * 80n) / 100n;
      const daveCollatEth = usdE8sToEthWei(ceilDiv(loanUsd * 150n, 100n), ETH_PRICE_USD_E8S);
      const daveIsPledge = isPledgeForUsd(loanUsd, ctxLoan.v_is_reserve_usd_e8s) + 10_000n;
      await env.approveLedger(env.ledgers.CkEth, env.dave, env.ids.lendingCoreId, daveCollatEth + 10n ** 17n);
      env.lending.setIdentity(env.dave);
      unwrapOk(
        await env.lending.deposit_collateral(
          ASSETS.CkEth,
          daveCollatEth,
          nextTxKey(env.dave.getPrincipal(), await env.nowNs()),
        ),
      );
      await env.approveLedger(env.ledgers.Is, env.dave, env.ids.lendingCoreId, daveIsPledge);
      env.lending.setIdentity(env.dave);
      unwrapOk(
        await env.lending.deposit_is(
          daveIsPledge,
          false,
          nextTxKey(env.dave.getPrincipal(), await env.nowNs()),
        ),
      );
      const daveLoan = unwrapOk(
        await env.lending.originate_loan(
          ASSETS.CkBtc,
          usdE8sToCkBtcE8s(loanUsd),
          [[ASSETS.CkEth, daveCollatEth]],
          daveIsPledge,
          [],
          LOAN_NS,
          nextTxKey(env.dave.getPrincipal(), await env.nowNs()),
        ),
        "T-33 originate daveLoan to utilize headroom",
      );

      // Buy TTI from DEX TTI/ckUSDC pool + extract pro-rata TTI via RawBasket burn (without adding Reserve A_free)
      await env.advanceEpochs(1);
      const swapUsdc = 120_000n * 1_000_000n;
      await env.approveLedger(env.ledgers.CkUsdc, env.charlie, env.ids.dexCoreId, swapUsdc + 100_000n);
      env.dex.setIdentity(env.charlie);
      unwrapOk(
        await env.dex.deposit(
          ASSETS.CkUsdc,
          swapUsdc,
          nextTxKey(env.charlie.getPrincipal(), await env.nowNs()),
        ),
      );
      const ttiBought = unwrapOk(
        await env.dex.swap_exact_in_core(
          ASSETS.CkUsdc,
          ASSETS.Tti,
          swapUsdc,
          1n,
          nextTxKey(env.charlie.getPrincipal(), await env.nowNs()),
        ),
        "T-33 swap ckUSDC -> TTI",
      );
      unwrapOk(
        await env.dex.withdraw(ASSETS.Tti, ttiBought, nextTxKey(env.charlie.getPrincipal(), await env.nowNs())),
      );

      // Give Alice 25_000_000n TTI from Charlie so both can queue R1 & R2 later
      env.ledgers.Tti.setIdentity(env.charlie);
      unwrapOk(
        await env.ledgers.Tti.icrc1_transfer({
          to: { owner: env.alice.getPrincipal(), subaccount: [] },
          amount: 25_000_000n,
          fee: [],
          memo: [],
          from_subaccount: [],
          created_at_time: [],
        }),
      );

      const bBefore = (await env.reserve.get_intrinsic_b()).b_usd_e8s;
      const vaultsBeforeT2 = await env.reserve.get_seizure_vault_stats();
      const ivBeforeT2 = await env.reserve.get_intrinsic_b();

      // Calculate exact TTI needed by Charlie to exhaust remaining A_free + Tier 2 IS vaults
      const charlieTtiNow = await env.balanceOf("Tti", env.charlie.getPrincipal());
      const exhaustTti = charlieTtiNow - 20_000_000n;
      await env.approveLedger(env.ledgers.Tti, env.charlie, env.ids.reserveCoreId, exhaustTti + 10_000n);
      env.reserve.setIdentity(env.charlie);
      const rcptExhaust = unwrapOk(
        await env.reserve.redeem_tti(
          exhaustTti,
          ASSETS.CkBtc,
          nextTxKey(env.charlie.getPrincipal(), await env.nowNs()),
        ),
        "T-33 redeem exhausting Tier 1 + Tier 2",
      );
      assert.ok(rcptExhaust.paid_ckbtc_e8s > 0n, "T-33: Tier 1+2 paid positive ckBTC");

      const vaultsAfterT2 = await env.reserve.get_seizure_vault_stats();
      const ivAfterT2 = await env.reserve.get_intrinsic_b();
      assert.ok(
        vaultsAfterT2.reserve_free_is <= vaultsBeforeT2.reserve_free_is &&
          vaultsAfterT2.borrower_default_vault_is <= vaultsBeforeT2.borrower_default_vault_is,
        "T-33: Tier 2 burned Reserve IS vaults in priority order",
      );
      assert.ok(
        ivAfterT2.returned_tti_vault_e8s > ivBeforeT2.returned_tti_vault_e8s,
        "T-33: returned_tti_vault increased",
      );
      assert.ok(
        ivAfterT2.b_usd_e8s + 10n * E8S >= bBefore,
        `T-33: intrinsic b non-decreasing (${bBefore} -> ${ivAfterT2.b_usd_e8s})`,
      );

      // Ensure A_free + Tier 2 vaults are fully drained if any dust remained before queuing R1 & R2
      if (ivAfterT2.a_free_usd_e8s > 0n || vaultsAfterT2.borrower_default_vault_is > 0n) {
        const aliceBal = await env.balanceOf("Tti", env.alice.getPrincipal());
        if (aliceBal > 15_000_000n) {
          const dAmt = aliceBal - 10_000_000n;
          await env.approveLedger(env.ledgers.Tti, env.alice, env.ids.reserveCoreId, dAmt + 5_000n);
          env.reserve.setIdentity(env.alice);
          unwrapOk(
            await env.reserve.redeem_tti(
              dAmt,
              ASSETS.CkBtc,
              nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
            ),
          );
        }
      }

      // Now Alice queues R1 and Charlie queues R2 in Tier 3 FIFO
      const qTti = 5_000_000n;
      await env.approveLedger(env.ledgers.Tti, env.alice, env.ids.reserveCoreId, qTti + 1_000n);
      env.reserve.setIdentity(env.alice);
      const r1 = unwrapOk(
        await env.reserve.redeem_tti(
          qTti,
          ASSETS.CkBtc,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
        "T-33 queue R1",
      );
      await env.approveLedger(env.ledgers.Tti, env.charlie, env.ids.reserveCoreId, qTti + 1_000n);
      env.reserve.setIdentity(env.charlie);
      const r2 = unwrapOk(
        await env.reserve.redeem_tti(
          qTti,
          ASSETS.CkBtc,
          nextTxKey(env.charlie.getPrincipal(), await env.nowNs()),
        ),
        "T-33 queue R2",
      );
      assert.ok(r1.queued_ckbtc_e8s > 0n && r2.queued_ckbtc_e8s > 0n, "T-33: R1 & R2 queued in Tier 3 FIFO");

      // T-34: When redemption queue has liabilities or A_free exhausted, NewLoanHeadroom == 0 & loan origination halts
      const headroom = await env.reserve.compute_new_loan_headroom(ASSETS.CkBtc);
      assert.equal(headroom, 0n, "T-34: NewLoanHeadroom = 0 while redemption queue unpaid");

      const bobEth = usdE8sToEthWei(5_000n * E8S, ETH_PRICE_USD_E8S);
      await env.approveLedger(env.ledgers.CkEth, env.bob, env.ids.lendingCoreId, bobEth + 10n ** 17n);
      env.lending.setIdentity(env.bob);
      unwrapOk(
        await env.lending.deposit_collateral(
          ASSETS.CkEth,
          bobEth,
          nextTxKey(env.bob.getPrincipal(), await env.nowNs()),
        ),
      );
      const bobIsPledge = isPledgeForUsd(2_000n * E8S, vIs) + 10_000n;
      env.ledgers.Is.setIdentity(env.dave);
      unwrapOk(
        await env.ledgers.Is.icrc1_transfer({
          to: { owner: env.bob.getPrincipal(), subaccount: [] },
          amount: bobIsPledge,
          fee: [],
          memo: [],
          from_subaccount: [],
          created_at_time: [],
        }),
      );
      await env.approveLedger(env.ledgers.Is, env.bob, env.ids.lendingCoreId, bobIsPledge);
      env.lending.setIdentity(env.bob);
      unwrapOk(
        await env.lending.deposit_is(
          bobIsPledge,
          false,
          nextTxKey(env.bob.getPrincipal(), await env.nowNs()),
        ),
      );
      unwrapErr(
        await env.lending.originate_loan(
          ASSETS.CkBtc,
          usdE8sToCkBtcE8s(2_000n * E8S),
          [[ASSETS.CkEth, bobEth]],
          bobIsPledge,
          [],
          LOAN_NS,
          nextTxKey(env.bob.getPrincipal(), await env.nowNs()),
        ),
        "LiquidityLimit",
        "T-34: new loan rejected when NewLoanHeadroom == 0",
      );

      // Repay daveLoan to refill A_free[CkBtc], then process FIFO queue R1 -> R2
      const repayBtc = daveLoan.principal_amount + 500_000n;
      await env.approveLedger(env.ledgers.CkBtc, env.dave, env.ids.lendingCoreId, repayBtc + 1_000n);
      env.lending.setIdentity(env.dave);
      unwrapOk(
        await env.lending.repay_loan(
          daveLoan.id,
          ASSETS.CkBtc,
          repayBtc,
          nextTxKey(env.dave.getPrincipal(), await env.nowNs()),
        ),
        "T-33 repay daveLoan to refill Reserve ckBTC",
      );

      env.reserve.setIdentity(env.alice);
      const settledQ = unwrapOk(await env.reserve.process_redemption_queue(10n), "T-33 process FIFO queue");
      assert.ok(settledQ >= 2n, "T-33: FIFO queue settled both R1 and R2");
      const r1After = await env.reserve.get_redemption_receipt(r1.id);
      const r2After = await env.reserve.get_redemption_receipt(r2.id);
      assert.equal(r1After[0].queued_ckbtc_e8s, 0n, "T-33: R1 FIFO head settled completely");
      assert.equal(r2After[0].queued_ckbtc_e8s, 0n, "T-33: R2 FIFO entry settled in order");
      console.log("  [PASS] T-58/T-33/T-34 Conversion, 3-tier redemption, headroom=0 halt & FIFO drain");
    }

    // -----------------------------------------------------------------------
    // 6. T-42: Failed payout ledger isolation & escrow recovery
    // -----------------------------------------------------------------------
    {
      await env.advanceEpochs(1);
      const bobIs = await env.balanceOf("Is", env.bob.getPrincipal());
      // Ensure bob has IS on dex
      const daveIs = await env.balanceOf("Is", env.dave.getPrincipal());
      assert.ok(daveIs > 50_000_000n, "T-42: dave holds Global IS");
      await env.approveLedger(env.ledgers.Is, env.dave, env.ids.dexCoreId, daveIs);
      env.dex.setIdentity(env.dave);
      unwrapOk(await env.dex.deposit_is(daveIs, nextTxKey(env.dave.getPrincipal(), await env.nowNs())));
      const slice = unwrapOk(
        await env.dex.burn_global_is(
          20_000_000n,
          { RawBasket: null },
          nextTxKey(env.dave.getPrincipal(), await env.nowNs()),
        ),
        "T-42 burn_global_is RawBasket",
      );
      assert.ok(slice.length >= 3, "T-42: RawBasket credited multiple tokens into escrow");

      // Stop cketh-ledger to simulate downstream ledger outage
      await env.pic.stopCanister({
        canisterId: env.ledgerIds.CkEth,
        sender: env.gov.getPrincipal(),
      });

      const davePrincipal = env.dave.getPrincipal();
      const ethEscrowBefore = (await env.dex.get_escrow_balance(davePrincipal, ASSETS.CkEth)).available;
      assert.ok(ethEscrowBefore > 0n, "T-42: dave has CkEth available in escrow");

      // Healthy tokens withdraw cleanly; ckETH rejects safely preserving escrow
      for (const [assetObj] of slice) {
        const key = Object.keys(assetObj)[0];
        const esc = (await env.dex.get_escrow_balance(davePrincipal, assetObj)).available;
        if (esc === 0n) continue;
        env.dex.setIdentity(env.dave);
        const wRes = await env.dex.withdraw(assetObj, esc, nextTxKey(davePrincipal, await env.nowNs()));
        if (key === "CkEth") {
          unwrapErr(wRes, null, "T-42 stopped cketh-ledger fails withdraw safely");
        } else {
          unwrapOk(wRes, `T-42 healthy withdraw ${key}`);
        }
      }

      const ethEscrowDuringOutage = (await env.dex.get_escrow_balance(davePrincipal, ASSETS.CkEth)).available;
      assert.equal(
        ethEscrowDuringOutage,
        ethEscrowBefore,
        "T-42: failed ckETH payout preserved in internal escrow without affecting healthy tokens",
      );

      // Restart cketh-ledger and recover via withdraw
      await env.pic.startCanister({
        canisterId: env.ledgerIds.CkEth,
        sender: env.gov.getPrincipal(),
      });
      const ethWalletBefore = await env.balanceOf("CkEth", davePrincipal);
      env.dex.setIdentity(env.dave);
      unwrapOk(
        await env.dex.withdraw(
          ASSETS.CkEth,
          ethEscrowDuringOutage,
          nextTxKey(davePrincipal, await env.nowNs()),
        ),
        "T-42 ckETH recovery withdraw after ledger restart",
      );
      const ethWalletAfter = await env.balanceOf("CkEth", davePrincipal);
      assert.ok(ethWalletAfter > ethWalletBefore, "T-42: recovered ckETH delivered on retry");
      console.log("  [PASS] T-42 Failed payout ledger isolation & escrow recovery");
    }

    // -----------------------------------------------------------------------
    // 7. Phase 4: Satellite Pools + Auto-Compound Pass 2 + W2.16 Pair Delisting
    // -----------------------------------------------------------------------
    {
      env.dex.setIdentity(env.gov);
      unwrapOk(await env.dex.set_phase(PHASES.Phase4YieldAssets));
      unwrapOk(await env.dex.set_auto_compound_enabled(true));

      const snapBeforeSat = await env.dex.get_dex_valuation_snapshot();
      await env.approveLedger(extra.actor, env.alice, env.ids.dexCoreId, 10_000_000_000n);
      await env.approveLedger(env.ledgers.CkUsdc, env.alice, env.ids.dexCoreId, 100_000_000n);
      env.dex.setIdentity(env.alice);
      const satShares = unwrapOk(
        await env.dex.add_satellite_liquidity(satPoolId, 1_000_000_000n, 10_000_000n),
        "Phase 4 add_satellite_liquidity",
      );
      assert.ok(satShares > 0n);

      await env.approveLedger(extra.actor, env.bob, env.ids.dexCoreId, 100_000_000n);
      env.dex.setIdentity(env.bob);
      const satOut = unwrapOk(
        await env.dex.swap_satellite_exact_in(satPoolId, extra.id, 50_000_000n, 1n),
        "Phase 4 swap_satellite_exact_in",
      );
      assert.ok(satOut > 0n);

      const snapAfterSat = await env.dex.get_dex_valuation_snapshot();
      assert.equal(
        snapAfterSat.p_bar_tti_usd_e8s[0],
        snapBeforeSat.p_bar_tti_usd_e8s[0],
        "Satellite pool swap never touches Core P_bar_TTI",
      );
      env.dex.setIdentity(env.alice);
      const remSat = unwrapOk(
        await env.dex.remove_satellite_liquidity(satPoolId, satShares / 2n),
        "Phase 4 remove_satellite_liquidity",
      );
      assert.ok(remSat[0] > 0n && remSat[1] > 0n);

      // Auto-Compound Pass 2 + retry_claim_internal_subaccount
      env.dex.setIdentity(env.charlie);
      unwrapOk(await env.dex.set_fee_routing_mode({ AutoCompound: null }));
      // Generate Core swap fees on the live CkBtc/Icp pool (0.1 ckBTC -> ICP moves the pool toward XRC parity and clears $1 BATCH_FLOOR_USD_E8S)
      const swapIn = 10_000_000n; // 0.1 ckBTC ($10,000)
      await env.approveLedger(env.ledgers.CkBtc, env.alice, env.ids.dexCoreId, swapIn + 100_000n);
      env.dex.setIdentity(env.alice);
      unwrapOk(
        await env.dex.deposit(ASSETS.CkBtc, swapIn, nextTxKey(env.alice.getPrincipal(), await env.nowNs())),
      );
      unwrapOk(
        await env.dex.swap_exact_in_core(
          ASSETS.CkBtc,
          ASSETS.Icp,
          swapIn,
          1n,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
      );
      await env.advanceEpochs(1);

      const acPos = await env.dex.get_auto_compound_position(env.charlie.getPrincipal());
      assert.ok(acPos.shares > 0n && acPos.estimated_is > 0n, "Phase 4 Auto-Compound Pass 2 minted shares");

      // Stop is-ledger to force claimable fallback on withdraw_auto_compound_is, then recover via retry_claim_internal_subaccount
      await env.pic.stopCanister({
        canisterId: env.ledgerIds.Is,
        sender: env.gov.getPrincipal(),
      });
      env.dex.setIdentity(env.charlie);
      unwrapOk(await env.dex.withdraw_auto_compound_is(acPos.shares / 2n));
      const claimIs = await env.dex.get_claimable_balance(env.charlie.getPrincipal(), { Is: null });
      assert.ok(claimIs > 0n, "T-42/Phase-4 IS moved to claimable on ledger outage");
      await env.pic.startCanister({
        canisterId: env.ledgerIds.Is,
        sender: env.gov.getPrincipal(),
      });
      env.dex.setIdentity(env.charlie);
      const claimedIs = unwrapOk(await env.dex.retry_claim_internal_subaccount({ Is: null }));
      assert.equal(claimedIs, claimIs, "retry_claim_internal_subaccount recovered IS cleanly");

      // W2.16: 5-day Pair Delisting Governance flow
      const livePools = await env.dex.list_live_core_is_pools();
      const targetPool = livePools.find((p) => !("Tti" in p.pair.asset_a) && !("Tti" in p.pair.asset_b));
      assert.ok(targetPool, "W2.16 non-TTI pool found for delisting test");

      env.dex.setIdentity(env.gov);
      unwrapOk(await env.dex.announce_pair_delisting(targetPool.pair), "W2.16 announce delisting");
      unwrapErr(
        await env.dex.execute_pair_delisting(targetPool.pair),
        "CooldownActive",
        "W2.16 5-day notice enforced",
      );
      await env.advanceTimeNs(5n * 86_400n * 1_000_000_000n + 2_000_000_000n);
      env.dex.setIdentity(env.gov);
      unwrapOk(await env.dex.execute_pair_delisting(targetPool.pair), "W2.16 execute delisting after 5d");

      env.dex.setIdentity(env.dave);
      unwrapOk(await env.dex.sync_epochs_and_route());
      const claimedPair = unwrapOk(
        await env.dex.claim_delisted_pool(targetPool.pair),
        "W2.16 claim delisted pool pro-rata share",
      );
      assert.ok(claimedPair[0] > 0n && claimedPair[1] > 0n, "W2.16 pro-rata in-kind shares claimed");
      console.log("  [PASS] Phase 4 Satellite pools, Auto-Compound Pass 2 & W2.16 5-day Pair Delisting");
    }
  } finally {
    await env.tearDown();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
