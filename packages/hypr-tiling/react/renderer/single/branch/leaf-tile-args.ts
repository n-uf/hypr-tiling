import type * as React from "react";
import { hasMultiSelectionEntry, multiSelectionEntryOf } from "../../../../engine/multi-selection";
import { resolveSizingMode } from "../../../../engine/pane-sizing";
import { paneControlCommand } from "../../../../engine/pane-controls";
import type {
  TilingDefaultTileProps,
  TilingFocusDirection,
  TilingLeafNode,
  TilingLiveHitLogState,
  TilingRenderTileProps,
  TilingTitleBarSizingMode,
} from "../../../types";
import { dropIntentAxisPathLabel, resolveLeafDropPreviewForMode } from "../../drop-preview";
import { groupContextForLeaf } from "../../layout-places";
import { NO_ACQUIRE_SPACE } from "../../no-acquire-space";
import { isShownMode } from "../../pane-visibility";
import type { BranchInputs, BranchPlace } from "./branch-types";
import { focusLeaf, pressLeafHandle } from "./leaf-press";
import type { LeafState } from "./leaf-state";

/** What the host's `renderTile` gets for the pane `node` holds. */
export function leafTileArgs(
  inputs: BranchInputs,
  { containerWidthPx, hidden }: BranchPlace,
  node: TilingLeafNode,
  state: LeafState,
): TilingRenderTileProps {
  const {
    layout, onLiveHitLogChange, workspaceId: paneWorkspaceId, tileSeatCounts, isTouchRearrangeEnabled,
    isLeafRearrangeEligible, liveDragModeEnabled, isFocusSelectionEnabled, isMaximizeEnabled, isTitleBarSizingEnabled,
    isTitleBarAcquireSpaceEnabled, isCollapseEnabled, isTitleBarDoubleClickEnabled, isPaneContentVisible,
    isMultiSelectGroupingEnabled, groupDropTargetRefFor, dragStateRef, dragSourceLeafId, dropState, isDragActive,
    multiSelection, activeFocusedLeafId, paneTabLeafIds, toggleMultiSelect, dispatchCommandRef,
    multiSelectionActionNow, paneControlsByLeafId, groupMultiSelection, dispatchClearMultiSelection,
    resolveLiveHitLogState, groupContextByActiveLeafId,
  } = inputs;
  const {
    tileForDisplay,
    isMoveSource,
    moveTargetPlacement,
    isDragSourceSlot,
    isMaximizedLeaf,
    paneBodyRenderMode,
    isDropTargetLeaf,
    effectiveDropZone,
  } = state;
  return {
    leafId: node.id,
    tile: tileForDisplay,
    paneOrdinal: Math.max(1, paneTabLeafIds.indexOf(node.id) + 1),
    workspaceId: paneWorkspaceId,
    seatCount: tileSeatCounts?.get(node.tileId) ?? 1,
    paneWidthPx: containerWidthPx,
    isPaneContentVisible,
    paneBodyRenderMode,
    isHidden: !isShownMode(hidden),
    isDragSource: isDragSourceSlot,
    isDragActive,
    isDropTarget: isDropTargetLeaf,
    isDropEligible:
      dragSourceLeafId != null && dragSourceLeafId !== node.id,
    isHoveringDropCandidate: dropState?.leafId === node.id,
    isInvalidDrop: false,
    isFocused: isFocusSelectionEnabled && activeFocusedLeafId === node.id,
    isRearrangeEnabled: isLeafRearrangeEligible(node.id),
    isTouchRearrangeEnabled: isLeafRearrangeEligible(node.id) && isTouchRearrangeEnabled,
    isMoveSource,
    moveTargetPlacement,
    isMaximized: isMaximizedLeaf,
    isMaximizeEnabled,
    isTitleBarDoubleClickEnabled,
    // The title-bar controls dispatch their commands (`pane-controls`):
    // a press does what `dispatch` does, and nothing where `canRun` is
    // false. Through the latest dispatch, so a callback a tile holds
    // across renders acts on the state of now.
    onToggleMaximize: (): void => {
      dispatchCommandRef.current(paneControlCommand(node.id, { kind: "maximize" }));
    },
    isTitleBarSizingEnabled,
    isTitleBarAcquireSpaceEnabled,
    widthSizingMode: resolveSizingMode(node.sizing, "width"),
    heightSizingMode: resolveSizingMode(node.sizing, "height"),
    onSetSizingMode: (mode: TilingTitleBarSizingMode): void => {
      dispatchCommandRef.current(paneControlCommand(node.id, { kind: "sizing", mode }));
    },
    onAcquireSpace: (direction: TilingFocusDirection): void => {
      dispatchCommandRef.current(paneControlCommand(node.id, { kind: "acquire-space", direction }));
    },
    // The router's answers for this render, from the computation the default tile draws from.
    canAcquireSpace: paneControlsByLeafId.get(node.id)?.canAcquireSpace ?? NO_ACQUIRE_SPACE,
    isCollapsed: node.collapsed === true,
    collapsedDimension:
      node.collapsed === true ? (node.collapsedDimension ?? null) : null,
    isCollapseEnabled,
    canToggleCollapse: paneControlsByLeafId.get(node.id)?.canToggleCollapse ?? false,
    onToggleCollapse: (): void => {
      dispatchCommandRef.current(paneControlCommand(node.id, { kind: "collapse" }));
    },
    dropZone: effectiveDropZone,
    preview: resolveLeafDropPreviewForMode(
      liveDragModeEnabled,
      node.id,
      dragSourceLeafId,
      dropState,
    ),
    // A drawn pane reads its group only as the active member (a tab torn
    // off and held is a loose pane); a hidden tab reads its own group.
    group: groupContextForLeaf(groupContextByActiveLeafId, node.id, !isShownMode(hidden)),
    groupDropTargetRef: groupDropTargetRefFor(node.id),
    isMultiSelectGroupingEnabled,
    // A member reads its group's entry: a member is never in the set.
    isMultiSelected: hasMultiSelectionEntry(multiSelection, multiSelectionEntryOf(layout, node.id)),
    multiSelectionAction: multiSelectionActionNow,
    multiSelectionCount: multiSelection.length,
    onToggleMultiSelect: (): void => {
      toggleMultiSelect(node.id);
    },
    onGroupMultiSelection: groupMultiSelection,
    onClearMultiSelection: dispatchClearMultiSelection,
    onFocus: (event?: React.SyntheticEvent<HTMLElement>): void => {
      focusLeaf(inputs, node, event);
    },
    onHandlePointerDown: (event: React.PointerEvent<HTMLElement>): void => {
      pressLeafHandle(inputs, node, event);
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>): void => {
      // Pre-drag hover telemetry only; while a drag is in flight the
      // captured window listener owns pointer moves + target resolution.
      if (dragStateRef.current.phase !== "idle") {
        return;
      }
      const liveHitLogState: TilingLiveHitLogState | null =
        resolveLiveHitLogState(event, node.id);
      onLiveHitLogChange?.(liveHitLogState);
    },
    onPointerLeave: (event: React.PointerEvent<HTMLElement>): void => {
      const nextElement: EventTarget | null = event.relatedTarget;
      if (
        nextElement instanceof HTMLElement &&
        event.currentTarget.contains(nextElement)
      ) {
        return;
      }
      if (dragStateRef.current.phase !== "idle") {
        return;
      }
      onLiveHitLogChange?.(null);
    },
  };
}

/**
 * The INTERNAL superset the built-in default pane consumes: the clean
 * consumer args PLUS the debug/observability fields (drop-intent debug
 * labels, hit-zone geometry, observability overlay colors). A custom
 * `renderTile` receives only `tileArgs` — these never leak to it.
 */
export function leafDefaultTileArgs(
  {
    showDropPreviewOverlays, observabilityColors, observabilityColorEnables, showDropBorderHints,
    showDropIntentTranslucentBg, showDropIntentDebug, showPaneHitZones, interactionCapabilities,
    isTitleBarAcquireSpaceEnabled, dropState, paneHitZonesAlphaSafe, paneHitZoneDebugByLeafId, paneControlsByLeafId,
  }: BranchInputs,
  node: TilingLeafNode,
  tileArgs: TilingRenderTileProps,
): TilingDefaultTileProps {
  return {
    ...tileArgs,
    // The map holds every leaf of the committed layout, a group's tabs too. A pane it lacks (none today) has no
    // verdict: it draws no collapse, and its arrows are drawn refused, as its render args answer.
    paneControls: paneControlsByLeafId.get(node.id) ?? {
      collapse: "hidden",
      acquireSpace: {
        left: isTitleBarAcquireSpaceEnabled ? "disabled" : "hidden",
        up: isTitleBarAcquireSpaceEnabled ? "disabled" : "hidden",
        down: isTitleBarAcquireSpaceEnabled ? "disabled" : "hidden",
        right: isTitleBarAcquireSpaceEnabled ? "disabled" : "hidden",
      },
      canToggleCollapse: false,
      canAcquireSpace: NO_ACQUIRE_SPACE,
    },
    isTouchRearrangeEnabled: tileArgs.isTouchRearrangeEnabled === true,
    dropIntentDebugPath:
      dropState?.leafId === node.id
        ? dropIntentAxisPathLabel(dropState.axisPath)
        : null,
    dropIntentDebugAction:
      dropState?.leafId === node.id ? dropState.action : null,
    showDropPreviewOverlays,
    showDropBorderHints,
    showDropIntentTranslucentBg,
    showDropIntentDebug,
    dropHitZoneCenterRatio:
      interactionCapabilities.dropHitZoneGeometry.centerRatio,
    dropHitZoneCenterRatioX:
      interactionCapabilities.dropHitZoneGeometry.centerRatioX,
    dropHitZoneCenterRatioY:
      interactionCapabilities.dropHitZoneGeometry.centerRatioY,
    paneHitZonesAlpha: paneHitZonesAlphaSafe,
    paneHitZoneDebug: showPaneHitZones
      ? (paneHitZoneDebugByLeafId.get(node.id) ?? null)
      : null,
    observabilityColors,
    observabilityColorEnables,
  };
}
