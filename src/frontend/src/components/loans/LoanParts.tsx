import type { ReactNode } from "react";
import { useDict, useLanguage } from "../../i18n/core";
import { LOANS_TEXT } from "../../i18n/pages/loans";
import { LoanFailure, loanFailureMessage } from "../../lib/loans";
import { WalletTermsOpenButton, useWalletTerms } from "../acceptance";

/** One labelled figure. */
export function Stat({
  label,
  ocid,
  accent = false,
  children,
}: {
  label: string;
  ocid: string;
  accent?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-xs uppercase tracking-wider text-muted-foreground">
        {label}
      </dt>
      <dd
        className={`break-words font-mono text-lg tabular-nums ${accent ? "text-primary" : ""}`}
        data-ocid={ocid}
      >
        {children}
      </dd>
    </div>
  );
}

/** A card section of the loan screen. */
export function LoanCard({
  title,
  ocid,
  children,
}: {
  title: string;
  ocid: string;
  children: ReactNode;
}) {
  return (
    <section
      className="flex flex-col gap-5 rounded-lg border border-border bg-card p-5 md:p-6"
      data-ocid={ocid}
    >
      <h2 className="font-display text-xl tracking-wide md:text-2xl">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Refusal of the last flow (with the wallet terms button when that is the cause). */
export function LoanErrorNotice({
  error,
  ocid,
}: {
  error: unknown;
  ocid: string;
}) {
  const t = useDict(LOANS_TEXT);
  const { lang } = useLanguage();
  const { status: terms } = useWalletTerms();
  if (!error) return null;
  const ackRefused =
    error instanceof LoanFailure &&
    error.error.__kind__ === "acknowledgementRequired";
  if (ackRefused && terms.accepted) return null;
  return (
    <div
      className="callout-danger flex flex-wrap items-center gap-3 px-4 py-3 text-sm"
      role="alert"
      data-ocid={ocid}
    >
      <span>{loanFailureMessage(t, error, lang)}</span>
      {ackRefused && <WalletTermsOpenButton ocid={`${ocid}.terms_button`} />}
    </div>
  );
}

/** Confirmation of the last flow. */
export function LoanDoneNotice({
  text,
  ocid,
}: {
  text: string | null;
  ocid: string;
}) {
  if (!text) return null;
  return (
    <output className="callout-info block px-4 py-3 text-sm" data-ocid={ocid}>
      {text}
    </output>
  );
}
