import { AlertTriangle, Check, Copy, Landmark, RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { type CoverageTokenLine, DexToken, PayToken } from "../../backend";
import {
  useDexReserveStatus,
  usePublicDexPause,
} from "../../hooks/useDexReserve";
import { useReserveCoverage } from "../../hooks/useGuarantee";
import {
  type ReserveCustodyAccount,
  useReserveCustodyAccounts,
  useReserveGap,
} from "../../hooks/useReserveAdmin";
import { RESERVE_ADMIN_TEXT as T } from "../../i18n/pages/admin";
import { RESERVE_TOP_UP_TEXT } from "../../i18n/pages/admin";
import { formatCoverageIndex, formatEntryRate } from "../../lib/guarantee";
import {
  TTTI_DECIMALS,
  encodeAccountText,
  formatUnits,
  formatUsdE8,
  payTokenSymbol,
} from "../../lib/token";
import { TokenLogoMark } from "../../lib/tokenLogos";
import { Alert, AlertDescription, AlertTitle } from "../ui/alert";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Skeleton } from "../ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui/table";
import { AdminStat, payTokenOf } from "./AdminUi";
import { formatTimestamp } from "./ConversionsCard";
import { ReserveTopUpCard } from "./ReserveTopUpCard";
import { GOLD_CARD, SECONDARY_GOLD } from "./styles";

/** Reserve tokens, in display order; TTTI-T is not part of the reserve. */
const RESERVE_TOKENS: ReadonlyArray<DexToken> = [
  DexToken.icp,
  DexToken.ckbtc,
  DexToken.ckusdc,
  DexToken.ckusdt,
  DexToken.cketh,
];

/** Reserve tokens of the coverage table (ICP, ckBTC, ckETH, ckUSDC, ckUSDT). */
const RESERVE_PAY_TOKENS: ReadonlyArray<PayToken> = [
  PayToken.icp,
  PayToken.ckbtc,
  PayToken.cketh,
  PayToken.ckusdc,
  PayToken.ckusdt,
];

function payTokenOfDex(token: DexToken): PayToken | null {
  return payTokenOf(token);
}

function tokenSymbol(token: DexToken): string {
  const pay = payTokenOfDex(token);
  return pay === null ? "TTTI-T" : payTokenSymbol(pay);
}

/** One reserve token's deposit address, copyable in one click. */
function DepositAddressRow({
  entry,
  index,
}: {
  entry: ReserveCustodyAccount;
  index: number;
}) {
  const [copied, setCopied] = useState(false);
  const address = encodeAccountText(entry.account);
  const pay = payTokenOfDex(entry.token);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      toast.success(T.addressCopied);
    } catch {
      toast.error(T.addressCopyFailed);
    }
  };

  return (
    <li
      className="space-y-2 border-t border-border py-3 first:border-t-0 first:pt-0"
      data-ocid={`admin.reserve.address.${index + 1}`}
    >
      <div className="flex items-center gap-2">
        {pay !== null ? <TokenLogoMark id={pay} className="h-4 w-4" /> : null}
        <span className="font-mono text-sm font-medium">
          {tokenSymbol(entry.token)}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <code
          className="min-w-0 flex-1 break-all font-mono text-xs"
          data-ocid={`admin.reserve.address_text.${index + 1}`}
        >
          {address}
        </code>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="h-11 w-11 shrink-0"
          onClick={() => void onCopy()}
          aria-label={copied ? T.addressCopied : T.addressCopyLabel}
          data-ocid={`admin.reserve.address_copy.${index + 1}`}
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
          ) : (
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </Button>
      </div>
    </li>
  );
}

function GapBlock() {
  const { data, isLoading, isError, refetch, isFetching } = useReserveGap();

  if (isLoading) {
    return (
      <Skeleton
        className="h-28 w-full"
        data-ocid="admin.reserve.gap_loading_state"
      />
    );
  }

  if (isError || !data) {
    return (
      <Alert variant="destructive" data-ocid="admin.reserve.gap_error_state">
        <AlertDescription className="flex flex-wrap items-center gap-3">
          {T.error}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void refetch()}
            data-ocid="admin.reserve.gap_retry_button"
          >
            {T.retry}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  // Shortfall, label and badge follow the coverage index (contract flag).
  const coverageShort = data.coverageShortfall;
  const bookSurplus =
    data.bookValueUsdE8 > data.requiredUsdE8
      ? data.bookValueUsdE8 - data.requiredUsdE8
      : 0n;
  const difference = coverageShort ? data.coverageShortfallUsdE8 : bookSurplus;
  // Market difference is a neutral fact, signed.
  const marketDiff = data.reserveUsdE8 - data.requiredUsdE8;
  const marketDiffText =
    marketDiff < 0n
      ? `−${formatUsdE8(-marketDiff, 2, "en")}`
      : formatUsdE8(marketDiff, 2, "en");

  return (
    <div className="space-y-4" data-ocid="admin.reserve.gap_panel">
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        <AdminStat
          label={T.reserveLabel}
          value={formatUsdE8(data.reserveUsdE8, 2, "en")}
          ocid="admin.reserve.gap_reserve"
        />
        <AdminStat
          label={T.requiredLabel}
          value={formatUsdE8(data.requiredUsdE8, 2, "en")}
          ocid="admin.reserve.gap_required"
        />
        <AdminStat
          label={T.marketDifferenceLabel}
          value={marketDiffText}
          ocid="admin.reserve.gap_market_difference"
        />
        <AdminStat
          label={coverageShort ? T.shortfallLabel : T.surplusLabel}
          value={
            <span className={coverageShort ? "text-destructive" : undefined}>
              {formatUsdE8(difference, 2, "en")}
            </span>
          }
          ocid="admin.reserve.gap_difference"
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span className="text-muted-foreground">{T.circulationLabel}</span>
        <span
          className="font-mono tabular-nums"
          data-ocid="admin.reserve.gap_circulation"
        >
          {`${formatUnits(data.circulationOutside, TTTI_DECIMALS, 2, "en")} TTTI-T`}
        </span>
        <Badge
          variant={coverageShort ? "destructive" : "secondary"}
          data-ocid="admin.reserve.gap_invariant"
        >
          {coverageShort ? T.invariantShort : T.invariantHolds}
        </Badge>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className={SECONDARY_GOLD}
          disabled={isFetching}
          onClick={() => void refetch()}
          data-ocid="admin.reserve.gap_refresh_button"
        >
          <RefreshCw
            className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`}
          />
          {T.retry}
        </Button>
      </div>
    </div>
  );
}

/** Coverage index and, per reserve token, held units, average entry rate and book value. */
function CoverageBlock() {
  const gap = useReserveGap();
  const coverage = useReserveCoverage();

  if (gap.isLoading || coverage.isLoading) {
    return (
      <Skeleton
        className="h-56 w-full"
        data-ocid="admin.reserve.coverage_loading_state"
      />
    );
  }

  if (gap.isError || coverage.isError || !gap.data || !coverage.data) {
    return (
      <Alert
        variant="destructive"
        data-ocid="admin.reserve.coverage_error_state"
      >
        <AlertDescription className="flex flex-wrap items-center gap-3">
          {T.error}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              void gap.refetch();
              void coverage.refetch();
            }}
            data-ocid="admin.reserve.coverage_retry_button"
          >
            {T.retry}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const g = gap.data;
  const below = g.coverageShortfall;
  const byToken = new Map(coverage.data.perToken.map((l) => [l.token, l]));
  const lines = RESERVE_PAY_TOKENS.map((token) => byToken.get(token)).filter(
    (l): l is CoverageTokenLine => l !== undefined,
  );

  return (
    <div className="space-y-5" data-ocid="admin.reserve.coverage_panel">
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        <AdminStat
          label={T.coverageIndexLabel}
          value={
            <span className={below ? "text-destructive" : undefined}>
              {formatCoverageIndex(g.coverageBps, "en")}
            </span>
          }
          hint={g.coverageBps === undefined ? T.coverageNone : undefined}
          ocid="admin.reserve.coverage_index"
        />
        <AdminStat
          label={T.bookValueLabel}
          value={formatUsdE8(g.bookValueUsdE8, 2, "en")}
          ocid="admin.reserve.coverage_book_value"
        />
        <AdminStat
          label={T.marketValueLabel}
          value={formatUsdE8(coverage.data.marketValueUsdE8, 2, "en")}
          ocid="admin.reserve.coverage_market_value"
        />
        {below ? (
          <AdminStat
            label={T.coverageShortfallLabel}
            value={
              <span className="text-destructive">
                {formatUsdE8(g.coverageShortfallUsdE8, 2, "en")}
              </span>
            }
            ocid="admin.reserve.coverage_shortfall"
          />
        ) : null}
      </div>
      <Badge
        variant={below ? "destructive" : "secondary"}
        data-ocid="admin.reserve.coverage_status"
      >
        {below ? T.coverageBelow : T.coverageFull}
      </Badge>

      <div className="space-y-2">
        <h4 className="text-sm font-medium">{T.perTokenTitle}</h4>
        {lines.length === 0 ? (
          <p
            className="text-sm text-muted-foreground"
            data-ocid="admin.reserve.coverage_empty_state"
          >
            {T.empty}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border border-border">
            <Table data-ocid="admin.reserve.coverage_table">
              <TableHeader>
                <TableRow>
                  <TableHead>{T.tokenColumn}</TableHead>
                  <TableHead className="text-right">
                    {T.heldUnitsLabel}
                  </TableHead>
                  <TableHead className="text-right">
                    {T.avgEntryRateLabel}
                  </TableHead>
                  <TableHead className="text-right">
                    {T.tokenBookValueLabel}
                  </TableHead>
                  <TableHead className="text-right">
                    {T.currentRateLabel}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l, i) => {
                  const decimals = Number(l.decimals);
                  return (
                    <TableRow
                      key={l.token}
                      data-ocid={`admin.reserve.coverage_row.${i + 1}`}
                    >
                      <TableCell>
                        <span className="flex items-center gap-2 font-mono text-sm">
                          <TokenLogoMark id={l.token} className="h-4 w-4" />
                          {payTokenSymbol(l.token)}
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatUnits(l.units, decimals, 2, "en")}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {l.avgEntryRateUsdE8 === 0n
                          ? T.avgEntryRateNone
                          : formatEntryRate(l.token, l.avgEntryRateUsdE8, "en")}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatUsdE8(l.bookValueUsdE8, 2, "en")}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {l.rateUsdE8 === undefined
                          ? T.rateMissing
                          : formatUsdE8(l.rateUsdE8, 2, "en")}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
        <p className="text-xs text-muted-foreground">{T.avgEntryRateNote}</p>
      </div>
    </div>
  );
}

function CheckBlock() {
  const { data, isLoading, isError, refetch } = useDexReserveStatus();
  const { data: pause } = usePublicDexPause();

  if (isLoading) {
    return (
      <Skeleton
        className="h-20 w-full"
        data-ocid="admin.reserve.check_loading_state"
      />
    );
  }

  if (isError || !data) {
    return (
      <Alert variant="destructive" data-ocid="admin.reserve.check_error_state">
        <AlertDescription className="flex flex-wrap items-center gap-3">
          {T.error}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void refetch()}
            data-ocid="admin.reserve.check_retry_button"
          >
            {T.retry}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const paused = pause?.paused === true || data.pause.paused;
  const running = data.checkInProgress;

  return (
    <dl
      className="grid grid-cols-[minmax(0,14rem)_1fr] gap-x-4 gap-y-2 text-sm"
      data-ocid="admin.reserve.check_panel"
    >
      <dt className="text-muted-foreground">{T.checkStatusLabel}</dt>
      <dd className="flex flex-wrap items-center gap-2">
        <Badge
          variant={paused ? "destructive" : "secondary"}
          data-ocid="admin.reserve.check_pause_status"
        >
          {paused ? T.checkPaused : T.checkRunning}
        </Badge>
        {running ? (
          <Badge variant="default" data-ocid="admin.reserve.check_in_progress">
            {T.checkInProgress}
          </Badge>
        ) : null}
      </dd>
      <dt className="text-muted-foreground">{T.checkLastLabel}</dt>
      <dd className="font-mono text-xs" data-ocid="admin.reserve.check_last">
        {data.lastCheck
          ? formatTimestamp(data.lastCheck.checkedAt)
          : T.checkNever}
      </dd>
      <dt className="text-muted-foreground">{T.checkLastSuccessLabel}</dt>
      <dd
        className="font-mono text-xs"
        data-ocid="admin.reserve.check_last_success"
      >
        {data.lastCheck?.lastSuccessAt !== undefined
          ? formatTimestamp(data.lastCheck.lastSuccessAt)
          : T.checkNever}
      </dd>
      <dt className="text-muted-foreground">{T.checkShortfallsLabel}</dt>
      <dd
        className="font-mono tabular-nums"
        data-ocid="admin.reserve.check_shortfalls"
      >
        {data.unresolvedShortfallCount.toString()}
      </dd>
    </dl>
  );
}

function AddressesBlock() {
  const { data, isLoading, isError, refetch } = useReserveCustodyAccounts();

  if (isLoading) {
    return (
      <Skeleton
        className="h-40 w-full"
        data-ocid="admin.reserve.addresses_loading_state"
      />
    );
  }

  if (isError || !data) {
    return (
      <Alert
        variant="destructive"
        data-ocid="admin.reserve.addresses_error_state"
      >
        <AlertDescription className="flex flex-wrap items-center gap-3">
          {T.error}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void refetch()}
            data-ocid="admin.reserve.addresses_retry_button"
          >
            {T.retry}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const byToken = new Map(data.map((entry) => [entry.token, entry]));
  const rows = RESERVE_TOKENS.map((token) => byToken.get(token)).filter(
    (entry): entry is ReserveCustodyAccount => entry !== undefined,
  );

  if (rows.length === 0) {
    return (
      <p
        className="text-sm text-muted-foreground"
        data-ocid="admin.reserve.addresses_empty_state"
      >
        {T.empty}
      </p>
    );
  }

  return (
    <ul className="space-y-0" data-ocid="admin.reserve.addresses_list">
      {rows.map((entry, i) => (
        <DepositAddressRow key={entry.token} entry={entry} index={i} />
      ))}
    </ul>
  );
}

/** Admin: the Guarantee reserve — gap, check state, top-up and per-token deposit addresses. */
export function ReserveAdminSection() {
  return (
    <div className="space-y-10">
      <section className="space-y-4" data-ocid="admin.reserve.gap_section">
        <div className="space-y-1">
          <h3 className="font-display text-lg font-semibold">{T.gapTitle}</h3>
          <p className="text-sm text-muted-foreground">{T.gapDescription}</p>
        </div>
        <GapBlock />
      </section>

      <section className="space-y-4" data-ocid="admin.reserve.coverage_section">
        <div className="space-y-1">
          <h3 className="font-display text-lg font-semibold">
            {T.coverageTitle}
          </h3>
          <p className="text-sm text-muted-foreground">
            {T.coverageDescription}
          </p>
        </div>
        <CoverageBlock />
      </section>

      <section className="space-y-4" data-ocid="admin.reserve.check_section">
        <div className="space-y-1">
          <h3 className="font-display text-lg font-semibold">{T.checkTitle}</h3>
          <p className="text-sm text-muted-foreground">{T.checkDescription}</p>
        </div>
        <CheckBlock />
      </section>

      <section className="space-y-4" data-ocid="admin.reserve.topup_section">
        <div className="space-y-1">
          <h3 className="font-display text-lg font-semibold">
            {RESERVE_TOP_UP_TEXT.title}
          </h3>
          <p className="text-sm text-muted-foreground">
            {RESERVE_TOP_UP_TEXT.description}
          </p>
        </div>
        <ReserveTopUpCard />
      </section>

      <section
        className="space-y-4"
        data-ocid="admin.reserve.addresses_section"
      >
        <div className="space-y-1">
          <h3 className="flex items-center gap-2 font-display text-lg font-semibold">
            <Landmark className="h-4 w-4 text-primary" aria-hidden="true" />
            {T.addressesTitle}
          </h3>
          <p className="text-sm text-muted-foreground">
            {T.addressesDescription}
          </p>
        </div>
        <AddressesBlock />
      </section>

      <Alert className={GOLD_CARD} data-ocid="admin.reserve.note">
        <AlertTriangle className="h-4 w-4 text-primary" aria-hidden="true" />
        <AlertTitle>{T.noteTitle}</AlertTitle>
        <AlertDescription className="space-y-1">
          <p>{T.noteNoBlock}</p>
          <p>{T.noteMintFeeds}</p>
        </AlertDescription>
      </Alert>
    </div>
  );
}
