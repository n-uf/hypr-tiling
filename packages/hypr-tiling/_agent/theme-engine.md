# hypr-tiling theme engine

> **Historical in part (2026-11, the held drag):** mentions of the drag ghost, its seat, hop easing, the compact chip and the cancel fly-back describe the renderer before 26.11.4; the pane itself is dragged now (see `packages/hypr-tiling/CHANGELOG.md`).

A generic, typed theming capability for the `hypr-tiling` renderer. Every
visual surface (pane shells, header chrome, focus frame, drag ghost, split
dividers, renderer root/background, top-bar/tab-strip) is painted from a single
resolved `TilingTheme` instead of inline Tailwind class strings. Per-pane
accents (`TilingTileAccent`) compose with the active theme through typed
resolver functions. Any consumer of the library inherits the engine + the
built-in themes; the host app only selects a theme (and, from round 3, exposes
the switcher).

## Subfolders / files structure

```
packages/hypr-tiling/
├── theme.tsx                      # the engine: token interfaces, accent-hue
│                                  # registry, TilingTheme registry, React
│                                  # context + provider + useTilingTheme hook
├── types.ts                       # TilingThemeId union (central contract);
│                                  # TilingRendererProps.themeId / onThemeChange
├── dynamic-tiling-renderer.tsx    # consumes the active theme via context;
│                                  # no surface owns hardcoded class strings
├── index.ts                       # public re-exports of the theme API
└── _agent/
    └── theme-engine.md            # this document
```

## Theme contract (the token interface + what each token controls)

A `TilingTheme` is pure data + pure functions — static token groups (one per
surface) plus accent-composition resolvers.

```
TilingTheme
├── id / label                     # TilingThemeId + human label
├── root                           TilingThemeRootTokens
│   ├── container                  # renderer outer shell: bg/gradient, radius, padding, outline
│   └── viewport                   # inner pane-tree viewport: bg + radius
├── paneShell                      TilingThemePaneShellTokens
│   ├── surface                    # pane article: bg/gradient, radius, shadow/rim, backdrop-filter
│   ├── bodyText                   # pane body scroll region typography + color
│   ├── subtitleText               # pane subtitle color
│   └── invalidDropRing            # invalid drop-target ring (rose error color)
│   # (the former `dragSourceOpacity` moved to `dragChrome.sourcePane`)
│   # NOTE: hover-target / resolved-target rings AND the faint dashed
│   # drop-eligibility hint were ALL removed — during a drag the sole affordance
│   # is the dragged pane (its ghost + the seat it hops into wear
│   # resolveFocusFrame); the destination is conveyed by the ghost hop-in, so no
│   # other pane is highlighted. Only the rose invalidDropRing remains.
│   # See resolvePaneDropAffordanceClasses() + resolveDragCommitFocusLeafId().
├── paneHeader                     TilingThemePaneHeaderTokens
│   ├── base                       # resting header bar: border-b, bg, inset sheen
│   ├── focused                    # additive classes when the pane is focused
│   ├── titleText                  # pane title typography (accent color applied separately)
│   ├── controlIdle                # resting header control button (maximize etc.), live or refused
│   ├── controlFocus?              # keyboard focus look (focus-visible: classes) of every header control, any state
│   ├── controlActive              # active/pressed header control button, live or refused
│   ├── controlIdleEnabled?        # what only a live resting control does: hover, press, pointer cursor
│   ├── controlActiveEnabled?      # what only a live pressed control does
│   └── controlDisabled?           # the rest of a refused control's look; the renderer adds the dim
│                                  # (--hpt-control-dim; 1 turns it off) and aria-disabled="true"
├── ghost                          TilingThemeGhostTokens
│   ├── surface                    # lifted drag-ghost article shell
│   ├── header                     # ghost header bar
│   ├── bodyText                   # ghost body color
│   └── subtitleText               # ghost subtitle color
├── dragChrome?                    Partial<TilingThemeDragChromeTokens>  (OPTIONAL + PARTIAL)
│   ├── ghostLifted                # ghost WRAPPER while free-following: elevation/scale/opacity/tint delta
│   ├── ghostSeated                # ghost wrapper once seated in the hop-in slot (+ reduced-motion)
│   ├── ghostTransition            # wrapper transition lifted ⇄ seated (dropped under reduced motion)
│   ├── cancelFlyBack              # cancel fly-back wrapper (pane gliding home)
│   ├── sourceReservation          # the content-less SEAT: full surface (radius/border/bg/shadow)
│   ├── sourcePane                 # picked-up source pane, WHOLE-pane opacity (leaf wrapper; preview mode)
│   ├── dropTarget                 # resolved drop-target leaf wrapper highlight (default "")
│   ├── dropIntentLayer            # default tile's edge/center hint frame: radius + border width
│   ├── cursorBadge                # pointer-pinned drop-validity badge: shape + base (radius, border, backdrop)
│   ├── cursorBadgeValid           # badge surface/border/glyph over a committable target
│   ├── cursorBadgeInvalid         # badge over a blocked target
│   ├── cursorBadgeNeutral         # badge while free-following (grip)
│   └── resolveSeatFrame(accent)   # seat frame during hop-in (default = resolveFocusFrame)
│   # `resolveDragChrome(theme)` fills every omitted token from a PANE-SHELL-
│   # INHERITING default: seat = paneShell.surface, frame = resolveFocusFrame,
│   # ghost wrapper = small neutral elevation + opacity-95, dropTarget = "".
│   # A theme that passes nothing drags with its own resting chrome. The
│   # neon-terminal built-in carries its lifted-glass look ENTIRELY here.
├── divider                        TilingThemeDividerTokens
│   ├── base                       # structural + focus-visible ring color
│   ├── visibleInteractive         # visible + resizable handle (resting + hover)
│   ├── visibleStatic              # visible but resize-disabled handle
│   └── hidden                     # hidden handle (hit-area only, no chrome)
├── topBar                         TilingThemeTopBarTokens
│   ├── container                  # tab-strip container: border, bg, shadow, backdrop
│   ├── titleText                  # strip title text
│   ├── pickerGroup                # accent-picker group wrapper
│   ├── controlGroup               # switcher-control group wrapper (theme picker etc.)
│   ├── tabBase                    # tab chip base typography/layout
│   ├── tabInactive                # inactive tab chip
│   ├── switcherCard               # centered pane-switcher overlay card
│   └── switcherCardInactive       # switcher card, pane not selected
└── accent-composition resolvers (TilingTileAccent → className)
    ├── resolvePaneAccentSurface   # resting pane border tint + colored shadow
    ├── resolveAccentText          # accent title-text color
    ├── resolveFocusFrame          # full focused-pane frame (structural border/ring + glow)
    └── resolveTabActive           # active tab / switcher / group-member chip
```

### Accent hue atoms

`TILING_ACCENT_HUES: Record<TilingTileAccent, TilingAccentHue>` holds the raw
color atoms per accent (border/text/ring/glow/tab tints + a `focusGlowSoft`
dialed-back variant). Decoupling hue from the previous bundled accent theme is
what lets a calm theme borrow an accent's hue WITHOUT its heavy neon glow, and a
refined theme pick the softened glow. Resolvers `cn(...)`-compose these atoms;
the JIT sees every literal because they all live in `theme.tsx`.

## Registry + selection API (props / context)

### Data flow

```
[themeId prop] → resolveTilingTheme(themeId) → TilingTheme
        │                                          │
        │                              TilingThemeProvider value
        ▼                                          ▼
TilingRenderer root  ────────────►  useTilingTheme() in:
 (root/viewport/divider/group-tab read       DefaultTilingTile, PaneTabStrip,
  the closure `theme` directly)               DragPaneOverlay/cancel ghost
                                              (overlay portal container,
                                              default document.body),
                                              PaneSwitcherOverlay
```

- `TilingRendererProps.themeId?: TilingThemeId` — selects the active
  theme. `undefined` → `DEFAULT_TILING_THEME_ID` (`"neon-terminal"`). Reacts to
  prop changes without remount; a live switch re-themes the whole tree.
- `TilingRendererProps.onThemeChange?: (id) => void` — wired by the
  in-renderer theme switcher control (round 3). Controlled: the consumer owns
  the `themeId` state. Omit to hide the switcher.
- `TILING_THEME_REGISTRY: Record<TilingThemeId, TilingTheme>` — closed registry;
  adding a `TilingThemeId` member forces the registry to cover it.
- `TILING_THEMES: readonly TilingTheme[]` — ordered, enumerable list a switcher
  iterates (mirrors `TILING_TILE_ACCENT_SWATCHES` for the accent picker).
- `resolveTilingTheme(id)` / `useTilingTheme()` / `TilingThemeProvider` — the
  selection + context primitives.

The registry returns a stable object reference per id, so the resolved `theme`
is referentially stable across renders unless `themeId` changes — safe to thread
through the `renderBranch` `useCallback` deps.

## The refactor (what moved from hardcoded → tokens)

| Surface (former inline class string)            | Now reads                          |
|---|---|
| Pane article shell                              | `theme.paneShell.surface` + `resolvePaneAccentSurface` |
| Pane invalid-drop ring                          | `theme.paneShell.invalidDropRing`  |
| Drag-source whole-pane dim (leaf wrapper)       | `resolveDragChrome(theme).sourcePane` |
| Drag ghost WRAPPER (scale / shadow / opacity)   | `resolveDragChrome(theme).ghostLifted` / `ghostSeated` / `ghostTransition` |
| Seat (`DragSourceSlotReservation`) surface + frame | `resolveDragChrome(theme).sourceReservation` + `resolveSeatFrame(accent)` |
| Drag-cursor badge shape + tones                 | `resolveDragChrome(theme).cursorBadge*` |
| Default-tile drop-intent hint frame             | `resolveDragChrome(theme).dropIntentLayer` |
| Cancel fly-back wrapper shadow                  | `resolveDragChrome(theme).cancelFlyBack` |
| Pane focus frame (`border-2 ring-2` + glow)     | `theme.resolveFocusFrame(accent)`  |
| Pane header (resting + focused) + controls      | `theme.paneHeader.{base,focused,controlIdle,controlFocus,controlActive,controlIdleEnabled,controlActiveEnabled,controlDisabled}` |
| Pane title / subtitle / body text               | `resolveAccentText` / `paneShell.subtitleText` / `paneShell.bodyText` |
| Drag ghost shell + header + text                | `theme.ghost.*`                    |
| Split divider (visible/static/hidden)           | `theme.divider.*`                  |
| Renderer root + viewport background             | `theme.root.{container,viewport}`  |
| Top-bar/tab-strip + accent picker + tabs        | `theme.topBar.*` + `resolveTabActive` |
| Pane-switcher overlay + group-member tabs       | `theme.topBar.switcherCard*` + `resolveTabActive` |

Behavior/layout is unchanged: only the source of the class strings moved. The
former `TILING_TILE_ACCENT_THEMES` record + its `accentTheme` / `accentClassName`
/ `accentTextClassName` / `focusFrameClassName` / `tabAccentActiveClassName` /
`switcherCardAccentClassName` helpers were removed; `TILING_TILE_ACCENTS` and
`TILING_TILE_ACCENT_SWATCHES` now derive from `TILING_ACCENT_HUES` in
`theme.tsx`.

## Generic-vs-host boundary

- **Library (`theme.tsx` + renderer):** the engine, the `TilingTheme` contract,
  the accent-hue registry, ALL built-in themes, and the context. Any consumer
  inherits them.
- **Host app:** only owns `themeId` state, passes it as a prop, and (round 3)
  renders the switcher by wiring `onThemeChange`. No visual constants live in the
  host.

## Design decision: class-token strings (not CSS variables)

The renderer is class-driven and Tailwind's JIT must statically see every
utility. Every token is a literal string declared in `theme.tsx`, so the JIT
emits all of them for any consumer regardless of which theme is active at
runtime. CSS variables would move color decisions out of the type system and
defeat the closed-union exhaustiveness (`Record<TilingThemeId, …>`,
`Record<TilingTileAccent, …>`) the rest of the renderer relies on. The chosen
shape keeps theme authoring fully type-checked and JIT-safe.

That JIT rule is independent of where the drag ghost mounts. Host CSS that
scopes tokens via CSS variables, `data-theme`, or a scoped `dark` class
must pass `TilingRendererProps.overlayPortalContainer` so those inherited
values reach the ghost / cursor / cancel overlays. Default remains
`document.body`.

## Usage / integration

Select a built-in theme (controlled by the consumer):

```tsx
import {
  TilingRenderer,
  TILING_THEMES,
  type TilingThemeId,
} from "@n-uf/hypr-tiling";

const [themeId, setThemeId] = React.useState<TilingThemeId>("clean-flat");

<TilingRenderer
  layout={layout}
  tiles={tiles}
  config={config}
  onLayoutChange={setLayout}
  themeId={themeId}
  onThemeChange={setThemeId}   // shows the in-renderer theme switcher
/>;

// Build a custom theme switcher from the enumerable list:
TILING_THEMES.map((t) => ({ id: t.id, label: t.label }));
```

Read the active theme inside a custom `renderTile`:

```tsx
import { useTilingTheme } from "@n-uf/hypr-tiling";

function MyTile() {
  const theme = useTilingTheme();
  return <article className={theme.paneShell.surface}>…</article>;
}
```

Make the drag state read like the at-rest pane (a square, flat, hairline host
theme — pass a PARTIAL `dragChrome`; omitted tokens inherit the pane shell):

```tsx
import { TILING_THEME_REGISTRY, type TilingTheme } from "@n-uf/hypr-tiling";

const BASE: TilingTheme = TILING_THEME_REGISTRY["clean-flat"];

export const SQUARE_THEME: TilingTheme = {
  ...BASE,
  id: "square-host",
  label: "square host",
  paneShell: {
    ...BASE.paneShell,
    surface:
      "relative flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden rounded-none border border-slate-700 bg-slate-900",
  },
  dragChrome: {
    // Ghost wrapper: no scale, a hairline-scale elevation, barely translucent.
    ghostLifted: "opacity-95 shadow-[0_8px_20px_-12px_rgba(0,0,0,0.5)]",
    ghostSeated: "opacity-100",
    // Seat = the resting pane shell, dashed to read as "lands here".
    sourceReservation:
      "rounded-none border border-dashed border-slate-600 bg-slate-900/60",
    sourcePane: "opacity-50",
    dropIntentLayer: "rounded-none border",
    cursorBadge: "rounded-none border",
    cursorBadgeValid: "border-slate-300 bg-slate-800 text-slate-100",
    cursorBadgeInvalid: "border-rose-400 bg-slate-800 text-rose-200",
    cursorBadgeNeutral: "border-slate-500 bg-slate-800 text-slate-300",
    resolveSeatFrame: (): string => "", // frameless seat
  },
};
```

The renderer applies `sourcePane` to the WHOLE leaf wrapper (title + content,
one opacity) for the default tile and a custom `renderTile` alike — a custom
pane must NOT add its own `isDragSource` fade (it would double-dim).

## Overlay portal container (theme scoping)

The drag overlays (ghost, custom cursor, cancel fly-back) portal out of the
`.hpt-root` tree so `position: fixed` stays window-relative. Default host is
`document.body`. A consumer whose theme tokens (or host CSS variables) live
on a scoped ancestor can redirect the portal with
`TilingRendererProps.overlayPortalContainer` (`HTMLElement | null |
(() => HTMLElement | null)`). The thunk is evaluated every render so a
late-mounted container is picked up.

Two independent reasons for the body default: (1) containing-block immunity;
(2) the ghost staying outside the React root's event-delegation scope.
Redirecting the DOM mount does not change (2). Overlay z-indexes (ghost 220,
cursor 230, cancel 219) are relative to the container's stacking context.

The container must not sit under an ancestor with `transform` / `filter` /
`backdrop-filter` / `perspective` / `contain: paint` (or `layout` / `strict`
/ `content`) / `will-change` of those — those properties create a containing
block for `position: fixed` and reintroduce ghost↔seat drift. There is no
second scoping mechanism (no overlay attribute bag): one container, or body.

`dragChrome` tokens remain literal class strings (Tailwind JIT). Do not
conflate that with the portal: scoped host CSS still needs the container.
