<h1 align="center">
  <img src="https://raw.githubusercontent.com/n-uf/hypr-tiling/main/assets/hypr-tiling-logo-transparent.png" alt="hypr-tiling" width="48" align="center" />
  @n-uf/hypr-tiling
</h1>
<p align="center">Dynamic tiling for React</p>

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
> [CHANGELOG](https://github.com/n-uf/hypr-tiling/blob/main/packages/hypr-tiling/CHANGELOG.md)
> before you upgrade. If you need a stable tiling layout library, use
> [Dockview](https://dockview.dev) or
> [react-mosaic](https://github.com/nomcopter/react-mosaic).

Dynamic tiling for React: a recursive split-tree renderer for drag/drop,
resizable, keyboard-controlled panes — inspired by
[Hyprland](https://hypr.land).

Reach for it when users need to rearrange dense, multi-panel screens at runtime
— IDE-like tools, trading and operator consoles, analytics dashboards — while
your app keeps strict, controlled ownership of the layout state.

## Quick links

- Documentation homepage: <https://hypr-tiling.n-uf.com/>
- API report index: [`etc/hypr-tiling.api.md`](https://github.com/n-uf/hypr-tiling/blob/main/packages/hypr-tiling/etc/hypr-tiling.api.md)
- Repository issues: <https://github.com/n-uf/hypr-tiling/issues>

## Install

```bash
pnpm add @n-uf/hypr-tiling react react-dom
```

```bash
npm install @n-uf/hypr-tiling react react-dom
```

```bash
yarn add @n-uf/hypr-tiling react react-dom
```

The package has no `dependencies` of its own, only peers, so your app holds one
copy of each:

| Peer | Range | |
|---|---|---|
| `@n-uf/motion`, `@n-uf/placement` | `>=26.12.22` | required. npm 7 and later and pnpm 8 and later install them with the package; with Yarn, or with automatic peer installs turned off, add both yourself |
| `react`, `react-dom` | `^18.2.0 \|\| ^19.0.0` | optional: `./engine`, `./dom`, and `./themes` need neither |

## Versioning

The package uses calendar-aligned versioning, `YY.M.R` (year, month, release).
That scheme cannot signal a SemVer major bump. The library is in active
development, and backward compatibility may break between releases. Pin an
exact version in your manifest and read the per-release notes in
[`CHANGELOG.md`](./CHANGELOG.md) before upgrading.

## Entry points

| Import | Contents | React |
|---|---|---|
| `@n-uf/hypr-tiling` | `TilingRenderer`, pane primitives, theme context, and curated public types | yes — `"use client"` module |
| `@n-uf/hypr-tiling/workspaces` | `TilingWorkspaceTabs`, `useTilingWorkspaceSetController`, `TilingLinearView`, `TilingWorkspacePageStage`, swipe & transition hooks/components | yes — `"use client"` module |
| `@n-uf/hypr-tiling/devtools` | observability panel and drag telemetry props | yes — `"use client"` module |
| `@n-uf/hypr-tiling/engine` | pure layout reducers, geometry/fold/fit solvers, workspace-set ops, extensible `SpaceDriver` spaces, persistence, and headless `createTilingController` | **no** |
| `@n-uf/hypr-tiling/dom` | framework-free DOM mounting (`mountTiling`), `createDomViewPort`, `createContentSizes`, and ref-counted style injection | **no** |
| `@n-uf/hypr-tiling/themes` | built-in theme definitions, accent palette, and pure theme resolvers (`resolveTilingTheme`, `resolveDragChrome`, `accentHue`) | **no** |
| `@n-uf/hypr-tiling/styles.css` | static built-in CSS stylesheet (for hosts using `injectStyles={false}`) | **no** |

`./engine`, `./dom`, and `./themes` are React-free and built as standalone
ESM bundles (`dist/{engine,dom,themes}.mjs`) that share no chunk and no
`"use client"` directive with the React entries (`.`, `./devtools`,
`./workspaces`). The package is ESM-only (`"type": "module"`) and emits zero
`.cjs` files. They never import `react` or `react-dom`, so `./engine` and
`./themes` are safe to import from server code and react-server layers (Next.js
route handlers, Server Components, Node scripts), and `./dom` runs in plain
browser scripts without React. The invariant is guarded on every build by
`__tests__/engine-entry-react-free.test.ts` (`pnpm test:dist`: static scan of
the emitted bundles for `createContext` / `from "react"` markers plus a
bare-Node import with `react` made unresolvable) and by the layering rules in
`scripts/check-guardrails.mjs`.

A host that places its own windows by a layout tree reads the renderer's geometry
from `./engine`: `resolveLayoutGeometry(layout, container, config)` gives every
shown leaf's rect and every split's box with the ratio in effect, in CSS px and
unrounded, by the same pass the renderer lays panes out with
(`resolveLeafRects` gives the leaves alone).

## Compatibility

- Module format: ESM-only (`"type": "module"`, zero CommonJS output)
- React and React DOM: 18.2 and later, or 19. Both are optional peers: `./engine`, `./dom`, and `./themes` need neither, so non-React or engine-only projects install without them
- CSS: built in. The renderer puts its own style sheets on the page automatically; hosts that disable runtime injection with `injectStyles={false}` can import `@n-uf/hypr-tiling/styles.css` directly. Nothing for Tailwind to scan
- Runtime: browser DOM (React renderer and `./dom` entries), or isomorphic Node/server (`./engine`, `./themes`)

One note under React 18:

- React 18's development build logs "useLayoutEffect does nothing on the
  server" when it renders the layout on a server. The HTML is right. (`TilingDragHandle`
  forwards `ref` via `React.forwardRef` and works on both React 18 and React 19.)

### Styles

The renderer brings its CSS with it: layout, controls, and the built-in themes
(`neon-terminal`, the default, `clean-flat` and `mosaic`). While a renderer is
mounted, its sheets are on the page as `<style data-hpt-style-id="…">` tags: one
of each per document, however many renderers there are, and inside the shadow
root for a renderer in one. The last renderer to unmount takes them out. Server
HTML carries the same CSS inline, so it paints styled before any script runs.

**Your classes win.** The layout and theme rules sit in `@layer base`, and the
theme's weigh nothing (`:where(…)`), so a class of yours from an unlayered
sheet or a later layer beats them: Tailwind utilities, CSS modules or plain CSS,
in a theme token or on the renderer's `className`. Tailwind only has to scan
your own source. If you layer your CSS and none of your sheets names `base`, an
extra `<style data-hpt-style-layers="base">` ahead of them declares it first, so
your layers still win.

**Tailwind 3.** Its preflight (`@tailwind base`) is written outside any layer,
so it beats every layered rule and takes the borders and button colours off the
panes. Put it in a layer that comes first:

```css
@layer reset, base;
@layer reset {
  @tailwind base;
}
@tailwind components;
@tailwind utilities;
```

Tailwind 4 layers its preflight itself and needs nothing. Another unlayered
reset, such as a `* { border: 0 }` of your own, needs the same treatment. When
the sheet with that `@layer reset, base;` comes from another origin (a CDN)
without CORS, the library can't read it: put the same line in an inline
`<style>` ahead of it too.

**Your own loading.** `injectStyles={false}` on `TilingRenderer`,
`TilingLinearView`, `TilingWorkspacePageStage`, or `mountTiling` puts no sheet
on the page and none in server HTML — useful when a content security policy
refuses inline `<style>` tags. Import the package's static stylesheet once in
your app entry instead:

```ts
import "@n-uf/hypr-tiling/styles.css";
```

Without either runtime injection or `@n-uf/hypr-tiling/styles.css`, the panes
have no layout.

**The devtools panel** (`@n-uf/hypr-tiling/devtools`) is the exception: it is
drawn with Tailwind utility classes. If you show it, let Tailwind scan
`./node_modules/@n-uf/hypr-tiling/dist/**/*.{js,mjs}` (`content` in v3,
`@source` in v4).

## Styling contract

The renderer takes its look through three channels:

- **A theme** (`theme` or `themeId` on the renderer, a `TilingTheme`): class
  strings, of any kind of CSS, for the pane shell, header, dividers, focus
  frame, drag chrome, workspace tabs, the tab group frame (`group.frame`) and
  the fold spines (`fold.spine`, `fold.spineEnabled`), and `vars`, the custom
  properties the built-in themes draw with (see "Theme variables" below).
- **A strip theme** (`interaction.grouping.groupTabStrip.theme` and
  `interaction.paneSwitching.tabStrip.theme`, a `TilingGroupTabStripTheme`):
  CSS values for the group and pane tab strips.
- **CSS custom properties** for the parts the library draws with no pane
  or tab of yours to borrow from: the swap mark and the workspace swipe's
  band, name pill and card. They are listed below.

Set the custom properties on the renderer or any ancestor. Write them
through `tilingStyleVariables`, which takes typed fields, so a mistyped name
is a type error. It leaves unset and empty fields out, so a value set
higher up still applies.

```tsx
import { TilingRenderer, tilingStyleVariables } from "@n-uf/hypr-tiling";

<div style={tilingStyleVariables({ swipeChipColor: "#ecfeff", swipeChipText: "#0e7490" })}>
  <TilingRenderer /* … */ />
</div>
```

| Field | Custom property | What draws with it | When it shows | Default |
|---|---|---|---|---|
| `swapColor` | `--hpt-swap-color` | the tint and the ⇄ label over the pane a held pane would swap with | a drag with `dragPreview="indicator"` (not with `"snap"`) | `rgb(251 146 60)` |
| `swipeGapColor` | `--hpt-swipe-gap-color` | the band between two workspaces | a workspace swipe under `transition: "slide"`, with `cues.between` `"gap"` or `"label"` | `rgb(127 127 127 / 0.18)` |
| `swipeChipColor` | `--hpt-swipe-chip-color` | the fill of the pill in the band that names the incoming workspace | as the band, with `cues.between: "label"` | `rgb(127 127 127 / 0.36)` |
| `swipeChipText` | `--hpt-swipe-chip-text` | the pill's text | as the pill | `currentColor` |
| `swipeChipBorder` | `--hpt-swipe-chip-border` | the pill's border (a CSS `border` value) | as the pill | `none` |
| `swipeChipRadius` | `--hpt-swipe-chip-radius` | the pill's corners | as the pill | `999px` |
| `swipeChipFont` | `--hpt-swipe-chip-font` | the pill's font family | as the pill | `inherit` |
| `swipeChipTransform` | `--hpt-swipe-chip-transform` | the pill's `text-transform` | as the pill | `none` |
| `swipeChipTracking` | `--hpt-swipe-chip-tracking` | the pill's `letter-spacing` | as the pill | `normal` |
| `swipeCardSurface` | `--hpt-swipe-card-surface` | the background of the card that stands in for the incoming workspace | while a swipe is held, under `transition: "slide"` or `"fade"` | the theme's pane surface |
| `swipeCardText` | `--hpt-swipe-card-text` | the card's text | as the card | the theme's light text over a built-in pane surface that `swipeCardSurface` doesn't replace, else the page's text colour |

Under reduced motion, or with `transition: "none"` (the default), no swipe
cue is drawn. Set the pill's fields to your active workspace tab's look:
the pill names the tab the swipe leads to. Set the card's fields when your
panes paint their own colours in `renderTile`, and set both: with
`swipeCardSurface` alone the text is the page's. The card reads them when it
appears, so set them before the swipe starts.

The library also writes custom properties of its own, inline on the
element that draws with them: 21 `--hpt-group-tab-*` names on each tab
strip (one per strip-theme field, and the strip's height),
`--hpt-tab-strip-nested` and `--hpt-divider-hit-extend`. Set the strip
theme's fields instead. CSS inside a strip, such as
a `renderTabLabel` of yours, may read them.

One more is read and never written: `--hpt-control-dim`, the amount of the
dim on a refused title-bar control (`0.38` unless set). A theme sets it in its
`vars` (`{ "--hpt-control-dim": "0.5" }`), or for one token in a class of
`paneHeader.controlDisabled` (`[--hpt-control-dim:0.5]` in Tailwind). The value
1 turns the dim off, so the token alone draws a refused control. What only a
live control does (hover, press, the pointer cursor) goes in
`paneHeader.controlIdleEnabled` and `controlActiveEnabled`, which a refused
control never gets; a refused control carries `aria-disabled="true"`.

The theme's optional `group` and `fold` slots follow the same pattern:
`group.frame` adds classes to a tab group's box (its strip and its drawn
member); `fold.spine` replaces the pane shell's classes on every spine
segment (its layout stays the library's), and `fold.spineEnabled` is what only
a segment that opens does (hover, press, the pointer cursor), added after
`fold.spine` and never on a segment that cannot open (focus selection off).
Without `fold.spine` a spine takes the pane surface. Over a built-in theme's
surface its label has a text colour of its own. Over your own it takes the
page's: if the two don't read together, add a text colour to
`paneShell.surface`, or set `fold.spine` with both. `neon-terminal`'s surface
lets some of `root.container` and `root.viewport` through: if you keep the
surface and give those a light colour, set `fold.spine`, `swipeCardSurface`
and `swipeCardText` too, or the labels are light on light.

On a touch screen a thin divider's hit area reaches past its gutter so that
it is at least 32 px across; a fold's spines are drawn above it, so a tap on
a spine beside a divider opens its pane.

The compiled `custom-theme` example on the docs page uses all three
channels together.

### Theme variables (`vars`) and joining (`join`)

The built-in themes share their classes and differ in custom properties:
`--hpt-pane-bg`, `--hpt-pane-radius`, `--hpt-header-bg`, `--hpt-divider-bg` and
so on, listed per theme in
[`styles/hypr-tiling.css`](https://github.com/n-uf/hypr-tiling/blob/main/packages/hypr-tiling/styles/hypr-tiling.css). To adjust one, spread
it and set `vars`; they go inline on the renderer's root:

```tsx
const SQUARE: TilingTheme = {
  ...TILING_THEME_REGISTRY["clean-flat"],
  id: "square",
  label: "Square",
  vars: { "--hpt-pane-radius": "0px", "--hpt-pane-bg": "#0b1220" },
};
```

A theme made this way keeps the values of the theme it was spread from. The
built-in classes read them from the renderer's root, so on an element of your
own outside it they draw nothing. The root says which theme it shows in
`data-hpt-theme`, and a pane or tab with an accent names it in
`data-hpt-accent`, for your CSS to select on.

Tokens are joined in order and nothing is merged. If two of your tokens set
the same property on one element, such as a border colour in
`paneShell.surface` and another in `resolveFocusFrame`, your CSS decides which
wins, by its own order. To have the later token win among Tailwind classes, pass
a merging function: `join: twMerge`, from `tailwind-merge`, which you install.

## Quick start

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

Pass `renderTile` to draw a pane yourself; `TilingPaneRoot` (`data-leaf-id`,
focus and hover handlers), `TilingDragHandle` (drag pickup), `TilingPaneAction`
(header buttons that stop propagation), `TilingPaneBody` (children only when
the body should draw) and `TilingPaneTitleBarContent` (the title bar's middle
slot) carry the wiring.

## Programmatic layout API

Because you own the layout tree, you can mutate it from your own code — not just
through drag/keyboard interaction. The package exports a set of pure layout
reducers (each takes a layout node and returns a new one, never mutating in
place) on the React-free `./engine` entry. Use these to script layout changes,
build custom commands, or restore persisted arrangements:

| Reducer | Purpose |
| --- | --- |
| `findLeafById` | Locate a leaf node within the tree by its id. |
| `insertLeafAdjacent` | Insert a new leaf next to an existing one along an axis. |
| `moveLeafToRoot` | Detach a leaf and re-seat it against the layout root. |
| `moveLeafToSplitContainer` | Move a leaf into a target split container. |
| `swapLeafTiles` | Swap two panes: each leaf, with what it owns, takes the other's place. |
| `removeLeafTile` | Remove a leaf and collapse its parent split. |
| `updateSplitRatio` | Set the ratio of a binary split. |
| `toggleSplitAxis` | Flip a split between horizontal and vertical. |
| `setLeafSizing` | Set a leaf's sizing mode (static pixel extent vs. flexible). |
| `groupLeaves` | Collapse several leaves into one stacked/tabbed group. |
| `ungroupNode` | Expand a group back into individual leaves. |
| `collectGroups` | Enumerate the group nodes in a layout. |
| `isStructurallyValidLayout` | Validate a layout tree's structural invariants. |

The reducers are exported from the React-free `./engine` entry, not from the
package root:

```ts
import {
  findLeafById,
  insertLeafAdjacent,
  swapLeafTiles,
  isStructurallyValidLayout,
} from "@n-uf/hypr-tiling/engine";
```

The reducers, headless controller (`createTilingController`), and extensible
spaces API (`SpaceDriver`, `bspSpaceDriver`, `stripSpaceDriver`,
`workspaceSetOps`) are exported from the React-free `./engine` entry. Pin an
exact version (see Versioning).

The reducers are your own edits to your own tree: they are never refused. A
move the user makes is judged instead. A pointer drag, keyboard move mode and
the `swap-panes` and `insert-adjacent` commands all commit through one rule:
the tree `@n-uf/placement`'s tiling drag gives for that place, refused where a
drag to the same place is: a statically sized pane, or a pane the move would
leave under its least size **and** smaller than it is now. One difference:
with `grouping.groupOnDrop: false` a pointer drop's swap keeps every pane in
its group (see Tab groups), while keyboard move mode and `swap-panes` are not
drops and swap as before.

**Each pane's least size** is the width and height under which it does not
work, read the same way by every move:

- `leaf.minBBoxPx` (explicit floor stored on the leaf), then `tile.minBBoxPx`
  (live per-tile floor read off `tiles` without writing into the layout tree or
  persisting), independently per dimension (non-positive or non-finite values
  fall through);
- where neither declares a positive value in a dimension, the floor you already
  give: the nearest split along that dimension's `minPaneSizePx` (`0` opts
  out), then while folding is on `fold.minPanePx`, then the config's;
- a collapsed pane: its title bar (while shut; expanding it honors its least
  size);
- a tab group: the largest of its members' in each dimension (shared across
  moves, expands, non-kept static pin give-way, folding, and
  `resizeFloor: "body"`).

Changing an active-layout tile's `minBBoxPx` or `maxBBoxPx` at rest updates
drawn geometry, folding, `canRun`, and `canToggleCollapse` and tells `subscribe`
once per commit without emitting `onLayoutChange`. While a pane drag is in
flight, the drag freezes the lift-time tile minimums and maximum caps so
mid-drag reflow never resets the hold and what is shown matches what lands;
updated constraints apply once the drag ends (or on an external layout,
viewport, or config rebuild). Pure `./engine` geometry, fold, normalize,
equivalence, persistence, and integrity helpers accept an optional React-free
`tiles?: TilingTileSizingSource` (`ReadonlyArray<Pick<TilingTile, "id" | "minBBoxPx" | "maxBBoxPx">> | ReadonlyMap<string, Pick<TilingTile, "minBBoxPx" | "maxBBoxPx">>`).

**Each pane's maximum cap (`TilingTile.maxBBoxPx`)** is a live upper bound
(`widthPx` / `heightPx`, CSS px) read off `tiles` without writing into
`TilingLayoutNode` or persisting to storage:

- undefined, non-positive, or non-finite components mean uncapped in that
  dimension;
- minimums (`leaf.minBBoxPx`, `tile.minBBoxPx`, split/fold/config floors) and
  explicit static or collapsed pins always take precedence over `maxBBoxPx`;
- user sizes smaller than the cap are preserved; growing the window stops the
  pane at its cap and gives extra room to flexible siblings without ratcheting
  stored split ratios (`repairRatios` / `normalizeLayout` stay cap-free);
- when both sides of a split are capped and share surplus room, there is no
  empty hole — both panes get at least their cap and the divider stays usable
  across the surplus;
- a tab group takes `Math.max` per dimension across all its members (uncapped =
  `Infinity`), so switching tabs never makes the layout jump.

A pane is owed its least size **in the place it lands** (the tree the move
makes, so the floor of the split it lands under and the group it joins), or
its size now where that is smaller.

Under `resizeFloor: "chrome"` (the default) the box is still read by a move;
only a person's own resize may take a pane past it. A pane already smaller
than its least size (a small window, or a resize down to its title bar) is
never the reason a move is refused unless the move makes it smaller still.

**What can fit, does.** Where the plain layout of a move leaves a pane short,
the panes give way, each no further than it is owed (its least size, or its
size now where that is smaller), through nested splits and in both
dimensions; the tree a release commits carries the ratios they gave way to,
so what is drawn is what was judged. A refused move names the first pane
short: `{ code: "fit", pane, dimension, needs, gets }`.

**Expanding a collapsed pane** draws the layout as stored, with the pane open:
what a window of this size shows had the pane never been collapsed. It takes
nothing from another pane and writes nothing; a pane that leaves under its
least size is reported (`onPaneShort`). The one exception is where the stored
layout gives the pane no more than it holds collapsed: it then opens at its
least size as far as the other panes can spare (each keeps its least size, or
what the stored layout gives it where that is less) and the ratios that do so
are written. Where nothing can be spared the expand is refused, all or
nothing: every pane stays collapsed, the layout comes back as it was, and the
refused pane is reported. A move never looks ahead to an expand: in a move a
collapsed pane is owed its title bar and nothing more. A change writes only
what placement returns (`layOutExpand`, `layOutChange`). The repair
(`repairLayout`) is hypr-tiling's own: it stores the ratio in effect where a
ratio decides.

**A pane that comes up short says so, once.** An expand that opens a pane
cramped or leaves it collapsed, and a drop released where it is refused for
want of room, call `onPaneShort` once per request with a
`TilingPaneShortEvent`: the `cause` (`"expand"` or `"drop"`), the `leafId`
acted on, whether the change was `applied`, and `short`, a `TilingPaneFit`:
the tile id of the pane that comes up short (`pane`), the `dimension`, what it
`needs` and what it `gets`. The
renderer shows the words by that pane in one polite `role="status"` element,
and they go on the next press or key or after a few seconds. The words never cover the title or controls of the pane they name: they sit in its body, else on the body above it, else under its bar.
`paneShortLabel(event, title)` gives other words, or `null` for none.
`defaultPaneShortLabel(event, title)` is the function the renderer uses where
`paneShortLabel` is omitted, so your words for one case and the default for
the rest is one line, and the same words can go to a log or a toast of yours.
Each report is announced, also when its words equal the last.

```tsx
import { defaultPaneShortLabel } from "@n-uf/hypr-tiling";

<TilingRenderer
  {...props}
  onPaneShort={(event) => log("pane short", event.short)}
  paneShortLabel={(event, title) =>
    event.cause === "drop" ? `No room for ${title ?? "this pane"} here` : defaultPaneShortLabel(event, title)
  }
/>
```

**The status line in your own element.** `statusContainer` (an element,
`null`, or a function read on every render) moves the renderer's one
`role="status"` element into an element of yours, such as a status bar. There
it keeps what it does and drops its look: it is mounted before any words come,
holds the words as plain text in your element's type, announces each report
(equal words too), and clears at the next press or key or after 4 seconds. It
is not placed by the pane and has no card. Where the prop resolves to `null`,
and on the server, the line is drawn by the pane as above.

```tsx
const [bar, setBar] = React.useState<HTMLElement | null>(null);
<footer ref={setBar} className="text-sm" />
<TilingRenderer statusContainer={bar} /* … */ />;
```

**What belongs to the pane goes with the pane.** A swap, a drop beside and a
join all move the pane with its own floor (`minBBoxPx`), its `resizeFloor`,
its pin and whether it is collapsed. What belongs to the place stays: each
split keeps its ratios. A collapsed pane stays collapsed where it lands, along
its new parent's axis. A pin keeps its own dimension. Along the split it takes
that room; across the split the pane is drawn at that size, cut to its place.
A swap never reads a height as a width.

- The leaf goes whole, so its id goes with the pane too: after a swap each
  pane keeps its leaf id, and the two ids trade places in the tree.
- A collapsed pane expands to what it would have had if it had been swapped
  while open: its own pin for that axis if it has one, else its new place's
  share.
- A group is one place. A pane that enters a group, by a swap or a join, takes
  the group's pin and collapsed state and gives up its own. It keeps its
  floors there.
- The resident keeps its pin when a pane arrives beside a pane pinned on the
  same axis: the arriving pane gives up its own pin along the split (its pin
  across stays), as an expand beside one does.
- Collapse and swap commute, and a double swap returns home, wherever the open
  pane gets its least size both ways and no pane enters a group or arrives
  beside a pane pinned on the same axis.

For complete generated API signatures, see
[`etc/hypr-tiling.engine.api.md`](https://github.com/n-uf/hypr-tiling/blob/main/packages/hypr-tiling/etc/hypr-tiling.engine.api.md)
(and [`etc/hypr-tiling.api.md`](https://github.com/n-uf/hypr-tiling/blob/main/packages/hypr-tiling/etc/hypr-tiling.api.md)
for the root entry).

### Persisted layout (optional glue)

`createPersistedTilingLayout` is a **thin persistence adapter**: it persists
ONLY the layout tree (splits, ratios, tileId leaves) to a key/value store
(`localStorage` by default) and delegates every heal to the engine's first-class
`assertLayoutIntegrity` / `repairLayout`. Repair is an engine trait, not a
persistence feature — the integrity APIs stay usable with or without this
helper. The storage key, expected tile ids, and fallback tree stay app-owned.

```ts
import {
  createPersistedTilingLayout,
  layoutsEquivalent,
} from "@n-uf/hypr-tiling/engine";

const persisted = createPersistedTilingLayout({
  storageKey: "workspace.layout",
  expectedTileIds: ["editor", "preview", "terminal"],
  fallbackLayout: () => buildDefaultLayout(), // static tree or lazy getter
  config: DEFAULT_TILING_LAYOUT_CONFIG,
  // storage? — defaults to window.localStorage looked up lazily per call (SSR-safe)
  // resolveContainerSize? — caller <= 1 / non-finite degrades to structure-only; omitted uses window → 1280×800
  // heal?: "structure+size" (default) | "structure"
  // tiles? — static or dynamic live tile minimums forwarded to sized healing & omitDefault
  // omitDefault?: boolean | { tolerancePx?: number } — default false
  // onError?: (error, operation: "load" | "commit" | "clear" | "reset") => void
});

const [layout, setLayout] = useState<TilingLayoutNode>(() => persisted.load());
// const { layout, saved, status } = persisted.loadWithStatus();
// persisted.has() — true iff storage holds a usable saved tree (=== loadWithStatus().saved)
// onLayoutChange={(next) => setLayout(persisted.commit(next))}
// persisted.clear() — removes storageKey (writes nothing) and returns resolved fallback
// persisted.reset() — writes and returns resolved fallback
// !layoutsEquivalent(layout, currentDefault, { container, config, tiles }) — check for Reset UX
```

- `load()` and `loadWithStatus()` read → validate → heal without ever writing to
  storage or throwing (`loadWithStatus()` returns `{ layout, saved, status }`
  with `status` in `"absent" | "unreadable" | "incompatible" | "sound" | "repaired"`
  and `saved === (status === "sound" || status === "repaired")`).
- `has()` checks whether storage currently holds a usable saved tree (valid
  JSON, valid shape, and passing hard tile integrity against `expectedTileIds`),
  always matching `loadWithStatus().saved`, without writing, throwing, or
  calling `fallbackLayout` / `resolveContainerSize`.
- `commit()` validates → repairs → persists the healed tree (routing storage
  errors to `onError` instead of throwing). When `omitDefault` is enabled and
  the healed tree matches the resolved `fallbackLayout` via `layoutsEquivalent`,
  `commit()` removes `storageKey` and returns the healed tree (preserving live
  node ids and focus).
- `clear()` removes `storageKey` and returns the resolved fallback (prefer this
  over `reset()` when an uncustomized app should keep following a derived
  default).
- `layoutsEquivalent(a, b, options?)` compares two layouts by `tileId` (never by
  generated `leafId`/`splitId`/`groupId`) using three checks: semantic state
  (tile set, tab-group partition/order/active tab/sizing, collapse state and
  restore snapshot, static sizing modes and pinned px, `resizeFloor`, tree
  `minBBoxPx`, static split sizing, and master mode/count/orientation),
  unclamped `[0, 1] × [0, 1]` unit-box ratios, and drawn leaf rects (forwarding
  optional live `tiles`) when a non-degenerate `container` (`> 1 × > 1`) is
  supplied.
- A stored tree must have the documented shape: a tab group holds leaves only,
  and every optional field present has its documented type; anything else loads
  as the fallback. For a whole workspace set, see "Persist a workspace set"
  below: its `commit()` saves without repairing.

### Focus-outline handling (SDK-controlled)

By default the renderer suppresses native UA focus outlines on its own chrome
(pane roots, tabs, buttons) via a stylesheet **scoped to `.hpt-root`** — it never
touches app chrome. Opt out with the `chromeFocusOutline` prop to keep native
browser focus rings:

```tsx
<TilingRenderer chromeFocusOutline="native" /* … */ />
// "suppress" (default) | "native"
```

With the default, the default tile's header controls (collapse, maximize, the
acquire-space arrows, the sizing keys, Group) show keyboard focus as the
theme's `paneHeader.controlFocus` draws it. The renderer applies that token to
every header control, live, refused or drawn pressed, so a theme writes its own
`focus-visible:` classes there (`focus-visible:ring-2
focus-visible:ring-cyan-300/60`); the built-in themes set the ring their
dividers draw. A theme that omits it shows focus only where its other tokens
carry `focus-visible:` classes.

Under forced colors (Windows High Contrast and the like), with `"suppress"`,
every element the stylesheet strips, and every divider, draws a 2 px
`Highlight` outline inside itself on keyboard focus: header controls, tabs,
dividers, spine segments, pane roots and the buttons and links a pane draws
inside the root. With `"native"` the browser's own outline shows.

### Drag-state chrome (`theme.dragChrome`)

Every drag surface the renderer paints — the lifted pane's shadow, the drop
indicator, the drop-target highlight, the pointer-pinned drop-validity badge —
reads the theme's optional, **partial** `dragChrome` slot. The dragged pane is
the real pane (no ghost copy), so it keeps its own at-rest look; omitted tokens
fall back to the defaults (`resolveDragChrome(theme)`). To make a square, flat
host drag square and flat:

```tsx
const THEME: TilingTheme = {
  ...TILING_THEME_REGISTRY["clean-flat"],
  paneShell: { ...base.paneShell, surface: "… rounded-none border border-slate-700 bg-slate-900" },
  dragChrome: {
    liftedPane: "drop-shadow-[0_8px_20px_rgba(0,0,0,0.5)]", // follows the pane as it is drawn
    dropIndicator: "rounded-none border border-dashed border-amber-500 bg-amber-500/15",
    cursorBadge: "rounded-none border",
  },
};
```

**Theme scoping.** The lifted pane and the drop indicator render inside the
renderer, so they inherit the host's scoped CSS. Only the custom drag cursor
portals (it carries the theme's `vars` with it); host CSS that scopes
colours via CSS variables, `data-theme`, or a scoped `dark` class reaches it
only if it mounts on the overlay portal container (default `document.body`,
see `overlayPortalContainer`):

```tsx
const overlayRef = useRef<HTMLDivElement | null>(null);
return (
  <div data-theme="dark" ref={overlayRef}>
    <TilingRenderer overlayPortalContainer={() => overlayRef.current} /* … */ />
  </div>
);
```

The container must not sit under a `transform` / `filter` /
`backdrop-filter` / `perspective` / `contain: paint` ancestor. Overlay
z-indexes (220 / 230) are relative to that container's stacking context.

### The drop preview (`dragPreview`)

A live drag shows where the held pane will land in one of two ways:

| `dragPreview` | While a place is held |
|---|---|
| `"snap"` (default) | the layout the release would commit is drawn: the others make room and the pane settles into its slot once the pointer is well inside it |
| `"indicator"` | the layout stays as it was at the lift (the pane's old place kept open) and a drop indicator marks the place: the target's half for a side, its outline for a swap or a join, and for a swap a wash where the other pane goes |

The option is not drawing only. Where each place's zone lies is decided once,
at the lift, on the layout the preview draws: the layout at the lift for the
indicator, the layout with the pane taken out for snap (and for
`dragPreviewMakesRoom`). So the same pointer path can hold different places
under the two previews. What a release on a given place commits is the same
under both. A preview switched mid-drag takes effect on the next drag.

### The held pane's look (`heldLook`)

A dragged pane changes look for the whole drag, so it never hides what it is
over: the targets, the drop indicator, the layout. At the lift it glides from
full size into its look and keeps it wherever the pointer goes: over a
target, its own place, a refused place or free space. It comes back to full
size only as it lands: settling into its slot on a drop, or home on a release
there (or a cancel), from the look it was seen in. In the snap preview the
look shows only until the pane settles into a slot (it is the landing mark
there, at full size), and comes back when the pane leaves the slot. The
changes glide on the pane motion's settle curve (they snap under
`prefers-reduced-motion` or with `dragAnimationEnabled: false`), the pointer
keeps its grab point on the pane in every look. It is drawing only: targets,
validity and the committed layout are the same in every look.

| `heldLook` | While dragged |
|---|---|
| `"auto"` (default) | `"title-bar"` if the pane draws a title bar, else `"thumbnail"` |
| `"title-bar"` | folds to its own title bar at the pointer |
| `"thumbnail"` | scales down to about 40 % around the grab point |
| `"fade"` | stays full size at about 45 % opacity; the drop indicator draws above it. Indicator preview only: under snap, which draws no indicator, it falls back to `"auto"` |
| `"none"` | full size and solid (the look before this option) |

`heldLookForPreview(look, preview)` gives the look a pane gets under a
preview, so a settings menu can offer only the looks that apply.

**What a title bar is.** The library reads one definition, here: a title bar is
a strip across the top of a pane (or of a held group's frame). It **starts
within 4 px of the top edge** (or of the pane's top, under a group's tab strip)
and **spans at least 60 % of the width**. A small grip, a strip that starts
lower and a strip under 60 % of the width are not one. Two places read it, and
each adds nothing to the test but its own clause:

- the held look (below): the handle the drag was picked up by must also **end
  above the middle** of what is held, because the pane folds to its title bar
  and has to leave the pane something to fold;
- the group drop target (`groupDropTargetRef`, see Grouping): a title bar
  declares the whole head row; no further clause.

A pane draws a title bar, for the held look, when the element its drag was
picked up by (the one wired to `onHandlePointerDown`: the built-in pane's
header, a `TilingDragHandle`, a group's tab strip) is a title bar by that
definition and ends above the middle of what is held. A custom pane dragged by
its whole body or by a small grip has none, so `"auto"` (and `"title-bar"`)
give it a thumbnail. A drag continued on another workspace (spring-loaded tab
drop) measures that handle again on the pane's new seat.

A tile can choose its own look; when set, it beats the renderer's prop for
that pane (its `"auto"` included):

```tsx
const tiles: TilingTile[] = [
  { id: "chart", title: "Chart", heldLook: "thumbnail" }, // this pane shrinks
  { id: "notes", title: "Notes" }, // follows the renderer
];

<TilingRenderer tiles={tiles} heldLook="none" /* … */ />;
```

A `dragMode: "preview"` drag holds no pane under the pointer (the source
stays dimmed in its slot), so the option changes nothing there.

### A drag in flight (`onDragActiveChange`, `isDragActive`)

`onDragActiveChange(active)` says when a pane drag starts and when it is over,
and every pane's `isDragActive` render arg carries the same value. A drag
starts at the pickup (a press past the pickup threshold, or a touch held for
the long-press time; a click or a tap is no drag); a tab group dragged by its
strip counts. It is over once its release or cancel was carried out: a drop's
`onLayoutChange`, `onExternalDrop` and `onPaneShort` are called before
`false`. A pane carried into another workspace by a spring-loaded tab stays
one drag, and an unmount mid-drag calls `false`. Keyboard move mode and a
divider resize are not drags.

```tsx
const [dragging, setDragging] = React.useState(false);
// Hold measured sizes back while a pane is held, so the tree stays the same.
<TilingRenderer onDragActiveChange={setDragging} /* … */ />;
```

### Stable pane identity (`paneIdentity`)

By default a pane's React instance survives every layout edit — drag → drop →
settle, swaps, group folds (the pane folded in and the one it joins, which
becomes a hidden tab) — without remounting: panes render once in a hidden
tile-keyed pool and their DOM node is relocated into whichever slot shows their
tile. The pane's React instance (hooks, state, refs, subscriptions) and its DOM
nodes (an input's value) are the same objects after the move. A drag lifts the
real pane: the same instance is held under the pointer and dropped.

**A pane that isn't shown stays mounted.** Behind a maximized pane, behind
another tab of its group, or on a folded side, a pane keeps its place in the
layout, hidden by `display: none`, and nothing moves: its state, its scroll
offsets and an iframe in it are as you left them when it shows again.
`renderTile` gets `isHidden: true` meanwhile. A hidden pane keeps running (its
effects, timers and media go on: a playing video stays audible), so pause what
shouldn't run unseen:

```tsx
function VideoPane({ isHidden }: TilingRenderTileProps) {
  const ref = useRef<HTMLVideoElement>(null);
  // A hidden pane's effects keep running: this effect is the only pause.
  useEffect(() => {
    if (isHidden) ref.current?.pause();
  }, [isHidden]);
  return <video ref={ref} src="…" />;
}
```

A pane never shown (a tab not yet opened) is not mounted, and a pane unmounts
when its tile leaves the layout. There is no limit in between: the bound is the
layout. A group whose 20 tabs have all been opened holds 20 mounted panes. To
free a heavy one while it's hidden, draw something light instead
(`isHidden ? null : <Heavy />`; that subtree's state is then lost, as before),
or remove the tile. Keyboard focus never stays in a pane as it is hidden: it
moves to the pane shown in its place (the maximized pane, the tab now shown).
A hidden pane has no layout box: a `ResizeObserver` reports 0 × 0 until it shows
again, and an `IntersectionObserver` reports it as not intersecting. It is
rendered again only when what it shows changes (its width is current again
when it shows): keep your tile objects' identity across renders, or every
hidden pane is rendered again each time, and know that a `renderTile` closing
over your own state reaches a hidden pane only when it shows. Hiding moves
nothing; a drag does: dragging a whole group carries its hidden tabs along,
with what a move keeps (below).

What a move keeps and what it doesn't (measured in Chromium):

- **Scroll offsets: kept.** The browser resets the scroll offset of a node that
  is removed and inserted again, and of one that passes through the hidden pool
  (`display: none`) even when the browser keeps the move. The renderer reads the offsets of the pane's
  scrollers (the pane's root and anything inside it that scrolls) before each
  commit, and writes back, before the next paint, every offset the move reset.
  The write is instant even under `scroll-behavior: smooth`. Like any scroll,
  it fires `scroll` events at those scrollers, with the restored offset. An
  offset the pane set itself is left alone, with one exception: a scroller the
  pane scrolls to 0 in a layout effect, in a commit that rearranges panes, gets
  its earlier offset back. Scroll to the top in `useEffect` instead, which runs
  after the write-back. The pane's own layout effects in that commit read 0.
  Not kept: scrollers inside a shadow root or an iframe; a scroller scrolled
  by code in the same frame as the move (the renderer knows a scroller from
  its `scroll` events); a scroller hidden by a `display: none` of its own
  when the pane moves. A renderer drawn into another window's document (an
  iframe or a popup, with the code running in the opener) keeps them too,
  except a scroll made before the renderer's first update: until then the
  renderer listens on the document of the window its code runs in.
- **Iframes: kept where the browser can move a node without removing it**
  (`Element.moveBefore`: Chrome and Edge 133+, Firefox 144+, and their current
  Android versions). Every move the renderer makes goes through it: a drag's
  lift, each slot the snap preview settles the pane into and out of, the drop,
  a swap, a group fold, a master-stack reorder. Where React deletes the element
  that holds a pane (the held layer at the drop, a slot that goes), the pane is
  taken out first, so it is never removed. React never moves an element that
  holds a pane itself: a master-stack slot that changes order gets a new
  element, and its pane goes there through the same move. In a browser without
  `moveBefore` (Safari, and every browser on iOS, which are all WebKit; older
  Android Chrome and WebViews) a moved pane is removed and inserted, and an
  iframe in it reloads. There, a master-stack edit moves as few panes as keep
  the reading order: the run of slots still in their old order that holds the
  most panes stays put, every pane outside it reloads, never more than when
  React moved the slots. With three slots of one pane each, a rotate or a swap
  of neighbours reloads one pane's iframe, a swap of the first and the last
  two, an insert or a remove none (measured in Chromium with `moveBefore` taken
  away, the path those browsers take). This is feature detection, not an
  option: there is one behaviour, and the browser decides how much a move
  keeps. Hiding a pane is not a move, and neither is a maximize: the
  maximized pane is drawn from its own place (see Maximize). No DOM operation
  takes the pane, so an iframe in the maximized pane, or in a pane hidden by a
  maximize or a tab switch, keeps its page whether or not the browser has
  `moveBefore` (measured in Chromium, with it and with it taken away).
- **Keyboard focus inside the pane: kept.** Where the browser keeps the move,
  focus never leaves. Where it doesn't, focus falls to the document body and the
  renderer puts it back on the same element after the commit, without
  scrolling; after a touch drag a text field's pane root takes it instead, so
  the on-screen keyboard doesn't open. Only a commit that moved the element gets
  its focus put back (a pane that blurs itself stays blurred). The pane's
  `onFocus` treats that as no choice of the user's (the focused pane and a
  multi-selection stay as they were). Focus inside an iframe is the iframe
  page's own: where the iframe reloads, it is gone, even though the iframe
  element gets focus back. An app whose pane must not lose an iframe's page or
  a focus still has to allow for a reload where the browser can't keep the
  move.

**Server rendering.** The default, `"auto"`, renders each pane in place
(`"slot"`) on the server and in the hydration render, so the HTML carries every
pane's body and hydration matches it. Inside the hydration commit, before paint
and before any input, it switches to the pool. The cost: on a server-rendered
page each pane mounts twice at load, so its effects run twice (a fetch on mount
is sent twice, an iframe loads twice), and what a visitor did inside a pane
before the script loaded (a scroll offset, typed text in an uncontrolled input,
a selection) is lost at the switch. Keyboard focus inside a pane moves to the
new pane's root, when that root can take focus (`TilingPaneRoot`'s can). A pane
that must not do its work twice waits for the mount that stays:

```tsx
const subscribe = () => () => {};
const useHydrated = () => useSyncExternalStore(subscribe, () => true, () => false);

function Pane() {
  const hydrated = useHydrated(); // false in the server-rendered mount
  useEffect(() => { if (hydrated) load(); }, [hydrated]);
  // …
}
```

`"slot"` keeps panes in place for the life of the page: a drag then mounts the
lifted pane afresh at the lift and again at the drop (state inside the tile does
not carry over). `"stable"` uses the pool from the first render, so its server
HTML carries empty pane slots. A change of the prop at run time remounts every
pane once.

```tsx
<TilingRenderer /* paneIdentity: "auto" (default) | "stable" | "slot" */ />
```

### Overlay portal container (theme scoping)

The custom drag cursor portals to `document.body` by default so its
`position: fixed` coordinates stay window-relative — immune to ancestor
`transform` / `filter` / `backdrop-filter` / `contain: paint` containing
blocks. (The lifted pane does not portal: it is a fixed layer inside the
renderer whose containing block is measured, so it escapes the viewport's
clip and follows scroll and scale.) A host whose theme tokens live on a
scoped root (CSS variables that the cursor must inherit) can redirect the
portal:

```tsx
<TilingRenderer
  overlayPortalContainer={overlayHost}          // HTMLElement
  // overlayPortalContainer={() => overlayRef.current}  // thunk, re-read each render
  /* … */
/>
```

The thunk form is evaluated every render so a late-mounted container is
picked up without remounting the renderer. `null` / omitted falls back to
`document.body`.

**Containing-block caveat.** The container must not sit under an ancestor
with `transform`, `filter`, `backdrop-filter`, `perspective`,
`contain: paint` (or `layout` / `strict` / `content`), or `will-change` of
those. The cursor uses window-relative client coordinates; a
containing-block ancestor offsets it from the pointer.

### External drop targets

When a tile is dragged over host chrome outside the tiling tree (a
workspace tab strip, a chat panel), the host reports that hover. The held
pane itself is always drawn inside the tiling viewport (it stops at the
viewport's edge), but the pointer is not held back: hovers, spring-loading
onto workspace tabs and claims follow the pointer outside the viewport. A
claim wins even when the pointer has not left the pane's own place, where
a plain release would put the layout back. On release
the host claims the leaf **before** the drag FSM settles: the pane leaves
the tree and fades out where it was drawn. This is the standalone subset of
what set mode does on its own (see [Workspaces](#workspaces)).

```tsx
<TilingRenderer
  externalDragHover={
    tabOver ? { targetId: tabOver.id, point: tabOver.point } : null
  }
  onExternalDrop={(leafId, targetId, point, hover, subject) => {
    // synchronous claim; a dragged tab group is handed over whole
    for (const member of subject.members) {
      moveItemToTab(member.id, targetId, point);
    }
    if (subject.kind === "group") {
      const groupId = subject.groupId;
      setLayout((tree) => removeGroupNode(tree, groupId));
    }
  }}
  /* … */
/>
```

`removeGroupNode` is imported from `@n-uf/hypr-tiling/engine`. `leafId` is the
dragged pane (a dragged group's active tab). The fifth argument, `subject`,
says what the claim hands over: one pane (`kind: "pane"`), or, when the drag
moved a tab group, the whole group (`kind: "group"`, which narrows `groupId`
to a string) with every member in tab order in `subject.members`. The host
takes every member and takes the group out of its layout; one that takes only
some would see the rest flash out and back while the claim settles. A host
that ignores `subject` still gets the active pane's leaf id first, as before.
A workspace tab in set mode takes the whole group on its own
(`moveGroupToWorkspace`).

Omit `onExternalDrop` (or return `false` from it) and the release cancels:
the layout stays as it was at the lift and the pane settles home.

## Workspaces

Several layout trees over one tile pool, one active at a time — the
window-manager "workspace" (i3 / Hyprland / Sway). The engine owns the set
(`TilingWorkspaceSet`, pure ops, integrity walker + repair); the renderer
paints the active tree and switches **without remounting** a pane whose
leaf exists in both workspaces; the headless tab strip owns the WAI-ARIA
semantics, keyboard model and drop-target wiring.

```tsx
import {
  TilingRenderer,
  DEFAULT_TILING_LAYOUT_CONFIG,
  type TilingWorkspaceSet,
} from "@n-uf/hypr-tiling";
import { workspaceSetOfLayout } from "@n-uf/hypr-tiling/engine";
import { useTilingWorkspaceTabs } from "@n-uf/hypr-tiling/workspaces";

function Dashboard() {
  const [set, setSet] = useState<TilingWorkspaceSet>(() =>
    workspaceSetOfLayout(initialLayout), // one "Main" workspace
  );
  const tabs = useTilingWorkspaceTabs({
    workspaces: set,
    onWorkspacesChange: setSet,
    onRenameRequest: (ws) => openRenameDialog(ws), // commit via tab.rename(name)
    onCloseRequest: (ws) => confirmClose(ws),      // commit via tab.close()
  });
  return (
    <>
      <div {...tabs.tablistProps}>
        {tabs.tabs.map((tab) => (
          <button key={tab.workspace.id} {...tab.tabProps}>
            {tab.workspace.name}
          </button>
        ))}
        <button onClick={() => tabs.create({ id: crypto.randomUUID(), name: "New" })}>+</button>
      </div>
      <div {...tabs.panelProps(set.activeId)}>
        <TilingRenderer
          workspaces={set}
          onWorkspacesChange={setSet}
          tiles={tiles}
          config={DEFAULT_TILING_LAYOUT_CONFIG}
          {...tabs.rendererProps} // tabs become native drop targets
        />
      </div>
    </>
  );
}
```

- **Engine ops** (pure, `set → set`): `createWorkspace`, `renameWorkspace`,
  `deleteWorkspace` (refuses the last; returns `removedTileIds` shown only
  there), `switchWorkspace`, `cycleWorkspace`, `setWorkspaceLayout`,
  `moveLeafToWorkspace(set, leafId, to, placement?)`, `showInWorkspace`,
  `hideFromWorkspace`, tile-keyed `moveTileToWorkspace`, `showTileInWorkspace`,
  `hideTileFromWorkspace`, `removeTile`, `revealTile`, `resetWorkspaceLayout`,
  `resetWorkspaceSet`, `workspaceSetEquals`, `queryWorkspaceSet`,
  `workspaceSetIssues`, `repairWorkspaceSet`. `TilingWorkspacePlacement` adds
  `{ kind: "region"; region: "start" | "end" }` for reading-order ends.
  `maxWorkspaces` on `useTilingWorkspaceSetController` defaults to 12,
  not a limit of the set: the ops add past it and a set with more is valid.
  A name has at most `TILING_WORKSPACE_NAME_MAX_CHARS` (40) characters.
  A leaf may sit in several trees (`showInWorkspace`); there is no pin table
  (`TilingLeafPin` did not ship).
- **Renderer** — `workspaces` + `onWorkspacesChange` replace `layout` +
  `onLayoutChange`. A workspace comes back as you left it: its focused and
  maximized pane are remembered, for controlled and uncontrolled hosts alike
  (see Maximize); a drag in flight is cancelled when the active workspace
  changes; an empty workspace renders `renderEmptyWorkspace(workspace)`.
- **`tiles` is the whole pool** — pass every tile any workspace seats.
  Coverage is checked **per tree**: the active layout is healed against the
  tiles *it* seats (no empty leaves, no duplicate seats, no seat for a tile
  missing from the pool); a pool tile shown only elsewhere is never forced
  into the active tree. Set-wide integrity is the wrapper's job:
  - `orphanTiles?: "seat-in-active" | "ignore" | "report"` (default
    `"report"`) — a pool tile no workspace seats / a seat whose tile is not
    in the pool. `"report"` leaves the set alone and calls
    `onIntegrityIssues(issues)` whenever the issue fingerprint changes
    (once more with `[]` when it clears); `"seat-in-active"` runs
    `repairWorkspaceSet` once per set identity (orphans seated in the
    active tree with `TILING_DEFAULT_WORKSPACE_PLACEMENT`, unknown seats
    pruned), emits the repaired set on `onWorkspacesChange`, and reports
    what it repaired; `"ignore"` does neither. `mintLeafId?: (tileId) =>
    string` names a minted seat (default `` `leaf:${tileId}` ``).
  - `inactiveWorkspaces?: "unmount" | "keep-mounted"` (default
    `"unmount"`) — with stable pane identity (the default; on a
    server-rendered page from hydration on), `"keep-mounted"` parks a
    pane whose tile is seated only in an inactive workspace in the hidden
    pool (`display: none`) instead of unmounting it, so its state and scroll
    offsets survive a round trip (an iframe in it is kept or reloads, as on
    any move: see "What a move keeps").
    Cost: every retained pane's DOM and React
    subtree stays alive (memory, hidden-subtree effects). A pane is
    retained only after its first paint; an empty active workspace still
    unmounts everything; no-op under `paneIdentity: "slot"`. A pane leaves
    the layout when its tile has no leaf in the active workspace's tree and
    isn't retained: under `"unmount"` a pane hidden by a maximize in one
    workspace unmounts on a switch to a workspace that doesn't seat it; under
    `"keep-mounted"` it is retained. A tile seated in both keeps one instance
    through the switch.
  - `renderTile` receives `workspaceId` (the workspace the pane is painted
    in) and `seatCount` (how many workspaces seat the tile) — single-layout
    mode reports `TILING_MAIN_WORKSPACE_ID` / `1`.
- **Drop on a tab** — a `kind: "workspace-tab"` `externalDragHover` (what
  `tabs.rendererProps` resolves for you) settles by `moveLeafToWorkspace`
  with no host claim; `onMoveLeaf(leafId, from, to)` reports it. With
  `interaction.workspaces.followMovedLeaf: true` the same
  `onWorkspacesChange` is already switched to the destination
  (`onWorkspaceSwitch({ via: "tab-drop" })`) — do not switch again from
  `onMoveLeaf`. Under `paneIdentity: "stable"` the dragged pane stays
  parked in the pool for the whole drag (over empty space, over a tab, into
  another workspace), so the release reseats the same mount and in-pane
  local state survives.
- **Tab strip** — `role="tablist"` / `role="tab"`, roving `tabIndex`,
  Arrow keys / Home / End move focus, Enter / Space activate, F2 → 
  `onRenameRequest`, Delete → `onCloseRequest`. Unstyled until a theme
  supplies `workspaceTabs` / `workspaceTab` / `workspaceTabActive` /
  `workspaceTabDropTarget`.

### Workspace set controller

A persisted document (`value` / `onCommit`) plus in-flight tree overlays.
Tree edits coalesce for `treeDebounceMs` (default 400) and commit as
`"tree"`; `create` / `rename` / `remove` / `switch` commit immediately as
`"lifecycle"`; `moveTile` as `"move"`; `reveal` as `"reveal"` when
`changed !== "none"`. `readOnly` keeps switches local and commits nothing.
`maxWorkspaces` caps `create()` (default `12`).
`ctl.flush()` commits pending trees now; `ctl.pending` is `true` while a
tree debounce is open. The controller flushes by itself when the page is
closed, reloaded or hidden (`pagehide`, and `visibilitychange` to hidden,
which a phone may send alone before it ends a background tab), so an edit
made just before is kept; a flush with nothing pending commits nothing. The
listeners stay through the back-forward cache. `mintWorkspaceId` is
optional: the default id is `ws-` and `crypto.randomUUID()` (which needs a
secure context; on plain HTTP it falls back to the time and a random part).
`nextWorkspaceName` is required: a name is your words. Pass `ctl.set` and
`ctl.onWorkspacesChange` to both the renderer and the tab strip.

```tsx
import { TilingRenderer } from "@n-uf/hypr-tiling";
import {
  useTilingWorkspaceSetController,
  useTilingWorkspaceTabs,
} from "@n-uf/hypr-tiling/workspaces";

function Dashboard({ persisted, persist, readOnly, tiles }) {
  const ctl = useTilingWorkspaceSetController({
    value: persisted,
    onCommit: (next, reason) => persist(next, reason),
    readOnly,
    nextWorkspaceName: (existing) => `Workspace ${existing.length + 1}`,
  });
  const tabs = useTilingWorkspaceTabs({
    workspaces: ctl.set,
    onWorkspacesChange: ctl.onWorkspacesChange,
    onRenameRequest: (ws) => ctl.rename(ws.id, window.prompt("Name", ws.name) ?? ws.name),
    onCloseRequest: (ws) => ctl.remove(ws.id),
  });
  return (
    <>
      <div {...tabs.tablistProps}>
        {tabs.tabs.map((tab) => (
          <button key={tab.workspace.id} {...tab.tabProps}>
            {tab.workspace.name}
          </button>
        ))}
        <button onClick={() => ctl.create()}>+</button>
      </div>
      <TilingRenderer
        workspaces={ctl.set}
        onWorkspacesChange={ctl.onWorkspacesChange}
        tiles={tiles}
        {...tabs.rendererProps}
      />
    </>
  );
}
```

### Reset to defaults

Two modes, both keep the visitor on the workspace they are looking at
(`activeId` never changes). Pass the seed as `workspaceDefaults` on the
renderer (without it, the reset commands are no-ops) and as `defaults` on
the controller.

- `resetWorkspaceLayout(set, defaults, workspaceId?)` / `{ kind: "reset-workspace"; workspaceId? }`
  — replace **one** workspace's `layout` and `name` from the seed workspace
  of the same id (`workspaceId` omitted → `set.activeId`). If the seed has
  no such id, that workspace's `layout` becomes `null` and its name is kept.
- `resetWorkspaceSet(set, defaults)` / `{ kind: "reset-workspaces" }` —
  replace the **whole** set from the seed, keeping `set.activeId` when that
  id exists in the seed.
- Controller: `ctl.reset("workspace" | "all", workspaceId?)` commits
  immediately (same path as `switch`, not tree-debounced) and returns
  `false` when nothing changed or `defaults` is omitted. `ctl.atDefaults`
  is `true` when `reset("all")` would change nothing — every workspace
  matches the seed, whichever one is active (`false` with no defaults). No
  default key bindings — host opt-in only.

```tsx
const ctl = useTilingWorkspaceSetController({
  value: persisted,
  defaults: SEED,
  onCommit: persist,
  nextWorkspaceName: (existing) => `Workspace ${existing.length + 1}`,
});

<TilingRenderer
  workspaces={ctl.set}
  workspaceDefaults={SEED}
  onWorkspacesChange={ctl.onWorkspacesChange}
  tiles={tiles}
/>;
```

### Persist a workspace set

`createPersistedTilingWorkspaceSet` is the set sibling of
`createPersistedTilingLayout`: one storage key, a version, your seed. The key,
version, seed and tile list stay yours; reading, checking and repairing the
saved set are the library's. It stores `JSON.stringify({ version, set })`.

```tsx
import { createPersistedTilingWorkspaceSet } from "@n-uf/hypr-tiling/engine";
import { useTilingWorkspaceSetController } from "@n-uf/hypr-tiling/workspaces";

const saved = createPersistedTilingWorkspaceSet({
  storageKey: "my-app.workspaces",
  version: 1,
  defaults: SEED,
  expectedTileIds: tiles.map((tile) => tile.id),
  orphanTiles: "ignore", // a tile someone closed stays closed
  // geometry: { config, resolveContainerSize }, to fit split sizes on load
  // storage, onError: any key/value store; called when a save fails
});

// Client-only app: load on the first render. Server-rendered: start from SEED
// and load in an effect after hydration (see below).
const [set, setSet] = useState(() => saved.load().set);
const ctl = useTilingWorkspaceSetController({
  value: set,
  defaults: SEED,
  onCommit: (next) => {
    setSet(next);
    saved.commit(next);
  },
  nextWorkspaceName: (existing) => `Workspace ${existing.length + 1}`,
});
```

- `load()` never throws and never writes. It returns `{ set, status, reasons,
  details }`. `status` is `"sound"` (the saved set as saved), `"repaired"`
  (repaired by `repairWorkspaceSet`; `reasons` and `details` say what changed,
  for your own words), or, with your `defaults`, `"absent"`, `"unreadable"`
  (not JSON, no number `version`, not a set) or `"outdated"` (another
  `version`). A repaired set is saved by the next `commit()`. A server-rendered
  page loads after hydration, so the server HTML and the first client render
  agree.
- `commit(set)` saves the set as given, and removes the key when the set
  equals `defaults`. Unlike `createPersistedTilingLayout`'s `commit()`, it does
  not repair: the set operations keep a set sound, and a repair that shows
  missing tiles again would undo a tile someone just closed. A failed save
  leaves storage as it was and calls `onError`. `clear()` removes the key and
  returns `defaults`.
- Unknown and outdated values are left in storage until the next `commit()`:
  a newer version of your app may have written them.
- Tabs of one app share the key. They are not synchronised: the last save
  wins. The controller saves only when edits are pending, so an idle tab does
  not overwrite a busy one.
- `geometry` fits each saved tree's split sizes to a container size
  (default: the window's). A tree is replaced only by one that passes
  `assertLayoutIntegrity` at that size; a tree the repair can only improve,
  not fix (most often in a container smaller than the tree needs), stays as
  saved. A layout made on a desktop and loaded on a phone
  would be fitted to the phone's width and saved that way at the next commit;
  pass a fixed `resolveContainerSize` if that is not what you want.
- The storage is looked up on every call, so a helper made during server
  rendering uses `localStorage` once the page runs in a browser.

`parseWorkspaceSet(value)` is the check `load()` runs: it reads an unknown
value into a set (a copy with only the known, type-checked fields) or `null`.
`repairWorkspaceSet(set, options)` then fixes what the shape allows but the
set's rules don't (empty or repeated ids, bad names, a dangling `activeId`,
seats of tiles outside `expectedTileIds`, a tile shown nowhere). With
`orphanTiles: "ignore"` a tile shown nowhere stays hidden and is not an issue
of `workspaceSetIssues`; with `geometry` each tree's sizes are also fitted.
Its `details` carry the workspace, seat and tile of each fix beside the
reason codes.

### Workspace commands & keymap

Workspace navigation is typed `TilingCommand` surface — same handle as layout
commands. Opt in to default chords with `WORKSPACE_KEY_BINDINGS` spread into
`interaction.keyBindings.bindings` (`Alt+Arrow` cycle, `Alt+1..9` switch by
index, `Alt+Shift+Arrow` move focused leaf + follow).

Take the handle with a ref: `const handle = useRef<TilingCommandHandle>(null)`,
then `<TilingRenderer ref={handle} … />`; `handle.current?.dispatch(command)`
runs a typed `TilingCommand`.

A command bar or key-binding layer of your own asks the handle:
`canRun(command)` is `true` exactly when `dispatch(command)` would change
something now (the layout, focus, maximize, move mode or the workspace set). It
runs the same router as `dispatch`, so it covers the capabilities and the
layout's state alike (a folded layout refuses move commands; a reset needs
`workspaceDefaults` and a layout that differs from it; a directional focus needs
a neighbour). It is `false` for an expand with no room for its pane, and
`dispatch` of that expand still reports it through `onPaneShort`; a key bound
to it is reported and not consumed (no `preventDefault`). `subscribe`
and `version` tell you when to ask again; a key
binding should `preventDefault` only when `canRun` says so, as the renderer's
own keys do. (`resolveCommandGates` and `isCommandEnabled` still say which
commands the capabilities allow at all.)

```tsx
const version = useSyncExternalStore(
  (onChange) => handle.current?.subscribe(onChange) ?? (() => {}),
  () => handle.current?.version() ?? -1,
  () => -1,
);
const canMaximize = version >= 0 && (handle.current?.canRun({ kind: "maximize" }) ?? false);
```

```tsx
import { TilingRenderer } from "@n-uf/hypr-tiling";
import { WORKSPACE_KEY_BINDINGS } from "@n-uf/hypr-tiling/engine";

<TilingRenderer
  workspaces={set}
  onWorkspacesChange={setSet}
  onWorkspaceSwitch={({ from, to, via }) => …}
  interaction={{
    keyBindings: { bindings: [...WORKSPACE_KEY_BINDINGS] },
    workspaces: { followMovedLeaf: true },
  }}
  ref={handle}
  /* … */
/>;
```

Dispatch from app code: `handle.current?.dispatch({ kind: "switch-workspace", workspaceId })`,
`{ kind: "cycle-workspace", direction: "next" }`, `{ kind: "move-leaf-to-workspace", … }`,
`{ kind: "reveal-tile", tileId }`, `{ kind: "reset-workspace" }`, `{ kind: "reset-workspaces" }`.
`reveal-tile` prefers the active workspace when it already shows the tile.
Reset commands require `workspaceDefaults` and keep `activeId`.

`onWorkspaceSwitch` fires beside `onWorkspacesChange` when `activeId` changes
through the renderer. `TilingWorkspaceSwitchVia`: `"key"` (keymap),
`"command"` (imperative `dispatch`, including a host tab strip that calls
`switch-workspace`), `"swipe"`, `"spring-load"`, `"reveal"`, `"tab-drop"`
(plain tab release with `followMovedLeaf: true`). `"tab"` is reserved (not
emitted; a strip that dispatches `switch-workspace` is `"command"`).

### Workspace switch transition

Opt in with `interaction.workspaces.switch.transition: "slide" | "fade"`
(default `"none"`). The set-mode wrapper then mounts
`<WorkspaceTransitionStage>` inside its viewport around the live tree and
drives it: the outgoing viewport is frozen as a DOM clone **before** the
tree swaps — for renderer-driven
switches (command, key, tab, reveal, swipe) and for a host-driven
`activeId` change alike — and slid or faded against the live incoming
tree, then dropped. A tracking swipe scrubs the stage from its `progress`;
releasing short of the commit threshold settles it back; a committed swipe
keeps its capture. `cycle-workspace` keeps its own direction across a
wrap-around; other switches derive `prev` / `next` from tab order.

```tsx
<TilingRenderer
  workspaces={set}
  onWorkspacesChange={setSet}
  interaction={{
    workspaces: { switch: { transition: "slide", wheelSwipe: true } },
  }}
  /* … */
/>
```

`prefers-reduced-motion: reduce` resolves to `"none"` (instant, no clone).
A tainted or oversized `<canvas>` capture falls `"slide"` → `"fade"`. Theme
token `workspaceTransition` (`durationMs`, `easing`) supplies the timed
curve (default 200 ms, `cubic-bezier(0.2, 0.8, 0.2, 1)`). Because the clone is a snapshot,
`inactiveWorkspaces: "keep-mounted"` is not needed for the animation — it
only matters for panes whose live state must survive the switch.

`useWorkspaceTransition` / `WorkspaceTransitionStage` stay exported for a
host that animates its own viewport (call `begin` before updating
`activeId`, `scrub(progress)` while tracking, `finish("commit" | "cancel")`
to settle; the viewport needs `position: relative; overflow: hidden`).

### Swipe cues

`interaction.workspaces.switch.cues` sets what a workspace swipe draws:
`between` under `slide`, `ends` under `slide` and `fade`. With
`transition: "none"`, the default, or under reduced motion, nothing is
drawn.

- **While a swipe is held**, the incoming side shows a card with the
  workspace's name and up to four pane titles (then "+N"). None of its
  panes mounts until the commit.
- **`between`**: what separates the two workspaces as they cross.
  - `"label"` (default): a 44 px shaded band, with the incoming
    workspace's name in a pill.
  - `"gap"`: a 32 px shaded band.
  - `"cards"`: both pages shrink a little, framed, 28 px apart.
  - `"none"`: the two pages flush.
- **`ends`**: what a finger held past the first or last workspace shows.
  - `"wall"` (default): a rubber band, a hatched strip and the word from
    `endLabels`.
  - `"hatch"`: a rubber band and a hatched strip.
  - `"band"`: a rubber band alone.
- **`endLabels: { first, last }`**: the wall's words, in your language.
  The library has none, so without them a wall shows no word.

```tsx
interaction={{
  workspaces: {
    switch: {
      transition: "slide",
      touchSwipe: true,
      cues: { between: "label", ends: "wall" },
      endLabels: { first: "Start", last: "End" },
    },
  },
}}
```

The cues take their colours from CSS custom properties on any ancestor:
the band from `--hpt-swipe-gap-color`, the name pill from
`--hpt-swipe-chip-*` and the card from `--hpt-swipe-card-*`. Set them with
`tilingStyleVariables`. The [Styling contract](#styling-contract) lists
each one with its default.

### Swipe between workspaces

Opt in per input with `interaction.workspaces.switch` (both off by default):
a horizontal trackpad / wheel burst or a one-finger touch swipe on the
renderer cycles to the neighbouring workspace through the same command path
as the keymap (`onWorkspacesChange` + `onWorkspaceSwitch({ via: "swipe" })`).
The swipe is `@n-uf/motion`'s paged swipe; its rule in one line: **a swipe
goes to the nearest thing that way** — content under the finger that can
still scroll that way, else the folded pane on that side (a fold's open side
swipes towards its rail, as a tap on the rail does), else the neighbouring
workspace, else nothing (at the first or last workspace a finger gets a
rubber band where a switch transition is on, see [Swipe cues](#swipe-cues);
`wrap: true` wraps). The owner is chosen once, when the swipe starts, and
never changes.

- It never starts while a pane drag is in flight, with `Ctrl` held
  (pinch-zoom), for a mostly vertical movement (`|dx| > 2·|dy|` decides),
  or within `edgeZonePx` (24) of the screen's left or right edge, where the
  system takes swipes (browser back).
- A swipe during which anything scrolled commits nothing, and a finger that
  goes down right after a scroll (within `wheelIdleMs`) doesn't swipe: a
  flick that ran a pane to its end doesn't page on the next flick.
- A wheel run is claimed at its start: a run that began as a scroll stays
  one until the wheel rests, and a commit swallows the trackpad's momentum
  for `lockoutMs`. `modifier` requires a key on a wheel run (touch ignores
  it); without it the wheel scrolls normally.
- Folded panes open by a finger's swipe whenever the layout folds. A
  trackpad's swipe opens them too with `interaction.folds.wheelSwipe` (off by
  default), under the same `modifier`: turn it on beside
  `workspaces.switch.wheelSwipe` and one swipe opens the fold, the next goes
  on to the workspace. One swipe does one thing: its momentum opens no other
  pane, nor one in the workspace it switched to.
- Content that keeps its own gestures (a map, a carousel, a slider) carries
  `TILING_KEEP_SWIPE_ATTRIBUTE` (`data-swipe-keep`; `"x"` or `"y"` for one
  axis): a swipe that starts on it is its own.

The numbers are one config for every swipe, `interaction.swipe`
(`TilingSwipeConfig`, defaults `TILING_SWIPE_DEFAULTS`: `thresholdPx` 24,
`commitFraction` 0.35, `commitVelocityPxMs` 0.6, `wheelIdleMs` 120,
`lockoutMs` 350, `wrap` false, `modifier` null, `edgeZonePx` 24,
`flickRestMs` 100: a finger resting that long before it lifts isn't
flicking). With a workspace swipe on, or `folds.wheelSwipe` while the layout
folds, the root gets `overscroll-behavior-x: contain` (and
`touch-action: pan-y pinch-zoom` for the workspace's touch swipe, so two
fingers still zoom the page).

```tsx
<TilingWorkspaceSwipeScope>
  <TabStrip />   {/* const { progress, position, target, phase } = useWorkspaceSwipe(); */}
  <TilingRenderer
    workspaces={set}
    onWorkspacesChange={setSet}
    interaction={{
      swipe: { modifier: "meta" },
      workspaces: { switch: { wheelSwipe: true, touchSwipe: true } },
    }}
    /* … */
  />
</TilingWorkspaceSwipeScope>
```

`useWorkspaceSwipe()` is headless — `progress` is `-1..1` (negative =
towards the previous workspace) so a tab indicator can follow the finger;
`position` is where the swipe is across the set (the start index plus the
progress, continuous through the commit); `pastEnd` is `"first"` or
`"last"` while a finger is held past an end, else `null` (always `null`
under `wrap`, for a wheel and for a fold swipe). It reads the idle snapshot
outside a `TilingWorkspaceSwipeScope`. With a switch
transition on, `phase` stays `"settling"` until the stage has finished
sliding (commit or cancel); with `"none"` the settle is immediate.

To draw something else with the same swipe, use the headless path:
`useTilingWorkspaceSwipe` puts it on any element over a workspace set
controller and hands `draw` a frame per sample. For a page that should look
like the renderer's swipe, use the page stage below instead.

```tsx
const pageRef = React.useRef<HTMLDivElement>(null);
useTilingWorkspaceSwipe(pageRef, controller, {
  // Follow the finger; while settling, a promise holds the next swipe until the slide is done.
  draw: (frame) => {
    pageRef.current!.style.transform = frame.offsetPx === 0 ? "" : `translateX(${frame.offsetPx}px)`;
  },
});
```

### A page of your own: the page stage and the linear view

`TilingWorkspacePageStage` wraps a page of your own, scrolled by the
document, and swipes it between workspaces. It draws the swipe as the
set-mode renderer draws it: the slide, the cues between workspaces, the card
for the workspace ahead, the rubber band and the end cue, on the same timing
and in the same theme. A switch your app makes (a tab in your bar) slides
too. Pass it the renderer's `workspaces`, `onWorkspacesChange`,
`interaction`, `theme` and `themeId`; `tiles` only feeds the card's titles.

```tsx
function Cards({ set, setSet, tiles, interaction }) {
  // The stage never scrolls the document: start the new workspace at its top
  // in a layout effect of the same commit as the switch.
  React.useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [set.activeId]);
  return (
    <TilingWorkspacePageStage
      workspaces={set}
      onWorkspacesChange={setSet}
      tiles={tiles}
      interaction={interaction} // the renderer's object
      className="min-h-svh" // the swipe area and the cues' bounds
    >
      <MyCardColumn workspaceId={set.activeId} />
    </TilingWorkspacePageStage>
  );
}
```

Every set the stage hands to `onWorkspacesChange` is a committed swipe (the
set cycled by one workspace); every other switch is your own. Of
`interaction` it reads `swipe` and, in `workspaces`, `enable` and
`switch` (`transition`, `cues`, `endLabels`, `touchSwipe`, `wheelSwipe`);
`followMovedLeaf` and `springLoad` don't apply to a page. With the defaults
(no swipe input, `transition: "none"`) it is a plain page.

`TilingLinearView` is that stage with the active workspace's panes as one
page, in reading order: each member of a tab group, every tile once. You draw
each section and list the tiles to leave out:

```tsx
<TilingLinearView
  workspaces={set}
  onWorkspacesChange={setSet}
  tiles={tiles}
  interaction={interaction}
  omitTiles={["terminal"]} // panes that only work inside the renderer
  className="min-h-svh"
  listClassName="flex flex-col gap-1"
  renderSection={({ tile, index, count }) => (
    <section aria-label={tile.title}>
      <h2>{tile.title} ({index + 1}/{count})</h2>
      {tile.content}
    </section>
  )}
  renderEmptyWorkspace={(workspace) => <p>{workspace.name} has no panes yet.</p>}
/>
```

A section takes its content's own height: the view gives it none, so a pane
that fills its box in the renderer (a chart sized to its container) sets a
height of its own here. The view reads the layout tree only: the renderer's
maximized pane and folds don't apply, and a collapsed pane's content shows.
Sections are keyed by tile id, so a tile in two workspaces keeps its state
across a switch. It renders on the server; nothing is measured before a
swipe.

Limits:

- **The document is the scroller.** A page inside a scrolling element of
  your own is not covered.
- **The stage's box is the swipe area and the bounds of the cues**, which
  are drawn over its part on screen. Give it a minimum height (the screen
  less your bars), so a short or empty workspace can still be swiped and its
  end cue runs the screen's height.
- **A pinned bar** over the page: set `scroll-padding-top` (a bottom bar
  `scroll-padding-bottom`) on the document to its height, and the cues start
  below it. `scroll-padding` set for scroll snapping gives a smaller area.
- **The browser's back gesture** on a trackpad swipe: set
  `overscroll-behavior-x: none` on the document.
- **Fixed and sticky elements inside the page** move with the page while a
  swipe is drawn, and the copy of the outgoing page shows them where they
  sit in the page.
- **An ancestor that makes a containing block for fixed elements**
  (`transform`, `filter`, `contain: paint` and the like) can make the cues
  lag while the page scrolls; in development the stage warns once.
- **Reduced motion:** nothing is drawn, and a swipe still switches.

### Spring-loaded tab drop

Opt in with `interaction.workspaces.springLoad` (off by default; `true`-like
values are `{}` or a partial `{ dwellMs }`, default 500 ms). It needs the
host to report the workspace tab under a pane drag as a
`kind: "workspace-tab"` external hover — through `resolveExternalDragHover`
(point → hover) or the `externalDragHover` prop — the same hover the
release-on-tab drop already uses.

```tsx
<TilingRenderer
  workspaces={set}
  onWorkspacesChange={setSet}
  onMoveLeaf={(leafId, from, to) => …}
  onWorkspaceSwitch={(event) => … /* event.via === "spring-load" */}
  resolveExternalDragHover={(point) => tabStrip.hoverAt(point)}
  interaction={{ workspaces: { springLoad: { dwellMs: 400 } } }}
  /* … */
/>
```

Holding a dragged pane over another workspace's tab for `dwellMs` moves
the leaf into that workspace (`moveLeafToWorkspace`, default placement),
switches to it (one `onWorkspacesChange`; a `switch.transition` animates it)
and fires `onMoveLeaf` + `onWorkspaceSwitch({ via: "spring-load" })` — then
the drag **continues** on the leaf's new seat in the destination tree under
the still-held pointer, so the user can place it, spring-load on to a third
workspace, or press Escape to settle it back into that seat. The active
workspace's own tab never dwells; leaving the tab before the deadline resets
the dwell; releasing or cancelling mid-dwell runs the ordinary tab drop /
cancel. The dwell FSM (`springLoadReducer`) and the drag `REARM` edge ship on
`@n-uf/hypr-tiling/engine`.

### Migration from a per-workspace `layouts` map

Hosts that kept `Record<workspaceId, TilingLayoutNode>` plus `activeId` (and
remounted the renderer with `key={activeId}`) replace that map with one
`TilingWorkspaceSet`:

```ts
const set: TilingWorkspaceSet = {
  workspaces: Object.entries(layouts).map(([id, layout]) => ({
    id,
    name: names[id] ?? id,
    layout,
  })),
  activeId,
};
```

Pass `workspaces` + `onWorkspacesChange` (or `useTilingWorkspaceSetController`)
and drop the remount key. `tiles` is the whole pool — do not slice to the
active tree. Tab drop with `followMovedLeaf: true` already switches in the
same `onWorkspacesChange` (`via: "tab-drop"`) — do not call `switchWorkspace`
from `onMoveLeaf`.

## Interaction capabilities

Nearly every interaction is on by default; narrow them with the `interaction` prop
(`TilingInteractionCapabilities`), or start from `TILING_DASHBOARD_PRESET`, the
set for a fixed dashboard (vertical resize only; no drag, focus, maximize,
pane switching or title-bar controls). `resolveInteractionCapabilities`
returns the shape with every default filled in. Opt-in, off by default:
`paneTitleBarControls.collapse`, `paneSwitching.showContentToggle`,
`folds.wheelSwipe`, `maximize.titleBarDoubleClick`, `grouping.swipeTabs`,
`workspaces.switch.wheelSwipe`, `.touchSwipe` and `.transition`, and
`workspaces.springLoad`.

### Keyboard

Defaults: the arrow keys move focus, `Alt+Enter` maximizes, `Escape` restores,
`Alt+[` and `Alt+]` cycle the panes, `Alt+1..9` jump to a pane, `Alt+M` enters
move mode, `Alt+G` groups, `Alt+L` cycles the layout mode; the full list,
master and group-tab chords included, is `TILING_KEYMAP_DEFAULTS` in
`@n-uf/hypr-tiling/engine`. Remap them with
`interaction.keymap` (`TilingKeymap`), or add chords with
`interaction.keyBindings`. A key is consumed only when its command changes
something; otherwise it is left to the browser.

The keys work while the layout is engaged: focus is in it, the pointer is over
it, or something it opened is open (the pane switcher, move mode, a maximized
pane). While the multi-selection has an entry, Escape and the `toggleGroup`
chord (`Alt+G`) work wherever focus or the pointer is; every other key follows
the engaged rule. While a pane drag is in flight no key does anything but
Escape, which cancels the drag. With two layouts on one page, one that has a
selection takes Escape from anywhere and calls `preventDefault`; where it hears
the key before the other (the order of their document listeners is not fixed),
the other leaves that Escape alone even where it is engaged, since it yields to
a key already taken. To give the engaged one its Escape, clear the set
first: dispatch `clear-multi-selection` on the first layout's handle (for
example when focus moves to the other layout), or bind that command to a
chord in `keyBindings` so a person can clear it without Escape.

Wherever it is, the layout leaves a key alone when a handler before it called
`preventDefault`, during a text composition (`isComposing`), in a text field
(`input`, `select`, `textarea`) or an editable element (`contenteditable`, on
the target or an ancestor), and on a divider. The renderer listens on
`document`, in the bubble phase: a handler of yours on the target or an
ancestor runs first, one on `window` runs after. The renderer calls
`preventDefault` on every key it uses. A target inside a shadow root is not
covered.

### Title-bar controls and collapse

The default tile's header carries maximize, the sizing modes (FLEX, H, W,
BOTH) and the acquire-space arrows (`paneTitleBarControls.sizing`,
`.acquireSpace`, both on by default), and, opt-in, collapse
(`paneTitleBarControls.collapse`; a pane inside a tab group has no collapse
button). A press on the sizing mode shown pressed unpins the pane. A collapsed
pane and a pinned neighbour keep both settings. An arrow that would do nothing
is drawn dimmed, with `aria-disabled`.

A custom `renderTile` reads the same answers from its render args:
`canToggleCollapse` and `canAcquireSpace` (one boolean per direction) say
whether a press would change anything, as `canRun` of the same command does
for that render. A container resize that changes them re-renders the pane, so
a custom header needs no observer of its own. `canToggleCollapse` is `false`
where an expand has no room for the pane; the default tile keeps that control
live, and a press says why (`onPaneShort`). A pane in a tab group does not
collapse; the answer there is the router's, as everywhere. Before the layout
is measured (the server render, the first client render) both are `true`
wherever the control is on (collapse: outside a tab group).

## Tab groups

`grouping.enable` (default on) lets a drag merge panes into a stacked group.
With it off nothing forms or breaks a group (no merge, eject, ungroup or
dragging a tab out), but an existing group's tabs still switch its panes
while `paneSwitching` is on.

| `grouping` field | Default | What it does |
|---|---|---|
| `enable` | `true` | Groups form and break: merge, eject, ungroup, a tab dragged out |
| `showGroupTabStrip` | `true` | The built-in tab strip over a group of two or more |
| `groupOnDrop` | `true` | A drop can form or join a group. With `false` no join place is offered: a pointer over another group's strip or a host drop element reads as over that pane, a tab still reorders inside its own strip, and a tab dragged out still leaves its group. No drop puts a pane in a group it was not in: a loose pane's swap over a group's member trades places with the whole group. A tab dragged out of its group cannot trade places with a pane outside it; over that pane's centre the swap is refused (rest layout in `snap` preview with the tab still detached, invalid custom cursor when enabled, no drop indicator or swap wash, no `onPaneShort`), and a release puts the tab back. Keyboard move mode and the `swap-panes` command are not drops and swap as before. Commands and the multi-selection still group. Ignored when `enable` is `false` |
| `swipeTabs` | `false` | A finger swiping along the built-in strip switches tabs: moving left goes to the next one. Past the first or last tab the swipe goes to the fold or the workspace. A finger then drags a tab or the group only once it is held (`touchDrag.longPressMs`) |

The built-in strip is the canonical chrome: with `grouping.showGroupTabStrip`
left at its default `true`, a group of two or more members paints a tab row
(`role="tablist"`) above the pane header. Tabs are content-width and
left-aligned inside a rounded rail — they never stretch to fill the row
(they shrink only when the rail overflows, min-width 56px, ellipsis, full
title in the `title` attribute). The active pill uses the quiet group tokens
by default; inactive tabs use `tabColor` at full opacity (hover uses
`tabHoverColor`). Arrow keys, Home, and End move the active member (the
same `group-tab-jump` path as a click). The right end ejects the active member
(`remove-from-group`, a sibling split) and ungroups. `groupTabStrip.showEject`
and `groupTabStrip.showUngroup` both default to `true`; set either to `false`
to hide that control.

When a group member is maximized and the pane strip is shown, the group row
is the nested tier: 4px shorter than the `height` token, indented ~18px,
`data-nested="true"` / `--hpt-tab-strip-nested: true`, a `└` tick in
`controlColor` before the rail, and the `nestedTabActive*` tokens on the
active pill. A standalone group strip is not nested.

`placement: "bottom"` draws that same row under the pane body. Either
placement subtracts the rendered strip height from the member content box so
the body does not clip. The strip sits in the group's own stacking context
(same layer as the pane header, not an overlay). The pill transition is
`none` under `prefers-reduced-motion`. `accent` is the keyboard
`:focus-visible` outline colour.

| `groupTabStrip` field | Default | What it does |
| --- | --- | --- |
| `placement` | `"top"` | `"top"` above the header, `"bottom"` under the body |
| `height` | `28` | Strip height in CSS pixels; subtracted from the content box |
| `showUngroup` | `true` | Ungroup control at the right end |
| `showEject` | `true` | Eject the active member at the right end |
| `theme` | dark row, quiet pill | CSS-value tokens (see below); omitted tokens keep the group default |
| `renderTabLabel` | tile title | `(member) => ReactNode`; `member` is `{ id, tileId, title, active }` |

Theme tokens (`TilingGroupTabStripTheme`, all optional CSS values):

| Token | Group default | Pane default | What it does |
| --- | --- | --- | --- |
| `background` | `rgba(0, 0, 0, 0.45)` | same | Strip row background |
| `borderColor` | `rgba(255, 255, 255, 0.1)` | same | Strip hairline bottom border |
| `tabColor` | `rgb(148, 163, 184)` | same | Inactive pill label |
| `tabHoverColor` | `rgb(226, 232, 240)` | same | Inactive pill label on hover |
| `tabActiveColor` | `rgb(255, 251, 235)` | `rgb(12, 13, 16)` | Active pill label (standalone) |
| `tabBackground` | `transparent` | same | Inactive pill background |
| `tabActiveBackground` | `rgba(255, 255, 255, 0.08)` | `rgb(252, 211, 77)` | Active pill background (standalone) |
| `accent` | `rgb(252, 211, 77)` | same | `:focus-visible` outline |
| `fontFamily` | `ui-monospace, SFMono-Regular, Menlo, monospace` | same | Pill label font |
| `fontSize` | `10px` | same | Pill label size |
| `letterSpacing` | `0.08em` | same | Pill label tracking |
| `radius` | `0px` | same | Pill corner radius; rail is `radius + 2` |
| `gap` | `2px` | same | Gap between pills in the rail |
| `paddingX` | `6px` | same | Strip row horizontal padding |
| `controlColor` | `rgb(168, 162, 158)` | same | Eject / ungroup / nest-tick |
| `controlHoverColor` | `rgb(254, 243, 199)` | same | Controls on hover |
| `railBackground` | `rgba(255, 255, 255, 0.02)` | same | Rounded rail fill |
| `railBorderColor` | `borderColor` | same | Rail 1px border; omitted follows `borderColor` |
| `nestedTabActiveBackground` | `rgba(255, 255, 255, 0.08)` | same | Active pill fill on the nested group tier |
| `nestedTabActiveColor` | `tabActiveColor` | same | Active pill label on the nested group tier |

They resolve like `dragChrome` (partial over the strip's default set —
`TILING_GROUP_TAB_STRIP_THEME_DEFAULTS` or
`TILING_PANE_TAB_STRIP_THEME_DEFAULTS`) and apply as inline styles plus
`--hpt-group-tab-*` custom properties on the strip (`hpt-tab-strip`; group
also `hpt-group-tab-strip`, pane also `hpt-pane-tab-strip`). The rail is
`.hpt-tab-strip-rail`.

A drop on a strip tab resolves `group-merge` and inserts the dragged leaf at
that tab's index (the hovered member shifts right). A drop on the strip past
the last tab appends. Host targets do not insert by index.

```tsx
interaction={{
  grouping: {
    showGroupTabStrip: true,
    groupTabStrip: {
      placement: "top",
      theme: { background: "#0c0d10", accent: "rgb(252, 211, 77)" },
    },
  },
}}
```

Hosts that still set `grouping.showGroupTabStrip: false` can paint their own
chips. Attach `args.groupDropTargetRef` to the element that should mean
"drop here to group with this pane" — a title bar, a chip row, or both (the
same callback may be attached to more than one element). That hit is the
secondary path: it resolves the same `group-merge` commit, but it always
appends.

A pointer over that element during a drag resolves `group-merge`. The target
is a loose leaf → a new group `{target, source}` with the source active. The
target is already a group → the source is appended and made active. The drag
source's own target is skipped, and so is a target whose group already
contains the source; those hits fall through to the pane body. The whole hit
is off when `grouping.enable` is false. It works with the built-in strip
shown or hidden.

While the pointer is over a group-merge target — the built-in strip, or a
host element (`fallbackReason: "host-group-drop-target"`) — the **target**
pane's `preview` is `{ mode: "group-merge", role: "drop-target-result-shadow",
… }`. Other panes, including the drag source, keep `preview: null` for that
intent. Hosts paint a merge ring from `preview.mode === "group-merge"`. Live
drag mode still suppresses the per-tile preview.

Precedence, highest first: the built-in strip, then the host element (it wins
over the centre swap and over any edge band the element covers), then
uncovered edge bands (`edge-insert`), then the pane centre (`swap`).

The element claims its own rect, and nothing else: pixels it does not cover
keep the body partition. One exception: an element that is a title bar ("What a
title bar is", under the held pane's look: it starts within 4 px of the pane's
top and spans at least 60 % of its width) declares the whole head row, full
width, from the pane's top to the element's bottom. A small corner grip claims
only its own square, so on a short pane the centre stays a swap. A title bar
that is tall as well as wide takes the full width for all its height, which cuts
into a side's edge band: the host declared that part of the pane a drop target.

```tsx
const { groupDropTargetRef } = args;
<header ref={groupDropTargetRef} onPointerDown={args.onHandlePointerDown}>
  {args.tile.title}
</header>
```

Take `groupDropTargetRef` out of the args first, as above: React's
`react-hooks/refs` lint rule reads a field named `…Ref` as a ref and then
reports every other field of the same object read during render.

### Multi-select grouping

With `paneSwitching.multiSelectGrouping` (default on) and `grouping.enable`,
panes go into a transient multi-selection. An entry is a loose pane or a whole
group; a group's member never enters it. On a member's args,
`isMultiSelected` and `onToggleMultiSelect` mean the member's group.

- Alt/Opt+click on a pane header selects a loose pane; on a group's tab strip
  or a member's header it selects the group.
- `multiSelectionCount` is the number of entries in the active workspace (`0`
  when none). Every pane reports the same count, so a host can show Cancel
  when it is `1`. Inactive retained panes report `0`.
- `multiSelectionAction` says what grouping the set would do:

| `multiSelectionAction` | The set | `group-multi-selection` |
|---|---|---|
| `{ kind: "group" }` | two or more loose panes | forms one group, the same tree as `group-leaves`; the host is the command's `host` if it is selected, else the focused pane if selected, else the first entry |
| `{ kind: "add-to-group" }` | one group and loose panes | appends the panes as tabs in selection order; the group's active tab stays, and focus on a pane that became a hidden tab moves to it; while a pane is maximized, focus stays on the maximized pane |
| `{ kind: "unavailable", reason: "several-groups" }` | two or more groups | changes nothing and keeps the set |
| `null` | fewer than two entries | changes nothing |

`onGroupMultiSelection(leafId)` dispatches `{ kind: "group-multi-selection",
host: leafId }`. The set is cleared only when the tree changed. Alt+G acts on
the set while it has an entry (with one entry it does nothing) and is
`toggle-group` when it is empty; `toggle-group` itself never reads the set.
`{ kind: "clear-multi-selection" }` empties the set; Escape and
`onClearMultiSelection()` dispatch it. It changes no layout and adds no undo
step, and `canRun` of it is true exactly when the set has an entry. Escape
clears the set ahead of your `keyBindings`; bind the command to another chord
for a key of your own. While the set has an entry, Escape and Alt+G work from
anywhere on the page (see [Keyboard](#keyboard)).

The handle reads the set as `multiSelection()`: `{ entries, action }`, the same
object until the set or its action changes. A change tells `subscribe` once and
changes `version`. The set is not saved with the layout and calls no
`onLayoutChange`, so it adds no step to a host's undo.
`canRun({ kind: "group-multi-selection" })` is true exactly when the action is
`"group"` or `"add-to-group"`.

The built-in chrome draws no selection control. A host draws its own with
`TilingPaneAction`:

```tsx
function SelectionControls({ args }: { args: TilingRenderTileProps }) {
  if (!args.isMultiSelectGroupingEnabled) return null;
  const action = args.multiSelectionAction;
  const ready = action?.kind === "group" || action?.kind === "add-to-group";
  return (
    <>
      <TilingPaneAction aria-pressed={args.isMultiSelected} onClick={() => args.onToggleMultiSelect()}>
        {args.isMultiSelected ? "Selected" : "Select"}
      </TilingPaneAction>
      {args.isMultiSelected && ready ? (
        <TilingPaneAction onClick={() => args.onGroupMultiSelection(args.leafId)}>
          {action.kind === "group" ? "Group" : "Add to group"}
        </TilingPaneAction>
      ) : null}
      {args.isMultiSelected && action?.kind === "unavailable" ? (
        <span title="Select one group at most">Several groups</span>
      ) : null}
    </>
  );
}
```

## Maximize

Maximize is a non-destructive render mode: the focused pane fills the tiling
viewport and siblings are hidden; the layout tree is not rewritten. Restore
with a second maximize, `Escape`, or the header control.

The maximized pane is drawn from its own place: each split, master-stack and
group above it gives it the whole box and hides the rest with `display: none`.
No pane moves on a maximize or a restore, the maximized one included, so its
state, scroll offsets, focus and iframes are kept whether or not the browser
has `moveBefore` (measured in Chromium, with it and with it taken away). Its
pins and content sizing don't apply while it is maximized: it covers the whole
viewport, as before, and they apply again on restore. In slot mode
(`paneIdentity: "slot"`) the maximized pane keeps its instance too; the panes
it covers aren't drawn, and mount again on restore.

**Glide or snap.** The renderer's own tab strip shown or hidden with a maximize
or a restore (`showTabStrip: "maximized"`) glides: each pane starts from where
it is on screen. A resize the host makes, where the renderer's box changes size
(a strip of the host's own shown outside it included), snaps.

**Dragging while maximized.** Lifting the maximized pane, or a tab of its
group, restores the maximize, so the drag is drawn over the whole tree and you
see where it can go. The lift
reports `onMaximizedLeafChange(null, "input")`; after a drop the tree stays
restored. A cancel (Escape, a release over the pane's own place) changes
nothing: the same pane is maximized again, reported with `"input"`.

The rule behind it: a lift belongs to the drag, a maximize to its workspace.
While a pane is held over a workspace, that workspace's whole layout is drawn,
so a pane carried into a maximized workspace by a spring-loaded tab shows it
open from the first frame (nothing is reported as it arrives). A drag changes
a maximize only where it leaves a pane: a workspace in which the pane is
dropped on a tile, or which a spring-loaded tab carries it into and where it is
left, has no maximize afterwards. A drop on a workspace's tab (no spring load)
moves the pane there and keeps that workspace's maximize, as before. Every
other workspace keeps the maximize it had, where that pane is still there and
no newer maximize replaced it: a workspace the pane only passed through, the
one the drag began in while its maximized pane stays there, the destination of
a carry the host puts back, and one whose held pane the host claims. No pane is
drawn maximized while a pane is held; a maximize made meanwhile is drawn once
the drag ends. One case is left as it is: a maximize made while the pane is
held, and then a drop in that workspace, places the dropped pane under that
maximize, hidden until it is restored. A workspace that folds at the current
size takes a drop on its panes drawn open (see "Dragging in a folded layout"
under Phones).

**Controlled focus and maximize.** Pass `focusedLeafId` / `maximizedLeafId`
with their change callbacks to hold them yourself; `null` is a value ("nothing
focused", "nothing maximized"). When a value can no longer be drawn, because
its pane left the layout (a focus must name a pane on screen, a maximize any
leaf of the tree), the renderer draws none for it and reports a replacement
once, before paint: the first pane in reading order for focus, `null` for
maximize. Apply it and you see what an uncontrolled renderer shows; there is
no need to repair the values in an effect. The report comes once per stale id
and workspace, and again after a remount. An uncontrolled renderer holds no
pane at mount, so it reports its first focus the same way, with the reason
`"stale"`; a controlled `focusedLeafId={null}` is never reported.

In set mode a workspace comes back as you left it. The renderer remembers what
each workspace last drew (its focused pane and its maximized pane, or none),
for controlled hosts too. When you switch, a value you carried in from the last
workspace is replaced by what the new one remembers, reported once before paint;
a value you set in the same render as the switch is yours and is kept. A held
`focusedLeafId={null}` stays `null` unless the workspace remembers a pane, and
a maximize is never carried into a workspace that was not drawn maximized. The
change callbacks say why they fire: `"input"` (a press, a key, a command),
`"stale"` or `"switch"`, so you can tell a user's action from the renderer's
request, and decline the latter. Nothing animates between the switch and the
first painted frame, so the restored layout is the first one shown. The memory
lasts while the renderer is mounted; to keep it across reloads, store the
values from the callbacks and `onWorkspaceSwitch` yourself.

`maximize.keepGroupTabStrip` (default `true`) keeps the group's tab strip
when the maximized leaf is a group member. The group is drawn over the
viewport, in its own place, showing the maximized leaf: its `activeMemberId`
is overridden at render time (no `onLayoutChange`). The strip height is subtracted from
the maximized member. When the pane strip is also shown, that group row is
the nested tier (see Tab groups). `grouping.showGroupTabStrip: false` still
hides the strip. Set `keepGroupTabStrip: false` to fill the viewport with
the leaf alone (the previous grouped-maximize look).

`maximize.titleBarDoubleClick` (default `false`): a double-click or a double tap
on a title bar maximizes the pane, and another restores it, as the title bar's
button and `Alt+Enter` do. Single clicks and taps aren't delayed. A custom tile
needs nothing but `onHandlePointerDown`; where no touch picks the pane up, set
`touch-action: manipulation` on the handle while the tile's
`isTitleBarDoubleClickEnabled` is true (`TilingDragHandle` does it), or a phone
takes the double tap for a zoom.

```tsx
interaction={{
  maximize: { enable: true, keepGroupTabStrip: true, titleBarDoubleClick: true },
}}
```

## Phones

**Folding.** With `config.fold` (off by default), the layout keeps open the
most panes it can give `fold.minPanePx` (a number, or `{ width, height }`). A
split that must fold keeps the side you focused open, and the other side
becomes a spine `fold.spineSizePx` thick (30 by default) on its edge, which a
tap, the arrow keys or a swipe opens (a trackpad's swipe needs
`interaction.folds.wheelSwipe`). Folds are never written
into the layout you store.

**Size to the visible screen.** Give the renderer's box `height: 100dvh`,
with `height: 100vh` before it for browsers without dynamic viewport units.
On a phone `100vh` is the height with the browser's toolbars hidden, so the
bottom of the layout sits under them and the page scrolls.

**The first paint of a server render.** A server can't measure the screen,
so without help a folding layout (`config.fold`) renders unfolded and folds
once the page hydrates; until then a phone shows the desktop columns squeezed
to its width. Pass `assumedSize`, the size the
panes' area most likely has, such as `{ width: 390, height: 800 }` on a page
served to phones: the server and the hydration render lay the panes out at it,
so the first paint is already folded, and the measured size replaces it at
once. Phones a little wider, narrower or shorter usually fold the same panes,
and then only the open pane's width and the spines' lengths change, which
moves nothing else on the page. It is read when the renderer mounts, and
a side of 1 px or less counts as no size. A `layoutMode: "master"` layout,
which is drawn without a size until measured, is drawn at the assumed size
instead, so it moves where the measured size differs. A layout that doesn't
place every host tile is completed at the assumed size first, then at the
measured one.

**Dragging in a folded layout.** The drag hit-tests the layout as it is
drawn, folds included, so a pane drops where the pointer is over it on screen
and lands where the preview showed. A spine takes no drop: over a rail nothing
is offered and the held pane keeps its look. A mouse or a pen picks up any
pane drawn open. A finger does when it holds the title bar still for
`interaction.touchDrag.longPressMs` (220 ms); a sideways swipe there before
that still turns the fold. A pane held over a spine opens that spine's pane
(`fold.springLoad`), which is how a pane moves to a place that isn't on screen.
`touchDrag: { enable: false }` stops a finger from picking panes up; while the
layout folds the title bar is then free for swipes and scrolling, and where
nothing folds the title bar of a pane that can be moved still takes no scroll.
Keyboard
moves stay off while the layout folds. A
pane carried in on a spring-loaded tab can be dropped on any pane drawn open,
and while it is held the workspace keeps the sides it showed before; at the
drop, or when the carry is cancelled, the layout folds once around it, with
the carried pane open. Which side of a fold opens follows the panes you
focused last, and a drop sets it to what the preview showed. A custom tile's
`isTouchRearrangeEnabled` says whether a touch can pick it up: set
`touch-action: pinch-zoom` on a handle only while it is true
(`TilingDragHandle` does it for you), or the browser takes the held finger for
a scroll. `none` works too, but then two fingers on the handle don't zoom the
page.

**Many panes on one rail.** By default (`fold.spineSegments: "shrink"`) a
rail's segments share its length, however short each gets. With
`spineSegments: "scroll"` no segment is shorter than `spineSegmentMinPx`
(44 by default) and a rail whose segments then run past its box scrolls along
its edge, natively. The drag reads the rail where it is scrolled to. When the
rail's content changes (a fold opens, a pane is added or removed), the browser
keeps the scroll offset where the new content still reaches it and clamps it
to the new end where it does not; content that fits again resets it to 0, and
it is not restored when the content grows again.

**Opening a fold during a drag.** Hold a dragged pane on another pane's spine
for `fold.springLoad.dwellMs` (500 ms by default) and that pane opens, as a
click on the spine would, for the rest of the drag unless a later open folds
it again. Until the pointer leaves that spine, no drop is offered: a release
there places nothing, and Escape puts the pane back. A drop then lands with
the held pane first and the opened pane second. Under
`spineSegments: "scroll"`, while a pane is held with the pointer within 24 px
of either end of a rail (a quarter of the rail at most), the rail scrolls,
faster the nearer the end, up to 800 px a second. `fold.springLoad` is on by
default; `{ dwellMs }` sets the wait, and `false` or `null` turns both off.

A pane drawn folded is not a drop target: a drag cannot be dropped on it or
beside it until that pane is drawn open; with the option off, such a pane is
reached only where the layout as drawn shows it open. A drag starts with the
pane held at its original position, so a release before the pointer reaches
another place puts the pane back; a fold opened on the way stays open.

**Overscroll.** A pane's vertical overscroll never reaches a page that has
nothing to scroll. Scrolling past the end of a pane's body chains to the next
scroll container up; where nothing above the renderer can scroll, that chain
could only bounce the page or pull to refresh. So, when a gesture starts
(`pointerover`, `touchstart`), the renderer root gets
`overscroll-behavior-y: contain` if no scroll container above it can scroll,
and nothing otherwise: on a long page, or under a scrolling `<main>` of
yours, a pane's overscroll still scrolls it. What stays yours:

- your own `overscroll-behavior-y` on the root wins, and nothing is written
  over it;
- the document's own `overscroll-behavior` (a page-wide
  `html { overscroll-behavior: none }`, say) applies as before;
- `overscroll-behavior-x` is untouched (the back gesture), apart from the
  `contain` of a workspace swipe and of `folds.wheelSwipe`;
- inside a frame nothing is contained: the parent page owns pull-to-refresh.

The rule needs the root to be a scroll container: a theme's `root.container`
keeps `overflow: hidden` (every built-in theme does), not `overflow: clip`.

## Pane switching

`paneSwitching.showTabStrip` governs the top-level pane strip (every outer
pane, a group as one tab). `true` (default) always paints it; `false` hides
it; `"maximized"` paints it only while a pane is maximized. Cycle / jump
shortcuts work regardless.

**Pane numbers.** A pane number counts slots, in reading order. A group
counts once. A number does not change with the window's size, with a fold, or
with a maximize. A slot's pane is its shown member: the maximized member when
the maximize is in that slot, otherwise the group's shown tab. The tab strip
(`TilingPaneTab.ordinal`), the switcher cards, `paneOrdinal`, `Alt+1..9`,
`Alt+]` / `Alt+[`, `focus-jump` and `focus-cycle` all use this one number. A
group's hidden members have no number: reach them by id (`focus-pane`,
`maximize`) or through the group's own tabs. Numbers are positions, not names:
after a layout edit, the same number can stand for another pane.

A tab click, a switcher card click and the switcher's commit dispatch
`focus-jump` with the number shown: they focus the pane and, while a pane is
maximized, maximize it. A press on the pane already on screen changes nothing
and reports nothing.

To number your own buttons, read the same list the renderer uses:

```tsx
import { readNumberedPaneIds, resolveJumpedPaneId } from "@n-uf/hypr-tiling";

const panes = readNumberedPaneIds(layout, maximizedLeafId); // index + 1 = pane number
const second = resolveJumpedPaneId(layout, maximizedLeafId, 2); // null: no pane 2
```

`queryTilingLayout(layout).leafIds` is not the numbering: it reads the layout
alone, so a group gives its shown tab even while another of its members is
maximized.

`paneSwitching.tabStrip` themes that strip with the same tokens as
`grouping.groupTabStrip` (`TilingGroupTabStripTheme`, `--hpt-group-tab-*`),
resolved over `TILING_PANE_TAB_STRIP_THEME_DEFAULTS` (solid active pill).
The strip root is `hpt-tab-strip hpt-pane-tab-strip`. Tabs are content-width
in a rail; they never stretch.

| `tabStrip` field | Default | What it does |
| --- | --- | --- |
| `placement` | `"top"` | `"top"` above the viewport, `"bottom"` after it |
| `height` | group-strip height (`28`) | Strip height in CSS pixels |
| `theme` | pane-strip solid pill | Same CSS-value tokens as `groupTabStrip.theme`; omitted tokens keep the pane defaults |
| `renderTabLabel` | tile title | `(tab) => ReactNode`; `tab` is `{ leafId, tileId, title, active, maximized, ordinal, groupId, memberCount }` |

The lab chrome (wordmark, theme picker, accent picker, content toggle)
renders only when `showTabStrip === true` and those lab hooks are passed
(`onThemeChange` / `onTileAccentChange` / `showContentToggle`).
`"maximized"` is the lean strip only.

```tsx
interaction={{
  paneSwitching: {
    showTabStrip: "maximized",
    tabStrip: {
      placement: "top",
      theme: { background: "#0c0d10", accent: "rgb(252, 211, 77)" },
    },
  },
}}
```

## Features

- **Drag/drop rearrange** — Hyprland-style live drag; the move commits on
  release, resolving to swap, edge-insert, or group-merge (built-in strip,
  or a host `groupDropTargetRef` when the strip is hidden). Keyboard move
  mode and the move commands commit by the same rule and are refused where a
  drag would be.
- **Resizable split dividers** — drag dividers, or pin a pane to a measured pixel
  extent (static) versus ratio-distributed (flexible).
- **Group / stack tabs** — collapse several leaves into one slot as a stacked
  group with a tab strip; only the active member is shown, and with stable
  pane identity (`paneIdentity`, the default on a client mount) a member shown
  once stays mounted while hidden (`isHidden`).
- **Master/stack layout** — a split with `layoutMode: "master"` draws a master
  area and a stack; `masterCount`, `masterOrientation`, the `set-layout-mode`
  family of commands and `Alt+L` change it.
- **Maximize** — promote any pane to fill the viewport and restore it back.
- **Pane title-bar controls** — the default tile's maximize, sizing mode
  (flexible, static height, width or both) and acquire-space arrows
  (`paneTitleBarControls.sizing`, `.acquireSpace`).
- **Folding** — with `config.fold`, panes that can't get their floor
  (`fold.minPanePx`) fold to strips beside the open ones; a tap, the arrows
  or a swipe opens one. See Phones above.
- **Open a fold mid-drag** — holding a dragged pane on a pane's spine for
  half a second opens that pane (`fold.springLoad`, on by default; `false`
  turns it off); under `fold.spineSegments: "scroll"` a rail scrolls while the
  pointer of a held pane is near either end. A pane drawn folded is not a drop
  target: a drag cannot be dropped on it or beside it until that pane is drawn
  open.
- **Keyboard-driven focus** — directional focus, a pane switcher
  (cycle / jump / overlay), keyboard move-mode, and master/group commands behind
  a remappable keymap.
- **Command handle** — `dispatch` runs typed commands; `canRun(command)` says
  whether one would change anything now; `subscribe` and `version` say when to
  ask again.
- **Theming engine** — three built-in themes (`neon-terminal`, `clean-flat`,
  `mosaic`), eight accent hues, a themeable drag state (`dragChrome`),
  `overlayPortalContainer` for a theme-scoped drag cursor, `tilingStyleVariables`
  for the colours the library draws on its own, and live theme switching with
  no remount.
- **Titlebar-only pane collapse** — opt-in `paneTitleBarControls.collapse`
  pins a pane to its chrome extent; `resizeFloor` defaults to `"chrome"`;
  `onPaneCollapsedChange` / `minBBoxPx` travel with the leaf.
- **Workspaces** — several layout trees over one tile pool
  (`TilingWorkspaceSet`): set ops, `useTilingWorkspaceSetController`,
  `useTilingWorkspaceTabs` + native tab drop, `WORKSPACE_KEY_BINDINGS`,
  swipe / slide-fade transition / spring-load, `TilingWorkspacePageStage` and
  `TilingLinearView` for a page of your own, `createPersistedTilingWorkspaceSet`
  to save the set. See Workspaces above.
- **Held drag** — the real pane is lifted and held under the pointer, drawn
  inside the tiling viewport; a drop indicator at the exact landing rect or
  snap-to-slot (`dragPreview`, `dragPreviewMakesRoom`). The pane's own place
  is a drop target for the whole drag: whenever the pointer is over it, at
  the lift or coming back after leaving, that place is open, the other panes
  are where they were, and a release there puts the layout back. A page
  scroll or a window resize that only moves the viewport keeps that place. A
  new `layout` object with the same tree (equal node for node), at the same
  viewport size and with equal `config` values, changes nothing in the drag.
  Another tree, size or `config` rebuilds the drag's places on it: what the
  drag held starts afresh and the preview is read again at once, so a release
  gives what is shown. `onDragActiveChange` and the `isDragActive` render arg
  say when a drag is in flight. For the whole drag the held pane folds to its
  title bar, shrinks to a thumbnail or (with the drop indicator) fades, so it
  never hides what it is over, and lands from that look (`heldLook`, per tile
  too).
- **External drop** — host-reported `externalDragHover`, and `onExternalDrop`
  claim-before-settle.
  In set mode a `kind: "workspace-tab"` hover is an engine-owned drop target.
- **Stable pane identity** — host pane content survives drag → drop → settle
  and every other tree edit without remounting, scroll offsets and keyboard
  focus included; an iframe in a pane is kept too on the renderer's moves where
  the browser has `moveBefore` (Chrome, Edge, Firefox; not Safari or iOS). A pane hidden by a maximize, a
  tab or a fold stays mounted in its place (`isHidden`), with nothing reloaded
  (`paneIdentity`).
- **Persisted layout adapter** — `createPersistedTilingLayout` saves the tree
  (localStorage by default) and heals it through `assertLayoutIntegrity` /
  `repairLayout`. `createPersistedTilingWorkspaceSet` does the same for a whole
  workspace set.
- **Self-healing drag recovery** — a frame-deadline backstop, an idle watchdog,
  transient-style teardown, and a `visibilitychange` reconcile so a drag never
  strands the tree mid-transition. A drag held still with the button down stays
  a drag: the idle watchdog (`dragRecovery.maxDraggingIdleMs`, 5100 ms by
  default) ends only a drag whose pointer is no longer captured.

## Use cases

Any screen with several panes the user rearranges:

- **Dashboards** — metrics panes that share one screen.
- **IDE-like tools** — editor, preview, and terminal, rearranged live.
- **Trading consoles** — dense, keyboard-driven panels in one viewport.
- **Content sites** — SEO tiles — this homepage is one.

## Roadmap

These are **planned** directions, not shipped. React + DOM only today.

- **Framework-agnostic core** — a dependency-free vanilla TypeScript core so the
  tiling engine runs without any framework: the layout tree, the drag/FLIP state
  machine, and the self-healing recovery logic decoupled from React, ready to
  drive any view layer.
- **First-class adapters for every major framework** — React ships today;
  planned official adapters for Vue, Svelte, Solid, Angular, and standard Web
  Components, each a thin binding over the same vanilla core so behavior stays
  identical across frameworks.
- **Canvas rendering backend** — an optional canvas / GPU-accelerated render path
  for very high pane counts and animation-heavy scenes where DOM reflow is the
  bottleneck; the semantic DOM path stays the default and canvas is opt-in for
  density.
- **Rust + WebAssembly core** — porting the hot layout, drag, and geometry math
  to a Rust → WebAssembly core for deterministic, high-frame-rate behavior,
  unlocking more window-manager-like UX: snap zones,
  persistent session layouts, fully keyboard-driven tiling, and
  per-monitor-style multi-viewport arrangements.

## Contributing

hypr-tiling is built in the open and welcomes collaboration — framework
adapters, rendering backends, bug reports, and ideas from the roadmap above are
all welcome. To get involved, email
[metelin@gmail.com](mailto:metelin@gmail.com).

## Links

- Homepage: <https://hypr-tiling.n-uf.com>
- Repository: <https://github.com/n-uf/hypr-tiling>
- Issues: <https://github.com/n-uf/hypr-tiling/issues>

## License

Source-available under
[PolyForm Perimeter 1.0.1](https://polyformproject.org/licenses/perimeter/1.0.1)
— business use allowed, but no competing product built from this software.
