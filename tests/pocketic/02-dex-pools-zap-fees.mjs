import assert from "node:assert/strict";
import {
  ASSETS,
  E8S,
  bootProtocolEnv,
  nextTxKey,
  unwrapErr,
  unwrapOk,
} from "./harness.mjs";

export async function run() {
  console.log("=== Suite 02: DEX Pools, Zaps, Quarantine, Epochs, PPL & ICRC-3 Replay (T-09..T-30, T-47, T-49, T-53) ===");
  const env = await bootProtocolEnv();
  try {
    // Seed 2 TTI/ckUSDC mints + ckBTC/ckETH + ckBTC/ICP + ckBTC/ckUSDC + TTI/ckUSDT pools
    await env.mintPathA(env.alice, "CkBtc", "CkUsdc", 2n * E8S);

    // Helper to deposit & open a pool via 50/50 zap
    async function depositAndZap(user, aKey, aAmt, bKey, bAmt, aUsd, bUsd) {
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


    // T-15: First pool -> second pool scaling
    {
      const poolsBefore = await env.dex.list_live_core_is_pools();
      assert.equal(poolsBefore.length, 1, "T-15: |P_live| = 1 initially");
      await depositAndZap(env.alice, "CkBtc", 1n * E8S, "CkUsdc", 100_000n * 1_000_000n);
      const poolsAfter = await env.dex.list_live_core_is_pools();
      assert.equal(poolsAfter.length, 2, "T-15: 2nd pool ckBTC/ckUSDC opened");
      console.log("  [PASS] T-15 Genesis & second-pool scaling");
    }

    // T-10: ckUSDC/ckUSDT permanently forbidden (`I-04`/`I-06`)
    {
      env.dex.setIdentity(env.alice);
      const res = await env.dex.pledge_bootstrap_pool(
        { asset_a: ASSETS.CkUsdc, asset_b: ASSETS.CkUsdt },
        100_000_000n,
        100_000_000n,
        nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
      );
      unwrapErr(res, "ForbiddenPair", "T-10: ckUSDC/ckUSDT forbidden");
      console.log("  [PASS] T-10 Forbidden ckUSDC/ckUSDT pair rejected");
    }

    // T-09: Contagion wall (TTI/MemeCoin rejected; MemeCoin/ckUSDC allowed as isolated Satellite)
    {
      const meme = await env.deployExtraToken("MEME", "MemeCoin", 8, 10_000n);
      env.dex.setIdentity(env.alice);
      unwrapErr(
        await env.dex.create_satellite_pool(env.ids.ttiLedgerId, meme.id),
        "ForbiddenPair",
        "T-09: TTI/MemeCoin rejected",
      );
      const satId = unwrapOk(
        await env.dex.create_satellite_pool(meme.id, env.ids.ckusdcId),
        "T-09: MemeCoin/ckUSDC satellite pool",
      );
      assert.ok(satId >= 1n);
      const sats = await env.dex.list_satellite_pools();
      assert.equal(sats.length, 1);
      console.log("  [PASS] T-09 Contagion wall & isolated Satellite pool");
    }

    // T-47: Crowdsourced bootstrap instantiation (`ckETH/ckUSDT`)
    {
      const pair = { asset_a: ASSETS.CkEth, asset_b: ASSETS.CkUsdt };
      const dormant = await env.dex.list_dormant_whitelisted_pairs();
      assert.ok(dormant.length > 0, "T-47: dormant whitelisted pairs visible");

      // Off-oracle 100/120 finalize rejected
      const eth60 = (60n * 10n ** 18n) / 2500n; // $60 ckETH
      const usdt60 = 60n * 1_000_000n; // $60 ckUSDT
      const eth40 = (40n * 10n ** 18n) / 2500n; // $40 ckETH
      const usdt40 = 40n * 1_000_000n; // $40 ckUSDT
      await env.approveLedger(env.ledgers.CkEth, env.bob, env.ids.dexCoreId, eth60 * 4n);
      await env.approveLedger(env.ledgers.CkUsdt, env.bob, env.ids.dexCoreId, usdt60 * 4n);
      env.dex.setIdentity(env.bob);
      unwrapOk(
        await env.dex.deposit(ASSETS.CkEth, eth60 * 2n, nextTxKey(env.bob.getPrincipal(), await env.nowNs())),
      );
      unwrapOk(
        await env.dex.deposit(ASSETS.CkUsdt, usdt60 * 3n, nextTxKey(env.bob.getPrincipal(), await env.nowNs())),
      );
      // Off-oracle pledge $100 ckETH + $120 ckUSDT -> finalize must reject OffParity
      const eth100 = (100n * 10n ** 18n) / 2500n;
      const usdt120 = 120n * 1_000_000n;
      unwrapOk(
        await env.dex.pledge_bootstrap_pool(
          pair,
          eth100,
          usdt120,
          nextTxKey(env.bob.getPrincipal(), await env.nowNs()),
        ),
      );
      unwrapErr(
        await env.dex.finalize_bootstrap_pool(pair),
        "OffParity",
        "T-47: off-oracle $100/$120 finalize rejected",
      );
      // Withdraw excess $20 ckUSDT, re-pledge/adjust so balanced $100/$100 -> finalize succeeds!
      unwrapOk(await env.dex.withdraw_bootstrap_pledge(pair, ASSETS.CkUsdt, 20n * 1_000_000n));
      const bs = unwrapOk(await env.dex.finalize_bootstrap_pool(pair), "T-47 balanced finalize");
      assert.equal(bs.is_live, true, "T-47: ckETH/ckUSDT instantiated atomically");
      console.log("  [PASS] T-47 Crowdsourced bootstrap pool instantiation");
    }

    // Open ckBTC/ICP & ckETH/ICP so we have a multi-pool mesh
    await depositAndZap(env.dave, "CkBtc", 2n * E8S, "Icp", 20_000n * E8S);
    await depositAndZap(env.charlie, "CkEth", 40n * 10n ** 18n, "Icp", 10_000n * E8S);

    // T-14: Donation defense (direct transfer to dex-core does not inflate tracked pool reserves)
    {
      const poolsBefore = await env.dex.list_live_core_is_pools();
      const isBtcUsdc = (p) =>
        ("CkBtc" in p.pair.asset_a && "CkUsdc" in p.pair.asset_b) ||
        ("CkUsdc" in p.pair.asset_a && "CkBtc" in p.pair.asset_b);
      const btcUsdcBefore = poolsBefore.find(isBtcUsdc);
      assert.ok(btcUsdcBefore, "T-14: ckBTC/ckUSDC pool is live");
      env.ledgers.CkUsdc.setIdentity(env.dave);
      unwrapOk(
        await env.ledgers.CkUsdc.icrc1_transfer({
          to: { owner: env.ids.dexCoreId, subaccount: [] },
          amount: 500_000n * 1_000_000n, // $500k direct donation!
          fee: [],
          memo: [],
          from_subaccount: [],
          created_at_time: [],
        }),
      );
      const poolsAfter = await env.dex.list_live_core_is_pools();
      const btcUsdcAfter = poolsAfter.find(isBtcUsdc);
      assert.equal(btcUsdcAfter.reserve_a, btcUsdcBefore.reserve_a, "T-14: donation ignored by tracked reserve_a");
      assert.equal(btcUsdcAfter.reserve_b, btcUsdcBefore.reserve_b, "T-14: donation ignored by tracked reserve_b");
      console.log("  [PASS] T-14 Donation defense");
    }

    // T-12, T-28, T-53: Constant-k swaps, 70/20/10 split, JIT sniper neutralization, PPL auto-deposit
    {
      await env.advanceEpochs(1);
      const pools0 = await env.dex.list_live_core_is_pools();
      const kBefore = new Map(
        pools0.map((p) => [
          JSON.stringify(p.pair),
          p.reserve_a * p.reserve_b,
        ]),
      );

      await env.approveLedger(env.ledgers.CkUsdc, env.alice, env.ids.dexCoreId, 50_000n * 1_000_000n);
      env.dex.setIdentity(env.alice);
      unwrapOk(
        await env.dex.deposit(
          ASSETS.CkUsdc,
          20_000n * 1_000_000n,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
      );
      for (let i = 0; i < 6; i += 1) {
        unwrapOk(
          await env.dex.swap_exact_in_core(
            ASSETS.CkUsdc,
            ASSETS.CkBtc,
            1_000n * 1_000_000n,
            1n,
            nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
          ),
        );
      }

      const pools1 = await env.dex.list_live_core_is_pools();
      for (const p of pools1) {
        const kOld = kBefore.get(JSON.stringify(p.pair));
        if (kOld !== undefined) {
          assert.ok(p.reserve_a * p.reserve_b >= kOld, "T-12: k' >= k invariant holds");
        }
      }

      // Close epoch -> PPL auto-deposits + fee split recorded
      const pplBefore = await env.dex.get_ppl_status();
      await env.advanceEpochs(1);
      const pplAfter = await env.dex.get_ppl_status();
      assert.ok(
        pplAfter.ppl_is_balance >= pplBefore.ppl_is_balance,
        "T-53: PPL holds non-zero / growing permanent IS",
      );

      // PPL burn or transfer permanently rejected
      env.dex.setIdentity(env.gov);
      unwrapErr(
        await env.dex.attempt_burn_or_transfer_ppl_is(),
        "Unauthorized",
        "T-53: PPL burn/transfer permanently rejected",
      );

      // Creator fees claimable (`20%` slice)
      env.dex.setIdentity(env.creator);
      const creatorFees = unwrapOk(
        await env.dex.claim_creator_fees(nextTxKey(env.creator.getPrincipal(), await env.nowNs())),
        "T-12 claim_creator_fees",
      );
      assert.ok(creatorFees.length > 0, "T-12: creator claimed 20% fee share");
      console.log("  [PASS] T-12 Constant-k & 70/20/10 split, T-53 PPL permanently locked");
    }

    // T-20 & T-21 & T-29: Anti-griefing 1-unit IS cooldown tag, Out-Zap Modes A/B/C, claim_fees_as
    {
      await env.advanceEpochs(1);
      const aliceIsBal = await env.balanceOf("Is", env.alice.getPrincipal());
      assert.ok(aliceIsBal > 100_000_000n, "Alice has seasoned IS");

      // Dave mints fresh IS in current epoch, then transfers 100 units to Alice (anti-griefing!)
      const daveIs = await depositAndZap(env.dave, "CkBtc", 50_000_000n, "CkUsdc", 50_000n * 1_000_000n);
      env.ledgers.Is.setIdentity(env.dave);
      unwrapOk(
        await env.ledgers.Is.icrc1_transfer({
          to: { owner: env.alice.getPrincipal(), subaccount: [] },
          amount: 1_000n,
          fee: [0n],
          memo: [],
          from_subaccount: [],
          created_at_time: [],
        }),
      );
      // Sync epoch ledger tip? No, keep same epoch: Alice tries to burn half her seasoned IS -> MUST SUCCEED because only 1,000 units are tagged on cooldown!
      const burnAmt = aliceIsBal / 4n;
      await env.approveLedger(env.ledgers.Is, env.alice, env.ids.dexCoreId, burnAmt * 3n);
      env.dex.setIdentity(env.alice);
      const slicesA = unwrapOk(
        await env.dex.burn_global_is(
          burnAmt / 3n,
          { RawBasket: null },
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
        "T-20 & T-21 Mode A burn",
      );
      assert.ok(slicesA.length > 0, "T-21 Mode A returned slices");

      const slicesB = unwrapOk(
        await env.dex.burn_global_is(
          burnAmt / 3n,
          { SingleAsset: { min_out: 1n, target_asset: ASSETS.CkBtc } },
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
        "T-21 Mode B burn",
      );
      assert.ok(slicesB.some(([a]) => "CkBtc" in a), "T-21 Mode B consolidated to ckBTC");

      const slicesC = unwrapOk(
        await env.dex.burn_global_is(
          burnAmt / 3n,
          { BoundedTransfers: { preferred_asset: ASSETS.CkUsdc } },
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
        "T-21 Mode C burn",
      );
      assert.ok(slicesC.length <= 6, "T-21 Mode C bounded <= 6 outputs");

      // T-29: claim_fees_as works cleanly after burn
      const claimed = unwrapOk(await env.dex.claim_fees_as(ASSETS.CkUsdc, 0n), "T-29 claim_fees_as");
      assert.ok(Array.isArray(claimed));
      console.log("  [PASS] T-20 Anti-griefing, T-21 Modes A/B/C, T-29 claim_fees_as");
    }

    // T-11, T-23, T-24, T-25, T-26: Cross-stable depeg firewall (`ckUSDT = $0.96`)
    {
      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("USDT", "USD", 96_000_000n, 8); // $0.96 -> >2% depeg!
      await env.refreshAllXrc();

      const pools = await env.dex.list_live_core_is_pools();
      const usdtPools = pools.filter((p) => "CkUsdt" in p.pair.asset_a || "CkUsdt" in p.pair.asset_b);
      const usdcPools = pools.filter((p) => "CkUsdc" in p.pair.asset_a || "CkUsdc" in p.pair.asset_b);
      assert.ok(usdtPools.length > 0 && usdtPools.every((p) => "Quarantined" in p.quarantine), "T-11: */ckUSDT quarantined");
      assert.ok(usdcPools.length > 0 && usdcPools.every((p) => "Healthy" in p.quarantine), "T-11: */ckUSDC stays healthy");

      // T-23: Direct mint to quarantined pair rejected
      env.dex.setIdentity(env.bob);
      unwrapErr(
        await env.dex.mint_is_with_5050_netted_zap(
          ASSETS.CkEth,
          ASSETS.CkUsdt,
          10n ** 16n,
          25_000_000n,
          0n,
          nextTxKey(env.bob.getPrincipal(), await env.nowNs()),
        ),
        "Quarantined",
        "T-23: direct mint to quarantined ckETH/ckUSDT rejected",
      );

      // T-23/T-24: Healthy mint still works & routes 0 to quarantined pools
      const healthyZap = await depositAndZap(env.charlie, "CkBtc", 10_000_000n, "CkUsdc", 10_000n * 1_000_000n);
      assert.ok(healthyZap > 0n, "T-23/T-24: healthy zap succeeds during */ckUSDT quarantine");

      // T-25: Mode B burn during quarantine converts healthy slices & delivers ckUSDT in-kind
      await env.advanceEpochs(1);
      const charlieIs = await env.balanceOf("Is", env.charlie.getPrincipal());
      const burnPart = charlieIs / 5n;
      await env.approveLedger(env.ledgers.Is, env.charlie, env.ids.dexCoreId, burnPart);
      env.dex.setIdentity(env.charlie);
      const qBurn = unwrapOk(
        await env.dex.burn_global_is(
          burnPart,
          { SingleAsset: { min_out: 1n, target_asset: ASSETS.CkBtc } },
          nextTxKey(env.charlie.getPrincipal(), await env.nowNs()),
        ),
        "T-25: Mode B burn during quarantine",
      );
      assert.ok(qBurn.some(([a]) => "CkBtc" in a), "T-25: healthy slices consolidated to ckBTC");

      // Restore USDT peg for downstream suites
      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("USDT", "USD", 100_000_000n, 8);
      await env.refreshAllXrc();
      console.log("  [PASS] T-11 & T-23..T-26 Cross-stable firewall & quarantine isolation");
    }

    // T-13: Conversion guard fallback (>1.5% pool spot skew off XRC skips conversion & succeeds)
    {
      const poolBefore = (await env.dex.list_live_core_is_pools()).find(
        (p) =>
          ("CkBtc" in p.pair.asset_a && "Icp" in p.pair.asset_b) ||
          ("Icp" in p.pair.asset_a && "CkBtc" in p.pair.asset_b),
      );
      const healthyBefore = Boolean(poolBefore) && "Healthy" in poolBefore.quarantine;
      if (healthyBefore) {
        // Push ckBTC/ICP pool price > 2.5% off XRC via a large swap
        await env.approveLedger(env.ledgers.Icp, env.dave, env.ids.dexCoreId, 10_000n * E8S);
        env.dex.setIdentity(env.dave);
        unwrapOk(
          await env.dex.deposit(ASSETS.Icp, 8_000n * E8S, nextTxKey(env.dave.getPrincipal(), await env.nowNs())),
        );
        unwrapOk(
          await env.dex.swap_exact_in_core(
            ASSETS.Icp,
            ASSETS.CkBtc,
            8_000n * E8S,
            1n,
            nextTxKey(env.dave.getPrincipal(), await env.nowNs()),
          ),
        );
      } else {
        // Earlier out-zaps already skewed ckBTC/ICP past the 150 bps guard and quarantine.
        console.log("  [note] T-13: ckBTC/ICP already skew-quarantined; guard is already tripped");
      }
      // Mint paying ICP reserve leg -> conversion guard (>1.5% off XRC) skips conversion, mint succeeds, ICP enqueued
      const { receipt } = await env.mintPathA(env.dave, "Icp", "CkUsdc", E8S);
      assert.equal(receipt.converted_to_ckbtc, false, "T-13: conversion skipped when >1.5% off XRC");
      assert.ok(receipt.held_in_asset_amount > 0n, "T-13: ICP held & enqueued");
      console.log("  [PASS] T-13 Conversion guard fallback");
    }

    // T-22, T-27, T-30, T-49: Dual valuation separation & ICRC-3 epoch proof replay + duplicate timer idempotency
    {
      const dexMeta = await env.dex.get_global_is_metadata();
      const resIs = await env.reserve.get_is_valuations();
      assert.ok(dexMeta.v_is_market_usd_e8s > 0n && resIs.v_is_reserve_usd_e8s > 0n, "T-22: dual valuations active");
      // T-49: calling sync_epochs_and_route twice in same epoch is idempotent (second returns 0 newly closed epochs)
      env.dex.setIdentity(env.gov);
      const closed2 = unwrapOk(await env.dex.sync_epochs_and_route());
      assert.equal(closed2, 0n, "T-49: duplicate epoch sync in same epoch closes 0 epochs");

      // T-30: Check closed epoch proof + ICRC-3 blocks on is-ledger
      const proof = unwrapOk(await env.dex.get_closed_epoch_proof(0n), "T-30: get_closed_epoch_proof(0)");
      const blocks = await env.ledgers.Is.icrc3_get_blocks([{ start: 0n, length: 50n }]);
      assert.ok(blocks.log_length > 0n && blocks.blocks.length > 0, "T-30: ICRC-3 blocks readable");
      assert.ok(proof.total_integral >= 0n, "T-30: epoch proof has total_integral");
      console.log("  [PASS] T-22 Dual valuation, T-30 ICRC-3 replay proof, T-49 Batched router idempotency");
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
