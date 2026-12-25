# `/docs` information architecture — task-first, one page per topic

> **Historical in part (2026-11, the held drag):** mentions of the drag ghost, its seat, hop easing, the compact chip and the cancel fly-back describe the renderer before 26.11.4; the pane itself is dragged now (see `packages/hypr-tiling/CHANGELOG.md`).

Architecture record for the `apps/web` docs: the consumer/contributor split, the
task-first IA, the page registry and how each page is built, old-anchor
forwarding, per-route hydration, the compiled-examples anti-rot mechanism, the
TSDoc-is-reference-only rule, and where each doc class lives. Structure and
rationale only.

Until 2026-12 `/docs` was one 1.48 MB page with section anchors. It is now a hub
plus one page per topic, so search can rank each guide. Old `/docs#anchor` links
still work (see "Old anchors").

## Governing principle — task-first, not symbol-first

Consumer docs are TASK-FIRST. A consumer must be able to understand and run
things immediately, without reverse-engineering intent from a bare signature.
Code is the primary medium; prose frames it; the generated per-symbol API
reference is a DEMOTED fallback, last in the order. Every guide is framed as an
OUTCOME the reader wants ("How do I render my own content in a pane?"), never as
API enumeration. If a page makes a consumer work out what something is FOR, it
has failed.

## Consumer vs contributor split

- **Consumer** = a developer who *uses* `@n-uf/hypr-tiling` in their app.
  Consumer docs describe **only** the public API surface (the `.` facade).
- **Contributor** = a developer who works *on* the library (architecture,
  internals, maintenance).

The public docs (and `llms.txt`) contain **only consumer material**. No
architecture or internals, no `_agent/*` prose. Contributor material is
discoverable in-repo but **off** the public site:
- `CONTRIBUTING.md` (repo root) — contributor entry point; the
  dev/test/build/`api:check`/`api:docs` workflow.
- The opening comments of the modules under `packages/hypr-tiling/engine` and
  `react` — architecture and internals.

## The page map

`apps/web/src/docs-pages.ts` (`DOCS_PAGES`) is the registry of every prerendered
docs URL, in reading order. It is pure data (no React, no `?raw`), so the client
router, the content layer and the unit tests can all import it. One entry holds
the path, kind, body key, sidebar group and label, `<title>` (at most 60
characters), meta description (120 to 155), h1, the `llms.txt` summary, the old
anchor ids the page took over, and optional related use-case pages.

28 pages:

| Page | Path | Kind |
|---|---|---|
| Hub (Overview) | `/docs` | `hub` |
| Quickstart | `/docs/quickstart` | `guide`, group Get started |
| 17 how-to guides | `/docs/<slug>` (`initial-layout`, `render-pane-content`, `custom-pane-chrome`, `theming`, `custom-theme`, `styling-contract`, `interaction-capabilities`, `save-restore-layout`, `save-restore-workspaces`, `workspaces`, `commands`, `command-bar-shortcuts`, `group-split-maximize`, `drag-look`, `phone-screens`, `server-rendering`, `page-swipe`) | `guide`, group Guides |
| Concepts | `/docs/concepts` | `concepts` |
| Examples | `/docs/examples` | `examples` |
| Changelog | `/docs/changelog` | `changelog` |
| API index (A to Z) | `/docs/api` | `api-index` |
| 5 API pages by subject | `/docs/api/renderer`, `layout`, `theming`, `interaction`, `workspaces` | `api-group` |

`docs-pages.ts` is the single source for:

- the client routes and the not-found test (`isDocsPath`, `docsPageByPath`);
- the prerender (`docsPagePaths()` in `entry-server.tsx`, one HTML file per page);
- every docs `<head>` (`docs-head.ts`) and the client-side title and canonical
  switch in `app.tsx`;
- the sidebar, the hub's cards, the guides' prev/next chain (`DOCS_GUIDE_PAGES`);
- the sitemap (`content/sitemap.ts`) and `llms.txt` (`llms.ts`: one line per page,
  from `title` and `summary`);
- the content layer's link checks (`content/validate.ts`, `content/build.tsx`);
- the old-anchor map (`movedDocsAnchorTarget`).

Adding a page means adding an entry. The sidebar, hub, sitemap, `llms.txt` and
link checks follow with no other edit; a guide also needs its body (below).

A path with no entry (`/docs/anything`) renders a docs not-found body and sets
the tab title `DOCS_NOT_FOUND_TITLE`. The live host answers it 404, since no file
exists.

### Reading order

```
Hub          links every page; short intro, no content of its own
 │
Quickstart   the golden path, numbered + runnable: install → Tailwind content
 │           glob → minimal controlled <TilingRenderer> → the live result
 │
Guides (17)  the heart — outcome-framed recipes, one page each:
 │           goal sentence → complete compiled snippet → the 2–3 knobs →
 │           related reference links (+ a live demo where it helps)
 │
Concepts     minimal mental model — only what unblocks the recipes: the layout
 │           tree; the renderer runs interactions, you own the tree;
 │           capabilities are on by default and narrowed through one prop
 │
Examples     whole runnable apps to copy (dashboard, terminal grid) and the
 │           files of this site that wire the library in
 │
Changelog    release notes, newest first, from `packages/hypr-tiling/CHANGELOG.md`
 │           (Vite `?raw`). Calendar versioning cannot signal majors, so
 │           breaking changes are flagged in the notes. One leaf per release.
 │
API          DEMOTED, last. "For when you already know the name": an A to Z
             index plus five pages by subject
```

Sidebar groups: Get started (Overview, Quickstart), Guides (the 17), Learn
(Concepts, Examples, Changelog), API reference (index and the five pages).

### How a guide body is chosen

`PageBody` in `docs-page.tsx` switches on the page kind. For a `guide`:

- `quickstart` renders `QuickstartBody`;
- any other guide renders `GUIDE_BODIES[page.key]`. `GUIDE_BODIES` is keyed by
  the guide's OLD anchor id (`howto-save-restore`), and `docs-pages.ts` stores
  that id as the entry's `key` (the `guide(slug, oldId, …)` helper). So the
  registry and the bodies meet on the old id.
- a key with no body renders the not-found body.

Each body is a `HowTo` (or a purpose-built block such as `StylingContract`)
whose wrapper keeps the old id on its root element. The page's h1 comes from the
registry, not from the body. Adding a guide: add the `guide(...)` entry, add the
body to `GUIDE_BODIES` under the same key, and add its example module (see
"Compiled examples").

`ReferenceLinks` (the "Related in the reference" row) resolves each symbol name
against `API_REFERENCE_SECTIONS` and links it to its page
(`apiGroupPath(apiGroupOf(name))#<id>`), and only when the symbol is on the
public barrel. A broken anchor or an accidental `@internal` reference cannot
occur.

A page may list `related` use-case pages. `RelatedPages` shows each only while
that page is live in this build (the content index lists what the build shows).

## Navigation model

- **Sidebar of pages** (`Sidebar`): the use-case and blog pages first (from the
  generated content index), then the four docs groups above, every docs page
  listed on every page, the current one marked `aria-current="page"` and scrolled
  into view inside the sidebar. It lists pages, not anchors, so no page carries
  hundreds of links. Hidden below the `lg` breakpoint.
- **On-this-page rail** (`OnThisPage`, `railLeavesOf`): the current page's own
  anchors only, shown from `xl`. The hub lists its four sections; Concepts, Examples and the
  API index list theirs; the Changelog lists one leaf per release
  (`CHANGELOG_NAV_LEAVES`); an API page lists its symbols. A guide has no anchors
  of its own, so it shows no rail.
- **Scroll-spy** (`useScrollSpy`): one `IntersectionObserver` over the rail's
  anchors, in document order. The active band runs from just under the sticky
  header to 55% of the viewport; the first anchor in it wins. SSR and the first
  client render both start at the first anchor, so there is no hydration
  mismatch; the observer refines it after mount. A rail click smooth-scrolls to
  the anchor (`scrollToAnchor`), an enhancement over the plain `#id` link.
- **Prev/next** (`PrevNext`): over `DOCS_GUIDE_PAGES`, the quickstart and the 17
  guides in registry order. Other pages show none.
- **Breadcrumb** (`Breadcrumbs`): Docs → page; API pages add API reference in the
  middle. The hub shows an eyebrow instead. `docs-head.ts` writes the same trail
  as `BreadcrumbList` JSON-LD, with Home in front.
- **Links**: `PageLink` moves inside the app with `navigate` (no reload) and is a
  plain `href` before hydration or with a modifier key held. Every link is a real
  URL, so each page reads with JavaScript off.
- **Hash scroll**: on mount, `DocsPage` scrolls to `location.hash` when it names
  an element on the page (smooth, or instant under reduced motion).

## API pages

The reference is generated (`pnpm api:docs` → `api-reference/generated.ts`) and
shown on five pages by subject, so no page is huge (the old single page held all
of it).

- **Subject rules** are in `api-groups.ts` (`apiGroupOf(name)`): a list of core
  names per group first, then name patterns in order (workspaces, theming,
  interaction, layout), and anything unmatched lands on the renderer page. The
  first match wins, so every symbol sits on exactly one page and a new export
  always has one. `api-groups.test.ts` checks the split. A mis-filed symbol is
  fixed in that file.
- **Headings**: h1 is the page, h2 is the symbol (`TilingRenderer`), and every
  heading inside the generated HTML (Properties, Parameters, Example, Methods,
  Remarks) is demoted to an h3 named after the symbol ("TilingRenderer
  properties"). `adaptReferenceHtml` does this by string work at render time, so
  `generated.ts` stays untouched and the prerender and the client render the same
  markup. The `.ht-api` styles target h3.
- **Cross-page symbol links**: a generated `href="#api-x"` to a symbol on another
  page becomes `/docs/api/<group>#api-x`; a link within the page stays `#api-x`.
- **The index** (`/docs/api`) has the five page cards (`api-pages`) and an A to Z
  list (`api-a-to-z`). Each entry keeps its `api-*` id and links to the symbol on
  its page.

## Old anchors

The single page's anchors are linked from the web (lists, newsletters, the Show
HN text mostly use bare `/docs`). A `#fragment` never reaches the server, so
redirects cannot handle them. Four mechanisms do:

1. **Hub cards carry the old ids.** Each card on the hub has `id=<page.oldIds[0]>`,
   so without JavaScript `/docs#howto-save-restore` lands on the right card.
   `overview` and `howto` stay as real hub sections.
2. **A head script** (`oldAnchorScript` in `docs-head.ts`) runs before paint on the
   hub and on `/docs/api` only. It maps the hash and does `location.replace` in
   one hop: guide ids to their page; `concept-*`, `examples-*` and `changelog-*`
   to `/docs/concepts`, `/docs/examples`, `/docs/changelog` with the id kept; each
   `api-*` straight to its group page from an embedded id → page map. A hash it
   does not know stays put. Client-side navigation never runs it, so no in-app
   link may point at a moved id.
3. **The A to Z index keeps every `api-*` id**, so an old symbol link that
   reaches `/docs/api` without the script still finds its entry.
4. **The validator refuses `/docs#<moved id>`** in use-case and blog pages: an
   anchor that moved to its own page must be linked there
   (`movedDocsAnchorTarget` in `docs-pages.ts`, `checkInternalHref` in
   `content/validate.ts`). A link to `/docs/<page>#id` is checked against the ids
   found in that page's prerendered HTML. The rule "at most 2 links to one
   target" counts each docs page as its own target.

## Per-route hydration

The docs share one code-split chunk (`DocsRoute`, `docs-route.tsx`), kept out of
`app.tsx` so the homepage can preload it. The built HTML of every docs page is
prerendered, so the client must hydrate it with the same tree:

- `main.tsx` awaits `preloadRoute(path)` for any docs path BEFORE `hydrateRoot`,
  so the route renders synchronously on the first render. An unresolved lazy
  would render the Suspense fallback and mismatch.
- `app.tsx` keys the route by path (`<DocsRoute key={path} …>`). Moving to
  another docs page mounts it fresh, so the scroll-spy and the hash scroll start
  over. Once the chunk has loaded it renders without Suspense.
- On each path change `app.tsx` sets the title, description, canonical and
  `og:`/`twitter:` tags from the registry entry, the same data as the prerendered
  head, so a client-side move never shows another page's title.
- `vite dev` has no prerendered markup, so `main.tsx` falls back to a plain
  client render there.

## Live demos + default pane chrome + the content-toggle default

Every embedded "live result" is a real, controlled `TilingRenderer` (the same
compiled module whose source is shown), interactive on the prerendered page after
hydration. The generic rule that keeps them interactive: an example that does NOT
need custom chrome passes **no `renderTile`**, so the renderer supplies its
default pane frame + header — fully wired for drag / resize / group / maximize out
of the box (the Examples apps and the quickstart do this). A `renderTile`
callback is reached for ONLY to own the pane frame yourself, in which case the
custom pane must re-wire the handles it wants (a `data-leaf-id` root, which
`TilingPaneRoot` renders, + `onHandlePointerDown` etc.) — see the two `renderTile`
guides. Returning bare `tile.content` from `renderTile` (no `data-leaf-id`, no
handlers; the renderer warns once in development) is the
footgun that silently strips drag/focus/group; the docs never model it.

The tab strip's "show pane body" checkbox (`paneSwitching.showContentToggle`) is a
dev/demo affordance, so the LIBRARY default is `false` (opt-in) — a consumer app
renders its own pane content and never wants an end-user control that blanks it.
Suppressed, the initial pane-content-visible flag pins ON, so panes paint content
at rest with no wiring, and the prerendered docs body carries the content (SEO
intact). A tooling surface can opt back in explicitly
with `paneSwitching: { showContentToggle: true }`; the homepage relies on the
default and passes no `interaction` prop. No docs example surfaces the checkbox.

The homepage carries a live **"SKIN" segmented switch** hosted in the top chrome
bar (`page.tsx`, `HomeTopBar`, right-aligned) that flips a whole bundled look —
theme + pane chrome + content presentation — across THREE skins:

- **Mosaic** — the default dark technical-atlas: graphite canvas, amber accent,
  `DocTile` chrome (`apps/web/src/tile.tsx`), dense uppercase-mono content
  (`apps/web/src/docs.tsx`).
- **Editorial** — light paper & ink: warm-paper canvas, serif headlines,
  `EditorialTile` folio chrome (`apps/web/src/editorial-tile.tsx`), a numbered
  reading index (`apps/web/src/content-editorial.tsx`).
- **Canvas** — greyish workspace: soft grey desk, hairline white cards, quiet
  neutral type, keycap chips + colored accent ticks (`CanvasTile` chrome
  `apps/web/src/canvas-tile.tsx`, content `apps/web/src/content-canvas.tsx`,
  theme `apps/web/src/canvas-theme.tsx`, plus a Canvas-only bottom status bar).

Every skin drives the SAME renderer, layout tree, and shared content model
(`docs.tsx` `DocInline`/`DocParagraph`), and is built with ONLY the public `.`
API + the four helper primitives, staying fully interactive (drag / resize /
maximize / group / focus / multi-select). The library's own tab strip is kept
OFF (`paneSwitching.showTabStrip: false`); the top bar rebuilds the pane tabs on
the public query + command API. It defaults to `Mosaic`, so the prerendered HTML
(and thus SEO/LLM content) is unchanged; the switch is a client-side toggle.

## Compiled examples — the anti-rot mechanism

Guide/quickstart snippets are NOT prose strings that can silently rot. They are
the RAW SOURCE of real, type-checked modules under
`apps/web/src/docs-examples/*.tsx`, each using ONLY the public `@n-uf/hypr-tiling`
(`.`) API. The source is embedded via Vite's `?raw` loader
(`apps/web/src/docs-examples/sources.ts` → `EXAMPLE_SOURCES`), which inlines the
file text at BUILD time for both the client bundle and the SSR/prerender bundle —
so the `<pre>` a reader sees, and the prerendered HTML, contain the exact file
text (no client fetch). Where a live demo is shown, `docs-page.tsx` also imports
and renders the module's exported component, so the LIVE demo and the SHOWN
snippet are the same file.

Because those `.tsx` files sit under the web app's `tsconfig` `include`, they are
covered by `pnpm typecheck` (and thus CI). A snippet therefore cannot drift from
the current public API without breaking the build: rename or demote a public
symbol and the example stops compiling.

Adding a snippet: create `docs-examples/<name>.tsx` (public `.` API only), add its
`?raw` import to `sources.ts`, and reference `EXAMPLE_SOURCES[<name>]` (and the
exported component for a live demo) from the guide's body in `docs-page.tsx`.

## TSDoc is for the reference + IDE hovers ONLY

The hand-authored guides are NOT generated from TSDoc. TSDoc on the public API
surface feeds two things only: (1) the generated per-symbol reference
(`api:docs` → `generated.ts`) and (2) editor hover-docs. Consumer-usage
`@example` blocks are added to the retained Advanced helpers (esp.
`isCommandEnabled`, plus `queryTilingLayout`, `isMultiSelectModifierActive`,
`resolveJumpedPaneId`) so even the reference card and the IDE hover are graceful —
but the guide prose is authored by hand in `docs-page.tsx`, never lifted from
TSDoc.

## Scope boundary + surface demotions

Consumer docs document **only the `.` public API facade** — the hand-authored
curated surface, rendered as generated reference cards (the count changes with
the API; `generated.ts` is the truth, the A to Z index lists it). The boundary is
enforced by **API Extractor** (`api-extractor.index.json`, forgotten-export =
error): engine-grade symbols are NOT re-exported from the facade and never reach
the `.` report or the generated reference. Power users reach them through the
`@beta` `@n-uf/hypr-tiling/engine` entry, documented for contributors and kept
off this site.

### Consumer-first surface hardening (debug/observability off `.`)

The `.` render contract is kept free of internal/debug/observability/tooling
cruft. Two ground-up splits enforce this generically at the source:

- **`renderTile` args** — `TilingRenderTileProps` is the clean consumer subset
  (tile payload + pane state flags + interaction handlers). The debug /
  observability fields (`dropIntentDebug*`, `showDropIntent*`,
  `dropHitZoneCenterRatio*`, `paneHitZone*`, `observabilityColors` /
  `observabilityColorEnables`) moved to an INTERNAL superset
  (`TilingDefaultTileProps`) that only the built-in `DefaultTilingTile` consumes.
  A custom `renderTile` never receives them.
- **Renderer props** — `TilingRendererProps` is the clean consumer surface
  (`overlayPortalContainer` redirects the drag ghost / cursor / cancel
  portals; default `document.body`). The
  observability inputs (overlay colors, hit-zone / drop-intent debug flags, and
  the `onDropIntentChange` / `onLiveHitLogChange` / `onProjectedOverlayCountChange`
  telemetry hooks) moved to `TilingRendererObservabilityProps` on
  `@n-uf/hypr-tiling/devtools`, which also exports the observability-typed view of
  the SAME `TilingRenderer` (used by the homepage) and the debug/observability
  snapshot types (`TilingDropIntentDebugState`, `TilingLiveHitLogState`,
  `TilingObservabilityColorConfig`, `TilingPaneHitZone*`, …). The `.` report shrank
  accordingly; the `/devtools` report gained them.

### Optional helper primitives (the easy custom-pane path)

`TilingPaneRoot`, `TilingDragHandle`, `TilingPaneAction`, and `TilingPaneBody`
are unstyled public primitives on `.` that encode the four otherwise prose-only
pane wiring rules so a custom `renderTile` cannot get them wrong (data-leaf-id
root + focus/hover handlers; drag handle + `touch-action: none` + Alt/Opt group
toggle; action buttons that stop propagation; body render-mode gate). They are a
convenience layered over the render-prop; the raw `renderTile` args stay the full
escape hatch. The "Render your own pane frame & header" guide
(`/docs/custom-pane-chrome`) + its compiled example
(`docs-examples/custom-chrome.tsx`) show BOTH the primitives path and the
raw path side by side.

Reference-legibility demotions (moved from `.` to `./engine`): the `accentHue`
custom-chrome helper and the two prop-less internal drag-duration reference
constants `BASELINE_DRAG_HOP_DURATION_MS` / `INSTANT_DRAG_DURATION_MS`. Demoting
`accentHue` does NOT weaken the custom-chrome story: a fully custom pane frame is
already a first-class PUBLIC capability via the generic `renderTile` full-pane
render prop (`TilingRenderTileProps` carries every handle + state flag) combined
with theme tokens from `useTilingTheme()` (`resolveAccentText`, `resolveFocusFrame`,
`resolvePaneAccentSurface`, the `paneShell` / `paneHeader` token groups). The
custom-chrome guide + its compiled example document exactly this — no host-only
or engine-only prop is involved. Kept on
`.`: `isCommandEnabled` (dogfood-proven in `shortcuts.tsx`) and the
drag-animation defaults/bounds that back real `TilingRendererProps` knobs
(`DEFAULT_DRAG_HOP_EASING`, `DEFAULT_DRAG_REFLOW_EASING`,
`DEFAULT_DRAG_ANIMATION_SPEED_PERCENT`, `DRAG_ANIMATION_SPEED_MIN/MAX_PERCENT`).

## Where each doc class lives

| Doc class | Location | On public docs? |
|---|---|---|
| Page registry: routes, heads, sidebar, hub cards, sitemap, `llms.txt`, link checks, old-anchor map | `apps/web/src/docs-pages.ts` | Yes (drives every page) |
| Page frame, nav (sidebar, rail, scroll-spy, prev/next, breadcrumb), hub, guide / concepts / examples / API bodies | `apps/web/src/docs-page.tsx` | Yes |
| Docs `<head>` (meta, JSON-LD, old-anchor script) | `apps/web/src/docs-head.ts` | Yes |
| API subject rules (which API page holds a symbol) | `apps/web/src/api-groups.ts` | Yes |
| Docs route (code-split chunk, preload) | `apps/web/src/docs-route.tsx` | Yes |
| Compiled example modules (guide snippets + live demos) | `apps/web/src/docs-examples/*.tsx` (+ `sources.ts`) | Yes |
| Library changelog (source of truth; docs import via `?raw`) | `packages/hypr-tiling/CHANGELOG.md` → `apps/web/src/changelog.ts` | Yes (`/docs/changelog`) |
| Generated per-symbol reference | `apps/web/src/api-reference/generated.ts` (via `pnpm api:docs`) | Yes (`/docs/api`, `/docs/api/<subject>`) |
| `llms.txt` mirror | `apps/web/src/llms.ts` (`buildLlmsTxt`) | Yes |
| Contributor entry point | `CONTRIBUTING.md` (repo root) | No |
| Architecture / internals notes | Module opening comments, `packages/hypr-tiling/{engine,react}` | No |

## Generation & prerender chain

1. `pnpm api:docs` (library package) writes `api-reference/generated.ts` from the
   TSDoc; CI fails on drift. The compiled example sources are inlined via `?raw`;
   so is `CHANGELOG.md` (`changelog.ts`).
2. `pnpm --filter hypr-tiling-web build` runs `vite build` (client), then
   `vite build --ssr src/entry-server.tsx` (server bundle), then `prerender.mjs`.
3. `prerender.mjs` loads the server bundle, renders every page of `DOCS_PAGES`
   (`renderDocs(path)`), and then `loadSite` runs every content check against
   those pages' HTML: it collects each page's element ids, so a content link to
   `/docs/<page>#id` is verified, and a bad page stops the build with the whole
   list of problems.
4. It writes each docs page into the built client template with that page's head
   (`renderDocsHead(path)`) and body, as `dist/docs/index.html` (hub) and
   `dist/docs/<slug>/index.html`, `dist/docs/api/index.html` and
   `dist/docs/api/<subject>/index.html`. Hashed asset paths are absolute, so
   they resolve from any depth.
5. The same run writes `dist/llms.txt` (`buildLlmsTxt`: one line per docs page, the
   changelog markdown verbatim, every symbol linked to its API page),
   `dist/sitemap.xml` (every docs page, no `lastmod`), `robots.txt`, and the
   use-case and blog pages.

Consumers, crawlers and LLM fetchers therefore read each page — the guide AND the
exact snippet text — without executing JavaScript. There is no separate
`/changelog` route; it is `/docs/changelog`.
