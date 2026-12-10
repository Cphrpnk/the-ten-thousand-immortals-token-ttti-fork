import { Link } from "@tanstack/react-router";
import { ArrowRight, Gavel } from "lucide-react";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import { Skeleton } from "../components/ui/skeleton";
import { useReserveConfig, useV24Health } from "../hooks/useV24";
import { formatUnits } from "../lib/token";
import { TTI_CAP_E8S } from "../lib/v24";

function phaseLabel(phase: unknown): string {
  if (!phase) return "Unknown phase";
  if (typeof phase === "object" && "Phase1Launch" in phase)
    return "Phase 1 · Launch";
  if (typeof phase === "object" && "Phase2Auctions" in phase)
    return "Phase 2 · Auctions";
  if (typeof phase === "object" && "Phase3Credit" in phase)
    return "Phase 3 · Credit";
  if (typeof phase === "object" && "Phase4YieldAssets" in phase)
    return "Phase 4 · Yield assets";
  return "Unknown phase";
}

/**
 * Phase-aware auction entry point. The full v2.4 sealed-bid UI is tracked
 * separately; this page never calls the removed legacy backend.
 */
export function AuctionPage() {
  const health = useV24Health();
  const reserve = useReserveConfig();
  const phase = health.data?.dexConfig?.phase;
  const minted = reserve.data?.reserveConfig.total_minted_e8s ?? 0n;
  const remaining = reserve.data?.remainingMintableE8s ?? TTI_CAP_E8S - minted;
  const mintClosed = reserve.data?.reserveConfig.primary_mint_closed ?? false;
  const paused = reserve.data?.reserveConfig.paused ?? false;
  const isLoading =
    (health.isLoading && !health.data) || (reserve.isLoading && !reserve.data);

  return (
    <div
      className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-8 px-4 py-10 md:py-14"
      data-ocid="auction.page"
    >
      <header className="flex flex-col gap-3">
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-primary">
          Returned TTI
        </p>
        <h1 className="font-display text-4xl uppercase tracking-[0.25em] md:text-5xl">
          Auction
        </h1>
        <p className="max-w-2xl text-muted-foreground">
          Sealed-bid auctions of TTI returned to the protocol. Bids stay hidden
          until the lot closes.
        </p>
      </header>

      <Card className="rounded-xl border border-gold bg-card shadow-elevated">
        <CardHeader className="gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="border-gold text-primary">
              {phaseLabel(phase)}
            </Badge>
            {paused && (
              <Badge variant="outline" className="border-warning text-warning">
                Protocol paused
              </Badge>
            )}
          </div>
          <CardTitle className="flex items-center gap-2 font-display text-2xl">
            <Gavel className="h-5 w-5 text-primary" aria-hidden="true" />
            {mintClosed ? "Primary mint closed" : "No auction yet"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {isLoading ? (
            <div className="space-y-3" data-ocid="auction.loading_state">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : (
            <>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {mintClosed
                  ? "The primary mint is closed. Returned-TTI auctions become available in Phase 2. The v2.4 auction interface is being prepared."
                  : "Sealed auctions start after the primary mint closes. Until then, mint TTI through Path A or Path B."}
              </p>
              <dl className="grid gap-4 border-y border-border/70 py-5 sm:grid-cols-3">
                <div>
                  <dt className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
                    Total minted
                  </dt>
                  <dd className="mt-1 font-mono text-lg tabular-nums text-foreground">
                    {formatUnits(minted, 8, 0)} TTI
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
                    Remaining
                  </dt>
                  <dd className="mt-1 font-mono text-lg tabular-nums text-foreground">
                    {formatUnits(remaining, 8, 0)} TTI
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
                    Hard cap
                  </dt>
                  <dd className="mt-1 font-mono text-lg tabular-nums text-foreground">
                    10,000 TTI
                  </dd>
                </div>
              </dl>
              <div className="flex flex-wrap gap-3">
                <Button asChild className="min-h-11 gap-2">
                  <Link to="/buy">
                    Go to mint
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => {
                    void health.refetch();
                    void reserve.refetch();
                  }}
                >
                  Refresh
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
