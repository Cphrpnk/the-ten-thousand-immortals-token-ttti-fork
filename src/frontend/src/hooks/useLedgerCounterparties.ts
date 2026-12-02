import type { Principal } from "@icp-sdk/core/principal";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Account__3, DexToken } from "../backend";
import type { IcrcIndexActor, IcrcLedgerActor } from "../declarations/v24";
import {
  INDEX_BY_LEDGER,
  INDEX_MAX_RESULTS,
  type LedgerCounterparty,
  mergeCounterparties,
  readIcpCounterparties,
  readIcrcIndexCounterparties,
} from "../lib/ledgerIndex";
import { ICP_LEDGER_ID } from "../lib/token";
import { resolveIndexId, resolveLedgerId } from "../lib/v24";
import { useV24, useV24Config } from "./useV24";

export type { LedgerCounterparty };

const CK_LEDGERS = Object.keys(INDEX_BY_LEDGER).filter(
  (id) => id !== ICP_LEDGER_ID,
);

export interface LedgerCounterpartiesState {
  /** Deduplicated counterparties, latest interaction first. */
  counterparties: Array<LedgerCounterparty>;
  isLoading: boolean;
  /** At least one index failed; `counterparties` holds the rest. */
  isError: boolean;
  /** Ledgers whose index failed: canister IDs, "ttti" / "is". */
  failedLedgers: Array<string>;
  refetch: () => void;
}

async function readStandaloneIndexCounterparties(
  index: IcrcIndexActor,
  ledger: IcrcLedgerActor,
  ledgerId: string,
  owner: Principal,
): Promise<Array<LedgerCounterparty>> {
  const [res, mintingOpt] = await Promise.all([
    index.get_account_transactions({
      account: { owner, subaccount: [] },
      start: [],
      max_results: INDEX_MAX_RESULTS,
    }),
    ledger.icrc1_minting_account().catch(() => [] as []),
  ]);
  if ("Err" in res) throw new Error(res.Err.message);

  const mintingOwner = mintingOpt[0]?.owner.toText();
  const self = owner.toText();
  const out = new Map<string, LedgerCounterparty>();

  const collect = (p: Principal, ts: bigint) => {
    const text = p.toText();
    if (text === self || text === mintingOwner || p.isAnonymous()) return;
    const existing = out.get(text);
    if (!existing) {
      out.set(text, { principal: p, lastTimestamp: ts, tokens: [ledgerId] });
      return;
    }
    if (ts > existing.lastTimestamp) existing.lastTimestamp = ts;
    if (!existing.tokens.includes(ledgerId)) existing.tokens.push(ledgerId);
  };

  for (const { transaction } of res.Ok.transactions) {
    const transfer = transaction.transfer[0];
    if (!transfer) continue;
    const fromSelf = transfer.from.owner.toText() === self;
    const toSelf = transfer.to.owner.toText() === self;
    if (fromSelf && !toSelf) collect(transfer.to.owner, transaction.timestamp);
    else if (toSelf && !fromSelf) {
      collect(transfer.from.owner, transaction.timestamp);
    }
  }

  return [...out.values()];
}

/**
 * Recent counterparties of `owner` read from standalone v2.4 `tti-index` and
 * `is-index`, plus mainnet pay-token indexes when not on local replica.
 */
export function useLedgerCounterparties(
  owner: Principal | undefined,
  knownPrincipals: Array<Principal> = [],
): LedgerCounterpartiesState {
  const { config, getIndexActor, getLedgerActor } = useV24();
  const ownerText = owner?.toText();
  const enabled = !!owner && !!config;
  const isLocal = Boolean(config?.isLocal);

  const ttiIndexId = config ? resolveIndexId(config, "TTI") : undefined;
  const ttiLedgerId = config ? resolveLedgerId(config, "TTI") : undefined;
  const isIndexId = config ? resolveIndexId(config, "IS") : undefined;
  const isLedgerId = config ? resolveLedgerId(config, "IS") : undefined;

  const icrcResults = useQueries({
    queries: [
      {
        queryKey: ["ledgerCounterparties", "tti", ttiIndexId, ownerText],
        queryFn: async () => {
          if (!ttiIndexId || !ttiLedgerId || !owner) return [];
          const [index, ledger] = await Promise.all([
            getIndexActor(ttiIndexId),
            getLedgerActor(ttiLedgerId, false),
          ]);
          return readStandaloneIndexCounterparties(
            index,
            ledger,
            ttiLedgerId,
            owner,
          );
        },
        enabled: enabled && !!ttiIndexId && !!ttiLedgerId,
        staleTime: 60_000,
      },
      {
        queryKey: ["ledgerCounterparties", "is", isIndexId, ownerText],
        queryFn: async () => {
          if (!isIndexId || !isLedgerId || !owner) return [];
          const [index, ledger] = await Promise.all([
            getIndexActor(isIndexId),
            getLedgerActor(isLedgerId, false),
          ]);
          return readStandaloneIndexCounterparties(
            index,
            ledger,
            isLedgerId,
            owner,
          );
        },
        enabled: enabled && !!isIndexId && !!isLedgerId,
        staleTime: 60_000,
      },
      ...CK_LEDGERS.map((ledgerId) => ({
        queryKey: ["ledgerCounterparties", ledgerId, ownerText],
        queryFn: async () => {
          if (!owner) throw new Error("No account");
          return readIcrcIndexCounterparties(ledgerId, owner);
        },
        // Mainnet ck* index canisters do not exist on local replica.
        enabled: enabled && !isLocal,
        staleTime: 60_000,
      })),
    ],
  });

  const { data: contractText } = useContractPrincipalText();
  const notContract = (p: Principal) =>
    contractText === undefined || p.toText() !== contractText;

  const icrcPrincipals = icrcResults
    .flatMap((r) => (r.data ?? []).map((c) => c.principal))
    .filter(notContract);
  const knownForIcp = [...knownPrincipals, ...icrcPrincipals].filter(
    notContract,
  );
  const knownKey = knownForIcp
    .map((p) => p.toText())
    .sort()
    .filter((text, i, all) => all.indexOf(text) === i);
  const knownJoined = knownKey.join(",");

  const [icpResult] = useQueries({
    queries: [
      {
        queryKey: [
          "ledgerCounterparties",
          ICP_LEDGER_ID,
          ownerText,
          knownJoined,
        ],
        queryFn: async () => {
          if (!owner) throw new Error("No account");
          const icp = await readIcpCounterparties(owner, knownForIcp);
          return icp.filter((c) => notContract(c.principal));
        },
        enabled: enabled && !isLocal && icrcResults.every((r) => !r.isLoading),
        staleTime: 60_000,
      },
    ],
  });

  const all = [...icrcResults, icpResult];
  const ledgerOrder = ["tti", "is", ...CK_LEDGERS, ICP_LEDGER_ID];
  const dataStamp = all.map((r) => r.dataUpdatedAt).join(",");

  // biome-ignore lint/correctness/useExhaustiveDependencies: recomputed when any query's data or the contract principal changes
  const counterparties = useMemo(
    () =>
      mergeCounterparties(all.map((r) => r.data ?? [])).filter((c) =>
        notContract(c.principal),
      ),
    [dataStamp, contractText],
  );

  const failedLedgers = all.flatMap((r, i) =>
    r.isError ? [ledgerOrder[i]] : [],
  );

  return {
    counterparties,
    isLoading: enabled && all.some((r) => r.isLoading),
    isError: failedLedgers.length > 0,
    failedLedgers,
    refetch: () => {
      for (const r of all) void r.refetch();
    },
  };
}

/** Text of the primary v2.4 dex-core canister principal. */
export function useContractPrincipalText() {
  const config = useV24Config();
  return {
    data: config?.canisters["dex-core"],
  };
}

/** One DEX token's custody account held by the contract. */
export interface DexCustodyAccount {
  token: DexToken;
  account: Account__3;
}

/** Legacy custody account list; unused in v2.4 where escrow lives in dex-core. */
export function useDexCustodyAccounts() {
  return useQuery<Array<DexCustodyAccount>>({
    queryKey: ["ledgerCounterparties", "dexCustodyAccounts"],
    queryFn: async () => [],
    enabled: false,
    staleTime: Number.POSITIVE_INFINITY,
  });
}
