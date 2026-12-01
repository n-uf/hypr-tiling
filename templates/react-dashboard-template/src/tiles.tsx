import type { TilingTile } from "@n-uf/hypr-tiling";
import type { TileId } from "./layout";
import { AlertsPane } from "./panes/alerts-pane";
import { LatencyPane, PagesPane, RoutesPane, SourcesPane, TrafficPane } from "./panes/chart-panes";
import { EventsPane } from "./panes/events-pane";
import { KpiPane } from "./panes/kpi-pane";
import { LogPane } from "./panes/log-pane";

/**
 * The tile pool: every pane the dashboard can show. A tile is a title, a line
 * under it (`description`) and a React element; the renderer draws the pane
 * frame (header, drag, maximize) around it. The tiles hold no data themselves,
 * they read it from the data context.
 */
export const tiles: ReadonlyArray<TilingTile & { readonly id: TileId }> = [
  // Overview
  { id: "sessions", title: "Sessions", description: "Today, live", content: <KpiPane metric="sessions" /> },
  { id: "conversion", title: "Conversion", description: "Today, live", content: <KpiPane metric="conversion" /> },
  { id: "errors", title: "Error rate", description: "Today, live", content: <KpiPane metric="errors" /> },
  { id: "p95", title: "p95 latency", description: "Today, live", content: <KpiPane metric="p95" /> },
  { id: "traffic", title: "Traffic", description: "Sessions per day, 30 days", content: <TrafficPane /> },
  { id: "sources", title: "Traffic sources", description: "Share of sessions", content: <SourcesPane /> },
  { id: "pages", title: "Top pages", description: "Views, 30 days", content: <PagesPane /> },
  // Performance: the same metrics as tiles of their own, one seat each
  { id: "perf-sessions", title: "Sessions", description: "Load, today", content: <KpiPane metric="sessions" /> },
  { id: "perf-p95", title: "p95 latency", description: "Today, live", content: <KpiPane metric="p95" /> },
  { id: "perf-errors", title: "Error rate", description: "Today, live", content: <KpiPane metric="errors" /> },
  { id: "latency", title: "Latency", description: "p95 per day, 30 days", content: <LatencyPane /> },
  { id: "routes", title: "Slowest routes", description: "p95 by route", content: <RoutesPane /> },
  // Incidents
  { id: "alerts", title: "Alerts", description: "Sample rules", content: <AlertsPane /> },
  { id: "inc-errors", title: "Error rate", description: "Today, live", content: <KpiPane metric="errors" /> },
  { id: "logs", title: "Live log", description: "Newest at the bottom", content: <LogPane /> },
  { id: "events", title: "Recent events", description: "Latest 40, click a header to sort", content: <EventsPane /> },
];
