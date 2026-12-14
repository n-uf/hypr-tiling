import type * as React from "react";
import type { SplitSide } from "@n-uf/placement/tiling";
// Type-only edge (erased at build): `TilingTheme` is the react-layer theme
// contract surfaced on `TilingRendererProps.theme`. No runtime engine→react
// coupling (see check-guardrails.mjs rule 1).
import type { TilingTheme } from "../react/theme";
import type {
  TilingWorkspace,
  TilingWorkspaceSet,
  TilingWorkspaceSetIssue,
} from "./workspace-set";
import type { TilingPaneControlsAvailability } from "./pane-controls";
import type { TilingSwipeConfig } from "./swipe-config";
import type { ResolvedTilingSwipeCues, TilingSwipeCues, TilingSwipeEndLabels } from "./swipe-cues";
import type {
  TilingSpringLoadCapability,
  TilingSpringLoadConfig,
} from "./workspace-spring-load";
import type { TilingWorkspaceTransitionMode } from "./workspace-transition";

/**
 * Orientation of a binary split. `"horizontal"` places its two children
 * side-by-side (a `flex-row`, resized by a width divider); `"vertical"` stacks
 * them (a `flex-col`, resized by a height divider).
 */
export type TilingSplitAxis = "horizontal" | "vertical";

/**
 * Arrangement of a split subtree's slots:
 *
 * - `"dwindle"` — the default recursive binary-split layout: each split
 *   distributes its two children along its `axis` by `ratio` (the original and
 *   only Phase-1/2 algorithm).
 * - `"master"` — a master-area + stack layout (the Hyprland `master` analog).
 *   The split's descendant slots (leaves / groups, flattened in reading order)
 *   are laid out as `masterCount` master tiles in a master area plus the
 *   remaining tiles in a stack; the split's `ratio` is reused as the master-area
 *   fraction and `masterOrientation` places the master area. The binary
 *   structure beneath a master split is flattened (ignored for geometry); it
 *   still defines slot membership + order + identity, and the reducers still
 *   operate on it.
 */
export type TilingLayoutMode = "dwindle" | "master";

/**
 * Where the master area sits in `layoutMode: "master"`. `left`/`right` divide
 * the container along WIDTH (master area a column, members stacked vertically);
 * `top`/`bottom` divide along HEIGHT (master area a row, members stacked
 * horizontally). The complement holds the stack.
 */
export type TilingMasterOrientation = "left" | "right" | "top" | "bottom";

/** The two layout dimensions a pane can be sized along, independent of split axis. */
export type TilingDimension = "width" | "height";

/**
 * Per-dimension sizing mode for a node placed inside a split.
 *
 * - `"flexible"` — the node shares space by ratio along the split axis and
 *   stretches/reflows along the cross axis (the default for every dimension).
 * - `"static"` — the node is sized to its INTRINSIC/CONTENT extent along that
 *   dimension; it is excluded from ratio distribution and resize dividers when
 *   the static dimension runs ALONG the parent split axis, and simply
 *   content-sizes (no stretch) when the static dimension is the CROSS axis.
 */
export type TilingPaneSizingMode = "static" | "flexible";

/**
 * Per-dimension sizing declaration for a node. Each dimension is independent:
 * a pane can be static in `height`, in `width`, or in both. An undefined
 * dimension defaults to `"flexible"`.
 *
 * The object shape is chosen over an axis list (e.g. `staticAxes: ("width" |
 * "height")[]`) because it is explicit per-dimension, self-documenting at the
 * call site (`sizing: { height: "static" }`), and lets a dimension be stated
 * `"flexible"` explicitly rather than only inferred from absence.
 */
export interface TilingPaneSizing {
  /** Sizing mode for the WIDTH dimension. Undefined → `"flexible"`. */
  width?: TilingPaneSizingMode;
  /** Sizing mode for the HEIGHT dimension. Undefined → `"flexible"`. */
  height?: TilingPaneSizingMode;
  /**
   * Pinned WIDTH in CSS px, captured from the pane's measured bounding box at the
   * moment the user freezes the pane via the title-bar STATIC W / BOTH control.
   * Only meaningful when `width === "static"`. When present, the pane is drawn
   * at this pixel extent (a measured bbox FREEZE) as far as its box allows: along
   * a split it gives way only as far as its neighbour needs and comes back when
   * the box grows; across a split it is drawn no wider than the split's box. A
   * collapsed pane's pin (its title bar) is kept exactly. Undefined → no usable
   * pin: the split lays the pane out by its ratio.
   */
  widthPx?: number;
  /**
   * Pinned HEIGHT in CSS px, captured from the pane's measured bounding box at the
   * moment the user freezes the pane via the title-bar STATIC H / BOTH control.
   * Only meaningful when `height === "static"`. See `widthPx`.
   */
  heightPx?: number;
}

/**
 * The four title-bar sizing actions a pane offers for ITSELF (no target-pane
 * indirection — the pane the control lives in is the target):
 *
 * - `"flexible"` — clear any pinned dimension and return the pane to ratio
 *   distribution (FLEX).
 * - `"static-height"` — freeze the pane's height to its measured bbox px.
 * - `"static-width"` — freeze the pane's width to its measured bbox px.
 * - `"static-both"` — freeze both dimensions to the measured bbox.
 */
export type TilingTitleBarSizingMode = "flexible" | "static-height" | "static-width" | "static-both";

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
 * Drag-to-rearrange feedback mode — how a pending move is shown WHILE dragging,
 * before it is committed on drop.
 *
 * - `"preview"` — non-committing preview. The pending result is shown via the
 *   translucent PROJECTED landing overlays (S' / T' / successor) painted over
 *   the unchanged layout; the layout tree is NOT mutated until drop.
 * - `"live"` (default) — Hyprland-faithful drag. Past the pickup threshold the
 *   REAL pane is lifted out of the layout and held 1:1 under the pointer; the
 *   drop preview ({@link TilingRendererCommonProps.dragPreview}) shows where it
 *   will land.
 *
 * Either way the drop is committed exactly ONCE on release, against the
 * original layout: the tree `@n-uf/placement`'s tiling drag gives for the held
 * place (`after(place)`), the same tree the overlays or the preview drew. A
 * refused place commits nothing. The prop tree is never mutated pre-commit, so
 * cancel / Escape / a release over the pane's own place restores the layout
 * exactly.
 *
 * NOTE on vocabulary: "projected" names the RENDERING TECHNIQUE for the preview
 * overlays (projected geometry, S' / T' / successor). "preview" vs "live" is the
 * interaction MODE. The mode is never called "projected".
 */
export type TilingDragMode = "preview" | "live";

/**
 * Touch-drag hardening configuration. The drag FSM runs on Pointer Events, so it
 * already covers touch uniformly with mouse/pen — this capability tunes the
 * touch-only choreography that must differ from mouse:
 *
 * - `enable` — when `false`, a touch press on the drag handle never starts a
 *   drag (touch is reserved for tap/scroll); mouse/pen drag is unaffected.
 *   Default `true`.
 * - `longPressMs` — how long a finger must be held before the press becomes a
 *   drag pickup (the tap/scroll-vs-drag disambiguator). A pre-long-press
 *   scroll-axis flick releases to the page; mouse/pen skip this delay entirely.
 *   While the layout folds the hold is the only touch pickup: any travel before
 *   it is the fold swipe's. Default `220`.
 */
export interface TilingTouchDragCapability {
  /**
   * Allow touch pointers to start a drag. Default `true`. With `false` no touch picks a pane up; while the layout folds
   * the title bar is then free for swipes and scrolling, and where nothing folds it still takes no scroll.
   */
  enable?: boolean;
  /** Long-press delay (ms) before a held touch becomes a drag. Default `220`. */
  longPressMs?: number;
}

/** Fully-resolved touch-drag configuration (no optional fields). */
export interface ResolvedTilingTouchDragCapability {
  /** Resolved touch-drag enable flag. */
  enable: boolean;
  /** Resolved long-press delay (ms) before a held touch becomes a drag. */
  longPressMs: number;
}

/**
 * Drag self-healing recovery configuration. Hardens the live drag (not the
 * FSM, which is already un-wedgeable) against frame starvation —
 * background-tab `requestAnimationFrame` suspension, CPU throttling, long
 * tasks, dropped/late pointer events. The recovery primitives live in
 * `drag-recovery.ts`; this is their typed knob surface. Only meaningful in
 * `dragMode: "live"`.
 *
 * - `enable` — master gate for the recovery layer (idle watchdog +
 *   idempotent style teardown). Default `true`.
 * - `maxDraggingIdleMs` — the drag idle-watchdog deadline: `armed` / `dragging`
 *   with no `POINTER_MOVE` / `TARGET_RESOLVED` progress for longer than this
 *   (measured MONOTONICALLY, so throttle-robust) is checked. A drag whose root
 *   no longer holds pointer capture (its release was lost) is reconciled to
 *   `idle` via the existing `POINTER_CANCEL` edge, unless a drop is seated or
 *   latched. A drag whose root still holds capture is live (the button is
 *   down) and is never ended by the deadline, however long it is held still;
 *   the cost: a terminal event lost while capture is still held waits for the
 *   next pointer input or Escape. Default `5100` ms.
 */
export interface TilingDragRecoveryCapability {
  /** Enable the self-healing recovery layer. Default `true`. */
  enable?: boolean;
  /** Idle-watchdog deadline (ms): it ends only a drag whose root no longer holds the pointer. Default `5100`. */
  maxDraggingIdleMs?: number;
}

/** Fully-resolved drag-recovery configuration (no optional fields). */
export interface ResolvedTilingDragRecoveryCapability {
  /** Resolved self-healing recovery enable flag. */
  enable: boolean;
  /** Resolved idle-watchdog deadline (ms). */
  maxDraggingIdleMs: number;
}

/**
 * A single keyboard chord: a PHYSICAL `KeyboardEvent.code` value plus the
 * modifier state required to match it. Absent modifiers resolve to `false` (the
 * modifier must NOT be held) — a chord fully specifies its modifier requirements.
 *
 * The chord matches on `event.code` (the physical key, e.g. `"Enter"`,
 * `"Escape"`, `"BracketLeft"`, `"BracketRight"`), NOT `event.key` (the produced
 * character). This is mandatory on macOS, where holding Option(Alt) rewrites
 * `event.key` into dead-key glyphs (Option+`]` → `"‘"`, Option+digits → special
 * glyphs), so a `event.key`-based comparison never matches. `event.code` is
 * stable across keyboard layouts and modifier state.
 */
export interface TilingKeyChord {
  /** Matches `KeyboardEvent.code` (e.g. `"Enter"`, `"Escape"`, `"BracketLeft"`, `"BracketRight"`, `"Digit1"`). */
  code: string;
  /** Require the Alt key. Default `false`. */
  alt?: boolean;
  /** Require the Ctrl key. Default `false`. */
  ctrl?: boolean;
  /** Require the Meta (Cmd / Win) key. Default `false`. */
  meta?: boolean;
  /** Require the Shift key. Default `false`. */
  shift?: boolean;
}

/**
 * Modifier requirements for the jump-to-pane digit family (`Alt+1`..`Alt+9`).
 * The `1`..`9` digit is implied (matched against the physical `Digit1`..`Digit9`
 * codes); only the modifier state is configurable.
 */
export interface TilingKeyChordModifiers {
  /** Require the Alt key. Default `false`. */
  alt?: boolean;
  /** Require the Ctrl key. Default `false`. */
  ctrl?: boolean;
  /** Require the Meta (Cmd / Win) key. Default `false`. */
  meta?: boolean;
  /** Require the Shift key. Default `false`. */
  shift?: boolean;
}

/**
 * Public, reactive keymap. Every field is optional; an `undefined` field
 * resolves to its documented default via `resolveKeymap`. Action-level merge:
 * supplying one binding leaves the others at their defaults.
 */
export interface TilingKeymap {
  /** Toggle maximize on the focused pane. Default `Alt+Enter` (code `Enter`). */
  toggleMaximize?: TilingKeyChord;
  /** Restore from maximize. Default `Escape`. */
  restore?: TilingKeyChord;
  /** Cycle to the previous pane. Default `Alt+[`. */
  previousPane?: TilingKeyChord;
  /** Cycle to the next pane. Default `Alt+]`. */
  nextPane?: TilingKeyChord;
  /** Modifier set for the `Alt+1`..`Alt+9` jump family. Default `Alt`. */
  jumpToPane?: TilingKeyChordModifiers;
  /** Move focus to the geometric neighbor on the LEFT. Default bare `ArrowLeft`. */
  focusLeft?: TilingKeyChord;
  /** Move focus to the geometric neighbor on the RIGHT. Default bare `ArrowRight`. */
  focusRight?: TilingKeyChord;
  /** Move focus to the geometric neighbor ABOVE. Default bare `ArrowUp`. */
  focusUp?: TilingKeyChord;
  /** Move focus to the geometric neighbor BELOW. Default bare `ArrowDown`. */
  focusDown?: TilingKeyChord;
  /**
   * Enter keyboard MOVE MODE on the focused pane (the keyboard analog of a drag
   * pickup). Default `Alt+M` (code `KeyM`). While in move mode the focus arrows
   * pick a destination, `Enter` commits the relocation (`insertLeafAdjacent`),
   * and `Escape` cancels. Only meaningful when `rearrange` is enabled.
   */
  enterMoveMode?: TilingKeyChord;
  /**
   * Toggle focus between the current pane and the most-recently-focused other
   * pane (the MRU "focus current-or-last" toggle; Hyprland `focuscurrentorlast`
   * analog). Default `Alt+\`` (code `Backquote`). Only meaningful when `focus`
   * is enabled.
   */
  focusCurrentOrLast?: TilingKeyChord;
  /**
   * Toggle the focused subtree's layout mode dwindle ⇄ master (the Hyprland
   * layout-toggle analog). Default `Alt+L` (code `KeyL`). Only meaningful when
   * `masterLayout` is enabled.
   */
  cycleLayoutMode?: TilingKeyChord;
  /**
   * Cycle the master-area orientation left → top → right → bottom → left.
   * Default `Alt+Shift+O` (code `KeyO` + Shift). Bare `Alt+O` is avoided
   * because Chrome/Edge on Windows/Linux reserve it for the browser menu.
   * Switches to master layout mode automatically when invoked from dwindle.
   */
  cycleMasterOrientation?: TilingKeyChord;
  /** Add one tile to the master area (`+1` master count). Default `Alt+=` (code `Equal`). */
  incrementMasterCount?: TilingKeyChord;
  /** Remove one tile from the master area (`-1` master count). Default `Alt+-` (code `Minus`). */
  decrementMasterCount?: TilingKeyChord;
  /** Grow the master-area fraction (`+0.05` ratio). Default `Alt+.` (code `Period`). */
  incrementMasterRatio?: TilingKeyChord;
  /** Shrink the master-area fraction (`-0.05` ratio). Default `Alt+,` (code `Comma`). */
  decrementMasterRatio?: TilingKeyChord;
  /**
   * Toggle grouping for the focused pane: group it with its reading-order
   * neighbor, or ungroup it if already grouped (the Hyprland `togglegroup`
   * analog). Default `Alt+G` (code `KeyG`). Only meaningful when `grouping`
   * is enabled.
   */
  toggleGroup?: TilingKeyChord;
  /** Activate the next member tab of the focused group. Default `Alt+K` (code `KeyK`). */
  groupTabNext?: TilingKeyChord;
  /** Activate the previous member tab of the focused group. Default `Alt+J` (code `KeyJ`). */
  groupTabPrevious?: TilingKeyChord;
}

/** Fully-resolved key chord (every modifier explicit). Matches `KeyboardEvent.code`. */
export interface ResolvedTilingKeyChord {
  /** Physical `KeyboardEvent.code` this chord matches. */
  code: string;
  /** Whether the Alt key must be held. */
  alt: boolean;
  /** Whether the Ctrl key must be held. */
  ctrl: boolean;
  /** Whether the Meta (Cmd / Win) key must be held. */
  meta: boolean;
  /** Whether the Shift key must be held. */
  shift: boolean;
}

/** Fully-resolved jump-to-pane modifier set. */
export interface ResolvedTilingKeyChordModifiers {
  /** Whether the Alt key must be held. */
  alt: boolean;
  /** Whether the Ctrl key must be held. */
  ctrl: boolean;
  /** Whether the Meta (Cmd / Win) key must be held. */
  meta: boolean;
  /** Whether the Shift key must be held. */
  shift: boolean;
}

/** Fully-resolved keymap (no optional fields). */
export interface ResolvedTilingKeymap {
  /** Resolved chord to toggle maximize on the focused pane. */
  toggleMaximize: ResolvedTilingKeyChord;
  /** Resolved chord to restore from maximize. */
  restore: ResolvedTilingKeyChord;
  /** Resolved chord to cycle to the previous pane. */
  previousPane: ResolvedTilingKeyChord;
  /** Resolved chord to cycle to the next pane. */
  nextPane: ResolvedTilingKeyChord;
  /** Resolved modifier set for the `Alt+1`..`Alt+9` jump family. */
  jumpToPane: ResolvedTilingKeyChordModifiers;
  /** Resolved chord to move focus to the LEFT neighbor. */
  focusLeft: ResolvedTilingKeyChord;
  /** Resolved chord to move focus to the RIGHT neighbor. */
  focusRight: ResolvedTilingKeyChord;
  /** Resolved chord to move focus to the neighbor ABOVE. */
  focusUp: ResolvedTilingKeyChord;
  /** Resolved chord to move focus to the neighbor BELOW. */
  focusDown: ResolvedTilingKeyChord;
  /** Resolved chord to enter keyboard move mode. */
  enterMoveMode: ResolvedTilingKeyChord;
  /** Resolved chord for the MRU focus current-or-last toggle. */
  focusCurrentOrLast: ResolvedTilingKeyChord;
  /** Resolved chord to toggle the focused subtree dwindle ⇄ master. */
  cycleLayoutMode: ResolvedTilingKeyChord;
  /** Resolved chord to cycle the master-area orientation. */
  cycleMasterOrientation: ResolvedTilingKeyChord;
  /** Resolved chord to add one tile to the master area. */
  incrementMasterCount: ResolvedTilingKeyChord;
  /** Resolved chord to remove one tile from the master area. */
  decrementMasterCount: ResolvedTilingKeyChord;
  /** Resolved chord to grow the master-area fraction. */
  incrementMasterRatio: ResolvedTilingKeyChord;
  /** Resolved chord to shrink the master-area fraction. */
  decrementMasterRatio: ResolvedTilingKeyChord;
  /** Resolved chord to group/ungroup the focused pane. */
  toggleGroup: ResolvedTilingKeyChord;
  /** Resolved chord to activate the next member tab of the focused group. */
  groupTabNext: ResolvedTilingKeyChord;
  /** Resolved chord to activate the previous member tab of the focused group. */
  groupTabPrevious: ResolvedTilingKeyChord;
}

/**
 * A keyboard-event shape sufficient for pure keymap matching. Matching keys off
 * the physical `code`; `key` is retained only for form-field / diagnostic use
 * and is NOT consulted by `matchKeyChord` / `matchJumpToPaneNumber`.
 */
export interface TilingKeyboardEventLike {
  /** Physical `KeyboardEvent.code` (the key that matching consults). */
  code: string;
  /** Produced `KeyboardEvent.key` glyph; diagnostic only, never matched. */
  key: string;
  /** Whether the Alt key was held. */
  altKey: boolean;
  /** Whether the Ctrl key was held. */
  ctrlKey: boolean;
  /** Whether the Meta (Cmd / Win) key was held. */
  metaKey: boolean;
  /** Whether the Shift key was held. */
  shiftKey: boolean;
}

/**
 * The subset of modifier flags needed to decide whether a held-modifier switch
 * flow (the macOS Cmd+Tab-style pane switcher) should commit on key release.
 */
export interface TilingKeyboardModifierState {
  /** Whether the Alt key is held. */
  altKey: boolean;
  /** Whether the Ctrl key is held. */
  ctrlKey: boolean;
  /** Whether the Meta (Cmd / Win) key is held. */
  metaKey: boolean;
  /** Whether the Shift key is held. */
  shiftKey: boolean;
}

/** Discriminated logical keyboard actions resolved from a key event. */
export type TilingKeyboardAction =
  | { kind: "toggle-maximize" }
  | { kind: "restore" }
  | { kind: "previous-pane" }
  | { kind: "next-pane" }
  | { kind: "jump-to-pane"; paneNumber: number }
  | { kind: "focus-direction"; direction: TilingFocusDirection }
  | { kind: "focus-current-or-last" }
  | { kind: "enter-move-mode" }
  | { kind: "cycle-layout-mode" }
  | { kind: "cycle-master-orientation" }
  | { kind: "adjust-master-count"; delta: number }
  | { kind: "adjust-master-ratio"; delta: number }
  | { kind: "toggle-group" }
  | { kind: "group-tab-cycle"; direction: TilingPaneCycleDirection };

/** Pane cycle direction for the reading-order ring (next / previous, wraparound). */
export type TilingPaneCycleDirection = "next" | "previous";

/**
 * The public, typed, dispatch-style command set — the public API's imperative
 * entry point (the Hyprland `dispatch` analog). Every internal renderer action is
 * enumerated here so an embedding app can invoke tiler behavior programmatically
 * (via the `TilingCommandHandle`) and so a keyboard binding can target any of
 * them (`TilingKeyBinding`).
 *
 * Context-dependent commands carry an OPTIONAL `leafId`; when omitted the
 * renderer resolves it against the CURRENT focused leaf at dispatch time (the
 * "act on the focused pane" ergonomic). Commands that need explicit operands
 * (swap / insert / split ops) require them.
 *
 * The move commands (`swap-panes`, `insert-adjacent`) and move mode's commit
 * are moves the user makes: each commits the tree a pointer drag of the same
 * pane to the same place commits, and is refused, with no layout change, where
 * that drag is refused (a pane left under `minPaneSizePx`, no room for two
 * panes, a statically sized pane). Move mode moves a pane's whole tab group,
 * as its title bar drags it.
 */
export type TilingCommand =
  | { kind: "focus-pane"; leafId: string }
  | { kind: "focus-direction"; direction: TilingFocusDirection }
  | { kind: "focus-cycle"; direction: TilingPaneCycleDirection }
  | { kind: "focus-jump"; paneNumber: number }
  | { kind: "focus-current-or-last" }
  | { kind: "toggle-maximize"; leafId?: string }
  | { kind: "maximize"; leafId?: string }
  | { kind: "restore" }
  | { kind: "enter-move-mode"; leafId?: string }
  | { kind: "move-aim"; direction: TilingFocusDirection }
  | { kind: "commit-move-mode" }
  | { kind: "cancel-move-mode" }
  | { kind: "swap-panes"; sourceLeafId: string; targetLeafId: string }
  | { kind: "insert-adjacent"; sourceLeafId: string; targetLeafId: string; placement: TilingMovePlacement }
  | { kind: "acquire-space"; leafId?: string; direction: TilingFocusDirection }
  | { kind: "set-sizing"; leafId?: string; mode: TilingTitleBarSizingMode }
  // collapse-to-titlebar. `leafId` omitted → the focused leaf
  // (the "act on the focused pane" ergonomic). `toggle-collapse` flips the
  // leaf's collapsed state; `set-collapsed` sets it explicitly (idempotent).
  | { kind: "toggle-collapse"; leafId?: string }
  | { kind: "set-collapsed"; leafId?: string; collapsed: boolean }
  | { kind: "set-split-ratio"; splitId: string; ratio: number }
  | { kind: "toggle-split-axis"; splitId: string }
  // layout-mode (master/stack). `splitId` omitted → the ROOT split (the
  // "act on the workspace" ergonomic). A no-op when the resolved node is a leaf.
  | { kind: "set-layout-mode"; splitId?: string; mode: TilingLayoutMode }
  | { kind: "cycle-layout-mode"; splitId?: string }
  | { kind: "set-master-count"; splitId?: string; count: number }
  | { kind: "adjust-master-count"; splitId?: string; delta: number }
  | { kind: "set-master-orientation"; splitId?: string; orientation: TilingMasterOrientation }
  | { kind: "cycle-master-orientation"; splitId?: string }
  | { kind: "adjust-master-ratio"; splitId?: string; delta: number }
  // grouping / tabbed-stacking.
  // `hostLeafId` (the clicked pane for the header Group button, or the resolved
  // host for Alt+G) is the slot the merged flat group occupies and the active
  // tab; omitted → the first resolvable id in `leafIds`.
  | { kind: "group-leaves"; leafIds: ReadonlyArray<string>; hostLeafId?: string }
  // The multi-selection's own command: decides by what is selected (see
  // `MultiSelectionAction`). `host` is read only when loose panes form a new
  // group: that pane if it is selected, else the focused pane if it is
  // selected, else the first selected. The selection is cleared only when the
  // layout changed.
  | { kind: "group-multi-selection"; host?: string }
  // Empty the multi-selection. Changes no layout and adds no undo step. A
  // no-op when the set is empty or multi-selection is off. Escape and the
  // `onClearMultiSelection` render arg dispatch it.
  | { kind: "clear-multi-selection" }
  // toggle: if the focused leaf is in a group → ungroup it; else group the
  // focused leaf with its reading-order neighbor. `leafId` omitted → focused.
  | { kind: "toggle-group"; leafId?: string }
  | { kind: "ungroup"; groupId?: string }
  | { kind: "add-to-group"; groupId: string; sourceLeafId: string }
  | { kind: "remove-from-group"; groupId: string; memberId: string }
  | { kind: "group-tab-cycle"; groupId?: string; direction: TilingPaneCycleDirection }
  | { kind: "group-tab-jump"; groupId?: string; memberNumber: number }
  // Workspace-set navigation (H8). Gated by `TilingCommandGates.workspacesEnabled`
  // — false in single-layout mode so a dispatch is a no-op there.
  | { kind: "switch-workspace"; workspaceId: string }
  /**
   * Switch to the 1-based n-th workspace in tab order (`Alt+1` → `index: 1`).
   * Bindable without a set at key-binding construction time; the wrapper
   * resolves `index` against the live `workspaces` array at dispatch.
   */
  | { kind: "switch-workspace"; index: number }
  | { kind: "cycle-workspace"; direction: TilingPaneCycleDirection }
  | {
      kind: "move-leaf-to-workspace";
      leafId?: string;
      workspaceId: string;
      placement?: TilingWorkspacePlacement;
      follow?: boolean;
    }
  /**
   * Move the focused (or explicit) leaf to the previous / next workspace in
   * tab order. Neighbour is resolved at dispatch so the binding stays valid
   * after `activeId` changes (unlike a bind-time `workspaceId`).
   */
  | {
      kind: "move-leaf-to-workspace";
      leafId?: string;
      direction: TilingPaneCycleDirection;
      placement?: TilingWorkspacePlacement;
      follow?: boolean;
    }
  | { kind: "reveal-tile"; tileId: string }
  /**
   * Replace one workspace's `layout` (and `name`) from
   * {@link TilingRendererWorkspaceSetProps.workspaceDefaults}. `workspaceId`
   * omitted → the active workspace. `activeId` is unchanged (no switch
   * transition). No-op without `workspaceDefaults`. Host opt-in — no default
   * key binding.
   */
  | { kind: "reset-workspace"; workspaceId?: string }
  /**
   * Replace the whole set from
   * {@link TilingRendererWorkspaceSetProps.workspaceDefaults}, keeping the
   * current `activeId` when that id exists in the seed. No-op without
   * `workspaceDefaults`. Host opt-in — no default key binding.
   */
  | { kind: "reset-workspaces" };

/**
 * How a workspace switch was initiated through the renderer. `"swipe"` is a
 * trackpad / touch swipe (`interaction.workspaces.switch`). `"spring-load"` is
 * the spring-loaded tab drop (`interaction.workspaces.springLoad`): the dwell
 * elapsed, the dragged leaf moved into the hovered workspace and the set
 * switched there. `"tab-drop"` is a plain (non-spring-loaded) drag release
 * on a workspace tab with `interaction.workspaces.followMovedLeaf: true`: the
 * leaf moved and the set switched in the same `onWorkspacesChange`. `"tab"`
 * is reserved for a host tab strip that routes through the same dispatch
 * path.
 */
export type TilingWorkspaceSwitchVia =
  | "tab"
  | "tab-drop"
  | "key"
  | "command"
  | "swipe"
  | "spring-load"
  | "reveal";

/**
 * Why the renderer calls `onFocusedLeafChange` or `onMaximizedLeafChange`.
 * Each call names the value the renderer would now draw; this says what
 * brought it about, so a host can tell a user's action from the renderer's
 * own request.
 *
 * - `"input"`: a press, a key or a command (the user's action, or a
 *   `dispatch`).
 * - `"stale"`: the held value can no longer be drawn (its pane left the
 *   layout); the value is the replacement. For focus it also covers an
 *   uncontrolled renderer that holds no pane yet: at mount it reports the
 *   first pane, with this reason. A controlled `focusedLeafId={null}` is a
 *   value, never stale: it is not reported. A maximize has no mount report.
 * - `"switch"`: a workspace switch (set mode); the value is what the
 *   workspace switched to comes back with.
 */
export type TilingControlledChangeReason = "input" | "stale" | "switch";

/** Semantic event beside `onWorkspacesChange` when `activeId` changes. */
export interface TilingWorkspaceSwitchEvent {
  /** Workspace id that was active before the switch. */
  from: string;
  /** Workspace id that is active after the switch. */
  to: string;
  /** Which renderer surface initiated the switch. */
  via: TilingWorkspaceSwitchVia;
}

/**
 * The imperative handle exposed via `ref` on `TilingRenderer`. A consumer
 * holds the ref and drives the tiler programmatically: `dispatch` routes a
 * command through the SAME router the keyboard layer uses, and `canRun` asks
 * that router first, so a command bar shows only what would do something.
 *
 * Commands in one handler build on each other: each reads the layout, focus,
 * maximize and workspace set the commands before it asked for, whether or not
 * the host has answered, until the renderer's next commit or the end of the
 * synchronous run. So `focus-pane B` then `toggle-maximize` maximizes B, two
 * split edits keep both, and after `switch-workspace` the next command acts on
 * the workspace switched to, which arrives with the focus and maximize it was
 * left with (reported at the switch, reason `"switch"`). A command after an
 * `await`, or in a later event, reads the state the renderer last committed. A
 * host that refuses a change may see it again in a later report of the same
 * handler; a host that dispatches from inside a report builds on that report.
 * The reports do not wait for the host's answer: a host that refuses or
 * ignores a command's switch still gets the arrival's focus and maximize, then
 * a `"stale"` focus if the workspace it stayed on does not hold that focus. The
 * commit knows a command's set by identity: a host that applies a copy of it
 * is told the arrival, and a `"stale"` value it ignored, again at the commit.
 * A pane dropped on a workspace tab, or carried there by a spring-loaded tab,
 * takes part the same way: a command later in that handler, or one dispatched
 * from `onMoveLeaf`, builds on the moved set and the arrival, which is
 * reported at the drop.
 * Not chained: what a command reads from the drawn page (document focus,
 * measured sizes) stays the committed one, so after a switch in the handler a
 * command that measures the new workspace, or moves document focus into it,
 * reads the workspace still drawn; after a switch to an empty workspace, only
 * workspace commands run until the commit.
 *
 * @example
 * ```tsx
 * // With React in scope.
 * import type { TilingCommand, TilingCommandHandle } from "@n-uf/hypr-tiling";
 *
 * function CommandButton(props: {
 *   handle: React.RefObject<TilingCommandHandle | null>;
 *   command: TilingCommand;
 *   label: string;
 * }) {
 *   // Re-read the answers whenever the renderer says they may have changed.
 *   React.useSyncExternalStore(
 *     (onChange) => props.handle.current?.subscribe(onChange) ?? (() => undefined),
 *     () => props.handle.current?.version() ?? -1,
 *     () => -1,
 *   );
 *   const canRun = props.handle.current?.canRun(props.command) ?? false;
 *   return (
 *     <button disabled={!canRun} onClick={() => props.handle.current?.dispatch(props.command)}>
 *       {props.label}
 *     </button>
 *   );
 * }
 * ```
 */
export interface TilingCommandHandle {
  /**
   * Route a {@link TilingCommand} through the renderer's command router. A
   * command that would change nothing (its capability is off, the layout is
   * folded for a move, no neighbour, nothing maximized, an unknown id) does
   * nothing and reports nothing, except an expand with no room for its pane:
   * that changes nothing and reports it through `onPaneShort`.
   */
  dispatch: (command: TilingCommand) => void;
  /**
   * Whether `command` would change anything now: `true` exactly when
   * `dispatch(command)` would change the layout, the focused or maximized
   * pane, keyboard move mode, the pane holding document focus, the workspace
   * set or the multi-selection. It asks the same router `dispatch` runs, with the state of
   * the renderer's last commit and, inside a handler, what the commands before
   * it asked for. It is `false` for an expand with no room for its pane, and
   * `dispatch` of that expand still reports it through `onPaneShort`. A key
   * bound to that expand is not consumed: the renderer reports it and leaves
   * the key to the browser.
   */
  canRun: (command: TilingCommand) => boolean;
  /**
   * Listen for commits that change what the handle reads: the answers of
   * `canRun` and `multiSelection()`. Called once for each commit that changes
   * any of these, before paint:
   * - the layout (by identity: a new but equal layout object, in a single
   *   layout or in a set whose layouts were cloned, is told once);
   * - focus, the drawn maximize, a fold, keyboard move mode;
   * - the multi-selection or its action;
   * - the capabilities, the `config`, the tiles the layout is expected to
   *   seat and their active-layout `minBBoxPx` / `maxBBoxPx`, the workspace
   *   set and its seed (by value: a new but equal one is no change);
   * - the tiling viewport's size, in whole pixels (by value), its first
   *   measure included.
   * Never once per frame of a pane drag: what moves with the pointer while a
   * pane is held (the held pane, the preview, the place under the pointer)
   * is not read by the handle, and a drop is told by the commit of its layout.
   * A divider drag changes the layout on each frame, and a container resize
   * changes the viewport's size on each frame it moves; each such commit is
   * told once. Inside the call, every read answers for that commit. `canRun`
   * also reads document focus and, for the static sizing modes of
   * `set-sizing`, the pane's measured size; a change to either is not told.
   * Returns the unsubscribe.
   */
  subscribe: (listener: () => void) => () => void;
  /**
   * A number that changes exactly when `subscribe` listeners are told, by one
   * each time. The snapshot for
   * `React.useSyncExternalStore(handle.subscribe, handle.version)`.
   */
  version: () => number;
  /**
   * The multi-selection as a control outside the panes reads it: its entries
   * (loose panes and whole groups, in selection order; never a group's
   * members) and the action `group-multi-selection` would take
   * ({@link MultiSelectionAction}, `null` with fewer than two entries or with
   * multi-selection off). It returns the same object until the set or the
   * action changes. A change to the set tells `subscribe` once and changes
   * `version`; it changes no layout. The multi-selection is not part of the
   * saved layout and adds no undo step.
   */
  multiSelection: () => TilingMultiSelection;
}

/**
 * One entry of the multi-selection: a loose pane (`kind: "pane"`, its leaf
 * id) or a whole group (`kind: "group"`, its group id). A member of a group is
 * never an entry; selecting it selects its group.
 */
export interface TilingMultiSelectionEntry {
  /** A loose pane or a whole group. */
  readonly kind: "pane" | "group";
  /** The pane's leaf id, or the group's id. */
  readonly id: string;
}

/**
 * What `group-multi-selection` does with the multi-selection now:
 *
 * - `{ kind: "group" }`: two or more loose panes, no group: they become one new
 *   group (the command's `host` slot, else the focused pane's if it is
 *   selected, else the first selected pane's), as `group-leaves` makes it;
 * - `{ kind: "add-to-group" }`: exactly one group plus one or more loose panes:
 *   the panes become tabs of that group, appended in selection order; the
 *   group's active tab stays, and focus on a pane that became a hidden tab
 *   moves to it; while a pane is maximized, focus stays on the maximized pane;
 * - `{ kind: "unavailable"; reason: "several-groups" }`: two or more groups are
 *   selected. Groups never merge: nothing changes and the set is kept. The
 *   reason is a code; the host writes the words.
 *
 * `null` (where this type is used) means no action: fewer than two entries, or
 * multi-selection is off. `"group"` and `"add-to-group"` are exactly the values
 * for which the command changes the layout.
 */
export type MultiSelectionAction =
  | { readonly kind: "group" }
  | { readonly kind: "add-to-group" }
  | { readonly kind: "unavailable"; readonly reason: "several-groups" };

/** The multi-selection read outside a pane: `TilingCommandHandle.multiSelection()`. */
export interface TilingMultiSelection {
  /** The entries in selection order. */
  readonly entries: ReadonlyArray<TilingMultiSelectionEntry>;
  /** What `group-multi-selection` would do now, or `null` for nothing. */
  readonly action: MultiSelectionAction | null;
}

/**
 * A single keyboard binding: an arbitrary chord mapped to an arbitrary command.
 * The public chord→command registration surface (the Hyprland `bind` analog),
 * distinct from the fixed `TilingKeymap` chord overrides (which only re-chord
 * the built-in action set). The chord matches on `KeyboardEvent.code` exactly
 * like `TilingKeyChord`.
 */
export interface TilingKeyBinding {
  /** The chord that triggers this binding (matched on `KeyboardEvent.code`). */
  chord: TilingKeyChord;
  /** The command dispatched when the chord matches. */
  command: TilingCommand;
}

/**
 * Consumer keyboard-binding registry. `bindings` augment (and, on a chord
 * collision, override) the default keymap bindings; setting `replaceDefaults`
 * suppresses the built-in keymap path entirely so ONLY these bindings are live.
 */
export interface TilingKeyBindings {
  /** Consumer chord→command bindings; augment (or override on collision) the defaults. */
  bindings?: ReadonlyArray<TilingKeyBinding>;
  /** When `true`, the default keymap bindings are NOT consulted. Default `false` (augment). */
  replaceDefaults?: boolean;
}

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
   * single click or tap is not delayed: it does what it did, at once. Default `false`. (From the next release.)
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
 * Tab-like pane-switching capability. Renders a tab strip across the top of the
 * tiling region and binds the cycle / jump shortcuts. When maximized, switching
 * panes also switches which pane is maximized.
 */
export interface TilingPaneSwitchingCapability {
  /** Enable pane switching (tab strip + cycle/jump shortcuts). Default `true`. */
  enable?: boolean;
  /**
   * Render the TOP-LEVEL tab strip (the single strip across the tiling
   * region listing every pane). Default `true`. `true` / `false` behave as
   * always-on / hidden; `"maximized"` renders the strip only while a pane is
   * maximized. The cycle/jump shortcuts work regardless. This flag does NOT
   * govern the per-group tab strip a tabbed-stacking group renders above its
   * active member — that strip is governed by `grouping.showGroupTabStrip`
   * (see {@link TilingGroupingCapability}).
   */
  showTabStrip?: boolean | "maximized";
  /**
   * Built-in top-level pane tab strip. Ignored when `showTabStrip` is
   * `false`. Omitted fields resolve to the defaults in `tabStrip` below
   * (placement `"top"`, group-strip height and theme).
   */
  tabStrip?: TilingPaneTabStripOptions;
  /**
   * Render the tab strip's pane-content visibility checkbox (the "content"
   * toggle that flips the default-tile body between content and empty). Default
   * `true`. Set `false` to suppress the control for embeddings that always paint
   * their own content via a custom `renderTile` (e.g. a docs/SEO surface), where
   * the toggle is inert chrome. Suppressing the toggle hands content ownership to
   * the embedding: pane-content is treated as VISIBLE by default
   * (`isPaneContentVisible` initializes `true`) for every pane, the dragged one
   * included. With no control rendered, the flag cannot be flipped off, so this
   * default holds for the lifetime of the embedding. (The empty place kept for
   * a held pane still renders empty — that is a drag mechanic resolved by
   * `resolvePaneBodyRenderMode`, independent of this flag.)
   */
  showContentToggle?: boolean;
  /**
   * Render the macOS Cmd+Tab-style visual switcher overlay while cycling panes
   * with a held modifier (`Alt+]` / `Alt+[`). Default `true`. When `true`, a
   * cycle press opens a centered overlay listing the numbered panes (slot
   * order, see `readNumberedPaneIds`) and advances the highlight; on modifier
   * release, or a click on a card, it dispatches `focus-jump` with the card's
   * number (focus the pane, and switch the maximized pane when maximized), and
   * `Escape` cancels. A commit to the pane already focused and maximized
   * changes nothing and reports nothing. When
   * `false`, cycle presses activate the next/previous pane immediately (no
   * overlay). The shortcuts work regardless of this flag.
   */
  showSwitcherOverlay?: boolean;
  /**
   * Toggle a pane's maximize/restore state when its TAB in the tab strip is
   * double-clicked. Default `true`. The double-click dispatches the SAME
   * `toggle-maximize` command (targeting the tab's leaf) the `Alt+Enter`
   * keybinding dispatches, so the two converge on one maximize state — a
   * double-click maximizes, a second double-click (or `Alt+Enter`, or `Escape`)
   * restores. A single click on a tab dispatches `focus-jump` with the tab's
   * number, so a click, a click and a double-click while maximized report one
   * focus, one maximize and one restore. Also gated by the
   * `maximize` capability: with `maximize.enable: false` the double-click is a
   * no-op even when this is `true`. Set `false` to opt out (single-click tab
   * activation only).
   */
  tabDoubleClickMaximize?: boolean;
  /**
   * Multi-selection: a set of loose panes and whole groups that
   * `group-multi-selection` groups ({@link MultiSelectionAction}). Default
   * `true`. Alt/Opt+click on a loose pane's header selects or deselects that
   * pane; Alt/Opt+click on a group's built-in tab strip, or on a member's
   * header, selects or deselects the whole group (a member is never selected on
   * its own). A host control in a pane header uses the render args
   * (`isMultiSelected`, `onToggleMultiSelect`, `multiSelectionAction`); a
   * control outside the panes uses `TilingCommandHandle.multiSelection()`. The
   * built-in header and strip draw no selection control. While the set holds
   * any entry, the `toggleGroup` chord (Alt+G) dispatches
   * `group-multi-selection` (with one entry it does nothing); with none it
   * dispatches `toggle-group`. The selection clears on Escape, on a drag
   * pickup, on a plain click that focuses a pane, and when the command changed
   * the layout; an entry that stops being a loose pane or a whole group leaves
   * it. When `false`, or with the `grouping` capability off, the set stays
   * empty and Alt/Opt+click is a plain click.
   */
  multiSelectGrouping?: boolean;
  /**
   * Per-capability keybinding overrides for `previousPane` / `nextPane` /
   * `jumpToPane`. These take precedence over the top-level `keymap`.
   */
  keymap?: Pick<TilingKeymap, "previousPane" | "nextPane" | "jumpToPane">;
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

/** Resolved pane-switching capability (no optional fields). */
export interface ResolvedTilingPaneSwitchingCapability {
  /** Whether pane switching (tab strip + cycle/jump shortcuts) is live. */
  enable: boolean;
  /** Whether the tab strip renders: always, never, or only while maximized. */
  showTabStrip: boolean | "maximized";
  /** Resolved built-in pane tab strip options. */
  tabStrip: ResolvedTilingPaneTabStripOptions;
  /** Whether the tab strip's pane-content visibility checkbox renders. */
  showContentToggle: boolean;
  /** Whether the Cmd+Tab-style switcher overlay renders while cycling. */
  showSwitcherOverlay: boolean;
  /** Whether double-clicking a tab toggles that pane's maximize state. */
  tabDoubleClickMaximize: boolean;
  /** Whether Alt/Opt+click header multi-selection grouping is live. */
  multiSelectGrouping: boolean;
}

/**
 * One entry of the top-level pane tab strip: one per slot (see
 * `readNumberedPaneIds`). A group contributes a single tab, for its shown
 * member: the maximized member when the maximize is in the group, otherwise
 * its shown tab. A click dispatches `focus-jump` with `ordinal`.
 */
export interface TilingPaneTab {
  /** Leaf id of the pane this tab stands for. */
  leafId: string;
  /** Tile id that leaf displays. */
  tileId: string;
  /** Tile title, or the leaf id when the tile has no title. */
  title: string;
  /** Whether this tab's leaf is the focused pane. */
  active: boolean;
  /** Whether this tab's leaf is the maximized pane. */
  maximized: boolean;
  /**
   * The pane number: 1-based position in slot order, the number `Alt+N`,
   * `focus-jump`, the switcher card and `paneOrdinal` use for this pane.
   */
  ordinal: number;
  /** Group id when this tab stands for a group; `null` for a loose leaf. */
  groupId: string | null;
  /** Group member count when grouped; `1` for a loose leaf. */
  memberCount: number;
}

/**
 * Built-in top-level pane tab strip. Shares the group-strip theme vocabulary
 * ({@link TilingGroupTabStripTheme}) and the same `role="tablist"` keyboard
 * model. Omitted fields resolve to placement `"top"`, the group-strip default
 * height, and the pane-strip theme defaults (solid active pill).
 */
export interface TilingPaneTabStripOptions {
  /**
   * `"top"` (default) paints the strip above the tiling viewport.
   * `"bottom"` paints the same strip under the viewport.
   */
  placement?: "top" | "bottom";
  /** Strip height in CSS pixels. Default is the group-strip height (`28`). */
  height?: number;
  /** CSS-value tokens. Omitted tokens keep the pane-strip library default. */
  theme?: TilingGroupTabStripTheme;
  /**
   * Custom tab label. Default is the tile title. The string title is always
   * the tab's `title` attribute (ellipsis tooltip).
   */
  renderTabLabel?: (tab: TilingPaneTab) => React.ReactNode;
}

/** Fully resolved pane tab strip options. `renderTabLabel` stays optional. */
export interface ResolvedTilingPaneTabStripOptions {
  /** `"top"` above the viewport, `"bottom"` under the viewport. */
  placement: "top" | "bottom";
  /** Strip height in CSS pixels. */
  height: number;
  /** Resolved CSS-value tokens (same vocabulary as the group strip). */
  theme: ResolvedTilingGroupTabStripTheme;
  /** Custom tab label, when the host passed one. */
  renderTabLabel?: (tab: TilingPaneTab) => React.ReactNode;
}

/**
 * In-flight state of the macOS Cmd+Tab-style pane switcher. Present only while
 * the operator is mid-cycle (a held-modifier switch flow is open). `null` =
 * not switching.
 *
 * - `selectedLeafId` — the pane the highlight currently rests on; commit
 *   activates it.
 * - `holdModifiers` — the modifier set captured from the chord that opened the
 *   switcher; the switch commits when any of these modifiers is released (so a
 *   custom non-Alt cycle binding still commits on release of its own modifier).
 */
export interface TilingPaneSwitcherState {
  /** The pane the highlight currently rests on; commit activates it. */
  selectedLeafId: string;
  /** Modifier set captured from the opening chord; commit fires on their release. */
  holdModifiers: ResolvedTilingKeyChordModifiers;
}

/**
 * In-flight state of keyboard MOVE MODE — the keyboard analog of a drag pickup,
 * present only while the operator is relocating a pane by keyboard. `null` =
 * not in move mode.
 *
 * - `sourceLeafId` — the pane being moved (the keyboard "drag source").
 * - `targetLeafId` — the destination neighbor chosen by the last focus-arrow
 *   press (`findLeafByDirection` from the source), or `null` before any arrow.
 * - `placement` — which edge of the target the source lands on when committed
 *   (`insertLeafAdjacent`), derived from the arrow direction, or `null` before
 *   any arrow. Commit is a no-op when either is `null`.
 */
export interface TilingMoveModeState {
  /** The pane being moved (the keyboard "drag source"). */
  sourceLeafId: string;
  /** Destination neighbor chosen by the last focus-arrow press, or `null` before any arrow. */
  targetLeafId: string | null;
  /** Edge of the target the source lands on when committed, or `null` before any arrow. */
  placement: TilingMovePlacement | null;
}

/**
 * Adjustable drag-drop HIT-ZONE GEOMETRY. These knobs shape the five-region
 * partition every pane uses to map a cursor position to a drop intent: one
 * central SWAP rectangle plus four directional INSERT trapezoids (top / right /
 * bottom / left) formed by the diagonals from each pane corner to the nearest
 * center-rectangle corner (see `drop-intent-resolver.ts`). The partition tiles
 * the full pane with no gaps; the same geometry drives both resolution and the
 * visual overlay, so the drawn zone is exactly the resolved zone.
 *
 * The model is SYMMETRIC: a single `centerRatio` sizes the center rectangle on
 * BOTH axes, which means the directional edge band depth is fully derived from
 * it as `(1 - centerRatio) / 2` per axis (there is no independent edge-band
 * knob, and no separate horizontal/vertical asymmetry — the diagonal-trapezoid
 * construction uses one ratio). CORNERS are not a distinct zone: a corner
 * resolves to whichever edge trapezoid contains it, with a deterministic
 * tie-break order (top → right → bottom → left) on an exact diagonal.
 *
 * Every field is optional; an `undefined` field resolves to the documented
 * default (which equals today's `TILING_DROP_INTENT_CONFIG`), so omitting this
 * object leaves drop-zone behavior exactly as it was.
 */
export interface TilingDropHitZoneGeometryCapability {
  /**
   * Fraction of each pane axis spanned by the central SWAP rectangle. The
   * directional INSERT edge band depth is the complement, `(1 - centerRatio) /
   * 2`. Clamped to `[0.05, 0.95]` by the resolver. Default `0.34`. Acts as the
   * SYMMETRIC convenience: it sets BOTH axes unless a per-axis override
   * (`centerRatioX` / `centerRatioY`) is supplied for that axis.
   */
  centerRatio?: number;
  /**
   * Per-axis HORIZONTAL (width) swap-zone fraction override. When set, it sizes
   * the center rectangle's X extent independently of `centerRatio`, letting a
   * non-square pane carry an axis-specific swap-zone proportion. Falls back to
   * `centerRatio` then the default `0.34`. Clamped to `[0.05, 0.95]`.
   */
  centerRatioX?: number;
  /**
   * Per-axis VERTICAL (height) swap-zone fraction override. When set, it sizes
   * the center rectangle's Y extent independently of `centerRatio`. Falls back
   * to `centerRatio` then the default `0.34`. Clamped to `[0.05, 0.95]`.
   */
  centerRatioY?: number;
  /**
   * Floor (CSS px) for the center rectangle's extent on each axis, so tiny panes
   * keep a swap zone of at least that size even when `width * centerRatio`
   * would collapse it. It sizes the zone of the pane body only: a group tab
   * strip or a title bar's drop element is a join target that wins over the
   * body, so on a tiny pane the point of the centre such a part covers reads
   * as a join, not a swap, whatever this floor is. Default `24`.
   */
  centerMinPx?: number;
}

/**
 * Fully-resolved drop hit-zone geometry (no optional fields). `centerRatio` is
 * retained as the symmetric/representative value (equals `centerRatioX` when no
 * per-axis override diverges them) for telemetry + the single-knob
 * display; `centerRatioX` / `centerRatioY` are the per-axis values the resolver
 * actually consumes.
 */
export interface ResolvedTilingDropHitZoneGeometryCapability {
  /** Resolved symmetric/representative center swap-zone fraction. */
  centerRatio: number;
  /** Resolved per-axis HORIZONTAL swap-zone fraction the resolver consumes. */
  centerRatioX: number;
  /** Resolved per-axis VERTICAL swap-zone fraction the resolver consumes. */
  centerRatioY: number;
  /** Resolved floor (CSS px) for the center rectangle extent. */
  centerMinPx: number;
}

/**
 * Public, reactive interaction-capability flags for the tiling renderer. All
 * fields are optional; an `undefined` field (or an `undefined` config object)
 * resolves to the all-enabled default via `resolveInteractionCapabilities`.
 */
export interface TilingInteractionCapabilities {
  /** Divider resize capability. Default `"both"` (every divider resizable). */
  resize?: TilingResizeCapability;
  /**
   * Whether split-divider resize handles are visibly rendered. `false` hides
   * handle chrome (separator paint / hover affordance) while preserving the
   * divider hit-target and resize capability gating from `resize`.
   * Default `true` (chrome on when resize is enabled; opt out for gap-only).
   */
  resizeHandlesVisible?: boolean;
  /**
   * Drag-to-rearrange (move / swap / edge-insert) capability. When `false`,
   * panes are not draggable and no drop overlays / hit-zones activate.
   * Default `true`.
   */
  rearrange?: boolean;
  /**
   * Drag-to-rearrange feedback mode: `"preview"` (non-committing projected
   * overlays) vs `"live"` (Hyprland: the real pane lifted and held under the
   * pointer, the others close the gap, commit on release). Default `"live"` (the
   * resolved default in `TILING_INTERACTION_CAPABILITY_DEFAULTS`).
   * Only meaningful when `rearrange` is enabled; live mode is also unreachable
   * for static-pane layouts (drag-rearrange is auto-gated off there).
   */
  dragMode?: TilingDragMode;
  /**
   * Touch-drag hardening (touch enable + long-press disambiguation). Only
   * meaningful when `rearrange` is enabled. Default all-resolved
   * (`enable: true`, `longPressMs: 220`).
   */
  touchDrag?: TilingTouchDragCapability;
  /**
   * Drag self-healing recovery (idle watchdog + idempotent transient-style
   * teardown). Hardens the live drag against frame starvation. Only meaningful
   * in `dragMode: "live"`. Default all-resolved (`enable: true`,
   * `maxDraggingIdleMs: 5100`).
   */
  dragRecovery?: TilingDragRecoveryCapability;
  /**
   * Custom-rendered drag cursor (interaction tier "c"). When `true` (default),
   * an active live drag hides the OS cursor (`cursor: none` on the tiling root)
   * and renders a transform-pinned cursor element that follows the pointer and
   * reflects the drag FSM + drop validity (neutral grab / directional arrow /
   * swap / blocked). When `false`, the native OS cursor is used during drag.
   * Only meaningful in `dragMode: "live"`.
   */
  customCursor?: boolean;
  /** Pane focus selection. When `false`, focus selection is suppressed. Default `true`. */
  focus?: boolean;
  /** Maximize-to-viewport capability. Default all-enabled. */
  maximize?: TilingMaximizeCapability;
  /** Tab-like pane-switching capability. Default all-enabled. */
  paneSwitching?: TilingPaneSwitchingCapability;
  /**
   * Per-pane title-bar controls (in-header sizing + acquire-space). Default
   * all-enabled. Reactive: toggling a flag at runtime shows/hides the controls
   * without remount.
   */
  paneTitleBarControls?: TilingPaneTitleBarControlsCapability;
  /**
   * Adjustable drag-drop hit-zone geometry (center swap fraction, center
   * floor; the hold rule is the drag hit's own). Undefined → `TILING_DROP_INTENT_CONFIG`
   * defaults. Reactive: changing it at runtime re-shapes the drop zones (and
   * their visual overlay) immediately.
   */
  dropHitZoneGeometry?: TilingDropHitZoneGeometryCapability;
  /**
   * Top-level keymap. Capability-level `keymap` overrides take precedence over
   * this; this takes precedence over the documented defaults.
   */
  keymap?: TilingKeymap;
  /**
   * Public chord→command binding registry. Consumer bindings augment (and on a
   * chord collision override) the default keymap bindings; set
   * `replaceDefaults` to drop the built-in keymap path entirely. Undefined → the
   * default keymap bindings only.
   */
  keyBindings?: TilingKeyBindings;
  /**
   * Master/stack layout engine. When `true` (default),
   * the layout-mode + master commands (`cycle-layout-mode`,
   * `adjust-master-count`, `cycle-master-orientation`, `adjust-master-ratio`, …)
   * and their default keybindings are live, and a subtree set to
   * `layoutMode: "master"` renders as a master area + stack. When `false`, those
   * commands are no-ops (a `master`-mode tree still renders via the resolver, but
   * the operator cannot change the mode/params). Default `true`.
   */
  masterLayout?: boolean;
  /**
   * Group / tabbed-stacking. A bare boolean is
   * shorthand for `{ enable }`; the object form additionally governs the
   * per-group tab strip via `showGroupTabStrip` (see
   * {@link TilingGroupingCapability}). Default `true` (grouping enabled, strip
   * rendered).
   */
  grouping?: boolean | TilingGroupingCapability;
  /**
   * Workspace-set navigation and reset commands (`switch-workspace`,
   * `cycle-workspace`, `move-leaf-to-workspace`, `reveal-tile`,
   * `reset-workspace`, `reset-workspaces`). A bare boolean is shorthand for
   * `{ enable }`. Default `enable: true` (like the other capabilities); the
   * renderer still forces the command gate off in single-layout mode (no
   * `workspaces` prop), so a dispatch there is a no-op. Reset commands
   * additionally no-op without `workspaceDefaults`. `followMovedLeaf`
   * is the default `follow` on `move-leaf-to-workspace` when the command
   * omits it (Hyprland `movetoworkspace` vs `movetoworkspacesilent`); default
   * `false`.
   */
  workspaces?: boolean | TilingWorkspacesCapability;
  /**
   * The swipe's numbers, for every swipe the renderer runs: a sideways swipe on a folded split's open side towards
   * its rail opens the folded pane (a finger's; from the next release, a trackpad's with `folds.wheelSwipe`), and
   * (with `workspaces.switch`'s `wheelSwipe` / `touchSwipe`) a swipe past the last fold that way changes workspace.
   * The nearest thing that way takes a swipe: content that can still scroll that way, then the fold, then the
   * workspace. Fields not given keep `TILING_SWIPE_DEFAULTS`.
   */
  swipe?: Partial<TilingSwipeConfig>;
  /** What opens a folded pane beside a tap on its spine and a finger's swipe (see {@link TilingFoldsCapability}). */
  folds?: TilingFoldsCapability;
}

/** Opening folded panes, the `folds` slot of `interaction`. It matters only while the layout folds (`config.fold`). */
export interface TilingFoldsCapability {
  /**
   * A sideways trackpad / horizontal-wheel swipe opens a folded pane, as a finger's does: the nearest thing that way
   * takes it, so with `workspaces.switch.wheelSwipe` the same swipe past the last fold changes workspace. It follows
   * `interaction.swipe`, the `modifier` included. While it is on and the layout folds, the renderer root carries
   * `overscroll-behavior-x: contain`. Default `false`. (From the next release.)
   */
  wheelSwipe?: boolean;
}

/** Resolved {@link TilingFoldsCapability}. */
export interface ResolvedTilingFoldsCapability {
  /** A trackpad swipe opens a folded pane. */
  wheelSwipe: boolean;
}

/**
 * Workspace-set navigation capability, the object form of `interaction.workspaces`.
 * A bare boolean at the `workspaces` slot is shorthand for `{ enable }`.
 */
export interface TilingWorkspacesCapability {
  /**
   * Enable the workspace commands. When `true` (default) AND the renderer is
   * in set mode (`workspaces` prop present), `TilingCommandGates.workspacesEnabled`
   * is `true`. When `false`, those commands are no-ops even in set mode.
   */
  enable?: boolean;
  /**
   * Default `follow` for `move-leaf-to-workspace` when the command omits it.
   * `true` moves `activeId` with the leaf (Hyprland `movetoworkspace`);
   * `false` (default) leaves the current workspace active (`movetoworkspacesilent`).
   */
  followMovedLeaf?: boolean;
  /**
   * Gesture switching between neighbouring workspaces. Both inputs are
   * opt-in (default `false`); see {@link TilingWorkspaceSwitchCapability}.
   */
  switch?: TilingWorkspaceSwitchCapability;
  /**
   * Spring-loaded workspace-tab drop: hold a dragged pane over another
   * workspace's tab for `dwellMs` (default `500`) and the pane commits into
   * that workspace (`moveLeafToWorkspace`), the set switches there
   * (`onWorkspaceSwitch({ via: "spring-load" })`) and the drag continues on
   * the pane's new seat under the still-held pointer. A dragged tab group is
   * carried whole (`moveGroupToWorkspace`) and the drag continues as a group
   * drag (as just the pane when a group placement merged it into another
   * group). `false` (default) disables it; an object enables it and
   * overrides `dwellMs`. Needs a `kind: "workspace-tab"` external hover
   * (`resolveExternalDragHover` / `useTilingWorkspaceTabs`, or the
   * `externalDragHover` prop); the active workspace's own tab never dwells.
   * `null` reads as `false` (so a resolved capability object re-resolves to
   * itself).
   */
  springLoad?: TilingSpringLoadCapability | null;
}

/**
 * Gesture switching, the `switch` slot of `interaction.workspaces`. A swipe
 * ends as a `cycle-workspace` command through the ordinary dispatch path and
 * reports `onWorkspaceSwitch({ via: "swipe" })`. While either input is on the
 * renderer root carries `overscroll-behavior-x: contain`; with `touchSwipe`
 * also `touch-action: pan-y pinch-zoom`.
 */
export interface TilingWorkspaceSwitchCapability {
  /** Trackpad / horizontal-wheel swipe (its numbers, the `modifier` included, are `interaction.swipe`). Default `false`. */
  wheelSwipe?: boolean;
  /** One-finger horizontal swipe on the viewport. Default `false`. */
  touchSwipe?: boolean;
  /**
   * Visual transition played by the set-mode renderer on every `activeId`
   * change (tab, keymap, `dispatch`, `reveal-tile`, swipe, or a host that
   * sets `workspaces.activeId` directly): `"slide"` (outgoing clone slides out
   * while the incoming tree slides in), `"fade"` (cross-fade), or `"none"`
   * (default — no stage is mounted, the tree swaps in place). While a swipe is
   * tracking the stage follows the finger (`progress` scrub) and settles with
   * the swipe's commit / cancel. Downgraded to `"none"` under
   * `prefers-reduced-motion: reduce` and when the outgoing view cannot be
   * captured (see `resolveTransitionMode`).
   */
  transition?: TilingWorkspaceTransitionMode;
  /**
   * What a swipe draws at a workspace boundary and at the first / last workspace (see {@link TilingSwipeCues}).
   * Drawing only, and only where a stage is drawn: nothing with `transition: "none"` (so nothing by default),
   * `between` under `"slide"`, `ends` under `"slide"` and `"fade"`. Defaults `{ between: "label", ends: "wall" }`;
   * `null` reads as the defaults.
   */
  cues?: TilingSwipeCues | null;
  /** The words a `"wall"` shows at each end, in the host's language. None by default: the wall then shows no word. */
  endLabels?: TilingSwipeEndLabels;
}

/** Resolved {@link TilingWorkspaceSwitchCapability}. */
export interface ResolvedTilingWorkspaceSwitchCapability {
  /** Wheel swipe is on. */
  wheelSwipe: boolean;
  /** Touch swipe is on. */
  touchSwipe: boolean;
  /** The requested switch transition (`"none"` mounts no stage). */
  transition: TilingWorkspaceTransitionMode;
  /** The swipe cues (always set by the resolver). */
  cues?: ResolvedTilingSwipeCues;
  /** The wall's words (always set by the resolver; each `null` when the host gave none). */
  endLabels?: { readonly first: string | null; readonly last: string | null };
}

/** Resolved workspace-set navigation capability (no optional fields). */
export interface ResolvedTilingWorkspacesCapability {
  /** Whether workspace commands are enabled (still gated off in single-layout mode). */
  enable: boolean;
  /** Default `follow` for `move-leaf-to-workspace` when the command omits it. */
  followMovedLeaf: boolean;
  /** Gesture switching (both inputs default off). */
  switch: ResolvedTilingWorkspaceSwitchCapability;
  /** Spring-loaded tab drop config, or `null` when disabled (the default). */
  springLoad: TilingSpringLoadConfig | null;
}

/**
 * Group / tabbed-stacking capability, the object
 * form of the `grouping` capability. A bare boolean at the `grouping` slot is
 * shorthand for `{ enable }`.
 */
export interface TilingGroupingCapability {
  /**
   * Enable grouping. When `true` (default), the commands that form or break a
   * group (`toggle-group`, `ungroup`, `add-to-group`, `remove-from-group`,
   * `group-leaves`) and their default keybindings are live,
   * drag-onto-a-group's-tab-strip merges into the group, and a tab drags out
   * of its group. When `false`, those commands are no-ops, drag-into-group and
   * drag-out-of-group are disabled, and the strip's eject / ungroup controls
   * are hidden. An existing group still renders per `showGroupTabStrip`, and
   * its tabs still switch its panes: `group-tab-cycle` and `group-tab-jump`
   * work while grouping OR `paneSwitching` is on (off only with both off).
   */
  enable?: boolean;
  /**
   * Render the per-group tab strip (the member tabs a tabbed-stacking group
   * paints above its active member). Default `true`. When `false`, the strip
   * is suppressed and the group renders only its active member; the keyboard
   * group commands (`group-tab-cycle`, `group-tab-jump`, `remove-from-group`,
   * `ungroup`) keep working, so a consumer that hides the strip can paint its
   * own group chrome and route it through the same commands. Note:
   * drag-onto-the-strip group merge requires a mounted strip, so hiding the
   * strip also removes that drop target. Distinct from
   * `paneSwitching.showTabStrip`, which governs the TOP-LEVEL tab strip only.
   */
  showGroupTabStrip?: boolean;
  /**
   * Whether a drop forms or joins a group. Default `true`. With `false`, a drag
   * is never offered a place that forms or joins a group: no group tab strip
   * and no `groupDropTargetRef` element takes a pane, and a release over
   * another group's strip reads as over that pane (its sides and centre). No
   * drop puts a pane in a group it was not in: a pane that was outside every
   * group stays outside, and a member stays in its own group or leaves it. So a
   * swap of a loose pane over a group's member trades the pane's slot with the
   * whole group. A tab dragged out of its group cannot trade places with a pane
   * outside it; over that pane's centre the swap is refused (rest layout in
   * `snap` preview with the tab still detached, invalid custom cursor when
   * enabled, no drop indicator or swap wash, no `onPaneShort`), and a release
   * puts the tab back. What a drop does besides stays on: dragging a tab
   * along its own group's strip reorders it, and dragging a member out of its
   * group (beside a pane) ungroups it. Keyboard move mode and the `swap-panes`
   * command are not drops and swap as before. Every grouping command
   * (`group-leaves`, `group-multi-selection`, `toggle-group`, `add-to-group`) is
   * unaffected. Ignored when `enable` is `false`.
   */
  groupOnDrop?: boolean;
  /**
   * A finger swiping along a group's built-in tab strip switches its tabs: moving left goes to the next one, moving
   * right to the one before. Past the first or last tab the swipe is the fold's or the workspace's, as anywhere else. The numbers
   * are `swipe`'s. A finger then drags a tab or the group only once it is held for `touchDrag.longPressMs`, where
   * nothing folds too. The same command as a tap on a tab (`group-tab-jump`) runs. Default `false`.
   * (From the next release.)
   */
  swipeTabs?: boolean;
  /**
   * Built-in group tab strip. Ignored when `showGroupTabStrip` is `false`.
   * Omitted fields resolve to the defaults in `groupTabStrip` below.
   */
  groupTabStrip?: TilingGroupTabStripOptions;
}

/**
 * One member of a built-in group tab strip, as seen by
 * {@link TilingGroupTabStripOptions.renderTabLabel}.
 */
export interface TilingGroupTabMember {
  /** Group-member leaf id. */
  id: string;
  /** Tile id the member displays. */
  tileId: string;
  /** Tile title, or the tile id when the tile has no title. */
  title: string;
  /** Whether this member is the group's active member. */
  active: boolean;
}

/**
 * CSS-value tokens for the built-in group tab strip. Every field is optional;
 * omitted tokens resolve to the library default (dark row, quiet active pill).
 * Applied as CSS custom properties on the strip element.
 */
export interface TilingGroupTabStripTheme {
  /** Strip row background. */
  background?: string;
  /** Strip row hairline border color. */
  borderColor?: string;
  /** Inactive tab label color. */
  tabColor?: string;
  /** Inactive tab label color on hover. */
  tabHoverColor?: string;
  /** Active tab label color (standalone / pane strip). */
  tabActiveColor?: string;
  /** Inactive tab background. */
  tabBackground?: string;
  /** Active tab background (standalone / pane strip). */
  tabActiveBackground?: string;
  /** Keyboard `:focus-visible` outline color. */
  accent?: string;
  /** Tab label font family. */
  fontFamily?: string;
  /** Tab label font size (CSS length). */
  fontSize?: string;
  /** Tab label letter spacing (CSS length). */
  letterSpacing?: string;
  /** Tab (pill) corner radius (CSS length). Rail uses `radius + 2`. */
  radius?: string;
  /** Gap between pills inside the rail (CSS length). */
  gap?: string;
  /** Horizontal padding of the strip row (CSS length). */
  paddingX?: string;
  /** Eject / ungroup control color. */
  controlColor?: string;
  /** Eject / ungroup control color on hover. */
  controlHoverColor?: string;
  /** Rounded rail background behind the pills. */
  railBackground?: string;
  /** Rounded rail 1px border color. Omitted → `borderColor`. */
  railBorderColor?: string;
  /** Active pill background when the group strip is the nested tier. */
  nestedTabActiveBackground?: string;
  /** Active pill label color when the group strip is the nested tier. Omitted → `tabActiveColor`. */
  nestedTabActiveColor?: string;
}

/** Fully resolved {@link TilingGroupTabStripTheme} (every token set). */
export interface ResolvedTilingGroupTabStripTheme {
  /** Strip row background. */
  background: string;
  /** Strip row hairline border color. */
  borderColor: string;
  /** Inactive tab label color. */
  tabColor: string;
  /** Inactive tab label color on hover. */
  tabHoverColor: string;
  /** Active tab label color (standalone / pane strip). */
  tabActiveColor: string;
  /** Inactive tab background. */
  tabBackground: string;
  /** Active tab background (standalone / pane strip). */
  tabActiveBackground: string;
  /** Keyboard `:focus-visible` outline color. */
  accent: string;
  /** Tab label font family. */
  fontFamily: string;
  /** Tab label font size (CSS length). */
  fontSize: string;
  /** Tab label letter spacing (CSS length). */
  letterSpacing: string;
  /** Tab (pill) corner radius (CSS length). Rail uses `radius + 2`. */
  radius: string;
  /** Gap between pills inside the rail (CSS length). */
  gap: string;
  /** Horizontal padding of the strip row (CSS length). */
  paddingX: string;
  /** Eject / ungroup control color. */
  controlColor: string;
  /** Eject / ungroup control color on hover. */
  controlHoverColor: string;
  /** Rounded rail background behind the pills. */
  railBackground: string;
  /** Rounded rail 1px border color. */
  railBorderColor: string;
  /** Active pill background when the group strip is the nested tier. */
  nestedTabActiveBackground: string;
  /** Active pill label color when the group strip is the nested tier. */
  nestedTabActiveColor: string;
}

/**
 * Built-in group tab strip options. The strip is the canonical group chrome:
 * hosts theme it instead of painting their own tabs.
 */
export interface TilingGroupTabStripOptions {
  /**
   * `"top"` (default) paints the strip above the pane header.
   * `"bottom"` paints the same strip under the pane body.
   */
  placement?: "top" | "bottom";
  /** Strip height in CSS pixels. Default `28`. */
  height?: number;
  /** Show the ungroup control at the right end. Default `true`. */
  showUngroup?: boolean;
  /**
   * Show the eject control at the right end. Ejects the active member out
   * of the group (`remove-from-group`). Default `true`.
   */
  showEject?: boolean;
  /** CSS-value tokens. Omitted tokens keep the library default. */
  theme?: TilingGroupTabStripTheme;
  /**
   * Custom tab label. Default is the tile title. The string title is always
   * the tab's `title` attribute (ellipsis tooltip).
   */
  renderTabLabel?: (member: TilingGroupTabMember) => React.ReactNode;
}

/** Fully resolved built-in strip options. `renderTabLabel` stays optional. */
export interface ResolvedTilingGroupTabStripOptions {
  /** `"top"` above the pane header, `"bottom"` under the pane body. */
  placement: "top" | "bottom";
  /** Strip height in CSS pixels. */
  height: number;
  /** Whether the ungroup control renders. */
  showUngroup: boolean;
  /** Whether the eject control renders. */
  showEject: boolean;
  /** Resolved CSS-value tokens. */
  theme: ResolvedTilingGroupTabStripTheme;
  /** Custom tab label, when the host passed one. */
  renderTabLabel?: (member: TilingGroupTabMember) => React.ReactNode;
}

/** Resolved group / tabbed-stacking capability (no optional fields). */
export interface ResolvedTilingGroupingCapability {
  /** Whether group / tabbed-stacking is enabled. */
  enable: boolean;
  /** Whether the per-group tab strip renders. Default `true`. */
  showGroupTabStrip: boolean;
  /** Whether a drop forms or joins a group. Default `true`; always `true` while `enable` is `false` (the option is ignored then). */
  groupOnDrop: boolean;
  /** Whether a finger's swipe along a group's tab strip switches its tabs. Default `false`. */
  swipeTabs: boolean;
  /** Resolved built-in strip options (present even when the strip is hidden). */
  groupTabStrip: ResolvedTilingGroupTabStripOptions;
}

/**
 * Fully-resolved interaction capabilities. The resolver sets every field;
 * `folds` is typed optional so objects built before it existed still
 * type-check. The resolved shape is a structural superset of
 * `TilingInteractionCapabilities`, so a resolved object can be re-fed to
 * `resolveInteractionCapabilities` (idempotent) and passed straight back into
 * the `interaction` prop.
 */
export interface ResolvedTilingInteractionCapabilities {
  /** Resolved divider resize capability. */
  resize: TilingResizeCapability;
  /** Whether split-divider resize handles are visibly rendered. */
  resizeHandlesVisible: boolean;
  /** Whether drag-to-rearrange is enabled. */
  rearrange: boolean;
  /** Resolved drag feedback mode (`"preview"` vs `"live"`). */
  dragMode: TilingDragMode;
  /** Resolved touch-drag hardening configuration. */
  touchDrag: ResolvedTilingTouchDragCapability;
  /** Resolved drag self-healing recovery configuration. */
  dragRecovery: ResolvedTilingDragRecoveryCapability;
  /** Whether the custom-rendered drag cursor is used during live drag. */
  customCursor: boolean;
  /** Whether pane focus selection is enabled. */
  focus: boolean;
  /** Resolved maximize-to-viewport capability. */
  maximize: ResolvedTilingMaximizeCapability;
  /** Resolved tab-like pane-switching capability. */
  paneSwitching: ResolvedTilingPaneSwitchingCapability;
  /** Resolved per-pane title-bar controls capability. */
  paneTitleBarControls: ResolvedTilingPaneTitleBarControlsCapability;
  /** Resolved adjustable drop hit-zone geometry. */
  dropHitZoneGeometry: ResolvedTilingDropHitZoneGeometryCapability;
  /** Resolved keymap (every chord explicit). */
  keymap: ResolvedTilingKeymap;
  /**
   * Resolved consumer key bindings (the raw registry passed through; an empty
   * binding list + `replaceDefaults: false` when omitted). The renderer matches
   * these before the default keymap path.
   */
  keyBindings: ResolvedTilingKeyBindings;
  /** Whether the master/stack layout engine is enabled. */
  masterLayout: boolean;
  /** Resolved group / tabbed-stacking capability. */
  grouping: ResolvedTilingGroupingCapability;
  /** Resolved workspace-set navigation capability. */
  workspaces: ResolvedTilingWorkspacesCapability;
  /** The swipe's numbers, every field explicit. */
  swipe: TilingSwipeConfig;
  /**
   * Resolved fold-opening capability. The resolver always sets it; optional so an object of this type built by hand
   * before the field existed still type-checks.
   */
  folds?: ResolvedTilingFoldsCapability;
}

/** Fully-resolved key-binding registry (no optional fields). */
export interface ResolvedTilingKeyBindings {
  /** Resolved consumer chord→command bindings (empty when none supplied). */
  bindings: ReadonlyArray<TilingKeyBinding>;
  /** Whether the default keymap bindings are suppressed. */
  replaceDefaults: boolean;
}

/**
 * Per-pane identity accent. A closed, typed palette so a consumer can drive a
 * picker from the enumerable `TILING_TILE_ACCENTS` list (exported from the
 * renderer) with exhaustive type-checking — adding a member here forces every
 * accent theme map to cover it.
 */
export type TilingTileAccent =
  | "cyan"
  | "sky"
  | "violet"
  | "indigo"
  | "emerald"
  | "amber"
  | "rose"
  | "pink";

/**
 * Closed set of built-in visual theme ids for the renderer. A theme bundles the
 * class-string tokens for every surface (pane shell, header, focus frame,
 * drag chrome, dividers, root, tab strip) plus the accent-composition resolvers. The
 * token interfaces + registry live in `./theme`; this union is the central
 * contract a consumer types its `themeId` state against.
 */
export type TilingThemeId = "neon-terminal" | "clean-flat" | "mosaic";

/**
 * A pickable accent paired with a human label and a solid Tailwind background
 * class for rendering a swatch dot — the generic metadata a palette control
 * (e.g. a host accent picker) iterates to offer accent selection.
 */
export interface TilingTileAccentSwatch {
  /** The accent this swatch selects. */
  accent: TilingTileAccent;
  /** Human-readable label for the swatch (e.g. in a picker). */
  label: string;
  /** Tailwind background class rendering the solid swatch dot. */
  swatchClassName: string;
}

/**
 * Generic tile payload. Only `id` + `title` are required so a product consumer
 * (e.g. a dashboard) can supply a minimal `{ id, title, content }` tile and a
 * custom `renderTile`. The `accent` / `rows` fields drive `DefaultTilingTile`;
 * when omitted they fall back (accent →
 * `"cyan"`, rows → `[]`), so a tile without them renders correctly under the
 * default tile surface. `content` is the slot a custom `renderTile` reads.
 * `titleBarContent` is the optional middle slot between the title and the
 * native pane controls (sizing / maximize / …).
 */
export interface TilingTile {
  /** Stable tile identity; leaf nodes reference a tile by this `id`. */
  id: string;
  /** Title shown in the pane header / tab. */
  title: string;
  /** Optional one-line description surfaced by the default tile chrome. */
  description?: string;
  /** Optional per-tile identity accent. Falls back to `"cyan"` when omitted. */
  accent?: TilingTileAccent;
  /** Optional text rows for the default tile body. Falls back to `[]`. */
  rows?: ReadonlyArray<string>;
  /** Rich body a custom `renderTile` reads. */
  content?: React.ReactNode;
  /**
   * Optional custom chrome for the pane titlebar middle slot — rendered
   * between the title (left) and native window controls (right: W/H/max, …).
   * The default tile (and the `TilingPaneTitleBarContent` primitive for custom
   * `renderTile` panes) stop pointer-down propagation so interacting with this
   * content does not start a drag. Omit for a title-only header (existing
   * themes unchanged).
   */
  titleBarContent?: React.ReactNode;
  /**
   * How this pane looks while it is held in a drag. When set, it beats the
   * renderer's {@link TilingRendererCommonProps.heldLook} for this pane
   * (`"auto"` included); omit it to follow the renderer. Under the snap
   * preview a `"fade"` falls back to `"auto"`, as the renderer's does. See
   * {@link TilingHeldLook}.
   */
  heldLook?: TilingHeldLook;
  /**
   * Live per-tile minimum bounding box (CSS px), read off `tiles` without
   * writing into {@link TilingLayoutNode} or persisting to storage. Never
   * emits `onLayoutChange` at rest.
   *
   * Resolved independently per dimension with this precedence (most specific
   * wins):
   * 1. {@link TilingLeafNode.minBBoxPx} — an explicit floor stored on the leaf.
   * 2. `tile.minBBoxPx` (this field) — the tile's live minimum.
   * 3. {@link TilingSplitNode.minPaneSizePx} — pinned to the boundary split (`>= 0`).
   * 4. {@link TilingFoldConfig.minPanePx} — while folding is on (least size and fold floors).
   * 5. {@link TilingLayoutConfig.minPaneSizePx} — the library-wide default.
   *
   * An `undefined`, non-positive, or non-finite component falls through
   * independently per dimension. Read by moves (drag, keyboard move mode,
   * move commands), collapsed-pane expands, non-kept static pin give-way,
   * folding ({@link TilingLayoutConfig.fold}), and interactive resize under
   * `resizeFloor: "body"`; a direct-child tab group takes the largest floor
   * across all its members. Under the default `resizeFloor: "chrome"` a
   * person's own resize may still take the pane past this box; a move or
   * expand does not.
   *
   * Changing an active-layout tile's positive `minBBoxPx` at rest updates
   * drawn geometry, folding, `canRun`, and `canToggleCollapse` and tells
   * {@link TilingCommandHandle.subscribe} once per commit without emitting
   * `onLayoutChange`. While a pane drag is in flight, the drag freezes the
   * tile minimums captured at lift so mid-drag reflow never resets the hold;
   * updated minimums take effect once the drag ends (or on an external
   * layout, viewport, or config rebuild).
   */
  minBBoxPx?: TilingMinBBoxPx;
  /**
   * Live per-tile maximum bounding-box cap (CSS px) along splits, read off
   * `tiles` without writing into {@link TilingLayoutNode} or persisting to
   * storage. Never emits `onLayoutChange` at rest.
   *
   * Undefined, non-positive, or non-finite components mean uncapped in that
   * dimension. Minimums ({@link TilingLeafNode.minBBoxPx},
   * {@link TilingTile.minBBoxPx}, split/fold/config floors) and explicit
   * static or collapsed pins always take precedence over `maxBBoxPx`.
   *
   * Along a split, user sizes smaller than the cap are kept untouched; growing
   * the container stops the pane at its cap and routes surplus to flexible
   * siblings without mutating stored split ratios. When both sides of a split
   * are capped and have surplus room, neither drops below its cap and the
   * divider stays usable across the surplus with zero dead space. A tab group
   * takes `Math.max` per dimension across all its members (uncapped =
   * `Infinity`), so switching tabs never jumps the layout.
   *
   * Changing an active-layout tile's positive `maxBBoxPx` at rest updates
   * drawn geometry, folding, `canRun`, and `canToggleCollapse` and tells
   * {@link TilingCommandHandle.subscribe} once per commit without emitting
   * `onLayoutChange`. While a pane drag is in flight, the drag freezes the
   * tile caps captured at lift so mid-drag reflow never resets the hold;
   * updated caps take effect once the drag ends (or on an external layout,
   * viewport, or config rebuild).
   */
  maxBBoxPx?: TilingMaxBBoxPx;
}

/**
 * React-free, DOM-free lookup of live per-tile minimum and maximum
 * bounding-box constraints accepted by pure `./engine` geometry, fold,
 * normalize, equivalence, persistence, and integrity helpers. Any
 * `ReadonlyArray<TilingTile>` or `ReadonlyMap<string, TilingTile>` passes
 * directly with zero conversion.
 */
export type TilingTileSizingSource =
  | ReadonlyArray<Pick<TilingTile, "id" | "minBBoxPx" | "maxBBoxPx">>
  | ReadonlyMap<string, Pick<TilingTile, "minBBoxPx" | "maxBBoxPx">>;

/**
 * Backwards-compatible alias for {@link TilingTileSizingSource}.
 */
export type TilingTileMinBBoxSource = TilingTileSizingSource;

/**
 * Which floor an interactive resize (pointer drag / keyboard) bounds a pane
 * to:
 *
 * - `"chrome"` (LIBRARY DEFAULT) — "size-out": the
 *   gutter may shrink all the way to the collapsed titlebar-only extent
 *   ({@link TilingLayoutConfig.collapsedExtentPx}), REPLACING the body floor
 *   for this leaf entirely (not layered on top of it). This is purely a
 *   resize-time ratio bound: it never touches `collapsed` / `collapsedRestore`
 *   (no auto-collapse, no state change from resize — only the
 *   titlebar-collapse control owns `collapsed`), and the pane stays
 *   flexible/ratio-based (re-grows with the window), never a
 *   `sizing: "static"` pin. Settle-on-release (snapping to a fixed size when
 *   released near the chrome floor) is intentionally NOT implemented.
 * - `"body"` — the ordinary content floor: the min-pane precedence chain
 *   ({@link TilingLeafNode.minBBoxPx} → {@link TilingTile.minBBoxPx} →
 *   {@link TilingSplitNode.minPaneSizePx} →
 *   {@link TilingLayoutConfig.minPaneSizePx}). A resize cannot shrink the
 *   pane below its usable content size. Opt in per-leaf via
 *   {@link TilingLeafNode.resizeFloor} or library-wide via
 *   {@link TilingLayoutConfig.resizeFloor} for consumers that want the old
 *   content-floor behavior back.
 */
export type TilingResizeFloor = "body" | "chrome";

/**
 * Collapsed pane body MOUNT policy — lib-controlled,
 * not a per-consumer `renderTile` decision (see {@link TilingPaneBody}, which
 * is the ONE place this policy takes effect):
 *
 * - `"keep-mounted"` (default) — a collapsed pane's body stays mounted (its
 *   React subtree is preserved, only hidden via `display: none`), so
 *   scroll position, focus, form state, iframes, etc. inside the pane survive
 *   collapse/expand.
 * - `"unmount"` — a collapsed pane's body is removed from the tree entirely
 *   (like the content-visibility toggle turned off), trading state
 *   preservation for a lighter DOM / fewer live subtrees while collapsed.
 */
export type TilingCollapseBodyMode = "keep-mounted" | "unmount";

/**
 * Per-pane minimum bounding-box floor (CSS px), one optional component per
 * dimension. Used on {@link TilingLeafNode.minBBoxPx} (persisted on the tree)
 * and {@link TilingTile.minBBoxPx} (live, off the tree). See
 * {@link TilingTile.minBBoxPx} for the per-dimension precedence chain.
 */
export interface TilingMinBBoxPx {
  /** Minimum width (CSS px) this pane must retain. Non-positive or non-finite values fall through. */
  widthPx?: number;
  /** Minimum height (CSS px) this pane must retain. Non-positive or non-finite values fall through. */
  heightPx?: number;
}

/**
 * Live maximum bounding-box cap (CSS px), one optional component per
 * dimension. Passed on {@link TilingTile.maxBBoxPx} (never written into
 * {@link TilingLayoutNode} or persisted to storage).
 */
export interface TilingMaxBBoxPx {
  /** Maximum width (CSS px) along a horizontal split when a sibling can absorb surplus. Non-positive or non-finite values mean uncapped. */
  widthPx?: number;
  /** Maximum height (CSS px) along a vertical split when a sibling can absorb surplus. Non-positive or non-finite values mean uncapped. */
  heightPx?: number;
}

/**
 * A leaf slot: a single pane that renders one tile. The renderer's smallest
 * addressable layout unit — focus, drag, resize, and sizing all target a leaf
 * by its `id`.
 */
export interface TilingLeafNode {
  /** Node discriminant. Always `"leaf"`. */
  kind: "leaf";
  /** Stable node identity, unique within the layout tree. */
  id: string;
  /** The `TilingTile.id` this leaf renders. */
  tileId: string;
  /** Per-dimension static/flexible sizing. Undefined dimensions are flexible. */
  sizing?: TilingPaneSizing;
  /**
   * Leaf-scoped resize floor (CSS px) — a per-pane along-axis minimum that
   * TRAVELS WITH the pane across rearrange (a swap, a drop beside and a join
   * all move the leaf whole), because it is stored on the leaf node itself
   * rather than on a split boundary. When this leaf sits as a
   * DIRECT child of a split, the component that runs ALONG that split's axis
   * (`widthPx` for a `"horizontal"` split, `heightPx` for a `"vertical"`
   * split) is the effective floor for that boundary — resolved with this
   * precedence (most specific wins):
   *
   * 1. `leaf.minBBoxPx[alongDimension]` (this field) — travels with the pane.
   * 2. {@link TilingTile.minBBoxPx} — live per-tile floor read off `tiles`.
   * 3. {@link TilingSplitNode.minPaneSizePx} — pinned to that split boundary.
   * 4. {@link TilingLayoutConfig.minPaneSizePx} — the library-wide default.
   *
   * An undefined or non-positive per-dimension value falls through to the
   * next precedence level.
   *
   * Both components are the pane's least size, which every move (a drag, a
   * keyboard move, an expand) reads: a move is refused only where it would
   * leave the pane under this box and smaller than it is now, and the other
   * panes give way so that it fits where it can. The cross-axis component is
   * read by moves, not by a resize. Under `resizeFloor: "chrome"` a person's
   * own resize may still take the pane past the box; a move does not.
   * Persisted alongside `sizing` so `createPersistedTilingLayout` round-trips
   * it.
   */
  minBBoxPx?: TilingMinBBoxPx;
  /**
   * Per-leaf override of which floor an interactive resize bounds this pane
   * to — wins over {@link TilingLayoutConfig.resizeFloor}.
   * Undefined falls through to the config default, itself defaulting to
   * `"chrome"`. Set `"body"` here to opt this leaf
   * back into the content floor. See {@link TilingResizeFloor} for the two
   * modes.
   */
  resizeFloor?: TilingResizeFloor;
  /**
   * Whether this leaf is COLLAPSED to titlebar-only (axis-aware). A collapsed leaf is pinned STATIC, to the chrome/titlebar
   * extent (`collapsedExtentPx`, see {@link TilingLayoutConfig}), in the
   * dimension that runs ALONG its immediate PARENT split's axis:
   *
   * - parent `vertical` (stacked) → pins `height`; its flexible sibling
   *   reclaims the freed height.
   * - parent `horizontal` (side-by-side) → pins `width`; its flexible sibling
   *   reclaims the freed width.
   *
   * This mirrors the split's own along-axis/cross-axis convention
   * (`isStaticAlongSplitAxis`) rather than always pinning `height`, so a
   * side-by-side collapse actually narrows the pane instead of leaving its full
   * column width reserved. Its body is not painted. Undefined → expanded (the
   * default). Persisted in the layout tree alongside `sizing`, so
   * `createPersistedTilingLayout` round-trips it and integrity stays sensible.
   */
  collapsed?: boolean;
  /**
   * The pre-collapse {@link TilingPaneSizing} snapshot, captured when the leaf
   * is collapsed and restored verbatim on expand (so the leaf returns to its
   * exact prior flexible/static contribution). Undefined when the leaf was
   * flexible before collapse (expand then clears the pin → flexible) or when the
   * leaf is not collapsed. Only meaningful while `collapsed === true`. It goes
   * with the pane: a collapsed pane swapped or dropped elsewhere expands to
   * its own snapshot there (each pin read along the split it lies along), and
   * the place gives the rest by its ratio.
   */
  collapsedRestore?: TilingPaneSizing;
  /**
   * Which dimension `collapsed` pinned — the along-axis dimension of the
   * immediate parent split: set when this leaf collapses, and set again when
   * the collapsed pane moves (a swap, a drop beside) under a split of the
   * other axis, where it stays collapsed along that split. Recorded
   * explicitly (rather than re-derived from `sizing` at read time) so a
   * consumer can render axis-appropriate chrome
   * (e.g. a narrow vertical titlebar for a `"width"` collapse vs. a short
   * horizontal one for `"height"`) without guessing from pixel values, which
   * would be ambiguous if an unrelated cross-axis static pin happens to equal
   * `collapsedExtentPx`. Cleared on expand. Only meaningful while
   * `collapsed === true`; exposed to custom `renderTile` panes as
   * {@link TilingRenderTileProps.collapsedDimension}.
   */
  collapsedDimension?: TilingDimension;
}

/**
 * A binary split node: divides its region between two child subtrees along
 * `axis` by `ratio`. In `layoutMode: "master"` the binary structure defines
 * slot membership/order while the master resolver drives geometry.
 */
export interface TilingSplitNode {
  /** Node discriminant. Always `"split"`. */
  kind: "split";
  /** Stable node identity, unique within the layout tree. */
  id: string;
  /** Split orientation (`"horizontal"` = side-by-side, `"vertical"` = stacked). */
  axis: TilingSplitAxis;
  /** Fraction `[0, 1]` of the region allotted to `first` along `axis`. */
  ratio: number;
  /** The first (top/left) child subtree. */
  first: TilingLayoutNode;
  /** The second (bottom/right) child subtree. */
  second: TilingLayoutNode;
  /** Optional per-split gap override (CSS px) between the two children. */
  gapPx?: number;
  /**
   * Optional per-split minimum pane extent (CSS px) enforced on resize. Sits
   * in the MIDDLE of the min-pane precedence chain: a direct child leaf's own
   * {@link TilingLeafNode.minBBoxPx} and {@link TilingTile.minBBoxPx}
   * (along-axis component) win over this; this wins over
   * {@link TilingLayoutConfig.minPaneSizePx}. Unlike `minBBoxPx`, this floor
   * is pinned to THIS split boundary and does not travel with either child
   * across rearrange.
   */
  minPaneSizePx?: number;
  /** Per-dimension static/flexible sizing. Undefined dimensions are flexible. */
  sizing?: TilingPaneSizing;
  /**
   * Arrangement of this subtree's slots. Undefined → `"dwindle"` (the binary
   * split layout — every hand-authored tree + the test baseline is unchanged).
   * `"master"` lays the subtree's descendant slots out as master area + stack.
   */
  layoutMode?: TilingLayoutMode;
  /**
   * `layoutMode: "master"` only — number of slots in the master area. Undefined
   * → `1`. Clamped to `[1, slotCount]` by the resolver / reducers.
   */
  masterCount?: number;
  /**
   * `layoutMode: "master"` only — where the master area sits. Undefined →
   * `"left"`. In master mode the split's `ratio` is reused as the master-area
   * fraction along this orientation's primary axis.
   */
  masterOrientation?: TilingMasterOrientation;
}

/**
 * A group/member slot: N leaves share ONE layout slot
 * as a stacked group with a tab strip — only `activeMemberId` renders / is
 * hit-tested, the tabs switch the active member. A group is a SLOT (like a leaf),
 * so a slot in either dwindle or master layout can hold a group. Members are
 * leaves only (no nested split/group — a group of one is degenerate and collapses
 * back to a bare leaf).
 */
export interface TilingGroupNode {
  /** Node discriminant. Always `"group"`. */
  kind: "group";
  /** Stable node identity, unique within the layout tree. */
  id: string;
  /** ≥1 member; array order is the tab order. */
  members: ReadonlyArray<TilingLeafNode>;
  /** Always one of `members[].id` — the single rendered/hit-tested member. */
  activeMemberId: string;
  /** A group can be static like a leaf (per-dimension static/flexible sizing). */
  sizing?: TilingPaneSizing;
}

/**
 * A node in the layout tree: a leaf (single pane), a split (two subtrees), or a
 * group (tabbed leaves in one slot). The recursive union you own in state and
 * feed to `TilingRenderer` via the `layout` prop.
 */
export type TilingLayoutNode = TilingLeafNode | TilingSplitNode | TilingGroupNode;

/** Global geometry configuration for the renderer (the `config` prop). */
export interface TilingLayoutConfig {
  /** Gap (CSS px) painted in the gutters between panes. */
  gapPx: number;
  /**
   * Library-wide default minimum pane extent (CSS px) a resize divider will
   * not shrink a pane below — the LAST-resort fallback in the min-pane
   * precedence chain, behind a direct child's own
   * {@link TilingLeafNode.minBBoxPx}, its live {@link TilingTile.minBBoxPx}
   * (along-axis component), and {@link TilingSplitNode.minPaneSizePx}.
   */
  minPaneSizePx: number;
  /**
   * Resize-handle chrome thickness (CSS px). The interactive hit-target spans
   * the full boundary gutter (`gapPx + handleSizePx`); this value is the painted
   * center strip when `resizeHandlesVisible` is on.
   */
  handleSizePx: number;
  /**
   * Collapsed titlebar-only extent (CSS px) — the along-parent-split-axis
   * extent a leaf is pinned to when COLLAPSED: `height`
   * under a stacked (vertical) parent, `width` under a side-by-side
   * (horizontal) parent (see {@link TilingLeafNode.collapsed}). Sized to the
   * pane's chrome/header extent so a collapsed pane shows just its title bar.
   * Undefined → {@link TILING_DEFAULT_COLLAPSED_EXTENT_PX}. Set it to match
   * your custom header extent when it differs from the default.
   */
  collapsedExtentPx?: number;
  /**
   * Library-wide default for which floor an interactive resize bounds a pane
   * to — a direct-child leaf's own
   * {@link TilingLeafNode.resizeFloor} wins over this. Undefined →
   * `"chrome"` (size-out to the collapsed titlebar
   * extent). Set `"body"` here to restore the old content-floor behavior
   * library-wide. See {@link TilingResizeFloor} for the two modes.
   */
  resizeFloor?: TilingResizeFloor;
  /**
   * Collapsed pane body mount policy — see
   * {@link TilingCollapseBodyMode}. Undefined → `"keep-mounted"`.
   */
  collapseBodyMode?: TilingCollapseBodyMode;
  /**
   * Folding: what a split does when its panes can't all have their
   * minimum along its axis (a phone, a narrow side panel). Undefined or
   * `false` → off: the split lays out as it always has. With a
   * {@link TilingFoldConfig} the layout keeps open the most panes it can
   * guarantee, whichever pane is focused: a split folds only when that
   * shows more panes than keeping it (counting what the splits inside it
   * can fold), and on a tie it stays open. A folded split keeps the side
   * holding focus open; the other becomes a spine on the edge where it
   * sits. A layout whose panes can all be given their fold floors is laid
   * out with nothing folded, its dividers drawn moved as far as that needs.
   * What folds depends on the layout and the container only; focus chooses
   * which side of a fold shows. Folds are never written into the layout.
   * See `resolveFoldPlan` (`./engine`).
   */
  fold?: false | TilingFoldConfig;
}

/**
 * Per-axis fold floor (CSS px): a pane narrower than `width` (side by side) or
 * shorter than `height` (stacked) folds.
 */
export interface TilingFoldMinPanePx {
  /** Minimum width (CSS px) a pane keeps beside a sibling before the split folds. */
  width: number;
  /** Minimum height (CSS px) a pane keeps above or below a sibling before the split folds. */
  height: number;
}

/**
 * How a layout folds where it doesn't fit ({@link TilingLayoutConfig.fold}).
 */
export interface TilingFoldConfig {
  /**
   * The floor each pane needs along a split's axis while folding is on, as
   * one value for both axes or per axis. A split folds only when folding
   * keeps more panes on their floors than keeping it, counting what the
   * splits inside it can fold. Each pane's floor, most specific first: a
   * static child's px pin along the axis (a collapsed leaf's title bar), a
   * leaf's own {@link TilingLeafNode.minBBoxPx}, its live
   * {@link TilingTile.minBBoxPx}, the split's
   * {@link TilingSplitNode.minPaneSizePx}, this value, then
   * {@link TilingLayoutConfig.minPaneSizePx} (a direct-child tab group takes
   * the largest floor across all its members; a group with no active member
   * keeps its floor too). The fold floor is its own: `resizeFloor` and
   * `collapsedExtentPx`, which bound a resize, don't enter it (resize floors
   * larger than these can still hold a divider back). A split that stays
   * open but whose drawn ratio leaves a side short is laid out with its
   * boundary moved from where it is drawn just far enough.
   */
  minPanePx?: number | TilingFoldMinPanePx;
  /**
   * Thickness (CSS px) of the spine a folded side becomes, across the split's
   * axis. Undefined → {@link TILING_DEFAULT_FOLD_SPINE_PX}.
   */
  spineSizePx?: number;
  /**
   * How a rail shares its length when it holds many spines:
   * - `"shrink"` (default): the segments share the rail equally, however short
   *   each gets; the rail never scrolls, so every segment is drawn and hit
   *   where it is.
   * - `"scroll"`: no segment is shorter than {@link TilingFoldConfig.spineSegmentMinPx} (nor
   *   than the rail): where they would be, every segment of that rail is that
   *   long and the rail scrolls natively along its length. A drag over the
   *   rail reads the pane drawn under the pointer at the rail's scroll
   *   offset. When the rail's content changes (a fold opens, a pane comes or
   *   goes), the browser keeps the offset where the new content still reaches
   *   it and clamps it to the new end where it does not; content that fits
   *   the rail again resets it to 0, and it is not restored when the content
   *   grows again. A rail across the layout scrolls left to right on a
   *   right-to-left page too.
   *
   * Either way a label longer than its segment ends in an ellipsis; the full
   * title is the segment's tooltip and accessible name. Only segments change:
   * no open pane, fold or order does.
   */
  spineSegments?: "shrink" | "scroll";
  /**
   * The least length (CSS px) of a spine segment along its rail under
   * `spineSegments: "scroll"` (a touch target); read only there. Undefined →
   * 44.
   */
  spineSegmentMinPx?: number;
  /**
   * Parking a held pane on a spine opens it. While a pane is dragged, holding
   * it on a spine segment drawn on screen for `dwellMs` opens that segment's
   * pane, as a click on the segment would; it stays open for the rest of the
   * drag, and a drop lands with the held pane first and the opened pane
   * second. A rail under `spineSegments: "scroll"` also scrolls while the
   * held pointer is near either of its ends. The same shape as the tab
   * gesture's `interaction.workspaces.springLoad`, but on by default:
   * undefined → `{ dwellMs: 500 }`; an object overrides `dwellMs` (nullish
   * keeps 500, a negative value reads 0); `false` or `null` → off. Off, a
   * pane drawn folded is reached only through a frame that draws it open.
   */
  springLoad?: TilingSpringLoadCapability | null;
}

/** Default spine thickness (CSS px) when {@link TilingFoldConfig.spineSizePx} is undefined. */
export const TILING_DEFAULT_FOLD_SPINE_PX: number = 30;

/**
 * Default collapsed titlebar-only extent (CSS px) when
 * {@link TilingLayoutConfig.collapsedExtentPx} is undefined — sized to the
 * built-in pane header height so a collapsed pane shows just its title bar.
 */
export const TILING_DEFAULT_COLLAPSED_EXTENT_PX: number = 40;

/**
 * One member of a tabbed group, as seen by a custom `renderTile` through
 * {@link TilingRenderTileGroupContext.members}. Mirrors what the built-in
 * group tab strip paints per tab: the member's identity, its resolved tile
 * payload, its 1-based position (the `group-tab-jump` operand — also the
 * keyboard `Alt+<n>` label), and whether it is the active (rendered) member.
 */
export interface TilingGroupMemberView {
  /** The member's leaf node id. */
  readonly leafId: string;
  /** The tile id the member's leaf points at. */
  readonly tileId: string;
  /** The resolved tile payload, or `null` when the tile map has no match. */
  readonly tile: TilingTile | null;
  /**
   * 1-based position in the group's member order — the operand
   * {@link TilingRenderTileGroupContext.activateMember} takes (and the number
   * the built-in strip / keyboard `Alt+<n>` jump display).
   */
  readonly memberNumber: number;
  /** Whether this member is the group's active (rendered) member. */
  readonly isActive: boolean;
}

/**
 * Group context on {@link TilingRenderTileProps.group}: present when the pane
 * being rendered is a tabbed group's ACTIVE member (the only member that
 * renders, per the stacking contract), `null` for loose leaves. A custom pane
 * uses it to paint its own
 * group chrome (tabs, member list, eject/ungroup controls) instead of the
 * built-in strip — typically with the strip suppressed via the `grouping`
 * capability's `showGroupTabStrip: false`.
 *
 * The callbacks route through the SAME internal command router the built-in
 * strip and the keyboard layer use (`group-tab-jump` / `remove-from-group` /
 * `ungroup`), so capability gating and observability stay uniform.
 */
export interface TilingRenderTileGroupContext {
  /** The group node id. */
  readonly groupId: string;
  /** The group's members in member order (see {@link TilingGroupMemberView}). */
  readonly members: ReadonlyArray<TilingGroupMemberView>;
  /**
   * Activate the member at `memberNumber` (1-based; a
   * {@link TilingGroupMemberView.memberNumber}) — dispatches `group-tab-jump`.
   */
  readonly activateMember: (memberNumber: number) => void;
  /**
   * Eject the member with `leafId` from the group (it re-seats as a loose
   * pane) — dispatches `remove-from-group`.
   */
  readonly removeMember: (leafId: string) => void;
  /** Dissolve the whole group into loose panes — dispatches `ungroup`. */
  readonly ungroup: () => void;
}

/**
 * The argument object passed to a custom `renderTile`. This is the clean,
 * consumer-facing pane contract: the tile payload, this pane's derived state
 * (focus / drag / drop / sizing), and the imperative callbacks a custom pane
 * surface wires to its header, drag handle, and controls. Every field is
 * something a custom pane legitimately reads to style itself or wires to drive
 * an interaction — nothing here is a debug, observability, or tooling concern
 * (those live on the internal render path and the `/devtools` surface).
 *
 * @remarks
 * A minimal custom pane needs only three wiring rules, each of which the
 * optional public helper primitives ({@link TilingPaneRoot},
 * {@link TilingDragHandle}, {@link TilingPaneAction}, {@link TilingPaneBody})
 * encode so they cannot be gotten wrong:
 * - the pane root must carry `data-leaf-id={leafId}` (the renderer resolves the
 *   drag source through the `[data-leaf-id]` attribute) and wire `onFocus`,
 *   `onPointerMove`, `onPointerLeave`;
 * - the drag handle wires `onHandlePointerDown` with `touch-action: pinch-zoom`;
 * - header action buttons must `stopPropagation` on pointer-down + click so a
 *   click does not start a drag or steal focus;
 * - the body renders only when `paneBodyRenderMode === "render-content"`.
 *
 * A dragged pane is this same pane, lifted and held under the pointer
 * (`isDragSource` is `true` while it is dragged); there is no separate drag
 * copy to paint.
 */
export interface TilingRenderTileProps {
  /** The leaf node id this render targets. */
  leafId: string;
  /** The resolved tile payload for this leaf. */
  tile: TilingTile;
  /**
   * The pane number (for generic pane labels): 1-based position in slot order,
   * the same number as the pane's tab (`TilingPaneTab.ordinal`), its switcher
   * card and `Alt+N`. A group's hidden member has no number and gets `1`.
   */
  paneOrdinal: number;
  /**
   * Id of the workspace whose tree seats this leaf. In single-layout mode this
   * is always `TILING_MAIN_WORKSPACE_ID` (`"main"`); in set mode it is the
   * active workspace's id — or, for a pane kept alive by
   * `inactiveWorkspaces: "keep-mounted"`, the (first, in tab order) inactive
   * workspace that seats the tile.
   */
  workspaceId: string;
  /**
   * How many workspaces in the set seat this leaf's `tile.id` (a tile may be
   * seated in several trees at once). `1` in single-layout mode. A pane can
   * use this to show a "shared" affordance or to gate per-workspace state.
   */
  seatCount: number;
  /** Current pane viewport width in pixels (for responsive header/control density). */
  paneWidthPx: number;
  /**
   * Global pane-content visibility toggle from the tab strip checkbox.
   * `false` hides pane body content by default.
   */
  isPaneContentVisible: boolean;
  /**
   * Canonical pane-body visibility decision resolved by the renderer policy.
   * Keeps custom tile renderers aligned with the default drag/hidden semantics.
   */
  paneBodyRenderMode: TilingPaneBodyRenderMode;
  /**
   * `true` while the pane is mounted and not visible, whatever the cause:
   * another pane is maximized, it is a group's inactive tab, its side of a
   * split is folded, its workspace is inactive and kept mounted
   * (`inactiveWorkspaces: "keep-mounted"`), or it is a dragged pane with no
   * place drawn yet. A hidden pane keeps running (its effects, timers and
   * media): pause what should not run unseen while this is `true`.
   *
   * It follows the committed layout. While a swipe pulls a folded pane in, the
   * pane is drawn as a preview (inert, not focusable) and stays `true`; it
   * turns `false` in the render that opens it, when the swipe commits.
   *
   * Under `paneIdentity: "slot"` (and on the server and in the hydration
   * render of `"auto"`) only a folded side is hidden this way: a pane that
   * isn't shown otherwise is not mounted at all.
   *
   * Not the same as {@link TilingRenderTileProps.isPaneContentVisible} (the
   * host's own show / hide-content toggle, for every pane at once) or
   * {@link TilingRenderTileProps.paneBodyRenderMode} (what the body of a
   * visible pane draws during a drag). Absent counts as `false`.
   */
  isHidden?: boolean;
  /** Whether this pane is the source of the in-flight drag. */
  isDragSource: boolean;
  /**
   * `true` on every pane while a pane drag is in flight: the same value as
   * `onDragActiveChange` last reported. `isDragSource` says which pane is
   * dragged.
   */
  readonly isDragActive: boolean;
  /** Whether this pane is the resolved drop target of the in-flight drag. */
  isDropTarget: boolean;
  /** Whether this pane is a valid drop destination for the current drag. */
  isDropEligible: boolean;
  /** Whether the cursor is currently hovering this pane as a drop candidate. */
  isHoveringDropCandidate: boolean;
  /** Whether the current hover over this pane would be an invalid drop. */
  isInvalidDrop: boolean;
  /** Whether this pane currently holds focus. */
  isFocused: boolean;
  /**
   * Whether drag-to-rearrange is enabled for this pane (drives handle affordance). It stays `true` while the layout
   * folds, where a mouse or a pen still picks the pane up, and a touch that is held (see
   * {@link TilingRenderTileProps.isTouchRearrangeEnabled}).
   */
  isRearrangeEnabled: boolean;
  /**
   * Whether this pane's drag handle keeps a touch from the browser, so that a touch can pick the pane up (with
   * `touchDrag.enable` on; with it off no touch picks a pane up). While the layout folds only a touch held for
   * `touchDrag.longPressMs` does; a swipe before that turns the fold. It is `false` where the pane can't be moved, and
   * while the layout folds with `touchDrag.enable: false`, so a touch there scrolls or swipes. Where nothing folds it
   * stays `true` whatever `touchDrag.enable` says, so the handle takes no scroll there. A custom handle should set `touch-action: pinch-zoom` (or
   * `none`, which also stops two fingers from zooming the page there) only while this is `true`, or the browser takes
   * the held finger for a scroll. Always set by the renderer; absent (a props object built by hand) counts as
   * `isRearrangeEnabled`.
   */
  isTouchRearrangeEnabled?: boolean;
  /**
   * Whether this pane is the SOURCE of an in-flight keyboard move (the keyboard
   * analog of a drag source). Drives the "MOVING" affordance.
   */
  isMoveSource: boolean;
  /**
   * When this pane is the pending move-mode DESTINATION, the edge of this pane
   * the moved source will land on (`insertLeafAdjacent` placement). `null` when
   * this pane is not the current move-mode target.
   */
  moveTargetPlacement: TilingMovePlacement | null;
  /** Whether this pane is currently maximized (fills the tiling viewport). */
  isMaximized: boolean;
  /**
   * Whether the maximize capability is enabled (controls header button
   * visibility). Whether a press on this pane would change anything is
   * `canRun({ kind: "toggle-maximize", leafId })` on the handle.
   */
  isMaximizeEnabled: boolean;
  /**
   * Toggle maximize/restore for this pane: dispatches
   * `{ kind: "toggle-maximize", leafId }`. It does what `dispatch` does, and
   * nothing where `canRun` of that command is `false`. It reads the state of
   * the call, not of the render that made it, so a callback held across
   * renders stays right.
   */
  onToggleMaximize: () => void;
  /**
   * Whether a double-click or a double tap on the title bar maximizes the pane (`maximize.titleBarDoubleClick`). The
   * renderer counts the presses `onHandlePointerDown` gets. Where no touch picks the pane up, set
   * `touch-action: manipulation` on the handle while this is `true` (`TilingDragHandle` does it), or a phone's browser
   * takes the double tap for a zoom.
   */
  isTitleBarDoubleClickEnabled?: boolean;
  /**
   * Whether the per-pane title-bar sizing control (FLEX / STATIC H / STATIC W /
   * BOTH) is enabled (`paneTitleBarControls.sizing`). Whether a press would
   * change anything is `canRun({ kind: "set-sizing", leafId, mode })`.
   */
  isTitleBarSizingEnabled: boolean;
  /**
   * Whether the per-pane title-bar directional acquire-space controls
   * (→ ← ↑ ↓) are enabled (`paneTitleBarControls.acquireSpace`): whether to
   * show them. Whether a press would change anything is `canAcquireSpace`.
   */
  isTitleBarAcquireSpaceEnabled: boolean;
  /**
   * For each direction, whether this pane's acquire-space control would
   * change anything: `canRun({ kind: "acquire-space", leafId, direction })`
   * for this render. Before the layout is measured, `true` wherever the
   * control is on. A resize that changes it re-renders the pane and tells
   * `subscribe`.
   */
  readonly canAcquireSpace: Readonly<Record<TilingFocusDirection, boolean>>;
  /** This pane's current WIDTH sizing mode (static/flexible) — drives the active control state. */
  widthSizingMode: TilingPaneSizingMode;
  /** This pane's current HEIGHT sizing mode (static/flexible) — drives the active control state. */
  heightSizingMode: TilingPaneSizingMode;
  /**
   * Set THIS pane's sizing mode: dispatches
   * `{ kind: "set-sizing", leafId, mode }`. STATIC modes pin the chosen
   * dimension(s) to the pane's current layout size (the offset size of its
   * `[data-leaf-id]` element, rounded to whole px); FLEX clears the pin and
   * returns the pane to ratio distribution. Emits via `onLayoutChange`
   * (controlled). It does what `dispatch` does: nothing where `canRun` of that
   * command is `false` (`paneTitleBarControls.sizing` is off, or the pane
   * already has that sizing).
   */
  onSetSizingMode: (mode: TilingTitleBarSizingMode) => void;
  /**
   * Claim the whole extent to the edge in `direction` for THIS pane:
   * dispatches `{ kind: "acquire-space", leafId, direction }`. Every pane in
   * that direction moves out of the way, into the space beside, at its minimum
   * size; with none there, the pane's dividers move toward that edge. Emits
   * via `onLayoutChange` (controlled). It does what `dispatch` does: nothing
   * where `canRun` of that command is `false`
   * (`paneTitleBarControls.acquireSpace` is off, or nothing would move).
   */
  onAcquireSpace: (direction: TilingFocusDirection) => void;
  /** Whether THIS pane is currently collapsed to titlebar-only. */
  isCollapsed: boolean;
  /**
   * Which dimension collapse pinned (`"width"` under a `horizontal`/
   * side-by-side parent, `"height"` under a `vertical`/stacked parent) — see
   * {@link TilingLeafNode.collapsedDimension}. `null` while `isCollapsed` is
   * `false`. A custom `renderTile` pane uses this (not a pixel-size guess) to
   * pick axis-appropriate collapsed chrome, e.g. a narrow vertical titlebar
   * for a `"width"` collapse vs. the short horizontal strip for `"height"`.
   */
  collapsedDimension: TilingDimension | null;
  /**
   * Whether the per-pane collapse control is enabled
   * (`paneTitleBarControls.collapse`): whether to show it. Whether a press on
   * this pane would change anything is `canToggleCollapse`.
   */
  isCollapseEnabled: boolean;
  /**
   * Whether a press on this pane's collapse control would change anything:
   * `canRun({ kind: "toggle-collapse", leafId })` for this render. `false`
   * with `paneTitleBarControls.collapse` off and where expanding has no room
   * for the pane (a press there changes nothing and still reports it through
   * `onPaneShort`, so a control may stay live to say why, as the default
   * tile's does). A pane in a tab group does not collapse; the answer there is
   * the router's, as everywhere. Before the layout is measured, `true`
   * wherever the control is on and the pane is outside a tab group. A resize
   * that changes it re-renders the pane and tells `subscribe`.
   */
  readonly canToggleCollapse: boolean;
  /**
   * Toggle THIS pane's collapse (titlebar-only) state. Collapse pins the
   * leaf's along-parent-axis dimension (see
   * {@link TilingLeafNode.collapsed}: `height` under a stacked parent, `width`
   * under a side-by-side parent) to the chrome extent (its body is hidden) so
   * its sibling reclaims the freed space; expand restores the pre-collapse
   * sizing. Emits via `onLayoutChange` (controlled) and fires
   * {@link TilingRendererCommonProps.onPaneCollapsedChange}. Dispatches
   * `{ kind: "toggle-collapse", leafId }`: it does what `dispatch` does, and
   * nothing where `canRun` of that command is `false`.
   */
  onToggleCollapse: () => void;
  /** The resolved drop zone under the cursor for this pane, or `null`. */
  dropZone: TilingLeafDropZone | null;
  /** The projected landing/result preview for this pane, or `null`. */
  preview: TilingLeafDropPreview | null;
  /**
   * Group context when this pane is a tabbed group's ACTIVE member (the only
   * member that renders, per the stacking contract); `null` for loose leaves.
   * See {@link TilingRenderTileGroupContext}.
   */
  readonly group: TilingRenderTileGroupContext | null;
  /**
   * Ref callback for the element that accepts a drag-to-group drop on this
   * pane (a custom chip strip, the title bar, or both — the same callback may
   * be attached to more than one element). While `grouping.enable` is on, a
   * pointer over any of those elements during a drag resolves `group-merge`
   * into this pane, on the same commit path as the built-in group tab strip:
   * a loose leaf becomes a new group `{this pane, source}` with the source
   * active; an existing group appends the source and makes it active.
   *
   * The hit is resolved before pane-body zone classification, so it wins over
   * the centre swap and over any edge band the element overlaps — the same
   * way the built-in strip wins over the group body. Pixels the element does
   * not cover keep the body partition (edge bands stay `edge-insert`, the
   * centre stays `swap`). One exception: an element that is a title bar (it
   * starts within 4 px of the pane's top and spans at least 60 % of its width)
   * declares the whole head row, full width, from the pane's top to the
   * element's bottom. The built-in strip is checked first when both
   * contain the point. Ineligible hits (this pane is the drag source, or the
   * source is already a member of this pane's group) fall through to that
   * body partition.
   *
   * Gated by `grouping.enable`. Works with `showGroupTabStrip` either way.
   *
   * Take it out of the args before use: React's `react-hooks/refs` lint rule
   * reads a field named `…Ref` as a ref and then reports every other field of
   * the same object read during render.
   *
   * @example
   * ```tsx
   * const { groupDropTargetRef } = args;
   * <header ref={groupDropTargetRef} onPointerDown={args.onHandlePointerDown}>
   *   {args.tile.title}
   * </header>
   * ```
   */
  readonly groupDropTargetRef: React.RefCallback<HTMLElement | null>;
  /**
   * Establish single focus on this pane (and clear any in-progress
   * multi-selection). Wire to the pane root's `onFocus`. The renderer reads the
   * focus event's `target`: when a multi-selection is active and focus landed on
   * a header CONTROL button (Group / maximize), it is a no-op, so a click on the
   * Group button is not nullified by the button stealing focus first.
   */
  onFocus: (event?: React.SyntheticEvent<HTMLElement>) => void;
  /**
   * Whether the Alt/Opt+click header multi-selection feature is live
   * (`paneSwitching.multiSelectGrouping` AND the `grouping` capability). When
   * `false`, the header click handler must treat a modified click as a plain
   * click and never render the Group control.
   */
  isMultiSelectGroupingEnabled: boolean;
  /**
   * Whether this pane's entry is in the multi-selection: the pane itself when
   * it is a loose pane, its whole group when it is a group member (a member is
   * never in the set on its own).
   */
  isMultiSelected: boolean;
  /**
   * What `group-multi-selection` would do with the multi-selection now (the
   * same value on every pane, and `TilingCommandHandle.multiSelection().action`):
   * `{ kind: "group" }` (two or more loose panes become one new group),
   * `{ kind: "add-to-group" }` (one group plus loose panes: the panes join the
   * group as tabs), `{ kind: "unavailable", reason: "several-groups" }` (two or
   * more groups: groups never merge, nothing changes), or `null` (fewer than two
   * entries, or multi-selection is off). `"group"` and `"add-to-group"` are
   * exactly the values for which dispatching the command changes the layout.
   * It replaces the boolean `canGroupMultiSelection`, which was true where this
   * is `"group"` or `"add-to-group"`.
   */
  readonly multiSelectionAction: MultiSelectionAction | null;
  /**
   * How many entries (loose panes and whole groups) are in the
   * multi-selection of the active workspace. `0` when the set is empty. The
   * same count is reported on every pane of that workspace, including panes
   * that are not themselves selected, so a host can show a Cancel control when
   * the count is `1`. Inactive retained panes report `0`.
   */
  readonly multiSelectionCount: number;
  /**
   * Toggle this pane's entry in or out of the multi-selection: the pane when
   * it is loose, its whole group when it is a group member. Wire to an
   * Alt/Opt+click on the pane header or to a selection control in it. Does
   * not change focus.
   */
  onToggleMultiSelect: () => void;
  /**
   * Dispatch `{ kind: "group-multi-selection", host: clickedLeafId }`: pass
   * this pane's `leafId`. With two or more loose panes they become one group
   * in the clicked pane's slot (when it is one of them), with it as the active
   * tab; with one group and loose panes the panes join the group; see
   * {@link MultiSelectionAction}. The selection is cleared only when the
   * layout changed. Wire to the Group control.
   */
  onGroupMultiSelection: (clickedLeafId: string) => void;
  /**
   * Clear the whole multi-selection set (all panes): dispatches
   * `{ kind: "clear-multi-selection" }`, as Escape does. No-op when the set is
   * empty or the feature is off. Wire to a host "Cancel" control.
   */
  readonly onClearMultiSelection: () => void;
  /**
   * Pointer-Events drag pickup on the pane's drag handle (the title-bar grip).
   * Wire this to the handle's `onPointerDown`; the renderer arms the drag FSM,
   * crosses the pickup threshold, and takes pointer capture on a stable element
   * so reflow moving panes under the cursor can never lose or hijack the drag.
   * Replaces the former HTML5 `draggable` + `onDragStart`/`onDragEnd` plumbing.
   */
  onHandlePointerDown: (event: React.PointerEvent<HTMLElement>) => void;
  /** Pre-drag hover telemetry (drop-intent hit-log); inert while a drag is in flight. */
  onPointerMove: (event: React.PointerEvent<HTMLElement>) => void;
  /** Clears this pane's hover telemetry when the pointer leaves it. */
  onPointerLeave: (event: React.PointerEvent<HTMLElement>) => void;
}

/**
 * The INTERNAL superset of {@link TilingRenderTileProps} the renderer builds for
 * its own default pane (`DefaultTilingTile`). It carries the consumer contract
 * PLUS the debug / observability fields (drop-intent debug labels, hit-zone
 * geometry, observability overlay colors) that the built-in pane and the
 * `/devtools` observability panel consume to paint their overlays. These fields
 * are deliberately OFF the consumer {@link TilingRenderTileProps} contract: a
 * custom `renderTile` never receives them, keeping the public pane args clean.
 *
 * @internal
 */
export interface TilingDefaultTileProps extends TilingRenderTileProps {
  /**
   * How the default tile draws the controls that follow the command router's verdict for this pane (the acquire-space
   * arrows, collapse). A custom `renderTile` is not given this: it asks `handle.canRun`.
   */
  paneControls: TilingPaneControlsAvailability;
  /**
   * Whether a touch on the title bar can pick the pane up (see {@link TilingRenderTileProps.isTouchRearrangeEnabled}).
   * The title bar's `touch-action: pinch-zoom` follows it.
   */
  isTouchRearrangeEnabled: boolean;
  /** Human-readable drop-intent resolution path (debug overlay), or `null`. */
  dropIntentDebugPath: string | null;
  /** The resolved drop action for the debug overlay, or `null`. */
  dropIntentDebugAction: TilingDropAction | null;
  /** Whether translucent projected landing overlays are shown. */
  showDropPreviewOverlays: boolean;
  /** Whether drop border hints are painted on candidate panes. */
  showDropBorderHints: boolean;
  /** Whether the translucent drop-intent background tint is shown. */
  showDropIntentTranslucentBg: boolean;
  /** Whether the drop-intent debug overlay is shown. */
  showDropIntentDebug: boolean;
  /**
   * Center swap-zone fraction of the adjustable drop hit-zone geometry. Drives
   * the per-pane drop-intent hint overlay's clip-paths so the drawn hint tracks
   * the operator-tuned `centerRatio` (keeping it consistent with the resolver
   * and the `PaneHitZoneOverlay`). Default `0.34`.
   */
  dropHitZoneCenterRatio: number;
  /**
   * Per-axis HORIZONTAL swap-zone fraction for the per-pane drop-intent hint
   * overlay clip-paths (the X boundaries). Equals `dropHitZoneCenterRatio` when
   * no per-axis override diverges them. Default `0.34`.
   */
  dropHitZoneCenterRatioX: number;
  /** Per-axis VERTICAL swap-zone fraction for the per-pane drop hint overlay (the Y boundaries). Default `0.34`. */
  dropHitZoneCenterRatioY: number;
  /** Opacity `[0, 1]` for the pane hit-zone debug overlay. */
  paneHitZonesAlpha: number;
  /** Per-pane hit-zone overlay debug state, or `null` when not shown. */
  paneHitZoneDebug: TilingPaneHitZoneOverlayDebugState | null;
  /** Resolved observability overlay colors (hex) for this pane's overlays. */
  observabilityColors: TilingObservabilityColorConfig;
  /** Per-subject observability overlay visibility toggles. */
  observabilityColorEnables: TilingObservabilityColorEnableConfig;
}

/** The five drop regions of a pane: a central swap zone plus four insert edges. */
export type TilingLeafDropZone = "center" | "left" | "right" | "top" | "bottom";
/**
 * Resolved pane-body render decision:
 * - `"render-content"` — paint the tile body. Also resolved for a COLLAPSED
 *   pane under the default `collapseBodyMode: "keep-mounted"`
 *   — {@link TilingPaneBody} still visually hides it via its own independent
 *   `display: none` gate.
 * - `"render-empty"` — body removed from the tree (content toggle off, OR a
 *   collapsed pane under `collapseBodyMode: "unmount"`).
 * - `"render-reservation"` — the empty place a held pane keeps in the tree
 *   during a live drag (the renderer paints it itself; a `renderTile` never
 *   receives it).
 */
export type TilingPaneBodyRenderMode =
  | "render-content"
  | "render-empty"
  | "render-reservation";
/** Which edge of a target pane an inserted/moved pane lands on. */
export type TilingMovePlacement = "left" | "right" | "top" | "bottom";
/** A directional focus / move target relative to the current pane. */
export type TilingFocusDirection = "left" | "right" | "up" | "down";
/** Which side of a preview a shadow represents (drag source vs drop target). */
export type TilingLeafPreviewRole = "drag-source-landing-shadow" | "drop-target-result-shadow";
/** Whether a preview depicts a swap, an edge-insert, or a group-merge result. */
export type TilingLeafPreviewMode = "swap" | "edge-insert" | "group-merge";
/**
 * The `"split-container-insert"` member of {@link TilingDropAction}.
 *
 * @deprecated No drop produces it. It stays in {@link TilingDropAction} until
 * the next breaking release removes it; code that branches on it can drop the
 * branch now.
 */
export type TilingDropActionSplitContainerInsert = "split-container-insert";

/**
 * The outcome a drop resolves to: exchange tiles (`"swap"`), insert at an edge
 * (`"edge-insert"`), merge into a tabbed group (`"group-merge"`), or no valid
 * action (`"none"`).
 *
 * `"split-container-insert"` ({@link TilingDropActionSplitContainerInsert}) is
 * deprecated: no drop produces it.
 */
export type TilingDropAction =
  | "swap"
  | "edge-insert"
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- the deprecated member stays in the union until a major release removes it
  | TilingDropActionSplitContainerInsert
  | "group-merge"
  | "none";

/** Snapshot of the tuning knobs that shaped a drop-intent resolution. */
export interface TilingDropIntentTuningState {
  /** Symmetric center swap-zone fraction in effect. */
  centerRatio: number;
  /** Edge threshold fraction derived from the center ratio. */
  edgeThresholdRatio: number;
  /** `window.devicePixelRatio` the geometry snapped to. */
  devicePixelRatio: number;
}

/** Full diagnostic snapshot of a single drop-intent resolution (observability). */
export interface TilingDropIntentDebugState {
  /** The hovered leaf this resolution targets. */
  leafId: string;
  /** The resolved drop zone under the cursor. */
  zone: TilingLeafDropZone;
  /** The resolved drop action. */
  action: TilingDropAction;
  /** The nearest edge the cursor points toward (pre-fallback). */
  dominantEdge: Exclude<TilingLeafDropZone, "center">;
  /** The edge finally selected after fallbacks, or `null`. */
  finalEdge: Exclude<TilingLeafDropZone, "center"> | null;
  /** Why the dominant edge was replaced by a fallback, or `null`. */
  fallbackReason: string | null;
  /** Why the action was blocked, or `null` when unblocked. */
  blockedReason: string | null;
  /** Split axes from the root to the target, describing the containment path. */
  axisPath: ReadonlyArray<TilingSplitAxis>;
  /** Edge threshold fraction in effect. */
  edgeThresholdRatio: number;
  /** Center rectangle width (CSS px), or `null` when unmeasured. */
  centerRectWidthPx: number | null;
  /** Center rectangle height (CSS px), or `null` when unmeasured. */
  centerRectHeightPx: number | null;
  /** Cursor distance to the center rectangle (CSS px), or `null`. */
  centerDistancePx: number | null;
  /** Cursor distance to the nearest edge (CSS px), or `null`. */
  nearestEdgeDistancePx: number | null;
  /** Pane-local cursor X (CSS px), or `null`. */
  paneLocalX: number | null;
  /** Pane-local cursor Y (CSS px), or `null`. */
  paneLocalY: number | null;
  /** The ancestor split chosen for a split-container insert, or `null`. */
  targetSplitId: string | null;
  /** Which child slot of that split the insert targets, or `null`. */
  targetSplitPlacement: "first" | "second" | null;
  /** The edge zone selected on the chosen split, or `null`. */
  selectedSplitZone: Exclude<TilingLeafDropZone, "center"> | null;
  /** Cursor distance to the selected split edge (CSS px), or `null`. */
  selectedSplitDistancePx: number | null;
  /** Reasons candidate splits were rejected during resolution. */
  rejectedSplitReasons: ReadonlyArray<string>;
  /** The tuning knobs that shaped this resolution. */
  tuning: TilingDropIntentTuningState;
}

/** Per-edge validity diagnostic for the live drag hit-log. */
export interface TilingLiveHitEdgeDebugState {
  /** The edge zone this diagnostic describes. */
  zone: Exclude<TilingLeafDropZone, "center">;
  /** Whether an insert on this edge is currently valid. */
  isValid: boolean;
  /** Why the edge was rejected, or `null` when valid. */
  rejectionReason: string | null;
}

/** A cursor position in viewport (client) coordinates. */
export interface TilingViewportCursorState {
  /** Client X (CSS px). */
  x: number;
  /** Client Y (CSS px). */
  y: number;
}

/**
 * Live drag/hover hit-log snapshot streamed via `onLiveHitLogChange` — the
 * observability feed the `/devtools` panel renders. `null` when there is no
 * active hover/drag.
 */
export interface TilingLiveHitLogState {
  /** The leaf currently under the cursor. */
  hoveredLeafId: string;
  /** The pre-drag hover source leaf, or `null`. */
  sourceLeafId: string | null;
  /** The in-flight drag source leaf, or `null` when not dragging. */
  dragSourceLeafId: string | null;
  /** Current cursor position (client coords). */
  cursorViewport: TilingViewportCursorState;
  /** Measured footprint of the hover source pane, or `null`. */
  sourcePaneFootprint: TilingPaneFootprint | null;
  /** Measured footprint of the drag source pane, or `null`. */
  dragSourcePaneFootprint: TilingPaneFootprint | null;
  /** Whether a drag is currently in flight. */
  isDragging: boolean;
  /** The resolver's zone under the cursor, or `"none"`. */
  resolverZone: TilingLeafDropZone | "none";
  /** Symmetric center swap-zone fraction in effect. */
  centerRatio: number;
  /** Edge threshold fraction in effect. */
  edgeThresholdRatio: number;
  /** Center rectangle width (CSS px). */
  centerRectWidthPx: number;
  /** Center rectangle height (CSS px). */
  centerRectHeightPx: number;
  /** Whether the center (swap) zone is currently a valid target. */
  centerIsValid: boolean;
  /** Why the center zone is blocked, or `null`. */
  centerBlockedReason: string | null;
  /** Per-edge validity diagnostics for the four insert edges. */
  edgeDiagnostics: ReadonlyArray<TilingLiveHitEdgeDebugState>;
  /** The full resolved drop-intent snapshot, or `null`. */
  intent: TilingDropIntentDebugState | null;
  /**
   * The leaf at the place the drop lands on, as it was before the drop (swap target or edge-insert source). After a
   * swap that leaf has moved to the dragged pane's old place; the pane that landed is the dragged pane's leaf, which
   * takes the focus.
   */
  landingLeafId?: string | null;
  /** Resolved drop action for the active hover target (observability). */
  presentationDropAction?: TilingDropAction | null;
}

/** Per-edge validity candidate for the pane hit-zone overlay. */
export interface TilingPaneHitZoneCandidateDebugState {
  /** The edge zone this candidate describes. */
  zone: Exclude<TilingLeafDropZone, "center">;
  /** Whether an insert on this edge is currently valid. */
  isValid: boolean;
  /** Why the edge was rejected, or `null` when valid. */
  rejectionReason: string | null;
}

/** Per-pane hit-zone overlay state driving the five-region debug visualization. */
export interface TilingPaneHitZoneOverlayDebugState {
  /** The leaf this overlay is drawn over. */
  leafId: string;
  /** The active drag source leaf, or `null`. */
  dragSourceLeafId: string | null;
  /** Symmetric center swap-zone fraction. */
  centerRatio: number;
  /** Per-axis HORIZONTAL swap-zone fraction (drives the X clip-path boundaries). */
  centerRatioX: number;
  /** Per-axis VERTICAL swap-zone fraction (drives the Y clip-path boundaries). */
  centerRatioY: number;
  /** Center rectangle width (CSS px). */
  centerRectWidthPx: number;
  /** Center rectangle height (CSS px). */
  centerRectHeightPx: number;
  /**
   * The center rectangle's inset from each pane edge (percent of the pane), as the drag's hit has it: a run neighbor's
   * swap is off-center or reaches an edge where a side is gone. Omitted: centered, from `centerRatioX` / `centerRatioY`.
   */
  centerInsetPercent?: { left: number; top: number; right: number; bottom: number };
  /** Whether the center (swap) zone is a valid target. */
  centerIsValid: boolean;
  /** Why the center zone is blocked, or `null`. */
  centerBlockedReason: string | null;
  /** Per-edge validity candidates for the four insert edges. */
  edgeCandidates: ReadonlyArray<TilingPaneHitZoneCandidateDebugState>;
}

/** A projected landing/result preview shown on a pane during a drag. */
export interface TilingLeafDropPreview {
  /** Whether this preview is the drag-source landing or the drop-target result. */
  role: TilingLeafPreviewRole;
  /** Whether the preview depicts a swap, an edge-insert, or a group-merge. */
  mode: TilingLeafPreviewMode;
  /** The drop zone the preview corresponds to. */
  zone: TilingLeafDropZone;
  /** The other leaf involved (swap counterpart or insert neighbor). */
  partnerLeafId: string;
}

/**
 * Where a leaf is seated when it enters a tree — the placement vocabulary the
 * workspace-set ops (`moveLeafToWorkspace`, `showInWorkspace`, orphan repair)
 * and the engine's `insertLeafInto` share. Each variant maps onto one existing
 * tree reducer's insert half:
 *
 * - `root` — a new root-level split on the current root's axis, the leaf on
 *   `side` (`moveLeafToRoot`). The one placement that exists in every tree;
 *   the default is `{ kind: "root", side: "second" }` (reading order: last).
 * - `adjacent` — beside `targetLeafId` on `placement`'s side, wrapping both in
 *   a new split (`insertLeafAdjacent`).
 * - `split-container` — into the existing split `splitId` on `side`
 *   (`moveLeafToSplitContainer`).
 * - `group` — appended as the active member of group `groupId`
 *   (`addLeafToGroup`).
 * - `region` — beside the reading-order first (`start`) or last (`end`) leaf
 *   of the destination tree: `left` of the first / `right` of the last, via
 *   the same path `adjacent` uses (`insertLeafAdjacent`). Reading order is
 *   the flatten `queryWorkspaceSet(set).leafIds(workspaceId)` returns (group
 *   members in tab order). When that neighbour is a group member, the group
 *   itself is the seat neighbour — wrap the group, do not enter it.
 *
 * A placement whose target (leaf / split / group id) is absent from the
 * destination tree falls back to `{ kind: "root", side: "second" }`; a `null`
 * destination becomes the bare leaf. `TILING_DEFAULT_WORKSPACE_PLACEMENT`
 * stays `{ kind: "root", side: "second" }`.
 */
export type TilingWorkspacePlacement =
  | { readonly kind: "root"; readonly side: "first" | "second" }
  | {
      readonly kind: "adjacent";
      readonly targetLeafId: string;
      readonly placement: TilingMovePlacement;
    }
  | {
      readonly kind: "split-container";
      readonly splitId: string;
      readonly side: "first" | "second";
    }
  | { readonly kind: "group"; readonly groupId: string }
  | { readonly kind: "region"; readonly region: "start" | "end" };

/** Options controlling how `insertLeafAdjacent` places an inserted leaf. */
export interface TilingInsertionOptions {
  /** When `true`, reuse the parent split's axis instead of the placement axis. */
  preserveParentSplitAxis: boolean;
  /** Ratio `[0, 1]` allotted to the inserted leaf in the new split. */
  splitRatio: number;
}

/** A measured pane rectangle in client coordinates (CSS px). */
export interface TilingPaneFootprint {
  /** Left edge (client X). */
  left: number;
  /** Top edge (client Y). */
  top: number;
  /** Width (CSS px). */
  width: number;
  /** Height (CSS px). */
  height: number;
}

/**
 * Projected-overlay subject taxonomy.
 *
 * - `source` — the dragged pane; projected landing `S'` is where the source
 *   content lands. On a SWAP this is the cell UNDER THE CURSOR (the target
 *   leaf's cell), where `swapLeafTiles` puts the source's own leaf; on an
 *   edge-insert it is the relocated source cell. Either way the overlay names
 *   the source's leaf.
 * - `target` — the pane under the cursor / drop site; projected landing `T'` is
 *   where the target content lands. Only displaced on a SWAP (it lands in the
 *   source's old cell); a pure insert/move produces no `target` overlay.
 * - `successor` — the source's former sibling subtree, promoted into the
 *   source's VACATED cell on an insert/move as it absorbs the released space.
 * @internal
 */
export type TilingProjectedLandingSubject = "source" | "target" | "successor";

/** @internal */
export interface TilingProjectedLandingOverlay {
  subject: TilingProjectedLandingSubject;
  leafId: string;
  footprint: TilingPaneFootprint;
}

/**
 * Hex colors for the drag/drop observability overlays (borders, projected
 * landing fills, and hit-zone tints). Consumed by the renderer overlays and the
 * `/devtools` observability panel; see `TILING_OBSERVABILITY_COLOR_DEFAULTS`.
 */
export interface TilingObservabilityColorConfig {
  /** Border color of the drag source pane. */
  dragSourceBorderColorHex: string;
  /** Border color of the drag target pane. */
  dragTargetBorderColorHex: string;
  /** Border color of the projected source (S') landing. */
  projectedSourceBorderColorHex: string;
  /** Border color of the projected target (T') landing. */
  projectedTargetBorderColorHex: string;
  /** Border color of the projected successor landing. */
  projectedSuccessorBorderColorHex: string;
  /** Fill color of the projected source (S') landing. */
  projectedSourceFillColorHex: string;
  /** Fill color of the projected target (T') landing. */
  projectedTargetFillColorHex: string;
  /** Fill color of the projected successor landing. */
  projectedSuccessorFillColorHex: string;
  /** Tint of the left insert hit zone. */
  hitZoneLeftColorHex: string;
  /** Tint of the right insert hit zone. */
  hitZoneRightColorHex: string;
  /** Tint of the top insert hit zone. */
  hitZoneTopColorHex: string;
  /** Tint of the bottom insert hit zone. */
  hitZoneBottomColorHex: string;
  /** Tint of the center swap hit zone. */
  hitZoneCenterColorHex: string;
  /** Tint applied when a hit zone is blocked. */
  hitZoneBlockedColorHex: string;
}

/** Per-subject overlay/border visibility toggles for the observability panel. */
export interface TilingObservabilityColorEnableConfig {
  /** Whether the drag source border overlay is drawn. */
  dragSourceBorderEnabled: boolean;
  /** Whether the drag target border overlay is drawn. */
  dragTargetBorderEnabled: boolean;
  /** Whether the projected source (S') border overlay is drawn. */
  projectedSourceBorderEnabled: boolean;
  /** Whether the projected target (T') border overlay is drawn. */
  projectedTargetBorderEnabled: boolean;
  /** Whether the projected source (S') fill overlay is drawn. */
  projectedSourceFillEnabled: boolean;
  /** Whether the projected target (T') fill overlay is drawn. */
  projectedTargetFillEnabled: boolean;
  /** Whether the projected successor border overlay is drawn. */
  projectedSuccessorBorderEnabled: boolean;
  /** Whether the projected successor fill overlay is drawn. */
  projectedSuccessorFillEnabled: boolean;
}

/**
 * How the renderer handles native user-agent focus outlines on its own chrome
 * (pane roots `[data-leaf-id]`, tabs, header buttons/links inside
 * `.hpt-root`). The renderer injects a stylesheet SCOPED to `.hpt-root`, so it
 * never touches app chrome outside the tiling tree.
 *
 * - `"suppress"` (default): inject the scoped stylesheet that removes UA focus
 *   outlines (and tap-highlight) on hypr chrome. Hypr paints its own focus
 *   affordance (theme border/frame), so the raw UA `:focus-visible` ring — which
 *   a bare Shift/modifier keypress can promote on an already-focused pane — is
 *   redundant and visually noisy. This is the historical default.
 * - `"native"`: do NOT inject the suppression rules; native UA focus outlines
 *   are preserved on hypr chrome. Pick this for a fully keyboard-accessible
 *   default that relies on the browser focus ring. (Theme token classes such as
 *   `outline-none` on the pane surface are authored in the `theme` object and
 *   are controlled there, independently of this switch.)
 *
 * @public
 */
export type TilingChromeFocusOutline = "suppress" | "native";

/**
 * Pane identity binding — WHICH React instance renders a tile, and whether it
 * survives the tile's slot moving in the split tree.
 *
 * - `"slot"` — a pane is rendered in place at its leaf's tree position. React
 *   reconciles the recursive split tree POSITIONALLY, so any edit that moves a
 *   leaf to a different branch (an insert drop, a group fold, a master-stack
 *   reorder) unmounts the pane at the old position and mounts a fresh instance
 *   at the new one; a swap keeps both instances but hands each the OTHER tile's
 *   props. Host content re-initializes (the "loading flash" after a drop). This
 *   is the legacy behavior and the only SSR-faithful one (server HTML carries
 *   the pane content in-slot).
 * - `"stable"` — panes are rendered ONCE each in a hidden, tile-keyed pool and
 *   their DOM node is RELOCATED into whichever slot currently shows their tile
 *   (a layout-effect `insertBefore`, never a React re-parent). The React
 *   instance — hooks, state, refs, subscriptions — is the same object through
 *   drag → drop → settle and every other tree edit; only the DOM parent
 *   changes. The browser resets the scroll offset of a node that is removed and
 *   inserted again, so the renderer reads the offsets of the pane's scrollers
 *   (its root and any scrollable descendant) before each commit and writes back,
 *   before paint and instantly, every offset the move reset; the write fires
 *   `scroll` events at those scrollers like any scroll. An offset the pane set
 *   itself is left alone, except a scroller it scrolls to 0 in a layout effect
 *   in a commit that rearranges panes (it gets its earlier offset back; scroll
 *   in `useEffect` instead). The pane's own layout effects in that commit read
 *   0. Not kept: scrollers inside a shadow root or an iframe; a scroller
 *   scrolled by code in the same frame as the move (a scroller is known from
 *   its `scroll` events); a scroller hidden by a `display: none` of its own
 *   when the pane moves. Where the browser has `Element.moveBefore` (Chrome and
 *   Edge 133+, Firefox 144+, and their current Android versions) every move the
 *   renderer makes uses it, and a pane is taken out
 *   of an element React is about to delete before it is deleted, so an iframe in
 *   the pane keeps its page and keyboard focus inside it stays. Not a reorder of
 *   keyed siblings React makes itself (a master-stack reorder): the iframe
 *   reloads there in every browser. Without `moveBefore` (Safari, every browser
 *   on iOS) a moved iframe reloads; focus falls to the body and the renderer
 *   puts it back on the same element after the commit (a touch drag: on the
 *   pane root). Feature detection, not an option. Measured in Chromium. During a live drag the same node moves into the
 *   lifted wrapper the pointer holds and back into the tree on the drop.
 *   A pane the frame doesn't show (another pane maximized, a group's inactive
 *   tab, a folded side) stays mounted in its own place, hidden by display, so
 *   nothing moves and nothing reloads; `isHidden` tells it (see
 *   {@link TilingRenderTileProps.isHidden}). It unmounts only when its tile
 *   leaves the layout; a pane never shown is not mounted.
 *   Passed explicitly to a server-rendered renderer, its server HTML carries
 *   EMPTY slots (content is placed on the client).
 * - `"auto"` (default) — `"stable"` on a client-only mount (and for a
 *   renderer mounted later on a hydrated page). On a server-rendered page it
 *   is `"slot"` on the server and in the hydration render, so the HTML carries
 *   every pane's body and hydration matches it, and switches to `"stable"`
 *   inside the hydration commit, before paint and before any input event.
 *   The cost: each pane mounts twice at load. Its effects run twice (a fetch
 *   on mount is sent twice, an iframe loads twice), and what the visitor did
 *   inside a pane before the script loaded (a scroll offset, typed text in an
 *   uncontrolled input, a selection) is lost at the switch. Keyboard focus
 *   inside a pane moves to the new pane's root when that root can take focus
 *   (it has a `tabIndex`, as `TilingPaneRoot`'s does). A pane can tell the two
 *   mounts apart: `useSyncExternalStore(subscribe, () => true, () => false)`
 *   reads `false` in the server-rendered mount and `true` in the one that
 *   stays. A pane that suspends during the switch render shows its nearest
 *   Suspense fallback for that render.
 *
 * A change of the mode at run time is honoured and remounts every pane once.
 */
export type TilingPaneIdentityMode = "auto" | "stable" | "slot";

/**
 * Host node for the renderer's `position: fixed` custom drag cursor. An
 * element, `null` (fall back to `document.body`),
 * or a thunk evaluated every render so a late-mounted container (ref /
 * callback) is picked up without remounting the renderer. See
 * {@link TilingRendererCommonProps.overlayPortalContainer} for the containing-block
 * caveat, SSR `null`, and stacking-context z-index note.
 *
 * @public
 */
export type TilingOverlayPortalContainer =
  | HTMLElement
  | null
  | (() => HTMLElement | null);

/**
 * The payload of {@link TilingRendererCommonProps.onPaneCollapsedChange}: which leaf
 * changed collapse state and its NEW state. Emitted after the collapse edit is
 * reported via `onLayoutChange`, so a host reacting here (e.g. retitling the
 * pane) reads a consistent post-edit world.
 */
export interface TilingPaneCollapsedChangeEvent {
  /** The leaf node id whose collapse state changed. */
  readonly leafId: string;
  /** The leaf's new collapse state — `true` collapsed to titlebar-only, `false` expanded. */
  readonly collapsed: boolean;
}

/**
 * A pane that comes up smaller than what it is owed: its least size, or its size before the change where that is
 * smaller. Reported by {@link TilingPaneShortEvent}.
 */
export interface TilingPaneFit {
  /** Always `"fit"`: the shortfall is one of room. */
  readonly code: "fit";
  /** The pane that comes up short: its tile id (`TilingLeafNode.tileId`), not its leaf id. */
  readonly pane: string;
  /** `"width"` or `"height"`: the dimension it is short along, width first where both fall short. */
  readonly dimension: "width" | "height";
  /** What the pane is owed in that dimension, px. */
  readonly needs: number;
  /** What the change's layout gives it there, px. */
  readonly gets: number;
}

/**
 * The payload of {@link TilingRendererCommonProps.onPaneShort}: a pane came up
 * short of its least size, once per request.
 *
 * - `cause: "expand"`: an expand (the title-bar control, a key, a `dispatch`,
 *   or the divider between two collapsed panes, which may report both) where
 *   the pane opened under its least size (`applied: true`) or stayed collapsed
 *   because it would get no more than its title bar (`applied: false`).
 * - `cause: "drop"`: a drop released where it would leave a pane under what it
 *   is owed, so nothing changed (`applied` is always `false`). Reported on the
 *   release only, never while the pane is held.
 *
 * `leafId` is the pane acted on (the one expanded, or the one dragged);
 * `short.pane` is the tile that comes up short, with the `dimension` it is
 * short along, what it `needs` and what it `gets` (px). Never reported for an
 * expand that gets its least size, an accepted drop, or a drop refused for a
 * reason other than room.
 */
export interface TilingPaneShortEvent {
  /** What asked for the change. */
  readonly cause: "expand" | "drop";
  /** The leaf acted on: the one expanded, or the one dragged. */
  readonly leafId: string;
  /** `true` where the change was made and the pane is cramped; `false` where nothing changed. */
  readonly applied: boolean;
  /** The pane that comes up short (a tile id), along which dimension, and by how much. */
  readonly short: TilingPaneFit;
}

/**
 * Props for the {@link TilingRenderer} component in SINGLE-LAYOUT mode — the
 * full controlled-component surface. `layout` + `tiles` + `config` +
 * `onLayoutChange` are the four required props; everything else is optional
 * and resolves to a documented default. The mode-independent part is
 * {@link TilingRendererCommonProps}; the workspace-set alternative is
 * {@link TilingRendererWorkspaceSetProps}.
 *
 * @remarks
 * The renderer is a CONTROLLED component: you hold the layout tree in state and
 * apply every edit it reports through `onLayoutChange`. Focus, maximize, theme,
 * and accent can each be left uncontrolled (renderer-managed) or lifted into
 * your state via the matching `on*Change` callback. Interaction behavior is
 * tuned entirely through the single `interaction` prop
 * ({@link TilingInteractionCapabilities}). This surface is debug-free: the
 * drag/drop observability overlays, hit-zone visualizations, and telemetry
 * feeds are a devtools concern, exposed through `TilingRendererObservabilityProps`
 * on the `@n-uf/hypr-tiling/devtools` entry rather than here.
 *
 * @example
 * ```tsx
 * const [layout, setLayout] = useState<TilingLayoutNode>(initialLayout);
 * return (
 *   <TilingRenderer
 *     layout={layout}
 *     tiles={tiles}
 *     config={DEFAULT_TILING_LAYOUT_CONFIG}
 *     onLayoutChange={setLayout}
 *   />
 * );
 * ```
 *
 * @see {@link TilingRenderer}
 * @see {@link TilingInteractionCapabilities}
 */
export interface TilingRendererProps extends TilingRendererCommonProps {
  /** The controlled layout tree to render. Apply every reported edit back here. */
  layout: TilingLayoutNode;
  /** Called with the next layout tree whenever the renderer edits it (controlled). */
  onLayoutChange: (layout: TilingLayoutNode) => void;
}

/**
 * Props for {@link TilingRenderer} in WORKSPACE-SET mode: the host holds a
 * {@link TilingWorkspaceSet} and the renderer paints the ACTIVE workspace's
 * tree. Every tree edit is reported as a whole next set through
 * `onWorkspacesChange` (the active workspace's `layout` replaced via
 * `setWorkspaceLayout`), so the host reducer stays a single `set → set` step.
 *
 * @remarks
 * Switching `workspaces.activeId` does NOT remount panes whose leaf exists in
 * both workspaces (stable pane identity keys on the leaf/tile id, not the
 * workspace). A workspace comes back as you left it: the renderer remembers
 * what each workspace last drew, its focused pane and its maximized pane (or
 * none), for both kinds of host (`_agent/workspace-set-concept.md`, decision
 * 6). On arriving at a workspace, a held `focusedLeafId` / `maximizedLeafId`
 * the host did not change in that render is replaced by what the workspace
 * remembers, where that can still be drawn, and reported once, before paint,
 * with the reason `"switch"`; where it remembers no focus, a focus that can be
 * drawn there is kept (a stale one gets the first pane), and a maximize is
 * never carried in from another workspace. A value set in the same
 * render as the switch is the host's choice and wins. The memory lasts while
 * the renderer is mounted. A drag in flight when the active workspace changes
 * is cancelled.
 *
 * A {@link TilingWorkspaceTabDragHover} in `externalDragHover` settles the drag
 * natively: on release the renderer applies `moveLeafToWorkspace` and reports
 * the next set — no host `onExternalDrop` needed for tab drops.
 *
 * @example
 * ```tsx
 * const [set, setSet] = useState<TilingWorkspaceSet>(() => workspaceSetOfLayout(initialLayout));
 * return (
 *   <TilingRenderer
 *     workspaces={set}
 *     onWorkspacesChange={setSet}
 *     tiles={tiles}
 *     config={DEFAULT_TILING_LAYOUT_CONFIG}
 *   />
 * );
 * ```
 */
export interface TilingRendererWorkspaceSetProps extends TilingRendererCommonProps {
  /** The controlled workspace set. The `activeId` workspace's tree is rendered. */
  workspaces: TilingWorkspaceSet;
  /** Called with the next set whenever the renderer edits a tree or moves a leaf. */
  onWorkspacesChange: (workspaces: TilingWorkspaceSet) => void;
  /**
   * Notified after a drag settled on a workspace tab and the leaf was moved
   * (the moved set has already been reported through `onWorkspacesChange`).
   * `fromWorkspaceId` is the workspace that was active when the drag started.
   * With `interaction.workspaces.followMovedLeaf: true` the reported set is
   * already switched to `toWorkspaceId` — do not switch again from here; a
   * second commit would paint the leaf seated only in an inactive workspace
   * first (a remount under `inactiveWorkspaces: "unmount"`).
   */
  onMoveLeaf?: (leafId: string, fromWorkspaceId: string, toWorkspaceId: string) => void;
  /**
   * Rendered inside the tiling root while the active workspace's `layout` is
   * `null` (empty workspace). Undefined → an empty root element.
   */
  renderEmptyWorkspace?: (workspace: TilingWorkspace) => React.ReactNode;
  /**
   * Fired beside {@link TilingRendererWorkspaceSetProps.onWorkspacesChange}
   * whenever `activeId` changes through the renderer. `via` is `"key"` for a
   * keymap binding, `"command"` for an imperative `dispatch`, `"reveal"` for
   * `reveal-tile`, `"swipe"` for a trackpad / touch swipe
   * (`interaction.workspaces.switch`), `"spring-load"` for a spring-loaded
   * tab drop (`interaction.workspaces.springLoad`; fired beside
   * {@link TilingRendererWorkspaceSetProps.onMoveLeaf}), `"tab-drop"` for a
   * plain tab release with `followMovedLeaf: true` (move + switch in one
   * `onWorkspacesChange`; do not switch again from `onMoveLeaf`). `"tab"` is
   * reserved for a host tab strip that routes through the same dispatch path
   * (a strip that calls `switch-workspace` is reported as `"command"`).
   */
  onWorkspaceSwitch?: (event: TilingWorkspaceSwitchEvent) => void;
  /**
   * What the renderer does with a pool tile that no workspace seats (and with
   * a seated tile the pool no longer contains). In set mode
   * {@link TilingRendererCommonProps.tiles} is the WHOLE tile pool and coverage
   * is judged set-wide — the active tree only heals the tiles it seats itself,
   * so a tile seated only in an inactive workspace is never pulled into the
   * active tree. Default `"report"`.
   *
   * - `"report"` — no mutation; the current issue list is delivered through
   *   {@link TilingRendererWorkspaceSetProps.onIntegrityIssues} whenever it
   *   changes.
   * - `"seat-in-active"` — orphan tiles are seated in the active workspace
   *   (`TILING_DEFAULT_WORKSPACE_PLACEMENT`, leaf id from
   *   {@link TilingRendererWorkspaceSetProps.mintLeafId}) and unknown tiles
   *   are pruned; the repaired set is emitted once through
   *   `onWorkspacesChange`. Issues are still reported.
   * - `"ignore"` — nothing happens; the set is rendered as given.
   */
  orphanTiles?: TilingOrphanTilePolicy;
  /**
   * Leaf id for a tile seated by `orphanTiles: "seat-in-active"`. Default
   * `` `leaf:${tileId}` ``. Must be unique across the whole set.
   */
  mintLeafId?: (tileId: string) => string;
  /**
   * Set-wide integrity report (`workspaceSetIssues(workspaces, { expectedTileIds:
   * pool })`). Fired after commit whenever the issue fingerprint changes —
   * including the transition back to an empty list — under `orphanTiles:
   * "report"` and `"seat-in-active"`; never under `"ignore"`. Not fired on
   * mount when the set is already clean.
   */
  onIntegrityIssues?: (issues: ReadonlyArray<TilingWorkspaceSetIssue>) => void;
  /**
   * Whether panes seated only in inactive workspaces stay mounted. Default
   * `"unmount"`: only the active tree's panes exist; switching away unmounts a
   * pane (its host state is lost unless the tile is also seated in the new
   * active tree — the stable pane pool keeps that instance).
   * `"keep-mounted"`: every pool tile seated anywhere in the set keeps its
   * pane instance in the hidden stable pool while inactive, so host data
   * hooks, subscriptions and scroll offsets survive a round trip (the offsets
   * are written back when the pane is shown again; an iframe in the pane is
   * kept or reloads, as on any move: see {@link TilingPaneIdentityMode}). Cost:
   * hidden panes keep rendering and running effects; a tile is mounted lazily
   * the first time its workspace is shown (never-shown tiles are not
   * pre-mounted). Requires stable pane identity: `paneIdentity: "stable"`, or
   * the `"auto"` default (on a server-rendered page, from the switch right
   * after hydration on); a `"slot"` renderer ignores it. Switching to an EMPTY
   * workspace (`layout: null`) unmounts the tree — and with it the pool.
   */
  inactiveWorkspaces?: TilingInactiveWorkspacesMode;
  /**
   * Seed set for `reset-workspace` / `reset-workspaces`. Absent → those
   * commands are no-ops (return false). Hosts that persist a visitor-edited
   * set pass the original seed here so reset can restore one workspace or
   * the whole set without switching `activeId`.
   */
  workspaceDefaults?: TilingWorkspaceSet;
}

/**
 * Orphan-tile policy for the set-mode renderer — see
 * {@link TilingRendererWorkspaceSetProps.orphanTiles}.
 */
export type TilingOrphanTilePolicy = "seat-in-active" | "ignore" | "report";

/**
 * Mount policy for panes seated only in inactive workspaces — see
 * {@link TilingRendererWorkspaceSetProps.inactiveWorkspaces}.
 */
export type TilingInactiveWorkspacesMode = "unmount" | "keep-mounted";

/**
 * Either prop shape {@link TilingRenderer} accepts: the single controlled
 * `layout` ({@link TilingRendererProps}) or a controlled workspace set
 * ({@link TilingRendererWorkspaceSetProps}). Discriminated by the presence of
 * `workspaces`. {@link TilingRendererMode} names the two shapes: `layout`
 * is `"single-layout"`, `workspaces` is `"workspace-set"`.
 */
export type TilingRendererModeProps =
  | TilingRendererProps
  | TilingRendererWorkspaceSetProps;

/**
 * Which of the renderer's two prop shapes is mounted:
 * `"single-layout"` for a controlled `layout`
 * ({@link TilingRendererProps}), `"workspace-set"` for a controlled
 * `workspaces` set ({@link TilingRendererWorkspaceSetProps}). Workspace
 * commands run only in `"workspace-set"`.
 */
export type TilingRendererMode = "single-layout" | "workspace-set";

/**
 * How a live drag previews where the held pane will land — see
 * {@link TilingRendererCommonProps.dragPreview}.
 *
 * `"snap"` (default): the pane itself settles into the slot under the pointer
 * and the others make room. `"indicator"`: a drop indicator marks the exact
 * landing rect.
 */
export type TilingDragPreview = "indicator" | "snap";

/**
 * How a held pane looks for the whole drag, from the lift until it lands, so
 * it never hides what it is over — see
 * {@link TilingRendererCommonProps.heldLook}.
 *
 * - `"auto"` — `"title-bar"` when the pane draws a title bar, else `"thumbnail"`.
 * - `"title-bar"` — the pane folds to its own title bar at the pointer.
 * - `"thumbnail"` — the pane scales down to about 40 % around the grab point.
 * - `"fade"` — the pane stays full size at about 45 % opacity, under the drop
 *   indicator; under the snap preview it falls back to `"auto"`.
 * - `"none"` — the pane stays full size and solid.
 */
export type TilingHeldLook = "auto" | "title-bar" | "thumbnail" | "fade" | "none";

/** Window-client point (CSS px) the host reports for an external hover / drop. */
export interface TilingClientPoint {
  /** Horizontal window-client coordinate (CSS px). */
  readonly x: number;
  /** Vertical window-client coordinate (CSS px). */
  readonly y: number;
}

/**
 * Host-reported "pointer is over an external drop target" the ENGINE cannot
 * settle itself (a chat panel, a sidebar — anything outside the tiling tree
 * that is not a workspace tab). The host claims the leaf on release through
 * {@link TilingRendererCommonProps.onExternalDrop}. `kind` may be omitted —
 * a bare `{ targetId, point }` literal is this variant.
 */
export interface TilingExternalDropHover {
  /** Discriminant; omitted on a bare literal. */
  readonly kind?: "external";
  /** The host target's id (what `onExternalDrop` receives). */
  readonly targetId: string;
  /** Pointer position over the target (window-client CSS px). */
  readonly point: TilingClientPoint;
}

/**
 * "Pointer is over a WORKSPACE TAB" — the engine-settled external target.
 * In workspace-set mode the renderer applies `moveLeafToWorkspace(leafId,
 * workspaceId, placement)` on release and reports the next set through
 * `onWorkspacesChange` (claim-before-settle: nothing settles home, no host
 * hit-test). In single-layout mode it behaves like
 * {@link TilingExternalDropHover} — the host's `onExternalDrop` claims.
 * `targetId` is the tab's own id.
 */
export interface TilingWorkspaceTabDragHover {
  /** Discriminant. */
  readonly kind: "workspace-tab";
  /** The tab's own id. */
  readonly targetId: string;
  /** Pointer position over the tab (window-client CSS px). */
  readonly point: TilingClientPoint;
  /** The workspace the tab stands for — the `moveLeafToWorkspace` destination. */
  readonly workspaceId: string;
  /** Where in the destination tree the leaf lands. Undefined → root, second side. */
  readonly placement?: TilingWorkspacePlacement;
}

/**
 * Host-reported "pointer is over an external drop target" (a workspace tab,
 * a chat panel — anything outside the tiling tree). The engine does not
 * hit-test host chrome; the host (or `useTilingWorkspaceTabs`) drives this
 * from its own `over` state. Discriminated on `kind`; a plain
 * `{ targetId, point }` literal is the {@link TilingExternalDropHover} variant.
 */
export type TilingExternalDragHover =
  | TilingExternalDropHover
  | TilingWorkspaceTabDragHover;

/**
 * What a claim hands over: the one dragged pane, or the whole tab group when
 * the drag moved a group (grabbed by its title bar or the empty part of its
 * strip). Passed as the 5th argument of {@link TilingOnExternalDrop}; a host
 * that ignores it still receives the active pane's leaf id first, as before.
 */
export type TilingExternalDropSubject =
  | {
      /** One pane (an ungrouped pane, or a tab torn off its group). */
      readonly kind: "pane";
      /** A single pane has no group. */
      readonly groupId: null;
      /** Just the dragged leaf. */
      readonly members: readonly [TilingLeafNode] | readonly [];
      /** The dragged leaf: the `leafId` argument. */
      readonly activeLeafId: string;
    }
  | {
      /** The whole tab group. */
      readonly kind: "group";
      /** The group handed over. */
      readonly groupId: string;
      /** Every member, in tab order. */
      readonly members: ReadonlyArray<TilingLeafNode>;
      /** The group's active tab: the `leafId` argument. */
      readonly activeLeafId: string;
    };

/**
 * Fired on release while {@link TilingRendererCommonProps.externalDragHover} is
 * non-null, **before** the drag FSM settles, so the host can claim the leaf
 * synchronously. Return `false` to DECLINE the claim (the target refused the
 * leaf): the release then cancels and the pane settles home. `void` / `true`
 * claims.
 *
 * `leafId` is the dragged pane (a dragged group's active tab). `subject` says
 * what the claim hands over: for a dragged group every member, in tab order
 * (`subject.members`); the host takes them all, and the renderer shows the
 * whole group gone until the host's layout lands. A host that took only some
 * of the members would see the rest flash out and back while the claim
 * settles. `removeGroupNode` (imported from `@n-uf/hypr-tiling/engine`) takes a
 * group out of a tree:
 *
 * ```ts
 * onExternalDrop={(leafId, targetId, point, hover, subject) => {
 *   if (subject.kind === "group") {
 *     const groupId = subject.groupId;
 *     setLayout((tree) => removeGroupNode(tree, groupId));
 *   }
 *   // take every subject.members entry ...
 * }}
 * ```
 */
export type TilingOnExternalDrop = (
  leafId: string,
  targetId: string,
  point: TilingClientPoint,
  hover: TilingExternalDragHover,
  subject: TilingExternalDropSubject,
) => void | boolean;

/**
 * Engine-driven external hover resolution: called with the pointer's window-
 * client position (once per processed drag frame and synchronously at
 * release) while a leaf is being dragged; returns the external target under
 * the pointer or `null`. Lets the renderer own the hit-test — the host's tab
 * strip only registers rects (`useTilingWorkspaceTabs` supplies one).
 */
export type TilingExternalDragHoverResolver = (
  point: TilingClientPoint,
  leafId: string,
) => TilingExternalDragHover | null;

/**
 * The mode-independent {@link TilingRenderer} props — everything except the
 * layout source. Extended by {@link TilingRendererProps} (single controlled
 * `layout`) and {@link TilingRendererWorkspaceSetProps} (controlled
 * {@link TilingWorkspaceSet}).
 */
export interface TilingRendererCommonProps {
  /**
   * Tile registry, accepted as either an ordered array (resolved by `id`) or a
   * `Map` keyed by tile id. A dashboard can pass a plain `ReadonlyArray` of
   * `{ id, title, content }` tiles; the interactive lab passes a `Map`.
   */
  tiles: ReadonlyArray<TilingTile> | ReadonlyMap<string, TilingTile>;
  /** Global geometry configuration (gap, min pane size, handle size). */
  config: TilingLayoutConfig;
  /**
   * The size to lay the panes out at until the renderer has measured its area: in a server render, and while the
   * page hydrates. Without it, each split is drawn by its stored ratio until then, and nothing folds, because
   * `config.fold` needs a size. With it, a page prerendered for a phone paints already folded, as it will be once
   * its script runs. Give the size the area most likely has, such as a phone screen's: where the measured size folds
   * the same panes, only the open pane's width and the spines' lengths change when the page hydrates. The measured
   * size replaces it at once. It is read when the renderer mounts; a side of 1 px or less counts as none. A
   * `layoutMode: "master"` layout, drawn without a size until measured, is drawn at this size instead. Default: none.
   * (From the next release.)
   */
  assumedSize?: { readonly width: number; readonly height: number };
  /** Optional class name applied to the tiling root element. */
  className?: string;
  /**
   * Active visual theme id. Selects which built-in `TilingTheme` paints every
   * renderer surface (pane shells, header, focus frame, drag chrome, dividers,
   * root, tab strip) and how per-pane accents compose with it. Undefined resolves to
   * the library default (`"neon-terminal"`). Reacts to prop changes without
   * remount — a live switch re-themes the whole tree.
   */
  themeId?: TilingThemeId;
  /**
   * Full consumer-authored theme; takes precedence over `themeId`. Every
   * renderer-painted surface (pane shells, header, focus frame, drag chrome,
   * dividers, root, tab strip) and every accent-composition resolver comes
   * from this object, so a consumer owns the complete chrome without touching
   * library internals. Undefined → the built-in theme selected by `themeId`.
   */
  theme?: TilingTheme;
  /**
   * Notified when the in-renderer theme switcher (top-bar control) requests a
   * different theme. Present this control only when wired; the consumer owns
   * the `themeId` state (controlled). Omit to hide the switcher — the theme
   * stays whatever `themeId` (or the `theme` prop) resolves to. Generic
   * mechanism; the demo theme composition lives with the consumer. BUILT-INS
   * ONLY: the switcher enumerates the built-in registry and reports
   * `TilingThemeId` members — a consumer running a custom `theme` object does
   * not wire this callback (its theme never appears in the switcher).
   */
  onThemeChange?: (themeId: TilingThemeId) => void;
  /**
   * Reactive interaction-capability flags. Undefined resolves to all-enabled.
   * Changing this prop at runtime updates renderer behavior immediately.
   */
  interaction?: TilingInteractionCapabilities;
  /**
   * Custom pane renderer. Receives {@link TilingRenderTileProps}; omit to use the default tile.
   *
   * The pane's root must carry `data-leaf-id={args.leafId}` (any element; `TilingPaneRoot` renders one): the
   * renderer finds the pane by it for the drag, the focus and the measure. In development it warns once for each
   * pane whose root it can't find, a frame after the pane appears. Keep the root outside any Suspense boundary.
   */
  renderTile?: (args: TilingRenderTileProps) => React.ReactNode;
  /**
   * How a pane's React instance is bound to its slot in the split tree — see
   * {@link TilingPaneIdentityMode}. Default `"auto"`: `"stable"` (host content
   * survives drag → drop → settle and every other tree edit without
   * remounting); on a server-rendered page `"slot"` on the server and in the
   * hydration render, then `"stable"` from inside the hydration commit, so each
   * pane mounts twice at load. A change at run time remounts every pane once.
   */
  paneIdentity?: TilingPaneIdentityMode;
  /**
   * Controlled focused-leaf id. `undefined` → uncontrolled; `null` → nothing
   * focused (a value, never replaced).
   *
   * An id that names no pane on screen (no leaf of the drawn layout: a group
   * gives its shown member, or the member a maximize shows) is stale. The
   * renderer draws no focus for it, lays the panes out as it will once the
   * report is applied, and reports once, before paint, through
   * `onFocusedLeafChange` (reason `"stale"`) with the pane it would focus for
   * itself: today the first pane in reading order. Once per stale id and
   * workspace: a re-render with the same id reports nothing more, and a
   * remount reports again.
   *
   * Set mode: a workspace comes back as you left it. On a switch, an id the
   * host did not change in that render is replaced by the pane the workspace
   * last drew focused, if it is still on screen, and reported once, before
   * paint, with the reason `"switch"`. Where the workspace remembers no focus,
   * an id on screen there (or `null`) is kept and a stale one gets the first
   * pane. An id set in the same render as the switch is kept; one the host
   * keeps unchanged on purpose looks the same as one it carried, and is told
   * the remembered pane (the reason lets it decline).
   */
  focusedLeafId?: string | null;
  /**
   * Called when the renderer would now draw another focused pane. Uncontrolled,
   * the focus has changed; controlled, nothing changes until you apply it. The
   * second argument says why ({@link TilingControlledChangeReason}): `"input"`
   * (a press, a key or a command), `"stale"` (the held id can no longer be
   * drawn, see `focusedLeafId`; uncontrolled, also the first pane at mount,
   * when no pane is held yet) or `"switch"` (a workspace switch in set mode).
   * A `reveal-tile` that switches workspace reports the revealed pane when the
   * switch applies, with the reason `"switch"`, not when the command runs.
   */
  onFocusedLeafChange?: (leafId: string, reason: TilingControlledChangeReason) => void;
  /**
   * When provided, the top-bar tab strip surfaces an accent palette picker
   * (the enumerable `TILING_TILE_ACCENTS` swatches) that recolors the
   * currently-focused pane's tile. The renderer resolves the focused tile id;
   * the consumer owns the tile registry and applies the new accent (e.g. by
   * updating its tiles state). Omit to hide the picker — accent remains a
   * static per-tile property. Generic mechanism; the demo palette composition
   * lives with the consumer.
   */
  onTileAccentChange?: (tileId: string, accent: TilingTileAccent) => void;
  /**
   * Controlled maximized-pane id. `undefined` → uncontrolled (renderer-managed
   * internal state). `null` → controlled, nothing maximized. A leaf id →
   * controlled, that pane maximized. Reacts to prop changes without remount.
   *
   * An id that names no leaf of the tree is stale (any group member counts:
   * maximizing a hidden member shows it). The renderer draws it as restored
   * and reports once, before paint, `onMaximizedLeafChange(null, "stale")`:
   * once per stale id and workspace, again after a remount. An uncontrolled
   * renderer clears its own stale maximize the same way, so an id that comes
   * back into the layout later is not maximized again.
   *
   * Set mode: a workspace comes back as you left it. On a switch, a value the
   * host did not change in that render (`null` included) is replaced by the
   * pane the workspace last drew maximized, or by `null` if it was left with
   * nothing maximized, and reported once, before paint, with the reason
   * `"switch"`. A maximize is never carried into a workspace: where it was
   * never drawn, or its maximized pane left the tree, nothing is maximized
   * there. The report lands before the first
   * frame is painted, and nothing animates until then, so a host that applies
   * it at once never shows the restored frame first.
   *
   * The maximized pane is drawn over the viewport from its own place, so no
   * pane moves on a maximize or a restore and an iframe in it keeps its page.
   * With stable pane identity the other panes stay mounted while one is
   * maximized, hidden in their places (`isHidden` is `true` for them).
   */
  maximizedLeafId?: string | null;
  /**
   * Called when the renderer would now draw another maximized pane (`null`:
   * none). Uncontrolled, the maximize has changed; controlled, nothing changes
   * until you apply it. The second argument says why
   * ({@link TilingControlledChangeReason}): `"input"` (a press, a key or a
   * command), `"stale"` (the held id names no leaf of the tree; see
   * `maximizedLeafId`) or `"switch"` (a workspace switch in set mode). A press
   * that leaves the maximize as it is calls nothing: a click on the current
   * pane tab or switcher card, for one.
   */
  onMaximizedLeafChange?: (
    leafId: string | null,
    reason: TilingControlledChangeReason,
  ) => void;
  /**
   * Notified whenever a pane's COLLAPSE state changes —
   * fired on every `toggle-collapse` / `set-collapsed` that actually flips a
   * leaf, from the title-bar control, a keyboard binding, or an imperative
   * `dispatch`. The event-driven hook a host uses to react to collapse/expand
   * (e.g. to swap a pane's title between a short collapsed label and its full
   * expanded label by updating its own tiles state). The layout edit itself
   * still flows through `onLayoutChange`; this callback is the semantic
   * notification alongside it.
   */
  onPaneCollapsedChange?: (event: TilingPaneCollapsedChangeEvent) => void;
  /**
   * Notified once per request when a pane comes up short of its least size:
   * an expand that opens it cramped or leaves it collapsed, or a drop released
   * where it would leave a pane under what it is owed (see
   * {@link TilingPaneShortEvent}). Fired after the change is committed or
   * refused. The renderer also says so in words by `short.pane`, never over
   * its title or controls (in its body, else on the body above it, else under
   * its bar; beside a spine), in one polite `role="status"` element: see
   * `paneShortLabel`.
   */
  onPaneShort?: (event: TilingPaneShortEvent) => void;
  /**
   * The words the renderer shows and announces for a pane that comes up short.
   * `title` is the short pane's tile title, or `null` where it has none or it is blank.
   * Return a string to use it, or `null` to show and announce nothing. Omitted:
   * `defaultPaneShortLabel(event, title)`, the exported default: "Not enough
   * height to open Logs." (an expand that stays collapsed), "Logs opened
   * smaller than it needs." (an expand that opens cramped), "Not enough width
   * for Logs here." (a drop), with "this pane" where there is no title. For
   * your words in one case and the default in the rest, return
   * `defaultPaneShortLabel(event, title)` for the rest. `onPaneShort` fires
   * either way. Each report is announced, also when its words equal the last.
   */
  paneShortLabel?: (event: TilingPaneShortEvent, title: string | null) => string | null;
  /**
   * An element of yours to hold the renderer's status line, instead of the
   * renderer placing it by the pane; today the line carries the words for a
   * pane that comes up short (`paneShortLabel`). The renderer mounts its one
   * `role="status"` element in it, empty until words come, unplaced and
   * unstyled: the words as text, in your element's type. Each report
   * replaces the words, so the same words are announced again; they clear at
   * the next pointer press or key, or after 4 seconds. An element, `null`
   * (placed by the pane), or a function read on every render, so a container
   * mounted later is used without remounting the renderer. On the server and
   * in the hydration render the line is placed by the pane.
   */
  statusContainer?: HTMLElement | null | (() => HTMLElement | null);
  /**
   * Called when a pane drag starts (`true`) and when it is over (`false`).
   * It starts at the pickup: a press past the pickup threshold, or a touch
   * held for the long-press time; a click or a tap is no drag. A tab group
   * dragged by its strip counts. It is over once the release or the cancel
   * (Escape, window blur, pointer cancel, the page hidden) has been carried
   * out: a drop's `onLayoutChange`, `onExternalDrop` and `onPaneShort` are
   * called before `false`. A pane carried into another workspace by a
   * spring-loaded tab stays one drag. A second pointer changes nothing. Not
   * called at mount; called with `false` if the renderer unmounts mid-drag.
   * Keyboard move mode and divider resizing are not drags. Called from an
   * effect after the commit that drew the change; the `isDragActive` render
   * arg carries the same value.
   */
  onDragActiveChange?: (active: boolean) => void;
  /** Whether translucent projected landing overlays are shown during a drag. */
  showDropPreviewOverlays?: boolean;
  /** Background opacity `[0, 1]` for the projected landing overlays. */
  projectedOverlayBackgroundAlpha?: number;
  /**
   * Master gate for pane motion. When `false`, every layout change (a drag's
   * reflow and drop included) snaps instead of gliding; a dragged pane is
   * still held under the pointer. Default `true`. The speed value is preserved
   * and re-applies when re-enabled.
   */
  dragAnimationEnabled?: boolean;
  /**
   * How a live drag previews where the pane will land (`dragMode: "live"`).
   * The dragged pane itself is always the real pane, lifted out of the layout
   * and held under the pointer, while the others close the gap.
   *
   * `"snap"` (default): once the pointer is well inside a landing slot (24 px,
   * or a quarter of the slot's smaller side when that is less), the pane
   * settles into the slot and the others make room; it stays there while the
   * pointer is in the slot and the drop under it is the same, then settles
   * back under the pointer at its lift size. The drop a release commits is the
   * one under the pointer, whatever slot the pane settled into first.
   *
   * `"indicator"`: a drop indicator (the theme's `dragChrome.dropIndicator`)
   * marks the exact rect the pane will land in, jumping between targets. See
   * also {@link TilingRendererCommonProps.dragPreviewMakesRoom}.
   *
   * Not drawing only: the drop zones are laid out once, at the lift, on the
   * layout the preview draws (the layout at the lift for `"indicator"`, the
   * layout with the pane taken out for `"snap"` and for
   * {@link TilingRendererCommonProps.dragPreviewMakesRoom}), so one pointer
   * path can hold different places under the two. A release on a given place
   * commits the same tree under either.
   */
  dragPreview?: TilingDragPreview;
  /**
   * Indicator preview only: the others also make room at the slot the
   * indicator marks (a live reorder), leaving it empty for the pane. Default
   * `false`.
   */
  dragPreviewMakesRoom?: boolean;
  /**
   * How the held pane looks for the whole drag (`dragMode: "live"`), so it
   * never hides what it is over (a target, the drop indicator, the layout).
   * At the lift the pane glides from full size into its look and keeps it
   * wherever the pointer goes: over a target, its home, a refused place or
   * free space. It comes back to full size only as it lands: settling into
   * its slot on a drop, or home on a release there or a cancel. In the snap
   * preview the pane is drawn at full size while it sits in a slot (it is the
   * landing mark then) and glides back into its look when it leaves it. The
   * pointer keeps its grab point on the pane in every look; the changes glide
   * on the pane motion's settle curve (they snap under
   * `prefers-reduced-motion` or with `dragAnimationEnabled: false`). Drawing
   * only: targets, validity and the drop are the same for every look.
   *
   * - `"auto"` (default): `"title-bar"` when the pane draws a title bar, else
   *   `"thumbnail"`. A pane draws a title bar when the element its drag was
   *   picked up by (the one wired to `onHandlePointerDown`: the built-in
   *   pane's header, a `TilingDragHandle`, a group's tab strip) is a strip
   *   across the top of what is held: starting at its top edge (or the top of
   *   the pane under a group's strip), at least 60 % of its width, ending
   *   above its middle.
   * - `"title-bar"`: the pane folds to that title bar at the pointer (a pane
   *   with no title bar shrinks to a thumbnail instead).
   * - `"thumbnail"`: the pane scales down to about 40 % around the grab point.
   * - `"fade"`: the pane stays full size at about 45 % opacity, and the drop
   *   indicator draws above it. Indicator preview only: under `"snap"`, which
   *   draws no indicator, it falls back to `"auto"` (see `heldLookForPreview`).
   * - `"none"`: the pane stays full size and solid.
   *
   * A tile's own {@link TilingTile.heldLook} beats this prop for that pane. A
   * `dragMode: "preview"` drag holds no pane under the pointer (the source
   * stays dimmed in its slot), so nothing changes there.
   */
  heldLook?: TilingHeldLook;
  /**
   * Speed of pane motion: every layout change (open, close, swap, a keyboard
   * move, maximize / restore, a drag's reflow, a layout set from outside)
   * glides each pane from where it is drawn to its new place on one settle
   * curve that never passes its target. `100` is the default tempo (90 % of a
   * move in 92 ms, `SETTLE_TEMPO.default` of `@n-uf/motion`); the tempo scales
   * in proportion (`200` arrives twice as fast). Clamped to `[10, 400]`.
   * Default `100`. Panes snap under `prefers-reduced-motion` or with
   * `dragAnimationEnabled: false`.
   */
  survivorReflowSpeedPercent?: number;
  /** Whether drop border hints are painted on candidate panes during a drag. */
  showDropBorderHints?: boolean;
  /**
   * How native UA focus outlines are handled on the renderer's own chrome.
   * Undefined resolves to `"suppress"` (inject the scoped `.hpt-root`
   * stylesheet). Set `"native"` to keep browser focus rings. Only ever affects
   * chrome inside `.hpt-root`; app chrome is untouched. See
   * {@link TilingChromeFocusOutline}.
   */
  chromeFocusOutline?: TilingChromeFocusOutline;
  /**
   * DOM node that hosts the `position: fixed` custom drag cursor. Default
   * `document.body`. Accepts an element, `null` (fall back to
   * `document.body`), or a thunk evaluated every render so a late-mounted
   * container (ref / callback) is picked up without remounting the renderer.
   * On the server the resolver returns `null` and mounts nothing — the cursor
   * only paints during a client, post-hydration drag.
   *
   * Two independent reasons the default is `document.body`: (1) containing-
   * block immunity — `position: fixed` stays window-relative; (2) the cursor
   * stays outside the React root's event-delegation scope. Redirecting the
   * DOM mount does not change (2): React still walks fibers, not the DOM,
   * and measurement selectors stay root/viewport-scoped. React context
   * (`TilingThemeProvider`, etc.) still propagates through `createPortal`.
   *
   * Containing-block caveat: the container MUST NOT sit under an ancestor
   * with `transform`, `filter`, `backdrop-filter`, `perspective`,
   * `contain: paint` (or `layout` / `strict` / `content`), or `will-change`
   * of those: the cursor places itself with window-relative client
   * coordinates.
   *
   * Stacking: the cursor's z-index (230) is relative to the container's
   * stacking context, not the document.
   */
  overlayPortalContainer?: TilingOverlayPortalContainer;
  /**
   * Host tells the engine the pointer is over an external drop target (and
   * where). On release, a non-null value plus
   * {@link TilingRendererCommonProps.onExternalDrop} claims the drag.
   */
  externalDragHover?: TilingExternalDragHover | null;
  /**
   * Synchronous claim hook. Fired on `POINTER_UP` while
   * {@link TilingRendererCommonProps.externalDragHover} is non-null, **before** the FSM settles, so
   * the host can take the leaf (move it off this tree) and the engine marks
   * the drag `claimed`. Absent → the release cancels (the pane settles home)
   * even when hover is set. Return `false` to decline the claim.
   */
  onExternalDrop?: TilingOnExternalDrop;
  /**
   * Engine-driven alternative to {@link TilingRendererCommonProps.externalDragHover}: the renderer
   * calls this with the pointer position on every processed drag frame (and
   * synchronously at release) and treats the result as the external hover.
   * A non-null `externalDragHover` prop takes precedence. The resolved
   * hover clears when the drag settles.
   */
  resolveExternalDragHover?: TilingExternalDragHoverResolver;
  /**
   * Notified when the hover produced by {@link TilingRendererCommonProps.resolveExternalDragHover}
   * changes identity (`kind` / `targetId` / `workspaceId`) — including
   * `null` when the pointer leaves every target or the drag settles. Not
   * fired for a host-supplied `externalDragHover`.
   */
  onExternalDragHoverChange?: (hover: TilingExternalDragHover | null) => void;
}

/**
 * The debug / observability inputs to {@link TilingRenderer}. Deliberately OFF
 * the consumer {@link TilingRendererProps} contract — they drive the drag/drop
 * observability overlays, hit-zone visualizations, and telemetry feeds that the
 * `/devtools` observability panel consumes, not any consumer-facing behavior.
 * Reach for them through the `@n-uf/hypr-tiling/devtools` entry (which exports
 * the renderer typed to also accept these); the curated `.` renderer surface
 * stays free of debug cruft.
 *
 * @public
 */
export interface TilingRendererObservabilityProps {
  /** Observability hook: notified with the current projected-overlay count. */
  onProjectedOverlayCountChange?: (count: number) => void;
  /** Override colors (hex) for the drag/drop observability overlays. */
  observabilityColors?: TilingObservabilityColorConfig;
  /** Per-subject visibility toggles for the observability overlays. */
  observabilityColorEnables?: TilingObservabilityColorEnableConfig;
  /** Whether the translucent drop-intent background tint is shown during a drag. */
  showDropIntentTranslucentBg?: boolean;
  /**
   * Whether the drop-intent debug overlay is shown: the "drop intent | action |
   * axis path" caption over the target pane during a drag, the projected
   * landing labels and the hit-zone partition readout. Off by default: a
   * devtools aid, not app chrome.
   */
  showDropIntentDebug?: boolean;
  /** Whether the five-region pane hit-zone debug overlay is shown. */
  showPaneHitZones?: boolean;
  /** Opacity `[0, 1]` for the pane hit-zone debug overlay. */
  paneHitZonesAlpha?: number;
  /** Force the hit-zone overlay to treat this leaf as the drag source (debug). */
  paneHitZoneSourceLeafId?: string | null;
  /** Observability hook: notified with the resolved drop intent (or `null`). */
  onDropIntentChange?: (intent: TilingDropIntentDebugState | null) => void;
  /** Observability hook: notified with the live drag/hover hit-log (or `null`). */
  onLiveHitLogChange?: (state: TilingLiveHitLogState | null) => void;
}

/**
 * Live pointer/keyboard resize gesture state for one split divider. A candidate
 * ratio goes through placement's `decideSplit` with the two sides' needs and
 * nets only: a divider exists only where no fixed length decides its split, and
 * the void between two collapsed panes un-collapses them on a press instead of
 * starting a drag.
 */
export interface TilingSplitResizeState {
  splitId: string;
  axis: TilingSplitAxis;
  containerSizePx: number;
  startPointerPx: number;
  startRatio: number;
  /** The split's gutter: its gap plus the handle. */
  gapPx: number;
  /** The first side's need and net, as the layout measured them. */
  first: SplitSide;
  /** The second side's need and net, as the layout measured them. */
  second: SplitSide;
}
