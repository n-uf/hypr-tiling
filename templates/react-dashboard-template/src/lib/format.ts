// Number formatting for the sample data. A fixed locale keeps screenshots and
// server and browser output identical; change it to your own.

const LOCALE = "en-US";

export function formatNumber(value: number, fractionDigits = 0): string {
  return value.toLocaleString(LOCALE, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
}

/** 12400 becomes "12.4k". */
export function formatCompact(value: number): string {
  return value.toLocaleString(LOCALE, { notation: "compact", maximumFractionDigits: 1 });
}

/** A ratio such as 0.0312 becomes "3.12%". */
export function formatPercent(ratio: number, fractionDigits = 1): string {
  return `${formatNumber(ratio * 100, fractionDigits)}%`;
}

export function formatMs(value: number): string {
  return `${formatNumber(value)} ms`;
}

/** "+4.2%" or "-1.3%", for a change given as a ratio. */
export function formatDelta(ratio: number, fractionDigits = 1): string {
  const sign = ratio > 0 ? "+" : ratio < 0 ? "-" : "";
  return `${sign}${formatNumber(Math.abs(ratio) * 100, fractionDigits)}%`;
}

export function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** UTC clock time, "14:05:09". */
export function formatClock(date: Date): string {
  return `${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}:${pad2(date.getUTCSeconds())}`;
}

/** A short UTC day, "Nov 30". */
export function formatDay(date: Date): string {
  return date.toLocaleDateString(LOCALE, { month: "short", day: "numeric", timeZone: "UTC" });
}
