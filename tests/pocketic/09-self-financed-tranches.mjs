import assert from "node:assert/strict";
import {
  ASSETS,
  CKBTC_FEE,
  CKUSDC_FEE,
  E8S,
  EPOCH_NS,
  bootProtocolEnv,
  nextTxKey,
  unwrapErr,
  unwrapOk,
} from "./harness.mjs";

const BTC_PRICE = 10_000_000_000_000n; // $100,000
const USDC_PRICE = 100_000_000n; // $1.00
const LOAN_NS = 365n * 24n * 3600n * 1_000_000_000n;

const ceilDiv = (a, b) => (a + b - 1n) / b;
const usdE8sToCkBtcFloor = (usdE8s) => (usdE8s * E8S) / BTC_PRICE;
const usdE8sToCkUsdcFloor = (usdE8s) => (usdE8s * 1_000_000n) / USDC_PRICE;
const absDiff = (a, b) => (a >= b ? a - b : b - a);

// ---------------------------------------------------------------------------
// Part A: T-66 — Recursive Self-Financed Borrow-Mint Loop & Default Floor
// ---------------------------------------------------------------------------
async function runT66() {
  const env = await bootProtocolEnv();
  try {
    // Seed 10 TTI Path A via Bob so D-16 lending cap (65% * R_eff >= $71.5k) accommodates Alice's loop
    // while keeping 1.000 TTI per IS invariant.
    await env.mintPathA(env.bob, "CkBtc", "CkBtc", 10n * E8S);
    const baselineMinted = await env.reserve.total_minted_e8s();

    await env.mintPathA(env.alice, "CkBtc", "CkBtc", 1n * E8S); // $20,202.02 -> 1 TTI in pool, ~1 IS
    await env.activatePhase3();
    await env.approveLedger(env.ledgers.CkBtc, env.alice, env.ids.reserveCoreId, 100_000n);
    env.reserve.setIdentity(env.alice);
    unwrapOk(await env.reserve.fund_redemption_fee_buffer(ASSETS.CkBtc, 20_000n));
    await env.advanceEpochs(1);

    const initialAliceMinted = (await env.reserve.total_minted_e8s()) - baselineMinted;
    assert.equal(initialAliceMinted, 1n * E8S, "T-66: Alice starts at 1.0 TTI");

    let qPrev = 1n * E8S;
    let firstLoanId = null;

    for (let turn = 1; turn <= 4; turn++) {
      const aliceIs = await env.balanceOf("Is", env.alice.getPrincipal());
      assert.ok(aliceIs > 0n, `T-66 turn ${turn}: Alice has fresh IS`);
      await env.approveLedger(env.ledgers.Is, env.alice, env.ids.lendingCoreId, aliceIs);
      env.lending.setIdentity(env.alice);
      unwrapOk(
        await env.lending.deposit_is(aliceIs, false, nextTxKey(env.alice.getPrincipal(), await env.nowNs())),
      );

      const qSf = unwrapOk(
        await env.lending.get_self_financed_quote(aliceIs, 1_000_000n * E8S, 0n),
        `T-66 turn ${turn} quote`,
      );
      const aBtc = usdE8sToCkBtcFloor(qSf.cap_a_usd_e8s);
      assert.ok(aBtc > 0n, `T-66 turn ${turn}: Tranche A > 0`);

      const excessBeforeBorrow = await env.reserve.get_reserve_excess_e();
      const shortDuration = turn === 1 ? 120_000_000_000n : LOAN_NS;
      env.lending.setIdentity(env.alice);
      const loan = unwrapOk(
        await env.lending.originate_self_financed_loan(
          aliceIs,
          aBtc,
          ASSETS.CkBtc,
          0n,
          ASSETS.CkBtc,
          shortDuration,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
        `T-66 turn ${turn} originate A`,
      );
      if (firstLoanId === null) firstLoanId = loan.id;

      // Invariant: pure Tranche A leaves Reserve excess E unchanged (within $1 rounding)
      const excessAfterBorrow = await env.reserve.get_reserve_excess_e();
      const netE0 = excessBeforeBorrow.is_deficit
        ? -excessBeforeBorrow.excess_e_usd_e8s
        : excessBeforeBorrow.excess_e_usd_e8s;
      const netEA = excessAfterBorrow.is_deficit
        ? -excessAfterBorrow.excess_e_usd_e8s
        : excessAfterBorrow.excess_e_usd_e8s;
      assert.ok(
        absDiff(netE0, netEA) <= 2n * E8S,
        `T-66 turn ${turn}: E unchanged on Tranche A (${netE0} vs ${netEA})`,
      );

      // Path A total cost = $20,000 * q / 0.99 -> q_next = a_usd * 99 / (200 * 10_000)
      const qNext = (qSf.a_usd_e8s * 99n) / (200n * 10_000n) - 100n;
      // Phase 3 uses r_redeem = 0.95 * b -> ratio = 0.95 * 0.396 = 0.3762 (vs 0.396 in Phase 1; TWAP lags slightly on new deposits)
      const ratioBps = (qNext * 10_000n) / qPrev;
      assert.ok(
        ratioBps >= 3_500n && ratioBps <= 3_970n,
        `T-66 turn ${turn}: geometric contraction ratio ${ratioBps} bps in [0.350, 0.397]`,
      );

      await env.mintPathA(env.alice, "CkBtc", "CkBtc", qNext);
      await env.advanceEpochs(1);
      qPrev = qNext;
    }

    const totalMintedAfterLoop = (await env.reserve.total_minted_e8s()) - baselineMinted;
    assert.ok(
      totalMintedAfterLoop > 155_000_000n && totalMintedAfterLoop < 170_000_000n,
      `T-66: cumulative minted ${totalMintedAfterLoop} converged in ~(1.55, 1.70) TTI`,
    );

    // Inject default on turn 1 loan after its 120s maturity -> b' >= b
    const bBeforeDefault = (await env.reserve.get_intrinsic_b()).b_usd_e8s;
    await env.advanceTimeNs(150_000_000_000n, { refreshXrc: true });
    unwrapOk(await env.lending.liquidate_or_seize_loan(firstLoanId), "T-66 default seize");
    const bAfterDefault = (await env.reserve.get_intrinsic_b()).b_usd_e8s;
    assert.ok(
      bAfterDefault >= bBeforeDefault,
      `T-66: default of self-financed loan preserves/raises b (${bBeforeDefault} -> ${bAfterDefault})`,
    );
    console.log(
      `  [PASS] T-66 recursive borrow-mint loop (${totalMintedAfterLoop} e8s TTI), E unchanged & default b'=${bAfterDefault} >= b=${bBeforeDefault}`,
    );
  } finally {
    await env.tearDown();
  }
}

// ---------------------------------------------------------------------------
// Part B: T-63, T-64, T-65 — Tranche A, Tranche B, E Budget, Own-Share Exclusion & 50/50 Split
// ---------------------------------------------------------------------------
async function runT63ToT65() {
  const env = await bootProtocolEnv();
  try {
    // Close the primary mint exactly at the cap first: 5260 TTI Path A (pool_tti = 5260)
    // + 4740 TTI Path B (wallet TTI) => c_active = 10,000, primary_mint_closed = true.
    // Only now is r_redeem = $9,500 legitimate (`§5.3` / I-02: the Phase-2 switch is
    // driven by primary-mint close, not by the governance phase alone).
    // => E = (10000 - 9500) * 10000 - 950 * 5260 = $5,000,000 - $4,997,000 = $3,000 exact!
    await env.mintPathA(env.dave, "CkBtc", "CkBtc", 5260n * E8S);
    await env.mintPathB(env.dave, "CkBtc", "CkBtc", "CkUsdc", 4740n * E8S);
    const cfgClosed = await env.reserve.get_config();
    assert.equal(cfgClosed.primary_mint_closed, true, "setup: primary mint closed at cap");
    await env.activatePhase3();

    await env.approveLedger(env.ledgers.CkBtc, env.dave, env.ids.reserveCoreId, 100_000n);
    await env.approveLedger(env.ledgers.CkUsdc, env.dave, env.ids.reserveCoreId, 1_000_000n);
    env.reserve.setIdentity(env.dave);
    unwrapOk(await env.reserve.fund_redemption_fee_buffer(ASSETS.CkBtc, 20_000n));
    unwrapOk(await env.reserve.fund_redemption_fee_buffer(ASSETS.CkUsdc, 200_000n));
    await env.advanceEpochs(1);

    // Distribute IS from Dave (251 IS total): 5.5 IS to Alice, 2.5 IS to Bob, 4.5 IS to Charlie
    const sendIs = async (to, amount) => {
      env.ledgers.Is.setIdentity(env.dave);
      unwrapOk(
        await env.ledgers.Is.icrc1_transfer({
          to: { owner: to.getPrincipal(), subaccount: [] },
          amount,
          fee: [],
          memo: [],
          from_subaccount: [],
          created_at_time: [],
        }),
      );
    };
    await sendIs(env.alice, (55n * E8S) / 10n);
    await sendIs(env.bob, (25n * E8S) / 10n);
    await sendIs(env.charlie, (45n * E8S) / 10n);

    const exInit = await env.reserve.get_reserve_excess_e();
    assert.ok(!exInit.is_deficit, "setup: E is positive surplus");
    assert.ok(
      exInit.excess_e_usd_e8s >= 2_900n * E8S && exInit.excess_e_usd_e8s <= 3_100n * E8S,
      `setup: initial E ≈ $3,000, got ${exInit.excess_e_usd_e8s}`,
    );

    // -----------------------------------------------------------------------
    // T-63: Pure Tranche A (<= 80% * r_redeem * x_tti, ckBTC only, 0% interest, E unchanged)
    // -----------------------------------------------------------------------
    {
      const pledgeIs = 2n * E8S; // 2.0 IS out of ~17.5 IS => ~1.14 TTI contained
      await env.approveLedger(env.ledgers.Is, env.alice, env.ids.lendingCoreId, pledgeIs);
      env.lending.setIdentity(env.alice);
      unwrapOk(
        await env.lending.deposit_is(pledgeIs, false, nextTxKey(env.alice.getPrincipal(), await env.nowNs())),
      );

      const qA = unwrapOk(
        await env.lending.get_self_financed_quote(pledgeIs, 100_000n * E8S, 0n),
        "T-63 quote",
      );
      assert.ok(qA.contained_tti_e8s > 99_000_000n, "T-63: 2.0 IS contains ~1.14 TTI");
      assert.equal(
        qA.cap_a_usd_e8s,
        (qA.contained_tti_e8s * 9_500n * 8_000n) / 10_000n,
        "T-63: capA = 80% * r_redeem * x_tti",
      );

      // Non-ckBTC Tranche A rejected
      env.lending.setIdentity(env.alice);
      unwrapErr(
        await env.lending.originate_self_financed_loan(
          pledgeIs,
          1_000n * 1_000_000n,
          ASSETS.CkUsdc,
          0n,
          ASSETS.CkUsdc,
          LOAN_NS,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
        "InvalidInput",
        "T-63 ckUSDC Tranche A rejected",
      );

      // Exceeding capA rejected
      unwrapErr(
        await env.lending.originate_self_financed_loan(
          pledgeIs,
          usdE8sToCkBtcFloor(qA.cap_a_usd_e8s) + 100_000n,
          ASSETS.CkBtc,
          0n,
          ASSETS.CkBtc,
          LOAN_NS,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
        "BelowThreshold",
        "T-63 >capA rejected",
      );

      const aBtc = usdE8sToCkBtcFloor(qA.cap_a_usd_e8s);
      const exBefore = await env.reserve.get_reserve_excess_e();
      const btcBefore = await env.balanceOf("CkBtc", env.alice.getPrincipal());

      const loanA = unwrapOk(
        await env.lending.originate_self_financed_loan(
          pledgeIs,
          aBtc,
          ASSETS.CkBtc,
          0n,
          ASSETS.CkBtc,
          LOAN_NS,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
        "T-63 originate pure Tranche A",
      );
      assert.equal(loanA.apr_bps, 0n, "T-63: Tranche A carries 0% APR");
      const btcAfter = await env.balanceOf("CkBtc", env.alice.getPrincipal());
      assert.equal(btcAfter - btcBefore, aBtc, "T-63: borrower received exact ckBTC Tranche A");

      const exDuring = await env.reserve.get_reserve_excess_e();
      assert.ok(
        absDiff(exBefore.a_free_usd_e8s - exDuring.a_free_usd_e8s, loanA.principal_usd_e8s) <= E8S,
        "T-63: A_free falls by Tranche A principal",
      );
      assert.ok(
        absDiff(exBefore.q_usd_e8s - exDuring.q_usd_e8s, loanA.principal_usd_e8s) <= E8S,
        "T-63: Q falls equally with A_free",
      );
      assert.ok(
        absDiff(exBefore.excess_e_usd_e8s, exDuring.excess_e_usd_e8s) <= E8S,
        "T-63: E unchanged by Tranche A",
      );

      // Advance 30 days: verify 0% accrued interest & verify free TTI still pays full Tier 1
      await env.advanceTimeNs(30n * 86_400n * 1_000_000_000n, { refreshXrc: true });
      const healthA = unwrapOk(await env.lending.check_loan_health(loanA.id));
      assert.equal(
        healthA.total_debt_usd_e8s,
        loanA.principal_usd_e8s,
        "T-63: 0% interest after 30 days",
      );

      // Repay Tranche A cleanly
      await env.approveLedger(env.ledgers.CkBtc, env.alice, env.ids.lendingCoreId, aBtc + CKBTC_FEE);
      env.lending.setIdentity(env.alice);
      const repaidA = unwrapOk(
        await env.lending.repay_loan(
          loanA.id,
          ASSETS.CkBtc,
          aBtc,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
        "T-63 repay Tranche A",
      );
      assert.ok("Repaid" in repaidA.status, "T-63: loan closed cleanly");

      // Redeem 1 free TTI while another self-financed loan can still keep A_free sufficient for all free TTI
      const daveTtiBefore = await env.balanceOf("Tti", env.dave.getPrincipal());
      assert.ok(daveTtiBefore >= 1n * E8S);
      await env.approveLedger(env.ledgers.Tti, env.dave, env.ids.reserveCoreId, 1n * E8S + 100n);
      env.reserve.setIdentity(env.dave);
      const redRcpt = unwrapOk(
        await env.reserve.redeem_tti(1n * E8S, ASSETS.CkBtc, nextTxKey(env.dave.getPrincipal(), await env.nowNs())),
        "T-63 Tier-1 redemption",
      );
      assert.equal(redRcpt.queued_ckbtc_e8s, 0n, "T-63: free TTI paid 100% in Tier 1");
      console.log("  [PASS] T-63 pure Tranche A (ckBTC only, 0% APR, Afree/Q drop equally, E unchanged, Tier-1 safe)");
    }

    // Wait: redeeming 1 TTI in Phase 3 paid $9,500 out of $10,000 backing, adding +$500 to E!
    // Check updated E before T-64:
    const exPre64 = await env.reserve.get_reserve_excess_e();

    // -----------------------------------------------------------------------
    // T-64: Own-share exclusion, neutral portion before beyond > E, beyond <= E
    // -----------------------------------------------------------------------
    {
      // Only Alice joins the lending machine first (2.0 IS)
      const aliceMachineIs = 2n * E8S;
      await env.approveLedger(env.ledgers.Is, env.alice, env.ids.lendingCoreId, aliceMachineIs);
      env.lending.setIdentity(env.alice);
      unwrapOk(
        await env.lending.join_lending_machine(
          aliceMachineIs,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
        "T-64 Alice join machine",
      );

      // Pledge Alice's 2.0 IS still in escrow -> external capacity must be 0 -> Tranche B rejected!
      const pledgeIs = 2n * E8S;
      env.lending.setIdentity(env.alice);
      unwrapErr(
        await env.lending.get_self_financed_quote(pledgeIs, 0n, 1_000n * E8S),
        "MachineCapacity",
        "T-64 own-shares-only capacity excluded -> rejected",
      );

      // Charlie joins machine with 2.0 IS ($40k external capacity)
      await env.approveLedger(env.ledgers.Is, env.charlie, env.ids.lendingCoreId, 2n * E8S);
      env.lending.setIdentity(env.charlie);
      unwrapOk(
        await env.lending.join_lending_machine(2n * E8S, nextTxKey(env.charlie.getPrincipal(), await env.nowNs())),
      );

      // Request A = capA (~$8,660, so neutral ≈ $2,165) and B = $7,000 -> beyond ≈ $4,835 > E (~$3,500) -> rejected!
      env.lending.setIdentity(env.alice);
      const qMaxA = unwrapOk(await env.lending.get_self_financed_quote(pledgeIs, 100_000n * E8S, 0n));
      const aBtc = usdE8sToCkBtcFloor(qMaxA.cap_a_usd_e8s);
      unwrapErr(
        await env.lending.originate_self_financed_loan(
          pledgeIs,
          aBtc,
          ASSETS.CkBtc,
          7_000n * 1_000_000n,
          ASSETS.CkUsdc,
          LOAN_NS,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
        "LiquidityLimit",
        "T-64 beyond > E rejected",
      );

      // Request B <= neutral (~$2,165): beyond == 0, succeeds even with small E and leaves E unchanged!
      const neutralB = usdE8sToCkUsdcFloor(qMaxA.neutral_usd_e8s);
      const loanNeutral = unwrapOk(
        await env.lending.originate_self_financed_loan(
          pledgeIs,
          aBtc,
          ASSETS.CkBtc,
          neutralB,
          ASSETS.CkUsdc,
          LOAN_NS,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
        "T-64 B <= neutral approved",
      );
      const exAfterNeutral = await env.reserve.get_reserve_excess_e();
      assert.ok(
        absDiff(exPre64.excess_e_usd_e8s, exAfterNeutral.excess_e_usd_e8s) <= 2n * E8S,
        `T-64: neutral portion of B does not consume E (${exPre64.excess_e_usd_e8s} vs ${exAfterNeutral.excess_e_usd_e8s})`,
      );

      // Repay neutral loan so Alice recovers her 2.0 IS escrow
      await env.approveLedger(env.ledgers.CkUsdc, env.alice, env.ids.lendingCoreId, neutralB + 1_000_000n);
      await env.approveLedger(env.ledgers.CkBtc, env.alice, env.ids.lendingCoreId, aBtc + 1_000n);
      env.lending.setIdentity(env.alice);
      unwrapOk(
        await env.lending.repay_loan(
          loanNeutral.id,
          ASSETS.CkUsdc,
          neutralB + 100_000n,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
      );
      unwrapOk(
        await env.lending.repay_loan(
          loanNeutral.id,
          ASSETS.CkBtc,
          aBtc,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
      );

      // The primary mint is closed, so E can no longer be expanded by minting.
      // The neutral Tranche B above left E unchanged; reuse that surplus directly.
      const exExpanded = await env.reserve.get_reserve_excess_e();
      assert.ok(
        exExpanded.excess_e_usd_e8s >= 2_400n * E8S,
        `T-64: E after neutral loan = ${exExpanded.excess_e_usd_e8s} (expected ≈ $2,500+)`,
      );

      // Now deposit 0.5 IS more for Alice (2.5 IS total escrow) and borrow A=capA, B=$6,500 => beyond (~$3,315) <= E
      await env.approveLedger(env.ledgers.Is, env.alice, env.ids.lendingCoreId, E8S / 2n);
      env.lending.setIdentity(env.alice);
      unwrapOk(
        await env.lending.deposit_is(E8S / 2n, false, nextTxKey(env.alice.getPrincipal(), await env.nowNs())),
      );
      const pledge64b = (25n * E8S) / 10n;
      const q64b = unwrapOk(await env.lending.get_self_financed_quote(pledge64b, 100_000n * E8S, 5_500n * E8S));
      assert.ok(
        q64b.beyond_usd_e8s > 2_000n * E8S && q64b.beyond_usd_e8s <= exExpanded.excess_e_usd_e8s,
        `T-64: beyond=${q64b.beyond_usd_e8s} must be > $2,000 and <= E=${exExpanded.excess_e_usd_e8s}`,
      );

      const a64b = usdE8sToCkBtcFloor(q64b.a_usd_e8s);
      const b64b = 5_500n * 1_000_000n;
      const loan64b = unwrapOk(
        await env.lending.originate_self_financed_loan(
          pledge64b,
          a64b,
          ASSETS.CkBtc,
          b64b,
          ASSETS.CkUsdc,
          LOAN_NS,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
        "T-64 B with beyond <= E approved",
      );
      const exAfterBeyond = await env.reserve.get_reserve_excess_e();
      const droppedE = exExpanded.excess_e_usd_e8s - exAfterBeyond.excess_e_usd_e8s;
      assert.ok(
        absDiff(droppedE, q64b.beyond_usd_e8s) <= 5n * E8S,
        `T-64: E fell by beyond (${q64b.beyond_usd_e8s}), actual drop=${droppedE}`,
      );

      // Repay loan64b so Alice's 2.5 IS is back for T-65 setup
      await env.approveLedger(env.ledgers.CkUsdc, env.alice, env.ids.lendingCoreId, b64b + 50_000_000n);
      await env.approveLedger(env.ledgers.CkBtc, env.alice, env.ids.lendingCoreId, a64b + 1_000n);
      env.lending.setIdentity(env.alice);
      unwrapOk(
        await env.lending.repay_loan(
          loan64b.id,
          ASSETS.CkUsdc,
          b64b + 10_000_000n,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
      );
      unwrapOk(
        await env.lending.repay_loan(
          loan64b.id,
          ASSETS.CkBtc,
          a64b,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
      );
      console.log("  [PASS] T-64 Tranche B: own shares excluded, beyond > E rejected, neutral untouched, beyond <= E drains exact E");
    }

    // -----------------------------------------------------------------------
    // T-65: Tranche-B interest split (50% borrower rebate, 50% others pro-rata, 0% borrower machine, 0% Reserve)
    // -----------------------------------------------------------------------
    {
      // Setup exact machine shares: Alice=2.0 IS (25%), Charlie=4.0 IS (50%), Bob=2.0 IS (25%) -> 8.0 IS total
      await env.approveLedger(env.ledgers.Is, env.charlie, env.ids.lendingCoreId, 2n * E8S);
      env.lending.setIdentity(env.charlie);
      unwrapOk(
        await env.lending.join_lending_machine(2n * E8S, nextTxKey(env.charlie.getPrincipal(), await env.nowNs())),
      );
      await env.approveLedger(env.ledgers.Is, env.bob, env.ids.lendingCoreId, 2n * E8S);
      env.lending.setIdentity(env.bob);
      unwrapOk(
        await env.lending.join_lending_machine(2n * E8S, nextTxKey(env.bob.getPrincipal(), await env.nowNs())),
      );

      const mAlice = await env.lending.get_machine_status([env.alice.getPrincipal()]);
      assert.equal(mAlice.total_shares, 8n * E8S);
      assert.equal(mAlice.user_shares, 2n * E8S, "T-65: Alice holds 25% of machine shares");

      // Alice borrows $2,000 CkUsdc Tranche B (within neutral ~$2,714 since A=0 on 2.5 IS)
      const bAmt = 2_000n * 1_000_000n;
      env.lending.setIdentity(env.alice);
      const loan65 = unwrapOk(
        await env.lending.originate_self_financed_loan(
          (25n * E8S) / 10n,
          0n,
          ASSETS.CkBtc,
          bAmt,
          ASSETS.CkUsdc,
          LOAN_NS,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
        "T-65 originate Tranche B",
      );
      assert.ok(loan65.apr_bps >= 500n, `T-65: Tranche B APR active (${loan65.apr_bps} bps)`);

      // Advance 180 days so meaningful interest accrues
      await env.advanceTimeNs(180n * 86_400n * 1_000_000_000n, { refreshXrc: true });
      const resLiqBefore = await env.reserve.get_a_liquid_summary();
      const usdcLiqBefore = resLiqBefore.find(([a]) => "CkUsdc" in a)?.[1] ?? 0n;

      // Read exact debt accrued after 180d, then execute repay_loan in the next instant
      const h65 = unwrapOk(await env.lending.check_loan_health(loan65.id));
      const updatedLoan65 = (await env.lending.get_loan(loan65.id))[0];
      const accruedInt = updatedLoan65.accrued_interest_amount;
      assert.ok(accruedInt > 40n * 1_000_000n, `T-65: meaningful interest accrued (${accruedInt})`);
      assert.ok(h65.total_debt_usd_e8s > 2_000n * E8S);

      // Clear any previous CkUsdc claimable on Alice first
      const preAliceClaim = await env.lending.get_claimable(env.alice.getPrincipal(), ASSETS.CkUsdc);
      if (preAliceClaim > CKUSDC_FEE) {
        env.lending.setIdentity(env.alice);
        unwrapOk(await env.lending.claim_lending_payout(ASSETS.CkUsdc));
      }

      // Note exact accrued interest may tick by 1 more second between check_loan_health and repay_loan,
      // so compute exact interest after repay from `get_claimable` + machine status!
      const overpay = accruedInt + 5_000_000n;
      await env.approveLedger(
        env.ledgers.CkUsdc,
        env.alice,
        env.ids.lendingCoreId,
        bAmt + overpay + CKUSDC_FEE,
      );
      env.lending.setIdentity(env.alice);
      const repaid65 = unwrapOk(
        await env.lending.repay_loan(
          loan65.id,
          ASSETS.CkUsdc,
          bAmt + overpay,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
        "T-65 repay Tranche B",
      );
      assert.ok("Repaid" in repaid65.status, "T-65: loan fully repaid");

      // 1) Reserve received ONLY principal (0% of interest!)
      const resLiqAfter = await env.reserve.get_a_liquid_summary();
      const usdcLiqAfter = resLiqAfter.find(([a]) => "CkUsdc" in a)?.[1] ?? 0n;
      assert.equal(
        usdcLiqAfter - usdcLiqBefore,
        bAmt - CKUSDC_FEE,
        "T-65: Reserve received principal only (0% interest)",
      );

      // 2) Machine participant accrued interest: 0 to Alice (25%), 2/3 to Charlie (50%), 1/3 to Bob (25%)
      const stAlice = await env.lending.get_machine_status([env.alice.getPrincipal()]);
      const stCharlie = await env.lending.get_machine_status([env.charlie.getPrincipal()]);
      const stBob = await env.lending.get_machine_status([env.bob.getPrincipal()]);

      const aliceMachineUsdc = stAlice.user_accrued_interest.find(([a]) => "CkUsdc" in a)?.[1] ?? 0n;
      const charlieMachineUsdc = stCharlie.user_accrued_interest.find(([a]) => "CkUsdc" in a)?.[1] ?? 0n;
      const bobMachineUsdc = stBob.user_accrued_interest.find(([a]) => "CkUsdc" in a)?.[1] ?? 0n;

      assert.equal(aliceMachineUsdc, 0n, "T-65: borrower's own 25% machine shares accrue 0");
      assert.ok(charlieMachineUsdc > 0n && bobMachineUsdc > 0n, "T-65: other machine participants accrued interest");
      assert.ok(
        absDiff(charlieMachineUsdc, bobMachineUsdc * 2n) <= 5n,
        `T-65: Charlie (50%) earns 2x Bob (25%) out of remaining 75% (${charlieMachineUsdc} vs ${bobMachineUsdc})`,
      );

      // 3) Alice's rebate in claimable = totalMachineCut (+/- 1 rounding) + exact `overpay - actualInt` remainder
      const totalMachineInt = charlieMachineUsdc + bobMachineUsdc;
      const aliceClaimableAfter = await env.lending.get_claimable(env.alice.getPrincipal(), ASSETS.CkUsdc);
      assert.ok(
        aliceClaimableAfter >= totalMachineInt,
        `T-65: Alice received 50% rebate >= ${totalMachineInt} (got ${aliceClaimableAfter} incl tiny overpay diff)`,
      );

      // 4) Charlie, Bob, Alice claim payouts successfully on ckUSDC ledger
      const charlieUsdc0 = await env.balanceOf("CkUsdc", env.charlie.getPrincipal());
      env.lending.setIdentity(env.charlie);
      unwrapOk(await env.lending.claim_machine_interest(ASSETS.CkUsdc), "T-65 Charlie claim machine interest");
      const charlieUsdc1 = await env.balanceOf("CkUsdc", env.charlie.getPrincipal());
      assert.equal(charlieUsdc1 - charlieUsdc0, charlieMachineUsdc - CKUSDC_FEE);

      const bobUsdc0 = await env.balanceOf("CkUsdc", env.bob.getPrincipal());
      env.lending.setIdentity(env.bob);
      unwrapOk(await env.lending.claim_machine_interest(ASSETS.CkUsdc), "T-65 Bob claim machine interest");
      const bobUsdc1 = await env.balanceOf("CkUsdc", env.bob.getPrincipal());
      assert.equal(bobUsdc1 - bobUsdc0, bobMachineUsdc - CKUSDC_FEE);

      env.lending.setIdentity(env.alice);
      unwrapOk(await env.lending.claim_lending_payout(ASSETS.CkUsdc), "T-65 Alice claim rebate");

      console.log(
        `  [PASS] T-65 Tranche-B interest split (Reserve=0, Alice machine=0, Charlie=${charlieMachineUsdc}, Bob=${bobMachineUsdc})`,
      );
    }
  } finally {
    await env.tearDown();
  }
}

export async function run() {
  console.log("=== Suite 09: Self-Financed Tranches A & B, Reserve Excess E & Machine Split (T-63..T-66) ===");
  await runT66();
  await runT63ToT65();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
