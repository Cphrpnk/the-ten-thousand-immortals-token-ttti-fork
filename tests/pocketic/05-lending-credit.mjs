import assert from "node:assert/strict";
import {
  ASSETS,
  E8S,
  bootProtocolEnv,
  nextTxKey,
  unwrapErr,
  unwrapOk,
} from "./harness.mjs";

const ETH_PRICE_USD_E8S = 250_000_000_000n; // mock XRC: $2,500
const CKBTC_PRICE_USD_E8S = 10_000_000_000_000n; // mock XRC: $100,000
const LOAN_NS = 30n * 24n * 3600n * 1_000_000_000n;

const usdE8sToEthWei = (usdE8s) =>
  (usdE8s * 10n ** 18n + ETH_PRICE_USD_E8S - 1n) / ETH_PRICE_USD_E8S;
const usdE8sToCkBtcE8s = (usdE8s) =>
  (usdE8s * 100_000_000n + CKBTC_PRICE_USD_E8S - 1n) / CKBTC_PRICE_USD_E8S;
const isPledgeForUsd = (usdE8s, vIsUsdE8s) =>
  (usdE8s * 100_000_000n + vIsUsdE8s - 1n) / vIsUsdE8s;

export async function run() {
  console.log("=== Suite 05: Phase-3 Credit — LTV, Scarcity APR & Headroom (T-36, T-40) ===");
  const env = await bootProtocolEnv();
  try {
    // Liquidity: 2 TTI Path A pools ckBTC and mints ~2 IS to Alice.
    await env.mintPathA(env.alice, "CkBtc", "CkUsdc", 2n * E8S);
    await env.activatePhase3();

    // Top up the redemption fee buffer so loan disbursements arrive whole.
    await env.approveLedger(env.ledgers.CkBtc, env.alice, env.ids.reserveCoreId, 100_000n);
    env.reserve.setIdentity(env.alice);
    unwrapOk(await env.reserve.fund_redemption_fee_buffer(ASSETS.CkBtc, 10_000n));

    const aliceIs = await env.balanceOf("Is", env.alice.getPrincipal());
    assert.ok(aliceIs > 0n, "T-36: borrower holds IS for the 1:1 guarantee");

    const ctx0 = await env.reserve.get_lending_risk_context(ASSETS.CkBtc);
    const vIs = ctx0.v_is_reserve_usd_e8s;
    assert.ok(vIs > 0n && ctx0.headroom_usd_e8s > 0n, "T-36: lending enabled with non-zero headroom");

    // $11,300 face of ckETH -> $10,170 after the 10% ckETH haircut (`D-09`).
    const collateralEth = usdE8sToEthWei(11_300n * E8S);
    const collateralHaircutUsd = 10_170n * E8S;
    const maxLoanUsd = (collateralHaircutUsd * 8_000n) / 10_000n; // 80% LTV
    assert.ok(maxLoanUsd > 8_000n * E8S);

    const depositCollateral = async (user, wei) => {
      await env.approveLedger(
        env.ledgers.CkEth,
        user,
        env.ids.lendingCoreId,
        wei + 10n ** 17n,
      );
      env.lending.setIdentity(user);
      return unwrapOk(
        await env.lending.deposit_collateral(
          ASSETS.CkEth,
          wei,
          nextTxKey(user.getPrincipal(), await env.nowNs()),
        ),
        "T-36 deposit_collateral",
      );
    };
    const depositIs = async (user, amt) => {
      await env.approveLedger(env.ledgers.Is, user, env.ids.lendingCoreId, amt);
      env.lending.setIdentity(user);
      return unwrapOk(
        await env.lending.deposit_is(amt, false, nextTxKey(user.getPrincipal(), await env.nowNs())),
        "T-36 deposit_is",
      );
    };
    const originate = async (user, debtE8s, wei, isPledge) => {
      env.lending.setIdentity(user);
      return await env.lending.originate_loan(
        ASSETS.CkBtc,
        debtE8s,
        [[ASSETS.CkEth, wei]],
        isPledge,
        [],
        LOAN_NS,
        nextTxKey(user.getPrincipal(), await env.nowNs()),
      );
    };

    const collateralBefore = await env.reserve.get_a_liquid_summary();
    const btcFreeBefore = collateralBefore.find(([a]) => "CkBtc" in a)[2];
    await depositCollateral(env.alice, collateralEth);
    await depositIs(env.alice, isPledgeForUsd(8_000n * E8S, vIs) + 5_000_000n);

    const collateralAfter = await env.reserve.get_a_liquid_summary();
    const btcFreeAfter = collateralAfter.find(([a]) => "CkBtc" in a)[2];
    assert.equal(
      btcFreeAfter,
      btcFreeBefore,
      "T-36: borrower collateral escrow adds $0 to the Reserve's A_liquid",
    );

    // T-36: 85% of the $10k effective collateral is rejected; 80% is approved.
    {
      const rejected = unwrapErr(
        await originate(env.alice, usdE8sToCkBtcE8s(8_500n * E8S), collateralEth, isPledgeForUsd(8_500n * E8S, vIs)),
        "BelowThreshold",
        "T-36: 85% LTV rejected",
      );
      assert.ok(/"LTV|80%/.test(JSON.stringify(rejected)), "T-36: rejection cites the 80% LTV band");

      const isPledge = isPledgeForUsd(8_000n * E8S, vIs);
      const debtE8s = usdE8sToCkBtcE8s(8_000n * E8S);
      const walletBefore = await env.balanceOf("CkBtc", env.alice.getPrincipal());
      const loan = unwrapOk(await originate(env.alice, debtE8s, collateralEth, isPledge), "T-36: 80% LTV approved");
      const walletAfter = await env.balanceOf("CkBtc", env.alice.getPrincipal());

      assert.equal(loan.principal_usd_e8s, 8_000n * E8S, "T-36: principal is exactly $8,000");
      assert.ok("Active" in loan.status, "T-36: loan is Active");
      assert.equal(loan.borrower_pledged_is, isPledge, "T-36: borrower IS pledge locked 1:1");
      assert.ok(walletAfter - walletBefore >= debtE8s, "T-36: borrower received the ckBTC principal");
      const listed = await env.lending.list_loans([env.alice.getPrincipal()]);
      assert.equal(listed.length, 1, "T-36: loan book records exactly one loan");
      console.log("  [PASS] T-36 80% LTV approved / 85% rejected, escrow stays outside A_liquid");
    }

    // T-40: kinked scarcity APR + hard headroom / exposure-cap stops.
    {
      assert.equal(await env.lending.get_scarcity_apr_bps(4_000n), 900n, "T-40: 40% util -> 9.00%");
      assert.equal(await env.lending.get_scarcity_apr_bps(8_000n), 1_300n, "T-40: 80% kink -> 13.00%");
      assert.equal(await env.lending.get_scarcity_apr_bps(9_200n), 4_900n, "T-40: 92% util jumps to 49.00%");
      assert.ok(
        (await env.lending.get_scarcity_apr_bps(10_000n)) <= 10_000n,
        "T-40: hard 100% APR cap",
      );

      const ctx1 = await env.reserve.get_lending_risk_context(ASSETS.CkBtc);
      const headroom = ctx1.headroom_usd_e8s;
      const capRemaining = (ctx1.r_eff_usd_e8s * 6_500n) / 10_000n - 8_000n * E8S;
      assert.ok(headroom > 0n, "T-40: headroom remains after the first loan");
      assert.ok(capRemaining > 0n, "T-40: machine exposure headroom remains");

      // (a) A request above NewLoanHeadroom is rejected before any state moves, whatever its APR.
      const overHeadroom = headroom + 1_000n * E8S;
      const overHeadroomEth = usdE8sToEthWei((overHeadroom * 10_000n) / 7_200n + 1_000n * E8S);
      await depositCollateral(env.alice, overHeadroomEth);
      const blocked = unwrapErr(
        await originate(env.alice, usdE8sToCkBtcE8s(overHeadroom), overHeadroomEth, 0n),
        "LiquidityLimit",
        "T-40: headroom-bounded origination",
      );
      assert.ok(
        /"headroom|Headroom/.test(JSON.stringify(blocked)),
        "T-40: rejection cites NewLoanHeadroom",
      );

      // (b) The D-16 machine cap (65% of R_eff) is the second hard stop. A request inside the
      // reserve headroom but beyond the lending machine budget is rejected at lock time.
      if (capRemaining < headroom) {
        const overCap = capRemaining + 1_000n * E8S;
        const isPledge = isPledgeForUsd(overCap + 1_000n * E8S, ctx1.v_is_reserve_usd_e8s);
        await depositIs(env.alice, isPledge);
        const capBlocked = unwrapErr(
          await originate(env.alice, usdE8sToCkBtcE8s(overCap), overHeadroomEth, isPledge),
          "CapReached",
          "T-40: lending machine exposure cap",
        );
        assert.ok(
          /"exposure|cap/.test(JSON.stringify(capBlocked)),
          "T-40: rejection cites the machine exposure cap",
        );
      }
      console.log("  [PASS] T-40 Kinked APR jump, headroom & exposure-cap hard stops");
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