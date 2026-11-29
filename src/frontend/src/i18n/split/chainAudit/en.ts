const en = {
  title: "Verify the chain",
  description:
    "Your browser downloads every block, recalculates each hash, checks that each block points to the hash of the one before it, then checks the network signature on the last block. The contract computes nothing; the check does not rely on it.",
  button: "Verify the chain",
  running: "Verifying…",
  stop: "Stop",
  again: "Verify again",
  phaseCertificate: "Checking the network signature…",
  progress: (done: string, total: string) =>
    `${done} of ${total} blocks verified`,
  ok: (count: string, last: string) =>
    `Chain intact: ${count} blocks verified up to block ${last}. The hash of the last block matches the certificate signed by the network.`,
  legacy: (count: string, last: string) =>
    `Blocks 0 to ${last} (${count} blocks) come from the test versions: old format, not chained, not verified.`,
  legacyLinked:
    "The first block in the standard format points to the hash of the last old-format block.",
  legacyUnlinked:
    "The first block in the standard format does not point to the hash of the last old-format block.",
  failNoCertificate:
    "The ledger returned no tip certificate. The chain cannot be checked against the network signature.",
  failCertificate: (detail: string) =>
    `The network signature of the tip certificate is invalid. Details: ${detail}`,
  failCertifiedData:
    "The certificate signed by the network does not match the tip served by the ledger.",
  failBlockMissing: (index: string) =>
    `Block ${index} was not returned by the ledger.`,
  failArchived: (index: string) =>
    `Block ${index} is in an archive; this check reads only the ledger itself.`,
  failBrokenLink: (index: string) =>
    `Chain broken at block ${index}: it does not point to the hash of the block before it.`,
  failTip: (index: string) =>
    `The hash of block ${index} does not match the certificate signed by the network.`,
  failNetwork: (detail: string) =>
    `The check stopped before the end. Details: ${detail}`,
  expectedFound: (expected: string, found: string) =>
    `Expected ${expected}, found ${found}.`,
};

export default en;
