---
title: "React resizable panels alternative: split, dock or tile"
description: "A react resizable panels alternative depends on the job: Allotment for splits, dockview for docking, hypr-tiling for drag-to-rearrange. Compared fairly."
h1: "A react resizable panels alternative, chosen by what users do"
mainKeyword: "react resizable panels alternative"
kind: comparison
draft: false
published: 2026-12-05
updated: 2026-12-11
author: n-uf
takeaways:
  - "If users only drag dividers, react-resizable-panels is already the right tool: its README covers groups, grids and a Workspace of tabsets, and its package.json lists React 18 and 19."
  - "Allotment and react-split-pane describe resizing split panes; neither page describes moving a pane to a new place."
  - "dockview, FlexLayout and rc-dock name floating or pop-out windows on their own pages, and react-resizable-panels has added both for Workspace tabsets; react-mosaic and hypr-tiling keep every pane in one tiled tree."
  - "hypr-tiling lets users swap panes, insert one beside another and stack panes into tabs, but it needs React 19, and it is source-available, not open source."
  - "hypr-tiling's own README opens with a 'Not yet stable' notice that points to Dockview and react-mosaic for anyone who needs a stable choice."
faq:
  - q: "Does shadcn/ui's Resizable component use react-resizable-panels?"
    a: "Yes. shadcn/ui's Resizable page says the component is built on top of react-resizable-panels (checked 30 November 2026). So when you need something the shadcn wrapper doesn't show, such as pixel sizes, collapsible panels or the Workspace component, read the react-resizable-panels README: the wrapper sits on top of it."
  - q: "Can react-resizable-panels drag panels to swap places?"
    a: "Not plain panels. Panels in a Group are resized with separators, and the README doesn't describe swapping them. Its Workspace component is different: users drag tabs between tabsets, onto a tabset's edge to split it, or into a floating tabset. If users must move whole panes, look at the tiling and docking libraries."
  - q: "Is react-resizable-panels still maintained?"
    a: "Yes, going by its record. On 30 November 2026 its package.json said 4.27.0 and the last commit was a day old. The changelog runs from the Workspace component in 4.16.0 to a keyboard move mode for Workspace tabs in 4.27.0. It has no dates, so check the commit history for recent activity."
  - q: "What is the difference between Allotment and react-resizable-panels?"
    a: "Both resize panes with draggable dividers and both are MIT licensed. Allotment says it is derived from VS Code's split view and supports React 17, 18 and 19. react-resizable-panels adds grids and a Workspace of draggable tabsets, and lists React 18 and 19. Its README mentions collapsible panels and pixel sizes."
  - q: "Can hypr-tiling replace react-resizable-panels?"
    a: "Only if you want a different model. hypr-tiling stores the layout as a tree you own in state, needs React 19, and has no floating or pop-out windows. A fixed sidebar-editor-console shell that only needs dividers is simpler to build with a splitter such as react-resizable-panels."
sources:
  - title: "react-resizable-panels README (GitHub)"
    url: "https://github.com/bvaughn/react-resizable-panels"
    checked: 2026-11-30
  - title: "react-resizable-panels README (raw, main)"
    url: "https://raw.githubusercontent.com/bvaughn/react-resizable-panels/main/README.md"
    checked: 2026-11-30
  - title: "react-resizable-panels CHANGELOG (Workspace in 4.16.0, tabset dragging in 4.17.0, snap points in 4.25.0, keyboard move mode in 4.27.0)"
    url: "https://github.com/bvaughn/react-resizable-panels/blob/main/CHANGELOG.md"
    checked: 2026-11-30
  - title: "react-resizable-panels package.json (version, licence, React peer range)"
    url: "https://raw.githubusercontent.com/bvaughn/react-resizable-panels/main/package.json"
    checked: 2026-11-30
  - title: "react-resizable-panels commit history (last commit 29 November 2026)"
    url: "https://github.com/bvaughn/react-resizable-panels/commits/main"
    checked: 2026-11-30
  - title: "shadcn/ui Resizable component"
    url: "https://ui.shadcn.com/docs/components/radix/resizable"
    checked: 2026-11-30
  - title: "Allotment README (GitHub)"
    url: "https://github.com/johnwalley/allotment"
    checked: 2026-11-30
  - title: "Allotment README (raw, main)"
    url: "https://raw.githubusercontent.com/johnwalley/allotment/main/README.md"
    checked: 2026-11-30
  - title: "Allotment package.json (version, licence, React peer range)"
    url: "https://raw.githubusercontent.com/johnwalley/allotment/main/package.json"
    checked: 2026-11-30
  - title: "Allotment documentation: getting started"
    url: "https://allotment.mulberryhousesoftware.com/docs/getting-started"
    checked: 2026-11-30
  - title: "react-split-pane README (GitHub)"
    url: "https://github.com/tomkp/react-split-pane"
    checked: 2026-11-30
  - title: "react-split-pane package.json (version, licence, React peer range)"
    url: "https://raw.githubusercontent.com/tomkp/react-split-pane/HEAD/package.json"
    checked: 2026-11-30
  - title: "dockview home page"
    url: "https://dockview.dev/"
    checked: 2026-11-30
  - title: "dockview README (GitHub)"
    url: "https://github.com/dockview/dockview"
    checked: 2026-11-30
  - title: "dockview licensing page"
    url: "https://dockview.dev/docs/overview/licence"
    checked: 2026-11-30
  - title: "FlexLayout README (GitHub)"
    url: "https://github.com/caplin/FlexLayout"
    checked: 2026-11-30
  - title: "FlexLayout package.json (version, licence, React peer range)"
    url: "https://raw.githubusercontent.com/caplin/FlexLayout/master/package.json"
    checked: 2026-11-30
  - title: "rc-dock README (GitHub)"
    url: "https://github.com/ticlo/rc-dock"
    checked: 2026-11-30
  - title: "rc-dock package.json (version, licence, React peer range)"
    url: "https://raw.githubusercontent.com/ticlo/rc-dock/master/package.json"
    checked: 2026-11-30
  - title: "rc-dock on npm (latest 5.0.0, published 3 December 2026)"
    url: "https://www.npmjs.com/package/rc-dock"
    checked: 2026-12-07
  - title: "react-mosaic README (GitHub)"
    url: "https://github.com/nomcopter/react-mosaic"
    checked: 2026-11-30
  - title: "react-mosaic package.json (React peer range, licence)"
    url: "https://raw.githubusercontent.com/nomcopter/react-mosaic/master/package.json"
    checked: 2026-11-30
  - title: "@n-uf/hypr-tiling README at v26.11.13 (Not yet stable notice, install, Tailwind, entry points, features)"
    url: "https://github.com/n-uf/hypr-tiling/blob/v26.11.13/packages/hypr-tiling/README.md"
    checked: 2026-11-30
  - title: "@n-uf/hypr-tiling CHANGELOG at v26.11.13"
    url: "https://github.com/n-uf/hypr-tiling/blob/v26.11.13/packages/hypr-tiling/CHANGELOG.md"
    checked: 2026-11-30
  - title: "@n-uf/hypr-tiling on npm (latest 26.11.13, licence, peers)"
    url: "https://www.npmjs.com/package/@n-uf/hypr-tiling"
    checked: 2026-11-30
  - title: "hypr-tiling documentation (quickstart)"
    url: "https://hypr-tiling.n-uf.com/docs"
    checked: 2026-11-30
  - title: "Hyprland"
    url: "https://hypr.land/"
    checked: 2026-11-30
related:
  - /blog/react-mosaic-alternatives
  - /use-cases/react-dockable-panels
  - /
---

The right react resizable panels alternative depends on what your users do with the layout. If they drag dividers, or move tabs between tabsets, react-resizable-panels already does it and you can stay. Look elsewhere when you want a different model: a docking library (dockview, FlexLayout, rc-dock) built around tab groups, floating panels and pop-out windows, or a tiling library (react-mosaic, hypr-tiling) where users pick up whole panes and every pane stays in one tree that fills the screen. For a plain splitter with a different feel, Allotment and react-split-pane are the two to look at.

Facts about other libraries come from their own README, package.json and docs pages, read on 30 November 2026. react-resizable-panels changes quickly: its package.json said 4.27.0 that day, and its changelog has no dates.

## What react-resizable-panels does well

Its README describes "React components for resizable layouts: panel groups, grids, and workspaces of tabsets". A `Group` holds `Panel`s divided by `Separator`s. Panels take `minSize` and `maxSize`, sizes can be percentages or pixels (a string ending in `px`), and a panel can be `collapsible`. Separators work from the keyboard, and the Group's `defaultLayout` and `onLayoutChanged` are how you remember sizes between page loads. shadcn/ui's Resizable component is built on top of it, according to shadcn's own page.

It has grown past plain splitting. The changelog adds a `Workspace` component in 4.16.0, whole-tabset dragging in 4.17.0, floating tabsets in 4.20.0, a `usePopoutWindows` hook that opens tabs in popup windows in 4.22.0, snap points in 4.25.0 and a keyboard move mode for Workspace tabs in 4.27.0. A Workspace "arranges tabsets that users can rearrange by dragging tabs", and the README also lists a `Grid` with `Cell` and `Gridline` parts. The licence is MIT, and the React peer range is 18 or 19.

Stay with it when users resize regions you define, when you already use shadcn/ui, or when tabsets that users drag, float and pop out are all the rearranging you need.

## Which thing do users drag?

A search for react-resizable-panels drag and drop can mean three different things, and each points to a different library.

**A divider.** The user resizes a region. This is split-pane territory: react-resizable-panels, Allotment, react-split-pane.

**A tab.** The user moves a tab between tab strips, or splits the area by dropping it on an edge. The react-resizable-panels `Workspace` does this now, and so do the docking libraries and react-mosaic.

**A whole panel.** The user picks up a pane by its title bar and drops it somewhere else, swapping places or landing beside another pane. For this you want a tiling or docking library; the react-resizable-panels README describes none of it for plain panels.

The second question is whether panels may leave the layout: float over it, or open in their own browser window. Docking libraries can, and so can tabsets in a react-resizable-panels Workspace. The tiling libraries here don't.

## Allotment and react-split-pane

Allotment's README calls it a "React split-pane component" derived from VS Code, and says it aims to reproduce the behaviour of VS Code's split view. Its feature list: snap panes closed, nest split views, show and hide panes, and persist sizes across reloads. It supports React 17, 18 and 19 and is MIT licensed; its package.json says 1.20.6. Two setup details from its docs: import `allotment/dist/style.css`, and give the parent element a height. Its pages describe resizing; they don't describe moving a pane somewhere else. The README itself names react-resizable-panels as an alternative "if you need something different".

react-split-pane's README calls it a "modern, accessible, TypeScript-first split pane component for React". A `direction` prop switches horizontal and vertical, each pane takes `minSize` and `maxSize`, and arrow keys resize the dividers. It lists touch support, nested layouts and two or more panes, and a `usePersistence` hook from `react-split-pane/persistence` saves sizes to `localStorage` or `sessionStorage`. The package.json says 3.3.0, MIT, React 17 to 19. The README links a migration guide for people on 0.1.x and 2.x, so an older install may not look like the current API.

Allotment against react-resizable-panels comes down to feel and reach. Allotment follows VS Code's split view and has the smaller feature list. react-resizable-panels adds grids and the Workspace, but asks for React 18 or newer.

## When panels must dock, float or pop out

When floating panels and pop-out windows are central to the screen, not an extra on a tabset, look at the docking libraries. The [react-mosaic alternatives](/blog/react-mosaic-alternatives) article compares them in depth; here is what each one's own pages say.

- **dockview.** Its home page calls it "The docking layout manager for React" and lists tabs, groups, drag and drop, floating panels and popout windows. The README adds grids, split views and layout serialization. `dockview-react` lists React 16.8 to 19. Most of the repository is MIT; `dockview-enterprise` is a separate commercial package. Its licensing page puts floating groups and popout windows in both editions, and lists keyboard docking among the enterprise-only features.
- **FlexLayout.** A React layout manager that "arranges components in multiple tabsets"; tabs dock to tabsets or to the edges of the frame, and can pop out into floating panels or new browser windows. package.json says 0.11.2, MIT, React 18 or 19, ESM only.
- **rc-dock.** A dock layout for React with a `dockbox` for docked panels and a `floatbox` for floating ones, and a README image of a panel popped out as a new browser window. Apache-2.0. npm's `latest` is 5.0.0, published on 3 December 2026.

The [dockable panels in React](/use-cases/react-dockable-panels) page shows what docking looks like inside a tiled tree, and where floating windows need another library. {{live:/blog/dockview-react-alternatives}}If dockview is the one you're weighing, the [dockview React alternatives](/blog/dockview-react-alternatives) article sets it against the rest.{{/live}}

## Tiling: react-mosaic and hypr-tiling

react-mosaic's README calls it "a React tiling window manager" with drag-to-resize and drag-to-rearrange layouts. Tab containers are a node type, drag and drop uses react-dnd with HTML5 and touch backends, and it works with or without Blueprint. It is Apache-2.0 and lists React 16 to 19. Its pages don't mention floating or pop-out windows.

hypr-tiling is a tiling layout engine for React, made by n-uf. Its interaction model is inspired by [Hyprland](https://hypr.land/), the tiling Wayland compositor, and Hyprland's authors aren't involved. You give `TilingRenderer` a layout tree and a list of tiles. The tree is plain JSON with three node kinds: `leaf`, `split` (two children, an axis and a ratio) and `group` (leaves behind a tab strip). You own that tree in state, and every change arrives through `onLayoutChange`. Users drag a pane to swap it with another, insert it beside another, or stack it into a tab group, and they drag dividers to resize. Maximize, directional focus, a keyboard move mode and workspaces are in too. On a touch screen a pane drag starts with a long press (`interaction.touchDrag`, on by default).

Know the limits first:

- The README opens with a "Not yet stable" notice. It says the API and saved layout format aren't final, and that anyone who needs a stable tiling layout library should use Dockview or react-mosaic.
- It needs React 19 (`^19`). Layout works without Tailwind. The default theme, like every built-in one, is built from Tailwind utility classes, so your Tailwind setup has to scan the package's `dist` folder, or you pass your own theme; otherwise the panes lay out without colours, borders or a focus frame. The [quickstart](/docs/quickstart) shows the install and that line.
- There are no floating or pop-out windows, and no docking to the screen's edges.
- It is source-available under PolyForm Perimeter 1.0.1, not open source. Internal and commercial use is allowed; a product that competes with hypr-tiling is not.
- Versions are dates (`YY.M.R`), so a release can break compatibility. Pin an exact version and read the changelog first. This article was checked against 26.11.13.

{{live:/use-cases/react-resizable-split-panes}}If dividers are the part you came for, [building a resizable split panel with hypr-tiling](/use-cases/react-resizable-split-panes) walks through it and says when a plain splitter fits better.{{/live}}

## Comparison table

| Library | What users can do | Drag to rearrange | Tabs | Floating / pop-out | React peer range | Licence |
|---|---|---|---|---|---|---|
| react-resizable-panels (4.27.0) | Resize groups and grids; `Workspace` of tabsets | Tabs and tabsets in `Workspace`; panels resize only | Yes, in `Workspace` | Floating tabsets; popout windows (`usePopoutWindows`) | 18, 19 | MIT |
| Allotment (1.20.6) | Resize split views; snap closed, nest, show and hide | Not stated | Not stated | Not stated | 17 to 19 | MIT |
| react-split-pane (3.3.0) | Resize panes; keyboard and touch | Not stated | Not stated | Not stated | 17 to 19 | MIT |
| dockview | Docking: tabs, groups, grids, split views | Yes, tabs and groups | Yes | Floating groups and popout windows | 16.8 to 19 (`dockview-react`) | MIT; `dockview-enterprise` commercial |
| FlexLayout (0.11.2) | Docking: tabsets, border tabsets | Yes, tabs and tabsets | Yes | Pop-out to floating panels or new browser windows | 18, 19 | MIT |
| rc-dock (5.0.0) | Dock box and float box | Drag and drop listed; detail not stated | Yes | Float box; popup as new browser window | 18 or later | Apache-2.0 |
| react-mosaic | Tiling tree with tab nodes | Yes, mouse and touch (react-dnd) | Yes | Not stated | 16 to 19 | Apache-2.0 |
| hypr-tiling (26.11.13) | Tiling tree: swap, insert beside, tab groups | Yes | Yes, tab groups | No | 19 only | PolyForm Perimeter 1.0.1 (source-available) |

"Not stated" means the project's own pages we read don't say, not that the feature is missing.

## Which react resizable panels alternative should you pick?

- **Users only resize regions you define:** react-resizable-panels, Allotment or react-split-pane. If you already use shadcn/ui, you already have the first.
- **Users move tabs between tab strips:** the react-resizable-panels `Workspace`, react-mosaic, FlexLayout or dockview.
- **Panels float or open in a browser window:** dockview, FlexLayout or rc-dock, or a react-resizable-panels `Workspace` if tabsets are enough.
- **Users pick up whole panes and rearrange a screen that stays tiled, with keyboard focus and workspaces:** hypr-tiling, if React 19 and its licence suit you and you accept the "Not yet stable" notice.
- **React 18 or older, or an OSI open-source licence:** anything here except hypr-tiling. On React 17, Allotment, react-split-pane, dockview and react-mosaic list it.

In most of these cases another library fits better than hypr-tiling. For a sidebar, editor and console that never move, a splitter is less to learn and less to set up. For floating windows, hypr-tiling is the wrong tool. And if your users resize and nothing else, no react resizable panels alternative is worth the move.

hypr-tiling is made by n-uf and is independent of, and not affiliated with, react-resizable-panels, shadcn/ui, Allotment, react-split-pane, dockview, FlexLayout, rc-dock, react-mosaic and Hyprland; none of them endorses it.
