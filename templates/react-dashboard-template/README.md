# React dashboard template

An analytics dashboard in tiles that users drag, resize, group and save: KPI
cards, area, bar and donut charts, a sortable table, a live log and an alert
list, over three workspaces. Built on
[`@n-uf/hypr-tiling`](https://github.com/n-uf/hypr-tiling/tree/main/packages/hypr-tiling).
Vite, React 19, TypeScript and Tailwind v4; **all data is simulated** (a seeded
generator, no network) and there is **no chart or UI library**, no external
font, CDN or analytics.

> [!CAUTION]
> ## Not yet stable
>
> **hypr-tiling is young and still changing. Its API, theming and saved
> layout format are not final.** This template pins `@n-uf/hypr-tiling` to
> **26.11.14**. Version numbers are dates (`YY.M.R`), so a newer release may
> break it, and after an upgrade a saved layout may come back repaired or
> replaced by the default. Read the
> [CHANGELOG](https://github.com/n-uf/hypr-tiling/blob/main/packages/hypr-tiling/CHANGELOG.md)
> before you change the pinned version.

**Licence.** The template code is MIT ([`LICENSE`](./LICENSE)). It needs
`@n-uf/hypr-tiling`, which is source-available under the PolyForm Perimeter
License 1.0.1, not open source: that licence governs hypr-tiling itself. You
may use it in commercial work, not in a product that competes with it.
**Notice:** when you hand someone a build that includes hypr-tiling, that
licence asks you to pass on its terms (or their URL) and this line:

```text
Required Notice: Copyright (c) 2026 n-uf
```

## Get it

[`degit`](https://github.com/Rich-Harris/degit) copies the folder without the
repository's history (it needs Node.js 20 or later, and the destination must be
empty or you pass `--force`):

```bash
npx degit n-uf/hypr-tiling/templates/react-dashboard-template my-dashboard
cd my-dashboard
npm install
npm run dev
```

`npm run build` type-checks and builds to `dist/`. The folder runs on its own:
nothing in it imports from outside.

## What is inside

Three workspaces switch with the tabs, or with `Alt+1`, `Alt+2`, `Alt+3`
(`Alt+arrows` cycle through them). `Alt+Shift+arrows` send the focused pane to
the previous or next workspace, except while the layout is locked.

| Workspace | Panes |
|---|---|
| Overview | four KPI cards (sessions, conversion, error rate, p95 latency), the 30-day traffic area chart as the master pane, traffic sources (donut), top pages (bars) |
| Performance | three KPI cards, the 30-day p95 latency chart with a target line, the slowest routes |
| Incidents | alerts, an error-rate card, a live log, a sortable table of recent events |

In the header: **Live** pauses the simulated data (it steps every 2 seconds),
**Lock layout**, **Reset layout** and a light/dark switch. The theme follows the
system until you choose.

## How the layout works

- **The layout is plain data you own.** `src/layout.ts` holds the default as
  trees of `split` nodes (side by side or stacked, with a ratio) whose leaves
  point at tiles. A workspace is one tree; the three of them make the
  `TilingWorkspaceSet` the renderer shows.
- **Tiles are the panes.** `src/tiles.tsx` lists them: a title, a line under it
  and a React element. The renderer draws the frame (header, drag, maximize);
  the panes in `src/panes/` read the data from a context.
- **Saved in `localStorage`.** `src/lib/persist.ts` stores the whole set a moment
  after each change and loads it back healed with `workspaceSetIssues` and
  `repairWorkspaceSet` (the library's own `createPersistedTilingLayout` does the
  same for a single tree). Change the default layout and bump the suffix of
  `LAYOUT_STORAGE_KEY`, or visitors keep their old arrangement.
- **Lock layout** applies the library's `TILING_DASHBOARD_PRESET`: panes can no
  longer be moved, grouped or maximized, and only the dividers that change a
  pane's height still drag. Workspaces still switch. For a read-only dashboard,
  pass that preset as `interaction` always and drop the button. The choice is
  kept per browser.
- **Reset layout** goes back to the default (`workspaceDefaults` on the renderer,
  `defaults` on the controller).
- **One seat per tile.** The library treats a leaf id as one pane across all
  workspaces, so a drag that swaps two panes would put a tile that sits in two
  workspaces out of step. To show the same metric in two workspaces, make two
  tiles, as `p95` and `perf-p95` are.

To add a pane: write the component in `src/panes/`, add a tile in
`src/tiles.tsx`, its id in `TILE_IDS` and a leaf in one of the trees in
`src/layout.ts`.

## Use your own data

Everything the panes show comes from `src/data.ts`, through
`DashboardDataProvider` in `src/dashboard-data.tsx`. To use real data, replace
`createSimulation` there with a hook that returns the same `Snapshot` shape
(from a fetch, a WebSocket or a query library) and keep the panes as they are.
The ticker in `src/lib/ticker.ts` is the one place that drives the simulated
updates. The numbers, names and addresses in the samples are made up.

## Look and feel

- `src/lib/tokens.css` holds the light and dark colours as CSS variables; the
  page, the charts and the tiler all read them.
- `src/lib/tiling-theme.ts` is a hypr-tiling theme made of Tailwind classes on
  those variables, so one theme serves both schemes. The built-in themes
  (`neon-terminal`, `clean-flat`, `mosaic`) are dark only; to use one, pass
  `themeId` to `TilingRenderer` instead of `theme`.
- `src/index.css` has the `@source` line that makes Tailwind read the
  library's classes. Without it the panes render unstyled.

The files in `src/lib/` are copies of the shared helpers of the
[templates folder](https://github.com/n-uf/hypr-tiling/tree/main/templates); they are yours to edit once copied out.

## Limits

- It is laid out for desktop widths. At phone width the panes get cramped; this
  template makes no claim about phones.
- While you drag a pane, hypr-tiling 26.11.14 draws a small diagnostic caption
  ("drop intent ... action ... axis path") over the target pane. It is the
  library's default and not switchable from `TilingRenderer`'s public props.
- The charts are small and plain (no zoom, no legend toggles). For heavy charting,
  put a chart library inside a pane.
