import { Principal } from "@icp-sdk/core/principal";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AcquisitionCoverageView,
  AssetKind,
  ConversionQueueEntryView,
  IntrinsicValuationView,
  RedemptionQueueView,
  RedemptionReceipt,
  ReserveConfig,
} from "../declarations/v24";
import {
  type CoreAssetKey,
  NON_TTI_CORE_KEYS,
  V24_ASSETS,
  assetKindFromKey,
  assetKindKey,
  newClientTxKey,
  resolveLedgerId,
  unwrapDexResult,
} from "../lib/v24";
import { ensureSpenderAllowance, useV24 } from "./useV24";

export type NonTtiCoreAsset = Exclude<CoreAssetKey, "TTI">;

export interface ReserveAssetRow {
  assetKey: NonTtiCoreAsset;
  liquid: bigint;
  free: bigint;
  transit: bigint;
}

export interface ClaimableReserveRow {
  assetKey: NonTtiCoreAsset;
  amount: bigint;
}

export interface V24GuaranteeSnapshot {
  reserveConfig: ReserveConfig | null;
  intrinsic: IntrinsicValuationView | null;
  coverage: AcquisitionCoverageView | null;
  assets: Array<ReserveAssetRow>;
  conversionQueue: Array<ConversionQueueEntryView>;
  redemptionQueue: RedemptionQueueView | null;
  claimable: Array<ClaimableReserveRow>;
  recentAuditEvents: Array<string>;
}

export function loadStoredRedemptionReceipts(
  reserveCanisterId: string | undefined,
  principalText: string | undefined,
): Array<RedemptionReceipt> {
  if (!reserveCanisterId || !principalText || typeof window === "undefined") {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(
      `v24_redemptions_${reserveCanisterId}_${principalText}`,
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Array<{
      id: string;
      payout_asset: AssetKind;
      tti_amount_e8s: string;
      paid_ckbtc_e8s: string;
      total_owed_ckbtc_e8s: string;
      queued_ckbtc_e8s: string;
      created_at_ns: string;
      rate_usd_e8s: string;
      callerText: string;
    }>;
    return parsed.map((r) => ({
      id: r.id,
      payout_asset: r.payout_asset,
      tti_amount_e8s: BigInt(r.tti_amount_e8s),
      paid_ckbtc_e8s: BigInt(r.paid_ckbtc_e8s),
      total_owed_ckbtc_e8s: BigInt(r.total_owed_ckbtc_e8s),
      queued_ckbtc_e8s: BigInt(r.queued_ckbtc_e8s),
      created_at_ns: BigInt(r.created_at_ns),
      rate_usd_e8s: BigInt(r.rate_usd_e8s),
      caller: Principal.fromText(r.callerText),
    }));
  } catch {
    return [];
  }
}

function saveStoredRedemptionReceipt(
  reserveCanisterId: string,
  principalText: string,
  receipt: RedemptionReceipt,
) {
  if (typeof window === "undefined") return;
  try {
    const key = `v24_redemptions_${reserveCanisterId}_${principalText}`;
    const existing = window.localStorage.getItem(key);
    const list: Array<Record<string, unknown>> = existing
      ? (JSON.parse(existing) as Array<Record<string, unknown>>)
      : [];
    const entry = {
      id: receipt.id,
      payout_asset: receipt.payout_asset,
      tti_amount_e8s: receipt.tti_amount_e8s.toString(),
      paid_ckbtc_e8s: receipt.paid_ckbtc_e8s.toString(),
      total_owed_ckbtc_e8s: receipt.total_owed_ckbtc_e8s.toString(),
      queued_ckbtc_e8s: receipt.queued_ckbtc_e8s.toString(),
      created_at_ns: receipt.created_at_ns.toString(),
      rate_usd_e8s: receipt.rate_usd_e8s.toString(),
      callerText: receipt.caller.toText(),
    };
    const next = [entry, ...list.filter((x) => x.id !== receipt.id)].slice(
      0,
      25,
    );
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

export function useV24GuaranteeSnapshot() {
  const { reserveCore, principal, config } = useV24();

  return useQuery<V24GuaranteeSnapshot>({
    queryKey: [
      "v24GuaranteeSnapshot",
      config?.canisters["reserve-core"],
      principal?.toText() ?? "anon",
    ],
    queryFn: async () => {
      if (!reserveCore) {
        throw new Error("reserve-core canister is not configured.");
      }
      const [
        reserveConfig,
        intrinsic,
        coverage,
        rawSummary,
        conversionQueue,
        redemptionQueue,
        auditEvents,
        claimable,
      ] = await Promise.all([
        reserveCore.get_config().catch(() => null),
        reserveCore.get_intrinsic_b().catch(() => null),
        reserveCore.get_acquisition_coverage().catch(() => null),
        reserveCore.get_a_liquid_summary().catch(() => []),
        reserveCore.get_conversion_queue().catch(() => []),
        reserveCore.get_redemption_queue().catch(() => null),
        reserveCore.get_audit_events(0n, 100n).catch(() => []),
        principal
          ? Promise.all(
              NON_TTI_CORE_KEYS.map(async (assetKey) => {
                const amount = await reserveCore
                  .get_claimable(principal, assetKindFromKey(assetKey))
                  .catch(() => 0n);
                return { assetKey, amount };
              }),
            )
          : Promise.resolve([]),
      ]);

      const assets: Array<ReserveAssetRow> = rawSummary
        .map(([kind, liquid, free, transit]) => ({
          assetKey: assetKindKey(kind) as NonTtiCoreAsset,
          liquid,
          free,
          transit,
        }))
        .filter((r) => NON_TTI_CORE_KEYS.includes(r.assetKey));

      const recentAuditEvents = auditEvents
        .filter((ev) => /Redemp|Claim|Queue/i.test(ev))
        .slice(-20)
        .reverse();

      return {
        reserveConfig,
        intrinsic,
        coverage,
        assets,
        conversionQueue,
        redemptionQueue,
        claimable: claimable.filter((c) => c.amount > 0n),
        recentAuditEvents,
      };
    },
    enabled: !!reserveCore,
    staleTime: 10_000,
    refetchInterval: 20_000,
  });
}

export interface RedeemTtiInput {
  ttiAmountE8s: bigint;
  payoutAsset: NonTtiCoreAsset;
  ttiFee?: bigint;
  onStep?: (step: "approving" | "redeeming") => void;
}

export function useV24RedeemTtiMutation() {
  const { reserveCore, config, principal, getLedgerActor } = useV24();
  const queryClient = useQueryClient();

  return useMutation<RedemptionReceipt, Error, RedeemTtiInput>({
    mutationFn: async ({ ttiAmountE8s, payoutAsset, ttiFee, onStep }) => {
      if (!reserveCore || !config || !principal) {
        throw new Error("Sign in first.");
      }
      if (ttiAmountE8s <= 0n) {
        throw new Error("Redemption amount must be greater than zero.");
      }
      const reserveCanisterId = config.canisters["reserve-core"];
      if (!reserveCanisterId) {
        throw new Error("reserve-core canister ID is not configured.");
      }
      const ttiLedgerId = resolveLedgerId(config, "TTI");
      if (!ttiLedgerId) {
        throw new Error("TTI ledger canister ID is not configured.");
      }
      const fee = ttiFee ?? V24_ASSETS.TTI.defaultFee;
      onStep?.("approving");
      await ensureSpenderAllowance({
        getLedgerActor,
        owner: principal,
        ledgerId: ttiLedgerId,
        spender: Principal.fromText(reserveCanisterId),
        neededAmount: ttiAmountE8s,
        fee,
        symbol: V24_ASSETS.TTI.symbol,
        decimals: V24_ASSETS.TTI.decimals,
      });

      onStep?.("redeeming");
      const receipt = unwrapDexResult(
        await reserveCore.redeem_tti(
          ttiAmountE8s,
          assetKindFromKey(payoutAsset),
          newClientTxKey(principal),
        ),
      );
      saveStoredRedemptionReceipt(
        reserveCanisterId,
        principal.toText(),
        receipt,
      );
      return receipt;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["v24GuaranteeSnapshot"],
      });
      void queryClient.invalidateQueries({ queryKey: ["v24ReserveConfig"] });
      void queryClient.invalidateQueries({ queryKey: ["v24Valuation"] });
      void queryClient.invalidateQueries({ queryKey: ["walletBalance"] });
      void queryClient.invalidateQueries({
        queryKey: ["v24IndexTransactions"],
      });
      void queryClient.invalidateQueries({ queryKey: ["v24AuditEvents"] });
    },
  });
}

export function useV24ProcessRedemptionQueueMutation() {
  const { reserveCore, principal } = useV24();
  const queryClient = useQueryClient();

  return useMutation<bigint, Error, bigint | undefined>({
    mutationFn: async (maxItems = 10n) => {
      if (!reserveCore || !principal) {
        throw new Error("Sign in first.");
      }
      return unwrapDexResult(
        await reserveCore.process_redemption_queue(maxItems),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["v24GuaranteeSnapshot"],
      });
      void queryClient.invalidateQueries({ queryKey: ["v24Valuation"] });
      void queryClient.invalidateQueries({ queryKey: ["walletBalance"] });
    },
  });
}

export function useV24RetryReserveClaimMutation() {
  const { reserveCore, principal } = useV24();
  const queryClient = useQueryClient();

  return useMutation<bigint, Error, NonTtiCoreAsset>({
    mutationFn: async (assetKey) => {
      if (!reserveCore || !principal) {
        throw new Error("Sign in first.");
      }
      return unwrapDexResult(
        await reserveCore.retry_claim(assetKindFromKey(assetKey)),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["v24GuaranteeSnapshot"],
      });
      void queryClient.invalidateQueries({ queryKey: ["walletBalance"] });
    },
  });
}
