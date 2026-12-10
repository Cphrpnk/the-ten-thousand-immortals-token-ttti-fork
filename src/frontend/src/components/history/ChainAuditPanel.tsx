import { Principal } from "@icp-sdk/core/principal";
import { ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useV24 } from "../../hooks/useV24";
import { useDict, useLanguage } from "../../i18n/core";
import { CHAIN_AUDIT_TEXT } from "../../i18n/pages/chainAudit";
import {
  type AuditFailure,
  type AuditProgress,
  type AuditReport,
  auditChain,
} from "../../lib/chainAudit";
import { shortHex } from "../../lib/icrc3Blocks";
import { formatInteger } from "../../lib/token";
import { type V24AssetKey, getV24Agent, resolveLedgerId } from "../../lib/v24";
import { Button } from "../ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../ui/card";
import { Progress } from "../ui/progress";

type AuditText = (typeof CHAIN_AUDIT_TEXT)["en"];

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().replace(/^0x/i, "");
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function failureText(
  failure: AuditFailure,
  t: AuditText,
  fmt: (n: bigint) => string,
): string {
  switch (failure.kind) {
    case "noCertificate":
      return t.failNoCertificate;
    case "certificateInvalid":
      return t.failCertificate(failure.detail);
    case "certifiedDataMismatch":
      return t.failCertifiedData;
    case "blockMissing":
      return t.failBlockMissing(fmt(failure.index));
    case "archived":
      return t.failArchived(fmt(failure.index));
    case "brokenLink":
      return `${t.failBrokenLink(fmt(failure.index))} ${t.expectedFound(
        shortHex(failure.expected) || "—",
        shortHex(failure.found) || "—",
      )}`;
    case "tipMismatch":
      return `${t.failTip(fmt(failure.index))} ${t.expectedFound(
        shortHex(failure.expected),
        shortHex(failure.found),
      )}`;
    case "network":
      return t.failNetwork(failure.detail);
  }
}

/**
 * Public, no sign-in: verifies an ICRC-3 chain (TTI, IS or a Core asset) in the browser:
 * every block hash, every phash link, and the BLS network signature on the tip.
 */
export function ChainAuditPanel({
  ledgerKey = "TTI",
}: {
  ledgerKey?: V24AssetKey;
}) {
  const t = useDict(CHAIN_AUDIT_TEXT);
  const { lang } = useLanguage();
  const { config, getLedgerActor } = useV24();
  const [progress, setProgress] = useState<AuditProgress | null>(null);
  const [report, setReport] = useState<AuditReport | null>(null);
  const [running, setRunning] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const fmt = (n: bigint) => formatInteger(n, lang);

  const ledgerId = config ? resolveLedgerId(config, ledgerKey) : undefined;

  useEffect(() => {
    return () => {
      abort.current?.abort();
    };
  }, []);

  const start = async () => {
    if (!config || !ledgerId || running) return;
    const controller = new AbortController();
    abort.current = controller;
    setRunning(true);
    setReport(null);
    setProgress(null);
    try {
      const ledger = await getLedgerActor(ledgerId, false);
      let rootKey: Uint8Array | undefined;
      if (config.isLocal) {
        if (config.icRootKeyHex) {
          rootKey = hexToBytes(config.icRootKeyHex);
        } else {
          const agent = await getV24Agent(config);
          rootKey = agent.rootKey ?? new Uint8Array(await agent.fetchRootKey());
        }
      }
      const nextReport = await auditChain(
        ledger,
        Principal.fromText(ledgerId),
        setProgress,
        controller.signal,
        rootKey,
      );
      setReport(nextReport);
    } finally {
      setRunning(false);
      abort.current = null;
    }
  };

  const percent =
    progress && progress.total > 0n
      ? Number((progress.verified * 100n) / progress.total)
      : 0;
  const legacyCount = report?.legacyCount ?? 0n;

  return (
    <Card
      className="surface-open rounded-none border-t border-border shadow-none"
      data-ocid="history.chain_audit"
    >
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
          <CardTitle className="font-display text-lg">
            {t.title} ({ledgerKey})
          </CardTitle>
        </div>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            onClick={() => void start()}
            disabled={!ledgerId || running}
            className="min-h-11 sm:min-h-9"
            data-ocid="history.chain_audit.start_button"
          >
            {running ? t.running : report ? t.again : t.button}
          </Button>
          {running && (
            <Button
              type="button"
              variant="outline"
              onClick={() => abort.current?.abort()}
              className="min-h-11 sm:min-h-9"
              data-ocid="history.chain_audit.stop_button"
            >
              {t.stop}
            </Button>
          )}
        </div>

        {running && progress && (
          <div
            className="space-y-2"
            aria-live="polite"
            data-ocid="history.chain_audit.progress"
          >
            {progress.phase === "certificate" ? (
              <p className="text-sm text-muted-foreground">
                {t.phaseCertificate}
              </p>
            ) : (
              <>
                <Progress value={percent} />
                <p className="font-mono text-sm tabular-nums text-muted-foreground">
                  {t.progress(fmt(progress.verified), fmt(progress.total))}
                </p>
              </>
            )}
          </div>
        )}

        {report && (
          <div
            className="space-y-2 text-sm"
            aria-live="polite"
            data-ocid="history.chain_audit.result"
          >
            {report.ok ? (
              <p
                className="callout-info px-3 py-2"
                data-ocid="history.chain_audit.success_state"
              >
                {t.ok(fmt(report.verified), fmt(report.lastBlockIndex ?? 0n))}
              </p>
            ) : (
              report.failure && (
                <p
                  className="callout-danger px-3 py-2 break-words"
                  role="alert"
                  data-ocid="history.chain_audit.error_state"
                >
                  {failureText(report.failure, t, fmt)}
                </p>
              )
            )}
            {legacyCount > 0n && (
              <p
                className="text-muted-foreground"
                data-ocid="history.chain_audit.legacy"
              >
                {t.legacy(fmt(legacyCount), fmt(legacyCount - 1n))}
                {report.legacyLink === "linked" && <> {t.legacyLinked}</>}
                {report.legacyLink === "unlinked" && <> {t.legacyUnlinked}</>}
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
