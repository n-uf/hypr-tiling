---
title: "React resizable split panel: dividers, sizes, saving"
description: "Build a react resizable split panel with hypr-tiling: drag dividers, pin a pane to pixels, nest splits, save the sizes, and see when a plain splitter fits."
h1: "Build a react resizable split panel with draggable dividers"
mainKeyword: "react resizable split panel"
kind: use-case
draft: false
published: 2026-12-08
updated: 2026-12-11
author: n-uf
takeaways:
  - "In hypr-tiling a split is one node with an axis, a ratio and two children; dragging the divider between them changes the ratio and reports it through onLayoutChange."
  - "Three panes or more are nested splits, and a pane can be pinned to a pixel width or height (sizing: static) while the rest share space by ratio."
  - "A pane keeps its minimum size while a divider is dragged, and the gap and minimums are set in config or per split."
  - "The layout is plain JSON, so saving the sizes is writing the tree to storage; createPersistedTilingLayout does the localStorage version."
  - "A plain splitter such as Allotment or react-resizable-panels is simpler when panes only resize; hypr-tiling needs React 19, and its README opens with a Not yet stable notice."
faq:
  - q: "Can a pane collapse?"
    a: "Yes, as an opt-in. Set interaction.paneTitleBarControls.collapse to true and the pane gets a collapse control that pins it to its title bar's extent. The README lists this as titlebar-only pane collapse, and onPaneCollapsedChange reports it. Dragging a divider stops at a pane's minimum size."
  - q: "Can I split vertically and horizontally?"
    a: "Yes. Each split has an axis, horizontal or vertical, and splits nest, so a sidebar beside a column of stacked panes is a horizontal split whose second child is a vertical one. A horizontal split puts its children side by side, the first on the left; a vertical one stacks them."
  - q: "Can users resize panes but not move them?"
    a: "Yes. Every interaction is on by default and narrowed through the interaction prop: rearrange: false stops drags that move panes, while resize still works. resize also takes horizontal, vertical or none to limit which dividers move. TILING_DASHBOARD_PRESET goes further and also turns off focus, maximize and pane switching."
  - q: "Does it work on touch screens?"
    a: "Partly. On a touch screen a pane drag starts with a long press (interaction.touchDrag, on by default). Since 26.11.13, config.fold (off by default) folds a split that doesn't fit into a spine you open by tap, arrow keys or a sideways swipe. While it folds, a mouse or a pen can move a pane drawn open and a touch turns the fold instead. Test on your own devices."
  - q: "Do I need Tailwind and React 19?"
    a: "React 19 yes; Tailwind only for the built-in themes, and the default theme is one of them. The peer range is React ^19. Layout works without Tailwind, because the structural CSS ships with the package. Without a Tailwind scan of the package's dist folder, pass your own theme, or the pane chrome stays unstyled."
sources:
  - title: "@n-uf/hypr-tiling README at v26.11.13 (Not yet stable notice, install, Tailwind, programmatic layout API, persisted layout, features)"
    url: "https://github.com/n-uf/hypr-tiling/blob/v26.11.13/packages/hypr-tiling/README.md"
    checked: 2026-11-30
  - title: "@n-uf/hypr-tiling CHANGELOG at v26.11.13 (config.fold, spines, moving panes off while folding)"
    url: "https://github.com/n-uf/hypr-tiling/blob/v26.11.13/packages/hypr-tiling/CHANGELOG.md"
    checked: 2026-11-30
  - title: "@n-uf/hypr-tiling API report at v26.11.13 (TilingSplitNode, TilingPaneSizing, TilingLayoutConfig, TilingResizeCapability)"
    url: "https://github.com/n-uf/hypr-tiling/blob/v26.11.13/packages/hypr-tiling/etc/hypr-tiling.api.md"
    checked: 2026-11-30
  - title: "hypr-tiling docs examples at v26.11.13: initial-layout, capabilities, save-restore"
    url: "https://github.com/n-uf/hypr-tiling/tree/v26.11.13/apps/web/src/docs-examples"
    checked: 2026-11-30
  - title: "hypr-tiling documentation (live: define the initial layout, save and restore, API reference)"
    url: "https://hypr-tiling.n-uf.com/docs"
    checked: 2026-11-30
  - title: "@n-uf/hypr-tiling on npm (latest 26.11.13, licence, peers)"
    url: "https://www.npmjs.com/package/@n-uf/hypr-tiling"
    checked: 2026-11-30
  - title: "PolyForm Perimeter License 1.0.1"
    url: "https://polyformproject.org/licenses/perimeter/1.0.1"
    checked: 2026-11-30
  - title: "Allotment README (GitHub)"
    url: "https://github.com/johnwalley/allotment"
    checked: 2026-11-30
  - title: "Allotment documentation: getting started"
    url: "https://allotment.mulberryhousesoftware.com/docs/getting-started"
    checked: 2026-11-30
  - title: "react-resizable-panels README (GitHub)"
    url: "https://github.com/bvaughn/react-resizable-panels"
    checked: 2026-11-30
  - title: "react-resizable-panels package.json (version, licence, React peer range)"
    url: "https://raw.githubusercontent.com/bvaughn/react-resizable-panels/main/package.json"
    checked: 2026-11-30
  - title: "react-split-pane README (GitHub)"
    url: "https://github.com/tomkp/react-split-pane"
    checked: 2026-11-30
related:
  - /use-cases/react-dockable-panels
  - /use-cases/react-drag-and-drop-dashboard
  - /blog/react-mosaic-alternatives
---

A react resizable split panel in hypr-tiling is one `split` node in the layout tree: an axis, a ratio and two children. The user drags the divider between them, the renderer reports the new ratio through `onLayoutChange`, and you keep it in state. For three panes or more you nest splits. If dividers are all your screen needs, a plain splitter is simpler, and the last section names the ones to look at.

hypr-tiling is a [react tiling window manager](/) made by n-uf. Its interaction model is inspired by [Hyprland](https://hypr.land/), the tiling Wayland compositor; Hyprland's authors aren't involved. The README opens with a "Not yet stable" notice: the API, theming and saved layout format aren't final, so pin an exact version.

## What is a split?

The layout is plain JSON with three node kinds. A `leaf` holds one tile, a `group` stacks leaves behind a tab strip, and a `split` divides space between two children. A split has:

- `axis`: `"horizontal"` puts the children side by side (the first on the left), `"vertical"` stacks them (the first on top)
- `ratio`: the fraction of the space, from 0 to 1, that `first` gets
- `first` and `second`: any node, so a child can be another split
- optional `gapPx`, `minPaneSizePx` and `sizing` for that split alone

Between the children sits the divider. Its look and spacing come from the `config` prop. The ready-made `DEFAULT_TILING_LAYOUT_CONFIG` sets `gapPx: 6`, `handleSizePx: 4` and `minPaneSizePx: 96`; you can spread it and change a field.

Every node needs a stable `id`, and a leaf's `tileId` points into your list of tiles. The component keeps no layout of its own: the tree is yours.

## How do you build a react resizable split panel with two or three panes?

Install the package with its React 19 peers. Layout works without Tailwind, but the default theme, like every built-in one, is built from Tailwind classes, so give Tailwind the package's `dist` folder to scan or pass your own theme; otherwise the panes lay out without colours, borders or a focus frame (the README has the `content` glob for v3 and the `@source` line for v4):

```bash
pnpm add @n-uf/hypr-tiling react react-dom
```

A layout of three panes is a split inside a split. This follows the shape of the docs' initial-layout example: a navigation pane on the left, then a list and a detail pane side by side.

```tsx
import { useState, type ReactElement } from "react";
import {
  TilingRenderer,
  DEFAULT_TILING_LAYOUT_CONFIG,
  type TilingLayoutNode,
  type TilingTile,
} from "@n-uf/hypr-tiling";

const tiles: TilingTile[] = [
  { id: "nav", title: "Navigation", content: "Links" },
  { id: "list", title: "List", content: "Rows" },
  { id: "detail", title: "Detail", content: "Selected row" },
];

const initialLayout: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.2,
  first: { kind: "leaf", id: "nav-pane", tileId: "nav" },
  second: {
    kind: "split",
    id: "main",
    axis: "horizontal",
    ratio: 0.4,
    first: { kind: "leaf", id: "list-pane", tileId: "list" },
    second: { kind: "leaf", id: "detail-pane", tileId: "detail" },
  },
};

export function SplitPanes(): ReactElement {
  const [layout, setLayout] = useState<TilingLayoutNode>(initialLayout);
  return (
    <TilingRenderer
      layout={layout}
      tiles={tiles}
      config={DEFAULT_TILING_LAYOUT_CONFIG}
      onLayoutChange={setLayout}
    />
  );
}
```

That's the whole component. Drag either divider and `setLayout` receives a new tree with the changed `ratio`. To split the right-hand side top and bottom instead, change the inner split's `axis` to `"vertical"`. The docs' [initial layout recipe](/docs/initial-layout) builds a larger tree with a tab group in it.

## Pin a pane to pixels, or let it flex

By default every pane shares space by ratio. To hold a pane at a fixed width, set `sizing` on its leaf:

```tsx
const nav = {
  kind: "leaf",
  id: "nav-pane",
  tileId: "nav",
  sizing: { width: "static", widthPx: 220 },
} as const;
```

A `TilingPaneSizing` has a `width` and a `height` mode, each `"static"` or `"flexible"`, plus `widthPx` and `heightPx` for the pinned size. A static pane is held to its measured pixel size instead of following the ratio. Users can pin a pane themselves from its title bar, through a sizing control that is on by default. From code, `setLeafSizing` on `@n-uf/hypr-tiling/engine` does the same to a tree. That entry is marked beta in the README, so pin your version.

A pinned pane changes what users can do with it: the README lists a statically sized pane among the places where a drag is refused. The minimum sizes still apply.

For minimums, the order from most to least specific is: a leaf's `minBBoxPx` (`widthPx`, `heightPx`), the split's `minPaneSizePx`, then `config.minPaneSizePx`. A pane keeps at least that size while a divider is dragged, so the divider stops there. For example, `minPaneSizePx: 160` on the inner split above keeps the list and detail panes at 160 px or more.

To let a pane shrink to its title bar instead, turn on the opt-in collapse control with `interaction={{ paneTitleBarControls: { collapse: true } }}`.

## Which dividers can users move?

Every interaction is on by default, and one `interaction` prop narrows it. `resize` takes `"both"`, `"horizontal"`, `"vertical"` or `"none"`, and `rearrange: false` stops panes from being dragged to new places while the dividers keep working:

```tsx
<TilingRenderer
  layout={layout}
  tiles={tiles}
  config={DEFAULT_TILING_LAYOUT_CONFIG}
  interaction={{ rearrange: false, resize: "horizontal" }}
  onLayoutChange={setLayout}
/>
```

That makes a plain resizable layout with a tiling renderer underneath. `TILING_DASHBOARD_PRESET` goes further and is meant for fixed dashboards, so it isn't the one to start from for dividers.

## Set a size from your own code

Because you own the tree, a "reset sizes" or "half and half" button is a state update. The pure reducers on `@n-uf/hypr-tiling/engine` take a layout and return a new one: `updateSplitRatio` sets a split's ratio by its id, and `toggleSplitAxis` flips a split between side by side and stacked.

```ts
import { updateSplitRatio } from "@n-uf/hypr-tiling/engine";

setLayout((current) => updateSplitRatio(current, "main", 0.5));
```

The README says these reducers are never refused, since they're your own edits to your own tree; only a move the user makes is judged by the drag rules.

## Keep the sizes

The tree is plain JSON, so saving the sizes is writing it to storage in `onLayoutChange` and reading it back on load. `createPersistedTilingLayout` does the `localStorage` version:

```tsx
import { createPersistedTilingLayout } from "@n-uf/hypr-tiling";

const persisted = createPersistedTilingLayout({
  storageKey: "split-panes.layout",
  expectedTileIds: ["nav", "list", "detail"],
  fallbackLayout: initialLayout,
  config: DEFAULT_TILING_LAYOUT_CONFIG,
});

// useState(() => persisted.load())
// onLayoutChange={(next) => setLayout(persisted.commit(next))}
// persisted.reset() restores the fallback tree
```

`load()` checks the saved tree and repairs a damaged one, or returns your fallback when nothing is stored. The storage key, tile ids and fallback are yours. The [save and restore recipe](/docs/save-restore-layout) has the full component, and the [drag-and-drop dashboard](/use-cases/react-drag-and-drop-dashboard) page covers saving per user to an API. hypr-tiling has no server-side persistence, accounts or sync.

Because the README warns that a release may change the saved layout format, a saved tree can come back repaired or replaced by your fallback after an upgrade.

## What you get beyond a splitter

The same tree gives users more than dividers, and each part can be switched off. They drag a pane by its header to swap it with another or insert it beside one. They stack panes into a tab group, maximize the focused pane and restore it with Escape, and move focus from the keyboard. Several layouts can share one pool of tiles as workspaces. The [dockable panels](/use-cases/react-dockable-panels) page covers the dragging and tab groups in detail.

There are no floating or pop-out windows: every pane sits in the tiled tree and fills the space.

## When is a plain splitter enough?

When panes only resize and never move, a splitter is less to set up. Three to look at, each from its own pages, read on 30 November 2026:

- **Allotment.** A React split-pane component derived from VS Code, with snap-closed panes, nested split views, show and hide, and persisted sizes. It supports React 17, 18 and 19 and is MIT licensed. You import its stylesheet and give its parent a height.
- **react-resizable-panels.** Panel groups with `minSize`, `maxSize`, collapsible panels and pixel or percentage sizes, grids, and a `Workspace` of draggable tabsets. React 18 and 19, MIT.
- **react-split-pane.** A split pane component with a `direction`, `minSize` and `maxSize` per pane, keyboard resizing, nested layouts and a `usePersistence` hook for `localStorage`. React 17 to 19, MIT.

{{live:/blog/react-resizable-panels-alternatives}}The [react resizable panels alternative](/blog/react-resizable-panels-alternatives) article compares them with docking and tiling libraries.{{/live}}

hypr-tiling is the bigger commitment here. It needs React 19 and the browser DOM, and Tailwind if you use the built-in themes. It is source-available under PolyForm Perimeter 1.0.1, which allows internal and commercial use but not a product that competes with hypr-tiling, so it isn't open source. Pick it when users will also rearrange, group and maximize panes, not for a react resizable split panel alone.

hypr-tiling is made by n-uf. It isn't affiliated with Allotment, react-resizable-panels, react-split-pane or Hyprland, and none of them endorses it.
