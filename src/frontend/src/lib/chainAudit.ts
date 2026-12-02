import {
  Certificate,
  type HashTree,
  IC_ROOT_KEY,
  type NodeLabel,
  NodeType,
  type NodeValue,
  lookupResultToBuffer,
  reconstruct,
} from "@icp-sdk/core/agent";
import type { Principal } from "@icp-sdk/core/principal";
import type { Block } from "../backend";
import type { IcrcLedgerService } from "../declarations/v24";
import {
  MAX_BLOCKS_PER_CALL,
  decodeTipHashTreeWithTree,
  fromV24Icrc3Block,
  hashBlockValue,
  toHex,
} from "./icrc3Blocks";

/**
 * Public audit of a v2.4 ICRC-3 ledger chain (TTI or IS), computed entirely
 * in the browser. The ledger only serves paginated queries
 * (icrc3_get_blocks, icrc3_get_tip_certificate); every block hash, phash link,
 * and BLS network signature are checked client-side.
 */

export type AuditPhase = "certificate" | "blocks" | "done";

export interface AuditProgress {
  phase: AuditPhase;
  /** Standard blocks hashed and linked so far. */
  verified: bigint;
  /** Standard blocks to verify (lastBlockIndex + 1). */
  total: bigint;
}

export type AuditFailure =
  | { kind: "noCertificate" }
  | { kind: "certificateInvalid"; detail: string }
  | { kind: "certifiedDataMismatch" }
  | { kind: "blockMissing"; index: bigint }
  | { kind: "archived"; index: bigint }
  | { kind: "brokenLink"; index: bigint; expected: string; found: string }
  | { kind: "tipMismatch"; index: bigint; expected: string; found: string }
  | { kind: "network"; detail: string };

/** Link from the first standard block to the last legacy block. */
export type LegacyLink = "linked" | "unlinked" | "none";

export interface AuditReport {
  ok: boolean;
  failure?: AuditFailure;
  /** Always 0n for fresh v2.4 standalone ICRC-3 ledgers. */
  legacyCount: bigint;
  /** Standard blocks whose hash and phash link were checked. */
  verified: bigint;
  lastBlockIndex?: bigint;
  lastBlockHash?: string;
  legacyLink: LegacyLink;
}

export type AuditLedgerActor = Pick<
  IcrcLedgerService,
  "icrc3_get_blocks" | "icrc3_get_tip_certificate"
>;

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().replace(/^0x/i, "");
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function encodeLeb128(value: bigint): Uint8Array {
  const out: number[] = [];
  let rest = value;
  do {
    const byte = Number(rest & 0x7fn);
    rest >>= 7n;
    out.push(rest > 0n ? byte | 0x80 : byte);
  } while (rest > 0n);
  return new Uint8Array(out);
}

/** Fallback tip HashTree when no raw HashTree AST was decoded. */
function tipTree(lastBlockHash: Uint8Array, lastBlockIndex: bigint): HashTree {
  const label = (text: string) => new TextEncoder().encode(text) as NodeLabel;
  const leaf = (bytes: Uint8Array): HashTree => [
    NodeType.Leaf,
    bytes as NodeValue,
  ];
  return [
    NodeType.Fork,
    [NodeType.Labeled, label("last_block_hash"), leaf(lastBlockHash)],
    [
      NodeType.Labeled,
      label("last_block_index"),
      leaf(encodeLeb128(lastBlockIndex)),
    ],
  ];
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Fetch blocks [start, start + length) in pages; throws on a gap or archive. */
async function fetchRange(
  actor: AuditLedgerActor,
  start: bigint,
  length: bigint,
): Promise<Block[]> {
  const result = await actor.icrc3_get_blocks([{ start, length }]);
  if (result.archived_blocks.length > 0) {
    const first = result.archived_blocks[0]?.args[0]?.start ?? start;
    throw { audit: { kind: "archived", index: first } as AuditFailure };
  }
  const byId = new Map(result.blocks.map((b) => [b.id, fromV24Icrc3Block(b)]));
  const out: Block[] = [];
  for (let i = start; i < start + length; i++) {
    const block = byId.get(i);
    if (!block) {
      throw { audit: { kind: "blockMissing", index: i } as AuditFailure };
    }
    out.push(block);
  }
  return out;
}

function auditFailureOf(error: unknown): AuditFailure {
  if (typeof error === "object" && error !== null && "audit" in error) {
    return (error as { audit: AuditFailure }).audit;
  }
  return { kind: "network", detail: errorText(error) };
}

/**
 * Runs the full ICRC-3 audit on a v2.4 ledger canister.
 * `boundaryIndex` is always 0n on v2.4 standalone TTI / IS ledgers.
 */
export async function auditChain(
  actor: AuditLedgerActor,
  canisterId: Principal,
  onProgress: (progress: AuditProgress) => void,
  signal?: AbortSignal,
  rootKey?: Uint8Array,
  verify: CertificateVerifier = verifyCertificate,
): Promise<AuditReport> {
  const legacyCount = 0n;
  let verified = 0n;
  const legacyLink: LegacyLink = "none";
  let lastBlockIndex: bigint | undefined;
  let lastBlockHash: string | undefined;

  const fail = (failure: AuditFailure): AuditReport => ({
    ok: false,
    failure,
    legacyCount,
    verified,
    lastBlockIndex,
    lastBlockHash,
    legacyLink,
  });

  try {
    // 1. Certificate first: it fixes the tip the chain must reach.
    onProgress({ phase: "certificate", verified: 0n, total: 0n });
    const tipOpt = await actor.icrc3_get_tip_certificate();
    const tip = tipOpt[0];
    if (!tip) return fail({ kind: "noCertificate" });

    const tree = decodeTipHashTreeWithTree(tip.hash_tree);
    lastBlockIndex = tree.lastBlockIndex;
    lastBlockHash = toHex(tree.lastBlockHash);

    const verifiedData = await verify(
      tip.certificate,
      canisterId,
      rootKey,
    ).catch((error: unknown) => {
      throw {
        audit: { kind: "certificateInvalid", detail: errorText(error) },
      };
    });
    const rootHash = new Uint8Array(
      await reconstruct(
        tree.hashTree ?? tipTree(tree.lastBlockHash, tree.lastBlockIndex),
      ),
    );
    if (!verifiedData || !equalBytes(verifiedData, rootHash)) {
      return fail({ kind: "certifiedDataMismatch" });
    }

    // 2. Hash and link every block from 0..lastBlockIndex up to the certified tip.
    const total = tree.lastBlockIndex + 1n;
    onProgress({ phase: "blocks", verified: 0n, total });

    let previous: Uint8Array | undefined;
    for (let start = 0n; start <= tree.lastBlockIndex; ) {
      if (signal?.aborted) return fail({ kind: "network", detail: "aborted" });
      const remaining = tree.lastBlockIndex + 1n - start;
      const length =
        remaining < MAX_BLOCKS_PER_CALL ? remaining : MAX_BLOCKS_PER_CALL;
      const blocks = await fetchRange(actor, start, length);
      for (const block of blocks) {
        const phash = phashOf(block);
        if (block.id > 0n) {
          if (!previous || !phash || !equalBytes(phash, previous)) {
            return fail({
              kind: "brokenLink",
              index: block.id,
              expected: previous ? toHex(previous) : "",
              found: phash ? toHex(phash) : "",
            });
          }
        }
        previous = await hashBlockValue(block.block);
        verified += 1n;
      }
      start += length;
      onProgress({ phase: "blocks", verified, total });
    }

    // 3. The last hash must match the certified last_block_hash.
    if (total > 0n && previous && !equalBytes(previous, tree.lastBlockHash)) {
      return fail({
        kind: "tipMismatch",
        index: tree.lastBlockIndex,
        expected: toHex(tree.lastBlockHash),
        found: toHex(previous),
      });
    }

    onProgress({ phase: "done", verified, total });
    return {
      ok: true,
      legacyCount,
      verified,
      lastBlockIndex,
      lastBlockHash,
      legacyLink,
    };
  } catch (error) {
    return fail(auditFailureOf(error));
  }
}

/** The phash field of a standard (Map) block, if any. */
function phashOf(block: Block): Uint8Array | undefined {
  const value = block.block;
  if (value.__kind__ !== "Map") return undefined;
  const entry = value.Map.find(([key]) => key === "phash");
  if (!entry) return undefined;
  const inner = entry[1];
  return inner.__kind__ === "Blob" ? inner.Blob : undefined;
}

/** Returns the certified data of `canisterId` from a verified certificate. */
export type CertificateVerifier = (
  certificate: Uint8Array,
  canisterId: Principal,
  rootKey?: Uint8Array,
) => Promise<Uint8Array | undefined>;

/**
 * Verifies the BLS signature of the certificate against `rootKey` (or IC_ROOT_KEY)
 * and returns the canister's certified data from it.
 */
export async function verifyCertificate(
  certificate: Uint8Array,
  canisterId: Principal,
  rootKey?: Uint8Array,
): Promise<Uint8Array | undefined> {
  const cert = await Certificate.create({
    certificate,
    rootKey: rootKey ?? hexToBytes(IC_ROOT_KEY),
    principal: { canisterId },
    maxAgeInMinutes: 30,
  });
  const buf = lookupResultToBuffer(
    cert.lookup_path(["canister", canisterId.toUint8Array(), "certified_data"]),
  );
  return buf ? new Uint8Array(buf) : undefined;
}
