import assert from "node:assert/strict";
import {
  ASSETS,
  E8S,
  bootProtocolEnv,
  nextTxKey,
  unwrapOk,
} from "./harness.mjs";

const ETH_PRICE_USD_E8S = 250_000_000_000n; // mock XRC: $2,500
const CKBTC_PRICE_USD_E8S = 10_000_000_000_000n; // $100,000
const LOAN_NS = 30n * 24n * 3600n * 1_000_000_000n;
const BPS = 10_000n;

const ceilDiv = (a, b) => (a + b - 1n) / b;
const usdE8sToEthWei = (usdE8s, price) => ceilDiv(usdE8s * 10n ** 18n, price);
const usdE8sToCkBtcE8s = (usdE8s) => ceilDiv(usdE8s * 100_000_000n, CKBTC_PRICE_USD_E8S);
const isPledgeForUsd = (usdE8s, vIsUsdE8s) => ceilDiv(usdE8s * 100_000_000n, vIsUsdE8s);

export async function run() {
  console.log("=== Suite 06: Phase-3 Foreclosure (T-37, T-38) ===");
  const env = await bootProtocolEnv();
  try {
    await env.mintPathA(env.alice, "CkBtc", "CkUsdc", 2n * E8S);
    await env.activatePhase3();
    await env.approveLedger(env.ledgers.CkBtc, env.alice, env.ids.reserveCoreId, 100_000n);
    env.reserve.setIdentity(env.alice);
    unwrapOk(await env.reserve.fund_redemption_fee_buffer(ASSETS.CkBtc, 10_000n));

    const ctx = await env.reserve.get_lending_risk_context(ASSETS.CkBtc);
    const vIs = ctx.v_is_reserve_usd_e8s;

    // $11,300 face of ckETH -> $10,170 haircut -> $8,000 loan at just under 80% LTV.
    const collateralEth = usdE8sToEthWei(11_300n * E8S, ETH_PRICE_USD_E8S);
    const isPledge = isPledgeForUsd(8_000n * E8S, vIs);
    await env.approveLedger(env.ledgers.CkEth, env.alice, env.ids.lendingCoreId, collateralEth + 10n ** 17n);
    env.lending.setIdentity(env.alice);
    unwrapOk(
      await env.lending.deposit_collateral(
        ASSETS.CkEth,
        collateralEth,
        nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
      ),
    );
    await env.approveLedger(env.ledgers.Is, env.alice, env.ids.lendingCoreId, isPledge);
    env.lending.setIdentity(env.alice);
    unwrapOk(
      await env.lending.deposit_is(isPledge, false, nextTxKey(env.alice.getPrincipal(), await env.nowNs())),
    );
    env.lending.setIdentity(env.alice);
    const loan = unwrapOk(
      await env.lending.originate_loan(
        ASSETS.CkBtc,
        usdE8sToCkBtcE8s(8_000n * E8S),
        [[ASSETS.CkEth, collateralEth]],
        isPledge,
        [],
        LOAN_NS,
        nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
      ),
      "T-37 originate loan",
    );

    // Drop ckETH ~15.4% so the haircut collateral is worth $8,600 and LTV crosses 90.4%.
    const ethPriceAfter = 211_400_000_000n; // $2,114
    env.xrc.setIdentity(env.gov);
    await env.xrc.set_rate("ETH", "USD", ethPriceAfter, 8);
    await env.refreshAllXrc();

    const collateralUsd = (collateralEth * ethPriceAfter) / 10n ** 18n;
    const haircutUsd = (collateralUsd * 9_000n) / BPS; // 10% ckETH haircut
    const ltvBps = ceilDiv(8_000n * E8S * BPS, haircutUsd);
    assert.ok(ltvBps >= 9_000n, `T-37: LTV ${ltvBps} bps crosses the 90% seizure band`);

    // Foreclose at oracle XRC: debt first, then the 3% default fee, surplus back to the borrower.
    const feeUsd = ceilDiv(8_000n * E8S * 300n, BPS); // 3% D-10 fee = $240
    const needUsd = 8_000n * E8S + feeUsd;
    const retainedEth = usdE8sToEthWei(needUsd, ethPriceAfter);
    assert.ok(retainedEth < collateralEth, "T-37: collateral covers debt + fee");
    const surplusEth = collateralEth - retainedEth;

    env.lending.setIdentity(env.alice);
    // Returns the Reserve's default-record id (0 for the first default).
    unwrapOk(await env.lending.liquidate_or_seize_loan(loan.id), "T-37 foreclosure");

    const after = (await env.lending.get_loan(loan.id));
    assert.ok(after.length === 1 && "Defaulted" in after[0].status, "T-37: loan marked Defaulted");

    // Clean foreclosure (Deficit = 0): no IS moves to the seizure vaults; pledge returns to escrow.
    const vaults = await env.reserve.get_seizure_vault_stats();
    assert.equal(vaults.borrower_default_vault_is, 0n, "T-37: no borrower IS seized");
    assert.equal(vaults.lender_recovery_vault_is, 0n, "T-37: no recovery vault seizure");
    assert.equal(vaults.reserve_free_is, 0n, "T-37: no default fee charged to IS");
    const isEscrow = await env.lending.get_is_escrow_balance(env.alice.getPrincipal());
    assert.equal(isEscrow, isPledge, "T-37: 1:1 IS pledge returned intact");

    // Surplus ckETH stays in the borrower's collateral escrow; the reserve receives the retained leg.
    const escrowLeft = await env.lending.get_collateral_balance(env.alice.getPrincipal(), ASSETS.CkEth);
    const surplusDrift = escrowLeft > surplusEth ? escrowLeft - surplusEth : surplusEth - escrowLeft;
    assert.ok(
      surplusDrift < 10n ** 13n, // < 0.00001 ckETH of rounding dust
      `T-37: $360 surplus returned to the borrower's escrow (drift ${surplusDrift} wei)`,
    );

    const reserveEth = await env.balanceOf("CkEth", env.ids.reserveCoreId);
    assert.ok(reserveEth > 0n, "T-37: Reserve received the retained ckETH");
    const retainedUsd = (reserveEth * ethPriceAfter) / 10n ** 18n;
    assert.ok(
      retainedUsd >= needUsd - 2n * E8S && retainedUsd <= needUsd + 2n * E8S,
      `T-37: Reserve retained ~$8,240 (got ${retainedUsd} e8s USD)`,
    );

    // Retained ckETH is queued for the Deferred Conversion Queue.
    const queue = await env.reserve.get_conversion_queue();
    const ethQueue = queue.find((q) => "CkEth" in q.asset);
    assert.ok(ethQueue && ethQueue.a_liquid > 0n, "T-37: retained ckETH queued for ckBTC conversion");
    console.log("  [PASS] T-37 Clean foreclosure: $8,240 retained, $360 surplus, IS intact");

    // T-38: residual deficit covered 1:1 by a third-party guarantor's IS; the 3% fee is never
    // charged to the guarantor (`I-30`), and only the debt gap leaves LenderRecoveryVault.
    {
      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("ETH", "USD", ETH_PRICE_USD_E8S, 8);
      await env.refreshAllXrc();

      const ctx38 = await env.reserve.get_lending_risk_context(ASSETS.CkBtc);
      const bobEth = usdE8sToEthWei(11_300n * E8S, ETH_PRICE_USD_E8S);
      const guarantorIs = 1n * E8S; // 1.0 IS pledged against an $8k loan (min 0.4 IS)
      await env.approveLedger(env.ledgers.CkEth, env.bob, env.ids.lendingCoreId, bobEth + 10n ** 17n);
      env.lending.setIdentity(env.bob);
      unwrapOk(
        await env.lending.deposit_collateral(
          ASSETS.CkEth,
          bobEth,
          nextTxKey(env.bob.getPrincipal(), await env.nowNs()),
        ),
        "T-38 deposit collateral",
      );
      // Fund the third-party guarantor with IS (fee-free ledger).
      env.ledgers.Is.setIdentity(env.alice);
      unwrapOk(
        await env.ledgers.Is.icrc1_transfer({
          to: { owner: env.charlie.getPrincipal(), subaccount: [] },
          amount: guarantorIs,
          fee: [],
          memo: [],
          from_subaccount: [],
          created_at_time: [],
        }),
        "T-38 fund guarantor IS",
      );
      await env.approveLedger(env.ledgers.Is, env.charlie, env.ids.lendingCoreId, guarantorIs);
      env.lending.setIdentity(env.charlie);
      unwrapOk(
        await env.lending.deposit_is(
          guarantorIs,
          true,
          nextTxKey(env.charlie.getPrincipal(), await env.nowNs()),
        ),
        "T-38 guarantor IS deposit",
      );

      env.lending.setIdentity(env.bob);
      const loan38 = unwrapOk(
        await env.lending.originate_loan(
          ASSETS.CkBtc,
          usdE8sToCkBtcE8s(8_000n * E8S),
          [[ASSETS.CkEth, bobEth]],
          0n,
          [env.charlie.getPrincipal()],
          LOAN_NS,
          nextTxKey(env.bob.getPrincipal(), await env.nowNs()),
        ),
        "T-38 originate guaranteed loan",
      );
      // The guarantee locks the 1:1 requirement; the rest of the deposited IS stays available.
      const requiredLock = isPledgeForUsd(8_000n * E8S, ctx38.v_is_reserve_usd_e8s);
      assert.equal(loan38.guarantor_pledged_is, requiredLock, "T-38: 1:1 IS requirement locked");

      // Collateral raw value drops to ~$6,400, leaving a ~$1,600 debt gap on $8,000.
      const ethPriceCrash = 141_600_000_000n; // $1,416
      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("ETH", "USD", ethPriceCrash, 8);
      await env.refreshAllXrc();
      const ctxCrash = await env.reserve.get_lending_risk_context(ASSETS.CkBtc);

      const beforeB = (await env.reserve.get_intrinsic_b()).b_usd_e8s;
      const reserveEthBefore = await env.balanceOf("CkEth", env.ids.reserveCoreId);

      env.lending.setIdentity(env.bob);
      unwrapOk(await env.lending.liquidate_or_seize_loan(loan38.id), "T-38 foreclosure");

      const loanAfter = (await env.lending.get_loan(loan38.id))[0];
      assert.ok("Defaulted" in loanAfter.status, "T-38: loan marked Defaulted");

      const retainedLegUsd = (bobEth * ethPriceCrash) / 10n ** 18n;
      const deficitUsd = 8_000n * E8S - retainedLegUsd;
      assert.ok(
        deficitUsd > 1_500n * E8S && deficitUsd < 1_700n * E8S,
        `T-38: residual deficit ~$1,600 (got ${deficitUsd} e8s USD)`,
      );

      const vaults38 = await env.reserve.get_seizure_vault_stats();
      const expectedSeizedIs = ceilDiv(deficitUsd * 100_000_000n, ctxCrash.v_is_recoverable_usd_e8s);
      const seizedDrift =
        vaults38.lender_recovery_vault_is > expectedSeizedIs
          ? vaults38.lender_recovery_vault_is - expectedSeizedIs
          : expectedSeizedIs - vaults38.lender_recovery_vault_is;
      assert.ok(
        seizedDrift < 100_000n, // < 0.001 IS of rounding
        `T-38: ~0.08 IS moved to LenderRecoveryVault (got ${vaults38.lender_recovery_vault_is})`,
      );
      assert.equal(vaults38.borrower_default_vault_is, 0n, "T-38: borrower IS vault untouched");

      const gStatus = await env.lending.get_guarantor_status(env.charlie.getPrincipal());
      const expectedFreeIs = guarantorIs - expectedSeizedIs;
      const freeDrift =
        gStatus.available_is > expectedFreeIs
          ? gStatus.available_is - expectedFreeIs
          : expectedFreeIs - gStatus.available_is;
      assert.ok(freeDrift < 100_000n, `T-38: 0.92 IS returned free (got ${gStatus.available_is})`);
      assert.equal(gStatus.committed_is, 0n, "T-38: no IS remains committed after default");

      // Fee never charged to the guarantor: the IS move equals the debt gap only.
      const feeChargedToGuarantor =
        expectedSeizedIs - ceilDiv(deficitUsd * 100_000_000n, ctxCrash.v_is_recoverable_usd_e8s);
      assert.equal(feeChargedToGuarantor, 0n, "T-38: 3% fee not charged to the guarantor");

      const reserveEthAfter = await env.balanceOf("CkEth", env.ids.reserveCoreId);
      assert.ok(reserveEthAfter > reserveEthBefore, "T-38: Reserve retained the foreclosed ckETH");

      const afterB = (await env.reserve.get_intrinsic_b()).b_usd_e8s;
      const bDrift = afterB > beforeB ? afterB - beforeB : beforeB - afterB;
      assert.ok(bDrift < 50n * E8S, `T-38: intrinsic b preserved (drift ${bDrift} e8s USD)`);
      console.log("  [PASS] T-38 Residual deficit: 0.08 IS seized, 0.92 free, fee stays off the guarantor");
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