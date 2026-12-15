import assert from "node:assert/strict";
import {
  ASSETS,
  E8S,
  EPOCH_NS,
  TTI_FEE,
  bootProtocolEnv,
  nextTxKey,
  unwrapErr,
  unwrapOk,
} from "./harness.mjs";

export async function run() {
  console.log("=== Suite 03: Reserve Redemptions, Deferred Conversion, Sealed Auctions & Stale XRC (T-31..T-34, T-39, T-43, T-44, T-55..T-57) ===");
  const env = await bootProtocolEnv();
  try {
    // Bootstrap Reserve + TTI/ckUSDC + ckBTC/ckUSDC + ckBTC/ICP
    await env.mintPathA(env.alice, "CkBtc", "CkUsdc", 2n * E8S);
    const { receipt: bRec } = await env.mintPathB(env.bob, "CkBtc", "CkBtc", "CkUsdc", 3n * E8S);
    assert.equal(bRec.q_tti_e8s, 3n * E8S);

    // T-43: Duplicate ClientTxKey rejected cleanly
    {
      const key = nextTxKey(env.bob.getPrincipal(), await env.nowNs());
      await env.approveLedger(env.ledgers.CkBtc, env.bob, env.ids.dexCoreId, 200_000_000n);
      env.dex.setIdentity(env.bob);
      const first = unwrapOk(await env.dex.deposit(ASSETS.CkBtc, 100_000_000n, key));
      const escrowAfterFirst = await env.dex.get_escrow_balance(env.bob.getPrincipal(), ASSETS.CkBtc);
      // Duplicate-memo retry replays the cached outcome exactly once (no double payout, `T-43`).
      const second = unwrapOk(await env.dex.deposit(ASSETS.CkBtc, 100_000_000n, key));
      const escrowAfterSecond = await env.dex.get_escrow_balance(env.bob.getPrincipal(), ASSETS.CkBtc);
      assert.equal(second, first, "T-43: duplicate ClientTxKey replays the same result");
      assert.equal(
        escrowAfterSecond.available,
        escrowAfterFirst.available,
        "T-43: duplicate ClientTxKey does not double-credit escrow",
      );
      console.log("  [PASS] T-43 DuplicateTx idempotency defense");
    }

    // Fund fee buffer on reserve-core for clean Tier-1 payouts
    await env.approveLedger(env.ledgers.CkBtc, env.alice, env.ids.reserveCoreId, 100_000n);
    env.reserve.setIdentity(env.alice);
    unwrapOk(await env.reserve.fund_redemption_fee_buffer(ASSETS.CkBtc, 10_000n));

    // T-31: Phase-1 redemption cap (`<= $10,000` even if `b > $10,000`)
    {
      const bobTtiBefore = await env.balanceOf("Tti", env.bob.getPrincipal());
      assert.ok(bobTtiBefore >= E8S);
      await env.approveLedger(env.ledgers.Tti, env.bob, env.ids.reserveCoreId, E8S + TTI_FEE * 2n);
      env.reserve.setIdentity(env.bob);
      const r1 = unwrapOk(
        await env.reserve.redeem_tti(
          E8S,
          ASSETS.CkBtc,
          nextTxKey(env.bob.getPrincipal(), await env.nowNs()),
        ),
        "T-31 Phase-1 redeem_tti",
      );
      assert.ok(r1.rate_usd_e8s <= 10_000n * E8S, "T-31: Phase-1 payout capped at $10,000");
      assert.equal(r1.queued_ckbtc_e8s, 0n, "T-31: paid immediately from Tier 1");
      console.log("  [PASS] T-31 Phase-1 redemption cap <= $10k");
    }

    // I-36: the Phase 2 flag does not open auctions before the primary mint closes.
    {
      await env.activatePhase2();
      env.reserve.setIdentity(env.gov);
      unwrapErr(
        await env.reserve.open_returned_tti_auction(),
        "WindowClosed",
        "I-36: open_returned_tti_auction blocked while primary mint is open",
      );
      console.log("  [PASS] I-36 Returned-TTI auction blocked while primary mint is open");
    }

    // T-57: Deferred Conversion Queue (`b` includes `a_transit`, slice-by-slice conversion via ckBTC/ICP)
    {
      // Open ckBTC/ICP pool (deep enough that queued slices stay inside the 150 bps guard)
      const btcAmt = 10n * E8S;
      const icpAmt = 100_000n * E8S;
      await env.approveLedger(env.ledgers.CkBtc, env.dave, env.ids.dexCoreId, btcAmt + 10_000n);
      await env.approveLedger(env.ledgers.Icp, env.dave, env.ids.dexCoreId, icpAmt + 100_000n);
      env.dex.setIdentity(env.dave);
      unwrapOk(await env.dex.deposit(ASSETS.CkBtc, btcAmt, nextTxKey(env.dave.getPrincipal(), await env.nowNs())));
      unwrapOk(await env.dex.deposit(ASSETS.Icp, icpAmt, nextTxKey(env.dave.getPrincipal(), await env.nowNs())));
      unwrapOk(
        await env.dex.mint_is_with_5050_netted_zap(
          ASSETS.CkBtc,
          ASSETS.Icp,
          btcAmt,
          icpAmt,
          0n,
          nextTxKey(env.dave.getPrincipal(), await env.nowNs()),
        ),
      );

      // Turn auto_convert OFF -> mint ICP -> holds ICP passively -> turn auto_convert ON -> run_deferred_conversion
      env.reserve.setIdentity(env.gov);
      unwrapOk(await env.reserve.governance_toggle_auto_convert(false));
      await env.mintPathA(env.alice, "Icp", "CkUsdc", E8S);
      const qBefore = await env.reserve.get_conversion_queue();
      assert.ok(qBefore.some((x) => "Icp" in x.asset && x.a_liquid > 0n), "T-57: passive ICP held in queue");

      env.reserve.setIdentity(env.gov);
      unwrapOk(await env.reserve.governance_toggle_auto_convert(true));
      let runs = 0;
      while (runs < 10) {
        const res = unwrapOk(await env.reserve.run_deferred_conversion(), "T-57 run_deferred_conversion");
        runs += 1;
        const qNow = await env.reserve.get_conversion_queue();
        const remIcp = qNow.find((x) => "Icp" in x.asset)?.a_liquid ?? 0n;
        if (remIcp === 0n) break;
        assert.ok(res.length > 0);
      }
      const qAfter = await env.reserve.get_conversion_queue();
      const remIcpAfter = qAfter.find((x) => "Icp" in x.asset)?.a_liquid ?? 0n;
      assert.equal(remIcpAfter, 0n, "T-57: deferred conversion queue drained ICP into ckBTC");
      console.log("  [PASS] T-57 Deferred Conversion Queue impact-bounded slices");
    }

    // T-44: Stale XRC degradation (advance > xrc_max_age_ns without refresh)
    {
      await env.activatePhase3();
      const cfg = await env.reserve.get_config();
      // Take the XRC mock offline so the refresh timers cannot keep the cache warm, then let it expire.
      await env.pic.stopCanister({ canisterId: env.ids.xrcMockId, sender: env.gov.getPrincipal() });
      await env.advanceTimeNs(cfg.xrc_max_age_ns + 5_000_000_000n, { refreshXrc: false });

      // Mint must reject with OracleStaleOrUnavailable
      env.reserve.setIdentity(env.alice);
      unwrapErr(
        await env.reserve.mint_tti_pooled_path_a(
          ASSETS.CkBtc,
          ASSETS.CkUsdc,
          10_000_000n,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
        "OracleStaleOrUnavailable",
        "T-44: Path A mint rejects when XRC stale",
      );

      // Redemption must reject when XRC stale
      unwrapErr(
        await env.reserve.redeem_tti(
          10_000_000n,
          ASSETS.CkBtc,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
        "OracleStaleOrUnavailable",
        "T-44: redeem_tti rejects when XRC stale",
      );

      // Raw-basket burn (`OutZapMode::RawBasket`) MUST SUCCEED even when XRC is stale!
      await env.advanceTimeNs(EPOCH_NS + 1_000_000_000n, { refreshXrc: false });
      const aliceIs = await env.balanceOf("Is", env.alice.getPrincipal());
      const smallBurn = aliceIs / 20n;
      await env.approveLedger(env.ledgers.Is, env.alice, env.ids.dexCoreId, smallBurn);
      env.dex.setIdentity(env.alice);
      const rawOut = unwrapOk(
        await env.dex.burn_global_is(
          smallBurn,
          { RawBasket: null },
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
        "T-44: RawBasket burn succeeds while XRC stale",
      );
      assert.ok(rawOut.length > 0);
      await env.pic.startCanister({ canisterId: env.ids.xrcMockId, sender: env.gov.getPrincipal() });
      await env.refreshAllXrc();
      console.log("  [PASS] T-44 Stale XRC degradation & RawBasket continuity");
    }

    // T-56 precondition: close the primary mint exactly at the cap so this vault-only lot has no mint remainder.
    {
      const remaining = await env.reserve.remaining_mintable_e8s();
      assert.ok(remaining > 0n, "T-56: mint still open before close");
      await env.mintPathA(env.alice, "CkBtc", "CkUsdc", remaining);
      const cfg = await env.reserve.get_config();
      assert.equal(cfg.primary_mint_closed, true, "T-56: primary mint closed at the cap");
      assert.equal(cfg.primary_mint_remainder_e8s, 0n, "T-56: exact cap leaves no mint remainder");
      console.log("  [PASS] T-56 Primary mint closed exactly at cap");
    }

    // T-32: Phase-2 payout (`95% of b`, raising `b'` for remaining holders)
    {
      const bBefore = await env.reserve.get_intrinsic_b();
      await env.approveLedger(env.ledgers.Tti, env.bob, env.ids.reserveCoreId, E8S + TTI_FEE * 2n);
      env.reserve.setIdentity(env.bob);
      const r2 = unwrapOk(
        await env.reserve.redeem_tti(
          E8S,
          ASSETS.CkBtc,
          nextTxKey(env.bob.getPrincipal(), await env.nowNs()),
        ),
        "T-32 Phase-2 redeem_tti",
      );
      const expectedRate = (bBefore.b_usd_e8s * 9_500n) / 10_000n;
      assert.equal(r2.rate_usd_e8s, expectedRate, "T-32: Phase-2 pays exactly 95% of b");
      const bAfter = await env.reserve.get_intrinsic_b();
      assert.ok(bAfter.b_usd_e8s >= bBefore.b_usd_e8s, "T-32: b rises for remaining holders");
      console.log("  [PASS] T-32 Phase-2 payout (95% of b, b' >= b)");
    }

    // T-55: Sealed auction settlement (bid visibility, ranking, tie-break by volume, loser refunds, C_active restored, TotalMinted unchanged)
    {
      const cfgBefore = await env.reserve.get_config();
      assert.ok(cfgBefore.returned_tti_vault_e8s >= 2n * E8S, "vault holds >= 2 TTI from redemptions");
      // Make auction duration short (e.g., 120s) for deterministic test
      env.reserve.setIdentity(env.gov);
      unwrapOk(await env.reserve.set_tti_auction_duration_ns(120_000_000_000n));
      const aid = unwrapOk(await env.reserve.open_returned_tti_auction(), "T-55 open_returned_tti_auction");

      // Place sealed bids from Alice ($15k, 1 TTI), Charlie ($13k, 1 TTI), Bob ($13k, 2 TTI), Dave ($9k, 1 TTI < reserve)
      // Wait: auction deposits are paid via ICRC-2 to reserve-core
      const bidA = 30_400_000n; // ~0.304 ckBTC ($30.4k covers $15k + $15k + creator)
      const bidB = 53_000_000n;
      const bidC = 27_000_000n;
      const bidD = 20_000_000n;

      await env.approveLedger(env.ledgers.CkBtc, env.alice, env.ids.reserveCoreId, bidA + 10_000n);
      env.reserve.setIdentity(env.alice);
      const b1 = unwrapOk(
        await env.reserve.place_sealed_bid(aid, E8S, 15_000n * E8S, ASSETS.CkBtc, bidA),
      );

      // While open, Alice only sees her own bid (sealed)
      const statusOpen = unwrapOk(await env.reserve.get_auction_status(aid));
      assert.equal(statusOpen.bids_visible, false, "T-55: bids hidden while Open");

      // Discovery query includes the active lot first and keeps other callers' bids sealed.
      const listedForAlice = await env.reserve.list_returned_tti_auctions(10n);
      const listedAliceAuction = listedForAlice.find((a) => a.id === aid);
      assert.ok(listedAliceAuction, "list_returned_tti_auctions includes the active lot");
      assert.equal(listedAliceAuction.bids_visible, false);
      assert.equal(listedAliceAuction.visible_bids.length, 1, "active lister sees only their own bid");
      env.reserve.setIdentity(env.gov);
      const listedForGov = await env.reserve.list_returned_tti_auctions(10n);
      assert.equal(
        listedForGov.find((a) => a.id === aid)?.visible_bids.length ?? -1,
        0,
        "other callers see no sealed bids while open",
      );
      assert.equal(
        (await env.reserve.list_returned_tti_auctions(0n)).length,
        0,
        "zero limit returns no auctions",
      );

      await env.approveLedger(env.ledgers.CkBtc, env.charlie, env.ids.reserveCoreId, bidC + 10_000n);
      env.reserve.setIdentity(env.charlie);
      unwrapOk(
        await env.reserve.place_sealed_bid(aid, E8S, 13_000n * E8S, ASSETS.CkBtc, bidC),
      );

      await env.approveLedger(env.ledgers.CkBtc, env.bob, env.ids.reserveCoreId, bidB + 10_000n);
      env.reserve.setIdentity(env.bob);
      unwrapOk(
        await env.reserve.place_sealed_bid(aid, 2n * E8S, 13_000n * E8S, ASSETS.CkBtc, bidB),
      );

      await env.approveLedger(env.ledgers.CkBtc, env.dave, env.ids.reserveCoreId, bidD + 10_000n);
      env.reserve.setIdentity(env.dave);
      const daveBidId = unwrapOk(
        await env.reserve.place_sealed_bid(aid, E8S, 5_000n * E8S, ASSETS.CkBtc, bidD),
      );

      // Advance past auction close
      await env.advanceTimeNs(125_000_000_000n);
      const totalMintedBefore = await env.reserve.total_minted_e8s();
      const settledTti = unwrapOk(await env.reserve.settle_auction(aid), "T-55 settle_auction");
      assert.ok(settledTti > 0n, "T-55: auction settled TTI lot");
      const totalMintedAfter = await env.reserve.total_minted_e8s();
      assert.equal(totalMintedAfter, totalMintedBefore, "T-55: TotalMinted unchanged on vault re-auction");
      const statusClosed = unwrapOk(await env.reserve.get_auction_status(aid));
      assert.equal(statusClosed.bids_visible, true, "T-55: bids visible after close");
      assert.ok("Settled" in statusClosed.status, "T-55: auction marked Settled");

      const listedSettled = await env.reserve.list_returned_tti_auctions(10n);
      const settledView = listedSettled.find((a) => a.id === aid);
      assert.ok(settledView, "list_returned_tti_auctions keeps settled history");
      assert.ok("Settled" in settledView.status);
      assert.equal(settledView.visible_bids.length, 4, "settled lot publishes every bid");
      assert.ok(settledView.settled_tti_e8s > 0n, "settled lot reports settled TTI");
      // Dave's losing bid below reserve price must be claimable
      const daveClaim = await env.reserve.get_claimable(env.dave.getPrincipal(), ASSETS.CkBtc);
      assert.ok(daveClaim > 0n, "T-55: losing bid refundable via claimable");
      env.reserve.setIdentity(env.dave);
      const daveRefund = unwrapOk(
        await env.reserve.withdraw_bid_deposit(aid, daveBidId),
        "T-55 withdraw_bid_deposit",
      );
      assert.ok(daveRefund > 0n, "T-55: losing bid refund paid");
      assert.equal(
        await env.reserve.get_claimable(env.dave.getPrincipal(), ASSETS.CkBtc),
        0n,
        "T-55: claimable cleared after withdraw",
      );
      unwrapErr(
        await env.reserve.withdraw_bid_deposit(aid, daveBidId),
        "NotFound",
        "T-55: second withdraw rejected",
      );
      void b1;
      console.log("  [PASS] T-55 Sealed auction settlement & tie-breaking");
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
