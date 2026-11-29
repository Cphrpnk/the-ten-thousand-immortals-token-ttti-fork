import { useTheme } from "next-themes";

const DEXTOOLS_WIDGET_BASE =
  "https://www.dextools.io/widget-chart/en/icp/pe-light";
const DEXTOOLS_POOL_QGBI5 = "qgbi5-iyaaa-aaaar-qcikq-cai";
const DEXTOOLS_POOL_QUH7E = "quh7e-eiaaa-aaaar-qcijq-cai";
const DEXTOOLS_PARAMS =
  "chartType=1&chartResolution=1&drawingToolbars=false&showTradeHistory=true&chartInUsd=true";

const DEXTOOLS_POOLS = [
  { pool: DEXTOOLS_POOL_QGBI5, id: "dextools-widget-qgbi5" },
  { pool: DEXTOOLS_POOL_QUH7E, id: "dextools-widget-quh7e" },
] as const;

/**
 * DEXTools market chart widgets, one per pool, stacked vertically. Only
 * `theme` follows the site's light/dark mode; every other URL parameter
 * stays fixed.
 */
export function DextoolsChart({ title }: { title: string }) {
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "dark" ? "dark" : "light";

  return (
    <div
      className="flex w-full min-w-0 flex-col gap-4 overflow-hidden"
      data-ocid="pools.chart.panel"
    >
      {DEXTOOLS_POOLS.map(({ pool, id }) => (
        <iframe
          key={`${id}-${theme}`}
          id={id}
          title={title}
          src={`${DEXTOOLS_WIDGET_BASE}/${pool}?theme=${theme}&${DEXTOOLS_PARAMS}`}
          loading="lazy"
          className="block h-[320px] w-full max-w-full border-0 md:h-[400px]"
        />
      ))}
    </div>
  );
}
