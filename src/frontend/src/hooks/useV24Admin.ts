import type { Principal } from "@icp-sdk/core/principal";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AcquisitionCoverageView,
  AssetKind,
  AssetRegistryEntry,
  CachedXrcRate,
  CanisterHealth,
  ConversionQueueEntryView,
  ConversionRunResult,
  CorePoolView,
  DexConfig,
  FeeStats,
  GlobalIsMetadata,
  IntrinsicValuationView,
  IsValuationView,
  LendingConfig,
  PoolPair,
  PplStatusView,
  ProtocolPhase,
  QuarantineStatus,
  RedemptionQueueView,
  ReserveConfig,
  ReserveExcessView,
  SatellitePool,
  SeizureVaultStatsView,
} from "../declarations/v24";
import {
  V24_ASSETS,
  V24_CORE_ASSET_ORDER,
  assetKindFromKey,
  newClientTxKey,
  resolveLedgerId,
  unwrapDexResult,
} from "../lib/v24";
import { useV24 } from "./useV24";

export type V24PhaseKey =
  | "Phase1Launch"
  | "Phase2Auctions"
  | "Phase3Credit"
  | "Phase4YieldAssets"
  | "PhaseEMachines";

export function phaseToKey(phase: ProtocolPhase | undefined): V24PhaseKey {
  if (!phase) return "Phase1Launch";
  if ("Phase2Auctions" in phase) return "Phase2Auctions";
  if ("Phase3Credit" in phase) return "Phase3Credit";
  if ("Phase4YieldAssets" in phase) return "Phase4YieldAssets";
  if ("PhaseEMachines" in phase) return "PhaseEMachines";
  return "Phase1Launch";
}

export function keyToPhase(key: V24PhaseKey): ProtocolPhase {
  switch (key) {
    case "Phase1Launch":
      return { Phase1Launch: null };
    case "Phase2Auctions":
      return { Phase2Auctions: null };
    case "Phase3Credit":
      return { Phase3Credit: null };
    case "Phase4YieldAssets":
      return { Phase4YieldAssets: null };
    case "PhaseEMachines":
      return { PhaseEMachines: null };
  }
}

export const V24_PHASE_OPTIONS: ReadonlyArray<{
  key: V24PhaseKey;
  label: string;
  description: string;
}> = [
  {
    key: "Phase1Launch",
    label: "Phase 1 · Launch",
    description: "Primary TTI mint, clearinghouse escrow & Core IS pools live.",
  },
  {
    key: "Phase2Auctions",
    label: "Phase 2 · Auctions",
    description: "Returned-TTI & seized-IS sealed-bid auctions unlocked.",
  },
  {
    key: "Phase3Credit",
    label: "Phase 3 · Credit",
    description: "Over-collateralized & self-financed lending unlocked.",
  },
  {
    key: "Phase4YieldAssets",
    label: "Phase 4 · Satellites",
    description: "Whitelisted extra assets & satellite pools unlocked.",
  },
  {
    key: "PhaseEMachines",
    label: "Phase E · Machines",
    description: "External yield & credit machine locks enabled.",
  },
];

export interface V24AdminSnapshot {
  dexHealth: CanisterHealth | null;
  reserveHealth: CanisterHealth | null;
  lendingHealth: CanisterHealth | null;
  dexConfig: DexConfig | null;
  reserveConfig: ReserveConfig | null;
  lendingConfig: LendingConfig | null;
  assetRegistry: Array<AssetRegistryEntry>;
  xrcPrices: Array<[AssetKind, CachedXrcRate]>;
  intrinsicB: IntrinsicValuationView | null;
  isValuations: IsValuationView | null;
  reserveExcess: ReserveExcessView | null;
  conversionQueue: Array<ConversionQueueEntryView>;
  redemptionQueue: RedemptionQueueView | null;
  seizureStats: SeizureVaultStatsView | null;
  acquisitionCoverage: AcquisitionCoverageView | null;
  aLiquidSummary: Array<[AssetKind, bigint, bigint, bigint]>;
  pplStatus: PplStatusView | null;
  feeStats: FeeStats | null;
  globalIs: GlobalIsMetadata | null;
  pools: Array<CorePoolView>;
  dormantPairs: Array<PoolPair>;
  satellitePools: Array<SatellitePool>;
  dexEvents: Array<string>;
  reserveEvents: Array<string>;
  lendingEvents: Array<string>;
}

export function useV24AdminSnapshot() {
  const { config, dexCore, reserveCore, lendingCore } = useV24();

  return useQuery<V24AdminSnapshot>({
    queryKey: [
      "v24AdminSnapshot",
      config?.canisters["dex-core"],
      config?.canisters["reserve-core"],
      config?.canisters["lending-core"],
    ],
    queryFn: async () => {
      const [
        dexHealth,
        reserveHealth,
        lendingHealth,
        dexConfig,
        reserveConfig,
        lendingConfig,
        assetRegistry,
        xrcPrices,
        intrinsicB,
        isValuations,
        reserveExcess,
        conversionQueue,
        redemptionQueue,
        seizureStats,
        acquisitionCoverage,
        aLiquidSummary,
        pplStatus,
        feeStats,
        globalIs,
        pools,
        dormantPairs,
        satellitePools,
        dexEvents,
        reserveEvents,
        lendingEvents,
      ] = await Promise.all([
        dexCore ? dexCore.health().catch(() => null) : Promise.resolve(null),
        reserveCore
          ? reserveCore.health().catch(() => null)
          : Promise.resolve(null),
        lendingCore
          ? lendingCore.health().catch(() => null)
          : Promise.resolve(null),
        dexCore
          ? dexCore.get_config().catch(() => null)
          : Promise.resolve(null),
        reserveCore
          ? reserveCore.get_config().catch(() => null)
          : Promise.resolve(null),
        lendingCore
          ? lendingCore.get_config().catch(() => null)
          : Promise.resolve(null),
        dexCore
          ? dexCore.get_asset_registry().catch(() => [])
          : Promise.resolve([]),
        dexCore
          ? dexCore.get_xrc_prices().catch(() => [])
          : Promise.resolve([]),
        reserveCore
          ? reserveCore.get_intrinsic_b().catch(() => null)
          : Promise.resolve(null),
        reserveCore
          ? reserveCore.get_is_valuations().catch(() => null)
          : Promise.resolve(null),
        reserveCore
          ? reserveCore.get_reserve_excess_e().catch(() => null)
          : Promise.resolve(null),
        reserveCore
          ? reserveCore.get_conversion_queue().catch(() => [])
          : Promise.resolve([]),
        reserveCore
          ? reserveCore.get_redemption_queue().catch(() => null)
          : Promise.resolve(null),
        reserveCore
          ? reserveCore.get_seizure_vault_stats().catch(() => null)
          : Promise.resolve(null),
        reserveCore
          ? reserveCore.get_acquisition_coverage().catch(() => null)
          : Promise.resolve(null),
        reserveCore
          ? reserveCore.get_a_liquid_summary().catch(() => [])
          : Promise.resolve([]),
        dexCore
          ? dexCore.get_ppl_status().catch(() => null)
          : Promise.resolve(null),
        dexCore
          ? dexCore.get_fee_split_stats().catch(() => null)
          : Promise.resolve(null),
        dexCore
          ? dexCore.get_global_is_metadata().catch(() => null)
          : Promise.resolve(null),
        dexCore
          ? dexCore.list_live_core_is_pools().catch(() => [])
          : Promise.resolve([]),
        dexCore
          ? dexCore.list_dormant_whitelisted_pairs().catch(() => [])
          : Promise.resolve([]),
        dexCore
          ? dexCore.list_satellite_pools().catch(() => [])
          : Promise.resolve([]),
        dexCore
          ? dexCore.get_audit_events().catch(() => [])
          : Promise.resolve([]),
        reserveCore
          ? reserveCore.get_audit_events(0n, 100n).catch(() => [])
          : Promise.resolve([]),
        lendingCore
          ? lendingCore.get_audit_events(0n, 100n).catch(() => [])
          : Promise.resolve([]),
      ]);

      return {
        dexHealth,
        reserveHealth,
        lendingHealth,
        dexConfig,
        reserveConfig,
        lendingConfig,
        assetRegistry,
        xrcPrices,
        intrinsicB,
        isValuations,
        reserveExcess,
        conversionQueue,
        redemptionQueue,
        seizureStats,
        acquisitionCoverage,
        aLiquidSummary,
        pplStatus,
        feeStats,
        globalIs,
        pools,
        dormantPairs,
        satellitePools,
        dexEvents,
        reserveEvents,
        lendingEvents,
      };
    },
    enabled: !!config && (!!dexCore || !!reserveCore || !!lendingCore),
    staleTime: 10_000,
  });
}

export type CanisterTarget = "dex" | "reserve" | "lending" | "all";

export function useV24AdminMutations() {
  const { config, principal, dexCore, reserveCore, lendingCore, xrcMock } =
    useV24();
  const queryClient = useQueryClient();

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["v24AdminSnapshot"] }),
      queryClient.invalidateQueries({ queryKey: ["v24Health"] }),
      queryClient.invalidateQueries({ queryKey: ["v24Valuation"] }),
      queryClient.invalidateQueries({ queryKey: ["v24AssetRegistry"] }),
      queryClient.invalidateQueries({ queryKey: ["v24PoolsData"] }),
      queryClient.invalidateQueries({ queryKey: ["v24AuditEvents"] }),
      queryClient.invalidateQueries({ queryKey: ["v24SeizedIsAuctions"] }),
      queryClient.invalidateQueries({ queryKey: ["v24SeizureStats"] }),
      queryClient.invalidateQueries({ queryKey: ["v24LoansSnapshot"] }),
      queryClient.invalidateQueries({ queryKey: ["v24ReserveConfig"] }),
    ]);
  };

  const setPaused = useMutation({
    mutationFn: async (params: { target: CanisterTarget; paused: boolean }) => {
      const calls: Array<Promise<unknown>> = [];
      if (params.target === "dex" || params.target === "all") {
        if (!dexCore) throw new Error("dex-core actor unavailable");
        calls.push(dexCore.set_paused(params.paused).then(unwrapDexResult));
      }
      if (params.target === "reserve" || params.target === "all") {
        if (!reserveCore) throw new Error("reserve-core actor unavailable");
        calls.push(reserveCore.set_paused(params.paused).then(unwrapDexResult));
      }
      if (params.target === "lending" || params.target === "all") {
        if (!lendingCore) throw new Error("lending-core actor unavailable");
        calls.push(lendingCore.set_paused(params.paused).then(unwrapDexResult));
      }
      await Promise.all(calls);
    },
    onSuccess: invalidateAll,
  });

  const setPhase = useMutation({
    mutationFn: async (params: {
      target: CanisterTarget;
      phase: ProtocolPhase;
    }) => {
      const calls: Array<Promise<unknown>> = [];
      if (params.target === "dex" || params.target === "all") {
        if (!dexCore) throw new Error("dex-core actor unavailable");
        calls.push(dexCore.set_phase(params.phase).then(unwrapDexResult));
      }
      if (params.target === "reserve" || params.target === "all") {
        if (!reserveCore) throw new Error("reserve-core actor unavailable");
        calls.push(reserveCore.set_phase(params.phase).then(unwrapDexResult));
      }
      if (params.target === "lending" || params.target === "all") {
        if (!lendingCore) throw new Error("lending-core actor unavailable");
        calls.push(lendingCore.set_phase(params.phase).then(unwrapDexResult));
      }
      await Promise.all(calls);
    },
    onSuccess: invalidateAll,
  });

  const setDexAutoCompound = useMutation({
    mutationFn: async (enabled: boolean) => {
      if (!dexCore) throw new Error("dex-core actor unavailable");
      unwrapDexResult(await dexCore.set_auto_compound_enabled(enabled));
    },
    onSuccess: invalidateAll,
  });

  const setLendingEnabled = useMutation({
    mutationFn: async (enabled: boolean) => {
      if (!dexCore || !reserveCore) {
        throw new Error("Core canisters unavailable");
      }
      await Promise.all([
        dexCore.set_lending_enabled(enabled).then(unwrapDexResult),
        reserveCore.set_lending_enabled(enabled).then(unwrapDexResult),
      ]);
    },
    onSuccess: invalidateAll,
  });

  const setReserveAutoConvert = useMutation({
    mutationFn: async (enabled: boolean) => {
      if (!reserveCore) throw new Error("reserve-core actor unavailable");
      unwrapDexResult(
        await reserveCore.governance_toggle_auto_convert(enabled),
      );
    },
    onSuccess: invalidateAll,
  });

  const updateTimingParams = useMutation({
    mutationFn: async (params: {
      epochDurationSecs?: bigint;
      xrcMaxAgeSecs?: bigint;
      auctionDurationSecs?: bigint;
    }) => {
      const calls: Array<Promise<unknown>> = [];
      if (params.epochDurationSecs !== undefined) {
        if (!dexCore) throw new Error("dex-core actor unavailable");
        calls.push(
          dexCore
            .set_epoch_duration_ns(params.epochDurationSecs * 1_000_000_000n)
            .then(unwrapDexResult),
        );
      }
      if (params.xrcMaxAgeSecs !== undefined) {
        const ns = params.xrcMaxAgeSecs * 1_000_000_000n;
        if (dexCore) {
          calls.push(dexCore.set_xrc_max_age_ns(ns).then(unwrapDexResult));
        }
        if (reserveCore) {
          calls.push(reserveCore.set_xrc_max_age_ns(ns).then(unwrapDexResult));
        }
      }
      if (params.auctionDurationSecs !== undefined) {
        if (!reserveCore) throw new Error("reserve-core actor unavailable");
        calls.push(
          reserveCore
            .set_tti_auction_duration_ns(
              params.auctionDurationSecs * 1_000_000_000n,
            )
            .then(unwrapDexResult),
        );
      }
      await Promise.all(calls);
    },
    onSuccess: invalidateAll,
  });

  const setCreatorFeeAccount = useMutation({
    mutationFn: async (account: Principal) => {
      if (!dexCore) throw new Error("dex-core actor unavailable");
      unwrapDexResult(await dexCore.set_creator_fee_account(account));
    },
    onSuccess: invalidateAll,
  });

  const wireCanistersFromConfig = useMutation({
    mutationFn: async () => {
      if (!config) throw new Error("Runtime config not loaded");
      const dexId = config.canisters["dex-core"];
      const reserveId = config.canisters["reserve-core"];
      const lendingId = config.canisters["lending-core"];
      const { Principal: P } = await import("@icp-sdk/core/principal");
      const calls: Array<Promise<unknown>> = [];
      if (dexCore && reserveId) {
        calls.push(
          dexCore.set_reserve_core(P.fromText(reserveId)).then(unwrapDexResult),
        );
      }
      if (dexCore && lendingId) {
        calls.push(
          dexCore.set_lending_core(P.fromText(lendingId)).then(unwrapDexResult),
        );
      }
      if (reserveCore && lendingId) {
        calls.push(
          reserveCore
            .set_lending_core(P.fromText(lendingId))
            .then(unwrapDexResult),
        );
      }
      if (lendingCore && dexId) {
        calls.push(
          lendingCore.set_dex_core(P.fromText(dexId)).then(unwrapDexResult),
        );
      }
      if (lendingCore && reserveId) {
        calls.push(
          lendingCore
            .set_reserve_core(P.fromText(reserveId))
            .then(unwrapDexResult),
        );
      }
      await Promise.all(calls);
    },
    onSuccess: invalidateAll,
  });

  const registerCoreAsset = useMutation({
    mutationFn: async (params: {
      target: CanisterTarget;
      entry: AssetRegistryEntry;
    }) => {
      const calls: Array<Promise<unknown>> = [];
      if (params.target === "dex" || params.target === "all") {
        if (!dexCore) throw new Error("dex-core actor unavailable");
        calls.push(
          dexCore.register_core_asset(params.entry).then(unwrapDexResult),
        );
      }
      if (params.target === "reserve" || params.target === "all") {
        if (!reserveCore) throw new Error("reserve-core actor unavailable");
        calls.push(
          reserveCore.register_core_asset(params.entry).then(unwrapDexResult),
        );
      }
      if (params.target === "lending" || params.target === "all") {
        if (!lendingCore) throw new Error("lending-core actor unavailable");
        calls.push(
          lendingCore.register_core_asset(params.entry).then(unwrapDexResult),
        );
      }
      await Promise.all(calls);
    },
    onSuccess: invalidateAll,
  });

  const syncAllCoreAssetsFromConfig = useMutation({
    mutationFn: async () => {
      if (!config) throw new Error("Runtime config not loaded");
      const { Principal: P } = await import("@icp-sdk/core/principal");
      const collateralKeys = V24_CORE_ASSET_ORDER.filter((k) => k !== "TTI");
      for (const key of collateralKeys) {
        const ledgerId = resolveLedgerId(config, key);
        if (!ledgerId) continue;
        const meta = V24_ASSETS[key];
        const entry: AssetRegistryEntry = {
          asset: assetKindFromKey(key),
          ledger: P.fromText(ledgerId),
          decimals: meta.decimals,
          transfer_fee: meta.defaultFee,
          enabled: true,
        };
        if (dexCore) {
          unwrapDexResult(await dexCore.register_core_asset(entry));
        }
        if (reserveCore) {
          unwrapDexResult(await reserveCore.register_core_asset(entry));
        }
        if (lendingCore) {
          unwrapDexResult(await lendingCore.register_core_asset(entry));
        }
      }
    },
    onSuccess: invalidateAll,
  });

  const whitelistExtraAsset = useMutation({
    mutationFn: async (tokenLedger: Principal) => {
      if (!dexCore) throw new Error("dex-core actor unavailable");
      unwrapDexResult(await dexCore.whitelist_extra_asset(tokenLedger));
    },
    onSuccess: invalidateAll,
  });

  const refreshXrcAndValuation = useMutation({
    mutationFn: async () => {
      if (dexCore) {
        unwrapDexResult(await dexCore.refresh_xrc_now());
      }
      if (reserveCore) {
        unwrapDexResult(await reserveCore.refresh_valuation());
      }
    },
    onSuccess: invalidateAll,
  });

  const setMockXrcRate = useMutation({
    mutationFn: async (params: { symbol: string; rateE8s: bigint }) => {
      if (!xrcMock) throw new Error("xrc-mock canister not configured");
      await xrcMock.set_rate(params.symbol, "USD", params.rateE8s, 8);
      if (dexCore) {
        await dexCore.refresh_xrc_now().catch(() => null);
      }
      if (reserveCore) {
        await reserveCore.refresh_valuation().catch(() => null);
      }
    },
    onSuccess: invalidateAll,
  });

  const runDeferredConversion = useMutation({
    mutationFn: async (): Promise<Array<ConversionRunResult>> => {
      if (!reserveCore) throw new Error("reserve-core actor unavailable");
      return unwrapDexResult(await reserveCore.run_deferred_conversion());
    },
    onSuccess: invalidateAll,
  });

  const syncEpochsAndRoute = useMutation({
    mutationFn: async (): Promise<bigint> => {
      if (!dexCore) throw new Error("dex-core actor unavailable");
      return unwrapDexResult(await dexCore.sync_epochs_and_route());
    },
    onSuccess: invalidateAll,
  });

  const claimCreatorFees = useMutation({
    mutationFn: async () => {
      if (!dexCore || !principal) {
        throw new Error("Sign in as governance to claim creator fees");
      }
      return unwrapDexResult(
        await dexCore.claim_creator_fees(newClientTxKey(principal)),
      );
    },
    onSuccess: invalidateAll,
  });

  const setPoolQuarantine = useMutation({
    mutationFn: async (params: {
      pair: PoolPair;
      quarantine: QuarantineStatus;
    }) => {
      if (!dexCore) throw new Error("dex-core actor unavailable");
      unwrapDexResult(
        await dexCore.set_quarantine_status(params.pair, params.quarantine),
      );
    },
    onSuccess: invalidateAll,
  });

  const announceDelisting = useMutation({
    mutationFn: async (pair: PoolPair) => {
      if (!dexCore) throw new Error("dex-core actor unavailable");
      return unwrapDexResult(await dexCore.announce_pair_delisting(pair));
    },
    onSuccess: invalidateAll,
  });

  const executeDelisting = useMutation({
    mutationFn: async (pair: PoolPair) => {
      if (!dexCore) throw new Error("dex-core actor unavailable");
      unwrapDexResult(await dexCore.execute_pair_delisting(pair));
    },
    onSuccess: invalidateAll,
  });

  const openReturnedTtiAuction = useMutation({
    mutationFn: async () => {
      if (!reserveCore) throw new Error("reserve-core actor unavailable");
      return unwrapDexResult(await reserveCore.open_returned_tti_auction());
    },
    onSuccess: invalidateAll,
  });

  const openSeizedIsAuction = useMutation({
    mutationFn: async (params: { amountIs: bigint; durationNs?: bigint }) => {
      if (!reserveCore) throw new Error("reserve-core actor unavailable");
      return unwrapDexResult(
        await reserveCore.open_seized_is_auction(
          params.amountIs,
          params.durationNs !== undefined ? [params.durationNs] : [],
        ),
      );
    },
    onSuccess: invalidateAll,
  });

  const processRedemptionQueue = useMutation({
    mutationFn: async (maxItems: bigint) => {
      if (!reserveCore) throw new Error("reserve-core actor unavailable");
      return unwrapDexResult(
        await reserveCore.process_redemption_queue(maxItems),
      );
    },
    onSuccess: invalidateAll,
  });

  return {
    setPaused,
    setPhase,
    setDexAutoCompound,
    setLendingEnabled,
    setReserveAutoConvert,
    updateTimingParams,
    setCreatorFeeAccount,
    wireCanistersFromConfig,
    registerCoreAsset,
    syncAllCoreAssetsFromConfig,
    whitelistExtraAsset,
    refreshXrcAndValuation,
    setMockXrcRate,
    runDeferredConversion,
    syncEpochsAndRoute,
    claimCreatorFees,
    setPoolQuarantine,
    announceDelisting,
    executeDelisting,
    openReturnedTtiAuction,
    openSeizedIsAuction,
    processRedemptionQueue,
  };
}
