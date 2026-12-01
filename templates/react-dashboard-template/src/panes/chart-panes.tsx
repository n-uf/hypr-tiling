import type { ReactElement } from "react";
import { useDashboardData } from "../dashboard-data";
import { PAGES, ROUTES, SOURCES } from "../data";
import { formatCompact, formatNumber } from "../lib/format";
import { AreaChart, BarChart, Donut, type DonutSlice } from "../lib/svg-charts";

export function TrafficPane(): ReactElement {
  const { labels, series } = useDashboardData();
  return (
    <div className="h-full p-2">
      <AreaChart values={series.sessions} labels={labels} tone="s1" format={formatCompact} ariaLabel="Sessions per day, last 30 days" />
    </div>
  );
}

export function LatencyPane(): ReactElement {
  const { labels, series } = useDashboardData();
  return (
    <div className="h-full p-2">
      <AreaChart
        values={series.p95}
        labels={labels}
        tone="s4"
        format={(value) => `${formatNumber(value)} ms`}
        threshold={{ value: 500, label: "target 500 ms" }}
        ariaLabel="95th percentile latency per day, last 30 days"
      />
    </div>
  );
}

export function PagesPane(): ReactElement {
  return <BarChart items={PAGES} format={formatCompact} tone="s1" />;
}

export function RoutesPane(): ReactElement {
  return <BarChart items={ROUTES.map((route) => ({ ...route, tone: route.value > 500 ? ("warn" as const) : ("s4" as const) }))} format={(value) => `${formatNumber(value)} ms`} />;
}

const SOURCE_TONES = ["s1", "s2", "s3", "s4", "s5"] as const;

export function SourcesPane(): ReactElement {
  const slices: DonutSlice[] = SOURCES.map((source, i) => ({ ...source, tone: SOURCE_TONES[i % SOURCE_TONES.length] ?? "s1" }));
  return <Donut slices={slices} centerLabel="sessions" format={formatCompact} />;
}
