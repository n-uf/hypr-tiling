<h1 align="center">
  <img src="assets/hypr-tiling-logo-transparent.png" alt="hypr-tiling" width="48" align="center" />
  hypr-tiling
</h1>
<p align="center">Dynamic tiling for React</p>
<h3 align="center">
  <a href="https://hypr-tiling.n-uf.com/">▶ Try the live demo: hypr-tiling.n-uf.com</a>
</h3>

> [!CAUTION]
> ## Not yet stable
>
> **hypr-tiling is young and still changing. Its API, theming and saved
> layout format are not final.**
>
> Version numbers are dates (YY.M.R), not semantic versions, so any release
> may break things, including the layout tree that
> `createPersistedTilingLayout` saves to `localStorage`: after an upgrade, a
> saved tree may come back repaired or be replaced by your fallback layout.
> Pin an exact version and read the
> [CHANGELOG](packages/hypr-tiling/CHANGELOG.md) before you upgrade. If you
> need a stable tiling layout library, use [Dockview](https://dockview.dev) or
> [react-mosaic](https://github.com/nomcopter/react-mosaic).

`@n-uf/hypr-tiling` is a dynamic tiling layout engine for React: a recursive
split-tree renderer that lets users drag, drop, resize, group, maximize, and
keyboard-control resizable panes at runtime, with a theming engine and
self-healing drag recovery.

Reach for it when users need to rearrange dense, multi-panel screens at runtime
— IDE-like tools, trading and operator consoles, analytics dashboards — while
your app keeps strict, controlled ownership of the layout state.

## Quick links

- **Live demo and documentation: <https://hypr-tiling.n-uf.com/>**
- Documentation pages: <https://hypr-tiling.n-uf.com/docs> (quickstart, guides, concepts, examples, API reference)
- Package README: [`packages/hypr-tiling/README.md`](packages/hypr-tiling/README.md)
- API report index: [`packages/hypr-tiling/etc/hypr-tiling.api.md`](packages/hypr-tiling/etc/hypr-tiling.api.md)
- GitHub issues: <https://github.com/n-uf/hypr-tiling/issues>

## Use cases

hypr-tiling is built for screens where users live across multiple panels and
rearrange them as the work demands:

- **Dynamic / content sites** — real, SEO-indexable content arranged as tiles
  instead of a single scroll; the homepage in `apps/web` dogfoods this, with its
  docs living in prerendered panes.
- **Dashboards** — analytics, metrics, and monitoring consoles where several
  resizable panes share one screen.
- **IDE-like tools** — editor, preview, and terminal workspaces a user splits,
  stacks, and rearranges at runtime.
- **Trading & operator consoles** — dense, keyboard-driven control surfaces that
  pack many live panels into a fixed viewport.
- **Admin & data apps** — table, detail, and activity panes side by side, resized
  to fit the task at hand.
- **Observability & log explorers** — query, results, and trace panes rearranged
  on the fly while chasing an incident.
- **Web terminals & consoles** — browser-based shells, multiplexed sessions, and
  live log streams split and resized Hyprland-style — the tiling homage made
  literal, in the terminal.
- **Realtime trading terminals** — Bloomberg-style desks: live charts, order
  books, watchlists, and order entry packed into dense panes that stream and
  rearrange in realtime.

## Kudos to Hyprland

The interaction model is inspired by [Hyprland](https://hypr.land), the
dynamic-tiling Wayland compositor, and its tiling-first philosophy:
detach-and-drop movement, master/stack layouts, and keyboard-driven focus.
Kudos to the Hyprland maintainers and contributors for advancing modern Linux
compositor and tiling workflow design.

## Install

```bash
pnpm add @n-uf/hypr-tiling react react-dom
```

`react` and `react-dom` are peer dependencies (version `^19`), optional: `./engine` alone needs neither.

Tailwind scanning is **optional for layout**. The structural layout CSS (root
sizing, splits, leaf wrappers, tab groups and strips, fold rails, resize
dividers, overlays) ships with the package as a stylesheet scoped to `.hpt-root`
inside `@layer base`, so the renderer lays out with exact geometry even when
your app does not use Tailwind or does not scan this package.

Tailwind scanning is required **only** for the built-in visual themes
(`neon-terminal`, `clean-flat`, `mosaic`) or Tailwind utility classes in custom
`theme` tokens. Their colors, borders, radii, shadows, focus rings and drop
indicator paint are Tailwind utility class strings, which resolve to styles only
if Tailwind scans the package's built output. The default theme, used when you
pass no `theme` or `themeId`, is `neon-terminal`, one of the built-in ones. Without
a Tailwind scan, pass a theme of your own written without Tailwind classes, or the
pane chrome (colors, borders, focus ring) stays unstyled. To use the built-in themes, add the package to your
Tailwind `content` glob:

```js
// tailwind.config.js
content: [
  "./src/**/*.{js,ts,jsx,tsx}",
  "./node_modules/@n-uf/hypr-tiling/dist/**/*.{js,mjs}",
];
```

See the [package README](packages/hypr-tiling/README.md) for the Tailwind v4
`@source` form and the full programmatic layout API.

## Integrate

The renderer is a **controlled component**: you own the layout tree in state and
apply every change it reports through `onLayoutChange`. Nothing about the layout
is hidden inside the component — the tree is yours to persist, diff, and restore.

```tsx
import {
  TilingRenderer,
  DEFAULT_TILING_LAYOUT_CONFIG,
  type TilingLayoutNode,
  type TilingTile,
} from "@n-uf/hypr-tiling";
import { useState } from "react";

const tiles: TilingTile[] = [
  { id: "a", title: "editor", content: <Editor /> },
  { id: "b", title: "preview", content: <Preview /> },
];

const initialLayout: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "vertical",
  ratio: 0.5,
  first: { kind: "leaf", id: "l", tileId: "a" },
  second: { kind: "leaf", id: "r", tileId: "b" },
};

export function Workspace(): JSX.Element {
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

## API reference

Public API docs and export signatures live in:

- Human guide: [`packages/hypr-tiling/README.md`](packages/hypr-tiling/README.md)
- Extracted API report: [`packages/hypr-tiling/etc/hypr-tiling.api.md`](packages/hypr-tiling/etc/hypr-tiling.api.md)

## Features

Core tiling:

- **Split tree** — you own a `leaf`, `split`, and `group` layout.
- **Master/stack layout** — a split with `layoutMode: "master"` lays out a
  master area and a stack (`masterCount`, `masterOrientation`).
- **Drag & drop** — swap, insert, or group-merge.
- **Resize** — drag dividers, or pin a pane in pixels.
- **Tab groups** — stack leaves; only the active tab paints.
- **Keyboard** — focus, cycle, maximize; remappable commands.
- **Title-bar controls** — maximize, sizing mode, acquire-space arrows
  (`maximize.enable`, `paneTitleBarControls.sizing`, `.acquireSpace`).
- **Themes** — three built-in themes and eight accents (`themeId`,
  `tile.accent`); your own `TilingTheme` replaces them.
- **Command handle** — a `ref` on the renderer gives `TilingCommandHandle`:
  `dispatch` runs a typed `TilingCommand`.
- **Drag recovery** — a frame deadline, an idle watchdog and a visibility
  reconcile end a stuck drag (`dragRecovery`).

Since 26.7.2:

- **Persist layout** — save and heal the tree on load
  (`createPersistedTilingLayout`).

Since 26.9.x:

- **Pane collapse** — titlebar-only pin; chrome resize floor (opt-in:
  `paneTitleBarControls.collapse`).
- **External drop** — a host target claims the dragged pane
  (`externalDragHover`, `onExternalDrop`).
- **Pane identity** — same React instance through drag and drop
  (`paneIdentity`, default `"auto"`).
- **Workspaces** — several layout trees over one tile pool
  (`TilingWorkspaceSet`); tabs with tab drop (`useTilingWorkspaceTabs`). See the
  [package README Workspaces section](packages/hypr-tiling/README.md#workspaces).
- **Workspace swipe and keys** — trackpad or touch swipe, a slide or fade
  transition and default chords (`interaction.workspaces.switch`,
  `WORKSPACE_KEY_BINDINGS`); all opt-in.
- **Spring-loaded tabs** — hold a dragged pane over a workspace tab to move it
  there and switch to it (`interaction.workspaces.springLoad`, off by default).
- **Workspace set controller** — `useTilingWorkspaceSetController` holds a
  saved set and debounces tree edits.
- **Pool-aware workspaces** — `orphanTiles` reports or seats tiles no
  workspace shows; `inactiveWorkspaces: "keep-mounted"` keeps parked panes
  mounted.

Since 26.11.4:

- **Held pane** — a drag lifts the real pane and holds it under the pointer.
- **Tab group drag** — a group's title bar lifts the whole group; dropped on
  another pane's title bar or strip, it merges.
- **Drop preview** — a drop indicator at the exact landing rect, or the pane
  snapping into its slot (`dragPreview`, `dragPreviewMakesRoom`).
- **Drag chrome** — themeable lift shadow and drop indicator
  (`dragChrome.liftedPane`, `dragChrome.dropIndicator`).

Since 26.11.12:

- **Held look** — the dragged pane folds to its title bar or shrinks to a
  thumbnail (or fades, under the indicator preview), so it hides less of the
  drop (`heldLook`).

Since 26.11.13:

- **Folding** — on a narrow screen, panes that can't get their floor fold to
  strips beside the open ones; a tap, the arrows or a swipe opens one
  (`config.fold`, `fold.minPanePx`).

Since 26.12.0:

- **Persisted workspace sets** — save and heal a whole set
  (`createPersistedTilingWorkspaceSet`).
- **Snap by default** — `dragPreview` defaults to `"snap"`; pass `"indicator"`
  for the drop indicator.
- **Page stage** — `TilingWorkspacePageStage` and `TilingLinearView` swipe a
  page of your own between workspaces.
- **Typed CSS variables** — `tilingStyleVariables` sets the swap mark and
  swipe-cue colours.

Since 26.12.1:

- **Panes stay mounted** — a pane hidden by a maximize, a tab or a fold keeps
  its state, scroll offsets and iframes; `renderTile` gets `isHidden`. Where
  the browser has `moveBefore`, iframes also survive moves.

Since 26.12.4:

- **Command bar** — `canRun(command)` on `TilingCommandHandle` says whether
  `dispatch` would change anything; `subscribe` and `version` say when to ask
  again.
- **Dimmed controls** — an acquire-space arrow that would do nothing is drawn
  dimmed with `aria-disabled` (theme token `paneHeader.controlDisabled`); hover
  and press go in `controlIdleEnabled` and `controlActiveEnabled`, which only a
  live control gets.
- **Collapse beside a pin** — a collapsed pane and a pinned neighbour keep both
  settings; a pane inside a tab group has no collapse button.
- **Keyboard focus** — header controls draw the theme's focus ring
  (`paneHeader.controlFocus`); under forced colors,
  tabs, dividers, header controls, pane roots and the buttons and links a pane
  draws get a 2 px `Highlight` outline (`chromeFocusOutline`).
- **Scrollable fold rails** — `fold.spineSegments: "scroll"` with
  `fold.spineSegmentMinPx` lets a rail with many panes scroll.
- **Drag in folded layouts** — a mouse or a pen picks up a pane drawn open and
  drops it on the panes drawn open; a spine takes no drop; touch keeps the fold
  swipe.
- **Pane numbers** — a number counts slots in reading order and does not change
  with size, fold or maximize (`readNumberedPaneIds`).
- **Phone overscroll** — a pane's vertical overscroll no longer bounces or
  refreshes a page with nothing to scroll.

Since 26.12.5:

- **Open a fold mid-drag** — hold a dragged pane on a pane's spine for half a
  second and that pane opens; no drop is offered until the pointer leaves the
  spine (`fold.springLoad`, on by default; `{ dwellMs }` sets the wait,
  `false` turns it off).
- **Rail scrolls near its ends** — under `fold.spineSegments: "scroll"`,
  holding a dragged pane with the pointer near either end of a rail scrolls
  the rail.
- **Folded panes take no drop** — a pane drawn folded is not a drop target: a
  drag cannot be dropped on it or beside it until that pane is drawn open (a
  change in behaviour).
- **Release before moving** — a drag now starts with the pane held at its
  original position, so releasing before moving puts it back.

## Roadmap

These are **planned** directions, not shipped. React + DOM only today.

- **Framework-agnostic core** — vanilla TypeScript engine; no React required.
- **Framework adapters** — Vue, Svelte, Solid, Angular, and Web Components.
- **Canvas backend** — optional GPU path for dense pane counts.
- **Rust + WASM core** — hot path for high-frame-rate tiling math.

## Contributing

hypr-tiling is built in the open and welcomes collaboration — framework
adapters, rendering backends, bug reports, and ideas from the roadmap above are
all welcome. To get involved, email
[metelin@gmail.com](mailto:metelin@gmail.com).

## SEO & LLM discoverability

Pane content is real semantic DOM — headings, paragraphs, lists, code — emitted
into the document, not painted onto a canvas or hidden behind a transform. All
panes render at once, so unfocused sections stay in the DOM. Because the content
lives in the DOM, it prerenders: a tiling UI can ship its full text in the
initial static HTML (with the interactive tiling layered on as progressive
enhancement), so search crawlers and LLM assistants that fetch and cite docs read
the real content without executing JavaScript. The homepage app in `apps/web`
dogfoods exactly this — its documentation lives inside the panes and is
prerendered to static HTML alongside a `/llms.txt` mirror.

## Workspace layout

- `packages/hypr-tiling` — core React tiling renderer package (`@n-uf/hypr-tiling`)
- `apps/web` — content-first homepage that renders the library's docs inside the
  tiling panes and prerenders them for SEO/LLM crawlers

## Versioning policy

The package uses calendar-aligned versioning, `YY.M.R`:

- First clause (`26`) is the release year (`2026`)
- Second clause (`6`) is the calendar month of the release date (`June`) — a
  September release is `26.9.x`, never `26.10.x` (the `26.10.0` publish on
  2026-09-22 was mis-numbered and is superseded by `26.9.3`)
- Third clause (`1`) is the major release sequence for that year/month window

Semver numeric identifiers cannot use leading zeroes (`26.06.1` is invalid), so
this workspace uses `YY.M.R` (e.g. `26.6.1`), not `YY.MM.R`.

Releasing runs in CI, not from a laptop:

- `pnpm release:next-version` prints the next version; `pnpm version:bump`
  writes it to `packages/hypr-tiling/package.json` (it aligns `YY.M` to the
  current calendar month, bumps `R` within the month and resets it to `0` when
  the month changes). Prefer them over a hand-typed version.
- A release PR bumps the version and adds an entry to
  `packages/hypr-tiling/CHANGELOG.md`. Merging it to `main` publishes that
  version to npmjs (public, with provenance) and to GitHub Packages, and tags
  it `v<version>` (`.github/workflows/release.yml`). A run publishes the
  manifest's version only where it is new (missing, and not older than the
  registry's `latest`), so a merge that leaves it at a published version
  publishes nothing. npmjs uses trusted publishing (no stored token): the
  package's Trusted Publisher on npmjs.com names this repo, `release.yml` and
  the `npm` environment, which only `main` may deploy to.
- A release that failed part-way: "Re-run all jobs" on its run (Actions →
  Release) publishes the version wherever it is still missing, from the same
  commit.

Burned version numbers (unpublished ones, which npm never lets anyone reuse)
are listed in `BURNED_VERSIONS` in
`packages/hypr-tiling/scripts/calendar-version-bump.mjs`; the bump skips them.

## License policy

This repository uses the source-available
[PolyForm Perimeter 1.0.1](https://polyformproject.org/licenses/perimeter/1.0.1)
license — "business use allowed, but no competing product built from this
software":

- Internal and commercial use is allowed under PolyForm Perimeter
- Providing a product that competes with this software is not allowed
- This is source-available licensing, not OSI open-source licensing

## Development

```bash
pnpm install
pnpm build
pnpm test
pnpm typecheck
```
