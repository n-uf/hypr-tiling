import type * as React from "react";
import type {
  MultiSelectionAction,
  TilingDimension,
  TilingFocusDirection,
  TilingLeafDropPreview,
  TilingLeafDropZone,
  TilingMovePlacement,
  TilingPaneBodyRenderMode,
  TilingPaneSizingMode,
  TilingTitleBarSizingMode,
} from "../../engine/types";
import type { TilingRenderTileGroupContext, TilingTile } from "./tile";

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
