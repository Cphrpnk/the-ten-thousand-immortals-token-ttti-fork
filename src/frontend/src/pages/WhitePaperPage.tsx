import {
  CalendarDays,
  Download,
  ExternalLink,
  FileText,
  ShieldCheck,
} from "lucide-react";
import { Button } from "../components/ui/button";
import { useDict } from "../i18n/core";
import { WHITE_PAPER_TEXT } from "../i18n/pages/whitePaper";

const SPEC_PATH = "/assets/docs/TTI_Spec_v2.4.pdf";
const ORIGINAL_PATH = "/assets/ttti-white-paper-original.docx";

const FACTS = [
  { label: "Maximum supply", value: "10,000 TTI" },
  { label: "Decimals", value: "8" },
  { label: "Transfer fee", value: "0.000001 TTI" },
  { label: "Genesis", value: "Clean v2.4 genesis" },
  { label: "Tokens", value: "TTI and IS" },
  { label: "Mint", value: "Dual-path: pooled or wallet" },
];

/**
 * The white paper is the v2.4 specification itself. The previous HTML edition
 * described the legacy single-path test; it is kept only as the original DOCX
 * download at the foot of the page.
 */
export function WhitePaperPage() {
  const t = useDict(WHITE_PAPER_TEXT);

  return (
    <section className="mx-auto max-w-4xl pb-12" data-ocid="white_paper.page">
      <header className="mb-10 border-b border-border pb-10 text-center">
        <p className="mb-4 text-xs font-semibold uppercase tracking-[0.24em] text-primary">
          {t.eyebrow}
        </p>
        <h1 className="font-display text-4xl leading-tight text-foreground md:text-6xl">
          {t.title}
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-sm leading-relaxed text-muted-foreground md:text-base">
          Complete Protocol Specification &amp; Conformity Suite (v2.4).
        </p>
      </header>

      <div
        className="token-identity-note mb-9 px-5 py-4 text-sm leading-relaxed"
        data-ocid="white_paper.identity"
      >
        <strong className="block font-medium uppercase tracking-[0.1em] text-primary">
          Identity of this edition
        </strong>
        The ledger name and symbol are both <strong>TTI</strong>. This edition
        describes the v2.4 protocol with a clean genesis. The legacy ledger is
        preserved separately and is not upgraded.
      </div>

      <article
        className="paper-sheet mb-8 px-6 py-8 shadow-lg shadow-background/20 sm:px-10 md:px-12"
        data-ocid="white_paper.reading"
      >
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
          Read this first
        </p>
        <h2 className="mt-3 font-display text-3xl text-foreground">
          A speculative token, not a promise
        </h2>
        <div className="mt-5 space-y-4 text-sm leading-relaxed text-muted-foreground">
          <p>
            TTI is a speculative digital token, not a claim on a business and
            not a promise of profit. It has no intrinsic value, revenue rights
            or guaranteed market. Its price can fall to zero.
          </p>
          <p>
            Only spend what you can afford to lose entirely. Read the
            specification before approving any mint, and check the live quote
            and transaction in the app.
          </p>
        </div>
      </article>

      <article
        className="rounded-lg border border-gold bg-card p-6 shadow-none sm:p-8"
        data-ocid="white_paper.spec_card"
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-full border border-gold bg-background text-primary">
            <FileText className="size-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
              Specification
            </p>
            <h2 className="mt-2 font-display text-2xl leading-snug text-foreground">
              Ten Thousand Immortals (TTI)
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Complete A-to-Z protocol specification, design review and 66-test
              conformity suite.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="size-3.5" aria-hidden="true" />
                27 November 2026
              </span>
              <span className="inline-flex items-center gap-1.5">
                <FileText className="size-3.5" aria-hidden="true" />
                v2.4 · 30 pages · PDF
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="size-3.5" aria-hidden="true" />
                Internet Computer
              </span>
            </div>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
              <Button asChild className="min-h-11 gap-2">
                <a
                  href={SPEC_PATH}
                  target="_blank"
                  rel="noreferrer"
                  data-ocid="white_paper.open_spec"
                >
                  Open the specification
                  <ExternalLink className="size-4" aria-hidden="true" />
                </a>
              </Button>
              <Button asChild variant="outline" className="min-h-11 gap-2">
                <a
                  href={SPEC_PATH}
                  download="TTI_Spec_v2.4.pdf"
                  data-ocid="white_paper.download_spec"
                >
                  Download PDF
                  <Download className="size-4" aria-hidden="true" />
                </a>
              </Button>
            </div>
          </div>
        </div>
      </article>

      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {FACTS.map((fact) => (
          <div
            key={fact.label}
            className="rounded-lg border border-border bg-background/60 px-4 py-3"
            data-ocid={`white_paper.fact.${fact.label.toLowerCase().replace(/\s+/g, "_")}`}
          >
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              {fact.label}
            </p>
            <p className="mt-1.5 text-sm font-medium text-foreground">
              {fact.value}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-8 border-t border-border pt-5 text-xs leading-relaxed text-muted-foreground">
        <p>
          The figures above describe the v2.4 protocol. Live supply, price and
          fee are read from the TTI ledger in the app.
        </p>
        <p className="mt-2">
          Original archived draft:{" "}
          <a
            className="text-primary underline-offset-4 hover:underline"
            href={ORIGINAL_PATH}
            download
            data-ocid="white_paper.original_download"
          >
            legacy edition (DOCX)
          </a>
          .
        </p>
      </div>
    </section>
  );
}
