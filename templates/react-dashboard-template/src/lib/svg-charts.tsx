import { useEffect, useRef, useState, type ReactElement, type RefObject } from "react";

// Small charts with no chart library: inline SVG and CSS, themed by the colour
// tokens in lib/tokens.css. They fill the box they are given, so they follow a
// pane as the user resizes it.

export type Tone = "s1" | "s2" | "s3" | "s4" | "s5" | "good" | "bad" | "warn";

// Written out in full so Tailwind finds every class when it scans src.
const TONES: Record<Tone, { stroke: string; fill: string; soft: string; bg: string; text: string }> = {
  s1: { stroke: "stroke-s1", fill: "fill-s1", soft: "fill-s1/15", bg: "bg-s1", text: "text-s1" },
  s2: { stroke: "stroke-s2", fill: "fill-s2", soft: "fill-s2/15", bg: "bg-s2", text: "text-s2" },
  s3: { stroke: "stroke-s3", fill: "fill-s3", soft: "fill-s3/15", bg: "bg-s3", text: "text-s3" },
  s4: { stroke: "stroke-s4", fill: "fill-s4", soft: "fill-s4/15", bg: "bg-s4", text: "text-s4" },
  s5: { stroke: "stroke-s5", fill: "fill-s5", soft: "fill-s5/15", bg: "bg-s5", text: "text-s5" },
  good: { stroke: "stroke-good", fill: "fill-good", soft: "fill-good/15", bg: "bg-good", text: "text-good" },
  bad: { stroke: "stroke-bad", fill: "fill-bad", soft: "fill-bad/15", bg: "bg-bad", text: "text-bad" },
  warn: { stroke: "stroke-warn", fill: "fill-warn", soft: "fill-warn/15", bg: "bg-warn", text: "text-warn" },
};

export function toneClasses(tone: Tone): { stroke: string; fill: string; soft: string; bg: string; text: string } {
  return TONES[tone];
}

export interface ElementSize {
  readonly width: number;
  readonly height: number;
}

/** The size of an element in CSS px, kept up to date as it is resized. */
export function useElementSize<T extends HTMLElement>(): readonly [RefObject<T | null>, ElementSize] {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState<ElementSize>({ width: 0, height: 0 });
  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setSize((previous) => (previous.width === width && previous.height === height ? previous : { width, height }));
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);
  return [ref, size];
}

function extent(values: readonly number[]): readonly [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const value of values) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return Number.isFinite(min) ? [min, max] : [0, 1];
}

/** Round ticks (1, 2, 2.5, 5 times a power of ten) covering [min, max]. */
function niceTicks(min: number, max: number, count: number): number[] {
  const span = max - min || Math.abs(max) || 1;
  const rough = span / Math.max(1, count - 1);
  const power = Math.pow(10, Math.floor(Math.log10(rough)));
  const unit = [1, 2, 2.5, 5, 10].map((m) => m * power).find((candidate) => candidate >= rough) ?? 10 * power;
  const first = Math.floor(min / unit) * unit;
  const ticks: number[] = [];
  for (let tick = first; tick < max + unit; tick += unit) ticks.push(Math.round(tick * 1e6) / 1e6);
  return ticks;
}

export function Sparkline({
  values,
  tone = "s1",
  className = "h-8 w-full",
}: {
  readonly values: readonly number[];
  readonly tone?: Tone;
  readonly className?: string;
}): ReactElement {
  const [min, max] = extent(values);
  const span = max - min || 1;
  const last = Math.max(1, values.length - 1);
  const points = values.map((value, i) => `${((i / last) * 100).toFixed(2)},${(26 - ((value - min) / span) * 24).toFixed(2)}`);
  const classes = TONES[tone];
  return (
    <svg viewBox="0 0 100 28" preserveAspectRatio="none" className={className} aria-hidden="true">
      <polygon points={`0,28 ${points.join(" ")} 100,28`} className={classes.soft} />
      <polyline points={points.join(" ")} fill="none" strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" className={classes.stroke} />
    </svg>
  );
}

const AREA_PAD = { top: 10, right: 12, bottom: 22, left: 44 } as const;

export function AreaChart({
  values,
  labels,
  tone = "s1",
  format = String,
  threshold,
  ariaLabel,
}: {
  readonly values: readonly number[];
  /** One label per value, shown on the x axis and in the hover tooltip. */
  readonly labels: readonly string[];
  readonly tone?: Tone;
  readonly format?: (value: number) => string;
  /** A dashed reference line, for example a limit the series should stay under. */
  readonly threshold?: { readonly value: number; readonly label: string };
  readonly ariaLabel: string;
}): ReactElement {
  const [ref, { width, height }] = useElementSize<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const classes = TONES[tone];

  const [dataMin, dataMax] = extent(threshold ? [...values, threshold.value] : values);
  const ticks = niceTicks(Math.min(0, dataMin), dataMax, 4);
  const yMin = ticks[0] ?? 0;
  const yMax = ticks[ticks.length - 1] ?? 1;
  const plotW = Math.max(1, width - AREA_PAD.left - AREA_PAD.right);
  const plotH = Math.max(1, height - AREA_PAD.top - AREA_PAD.bottom);
  const x = (i: number): number => AREA_PAD.left + (i / Math.max(1, values.length - 1)) * plotW;
  const y = (value: number): number => AREA_PAD.top + (1 - (value - yMin) / (yMax - yMin || 1)) * plotH;
  const line = values.map((value, i) => `${x(i).toFixed(1)},${y(value).toFixed(1)}`).join(" ");
  const baseline = (AREA_PAD.top + plotH).toFixed(1);
  const xLabelAt = [0, Math.floor((values.length - 1) / 2), values.length - 1];
  const hoverValue = hover === null ? undefined : values[hover];

  return (
    <div ref={ref} className="relative h-full w-full select-none">
      {width > 0 && height > 0 ? (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={ariaLabel}
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            const ratio = (event.clientX - box.left - AREA_PAD.left) / plotW;
            setHover(Math.min(values.length - 1, Math.max(0, Math.round(ratio * (values.length - 1)))));
          }}
          onPointerLeave={() => {
            setHover(null);
          }}
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={AREA_PAD.left} x2={AREA_PAD.left + plotW} y1={y(tick)} y2={y(tick)} className="stroke-line" strokeWidth="1" />
              <text x={AREA_PAD.left - 8} y={y(tick)} textAnchor="end" dominantBaseline="middle" className="fill-muted text-[10px]">
                {format(tick)}
              </text>
            </g>
          ))}
          <polygon points={`${x(0).toFixed(1)},${baseline} ${line} ${x(values.length - 1).toFixed(1)},${baseline}`} className={classes.soft} />
          <polyline points={line} fill="none" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" className={classes.stroke} />
          {threshold ? (
            <g>
              <line x1={AREA_PAD.left} x2={AREA_PAD.left + plotW} y1={y(threshold.value)} y2={y(threshold.value)} strokeDasharray="4 4" className="stroke-bad/70" strokeWidth="1" />
              <text x={AREA_PAD.left + plotW} y={y(threshold.value) - 4} textAnchor="end" className="fill-bad text-[10px]">
                {threshold.label}
              </text>
            </g>
          ) : null}
          {xLabelAt.map((index, slot) => (
            <text key={index} x={x(index)} y={height - 6} textAnchor={slot === 0 ? "start" : slot === 2 ? "end" : "middle"} className="fill-muted text-[10px]">
              {labels[index]}
            </text>
          ))}
          {hover !== null && hoverValue !== undefined ? (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={AREA_PAD.top} y2={AREA_PAD.top + plotH} className="stroke-line-strong" strokeWidth="1" />
              <circle cx={x(hover)} cy={y(hoverValue)} r="4" className={`${classes.fill} stroke-panel`} strokeWidth="2" />
            </g>
          ) : null}
        </svg>
      ) : null}
      {hover !== null && hoverValue !== undefined ? (
        <div
          className="pointer-events-none absolute top-2 rounded-md border border-line bg-panel px-2 py-1 text-[11px] shadow-md"
          style={{ left: Math.min(Math.max(x(hover) + 10, 0), Math.max(0, width - 120)) }}
        >
          <div className="text-muted">{labels[hover]}</div>
          <div className="font-semibold tabular-nums">{format(hoverValue)}</div>
        </div>
      ) : null}
    </div>
  );
}

export interface BarItem {
  readonly label: string;
  readonly value: number;
  readonly tone?: Tone;
}

/** Horizontal bars, one row per item, scrolling when the pane is short. */
export function BarChart({
  items,
  format = String,
  tone = "s1",
}: {
  readonly items: readonly BarItem[];
  readonly format?: (value: number) => string;
  readonly tone?: Tone;
}): ReactElement {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <ul className="h-full space-y-2.5 overflow-y-auto px-3 py-3">
      {items.map((item) => (
        <li key={item.label} className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_auto] items-center gap-3 text-xs">
          <span className="truncate text-muted" title={item.label}>
            {item.label}
          </span>
          <span className="h-2 overflow-hidden rounded-full bg-line/70" aria-hidden="true">
            <span className={`block h-full rounded-full ${TONES[item.tone ?? tone].bg}`} style={{ width: `${((item.value / max) * 100).toFixed(1)}%` }} />
          </span>
          <span className="w-14 text-right font-medium tabular-nums">{format(item.value)}</span>
        </li>
      ))}
    </ul>
  );
}

export interface DonutSlice {
  readonly label: string;
  readonly value: number;
  readonly tone: Tone;
}

/** A ring with its legend; the legend moves beside the ring when the pane is wide. */
export function Donut({
  slices,
  centerLabel,
  format = String,
}: {
  readonly slices: readonly DonutSlice[];
  readonly centerLabel: string;
  readonly format?: (value: number) => string;
}): ReactElement {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0) || 1;
  // Each slice starts where the one before it ends, as a share of the ring (0 to 100).
  const arcs = slices.map((slice, i) => ({
    slice,
    share: (slice.value / total) * 100,
    start: (slices.slice(0, i).reduce((sum, earlier) => sum + earlier.value, 0) / total) * 100,
  }));
  return (
    <div className="@container h-full w-full overflow-y-auto p-3">
      <div className="flex min-h-full flex-col items-center justify-center gap-3 @md:flex-row @md:gap-6">
        <div className="relative aspect-square w-full max-w-36 shrink-0">
          <svg viewBox="0 0 42 42" className="h-full w-full -rotate-90" role="img" aria-label={`${centerLabel}: ${slices.map((slice) => `${slice.label} ${format(slice.value)}`).join(", ")}`}>
            <circle cx="21" cy="21" r="15.9155" fill="none" strokeWidth="5" className="stroke-line/70" />
            {arcs.map(({ slice, share, start }) => (
              <circle
                key={slice.label}
                cx="21"
                cy="21"
                r="15.9155"
                fill="none"
                strokeWidth="5"
                strokeDasharray={`${Math.max(0, share - 0.8).toFixed(2)} ${(100 - Math.max(0, share - 0.8)).toFixed(2)}`}
                strokeDashoffset={(-start).toFixed(2)}
                className={TONES[slice.tone].stroke}
              />
            ))}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-lg font-semibold tabular-nums">{format(total)}</span>
            <span className="text-[10px] uppercase tracking-wider text-muted">{centerLabel}</span>
          </div>
        </div>
        <ul className="w-full min-w-0 max-w-56 space-y-1.5 text-xs">
          {slices.map((slice) => (
            <li key={slice.label} className="flex items-center gap-2">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${TONES[slice.tone].bg}`} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-muted">{slice.label}</span>
              <span className="font-medium tabular-nums">{((slice.value / total) * 100).toFixed(0)}%</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
