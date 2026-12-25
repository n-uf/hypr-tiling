import type * as React from "react";
import type {
  TilingControlledChangeReason,
  TilingDragPreview,
  TilingExternalDragHover,
  TilingExternalDragHoverResolver,
  TilingGroupTabMember,
  TilingHeldLook,
  TilingLayoutConfig,
  TilingOnExternalDrop,
  TilingPaneCollapsedChangeEvent,
  TilingPaneIdentityMode,
  TilingPaneShortEvent,
  TilingPaneTab,
  TilingThemeId,
  TilingTileAccent,
} from "../../engine/types";
import type { TilingTheme } from "../theme";
import type { TilingInteractionCapabilities } from "./capabilities";
import type { TilingRenderTileProps } from "./render-tile";
import type { TilingTile } from "./tile";

/**
 * How the renderer handles native user-agent focus outlines on its own chrome (pane roots `[data-leaf-id]`, tabs,
 * header buttons/links inside `.hpt-root`). The renderer injects a stylesheet SCOPED to `.hpt-root`, so it never
 * touches app chrome outside the tiling tree.
 *
 * - `"suppress"` (default): inject the scoped stylesheet that removes UA focus outlines (and tap-highlight) on hypr
 *   chrome. Hypr paints its own focus affordance (theme border/frame), so the raw UA `:focus-visible` ring — which a
 *   bare Shift/modifier keypress can promote on an already-focused pane — is redundant and visually noisy. This is the
 *   historical default.
 * - `"native"`: do NOT inject the suppression rules; native UA focus outlines are preserved on hypr chrome. Pick this
 *   for a fully keyboard-accessible default that relies on the browser focus ring. (Theme token classes such as
 *   `outline-none` on the pane surface are authored in the `theme` object and are controlled there, independently of
 *   this switch.)
 *
 * @public
 */
export type TilingChromeFocusOutline = "suppress" | "native";

/**
 * Host node for the renderer's `position: fixed` custom drag cursor. An element, `null` (fall back to `document.body`),
 * or a thunk evaluated every render so a late-mounted container (ref / callback) is picked up without remounting the
 * renderer. See {@link TilingRendererCommonProps.overlayPortalContainer} for the containing-block caveat, SSR `null`,
 * and stacking-context z-index note.
 *
 * @public
 */
export type TilingOverlayPortalContainer =
  | HTMLElement
  | null
  | (() => HTMLElement | null);

/**
 * The mode-independent {@link TilingRenderer} props — everything except the layout source. Extended by
 * {@link TilingRendererProps} (single controlled `layout`) and {@link TilingRendererWorkspaceSetProps} (controlled
 * {@link TilingWorkspaceSet}).
 */
export interface TilingRendererCommonProps {
  /**
   * Tile registry, accepted as either an ordered array (resolved by `id`) or a `Map` keyed by tile id. A dashboard can
   * pass a plain `ReadonlyArray` of `{ id, title, content }` tiles; the interactive lab passes a `Map`.
   */
  tiles: ReadonlyArray<TilingTile> | ReadonlyMap<string, TilingTile>;
  /** Global geometry configuration (gap, min pane size, handle size). */
  config: TilingLayoutConfig;
  /**
   * The size to lay the panes out at until the renderer has measured its area: in a server render, and while the page
   * hydrates. Without it, each split is drawn by its stored ratio until then, and nothing folds, because `config.fold`
   * needs a size. With it, a page prerendered for a phone paints already folded, as it will be once its script runs.
   * Give the size the area most likely has, such as a phone screen's: where the measured size folds the same panes,
   * only the open pane's width and the spines' lengths change when the page hydrates. The measured size replaces it at
   * once. It is read when the renderer mounts; a side of 1 px or less counts as none. A `layoutMode: "master"` layout,
   * drawn without a size until measured, is drawn at this size instead. Default: none.
   */
  assumedSize?: { readonly width: number; readonly height: number };
  /** Optional class name applied to the tiling root element. */
  className?: string;
  /**
   * Active visual theme id. Selects which built-in `TilingTheme` paints every renderer surface (pane shells, header,
   * focus frame, drag chrome, dividers, root, tab strip) and how per-pane accents compose with it. Undefined resolves
   * to the library default (`"neon-terminal"`). Reacts to prop changes without remount — a live switch re-themes the
   * whole tree.
   */
  themeId?: TilingThemeId;
  /**
   * Full consumer-authored theme; takes precedence over `themeId`. Every renderer-painted surface (pane shells, header,
   * focus frame, drag chrome, dividers, root, tab strip) and every accent-composition resolver comes from this object,
   * so a consumer owns the complete chrome without touching library internals. Undefined → the built-in theme selected
   * by `themeId`.
   */
  theme?: TilingTheme;
  /**
   * Notified when the in-renderer theme switcher (top-bar control) requests a different theme. Present this control
   * only when wired; the consumer owns the `themeId` state (controlled). Omit to hide the switcher — the theme stays
   * whatever `themeId` (or the `theme` prop) resolves to. Generic mechanism; the demo theme composition lives with the
   * consumer. BUILT-INS ONLY: the switcher enumerates the built-in registry and reports `TilingThemeId` members — a
   * consumer running a custom `theme` object does not wire this callback (its theme never appears in the switcher).
   */
  onThemeChange?: (themeId: TilingThemeId) => void;
  /**
   * Reactive interaction-capability flags. Undefined resolves to all-enabled. Changing this prop at runtime updates
   * renderer behavior immediately.
   */
  interaction?: TilingInteractionCapabilities;
  /**
   * Custom label for each tab of the top-level pane tab strip. Default is the tile title. The string title is always
   * the tab's `title` attribute (ellipsis tooltip). It wins over `interaction.paneSwitching.tabStrip.renderTabLabel`,
   * which does the same.
   */
  renderPaneTabLabel?: (tab: TilingPaneTab) => React.ReactNode;
  /**
   * Custom label for each tab of a group's built-in tab strip. Default is the tile title. The string title is always
   * the tab's `title` attribute (ellipsis tooltip). It wins over `interaction.grouping.groupTabStrip.renderTabLabel`,
   * which does the same.
   */
  renderGroupTabLabel?: (member: TilingGroupTabMember) => React.ReactNode;
  /**
   * Custom pane renderer. Receives {@link TilingRenderTileProps}; omit to use the default tile.
   *
   * The pane's root must carry `data-leaf-id={args.leafId}` (any element; `TilingPaneRoot` renders one): the renderer
   * finds the pane by it for the drag, the focus and the measure. In development it warns once for each pane whose
   * root it can't find, a frame after the pane appears. Keep the root outside any Suspense boundary.
   */
  renderTile?: (args: TilingRenderTileProps) => React.ReactNode;
  /**
   * How a pane's React instance is bound to its slot in the split tree — see {@link TilingPaneIdentityMode}. Default
   * `"auto"`: `"stable"` (host content survives drag → drop → settle and every other tree edit without remounting); on
   * a server-rendered page `"slot"` on the server and in the hydration render, then `"stable"` from inside the
   * hydration commit, so each pane mounts twice at load. A change at run time remounts every pane once.
   */
  paneIdentity?: TilingPaneIdentityMode;
  /**
   * Controlled focused-leaf id. `undefined` → uncontrolled; `null` → nothing focused (a value, never replaced).
   *
   * An id that names no pane on screen (no leaf of the drawn layout: a group gives its shown member, or the member a
   * maximize shows) is stale. The renderer draws no focus for it, lays the panes out as it will once the report is
   * applied, and reports once, before paint, through `onFocusedLeafChange` (reason `"stale"`) with the pane it would
   * focus for itself: today the first pane in reading order. Once per stale id and workspace: a re-render with the
   * same id reports nothing more, and a remount reports again.
   *
   * Set mode: a workspace comes back as you left it. On a switch, an id the host did not change in that render is
   * replaced by the pane the workspace last drew focused, if it is still on screen, and reported once, before paint,
   * with the reason `"switch"`. Where the workspace remembers no focus, an id on screen there (or `null`) is kept and
   * a stale one gets the first pane. An id set in the same render as the switch is kept; one the host keeps unchanged
   * on purpose looks the same as one it carried, and is told the remembered pane (the reason lets it decline).
   */
  focusedLeafId?: string | null;
  /**
   * Called when the renderer would now draw another focused pane. Uncontrolled, the focus has changed; controlled,
   * nothing changes until you apply it. The second argument says why ({@link TilingControlledChangeReason}): `"input"`
   * (a press, a key or a command), `"stale"` (the held id can no longer be drawn, see `focusedLeafId`; uncontrolled,
   * also the first pane at mount, when no pane is held yet) or `"switch"` (a workspace switch in set mode). A
   * `reveal-tile` that switches workspace reports the revealed pane when the switch applies, with the reason
   * `"switch"`, not when the command runs.
   */
  onFocusedLeafChange?: (leafId: string, reason: TilingControlledChangeReason) => void;
  /**
   * When provided, the top-bar tab strip surfaces an accent palette picker (the enumerable `TILING_TILE_ACCENTS`
   * swatches) that recolors the currently-focused pane's tile. The renderer resolves the focused tile id; the consumer
   * owns the tile registry and applies the new accent (e.g. by updating its tiles state). Omit to hide the picker —
   * accent remains a static per-tile property. Generic mechanism; the demo palette composition lives with the consumer.
   */
  onTileAccentChange?: (tileId: string, accent: TilingTileAccent) => void;
  /**
   * Controlled maximized-pane id. `undefined` → uncontrolled (renderer-managed internal state). `null` → controlled,
   * nothing maximized. A leaf id → controlled, that pane maximized. Reacts to prop changes without remount.
   *
   * An id that names no leaf of the tree is stale (any group member counts: maximizing a hidden member shows it). The
   * renderer draws it as restored and reports once, before paint, `onMaximizedLeafChange(null, "stale")`: once per
   * stale id and workspace, again after a remount. An uncontrolled renderer clears its own stale maximize the same way,
   * so an id that comes back into the layout later is not maximized again.
   *
   * Set mode: a workspace comes back as you left it. On a switch, a value the host did not change in that render
   * (`null` included) is replaced by the pane the workspace last drew maximized, or by `null` if it was left with
   * nothing maximized, and reported once, before paint, with the reason `"switch"`. A maximize is never carried into a
   * workspace: where it was never drawn, or its maximized pane left the tree, nothing is maximized there. The report
   * lands before the first frame is painted, and nothing animates until then, so a host that applies it at once never
   * shows the restored frame first.
   *
   * The maximized pane is drawn over the viewport from its own place, so no pane moves on a maximize or a restore and
   * an iframe in it keeps its page. With stable pane identity the other panes stay mounted while one is maximized,
   * hidden in their places (`isHidden` is `true` for them).
   */
  maximizedLeafId?: string | null;
  /**
   * Called when the renderer would now draw another maximized pane (`null`: none). Uncontrolled, the maximize has
   * changed; controlled, nothing changes until you apply it. The second argument says why
   * ({@link TilingControlledChangeReason}): `"input"` (a press, a key or a command), `"stale"` (the held id names no
   * leaf of the tree; see `maximizedLeafId`) or `"switch"` (a workspace switch in set mode). A press that leaves the
   * maximize as it is calls nothing: a click on the current pane tab or switcher card, for one.
   */
  onMaximizedLeafChange?: (leafId: string | null, reason: TilingControlledChangeReason) => void;
  /**
   * Notified whenever a pane's COLLAPSE state changes — fired on every `toggle-collapse` / `set-collapsed` that
   * actually flips a leaf, from the title-bar control, a keyboard binding, or an imperative `dispatch`. The
   * event-driven hook a host uses to react to collapse/expand (e.g. to swap a pane's title between a short collapsed
   * label and its full expanded label by updating its own tiles state). The layout edit itself still flows through
   * `onLayoutChange`; this callback is the semantic notification alongside it.
   */
  onPaneCollapsedChange?: (event: TilingPaneCollapsedChangeEvent) => void;
  /**
   * Notified once per request when a pane comes up short of its least size: an expand that opens it cramped or leaves
   * it collapsed, or a drop released where it would leave a pane under what it is owed (see
   * {@link TilingPaneShortEvent}). Fired after the change is committed or refused. The renderer also says so in words
   * by `short.pane`, never over its title or controls (in its body, else on the body above it, else under its bar;
   * beside a spine), in one polite `role="status"` element: see `paneShortLabel`.
   */
  onPaneShort?: (event: TilingPaneShortEvent) => void;
  /**
   * The words the renderer shows and announces for a pane that comes up short. `title` is the short pane's tile title,
   * or `null` where it has none or it is blank. Return a string to use it, or `null` to show and announce nothing.
   * Omitted: `defaultPaneShortLabel(event, title)`, the exported default: "Not enough height to open Logs." (an expand
   * that stays collapsed), "Logs opened smaller than it needs." (an expand that opens cramped), "Not enough width for
   * Logs here." (a drop), with "this pane" where there is no title. For your words in one case and the default in the
   * rest, return `defaultPaneShortLabel(event, title)` for the rest. `onPaneShort` fires either way. Each report is
   * announced, also when its words equal the last.
   */
  paneShortLabel?: (event: TilingPaneShortEvent, title: string | null) => string | null;
  /**
   * An element of yours to hold the renderer's status line, instead of the renderer placing it by the pane; today the
   * line carries the words for a pane that comes up short (`paneShortLabel`). The renderer mounts its one
   * `role="status"` element in it, empty until words come, unplaced and unstyled: the words as text, in your element's
   * type. Each report replaces the words, so the same words are announced again; they clear at the next pointer press
   * or key, or after 4 seconds. An element, `null` (placed by the pane), or a function read on every render, so a
   * container mounted later is used without remounting the renderer. On the server and in the hydration render the
   * line is placed by the pane.
   */
  statusContainer?: HTMLElement | null | (() => HTMLElement | null);
  /**
   * Called when a pane drag starts (`true`) and when it is over (`false`). It starts at the pickup: a press past the
   * pickup threshold, or a touch held for the long-press time; a click or a tap is no drag. A tab group dragged by its
   * strip counts. It is over once the release or the cancel (Escape, window blur, pointer cancel, the page hidden) has
   * been carried out: a drop's `onLayoutChange`, `onExternalDrop` and `onPaneShort` are called before `false`. A pane
   * carried into another workspace by a spring-loaded tab stays one drag. A second pointer changes nothing. Not called
   * at mount; called with `false` if the renderer unmounts mid-drag. Keyboard move mode and divider resizing are not
   * drags. Called from an effect after the commit that drew the change; the `isDragActive` render arg carries the same
   * value.
   */
  onDragActiveChange?: (active: boolean) => void;
  /** Whether translucent projected landing overlays are shown during a drag. */
  showDropPreviewOverlays?: boolean;
  /** Background opacity `[0, 1]` for the projected landing overlays. */
  projectedOverlayBackgroundAlpha?: number;
  /**
   * Master gate for pane motion. When `false`, every layout change (a drag's reflow and drop included) snaps instead
   * of gliding; a dragged pane is still held under the pointer. Default `true`. The speed value is preserved and
   * re-applies when re-enabled.
   */
  dragAnimationEnabled?: boolean;
  /**
   * How a live drag previews where the pane will land (`dragMode: "live"`). The dragged pane itself is always the real
   * pane, lifted out of the layout and held under the pointer, while the others close the gap.
   *
   * `"snap"` (default): once the pointer is well inside a landing slot (24 px, or a quarter of the slot's smaller side
   * when that is less), the pane settles into the slot and the others make room; it stays there while the pointer is
   * in the slot and the drop under it is the same, then settles back under the pointer at its lift size. The drop a
   * release commits is the one under the pointer, whatever slot the pane settled into first.
   *
   * `"indicator"`: a drop indicator (the theme's `dragChrome.dropIndicator`) marks the exact rect the pane will land
   * in, jumping between targets. See also {@link TilingRendererCommonProps.dragPreviewMakesRoom}.
   *
   * Not drawing only: the drop zones are laid out once, at the lift, on the layout the preview draws (the layout at
   * the lift for `"indicator"`, the layout with the pane taken out for `"snap"` and for
   * {@link TilingRendererCommonProps.dragPreviewMakesRoom}), so one pointer path can hold different places under the
   * two. A release on a given place commits the same tree under either.
   */
  dragPreview?: TilingDragPreview;
  /**
   * Indicator preview only: the others also make room at the slot the indicator marks (a live reorder), leaving it
   * empty for the pane. Default `false`.
   */
  dragPreviewMakesRoom?: boolean;
  /**
   * How the held pane looks for the whole drag (`dragMode: "live"`), so it never hides what it is over (a target, the
   * drop indicator, the layout). At the lift the pane glides from full size into its look and keeps it wherever the
   * pointer goes: over a target, its home, a refused place or free space. It comes back to full size only as it lands:
   * settling into its slot on a drop, or home on a release there or a cancel. In the snap preview the pane is drawn at
   * full size while it sits in a slot (it is the landing mark then) and glides back into its look when it leaves it.
   * The pointer keeps its grab point on the pane in every look; the changes glide on the pane motion's settle curve
   * (they snap under `prefers-reduced-motion` or with `dragAnimationEnabled: false`). Drawing only: targets, validity
   * and the drop are the same for every look.
   *
   * - `"auto"` (default): `"title-bar"` when the pane draws a title bar, else `"thumbnail"`. A pane draws a title bar
   *   when the element its drag was picked up by (the one wired to `onHandlePointerDown`: the built-in pane's header,
   *   a `TilingDragHandle`, a group's tab strip) is a strip across the top of what is held: starting at its top edge
   *   (or the top of the pane under a group's strip), at least 60 % of its width, ending above its middle.
   * - `"title-bar"`: the pane folds to that title bar at the pointer (a pane with no title bar shrinks to a thumbnail
   *   instead).
   * - `"thumbnail"`: the pane scales down to about 40 % around the grab point.
   * - `"fade"`: the pane stays full size at about 45 % opacity, and the drop indicator draws above it. Indicator
   *   preview only: under `"snap"`, which draws no indicator, it falls back to `"auto"` (see `heldLookForPreview`).
   * - `"none"`: the pane stays full size and solid.
   *
   * A tile's own {@link TilingTileSpec.heldLook} beats this prop for that pane. A `dragMode: "preview"` drag holds no
   * pane under the pointer (the source stays dimmed in its slot), so nothing changes there.
   */
  heldLook?: TilingHeldLook;
  /**
   * Speed of pane motion: every layout change (open, close, swap, a keyboard move, maximize / restore, a drag's
   * reflow, a layout set from outside) glides each pane from where it is drawn to its new place on one settle curve
   * that never passes its target. `100` is the default tempo (90 % of a move in 92 ms, `SETTLE_TEMPO.default` of
   * `@n-uf/motion`); the tempo scales in proportion (`200` arrives twice as fast). Clamped to `[10, 400]`. Default
   * `100`. Panes snap under `prefers-reduced-motion` or with `dragAnimationEnabled: false`.
   */
  survivorReflowSpeedPercent?: number;
  /** Whether drop border hints are painted on candidate panes during a drag. */
  showDropBorderHints?: boolean;
  /**
   * How native UA focus outlines are handled on the renderer's own chrome. Undefined resolves to `"suppress"` (inject
   * the scoped `.hpt-root` stylesheet). Set `"native"` to keep browser focus rings. Only ever affects chrome inside
   * `.hpt-root`; app chrome is untouched. See {@link TilingChromeFocusOutline}.
   */
  chromeFocusOutline?: TilingChromeFocusOutline;
  /**
   * DOM node that hosts the `position: fixed` custom drag cursor. Default `document.body`. Accepts an element, `null`
   * (fall back to `document.body`), or a thunk evaluated every render so a late-mounted container (ref / callback) is
   * picked up without remounting the renderer. On the server the resolver returns `null` and mounts nothing — the
   * cursor only paints during a client, post-hydration drag.
   *
   * Two independent reasons the default is `document.body`: (1) containing-block immunity — `position: fixed` stays
   * window-relative; (2) the cursor stays outside the React root's event-delegation scope. Redirecting the DOM mount
   * does not change (2): React still walks fibers, not the DOM, and measurement selectors stay root/viewport-scoped.
   * React context (`TilingThemeProvider`, etc.) still propagates through `createPortal`.
   *
   * Containing-block caveat: the container MUST NOT sit under an ancestor with `transform`, `filter`,
   * `backdrop-filter`, `perspective`, `contain: paint` (or `layout` / `strict` / `content`), or `will-change` of
   * those: the cursor places itself with window-relative client coordinates.
   *
   * Stacking: the cursor's z-index (230) is relative to the container's stacking context, not the document.
   */
  overlayPortalContainer?: TilingOverlayPortalContainer;
  /**
   * Host tells the engine the pointer is over an external drop target (and where). On release, a non-null value plus
   * {@link TilingRendererCommonProps.onExternalDrop} claims the drag.
   */
  externalDragHover?: TilingExternalDragHover | null;
  /**
   * Synchronous claim hook. Fired on `POINTER_UP` while {@link TilingRendererCommonProps.externalDragHover} is
   * non-null, **before** the FSM settles, so the host can take the leaf (move it off this tree) and the engine marks
   * the drag `claimed`. Absent → the release cancels (the pane settles home) even when hover is set. Return `false`
   * to decline the claim.
   */
  onExternalDrop?: TilingOnExternalDrop;
  /**
   * Engine-driven alternative to {@link TilingRendererCommonProps.externalDragHover}: the renderer calls this with the
   * pointer position on every processed drag frame (and synchronously at release) and treats the result as the
   * external hover. A non-null `externalDragHover` prop takes precedence. The resolved hover clears when the drag
   * settles.
   */
  resolveExternalDragHover?: TilingExternalDragHoverResolver;
  /**
   * Notified when the hover produced by {@link TilingRendererCommonProps.resolveExternalDragHover} changes identity
   * (`kind` / `targetId` / `workspaceId`) — including `null` when the pointer leaves every target or the drag settles.
   * Not fired for a host-supplied `externalDragHover`.
   */
  onExternalDragHoverChange?: (hover: TilingExternalDragHover | null) => void;
}
