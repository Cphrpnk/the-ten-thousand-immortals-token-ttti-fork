import { Principal } from "@icp-sdk/core/principal";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  GuarantorStatusView,
  LendingConfig,
  LendingRiskContext,
  LoanHealthView,
  LoanRecord,
  MachineStatusView,
  ProtocolPhase,
  ReserveConfig,
  ReserveExcessView,
  SelfFinancedQuoteView,
} from "../declarations/v24";
import {
  type CoreAssetKey,
  NON_TTI_CORE_KEYS,
  V24_ASSETS,
  V24_CORE_ASSET_ORDER,
  assetKindFromKey,
  newClientTxKey,
  resolveLedgerId,
  unwrapDexResult,
} from "../lib/v24";
import { ensureSpenderAllowance, useV24 } from "./useV24";

export type NonTtiCoreAsset = Exclude<CoreAssetKey, "TTI">;

export interface V24LoansSnapshot {
  lendingConfig: LendingConfig | null;
  reserveConfig: ReserveConfig | null;
  riskContext: LendingRiskContext | null;
  reserveExcess: ReserveExcessView | null;
  machineStatus: MachineStatusView | null;
  loans: Array<LoanRecord>;
  collateralBalances: Array<{ assetKey: CoreAssetKey; amount: bigint }>;
  isEscrowBalance: bigint;
  guarantorStatus: GuarantorStatusView | null;
  claimableIs: bigint;
  claimableAssets: Array<{ assetKey: NonTtiCoreAsset; amount: bigint }>;
  auditEvents: Array<string>;
}

export function isLendingPhaseActive(
  phase: ProtocolPhase | undefined,
): boolean {
  if (!phase) return false;
  return (
    "Phase3Credit" in phase ||
    "Phase4YieldAssets" in phase ||
    "PhaseEMachines" in phase
  );
}

export function phaseLabel(phase: ProtocolPhase | undefined): string {
  if (!phase) return "Unknown";
  if ("Phase1Launch" in phase) return "Phase 1 · Launch";
  if ("Phase2Auctions" in phase) return "Phase 2 · Auctions";
  if ("Phase3Credit" in phase) return "Phase 3 · Credit";
  if ("Phase4YieldAssets" in phase) return "Phase 4 · Yield Assets";
  if ("PhaseEMachines" in phase) return "Phase E · Machines";
  return "Unknown";
}

export function useV24LoansSnapshot() {
  const { lendingCore, reserveCore, principal, config } = useV24();

  return useQuery<V24LoansSnapshot>({
    queryKey: [
      "v24LoansSnapshot",
      config?.canisters["lending-core"],
      config?.canisters["reserve-core"],
      principal?.toText() ?? "anon",
    ],
    queryFn: async () => {
      if (!lendingCore) {
        throw new Error("lending-core canister is not configured.");
      }

      const [
        lendingConfig,
        reserveConfig,
        riskContext,
        reserveExcess,
        machineStatus,
        loans,
        auditEvents,
        userData,
      ] = await Promise.all([
        lendingCore.get_config().catch(() => null),
        reserveCore
          ? reserveCore.get_config().catch(() => null)
          : Promise.resolve(null),
        reserveCore
          ? reserveCore
              .get_lending_risk_context({ CkBtc: null })
              .catch(() => null)
          : Promise.resolve(null),
        reserveCore
          ? reserveCore.get_reserve_excess_e().catch(() => null)
          : Promise.resolve(null),
        lendingCore
          .get_machine_status(principal ? [principal] : [])
          .catch(() => null),
        lendingCore.list_loans(principal ? [principal] : []).catch(() => []),
        lendingCore.get_audit_events(0n, 40n).catch(() => []),
        principal
          ? Promise.all([
              Promise.all(
                V24_CORE_ASSET_ORDER.map(async (assetKey) => {
                  const amount = await lendingCore
                    .get_collateral_balance(
                      principal,
                      assetKindFromKey(assetKey),
                    )
                    .catch(() => 0n);
                  return { assetKey, amount };
                }),
              ),
              lendingCore.get_is_escrow_balance(principal).catch(() => 0n),
              lendingCore.get_guarantor_status(principal).catch(() => null),
              lendingCore.get_claimable_is(principal).catch(() => 0n),
              Promise.all(
                NON_TTI_CORE_KEYS.map(async (assetKey) => {
                  const amount = await lendingCore
                    .get_claimable(principal, assetKindFromKey(assetKey))
                    .catch(() => 0n);
                  return { assetKey, amount };
                }),
              ),
            ])
          : Promise.resolve(null),
      ]);

      return {
        lendingConfig,
        reserveConfig,
        riskContext,
        reserveExcess,
        machineStatus,
        loans: [...loans].sort((a, b) => Number(b.id - a.id)),
        collateralBalances: userData ? userData[0] : [],
        isEscrowBalance: userData ? userData[1] : 0n,
        guarantorStatus: userData ? userData[2] : null,
        claimableIs: userData ? userData[3] : 0n,
        claimableAssets: userData
          ? userData[4].filter((x) => x.amount > 0n)
          : [],
        auditEvents: [...auditEvents].reverse(),
      };
    },
    enabled: !!lendingCore,
    staleTime: 10_000,
    refetchInterval: 25_000,
  });
}

function invalidateLending(queryClient: ReturnType<typeof useQueryClient>) {
  for (const key of [
    "v24LoansSnapshot",
    "v24ReserveConfig",
    "v24Valuation",
    "walletBalance",
    "v24EscrowBalances",
    "v24IndexTransactions",
    "v24SeizureStats",
    "v24SeizedIsAuctions",
    "v24GuaranteeSnapshot",
    "v24AuditEvents",
  ]) {
    void queryClient.invalidateQueries({ queryKey: [key] });
  }
}

export function useV24DepositCollateralMutation() {
  const { lendingCore, config, principal, getLedgerActor } = useV24();
  const queryClient = useQueryClient();

  return useMutation<
    bigint,
    Error,
    { assetKey: CoreAssetKey; amount: bigint; fee?: bigint }
  >({
    mutationFn: async ({ assetKey, amount, fee }) => {
      if (!lendingCore || !config || !principal) {
        throw new Error("Sign in first.");
      }
      if (amount <= 0n) {
        throw new Error("Deposit amount must be greater than zero.");
      }
      const lendingId = config.canisters["lending-core"];
      const ledgerId = resolveLedgerId(config, assetKey);
      if (!lendingId || !ledgerId) {
        throw new Error(`${assetKey} or lending-core ledger not configured.`);
      }
      await ensureSpenderAllowance({
        getLedgerActor,
        owner: principal,
        ledgerId,
        spender: Principal.fromText(lendingId),
        neededAmount: amount,
        fee: fee ?? V24_ASSETS[assetKey].defaultFee,
        symbol: V24_ASSETS[assetKey].symbol,
        decimals: V24_ASSETS[assetKey].decimals,
      });
      return unwrapDexResult(
        await lendingCore.deposit_collateral(
          assetKindFromKey(assetKey),
          amount,
          newClientTxKey(principal),
        ),
      );
    },
    onSuccess: () => invalidateLending(queryClient),
  });
}

export function useV24WithdrawCollateralMutation() {
  const { lendingCore, principal } = useV24();
  const queryClient = useQueryClient();

  return useMutation<bigint, Error, { assetKey: CoreAssetKey; amount: bigint }>(
    {
      mutationFn: async ({ assetKey, amount }) => {
        if (!lendingCore || !principal) {
          throw new Error("Sign in first.");
        }
        return unwrapDexResult(
          await lendingCore.withdraw_collateral(
            assetKindFromKey(assetKey),
            amount,
          ),
        );
      },
      onSuccess: () => invalidateLending(queryClient),
    },
  );
}

export function useV24DepositIsEscrowMutation() {
  const { lendingCore, config, principal, getLedgerActor } = useV24();
  const queryClient = useQueryClient();

  return useMutation<bigint, Error, { amount: bigint; asGuarantor: boolean }>({
    mutationFn: async ({ amount, asGuarantor }) => {
      if (!lendingCore || !config || !principal) {
        throw new Error("Sign in first.");
      }
      if (amount <= 0n) {
        throw new Error("IS deposit amount must be greater than zero.");
      }
      const lendingId = config.canisters["lending-core"];
      const isLedgerId = resolveLedgerId(config, "IS");
      if (!lendingId || !isLedgerId) {
        throw new Error("IS ledger or lending-core not configured.");
      }
      await ensureSpenderAllowance({
        getLedgerActor,
        owner: principal,
        ledgerId: isLedgerId,
        spender: Principal.fromText(lendingId),
        neededAmount: amount,
        fee: V24_ASSETS.IS.defaultFee,
        symbol: V24_ASSETS.IS.symbol,
        decimals: V24_ASSETS.IS.decimals,
      });
      return unwrapDexResult(
        await lendingCore.deposit_is(
          amount,
          asGuarantor,
          newClientTxKey(principal),
        ),
      );
    },
    onSuccess: () => invalidateLending(queryClient),
  });
}

export function useV24WithdrawIsEscrowMutation() {
  const { lendingCore, principal } = useV24();
  const queryClient = useQueryClient();

  return useMutation<bigint, Error, { amount: bigint; asGuarantor: boolean }>({
    mutationFn: async ({ amount, asGuarantor }) => {
      if (!lendingCore || !principal) {
        throw new Error("Sign in first.");
      }
      if (asGuarantor) {
        return unwrapDexResult(
          await lendingCore.request_guarantor_exit(amount),
        );
      }
      return unwrapDexResult(await lendingCore.withdraw_is(amount));
    },
    onSuccess: () => invalidateLending(queryClient),
  });
}

export function useV24OriginateLoanMutation() {
  const { lendingCore, principal } = useV24();
  const queryClient = useQueryClient();

  return useMutation<
    LoanRecord,
    Error,
    {
      debtAsset: NonTtiCoreAsset;
      amount: bigint;
      collateral: Array<[CoreAssetKey, bigint]>;
      pledgedIs: bigint;
      guarantorText?: string;
      durationDays: number;
    }
  >({
    mutationFn: async ({
      debtAsset,
      amount,
      collateral,
      pledgedIs,
      guarantorText,
      durationDays,
    }) => {
      if (!lendingCore || !principal) {
        throw new Error("Sign in first.");
      }
      const guarantorOpt: [] | [Principal] = guarantorText?.trim()
        ? [Principal.fromText(guarantorText.trim())]
        : [];
      const durationNs = BigInt(durationDays) * 86_400n * 1_000_000_000n;
      return unwrapDexResult(
        await lendingCore.originate_loan(
          assetKindFromKey(debtAsset),
          amount,
          collateral.map(([k, v]) => [assetKindFromKey(k), v]),
          pledgedIs,
          guarantorOpt,
          durationNs,
          newClientTxKey(principal),
        ),
      );
    },
    onSuccess: () => invalidateLending(queryClient),
  });
}

export function useV24SelfFinancedQuoteMutation() {
  const { lendingCore } = useV24();

  return useMutation<
    SelfFinancedQuoteView,
    Error,
    { isPledged: bigint; wantAUsdE8s: bigint; wantBUsdE8s: bigint }
  >({
    mutationFn: async ({ isPledged, wantAUsdE8s, wantBUsdE8s }) => {
      if (!lendingCore) {
        throw new Error("lending-core canister is not configured.");
      }
      return unwrapDexResult(
        await lendingCore.get_self_financed_quote(
          isPledged,
          wantAUsdE8s,
          wantBUsdE8s,
        ),
      );
    },
  });
}

export function useV24OriginateSelfFinancedLoanMutation() {
  const { lendingCore, principal } = useV24();
  const queryClient = useQueryClient();

  return useMutation<
    LoanRecord,
    Error,
    {
      isPledged: bigint;
      wantAAmount: bigint;
      trancheAAsset: NonTtiCoreAsset;
      wantBAmount: bigint;
      trancheBAsset: NonTtiCoreAsset;
      durationDays: number;
    }
  >({
    mutationFn: async ({
      isPledged,
      wantAAmount,
      trancheAAsset,
      wantBAmount,
      trancheBAsset,
      durationDays,
    }) => {
      if (!lendingCore || !principal) {
        throw new Error("Sign in first.");
      }
      const durationNs = BigInt(durationDays) * 86_400n * 1_000_000_000n;
      return unwrapDexResult(
        await lendingCore.originate_self_financed_loan(
          isPledged,
          wantAAmount,
          assetKindFromKey(trancheAAsset),
          wantBAmount,
          assetKindFromKey(trancheBAsset),
          durationNs,
          newClientTxKey(principal),
        ),
      );
    },
    onSuccess: () => invalidateLending(queryClient),
  });
}

export function useV24RepayLoanMutation() {
  const { lendingCore, config, principal, getLedgerActor } = useV24();
  const queryClient = useQueryClient();

  return useMutation<
    LoanRecord,
    Error,
    {
      loanId: bigint;
      repayAsset: NonTtiCoreAsset;
      amount: bigint;
      fee?: bigint;
    }
  >({
    mutationFn: async ({ loanId, repayAsset, amount, fee }) => {
      if (!lendingCore || !config || !principal) {
        throw new Error("Sign in first.");
      }
      const lendingId = config.canisters["lending-core"];
      const ledgerId = resolveLedgerId(config, repayAsset);
      if (!lendingId || !ledgerId) {
        throw new Error(`${repayAsset} or lending-core ledger not configured.`);
      }
      await ensureSpenderAllowance({
        getLedgerActor,
        owner: principal,
        ledgerId,
        spender: Principal.fromText(lendingId),
        neededAmount: amount,
        fee: fee ?? V24_ASSETS[repayAsset].defaultFee,
        symbol: V24_ASSETS[repayAsset].symbol,
        decimals: V24_ASSETS[repayAsset].decimals,
      });
      return unwrapDexResult(
        await lendingCore.repay_loan(
          loanId,
          assetKindFromKey(repayAsset),
          amount,
          newClientTxKey(principal),
        ),
      );
    },
    onSuccess: () => invalidateLending(queryClient),
  });
}

export function useV24CheckLoanHealthMutation() {
  const { lendingCore } = useV24();
  const queryClient = useQueryClient();

  return useMutation<LoanHealthView, Error, bigint>({
    mutationFn: async (loanId) => {
      if (!lendingCore) {
        throw new Error("lending-core canister is not configured.");
      }
      return unwrapDexResult(await lendingCore.check_loan_health(loanId));
    },
    onSuccess: () => invalidateLending(queryClient),
  });
}

export function useV24LiquidateOrSeizeLoanMutation() {
  const { lendingCore, principal } = useV24();
  const queryClient = useQueryClient();

  return useMutation<bigint, Error, bigint>({
    mutationFn: async (loanId) => {
      if (!lendingCore || !principal) {
        throw new Error("Sign in first.");
      }
      return unwrapDexResult(await lendingCore.liquidate_or_seize_loan(loanId));
    },
    onSuccess: () => invalidateLending(queryClient),
  });
}

export function useV24JoinMachineMutation() {
  const { lendingCore, config, principal, getLedgerActor } = useV24();
  const queryClient = useQueryClient();

  return useMutation<bigint, Error, bigint>({
    mutationFn: async (amountIs) => {
      if (!lendingCore || !config || !principal) {
        throw new Error("Sign in first.");
      }
      const lendingId = config.canisters["lending-core"];
      const isLedgerId = resolveLedgerId(config, "IS");
      if (!lendingId || !isLedgerId) {
        throw new Error("IS ledger or lending-core not configured.");
      }
      await ensureSpenderAllowance({
        getLedgerActor,
        owner: principal,
        ledgerId: isLedgerId,
        spender: Principal.fromText(lendingId),
        neededAmount: amountIs,
        fee: V24_ASSETS.IS.defaultFee,
        symbol: V24_ASSETS.IS.symbol,
        decimals: V24_ASSETS.IS.decimals,
      });
      return unwrapDexResult(
        await lendingCore.join_lending_machine(
          amountIs,
          newClientTxKey(principal),
        ),
      );
    },
    onSuccess: () => invalidateLending(queryClient),
  });
}

export function useV24RequestMachineExitMutation() {
  const { lendingCore, principal } = useV24();
  const queryClient = useQueryClient();

  return useMutation<bigint, Error, bigint>({
    mutationFn: async (shares) => {
      if (!lendingCore || !principal) {
        throw new Error("Sign in first.");
      }
      return unwrapDexResult(await lendingCore.request_machine_exit(shares));
    },
    onSuccess: () => invalidateLending(queryClient),
  });
}

export function useV24ClaimMachineInterestMutation() {
  const { lendingCore, principal } = useV24();
  const queryClient = useQueryClient();

  return useMutation<bigint, Error, NonTtiCoreAsset>({
    mutationFn: async (assetKey) => {
      if (!lendingCore || !principal) {
        throw new Error("Sign in first.");
      }
      return unwrapDexResult(
        await lendingCore.claim_machine_interest(assetKindFromKey(assetKey)),
      );
    },
    onSuccess: () => invalidateLending(queryClient),
  });
}

export function useV24ClaimLendingPayoutsMutation() {
  const { lendingCore, principal } = useV24();
  const queryClient = useQueryClient();

  return useMutation<
    bigint,
    Error,
    { kind: "IS" } | { kind: "ASSET"; assetKey: NonTtiCoreAsset }
  >({
    mutationFn: async (input) => {
      if (!lendingCore || !principal) {
        throw new Error("Sign in first.");
      }
      if (input.kind === "IS") {
        return unwrapDexResult(await lendingCore.claim_is_payout());
      }
      return unwrapDexResult(
        await lendingCore.claim_lending_payout(
          assetKindFromKey(input.assetKey),
        ),
      );
    },
    onSuccess: () => invalidateLending(queryClient),
  });
}
