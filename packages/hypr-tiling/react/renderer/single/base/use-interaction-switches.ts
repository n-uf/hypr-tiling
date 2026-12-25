import * as React from "react";
import { resolveInitialPaneContentVisible } from "../../../../engine/drag-presentation";
import { collectStaticGatedLeafIds } from "../../../../engine/tiling-drag-tree";
import type { ResolvedTilingKeymap, ResolvedTilingPaneTabStripOptions } from "../../../types";
import type { RendererInputs } from "./renderer-props";
import type { CommandGates } from "./use-command-gates";
import type { MeasuredSize } from "./use-measured-size";

/** The single switches the renderer reads off the capabilities and gates. */
export interface InteractionSwitches {
  readonly isRearrangeEnabled: boolean;
  readonly isTouchRearrangeEnabled: boolean;
  readonly rearrangeGatedLeafIds: ReadonlySet<string>;
  readonly isLeafRearrangeEligible: (leafId: string) => boolean;
  readonly liveDragModeEnabled: boolean;
  readonly isDragRecoveryEnabled: boolean;
  readonly dragRecoveryMaxIdleMs: number;
  readonly isFocusSelectionEnabled: boolean;
  readonly isMaximizeEnabled: boolean;
  readonly isTitleBarSizingEnabled: boolean;
  readonly isTitleBarAcquireSpaceEnabled: boolean;
  readonly isCollapseEnabled: boolean;
  readonly isPaneSwitchingEnabled: boolean;
  readonly showTabStripMode: boolean | "maximized";
  readonly paneTabStripOptions: ResolvedTilingPaneTabStripOptions;
  readonly isTitleBarDoubleClickEnabled: boolean;
  readonly keepGroupTabStrip: boolean;
  readonly showContentToggle: boolean;
  readonly isPaneContentVisible: boolean;
  readonly setIsPaneContentVisible: React.Dispatch<React.SetStateAction<boolean>>;
  readonly isMasterLayoutEnabled: boolean;
  readonly isGroupingEnabled: boolean;
  readonly showGroupTabStrip: boolean;
  readonly isMultiSelectGroupingEnabled: boolean;
  readonly showSwitcherOverlay: boolean;
  readonly tabDoubleClickMaximizeEnabled: boolean;
  readonly keymap: ResolvedTilingKeymap;
}

export function useInteractionSwitches(stage: RendererInputs & {
  readonly gates: CommandGates;
  readonly size: MeasuredSize;
}): InteractionSwitches {
  const {
    props: { layout },
    gates: { interactionCapabilities, commandGates },
    size: { isLayoutFolded },
  } = stage;
  // The rearrange gate for a pointer drag, folded or not; a drag that is live
  // keeps its targets and its look whatever folds meanwhile.
  const isRearrangeEnabled: boolean = commandGates.rearrangeEnabled;
  // Whether a touch press can pick a pane up; the title bar's `touch-action`
  // follows it. While the layout folds and touch drags are off, a touch there
  // pans natively.
  const isTouchRearrangeEnabled: boolean =
    isRearrangeEnabled && (!isLayoutFolded || interactionCapabilities.touchDrag.enable);
  const rearrangeGatedLeafIds: ReadonlySet<string> = React.useMemo(
    (): ReadonlySet<string> => collectStaticGatedLeafIds(layout),
    [layout],
  );
  const isLeafRearrangeEligible = React.useCallback(
    (leafId: string): boolean =>
      isRearrangeEnabled && !rearrangeGatedLeafIds.has(leafId),
    [isRearrangeEnabled, rearrangeGatedLeafIds],
  );
  // Live drag-mode (Hyprland-style: the real pane lifted and held under the
  // pointer + commit-on-release) follows the capability master switch. A static
  // pane can no longer enter live mode for ITSELF (the per-leaf gate refuses its
  // pickup), but flexible panes in the same tree CAN — the per-leaf gate at
  // pickup + target resolution preserves the "no wrong live geometry" invariant.
  const liveDragModeEnabled: boolean =
    isRearrangeEnabled && interactionCapabilities.dragMode === "live";
  // Drag self-healing recovery knobs. `enable` gates the idle watchdog (M3) +
  // explicit transient-style teardown (M4) + visibilitychange reconcile (M5).
  const isDragRecoveryEnabled: boolean =
    interactionCapabilities.dragRecovery.enable;
  const dragRecoveryMaxIdleMs: number =
    interactionCapabilities.dragRecovery.maxDraggingIdleMs;
  const isFocusSelectionEnabled: boolean = commandGates.focusEnabled;
  const isMaximizeEnabled: boolean = commandGates.maximizeEnabled;
  const isTitleBarSizingEnabled: boolean = commandGates.sizingEnabled;
  const isTitleBarAcquireSpaceEnabled: boolean =
    commandGates.acquireSpaceEnabled;
  const isCollapseEnabled: boolean = commandGates.collapseEnabled;
  const isPaneSwitchingEnabled: boolean = commandGates.paneSwitchingEnabled;
  const showTabStripMode: boolean | "maximized" =
    interactionCapabilities.paneSwitching.showTabStrip;
  const paneTabStripOptions: ResolvedTilingPaneTabStripOptions =
    interactionCapabilities.paneSwitching.tabStrip;
  const isTitleBarDoubleClickEnabled: boolean =
    isMaximizeEnabled && interactionCapabilities.maximize.titleBarDoubleClick;
  const keepGroupTabStrip: boolean =
    interactionCapabilities.maximize.keepGroupTabStrip;
  const showContentToggle: boolean =
    interactionCapabilities.paneSwitching.showContentToggle;
  // Single source of truth for pane-content visibility. When the toggle control
  // is suppressed (`showContentToggle === false`), the embedding owns content
  // and there is no control to flip it, so content is treated as visible by
  // default for every pane, the dragged one included. When the toggle is shown, the legacy default
  // (content off until the checkbox is flipped) is preserved.
  const [isPaneContentVisible, setIsPaneContentVisible] =
    React.useState<boolean>(
      resolveInitialPaneContentVisible(showContentToggle),
    );
  const isMasterLayoutEnabled: boolean = commandGates.layoutEnabled;
  const isGroupingEnabled: boolean = commandGates.groupingEnabled;
  // Per-group tab strip governance (distinct from the TOP-LEVEL
  // `paneSwitching.showTabStrip`): with the strip suppressed a group renders
  // only its active member; the keyboard group commands stay live.
  const showGroupTabStrip: boolean =
    interactionCapabilities.grouping.showGroupTabStrip;
  // Alt/Opt+click header multi-select → group. Gated by its own opt-out flag
  // AND the `grouping` capability (the whole point is to reach `group-leaves`),
  // so with grouping off the Group control is suppressed and a modified header
  // click degrades to a plain click.
  const isMultiSelectGroupingEnabled: boolean =
    interactionCapabilities.paneSwitching.multiSelectGrouping &&
    isGroupingEnabled;
  const showSwitcherOverlay: boolean =
    isPaneSwitchingEnabled &&
    interactionCapabilities.paneSwitching.showSwitcherOverlay;
  // Double-click a tab to toggle its leaf's maximize. Gated by BOTH the
  // pane-switching `tabDoubleClickMaximize` opt-out AND the `maximize`
  // capability (a tab cannot maximize when maximize itself is disabled). The
  // dispatch is routed through `dispatchCommand` so it converges with the
  // `Alt+Enter` keybinding on one maximize state.
  const tabDoubleClickMaximizeEnabled: boolean =
    isMaximizeEnabled &&
    interactionCapabilities.paneSwitching.tabDoubleClickMaximize;
  const keymap: ResolvedTilingKeymap = interactionCapabilities.keymap;
  return {
    isRearrangeEnabled, isTouchRearrangeEnabled, rearrangeGatedLeafIds, isLeafRearrangeEligible,
    liveDragModeEnabled, isDragRecoveryEnabled, dragRecoveryMaxIdleMs, isFocusSelectionEnabled,
    isMaximizeEnabled, isTitleBarSizingEnabled, isTitleBarAcquireSpaceEnabled, isCollapseEnabled,
    isPaneSwitchingEnabled, showTabStripMode, paneTabStripOptions, isTitleBarDoubleClickEnabled,
    keepGroupTabStrip, showContentToggle, isPaneContentVisible, setIsPaneContentVisible, isMasterLayoutEnabled,
    isGroupingEnabled, showGroupTabStrip, isMultiSelectGroupingEnabled, showSwitcherOverlay,
    tabDoubleClickMaximizeEnabled, keymap,
  };
}
