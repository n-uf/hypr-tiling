---
title: "Golden Layout React: how it works and what else to try"
description: "Golden Layout React guide: what version 2 does, why its docs no longer cover React, and the alternatives when you want panes your React app owns."
h1: "Golden Layout React guide: how it fits and what else to try"
mainKeyword: "golden layout react"
kind: how-to
draft: true
published: 2026-12-15
updated: 2026-12-15
author: n-uf
takeaways:
  - "Golden Layout is a JavaScript layout manager that places components in a page and lets users rearrange them by drag and drop; its pages name Angular and Vue and don't mention React."
  - "Version 2's migration notes list React support as a dropped feature and recommend FlexLayout for React; the React tutorial still online belongs to the version 1 site, which the main site calls out of date."
  - "For frameworks its docs recommend virtual components: your app creates and places each component, and Golden Layout only fires events with the size and visibility it needs."
  - "The latest npm and GitHub release is 2.6.0, from 26 September 2022, and the docs advise building from source; the `dev` branch, which the README says will become 3.0, was last pushed to on 12 September 2026."
  - "If you want panes that React owns, FlexLayout, dockview and rc-dock dock and pop out, react-mosaic and hypr-tiling tile; hypr-tiling needs React 19 and Tailwind, has no pop-out windows and is not yet stable."
faq:
  - q: "Does Golden Layout work with React?"
    a: "Version 1 did, with a React guide on golden-layout.com. Version 2 dropped React support, and its migration notes recommend FlexLayout for React developers. You can still host React components in version 2 through virtual components, but its docs have Angular and Vue examples and none for React, so you write that glue yourself."
  - q: "Is Golden Layout still maintained?"
    a: "GitHub shows its last release, v2.6.0, on 26 September 2022 and a push to the dev branch on 12 September 2026 (checked 30 November 2026). The README says dev is quite unstable, is not backwards compatible and will become version 3.0. The docs warn that the npm modules have not been updated in a long time and recommend building from source."
  - q: "What changed between Golden Layout 1 and 2?"
    a: "Version 2 was ported to TypeScript and dropped React support, nested stacks, jQuery and legacy browsers. Its migration notes also replace `init()` with `loadLayout()` and `toConfig()` with `saveLayout()`. The golden-layout.com site still documents version 1."
  - q: "Does Golden Layout support pop-out windows?"
    a: "Yes. A component can be popped out into its own browser window, and popouts are enabled by default for every content item. The docs call the scope more limited than in version 1, and say the event hub only broadcasts user events between windows, so you carry state changes between windows yourself."
  - q: "What is a good Golden Layout alternative for React?"
    a: "FlexLayout is the one Golden Layout's own migration notes point to; dockview and rc-dock are docking managers with floating or pop-out windows too. For a tiling layout with no floating windows, react-mosaic or hypr-tiling. hypr-tiling needs React 19 and Tailwind and is not yet stable."
sources:
  - title: "Golden Layout website (version 2, main site)"
    url: "https://golden-layout.github.io/golden-layout/"
    checked: 2026-11-30
  - title: "Golden Layout README (GitHub)"
    url: "https://github.com/golden-layout/golden-layout"
    checked: 2026-11-30
  - title: "Golden Layout docs: installation and usage"
    url: "https://github.com/golden-layout/golden-layout/blob/master/docs/index.md"
    checked: 2026-11-30
  - title: "Golden Layout docs: version 2 (dropped features, API changes)"
    url: "https://github.com/golden-layout/golden-layout/blob/master/docs/version-2/index.md"
    checked: 2026-11-30
  - title: "Golden Layout docs: binding components"
    url: "https://github.com/golden-layout/golden-layout/blob/master/docs/binding-components/index.md"
    checked: 2026-11-30
  - title: "Golden Layout docs: frameworks"
    url: "https://github.com/golden-layout/golden-layout/blob/master/docs/frameworks/index.md"
    checked: 2026-11-30
  - title: "Golden Layout docs: structure"
    url: "https://github.com/golden-layout/golden-layout/blob/master/docs/structure/index.md"
    checked: 2026-11-30
  - title: "Golden Layout docs: popouts"
    url: "https://github.com/golden-layout/golden-layout/blob/master/docs/popouts/index.md"
    checked: 2026-11-30
  - title: "Golden Layout apitest app (predefined-layouts.ts, app.ts, text-component.ts)"
    url: "https://github.com/golden-layout/golden-layout/tree/master/apitest"
    checked: 2026-11-30
  - title: "Golden Layout releases and tags (GitHub)"
    url: "https://github.com/golden-layout/golden-layout/releases"
    checked: 2026-11-30
  - title: "golden-layout on npm"
    url: "https://www.npmjs.com/package/golden-layout"
    checked: 2026-11-30
  - title: "Golden Layout version 1 website (getting started with React)"
    url: "https://golden-layout.com/tutorials/getting-started-react.html"
    checked: 2026-11-30
  - title: "FlexLayout README (GitHub)"
    url: "https://github.com/caplin/FlexLayout"
    checked: 2026-11-30
  - title: "dockview home page"
    url: "https://dockview.dev/"
    checked: 2026-11-30
  - title: "dockview README (GitHub)"
    url: "https://github.com/dockview/dockview"
    checked: 2026-11-30
  - title: "rc-dock README (GitHub)"
    url: "https://github.com/ticlo/rc-dock"
    checked: 2026-11-30
  - title: "react-mosaic README (GitHub)"
    url: "https://github.com/nomcopter/react-mosaic"
    checked: 2026-11-30
  - title: "flexlayout-react, dockview-react, rc-dock and react-mosaic-component on npm (peer ranges, licence fields)"
    url: "https://www.npmjs.com/package/flexlayout-react"
    checked: 2026-11-30
  - title: "@n-uf/hypr-tiling README at v26.11.13 (Not yet stable box, install, Tailwind, tree)"
    url: "https://github.com/n-uf/hypr-tiling/blob/v26.11.13/packages/hypr-tiling/README.md"
    checked: 2026-11-30
  - title: "@n-uf/hypr-tiling on npm (peer dependencies, licence field)"
    url: "https://www.npmjs.com/package/@n-uf/hypr-tiling"
    checked: 2026-11-30
related:
  - /blog/react-mosaic-alternatives
  - /use-cases/react-dockable-panels
  - /
---

Golden Layout React support depends on which Golden Layout you mean. Version 1 had a React guide. Version 2, the one in the main repository, dropped React support, and its migration notes tell React developers to use FlexLayout instead. You can still host React components in version 2 through its virtual components, but its docs show Angular and Vue examples and none for React, so the glue is yours to write.

Everything about Golden Layout below comes from its own README and docs, read on 30 November 2026. Its repository is active in places and quiet in others, so check the pages before you commit to it.

## What is Golden Layout?

Its README calls it a JavaScript layout manager that lets you lay components out in a page and rearrange them with drag and drop. The feature list: native popup windows, touch support, support for frameworks such as Angular and Vue, virtual components, loading and saving layouts, component focus, theming and a responsive design. The licence is MIT.

A version 2 layout is a tree. The structure docs say its root is a component, a stack or a row or column; rows and columns alternate down the tree, and the leaves are stacks, which show their components behind tabs. Each child of a row or column has a `size`. Version 2 does not allow nested stacks.

The tree belongs to the layout manager object, not to your app. You hand it a config with `loadLayout()` and get one back from `saveLayout()`. For persistence, the docs say to save the "resolved" config that `saveLayout()` returns and turn it back into a config with `LayoutConfig.fromResolved()` when you reload.

## Golden Layout React tutorials: which version are they about?

Two sites carry the name. The main one, [golden-layout.github.io](https://golden-layout.github.io/golden-layout/), documents version 2. The older [golden-layout.com](https://golden-layout.com/) documents version 1, and the main site says plainly that it is out of date. The React tutorial lives on the older one: it asks you to make jQuery, React and ReactDOM available to Golden Layout, register a React component with `registerComponent()`, then call `init()`.

Version 2 changed that. Its migration notes list what was dropped:

| Dropped in version 2 | What the notes say |
|---|---|
| React support | FlexLayout "has been designed for React components"; they recommend it for React developers instead |
| Nested stacks | The version 1 implementation was incomplete, so version 2 explicitly doesn't allow them |
| jQuery | No longer used |
| Legacy browsers | Only modern browsers are targeted |
| Public and internal API | Each member is marked either way, and only public members are meant for applications |

So a tutorial that calls `init()` or `registerComponent()` with a React class is a version 1 tutorial. In version 2 you call `loadLayout()`, and `registerComponent()` is deprecated in favour of `registerComponentConstructor()` and `registerComponentFactoryFunction()`.

## What does a Golden Layout setup look like?

The README gives no install commands and points to the installation docs. They say Golden Layout shipped through npm, but the npm modules haven't been updated in a long time, so building from source is recommended: clone the repository, run `npm ci`, then `npm run build`, which writes `dist`. You copy `dist/css` to somewhere your app can read. The old package installs with `npm i golden-layout`; its latest version, 2.6.0, was published on 26 September 2022.

Here is a minimal layout in plain TypeScript, trimmed from the repository's own `apitest` app (`predefined-layouts.ts`, `app.ts` and a component class there). We haven't run this snippet:

```ts
import { ComponentContainer, GoldenLayout, JsonValue, LayoutConfig } from "golden-layout";

class Note {
  constructor(container: ComponentContainer, state: JsonValue | undefined) {
    container.element.textContent = String(state ?? "empty");
  }
}

const layout = new GoldenLayout(document.querySelector<HTMLElement>("#layout")!);
layout.registerComponentConstructor("note", Note);

const config: LayoutConfig = {
  root: {
    type: "row",
    content: [
      { type: "component", componentType: "note", componentState: "left", size: "30%" },
      { type: "component", componentType: "note", componentState: "right" },
    ],
  },
};

layout.loadLayout(config);
```

The `GoldenLayout` constructor takes the element that holds the layout. A component constructor receives a `ComponentContainer`, whose `element` is the box it fills, and its state from the config. Users can now drag the two panes by their tabs, resize them and pop one out.

## How do you put React components inside it?

The binding docs list four ways Golden Layout can bind to a component. With the classic ones, "embedding", your component's root element becomes part of Golden Layout's own DOM, and an ancestor of it can be reparented when the layout changes. The docs say that interferes with a framework's component tree and that advanced framework techniques are needed to work around it.

Their recommendation for frameworks is **virtual components** ("virtual via events"). Golden Layout never touches your components. Your app creates each one, puts it where it likes and keeps it there; Golden Layout fires events telling you when a component is needed or no longer needed, and what size and visibility it should have:

- `VirtualLayout.bindComponentEvent` and `unbindComponentEvent` fire when a component is needed and when it's released.
- `ComponentContainer.virtualRectingRequiredEvent` hands you the width and height, and `virtualVisibilityChangeRequiredEvent` says whether to show it.

The docs list the gains: components and their ancestors aren't reparented when the layout changes, which avoids breaking iframes and sockets, and a framework's own parent and child handling stays intact. The frameworks page links example apps for Angular and Vue, and says other frameworks should use the same binding and set up the handlers themselves.

Our reading is that in a React app this means rendering each pane's tree yourself, positioned over the layout from the rectangles Golden Layout reports. That is more work than a component you drop in, and the docs don't show it for React.

## What does Golden Layout do well?

Pop-out windows are the headline. The popouts docs say a component can open in a separate browser window, that popouts are on by default for every content item, and that you turn one off with `{ popout: false }` in the header config (or by making the component not closable). If you use registration binding, register every component type before you create the layout in the child window. Popouts aren't destroyed when the page unloads, so call `closeAllOpenPopouts()` yourself. An event hub can broadcast user messages between windows, but only `userBroadcast` events: moving state between windows is your job.

It also has touch support, a focus API for components, a `stateRequestEvent` the layout calls when you save so each component can report its latest state, and themes. If your layout is a classic tabbed workbench with detachable windows and you aren't in React, it's a fit.

## Where do people run into limits?

These come straight from its pages, not from user reports:

- **React isn't covered in version 2.** The framework examples are Angular and Vue.
- **Two sets of docs.** Version 1 and version 2 differ in API and features, and search results point at both.
- **The published package is old, and the docs recommend a source build.**
- **A future version is on a branch.** The README says `dev` will become version 3.0 and is quite unstable and not backwards compatible.
- **State lives in the layout manager.** You load and save configs rather than controlling a tree in React state.
- **No nested stacks.**

On upkeep, GitHub's release list ends at 2.6.0 in September 2022. The `master` branch's last commit is from 25 January 2026, and the `dev` branch received a push on 12 September 2026. That isn't a verdict, just the record: it's alive on `dev`, with nothing released since 2022.

## What else can you use in React?

Pick by what the layout must do. Facts here are from each project's own page, read on 30 November 2026. {{live:/blog/dockview-alternatives}}To compare the docking managers side by side, see our [dockview alternatives](/blog/dockview-alternatives) article.{{/live}}

- **[FlexLayout](https://github.com/caplin/FlexLayout)** describes itself as a docking layout manager for React. It has tabsets, docking to tabsets or the frame's edges, tabs that pop out into floating panels or new browser windows, and a JSON model (`Model.fromJson`, `model.toJson()`). MIT, React 18 or 19.
- **[dockview](https://dockview.dev/)** has tabs, groups, floating groups and popout windows, serialisation and zero dependencies, with React, Vue and Angular packages. `dockview-react` accepts React 16.8 to 19. It's MIT except `dockview-enterprise`, which is commercial.
- **rc-dock** has a dock box and a float box, panels that open as new browser windows, and saved layouts. Apache-2.0, React 18 or later.
- **react-mosaic** is a tiling tree with tab nodes and touch drag and drop, React 16 to 19, Apache-2.0. The [react-mosaic alternatives](/blog/react-mosaic-alternatives) article compares the tiling and docking options in detail.
- **[hypr-tiling](/)** is made by n-uf, so read its limits closely. It's a tiling layout engine for React: one component, `TilingRenderer`, draws a tree of `leaf`, `split` and `group` nodes that your app keeps as plain JSON. Users drag a pane to swap it, insert it beside another or stack it into tabs, resize dividers, maximize and move by keyboard.

The limits of hypr-tiling: it needs React 19 and Tailwind (the package ships no stylesheet, and the renderer emits Tailwind classes), it has no floating or pop-out windows, and it's source-available under PolyForm Perimeter 1.0.1, not open source. Its README opens with a "Not yet stable" warning: the API, theming and saved layout format aren't final, and any release may break things. The README names Dockview and react-mosaic as the stable choices. The [dockable panels](/use-cases/react-dockable-panels) page shows what docking looks like inside a tiled tree.

## Which should you pick?

- **You're not in React, or you're already running Golden Layout:** stay on it, and read the version 2 docs rather than the old tutorial.
- **React, and users must pop windows out:** FlexLayout, dockview or rc-dock.
- **React, tabs and splits in one tree, no floating windows, and you want to own the tree in state:** react-mosaic, or hypr-tiling if React 19, Tailwind and an unstable API are acceptable. The [quickstart](/docs#quickstart) is one component.
- **A layout you want to keep for years without surprises:** pick on the facts above, and read each project's release history.

hypr-tiling is made by n-uf. It isn't affiliated with Golden Layout, FlexLayout, Caplin, dockview, rc-dock, react-mosaic or Hyprland, and none of them endorses it.
