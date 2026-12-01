import type { TilingLayoutNode, TilingLeafNode, TilingSplitNode, TilingWorkspaceSet } from "@n-uf/hypr-tiling";

// The layout is plain data you own: a tree of splits (side by side or stacked,
// with a ratio) whose leaves point at tiles by id. A workspace is one such tree.
// Add a pane: write the tile in tiles.tsx, add its id here, and seat it in a tree.
//
// Each tile has one seat in one workspace. The library treats a leaf id as one
// pane across the whole set, so a tile seated in two workspaces would stop
// matching its seat once a drag swaps it in one of them. To show the same
// metric twice, make two tiles (see "perf-p95" and "p95" in tiles.tsx).

export const TILE_IDS = [
  // Overview
  "sessions",
  "conversion",
  "errors",
  "p95",
  "traffic",
  "sources",
  "pages",
  // Performance
  "perf-sessions",
  "perf-p95",
  "perf-errors",
  "latency",
  "routes",
  // Incidents
  "alerts",
  "inc-errors",
  "logs",
  "events",
] as const;

export type TileId = (typeof TILE_IDS)[number];

/** Where the layout is saved. Bump the suffix when you change the default so old saves are dropped. */
export const LAYOUT_STORAGE_KEY = "dashboard-template.layout.v1";

/** `leaf:<tile id>` is the library's default name for a seat. */
function leaf(tileId: TileId): TilingLeafNode {
  return { kind: "leaf", id: `leaf:${tileId}`, tileId };
}

/** "horizontal" puts `first` on the left, "vertical" puts it on top. */
function split(id: string, axis: TilingSplitNode["axis"], ratio: number, first: TilingLayoutNode, second: TilingLayoutNode): TilingSplitNode {
  return { kind: "split", id, axis, ratio, first, second };
}

/** Tiles of equal width in one row. */
function row(id: string, tileIds: readonly TileId[]): TilingLayoutNode {
  const [head, ...rest] = tileIds;
  if (head === undefined) throw new Error("row needs at least one tile");
  if (rest.length === 0) return leaf(head);
  return split(`${id}-${rest.length}`, "horizontal", 1 / tileIds.length, leaf(head), row(id, rest));
}

// Overview: a row of KPIs over a master-stack, with the traffic chart as the master.
const overview: TilingLayoutNode = split(
  "overview",
  "vertical",
  0.24,
  row("overview-kpis", ["sessions", "conversion", "errors", "p95"]),
  split("overview-main", "horizontal", 0.62, leaf("traffic"), split("overview-stack", "vertical", 0.5, leaf("sources"), leaf("pages"))),
);

const performance: TilingLayoutNode = split(
  "performance",
  "vertical",
  0.24,
  row("performance-kpis", ["perf-sessions", "perf-p95", "perf-errors"]),
  split("performance-main", "horizontal", 0.6, leaf("latency"), leaf("routes")),
);

const incidents: TilingLayoutNode = split(
  "incidents",
  "horizontal",
  0.4,
  split("incidents-left", "vertical", 0.72, leaf("alerts"), leaf("inc-errors")),
  split("incidents-right", "vertical", 0.5, leaf("logs"), leaf("events")),
);

/** The default arrangement, also what "Reset layout" returns to. */
export const DEFAULT_WORKSPACES: TilingWorkspaceSet = {
  activeId: "overview",
  workspaces: [
    { id: "overview", name: "Overview", layout: overview },
    { id: "performance", name: "Performance", layout: performance },
    { id: "incidents", name: "Incidents", layout: incidents },
  ],
};
