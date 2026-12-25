# Changelog

All notable changes to `@n-uf/hypr-tiling` are documented here.

This package uses calendar-aligned versioning (`YY.M.R`), which cannot signal a
SemVer "major" bump. The library is in active development, and any release may
include breaking changes. Read the per-release notes below before upgrading —
the version number alone does not flag them.

## 26.12.16 — 2026-12-25

Breaking cleanup release. `@n-uf/hypr-tiling` now ships ESM-only (`"type": "module"`, zero `.cjs` output), drops all deprecated root (`.`) re-exports in favor of the focused subpath entries (`./engine`, `./workspaces`, `./themes`), and removes three deprecated legacy symbols (`TilingTileMinBBoxSource`, `TILING_WORKSPACES_MAX`, `TilingDropActionSplitContainerInsert`).

### Breaking: ESM-only package (`"type": "module"`)

- **Changed: `@n-uf/hypr-tiling` is now ESM-only.** `package.json` declares `"type": "module"`, removes `"main"`, and removes all `"require"` branches from `"exports"` (every JS subpath exposes `types` + `import` only). The build no longer emits `dist/*.cjs` files.
- **Migration:** use ESM `import` (or dynamic `import()` from CommonJS, or Node 22.12+ / bundlers that resolve ESM exports). React-free entries (`./engine`, `./dom`, `./themes`) continue to emit standalone ESM bundles with zero `"use client"` directive and zero React imports; React entries (`.`, `./devtools`, `./workspaces`) keep `"use client"`.

### Breaking: dropped deprecated root (`.`) re-exports

All 21 deprecated re-export blocks on `@n-uf/hypr-tiling` have been removed. Every removed symbol remains exported from its canonical subpath:

- **Import from `@n-uf/hypr-tiling/themes`:**
  - Accent palette: `DEFAULT_TILE_ACCENT`, `TILING_TILE_ACCENTS`, `TILING_TILE_ACCENT_SWATCHES`, `TILING_ACCENT_HUES`, `TilingAccentHue`.
  - Built-in themes & pure resolvers: `DEFAULT_TILING_THEME_ID`, `TILING_THEMES`, `TILING_THEME_REGISTRY`, `resolveDragChrome`, `resolveTilingTheme`, `resolveWorkspaceTransition`.
  - Tab-strip theme defaults: `TILING_PANE_TAB_STRIP_THEME_DEFAULTS`.
  - (`TilingTheme`, `TilingThemeId`, and the `TilingTheme*Tokens` interfaces remain exported as types on `.` for `TilingThemeProvider`, `useTilingTheme`, and `TilingRendererProps` signatures, and are also exported from `./themes`.)
- **Import from `@n-uf/hypr-tiling/engine`:**
  - Start-ratio fitting: `fitLayoutToContent`, `measureLayoutLeastExtent`, `TilingFitLayoutOptions`.
  - Pure workspace-set operations & types: `TILING_DEFAULT_WORKSPACE_PLACEMENT`, `TILING_MAIN_WORKSPACE_ID`, `TILING_MAIN_WORKSPACE_NAME`, `TILING_WORKSPACE_NAME_MAX_CHARS`, `activeWorkspace`, `createWorkspace`, `cycleWorkspace`, `deleteWorkspace`, `findWorkspaceById`, `hideFromWorkspace`, `moveGroupToWorkspace`, `moveLeafToWorkspace`, `normalizeWorkspaceName`, `parseWorkspaceSet`, `queryWorkspaceSet`, `renameWorkspace`, `repairWorkspaceSet`, `resetWorkspaceLayout`, `resetWorkspaceSet`, `setWorkspaceLayout`, `showInWorkspace`, `switchWorkspace`, `workspaceSetEquals`, `workspaceSetIssues`, `workspaceSetOfLayout`, `CreateWorkspaceInput`, `RepairWorkspaceSetOptions`, `TilingDeleteWorkspaceResult`, `TilingWorkspaceSetGeometry`, `TilingWorkspaceSetQuery`, `TilingWorkspaceSetRepairDetail`, `TilingWorkspaceSetRepairReason`, `TilingWorkspaceSetRepairResult`, `WorkspaceSetIntegrityOptions`.
  - Tile-keyed workspace-set operations: `hideTileFromWorkspace`, `moveTileToWorkspace`, `removeTile`, `revealTile`, `showTileInWorkspace`, `MoveTileToWorkspaceOptions`, `TilingHideTileResult`, `TilingRevealTileChanged`, `TilingRevealTileResult`.
  - Pure workspace-set controller helpers: `adoptIncomingWorkspaceTrees`, `classifyIncomingWorkspaceSet`, `diffWorkspaceTreeLayouts`, `foldPendingTrees`, `viewedWorkspaceSet`, `workspaceSetLayoutMap`, `workspaceSetsAlign`, `AdoptIncomingWorkspaceTreesInput`, `AdoptIncomingWorkspaceTreesResult`, `IncomingWorkspaceSetKind`, `TilingWorkspaceTreeDiff`, `TilingWorkspaceTreeMap`.
  - Persistence & layout equivalence: `createPersistedTilingLayout`, `CreatePersistedTilingLayoutOptions`, `PersistedTilingLayout`, `PersistedTilingLayoutErrorOperation`, `PersistedTilingLayoutLoad`, `PersistedTilingLayoutOmitDefaultOptions`, `PersistedTilingLayoutStatus`, `TilingLayoutContainerSize`, `TilingLayoutHealMode`, `TilingLayoutStorage`, `layoutsEquivalent`, `TilingLayoutEquivalenceOptions`, `createPersistedTilingWorkspaceSet`, `CreatePersistedTilingWorkspaceSetOptions`, `PersistedTilingWorkspaceSet`, `PersistedTilingWorkspaceSetGeometry`, `PersistedTilingWorkspaceSetLoad`, `PersistedTilingWorkspaceSetStatus`.
  - Workspace commands & key bindings: `isWorkspaceNavigationCommand`, `WORKSPACE_KEY_BINDINGS`.
  - (`TilingWorkspace`, `TilingWorkspaceId`, `TilingWorkspaceSet`, `TilingWorkspaceSetIssue`, `TilingWorkspaceSetIssueKind` remain exported as types on `.` for `TilingRendererProps` signatures, and are also exported from `./engine`.)
- **Import from `@n-uf/hypr-tiling/workspaces` (pure helpers also on `@n-uf/hypr-tiling/engine`):**
  - Workspace tab strip & hook: `TilingWorkspaceTabs`, `useTilingWorkspaceTabs`, `TilingWorkspacePanelElementProps`, `TilingWorkspaceTab`, `TilingWorkspaceTabElementProps`, `TilingWorkspaceTablistElementProps`, `TilingWorkspaceTabsProps`, `UseTilingWorkspaceTabsOptions`, `UseTilingWorkspaceTabsResult`.
  - Workspace-set controller hook: `useTilingWorkspaceSetController`, `TilingWorkspaceSetCommitReason`, `TilingWorkspaceSetController`, `TilingWorkspaceSetControllerOptions`.
  - Workspace page & linear view: `TilingLinearView`, `TilingWorkspacePageStage`, `TilingLinearViewProps`, `TilingLinearViewSection`, `TilingWorkspacePageStageProps`.
  - Workspace transition stage & hook: `WorkspaceTransitionStage`, `useWorkspaceTransition`, `TilingWorkspaceTransitionCard`, `UseWorkspaceTransitionOptions`, `UseWorkspaceTransitionResult`, `WorkspaceTransitionPhase`, `WorkspaceTransitionSettleKind`, `WorkspaceTransitionStageProps`.
  - Workspace swipe hooks & scope: `TILING_KEEP_SWIPE_ATTRIBUTE`, `TilingWorkspaceSwipeScope`, `useTilingWorkspaceSwipe`, `useWorkspaceSwipe`, `TilingWorkspaceSwipeFrame`, `TilingWorkspaceSwipeOptions`.
  - Pure tab, transition, swipe, and spring-load helpers & defaults (exported from both `./workspaces` and `./engine`): `clientRectContains`, `resolveWorkspaceTabHover`, `resolveWorkspaceTabKey`, `TilingClientRect`, `TilingWorkspaceTabKeyAction`, `TilingWorkspaceTabTarget`, `TilingWorkspaceTabsOrientation`, `DEFAULT_WORKSPACE_TRANSITION_CONFIG`, `DEFAULT_WORKSPACE_TRANSITION_DURATION_MS`, `DEFAULT_WORKSPACE_TRANSITION_EASING`, `clampUnitProgress`, `resolveTransitionMode`, `sampleTransitionEase`, `transitionTransform`, `unitProgressFromSigned`, `ResolveTransitionModeFlags`, `TilingWorkspaceTransitionConfig`, `TilingWorkspaceTransitionDirection`, `TilingWorkspaceTransitionLayerStyle`, `TilingWorkspaceTransitionTransform`, `TILING_SWIPE_DEFAULTS`, `TilingWorkspaceSwipePhase`, `TilingWorkspaceSwipeSnapshot`, `TilingWorkspaceSwipeTarget`, `TILING_SPRING_LOAD_DEFAULTS`.
  - (`TilingSwipeConfig`, `TilingSwipeModifier`, `TilingSpringLoadCapability`, `TilingSpringLoadConfig`, `TilingWorkspaceTransitionMode` remain exported as types on `.` for `TilingRendererProps` signatures.)

### Breaking: removed deprecated legacy symbols

- **Removed: `TilingTileMinBBoxSource`** (from `.` and `./engine`). Use `TilingTileSizingSource`.
- **Removed: `TILING_WORKSPACES_MAX`** (from `.` and `./engine`). Workspace sets are unlimited; pass `maxWorkspaces` on `useTilingWorkspaceSetController` (default `12`) when you want a tab-strip cap.
- **Removed: `TilingDropActionSplitContainerInsert`** and the `"split-container-insert"` member of `TilingDropAction` (from `.`, `./engine`, and `./dom`). No drop produced it; drop any dead branch matching `"split-container-insert"`.

### Fixed

- **Fixed: two edge cases of the style layers from `26.12.15`.** In a shadow root whose host `<style>` or `<link>` sits inside a wrapper element, `@layer base` is now declared ahead of that wrapper; before, only sheets right inside the root were seen, and the built-in styles outranked the host's layers. And when a page swap replaces the head with one that names `base` itself, a sheet mounted after it no longer counts on the `<style data-hpt-style-layers="base">` that went with the old head, which could leave that element on the page after its last user.

## 26.12.15 — 2026-12-25

A patch on `26.12.14`: the built-in styles no longer outrank a host's own cascade layers. No API, peer or bundling changes.

- **Fixed: a host that layers its CSS without a layer named `base` wins over the built-in styles again.** The library's sheets go in after the host's, so in such a host their `@layer base` was declared last and beat every layer of the host's: a theme's classes lost their spine paint, and `overflow: visible` on the root, the viewport or a pane was clipped. `mountStyle` (and so the renderer, `mountTiling` and `mountHyprTilingStyles`) now declares such a layer ahead of the host's first sheet with a one-line `<style data-hpt-style-layers="base">`, in the document or the shadow root, and takes it out with the last sheet that uses it.
- **Unchanged where the host names `base` itself** (Tailwind 4, or Tailwind 3 set up as the README says): the host's order stands, nothing is added, and the built-in rules still come after its reset.
- **Tailwind 3 from another origin:** the library can't read a style sheet that a CDN serves without CORS, and takes it for one that doesn't name `base`. If yours holds `@layer reset, base;`, put that line in an inline `<style>` ahead of it too. Tailwind 4 needs nothing.

## 26.12.14 — 2026-12-25

Zero runtime dependencies, required peer dependencies `@n-uf/motion >=26.12.22` and `@n-uf/placement >=26.12.22`, and React 18.2+ and 19 support (`react` and `react-dom` remain optional peers). Built-in themes now ship zero-dependency CSS (plus a static `@n-uf/hypr-tiling/styles.css` export), declarative `fitToContent` and `reset-layout` work in the renderer, the headless controller and plain-DOM `mountTiling` ship on `./engine` and `./dom`, extensible `SpaceDriver` workspaces (`bspSpaceDriver`, `stripSpaceDriver`, `workspaceSetOps`) land on `./engine` with the 12-workspace cap removed from the engine and parser, and focused additive subpath entries (`./dom`, `./workspaces`, `./themes`, `./styles.css`) join the stabilized `./engine` surface with zero breaking changes to existing `.`, `./engine`, or `./devtools` imports.

### Package, peers, and React 18 compatibility

- **Changed: zero runtime `dependencies`; `@n-uf/motion` and `@n-uf/placement` (`>=26.12.22`) are required peers, and `react` / `react-dom` (`^18.2.0 || ^19.0.0`) are optional peers.** Applications hold a single copy of each peer, and projects that import only `./engine`, `./dom`, or `./themes` install without React.
- **Changed: full React 18.2+ and React 19 support.** Style mounting, `inert` attributes, and ref callbacks work cleanly under React 18.3+ StrictMode and server rendering without console errors or React 19-only APIs.
- **Changed: `TilingDragHandle` is now wrapped in `React.forwardRef`.** Passing `ref` to `<TilingDragHandle>` forwards to the handle `<div>` cleanly on both React 18 and React 19 without warnings.

### Built-in CSS themes and `@n-uf/hypr-tiling/styles.css`

- **Added: built-in zero-dependency CSS for the default themes (`neon-terminal`, `clean-flat`, `mosaic`).** The renderer injects ref-counted `<style data-hpt-style-id="…">` sheets automatically (including Shadow DOM roots and inline SSR styles), placed in `@layer base` with `:where()` selectors so host CSS and Tailwind utilities override them without scanning package source.
- **Added: `@n-uf/hypr-tiling/styles.css` export** (with `"sideEffects": ["*.css"]` in `package.json`) so hosts using `injectStyles={false}` (for example under strict CSP) can import the stylesheet directly via `import "@n-uf/hypr-tiling/styles.css"`.
- **Added: `TilingTheme.vars?` and `TilingTheme.join?`** for overriding `--hpt-*` CSS custom properties inline on the renderer root and supplying a custom class joiner (such as `twMerge`), plus `injectStyles?: boolean` on `TilingRenderer`, `TilingLinearView`, and `TilingWorkspacePageStage`.

### Declarative `fitToContent`, `reset-layout`, and content-size observation

- **Added: declarative `fitToContent`, `axes?`, `defaultLayout`, and `reset-layout` in the renderer.** The `fit-to-content` and `reset-layout` commands run through the command router (`TilingCommandHandle.dispatch` / `canRun`), respect active drags and first-paint measurement, support one-axis (`"width"` / `"height"`) and two-axis (`"both"`) fitting, and coalesce workspace resets with a follow-up fit into a single commit in `useTilingWorkspaceSetController`.
- **Added: `createContentSizes` on `@n-uf/hypr-tiling/dom`** for observing per-pane natural content sizes with pause/resume support and feeding them into `fitToContent`.

### Headless controller, plain-DOM mounting, and extensible spaces

- **Added: headless `createTilingController` (and `createTilingFrameLoop` plus `TilingController`, `TilingControllerInputs`, `TilingControllerOptions`, `TilingViewPort`, `TilingSnapshot`, `TilingSeat`, `TilingHandle`, `TilingSpine`, `TilingDragView`, `TilingDropView`, `TilingPointerInput`, `TilingInterruption`, `TilingViewSize`) on `@n-uf/hypr-tiling/engine`.** Drives layouts, commands, pointer drags, divider resizes, folds, and snapshots on a single clock with zero DOM or React dependency.
- **Added: `@n-uf/hypr-tiling/dom` subpath (no `"use client"`, zero React imports).** Exports `mountTiling` (`TilingMount`, `TilingMountOptions`, `RenderPane`), `createDomViewPort` (`DomViewPort`, `DomViewPortOptions`, `DomViewRect`, `DomViewSize`, `DomResizeListener`, `PointerCapturePort`), `createContentSizes`, and the ref-counted style helpers (`mountStyle`, `mountHyprTilingStyles`, `serverStyleTags`, `serverStyleText`, `HYPR_TILING_STYLE_ID`, `HYPR_TILING_STYLES`, `STYLE_ID_ATTRIBUTE`).
- **Added: extensible spaces API on `@n-uf/hypr-tiling/engine`.** Exports `SpaceDriver`, `AnySpaceDriver`, `SpaceRegistry`, `SpaceSeat`, `SpaceSeatTraits`, `SpaceStack`, `SpaceCargo`, `SpaceArrival`, `SpaceContext`, `SpaceChange`, `SpaceHandle`, `SpaceResize`, `createSpaceRegistry`, `bspSpaceDriver`, `stripSpaceDriver` (`StripSpaceOptions`, `StripModel`, `StripSpaceColumn`), `spaceNeighbor`, `TilingSpaceWorkspace`, `TilingAnyWorkspace`, `workspaceSetOps` (`WorkspaceSetOps`), `readSpaceSet`, `writeSpaceSet` (`StoredSpaceWorkspace`, `StoredSpaceSet`), `repairSpaceSet` (`SpaceSetRepair`, `SpaceSetRepairDetail`, `SpaceSetRepairReason`), and `createPersistedSpaceSet` / `sameSpaceSet`.
- **Changed: workspace sets have no built-in 12-workspace limit in the engine or parser.** `createWorkspace` and `parseWorkspaceSet` admit arbitrary workspace counts; hosts that want a tab-strip cap pass `maxWorkspaces` to `useTilingWorkspaceSetController` (or `max` to `workspaceSetOps(spaces).create`).

### Stabilized `./engine`, new `./workspaces` & `./themes` subpaths, and root migration notes

- **Changed: `@n-uf/hypr-tiling/engine` is no longer marked `@beta`.** It remains strictly React-free and DOM-free in both source and built artifacts.
- **Added: `@n-uf/hypr-tiling/workspaces` (`"use client"`).** Exports the React workspace chrome, tabs, controller hook, linear view, page stage, swipe, and transition surface (`TilingWorkspaceTabs`, `useTilingWorkspaceTabs`, `useTilingWorkspaceSetController`, `TilingLinearView`, `TilingWorkspacePageStage`, `WorkspaceTransitionStage`, `TilingWorkspaceSwipeScope`, `useWorkspaceTransition`, `useTilingWorkspaceSwipe`, `useWorkspaceSwipe`, plus their props, helpers, and types).
- **Added: `@n-uf/hypr-tiling/themes` (React-free, no `"use client"`).** Exports `TILING_THEMES`, `TILING_THEME_REGISTRY`, `TILING_ACCENT_HUES`, `TILING_TILE_ACCENTS`, `TILING_TILE_ACCENT_SWATCHES`, `TILING_PANE_TAB_STRIP_THEME_DEFAULTS`, `DEFAULT_TILING_THEME_ID`, `DEFAULT_TILE_ACCENT`, `resolveTilingTheme`, `resolveDragChrome`, `resolveWorkspaceTransition`, `accentHue`, and the `TilingTheme*` interfaces.
- **Deprecated (additive migration bridges — zero breaking changes in `26.12.14`):**
  - Root (`.`) re-exports whose canonical home is now `./engine`, `./workspaces`, or `./themes` remain exported from `.` in `26.12.14` with `@deprecated` JSDoc pointers so consumers can migrate to the focused subpaths before the next breaking release.
  - `TilingTileMinBBoxSource` is marked `@deprecated` — use `TilingTileSizingSource`.
  - `TILING_WORKSPACES_MAX` is marked `@deprecated` — workspace sets are unlimited; use `maxWorkspaces` on `useTilingWorkspaceSetController`.

## 26.12.13 — 2026-12-21

Requires `@n-uf/motion` 26.12.21 and `@n-uf/placement` 26.12.21. Adds pure start-ratio solving (`fitLayoutToContent`) and least-extent measurement (`measureLayoutLeastExtent`) on both `.` and `./engine`. Bare collapsed leaves without `sizing` now draw and fold at `collapsedExtentPx`. A mouse drag held past the first or last workspace now draws the end cues, as a finger does.

### Start ratios

- **Added: `fitLayoutToContent`, `measureLayoutLeastExtent`, `TilingFitToContent`, and `TilingFitLayoutOptions` on `.` and `./engine` (plus `TilingPaneFit` on `./engine`).**
  - `fitLayoutToContent(layout, container, config, fit, options?)` computes per-split start ratios from each tile's natural size and growth preference over `@n-uf/placement/tiling`'s `naturalRatios`, returning `{ layout, short }` without mutating `layout` (returning the original reference when no ratio changes). Collapsed leaves (including bare `{ collapsed: true }` leaves without `sizing`) stay kept at their title bar extent (defaulting to `TILING_DEFAULT_COLLAPSED_EXTENT_PX`) without reading `natural` or `grows`. Tab groups aggregate `Math.max` for natural size and `some` uncollapsed for growth across all members, invariant to `activeMemberId`. Passing `0` for one dimension skips splits on that axis and returns `short: null`; passing `0` for both returns `layout` unchanged without reading `fit`.
  - `measureLayoutLeastExtent(layout, axis, config, options?)` computes the least extent `layout` works at along `axis` over `@n-uf/placement/tiling`'s `splitLeast`, honoring live `options.tiles` (`minBBoxPx`), `split.minPaneSizePx`, `config.fold?.minPanePx`, collapsed title bars, and gutters.

### Collapsed panes

- **Changed: bare `{ collapsed: true }` leaves without `sizing` now draw and fold at `collapsedExtentPx` (default `40 px`) instead of by split ratio, and an explicit cross-axis `collapsedDimension` without `sizing` pins that cross dimension to `collapsedExtentPx`.** Legacy collapsed leaves that record an explicit static pin on one axis without `collapsedDimension` keep their existing behavior.

### Swipe cues

- **Fixed: `swipePastEnd` now recognizes a mouse drag.** It returned `null` for a
  `"mouse"` swipe past the first or last workspace, so the end cues were not drawn
  for a mouse; it now reports the end for `"mouse"` input as it does for `"touch"`.

## 26.12.12 — 2026-12-20

Requires `@n-uf/motion` 26.12.20 and `@n-uf/placement` 26.12.20. A swipe stays exactly under the finger. On a phone, a finger held on a title bar now picks the pane up while the layout folds; this is on by default. Folded panes' labels can be read with every built-in theme, whatever the page's text colour; this changes the default look. Three more gestures are opt-ins: a trackpad swipe opens folded panes, a double-click or double tap on a title bar maximizes its pane, and a finger's swipe along a tab strip switches its tabs. A trackpad swipe between workspaces no longer hangs half way. After a move on a busy page, panes no longer keep sizes the window can't honour. A server render can lay the panes out at an assumed size, so a page prerendered for a phone paints already folded.

### Layout after a move

- **Fixed: after a move on a busy page, panes could keep sizes the window can't
  honour.** The renderer corrects such sizes 150 ms after a move. When the page
  was too busy to draw the moved layout within that time, the correction was
  skipped, and the sizes stayed until the next move. It now runs once the new
  layout is drawn, so on a busy page `onLayoutChange` can report a correction
  later than 150 ms after the move. A host that ignores the move is still sent
  nothing more.

### Swipes

- **Changed: a swipe to a folded pane stays under the finger to the end.** Past
  35 % of the pane it used to slow down: half way the pane was about 15 %
  behind, at the end about 40 %. It now moves 1 px for every px, there and back,
  and stops where the turn ends. What commits a swipe is unchanged.
- **Fixed: a swipe between workspaces ran ahead of the finger.** With a gap
  between the two (`cues.between` `"label"`, the default, `"gap"` or
  `"cards"`) the page moved by the page's width and the gap for a page's width
  of travel: 11 % too far on a 390 px phone. It now moves 1 px for every px.

### Gestures while the layout folds

- **Changed: a finger held on a title bar, or on a tab group's strip, picks
  the pane or the group up while the layout folds.** Before, a touch moved
  panes only where nothing folded, so on a phone they couldn't be moved at all.
  Now a finger that rests on the title bar for
  `interaction.touchDrag.longPressMs` (220 ms) lifts the pane, and holding it
  over a spine opens that pane (`fold.springLoad`). A sideways swipe before the
  hold still turns the fold. This is on by default; `touchDrag: { enable: false }`
  turns it off. Three things follow while the layout folds, as already where
  nothing folds: a page that scrolls as a whole can't be scrolled from a title
  bar; a touch on a title bar focuses its pane at once, and not only when it
  turns out to be a tap; and a custom tile's `isTouchRearrangeEnabled` is
  `true`.
- **Changed: two fingers zoom the page wherever they land, except on a divider
  that can be dragged.** The default title
  bar, `TilingDragHandle` and a tab group's strip set `touch-action: pinch-zoom`
  instead of `none`, and the root of a layout with
  `workspaces.switch.touchSwipe` sets `pan-y pinch-zoom` instead of `pan-y`.
- **Changed: a second finger cancels a pane drag by touch.** The pane goes back
  to where it was picked up, and the second finger picks nothing up itself.
- **New: a trackpad swipe opens a folded pane.** With `interaction.folds.wheelSwipe`
  (off by default) a sideways trackpad or horizontal-wheel swipe over a folded
  layout opens the pane folded that way, as a finger's swipe does. With
  `workspaces.switch.wheelSwipe` on too, a swipe past the last fold changes
  workspace. It follows `interaction.swipe`, the `modifier` included, and one
  swipe does one thing: its momentum opens no other pane, nor one in the
  workspace it switched to. New types `TilingFoldsCapability` and
  `ResolvedTilingFoldsCapability`.
- **Fixed: with `interaction.swipe.wrap` on, a swipe away from a folded pane
  opened it.** `wrap` is for workspaces only. Such a swipe now goes to the pane
  folded on its own side, or else to the workspace, as it does without `wrap`.
- **Fixed: a trackpad swipe between workspaces could hang half way.** The timer
  that ends a trackpad swipe sometimes fired a fraction of a millisecond early
  and was not set again, so now and then the swipe stayed where it was, neither
  switching nor going back, until the next scroll.

### Labels on the built-in themes' surfaces

- **Changed: the default look of a fold's spines, and of the card a workspace
  swipe brings in.** With a built-in theme, their labels now have a light text
  colour of their own. They took the page's, so on a page with dark text they
  were dark on the theme's dark surface and couldn't be read. With `clean-flat`
  both are also painted solid (`slate-900`), where its pane surface lets the
  page through. A theme with a `paneShell.surface` of its own looks as before,
  and so do spines with `fold.spine` and a card with `swipeCardSurface`. If
  your theme keeps a built-in pane surface but puts a light colour behind it,
  set `fold.spine` for the spines, and `swipeCardSurface` with `swipeCardText`
  for the card, or the labels are light on light.

### Maximize from the title bar

- **Added: `interaction.maximize.titleBarDoubleClick`.** A double-click or a
  double tap on a title bar maximizes the pane, and another restores it. Off by
  default. Single clicks and taps aren't delayed. Custom tiles read
  `isTitleBarDoubleClickEnabled`.

### Swipe between a group's tabs

- **Added: `interaction.grouping.swipeTabs`.** A finger swiping along a tab
  group's built-in strip switches its tabs, left for the next one. Past the
  first or last tab the swipe turns the fold or changes workspace, as before.
  Off by default. With it on, a finger drags a tab or the group only once it is
  held for `touchDrag.longPressMs`, where nothing folds too.

### Server rendering

- **New: `assumedSize`, a size to lay the panes out at before the renderer has
  measured its area.** A server render can't measure, so until now each split
  was drawn by its stored ratio until the page hydrated, and nothing folded.
  With `assumedSize={{ width: 390, height: 800 }}`, say, a page prerendered for
  a phone paints already folded, as it will be once its script runs. The
  largest text is then in the first paint. When the page hydrates, as long as
  the measured size folds the same panes, only the open pane's width and the
  spines' lengths change. The measured size replaces it at once. A
  `layoutMode: "master"` layout, drawn without a size until measured, is drawn
  at the assumed size instead. Off by default.

## 26.12.11 — 2026-12-10

Requires `@n-uf/placement` 26.12.18. Adds SDK-shipped structural layout CSS (`@layer base` scoped to `.hpt-root` plus inline structural styles on portaled overlays) so Tailwind is looks-only; live per-tile `minBBoxPx` and `maxBBoxPx` sizing hints with unified `Math.max` tab-group aggregation, lift-frozen drags, and quiet rest-time reactivity; `createPersistedTilingLayout` lifecycle, healing, and default-omission upgrades alongside standalone `layoutsEquivalent`; refused-drop feedback for withheld torn-tab swaps under `grouping.groupOnDrop: false`; and fixes for tab-group collapse refusal, cross-layout multi-selection key isolation, disabled Group control reasons, first-keypress keyboard resize on clamped dividers, and coarse-pointer title-bar control stacking.

### Structural layout CSS

- **Built-in structural layout stylesheet (`hypr-tiling-chrome-structure`):**
  The renderer now emits all structural CSS it depends on (root/viewport flex
  sizing, splits, master-stack slots, leaf wrappers, tab groups and strips, fold
  rails and spines, resize dividers and static spacers, default tile layout,
  in-root overlays, and button resets) inside `@layer base` scoped to `.hpt-root`
  (React 19 `<style href>` hoisting), with inline structural styles on portaled
  overlays (`DragCursorOverlay` and lifted pane wrappers). Hosts that do not
  scan `@n-uf/hypr-tiling` with Tailwind now get exact layout geometry out of
  the box, while Tailwind v3/v4 utilities and `theme.*` overrides continue to
  take precedence over `@layer base`. Critical cursor, touch hit-area,
  leaf-motion overflow, and focus-outline chrome sheets remain unlayered.

### Persisted layout & layout equivalence

- **New: `layoutsEquivalent(a, b, options?)`** (exported on `.` and `./engine`,
  with `TilingLayoutEquivalenceOptions`). Compares two layout trees by `tileId`
  (never by generated `leafId` / `splitId` / `groupId`) via three checks:
  semantic state (tile set, tab-group partition, tab order, active tab, and
  group sizing; per-tile `collapsed`, `collapsedDimension`, `collapsedRestore`,
  normalized `sizing` modes and pinned `widthPx`/`heightPx`, `resizeFloor`, and
  tree-stored `minBBoxPx`; per-subtree static split sizing and master
  `layoutMode` / `masterCount` / `masterOrientation`), unclamped `[0, 1] × [0, 1]`
  unit-box split ratios (invariant to binary re-association of flexible
  same-axis runs while catching clamped stored ratios and keeping omitted /
  degenerate containers `leafId`-invariant), and drawn leaf rects (forwarding
  optional live `tiles`) when a finite `container` (`width > 1 && height > 1`)
  is provided. Reflexive and symmetric; default `tolerancePx` is `2` (`<= 0`
  requires exact match).
- **New on `createPersistedTilingLayout`:**
  - `loadWithStatus(): PersistedTilingLayoutLoad` returning
    `{ layout, saved, status }` with
    `PersistedTilingLayoutStatus = "absent" | "unreadable" | "incompatible" | "sound" | "repaired"`
    and `saved === (status === "sound" || status === "repaired")`.
  - `has(): boolean` checking validated usability (`has() === loadWithStatus().saved`)
    without writing, throwing, or evaluating `fallbackLayout` or
    `resolveContainerSize`.
  - `clear(): TilingLayoutNode` removing `storageKey` (writing nothing) and
    returning the resolved `fallbackLayout`.
  - Lazy dynamic `fallbackLayout: TilingLayoutNode | (() => TilingLayoutNode)`
    (called only when the default is needed; `0` calls on `has()`, `"sound"`, or
    `"repaired"`).
  - `heal?: TilingLayoutHealMode` (`"structure" | "structure+size"`, default
    `"structure+size"`): `"structure"` repairs tiles/structure only without
    calling `resolveContainerSize` or rewriting split ratios; under
    `"structure+size"`, a caller-supplied `resolveContainerSize` returning
    degenerate (`<= 1` or non-finite) dimensions degrades cleanly to
    structure-only healing instead of fabricating `1280×800`.
  - Top-level `tiles?: TilingTileMinBBoxSource | (() => TilingTileMinBBoxSource)`
    forwarded to both `"structure+size"` healing and `omitDefault` equivalence.
  - Opt-in `omitDefault?: boolean | PersistedTilingLayoutOmitDefaultOptions`
    (default `false`): when enabled, `commit()` removes `storageKey` and
    returns `healed` (preserving live node ids and focus) whenever `healed` is
    equivalent to the resolved `fallbackLayout`, and removes `storageKey` on
    hard integrity failure.
  - `onError?: (error: unknown, operation: PersistedTilingLayoutErrorOperation) => void`
    with `PersistedTilingLayoutErrorOperation = "load" | "commit" | "clear" | "reset"`.
- **Behaviour: `createPersistedTilingLayout` aligns read-only loads, SSR-safe
  storage, and error handling with `createPersistedTilingWorkspaceSet`.**
  `load()` and `loadWithStatus()` no longer write `fallbackLayout` to storage
  when an unreadable or incompatible entry is found; default `storage` looks up
  `window.localStorage` lazily per call (falling back to one per-adapter
  in-memory store when no DOM exists); and all storage read/write/remove throws
  are caught and forwarded to `onError` so no persistence method throws.

### Live per-tile maximum bounding boxes

- **New: `TilingTile.maxBBoxPx?: TilingMaxBBoxPx`** (with `TilingMaxBBoxPx`
  exported on `.` and `./engine`; needs `@n-uf/placement` `26.12.18`). Supply
  live per-tile maximum width and/or height caps (CSS px) on `tiles` without
  writing them into `TilingLayoutNode`, persisting them, or emitting
  `onLayoutChange` at rest. Undefined, non-positive, and non-finite components
  mean uncapped; minimums, fold floors, and explicit static or collapsed pins
  always take precedence over `maxBBoxPx`. User sizes below the cap are kept
  untouched, surplus room routes to flexible siblings, both-sides-capped splits
  with surplus keep zero dead space with a usable divider, and tab groups
  aggregate caps by `Math.max` across all members (uncapped = `Infinity`) so
  switching tabs never jumps layout.
- **New: `TilingTileSizingSource`** (exported on `.` and `./engine`, with
  `TilingTileMinBBoxSource = TilingTileSizingSource` kept as a
  backwards-compatible alias): unified React-free structural lookup
  `ReadonlyArray<Pick<TilingTile, "id" | "minBBoxPx" | "maxBBoxPx">> | ReadonlyMap<string, Pick<TilingTile, "minBBoxPx" | "maxBBoxPx">>`
  accepted as optional `tiles?` across `./engine` geometry, fold, normalize,
  repair, integrity, equivalence, and persistence helpers.
- **Behaviour: anti-ratcheting `repairRatios` / `normalizeLayout`, lift-frozen
  drag caps, and quiet rest-time reactivity.** `repairRatios` stays cap-free so
  clean default `{ ratio: 0.5 }` trees remain integrity-`ok` and wide → narrow →
  wide resize cycles never ratchet stored ratios. In-flight drags freeze both
  `minBBoxPx` and `maxBBoxPx` at lift so mid-drag updates never reset the hold
  and shown always equals landed; rest-time active-layout `maxBBoxPx` changes
  (including hidden tab-group members) update drawn geometry, folds, and
  `canToggleCollapse` and tell `subscribe` once per commit (`version` + 1) with
  zero `onLayoutChange` calls.

### Live per-tile minimum bounding boxes

- **New: `TilingTile.minBBoxPx?: TilingMinBBoxPx`.** Supply live per-tile
  minimum dimensions (CSS px) on `tiles` without writing them into
  `TilingLayoutNode` or persisting them. Resolved independently per dimension
  with precedence `leaf.minBBoxPx > tile.minBBoxPx > split.minPaneSizePx (>= 0) > fold.minPanePx > config.minPaneSizePx`;
  undefined, non-positive, and non-finite components fall through. Read by
  moves, collapsed-pane expands, non-kept static pin give-way, folding
  (`config.fold`), and interactive resize under `resizeFloor: "body"`
  (`resizeFloor: "chrome"` and `acquire-space` stay unchanged).
- **New: `TilingTileMinBBoxSource`** (exported on `.` and `./engine`):
  React-free structural lookup
  `ReadonlyArray<Pick<TilingTile, "id" | "minBBoxPx">> | ReadonlyMap<string, Pick<TilingTile, "minBBoxPx">>`
  accepted as optional trailing `tiles?` on `./engine` `resolveLayoutGeometry`,
  `resolveLeafRects`, and `resolveFoldPlan`, and as optional `tiles?` on
  `NormalizeLayoutOptions`, `RepairLayoutOptions`,
  `AssessLayoutTileIntegrityOptions`, and `AssertLayoutIntegrityOptions`.
- **Behaviour: unified `Math.max` tab-group floor aggregation.** A direct-child
  tab group now enforces the largest of its members' resolved floors per
  dimension across folding (`config.fold`) and `resizeFloor: "body"` resizing,
  matching least-size enforcement for moves, expands, and non-kept pin give-way.
- **Behaviour: lift-frozen drag minimums and quiet rest-time reactivity.**
  In-flight drags freeze lift-time normalized tile minimums so mid-drag
  updates never reset the hold and shown always equals landed; external
  layout, viewport, or config rebuilds capture fresh minimums. At rest,
  changing an active-layout tile's positive `minBBoxPx` updates drawn
  geometry, folding, `canRun`, and `canToggleCollapse` and tells `subscribe`
  once per commit (bumping `version` by 1) with zero `onLayoutChange` calls;
  fresh equal `tiles` containers, unrelated tile fields, invalid-value flips,
  and inactive-workspace tiles emit zero tells.

### Dragging

- **Behaviour: withheld torn-tab swaps under `grouping.groupOnDrop: false` now
  show refused-drop feedback instead of home.** Needs `@n-uf/placement`
  `26.12.18`. Dragging a tab out of its group over the centre of a pane outside
  its group now withholds the swap (`{ code: "withheld" }`) instead of
  masquerading as `home`: in `snap` preview the rest layout stays drawn with the
  tab detached (no longer snapping back into its strip), the custom drag cursor
  shows the invalid `not-allowed` badge when enabled, no drop indicator or swap
  wash renders, `data-hpt-drag-held` reports `"refused:withheld"`,
  `onDropIntentChange` reports `blockedReason: "withheld"`, releasing puts the
  tab back without firing `onPaneShort`, and dragging onto that pane's edges
  still ungroups the tab beside it.

### Fixes

- **Fixed: tab-group collapse is refused up front, and no-op collapse or sizing
  updates leave unsettled trees untouched.** `toggle-collapse` and
  `set-collapsed` refuse tab-group members before mutating the layout tree
  (keeping `canRun` and `canToggleCollapse` `false` even when an unrelated
  sibling branch has unsettled static-axis fill), and `setLeafCollapsed` /
  `setLeafSizing` return the input tree unchanged when the target leaf is absent
  or already at the requested state.
- **Fixed: multi-selection keys stay isolated per `.hpt-root`.** When multiple
  `TilingRenderer` instances are mounted on the same page, `Escape` and
  `keymap.toggleGroup` no longer intercept events whose target lies inside
  another layout's `.hpt-root`.
- **Fixed: the built-in tile `GROUP` / `GRP` button stays visible and disabled
  with an accessible reason when 2+ selected entries cannot be grouped.**
  Selecting two or more entries that cannot form a single tab group (such as
  panes across multiple existing tab groups) now renders the built-in header
  `GROUP` / `GRP` button disabled (`aria-disabled="true"`) with a descriptive
  `title` and `aria-label` instead of hiding it.
- **Fixed: keyboard resize on cap- or floor-clamped dividers moves on the first
  keypress.** Arrow and PageUp/PageDown keys on a focused `[role="separator"]`
  now step from the drawn clamped ratio (`dividerRatio(node.ratio, ...)`)
  instead of the raw stored `node.ratio`, eliminating dead keypresses through
  clamped ranges.
- **Fixed: built-in title-bar controls sit above divider touch extensions on
  coarse pointers without covering the divider gutter.** Header interactive
  controls (`button`, `[role="button"]`, `[role="group"]`) stack above adjacent
  divider touch extensions (`z-index: 2`) while keeping the drawn divider gutter
  hit-testable, and leaf wrappers clear `backdrop-filter` so controls are not
  trapped in a backdrop root below the divider.

## 26.12.10 — 2026-12-09

Needs `@n-uf/placement` 26.12.17.

### Dragging

- **Behaviour: an adjacent run neighbor's facing band reads home.** While
  dragging a pane or a tab group, the band on the near end of an adjacent
  same-axis run neighbor facing the dragged pane's lift rect reads as home
  instead of committing a swap, matching `@n-uf/placement` 26.12.17. Moving
  past the facing band reaches the neighbor's swap as before.

## 26.12.9 — 2026-12-08

### Command handle

- **Behaviour: a container resize tells `subscribe`.** The tiling viewport's
  size, in whole pixels, is a told input: a commit whose size differs from the
  last one tells listeners once and moves `version` (the first measure
  included), so a command bar re-reads `canRun` after a resize with no observer
  of its own. `canRun` reads the size of the last commit, in whole pixels,
  where it used to read the page's size at the time of the call.
- **Docs: `subscribe` names its rule.** Listeners are told once for each commit
  that changes something the handle reads, and the docs list every input,
  name the two `canRun` reads without a tell (document focus, and a pane's
  measured size for a static sizing mode), and say what "never per drag
  frame" covers: a pane drag tells nothing until its drop commits, while a
  divider drag and a container resize tell once for each frame that commits a
  change. `version` moves by one exactly when listeners are told.

### Theme

- **New: `theme.group.frame`, `theme.fold.spine` and `theme.fold.spineEnabled`**
  (optional slots; every existing theme still compiles). `group.frame` adds
  classes to a tab group's box; `fold.spine` replaces the pane shell's classes
  on every spine segment; `fold.spineEnabled` is added after it on a segment
  that opens, never on one that cannot (focus selection off). New types:
  `TilingThemeGroupTokens`, `TilingThemeFoldTokens`.
- **Fixed: on a touch screen a tap on a spine beside a divider opens its pane**
  instead of starting a resize. A fold's rail is drawn above a divider's
  extended touch area; the divider keeps its drawn gutter and the rest of its
  touch area.

### A pane that comes up short

- **New: `defaultPaneShortLabel(event, title)`**, from the main entry: the
  default words the renderer shows where `paneShortLabel` is omitted. Your
  words for one case and the default for the rest:
  `(event, title) => mine(event, title) ?? defaultPaneShortLabel(event, title)`.
- **New: `statusContainer`** (an element, `null`, or a function read on every
  render) puts the renderer's one `role="status"` element in an element of
  yours: mounted before any words, unplaced and unstyled, the words as text.
  It keeps its life there: each report is announced, equal words too, and the
  words clear at the next press or key or after 4 seconds. `null` or absent:
  placed by the pane, as before.
- **Fixed: a second report with the same words is announced again.** The
  element that holds the words is replaced for each report.

### Title-bar controls

- **New: the render args `canToggleCollapse` and `canAcquireSpace`** (one
  boolean per direction): whether a press on this pane's collapse or
  acquire-space control would change anything, as `canRun` answers for that
  render. `canToggleCollapse` is `false` with the capability off and where an
  expand has no room (a press still reports it through `onPaneShort`). A pane
  in a tab group does not collapse; the answer there is the router's, as
  everywhere. Before the layout is measured both are `true` wherever the
  control is on (collapse: outside a tab group). `isCollapseEnabled` and `isTitleBarAcquireSpaceEnabled` keep
  their meaning: whether to show the control.
- **Changed: the default tile's collapse and arrow controls answer from the
  whole `config`**, as `canRun` does (they used one built from the gap and
  the minimum pane size alone). Focus, a maximize and the fold do not enter:
  the router reads none of them for these commands, so a focus move or a
  maximize recomputes nothing. A control is live exactly where its render arg
  is `true`, except an expand with no room, which stays live so its press can
  say why.

### Multi-selection

- **New: the multi-selection holds loose panes and whole groups, and groups
  into an existing group.** An entry is a loose pane or a group; a member's
  toggle selects its group (on a member's args `isMultiSelected` and
  `onToggleMultiSelect` mean its group). The new command
  `{ kind: "group-multi-selection", host?: string }` acts on the set: two or
  more loose panes form a group (the same tree as `group-leaves`, hosted by
  `host` if selected, else the focused pane if selected, else the first entry);
  one group plus loose panes appends the panes as tabs in selection order,
  keeping the active tab; two or more groups are unavailable and change
  nothing. `onGroupMultiSelection(leafId)` dispatches it with `host: leafId`.
  The set is cleared only when the tree changed.
- **New: `TilingCommandHandle.multiSelection()`** returns `{ entries, action }`,
  the same object until the set or its action changes. A set change tells
  `subscribe` once and changes `version`; it is not saved with the layout and
  calls no `onLayoutChange`. `canRun({ kind: "group-multi-selection" })` is true
  exactly when the action is `"group"` or `"add-to-group"`. New types:
  `MultiSelectionAction`, `TilingMultiSelection`, `TilingMultiSelectionEntry`.
- **Breaking: `canGroupMultiSelection` is replaced by `multiSelectionAction`**,
  with no alias. The `./engine` multi-selection helpers are removed, with no
  replacement export: the renderer keeps the set, the handle reads it and the
  command acts on it.

  | Before | Now |
  |---|---|
  | `args.canGroupMultiSelection` | `args.multiSelectionAction?.kind === "group" \|\| args.multiSelectionAction?.kind === "add-to-group"` |
  | `multiSelectionCount` counted leaves | it counts entries (a selected group is one) |
  | `canGroupMultiSelection(layout, selection)` | removed: read `handle.multiSelection().action`, or `canRun({ kind: "group-multi-selection" })` |
  | `resolveMultiSelectGroupCommand(selection, host)`, `resolveMultiSelectGroupHost` | removed: dispatch `{ kind: "group-multi-selection", host }` |
  | `toggleLeafMultiSelection(selection, leafId)` | removed: call a pane's `onToggleMultiSelect()` |
  | `pruneMultiSelection(selection, presentLeafIds)` | removed: the renderer drops stale entries itself; `handle.multiSelection().entries` holds only live ones |
  | `MULTI_SELECT_GROUP_MIN_MEMBERS` | removed: `handle.multiSelection().action` is `null` below two entries |

- **Behaviour: Alt+G acts on the set while it has an entry.** With two or more
  entries it groups them; with one entry it does nothing, as before; with none
  it now runs `toggle-group` (it used to do nothing while multi-selection was
  on). A dispatched `toggle-group` never reads the set.
- **Behaviour: Alt+click on a group's tab strip or a member's header selects
  the group**; on a loose pane's header, the pane. The built-in chrome draws no
  selection control; the README has a recipe for one with `TilingPaneAction`.
- **New: `{ kind: "clear-multi-selection" }`** empties the set. It changes no
  layout and adds no undo step; `canRun` of it is true exactly when the set has
  an entry, and the set change tells `subscribe` once. Escape and
  `onClearMultiSelection()` dispatch it, and `keyBindings` can bind it to any
  chord. `canRun`'s list of what counts as a change gains the multi-selection.
- **Behaviour: while the set has an entry, Escape and the `toggleGroup` chord
  (Alt+G) work wherever focus or the pointer is**, so a set picked in the
  layout can be cleared or grouped after the pointer left it. Every other key
  works where it did. With a second layout on the page, the one with the set
  can take that Escape before the other, engaged or not, hears it; the README
  says how a host gives it back.

### Keyboard

- **Behaviour: the layout leaves more keys to the page.** It no longer acts on
  a key a handler before it already took (`defaultPrevented`), on a key inside
  a text composition (`isComposing`), or on a key typed in an editable element
  (`contenteditable`, on the target or an ancestor), in addition to text
  fields and dividers as before. This holds wherever the layout is engaged.
- **Behaviour: one press does one thing during a drag.** While a pane or group
  drag is in flight the layout's keys take nothing, and Escape only cancels the
  drag (it used to also clear the multi-selection, or restore a maximized
  pane). The drag's Escape now also yields to a handler that took the key
  before it, and to a text composition.

### Grouping

- **New: `grouping.groupOnDrop`** (default `true`). With `false` a drop never
  forms or joins a group: no join place is offered, a pointer over another
  group's strip or a host drop element reads as over that pane, a tab still
  reorders inside its own strip, and a tab dragged out still leaves its group.
  No drop puts a pane in a group it was not in: a loose pane's swap over a
  group's member trades places with the whole group. A tab dragged out of its
  group cannot trade places with a pane outside it; over that pane the drag
  shows the tab's own place, and a release puts it back. Keyboard move mode and
  the `swap-panes` command are not drops and swap as before. The option is
  ignored while `enable` is `false`.

### Dragging

- **New: `onDragActiveChange(active)` and the `isDragActive` render arg** say
  when a pane drag is in flight: from the pickup (past the threshold, or a
  touch long-press) until the release or cancel was carried out, so a drop's
  `onLayoutChange`, `onExternalDrop` and `onPaneShort` come before `false`. A
  group drag counts; a pane carried to another workspace by a spring-loaded
  tab stays one drag; an unmount mid-drag calls `false`; the callback is not
  called at mount. Keyboard move mode and divider resizing are not drags.
- **Docs: the Held drag text says what 26.11.12 and 26.12.5 built.** A page
  scroll or window resize that only moves the viewport keeps the pane's place;
  an equal tree mid-drag changes nothing; another tree, size or `config`
  rebuilds the drag's places and the preview is read again at once. It used to
  say that either ended the hold.

### Restore from maximize

- **Fix: a restore from maximize never draws a pane below its least size.** The
  panes the maximize covered come back at their place and size at once; only
  the restored pane glides. Before, they popped in from 87 % scale as if newly
  opened, drawing a pane at its least size up to about 10 px under it for the
  first frames. The pop-in is now kept for panes that open: a pane the layout
  already held appears without it. That covers a pane behind a maximized pane, a
  group's inactive tab that is shown, a folded side that opens again, and a pane
  opened while another is maximized, shown on the restore; each of these popped
  in before.

## 26.12.8 — 2026-12-08

Needs `@n-uf/placement` 26.12.16.

### Expanding a collapsed pane

- **Behaviour: an expand draws the stored layout with the pane open.** It shows
  what a window of this size shows had the pane never been collapsed. It takes
  nothing from another pane and writes no ratio. Before, it aimed for the pane's
  pin or share and the other panes gave way. A pane that ends up under its least
  size is reported through `onPaneShort`.
- **One exception: a pane the stored layout would leave at its title bar or
  less.** It opens at its least size, as far as the other panes can spare. Each
  keeps its least size, or what the stored layout gives it where that is less.
  The ratios that make this room are written.
- **Behaviour: a refused expand is all or nothing.** Where nothing can be
  spared, every pane stays collapsed, the layout comes back unchanged, and the
  refused pane is reported. Before, an expand of several panes at once opened
  the others and left only the refused pane collapsed.
- The expand is placement's `layOutExpand`; hypr-tiling writes only what it
  returns.

### Layout

- **Behaviour: a short room is shared by what each side's floor leaves the
  other, not in proportion to the floors.** Where the floors of a split's two
  sides (a nested side's: its panes' floors added up) don't both fit, the
  stored ratio decides between those bounds: no side gets more than its floor,
  or less than the other side's floor leaves it.
- **Behaviour: a pin is cut for its sibling's least size.** A pinned side that
  decides a split is cut only as far as the other side's least size, where it
  used to be cut as far as the other side's floor. Where both least sizes
  don't fit, the room above the floors is shared in proportion to what each
  least size asks above its floor. Layouts that fit their window, every pin
  included, draw as before. Layouts in a window too small for them can draw
  with different divider positions.
- **Behaviour: each pane is owed its least size in the tree it is drawn in.**
  A tab group answers the largest of its members' least sizes. A split is
  drawn from the decision the layout made (a folded layout's kept split
  too), apart from a split on the way to a maximized pane, which draws no
  sides of its own.

### Dragging

- **Behaviour: some drop places that were taken are now refused, because each
  pane's least size is read in the place it lands.** A drop read every pane's
  least size in the tree the drag started from; it now reads it in the tree the
  drop makes, so a pane that owes more where it lands refuses a place it used
  to take.

## 26.12.7 — 2026-12-07

### Grouping

- **Fixed: a small grip registered as `groupDropTargetRef` no longer takes a
  short pane's centre.** The element used to claim the pane's whole top strip,
  full width, whenever its top lay within its own height of the pane's top, so
  on a short pane a drop at the centre joined (tabbed) where it should swap.
  The element now claims its own rect, as the docs say ("pixels the element does
  not cover keep the body partition").
- **Behaviour: a title bar keeps the head row, a narrower element does not.**
  An element that is a title bar (it starts within 4 px of the pane's top and
  spans at least 60 % of its width: the same definition the held look reads)
  still declares the whole head row, full width, from the pane's top to its
  bottom. A narrow element near the top (under 60 % of the width: a chip, a
  corner grip, a short chip strip) now claims only its own rect, not the
  full-width band, so the pixels beside it read as the pane body does (edge
  bands and the centre). A drop beside such an element, in the same top row,
  now lands as the pane body reads there: an edge insert by the band it falls
  in (above the pane, or at its left or right side near the corners), or a swap
  on a short pane where that row reaches the centre. Before, it joined. If a
  host relied on a narrow element taking the whole head row, make the element
  span at least 60 % of the pane's width.
- **Docs: one definition of a title bar,** and `centerMinPx` says what is
  true: it sizes the body's swap zone, and a group tab strip or a title bar's
  drop element that covers the centre of a tiny pane still wins there.

## 26.12.6 — 2026-12-07

### Swap

- **Fixed: a swap carries the pane.** A swap traded only the tiles, so a
  pane's floor, pin, resize floor and collapsed state stayed behind in the old
  place, against what the docs say of `minBBoxPx`. They now go with the pane,
  as on a drop beside and a join. Ratios stay with the split. If you re-applied
  floors after a swap, you can stop.
- **BREAKING (behaviour): leaf ids move with the pane.** A swap now trades the
  two leaves whole, so each leaf id goes with its tile (before, each id stayed
  in its place and named the other tile afterwards). Code that kept a leaf id
  to name a place, or that read the tile under a leaf id after a swap, now
  follows the pane instead. After a drag swap the focus is on the dragged
  pane's leaf. `landingLeafId` names the leaf at the place the drop lands on,
  as it was before the drop. After a swap that leaf has moved to the dragged
  pane's old place; the pane that landed is the dragged pane's leaf, which
  takes the focus.
- A collapsed pane swapped under a split of the other axis stays collapsed,
  now along the new split's axis (`collapsedDimension` is read from the place).
  Expanding it there gives what it would have had if swapped while open.
- A pin keeps its own dimension. Along the split it takes that room; across
  the split the pane is drawn at that size, cut to its place. A swap never
  reads a height as a width.
- The resident keeps its pin when a pane arrives beside a pane pinned on the
  same axis; the arriving pane yields its pin along the split, as a drop
  beside does.
- A join keeps the pane's `minBBoxPx` and `resizeFloor`. A group is one place.
  A pane that enters a group, by a swap or a join, takes the group's pin and
  collapsed state and gives up its own.
- Collapse and swap commute, and a double swap returns home, wherever the open
  pane gets its least size both ways and no pane enters a group or arrives
  beside a pane pinned on the same axis.
- Some drop verdicts change, because a pane's floor and pin now travel with it:
  a drop the old place's floor refused may now fit, and the other way round.
  The fit rule changes too in this release (see Moves).

### Moves

- **Changed: each pane has its own least size, read by every move.** Its
  `minBBoxPx` in both dimensions, else the floor you already give (the nearest
  split along that dimension's `minPaneSizePx`, then while folding is on
  `fold.minPanePx`, then the config's); a collapsed pane its title bar; a tab
  group the largest of its members'.
  `minBBoxPx`'s cross dimension is now live, not reserved: a move reads it, a
  resize does not. Under `resizeFloor: "chrome"` (the default) the box is read
  by a move; only a person's own resize may take a pane past it.
- **BREAKING (behaviour): a move is refused only for a pane it would break.**
  A drag, a keyboard move or a `swap-panes` / `insert-adjacent` command is
  refused for fit only where it would leave some pane under its least size
  and smaller than it is now. Every pane the move touches is judged, not only
  the dragged pane and its target. A pane already under its least size (a
  small window, a resize down to its title bar) no longer blocks a move that
  does not make it smaller. In 26.12.5, under the defaults, every drag of a
  collapsed pane was refused (its strip is under the 96 px `minPaneSizePx`);
  it is now owed only its title bar, so it can be dragged and dropped onto.
- Under `resizeFloor: "body"`, in a window too small for its panes' boxes, some swaps and joins that were accepted are now refused, naming the pane that would be squeezed.
- **BREAKING (behaviour): the room rule is withdrawn.** A drop beside a pane
  is no longer refused for want of room for two panes of `minPaneSizePx`
  (`room-along`, `room-across` are gone); the one fit rule decides.
- **Added: what can fit, does.** Where the plain layout of a move leaves a
  pane short, the other panes give way, each no further than it is owed,
  through nested splits and in both dimensions. The committed tree carries
  the ratios they gave way to, so what is drawn is what was judged.
- **Changed: a refused move names the pane:**
  `{ code: "fit", pane, dimension, needs, gets }`, the first pane short (the
  dragged pane, then the target, then the others in order).
- **Changed: expanding a collapsed pane is laid out like a move.** It is never
  refused over its own size: it aims for its pin along the axis it was
  collapsed on, else its place's share; the other panes give way no further
  than they are owed; short of room it opens at what is left, and where it
  would get no more than its title bar it stays collapsed. A move never looks
  ahead to an expand.
- **Added: `onPaneShort` and `paneShortLabel`. A pane that comes up short
  says so, once.** An expand that opens a pane under its least size or leaves
  it collapsed (the title-bar control, a key, a `dispatch`, the divider
  between two collapsed panes), and a drop released where it is refused for
  want of room, call `onPaneShort(event)` once per request
  (`TilingPaneShortEvent`: `cause`, `leafId`, `applied`, `short`, which is a
  `TilingPaneFit`: `code: "fit"`, `pane` (the short pane's tile id),
  `dimension`, `needs` and `gets`, in px). The renderer also says it in
  words by the short pane, never over its title or controls, in one polite
  `role="status"` element,
  until the next press or key or a few seconds: "Not enough height to open
  Logs.", "Logs opened smaller than it needs.", "Not enough width for Logs
  here." `paneShortLabel(event, title)` returns other words, or `null` for
  none; the event fires either way. The collapse control of a pane with no
  room to open stays live: pressing it says why.
- `canRun` is `false` for an expand with no room; `dispatch` of it still reports through `onPaneShort`, and a key bound to it is not consumed.
- A pinned pane expanded where its pin does not fit keeps the smaller size it opened at.
- Requires `@n-uf/motion` and `@n-uf/placement` 26.12.15 (pinned): placement
  with each pane's least size (`min` as a function of the pane) and
  `layOutChange`.

## 26.12.5 — 2026-12-05

Holding a dragged pane on a strip for half a second opens that pane, drawn
open with no drop offered until the pointer leaves the strip, and a scrolling
rail scrolls near its ends while a pane is held (`fold.springLoad`, on by
default); **BREAKING (behaviour):** away from its strip too, no place of a
pane drawn folded is taken until it is drawn open.

A drag starts at the pane's own place. A first move that lands on a folded
pane's strip no longer takes that pane's place, and waiting there opens it. A
strip that is not drawn no longer makes a held pane let go. When the layout
changes while a pane is held, the preview is read again at once, so a release
gives what is shown (requires `@n-uf/placement` 26.12.11).

### Folds

- **Added: holding a dragged pane on a strip opens that pane
  (`fold.springLoad`, on by default, 500 ms).** While a pane is held in a
  folded layout, keeping the pointer on a pane's spine segment for
  `fold.springLoad.dwellMs` opens that pane, as a click on the segment would:
  the drag is laid out again with the pane first in the fold order, and it
  stays open for the rest of the drag (another segment may fold it again).
  After the open the pane is drawn open and no drop is offered, and no wait
  runs, until the pointer leaves the segment it parked on; a release there
  places nothing, Escape puts the pane back. Another segment restarts the
  wait; a gap, an end zone of a scrolling rail that can still move, leaving
  the rail and the held pane's own segment stop it. A drop lands with the
  held pane first and the opened pane second. A release that places nothing (on its own
  place, a refused place, or nothing held) keeps what was drawn; Escape undoes
  every open (a carried pane still ends open, on the layout it arrived in).
  `fold.springLoad` takes the workspace tab's shape: `{ dwellMs }` (nullish
  fields keep 500, a negative one reads 0), or `false` / `null` for off.
- **Added: a scrolling rail scrolls near its ends while a pane is held.**
  Under `spineSegments: "scroll"`, the held pointer within 24 px (a quarter of
  the rail at most) of a rail's end moves its content, faster the deeper it
  is (up to 800 px a second), until the content's end; there the segment
  under the pointer opens after the usual wait. Under `"shrink"` no rail
  scrolls. Off with
  `fold.springLoad: false`. Uses `edgeScrollStep` from `@n-uf/motion/drag`
  (requires `@n-uf/motion` 26.12.10 or later).
- **BREAKING (behaviour): away from its strip too, no place of a pane drawn
  folded is taken until it is drawn open** (requires `@n-uf/placement`
  26.12.10 or later; with 26.12.9 only a drop over the strip itself was
  stopped). Near a pane's strip no place of that pane is taken while the
  frame on screen draws it folded: the hold stays where it was. The drop below such a pane is no
  longer reachable from the pane's own place: a release in the gap above its
  strip puts the pane back, where it used to commit that drop. With
  `fold.springLoad: false`, a pane drawn folded is reached only through a
  frame that draws it open.

## 26.12.4 — 2026-12-05

A command bar asks the renderer whether a command would do anything
(`canRun`); a pane's render args and the hover diagnostics follow the props at
once; a pane's vertical overscroll no longer bounces or refreshes a page that
has nothing to scroll; a render React throws away leaves no callback behind;
the workspace set controller keeps an action run in a transition and honours a
switch made right after a create; a swipe keeps its listeners, and a pane kept
mounted out of sight its last drawn props, through a render React throws away;
a maximize that shows or hides the tab strip glides
again; a pane held still with the button down stays held; a pane carried into
a folded layout drops on the panes drawn open, where the preview showed, and a
rail with many panes can scroll (`spineSegments: "scroll"`); dragging over a
pane's strip drawn on screen no longer drops onto a pane hidden under it: the
dragged pane stays where it was held, and a release there puts it back or
commits the preview shown (requires `@n-uf/placement` 26.12.9); the default
tile's header controls draw a focus ring on keyboard focus, and under forced
colors every focusable element of the tiling root draws an outline there;
**BREAKING (behaviour):** a mouse or a pen picks up a pane while the layout
folds (a phone cannot yet), and a carried pane may be held as a strip;
**BREAKING (behaviour):** a pane carried into a maximized workspace by a
spring-loaded tab shows that workspace's whole layout while it is held;
**BREAKING (behaviour):** pane numbers count slots, and a group's number
stands for its maximized member; **BREAKING (behaviour):** a press on the
current pane tab or switcher card no longer calls `onMaximizedLeafChange`;
**BREAKING (behaviour):** a pane collapses beside a pinned pane in either
order, and neither loses what was set; a press on the sizing mode shown
pressed unpins the pane.

### Collapse beside a pinned pane

- **BREAKING (behaviour): a collapse belongs to its pane.** Beside a collapsed
  pane the sibling takes the rest, pinned or not; its pin is stored and not
  drawn, and it is drawn again when the pane expands. A collapse or an expand
  writes nothing but its own pane. Before, the fill rule (one child of a split
  flexes along it) dropped a pin beside a collapsed pane, or undid the
  collapse, depending on the order. What `onLayoutChange` reports now:
  - collapsing the second child of a split whose first child is pinned along
    it: the collapse (it was refused, and the default tile drew the button
    dimmed);
  - collapsing the first child beside a pinned second child: the collapse,
    with the sibling's pin kept (it was dropped for good);
  - pinning the first child beside a collapsed second child: the pin, with
    the collapse kept (the neighbour was expanded, and
    `onPaneCollapsedChange` reported it);
  - pinning the second child beside a collapsed first child: the pin (it was
    undone, so the press did nothing).

  The same holds for every other edit that puts the two side by side: a
  removal, a drop, a move to another workspace, and the repair of a saved
  layout. Where two pins along a split cannot both hold, one pane yields its
  pin along the split and keeps its pin across: on an expand, the expanding
  pane; after any other edit, the second child. `normalizeStaticAxisFill` now
  says it by what yields: a pin is dropped only where two pinned children
  share a split and neither is a collapsed leaf; two collapsed leaves are the
  only split that does not fill. A host that checks the old rule ("one child
  of every split flexes") on the trees it receives must allow one collapsed
  child in place of the flexible one.
- **Older versions and saved layouts.** An older version that loads a layout
  with a collapsed pane beside a pinned one drops one pin or expands one pane.
  Two clients on different versions sharing one layout: each time the older
  one commits, it drops one setting of every such pair (the second child's
  collapse or its pin), and this version keeps the result. Layouts saved
  before this version never hold such a pair, so nothing is migrated, and a
  pin the old rule dropped is not brought back.
- **BREAKING (behaviour): a press on the sizing mode shown pressed unpins the
  pane** (the default tile's FLEX / H / W / BOTH group). Before, it pinned the
  pane again at the size it was drawn at, which beside a collapsed pane is
  the rest of the split, not the size that was set. A press on another mode
  still pins the size the pane is drawn at.

### Pane numbers

- **BREAKING (behaviour, API): a pane number counts slots, in reading order.
  A group counts once. A number does not change with the window's size, with
  a fold, or with a maximize.** A slot's pane is its shown member: the
  maximized member when the maximize is in that slot, otherwise the group's
  shown tab. `Alt+1..9`, `Alt+]` / `Alt+[`, `focus-jump`, `focus-cycle`, the
  pane tab strip (`TilingPaneTab.ordinal`), the switcher cards and
  `paneOrdinal` now all use this one number. Before, the keys and the commands
  numbered a group by its shown tab even while a hidden member of it was
  maximized, while the tab strip and the switcher showed the maximized member:
  in that one state `Alt+N` and the tab labelled N could name different panes,
  and `Alt+N` moved the maximize off the pane on screen. What a host notices,
  only while a group's hidden member is maximized (a `maximize {leafId}` or a
  controlled `maximizedLeafId` naming it):
  - `focus-jump` and `Alt+N` with the group's number go to the maximized
    member, not the group's shown tab; `focus-cycle` and `Alt+]` / `Alt+[`
    step from and to it the same way;
  - the count of numbers does not change (a group counted once before too),
    so `isCommandEnabled`, which reads only the capabilities, answers as
    before; the handle's `canRun` for `focus-jump` with the group's number can
    now say `false`, because that number names the pane already on screen;
  - `paneOrdinal` of the maximized member is its group's number (it was `1`);
  - the switcher opens with a card lit (it opened with none) and its digit
    keys light the card they name.

  **New: `readNumberedPaneIds(layout, maximizedLeafId)`** returns the numbered
  panes, index plus one being the number; it is the list the renderer's router
  reads. **`resolveJumpedPaneId(layout, maximizedLeafId, paneNumber)`** reads
  that list itself and no longer takes a list of ids: replace
  `resolveJumpedPaneId(leafIds, n)` with
  `resolveJumpedPaneId(layout, maximizedLeafId, n)`, and number your own
  buttons from `readNumberedPaneIds`, not from `queryTilingLayout().leafIds`
  (which keeps its meaning, reads the layout alone and is not the numbering).
  Numbers are positions, not names: a number a host stored (a saved shortcut,
  a test) could already name another pane after any layout edit.
- **BREAKING (behaviour): a press on the current pane tab or switcher card no
  longer calls `onMaximizedLeafChange`.** A tab click, a switcher card click
  and the release of the switcher's held key now dispatch `focus-jump` with
  the number shown, so they follow "a command that would change nothing does
  nothing". Before, a click on the pane already focused and maximized still
  called `onMaximizedLeafChange` with that id, and a tab double-click called it
  one time more than the maximize changed (a click, a click and a double-click
  reported the maximize twice, then the restore). That was against its own
  doc, which says it fires when another pane would be drawn maximized. A host
  that used the repeat call as "the current tab was pressed" (analytics,
  scrolling the tab into view) no longer gets it, and nothing replaces it: a
  host that needs the press draws its own strip (`showTabStrip: false`) and
  dispatches `focus-jump` itself. The focus report never repeated and is
  unchanged; so are the order (focus, then maximize), the reason (`"input"`)
  and document focus (a tab press never moves it). A press on the focused
  pane no longer pushes it onto the focus history again; this shows only when
  a controlled focus moved without the renderer, where `focus-current-or-last`
  can then pick another pane.
- **A tab or card press builds on the state asked for earlier in the same
  handler**, as commands do: `restore` then a tab click ends restored (before,
  the click maximized its pane again). A tab whose number changes in that handler
  (its group now stands for another member) does nothing.
- **A custom tile's `group.activateMember`, `removeMember` and `ungroup`, and
  the group tab strip's controls, act on the state of the call**, not of the
  render that made them: a held `activateMember(2)` after the host already
  shows member 2 reports nothing (it reported an equal layout and the focus
  again). The group context passed to `renderTile` now changes identity only
  with the layout and the tiles, not on every focus change, so a tile
  memoized on `group` renders less often.

### Commands

- **`TilingCommandHandle.canRun(command)`** says whether `dispatch(command)`
  would change anything now: the layout, focus, maximize, move mode or the
  workspace set. It asks the same router `dispatch` runs, so a command bar no
  longer needs its own reading of the layout. **`subscribe(listener)`** and
  **`version()`** tell a host when to ask again
  (`useSyncExternalStore(handle.subscribe, handle.version)`): once after each
  commit that changes focus, maximize, move mode, the layout, the fold, the
  capabilities, the `config`, the tiles the layout is expected to seat or the
  workspace set; never per drag frame. A commit that changes both the layout
  and the workspace set still tells once. The `config`, the tile list, the set
  and its seed compare by value, so a re-render that passes a new but equal one
  tells no one; a layout compares by identity, so a new but equal layout
  object tells once. Inside a listener, `canRun` answers for the commit just
  made; what a pane measures and where document focus sits move after the
  commit and are not reported.
- **BREAKING (API):** `TilingCommandHandle` has the three new members. An
  object of your own typed as `TilingCommandHandle` (a test double, a wrapper)
  must add them.
- **BREAKING (behaviour): a command that would change nothing does nothing**,
  and no callback fires for it. Before, some such commands still called
  `onWorkspacesChange` with an equal set (a move into the workspace that
  already holds the pane) or set a focus the renderer then handed back. The
  pane title-bar controls follow the same rule: maximize, collapse, the sizing
  modes and the acquire-space arrows (the default tile's buttons, and a custom
  `renderTile`'s `onToggleMaximize`, `onToggleCollapse`, `onSetSizingMode` and
  `onAcquireSpace`) dispatch `toggle-maximize`, `toggle-collapse`, `set-sizing`
  and `acquire-space` for their pane, so a press does what `dispatch` does.
  Before, FLEX on a flexible pane, the same pin again, and an arrow toward an
  edge the pane already reaches each still called `onLayoutChange` with an
  equal layout; a host that counts those calls (a revision number, an undo
  entry) now sees fewer.
- **BREAKING (behaviour): `onSetSizingMode` and `onAcquireSpace` follow their
  capability.** With `paneTitleBarControls.sizing` or
  `paneTitleBarControls.acquireSpace` off, calling them from a custom
  `renderTile` now does nothing, as `onToggleMaximize` and `onToggleCollapse`
  already did with their capability off. Both default to on, so only a host
  that turned one off and still calls it from its own chrome is affected: turn
  the capability on to keep the control.
- **The default tile dims an acquire-space arrow that would do nothing.** An
  arrow toward an edge the pane already reaches stays where it is, dimmed
  (`filter: opacity(0.38)` and `cursor-not-allowed`, and none of the hover or
  press response a live arrow has) and `aria-disabled="true"`, not `disabled`:
  it keeps its place in the tab order, and a press on it is swallowed (no drag
  starts, the layout does not change and `onLayoutChange` is not called). The
  answer is the router's, the one `canRun` gives for `{ kind: "acquire-space",
  leafId, direction }`, so the arrows follow the layout as panes move. The
  arrows draw none of the theme's resting classes, only their own, so the
  dimmed look is all a dimmed arrow gets. A collapse button on a pane outside a
  tab group follows the same answer; the router runs every collapse of such a
  pane (see Collapse beside a pinned pane), so it is drawn live. With
  `paneTitleBarControls.acquireSpace` off the whole group is still not drawn. A
  custom `renderTile` asks `handle.canRun(command)` for the same answer.
- **How a theme draws a refused header control: the renderer chooses between
  the theme's looks and never edits one.** A header control the router refuses
  gets its state's token (`controlIdle`, or `controlActive` when drawn
  pressed), then `controlDisabled`, then the renderer's dim. A live one gets its
  state's token, then that state's live-only token. Each token is applied
  whole, as written.
  - **Added (API) `TilingThemePaneHeaderTokens.controlIdleEnabled` and
    `controlActiveEnabled`:** optional tokens for what only a live control
    does, its hover and press classes and its pointer cursor, at rest and
    drawn pressed. They are added after `controlIdle` or `controlActive` on a
    live control and never on a refused one, so a refused control never
    lights up or presses in. `controlIdle` and `controlActive` are now the
    look a live and a refused control share. The three built-in themes move
    their hover classes from `controlIdle` to `controlIdleEnabled`; every
    live and refused control looks as before. Their `controlActive` had no
    hover or press classes, so they set no `controlActiveEnabled`.
  - **Added (API) `TilingThemePaneHeaderTokens.controlDisabled`:** an optional
    token with the rest of the look of a refused control. The three built-in
    themes set `cursor-not-allowed`, and a theme that omits it gets the same.
  - **The dim:** `filter: opacity(var(--hpt-control-dim, 0.38))`, added by the
    renderer after `controlDisabled`. A token sets the amount with
    `[--hpt-control-dim:0.5]`; **the value 1 turns the dim off**, so a theme can
    take over the whole look of a refused control with its token. The dim
    composes with the theme's own filter utilities (`drop-shadow-*`,
    `grayscale`, `brightness-*`, `blur-*`, also behind `dark:`, a breakpoint or
    a state): it reads their variables and is `!important`, so none of them is
    lost and none can undo it. It leaves the element's own `opacity` alone, so
    a refused control appears and disappears with its live siblings when a
    theme reveals its controls on the header's hover, the reveal written on the
    control itself included (`opacity-0 group-hover:opacity-100`,
    `scale-0 group-hover:scale-100`). While a refused control has keyboard
    focus the dim moves to its content, so its focus ring, background and
    border are drawn at full strength: a dimmed ring would fall below 3:1
    against the header in every built-in theme.
  - **The fact on the element:** a refused control carries
    `aria-disabled="true"`, and a live one does not. A theme may style it
    itself (`aria-disabled:` classes, or `[aria-disabled="true"]` in its own
    CSS), for example to guard hover classes it keeps in `controlIdle`.
  - **A theme that sets neither live-only token keeps its hover and press
    classes on a refused control, exactly as written:** they stay in
    `controlIdle` or `controlActive`, which a refused control keeps. Move them
    to `controlIdleEnabled` and `controlActiveEnabled` to have a refused
    control stay still.
  - **The arrows and the sizing keys take no theme token for their look.** An
    acquire-space arrow takes only `controlDisabled` when refused, and
    `controlFocus`; its hover look is the renderer's own and is drawn
    on a live arrow only, so a refused arrow never lights up, whatever the
    theme's other tokens say (only what the theme writes in `controlDisabled`
    or `controlFocus` reaches it). The sizing keys likewise take no theme token
    but `controlFocus`, and are never refused.
  - **What still clashes:** an `opacity-*` class in `controlDisabled` replaces
    a theme's reveal; a class of the theme that sets `filter` directly
    (`filter-none`, `[filter:…]`) is overridden by the dim; `backdrop-filter`
    is unaffected. The dim's `filter` makes a refused control the containing
    block of its `position: absolute` and `position: fixed` descendants, so
    such a child of a refused control, a badge for example, is placed against
    the control; `[--hpt-control-dim:1]` turns the dim's effect off but not its
    `filter`, so this holds with it too. While a refused control has keyboard
    focus the dim moves to its child elements, so bare text inside a control
    has no element to dim and would be drawn at full strength while focused:
    the default tile draws the glyph of every control it can refuse in a
    `<span>`. A theme that sets `controlFocus` and also keeps a
    `focus-visible:` class in `controlActive` gives a control drawn pressed
    both. The renderer joins the classes with tailwind-merge, so where two of
    the applied classes set the same property, the later one wins: there,
    `controlActive`'s.
- **The default tile's header controls draw a focus ring on keyboard focus.** A
  control reached with Tab (maximize, collapse, the sizing keys, the arrows,
  Group; live or dimmed) showed no focus at all: the chrome stylesheet removes
  the browser's outline and the built-in themes' control classes had no
  `focus-visible:` class. Each header control now draws the theme's
  `controlFocus` on keyboard focus, and each built-in theme sets it to the ring
  its own divider draws (`focus-visible:ring-2` and the divider's colour).
  Resting and hover looks are unchanged.
  - **Added (API) `TilingThemePaneHeaderTokens.controlFocus`:** an optional
    token with the keyboard focus look of the header controls. The renderer
    always applies it, whole, to every header control in every state (live,
    refused or drawn pressed), after its own classes and before the state's
    token, so a theme writes its own `focus-visible:` variants in it
    (`focus-visible:ring-2 focus-visible:ring-cyan-300/60`).
  - **A host theme that omits `controlFocus` behaves as in 26.12.3:** its
    `controlIdle`, `focus-visible:` classes included, is still applied whole
    to the controls that take it (collapse and maximize at rest), and
    `controlActive` to the ones drawn pressed (and to Group), so a
    `focus-visible:` class kept there still shows. The arrows and the sizing
    keys, which take neither, show the theme's focus only once the theme sets
    `controlFocus`.
  - **Known gap:** in clean-flat the ring on a focused sizing key measures
    2.88:1 against the sizing group's panel, under 3:1. It is fixed in the next
    release.
- **Keyboard focus shows under forced colors.** Forced colors (Windows High
  Contrast and the like) drop every `box-shadow`, so a `focus-visible:ring-*`
  draws nothing there, a focus frame drawn as a border colour is flattened to
  one system colour, and the chrome stylesheet removes the browser's outline:
  a header control, a tab, a divider, a spine segment or a pane reached with
  Tab showed no focus at all. With `chromeFocusOutline: "suppress"` (the
  default) every element that stylesheet strips, and every divider, now draws
  a 2 px outline in the system's `Highlight` colour on keyboard focus under
  `@media (forced-colors: active)`: header controls, tabs, dividers, spine
  segments, pane roots, and a button, link or `summary` a pane draws inside
  the tiling root. The outline is drawn inside the element, so a rail or tab
  strip that clips its overflow does not hide it. Nothing changes outside
  forced colors. With `"native"` the browser's own outline shows, as before.
- **BREAKING (behaviour): the default tile draws no collapse button on a pane
  inside a tab group.** A group member cannot collapse, so the button never did
  anything there; this holds for each tab of the group, a hidden tab shown
  maximized included. A pane outside a group keeps its button, and
  `paneTitleBarControls.collapse` still turns the button off for all.
- **BREAKING (behaviour): a key is consumed only when its command changes
  something.** A key whose command would do nothing (`Alt+digit` for the pane
  or workspace already shown, `Alt+[` / `Alt+]` with one pane, an arrow at the
  edge) is left to the browser. Move mode is still modal: it keeps its keys.
- **A command naming a pane, split or group that is not in the layout is
  refused.**
- **The end of a divider resize no longer reports a tree its last frame already
  reported.** A host that clamps or snaps the ratio keeps its own value (it was
  sent the dragged ratio again at the release), and one that applies the ratio
  gets one report fewer. The end still reports a frame that was not reported
  yet and any reconcile that changed the tree.
- **`group-tab-jump` (and `TilingRenderTileGroupContext.activateMember`) with a
  fractional or NaN number no longer throws** from `dispatch` or `canRun`; it is
  refused like any other number outside the group.
- **Focus moves only to a pane on screen**: a group's hidden member takes it
  only when the same command maximizes it (`focus-pane`, `reveal-tile` in the
  workspace shown). **Move mode starts only on a pane on screen** that has
  somewhere to go: not a hidden group member, not a pane behind a maximized
  one, not a lone pane.
- With a custom keymap that gives the move-mode chord to another action too,
  the move chord now takes the key while the layout is folded (and, as it
  moves nothing there, leaves it to the browser) instead of passing it to the
  other action.
- **Commands in one handler build on each other.** No type or export change;
  behaviour changes:
  - each command reads the layout, focus and maximize the commands before it
    asked for, until the renderer's next commit or the end of the synchronous
    run, whether or not the host has answered yet. `focus-pane B` then
    `toggle-maximize` maximizes B (it maximized the pane focused before);
    `focus-pane B` then `focus-pane C` from C ends on C (the second focus was
    not reported); `maximize B` then `restore` restores (the restore was
    refused); `maximize B` then `focus-pane C` maximizes C; a second split edit
    keeps the first (it undid it) and keeps a collapse made before it (it
    reported the pane collapsed, then expanded);
  - `canRun` inside a handler answers for the state the commands before it
    asked for;
  - in a workspace set each command also reads the set the commands before it
    asked for. After `switch-workspace` the next command acts on the workspace
    switched to; before this change, an edit of its split landed in the
    workspace left, and a `toggle-maximize` maximized a pane of the workspace
    left. `focus-pane B`, a switch away and back now ends on B; before, it came
    back with the focus held before B. The arrival's focus and maximize are
    reported at the switch, reason `"switch"`, after `onWorkspacesChange` and
    `onWorkspaceSwitch` and before the next command's reports, and not again
    at the commit; what a workspace was left with in the handler is what it
    comes back with later; a pane moved out of the workspace on screen is no
    longer focused or maximized for the next command, and its `"stale"`
    reports are made then, once, also for a host that ignores them;
  - the arrival's reports do not depend on the host's answer: a host that
    refuses or ignores a command's switch still gets them, then a `"stale"`
    focus report when it draws the workspace it stayed on and that workspace
    does not hold the focus it took. Before, it got neither;
  - the commit knows a command's set by identity: a host that applies a copy
    of it (`{ ...next }`) instead of the set it got is told the arrival again
    at the commit, and a `"stale"` value it ignored again;
  - a host that dispatches from inside a report (`onFocusedLeafChange`,
    `onMaximizedLeafChange`, `onLayoutChange`, `onWorkspacesChange`) builds on
    that report;
  - a host that refuses a change may see it again in a later report of the
    same handler; the next handler reads what the renderer committed. A
    controlled host that ignores a layout report is never sent it again when
    motion settles: the settle after a move (`LAYOUT_RECONCILE_IDLE_MS` later)
    normalizes the layout the host holds, but only once the host holds the
    layout last reported. A host that has not applied it yet, because it
    commits later than the idle time, is no longer sent a normalize of its
    older layout, which undid the edit. Two things follow: a host that ignores
    a report is no longer sent a normalize of its own unreconciled layout (it
    was), and a host that clamps or edits the report, or changes its layout
    within the idle time, is left as it is until the next report;
  - not chained: a command after an `await` or in a later event; what a
    command reads from the drawn page (document focus, measured sizes), so
    after a switch in the handler a command that measures the new workspace
    or moves document focus into it reads the workspace still drawn; after a
    switch to an empty workspace only workspace commands run until the
    commit;
  - a pane dropped on a workspace tab, or carried there by a spring-loaded
    tab, is part of the chain too: a command later in the same handler, or one
    the host dispatches from `onMoveLeaf`, builds on the moved set. The drop
    reports `onWorkspacesChange`, `onMoveLeaf`, then `onWorkspaceSwitch` and
    the arrival's focus and maximize (reason `"switch"`), and the commit
    reports the arrival no more; what the workspace it left comes back with
    is what it was left with in the handler; a drop that stays reports a
    moved-away focus or maximize at once (reason `"stale"`), not at the
    commit;
  - the title-bar and divider controls (maximize, collapse, sizing, acquire
    space, the arrow-key divider nudge) build on a layout and a maximize asked
    for earlier in the handler: `maximize B` then B's maximize button restores
    (it kept B maximized). A title-bar callback a custom tile holds across
    renders acts on the state of the call, not of the render that made it;
  - the default pane tile reports a `focus-pane` once; it reported the focus a
    second time when the command moved keyboard focus into the pane.

### Phones

- **A pane's vertical overscroll never reaches a page with nothing to
  scroll.** When a gesture starts (`pointerover`, `touchstart`), the renderer
  root gets `overscroll-behavior-y: contain` if no scroll container above it
  can scroll, and nothing otherwise, so a long page or a scrolling host still
  scrolls. Your own `overscroll-behavior-y` on the root wins, the document's
  own `overscroll-behavior` and `overscroll-behavior-x` are untouched, and
  nothing is contained inside a frame. Nothing changes in the server's
  markup. A theme's `root.container` must stay `overflow: hidden`, not
  `clip`, for the rule to apply.
- The README and the docs name the phone recipe: `100dvh` sizing with a
  `100vh` fallback, and a first layout for a server render that needs no
  measure (the focused pane maximized while hydrating).

### Fixes

- **A drag held still stays a drag.** A pane held without moving, with the
  button down and over no drop, for example parked on a workspace tab after a
  spring load switched the set, was cancelled once the drag idle deadline
  (`dragRecovery.maxDraggingIdleMs`, 5100 ms by default) passed. A lost pointer
  capture with the button down cancelled it too. The idle watchdog now ends
  only a drag whose pointer is no longer captured, and a lost capture with the
  button down is taken back (once between two moves; if that throws, the drag
  ends, even over a seated drop). A drag ends on release, pointercancel,
  Escape, a window blur, a hidden page, or the held pane leaving the layout; a
  blur, a hidden page and a lost capture with the button up do not end it
  while a drop is seated or latched. The cost: a release
  the browser never delivers while it still holds the capture now waits for
  the next pointer input or Escape instead of the deadline.
- **A layout edit after an ignored one reports collapse changes against the
  host's layout.** With a controlled host that ignored a layout report, an
  edit in a later handler compared collapse flags with the ignored layout and
  reported a pane expanded that the host had never collapsed
  (`onPaneCollapsedChange`). It now compares with the layout the host holds.
- **A pane's render args follow the props at once.** A tile seated in a
  second workspace reports its new `seatCount`, and a switch to a workspace
  that draws the same tree reports the new `workspaceId`, without waiting for
  another change. The hover diagnostics (`onLiveHitLogChange`) report the
  `interaction.dropHitZoneGeometry` in effect, not the one the page started
  with.
- **A render React throws away leaves nothing behind.** A render that is
  interrupted or suspends (a transition, a lazy pane) no longer leaves its
  callbacks or values for the next event: a handler reads what was last
  committed, so a key pressed while a transition waits calls the
  `onLayoutChange` on screen, not the one of the waiting render.
- **`useTilingWorkspaceSetController` no longer loses an action run in a
  transition.** An action called inside `startTransition`, then a render
  without it (an urgent update), then another action: the second `onCommit`
  set now builds on the first one instead of dropping it.
- **A switch right after a create lands where it was asked, and a swipe keeps
  its listeners through a render React throws away.** With
  `useTilingWorkspaceSetController`, `switch(id)` called right after
  `create()`, in the same handler or while a transition holds the create, now
  switches: to a workspace just created (before, it was not found and nothing
  happened), or back to the one that was active (before, the new workspace
  stayed active). A workspace or fold swipe whose config changed in a render
  that was then interrupted or suspended no longer drops its touch and wheel
  listeners at the next render with the earlier numbers, so a swipe in
  progress keeps going.
- **A pane kept mounted out of sight rests on what was last drawn.** With
  `paneIdentity: "stable"`, a pane parked for an inactive workspace
  (`inactiveWorkspaces: "keep-mounted"`) or waiting where the frame draws no
  place for it no longer takes its props from a render React threw away (a
  transition that suspended): its `paneWidthPx` and its callbacks are those
  of the last render that was committed.
- A maximize or restore that shows or hides the tab strip glides again, as
  26.11.3 promised, instead of snapping.
- **A maximized pane the host removes while it is held is reported once.**
  Lifting the maximized pane (or a tab of its group) reports
  `onMaximizedLeafChange(null, "input")`. If the host then removed that pane
  before the drag ended, the cancel gave the maximize back and reported
  `(id, "input")` for a pane that was gone, followed by `(null, "stale")`. The
  give-back now happens only for a pane still in the layout, so the host sees
  the lift's report alone. This holds whether the host passes
  `maximizedLeafId` or leaves the renderer to hold it.

### Maximize

- **BREAKING (behaviour): a pane carried into a maximized workspace by a
  spring-loaded tab shows that workspace's whole layout while the pane is
  held.** This reverses the 26.12.3 line "A drag carried into a maximized
  workspace by a spring-loaded tab keeps that workspace's maximize, as
  before." The places the drag offers there can be seen from the first frame
  of the arrival. The arrival and the lift are one step, so nothing is
  reported for the maximize as the pane arrives. A drag changes a maximize
  only where it leaves a pane: a workspace in which the pane is dropped on a
  tile, or which a spring-loaded tab carries it into and where it is left, has
  no maximize afterwards, Escape there included. A drop on a workspace's tab
  (no spring load) keeps that workspace's maximize, as before, and with
  `followMovedLeaf` it is drawn from the first frame there. Where the drag
  leaves no pane (a release over the pane's own place, a declined claim, a
  host's claim of the held pane, a carry the host puts back), the maximize is
  drawn again from the first frame of the settle and reported
  `(id, "input")`, unless its pane is gone or a newer maximize replaced it. A
  workspace the pane only passed through keeps its maximize, and so does the
  workspace the drag began in while its maximized pane stays there; a pane
  carried back there and left clears it. While a pane is held no pane is
  drawn maximized, including a maximize a command or the host makes
  meanwhile: that one is drawn once the drag ends. One case is left as it is:
  a maximize made while the pane is held, and then a drop in that workspace,
  places the dropped pane under that maximize. A workspace that folds at the
  current size now takes a drop (see Folds).

### Motion

- hypr-tiling now uses motion 26.12.6, which adds `LayoutMotion.rebase`: the
  frame the panes are measured in moved, and no pane moved on screen.

### Folds

- **The folded layout is placement's.** The renderer draws a layout with
  `config.fold` from placement's `layoutSplitTree` with its fold, the same
  function that lays out the tree everywhere else, instead of a planner of
  its own. What folds, which side opens and where every pane sits are
  unchanged at every size (checked case by case against the recorded plans
  of the previous release, flip previews included). `resolveFoldPlan` and
  its types keep their shape. With `config.fold` off nothing changes.
- **BREAKING (behaviour), look: spine segments share the rail as the layout
  cuts it, and a long label is cut.** A rail is cut by the panes each fold on
  it hides, 2 px apart, and each segment is drawn at that rect: a rail with
  three panes on it gives each a third. A segment no longer grows to fit its
  label and the rail no longer scrolls; a label longer than its segment ends
  in an ellipsis, and the whole title stays the segment's tooltip and
  accessible name. Where many panes share a short rail a segment can be
  under 44 px: it keeps the layout's rect, so what is painted is what a tap
  or a pointer hits.
- **Fixed: a pane carried into a workspace that folds at this size can be
  dropped on the panes drawn open there, maximized workspace or not; the drop
  lands where the preview showed.** The drag hit-tests and judges the layout
  as drawn, folds included, with the fold order it is drawn with, and the
  drop commits the order its preview was laid out with, so the frame after
  the drop is the preview. Before, every place over such a workspace was
  refused, and the drag read the unfolded layout: at 844 × 390 a pane drawn
  open could be off by hundreds of px from where the drag looked for it, and
  a pane drawn as a spine was hit-tested as open.
- **Fixed: with folding configured and nothing folded, a drop near a pane's
  edge no longer lands on its neighbour.** The drag reads the layout the
  renderer draws with the fold's floors, not one laid out without them.
- **A spine takes no drop.** Over a rail nothing is offered, no place is
  shown and the held pane keeps its look; a pane the drag's layout folds is
  refused.
- **BREAKING (behaviour): a mouse or a pen picks up a pane drawn open while
  the layout folds.** This reverses "Moving a pane is off while the layout
  folds" (26.11.13) for those pointers. **A phone cannot pick up a pane while
  the layout folds yet:** a touch on a title bar there is left to the browser
  and the fold swipe, since a sideways swipe on a title bar is how a fold
  turns. A pane carried in (by a mouse, a pen, or a touch drag that started
  where nothing folded) can still be dropped. Keyboard moves stay off while
  the layout folds, and a keyboard move running when the layout comes to fold
  ends. A custom tile's `isRearrangeEnabled` stays true while the layout
  folds, for touch too, though a touch does not pick up there.
- **Added: `isTouchRearrangeEnabled` on the props a custom tile gets.** It is
  false while the layout folds, so a custom handle can set
  `touch-action: none` only while it is true and leave the fold swipe to the
  browser otherwise. A host that reads only `isRearrangeEnabled` keeps
  working; absent, it counts as `isRearrangeEnabled`.
- **Fixed: `TilingDragHandle` leaves a touch to the fold swipe while the
  layout folds.** It sets `touch-action: none` unless the pane's
  `isTouchRearrangeEnabled` is `false`; before, a host using it blocked the
  swipe on its handle. Its `pane` prop now also reads
  `isTouchRearrangeEnabled` (optional).
- **Added: `data-hpt-drag-spine` on the viewport** names the pane whose spine
  segment a held pane is over, where the rail is scrolled to, and is removed
  when the drag ends.
- **BREAKING (behaviour): a carried pane may be held as a strip, and the
  layout refolds around it at the end.** While a pane carried in on a
  spring-loaded tab is held, the workspace keeps the sides it showed before
  the pane came, so the carried pane may sit on a spine; at the drop, or when
  the carry is cancelled (Escape), the layout folds once around it, with the
  carried pane open.
- **Which side of a fold opens follows the panes you focused, in order.**
  The renderer keeps its own order of panes for the folds, apart from the
  focus history: each focus change moves the focused pane to its front, and
  a drop sets it to the order the preview was laid out with. So focusing
  another open pane after a drop turns no fold.
- **Added: `fold.spineSegments` (`"shrink"` | `"scroll"`, default
  `"shrink"`) and `fold.spineSegmentMinPx` (default 44, read under
  `"scroll"` only).** Under `"shrink"` a rail's segments share its length,
  as before. Under `"scroll"` no segment is shorter than `spineSegmentMinPx`,
  and a rail whose segments then run past its box is a native scroll
  container along its edge; the drag reads the rail where it is scrolled to.
  A label is cut the same way in both. A scrolling rail across the layout
  scrolls left to right on a right-to-left page too, so its segments sit where
  the layout put them; each label keeps its own direction.

## 26.12.3 — 2026-12-04

A pane never glides from a place that was never painted: not after a
workspace switch, the first mount, a resize or a new pane. A master-stack
whose split gets a new id keeps its panes where they are, and so does a group
in a split, so their iframes keep their page. A layout that doesn't fit a
small window is kept and comes back when the window grows.

### Motion

- hypr-tiling now uses motion 26.12.4 and placement 26.12.4. Placement's
  breaking change (a pin is a form's `level`, `RANK_LEVEL` removed) is in its
  bar and stack API, which hypr-tiling does not use; its tiling API is
  unchanged.
- A pane dropped after the pointer rested on a slow page, where no frame was
  drawn, no longer arms a spring-loaded workspace tab on the release alone:
  the drag intent counts none of the time no frame drew (motion 26.12.4).
- **BREAKING (behaviour): a pane never glides from a place that was never
  painted.** When a pane is put in place without a glide, a change that lands
  before the next frame now puts it at its new place at once. This used to
  hold only after a workspace switch. It now also holds after the first
  mount, after the container is resized, and after a new pane appears (the
  new pane still pops in). The rule now lives in motion, and hypr-tiling's
  own copy of it is gone. A pane held by a divider or the pointer, and a pane
  dropped from its lifted look, still glide from where they were drawn, also
  when the change comes before the next frame.
- After a workspace switch, a pane that appears before the first frame of the
  new workspace no longer pops in. This includes the panes beside a pane
  moved in with the switch, which used to pop in. A fold still slides
  nothing before that first frame.

### Panes keep their state

- **A master-stack keeps its slot elements when its split gets a new id**, so
  its panes stay where they are: no iframe reloads, with or without
  `moveBefore`. A reorder in the same update moves only the panes a reorder
  alone would. The switch from slot to stable pane identity keeps the slot
  elements too, a reorder in the same update included (the panes themselves
  still mount again there, as before). The renderer keeps a master-stack's
  slot keys by its place in the tree, and only for what it last drew.
- **A group in a split keeps its tabs' panes in place when it gets a new id**,
  even after its tabs were reordered: no iframe reloads, with or without
  `moveBefore`. Its member places keep the order they were first drawn in, by
  the group's place in the tree. A group that is a master-stack slot still
  gets a new slot element with a new id; its panes move there as on any slot
  change. The order of the stable pane pool is now kept per commit too: a
  render React throws away no longer changes it.

### Layout repair

- **BREAKING (behaviour): the repair never replaces a tree for its size.**
  `repairLayout`, and the renderer's repair after a divider drag, a drop or a
  keyboard move (and the idle settle after them), used to swap a tree for the
  fallback or the default layout when a pane came out under 1 px and the
  other tree fitted: for example a stack of panes in a window a few dozen
  pixels tall. The panes then lost their groups, and a collapsed pane
  collapsed along the other axis. Now a tree is rebuilt only when its tiles
  are broken (empty, duplicate, missing or unknown). A tree that doesn't fit
  the window is kept with its groups, pins and collapses, drawn as small as
  it gets, and comes back as it was when the window grows, as the loaders
  already did. Where a split's ratio decides it at the small size, the repair
  still stores the ratio it is drawn at there. The 26.12.0 lines "a tree
  rebuilt for its geometry keeps each tile's collapse" and "A tree is rebuilt
  for its geometry only when the rebuilt tree fits" no longer apply.
- **BREAKING (behaviour): `LayoutTileIntegrityReport.requiresRebuild` is the
  tile check only**, with or without a container size: it is true exactly
  when the repair would rebuild the tree. A zero-area or overlapping pane
  sets `hasZeroAreaLeaf` / `hasOverlappingLeaves` and still makes `ok` false
  at that size. Code that reset a layout on `requiresRebuild` with a size no
  longer resets it for its size. `requiresRepair` is no longer true only
  because a pane is under 1 px: it is true where the repair would change a
  ratio, a pin or a tile.

### Moving panes

- **(behaviour) Every pane under a split with a child static along it and no
  pixel size can be moved and takes a drop.** Such a split is laid out by the
  ratio (26.12.2), so a drag, move mode and the `swap-panes` and
  `insert-adjacent` commands no longer treat the whole subtree as statically
  sized. A statically sized pane or tab group itself still takes no drop and
  is never moved.

### Maximize

- **BREAKING (behaviour): lifting the maximized pane, or a tab of its group,
  restores the maximize.** The drag is drawn over the restored tree, so the places it
  offers can be seen, and every pane of the tree is shown while the pane is
  held and while a drop or a host's claim settles. The lift reports
  `onMaximizedLeafChange(null, "input")` once, and the tree stays restored
  after a drop. A cancel (Escape, a release over the pane's own place, a
  declined claim) changes nothing: the same pane is maximized again from the
  first frame of its settle, reported with `"input"`. A maximized tab its
  group did not show stays the group's shown tab while it is held. A
  controlled host that keeps its maximize sees the restored tree while the
  pane is held. The held pane keeps the size it had when it was lifted, as in
  every drag. A drag carried into a maximized workspace by a spring-loaded tab
  keeps that workspace's maximize, as before. Before, the drag ran over the maximized pane: the places it
  offered were hidden, a drop maximized the pane at its new place, and only a
  drop the host claimed showed the restored tree while it settled.

### Folding

- **A group pinned shorter than its panes need is now drawn at that need**
  where its neighbour leaves room, instead of squeezing the panes inside it.
- **A pane pinned under its floor counts at its pin in the layout too**, as
  the fold plan already counted it, so its neighbours get the room it does not
  use. A collapsed pane's title bar is exact only in the dimension it
  collapsed in; its pin in the other dimension is an ordinary pin.
- **In nested layouts a group that had to fold beside a single pane, although
  the room was there, now stays open**: each side of a split is sized again
  for what its neighbour actually uses.
- **A stack too short to show both its panes counts as one**: where panes
  are stacked across the row being judged and the height (or width) holds
  only one of them, the fold plan counts the one it can show, so no split
  folds for panes it cannot show.

## 26.12.2 — 2026-12-01

hypr-tiling now uses placement 26.12.0's split rules for its layout, its
renderer, its dividers and its repair. Where a layout fits, a pane keeps its
minimum size exactly, except a pane pinned below its minimum, a pane at a
pinned length across a split, and the panes of a pinned group narrower than
they need (outside master layouts). A pinned pane narrows when the window gets
too small for it and its neighbour and comes back when the window grows. In a
window too small for its layout the panes shrink together.

A master-stack reorder now keeps a pane's iframes where the browser has
`moveBefore`, as every other move does. A maximize moves no pane at all: the
maximized pane is drawn from its own place, so its iframes keep their page
without `moveBefore` too (Safari, iOS; measured in Chromium with it taken
away).

### Layout

- **BREAKING (behaviour): a pane lands at its floor.** A divider stops where a
  pane reaches its minimum size: up to half a gutter from where it stopped
  before, and further beside a nested group. hypr-tiling no longer adds 2 px
  and half a gutter to a floor. Where the layout fits, no pane is drawn under
  1 px.
- **BREAKING (behaviour): a pinned pane gives way only as far as its
  neighbour needs.** It narrows smoothly as the container shrinks, down to its
  own minimum size, and returns to its pin as the container grows. A pane whose
  minimum size is 0 can narrow to a 1 px sliver beside a neighbour that needs
  nearly the whole box. A pin below the pane's minimum size is drawn at the
  pin, as before. It used to keep its pin and leave its neighbour under its
  minimum, or fall back to the ratio.
- **BREAKING (behaviour): a pin across a split is drawn no larger than its
  box.**
- **BREAKING (behaviour): a split that doesn't fit shrinks both sides in
  proportion** to what each needs, instead of falling to equal halves.
- **BREAKING (behaviour): a pane static along a split without a pixel size**
  is laid out by the ratio, as `resolveLayoutGeometry` always reported, and
  gets a divider beside it.
- **BREAKING (behaviour): a collapsed pane is drawn at its title bar** even
  where its split doesn't fit; its neighbour takes what is left. This retracts
  26.12.0's "a collapse that doesn't fit its split is laid out by the ratio".
- **BREAKING (behaviour): a pane is drawn at its pin only where a split lays
  it out.** A pinned pane that is a master slot, a group member or the whole
  layout fills its box, as `resolveLayoutGeometry` always reported; it used to
  be drawn at its pin, although 26.12.0 said pins inside a master split are
  not drawn. The open side of a fold fills its box too, where it used to keep
  a pin across. A pane static across a split without a pixel size fills its
  box across, where it used to take its content's size.
- This replaces 26.12.0's "floors are a best effort: a pane at its floor can
  land up to half a gutter under it".
- `resolveLayoutGeometry` reports what the renderer draws under these rules.
- **BREAKING (behaviour): directional focus reads the tree's shape only.** The
  arrows pick the next pane from the tree's halves. A split's gap, a pin and a
  collapsed pane no longer move that choice, so in a tree that has them an
  arrow can now land on a different neighbour.

### Folding

- **BREAKING (behaviour): with folding on, no open pane is drawn under its
  floor, and a divider stops there.** A pane has one floor while
  `config.fold` is set: the larger of what the host asks for before it folds
  (`minBBoxPx`, the split's `minPaneSizePx`, `minPanePx`, the config's
  `minPaneSizePx`) and its resize floor (the title bar, `collapsedExtentPx`,
  or its body floor with `resizeFloor: "body"`). The plan counts it, the
  drawing draws it and a divider stops at it: for most hosts that is the fold
  floor, not the title bar. A split with `minPaneSizePx: 0` opts its panes out
  down to the title bar, not to nothing. The 26.12.1 notes' "a resize floor
  larger than the fold floor can still hold a divider back" no longer holds:
  that floor is part of the one floor.
- **BREAKING (behaviour): a kept split is drawn where you set it.** A split
  the plan keeps is drawn from its stored ratio, as placement decides any
  split, on the needs the plan counted for its sides. A divider starts where
  it is drawn, lands where you release it, and moves only as far as a side's
  need asks; a press that doesn't move stores nothing.
- **A divider never folds or unfolds anything.** What folds depends on the
  layout, the container and the config only: each split is judged at the
  length the split around it counted for it, not at the box its divider gave
  it. So in some nested layouts a fold can come one step sooner than before.
- **A pinned pane narrows for its neighbour before anything folds.** A pane
  pinned along a split counts at the smaller of its pin and its floor, so it
  gives way down to that floor before the split folds (a pane pinned 226 px
  wide beside a plain one in a 390 px window shows both, at 188 and 180 px).
  A collapsed pane's title bar counts exactly. A split pinned along its parent
  counts at its own needs up to the pin; one pinned shorter than its least
  need is still drawn at the pin.
- **A spine counts where it is drawn.** A pane or split pinned across, long
  enough to span its box whatever the dividers around it, no longer stops a
  fold's spine from joining a rail in the count. One pinned shorter is counted
  off the rail, so a spine is never counted free where it is drawn with its
  cost.

### Repair

- **BREAKING (behaviour): the repair no longer drops a pin because of a
  size.** It drops one only for a reason that has no size: two pinned
  siblings, or a pin under 1 px. This retracts 26.12.0's "such a pin is lost to
  a window that was once too small". As before, where a pane would be drawn
  under 1 px at a size and the default tree fits there, the repair (but not a
  loader) still swaps in the default tree.
- **BREAKING (behaviour): the repair stores the ratio a split is drawn at**
  where that ratio decides the split, including a squeeze (where it stored 0.5
  before). A split a pinned or collapsed pane decides keeps its stored ratio,
  so the pin comes back to where the user left its neighbour.
- **BREAKING (behaviour): fill slack means a box narrower than its gutter.**
  `hasFillSlack` and `measureLayoutFillSlackPx` now report only a split whose
  box can't hold its gutter: the layout itself leaves no other empty room (two
  collapsed siblings leave theirs on purpose and are not counted).

### API

- **BREAKING (API): `renormalizeFlexibleRatios`, `FlexibleRatioChild`,
  `shouldRenderSplitDivider` and `SplitBoundaryStaticFlags` are removed** from
  `@n-uf/hypr-tiling/engine`: they described the old split model.
  `resolveLayoutGeometry` gives a split's ratio in effect.
- **BREAKING (API): `TilingFoldPlan.fittedRatios` is removed.** The ratio each
  kept split is drawn at is in `plan.splits` (`TilingSplitGeometry.ratio`).
- Depends on `@n-uf/motion` and `@n-uf/placement` 26.12.0.

### Panes keep their state

- **A master-stack reorder, rotate or swap keeps the panes' iframes** in
  Chrome, Edge and Firefox. React used to move the slot itself, which reloaded
  an iframe in every browser. Now a slot that changes order gets a new element
  and its pane moves there the way every other move does. In Safari and on
  iOS a master-stack edit reloads at most as many iframes as before, and moving
  the last of three slots to the front (`abc` to `cab`) reloads one where it
  used to reload two.
- **A maximize moves no pane, the maximized one included.** The maximized pane
  used to move into a container of its own and back, so without `moveBefore`
  (Safari, every browser on iOS) an iframe in it reloaded on the maximize and
  again on the restore. Now each split, master-stack and group above it gives
  it the whole viewport and hides the rest in place, so it keeps its iframes,
  state, offsets and focus whether or not the browser has `moveBefore`
  (measured in Chromium, with it and with it taken away: two reloads before,
  none now). It is drawn as before, pinned and content-sized panes too. What
  it covers keeps the `paneWidthPx` it has at rest, on a folded layout too. In
  slot mode (`paneIdentity: "slot"`) the maximized pane now keeps its instance
  as well.
- **BREAKING (behaviour): the tree stays shown while a pane is maximized.** The
  maximized pane stays in its place in the tree and what it covers is hidden
  there; nothing is drawn beside the tree any more. The `[data-hpt-maximized]`
  wrapper is gone and `[data-hpt-tree]` is no longer `display: none`: find the
  maximized pane by its leaf, and what it covers under `[data-hpt-undrawn]`.
  Host CSS or tests that relied on the old markup must change.
- **A renderer drawn into another window's document keeps its panes' scroll
  offsets.** With the renderer in an iframe or a popup and the code running in
  the opener, every scroll there was ignored, so a pane that moved came back
  at the top. A scroll made there before the renderer's first update is still
  missed.

### Workspaces

- **A pane parked over a workspace tab springs there even where the browser
  coarsens its clock.** With `springLoad` on, the dwell timer could fire a
  fraction of a millisecond before the clock said the dwell was over; the
  drag then stayed parked until the pointer moved to another tab. It now waits
  out the rest and switches.

### Controlled focus and maximize

- Under React's StrictMode (development builds), a change that lands after a
  return from an empty workspace and before its first painted frame no longer
  glides.
- Docs: an uncontrolled renderer reports its first focus at mount with the
  reason `"stale"` (it holds no pane yet); a controlled `focusedLeafId={null}`
  is never reported. Since 26.12.1.
- Docs: a `reveal-tile` that switches workspace reports the revealed pane when
  the switch applies (reason `"switch"`), not when the command runs, so a host
  that has not applied the switch yet hears nothing until it does. Since
  26.12.1.

## 26.12.1 — 2026-12-01

On a server-rendered page each pane now mounts twice at load, and from then
on keeps its state through every drag. A pane keeps its state while another is
maximized or while it sits behind another tab, and keeps running there: pause
it while `isHidden` is true. A pane keeps its scroll offsets and keyboard focus
when it moves, and where the browser has `moveBefore` (Chrome, Edge, Firefox) its
iframes too on every move the renderer makes; in Safari and on iOS an iframe in a
pane still reloads when the pane moves. A workspace
comes back as you left it, for controlled hosts too: the focus and maximize
callbacks now fire when a value goes stale and on a workspace switch, and say
why. A custom pane the renderer can't find logs a development warning. With
folding on, the layout keeps open the most panes it can, so where every pane
can be given its fold floor nothing folds and pane drag stays on.

### Folding

- **Pane drag is on in many more folding layouts.** Drag is off while
  anything folds. A split used to fold in many layouts where every pane could
  have had its fold floor; now nothing folds there (unless a resize floor
  larger than the fold floor holds a divider back), so drag stays on.
- **BREAKING (behaviour): a split with a split inside it needs more room to
  stay open.** With `config.fold` set, the layout keeps open the most panes it
  can keep on their fold floors, whichever pane is focused: a split folds only
  when that shows more panes than keeping it, counting what the splits inside
  it can fold, and on a tie it stays open. So in some layouts one or more
  panes fewer are open than before (most lose one), and in many more, more
  panes are open. An open pane is no longer drawn under its fold floor because
  a split inside its column folded.
- Where every pane can be given its fold floor, nothing folds: a divider is
  drawn moved as far as that needs, from where it is drawn, and the stored
  ratio is unchanged. Resize floors larger than the fold floors can still hold
  a divider back.
- What folds still depends on the layout and the container only; focus
  chooses which side of a fold shows. A tap on a spine or a swipe changes the
  layout only inside the split it turns, and its preview plans only that
  split again.

### Panes that aren't shown

- **BREAKING (behaviour): a pane that isn't shown stays mounted and keeps
  running.** In stable mode a pane hidden behind a maximized pane, or behind
  another tab of its group, used to be unmounted. It now stays mounted in its
  own place, hidden by `display: none`, and its effects, timers and media go
  on: a playing video stays audible, a poll keeps polling. Pause them while the
  new `isHidden` prop is `true`. A hidden pane has no layout box: a
  `ResizeObserver` reports 0 × 0 and then its size when it shows, and an
  `IntersectionObserver` reports it as not intersecting. The document holds the
  DOM of every pane the layout holds and has shown, with no limit, so a query
  such as `querySelectorAll("[data-leaf-id]")` in a host's tests now finds the
  hidden ones too. `renderTile` is called for panes that aren't drawn (and
  again only when what they show changes). In return a hidden pane comes back
  as the same instance, with its state and scroll offsets, and an iframe in it
  doesn't reload. Before, each came back as a new mount with its state lost,
  although the docs said the instance survived. A pane never shown is still
  not mounted, and a pane unmounts when its tile leaves the layout.
- **BREAKING (behaviour): the renderer's tree is inside one more element.**
  The tree is always rendered inside a `display: contents` element (hidden
  while a pane is maximized, with the maximized pane drawn beside it), and a
  stable group puts each tab in its own `display: contents` element. Nothing
  is laid out differently, but host CSS or tests that select the tree by
  structure (`>`, `:first-child`, `firstElementChild`) must change.
- **New `isHidden` on `renderTile`'s props** (optional): `true` for every way a
  mounted pane isn't visible (behind a maximized pane, an inactive tab, a
  folded side, a kept-mounted inactive workspace, a dragged pane with no place
  yet). A pane a fold swipe pulls in stays hidden until the swipe commits.
- **Keyboard focus never stays in a pane as it is hidden.** It moves to the
  pane shown in its place: the tab now shown, else the maximized pane.
- **Docs corrected:** folding a pane into a group kept the instance of the pane
  folded in, but the pane it joined became an inactive tab and unmounted. Both
  are kept now.

### Scroll offsets across moves

- **A pane keeps its scroll offsets through a drag and every other move.** The
  browser resets the scroll offset of a node that is removed and inserted
  again, and a stable pane's node is moved: into the lifted layer and back, to
  another slot, into the hidden pool. The renderer now reads the offsets of
  the pane's scrollers before each commit and writes back, before paint, the
  ones the move reset (`scrollTo` with `behavior: "instant"`, so a
  `scroll-behavior: smooth` scroller doesn't animate from the top). An offset
  the pane set itself is left alone. Measured in Chromium.
- **An iframe in a pane is kept through the renderer's moves where the browser
  has `Element.moveBefore`** (Chrome and Edge 133+, Firefox 144+, and their
  current Android versions). Every move the renderer makes
  goes through it: a drag's lift and drop, each slot the snap preview settles
  the pane into and out of, a swap, a group fold, a maximize. Where React
  deletes the element that holds a pane (the held layer at the drop, a slot that
  goes), the pane is taken out first, so it is never removed. Measured in
  Chromium: 0 iframe reloads in a drag, a snap drag across three slots (6 before)
  and a swap. Not covered: a reorder of keyed siblings React makes itself (a
  master-stack reorder) still reloads the iframe, in every browser. Without
  `moveBefore` (Safari, every browser on iOS, older Android Chrome and WebViews)
  a moved pane is removed and inserted as before, and its iframes reload. This
  is feature detection, not an option. Earlier notes said iframes were always
  kept, then always reloaded; this replaces both.
- **Keyboard focus in a pane is kept through a move,** in every browser: where
  the browser keeps the move it never leaves; elsewhere the renderer puts it
  back on the same element after the commit, without scrolling (after a touch
  drag, on the pane root, so the on-screen keyboard doesn't open). The pane's
  `onFocus` doesn't take that as the user's choice. Before, focus went to the
  document body at the lift and stayed there.

### Server-rendered pages

- **BREAKING (behaviour): on a server-rendered page each pane's effects run
  twice at load.** `paneIdentity: "auto"` (the default) now switches from
  in-place panes to stable identity inside the hydration commit, before paint
  and before any input. So a fetch on mount is sent twice, an iframe loads
  twice, and a scroll offset, typed text or a selection inside a pane from
  before the script loaded is lost at that moment. Keyboard focus inside a
  pane moves to the new pane's root. In return a drag, a swap or a group fold
  keeps the pane's state from then on, as on a client-only page. The server
  HTML is unchanged. A pane can tell its two mounts apart (the README's
  server-rendering recipe). Pass `paneIdentity="slot"` for in-place panes;
  pages that switched to `"stable"` after mount by hand can drop that code.
- **BREAKING (behaviour): a change of `paneIdentity` at run time is
  honoured**, and remounts every pane once. It used to be read on the first
  render only.

### Controlled focus and maximize

- **BREAKING (behaviour): `onFocusedLeafChange` and `onMaximizedLeafChange`
  now fire when the renderer would draw something other than what you hold:
  when a value goes stale, and on a workspace switch.** A host that logs, saves
  or routes on them sees new calls, among them `onMaximizedLeafChange` with a
  non-null id it did not ask for. Each call now says why (see below), so such
  a host can tell these from a user's action.
  - **A stale value.** When a held id can no longer be drawn (its pane left the
    layout), the renderer draws none for it and reports a replacement once,
    before paint: the first pane in reading order for focus, `null` for
    maximize. In 26.12.0 the focus report repeated on every render, and a stale
    maximize was not reported at all (a maximize set ahead of its pane stayed
    set). An uncontrolled renderer clears its own stale maximize the same way.
  - **A workspace switch (set mode): a workspace comes back as you left it.**
    The renderer remembers what each workspace last drew, its focused pane and
    its maximized pane or none, for controlled hosts too. A value you carried
    in from the last workspace is replaced by what the new one remembers,
    reported once before paint; a maximize is never carried in (a workspace
    not left maximized comes back with nothing maximized, as an uncontrolled
    renderer already did). In 26.12.0 a host that applied every report
    came back to the workspace's first pane, and its maximize came back only
    if it had never cleared it. A value you set in the same render as the
    switch is kept; one you keep unchanged on purpose looks carried and is told
    the remembered pane. An uncontrolled renderer now reports its own restore
    too. The memory lasts while the renderer is mounted.
  - Apply every report and you see what an uncontrolled renderer shows. While
    a focus is stale the layout does not move, and a change that lands after a
    switch but before the first frame of the new workspace is painted does not
    animate (no glide, no fold slide), so the first frame shown is the last.
- **BREAKING (behaviour): `focusedLeafId={null}` means nothing is focused**, as
  documented. It used to fall back to the first pane and report it.
- **The change callbacks say why they fire.** A second argument,
  `TilingControlledChangeReason`: `"input"` (a press, a key or a command),
  `"stale"` or `"switch"`. One-argument callbacks still fit.
- A press on the pane already focused no longer reports it again.

### Custom pane roots

- A custom pane with no element carrying its `data-leaf-id` logs one
  development warning naming `TilingPaneRoot`. The pane root may be any element
  with the attribute: the drag used to look for an `<article>` only.
- Docs: the `renderTile` example starts from the pane primitives and shows the
  raw root once; the examples no longer pass `paneIdentity`.

## 26.12.0 — 2026-12-01

A dragged pane now snaps into its slot by default. A saved workspace set comes
back through one call, `createPersistedTilingWorkspaceSet`, and a host's own
command bar gets the renderer's command gates from `resolveCommandGates`.
The CSS custom properties a host sets are typed by `tilingStyleVariables`
and listed in the README's Styling contract. A page of your own swipes
between workspaces as the renderer does, through `TilingWorkspacePageStage`
and `TilingLinearView`. Layouts repair in one call, and where a layout fits
no pane ends under 1 px (outside master layouts).

### Snap is the default drop preview (breaking)

- **`dragPreview` now defaults to `"snap"`** (it was `"indicator"`). Apps
  that didn't choose now see the layout move into place while a pane is
  dragged, instead of a drop indicator over the unchanged layout. Pass
  `dragPreview="indicator"` to keep the old look. Where each place's zone
  lies follows the preview (it is laid out on the layout the preview
  draws), so the same pointer path can hold different places than before;
  what a release on a given place commits is unchanged.
- **No fade under snap.** The `"fade"` held look shows the drop indicator
  through the pane, and snap draws no indicator, so under snap a fade (the
  renderer's `heldLook` or a tile's) falls back to `"auto"`. Under the
  indicator it is unchanged. `heldLookForPreview(look, preview)` (new,
  from the main and engine entries) gives the look a pane gets, for a
  settings menu to offer only the looks that apply. Apps that want the drop
  indicator pass `dragPreview="indicator"`.

### Saved workspace sets

- **`createPersistedTilingWorkspaceSet`**: the set sibling of
  `createPersistedTilingLayout`. It takes your storage key, a version, your
  seed (`defaults`) and your tiles. `load()` returns the saved set with a
  status (`sound`, `repaired`, or your defaults when it is `absent`,
  `unreadable` or `outdated`) and, when repaired, the reasons and details.
  It never throws and never writes. `commit()` saves a set as given, and
  removes the key when it equals your defaults. `clear()` removes the key.
  `onError` hears about a failed save, which leaves storage as it was.
- **`parseWorkspaceSet`**: reads an unknown value (parsed JSON) into a set,
  a copy with only the known, type-checked fields, or `null`.
- **`repairWorkspaceSet` `orphanTiles: "ignore"`**: a tile that no workspace
  shows stays hidden instead of being shown again, and `workspaceSetIssues`
  does not report it. The two values mean what they mean for the renderer's
  `orphanTiles`; the default, `"seat-in-active"`, is today's behaviour.
- **`repairWorkspaceSet` `geometry`**: also fits each tree's split sizes to a
  container size (`config`, `containerWidthPx`, `containerHeightPx`). Which
  tiles a tree shows does not change. A tree is replaced only by one that
  `assertLayoutIntegrity` calls `ok` at that size; a tree that doesn't fit
  the container stays as saved (the rule both loaders share, see "Layout
  repair").
- **`repairWorkspaceSet` `details`**: one entry per reason, naming the
  workspace and, for a seat, its leaf and tile, so a host can say what changed
  in its own words.
- **The controller saves pending edits on `pagehide` and on
  `visibilitychange` to hidden.** An edit made just before a tab closes is no
  longer lost, and a host needs no listener of its own.
- **`mintWorkspaceId` is optional.** The default id is `ws-` and
  `crypto.randomUUID()`.
- **BREAKING (type): `TilingWorkspaceSetRepairReason` gains
  `"geometry-repaired"`**, between `"orphan-seated"` and `"active-reset"`. An
  exhaustive `switch` over it fails the type check until it handles the new
  case.
- **BREAKING (type): `TilingWorkspaceSetRepairResult` has a required
  `details` field.** Code that builds a result by hand, a test double for
  example, adds `details`.
- **BREAKING (behaviour): a tile seated from scratch by `repairWorkspaceSet`
  gets the leaf id `leaf:<tileId>`** (was `leaf-<tileId>`), the same as the
  renderer's `orphanTiles: "seat-in-active"`. Pass `mintLeafId` to keep the
  old ids.
- **BREAKING (behaviour): `createPersistedTilingLayout` checks a saved tree
  more strictly.** A tab group must hold leaves only, and every optional field
  present must have its documented type. A tree that fails loads as the
  fallback, and `commit()` of such a tree resets to the fallback. Unknown
  fields are dropped on load.

### Command gates

- **`resolveCommandGates(capabilities, mode)`**: the command gates the
  renderer checks before every dispatch, from resolved capabilities and the
  renderer's mode. A host's command bar or key-binding layer calls it in
  place of building `TilingCommandGates` by hand, and gets the renderer's
  rules: workspace commands are off in single-layout mode.
- **`TilingRendererMode`**: `"single-layout"` (a `layout` prop) or
  `"workspace-set"` (a `workspaces` prop).
- **No behaviour change.** `isCommandEnabled` still means "the capabilities
  allow this command", and the renderer's refusals on the layout's state
  (a folded layout for move commands, no `workspaceDefaults` for resets, no
  neighbour) are unchanged. The docs now say that gates are necessary, not
  sufficient.

### Styling contract

- **A mistyped custom property is now a compile error.**
  `tilingStyleVariables(vars)` (with the type `TilingStyleVariableValues`)
  returns the style that sets the library's CSS custom properties from typed
  fields, for the renderer or any ancestor: the swap mark (`swapColor`) and
  the workspace swipe's band, name pill and card. Unset and empty fields are
  left out, so a value set higher up still applies. The properties and their
  defaults are unchanged.
- **The README's new "Styling contract" section** lists every custom
  property a host sets, with its field, what draws with it, when it shows
  and its default, and the ones the library writes itself
  (`--hpt-group-tab-*`, `--hpt-tab-strip-nested`, `--hpt-divider-hit-extend`),
  which a host changes through the strip theme.
- **Docs:** compiled examples for phone folding, the drag look, server
  rendering and a custom theme.

### A page of your own swipes like the renderer

- **Added `TilingLinearView`:** the active workspace's panes as one page,
  in reading order. The workspace swipe is drawn as the set-mode renderer
  draws it: the slide, the cues between workspaces, the card for the
  workspace ahead, the rubber band and the end cue, on the same timing and
  theme. A switch your app makes slides too. You draw each section
  (`renderSection`), list the tiles to leave out (`omitTiles`) and draw an
  empty workspace (`renderEmptyWorkspace`).
- **Added `TilingWorkspacePageStage`:** the same drawing around a page of
  your own.
- Both take the renderer's `interaction`, `theme` and `themeId`. The stage
  never scrolls; scroll to the top in a layout effect of the switch if you
  want that.
- **Limits:** the document is the scroller, and the stage's box is the
  swipe area. A pinned bar sets `scroll-padding-top`.
  `overscroll-behavior-x: none` on the document stops the back gesture.
  Fixed elements inside the page move with it during a swipe. Under reduced
  motion nothing is drawn and a swipe still switches.
- `useTilingWorkspaceSwipe` with `draw` stays, as the headless path for a
  host that draws something else.

### Layout repair

`repairLayout` / `normalizeLayout` settle in one call: repairing a repaired
tree changes nothing, at any size. One rule decides what each side of a split
needs, for the live layout, the divider, the drag preview, the repair and the
integrity check, so where a layout fits its container no pane ends under 1 px
(outside master layouts). Floors are a best effort: a pane at its floor can
land up to half a gutter under it.

- **BREAKING (behaviour): a nested split's floor is what its panes need**:
  their floors along the split plus the gutters between them, the largest
  across it. A divider dragged or nudged toward a nested group stops earlier
  than before, where the group's panes reach their floors, and in a small
  container the outer boundary gives way first. A side's floor is at least
  half its gutter plus 2 px. Where the two sides can't both fit, the split
  still lays out at 0.5.
- **BREAKING (behaviour): drops and moves follow the new floors.** A drop or
  a keyboard move whose layout would leave a nested pane under its floor is
  refused where it used to be allowed; some that were refused because a
  nested pane came out at zero size are now allowed.
- **BREAKING (behaviour): a static pin is kept unless dropping it makes its
  split fit.** A pin that doesn't fit its split is laid out by the ratio and
  comes back when the room does (it used to be dropped for good). A pin that
  leaves its neighbour under its floor, or under 1 px, is dropped, and so is a
  pin across a split that is larger than its box and makes panes overlap or
  leave the container. Such a pin is lost to a window that was once too small
  for it: it stays dropped when the window grows back.
- **BREAKING (behaviour): a collapsed pane stays collapsed.** A collapse that
  doesn't fit its split is laid out by the ratio until the room comes back
  (it used to be expanded for good), and a tree rebuilt for its geometry keeps
  each tile's collapse.
- **BREAKING (behaviour): a tree that fits is no longer replaced** by the
  fallback or the default layout because one pane came out at zero size. A
  tree is rebuilt for its geometry only when the rebuilt tree fits.
- **BREAKING (behaviour): one loader rule.** `createPersistedTilingLayout`
  (on `load` and `commit`) and `repairWorkspaceSet`'s `geometry` replace a
  saved tree only with one `assertLayoutIntegrity` calls `ok` at the
  container size; a tree that doesn't fit stays as saved. Tiles and structure
  are repaired at any size. A layout opened on a smaller screen can still
  come back changed, also on a large one, where it fits there but a nested
  split was squeezed.
- **BREAKING (type): `LayoutTileIntegrityReport.requiresRepair` (required).**
  With a container size and config, it is true when `repairLayout` at that
  size would change the tree, and `ok` means the repair would leave it as it
  is; the check runs the repair, so keep checks with a size off hot paths.
  Without a size it is `false`. Code that builds a report by hand adds it.
- **BREAKING (behaviour): `assertLayoutIntegrity` with a container size.**
  A tree is `ok`, `requiresRepair`, or neither with a zero-area, overlapping
  or fill-slack flag (it doesn't fit that size, and the repair leaves its
  geometry alone). `hasCollapsedRatio` keeps its 2 % rule and decides `ok`
  only when no size is given.
- **BREAKING (behaviour): a master split's own panes are left as they
  are**: its slots are laid out flat, so the ratios and pins inside it are
  not drawn and the repair no longer changes them. One case in about 2,500
  still lays a master slot out at zero size.
- **BREAKING (behaviour): the fill-slack measure (`measureLayoutFillSlackPx`)
  judges a split as it is drawn**: a pin that doesn't fit is laid out by the
  ratio, so it is no longer counted as slack.
- **Folding:** a static pin under 1 px no longer counts as a pane's fold
  floor (the repair drops such a pin). The fold plan is otherwise unchanged.

## 26.11.15 — 2026-11-30

A workspace swipe now shows the workspace ahead while it is held, and says
where the set begins and ends: `interaction.workspaces.switch.cues`,
`between` under `slide` and `ends` under `slide` and `fade`.

### Swipe cues

- **The workspace ahead, while held**: the incoming side of a held
  workspace swipe showed a copy of the workspace being left (its tree
  switches only at the commit). It now shows a card with the workspace's
  name and its panes' titles, from the set; none of its panes mounts until
  the commit, and a swipe held and let go mounts nothing. At the commit the
  real panes appear under the card, which fades out. The card paints the
  theme's pane surface; a host whose panes paint their own colours (in
  `renderTile`) sets the CSS custom properties `--hpt-swipe-card-surface`
  and `--hpt-swipe-card-text` to them, and the card takes those instead.
- **`cues.between`**, under `slide`: what separates the two workspaces
  while they cross. `"label"` (default): a shaded band, 44 px, with the
  incoming workspace's name in a pill. Hosts make the pill look like their
  active workspace tab, the tab the swipe leads to, with the CSS custom
  properties `--hpt-swipe-chip-color` (fill), `--hpt-swipe-chip-text`,
  `--hpt-swipe-chip-border`, `--hpt-swipe-chip-radius`,
  `--hpt-swipe-chip-font`, `--hpt-swipe-chip-transform` and
  `--hpt-swipe-chip-tracking`; without them it is the band's grey one step
  stronger with the page's text. `"gap"`: the gap between workspaces is a
  shaded band, 32 px. The band is one flat tint, a step darker than a light
  page and a step lighter than a dark one; hosts set its colour with
  `--hpt-swipe-gap-color` (default `rgb(127 127 127 / 0.18)`). `"cards"`:
  both pages shrink a little, framed, as they cross. `"none"`: the two
  pages flush, nothing between them, as before. Apps using `slide` get the default after
  upgrading; `between: "none"` with `ends: "band"` comes closest to the
  look before cues: it adds only the card and the band at the ends.
- **`cues.ends`**, under `slide` and `fade`: a finger held past the first
  or last workspace. The set-mode renderer now moves the page there with a
  rubber band (the same as `useTilingWorkspaceSwipe`'s `offsetPx`); until
  now only `useTilingWorkspaceSwipe` hosts had it, and 26.11.14's line
  "a finger's swipe gives a little" held for those only. `"wall"`
  (default): the band, a hatched strip in the space it uncovers, and the
  word for that end from `endLabels`. `"hatch"`: no word. `"band"`: the
  band alone.
- **`endLabels: { first, last }`**: the wall's words, in the host's
  language. The library has none of its own: without them a wall shows no
  word.
- **The snapshot and the draw frame** gain `position` (where the swipe is
  across the set, through the commit and the settle, never a whole-index
  jump; under `wrap` a point on `[0, count)`) and `pastEnd` (`"first"`,
  `"last"` or `null`; never under `wrap`, for a wheel or for a fold swipe).
  Both are optional fields.
- **Unchanged**: with `transition: "none"` (the default) nothing is drawn;
  under reduced motion a switch is instant, as before; a tab or key switch
  keeps its slide; `scrub(progress)` and the stage's other members keep
  their signatures (`begin` takes an optional `card`, and the stage gains
  `pull` and `releasePull`).

### Fixes

- **No diagnostic caption on a drag**: a plain `TilingRenderer` drew the
  "drop intent | action | axis path" caption over the target pane on every
  drag, because `showDropIntentDebug` defaulted to `true`. It now defaults to
  `false`. To see it again, pass `showDropIntentDebug` to the
  `TilingRenderer` from `@n-uf/hypr-tiling/devtools`.

## 26.11.14 — 2026-11-30

Opening a folded pane and changing workspace are now one swipe,
`@n-uf/motion`'s paged swipe, with one set of numbers. Breaking: the swipe's
options move to `interaction.swipe`, and its types and engine exports are
renamed or removed.

### One swipe (breaking)

- **A swipe goes to the nearest thing that way**: content under the finger
  that can still scroll that way, else the folded pane on that side, else
  the neighbouring workspace, else nothing. Opening a folded pane and
  changing workspace are one swipe, `@n-uf/motion`'s paged swipe, with one
  set of numbers: the fold flip now starts after 24 px (was 10) and commits
  as the workspace swipe does (past 35 % of the pane, or a flick of
  0.6 px/ms; was a quarter of the pane, or 0.35 px/ms past 24 px). The
  open side stays under the finger up to that 35 % and gives slowly past
  it (it followed at 0.6 of the finger's travel, up to 40 % of the pane).
- **A fold swipe pulls the folded pane in**: from the swipe's first tracked
  frame the folded pane is drawn beside the open side, at its open size,
  and both move with the finger, the fold's spine and gap between them, as
  in the flip. On the lift they carry on from where the finger left them,
  at its speed, to the end or back, never past either; a turn that ends
  hands over to the flip without a jump. Until it opens, the pane coming in
  takes no input and is hidden from assistive tech. A folded side is now
  laid out as it will be open (its own folds too), so nothing reflows when
  it opens; what is drawn is unchanged. A fold swipe doesn't start while
  that fold is still turning. Under reduced motion the panes follow the
  finger and the turn ends at once. A tapped spine's slide is unchanged.
- **A wheel that reports lines or pages** (not pixels) now counts a line as
  40 px (was 16) and a page as 800 px (was the element's width), as
  `@n-uf/motion`'s `wheelDelta` does. Trackpads and most mice report pixels
  and are unchanged.
- **A swipe that starts at the screen's left or right edge** (24 px,
  `edgeZonePx`) no longer moves panes or workspaces: the system takes those
  (browser back).
- **After a scroll**: a swipe during which anything scrolled commits
  nothing, and a finger that goes down right after a scroll ran to its end
  doesn't swipe; a fresh swipe does. A finger that rested before lifting
  isn't a flick.
- **At the first or last workspace** a finger's swipe gives a little and
  snaps back (a rubber band); the wheel doesn't move there.
- **`useTilingWorkspaceSwipe(ref, controller, { config?, draw? })`** puts the
  workspace swipe (a finger's) on any element, over a workspace set
  controller: `config` takes the same numbers as `interaction.swipe`, and
  `draw` gets a `TilingWorkspaceSwipeFrame` on every frame to move the
  element by (`offsetPx`; while settling, the outcome, and a returned
  promise holds the next swipe until its slide is done).
  **`TILING_KEEP_SWIPE_ATTRIBUTE`** (`data-swipe-keep`) marks content that
  keeps its own gestures.

| Before | Now |
|---|---|
| `switch.wheelSwipe: { …config }` | `switch.wheelSwipe: true` and `interaction.swipe: { …config }` |
| `TilingWorkspaceSwipeConfig`, `TILING_WORKSPACE_SWIPE_DEFAULTS` | `TilingSwipeConfig`, `TILING_SWIPE_DEFAULTS` (gains `edgeZonePx`, `flickRestMs`; `widthPx` is gone) |
| `resolveWorkspaceSwipeConfig` (`./engine`) | removed: `interaction.swipe` takes a partial config and resolves it |
| `TilingWorkspaceSwipeOutcome` (`./engine`) | removed: a frame's `outcome` is `"commit" \| "cancel"` |
| `TilingWorkspaceSwipeModifier` | `TilingSwipeModifier` |
| `ResolvedTilingWorkspaceSwitchCapability.swipe` | `ResolvedTilingInteractionCapabilities.swipe` |
| `workspaceSwipeReducer`, `workspaceSwipeSnapshot`, `resolveSwipeArming`, `shouldCommitSwipe`, `swipeProgressOfTravel`, `swipeTargetOfTravel`, `swipeCommitCommand`, `hasSwipeNeighbour`, `TILING_WORKSPACE_SWIPE_INITIAL_STATE` / `_EMPTY_CONTEXT` / `_IDLE_SNAPSHOT`, `TilingWorkspaceSwipeContext` / `Event` / `Input` / `Outcome` / `State` (`./engine`) | removed: the machine is `@n-uf/motion/gestures`' `pagedSwipeReducer` |
| `createDomWheelTouchPort`, `DomWheelTouchPortOptions`, `normaliseWheelDelta`, `createDomScrollChainPort`, `canElementScrollFurther`, `ScrollChainAxis` / `Direction` / `Port`, `TouchInputSample`, `WheelInputSample`, `WheelTouchInputListener`, `WheelTouchInputPort` | removed: the driver is `@n-uf/motion/browser`'s `pagedSwipeOn` |
| `captureViewClone`, `CapturedViewClone`, `VIEW_CAPTURE_CANVAS_PIXEL_BUDGET` | removed from the API (kept inside the transition) |

## 26.11.13 — 2026-11-27

### Folds on touch and keys

- **Swipe to flip**: a sideways swipe over a fold's open side toward its
  spine follows the finger and, released past a quarter of the pane or
  flung, opens the spine. A container that can still scroll that way takes
  the swipe first; vertical swipes scroll the panes as before.
- **Then the workspace**: past the last fold the same swipe carries on into
  the next workspace (the workspace swipe only arms once no fold turns that
  way; the wheel is unchanged).
- **A workspace swipe on a pane's body works on touch** (it worked only from
  a title bar): when the browser cancels the touch pointer, as it does for a
  touch that starts in a pane's scrolling body, the workspace swipe follows
  the same finger through touch events. The fold swipe listens to touch
  events for the same reason.
- **The arrows unfold as they go**: directional focus moves by where panes
  really are in the tree, and focusing a pane on a spine opens it.
- Stacked folds (a spine above or below) open by a tap or the arrows; a
  vertical swipe still scrolls the pane.

### Folding in the renderer

- **`TilingRenderer` folds** when `config.fold` is set: a split that can't
  fit both floors renders its open side and a **spine** on the edge where
  the folded side sits, labelled with its panes. A tap on the spine opens
  it (it focuses the pane it targets), so with focus selection off a spine
  is disabled. A split that fits but squeezes a pane under its floor is
  drawn with its boundary at the floor.
- **Folded panes stay mounted**, hidden: the page keeps every pane's text
  (for crawlers too), and no pane remounts when a split folds, unfolds (a
  turned phone) or flips.
- **The flip**: the side a fold opens slides in from its spine's edge
  (260 ms; none under reduced motion). Keyboard focus follows into the
  pane that opened.
- **Moving a pane is off while the layout folds**, for now (a pointer or
  touch drag, move mode and the swap / insert commands; also while a pane is
  maximized at a size where the layout would fold): drop targets are still
  worked out on the unfolded layout. The map shown on lift, the fold
  model's next step, brings it back. Resize still works on the splits that
  are drawn, from where their boundary is drawn.
- **Unchanged where nothing folds**: with `config.fold` off, or wherever
  every pane has its floor, the markup is the same as before. A server
  render (no measured size yet) and a maximized pane don't fold.

### Folding: the tree folds where it doesn't fit (engine)

- **`resolveFoldPlan(layout, container, config, focusedLeafId, recentLeafIds?)`**
  on `./engine`, the first step of the phone model. Laid out from the root,
  a split whose two children can't both get their floor along its axis
  folds: the side holding focus stays open, the other becomes a spine on the
  edge where it sits (`folds`: the split, the open side, the spine's edge and
  box, the leaves on the spine and the one a tap would open). The open side
  is laid out afresh and its splits are judged the same way. Pure and
  derived: folds are never written into the layout. `TilingRenderer` uses
  it when `config.fold` is set.
- **`config.fold`** (`TilingFoldConfig`): `minPanePx` (one value or
  `{ width, height }`) and `spineSizePx` (default
  `TILING_DEFAULT_FOLD_SPINE_PX`, 30). Off by default. A child's floor, most
  specific first: a static child's px pin, a leaf's `minBBoxPx`, the split's
  `minPaneSizePx`, `minPanePx`, the config's `minPaneSizePx`.
- **The floor is honoured, not dropped.** A split where both floors fit stays
  a split; if its stored ratio leaves a pane under the floor, the boundary
  moves to the floor for this layout (`fittedRatios`, derived like the
  folds). Before, a split that couldn't fit both floors silently fell back
  to 50/50; with `config.fold` set it folds there instead.
- **Desktop is unchanged.** Wherever every pane already has its floor (the
  site's Home tree at 1440 × 900 with 220 × 200 px floors, say), the plan is
  exactly `resolveLayoutGeometry`'s geometry.
- **`findFoldToward(plan, leafId, direction)`**: the nearest fold to turn to
  reach what lies that way of a pane, or `null` past the last one.

## 26.11.12 — 2026-11-23

### Dragging a pane

- **The held pane no longer hides what it is over.** At the lift a dragged
  pane glides into a smaller look and keeps it for the whole drag, wherever
  the pointer goes: by default it folds to its own title bar at the
  pointer, or, for a pane without one, shrinks to a thumbnail around the
  grab point. It comes back to full size only as it lands, into its slot
  on a drop or home on a release there, settling from the look it was seen
  in (its scale and opacity included, so nothing pops). In the snap preview
  the look shows only until the pane settles into a slot. The changes glide
  on the pane motion's settle curve and snap under reduced motion; the
  pointer keeps its grab point on the pane in every look, in both drop
  previews. Before, the full-size pane covered the targets and the drop
  indicator.
- **`heldLook`** on `TilingRenderer` picks the look:
  `"auto"` (default), `"title-bar"`, `"thumbnail"`, `"fade"` (about 45 %
  opacity, with the drop indicator drawn above the pane) or `"none"` (the
  look before this release). The same field on a tile picks that pane's
  look and beats the renderer's prop. New type `TilingHeldLook`.
- **Whether a pane has a title bar** comes from the element its drag was
  picked up by: a strip across the top of the pane, at least 60 % of its
  width (the built-in header, a `TilingDragHandle`, a group's tab strip), is
  its title bar; a pane dragged by its whole body or a small grip has none.
  A drag continued on another workspace measures it again on the new seat
  (with `paneIdentity: "slot"` the pane is mounted afresh there, so the
  continued drag has no title bar).
- **Drawing only.** Drop targets, validity and the committed layout are the
  same in every look (`heldLook` changes none of the golden drag and drop
  fixtures). A
  `dragMode: "preview"` drag holds no pane under the pointer, so nothing
  changes there.
- **A swap shows where the other pane goes.** Hold a pane over another
  pane's middle (a swap) and, in the indicator preview, the pane's old place
  stays open, marked by a tinted wash in the swap colour with ⇄ and the other
  pane's name, with no frame and no content, above the held pane; the other
  pane stays in its own slot. In the snap preview the swap is drawn landed,
  the other pane already in the old place, with no wash (the wash marks a
  swap in the indicator preview only). A release commits the swap, the same
  tree `tilingDrag` lays out, in both. Before, the indicator preview closed
  the gap over a swap, so the place the other pane would land in was not on
  screen. The wash's colour is the default drop indicator's orange; set
  `--hpt-swap-color` on the renderer or an ancestor to change it. The swap's
  layout comes from `@n-uf/placement/tiling`'s `tilingDrag`.
- **Where a drop lands is decided once, at the lift.** The place under the
  pointer (a swap with a pane, a side of a pane, a join into a tab group, or
  the dragged pane's own place) comes from `@n-uf/placement/tiling`'s drag
  hit, built when the pane is lifted and fixed for the whole drag: on the
  layout at the lift in the indicator preview, on the layout with the pane
  taken out in snap to slot. Nothing is measured or laid out again as the
  pointer moves, so a pane that moves or grows to preview a drop can no
  longer change the place under a pointer that has not moved. Before, every
  move classified the zone again on whichever layout was drawn then, with
  its own damping for the zone, another for the slot and a third for the
  pane's own place.
- **One hold rule.** A held place keeps the pointer until it is 6 px past the
  edge of the place's zone, and inside one pane until it is also 24 px from
  where the place was taken (each at most a quarter of the zone). Any change
  of place takes the pointer anew, and the pane's own place follows the same
  rule. It replaces the 6 px zone hysteresis and the slot commitment's 24 px
  re-aim distance, which were counted from different points.
- **A pane next to the dragged one has no side along it.** A pane beside the
  dragged pane in one row or column, with the same extent across, takes no
  insert along that row or column (it would only give the layout back as it
  was, or the swap's result): across, the middle 56 % of its extent is the
  swap over its whole length, and the strips on either side of the middle
  insert beside it. A tab group beside the dragged pane loses only the side
  that faces it. A place whose result is the layout at the lift is the
  dragged pane's own place.
- **Indicator draws marks, snap draws the result.** The indicator preview
  draws the layout at the lift for the whole drag, the pane's old place kept
  open and the other panes not moving, and marks the place under the pointer
  on it: the half of the target on that side for a side drop, the target's
  outline for a swap or a join, and for a swap the wash in the open place.
  Snap to slot draws the layout the release would commit as soon as a place
  is held (the others make room, the pane in its slot), not only once the
  pane has settled into it; the held look still shows until the pointer is
  well inside the slot.
- **A swap is refused when it would leave a pane under the minimum.** Every
  place is judged by placement's room and fit rules: a side needs two minimum
  panes plus the gutter along the split, and one across it, on the target as
  the lifted layout leaves it, and every place must leave the dragged pane
  and its target at least `minPaneSizePx` wide and high. A swap hands each
  pane the other's place, so it now meets the fit rule too (before, a swap
  was always allowed). Panes that are statically sized take no drop, as
  before.
- **A page scroll or a window resize mid-drag keeps the pane's own place.**
  The hit reads the pointer in the viewport's own pixels, so the place moves
  with the page; before, either ended the hold for the rest of the drag. The
  hit is built once per drag. A new layout or a new viewport size mid-drag
  (a host update, a window resize) rebuilds it on them, on the same preview
  and from the tab strips and drop elements measured at the lift, so nothing
  is read from the page again and the drag goes on; its hold starts afresh.
  Switching between snap and indicator mid-drag changes nothing until the
  next drag: the drag keeps the preview it was lifted with.
- **A tab torn off a group goes back where it was.** Held over its own cell
  in the group's tab strip, it is home: the group is drawn as at the lift and
  a release there puts the layout back, for a group of two as for a larger
  one (a group of two keeps standing with its other tab while the tab is
  out). Held over the group's body, the place is refused (`"self"`) and the
  cursor shows not-allowed; a release there puts the layout back too.
- **`dragMode: "preview"` draws what a release commits.** Its projected
  overlays draw the held place's `after(place)` tree from the drag's own hit,
  the tree the release commits; before, they were projected with the old
  reducers.
- **The pane hit-zone debug overlay draws the hit's zones.** A pane next to
  the dragged one draws its swap across the run and no strip for a side it
  has no more, instead of the configured 34 % center on every pane.
  `TilingPaneHitZoneOverlayDebugState` gains an optional
  `centerInsetPercent`.
- **Removed: `interaction.slotCommitment` and
  `dropHitZoneGeometry.hysteresisPx`,** with the types
  `TilingSlotCommitmentCapability`, `TilingSlotCommitmentMode` and
  `ResolvedTilingSlotCommitmentCapability`. The hold rule above is fixed, so
  a value passed for either is ignored (TypeScript flags it); the centre
  rectangle's `centerRatio`, `centerRatioX`, `centerRatioY` and `centerMinPx`
  still shape the regions. Also removed: `TilingDropIntentBaseConfig.hysteresisPx`
  and `TilingDropIntentTuningState.hysteresisPx` (the `tuning.hysteresisPx`
  of a drop state and of the devtools readout).
- **Engine API:** the `dragging` state of `DragMachineState` no longer has
  `homeLost` (added in 26.11.11), and neither it nor the `armed` state has
  `homeFootprint`; the `HOME_INVALIDATED` event is gone. `liftLeavesGap`
  (added in 26.11.11 on `armed`, `dragging` and the `REARM` event) is gone
  too: whether a lift leaves a place to come back to is the drag hit's home
  (a torn tab has none). The pane's own place is whatever the drag hit holds,
  which the machine keeps as `atHome`.
  The controller host no longer has `getSlotCommitment`.
- **Added:** `atHome` on the `TARGET_RESOLVED` event (whether the sample held
  the pane's own place); `place` (the hit's held place) and `mark` (the
  indicator's mark for it) on `TilingDropIntentState`; the optional `heldHome`
  on the controller host, which the input driver reads after each sample;
  and `parts` and `still` options on the layout drag (each pane's tab strip
  and host drop elements as declared geometry, and the panes that take no
  drop).
- **Removed module exports** (not on a package entry, listed for anyone
  importing the modules): from the drag machine `shouldReresolveSeatedTarget`,
  `resolveReleaseCommitSeat`, `CommittableSeatFallback`,
  `EMPTY_COMMITTABLE_SEAT_FALLBACK`, `foldCommittableSeatFallback`,
  `SUSTAINED_NULL_SEAT_THRESHOLD`, `DragSlotCommitmentMode`,
  `DEFAULT_DRAG_SLOT_COMMITMENT_MODE`, `DEFAULT_DRAG_RERESOLVE_DELTA_PX`,
  `previousZoneSeed`, `isPointInFootprint`, `dragHomeFootprint`,
  `isDragHomeHeld`, `DragHomeInvalidatedEvent`, `deriveLiveDragTree`,
  `resolveDragRoomTarget`, `DragSwapFrame` and `swapFrameOf`; from the drop
  intent resolver `classifyPaneZone`, `resolveDropIntent`,
  `resolveDropIntentHitZoneDiagnostics`, `resolveDominantEdge`,
  `resolvePaneZoneGeometry` (now `resolvePaneCenterGeometry`),
  `resolveGroupTabStripHit`, `resolveGroupTabInsertIndex`,
  `buildGroupTabStripMergeIntent`, `resolveHostGroupDropTargetHit`,
  `pointInClientBounds`, `TilingClientRectBounds`,
  `TilingGroupTabMemberBounds`, `TilingGroupTabStripHitTarget`,
  `TilingHostGroupDropTargetCandidate` and `TilingHostGroupDropTargetHit`;
  from drop validity `evaluateZoneCandidate`, `evaluateEdgeInsertCandidate`
  and `DropZoneEvaluation`; from the input driver
  `DragInputDriverSlotCommitment`; from the React renderer
  `resolveStableDragHitFootprints` and `resolvePointerTargetFromMeasurement`,
  and the whole stable drag measurement module (`createStableDragMeasurement`,
  `StableDragMeasurementInput`, `StableDragInsertedTabs`, `Bounds`).
- **Golden answers re-recorded** for the drag: `regions`, `drops`,
  `drop-boundary`, `drag-home`, `drag-home-return`, `drag-home-column` and
  `drag-forward-column`. The tree and the landing rect a drop commits are
  unchanged in every recorded case; the verdicts are the hit's refusals, and
  the home sections record both previews through the hit.

### Moving a pane from the keyboard or a command

- **One rule for every move.** Keyboard move mode's commit and the commands
  `swap-panes` and `insert-adjacent` now commit what a pointer drag of the
  same pane to the same place commits (the tree `@n-uf/placement`'s tiling
  drag gives for that place), on the same stage, minimum size and still
  panes, reconciled as a drop is. Move mode still moves a pane's whole tab
  group, as its title bar drags it.
- **Refused where a drag is refused.** A keyboard move or a move command that
  would leave a pane under `minPaneSizePx`, needs more room than the target
  has, lands on a statically sized pane, or moves a statically sized pane, now
  does nothing: no `onLayoutChange`, and a dispatched command reports no
  effect, so its key is left to the browser. In move mode an arrow never aims
  a refused place (the aim stays where it was), and Enter on a place that
  became refused leaves move mode with the layout unchanged. Before, both
  went through the layout reducers and were never refused.
- **A keyboard side insert splits along the side.** Moving a pane onto a
  neighbour's top or bottom now stacks the two (left or right puts them side
  by side), as a drag to that side does. Before, the keyboard kept the axis of
  the split the target sat in, so "up" could place the pane beside the target.
- **`swap-panes` and `insert-adjacent` are reconciled** like any drop
  (`normalizeLayout`, then the idle settle); before, they stored the reducer's
  tree as it came.
- **The engine's reducers are unchanged** and stay the host's own edits: they
  are never refused.
- **Known gap:** an arrow that move mode refuses gives no feedback yet; the aim
  just stays where it was.
- **Known gap:** keyboard move mode can put a pane above or below (or beside)
  a pane right next to it in the same row or column, where a pointer drag over
  that pane only swaps. The same set of places for both is a later step.
- **A release with no held place commits nothing.** A drop state without a
  place from the drag's hit, or on a refused place, no longer falls back to
  the reducers' tree.
- **Removed module internals** (not on a package entry, listed for anyone
  importing the modules): `deriveCandidateTree` from the drag machine; the
  whole `engine/projected-layout.ts` (`PLACEMENT_BY_DROP_ZONE`,
  `insertDragSubjectAdjacent`, `resolveProjectedDropLayout`; its
  `resolveProjectedLandingOverlays` now lives in `engine/drag-landing.ts`);
  the whole `engine/drop-validity.ts` (`collectStaticGatedLeafIds` now lives
  in `engine/tiling-drag-tree.ts`); and `resolveDragLandingRect` (the landing
  is `after(place).landing`). Added there: `resolveTilingMove`,
  `tilingMovePlaceOf`, `tilingStillTiles` and the `TilingKeyboardMove` type.
- **Golden answers re-recorded:** `edits` (the keyboard rows: 76 now split
  along the side's axis, 98 now refused) and `drops` (1,038 places the drag
  refuses now commit nothing, where the reducers' tree used to be recorded).

### Docs

- The README's reducer example imports from `@n-uf/hypr-tiling/engine`,
  where the reducers are exported (the root never exported them), and says
  that entry is `@beta`.
- `split-container-insert` is gone from the README and the articles: no drop
  produces it. The value stays in `TilingDropAction` until the next breaking
  release, as the new `@deprecated` type `TilingDropActionSplitContainerInsert`
  (same union, so no code changes).
- `dragPreview` is documented as more than a look: the drop zones are laid out
  on the layout the preview draws, so one pointer path can hold different
  places under the indicator and snap. `heldLook` stays drawing only.
  `dragMode` is documented with its real default (`"live"`).
- The site's proof pane states the size a user downloads: each entry plus the
  chunks it loads, gzip, measured from the build: about 123 KB for the root
  entry with its renderer chunk and no dependency code, about 183 KB with the
  whole `@n-uf/motion` and `@n-uf/placement` modules it imports (before
  tree-shaking; React, clsx and tailwind-merge not counted). It used to give
  the root facade alone (about 7 KB).
- The site's docs cover `dragPreview`, `heldLook`, `externalDragHover` /
  `onExternalDrop` and `createPersistedTilingLayout`; the "Save & restore"
  recipe uses `createPersistedTilingLayout`, which heals a saved tree that no
  longer matches the tiles, as the home page heals its own.
- The articles' "latest on npm" and the site's changelog summary are brought
  up to 26.11.11.

## 26.11.11 — 2026-11-22

### Dragging a pane

- **Its own place is a drop target for the whole drag.** Drag a pane, or a
  tab group by its strip or title bar, away and back over the spot it came
  from: the panes that grew into that spot give the room back, the cursor no
  longer shows "can't drop here", and a release there puts the layout back
  exactly as it was. Before, once the pointer had left, coming back met the
  neighbour's grown pane instead: a refused drop over a tall tab group's old
  place, a new split or a merge into the neighbour's title bar elsewhere.
  The pointer comes back over the spot only 6 px inside its edge and leaves
  it only past the edge, so a wobble there doesn't slide the panes back and
  forth.
- **A tab torn off its group is unchanged.** The group stays where it was,
  so there is no empty spot to come back to: the group holds still until the
  pointer first leaves it, and from then on the group's own strip (which
  puts the tab back in its group as it was), the edges of its remaining pane
  and the remaining pane itself (a swap of the group's tiles) are ordinary
  drops, as in 26.11.9.
- **A page scroll, a resize or a layout change of the viewport mid-drag**
  still ends it, now for the rest of the drag even after the pointer has
  left; from then on the old place is resolved like any other.
- **After a spring-loaded drop onto a workspace tab,** the pane's new seat is
  its place for the continued drag, the same way, unless the drop merged the
  pane into a tab group there: then it is a torn tab, as above.
- **A tall tab group fits where it fits.** Drag a whole group down past the
  pane below it in its own column and the drop there is no longer refused:
  the room check now frees the space the group leaves before asking whether
  it fits at the new place, exactly as the release commits it. Before, it
  counted only the dragged tab as moving and left the rest of the group in
  its old space, so a tall group "had no room" (the ⊘ cursor, and the pane
  below never made room). Single panes were already judged this way. The
  drop indicator of a whole group's swap or merge (the "Indicator" preview
  without live reflow) now shows the group moving as one, as it lands.
- **Known limit: merging into the pane below by its title bar.** While a pane
  is away from its place at the top of a column, the pane below grows into
  that place, so its title bar lies inside the pane's own place, where a
  release puts the layout back. To group the two, drag the pane below onto
  the dragged pane's title bar instead. Side by side, or with the dragged
  pane below, nothing changes.
- **Engine API:** the `dragging` state of `DragMachineState` gains three
  optional fields, so code that builds that state keeps compiling: `atHome`
  (the pane's place is the target now; absent: false), `homeLost` (the page
  moved under the drag; absent: false) and, on `armed` and `dragging` and the
  `REARM` event (`DragRearmEvent`), `liftLeavesGap` (whether lifting the
  subject empties its place; absent: true). `leftHome` keeps its meaning; it
  decides only for a torn tab.

## 26.11.10 — 2026-11-22

### `@n-uf/motion` and `@n-uf/placement` 26.11.56

- **The dependencies** move from `@n-uf/motion` 26.11.54 to 26.11.56 and from
  `@n-uf/placement` 26.11.55 to 26.11.56, both still pinned exactly.
- **No code change.** hypr-tiling uses none of the API these releases change:
  the landing model (`createLandingModel`'s `placeGuides` option is now
  `preview`, `LandingRegions.item` is gone, the new `guidesOf` and landing
  `modifiers`), which `@n-uf/docking` uses; placement's slimmer root `Target`
  and its removed `pickRank` and `REFUSAL_RANK`, which hypr-tiling never
  imported; and the float and stack additions in `./stack`. It imports
  `clampInto` from the placement root, `inRect` from motion's `./drag`, and
  the motion, `./gestures`, `./browser`, `./testing` and placement `./tiling`
  entries; what it imports from them is declared byte for byte as before (the
  motion root only re-exports the new `./drag` names, and `./tiling`'s
  `PaneTarget` and `OrderTarget`, which it doesn't use, take the slimmer
  `Target`). (The earlier 26.11.55 motion release changed the landing
  model's float lift zone and its one-layout rework, and removed the
  `SNAP_DISTANCE` export, none of which hypr-tiling uses either.)
- **No change to the public API** (the API reports are unchanged) **or to
  behavior.** The one change in code hypr-tiling does run is placement's
  `./tiling`: `layoutSplitTree`, which lays out every tree, now makes a pane's
  rect and a split's box once instead of copying them, and builds a divider
  only for a split with an `id`. Its output is the same.
- **Bundle size:** the ESM entries and every `.d.ts` are byte for byte what
  they were. The CommonJS entries, which bundle motion and placement, grow by
  a few hundred bytes: `index.cjs` and `devtools.cjs` by 617 bytes (gzip
  about +230 and +245), `engine.cjs` by 165 bytes (gzip +23).

## 26.11.9 — 2026-11-22

### Dragging a pane

- **Its place stays open at the lift.** While the pointer is still over the
  pane's own place (for a tab torn off its group, the whole group), nothing
  moves: the others no longer close the gap at once, the cursor no longer
  shows "can't drop here" over the pane's own spot, and a release there puts
  the layout back. A host claim at the release still wins there.
- **The hold ends for good once the pointer leaves the pane's place**; from
  then on dragging works as before, including dropping on the group's own
  strip. A page scroll, a resize or a layout change of the viewport mid-drag
  also ends it.
- **The pane stays inside the tiling viewport**; spring-loading onto
  workspace tabs and host drop targets still follow the pointer outside it.
  At an edge the pane stops while the pointer moves on, and a pane larger
  than the viewport keeps its top-left corner on the viewport's. The drop
  under the pointer is unchanged.
- **No change to the public API.** `@n-uf/motion` and `@n-uf/placement` stay
  pinned at 26.11.54 and 26.11.55.
- **Bundle size:** the ESM `./engine` entry is 147.4 → 147.5 kB (30.3 kB
  gzipped, unchanged); the CommonJS `./engine` entry is unchanged
  (174.7 kB); the CommonJS `.` entry grows a little (639.5 → 643.0 kB,
  132.1 → 133.0 kB gzipped).

## 26.11.8 — 2026-11-22

### Geometry, drop regions, drop validity and focus run on `@n-uf/placement`

- **New dependency:** `@n-uf/placement` 26.11.55, pinned exactly.
- **Layout geometry** (`resolveLayoutGeometry`, `resolveLeafRects` and the
  renderer's own footprints, master layouts included) now maps the layout tree
  onto placement's split tree and lets it do the arithmetic. hypr-tiling keeps
  its own floors, pins, collapse and groups and answers placement's questions
  from them.
- **Faster repeated calls:** geometry for a layout tree, config and size is
  cached per tree object. Layout trees are never changed in place (every
  reducer returns a new one), so nothing changes for normal use.
- **Drop regions** use placement's `paneCenter` and `paneRegion`.
- **Drop validity** uses placement's `canSplitPane` (room on the target) and
  `dropFits` (the projected drop), on hypr-tiling's own projection.
- **Directional focus** uses placement's `neighbor`, still over the unit
  square, so stored ratios still don't steer it.
- **No change in behaviour** for any valid layout or config: every recorded
  answer is the same. No change to hypr-tiling's own API.
- **Bundle size:** the ESM `./engine` entry imports placement and is smaller
  (153.7 → 147.4 kB, 30.9 → 30.3 kB gzipped). The CommonJS entries bundle it
  and grow a little (`./engine` 172.9 → 174.7 kB, `.` 635.0 → 639.5 kB).

### Malformed values

Some values that no valid stored layout or default config can hold used to give
NaN rects, zero-size or overlapping panes, or an even split. They are now read
as follows:

- A gap, handle or minimum pane size (or collapsed extent) that is NaN or
  Infinity counts as 0, and so does a negative gap on a master split.
- A NaN master count is 1.
- A binary split whose ratio is NaN or missing splits at 0.5.
- A NaN viewport counts as not measured yet when a drop is judged.

### Regression gate

- A new golden section, recorded from 26.11.7: drops judged at the exact
  boundary of the room rule with fractional gaps, handles and minimums, and
  stored ratios that are not plain numbers.

## 26.11.7 — 2026-11-21

### `@n-uf/motion` 26.11.54; pane motion and gestures run on it

- **The dependency** moves from `@n-uf/motion` 26.11.6 to 26.11.54, still
  pinned exactly.
- **Pane motion** (every glide, hold and pop-in) now runs on motion's
  `createLayoutMotion`, one layout item per pane. The frames it draws are
  unchanged.
- **Gestures:** the workspace swipe and the spring-loaded workspace-tab drop now
  run on motion's `pagedSwipeReducer` and `dwellReducer`. Their state shapes,
  defaults and behaviour are unchanged.
- **No change to hypr-tiling's own API.**
- **Bundle size:** the CommonJS `./engine` entry now bundles motion's gesture
  code, about 4–5 kB more unminified. The ESM entry imports it from
  `@n-uf/motion` and gets smaller.

### Fixes

- A pane moved onto a target the move can't reach now stays where it was
  instead of disappearing. This applies to `insertLeafAdjacent`,
  `insertGroupAdjacent` and `moveLeafToSplitContainer`. A target can't be
  reached when it is unknown, is a group's inactive tab, or is the split the
  move itself removes.
- `removeMemberFromGroup` no longer throws on a group of one: the member takes
  the group's slot.
- A split ratio of exactly 0 or 1, which `updateSplitRatio` can store, is now a
  valid layout: `isStructurallyValidLayout` takes the closed interval [0, 1].
  Such a tree is no longer refused by `setWorkspaceLayout` and
  `createWorkspace`, or rebuilt by workspace repair.

### Regression gate

Two new suites guard the move onto the shared libraries:

- **Golden answers** recorded from 26.11.6 and replayed to 1e-9 px: layouts,
  drop regions, drops, edits, focus moves, repair, pane-motion frames, and
  swipe and spring-load states.
- **Layout, drop and region properties** over seeded trees.

## 26.11.6 — 2026-11-12

### `@n-uf/motion` 26.11.6

The dependency moves from `@n-uf/motion` 26.11.3 to 26.11.6, still pinned
exactly. The motion APIs hypr-tiling uses (the settle, frame loop, clocks and
`SETTLE_TEMPO`) are unchanged. Motion versions before 26.11.6 are being
deprecated, so installs no longer pull one in. No change to hypr-tiling's own API.

## 26.11.5 — 2026-11-11

### The drop under snap to slot depends only on where you release

With `dragPreview: "snap"` the first slot a dragged pane or group settled into
used to hold the drop until the pointer left that slot, so a pane or a group
released on another group's tab strip (or on a pane's title bar) could land as
a swap or an insert instead of a merge, depending on which zone the pointer
crossed first. Now the drop is the one under the pointer when it is released,
whatever path it took, the same as the drop indicator shows at that point. The
pane still stays in its slot while the pointer is in it and the drop under the
pointer is the same (or lands in that very slot); a different drop under the
pointer, such as a group's tab strip or a merge zone, takes over at once.

A group's tab strip, its tabs and the elements a host registers with
`groupDropTargetRef` are hit-tested where they sit with no room made for the
dragged pane, not where the preview has moved them (snap to slot, or
`dragPreviewMakesRoom`).

### A tab group is handed over whole

A tab group dragged by its title bar or the empty part of its strip now moves
as one to a workspace tab (in set mode): every member, in order, with its
active tab, through `moveGroupToWorkspace`; `onMoveLeaf` is called once per
member. A group spring-loaded over a workspace tab (`springLoad`) is carried
whole too, and the drag continues on its new seat as a group drag (as just the
pane when a group placement merged it into another group). A host claim
(`onExternalDrop`) of a dragged group now receives the whole group: a fifth
argument, `subject`, lists every member in tab order, and the renderer shows the
whole group gone while the claim settles. The arguments that were there are
unchanged, and a host that ignores `subject` still gets the active pane's leaf
id first. A tab torn off a group still hands over just its pane.

```tsx
import { removeGroupNode } from "@n-uf/hypr-tiling/engine";

<TilingRenderer
  onExternalDrop={(leafId, targetId, point, hover, subject) => {
    for (const member of subject.members) {
      moveItemToTarget(member.id, targetId, point); // take every member
    }
    if (subject.kind === "group") {
      const groupId = subject.groupId;
      setLayout((tree) => removeGroupNode(tree, groupId));
    }
  }}
  /* … */
/>;
```

### Added

- `moveGroupToWorkspace(set, groupId, to, placement?)`, from the main entry and
  `./engine`: `moveLeafToWorkspace` for a whole tab group.
- `TilingExternalDropSubject`, the new fifth argument of `TilingOnExternalDrop`:
  `{ kind: "pane", groupId: null, members, activeLeafId }` for one pane, or
  `{ kind: "group", groupId, members, activeLeafId }` for a whole group, so
  `kind === "group"` narrows `groupId` to a `string`.
- `./engine`: the exported `DragRearmEvent` gains an optional `subject`
  (`DragSubject`): what a re-armed drag moves (absent: the one pane).

### Breaking changes

- `TilingOnExternalDrop` gains a required fifth parameter, `subject`
  (`TilingExternalDropSubject`). Implementers are unaffected (a function that
  takes fewer parameters is still assignable). Code that CALLS a
  `TilingOnExternalDrop` — a wrapper forwarding to a nested renderer, a test
  double — must now pass it.
- A host that claims a dragged group must take every `subject.members` entry (and
  take the group out of its layout). The renderer shows the whole group gone
  while the claim settles, so a host that takes only the active pane would see
  the members it leaves flash out and back until its layout lands.

## 26.11.4 — 2026-11-10

### Dragging a pane feels like Hyprland

A live drag (`dragMode: "live"`, the default) used to paint a separate ghost
of the pane: shrunk to 90 % on pickup, hopping into a reserved seat with its
own easing, and flying back on a cancel. Now the pane itself is dragged. Past
the click threshold the REAL pane is lifted out of the layout and held exactly
under the pointer every frame, at the size it was picked up, while the other
panes close the gap on the settle curve. With `paneIdentity: "stable"` it is
the same mount, its content and state kept; in `"slot"` mode (the default for
server-rendered pages) the lifted pane is mounted afresh at the lift and again
at the drop, as slot mode does on every move. It is drawn above every other
pane, with a lifted shadow, from the lift until its drop has settled, and is
not clipped by the viewport: it can be held over the workspace tab strip or a
host drop target. It stays under the pointer through a page scroll and under a
scaled ancestor. A press that never passes the threshold changes nothing.

Where it will land is shown by the new `dragPreview` prop:

- `"indicator"` (default): a drop indicator marks the exact rect the pane will
  land in, jumping between targets. With `dragPreviewMakesRoom` the other panes
  also make room there while you drag.
- `"snap"`: once the pointer is well inside a landing slot (24 px, or a quarter
  of the slot's smaller side when that is less) the pane settles into the slot
  and the others make room; it stays there until the pointer leaves the slot,
  then settles back under the pointer.

On release the pane settles from where it is drawn into its slot and never
passes it. A release whose pointer never left the pane's own place, Escape,
`pointercancel` and the other cancel paths put the layout back exactly as it
was at the lift, and every pane settles home. Every kind of drop works as
before (split sides, master/stack, swaps, group and tab drops, workspace tabs,
spring-loaded tabs, host claims); the indicator rect is the rect the drop
commits. A pane a host claims (`onExternalDrop`) fades out where it was drawn
instead of vanishing.

### A tab group drags as one

Grabbing the title bar of a pane in a tab group used to drag that pane out of
the group. Now the title bar, or the empty part of the group's tab strip, lifts
the WHOLE group: it is held 1:1 by its frame (strip and active pane, drawn as a
group), the others close its slot, the indicator (or snap slot) is the whole
slot it will take, and it lands as the same group: same members, order and
active tab. Dropped on another pane's title bar or group strip, it merges: all
its panes join that group as tabs and its active tab becomes the active tab.
Escape, `pointercancel` or a release that never left home put it back exactly.

A tab tears off just its pane (the old title-bar behaviour); the group keeps
the rest, and a group left with one pane becomes that pane. A click on a tab
still only switches tabs, and every grip has the same pickup threshold.
Keyboard move mode moves a grouped pane's whole group too, like its title bar.
A host claim (`onExternalDrop`) or a workspace-tab drop of a dragged group
still hands over its active pane only.

The dragged pane lives inside the renderer: `overlayPortalContainer` now only
hosts the custom drag cursor. The lifted wrapper carries `data-hpt-lifted`, the
dragged pane's leaf wrapper `data-hpt-leaf-raised`, the indicator
`data-hpt-drop-indicator`.

### Added

- `dragPreview?: "indicator" | "snap"` (type `TilingDragPreview`) and
  `dragPreviewMakesRoom?: boolean` on the renderer.
- Theme drag chrome tokens `dragChrome.liftedPane` (the lifted shadow, a
  `drop-shadow` that follows the pane as it is drawn) and
  `dragChrome.dropIndicator` (orange, a colour no pane accent uses: translucent
  fill, soft halo, rounded).
- `./engine`: `DragSubject` (`"pane" | "group"`); the exported
  `DragMachineState`'s `armed` / `dragging` / `settling` states carry an
  optional `subject` (absent: the one pane), and its `armed` / `dragging` states
  an optional `homeFootprint` (the place a release must leave to commit, when
  it is not the anchor). The drag machine's events are internal. Whole-group
  reducers `removeGroupNode`, `swapGroupWithSlot`,
  `insertGroupAdjacent` and `mergeGroupIntoTarget`.

### Breaking changes

- Removed `dragHopEasing`, `ghostTransitSpeedPercent` and `DEFAULT_DRAG_HOP_EASING`:
  there is no ghost hop. Panes, the dragged one included, move on the settle
  curve (`survivorReflowSpeedPercent`).
- Removed `dragGhostMode` and `TilingDragGhostMode` (the compact ghost chip), the
  theme's `ghostChip` slot and `TilingGhostChipContext`.
- Removed `interaction.slotHopInEnabled` and `interaction.ghostPickupScalePercent`
  (and their resolved fields), and `interaction.dragRecovery.frameDeadlineMs`
  (it armed the ghost's animation frame).
- Removed `TilingRenderTileProps.surface` and `TilingRenderSurface`: `renderTile`
  only ever renders the pane (no `"drag-ghost"` / `"drag-cancel"` copies).
- Removed `TilingTheme.ghost` and `TilingThemeGhostTokens`; removed the
  `dragChrome` tokens `ghostLifted`, `ghostSeated`, `ghostTransition`,
  `cancelFlyBack`, `sourceReservation` and `resolveSeatFrame`.
- A release whose pointer never left the pane's own place now cancels instead
  of committing whatever was under it.
- `./engine`: removed `isCssEasing`, `resolveDragEasing`,
  `BASELINE_DRAG_HOP_DURATION_MS` and `INSTANT_DRAG_DURATION_MS`. The drag
  machine's `dragging` state holds `heldFootprint` (was `ghostFootprint`) and
  `leftHome`; its `settling` state no longer carries the fly-back footprints.
- `./devtools`: `AnimationControlDefaults` / `ANIMATION_CONTROL_DEFAULTS` keep
  only `survivorReflowSpeedPercent`; the observability panel drops the link
  toggle, the ghost transit speed, the hop easing presets, the ghost pickup
  scale and the slot hop-in checkbox (and their props); `TilingLiveHitLogState.ghostSeatLeafId`
  is now `landingLeafId`.

## 26.11.3 — 2026-11-10

### Every layout change glides

Panes used to animate only while a drag reflowed them (a 170 ms CSS transform
that scaled each pane per axis); every other layout change snapped. Now every
change glides: opening and closing a pane, a swap, a keyboard move,
maximize and restore, group changes, a drag's reflow, and any layout the host
sets from outside. Each pane moves on one settle curve from `@n-uf/motion`
(now a dependency, `26.11.3`): it launches from where it is drawn toward its
new place, covers 90 % of the way in 92 ms by default, and never passes its
target, so there is no overshoot, no size wobble, and a second change
mid-flight carries on from where the pane is instead of jumping.

Content is never stretched. A pane is laid out once at its new size; while it
glides it is only translated, its chrome (background, border, radius, shadow)
is drawn at the in-between size by a frame layer behind it, and its content is
clipped to that size. A newly opened pane pops in with a uniform scale
(0.87 → 1) and a fade. On maximize the pane glides to fill the view; on
restore it glides back and the other panes, which a maximized view does not
render, pop in. A closed pane disappears at once and the others glide into
its space. A pane under a divider you are dragging follows it 1:1.
At rest nothing extra is written: a resting pane looks exactly as before.
Panes snap under `prefers-reduced-motion`, with `dragAnimationEnabled: false`
and when the tiling container itself is resized. The dragged ghost keeps its
own hop for now.

Each leaf wrapper now carries `data-hpt-leaf` (its tile id) and holds one
hidden `[data-hpt-leaf-frame]` element ahead of the tile. While a pane glides,
the frame layer takes the pane root's chrome and the root's own background,
border colour, shadow and backdrop filter are set transparent inline (with its
transitions off, so they do not replay); they are given back when it rests,
except any the host changed meanwhile.

The CommonJS build (`dist/index.cjs`, `dist/devtools.cjs`) bundles
`@n-uf/motion`, which ships ESM only, so `require("@n-uf/hypr-tiling")` keeps
working on Node versions without `require(esm)` and under CommonJS jest. The
ES module build imports it as a dependency.

### Breaking changes

- `survivorReflowSpeedPercent` now sets the tempo of all pane motion: `100` is
  the default (90 % in 92 ms), `200` twice as fast; still clamped to `[10, 400]`.
- Removed `dragReflowEasing` (panes no longer move on a CSS easing) and
  `DEFAULT_DRAG_REFLOW_EASING`. `dragHopEasing` still sets the ghost's hop.
- Removed `swapBounceMagnitudePercent`: the swap-landing overshoot is gone
  (panes and the seated ghost never pass their target).
- Removed `interaction.coherentTransit` and its resolved field: the swap "dip"
  (both boxes shrinking to ~70 % mid-swap) is gone.
- Removed `interaction.dragRecovery.transitionSlackMs` and its resolved field:
  there is no CSS transition left to wait for.
- `./devtools`: `AnimationControlDefaults` / `ANIMATION_CONTROL_DEFAULTS` lose
  `swapBounceMagnitudePercent` and `coherentTransit`; the observability panel
  drops the swap-bounce slider and the coherent-transit checkbox, and shows the
  pane tempo as its time to 90 %.

## 26.11.2 — 2026-11-09

### React is an optional peer

`react` and `react-dom` are optional peer dependencies now
(`peerDependenciesMeta`), so a project that uses only the framework-free
`./engine` entry (a headless layout core, a server) installs the package
without React and without peer warnings. The `.` and `./devtools` entries still
need React 19; install it alongside as before. `./engine` imports no React, as
`pnpm test:dist` checks on every build, and that suite now also checks the
manifest keeps both peers optional.

## 26.11.1 — 2026-11-09

### Layout geometry on `./engine`

`resolveLayoutGeometry(layout, container, config)` gives where every pane of a
layout tree sits in a container, in CSS px: each shown leaf's rect (`{ x, y,
width, height }`, keyed by leaf id; a group shows its active member) and each
laid-out split's box with the ratio in effect after the floor clamp. It is the
renderer's own leaf-geometry pass (the one behind hit-testing, overlays and
directional focus), so a host that places its own windows by a tree lands where
the renderer would: gutters of `gapPx` + `handleSizePx`, master layouts, static
panes, nothing rounded. `resolveLeafRects` gives the leaves alone. The floor is
the config's: under the default `resizeFloor: "chrome"` it is the collapsed
title bar; pass `resizeFloor: "body"` with `minPaneSizePx` for a minimum pane
size. The tree and config types (`TilingLayoutNode`, `TilingLeafNode`,
`TilingSplitNode`, `TilingGroupNode`, `TilingSplitAxis`, `TilingLayoutConfig`)
are now exported from `./engine` too. Nothing changes in the renderer.

## 26.11.0 — 2026-11-07

The first release published from CI (`.github/workflows/release.yml`): npmjs
through trusted publishing, with provenance, and GitHub Packages. 26.9.10 below
was prepared but never published; its changes ship for the first time here.

### Master layouts prerender

A `layoutMode: "master"` split used to place its slots in px from the measured
container, so a server render (and the hydration pass) drew every slot at 0×0:
a prerendered master layout painted nothing until the scripts ran. Before the
container is measured, the slots are now placed with CSS `calc()` boxes
(`calc(a% + b px)`) derived from the same master/stack geometry, which land on
the px boxes once measured: the layout paints in the first paint and does not
move when it is measured. Measured rendering is unchanged.

## 26.9.10 — 2026-09-24 (not published; first released in 26.11.0)

### Tab strips — rails and pills

Tabs are content-width pills in a rounded rail (2px pad / gap, 1px
`railBorderColor`, `radius + 2`). They never stretch; they shrink only on
overflow (min 56px, ellipsis, `title` tooltip). The strip row keeps a hairline
bottom border and the strip `background`. Active chrome is a pill fill, not
the old `inset 0 2px 0 accent` top edge — `accent` is the `:focus-visible`
outline. Group-strip defaults use a quiet pill
(`tabActiveBackground: rgba(255,255,255,0.08)`); pane-strip defaults
(`TILING_PANE_TAB_STRIP_THEME_DEFAULTS`) use a solid pill
(`rgb(252, 211, 77)` / `rgb(12, 13, 16)`). Additive tokens:
`railBackground`, `railBorderColor`, `nestedTabActiveBackground`,
`nestedTabActiveColor`. When a group member is maximized under a visible pane
strip, the group row is the nested tier (`data-nested="true"`, `--hpt-tab-strip-nested`,
`height − 4`, ~18px indent, `└` tick, nested active tokens).

### Maximize

- `maximize.keepGroupTabStrip` (default `true`) keeps the group tab strip when
  a group member is maximized: the group is painted at viewport size with a
  render-time `activeMemberId` override (layout is not mutated). This is a
  behaviour change for grouped leaves — strip height is subtracted from the
  maximized member. Set `false` for the previous leaf-only maximize. The
  top-level pane strip's group tab now labels the maximized member, not the
  stored active member.

### Pane tab strip

- `paneSwitching.showTabStrip` accepts `true` / `false` / `"maximized"`.
  `"maximized"` paints the top-level strip only while a pane is maximized.
- `paneSwitching.tabStrip` (`placement`, `height`, `theme`, `renderTabLabel`)
  themes that strip with the group-strip token vocabulary
  (`--hpt-group-tab-*`, including `tabHoverColor`). Default placement `"top"`,
  height and theme match the group strip. `"bottom"` mounts the strip after
  the viewport. Root class `hpt-pane-tab-strip` (plus shared `hpt-tab-strip`).
- Lab chrome (wordmark / pickers / content toggle) renders only when
  `showTabStrip === true` and those lab hooks are present.

### Tab groups — built-in strip contrast

- Inactive group tabs no longer paint at `opacity: 0.55`. Label color is `tabColor` at full opacity; hover uses the new `tabHoverColor` token (`--hpt-group-tab-hover-color`). Default `tabColor` stays `rgb(148, 163, 184)` on `rgba(0, 0, 0, 0.45)`.
- `TilingGroupTabStripTheme.tabHoverColor` is additive; omitted values keep the default `rgb(226, 232, 240)`.

### Docs

- Home: the hero slot is a tab group, hypr-tiling | Proof | Scenarios, with the hero active on first paint; the four original tiles keep their places and widths. Proof facts (suite and test counts, gzip sizes, dependencies, license, version) are generated from the package. Scenarios run through the public command dispatch and the workspace-set controller.

## 26.9.9 — 2026-09-24

### Tab groups — built-in strip is the canonical rendering

`showGroupTabStrip` already defaults to `true` (no default flip). Hosts that
pass `false` keep the strip hidden. New `groupTabStrip` options are additive.

- `groupTabStrip.placement` `"top"` (default, above the pane header) or `"bottom"` (under the pane body). `height` default `28` (px). Both placements subtract that height from the member content box.
- `showEject` (default `true`) ejects the active member (`remove-from-group`). `showUngroup` (default `true`) ungroups. Both sit at the right end of the strip.
- `theme` (`TilingGroupTabStripTheme`) is optional CSS values — `background`, `borderColor`, `tabColor`, `tabActiveColor`, `tabBackground`, `tabActiveBackground`, `accent`, `fontFamily`, `fontSize`, `letterSpacing`, `radius`, `gap`, `paddingX`, `controlColor`, `controlHoverColor` — resolved over the dark/amber default and applied as inline styles plus `--hpt-group-tab-*` custom properties (same partial-token path as `dragChrome`).
- `renderTabLabel(member)` overrides the tile-title label. `member` is `{ id, tileId, title, active }`.
- The strip is a `role="tablist"` of `role="tab"` buttons (`aria-selected`, Left/Right/Home/End). Labels ellipsize with a `title` tooltip. The active-indicator transition is disabled under `prefers-reduced-motion`.
- A drop on a built-in tab inserts at that tab's index (`TilingDropIntentState.memberInsertIndex`). A drop past the last tab, and every host `groupDropTargetRef` hit, still appends.

### Multi-select grouping

- Pane args gain `multiSelectionCount: number` — how many leaves are multi-selected in the active workspace (`0` when none). Every pane of that workspace reports the same count, including panes that are not themselves selected, so a host can show Cancel when only one tile is selected. Inactive retained panes and the drag-ghost / drag-cancel surfaces report `0`.

### Drop preview

- `TilingLeafPreviewMode` gains `"group-merge"`. While a drag hovers a group-merge target (built-in group tab strip, or a host `groupDropTargetRef` hit with `fallbackReason: "host-group-drop-target"`), the target pane's `preview.mode` is `"group-merge"` (`role: "drop-target-result-shadow"`). The drag source and every other pane keep `preview: null` for that intent. Live drag mode still suppresses the per-tile preview.

## 26.9.8 — 2026-09-24

### Docs

- README, CHANGELOG intro and the docs home state the calendar-versioning contract: active development, releases may break compatibility, pin exact versions.

### Multi-select grouping

- Pane args gain `onClearMultiSelection()` — clears the whole selection from host chrome (same path as Escape).

### Tab groups — host drop target

Additive. Hosts that hide `grouping.showGroupTabStrip` and paint their own chips can still offer drag-to-group.

- `TilingRenderTileProps.groupDropTargetRef: React.RefCallback<HTMLElement | null>` — attach it to the element (title bar, chip strip, or both; the same callback may be attached to several elements) that should accept "drop here to group with this pane". Inert on the drag-ghost and drag-cancel surfaces.
- While `grouping.enable` is on, a pointer over a registered element resolves `group-merge` on the same commit path as the built-in strip (`deriveCandidateTree` / projected layout). A loose leaf becomes a new group `{target, source}` with the source active; an existing group appends the source and makes it active. One commit; pane identity is preserved under `paneIdentity: "stable"`. Works with `showGroupTabStrip` either `true` or `false`.
- Precedence: built-in group tab strip, then the host element (it wins over the centre swap and over any edge band the element covers), then uncovered edge bands (`edge-insert`), then the pane centre (`swap`). The drag source's own target, and a group that already contains the source, fall through to that body partition.
- Inserting at a hovered chip index is not part of this change; a group target appends.

## 26.9.7 — 2026-09-24

### Workspaces — reset to defaults

Additive. No default key bindings; hosts opt in.

- `resetWorkspaceLayout(set, defaults, workspaceId?)` — replace one
  workspace's `layout` and `name` from the seed workspace of the same id
  (`workspaceId` omitted → `set.activeId`). Missing seed id → `layout: null`,
  name kept. `activeId` unchanged. Same-reference when nothing changes.
- `resetWorkspaceSet(set, defaults)` — restore the seed set, keeping
  `set.activeId` when that id exists in the seed. Same-reference when
  already equal.
- `workspaceSetEquals(a, b)` — structural equality over ids, names,
  `activeId`, and persisted layout trees.
- Commands `{ kind: "reset-workspace"; workspaceId? }` and
  `{ kind: "reset-workspaces" }`, gated by `workspacesEnabled` and the
  renderer `workspaceDefaults` seed (no-op without the seed). Emit through
  `onWorkspacesChange`; never fire `onWorkspaceSwitch`.
- `TilingRenderer` set-mode prop `workspaceDefaults?: TilingWorkspaceSet`.
- Controller `defaults` option, `reset("workspace" | "all", workspaceId?)`,
  and `atDefaults` (`true` when `reset("all")` would change nothing, whichever
  workspace is active).

### Docs

- Workspace navigation (26.9.3–26.9.6) documented across the package README,
  root README, agent records, and docs site: set ops, set controller, renderer
  set-mode, tab strip, commands/keymap, swipe gates, transitions, and switch
  `via` including `"tab-drop"`. Hosts must not switch again from `onMoveLeaf`.
  Changelog restores the missing `## 26.9.4` heading so 26.9.5 and 26.9.4 stay
  distinct.

## 26.9.6 — 2026-09-24

Drag-source mount identity across a tab drop. Additive; no default changes.

- **Fixed: a dragged pane no longer remounts when its drag has no in-tree
  candidate.** Under `paneIdentity: "stable"` the live-drag display tree
  lifts the source out whenever the pointer is over nothing or over an
  external target (a workspace tab); the pool used to drop the pane's entry
  there, so the release — in-tree, external claim, or a move into another
  workspace — remounted it and lost in-pane local state. The source now stays
  parked in the pool through `dragging` and `settling` (last render props,
  transient flags cleared, like `inactiveWorkspaces: "keep-mounted"`
  retention) and the release reseats the same mount.
- **Tab drop honours `interaction.workspaces.followMovedLeaf`.** A plain
  (non-spring-loaded) release on a workspace tab with `followMovedLeaf: true`
  moves the leaf AND switches `activeId` in ONE `onWorkspacesChange`, the
  same edge `move-leaf-to-workspace` takes, and fires
  `onWorkspaceSwitch({ via: "tab-drop" })` + focus memory for the moved leaf.
  Hosts that switched from `onMoveLeaf` should stop: a second commit paints
  the leaf seated only in an inactive workspace first, which under
  `inactiveWorkspaces: "unmount"` is itself a remount. `followMovedLeaf:
  false` (default) is unchanged — the set is reported moved, not switched.
- **`TilingWorkspaceSwitchVia` gains `"tab-drop"`** (additive union member;
  exhaustive `switch`es over the union need a new arm).

## 26.9.5 — 2026-09-23

Three desktop disambiguation gates on the workspace wheel-swipe FSM. Hosts on
26.9.4 semantics keep `modifier: null` (gate 1 off) and pick up gates 2–3,
which only remove false-positive arms. Touch swipe is unchanged except that it
ignores `modifier`.

- **BREAKING (type): `WheelInputSample` and the swipe `WHEEL` event require `metaKey` / `altKey` / `shiftKey`.** Custom `WheelTouchInputPort` implementations must stamp the DOM modifier flags (the built-in `createDomWheelTouchPort` does). `ctrlKey` is still the pinch-zoom reject.
- **`TilingWorkspaceSwipeConfig.modifier: "meta" | "alt" | "shift" | null`** — default `null` (no modifier required). When set, a wheel run arms only while that key is held on the arming samples; once `tracking`, releasing it does not cancel or convert the gesture to scroll. `ctrlKey` still rejects regardless. Touch ignores `modifier`. `overscroll-behavior-x: contain` still applies; the port `preventDefault`s only while `tracking`, so a wheel without the modifier scrolls normally.
- **Behaviour change (tightening): sequence-start gating.** A wheel run is the samples with gaps `< wheelIdleMs`. Only the start of a fresh run may arm: if the first sample(s) fail (vertical-dominant, modifier missing, chain can still scroll, …), the run is claimed by scroll (`idle.runClaimedByScroll` + `lastWheelTs`) and later samples of that run cannot arm — even if they become horizontal. After `lockout` expiry, a momentum tail that continues the committed run still cannot arm.
- **Behaviour change (tightening): whole-window horizontal lock.** `|dx| > 2·|dy|` still applies per sample at arming; the same ratio must also hold on the accumulated `armed` window (`|travelDy| ≤ |travelPx| / 2`) until travel reaches `thresholdPx`. A gradually diagonal path is rejected and the run claimed by scroll. Once `tracking`, vertical drift is still tolerated.
- **`switch.wheelSwipe: { modifier: "meta" }`** resolves into `switch.swipe.modifier` through the existing partial-config path (`resolveWorkspaceSwipeConfig`).

## 26.9.4 — 2026-09-23

Engine-owned workspace navigation on top of the 26.9.3 workspace set: tile-keyed
set ops and `revealTile`, typed workspace commands and an opt-in keymap fragment,
a debounced `useTilingWorkspaceSetController` for persisted sets, pool-aware set
rendering with explicit orphan policy, trackpad/touch swipe and slide/fade switch
transitions, and spring-loaded tab drop with drag `REARM`. The set-mode wrapper
dispatches every gesture through `TilingCommand` and reports the next
`TilingWorkspaceSet` on `onWorkspacesChange`. **Three breaking changes** — read
the first three bullets.

- **BREAKING (type): `TilingCommand` gains four kinds — exhaustive switches with a `never` guard fail typecheck**: `switch-workspace` (`workspaceId` or 1-based `index`), `cycle-workspace`, `move-leaf-to-workspace` (`workspaceId` or neighbour `direction`; omitted `leafId` → focused leaf; `follow` defaults from `interaction.workspaces.followMovedLeaf`), `reveal-tile`.
- **BREAKING (type): `TilingCommandGates` gains `workspacesEnabled`**: `false` in single-layout mode and when `interaction.workspaces.enable` is `false`; those commands are then a no-op.
- **BREAKING (behaviour): set-mode layout healing is per active tree, not set-wide force-seat.** In set mode `tiles` is the whole pool, but coverage is checked **per tree**: the active workspace's layout is healed against the tiles *it* seats only. Pre-26.9.4 the wrapper reused the single-layout heal, so a pool tile shown only in another workspace was force-seated into the active tree on the next integrity settle and a seat for an unknown tile was pruned. Single-layout mode is unchanged. Hosts that relied on the implicit prune must opt into `orphanTiles: "seat-in-active"` (see pool renderer bullets).

### Engine set ops

- **`TilingWorkspacePlacement` `region`** — `{ kind: "region"; region: "start" | "end" }` seats the leaf `left` of the reading-order first leaf / `right` of the last, via `insertLeafInto`'s `adjacent` path. A group-member neighbour seats beside the group node, not inside it. A `null` destination becomes the bare leaf. `TILING_DEFAULT_WORKSPACE_PLACEMENT` stays root-second.
- **`moveTileToWorkspace(set, tileId, to, placement?, options?)`** — tile-keyed `moveLeafToWorkspace`. A tile seated nowhere is seated only when `options.leaf.id` is given (the engine never invents leaf ids); otherwise the set is unchanged.
- **`MoveTileToWorkspaceOptions`** — `{ leaf?: { id } }` mint id for `moveTileToWorkspace` when the tile has no seat.
- **`showTileInWorkspace(set, tileId, to, placement?)`** — tile-keyed `showInWorkspace`. Unchanged when the tile is unknown, already shown in `to`, or `to` is unknown.
- **`hideTileFromWorkspace(set, tileId, from)`** — tile-keyed hide; returns `{ set, orphaned }`. `orphaned` is `true` when the tile now has no seat anywhere.
- **`TilingHideTileResult`** — `{ set, orphaned }` return of `hideTileFromWorkspace`.
- **`removeTile(set, tileId)`** — drop every seat of the tile. Unchanged when the tile is seated nowhere.
- **`revealTile(set, tileId, prefer?)`** — pick `prefer` when it shows the tile, else the first workspace in tab order that does; switch `activeId` and activate a group member tab as needed. Returns `null` when the tile is seated nowhere; same set reference when `changed` is `"none"`.
- **`TilingRevealTileResult`** / **`TilingRevealTileChanged`** — `{ set, workspaceId, leafId, changed: "none" | "tab" | "workspace" | "both" }` return of `revealTile`.

### Workspace commands & keymap

- **`interaction.workspaces?: boolean | { enable?; followMovedLeaf?; switch?; springLoad? }`** — default `enable: true`, `followMovedLeaf: false`. Resolved as `ResolvedTilingWorkspacesCapability` (includes `switch` and `springLoad`; see swipe / transition / spring-load sections).
- **`WORKSPACE_KEY_BINDINGS`** — opt-in chord→command fragment (`Alt+Arrow` cycle, `Alt+1..9` switch by index, `Alt+Shift+Arrow` move+follow). Not merged into `TILING_KEYMAP_DEFAULTS`; hosts spread it into `interaction.keyBindings.bindings`.
- Set-mode wrapper dispatches the four workspace commands through the existing `TilingCommandHandle` / `dispatchCommand` path and reports the next set on `onWorkspacesChange`.
- **`reveal-tile`** dispatches engine `revealTile(set, tileId, activeId)` (prefers the active workspace when it shows the tile), updates the wrapper's focus memory for the revealed leaf, and fires `onWorkspaceSwitch({ via: "reveal" })` when `activeId` changed.
- **`onWorkspaceSwitch?: (event: { from; to; via: "tab" | "key" | "command" | "swipe" | "spring-load" | "reveal" }) => void`** — fired beside `onWorkspacesChange` when `activeId` changes through the renderer. `"tab"` is reserved (not emitted yet); a host tab strip that calls `switch-workspace` is reported as `"command"`.

### Set controller

- **`useTilingWorkspaceSetController`** — host-agnostic session over a persisted `TilingWorkspaceSet`: tree edits (divider, rearrange, tab activation, in-tree drop) coalesce for `treeDebounceMs` (default 400) and commit once with reason `"tree"`; `create` / `rename` / `remove` / `switch` commit immediately as `"lifecycle"`; `moveTile` as `"move"`; `reveal` as `"reveal"` when `changed !== "none"`. Every mutation folds pending trees first so a lifecycle commit never drops an in-flight tree edit. `readOnly` keeps switches local and commits nothing. Pending trees flush synchronously on unmount. Replaces the `localTrees` / `pendingRef` / `lastPersistedRef` block a set host otherwise keeps by hand.
- **`TilingWorkspaceSetCommitReason`** — `"tree" | "lifecycle" | "move" | "reveal"`.
- **`foldPendingTrees` / `viewedWorkspaceSet` / `diffWorkspaceTreeLayouts` / `adoptIncomingWorkspaceTrees` / `classifyIncomingWorkspaceSet`** — framework-free helpers the hook uses (also on `./engine`).

### Pool-aware set renderer

- **Set mode `tiles` is the whole pool** — pass every tile any workspace seats; active-tree healing never force-seats a tile seated only elsewhere (see breaking bullet above).
- **`orphanTiles?: "seat-in-active" | "ignore" | "report"`** (set mode, default `"report"`) — a pool tile no workspace seats / a seat whose tile is not in the pool. `"report"` leaves the set untouched and calls `onIntegrityIssues`; `"seat-in-active"` runs `repairWorkspaceSet` (orphans seated `TILING_DEFAULT_WORKSPACE_PLACEMENT` in the active tree, unknown seats pruned) once per set identity and emits the repaired set on `onWorkspacesChange`, then reports what it repaired; `"ignore"` does neither.
- **`mintLeafId?: (tileId) => string`** (set mode) — leaf id for a seat minted by `"seat-in-active"`; default `` `leaf:${tileId}` ``.
- **`onIntegrityIssues?: (issues: ReadonlyArray<TilingWorkspaceSetIssue>) => void`** (set mode) — fires when the issue **fingerprint** (`kind|workspaceId|leafId|tileId` rows) changes; an empty list fires once when the last issue clears. Not called under `"ignore"`.
- **`inactiveWorkspaces?: "unmount" | "keep-mounted"`** (set mode, default `"unmount"`) — `"keep-mounted"` keeps a tile-keyed stable pane (`paneIdentity: "stable"`) whose tile is seated **only** in an inactive workspace parked in the hidden pool (`display: none`) instead of unmounting it. Costs: retained DOM + React subtree; retained only after first paint; empty active workspace still unmounts everything; no-op under `paneIdentity: "slot"`.
- **`TilingRenderTileProps.workspaceId: string`** / **`seatCount: number`** — the workspace the pane is painted in and how many workspaces seat the tile. Single-layout mode reports `TILING_MAIN_WORKSPACE_ID` / `1`. A retained pane keeps the workspace id of its last live paint.
- **`TilingOrphanTilePolicy`** / **`TilingInactiveWorkspacesMode`** — the two prop unions (`.` and `./engine`).

### Swipe navigation

- **`interaction.workspaces.switch?: { wheelSwipe?: boolean | Partial<TilingWorkspaceSwipeConfig>; touchSwipe?: boolean; transition?: "none" | "slide" | "fade" }`** — opt-in swipe (both default `false`) and switch transition (default `"none"`). Resolved as `ResolvedTilingWorkspaceSwitchCapability` (`resolveWorkspaceSwitchCapability` on `./engine`). When swipe is enabled the set-mode root carries `overscroll-behavior-x: contain` and `touch-action: pan-y` for touch. A committed swipe dispatches `cycle-workspace` and fires `onWorkspaceSwitch({ via: "swipe" })`.
- **`useWorkspaceSwipe(): { progress, target, phase }`** + **`TilingWorkspaceSwipeScope`** — headless read of the gesture (`progress` `-1..1`, negative = previous). Live when the hook and the set-mode renderer share a scope. Types `TilingWorkspaceSwipeSnapshot`, `TilingWorkspaceSwipePhase`, `TilingWorkspaceSwipeTarget`; `TILING_WORKSPACE_SWIPE_DEFAULTS` on `.`.
- **`workspaceSwipeReducer(state, event, config?)`** (`./engine`) — pure swipe FSM `idle → armed → tracking → settling → lockout → idle`. Commits when `|progress| ≥ commitFraction` or peak velocity `≥ commitVelocityPxMs`; `settling(commit)` carries `cycle-workspace`. Helpers `resolveSwipeArming`, `swipeProgressOfTravel`, `shouldCommitSwipe`, `swipeCommitCommand`, `hasSwipeNeighbour`, `swipeTargetOfTravel`, `workspaceSwipeSnapshot`, `resolveWorkspaceSwipeConfig`; constants `TILING_WORKSPACE_SWIPE_INITIAL_STATE` / `_EMPTY_CONTEXT` / `_IDLE_SNAPSHOT`.
- **Swipe settle waits for the switch transition** — with `switch.transition` not `"none"`, the swipe FSM stays `settling` until `WorkspaceTransitionStage` finishes (commit or cancel); `SETTLE_DONE` then moves to `lockout` / `idle`. With `"none"`, reduced motion, or no mounted stage the settle is immediate. `settleGate` on `UseWorkspaceSwipeDriverParams` (wrapper implements it over the stage's `onSettled`).
- **Ports** — `WheelTouchInputPort` / `WheelTouchInputListener` / `WheelInputSample` / `TouchInputSample` and `ScrollChainPort` (`./engine`); DOM adapters `createDomWheelTouchPort`, `normaliseWheelDelta`, `createDomScrollChainPort`, `canElementScrollFurther` (`.`).

### Switch transition

- **`TilingWorkspaceTransitionMode`** — `"none" | "slide" | "fade"`. Default `"none"`.
- **`TilingWorkspaceTransitionDirection`** — `"prev" | "next"`.
- **`TilingWorkspaceTransitionConfig`** / **`DEFAULT_WORKSPACE_TRANSITION_CONFIG`** — `{ mode: "none", durationMs: 200, easing }`.
- **`resolveTransitionMode(requested, { reducedMotion, degraded })`** — reduced motion → `"none"`; degraded canvas capture falls `"slide"` → `"fade"`.
- **`transitionTransform(progress, direction, mode)`** — compositor-friendly `translateX` / opacity for outgoing clone and live incoming tree.
- **`captureViewClone(root)`** — viewport `cloneNode(true)`; copies `<canvas>` via `drawImage`; strips hit-test `data-*`; `degraded: true` on tainted / oversized canvases (16 M pixel budget).
- **`WorkspaceTransitionStage`** / **`useWorkspaceTransition`** — stage + `begin({ direction, mode })` / `scrub(progress)` / `finish("commit" | "cancel")`. The set-mode wrapper mounts the stage inside the viewport and drives it: `begin` before `onWorkspacesChange` for renderer-driven switches and before a host-driven `activeId` change; tracking swipe scrubs `progress`; short release settles with `finish("cancel")`; committed swipe keeps its capture. `cycle-workspace` keeps cycle direction across wrap-around; other switches derive `prev` / `next` from tab order. Hosts that manually drove `useWorkspaceTransition` should use `interaction.workspaces.switch.transition` instead.
- **`theme.workspaceTransition?: { durationMs; easing }`** — optional motion tokens; `resolveWorkspaceTransition` fills 200 ms + drag-hop easing.

### Spring-loaded tab drop

- **`springLoadReducer(state, event, config?)`** (`./engine`) — dwell FSM `idle → dwelling → fired` over workspace-tab hover; `TICK` at `dwellMs` fires once with `intent: { kind: "commit-and-rearm", leafId, workspaceId, placement }`. Helpers `springLoadFireAt`, `isWorkspaceTabDragHover`; constants `TILING_SPRING_LOAD_INITIAL_STATE`; types `TilingSpringLoadState` / `TilingSpringLoadEvent` / `TilingSpringLoadIntent` / `TilingSpringLoadPhase`.
- **`TILING_SPRING_LOAD_DEFAULTS`** / **`TilingSpringLoadConfig`** — `{ dwellMs: 500 }`; `resolveSpringLoadConfig(partial?)`. **`TilingSpringLoadCapability`** — `Partial<TilingSpringLoadConfig> | false`; `resolveSpringLoadCapability(value)` → config or `null`.
- **`interaction.workspaces.springLoad?: TilingSpringLoadCapability | null`** (set mode, default off) — while a pane drag reports `kind: "workspace-tab"` external hover over a non-active workspace, the wrapper runs `springLoadReducer` and arms a dwell timer. On fire: claimed external commit, one `onWorkspacesChange` with `moveLeafToWorkspace` + `switchWorkspace` (with transition when configured), `onMoveLeaf` + `onWorkspaceSwitch({ via: "spring-load" })`, then drag `REARM` on the leaf's new seat under the held pointer. Active workspace tab never dwells; release / Escape mid-dwell runs ordinary tab drop / cancel.
- **Drag machine `REARM` event** (`DragRearmEvent`, `./engine`) — starts a drag from `idle` without `pointerdown` at the current pointer on a new leaf seat after spring-load commit. Accepted only in `idle` (`canRearmDrag`). `rearmPointerAnchorOffset(footprint, client)` — default grab offset.

## 26.9.3 — 2026-09-22

Engine-native workspace set, plus the titlebar-only pane collapse that was
pending as "Unreleased", plus the React-free `./engine` entry fix. Additive minor for the
workspace set; the collapse work carries **two default-only breakages** — read
its first two bullets.

### Note

26.10.0 was published under a mis-numbered calendar version (month 10 ≠
September) and was unpublished from npm; 26.9.3 supersedes it with identical
workspace-set API plus the React-free `./engine` entry. (`YY.M.R`: `M` is the
calendar month of the release — September is `9`.)

### Workspace set

- **`TilingWorkspaceSet`** — `{ workspaces: [{ id, name, layout }], activeId }`
  over one tile pool. Pure `set → set` ops: `createWorkspace`,
  `renameWorkspace`, `deleteWorkspace` (refuses the last; returns
  `removedTileIds` shown only there), `switchWorkspace`, `cycleWorkspace`,
  `setWorkspaceLayout`, `moveLeafToWorkspace(set, leafId, to, placement?)`,
  `showInWorkspace`, `hideFromWorkspace`, `workspaceSetOfLayout`,
  `activeWorkspace`, `findWorkspaceById`, `queryWorkspaceSet`,
  `normalizeWorkspaceName`. Limits `TILING_WORKSPACES_MAX` (12) and
  `TILING_WORKSPACE_NAME_MAX_CHARS` (40) are enforced at create / rename.
- **Integrity** — `workspaceSetIssues(set, { expectedTileIds? })` walks the
  invariants (unique non-empty workspace ids, valid names, `activeId`
  exists, every tree structurally valid, one leaf id ↔ one tile id across
  the set, no orphan / unknown tile against `expectedTileIds`);
  `repairWorkspaceSet` fixes deterministically and returns the reasons.
- **`TilingWorkspacePlacement`** + `insertLeafInto` / `extractLeafNode`
  (engine) — the seat-and-extract halves the movers share, now public so the
  set ops reuse them instead of duplicating tree code.
- **`TilingRenderer` workspace-set mode** — `workspaces` +
  `onWorkspacesChange` (`TilingRendererWorkspaceSetProps`) as the alternative
  to `layout` + `onLayoutChange`; `TilingRendererProps` is unchanged and the
  mode-independent surface is `TilingRendererCommonProps`. The active tree is
  painted; a switch does not remount a pane whose leaf exists in both
  workspaces. Uncontrolled focus and maximize are remembered per workspace;
  a drag in flight is cancelled when its source leaf leaves the controlled
  tree (workspace switch). `renderEmptyWorkspace(workspace)` fills a `null`
  layout. `onMoveLeaf(leafId, from, to)` reports a tab drop.
- **Native workspace-tab drop target** — `TilingExternalDragHover` is now the
  union `TilingExternalDropHover | TilingWorkspaceTabDragHover` (a bare
  `{ targetId, point }` literal is still the former). A
  `kind: "workspace-tab"` hover settles in set mode by
  `moveLeafToWorkspace` through the 26.9.2 claim-before-settle path — no
  host hit-test, no host claim. `resolveWorkspaceTabHover(targets, point)`
  is the pure hit-test; `TilingGhostChipContext.workspaceId` names the
  destination for the chip.
- **`resolveExternalDragHover` / `onExternalDragHoverChange`** renderer
  props — engine-driven hover resolution (called per processed drag frame
  and synchronously at release) as the alternative to feeding
  `externalDragHover` from host state.
- **`onExternalDrop`** now receives the full hover as a 4th argument and may
  return `false` to decline the claim (the release then cancels with the
  fly-back). Existing 3-argument `void` hosts are unaffected.
- **Headless `useTilingWorkspaceTabs` / `TilingWorkspaceTabs`** — `tablist`
  / `tab` / `tabpanel` props, roving focus, Arrow / Home / End / Enter /
  Space / F2 / Delete (`resolveWorkspaceTabKey` is the pure model),
  `onRenameRequest` / `onCloseRequest` affordances with `tab.rename` /
  `tab.close` / `create` committing through the engine ops, and
  `rendererProps` that make every tab a native drop target. Renders
  nothing; classes come only from the new theme tokens.
- **Theme tokens** `TilingTheme.workspaceTabs`, `workspaceTab`,
  `workspaceTabActive`, `workspaceTabDropTarget` (all optional strings).

### Pane collapse (previously "Unreleased")

- **BREAKING (default only): `resizeFloor` now defaults to `"chrome"`.** An
  interactive resize can size a pane out to its collapsed titlebar/chrome
  extent with no opt-in. The old content floor remains as `resizeFloor:
  "body"` on `TilingLeafNode` (per-leaf) or `TilingLayoutConfig` (library-wide).
- **BREAKING (default only): a collapsed pane's body stays mounted.**
  `TilingLayoutConfig.collapseBodyMode` is `"keep-mounted"` | `"unmount"`
  (default `"keep-mounted"`). The prior unmount-on-collapse behavior is
  `collapseBodyMode: "unmount"`.
- **Titlebar-only pane collapse (`paneTitleBarControls.collapse`, opt-in).**
  Collapse pins the pane to its chrome extent on the split axis; the body is
  hidden (`display: none`). Collapsed panes stay draggable. Axis is recorded
  so a drag re-parent reasserts the pin on the new split. Both-collapsed
  siblings stay collapsed; leftover axis space is an intentional split slack
  void (drag or nudge the divider to expand both).
- **`onPaneCollapsedChange`** — `{ leafId, collapsed }` after the layout
  edit, so a host can retitle or react without parsing the tree.
- **`minBBoxPx`** — leaf-scoped resize floor that travels with the pane.
- **`TilingCommandGates.collapseEnabled`** gates `toggle-collapse` /
  `set-collapsed`. Non-interactive `titleBarContent` no longer swallows
  titlebar drag.

### Fixed

- **`./engine` entry no longer pulls the React renderer chunk; safe to import
  from server / react-server layers (Next route handlers).** In 26.10.0 (the
  mis-numbered first publish of this release) `dist/engine.mjs` re-exported from the code-split chunk that also backs `.`
  (the whole renderer — `createContext`, hooks, theme), and `engine.ts` itself
  re-exported `accentHue`, `BASELINE_DRAG_HOP_DURATION_MS`, and
  `INSTANT_DRAG_DURATION_MS` from `react/`. Importing
  `@n-uf/hypr-tiling/engine` from a Next.js route handler therefore evaluated
  React's `react-server` build and failed with
  `TypeError: createContext is not a function`. The three demoted symbols now
  live in the engine layer (`engine/accent-hues.ts`, `engine/drag-timing.ts`;
  same names, same values, `.` exports unchanged), and `engine.ts` is built as
  its own tsup configuration with code splitting off, so
  `dist/engine.{mjs,cjs}` is a standalone bundle with no `react` /
  `react-dom` import and no chunk shared with `.` / `./devtools`. Guarded by
  `__tests__/engine-entry-react-free.test.ts` (`pnpm test:dist`, run in CI and
  `prepublishOnly`) and by the `engine ↛ react` layering guardrail, which now
  also scans the `engine.ts` entry file. No public API change (all three API
  reports identical).

## 26.9.2 — 2026-09-21

Compact drag ghost + external-drop claim (26.9.x standalone subset of the
WorkspaceSet drag scope). Additive; default drag behaviour is unchanged.

- **`TilingRendererProps.dragGhostMode`** — `"footprint"` (default, today's
  tile-sized ghost) | `"compact"` (always the cursor-anchored chip) |
  `"auto"` (chip while `externalDragHover` is set, footprint otherwise).
  Footprint ↔ compact transitions over ~140 ms scale/opacity;
  `prefers-reduced-motion` is instant. Same `overlayPortalContainer` as
  the footprint ghost.
- **`TilingRendererProps.externalDragHover`** — host-reported
  `{ targetId, point }` while the pointer is over chrome outside the
  tiling tree. The engine does not hit-test host chrome.
- **`TilingRendererProps.onExternalDrop`** — `(leafId, targetId, point)`
  fired on release while hover is set, **before** the FSM settles. Marks
  the drag `claimed` and skips `DragCancelOverlay`. Absent → existing
  cancel + fly-back.
- **Theme slot `TilingTheme.ghostChip`** — `(ctx: { leafId, title?,
  point, targetId? }) => ReactNode`. Host paints the chip contents;
  default is a minimal neutral chip (title / leaf id).

## 26.9.1 — overlay portal container (theme scoping)

Patch release. The drag overlays (ghost, custom cursor, cancel fly-back) still
default to a `document.body` portal so `position: fixed` stays window-relative,
but a host can now redirect that portal:

- **`TilingRendererProps.overlayPortalContainer`** — `HTMLElement | null |
  (() => HTMLElement | null)`. The thunk is evaluated every render so a
  late-mounted container (ref / callback) is picked up without remounting the
  renderer. `null` / omitted falls back to `document.body`. Both
  `DragPaneOverlay` and `DragCursorOverlay` (and the cancel fly-back) use the
  same resolved container.
- **Containing-block caveat:** the container must not sit under an ancestor
  with `transform` / `filter` / `backdrop-filter` / `perspective` /
  `contain: paint` (or `layout` / `strict` / `content`) / `will-change` of
  those. The overlays still use window-relative client coordinates; a
  containing-block ancestor reintroduces ghost↔seat drift.
- Use this when host theme tokens (CSS variables on a scoped root) must
  inherit into the ghost. Do not add a second scoping mechanism. Overlay
  z-indexes (ghost 220, cursor 230, cancel 219) are relative to the
  container's stacking context, not the document.
- The body default exists for two independent reasons: containing-block
  immunity (`position: fixed` stays window-relative) AND the ghost staying
  outside the React root's event-delegation scope. Redirecting the DOM
  mount does not change the delegation invariant — React still walks
  fibers, and measurement selectors stay root/viewport-scoped.

## 26.9.0 — themeable drag chrome + stable pane identity

Feature release (calendar-aligned `YY.M.R`; `26.9` = September, `.0` = first
release of the month). **One breaking theme-shape change** — read the first
bullet.

- **BREAKING (theme shape): `paneShell.dragSourceOpacity` removed.** The
  picked-up source pane's dim is now `dragChrome.sourcePane` (see below) and
  is applied by the RENDERER to the whole leaf wrapper — title AND content,
  one opacity — for the default tile and a custom `renderTile` alike. Custom
  panes that applied their own `isDragSource` fade should drop it (it now
  double-dims). A consumer theme object that still spells
  `paneShell.dragSourceOpacity` fails typecheck (excess property); delete the
  line or move the value to `dragChrome: { sourcePane }`.
- **New theme slot `dragChrome` (`TilingThemeDragChromeTokens`, optional +
  partial).** Every renderer-painted drag surface reads theme tokens, so a host
  can make the drag state look exactly like its at-rest pane. Tokens:
  `ghostLifted` / `ghostSeated` / `ghostTransition` (ghost WRAPPER elevation /
  scale / opacity / tint delta — outside the `ghost.surface` shell),
  `cancelFlyBack`, `sourceReservation` (the content-less seat's full surface —
  radius / border / background / shadow), `sourcePane` (whole-pane source
  dim), `dropTarget` (drop-target leaf highlight, default none),
  `dropIntentLayer` (default tile's edge/center hint frame radius + border
  width), `cursorBadge` + `cursorBadgeValid` / `cursorBadgeInvalid` /
  `cursorBadgeNeutral` (the pointer-pinned drop-validity badge shape + tones),
  and `resolveSeatFrame(accent)` (the seat's hop-in frame; default =
  `resolveFocusFrame`). `resolveDragChrome(theme)` fills omitted tokens with a
  PANE-SHELL-INHERITING default: the seat wears `paneShell.surface`, the ghost
  wrapper carries a small neutral elevation + `opacity-95`, no drop-target
  highlight. A theme that passes nothing never shows a look it did not author.
- **Default drag look changed for `clean-flat` / `mosaic` / consumer themes.**
  The renderer no longer hardcodes the neon look in the drag path: no
  `rounded-xl` seat, no `scale-[1.01]` + slate-950 drop shadow on the ghost
  wrapper, no cyan/rose/slate cursor badge unless the theme asks. The built-in
  `neon-terminal` theme now carries that exact look in its own `dragChrome`, so
  the showcase is unchanged.
- **Live-drag observability layers default OFF.** `TILING_OBSERVABILITY_COLOR_ENABLE_DEFAULTS.dragSourceBorderEnabled` /
  `dragTargetBorderEnabled` are now `false`: the pink seat tint + source border
  and the cyan drop-target border / fill / inset shadow were inline-style debug
  overlays painting over every consumer's drag. Toggle them in the observability
  panel (or pass `observabilityColorEnables`) when diagnosing drop resolution.
  Preview-mode projected-landing layers are unchanged.
- **Stable pane identity across drag → drop → settle (`paneIdentity` prop,
  `TilingPaneIdentityMode = "auto" | "stable" | "slot"`).** The split tree is
  reconciled positionally, so an insert drop (leaf moves to another branch)
  used to unmount + remount the pane and a swap handed each instance the other
  tile's props — host content re-initialized after every drop. In `"stable"`
  mode panes render ONCE each in a hidden tile-keyed pool and their DOM node is
  relocated (layout-effect `appendChild`) into whichever slot shows their tile;
  the React instance (hooks, state, refs, iframes, scroll) is the same object
  through drag → drop → settle and every other tree edit. `"auto"` (default)
  is `"stable"` on a client-only mount and `"slot"` (the legacy in-place render,
  SSR-faithful) when hydrating server markup; pass `"stable"` explicitly to
  opt an SSR host in (server HTML then carries empty slots; content is placed
  on the client). DOM shape in stable mode: the leaf wrapper carries
  `data-hpt-pane-slot="<tileId>"`, the pane sits in a `display: contents`
  wrapper `[data-hpt-pane]`, and a `[data-hpt-pane-pool]` (`display: none`)
  sits after the viewport inside the root. The drag ghost is still a transient
  second render of the tile through `renderTile` (the overlay portal
  container, default `document.body`, see `overlayPortalContainer` / 26.9.1)
  so `position: fixed` stays window-relative AND the ghost stays outside the
  React root's event-delegation scope.
- **Leaf wrapper drag attributes.** `data-drag-source-pane` (preview-mode
  dimmed source) and `data-drop-target-pane` (resolved drop target) on the leaf
  wrapper for host CSS hooks; the ghost wrapper carries `data-drag-ghost-wrapper`.

## 26.7.2 — 2026-07-30

- **Layout reconciliation (`normalizeLayout`).** Commit-time normalization on
  every resize/rearrange `pointerup` / `pointercancel` / `lostpointercapture`
  demotes unfit static pins, clamps ratios against min-pane + full gutters, and
  enforces the both-static filler invariant so panes+gutters fill the container.
  Live resize ratio updates are rAF-coalesced; an idle settle (~150ms) and a dev
  fill-slack invariant (`measureLayoutFillSlackPx`) are belt-and-suspenders.
  Exported from `@n-uf/hypr-tiling/engine` as `normalizeLayout`,
  `measureLayoutFillSlackPx`, `LAYOUT_RECONCILE_IDLE_MS`,
  `LAYOUT_FILL_SLACK_TOLERANCE_PX`.
- **Tile-slot integrity on reconcile.** `normalizeLayout` accepts optional
  `expectedTileIds` / `fallbackLayout`. When the host declares expected tiles,
  reconcile detects duplicate/missing/unknown/empty `tileId`s and rebuilds a
  sane default dwindle (or the host fallback) instead of leaving void slots.
  Collapsed ratios near 0/1 are clamped in place. New helpers:
  `assessLayoutTileIntegrity`, `buildDefaultDwindleLayout`,
  `LAYOUT_COLLAPSED_RATIO_EPS`. `isStructurallyValidLayout` also rejects
  duplicate `tileId`s (at most one tile per slot).
- **Hard layout integrity (empty / overlap / gone).** Reconcile now auto-derives
  `expectedTileIds` from the host `tiles` registry on every resize/rearrange
  commit and idle settle. Gap-closed rearrange candidates that drop a host tile
  are refused (cancel fly-back). Geometry assessment flags zero-area leaves,
  overlapping footprints, and fill-slack voids; unhealable cases rebuild.
  Clear API: `assertLayoutIntegrity`, `repairLayout`,
  `expectedTileIdsFromHostTiles`, `layoutCoversExpectedTiles`.
- **Pane titlebar middle slot.** `TilingTile.titleBarContent` renders custom
  chrome between the title (left) and native window controls (right). The
  default tile wires the slot; custom `renderTile` panes can wrap
  `tile.titleBarContent` with the new `TilingPaneTitleBarContent` primitive
  (stops pointer-down so toolbar interactions do not start a rearrange drag).
  Drag ghosts carry the same slot. Existing title-only headers are unchanged.

## 26.7.1 — npm README absolute URLs + tsconfig cleanup

A docs/tooling patch — no runtime or public-API changes. (Calendar-aligned
versioning `YY.M.R`; the trailing `.1` is the release counter within `26.7`.)

- **npm README now uses absolute URLs.** The README rendered on
  [npmjs.org](https://www.npmjs.com/package/@n-uf/hypr-tiling) resolves asset
  and doc references against npm's own CDN, not the GitHub repo, so the
  previous repo-relative paths broke: the logo image 404'd and the
  `etc/hypr-tiling.api.md` API-report links went nowhere. Asset references now
  point at absolute `raw.githubusercontent.com` URLs and doc links at
  `github.com/n-uf/hypr-tiling/blob/main/...`, so the logo renders and the
  API-report links resolve on the npm package page.
- **Removed an invalid `ignoreDeprecations: "6.0"` value** from the
  `apps/web` and `packages/showcase` tsconfigs. That value is not a legal
  `ignoreDeprecations` target under TypeScript 6.0.3 and was rejected by the
  compiler; dropping it lets those workspaces typecheck cleanly.

## 26.7.0 — initial public release

First published release of `@n-uf/hypr-tiling`, a dynamic tiling layout engine
for React. This entry is the baseline: earlier working versions were never
published, so the changelog tracks the package from this release forward.

### Entry points

The package exposes three import paths through `package.json#exports`
(`"sideEffects": false`):

- **`@n-uf/hypr-tiling`** (`.`) — the **public API**. A small, hand-authored
  facade of explicit named exports (never `export *`); this is the ONLY
  consumer surface and the one tracked for compatibility.
- **`@n-uf/hypr-tiling/devtools`** — opt-in observability overlays, on their own
  entry so a renderer-only consumer never bundles them.
- **`@n-uf/hypr-tiling/engine`** — a `@beta` escape hatch that re-exports the
  engine-grade, framework-free internals (layout-tree reducers, low-level tree
  walkers, keymap and drag-adjacent math) for power users driving the tree
  headlessly. **No stability guarantees** — it may change or disappear in any
  release and is kept off the consumer documentation site.

### Public API surface (`.`)

- **`TilingRenderer`** — the layout renderer: controlled layout tree, focus and
  maximize, drag-and-drop with FLIP animation and self-healing recovery,
  multi-select grouping (Alt/Opt+G), pane switching, and per-tile accents. A
  custom `renderTile` receives the clean, debug-free `TilingRenderTileProps`
  contract (tile payload + pane state flags + interaction handlers) — the
  drag/drop observability + debug fields are OFF this surface (they route through
  the internal default pane and `/devtools`).
- **Custom-pane helper primitives** — optional, unstyled conveniences layered
  over `renderTile` that encode the pane wiring rules so a custom pane can't get
  them wrong: `TilingPaneRoot` (`data-leaf-id` root + focus/hover handlers),
  `TilingDragHandle` (drag pickup + `touch-action: none` + Alt/Opt group toggle),
  `TilingPaneAction` (action button that stops propagation), and `TilingPaneBody`
  (renders children only in `render-content` mode). The raw `renderTile` args
  stay the full escape hatch.
- **Theming** — `TilingThemeProvider` / `TilingTheme` for token-driven styling.
- **Layout inspection & mutation** — the layout is a recursive tree of
  `TilingLayoutNode` (`TilingLeafNode` / `TilingSplitNode` / `TilingGroupNode`).
  Read it with `queryTilingLayout` (a `TilingLayoutQuery` view: leaf ids, splits,
  groups, tile order, directional-neighbor lookup). Mutate it declaratively via
  `onLayoutChange` or imperatively by dispatching a typed `TilingCommand` through
  the renderer's `TilingCommandHandle` (gated by `isCommandEnabled`). The raw pure
  reducers (`groupLeaves`, `insertLeafAdjacent`, `updateSplitRatio`, …) are NOT on
  the public entry — they live on `@n-uf/hypr-tiling/engine`.
- **Interaction & presets** — `TilingInteractionCapabilities`,
  `resolveInteractionCapabilities`, `TILING_DASHBOARD_PRESET`, and the theming
  registry constants. Every interaction is **on by default** and narrowed by
  passing a partial `interaction` prop; the single opt-IN exception is the group
  tab strip's dev/demo "show pane body" checkbox
  (`paneSwitching.showContentToggle`, default `false`), so a consumer that
  renders its own pane content never surfaces an end-user control that blanks it
  and panes paint content at rest with no wiring.

### Consumer theming & chrome contract

Every painted pixel is reachable from a consumer-authored `TilingTheme` or
routed through the consumer `renderTile` — no renderer state paints chrome the
consumer didn't choose. Defaults stay zero-config (built-in themes,
`DefaultTilingTile`, the built-in group strip). Concretely:

- **`theme` prop on `TilingRendererProps`** — a full consumer-authored
  `TilingTheme`; takes precedence over `themeId`. `TilingTheme.id` is open
  (`TilingThemeId | (string & {})`) so a consumer mints its own theme id;
  `TILING_THEME_REGISTRY` stays keyed by the closed built-in union, and the
  built-in theme switcher (`onThemeChange`, typed `TilingThemeId`) remains
  built-ins-only — consumers running a custom theme simply don't wire it.
- **`grouping` capability object form** — `boolean | TilingGroupingCapability`
  (`{ enable?, showGroupTabStrip? }`; bare boolean = `{ enable }`,
  `showGroupTabStrip` default `true`). `showGroupTabStrip: false` suppresses
  the built-in per-group tab strip so a consumer paints its own group chrome;
  keyboard group commands stay live. `paneSwitching.showTabStrip` governs the
  TOP-LEVEL tab strip only.
- **`surface` discriminator on `TilingRenderTileProps`**
  (`TilingRenderSurface`: `"pane" | "drag-ghost" | "drag-cancel"`). The two
  drag surfaces carry the REAL resolved capability display flags (no mid-drag
  silhouette pop) with inert no-op handlers; a custom pane that wants different
  drag chrome branches on `surface`.
- **`group` context on `TilingRenderTileProps`** —
  `TilingRenderTileGroupContext | null`, populated for a tabbed group's ACTIVE
  member: the `TilingGroupMemberView` member list (leaf/tile ids, resolved
  tile, 1-based `memberNumber`, `isActive`) plus `activateMember` /
  `removeMember` / `ungroup` callbacks that route through the same internal
  command router as the built-in strip and the keyboard layer. `null` for
  loose leaves and drag surfaces.
- **Cancel fly-back fidelity** — the drag-cancel overlay renders through the
  consumer `renderTile` (`surface: "drag-cancel"`) when one is supplied, so a
  custom skin keeps its own chrome for the whole cancel glide; the built-in
  shell remains the no-`renderTile` fallback.
- **Hand-authored facade** — 104 public API items. Engine-grade internals are
  physically layered under `engine/` and reached only through the `.` facade (via
  `react/`) or the explicit `./engine` entry. An
  [API Extractor](https://api-extractor.com/) report per entry is checked in
  (`etc/hypr-tiling{,.devtools,.engine}.api.md`); `pnpm api:check` fails CI if the
  `.` surface drifts or an unexported type leaks onto it, and an architectural
  guardrail keeps the `engine/` layer framework-free and blocks deep consumer
  imports.

### Developer / observability tooling — `@n-uf/hypr-tiling/devtools`

The observability panel, its seed defaults, and the whole debug/observability
input surface live on a separate `/devtools` subpath, so a renderer-only consumer
never pulls them into its bundle:

```ts
import {
  TilingObservabilityPanel,
  ANIMATION_CONTROL_DEFAULTS,
  TilingRenderer, // the observability-instrumented view of the same renderer
} from "@n-uf/hypr-tiling/devtools";
```

The renderer's observability inputs — overlay colors
(`observabilityColors` / `observabilityColorEnables`), the hit-zone / drop-intent
debug flags, and the `onDropIntentChange` / `onLiveHitLogChange` /
`onProjectedOverlayCountChange` telemetry hooks — are collected into
`TilingRendererObservabilityProps` and kept OFF the consumer `TilingRendererProps`
contract. `/devtools` exports both those props and the observability-typed view of
the SAME `TilingRenderer` component that accepts them, plus the debug/observability
snapshot **types** they reference (`TilingDropIntentDebugState`,
`TilingLiveHitLogState`, `TilingObservabilityColorConfig`, `TilingPaneHitZone*`,
…). The consumer `.` surface carries none of them.

### Documentation

Guides and a generated API reference are published at
[hypr-tiling.n-uf.com/docs](https://hypr-tiling.n-uf.com/docs). Every public symbol
carries TSDoc (coverage enforced in CI), so summaries and examples surface in
editor hover-docs.

### Tailwind requirement

The package ships no CSS — it emits Tailwind utility classes. Add
`@n-uf/hypr-tiling` to your Tailwind `content` glob or the renderer is unstyled.
See the README "Tailwind content requirement" section.
