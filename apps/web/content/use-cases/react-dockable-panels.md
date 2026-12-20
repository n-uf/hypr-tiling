---
title: "React Dockable Panels: Tabs, Splits, Undock and Save"
description: "React dockable panels in code: drop a pane beside another or into tabs, undock it and save the layout as JSON. Tiled only, no floating windows."
h1: "React dockable panels with a tiled layout"
mainKeyword: "react dockable panels"
kind: use-case
published: 2026-11-04
updated: 2026-12-19
author: n-uf
takeaways:
  - "Docking needs a layout tree that records where each panel sits, drop targets while a panel is dragged, and a way to save the result; hypr-tiling gives you the tree and the drag behaviour, and your app owns the state."
  - "A drop resolves to a swap, an edge insert beside a pane or a group merge onto a tab strip; the strip's eject and ungroup controls undock panes again."
  - "Docking stays inside one tiled tree: hypr-tiling has no floating or pop-out windows and no docking to the screen's edges."
  - "The layout is plain JSON, group nodes included, so you save it from onLayoutChange like any other state."
  - "dockview, FlexLayout and rc-dock name floating or pop-out windows on their own pages; hypr-tiling needs React 19 and is source-available, not open source."
faq:
  - q: "Can users drag a panel out into a floating window?"
    a: "No. hypr-tiling has no floating, free-positioned or pop-out windows: every pane sits in the tiled tree. For floats or pop-outs in their own browser window, dockview, FlexLayout and rc-dock each describe that on their own pages (read on 6 December 2026). To build in-page floating panels yourself, n-uf's @n-uf/docking holds the state but draws nothing."
  - q: "What is the difference between react-dockable and hypr-tiling?"
    a: "@danfessler/react-dockable and @hlorenzi/react-dockable are separate packages by other authors, described on GitHub as a library for dockable tabbed interfaces and a dockable window manager for React. hypr-tiling is not affiliated with either. It docks panels inside one tiled tree, with tab groups, and has no floating or pop-out windows."
  - q: "Which React library docks panels to the edge of the screen?"
    a: "hypr-tiling does not dock to the screen's edges: moveLeafToRoot is the nearest thing, from code only. FlexLayout's README describes docking to the edges of the frame. dockview's licensing page puts edge groups in the free MIT package and lists dock-to-edge and auto-hide edge groups as enterprise-only. For floating or edge-docked panels, check those pages first."
  - q: "How do I save where users docked their panels?"
    a: "Docked groups live in the layout tree, so saving the tree saves them. Write it to storage inside onLayoutChange and read it back on load. It is plain JSON and keeps each group's members and active tab. createPersistedTilingLayout does the localStorage version and repairs a damaged tree on load."
  - q: "What does a pane keep when a user moves it?"
    a: "It keeps its React instance, state, scroll offsets and keyboard focus: hypr-tiling moves the pane's DOM node instead of remounting it. An iframe in the pane keeps its page in browsers with Element.moveBefore (Chrome and Edge 133+, Firefox 144+). In Safari, on iOS and in older Android Chrome and WebViews, the pane is removed and reinserted, so an iframe reloads."
sources:
  - title: "hypr-tiling README (repository root, origin/main)"
    url: "https://github.com/n-uf/hypr-tiling/blob/main/README.md"
    checked: 2026-11-04
  - title: "@n-uf/hypr-tiling package README (install, Tailwind, versioning, programmatic layout API, persisted layout, Tab groups, Multi-select grouping, Maximize, Features)"
    url: "https://github.com/n-uf/hypr-tiling/blob/main/packages/hypr-tiling/README.md"
    checked: 2026-11-04
  - title: "@n-uf/hypr-tiling CHANGELOG, 26.11.13 (config.fold, spines, folded panes can't be moved)"
    url: "https://github.com/n-uf/hypr-tiling/blob/v26.11.13/packages/hypr-tiling/CHANGELOG.md"
    checked: 2026-11-28
  - title: "@n-uf/hypr-tiling README at v26.12.5 (stable pane identity: what a move keeps; dragging in a folded layout)"
    url: "https://github.com/n-uf/hypr-tiling/blob/v26.12.5/packages/hypr-tiling/README.md"
    checked: 2026-12-06
  - title: "hypr-tiling public entry points (index.ts, engine.ts) at origin/main"
    url: "https://github.com/n-uf/hypr-tiling/tree/main/packages/hypr-tiling"
    checked: 2026-11-04
  - title: "hypr-tiling API reports (public entry and engine entry)"
    url: "https://github.com/n-uf/hypr-tiling/tree/main/packages/hypr-tiling/etc"
    checked: 2026-11-04
  - title: "hypr-tiling docs examples: initial-layout, commands, group-split-maximize, dashboard-app, capabilities"
    url: "https://github.com/n-uf/hypr-tiling/tree/main/apps/web/src/docs-examples"
    checked: 2026-11-04
  - title: "hypr-tiling documentation (live: guides, API reference for keymap, touchDrag, grouping)"
    url: "https://hypr-tiling.n-uf.com/docs"
    checked: 2026-11-04
  - title: "@n-uf/hypr-tiling on npm (peers, licence field)"
    url: "https://registry.npmjs.org/@n-uf/hypr-tiling"
    checked: 2026-11-04
  - title: "PolyForm Perimeter License 1.0.1"
    url: "https://polyformproject.org/licenses/perimeter/1.0.1"
    checked: 2026-11-04
  - title: "Hyprland"
    url: "https://hypr.land/"
    checked: 2026-11-04
  - title: "@n-uf/docking README (what it holds, draws nothing, not yet stable)"
    url: "https://github.com/n-uf/motion/blob/main/packages/docking/README.md"
    checked: 2026-12-01
  - title: "@n-uf/docking design page"
    url: "https://motion.n-uf.com/docs/docking/"
    checked: 2026-12-01
  - title: "dockview home page"
    url: "https://dockview.dev/"
    checked: 2026-12-06
  - title: "dockview README (GitHub)"
    url: "https://github.com/dockview/dockview"
    checked: 2026-12-06
  - title: "dockview docs: floating groups"
    url: "https://dockview.dev/docs/core/groups/floatingGroups"
    checked: 2026-12-06
  - title: "dockview docs: popout windows"
    url: "https://dockview.dev/docs/core/groups/popoutGroups"
    checked: 2026-12-06
  - title: "dockview docs: licensing (MIT vs Enterprise feature table)"
    url: "https://dockview.dev/docs/overview/licence"
    checked: 2026-12-06
  - title: "FlexLayout README (GitHub)"
    url: "https://github.com/caplin/FlexLayout"
    checked: 2026-12-06
  - title: "FlexLayout docs: popout windows"
    url: "https://github.com/caplin/FlexLayout/blob/master/docs/popout-windows.md"
    checked: 2026-12-06
  - title: "FlexLayout package.json (licence)"
    url: "https://raw.githubusercontent.com/caplin/FlexLayout/master/package.json"
    checked: 2026-12-06
  - title: "rc-dock README (GitHub)"
    url: "https://github.com/ticlo/rc-dock"
    checked: 2026-12-06
  - title: "rc-dock package.json (licence)"
    url: "https://raw.githubusercontent.com/ticlo/rc-dock/master/package.json"
    checked: 2026-12-06
  - title: "@danfessler/react-dockable by DanFessler: README, LICENSE.md and repository page (GitHub)"
    url: "https://github.com/DanFessler/react-dockable"
    checked: 2026-12-19
  - title: "react-dockable by hlorenzi: README and repository page (GitHub)"
    url: "https://github.com/hlorenzi/react-dockable"
    checked: 2026-12-19
  - title: "@hlorenzi/react-dockable package.json (licence)"
    url: "https://raw.githubusercontent.com/hlorenzi/react-dockable/main/package.json"
    checked: 2026-12-19
  - title: "rc-dock documentation"
    url: "https://ticlo.org/rc-dock/"
    checked: 2026-12-06
related:
  - /use-cases/react-drag-and-drop-dashboard
  - /blog/react-mosaic-alternatives
  - /
---

React dockable panels are the kind users drag beside one another, stack into tabs and pull back out again. hypr-tiling does this inside one tiled layout: it gives you the layout tree, the drop targets while a panel is dragged and a layout you save as plain JSON, and your app owns the state. Panels never float or open in a window of their own; if your users need that, the [last section](#when-do-you-need-floating-or-pop-out-windows) names libraries that do. This page is about docking panels in a layout, not a macOS-style icon dock or a slide-out drawer.

hypr-tiling is a [react tiling window manager](/) made by n-uf. Its interaction model is inspired by [Hyprland](https://hypr.land/), the tiling Wayland compositor; Hyprland's authors aren't involved. hypr-tiling is built on n-uf's [@n-uf/placement](https://motion.n-uf.com/docs/placement/), whose tiling drag gives the tree for every move a user makes, and [@n-uf/motion](https://motion.n-uf.com/docs/motion/), which the touch swipe uses.

## What does docking mean in hypr-tiling?

A react docking layout built with hypr-tiling is one tree, and every panel is a pane in it. A drag commits when the user lets go and resolves to one of three outcomes:

- `swap`: the drop lands on the middle of another pane and the two exchange tiles.
- `edge-insert`: the drop lands in one of the four edge bands around a pane's centre, and the dragged pane docks beside it on that side.
- `group-merge`: the drop lands on a group's tab strip and the pane becomes a tab, at the hovered tab's position, or at the end if you drop past the last tab.

A tab strip takes the drop before the body of the pane it sits on. A pane right next to the dragged one in a row or column has no edge band facing along that line: its middle swaps. A drop that would leave a pane under the minimum size, or that needs more room than the target has, is refused, and letting go there puts the layout back.

To undock, the strip has two controls at its right end. Eject moves the active tab out into a pane beside the group; ungroup breaks the whole group back into separate panes. Both are on by default.

A loose pane has no strip to drop on. Users start a group by Alt/Opt+clicking two or more pane headers and pressing the Group button that appears on them. Alt+G groups the focused pane with its reading-order neighbour, or ungroups it if it's already in a group. The [group, split and maximize guide](/docs/group-split-maximize) drives the same moves from your own code.

Other gestures work on the same tree. Alt+Enter maximizes the focused pane without rewriting the layout, and Escape restores it; a maximized group member keeps its tab strip unless you set `maximize.keepGroupTabStrip` to `false`. Alt+M starts keyboard move mode: arrow keys pick a destination pane, Enter commits and Escape cancels. Move mode follows the drag's rules, so it never picks a destination a drag would refuse. On a touch screen a pane drag starts with a long press (`interaction.touchDrag`, on by default). A split that doesn't fit a small screen folds when you set `config.fold` (26.11.13). While it folds, a sideways swipe turns a fold, and a finger held on a title bar (or a mouse or pen) moves a pane drawn open; keyboard move mode stays off.

A free grid of widgets with empty cells is a different model; the [alternatives to react-grid-layout](/blog/react-grid-layout-alternatives) article covers those libraries.

## React dockable libraries at a glance

Each row comes from the project's own page, read on the date in the sources. "Not stated" means that page does not say.

| Library | What its own page says | Floating panels or pop-outs | Licence |
|---|---|---|---|
| dockview | Tabs, groups, drag and drop, floating panels and popout windows; React, Vue, Angular and JavaScript | Floating panels and popout windows | MIT; `dockview-enterprise` has a commercial licence |
| FlexLayout | Tabsets, docking to tabsets or the edges of the frame; React | Floating panels and new browser windows | MIT |
| rc-dock | A `dockbox` for docked panels and a `floatbox` for floating ones | Floating panels and a new browser window | Apache-2.0 |
| @danfessler/react-dockable | "dockable tabbed interfaces for tools, dashboards, and more"; nested panels hold tab windows; a controlled layout and a `useDockableLocalStorage` hook save it; pre-release, "API may change" | Not stated in the README | Free for non-commercial use only; commercial use through GitHub Sponsors tiers, or an Enterprise licence by contact for teams over 10 developers (LICENSE.md) |
| @hlorenzi/react-dockable | "An easy-to-use dockable window manager for React"; your content's state carries over when users rearrange panels; tabs, splits and saving not stated | Not stated in the README | Apache-2.0 (package.json and npm; no licence file in the repository) |
| hypr-tiling | One tiled tree of splits and tab groups; swap, edge insert and tab-group merge; saved as plain JSON; React 19 | No floating, no pop-out, no docking to the screen's edges | PolyForm Perimeter 1.0.1 (source-available) |

If you searched for react-dockable, those two packages are separate projects by other authors; hypr-tiling is not affiliated with either.

## Build dockable panels in React with a tiling tree

Install the package with its React 19 peers:

```bash
pnpm add @n-uf/hypr-tiling react react-dom
```

Versions follow the calendar (`YY.M.R`), and the README says releases may break compatibility, so pin an exact version. Layout works without Tailwind. The default theme, like every built-in one, is built from Tailwind utility classes, so your Tailwind build has to scan the package's `dist` folder (an `@source` line in v4, the `content` array in v3), or you pass your own theme; otherwise the panes lay out without colours, borders or a focus frame. The [quickstart](/docs/quickstart) walks through it.

The layout below is the docs' initial-layout example with the tiles given some content. Files sit on the left; the editor sits above a group that holds Terminal and Problems behind a tab strip:

```tsx
import { useState, type ReactElement } from "react";
import {
  TilingRenderer,
  DEFAULT_TILING_LAYOUT_CONFIG,
  type TilingInteractionCapabilities,
  type TilingLayoutNode,
  type TilingTile,
} from "@n-uf/hypr-tiling";

const tiles: TilingTile[] = [
  { id: "files", title: "Files", content: "File tree" },
  { id: "editor", title: "Editor", content: "Code goes here" },
  { id: "terminal", title: "Terminal", content: "$ pnpm dev" },
  { id: "problems", title: "Problems", content: "No problems found" },
];

const initialLayout: TilingLayoutNode = {
  kind: "split", id: "root", axis: "horizontal", ratio: 0.25,
  first: { kind: "leaf", id: "files-pane", tileId: "files" },
  second: {
    kind: "split", id: "main", axis: "vertical", ratio: 0.7,
    first: { kind: "leaf", id: "editor-pane", tileId: "editor" },
    second: {
      kind: "group", id: "bottom-group", activeMemberId: "terminal-pane",
      members: [
        { kind: "leaf", id: "terminal-pane", tileId: "terminal" },
        { kind: "leaf", id: "problems-pane", tileId: "problems" },
      ],
    },
  },
};

// Tabs under the pane body, and no "ungroup" button on the strip.
const interaction: TilingInteractionCapabilities = {
  grouping: {
    enable: true,
    showGroupTabStrip: true,
    groupTabStrip: { placement: "bottom", showEject: true, showUngroup: false },
  },
};

export function DockablePanels(): ReactElement {
  const [layout, setLayout] = useState<TilingLayoutNode>(initialLayout);
  return (
    <TilingRenderer
      layout={layout}
      tiles={tiles}
      config={DEFAULT_TILING_LAYOUT_CONFIG}
      interaction={interaction}
      onLayoutChange={setLayout}
    />
  );
}
```

`TilingRenderer` is controlled. Nothing changes behind your back: when a user drags Files onto the Terminal and Problems strip, the new tree comes out through `onLayoutChange` and you pass it back in.

Every interaction is on by default, so the `interaction` prop only narrows. In `grouping`, `groupTabStrip.placement` is `"top"` or `"bottom"`, `showEject` and `showUngroup` default to `true`, and `height` defaults to 28 pixels. `grouping: false` turns tab groups off and leaves swap and edge insert. `rearrange: false` makes panes undraggable, so no drop zones appear at all. If you hide the built-in strip with `showGroupTabStrip: false`, a custom `renderTile` can mark its own header as a drop target with `groupDropTargetRef`.

## Try it

- Run the layout above in the [quickstart](/docs/quickstart).
- Open the runnable [docs examples](/docs/examples): a metrics dashboard and a terminal grid.

## How do you dock panels from your own buttons?

Take a ref to the renderer and dispatch typed commands, the same set the drag and keyboard layers use. This trims the docs' commands example:

```tsx
import { useRef } from "react";
import type { TilingCommandHandle } from "@n-uf/hypr-tiling";

// Inside your component; pass it as <TilingRenderer ref={handle} … />.
const handle = useRef<TilingCommandHandle>(null);

// Dock the editor into the bottom tabs.
const dockEditor = (): void =>
  handle.current?.dispatch({
    kind: "add-to-group", groupId: "bottom-group", sourceLeafId: "editor-pane",
  });

// Undock Problems: it becomes a pane of its own beside the group.
const undockProblems = (): void =>
  handle.current?.dispatch({
    kind: "remove-from-group", groupId: "bottom-group", memberId: "problems-pane",
  });

// Dock Files to the right of the editor.
const dockFilesRight = (): void =>
  handle.current?.dispatch({
    kind: "insert-adjacent",
    sourceLeafId: "files-pane", targetLeafId: "editor-pane", placement: "right",
  });
```

A command for a capability you've turned off is a safe no-op. The [buttons recipe](/docs/commands) has the full component.

Because you own the tree, you can also change it with the pure reducers. Each takes a layout and returns a new one:

```ts
import { groupLeaves, insertLeafAdjacent, ungroupNode } from "@n-uf/hypr-tiling/engine";

setLayout((current) => groupLeaves(current, ["files-pane", "editor-pane"]));
setLayout((current) => insertLeafAdjacent(current, "files-pane", "editor-pane", "right"));
setLayout((current) => ungroupNode(current, "bottom-group"));
```

They come from `@n-uf/hypr-tiling/engine`, the React-free entry that the README marks beta, not from the package root, so pin your version. `insertLeafAdjacent` moves a pane that's already in the tree.

One more reducer, `moveLeafToRoot`, takes a pane out and makes it one side (`"first"` or `"second"`) of a new root-level split, with the rest of the tree on the other. It's the nearest thing to docking at the outer edge, and only from code: no drag drop zone does it, and hypr-tiling doesn't dock to the screen's edges.

## Keep the layout users docked

The tree is plain JSON, and group nodes carry their members and `activeMemberId`, so where users docked their panels is saved like any other layout: write it in `onLayoutChange`, read it on load. The [drag-and-drop dashboard](/use-cases/react-drag-and-drop-dashboard) page has the code for `localStorage`, for `createPersistedTilingLayout` (which repairs a damaged tree on load) and for a per-user API. hypr-tiling has no server-side persistence, accounts or sync; that part is yours.

## When do you need floating or pop-out windows?

If a react dock layout to you means IDE-style tabs and splits, hypr-tiling covers it. Most of what comes up for react docking panels or react dockable windows, though, is a docking manager that also lets a panel float over the layout or open in its own browser window. hypr-tiling can't do that, so if your users need it, pick one of these. Each line comes from the project's own pages, read on 6 December 2026. {{live:/use-cases/react-resizable-split-panes}}If your users only resize regions and never dock, a [resizable split panel](/use-cases/react-resizable-split-panes) is the smaller job.{{/live}}

- dockview's home page lists tabs, groups, drag and drop, floating panels and popout windows. Its README says it supports React, Vue, Angular and JavaScript, and that everything in the repository is MIT except `dockview-enterprise`, which has a commercial licence. Its licensing page puts floating groups, popout windows and edge groups in the MIT package; auto-hide edge groups, dock-to-edge groups and keyboard docking are enterprise-only. Popout windows need a blank HTML page on your site (`/popout.html` by default).
- FlexLayout's README describes a layout manager for React with tabsets, docking to tabsets or the edges of the frame, and popping tabs out into floating panels or new browser windows. Its popout docs say a popout needs a `popout.html` page hosted next to the main page.
- rc-dock's README describes a dock layout for React components with a `dockbox` for docked panels and a `floatbox` for floating ones, and shows a panel popped out as a new browser window.

The [react mosaic alternatives](/blog/react-mosaic-alternatives) article compares these and the other options by layout model, tabs, pop-outs, React support and licence. {{live:/blog/dockview-react-alternatives}}For dockview on its own, the [dockview React alternatives](/blog/dockview-react-alternatives) article lists what else to try and where each one fits.{{/live}}

If you would rather build floating panels and edge docks yourself, n-uf's [@n-uf/docking](https://motion.n-uf.com/docs/docking/) keeps a window's bars, columns, rails and floating panels as one plain-data dock state and works out the rects and drop targets. It has no React components and draws nothing, so your app renders every panel and tab, and its README marks it not yet stable. See the [docking layouts demo](https://motion.n-uf.com/docking-layouts/), which docks one workspace four ways live and sketches five more.

hypr-tiling fits when every pane should stay inside one tiled screen and fill it: dashboards, IDE-like tools, operator consoles. The [hypr-tiling home page](/) is laid out in its own panes. Know the limits before you start. It needs React 19 and the browser DOM. It is source-available under PolyForm Perimeter 1.0.1, which allows internal and commercial use but not a product that competes with hypr-tiling, so it isn't open source. It is in active development and releases may break compatibility.

hypr-tiling is made by n-uf and is independent of dockview (Dockview Ltd), FlexLayout (Caplin), rc-dock (ticlo), @danfessler/react-dockable (DanFessler), @hlorenzi/react-dockable (hlorenzi) and Hyprland; none of them is affiliated with it or endorses it.
