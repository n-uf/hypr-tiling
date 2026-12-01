import type { ReactElement } from "react";
import { useDashboardData } from "../dashboard-data";
import { weekOverWeek, type Metric } from "../data";
import { formatDelta, formatMs, formatNumber, formatPercent } from "../lib/format";
import { Sparkline, useElementSize, type Tone } from "../lib/svg-charts";

interface MetricSpec {
  readonly format: (value: number) => string;
  /** True when a rise is good news (sessions), false when it is bad (errors). */
  readonly upIsGood: boolean;
  readonly tone: Tone;
  readonly unit: string;
}

const METRICS: Record<Metric, MetricSpec> = {
  sessions: { format: (value) => formatNumber(value), upIsGood: true, tone: "s1", unit: "today" },
  conversion: { format: (value) => formatPercent(value, 2), upIsGood: true, tone: "s2", unit: "of sessions" },
  errors: { format: (value) => formatPercent(value, 2), upIsGood: false, tone: "bad", unit: "of requests" },
  p95: { format: formatMs, upIsGood: false, tone: "s4", unit: "95th percentile" },
};

/** One headline number, its change over the previous 7 days, and a 30-day sparkline. */
export function KpiPane({ metric }: { readonly metric: Metric }): ReactElement {
  const { series } = useDashboardData();
  const [ref, { height }] = useElementSize<HTMLDivElement>();
  const spec = METRICS[metric];
  const values = series[metric];
  const current = values[values.length - 1] ?? 0;
  const change = weekOverWeek(values);
  const good = spec.upIsGood ? change >= 0 : change <= 0;

  return (
    <div ref={ref} className="flex h-full min-h-0 flex-col justify-center gap-1 px-4 py-2">
      <div className="flex items-baseline gap-2">
        <span className={`font-semibold tabular-nums ${height < 84 ? "text-xl" : "text-3xl"}`}>{spec.format(current)}</span>
        {height >= 84 ? <span className="text-[11px] text-muted">{spec.unit}</span> : null}
      </div>
      <div className={`text-xs font-medium tabular-nums ${good ? "text-good" : "text-bad"}`}>
        <span aria-hidden="true">{change >= 0 ? "▲" : "▼"} </span>
        {formatDelta(change)}
        <span className="ml-1 font-normal text-muted">vs the 7 days before</span>
      </div>
      {height >= 112 ? <Sparkline values={values} tone={spec.tone} className="mt-1 min-h-6 w-full flex-1" /> : null}
    </div>
  );
}
