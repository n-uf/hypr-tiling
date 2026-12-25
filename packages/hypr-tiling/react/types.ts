/**
 * The types that name React or the DOM: the tile with its content, the `renderTile` contract, the renderer's props,
 * and the interaction capabilities with their tab label renderers. What the engine reads is in `engine/types`.
 */
import type * as React from "react";
import { resolveCommandGates as resolveEngineCommandGates, type TilingCommandGates } from "../engine/commands";
import {
  TILING_DASHBOARD_PRESET as ENGINE_DASHBOARD_PRESET,
  TILING_INTERACTION_CAPABILITY_DEFAULTS as ENGINE_CAPABILITY_DEFAULTS,
  resolveInteractionCapabilities as resolveEngineCapabilities,
} from "../engine/interaction-capabilities";
import type { TilingPaneControlsAvailability } from "../engine/pane-controls";
import type { TilingSwipeConfig } from "../engine/swipe-config";
import type * as Engine from "../engine/types";
import type {
  MultiSelectionAction,
  ResolvedTilingDragRecoveryCapability,
  ResolvedTilingDropHitZoneGeometryCapability,
  ResolvedTilingFoldsCapability,
  ResolvedTilingGroupTabStripTheme,
  ResolvedTilingKeyBindings,
  ResolvedTilingKeymap,
  ResolvedTilingMaximizeCapability,
  ResolvedTilingPaneTitleBarControlsCapability,
  ResolvedTilingTouchDragCapability,
  ResolvedTilingWorkspacesCapability,
  TilingControlledChangeReason,
  TilingDimension,
  TilingDragMode,
  TilingDragPreview,
  TilingDragRecoveryCapability,
  TilingDropAction,
  TilingDropHitZoneGeometryCapability,
  TilingExternalDragHover,
  TilingExternalDragHoverResolver,
  TilingFocusDirection,
  TilingFoldsCapability,
  TilingGroupTabMember,
  TilingGroupTabStripTheme,
  TilingHeldLook,
  TilingInactiveWorkspacesMode,
  TilingKeyBindings,
  TilingKeymap,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafDropPreview,
  TilingLeafDropZone,
  TilingMaximizeCapability,
  TilingMovePlacement,
  TilingObservabilityColorConfig,
  TilingObservabilityColorEnableConfig,
  TilingOnExternalDrop,
  TilingOrphanTilePolicy,
  TilingPaneBodyRenderMode,
  TilingPaneCollapsedChangeEvent,
  TilingPaneHitZoneOverlayDebugState,
  TilingPaneIdentityMode,
  TilingPaneShortEvent,
  TilingPaneSizingMode,
  TilingPaneTab,
  TilingPaneTitleBarControlsCapability,
  TilingRendererMode,
  TilingResizeCapability,
  TilingThemeId,
  TilingTileAccent,
  TilingTileSpec,
  TilingTitleBarSizingMode,
  TilingTouchDragCapability,
  TilingWorkspaceSwitchEvent,
  TilingWorkspacesCapability,
} from "../engine/types";
import type { TilingWorkspace, TilingWorkspaceSet, TilingWorkspaceSetIssue } from "../engine/workspace-set";
import type { TilingTheme } from "./theme";

// A view module takes every type from here: the engine's, and in place of those declared below, the React ones.
export * from "../engine/types";

/**
 * Generic tile payload. Only `id` + `title` are required so a product consumer
 * (e.g. a dashboard) can supply a minimal `{ id, title, content }` tile and a
 * custom `renderTile`. The `accent` / `rows` fields drive `DefaultTilingTile`;
 * when omitted they fall back (accent →
 * `"cyan"`, rows → `[]`), so a tile without them renders correctly under the
 * default tile surface. `content` is the slot a custom `renderTile` reads.
 * `titleBarContent` is the optional middle slot between the title and the
 * native pane controls (sizing / maximize / …). The rest is
 * {@link TilingTileSpec}, the part the engine reads.
 */
export interface TilingTile extends TilingTileSpec {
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
   * the user cannot change the mode/params). Default `true`.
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
   * its rail opens the folded pane (a finger's, or a trackpad's with `folds.wheelSwipe`), and
   * (with `workspaces.switch`'s `wheelSwipe` / `touchSwipe`) a swipe past the last fold that way changes workspace.
   * The nearest thing that way takes a swipe: content that can still scroll that way, then the fold, then the
   * workspace. Fields not given keep `TILING_SWIPE_DEFAULTS`.
   */
  swipe?: Partial<TilingSwipeConfig>;
  /** What opens a folded pane beside a tap on its spine and a finger's swipe (see {@link TilingFoldsCapability}). */
  folds?: TilingFoldsCapability;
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
   */
  swipeTabs?: boolean;
  /**
   * Built-in group tab strip. Ignored when `showGroupTabStrip` is `false`.
   * Omitted fields resolve to the defaults in `groupTabStrip` below.
   */
  groupTabStrip?: TilingGroupTabStripOptions;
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
   * the caller-tuned `centerRatio` (keeping it consistent with the resolver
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
 * none), for both kinds of host. On arriving at a workspace, a held
 * `focusedLeafId` / `maximizedLeafId` the host did not change in that render
 * is replaced by what the workspace remembers, where that can still be drawn,
 * and reported once, before paint, with the reason `"switch"`; where it remembers no focus, a focus that can be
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
   * A tile's own {@link TilingTileSpec.heldLook} beats this prop for that pane. A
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

// ── Capabilities with label renderers ────────────────────────────────────────
// The engine resolves capabilities without them; these carry them past it.

type SameKeys<A, B> = [Exclude<keyof A, keyof B>, Exclude<keyof B, keyof A>] extends [never, never] ? true : false;
type AssertTrue<T extends true> = T;
/** Fails to compile when an option is added to the engine's shape or to this file's, and not to both. */
type _SameOptions = [
  AssertTrue<SameKeys<Engine.TilingInteractionCapabilities, TilingInteractionCapabilities>>,
  AssertTrue<SameKeys<Engine.TilingPaneSwitchingCapability, TilingPaneSwitchingCapability>>,
  AssertTrue<SameKeys<Engine.TilingGroupingCapability, TilingGroupingCapability>>,
  AssertTrue<SameKeys<Engine.TilingPaneTabStripOptions, Omit<TilingPaneTabStripOptions, "renderTabLabel">>>,
  AssertTrue<SameKeys<Engine.TilingGroupTabStripOptions, Omit<TilingGroupTabStripOptions, "renderTabLabel">>>,
];

/**
 * All-enabled defaults. An undefined capability config (or any undefined field)
 * resolves to these via `resolveInteractionCapabilities`.
 *
 * The lone opt-IN exception is `paneSwitching.showContentToggle`: it defaults to
 * `false`. That checkbox (a group tab strip's "show pane body" toggle) is a
 * development / demo affordance — a consumer app renders its own pane content
 * and never wants an end-user control that blanks it. Suppressed by default, the
 * initial pane-content-visible flag pins ON (see `resolveInitialPaneContentVisible`),
 * so panes paint their content at rest with no wiring. A tooling surface that
 * genuinely wants the toggle (e.g. a tooling surface) opts back in with
 * `paneSwitching: { showContentToggle: true }`.
 */
export const TILING_INTERACTION_CAPABILITY_DEFAULTS: ResolvedTilingInteractionCapabilities = ENGINE_CAPABILITY_DEFAULTS;

/**
 * Interaction preset for static (config-driven) product dashboards: only height
 * dividers resize (`resize: "vertical"`), and every interactive surface that
 * assumes a rearrangeable/maximizable lab layout is off (no drag-rearrange, no
 * pane focus selection, no maximize, no pane switching / tab strip). Dashboards
 * pass this instead of hand-repeating the disable set.
 *
 * Per-pane title-bar controls (sizing + acquire-space) are OFF here too:
 * dashboards ship a curated layout with PRE-CONFIGURED static panes and are
 * resize-only by intent, so letting an end-user re-pin a pane's bbox or have one
 * pane absorb its siblings' space would fight the authored composition. End-user
 * per-pane sizing belongs to interactive workspaces (the all-enabled default), not
 * config-driven dashboards.
 */
export const TILING_DASHBOARD_PRESET: TilingInteractionCapabilities = ENGINE_DASHBOARD_PRESET;

/**
 * Single defaulting helper for `TilingInteractionCapabilities`. `undefined` /
 * `null` → all enabled; a partial override merges field-by-field over the
 * all-enabled defaults. Uses nullish coalescing so an explicit `false` (e.g.
 * `rearrange: false`, `maximize.enable: false`) is preserved and never
 * overridden by the default. Idempotent: re-resolving a resolved object yields
 * the same result.
 */
export function resolveInteractionCapabilities(
  capabilities?: TilingInteractionCapabilities | null,
): ResolvedTilingInteractionCapabilities {
  const resolved: ResolvedTilingInteractionCapabilities = resolveEngineCapabilities(capabilities);
  const grouping = capabilities?.grouping;
  const paneLabel = capabilities?.paneSwitching?.tabStrip?.renderTabLabel;
  const groupLabel = typeof grouping === "object" ? grouping.groupTabStrip?.renderTabLabel : undefined;
  // The engine built these two objects for this call, so they are ours to add to.
  if (paneLabel != null) {
    resolved.paneSwitching.tabStrip.renderTabLabel = paneLabel;
  }
  if (groupLabel != null) {
    resolved.grouping.groupTabStrip.renderTabLabel = groupLabel;
  }
  return resolved;
}

/**
 * The command gates the renderer uses, from resolved capabilities and the
 * renderer's mode. Pass the result to {@link isCommandEnabled} to decide
 * whether a command bar shows a control or a key binding takes a key.
 *
 * Each gate is its capability's switch: `resizeEnabled` is
 * `resize !== "none"`, and `workspacesEnabled` is on only in
 * `"workspace-set"` mode with `workspaces.enable` on.
 *
 * Gates are necessary, not sufficient. A command whose gate is on can still
 * do nothing because of the layout's state: the renderer refuses a move
 * command while the layout is folded, a reset without `workspaceDefaults`,
 * a directional focus with no neighbour, a move-mode step outside move mode.
 * With `focus` off, pane switching moves only a maximized pane.
 *
 * @example
 * ```tsx
 * import {
 *   resolveCommandGates,
 *   resolveInteractionCapabilities,
 *   isCommandEnabled,
 *   type TilingCommand,
 *   type TilingCommandHandle,
 *   type TilingInteractionCapabilities,
 * } from "@n-uf/hypr-tiling";
 *
 * function MaximizeButton(props: {
 *   handle: React.RefObject<TilingCommandHandle | null>;
 *   interaction?: TilingInteractionCapabilities;
 * }) {
 *   const command: TilingCommand = { kind: "toggle-maximize" };
 *   const gates = resolveCommandGates(
 *     resolveInteractionCapabilities(props.interaction),
 *     "single-layout",
 *   );
 *   if (!isCommandEnabled(command, gates)) {
 *     return null; // maximize is off: no dead control
 *   }
 *   return <button onClick={() => props.handle.current?.dispatch(command)}>Maximize</button>;
 * }
 * ```
 */
export function resolveCommandGates(
  capabilities: ResolvedTilingInteractionCapabilities,
  mode: TilingRendererMode,
): TilingCommandGates {
  return resolveEngineCommandGates(capabilities, mode);
}
