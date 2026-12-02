import assert from "node:assert/strict";
import {
  ASSETS,
  E8S,
  TTI_FEE,
  bootProtocolEnv,
  nextTxKey,
  unwrapErr,
  unwrapOk,
} from "./harness.mjs";

const CAP_E8S = 10_000n * E8S;
const MIN_MINT_E8S = 10_000n; // 0.0001 TTI
const REMAINDER_E8S = MIN_MINT_E8S / 2n; // 0.00005 TTI, below MIN_MINT

// `Grossfee = ceil(Bfee * 100 / 99)`, `Feecreator = Grossfee - Bfee`, `Bfee = $20,000 * q` (`§3.1`).
const creatorMarginUsdE8s = (qE8s) => {
  const bfee = 20_000n * qE8s;
  return (bfee * 100n + 98n) / 99n - bfee;
};

export async function run() {
  console.log(
    "=== Suite 04: Primary-Mint Close, Remainder & Cap (T-04, T-56) ===",
  );
  const env = await bootProtocolEnv();
  try {
    // Seed: 2 TTI in Bob's wallet (Path B) + 1 TTI pooled (Path A).
    const { receipt: seedB } = await env.mintPathB(env.bob, "CkBtc", "CkBtc", "CkUsdc", 2n * E8S);
    assert.equal(seedB.q_tti_e8s, 2n * E8S, "T-56 seed: Path B 2 TTI");
    await env.mintPathA(env.alice, "CkBtc", "CkUsdc", E8S);

    const seeded = 3n * E8S;
    const qBig = CAP_E8S - REMAINDER_E8S - seeded; // leaves exactly 0.00005 TTI unminted
    assert.equal(seeded + qBig + REMAINDER_E8S, CAP_E8S);

    // T-56: a mint that leaves a sub-MIN_MINT remainder closes the primary mint.
    {
      const { quote, receipt } = await env.mintPathA(env.alice, "CkBtc", "CkUsdc", qBig);
      assert.equal(receipt.q_tti_e8s, qBig, "T-56: full remainder block minted");
      assert.equal(receipt.total_minted_e8s, CAP_E8S - REMAINDER_E8S, "T-56: TotalMinted at cap - remainder");
      assert.equal(receipt.primary_mint_closed, true, "T-56: PrimaryMintClosed at close");
      assert.equal(
        receipt.creator_margin_usd_e8s,
        creatorMarginUsdE8s(qBig),
        "T-04/T-56: creator margin is the exact 1% gross ceiling",
      );
      assert.equal(quote.remaining_mintable_e8s, CAP_E8S - seeded, "T-56: quote reports the pre-mint mintable block");

      const cfg = await env.reserve.get_config();
      assert.equal(cfg.primary_mint_closed, true, "T-56: config.primary_mint_closed");
      assert.equal(cfg.primary_mint_remainder_e8s, REMAINDER_E8S, "T-56: remainder parked for the first lot");
      assert.equal(cfg.total_minted_e8s, CAP_E8S - REMAINDER_E8S);

      // Further primary mints are permanently closed.
      env.reserve.setIdentity(env.alice);
      unwrapErr(
        await env.reserve.get_mint_quote(MIN_MINT_E8S, ASSETS.CkBtc, ASSETS.Tti, ASSETS.CkUsdc),
        "WindowClosed",
        "T-04: quote rejects after close",
      );
      unwrapErr(
        await env.reserve.mint_tti_pooled_path_a(
          ASSETS.CkBtc,
          ASSETS.CkUsdc,
          MIN_MINT_E8S,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
        "WindowClosed",
        "T-04: extra primary mint rejected at cap",
      );
      console.log("  [PASS] T-56 Primary mint closes on sub-MIN_MINT remainder");
    }

    // T-56: redemption immediately switches to the Phase-2 95%-of-b rate.
    {
      const bBefore = await env.reserve.get_intrinsic_b();
      const expectedB = (bBefore.b_usd_e8s * 9_500n) / 10_000n;
      await env.approveLedger(env.ledgers.Tti, env.bob, env.ids.reserveCoreId, E8S + TTI_FEE * 2n);
      env.reserve.setIdentity(env.bob);
      const r = unwrapOk(
        await env.reserve.redeem_tti(
          E8S,
          ASSETS.CkBtc,
          nextTxKey(env.bob.getPrincipal(), await env.nowNs()),
        ),
        "T-56: redemption after primary-mint close",
      );
      assert.equal(r.rate_usd_e8s, expectedB, "T-56: closed mint pays 95% of b");
      assert.equal(r.queued_ckbtc_e8s, 0n, "T-56: paid from Tier-1 free ckBTC");
      const cfg = await env.reserve.get_config();
      assert.equal(cfg.returned_tti_vault_e8s, E8S, "T-56: redeemed TTI parked in the Returned Vault");
      console.log("  [PASS] T-56 Redemption switches to 95% of b");
    }

    // T-04/T-56: the remainder joins the first auction lot and is minted only at settlement.
    {
      await env.activatePhase2();
      env.reserve.setIdentity(env.gov);
      unwrapOk(await env.reserve.set_tti_auction_duration_ns(120_000_000_000n));

      const lot = E8S + REMAINDER_E8S; // vault 1 TTI + parked remainder
      const aid = unwrapOk(await env.reserve.open_returned_tti_auction(), "T-56 open auction");
      const statusOpen = unwrapOk(await env.reserve.get_auction_status(aid));
      assert.equal(statusOpen.lot_from_vault_e8s, E8S, "T-56: lot includes the whole returned vault");
      assert.equal(statusOpen.lot_mint_remainder_e8s, REMAINDER_E8S, "T-56: lot includes the parked remainder");
      assert.equal(statusOpen.bids_visible, false, "T-55: sealed while open");

      // Winner takes the full lot at $20,000/TTI (above the $10,000 reserve floor).
      const price = 20_000n * E8S;
      const deposit = 110_000_000n; // 1.1 ckBTC, far above 2B/0.99
      await env.approveLedger(env.ledgers.CkBtc, env.bob, env.ids.reserveCoreId, deposit + 10_000n);
      env.reserve.setIdentity(env.bob);
      unwrapOk(await env.reserve.place_sealed_bid(aid, lot, price, ASSETS.CkBtc, deposit));

      const totalMintedBeforeSettle = await env.reserve.total_minted_e8s();
      assert.equal(totalMintedBeforeSettle, CAP_E8S - REMAINDER_E8S, "T-56: remainder not minted while open");

      await env.advanceTimeNs(125_000_000_000n, { refreshXrc: false });
      env.reserve.setIdentity(env.gov);
      const winners = unwrapOk(await env.reserve.settle_auction(aid), "T-56 settle");
      assert.equal(winners, 1n, "T-56: single winner");

      const totalMintedAfter = await env.reserve.total_minted_e8s();
      assert.equal(totalMintedAfter, CAP_E8S, "T-56: TotalMinted ends exactly at 10,000 TTI");
      const cfgAfter = await env.reserve.get_config();
      assert.equal(cfgAfter.primary_mint_remainder_e8s, 0n, "T-56: remainder consumed");
      assert.equal(cfgAfter.returned_tti_vault_e8s, 0n, "T-56: vault lot settled");
      const statusClosed = unwrapOk(await env.reserve.get_auction_status(aid));
      assert.ok("Settled" in statusClosed.status, "T-56: auction marked settled");
      console.log("  [PASS] T-04/T-56 Remainder joins the first lot and closes the cap exactly");
    }

    // T-04: a later redemption of vault TTI re-auctions it without ever changing TotalMinted.
    {
      // Bob's remaining wallet TTI after the first redemption, minus the ledger fee headroom.
      const redeem2 = 99_999_000n;
      await env.approveLedger(env.ledgers.Tti, env.bob, env.ids.reserveCoreId, redeem2 + TTI_FEE * 2n);
      env.reserve.setIdentity(env.bob);
      unwrapOk(
        await env.reserve.redeem_tti(
          redeem2,
          ASSETS.CkBtc,
          nextTxKey(env.bob.getPrincipal(), await env.nowNs()),
        ),
        "T-04: second redemption",
      );
      const cfgMid = await env.reserve.get_config();
      assert.equal(cfgMid.returned_tti_vault_e8s, redeem2, "T-04: vault holds the re-auction lot");
      assert.equal(cfgMid.primary_mint_remainder_e8s, 0n, "T-04: no primary remainder remains");

      env.reserve.setIdentity(env.gov);
      const aid = unwrapOk(await env.reserve.open_returned_tti_auction(), "T-04 re-auction");
      const totalBefore = await env.reserve.total_minted_e8s();
      const cActiveBefore = (await env.reserve.get_config()).c_active_e8s;

      // Second lot settles into the healthy TTI/ckUSDC pool at just above the $10,000 floor.
      const price = 10_500n * E8S;
      const deposit = 22_000_000_000n; // 2B/0.99 headroom in ckUSDC base units
      await env.approveLedger(env.ledgers.CkUsdc, env.bob, env.ids.reserveCoreId, deposit + 100_000n);
      env.reserve.setIdentity(env.bob);
      unwrapOk(await env.reserve.place_sealed_bid(aid, redeem2, price, ASSETS.CkUsdc, deposit));

      await env.advanceTimeNs(125_000_000_000n, { refreshXrc: false });
      env.reserve.setIdentity(env.gov);
      const winners = unwrapOk(await env.reserve.settle_auction(aid), "T-04 settle re-auction");
      assert.equal(winners, 1n, "T-04: re-auction settles");

      const totalAfter = await env.reserve.total_minted_e8s();
      assert.equal(totalAfter, totalBefore, "T-04: re-auction never increments TotalMinted");
      assert.equal(totalAfter, CAP_E8S, "T-04: TotalMinted stays at 10,000");
      const cActiveAfter = (await env.reserve.get_config()).c_active_e8s;
      assert.equal(cActiveAfter, cActiveBefore + redeem2, "T-04: re-auction restores C_active");
      console.log("  [PASS] T-04 Cap, re-auction restores C_active without minting");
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