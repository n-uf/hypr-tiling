/**
 * hypr-tiling theme engine.
 *
 * The renderer paints every visual surface from a single resolved
 * `TilingTheme`. A theme is a typed bundle of class-string tokens (one group
 * per surface) plus a small set of accent-composition resolvers that decide
 * HOW a pane's per-pane accent (`TilingTileAccent`) tints the themed chrome.
 * Themes are pure data + pure functions — no component owns visual constants.
 *
 * The built-in themes' tokens name classes of the library's own style sheet
 * (`styles/hypr-tiling.css`), which the renderer puts on the page itself. Its
 * rules weigh nothing (`:where()` in `@layer base`) and read `--hpt-*` custom
 * properties, so a host changes them with its own classes in the tokens
 * (Tailwind utilities, CSS modules, anything), or with `vars`.
 *
 * Host CSS that scopes tokens via CSS variables, `data-theme`, or a scoped
 * `dark` class must redirect the overlay portal container
 * (`TilingRendererProps.overlayPortalContainer`) so those inherited values
 * reach the cursor overlay. Default remains `document.body`. (A dragged pane
 * is the real pane, inside the renderer: it inherits like any pane.)
 */
import type { TilingThemeId, TilingTileAccent } from "../../engine/types";

/**
 * `TilingThemeId` (the closed built-in-theme union) is defined in `./types` as
 * the central contract; re-exported here so theme consumers can import it
 * alongside the registry. Adding a member there forces `TILING_THEME_REGISTRY`
 * to cover it (the `Record` type fails to compile until the theme is filled in).
 */
export type { TilingThemeId, TilingTileAccent };

/**
 * Renderer-root + viewport surfaces.
 *
 * Gap flanks (divider margins / static spacers) and rounded-pane corner
 * gutters show whatever paints here. Prefer `bg-transparent` so the host
 * chrome shows through; set an opaque bg only when the tiling surface is a
 * self-contained canvas (neon-terminal). Consumers can override via the
 * `theme` prop without forking the library.
 */
export interface TilingThemeRootTokens {
  /** Outer renderer container: bg/gradient, radius, padding, outline. */
  readonly container: string;
  /** Inner viewport (where the pane tree lays out): bg + radius. */
  readonly viewport: string;
}

/** Pane host shell surfaces + interaction-state rings. */
export interface TilingThemePaneShellTokens {
  /**
   * Pane article shell: bg/gradient, radius, shadow/rim, backdrop-filter. A
   * fold's spines and the workspace swipe's card take it too: in a surface of
   * your own, a text colour here is theirs.
   */
  readonly surface: string;
  /** Pane body scroll region text color/leading. */
  readonly bodyText: string;
  /** Pane subtitle text color. */
  readonly subtitleText: string;
  /** Ring on an invalid drop target. */
  readonly invalidDropRing: string;
}

/** Pane header chrome — resting + focused + the per-pane control buttons. */
export interface TilingThemePaneHeaderTokens {
  /** Resting header bar: border-b, bg, inset sheen. */
  readonly base: string;
  /** Additive classes when the pane is focused. */
  readonly focused: string;
  /** Pane title base typography (accent color applied separately). */
  readonly titleText: string;
  /**
   * Resting header control button (maximize etc.), live or refused: the look both share. What only a live control
   * does goes in `controlIdleEnabled`; the keyboard focus look goes in `controlFocus`.
   */
  readonly controlIdle: string;
  /**
   * The keyboard focus look of the header controls. The renderer always applies it, to every header control in every
   * state (collapse, maximize, the acquire-space arrows, the sizing keys, Group; live, refused or drawn pressed), so a
   * theme writes its own `focus-visible:` variants in it (`focus-visible:ring-2 focus-visible:ring-cyan-300/60`).
   * The chrome stylesheet removes the browser's outline inside the tiling root, so a control shows keyboard focus only
   * as the theme draws it. Optional: a theme that omits it adds nothing here; a `focus-visible:` class it keeps in
   * `controlIdle` still reaches the controls that take `controlIdle`, as written.
   */
  readonly controlFocus?: string;
  /**
   * Active/pressed header control button, live or refused: the look both share. What only a live pressed control
   * does goes in `controlActiveEnabled`.
   */
  readonly controlActive: string;
  /**
   * What only a live header control at rest does: its hover and press classes and its pointer cursor
   * (`hover:bg-white/10 active:bg-white/20 cursor-pointer`). The renderer adds it after `controlIdle` on a control
   * the command router runs, and never on one it refuses, so a refused control never lights up or presses in. The
   * renderer chooses between a theme's tokens and never edits one: a class in `controlIdle` reaches a refused
   * control as written, a hover class included. Optional: a theme that omits it adds nothing, and its controls,
   * refused ones included, react to the pointer exactly as `controlIdle` says.
   */
  readonly controlIdleEnabled?: string;
  /**
   * What only a live header control drawn pressed does, as `controlIdleEnabled` is for one at rest: added after
   * `controlActive` on a live control, never on a refused one. The selection's Group control, always drawn pressed and
   * live, takes it too. Optional: a theme that omits it adds nothing.
   */
  readonly controlActiveEnabled?: string;
  /**
   * A header control the command router refuses (an acquire-space arrow toward an edge the pane already reaches):
   * drawn in place with `aria-disabled="true"`, with its state's token (`controlIdle`, or `controlActive` when drawn
   * pressed; the arrows draw neither), then these classes, then the renderer's dim. It never gets
   * `controlIdleEnabled` or `controlActiveEnabled`. Optional: a theme that omits it gets the `not-allowed` cursor.
   *
   * `aria-disabled="true"` is on a refused control and on no live one: the fact a theme can style itself, with
   * `aria-disabled:` classes or a selector of its own (`[aria-disabled="true"]`), for example to guard hover
   * classes it keeps in `controlIdle`.
   *
   * The dim is `filter: opacity(var(--hpt-control-dim, 0.38))`. The value 1 turns it off:
   * `[--hpt-control-dim:1]` in this token leaves the whole look of a refused control to the theme. Another value
   * changes the amount (`[--hpt-control-dim:0.5]`), and so does the property in the theme's `vars`. It is `!important`,
   * so no filter class of the theme undoes it, and it takes the place of the theme's own `filter` on a refused control
   * (`drop-shadow-*`, `grayscale`). It leaves the element's own `opacity` alone, so a refused control appears and
   * disappears with its live siblings when a theme reveals its controls with `opacity-*`
   * (`opacity-0 group-hover:opacity-100`). While a
   * refused control has keyboard focus, the dim moves to its child elements, so its keyboard ring, background and
   * border are drawn at full strength (a dimmed ring would fall below 3:1 against the header). Bare text inside a
   * control has no element to dim and would be drawn at full strength while focused, so the default tile draws the
   * glyph of every control it can refuse in a `<span>`.
   *
   * What still clashes: an `opacity-*` class in this token replaces a reveal; `backdrop-filter` is unaffected. A
   * `filter` makes the control the containing block of its `position: fixed` and `absolute` descendants, so such a
   * child of a refused control, a badge for example, is placed against the control; `[--hpt-control-dim:1]` turns
   * the dim's effect off but not its `filter`, so this holds with it too.
   *
   * The renderer joins the classes in this order: its own, `controlFocus`, the state's token, then the live-only token
   * or this one and the dim. A theme's class wins over the renderer's own. Where two of the theme's own set the same
   * property, the style sheet decides, unless the theme's {@link TilingTheme.join} merges them.
   */
  readonly controlDisabled?: string;
  /**
   * Additive header classes when the pane is part of the Alt/Opt+click
   * multi-selection set. Deliberately NEUTRAL (no accent) so it never collides
   * with the accent focus frame — multi-selection and focus are orthogonal
   * states a pane can hold simultaneously.
   */
  readonly selected: string;
  /**
   * The small neutral "selected" check affordance rendered in the header of a
   * multi-selected pane. Neutral tone, distinct from any accent control.
   */
  readonly selectedBadge: string;
}

/**
 * Drag-state chrome — how the rearrange drag LOOKS around the pane shell: the
 * lifted pane's elevation, the drop indicator, the picked-up source pane's
 * dimming (preview mode), the drop-target highlight, and the pointer-pinned
 * drag-cursor badge. Every renderer-painted drag surface reads these tokens
 * (never an inline class string), so a host can restyle the drag without CSS
 * overrides against `[data-hpt-leaf-raised]` / `[data-hpt-drop-indicator]`.
 *
 * `TilingTheme.dragChrome` is OPTIONAL and PARTIAL: `resolveDragChrome(theme)`
 * fills every omitted token with a class of the library's style sheet, drawn
 * with the built-in theme's values, or neutral ones in a theme of your own.
 */
export interface TilingThemeDragChromeTokens {
  /**
   * The dragged pane's LEAF WRAPPER from the lift until its drop settle ends
   * (it is also raised above every other pane): the lifted look, typically a
   * `drop-shadow` filter, which follows the pane as it is drawn mid-glide.
   * Keep it a shadow, not a size or opacity change: the pane is held 1:1.
   */
  readonly liftedPane: string;
  /**
   * The drop indicator (`dragPreview: "indicator"`): the box drawn at the exact
   * rect the dragged pane will land in, above the resting panes and below the
   * dragged one. A colour no pane uses, a translucent fill, a soft halo,
   * rounded. The renderer adds `pointer-events: none` and the position.
   */
  readonly dropIndicator: string;
  /**
   * The picked-up SOURCE pane as a whole (applied by the renderer to the leaf
   * wrapper, so it dims a custom `renderTile` and the default tile alike): a
   * single opacity, never a per-part (title-only) dim. Preview drag mode only —
   * in live mode the pane is lifted, never dimmed.
   */
  readonly sourcePane: string;
  /**
   * The resolved DROP-TARGET leaf wrapper. Default `""`: the drop preview
   * shows the destination, so no other pane is highlighted. A host may opt
   * into a highlight.
   */
  readonly dropTarget: string;
  /**
   * The default tile's drop-intent overlay FRAME (edge/center zone hints): its
   * radius + border width. Colors come from the observability layer.
   */
  readonly dropIntentLayer: string;
  /**
   * Drag-cursor badge (the pointer-pinned drop-validity affordance — insert /
   * swap / invalid / grab glyph) shape + base: radius, border width, backdrop.
   */
  readonly cursorBadge: string;
  /** Cursor badge surface / border / glyph color over a committable target. */
  readonly cursorBadgeValid: string;
  /** Cursor badge surface / border / glyph color over a blocked target. */
  readonly cursorBadgeInvalid: string;
  /** Cursor badge surface / border / glyph color with no target (grip). */
  readonly cursorBadgeNeutral: string;
}

/**
 * Workspace-switch motion tokens. Optional + partial — omitted fields
 * resolve through {@link resolveWorkspaceTransition} to the library defaults
 * (200 ms, a snappy decel). Same additive slot pattern as `dragChrome`.
 */
export interface TilingThemeWorkspaceTransitionTokens {
  /** Timed commit / cancel duration in milliseconds. Default 200. */
  readonly durationMs: number;
  /** CSS `<easing-function>` for the timed curve. */
  readonly easing: string;
}

/** Split-divider / gap handle chrome across visible + hidden states. */
export interface TilingThemeDividerTokens {
  /**
   * Structural base incl. focus-visible ring color. Include `box-border` +
   * `bg-clip-content` so the renderer can pad the full gutter hit-target while
   * chrome paints only the center `handleSizePx` content box.
   */
  readonly base: string;
  /** Visible + resizable handle (resting + hover). */
  readonly visibleInteractive: string;
  /** Visible but resize-disabled handle. */
  readonly visibleStatic: string;
  /** Hidden handle (no chrome, hit-area only). */
  readonly hidden: string;
}

/** Top-bar / tab-strip chrome. */
export interface TilingThemeTopBarTokens {
  /** Tab-strip container: border, bg, shadow, backdrop. */
  readonly container: string;
  /** Strip title text. */
  readonly titleText: string;
  /** Accent-picker group wrapper. */
  readonly pickerGroup: string;
  /** Switcher-control group wrapper (theme picker etc.). */
  readonly controlGroup: string;
  /** Tab chip base typography/layout. */
  readonly tabBase: string;
  /** Inactive tab chip. */
  readonly tabInactive: string;
  /** Centered pane-switcher overlay card. */
  readonly switcherCard: string;
  /** Switcher card when the pane is NOT selected. */
  readonly switcherCardInactive: string;
}

/** Tokens for a tab group's box. */
export interface TilingThemeGroupTokens {
  /** Classes on the group's box (its strip and its drawn member): border, radius, background, shadow. */
  readonly frame?: string;
}

/** Tokens for the spines of a folded layout. */
export interface TilingThemeFoldTokens {
  /**
   * Every spine segment's look, at rest and when it cannot open. Replaces the
   * pane shell classes a spine takes by default; the segment's layout classes
   * stay the library's. Name both a background and a text colour: without a
   * text colour, the label takes the page's.
   */
  readonly spine?: string;
  /**
   * What only a spine that opens does: hover and press classes and its
   * pointer cursor (`hover:bg-white/10 cursor-pointer`). Added after `spine`;
   * never on a spine that cannot open (focus selection off).
   */
  readonly spineEnabled?: string;
}

/**
 * A complete theme: the static surface token groups plus the accent-composition
 * resolvers. The resolvers are the contract for "how per-pane accents compose
 * with the theme" — each theme decides how much of an accent's hue/glow it
 * spends on the resting surface, title text, focus frame, and active tab.
 */
export interface TilingTheme {
  /**
   * The theme's id. A built-in theme uses a `TilingThemeId` member; a
   * consumer-authored theme mints its own id string (the `string & {}`
   * widening keeps built-in ids autocompletable while admitting any id).
   * `TILING_THEME_REGISTRY` stays keyed by the closed `TilingThemeId` union,
   * so the compile-time built-in coverage guarantee is unaffected.
   */
  readonly id: TilingThemeId | (string & {});
  /** Human-readable theme label (e.g. for a theme picker). */
  readonly label: string;
  /**
   * CSS custom properties set inline on the renderer's root (`{ "--hpt-pane-radius": "4px" }`): the `--hpt-*` values
   * the library's style sheet reads, over the built-in theme's own, or properties of your own that your tokens read.
   */
  readonly vars?: Readonly<Record<string, string>>;
  /**
   * How the renderer joins this theme's classes with its own and each other's. Omitted: in order, with a space. Pass a
   * merging function (`twMerge`, for Tailwind classes) when two of your tokens set one property on one element, such as a
   * border colour in `paneShell.surface` and in `resolveFocusFrame`, and the later one should win.
   */
  readonly join?: (...classes: ReadonlyArray<string | false | null | undefined>) => string;
  /** Renderer-root + viewport surface tokens. */
  readonly root: TilingThemeRootTokens;
  /** Pane host shell surface + interaction-state tokens. */
  readonly paneShell: TilingThemePaneShellTokens;
  /** Pane header chrome tokens. */
  readonly paneHeader: TilingThemePaneHeaderTokens;
  /**
   * Drag-state chrome tokens (lifted pane, drop indicator, source dim, drop
   * target, cursor badge). Optional + partial — omitted tokens resolve through
   * `resolveDragChrome(theme)` to a neutral default.
   */
  readonly dragChrome?: Partial<TilingThemeDragChromeTokens>;
  /**
   * Workspace-switch slide / fade timing. Optional + partial — omitted
   * tokens resolve through `resolveWorkspaceTransition` to 200 ms and a
   * snappy decel. Built-in themes omit the slot (library defaults).
   */
  readonly workspaceTransition?: Partial<TilingThemeWorkspaceTransitionTokens>;
  /**
   * Workspace tab-strip `tablist` element classes, consumed by the headless
   * `useTilingWorkspaceTabs` / `TilingWorkspaceTabs` (`tablistProps.className`).
   * Optional — the strip is UNSTYLED until a theme (or the host) supplies the
   * `workspaceTab*` tokens, so a theme that omits them never shows a look it
   * did not author.
   */
  readonly workspaceTabs?: string;
  /** Every workspace `tab` element's resting classes (`tabProps.className`). */
  readonly workspaceTab?: string;
  /** Composed onto the ACTIVE workspace tab (`aria-selected="true"`). */
  readonly workspaceTabActive?: string;
  /** Composed onto the tab a dragged leaf is hovering (`data-drop-target`). */
  readonly workspaceTabDropTarget?: string;
  /** Split-divider / gap handle tokens. */
  readonly divider: TilingThemeDividerTokens;
  /** Top-bar / tab-strip chrome tokens. */
  readonly topBar: TilingThemeTopBarTokens;
  /** A tab group's box: its strip and its drawn member together. Optional: omitted, nothing is added. */
  readonly group?: TilingThemeGroupTokens;
  /** The spines of a folded layout. Optional: omitted, a spine takes the pane surface. */
  readonly fold?: TilingThemeFoldTokens;
  /** Resting pane accent composition (border tint + colored shadow). */
  readonly resolvePaneAccentSurface: (
    accent: TilingTileAccent | undefined,
  ) => string;
  /** Accent title-text color. */
  readonly resolveAccentText: (accent: TilingTileAccent | undefined) => string;
  /**
   * Full focused-pane frame. Prefer a SINGLE radius-following stroke
   * (`box-shadow` / one `border-*` recolor) — stacking `border` + `ring` (or
   * `outline`) at the corners produces square tick artifacts on rounded panes.
   */
  readonly resolveFocusFrame: (accent: TilingTileAccent | undefined) => string;
  /** Active tab / switcher / group-member chip. */
  readonly resolveTabActive: (accent: TilingTileAccent | undefined) => string;
}

/** Per-pane drag-affordance state the pane shell composes ring chrome from. */
export interface PaneDropAffordanceFlags {
  /** This pane is a drop-eligible candidate (any pane but the drag source). */
  readonly isDropEligible: boolean;
  /** The pointer is currently over this pane (the hover-target). */
  readonly isHoveringDropCandidate: boolean;
  /** This pane is the resolved, committable drop target. */
  readonly isDropTarget: boolean;
  /** This pane is an invalid drop target (e.g. the same-tile self-drop). */
  readonly isInvalidDrop: boolean;
}
