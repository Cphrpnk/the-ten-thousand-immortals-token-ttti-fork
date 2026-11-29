import { ShieldCheck } from "lucide-react";
import { useRef, useState } from "react";
import { useActor } from "../../hooks/useActor";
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
 * Public, no sign-in: verifies the TTTI-T ICRC-3 chain in the browser (every
 * hash, every phash link, the network signature on the tip). The contract
 * only serves paginated queries; nothing is computed or stored by it.
 */
export function ChainAuditPanel() {
  const t = useDict(CHAIN_AUDIT_TEXT);
  const { lang } = useLanguage();
  const { actor } = useActor();
  const [progress, setProgress] = useState<AuditProgress | null>(null);
  const [report, setReport] = useState<AuditReport | null>(null);
  const [running, setRunning] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const fmt = (n: bigint) => formatInteger(n, lang);

  const start = async () => {
    if (!actor || running) return;
    const controller = new AbortController();
    abort.current = controller;
    setRunning(true);
    setReport(null);
    setProgress(null);
    try {
      setReport(await auditChain(actor, setProgress, controller.signal));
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
          <CardTitle className="font-display text-lg">{t.title}</CardTitle>
        </div>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            onClick={() => void start()}
            disabled={!actor || running}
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
