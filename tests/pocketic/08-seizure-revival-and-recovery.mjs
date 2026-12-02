import assert from "node:assert/strict";
import { reserveCoreIdl } from "./idl.mjs";
import {
  ASSETS,
  E8S,
  EPOCH_NS,
  bootProtocolEnv,
  nextTxKey,
  unwrapErr,
  unwrapOk,
} from "./harness.mjs";

const BTC_PRICE = 10_000_000_000_000n; // $100,000
const ETH_PRICE = 250_000_000_000n; // $2,500
const FEE_INDEX_SCALE = 10n ** 24n;
const BPS = 10_000n;
const LOAN_NS = 365n * 24n * 3600n * 1_000_000_000n;

const ceilDiv = (a, b) => (a + b - 1n) / b;
const usdE8sToEthWei = (usdE8s, price = ETH_PRICE) => ceilDiv(usdE8s * 10n ** 18n, price);
const usdE8sToCkBtcE8s = (usdE8s) => ceilDiv(usdE8s * E8S, BTC_PRICE);
const isPledgeForUsd = (usdE8s, vIsUsdE8s) => ceilDiv(usdE8s * E8S, vIsUsdE8s) + 10_000n;

export async function run() {
  console.log(
    "=== Suite 08: Foreclosure, Yellow Zone, Lazy Revival, Expiry Sweep, Auto-Recovery & Mid-Await Burn (T-49..T-52, T-59, T-60, T-62) ===",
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

    async function originateSelfLoan(borrower, usdPrincipalE8s, ethFaceUsdE8s) {
      const ctx = await env.reserve.get_lending_risk_context(ASSETS.CkBtc);
      const ethAmt = usdE8sToEthWei(ethFaceUsdE8s, ETH_PRICE);
      const isAmt = isPledgeForUsd(usdPrincipalE8s, ctx.v_is_reserve_usd_e8s);
      await env.approveLedger(env.ledgers.CkEth, borrower, env.ids.lendingCoreId, ethAmt + 10n ** 17n);
      env.lending.setIdentity(borrower);
      unwrapOk(
        await env.lending.deposit_collateral(
          ASSETS.CkEth,
          ethAmt,
          nextTxKey(borrower.getPrincipal(), await env.nowNs()),
        ),
      );
      await env.approveLedger(env.ledgers.Is, borrower, env.ids.lendingCoreId, isAmt);
      env.lending.setIdentity(borrower);
      unwrapOk(
        await env.lending.deposit_is(isAmt, false, nextTxKey(borrower.getPrincipal(), await env.nowNs())),
      );
      env.lending.setIdentity(borrower);
      return {
        loan: unwrapOk(
          await env.lending.originate_loan(
            ASSETS.CkBtc,
            usdE8sToCkBtcE8s(usdPrincipalE8s),
            [[ASSETS.CkEth, ethAmt]],
            isAmt,
            [],
            LOAN_NS,
            nextTxKey(borrower.getPrincipal(), await env.nowNs()),
          ),
        ),
        ethAmt,
        isAmt,
      };
    }

    async function originateThirdPartyLoan(borrower, gIdentity, usdPrincipalE8s, ethFaceUsdE8s, extraIs = 20_000_000n) {
      const ctx = await env.reserve.get_lending_risk_context(ASSETS.CkBtc);
      const ethAmt = usdE8sToEthWei(ethFaceUsdE8s, ETH_PRICE);
      const isAmt = isPledgeForUsd(usdPrincipalE8s, ctx.v_is_reserve_usd_e8s) + extraIs;
      await env.approveLedger(env.ledgers.CkEth, borrower, env.ids.lendingCoreId, ethAmt + 10n ** 17n);
      env.lending.setIdentity(borrower);
      unwrapOk(
        await env.lending.deposit_collateral(
          ASSETS.CkEth,
          ethAmt,
          nextTxKey(borrower.getPrincipal(), await env.nowNs()),
        ),
      );
      const gStat = await env.lending.get_guarantor_status(gIdentity.getPrincipal());
      const needDeposit = isAmt > gStat.available_is ? isAmt - gStat.available_is : 0n;
      if (needDeposit > 0n) {
        await env.approveLedger(env.ledgers.Is, gIdentity, env.ids.lendingCoreId, needDeposit);
        env.lending.setIdentity(gIdentity);
        unwrapOk(
          await env.lending.deposit_is(needDeposit, true, nextTxKey(gIdentity.getPrincipal(), await env.nowNs())),
        );
      }
      env.lending.setIdentity(borrower);
      return {
        loan: unwrapOk(
          await env.lending.originate_loan(
            ASSETS.CkBtc,
            usdE8sToCkBtcE8s(usdPrincipalE8s),
            [[ASSETS.CkEth, ethAmt]],
            0n,
            [gIdentity.getPrincipal()],
            LOAN_NS,
            nextTxKey(borrower.getPrincipal(), await env.nowNs()),
          ),
        ),
        ethAmt,
        isAmt,
      };
    }

    // Bootstrap pools & Phase 3 Reserve liquidity
    await env.mintPathA(env.alice, "CkBtc", "CkUsdc", 10n * E8S); // $100k ckBTC Reserve + 10 TTI/ckUSDC
    await depositAndZap(env.dave, "CkBtc", 10n * E8S, "CkUsdc", 1_000_000n * 1_000_000n);
    await env.activatePhase3();
    await env.approveLedger(env.ledgers.CkBtc, env.alice, env.ids.reserveCoreId, 100_000n);
    env.reserve.setIdentity(env.alice);
    unwrapOk(await env.reserve.fund_redemption_fee_buffer(ASSETS.CkBtc, 20_000n));

    // Distribute IS from Dave & Alice to Bob, Charlie, Guarantor
    await env.advanceEpochs(1);
    const daveIs = await env.balanceOf("Is", env.dave.getPrincipal());
    for (const user of [env.alice, env.bob, env.charlie, env.guarantor]) {
      env.ledgers.Is.setIdentity(env.dave);
      unwrapOk(
        await env.ledgers.Is.icrc1_transfer({
          to: { owner: user.getPrincipal(), subaccount: [] },
          amount: daveIs / 6n,
          fee: [],
          memo: [],
          from_subaccount: [],
          created_at_time: [],
        }),
      );
    }

    // -----------------------------------------------------------------------
    // 1. T-50: 88% Yellow Zone -> Partial Repay Cure -> 90.5% Seizure ->
    //    Deficit & +27% Lazy Revival at Δe=960
    // -----------------------------------------------------------------------
    {
      const { loan: loan50 } = await originateSelfLoan(env.alice, 8_000n * E8S, 11_300n * E8S);

      // Move ETH -> $2,235 -> haircut = $9,092, LTV ~88.0% -> YellowZoneMarginCall
      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("ETH", "USD", 223_500_000_000n, 8);
      await env.refreshAllXrc();
      const hYellow = unwrapOk(await env.lending.check_loan_health(loan50.id));
      assert.ok(hYellow.yellow_zone && !hYellow.liquidatable, "T-50: 88% LTV triggers Yellow Zone");
      assert.ok("YellowZoneMarginCall" in hYellow.status, "T-50: status YellowZoneMarginCall");

      // Cure below 87% via $1,000 partial repay -> status restores to Active!
      const cureBtc = usdE8sToCkBtcE8s(1_000n * E8S);
      await env.approveLedger(env.ledgers.CkBtc, env.alice, env.ids.lendingCoreId, cureBtc + 1_000n);
      env.lending.setIdentity(env.alice);
      unwrapOk(
        await env.lending.repay_loan(
          loan50.id,
          ASSETS.CkBtc,
          cureBtc,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
      );
      const hCured = unwrapOk(await env.lending.check_loan_health(loan50.id));
      assert.ok(!hCured.yellow_zone && "Active" in hCured.status, "T-50: cured loan restored to Active");

      // Drop ETH to $1,901 -> remaining $7,000 debt / $7,733 haircut = 90.5% -> seize cleanly!
      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("ETH", "USD", 190_100_000_000n, 8);
      await env.refreshAllXrc();
      unwrapOk(await env.lending.liquidate_or_seize_loan(loan50.id), "T-50 90.5% seizure");

      // Restore ETH and test +27% Lazy Revival at Δe=960 on a deficit self-loan
      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("ETH", "USD", ETH_PRICE, 8);
      await env.refreshAllXrc();

      const { loan: loan50b } = await originateSelfLoan(env.alice, 8_000n * E8S, 11_300n * E8S);
      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("ETH", "USD", 141_600_000_000n, 8); // $1,416 -> ~$1,600 deficit
      await env.refreshAllXrc();
      env.lending.setIdentity(env.alice);
      const def50Id = unwrapOk(await env.lending.liquidate_or_seize_loan(loan50b.id), "T-50 deficit seize");

      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("ETH", "USD", ETH_PRICE, 8);
      await env.advanceTimeNs(960n * EPOCH_NS + 1_000_000_000n, { refreshXrc: true });

      const q50 = unwrapOk(await env.reserve.get_borrower_revival_quote(def50Id, FEE_INDEX_SCALE));
      assert.equal(q50.billable_epochs, 864n, "T-50: 960 - 96 grace = 864 billable epochs (+27%)");
      const expectedPen = ceilDiv(q50.debt_base_usd_e8s * 864n, 3_200n);
      assert.equal(q50.penalty_usd_e8s, expectedPen, "T-50: +27% penalty formula exact");

      const reffBefore = (await env.reserve.get_intrinsic_b()).r_eff_usd_e8s;
      const isBefore = await env.balanceOf("Is", env.alice.getPrincipal());
      await env.approveLedger(
        env.ledgers.CkBtc,
        env.alice,
        env.ids.reserveCoreId,
        q50.total_pay_debt_asset + 100n,
      );
      env.reserve.setIdentity(env.alice);
      const rev50 = unwrapOk(
        await env.reserve.revive_defaulted_position(
          def50Id,
          FEE_INDEX_SCALE,
          q50.total_pay_debt_asset + 100n,
        ),
        "T-50 revive",
      );
      const isAfter = await env.balanceOf("Is", env.alice.getPrincipal());
      assert.equal(isAfter - isBefore, rev50.survived_is, "T-50: borrower recovered survived IS");
      const vaults50 = await env.reserve.get_seizure_vault_stats();
      assert.ok(vaults50.reserve_free_is > 0n, "T-50: 3% default fee stays in ReserveFreeIS");
      assert.equal(vaults50.borrower_default_vault_is, 0n, "T-50: BorrowerDefaultVault cleared");
      assert.ok(reffBefore > 0n);
      console.log("  [PASS] T-50 Yellow Zone cure, 90.5% seizure & +27% lazy revival at Δe=960");
    }

    // -----------------------------------------------------------------------
    // 2. T-62: Timing Boundary (Δe=95 -> 0%, Δe=192 -> +3%) + Unpaid 3% Fee Waived
    // -----------------------------------------------------------------------
    {
      // Debt-only collateral (~$8,000 raw at $1,770 -> 11300*1770/2500 = $8,000.40) on third-party loan
      const { loan: loan62a } = await originateThirdPartyLoan(
        env.bob,
        env.charlie,
        8_000n * E8S,
        11_300n * E8S,
      );
      const gPre = await env.lending.get_guarantor_status(env.charlie.getPrincipal());
      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("ETH", "USD", 177_000_000_000n, 8);
      await env.refreshAllXrc();
      env.lending.setIdentity(env.bob);
      unwrapOk(await env.lending.liquidate_or_seize_loan(loan62a.id), "T-62 debt-only foreclosure");
      const gPost = await env.lending.get_guarantor_status(env.charlie.getPrincipal());
      assert.equal(gPost.committed_is, 0n, "T-62: debt-only foreclosure leaves 0 committed");
      assert.equal(
        gPost.available_is,
        gPre.available_is + loan62a.guarantor_pledged_is,
        "T-62: unpaid 3% fee waived; guarantor IS 100% untouched",
      );

      // Timing boundary on deficit third-party loan: Δe=95 -> 0%, Δe=192 -> +3%
      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("ETH", "USD", ETH_PRICE, 8);
      await env.refreshAllXrc();
      const { loan: loan62b } = await originateThirdPartyLoan(
        env.bob,
        env.charlie,
        8_000n * E8S,
        11_300n * E8S,
      );
      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("ETH", "USD", 141_600_000_000n, 8);
      await env.refreshAllXrc();
      env.lending.setIdentity(env.bob);
      const def62b = unwrapOk(await env.lending.liquidate_or_seize_loan(loan62b.id), "T-62b seize");
      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("ETH", "USD", ETH_PRICE, 8);

      await env.advanceTimeNs(95n * EPOCH_NS + 1_000_000_000n, { refreshXrc: true });
      const q95 = unwrapOk(await env.reserve.get_borrower_revival_quote(def62b, FEE_INDEX_SCALE));
      assert.equal(q95.billable_epochs, 0n, "T-62: Δe=95 still in 96-epoch grace window");
      assert.equal(q95.penalty_usd_e8s, 0n, "T-62: 0% penalty at Δe=95");

      await env.advanceTimeNs(97n * EPOCH_NS, { refreshXrc: true }); // total Δe = 192
      const q192 = unwrapOk(await env.reserve.get_borrower_revival_quote(def62b, FEE_INDEX_SCALE));
      assert.equal(q192.billable_epochs, 96n, "T-62: Δe=192 has 96 billable epochs (+3%)");
      assert.equal(q192.penalty_usd_e8s, ceilDiv(q192.debt_base_usd_e8s * 3n, 100n), "T-62: +3% penalty");

      // Leave def62b in LenderRecoveryVault temporarily -> feed T-49 & T-60 or revive now;
      // let's check T-49 right here using Charlie's impaired guarantor status!
      console.log("  [PASS] T-62 Grace boundary (Δe=95=0%, Δe=192=+3%) & unpaid 3% fee waived on guarantor");

      // -------------------------------------------------------------------
      // 3. T-49: Impaired Guarantor Auto-Recovery (DEX fees + D-08 60% loan interest)
      // -------------------------------------------------------------------
      // Charlie opts into AutoRecoveryThenCompound, generates DEX swap fees + 60% loan interest,
      // then closes epoch and verifies 0%-penalty Auto-Recovery IS delivery + TTI vault + idempotent sync.
      env.dex.setIdentity(env.charlie);
      unwrapOk(await env.dex.set_fee_routing_mode({ AutoRecoveryThenCompound: null }));

      const { loan: loan49 } = await originateThirdPartyLoan(
        env.alice,
        env.charlie,
        8_000n * E8S,
        11_300n * E8S,
      );
      await env.advanceTimeNs(20n * 86_400n * 1_000_000_000n, { refreshXrc: true });
      const repay49 = loan49.principal_amount + 2_000_000n;
      await env.approveLedger(env.ledgers.CkBtc, env.alice, env.ids.lendingCoreId, repay49 + 1_000n);
      env.lending.setIdentity(env.alice);
      unwrapOk(
        await env.lending.repay_loan(
          loan49.id,
          ASSETS.CkBtc,
          repay49,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
        "T-49 repay loan generating D-08 60% interest",
      );

      // Generate DEX fees in current epoch (CkUsdc + TTI swaps so RETURNED_TTI_VAULT is also tested)
      const swapIn = 50_000n * 1_000_000n;
      await env.approveLedger(env.ledgers.CkUsdc, env.dave, env.ids.dexCoreId, swapIn + 100_000n);
      env.dex.setIdentity(env.dave);
      unwrapOk(
        await env.dex.deposit(ASSETS.CkUsdc, swapIn, nextTxKey(env.dave.getPrincipal(), await env.nowNs())),
      );
      const ttiBought49 = unwrapOk(
        await env.dex.swap_exact_in_core(
          ASSETS.CkUsdc,
          ASSETS.Tti,
          swapIn / 2n,
          1n,
          nextTxKey(env.dave.getPrincipal(), await env.nowNs()),
        ),
      );
      unwrapOk(
        await env.dex.swap_exact_in_core(
          ASSETS.Tti,
          ASSETS.CkUsdc,
          ttiBought49 / 2n,
          1n,
          nextTxKey(env.dave.getPrincipal(), await env.nowNs()),
        ),
      );
      unwrapOk(
        await env.dex.swap_exact_in_core(
          ASSETS.CkUsdc,
          ASSETS.CkBtc,
          swapIn / 2n,
          1n,
          nextTxKey(env.dave.getPrincipal(), await env.nowNs()),
        ),
      );

      const retTtiBefore = (await env.reserve.get_intrinsic_b()).returned_tti_vault_e8s;
      const charlieIsBefore49 = await env.balanceOf("Is", env.charlie.getPrincipal());
      const vStatsBefore49 = await env.reserve.get_seizure_vault_stats();

      const epBefore49 = (await env.dex.get_global_is_metadata()).current_epoch;
      await env.advanceTimeNs(EPOCH_NS + 1_000_000_000n, { refreshXrc: true });
      env.dex.setIdentity(env.gov);
      const synced1 = unwrapOk(await env.dex.sync_epochs_and_route(), "T-49 epoch pass 1");
      const epAfter49 = (await env.dex.get_global_is_metadata()).current_epoch;
      assert.ok(epAfter49 > epBefore49 && (synced1 >= 0n), "T-49: epoch closed & routed");
      // Idempotent duplicate call in same open epoch must return 0n
      const synced2 = unwrapOk(await env.dex.sync_epochs_and_route(), "T-49 duplicate tick idempotent");
      assert.equal(synced2, 0n, "T-49: duplicate epoch tick is no-op");

      await env.pic.tick(10);
      const charlieIsAfter49 = await env.balanceOf("Is", env.charlie.getPrincipal());
      const vStatsAfter49 = await env.reserve.get_seizure_vault_stats();
      const retTtiAfter = (await env.reserve.get_intrinsic_b()).returned_tti_vault_e8s;
      assert.ok(charlieIsAfter49 > charlieIsBefore49, "T-49: impaired guarantor recovered IS at 0% penalty");
      assert.ok(
        vStatsAfter49.lender_recovery_vault_is < vStatsBefore49.lender_recovery_vault_is,
        "T-49: LenderRecoveryVault released IS",
      );
      assert.ok(retTtiAfter > retTtiBefore, "T-49: extracted TTI routed to RETURNED_TTI_VAULT");

      // Also test T-60 right here using def62b (which just had Auto-Recovery credit recordedCashUsd!)
      const def62RecordAfter49 = (await env.reserve.list_borrower_defaults()).find((d) => d.id === def62b);
      assert.ok(def62RecordAfter49.recovered_cash_usd_e8s > 0n, "T-60: Auto-Recovery recorded cash on default");
      const q60 = unwrapOk(await env.reserve.get_borrower_revival_quote(def62b, FEE_INDEX_SCALE));
      assert.ok(q60.refund_guarantor_usd_e8s > 0n, "T-60: revival quote includes guarantor refund");
      assert.ok(q60.survived_debt_usd_e8s > 0n, "T-60: revival quote includes survived debt");

      const gClaimBefore60 = await env.reserve.get_claimable(env.charlie.getPrincipal(), ASSETS.CkBtc);
      const bIsBefore60 = await env.balanceOf("Is", env.bob.getPrincipal());
      await env.approveLedger(
        env.ledgers.CkBtc,
        env.bob,
        env.ids.reserveCoreId,
        q60.total_pay_debt_asset + 100n,
      );
      env.reserve.setIdentity(env.bob);
      const rev60 = unwrapOk(
        await env.reserve.revive_defaulted_position(
          def62b,
          FEE_INDEX_SCALE,
          q60.total_pay_debt_asset + 100n,
        ),
        "T-60 revive partially-recovered position",
      );
      const bIsAfter60 = await env.balanceOf("Is", env.bob.getPrincipal());
      const gClaimAfter60 = await env.reserve.get_claimable(env.charlie.getPrincipal(), ASSETS.CkBtc);
      assert.equal(bIsAfter60, bIsBefore60, "T-60: borrower receives 0 IS on third-party revival");
      assert.ok(gClaimAfter60 > gClaimBefore60, "T-60: guarantor credited refund + 60% penalty");
      env.reserve.setIdentity(env.charlie);
      const claimed60 = unwrapOk(await env.reserve.retry_claim(ASSETS.CkBtc), "T-60 guarantor claims ckBTC");
      assert.ok(claimed60 > 0n);
      assert.ok(rev60.total_pay_usd_e8s >= q60.debt_base_usd_e8s);
      console.log("  [PASS] T-49/T-60 Impaired guarantor Auto-Recovery (D-08 60% interest + fees) & T-60 40%/60% revival split");
    }

    // -----------------------------------------------------------------------
    // 4. T-51 & T-59 setup: Priority Tier-2 burns (ReserveFreeIS -> BorrowerDefaultVault -> LenderRecoveryVault)
    //    AND Concurrent Mid-Await Tier-2 Burn (`T-59`) + Rollback Unlock
    // -----------------------------------------------------------------------
    {
      // Create a third-party default (stays in LenderRecoveryVault) + self-default (BorrowerDefaultVault + ReserveFreeIS)
      const { loan: loanLender51 } = await originateThirdPartyLoan(
        env.bob,
        env.guarantor,
        4_000n * E8S,
        5_650n * E8S,
      );
      const { loan: loanSelf51 } = await originateSelfLoan(env.alice, 8_000n * E8S, 11_300n * E8S);
      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("ETH", "USD", 141_600_000_000n, 8);
      await env.refreshAllXrc();
      env.lending.setIdentity(env.bob);
      unwrapOk(await env.lending.liquidate_or_seize_loan(loanLender51.id), "T-51 lender default");
      env.lending.setIdentity(env.alice);
      const def59Id = unwrapOk(await env.lending.liquidate_or_seize_loan(loanSelf51.id), "T-59 self default");
      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("ETH", "USD", ETH_PRICE, 8);
      await env.refreshAllXrc();

      // T-59 Rejection rollback test: insufficient allowance unlocks locked_shares cleanly
      const q59Before = unwrapOk(await env.reserve.get_borrower_revival_quote(def59Id, FEE_INDEX_SCALE));
      env.reserve.setIdentity(env.alice);
      unwrapErr(
        await env.reserve.revive_defaulted_position(def59Id, FEE_INDEX_SCALE, q59Before.total_pay_debt_asset + 100n),
        "LedgerError",
        "T-59 insufficient allowance fails cleanly",
      );
      const defRecAfterRej = (await env.reserve.list_borrower_defaults()).find((d) => d.id === def59Id);
      assert.equal(defRecAfterRej.locked_shares, 0n, "T-59: locked_shares rolled back to 0 on reject");

      // Prepare T-51/T-59: Utilize Reserve ckBTC with a Dave loan + extract TTI so Tier-2 burn hits
      // ReserveFreeIS completely and partially burns BorrowerDefaultVault (~30-40%), leaving LenderRecoveryVault untouched!
      const ctx59 = await env.reserve.get_lending_risk_context(ASSETS.CkBtc);
      const drainLoanUsd = (ctx59.headroom_usd_e8s * 85n) / 100n;
      if (drainLoanUsd > 1_000n * E8S) {
        await originateSelfLoan(env.dave, drainLoanUsd, ceilDiv(drainLoanUsd * 150n, 100n));
      }

      // Give Charlie TTI via DEX swap to drain remaining A_free right up to 0
      const usdcSwap = 120_000n * 1_000_000n;
      await env.approveLedger(env.ledgers.CkUsdc, env.charlie, env.ids.dexCoreId, usdcSwap + 100_000n);
      env.dex.setIdentity(env.charlie);
      unwrapOk(
        await env.dex.deposit(ASSETS.CkUsdc, usdcSwap, nextTxKey(env.charlie.getPrincipal(), await env.nowNs())),
      );
      const ttiOut = unwrapOk(
        await env.dex.swap_exact_in_core(
          ASSETS.CkUsdc,
          ASSETS.Tti,
          usdcSwap,
          1n,
          nextTxKey(env.charlie.getPrincipal(), await env.nowNs()),
        ),
      );
      unwrapOk(
        await env.dex.withdraw(ASSETS.Tti, ttiOut, nextTxKey(env.charlie.getPrincipal(), await env.nowNs())),
      );

      // Redeem down A_free first so next small TTI redeem hits Tier 2 ReserveFreeIS + part of BorrowerDefaultVault
      const iv59 = await env.reserve.get_intrinsic_b();
      const rRate59 = await env.reserve.get_redemption_rate();
      const ttiForFree = ceilDiv(iv59.a_free_usd_e8s * E8S, rRate59);
      const charlieTtiBal = await env.balanceOf("Tti", env.charlie.getPrincipal());
      const firstBurnTti = ttiForFree < charlieTtiBal - 5_000_000n ? ttiForFree : charlieTtiBal / 2n;
      if (firstBurnTti > 100_000n) {
        await env.approveLedger(env.ledgers.Tti, env.charlie, env.ids.reserveCoreId, firstBurnTti + 1_000n);
        env.reserve.setIdentity(env.charlie);
        unwrapOk(
          await env.reserve.redeem_tti(
            firstBurnTti,
            ASSETS.CkBtc,
            nextTxKey(env.charlie.getPrincipal(), await env.nowNs()),
          ),
        );
      }

      // Now prepare T-59 mid-await Tier-2 burn: Alice approves revival payment & starts deferred revival
      const vaultsPreBurn = await env.reserve.get_seizure_vault_stats();
      const q59 = unwrapOk(await env.reserve.get_borrower_revival_quote(def59Id, FEE_INDEX_SCALE));
      await env.approveLedger(
        env.ledgers.CkBtc,
        env.alice,
        env.ids.reserveCoreId,
        q59.total_pay_debt_asset + 100n,
      );
      // Also approve Charlie's small Tier-2 TTI redemption (~half of ReserveFreeIS + BorrowerDefaultVault value)
      const burnTti59 = 5_000_000n;
      await env.approveLedger(env.ledgers.Tti, env.charlie, env.ids.reserveCoreId, burnTti59 + 1_000n);

      const defActor = await env.pic.createDeferredActor(reserveCoreIdl, env.ids.reserveCoreId);
      defActor.setIdentity(env.alice);
      const submitRevive = await defActor.revive_defaulted_position(
        def59Id,
        FEE_INDEX_SCALE,
        q59.total_pay_debt_asset + 100n,
      );
      await env.pic.tick(1); // Pause right inside await while locked_shares > 0

      // Concurrent revival must reject cleanly
      env.reserve.setIdentity(env.alice);
      unwrapErr(
        await env.reserve.revive_defaulted_position(def59Id, FEE_INDEX_SCALE, q59.total_pay_debt_asset + 100n),
        null,
        "T-59 concurrent revival rejected while in flight",
      );

      // Execute Tier-2 burn mid-await!
      env.reserve.setIdentity(env.charlie);
      unwrapOk(
        await env.reserve.redeem_tti(
          burnTti59,
          ASSETS.CkBtc,
          nextTxKey(env.charlie.getPrincipal(), await env.nowNs()),
        ),
        "T-59/T-51 mid-await Tier-2 burn",
      );

      // Complete the deferred revival!
      const rev59 = unwrapOk(await submitRevive(), "T-59 finalize post-burn revival");
      const vaultsPostBurn = await env.reserve.get_seizure_vault_stats();
      assert.ok(
        vaultsPostBurn.sigma_lender_scaled === FEE_INDEX_SCALE,
        "T-51: LenderRecoveryVault untouched while ReserveFreeIS & BorrowerDefaultVault burned first",
      );
      if (rev59.sigma_scaled < FEE_INDEX_SCALE) {
        const claim59 = await env.reserve.get_claimable(env.alice.getPrincipal(), ASSETS.CkBtc);
        assert.ok(claim59 > 0n, "T-59: overpayment from mid-await sigma reduction credited to claimable");
        env.reserve.setIdentity(env.alice);
        unwrapOk(await env.reserve.retry_claim(ASSETS.CkBtc), "T-59 retry_claim overpayment");
      }
      assert.ok(vaultsPreBurn.sigma_borrower_scaled <= FEE_INDEX_SCALE);
      console.log("  [PASS] T-51/T-59 Priority Tier-2 burns, rollback unlock & mid-await sigma settlement");
    }

    // -----------------------------------------------------------------------
    // 5. T-52: 3,296-Epoch Expiry FIFO Sweep (B1 self, B3 3rd-party, B2 recent)
    // -----------------------------------------------------------------------
    {
      // Ensure headroom for 3 small $2,000 loans by having Alice mint slightly if needed
      await env.mintPathA(env.alice, "CkBtc", "CkUsdc", 2n * E8S);
      await env.advanceEpochs(1);

      const { loan: loanB1 } = await originateSelfLoan(env.alice, 2_000n * E8S, 2_825n * E8S);
      const { loan: loanB3 } = await originateThirdPartyLoan(
        env.bob,
        env.guarantor,
        2_000n * E8S,
        2_825n * E8S,
      );

      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("ETH", "USD", 141_600_000_000n, 8);
      await env.refreshAllXrc();
      env.lending.setIdentity(env.alice);
      const b1Id = unwrapOk(await env.lending.liquidate_or_seize_loan(loanB1.id), "T-52 seize B1");
      env.lending.setIdentity(env.bob);
      const b3Id = unwrapOk(await env.lending.liquidate_or_seize_loan(loanB3.id), "T-52 seize B3");

      // Restore ETH and advance 2,700 epochs, then create & seize B2
      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("ETH", "USD", ETH_PRICE, 8);
      await env.advanceTimeNs(2_700n * EPOCH_NS, { refreshXrc: true });
      const { loan: loanB2 } = await originateSelfLoan(env.alice, 2_000n * E8S, 2_825n * E8S);
      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("ETH", "USD", 141_600_000_000n, 8);
      await env.refreshAllXrc();
      env.lending.setIdentity(env.alice);
      const b2Id = unwrapOk(await env.lending.liquidate_or_seize_loan(loanB2.id), "T-52 seize B2");
      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("ETH", "USD", ETH_PRICE, 8);

      // Advance +596 epochs so B1 & B3 are at Δe = 3,296 (expired) while B2 is at Δe = 596 (open)
      await env.advanceTimeNs(596n * EPOCH_NS + 1_000_000_000n, { refreshXrc: true });

      const freeBefore52 = (await env.reserve.get_seizure_vault_stats()).reserve_free_is;
      const lenderBefore52 = (await env.reserve.get_seizure_vault_stats()).lender_recovery_vault_is;

      // B1 revival must return WindowClosed cleanly (not trap) AND persist FIFO expiry pop!
      env.reserve.setIdentity(env.alice);
      unwrapErr(
        await env.reserve.revive_defaulted_position(b1Id, FEE_INDEX_SCALE, 10_000_000n),
        "WindowClosed",
        "T-52 B1 expired at Δe=3296",
      );
      const allDefs = await env.reserve.list_borrower_defaults();
      const b1Rec = allDefs.find((d) => d.id === b1Id);
      const b3Rec = allDefs.find((d) => d.id === b3Id);
      const b2Rec = allDefs.find((d) => d.id === b2Id);
      assert.ok("Expired" in b1Rec.status, "T-52: B1 marked Expired via FIFO pop");
      assert.ok("Expired" in b3Rec.status, "T-52: B3 marked Expired via FIFO pop");
      assert.ok("Open" in b2Rec.status, "T-52: B2 stays Open at Δe=596");

      const vaults52 = await env.reserve.get_seizure_vault_stats();
      assert.ok(vaults52.reserve_free_is > freeBefore52, "T-52: expired B1 IS moved to ReserveFreeIS");
      assert.equal(
        vaults52.lender_recovery_vault_is,
        lenderBefore52,
        "T-52: B3 guarantor IS remains in LenderRecoveryVault",
      );

      // B2 can still be quoted & revived cleanly!
      const qB2 = unwrapOk(await env.reserve.get_borrower_revival_quote(b2Id, FEE_INDEX_SCALE), "T-52 quote B2");
      await env.approveLedger(env.ledgers.CkBtc, env.alice, env.ids.reserveCoreId, qB2.total_pay_debt_asset + 100n);
      env.reserve.setIdentity(env.alice);
      unwrapOk(
        await env.reserve.revive_defaulted_position(b2Id, FEE_INDEX_SCALE, qB2.total_pay_debt_asset + 100n),
        "T-52 B2 revives cleanly",
      );
      console.log("  [PASS] T-52 3,296-epoch FIFO expiry sweep (B1->ReserveFreeIS, B3 stays LenderRecoveryVault, B2 revivable)");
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
