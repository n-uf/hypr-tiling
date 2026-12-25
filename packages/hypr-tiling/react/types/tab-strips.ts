import type * as React from "react";
import type {
  ResolvedTilingGroupTabStripTheme,
  TilingGroupTabMember,
  TilingGroupTabStripTheme,
  TilingKeymap,
  TilingPaneTab,
} from "../../engine/types";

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
