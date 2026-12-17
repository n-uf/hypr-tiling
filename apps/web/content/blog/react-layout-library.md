---
title: "React layout library: how to choose grid, split or tile"
description: "How to choose a react layout library for panels, dashboards and workspaces: grid, split, docking and tiling libraries compared by what users can do."
h1: "React layout library: how to choose between grid, split, dock and tile"
mainKeyword: "react layout library"
kind: comparison
draft: false
published: 2026-12-17
updated: 2026-12-17
author: n-uf
takeaways:
  - "Choose a react layout library by what users do to the layout: nothing, resize it, move cards on a grid, dock tabs and windows, or rearrange panes that fill the screen."
  - "Grids (react-grid-layout, gridstack) leave empty cells and have breakpoints; split panes (Allotment, react-resizable-panels) resize regions you define; docking (dockview, FlexLayout, rc-dock, Golden Layout) adds floating or pop-out windows, as react-resizable-panels now does for its tabsets; tiling (react-mosaic, hypr-tiling) fills the screen with one tree."
  - "React versions split the field: hypr-tiling needs React 19, FlexLayout and react-resizable-panels accept 18 and 19, and Golden Layout version 2 dropped React support."
  - "hypr-tiling has no floating windows or empty cells, and is source-available under PolyForm Perimeter 1.0.1; its README opens with a Not yet stable warning."
  - "Every library here lists an MIT or Apache-2.0 licence except hypr-tiling, which is source-available; dockview's enterprise package is commercial."
faq:
  - q: "What is the best React layout library?"
    a: "There isn't one best. For widgets on a grid, react-grid-layout or gridstack. For resizable regions, Allotment or react-resizable-panels. For docking with floating or pop-out windows, dockview, FlexLayout or rc-dock. For panes that fill the screen and users rearrange, react-mosaic or hypr-tiling. Start from what your users need to do."
  - q: "What is the difference between a grid, a split pane and a tiling layout?"
    a: "A grid places widgets by column and row and can leave empty cells. A split pane puts draggable dividers between regions you define. A tiling layout keeps every pane in one tree of splits that fills the space and never overlaps, and users rearrange the panes by dragging them. Docking adds tab groups and, usually, floating or pop-out windows."
  - q: "Which React layout library lets users drag panels to rearrange them?"
    a: "react-grid-layout and gridstack let users drag widgets on a grid. react-mosaic, dockview, FlexLayout, rc-dock and hypr-tiling let users drag panes or tabs within a layout tree. react-resizable-panels has a Workspace component for draggable tabsets, while its Group and Panel components only resize. Allotment's pages describe resizing only."
  - q: "Which React layout libraries support React 19?"
    a: "On their npm pages today, react-resizable-panels, Allotment, dockview-react, FlexLayout, rc-dock and react-mosaic-component accept React 19 in their peer ranges, and react-grid-layout's README says version 2 targets React 18 and up. hypr-tiling accepts only React 19. Golden Layout version 2 dropped React support."
  - q: "Do React layout libraries work with server rendering?"
    a: "It varies, and only some pages say. react-grid-layout lists server-rendered app compatibility, and react-resizable-panels documents a layout shift with percentage sizes and a server-render option for Workspace tabs. hypr-tiling hydrates server markup with each pane's content in the HTML, and from hydration on a dragged pane keeps its state; each pane mounts twice at load. Check the page of each library you shortlist."
sources:
  - title: "react-grid-layout README (GitHub)"
    url: "https://github.com/react-grid-layout/react-grid-layout"
    checked: 2026-11-30
  - title: "gridstack.js README (GitHub)"
    url: "https://github.com/gridstack/gridstack.js"
    checked: 2026-11-30
  - title: "Allotment README (GitHub)"
    url: "https://github.com/johnwalley/allotment"
    checked: 2026-11-30
  - title: "react-resizable-panels README (GitHub)"
    url: "https://github.com/bvaughn/react-resizable-panels"
    checked: 2026-11-30
  - title: "react-resizable-panels CHANGELOG (floating Workspace tabsets in 4.20.0, usePopoutWindows in 4.22.0)"
    url: "https://github.com/bvaughn/react-resizable-panels/blob/main/CHANGELOG.md"
    checked: 2026-11-30
  - title: "dockview home page"
    url: "https://dockview.dev/"
    checked: 2026-11-30
  - title: "dockview README (GitHub)"
    url: "https://github.com/dockview/dockview"
    checked: 2026-11-30
  - title: "FlexLayout README (GitHub)"
    url: "https://github.com/caplin/FlexLayout"
    checked: 2026-11-30
  - title: "rc-dock README (GitHub)"
    url: "https://github.com/ticlo/rc-dock"
    checked: 2026-11-30
  - title: "Golden Layout website (version 2)"
    url: "https://golden-layout.github.io/golden-layout/"
    checked: 2026-11-30
  - title: "Golden Layout docs: version 2 (dropped React support)"
    url: "https://github.com/golden-layout/golden-layout/blob/master/docs/version-2/index.md"
    checked: 2026-11-30
  - title: "react-mosaic README (GitHub)"
    url: "https://github.com/nomcopter/react-mosaic"
    checked: 2026-11-30
  - title: "react-grid-layout, gridstack, allotment, react-resizable-panels, dockview-react, flexlayout-react, rc-dock, react-mosaic-component and golden-layout on npm (peer ranges, licence fields)"
    url: "https://www.npmjs.com/package/react-resizable-panels"
    checked: 2026-11-30
  - title: "@n-uf/hypr-tiling README at v26.11.13 (Not yet stable box, Tailwind, tree, workspaces, persisted layout)"
    url: "https://github.com/n-uf/hypr-tiling/blob/v26.11.13/packages/hypr-tiling/README.md"
    checked: 2026-11-30
  - title: "@n-uf/hypr-tiling CHANGELOG at v26.11.13 (config.fold)"
    url: "https://github.com/n-uf/hypr-tiling/blob/v26.11.13/packages/hypr-tiling/CHANGELOG.md"
    checked: 2026-11-30
  - title: "hypr-tiling documentation"
    url: "https://hypr-tiling.n-uf.com/docs"
    checked: 2026-11-30
  - title: "@n-uf/hypr-tiling on npm (peer dependencies, licence field)"
    url: "https://www.npmjs.com/package/@n-uf/hypr-tiling"
    checked: 2026-11-30
  - title: "Hyprland"
    url: "https://hypr.land/"
    checked: 2026-11-30
related:
  - /blog/react-grid-layout-alternatives
  - /blog/react-mosaic-alternatives
  - /use-cases/react-drag-and-drop-dashboard
  - /
---

Choosing a react layout library starts with a question about your users, not about libraries: what can they do to the layout? If the answer is nothing, you need CSS, not a library. If they resize regions, you want split panes. If they move cards around, a grid. If they dock tabs and open windows, a docking manager. If they rearrange panes that fill the screen, a tiling layout. Pick the group first, then one library inside it.

This article is about arranging panels and widgets at runtime, not CSS helpers or UI kits. Facts about every library come from its own README, docs or home page, and from its npm page for peer ranges and licences, all read on 30 November 2026.

## What do your users do to the layout?

| Users can | The kind of library | Libraries covered here |
|---|---|---|
| Nothing; the layout is fixed | None needed | Plain CSS grid or flexbox |
| Drag dividers to resize regions | Split panes | Allotment, react-resizable-panels |
| Move and resize widgets on a grid | Grid | react-grid-layout, gridstack |
| Drag tabs between groups, float or pop out windows | Docking | dockview, FlexLayout, rc-dock, Golden Layout |
| Drag panes that always fill the screen | Tiling | react-mosaic, hypr-tiling |

The lines blur, because libraries grow. react-resizable-panels began as dividers and now has a component for tabsets that users drag, float and pop out into their own windows, and react-mosaic has tab nodes. Judge a react layout library by its features, not its category.

## Grids: react-grid-layout and gridstack

A grid places each widget by column and row and leaves the space between them empty. Users drag a widget to a new cell and resize it by its corner.

react-grid-layout's README calls it a grid layout system for React, like Packery or Gridster, that is responsive and supports breakpoints. Widgets are draggable and resizable. Widgets can be static, each breakpoint gets its own layout, the layout can be serialised and restored, and packing is vertical by default (horizontal or off are options). The README says version 2 needs React 18 or later, and you import its stylesheets. The licence is MIT.

gridstack's README describes a TypeScript library with no external dependencies "for dashboard layout and creation": drag and drop, columns set per breakpoint through `columnOpts`, and touch support. It ships a React wrapper, and Angular and Vue ones too. MIT.

Use a grid when widgets have set sizes and empty space is fine. Our [react-grid-layout alternatives](/blog/react-grid-layout-alternatives) article goes deeper on both, and the [drag-and-drop dashboard](/use-cases/react-drag-and-drop-dashboard) page sets a tiled dashboard against a grid one.

## Split panes: Allotment and react-resizable-panels

Split panes put draggable dividers between regions you define. Users resize; the arrangement stays yours.

Allotment's README calls it resizable split panes for React, derived from VS Code. Panes can snap closed, split views nest, sizes can be persisted and panes can be shown or hidden. React 17, 18 and 19 are supported. MIT.

react-resizable-panels has a `Group` that lays `Panel`s out horizontally or vertically with a `Separator` between them, a two-dimensional `Grid`, and a `Workspace` of tabsets whose tabs users drag to rearrange, split, resize and maximize. Its changelog adds floating tabsets (4.20.0) and a `usePopoutWindows` hook that opens tabs in popup windows (4.22.0). Layouts persist through `defaultLayout` or `defaultModel` and the matching change callbacks. MIT. Allotment's own docs point to it for people who want different behaviour. {{live:/blog/react-resizable-panels-alternatives}}For the details of that choice, see [react-resizable-panels alternatives](/blog/react-resizable-panels-alternatives).{{/live}}

Use split panes for a fixed shell, such as a sidebar, an editor and a console, where users only change sizes. {{live:/use-cases/react-resizable-split-panes}}If you later want users to move those panes too, [a resizable split panel built on a tiling tree](/use-cases/react-resizable-split-panes) shows the same shell in hypr-tiling.{{/live}}

## Docking: dockview, FlexLayout, rc-dock and Golden Layout

Docking libraries treat panels as tabs in tab groups that users drop beside other groups or onto the frame's edges, and most let a panel float or open in its own browser window. They suit IDE-like tools and multi-monitor setups.

- **dockview** calls itself the docking layout manager for React, with tabs, groups, drag and drop, floating panels and popout windows, and zero dependencies. It has React, Vue and Angular packages. MIT, except `dockview-enterprise`, which is commercial.
- **FlexLayout** is a docking layout manager for React: tabsets, docking to tabsets or the frame's edges, tabs that pop out into floating panels or new windows, and a JSON model. MIT.
- **rc-dock** has a dock box and a float box, panels that open as new browser windows, and saved layouts. Apache-2.0.
- **Golden Layout** is a JavaScript layout manager with native popup windows. Its version 2 notes list React support as dropped and recommend FlexLayout for React. MIT.

{{live:/blog/dockview-react-alternatives}}Our [dockview React alternatives](/blog/dockview-react-alternatives) article compares the docking managers by floating, pop-out, tabs and licence.{{/live}} {{live:/blog/golden-layout-react}}If Golden Layout is already on your shortlist, [Golden Layout in React](/blog/golden-layout-react) covers its two versions and what React support it has.{{/live}}

Use docking when users must pop panels out into their own windows, or when your product is an IDE.

## Tiling: react-mosaic and hypr-tiling

A tiling layout keeps every pane in one tree of splits. Panes fill the available space, never overlap and are rearranged by dragging. It suits dashboards, operator consoles and log views. {{live:/blog/what-is-a-tiling-window-manager}}The idea comes from desktop tiling window managers; [what a tiling window manager is](/blog/what-is-a-tiling-window-manager) explains where.{{/live}}

react-mosaic's README describes a React tiling window manager with drag-to-resize and drag-to-rearrange panels. Tab containers are a node type, drag and drop is built on react-dnd with touch support, and it can be controlled (`value` and `onChange`) or uncontrolled. Apache-2.0. The [react-mosaic alternatives](/blog/react-mosaic-alternatives) article is the longer comparison.

hypr-tiling is n-uf's own tiling layout engine, so its limits come first. One component, `TilingRenderer`, draws a tree of `leaf`, `split` and `group` nodes that your app keeps as plain JSON and updates from `onLayoutChange`. Users drag a pane to swap it, insert it beside another or stack it into a tab group, resize by dragging dividers, maximize a pane and move by keyboard. Workspaces hold several trees over one pool of panes. The interaction model is inspired by Hyprland, the tiling Wayland compositor; hypr-tiling is independent of it.

- **Not yet stable.** The README's opening box says the API, theming and saved layout format aren't final and any release may break things, and it names Dockview and react-mosaic as the stable choices.
- **React 19, and Tailwind for the built-in themes.** The peer range is `^19`. Layout works without Tailwind, but the default theme, like every built-in one, is built from Tailwind classes, so your Tailwind build must scan the package, or you pass your own theme; otherwise the panes lay out without colours, borders or a focus frame.
- **No floating windows, no empty cells.** Every pane sits in the tiled tree and fills the space, with a small gutter. There's no pop-out, no free placement and no breakpoint layouts.
- **Source-available.** PolyForm Perimeter 1.0.1 allows internal and commercial use but not a product that competes with hypr-tiling. It isn't open source.
- **Phones.** A pane drag on touch starts with a long press. Since 26.11.13, `config.fold` (off by default) folds a split that doesn't fit into a spine you open by tap or swipe. While the layout folds, a mouse or a pen can move a pane drawn open; a touch there opens folds rather than moving panes.

The [quickstart](/docs/quickstart) is one component to paste in, and the [hypr-tiling home page](/) is itself a tiled screen.

## How do the libraries compare?

| Library | Kind | Users can | React (npm peer range) | Floating or pop-out | Licence |
|---|---|---|---|---|---|
| react-grid-layout | Grid | Drag and resize widgets; per-breakpoint layouts | Version 2: React 18 or later (README) | Not stated | MIT |
| gridstack | Grid | Drag and resize widgets; columns per breakpoint | Wrapper shipped; no peer range listed | Not stated | MIT |
| Allotment | Split panes | Drag dividers; snap, nest, persist sizes | 17, 18, 19 | Not stated | MIT |
| react-resizable-panels | Split panes, grid, tabsets | Drag dividers; `Workspace` tabs drag between tabsets | 18, 19 | Floating tabsets, popout windows (`Workspace`) | MIT |
| dockview | Docking | Drag tabs and groups | 16.8 to 19 | Floating groups, popout windows | MIT (`dockview-enterprise` commercial) |
| FlexLayout | Docking | Drag tabs and tabsets | 18, 19 | Floating panels, new browser windows | MIT |
| rc-dock | Docking | Drag panels | 18 or later | Float box, popup windows | Apache-2.0 |
| Golden Layout | Docking (JavaScript) | Drag components; pop out | React dropped in version 2 | Native popup windows | MIT |
| react-mosaic | Tiling | Drag panels; tab nodes | 16 to 19 | Not stated | Apache-2.0 |
| hypr-tiling | Tiling | Swap, insert beside, stack into tabs; keyboard and workspaces | 19 only | No | PolyForm Perimeter 1.0.1 (source-available) |

"Not stated" means the project's own pages say nothing about it, not that the feature is missing.

## What should you ask before you choose a react layout library?

- **Which React version are you on?** The table settles it for most libraries. If you're on React 18 or older, hypr-tiling is out.
- **Who owns the layout state?** In hypr-tiling the layout is a controlled value in your state. react-mosaic runs either way, and react-resizable-panels' `Workspace` starts from a `defaultModel` and reports changes. Golden Layout keeps the tree in its layout manager object, and you load and save configs.
- **Do panels need to leave the page?** The docking libraries list floating or pop-out windows, and so does the react-resizable-panels `Workspace` for its tabsets. The grid and tiling libraries here don't.
- **Can empty space exist?** A grid leaves it; a tiled layout never does.
- **Does your build use Tailwind?** hypr-tiling's layout works without it, but its default theme, like every built-in one, is built from Tailwind classes, so without Tailwind you write your own theme in plain CSS; the other libraries' READMEs don't ask for it.
- **What licence works for you?** Everything here is MIT or Apache-2.0 except hypr-tiling and dockview's enterprise package.
- **How much churn can you take?** Calendar versions, such as hypr-tiling's, can't flag a breaking change. Read changelogs, and pin exact versions whichever you choose.

## Which react layout library should you pick?

- **Widgets of set sizes on a grid:** react-grid-layout, or gridstack if you also work outside React.
- **A fixed shell users only resize:** Allotment or react-resizable-panels.
- **Windows that float or pop out:** dockview, FlexLayout or rc-dock, or a react-resizable-panels `Workspace` if floating tabsets are enough.
- **Panes that fill the screen and users rearrange, on React 18 or older, or under an open-source licence:** react-mosaic.
- **The same, on React 19, with keyboard control and workspaces, and you accept an unstable API:** hypr-tiling.

hypr-tiling is made by n-uf. It isn't affiliated with react-grid-layout, gridstack, Allotment, react-resizable-panels, dockview, FlexLayout, Caplin, rc-dock, Golden Layout, react-mosaic or Hyprland, and none of them endorses it.
