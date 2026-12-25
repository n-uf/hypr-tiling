import type * as React from "react";
import type { DragMachineState } from "../../../../engine/drag-machine";
import type { FoldLookup } from "../../../fold-lookup";
import type { TilingLayoutNode } from "../../../types";
import type { StablePaneEntry } from "../../pane-identity";
import type { PaneHiddenMode } from "../../pane-visibility";
import type { RendererProps } from "../base/renderer-props";
import type { CommandGates } from "../base/use-command-gates";
import type { InteractionSwitches } from "../base/use-interaction-switches";
import type { MeasuredSize } from "../base/use-measured-size";
import type { PaneIdentity } from "../base/use-pane-identity";
import type { RendererElements } from "../base/use-renderer-elements";
import type { RendererTheme } from "../base/use-renderer-theme";
import type { StablePaneSlots } from "../base/use-stable-pane-slots";
import type { CommandDispatch } from "../commands/use-command-dispatch";
import type { DividerHandlers } from "../commands/use-divider-handlers";
import type { FocusCommands } from "../commands/use-focus-commands";
import type { PaneControls } from "../commands/use-pane-controls";
import type { DisplayFolds } from "../drawn/use-display-folds";
import type { DragHit } from "../drawn/use-drag-hit";
import type { DrawnMaximize } from "../drawn/use-drawn-maximize";
import type { LiftGeometry } from "../drawn/use-lift-geometry";
import type { LiveDragDisplay } from "../drawn/use-live-drag-display";
import type { PaneTabs } from "../drawn/use-pane-tabs";
import type { DragCursor } from "../held/use-drag-cursor";
import type { DragTelemetry } from "../held/use-drag-telemetry";
import type { HeldLookLayer } from "../held/use-held-look";
import type { ViewportMeasure } from "../held/use-viewport-measure";
import type { GroupPress } from "../input/use-group-press";
import type { LiveHitLog } from "../input/use-live-hit-log";
import type { SpringLoadRearm } from "../input/use-spring-load-rearm";
import type { DragActivity } from "../interaction/use-drag-activity";
import type { DragGesture } from "../interaction/use-drag-gesture";
import type { InteractionMachine } from "../interaction/use-interaction-controller";
import type { InteractionSlices } from "../interaction/use-interaction-slices";
import type { SpringLoadBridge } from "../interaction/use-spring-load-bridge";
import type { FoldedSplitRenderer } from "./use-render-folded-split";

/** What the functions that draw one node of the layout read, and the place each node is drawn at. */

/** Draws `node` and everything under it. */
export type RenderBranch = (
  // This render's stable-mode pane entries: each pane drawn adds its own.
  // An argument, not a ref: a render React discards leaves nothing behind,
  // and the callback keeps its identity.
  paneEntries: Map<string, StablePaneEntry>,
  node: TilingLayoutNode,
  containerWidthPx: number,
  containerHeightPx: number,
  // The lifted pane itself (rendered outside the tree): never its own
  // held-slot reservation.
  isLiftedPane?: boolean,
  // The plan this subtree is drawn with: the tree's, or inside a fold's
  // folded side, that fold's preview.
  lookup?: FoldLookup,
  // Whether this subtree is seen: shown, on a folded side (drawn under
  // `display: none`), or a place the frame does not draw (the tree under
  // a maximized pane, a group's inactive tab), also hidden by display.
  hidden?: PaneHiddenMode,
  // On the way to the maximized pane: the box this node has at rest (it
  // is drawn over the whole box). What the maximized pane covers keeps
  // its size at rest. Elsewhere the box it is drawn in.
  restBox?: { readonly width: number; readonly height: number } | null,
) => React.ReactElement;

/** Where a node is drawn: its box, its box at rest, and the plan and the mode it is drawn with. */
export interface BranchPlace {
  readonly paneEntries: Map<string, StablePaneEntry>;
  readonly containerWidthPx: number;
  readonly containerHeightPx: number;
  readonly restWidthPx: number;
  readonly restHeightPx: number;
  readonly isLiftedPane: boolean;
  readonly lookup: FoldLookup;
  readonly hidden: PaneHiddenMode;
}

/** The committed render's values a node is drawn from, with the renderer of its children. */
export type BranchInputs = Pick<
    RendererProps,
    | "layout" | "tiles" | "config" | "renderGroupTabLabel" | "renderTile" | "showDropPreviewOverlays"
    | "observabilityColors" | "observabilityColorEnables" | "showDropBorderHints" | "showDropIntentTranslucentBg"
    | "showDropIntentDebug" | "showPaneHitZones" | "onLiveHitLogChange" | "workspaceId" | "tileSeatCounts"
  > &
  Pick<RendererTheme, "theme" | "dragChrome"> &
  Pick<PaneIdentity, "paneIdentityMode"> &
  Pick<StablePaneSlots, "keptOrderKeys" | "mountedPoolTilesRef" | "registerStablePaneSlot"> &
  Pick<CommandGates, "interactionCapabilities"> &
  Pick<MeasuredSize, "isViewportMeasured" | "isLayoutFolded"> &
  Pick<
    InteractionSwitches,
    | "isTouchRearrangeEnabled" | "isLeafRearrangeEligible" | "liveDragModeEnabled" | "isFocusSelectionEnabled"
    | "isMaximizeEnabled" | "isTitleBarSizingEnabled" | "isTitleBarAcquireSpaceEnabled" | "isCollapseEnabled"
    | "isTitleBarDoubleClickEnabled" | "keepGroupTabStrip" | "isPaneContentVisible" | "isGroupingEnabled"
    | "showGroupTabStrip" | "isMultiSelectGroupingEnabled"
  > &
  Pick<RendererElements, "groupDropTargetRefFor"> &
  Pick<InteractionMachine, "controller" | "dispatchDrag" | "dragStateRef"> &
  Pick<DragGesture, "raisedTileId" | "lastDragClientPointRef" | "pressHandleRef"> &
  Pick<DragActivity, "dragSourceLeafId" | "dragSubject" | "dropState" | "presentationSourceLeafId" | "isDragActive"> &
  Pick<SpringLoadBridge, "restoringFocusRef"> &
  Pick<InteractionSlices, "moveModeState" | "multiSelection" | "paneHitZonesAlphaSafe" | "drawnClientRectOf"> &
  Pick<DrawnMaximize, "activeFocusedLeafId" | "activeMaximizedLeafId" | "dragShownTabLeafId" | "paneTabLeafIds"> &
  Pick<PaneTabs, "showPaneTabStrip"> &
  Pick<DragHit, "isLiveDragging" | "dragSourceTileId" | "drawnTileSizing"> &
  Pick<LiveDragDisplay, "displayLayout"> &
  Pick<DisplayFolds, "maximizePathIds" | "keptOrderPlaces"> &
  Pick<LiftGeometry, "heldSlotLeafId"> &
  Pick<HeldLookLayer, "isLeafMotionOverflowWindow"> &
  Pick<DragCursor, "prefersReducedMotion"> &
  Pick<DragTelemetry, "paneHitZoneDebugByLeafId"> &
  Pick<ViewportMeasure, "setSplitContainerRef" | "setGroupTabStripRef"> &
  Pick<DividerHandlers, "beginResize" | "handleSeparatorKeyDown"> &
  Pick<FocusCommands, "setFocusedLeaf" | "clearMultiSelection" | "toggleMultiSelect"> &
  Pick<CommandDispatch, "dispatchCommandRef" | "countTitleBarPress"> &
  Pick<
    PaneControls,
    | "multiSelectionActionNow" | "paneControlsByLeafId" | "groupMultiSelection" | "dispatchClearMultiSelection"
  > &
  Pick<SpringLoadRearm, "groupFrameClientRect"> &
  Pick<LiveHitLog, "resolveLiveHitLogState"> &
  Pick<GroupPress, "groupContextByActiveLeafId" | "beginGroupStripPress"> &
  Pick<FoldedSplitRenderer, "renderFoldedSplit"> & {
    readonly dragState: { readonly phase: DragMachineState["phase"] };
    readonly viewportSize: { readonly width: number; readonly height: number };
    readonly renderBranch: RenderBranch;
  };
