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

export async function run() {
  console.log("=== Suite 01: Clean Genesis, Minting, No-DCA & TTI Fee (T-45, T-01..T-08, T-46, T-54) ===");
  const env = await bootProtocolEnv();
  try {
    // T-45: Clean genesis
    {
      const ttiSupply = await env.ledgers.Tti.icrc1_total_supply();
      const isSupply = await env.ledgers.Is.icrc1_total_supply();
      const totalMinted = await env.reserve.total_minted_e8s();
      const livePools = await env.dex.list_live_core_is_pools();
      const loans = await env.lending.list_loans([]);
      const lendHealth = await env.lending.health();
      assert.equal(ttiSupply, 0n, "T-45: TTI supply must be 0 at genesis");
      assert.equal(isSupply, 0n, "T-45: IS supply must be 0 at genesis");
      assert.equal(totalMinted, 0n, "T-45: total_minted must be 0 at genesis");
      assert.equal(livePools.length, 0, "T-45: 0 live pools at genesis");
      assert.equal(loans.length, 0, "T-45: empty loan book at genesis");
      assert.equal(lendHealth.paused, true, "T-45: lending-core paused at genesis");
      assert.ok("Phase1Launch" in lendHealth.phase, "T-45: lending-core in Phase1Launch");

      // Phase-3 lending endpoints reject before activation
      env.lending.setIdentity(env.alice);
      const t = await env.nowNs();
      const res = await env.lending.deposit_is(1_000_000n, false, nextTxKey(env.alice.getPrincipal(), t));
      unwrapErr(res, "PhaseNotActive", "T-45: lending-core rejects before Phase 3");
      console.log("  [PASS] T-45 Clean genesis & Phase-3 gate");
    }

    // T-01: Path A pooled mint (1 TTI, $20,202.02)
    {
      const creatorBefore = await env.balanceOf("CkBtc", env.creator.getPrincipal());
      const reserveBefore = await env.balanceOf("CkBtc", env.ids.reserveCoreId);
      const { quote, receipt } = await env.mintPathA(env.alice, "CkBtc", "CkUsdc", E8S);

      assert.equal(receipt.q_tti_e8s, E8S, "T-01: 1 TTI minted");
      assert.equal(receipt.reserve_principal_usd_e8s, 10_000n * E8S, "T-01: $10,000 Reserve principal");
      assert.equal(receipt.creator_margin_usd_e8s, 202_0202_0203n, "T-01: $202.02020203 ceil creator margin");
      assert.ok(receipt.minted_is > 0n, "T-01: IS minted");

      const creatorAfter = await env.balanceOf("CkBtc", env.creator.getPrincipal());
      const reserveAfter = await env.balanceOf("CkBtc", env.ids.reserveCoreId);
      assert.equal(creatorAfter - creatorBefore, quote.creator_margin_amount, "T-01: creator received exact margin");
      assert.equal(reserveAfter - reserveBefore, quote.reserve_amount, "T-01: Reserve received $10k ckBTC");

      const pools = await env.dex.list_live_core_is_pools();
      assert.equal(pools.length, 1, "T-01: TTI/ckUSDC pool now live");
      console.log("  [PASS] T-01 Path A pooled mint");
    }

    // T-02: Path B unpooled mint (1 TTI)
    {
      const aliceTtiBefore = await env.balanceOf("Tti", env.alice.getPrincipal());
      const creatorBefore = await env.balanceOf("CkBtc", env.creator.getPrincipal());
      const { quote, receipt } = await env.mintPathB(env.alice, "CkBtc", "CkBtc", "CkUsdc", E8S);

      const aliceTtiAfter = await env.balanceOf("Tti", env.alice.getPrincipal());
      const creatorAfter = await env.balanceOf("CkBtc", env.creator.getPrincipal());
      assert.equal(aliceTtiAfter - aliceTtiBefore, E8S, "T-02: 1 TTI arrived in Alice wallet");
      assert.equal(creatorAfter - creatorBefore, quote.creator_margin_amount, "T-02: exact creator margin");
      assert.ok(receipt.minted_is > 0n, "T-02: Global IS minted");
      console.log("  [PASS] T-02 Path B unpooled mint");
    }

    // T-03 & T-08: Non-holder direct IS entry on ckETH/ICP + No LP lock after 1 epoch
    {
      const creatorBtcBefore = await env.balanceOf("CkBtc", env.creator.getPrincipal());
      const bobEthAmt = 4n * 10n ** 18n; // $10,000 ckETH @ $2,500
      const bobIcpAmt = 1000n * E8S; // $10,000 ICP @ $10
      await env.approveLedger(env.ledgers.CkEth, env.bob, env.ids.dexCoreId, bobEthAmt + 10n ** 16n);
      await env.approveLedger(env.ledgers.Icp, env.bob, env.ids.dexCoreId, bobIcpAmt + 100_000n);

      env.dex.setIdentity(env.bob);
      unwrapOk(
        await env.dex.deposit(ASSETS.CkEth, bobEthAmt, nextTxKey(env.bob.getPrincipal(), await env.nowNs())),
      );
      unwrapOk(
        await env.dex.deposit(ASSETS.Icp, bobIcpAmt, nextTxKey(env.bob.getPrincipal(), await env.nowNs())),
      );

      const bobIsBefore = await env.balanceOf("Is", env.bob.getPrincipal());
      const mintedIs = unwrapOk(
        await env.dex.mint_is_with_5050_netted_zap(
          ASSETS.CkEth,
          ASSETS.Icp,
          bobEthAmt,
          bobIcpAmt,
          0n,
          nextTxKey(env.bob.getPrincipal(), await env.nowNs()),
        ),
        "T-03 mint_is_with_5050_netted_zap",
      );
      const bobIsAfter = await env.balanceOf("Is", env.bob.getPrincipal());
      assert.equal(bobIsAfter - bobIsBefore, mintedIs, "T-03: Bob received minted IS");
      assert.ok(mintedIs > 0n, "T-03: minted IS > 0");
      const creatorBtcAfter = await env.balanceOf("CkBtc", env.creator.getPrincipal());
      assert.equal(creatorBtcAfter, creatorBtcBefore, "T-03: 0 creator TTI mint margin");

      // T-08: Same-epoch burn blocked, after 1 epoch + 1s succeeds 100%
      env.dex.setIdentity(env.bob);
      await env.approveLedger(env.ledgers.Is, env.bob, env.ids.dexCoreId, mintedIs);
      unwrapErr(
        await env.dex.burn_global_is(
          mintedIs,
          { RawBasket: null },
          nextTxKey(env.bob.getPrincipal(), await env.nowNs()),
        ),
        "CooldownActive",
        "T-08/T-20: same-epoch burn blocked",
      );

      await env.advanceEpochs(1);
      env.dex.setIdentity(env.bob);
      const out = unwrapOk(
        await env.dex.burn_global_is(
          mintedIs,
          { RawBasket: null },
          nextTxKey(env.bob.getPrincipal(), await env.nowNs()),
        ),
        "T-08 burn_global_is after 1 epoch",
      );
      assert.ok(out.length > 0, "T-08: 100% Out-Zap returned slices with no LP lock");
      console.log("  [PASS] T-03 Direct IS entry & T-08 No LP lock after 1 epoch");
    }

    // T-05 & T-06: No Reserve asset ceilings (100% ICP reserve with no ckBTC/ICP route) + No DCA across ±60% XRC swings
    {
      const icpPrice = 10n * E8S;
      const { receipt } = await env.mintPathA(env.charlie, "Icp", "CkUsdc", E8S);
      assert.equal(receipt.converted_to_ckbtc, false, "T-05: held in ICP without ckBTC/ICP route");
      assert.ok(receipt.held_in_asset_amount > 0n, "T-05: ICP held in Reserve");
      const q = await env.reserve.get_conversion_queue();
      assert.ok(q.some((x) => "Icp" in x.asset && x.a_liquid > 0n), "T-05: ICP enqueued for conversion");

      // Advance 90 days across ±60% XRC swings; ckBTC Reserve balance must stay bit-for-bit identical
      const btcReserveBefore = await env.balanceOf("CkBtc", env.ids.reserveCoreId);
      env.xrc.setIdentity(env.gov);
      await env.xrc.set_rate("BTC", "USD", 4_000_000_000_000n, 8); // -60%
      await env.advanceTimeNs(45n * 86_400n * 1_000_000_000n, { refreshXrc: true });
      await env.xrc.set_rate("BTC", "USD", 16_000_000_000_000n, 8); // +60% from base
      await env.advanceTimeNs(45n * 86_400n * 1_000_000_000n, { refreshXrc: true });
      await env.xrc.set_rate("BTC", "USD", 10_000_000_000_000n, 8); // restore $100k
      await env.refreshAllXrc();
      const btcReserveAfter = await env.balanceOf("CkBtc", env.ids.reserveCoreId);
      assert.equal(btcReserveAfter, btcReserveBefore, "T-06: No DCA - ckBTC balance bit-for-bit identical");
      console.log("  [PASS] T-05 No Reserve asset ceilings & T-06 No DCA across 90 days");
    }

    // T-07: ckBTC conversion at mint once ckBTC/ICP pool is live
    {
      // 50% of a 2×$1M zap opens this pair (~$1M per side); the rest deepens live pools.
      const btcAmt = 20n * E8S; // $2M ckBTC
      const icpAmt = 200_000n * E8S; // $2M ICP
      await env.approveLedger(env.ledgers.CkBtc, env.dave, env.ids.dexCoreId, btcAmt + 10_000n);
      await env.approveLedger(env.ledgers.Icp, env.dave, env.ids.dexCoreId, icpAmt + 100_000n);
      env.dex.setIdentity(env.dave);
      unwrapOk(
        await env.dex.deposit(ASSETS.CkBtc, btcAmt, nextTxKey(env.dave.getPrincipal(), await env.nowNs())),
      );
      unwrapOk(
        await env.dex.deposit(ASSETS.Icp, icpAmt, nextTxKey(env.dave.getPrincipal(), await env.nowNs())),
      );
      unwrapOk(
        await env.dex.mint_is_with_5050_netted_zap(
          ASSETS.CkBtc,
          ASSETS.Icp,
          btcAmt,
          icpAmt,
          0n,
          nextTxKey(env.dave.getPrincipal(), await env.nowNs()),
        ),
        "open ckBTC/ICP pool",
      );

      const btcReserveBefore = await env.balanceOf("CkBtc", env.ids.reserveCoreId);
      const creatorIcpBefore = await env.balanceOf("Icp", env.creator.getPrincipal());
      const { quote, receipt } = await env.mintPathA(env.dave, "Icp", "CkUsdc", E8S);
      const btcReserveAfter = await env.balanceOf("CkBtc", env.ids.reserveCoreId);
      const creatorIcpAfter = await env.balanceOf("Icp", env.creator.getPrincipal());

      assert.equal(receipt.converted_to_ckbtc, true, "T-07: reserve leg converted to ckBTC at mint");
      assert.equal(receipt.ckbtc_credited_e8s, 10_000_000n, "T-07: exactly $10,000 ckBTC (0.10 ckBTC)");
      assert.equal(btcReserveAfter - btcReserveBefore, 10_000_000n, "T-07: Reserve ledger received 0.10 ckBTC");
      assert.equal(
        creatorIcpAfter - creatorIcpBefore,
        quote.creator_margin_amount,
        "T-07: creator received margin in ICP",
      );
      console.log("  [PASS] T-07 ckBTC conversion at mint");
    }

    // T-46: Fractional micro-mint (0.0001 TTI)
    {
      const microTti = 10_000n; // 0.0001 TTI
      const { receipt: ra } = await env.mintPathA(env.alice, "CkBtc", "CkUsdc", microTti);
      assert.equal(ra.q_tti_e8s, microTti);
      assert.equal(ra.reserve_principal_usd_e8s, E8S, "T-46 Path A: exact $1.00 Reserve principal");
      assert.equal(ra.creator_margin_usd_e8s, 2_020_203n, "T-46 Path A: ceiling margin $0.02020203");

      const aliceTtiBefore = await env.balanceOf("Tti", env.alice.getPrincipal());
      const { receipt: rb } = await env.mintPathB(env.alice, "CkBtc", "CkBtc", "CkUsdc", microTti);
      const aliceTtiAfter = await env.balanceOf("Tti", env.alice.getPrincipal());
      assert.equal(aliceTtiAfter - aliceTtiBefore, microTti, "T-46 Path B: 0.0001 TTI in wallet");
      assert.equal(rb.reserve_principal_usd_e8s, E8S, "T-46 Path B: $1.00 Reserve principal");
      console.log("  [PASS] T-46 Fractional micro-mint");
    }

    // T-54: Fixed TTI fee (0.000001 TTI = 100 e8s on ledger transfers & internal debits; under-funded rejected)
    {
      const feeBefore = await env.balanceOf("Tti", env.creator.getPrincipal());
      // Deposit TTI into dex-core escrow & transfer between Alice and Bob
      const depAmt = 1_000_000n; // 0.01 TTI
      await env.approveLedger(env.ledgers.Tti, env.alice, env.ids.dexCoreId, depAmt + TTI_FEE * 2n);
      env.dex.setIdentity(env.alice);
      unwrapOk(
        await env.dex.deposit(ASSETS.Tti, depAmt, nextTxKey(env.alice.getPrincipal(), await env.nowNs())),
      );
      // Do an internal swap involving TTI (fixed 100 e8s TTI debit fee + AMM 30 bps)
      unwrapOk(
        await env.dex.swap_exact_in_core(
          ASSETS.Tti,
          ASSETS.CkUsdc,
          100_000n,
          1n,
          nextTxKey(env.alice.getPrincipal(), await env.nowNs()),
        ),
      );
      const feeAfter = await env.balanceOf("Tti", env.creator.getPrincipal());
      assert.ok(feeAfter > feeBefore, "T-54: creator received fixed 0.000001 TTI ledger fee");
      const stats = await env.dex.get_fee_split_stats();
      assert.ok(stats.total_tti_fixed_fees >= TTI_FEE, "T-54: internal TTI debit recorded fixed fee");

      // Under-funded TTI user rejected cleanly
      env.ledgers.Tti.setIdentity(env.charlie);
      unwrapErr(
        await env.ledgers.Tti.icrc1_transfer({
          to: { owner: env.bob.getPrincipal(), subaccount: [] },
          amount: 50n,
          fee: [TTI_FEE],
          memo: [],
          from_subaccount: [],
          created_at_time: [],
        }),
        "InsufficientFunds",
        "T-54: under-funded TTI transfer rejected cleanly",
      );
      console.log("  [PASS] T-54 Fixed TTI fee & under-funded guard");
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
