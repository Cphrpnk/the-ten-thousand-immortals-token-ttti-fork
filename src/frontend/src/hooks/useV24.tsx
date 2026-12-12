import type { Principal } from "@icp-sdk/core/principal";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useMemo,
} from "react";
import type {
  AssetKind,
  AutoCompoundPositionView,
  BootstrapStatusView,
  CanisterHealth,
  CorePoolView,
  DexConfig,
  DexCoreActor,
  DexValuationSnapshot,
  EscrowBalance,
  FeeStats,
  GetBlocksArgs,
  GetBlocksResult,
  GetIndexTransactions,
  GlobalIsMetadata,
  Icrc3DataCertificate,
  IcrcAccount,
  IcrcIndexActor,
  IcrcLedgerActor,
  IntrinsicValuationView,
  IsValuationView,
  LendingCoreActor,
  MintQuoteView,
  MintReceipt,
  OutZapMode,
  PoolPair,
  PplStatusView,
  ProtocolError,
  ReserveConfig,
  ReserveCoreActor,
  SatellitePool,
  TestCkusdcFaucetStatus,
  TestIcpFaucetStatus,
  XrcMockActor,
} from "../declarations/v24";
import type { TokenDescriptor } from "../lib/tokenRegistry";
import {
  type CoreAssetKey,
  type V24AssetKey,
  type V24RuntimeConfig,
  V24_ASSETS,
  V24_CORE_ASSET_ORDER,
  V24_WALLET_ORDER,
  assetKindFromKey,
  assetKindKey,
  createDexCoreActor,
  createIcrcIndexActor,
  createIcrcLedgerActor,
  createLendingCoreActor,
  createReserveCoreActor,
  createXrcMockActor,
  escrowAssetFromKey,
  formatApproveError,
  formatProtocolError,
  loadV24Config,
  newClientTxKey,
  pairKeyString,
  resolveIndexId,
  resolveLedgerId,
  unwrapDexResult,
} from "../lib/v24";
import { useInternetIdentity } from "./useInternetIdentity";

export interface V24ContextValue {
  config: V24RuntimeConfig | null;
  isLoadingConfig: boolean;
  configError: Error | null;
  principal: Principal | null;
  isAuthenticated: boolean;
  dexCore: DexCoreActor | null;
  reserveCore: ReserveCoreActor | null;
  lendingCore: LendingCoreActor | null;
  xrcMock: XrcMockActor | null;
  getLedgerActor: (
    canisterId: string,
    authenticated?: boolean,
  ) => Promise<IcrcLedgerActor>;
  getIndexActor: (canisterId: string) => Promise<IcrcIndexActor>;
}

const V24Context = createContext<V24ContextValue | undefined>(undefined);

export function V24Provider({ children }: { children: ReactNode }) {
  const { identity, isAuthenticated } = useInternetIdentity();

  const configQuery = useQuery<V24RuntimeConfig, Error>({
    queryKey: ["v24RuntimeConfig"],
    queryFn: () => loadV24Config(),
    staleTime: Number.POSITIVE_INFINITY,
    retry: 2,
  });

  const config = configQuery.data ?? null;
  const activeIdentity = isAuthenticated ? identity : undefined;
  const principal = useMemo(() => {
    if (!activeIdentity) return null;
    const p = activeIdentity.getPrincipal();
    return p.isAnonymous() ? null : p;
  }, [activeIdentity]);
  const principalText = principal?.toText() ?? "anon";

  const actorsQuery = useQuery({
    queryKey: ["v24CoreActors", config?.host, config?.canisters, principalText],
    queryFn: async () => {
      if (!config) return null;
      const [dexCore, reserveCore, lendingCore, xrcMock] = await Promise.all([
        config.canisters["dex-core"]
          ? createDexCoreActor(config, activeIdentity)
          : Promise.resolve(null),
        config.canisters["reserve-core"]
          ? createReserveCoreActor(config, activeIdentity)
          : Promise.resolve(null),
        config.canisters["lending-core"]
          ? createLendingCoreActor(config, activeIdentity)
          : Promise.resolve(null),
        config.canisters["xrc-mock"]
          ? createXrcMockActor(config, activeIdentity)
          : Promise.resolve(null),
      ]);
      return { dexCore, reserveCore, lendingCore, xrcMock };
    },
    enabled: !!config,
    staleTime: Number.POSITIVE_INFINITY,
  });

  const getLedgerActor = useCallback(
    async (canisterId: string, authenticated = false) => {
      const cfg = config ?? (await loadV24Config());
      return createIcrcLedgerActor(
        canisterId,
        cfg,
        authenticated ? activeIdentity : undefined,
      );
    },
    [config, activeIdentity],
  );

  const getIndexActor = useCallback(
    async (canisterId: string) => {
      const cfg = config ?? (await loadV24Config());
      return createIcrcIndexActor(canisterId, cfg);
    },
    [config],
  );

  const value = useMemo<V24ContextValue>(
    () => ({
      config,
      isLoadingConfig: configQuery.isLoading,
      configError: configQuery.error ?? null,
      principal,
      isAuthenticated: Boolean(isAuthenticated && principal),
      dexCore: actorsQuery.data?.dexCore ?? null,
      reserveCore: actorsQuery.data?.reserveCore ?? null,
      lendingCore: actorsQuery.data?.lendingCore ?? null,
      xrcMock: actorsQuery.data?.xrcMock ?? null,
      getLedgerActor,
      getIndexActor,
    }),
    [
      config,
      configQuery.isLoading,
      configQuery.error,
      principal,
      isAuthenticated,
      actorsQuery.data,
      getLedgerActor,
      getIndexActor,
    ],
  );

  return <V24Context.Provider value={value}>{children}</V24Context.Provider>;
}

export function useV24(): V24ContextValue {
  const ctx = useContext(V24Context);
  if (!ctx) {
    throw new Error("useV24 must be used within a V24Provider");
  }
  return ctx;
}

export function useV24Config() {
  return useV24().config;
}
function protocolErrorText(error: ProtocolError): string {
  const key = Object.keys(error)[0] ?? "Error";
  const value = (error as Record<string, unknown>)[key];
  return typeof value === "string" ? value : key;
}

/** TEMPORARY: test-ICP faucet status for the mainnet canary. */
export function useTestIcpFaucetStatus(enabled = true) {
  const { dexCore, principal, config } = useV24();
  return useQuery<TestIcpFaucetStatus, Error>({
    queryKey: [
      "testIcpFaucetStatus",
      principal?.toText() ?? "anon",
      config?.canisters["dex-core"],
    ],
    queryFn: async () => {
      if (!dexCore) throw new Error("dex-core actor not available");
      return dexCore.get_test_icp_faucet_status();
    },
    enabled:
      enabled && !!dexCore && !!principal && config?.testIcpFaucet === true,
    refetchInterval: 30_000,
  });
}

/** TEMPORARY: claim 100 test ICP from the canary faucet. */
export function useClaimTestIcp() {
  const { dexCore, principal } = useV24();
  const queryClient = useQueryClient();
  return useMutation<bigint, Error, void>({
    mutationFn: async () => {
      if (!dexCore) throw new Error("dex-core actor not available");
      if (!principal) throw new Error("Sign in first");
      const result = await dexCore.claim_test_icp();
      if ("Err" in result) throw new Error(protocolErrorText(result.Err));
      return result.Ok;
    },
    onSettled: () => {
      void queryClient.invalidateQueries();
    },
  });
}

/** TEMPORARY: test-ckUSDC faucet status for the mainnet canary. */
export function useTestCkusdcFaucetStatus(enabled = true) {
  const { dexCore, principal, config } = useV24();
  return useQuery<TestCkusdcFaucetStatus, Error>({
    queryKey: [
      "testCkusdcFaucetStatus",
      principal?.toText() ?? "anon",
      config?.canisters["dex-core"],
    ],
    queryFn: async () => {
      if (!dexCore) throw new Error("dex-core actor not available");
      return dexCore.get_test_ckusdc_faucet_status();
    },
    enabled:
      enabled && !!dexCore && !!principal && config?.testIcpFaucet === true,
    refetchInterval: 30_000,
  });
}

/** TEMPORARY: claim test ckUSDC from the canary faucet. */
export function useClaimTestCkusdc() {
  const { dexCore, principal } = useV24();
  const queryClient = useQueryClient();
  return useMutation<bigint, Error, void>({
    mutationFn: async () => {
      if (!dexCore) throw new Error("dex-core actor not available");
      if (!principal) throw new Error("Sign in first");
      const result = await dexCore.claim_test_ckusdc();
      if ("Err" in result) throw new Error(protocolErrorText(result.Err));
      return result.Ok;
    },
    onSettled: () => {
      void queryClient.invalidateQueries();
    },
  });
}

export interface V24HealthState {
  dex: CanisterHealth | null;
  reserve: CanisterHealth | null;
  lending: CanisterHealth | null;
  dexConfig: DexConfig | null;
}

export function useV24Health() {
  const { dexCore, reserveCore, lendingCore, config } = useV24();

  return useQuery<V24HealthState>({
    queryKey: ["v24Health", config?.canisters["dex-core"]],
    queryFn: async () => {
      const [dex, reserve, lending, dexConfig] = await Promise.all([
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
      ]);
      return { dex, reserve, lending, dexConfig };
    },
    enabled: !!config && (!!dexCore || !!reserveCore || !!lendingCore),
    staleTime: 30_000,
  });
}

/** Refresh the XRC cache and the Reserve valuation snapshot. */
export function useRefreshOraclesMutation() {
  const { dexCore, reserveCore } = useV24();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      // Public fallback: wake only assets whose cache is stale. The same path is used
      // automatically by quote retry and by mint/redeem/swap preflights.
      if (dexCore) await dexCore.ensure_oracle([]);
      if (reserveCore) await reserveCore.ensure_oracle([]);
    },
    onSettled: () => {
      void queryClient.invalidateQueries();
    },
  });
}

export function useV24AssetRegistry() {
  const { dexCore, config } = useV24();

  return useQuery({
    queryKey: ["v24AssetRegistry", config?.canisters["dex-core"]],
    queryFn: async () => {
      if (!dexCore) return [];
      return dexCore.get_asset_registry();
    },
    enabled: !!dexCore,
    staleTime: 60_000,
  });
}

export interface V24TokenDescriptor extends TokenDescriptor {
  assetKey: V24AssetKey;
  indexCanisterId?: string;
}

function extractMetaText(
  entries: Array<[string, { Nat?: bigint; Int?: bigint; Text?: string }]>,
  key: string,
): string | undefined {
  const entry = entries.find(([k]) => k === key)?.[1];
  return entry && "Text" in entry ? entry.Text : undefined;
}

function extractMetaNat(
  entries: Array<[string, { Nat?: bigint; Int?: bigint; Text?: string }]>,
  key: string,
): bigint | undefined {
  const entry = entries.find(([k]) => k === key)?.[1];
  return entry && "Nat" in entry ? entry.Nat : undefined;
}

export function useV24Tokens() {
  const { config, getLedgerActor } = useV24();

  return useQuery<Array<V24TokenDescriptor>>({
    queryKey: ["v24Tokens", config?.canisters],
    queryFn: async () => {
      if (!config) return [];
      const { Principal } = await import("@icp-sdk/core/principal");
      const entries = await Promise.all(
        V24_WALLET_ORDER.map(
          async (key): Promise<V24TokenDescriptor | null> => {
            const meta = V24_ASSETS[key];
            const canisterId = resolveLedgerId(config, key);
            if (!canisterId) return null;
            const indexCanisterId = resolveIndexId(config, key);
            const base: V24TokenDescriptor = {
              assetKey: key,
              canisterId: Principal.fromText(canisterId),
              indexCanisterId,
              name: meta.name,
              symbol: meta.symbol,
              decimals: meta.decimals,
              fee: meta.defaultFee,
            };
            try {
              const ledger = await getLedgerActor(canisterId, false);
              const rawMeta = await ledger.icrc1_metadata();
              const parsed = rawMeta as Array<
                [string, { Nat?: bigint; Int?: bigint; Text?: string }]
              >;
              const dec = extractMetaNat(parsed, "icrc1:decimals");
              return {
                ...base,
                name: extractMetaText(parsed, "icrc1:name") ?? base.name,
                symbol: extractMetaText(parsed, "icrc1:symbol") ?? base.symbol,
                decimals: dec !== undefined ? Number(dec) : base.decimals,
                fee: extractMetaNat(parsed, "icrc1:fee") ?? base.fee,
              };
            } catch {
              return base;
            }
          },
        ),
      );
      return entries.filter((x): x is V24TokenDescriptor => x !== null);
    },
    enabled: !!config,
    staleTime: 5 * 60_000,
  });
}

export interface V24ValuationData {
  ratesByAsset: Record<V24AssetKey, bigint | null>;
  ratesByCanisterId: Map<string, bigint | null>;
  dexSnapshot: DexValuationSnapshot | null;
  globalIsMeta: GlobalIsMetadata | null;
  intrinsicB: IntrinsicValuationView | null;
  isReserveValuation: IsValuationView | null;
  xrcPrices: Array<{
    assetKey: CoreAssetKey;
    usdE8: bigint;
    fetchedAtNs: bigint;
  }>;
}

export function useV24Valuation() {
  const { config, dexCore, reserveCore, xrcMock } = useV24();

  return useQuery<V24ValuationData>({
    queryKey: [
      "v24Valuation",
      config?.canisters["dex-core"],
      config?.canisters["reserve-core"],
    ],
    queryFn: async () => {
      const [
        rawXrcPrices,
        dexSnapshot,
        globalIsMeta,
        intrinsicB,
        isReserveValuation,
      ] = await Promise.all([
        dexCore
          ? dexCore.get_xrc_prices().catch(() => [])
          : Promise.resolve([]),
        dexCore
          ? dexCore.get_dex_valuation_snapshot().catch(() => null)
          : Promise.resolve(null),
        dexCore
          ? dexCore.get_global_is_metadata().catch(() => null)
          : Promise.resolve(null),
        reserveCore
          ? reserveCore.get_intrinsic_b().catch(() => null)
          : Promise.resolve(null),
        reserveCore
          ? reserveCore.get_is_valuations().catch(() => null)
          : Promise.resolve(null),
      ]);

      const ratesByAsset: Record<V24AssetKey, bigint | null> = {
        TTI: null,
        IS: null,
        ICP: null,
        ckBTC: null,
        ckUSDC: 100_000_000n,
        ckUSDT: 100_000_000n,
        ckETH: null,
      };

      const xrcPrices: Array<{
        assetKey: CoreAssetKey;
        usdE8: bigint;
        fetchedAtNs: bigint;
      }> = [];

      for (const [kind, rate] of rawXrcPrices) {
        const key = assetKindKey(kind);
        if (rate.price_usd_e8s > 0n) {
          ratesByAsset[key] = rate.price_usd_e8s;
          xrcPrices.push({
            assetKey: key,
            usdE8: rate.price_usd_e8s,
            fetchedAtNs: rate.fetched_at_ns,
          });
        }
      }

      if (dexSnapshot) {
        for (const [kind, priceE8s] of dexSnapshot.xrc_prices_usd_e8s) {
          const key = assetKindKey(kind);
          if (priceE8s > 0n && ratesByAsset[key] === null) {
            ratesByAsset[key] = priceE8s;
          }
        }
      }

      // If local xrc-mock is present and dex-core had any missing spot price, read directly.
      if (config?.isLocal && xrcMock) {
        const checks: Array<{ key: CoreAssetKey; base: string }> = [
          { key: "ICP", base: "ICP" },
          { key: "ckBTC", base: "BTC" },
          { key: "ckETH", base: "ETH" },
        ];
        await Promise.all(
          checks.map(async ({ key, base }) => {
            if (ratesByAsset[key] !== null) return;
            try {
              const res = await xrcMock.get_exchange_rate({
                base_asset: { class: { Cryptocurrency: null }, symbol: base },
                quote_asset: { class: { FiatCurrency: null }, symbol: "USD" },
                timestamp: [],
              });
              if ("Ok" in res && res.Ok.rate > 0n) {
                const dec = res.Ok.metadata.decimals;
                const scaled =
                  dec === 8
                    ? res.Ok.rate
                    : dec < 8
                      ? res.Ok.rate * 10n ** BigInt(8 - dec)
                      : res.Ok.rate / 10n ** BigInt(dec - 8);
                ratesByAsset[key] = scaled;
              }
            } catch {
              // ignore fallback error
            }
          }),
        );
      }

      // TTI price: prefer DEX market p_bar, fall back to Reserve redemption parity r_redeem / B
      const pBar = dexSnapshot?.p_bar_tti_usd_e8s?.[0];
      const ttiIntrinsic = intrinsicB?.r_redeem_usd_e8s;
      if (pBar !== undefined && pBar > 0n) {
        ratesByAsset.TTI = pBar;
      } else if (ttiIntrinsic !== undefined && ttiIntrinsic > 0n) {
        ratesByAsset.TTI = ttiIntrinsic;
      }

      // IS price: prefer DEX market v_is, fall back to Reserve v_is_reserve
      if (globalIsMeta && globalIsMeta.v_is_market_usd_e8s > 0n) {
        ratesByAsset.IS = globalIsMeta.v_is_market_usd_e8s;
      } else if (
        isReserveValuation &&
        isReserveValuation.v_is_reserve_usd_e8s > 0n
      ) {
        ratesByAsset.IS = isReserveValuation.v_is_reserve_usd_e8s;
      }

      const ratesByCanisterId = new Map<string, bigint | null>();
      if (config) {
        for (const key of V24_WALLET_ORDER) {
          const cid = resolveLedgerId(config, key);
          if (cid) {
            ratesByCanisterId.set(cid, ratesByAsset[key]);
          }
        }
      }

      return {
        ratesByAsset,
        ratesByCanisterId,
        dexSnapshot,
        globalIsMeta,
        intrinsicB,
        isReserveValuation,
        xrcPrices,
      };
    },
    enabled: !!config && !!dexCore && !!reserveCore,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}

export interface EscrowAssetEntry {
  assetKey: V24AssetKey;
  escrow: EscrowBalance;
  claimable: bigint;
  registeredLedger: string | null;
  enabledInDex: boolean;
  ledgerMatchesConfig: boolean;
}

export function useV24EscrowBalances(owner?: Principal | null) {
  const { dexCore, config } = useV24();

  return useQuery<Array<EscrowAssetEntry>>({
    queryKey: ["v24EscrowBalances", owner?.toText(), config?.canisters],
    queryFn: async () => {
      if (!dexCore || !owner || !config) return [];
      const [registry, isBalance, isClaimable, coreEntries] = await Promise.all(
        [
          dexCore.get_asset_registry().catch(() => []),
          dexCore
            .get_is_escrow_balance(owner)
            .catch(() => ({ available: 0n, locked: 0n })),
          dexCore.get_claimable_balance(owner, { Is: null }).catch(() => 0n),
          Promise.all(
            V24_CORE_ASSET_ORDER.map(async (key) => {
              const kind = assetKindFromKey(key);
              const [bal, claim] = await Promise.all([
                dexCore
                  .get_escrow_balance(owner, kind)
                  .catch(() => ({ available: 0n, locked: 0n })),
                dexCore
                  .get_claimable_balance(owner, { Core: kind })
                  .catch(() => 0n),
              ]);
              return { key, bal, claim };
            }),
          ),
        ],
      );

      const regMap = new Map<
        CoreAssetKey,
        { ledger: string; enabled: boolean }
      >();
      for (const entry of registry) {
        regMap.set(assetKindKey(entry.asset), {
          ledger: entry.ledger.toText(),
          enabled: entry.enabled,
        });
      }

      const isConfigLedger = resolveLedgerId(config, "IS") ?? null;
      const result: Array<EscrowAssetEntry> = [
        {
          assetKey: "IS",
          escrow: isBalance,
          claimable: isClaimable,
          registeredLedger: isConfigLedger,
          enabledInDex: Boolean(isConfigLedger),
          ledgerMatchesConfig: true,
        },
      ];

      for (const item of coreEntries) {
        const reg = regMap.get(item.key);
        const cfgLedger = resolveLedgerId(config, item.key) ?? null;
        result.push({
          assetKey: item.key,
          escrow: item.bal,
          claimable: item.claim,
          registeredLedger: reg?.ledger ?? null,
          enabledInDex: Boolean(reg?.enabled),
          ledgerMatchesConfig: Boolean(
            reg?.enabled && cfgLedger && reg.ledger === cfgLedger,
          ),
        });
      }

      return result;
    },
    enabled: !!dexCore && !!owner && !!config,
    staleTime: 10_000,
  });
}

export interface DexEscrowTransferInput {
  assetKey: V24AssetKey;
  amount: bigint;
  ledgerId: string;
  fee: bigint;
  decimals: number;
}

export function useDexDepositMutation() {
  const { dexCore, config, principal, getLedgerActor } = useV24();
  const queryClient = useQueryClient();

  return useMutation<bigint, Error, DexEscrowTransferInput>({
    mutationFn: async ({ assetKey, amount, ledgerId, fee, decimals }) => {
      if (!dexCore || !config || !principal) {
        throw new Error("Sign in with Internet Identity first.");
      }
      if (amount <= 0n) {
        throw new Error("Deposit amount must be greater than zero.");
      }
      const dexCanisterId = config.canisters["dex-core"];
      if (!dexCanisterId) {
        throw new Error("dex-core canister ID is not configured.");
      }
      const { Principal } = await import("@icp-sdk/core/principal");
      const dexPrincipal = Principal.fromText(dexCanisterId);
      const ledger = await getLedgerActor(ledgerId, true);

      const allowanceRes = await ledger.icrc2_allowance({
        account: { owner: principal, subaccount: [] },
        spender: { owner: dexPrincipal, subaccount: [] },
      });

      const neededAllowance = amount + fee;
      const nowNs = BigInt(Date.now()) * 1_000_000n;
      const expiresAt = allowanceRes.expires_at[0];
      const allowanceValid =
        allowanceRes.allowance >= neededAllowance &&
        (expiresAt === undefined || expiresAt > nowNs + 30_000_000_000n);

      if (!allowanceValid) {
        const approveRes = await ledger.icrc2_approve({
          fee: [fee],
          memo: [],
          from_subaccount: [],
          created_at_time: [],
          amount: neededAllowance,
          expected_allowance: [],
          expires_at: [nowNs + 15n * 60n * 1_000_000_000n],
          spender: { owner: dexPrincipal, subaccount: [] },
        });
        if ("Err" in approveRes) {
          throw new Error(
            formatApproveError(
              approveRes.Err,
              V24_ASSETS[assetKey].symbol,
              decimals,
            ),
          );
        }
      }

      const txKey = newClientTxKey(principal);
      if (assetKey === "IS") {
        return unwrapDexResult(await dexCore.deposit_is(amount, txKey));
      }
      return unwrapDexResult(
        await dexCore.deposit(assetKindFromKey(assetKey), amount, txKey),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["v24EscrowBalances"] });
      void queryClient.invalidateQueries({ queryKey: ["walletBalance"] });
      void queryClient.invalidateQueries({
        queryKey: ["v24IndexTransactions"],
      });
    },
  });
}

export function useDexWithdrawMutation() {
  const { dexCore, principal } = useV24();
  const queryClient = useQueryClient();

  return useMutation<bigint, Error, { assetKey: V24AssetKey; amount: bigint }>({
    mutationFn: async ({ assetKey, amount }) => {
      if (!dexCore || !principal) {
        throw new Error("Sign in with Internet Identity first.");
      }
      if (amount <= 0n) {
        throw new Error("Withdraw amount must be greater than zero.");
      }
      const txKey = newClientTxKey(principal);
      if (assetKey === "IS") {
        return unwrapDexResult(await dexCore.withdraw_is(amount, txKey));
      }
      return unwrapDexResult(
        await dexCore.withdraw(assetKindFromKey(assetKey), amount, txKey),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["v24EscrowBalances"] });
      void queryClient.invalidateQueries({ queryKey: ["walletBalance"] });
      void queryClient.invalidateQueries({
        queryKey: ["v24IndexTransactions"],
      });
    },
  });
}

export function useDexClaimInternalMutation() {
  const { dexCore, principal } = useV24();
  const queryClient = useQueryClient();

  return useMutation<bigint, Error, { assetKey: V24AssetKey }>({
    mutationFn: async ({ assetKey }) => {
      if (!dexCore || !principal) {
        throw new Error("Sign in with Internet Identity first.");
      }
      return unwrapDexResult(
        await dexCore.retry_claim_internal_subaccount(
          escrowAssetFromKey(assetKey),
        ),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["v24EscrowBalances"] });
      void queryClient.invalidateQueries({ queryKey: ["walletBalance"] });
    },
  });
}

/**
 * Query a ledger's icrc1_minting_account() to power the W1.4 burn-to-minting-account UI guard.
 */
export function useLedgerMintingAccount(canisterId: Principal | undefined) {
  const { config, getLedgerActor } = useV24();
  const cidText = canisterId?.toText();

  return useQuery<IcrcAccount | null>({
    queryKey: ["v24MintingAccount", cidText],
    queryFn: async () => {
      if (!cidText) return null;
      const ledger = await getLedgerActor(cidText, false);
      const res = await ledger.icrc1_minting_account();
      return res[0] ?? null;
    },
    enabled: !!config && !!cidText,
    staleTime: 10 * 60_000,
  });
}

export const V24_INDEX_PAGE_SIZE = 25;

/**
 * Query standalone tti-index or is-index (ic-icrc1-index-ng) for account transaction history.
 */
export function useV24IndexTransactions(
  assetKey: "TTI" | "IS",
  account: IcrcAccount | undefined,
  start: bigint | undefined,
) {
  const { config, getIndexActor } = useV24();
  const indexCanisterId = config ? resolveIndexId(config, assetKey) : undefined;

  return useQuery<GetIndexTransactions>({
    queryKey: [
      "v24IndexTransactions",
      assetKey,
      indexCanisterId,
      account?.owner.toText(),
      account?.subaccount[0] ? Array.from(account.subaccount[0]) : null,
      start?.toString() ?? "latest",
    ],
    queryFn: async () => {
      if (!indexCanisterId || !account) {
        throw new Error(`${assetKey} index canister is not configured.`);
      }
      const index = await getIndexActor(indexCanisterId);
      const res = await index.get_account_transactions({
        account,
        start: start !== undefined ? [start] : [],
        max_results: BigInt(V24_INDEX_PAGE_SIZE),
      });
      if ("Err" in res) {
        throw new Error(res.Err.message);
      }
      return res.Ok;
    },
    enabled: !!indexCanisterId && !!account,
    staleTime: 10_000,
  });
}

export async function ensureSpenderAllowance({
  getLedgerActor,
  owner,
  ledgerId,
  spender,
  neededAmount,
  fee,
  symbol,
  decimals,
}: {
  getLedgerActor: (
    canisterId: string,
    authenticated?: boolean,
  ) => Promise<IcrcLedgerActor>;
  owner: Principal;
  ledgerId: string;
  spender: Principal;
  neededAmount: bigint;
  fee: bigint;
  symbol: string;
  decimals: number;
}) {
  if (neededAmount <= 0n) return;
  const ledger = await getLedgerActor(ledgerId, true);
  const allowanceRes = await ledger.icrc2_allowance({
    account: { owner, subaccount: [] },
    spender: { owner: spender, subaccount: [] },
  });
  const totalNeeded = neededAmount + fee;
  const nowNs = BigInt(Date.now()) * 1_000_000n;
  const expiresAt = allowanceRes.expires_at[0];
  const allowanceValid =
    allowanceRes.allowance >= totalNeeded &&
    (expiresAt === undefined || expiresAt > nowNs + 30_000_000_000n);

  if (!allowanceValid) {
    const approveRes = await ledger.icrc2_approve({
      fee: [fee],
      memo: [],
      from_subaccount: [],
      created_at_time: [],
      amount: totalNeeded,
      expected_allowance: [],
      expires_at: [nowNs + 15n * 60n * 1_000_000_000n],
      spender: { owner: spender, subaccount: [] },
    });
    if ("Err" in approveRes) {
      throw new Error(formatApproveError(approveRes.Err, symbol, decimals));
    }
  }
}

export function useReserveConfig() {
  const { reserveCore, config } = useV24();

  return useQuery<{
    reserveConfig: ReserveConfig;
    remainingMintableE8s: bigint;
  } | null>({
    queryKey: ["v24ReserveConfig", config?.canisters["reserve-core"]],
    queryFn: async () => {
      if (!reserveCore) return null;
      const [reserveConfig, remainingMintableE8s] = await Promise.all([
        reserveCore.get_config(),
        reserveCore.remaining_mintable_e8s(),
      ]);
      return { reserveConfig, remainingMintableE8s };
    },
    enabled: !!reserveCore,
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
}

export function useV24MintQuote(params: {
  qTtiE8s: bigint | null;
  reserveAsset: Exclude<CoreAssetKey, "TTI">;
  pairAssetA: CoreAssetKey;
  pairAssetB: CoreAssetKey;
  enabled?: boolean;
}) {
  const { reserveCore, config } = useV24();
  const {
    qTtiE8s,
    reserveAsset,
    pairAssetA,
    pairAssetB,
    enabled = true,
  } = params;

  return useQuery<MintQuoteView>({
    queryKey: [
      "v24MintQuote",
      config?.canisters["reserve-core"],
      qTtiE8s?.toString() ?? null,
      reserveAsset,
      pairAssetA,
      pairAssetB,
    ],
    queryFn: async () => {
      if (!reserveCore || qTtiE8s === null) {
        throw new Error("Mint quote parameters unavailable.");
      }
      const assets = [
        assetKindFromKey(reserveAsset),
        assetKindFromKey(pairAssetA),
        assetKindFromKey(pairAssetB),
      ];
      const fetchQuote = () =>
        reserveCore.get_mint_quote(
          qTtiE8s,
          assetKindFromKey(reserveAsset),
          assetKindFromKey(pairAssetA),
          assetKindFromKey(pairAssetB),
        );

      let res = await fetchQuote();
      if ("Err" in res && "OracleStaleOrUnavailable" in res.Err) {
        // Automatic wake-up: the first quote after an idle period refreshes only the assets this
        // quote needs, then retries once. No user-facing "Refresh oracle" click required.
        try {
          const ensure = await reserveCore.ensure_oracle(assets);
          if ("Err" in ensure) throw new Error(formatProtocolError(ensure.Err));
        } catch {
          // Fall through to the retry; if the oracle is genuinely down the retry reports it.
        }
        res = await fetchQuote();
      }
      return unwrapDexResult(res);
    },
    enabled:
      !!reserveCore &&
      enabled &&
      qTtiE8s !== null &&
      qTtiE8s > 0n &&
      pairAssetA !== pairAssetB,
    retry: false,
    staleTime: 10_000,
  });
}

export interface MintPathAInput {
  qTtiE8s: bigint;
  reserveAsset: Exclude<CoreAssetKey, "TTI">;
  counterAsset: Exclude<CoreAssetKey, "TTI">;
  quote: MintQuoteView;
  feesByAsset: Partial<Record<CoreAssetKey, bigint>>;
  onStep?: (step: "approving" | "minting") => void;
}

export function useMintPathAMutation() {
  const { reserveCore, config, principal, getLedgerActor } = useV24();
  const queryClient = useQueryClient();

  return useMutation<MintReceipt, Error, MintPathAInput>({
    mutationFn: async ({
      qTtiE8s,
      reserveAsset,
      counterAsset,
      quote,
      feesByAsset,
      onStep,
    }) => {
      if (!reserveCore || !config || !principal) {
        throw new Error("Sign in with Internet Identity first.");
      }
      const reserveCanisterId = config.canisters["reserve-core"];
      if (!reserveCanisterId) {
        throw new Error("reserve-core canister ID is not configured.");
      }
      const { Principal } = await import("@icp-sdk/core/principal");
      const reservePrincipal = Principal.fromText(reserveCanisterId);

      // Combine allowance per distinct asset ledger so multi-leg same-asset mints approve once.
      const neededByAsset = new Map<CoreAssetKey, bigint>();
      const resFee =
        feesByAsset[reserveAsset] ?? V24_ASSETS[reserveAsset].defaultFee;
      const counterFee =
        feesByAsset[counterAsset] ?? V24_ASSETS[counterAsset].defaultFee;

      const reserveLegTotal =
        quote.creator_margin_amount +
        quote.reserve_amount +
        quote.max_conversion_slippage_amount +
        resFee * 4n;
      neededByAsset.set(
        reserveAsset,
        (neededByAsset.get(reserveAsset) ?? 0n) + reserveLegTotal,
      );

      const pairAKey = assetKindKey(quote.liquidity_pair.asset_a);
      const counterAmt =
        pairAKey === counterAsset
          ? quote.liquidity_amount_a
          : quote.liquidity_amount_b;
      const liqLegTotal = counterAmt + counterFee * 3n;
      neededByAsset.set(
        counterAsset,
        (neededByAsset.get(counterAsset) ?? 0n) + liqLegTotal,
      );

      onStep?.("approving");
      for (const [assetKey, neededAmount] of neededByAsset.entries()) {
        const ledgerId = resolveLedgerId(config, assetKey);
        if (!ledgerId) {
          throw new Error(`${assetKey} ledger canister ID is not configured.`);
        }
        const fee = feesByAsset[assetKey] ?? V24_ASSETS[assetKey].defaultFee;
        await ensureSpenderAllowance({
          getLedgerActor,
          owner: principal,
          ledgerId,
          spender: reservePrincipal,
          neededAmount,
          fee,
          symbol: V24_ASSETS[assetKey].symbol,
          decimals: V24_ASSETS[assetKey].decimals,
        });
      }

      onStep?.("minting");
      const txKey = newClientTxKey(principal);
      return unwrapDexResult(
        await reserveCore.mint_tti_pooled_path_a(
          assetKindFromKey(reserveAsset),
          assetKindFromKey(counterAsset),
          qTtiE8s,
          txKey,
        ),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["walletBalance"] });
      void queryClient.invalidateQueries({ queryKey: ["v24ReserveConfig"] });
      void queryClient.invalidateQueries({ queryKey: ["v24Valuation"] });
      void queryClient.invalidateQueries({ queryKey: ["v24PoolsData"] });
      void queryClient.invalidateQueries({ queryKey: ["v24MintQuote"] });
      void queryClient.invalidateQueries({
        queryKey: ["v24IndexTransactions"],
      });
    },
  });
}

export interface MintPathBInput {
  qTtiE8s: bigint;
  reserveAsset: Exclude<CoreAssetKey, "TTI">;
  pairAssetA: Exclude<CoreAssetKey, "TTI">;
  pairAssetB: Exclude<CoreAssetKey, "TTI">;
  quote: MintQuoteView;
  feesByAsset: Partial<Record<CoreAssetKey, bigint>>;
  onStep?: (step: "approving" | "minting") => void;
}

export function useMintPathBMutation() {
  const { reserveCore, config, principal, getLedgerActor } = useV24();
  const queryClient = useQueryClient();

  return useMutation<MintReceipt, Error, MintPathBInput>({
    mutationFn: async ({
      qTtiE8s,
      reserveAsset,
      pairAssetA,
      pairAssetB,
      quote,
      feesByAsset,
      onStep,
    }) => {
      if (!reserveCore || !config || !principal) {
        throw new Error("Sign in with Internet Identity first.");
      }
      const reserveCanisterId = config.canisters["reserve-core"];
      if (!reserveCanisterId) {
        throw new Error("reserve-core canister ID is not configured.");
      }
      const { Principal } = await import("@icp-sdk/core/principal");
      const reservePrincipal = Principal.fromText(reserveCanisterId);

      const neededByAsset = new Map<CoreAssetKey, bigint>();
      const resFee =
        feesByAsset[reserveAsset] ?? V24_ASSETS[reserveAsset].defaultFee;
      const reserveLegTotal =
        quote.creator_margin_amount +
        quote.reserve_amount +
        quote.max_conversion_slippage_amount +
        resFee * 4n;
      neededByAsset.set(
        reserveAsset,
        (neededByAsset.get(reserveAsset) ?? 0n) + reserveLegTotal,
      );

      const canonA = assetKindKey(quote.liquidity_pair.asset_a);
      const canonB = assetKindKey(quote.liquidity_pair.asset_b);
      const feeA = feesByAsset[canonA] ?? V24_ASSETS[canonA].defaultFee;
      const feeB = feesByAsset[canonB] ?? V24_ASSETS[canonB].defaultFee;
      neededByAsset.set(
        canonA,
        (neededByAsset.get(canonA) ?? 0n) +
          quote.liquidity_amount_a +
          feeA * 3n,
      );
      neededByAsset.set(
        canonB,
        (neededByAsset.get(canonB) ?? 0n) +
          quote.liquidity_amount_b +
          feeB * 3n,
      );

      onStep?.("approving");
      for (const [assetKey, neededAmount] of neededByAsset.entries()) {
        const ledgerId = resolveLedgerId(config, assetKey);
        if (!ledgerId) {
          throw new Error(`${assetKey} ledger canister ID is not configured.`);
        }
        const fee = feesByAsset[assetKey] ?? V24_ASSETS[assetKey].defaultFee;
        await ensureSpenderAllowance({
          getLedgerActor,
          owner: principal,
          ledgerId,
          spender: reservePrincipal,
          neededAmount,
          fee,
          symbol: V24_ASSETS[assetKey].symbol,
          decimals: V24_ASSETS[assetKey].decimals,
        });
      }

      onStep?.("minting");
      const txKey = newClientTxKey(principal);
      return unwrapDexResult(
        await reserveCore.mint_tti_unpooled_path_b(
          assetKindFromKey(reserveAsset),
          assetKindFromKey(pairAssetA),
          assetKindFromKey(pairAssetB),
          qTtiE8s,
          txKey,
        ),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["walletBalance"] });
      void queryClient.invalidateQueries({ queryKey: ["v24ReserveConfig"] });
      void queryClient.invalidateQueries({ queryKey: ["v24Valuation"] });
      void queryClient.invalidateQueries({ queryKey: ["v24PoolsData"] });
      void queryClient.invalidateQueries({ queryKey: ["v24MintQuote"] });
      void queryClient.invalidateQueries({
        queryKey: ["v24IndexTransactions"],
      });
    },
  });
}

export interface CoreSwapInput {
  fromKey: CoreAssetKey;
  toKey: CoreAssetKey;
  amountIn: bigint;
  minOut: bigint;
  escrowAvailableIn: bigint;
  escrowRequired: bigint;
  fromLedgerId?: string;
  fromFee: bigint;
  fromDecimals: number;
  toFee: bigint;
  fundFromWallet: boolean;
  withdrawToWallet: boolean;
  onStep?: (step: "approve" | "deposit" | "swap" | "withdraw") => void;
}

export interface CoreSwapOutcome {
  amountOut: bigint;
  deposited: bigint;
  withdrawnToWallet: boolean;
  withdrawError?: string;
}

export function useCoreSwapMutation() {
  const { dexCore, config, principal, getLedgerActor } = useV24();
  const queryClient = useQueryClient();

  return useMutation<CoreSwapOutcome, Error, CoreSwapInput>({
    mutationFn: async (input) => {
      if (!dexCore || !config || !principal) {
        throw new Error("Sign in with Internet Identity first.");
      }
      const dexCanisterId = config.canisters["dex-core"];
      if (!dexCanisterId) {
        throw new Error("dex-core canister ID is not configured.");
      }
      const { Principal } = await import("@icp-sdk/core/principal");
      const dexPrincipal = Principal.fromText(dexCanisterId);

      const shortfall =
        input.escrowRequired > input.escrowAvailableIn
          ? input.escrowRequired - input.escrowAvailableIn
          : 0n;

      if (shortfall > 0n) {
        if (!input.fundFromWallet) {
          throw new Error(
            `Insufficient DEX escrow for ${V24_ASSETS[input.fromKey].symbol}. Enable wallet funding or deposit into escrow first.`,
          );
        }
        const ledgerId =
          input.fromLedgerId ?? resolveLedgerId(config, input.fromKey);
        if (!ledgerId) {
          throw new Error(
            `${V24_ASSETS[input.fromKey].symbol} ledger canister ID is not configured.`,
          );
        }
        input.onStep?.("approve");
        await ensureSpenderAllowance({
          getLedgerActor,
          owner: principal,
          ledgerId,
          spender: dexPrincipal,
          neededAmount: shortfall,
          fee: input.fromFee,
          symbol: V24_ASSETS[input.fromKey].symbol,
          decimals: input.fromDecimals,
        });

        input.onStep?.("deposit");
        unwrapDexResult(
          await dexCore.deposit(
            assetKindFromKey(input.fromKey),
            shortfall,
            newClientTxKey(principal),
          ),
        );
      }

      // Automatic oracle wake-up for a pool that may have gone cold while the canister was idle.
      try {
        await dexCore.ensure_oracle([
          assetKindFromKey(input.fromKey),
          assetKindFromKey(input.toKey),
        ]);
      } catch {
        // The swap below will surface a genuine oracle outage.
      }

      input.onStep?.("swap");
      const amountOut = unwrapDexResult(
        await dexCore.swap_exact_in_core(
          assetKindFromKey(input.fromKey),
          assetKindFromKey(input.toKey),
          input.amountIn,
          input.minOut,
          newClientTxKey(principal),
        ),
      );

      let withdrawnToWallet = false;
      let withdrawError: string | undefined;
      if (input.withdrawToWallet && amountOut > input.toFee) {
        input.onStep?.("withdraw");
        try {
          unwrapDexResult(
            await dexCore.withdraw(
              assetKindFromKey(input.toKey),
              amountOut,
              newClientTxKey(principal),
            ),
          );
          withdrawnToWallet = true;
        } catch (err) {
          withdrawError = err instanceof Error ? err.message : String(err);
        }
      }

      return {
        amountOut,
        deposited: shortfall,
        withdrawnToWallet,
        withdrawError,
      };
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["v24EscrowBalances"] });
      void queryClient.invalidateQueries({ queryKey: ["walletBalance"] });
      void queryClient.invalidateQueries({ queryKey: ["v24PoolsData"] });
      void queryClient.invalidateQueries({ queryKey: ["v24Valuation"] });
      void queryClient.invalidateQueries({
        queryKey: ["v24IndexTransactions"],
      });
    },
  });
}

export interface V24PoolsData {
  livePools: Array<CorePoolView>;
  weightedPools: Array<CorePoolView>;
  dormantPairs: Array<PoolPair>;
  globalIsMeta: GlobalIsMetadata | null;
  pplStatus: PplStatusView | null;
  feeStats: FeeStats | null;
  satellitePools: Array<SatellitePool>;
  autoCompoundPosition: AutoCompoundPositionView | null;
  dexConfig: DexConfig | null;
}

export function useV24PoolsData() {
  const { dexCore, principal, config } = useV24();

  return useQuery<V24PoolsData>({
    queryKey: [
      "v24PoolsData",
      config?.canisters["dex-core"],
      principal?.toText() ?? "anon",
    ],
    queryFn: async () => {
      if (!dexCore) {
        throw new Error("dex-core canister is not configured.");
      }
      const [
        livePools,
        weightedPools,
        dormantPairs,
        globalIsMeta,
        pplStatus,
        feeStats,
        satellitePools,
        dexConfig,
        autoCompoundPosition,
      ] = await Promise.all([
        dexCore.list_live_core_is_pools(),
        dexCore.get_pool_weights_and_twaps().catch(() => []),
        dexCore.list_dormant_whitelisted_pairs().catch(() => []),
        dexCore.get_global_is_metadata().catch(() => null),
        dexCore.get_ppl_status().catch(() => null),
        dexCore.get_fee_split_stats().catch(() => null),
        dexCore.list_satellite_pools().catch(() => []),
        dexCore.get_config().catch(() => null),
        principal
          ? dexCore.get_auto_compound_position(principal).catch(() => null)
          : Promise.resolve(null),
      ]);

      return {
        livePools,
        weightedPools,
        dormantPairs,
        globalIsMeta,
        pplStatus,
        feeStats,
        satellitePools,
        autoCompoundPosition,
        dexConfig,
      };
    },
    enabled: !!dexCore,
    staleTime: 10_000,
    refetchInterval: 20_000,
  });
}

export function useBootstrapStatuses(pairs: ReadonlyArray<PoolPair>) {
  const { dexCore, config } = useV24();
  const keys = pairs.map((p) => pairKeyString(p)).join(",");

  return useQuery<Array<BootstrapStatusView>>({
    queryKey: ["v24BootstrapStatuses", config?.canisters["dex-core"], keys],
    queryFn: async () => {
      if (!dexCore || pairs.length === 0) return [];
      const results = await Promise.all(
        pairs.map(async (pair) => {
          try {
            return unwrapDexResult(await dexCore.get_bootstrap_status(pair));
          } catch {
            return null;
          }
        }),
      );
      return results.filter((x): x is BootstrapStatusView => x !== null);
    },
    enabled: !!dexCore && pairs.length > 0,
    staleTime: 10_000,
  });
}

async function ensureEscrowFundedForCoreAsset({
  dexCore,
  getLedgerActor,
  config,
  principal,
  dexPrincipal,
  assetKey,
  requiredEscrow,
  availableEscrow,
  fee,
}: {
  dexCore: DexCoreActor;
  getLedgerActor: (
    canisterId: string,
    authenticated?: boolean,
  ) => Promise<IcrcLedgerActor>;
  config: V24RuntimeConfig;
  principal: Principal;
  dexPrincipal: Principal;
  assetKey: CoreAssetKey;
  requiredEscrow: bigint;
  availableEscrow: bigint;
  fee: bigint;
}) {
  if (requiredEscrow <= availableEscrow) return;
  const shortfall = requiredEscrow - availableEscrow;
  const ledgerId = resolveLedgerId(config, assetKey);
  if (!ledgerId) {
    throw new Error(`${assetKey} ledger canister ID is not configured.`);
  }
  await ensureSpenderAllowance({
    getLedgerActor,
    owner: principal,
    ledgerId,
    spender: dexPrincipal,
    neededAmount: shortfall,
    fee,
    symbol: V24_ASSETS[assetKey].symbol,
    decimals: V24_ASSETS[assetKey].decimals,
  });
  unwrapDexResult(
    await dexCore.deposit(
      assetKindFromKey(assetKey),
      shortfall,
      newClientTxKey(principal),
    ),
  );
}

export interface PledgeBootstrapInput {
  pair: PoolPair;
  amountA: bigint;
  amountB: bigint;
  escrowA: bigint;
  escrowB: bigint;
  feeA: bigint;
  feeB: bigint;
  fundFromWallet: boolean;
}

export function useBootstrapPledgeMutation() {
  const { dexCore, config, principal, getLedgerActor } = useV24();
  const queryClient = useQueryClient();

  return useMutation<BootstrapStatusView, Error, PledgeBootstrapInput>({
    mutationFn: async (input) => {
      if (!dexCore || !config || !principal) {
        throw new Error("Sign in with Internet Identity first.");
      }
      const dexCanisterId = config.canisters["dex-core"];
      if (!dexCanisterId) {
        throw new Error("dex-core canister ID is not configured.");
      }
      const { Principal } = await import("@icp-sdk/core/principal");
      const dexPrincipal = Principal.fromText(dexCanisterId);

      const keyA = assetKindKey(input.pair.asset_a);
      const keyB = assetKindKey(input.pair.asset_b);
      const reqA =
        input.amountA + (keyA === "TTI" && input.amountA > 0n ? 100n : 0n);
      const reqB =
        input.amountB + (keyB === "TTI" && input.amountB > 0n ? 100n : 0n);

      if (input.fundFromWallet) {
        if (reqA > 0n) {
          await ensureEscrowFundedForCoreAsset({
            dexCore,
            getLedgerActor,
            config,
            principal,
            dexPrincipal,
            assetKey: keyA,
            requiredEscrow: reqA,
            availableEscrow: input.escrowA,
            fee: input.feeA,
          });
        }
        if (reqB > 0n) {
          await ensureEscrowFundedForCoreAsset({
            dexCore,
            getLedgerActor,
            config,
            principal,
            dexPrincipal,
            assetKey: keyB,
            requiredEscrow: reqB,
            availableEscrow: input.escrowB,
            fee: input.feeB,
          });
        }
      }

      return unwrapDexResult(
        await dexCore.pledge_bootstrap_pool(
          input.pair,
          input.amountA,
          input.amountB,
          newClientTxKey(principal),
        ),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["v24BootstrapStatuses"],
      });
      void queryClient.invalidateQueries({ queryKey: ["v24EscrowBalances"] });
      void queryClient.invalidateQueries({ queryKey: ["walletBalance"] });
      void queryClient.invalidateQueries({ queryKey: ["v24PoolsData"] });
    },
  });
}

export function useWithdrawBootstrapPledgeMutation() {
  const { dexCore, principal } = useV24();
  const queryClient = useQueryClient();

  return useMutation<
    BootstrapStatusView,
    Error,
    { pair: PoolPair; asset: AssetKind; amount: bigint }
  >({
    mutationFn: async ({ pair, asset, amount }) => {
      if (!dexCore || !principal) {
        throw new Error("Sign in with Internet Identity first.");
      }
      return unwrapDexResult(
        await dexCore.withdraw_bootstrap_pledge(pair, asset, amount),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["v24BootstrapStatuses"],
      });
      void queryClient.invalidateQueries({ queryKey: ["v24EscrowBalances"] });
    },
  });
}

export function useFinalizeBootstrapPoolMutation() {
  const { dexCore, principal } = useV24();
  const queryClient = useQueryClient();

  return useMutation<BootstrapStatusView, Error, PoolPair>({
    mutationFn: async (pair) => {
      if (!dexCore || !principal) {
        throw new Error("Sign in with Internet Identity first.");
      }
      return unwrapDexResult(await dexCore.finalize_bootstrap_pool(pair));
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["v24BootstrapStatuses"],
      });
      void queryClient.invalidateQueries({ queryKey: ["v24PoolsData"] });
      void queryClient.invalidateQueries({ queryKey: ["v24Valuation"] });
      void queryClient.invalidateQueries({ queryKey: ["walletBalance"] });
    },
  });
}

export interface NettedZapInput {
  assetA: CoreAssetKey;
  assetB: CoreAssetKey;
  amountA: bigint;
  amountB: bigint;
  minIsOut: bigint;
  escrowA: bigint;
  escrowB: bigint;
  feeA: bigint;
  feeB: bigint;
  fundFromWallet: boolean;
}

export function useNettedZapMintIsMutation() {
  const { dexCore, config, principal, getLedgerActor } = useV24();
  const queryClient = useQueryClient();

  return useMutation<bigint, Error, NettedZapInput>({
    mutationFn: async (input) => {
      if (!dexCore || !config || !principal) {
        throw new Error("Sign in with Internet Identity first.");
      }
      const dexCanisterId = config.canisters["dex-core"];
      if (!dexCanisterId) {
        throw new Error("dex-core canister ID is not configured.");
      }
      const { Principal } = await import("@icp-sdk/core/principal");
      const dexPrincipal = Principal.fromText(dexCanisterId);

      const reqA =
        input.amountA +
        (input.assetA === "TTI" && input.amountA > 0n ? 100n : 0n);
      const reqB =
        input.amountB +
        (input.assetB === "TTI" && input.amountB > 0n ? 100n : 0n);

      if (input.fundFromWallet) {
        if (reqA > 0n) {
          await ensureEscrowFundedForCoreAsset({
            dexCore,
            getLedgerActor,
            config,
            principal,
            dexPrincipal,
            assetKey: input.assetA,
            requiredEscrow: reqA,
            availableEscrow: input.escrowA,
            fee: input.feeA,
          });
        }
        if (reqB > 0n) {
          await ensureEscrowFundedForCoreAsset({
            dexCore,
            getLedgerActor,
            config,
            principal,
            dexPrincipal,
            assetKey: input.assetB,
            requiredEscrow: reqB,
            availableEscrow: input.escrowB,
            fee: input.feeB,
          });
        }
      }

      return unwrapDexResult(
        await dexCore.mint_is_with_5050_netted_zap(
          assetKindFromKey(input.assetA),
          assetKindFromKey(input.assetB),
          input.amountA,
          input.amountB,
          input.minIsOut,
          newClientTxKey(principal),
        ),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["v24PoolsData"] });
      void queryClient.invalidateQueries({ queryKey: ["v24EscrowBalances"] });
      void queryClient.invalidateQueries({ queryKey: ["walletBalance"] });
      void queryClient.invalidateQueries({ queryKey: ["v24Valuation"] });
      void queryClient.invalidateQueries({
        queryKey: ["v24IndexTransactions"],
      });
    },
  });
}

export interface BurnGlobalIsInput {
  amountIs: bigint;
  mode: OutZapMode;
  isEscrowAvailable: bigint;
}

export function useBurnGlobalIsMutation() {
  const { dexCore, config, principal, getLedgerActor } = useV24();
  const queryClient = useQueryClient();

  return useMutation<Array<[AssetKind, bigint]>, Error, BurnGlobalIsInput>({
    mutationFn: async ({ amountIs, mode, isEscrowAvailable }) => {
      if (!dexCore || !config || !principal) {
        throw new Error("Sign in with Internet Identity first.");
      }
      const dexCanisterId = config.canisters["dex-core"];
      if (!dexCanisterId) {
        throw new Error("dex-core canister ID is not configured.");
      }
      if (isEscrowAvailable < amountIs) {
        const isLedgerId = resolveLedgerId(config, "IS");
        if (!isLedgerId) {
          throw new Error("IS ledger canister ID is not configured.");
        }
        const { Principal } = await import("@icp-sdk/core/principal");
        await ensureSpenderAllowance({
          getLedgerActor,
          owner: principal,
          ledgerId: isLedgerId,
          spender: Principal.fromText(dexCanisterId),
          neededAmount: amountIs,
          fee: V24_ASSETS.IS.defaultFee,
          symbol: V24_ASSETS.IS.symbol,
          decimals: V24_ASSETS.IS.decimals,
        });
      }

      return unwrapDexResult(
        await dexCore.burn_global_is(amountIs, mode, newClientTxKey(principal)),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["v24PoolsData"] });
      void queryClient.invalidateQueries({ queryKey: ["v24EscrowBalances"] });
      void queryClient.invalidateQueries({ queryKey: ["walletBalance"] });
      void queryClient.invalidateQueries({ queryKey: ["v24Valuation"] });
      void queryClient.invalidateQueries({
        queryKey: ["v24IndexTransactions"],
      });
    },
  });
}

export function useWithdrawAutoCompoundIsMutation() {
  const { dexCore, principal } = useV24();
  const queryClient = useQueryClient();

  return useMutation<bigint, Error, bigint>({
    mutationFn: async (shares) => {
      if (!dexCore || !principal) {
        throw new Error("Sign in with Internet Identity first.");
      }
      return unwrapDexResult(await dexCore.withdraw_auto_compound_is(shares));
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["v24PoolsData"] });
      void queryClient.invalidateQueries({ queryKey: ["v24EscrowBalances"] });
      void queryClient.invalidateQueries({ queryKey: ["walletBalance"] });
    },
  });
}

export function useClaimFeeBasketMutation() {
  const { dexCore, principal } = useV24();
  const queryClient = useQueryClient();

  return useMutation<Array<[AssetKind, bigint]>, Error, void>({
    mutationFn: async () => {
      if (!dexCore || !principal) {
        throw new Error("Sign in with Internet Identity first.");
      }
      return unwrapDexResult(await dexCore.claim_fee_basket());
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["v24PoolsData"] });
      void queryClient.invalidateQueries({ queryKey: ["v24EscrowBalances"] });
    },
  });
}

export function useClaimFeesAsMutation() {
  const { dexCore, principal } = useV24();
  const queryClient = useQueryClient();

  return useMutation<
    Array<[AssetKind, bigint]>,
    Error,
    { targetAsset: CoreAssetKey; minOut: bigint }
  >({
    mutationFn: async ({ targetAsset, minOut }) => {
      if (!dexCore || !principal) {
        throw new Error("Sign in with Internet Identity first.");
      }
      return unwrapDexResult(
        await dexCore.claim_fees_as(assetKindFromKey(targetAsset), minOut),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["v24PoolsData"] });
      void queryClient.invalidateQueries({ queryKey: ["v24EscrowBalances"] });
    },
  });
}

export function useCreateSatellitePoolMutation() {
  const { dexCore, principal } = useV24();
  const queryClient = useQueryClient();

  return useMutation<bigint, Error, { tokenA: Principal; tokenB: Principal }>({
    mutationFn: async ({ tokenA, tokenB }) => {
      if (!dexCore || !principal) {
        throw new Error("Sign in with Internet Identity first.");
      }
      return unwrapDexResult(
        await dexCore.create_satellite_pool(tokenA, tokenB),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["v24PoolsData"] });
    },
  });
}

export function useAddSatelliteLiquidityMutation() {
  const { dexCore, config, principal, getLedgerActor } = useV24();
  const queryClient = useQueryClient();

  return useMutation<
    bigint,
    Error,
    {
      poolId: bigint;
      tokenA: Principal;
      tokenB: Principal;
      amountA: bigint;
      amountB: bigint;
      feeA: bigint;
      feeB: bigint;
      symbolA: string;
      symbolB: string;
      decimalsA: number;
      decimalsB: number;
    }
  >({
    mutationFn: async (input) => {
      if (!dexCore || !config || !principal) {
        throw new Error("Sign in with Internet Identity first.");
      }
      const dexCanisterId = config.canisters["dex-core"];
      if (!dexCanisterId) {
        throw new Error("dex-core canister ID is not configured.");
      }
      const { Principal } = await import("@icp-sdk/core/principal");
      const dexPrincipal = Principal.fromText(dexCanisterId);

      await ensureSpenderAllowance({
        getLedgerActor,
        owner: principal,
        ledgerId: input.tokenA.toText(),
        spender: dexPrincipal,
        neededAmount: input.amountA,
        fee: input.feeA,
        symbol: input.symbolA,
        decimals: input.decimalsA,
      });
      await ensureSpenderAllowance({
        getLedgerActor,
        owner: principal,
        ledgerId: input.tokenB.toText(),
        spender: dexPrincipal,
        neededAmount: input.amountB,
        fee: input.feeB,
        symbol: input.symbolB,
        decimals: input.decimalsB,
      });

      return unwrapDexResult(
        await dexCore.add_satellite_liquidity(
          input.poolId,
          input.amountA,
          input.amountB,
        ),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["v24PoolsData"] });
      void queryClient.invalidateQueries({ queryKey: ["walletBalance"] });
    },
  });
}

export function useRemoveSatelliteLiquidityMutation() {
  const { dexCore, principal } = useV24();
  const queryClient = useQueryClient();

  return useMutation<
    [bigint, bigint],
    Error,
    { poolId: bigint; shares: bigint }
  >({
    mutationFn: async ({ poolId, shares }) => {
      if (!dexCore || !principal) {
        throw new Error("Sign in with Internet Identity first.");
      }
      return unwrapDexResult(
        await dexCore.remove_satellite_liquidity(poolId, shares),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["v24PoolsData"] });
      void queryClient.invalidateQueries({ queryKey: ["walletBalance"] });
    },
  });
}

export function useSatelliteSwapMutation() {
  const { dexCore, config, principal, getLedgerActor } = useV24();
  const queryClient = useQueryClient();

  return useMutation<
    bigint,
    Error,
    {
      poolId: bigint;
      tokenIn: Principal;
      amountIn: bigint;
      minOut: bigint;
      feeIn: bigint;
      symbolIn: string;
      decimalsIn: number;
    }
  >({
    mutationFn: async (input) => {
      if (!dexCore || !config || !principal) {
        throw new Error("Sign in with Internet Identity first.");
      }
      const dexCanisterId = config.canisters["dex-core"];
      if (!dexCanisterId) {
        throw new Error("dex-core canister ID is not configured.");
      }
      const { Principal } = await import("@icp-sdk/core/principal");
      await ensureSpenderAllowance({
        getLedgerActor,
        owner: principal,
        ledgerId: input.tokenIn.toText(),
        spender: Principal.fromText(dexCanisterId),
        neededAmount: input.amountIn,
        fee: input.feeIn,
        symbol: input.symbolIn,
        decimals: input.decimalsIn,
      });

      return unwrapDexResult(
        await dexCore.swap_satellite_exact_in(
          input.poolId,
          input.tokenIn,
          input.amountIn,
          input.minOut,
        ),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["v24PoolsData"] });
      void queryClient.invalidateQueries({ queryKey: ["walletBalance"] });
    },
  });
}

export function useV24LedgerBlocks(
  assetKey: V24AssetKey,
  requests: Array<GetBlocksArgs>,
) {
  const { config, getLedgerActor } = useV24();
  const ledgerId = config ? resolveLedgerId(config, assetKey) : undefined;
  const key = requests.map((r) => `${r.start}:${r.length}`).join(",");

  return useQuery<GetBlocksResult>({
    queryKey: ["v24LedgerBlocks", assetKey, ledgerId, key],
    queryFn: async () => {
      if (!ledgerId) {
        throw new Error(`${assetKey} ledger canister is not configured.`);
      }
      const ledger = await getLedgerActor(ledgerId, false);
      return ledger.icrc3_get_blocks(requests);
    },
    enabled: !!ledgerId && requests.length > 0,
    staleTime: 10_000,
  });
}

export function useV24LedgerTipCertificate(assetKey: V24AssetKey) {
  const { config, getLedgerActor } = useV24();
  const ledgerId = config ? resolveLedgerId(config, assetKey) : undefined;

  return useQuery<Icrc3DataCertificate | null>({
    queryKey: ["v24LedgerTipCert", assetKey, ledgerId],
    queryFn: async () => {
      if (!ledgerId) return null;
      const ledger = await getLedgerActor(ledgerId, false);
      const res = await ledger.icrc3_get_tip_certificate();
      return res[0] ?? null;
    },
    enabled: !!ledgerId,
    staleTime: 10_000,
  });
}

export function useV24AuditEvents() {
  const { dexCore, reserveCore, config } = useV24();

  return useQuery<{ dexEvents: Array<string>; reserveEvents: Array<string> }>({
    queryKey: [
      "v24AuditEvents",
      config?.canisters["dex-core"],
      config?.canisters["reserve-core"],
    ],
    queryFn: async () => {
      const [dexEvents, reserveEvents] = await Promise.all([
        dexCore
          ? dexCore.get_audit_events().catch(() => [])
          : Promise.resolve([]),
        reserveCore
          ? reserveCore.get_audit_events(0n, 100n).catch(() => [])
          : Promise.resolve([]),
      ]);
      return { dexEvents, reserveEvents };
    },
    enabled: !!dexCore || !!reserveCore,
    staleTime: 15_000,
  });
}
