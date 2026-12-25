/**
 * Interaction capabilities as the engine reads them. The composite shapes that hold a tab strip
 * (`TilingInteractionCapabilities`, `TilingPaneSwitchingCapability`, `TilingGroupingCapability`) have a React version
 * of the same name in `react/types/capabilities.ts`, which adds the tab label renderers and documents each option in
 * full. Add an option to both: `react/types/capabilities.ts` fails to compile when their keys differ.
 */
import type { TilingSwipeConfig } from "../swipe-config";
import type {
  ResolvedTilingDragRecoveryCapability,
  ResolvedTilingDropHitZoneGeometryCapability,
  ResolvedTilingTouchDragCapability,
  TilingDragMode,
  TilingDragRecoveryCapability,
  TilingDropHitZoneGeometryCapability,
  TilingTouchDragCapability,
} from "./drag";
import type { ResolvedTilingKeyBindings, ResolvedTilingKeymap, TilingKeyBindings, TilingKeymap } from "./keymap";
import type {
  ResolvedTilingGroupTabStripOptions,
  ResolvedTilingPaneTabStripOptions,
  TilingGroupTabStripOptions,
  TilingPaneTabStripOptions,
} from "./tabs";
import type { ResolvedTilingWorkspacesCapability, TilingWorkspacesCapability } from "./workspace";

/**
 * Resize capability across the two divider orientations.
 *
 * RESIZE AXIS CONVENTION (read carefully — the divider orientation and the
 * resize axis are deliberately the opposite words):
 *
 * - A **vertical divider** sits between **side-by-side** panes. Dragging it
 *   changes their **widths** → this is a **horizontal** resize (x-axis). In the
 *   layout tree this is a split whose `axis` is `"horizontal"` (a `flex-row`
 *   container with a `cursor-col-resize` handle).
 * - A **horizontal divider** sits between **stacked** panes. Dragging it changes
 *   their **heights** → this is a **vertical** resize (y-axis). In the layout
 *   tree this is a split whose `axis` is `"vertical"` (a `flex-col` container
 *   with a `cursor-row-resize` handle).
 *
 * The resize-capability token therefore matches the split `axis` token directly:
 * `"horizontal"` gates width dividers, `"vertical"` gates height dividers.
 *
 * - `"both"` — every divider is resizable (this is the "entire" option). Default.
 * - `"horizontal"` — only width dividers (side-by-side panes) are resizable.
 * - `"vertical"` — only height dividers (stacked panes) are resizable.
 * - `"none"` — no divider is resizable.
 */
export type TilingResizeCapability = "both" | "horizontal" | "vertical" | "none";

/**
 * Maximize (expand-to-viewport) capability. The maximize render-mode is
 * non-destructive — it hides sibling panes and renders the focused pane filling
 * the tiling viewport without mutating the layout tree. The pane is drawn from
 * its own place, so no pane moves on a maximize or a restore.
 */
export interface TilingMaximizeCapability {
  /** Enable the per-pane maximize/restore control + shortcuts. Default `true`. */
  enable?: boolean;
  /**
   * When the maximized leaf belongs to a group, draw the group over the
   * viewport (strip above the maximized member) instead of the leaf alone.
   * Default `true`. The group's `activeMemberId` is overridden at
   * render time to the maximized leaf — the layout tree is not mutated.
   * `grouping.showGroupTabStrip: false` still hides the strip. Set `false`
   * to restore leaf-only maximize (no group chrome).
   */
  keepGroupTabStrip?: boolean;
  /**
   * A double-click or a double tap on a pane's title bar maximizes the pane, and another restores it: it dispatches the
   * same `toggle-maximize` command as the title bar's button and `Alt+Enter`, and nothing where `enable` is `false`. A
   * single click or tap is not delayed: it does what it did, at once. Default `false`.
   */
  titleBarDoubleClick?: boolean;
  /**
   * Per-capability keybinding overrides for `toggleMaximize` / `restore`. These
   * take precedence over the top-level `keymap`, which takes precedence over the
   * documented defaults.
   */
  keymap?: Pick<TilingKeymap, "toggleMaximize" | "restore">;
}

/**
 * Per-pane TITLE-BAR control capability. These controls render directly in each
 * pane's own header (next to maximize), so they target THAT pane (no central
 * target-pane selector). Two independent control groups:
 *
 * - `sizing` — the FLEX / STATIC H / STATIC W / BOTH segmented control. STATIC
 *   actions measure the pane's current rendered bbox and pin the chosen
 *   dimension(s) to that pixel value; FLEX clears the pin.
 * - `acquireSpace` — the four directional (→ ← ↑ ↓) "grow to claim space"
 *   buttons, driven by the `growLeafToward` reducer.
 */
export interface TilingPaneTitleBarControlsCapability {
  /** Render the per-pane FLEX / STATIC H / STATIC W / BOTH sizing control. Default `true`. */
  sizing?: boolean;
  /** Render the per-pane directional (→ ← ↑ ↓) acquire-space controls. Default `true`. */
  acquireSpace?: boolean;
  /**
   * Render the per-pane COLLAPSE-to-titlebar control + enable the
   * `toggle-collapse` / `set-collapsed` commands. Default
   * `false` — collapse is OPT-IN for backward compatibility (an existing
   * consumer's title-bars keep exactly today's control set until it turns this
   * on), mirroring the `paneSwitching.showContentToggle` opt-in exception.
   */
  collapse?: boolean;
}

/** Resolved per-pane title-bar control capability (no optional fields). */
export interface ResolvedTilingPaneTitleBarControlsCapability {
  /** Whether the per-pane FLEX / STATIC H / STATIC W / BOTH sizing control renders. */
  sizing: boolean;
  /** Whether the per-pane directional acquire-space controls render. */
  acquireSpace: boolean;
  /** Whether the per-pane collapse-to-titlebar control + collapse commands are live. */
  collapse: boolean;
}

/** Resolved maximize capability (no optional fields). */
export interface ResolvedTilingMaximizeCapability {
  /** Whether the maximize/restore control + shortcuts are live. */
  enable: boolean;
  /**
   * Whether a maximized group member renders inside its group (strip stays
   * visible) instead of as a bare leaf.
   */
  keepGroupTabStrip: boolean;
  /** Whether a double-click or a double tap on a title bar maximizes and restores its pane. */
  titleBarDoubleClick: boolean;
}

/** Opening folded panes, the `folds` slot of `interaction`. It matters only while the layout folds (`config.fold`). */
export interface TilingFoldsCapability {
  /**
   * A sideways trackpad / horizontal-wheel swipe opens a folded pane, as a finger's does: the nearest thing that way
   * takes it, so with `workspaces.switch.wheelSwipe` the same swipe past the last fold changes workspace. It follows
   * `interaction.swipe`, the `modifier` included. While it is on and the layout folds, the renderer root carries
   * `overscroll-behavior-x: contain`. Default `false`.
   */
  wheelSwipe?: boolean;
}

/** Resolved {@link TilingFoldsCapability}. */
export interface ResolvedTilingFoldsCapability {
  /** A trackpad swipe opens a folded pane. */
  wheelSwipe: boolean;
}

/** Pane switching: the top-level tab strip, the switcher overlay, multi-selection and the cycle / jump keys. */
export interface TilingPaneSwitchingCapability {
  /** Pane switching is live. Default `true`. */
  enable?: boolean;
  /** The top-level tab strip: always (`true`, the default), never, or only while a pane is maximized. */
  showTabStrip?: boolean | "maximized";
  /** The strip's show-content checkbox. Default `false`. */
  showContentToggle?: boolean;
  /** The switcher overlay while cycling with a held modifier. Default `true`. */
  showSwitcherOverlay?: boolean;
  /** A double-click on a tab maximizes and restores its pane. Default `true`. */
  tabDoubleClickMaximize?: boolean;
  /** Alt/Opt+click multi-selection. Default `true`. */
  multiSelectGrouping?: boolean;
  /** The top-level tab strip's look. */
  tabStrip?: TilingPaneTabStripOptions;
  /** Key overrides; they win over the top-level `keymap`. */
  keymap?: Pick<TilingKeymap, "previousPane" | "nextPane" | "jumpToPane">;
}

/** Resolved {@link TilingPaneSwitchingCapability}. */
export interface ResolvedTilingPaneSwitchingCapability {
  /** Pane switching is live. Default `true`. */
  enable: boolean;
  /** The top-level tab strip: always (`true`, the default), never, or only while a pane is maximized. */
  showTabStrip: boolean | "maximized";
  /** The strip's show-content checkbox. Default `false`. */
  showContentToggle: boolean;
  /** The switcher overlay while cycling with a held modifier. Default `true`. */
  showSwitcherOverlay: boolean;
  /** A double-click on a tab maximizes and restores its pane. Default `true`. */
  tabDoubleClickMaximize: boolean;
  /** Alt/Opt+click multi-selection. Default `true`. */
  multiSelectGrouping: boolean;
  /** The top-level tab strip's look. */
  tabStrip: ResolvedTilingPaneTabStripOptions;
}

/** Tab groups. A bare boolean in the `grouping` slot is shorthand for `{ enable }`. */
export interface TilingGroupingCapability {
  /** Forming and breaking groups. Default `true`. */
  enable?: boolean;
  /** The per-group tab strip renders. Default `true`. */
  showGroupTabStrip?: boolean;
  /** A drop may form or join a group. Default `true`; ignored (and resolved to `true`) while `enable` is `false`. */
  groupOnDrop?: boolean;
  /** A finger's swipe along a group's strip switches its tabs. Default `false`. */
  swipeTabs?: boolean;
  /** The per-group tab strip's look. */
  groupTabStrip?: TilingGroupTabStripOptions;
}

/** Resolved {@link TilingGroupingCapability}. */
export interface ResolvedTilingGroupingCapability {
  /** Forming and breaking groups. Default `true`. */
  enable: boolean;
  /** The per-group tab strip renders. Default `true`. */
  showGroupTabStrip: boolean;
  /** A drop may form or join a group. Default `true`; ignored (and resolved to `true`) while `enable` is `false`. */
  groupOnDrop: boolean;
  /** A finger's swipe along a group's strip switches its tabs. Default `false`. */
  swipeTabs: boolean;
  /** The strip's look, present even when the strip is hidden. */
  groupTabStrip: ResolvedTilingGroupTabStripOptions;
}

/** What a person may do on the board. An omitted field takes its default (`resolveInteractionCapabilities`). */
export interface TilingInteractionCapabilities {
  /** Which dividers resize. Default `"both"`. */
  resize?: TilingResizeCapability;
  /** Dividers draw a handle. Default `true`. */
  resizeHandlesVisible?: boolean;
  /** Panes can be dragged to another place. Default `true`. */
  rearrange?: boolean;
  /** How a drag shows its result. Default `"live"`. */
  dragMode?: TilingDragMode;
  /** A live drag draws its own cursor. Default `true`. */
  customCursor?: boolean;
  /** Panes take focus. Default `true`. */
  focus?: boolean;
  /** Master / stack commands and keys. Default `true`. */
  masterLayout?: boolean;
  /** Touch pickup. */
  touchDrag?: TilingTouchDragCapability;
  /** The drag's idle watchdog. */
  dragRecovery?: TilingDragRecoveryCapability;
  /** Maximize and restore. */
  maximize?: TilingMaximizeCapability;
  /** Tab strip, switcher and multi-selection. */
  paneSwitching?: TilingPaneSwitchingCapability;
  /** The controls in each pane's title bar. */
  paneTitleBarControls?: TilingPaneTitleBarControlsCapability;
  /** The shape of the drop zones. */
  dropHitZoneGeometry?: TilingDropHitZoneGeometryCapability;
  /** Chords for the built-in actions. */
  keymap?: TilingKeymap;
  /** The host's own chord to command bindings. */
  keyBindings?: TilingKeyBindings;
  /** Tab groups; a boolean is `{ enable }`. */
  grouping?: boolean | TilingGroupingCapability;
  /** Workspace navigation; a boolean is `{ enable }`. */
  workspaces?: boolean | TilingWorkspacesCapability;
  /** The numbers of every swipe. */
  swipe?: Partial<TilingSwipeConfig>;
  /** What opens a folded pane beside a tap or a finger's swipe. */
  folds?: TilingFoldsCapability;
}

/** Resolved {@link TilingInteractionCapabilities}: every field set, and it resolves to itself again. */
export interface ResolvedTilingInteractionCapabilities {
  /** Which dividers resize. Default `"both"`. */
  resize: TilingResizeCapability;
  /** Dividers draw a handle. Default `true`. */
  resizeHandlesVisible: boolean;
  /** Panes can be dragged to another place. Default `true`. */
  rearrange: boolean;
  /** How a drag shows its result. Default `"live"`. */
  dragMode: TilingDragMode;
  /** A live drag draws its own cursor. Default `true`. */
  customCursor: boolean;
  /** Panes take focus. Default `true`. */
  focus: boolean;
  /** Master / stack commands and keys. Default `true`. */
  masterLayout: boolean;
  /** Touch pickup. */
  touchDrag: ResolvedTilingTouchDragCapability;
  /** The drag's idle watchdog. */
  dragRecovery: ResolvedTilingDragRecoveryCapability;
  /** Maximize and restore. */
  maximize: ResolvedTilingMaximizeCapability;
  /** Tab strip, switcher and multi-selection. */
  paneSwitching: ResolvedTilingPaneSwitchingCapability;
  /** The controls in each pane's title bar. */
  paneTitleBarControls: ResolvedTilingPaneTitleBarControlsCapability;
  /** The shape of the drop zones. */
  dropHitZoneGeometry: ResolvedTilingDropHitZoneGeometryCapability;
  /** Every chord explicit. */
  keymap: ResolvedTilingKeymap;
  /** The host's bindings, matched before the keymap. */
  keyBindings: ResolvedTilingKeyBindings;
  /** Tab groups. */
  grouping: ResolvedTilingGroupingCapability;
  /** Workspace navigation. */
  workspaces: ResolvedTilingWorkspacesCapability;
  /** The numbers of every swipe. */
  swipe: TilingSwipeConfig;
  /** The resolver always sets it; optional for objects built by hand before the field existed. */
  folds?: ResolvedTilingFoldsCapability;
}
