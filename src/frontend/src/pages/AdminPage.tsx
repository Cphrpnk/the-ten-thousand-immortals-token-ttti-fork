import { AlertCircle, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { V24AdminOverview } from "../components/admin/v24/V24AdminOverview";
import { V24DexAndReserveOps } from "../components/admin/v24/V24DexAndReserveOps";
import { V24GovernanceControls } from "../components/admin/v24/V24GovernanceControls";
import { V24RegistryAndOracle } from "../components/admin/v24/V24RegistryAndOracle";
import { Alert, AlertDescription, AlertTitle } from "../components/ui/alert";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import { Skeleton } from "../components/ui/skeleton";
import { useInternetIdentity } from "../hooks/useInternetIdentity";
import { useV24 } from "../hooks/useV24";
import { useV24AdminSnapshot } from "../hooks/useV24Admin";

interface AdminSectionDef {
  id: string;
  title: string;
  note?: string;
}

const SECTIONS: ReadonlyArray<AdminSectionDef> = [
  {
    id: "overview",
    title: "Overview & Health",
    note: "Canister status, cross-canister wiring, and live Reserve / IS valuations.",
  },
  {
    id: "governance",
    title: "Phase, Pause & Parameters",
    note: "Emergency pause switches, protocol phase transitions, and feature flags.",
  },
  {
    id: "registry",
    title: "Registry & Oracle",
    note: "Core collateral ledger mappings, XRC cache, and local xrc-mock controls.",
  },
  {
    id: "operations",
    title: "Pools, Reserve & Audit",
    note: "Core IS pool quarantine/delisting, fee splits, conversion/redemption queues, and audit logs.",
  },
];

function SectionNav() {
  return (
    <nav
      aria-label="Admin sections"
      className="sticky top-0 z-20 -mx-4 border-b border-border bg-background/90 px-4 py-3 backdrop-blur"
      data-ocid="admin.section_nav"
    >
      <ol className="flex gap-1 overflow-x-auto whitespace-nowrap">
        {SECTIONS.map((s, i) => (
          <li key={s.id}>
            <a
              href={`#${s.id}`}
              className="admin-nav-link"
              data-ocid={`admin.nav.${s.id}`}
            >
              <span className="font-mono text-primary">
                {String(i + 1).padStart(2, "0")}
              </span>{" "}
              {s.title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function AdminSection({
  index,
  id,
  title,
  note,
  children,
}: {
  index: number;
  id: string;
  title: string;
  note?: string;
  children: ReactNode;
}) {
  const headingId = `${id}-title`;
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className="admin-section"
      data-ocid={`admin.section.${id}`}
    >
      <div className="admin-section-header flex-wrap">
        <span className="admin-section-index">
          {index.toString().padStart(2, "0")}
        </span>
        <h2 id={headingId} className="font-display text-xl md:text-2xl">
          {title}
        </h2>
        {note ? (
          <span className="text-sm text-muted-foreground">{note}</span>
        ) : null}
      </div>
      <div className="space-y-6">{children}</div>
    </section>
  );
}

function GovernanceDeniedNotice({
  callerPrincipal,
  governancePrincipal,
  isAuthenticated,
  onLogin,
  isLoggingIn,
}: {
  callerPrincipal: string | null;
  governancePrincipal: string | null;
  isAuthenticated: boolean;
  onLogin: () => void;
  isLoggingIn: boolean;
}) {
  return (
    <Card
      className="mx-auto w-full max-w-2xl rounded-lg border-destructive/40 bg-card"
      data-ocid="admin.denied_card"
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-display text-lg text-destructive">
          <ShieldAlert className="h-5 w-5" />
          Governance Only
        </CardTitle>
        <CardDescription>
          Your current principal does not match the v2.4 governance controller.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Alert variant="destructive" data-ocid="admin.denied_state">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Access denied</AlertTitle>
          <AlertDescription className="space-y-1">
            <p>
              Sign in with the governance identity to pause canisters, advance
              protocol phases, register assets, or manage pools.
            </p>
            {governancePrincipal && (
              <p className="font-mono text-xs">
                Governance: {governancePrincipal}
              </p>
            )}
            {callerPrincipal && (
              <p className="font-mono text-xs">Signed in: {callerPrincipal}</p>
            )}
          </AlertDescription>
        </Alert>
        {!isAuthenticated && (
          <Button type="button" onClick={onLogin} disabled={isLoggingIn}>
            {isLoggingIn ? "Signing in..." : "Sign in with Internet Identity"}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

export function AdminPage() {
  const { config, principal, isAuthenticated, isLoadingConfig } = useV24();
  const { login, loginStatus } = useInternetIdentity();
  const snapshotQuery = useV24AdminSnapshot();
  const snapshot = snapshotQuery.data;

  const govPrincipal =
    snapshot?.dexHealth?.governance?.toText() ??
    snapshot?.reserveHealth?.governance?.toText() ??
    null;
  const callerText = principal?.toText() ?? null;
  const isGovernance = Boolean(
    callerText && govPrincipal && callerText === govPrincipal,
  );
  const isLocal = Boolean(config?.isLocal);

  if (isLoadingConfig || (snapshotQuery.isLoading && !snapshot)) {
    return (
      <div
        className="mx-auto w-full max-w-4xl space-y-4"
        data-ocid="admin.loading_state"
      >
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-60 w-full" />
      </div>
    );
  }

  if (!isGovernance && !isLocal) {
    return (
      <div className="flex flex-col gap-6" data-ocid="admin.page">
        <GovernanceDeniedNotice
          callerPrincipal={callerText}
          governancePrincipal={govPrincipal}
          isAuthenticated={isAuthenticated}
          onLogin={login}
          isLoggingIn={loginStatus === "logging-in"}
        />
      </div>
    );
  }

  const n = (id: string) => SECTIONS.findIndex((s) => s.id === id) + 1;
  const sec = (id: string) => SECTIONS.find((s) => s.id === id)!;

  return (
    <div
      className="mx-auto flex max-w-6xl flex-col gap-8"
      data-ocid="admin.page"
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-imperial text-gradient-gold text-2xl leading-tight md:text-3xl">
              Protocol Governance
            </h1>
            {isGovernance ? (
              <Badge
                variant="secondary"
                className="gap-1 border-gold text-primary"
              >
                <ShieldCheck className="h-3 w-3" />
                Governance
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="gap-1 border-amber-500/60 text-amber-300"
              >
                <ShieldAlert className="h-3 w-3" />
                Local Diagnostics (Read-only Governance)
              </Badge>
            )}
          </div>
          <p className="text-muted-foreground">
            Manage `dex-core`, `reserve-core`, and `lending-core` phases, pause
            controls, asset registries, XRC rates, pools, queues, and audit
            logs.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void snapshotQuery.refetch()}
          disabled={snapshotQuery.isFetching}
          data-ocid="admin.refresh_all_button"
        >
          <RefreshCw
            className={`mr-1.5 h-3.5 w-3.5 ${snapshotQuery.isFetching ? "animate-spin" : ""}`}
          />
          Refresh
        </Button>
      </header>

      {!isGovernance && isLocal && (
        <Alert className="border-amber-500/50 bg-amber-950/20">
          <AlertCircle className="h-4 w-4 text-amber-400" />
          <AlertTitle>
            Local Replica Mode — Governance Principal Mismatch
          </AlertTitle>
          <AlertDescription className="space-y-1 text-xs">
            <p>
              You can inspect live canister state and adjust{" "}
              <code className="font-mono">xrc-mock</code> USD prices directly
              below. On-chain governance mutations require principal{" "}
              <code className="font-mono">{govPrincipal ?? "unknown"}</code>
              {callerText ? (
                <>
                  {" "}
                  (currently signed in as{" "}
                  <code className="font-mono">{callerText}</code>).
                </>
              ) : (
                " (currently anonymous)."
              )}
            </p>
            {callerText && (
              <p className="font-mono text-[11px] text-muted-foreground">
                Tip: to make your II principal governance on a fresh local
                deploy, run{" "}
                <code>
                  node scripts/render-init-args.mjs --env local --governance{" "}
                  {callerText}
                </code>
              </p>
            )}
          </AlertDescription>
        </Alert>
      )}

      <SectionNav />

      {snapshot && (
        <div className="space-y-16">
          <AdminSection
            index={n("overview")}
            id="overview"
            title={sec("overview").title}
            note={sec("overview").note}
          >
            <V24AdminOverview
              snapshot={snapshot}
              isGovernance={isGovernance}
              canisterIds={config?.canisters ?? {}}
            />
          </AdminSection>

          <AdminSection
            index={n("governance")}
            id="governance"
            title={sec("governance").title}
            note={sec("governance").note}
          >
            <V24GovernanceControls
              snapshot={snapshot}
              isGovernance={isGovernance}
            />
          </AdminSection>

          <AdminSection
            index={n("registry")}
            id="registry"
            title={sec("registry").title}
            note={sec("registry").note}
          >
            <V24RegistryAndOracle
              snapshot={snapshot}
              config={config}
              isGovernance={isGovernance}
            />
          </AdminSection>

          <AdminSection
            index={n("operations")}
            id="operations"
            title={sec("operations").title}
            note={sec("operations").note}
          >
            <V24DexAndReserveOps
              snapshot={snapshot}
              isGovernance={isGovernance}
            />
          </AdminSection>
        </div>
      )}
    </div>
  );
}
