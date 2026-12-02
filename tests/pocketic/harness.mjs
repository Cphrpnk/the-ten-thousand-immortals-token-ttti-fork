import assert from "node:assert/strict";
import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PocketIc, PocketIcServer, createIdentity } from "@dfinity/pic";
import { IDL } from "@icp-sdk/core/candid";
import { Principal } from "@icp-sdk/core/principal";
import {
  dexCoreIdl,
  dexCoreInitIdl,
  icrcLedgerIdl,
  icrcLedgerInitIdl,
  lendingCoreIdl,
  lendingCoreInitIdl,
  reserveCoreIdl,
  reserveCoreInitIdl,
  xrcMockIdl,
  xrcMockInitIdl,
} from "./idl.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const artifactsDir = join(root, ".icp/cache/artifacts");

export const DEFAULT_POCKET_IC_BINS = [
  process.env.POCKET_IC_BIN,
  "/home/enoch/.local/share/icp-cli/pkg/network-launcher/v16.1.0-2026-11-13-03-18/pocket-ic",
  "/home/enoch/.cache/dfinity/versions/0.32.0/pocket-ic",
].filter(Boolean);

export const EPOCH_NS = 900_000_000_000n; // 15 minutes
export const E8S = 100_000_000n;
export const TTI_FEE = 100n;
export const CKBTC_FEE = 10n;
export const CKETH_FEE = 2_000_000_000_000n;
export const CKUSDC_FEE = 10_000n;
export const CKUSDT_FEE = 10_000n;
export const ICP_FEE = 10_000n;

export const ASSETS = {
  CkBtc: { CkBtc: null },
  CkEth: { CkEth: null },
  CkUsdc: { CkUsdc: null },
  CkUsdt: { CkUsdt: null },
  Icp: { Icp: null },
  Tti: { Tti: null },
};

export const PHASES = {
  Phase1Launch: { Phase1Launch: null },
  Phase2Auctions: { Phase2Auctions: null },
  Phase3Credit: { Phase3Credit: null },
  Phase4YieldAssets: { Phase4YieldAssets: null },
  PhaseEMachines: { PhaseEMachines: null },
};

let txNonceCounter = 1n;
export function nextTxKey(callerPrincipal, nowNs) {
  txNonceCounter += 1n;
  return {
    caller: callerPrincipal,
    client_nonce: txNonceCounter,
    client_created_at_ns: BigInt(nowNs),
  };
}

export function unwrapOk(res, label = "expected Ok") {
  if (res && typeof res === "object" && "Ok" in res) {
    return res.Ok;
  }
  assert.fail(`${label}, got Err: ${JSON.stringify(res, (_, v) => (typeof v === "bigint" ? v.toString() : v))}`);
}

export function unwrapErr(res, expectedVariant = null, label = "expected Err") {
  if (res && typeof res === "object" && "Err" in res) {
    if (expectedVariant) {
      assert.ok(
        expectedVariant in res.Err,
        `${label} (${expectedVariant}), got Err: ${JSON.stringify(res.Err, (_, v) => (typeof v === "bigint" ? v.toString() : v))}`,
      );
    }
    return res.Err;
  }
  assert.fail(`${label}, got Ok: ${JSON.stringify(res, (_, v) => (typeof v === "bigint" ? v.toString() : v))}`);
}

function readArtifact(name) {
  const p = join(artifactsDir, name);
  if (!existsSync(p)) {
    throw new Error(`Missing cached wasm artifact: ${p}. Run \`icp build\` first.`);
  }
  return new Uint8Array(readFileSync(p));
}

export async function bootProtocolEnv({ startAtMs = 1_700_000_000_000 } = {}) {
  const bin = DEFAULT_POCKET_IC_BINS.find((b) => existsSync(b));
  if (!bin) {
    throw new Error("Could not find pocket-ic binary in expected locations.");
  }
  process.env.POCKET_IC_BIN = bin;
  const stalePortFile = join(tmpdir(), `pocket_ic_${process.ppid}.port`);
  try {
    if (existsSync(stalePortFile)) unlinkSync(stalePortFile);
  } catch {}

  const server = await PocketIcServer.start({ showRuntimeLogs: false });
  const pic = await PocketIc.create(server.getUrl());
  await pic.setTime(startAtMs);

  const gov = createIdentity("tti-governance");
  const creator = createIdentity("tti-creator-fee");
  const alice = createIdentity("tti-alice");
  const bob = createIdentity("tti-bob");
  const charlie = createIdentity("tti-charlie");
  const guarantor = createIdentity("tti-guarantor");
  const dave = createIdentity("tti-dave");

  const users = [alice, bob, charlie, guarantor, dave];

  // 1. Pre-create all canister IDs so circular minting_account / references resolve cleanly
  const xrcMockId = await pic.createCanister({ sender: gov.getPrincipal() });
  const ttiLedgerId = await pic.createCanister({ sender: gov.getPrincipal() });
  const isLedgerId = await pic.createCanister({ sender: gov.getPrincipal() });
  const ckbtcId = await pic.createCanister({ sender: gov.getPrincipal() });
  const ckethId = await pic.createCanister({ sender: gov.getPrincipal() });
  const ckusdcId = await pic.createCanister({ sender: gov.getPrincipal() });
  const ckusdtId = await pic.createCanister({ sender: gov.getPrincipal() });
  const icpId = await pic.createCanister({ sender: gov.getPrincipal() });
  const dexCoreId = await pic.createCanister({ sender: gov.getPrincipal() });
  const reserveCoreId = await pic.createCanister({ sender: gov.getPrincipal() });
  const lendingCoreId = await pic.createCanister({ sender: gov.getPrincipal() });

  const allIds = [
    xrcMockId,
    ttiLedgerId,
    isLedgerId,
    ckbtcId,
    ckethId,
    ckusdcId,
    ckusdtId,
    icpId,
    dexCoreId,
    reserveCoreId,
    lendingCoreId,
  ];
  for (const id of allIds) {
    await pic.addCycles(id, 50_000_000_000_000);
  }

  // 2. Install xrc-mock
  await pic.installCode({
    canisterId: xrcMockId,
    wasm: readArtifact("xrc-mock"),
    arg: IDL.encode(xrcMockInitIdl(), [[]]),
    sender: gov.getPrincipal(),
  });
  const xrc = pic.createActor(xrcMockIdl, xrcMockId);
  xrc.setIdentity(gov);
  await xrc.set_rate("BTC", "USD", 10_000_000_000_000n, 8); // $100,000
  await xrc.set_rate("ETH", "USD", 250_000_000_000n, 8); // $2,500
  await xrc.set_rate("ICP", "USD", 1_000_000_000n, 8); // $10
  await xrc.set_rate("USDC", "USD", 100_000_000n, 8); // $1
  await xrc.set_rate("USDT", "USD", 100_000_000n, 8); // $1

  // Helper to install an ICRC-1/2 ledger
  const ledgerInitArg = ({
    name,
    symbol,
    decimals,
    fee,
    mintingOwner,
    feeCollector = null,
    initialBalances = [],
  }) => {
    const arg = {
      Init: {
        decimals: [decimals],
        token_symbol: symbol,
        transfer_fee: fee,
        metadata: [],
        minting_account: { owner: mintingOwner, subaccount: [] },
        initial_balances: initialBalances.map(([owner, amt]) => [
          { owner, subaccount: [] },
          amt,
        ]),
        fee_collector_account: feeCollector ? [{ owner: feeCollector, subaccount: [] }] : [],
        archive_options: {
          num_blocks_to_archive: 1000n,
          max_transactions_per_response: [1000n],
          trigger_threshold: 2000n,
          more_controller_ids: [],
          max_message_size_bytes: [2_097_152n],
          cycles_for_archive_creation: [10_000_000_000_000n],
          node_max_memory_size_bytes: [3_221_225_472n],
          controller_id: gov.getPrincipal(),
        },
        max_memo_length: [32],
        token_name: name,
        feature_flags: [{ icrc2: true }],
        index_principal: [],
      },
    };
    return IDL.encode(icrcLedgerInitIdl(), [arg]);
  };

  // TTI ledger (`T-45` clean genesis: NO initial_balances, minter = reserve-core)
  await pic.installCode({
    canisterId: ttiLedgerId,
    wasm: readArtifact("tti-ledger"),
    arg: ledgerInitArg({
      name: "Ten Thousand Immortals",
      symbol: "TTI",
      decimals: 8,
      fee: TTI_FEE,
      mintingOwner: reserveCoreId,
      feeCollector: creator.getPrincipal(),
      initialBalances: [],
    }),
    sender: gov.getPrincipal(),
  });

  // IS ledger (NO initial balances, minter = dex-core, fee = 0)
  await pic.installCode({
    canisterId: isLedgerId,
    wasm: readArtifact("is-ledger"),
    arg: ledgerInitArg({
      name: "Immortal Soul",
      symbol: "IS",
      decimals: 8,
      fee: 0n,
      mintingOwner: dexCoreId,
      initialBalances: [],
    }),
    sender: gov.getPrincipal(),
  });

  // Seed mock non-TTI ledgers generously for users + gov
  const seedFor = (amt) => [
    [gov.getPrincipal(), amt],
    ...users.map((u) => [u.getPrincipal(), amt]),
  ];
  await pic.installCode({
    canisterId: ckbtcId,
    wasm: readArtifact("ckbtc-ledger"),
    arg: ledgerInitArg({
      name: "ckBTC Mock",
      symbol: "ckBTC",
      decimals: 8,
      fee: CKBTC_FEE,
      mintingOwner: gov.getPrincipal(),
      initialBalances: seedFor(10_000_000_000_000n), // 100,000 ckBTC each
    }),
    sender: gov.getPrincipal(),
  });
  await pic.installCode({
    canisterId: ckethId,
    wasm: readArtifact("cketh-ledger"),
    arg: ledgerInitArg({
      name: "ckETH Mock",
      symbol: "ckETH",
      decimals: 18,
      fee: CKETH_FEE,
      mintingOwner: gov.getPrincipal(),
      initialBalances: seedFor(100_000n * 10n ** 18n),
    }),
    sender: gov.getPrincipal(),
  });
  await pic.installCode({
    canisterId: ckusdcId,
    wasm: readArtifact("ckusdc-ledger"),
    arg: ledgerInitArg({
      name: "ckUSDC Mock",
      symbol: "ckUSDC",
      decimals: 6,
      fee: CKUSDC_FEE,
      mintingOwner: gov.getPrincipal(),
      initialBalances: seedFor(500_000_000n * 1_000_000n),
    }),
    sender: gov.getPrincipal(),
  });
  await pic.installCode({
    canisterId: ckusdtId,
    wasm: readArtifact("ckusdt-ledger"),
    arg: ledgerInitArg({
      name: "ckUSDT Mock",
      symbol: "ckUSDT",
      decimals: 6,
      fee: CKUSDT_FEE,
      mintingOwner: gov.getPrincipal(),
      initialBalances: seedFor(500_000_000n * 1_000_000n),
    }),
    sender: gov.getPrincipal(),
  });
  await pic.installCode({
    canisterId: icpId,
    wasm: readArtifact("icp-ledger"),
    arg: ledgerInitArg({
      name: "ICP Mock",
      symbol: "ICP",
      decimals: 8,
      fee: ICP_FEE,
      mintingOwner: gov.getPrincipal(),
      initialBalances: seedFor(50_000_000n * E8S),
    }),
    sender: gov.getPrincipal(),
  });

  const coreAssets = [
    { asset: ASSETS.CkBtc, ledger: ckbtcId, decimals: 8, transfer_fee: CKBTC_FEE, enabled: true },
    { asset: ASSETS.CkEth, ledger: ckethId, decimals: 18, transfer_fee: CKETH_FEE, enabled: true },
    { asset: ASSETS.CkUsdc, ledger: ckusdcId, decimals: 6, transfer_fee: CKUSDC_FEE, enabled: true },
    { asset: ASSETS.CkUsdt, ledger: ckusdtId, decimals: 6, transfer_fee: CKUSDT_FEE, enabled: true },
    { asset: ASSETS.Icp, ledger: icpId, decimals: 8, transfer_fee: ICP_FEE, enabled: true },
  ];

  // 3. Install dex-core, reserve-core, lending-core
  await pic.installCode({
    canisterId: dexCoreId,
    wasm: readArtifact("dex-core"),
    arg: IDL.encode(dexCoreInitIdl(), [
      {
        tti_ledger: ttiLedgerId,
        is_ledger: isLedgerId,
        core_assets: [coreAssets],
        xrc_canister: xrcMockId,
        reserve_core: [reserveCoreId],
        governance: gov.getPrincipal(),
        creator_fee_account: [creator.getPrincipal()],
      },
    ]),
    sender: gov.getPrincipal(),
  });

  await pic.installCode({
    canisterId: reserveCoreId,
    wasm: readArtifact("reserve-core"),
    arg: IDL.encode(reserveCoreInitIdl(), [
      {
        tti_ledger: ttiLedgerId,
        is_ledger: isLedgerId,
        core_assets: [coreAssets],
        xrc_canister: xrcMockId,
        dex_core: dexCoreId,
        governance: gov.getPrincipal(),
        creator_fee_account: creator.getPrincipal(),
      },
    ]),
    sender: gov.getPrincipal(),
  });

  await pic.installCode({
    canisterId: lendingCoreId,
    wasm: readArtifact("lending-core"),
    arg: IDL.encode(lendingCoreInitIdl(), [
      {
        governance: gov.getPrincipal(),
        reserve_core: reserveCoreId,
        dex_core: dexCoreId,
      },
    ]),
    sender: gov.getPrincipal(),
  });

  const dex = pic.createActor(dexCoreIdl, dexCoreId);
  const reserve = pic.createActor(reserveCoreIdl, reserveCoreId);
  const lending = pic.createActor(lendingCoreIdl, lendingCoreId);

  const ledgers = {
    Tti: pic.createActor(icrcLedgerIdl, ttiLedgerId),
    Is: pic.createActor(icrcLedgerIdl, isLedgerId),
    CkBtc: pic.createActor(icrcLedgerIdl, ckbtcId),
    CkEth: pic.createActor(icrcLedgerIdl, ckethId),
    CkUsdc: pic.createActor(icrcLedgerIdl, ckusdcId),
    CkUsdt: pic.createActor(icrcLedgerIdl, ckusdtId),
    Icp: pic.createActor(icrcLedgerIdl, icpId),
  };
  const ledgerIds = {
    Tti: ttiLedgerId,
    Is: isLedgerId,
    CkBtc: ckbtcId,
    CkEth: ckethId,
    CkUsdc: ckusdcId,
    CkUsdt: ckusdtId,
    Icp: icpId,
  };

  // Wire lending-core address into dex-core & reserve-core
  dex.setIdentity(gov);
  reserve.setIdentity(gov);
  unwrapOk(await dex.set_lending_core(lendingCoreId));
  unwrapOk(await reserve.set_lending_core(lendingCoreId));
  unwrapOk(await dex.refresh_xrc_now());
  unwrapOk(await reserve.refresh_valuation());

  async function nowNs() {
    return BigInt(await pic.getTime()) * 1_000_000n;
  }

  async function refreshAllXrc() {
    dex.setIdentity(gov);
    reserve.setIdentity(gov);
    // Re-push current timestamps to xrc-mock? Actually xrc-mock sets timestamp = time() dynamically on query!
    unwrapOk(await dex.refresh_xrc_now());
    unwrapOk(await reserve.refresh_valuation());
  }

  async function advanceTimeNs(ns, { refreshXrc = true } = {}) {
    await pic.advanceTime(Number(ns / 1_000_000n));
    await pic.tick(2);
    if (refreshXrc) {
      await refreshAllXrc();
    }
  }

  async function advanceEpochs(count = 1, { syncDex = true } = {}) {
    await advanceTimeNs(BigInt(count) * EPOCH_NS + 1_000_000_000n, { refreshXrc: true });
    if (syncDex) {
      dex.setIdentity(gov);
      unwrapOk(await dex.sync_epochs_and_route());
    }
  }

  async function approveLedger(ledgerActor, userIdentity, spenderPrincipal, amount) {
    ledgerActor.setIdentity(userIdentity);
    const fee = await ledgerActor.icrc1_fee();
    const res = await ledgerActor.icrc2_approve({
      spender: { owner: spenderPrincipal, subaccount: [] },
      amount: BigInt(amount) + fee,
      fee: [],
      memo: [],
      from_subaccount: [],
      created_at_time: [],
      expected_allowance: [],
      expires_at: [],
    });
    return unwrapOk(res, "icrc2_approve");
  }

  async function balanceOf(ledgerKey, ownerPrincipal, subaccount = null) {
    const l = ledgers[ledgerKey];
    return await l.icrc1_balance_of({
      owner: ownerPrincipal,
      subaccount: subaccount ? [subaccount] : [],
    });
  }

  async function activatePhase2() {
    dex.setIdentity(gov);
    reserve.setIdentity(gov);
    unwrapOk(await dex.set_phase(PHASES.Phase2Auctions));
    unwrapOk(await reserve.set_phase(PHASES.Phase2Auctions));
  }

  async function activatePhase3() {
    dex.setIdentity(gov);
    reserve.setIdentity(gov);
    lending.setIdentity(gov);
    unwrapOk(await dex.set_phase(PHASES.Phase3Credit));
    unwrapOk(await dex.set_lending_enabled(true));
    unwrapOk(await reserve.set_phase(PHASES.Phase3Credit));
    unwrapOk(await reserve.set_lending_enabled(true));
    unwrapOk(await lending.set_phase(PHASES.Phase3Credit));
    unwrapOk(await lending.set_paused(false));
    // lending-core is a registered exposure "machine" (I-21/D-16); the reserve rejects locks otherwise.
    unwrapOk(
      await reserve.register_machine(lendingCoreId, "lending-core", 6_500n),
      "activatePhase3 register lending machine",
    );
  }

  async function mintPathA(userIdentity, reserveAssetKey, counterAssetKey, qTtiE8s) {
    const resAsset = ASSETS[reserveAssetKey];
    const cntAsset = ASSETS[counterAssetKey];
    reserve.setIdentity(userIdentity);
    const quote = unwrapOk(
      await reserve.get_mint_quote(qTtiE8s, resAsset, ASSETS.Tti, cntAsset),
      "get_mint_quote Path A",
    );
    const totalResNeed =
      quote.reserve_amount + quote.creator_margin_amount + quote.max_conversion_slippage_amount;
    const extraResFee = ledgers[reserveAssetKey] ? await ledgers[reserveAssetKey].icrc1_fee() : 0n;
    const counterNeed =
      "Tti" in quote.liquidity_pair.asset_a
        ? quote.liquidity_amount_b
        : quote.liquidity_amount_a;
    if (reserveAssetKey === counterAssetKey) {
      await approveLedger(
        ledgers[reserveAssetKey],
        userIdentity,
        reserveCoreId,
        totalResNeed + counterNeed + extraResFee * 10n + 1_000_000n,
      );
    } else {
      await approveLedger(
        ledgers[reserveAssetKey],
        userIdentity,
        reserveCoreId,
        totalResNeed + extraResFee * 6n,
      );
      await approveLedger(
        ledgers[counterAssetKey],
        userIdentity,
        reserveCoreId,
        counterNeed + 1_000_000n,
      );
    }
    const t = await nowNs();
    const rcpt = unwrapOk(
      await reserve.mint_tti_pooled_path_a(
        resAsset,
        cntAsset,
        qTtiE8s,
        nextTxKey(userIdentity.getPrincipal(), t),
      ),
      "mint_tti_pooled_path_a",
    );
    return { quote, receipt: rcpt };
  }

  async function mintPathB(userIdentity, reserveAssetKey, liqAKey, liqBKey, qTtiE8s) {
    const resAsset = ASSETS[reserveAssetKey];
    const aAsset = ASSETS[liqAKey];
    const bAsset = ASSETS[liqBKey];
    reserve.setIdentity(userIdentity);
    const quote = unwrapOk(
      await reserve.get_mint_quote(qTtiE8s, resAsset, aAsset, bAsset),
      "get_mint_quote Path B",
    );
    const pairKeyA = Object.keys(quote.liquidity_pair.asset_a)[0];
    const pairKeyB = Object.keys(quote.liquidity_pair.asset_b)[0];
    let needRes = quote.reserve_amount + quote.creator_margin_amount + quote.max_conversion_slippage_amount;
    if (pairKeyA === reserveAssetKey) needRes += quote.liquidity_amount_a;
    if (pairKeyB === reserveAssetKey) needRes += quote.liquidity_amount_b;

    const feeRes = await ledgers[reserveAssetKey].icrc1_fee();
    await approveLedger(
      ledgers[reserveAssetKey],
      userIdentity,
      reserveCoreId,
      needRes + feeRes * 8n + 1_000_000n,
    );
    if (pairKeyA !== reserveAssetKey) {
      const feeA = await ledgers[pairKeyA].icrc1_fee();
      await approveLedger(
        ledgers[pairKeyA],
        userIdentity,
        reserveCoreId,
        quote.liquidity_amount_a + feeA * 8n + 1_000_000n,
      );
    }
    if (pairKeyB !== reserveAssetKey && pairKeyB !== pairKeyA) {
      const feeB = await ledgers[pairKeyB].icrc1_fee();
      await approveLedger(
        ledgers[pairKeyB],
        userIdentity,
        reserveCoreId,
        quote.liquidity_amount_b + feeB * 8n + 1_000_000n,
      );
    }
    const t = await nowNs();
    const rcpt = unwrapOk(
      await reserve.mint_tti_unpooled_path_b(
        resAsset,
        aAsset,
        bAsset,
        qTtiE8s,
        nextTxKey(userIdentity.getPrincipal(), t),
      ),
      "mint_tti_unpooled_path_b",
    );
    return { quote, receipt: rcpt };
  }

  async function deployExtraToken(symbol, name, decimals = 8, fee = 10_000n, initialFor = []) {
    const id = await pic.createCanister({ sender: gov.getPrincipal() });
    await pic.addCycles(id, 20_000_000_000_000);
    await pic.installCode({
      canisterId: id,
      wasm: readArtifact("icp-ledger"),
      arg: ledgerInitArg({
        name,
        symbol,
        decimals,
        fee,
        mintingOwner: gov.getPrincipal(),
        initialBalances:
          initialFor.length > 0
            ? initialFor
            : users.map((u) => [u.getPrincipal(), 10_000_000n * 10n ** BigInt(decimals)]),
      }),
      sender: gov.getPrincipal(),
    });
    return {
      id,
      actor: pic.createActor(icrcLedgerIdl, id),
    };
  }

  return {
    server,
    pic,
    gov,
    creator,
    alice,
    bob,
    charlie,
    guarantor,
    dave,
    ids: {
      xrcMockId,
      ttiLedgerId,
      isLedgerId,
      ckbtcId,
      ckethId,
      ckusdcId,
      ckusdtId,
      icpId,
      dexCoreId,
      reserveCoreId,
      lendingCoreId,
    },
    ledgerIds,
    ledgers,
    xrc,
    dex,
    reserve,
    lending,
    nowNs,
    refreshAllXrc,
    advanceTimeNs,
    advanceEpochs,
    approveLedger,
    balanceOf,
    activatePhase2,
    activatePhase3,
    mintPathA,
    mintPathB,
    deployExtraToken,
    async tearDown() {
      await pic.tearDown();
      await server.stop();
    },
  };
}
