import * as React from "react";
import type { FoldLookup } from "../../../fold-lookup";
import type { TilingLayoutNode } from "../../../types";
import type { StablePaneEntry } from "../../pane-identity";
import type { PaneHiddenMode } from "../../pane-visibility";
import type { RendererInput } from "../input/use-renderer-input";
import type { BranchInputs, BranchPlace, RenderBranch } from "./branch-types";
import { drawGroup } from "./draw-group";
import { drawLeaf } from "./draw-leaf";
import { drawMaster } from "./draw-master";
import { drawSplit } from "./draw-split";
import type { FoldedSplitRenderer } from "./use-render-folded-split";

/** Draws one node of the layout, and everything under it. */
export interface BranchRenderer {
  readonly renderBranch: RenderBranch;
}

export function useRenderBranch(stage: RendererInput & {
  readonly folded: FoldedSplitRenderer;
}): BranchRenderer {
  const {
    props: {
      layout, tiles, config, renderGroupTabLabel, renderTile, showDropPreviewOverlays, observabilityColors,
      observabilityColorEnables, showDropBorderHints, showDropIntentTranslucentBg, showDropIntentDebug,
      showPaneHitZones, onLiveHitLogChange, workspaceId: paneWorkspaceId, tileSeatCounts,
    },
    look: { theme, dragChrome },
    identity: { paneIdentityMode },
    stable: { keptOrderKeys, mountedPoolTilesRef, registerStablePaneSlot },
    gates: { interactionCapabilities },
    size: { viewportSize, isViewportMeasured, isLayoutFolded },
    switches: {
      isTouchRearrangeEnabled, isLeafRearrangeEligible, liveDragModeEnabled, isFocusSelectionEnabled,
      isMaximizeEnabled, isTitleBarSizingEnabled, isTitleBarAcquireSpaceEnabled, isCollapseEnabled,
      isTitleBarDoubleClickEnabled, keepGroupTabStrip, isPaneContentVisible, isGroupingEnabled,
      showGroupTabStrip, isMultiSelectGroupingEnabled,
    },
    elements: { groupDropTargetRefFor },
    machine: { controller, dragState, dispatchDrag, dragStateRef },
    gesture: { raisedTileId, lastDragClientPointRef, pressHandleRef },
    activity: { dragSourceLeafId, dragSubject, dropState, presentationSourceLeafId, isDragActive },
    spring: { restoringFocusRef },
    slices: { moveModeState, multiSelection, paneHitZonesAlphaSafe, drawnClientRectOf },
    maximize: { activeFocusedLeafId, activeMaximizedLeafId, dragShownTabLeafId, paneTabLeafIds },
    tabs: { showPaneTabStrip },
    hit: { isLiveDragging, dragSourceTileId, drawnTileSizing },
    live: { displayLayout },
    display: { maximizePathIds, keptOrderPlaces, displayFoldLookup },
    lift: { heldSlotLeafId },
    layer: { isLeafMotionOverflowWindow },
    cursor: { prefersReducedMotion },
    telemetry: { paneHitZoneDebugByLeafId },
    refs: { setSplitContainerRef, setGroupTabStripRef },
    divider: { beginResize, handleSeparatorKeyDown },
    focus: { setFocusedLeaf, clearMultiSelection, toggleMultiSelect },
    dispatch: { dispatchCommandRef, countTitleBarPress },
    controls: { multiSelectionActionNow, paneControlsByLeafId, groupMultiSelection, dispatchClearMultiSelection },
    rearm: { groupFrameClientRect },
    hitLog: { resolveLiveHitLogState },
    group: { groupContextByActiveLeafId, beginGroupStripPress },
    folded: { renderFoldedSplit },
  } = stage;
  const renderBranch: RenderBranch = React.useCallback(
    (
      // This render's stable-mode pane entries: each pane drawn adds its own.
      // An argument, not a ref: a render React discards leaves nothing behind,
      // and the callback keeps its identity.
      paneEntries: Map<string, StablePaneEntry>,
      node: TilingLayoutNode,
      containerWidthPx: number,
      containerHeightPx: number,
      // The lifted pane itself (rendered outside the tree): never its own
      // held-slot reservation.
      isLiftedPane: boolean = false,
      // The plan this subtree is drawn with: the tree's, or inside a fold's
      // folded side, that fold's preview.
      lookup: FoldLookup = displayFoldLookup,
      // Whether this subtree is seen: shown, on a folded side (drawn under
      // `display: none`), or a place the frame does not draw (the tree under
      // a maximized pane, a group's inactive tab), also hidden by display.
      hidden: PaneHiddenMode = "shown",
      // On the way to the maximized pane: the box this node has at rest (it
      // is drawn over the whole box). What the maximized pane covers keeps
      // its size at rest. Elsewhere the box it is drawn in.
      restBox: { readonly width: number; readonly height: number } | null = null,
    ): React.ReactElement => {
      const restWidthPx: number = restBox?.width ?? containerWidthPx;
      const restHeightPx: number = restBox?.height ?? containerHeightPx;
      const place: BranchPlace = {
        paneEntries,
        containerWidthPx,
        containerHeightPx,
        restWidthPx,
        restHeightPx,
        isLiftedPane,
        lookup,
        hidden,
      };
      const inputs: BranchInputs = {
        // eslint-disable-next-line react-hooks/immutability -- a recursive call, made when the callback runs, after its declaration
        renderBranch,
        // The fields the callback is keyed on, not the objects: both change identity more often.
        dragState: { phase: dragState.phase },
        viewportSize: { width: viewportSize.width, height: viewportSize.height },
        layout,
        tiles,
        config,
        renderGroupTabLabel,
        renderTile,
        showDropPreviewOverlays,
        observabilityColors,
        observabilityColorEnables,
        showDropBorderHints,
        showDropIntentTranslucentBg,
        showDropIntentDebug,
        showPaneHitZones,
        onLiveHitLogChange,
        workspaceId: paneWorkspaceId,
        tileSeatCounts,
        theme,
        dragChrome,
        paneIdentityMode,
        keptOrderKeys,
        mountedPoolTilesRef,
        registerStablePaneSlot,
        interactionCapabilities,
        isViewportMeasured,
        isLayoutFolded,
        isTouchRearrangeEnabled,
        isLeafRearrangeEligible,
        liveDragModeEnabled,
        isFocusSelectionEnabled,
        isMaximizeEnabled,
        isTitleBarSizingEnabled,
        isTitleBarAcquireSpaceEnabled,
        isCollapseEnabled,
        isTitleBarDoubleClickEnabled,
        keepGroupTabStrip,
        isPaneContentVisible,
        isGroupingEnabled,
        showGroupTabStrip,
        isMultiSelectGroupingEnabled,
        groupDropTargetRefFor,
        controller,
        dispatchDrag,
        dragStateRef,
        raisedTileId,
        lastDragClientPointRef,
        pressHandleRef,
        dragSourceLeafId,
        dragSubject,
        dropState,
        presentationSourceLeafId,
        isDragActive,
        restoringFocusRef,
        moveModeState,
        multiSelection,
        paneHitZonesAlphaSafe,
        drawnClientRectOf,
        activeFocusedLeafId,
        activeMaximizedLeafId,
        dragShownTabLeafId,
        paneTabLeafIds,
        showPaneTabStrip,
        isLiveDragging,
        dragSourceTileId,
        drawnTileSizing,
        displayLayout,
        maximizePathIds,
        keptOrderPlaces,
        heldSlotLeafId,
        isLeafMotionOverflowWindow,
        prefersReducedMotion,
        paneHitZoneDebugByLeafId,
        setSplitContainerRef,
        setGroupTabStripRef,
        beginResize,
        handleSeparatorKeyDown,
        setFocusedLeaf,
        clearMultiSelection,
        toggleMultiSelect,
        dispatchCommandRef,
        countTitleBarPress,
        multiSelectionActionNow,
        paneControlsByLeafId,
        groupMultiSelection,
        dispatchClearMultiSelection,
        groupFrameClientRect,
        resolveLiveHitLogState,
        groupContextByActiveLeafId,
        beginGroupStripPress,
        renderFoldedSplit,
      };
      if (node.kind === "leaf") {
        return drawLeaf(inputs, place, node);
      }
      // Group arm: N leaves share ONE slot as a
      // stacked group with a tab strip across the top — only the active member
      // renders below (the stacking contract). Tabs switch the active member via
      // the `group-tab-jump` command (routed through the same `dispatchCommand`).
      if (node.kind === "group") {
        return drawGroup(inputs, place, node);
      }
      // Master/stack arm: a split set to `layoutMode:
      // "master"` flattens its descendant slots and positions each ABSOLUTELY
      // from the same `resolveMasterStackFootprints` geometry the hit-testing /
      // overlay / focus layers read — so the rendered DOM and the resolved
      // footprints can never diverge. Dwindle (the default) falls through to the
      // recursive flex spine below.
      if (node.layoutMode === "master") {
        return drawMaster(inputs, place, node);
      }
      return drawSplit(inputs, place, node);
    },
    [
      beginResize,
      controller,
      displayFoldLookup,
      renderFoldedSplit,
      handleSeparatorKeyDown,
      isViewportMeasured,
      displayLayout,
      drawnTileSizing,
      viewportSize.width,
      viewportSize.height,
      moveModeState,
      config,
      tileSeatCounts,
      paneWorkspaceId,
      isCollapseEnabled,
      paneTabLeafIds,
      dragShownTabLeafId,
      drawnClientRectOf,
      dispatchDrag,
      activeFocusedLeafId,
      activeMaximizedLeafId,
      maximizePathIds,
      dragSourceLeafId,
      dragState.phase,
      isDragActive,
      presentationSourceLeafId,
      heldSlotLeafId,
      dragSubject,
      beginGroupStripPress,
      groupFrameClientRect,
      dragSourceTileId,
      raisedTileId,
      isLiveDragging,
      dropState,
      interactionCapabilities,
      isLeafMotionOverflowWindow,
      liveDragModeEnabled,
      isFocusSelectionEnabled,
      isMaximizeEnabled,
      isTitleBarSizingEnabled,
      isTitleBarAcquireSpaceEnabled,
      dispatchCommandRef,
      isLayoutFolded,
      isLeafRearrangeEligible,
      isTouchRearrangeEnabled,
      renderGroupTabLabel,
      renderTile,
      resolveLiveHitLogState,
      setFocusedLeaf,
      setSplitContainerRef,
      paneHitZonesAlphaSafe,
      onLiveHitLogChange,
      showDropIntentDebug,
      showDropBorderHints,
      showDropIntentTranslucentBg,
      showDropPreviewOverlays,
      showPaneHitZones,
      paneHitZoneDebugByLeafId,
      observabilityColors,
      observabilityColorEnables,
      tiles,
      isGroupingEnabled,
      showGroupTabStrip,
      showPaneTabStrip,
      keepGroupTabStrip,
      isTitleBarDoubleClickEnabled,
      countTitleBarPress,
      prefersReducedMotion,
      groupContextByActiveLeafId,
      keptOrderKeys,
      keptOrderPlaces,
      isMultiSelectGroupingEnabled,
      multiSelection,
      multiSelectionActionNow,
      paneControlsByLeafId,
      toggleMultiSelect,
      groupMultiSelection,
      clearMultiSelection,
      dispatchClearMultiSelection,
      layout,
      setGroupTabStripRef,
      groupDropTargetRefFor,
      isPaneContentVisible,
      theme,
      dragChrome,
      paneIdentityMode,
      registerStablePaneSlot,
      dragStateRef,
      lastDragClientPointRef,
      mountedPoolTilesRef,
      pressHandleRef,
      restoringFocusRef,
    ],
  );
  return { renderBranch };
}
