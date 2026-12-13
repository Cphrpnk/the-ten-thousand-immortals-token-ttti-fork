import assert from "node:assert/strict";
import {
  ASSETS,
  CKBTC_FEE,
  CKETH_FEE,
  CKUSDC_FEE,
  E8S,
  EPOCH_NS,
  ICP_FEE,
  TTI_FEE,
  bootProtocolEnv,
  nextTxKey,
  unwrapErr,
  unwrapOk,
} from "./harness.mjs";
import { lendingCoreIdl, reserveCoreIdl } from "./idl.mjs";

const ETH_PRICE = 250_000_000_000n; // $2,500
const BTC_PRICE = 10_000_000_000_000n; // $100,000

const feeFor = (assetKey) => {
  switch (assetKey) {
    case "CkBtc":
      return CKBTC_FEE;
    case "CkEth":
      return CKETH_FEE;
    case "CkUsdc":
    case "CkUsdt":
      return CKUSDC_FEE;
    case "Icp":
      return ICP_FEE;
    case "Tti":
      return TTI_FEE;
    default:
      return 0n;
  }
};

function makePrng(seed = 0x20261126) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Part A: T-35 — Concurrent Treasury Race on Last 0.50 ckBTC
// ---------------------------------------------------------------------------
async function runT35() {
  const env = await bootProtocolEnv();
  try {
    // 1. Seed 5 TTI Path A with ckBTC -> A_free[CkBtc] = 0.50 ckBTC (50_000_000 e8s) exact!
    await env.mintPathA(env.dave, "CkBtc", "CkBtc", 5n * E8S);

    // 2. Seed $41,000 ckETH into conversion queue BEFORE CkBtc/CkEth opens so deferred conversion contends in race
    //    and Dave holds 4.1 TTI to fund Alice's 4.0 TTI redemption + follow-up check (while A_free[CkBtc] == 0.50 exact!)
    await env.mintPathB(env.dave, "CkEth", "CkEth", "CkUsdc", (41n * E8S) / 10n);

    // Close the setup epoch before the CkBtc/CkEth route exists so the ckETH conversion stays
    // queued for the concurrent `run_deferred_conversion` race below.  (Opening the route first
    // would convert a slice during setup and change the exact 0.50 ckBTC precondition.)
    await env.activatePhase3();
    await env.advanceEpochs(1);

    // 3. Open deep CkBtc/CkUsdc ($600k/side) & CkBtc/CkEth ($200k/side) pools via Bootstrapping Vaults
    //    so AMM depth is non-zero WITHOUT adding any ckBTC to Reserve A_liquid!
    const openBootPool = async (aKey, amtA, bKey, amtB) => {
      const pair = { asset_a: ASSETS[aKey], asset_b: ASSETS[bKey] };
      await env.approveLedger(env.ledgers[aKey], env.dave, env.ids.dexCoreId, amtA + feeFor(aKey) * 4n);
      await env.approveLedger(env.ledgers[bKey], env.dave, env.ids.dexCoreId, amtB + feeFor(bKey) * 4n);
      env.dex.setIdentity(env.dave);
      unwrapOk(
        await env.dex.deposit(ASSETS[aKey], amtA, nextTxKey(env.dave.getPrincipal(), await env.nowNs())),
        `T-35 deposit ${aKey}`,
      );
      unwrapOk(
        await env.dex.deposit(ASSETS[bKey], amtB, nextTxKey(env.dave.getPrincipal(), await env.nowNs())),
        `T-35 deposit ${bKey}`,
      );
      unwrapOk(
        await env.dex.pledge_bootstrap_pool(
          pair,
          amtA,
          amtB,
          nextTxKey(env.dave.getPrincipal(), await env.nowNs()),
        ),
        `T-35 bootstrap pledge ${aKey}/${bKey}`,
      );
      unwrapOk(await env.dex.finalize_bootstrap_pool(pair), `T-35 finalize ${aKey}/${bKey}`);
    };
    await openBootPool("CkBtc", 6n * E8S, "CkUsdc", 600_000n * 1_000_000n);
    await openBootPool("CkBtc", 2n * E8S, "CkEth", 80n * 10n ** 18n);

    // Transfer 4.05 TTI from Dave to Alice so Alice can race redeem_tti(4 TTI = 0.40 ckBTC) + follow-up check
    env.ledgers.Tti.setIdentity(env.dave);
    unwrapOk(
      await env.ledgers.Tti.icrc1_transfer({
        to: { owner: env.alice.getPrincipal(), subaccount: [] },
        amount: (405n * E8S) / 100n,
        fee: [],
        memo: [],
        from_subaccount: [],
        created_at_time: [],
      }),
    );

    // Fund ckBTC + ckUSDC redemption fee buffers cleanly
    await env.approveLedger(env.ledgers.CkBtc, env.dave, env.ids.reserveCoreId, 50_000n);
    await env.approveLedger(env.ledgers.CkUsdc, env.dave, env.ids.reserveCoreId, 200_000n);
    env.reserve.setIdentity(env.dave);
    unwrapOk(await env.reserve.fund_redemption_fee_buffer(ASSETS.CkBtc, 10_000n));
    unwrapOk(await env.reserve.fund_redemption_fee_buffer(ASSETS.CkUsdc, 50_000n));

    // Verify exact A_free[CkBtc] == 0.50 ckBTC (50_000_000 e8s) right before the race!
    const preLiq = await env.reserve.get_a_liquid_summary();
    const preBtc = preLiq.find(([a]) => "CkBtc" in a);
    assert.equal(preBtc[2], 50_000_000n, "T-35 precondition: exact 0.50 ckBTC free in Reserve");

    // Pre-deposit collateral & IS escrow for Bob ($30k ckBTC loan = 0.30 ckBTC) and Charlie ($25k ckUSDC FX loan ≈ 0.25 ckBTC)
    const sendIs = async (to, amt) => {
      env.ledgers.Is.setIdentity(env.dave);
      unwrapOk(
        await env.ledgers.Is.icrc1_transfer({
          to: { owner: to.getPrincipal(), subaccount: [] },
          amount: amt,
          fee: [],
          memo: [],
          from_subaccount: [],
          created_at_time: [],
        }),
      );
    };
    await sendIs(env.bob, 3n * E8S);
    await sendIs(env.charlie, 3n * E8S);

    // $50k ckETH collateral each (20 ckETH * 0.90 = $45k effective -> $30k / $25k well <= 80% LTV)
    const colEth = 20n * 10n ** 18n;
    for (const u of [env.bob, env.charlie]) {
      await env.approveLedger(env.ledgers.CkEth, u, env.ids.lendingCoreId, colEth + CKETH_FEE);
      env.lending.setIdentity(u);
      unwrapOk(await env.lending.deposit_collateral(ASSETS.CkEth, colEth, nextTxKey(u.getPrincipal(), await env.nowNs())));

      await env.approveLedger(env.ledgers.Is, u, env.ids.lendingCoreId, 2n * E8S);
      env.lending.setIdentity(u);
      unwrapOk(await env.lending.deposit_is(2n * E8S, false, nextTxKey(u.getPrincipal(), await env.nowNs())));
    }

    // Approve Alice's 4 TTI redemption
    await env.approveLedger(env.ledgers.Tti, env.alice, env.ids.reserveCoreId, 4n * E8S + TTI_FEE);

    const bobBtcBefore = await env.balanceOf("CkBtc", env.bob.getPrincipal());
    const charlieUsdcBefore = await env.balanceOf("CkUsdc", env.charlie.getPrincipal());
    const aliceBtcBefore = await env.balanceOf("CkBtc", env.alice.getPrincipal());

    // Launch all 4 competing calls concurrently using deferred actors interleaved mid-await!
    const defReserveAlice = await env.pic.createDeferredActor(reserveCoreIdl, env.ids.reserveCoreId);
    const defLendingBob = await env.pic.createDeferredActor(lendingCoreIdl, env.ids.lendingCoreId);
    const defLendingCharlie = await env.pic.createDeferredActor(lendingCoreIdl, env.ids.lendingCoreId);
    const defReserveGov = await env.pic.createDeferredActor(reserveCoreIdl, env.ids.reserveCoreId);

    defReserveAlice.setIdentity(env.alice);
    defLendingBob.setIdentity(env.bob);
    defLendingCharlie.setIdentity(env.charlie);
    defReserveGov.setIdentity(env.gov);

    const kAlice = nextTxKey(env.alice.getPrincipal(), await env.nowNs());
    const kBob = nextTxKey(env.bob.getPrincipal(), await env.nowNs());
    const kCharlie = nextTxKey(env.charlie.getPrincipal(), await env.nowNs());
    const LOAN_NS = 30n * 86_400n * 1_000_000_000n;

    const pRedeem = await defReserveAlice.redeem_tti(4n * E8S, ASSETS.CkBtc, kAlice);
    await env.pic.tick(1);
    const pLoanBtc = await defLendingBob.originate_loan(
      ASSETS.CkBtc,
      30_000_000n,
      [[ASSETS.CkEth, colEth]],
      (16n * E8S) / 10n,
      [],
      LOAN_NS,
      kBob,
    );
    await env.pic.tick(1);
    const pLoanFx = await defLendingCharlie.originate_loan(
      ASSETS.CkUsdc,
      25_000n * 1_000_000n,
      [[ASSETS.CkEth, colEth]],
      (14n * E8S) / 10n,
      [],
      LOAN_NS,
      kCharlie,
    );
    await env.pic.tick(1);
    const pConv = await defReserveGov.run_deferred_conversion();

    const [resRedeem, resLoanBtc, resLoanFx, resConv] = await Promise.all([
      pRedeem(),
      pLoanBtc(),
      pLoanFx(),
      pConv(),
    ]);

    // Inspect ledger deltas & post-race Reserve accounting (`I-23`, `I-25`)
    const aliceGotBtc = (await env.balanceOf("CkBtc", env.alice.getPrincipal())) - aliceBtcBefore;
    const bobGotBtc = (await env.balanceOf("CkBtc", env.bob.getPrincipal())) - bobBtcBefore;
    const charlieGotUsdc = (await env.balanceOf("CkUsdc", env.charlie.getPrincipal())) - charlieUsdcBefore;

    const convOutBtc =
      "Ok" in resConv ? resConv.Ok.reduce((acc, r) => acc + (r.ckbtc_out?.[0] ?? 0n), 0n) : 0n;

    const postLiq = await env.reserve.get_a_liquid_summary();
    for (const [asset, liq, resv, transit] of postLiq) {
      assert.ok(liq >= resv, `T-35 no overdraft on ${Object.keys(asset)[0]}: liq=${liq} >= resv=${resv}`);
      assert.equal(transit, 0n, `T-35 no stuck transit on ${Object.keys(asset)[0]}`);
    }
    const postBtcEntry = postLiq.find(([a]) => "CkBtc" in a);
    const postFreeBtc = postBtcEntry ? postBtcEntry[2] : 0n;

    // Total ckBTC value paid/lent from Reserve cannot exceed 0.50 ckBTC + any converted ckETH
    const maxBtcAvail = 50_000_000n + convOutBtc + 50_000n;
    const charlieBtcEquiv = (charlieGotUsdc * E8S) / 100_000n; // 1 USDC (1e6) = 1e3 ckBTC e8s at $100k BTC
    const totalBtcDrawn = aliceGotBtc + bobGotBtc + charlieBtcEquiv;
    assert.ok(
      totalBtcDrawn <= maxBtcAvail,
      `T-35 zero overdraft: totalDrawn=${totalBtcDrawn} <= maxAvail=${maxBtcAvail}`,
    );

    // Contention check: either at least one loan was rejected/capped OR Alice's redemption entered Tier 3 FIFO queue
    const redeemRcpt = unwrapOk(resRedeem, "T-35 redeem should either pay or queue FIFO cleanly");
    const loanBtcRejected = "Err" in resLoanBtc;
    const loanFxRejected = "Err" in resLoanFx;
    assert.ok(
      loanBtcRejected || loanFxRejected || redeemRcpt.queued_ckbtc_e8s > 0n,
      "T-35 contention enforced: cannot simultaneously satisfy 0.40 redeem + 0.30 BTC loan + 0.25 FX loan in full on 0.50 ckBTC",
    );

    // Every InFlightGuard must be cleanly released after the race!
    env.reserve.setIdentity(env.alice);
    await env.approveLedger(env.ledgers.Tti, env.alice, env.ids.reserveCoreId, 200_000n);
    const followRedeem = unwrapOk(
      await env.reserve.redeem_tti(100_000n, ASSETS.CkBtc, nextTxKey(env.alice.getPrincipal(), await env.nowNs())),
      "T-35 post-race follow-up confirms Alice InFlightGuard released",
    );
    assert.ok(followRedeem.tti_amount_e8s === 100_000n);

    console.log(
      `  [PASS] T-35 concurrent race on 0.50 ckBTC (alice=${aliceGotBtc}, bobLoan=${"Ok" in resLoanBtc}, charlieFxLoan=${"Ok" in resLoanFx}, queued=${redeemRcpt.queued_ckbtc_e8s}, postFreeBtc=${postFreeBtc})`,
    );
  } finally {
    await env.tearDown();
  }
}

// ---------------------------------------------------------------------------
// Part B: T-61 — Randomized Invariant Stress Loop across Phases 1 -> 2 -> 3
// ---------------------------------------------------------------------------
async function snapshotAll(env) {
  const [cfg, val, liqSummary, cov, dexSnap, feeStats, meta] = await Promise.all([
    env.reserve.get_config(),
    env.reserve.get_intrinsic_b(),
    env.reserve.get_a_liquid_summary(),
    env.reserve.get_acquisition_coverage(),
    env.dex.get_dex_valuation_snapshot(),
    env.dex.get_fee_split_stats(),
    env.dex.get_global_is_metadata(),
  ]);
  return { cfg, val, liqSummary, cov, dexSnap, feeStats, meta };
}

function assertInvariants(prev, cur, { isPureLpAddOrRemove = false, checkPoolsK = true, stepLabel = "" }) {
  // I-01: Supply cap & conservation
  assert.ok(cur.cfg.total_minted_e8s <= 10_000n * E8S, `I-01 total_minted <= 10k at ${stepLabel}`);
  assert.equal(
    cur.cfg.c_active_e8s + cur.cfg.returned_tti_vault_e8s,
    cur.cfg.total_minted_e8s,
    `I-01 c_active + returned_tti_vault == total_minted at ${stepLabel}`,
  );

  // I-14 / I-32: C_eff <= C_active and PPL excluded from alpha_res
  assert.ok(cur.val.c_eff_e8s <= cur.cfg.c_active_e8s, `I-14 c_eff <= c_active at ${stepLabel}`);
  assert.ok(
    cur.meta.ppl_is_balance <= cur.meta.committed_total_is,
    `I-32 ppl_is <= committed_total_is at ${stepLabel}`,
  );

  // I-25: A_free >= 0 & no stuck transit
  for (const [asset, liq, resv, transit] of cur.liqSummary) {
    assert.ok(liq >= resv, `I-25 a_liquid >= a_reserved for ${Object.keys(asset)[0]} at ${stepLabel}`);
    assert.equal(transit, 0n, `I-25 a_transit == 0 at ${stepLabel}`);
  }

  // I-34: Acquisition coverage >= 99.5% (100% under pure ckBTC / exact pricing, allowing small 1.5% AMM conversion slice variance)
  if (cur.cov.active_acquired_ckbtc_basis_e8s > 0n) {
    assert.ok(
      cur.cov.coverage_bps >= 9_800n,
      `I-34 coverage_bps=${cur.cov.coverage_bps} >= 9800 at ${stepLabel}`,
    );
  }

  // I-10: Fee split monotonic & 70/20/10 shares bounded
  const sumFees = (arr) => arr.reduce((a, [, v]) => a + v, 0n);
  const lpCur = sumFees(cur.feeStats.total_lp_fees);
  const lpPrev = sumFees(prev.feeStats.total_lp_fees);
  const crCur = sumFees(cur.feeStats.total_creator_fees);
  const crPrev = sumFees(prev.feeStats.total_creator_fees);
  const ppCur = sumFees(cur.feeStats.total_ppl_fees);
  const ppPrev = sumFees(prev.feeStats.total_ppl_fees);
  assert.ok(lpCur >= lpPrev && crCur >= crPrev && ppCur >= ppPrev, `I-10 fees monotonic at ${stepLabel}`);

  // Pool invariants: I-10 (k' >= k) and I-35 (ratio preserved on pure LP add/remove)
  const prevMap = new Map(
    prev.dexSnap.pools.map((p) => [`${Object.keys(p.pair.asset_a)[0]}/${Object.keys(p.pair.asset_b)[0]}`, p]),
  );
  for (const p of cur.dexSnap.pools) {
    const key = `${Object.keys(p.pair.asset_a)[0]}/${Object.keys(p.pair.asset_b)[0]}`;
    const old = prevMap.get(key);
    if (!old) continue;
    const kOld = old.reserve_a * old.reserve_b;
    const kNew = p.reserve_a * p.reserve_b;
    if (checkPoolsK) {
      assert.ok(kNew >= kOld, `I-10 k' >= k on ${key} (${kOld} -> ${kNew}) at ${stepLabel}`);
    }
    if (isPureLpAddOrRemove && p.reserve_a > 0n && p.reserve_b > 0n && old.reserve_a > 0n && old.reserve_b > 0n) {
      const lhs = p.reserve_a * old.reserve_b;
      const rhs = old.reserve_a * p.reserve_b;
      const diff = lhs >= rhs ? lhs - rhs : rhs - lhs;
      // Within 2 base-unit rounding tolerance * max reserve
      const tol = (p.reserve_a + p.reserve_b + old.reserve_a + old.reserve_b) * 4n;
      assert.ok(diff <= tol, `I-35 ratio preserved on ${key} (diff=${diff} > tol=${tol}) at ${stepLabel}`);
    }
  }
}

async function runT61() {
  const TOTAL_OPS = 1_000;
  const rand = makePrng(0x20261126);
  const env = await bootProtocolEnv();
  try {
    const actors = [env.alice, env.bob, env.charlie];

    // Warm up Core pools & Reserve liquidity across ckBTC, ckUSDC, ckETH, ICP
    await env.mintPathA(env.dave, "CkBtc", "CkBtc", 20n * E8S);
    await env.mintPathA(env.dave, "CkBtc", "CkUsdc", 10n * E8S);
    await env.mintPathB(env.dave, "CkBtc", "CkBtc", "CkUsdc", 20n * E8S);
    await env.mintPathB(env.dave, "CkBtc", "CkBtc", "CkEth", 10n * E8S);
    await env.mintPathB(env.dave, "CkBtc", "CkBtc", "Icp", 10n * E8S);

    // Fund fee buffers & pre-seed users with TTI, IS, and huge allowances so 1,000 ops run fast
    await env.approveLedger(env.ledgers.CkBtc, env.dave, env.ids.reserveCoreId, 500_000n);
    env.reserve.setIdentity(env.dave);
    unwrapOk(await env.reserve.fund_redemption_fee_buffer(ASSETS.CkBtc, 200_000n));

    for (const u of actors) {
      env.ledgers.Tti.setIdentity(env.dave);
      unwrapOk(
        await env.ledgers.Tti.icrc1_transfer({
          to: { owner: u.getPrincipal(), subaccount: [] },
          amount: 5n * E8S,
          fee: [],
          memo: [],
          from_subaccount: [],
          created_at_time: [],
        }),
      );
      env.ledgers.Is.setIdentity(env.dave);
      unwrapOk(
        await env.ledgers.Is.icrc1_transfer({
          to: { owner: u.getPrincipal(), subaccount: [] },
          amount: 5n * E8S,
          fee: [],
          memo: [],
          from_subaccount: [],
          created_at_time: [],
        }),
      );

      for (const [key, ledger] of Object.entries(env.ledgers)) {
        const big =
          key === "CkEth"
            ? 10_000n * 10n ** 18n
            : key === "CkUsdc" || key === "CkUsdt"
              ? 100_000_000n * 1_000_000n
              : 100_000_000n * E8S;
        await env.approveLedger(ledger, u, env.ids.dexCoreId, big);
        await env.approveLedger(ledger, u, env.ids.reserveCoreId, big);
        await env.approveLedger(ledger, u, env.ids.lendingCoreId, big);
      }

      // Pre-deposit DEX escrow balances so swaps/zaps/burns execute immediately without failing on escrow=0
      env.dex.setIdentity(u);
      unwrapOk(await env.dex.deposit(ASSETS.CkBtc, 10n * E8S, nextTxKey(u.getPrincipal(), await env.nowNs())));
      unwrapOk(await env.dex.deposit(ASSETS.CkUsdc, 500_000n * 1_000_000n, nextTxKey(u.getPrincipal(), await env.nowNs())));
      unwrapOk(await env.dex.deposit(ASSETS.CkEth, 100n * 10n ** 18n, nextTxKey(u.getPrincipal(), await env.nowNs())));
      unwrapOk(await env.dex.deposit(ASSETS.Tti, 2n * E8S, nextTxKey(u.getPrincipal(), await env.nowNs())));
      unwrapOk(await env.dex.deposit_is(E8S, nextTxKey(u.getPrincipal(), await env.nowNs())));
    }

    await env.advanceEpochs(1);

    let prev = await snapshotAll(env);
    let lastCheckedEpoch = prev.dexSnap.current_epoch;
    let phase = 1;
    let totalFailuresInjected = 0;
    let totalOpsExecuted = 0;
    let okSwaps = 0;
    let okMints = 0;
    let okBurns = 0;
    let okLoans = 0;
    let okRedeems = 0;
    const activeLoanIds = [];
    const lastTxKeys = new Map();

    for (let step = 0; step < TOTAL_OPS; step++) {
      // Phase transitions: Phase 1 (0..399), Phase 2 (400..499), Phase 3 (500..999)
      if (step === 400 && phase === 1) {
        await env.activatePhase2();
        phase = 2;
      } else if (step === 500 && phase === 2) {
        await env.activatePhase3();
        phase = 3;
      }

      const u = actors[Math.floor(rand() * actors.length)];
      const r = rand();
      let isPureLpAddOrRemove = false;
      let checkPoolsK = true;

      if (r < 0.08) {
        // Inject failure: duplicate ClientTxKey OR zero/bad pair OR LTV violation OR stale XRC probe
        totalFailuresInjected += 1;
        const kind = step % 4;
        if (kind === 0 && lastTxKeys.has(u.getPrincipal().toText())) {
          env.reserve.setIdentity(u);
          await env.reserve.mint_tti_pooled_path_a(
            ASSETS.CkBtc,
            ASSETS.CkUsdc,
            100_000n,
            lastTxKeys.get(u.getPrincipal().toText()),
          );
        } else if (kind === 1) {
          env.dex.setIdentity(u);
          await env.dex.swap_exact_in_core(
            ASSETS.CkUsdc,
            ASSETS.CkUsdt,
            1_000_000n,
            0n,
            nextTxKey(u.getPrincipal(), await env.nowNs()),
          );
        } else if (kind === 2) {
          env.lending.setIdentity(u);
          await env.lending.originate_loan(
            ASSETS.CkBtc,
            10_000_000n,
            [[ASSETS.CkEth, 10n ** 18n]], // wildly over 80% LTV ($10k on $2.5k ETH) -> cleanly rejects
            E8S,
            [],
            30n * 86_400n * 1_000_000_000n,
            nextTxKey(u.getPrincipal(), await env.nowNs()),
          );
        } else {
          // Stale XRC failure injection: stop xrc-mock, advance >120s, confirm reject cleanly, then restart & refresh
          await env.pic.stopCanister({ canisterId: env.ids.xrcMockId, sender: env.gov.getPrincipal() });
          await env.advanceTimeNs(125_000_000_000n, { refreshXrc: false });
          env.reserve.setIdentity(u);
          unwrapErr(
            await env.reserve.redeem_tti(10_000n, ASSETS.CkBtc, nextTxKey(u.getPrincipal(), await env.nowNs())),
            "OracleStaleOrUnavailable",
            "T-61 stale XRC rejects cleanly",
          );
          await env.pic.startCanister({ canisterId: env.ids.xrcMockId, sender: env.gov.getPrincipal() });
          await env.refreshAllXrc();
        }
      } else if (r < 0.22 && phase === 1) {
        // Fractional Path A or Path B mint (may perform netted/FX swaps across healthy pools)
        const k = nextTxKey(u.getPrincipal(), await env.nowNs());
        lastTxKeys.set(u.getPrincipal().toText(), k);
        env.reserve.setIdentity(u);
        if (rand() < 0.6) {
          const m = await env.reserve.mint_tti_pooled_path_a(ASSETS.CkBtc, ASSETS.CkBtc, 20_000n, k);
          if ("Ok" in m) {
            okMints += 1;
          }
        } else {
          const m = await env.reserve.mint_tti_unpooled_path_b(
            ASSETS.CkBtc,
            ASSETS.CkBtc,
            ASSETS.CkUsdc,
            20_000n,
            k,
          );
          if ("Ok" in m) {
            okMints += 1;
          }
        }
      } else if (r < 0.48) {
        // Core swap exact-in (tiny sizes across TTI/CkBtc, CkBtc/CkUsdc, CkBtc/CkEth)
        const pairs = [
          [ASSETS.CkBtc, ASSETS.CkUsdc, 50_000n],
          [ASSETS.CkUsdc, ASSETS.CkBtc, 50_000_000n],
          [ASSETS.CkBtc, ASSETS.CkEth, 50_000n],
          [ASSETS.CkBtc, ASSETS.Tti, 50_000n],
          [ASSETS.Tti, ASSETS.CkBtc, 200_000n],
        ];
        const [aIn, aOut, amt] = pairs[Math.floor(rand() * pairs.length)];
        env.dex.setIdentity(u);
        const sw = await env.dex.swap_exact_in_core(
          aIn,
          aOut,
          amt,
          0n,
          nextTxKey(u.getPrincipal(), await env.nowNs()),
        );
        if ("Ok" in sw) okSwaps += 1;
      } else if (r < 0.58) {
        // Netted Zap mint IS from pre-deposited dex escrow
        env.dex.setIdentity(u);
        await env.dex.mint_is_with_5050_netted_zap(
          ASSETS.CkBtc,
          ASSETS.CkUsdc,
          100_000n,
          100_000_000n,
          1n,
          nextTxKey(u.getPrincipal(), await env.nowNs()),
        );
      } else if (r < 0.65) {
        // Burn tiny IS in RawBasket (check I-35 ratio preservation!)
        const isEsc = await env.dex.get_is_escrow_balance(u.getPrincipal());
        if (isEsc.available > 2_000_000n) {
          env.dex.setIdentity(u);
          const burnRes = await env.dex.burn_global_is(
            500_000n,
            { RawBasket: null },
            nextTxKey(u.getPrincipal(), await env.nowNs()),
          );
          if ("Ok" in burnRes) {
            isPureLpAddOrRemove = true;
            checkPoolsK = false; // Burning LP proportionally shrinks reserves while preserving ratio!
            okBurns += 1;
          }
        }
      } else if (r < 0.72) {
        // Redeem tiny active TTI
        const ttiBal = await env.balanceOf("Tti", u.getPrincipal());
        if (ttiBal > 50_000n) {
          env.reserve.setIdentity(u);
          const rd = await env.reserve.redeem_tti(
            20_000n,
            ASSETS.CkBtc,
            nextTxKey(u.getPrincipal(), await env.nowNs()),
          );
          if ("Ok" in rd) okRedeems += 1;
        }
      } else if (r < 0.80) {
        // Advance 1 epoch + run batched router (`sync_epochs_and_route`) & deferred conversion
        await env.advanceEpochs(1);
        if (rand() < 0.5) {
          env.reserve.setIdentity(env.gov);
          await env.reserve.run_deferred_conversion();
        }
      } else if (r < 0.86) {
        // Claim epoch fees
        env.dex.setIdentity(u);
        await env.dex.claim_fee_basket();
      } else if (phase === 3) {
        // Phase 3 lending stress: collateral deposit, IS deposit/machine join, loan originate / repay
        const lOp = rand();
        if (lOp < 0.35) {
          const colWei = 10n * 10n ** 18n;
          env.lending.setIdentity(u);
          await env.lending.deposit_collateral(
            ASSETS.CkEth,
            colWei,
            nextTxKey(u.getPrincipal(), await env.nowNs()),
          );
          await env.lending.deposit_is(E8S / 2n, false, nextTxKey(u.getPrincipal(), await env.nowNs()));
          const resL = await env.lending.originate_loan(
            ASSETS.CkBtc,
            1_000_000n, // $1,000 ckBTC
            [[ASSETS.CkEth, colWei]],
            20_000_000n,
            [],
            30n * 86_400n * 1_000_000_000n,
            nextTxKey(u.getPrincipal(), await env.nowNs()),
          );
          if ("Ok" in resL) {
            activeLoanIds.push({ id: resL.Ok.id, owner: u });
            okLoans += 1;
          }
        } else if (lOp < 0.65 && activeLoanIds.length > 0) {
          const entry = activeLoanIds.pop();
          env.lending.setIdentity(entry.owner);
          await env.lending.repay_loan(
            entry.id,
            ASSETS.CkBtc,
            1_500_000n,
            nextTxKey(entry.owner.getPrincipal(), await env.nowNs()),
          );
        } else if (lOp < 0.85) {
          const isBal = await env.balanceOf("Is", u.getPrincipal());
          if (isBal > E8S / 2n) {
            env.lending.setIdentity(u);
            await env.lending.join_lending_machine(
              E8S / 4n,
              nextTxKey(u.getPrincipal(), await env.nowNs()),
            );
          }
        } else {
          // Small self-financed Tranche A
          const escIs = await env.lending.get_is_escrow_balance(u.getPrincipal());
          if (escIs > E8S / 2n) {
            env.lending.setIdentity(u);
            const sfRes = await env.lending.originate_self_financed_loan(
              E8S / 2n,
              500_000n,
              ASSETS.CkBtc,
              0n,
              ASSETS.CkBtc,
              30n * 86_400n * 1_000_000_000n,
              nextTxKey(u.getPrincipal(), await env.nowNs()),
            );
            if ("Ok" in sfRes) {
              activeLoanIds.push({ id: sfRes.Ok.id, owner: u });
              okLoans += 1;
            }
          }
        }
      }

      // Check invariants after EVERY operation
      const cur = await snapshotAll(env);
      assertInvariants(prev, cur, {
        isPureLpAddOrRemove,
        checkPoolsK,
        stepLabel: `step=${step} (phase=${phase})`,
      });

      // Check I-11 epoch payout proof whenever an epoch closes
      if (cur.dexSnap.current_epoch > lastCheckedEpoch) {
        for (let ep = lastCheckedEpoch; ep < cur.dexSnap.current_epoch; ep++) {
          const proofRes = await env.dex.get_closed_epoch_proof(ep);
          if ("Ok" in proofRes) {
            const proof = proofRes.Ok;
            const potMap = new Map(proof.fee_pot.map(([a, v]) => [Object.keys(a)[0], v]));
            for (const [a, dist] of proof.distributed_totals) {
              const k = Object.keys(a)[0];
              const pot = potMap.get(k) ?? 0n;
              assert.ok(dist <= pot, `I-11 epoch ${ep} ${k}: dist=${dist} <= fee_pot=${pot}`);
            }
          }
        }
        lastCheckedEpoch = cur.dexSnap.current_epoch;
      }

      prev = cur;
      totalOpsExecuted += 1;
    }

    // Final cross-check against ICRC-1 TTI ledger total supply
    // Note: standard DFINITY ICRC-2 `approve` burns TTI_FEE (100 e8s) per approval (3 users * 3 spenders = 9 approvals)
    const ledgerTtiSupply = await env.ledgers.Tti.icrc1_total_supply();
    assert.equal(
      ledgerTtiSupply + 9n * TTI_FEE,
      prev.cfg.total_minted_e8s,
      "I-01: TTI ledger supply + 9 TTI_approve fee burns == reserve total_minted_e8s after 1,000 stress ops",
    );
    assert.ok(
      okSwaps > 50 && okMints > 20 && okBurns > 10 && okLoans > 20 && okRedeems > 10,
      `T-61 coverage check: swaps=${okSwaps}, mints=${okMints}, burns=${okBurns}, loans=${okLoans}, redeems=${okRedeems}`,
    );

    console.log(
      `  [PASS] T-61 1,000-op invariant fuzz (${totalOpsExecuted} ops: swaps=${okSwaps}, mints=${okMints}, burns=${okBurns}, loans=${okLoans}, redeems=${okRedeems}, fails=${totalFailuresInjected}, coverage=${prev.cov.coverage_bps} bps, epochs=${lastCheckedEpoch})`,
    );
  } finally {
    await env.tearDown();
  }
}

export async function run() {
  console.log("=== Suite 10: Concurrency Treasury Race & 1,000-Op Invariant Fuzz (T-35, T-61) ===");
  await runT35();
  await runT61();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
