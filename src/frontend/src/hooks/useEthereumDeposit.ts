import { useCallback, useEffect, useRef, useState } from "react";
import {
  EthError,
  MAINNET_CHAIN_ID,
  ethCall,
  getChainId,
  getEthereumProvider,
  sendTransaction,
  toEthError,
  toQuantity,
  waitForReceipt,
} from "../lib/ethereum";
import {
  encodeAllowance,
  encodeApprove,
  encodeDepositErc20,
  encodeDepositEth,
} from "../lib/ethereumCalldata";

export type StepStatus = "pending" | "active" | "done" | "skipped" | "failed";

export interface DepositRun {
  phase: "idle" | "running" | "sent" | "failed";
  /** USDT only: clears a previous non-zero allowance first. */
  reset: StepStatus;
  approve: StepStatus;
  deposit: StepStatus;
  /** True while a sent approval is waiting to be mined. */
  confirming: boolean;
  approveHash: string | null;
  depositHash: string | null;
  error: EthError | null;
}

export const IDLE_RUN: DepositRun = {
  phase: "idle",
  reset: "skipped",
  approve: "pending",
  deposit: "pending",
  confirming: false,
  approveHash: null,
  depositHash: null,
  error: null,
};

export interface DepositRequest {
  account: string;
  native: boolean;
  /** USDT rejects a new approval while an allowance is left. */
  usdt: boolean;
  helper: string;
  tokenContract: string;
  principalBytes32: string;
  subaccountBytes32: string;
  amount: bigint;
}

/**
 * Sends one Ethereum deposit through the wallet: ETH goes straight to the
 * helper; an ERC-20 first needs an approval, skipped when the allowance
 * already covers the amount. The user confirms each step and pays the gas.
 */
export function useEthereumDeposit(onSent: (hash: string) => void) {
  const [run, setRun] = useState<DepositRun>(IDLE_RUN);
  const alive = useRef(true);
  const onSentRef = useRef(onSent);
  onSentRef.current = onSent;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const start = useCallback(async (req: DepositRequest) => {
    const patch = (next: Partial<DepositRun>) => {
      if (alive.current) setRun((prev) => ({ ...prev, ...next }));
    };
    const cancelled = () => !alive.current;
    let active: "reset" | "approve" | "deposit" = req.native
      ? "deposit"
      : "approve";
    setRun({
      ...IDLE_RUN,
      phase: "running",
      approve: req.native ? "skipped" : "pending",
    });
    try {
      const provider = getEthereumProvider();
      if (!provider) throw new EthError("noWallet");
      if ((await getChainId(provider)) !== MAINNET_CHAIN_ID) {
        throw new EthError("wrongNetwork");
      }
      const approveTx = async (amount: bigint) => {
        const hash = await sendTransaction(provider, {
          from: req.account,
          to: req.tokenContract,
          data: encodeApprove(req.helper, amount),
        });
        patch({ confirming: true });
        await waitForReceipt(provider, hash, cancelled);
        patch({ confirming: false });
        return hash;
      };

      if (!req.native) {
        const allowance = await ethCall(
          provider,
          req.tokenContract,
          encodeAllowance(req.account, req.helper),
        );
        if (allowance >= req.amount) {
          patch({ approve: "skipped" });
        } else {
          if (allowance > 0n && req.usdt) {
            active = "reset";
            patch({ reset: "active" });
            await approveTx(0n);
            patch({ reset: "done" });
          }
          active = "approve";
          patch({ approve: "active" });
          const approveHash = await approveTx(req.amount);
          patch({ approve: "done", approveHash });
        }
      }

      active = "deposit";
      patch({ deposit: "active" });
      const hash = await sendTransaction(provider, {
        from: req.account,
        to: req.helper,
        data: req.native
          ? encodeDepositEth(req.principalBytes32, req.subaccountBytes32)
          : encodeDepositErc20(
              req.tokenContract,
              req.amount,
              req.principalBytes32,
              req.subaccountBytes32,
            ),
        ...(req.native ? { value: toQuantity(req.amount) } : {}),
      });
      patch({ deposit: "done", depositHash: hash, phase: "sent" });
      onSentRef.current(hash);
    } catch (error) {
      const failure = toEthError(error);
      if (failure.kind === "cancelled") return;
      const next: Partial<DepositRun> = {
        phase: "failed",
        error: failure,
        confirming: false,
      };
      next[active] = "failed";
      patch(next);
    }
  }, []);

  const reset = useCallback(() => setRun(IDLE_RUN), []);

  return { run, start, reset };
}
