import { useReserveConfig, useV24Config, useV24Tokens } from "../hooks/useV24";
import { useDict } from "../i18n/core";
import { TECH_EXPLORER_TEXT, TOKEN_INFO_TEXT } from "../i18n/pages/landing";
import { icpDashboardCanisterUrl } from "../lib/explorer";
import { formatUnits } from "../lib/token";
import { TTI_CAP_E8S } from "../lib/v24";
import { ExplorerLink } from "./ExplorerLink";
import { FiatAmount } from "./FiatAmount";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";

const shellClass = "w-full rounded-lg border border-gold bg-card shadow-none";

type DetailRow = {
  id: string;
  label: string;
  value: string;
  wide?: boolean;
  mono?: boolean;
  /** Canister ID row: value links to its ICP Dashboard canister page. */
  canister?: boolean;
};

/** The public v2.4 token card. Reads the live ledgers and Reserve config. */
export function TokenInfo() {
  const config = useV24Config();
  const tokens = useV24Tokens();
  const reserve = useReserveConfig();
  const t = useDict(TOKEN_INFO_TEXT);

  const tti = tokens.data?.find((token) => token.assetKey === "TTI");
  const decimals = tti?.decimals ?? 8;
  const symbol = tti?.symbol ?? "TTI";
  const fee = tti?.fee ?? 100n;
  const totalSupply = reserve.data?.reserveConfig.total_minted_e8s ?? 0n;
  const maxSupply = TTI_CAP_E8S;
  const rows: DetailRow[] = [
    {
      id: "token-name",
      label: t.tokenName,
      value: tti?.name ?? "Ten Thousand Immortals",
      mono: true,
    },
    { id: "symbol", label: t.symbol, value: symbol, mono: true },
    {
      id: "decimals",
      label: t.decimals,
      value: decimals.toString(),
      mono: true,
    },
    {
      id: "smallest-unit",
      label: t.smallestUnit,
      value: t.smallestUnitValue(
        "1",
        formatUnits(1n, decimals, decimals),
        symbol,
      ),
    },
    {
      id: "max-supply",
      label: t.maximumSupply,
      value: `${formatUnits(maxSupply, decimals, 0)} ${symbol}`,
    },
    {
      id: "total-supply",
      label: t.totalSupply,
      value: `${formatUnits(totalSupply, decimals, 0)} ${symbol}`,
    },
    {
      id: "transfer-fee",
      label: t.transferFee,
      value: t.transferFeeValue(
        formatUnits(fee, decimals, 0),
        symbol,
        fee.toString(),
      ),
    },
    {
      id: "ledger-canister",
      label: t.ledgerCanister,
      value: config?.canisters["tti-ledger"] ?? "—",
      mono: true,
      canister: true,
    },
    {
      id: "index-canister",
      label: t.indexCanister,
      value: config?.canisters["tti-index"] ?? "—",
      mono: true,
      canister: true,
    },
    {
      id: "icp-ledger-canister",
      label: t.icpLedgerCanister,
      value: config?.canisters["icp-ledger"] ?? "—",
      mono: true,
      canister: true,
    },
    {
      id: "ckbtc-ledger",
      label: "ckBTC ledger",
      value: config?.canisters["ckbtc-ledger"] ?? "—",
      mono: true,
      canister: true,
    },
    {
      id: "standards",
      label: t.standards,
      value: "ICRC-1 · ICRC-2 · ICRC-3",
    },
    {
      id: "source-code",
      label: t.sourceCode,
      value: t.notPublished,
      wide: true,
    },
    {
      id: "conversion",
      label: t.conversion,
      value: t.noConversion,
      wide: true,
    },
  ];

  return (
    <Card className={shellClass} data-ocid="token.card">
      <CardHeader className="space-y-3 px-6 pb-4 pt-8 md:px-9 md:pt-10">
        <p className="text-xs font-semibold uppercase tracking-[0.26em] text-primary">
          {t.eyebrow}
        </p>
        <CardTitle
          className="font-display text-2xl text-foreground md:text-3xl"
          data-ocid="token.name"
        >
          TTI
        </CardTitle>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {t.liveFigures}
        </p>
      </CardHeader>
      <CardContent className="px-6 pb-8 md:px-9 md:pb-10">
        <dl className="grid grid-cols-1 gap-x-10 sm:grid-cols-2">
          <Metric
            label={t.maximumSupply}
            value={formatUnits(maxSupply, decimals, 0)}
            unit={symbol}
            fiat={maxSupply}
          />
          <Metric
            label={t.totalSupply}
            value={formatUnits(totalSupply, decimals, 0)}
            unit={symbol}
            fiat={totalSupply}
          />
          <Metric
            label={t.mintPriceLabel}
            value={formatUnits(10_000n * 10n ** BigInt(decimals), decimals, 0)}
            unit="USD"
            note="Reserve leg; paired liquidity is separate."
          />
          <Metric
            label={t.transferFee}
            value={formatUnits(fee, decimals, 0)}
            unit={symbol}
          />
        </dl>

        <p className="border-t border-border/70 py-5 text-xs tracking-wide text-muted-foreground">
          {t.ledgerStandardsLine}
          <span className="mt-2 block normal-case tracking-normal">
            {t.ledgerHistoryLine}
          </span>
        </p>

        <details
          className="group border-t border-border/70 pt-5"
          data-ocid="token.technical.panel"
        >
          <summary
            className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 text-sm text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden"
            data-ocid="token.technical.toggle"
          >
            {t.technicalDetails}
            <span
              aria-hidden="true"
              className="text-primary transition-transform group-open:rotate-45"
            >
              +
            </span>
          </summary>
          <dl className="grid gap-5 pb-2 pt-5 sm:grid-cols-2">
            {rows.map((row) => (
              <Detail key={row.id} row={row} />
            ))}
          </dl>
        </details>
      </CardContent>
    </Card>
  );
}

function Detail({ row }: { row: DetailRow }) {
  const t = useDict(TOKEN_INFO_TEXT);
  const ex = useDict(TECH_EXPLORER_TEXT);
  return (
    <div className={`min-w-0 ${row.wide ? "sm:col-span-2" : ""}`}>
      <dt className="text-xs uppercase tracking-widest text-muted-foreground">
        {row.label}
      </dt>
      <dd
        className={`mt-2 break-words text-sm text-foreground ${row.mono ? "font-mono break-all" : ""}`}
      >
        {row.canister && row.value && row.value !== "—" ? (
          <ExplorerLink
            target={icpDashboardCanisterUrl(row.value)}
            label={ex.viewCanisterOnIcpDashboard}
            data-ocid={`token.technical.${row.id}.link`}
          >
            {row.value}
          </ExplorerLink>
        ) : (
          row.value || t.unavailable
        )}
      </dd>
    </div>
  );
}

function Metric({
  label,
  value,
  unit,
  note,
  fiat,
}: {
  label: string;
  value: string;
  unit: string;
  note?: string;
  fiat?: bigint;
}) {
  return (
    <div className="min-w-0 border-b border-border/70 py-6 first:pt-3 sm:[&:nth-child(-n+2)]:pt-3">
      <dt className="text-xs font-semibold uppercase tracking-[0.17em] text-muted-foreground">
        {label}
      </dt>
      <dd className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="min-w-0 break-all font-display text-2xl tabular-nums text-foreground md:text-[1.7rem]">
          {value}
        </span>
        <span className="text-xs font-medium tracking-wider text-primary">
          {unit}
        </span>
        {fiat !== undefined && <FiatAmount token="ttti" amount={fiat} />}
      </dd>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}
