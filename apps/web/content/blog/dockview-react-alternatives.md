---
title: "Dockview React alternative: docking and tiling options"
description: "Looking for a dockview react alternative? Compare FlexLayout, rc-dock, Golden Layout, react-mosaic and hypr-tiling on floating windows, tabs and licence."
h1: "A dockview react alternative: five options, compared by what they do"
mainKeyword: "dockview react alternative"
kind: comparison
draft: true
published: 2026-12-10
updated: 2026-12-10
author: n-uf
takeaways:
  - "Stay on dockview if you need floating groups or pop-out windows in MIT-licensed code: its licensing page puts both in the MIT package and lists keyboard docking among the enterprise-only features."
  - "FlexLayout, rc-dock and Golden Layout each name pop-out or popup windows on their own pages, so they are the closest dockview React alternatives."
  - "react-mosaic and hypr-tiling keep every pane in one tiled tree; neither describes floating or pop-out windows, and hypr-tiling has none."
  - "The libraries keep layout state differently: dockview serializes with toJSON, FlexLayout owns a Model, rc-dock saves with saveLayout, and hypr-tiling hands you a tree to own in state."
  - "hypr-tiling needs React 19 and Tailwind, is source-available rather than open source, and its README opens with a Not yet stable notice."
faq:
  - q: "Is dockview open source?"
    a: "Mostly. Its README says everything in the repository is MIT except dockview-enterprise, which is proprietary under a commercial licence. Its licensing page lists floating groups, popout windows and edge groups in both editions, and puts auto-hide and dock-to-edge groups, pinned and multi-row tabs, layout history and keyboard docking in the enterprise one (checked 6 December 2026)."
  - q: "Which dockview React alternatives support pop-out windows?"
    a: "FlexLayout, rc-dock and Golden Layout. FlexLayout lists popping tabs out into floating panels or new browser windows, served through a popout.html page next to your main page. rc-dock shows a panel popped out as a new browser window, and Golden Layout lists native popup windows. react-mosaic's pages don't mention pop-outs; hypr-tiling has none."
  - q: "Is there a dockview React alternative without floating windows?"
    a: "Yes, if you want every pane inside one tiled tree. react-mosaic and hypr-tiling both lay panes out as a tree of splits that fills the space. Neither floats a panel over the layout. react-mosaic is Apache-2.0 and lists React 16 to 19; hypr-tiling needs React 19."
  - q: "Can Golden Layout replace dockview in a React app?"
    a: "Only with extra work. Version 2's migration notes list React support as dropped and recommend FlexLayout to React developers. The older version 1 site still has a React guide that registers components with registerComponent() after you load jQuery, React and ReactDOM. The current docs also say the npm modules haven't been updated in a long time."
  - q: "Can I convert a dockview layout to hypr-tiling?"
    a: "There is no converter. dockview saves its layout with toJSON() in its own serialized format, while hypr-tiling takes a tree of leaf, split and group nodes that you build yourself. Floating and pop-out groups have no equivalent, because hypr-tiling has neither."
sources:
  - title: "dockview home page"
    url: "https://dockview.dev/"
    checked: 2026-12-06
  - title: "dockview README (GitHub)"
    url: "https://github.com/dockview/dockview"
    checked: 2026-12-06
  - title: "dockview licensing page"
    url: "https://dockview.dev/docs/overview/licence"
    checked: 2026-12-06
  - title: "dockview LICENCE.md (repository licensing overview)"
    url: "https://github.com/dockview/dockview/blob/master/LICENCE.md"
    checked: 2026-12-06
  - title: "dockview docs: floating groups"
    url: "https://dockview.dev/docs/core/groups/floatingGroups"
    checked: 2026-12-06
  - title: "dockview docs: popout groups"
    url: "https://dockview.dev/docs/core/groups/popoutGroups"
    checked: 2026-12-06
  - title: "dockview docs: saving state"
    url: "https://dockview.dev/docs/core/state/save"
    checked: 2026-12-06
  - title: "FlexLayout README (GitHub)"
    url: "https://github.com/caplin/FlexLayout"
    checked: 2026-12-06
  - title: "FlexLayout README (raw, master)"
    url: "https://raw.githubusercontent.com/caplin/FlexLayout/master/README.md"
    checked: 2026-12-06
  - title: "FlexLayout docs: popout windows"
    url: "https://github.com/caplin/FlexLayout/blob/master/docs/popout-windows.md"
    checked: 2026-12-06
  - title: "FlexLayout package.json (version, licence, React peer range)"
    url: "https://raw.githubusercontent.com/caplin/FlexLayout/master/package.json"
    checked: 2026-12-06
  - title: "rc-dock README (GitHub)"
    url: "https://github.com/ticlo/rc-dock"
    checked: 2026-12-06
  - title: "rc-dock README (raw, master)"
    url: "https://raw.githubusercontent.com/ticlo/rc-dock/master/README.md"
    checked: 2026-12-06
  - title: "rc-dock package.json (version, licence, React peer range)"
    url: "https://raw.githubusercontent.com/ticlo/rc-dock/master/package.json"
    checked: 2026-12-06
  - title: "rc-dock on npm (latest 5.0.0, published 3 December 2026)"
    url: "https://www.npmjs.com/package/rc-dock"
    checked: 2026-12-06
  - title: "Golden Layout website (main, current)"
    url: "https://golden-layout.github.io/golden-layout/"
    checked: 2026-12-06
  - title: "Golden Layout README (GitHub)"
    url: "https://github.com/golden-layout/golden-layout"
    checked: 2026-12-06
  - title: "Golden Layout docs: installation and usage"
    url: "https://github.com/golden-layout/golden-layout/blob/master/docs/index.md"
    checked: 2026-12-06
  - title: "Golden Layout docs: version 2 (dropped React support, FlexLayout recommended)"
    url: "https://github.com/golden-layout/golden-layout/blob/master/docs/version-2/index.md"
    checked: 2026-12-06
  - title: "Golden Layout version 1 tutorial: getting started with React"
    url: "https://golden-layout.com/tutorials/getting-started-react.html"
    checked: 2026-12-06
  - title: "react-mosaic README (GitHub)"
    url: "https://github.com/nomcopter/react-mosaic"
    checked: 2026-12-06
  - title: "react-mosaic documentation home"
    url: "https://nomcopter.github.io/react-mosaic/"
    checked: 2026-12-06
  - title: "react-mosaic docs: tree structure"
    url: "https://nomcopter.github.io/react-mosaic/docs/concepts/tree-structure"
    checked: 2026-12-06
  - title: "react-mosaic package.json (React peer range, licence)"
    url: "https://raw.githubusercontent.com/nomcopter/react-mosaic/master/package.json"
    checked: 2026-12-06
  - title: "@n-uf/hypr-tiling README at v26.12.5 (Not yet stable notice, install, Tailwind, features)"
    url: "https://github.com/n-uf/hypr-tiling/blob/v26.12.5/packages/hypr-tiling/README.md"
    checked: 2026-12-06
  - title: "@n-uf/hypr-tiling CHANGELOG at v26.12.5"
    url: "https://github.com/n-uf/hypr-tiling/blob/v26.12.5/packages/hypr-tiling/CHANGELOG.md"
    checked: 2026-12-06
  - title: "@n-uf/hypr-tiling on npm (latest 26.12.5, licence, peers)"
    url: "https://www.npmjs.com/package/@n-uf/hypr-tiling"
    checked: 2026-12-06
  - title: "hypr-tiling documentation (group, split and maximize recipe)"
    url: "https://hypr-tiling.n-uf.com/docs"
    checked: 2026-12-06
  - title: "Hyprland"
    url: "https://hypr.land/"
    checked: 2026-12-06
related:
  - /blog/react-mosaic-alternatives
  - /use-cases/react-dockable-panels
  - /
---

Which dockview react alternative suits you depends on two things dockview does that not every library does: floating groups and pop-out windows. If you need either, stay on dockview or move to FlexLayout, rc-dock or Golden Layout, which each name pop-outs on their own pages. If you want every pane to stay inside one tiled tree, look at react-mosaic or hypr-tiling. The libraries also keep layout state in different ways, and that decides how you wire one into your app.

Facts about other libraries come from their own README, package.json and docs pages, read on 6 December 2026. This article is by n-uf, which makes hypr-tiling, so one of the five dockview React alternatives here is ours. It comes last, with its limits stated first.

## What dockview does well

dockview's home page calls it "The docking layout manager for React" and lists tabs, groups, drag and drop, floating panels and popout windows, with zero dependencies and touch and mobile support. The README adds grids, split views, layout serialization, theming and Shadow DOM support. React, Vue 3.4+ and Angular have their own packages next to a plain JavaScript one; `dockview-react` lists a React peer range of 16.8 to 19.

Floating groups can be added from code with `api.addFloatingGroup(...)`, and users can float a tab by holding Shift. A popout group opens in a separate browser window while staying part of the layout. Per its docs it needs a blank HTML page on your site (`/popout.html` by default) at a same-origin URL, and `addPopoutGroup` resolves to `false` if the window is blocked.

Saving is `toJSON()`, which returns a `SerializedDockview`; the docs say to listen to `onDidLayoutChange` to know when to save, and a `fromJSON` call restores it.

On licensing, the README says everything in the repository is MIT except `dockview-enterprise`, which is proprietary under a commercial licence agreement. The licensing page lists floating groups, popout windows and edge groups in both editions. The enterprise list includes auto-hide and dock-to-edge groups, pinned and multi-row tabs, smart guides, layout history and keyboard docking.

Stay on dockview when you need floating or pop-out windows, when Vue or Angular matters, when you're on React before 18, or when the MIT features cover your needs.

## FlexLayout

FlexLayout's README describes a React layout manager that "arranges components in multiple tabsets". Tabs dock to tabsets or to the edges of the frame, tabsets can be maximized, border tabsets can split or overlay the layout with an autohide option, and tabs can pop out "into floating panels or new browser windows". It also lists iPad and Android support, ARIA roles, and keyboard operation with a configurable keymap.

The model is a JSON tree: `Model.fromJson(json)` loads it, `model.toJson()` saves it, and after loading, changes go through actions (`model.doAction()`), which you can intercept with an `onAction` callback. A factory function takes a node and returns the React component for its tab. A pop-out needs an extra `popout.html` page hosted next to your main page, and if the browser blocks the pop-up it falls back to a floating panel.

The package.json says 0.11.2, MIT, React 18 or 19, ESM only. Pick FlexLayout for a React-only codebase that wants pop-outs, border tabsets and a documented keyboard map. If you're searching for a flexlayout react alternative instead, the other four in this article are it.

## rc-dock

rc-dock's README calls it a "Dock Layout for React Component". Its layout data has a `dockbox` for docked panels and a `floatbox` for floating ones, and an image shows a panel popped out as a new browser window. Tabs are defined by id, side columns are supported, and there are light and dark themes.

You can run it uncontrolled with `defaultLayout` or controlled with `layout`, and `saveLayout()` and `loadLayout()` on the component's ref read and restore a layout. Saved output stores tabs as `{id}` by default. The licence is Apache-2.0 and the peer range is React 18 or later. npm's `latest` is 5.0.0, published on 3 December 2026; the README links a version 5 migration guide, which says most applications upgrading from 4.0.3 need no migration.

## Golden Layout

Golden Layout's website calls it "a multi window layout manager for webapps". Its README lists native popup windows, touch support, saving and loading layouts, virtual components, and support for "application frameworks such as Angular and Vue". It is MIT licensed.

React is where it gets awkward. Version 2's migration notes list React support as dropped and recommend FlexLayout to React developers. The older version 1 site, which the main site calls out of date, still has a React getting-started guide: register components with `registerComponent()` and load jQuery, React and ReactDOM yourself. The current docs say the npm modules "have not been updated in a long time" and recommend building from source; the README says its unstable `dev` branch will become version 3.0. {{live:/blog/golden-layout-react}}Our [Golden Layout React guide](/blog/golden-layout-react) covers both versions and includes a React example we ran against version 2.6.0.{{/live}}

It suits you if you already know it, or want a framework-agnostic multi-window manager and are happy to build from source.

## react-mosaic

react-mosaic is "A React tiling window manager" in its docs: users drag panels by their title bars and resize any split. Splits hold any number of children, and tab groups are a node type. The layout is a plain JSON tree you can run controlled (`value`, `onChange`) or uncontrolled. Drag and drop uses react-dnd with HTML5 and touch backends, and it works with or without Blueprint. It is Apache-2.0 and its package.json lists React 16 to 19. Its pages don't mention floating windows or pop-outs.

It's the nearest thing to dockview's tabs and splits without the floating part. The [react mosaic alternatives](/blog/react-mosaic-alternatives) article goes through it in detail, so this one doesn't repeat that.

## hypr-tiling

hypr-tiling is a [react tiling window manager](/) made by n-uf. Its interaction model is inspired by [Hyprland](https://hypr.land/), the tiling Wayland compositor, and Hyprland's authors aren't involved.

The limits come first:

- No floating, free-positioned or pop-out windows, and no docking to the screen's edges. Every pane sits in the tiled tree and fills the space.
- It needs React 19 (`^19`) and Tailwind in your app. There is no CSS file to import: the renderer styles its panes, header, dividers and focus frame with Tailwind utility classes, so Tailwind has to scan the package's `dist` folder or those surfaces render unstyled.
- It is source-available under PolyForm Perimeter 1.0.1, not open source. The README says business use is allowed, but no competing product built from the software.
- The README opens with a "Not yet stable" notice and points anyone who needs a stable tiling library to Dockview or react-mosaic. Versions are dates (`YY.M.R`), so pin an exact one. This article was checked against 26.12.5.

What it does: you give `TilingRenderer` a layout tree and a list of tiles. The tree is plain JSON with `leaf`, `split` and `group` nodes, you own it in state, and each change comes back through `onLayoutChange`. Where dockview keeps its layout inside the component and gives you `toJSON()`, hypr-tiling is a controlled component, so the tree is yours to save, diff and restore. Users drag a pane to swap it, insert it beside another or merge it onto a tab strip, and they drag dividers to resize. Maximize, directional focus, a keyboard move mode and workspaces (several trees over one pool of tiles) are built in. The [group, split and maximize recipe](/docs/group-split-maximize) shows the tab and split side, and the [dockable panels](/use-cases/react-dockable-panels) page says which parts of docking it covers and which it doesn't.

It makes sense when your screen is a tiled workspace, such as a dashboard, an IDE-like tool or an operator console, you're on React 19 with Tailwind, and you can live with the licence and the notice above. For floating windows it is the wrong tool.

{{live:/blog/react-resizable-panels-alternatives}}If your layout only needs resizable regions, the [react resizable panels alternative](/blog/react-resizable-panels-alternatives) article covers the lighter options.{{/live}}

## Comparison table

| Library | Layout model | Floating | Pop-out window | Tabs and drag | Saving the layout | React peer range | Licence |
|---|---|---|---|---|---|---|---|
| dockview | Tabs, groups, grids, split views | Floating groups | Popout groups | Yes, tabs and groups | `toJSON()` and `fromJSON` | 16.8 to 19 (`dockview-react`) | MIT; `dockview-enterprise` commercial |
| FlexLayout (0.11.2) | Tabsets, border tabsets | Floating panels (pop-out falls back to one) | New browser windows | Yes, tabs and tabsets; dock to edges | `Model.fromJson` and `toJson` | 18, 19 | MIT |
| rc-dock (5.0.0) | Dock box and float box | Float box | Popup as new browser window | Tabs; drag and drop listed | `saveLayout()` and `loadLayout()` | 18 or later | Apache-2.0 |
| Golden Layout | Layout manager, drag to rearrange | Not stated | Native popup windows | Drag and drop | "Load and save layouts" | React support dropped in version 2 (React guide on the v1 site) | MIT |
| react-mosaic | Tiling tree, n-ary splits, tab nodes | Not stated | Not stated | Yes, mouse and touch | JSON tree, controlled or uncontrolled | 16 to 19 | Apache-2.0 |
| hypr-tiling (26.12.5) | Tiling tree: splits and tab groups | No | No | Yes: swap, insert beside, merge into tabs | Controlled tree you own | 19 only | PolyForm Perimeter 1.0.1 (source-available) |

"Not stated" means the project's own pages we read don't say, not that the feature is missing.

## Which dockview react alternative should you pick?

- **Floating panels or pop-out windows:** dockview, FlexLayout, rc-dock or Golden Layout, though Golden Layout's version 2 no longer supports React.
- **MIT or Apache-2.0 only:** all of these except hypr-tiling, with the note that dockview's enterprise package is commercial.
- **A layout you save yourself:** dockview, FlexLayout, rc-dock and react-mosaic each give you a serializable layout. hypr-tiling's tree is the state itself.
- **React 18 or older, or no Tailwind:** every option here except hypr-tiling.
- **Tabs and splits that stay tiled, with keyboard focus, a move mode and workspaces:** hypr-tiling or react-mosaic; the first adds the keyboard side and needs React 19 and Tailwind.

If dockview already covers what your users do, you don't need a dockview react alternative.

hypr-tiling is made by n-uf and is independent of, and not affiliated with, dockview, FlexLayout (Caplin), rc-dock (ticlo), Golden Layout, react-mosaic and Hyprland; none of them endorses it.
