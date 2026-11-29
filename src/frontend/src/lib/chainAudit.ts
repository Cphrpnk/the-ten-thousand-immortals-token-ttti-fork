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
import type { Block, backendInterface } from "../backend";
import {
  MAX_BLOCKS_PER_CALL,
  decodeTipHashTree,
  hashBlockValue,
  toHex,
} from "./icrc3Blocks";

/**
 * Public audit of the TTTI-T ICRC-3 chain, computed entirely in the browser.
 * The contract only serves paginated queries (icrc3_get_blocks,
 * icrc3_get_tip_certificate, getLegacyBlockInfo); every hash and the network
 * signature are checked here, so the audit does not trust the canister.
 *
 * Steps:
 * 1. Verify the network (BLS) signature of the tip certificate against the IC
 *    root key, and that the canister's certified data equals the root hash of
 *    the served hash tree (last_block_hash, last_block_index).
 * 2. Download blocks legacyBoundary..lastBlockIndex by pages of 100, hash each
 *    block (ICRC-3 representation-independent hash) and check that every
 *    block's phash equals the hash of the block before it.
 * 3. Check that the hash of the last block equals the certified hash.
 *
 * Blocks below the legacy boundary come from the test versions (old text
 * format, not chained); they are counted apart, never verified. The link from
 * the first standard block to the last legacy block is reported separately.
 */

export type AuditPhase = "certificate" | "blocks" | "done";

export interface AuditProgress {
  phase: AuditPhase;
  /** Standard blocks hashed and linked so far. */
  verified: bigint;
  /** Standard blocks to verify (lastBlockIndex + 1 - boundary). */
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
  /** Blocks below the boundary, old format, not verified. */
  legacyCount: bigint;
  /** Standard blocks whose hash and phash link were checked. */
  verified: bigint;
  lastBlockIndex?: bigint;
  lastBlockHash?: string;
  legacyLink: LegacyLink;
}

type AuditActor = Pick<
  backendInterface,
  | "icrc3_get_blocks"
  | "icrc3_get_tip_certificate"
  | "getLegacyBlockInfo"
  | "ledger_id"
>;

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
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

/** The tip hash tree as an IC HashTree: fork of the two labelled leaves. */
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
  actor: AuditActor,
  start: bigint,
  length: bigint,
): Promise<Block[]> {
  const result = await actor.icrc3_get_blocks([{ start, length }]);
  if (result.archived_blocks.length > 0) {
    const first = result.archived_blocks[0]?.args[0]?.start ?? start;
    throw { audit: { kind: "archived", index: first } as AuditFailure };
  }
  const byId = new Map(result.blocks.map((b) => [b.id, b]));
  const out: Block[] = [];
  for (let i = start; i < start + length; i++) {
    const block = byId.get(i);
    if (!block)
      throw { audit: { kind: "blockMissing", index: i } as AuditFailure };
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
 * Runs the full audit. `onProgress` is called after each page; `signal`
 * stops the audit between pages (the report then carries a network failure
 * "aborted").
 */
export async function auditChain(
  actor: AuditActor,
  onProgress: (progress: AuditProgress) => void,
  signal?: AbortSignal,
  verify: CertificateVerifier = verifyCertificate,
): Promise<AuditReport> {
  let legacyCount = 0n;
  let verified = 0n;
  let legacyLink: LegacyLink = "none";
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
    const [tip, legacy, canisterId] = await Promise.all([
      actor.icrc3_get_tip_certificate(),
      actor.getLegacyBlockInfo(),
      actor.ledger_id(),
    ]);
    legacyCount = legacy.boundaryIndex;
    if (!tip) return fail({ kind: "noCertificate" });

    const tree = decodeTipHashTree(tip.hash_tree);
    lastBlockIndex = tree.lastBlockIndex;
    lastBlockHash = toHex(tree.lastBlockHash);

    const verifiedData = await verify(tip.certificate, canisterId).catch(
      (error: unknown) => {
        throw {
          audit: { kind: "certificateInvalid", detail: errorText(error) },
        };
      },
    );
    const rootHash = await reconstruct(
      tipTree(tree.lastBlockHash, tree.lastBlockIndex),
    );
    if (!verifiedData || !equalBytes(verifiedData, rootHash)) {
      return fail({ kind: "certifiedDataMismatch" });
    }

    // 2. Hash and link every standard block up to the certified tip.
    const boundary = legacy.boundaryIndex;
    const total =
      tree.lastBlockIndex + 1n > boundary
        ? tree.lastBlockIndex + 1n - boundary
        : 0n;
    onProgress({ phase: "blocks", verified: 0n, total });

    let previous: Uint8Array | undefined;
    if (boundary > 0n && total > 0n) {
      const [lastLegacy] = await fetchRange(actor, boundary - 1n, 1n);
      if (lastLegacy) previous = await hashBlockValue(lastLegacy.block);
    }

    for (let start = boundary; start <= tree.lastBlockIndex; ) {
      if (signal?.aborted) return fail({ kind: "network", detail: "aborted" });
      const remaining = tree.lastBlockIndex + 1n - start;
      const length =
        remaining < MAX_BLOCKS_PER_CALL ? remaining : MAX_BLOCKS_PER_CALL;
      const blocks = await fetchRange(actor, start, length);
      for (const block of blocks) {
        const phash = phashOf(block);
        if (block.id === boundary) {
          // First standard block: its phash points to the last legacy block.
          legacyLink =
            previous && phash && equalBytes(phash, previous)
              ? "linked"
              : boundary > 0n
                ? "unlinked"
                : "none";
        } else if (!previous || !phash || !equalBytes(phash, previous)) {
          return fail({
            kind: "brokenLink",
            index: block.id,
            expected: previous ? toHex(previous) : "",
            found: phash ? toHex(phash) : "",
          });
        }
        previous = await hashBlockValue(block.block);
        verified += 1n;
      }
      start += length;
      onProgress({ phase: "blocks", verified, total });
    }

    // 3. The last hash must be the certified one.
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
) => Promise<Uint8Array | undefined>;

/**
 * Verifies the BLS signature of the certificate against the IC root key and
 * returns the canister's certified data from it.
 */
export async function verifyCertificate(
  certificate: Uint8Array,
  canisterId: Principal,
): Promise<Uint8Array | undefined> {
  const cert = await Certificate.create({
    certificate,
    rootKey: hexToBytes(IC_ROOT_KEY),
    principal: { canisterId },
    maxAgeInMinutes: 30,
  });
  return lookupResultToBuffer(
    cert.lookup_path(["canister", canisterId.toUint8Array(), "certified_data"]),
  );
}
