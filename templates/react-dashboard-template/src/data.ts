import { between, createRng, intBetween, pick, pickWeighted, walkStep, type Rng } from "./lib/seed";
import { formatClock, formatDay } from "./lib/format";

// All numbers here are made up. A seeded generator makes them the same on every
// load, and nothing touches the network. To use real data, replace
// `createSimulation` with your own source and keep the `Snapshot` shape.

export const SEED = 20261130;
/** "Now" for the sample data, a fixed UTC moment so the screenshots never change. */
const NOW = Date.UTC(2026, 10, 30, 14, 5, 0);
const DAY_MS = 86_400_000;
const DAYS = 30;

export type Metric = "sessions" | "conversion" | "errors" | "p95";

export type EventType = "purchase" | "signup" | "login" | "refund" | "export" | "error";
export type EventStatus = "ok" | "pending" | "failed";

export interface EventRow {
  readonly id: number;
  readonly time: string;
  readonly type: EventType;
  readonly user: string;
  readonly page: string;
  /** Order value in dollars, or null for events that carry none. */
  readonly value: number | null;
  readonly status: EventStatus;
}

export type LogLevel = "info" | "warn" | "error";

export interface LogLine {
  readonly id: number;
  readonly time: string;
  readonly level: LogLevel;
  readonly source: "web" | "api" | "worker" | "db";
  readonly message: string;
}

export interface Alert {
  readonly id: string;
  readonly severity: "critical" | "warning" | "info";
  readonly title: string;
  readonly detail: string;
  readonly since: string;
  readonly state: "open" | "acknowledged" | "resolved";
}

export interface Snapshot {
  /** One label per day, oldest first; the last day is today and keeps moving. */
  readonly labels: readonly string[];
  readonly series: Readonly<Record<Metric, readonly number[]>>;
  /** Newest first. */
  readonly events: readonly EventRow[];
  /** Oldest first. */
  readonly logs: readonly LogLine[];
}

export interface BreakdownRow {
  readonly label: string;
  readonly value: number;
}

export const PAGES: readonly BreakdownRow[] = [
  { label: "/", value: 48_210 },
  { label: "/pricing", value: 31_480 },
  { label: "/docs/getting-started", value: 22_960 },
  { label: "/blog/launch-notes", value: 17_350 },
  { label: "/signup", value: 12_840 },
  { label: "/features/reports", value: 9_720 },
  { label: "/contact", value: 6_190 },
];

/** p95 latency by route, in ms. */
export const ROUTES: readonly BreakdownRow[] = [
  { label: "POST /api/export", value: 1_240 },
  { label: "GET /api/reports", value: 812 },
  { label: "POST /api/checkout", value: 640 },
  { label: "GET /api/search", value: 388 },
  { label: "GET /api/orders", value: 271 },
  { label: "POST /api/login", value: 196 },
  { label: "GET /api/me", value: 84 },
];

export const SOURCES: readonly BreakdownRow[] = [
  { label: "Direct", value: 41_200 },
  { label: "Organic search", value: 29_800 },
  { label: "Referral", value: 15_400 },
  { label: "Email", value: 12_600 },
  { label: "Social", value: 8_900 },
];

export const ALERTS: readonly Alert[] = [
  { id: "a1", severity: "critical", title: "Checkout error rate above 2%", detail: "POST /api/checkout returns 502 for 3.1% of requests", since: "12 min ago", state: "open" },
  { id: "a2", severity: "warning", title: "p95 latency above the 500 ms target", detail: "GET /api/reports, 812 ms over the last hour", since: "38 min ago", state: "acknowledged" },
  { id: "a3", severity: "warning", title: "Queue depth growing", detail: "export-worker has 214 jobs waiting", since: "1 h ago", state: "open" },
  { id: "a4", severity: "info", title: "Deploy 2026.11.30-2 finished", detail: "web and api, 4 of 4 instances healthy", since: "3 h ago", state: "resolved" },
  { id: "a5", severity: "info", title: "Certificate renews in 14 days", detail: "sample.example, automatic renewal is on", since: "yesterday", state: "open" },
];

const EVENT_TYPES = ["purchase", "signup", "login", "refund", "export", "error"] as const;
const EVENT_WEIGHTS = [22, 14, 40, 3, 12, 9] as const;
const PAGE_PATHS = ["/", "/pricing", "/signup", "/docs", "/checkout", "/reports", "/settings"] as const;

function makeEvent(rng: Rng, id: number, atMs: number): EventRow {
  const type = pickWeighted<EventType>(rng, EVENT_TYPES, EVENT_WEIGHTS);
  const status: EventStatus = type === "error" ? "failed" : rng() < 0.06 ? "pending" : "ok";
  const value = type === "purchase" ? Math.round(between(rng, 12, 420)) : type === "refund" ? -Math.round(between(rng, 12, 160)) : null;
  return {
    id,
    time: formatClock(new Date(atMs)),
    type,
    user: `guest-${intBetween(rng, 0x1000, 0xffff).toString(16)}`,
    page: pick(rng, PAGE_PATHS),
    value,
    status,
  };
}

const LOG_TEMPLATES: ReadonlyArray<{ level: LogLevel; source: LogLine["source"]; weight: number; make: (rng: Rng) => string }> = [
  { level: "info", source: "web", weight: 34, make: (rng) => `GET ${pick(rng, ["/", "/pricing", "/docs", "/signup"] as const)} 200 ${intBetween(rng, 18, 90)}ms` },
  { level: "info", source: "api", weight: 26, make: (rng) => `GET /api/${pick(rng, ["me", "orders", "search", "reports"] as const)} 200 ${intBetween(rng, 40, 380)}ms` },
  { level: "info", source: "worker", weight: 14, make: (rng) => `job export-${intBetween(rng, 4000, 4999)} finished in ${between(rng, 0.4, 2.8).toFixed(1)}s` },
  { level: "warn", source: "db", weight: 9, make: (rng) => `slow query ${intBetween(rng, 300, 900)}ms (orders by customer)` },
  { level: "warn", source: "api", weight: 7, make: (rng) => `retrying upstream call, attempt ${intBetween(rng, 2, 3)} of 3` },
  { level: "error", source: "api", weight: 6, make: () => "POST /api/checkout 502 upstream timeout" },
  { level: "error", source: "worker", weight: 4, make: (rng) => `job export-${intBetween(rng, 4000, 4999)} failed: out of memory` },
];

function makeLog(rng: Rng, id: number, atMs: number): LogLine {
  const template = pickWeighted(rng, LOG_TEMPLATES, LOG_TEMPLATES.map((candidate) => candidate.weight));
  return { id, time: formatClock(new Date(atMs)), level: template.level, source: template.source, message: template.make(rng) };
}

const MAX_EVENTS = 40;
const MAX_LOGS = 60;
const INITIAL_LOGS = 12;
const LOG_EVERY_MS = 2_000;
/** A new event every 4th step. */
const EVENT_EVERY_MS = 8_000;

export interface Simulation {
  /** The data after `tick` steps, one step every 2 seconds. Same tick, same data. */
  advanceTo(tick: number): Snapshot;
}

export function createSimulation(seed: number = SEED): Simulation {
  const rng = createRng(seed);
  const labels: string[] = [];
  const sessions: number[] = [];
  const conversion: number[] = [];
  const errors: number[] = [];
  const p95: number[] = [];

  for (let i = 0; i < DAYS; i += 1) {
    const date = new Date(NOW - (DAYS - 1 - i) * DAY_MS);
    const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
    // Two bad days (22 and 23) so the incident panes have something to show.
    const incident = i === 22 ? 1 : i === 23 ? 2 : 0;
    labels.push(formatDay(date));
    sessions.push(Math.round(11_200 * (weekend ? 0.72 : 1) * (1 + i * 0.004) * (1 + (rng() - 0.5) * 0.12)));
    conversion.push(0.031 + (rng() - 0.5) * 0.004 - (weekend ? 0.001 : 0));
    errors.push(0.0042 * (1 + (rng() - 0.5) * 0.5) * (incident === 1 ? 5 : incident === 2 ? 2.2 : 1));
    p95.push(Math.round(390 * (1 + (rng() - 0.5) * 0.12) * (incident === 1 ? 1.8 : incident === 2 ? 1.3 : 1)));
  }

  let eventId = 0;
  let events: EventRow[] = [];
  for (let n = 1; n <= MAX_EVENTS; n += 1) {
    eventId = n;
    events = [makeEvent(rng, n, NOW - (MAX_EVENTS - n) * EVENT_EVERY_MS), ...events];
  }
  let logId = 0;
  const logs: LogLine[] = [];
  for (let n = 1; n <= INITIAL_LOGS; n += 1) {
    logId = n;
    logs.push(makeLog(rng, n, NOW - (INITIAL_LOGS - n) * LOG_EVERY_MS));
  }

  const today = { sessions: sessions[DAYS - 1] ?? 0, conversion: conversion[DAYS - 1] ?? 0, errors: errors[DAYS - 1] ?? 0, p95: p95[DAYS - 1] ?? 0 };
  let tick = 0;
  let snapshot: Snapshot = { labels, series: { sessions, conversion, errors, p95 }, events, logs };

  function step(): void {
    tick += 1;
    const now = NOW + tick * LOG_EVERY_MS;
    // Today's numbers drift a little; the 29 days before stay put.
    const last = DAYS - 1;
    const next = {
      sessions: Math.round(walkStep(rng, snapshot.series.sessions[last] ?? today.sessions, { start: today.sessions, step: 0.004, min: today.sessions * 0.92, max: today.sessions * 1.08 })),
      conversion: walkStep(rng, snapshot.series.conversion[last] ?? today.conversion, { start: today.conversion, step: 0.02, min: today.conversion * 0.9, max: today.conversion * 1.1 }),
      errors: walkStep(rng, snapshot.series.errors[last] ?? today.errors, { start: today.errors, step: 0.08, min: today.errors * 0.6, max: today.errors * 1.6 }),
      p95: Math.round(walkStep(rng, snapshot.series.p95[last] ?? today.p95, { start: today.p95, step: 0.03, min: today.p95 * 0.85, max: today.p95 * 1.25 })),
    };
    const withToday = (values: readonly number[], value: number): number[] => [...values.slice(0, last), value];
    logId += 1;
    let nextEvents = snapshot.events;
    if (tick % (EVENT_EVERY_MS / LOG_EVERY_MS) === 0) {
      eventId += 1;
      nextEvents = [makeEvent(rng, eventId, now), ...snapshot.events].slice(0, MAX_EVENTS);
    }
    snapshot = {
      labels,
      series: {
        sessions: withToday(snapshot.series.sessions, next.sessions),
        conversion: withToday(snapshot.series.conversion, next.conversion),
        errors: withToday(snapshot.series.errors, next.errors),
        p95: withToday(snapshot.series.p95, next.p95),
      },
      events: nextEvents,
      logs: [...snapshot.logs, makeLog(rng, logId, now)].slice(-MAX_LOGS),
    };
  }

  return {
    advanceTo(target: number): Snapshot {
      while (tick < target) step();
      return snapshot;
    },
  };
}

/** Mean of the last 7 values against the 7 before them, as a ratio (0.05 is +5%). */
export function weekOverWeek(values: readonly number[]): number {
  const mean = (slice: readonly number[]): number => slice.reduce((sum, value) => sum + value, 0) / (slice.length || 1);
  const recent = mean(values.slice(-7));
  const before = mean(values.slice(-14, -7));
  return before === 0 ? 0 : recent / before - 1;
}
