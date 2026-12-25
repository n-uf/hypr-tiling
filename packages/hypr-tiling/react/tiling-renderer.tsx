"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  isWorkspaceNavigationCommand,
  keyboardActionToCommand,
  resolveCommandGates,
  tabDoubleClickMaximizeCommand,
  type TilingCommandGates,
} from "../engine/commands";
import {
  canRunTilingCommand,
  routeTilingCommandVerdict,
  routeWorkspaceCommand,
  type TilingCommandMeasure,
  type TilingCommandSize,
  type TilingCommandState,
  type TilingCommandStep,
  type TilingCommandVerdict,
  type TilingWorkspaceCommandState,
  type TilingWorkspaceStep,
} from "../engine/command-router";
import {
  createTilingController,
  type TilingController,
  type TilingControllerHost,
  type TilingControllerState,
} from "../engine/controller";
import {
  clampCursorPointToViewport,
  resolveDragCursorPresentation,
  type DragCursorPoint,
  type DragCursorPresentation,
} from "../engine/drag-cursor";
import {
  clampHeldRectToStage,
  findLeafByTileId,
  type DragLandingGroupStrip,
} from "../engine/drag-landing";
import {
  activeDragSourceLeafId,
  activeResolvedTarget,
  canRearmDrag,
  detachDragSubject,
  dragLiftsMaximized,
  dragOwnsFrame,
  isCommittableTarget,
  presentationDragSourceLeafId,
  presentationResolvedTarget,
  resolveDragCommitFocusLeafId,
  resolveDragLandingLeafId,
  resolveExternalDropSubject,
  type DragMachinePoint,
  type DragMachineState,
  type DragPointerType,
  type DragSubject,
} from "../engine/drag-machine";
import {
  resolveDragPresentation,
  resolveInitialPaneContentVisible,
  resolvePaneBodyRenderMode,
} from "../engine/drag-presentation";
import {
  createDragWatchdog,
  type DragIdleExpiryVerdict,
  type DragLostCaptureVerdict,
  type DragWatchdog,
  resolveIdleExpiry,
  resolveLostCapture,
} from "../engine/drag-recovery";
import type {
  TilingDropIntentHitZoneDiagnostics,
  TilingDropIntentState as TilingDropState,
  TilingEdgeZone,
  TilingZoneGeometryConfig,
} from "../engine/drop-intent-resolver";
import {
  DROP_EDGE_ZONES,
  TILING_DROP_INTENT_CONFIG,
  paneZoneCenterInsetPercent,
  paneZoneClipPaths,
  resolveCenterRatios,
  resolvePaneCenterGeometry,
  toPaneLocalPoint,
} from "../engine/drop-intent-resolver";
import { createDragIntent, edgeScrollDepth, edgeScrollStep, type DragIntent } from "@n-uf/motion/drag";
import {
  decideSplit,
  paintedSpines,
  paneRegion,
  type PaneRegionOptions,
  type RailOffset,
  type Rect,
  type SplitDecision,
  type SplitFoldGeometry,
  type SplitSide,
  type TilingAfter,
  type TilingBasis,
  type TilingDrag,
  type TilingHeld,
  type TilingHit,
  type TilingHitRead,
  type TilingHitTarget,
  type TilingLaidOut,
  type TilingRefusal,
} from "@n-uf/placement/tiling";
import { SETTLE_TEMPO } from "@n-uf/motion";
import { createBrowserClock, prefersReducedMotion as readPrefersReducedMotion } from "@n-uf/motion/browser";
import type { FrameSource } from "@n-uf/motion/clock";
import { createTilingFrameLoop, type TilingFrameLoop } from "../engine/frame-loop";
import {
  createLeafMotion,
  type LeafMotion,
  type LeafMotionFrame,
  type LeafMotionTick,
} from "../engine/leaf-motion";
import {
  createHeldLookMotion,
  fullHeldLookFrame,
  heldLookFrame,
  measureHeldTitleBar,
  resolveHeldLook,
  type ResolvedHeldLook,
  type HeldLookFrame,
  type HeldLookGeometry,
  type HeldLookMotion,
} from "../engine/held-look";
import { isTitleBarStrip } from "../engine/title-bar-strip";
import {
  pruneFocusHistory,
  pushFocusHistory,
  type FocusHistory,
} from "../engine/focus-history";
import {
  arrivalFocus,
  arrivalMaximize,
  drawnMemoryEntry,
  forgottenWorkspaceIds,
  rememberedFocusEntry,
  staleFocusReplacement,
  workspaceArrivalFor,
  workspaceStepMemory,
  workspaceSwitchArrival,
  type TilingSwitchArrival,
  type TilingWorkspaceArrival,
  type TilingWorkspaceCommitRecord,
  type TilingWorkspaceMemory,
  type TilingWorkspaceMemoryEntry,
} from "../engine/workspace-memory";
import { heldLeafIdsOf, liftEndOf, liftGiveBack, type TilingLiftEnd, type TilingLiftRecord } from "../engine/maximize-lift";
import { expandLeavesToFit } from "../engine/expand";
import { defaultPaneShortLabel, TILING_PANE_SHORT_MESSAGE_MS } from "../engine/pane-short";
import { settleStaleFocusAndMaximize, type TilingStaleSettle } from "../engine/command-step";
import { createTilingRequestedState, type TilingRequestedPatch, type TilingRequestedState } from "../engine/command-chain";
import {
  createFitSlotState,
  fitStep,
  firstShortLeafId,
  flushFitSlot,
  queueFitRequest,
  queueResetForFit,
  switchFitWorkspace,
  type FitFlushResult,
  type FitGate,
  type FitSlotState,
} from "../engine/fit-step";
import { fitLayoutToContent } from "../engine/fit-layout";
import { createCommandNotice, sameData, type TilingCommandNotice } from "../engine/command-notice";
import {
  shouldArmIdleWatchdog,
  type DragInputDriver,
} from "../engine/input-driver";
import { isResizeAxisEnabled } from "../engine/interaction-capabilities";
import { matchKeyBinding } from "../engine/keybindings";
import {
  LAYOUT_FILL_SLACK_TOLERANCE_PX,
  LAYOUT_RECONCILE_IDLE_MS,
  expectedTileIdsFromHostTiles,
  layoutCoversExpectedTiles,
  measureLayoutFillSlackPx,
  normalizeLayout,
} from "../engine/layout-normalize";
import {
  tileSizingEntryForLayout,
  type FrozenTileSizingMap,
} from "../engine/least-size";
import {
  collectLeafFootprints,
  collectMasterSlots,
  footprintsByLeafId,
  resolveMasterParams,
  resolveMasterStackCssFootprints,
  resolveMasterStackFootprints,
  drawnSplitDecision,
  layoutSplitDecisions,
  slotRepresentativeLeafId,
  splitDecisionSides,
  storedRatio,
  type TilingRect,
} from "../engine/leaf-geometry";
import type { TilingFold, TilingFoldPlan, TilingFoldSide, TilingKeptSplit } from "../engine/fold-plan";
import { resolveFoldLayout, resolveFoldLayoutInOrder } from "../engine/fold-layout";
import { carriedEndOrder, foldOrderOf, foldOrderToFront } from "../engine/fold-order";
import {
  parkEndOrder,
  resolveFoldSpringLoad,
  SPINE_DWELL_IDLE,
  spineDwellFireAt,
  spineDwellHover,
  spineDwellTick,
  spineOpenOrder,
  spineParkKey,
  type SpineDwellState,
} from "../engine/spine-open";
import { FOLD_FLIP_ATTRIBUTE, FOLD_SPLIT_ATTRIBUTE, foldFlipToken } from "../engine/fold-swipe";
import { isSecondFinger } from "./second-finger";
import { useFoldSwipe } from "./use-fold-swipe";
import { FoldFlipCapture } from "./fold-flip-capture";
import { PaneScrollKeeper, STABLE_PANE_ATTRIBUTE } from "./pane-scroll-keeper";
import { createUnpaintedArrival, type UnpaintedArrival } from "./unpainted-arrival";
import { attachPaneOverscroll } from "./pane-overscroll";
import { HIDDEN_PANE_PLACE_SELECTOR, HiddenFocusKeeper } from "./hidden-focus-keeper";
import { movePaneNode } from "./move-pane-node";
import type { KeptOrderKey } from "./keep-order-keys";
import { useKeptOrderKeys, type KeptOrderKeys } from "./use-kept-order-keys";
import { FOLD_INCOMING_ATTRIBUTE, foldIncomingValue, foldLookupOf, foldPreviewsOf, type FoldLookup } from "./fold-lookup";
import { isInteractiveControlTarget } from "../engine/interactive-controls";
import { styleVariableRef } from "../engine/style-variables";
import type { MeasurementPort } from "../engine/measurement-port";
import {
  EMPTY_MULTI_SELECTION,
  EMPTY_MULTI_SELECTION_READ,
  hasMultiSelectionEntry,
  isMultiSelectModifierActive,
  liveMultiSelection,
  multiSelectionAction,
  multiSelectionEntryOf,
  multiSelectionKeyOf,
  toggleMultiSelectionEntry,
} from "../engine/multi-selection";
import {
  crossAxisDimension,
  effectiveCrossPinPx,
  resolveSizingMode,
  splitBoundaryGutterPx,
  titleBarSizingModeId,
} from "../engine/pane-sizing";
import { isKeyLeftToPage } from "./key-yield";
import {
  advancePaneSwitcher,
  chordRequiresModifier,
  commitPaneSwitcher,
  isSwitcherHoldReleased,
  jumpPaneSwitcher,
  matchKeyChord,
  matchKeymapAction,
  openPaneSwitcher,
  paneNumberOf,
  readNumberedPaneIds,
} from "../engine/pane-switching";
import {
  paneControlCommand,
  paneControlsAvailability,
  type TilingPaneControlAvailability,
  type TilingPaneControlsAvailability,
} from "../engine/pane-controls";
import type { PointerCapturePort } from "../engine/pointer-capture-port";
import { resolveProjectedLandingOverlays } from "../engine/drag-landing";
import {
  collectStaticGatedLeafIds,
  createLayoutTilingDrag,
  deriveDropCommit,
  deriveDropPreviewTree,
  resolveTilingSwapPreview,
  sameLayoutTree,
  tilingStillTiles,
  tilingDragParts,
  tilingDragZoneRefusals,
  tilingHitPaneCenter,
  type TilingPaneCenterZone,
  tilingDropStateOf,
  tilingRefusedDropStateOf,
  type TilingDragPartGeometry,
  type TilingDragTree,
  type TilingSwapPreview,
} from "../engine/tiling-drag-tree";
import {
  collectGroups,
  diffCollapsedLeaves,
  findGroupContainingLeaf,
  findLeafById,
  isStructurallyValidLayout,
  layoutWithMaximizedGroupMember,
  readLeafNodeIds,
  updateSplitRatio,
} from "../engine/state";
import {
  TILING_DEFAULT_WORKSPACE_PLACEMENT,
  TILING_MAIN_WORKSPACE_ID,
  activeWorkspace,
  defaultWorkspaceMintLeafId,
  layoutsEqual,
  moveGroupToWorkspace,
  moveLeafToWorkspace,
  queryWorkspaceSet,
  repairWorkspaceSet,
  setWorkspaceLayout,
  switchWorkspace,
  workspaceSetEquals,
  workspaceSetIssues,
  type TilingWorkspace,
  type TilingWorkspaceSet,
  type TilingWorkspaceSetIssue,
} from "../engine/workspace-set";
import {
  TILING_SPRING_LOAD_DEFAULTS,
  TILING_SPRING_LOAD_INITIAL_STATE,
  springLoadFireAt,
  springLoadReducer,
  type TilingSpringLoadConfig,
  type TilingSpringLoadEvent,
  type TilingSpringLoadIntent,
  type TilingSpringLoadState,
} from "../engine/workspace-spring-load";
import type { TilingWorkspaceTransitionMode } from "../engine/workspace-transition";
import type {
  ResolvedTilingDropHitZoneGeometryCapability,
  ResolvedTilingGroupTabStripOptions,
  ResolvedTilingInteractionCapabilities,
  TilingInteractionCapabilities,
  ResolvedTilingKeymap,
  TilingCommand,
  TilingCommandHandle,
  TilingDefaultTileProps,
  TilingDragPreview,
  TilingClientPoint,
  TilingExternalDragHover,
  TilingExternalDragHoverResolver,
  TilingExternalDropSubject,
  TilingOnExternalDrop,
  TilingDropIntentDebugState,
  TilingFitToContent,
  TilingFocusDirection,
  TilingGroupMemberView,
  TilingGroupNode,
  TilingKeyboardAction,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingChromeFocusOutline,
  TilingLeafDropPreview,
  TilingLeafDropZone,
  TilingLeafNode,
  TilingLiveHitLogState,
  TilingMoveModeState,
  TilingMovePlacement,
  MultiSelectionAction,
  TilingMultiSelection,
  TilingMultiSelectionEntry,
  TilingObservabilityColorConfig,
  TilingObservabilityColorEnableConfig,
  TilingPaneBodyRenderMode,
  TilingPaneCollapsedChangeEvent,
  TilingPaneIdentityMode,
  TilingPaneFit,
  TilingPaneShortEvent,
  TilingPaneTab,
  ResolvedTilingPaneTabStripOptions,
  TilingPaneFootprint,
  TilingPaneHitZoneCandidateDebugState,
  TilingPaneHitZoneOverlayDebugState,
  TilingPaneSwitcherState,
  TilingProjectedLandingOverlay,
  TilingProjectedLandingSubject,
  TilingRenderTileGroupContext,
  TilingRenderTileProps,
  TilingOverlayPortalContainer,
  TilingRendererModeProps,
  TilingRendererObservabilityProps,
  TilingRendererProps,
  TilingRendererWorkspaceSetProps,
  TilingWorkspaceSwitchVia,
  TilingControlledChangeReason,
  TilingSplitAxis,
  TilingSplitNode,
  TilingSplitResizeState,
  TilingTile,
  TilingTileAccent,
  TilingTileSizingSource,
  TilingTileAccentSwatch,
  TilingTitleBarSizingMode,
} from "./types";
import { TILING_DEFAULT_COLLAPSED_EXTENT_PX, resolveInteractionCapabilities } from "./types";
import { cn } from "./cn";
import {
  GroupTabStrip,
  TabStrip,
  tabStripRenderedHeight,
  type GroupTabStripMember,
  type TabStripItem,
} from "./group-tab-strip";
import { createDomMeasurementPort } from "./dom-measurement-port";
import { createDomPointerCapturePort } from "./dom-pointer-capture-port";
import { WORKSPACE_TRANSITION_LAYER_ATTR } from "./dom-view-capture";
import { isDevelopment } from "./development";
import {
  createPaneRootCheckState,
  disposePaneRootCheck,
  findPaneRoot,
  isFocusablePane,
  paneOfDocumentFocus,
  paneRootFromElement,
  paneRootIn,
  reviewPaneRoots,
  type PaneRootCheckState,
} from "./pane-root";
import {
  clearLeafMotion,
  leafFrameChange,
  leafMotionFrameLoop,
  measureLeafFrame,
  measureLeafLayoutRect,
  reportLeafMotionProbe,
  type LeafFrameChange,
  type LeafFrameGeometry,
  writeGroupStripMotion,
  writeLeafMotionFrame,
} from "./leaf-motion-dom";
import { TILING_TILE_ACCENT_SWATCHES } from "../engine/accent-hues";
import {
  DEAD_CONTROL_DIM,
  TILING_THEMES,
  TilingThemeProvider,
  resolveControlDisabled,
  resolveDragChrome,
  resolvePaneDropAffordanceClasses,
  resolveSurfaceInk,
  resolveTilingTheme,
  useTilingTheme,
  type TilingTheme,
  type TilingThemeDragChromeTokens,
  type TilingThemeId,
} from "./theme";
import { handleTouchAction, TilingPaneTitleBarContent } from "./tiling-pane-primitives";
import { useTitleBarDoublePress } from "./use-title-bar-double-press";
import {
  useWorkspaceSwipeDriver,
  useWorkspaceSwipeStore,
  type TilingWorkspaceSwipeStore,
} from "./use-workspace-swipe";
import { fadeOutClaimedLayer } from "./claim-fade";
import {
  clientToViewportLength,
  clientToViewportPoint,
  measureViewportClientFrame,
  placeFixedLayer,
  type ViewportClientFrame,
} from "./viewport-frame";
import { useLatestRef } from "./use-latest-ref";
import { useMirroredState } from "./use-mirrored-state";
import {
  WorkspaceTransitionStageView,
  type TilingWorkspaceTransitionCard,
} from "./workspace-transition";
import {
  WorkspaceSwitchSentinel,
  swipeInputsOf,
  useWorkspaceSwipeStage,
  workspaceCardOf,
  workspaceSwitchDirection,
  type TilingWorkspaceTransitionBridge,
  type WorkspaceSwipeStage,
} from "./workspace-swipe-stage";

/** Same external target (kind / targetId / workspaceId) — the point may differ. */
function isSameExternalDragTarget(
  a: TilingExternalDragHover | null,
  b: TilingExternalDragHover | null,
): boolean {
  if (a == null || b == null) {
    return a === b;
  }
  if (a.targetId !== b.targetId || (a.kind ?? "external") !== (b.kind ?? "external")) {
    return false;
  }
  return a.kind === "workspace-tab" && b.kind === "workspace-tab"
    ? a.workspaceId === b.workspaceId
    : true;
}

function resolveDragPointerType(pointerType: string): DragPointerType {
  if (pointerType === "touch") {
    return "touch";
  }
  if (pointerType === "pen") {
    return "pen";
  }
  return "mouse";
}

/**
 * Build the per-resolve zone-geometry config from the resolved interaction
 * capability (the adjustable center swap fraction and center floor) plus the
 * live `devicePixelRatio`. The capability defaults equal
 * `TILING_DROP_INTENT_CONFIG`, so an unconfigured renderer keeps today's
 * behavior; `resolvePaneCenterGeometry` clamps `centerRatio` and floors the px
 * knobs, so this stays a thin pass-through.
 */
function currentGeometryConfig(
  geometry: ResolvedTilingDropHitZoneGeometryCapability,
): TilingZoneGeometryConfig {
  const devicePixelRatio: number =
    typeof window === "undefined" ? 1 : window.devicePixelRatio;
  return {
    centerRatio: geometry.centerRatio,
    centerRatioX: geometry.centerRatioX,
    centerRatioY: geometry.centerRatioY,
    centerMinPx: geometry.centerMinPx,
    devicePixelRatio: devicePixelRatio > 0 ? devicePixelRatio : 1,
  };
}

/** A client-coordinate box (the subset of `DOMRect` a pickup reads). */
interface TilingClientRectLike {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export const TILING_OBSERVABILITY_COLOR_DEFAULTS: TilingObservabilityColorConfig =
  {
    dragSourceBorderColorHex: "#f0abfc",
    dragTargetBorderColorHex: "#67e8f9",
    projectedSourceBorderColorHex: "#fde68a",
    projectedTargetBorderColorHex: "#86efac",
    projectedSuccessorBorderColorHex: "#93c5fd",
    projectedSourceFillColorHex: "#f59e0b",
    projectedTargetFillColorHex: "#10b981",
    projectedSuccessorFillColorHex: "#3b82f6",
    hitZoneLeftColorHex: "#0ea5e9",
    hitZoneRightColorHex: "#a855f7",
    hitZoneTopColorHex: "#f59e0b",
    hitZoneBottomColorHex: "#14b8a6",
    hitZoneCenterColorHex: "#10b981",
    hitZoneBlockedColorHex: "#fb7185",
  };

/**
 * Observability color-layer enables. The two LIVE-drag layers (source border
 * + seat tint, drop-target border / fill / inset shadow) default OFF: they are
 * inline-style debug overlays that would otherwise paint over the theme's
 * `dragChrome` on every consumer drag (a pink seat tint and a cyan target ring
 * no host theme authored). Toggle them on from the observability panel (or pass
 * `observabilityColorEnables`) when diagnosing drop resolution. The
 * PREVIEW-mode projected-landing layers stay on — they only render when
 * `showDropPreviewOverlays` is set and live drag mode is off.
 */
export const TILING_OBSERVABILITY_COLOR_ENABLE_DEFAULTS: TilingObservabilityColorEnableConfig =
  {
    dragSourceBorderEnabled: false,
    dragTargetBorderEnabled: false,
    projectedSourceBorderEnabled: true,
    projectedTargetBorderEnabled: true,
    projectedSourceFillEnabled: true,
    projectedTargetFillEnabled: true,
    projectedSuccessorBorderEnabled: true,
    projectedSuccessorFillEnabled: true,
  };

/**
 * Recommended baseline layout config — the generic gap / min-pane / handle
 * scale. `config` stays a required renderer prop (spacing is explicit at the
 * call site), but consumers that don't tune spacing can spread this for a
 * tasteful, well-readable inter-pane gutter out of the box instead of inventing
 * their own magic numbers. `gapPx` + `handleSizePx` together form the visible
 * inter-pane gap (the divider element's hit-target spans the full
 * `gapPx + handleSizePx` gutter via padding; chrome paints only the center
 * `handleSizePx` through `bg-clip-content`. Each child subtracts
 * `(gapPx + handleSizePx) / 2` of basis — see `splitGapOffsetPx` in the split
 * renderer for the balancing math).
 */
export const DEFAULT_TILING_LAYOUT_CONFIG: TilingLayoutConfig = {
  gapPx: 6,
  minPaneSizePx: 96,
  handleSizePx: 4,
};

/** Default drag animation speed percent (`100` = the baseline duration). */
export const DEFAULT_DRAG_ANIMATION_SPEED_PERCENT: number = 100;

/** Slowest (floor) drag animation speed percent the slider + clamp allow. */
export const DRAG_ANIMATION_SPEED_MIN_PERCENT: number = 10;
/** Fastest (ceiling) drag animation speed percent the slider + clamp allow. */
export const DRAG_ANIMATION_SPEED_MAX_PERCENT: number = 400;

/** The key of a drag's pointer samples on the frame loop: a burst of moves is read once per frame, the latest one. */
const DRAG_SAMPLE_KEY: string = "drag-sample";

/**
 * The one frame loop a mounted renderer runs every frame, timer and clock read of its own on, over the browser's
 * clock. The outermost renderer owns it: the set-mode wrapper hands its loop to the inner renderer (`shared`, the same
 * one for the inner renderer's life), and a single layout makes its own. Made per mount, so it takes the page's
 * animation frames, not a server's.
 *
 * The owner's unmount cancels whatever is still queued. It does not call `dispose()`: StrictMode and a renderer
 * hidden and shown again run the effects a second time on the same loop, and a disposed one would run nothing.
 */
function useRendererFrameLoop(shared?: TilingFrameLoop): TilingFrameLoop {
  const [frameLoop] = React.useState<TilingFrameLoop>(
    (): TilingFrameLoop => shared ?? createTilingFrameLoop(createBrowserClock()),
  );
  const isOwner: boolean = shared == null;
  React.useEffect((): (() => void) | undefined => {
    if (!isOwner) {
      return undefined;
    }
    return (): void => frameLoop.cancelAll();
  }, [frameLoop, isOwner]);
  return frameLoop;
}

/**
 * The leaf-motion tempo (ω, 1/s) for a `survivorReflowSpeedPercent`: `100` is
 * `SETTLE_TEMPO.default` (25: 90 % of a move in 92 ms), lower is slower, higher
 * is faster, in proportion. Clamped like every drag animation speed percent to
 * `[DRAG_ANIMATION_SPEED_MIN_PERCENT, DRAG_ANIMATION_SPEED_MAX_PERCENT]`.
 */
export function resolveLeafMotionOmega(speedPercent: number): number {
  const clampedPercent: number = Math.min(
    Math.max(speedPercent, DRAG_ANIMATION_SPEED_MIN_PERCENT),
    DRAG_ANIMATION_SPEED_MAX_PERCENT,
  );
  return (SETTLE_TEMPO.default * clampedPercent) / 100;
}

function hasEnabledProjectedFill(
  enables: TilingObservabilityColorEnableConfig,
): boolean {
  return (
    enables.projectedSourceFillEnabled ||
    enables.projectedTargetFillEnabled ||
    enables.projectedSuccessorFillEnabled
  );
}

function projectedSubjectBorderEnabled(
  subject: TilingProjectedLandingSubject,
  enables: TilingObservabilityColorEnableConfig,
): boolean {
  if (subject === "source") {
    return enables.projectedSourceBorderEnabled;
  }
  if (subject === "target") {
    return enables.projectedTargetBorderEnabled;
  }
  return enables.projectedSuccessorBorderEnabled;
}

function projectedSubjectFillEnabled(
  subject: TilingProjectedLandingSubject,
  enables: TilingObservabilityColorEnableConfig,
): boolean {
  if (subject === "source") {
    return enables.projectedSourceFillEnabled;
  }
  if (subject === "target") {
    return enables.projectedTargetFillEnabled;
  }
  return enables.projectedSuccessorFillEnabled;
}

const PROJECTED_OVERLAY_Z_INDEX_BASE: number = 80;
const PROJECTED_OVERLAY_Z_INDEX_OFFSET: number = 1;
/**
 * The custom drag cursor (`DragCursorOverlay`) z-index, relative to the overlay
 * portal container's stacking context (default `document.body`, see
 * `overlayPortalContainer`), not the document: above the whole renderer.
 */
const DRAG_CURSOR_OVERLAY_Z_INDEX: number = 230;
/** Cursor badge diameter (px); half is reserved as the viewport-clamp margin. */
const DRAG_CURSOR_BADGE_SIZE_PX: number = 30;
/** The cursor badge's one-off entrance (scale + opacity). */
const DRAG_CURSOR_ENTRANCE_MS: number = 140;
const DRAG_CURSOR_ENTRANCE_EASING: string = "cubic-bezier(0.2, 0.8, 0.2, 1)";
/**
 * Inside the viewport (its own stacking context): the drop indicator sits
 * above every resting pane, and the dragged pane above the indicator, from the
 * lift until its drop settle ends.
 */
const DROP_INDICATOR_Z_INDEX: number = 40;
const RAISED_PANE_Z_INDEX: number = 50;
/** The held look `"fade"`: the drop indicator draws above the faded pane. */
const DROP_INDICATOR_OVER_FADED_PANE_Z_INDEX: number = RAISED_PANE_Z_INDEX + 1;
/** A held swap's wash (where the partner lands) draws above the held pane, whatever its held look. */
const SWAP_WASH_Z_INDEX: number = RAISED_PANE_Z_INDEX + 2;
/**
 * The swap's colour: the default drop indicator's orange. A host sets
 * the swap colour (`swapColor` in `tilingStyleVariables`) on the renderer or
 * an ancestor to change it.
 */
const SWAP_COLOR: string = styleVariableRef("swapColor");

/** What the held look reads of a lift: the frame, the pane in it, the grab point, the title bar. */
function heldLookGeometryOf(lift: {
  readonly layoutRect: TilingRect;
  readonly leafRect: TilingRect;
  readonly grab: DragMachinePoint;
  readonly titleBottom: number | null;
}): HeldLookGeometry {
  return {
    frame: { width: lift.layoutRect.width, height: lift.layoutRect.height },
    leafTop: lift.leafRect.y - lift.layoutRect.y,
    leafHeight: lift.leafRect.height,
    grab: lift.grab,
    titleBottom: lift.titleBottom,
  };
}

/** What was last written on the held look layer, so an unchanged look writes nothing. */
interface HeldLookLayerWrite {
  layer: HTMLElement | null;
  transform: string;
  origin: string;
  opacity: string;
}

/**
 * Draw the held look's scale (about `origin`, the grab point in the layer's
 * px) and opacity on the lifted pane's look layer; the full look writes
 * nothing. Only what changed since `last` is written.
 */
function writeHeldLookLayer(
  layer: HTMLElement | null,
  look: HeldLookFrame,
  originX: number,
  originY: number,
  last: HeldLookLayerWrite,
): void {
  if (layer == null) {
    return;
  }
  if (last.layer !== layer) {
    last.layer = layer;
    last.transform = "";
    last.origin = "";
    last.opacity = "";
  }
  const transform: string = look.scale === 1 ? "" : `scale(${look.scale})`;
  const origin: string =
    look.scale === 1 ? "" : `${Math.round(originX * 100) / 100}px ${Math.round(originY * 100) / 100}px`;
  const opacity: string = look.opacity === 1 ? "" : String(look.opacity);
  if (origin !== last.origin) {
    last.origin = origin;
    if (origin === "") {
      layer.style.removeProperty("transform-origin");
    } else {
      layer.style.transformOrigin = origin;
    }
  }
  if (transform !== last.transform) {
    last.transform = transform;
    if (transform === "") {
      layer.style.removeProperty("transform");
    } else {
      layer.style.transform = transform;
    }
  }
  if (opacity !== last.opacity) {
    last.opacity = opacity;
    if (opacity === "") {
      layer.style.removeProperty("opacity");
    } else {
      layer.style.opacity = opacity;
    }
  }
}

/**
 * The drag handle a continued drag (a spring-load rearm) goes by: the handle
 * the drag was picked up by, measured again where it is now, when it is still
 * on the page inside the pane's new seat (stable pane identity moves the same
 * element there); else `null` (the pane was mounted afresh: no title bar to go
 * by).
 */
export function resolveRearmHandle(
  previous: { readonly element: HTMLElement } | null,
  seat: HTMLElement,
): { readonly element: HTMLElement; readonly rect: TilingClientRectLike } | null {
  const element: HTMLElement | null = previous?.element ?? null;
  // A group's strip sits beside its pane, inside the group's section.
  const holder: Element = seat.closest("[data-group-id]") ?? seat;
  if (element == null || !element.isConnected || !(holder.contains(element) || element.contains(seat))) {
    return null;
  }
  const rect: DOMRect = element.getBoundingClientRect();
  return { element, rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height } };
}
/**
 * Snap preview's seat look: the dragged pane settles into its landing once the
 * pointer is this far inside it (CSS px, at most a quarter of the landing's
 * smaller side), and stays settled while the pointer is in it and the held
 * place is the same. A look only: the room is made, and a release commits,
 * from the first frame the place is held.
 */
const DRAG_SNAP_INSET_PX: number = 24;

/** What a drag's hit is built from, as the render last saw it. @internal */
export interface DragHitInputs {
  readonly layout: TilingLayoutNode;
  readonly config: TilingLayoutConfig;
  /** Optional live per-tile minimum/maximum bounding boxes (frozen on lift in {@link createDragHitSession}). */
  readonly tiles?: TilingTileSizingSource;
  readonly width: number;
  readonly height: number;
  readonly basis: TilingBasis;
  /** The drop preview: like the basis, the drag keeps the one it was lifted with. Omitted: the indicator. */
  readonly preview?: TilingDragPreview;
  readonly geometry: ResolvedTilingDropHitZoneGeometryCapability;
  readonly gated: ReadonlySet<string>;
  /** Whether grouping is on: with it off no tab strip or host drop element takes a join, so no part is measured. */
  readonly grouping: boolean;
  /**
   * `grouping.groupOnDrop`: with `false` no part forms or joins a group; only a dragged tab's own strip takes it back
   * (a reorder). Absent: `true`.
   */
  readonly groupOnDrop?: boolean;
  /** Every pane's slot at the lift (viewport layout px), by leaf id. */
  readonly footprints: ReadonlyMap<string, TilingPaneFootprint>;
  /**
   * With `config.fold`, the order the lift is laid out with (tile ids, keep-open first): the order `layout` is drawn
   * with for a pickup, Open first for a pane carried in. Like the basis, the drag keeps the one it was lifted with.
   */
  readonly foldOrder: ReadonlyArray<string>;
  /** Each rail's scroll offset as drawn, read at every hit read (`TilingDragOptions.railOffset`). */
  readonly railOffset?: RailOffset<string>;
  /** For a pane carried in, the tiles it carries. */
  readonly carried?: ReadonlyArray<string> | null;
  /** How many spines a park opened during this drag before this session (default 0). */
  readonly opens?: number;
  /** The lift before any open, kept across opens (default: this session's own lift). */
  readonly arrival?: DragLiftOrder;
  /** After an open: the segment the pointer parked on, until it leaves it (default: none). */
  readonly settle?: DragSettle | null;
  /**
   * Where the hit's hold starts: `"home"` for a pickup (the lift is on screen; placement starts from nothing held when
   * the drag has no home). Left out for a session made in mid-drag (an open, a rebuild, an arrival), which starts from
   * nothing held and reads at once.
   */
  readonly start?: "home";
}

/** A lift's fold order and the panes it draws open. @internal */
export interface DragLiftOrder {
  readonly order: ReadonlyArray<string>;
  readonly open: ReadonlySet<string>;
}

/**
 * The settle after an open: the pane opened (the key the dwell fired on) and the box of its segment as painted when the
 * open fired. Until the pointer first leaves the box, nothing is held, the frame is the rebuilt base and no dwell runs.
 * @internal
 */
export interface DragSettle {
  readonly key: string;
  readonly box: TilingRect;
}

/**
 * Whether `point` is still in the settle's box: the box grown by the margin a held place lets go at (the hit's edge
 * measure, at most `cap` of the box's extent on each axis, as placement's hold has it). Both come from the session's hit.
 */
function settleKeeps(settle: DragSettle, point: DragMachinePoint, edge: number, cap: number): boolean {
  const { box } = settle;
  const mx: number = Math.min(edge, box.width * cap);
  const my: number = Math.min(edge, box.height * cap);
  return point.x >= box.x - mx && point.x <= box.x + box.width + mx && point.y >= box.y - my && point.y <= box.y + box.height + my;
}

/** The words for a pane that came up short (`onPaneShort`) and the tile they are about: a new object per request. */
interface PaneShortNote {
  readonly text: string;
  readonly tile: string;
  /** The report's number in this renderer: the key of the element that holds the words. */
  readonly report: number;
}

/**
 * Where a note sits in the viewport, px: `top` from its top edge, or `bottom` from its bottom edge; and which way its
 * caret points at the short pane (`up` from under it, `down` from over it, `left` from beside a spine), or `none`
 * where the words sit inside the pane's own body.
 */
interface PaneShortPlace {
  readonly note: PaneShortNote;
  readonly left: number;
  readonly top: number | null;
  readonly bottom: number | null;
  readonly maxWidth: number;
  readonly caret: "none" | "up" | "down" | "left";
  /** The card's least height, px: the title band of the pane below that it lies on, so no line of it peeks out. */
  readonly minHeight: number | null;
}

/** Gap between the words and the pane's edge or title bar, px. */
const PANE_SHORT_INSET_PX = 6;
/** A pane narrower than this is a spine: the words sit beside it, not on it, px. */
const PANE_SHORT_MIN_ROOM_PX = 120;
/** The height the words take on one line (padding, line, border), px: what must fit under the title bar. */
const PANE_SHORT_LINE_PX = 28;

/**
 * Where the words for a pane sit, so they never cover its title or its controls and cover another pane's title bar
 * only as a last resort. In a viewport of `viewport`, for the pane's layout rect `rect` with a title bar `barPx` high,
 * inset from the pane's left edge, the first that fits:
 * 1. inside the pane's own body, under its title bar;
 * 2. just over the pane, on the body of the pane above it (no title bar there), the caret pointing down at it;
 * 3. just under its title bar, the caret pointing up at it (a collapsed bar or a cramped pane at the top).
 * A spine (a pane too narrow to hold them) has them beside it, level with its top, on the side with more room.
 */
function paneShortPlace(
  rect: Rect,
  barPx: number,
  viewport: { width: number; height: number },
  below: { readonly top: number; readonly band: number } | null,
): Omit<PaneShortPlace, "note"> {
  if (rect.width < PANE_SHORT_MIN_ROOM_PX) {
    const right: number = viewport.width - (rect.x + rect.width);
    const top: number = rect.y + PANE_SHORT_INSET_PX;
    return right >= rect.x
      ? { left: rect.x + rect.width + PANE_SHORT_INSET_PX, top, bottom: null, maxWidth: Math.max(0, right - 2 * PANE_SHORT_INSET_PX), caret: "left", minHeight: null }
      : { left: PANE_SHORT_INSET_PX, top, bottom: null, maxWidth: Math.max(0, rect.x - 2 * PANE_SHORT_INSET_PX), caret: "left", minHeight: null };
  }
  const left: number = rect.x + PANE_SHORT_INSET_PX;
  const maxWidth: number = rect.width - 2 * PANE_SHORT_INSET_PX;
  const under: number = rect.y + Math.min(barPx, rect.height) + PANE_SHORT_INSET_PX;
  const room: number = PANE_SHORT_LINE_PX + PANE_SHORT_INSET_PX;
  if (under + room <= rect.y + rect.height) {
    return { left, top: under, bottom: null, maxWidth, caret: "none", minHeight: null };
  }
  if (rect.y >= room) {
    return { left, top: null, bottom: viewport.height - rect.y + PANE_SHORT_INSET_PX, maxWidth, caret: "down", minHeight: null };
  }
  // Under its bar the words lie on the title band of the pane below: they cover that band whole, top to bottom, so
  // no clipped line of it shows at their edges.
  if (below != null && below.band > 0) {
    return { left, top: below.top, bottom: null, maxWidth, caret: "up", minHeight: below.band };
  }
  return { left, top: under, bottom: null, maxWidth, caret: "up", minHeight: null };
}

/** The caret's size (a square turned a quarter, half of it shown), px. */
const PANE_SHORT_CARET_PX = 10;

/**
 * The caret of the words, pointing at the short pane: a square of the card's own surface turned 45°, clipped to the
 * half outside the card, at the card's edge facing the pane.
 */
function paneShortCaretStyle(caret: "up" | "down" | "left"): React.CSSProperties {
  const half: number = PANE_SHORT_CARET_PX / 2;
  const base: React.CSSProperties = {
    position: "absolute",
    width: PANE_SHORT_CARET_PX,
    height: PANE_SHORT_CARET_PX,
    padding: 0,
    borderRadius: 1,
    maxWidth: "none",
    boxShadow: "none",
    transform: "rotate(45deg)",
    pointerEvents: "none",
  };
  // Clear of the card's rounded corner (up to 16 px in the built-in themes).
  if (caret === "up") return { ...base, top: -half, left: 20, clipPath: "polygon(0 0, 100% 0, 0 100%)" };
  if (caret === "down") return { ...base, bottom: -half, left: 20, clipPath: "polygon(100% 0, 100% 100%, 0 100%)" };
  return { ...base, left: -half, top: 9, clipPath: "polygon(0 0, 0 100%, 100% 100%)" };
}

/** One drag's hit: built at the lift, with the intent the pointer goes through, and whether it holds home now. @internal */
export interface DragHitSession {
  readonly layout: TilingLayoutNode;
  readonly config: TilingLayoutConfig;
  /** Normalized lift-time snapshot of live per-tile minimum/maximum bounding boxes, frozen for this drag session. */
  readonly tiles: FrozenTileSizingMap | undefined;
  readonly sourceLeafId: string;
  readonly subject: DragSubject | undefined;
  readonly basis: TilingBasis;
  /** The lift's fold order (see {@link DragHitInputs.foldOrder}), kept for the drag. */
  readonly foldOrder: ReadonlyArray<string>;
  /** The rail offsets the hit reads, kept for the drag. */
  readonly railOffset: RailOffset<string> | undefined;
  /** For a pane carried in, the tiles it carries (its lift is laid out Open first); else null. */
  readonly carried: ReadonlyArray<string> | null;
  /** The drop preview at the lift: what the frame draws (the pane settled in a slot, the indicator's mark, the wash). */
  readonly preview: TilingDragPreview;
  readonly width: number;
  readonly height: number;
  /** The parts as measured once at the lift: a rebuild during the drag lays them on its new rects, reading no DOM. */
  readonly parts: TilingDragPartGeometry;
  readonly drag: TilingDrag<TilingDragTree, string>;
  readonly hit: TilingHit<TilingDragTree, string>;
  readonly intent: DragIntent<TilingHitTarget<string>>;
  atHome: boolean;
  /** The pane whose spine segment the last read found under the pointer (placement's `folded`), else null. */
  folded: string | null;
  /** The frame the last read draws (`hit.drawn(read)`), else null before the first read. */
  frame: TilingLaidOut<TilingDragTree, string> | null;
  /** How many spines a park opened during this drag, this session's own open included. */
  readonly opens: number;
  /** The lift before any open: a cancelled carry ends on it. */
  readonly arrival: DragLiftOrder;
  /** Whether the drag ended by a release (not Escape or another cancel): set as the release is dispatched. */
  released: boolean;
  /** The last read's refusal for want of room (the pane it would squeeze), else null. Reported on a release only. */
  refusedFit: TilingPaneFit | null;
  /** The settle after this session's open, until the pointer leaves its box; else null. */
  settle: DragSettle | null;
}

/**
 * What the handler that lifted the pane measured, once: the viewport's frame and the rect of the handle the pane was
 * picked up by (client px), or `null` with no handle. A spring-load rearm measures a new one on the new seat.
 */
interface DragLift {
  /** The drag machine's anchor of this lift (a rearm gives a new one); `null` when built with none known. */
  readonly anchor: TilingPaneFootprint | null;
  readonly frame: ViewportClientFrame;
  readonly handle: TilingClientRectLike | null;
}

/** The drag's hit session with the lift it was built at; a rebuild on a new tree keeps the lift as it is. */
interface DragHitHold {
  readonly session: DragHitSession;
  readonly lift: DragLift;
}

/** A client rect in viewport layout px, through the viewport's frame. */
function viewportRectOf(frame: ViewportClientFrame, r: { left: number; top: number; right: number; bottom: number }): TilingRect {
  const a: DragMachinePoint = clientToViewportPoint(frame, { x: r.left, y: r.top });
  const b: DragMachinePoint = clientToViewportPoint(frame, { x: r.right, y: r.bottom });
  return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y };
}

/**
 * The drag's parts, measured ONCE at the lift from the DOM as it stands then: each group's tab strip (its band from
 * the slot's top, where its first tab starts, the gap between tabs, and each tab's width by tile) and each pane's
 * host drop elements (`groupDropTargetRef`, as insets from its slot's edges). The hit lays them on whatever rect its
 * layout draws the pane at; nothing is measured again during the drag. Each group's tab widths are its own, so a tab
 * with no measure (one dropped in) takes the mean of that group's tabs.
 * @internal
 */
export function measureDragPartGeometry(
  port: Pick<MeasurementPort, "measureGroupTabStripRect" | "measureGroupTabMemberRects" | "measureGroupDropTargetRects">,
  inputs: DragHitInputs,
  frame: ViewportClientFrame,
): TilingDragPartGeometry {
  let strip: TilingDragPartGeometry["strip"];
  const strips: Map<string, NonNullable<TilingDragPartGeometry["strip"]>> = new Map();
  for (const group of collectGroups(inputs.layout)) {
    const slot: TilingPaneFootprint | undefined = inputs.footprints.get(group.activeMemberId);
    const stripRect: DOMRect | null = port.measureGroupTabStripRect(group.id);
    if (slot == null || stripRect == null) {
      continue;
    }
    const widths: Map<string, number> = new Map<string, number>();
    const band: TilingRect = viewportRectOf(frame, stripRect);
    const tabs: TilingRect[] = port
      .measureGroupTabMemberRects(group.id)
      .map((t): TilingRect & { index: number } => ({ ...viewportRectOf(frame, t), index: t.index }))
      .sort((p: TilingRect, q: TilingRect): number => p.x - q.x);
    tabs.forEach((t: TilingRect & { index?: number }): void => {
      const member: TilingLeafNode | undefined = group.members[t.index ?? -1];
      if (member != null) {
        widths.set(member.tileId, t.width);
      }
    });
    // Each group's own strip; the first one measured stands for a group that has none (made by a drop).
    const gaps: number[] = tabs.slice(1).map((t: TilingRect, i: number): number => t.x - (tabs[i]!.x + tabs[i]!.width));
    const own: NonNullable<TilingDragPartGeometry["strip"]> = {
      top: band.y - slot.top,
      height: band.height,
      left: tabs.length > 0 ? tabs[0]!.x - band.x : 0,
      gap: gaps.length > 0 ? Math.max(0, gaps.reduce((s: number, g: number): number => s + g, 0) / gaps.length) : 0,
      widths,
    };
    strips.set(group.id, own);
    strip ??= own;
  }
  const bands: Map<string, Array<{ left: number; top: number; right: number; height: number }>> = new Map();
  const tileOfLeaf = (id: string): string | null => findLeafById(inputs.layout, id)?.tileId ?? null;
  for (const leafId of inputs.footprints.keys()) {
    const slot: TilingPaneFootprint | undefined = inputs.footprints.get(leafId);
    const tile: string | null = tileOfLeaf(leafId);
    if (slot == null || tile == null) {
      continue;
    }
    for (const r of port.measureGroupDropTargetRects(leafId)) {
      const v: TilingRect = viewportRectOf(frame, r);
      const list = bands.get(tile) ?? [];
      const top: number = v.y - slot.top;
      // An element claims its own rect. Only a title bar (`isTitleBarStrip`, the one definition) widens to the head
      // row, full width from the pane's top to its bottom. Under a group's tab strip drawn across the top, the pane's
      // own top is the strip's bottom (`leafTop`), as the held look reads it.
      const paneRect: TilingRect = { x: slot.left, y: slot.top, width: slot.width, height: slot.height };
      const group: TilingGroupNode | null = findGroupContainingLeaf(inputs.layout, leafId);
      const groupStrip: NonNullable<TilingDragPartGeometry["strip"]> | undefined = group != null ? strips.get(group.id) : undefined;
      const leafTop: number =
        groupStrip != null && groupStrip.top + groupStrip.height / 2 <= slot.height / 2 ? groupStrip.top + groupStrip.height : 0;
      list.push(
        isTitleBarStrip(paneRect, v, leafTop)
          ? { left: 0, top: 0, right: 0, height: top + v.height }
          : { left: v.x - slot.left, top, right: slot.left + slot.width - (v.x + v.width), height: v.height },
      );
      bands.set(tile, list);
      // A group's drawn member's element stands for the group, so whichever member it draws later (after a torn
      // tab, the next one) keeps the title bar.
      if (group != null && group.activeMemberId === leafId) {
        bands.set(group.id, list);
      }
    }
  }
  return { ...(strip != null ? { strip } : {}), strips, bands };
}

/**
 * The fold order a drag that commits no tree ends with, under a fold (`null`: none is stored, the order at pick-up
 * stands):
 * - a release that places nothing (home, a refused place, nothing held) after a park opened a spine, or of a pane
 *   carried in: {@link parkEndOrder} on the lift after the last open, so what was drawn stays drawn;
 * - any other cancel (Escape, a lost pointer) undoes every open: nothing for a pickup, and for a pane carried in its
 *   end order on the lift it arrived with ({@link carriedEndOrder}), never a carry undone.
 */
function cancelledEndOrderOf(hold: DragHitHold | null): ReadonlyArray<string> | null {
  if (hold == null || !hold.session.config.fold) {
    return null;
  }
  const { session } = hold;
  const { lift, subject } = session.drag;
  const own: string = subject.kind === "pane" ? subject.pane : subject.stack.active;
  if (session.released && (session.opens > 0 || session.carried != null)) {
    return parkEndOrder(own, { order: lift.order, open: new Set<string>(lift.layout.keys()) });
  }
  return session.carried == null ? null : carriedEndOrder(own, session.arrival);
}

/**
 * The attribute on the viewport naming the pane whose spine segment a held pointer is over (as the drag's hit reads
 * the rail, at its scroll offset); absent elsewhere and once the drag ends. The frame draws nothing for it (a spine
 * takes no drop): it is for checks and devtools, beside `data-hpt-drag-held`.
 */
export const DRAG_SPINE_ATTRIBUTE: string = "data-hpt-drag-spine";

function markDragSpine(root: HTMLElement | null, pane: string | null): void {
  if (root == null) return;
  if (pane == null) root.removeAttribute(DRAG_SPINE_ATTRIBUTE);
  else if (root.getAttribute(DRAG_SPINE_ATTRIBUTE) !== pane) root.setAttribute(DRAG_SPINE_ATTRIBUTE, pane);
}

/** The rail headed by the fold of `splitId` as drawn in `root` (not one inside a hidden folded side), or null. */
function drawnRailElementOf(root: HTMLElement | null, splitId: string): HTMLElement | null {
  if (root == null) {
    return null;
  }
  for (const element of root.querySelectorAll<HTMLElement>("[data-hpt-fold-rail]")) {
    if (element.getAttribute("data-hpt-fold-rail") === splitId && element.closest('[data-hpt-fold-side="folded"]') == null) {
      return element;
    }
  }
  return null;
}

/**
 * How far a rail's content is scrolled along its edge, px from the rail box's top or left (placement's `RailOffset`):
 * a sideways fold's rail runs top to bottom (`scrollTop`); a rail across runs left to right. hypr draws a scrolling
 * rail across with `direction: ltr`; where its direction is right-to-left after all (a host's style), its `scrollLeft`
 * counts from the right (0 there, negative to the left), so it is converted.
 * @internal
 */
export function railScrollOffsetOf(element: HTMLElement, axis: SplitFoldGeometry<string>["axis"]): number {
  if (axis === "x") {
    return element.scrollTop;
  }
  const rtl: boolean = typeof getComputedStyle === "function" && getComputedStyle(element).direction === "rtl";
  return rtl ? element.scrollWidth - element.clientWidth + element.scrollLeft : element.scrollLeft;
}

/** Writes `offset` (px from the rail box's top or left, as {@link railScrollOffsetOf} reads it) to a drawn rail. */
function writeRailScrollOffset(element: HTMLElement, axis: SplitFoldGeometry<string>["axis"], offset: number): void {
  if (axis === "x") {
    element.scrollTop = offset;
    return;
  }
  const rtl: boolean = typeof getComputedStyle === "function" && getComputedStyle(element).direction === "rtl";
  element.scrollLeft = rtl ? offset - (element.scrollWidth - element.clientWidth) : offset;
}

/**
 * A rail of the frame drawn whose content runs past its box, with the held pointer in it: its element, how deep the
 * pointer is in an end zone (motion's `edgeScrollDepth`, signed), its offset and range, and whether that end still has
 * room to move. Null off every such rail (under `spineSegments: "shrink"` no rail runs past its box).
 * @internal
 */
export interface SpineEdgeZone {
  readonly element: HTMLElement;
  readonly fold: SplitFoldGeometry<string>;
  /** The axis the rail's content moves along, as motion reads it. */
  readonly along: "x" | "y";
  readonly depth: number;
  readonly offset: number;
  readonly max: number;
  readonly room: boolean;
}

function spineEdgeZoneAt(root: HTMLElement | null, frame: TilingLaidOut<TilingDragTree, string>, point: DragMachinePoint): SpineEdgeZone | null {
  for (let i = 0; i < frame.folds.length; i++) {
    const fold: SplitFoldGeometry<string> = frame.folds[i]!;
    if (fold.railOf !== i || fold.id == null) continue;
    const r = fold.rail;
    if (point.x < r.x || point.x > r.x + r.width || point.y < r.y || point.y > r.y + r.height) continue;
    // A sideways fold's rail runs top to bottom; a rail across runs left to right.
    const along: "x" | "y" = fold.axis === "x" ? "y" : "x";
    const max: number = fold.railContentLength - (along === "y" ? r.height : r.width);
    const element: HTMLElement | null = max > 0 ? drawnRailElementOf(root, fold.id) : null;
    if (element == null) return null;
    const offset: number = railScrollOffsetOf(element, fold.axis);
    const depth: number = edgeScrollDepth(r, along, point);
    const room: boolean = depth < 0 ? offset > 0 : depth > 0 ? offset < max : false;
    return { element, fold, along, depth, offset, max, room };
  }
  return null;
}

/**
 * The lift order of a pane carried in (Open first): the panes the workspace drew open before the arrival, in the order
 * it drew them with, then that order, then the carried tiles. So every fold keeps the side it showed before the
 * pane came, and the carried pane may be held on a spine; at the end it opens (a drop's `after.order`, or
 * {@link carriedEndOrder} when the carry is cancelled).
 */
function carriedArrivalFoldOrder(
  inputs: DragHitInputs,
  sourceLeafId: string,
  subject: DragSubject | undefined,
  carried: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const drawn: ReadonlyArray<string> = inputs.foldOrder.filter((tile: string): boolean => !carried.includes(tile));
  const before: TilingLayoutNode = detachDragSubject(inputs.layout, sourceLeafId, subject);
  const plan: TilingFoldPlan = resolveFoldLayoutInOrder(
    before,
    { x: 0, y: 0, width: inputs.width, height: inputs.height },
    inputs.config,
    drawn,
    inputs.tiles,
  );
  const open: string[] = [];
  for (const leafId of plan.leaves.keys()) {
    const tile: string | undefined = findLeafById(before, leafId)?.tileId;
    if (tile != null) open.push(tile);
  }
  return foldOrderOf([...drawn.filter((tile: string): boolean => open.includes(tile)), ...open, ...drawn, ...carried]);
}

/** The hit's region options from the drop hit-zone geometry capability. */
function dragHitOptions(geometry: ResolvedTilingDropHitZoneGeometryCapability): { regions: PaneRegionOptions } {
  const g = currentGeometryConfig(geometry);
  return { regions: { centerX: g.centerRatioX ?? g.centerRatio, centerY: g.centerRatioY ?? g.centerRatio, centerMin: g.centerMinPx, pixelRatio: g.devicePixelRatio } };
}

function createDragHitSession(
  inputs: DragHitInputs,
  sourceLeafId: string,
  subject: DragSubject | undefined,
  parts: TilingDragPartGeometry,
): DragHitSession | null {
  // `groupOnDrop` is ignored while grouping is off, as the resolved capability has it: a swap stays as it is.
  const groupsOnDrop: boolean = !inputs.grouping || inputs.groupOnDrop !== false;
  // Freeze lift-time normalized tile minimums and maximum caps so mid-drag updates keep the drag and its hold intact.
  const frozenTiles: FrozenTileSizingMap | undefined = tileSizingEntryForLayout(inputs.layout, inputs.tiles).map;
  const drag: TilingDrag<TilingDragTree, string> | null = createLayoutTilingDrag({
    layout: inputs.layout,
    sourceLeafId,
    subject,
    container: { width: inputs.width, height: inputs.height },
    config: inputs.config,
    ...(frozenTiles != null ? { tiles: frozenTiles } : {}),
    still: tilingStillTiles(inputs.layout, inputs.gated),
    parts: tilingDragParts(parts, {
      groupOnDrop: groupsOnDrop,
      // A tab torn off its group may still go back along its own strip; a whole group has no own strip to go back to.
      ownGroupId: subject === "group" ? null : (findGroupContainingLeaf(inputs.layout, sourceLeafId)?.id ?? null),
    }),
    groupOnDrop: groupsOnDrop,
    foldOrder: inputs.foldOrder,
    ...(inputs.railOffset != null ? { railOffset: inputs.railOffset } : {}),
  });
  if (drag == null) {
    return null;
  }
  const hit: TilingHit<TilingDragTree, string> = drag.hit(inputs.basis, {
    ...dragHitOptions(inputs.geometry),
    ...(inputs.start != null ? { start: inputs.start } : {}),
  });
  return {
    layout: inputs.layout,
    config: inputs.config,
    tiles: frozenTiles,
    sourceLeafId,
    subject,
    basis: inputs.basis,
    foldOrder: inputs.foldOrder,
    railOffset: inputs.railOffset,
    carried: inputs.carried ?? null,
    preview: inputs.preview ?? "snap",
    width: inputs.width,
    height: inputs.height,
    parts,
    drag,
    hit,
    intent: createDragIntent<TilingHitTarget<string>>({ ...hit.intent }),
    atHome: false,
    folded: null,
    frame: null,
    opens: inputs.opens ?? 0,
    arrival: inputs.arrival ?? { order: drag.lift.order, open: new Set<string>(drag.lift.layout.keys()) },
    released: false,
    refusedFit: null,
    settle: inputs.settle ?? null,
  };
}

/**
 * The drag rebuilt by a park on the spine of `pane`: the same tree, subject, basis, preview, parts and rail offsets,
 * laid out with `pane` moved to the front of the lift's fold order, as a click on its segment would
 * ({@link spineOpenOrder}). Its hold starts afresh, once the pointer leaves `box` (the segment as painted when the open
 * fired): until then it settles ({@link DragSettle}). `inputs` gives what the hit reads besides (the zone geometry, the
 * still panes). Null where placement builds no drag.
 * @internal
 */
export function openSpineInDragHitSession(known: DragHitSession, inputs: DragHitInputs, pane: string, box: TilingRect | null): DragHitSession | null {
  return createDragHitSession(
    {
      ...inputs,
      layout: known.layout,
      config: known.config,
      tiles: known.tiles,
      width: known.width,
      height: known.height,
      basis: known.basis,
      preview: known.preview,
      foldOrder: spineOpenOrder(known.drag.lift.order, pane),
      railOffset: known.railOffset,
      carried: known.carried,
      opens: known.opens + 1,
      arrival: known.arrival,
      settle: box == null ? null : { key: pane, box },
    },
    known.sourceLeafId,
    known.subject,
    known.parts,
  );
}

/**
 * The drag's hit session for a sample or a render (`known`, the one in use, or null).
 * - A new drag (another source leaf or subject, or none yet) builds one: its parts are measured now (`measure`), once.
 * - The same drag keeps it, whatever else changes: a new `layout` or `config` object with the same tree or values, a
 *   preview switched between snap and indicator (the basis is fixed at the lift), a re-render.
 * - The tree or the stage itself changed under the drag (another tree, a new viewport size, a config with other
 *   values): the hit is rebuilt on them, on the same basis, from the lift's part measures (no DOM is read),
 *   since the drag's places are the new tree's. Its hold starts afresh.
 * @internal
 */
export function nextDragHitSession(
  known: DragHitSession | null,
  inputs: DragHitInputs,
  sourceLeafId: string,
  given: DragSubject | undefined,
  measure: () => TilingDragPartGeometry,
): DragHitSession | null {
  // One key for "the pane": the machine leaves it out, the render names it.
  const subject: DragSubject | undefined = given === "group" ? "group" : undefined;
  if (known == null || known.sourceLeafId !== sourceLeafId || known.subject !== subject) {
    // A new lift. A pickup starts at home (the lift is on screen); a pane carried in arrives in mid-drag and starts
    // from nothing held.
    return createDragHitSession(inputs.carried == null ? { ...inputs, start: "home" } : inputs, sourceLeafId, subject, measure());
  }
  const sameConfig: boolean = known.config === inputs.config || JSON.stringify(known.config) === JSON.stringify(inputs.config);
  // The same tree handed back as a new object is the same layout: the drag keeps its hit, and its hold.
  if (known.width === inputs.width && known.height === inputs.height && sameConfig && sameLayoutTree(known.layout, inputs.layout)) {
    return known;
  }
  // The order the drag was laid out with is kept, a spine's open included; so are the opens and the lift before them.
  return createDragHitSession(
    {
      ...inputs,
      basis: known.basis,
      preview: known.preview,
      foldOrder: known.foldOrder,
      railOffset: known.railOffset,
      carried: known.carried,
      opens: known.opens,
      ...(known.opens > 0 ? { arrival: known.arrival } : {}),
    },
    sourceLeafId,
    subject,
    known.parts,
  );
}

/**
 * One pointer sample (viewport layout px) through the session's intent, read by its hit, as the drop state the drag
 * machine keeps. A refused place keeps its refusal on the session (`refusedFit`) only where it is for want of room.
 * `now` is the renderer's clock at the sample: the intent measures the pointer by it.
 * @internal
 */
export function readDragHit(session: DragHitSession, point: DragMachinePoint, devicePixelRatio: number, now: number): TilingDropState | null {
  // After an open nothing counts until the pointer leaves the segment it parked on: nothing held, the rebuilt
  // basis's frame drawn (the opened pane open: the base under snap, the lift under the indicator). The strip painted
  // there is still named, for the viewport's mark only.
  const settle: DragSettle | null = session.settle;
  if (settle != null) {
    if (settleKeeps(settle, point, session.hit.intent.tuning.band, session.hit.cap)) {
      session.atHome = false;
      session.refusedFit = null;
      session.folded = session.hit.foldedAt(point)?.pane ?? null;
      session.frame = session.basis === "lift" ? session.drag.lift : session.drag.base;
      return null;
    }
    session.settle = null;
  }
  const frame = session.intent.update(point, now, session.hit.targets);
  const read: TilingHitRead<string> = session.hit.read(frame, point);
  session.atHome = read.held?.kind === "home";
  session.folded = read.folded?.pane ?? null;
  session.frame = session.hit.drawn(read);
  const lift: TilingLayoutNode = session.drag.lift.tree.layout ?? session.layout;
  session.refusedFit = null;
  if (read.held != null && read.held.kind !== "home") {
    return tilingDropStateOf(lift, read.held, read.mark, devicePixelRatio);
  }
  if (read.refused != null && read.refused.kind !== "home") {
    const refusal: TilingRefusal<string> | null = session.drag.after(read.refused).refusal;
    // The one hand-over of placement's fit to hypr-tiling's own type: assigned with no cast, so a change in placement's shape fails here.
    session.refusedFit = refusal?.code === "fit" ? refusal : null;
    return tilingRefusedDropStateOf(lift, read.refused, refusal?.code ?? "refused", devicePixelRatio);
  }
  return null;
}

/**
 * The debug overlay's zones of a pane of `paneSize`: the center as the drag's hit has it (`center`, pane-local px: a
 * run neighbor's swap across the run, the sides it has no more given to it), else placement's center by the geometry
 * config; and each region's refusal by the drag's own rule.
 */
function debugHitZoneDiagnostics(
  paneSize: { width: number; height: number },
  geometryConfig: TilingZoneGeometryConfig,
  refusals: Readonly<Record<"center" | TilingEdgeZone, string | null>> | null,
  center: TilingPaneCenterZone | null = null,
): TilingDropIntentHitZoneDiagnostics {
  const configured = resolvePaneCenterGeometry(paneSize, geometryConfig);
  const geometry =
    center == null || configured.width <= 0 || configured.height <= 0
      ? configured
      : { ...configured, centerLeftPx: center.left, centerTopPx: center.top, centerRightPx: center.right, centerBottomPx: center.bottom };
  const ratios =
    geometry === configured
      ? resolveCenterRatios(geometryConfig)
      : { x: (geometry.centerRightPx - geometry.centerLeftPx) / geometry.width, y: (geometry.centerBottomPx - geometry.centerTopPx) / geometry.height };
  return {
    geometry,
    centerRatio: ratios.x,
    centerRatioX: ratios.x,
    centerRatioY: ratios.y,
    edgeThresholdRatio: (1 - ratios.x) / 2,
    centerRectWidthPx: geometry.centerRightPx - geometry.centerLeftPx,
    centerRectHeightPx: geometry.centerBottomPx - geometry.centerTopPx,
    edgeZones: DROP_EDGE_ZONES.map((zone: TilingEdgeZone) => ({
      zone,
      isValid: refusals == null || refusals[zone] == null,
      rejectionReason: refusals?.[zone] ?? null,
    })),
  };
}

/** What decides the tree a drop target commits: equal keys are the same drop. */
function dropTargetKey(target: TilingDropState | null): string {
  return target == null
    ? ""
    : `${target.leafId}|${target.action}|${target.finalEdge ?? ""}|${target.selectedSplitZone ?? ""}|${target.memberInsertIndex ?? ""}`;
}

/** Whether point (`x`, `y`) lies in `rect` shrunk by `inset` on every side (edges included). */
function isInsideRect(rect: TilingRect, x: number, y: number, inset: number): boolean {
  return (
    x >= rect.x + inset &&
    x <= rect.x + rect.width - inset &&
    y >= rect.y + inset &&
    y <= rect.y + rect.height - inset
  );
}

/**
 * The tile registry is accepted as an ordered array or a `Map`. A plain array
 * is the natural shape for a config-driven dashboard; a `Map` is what the lab
 * passes. `resolveTile` reads a tile by id from either.
 */
function isTileArray(
  tiles: ReadonlyArray<TilingTile> | ReadonlyMap<string, TilingTile>,
): tiles is ReadonlyArray<TilingTile> {
  return Array.isArray(tiles);
}

function resolveTile(
  tiles: ReadonlyArray<TilingTile> | ReadonlyMap<string, TilingTile>,
  tileId: string,
): TilingTile | undefined {
  if (isTileArray(tiles)) {
    return tiles.find((tile: TilingTile): boolean => tile.id === tileId);
  }
  return tiles.get(tileId);
}

// Per-accent class strings, the closed `TilingThemeId` registry, and the
// active-theme context all live in `./theme`. Accent hue atoms
// (`TILING_ACCENT_HUES`) + the theme's accent-composition resolvers replace the
// former inline `TILING_TILE_ACCENT_THEMES` record and its helper functions;
// every renderer surface now reads tokens from the active `TilingTheme` (via
// `useTilingTheme`) instead of hardcoded class strings.

function dropIntentLabel(zone: TilingLeafDropZone): string {
  if (zone === "left") {
    return "left edge insert";
  }
  if (zone === "right") {
    return "right edge insert";
  }
  if (zone === "top") {
    return "top edge insert";
  }
  if (zone === "bottom") {
    return "bottom edge insert";
  }
  return "center swap";
}

function edgeZoneShortLabel(zone: TilingEdgeZone): string {
  if (zone === "left") {
    return "L";
  }
  if (zone === "right") {
    return "R";
  }
  if (zone === "top") {
    return "T";
  }
  return "B";
}

function edgeZoneLabelPositionClassName(zone: TilingEdgeZone): string {
  if (zone === "left") {
    return "absolute left-1 top-1/2 -translate-y-1/2";
  }
  if (zone === "right") {
    return "absolute right-1 top-1/2 -translate-y-1/2";
  }
  if (zone === "top") {
    return "absolute top-1 left-1/2 -translate-x-1/2";
  }
  return "absolute bottom-1 left-1/2 -translate-x-1/2";
}

function clampUnitInterval(value: number): number {
  if (Number.isNaN(value)) {
    return 0;
  }
  return Math.min(Math.max(value, 0), 1);
}

function toHexChannel(channel: string): number | null {
  const parsed: number = Number.parseInt(channel, 16);
  if (Number.isNaN(parsed)) {
    return null;
  }
  return parsed;
}

function parseHexColor(
  colorHex: string,
  fallbackRgb: Readonly<[number, number, number]>,
): Readonly<[number, number, number]> {
  const normalizedColorHex: string = colorHex.trim();
  const hexWithoutHash: string = normalizedColorHex.startsWith("#")
    ? normalizedColorHex.slice(1)
    : normalizedColorHex;
  if (hexWithoutHash.length !== 6) {
    return fallbackRgb;
  }
  const red: number | null = toHexChannel(hexWithoutHash.slice(0, 2));
  const green: number | null = toHexChannel(hexWithoutHash.slice(2, 4));
  const blue: number | null = toHexChannel(hexWithoutHash.slice(4, 6));
  if (red == null || green == null || blue == null) {
    return fallbackRgb;
  }
  return [red, green, blue];
}

function rgbaFromHex(
  colorHex: string,
  alpha: number,
  fallbackRgb: Readonly<[number, number, number]>,
): string {
  const rgb: Readonly<[number, number, number]> = parseHexColor(
    colorHex,
    fallbackRgb,
  );
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${clampUnitInterval(alpha)})`;
}

function resolveHitZoneColorHex(
  zone: TilingEdgeZone,
  isValid: boolean,
  observabilityColors: TilingObservabilityColorConfig,
): string {
  if (!isValid) {
    return observabilityColors.hitZoneBlockedColorHex;
  }
  if (zone === "left") {
    return observabilityColors.hitZoneLeftColorHex;
  }
  if (zone === "right") {
    return observabilityColors.hitZoneRightColorHex;
  }
  if (zone === "top") {
    return observabilityColors.hitZoneTopColorHex;
  }
  return observabilityColors.hitZoneBottomColorHex;
}

function dropIntentAxisPathLabel(
  axisPath: ReadonlyArray<TilingSplitAxis>,
): string {
  if (axisPath.length === 0) {
    return "none";
  }
  return axisPath.join(" -> ");
}

/**
 * Overlay *paint* order for the four edge hit-zone trapezoids. This is
 * deliberately distinct from the resolver's canonical tie-break enumeration
 * (`DROP_EDGE_ZONES`, top→right→bottom→left): the overlay paints the horizontal
 * pair (left/right) before the vertical pair (top/bottom) so the DOM/stacking
 * sequence is stable and independent of resolution semantics. The trapezoids do
 * not overlap, so this order is purely cosmetic, but it is named explicitly so
 * the two orderings never silently converge.
 *
 * Resolution-order consumption (rejection reasons, `edgeCandidates`) flows into
 * this component already-ordered from `resolveDropIntentHitZoneDiagnostics`,
 * which enumerates with the canonical `DROP_EDGE_ZONES`; this paint-order
 * constant is the only place the renderer chooses its own edge ordering.
 */
const DROP_EDGE_ZONE_PAINT_ORDER: ReadonlyArray<TilingEdgeZone> = [
  "left",
  "right",
  "top",
  "bottom",
];

export function resolveLeafDropPreview(
  leafId: string,
  dragSourceLeafId: string | null,
  dropState: TilingDropState | null,
): TilingLeafDropPreview | null {
  if (
    dragSourceLeafId == null ||
    dropState == null ||
    dropState.leafId === dragSourceLeafId
  ) {
    return null;
  }
  if (dropState.action === "group-merge") {
    // Strip hits (`fallbackReason: "group-tab-strip"`) and host
    // `groupDropTargetRef` hits (`"host-group-drop-target"`) both arrive as
    // this action. Only the target pane paints the merge ring; the source
    // keeps `preview: null`.
    if (leafId !== dropState.leafId) {
      return null;
    }
    return {
      role: "drop-target-result-shadow",
      mode: "group-merge",
      zone: dropState.zone,
      partnerLeafId: dragSourceLeafId,
    };
  }
  if (dropState.action !== "swap" && dropState.action !== "edge-insert") {
    return null;
  }

  if (dropState.zone === "center") {
    if (leafId === dragSourceLeafId) {
      return {
        role: "drag-source-landing-shadow",
        mode: "swap",
        zone: "center",
        partnerLeafId: dropState.leafId,
      };
    }
    if (leafId === dropState.leafId) {
      return {
        role: "drop-target-result-shadow",
        mode: "swap",
        zone: "center",
        partnerLeafId: dragSourceLeafId,
      };
    }
    return null;
  }

  if (leafId === dragSourceLeafId) {
    return {
      role: "drag-source-landing-shadow",
      mode: "edge-insert",
      zone: dropState.zone,
      partnerLeafId: dropState.leafId,
    };
  }
  if (leafId === dropState.leafId) {
    return {
      role: "drop-target-result-shadow",
      mode: "edge-insert",
      zone: dropState.zone,
      partnerLeafId: dragSourceLeafId,
    };
  }

  return null;
}

/**
 * Live-mode gate for the per-tile in-tile drop-preview shadow (System B). In live
 * (Hyprland) drag mode the destination shows NO result shadow — the held pane
 * and its drop preview say where it lands — so the per-tile preview is suppressed.
 * In preview mode the result shadow is the intended feedback, so the pure
 * `resolveLeafDropPreview` value passes through. Mirrors the System A gate shape
 * (`showProjectedLandingOverlays = showDropPreviewOverlays && !liveDragModeEnabled`)
 * and keeps `resolveLeafDropPreview` a pure preview-mode function.
 */
export function resolveLeafDropPreviewForMode(
  liveDragModeEnabled: boolean,
  leafId: string,
  dragSourceLeafId: string | null,
  dropState: TilingDropState | null,
): TilingLeafDropPreview | null {
  if (liveDragModeEnabled) {
    return null;
  }
  return resolveLeafDropPreview(leafId, dragSourceLeafId, dropState);
}

export {
  resolveDragPresentation,
  resolveInitialPaneContentVisible,
  resolvePaneBodyRenderMode,
} from "../engine/drag-presentation";

type TilingSplitDividerRenderMode =
  | "render-divider-absent"
  | "render-divider-enabled-visible"
  | "render-divider-enabled-hidden"
  | "render-divider-disabled-visible"
  | "render-divider-disabled-hidden";

interface TilingSplitDividerRenderPolicyInput {
  isBoundaryResizable: boolean;
  resizeHandlesVisible: boolean;
  isResizeAxisEnabled: boolean;
}

/**
 * Canonical split-divider policy. Boundary-resizable decides whether a divider
 * hit-target exists at all; resize capability decides interactivity; handle
 * visibility decides divider chrome only.
 */
export function resolveSplitDividerRenderMode(
  input: TilingSplitDividerRenderPolicyInput,
): TilingSplitDividerRenderMode {
  if (!input.isBoundaryResizable) {
    return "render-divider-absent";
  }
  if (input.isResizeAxisEnabled) {
    return input.resizeHandlesVisible
      ? "render-divider-enabled-visible"
      : "render-divider-enabled-hidden";
  }
  return input.resizeHandlesVisible
    ? "render-divider-disabled-visible"
    : "render-divider-disabled-hidden";
}

/**
 * A divider's candidate ratio as its split takes it: placement's decision with
 * the two sides' needs and nets only, so a drag or a nudge stops each side at
 * exactly its need (or the net's 5 %). No fixed length goes in: a fixed or kept
 * length makes the decision ignore the ratio, and a divider is drawn only where
 * none decides its split (the void between two collapsed panes un-collapses
 * them on a press, before this is asked).
 */
function dividerRatio(
  candidate: number,
  extentPx: number,
  gutterPx: number,
  first: SplitSide,
  second: SplitSide,
): number {
  return decideSplit(
    extentPx,
    gutterPx,
    storedRatio(candidate),
    { need: first.need, net: first.net, ...(first.max != null ? { max: first.max } : {}) },
    { need: second.need, net: second.net, ...(second.max != null ? { max: second.max } : {}) },
  ).ratio;
}

/**
 * The place a lifted pane keeps in the tree while the pointer holds it
 * elsewhere (indicator mode with `dragPreviewMakesRoom`: the others make room
 * around it). Empty and unpainted: the drop indicator marks it, and the pane
 * itself is drawn only once, where it is held. With the observability
 * `dragSourceBorderEnabled` layer on it gets a faint debug tint.
 */
function HeldSlotReservation({
  observabilityColors,
  observabilityColorEnables,
}: {
  observabilityColors: TilingObservabilityColorConfig;
  observabilityColorEnables: TilingObservabilityColorEnableConfig;
}): React.ReactElement {
  return (
    <div
      className="h-full min-h-0 w-full min-w-0"
      style={
        observabilityColorEnables.dragSourceBorderEnabled
          ? {
              backgroundColor: rgbaFromHex(
                observabilityColors.dragSourceBorderColorHex,
                0.06,
                [240, 171, 252],
              ),
            }
          : undefined
      }
      data-drag-held-slot=""
      aria-hidden
    />
  );
}

// ── Stable pane identity (`paneIdentity: "stable"`) ────────────────────────
//
// The split tree is rendered RECURSIVELY and reconciled POSITIONALLY: a leaf
// has no key of its own, so React binds a pane's instance to its tree
// position, not to its tile. Any edit that moves a leaf to another branch (an
// insert drop, a group fold, a master-stack reorder) unmounts the pane and
// mounts a fresh one; a swap keeps both instances but hands each the OTHER
// tile's props. Either way the host's content re-initializes after a drop.
//
// Stable mode decouples instance from position with a POOL + RELOCATION seam:
// every pane is rendered exactly once, keyed by TILE id, inside a hidden pool
// that sits OUTSIDE the tree; each leaf slot in the tree renders an empty
// registered target; and a layout effect physically moves the pane's DOM node
// (`insertBefore`) into whichever slot currently shows its tile. React never
// re-parents anything — the fiber stays under the pool, so hooks / state / refs
// / subscriptions are the same objects through drag → drop → settle. The
// browser resets the scroll offset of a node that is removed and inserted
// again; `PaneScrollKeeper` (after the pool) writes back the offsets each move
// reset. React only ever sees its own pool children being APPENDED (new tiles
// go to the end of the pool order) or REMOVED (the host returns its node to the
// pool in its layout cleanup, before React's `removeChild`), so the reconciler's
// DOM ops never target a node that has been moved away.
//
// Event delegation is fiber-based (React walks `return` pointers, not the DOM),
// so handlers on a relocated pane fire normally; the pool lives INSIDE the root
// element so root-level `onPointerEnter/Leave` (which React computes across the
// fiber tree) still see relocated panes as descendants. DOM-scoped concerns —
// `[data-leaf-id]` measurement, leaf motion, `pointer-events` /
// `select-none` inheritance, CSS — all follow the node's DOM position (inside
// the slot), which is exactly where a slot-mode pane would be.
//
// Live drag: the lifted pane's wrapper (held under the pointer, outside the
// tree) registers as the tile's slot, so the SAME node moves there on lift and
// back into the tree on the drop; a held-slot reservation registers nothing.
// When the pane is in neither (a claimed external drop settling) it parks in
// the (display:none) pool, still mounted.

/** The relocation registry a stable-mode leaf slot writes to and a pane host reads. */
type StablePaneSlotRegistry = Map<string, HTMLElement>;

/**
 * Whether a subtree the renderer draws is seen.
 * - `"shown"`: drawn, visible.
 * - `"folded"`: a fold's folded side, drawn under `display: none`.
 * - `"undrawn"`: a place the frame does not draw, under `display: none` (a
 *   group's inactive tab, what a maximized pane covers).
 */
type PaneHiddenMode = "shown" | "folded" | "undrawn";

/** A place the frame does not draw: it keeps an already mounted pane, hidden, or stays empty. */
function isUndrawnPlace(hidden: PaneHiddenMode): boolean {
  return hidden === "undrawn";
}

/** Whether a pane in a subtree drawn as `hidden` is visible. */
function isShownMode(hidden: PaneHiddenMode): boolean {
  return hidden === "shown";
}

/**
 * Marks an element whose subtree the frame does not draw (what a maximized
 * pane covers, a group's inactive tab). Nothing under it is a drawn pane: the
 * leaf motion, the pane-root lookups and the focus rule skip it.
 */
const UNDRAWN_PLACE_ATTRIBUTE: string = "data-hpt-undrawn";

/** A side or slot that holds the maximized pane: the whole box it is in. */
const MAXIMIZE_PATH_FILL_STYLE: React.CSSProperties = { flexGrow: 1, flexShrink: 1, flexBasis: 0 };

const EMPTY_IDS: ReadonlySet<string> = new Set<string>();
const EMPTY_LEAF_IDS: ReadonlyArray<string> = [];

/**
 * The place of each kept-order list in the tree (the kept-order record's
 * places), by the id of the node that draws it.
 * - A master-stack's slots: the split's way down from the root, a side at a
 *   time ("r", then ".0" for a first side and ".1" for a second). Every split
 *   arm draws its sides in the same two child positions, so a place is the
 *   element React reuses there, whatever the split's id.
 * - A group's member places: its tree place and "/members" (the list sits in
 *   the group's content box, not where a master-stack's slots sit). In a
 *   master-stack, slots are flattened: a group slot's place goes by its slot
 *   id, as its slot element does (keyed by the master's record), so a group
 *   there whose id changes gets a new slot element anyway.
 * The lifted copy of a dragged group draws its own list, at `LIFTED_MEMBERS_PLACE`.
 */
function keptOrderPlacesOf(layout: TilingLayoutNode): ReadonlyMap<string, string> {
  const places: Map<string, string> = new Map<string, string>();
  const walk = (at: TilingLayoutNode, place: string): void => {
    if (at.kind === "group") {
      places.set(at.id, `${place}/members`);
      return;
    }
    if (at.kind !== "split") return;
    if (at.layoutMode === "master") {
      places.set(at.id, place);
      for (const slot of collectMasterSlots(at)) {
        if (slot.kind === "group") places.set(slot.id, `${place}>${slot.id}/members`);
      }
      return;
    }
    walk(at.first, `${place}.0`);
    walk(at.second, `${place}.1`);
  };
  walk(layout, "r");
  return places;
}

/** The kept-order place of the lifted copy's member places (`keptOrderPlacesOf`). */
const LIFTED_MEMBERS_PLACE: string = "lift/members";

/** The kept-order place of the stable pane pool's panes (outside the tree). */
const STABLE_PANE_POOL_PLACE: string = "pool";

/** A group's members in the order its member places were first drawn at `place` (the kept-order record). */
function membersInFirstDrawnOrder(
  group: TilingGroupNode,
  place: string,
  record: KeptOrderKeys,
): ReadonlyArray<TilingLeafNode> {
  const byId: Map<string, TilingLeafNode> = new Map<string, TilingLeafNode>(
    group.members.map((member: TilingLeafNode): [string, TilingLeafNode] => [member.id, member]),
  );
  return record
    .firstDrawnOrder(place, [...byId.keys()])
    .map((id: string): TilingLeafNode => byId.get(id) as TilingLeafNode);
}

/**
 * The ids of the nodes on the way from `node` down to the leaf `leafId`, both
 * included (a group member's group too), or none when `leafId` is not there.
 * Each of them draws the maximized pane over its whole box, in place.
 */
function maximizePathOf(node: TilingLayoutNode, leafId: string): ReadonlySet<string> {
  const path: string[] = [];
  const walk = (at: TilingLayoutNode): boolean => {
    path.push(at.id);
    let found: boolean;
    if (at.kind === "leaf") {
      found = at.id === leafId;
    } else if (at.kind === "group") {
      found = at.members.some((member: TilingLeafNode): boolean => member.id === leafId);
      if (found) path.push(leafId);
    } else {
      found = walk(at.first) || walk(at.second);
    }
    if (!found) path.pop();
    return found;
  };
  return walk(node) ? new Set<string>(path) : EMPTY_IDS;
}

/** How many mounted panes `node` holds (every group member counts), leaving out the leaf `emptyLeafId`. */
function mountedPanesIn(
  node: TilingLayoutNode,
  mounted: ReadonlySet<string>,
  emptyLeafId: string | null,
): number {
  if (node.kind === "leaf") {
    return node.id !== emptyLeafId && mounted.has(node.tileId) ? 1 : 0;
  }
  if (node.kind === "group") {
    return node.members.filter(
      (member: TilingLeafNode): boolean => member.id !== emptyLeafId && mounted.has(member.tileId),
    ).length;
  }
  return mountedPanesIn(node.first, mounted, emptyLeafId) + mountedPanesIn(node.second, mounted, emptyLeafId);
}

/** Each slot's weight: the mounted panes it holds, without the leaf `emptyLeafId`. */
function weightOfMasterSlot(
  slots: ReadonlyArray<TilingLayoutNode>,
  mounted: ReadonlySet<string>,
  emptyLeafId: string | null,
): (slotId: string) => number {
  const weightBySlot: Map<string, number> = new Map<string, number>(
    slots.map((slot: TilingLayoutNode): [string, number] => [slot.id, mountedPanesIn(slot, mounted, emptyLeafId)]),
  );
  return (slotId: string): number => weightBySlot.get(slotId) ?? 0;
}

/**
 * This renderer's pane wrapper that holds `element`: the outermost `[data-hpt-pane]` under `root` (a renderer nested
 * inside a pane has its own, deeper ones), or `null`.
 */
function outermostPaneWithin(root: Element, element: Element): Element | null {
  let own: Element | null = null;
  for (
    let at: Element | null = element.closest(`[${STABLE_PANE_ATTRIBUTE}]`);
    at != null && root.contains(at);
    at = at.parentElement?.closest(`[${STABLE_PANE_ATTRIBUTE}]`) ?? null
  ) {
    own = at;
  }
  return own;
}

/** Every leaf of a tree, group members included, in tree order. */
function leavesOfNode(node: TilingLayoutNode): TilingLeafNode[] {
  if (node.kind === "leaf") return [node];
  if (node.kind === "group") return [...node.members];
  return [...leavesOfNode(node.first), ...leavesOfNode(node.second)];
}

/**
 * The group context a pane reads: a drawn pane only as its group's active
 * member (a tab torn off and held is a loose pane), a hidden one as any member.
 */
function groupContextForLeaf(
  contexts: ReadonlyMap<string, TilingRenderTileGroupContext>,
  leafId: string,
  isHidden: boolean,
): TilingRenderTileGroupContext | null {
  const context: TilingRenderTileGroupContext | undefined = contexts.get(leafId);
  if (context == null) return null;
  if (isHidden) return context;
  return context.members.some((member): boolean => member.leafId === leafId && member.isActive) ? context : null;
}

/** One tile's pane render inputs, collected during the tree render pass. */
export interface StablePaneEntry {
  readonly tileId: string;
  readonly tileArgs: TilingRenderTileProps;
  readonly defaultTileArgs: TilingDefaultTileProps;
  /**
   * The frame draws no place for the pane at all (behind a maximized pane, an
   * inactive tab, the pool): it is not rendered again while what it shows is
   * unchanged. Not a folded side: a swipe can pull that in at any moment, so
   * it is drawn as it will be open.
   */
  readonly undrawn?: boolean;
}

const NOOP_SUBSCRIBE = (): (() => void) => (): void => {};
const GET_CLIENT_SNAPSHOT = (): boolean => true;
const GET_SERVER_SNAPSHOT = (): boolean => false;

/**
 * `true` on a client-only render, `false` on the server AND during the
 * hydration render of server markup (React uses the server snapshot there).
 * The renderer's `"auto"` pane identity reads it, with the switch it makes
 * itself in the hydration commit.
 */
function useIsClientOnlyRender(): boolean {
  return React.useSyncExternalStore(
    NOOP_SUBSCRIBE,
    GET_CLIENT_SNAPSHOT,
    GET_SERVER_SNAPSHOT,
  );
}

/**
 * One pooled pane. Owns a `display: contents` wrapper (no box of its own — the
 * pane article lays out as if it were the slot's direct child) and relocates it
 * into its registered slot after every commit; with no registered slot the
 * wrapper returns to the pool (parked). Children mount only once the wrapper
 * has been placed in a REAL slot, so a host's first layout-effect measurement
 * never sees the display:none pool.
 */
function StablePaneHost({
  tileId,
  leafId,
  slotRegistry,
  poolRef,
  relocatedRef,
  onPlaced,
  registerWrapper,
  renderPane,
  frozenKey,
}: {
  tileId: string;
  leafId: string;
  slotRegistry: React.RefObject<StablePaneSlotRegistry>;
  poolRef: React.RefObject<HTMLDivElement | null>;
  /** Wrappers moved in this commit, read by `PaneScrollKeeper` after the pool. */
  relocatedRef: React.RefObject<Set<Element>>;
  /** The commit in which the pane's children first mounted in a real slot. */
  onPlaced: (tileId: string, leafId: string, wrapper: HTMLElement) => void;
  /** The renderer's record of its panes' wrappers (the slot refs seat and rescue them). */
  registerWrapper: (tileId: string, wrapper: HTMLElement | null) => void;
  /** Renders the pane (the host's `renderTile`, or the default tile). */
  renderPane: () => React.ReactNode;
  /**
   * While the pane is hidden, what it shows (`hiddenPaneSignature`); `null`
   * while it is shown. An unchanged key keeps the last render: `renderPane`
   * is not called, and React skips the pane's subtree.
   */
  frozenKey: string | null;
}): React.ReactElement {
  // A hidden pane is rendered again only when what it shows changes; a shown
  // one on every render, as before.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the frozen key while hidden, on the render itself while shown
  const children: React.ReactNode = React.useMemo(renderPane, [frozenKey, frozenKey == null ? renderPane : null]);
  const wrapperRef = React.useRef<HTMLDivElement | null>(null);
  const [placed, setPlaced] = React.useState<boolean>(false);
  // Runs in the commit the children mounted in (this host's own commit; the
  // renderer does not render then). Reads the latest props through a ref.
  const placedArgsRef = useLatestRef({ tileId, leafId, onPlaced });
  React.useLayoutEffect((): void => {
    const wrapper: HTMLDivElement | null = wrapperRef.current;
    if (placed && wrapper != null) {
      const args = placedArgsRef.current;
      args.onPlaced(args.tileId, args.leafId, wrapper);
    }
  }, [placed, placedArgsRef]);

  // Every commit: seat the wrapper in its slot (or park it). Runs AFTER the
  // slots' callback refs registered (the pool is a later sibling of the
  // viewport, and React runs layout work in tree order).
  // eslint-disable-next-line react-hooks/exhaustive-deps -- runs after every commit on purpose; the state update is guarded and happens once
  React.useLayoutEffect((): void => {
    const wrapper: HTMLDivElement | null = wrapperRef.current;
    const pool: HTMLDivElement | null = poolRef.current;
    if (wrapper == null) {
      return;
    }
    const slot: HTMLElement | undefined = slotRegistry.current.get(tileId);
    const target: HTMLElement | null = slot ?? pool;
    if (target != null && wrapper.parentNode !== target) {
      movePaneNode(target, wrapper, target.firstChild);
      relocatedRef.current.add(wrapper);
    }
    if (!placed && slot != null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- set once, when the slot first exists after a commit
      setPlaced(true);
    }
  });

  // Mounted: the renderer knows this pane's wrapper. Unmount: forget it, and
  // return the node to the pool FIRST so React's own `removeChild` (which
  // targets the pool, the fiber's host parent) finds it there.
  React.useLayoutEffect((): (() => void) => {
    const wrapper: HTMLDivElement | null = wrapperRef.current;
    registerWrapper(tileId, wrapper);
    return (): void => {
      registerWrapper(tileId, null);
      // eslint-disable-next-line react-hooks/exhaustive-deps -- the pool is read at unmount on purpose: the wrapper goes back to the pool as it is then
      const pool: HTMLDivElement | null = poolRef.current;
      if (wrapper != null && pool != null && wrapper.parentNode !== pool) {
        movePaneNode(pool, wrapper, null);
      }
    };
  }, [poolRef, registerWrapper, tileId]);

  return (
    <div
      ref={wrapperRef}
      style={{ display: "contents" }}
      data-hpt-pane={tileId}
    >
      {placed ? children : null}
    </div>
  );
}

const objectIds: WeakMap<object, number> = new WeakMap<object, number>();
let nextObjectId: number = 1;
/** A number per object identity, for a signature. */
function objectId(value: object | null | undefined): number {
  if (value == null) return 0;
  let id: number | undefined = objectIds.get(value);
  if (id == null) {
    id = nextObjectId;
    nextObjectId += 1;
    objectIds.set(value, id);
  }
  return id;
}

/**
 * What an undrawn pane shows: while it is unchanged, the pane is not rendered
 * again. Every plain field of its props (state flags, where it sits, its
 * collapse, `isHidden`), the tile payload by identity (so an update reaches
 * the pane), its group by members and active tab, any other object by value.
 * Left out on purpose: the pane's width (a resize elsewhere would re-render
 * every hidden pane; it is current again when shown), the group context's
 * identity (rebuilt on every layout edit) and the callbacks (an undrawn pane
 * can't be clicked; it keeps the ones from its last render, and a new
 * `renderTile` reaches it when it is shown).
 */
function hiddenPaneSignature(args: TilingRenderTileProps): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(args) as Array<[string, unknown]>) {
    if (key === "paneWidthPx" || typeof value === "function" || key === "groupDropTargetRef") {
      continue;
    }
    if (key === "tile") {
      parts.push(`tile=${objectId(args.tile)}`);
    } else if (key === "group") {
      parts.push(
        `group=${
          args.group == null
            ? ""
            : `${args.group.groupId}[${args.group.members
                .map((member): string => `${member.leafId}${member.isActive ? "*" : ""}#${objectId(member.tile)}`)
                .join(",")}]`
        }`,
      );
    } else if (typeof value === "object" && value !== null) {
      let text: string;
      try {
        text = JSON.stringify(value);
      } catch {
        // Not plain data: by identity.
        text = `#${objectId(value)}`;
      }
      parts.push(`${key}=${text}`);
    } else {
      parts.push(`${key}=${String(value)}`);
    }
  }
  return parts.join("|");
}

/**
 * The hidden, tile-keyed pane pool (stable mode). Children are ordered by
 * FIRST APPEARANCE and only ever appended / removed — never reordered — so
 * React's reconciler never issues an `insertBefore` against a sibling node that
 * has been relocated out of the pool.
 */
function StablePanePool({
  entries,
  order,
  poolRef,
  slotRegistry,
  relocatedRef,
  renderTile,
  onPlaced,
  registerWrapper,
}: {
  entries: ReadonlyMap<string, StablePaneEntry>;
  order: ReadonlyArray<string>;
  poolRef: React.RefObject<HTMLDivElement | null>;
  slotRegistry: React.RefObject<StablePaneSlotRegistry>;
  relocatedRef: React.RefObject<Set<Element>>;
  renderTile: ((args: TilingRenderTileProps) => React.ReactNode) | undefined;
  onPlaced: (tileId: string, leafId: string, wrapper: HTMLElement) => void;
  registerWrapper: (tileId: string, wrapper: HTMLElement | null) => void;
}): React.ReactElement {
  return (
    <div
      ref={poolRef}
      style={{ display: "none" }}
      data-hpt-pane-pool
      aria-hidden
    >
      {order.map((tileId: string): React.ReactElement | null => {
        const entry: StablePaneEntry | undefined = entries.get(tileId);
        if (entry == null) {
          return null;
        }
        return (
          <StablePaneHost
            key={tileId}
            tileId={tileId}
            leafId={entry.tileArgs.leafId}
            slotRegistry={slotRegistry}
            poolRef={poolRef}
            relocatedRef={relocatedRef}
            onPlaced={onPlaced}
            registerWrapper={registerWrapper}
            frozenKey={entry.undrawn === true ? hiddenPaneSignature(entry.tileArgs) : null}
            renderPane={(): React.ReactNode =>
              renderTile == null ? <DefaultTilingTile {...entry.defaultTileArgs} /> : renderTile(entry.tileArgs)
            }
          />
        );
      })}
    </div>
  );
}

/**
 * Resting render props for a pane the pool keeps mounted while its workspace
 * is inactive (`inactiveWorkspaces: "keep-mounted"`, H6). Starts from the
 * pane's LAST in-tree render (so the host sees the same callback identities
 * and chrome flags it already had), then clears every transient state flag —
 * focus, drag / drop / move / maximize / multi-select — because a hidden pane
 * is never the subject of an interaction, and re-reads the tile payload from
 * the current pool so a title / content update still reaches the hidden pane.
 * `workspaceId` reports the inactive workspace that seats the tile;
 * `seatCount` follows the current set.
 */
export function restingRetainedPaneEntry(
  last: StablePaneEntry,
  retained: TilingRetainedPane,
  tile: TilingTile | undefined,
  seatCount: number,
): StablePaneEntry {
  const resting: Partial<TilingRenderTileProps> = {
    tile: tile ?? last.tileArgs.tile,
    workspaceId: retained.workspaceId,
    seatCount,
    isHidden: true,
    isDragSource: false,
    isDragActive: false,
    isDropTarget: false,
    isDropEligible: false,
    isHoveringDropCandidate: false,
    isInvalidDrop: false,
    isFocused: false,
    isMoveSource: false,
    moveTargetPlacement: null,
    isMaximized: false,
    dropZone: null,
    preview: null,
    isMultiSelected: false,
    multiSelectionAction: null,
    multiSelectionCount: 0,
  };
  return {
    tileId: retained.tileId,
    tileArgs: { ...last.tileArgs, ...resting },
    defaultTileArgs: {
      ...last.defaultTileArgs,
      ...resting,
      dropIntentDebugPath: null,
      dropIntentDebugAction: null,
    },
    undrawn: true,
  };
}

/**
 * Resolves a pane's DOM host element for the stable-mode relocation seam.
 * `"auto"` is `"stable"` on the client and `"slot"` on the server and while
 * hydrating server markup (see {@link TilingPaneIdentityMode}).
 */
export function resolvePaneIdentityMode(
  requested: TilingPaneIdentityMode,
  isClientOnlyRender: boolean,
): "stable" | "slot" {
  if (requested === "auto") {
    return isClientOnlyRender ? "stable" : "slot";
  }
  return requested;
}

/**
 * Overlay portal host: an element, `null` (body fallback), a thunk, or
 * `undefined` (unset prop → body). Held in context so `OverlayPortal` (used by
 * `DragPaneOverlay`, `DragCursorOverlay`, and `DragCancelOverlay`) resolves
 * the same container without threading the prop through every overlay.
 */
const OverlayPortalContainerContext: React.Context<
  TilingOverlayPortalContainer | undefined
> = React.createContext<TilingOverlayPortalContainer | undefined>(undefined);

/**
 * Resolves the stacking-context-free anchor for the `position: fixed` custom
 * drag cursor, which places itself with WINDOW-relative client coordinates.
 * `position: fixed` only resolves against the window when NO ancestor
 * establishes a containing block for fixed descendants — and `transform` /
 * `filter` / `backdrop-filter` / `perspective` / `will-change` of those /
 * `contain: paint|layout|strict|content` all silently do. Default is
 * `document.body`. A consumer may redirect via
 * `TilingRendererProps.overlayPortalContainer` (element or thunk) so host
 * theme tokens (CSS variables on a scoped root) still inherit — the
 * redirected container must itself not sit under a containing-block
 * ancestor, or the cursor drifts off the pointer.
 *
 * The body default also keeps the cursor outside the React root's
 * event-delegation scope. Redirecting the DOM mount does not change that
 * invariant: React still walks fibers, and measurement selectors stay
 * root/viewport-scoped. The cursor's z-index (230) is relative to the
 * container's stacking context.
 *
 * SSR-safe: `document` is read only on the client, so server render yields
 * `null` and mounts nothing. The function form is evaluated every render so
 * a late-mounted container (ref / callback) is picked up without remounting
 * the renderer. The overlays only ever render during an active (user-driven,
 * post-hydration) drag.
 */
function resolveOverlayPortalContainer(
  spec: TilingOverlayPortalContainer | undefined,
): HTMLElement | null {
  if (typeof document === "undefined") {
    return null;
  }
  const resolved: HTMLElement | null | undefined =
    typeof spec === "function" ? spec() : spec;
  return resolved ?? document.body;
}

function useOverlayPortalContainer(): HTMLElement | null {
  const spec: TilingOverlayPortalContainer | undefined = React.useContext(
    OverlayPortalContainerContext,
  );
  return resolveOverlayPortalContainer(spec);
}

/**
 * Renders the fixed-coordinate drag overlays through a portal to the
 * overlay portal container (default `document.body`, see
 * `overlayPortalContainer` / `useOverlayPortalContainer`) so their
 * `position: fixed` placement is window-relative unless a containing-block
 * ancestor is introduced. The portal preserves the React subtree (state,
 * refs, layout effects, context) of the overlay component — only the DOM
 * node is relocated. Event delegation still walks the fiber tree;
 * measurement selectors stay
 * root/viewport-scoped. Returns `null` when there is no container (SSR
 * only), at which point the overlays are inactive anyway.
 */
function OverlayPortal({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement | null {
  const container: HTMLElement | null = useOverlayPortalContainer();
  if (container == null) {
    return null;
  }
  return createPortal(children, container);
}

/**
 * Where a pane sits in the workspace set — the `workspaceId` / `seatCount`
 * pair every {@link TilingRenderTileProps} carries (H6). Single-layout mode
 * always renders with {@link SINGLE_LAYOUT_PANE_SEAT}.
 */
export interface TilingPaneSeatContext {
  /** Workspace whose tree seats the pane. */
  readonly workspaceId: string;
  /** Number of workspaces in the set that seat the pane's tile. */
  readonly seatCount: number;
}

/** The seat context of every pane in single-layout mode (`"main"`, seated once). */
export const SINGLE_LAYOUT_PANE_SEAT: TilingPaneSeatContext = {
  workspaceId: TILING_MAIN_WORKSPACE_ID,
  seatCount: 1,
};

/**
 * Tracks `(prefers-reduced-motion: reduce)`. The custom drag cursor reads this
 * to drop its scale/opacity pickup transition (keeping the static semantic
 * indicator) per the reduced-motion accessibility contract. SSR-safe: starts
 * `false` and reconciles on mount via `matchMedia`.
 */
export function usePrefersReducedMotion(): boolean {
  const [prefersReducedMotion, setPrefersReducedMotion] =
    React.useState<boolean>(false);
  React.useEffect((): (() => void) | void => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const query: MediaQueryList = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    );
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the media query after mount so the server render and hydration agree
    setPrefersReducedMotion(query.matches);
    const handleChange = (event: MediaQueryListEvent): void => {
      setPrefersReducedMotion(event.matches);
    };
    query.addEventListener("change", handleChange);
    return (): void => {
      query.removeEventListener("change", handleChange);
    };
  }, []);
  return prefersReducedMotion;
}

/**
 * Cursor-badge tone classes (surface / border / glyph color), keyed on drop
 * validity and read from the theme's drag chrome — the badge shape + base
 * (`dragChrome.cursorBadge`) is composed by the caller.
 */
export function dragCursorToneClassName(
  dragChrome: TilingThemeDragChromeTokens,
  tone: DragCursorPresentation["tone"],
): string {
  if (tone === "valid") {
    return dragChrome.cursorBadgeValid;
  }
  if (tone === "invalid") {
    return dragChrome.cursorBadgeInvalid;
  }
  return dragChrome.cursorBadgeNeutral;
}

/**
 * The semantic glyph the cursor badge renders per kind. NO rotation / direction:
 * - `insert` — a target ring with a center dot ("release to drop into the found
 *   slot"); the slot itself already shows the direction.
 * - `swap` — a two-way exchange indicator (a different operation from insert).
 * - `invalid` — a `not-allowed` circle-with-slash.
 * - `grab` — a neutral drag-grip (the free-drag "carrying" look).
 */
function DragCursorGlyph({
  kind,
}: {
  kind: DragCursorPresentation["kind"];
}): React.ReactElement {
  if (kind === "insert") {
    return (
      <svg
        viewBox="0 0 16 16"
        width={14}
        height={14}
        className="h-3.5 w-3.5"
        style={{ width: 14, height: 14 }}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        aria-hidden
      >
        <circle cx="8" cy="8" r="5.5" />
        <circle cx="8" cy="8" r="1.8" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (kind === "swap") {
    return (
      <svg
        viewBox="0 0 16 16"
        width={14}
        height={14}
        className="h-3.5 w-3.5"
        style={{ width: 14, height: 14 }}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M3 6 H11 M11 6 L8.5 3.5 M11 6 L8.5 8.5" />
        <path d="M13 10 H5 M5 10 L7.5 7.5 M5 10 L7.5 12.5" />
      </svg>
    );
  }
  if (kind === "invalid") {
    return (
      <svg
        viewBox="0 0 16 16"
        width={14}
        height={14}
        className="h-3.5 w-3.5"
        style={{ width: 14, height: 14 }}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        aria-hidden
      >
        <circle cx="8" cy="8" r="5.5" />
        <path d="M4.1 4.1 L11.9 11.9" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 16 16"
      width={12}
      height={12}
      className="h-3 w-3"
      style={{ width: 12, height: 12 }}
      fill="currentColor"
      aria-hidden
    >
      <circle cx="5" cy="5" r="1.3" />
      <circle cx="11" cy="5" r="1.3" />
      <circle cx="5" cy="8" r="1.3" />
      <circle cx="11" cy="8" r="1.3" />
      <circle cx="5" cy="11" r="1.3" />
      <circle cx="11" cy="11" r="1.3" />
    </svg>
  );
}

/**
 * The custom-rendered drag cursor (interaction tier "c"). A single
 * `position: fixed`, `pointer-events-none` element that REPLACES the OS cursor
 * during an active live drag (the renderer sets `cursor: none` on the root). It
 * is transform-pinned to the pointer the drag machine last saw — applied inline
 * per render, with NO transition on the pin and NO second rAF loop.
 *
 * Appearance is driven by `presentation` (from `resolveDragCursorPresentation`):
 * a neutral grip when no target is found, a "drop here" target ring on a valid
 * edge-insert, an exchange indicator on a valid swap, and a `not-allowed`
 * indicator over a blocked target — SEMANTIC states, never a rotating direction
 * arrow (the drop preview already shows direction). A short scale/opacity
 * entrance plays once when it appears; it is dropped under
 * `prefers-reduced-motion` (static indicator only). The pinned point is clamped
 * to the viewport so the badge stays visible at the edges.
 *
 * Mounts through the overlay portal container (default `document.body`, see
 * `overlayPortalContainer`) at z-index 230, relative to the container's
 * stacking context. Containing-block caveat: no `transform` / `filter` /
 * `backdrop-filter` / `perspective` / `contain: paint` ancestor. Redirecting
 * the DOM mount does not change the delegation invariant (fiber walk +
 * root/viewport-scoped measurement).
 */
function DragCursorOverlay({
  frames,
  pointer,
  presentation,
  prefersReducedMotion,
}: {
  /** The renderer's frame loop: the entrance starts on its next frame. */
  frames: FrameSource;
  /** The pointer while a live drag is held (window-client px), else `null`. */
  pointer: DragMachinePoint | null;
  presentation: DragCursorPresentation;
  prefersReducedMotion: boolean;
}): React.ReactElement | null {
  const theme: TilingTheme = useTilingTheme();
  const dragChrome: TilingThemeDragChromeTokens = resolveDragChrome(theme);
  const [entered, setEntered] = React.useState<boolean>(false);

  // The entrance plays ONCE when the cursor appears: keyed on the STABLE "is a
  // drag active" boolean, not on the pointer (which changes every move and
  // would replay it).
  const isActive: boolean = pointer != null;
  React.useEffect((): (() => void) | void => {
    if (!isActive || prefersReducedMotion) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- without motion the entry state follows the drag at once
      setEntered(isActive);
      return;
    }
    const frame: number = frames.requestFrame((): void => {
      setEntered(true);
    });
    return (): void => {
      frames.cancelFrame(frame);
      setEntered(false);
    };
  }, [frames, isActive, prefersReducedMotion]);

  if (pointer == null) {
    return null;
  }

  const viewportWidth: number =
    typeof window === "undefined" ? 0 : window.innerWidth;
  const viewportHeight: number =
    typeof window === "undefined" ? 0 : window.innerHeight;
  const point: DragCursorPoint = clampCursorPointToViewport(
    { x: pointer.x, y: pointer.y },
    { left: 0, top: 0, right: viewportWidth, bottom: viewportHeight },
    DRAG_CURSOR_BADGE_SIZE_PX / 2,
  );

  const badgeScale: number = entered ? 1 : 0.84;
  const badgeOpacity: number = entered ? 1 : 0;
  const badgeTransition: string = prefersReducedMotion
    ? "none"
    : `transform ${DRAG_CURSOR_ENTRANCE_MS}ms ${DRAG_CURSOR_ENTRANCE_EASING}, opacity ${DRAG_CURSOR_ENTRANCE_MS}ms ${DRAG_CURSOR_ENTRANCE_EASING}`;

  return (
    <OverlayPortal>
      <div
        className="pointer-events-none fixed left-0 top-0"
        style={{
          pointerEvents: "none",
          position: "fixed",
          left: 0,
          top: 0,
          transform: `translate3d(${point.x}px, ${point.y}px, 0)`,
          zIndex: DRAG_CURSOR_OVERLAY_Z_INDEX,
        }}
        data-drag-cursor
        data-drag-cursor-kind={presentation.kind}
        aria-hidden
      >
        <div
          className={cn(
            "flex items-center justify-center",
            dragChrome.cursorBadge,
            dragCursorToneClassName(dragChrome, presentation.tone),
          )}
          style={{
            boxSizing: "border-box",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: DRAG_CURSOR_BADGE_SIZE_PX,
            height: DRAG_CURSOR_BADGE_SIZE_PX,
            transform: `translate(-50%, -50%) scale(${badgeScale})`,
            opacity: badgeOpacity,
            transition: badgeTransition,
          }}
        >
          <DragCursorGlyph kind={presentation.kind} />
        </div>
      </div>
    </OverlayPortal>
  );
}

type PaneCenterInsetPercent = NonNullable<TilingPaneHitZoneOverlayDebugState["centerInsetPercent"]>;

/** The edge trapezoids around a center inset by `inset` (percent): a side with no inset has no strip. */
function edgeZoneClipPathOf(zone: TilingEdgeZone, inset: PaneCenterInsetPercent): string {
  const [l, t, r, b] = [inset.left, inset.top, 100 - inset.right, 100 - inset.bottom].map((v: number): string => v.toFixed(4));
  if (zone === "top") return `polygon(0% 0%, 100% 0%, ${r}% ${t}%, ${l}% ${t}%)`;
  if (zone === "right") return `polygon(100% 0%, 100% 100%, ${r}% ${b}%, ${r}% ${t}%)`;
  if (zone === "bottom") return `polygon(0% 100%, 100% 100%, ${r}% ${b}%, ${l}% ${b}%)`;
  return `polygon(0% 0%, 0% 100%, ${l}% ${b}%, ${l}% ${t}%)`;
}

function edgeZoneClipPathStyle(
  zone: TilingEdgeZone,
  centerRatioX: number,
  centerRatioY: number,
  inset?: PaneCenterInsetPercent,
): React.CSSProperties {
  return {
    position: "absolute",
    inset: 0,
    clipPath: inset == null ? paneZoneClipPaths(centerRatioX, centerRatioY)[zone] : edgeZoneClipPathOf(zone, inset),
  };
}

function centerZoneInsetStyle(
  centerRatioX: number,
  centerRatioY: number,
  given?: PaneCenterInsetPercent,
): React.CSSProperties {
  const centered: { x: number; y: number } = paneZoneCenterInsetPercent(
    centerRatioX,
    centerRatioY,
  );
  const inset: PaneCenterInsetPercent = given ?? { left: centered.x, right: centered.x, top: centered.y, bottom: centered.y };
  return {
    position: "absolute",
    left: `${inset.left}%`,
    right: `${inset.right}%`,
    top: `${inset.top}%`,
    bottom: `${inset.bottom}%`,
  };
}

function PaneHitZoneOverlay({
  paneHitZoneDebug,
  paneHitZonesAlpha,
  showDropIntentDebug,
  observabilityColors,
}: {
  paneHitZoneDebug: TilingPaneHitZoneOverlayDebugState;
  paneHitZonesAlpha: number;
  showDropIntentDebug: boolean;
  observabilityColors: TilingObservabilityColorConfig;
}): React.ReactElement {
  const centerRatio: number = paneHitZoneDebug.centerRatio;
  const centerRatioX: number = paneHitZoneDebug.centerRatioX;
  const centerRatioY: number = paneHitZoneDebug.centerRatioY;
  const edgeCandidateByZone: ReadonlyMap<
    TilingEdgeZone,
    TilingPaneHitZoneCandidateDebugState
  > = new Map(
    paneHitZoneDebug.edgeCandidates.map(
      (
        candidate: TilingPaneHitZoneCandidateDebugState,
      ): [TilingEdgeZone, TilingPaneHitZoneCandidateDebugState] => [
        candidate.zone,
        candidate,
      ],
    ),
  );
  const centerColorHex: string = paneHitZoneDebug.centerIsValid
    ? observabilityColors.hitZoneCenterColorHex
    : observabilityColors.hitZoneBlockedColorHex;
  return (
    <div
      data-hpt-hit-zone-overlay=""
      className="pointer-events-none absolute inset-0 z-[9] p-1"
      aria-hidden
    >
      <div
        data-hpt-hit-zone-frame=""
        className="relative h-full w-full overflow-hidden rounded-lg border border-white/15 bg-black/10"
      >
        {DROP_EDGE_ZONE_PAINT_ORDER.map(
          (zone: TilingEdgeZone): React.ReactElement => {
            const edgeCandidate:
              | TilingPaneHitZoneCandidateDebugState
              | undefined = edgeCandidateByZone.get(zone);
            const isValid: boolean = edgeCandidate?.isValid ?? true;
            const edgeColorHex: string = resolveHitZoneColorHex(
              zone,
              isValid,
              observabilityColors,
            );
            return (
              <div
                key={`zone-${zone}`}
                style={{
                  ...edgeZoneClipPathStyle(zone, centerRatioX, centerRatioY, paneHitZoneDebug.centerInsetPercent),
                  backgroundColor: rgbaFromHex(
                    edgeColorHex,
                    paneHitZonesAlpha,
                    [14, 165, 233],
                  ),
                }}
                title={edgeCandidate?.rejectionReason ?? `${zone} valid`}
              >
                <div
                  className={cn(
                    edgeZoneLabelPositionClassName(zone),
                    "rounded border border-black/30 bg-black/45 px-1 font-mono text-[8px] uppercase tracking-[0.12em] text-white",
                  )}
                >
                  {edgeZoneShortLabel(zone)} {isValid ? "ok" : "blocked"}
                </div>
              </div>
            );
          },
        )}
        <div
          className="rounded-md border"
          data-hpt-hit-zone-center={paneHitZoneDebug.leafId}
          style={{
            ...centerZoneInsetStyle(centerRatioX, centerRatioY, paneHitZoneDebug.centerInsetPercent),
            borderColor: rgbaFromHex(
              centerColorHex,
              Math.min(1, paneHitZonesAlpha + 0.55),
              [16, 185, 129],
            ),
            backgroundColor: rgbaFromHex(
              centerColorHex,
              paneHitZonesAlpha,
              [16, 185, 129],
            ),
          }}
        >
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded border border-black/30 bg-black/45 px-1 font-mono text-[8px] uppercase tracking-[0.12em] text-white">
            center swap {paneHitZoneDebug.centerIsValid ? "ok" : "blocked"}
          </div>
        </div>
        {showDropIntentDebug ? (
          <div className="absolute bottom-1 left-1 right-1 rounded border border-white/15 bg-black/55 px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-[0.1em] text-slate-200">
            partition: center {Math.round(centerRatio * 100)}% | edge band{" "}
            {Math.round(
              paneHitZoneDebug.centerRatio === 0
                ? 0
                : ((1 - centerRatio) / 2) * 100,
            )}
            %
          </div>
        ) : null}
      </div>
    </div>
  );
}

interface TitleBarSizingButton {
  mode: TilingTitleBarSizingMode;
  label: string;
  compactLabel: string;
  title: string;
}

/**
 * Per-pane title-bar sizing actions. STATIC actions freeze the pane to its
 * MEASURED current bbox (the renderer measures + pins on click); FLEX clears the
 * pin. The pane the control lives in IS the target (no target-pane selector).
 */
const TITLE_BAR_SIZING_BUTTONS: ReadonlyArray<TitleBarSizingButton> = [
  {
    mode: "flexible",
    label: "flex",
    compactLabel: "f",
    title:
      "Flexible — ratio-distributed in both dimensions (clears any frozen size)",
  },
  {
    mode: "static-height",
    label: "h",
    compactLabel: "h",
    title:
      "Static height — freeze this pane's height to its current measured pixels",
  },
  {
    mode: "static-width",
    label: "w",
    compactLabel: "w",
    title:
      "Static width — freeze this pane's width to its current measured pixels",
  },
  {
    mode: "static-both",
    label: "both",
    compactLabel: "b",
    title:
      "Static both — freeze this pane's width and height to its current measured pixels",
  },
];

interface TitleBarAcquireButton {
  direction: TilingFocusDirection;
  glyph: string;
  title: string;
}

/**
 * Per-pane directional acquire-space actions, each the `acquire-space` command
 * toward its direction: claim the maximum available space in a direction via
 * `annexDirection` (evict every pane in the vector to the
 * edge, re-seed them into the complementary region pinned at minimum; falls
 * through to the `growLeafToward` ratio-push when nothing lies in the vector).
 */
const TITLE_BAR_ACQUIRE_BUTTONS: ReadonlyArray<TitleBarAcquireButton> = [
  {
    direction: "left",
    glyph: "\u2190",
    title: "Acquire space to the left (grow this pane leftward to the edge)",
  },
  {
    direction: "up",
    glyph: "\u2191",
    title: "Acquire space upward (grow this pane up to the edge)",
  },
  {
    direction: "down",
    glyph: "\u2193",
    title: "Acquire space downward (grow this pane down to the edge)",
  },
  {
    direction: "right",
    glyph: "\u2192",
    title: "Acquire space to the right (grow this pane rightward to the edge)",
  },
];

/**
 * The attribute of a control the router refuses. It is `aria-disabled`, never the `disabled` attribute: the control
 * keeps its place in the tab order and keeps keyboard focus when the arrow just pressed turns dead, and browsers
 * differ on tooltips and on the events a `disabled` button gets. A press on it is swallowed like any title-bar
 * button's (it never reaches the header, so no drag arms), and its click dispatches a command the router refuses.
 */
function disabledControlProps(
  availability: TilingPaneControlAvailability,
): React.ButtonHTMLAttributes<HTMLButtonElement> {
  return availability === "disabled" ? { "aria-disabled": true } : {};
}

/**
 * The theme's classes of a header control, chosen by its state: the state's token (`controlIdle`, or `controlActive`
 * when drawn pressed), then on a live control the state's live-only token (`controlIdleEnabled` or
 * `controlActiveEnabled`), and on a refused one the theme's `controlDisabled` and the renderer's dim. The renderer
 * chooses between the theme's tokens and never edits one: each is applied whole, as written. A refused control
 * appears and disappears with its live siblings (the dim is a `filter` and leaves the element's own `opacity` to a
 * theme's reveal), and never gets what the theme gave only to live controls. A theme that keeps its hover classes in
 * `controlIdle` keeps them on a refused control too; `aria-disabled="true"` on the element is the fact it can guard
 * them with. Every header control also takes the theme's `controlFocus`, whole, before these classes and after the
 * renderer's own; the arrows and the sizing keys take it without these.
 */
export function headerControlClasses(theme: TilingTheme, pressed: boolean, refused: boolean): string {
  const header: TilingTheme["paneHeader"] = theme.paneHeader;
  return cn(
    pressed ? header.controlActive : header.controlIdle,
    refused ? refusedControlClasses(theme) : pressed ? header.controlActiveEnabled : header.controlIdleEnabled,
  );
}

/**
 * The look a refused control adds to its own: the theme's `controlDisabled`, then `DEAD_CONTROL_DIM`, always last: a
 * `filter` that reads the theme's own filter utilities, is `!important` and leaves the element's own `opacity` alone,
 * so a refused control keeps the theme's `drop-shadow-*` or `grayscale`, is not un-dimmed by a `dark:` filter class,
 * and appears and disappears with its live siblings. The token sets the amount with `[--hpt-control-dim:0.5]`; the
 * value 1 turns the dim off. The arrows, which draw none of the theme's resting classes, take this alone.
 */
export function refusedControlClasses(theme: TilingTheme): string {
  return cn(resolveControlDisabled(theme), DEAD_CONTROL_DIM);
}

function PaneTitleBarControls({
  leafId,
  isSizingEnabled,
  acquireSpace,
  activeSizingMode,
  compact,
  onSetSizingMode,
  onAcquireSpace,
}: {
  leafId: string;
  isSizingEnabled: boolean;
  /**
   * How each acquire-space arrow is drawn, from the router's verdict. `hidden` is a capability refusal, which hides
   * all four, the group included. An arrow the router refuses for what the layout says (an edge already reached)
   * stays in place, dimmed: the arrows must not move when a pane reaches an edge, which the Group control may.
   */
  acquireSpace: Readonly<Record<TilingFocusDirection, TilingPaneControlAvailability>>;
  activeSizingMode: TilingTitleBarSizingMode;
  compact: boolean;
  onSetSizingMode: (mode: TilingTitleBarSizingMode) => void;
  onAcquireSpace: (direction: TilingFocusDirection) => void;
}): React.ReactElement | null {
  const theme: TilingTheme = useTilingTheme();
  const isAcquireSpaceEnabled: boolean = TITLE_BAR_ACQUIRE_BUTTONS.some(
    (button: TitleBarAcquireButton): boolean => acquireSpace[button.direction] !== "hidden",
  );
  if (!isSizingEnabled && !isAcquireSpaceEnabled) {
    return null;
  }
  return (
    <div data-hpt-tile-control-group="" className="flex shrink-0 items-center gap-1.5">
      {isSizingEnabled ? (
        <div
          data-hpt-tile-control-group=""
          className={cn(
            "flex shrink-0 items-center gap-0.5 rounded-md border border-white/15 bg-slate-900/70 p-0.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur",
          )}
          role="group"
          aria-label={`pane ${leafId} sizing`}
        >
          {TITLE_BAR_SIZING_BUTTONS.map(
            (button: TitleBarSizingButton): React.ReactElement => {
              const isActive: boolean = button.mode === activeSizingMode;
              return (
                <button
                  key={`size-${button.mode}`}
                  type="button"
                  draggable={false}
                  aria-pressed={isActive}
                  title={button.title}
                  aria-label={`${button.title} (pane ${leafId})`}
                  onPointerDown={(
                    event: React.PointerEvent<HTMLButtonElement>,
                  ): void => {
                    event.stopPropagation();
                  }}
                  onClick={(
                    event: React.MouseEvent<HTMLButtonElement>,
                  ): void => {
                    event.stopPropagation();
                    // A press on the mode shown pressed unpins: it never stores the length the pane is drawn at.
                    onSetSizingMode(isActive ? "flexible" : button.mode);
                  }}
                  className={cn(
                    "flex min-w-5 items-center justify-center rounded px-1.5 font-mono text-[9px] uppercase leading-none tracking-[0.08em] transition-colors",
                    compact ? "h-4" : "h-5",
                    theme.paneHeader.controlFocus,
                    isActive
                      ? "border border-cyan-200/55 bg-cyan-400/18 text-cyan-50 shadow-[0_0_12px_rgba(34,211,238,0.28)]"
                      : "text-slate-300 hover:bg-white/10 hover:text-white",
                  )}
                >
                  {compact ? button.compactLabel : button.label}
                </button>
              );
            },
          )}
        </div>
      ) : null}
      {isAcquireSpaceEnabled ? (
        <div
          data-hpt-tile-control-group=""
          className={cn(
            "flex shrink-0 items-center gap-0.5 rounded-md border border-white/15 bg-slate-900/70 p-0.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur",
          )}
          role="group"
          aria-label={`pane ${leafId} acquire space`}
        >
          {TITLE_BAR_ACQUIRE_BUTTONS.map(
            (button: TitleBarAcquireButton): React.ReactElement => (
              <button
                key={`acquire-${button.direction}`}
                type="button"
                draggable={false}
                title={button.title}
                aria-label={`${button.title} (pane ${leafId})`}
                {...disabledControlProps(acquireSpace[button.direction])}
                onPointerDown={(
                  event: React.PointerEvent<HTMLButtonElement>,
                ): void => {
                  event.stopPropagation();
                }}
                onClick={(event: React.MouseEvent<HTMLButtonElement>): void => {
                  event.stopPropagation();
                  onAcquireSpace(button.direction);
                }}
                className={cn(
                  "flex items-center justify-center rounded border border-transparent font-mono leading-none text-slate-300 transition-colors",
                  theme.paneHeader.controlFocus,
                  acquireSpace[button.direction] === "disabled"
                    ? refusedControlClasses(theme)
                    : "hover:border-cyan-200/40 hover:bg-cyan-400/15 hover:text-cyan-50",
                  compact ? "h-4 w-4 text-[10px]" : "h-5 w-5 text-[11px]",
                )}
              >
                <span aria-hidden>{button.glyph}</span>
              </button>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}

function DefaultTilingTile({
  leafId,
  tile,
  paneWidthPx,
  paneBodyRenderMode,
  isDragSource,
  isDropTarget,
  isFocused,
  isRearrangeEnabled,
  isTouchRearrangeEnabled,
  isMaximized,
  isMaximizeEnabled,
  isTitleBarDoubleClickEnabled,
  onToggleMaximize,
  isTitleBarSizingEnabled,
  paneControls,
  widthSizingMode,
  heightSizingMode,
  onSetSizingMode,
  onAcquireSpace,
  isCollapsed,
  onToggleCollapse,
  dropZone,
  preview,
  showDropBorderHints,
  showDropIntentTranslucentBg,
  showDropIntentDebug,
  dropHitZoneCenterRatioX,
  dropHitZoneCenterRatioY,
  paneHitZonesAlpha,
  paneHitZoneDebug,
  observabilityColors,
  observabilityColorEnables,
  isDropEligible,
  isHoveringDropCandidate,
  isInvalidDrop,
  onFocus,
  isMultiSelectGroupingEnabled,
  isMultiSelected,
  multiSelectionAction: multiSelectionActionNow,
  multiSelectionCount,
  onToggleMultiSelect,
  onGroupMultiSelection,
  dropIntentDebugPath,
  dropIntentDebugAction,
  onHandlePointerDown,
  onPointerMove,
  onPointerLeave,
}: TilingDefaultTileProps): React.ReactElement {
  const theme: TilingTheme = useTilingTheme();
  const dragChrome: TilingThemeDragChromeTokens = resolveDragChrome(theme);
  const isNarrowHeader: boolean = paneWidthPx < 430;
  // A selected pane offers the Group control whenever at least two entries are
  // selected: live when `group-multi-selection` would change the layout
  // ("group" or "add-to-group"), or disabled with a reason when the selection
  // cannot be grouped (such as two or more tab groups selected).
  const groupButtonLive: boolean =
    multiSelectionActionNow?.kind === "group" || multiSelectionActionNow?.kind === "add-to-group";
  const groupButtonUnavailable: boolean =
    multiSelectionActionNow?.kind === "unavailable" ||
    (multiSelectionCount >= 2 && multiSelectionActionNow == null);
  const showGroupButton: boolean = isMultiSelected && (groupButtonLive || groupButtonUnavailable);
  const groupButtonAvailability: TilingPaneControlAvailability = groupButtonLive ? "live" : "disabled";
  const groupButtonReason: string =
    multiSelectionActionNow?.kind === "unavailable" && multiSelectionActionNow.reason === "several-groups"
      ? "cannot group: multiple tabbed groups are selected (deselect to at most one group)"
      : "cannot group the current selection";
  const hideSubtitle: boolean = paneWidthPx < 340;
  const shouldRenderPaneContent: boolean =
    paneBodyRenderMode === "render-content";
  const shouldRenderDropLayer: boolean =
    isDropTarget || preview != null || isInvalidDrop;
  const dragSourceBorderStyle: React.CSSProperties =
    isDragSource && observabilityColorEnables.dragSourceBorderEnabled
      ? {
          borderColor: rgbaFromHex(
            observabilityColors.dragSourceBorderColorHex,
            0.85,
            [240, 171, 252],
          ),
        }
      : {};
  const dropTargetBorderEnabled: boolean =
    observabilityColorEnables.dragTargetBorderEnabled;
  const dropTargetBorderColor: string = rgbaFromHex(
    observabilityColors.dragTargetBorderColorHex,
    0.8,
    [103, 232, 249],
  );
  const dropTargetBackgroundColor: string = rgbaFromHex(
    observabilityColors.dragTargetBorderColorHex,
    0.12,
    [103, 232, 249],
  );
  const dropTargetShadowColor: string = rgbaFromHex(
    observabilityColors.dragTargetBorderColorHex,
    0.28,
    [103, 232, 249],
  );
  const dropIntentHintBackgroundColor: string = rgbaFromHex(
    observabilityColors.dragTargetBorderColorHex,
    0.18,
    [103, 232, 249],
  );
  const dropIntentHintOutlineColor: string = rgbaFromHex(
    observabilityColors.dragTargetBorderColorHex,
    0.65,
    [103, 232, 249],
  );
  const shouldRenderDropTargetBorder: boolean =
    dropTargetBorderEnabled && isDropTarget;
  const shouldRenderDropIntentBorderHints: boolean =
    showDropBorderHints && dropTargetBorderEnabled;

  return (
    <article
      className={cn(
        // Pane host shell: the active theme's pane-surface token (bg/gradient,
        // radius, shadow/rim, backdrop-filter) tinted with the pane's accent.
        // No resting BORDER outline from the surface itself: focus, drop-target
        // / eligibility / invalid rings, and the drag-source observability
        // border all supply their own width when active. A backdrop-filter in
        // the surface token creates a containing block for position:fixed
        // DESCENDANTS only — the drag cursor is portaled to the overlay portal
        // container (default `document.body`, see `overlayPortalContainer`;
        // not a descendant), so this never reintroduces drift.
        theme.paneShell.surface,
        theme.resolvePaneAccentSurface(tile.accent),
        // Drop-affordance rings. The hover-target / resolved-target highlight
        // (which reused the accent focus color) is intentionally GONE — during a
        // drag the only focus affordance is the dragged pane, and the
        // destination is shown by the drop preview. Only the rose invalid-drop
        // ring remains (the faint dashed eligibility hint was removed in
        // `773dcff`; `resolvePaneDropAffordanceClasses` now emits the
        // invalid-drop ring alone).
        resolvePaneDropAffordanceClasses(theme, {
          isDropEligible,
          isHoveringDropCandidate,
          isDropTarget,
          isInvalidDrop,
        }),
        // Source-pane dimming is NOT applied here: the renderer dims the whole
        // leaf wrapper (`dragChrome.sourcePane`) so a custom `renderTile` and
        // this default tile dim identically — one opacity over the entire pane.
        isDragSource && observabilityColorEnables.dragSourceBorderEnabled
          ? "border"
          : "",
        isFocused ? theme.resolveFocusFrame(tile.accent) : "",
        // Host focus frame is theme border/glow — never the UA outline (Shift
        // alone promotes `:focus-visible` on this focusable article).
        "outline-none",
      )}
      style={dragSourceBorderStyle}
      data-leaf-id={leafId}
      tabIndex={0}
      onFocus={onFocus}
      onClick={onFocus}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
    >
      {paneHitZoneDebug != null ? (
        <PaneHitZoneOverlay
          paneHitZoneDebug={paneHitZoneDebug}
          paneHitZonesAlpha={paneHitZonesAlpha}
          showDropIntentDebug={showDropIntentDebug}
          observabilityColors={observabilityColors}
        />
      ) : null}
      {shouldRenderDropLayer ? (
        <div
          data-hpt-drop-intent-overlay=""
          className="pointer-events-none absolute inset-0 z-10 p-1"
        >
          <div
            data-hpt-drop-intent-frame=""
            className={cn(
              "relative h-full w-full",
              dragChrome.dropIntentLayer,
              isInvalidDrop ? "border-rose-300/80" : "",
            )}
            style={
              isInvalidDrop
                ? undefined
                : {
                    borderColor: shouldRenderDropTargetBorder
                      ? dropTargetBorderColor
                      : undefined,
                    backgroundColor: shouldRenderDropTargetBorder
                      ? dropTargetBackgroundColor
                      : undefined,
                    boxShadow: shouldRenderDropTargetBorder
                      ? `inset 0 0 0 1px ${dropTargetShadowColor}`
                      : undefined,
                  }
            }
          >
            {(shouldRenderDropIntentBorderHints ||
              showDropIntentTranslucentBg) &&
            dropZone != null &&
            dropZone !== "center" ? (
              <div
                style={{
                  ...edgeZoneClipPathStyle(
                    dropZone,
                    dropHitZoneCenterRatioX,
                    dropHitZoneCenterRatioY,
                  ),
                  backgroundColor: showDropIntentTranslucentBg
                    ? dropIntentHintBackgroundColor
                    : undefined,
                  outline: shouldRenderDropIntentBorderHints
                    ? `1px solid ${dropIntentHintOutlineColor}`
                    : undefined,
                  outlineOffset: "-1px",
                }}
              />
            ) : null}
            {(shouldRenderDropIntentBorderHints ||
              showDropIntentTranslucentBg) &&
            dropZone === "center" ? (
              <div
                className={cn(
                  "rounded-md",
                  shouldRenderDropIntentBorderHints ? "border" : "",
                )}
                style={{
                  ...centerZoneInsetStyle(
                    dropHitZoneCenterRatioX,
                    dropHitZoneCenterRatioY,
                  ),
                  borderColor: shouldRenderDropIntentBorderHints
                    ? dropIntentHintOutlineColor
                    : undefined,
                  backgroundColor: showDropIntentTranslucentBg
                    ? rgbaFromHex(
                        observabilityColors.hitZoneCenterColorHex,
                        0.12,
                        [16, 185, 129],
                      )
                    : undefined,
                }}
              />
            ) : null}

            {showDropIntentDebug && preview != null ? (
              <div className="absolute left-2 top-2 rounded border border-cyan-200/70 bg-cyan-500/25 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-cyan-50">
                drop preview: {preview.role} | drop intent:{" "}
                {dropIntentLabel(preview.zone)} | action:{" "}
                {dropIntentDebugAction ?? "edge-insert"} | axis path:{" "}
                {dropIntentDebugPath ?? "none"} | partner:{" "}
                {preview.partnerLeafId}
              </div>
            ) : null}

            {showDropIntentDebug &&
            dropZone != null &&
            preview == null &&
            !isInvalidDrop ? (
              <div className="absolute left-2 top-2 rounded border border-cyan-200/60 bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-cyan-50">
                drop intent: {dropIntentLabel(dropZone)} | action:{" "}
                {dropIntentDebugAction ?? "edge-insert"} | axis path:{" "}
                {dropIntentDebugPath ?? "none"}
              </div>
            ) : null}

            {isInvalidDrop ? (
              <div className="absolute inset-2 rounded-md border border-rose-300/80 bg-rose-400/15">
                <div className="absolute left-2 top-2 rounded border border-rose-300/70 bg-rose-500/20 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-rose-50">
                  invalid drop: same tile
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
      <header
        data-hpt-tile-header=""
        onPointerDown={onHandlePointerDown}
        onClick={(event: React.MouseEvent<HTMLElement>): void => {
          // Alt/Opt+click toggles this pane's multi-selection membership
          // WITHOUT changing focus. Stop propagation so the article-level
          // `onClick={onFocus}` (which clears the selection + focuses) never
          // runs. A plain click falls through to the article handler unchanged.
          if (
            isMultiSelectGroupingEnabled &&
            isMultiSelectModifierActive(event)
          ) {
            event.stopPropagation();
            event.preventDefault();
            onToggleMultiSelect();
          }
        }}
        style={{ touchAction: handleTouchAction({ isTouchRearrangeEnabled, isTitleBarDoubleClickEnabled }) }}
        className={cn(
          theme.paneHeader.base,
          "gap-2",
          isRearrangeEnabled
            ? "cursor-grab active:cursor-grabbing"
            : "cursor-default",
          isFocused ? theme.paneHeader.focused : "",
          isMultiSelected ? theme.paneHeader.selected : "",
        )}
      >
        <div
          data-hpt-tile-title={tile.titleBarContent != null ? "capped" : ""}
          className={cn(
            "min-w-0 text-left",
            tile.titleBarContent != null ? "max-w-[40%] shrink-0" : "",
          )}
        >
          <div
            className={cn(
              theme.paneHeader.titleText,
              theme.resolveAccentText(tile.accent),
            )}
            title={tile.title}
          >
            {tile.title}
          </div>
          {!hideSubtitle ? (
            <div
              className={cn(
                "truncate font-mono text-[9px] uppercase tracking-[0.13em]",
                theme.paneShell.subtitleText,
              )}
              title={tile.description ?? "drag header to swap"}
            >
              {tile.description ?? "drag header to swap"}
            </div>
          ) : null}
        </div>
        {tile.titleBarContent != null ? (
          <TilingPaneTitleBarContent
            data-hpt-tile-titlebar-content=""
            className="min-w-0 flex-1 overflow-hidden"
          >
            {tile.titleBarContent}
          </TilingPaneTitleBarContent>
        ) : null}
        <div data-hpt-tile-controls="" className="ml-auto flex shrink-0 items-center gap-1.5">
          {isMultiSelected ? (
            <span
              aria-label={`pane ${leafId} selected`}
              title="selected (Alt/Opt+click to deselect)"
              className={cn(
                "flex shrink-0 items-center justify-center rounded-md border font-mono leading-none",
                isNarrowHeader ? "h-4 w-4 text-[10px]" : "h-5 w-5 text-[11px]",
                theme.paneHeader.selectedBadge,
              )}
            >
              <span aria-hidden>{"\u2713"}</span>
            </span>
          ) : null}
          {showGroupButton ? (
            <button
              type="button"
              draggable={false}
              {...disabledControlProps(groupButtonAvailability)}
              title={
                multiSelectionActionNow?.kind === "add-to-group"
                  ? "add the selected panes to the selected group"
                  : multiSelectionActionNow?.kind === "group"
                    ? "group selected panes into a tabbed group"
                    : groupButtonReason
              }
              aria-label={
                multiSelectionActionNow?.kind === "add-to-group"
                  ? "add the selected panes to the selected group"
                  : multiSelectionActionNow?.kind === "group"
                    ? `group ${leafId} with the selected panes`
                    : groupButtonReason
              }
              onPointerDown={(
                event: React.PointerEvent<HTMLButtonElement>,
              ): void => {
                event.stopPropagation();
              }}
              onClick={(event: React.MouseEvent<HTMLButtonElement>): void => {
                event.stopPropagation();
                if (groupButtonLive) {
                  onGroupMultiSelection(leafId);
                }
              }}
              className={cn(
                "flex shrink-0 items-center justify-center rounded-md border font-mono uppercase leading-none tracking-[0.1em] transition-colors",
                isNarrowHeader
                  ? "h-4 px-1.5 text-[9px]"
                  : "h-5 px-2 text-[10px]",
                theme.paneHeader.controlFocus,
                headerControlClasses(theme, groupButtonLive, !groupButtonLive),
              )}
            >
              <span>{isNarrowHeader ? "GRP" : "GROUP"}</span>
            </button>
          ) : null}
          {paneControls.collapse !== "hidden" ? (
            <button
              type="button"
              draggable={false}
              aria-pressed={isCollapsed}
              {...disabledControlProps(paneControls.collapse)}
              title={
                isCollapsed
                  ? "expand pane (restore from titlebar-only)"
                  : "collapse pane to titlebar-only"
              }
              aria-label={
                isCollapsed
                  ? `expand pane ${leafId}`
                  : `collapse pane ${leafId} to titlebar`
              }
              onPointerDown={(
                event: React.PointerEvent<HTMLButtonElement>,
              ): void => {
                event.stopPropagation();
              }}
              onClick={(event: React.MouseEvent<HTMLButtonElement>): void => {
                event.stopPropagation();
                onToggleCollapse();
              }}
              className={cn(
                "flex shrink-0 items-center justify-center rounded-md border font-mono leading-none transition-colors",
                isNarrowHeader ? "h-4 w-4 text-[10px]" : "h-5 w-5 text-[11px]",
                theme.paneHeader.controlFocus,
                headerControlClasses(theme, isCollapsed, paneControls.collapse === "disabled"),
              )}
            >
              <span aria-hidden>{isCollapsed ? "\u25B8" : "\u25BE"}</span>
            </button>
          ) : null}
          {isMaximizeEnabled ? (
            <button
              type="button"
              draggable={false}
              aria-pressed={isMaximized}
              title={
                isMaximized ? "restore pane (Esc)" : "maximize pane (Alt+Enter)"
              }
              aria-label={
                isMaximized
                  ? `restore pane ${leafId}`
                  : `maximize pane ${leafId}`
              }
              onPointerDown={(
                event: React.PointerEvent<HTMLButtonElement>,
              ): void => {
                event.stopPropagation();
              }}
              onClick={(event: React.MouseEvent<HTMLButtonElement>): void => {
                event.stopPropagation();
                onToggleMaximize();
              }}
              className={cn(
                "flex shrink-0 items-center justify-center rounded-md border font-mono leading-none transition-colors",
                isNarrowHeader ? "h-4 w-4 text-[10px]" : "h-5 w-5 text-[11px]",
                theme.paneHeader.controlFocus,
                headerControlClasses(theme, isMaximized, false),
              )}
            >
              <span aria-hidden>{isMaximized ? "\u2715" : "\u2922"}</span>
            </button>
          ) : null}
          <PaneTitleBarControls
            leafId={leafId}
            isSizingEnabled={isTitleBarSizingEnabled}
            acquireSpace={paneControls.acquireSpace}
            activeSizingMode={titleBarSizingModeId(
              widthSizingMode,
              heightSizingMode,
            )}
            compact={isNarrowHeader}
            onSetSizingMode={onSetSizingMode}
            onAcquireSpace={onAcquireSpace}
          />
        </div>
      </header>

      <div data-hpt-tile-body="" className={theme.paneShell.bodyText}>
        {shouldRenderPaneContent ? (
          <React.Fragment key="pane-content-visible">
            {tile.content != null
              ? tile.content
              : (tile.rows ?? []).map(
                  (row: string, rowIndex: number): React.ReactElement => (
                    <div
                      key={`${tile.id}-row-${rowIndex}`}
                      className="whitespace-pre-wrap break-words"
                    >
                      {row}
                    </div>
                  ),
                )}
          </React.Fragment>
        ) : null}
      </div>
    </article>
  );
}

function isPointerLikeEvent(
  event: MouseEvent | PointerEvent,
): event is PointerEvent {
  return "pointerId" in event;
}

function projectedSubjectBorderColorHex(
  subject: TilingProjectedLandingSubject,
  observabilityColors: TilingObservabilityColorConfig,
): string {
  if (subject === "source") {
    return observabilityColors.projectedSourceBorderColorHex;
  }
  if (subject === "target") {
    return observabilityColors.projectedTargetBorderColorHex;
  }
  return observabilityColors.projectedSuccessorBorderColorHex;
}

function projectedSubjectFillColorHex(
  subject: TilingProjectedLandingSubject,
  observabilityColors: TilingObservabilityColorConfig,
): string {
  if (subject === "source") {
    return observabilityColors.projectedSourceFillColorHex;
  }
  if (subject === "target") {
    return observabilityColors.projectedTargetFillColorHex;
  }
  return observabilityColors.projectedSuccessorFillColorHex;
}

function projectedSubjectLabel(subject: TilingProjectedLandingSubject): string {
  if (subject === "source") {
    return "drag source landing overlay (S')";
  }
  if (subject === "target") {
    return "drop target result overlay (T')";
  }
  return "successor promotion overlay (Su')";
}

function ProjectedLandingOverlays({
  overlays,
  showLabels,
  observabilityColors,
  observabilityColorEnables,
  projectedOverlayBackgroundAlpha,
}: {
  overlays: ReadonlyArray<TilingProjectedLandingOverlay>;
  showLabels: boolean;
  observabilityColors: TilingObservabilityColorConfig;
  observabilityColorEnables: TilingObservabilityColorEnableConfig;
  projectedOverlayBackgroundAlpha: number;
}): React.ReactElement | null {
  if (overlays.length === 0) {
    return null;
  }

  const shouldRenderOverlayBackground: boolean = hasEnabledProjectedFill(
    observabilityColorEnables,
  );
  const projectedOverlayZIndexBase: number = PROJECTED_OVERLAY_Z_INDEX_BASE;
  const overlayContainerStyle: React.CSSProperties = {
    zIndex: projectedOverlayZIndexBase,
  };

  return (
    <div
      data-hpt-projected-overlays=""
      className="pointer-events-none absolute inset-0"
      style={overlayContainerStyle}
      aria-hidden
    >
      {overlays.map(
        (overlay: TilingProjectedLandingOverlay): React.ReactElement | null => {
          const borderEnabled: boolean = projectedSubjectBorderEnabled(
            overlay.subject,
            observabilityColorEnables,
          );
          const fillEnabled: boolean = projectedSubjectFillEnabled(
            overlay.subject,
            observabilityColorEnables,
          );
          if (!borderEnabled && !fillEnabled) {
            return null;
          }
          const overlayBorderColorHex: string = projectedSubjectBorderColorHex(
            overlay.subject,
            observabilityColors,
          );
          const overlayFillColorHex: string = projectedSubjectFillColorHex(
            overlay.subject,
            observabilityColors,
          );
          const labelText: string = projectedSubjectLabel(overlay.subject);
          const overlayStyle: React.CSSProperties = {
            left: overlay.footprint.left,
            top: overlay.footprint.top,
            width: overlay.footprint.width,
            height: overlay.footprint.height,
            zIndex:
              projectedOverlayZIndexBase + PROJECTED_OVERLAY_Z_INDEX_OFFSET,
          };
          if (borderEnabled) {
            overlayStyle.borderColor = rgbaFromHex(
              overlayBorderColorHex,
              0.9,
              [16, 185, 129],
            );
          }

          if (shouldRenderOverlayBackground && fillEnabled) {
            overlayStyle.backgroundColor = rgbaFromHex(
              overlayFillColorHex,
              projectedOverlayBackgroundAlpha,
              [16, 185, 129],
            );
            overlayStyle.boxShadow =
              "inset 0 0 0 1px rgba(255,255,255,0.52), inset 0 0 42px rgba(15,23,42,0.52), 0 0 26px rgba(15,23,42,0.28)";
          }

          return (
            <div
              key={`${overlay.subject}:${overlay.leafId}`}
              data-hpt-projected-landing={overlay.subject}
              data-hpt-projected-leaf={overlay.leafId}
              className={cn(
                "absolute rounded-md",
                borderEnabled ? "border" : "",
              )}
              style={overlayStyle}
            >
              {showLabels ? (
                <div
                  className="absolute left-2 top-2 rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-white"
                  style={{
                    borderColor: rgbaFromHex(
                      overlayBorderColorHex,
                      0.85,
                      [16, 185, 129],
                    ),
                    backgroundColor: rgbaFromHex(
                      overlayFillColorHex,
                      0.2,
                      [16, 185, 129],
                    ),
                  }}
                >
                  {labelText}
                </div>
              ) : null}
            </div>
          );
        },
      )}
    </div>
  );
}

function buildDraggingLiveHitLogState(params: {
  dragState: Extract<DragMachineState, { phase: "dragging" }>;
  dropState: TilingDropState | null;
  dragSourceLeafId: string;
  landingLeafId: string | null;
  leafFootprintsById: ReadonlyMap<string, TilingPaneFootprint>;
  viewportElement: HTMLDivElement | null;
}): TilingLiveHitLogState {
  const clientX: number =
    params.dragState.heldFootprint.left +
    params.dragState.pointerAnchorOffset.x;
  const clientY: number =
    params.dragState.heldFootprint.top +
    params.dragState.pointerAnchorOffset.y;
  const viewportRect: DOMRect | undefined =
    params.viewportElement?.getBoundingClientRect();
  const cursorViewport: TilingLiveHitLogState["cursorViewport"] = {
    x: viewportRect == null ? clientX : clientX - viewportRect.left,
    y: viewportRect == null ? clientY : clientY - viewportRect.top,
  };
  const dragSourcePaneFootprint: TilingPaneFootprint | null =
    params.leafFootprintsById.get(params.dragSourceLeafId) ?? null;
  const presentationFields: Pick<
    TilingLiveHitLogState,
    "landingLeafId" | "presentationDropAction"
  > = {
    landingLeafId: params.landingLeafId,
    presentationDropAction: params.dropState?.action ?? null,
  };

  if (params.dropState == null) {
    return {
      hoveredLeafId: "none",
      sourceLeafId: null,
      dragSourceLeafId: params.dragSourceLeafId,
      cursorViewport,
      sourcePaneFootprint: null,
      dragSourcePaneFootprint,
      isDragging: true,
      resolverZone: "none",
      centerRatio: TILING_DROP_INTENT_CONFIG.centerRatio,
      edgeThresholdRatio: (1 - TILING_DROP_INTENT_CONFIG.centerRatio) / 2,
      centerRectWidthPx: 0,
      centerRectHeightPx: 0,
      centerIsValid: false,
      centerBlockedReason: null,
      edgeDiagnostics: [],
      intent: null,
      ...presentationFields,
    };
  }

  const hoveredLeafId: string = params.dropState.leafId;
  const sourcePaneFootprint: TilingPaneFootprint | null =
    params.leafFootprintsById.get(hoveredLeafId) ?? null;
  const intent: TilingDropIntentDebugState = toDropIntentDebugState(
    params.dropState,
  );
  const centerIsValid: boolean =
    params.dropState.action !== "none" &&
    params.dropState.blockedReason == null;

  return {
    hoveredLeafId,
    sourceLeafId: hoveredLeafId,
    dragSourceLeafId: params.dragSourceLeafId,
    cursorViewport,
    sourcePaneFootprint,
    dragSourcePaneFootprint,
    isDragging: true,
    resolverZone: params.dropState.zone,
    centerRatio: params.dropState.tuning.centerRatio,
    edgeThresholdRatio: params.dropState.edgeThresholdRatio,
    centerRectWidthPx: params.dropState.centerRectWidthPx,
    centerRectHeightPx: params.dropState.centerRectHeightPx,
    centerIsValid,
    centerBlockedReason: params.dropState.blockedReason,
    edgeDiagnostics: [],
    intent,
    ...presentationFields,
  };
}

function toDropIntentDebugState(
  dropState: TilingDropState,
): TilingDropIntentDebugState {
  return {
    leafId: dropState.leafId,
    zone: dropState.zone,
    action: dropState.action,
    dominantEdge: dropState.dominantEdge,
    finalEdge: dropState.finalEdge,
    fallbackReason: dropState.fallbackReason,
    blockedReason: dropState.blockedReason,
    axisPath: dropState.axisPath,
    edgeThresholdRatio: dropState.edgeThresholdRatio,
    centerRectWidthPx: dropState.centerRectWidthPx,
    centerRectHeightPx: dropState.centerRectHeightPx,
    centerDistancePx: dropState.centerDistancePx,
    nearestEdgeDistancePx: dropState.nearestEdgeDistancePx,
    paneLocalX: dropState.paneLocalX,
    paneLocalY: dropState.paneLocalY,
    targetSplitId: dropState.targetSplitId,
    targetSplitPlacement: dropState.targetSplitPlacement,
    selectedSplitZone: dropState.selectedSplitZone,
    selectedSplitDistancePx: dropState.selectedSplitDistancePx,
    rejectedSplitReasons: dropState.rejectedSplitReasons,
    tuning: dropState.tuning,
  };
}

interface PaneTabDescriptor {
  leafId: string;
  title: string;
  accent: TilingTile["accent"];
}

/**
 * Accent-picker config handed to the top-bar tab strip. Present only when the
 * consumer wires `onTileAccentChange`; carries the focused tile's current
 * accent (for the active-swatch ring) and a commit callback already bound to
 * the focused tile id.
 */
interface PaneTabStripAccentPicker {
  activeAccent: TilingTileAccent;
  onSelect: (accent: TilingTileAccent) => void;
}

/**
 * Theme-switcher config handed to the top-bar tab strip. Present only when the
 * consumer wires `onThemeChange`; carries the active theme id (for the
 * active-chip highlight) and a commit callback. Mirrors the accent picker.
 */
interface PaneTabStripThemePicker {
  /**
   * The active theme's id for the active-chip highlight. Wide (`TilingTheme["id"]`)
   * because a consumer-authored `theme` prop can carry a custom id — such an id
   * simply matches no built-in chip. The switcher itself stays built-ins-only.
   */
  activeThemeId: TilingTheme["id"];
  onSelect: (themeId: TilingThemeId) => void;
}

function PaneLabChrome({
  isPaneContentVisible,
  showContentToggle,
  accentPicker,
  themePicker,
  onPaneContentVisibilityChange,
}: {
  isPaneContentVisible: boolean;
  showContentToggle: boolean;
  accentPicker: PaneTabStripAccentPicker | null;
  themePicker: PaneTabStripThemePicker | null;
  onPaneContentVisibilityChange: (nextVisible: boolean) => void;
}): React.ReactElement {
  const theme: TilingTheme = useTilingTheme();
  return (
    <div data-hpt-top-bar="" className={theme.topBar.container}>
      <div
        data-hpt-top-bar-title=""
        aria-label="hypr tiling title"
        className={theme.topBar.titleText}
      >
        HYPR TILING
      </div>
      {themePicker != null ? (
        <div
          data-hpt-top-bar-group=""
          role="group"
          aria-label="renderer theme"
          className={theme.topBar.controlGroup}
        >
          {TILING_THEMES.map((entry: TilingTheme): React.ReactElement => {
            // TILING_THEMES enumerates the built-in registry only, so every
            // entry's id is a `TilingThemeId` member (the widened `TilingTheme["id"]`
            // admits consumer-minted ids that never appear in this list).
            const entryThemeId: TilingThemeId = entry.id as TilingThemeId;
            const isActiveTheme: boolean =
              entry.id === themePicker.activeThemeId;
            return (
              <button
                key={`theme-${entry.id}`}
                type="button"
                aria-label={`set renderer theme to ${entry.label}`}
                aria-pressed={isActiveTheme}
                title={entry.label}
                onClick={(): void => themePicker.onSelect(entryThemeId)}
                className={cn(
                  "rounded px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-[0.12em] transition-colors",
                  isActiveTheme
                    ? "bg-white/15 text-white"
                    : "text-slate-400 hover:bg-white/5 hover:text-slate-100",
                )}
              >
                {entry.label}
              </button>
            );
          })}
        </div>
      ) : null}
      {accentPicker != null ? (
        <div
          data-hpt-top-bar-group=""
          role="group"
          aria-label="focused pane accent palette"
          className={theme.topBar.pickerGroup}
        >
          {TILING_TILE_ACCENT_SWATCHES.map(
            (swatch: TilingTileAccentSwatch): React.ReactElement => {
              const isActiveAccent: boolean =
                swatch.accent === accentPicker.activeAccent;
              return (
                <button
                  key={`accent-${swatch.accent}`}
                  type="button"
                  aria-label={`set focused pane accent to ${swatch.label}`}
                  aria-pressed={isActiveAccent}
                  title={swatch.label}
                  onClick={(): void => accentPicker.onSelect(swatch.accent)}
                  className={cn(
                    "h-3.5 w-3.5 rounded-full border transition-transform hover:scale-110",
                    swatch.swatchClassName,
                    isActiveAccent
                      ? "border-white ring-1 ring-white/70"
                      : "border-white/25",
                  )}
                />
              );
            },
          )}
        </div>
      ) : null}
      {showContentToggle ? (
        <label
          data-hpt-top-bar-toggle=""
          className="flex shrink-0 cursor-pointer select-none items-center gap-1 px-1 py-1 font-mono text-[8px] uppercase tracking-[0.1em] text-slate-400 hover:text-slate-100"
          title={
            isPaneContentVisible ? "Hide pane content" : "Show pane content"
          }
        >
          <input
            type="checkbox"
            className="h-3 w-3 accent-slate-400"
            checked={isPaneContentVisible}
            onChange={(event: React.ChangeEvent<HTMLInputElement>): void => {
              onPaneContentVisibilityChange(event.currentTarget.checked);
            }}
            aria-label={
              isPaneContentVisible ? "hide pane content" : "show pane content"
            }
          />
          content
        </label>
      ) : null}
    </div>
  );
}

function PaneTabStrip({
  tabs,
  options,
  renderTabLabel = options.renderTabLabel,
  prefersReducedMotion,
  onSelect,
  onTabDoubleClickMaximize,
}: {
  tabs: ReadonlyArray<TilingPaneTab>;
  options: ResolvedTilingPaneTabStripOptions;
  /** The renderer's `renderPaneTabLabel`; the capability's label where it is unset. */
  renderTabLabel?: (tab: TilingPaneTab) => React.ReactNode;
  prefersReducedMotion: boolean;
  onSelect: (leafId: string) => void;
  /**
   * Toggle the tab's leaf maximize on a double-click of the tab, or `null` when
   * the `tabDoubleClickMaximize` capability (or `maximize`) is disabled — in
   * which case no double-click handler is wired and single-click activation is
   * the only tab behavior. A real `onDoubleClick` (`dblclick`) handler is used
   * so the single-click activation (`onSelect`) is never the surface that fires
   * the toggle.
   */
  onTabDoubleClickMaximize: ((leafId: string) => void) | null;
}): React.ReactElement {
  const anyMaximized: boolean = tabs.some(
    (tab: TilingPaneTab): boolean => tab.maximized,
  );
  const items: ReadonlyArray<TabStripItem> = tabs.map(
    (tab: TilingPaneTab): TabStripItem => ({
      id: tab.leafId,
      title: tab.title,
      selected: anyMaximized ? tab.maximized : tab.active,
    }),
  );
  return (
    <TabStrip
      items={items}
      theme={options.theme}
      height={options.height}
      prefersReducedMotion={prefersReducedMotion}
      ariaLabel="tiling panes"
      className="hpt-pane-tab-strip"
      placement={options.placement}
      placementAttrName="data-hpt-pane-tab-placement"
      isMergeTarget={false}
      setRef={null}
      onActivate={(index: number): void => {
        const tab: TilingPaneTab | undefined = tabs[index];
        if (tab != null) {
          onSelect(tab.leafId);
        }
      }}
      onTabDoubleClick={
        onTabDoubleClickMaximize != null
          ? (index: number): void => {
              const tab: TilingPaneTab | undefined = tabs[index];
              if (tab != null) {
                onTabDoubleClickMaximize(tab.leafId);
              }
            }
          : null
      }
      renderItemLabel={(item: TabStripItem, index: number): React.ReactNode => {
        const tab: TilingPaneTab | undefined = tabs[index];
        if (tab == null) {
          return item.title;
        }
        return renderTabLabel != null ? renderTabLabel(tab) : tab.title;
      }}
      trailing={null}
      tabIndexAttrName={null}
      nested={false}
    />
  );
}

const PANE_SWITCHER_OVERLAY_Z_INDEX: number = 240;

/**
 * Data attribute the renderer stamps on resize dividers to select their cursor
 * from the SDK-shipped chrome stylesheet ({@link TILING_CHROME_CURSOR_CSS})
 * instead of relying on the consumer's Tailwind build scanning `cursor-*`
 * utility strings out of our dist. `"col"` → side-by-side (axis `horizontal`)
 * divider, `"row"` → stacked (axis `vertical`) divider, `"default"` → an
 * inert/hidden gutter.
 */
const TILING_RESIZE_CURSOR_ATTR = "data-hpt-resize-cursor" as const;
type TilingResizeCursor = "col" | "row" | "default";

/**
 * Critical chrome CSS shipped BY THE SDK (not via Tailwind purge). Resize
 * dividers are functional affordances: their `col-resize` / `row-resize`
 * cursors must resolve regardless of whether a consumer's Tailwind content
 * config scans this package. React 19 hoists+dedupes `<style href>`, so these
 * land once per document. Scoped to `.hpt-root` so they never leak to app
 * chrome.
 */
const TILING_CHROME_CURSOR_STYLE_HREF: string = "hypr-tiling-chrome-cursor";

/**
 * Leaf motion's overflow switch, flipped without a React render: while any
 * pane glides the leaf motion sets {@link LEAF_MOTION_ACTIVE_ATTR} on the
 * viewport, and the structural containers that clip at rest
 * (`overflow-hidden` + `hpt-motion-overflow`) let a gliding pane out of its
 * slot (the pane's own content clip still applies). Shipped in the chrome
 * stylesheet below, so it works whatever a consumer's Tailwind scans.
 */
const LEAF_MOTION_ACTIVE_ATTR: string = "data-hpt-leaf-motion-active";
const LEAF_MOTION_OVERFLOW_CLASS: string = "overflow-hidden hpt-motion-overflow";

/**
 * Smallest touch target a resize divider offers a finger. A gutter narrower
 * than this grows an invisible hit area (see {@link TILING_DIVIDER_HIT_EXTEND_VAR}),
 * on coarse pointers only, so the drawn gutter and every mouse hit stay as they are.
 */
const TILING_DIVIDER_TOUCH_TARGET_MIN_PX: number = 32;

/** `canAcquireSpace` of a pane the controls computation has no answer for (none today): no arrow runs. */
const NO_ACQUIRE_SPACE: Readonly<Record<TilingFocusDirection, boolean>> = Object.freeze({
  left: false,
  up: false,
  down: false,
  right: false,
});
/** Per-divider custom property: how far the touch hit area reaches past each gutter edge. */
const TILING_DIVIDER_HIT_EXTEND_VAR = "--hpt-divider-hit-extend" as const;
/**
 * The keyboard ring of a refused header control, drawn outside the dim. The dim is a `filter` on the control, and a
 * filter takes everything the element paints, its `focus-visible:ring-*` box-shadow included: a dimmed ring falls
 * below 3:1 against the header in every built-in theme. While a refused control has keyboard focus, the dim moves
 * from the control to its content: the control keeps the theme's own filter utilities, its content takes the
 * `opacity()` at the same amount, and the ring, the background and the border are drawn at full strength. At rest,
 * and under the pointer, nothing changes. Keyed on the dim's class, which only a refused header control carries.
 */
const REFUSED_CONTROL_FOCUS_CSS: string = `.hpt-root [class~="${DEAD_CONTROL_DIM}"]:focus-visible {
  filter: var(--tw-blur,) var(--tw-brightness,) var(--tw-contrast,) var(--tw-grayscale,) var(--tw-hue-rotate,) var(--tw-invert,) var(--tw-saturate,) var(--tw-sepia,) var(--tw-drop-shadow,) !important;
}
.hpt-root [class~="${DEAD_CONTROL_DIM}"]:focus-visible > * {
  filter: opacity(var(--hpt-control-dim, 0.38));
}
`;
const TILING_CHROME_CURSOR_CSS: string = `
.hpt-root [${TILING_RESIZE_CURSOR_ATTR}="col"] { cursor: col-resize; }
.hpt-root [${TILING_RESIZE_CURSOR_ATTR}="row"] { cursor: row-resize; }
.hpt-root [${TILING_RESIZE_CURSOR_ATTR}="default"] { cursor: default; }
.hpt-root [${TILING_RESIZE_CURSOR_ATTR}="col"],
.hpt-root [${TILING_RESIZE_CURSOR_ATTR}="row"] {
  -webkit-user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent;
}
@media (pointer: coarse) {
  .hpt-root [${TILING_RESIZE_CURSOR_ATTR}="col"],
  .hpt-root [${TILING_RESIZE_CURSOR_ATTR}="row"] { position: relative; z-index: 1; }
  .hpt-root [data-hpt-fold-rail] { z-index: 2; }
  .hpt-root [data-hpt-leaf] [data-leaf-id] { backdrop-filter: none; -webkit-backdrop-filter: none; }
  .hpt-root [data-hpt-leaf] header :is(button, [role="button"], [role="group"]) { position: relative; z-index: 2; }
  .hpt-root [${TILING_RESIZE_CURSOR_ATTR}="col"]::before {
    content: ""; position: absolute; top: 0; bottom: 0;
    left: calc(-1 * var(${TILING_DIVIDER_HIT_EXTEND_VAR}, 0px));
    right: calc(-1 * var(${TILING_DIVIDER_HIT_EXTEND_VAR}, 0px));
  }
  .hpt-root [${TILING_RESIZE_CURSOR_ATTR}="row"]::before {
    content: ""; position: absolute; left: 0; right: 0;
    top: calc(-1 * var(${TILING_DIVIDER_HIT_EXTEND_VAR}, 0px));
    bottom: calc(-1 * var(${TILING_DIVIDER_HIT_EXTEND_VAR}, 0px));
  }
}
.hpt-root [${LEAF_MOTION_ACTIVE_ATTR}] .hpt-motion-overflow { overflow: visible !important; }
${REFUSED_CONTROL_FOCUS_CSS}`;

/**
 * Scoped focus-outline stylesheet: kill browser-native focus outlines on
 * tabs/buttons and pane roots inside the tiling root. Custom focus is
 * border/fill (`resolveFocusFrame`, active tab chips); divider
 * `focus-visible:ring-*` uses box-shadow, not outline.
 *
 * Pane roots (`article[data-leaf-id]`, default tile `tabIndex=0`) are focusable
 * for tiler keyboard nav. A bare Shift/modifier keypress switches the UA into
 * keyboard modality and would otherwise paint a bright `:focus-visible` ring on
 * the already-focused pane — that is not our focus frame.
 *
 * Under forced colors (Windows High Contrast and the like) the browser drops
 * every `box-shadow`, so the themes' `focus-visible:ring-*` draws nothing
 * there, and a frame drawn as a border colour is flattened to one system
 * colour. Every element the rule above strips (and a divider) then gets an
 * outline in the system's `Highlight` colour on keyboard focus instead: header
 * controls, tabs, dividers, pane roots, and a button or link a pane draws
 * inside the root. The outline is drawn inside the element (a negative
 * offset), so a rail or tab strip that clips its overflow does not hide it.
 * It lists the same elements as the rule above, so its `:is()` weighs the same
 * (its heaviest argument, `article[data-leaf-id]`), and comes later, so it wins.
 *
 * SDK-controlled: emitted only when `chromeFocusOutline` resolves to
 * `"suppress"` (the default); a consumer can opt out with `"native"` to keep
 * the browser focus ring. Scoped to `.hpt-root` so app chrome is never touched.
 */
const TILING_CHROME_FOCUS_STYLE_HREF: string = "hypr-tiling-chrome-focus";
const TILING_CHROME_FOCUS_CSS: string = `
.hpt-root :is(button, [role="tab"], a, summary, article[data-leaf-id], [data-leaf-id]):focus,
.hpt-root :is(button, [role="tab"], a, summary, article[data-leaf-id], [data-leaf-id]):focus-visible {
  outline: none;
}
.hpt-root :is(button, [role="tab"], a, summary, article[data-leaf-id], [data-leaf-id]) {
  -webkit-tap-highlight-color: transparent;
}
@media (forced-colors: active) {
  .hpt-root :is(button, [role="tab"], [role="separator"], a, summary, article[data-leaf-id], [data-leaf-id]):focus-visible {
    outline: 2px solid Highlight;
    outline-offset: -2px;
  }
}
`;

/**
 * Structural layout CSS shipped BY THE SDK (not via Tailwind purge), wrapped
 * in `@layer base` and scoped to `.hpt-root`. Every layout, sizing, clipping,
 * stacking, pointer-event, and UA button reset the renderer itself depends on
 * lives here so `@n-uf/hypr-tiling` lays out with exact geometry even when a
 * host does not scan this package with Tailwind.
 *
 * Why `@layer base`:
 * - Without Tailwind (no `@layer` in host CSS), `@layer base` applies at full
 *   strength.
 * - With Tailwind v3 (unlayered utilities) or Tailwind v4
 *   (`@layer theme, base, components, utilities`), consumer utilities and
 *   `theme.*` classes always override `@layer base`.
 *
 * Never sets visual/theme-varying values (colors, borders, radii, shadows,
 * fonts, theme padding) and never applies a wildcard `*` reset to user pane
 * content.
 */
const TILING_CHROME_STRUCTURE_STYLE_HREF: string = "hypr-tiling-chrome-structure";
const TILING_CHROME_STRUCTURE_CSS: string = `@layer base {
  .hpt-root {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    max-height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
  .hpt-root.select-none {
    user-select: none;
    -webkit-user-select: none;
  }
  .hpt-root.cursor-none {
    cursor: none;
  }
  .hpt-root [data-hpt-bar-slot] {
    box-sizing: border-box;
    flex-shrink: 0;
    min-width: 0;
  }
  .hpt-root [data-hpt-top-bar] {
    box-sizing: border-box;
    display: flex;
    flex-shrink: 0;
    align-items: center;
    min-width: 0;
  }
  .hpt-root [data-hpt-top-bar-title],
  .hpt-root [data-hpt-top-bar-group],
  .hpt-root [data-hpt-top-bar-toggle] {
    box-sizing: border-box;
    display: flex;
    flex-shrink: 0;
    align-items: center;
  }
  .hpt-root [data-hpt-top-bar] button {
    appearance: none;
    box-sizing: border-box;
    border-width: 0;
    border-style: solid;
    margin: 0;
    padding: 0;
    font: inherit;
    color: inherit;
    background: transparent;
    cursor: pointer;
  }
  .hpt-root [data-hpt-viewport] {
    box-sizing: border-box;
    position: relative;
    isolation: isolate;
    flex: 1 1 0%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
  .hpt-root [data-hpt-split] {
    box-sizing: border-box;
    position: relative;
    display: flex;
    width: 100%;
    height: 100%;
    max-height: 100%;
    min-width: 0;
    min-height: 0;
  }
  .hpt-root [data-hpt-split="horizontal"] {
    flex-direction: row;
  }
  .hpt-root [data-hpt-split="vertical"] {
    flex-direction: column;
  }
  .hpt-root [data-hpt-split-branch] {
    box-sizing: border-box;
    display: flex;
    min-width: 0;
    min-height: 0;
  }
  .hpt-root [data-hpt-master] {
    box-sizing: border-box;
    position: relative;
    width: 100%;
    height: 100%;
    max-height: 100%;
    min-width: 0;
    min-height: 0;
  }
  .hpt-root [data-hpt-master-slot] {
    box-sizing: border-box;
    position: absolute;
  }
  .hpt-root [data-hpt-leaf] {
    box-sizing: border-box;
    position: relative;
    width: 100%;
    height: 100%;
    max-height: 100%;
    min-width: 0;
    min-height: 0;
  }
  .hpt-root [data-drag-held-slot-leaf],
  .hpt-root [data-drag-held-slot] {
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    max-height: 100%;
    min-width: 0;
    min-height: 0;
  }
  .hpt-root .hpt-group {
    box-sizing: border-box;
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    max-height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
  .hpt-root .hpt-group-active {
    box-sizing: border-box;
    position: relative;
    flex: 1 1 0%;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
  .hpt-root .hpt-motion-overflow {
    overflow: hidden;
  }
  .hpt-root [data-hpt-overflow="visible"] {
    overflow: visible;
  }
  .hpt-root .hpt-tab-strip {
    box-sizing: border-box;
    display: flex;
    flex-shrink: 0;
    align-items: center;
    overflow: hidden;
  }
  .hpt-root .hpt-tab-strip-nest-tick {
    flex-shrink: 0;
  }
  .hpt-root .hpt-group-tab {
    appearance: none;
    box-sizing: border-box;
    border-width: 0;
    border-style: solid;
    margin: 0;
    padding: 0;
    font: inherit;
    display: flex;
    min-width: 0;
    align-items: center;
    overflow: hidden;
    cursor: pointer;
  }
  .hpt-root .hpt-group-tab-label {
    min-width: 0;
    overflow: hidden;
    text-align: left;
  }
  .hpt-root .hpt-tab-strip-trailing {
    margin-left: auto;
    display: flex;
    flex-shrink: 0;
    align-items: center;
  }
  .hpt-root .hpt-group-tab-eject,
  .hpt-root .hpt-group-tab-ungroup {
    appearance: none;
    box-sizing: border-box;
    border-width: 0;
    border-style: solid;
    background: transparent;
    margin: 0;
    font: inherit;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    padding-top: 0;
    padding-bottom: 0;
    padding-left: 0.375rem;
    padding-right: 0.375rem;
    cursor: pointer;
  }
  .hpt-root [data-hpt-fold-rail] {
    box-sizing: border-box;
    position: relative;
    flex-shrink: 0;
    overflow: hidden;
  }
  .hpt-root [data-hpt-fold-rail][data-hpt-fold-rail-scroll] {
    overscroll-behavior: contain;
  }
  .hpt-root [data-hpt-fold-rail][data-hpt-fold-rail-scroll]:is([data-hpt-spine-edge="left"], [data-hpt-spine-edge="right"]) {
    overflow-y: auto;
    overflow-x: hidden;
  }
  .hpt-root [data-hpt-fold-rail][data-hpt-fold-rail-scroll]:is([data-hpt-spine-edge="top"], [data-hpt-spine-edge="bottom"]) {
    overflow-x: auto;
    overflow-y: hidden;
  }
  .hpt-root [data-hpt-fold-spine] {
    appearance: none;
    box-sizing: border-box;
    border-width: 0;
    border-style: solid;
    margin: 0;
    padding: 0;
    font: inherit;
    color: inherit;
    background: transparent;
    position: absolute;
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    cursor: pointer;
  }
  .hpt-root [data-hpt-fold-spine]:disabled {
    cursor: default;
  }
  .hpt-root [data-hpt-fold-spine] > span {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hpt-root [data-hpt-divider] {
    box-sizing: border-box;
    flex-shrink: 0;
    background-clip: content-box;
  }
  .hpt-root [data-hpt-divider="col"] {
    height: 100%;
  }
  .hpt-root [data-hpt-divider="row"] {
    width: 100%;
  }
  .hpt-root [data-static-gap-spacer] {
    box-sizing: border-box;
    flex-shrink: 0;
    background-color: transparent;
  }
  .hpt-root article[data-leaf-id] {
    box-sizing: border-box;
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
  .hpt-root [data-hpt-tile-header] {
    box-sizing: border-box;
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: space-between;
    min-width: 0;
  }
  .hpt-root [data-hpt-tile-title] {
    min-width: 0;
    text-align: left;
  }
  .hpt-root [data-hpt-tile-title="capped"] {
    max-width: 40%;
    flex-shrink: 0;
  }
  .hpt-root [data-hpt-tile-title] > div {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hpt-root [data-hpt-tile-titlebar-content] {
    box-sizing: border-box;
    min-width: 0;
    flex: 1 1 0%;
    overflow: hidden;
  }
  .hpt-root [data-hpt-tile-controls] {
    box-sizing: border-box;
    margin-left: auto;
    display: flex;
    flex-shrink: 0;
    align-items: center;
  }
  .hpt-root [data-hpt-tile-control-group] {
    box-sizing: border-box;
    display: flex;
    flex-shrink: 0;
    align-items: center;
  }
  .hpt-root [data-hpt-tile-controls] > span {
    box-sizing: border-box;
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
  }
  .hpt-root [data-hpt-tile-controls] button {
    appearance: none;
    box-sizing: border-box;
    border-width: 0;
    border-style: solid;
    margin: 0;
    padding: 0;
    font: inherit;
    color: inherit;
    background: transparent;
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }
  .hpt-root [data-hpt-tile-controls] button[aria-disabled="true"] {
    cursor: not-allowed;
  }
  .hpt-root [data-hpt-tile-body] {
    box-sizing: border-box;
    min-height: 0;
    flex: 1 1 0%;
    overflow-y: auto;
    overflow-x: hidden;
  }
  .hpt-root [data-hpt-drop-indicator],
  .hpt-root [data-hpt-swap-wash] {
    box-sizing: border-box;
    pointer-events: none;
    position: absolute;
  }
  .hpt-root [data-hpt-lifted] {
    box-sizing: border-box;
    pointer-events: none;
    position: fixed;
    display: flex;
  }
  .hpt-root [data-hpt-lifted] > [data-hpt-lifted-inner] {
    box-sizing: border-box;
    display: flex;
    width: 100%;
    height: 100%;
  }
  .hpt-root [data-hpt-hit-zone-overlay],
  .hpt-root [data-hpt-drop-intent-overlay],
  .hpt-root [data-hpt-leaf-affordance],
  .hpt-root [data-hpt-projected-overlays] {
    box-sizing: border-box;
    pointer-events: none;
    position: absolute;
    inset: 0;
  }
  .hpt-root [data-hpt-hit-zone-overlay] {
    z-index: 9;
  }
  .hpt-root [data-hpt-drop-intent-overlay] {
    z-index: 10;
  }
  .hpt-root [data-hpt-leaf-affordance] {
    z-index: 60;
  }
  .hpt-root [data-hpt-leaf-affordance] > div {
    box-sizing: border-box;
    position: absolute;
    inset: 0;
  }
  .hpt-root [data-hpt-hit-zone-frame],
  .hpt-root [data-hpt-drop-intent-frame] {
    box-sizing: border-box;
    position: relative;
    width: 100%;
    height: 100%;
  }
  .hpt-root [data-hpt-hit-zone-frame] {
    overflow: hidden;
  }
  .hpt-root [data-hpt-projected-landing] {
    box-sizing: border-box;
    position: absolute;
  }
  .hpt-root [data-hpt-pane-switcher] {
    box-sizing: border-box;
    pointer-events: none;
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .hpt-root [data-hpt-pane-switcher-card] {
    box-sizing: border-box;
    pointer-events: auto;
    max-width: 90%;
  }
  .hpt-root [data-hpt-pane-switcher-list] {
    box-sizing: border-box;
    display: flex;
    flex-wrap: wrap;
    align-items: stretch;
    justify-content: center;
  }
  .hpt-root [data-hpt-pane-switcher-list] button {
    appearance: none;
    box-sizing: border-box;
    border-width: 0;
    border-style: solid;
    margin: 0;
    padding: 0;
    font: inherit;
    color: inherit;
    background: transparent;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    text-align: left;
    cursor: pointer;
  }
  .hpt-root [data-hpt-workspace-transition]:not([data-hpt-workspace-transition-geometry="page"]) {
    box-sizing: border-box;
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
  }
  .hpt-root [data-hpt-workspace-transition-layer] {
    box-sizing: border-box;
    pointer-events: none;
    position: absolute;
    inset: 0;
    overflow: hidden;
  }
}
`;

function TilingChromeStyles({
  focusOutline,
}: {
  focusOutline: TilingChromeFocusOutline;
}): React.ReactElement {
  return (
    <>
      <style href={TILING_CHROME_STRUCTURE_STYLE_HREF} precedence="default">
        {TILING_CHROME_STRUCTURE_CSS}
      </style>
      <style href={TILING_CHROME_CURSOR_STYLE_HREF} precedence="default">
        {TILING_CHROME_CURSOR_CSS}
      </style>
      {focusOutline === "suppress" ? (
        <style href={TILING_CHROME_FOCUS_STYLE_HREF} precedence="default">
          {TILING_CHROME_FOCUS_CSS}
        </style>
      ) : null}
    </>
  );
}

/**
 * macOS Cmd+Tab-style centered switcher overlay. Lists every pane as a small
 * card (number + title) and highlights the currently-selected pane. Driven by
 * the held-modifier cycle flow; clicking a card commits that selection
 * immediately. Keyboard-first, but pointer-interactive for parity with the OS
 * switcher.
 */
function PaneSwitcherOverlay({
  tabs,
  selectedLeafId,
  onSelect,
}: {
  tabs: ReadonlyArray<PaneTabDescriptor>;
  selectedLeafId: string;
  onSelect: (leafId: string) => void;
}): React.ReactElement {
  const theme: TilingTheme = useTilingTheme();
  return (
    <div
      data-hpt-pane-switcher=""
      className="pointer-events-none absolute inset-0 flex items-center justify-center"
      style={{ zIndex: PANE_SWITCHER_OVERLAY_Z_INDEX }}
      role="dialog"
      aria-label="pane switcher"
    >
      <div data-hpt-pane-switcher-card="" className={theme.topBar.switcherCard}>
        <div className="mb-2 text-center font-mono text-[9px] uppercase tracking-[0.22em] text-slate-400">
          switch pane — hold modifier, release to commit, esc to cancel
        </div>
        <div data-hpt-pane-switcher-list="" className="flex flex-wrap items-stretch justify-center gap-2">
          {tabs.map(
            (tab: PaneTabDescriptor, tabIndex: number): React.ReactElement => {
              const isSelected: boolean = tab.leafId === selectedLeafId;
              return (
                <button
                  key={`pane-switcher-${tab.leafId}`}
                  type="button"
                  aria-current={isSelected}
                  title={`select pane ${tab.leafId} (Alt+${tabIndex + 1})`}
                  onClick={(): void => onSelect(tab.leafId)}
                  className={cn(
                    "flex w-28 flex-col items-start gap-1 rounded-lg border px-2.5 py-2 text-left outline-none transition-colors",
                    isSelected
                      ? theme.resolveTabActive(tab.accent)
                      : theme.topBar.switcherCardInactive,
                  )}
                >
                  <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.16em] opacity-70">
                    {tabIndex + 1}
                  </span>
                  <span className="w-full truncate font-mono text-[11px] uppercase tracking-[0.1em]">
                    {tab.title}
                  </span>
                </button>
              );
            },
          )}
        </div>
      </div>
    </div>
  );
}

/** Edge-bar position class for the pending move-mode insert placement. */
function moveEdgeBarClassName(placement: TilingMovePlacement): string {
  if (placement === "left") {
    return "left-0 top-0 h-full w-1.5";
  }
  if (placement === "right") {
    return "right-0 top-0 h-full w-1.5";
  }
  if (placement === "top") {
    return "left-0 top-0 h-1.5 w-full";
  }
  return "bottom-0 left-0 h-1.5 w-full";
}

/**
 * Minimal Tailwind affordance for keyboard MOVE MODE (the accessible drag
 * analog). The source pane gets an amber ring + a "moving" instruction badge;
 * the pending destination gets a cyan ring, an edge bar on the side the source
 * will land on, and an "insert <edge>" label. Pointer-inert (keyboard-driven).
 */
function MovePaneAffordance({
  isMoveSource,
  moveTargetPlacement,
}: {
  isMoveSource: boolean;
  moveTargetPlacement: TilingMovePlacement | null;
}): React.ReactElement {
  return (
    <div
      className="pointer-events-none absolute inset-0 z-[60] rounded-xl"
      aria-hidden
      data-hpt-leaf-affordance=""
    >
      {isMoveSource ? (
        <div className="absolute inset-0 rounded-xl ring-2 ring-amber-300/80">
          <span className="absolute left-1/2 top-2 -translate-x-1/2 whitespace-nowrap rounded-full border border-amber-300/70 bg-slate-950/85 px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.16em] text-amber-200">
            moving · arrows aim · enter commit · esc cancel
          </span>
        </div>
      ) : null}
      {moveTargetPlacement != null ? (
        <div className="absolute inset-0 rounded-xl ring-2 ring-cyan-300/80">
          <div
            className={cn(
              "absolute rounded bg-cyan-300/80",
              moveEdgeBarClassName(moveTargetPlacement),
            )}
          />
          <span className="absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-cyan-300/70 bg-slate-950/85 px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.16em] text-cyan-200">
            insert {moveTargetPlacement}
          </span>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The dynamic tiling renderer: a controlled React component that projects a
 * {@link TilingLayoutNode} tree to pixels and drives drag/drop, resize, group,
 * maximize, and keyboard interaction. The library's single entry component.
 *
 * @remarks
 * `TilingRenderer` is CONTROLLED: hold the layout tree in state and apply every
 * edit it reports via `onLayoutChange`. Supply the tiles it references through
 * `tiles`, geometry through `config`, and tune behavior through the single
 * `interaction` prop ({@link TilingInteractionCapabilities}). It forwards a
 * {@link TilingCommandHandle} via `ref` so you can dispatch commands
 * imperatively. All state (focus, maximize, theme, accent) can be left
 * uncontrolled or lifted via the matching `on*Change` callback.
 *
 * The renderer emits real semantic DOM (not canvas), so tiled content stays
 * crawlable and prerenderable.
 *
 * @example
 * ```tsx
 * import { TilingRenderer, DEFAULT_TILING_LAYOUT_CONFIG } from "@n-uf/hypr-tiling";
 * import type { TilingLayoutNode, TilingTile } from "@n-uf/hypr-tiling";
 * import { useState } from "react";
 *
 * const tiles: TilingTile[] = [
 *   { id: "a", title: "editor", content: <Editor /> },
 *   { id: "b", title: "preview", content: <Preview /> },
 * ];
 * const initial: TilingLayoutNode = {
 *   kind: "split", id: "root", axis: "horizontal", ratio: 0.5,
 *   first: { kind: "leaf", id: "l", tileId: "a" },
 *   second: { kind: "leaf", id: "r", tileId: "b" },
 * };
 *
 * export function Workspace() {
 *   const [layout, setLayout] = useState(initial);
 *   return (
 *     <TilingRenderer
 *       layout={layout}
 *       tiles={tiles}
 *       config={DEFAULT_TILING_LAYOUT_CONFIG}
 *       onLayoutChange={setLayout}
 *     />
 *   );
 * }
 * ```
 *
 * @see {@link TilingRendererProps}
 * @see {@link TilingInteractionCapabilities}
 * @see {@link TilingCommandHandle}
 */
/** How a workspace command reached the inner router (imperative, keymap, or a swipe gesture). */
type TilingWorkspaceCommandDispatchVia = "key" | "command" | "swipe";
/** How a workspace step reached the wrapper: a command, or a drop on a workspace tab (a release or a spring load). */
type TilingWorkspaceStepVia = TilingWorkspaceCommandDispatchVia | "tab-drop" | "spring-load";
/** The panes a drop moved into another workspace, reported once each through `onMoveLeaf`. */
interface TilingWorkspaceMovedLeaves {
  readonly leafIds: ReadonlyArray<string>;
  readonly to: string;
}

/**
 * Internal bridge the set-mode wrapper uses so workspace commands share the
 * same `dispatchCommand` path as the keyboard layer and the public handle,
 * and so the swipe driver can attach to the inner renderer's root and yield
 * to a pane drag. Not part of the public renderer prop surface.
 */
interface TilingWorkspaceCommandBridge {
  /** `true` only when the wrapper mounted this inner renderer in set mode. */
  workspaceCommandsEnabled?: boolean;
  /** Receives the `hpt-root` element (the swipe ports' host) on mount / unmount. */
  onRootElementChange?: (element: HTMLDivElement | null) => void;
  /** Mirrors "the drag FSM is not idle" so a swipe never arms under a drag. */
  onDragGestureActiveChange?: (active: boolean) => void;
  /** When a trackpad's swipe last changed workspace (the window's clock): its momentum turns no fold in the new one. */
  workspaceWheeledAt?: { readonly current: number | null };
  /** Inline style merged onto the root (`overscroll-behavior-x` / `touch-action` for swipe). */
  rootStyle?: React.CSSProperties;
  /** The workspace half of the command state (the set, its seed, follow), read when the router asks. */
  readWorkspaceCommandState?: () => TilingWorkspaceCommandState | null;
  /**
   * The requested state of the outermost renderer (the set-mode wrapper owns it): what this handler has asked the
   * host for. Absent: the renderer owns one itself. Kept across the inner renderer's remount.
   */
  requestedState?: TilingRequestedState;
  /** Apply a workspace step the router returned, against the wrapper's set. */
  onWorkspaceStep?: (step: TilingWorkspaceStep, via: TilingWorkspaceCommandDispatchVia) => void;
  /**
   * The fit slot of the outermost renderer (the set-mode wrapper owns it): the fit and the reset waiting to run.
   * Absent: the renderer owns one itself. Kept across the inner renderer's remount.
   */
  fitSlot?: TilingFitSlot;
  /** Set mode: the workspace reset waiting for a fit in the same handler, held by the wrapper (it owns the set). */
  heldWorkspaceReset?: TilingHeldWorkspaceReset;
  /**
   * The command handle's notice of the outermost renderer (the set-mode wrapper owns it): this renderer asks it
   * after a commit that changed a router input, and the notice tells the handle's listeners once for the commit.
   * Absent: the renderer owns one itself.
   */
  commandNotice?: TilingCommandNotice;
  /**
   * The frame loop of the outermost renderer (the set-mode wrapper owns it): every frame and timer of both runs on
   * it. Absent: the renderer owns one itself.
   */
  frameLoop?: TilingFrameLoop;
  /**
   * H6 — coverage override. The tile ids this tree is expected to seat; the
   * inner renderer heals / refuses commits against THESE instead of
   * `expectedTileIdsFromHostTiles(tiles)`. The set-mode wrapper passes the
   * active tree's own seated tiles so a tile seated only in an inactive
   * workspace (or a pool tile no workspace seats) is never pulled into the
   * active tree. Undefined → single-layout semantics (the whole `tiles` map).
   */
  expectedTileIds?: ReadonlyArray<string>;
  /** H6 — seat context every pane render prop carries (`workspaceId` = active id). */
  workspaceId?: string;
  /** H6 — per-tile seat counts across the set; a tile absent here is seated once. */
  tileSeatCounts?: ReadonlyMap<string, number>;
  /**
   * H6 — `inactiveWorkspaces: "keep-mounted"`: pool tiles seated only in
   * inactive workspaces, with the workspace each pane reports. The stable
   * pane pool keeps their last-rendered pane instance mounted (hidden).
   */
  retainedPanes?: ReadonlyArray<TilingRetainedPane>;
  /**
   * N2 — workspace switch transition. When present the viewport mounts a
   * `WorkspaceTransitionStage` around the tree; the wrapper drives
   * `begin` / `scrub` / `finish` through `stageRef`.
   */
  workspaceTransition?: TilingWorkspaceTransitionBridge;
  /**
   * N3 — spring-loaded tab drop. Present only while
   * `interaction.workspaces.springLoad` is on; the inner renderer then
   * reports its drag identity and publishes the imperative rearm channel.
   */
  springLoad?: TilingSpringLoadBridge;
  /**
   * Set mode: present only in a render that draws a workspace other than the
   * one the wrapper last committed (a new object each such render). Opens the
   * unpainted window of the fold flip and the pop-in (`./unpainted-arrival`), and the arrival rule of the
   * stale-value effect: an inherited value is replaced by what the workspace
   * remembers.
   */
  workspaceArrival?: TilingWorkspaceArrival;
  /**
   * Set mode: the stale focus and maximize a command already reported for the set this render draws. The stale-value
   * effect records them as reported, so a host that ignored those reports gets no second one.
   */
  staleReported?: TilingStaleReported;
  /**
   * Set mode: after each commit, what this workspace now draws (the focused
   * pane if on screen, else `null`; the maximized pane or `null`). The
   * wrapper's memory: what a workspace last drew is what it comes back with.
   * While a held pane's drag lifts the maximize, the lifted pane (a lift is
   * never remembered).
   */
  onWorkspaceDrawn?: (workspaceId: string, focus: string | null, maximize: string | null) => void;
  /**
   * Set mode: the lift of the workspace on screen, mirrored after each commit,
   * for the wrapper's workspace step (a workspace the drag leaves comes back
   * with the maximize the lift took).
   */
  liftRecordRef?: React.RefObject<TilingLiftRecord | null>;
}

/** The holder of a renderer's one fit slot (`engine/fit-step`): written by commands and commits, never by a render. */
interface TilingFitSlot {
  readonly read: () => FitSlotState;
  readonly write: (next: FitSlotState) => void;
}

function createTilingFitSlot(workspaceId: string): TilingFitSlot {
  let state: FitSlotState = createFitSlotState(workspaceId);
  return {
    read: (): FitSlotState => state,
    write: (next: FitSlotState): void => {
      state = next;
    },
  };
}

/** A workspace reset the wrapper holds until the fit slot runs, so a reset and a fit reach the host as one set. */
interface TilingHeldWorkspaceReset {
  /**
   * Hold the step `command` made. Returns the active layout it proposes, or `null` where there is nothing to hold it
   * for (it switches workspace, or leaves the active one empty): the caller then applies the step at once.
   */
  readonly hold: (command: TilingCommand, step: TilingWorkspaceStep) => TilingLayoutNode | null;
  /** The active layout the held reset proposes against the set as it is now; `null` when it no longer changes anything. */
  readonly due: () => TilingLayoutNode | null;
  /** Report the held reset, with `layout` as its active layout. */
  readonly report: (layout: TilingLayoutNode) => void;
}

/**
 * How long a fit waits for the host's answer to the layout last reported (ms). A host that answers late still gets
 * the fit of its new layout; one that refuses the report (its layout never changes) gets the fit after this time.
 */
const FIT_HOST_ANSWER_MS: number = 1_000;

/** A host that puts back the layout from before a reset within this time (ms) did so by mistake, not by an undo. */
const RESET_OVERWRITE_MS: number = 150;

/**
 * The stale reports a set-mode command made in a workspace: the focus it held and the pane reported in its place, and
 * the maximize it held (reported as restored).
 */
interface TilingStaleReported {
  readonly workspaceId: string;
  readonly focus?: { readonly held: string; readonly replacement: string };
  readonly maximize?: string;
}

/**
 * The drag FSM narrowed to what the set-mode wrapper's dwell FSM keys on:
 * phase plus the pointer / source identity of the live gesture. Reported
 * only when one of these fields changes — never per pointer-move frame.
 */
interface TilingDragIdentity {
  readonly phase: DragMachineState["phase"];
  readonly pointerId: number | null;
  readonly pointerType: DragPointerType | null;
  readonly sourceLeafId: string | null;
  /** What the gesture moves: the one pane, or the whole tab group of `sourceLeafId`. */
  readonly subject: DragSubject;
}

/**
 * The switch transition's stage around the tree, wired from the set-mode wrapper's bridge. The bridge is taken apart
 * here, so its handle ref passes on as a ref and its other fields as plain values.
 */
function TransitionStageOf({
  bridge: { stageRef, mode, onSettled, cues, endLabels, onProgress },
  viewportRef,
  children,
}: {
  readonly bridge: TilingWorkspaceTransitionBridge;
  readonly viewportRef: React.RefObject<HTMLElement | null>;
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <WorkspaceTransitionStageView
      geometry="box"
      ref={stageRef}
      viewportRef={viewportRef}
      mode={mode}
      onSettled={onSettled}
      cues={cues}
      endLabels={endLabels}
      onProgress={onProgress}
    >
      {children}
    </WorkspaceTransitionStageView>
  );
}

const IDLE_DRAG_IDENTITY: TilingDragIdentity = {
  phase: "idle",
  pointerId: null,
  pointerType: null,
  sourceLeafId: null,
  subject: "pane",
};

function dragIdentityOf(state: DragMachineState): TilingDragIdentity {
  if (state.phase === "armed" || state.phase === "dragging") {
    return {
      phase: state.phase,
      pointerId: state.pointerId,
      pointerType: state.pointerType,
      sourceLeafId: state.sourceLeafId,
      subject: state.subject ?? "pane",
    };
  }
  return state.phase === "idle"
    ? IDLE_DRAG_IDENTITY
    : {
        phase: state.phase,
        pointerId: null,
        pointerType: null,
        sourceLeafId: state.sourceLeafId,
        subject: state.subject ?? "pane",
      };
}

/**
 * What the wrapper asks the inner renderer to do when the dwell fires
 * (`engine/workspace-spring-load.ts` wiring contract, steps 3c–4): end the
 * live drag as a claimed external commit now, and once the destination
 * tree renders with `leafId` in it, `REARM` the drag on that seat under the
 * still-held pointer.
 */
interface TilingSpringLoadRearmRequest {
  /** The pointer that is still held (the claimed drag's pointer). */
  readonly pointerId: number;
  readonly pointerType: DragPointerType;
  /** The moved leaf — the source of the re-armed drag. */
  readonly leafId: string;
  /**
   * The id of the tab group that moved whole (re-armed as a group drag while
   * it is still that group), or `null` for one pane.
   */
  readonly groupId: string | null;
  /** The destination workspace whose tree must render before the rearm. */
  readonly workspaceId: string;
  /** The workspace the drag started in (still active until the host applies the switch). */
  readonly fromWorkspaceId: string;
  /** The last window-client point the input layer saw — the re-armed drag's first sample. */
  readonly client: DragMachinePoint;
  /** The destination's maximize the carry lifted (`null`: none). Drawn lifted from the destination's first frame. */
  readonly liftedMaximize: string | null;
  /** The panes the carry moved into the destination (a group's members, or the one pane). */
  readonly carriedLeafIds: ReadonlyArray<string>;
}

/** The imperative rearm channel the inner renderer publishes for the wrapper. */
interface TilingSpringLoadChannel {
  /** The last window-client point the live drag's input layer processed (`null` before any). */
  readonly lastClientPoint: () => DragMachinePoint | null;
  /**
   * Step 3c: dispatch `POINTER_UP { claimed: true }` for the live drag and
   * queue the rearm. Pointer capture is kept while the rearm is pending.
   * Returns `false` (nothing dispatched) when no drag on `pointerId` is live.
   */
  readonly commitAndQueueRearm: (request: TilingSpringLoadRearmRequest) => boolean;
}

/**
 * Internal spring-load bridge (N3): the wrapper hands the inner renderer a
 * callback for drag-identity changes and a ref the inner renderer fills
 * with its rearm channel. Not on the public renderer prop surface.
 */
interface TilingSpringLoadBridge {
  /** Inner → wrapper: the drag FSM's identity changed (phase / pointer / source leaf). */
  readonly onDragIdentityChange: (identity: TilingDragIdentity) => void;
  /** Inner → wrapper: the rearm channel, populated on every render of the inner renderer. */
  readonly channelRef: React.RefObject<TilingSpringLoadChannel | null>;
}

/** A tile the stable pane pool keeps mounted while its workspace is inactive. */
export interface TilingRetainedPane {
  readonly tileId: string;
  readonly workspaceId: string;
}

type TilingSingleLayoutRendererProps = TilingRendererProps &
  TilingRendererObservabilityProps &
  TilingWorkspaceCommandBridge;

const TilingRendererComponent = React.forwardRef<
  TilingCommandHandle,
  TilingSingleLayoutRendererProps
>(function TilingRenderer(
  {
    layout,
    tiles,
    config,
    assumedSize,
    onLayoutChange,
    className,
    interaction,
    renderPaneTabLabel,
    renderGroupTabLabel,
    renderTile,
    paneIdentity = "auto",
    focusedLeafId,
    onFocusedLeafChange,
    onTileAccentChange,
    themeId,
    theme: themeProp,
    onThemeChange,
    maximizedLeafId,
    onMaximizedLeafChange,
    onPaneCollapsedChange,
    onPaneShort,
    paneShortLabel,
    statusContainer,
    fitToContent,
    defaultLayout,
    onDragActiveChange,
    onProjectedOverlayCountChange,
    showDropPreviewOverlays = true,
    observabilityColors = TILING_OBSERVABILITY_COLOR_DEFAULTS,
    observabilityColorEnables = TILING_OBSERVABILITY_COLOR_ENABLE_DEFAULTS,
    projectedOverlayBackgroundAlpha = 0.9,
    dragAnimationEnabled = true,
    dragPreview = "snap",
    dragPreviewMakesRoom = false,
    heldLook = "auto",
    survivorReflowSpeedPercent = DEFAULT_DRAG_ANIMATION_SPEED_PERCENT,
    chromeFocusOutline = "suppress",
    showDropBorderHints = true,
    showDropIntentTranslucentBg = true,
    showDropIntentDebug = false,
    showPaneHitZones = false,
    paneHitZonesAlpha = 0.2,
    paneHitZoneSourceLeafId = null,
    onDropIntentChange,
    onLiveHitLogChange,
    overlayPortalContainer,
    externalDragHover: externalDragHoverProp = null,
    onExternalDrop,
    resolveExternalDragHover,
    onExternalDragHoverChange,
    workspaceCommandsEnabled = false,
    readWorkspaceCommandState,
    requestedState: requestedStateProp,
    onWorkspaceStep,
    fitSlot: fitSlotProp,
    heldWorkspaceReset,
    commandNotice: commandNoticeProp,
    frameLoop: frameLoopProp,
    onRootElementChange,
    onDragGestureActiveChange,
    workspaceWheeledAt,
    rootStyle,
    expectedTileIds: expectedTileIdsProp,
    workspaceId: paneWorkspaceId = TILING_MAIN_WORKSPACE_ID,
    tileSeatCounts,
    retainedPanes,
    workspaceTransition,
    springLoad,
    workspaceArrival,
    staleReported,
    onWorkspaceDrawn,
    liftRecordRef,
  }: TilingSingleLayoutRendererProps,
  ref: React.ForwardedRef<TilingCommandHandle>,
): React.ReactElement {
  const frameLoop: TilingFrameLoop = useRendererFrameLoop(frameLoopProp);
  // A fold that turns, or a pane that appears, after a workspace arrival and
  // before its first painted frame does not slide or pop in
  // (`./unpainted-arrival`). The panes' glides keep the same rule in the leaf
  // motion.
  const [unpaintedArrival] = React.useState<UnpaintedArrival>(
    (): UnpaintedArrival => createUnpaintedArrival(frameLoop),
  );
  const seenArrivalRef = React.useRef<TilingWorkspaceArrival | undefined>(undefined);
  React.useEffect((): (() => void) => {
    return (): void => {
      unpaintedArrival.dispose();
      // The arrival is no longer seen: where the effects run again (StrictMode's
      // second run on mount, a renderer shown again) the arrival commit's
      // effect opens the window again. The focus and maximize report keeps its
      // own record, so it still reports once per arrival.
      seenArrivalRef.current = undefined;
    };
  }, [unpaintedArrival]);
  // Refs for the layout-edit choke point — declared before any handler so
  // idle settle / resize rAF / sync reducers all share one emit path
  // (collapse events included).
  // The requested state: the layout, focus and maximize this handler has
  // reported and the host has not answered yet. Commands and the three report
  // points (`commitLayoutChange`, `setFocusedLeaf`, `setMaximizedLeaf`) read
  // it, so commands in one handler build on each other. The outermost
  // renderer owns it (the set-mode wrapper passes its own down). It is
  // cleared at the end of the synchronous run, and at every commit in an
  // insertion effect, before any layout effect reads it (the command-state
  // notification, a `canRun` from a listener): after a commit the props win.
  const [ownRequestedState] = React.useState<TilingRequestedState>(
    (): TilingRequestedState => createTilingRequestedState(),
  );
  const requested: TilingRequestedState = requestedStateProp ?? ownRequestedState;
  // The command handle's notice: told once for each commit (`engine/command-notice`). The set-mode wrapper owns
  // it and passes its own down; a single layout owns one itself.
  const [ownCommandNotice] = React.useState<TilingCommandNotice>(
    (): TilingCommandNotice => createCommandNotice(),
  );
  const commandNotice: TilingCommandNotice = commandNoticeProp ?? ownCommandNotice;
  React.useInsertionEffect((): void => {
    requested.clear(); // the renderer's commit clears what was requested
    commandNotice.begin(false); // and opens the commit's one notification
  });
  // The layout as committed. A reader that decides a layout change reads the
  // layout this handler asked for, else this (`readLayout`); a timer or a
  // later event reads the commit, so a layout the host ignored is never
  // built on, nor sent again.
  const committedLayoutRef = useLatestRef<TilingLayoutNode>(layout);
  const readLayout = React.useCallback(
    (): TilingLayoutNode => requested.patch().layout ?? committedLayoutRef.current,
    [committedLayoutRef, requested],
  );
  // The fit and the reset waiting to run (`engine/fit-step`): filled by a command, emptied by `flushFit`.
  const [ownFitSlot] = React.useState<TilingFitSlot>((): TilingFitSlot => createTilingFitSlot(paneWorkspaceId));
  const fitSlot: TilingFitSlot = fitSlotProp ?? ownFitSlot;
  const onLayoutChangeRef = useLatestRef(onLayoutChange);
  const onPaneCollapsedChangeRef = useLatestRef(onPaneCollapsedChange);
  const onPaneShortRef = useLatestRef(onPaneShort);
  const paneShortLabelRef = useLatestRef(paneShortLabel);
  const paneShortTilesRef = useLatestRef(tiles);
  // The words for a pane that came up short (`onPaneShort`), shown by that
  // pane in the one status element, until the next action or
  // `TILING_PANE_SHORT_MESSAGE_MS`.
  const [paneShortNote, setPaneShortNote] = React.useState<PaneShortNote | null>(null);
  const paneShortReportsRef = React.useRef<number>(0);
  // Once per request: `onPaneShort` for each report, then the words of those
  // the label gives words for (one request may report two panes: the divider).
  const reportPaneShort = React.useCallback(
    (events: ReadonlyArray<TilingPaneShortEvent>): void => {
      if (events.length === 0) {
        return;
      }
      const words: string[] = [];
      let tile: string | null = null;
      for (const event of events) {
        onPaneShortRef.current?.(event);
        // The words are about the pane that is short, and sit on it: not the pane acted on (a drop's dragged pane).
        const pane: string = event.short.pane;
        // A blank title is no title: the label is told `null`, as the default words say "this pane".
        const named: string | undefined = resolveTile(paneShortTilesRef.current, pane)?.title;
        const title: string | null = named?.trim() ? named : null;
        const label = paneShortLabelRef.current;
        const text: string | null = label != null ? label(event, title) : defaultPaneShortLabel(event, title);
        if (text != null && text !== "") {
          words.push(text);
          tile ??= pane;
        }
      }
      // Each report is a new note with its own number: the element that holds the words is replaced, so equal
      // words are announced again.
      paneShortReportsRef.current += 1;
      setPaneShortNote(tile == null ? null : { text: words.join(" "), tile, report: paneShortReportsRef.current });
    },
    [onPaneShortRef, paneShortLabelRef, paneShortTilesRef],
  );
  // Engine-resolved external hover (`resolveExternalDragHover`): a ref for the
  // synchronous release-time claim. A host-supplied `externalDragHover` prop
  // takes precedence over it.
  const resolvedExternalDragHoverRef =
    React.useRef<TilingExternalDragHover | null>(null);
  const externalDragHoverPropRef = useLatestRef<TilingExternalDragHover | null>(
    externalDragHoverProp ?? null,
  );
  const resolveExternalDragHoverRef = useLatestRef<
    TilingExternalDragHoverResolver | undefined
  >(resolveExternalDragHover);
  const onExternalDragHoverChangeRef = useLatestRef<
    ((hover: TilingExternalDragHover | null) => void) | undefined
  >(onExternalDragHoverChange);
  const onExternalDropRef = useLatestRef<TilingOnExternalDrop | undefined>(
    onExternalDrop,
  );
  /**
   * Run the host resolver for `point` (no-op without one) and publish the
   * result: ref synchronously (release-time claim), and
   * `onExternalDragHoverChange` only when the target IDENTITY changes.
   */
  const applyResolvedExternalDragHover = React.useCallback(
    (point: TilingClientPoint, sourceLeafId: string | null): void => {
      const resolver: TilingExternalDragHoverResolver | undefined =
        resolveExternalDragHoverRef.current;
      if (resolver == null) {
        return;
      }
      const next: TilingExternalDragHover | null =
        sourceLeafId == null ? null : resolver(point, sourceLeafId);
      const previous: TilingExternalDragHover | null =
        resolvedExternalDragHoverRef.current;
      resolvedExternalDragHoverRef.current = next;
      if (!isSameExternalDragTarget(previous, next)) {
        onExternalDragHoverChangeRef.current?.(next);
      }
    },
    [onExternalDragHoverChangeRef, resolveExternalDragHoverRef],
  );

  // Single choke point for every layout edit (collapse events included): reports
  // the edit via `onLayoutChange`, THEN diffs the whole tree's collapse truth
  // against the last-emitted tree and fires `onPaneCollapsedChange` for every
  // leaf whose `collapsed` flipped. A normalize/reconcile side effect (a
  // demoted both-static-along-axis sibling, a rearrange commit's
  // `normalizeLayout` pass, a persisted-pin reassert) can flip `collapsed` on a
  // leaf the caller never targeted directly — diffing catches those the SAME
  // way as an explicit toggle instead of only the call site the developer
  // remembered to instrument. Every internal layout emit below routes through
  // here so no edit path is silently exempt; see `diffCollapsedLeaves`.
  //
  // The edit is requested before it is reported, so a command the host runs
  // from inside `onLayoutChange` builds on it; the collapse diff starts from
  // the layout this handler last asked for.
  const commitLayoutChange = React.useCallback(
    (next: TilingLayoutNode): void => {
      const before: TilingLayoutNode = readLayout(); // the collapse diff's start
      const slot: FitSlotState = fitSlot.read();
      if (slot.pendingReset !== null && slot.pendingReset === before) {
        // An edit built on a reset still held: it carries the reset to the host, so the reset is not reported again.
        fitSlot.write({ ...slot, pendingReset: null });
      }
      const collapsedHandler = onPaneCollapsedChangeRef.current;
      const collapsedChanges: ReadonlyArray<TilingPaneCollapsedChangeEvent> =
        collapsedHandler != null ? diffCollapsedLeaves(before, next) : [];
      requested.request({ layout: next });
      // Before the report: a host that dispatches from inside it reports a newer layout, and that one stays.
      requested.noteReportedLayout(next);
      onLayoutChangeRef.current(next);
      for (const changeEvent of collapsedChanges) {
        collapsedHandler?.(changeEvent);
      }
    },
    [fitSlot, onLayoutChangeRef, onPaneCollapsedChangeRef, readLayout, requested],
  );
  // Active theme: a full consumer-authored `theme` object takes precedence
  // over the built-in `themeId` selection. The registry returns a stable
  // object reference per id (and a consumer is expected to pass a stable
  // `theme` object), so this is referentially stable across renders unless
  // the props change — safe to thread through the `renderBranch` memo deps.
  // Provided to every subcomponent via context.
  const theme: TilingTheme = themeProp ?? resolveTilingTheme(themeId);
  // Drag-state chrome resolved once per theme identity (the leaf wrapper reads
  // `sourcePane` / `dropTarget` for every leaf on every render).
  const dragChrome: TilingThemeDragChromeTokens = React.useMemo(
    (): TilingThemeDragChromeTokens => resolveDragChrome(theme),
    [theme],
  );
  // Pane identity binding (see `TilingPaneIdentityMode`). `"auto"` is slot mode
  // on the server and in the hydration render (the server snapshot reads
  // `false`), so the HTML carries each pane's body and hydration matches it; a
  // client-only mount is stable from its first render. The switch to stable
  // after hydration is a state update from a LAYOUT effect of the hydration
  // commit: a sync update, rendered and committed inside the task that commits
  // hydration, before paint and before any input event. (The store's own
  // correction is a passive effect, a later task, so a press could land in
  // between.) Every pane remounts once at the switch. The registry / entries /
  // pool-order refs are the seam's plumbing.
  const clientSnapshot: boolean = useIsClientOnlyRender();
  const [hydrated, setHydrated] = React.useState<boolean>(false);
  // Keyboard focus inside one of this renderer's panes at the switch: the
  // element that had it and its pane's tile (recorded below, once the root ref
  // exists). When the pool places that tile's new pane and the switch removed
  // the old element, the new pane root takes the focus (`onStablePanePlaced`).
  const switchFocusRef = React.useRef<{ tileId: string; element: Element } | null>(null);
  // A tab shown for the first time while focus was in the tab it hid: its pane
  // mounts in the pool's next commit, and takes the focus then (see
  // `commitFocus`, `onStablePanePlaced`).
  const pendingFocusLeafIdRef = React.useRef<string | null>(null);
  React.useLayoutEffect((): void => {
    if (!clientSnapshot) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the switch to stable identity must land inside the hydration commit (see above)
      setHydrated(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once, in the first commit: only the hydration commit switches
  }, []);
  const onStablePanePlaced = React.useCallback(
    (tileId: string, leafId: string, wrapper: HTMLElement): void => {
      if (pendingFocusLeafIdRef.current === leafId) {
        pendingFocusLeafIdRef.current = null;
        const active: Element | null = document.activeElement;
        // Only while focus is still where the hide left it.
        if (active == null || active === document.body || active.closest(HIDDEN_PANE_PLACE_SELECTOR) != null) {
          paneRootIn(wrapper, leafId)?.focus({ preventScroll: true });
        }
      }
      const pending = switchFocusRef.current;
      if (pending == null || pending.tileId !== tileId) {
        return;
      }
      switchFocusRef.current = null;
      if (!pending.element.isConnected) {
        paneRootIn(wrapper, leafId)?.focus({ preventScroll: true });
      }
    },
    [],
  );
  const isClientOnlyRender: boolean = clientSnapshot || hydrated;
  const paneIdentityMode: "stable" | "slot" = resolvePaneIdentityMode(
    paneIdentity,
    isClientOnlyRender,
  );
  const stablePaneSlotRegistryRef = React.useRef<StablePaneSlotRegistry>(
    new Map<string, HTMLElement>(),
  );
  const stablePanePoolRef = React.useRef<HTMLDivElement | null>(null);
  // Pane wrappers the pool moved in the current commit (see `PaneScrollKeeper`).
  const stablePaneRelocatedRef = React.useRef<Set<Element>>(new Set<Element>());
  // The kept-order record, by each list's place in the tree as drawn (the
  // element React reuses there; `keptOrderPlacesOf`). The record holds only
  // what the last commit drew; a render never changes it.
  // - A master-stack's slots: their keys in document order. React never moves
  //   an element that holds a pane: a slot whose order changed gets a new
  //   element, and its pane goes there through the one move function. Slot
  //   mode records its slot ids, so the switch to stable keeps every slot
  //   element, and so does a master split whose id changes.
  // - A group's member places: the order they were first drawn in, so neither
  //   a reorder of the tabs nor a new group id moves a place.
  // - The stable pane pool: its panes in the order they were first drawn there.
  const keptOrderKeys: KeptOrderKeys = useKeptOrderKeys("master-slot-");
  // The tiles the last committed pool held (mounted panes). A place the frame
  // does not draw keeps only these: a pane never shown is not mounted to be
  // hidden. Written after each commit, read by the next render.
  const mountedPoolTilesRef = React.useRef<ReadonlySet<string>>(EMPTY_IDS);
  // Last in-tree render props per tile — the resting source for panes the
  // pool keeps mounted while their workspace is inactive (H6 keep-mounted).
  // Written after each commit from the renders it drew, read by the next render.
  const lastStablePaneEntriesRef = React.useRef<Map<string, StablePaneEntry>>(
    new Map<string, StablePaneEntry>(),
  );
  // Each pooled pane's wrapper, by tile id, registered by its host: the panes
  // this renderer owns (a renderer nested in a pane has its own).
  const stablePaneWrappersRef = React.useRef<Map<string, HTMLElement>>(new Map<string, HTMLElement>());
  const registerStablePaneWrapper = React.useCallback((tileId: string, wrapper: HTMLElement | null): void => {
    if (wrapper == null) {
      stablePaneWrappersRef.current.delete(tileId);
    } else {
      stablePaneWrappersRef.current.set(tileId, wrapper);
    }
  }, []);
  // The renderer is being removed: its root's ref is detached before any
  // slot's (React detaches a deleted subtree's refs top down), so no pane is
  // moved into a pool that goes in the same commit.
  const tearingDownRef = React.useRef<boolean>(false);
  // Takes this renderer's panes out of a container React is about to delete,
  // into the pool, while both are still in the document (the keeping move
  // where the browser has it: an iframe keeps its page, focus stays).
  const rescuePanesFrom = React.useCallback((container: Element): void => {
    const pool: HTMLDivElement | null = stablePanePoolRef.current;
    if (pool == null || tearingDownRef.current || !container.isConnected) {
      return;
    }
    for (const wrapper of stablePaneWrappersRef.current.values()) {
      if (container !== wrapper && container.contains(wrapper)) {
        movePaneNode(pool, wrapper, null);
      }
    }
  }, []);
  // A stable-mode leaf slot registers its element under the TILE id it shows.
  // One ref callback per tile, so React calls its cleanup only when the slot
  // element really goes or stops showing the tile, not on every commit.
  // - Attach: the slot is registered and the tile's pane, if mounted, is
  //   seated in it at once (its host's effect then finds it there). That is
  //   also what puts a pane back after React StrictMode's development-only
  //   detach and attach of a new slot's ref, which runs after the commit's
  //   effects, so no host effect would seat it again until the next commit.
  //   (That re-run also comes after the focus keeper: without the keeping
  //   move, a pane that has focus loses it there, in development only.)
  // - Detach: React detaches a deleted element's refs before it removes the
  //   element, so a pane still inside is taken out first (`rescuePanesFrom`);
  //   its host seats it in its new slot in this commit. Not when the subtree
  //   was already hidden by Suspense or Activity: React skips the detach there,
  //   and the pane goes with the container and is inserted again, as before.
  // A stale cleanup never evicts a newer registration.
  const stablePaneSlotRefsRef = React.useRef<
    Map<string, (element: HTMLDivElement | null) => (() => void) | undefined>
  >(new Map());
  const registerStablePaneSlot = React.useCallback((tileId: string) => {
    const known = stablePaneSlotRefsRef.current.get(tileId);
    if (known != null) {
      return known;
    }
    const register = (element: HTMLDivElement | null): (() => void) | undefined => {
      if (element == null) {
        return undefined;
      }
      stablePaneSlotRegistryRef.current.set(tileId, element);
      const wrapper: HTMLElement | undefined = stablePaneWrappersRef.current.get(tileId);
      if (wrapper != null && wrapper.parentNode !== element) {
        movePaneNode(element, wrapper, element.firstChild);
        stablePaneRelocatedRef.current.add(wrapper);
      }
      return (): void => {
        if (stablePaneSlotRegistryRef.current.get(tileId) === element) {
          stablePaneSlotRegistryRef.current.delete(tileId);
        }
        rescuePanesFrom(element);
      };
    };
    stablePaneSlotRefsRef.current.set(tileId, register);
    return register;
  }, [rescuePanesFrom]);
  const projectedOverlayBackgroundAlphaSafe: number = Math.min(
    Math.max(projectedOverlayBackgroundAlpha, 0),
    1,
  );
  // Every layout change (open, close, swap, move, maximize, a drag's reflow
  // and drop) glides on the leaf-motion settle at the tempo
  // `survivorReflowSpeedPercent` maps to; the master gate makes the leaves snap.
  const leafMotionOmega: number = resolveLeafMotionOmega(
    survivorReflowSpeedPercent,
  );
  const interactionCapabilities: ResolvedTilingInteractionCapabilities =
    React.useMemo(
      (): ResolvedTilingInteractionCapabilities =>
        resolveInteractionCapabilities(interaction),
      [interaction],
    );
  // The command gates, from the same function a host calls
  // (`resolveCommandGates`). Both the keyboard path and the imperative
  // `dispatch` consult them, so a command whose capability is off stays a safe
  // no-op. The capability switches below read them too. Kept by value: equal
  // gates are the same object, so a host passing an inline `interaction` does
  // not make a new `dispatchCommand` (and new listeners) on every render. The
  // two gates that are props, not capabilities, are added here: whether there
  // is a `fitToContent`, and (single layout only) a `defaultLayout`.
  const hasFitToContent: boolean = fitToContent != null;
  const hasDefaultLayout: boolean = defaultLayout != null && !workspaceCommandsEnabled;
  const resolvedCommandGates: TilingCommandGates = resolveCommandGates(
    interactionCapabilities,
    workspaceCommandsEnabled ? "workspace-set" : "single-layout",
  );
  const commandGates: TilingCommandGates = React.useMemo(
    (): TilingCommandGates => ({ ...resolvedCommandGates, hasFitToContent, hasDefaultLayout }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the thirteen values, so equal gates keep one identity
    [
      hasFitToContent,
      hasDefaultLayout,
      resolvedCommandGates.maximizeEnabled,
      resolvedCommandGates.paneSwitchingEnabled,
      resolvedCommandGates.focusEnabled,
      resolvedCommandGates.rearrangeEnabled,
      resolvedCommandGates.sizingEnabled,
      resolvedCommandGates.acquireSpaceEnabled,
      resolvedCommandGates.collapseEnabled,
      resolvedCommandGates.resizeEnabled,
      resolvedCommandGates.layoutEnabled,
      resolvedCommandGates.groupingEnabled,
      resolvedCommandGates.workspacesEnabled,
    ],
  );
  // PER-PANE static drag gate. `isRearrangeEnabled`
  // is the capability master switch (for touch see
  // `isTouchRearrangeEnabled` below) — it is no longer ANDed with a
  // whole-tree static flag. The static geometry is handled per-leaf instead:
  // `collectLeafFootprints` is static-aware (a pinned static pane gets its exact
  // extent, the flexible sibling fills), and `rearrangeGatedLeafIds` marks the
  // leaves that are NOT drag participants: the statically sized panes alone.
  // Every other pane stays fully rearrangeable.
  // Until the container is measured (server render, hydration) the size is the
  // host's `assumedSize`, so a prerendered page can paint folded; the server
  // and the hydrating client start from the same one.
  const [viewportSize, setViewportSize] = React.useState<{
    width: number;
    height: number;
  }>((): { width: number; height: number } =>
    assumedSize != null && assumedSize.width > 1 && assumedSize.height > 1
      ? { width: assumedSize.width, height: assumedSize.height }
      : { width: 0, height: 0 },
  );
  // What the container really measured last, apart from the size drawn with: an `assumedSize` never counts, and a
  // fit reads only this. The state is set by the first measure with room, in a commit of its own before paint, so
  // a waiting fit asks the panes for their size once they are on the page.
  const measuredSizeRef = React.useRef<{ readonly width: number; readonly height: number }>({ width: 0, height: 0 });
  const [isContainerMeasured, setIsContainerMeasured] = React.useState<boolean>(false);
  const isContainerMeasuredRef = useLatestRef<boolean>(isContainerMeasured);
  // Whether the container has a size yet (measured, or the host's assumed
  // one): before it does every split is drawn by its stored ratio alone.
  const isViewportMeasured: boolean =
    viewportSize.width > 1 && viewportSize.height > 1;
  // Canonical active-layout fingerprint and value-stabilized normalized map
  // for live per-tile `minBBoxPx` and `maxBBoxPx`. Fresh equal `tiles`
  // containers, unrelated tile fields, non-positive/non-finite flips, and
  // inactive-workspace tiles all produce the exact same `tileSizingKey` and
  // keep `activeTileSizing` stable.
  const activeTileSizingEntry = tileSizingEntryForLayout(layout, tiles);
  const tileSizingKey: string = activeTileSizingEntry.key;
  const activeTileSizing: FrozenTileSizingMap | undefined = React.useMemo(
    (): FrozenTileSizingMap | undefined => activeTileSizingEntry.map,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on canonical active-layout value key so fresh equal tiles keep identity
    [tileSizingKey],
  );
  const activeTileSizingRef = useLatestRef<FrozenTileSizingMap | undefined>(activeTileSizing);
  const tilesRef = useLatestRef<ReadonlyArray<TilingTile> | ReadonlyMap<string, TilingTile>>(tiles);
  // Whether the layout folds at this size (`config.fold`). Which splits fold
  // doesn't depend on focus, so this asks with none. A drag reads the folded
  // layout as drawn (placement's `tilingDrag` with the same fold), so a pane
  // drawn open is picked up while anything is folded: by a mouse or a pen as
  // ever, by a touch only when it is held (a sideways touch travel before that
  // is the fold swipe's own gesture). The keyboard moves are not (the command
  // router refuses them while folded).
  const isLayoutFolded: boolean = React.useMemo(
    (): boolean =>
      Boolean(config.fold) &&
      viewportSize.width > 1 &&
      viewportSize.height > 1 &&
      resolveFoldLayout(
        layout,
        { x: 0, y: 0, width: viewportSize.width, height: viewportSize.height },
        config,
        null,
        [],
        activeTileSizing,
      ).folds.length > 0,
    [activeTileSizing, config, layout, viewportSize.height, viewportSize.width],
  );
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
  const rootRef = React.useRef<HTMLDivElement | null>(null);
  // Callback ref so the set-mode wrapper's swipe driver learns the root
  // element (`rootRef` itself stays the object every port reads through).
  // The root's ref is one function for the renderer's life, so its cleanup
  // runs only when the root really goes: that is the teardown mark the pane
  // rescue reads. A new `onRootElementChange` is told the root in a layout
  // effect instead (the one it replaces gets `null`).
  const rootElementListenerRef = React.useRef<typeof onRootElementChange>(onRootElementChange);
  const assignRootElement = React.useCallback(
    (element: HTMLDivElement | null): (() => void) | undefined => {
      if (element == null) {
        return undefined;
      }
      rootRef.current = element;
      tearingDownRef.current = false;
      rootElementListenerRef.current?.(element);
      return (): void => {
        tearingDownRef.current = true;
        if (rootRef.current === element) {
          rootRef.current = null;
        }
        rootElementListenerRef.current?.(null);
      };
    },
    [],
  );
  React.useLayoutEffect((): void => {
    if (rootElementListenerRef.current !== onRootElementChange) {
      rootElementListenerRef.current?.(null);
      rootElementListenerRef.current = onRootElementChange;
      onRootElementChange?.(rootRef.current);
    }
  }, [onRootElementChange]);
  // A pane's vertical overscroll never reaches a page with nothing to scroll
  // (`./pane-overscroll`): decided on the root at each gesture start.
  React.useEffect((): (() => void) | undefined => {
    const root: HTMLDivElement | null = rootRef.current;
    return root == null ? undefined : attachPaneOverscroll(root);
  }, []);
  // The hydration commit of an `"auto"` renderer: if keyboard focus is inside
  // one of THIS renderer's panes (the nearest renderer root above its wrapper
  // is this one, so neither a sibling renderer nor a nested one), remember it
  // for the switch. The record lives for the switch only: a frame later the
  // pool has placed every pane, and it goes.
  React.useLayoutEffect((): (() => void) | void => {
    if (clientSnapshot || paneIdentity !== "auto" || typeof document === "undefined") {
      return;
    }
    const active: Element | null = document.activeElement;
    const root: HTMLDivElement | null = rootRef.current;
    if (active == null || root == null || !root.contains(active)) {
      return;
    }
    // This renderer's own wrapper around the focus: inside a renderer nested
    // in one of our panes, climb out to the wrapper of OUR pane (the nested
    // renderer remounts with it, so our pane root is where the focus can go).
    let wrapper: Element | null = active.closest("[data-hpt-leaf]");
    while (wrapper != null && wrapper.closest(".hpt-root") !== root) {
      wrapper = wrapper.parentElement?.closest("[data-hpt-leaf]") ?? null;
    }
    const tileId: string | null = wrapper?.getAttribute("data-hpt-leaf") ?? null;
    if (tileId == null) {
      return;
    }
    switchFocusRef.current = { tileId, element: active };
    const frame: number = frameLoop.requestFrame((): void => {
      switchFocusRef.current = null;
    });
    return (): void => {
      frameLoop.cancelFrame(frame);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once, in the first commit: only the hydration commit switches
  }, []);
  const isPointerWithinRootRef = React.useRef<boolean>(false);
  const viewportRef = React.useRef<HTMLDivElement | null>(null);
  const splitContainerRefs = React.useRef<Map<string, HTMLDivElement>>(
    new Map(),
  );
  const groupTabStripRefs = React.useRef<Map<string, HTMLDivElement>>(
    new Map(),
  );
  const groupDropTargetElementsRef = React.useRef<Map<string, Set<HTMLElement>>>(
    new Map(),
  );
  const groupDropTargetCallbacksRef = React.useRef<
    Map<string, React.RefCallback<HTMLElement | null>>
  >(new Map());
  const groupDropTargetRefFor = React.useCallback(
    (leafId: string): React.RefCallback<HTMLElement | null> => {
      const cached: React.RefCallback<HTMLElement | null> | undefined =
        groupDropTargetCallbacksRef.current.get(leafId);
      if (cached != null) {
        return cached;
      }
      const callback: React.RefCallback<HTMLElement | null> = (
        element: HTMLElement | null,
      ): void => {
        const registered: Map<string, Set<HTMLElement>> =
          groupDropTargetElementsRef.current;
        if (element == null) {
          const elements: Set<HTMLElement> | undefined = registered.get(leafId);
          if (elements == null) {
            return;
          }
          for (const current of elements) {
            if (!current.isConnected) {
              elements.delete(current);
            }
          }
          if (elements.size === 0) {
            registered.delete(leafId);
          }
          return;
        }
        const elements: Set<HTMLElement> =
          registered.get(leafId) ?? new Set<HTMLElement>();
        elements.add(element);
        registered.set(leafId, elements);
      };
      groupDropTargetCallbacksRef.current.set(leafId, callback);
      return callback;
    },
    [],
  );
  // DOM-geometry host port. Reads through the stable `rootRef` / `viewportRef` /
  // `groupTabStripRefs`, so the pointer-target resolution runs
  // against a single injectable measurement seam (unit-testable with synthetic
  // rects) rather than scattered inline `getBoundingClientRect()` reads.
  const measurementPort: MeasurementPort = React.useMemo(
    () =>
      // eslint-disable-next-line react-hooks/refs -- a port passed on, not read: it reads the refs only when a handler measures
      createDomMeasurementPort({
        rootRef,
        viewportRef,
        groupTabStripRefs,
        groupDropTargetRefs: groupDropTargetElementsRef,
      }),
    [rootRef, viewportRef, groupTabStripRefs, groupDropTargetElementsRef],
  );
  const [resizeState, setResizeState] =
    React.useState<TilingSplitResizeState | null>(null);
  // Resize pointer handlers must NOT rebind when `layout` changes — every move
  // commits a new ratio, and rebinding tore down the `{ once: true }` pointerup
  // listener (race: release between cleanup and re-subscribe → stuck resize,
  // persisted mid-drag ratios, no self-heal on pointerup). `readLayout` /
  // `onLayoutChangeRef` are owned by the commit choke point above.
  const configRef = useLatestRef(config);
  // Coverage source of truth: every commit/idle normalize must heal
  // missing/duplicate/unknown tileIds against it. Single-layout mode: the
  // host tile map. Set mode (H6): the wrapper's `expectedTileIds` — the
  // active tree's OWN seated tiles — so `tiles` can be the whole pool without
  // the active tree absorbing tiles seated elsewhere.
  const expectedTileIds: ReadonlyArray<string> = React.useMemo(
    (): ReadonlyArray<string> =>
      expectedTileIdsProp ?? expectedTileIdsFromHostTiles(tiles),
    [expectedTileIdsProp, tiles],
  );
  const expectedTileIdsRef = useLatestRef<ReadonlyArray<string>>(expectedTileIds);
  const viewportSizeRef = useLatestRef(viewportSize);
  // Live resize ratio updates are rAF-coalesced (one layout commit per frame).
  // Pending values flush on pointerup before commit-time normalizeLayout.
  const pendingResizeRatioRef = React.useRef<number | null>(null);
  const resizeRafHandleRef = React.useRef<number | null>(null);
  const layoutIdleSettleHandleRef = React.useRef<number | null>(null);
  // An idle settle came due before the host held the last report: it is owed once the host does.
  const isLayoutIdleSettleOwedRef = React.useRef<boolean>(false);
  const resizeStateRef = useLatestRef<TilingSplitResizeState | null>(resizeState);
  // SINGLE drag-lifecycle owner (Pointer Events + explicit FSM). Replaces the
  // scattered HTML5-DnD state slots (`dragSourceLeafId` / `dropState` /
  // `dragHoverLeafId` / `dragVisualState` useStates + `didDropSucceedRef` /
  // `stableDropStateRef`). Every terminal pointer event routes
  // `dragging → settling → idle`, so a teardown edge can never be missed.
  // The framework-free interaction controller (`engine/controller.ts`) owns the
  // drag FSM store + the seat/latch input driver. The renderer CONSUMES it: the
  // FSM is read via `useSyncExternalStore`, DOM events are forwarded into
  // `controller.input.*` / `controller.dispatch`. The controller is created
  // ONCE (its in-flight seat/latch must survive the pointer effect's per-drag
  // re-subscribes); its host seam (DOM target resolution, pointer capture, live
  // slot-commitment) is populated below once `resolvePointerTarget` exists, and
  // the driver reads it LAZILY through `controllerHostRef` so creation order is
  // decoupled from the host wiring (the host object is built and published
  // there; the driver calls these only during a drag, long after).
  const controllerHostRef = React.useRef<TilingControllerHost | null>(null);
  const [controller] = React.useState<TilingController>(
    // eslint-disable-next-line react-hooks/refs -- the initializer only builds the host closures; they read the ref during a drag, never in render
    (): TilingController =>
      createTilingController({
        host: {
          resolveTarget: (
            clientX: number,
            clientY: number,
            sourceLeafId: string,
            previousTarget: TilingDropState | null,
          ): TilingDropState | null =>
            controllerHostRef.current?.resolveTarget(
              clientX,
              clientY,
              sourceLeafId,
              previousTarget,
            ) ?? null,
          heldHome: (): boolean => controllerHostRef.current?.heldHome?.() ?? false,
          capturePointer: (pointerId: number): void => {
            controllerHostRef.current?.capturePointer(pointerId);
          },
        },
      }),
  );
  const controllerState: TilingControllerState = React.useSyncExternalStore(
    // eslint-disable-next-line @typescript-eslint/unbound-method -- the controller's methods are closures and never read `this`
    controller.subscribe,
    // eslint-disable-next-line @typescript-eslint/unbound-method -- as above
    controller.getState,
    // eslint-disable-next-line @typescript-eslint/unbound-method -- as above
    controller.getState,
  );
  const dragState: DragMachineState = controllerState.drag;
  const dispatchDrag: (
    event: Parameters<TilingController["dispatch"]>[0],
    // eslint-disable-next-line @typescript-eslint/unbound-method -- the controller's methods are closures and never read `this`
  ) => void = controller.dispatch;
  // Latest FSM state mirrored to a ref so the window-level pointer listeners read
  // the current phase synchronously without re-subscribing on every move.
  const dragStateRef = React.useRef<DragMachineState>(dragState);
  // The drop preview, read by the pointer listeners between renders.
  const dragPreviewRef = useLatestRef<TilingDragPreview>(dragPreview);
  // Snap preview: the drop the lifted pane is snapped into and its landing slot
  // (viewport px), or `null` while the pane follows the pointer. A ref for the
  // pointer listeners (the inset it takes to settle in, the target the resolver
  // keeps while the pointer stays in the slot) and state for the render (the
  // pane sits in the tree at that slot; the others make room).
  const snappedRef = React.useRef<{
    readonly target: TilingDropState;
    readonly slot: TilingRect;
  } | null>(null);
  // Read live, never cached across a drag: a page scroll moves the origin and
  // a scaled ancestor makes a client px differ from a layout px.
  const viewportClientFrame = (): ViewportClientFrame =>
    measureViewportClientFrame(viewportRef.current);
  const [snappedTarget, setSnappedTarget] =
    React.useState<TilingDropState | null>(null);
  // The pane being dragged, raised above every other pane (and the drop
  // indicator) from the lift until its drop settle ends. Keyed by TILE id.
  // The mirror holds the newest value asked for.
  const [raisedTileId, setRaisedTileId, raisedTileIdRef] = useMirroredState<string | null>(null);
  // The pointerId the drag captured on the stable root element, for release on settle.
  const capturedPointerIdRef = React.useRef<number | null>(null);
  // N3 — the last window-client point the drag's input layer saw (press
  // origin, then every raw `pointermove`). The spring-load rearm starts the
  // continuation drag from here: the pointer is parked over a tab and may not
  // move again before the dwell fires.
  const lastDragClientPointRef = React.useRef<DragMachinePoint | null>(null);
  // The drag handle the last press picked a pane up by, and its rect
  // (window-client px) measured at the press, or again at a spring-load rearm:
  // the one source of whether the held pane draws a title bar
  // (`measureHeldTitleBar`).
  const pressHandleRef = React.useRef<{
    readonly element: HTMLElement;
    readonly rect: TilingClientRectLike;
  } | null>(null);
  // N3 — a spring-load rearm waiting for the destination tree. Set when the
  // wrapper ends the live drag as a claimed commit (step 3c); consumed by the
  // rearm layout effect once the machine is `idle` again and the destination
  // workspace's tree carries the leaf (step 4). State (not only a ref) so the
  // rearm effect and the pending-release guard key on it.
  const [pendingSpringLoadRearm, setPendingSpringLoadRearm] =
    React.useState<TilingSpringLoadRearmRequest | null>(null);
  const pendingSpringLoadRearmRef = React.useRef<TilingSpringLoadRearmRequest | null>(null);
  // The lift: the maximize a held pane's drag lifted in the workspace on
  // screen (see `../engine/maximize-lift`). One record (its workspace is
  // checked as a guard); a pickup of the maximized pane sets it in the lift effect, a
  // carry into a maximized workspace in the claim that starts the rearm.
  // `liftEndedRef`: what the drag's end gives back is decided once.
  const [liftRecord, setLiftRecord] = React.useState<TilingLiftRecord | null>(null);
  const liftEndedRef = React.useRef<boolean>(false);
  // The workspace a carry's own claim settles in, until the drag is re-armed
  // or goes idle: that claim takes no pane away.
  const [carryClaimWorkspaceId, setCarryClaimWorkspaceId] = React.useState<string | null>(null);
  // The seat/latch cluster (seat anchor, the single authoritative committable
  // seat, the decaying last-committable-seat fallback, and the synchronously
  // latched release commit) is OWNED by the framework-free drag input driver
  // (`engine/input-driver.ts`), created below once `resolvePointerTarget` exists.
  // The renderer reads `inputDriver.committableSeat` / `.releaseCommitLatched`
  // for competing-cancel suppression and calls `inputDriver.reset()` at settle.
  // The live M3 idle-watchdog handle, mirrored into a ref so `handlePointerMove`
  // can input-GROUND it (re-arm on raw pointer input, not only on effect re-runs)
  // and `handlePointerUp` can cancel it SYNCHRONOUSLY outside the effect cleanup,
  // before any competing cancel can fire. Owned by the watchdog effect; null when
  // no drag is in flight.
  const watchdogRef = React.useRef<DragWatchdog | null>(null);
  // The root-bound pointer-capture seam. Ref-backed and stable — created once.
  const pointerCapturePort: PointerCapturePort = React.useMemo(
    // eslint-disable-next-line react-hooks/refs -- a port passed on, not read: it reads the root only when a handler captures the pointer
    (): PointerCapturePort => createDomPointerCapturePort(rootRef),
    [],
  );
  // Leaf motion (engine/leaf-motion.ts): one settle per leaf on the shared
  // frame loop. Every commit collects the leaf wrappers (`[data-hpt-leaf]`)
  // under the viewport, reads their LAYOUT rects and hands them over as
  // targets (the layout effect after the seat measurement); each frame draws
  // them (leaf-motion-dom.ts). Motion is keyed by TILE id (the window a user
  // sees; a swap trades tiles between leaf nodes). `leafWrappersRef` maps tile
  // id → wrapper as of
  // the last commit, for the per-frame writes.
  const leafWrappersRef = React.useRef<Map<string, HTMLElement>>(
    new Map<string, HTMLElement>(),
  );
  const leafMotionRef = React.useRef<LeafMotion | null>(null);
  // The leaves' container at the last sync, its place and size in the root and
  // the root's size: a renderer the host resized snaps, a container that moved
  // in it carries the leaves (`leafFrameChange`).
  const leafMotionFrameRef = React.useRef<LeafFrameGeometry | null>(null);
  // Every pane (tile id) the drawn layout held at the last sync, drawn or not
  // (behind a maximized pane, an inactive tab): only a pane not in it opened.
  // Read again only when the drawn layout is a new tree, not on every commit.
  const layoutTileIdsRef = React.useRef<{
    readonly layout: TilingLayoutNode | null;
    readonly ids: ReadonlySet<string>;
  }>({ layout: null, ids: EMPTY_IDS });
  // Read by the leaf motion on every new target (snap instead of glide).
  const leafMotionSnapRef = useLatestRef<boolean>(!dragAnimationEnabled);
  // Selectors off the single FSM state — the renderer reads these exactly where
  // it used to read the old useState slots.
  const dragSourceLeafId: string | null = activeDragSourceLeafId(dragState);
  // What the drag moves: the whole tab group the source is the active member
  // of (grabbed by its title bar or the empty part of its strip), or the one
  // pane (a tab torn off, an ungrouped pane). A group subject whose source is
  // no longer in a group is the one pane.
  const dragSubjectGroup: TilingGroupNode | null =
    dragState.phase !== "idle" && dragState.subject === "group"
      ? findGroupContainingLeaf(layout, dragState.sourceLeafId)
      : null;
  const dragSubject: DragSubject = dragSubjectGroup != null ? "group" : "pane";
  const dropState: TilingDropState | null = activeResolvedTarget(dragState);
  const presentationSourceLeafId: string | null =
    presentationDragSourceLeafId(dragState);
  const presentationDropState: TilingDropState | null =
    presentationResolvedTarget(dragState);
  // A drag gesture is materially in flight whenever the FSM is NOT idle
  // (`armed` / `dragging` / `settling`). Drives the `select-none` gate on the
  // tiling root so the browser cannot run its native pointer-drag text
  // selection across pane bodies mid-gesture; restored to default (selectable)
  // the instant the FSM returns to `idle`, so normal text selection in panes
  // still works at rest.
  const isDragGestureActive: boolean = dragState.phase !== "idle";
  // Set-mode wrapper mirror: a workspace swipe must never arm under a drag
  // (armed / dragging / settling) and yields when one picks up mid-gesture. A
  // press only a hold picks up is no drag yet: a swipe that starts on it is a swipe.
  const isWorkspaceSwipeBlocked: boolean =
    isDragGestureActive && !(dragState.phase === "armed" && dragState.holdOnly === true);
  React.useEffect((): void => {
    onDragGestureActiveChange?.(isWorkspaceSwipeBlocked);
  }, [onDragGestureActiveChange, isWorkspaceSwipeBlocked]);
  // The public drag signal (`onDragActiveChange`, the `isDragActive` render
  // arg): a pane or group drag from its pickup until its release or cancel was
  // carried out. The settle effect calls the drop's callbacks before the
  // machine is idle again, so `false` comes after them. A pane carried into
  // another workspace is one drag: the queued rearm keeps it active from the
  // claim to the continued drag. An armed press is no drag.
  const isDragActive: boolean =
    dragState.phase === "dragging" || dragState.phase === "settling" || pendingSpringLoadRearm != null;
  const onDragActiveChangeRef = useLatestRef(onDragActiveChange);
  // What the callback last reported: it starts from `false` and is not called at mount.
  const reportedDragActiveRef = React.useRef<boolean>(false);
  React.useLayoutEffect((): void => {
    if (reportedDragActiveRef.current !== isDragActive) {
      reportedDragActiveRef.current = isDragActive;
      onDragActiveChangeRef.current?.(isDragActive);
    }
  }, [isDragActive, onDragActiveChangeRef]);
  // An unmount mid-drag ends it for the host: a flag it keeps never stays stuck.
  React.useEffect(
    (): (() => void) => (): void => {
      if (reportedDragActiveRef.current) {
        reportedDragActiveRef.current = false;
        onDragActiveChangeRef.current?.(false);
      }
    },
    [onDragActiveChangeRef],
  );
  // N3 — spring-load bridge (set-mode wrapper, `interaction.workspaces.
  // springLoad`). The wrapper's dwell FSM keys on the drag IDENTITY (phase +
  // pointer + source leaf), reported here only when one of those primitives
  // changes — a 60 Hz `POINTER_MOVE` stream re-renders nothing in the
  // wrapper. Absent bridge (spring-load off / single-layout mode) → the effect
  // is a no-op and the channel ref is never written.
  const dragIdentity: TilingDragIdentity = dragIdentityOf(dragState);
  // The pointer of the last drag (kept past its drop): a focus put back after
  // a touch drag avoids opening the on-screen keyboard. Written by each
  // commit (`commitFocus`), never by a render.
  const lastDragPointerTypeRef = React.useRef<DragPointerType | null>(null);
  // Set while the renderer puts focus back after a move, so the pane's
  // `onFocus` (which takes focus as the user's choice: it sets the focused
  // leaf and clears a multi-selection) leaves both alone.
  const restoringFocusRef = React.useRef<boolean>(false);
  const onDragIdentityChangeRef = useLatestRef<
    ((identity: TilingDragIdentity) => void) | undefined
  >(springLoad?.onDragIdentityChange);
  const springLoadBridgeActive: boolean = springLoad != null;
  React.useEffect((): void => {
    if (!springLoadBridgeActive) {
      return;
    }
    onDragIdentityChangeRef.current?.({
      phase: dragIdentity.phase,
      pointerId: dragIdentity.pointerId,
      pointerType: dragIdentity.pointerType,
      sourceLeafId: dragIdentity.sourceLeafId,
      subject: dragIdentity.subject,
    });
  }, [
    onDragIdentityChangeRef,
    springLoadBridgeActive,
    dragIdentity.phase,
    dragIdentity.pointerId,
    dragIdentity.pointerType,
    dragIdentity.sourceLeafId,
    dragIdentity.subject,
  ]);
  /**
   * Step 3c of the spring-load contract: end the live drag as the claimed
   * external commit (the edge `handleExternalDrop` takes on release) and
   * queue the rearm. The settle effect keeps pointer capture while a rearm is
   * pending; the rearm effect below consumes the request.
   */
  const commitAndQueueSpringLoadRearm = React.useCallback(
    (request: TilingSpringLoadRearmRequest): boolean => {
      // The store's state, not the post-commit ref mirror: the wrapper calls
      // this from a timer, possibly between a dispatch and its commit.
      const live: DragMachineState = controller.getState().drag;
      if (live.phase !== "dragging" || live.pointerId !== request.pointerId) {
        return false;
      }
      pendingSpringLoadRearmRef.current = request;
      setPendingSpringLoadRearm(request);
      // The destination's lift, from its first frame: the wrapper's step lifted
      // its maximize with the arrival.
      liftEndedRef.current = false;
      setLiftRecord(
        request.liftedMaximize != null
          ? { workspaceId: request.workspaceId, leafId: request.liftedMaximize, carriedLeafIds: request.carriedLeafIds }
          : null,
      );
      setCarryClaimWorkspaceId(request.workspaceId);
      dispatchDrag({ type: "POINTER_UP", pointerId: request.pointerId, claimed: true });
      return true;
    },
    [controller, dispatchDrag],
  );
  if (springLoad != null) {
    // eslint-disable-next-line react-hooks/immutability -- the spring-load bridge reads this channel between renders, so each render writes the current callbacks to it
    springLoad.channelRef.current = {
      lastClientPoint: (): DragMachinePoint | null => lastDragClientPointRef.current,
      commitAndQueueRearm: commitAndQueueSpringLoadRearm,
    };
  }
  // Interaction slices now OWNED by the controller store (folded out of the
  // renderer's `useState`/`useRef` per the Stage-7 state-collapse). They are
  // read off the same `useSyncExternalStore` snapshot as the drag FSM; the
  // render-time values are destructured into locals below (identical names, so
  // every downstream read/effect-dep is unchanged) and mutated via the
  // `controller.set*` setters. Document-listener closures that need the LATEST
  // (not render-time) value read `controller.getState().*` directly.
  //
  // The controlled/uncontrolled prop merge stays HOST-side and byte-identical:
  // the controller owns only the UNCONTROLLED fallback (`state.focus` /
  // `state.maximize`); `activeFocusedLeafId` / `controlledMaximizedLeafId`
  // resolve the merge below exactly as before.
  const internalFocusedLeafId: string | null = controllerState.focus;
  const internalMaximizedLeafId: string | null = controllerState.maximize;
  const paneSwitcherState: TilingPaneSwitcherState | null =
    controllerState.switcher;
  // Keyboard MOVE MODE — the accessible analog of a drag pickup. Drives the
  // visual affordance; the document keydown listener reads the latest via
  // `controller.getState().moveMode`.
  const moveModeState: TilingMoveModeState | null = controllerState.moveMode;
  // The multi-selection (paneSwitching.multiSelectGrouping): loose panes and
  // whole groups, in selection order, as this render's layout has them (an
  // entry that is no longer a loose pane or a whole group is not drawn as
  // selected; the effect below drops it from the store). Empty while the
  // feature is off. Handlers read the store through `controller.getState()`,
  // and every site goes through the one rule, `liveMultiSelection`.
  const multiSelection: ReadonlyArray<TilingMultiSelectionEntry> = liveMultiSelection(
    controllerState.multiSelect,
    layout,
    isMultiSelectGroupingEnabled,
  );
  const paneHitZonesAlphaSafe: number = clampUnitInterval(paneHitZonesAlpha);

  // Where leaf motion draws a pane right now, in client coordinates (its drawn
  // rect is viewport-relative), or `null` for a pane it does not know.
  const drawnClientRectOf = React.useCallback(
    (tileId: string): TilingClientRectLike | null => {
      const drawn = leafMotionRef.current?.drawn(tileId) ?? null;
      const viewport: HTMLDivElement | null = viewportRef.current;
      if (drawn == null || viewport == null) {
        return null;
      }
      // Drawn rects are viewport layout px; the footprint is client px.
      const frame: ViewportClientFrame = measureViewportClientFrame(viewport);
      return {
        left: frame.x + drawn.x * frame.scale,
        top: frame.y + drawn.y * frame.scale,
        width: drawn.width * frame.scale,
        height: drawn.height * frame.scale,
      };
    },
    [],
  );

  React.useEffect((): void => {
    dragStateRef.current = dragState;
  }, [dragState]);

  // Latest touch long-press delay mirrored to a ref so the input-layer effect
  // (subscribed once per drag, keyed on the owning pointer id) arms the
  // long-press timer with the current value without re-subscribing on a runtime
  // capability change (e.g. a host slider).
  const touchLongPressMsRef = React.useRef<number>(
    interactionCapabilities.touchDrag.longPressMs,
  );
  React.useEffect((): void => {
    touchLongPressMsRef.current = interactionCapabilities.touchDrag.longPressMs;
  }, [interactionCapabilities.touchDrag.longPressMs]);

  const leafIds: ReadonlyArray<string> = React.useMemo(
    (): ReadonlyArray<string> => readLeafNodeIds(layout),
    [layout],
  );
  // Prune the MRU focus history whenever the live leaf-id set changes so a pane
  // removed from the tree is never returned by the focus-current-or-last toggle.
  React.useEffect((): void => {
    controller.updateFocusHistory(
      (history: FocusHistory): FocusHistory =>
        pruneFocusHistory(history, leafIds),
    );
  }, [controller, leafIds]);
  // A controlled value is any prop that is not `undefined`; a controlled
  // `null` means "nothing focused" / "nothing maximized" and is honoured.
  const activeFocusedLeafId: string | null =
    focusedLeafId !== undefined ? focusedLeafId : internalFocusedLeafId;
  const controlledMaximizedLeafId: string | null =
    maximizedLeafId !== undefined ? maximizedLeafId : internalMaximizedLeafId;
  // A lift belongs to the drag, a maximize to its workspace: while a pane is
  // held over a workspace, its whole tree is drawn. Lifting the maximized pane
  // (or a tab of its group) lifts the maximize (reported once, by the lift
  // effect below); a pane carried in on a spring-loaded tab lifts the
  // destination's maximize with the arrival (the wrapper's step, seeded in the
  // claim that starts the rearm). While the drag owns the frame no pane is
  // drawn maximized, and the pane the lift took the maximize from stays its
  // group's shown tab. A drag changes a maximize only where it leaves a pane:
  // a drop, or a carry that landed, keeps the tree open; any other end draws
  // the maximize again from its first settling frame (`liftGiveBack`).
  const liftRestoredLeafId: string | null =
    liftRecord?.workspaceId === paneWorkspaceId ? liftRecord.leafId : null;
  const liftCarriedLeafIds: ReadonlyArray<string> =
    liftRestoredLeafId != null && liftRecord != null ? liftRecord.carriedLeafIds : EMPTY_LEAF_IDS;
  const isLiftOfMaximized: boolean = dragLiftsMaximized(layout, dragState, controlledMaximizedLeafId);
  const isRearmPendingHere: boolean = pendingSpringLoadRearm?.workspaceId === paneWorkspaceId;
  // A host that keeps a maximize the carry's step lifted (it ignores the
  // reports) still sees the whole tree while the pane is held: the carry lifts
  // what is drawn here.
  const isCarryOverHeldMaximize: boolean =
    isRearmPendingHere &&
    liftRestoredLeafId == null &&
    isMaximizeEnabled &&
    controlledMaximizedLeafId != null &&
    findLeafById(layout, controlledMaximizedLeafId) != null;
  const liftMaximizedLeafId: string | null =
    liftRestoredLeafId ?? (isLiftOfMaximized || isCarryOverHeldMaximize ? controlledMaximizedLeafId : null);
  // While the drag owns the frame nothing is drawn maximized: the lift, and,
  // while a pane is held (or carried on), a maximize a command or the host
  // makes meanwhile (it is drawn once the drag ends). A settle with no lift
  // here draws the maximize it arrives with: a tab drop that follows its pane
  // into a maximized workspace shows that maximize from its first frame.
  const isPaneHeldHere: boolean = dragState.phase === "dragging" || isRearmPendingHere;
  const isFrameOwnedByDrag: boolean =
    (dragOwnsFrame(dragState) || isRearmPendingHere) &&
    (liftMaximizedLeafId != null || (isPaneHeldHere && controlledMaximizedLeafId != null));
  // How the drag ends here (none while a rearm is pending: the claim that
  // starts it carries the pane on), and what that end gives back. The carry's
  // own claim, settling here when its rearm was dropped (a release in that
  // window), is no host claim: the carried pane stays where it landed.
  const liftEnd: TilingLiftEnd | null = liftEndOf({
    settling: dragState.phase === "settling",
    outcome: dragState.phase === "settling" ? dragState.outcome : undefined,
    rearmPending: pendingSpringLoadRearm != null,
    carryClaimHere: carryClaimWorkspaceId === paneWorkspaceId,
  });
  const liftEndGiveBack: string | null =
    liftEnd != null && dragState.phase === "settling"
      ? liftGiveBack({
          end: liftEnd,
          lifted: liftRestoredLeafId,
          held: controlledMaximizedLeafId,
          layout,
          carriedLeafIds: liftCarriedLeafIds,
          heldLeafIds: heldLeafIdsOf(layout, dragState.sourceLeafId, dragState.subject),
          maximizeEnabled: isMaximizeEnabled,
        })
      : null;
  const drawnMaximizeValue: string | null =
    liftEndGiveBack ?? (isFrameOwnedByDrag ? null : controlledMaximizedLeafId);
  // A maximized id that no longer maps to a leaf of the tree (any group
  // member: maximizing a hidden member shows it) is stale: drawn as restored,
  // and reported once (see the stale-value effect below).
  const activeMaximizedLeafId: string | null =
    isMaximizeEnabled &&
    drawnMaximizeValue != null &&
    findLeafById(layout, drawnMaximizeValue) != null
      ? drawnMaximizeValue
      : null;
  // The tab a group shows for the lift's maximize while the drag owns the frame.
  const dragShownTabLeafId: string | null =
    isMaximizeEnabled && isFrameOwnedByDrag && liftMaximizedLeafId != null && findLeafById(layout, liftMaximizedLeafId) != null
      ? liftMaximizedLeafId
      : null;
  // The layout as drawn: a maximized group member is the group's shown member.
  const layoutForPaneTabs: TilingLayoutNode = React.useMemo(
    (): TilingLayoutNode =>
      layoutWithMaximizedGroupMember(layout, activeMaximizedLeafId ?? dragShownTabLeafId),
    [activeMaximizedLeafId, dragShownTabLeafId, layout],
  );
  // The numbered panes, in slot order (a group gives its shown member): the
  // list the router counts, so a tab, a switcher card and `paneOrdinal` show
  // the number `focus-jump` acts on.
  const paneTabLeafIds: ReadonlyArray<string> = React.useMemo(
    (): ReadonlyArray<string> => readNumberedPaneIds(layout, activeMaximizedLeafId ?? dragShownTabLeafId),
    [activeMaximizedLeafId, dragShownTabLeafId, layout],
  );
  // The drawn leaf of each tile (a wrapper carries its TILE id).
  const drawnLeafOfTile: ReadonlyMap<string, string> = React.useMemo(
    (): ReadonlyMap<string, string> => {
      const byTile: Map<string, string> = new Map<string, string>();
      for (const leafId of paneTabLeafIds) {
        const drawnLeaf: TilingLeafNode | null = findLeafById(layoutForPaneTabs, leafId);
        if (drawnLeaf != null) {
          byTile.set(drawnLeaf.tileId, leafId);
        }
      }
      return byTile;
    },
    [layoutForPaneTabs, paneTabLeafIds],
  );
  // Development check of custom pane roots: one state per mount.
  const paneRootCheckRef = React.useRef<PaneRootCheckState>(createPaneRootCheckState());
  React.useEffect((): (() => void) => {
    const state: PaneRootCheckState = paneRootCheckRef.current;
    return (): void => {
      disposePaneRootCheck(state);
    };
  }, []);
  // Set mode, arriving at a workspace: a controlled value the host did not
  // change in this render (inherited) is replaced by what the workspace last
  // drew, where that can still be drawn. Where it remembers no focus, a focus
  // on screen there is kept (`null` included) and a stale one gets the first
  // pane. A maximize is never carried into a workspace: where it remembers
  // none (or the pane left its tree), nothing is maximized. `undefined`: no
  // arrival rule.
  const arrivalMaximizedLeafId: string | null | undefined = React.useMemo(
    (): string | null | undefined => arrivalMaximize(workspaceArrival, maximizedLeafId, layout),
    [layout, maximizedLeafId, workspaceArrival],
  );
  const arrivalFocusedLeafId: string | null | undefined = React.useMemo(
    (): string | null | undefined =>
      arrivalFocus({
        arrival: workspaceArrival,
        focus: focusedLeafId,
        layout,
        arrivalMaximize: arrivalMaximizedLeafId,
        drawnMaximize: activeMaximizedLeafId,
        maximizeEnabled: isMaximizeEnabled,
      }),
    [activeMaximizedLeafId, arrivalMaximizedLeafId, focusedLeafId, isMaximizeEnabled, layout, workspaceArrival],
  );
  // A stale value (an id the renderer cannot draw) is reported once per (kind,
  // id, workspace) by the effect below; the focus report keeps the pane it
  // named, so a host that does not apply it sees the same layout afterwards.
  // The focus record is written only by that effect, when it changes: the
  // render reads what the last commit recorded, the effect the newest.
  const [reportedStaleFocus, setReportedStaleFocus, reportedStaleFocusRef] = useMirroredState<{
    readonly key: string;
    readonly replacement: string | null;
  } | null>(null);
  const reportedStaleMaximizeRef = React.useRef<string | null>(null);
  const staleFocusKey: string | null =
    focusedLeafId != null ? `${paneWorkspaceId}\u0000${focusedLeafId}` : null;
  const keptFocusReplacement: string | null =
    reportedStaleFocus != null && reportedStaleFocus.key === staleFocusKey
      ? reportedStaleFocus.replacement
      : null;
  // A focus is stale when it names no pane on screen. The replacement is what
  // the renderer focuses for itself: on arriving at a workspace, the pane the
  // arrival rule names; while the same stale id is held, the pane already
  // reported; else the first pane in reading order. While a focus is stale
  // (or, uncontrolled, not chosen yet) the fold plan reads the replacement, so
  // an echo host never paints a frame it will change.
  const focusReplacementLeafId: string | null = staleFocusReplacement(
    paneTabLeafIds,
    arrivalFocusedLeafId,
    keptFocusReplacement,
  );
  const isFocusLive: boolean =
    activeFocusedLeafId != null && paneTabLeafIds.includes(activeFocusedLeafId);
  const foldFocusLeafId: string | null = isFocusLive
    ? activeFocusedLeafId
    : focusedLeafId === null
      ? null
      : focusReplacementLeafId;
  // The fold order (`engine/fold-order.ts`): the panes a folding layout keeps
  // open first, by tile, apart from the focus history. The layout is drawn
  // with the focus first, then the controller's list; every focus moves its
  // pane to the list's front (never resetting it, so the panes open behind it
  // stay open), and a drop sets the list to the order its preview was laid
  // out with, in the step that commits the tree.
  const foldFocusTileId: string | null =
    foldFocusLeafId == null ? null : (findLeafById(layout, foldFocusLeafId)?.tileId ?? null);
  const foldOrder: ReadonlyArray<string> = controllerState.foldOrder;
  const drawnFoldOrder: ReadonlyArray<string> = React.useMemo(
    (): ReadonlyArray<string> =>
      foldFocusTileId == null ? foldOrder : foldOrderToFront(foldOrder, foldFocusTileId),
    [foldFocusTileId, foldOrder],
  );
  // The focus moved to the list's front is stored as the very array this render
  // drew with, so the next render draws the same order object and lays nothing
  // out again. (Where the list moved meanwhile, the focus goes to its front.)
  // Without `config.fold` nothing is stored: a renderer that never folds makes
  // no extra commit after a focus change (a pane's own layout effects in a
  // moving commit see the same commits as before folds reached the drag).
  const isFoldConfigured: boolean = Boolean(config.fold);
  React.useEffect((): void => {
    if (isFoldConfigured && foldFocusTileId != null) {
      controller.setFoldOrder((order: ReadonlyArray<string>): ReadonlyArray<string> =>
        order === foldOrder ? drawnFoldOrder : foldOrderToFront(order, foldFocusTileId),
      );
    }
  }, [controller, drawnFoldOrder, foldFocusTileId, foldOrder, isFoldConfigured]);
  // Folding (`config.fold`): where a split can't fit both floors it folds into
  // a spine. Derived from the measured viewport and the fold order every
  // render, never written into the layout. Off while a pane is maximized and
  // before the viewport is measured (a server render lays out unfolded, as
  // before). A live drag draws each of its layouts with the order placement
  // laid it out with (`order`).
  const resolveFoldPlanFor = React.useCallback(
    (
      tree: TilingLayoutNode,
      order: ReadonlyArray<string> = drawnFoldOrder,
      tileSizingOverride: FrozenTileSizingMap | undefined = activeTileSizing,
    ): TilingFoldPlan | null => {
      if (
        !config.fold ||
        activeMaximizedLeafId != null ||
        viewportSize.width <= 1 ||
        viewportSize.height <= 1
      ) {
        return null;
      }
      return resolveFoldLayoutInOrder(
        tree,
        { x: 0, y: 0, width: viewportSize.width, height: viewportSize.height },
        config,
        order,
        tileSizingOverride,
      );
    },
    [
      activeTileSizing,
      drawnFoldOrder,
      activeMaximizedLeafId,
      config,
      viewportSize.height,
      viewportSize.width,
    ],
  );
  const layoutFoldPlan: TilingFoldPlan | null = React.useMemo(
    (): TilingFoldPlan | null => resolveFoldPlanFor(layout),
    [layout, resolveFoldPlanFor],
  );
  // Hit-testing, overlays and drag read the panes where they are drawn: with
  // folds, the open panes only (a pane on a spine has no footprint).
  const leafFootprintsById: ReadonlyMap<string, TilingPaneFootprint> =
    React.useMemo(
      (): ReadonlyMap<string, TilingPaneFootprint> =>
        layoutFoldPlan != null
          ? new Map<string, TilingPaneFootprint>(
              [...layoutFoldPlan.leaves].map(
                ([leafId, rect]: [string, TilingRect]): [
                  string,
                  TilingPaneFootprint,
                ] => [
                  leafId,
                  {
                    left: rect.x,
                    top: rect.y,
                    width: rect.width,
                    height: rect.height,
                  },
                ],
              ),
            )
          : footprintsByLeafId(
              collectLeafFootprints(
                layout,
                0,
                0,
                viewportSize.width,
                viewportSize.height,
                config,
                activeTileSizing,
              ),
            ),
      [activeTileSizing, config, layout, layoutFoldPlan, viewportSize.height, viewportSize.width],
    );
  const paneStripTabs: ReadonlyArray<TilingPaneTab> = React.useMemo(
    (): ReadonlyArray<TilingPaneTab> =>
      paneTabLeafIds.map((leafId: string, index: number): TilingPaneTab => {
        const leaf: TilingLeafNode | null = findLeafById(
          layoutForPaneTabs,
          leafId,
        );
        const tile: TilingTile | undefined =
          leaf != null ? resolveTile(tiles, leaf.tileId) : undefined;
        const group: TilingGroupNode | null = findGroupContainingLeaf(
          layout,
          leafId,
        );
        return {
          leafId,
          tileId: leaf?.tileId ?? leafId,
          title: tile?.title ?? leafId,
          active: leafId === activeFocusedLeafId,
          maximized: leafId === activeMaximizedLeafId,
          ordinal: index + 1,
          groupId: group?.id ?? null,
          memberCount: group?.members.length ?? 1,
        };
      }),
    [
      activeFocusedLeafId,
      activeMaximizedLeafId,
      layout,
      layoutForPaneTabs,
      paneTabLeafIds,
      tiles,
    ],
  );
  const paneTabs: ReadonlyArray<PaneTabDescriptor> = React.useMemo(
    (): ReadonlyArray<PaneTabDescriptor> =>
      paneStripTabs.map((tab: TilingPaneTab): PaneTabDescriptor => {
        const tile: TilingTile | undefined = resolveTile(tiles, tab.tileId);
        return {
          leafId: tab.leafId,
          title: tab.title,
          accent: tile?.accent ?? "cyan",
        };
      }),
    [paneStripTabs, tiles],
  );
  const showPaneTabStrip: boolean =
    isPaneSwitchingEnabled &&
    paneStripTabs.length > 0 &&
    (showTabStripMode === true ||
      (showTabStripMode === "maximized" && activeMaximizedLeafId != null));
  // Focused tile + its current accent — the target the top-bar accent picker
  // recolors. Null when nothing is focused or the focused leaf has no tile.
  const focusedTileAccentTarget: {
    tileId: string;
    accent: TilingTileAccent;
  } | null = React.useMemo(() => {
    if (activeFocusedLeafId == null) {
      return null;
    }
    const leaf: TilingLeafNode | null = findLeafById(
      layout,
      activeFocusedLeafId,
    );
    if (leaf == null) {
      return null;
    }
    const tile: TilingTile | undefined = resolveTile(tiles, leaf.tileId);
    if (tile == null) {
      return null;
    }
    return { tileId: leaf.tileId, accent: tile.accent ?? "cyan" };
  }, [activeFocusedLeafId, layout, tiles]);
  const tabStripAccentPicker: PaneTabStripAccentPicker | null =
    React.useMemo(() => {
      if (onTileAccentChange == null || focusedTileAccentTarget == null) {
        return null;
      }
      const targetTileId: string = focusedTileAccentTarget.tileId;
      return {
        activeAccent: focusedTileAccentTarget.accent,
        onSelect: (accent: TilingTileAccent): void =>
          onTileAccentChange(targetTileId, accent),
      };
    }, [focusedTileAccentTarget, onTileAccentChange]);
  // Theme switcher config for the top bar — present only when the consumer wires
  // `onThemeChange` (controlled `themeId`). Mirrors the accent-picker pattern:
  // the active theme id (for the active-chip highlight) + a commit callback.
  const tabStripThemePicker: PaneTabStripThemePicker | null =
    React.useMemo(() => {
      if (onThemeChange == null) {
        return null;
      }
      return {
        activeThemeId: theme.id,
        onSelect: onThemeChange,
      };
    }, [onThemeChange, theme.id]);
  const showPaneLabChrome: boolean =
    isPaneSwitchingEnabled &&
    showTabStripMode === true &&
    (tabStripThemePicker != null ||
      tabStripAccentPicker != null ||
      showContentToggle);
  // TRUE live reflow: in live mode the rendered tree IS the derived candidate
  // tree (the destination physically reorganizes to the post-drop result), NOT a
  // frozen tree with a projected shadow. Recomputed only when the resolved
  // (target leaf, zone, action) triple changes — always from the ORIGINAL prop
  // `layout`, so zone jitter cannot accumulate and the committed tree equals the
  // last candidate (no release-time jump). Preview mode keeps the prop layout and
  // paints the projected overlays on top (System A/B). See drag-machine.ts.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- removing it changes the built output; it goes with its comment in its own change
  const resolvedTargetLeafId: string | null =
    presentationDropState?.leafId ?? null;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- as above
  const resolvedTargetZone: TilingLeafDropZone | null =
    presentationDropState?.zone ?? null;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- as above
  const resolvedTargetAction: TilingDropState["action"] | null =
    presentationDropState?.action ?? null;
  // The leaf whose slot the dragged pane lands in for the resolved target (the
  // target leaf for a swap / group-merge, the source leaf for an edge-insert).
  const landingLeafId: string | null = resolveDragLandingLeafId(
    presentationSourceLeafId,
    presentationDropState,
    dragSubject,
  );
  // ── The held drag (live mode) ────────────────────────────────────────────
  // Past the pickup threshold the REAL pane is lifted and drawn where the
  // pointer holds it, in a wrapper of its own laid out where it was picked up.
  // While the pointer is over its home (its place at the lift), its place is
  // open and every other pane is where it was; elsewhere the others close the
  // gap (the tree without it), and give the room back whenever the pointer
  // comes back home. The drop preview decides what else moves:
  // - "indicator": a drop indicator marks the exact rect the pane will land
  //   in; with `dragPreviewMakesRoom` the others also make room there (the
  //   tree with the pane in that slot, its place kept empty).
  // - "snap": once the pointer is well inside a landing slot the pane itself
  //   settles into it and the others make room; it stays there while the
  //   pointer is in that slot and the drop under it is the same.
  const isLiveDragging: boolean =
    liveDragModeEnabled && dragState.phase === "dragging";
  const dragSourceTileId: string | null =
    dragSourceLeafId == null
      ? null
      : (findLeafById(layout, dragSourceLeafId)?.tileId ?? null);
  const committableDropState: TilingDropState | null =
    dropState != null &&
    dragSourceLeafId != null &&
    isCommittableTarget(dropState, dragSourceLeafId)
      ? dropState
      : null;
  const isSnapPreview: boolean = dragPreview === "snap";
  // ── The drag's hit (`@n-uf/placement/tiling`'s `tilingDrag(...).hit`) ──────
  // Built ONCE at the lift, on one layout fixed for the whole drag: the lift
  // for the indicator (it marks places over the layout as it was, the pane's
  // place open), the base for snap to slot and `dragPreviewMakesRoom` (they
  // draw the held place landed). Its parts (group tab strips, host drop
  // elements) are declared geometry, measured once here from the DOM as it
  // stands at the lift; nothing is measured again during the drag. Each
  // pointer sample goes through motion's drag intent with the hit's own
  // options, and the hit reads the frame back: the held place (home
  // included), the refused one, and the indicator's mark.
  const dragHitBasis: TilingBasis =
    liveDragModeEnabled && (isSnapPreview || dragPreviewMakesRoom) ? "base" : "lift";
  // Each rail's scroll offset as drawn now (0 where it does not scroll): the
  // drag's hit reads it at every read, for the rails of the frame drawn for the
  // hold (the lift, the base or `after(held)`), keyed by the fold's `id`, so a
  // point over a scrolled rail names the pane drawn there.
  const readRailOffset = React.useCallback(
    (rail: SplitFoldGeometry<string>): number => {
      const element: HTMLElement | null = rail.id == null ? null : drawnRailElementOf(viewportRef.current, rail.id);
      return element == null ? 0 : railScrollOffsetOf(element, rail.axis);
    },
    [],
  );
  // This render's inputs: the render checks the hit against them, and a pointer
  // event's `ensureDragHit` (the committed render's, through
  // `controllerHostRef`) builds it from them.
  const dragHitInputs: DragHitInputs = React.useMemo(
    (): DragHitInputs => ({
      layout,
      config,
      tiles: activeTileSizing,
      width: viewportSize.width,
      height: viewportSize.height,
      basis: dragHitBasis,
      preview: dragPreview,
      geometry: interactionCapabilities.dropHitZoneGeometry,
      gated: rearrangeGatedLeafIds,
      grouping: isGroupingEnabled,
      groupOnDrop: interactionCapabilities.grouping.groupOnDrop,
      footprints: leafFootprintsById,
      foldOrder: drawnFoldOrder,
    }),
    [
      activeTileSizing,
      interactionCapabilities.grouping.groupOnDrop,
      layout,
      config,
      viewportSize.width,
      viewportSize.height,
      dragHitBasis,
      dragPreview,
      interactionCapabilities.dropHitZoneGeometry,
      rearrangeGatedLeafIds,
      isGroupingEnabled,
      leafFootprintsById,
      drawnFoldOrder,
    ],
  );
  // A pane carried in on a spring-loaded tab: the lift its rearm started (its
  // anchor) and the tiles it carries. That lift is laid out Open first.
  const carriedArrivalRef = React.useRef<{ readonly anchor: TilingPaneFootprint; readonly tiles: ReadonlyArray<string> } | null>(null);
  // The drag's hit session with its lift: state the render draws from, and a
  // mirror the pointer handlers build on. A handler sets it only when another
  // session comes (a lift, a rearm, a rebuild on a new tree, size or config),
  // never per pointer sample: a sample is read by the session in place.
  const [dragHit, setDragHit, dragHitRef] = useMirroredState<DragHitHold | null>(null);
  // The machine's anchor of the lift running now (`null` with none): a session
  // built at another lift (an earlier drag, or this one before a rearm) is not
  // this lift's.
  const dragAnchor: TilingPaneFootprint | null = dragState.phase === "dragging" ? dragState.anchorFootprint : null;
  const ensureDragHit = (
    sourceLeafId: string,
    subject: DragSubject | undefined,
    anchor: TilingPaneFootprint | null,
  ): DragHitSession | null => {
    // A pickup lifts the layout as drawn; a pane carried in lifts Open first.
    // The hit reads each rail's offset as drawn, at every read.
    const carried = carriedArrivalRef.current;
    const arrival: boolean = carried != null && anchor != null && carried.anchor === anchor;
    const inputs: DragHitInputs = {
      ...dragHitInputs,
      railOffset: readRailOffset,
      ...(arrival && carried != null
        ? {
            carried: carried.tiles,
            ...(config.fold ? { foldOrder: carriedArrivalFoldOrder(dragHitInputs, sourceLeafId, subject, carried.tiles) } : {}),
          }
        : {}),
    };
    const mirrored: DragHitHold | null = dragHitRef.current;
    const known: DragHitHold | null = anchor == null || mirrored?.lift.anchor === anchor ? mirrored : null;
    let lift: DragLift | null = known?.lift ?? null;
    const session: DragHitSession | null = nextDragHitSession(
      known?.session ?? null,
      inputs,
      sourceLeafId,
      subject,
      (): TilingDragPartGeometry => {
        // A new lift: measured now, with its parts, and kept for the whole lift.
        const frame: ViewportClientFrame = viewportClientFrame();
        lift = { anchor, frame, handle: pressHandleRef.current?.rect ?? null };
        return inputs.grouping ? measureDragPartGeometry(measurementPort, inputs, frame) : {};
      },
    );
    if (session !== (known?.session ?? null)) {
      setDragHit(session == null || lift == null ? null : { session, lift });
    }
    return session;
  };
  // The drag's hit and its lift as this render draws them: the lift's session,
  // checked against this render's inputs (rebuilt on a new tree, size or
  // config, from the lift's part measures: nothing is measured here). While a
  // drop settles, the session it was drawn with, kept until idle.
  const dragHitShown: DragHitHold | null = React.useMemo((): DragHitHold | null => {
    if (dragState.phase === "settling") {
      return dragHit;
    }
    if (dragAnchor == null || dragSourceLeafId == null || dragHit == null || dragHit.lift.anchor !== dragAnchor) {
      return null;
    }
    const unbuilt: { another: boolean } = { another: false };
    const session: DragHitSession | null = nextDragHitSession(
      dragHit.session,
      dragHitInputs,
      dragSourceLeafId,
      dragSubject,
      (): TilingDragPartGeometry => {
        // Another source or subject: not this session's drag, built by the layout effect below.
        unbuilt.another = true;
        return dragHit.session.parts;
      },
    );
    if (unbuilt.another || session == null) {
      return null;
    }
    return session === dragHit.session ? dragHit : { session, lift: dragHit.lift };
  }, [dragAnchor, dragHit, dragHitInputs, dragSourceLeafId, dragState.phase, dragSubject]);
  /** One more read at the pointer where it is now (after an open, a rebuild or a rail step). */
  const readSpineAgain = (): void => {
    const client: DragMachinePoint | null = lastDragClientPointRef.current;
    if (client != null) {
      controller.input.processPointerSample(client);
    }
  };
  // What the render drew becomes the drag's: a session it rebuilt is set once
  // (the next sample builds on it, not again on the old one) and read at once
  // at the last pointer point, as an open is, so the frame painted is the one
  // of its first read, not the old session's hold; a lift no handler built a
  // session for (one that resolves no target) gets one here, measured before
  // paint.
  React.useLayoutEffect((): void => {
    if (dragAnchor == null || dragSourceLeafId == null) {
      return;
    }
    if (dragHitShown == null) {
      ensureDragHit(dragSourceLeafId, dragSubject, dragAnchor);
    } else if (dragHitShown !== dragHit && dragHitRef.current === dragHit) {
      setDragHit(dragHitShown);
      readSpineAgain();
    }
  });
  const dragHitNow: DragHitSession | null = dragHitShown?.session ?? null;
  // While a drag is in flight (or settling its commit), drawn geometry uses
  // the session's lift-frozen tile sizing snapshot so shown always equals
  // landed; at rest it immediately reads the latest active-layout live sizing.
  const drawnTileSizing: FrozenTileSizingMap | undefined =
    dragHitNow != null ? dragHitNow.tiles : activeTileSizing;
  // The lift the hit was built at: where the lifted wrapper is laid out and whether it draws a title bar.
  const dragLift: DragLift | null = dragHitShown?.lift ?? null;
  // The still panes, for a commit tree made without the drag's own drag.
  const dragStill: (tile: string) => boolean = tilingStillTiles(layout, rearrangeGatedLeafIds);
  // The preview overlays draw the tree a release commits: for a held place, the
  // hit's `after(place).tree` from the very drag the commit takes it from.
  const projectedDropLayout: TilingLayoutNode | null = React.useMemo(
    (): TilingLayoutNode | null =>
      deriveDropPreviewTree({
        layout,
        sourceLeafId: dragSourceLeafId,
        target: dropState,
        subject: dragSubject,
        container: viewportSize,
        config,
        tiles: drawnTileSizing,
        drag: dragHitNow?.drag ?? null,
        still: dragStill,
      }),
    // `dragStill` follows `layout` and the gated leaves, which key it here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dragSourceLeafId, dragSubject, dropState, layout, viewportSize, config, drawnTileSizing, dragHitNow, rearrangeGatedLeafIds],
  );
  // While the hit holds home (the pane's place at the lift, or a place whose
  // release gives the lift back), the layout is the one at the lift.
  const dragHomeHeld: boolean =
    isLiveDragging && dragState.phase === "dragging" && dragState.atHome;
  // The drag as placement's `tilingDrag` lays it out, over hypr-tiling's own
  // tree adapter: the hit's, fixed for the drag.
  const liveDragHit: DragHitSession | null = isLiveDragging && dragSourceLeafId != null ? dragHitNow : null;
  const liveTilingDrag: TilingDrag<TilingDragTree, string> | null = liveDragHit?.drag ?? null;
  // What the frame draws follows the basis the hit was built on at the lift, not a preview switched mid-drag.
  const shownBasis: TilingBasis = liveDragHit?.basis ?? dragHitBasis;
  // So does the preview: the pane settled in a slot, the indicator's mark and the swap wash are the lift's preview's.
  const shownSnap: boolean = (liveDragHit?.preview ?? dragPreview) === "snap";
  // The held place: home, the committable drop's, or none.
  const heldPlace: TilingHeld<string> | null = !isLiveDragging
    ? null
    : dragHomeHeld
      ? { kind: "home" }
      : (committableDropState?.place ?? null);
  const heldPlaceKey: string = dragHomeHeld ? "home" : dropTargetKey(committableDropState);
  const dragHeldLabel: string | undefined =
    dragState.phase !== "dragging"
      ? undefined
      : dragState.atHome
        ? "home"
        : committableDropState?.place != null && committableDropState.place.kind !== "home"
          ? `${committableDropState.place.kind}:${committableDropState.place.at}${committableDropState.place.kind === "beside" ? `:${committableDropState.place.side}` : committableDropState.place.kind === "join" && committableDropState.place.index !== undefined ? `:${committableDropState.place.index}` : ""}`
          : dropState?.blockedReason != null
            ? `refused:${dropState.blockedReason}`
            : "none";
  // A held swap, as `tilingDrag` lays it out: the pane's old place reopened
  // with the partner landed there. Snap draws it landed; the indicator keeps
  // the lift and draws the wash where the partner will go.
  const swapPreview: TilingSwapPreview | null = React.useMemo(
    (): TilingSwapPreview | null =>
      committableDropState != null && committableDropState.action === "swap" && !dragHomeHeld
        ? resolveTilingSwapPreview(liveTilingDrag, committableDropState.leafId)
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [liveTilingDrag, heldPlaceKey, dragHomeHeld],
  );
  // What a frame draws: the indicator, the lift for the whole drag; snap to
  // slot (and `dragPreviewMakesRoom`), `after(held)` from the first frame a
  // place is held, the lift at home, the base with nothing held. Each with the
  // fold order placement laid it out with, so what is drawn is what is hit.
  const liveDragDisplay: { readonly layout: TilingLayoutNode; readonly order: ReadonlyArray<string> | null } = React.useMemo(
    (): { readonly layout: TilingLayoutNode; readonly order: ReadonlyArray<string> | null } => {
      if (liveTilingDrag == null) {
        return { layout, order: null };
      }
      if (shownBasis === "lift" || heldPlace?.kind === "home") {
        return { layout, order: liveTilingDrag.lift.order };
      }
      const after: TilingAfter<TilingDragTree, string> | null = heldPlace == null ? null : liveTilingDrag.after(heldPlace);
      if (after != null && after.refusal == null && after.tree.layout != null) {
        return { layout: after.tree.layout, order: after.order };
      }
      return liveTilingDrag.base.tree.layout == null
        ? { layout, order: liveTilingDrag.lift.order }
        : { layout: liveTilingDrag.base.tree.layout, order: liveTilingDrag.base.order };
    },
    // `heldPlace` identity changes on every pointer move, so key on what
    // decides the tree instead — identical resolves are free.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layout, liveTilingDrag, shownBasis, heldPlaceKey],
  );
  // The pane is held (drawn in its lifted wrapper) for the whole drag except
  // while the snap preview has it settled into a slot in the tree.
  const isPaneHeld: boolean =
    isLiveDragging &&
    dragSourceTileId != null &&
    !(shownSnap && snappedTarget != null);
  // On a COMMIT settle the FSM has already left `dragging` (so `dragSourceLeafId`
  // is null), but `onLayoutChange(after(place).tree)` has not landed yet.
  // Hold the committed candidate for that frame so the display does NOT briefly
  // revert to the original (pre-drag) layout before the commit prop arrives —
  // that revert would otherwise make the survivors snap back then forward (a
  // release-time jump). Keeping the seated candidate means the committed tree
  // equals the last dragging frame: survivors are already in place, so the
  // commit shows zero survivor motion (correct — they glided when the slot
  // opened). A CANCEL settle deliberately does NOT take this branch, so the
  // display falls back to the original `layout` and the survivors glide back to
  // re-accommodate the restored source.
  const settlingCommitCandidate: TilingAfter<TilingDragTree, string> | null =
    React.useMemo((): TilingAfter<TilingDragTree, string> | null => {
      if (
        !liveDragModeEnabled ||
        dragState.phase !== "settling" ||
        dragState.outcome !== "commit" ||
        dragState.resolvedTarget == null
      ) {
        return null;
      }
      return deriveDropCommit({
        layout,
        sourceLeafId: dragState.sourceLeafId,
        target: dragState.resolvedTarget,
        subject: dragState.subject,
        container: viewportSize,
        config,
        tiles: drawnTileSizing,
        // The drag the frame drew the held place with (kept until idle).
        drag: dragHitNow?.drag ?? null,
        still: dragStill,
        foldOrder: drawnFoldOrder,
        groupOnDrop: interactionCapabilities.grouping.groupOnDrop,
      });
      // `dragStill` follows `layout` and the gated leaves.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dragState, layout, liveDragModeEnabled, viewportSize, config, drawnTileSizing, rearrangeGatedLeafIds, dragHitNow, interactionCapabilities.grouping.groupOnDrop]);
  // How a drag that commits no tree ends under a fold: a carry that is
  // cancelled opens the carried pane, and a release that places nothing after
  // a park opened a spine keeps what was drawn; Escape undoes every open. From
  // the settling frame on (the settle step stores the same order).
  const settlingCarriedEndOrder: ReadonlyArray<string> | null = React.useMemo(
    (): ReadonlyArray<string> | null =>
      liveDragModeEnabled && dragState.phase === "settling" && dragState.outcome === "cancel"
        ? cancelledEndOrderOf(dragHit)
        : null,
    [dragHit, dragState, liveDragModeEnabled],
  );
  // Claimed settle: hold the gap-closed tree (source already detached) so the
  // leaf does not flash back while the host's synchronous `onExternalDrop`
  // layout update lands. A no-op if the host already removed it in the same
  // tick.
  const settlingClaimedHold: TilingLayoutNode | null =
    liveDragModeEnabled &&
    dragState.phase === "settling" &&
    dragState.outcome === "claimed"
      ? // A claim takes what the drag moved: the pane, or its whole group.
        detachDragSubject(layout, dragState.sourceLeafId, dragState.subject)
      : null;
  const displayLayout: TilingLayoutNode =
    isLiveDragging && dragSourceLeafId != null
      ? liveDragDisplay.layout
      : (settlingCommitCandidate?.tree.layout ?? settlingClaimedHold ?? layout);
  // The fold order the drawn layout is laid out with: the live drag's layout's
  // own, a committing settle's `after.order`, a cancelled carry's end order;
  // else (null) the fold order the layout is drawn with at rest.
  const displayFoldOrder: ReadonlyArray<string> | null =
    isLiveDragging && dragSourceLeafId != null
      ? liveDragDisplay.order
      : settlingCommitCandidate != null
        ? settlingCommitCandidate.order
        : settlingClaimedHold == null
          ? settlingCarriedEndOrder
          : null;
  // The splits, master-stacks and group on the way to the maximized pane in
  // the tree as drawn: each draws it over its whole box, in place.
  const maximizePathIds: ReadonlySet<string> = React.useMemo(
    (): ReadonlySet<string> =>
      activeMaximizedLeafId == null ? EMPTY_IDS : maximizePathOf(displayLayout, activeMaximizedLeafId),
    [activeMaximizedLeafId, displayLayout],
  );
  // Each kept-order list's place in the tree as drawn (the record's places).
  const keptOrderPlaces: ReadonlyMap<string, string> = React.useMemo(
    (): ReadonlyMap<string, string> => keptOrderPlacesOf(displayLayout),
    [displayLayout],
  );
  // The folds of the tree as drawn (the live drag's reflowed tree while one
  // runs), by split id.
  const displayFoldPlan: TilingFoldPlan | null = React.useMemo(
    (): TilingFoldPlan | null =>
      displayLayout === layout && displayFoldOrder == null && drawnTileSizing === activeTileSizing
        ? layoutFoldPlan
        : resolveFoldPlanFor(displayLayout, displayFoldOrder ?? undefined, drawnTileSizing),
    [activeTileSizing, displayFoldOrder, displayLayout, drawnTileSizing, layout, layoutFoldPlan, resolveFoldPlanFor],
  );
  // What the tree reads from the plan as it draws (folds, rails, fitted
  // ratios), and each sideways fold's preview: its folded side is drawn from
  // the plan once it has turned, so the pane a swipe pulls in is already laid
  // out as it will be open. One plan per sideways fold, none where nothing
  // folds; each is the drawn plan's layout with the fold's target first.
  const displayFoldLookup: FoldLookup = React.useMemo(
    (): FoldLookup => foldLookupOf(displayFoldPlan, foldPreviewsOf(displayFoldPlan)),
    [displayFoldPlan],
  );
  // While a pane is maximized nothing folds (the plan is off), yet what it
  // covers keeps its box at rest: the tree is drawn from the plan it has at
  // rest. The splits on the way draw the maximized pane over their box and
  // read only their decision at rest from it.
  const maximizeRestFoldLookup: FoldLookup | null = React.useMemo(
    (): FoldLookup | null => {
      if (
        activeMaximizedLeafId == null ||
        !config.fold ||
        viewportSize.width <= 1 ||
        viewportSize.height <= 1
      ) {
        return null;
      }
      const viewport: TilingRect = { x: 0, y: 0, width: viewportSize.width, height: viewportSize.height };
      const plan: TilingFoldPlan = resolveFoldLayoutInOrder(displayLayout, viewport, config, drawnFoldOrder, drawnTileSizing);
      return foldLookupOf(plan, foldPreviewsOf(plan));
    },
    [activeMaximizedLeafId, config, displayLayout, drawnFoldOrder, drawnTileSizing, viewportSize.height, viewportSize.width],
  );
  const foldBySplitId: ReadonlyMap<string, TilingFold> | null = displayFoldLookup.foldBySplitId;
  // While the pane is held, a leaf of the display tree that carries it (the
  // slot the others made room around, or a root leaf with nothing to close
  // over) is its kept place: painted empty, so the pane shows only once.
  const heldSlotLeafId: string | null =
    isPaneHeld && dragSourceTileId != null
      ? (findLeafByTileId(displayLayout, dragSourceTileId)?.id ?? null)
      : null;
  const groupTabStripOptions: ResolvedTilingGroupTabStripOptions =
    interactionCapabilities.grouping.groupTabStrip;
  const dragLandingGroupStrip: DragLandingGroupStrip = React.useMemo(
    (): DragLandingGroupStrip => ({
      visible: interactionCapabilities.grouping.showGroupTabStrip,
      heightPx: tabStripRenderedHeight(groupTabStripOptions.height, false),
      placement: groupTabStripOptions.placement,
    }),
    [
      interactionCapabilities.grouping.showGroupTabStrip,
      groupTabStripOptions.height,
      groupTabStripOptions.placement,
    ],
  );
  // The indicator: the mark, a region of the lift layout (the target's half
  // for a side, its outline for a swap or a join), never a landed rect; with
  // `dragPreviewMakesRoom` (the base drawn landed) the landing itself.
  const dropIndicatorRect: TilingRect | null = !isPaneHeld || shownSnap || dragSourceLeafId == null
    ? null
    : shownBasis === "lift"
      ? (committableDropState?.mark?.rect ?? null)
      : heldPlace != null && heldPlace.kind !== "home" && liveTilingDrag != null
        ? liveTilingDrag.after(heldPlace).landing
        : null;
  // Where the lifted wrapper is laid out (viewport layout px): the pane's
  // place at the lift, at its lift size; and the grab offset the pointer holds
  // it by (layout px). The footprint and the offset are client px measured at
  // the press, so they are converted through the viewport's frame then.
  // A dragged group is held as its frame (strip and active pane): `layoutRect`
  // is the frame, `leafRect` the active pane inside it (beside the strip).
  const liftedGroupStripPx: number =
    dragSubjectGroup != null &&
    dragLandingGroupStrip.visible &&
    dragSubjectGroup.members.length >= 2
      ? dragLandingGroupStrip.heightPx
      : 0;
  const liftGeometry: {
    readonly tileId: string;
    readonly layoutRect: TilingRect;
    readonly leafRect: TilingRect;
    readonly grab: DragMachinePoint;
    /** Where the held frame's title bar ends (layout px from its top), or `null`: no title bar. */
    readonly titleBottom: number | null;
  } | null = React.useMemo(() => {
    if (!isLiveDragging || dragState.phase !== "dragging" || dragSourceTileId == null || dragLift == null) {
      return null;
    }
    // The viewport's frame as the lift measured it.
    const frame: ViewportClientFrame = dragLift.frame;
    const topLeft: DragMachinePoint = clientToViewportPoint(frame, {
      x: dragState.anchorFootprint.left,
      y: dragState.anchorFootprint.top,
    });
    const layoutRect: TilingRect = {
      x: topLeft.x,
      y: topLeft.y,
      width: clientToViewportLength(frame, dragState.anchorFootprint.width),
      height: clientToViewportLength(frame, dragState.anchorFootprint.height),
    };
    const stripPx: number = Math.min(liftedGroupStripPx, layoutRect.height);
    const leafRect: TilingRect =
      stripPx <= 0
        ? layoutRect
        : {
            x: layoutRect.x,
            y: dragLandingGroupStrip.placement === "top" ? layoutRect.y + stripPx : layoutRect.y,
            width: layoutRect.width,
            height: layoutRect.height - stripPx,
          };
    // The handle the press picked it up by, against what is held, both in
    // client px as measured at the press (or the rearm); the pane's top in
    // the frame (under a group's strip) in client px too.
    const handle: TilingClientRectLike | null = dragLift.handle;
    const clientPerLayoutPx: number =
      layoutRect.height > 0 ? dragState.anchorFootprint.height / layoutRect.height : 1;
    const titleBottomClient: number | null =
      handle == null
        ? null
        : measureHeldTitleBar(
            {
              x: dragState.anchorFootprint.left,
              y: dragState.anchorFootprint.top,
              width: dragState.anchorFootprint.width,
              height: dragState.anchorFootprint.height,
            },
            { x: handle.left, y: handle.top, width: handle.width, height: handle.height },
            (leafRect.y - layoutRect.y) * clientPerLayoutPx,
          );
    return {
      tileId: dragSourceTileId,
      layoutRect,
      leafRect,
      grab: {
        x: clientToViewportLength(frame, dragState.pointerAnchorOffset.x),
        y: clientToViewportLength(frame, dragState.pointerAnchorOffset.y),
      },
      titleBottom:
        titleBottomClient == null ? null : clientToViewportLength(frame, titleBottomClient),
    };
    // Fixed for one lift: keyed on what identifies it (the lift record, new at a
    // lift or a rearm and kept through a rebuild), not on every move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isLiveDragging,
    dragSourceTileId,
    liftedGroupStripPx,
    dragLift,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the lift's anchor only while dragging, as the comment above says
    dragState.phase === "dragging" ? dragState.anchorFootprint : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
    dragState.phase === "dragging" ? dragState.pointerAnchorOffset : null,
  ]);
  const liftGeometryRef = useLatestRef(liftGeometry);
  const isPaneHeldRef = useLatestRef<boolean>(isPaneHeld);
  // ── The held pane's look ──────────────────────────────────────────────────
  // From the lift the held pane glides into its look (`heldLook`, the tile's
  // own choice first) and keeps it for the whole drag, wherever the pointer
  // goes, so it never hides what it is over. It comes back to full size only
  // as it lands (the leaf motion's handover: into its slot on a drop, home on
  // a cancel), or while the snap preview has it sitting in a slot. The look is
  // one amount (0 full, 1 the look) on the leaf motion's settle; every look
  // keeps the grab point on the pointer. Drawing only: the targets and the
  // drop never read it.
  const dragSourceTile: TilingTile | undefined =
    dragSourceTileId == null ? undefined : resolveTile(tiles, dragSourceTileId);
  const resolvedHeldLook: ResolvedHeldLook | null =
    liftGeometry == null
      ? null
      : resolveHeldLook({
          renderer: heldLook,
          tile: dragSourceTile?.heldLook,
          hasTitleBar: liftGeometry.titleBottom != null,
          // The drag's own preview (fixed at the lift): no fade under snap.
          preview: liveDragHit?.preview ?? dragPreview,
        });
  const resolvedHeldLookRef = useLatestRef<ResolvedHeldLook | null>(resolvedHeldLook);
  const heldLookMotionRef = React.useRef<HeldLookMotion | null>(null);
  // The inner layer of the lifted wrapper the thumbnail scale and the fade are
  // written on (the wrapper's own box is measured to place it, so it carries
  // no transform), and what was last written there.
  const heldLookLayerRef = React.useRef<HTMLDivElement | null>(null);
  const heldLookLayerWriteRef = React.useRef<HeldLookLayerWrite>({
    layer: null,
    transform: "",
    origin: "",
    opacity: "",
  });
  // How the pane leaves the lifted wrapper (a drop, a cancel, a snap into a
  // slot), as last placed: drawn at `rect` (viewport px, before the scale)
  // with the look's scale (about the rect's top-left) and opacity. Its landing
  // starts there and settles back to full size and solid (`LeafMotion.handover`).
  const heldLookHandoverRef = React.useRef<{
    tileId: string | null;
    readonly rect: { x: number; y: number; width: number; height: number };
    scale: number;
    opacity: number;
  }>({ tileId: null, rect: { x: 0, y: 0, width: 0, height: 0 }, scale: 1, opacity: 1 });
  // The pointer as the held pane was last placed (client px) and where that
  // is in the viewport: a step of the look with the pointer where it was
  // re-places the pane without measuring the viewport again.
  const heldPointerRef = React.useRef<{
    clientX: number;
    clientY: number;
    x: number;
    y: number;
  } | null>(null);
  /** What the held look draws now, or `null` with nothing lifted. */
  const currentHeldLookFrame = React.useCallback((): HeldLookFrame | null => {
    const lift = liftGeometryRef.current;
    if (lift == null) {
      return null;
    }
    const geometry: HeldLookGeometry = heldLookGeometryOf(lift);
    const look: ResolvedHeldLook | null = resolvedHeldLookRef.current;
    return look == null
      ? fullHeldLookFrame(geometry)
      : heldLookFrame(look, heldLookMotionRef.current?.amount ?? 0, geometry);
  }, [liftGeometryRef, resolvedHeldLookRef]);
  /**
   * Where the lifted pane is drawn (viewport layout px), from a client point,
   * through the viewport's frame as it is now (scrolled, scaled): where the
   * pointer holds it, in its held look `look`, kept inside the stage
   * (`clampHeldRectToStage`). What is kept inside is what is SEEN (a
   * thumbnail's scaled box), and the frame moves with it. `frame` is the
   * frame's rect before any scale, `origin` the grab point the scale is about.
   * The pointer itself, and the drop it resolves, are not clamped.
   * `samePointer`: the pointer has not moved since the last placement (a step
   * of the look), so its viewport point is reused.
   */
  const heldRectAt = React.useCallback(
    (
      client: DragMachinePoint,
      look: HeldLookFrame,
      samePointer: boolean = false,
    ): { readonly frame: TilingRect; readonly origin: DragMachinePoint } | null => {
      const lift = liftGeometryRef.current;
      if (lift == null) {
        return null;
      }
      const last = heldPointerRef.current;
      let pointX: number;
      let pointY: number;
      if (samePointer && last != null && last.clientX === client.x && last.clientY === client.y) {
        pointX = last.x;
        pointY = last.y;
      } else {
        const point: DragMachinePoint = clientToViewportPoint(
          measureViewportClientFrame(viewportRef.current),
          client,
        );
        pointX = point.x;
        pointY = point.y;
        heldPointerRef.current = { clientX: client.x, clientY: client.y, x: pointX, y: pointY };
      }
      const seen: TilingRect = {
        x: pointX - lift.grab.x * look.scale,
        y: pointY - look.anchorY * look.scale,
        width: lift.layoutRect.width * look.scale,
        height: look.height * look.scale,
      };
      const kept: TilingRect = clampHeldRectToStage(seen, viewportSizeRef.current);
      const dx: number = kept.x - seen.x;
      const dy: number = kept.y - seen.y;
      return {
        frame: {
          x: pointX - lift.grab.x + dx,
          y: pointY - look.anchorY + dy,
          width: lift.layoutRect.width,
          height: look.height,
        },
        origin: { x: pointX + dx, y: pointY + dy },
      };
    },
    [liftGeometryRef, viewportSizeRef],
  );
  /**
   * Put the lifted pane where the pointer is: held 1:1 (indicator) or settling
   * toward it (snap, not snapped), in its held look. Called from the raw
   * pointer listener, so the pane follows within the same task as the event,
   * from the layout sync, and on every step of the look (`samePointer`).
   */
  const placeHeldPane = React.useCallback(
    (client: DragMachinePoint, flush: boolean, samePointer: boolean = false): void => {
      const lift = liftGeometryRef.current;
      const motion: LeafMotion | null = leafMotionRef.current;
      if (lift == null || motion == null || !isPaneHeldRef.current) {
        return;
      }
      // The look, once per placement.
      const look: HeldLookFrame | null = currentHeldLookFrame();
      const held = look == null ? null : heldRectAt(client, look, samePointer);
      if (look == null || held == null) {
        return;
      }
      const frameRect: TilingRect = held.frame;
      const origin: DragMachinePoint = held.origin;
      // The motion moves the (active) pane: held where the frame is, offset
      // by its place in the frame (a group's pane sits beside its strip), at
      // the height its look leaves it (a fold to the title bar).
      const rect: TilingRect = {
        x: frameRect.x + (lift.leafRect.x - lift.layoutRect.x),
        y: frameRect.y + (lift.leafRect.y - lift.layoutRect.y),
        width: lift.leafRect.width,
        height: look.leafHeight,
      };
      if ((dragHitRef.current?.session.preview ?? dragPreviewRef.current) === "snap") {
        motion.target(lift.tileId, rect, lift.leafRect);
      } else {
        motion.hold(lift.tileId, rect, lift.leafRect);
      }
      // The thumbnail scales about the grab point and the fade sits on the
      // whole lifted pane (a group's strip included).
      writeHeldLookLayer(
        heldLookLayerRef.current,
        look,
        origin.x - lift.layoutRect.x,
        origin.y - lift.layoutRect.y,
        heldLookLayerWriteRef.current,
      );
      // How it would leave the wrapper now: the pane's rect at its full scale,
      // placed so that, scaled about its top-left, it is the box seen.
      const handover = heldLookHandoverRef.current;
      handover.tileId = lift.tileId;
      handover.rect.x = origin.x + (rect.x - origin.x) * look.scale;
      handover.rect.y = origin.y + (rect.y - origin.y) * look.scale;
      handover.rect.width = rect.width;
      handover.rect.height = rect.height;
      handover.scale = look.scale;
      handover.opacity = look.opacity;
      if (flush) {
        motion.flush();
      }
    },
    [currentHeldLookFrame, dragHitRef, dragPreviewRef, heldRectAt, isPaneHeldRef, liftGeometryRef],
  );
  // The look's amount: one settle on the leaf motion's frame loop, at its
  // tempo (snapping when the leaves snap); every step re-places the held pane.
  React.useLayoutEffect((): (() => void) => {
    const readReducedMotion: () => boolean = readPrefersReducedMotion();
    const look: HeldLookMotion = createHeldLookMotion({
      loop: leafMotionFrameLoop(),
      omega: leafMotionOmega,
      reducedMotion: (): boolean => leafMotionSnapRef.current || readReducedMotion(),
      onChange: (): void => {
        const pointer: DragMachinePoint | null = lastDragClientPointRef.current;
        if (pointer != null) {
          placeHeldPane(pointer, true, true);
        }
      },
    });
    heldLookMotionRef.current = look;
    return (): void => {
      look.dispose();
      if (heldLookMotionRef.current === look) {
        heldLookMotionRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  React.useLayoutEffect((): void => {
    heldLookMotionRef.current?.configure({ omega: leafMotionOmega });
  }, [leafMotionOmega]);
  // Every time the pane is lifted into the wrapper (the lift, or leaving a
  // snap slot) it starts in full and glides into its look, then keeps it.
  // Out of the wrapper (it landed, or sits in a snap slot) the leaf motion's
  // handover takes it back to full size.
  const heldLookLiftRef = React.useRef<typeof liftGeometry>(null);
  const heldLookWasHeldRef = React.useRef<boolean>(false);
  React.useLayoutEffect((): void => {
    const look: HeldLookMotion | null = heldLookMotionRef.current;
    if (look == null) {
      return;
    }
    const held: boolean = liftGeometry != null && isPaneHeld;
    const relift: boolean =
      held && (heldLookLiftRef.current !== liftGeometry || !heldLookWasHeldRef.current);
    heldLookLiftRef.current = liftGeometry;
    heldLookWasHeldRef.current = held;
    if (!held) {
      if (liftGeometry == null) {
        look.jumpTo(false);
      }
      return;
    }
    if (relift) {
      look.jumpTo(false);
      heldLookHandoverRef.current.tileId = null;
      // A pane coming back out of a snap slot may still be settling from
      // its handover: the wrapper draws its look from here.
      if (liftGeometry != null) {
        leafMotionRef.current?.endHandover(liftGeometry.tileId);
      }
    }
    look.to(true);
  }, [isPaneHeld, liftGeometry]);
  // The lifted wrapper is `position: fixed`, laid out at the pane's place at
  // the lift; the pane in it is drawn inside the viewport (`heldRectAt`), so
  // nothing past the viewport's edge needs it unclipped. Its left / top are
  // written here (not by React): its containing block is measured, and a
  // scroll moves the viewport under it.
  const liftedLayerRef = React.useRef<HTMLDivElement | null>(null);
  const placeLiftedLayer = React.useCallback((): void => {
    const layer: HTMLDivElement | null = liftedLayerRef.current;
    const lift = liftGeometryRef.current;
    if (layer == null || lift == null) {
      return;
    }
    placeFixedLayer(
      layer,
      measureViewportClientFrame(viewportRef.current),
      lift.layoutRect,
    );
  }, [liftGeometryRef]);
  // Raise the dragged pane from the lift; it stays raised until its drop
  // settle ends (cleared by the leaf motion once the pane rests).
  React.useLayoutEffect((): void => {
    if (isLiveDragging && dragSourceTileId != null && raisedTileIdRef.current !== dragSourceTileId) {
      setRaisedTileId(dragSourceTileId);
    }
  }, [isLiveDragging, dragSourceTileId, raisedTileIdRef, setRaisedTileId]);
  // A drag that ends (any outcome) leaves no snap behind.
  React.useEffect((): void => {
    if (!isLiveDragging && snappedRef.current != null) {
      snappedRef.current = null;
      setSnappedTarget(null);
    }
  }, [isLiveDragging]);
  // During a live drag the structural layout containers go `overflow-visible`
  // so reflowing leaves are not clipped by their own slot or an ancestor split.
  // Outside a drag, a glide opens them without a render: the leaf motion sets
  // `LEAF_MOTION_ACTIVE_ATTR` on the viewport and the chrome stylesheet lets
  // `.hpt-motion-overflow` out. Only flips the structural divs — the article
  // keeps its own `overflow-hidden`, so pane content never spills.
  const isLeafMotionOverflowWindow: boolean =
    liveDragModeEnabled && dragState.phase === "dragging";
  // The pointer while a live drag holds a pane (window-client px).
  const dragPointer: DragMachinePoint | null =
    dragState.phase === "dragging"
      ? {
          x: dragState.heldFootprint.left + dragState.pointerAnchorOffset.x,
          y: dragState.heldFootprint.top + dragState.pointerAnchorOffset.y,
        }
      : null;
  // Custom drag cursor (tier "c"): a transform-pinned element that REPLACES the
  // OS cursor during a live drag. Gated on the public-API capability flag + live mode;
  // the presentation is derived from the SAME FSM-resolved target the drop
  // preview reads (no second resolution path), so the cursor's
  // arrow/validity always agrees with the drop the release would commit.
  const dragCursorEnabled: boolean =
    liveDragModeEnabled && interactionCapabilities.customCursor;
  const prefersReducedMotion: boolean = usePrefersReducedMotion();
  const prefersReducedMotionRef = useLatestRef<boolean>(prefersReducedMotion);
  const dragCursorPresentation: DragCursorPresentation = React.useMemo(
    (): DragCursorPresentation =>
      resolveDragCursorPresentation(
        activeResolvedTarget(dragState),
        activeDragSourceLeafId(dragState) ?? "",
      ),
    [dragState],
  );
  const isCustomCursorActive: boolean =
    dragCursorEnabled && dragPointer != null;
  // Leaf motion lifecycle: one motion per renderer on the shared frame loop
  // (created in the browser only; a server render never gets here).
  React.useLayoutEffect((): (() => void) => {
    const readReducedMotion: () => boolean = readPrefersReducedMotion();
    const motion: LeafMotion = createLeafMotion({
      loop: leafMotionFrameLoop(),
      omega: leafMotionOmega,
      reducedMotion: (): boolean =>
        leafMotionSnapRef.current || readReducedMotion(),
      onWrite: (
        frames: ReadonlyArray<LeafMotionFrame>,
        tick: LeafMotionTick,
      ): void => {
        for (const frame of frames) {
          const wrapper: HTMLElement | undefined =
            leafWrappersRef.current.get(frame.id);
          if (wrapper != null) {
            writeLeafMotionFrame(wrapper, frame);
            writeGroupStripMotion(wrapper, frame);
          }
          // The dropped pane comes down once its drop settle has ended.
          if (
            !frame.moving &&
            frame.id === raisedTileIdRef.current &&
            controller.getState().drag.phase === "idle"
          ) {
            setRaisedTileId(null);
          }
        }
        reportLeafMotionProbe(tick, motion.omega);
      },
      onActiveChange: (active: boolean): void => {
        const viewport: HTMLDivElement | null = viewportRef.current;
        if (viewport == null) {
          return;
        }
        if (active) {
          viewport.setAttribute(LEAF_MOTION_ACTIVE_ATTR, "");
        } else {
          viewport.removeAttribute(LEAF_MOTION_ACTIVE_ATTR);
        }
      },
    });
    leafMotionRef.current = motion;
    return (): void => {
      motion.dispose();
      if (leafMotionRef.current === motion) {
        leafMotionRef.current = null;
      }
      for (const wrapper of leafWrappersRef.current.values()) {
        clearLeafMotion(wrapper);
      }
      leafWrappersRef.current = new Map<string, HTMLElement>();
      leafMotionFrameRef.current = null;
      // eslint-disable-next-line react-hooks/exhaustive-deps -- the viewport node is read at unmount on purpose: the mark comes off the node shown then
      viewportRef.current?.removeAttribute(LEAF_MOTION_ACTIVE_ATTR);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Every layout change glides. After EVERY commit (layout effect, before
  // paint) each shown leaf's LAYOUT rect — from offset geometry, so a glide in
  // flight never leaks into it — becomes its target: a known leaf launches from
  // where it is drawn, a new one appears there (popping in when it opened into
  // an existing layout), a leaf under an active divider drag is held 1:1, a
  // lifted pane is held where the pointer is, and a renderer the host resized
  // snaps everything. A container that moved within the root (the renderer's
  // own tab strip shown or hidden) first carries every leaf into the new frame,
  // so each stays where it is on screen and glides on from there. `flush()`
  // draws the leaves before this paint, so the new layout never shows for a
  // frame before the glide starts. It runs after every commit on purpose; its
  // state update is guarded.
  React.useLayoutEffect((): void => {
    const motion: LeafMotion | null = leafMotionRef.current;
    const container: HTMLDivElement | null = viewportRef.current;
    if (motion == null || container == null) {
      return;
    }
    motion.configure({ omega: leafMotionOmega });
    // The arrival commit opens the unpainted window (it runs every commit).
    if (workspaceArrival != null && workspaceArrival !== seenArrivalRef.current) {
      seenArrivalRef.current = workspaceArrival;
      unpaintedArrival.begin();
    }
    const previousFrame: LeafFrameGeometry | null = leafMotionFrameRef.current;
    const frame: LeafFrameGeometry = measureLeafFrame(container, rootRef.current);
    const change: LeafFrameChange = leafFrameChange(
      previousFrame,
      frame,
      unpaintedArrival.isOpen(),
    );
    leafMotionFrameRef.current = frame;
    const resized: boolean = change.snap;
    // The frame moves first: every rect given below is in the new frame. The
    // handover was captured in the old one (the lifted pane is placed below,
    // in the new one).
    if (change.moveX !== 0 || change.moveY !== 0) {
      motion.rebase(change.moveX, change.moveY);
      const handover = heldLookHandoverRef.current;
      if (handover.tileId != null) {
        handover.rect.x -= change.moveX;
        handover.rect.y -= change.moveY;
      }
    }
    const held: boolean = resizeState != null;
    const previousWrappers: Map<string, HTMLElement> = leafWrappersRef.current;
    const wrappers: Map<string, HTMLElement> = new Map<string, HTMLElement>();
    for (const element of Array.from(
      container.querySelectorAll<HTMLElement>("[data-hpt-leaf]"),
    )) {
      // A workspace-transition snapshot (a clone of the old view inside the
      // viewport) is a picture, not panes.
      if (element.closest(`[${WORKSPACE_TRANSITION_LAYER_ATTR}]`) != null) {
        continue;
      }
      // A place the frame does not draw (behind a maximized pane, an inactive
      // tab) is not a leaf the motion moves: it shows up as new when drawn.
      if (element.closest(`[${UNDRAWN_PLACE_ATTRIBUTE}]`) != null) {
        continue;
      }
      const leafId: string | null = element.getAttribute("data-hpt-leaf");
      if (leafId != null && !wrappers.has(leafId)) {
        wrappers.set(leafId, element);
      }
    }
    // Development only: a custom pane whose root the renderer can't find
    // warns once (see `reviewPaneRoots`). The same walk, no second query.
    if (renderTile != null && isDevelopment()) {
      reviewPaneRoots(paneRootCheckRef.current, wrappers, drawnLeafOfTile);
    }
    // A wrapper element now showing another leaf (or gone) drops what was
    // drawn on it for the previous one.
    for (const [leafId, element] of previousWrappers) {
      if (wrappers.get(leafId) !== element) {
        clearLeafMotion(element);
      }
    }
    leafWrappersRef.current = wrappers;
    const firstSync: boolean = previousFrame == null;
    let anyKnownStays: boolean = false;
    for (const leafId of wrappers.keys()) {
      if (motion.has(leafId)) {
        anyKnownStays = true;
        break;
      }
    }
    const layoutHeldBefore: ReadonlySet<string> = layoutTileIdsRef.current.ids;
    if (layoutTileIdsRef.current.layout !== displayLayout) {
      layoutTileIdsRef.current = {
        layout: displayLayout,
        ids: new Set<string>(
          leavesOfNode(displayLayout).map((node: TilingLeafNode): string => node.tileId),
        ),
      };
    }
    const seen: Set<string> = new Set<string>();
    for (const [leafId, element] of wrappers) {
      // The lifted pane's fixed layer is laid out at its lift rect; offset
      // geometry cannot see through `position: fixed`, so that rect is read
      // from the lift, not measured.
      const liftedRect: TilingRect | null =
        element.closest("[data-hpt-lifted]") != null
          ? (liftGeometryRef.current?.leafRect ?? null)
          : null;
      if (liftedRect != null) {
        placeLiftedLayer();
      }
      const rect = liftedRect ?? measureLeafLayoutRect(element, container);
      if (rect == null) {
        continue;
      }
      seen.add(leafId);
      const known: boolean = motion.has(leafId);
      if (liftedRect != null) {
        // The lifted pane: laid out where it was picked up, drawn where the
        // pointer holds it (or settling toward it in the snap preview).
        if (!known) {
          motion.jump(leafId, rect);
        }
        const pointer: DragMachinePoint | null = lastDragClientPointRef.current;
        if (pointer != null) {
          placeHeldPane(pointer, false);
        }
      } else if (held) {
        motion.hold(leafId, rect);
      } else if (!known || firstSync || resized) {
        // A first mount, a resize and a new pane jump. A pane jumped and not
        // yet seen on a frame (a workspace arrival included) jumps again on
        // its next target: the leaf motion never glides from a rect no frame
        // showed.
        motion.jump(leafId, rect);
        // A leaf that opens into a layout that stays pops in; a whole new set
        // (first mount, a workspace switch) just appears, a pane moved in with
        // the switch included: before the arrival's first paint nothing pops in.
        // A pane the layout already held and did not draw (behind a maximized
        // pane, an inactive tab) did not open: it comes back at its place and
        // size at once, so a restore never draws a pane under its floor.
        if (
          !known &&
          !firstSync &&
          anyKnownStays &&
          !unpaintedArrival.isOpen() &&
          !layoutHeldBefore.has(leafId)
        ) {
          motion.open(leafId);
        }
      } else {
        // A pane that leaves the lifted wrapper (a drop, a cancel, a snap into
        // a slot) lands from its look: drawn where it was seen, at the look's
        // scale and opacity, which settle back to full and solid together
        // with its glide into place. (A fold is already in its drawn rect.)
        const handover = heldLookHandoverRef.current;
        if (handover.tileId === leafId) {
          handover.tileId = null;
          if (handover.scale !== 1 || handover.opacity !== 1) {
            motion.handover(leafId, handover.rect, {
              scale: handover.scale,
              opacity: handover.opacity,
            });
          }
        }
        motion.target(leafId, rect);
      }
    }
    // Nothing is lifted any more: a handover not taken above (the pane left the
    // tree another way, a claimed external drop, or came back by a jump) must
    // not wait for a later layout change of the same id.
    if (liftGeometryRef.current == null) {
      heldLookHandoverRef.current.tileId = null;
    }
    motion.retain(seen);
    motion.flush();
    // A drop that needed no settle (already in place, or snapping under
    // reduced motion) brings the raised pane down right away.
    const raised: string | null = raisedTileIdRef.current;
    if (
      raised != null &&
      controller.getState().drag.phase === "idle" &&
      motion.frame(raised)?.moving !== true
    ) {
      setRaisedTileId(null);
    }
  });
  const projectedLandingOverlays: ReadonlyArray<TilingProjectedLandingOverlay> =
    React.useMemo(
      (): ReadonlyArray<TilingProjectedLandingOverlay> =>
        resolveProjectedLandingOverlays(
          layout,
          projectedDropLayout,
          dragSourceLeafId,
          dropState,
          viewportSize.width,
          viewportSize.height,
          config,
          drawnTileSizing,
        ),
      [
        config,
        dragSourceLeafId,
        drawnTileSizing,
        dropState,
        layout,
        projectedDropLayout,
        viewportSize.height,
        viewportSize.width,
      ],
    );
  const paneHitZoneDebugByLeafId: ReadonlyMap<
    string,
    TilingPaneHitZoneOverlayDebugState
  > = React.useMemo((): ReadonlyMap<
    string,
    TilingPaneHitZoneOverlayDebugState
  > => {
    if (!showPaneHitZones || !isRearrangeEnabled) {
      return new Map<string, TilingPaneHitZoneOverlayDebugState>();
    }
    const hitZoneSourceLeafId: string | null =
      dragSourceLeafId ??
      paneHitZoneSourceLeafId ??
      activeFocusedLeafId ??
      null;
    const hitZoneByLeafId: Map<string, TilingPaneHitZoneOverlayDebugState> =
      new Map<string, TilingPaneHitZoneOverlayDebugState>();
    // Which places take a drop is the drag's own rule (`after(place).refusal`).
    const debugDrag: TilingDrag<TilingDragTree, string> | null =
      hitZoneSourceLeafId == null
        ? null
        : createLayoutTilingDrag({
            layout,
            sourceLeafId: hitZoneSourceLeafId,
            subject: dragSubject,
            container: viewportSize,
            config,
            tiles: drawnTileSizing,
          });
    // The zones are the hit's, on the layout drawn here (the lift): the drag's own while it marks on it, else one
    // built for this source.
    const session: DragHitSession | null = dragHitNow;
    const debugHit: TilingHit<TilingDragTree, string> | null =
      session != null && session.sourceLeafId === hitZoneSourceLeafId && session.basis === "lift" && session.layout === layout
        ? session.hit
        : (debugDrag?.hit("lift", dragHitOptions(interactionCapabilities.dropHitZoneGeometry)) ?? null);
    for (const leafId of leafIds) {
      // A statically-gated leaf is not a drop participant — no hit zones for it.
      if (rearrangeGatedLeafIds.has(leafId)) {
        continue;
      }
      const targetFootprint: TilingPaneFootprint | undefined =
        leafFootprintsById.get(leafId);
      if (targetFootprint == null) {
        continue;
      }
      const hitZoneDiagnostics: TilingDropIntentHitZoneDiagnostics =
        debugHitZoneDiagnostics(
          { width: targetFootprint.width, height: targetFootprint.height },
          currentGeometryConfig(interactionCapabilities.dropHitZoneGeometry),
          tilingDragZoneRefusals(debugDrag, leafId),
          debugHit == null ? null : tilingHitPaneCenter(debugHit, { x: targetFootprint.left, y: targetFootprint.top, width: targetFootprint.width, height: targetFootprint.height }),
        );
      const inset = hitZoneDiagnostics.geometry;
      const edgeCandidates: ReadonlyArray<TilingPaneHitZoneCandidateDebugState> =
        hitZoneDiagnostics.edgeZones.map(
          (edgeZoneDiagnostic): TilingPaneHitZoneCandidateDebugState => ({
            zone: edgeZoneDiagnostic.zone,
            isValid: edgeZoneDiagnostic.isValid,
            rejectionReason: edgeZoneDiagnostic.rejectionReason,
          }),
        );
      const centerIsValid: boolean =
        hitZoneSourceLeafId == null || hitZoneSourceLeafId !== leafId;
      hitZoneByLeafId.set(leafId, {
        leafId,
        dragSourceLeafId: hitZoneSourceLeafId,
        centerRatio: hitZoneDiagnostics.centerRatio,
        centerRatioX: hitZoneDiagnostics.centerRatioX,
        centerRatioY: hitZoneDiagnostics.centerRatioY,
        centerRectWidthPx: hitZoneDiagnostics.centerRectWidthPx,
        centerRectHeightPx: hitZoneDiagnostics.centerRectHeightPx,
        ...(inset.width > 0 && inset.height > 0
          ? {
              centerInsetPercent: {
                left: (inset.centerLeftPx / inset.width) * 100,
                top: (inset.centerTopPx / inset.height) * 100,
                right: ((inset.width - inset.centerRightPx) / inset.width) * 100,
                bottom: ((inset.height - inset.centerBottomPx) / inset.height) * 100,
              },
            }
          : {}),
        centerIsValid,
        centerBlockedReason: centerIsValid
          ? null
          : `center swap blocked: same source and target leaf (${hitZoneSourceLeafId})`,
        edgeCandidates,
      });
    }
    return hitZoneByLeafId;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- viewportSize is passed whole but changes only with its width and height, which are listed
  }, [
    activeFocusedLeafId,
    config,
    dragHitNow,
    dragSourceLeafId,
    dragSubject,
    drawnTileSizing,
    interactionCapabilities.dropHitZoneGeometry,
    isRearrangeEnabled,
    layout,
    leafFootprintsById,
    leafIds,
    paneHitZoneSourceLeafId,
    rearrangeGatedLeafIds,
    showPaneHitZones,
    viewportSize.height,
    viewportSize.width,
  ]);
  React.useEffect((): void => {
    onProjectedOverlayCountChange?.(projectedLandingOverlays.length);
  }, [onProjectedOverlayCountChange, projectedLandingOverlays.length]);
  React.useEffect((): void => {
    if (dragSourceLeafId == null || dropState == null) {
      onDropIntentChange?.(null);
      return;
    }
    onDropIntentChange?.(toDropIntentDebugState(dropState));
  }, [dragSourceLeafId, dropState, onDropIntentChange]);

  React.useEffect((): void => {
    if (dragState.phase !== "dragging" || dragSourceLeafId == null) {
      return;
    }
    onLiveHitLogChange?.(
      buildDraggingLiveHitLogState({
        dragState,
        dropState,
        dragSourceLeafId,
        landingLeafId,
        leafFootprintsById,
        viewportElement: viewportRef.current,
      }),
    );
  }, [
    dragSourceLeafId,
    landingLeafId,
    dragState,
    dropState,
    leafFootprintsById,
    onLiveHitLogChange,
  ]);

  React.useEffect((): (() => void) => {
    return (): void => {
      onLiveHitLogChange?.(null);
    };
  }, [onLiveHitLogChange]);

  // A stale focus or maximize (an id the renderer cannot draw), and a value a
  // workspace switch replaces, are reported from a layout effect, so an echo
  // host's update re-renders before paint: an echo host never paints a frame
  // it will change, and sees what an uncontrolled host sees.
  //   • Controlled (the prop is not `undefined`): `null` is a value and is
  //     never stale. A stale id is reported once per (kind, id, workspace):
  //     a re-render with the same stale id (a host that ignored the report, a
  //     new inline callback) reports nothing more; a remount reports again.
  //   • Set mode, on arrival: an inherited value the arrival rule replaces is
  //     reported once, with reason "switch" (stale or not).
  //   • Uncontrolled: the renderer repairs its own state and reports it, as it
  //     always has for focus; that converges, since the state changes.
  const handledArrivalRef = React.useRef<TilingWorkspaceArrival | undefined>(undefined);
  React.useLayoutEffect((): void => {
    // The focus record changes only when its content does: each change is
    // one more render, before paint.
    const recordStaleFocus = (next: { readonly key: string; readonly replacement: string | null } | null): void => {
      const current = reportedStaleFocusRef.current;
      if (next === null ? current !== null : current?.key !== next.key || current.replacement !== next.replacement) {
        setReportedStaleFocus(next);
      }
    };
    // Once per arrival (a StrictMode re-run of the mount effect sees it handled).
    const arriving: boolean = workspaceArrival != null && workspaceArrival !== handledArrivalRef.current;
    if (arriving) {
      handledArrivalRef.current = workspaceArrival;
    }
    const focusLive = (leafId: string | null): boolean =>
      leafId != null && paneTabLeafIds.includes(leafId);
    // A command's switch reported its arrival when it ran: here the rule is
    // applied, and reported only for a switch the host made.
    const reportArrival: boolean = workspaceArrival?.reported !== true;
    if (focusedLeafId !== undefined && arriving && arrivalFocusedLeafId !== undefined) {
      if (arrivalFocusedLeafId !== null && arrivalFocusedLeafId !== focusedLeafId) {
        controller.setFocus(arrivalFocusedLeafId);
        if (reportArrival) {
          onFocusedLeafChange?.(arrivalFocusedLeafId, "switch");
        }
      }
      // A stale held id counts as reported: a host that ignores the report
      // keeps this replacement, and gets no second report for it.
      recordStaleFocus(
        focusedLeafId !== null && !focusLive(focusedLeafId) && arrivalFocusedLeafId !== null
          ? { key: `${paneWorkspaceId}\u0000${focusedLeafId}`, replacement: arrivalFocusedLeafId }
          : null,
      );
    } else if (focusedLeafId === undefined) {
      if (!focusLive(internalFocusedLeafId)) {
        // Set mode never mounts the renderer on an empty workspace, so this
        // branch only guards a single layout with no pane.
        if (focusReplacementLeafId == null) {
          controller.setFocus(null);
        } else {
          controller.setFocus(focusReplacementLeafId);
          onFocusedLeafChange?.(focusReplacementLeafId, "stale");
        }
      }
    } else if (focusedLeafId !== null && !focusLive(focusedLeafId)) {
      const key: string = `${paneWorkspaceId}\u0000${focusedLeafId}`;
      if (reportedStaleFocusRef.current?.key !== key && focusReplacementLeafId != null) {
        // A command reported this stale focus already: recorded, not reported again.
        const reportedReplacement: string | undefined =
          staleReported?.workspaceId === paneWorkspaceId && staleReported.focus?.held === focusedLeafId
            ? staleReported.focus.replacement
            : undefined;
        const replacement: string = reportedReplacement ?? focusReplacementLeafId;
        recordStaleFocus({ key, replacement });
        // The internal state keyboard commands read points at a live pane.
        controller.setFocus(replacement);
        if (reportedReplacement === undefined) {
          onFocusedLeafChange?.(replacement, "stale");
        }
      }
    } else {
      recordStaleFocus(null);
    }
    if (maximizedLeafId !== undefined && arriving && arrivalMaximizedLeafId !== undefined) {
      // A carried arrival lifts the maximize it restores (the wrapper's step,
      // net of both): nothing to report here.
      if (arrivalMaximizedLeafId !== maximizedLeafId && reportArrival && liftRestoredLeafId == null) {
        onMaximizedLeafChange?.(arrivalMaximizedLeafId, "switch");
      }
      reportedStaleMaximizeRef.current =
        maximizedLeafId !== null && findLeafById(layout, maximizedLeafId) == null
          ? `${paneWorkspaceId}\u0000${maximizedLeafId}`
          : null;
    } else if (maximizedLeafId === undefined) {
      if (
        internalMaximizedLeafId != null &&
        findLeafById(layout, internalMaximizedLeafId) == null
      ) {
        controller.setMaximize(null);
        onMaximizedLeafChange?.(null, "stale");
      }
    } else if (
      maximizedLeafId !== null &&
      findLeafById(layout, maximizedLeafId) == null
    ) {
      const key: string = `${paneWorkspaceId}\u0000${maximizedLeafId}`;
      if (reportedStaleMaximizeRef.current !== key) {
        reportedStaleMaximizeRef.current = key;
        if (staleReported?.workspaceId !== paneWorkspaceId || staleReported.maximize !== maximizedLeafId) {
          onMaximizedLeafChange?.(null, "stale");
        }
      }
    } else {
      reportedStaleMaximizeRef.current = null;
    }
  }, [
    arrivalFocusedLeafId,
    arrivalMaximizedLeafId,
    controller,
    focusReplacementLeafId,
    focusedLeafId,
    internalFocusedLeafId,
    internalMaximizedLeafId,
    layout,
    liftRestoredLeafId,
    maximizedLeafId,
    onFocusedLeafChange,
    onMaximizedLeafChange,
    paneTabLeafIds,
    paneWorkspaceId,
    reportedStaleFocusRef,
    setReportedStaleFocus,
    staleReported,
    workspaceArrival,
  ]);
  // Set mode: what this workspace draws now, for the wrapper's memory; a lift
  // is seen through (never remembered).
  const drawnFocusedLeafId: string | null = isFocusLive ? activeFocusedLeafId : null;
  const heldMaximizeInTree: string | null =
    isMaximizeEnabled && controlledMaximizedLeafId != null && findLeafById(layout, controlledMaximizedLeafId) != null
      ? controlledMaximizedLeafId
      : null;
  const rememberedMaximizedLeafId: string | null = isFrameOwnedByDrag
    ? (heldMaximizeInTree ?? liftRestoredLeafId)
    : activeMaximizedLeafId;
  React.useLayoutEffect((): void => {
    onWorkspaceDrawn?.(paneWorkspaceId, drawnFocusedLeafId, rememberedMaximizedLeafId);
  }, [rememberedMaximizedLeafId, drawnFocusedLeafId, onWorkspaceDrawn, paneWorkspaceId]);

  // A layout effect: the container is measured before the first paint, so that
  // paint draws the layout at its real size, and a fit asked for by then is in it.
  React.useLayoutEffect((): (() => void) | void => {
    const viewportElement: HTMLDivElement | null = viewportRef.current;
    if (viewportElement == null) {
      return;
    }

    const updateViewportSize = (): void => {
      const nextWidth: number = viewportElement.clientWidth;
      const nextHeight: number = viewportElement.clientHeight;
      measuredSizeRef.current = { width: nextWidth, height: nextHeight };
      setIsContainerMeasured(nextWidth > 0 && nextHeight > 0);
      setViewportSize(
        (previous: {
          width: number;
          height: number;
        }): { width: number; height: number } => {
          if (previous.width === nextWidth && previous.height === nextHeight) {
            return previous;
          }
          return {
            width: nextWidth,
            height: nextHeight,
          };
        },
      );
    };

    updateViewportSize();
    const resizeObserver: ResizeObserver = new ResizeObserver((): void => {
      updateViewportSize();
    });
    resizeObserver.observe(viewportElement);
    window.addEventListener("resize", updateViewportSize);

    return (): void => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", updateViewportSize);
    };
  }, []);

  const setSplitContainerRef = React.useCallback(
    (splitId: string, element: HTMLDivElement | null): void => {
      if (element == null) {
        splitContainerRefs.current.delete(splitId);
        return;
      }
      splitContainerRefs.current.set(splitId, element);
    },
    [],
  );

  const setGroupTabStripRef = React.useCallback(
    (groupId: string, element: HTMLDivElement | null): void => {
      if (element == null) {
        groupTabStripRefs.current.delete(groupId);
        return;
      }
      groupTabStripRefs.current.set(groupId, element);
    },
    [],
  );

  const cancelLayoutIdleSettle = React.useCallback((): void => {
    isLayoutIdleSettleOwedRef.current = false;
    if (layoutIdleSettleHandleRef.current != null) {
      frameLoop.clearTimer(layoutIdleSettleHandleRef.current);
      layoutIdleSettleHandleRef.current = null;
    }
  }, [frameLoop]);

  /**
   * Commit-time layout reconciliation — demote unfit pins, clamp ratios, ensure
   * panes+gutters fill the viewport. Emits through `commitLayoutChange` only
   * when the tree actually changes (idempotent when already reconciled) so a
   * normalize-time collapse flip still surfaces via `onPaneCollapsedChange`.
   */
  const commitNormalizedLayout = React.useCallback(
    (tree: TilingLayoutNode): TilingLayoutNode => {
      const normalized: TilingLayoutNode = normalizeLayout(tree, {
        containerWidthPx: viewportSizeRef.current.width,
        containerHeightPx: viewportSizeRef.current.height,
        config: configRef.current,
        expectedTileIds: expectedTileIdsRef.current,
        tiles: activeTileSizingRef.current,
      });
      if (normalized !== tree) {
        commitLayoutChange(normalized);
      }
      return normalized;
    },
    [activeTileSizingRef, commitLayoutChange, configRef, expectedTileIdsRef, viewportSizeRef],
  );

  const armLayoutIdleSettle = React.useCallback((): void => {
    cancelLayoutIdleSettle();
    layoutIdleSettleHandleRef.current = frameLoop.setTimer(
      (): void => {
        layoutIdleSettleHandleRef.current = null;
        // Skip while a resize gesture is live — commit-time normalize on pointerup
        // is authoritative; idle settle is the belt-and-suspenders path.
        if (
          resizeStateRef.current != null ||
          resizeRafHandleRef.current != null ||
          pendingResizeRatioRef.current != null
        ) {
          return;
        }
        // The layout the host holds, not one a handler asked for: a layout the
        // host ignored is not sent again. And only once the host holds what was
        // last reported: a host that has not applied it yet (it commits later
        // than the idle time) holds an older layout, and a normalize of that
        // would be reported over the newer edit. The settle is then owed: the
        // effect below arms it again when the host holds the report.
        const lastReported: TilingLayoutNode | null = requested.lastReportedLayout();
        if (lastReported != null && !layoutsEqual(lastReported, committedLayoutRef.current)) {
          isLayoutIdleSettleOwedRef.current = true;
          return;
        }
        commitNormalizedLayout(committedLayoutRef.current);
      },
      LAYOUT_RECONCILE_IDLE_MS,
    );
  }, [cancelLayoutIdleSettle, commitNormalizedLayout, committedLayoutRef, frameLoop, requested, resizeStateRef]);

  // A host that held the last report only after the idle time (a busy page is
  // enough): its settle was skipped, and is armed again now. A host that never
  // holds it is sent nothing more.
  React.useEffect((): void => {
    if (!isLayoutIdleSettleOwedRef.current) {
      return;
    }
    const lastReported: TilingLayoutNode | null = requested.lastReportedLayout();
    if (lastReported == null || layoutsEqual(lastReported, layout)) {
      armLayoutIdleSettle();
    }
  }, [armLayoutIdleSettle, layout, requested]);

  // Integrity settle: heal missing/duplicate host tiles and (in dev) fill-slack
  // voids so a poison controlled tree cannot stick after load or a missed commit.
  React.useEffect((): void => {
    if (viewportSize.width <= 1 || viewportSize.height <= 1) {
      return;
    }
    // Avoid fighting an in-flight resize or rearrange gesture.
    if (resizeState != null || dragState.phase !== "idle") {
      return;
    }
    const tileCoverageBroken: boolean =
      expectedTileIds.length > 0 &&
      !layoutCoversExpectedTiles(layout, expectedTileIds);
    const isDev: boolean =
      typeof process !== "undefined" &&
      process.env != null &&
      process.env.NODE_ENV !== "production";
    let fillSlackBroken: boolean = false;
    if (isDev) {
      const slackPx: number = measureLayoutFillSlackPx(layout, {
        containerWidthPx: viewportSize.width,
        containerHeightPx: viewportSize.height,
        config,
        tiles: activeTileSizingRef.current,
      });
      fillSlackBroken = slackPx >= LAYOUT_FILL_SLACK_TOLERANCE_PX;
      if (fillSlackBroken) {
        // eslint-disable-next-line no-console -- a development warning when the layout leaves slack it should fill
        console.warn(
          `[hypr-tiling] layout fill invariant violated (slack=${slackPx.toFixed(2)}px); forcing normalizeLayout`,
        );
      }
    }
    if (!tileCoverageBroken && !fillSlackBroken) {
      return;
    }
    if (tileCoverageBroken && isDev) {
      // eslint-disable-next-line no-console -- a development warning when the layout drops a host tile
      console.warn(
        "[hypr-tiling] layout tile coverage broken vs host tiles; forcing normalizeLayout",
      );
    }
    commitNormalizedLayout(layout);
  }, [
    activeTileSizingRef,
    commitNormalizedLayout,
    config,
    dragState.phase,
    expectedTileIds,
    layout,
    resizeState,
    viewportSize.height,
    viewportSize.width,
  ]);

  React.useEffect((): (() => void) | void => {
    if (resizeState == null) {
      return;
    }

    // The last ratio this gesture reported: its end builds on it even where
    // the host has not committed that frame yet. And the tree it reported
    // with it: the end reports no tree the gesture has already told the host.
    let reportedRatio: number | null = null;
    let reportedTree: TilingLayoutNode | null = null;

    const takePendingResizeTree = (): TilingLayoutNode => {
      if (resizeRafHandleRef.current != null) {
        frameLoop.cancelFrame(resizeRafHandleRef.current);
        resizeRafHandleRef.current = null;
      }
      const pendingRatio: number | null = pendingResizeRatioRef.current;
      pendingResizeRatioRef.current = null;
      const ratio: number | null = pendingRatio ?? reportedRatio;
      if (ratio == null) {
        return readLayout();
      }
      // Apply locally so commit-time normalize sees the gesture's ratio (a
      // flushed one included) before the host renders it.
      return updateSplitRatio(readLayout(), resizeState.splitId, ratio);
    };

    const scheduleResizeRatio = (nextRatio: number): void => {
      pendingResizeRatioRef.current = nextRatio;
      if (resizeRafHandleRef.current != null) {
        return;
      }
      resizeRafHandleRef.current = frameLoop.requestFrame(
        (): void => {
          resizeRafHandleRef.current = null;
          const pendingRatio: number | null = pendingResizeRatioRef.current;
          pendingResizeRatioRef.current = null;
          if (pendingRatio == null) {
            return;
          }
          reportedRatio = pendingRatio;
          const frameTree: TilingLayoutNode = updateSplitRatio(
            readLayout(),
            resizeState.splitId,
            pendingRatio,
          );
          reportedTree = frameTree;
          commitLayoutChange(frameTree);
          armLayoutIdleSettle();
        },
      );
    };

    // A press that never moves stores nothing: the drawn ratio (which may be
    // a boundary the fold plan moved) must not replace the one the user set.
    let moved: boolean = false;

    const handlePointerMove = (event: PointerEvent): void => {
      const deltaPx: number =
        resizeState.axis === "horizontal"
          ? event.clientX - resizeState.startPointerPx
          : event.clientY - resizeState.startPointerPx;
      if (deltaPx === 0 && !moved) {
        return;
      }
      moved = true;
      const nextRatio: number = dividerRatio(
        resizeState.startRatio + deltaPx / resizeState.containerSizePx,
        resizeState.containerSizePx,
        resizeState.gapPx,
        resizeState.first,
        resizeState.second,
      );
      scheduleResizeRatio(nextRatio);
    };

    const endResize = (): void => {
      if (!moved) {
        setResizeState(null);
        return;
      }
      const flushedTree: TilingLayoutNode = takePendingResizeTree();
      // Commit-time reconciliation is mandatory on every resize end edge that
      // moved. It reports the reconciled tree unless the gesture has reported
      // that very tree: a flushed mid-frame ratio and a reconcile that changed
      // something are news; the last frame again is not (a host that clamped
      // or snapped it keeps its value, and one that applies it gets no copy).
      const normalized: TilingLayoutNode = normalizeLayout(flushedTree, {
        containerWidthPx: viewportSizeRef.current.width,
        containerHeightPx: viewportSizeRef.current.height,
        config: configRef.current,
        expectedTileIds: expectedTileIdsRef.current,
        tiles: activeTileSizingRef.current,
      });
      if (reportedTree == null || !layoutsEqual(normalized, reportedTree)) {
        commitLayoutChange(normalized);
      }
      armLayoutIdleSettle();
      setResizeState(null);
    };

    // Belt and braces next to the divider's `touch-action: none`: while the
    // resize is live a touch move never scrolls the page or a pane. Must be
    // non-passive to be allowed to cancel.
    const handleTouchMove = (event: TouchEvent): void => {
      if (event.cancelable) {
        event.preventDefault();
      }
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("touchmove", handleTouchMove, { passive: false });
    window.addEventListener("pointerup", endResize);
    window.addEventListener("pointercancel", endResize);
    window.addEventListener("lostpointercapture", endResize);

    return (): void => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("pointerup", endResize);
      window.removeEventListener("pointercancel", endResize);
      window.removeEventListener("lostpointercapture", endResize);
      // Effect cleanup must NOT end the gesture (layout identity changes no
      // longer rebind this effect). Cancel only a stray coalesced frame so a
      // torn-down subscription cannot leak a rAF into the next gesture.
      if (resizeRafHandleRef.current != null) {
        frameLoop.cancelFrame(resizeRafHandleRef.current);
        resizeRafHandleRef.current = null;
      }
    };
  }, [activeTileSizingRef, armLayoutIdleSettle, commitLayoutChange, configRef, expectedTileIdsRef, frameLoop, readLayout, resizeState, viewportSizeRef]);

  React.useEffect((): (() => void) => {
    return (): void => {
      cancelLayoutIdleSettle();
      if (resizeRafHandleRef.current != null) {
        frameLoop.cancelFrame(resizeRafHandleRef.current);
        resizeRafHandleRef.current = null;
      }
    };
  }, [cancelLayoutIdleSettle, frameLoop]);

  // Both-collapsed-siblings void escape: the divider
  // between two collapsed siblings stays interactive (see `isBoundaryResizable`
  // below) specifically so pressing/nudging it can un-collapse BOTH — a ratio
  // drag has no live geometry effect while both sides are pinned to their
  // collapse extent, so the escape action IS the expand, not a resize. Both
  // expands are laid out by the engine's one expand (`expandLeavesToFit`,
  // placement's `layOutExpand`: the stored layout with both open, all or
  // nothing where the exception refuses) and committed with ONE
  // `commitLayoutChange` — `commitLayoutChange`'s diff reports both leaves'
  // collapse flips, no explicit event needed here. It stays off the command
  // router: it is the outcome of a divider gesture, and two `set-collapsed`
  // commands would report a half-expanded layout in between.
  const expandBothCollapsedVoidSiblings = React.useCallback(
    (firstLeafId: string, secondLeafId: string): void => {
      if (!isCollapseEnabled) {
        return;
      }
      const collapsedExtentPx: number =
        config.collapsedExtentPx ?? TILING_DEFAULT_COLLAPSED_EXTENT_PX;
      const current: TilingLayoutNode = readLayout();
      const viewport: DOMRect | null = measurementPort.measureViewportRect();
      const stage = viewport ?? viewportSizeRef.current;
      const { layout: next, short } = expandLeavesToFit(
        current,
        [firstLeafId, secondLeafId],
        { x: 0, y: 0, width: stage.width, height: stage.height },
        config,
        collapsedExtentPx,
        activeTileSizingRef.current,
      );
      if (next !== current) {
        commitLayoutChange(next);
      }
      // One request: each pane that opened cramped or stayed collapsed, reported once.
      reportPaneShort(
        short.map((fit): TilingPaneShortEvent => {
          const leafId: string = fit.pane === findLeafById(current, firstLeafId)?.tileId ? firstLeafId : secondLeafId;
          return { cause: "expand", leafId, applied: findLeafById(next, leafId)?.collapsed !== true, short: fit };
        }),
      );
    },
    [activeTileSizingRef, config, isCollapseEnabled, readLayout, commitLayoutChange, measurementPort, reportPaneShort, viewportSizeRef],
  );

  const beginResize = React.useCallback(
    (
      event: React.PointerEvent<HTMLDivElement>,
      node: TilingSplitNode,
      gutterPx: number,
      sides: { a: SplitSide; b: SplitSide },
      bothCollapsedVoidLeafIds: readonly [string, string] | null,
    ): void => {
      if (!isResizeAxisEnabled(interactionCapabilities.resize, node.axis)) {
        return;
      }
      event.preventDefault();
      // Both-collapsed-siblings void: pressing the
      // divider un-collapses both instead of starting a ratio drag — see
      // `expandBothCollapsedVoidSiblings`.
      if (bothCollapsedVoidLeafIds != null) {
        expandBothCollapsedVoidSiblings(
          bothCollapsedVoidLeafIds[0],
          bothCollapsedVoidLeafIds[1],
        );
        return;
      }
      const splitContainer: HTMLDivElement | undefined =
        splitContainerRefs.current.get(node.id);
      if (splitContainer == null) {
        return;
      }

      const rect: DOMRect = splitContainer.getBoundingClientRect();
      const containerSizePx: number =
        node.axis === "horizontal" ? rect.width : rect.height;
      if (containerSizePx <= 1) {
        return;
      }

      // A selection left from before the press (a long-press on text, iOS's
      // handles) would stay highlighted through the whole drag.
      if (typeof window !== "undefined") {
        window.getSelection()?.removeAllRanges();
      }

      const startPointerPx: number =
        node.axis === "horizontal" ? event.clientX : event.clientY;
      // The drag starts from where the boundary is drawn: the stored ratio as
      // the split takes it (`gapPx` is the full gutter, gap plus handle).
      setResizeState({
        splitId: node.id,
        axis: node.axis,
        containerSizePx,
        startPointerPx,
        startRatio: dividerRatio(node.ratio, containerSizePx, gutterPx, sides.a, sides.b),
        gapPx: gutterPx,
        first: sides.a,
        second: sides.b,
      });

      if (
        event.currentTarget.setPointerCapture != null &&
        isPointerLikeEvent(event.nativeEvent)
      ) {
        event.currentTarget.setPointerCapture(event.nativeEvent.pointerId);
      }
    },
    [expandBothCollapsedVoidSiblings, interactionCapabilities.resize],
  );

  // Keyboard resize on a focused separator — the `layoutmsg splitratio` / `mfact`
  // analog. Arrow keys along the divider's resize axis step the split ratio
  // through the SAME `updateSplitRatio` reducer + placement's decision (each
  // side stops at its need) the pointer drag uses; Home/End jump to the
  // min/max, PageUp/PageDown take a
  // larger step. A vertical divider (axis `"horizontal"`) responds to
  // Left/Right; a horizontal divider (axis `"vertical"`) to Up/Down. Non-axis
  // keys are left alone (they bubble) so the separator stays keyboard-graceful.
  const handleSeparatorKeyDown = React.useCallback(
    (
      event: React.KeyboardEvent<HTMLDivElement>,
      node: TilingSplitNode,
      containerSizePx: number,
      gutterPx: number,
      sides: { a: SplitSide; b: SplitSide },
      bothCollapsedVoidLeafIds: readonly [string, string] | null,
    ): void => {
      if (!isResizeAxisEnabled(interactionCapabilities.resize, node.axis)) {
        return;
      }
      const isHorizontalDivider: boolean = node.axis === "horizontal";
      const decreaseKey: string = isHorizontalDivider ? "ArrowLeft" : "ArrowUp";
      const increaseKey: string = isHorizontalDivider
        ? "ArrowRight"
        : "ArrowDown";
      const SEPARATOR_RATIO_STEP: number = 0.02;
      const SEPARATOR_RATIO_PAGE_STEP: number = 0.1;
      // Step from the drawn ratio (clamped by floors and caps) rather than raw
      // `node.ratio`, so pressing an arrow key on a cap- or floor-clamped
      // divider moves immediately on the first keypress with zero dead travel.
      const drawnRatio: number = dividerRatio(
        node.ratio,
        containerSizePx,
        gutterPx,
        sides.a,
        sides.b,
      );
      let nextRatio: number | null = null;
      if (event.code === decreaseKey) {
        nextRatio = drawnRatio - SEPARATOR_RATIO_STEP;
      } else if (event.code === increaseKey) {
        nextRatio = drawnRatio + SEPARATOR_RATIO_STEP;
      } else if (event.code === "PageUp") {
        nextRatio = drawnRatio - SEPARATOR_RATIO_PAGE_STEP;
      } else if (event.code === "PageDown") {
        nextRatio = drawnRatio + SEPARATOR_RATIO_PAGE_STEP;
      } else if (event.code === "Home") {
        nextRatio = 0;
      } else if (event.code === "End") {
        nextRatio = 1;
      }
      if (nextRatio == null) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      // Both-collapsed-siblings void: nudging the
      // divider un-collapses both instead of stepping a ratio with no live
      // geometry effect while both sides are pinned to their collapse extent.
      if (bothCollapsedVoidLeafIds != null) {
        expandBothCollapsedVoidSiblings(
          bothCollapsedVoidLeafIds[0],
          bothCollapsedVoidLeafIds[1],
        );
        return;
      }
      const clampedRatio: number = dividerRatio(
        nextRatio,
        containerSizePx,
        gutterPx,
        sides.a,
        sides.b,
      );
      commitLayoutChange(updateSplitRatio(readLayout(), node.id, clampedRatio));
    },
    [
      expandBothCollapsedVoidSiblings,
      interactionCapabilities.resize,
      readLayout,
      commitLayoutChange,
    ],
  );

  const setFocusedLeaf = React.useCallback(
    (leafId: string): void => {
      if (!isFocusSelectionEnabled) {
        return;
      }
      // The focus this handler last asked for, else the committed one.
      const requestedFocus: string | null | undefined = requested.patch().focusedLeafId;
      const before: string | null = requestedFocus !== undefined ? requestedFocus : activeFocusedLeafId;
      requested.request({ focusedLeafId: leafId });
      controller.updateFocusHistory(
        (history: FocusHistory): FocusHistory =>
          pushFocusHistory(history, leafId),
      );
      controller.setFocus(leafId);
      // The pane already focused (DOM focus returning to it, a maximize moving
      // DOM focus there, a focus command moving DOM focus to the pane it just
      // reported) is no other pane: nothing to report.
      if (leafId !== before) {
        onFocusedLeafChange?.(leafId, "input");
      }
    },
    [activeFocusedLeafId, controller, isFocusSelectionEnabled, onFocusedLeafChange, requested],
  );

  // Empty the multi-selection. A no-op (same reference) when already empty so a
  // clear-on-every-interaction wiring never schedules a pointless re-render.
  const clearMultiSelection = React.useCallback((): void => {
    controller.setMultiSelect(
      (current: ReadonlyArray<TilingMultiSelectionEntry>): ReadonlyArray<TilingMultiSelectionEntry> =>
        current.length === 0 ? current : EMPTY_MULTI_SELECTION,
    );
  }, [controller]);

  // Toggle a pane's entry in/out of the multi-selection (Alt/Opt+click, a host
  // control): the pane when it is loose, its whole group when it is a member (a
  // member never enters the set). A no-op when the feature is disabled. Does
  // NOT touch focus — multi-selection and the single-focus pane are orthogonal.
  const toggleMultiSelect = React.useCallback(
    (leafId: string): void => {
      if (!isMultiSelectGroupingEnabled) {
        return;
      }
      const entry: TilingMultiSelectionEntry | null = multiSelectionEntryOf(layout, leafId);
      if (entry == null) {
        return;
      }
      controller.setMultiSelect(
        (current: ReadonlyArray<TilingMultiSelectionEntry>): ReadonlyArray<TilingMultiSelectionEntry> =>
          toggleMultiSelectionEntry(liveMultiSelection(current, layout, true), entry),
      );
    },
    [controller, isMultiSelectGroupingEnabled, layout],
  );

  const setMaximizedLeaf = React.useCallback(
    (nextLeafId: string | null): void => {
      if (!isMaximizeEnabled) {
        return;
      }
      // Compared with what this handler asked for only: the committed value
      // is not the one to compare (a lift reports its restore while the drawn
      // maximize is already none).
      const requestedMaximize: string | null | undefined = requested.patch().maximizedLeafId;
      if (requestedMaximize !== undefined && requestedMaximize === nextLeafId) {
        return;
      }
      requested.request({ maximizedLeafId: nextLeafId });
      controller.setMaximize(nextLeafId);
      onMaximizedLeafChange?.(nextLeafId, "input");
    },
    [controller, isMaximizeEnabled, onMaximizedLeafChange, requested],
  );

  // The carry's claim is over once the drag is held again or has ended.
  React.useLayoutEffect((): void => {
    if (
      carryClaimWorkspaceId != null &&
      (dragState.phase === "dragging" || (dragState.phase === "idle" && pendingSpringLoadRearm == null))
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the claim's marker ends with the drag's next phase, before paint
      setCarryClaimWorkspaceId(null);
    }
  }, [carryClaimWorkspaceId, dragState.phase, pendingSpringLoadRearm]);

  // The lift of a pickup: reported once per drag before paint, the id it took
  // kept for the end. The end gives it back where the drag leaves no pane it
  // placed (reported where the value differs, `liftGiveBack`), decided once;
  // a carry's claim decides nothing (the drag goes on in the destination).
  // Idle forgets the record; a drag that went idle without settling here (a
  // rearm dropped, a release before the rearm) ends as a cancel.
  React.useLayoutEffect((): void => {
    if (isCarryOverHeldMaximize && controlledMaximizedLeafId != null && pendingSpringLoadRearm != null) {
      liftEndedRef.current = false;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the carry's lift of a maximize the host kept, reported before paint
      setLiftRecord({
        workspaceId: paneWorkspaceId,
        leafId: controlledMaximizedLeafId,
        carriedLeafIds: pendingSpringLoadRearm.carriedLeafIds,
      });
      setMaximizedLeaf(null);
      return;
    }
    if (isLiftOfMaximized || dragState.phase === "dragging") {
      if (
        isLiftOfMaximized &&
        liftRestoredLeafId == null &&
        isMaximizeEnabled &&
        controlledMaximizedLeafId != null &&
        findLeafById(layout, controlledMaximizedLeafId) != null
      ) {
        liftEndedRef.current = false;
        setLiftRecord({ workspaceId: paneWorkspaceId, leafId: controlledMaximizedLeafId, carriedLeafIds: EMPTY_LEAF_IDS });
        setMaximizedLeaf(null);
      }
      return;
    }
    if (pendingSpringLoadRearm != null) {
      return;
    }
    if (dragState.phase === "settling") {
      if (liftRestoredLeafId != null && !liftEndedRef.current) {
        liftEndedRef.current = true;
        if (liftEndGiveBack != null) {
          setMaximizedLeaf(liftEndGiveBack);
        }
      }
      return;
    }
    if (liftRestoredLeafId != null && !liftEndedRef.current) {
      liftEndedRef.current = true;
      const unsettledGiveBack: string | null = liftGiveBack({
        end: "cancel",
        lifted: liftRestoredLeafId,
        held: controlledMaximizedLeafId,
        layout,
        carriedLeafIds: liftCarriedLeafIds,
        heldLeafIds: EMPTY_LEAF_IDS,
        maximizeEnabled: isMaximizeEnabled,
      });
      if (unsettledGiveBack != null) {
        setMaximizedLeaf(unsettledGiveBack);
      }
    }
    if (liftRecord != null) {
      setLiftRecord(null);
    }
  }, [
    dragState.phase,
    isCarryOverHeldMaximize,
    isLiftOfMaximized,
    liftRestoredLeafId,
    liftCarriedLeafIds,
    liftEndGiveBack,
    liftRecord,
    pendingSpringLoadRearm,
    paneWorkspaceId,
    controlledMaximizedLeafId,
    isMaximizeEnabled,
    layout,
    setMaximizedLeaf,
  ]);
  // The wrapper's step reads the lift of the workspace on screen.
  React.useLayoutEffect((): void => {
    if (liftRecordRef != null) {
      liftRecordRef.current = liftRestoredLeafId != null ? liftRecord : null;
    }
  }, [liftRecord, liftRecordRef, liftRestoredLeafId]);

  // The extent a collapsed pane keeps along its parent's axis: the router's
  // `toggle-collapse` and `set-collapsed` pin it (`collapsedExtentPx` in the
  // command state).
  const resolvedCollapsedExtentPx: number =
    config.collapsedExtentPx ?? TILING_DEFAULT_COLLAPSED_EXTENT_PX;

  const cancelPaneSwitcher = React.useCallback((): void => {
    controller.setSwitcher(null);
  }, [controller]);

  // Move DOM focus onto a pane element so the document listener's
  // focus-within engagement check keeps holding after keyboard focus nav (no
  // dependence on the pointer staying over the instance).
  const focusLeafElement = React.useCallback((leafId: string): void => {
    findPaneRoot(rootRef.current, leafId)?.focus({ preventScroll: true });
  }, []);

  // --- The command router's state and effect step ---------------------------
  // The router (`routeTilingCommand`) is pure: this renderer hands it a
  // snapshot of its command state and applies the step it returns. The
  // snapshot reads what the router read before it was pure: the render's
  // gates, fold, layout, focus and drawn maximize; the controller's move mode
  // and focus history at call time; the stage size, config and expected tiles
  // from their refs; and the DOM through a lazy measure port (most commands
  // measure nothing). `canRun` asks the same router with the same snapshot.
  const commandMeasure: TilingCommandMeasure = React.useMemo(
    (): TilingCommandMeasure => ({
      paneSize: (leafId: string): TilingCommandSize | null => {
        // Root-scoped (as the focus and maximize paths are), so a pane drawn
        // outside the viewport subtree still resolves.
        const rect: DOMRect | null = measurementPort.measureLeafRect(leafId);
        if (rect == null) {
          return null;
        }
        // The LAYOUT size: mid-glide the box can be popping in (scaled), so
        // prefer the element's offset size, which no transform changes.
        const pane: HTMLElement | null = findPaneRoot(rootRef.current, leafId);
        return {
          width: Math.round(pane != null && pane.offsetWidth > 0 ? pane.offsetWidth : rect.width),
          height: Math.round(pane != null && pane.offsetHeight > 0 ? pane.offsetHeight : rect.height),
        };
      },
      // The viewport's committed size, in whole pixels: the size the notice compares, so an answer that reads it
      // never changes without a tell. Before the first measure: none (the router reads the stage).
      viewport: (): TilingCommandSize | null => {
        const size: { readonly width: number; readonly height: number } = viewportSizeRef.current;
        return size.width > 1 && size.height > 1 ? { width: size.width, height: size.height } : null;
      },
      paneFocusable: (leafId: string): boolean => isFocusablePane(findPaneRoot(rootRef.current, leafId)),
    }),
    [measurementPort, viewportSizeRef],
  );
  const defaultLayoutRef = useLatestRef<TilingLayoutNode | undefined>(defaultLayout);
  const fitToContentRef = useLatestRef<TilingFitToContent | undefined>(fitToContent);
  const paneWorkspaceIdRef = useLatestRef<string>(paneWorkspaceId);
  // The router's snapshot, with the latest-ref fields passed in: a handler or
  // the handle reads them from the refs (the last commit), the document focus
  // and the live move mode; a render passes its own values (a render never
  // reads a latest ref or the document).
  const commandStateWith = React.useCallback(
    (
      latest: Pick<
        TilingCommandState,
        | "stage"
        | "config"
        | "expectedTileIds"
        | "tiles"
        | "workspaces"
        | "domFocusLeafId"
        | "moveMode"
        | "measure"
        | "multiSelection"
        | "defaultLayout"
      >,
    ): TilingCommandState => ({
      gates: commandGates,
      folded: isLayoutFolded,
      layout,
      focusedLeafId: activeFocusedLeafId,
      maximizedLeafId: activeMaximizedLeafId,
      focusHistory: controller.getFocusHistory(),
      collapsedExtentPx: resolvedCollapsedExtentPx,
      ...latest,
    }),
    [
      activeFocusedLeafId,
      activeMaximizedLeafId,
      commandGates,
      controller,
      isLayoutFolded,
      layout,
      resolvedCollapsedExtentPx,
    ],
  );
  const readCommandState = React.useCallback(
    (): TilingCommandState => {
      const workspaces: TilingWorkspaceCommandState | null = readWorkspaceCommandState?.() ?? null;
      return commandStateWith({
        defaultLayout: defaultLayoutRef.current,
        stage: viewportSizeRef.current,
        config: configRef.current,
        // Set mode: the tiles of the set this handler asked for.
        expectedTileIds: workspaces?.activeTileIds ?? expectedTileIdsRef.current,
        tiles: tilesRef.current,
        workspaces,
        domFocusLeafId: paneOfDocumentFocus(rootRef.current),
        moveMode: controller.getState().moveMode,
        measure: commandMeasure,
        // Read live, like move mode: a command that emptied the set is seen by the next one in the handler.
        multiSelection: isMultiSelectGroupingEnabled ? controller.getState().multiSelect : EMPTY_MULTI_SELECTION,
      });
    },
    [
      commandMeasure,
      commandStateWith,
      configRef,
      controller,
      defaultLayoutRef,
      expectedTileIdsRef,
      isMultiSelectGroupingEnabled,
      readWorkspaceCommandState,
      tilesRef,
      viewportSizeRef,
    ],
  );
  // The effect step: the router's step applied in today's order (move mode,
  // layout, settle, focus, maximize, document focus); a workspace step goes to
  // the set-mode wrapper. Each field is a change: the router kept only those.
  const applyCommandStep = React.useCallback(
    (step: TilingCommandStep, via: TilingWorkspaceCommandDispatchVia): void => {
      if (step.moveMode !== undefined) {
        controller.setMoveMode(step.moveMode);
      }
      if (step.layout !== undefined) {
        commitLayoutChange(step.layout);
      }
      if (step.clearMultiSelection === true) {
        clearMultiSelection();
      }
      if (step.settle === true) {
        armLayoutIdleSettle();
      }
      if (step.focus !== undefined) {
        // Pushes the same history the step carries.
        setFocusedLeaf(step.focus.leafId);
      }
      if (step.maximizedLeafId !== undefined) {
        setMaximizedLeaf(step.maximizedLeafId);
      }
      if (step.domFocusLeafId !== undefined) {
        focusLeafElement(step.domFocusLeafId);
      }
      if (step.workspaces !== undefined) {
        onWorkspaceStep?.(step.workspaces, via);
      }
    },
    [
      armLayoutIdleSettle,
      clearMultiSelection,
      commitLayoutChange,
      controller,
      focusLeafElement,
      onWorkspaceStep,
      setFocusedLeaf,
      setMaximizedLeaf,
    ],
  );

  // --- Fit to content, and the reset it follows ------------------------------
  // `fit-to-content` only asks: it fills the one slot (`engine/fit-step`) and
  // renders this renderer once. The slot runs in a layout effect of that
  // commit, before paint, so a fit reads the layout the host holds by then: a
  // host that set its own layout in the same handler (a reset it keeps itself)
  // gets that layout fitted, never one built from the layout before it.
  // While the gate is closed (`readFitGate`) the slot waits, and each commit
  // asks again: every term of the gate changes with a commit.
  //
  // A reset waits in the same slot, so a fit after it in the handler makes
  // one change of the two. Only where there is a `fitToContent` to wait for
  // (else it is reported at once, as any command is), and any other command
  // after it reports it first.
  const [, renderForFit] = React.useReducer((count: number): number => count + 1, 0);
  // What this handler had asked for before the held reset, and with it. The
  // reset is asked for at once (a command or a `canRun` after it reads it),
  // and taken back just before it is reported, so it is reported as a change.
  const heldResetPatchRef = React.useRef<{
    readonly before: TilingRequestedPatch;
    readonly asked: TilingRequestedPatch;
  } | null>(null);
  // The host's answer to the last report: a layout of its own, or the one
  // reported. One that keeps its layout has refused it, or has not got to it.
  const hostAnswerRef = React.useRef<{
    readonly reported: TilingLayoutNode | null;
    readonly at: number;
    readonly answered: boolean;
  }>({ reported: null, at: 0, answered: true });
  const lastDrawnLayoutRef = React.useRef<TilingLayoutNode | null>(null);
  const lastDrawnWorkspaceIdRef = React.useRef<string>(paneWorkspaceId);
  const fitAnswerTimerRef = React.useRef<number | null>(null);
  const clearFitAnswerTimer = React.useCallback((): void => {
    if (fitAnswerTimerRef.current != null) {
      frameLoop.clearTimer(fitAnswerTimerRef.current);
      fitAnswerTimerRef.current = null;
    }
  }, [frameLoop]);
  // Development: the last reset reported, to tell a host that puts the old layout back.
  const reportedResetRef = React.useRef<{
    readonly from: TilingLayoutNode;
    readonly to: TilingLayoutNode;
    readonly at: number;
  } | null>(null);

  const isHostSettled = React.useCallback((): boolean => {
    const answer = hostAnswerRef.current;
    if (requested.lastReportedLayout() !== answer.reported) {
      return false; // reported in this very handler
    }
    return answer.answered || frameLoop.now() - answer.at >= FIT_HOST_ANSWER_MS;
  }, [frameLoop, requested]);

  const readFitGate = React.useCallback(
    (): FitGate => ({
      measured:
        isContainerMeasuredRef.current && measuredSizeRef.current.width > 0 && measuredSizeRef.current.height > 0,
      paneDrag: controller.getState().drag.phase !== "idle",
      springLoadRearming: pendingSpringLoadRearmRef.current != null,
      dividerDrag: resizeStateRef.current != null,
      // A fit asked for a workspace the host has not switched to yet waits for it.
      settled: isHostSettled() && fitSlot.read().workspaceId === paneWorkspaceIdRef.current,
    }),
    [controller, fitSlot, isContainerMeasuredRef, isHostSettled, paneWorkspaceIdRef, resizeStateRef],
  );

  /** Run what waits in the slot, if the gate lets it: at most one layout change, and one report of a short pane. */
  const flushFit = React.useCallback((): void => {
    const slot: FitSlotState = fitSlot.read();
    if (!slot.held && slot.pendingReset === null) {
      clearFitAnswerTimer();
      return;
    }
    const fit: TilingFitToContent | undefined = fitToContentRef.current;
    const gate: FitGate = readFitGate();
    if (fitStep(slot.held, gate, fit != null).held) {
      if (isHostSettled()) {
        clearFitAnswerTimer(); // what still closes the gate opens it with a commit
      } else if (fitAnswerTimerRef.current == null) {
        // No commit comes from a host that refused the last report: ask again once its time is up. A layout reported in
        // this very handler has waited for nothing yet: the commit after it notes when it was reported.
        const answer = hostAnswerRef.current;
        const waited: number = requested.lastReportedLayout() !== answer.reported ? 0 : frameLoop.now() - answer.at;
        fitAnswerTimerRef.current = frameLoop.setTimer((): void => {
          fitAnswerTimerRef.current = null;
          renderForFit();
        }, Math.max(0, FIT_HOST_ANSWER_MS - waited));
      }
      return;
    }
    clearFitAnswerTimer();
    const patch = heldResetPatchRef.current;
    heldResetPatchRef.current = null;
    if (slot.pendingReset !== null && patch != null && requested.patch() === patch.asked) {
      requested.clear();
      requested.request(patch.before);
    }
    const ready: FitSlotState =
      slot.pendingReset !== null && heldWorkspaceReset != null
        ? { ...slot, pendingReset: heldWorkspaceReset.due() }
        : slot;
    const current: TilingLayoutNode = readLayout();
    const result: FitFlushResult = flushFitSlot(ready, current, gate, fit != null, (base: TilingLayoutNode) =>
      fit != null
        ? fitLayoutToContent(base, measuredSizeRef.current, configRef.current, fit, { tiles: tilesRef.current })
        : { layout: base, short: null },
    );
    fitSlot.write(result.state);
    if (ready.pendingReset !== null) {
      reportedResetRef.current = result.commit ? { from: current, to: result.layout, at: frameLoop.now() } : null;
    }
    if (ready.pendingReset !== null && heldWorkspaceReset != null) {
      // Also where the active layout stays as it is: the reset may change another workspace, or a name.
      heldWorkspaceReset.report(result.layout);
    } else if (result.commit) {
      commitLayoutChange(result.layout);
    }
    const leafId: string | null = result.short != null ? firstShortLeafId(result.layout, result.short) : null;
    if (result.short != null && leafId != null) {
      reportPaneShort([{ cause: "fit-to-content", leafId, applied: true, short: result.short }]);
    }
  }, [
    clearFitAnswerTimer,
    commitLayoutChange,
    configRef,
    fitSlot,
    fitToContentRef,
    frameLoop,
    heldWorkspaceReset,
    isHostSettled,
    readFitGate,
    readLayout,
    reportPaneShort,
    requested,
    tilesRef,
  ]);

  /** Fill the slot with a fit of the workspace this handler is on. */
  const askFit = React.useCallback(
    (workspaceId: string): void => {
      fitSlot.write(queueFitRequest(switchFitWorkspace(fitSlot.read(), workspaceId), true));
      renderForFit();
    },
    [fitSlot],
  );

  /** Hold the reset `step` makes for a fit after it. `false`: nothing to wait for, the caller applies the step. */
  const holdReset = React.useCallback(
    (command: TilingCommand, step: TilingCommandStep, workspaceId: string): boolean => {
      if (fitToContentRef.current == null) {
        return false;
      }
      const before: TilingRequestedPatch = requested.patch();
      let layoutOfReset: TilingLayoutNode | null = null;
      if (command.kind === "reset-layout" && step.layout !== undefined) {
        layoutOfReset = step.layout;
        requested.request({ layout: layoutOfReset });
      } else if (
        (command.kind === "reset-workspace" || command.kind === "reset-workspaces") &&
        step.workspaces !== undefined
      ) {
        layoutOfReset = heldWorkspaceReset?.hold(command, step.workspaces) ?? null;
      }
      if (layoutOfReset == null) {
        return false;
      }
      heldResetPatchRef.current = { before, asked: requested.patch() };
      fitSlot.write(queueResetForFit(switchFitWorkspace(fitSlot.read(), workspaceId), layoutOfReset));
      renderForFit();
      return true;
    },
    [fitSlot, fitToContentRef, heldWorkspaceReset, requested],
  );

  /** Whether `command` would change anything now: exactly when `dispatchCommand` would. */
  const canRunCommand = React.useCallback(
    (command: TilingCommand): boolean => canRunTilingCommand(requested.read(readCommandState()), command),
    [readCommandState, requested],
  );

  // The ONE command path. The keyboard layer, the imperative handle, the tab
  // strip, the Group button and the pane title-bar controls (maximize,
  // collapse, sizing, acquire space) all funnel a `TilingCommand` through here:
  // snapshot, pure router, effect step. Returns `true` exactly when the router
  // returned a step, i.e. when `canRun` said so: the keyboard caller uses it to
  // decide `preventDefault`, so a command that changes nothing leaves its key to
  // the browser. The macOS-switcher held-modifier OVERLAY flow is NOT here: it is
  // a keyboard-only modal interaction kept in `runTilingKeyDown`; a direct
  // `focus-cycle` dispatch always activates immediately.
  const dispatchCommand = React.useCallback(
    (
      command: TilingCommand,
      via: TilingWorkspaceCommandDispatchVia = "command",
    ): boolean => {
      if (command.kind !== "fit-to-content" && fitSlot.read().pendingReset !== null && canRunCommand(command)) {
        // Only a fit joins a held reset: before any other command the reset is reported, and the command reads it.
        flushFit();
      }
      // The state this handler has asked for so far, laid over the commit.
      const state: TilingCommandState = requested.read(readCommandState());
      const verdict: TilingCommandVerdict = routeTilingCommandVerdict(state, command);
      if (!("step" in verdict)) {
        // An expand that stays collapsed for want of room changes nothing, and says so.
        if (verdict.refused === "fit") {
          reportPaneShort([verdict.paneShort]);
        }
        return false;
      }
      // The workspace this handler is on: the one it switched to, else the one drawn.
      const workspaceId: string = state.workspaces?.set.activeId ?? paneWorkspaceIdRef.current;
      if (verdict.step.fitToContent === true) {
        askFit(workspaceId);
        return true;
      }
      if (holdReset(command, verdict.step, workspaceId)) {
        return true;
      }
      applyCommandStep(verdict.step, via);
      if (verdict.step.paneShort !== undefined) {
        reportPaneShort([verdict.step.paneShort]);
      }
      return true;
    },
    [
      applyCommandStep,
      askFit,
      canRunCommand,
      fitSlot,
      flushFit,
      holdReset,
      paneWorkspaceIdRef,
      readCommandState,
      reportPaneShort,
      requested,
    ],
  );
  // The dispatch of the last commit, for the pane title-bar callbacks: a tile
  // may hold a callback across renders (a memoized handler, a timer), and its
  // press must act on the state of now, not of the render that made it.
  const dispatchCommandRef = useLatestRef(dispatchCommand);
  const countTitleBarPress = useTitleBarDoublePress({
    enabled: isTitleBarDoubleClickEnabled,
    isDragging: (): boolean => controller.getState().drag.phase === "dragging",
    onDouble: (leafId: string): void => {
      dispatchCommandRef.current(paneControlCommand(leafId, { kind: "maximize" }));
    },
  });

  // A pane tab, a switcher card and the switcher's commit are one command:
  // `focus-jump` with the pane's number in the state this handler has asked
  // for (a restore or a maximize earlier in the same handler counts). A pane
  // with no number there (its group now stands for another member) does
  // nothing. `focus-jump` focuses the pane and, while a pane is maximized,
  // maximizes it; it never moves document focus, so the strip's arrow keys
  // keep focus on the tab.
  const activatePaneTab = React.useCallback(
    (leafId: string): void => {
      const state: TilingCommandState = requested.read(readCommandState());
      const paneNumber: number | null = paneNumberOf(readNumberedPaneIds(state.layout, state.maximizedLeafId), leafId);
      if (paneNumber != null) {
        dispatchCommandRef.current({ kind: "focus-jump", paneNumber });
      }
    },
    [dispatchCommandRef, readCommandState, requested],
  );

  // Commit the in-flight switcher: activate the highlighted pane and close
  // the overlay. Reads the latest selection off the controller store so the
  // document keyup listener need not re-subscribe on every highlight advance.
  const commitPaneSwitcherSelection = React.useCallback((): void => {
    const switcherState: TilingPaneSwitcherState | null =
      controller.getState().switcher;
    if (switcherState != null) {
      activatePaneTab(commitPaneSwitcher(switcherState));
    }
    controller.setSwitcher(null);
  }, [activatePaneTab, controller]);

  // What `group-multi-selection` would do with this render's multi-selection
  // (`multiSelectionAction` on every pane and the handle's read): the same
  // reading of the set the router plans with, so "group" and "add-to-group" are
  // exactly the values for which the command changes the layout. `null` while
  // the feature is off (the set is then empty).
  const multiSelectionActionNow: MultiSelectionAction | null = React.useMemo(
    (): MultiSelectionAction | null => multiSelectionAction(layout, multiSelection),
    [layout, multiSelection],
  );
  // The handle's read (`multiSelection()`): the set and its action in one
  // object, the same object until either changes. Keyed on their values: a
  // store array pruned to the same entries is no change.
  const multiSelectionKey: string = multiSelectionKeyOf(multiSelection, multiSelectionActionNow);
  const multiSelectionRead: TilingMultiSelection = React.useMemo(
    (): TilingMultiSelection => ({ entries: multiSelection, action: multiSelectionActionNow }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the values, so an equal set keeps its object
    [multiSelectionKey],
  );
  const multiSelectionReadRef = useLatestRef(multiSelectionRead);

  // How the default tile draws the controls that follow the router's verdict (the acquire-space arrows, collapse),
  // and the answers every pane's render args carry (`canToggleCollapse`, `canAcquireSpace`): one computation, the
  // verdict of each pane's command asked in render with the state `canRun` asks for this commit (the layout, the
  // gates, the config, the collapsed extent, the viewport in whole pixels). Both commands name their pane, and neither
  // reads focus, the maximize or the fold (the fold refuses only move commands), so those are not inputs: a focus move
  // or a maximize asks nothing (C1 compares every answer with `canRun` under both). The config is keyed by its values
  // (a host often passes a new literal on every render), so a host re-render with an equal config asks nothing. A pane
  // drag's frames change none of these inputs (the drag frame's tree is not one, this is the committed layout), so a
  // drag asks nothing until its drop commits.
  const paneControlsConfigKey: string = JSON.stringify(config);
  const paneControlsConfig: TilingLayoutConfig = React.useMemo(
    (): TilingLayoutConfig => config,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the values, so an equal config keeps its object
    [paneControlsConfigKey],
  );
  const paneControlsByLeafId: ReadonlyMap<string, TilingPaneControlsAvailability> = React.useMemo(
    (): ReadonlyMap<string, TilingPaneControlsAvailability> =>
      paneControlsAvailability({
        layout,
        gates: commandGates,
        gapPx: paneControlsConfig.gapPx,
        minPaneSizePx: paneControlsConfig.minPaneSizePx,
        collapsedExtentPx: resolvedCollapsedExtentPx,
        viewport: isViewportMeasured ? { width: viewportSize.width, height: viewportSize.height } : null,
        config: paneControlsConfig,
        tiles: activeTileSizing,
      }),
    [
      activeTileSizing,
      commandGates,
      paneControlsConfig,
      isViewportMeasured,
      layout,
      resolvedCollapsedExtentPx,
      viewportSize.height,
      viewportSize.width,
    ],
  );

  // The pane Group control: `group-multi-selection` with the clicked pane as
  // the host, through the one command path (the router empties the set only
  // when the layout changed).
  const groupMultiSelection = React.useCallback(
    (clickedLeafId: string): void => {
      dispatchCommand({ kind: "group-multi-selection", host: clickedLeafId });
    },
    [dispatchCommand],
  );
  // The pane Cancel control (`onClearMultiSelection`): the `clear-multi-selection`
  // command, the one path Escape takes too. Stable: a tile may hold it.
  const dispatchClearMultiSelection = React.useCallback((): void => {
    dispatchCommandRef.current({ kind: "clear-multi-selection" });
  }, [dispatchCommandRef]);

  // The set's invariant: after any change to the layout, an entry that is no
  // longer a loose pane or a whole group (a pane that joined a group, a group
  // that dissolved, anything removed) leaves the set, in order; with the
  // feature off the set is empty. A layout effect, so a listener told of this
  // commit reads the pruned set.
  React.useLayoutEffect((): void => {
    controller.setMultiSelect(
      (current: ReadonlyArray<TilingMultiSelectionEntry>): ReadonlyArray<TilingMultiSelectionEntry> =>
        liveMultiSelection(current, layout, isMultiSelectGroupingEnabled),
    );
  }, [controller, isMultiSelectGroupingEnabled, layout]);

  // Public imperative handle: a consumer holds a `ref` and drives the tiler
  // programmatically (the Hyprland `dispatch` analog), and asks first whether a
  // command would do anything (`canRun`): the same router, the same snapshot.
  React.useImperativeHandle(
    ref,
    (): TilingCommandHandle => ({
      dispatch: (command: TilingCommand): void => {
        dispatchCommand(command);
      },
      canRun: canRunCommand,
      subscribe: commandNotice.subscribe,
      version: commandNotice.version,
      multiSelection: (): TilingMultiSelection => multiSelectionReadRef.current,
    }),
    [canRunCommand, commandNotice, dispatchCommand, multiSelectionReadRef],
  );

  // Command-state notifications: a host asking `canRun` re-reads when a router
  // input changed in a commit (gates, fold, layout, focus, drawn maximize, move
  // mode, the config, the expected tiles, the workspace reader, the viewport's
  // size in whole pixels). The config and the tile ids compare by value, as a
  // host often passes new literals. Asked from a layout effect, so a strip
  // corrects before paint; never per frame of a pane drag (the drag's store
  // changes are not inputs). A pane's measured size and document-focus moves
  // notify no one. Declared after the handle: a handle that changed is cleared
  // before the layout effects and set again by its own effect, and the notice
  // may tell from here (a listener's `canRun` needs the handle).
  const seenCommandInputsRef = React.useRef<{
    readonly readCommandState: typeof readCommandState;
    readonly moveModeState: TilingMoveModeState | null;
    readonly config: TilingLayoutConfig;
    readonly expectedTileIds: ReadonlyArray<string>;
    readonly tileSizingKey: string;
    readonly multiSelection: TilingMultiSelection;
    readonly viewportWidth: number;
    readonly viewportHeight: number;
    readonly defaultLayout: TilingLayoutNode | undefined;
  } | null>(null);
  React.useLayoutEffect((): void => {
    const seen = seenCommandInputsRef.current;
    seenCommandInputsRef.current = {
      readCommandState,
      moveModeState,
      config,
      expectedTileIds,
      tileSizingKey,
      multiSelection: multiSelectionRead,
      viewportWidth: viewportSize.width,
      viewportHeight: viewportSize.height,
      defaultLayout,
    };
    if (
      seen == null ||
      seen.readCommandState !== readCommandState ||
      seen.moveModeState !== moveModeState ||
      seen.multiSelection !== multiSelectionRead ||
      seen.viewportWidth !== viewportSize.width ||
      seen.viewportHeight !== viewportSize.height ||
      seen.tileSizingKey !== tileSizingKey ||
      !sameData(seen.config, config) ||
      !sameData(seen.defaultLayout, defaultLayout) ||
      !sameData(seen.expectedTileIds, expectedTileIds)
    ) {
      commandNotice.ask(false);
    }
  });

  // The timer goes with the workspace it was armed for, and with the renderer. A layout effect: React runs its cleanup
  // before any layout effect of the commit, so a fit held for the workspace arrived at arms its own timer below.
  React.useLayoutEffect((): (() => void) => clearFitAnswerTimer, [clearFitAnswerTimer, paneWorkspaceId]);
  // Every commit, before paint: note the host's answer to the last report,
  // then run the slot. After the measure effect above, so a first measure is
  // in the gate; after the notice, so its listeners read this commit.
  React.useLayoutEffect((): void => {
    const switched: boolean = lastDrawnWorkspaceIdRef.current !== paneWorkspaceId;
    lastDrawnWorkspaceIdRef.current = paneWorkspaceId;
    if (switched) {
      reportedResetRef.current = null; // the layout of another workspace never overwrites the reset
    }
    // A switch answers what was reported before it, also where both workspaces hold the same layout.
    const hostChanged: boolean = switched || lastDrawnLayoutRef.current !== layout;
    lastDrawnLayoutRef.current = layout;
    const reported: TilingLayoutNode | null = requested.lastReportedLayout();
    const answer = hostAnswerRef.current;
    if (answer.reported !== reported || !answer.answered) {
      hostAnswerRef.current = {
        reported,
        at: answer.reported !== reported ? frameLoop.now() : answer.at,
        answered: hostChanged || reported == null || layoutsEqual(reported, layout),
      };
    }
    const reset = reportedResetRef.current;
    if (reset != null && hostChanged && !layoutsEqual(layout, reset.to)) {
      reportedResetRef.current = null;
      if (
        isDevelopment() &&
        frameLoop.now() - reset.at < RESET_OVERWRITE_MS &&
        layoutsEqual(layout, reset.from)
      ) {
        // eslint-disable-next-line no-console -- a development warning: the host undid the reset it was just told
        console.warn(
          "[hypr-tiling] a reset was overwritten by the layout from before it. A handler wrote back a layout it read before the reset (a stale closure); write from the reported layout, or with a state updater.",
        );
      }
    }
    flushFit();
  });

  // Single keyboard dispatch shared by the document-level keydown listener.
  // Returns true when the event was handled (caller may have already called
  // `preventDefault`), false when the renderer left the key alone.
  const runTilingKeyDown = React.useCallback(
    (
      event: {
        code: string;
        key: string;
        altKey: boolean;
        ctrlKey: boolean;
        metaKey: boolean;
        shiftKey: boolean;
      },
      preventDefault: () => void,
    ): void => {
      // While the switcher is open, Escape cancels the switch (without falling
      // through to maximize-restore), regardless of which capability owns Escape.
      if (controller.getState().switcher != null && event.code === "Escape") {
        preventDefault();
        cancelPaneSwitcher();
        return;
      }
      // Move mode is modal: while it is open, Escape cancels, bare Enter commits
      // (the one move rule), the focus-direction bindings aim the destination,
      // and every other key is swallowed so the move stays predictable (the one
      // place a key is consumed whether or not its command runs).
      if (controller.getState().moveMode != null) {
        if (event.code === "Escape") {
          preventDefault();
          dispatchCommand({ kind: "cancel-move-mode" }, "key");
          return;
        }
        if (
          event.code === "Enter" &&
          !event.altKey &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.shiftKey
        ) {
          preventDefault();
          dispatchCommand({ kind: "commit-move-mode" }, "key");
          return;
        }
        const moveAction: TilingKeyboardAction | null = matchKeymapAction(
          {
            code: event.code,
            key: event.key,
            altKey: event.altKey,
            ctrlKey: event.ctrlKey,
            metaKey: event.metaKey,
            shiftKey: event.shiftKey,
          },
          keymap,
          {
            maximizeEnabled: false,
            paneSwitchingEnabled: false,
            focusEnabled: true,
            rearrangeEnabled: false,
          },
        );
        if (moveAction != null && moveAction.kind === "focus-direction") {
          preventDefault();
          dispatchCommand({ kind: "move-aim", direction: moveAction.direction }, "key");
        }
        return;
      }
      // Multi-selection is a transient mode: Escape empties it (and consumes the
      // press) before host bindings and the keymap, so a stray selection clears
      // without also triggering another Escape binding (e.g. restore). The one
      // path: the `clear-multi-selection` command, a change only while the set
      // has an entry.
      if (event.code === "Escape" && dispatchCommand({ kind: "clear-multi-selection" }, "key")) {
        preventDefault();
        return;
      }
      // Public binding registry, highest
      // precedence: a consumer chord→command binding ALWAYS wins (augments or
      // overrides a default). A custom binding routes straight through the
      // command router with no switcher-overlay modal flow (immediate, like a
      // programmatic dispatch). A matched binding consumes the resolution even
      // when its command is gated out (returns a no-op) so it predictably
      // shadows any default on that chord.
      const customCommand: TilingCommand | null = matchKeyBinding(
        event,
        interactionCapabilities.keyBindings.bindings,
      );
      if (customCommand != null) {
        if (dispatchCommand(customCommand, "key")) {
          preventDefault();
        }
        return;
      }
      // `replaceDefaults` suppresses the built-in keymap path entirely — only
      // the consumer bindings above are live.
      if (interactionCapabilities.keyBindings.replaceDefaults) {
        return;
      }
      const action: TilingKeyboardAction | null = matchKeymapAction(
        {
          code: event.code,
          key: event.key,
          altKey: event.altKey,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          shiftKey: event.shiftKey,
        },
        keymap,
        // Chord precedence by capability; whether the matched command does
        // anything (a fold, an edge, nothing maximized) is the router's.
        commandGates,
      );
      if (action == null) {
        return;
      }
      if (action.kind === "previous-pane" || action.kind === "next-pane") {
        const direction: "next" | "previous" =
          action.kind === "next-pane" ? "next" : "previous";
        const cycleChord =
          direction === "next" ? keymap.nextPane : keymap.previousPane;
        // macOS Cmd+Tab flow: when the overlay is enabled and the cycle chord
        // carries a held modifier, open/advance the visual switcher instead of
        // activating immediately. The selection commits on modifier release.
        // This is a keyboard-only modal interaction, so it stays out of
        // `dispatchCommand` (a direct `focus-cycle` dispatch always activates).
        if (showSwitcherOverlay && chordRequiresModifier(cycleChord)) {
          const holdModifiers = {
            alt: cycleChord.alt,
            ctrl: cycleChord.ctrl,
            meta: cycleChord.meta,
            shift: cycleChord.shift,
          };
          const currentSwitcherState: TilingPaneSwitcherState | null =
            controller.getState().switcher;
          if (currentSwitcherState == null) {
            // The switcher counts the numbered panes, as its cards do.
            const opened: TilingPaneSwitcherState | null = openPaneSwitcher(
              paneTabLeafIds,
              activeFocusedLeafId,
              direction,
              holdModifiers,
            );
            if (opened == null) {
              return;
            }
            preventDefault();
            controller.setSwitcher(opened);
            return;
          }
          preventDefault();
          controller.setSwitcher(
            advancePaneSwitcher(paneTabLeafIds, currentSwitcherState, direction),
          );
          return;
        }
        if (dispatchCommand({ kind: "focus-cycle", direction })) {
          preventDefault();
        }
        return;
      }
      if (action.kind === "jump-to-pane") {
        // jump-to-pane: while the switcher is open, the digit re-targets the
        // highlight (commit still happens on modifier release); otherwise it
        // routes through the command router as a direct focus-jump.
        const currentSwitcherState: TilingPaneSwitcherState | null =
          controller.getState().switcher;
        if (showSwitcherOverlay && currentSwitcherState != null) {
          const nextSwitcherState: TilingPaneSwitcherState = jumpPaneSwitcher(
            paneTabLeafIds,
            currentSwitcherState,
            action.paneNumber,
          );
          preventDefault();
          controller.setSwitcher(nextSwitcherState);
          return;
        }
        if (
          dispatchCommand({ kind: "focus-jump", paneNumber: action.paneNumber })
        ) {
          preventDefault();
        }
        return;
      }
      // Alt+G (the `toggleGroup` chord's default binding), one rule: while any
      // entry is in the multi-selection it acts on the set
      // (`group-multi-selection`, the host rule's focused-else-first; with one
      // entry that does nothing); with none it is `toggle-group`. The switch
      // lives here, on the chord: `toggle-group` itself never reads the set.
      if (
        action.kind === "toggle-group" &&
        liveMultiSelection(controller.getState().multiSelect, layout, isMultiSelectGroupingEnabled).length > 0
      ) {
        if (dispatchCommand({ kind: "group-multi-selection" }, "key")) {
          preventDefault();
        }
        return;
      }
      // Every other fixed-keymap action bridges to a command and routes through
      // the SAME router (no duplicated action logic). `preventDefault` only
      // fires when the command produced an effect, preserving browser-grace for
      // a no-op (e.g. restore with nothing maximized, focus-direction at an edge).
      if (dispatchCommand(keyboardActionToCommand(action), "key")) {
        preventDefault();
      }
    },
    [
      activeFocusedLeafId,
      cancelPaneSwitcher,
      commandGates,
      controller,
      dispatchCommand,
      interactionCapabilities.keyBindings,
      showSwitcherOverlay,
      keymap,
      paneTabLeafIds,
      isMultiSelectGroupingEnabled,
      layout,
    ],
  );

  // Document-level keydown listener. The React-`onKeyDown`-on-root approach
  // only fired while DOM focus was inside the wrapper, so after a maximize (or
  // any click that drops focus outside a focusable pane) Escape and the cycle
  // shortcuts silently stopped reaching the handler — the reported "Escape does
  // nothing after Alt+Enter" bug. A document listener is robust to focus loss;
  // it is gated to fire only while the tiling instance is "engaged" so it never
  // hijacks keys for an off-screen / unfocused instance.
  React.useEffect((): (() => void) | void => {
    if (
      !isMaximizeEnabled &&
      !isPaneSwitchingEnabled &&
      !isFocusSelectionEnabled &&
      !isRearrangeEnabled &&
      !isMasterLayoutEnabled &&
      !isGroupingEnabled
    ) {
      return;
    }
    const handleDocumentKeyDown = (event: KeyboardEvent): void => {
      const rootElement: HTMLDivElement | null = rootRef.current;
      if (rootElement == null) {
        return;
      }
      // The yield rule: a key another handler took, one inside a text
      // composition, one typed in a text field or an editable element, and one
      // on a divider (it owns the arrows for keyboard resize) are the page's.
      if (isKeyLeftToPage(event)) {
        return;
      }
      const controllerSnapshot: TilingControllerState = controller.getState();
      // One press does one thing: while a pane or group drag is in flight the
      // key path takes no key, and the drag's own listener cancels on Escape.
      if (controllerSnapshot.drag.phase === "dragging" || controllerSnapshot.drag.phase === "settling") {
        return;
      }
      const focusWithinRoot: boolean = rootElement.contains(
        document.activeElement,
      );
      const engaged: boolean =
        controllerSnapshot.switcher != null ||
        controllerSnapshot.moveMode != null ||
        activeMaximizedLeafId != null ||
        focusWithinRoot ||
        isPointerWithinRootRef.current;
      // While the multi-selection has an entry, the keys that act on it
      // (Escape and the `toggleGroup` chord) are taken wherever focus or the
      // pointer is — unless the key's target is inside another layout's root
      // (which owns its own keys regardless of listener registration order);
      // every other key follows the engaged rule.
      const isMultiSelectionKey: boolean = event.code === "Escape" || matchKeyChord(event, keymap.toggleGroup);
      const targetRoot: Element | null =
        event.target instanceof Element ? event.target.closest(".hpt-root") : null;
      const targetInOtherLayout: boolean = targetRoot != null && targetRoot !== rootElement;
      if (
        !engaged &&
        !(controllerSnapshot.multiSelect.length > 0 && isMultiSelectionKey && !targetInOtherLayout)
      ) {
        return;
      }
      runTilingKeyDown(event, (): void => event.preventDefault());
    };
    document.addEventListener("keydown", handleDocumentKeyDown);
    return (): void => {
      document.removeEventListener("keydown", handleDocumentKeyDown);
    };
  }, [
    activeMaximizedLeafId,
    controller,
    isFocusSelectionEnabled,
    isGroupingEnabled,
    isMasterLayoutEnabled,
    isMaximizeEnabled,
    isPaneSwitchingEnabled,
    isRearrangeEnabled,
    keymap.toggleGroup,
    runTilingKeyDown,
  ]);

  // While the switcher is open, commit on modifier release (Cmd+Tab feel) and
  // cancel on window blur. Scoped to the open window so there is no idle global
  // keyup listener.
  React.useEffect((): (() => void) | void => {
    if (paneSwitcherState == null) {
      return;
    }
    const handleKeyUp = (event: KeyboardEvent): void => {
      if (isSwitcherHoldReleased(event, paneSwitcherState.holdModifiers)) {
        commitPaneSwitcherSelection();
      }
    };
    const handleBlur = (): void => {
      commitPaneSwitcherSelection();
    };
    document.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    return (): void => {
      document.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
    };
  }, [commitPaneSwitcherSelection, paneSwitcherState]);

  // Close the switcher if it loses its footing: pane-switching turned off, no
  // panes left, or the highlighted pane lost its number (left the layout, or
  // its group now stands for another member).
  React.useEffect((): void => {
    if (paneSwitcherState == null) {
      return;
    }
    if (
      !isPaneSwitchingEnabled ||
      !showSwitcherOverlay ||
      !paneTabLeafIds.includes(paneSwitcherState.selectedLeafId)
    ) {
      controller.setSwitcher(null);
    }
  }, [
    controller,
    isPaneSwitchingEnabled,
    paneTabLeafIds,
    paneSwitcherState,
    showSwitcherOverlay,
  ]);

  // Close move mode if it loses its footing: drag-rearrange turned off, the
  // source pane got statically gated (e.g. it became a static pane via the
  // title-bar control), or the source pane vanished from the layout (e.g. the
  // commit itself relocated it — handled there — or an external layout swap).
  React.useEffect((): void => {
    if (moveModeState == null) {
      return;
    }
    // A layout that folds refuses every move command (the router's rule), so a
    // move mode running when it folds closes.
    if (
      !isLeafRearrangeEligible(moveModeState.sourceLeafId) ||
      isLayoutFolded ||
      !leafIds.includes(moveModeState.sourceLeafId)
    ) {
      controller.setMoveMode(null);
    }
  }, [controller, isLayoutFolded, isLeafRearrangeEligible, leafIds, moveModeState]);

  // Move DOM focus into the maximized pane when a maximize begins, and back to
  // the tiling root on restore — so Escape (and every shortcut) keeps reaching
  // the handler regardless of which descendant previously held focus. Only acts
  // on an actual transition (tracked via a ref) to avoid stealing focus on
  // unrelated re-renders.
  const previousMaximizedLeafIdRef = React.useRef<string | null>(null);
  React.useEffect((): void => {
    const previousMaximizedLeafId: string | null =
      previousMaximizedLeafIdRef.current;
    if (previousMaximizedLeafId === activeMaximizedLeafId) {
      return;
    }
    previousMaximizedLeafIdRef.current = activeMaximizedLeafId;
    const rootElement: HTMLDivElement | null = rootRef.current;
    if (rootElement == null) {
      return;
    }
    if (activeMaximizedLeafId != null) {
      const maximizedPaneElement: HTMLElement | null = findPaneRoot(
        rootElement,
        activeMaximizedLeafId,
      );
      if (maximizedPaneElement != null) {
        maximizedPaneElement.focus({ preventScroll: true });
        return;
      }
    }
    // Restore (or maximized pane not found): keep focus anchored on the root so
    // the document listener's focus-within engagement check stays satisfied.
    if (
      previousMaximizedLeafId != null &&
      !rootElement.contains(document.activeElement)
    ) {
      rootElement.focus({ preventScroll: true });
    }
  }, [activeMaximizedLeafId]);

  // Pointer-capture target resolution: the drag's hit. With `setPointerCapture`,
  // pointer events route to the captured root regardless of what element is
  // under the cursor, so the pointer (client px, through the viewport's frame
  // into layout px) goes to the hit built at the lift (`ensureDragHit`) through
  // motion's drag intent, and the hit reads what it holds: a drop (its place and
  // the indicator's mark), home, a refused place, or nothing. The hit's zones
  // are fixed for the drag, so nothing the frame draws can move a zone under
  // the cursor.
  //
  // Parking a held pane on a spine opens it (`config.fold.springLoad`, on by
  // default, `engine/spine-open.ts`). Each read names the pane painted under
  // the pointer (placement's `read(state).folded`); motion's dwell keys on that
  // pane, and one scheduler timer fires it. The open rebuilds the drag on the
  // same tree with the pane at the front of the lift's fold order, as a click
  // on its segment would, then reads the new hit at the pointer, so the open
  // and its first hold are drawn in one commit. A scrolling rail moves while
  // the held pointer is in one of its end zones with room (motion's
  // `edgeScrollStep`, one step per frame), and the hit is read again after
  // each step. Nothing here runs without a fold or with the switch off.
  const spineDwellRef = React.useRef<SpineDwellState>(SPINE_DWELL_IDLE);
  const spineDwellTimerRef = React.useRef<number | null>(null);
  const spineScrollRef = React.useRef<{ readonly handle: number; readonly last: number } | null>(null);
  const dragHitInputsRef = useLatestRef<DragHitInputs>(dragHitInputs);
  const stopSpineScroll = (): void => {
    const running = spineScrollRef.current;
    if (running != null) {
      frameLoop.cancelFrame(running.handle);
      spineScrollRef.current = null;
    }
  };
  const stopSpineDwell = (): void => {
    spineDwellRef.current = SPINE_DWELL_IDLE;
    if (spineDwellTimerRef.current != null) {
      frameLoop.clearTimer(spineDwellTimerRef.current);
      spineDwellTimerRef.current = null;
    }
    stopSpineScroll();
  };
  // On unmount no dwell timer or rail step outlives the renderer (as the tab spring-load's timer).
  React.useEffect((): (() => void) => {
    const timer = spineDwellTimerRef;
    const scroll = spineScrollRef;
    return (): void => {
      if (timer.current != null) {
        frameLoop.clearTimer(timer.current);
        timer.current = null;
      }
      if (scroll.current != null) {
        frameLoop.cancelFrame(scroll.current.handle);
        scroll.current = null;
      }
    };
  }, [frameLoop]);
  /** The running drag's session (its lift's own), else null. */
  const liveSpineSession = (): DragHitHold | null => {
    const live: DragMachineState = controller.getState().drag;
    const hold: DragHitHold | null = dragHitRef.current;
    return live.phase === "dragging" && hold != null && hold.lift.anchor === live.anchorFootprint ? hold : null;
  };
  /** Opens `pane` in the running drag; false when no drag runs or placement builds none. */
  const openParkedSpine = (pane: string): boolean => {
    const hold: DragHitHold | null = liveSpineSession();
    if (hold == null) {
      return false;
    }
    // The box the settle keeps: the segment as painted now, at the rails' offsets.
    const box: TilingRect | null = paintedSpines(hold.session.frame ?? hold.session.drag.lift, hold.session.railOffset).get(pane) ?? null;
    const next: DragHitSession | null = openSpineInDragHitSession(hold.session, dragHitInputsRef.current, pane, box);
    if (next == null) {
      return false;
    }
    setDragHit({ session: next, lift: hold.lift });
    readSpineAgain();
    return true;
  };
  const armSpineDwellTimer = (state: SpineDwellState): void => {
    if (spineDwellTimerRef.current != null) {
      frameLoop.clearTimer(spineDwellTimerRef.current);
      spineDwellTimerRef.current = null;
    }
    const hold: DragHitHold | null = dragHitRef.current;
    const config = hold == null ? null : resolveFoldSpringLoad(hold.session.config.fold);
    const fireAt: number | null = config == null ? null : spineDwellFireAt(state, config);
    if (config == null || fireAt == null) {
      return;
    }
    spineDwellTimerRef.current = frameLoop.setTimer((): void => {
      spineDwellTimerRef.current = null;
      const fired: SpineDwellState = spineDwellTick(spineDwellRef.current, frameLoop.now(), config);
      if (fired.phase !== "fired") {
        spineDwellRef.current = fired;
        armSpineDwellTimer(fired);
        return;
      }
      // Fired once: the dwell stays spent through the settle (the fired key is reported there), and the next segment
      // after it needs its own full dwell.
      spineDwellRef.current = fired;
      if (!openParkedSpine(fired.key)) {
        spineDwellRef.current = SPINE_DWELL_IDLE;
      }
    }, Math.max(0, fireAt - frameLoop.now()));
  };
  const stepSpineScroll = (): void => {
    const running = spineScrollRef.current;
    spineScrollRef.current = null;
    const hold: DragHitHold | null = liveSpineSession();
    const client: DragMachinePoint | null = lastDragClientPointRef.current;
    if (hold == null || client == null || running == null) {
      return;
    }
    const point: DragMachinePoint = clientToViewportPoint(viewportClientFrame(), client);
    const zone: SpineEdgeZone | null = spineEdgeZoneAt(viewportRef.current, hold.session.frame ?? hold.session.drag.lift, point);
    if (zone == null || !zone.room) {
      return;
    }
    const now: number = frameLoop.now();
    const offset: number = edgeScrollStep(zone.fold.rail, zone.along, point, zone.offset, zone.max, now - running.last);
    writeRailScrollOffset(zone.element, zone.fold.axis, offset);
    // The next frame first: the read below may stop it (a zone with no room left).
    spineScrollRef.current = { handle: frameLoop.requestFrame(stepSpineScroll), last: now };
    readSpineAgain();
  };
  /** After each read: the dwell on the spine painted under the pointer, and the rail's end zones. */
  const feedSpineDwell = (session: DragHitSession, point: DragMachinePoint): void => {
    const config = resolveFoldSpringLoad(session.config.fold);
    if (config == null) {
      stopSpineDwell();
      return;
    }
    const zone: SpineEdgeZone | null = spineEdgeZoneAt(viewportRef.current, session.frame ?? session.drag.lift, point);
    const subject = session.drag.subject;
    const held: ReadonlySet<string> = new Set<string>(subject.kind === "pane" ? [subject.pane] : subject.stack.members);
    // Settling: the fired key is reported, so the spent dwell stays spent and nothing runs.
    const settling: DragSettle | null = session.settle;
    const key: string | null = settling != null ? settling.key : spineParkKey(session.folded, held, zone?.room === true);
    const spent: SpineDwellState = spineDwellRef.current;
    // The settle is over: a dwell may start again.
    const before: SpineDwellState = settling == null && spent.phase === "fired" ? SPINE_DWELL_IDLE : spent;
    const next: SpineDwellState = spineDwellHover(before, key, frameLoop.now(), config);
    spineDwellRef.current = next;
    if (next !== spent) {
      armSpineDwellTimer(next);
    }
    if (settling == null && zone?.room === true) {
      if (spineScrollRef.current == null) {
        spineScrollRef.current = { handle: frameLoop.requestFrame(stepSpineScroll), last: frameLoop.now() };
      }
    } else {
      stopSpineScroll();
    }
  };

  // Populate the interaction controller's host seam. Published by every
  // commit (reads through live refs / the stable pointer-capture port) so the
  // once-created driver always resolves through the committed inputs without
  // re-creating the driver. The driver only INVOKES these during an active drag.
  const controllerHost: TilingControllerHost = {
    resolveTarget: (
      clientX: number,
      clientY: number,
      sourceLeafId: string,
    ): TilingDropState | null => {
      // A drag that is live keeps its targets, folded or not: the hit reads
      // the layout as drawn, rails included.
      if (!isRearrangeEnabled) {
        // No hit is read, so a refusal kept from an earlier sample no longer applies: the release must not report it.
        if (dragHitRef.current != null) {
          dragHitRef.current.session.refusedFit = null;
        }
        markDragSpine(viewportRef.current, null);
        stopSpineDwell();
        return null;
      }
      const live: DragMachineState = controller.getState().drag;
      const session: DragHitSession | null = ensureDragHit(
        sourceLeafId,
        live.phase === "armed" || live.phase === "dragging" ? live.subject : undefined,
        live.phase === "armed" || live.phase === "dragging" ? live.anchorFootprint : null,
      );
      if (session == null) {
        if (dragHitRef.current != null) {
          dragHitRef.current.session.refusedFit = null;
        }
        markDragSpine(viewportRef.current, null);
        stopSpineDwell();
        return null;
      }
      const point: DragMachinePoint = clientToViewportPoint(viewportClientFrame(), { x: clientX, y: clientY });
      const resolved: TilingDropState | null = readDragHit(
        session,
        point,
        currentGeometryConfig(interactionCapabilities.dropHitZoneGeometry).devicePixelRatio,
        frameLoop.now(),
      );
      markDragSpine(viewportRef.current, session.folded);
      feedSpineDwell(session, point);
      return resolved;
    },
    heldHome: (): boolean => {
      // Only the running lift's own session: where the sample resolved no
      // target (or built no session), the mirror still holds an earlier lift's.
      const live: DragMachineState = controller.getState().drag;
      const anchor: TilingPaneFootprint | null =
        live.phase === "armed" || live.phase === "dragging" ? live.anchorFootprint : null;
      const hold: DragHitHold | null = dragHitRef.current;
      return anchor != null && hold != null && hold.lift.anchor === anchor ? hold.session.atHome : false;
    },
    capturePointer: (pointerId: number): void => {
      // Mirror the captured-id bookkeeping only when the (best-effort) root
      // capture actually ran — the port swallows a thrown/absent capture.
      if (pointerCapturePort.capture(pointerId)) {
        capturedPointerIdRef.current = pointerId;
      }
    },
  };
  // Published by each commit (as `useLatestRef` does; the controller, created
  // above, reads the ref).
  React.useInsertionEffect((): void => {
    controllerHostRef.current = controllerHost;
  });
  // The framework-free FSM input driver (owns the seat/latch cluster + the
  // lifted `processPointerSample` + release-latch pipeline), obtained from the
  // controller.
  const inputDriver: DragInputDriver = controller.input;

  // The drag input layer. Active for the WHOLE armed/dragging lifetime. The
  // captured pointer (on the STABLE root, not a candidate-tree tile that
  // re-derives) guarantees every `pointermove`/`pointerup`/`pointercancel`
  // reaches here — the structural elimination of the missed-teardown edge. The
  // FSM owns commit-vs-cancel; this effect only translates DOM events to FSM
  // events. Declared BEFORE the settle effect so its listener cleanup runs
  // before the settle effect releases capture.
  // The owning pointer id across the armed/dragging union, narrowed to a stable
  // primitive so the input-layer effect can key on it (the `idle`/`settling`
  // variants carry no `pointerId`).
  const activeDragPointerId: number | null =
    dragState.phase === "armed" || dragState.phase === "dragging"
      ? dragState.pointerId
      : null;
  React.useEffect((): (() => void) | void => {
    if (activeDragPointerId == null) {
      return;
    }
    const owningPointerId: number = activeDragPointerId;

    // The per-sample pipeline (promote `armed → dragging` past the pickup
    // threshold, resolve the drop target, apply the slot-commitment re-aim
    // damper, mirror the committable seat + decaying fallback) and the release
    // latch are owned by the framework-free `inputDriver`
    // (`engine/input-driver.ts`). The RELEASE path runs `processPointerSample`
    // SYNCHRONOUSLY from the raw `pointerup` coords (`isReleaseSample`) — a fast
    // flick releases in the same task as its `pointermove`s, before the rAF
    // coalescer flushes, so without a synchronous release-time resolve the FSM
    // would still be `armed` (or hold a stale target) and POINTER_UP would
    // settle as a click/cancel, reverting the pane to its origin.

    // Snap preview's seat, after each processed sample: a look of the dragged
    // pane only. The others make room for the held place from the first frame
    // it is held (the render draws `after(held)`); the pane itself settles into
    // its landing once the pointer is well inside it (min(24 px, a quarter of
    // its smaller side)) and stays settled while the pointer is in it and the
    // place is the same. It gates nothing: a release commits the held place.
    const updateSnap = (client: DragMachinePoint): void => {
      const current = snappedRef.current;
      const live: DragMachineState = controller.getState().drag;
      // The drag's preview is the one it was lifted with (the session's), not one switched mid-drag.
      if ((dragHitRef.current?.session.preview ?? dragPreviewRef.current) !== "snap" || live.phase !== "dragging" || live.atHome) {
        if (current != null) {
          snappedRef.current = null;
          setSnappedTarget(null);
        }
        return;
      }
      const { x, y }: DragMachinePoint = clientToViewportPoint(
        viewportClientFrame(),
        client,
      );
      const target: TilingDropState | null = live.resolvedTarget;
      const place = target?.place;
      const slot: TilingRect | null =
        place != null && place.kind !== "home"
          ? (dragHitRef.current?.session.drag.after(place).landing ?? null)
          : null;
      let next: { readonly target: TilingDropState; readonly slot: TilingRect } | null = null;
      if (target != null && slot != null) {
        const same: boolean = current != null && dropTargetKey(current.target) === dropTargetKey(target);
        const inset: number = same ? 0 : Math.min(DRAG_SNAP_INSET_PX, Math.min(slot.width, slot.height) / 4);
        if (isInsideRect(slot, x, y, inset)) {
          next = same && current != null ? current : { target, slot };
        }
      }
      if (next !== current) {
        snappedRef.current = next;
        setSnappedTarget(next?.target ?? null);
      }
    };

    // Raw `pointermove` coords are coalesced on the frame loop: processed at most
    // once per frame (latest wins), decoupling the input frame from the render
    // frame so multiple moves cannot trigger multiple target-resolution +
    // candidate-tree recomputes within one frame. `cancelLatest` on teardown
    // drops a pending sample so it can never run after the drag has settled.
    const scheduleDragSample = (point: DragMachinePoint): void => {
      frameLoop.scheduleLatest(DRAG_SAMPLE_KEY, (): void => {
        inputDriver.processPointerSample(point);
        updateSnap(point);
        const phase: DragMachineState = dragStateRef.current;
        applyResolvedExternalDragHover(
          point,
          phase.phase === "dragging" ? phase.sourceLeafId : null,
        );
      });
    };

    // Touch long-press pickup timer. Armed once when a TOUCH press enters
    // `armed`; the held finger becomes a drag when it fires (mouse/pen never arm
    // it — they pick up immediately on the geometric threshold). A pre-long-press
    // scroll-axis flick reaches the FSM as a POINTER_MOVE → scroll-escape → idle,
    // which clears `activeDragPointerId`, re-runs this effect, and cancels the
    // timer in the cleanup below — so a released gesture never fires a stale
    // pickup. The guard inside re-reads the live phase so a threshold pickup that
    // already promoted to `dragging` (same owning pointer, no re-subscribe) does
    // not double-fire.
    const armedAtSetup: DragMachineState = dragStateRef.current;

    let longPressTimerId: number | null = null;
    if (armedAtSetup.phase === "armed" && armedAtSetup.touchDrag) {
      longPressTimerId = frameLoop.setTimer((): void => {
        longPressTimerId = null;
        // A move still waiting for its frame counts first: a finger that has already left is a swipe, not a hold.
        frameLoop.endTouchLongPress(DRAG_SAMPLE_KEY);
        const held: DragMachineState = controller.getState().drag;
        if (
          held.phase !== "armed" ||
          !held.touchDrag ||
          held.pointerId !== owningPointerId
        ) {
          return;
        }
        // Held finger satisfied the long-press → take capture on the stable root
        // (the finger is still down), promote to dragging, and resolve the first
        // target at the held position (over the source pane → null; the pane
        // is held under the finger until it moves onto another pane).
        if (pointerCapturePort.capture(owningPointerId)) {
          capturedPointerIdRef.current = owningPointerId;
        }
        dispatchDrag({ type: "LONG_PRESS", pointerId: owningPointerId });
        // The first-target resolution + seat capture is the SAME tail the
        // threshold-pickup promotion runs — owned by the input driver.
        inputDriver.captureInitialTarget(
          held.sourceLeafId,
          { x: held.originClient.x, y: held.originClient.y },
          owningPointerId,
        );
      }, touchLongPressMsRef.current);
    }

    // Whether the root took pointer capture back since the last move: a lost
    // capture is taken back at most once between two moves, so a host element
    // that keeps taking the pointer cannot fight the root.
    let captureRetakenSinceMove: boolean = false;
    const handlePointerMove = (event: PointerEvent): void => {
      if (event.pointerId !== owningPointerId) {
        return;
      }
      captureRetakenSinceMove = false;
      // Fix B — input-ground the M3 watchdog: re-arm it from RAW pointer input,
      // not only from the `dragState`-keyed effect re-runs. Under CPU throttling
      // the rAF coalescer can fail to flush for longer than the idle budget while
      // pointermoves still arrive; without this the idle deadline would expire and
      // cancel a LIVE drag. `progress()` is cheap (clear + re-arm one timer) and
      // single-armed, so feeding it every raw move keeps a moving-but-frame-
      // starved drag alive — the watchdog now trips only when input genuinely
      // stops. Cheap no-op before the watchdog effect has armed (ref null).
      watchdogRef.current?.progress();
      lastDragClientPointRef.current = { x: event.clientX, y: event.clientY };
      // The lifted pane follows the pointer in the same task as the event
      // (held 1:1, drawn before the next paint), not on the coalesced frame.
      placeHeldPane({ x: event.clientX, y: event.clientY }, true);
      scheduleDragSample({ x: event.clientX, y: event.clientY });
    };
    const handlePointerUp = (event: PointerEvent): void => {
      if (event.pointerId !== owningPointerId) {
        return;
      }
      // Fix A — commit latch (core). SYNCHRONOUSLY, before any dispatch /
      // microtask / animation frame can run, disarm BOTH timing sources that
      // could otherwise fire a competing POINTER_CANCEL after we have committed
      // to this release: the coalesced sample (a buffered move that would
      // re-resolve post-settle) and the M3 watchdog (its `onExpire` dispatches a
      // cancel). Cancels first, so nothing races the latch. The sample is dropped,
      // never flushed: a release commits what the last painted frame showed.
      frameLoop.endDragPointerUp(DRAG_SAMPLE_KEY);
      watchdogRef.current?.cancel();
      // Latch the seat the release will commit (the driver folds the final
      // processed sample with the decaying last-committable-seat fallback, so a
      // transient sub-pixel / gap-hit clear on the FINAL move does not null the
      // commit while a genuine leave still cancels). The driver writes the
      // latched seat back into its `committableSeat` (so the release sample
      // dispatches it verbatim) and into `releaseCommitLatched` (so any late
      // cancel no-ops via `shouldSuppressCompetingCancel`).
      inputDriver.latchRelease();
      // Release-time synchronous resolve. A fast drag-release fires its
      // `pointermove`s and this `pointerup` within a single task, before the next
      // frame — so the buffered sample (which both promotes `armed → dragging`
      // AND resolves the drop target) never runs, leaving the FSM in `armed`
      // (or holding a stale target). POINTER_UP would then settle as a
      // click/cancel and the pane snaps back to its origin. Process the RELEASE
      // pointer position inline (the sample is already dropped above) so the
      // reducer queue becomes POINTER_MOVE → TARGET_RESOLVED(latched seat) →
      // POINTER_UP and the drop commits to the latched slot. Touch is exempt: a
      // finger never reaches `dragging` without the long-press timer, so a
      // pre-pickup tap-release must stay a click (no synchronous promote); a
      // touch drag commits from the FSM `resolvedTarget` at POINTER_UP.
      const releaseState: DragMachineState = dragStateRef.current;
      const releaseIsTouch: boolean =
        (releaseState.phase === "armed" || releaseState.phase === "dragging") &&
        releaseState.touchDrag;
      if (!releaseIsTouch) {
        inputDriver.processPointerSample(
          { x: event.clientX, y: event.clientY },
          true,
        );
      }
      // Claim-before-settle: if the host has an external hover AND a
      // claim callback, fire it synchronously then settle `claimed` (the pane
      // leaves this tree; nothing settles home). Absent callback → existing cancel.
      const claimState: DragMachineState = dragStateRef.current;
      applyResolvedExternalDragHover(
        { x: event.clientX, y: event.clientY },
        claimState.phase === "dragging" ? claimState.sourceLeafId : null,
      );
      const hover: TilingExternalDragHover | null =
        externalDragHoverPropRef.current ??
        resolvedExternalDragHoverRef.current;
      const onDrop: TilingOnExternalDrop | undefined =
        onExternalDropRef.current;
      if (
        hover != null &&
        onDrop != null &&
        claimState.phase === "dragging"
      ) {
        // A dragged group is handed over whole: the host gets every member.
        const claimed: boolean =
          onDrop(
            claimState.sourceLeafId,
            hover.targetId,
            hover.point,
            hover,
            resolveExternalDropSubject(
              readLayout(),
              claimState.sourceLeafId,
              claimState.subject,
            ),
          ) !== false;
        if (claimed) {
          // The pane leaves this tree with the claim: it fades where it was
          // drawn instead of popping out.
          fadeOutClaimedLayer(
            liftedLayerRef.current,
            prefersReducedMotionRef.current,
          );
          dispatchDrag({
            type: "POINTER_UP",
            pointerId: owningPointerId,
            claimed: true,
          });
          return;
        }
      }
      // A release, not Escape: a release that places nothing keeps what a park opened.
      const releasedHold: DragHitHold | null = dragHitRef.current;
      if (releasedHold != null) {
        releasedHold.session.released = true;
      }
      dispatchDrag({ type: "POINTER_UP", pointerId: owningPointerId });
      // A release refused for want of room changes nothing, and says so: once, on the release, never per frame.
      const released: DragMachineState = controller.getState().drag;
      const refusedFit: TilingPaneFit | null = releasedHold?.session.refusedFit ?? null;
      if (refusedFit != null && released.phase === "settling" && released.outcome === "cancel") {
        reportPaneShort([{ cause: "drop", leafId: releasedHold!.session.sourceLeafId, applied: false, short: refusedFit }]);
      }
    };
    const handlePointerCancel = (event: PointerEvent): void => {
      if (event.pointerId !== owningPointerId) {
        return;
      }
      dispatchDrag({ type: "POINTER_CANCEL", pointerId: owningPointerId });
    };
    // A second finger ends a finger's press or drag, whatever it holds: two fingers are another gesture.
    const handlePointerDown = (event: PointerEvent): void => {
      const live: DragMachineState = controller.getState().drag;
      if (
        event.pointerType === "touch" &&
        event.pointerId !== owningPointerId &&
        (live.phase === "armed" || live.phase === "dragging") &&
        live.touchDrag
      ) {
        dispatchDrag({ type: "POINTER_CANCEL", pointerId: owningPointerId });
      }
    };
    // A page or ancestor scroll mid-drag moves the viewport under a pointer
    // that has not moved: the lifted layer follows the viewport, the pane is
    // re-held under the pointer, and the target under it is resolved again.
    const handleScroll = (): void => {
      const pointer: DragMachinePoint | null = lastDragClientPointRef.current;
      if (pointer == null || controller.getState().drag.phase !== "dragging") {
        return;
      }
      placeLiftedLayer();
      placeHeldPane(pointer, true);
      scheduleDragSample(pointer);
    };
    const handleLostPointerCapture = (event: PointerEvent): void => {
      if (event.pointerId !== owningPointerId) {
        return;
      }
      // A lost capture with the button down is not an end of the drag (a host
      // element or a remount took it): the root takes it back, once between
      // two moves (`resolveLostCapture`). If taking it back throws, the pointer
      // is no longer active and no release will come: the drag ends, seated or
      // not, so it never hangs.
      const live: DragMachineState = controller.getState().drag;
      const verdict: DragLostCaptureVerdict = resolveLostCapture({
        buttons: event.buttons,
        live: live.phase === "armed" || live.phase === "dragging",
        latched: inputDriver.releaseCommitLatched != null,
        rootHoldsCapture: pointerCapturePort.has(owningPointerId),
        retakenSinceMove: captureRetakenSinceMove,
      });
      if (verdict === "ignore") {
        return;
      }
      if (verdict === "retake") {
        captureRetakenSinceMove = true;
        if (pointerCapturePort.capture(owningPointerId)) { // lost capture
          capturedPointerIdRef.current = owningPointerId;
          return;
        }
        dispatchDrag({ type: "POINTER_CANCEL", pointerId: owningPointerId }); // pointer gone
        return;
      }
      // Fix A — competing-cancel suppression. A capture loss with the button up
      // (or one the root does not take back) normally cancels, but it
      // must NOT revert a release already in flight or a seated committable drop
      // — those commit. The driver's arbiter dispatches the cancel only in the
      // genuinely-stuck case (no latch AND no committable seat).
      if (!inputDriver.shouldDispatchCompetingCancel()) {
        return;
      }
      dispatchDrag({ type: "POINTER_CANCEL", pointerId: owningPointerId });
    };
    const handleKeyDown = (event: KeyboardEvent): void => {
      // Escape cancels the drag, unless a handler before this one took it or
      // it ends a text composition: one press does one thing. The key path
      // takes no key while the drag is in flight.
      if (event.key === "Escape" && !event.defaultPrevented && !event.isComposing) {
        dispatchDrag({ type: "ESCAPE" });
      }
    };
    const handleBlur = (): void => {
      // A blur that races a release / arrives while a committable seat is seated
      // must not clobber the commit (first-terminal-event-wins). The driver's
      // arbiter suppresses the cancel iff a commit is latched or a committable
      // seat exists; an Escape is a separate, always-honored explicit cancel.
      if (!inputDriver.shouldDispatchCompetingCancel()) {
        return;
      }
      dispatchDrag({ type: "BLUR" });
    };
    const handleVisibilityChange = (): void => {
      if (document.visibilityState === "hidden") {
        // M5 reconcile: a tab hidden mid-drag cancels through the existing edge
        // (the leaves glide back from where they are drawn when the tab is
        // shown again; leaf motion is never stuck). But a hide that races a
        // release / arrives on a seated committable drop must not clobber the
        // commit — the driver's arbiter suppresses the cancel iff a commit is
        // latched or a committable seat exists (the seat's release, even while
        // hidden, still commits).
        if (!inputDriver.shouldDispatchCompetingCancel()) {
          return;
        }
        dispatchDrag({ type: "VISIBILITY_HIDDEN" });
      }
    };

    window.addEventListener("pointerdown", handlePointerDown, { capture: true });
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    window.addEventListener("lostpointercapture", handleLostPointerCapture);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("blur", handleBlur);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    // Capture phase: scroll does not bubble, and any scrolling ancestor counts.
    window.addEventListener("scroll", handleScroll, { capture: true, passive: true });

    return (): void => {
      // Drop any pending long-press timer so a released/scrolled gesture never
      // fires a stale pickup after the FSM has left `armed`.
      if (longPressTimerId != null) {
        frameLoop.clearTimer(longPressTimerId);
        longPressTimerId = null;
      }
      // Drop any sample buffered this drag BEFORE removing listeners, so a
      // coalesced move can never resolve a target after settle/teardown.
      frameLoop.cancelLatest(DRAG_SAMPLE_KEY);
      window.removeEventListener("pointerdown", handlePointerDown, { capture: true });
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
      window.removeEventListener(
        "lostpointercapture",
        handleLostPointerCapture,
      );
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("blur", handleBlur);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("scroll", handleScroll, { capture: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- controller, dispatchDrag, inputDriver and pointerCapturePort are stable for the renderer's life
  }, [
    activeDragPointerId,
    applyResolvedExternalDragHover,
    frameLoop,
    onLiveHitLogChange,
    placeHeldPane,
    placeLiftedLayer,
    reportPaneShort,
  ]);

  // The single teardown path. On `settling` the renderer runs the commit OR the
  // cancel side effect (NEVER both), releases pointer capture, then advances the
  // FSM to `idle`. Commit applies the SAME reducer with the SAME args as the last
  // candidate derivation (no release-time jump). Cancel never calls
  // `onLayoutChange`, so `displayLayout` falls straight back to the untouched
  // prop `layout` — the dragged pane is restored to its EXACT original position
  // and settles back there from where it is drawn.
  React.useEffect((): void => {
    if (dragState.phase !== "settling") {
      return;
    }
    // Release pointer capture on the stable root (only when it actually holds
    // capture for this pointer — the port guards on `hasPointerCapture`).
    // N3: NOT while a spring-load rearm is pending — the pointer is still
    // held and the continuation drag re-uses the capture; the rearm effect
    // (or the drop path) owns the release then.
    const owningPointerId: number | null = capturedPointerIdRef.current;
    const rearmPending: TilingSpringLoadRearmRequest | null = pendingSpringLoadRearmRef.current;
    if (owningPointerId != null && (rearmPending == null || rearmPending.pointerId !== owningPointerId)) {
      pointerCapturePort.release(owningPointerId);
      capturedPointerIdRef.current = null;
    }
    // The survivors need no teardown here: they glide on the leaf motion, which
    // carries on from where each leaf is drawn into whatever layout the settle
    // commits (or back into the untouched layout on a cancel).
    // A swap commits `tilingDrag`'s `after(swap).tree`, the tree its frame drew.
    const commitTileSizing: FrozenTileSizingMap | undefined =
      dragHitRef.current != null ? dragHitRef.current.session.tiles : activeTileSizingRef.current;
    const committed: TilingAfter<TilingDragTree, string> | null =
      dragState.outcome === "commit" && dragState.resolvedTarget != null
        ? deriveDropCommit({
            layout,
            sourceLeafId: dragState.sourceLeafId,
            target: dragState.resolvedTarget,
            subject: dragState.subject,
            container: viewportSizeRef.current,
            config: configRef.current,
            tiles: commitTileSizing,
            drag: dragHitRef.current?.session.drag ?? null,
            still: dragStill,
            foldOrder: drawnFoldOrder,
            groupOnDrop: interactionCapabilities.grouping.groupOnDrop,
          })
        : null;
    const committedTree: TilingLayoutNode | null = committed?.tree.layout ?? null;
    // Commit-time tree verification: a corrupt candidate (duplicated/orphaned
    // leaf, NaN ratio, missing split child) is REFUSED — the drag falls back to
    // the untouched layout instead of persisting a broken one. Structurally
    // sound candidates commit through the SAME reducer args as the drop
    // preview (no release-time jump).
    // A release with no held place, or on a refused one, has no tree (null):
    // it commits nothing. A tree that drops a host tile is refused too.
    const expectedTileIds: ReadonlyArray<string> = expectedTileIdsRef.current;
    const coversHostTiles: boolean =
      committedTree != null &&
      (expectedTileIds.length === 0 ||
        layoutCoversExpectedTiles(committedTree, expectedTileIds));
    if (
      committedTree != null &&
      isStructurallyValidLayout(committedTree) &&
      coversHostTiles
    ) {
      // Rearrange commit-time reconciliation (same normalizeLayout as resize
      // pointerup) so unfit pins / ratios / tile-slot breaks cannot persist.
      const reconciledTree: TilingLayoutNode = normalizeLayout(committedTree, {
        containerWidthPx: viewportSizeRef.current.width,
        containerHeightPx: viewportSizeRef.current.height,
        config: configRef.current,
        expectedTileIds,
        tiles: commitTileSizing,
      });
      commitLayoutChange(reconciledTree);
      armLayoutIdleSettle();
      // Focus follows the dragged pane through the drop: focus the leaf the
      // dragged content now occupies (the resolved target for a swap, the source
      // leaf for an edge-insert / group-merge). The dragged pane therefore ends
      // the gesture as the focused pane.
      const committedFocusLeafId: string | null = resolveDragCommitFocusLeafId(
        dragState.sourceLeafId,
        dragState.resolvedTarget,
        findGroupContainingLeaf(layout, dragState.sourceLeafId) != null
          ? dragState.subject
          : undefined,
      );
      if (committedFocusLeafId != null) {
        setFocusedLeaf(committedFocusLeafId);
      }
      // The fold order the preview was laid out with, stored with the tree in
      // this same step: the frame after the drop draws what the preview showed.
      if (configRef.current.fold && committed != null) {
        controller.setFoldOrder(foldOrderOf(committed.order));
      }
    }
    // A carry that is cancelled ends with the carried pane open and the layout
    // folded once around it, and a release that places nothing after a park
    // opened a spine keeps what was drawn (the order its settling frame drew
    // with); Escape undoes every open.
    const carriedEnd: ReadonlyArray<string> | null =
      dragState.outcome === "cancel" ? cancelledEndOrderOf(dragHitRef.current) : null;
    if (carriedEnd != null) {
      controller.setFoldOrder(carriedEnd);
    }
    // The drag is over: no dwell or rail step outlives it.
    stopSpineDwell();
    // A cancel (Escape, pointercancel, a release over the pane's own place, a
    // refused candidate) commits nothing: the display falls back to the
    // untouched `layout`, the layout as it was at the lift, and every pane —
    // the dropped one included — settles back from where it is drawn. A host
    // claim (`onExternalDrop`) took the pane off this tree.
    snappedRef.current = null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the settle effect closes the drag; clearing the snap is part of that step
    setSnappedTarget(null);
    // Reset the seat/latch cluster (seat anchor, committable seat, decaying
    // fallback, latched release commit) so the next drag starts clean.
    inputDriver.reset();
    onLiveHitLogChange?.(null);
    markDragSpine(viewportRef.current, null);
    if (resolvedExternalDragHoverRef.current != null) {
      resolvedExternalDragHoverRef.current = null;
      onExternalDragHoverChangeRef.current?.(null);
    }
    dispatchDrag({ type: "SETTLE_DONE" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dispatchDrag, inputDriver and pointerCapturePort are stable; dragStill is derived from layout, which is listed
  }, [
    armLayoutIdleSettle,
    dragState,
    layout,
    commitLayoutChange,
    onLiveHitLogChange,
    setFocusedLeaf,
  ]);

  /**
   * A group's frame (strip and active pane, client px) from its active pane's
   * rect: the strip's rendered height (scaled like the pane) added on its side.
   */
  const groupFrameClientRect = React.useCallback(
    (paneRect: TilingClientRectLike): TilingClientRectLike => {
      if (!dragLandingGroupStrip.visible) {
        return paneRect;
      }
      const strip: number =
        dragLandingGroupStrip.heightPx *
        measureViewportClientFrame(viewportRef.current).scale;
      return {
        left: paneRect.left,
        top: dragLandingGroupStrip.placement === "top" ? paneRect.top - strip : paneRect.top,
        width: paneRect.width,
        height: paneRect.height + strip,
      };
    },
    [dragLandingGroupStrip],
  );

  // N3 step 4 — spring-load REARM. Runs after every commit while a rearm is
  // queued; acts once (i) the drag machine is `idle` again (the claimed
  // settle above has run its teardown and `SETTLE_DONE`, so nothing of the
  // old tree's drag survives — `canRearmDrag`) and (ii) the destination
  // workspace's tree is the one rendered. Measures the leaf's NEW seat
  // (where it is drawn), dispatches `REARM`, then runs
  // the same pickup tail a threshold / long-press promotion runs (root
  // pointer capture + `captureInitialTarget`), so the input layer
  // re-subscribes on the held pointer and the first target / external hover
  // of the NEW tree resolve at the parked point. A layout effect so the
  // pane is lifted again before the browser paints the destination tree.
  //
  // Drop (never queue) the rearm when the host rendered a THIRD workspace or
  // a destination tree without the leaf (it rewrote the set): pointer capture
  // is released and the pointer's eventual release does nothing (idle). While
  // the source workspace is still the one rendered the host has simply not
  // applied the emitted set yet — wait.
  React.useLayoutEffect((): void => {
    const request: TilingSpringLoadRearmRequest | null = pendingSpringLoadRearm;
    if (
      request == null ||
      pendingSpringLoadRearmRef.current !== request ||
      !canRearmDrag(dragState)
    ) {
      return;
    }
    const dropRearm = (): void => {
      pendingSpringLoadRearmRef.current = null;
      setPendingSpringLoadRearm(null);
      if (capturedPointerIdRef.current === request.pointerId) {
        pointerCapturePort.release(request.pointerId);
        capturedPointerIdRef.current = null;
      }
    };
    if (paneWorkspaceId !== request.workspaceId) {
      if (paneWorkspaceId !== request.fromWorkspaceId) {
        dropRearm();
      }
      return;
    }
    const leaf: TilingLeafNode | null = findLeafById(layout, request.leafId);
    if (leaf == null) {
      dropRearm();
      return;
    }
    // The seat: the pane article in the live tree, or — stable pane identity,
    // where a pane that changed workspace is re-hosted and its article only
    // mounts one commit after its slot registered — the registered slot
    // wrapper itself (`display: contents` host, so the two boxes coincide).
    const seatElement: HTMLElement | null =
      findPaneRoot(viewportRef.current, request.leafId) ??
      stablePaneSlotRegistryRef.current.get(leaf.tileId) ??
      null;
    if (seatElement == null) {
      dropRearm();
      return;
    }
    // Where the pane is drawn (mid-glide its box is translated), else its box.
    const seatRect: TilingClientRectLike =
      drawnClientRectOf(leaf.tileId) ?? seatElement.getBoundingClientRect();
    if (pointerCapturePort.capture(request.pointerId)) {
      capturedPointerIdRef.current = request.pointerId;
    }
    lastDragClientPointRef.current = request.client;
    pendingSpringLoadRearmRef.current = null;
    setPendingSpringLoadRearm(null);
    // The dragged group again, if it is still that group: a placement that
    // merged it into another group left that group's id on the leaf, and the
    // continued drag then carries just the pane. A group is lifted as its
    // frame, strip and pane together.
    const rearmGroup: TilingGroupNode | null =
      request.groupId != null
        ? (findGroupContainingLeaf(layout, request.leafId)?.id === request.groupId
            ? findGroupContainingLeaf(layout, request.leafId)
            : null)
        : null;
    const rearmFrame: TilingClientRectLike =
      rearmGroup != null && rearmGroup.members.length >= 2
        ? groupFrameClientRect(seatRect)
        : seatRect;
    // The handle the drag was picked up by, measured again on the new seat
    // (the same element under stable pane identity), so the continued drag's
    // look is decided from the pane held now; a handle that is gone (the pane
    // was mounted afresh) leaves no title bar to go by.
    pressHandleRef.current = resolveRearmHandle(pressHandleRef.current, seatElement);
    const rearmAnchor: TilingPaneFootprint = {
      left: rearmFrame.left,
      top: rearmFrame.top,
      width: rearmFrame.width,
      height: rearmFrame.height,
    };
    // This lift is a pane carried in: laid out Open first while held.
    carriedArrivalRef.current = {
      anchor: rearmAnchor,
      tiles: rearmGroup != null ? rearmGroup.members.map((member: TilingLeafNode): string => member.tileId) : [leaf.tileId],
    };
    dispatchDrag({
      type: "REARM",
      pointerId: request.pointerId,
      pointerType: request.pointerType,
      sourceLeafId: request.leafId,
      ...(rearmGroup != null ? { subject: "group" as const } : {}),
      tileId: leaf.tileId,
      anchorFootprint: rearmAnchor,
      client: request.client,
    });
    // The continued drag is a new lift (the REARM's anchor): its first sample
    // builds its hit and its lift (the frame, the handle just measured) afresh.
    inputDriver.captureInitialTarget(request.leafId, request.client, request.pointerId);
  }, [
    pendingSpringLoadRearm,
    dragState,
    layout,
    paneWorkspaceId,
    dispatchDrag,
    drawnClientRectOf,
    groupFrameClientRect,
    inputDriver,
    pointerCapturePort,
  ]);
  // While a rearm is queued no drag is live, so the input layer above is
  // unsubscribed: a release / cancel of the held pointer in that window (the
  // host applies the set a frame late and the user lets go meanwhile) must
  // still drop the rearm and release capture, or the next render would start
  // a drag under a pointer that is already up.
  React.useEffect((): (() => void) | void => {
    const request: TilingSpringLoadRearmRequest | null = pendingSpringLoadRearm;
    if (request == null) {
      return;
    }
    const dropOnRelease = (event: PointerEvent): void => {
      if (event.pointerId !== request.pointerId) {
        return;
      }
      if (pendingSpringLoadRearmRef.current !== request) {
        return;
      }
      pendingSpringLoadRearmRef.current = null;
      setPendingSpringLoadRearm(null);
      if (capturedPointerIdRef.current === request.pointerId) {
        pointerCapturePort.release(request.pointerId);
        capturedPointerIdRef.current = null;
      }
    };
    window.addEventListener("pointerup", dropOnRelease);
    window.addEventListener("pointercancel", dropOnRelease);
    return (): void => {
      window.removeEventListener("pointerup", dropOnRelease);
      window.removeEventListener("pointercancel", dropOnRelease);
    };
  }, [pendingSpringLoadRearm, pointerCapturePort]);

  // Drag source vanished from the CONTROLLED tree while the gesture is still
  // in flight (`armed` / `dragging`) — the host swapped the tree under the
  // drag (a workspace switch in set mode, an external removal). The live
  // candidate is derived from `layout` + `sourceLeafId`, so carrying on would
  // hold a leaf that no longer exists; cancel through the
  // existing `POINTER_CANCEL` edge instead (drag state is cleared on switch). A claimed / committed settle is
  // untouched: the host's synchronous removal lands while the FSM is already
  // `settling`.
  React.useEffect((): void => {
    if (dragState.phase !== "armed" && dragState.phase !== "dragging") {
      return;
    }
    if (findLeafById(layout, dragState.sourceLeafId) != null) {
      return;
    }
    dispatchDrag({ type: "POINTER_CANCEL" });
  }, [dispatchDrag, dragState, layout]);

  // M3 idle watchdog. While the FSM is `armed` or `dragging`, a monotonic-clock
  // timer is armed for `dragRecoveryMaxIdleMs`; every FSM transition (pickup,
  // each coalesced pointer move, target resolution) re-runs this effect and so
  // re-arms the timer — i.e. progress resets the idle clock. If the drag stalls
  // (hang under CPU throttling, a dropped pointercancel, a wedged compositor)
  // past the idle budget, the watchdog force-reconciles by dispatching
  // `POINTER_CANCEL` — reusing the existing cancel edge (no new FSM phase/event)
  // so the normal `settling(cancel) → idle` teardown releases capture. Gated
  // by the `dragRecovery.enable` capability; the monotonic `now` guard makes the
  // expiry robust to timer coalescing/throttling.
  React.useEffect((): undefined | (() => void) => {
    // Arming policy lifted to core: arm iff drag-recovery is enabled AND the FSM
    // is in a phase a stall could strand (`armed` / `dragging`).
    if (!shouldArmIdleWatchdog(dragState.phase, isDragRecoveryEnabled)) {
      return undefined;
    }
    const watchdog: DragWatchdog = createDragWatchdog({
      maxIdleMs: dragRecoveryMaxIdleMs,
      now: (): number => frameLoop.now(),
      scheduler: frameLoop,
      onExpire: (): void => {
        // A timer is not an end of a drag. While the root still holds pointer
        // capture the button is down (the browser drops capture after any
        // pointerup / pointercancel it sends), so the drag is live: arm again.
        // Without capture the drag may have lost its terminal event: the
        // self-heal cancel runs, unless a drop is seated or latched (the
        // driver's arbiter), whose release still commits; then arm again too,
        // so the drag ends once nothing is seated.
        const live: DragMachineState = controller.getState().drag;
        const verdict: DragIdleExpiryVerdict = resolveIdleExpiry({
          pointerHeld: (live.phase === "armed" || live.phase === "dragging") && pointerCapturePort.has(live.pointerId),
          competingCancelAllowed: inputDriver.shouldDispatchCompetingCancel(),
        });
        if (verdict === "rearm") {
          watchdog.progress();
          return;
        }
        dispatchDrag({ type: "POINTER_CANCEL" });
      },
    });
    // Mirror the live handle so raw pointer input can re-arm it (Fix B,
    // input-grounded) and the release path can cancel it synchronously (Fix A).
    watchdogRef.current = watchdog;
    watchdog.progress();
    return (): void => {
      watchdog.cancel();
      if (watchdogRef.current === watchdog) {
        watchdogRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- controller, dispatchDrag, inputDriver and pointerCapturePort are stable for the renderer's life
  }, [
    dragState,
    frameLoop,
    isDragRecoveryEnabled,
    dragRecoveryMaxIdleMs,
  ]);

  const resolveLiveHitLogState = React.useCallback(
    (
      event: React.SyntheticEvent<HTMLElement> & {
        clientX: number;
        clientY: number;
      },
      hoveredLeafId: string,
    ): TilingLiveHitLogState | null => {
      const pointerX: number = event.clientX;
      const pointerY: number = event.clientY;
      const targetFootprint: TilingPaneFootprint | undefined =
        leafFootprintsById.get(hoveredLeafId);
      if (targetFootprint == null) {
        return null;
      }
      const paneRect: DOMRect = event.currentTarget.getBoundingClientRect();
      const paneLocalPoint = toPaneLocalPoint(
        { x: pointerX, y: pointerY },
        { left: paneRect.left, top: paneRect.top },
      );
      const paneSize = { width: paneRect.width, height: paneRect.height };
      const geometryConfig: TilingZoneGeometryConfig = currentGeometryConfig(
        interactionCapabilities.dropHitZoneGeometry,
      );
      const viewportRect: DOMRect | null =
        measurementPort.measureViewportRect();
      const cursorViewport = {
        x: viewportRect == null ? pointerX : pointerX - viewportRect.left,
        y: viewportRect == null ? pointerY : pointerY - viewportRect.top,
      };
      const resolverSourceLeafId: string | null =
        dragSourceLeafId ??
        paneHitZoneSourceLeafId ??
        activeFocusedLeafId ??
        null;
      const dragSourcePaneFootprint: TilingPaneFootprint | null =
        dragSourceLeafId == null
          ? null
          : (leafFootprintsById.get(dragSourceLeafId) ?? null);
      // Which regions take a drop is the drag's own rule (`after(place).refusal`).
      const resolverDrag: TilingDrag<TilingDragTree, string> | null =
        resolverSourceLeafId == null
          ? null
          : createLayoutTilingDrag({
              layout,
              sourceLeafId: resolverSourceLeafId,
              subject: dragSourceLeafId != null ? dragSubject : undefined,
              container: viewportSize,
              config,
              tiles: drawnTileSizing,
            });
      // The center as the hit has it (layout px), scaled to the pane as measured.
      const hitCenter: TilingPaneCenterZone | null =
        resolverDrag == null
          ? null
          : tilingHitPaneCenter(resolverDrag.hit("lift", dragHitOptions(interactionCapabilities.dropHitZoneGeometry)), {
              x: targetFootprint.left,
              y: targetFootprint.top,
              width: targetFootprint.width,
              height: targetFootprint.height,
            });
      const [sx, sy] = [paneSize.width / Math.max(1, targetFootprint.width), paneSize.height / Math.max(1, targetFootprint.height)];
      const hitZoneDiagnostics: TilingDropIntentHitZoneDiagnostics =
        debugHitZoneDiagnostics(
          paneSize,
          geometryConfig,
          tilingDragZoneRefusals(resolverDrag, hoveredLeafId),
          hitCenter == null
            ? null
            : { left: hitCenter.left * sx, top: hitCenter.top * sy, right: hitCenter.right * sx, bottom: hitCenter.bottom * sy },
        );
      const edgeDiagnostics: TilingLiveHitLogState["edgeDiagnostics"] =
        hitZoneDiagnostics.edgeZones.map((edgeZoneDiagnostic) => ({
          zone: edgeZoneDiagnostic.zone,
          isValid: edgeZoneDiagnostic.isValid,
          rejectionReason: edgeZoneDiagnostic.rejectionReason,
        }));
      const centerIsValid: boolean =
        resolverSourceLeafId == null || resolverSourceLeafId !== hoveredLeafId;
      const centerBlockedReason: string | null = centerIsValid
        ? null
        : `center swap blocked: same source and target leaf (${hoveredLeafId})`;

      if (
        resolverSourceLeafId == null ||
        resolverSourceLeafId === hoveredLeafId
      ) {
        return {
          hoveredLeafId,
          sourceLeafId: hoveredLeafId,
          dragSourceLeafId,
          cursorViewport,
          sourcePaneFootprint: targetFootprint,
          dragSourcePaneFootprint,
          isDragging: dragSourceLeafId != null,
          resolverZone: "none",
          centerRatio: hitZoneDiagnostics.centerRatio,
          edgeThresholdRatio: hitZoneDiagnostics.edgeThresholdRatio,
          centerRectWidthPx: hitZoneDiagnostics.centerRectWidthPx,
          centerRectHeightPx: hitZoneDiagnostics.centerRectHeightPx,
          centerIsValid,
          centerBlockedReason,
          edgeDiagnostics,
          intent: null,
        };
      }

      // The drop the drag's hit holds on this pane, when it holds one; else the
      // region under the pointer (placement's `paneRegion`, no hold).
      const region = paneRegion(
        { x: 0, y: 0, width: paneSize.width, height: paneSize.height },
        paneLocalPoint,
        null,
        { paneCenter: { width: paneSize.width, height: paneSize.height, left: hitZoneDiagnostics.geometry.centerLeftPx, top: hitZoneDiagnostics.geometry.centerTopPx, right: hitZoneDiagnostics.geometry.centerRightPx, bottom: hitZoneDiagnostics.geometry.centerBottomPx } },
      );
      const intent: TilingDropIntentDebugState | null =
        dropState != null && dropState.leafId === hoveredLeafId ? toDropIntentDebugState(dropState) : null;

      return {
        hoveredLeafId,
        sourceLeafId: hoveredLeafId,
        dragSourceLeafId,
        cursorViewport,
        sourcePaneFootprint: targetFootprint,
        dragSourcePaneFootprint,
        isDragging: dragSourceLeafId != null,
        resolverZone: intent?.zone ?? region,
        centerRatio: hitZoneDiagnostics.centerRatio,
        edgeThresholdRatio: hitZoneDiagnostics.edgeThresholdRatio,
        centerRectWidthPx: hitZoneDiagnostics.centerRectWidthPx,
        centerRectHeightPx: hitZoneDiagnostics.centerRectHeightPx,
        centerIsValid,
        centerBlockedReason,
        edgeDiagnostics,
        intent,
      };
    },
    [
      activeFocusedLeafId,
      config,
      dragSourceLeafId,
      dragSubject,
      drawnTileSizing,
      dropState,
      layout,
      leafFootprintsById,
      paneHitZoneSourceLeafId,
      viewportSize,
      measurementPort,
      interactionCapabilities.dropHitZoneGeometry,
    ],
  );

  // Group context for renderTile args: one context
  // per group, keyed by the group's ACTIVE member leaf id — the only member
  // the leaf arm ever renders (the stacking contract), so a loose leaf misses
  // the map and gets `group: null`. Memoized on layout/tiles (NOT per frame,
  // nor per focus change) so the hot render path reuses stable member views and
  // callback closures; the callbacks route through the dispatch of the last
  // commit (`dispatchCommandRef`), the router the built-in strip and the
  // keyboard layer use, so a tile that holds one across renders acts on the
  // state of now, keeping capability
  // gating and observability uniform.
  const groupContextByActiveLeafId: ReadonlyMap<
    string,
    TilingRenderTileGroupContext
  > = React.useMemo((): ReadonlyMap<string, TilingRenderTileGroupContext> => {
    const contexts = new Map<string, TilingRenderTileGroupContext>();
    for (const groupNode of collectGroups(layout)) {
      const members: ReadonlyArray<TilingGroupMemberView> =
        groupNode.members.map(
          (
            member: TilingLeafNode,
            memberIndex: number,
          ): TilingGroupMemberView => ({
            leafId: member.id,
            tileId: member.tileId,
            tile: resolveTile(tiles, member.tileId) ?? null,
            memberNumber: memberIndex + 1,
            isActive: member.id === groupNode.activeMemberId,
          }),
        );
      // Every member reads the same context: the active one drawn, and the
      // inactive ones a stable renderer keeps mounted behind it.
      const context: TilingRenderTileGroupContext = {
        groupId: groupNode.id,
        members,
        activateMember: (memberNumber: number): void => {
          dispatchCommandRef.current({
            kind: "group-tab-jump",
            groupId: groupNode.id,
            memberNumber,
          });
        },
        removeMember: (leafId: string): void => {
          dispatchCommandRef.current({
            kind: "remove-from-group",
            groupId: groupNode.id,
            memberId: leafId,
          });
        },
        ungroup: (): void => {
          dispatchCommandRef.current({ kind: "ungroup", groupId: groupNode.id });
        },
      };
      for (const member of groupNode.members) {
        // eslint-disable-next-line react-hooks/refs -- stores the context's closures, which dispatch on a click, not in render
        contexts.set(member.id, context);
      }
    }
    return contexts;
  }, [layout, tiles, dispatchCommandRef]);

  /**
   * A press on a group's tab strip. On a tab: tear that pane off (a one-pane
   * drag held where the group's pane is; its home is the whole group, and a
   * click below the threshold still just switches tabs). On the empty part of
   * the strip: drag the whole group. Its eject / ungroup controls are left to
   * their own clicks. Returns whether the press began a drag (only then does
   * the strip keep it from reaching ancestors).
   */
  const beginGroupStripPress = React.useCallback(
    (
      event: React.PointerEvent<HTMLElement>,
      group: TilingGroupNode,
      tabMemberId: string | null,
    ): boolean => {
      // Alt/Opt+press on a strip is the group's multi-selection toggle (its
      // click), never a pickup; the native focus is kept off so no plain focus
      // clears the set.
      if (isMultiSelectGroupingEnabled && isMultiSelectModifierActive(event)) {
        event.preventDefault();
        return false;
      }
      const target: EventTarget | null = event.target;
      if (
        tabMemberId == null &&
        target instanceof Element &&
        target.closest("button") != null
      ) {
        return false;
      }
      const sourceLeafId: string = tabMemberId ?? group.activeMemberId;
      if (!isLeafRearrangeEligible(sourceLeafId)) {
        return false;
      }
      if (event.pointerType === "mouse" && event.button !== 0) {
        return false;
      }
      // A second finger picks nothing up, as on a title bar.
      if (event.pointerType === "touch" && (!interactionCapabilities.touchDrag.enable || isSecondFinger(event))) {
        return false;
      }
      const phase: DragMachineState["phase"] = dragStateRef.current.phase;
      if (phase === "armed" || phase === "dragging") {
        return false;
      }
      const section: Element | null = event.currentTarget.closest("[data-group-id]");
      const contentBox: Element | null =
        section?.querySelector("[data-hpt-group-content-box]") ?? null;
      const activeTileId: string | undefined = group.members.find(
        (member: TilingLeafNode): boolean => member.id === group.activeMemberId,
      )?.tileId;
      const paneRect: TilingClientRectLike | null =
        (activeTileId != null ? drawnClientRectOf(activeTileId) : null) ??
        contentBox?.getBoundingClientRect() ??
        null;
      if (paneRect == null) {
        return false;
      }
      const frameRect: TilingClientRectLike = groupFrameClientRect(paneRect);
      if (tabMemberId == null) {
        // The strip's own surface: no text selection, the group's pane focused.
        event.preventDefault();
        clearMultiSelection();
        setFocusedLeaf(group.activeMemberId);
      }
      onLiveHitLogChange?.(null);
      const anchor: TilingClientRectLike = tabMemberId == null ? frameRect : paneRect;
      lastDragClientPointRef.current = { x: event.clientX, y: event.clientY };
      pressHandleRef.current = {
        element: event.currentTarget,
        rect: event.currentTarget.getBoundingClientRect(),
      };
      dispatchDrag({
        type: "POINTER_DOWN",
        pointerId: event.nativeEvent.pointerId,
        pointerType: resolveDragPointerType(event.pointerType),
        // As on a title bar; and where a swipe along the strip switches tabs.
        holdOnly: event.pointerType === "touch" && (isLayoutFolded || interactionCapabilities.grouping.swipeTabs),
        sourceLeafId,
        subject: tabMemberId == null ? "group" : "pane",
        anchorFootprint: {
          left: anchor.left,
          top: anchor.top,
          width: anchor.width,
          height: anchor.height,
        },
        pointerAnchorOffset: {
          x: event.clientX - anchor.left,
          y: event.clientY - anchor.top,
        },
        originClient: { x: event.clientX, y: event.clientY },
      });
      return true;
    },
    [
      clearMultiSelection,
      dispatchDrag,
      drawnClientRectOf,
      groupFrameClientRect,
      interactionCapabilities.grouping.swipeTabs,
      interactionCapabilities.touchDrag.enable,
      isLayoutFolded,
      isLeafRearrangeEligible,
      isMultiSelectGroupingEnabled,
      onLiveHitLogChange,
      setFocusedLeaf,
    ],
  );

  // A folded split (see `resolveFoldPlan`): the open side fills the split's
  // box less the spine and the gap; the folded side stays mounted, hidden, so
  // the DOM keeps every pane's text and nothing remounts when it opens. The
  // same three child slots as an ordinary split (first, boundary, second), so
  // folding and unfolding (a turned phone) keeps both sides' panes mounted.
  // A sideways fold's folded side is drawn from its preview (the plan once it
  // has turned): at its open size, with its own folds, marked with where it
  // stands once open, so a swipe can pull it in already laid out.
  const renderFoldedSplit = React.useCallback(
    (
      node: TilingSplitNode,
      fold: TilingFold,
      renderChild: (
        child: TilingLayoutNode,
        widthPx: number,
        heightPx: number,
        isLiftedPane: boolean,
        lookup: FoldLookup,
        hidden: PaneHiddenMode,
      ) => React.ReactElement,
      overflowVisible: boolean,
      lookup: FoldLookup,
      hidden: PaneHiddenMode,
    ): React.ReactElement => {
      // A folded side is hidden; inside a place the frame does not draw it stays undrawn.
      const foldedHidden: PaneHiddenMode = isUndrawnPlace(hidden) ? hidden : "folded";
      const railMembersBySplitId: FoldLookup["railMembersBySplitId"] = lookup.railMembersBySplitId;
      const isHorizontal: boolean = node.axis === "horizontal";
      const gapPx: number = Math.max(0, node.gapPx ?? config.gapPx);
      const spineFirst: boolean = fold.openSide === "second";
      const titlesOf = (member: TilingFold): ReadonlyArray<string> =>
        member.leafIds.map((leafId: string): string => {
          const leaf: TilingLeafNode | null = findLeafById(node, leafId);
          const tile: TilingTile | undefined =
            leaf == null ? undefined : resolveTile(tiles, leaf.tileId);
          // A segment's only name: an empty title falls back to the id.
          return tile?.title || leafId;
        });
      // The folds whose spines this split's rail holds (itself first), or
      // null when this fold's spine joined an enclosing fold's rail.
      const railMembers: ReadonlyArray<TilingFold> | null =
        fold.railSplitId === fold.splitId
          ? (railMembersBySplitId?.get(fold.splitId) ?? [fold])
          : null;
      const railThicknessPx: number = isHorizontal ? fold.railRect.width : fold.railRect.height;
      // A rail whose content runs past its box (a segment floor,
      // `spineSegments: "scroll"`) is a native scroll container along its
      // edge: its scroll offset is what the drag's hit reads (`railOffset`).
      const railLengthPx: number = isHorizontal ? fold.railRect.height : fold.railRect.width;
      const railContentPx: number = lookup.railContentBySplitId?.get(node.id) ?? railLengthPx;
      const railScrolls: boolean = railContentPx > railLengthPx + 0.5;
      const spineByLeafId: FoldLookup["spineByLeafId"] = lookup.spineByLeafId;
      const overflowClass: string = overflowVisible
        ? "overflow-visible"
        : LEAF_MOTION_OVERFLOW_CLASS;
      const preview = lookup.previews?.get(node.id);
      const side = (
        which: TilingFoldSide,
        child: TilingLayoutNode,
      ): React.ReactElement => {
        const open: boolean = which === fold.openSide;
        // The open side fills its box: the fold plan lays it out there afresh,
        // so a pin across the folded split is not its to keep.
        return (
          <div
            data-hpt-split-branch=""
            {...(overflowVisible ? { "data-hpt-overflow": "visible" } : {})}
            className={cn("flex min-h-0 min-w-0", overflowClass)}
            data-hpt-fold-side={open ? "open" : "folded"}
            // A sideways fold's open side turns by a touch swipe toward its
            // spine (`useFoldSwipe`): the browser keeps vertical pans.
            {...(open && isHorizontal
              ? {
                  [FOLD_FLIP_ATTRIBUTE]: foldFlipToken(fold.spineEdge),
                  [FOLD_SPLIT_ATTRIBUTE]: node.id,
                }
              : {})}
            {...(!open && preview != null
              ? { [FOLD_INCOMING_ATTRIBUTE]: foldIncomingValue(fold, preview.turned) }
              : {})}
            style={
              open
                ? {
                    flexGrow: 1,
                    flexShrink: 1,
                    flexBasis: 0,
                    order: 1,
                    ...(isHorizontal ? { touchAction: "pan-y pinch-zoom" } : {}),
                  }
                : { display: "none" }
            }
          >
            {open
              ? renderChild(
                  child,
                  fold.openRect.width,
                  fold.openRect.height,
                  false,
                  lookup,
                  hidden,
                )
              : preview != null
                ? renderChild(
                    child,
                    preview.turned.openRect.width,
                    preview.turned.openRect.height,
                    false,
                    preview.lookup,
                    foldedHidden,
                  )
                : renderChild(child, fold.rect.width, fold.rect.height, false, lookup, foldedHidden)}
          </div>
        );
      };
      return (
        <section
          ref={(element: HTMLDivElement | null): void =>
            setSplitContainerRef(node.id, element)
          }
          data-hpt-split={isHorizontal ? "horizontal" : "vertical"}
          {...(overflowVisible ? { "data-hpt-overflow": "visible" } : {})}
          className={cn(
            "relative flex h-full max-h-full min-h-0 w-full min-w-0",
            overflowClass,
            isHorizontal ? "flex-row" : "flex-col",
          )}
          data-hpt-folded=""
        >
          {side("first", node.first)}
          {railMembers == null ? (
            // This spine is a segment of an enclosing fold's rail, drawn
            // there: no rail and no gap here.
            <div
              data-hpt-fold-rail-joined={fold.railSplitId}
              style={{ display: "none", order: spineFirst ? 0 : 2 }}
            />
          ) : (
            <div
              data-hpt-fold-rail={node.id}
              data-hpt-spine-edge={fold.spineEdge}
              // The rail is the layout's rail rect; each segment sits at its
              // spine rect inside it (below), a content position: where the
              // rail scrolls, the browser moves it by the scroll offset.
              {...(railScrolls ? { "data-hpt-fold-rail-scroll": "" } : {})}
              className={cn(
                "relative shrink-0",
                railScrolls
                  ? isHorizontal
                    ? "overflow-y-auto overflow-x-hidden overscroll-contain"
                    : "overflow-x-auto overflow-y-hidden overscroll-contain"
                  : "overflow-hidden",
              )}
              style={{
                order: spineFirst ? 0 : 2,
                ...(isHorizontal
                  ? {
                      width: fold.railRect.width,
                      height: "100%",
                      [spineFirst ? "marginRight" : "marginLeft"]: gapPx,
                    }
                  : {
                      height: fold.railRect.height,
                      width: "100%",
                      [spineFirst ? "marginBottom" : "marginTop"]: gapPx,
                      // Segments sit at content positions from the left: a
                      // right-to-left scroll container only scrolls leftward,
                      // so a scrolling rail across runs left to right.
                      ...(railScrolls ? { direction: "ltr" as const } : {}),
                    }),
              }}
            >
              {railScrolls ? (
                // The rail's content length: what the container scrolls over,
                // so its extent is the layout's, not the last segment's end.
                <div
                  key="content"
                  aria-hidden="true"
                  data-hpt-fold-rail-content=""
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    pointerEvents: "none",
                    ...(isHorizontal
                      ? { width: 1, height: railContentPx }
                      : { height: 1, width: railContentPx }),
                  }}
                />
              ) : null}
              {railMembers.flatMap((member: TilingFold): React.ReactElement[] => {
                const titles: ReadonlyArray<string> = titlesOf(member);
                // One segment per pane: a fold's spine is as many segments as
                // the panes it hides, each opening its own pane.
                return member.leafIds.flatMap((leafId: string, index: number): React.ReactElement[] => {
                  // The tap target is the layout's own segment: what is painted
                  // is what is hit. Under `spineSegments: "shrink"` it may fall
                  // under 44 px (many panes on one phone rail) and the rail
                  // never scrolls; under "scroll" it is at least the floor.
                  const segment: TilingRect | undefined = spineByLeafId?.get(leafId);
                  if (segment == null) return [];
                  return [
                    <button
                      key={`${member.splitId}:${leafId}`}
                      type="button"
                      data-hpt-fold-spine={member.splitId}
                      data-hpt-fold-spine-leaf={leafId}
                      data-hpt-spine-edge={member.spineEdge}
                      // A scrolling rail across runs left to right: its label
                      // takes its direction from its own text, not the rail's.
                      {...(railScrolls && !isHorizontal ? { dir: "auto" } : {})}
                      aria-label={`Show ${titles[index]}`}
                      title={titles[index]}
                      // A segment opens by focusing its pane: with focus
                      // selection off there is no way to open it.
                      disabled={!isFocusSelectionEnabled}
                      onClick={(): void => {
                        setFocusedLeaf(leafId);
                      }}
                      className={cn(
                        // The theme's spine look replaces the pane shell's; the layout classes stay the library's.
                        theme.fold?.spine ?? theme.paneShell.surface,
                        // A built-in surface is dark: its label brings its own colour, not the page's.
                        theme.fold?.spine == null ? resolveSurfaceInk(theme) : undefined,
                        // ring-inset: the rail clips what is drawn outside a segment.
                        "absolute flex cursor-pointer items-center justify-center overflow-hidden p-0 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-300/60 disabled:cursor-default",
                        // What only a segment that opens does: never on a disabled one.
                        isFocusSelectionEnabled ? theme.fold?.spineEnabled : undefined,
                      )}
                      // At the layout's rect, relative to the rail. The button
                      // itself runs vertically on a side rail, so the label
                      // isn't an orthogonal flow inside it (WebKit sized that
                      // one too short and cut the label).
                      style={{
                        left: segment.x - fold.railRect.x,
                        top: segment.y - fold.railRect.y,
                        width: segment.width,
                        height: segment.height,
                        ...(isHorizontal ? { writingMode: "vertical-rl" } : {}),
                      }}
                    >
                      <span
                        // The theme's title type on one line; a label longer
                        // than its segment ends in an ellipsis (the whole
                        // title is the button's tooltip and name).
                        className={cn(
                          theme.paneHeader.titleText,
                          "block overflow-hidden text-ellipsis whitespace-nowrap",
                        )}
                        // One line, tight: the rail clips across its thickness,
                        // so a thin rail (14px or less) also scales the type
                        // down to fit it, 4px under the thickness. Only down:
                        // at 14px that's 10px, no bigger than a theme's title.
                        style={{
                          lineHeight: 1,
                          maxInlineSize: "100%",
                          ...(railThicknessPx < 15
                            ? { fontSize: Math.max(6, railThicknessPx - 4) }
                            : {}),
                          ...(isHorizontal && spineFirst ? { transform: "rotate(180deg)" } : {}),
                        }}
                      >
                        {titles[index]}
                      </span>
                    </button>,
                  ];
                });
              })}
            </div>
          )}
          {side("second", node.second)}
        </section>
      );
    },
    [
      config.gapPx,
      isFocusSelectionEnabled,
      setFocusedLeaf,
      setSplitContainerRef,
      theme,
      tiles,
    ],
  );

  const renderBranch = React.useCallback(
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
      if (node.kind === "leaf") {
        // A place the frame does not draw keeps a pane only in stable mode and
        // only one that is mounted already: a pane never shown is not mounted
        // to be hidden.
        if (
          isUndrawnPlace(hidden) &&
          (paneIdentityMode !== "stable" || !mountedPoolTilesRef.current.has(node.tileId))
        ) {
          return <div data-hpt-undrawn-leaf={node.id} />;
        }
        const tile: TilingTile | undefined = resolveTile(tiles, node.tileId);
        const tileForDisplay: TilingTile = tile ?? {
          id: `missing-${node.tileId}`,
          title: `missing tile ${node.tileId}`,
          description: "no tile matched this leaf id",
          accent: "pink",
          rows: ["tile map does not contain this tile id"],
        };

        const isMoveSource: boolean = moveModeState?.sourceLeafId === node.id;
        const moveTargetPlacement: TilingMovePlacement | null =
          moveModeState != null && moveModeState.targetLeafId === node.id
            ? moveModeState.placement
            : null;
        // Drag presentation is CONTENT-AGNOSTIC: the resolver decides the
        // held-slot reservation + role flags purely from drag mechanics, with
        // no reference to the CONTENT toggle. Live mode: the held slot is the
        // empty place kept for the pane the pointer holds elsewhere.
        const leafPresentation = resolveDragPresentation({
          liveDragModeEnabled,
          dragPhase: dragState.phase,
          leafId: node.id,
          pickupOriginLeafId: presentationSourceLeafId,
          heldSlotLeafId: isLiftedPane ? null : heldSlotLeafId,
          dropAction:
            dropState?.leafId === node.id ? (dropState.action ?? null) : null,
          dropZone:
            dropState?.leafId === node.id ? (dropState.zone ?? null) : null,
          dropDominantEdge:
            dropState?.leafId === node.id
              ? (dropState.dominantEdge ?? null)
              : null,
        });
        // Live mode: the pane being dragged (held, or snapped into a slot).
        // Preview mode: the picked-up pane, still in its own slot.
        const isDragSourceSlot: boolean = liveDragModeEnabled
          ? dragState.phase === "dragging" &&
            node.tileId === dragSourceTileId &&
            !leafPresentation.isHeldSlotLeaf
          : leafPresentation.isPickupOriginLeaf &&
            dragState.phase === "dragging";
        const isMaximizedLeaf: boolean = activeMaximizedLeafId === node.id;
        // The uniform pane-body rule: a held-slot reservation is a content-less
        // place (drag mechanic); every other slot honors the CONTENT toggle
        // identically to a resting pane. Maximizing a collapsed leaf suspends
        // the collapse-empty gate (collapse + maximize) so it shows full
        // content instead of a titlebar strip in a full-screen void.
        const paneBodyRenderMode: TilingPaneBodyRenderMode =
          resolvePaneBodyRenderMode(
            leafPresentation.isHeldSlotReservation,
            isPaneContentVisible,
            node.collapsed === true,
            isMaximizedLeaf,
            config.collapseBodyMode,
          );
        const isDropTargetLeaf: boolean =
          dropState?.leafId === node.id && dropState.action !== "none";
        // The drop-target chrome zone (edge-insert-vs-center already resolved in
        // the presentation SSOT — no caller-side ternary).
        const effectiveDropZone: TilingLeafDropZone | null =
          leafPresentation.dropChromeZone;

        const tileArgs: TilingRenderTileProps = {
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
            // The renderer putting focus back after a move is not a choice.
            if (restoringFocusRef.current) {
              return;
            }
            // Header-control guard: when a multi-selection is active and DOM
            // focus moves to a header CONTROL button (the Group button, the
            // maximize button), do NOTHING — neither clear the selection nor
            // re-focus. A button takes focus on pointer-down, so its `focusin`
            // bubbles to this article `onFocus` BEFORE the button's own `click`
            // is delivered. Clearing the selection here re-renders and UNMOUNTS
            // the Group button (its `isMultiSelected` guard flips false), so the
            // pending click never lands `onGroupMultiSelection` — the "Group
            // button seems to have no trigger" defect. The control's effect
            // lives in its own `onClick`, so swallowing this focus is inert.
            if (
              controller.getState().multiSelect.length > 0 &&
              event?.target instanceof Element &&
              event.target.closest("button") != null
            ) {
              return;
            }
            // A plain click / keyboard focus establishes a single focus, which
            // supersedes (and clears) any in-progress multi-selection. The
            // Alt/Opt+click path never reaches here — it is intercepted in the
            // header click handler (stopPropagation) and the pointer-down gate
            // (preventDefault blocks the native focus).
            clearMultiSelection();
            setFocusedLeaf(node.id);
          },
          // Pointer-Events pickup on the drag handle (the title-bar grip). Capture
          // is taken (on the stable root) only once the pickup threshold is
          // crossed, in the window pointermove listener — so a sub-threshold tap
          // stays a click and is never stolen from the title bar.
          onHandlePointerDown: (
            event: React.PointerEvent<HTMLElement>,
          ): void => {
            // Alt/Opt+click on the header is a multi-select TOGGLE (handled in
            // the header `onClick`), not a drag pickup or focus change. Block the
            // native focus + text selection here so the click never establishes a
            // single focus (which would clear the selection). Works regardless of
            // drag eligibility, so a non-rearrangeable pane is still selectable.
            // Skipped for embedded interactive controls so their own click/focus
            // behavior is untouched.
            if (
              isMultiSelectGroupingEnabled &&
              isMultiSelectModifierActive(event)
            ) {
              if (!isInteractiveControlTarget(event.target)) {
                event.preventDefault();
              }
              return;
            }
            countTitleBarPress(node.id, event);
            // Per-leaf gate: a statically sized pane is not a drag source.
            if (!isLeafRearrangeEligible(node.id)) {
              return;
            }
            if (event.pointerType === "mouse" && event.button !== 0) {
              return;
            }
            // Touch-drag enable gate: when a consumer reserves touch for
            // tap/scroll (`touchDrag.enable: false`), a touch press never starts a
            // drag. Mouse/pen are unaffected.
            if (
              event.pointerType === "touch" &&
              !interactionCapabilities.touchDrag.enable
            ) {
              return;
            }
            // A second finger has just ended the first one's press (the window
            // listener above); it starts none of its own with two fingers down.
            if (isSecondFinger(event)) {
              return;
            }
            const currentPhase: DragMachineState["phase"] =
              dragStateRef.current.phase;
            if (currentPhase === "armed" || currentPhase === "dragging") {
              return;
            }
            // Synchronously stop the browser from STARTING a text selection on
            // this press (the `select-none` class only lands on the next render,
            // too late to cancel a selection the pointerdown itself begins), and
            // clear any pre-existing selection so it does not linger highlighted
            // through the drag. Skipped for interactive title-bar controls so
            // their native focus/click behavior is untouched. Safe before
            // capture: `setPointerCapture` runs later on threshold crossing.
            if (!isInteractiveControlTarget(event.target)) {
              event.preventDefault();
              if (typeof window !== "undefined") {
                window.getSelection()?.removeAllRanges();
              }
            }
            // A plain (no-modifier) header press starts a drag pickup and/or
            // establishes a single focus — both supersede the multi-selection.
            clearMultiSelection();
            setFocusedLeaf(node.id);
            onLiveHitLogChange?.(null);
            const sourcePaneElement: HTMLElement =
              paneRootFromElement(event.currentTarget, node.id) ??
              event.currentTarget;
            // Pick the pane up where it is DRAWN: mid-glide the article's own
            // box is its layout size at a translated origin, so ask the leaf
            // motion (viewport-relative) and only fall back to the box at rest.
            const paneRect: TilingClientRectLike =
              drawnClientRectOf(node.tileId) ??
              sourcePaneElement.getBoundingClientRect();
            // The title bar of a pane in a tab group picks up the WHOLE group
            // (held by its frame: strip and pane); a tab tears off one pane.
            const isGroupedPane: boolean =
              (findGroupContainingLeaf(layout, node.id)?.members.length ?? 0) >= 2;
            const sourcePaneRect: TilingClientRectLike = isGroupedPane
              ? groupFrameClientRect(paneRect)
              : paneRect;
            lastDragClientPointRef.current = { x: event.clientX, y: event.clientY };
            pressHandleRef.current = {
              element: event.currentTarget,
              rect: event.currentTarget.getBoundingClientRect(),
            };
            dispatchDrag({
              type: "POINTER_DOWN",
              pointerId: event.nativeEvent.pointerId,
              pointerType: resolveDragPointerType(event.pointerType),
              // While the layout folds only a held touch picks up: a travel
              // before that is the fold swipe's gesture, or a scroll.
              holdOnly: event.pointerType === "touch" && isLayoutFolded,
              sourceLeafId: node.id,
              ...(isGroupedPane ? { subject: "group" as const } : {}),
              anchorFootprint: {
                left: sourcePaneRect.left,
                top: sourcePaneRect.top,
                width: sourcePaneRect.width,
                height: sourcePaneRect.height,
              },
              pointerAnchorOffset: {
                x: event.clientX - sourcePaneRect.left,
                y: event.clientY - sourcePaneRect.top,
              },
              originClient: { x: event.clientX, y: event.clientY },
            });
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

        // The INTERNAL superset the built-in default pane consumes: the clean
        // consumer args PLUS the debug/observability fields (drop-intent debug
        // labels, hit-zone geometry, observability overlay colors). A custom
        // `renderTile` receives only `tileArgs` — these never leak to it.
        const defaultTileArgs: TilingDefaultTileProps = {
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

        // A pane fills the box the layout gives it, in both dimensions: a pin
        // (along a split or across one) is the layout's to decide (placement's
        // `decideSplit` and its cut across), and the split draws it on the
        // pane's side box, so the leaf never sizes itself by its own pin.
        const leafWrapperStyle: React.CSSProperties = {};
        const leafHeightClass: string = "h-full max-h-full min-h-0";
        const leafWidthClass: string = "w-full min-w-0";
        const showMoveAffordance: boolean =
          isMoveSource || moveTargetPlacement != null;
        // Single-instance gate: while the pointer holds the dragged pane
        // elsewhere, a leaf of the tree carrying it is only its kept place — an
        // empty, unpainted slot the others made room around. Renderer-agnostic
        // on purpose: it overrides any custom `renderTile` too, so the pane is
        // never painted twice.
        const renderReservedDragSlot: boolean =
          tileArgs.paneBodyRenderMode === "render-reservation";
        // Whole-pane drag dimming (preview drag mode: the picked-up source stays
        // in its slot) + the optional drop-target highlight are applied HERE, on
        // the leaf wrapper, so they cover a custom `renderTile` and the default
        // tile identically — one opacity over title AND content, never a
        // per-part dim. The live drag never dims: the pane is lifted.
        const isDimmedDragSource: boolean =
          !liveDragModeEnabled && isDragSourceSlot && !renderReservedDragSlot;
        // The dragged pane stays above every other pane (and the drop
        // indicator), with the theme's lifted look, from the lift until its
        // drop settle ends (raised in the very render that lifts it).
        const isRaisedPane: boolean =
          !renderReservedDragSlot &&
          (node.tileId === raisedTileId ||
            (isLiveDragging && node.tileId === dragSourceTileId));
        if (isRaisedPane) {
          leafWrapperStyle.zIndex = RAISED_PANE_Z_INDEX;
        }
        // Stable pane identity: the pane is rendered ONCE in the tile-keyed pool
        // (see `StablePanePool`) and its DOM node relocates into this wrapper,
        // which registers itself as the tile's slot. A held-slot reservation
        // registers nothing (the lifted wrapper does). The entry is collected
        // for the pool render pass that follows the tree pass.
        const isStablePaneSlot: boolean = paneIdentityMode === "stable";
        if (
          isStablePaneSlot &&
          !renderReservedDragSlot &&
          !paneEntries.has(node.tileId)
        ) {
          paneEntries.set(node.tileId, {
            tileId: node.tileId,
            tileArgs,
            defaultTileArgs,
            undrawn: isUndrawnPlace(hidden),
          });
        }
        const registerSlot: React.RefCallback<HTMLDivElement> | undefined =
          isStablePaneSlot && !renderReservedDragSlot
            ? registerStablePaneSlot(node.tileId)
            : undefined;
        if (renderReservedDragSlot) {
          // Not a pane: no `data-hpt-leaf` (the lifted wrapper is the pane's
          // one wrapper), no stable slot, nothing painted.
          return (
            <div
              className={cn(leafHeightClass, leafWidthClass)}
              style={leafWrapperStyle}
              data-drag-held-slot-leaf={node.id}
            >
              <HeldSlotReservation
                observabilityColors={observabilityColors}
                observabilityColorEnables={observabilityColorEnables}
              />
            </div>
          );
        }
        return (
          <div
            ref={registerSlot}
            {...(isStablePaneSlot ? { "data-hpt-pane-slot": node.tileId } : {})}
            {...(isLeafMotionOverflowWindow ? { "data-hpt-overflow": "visible" } : {})}
            className={cn(
              isLeafMotionOverflowWindow
                ? "overflow-visible"
                : LEAF_MOTION_OVERFLOW_CLASS,
              leafHeightClass,
              leafWidthClass,
              showMoveAffordance || isRaisedPane ? "relative" : "",
              isDimmedDragSource ? dragChrome.sourcePane : "",
              isDropTargetLeaf ? dragChrome.dropTarget : "",
              isRaisedPane ? dragChrome.liftedPane : "",
            )}
            style={leafWrapperStyle}
            {...(isDimmedDragSource ? { "data-drag-source-pane": "" } : {})}
            {...(isDropTargetLeaf ? { "data-drop-target-pane": "" } : {})}
            {...(isRaisedPane ? { "data-hpt-leaf-raised": "" } : {})}
            // Leaf motion: the wrapper is the window the motion moves (its
            // layout rect is the target), keyed by TILE id so a swap (which
            // trades tiles between leaves) moves the windows; the frame layer
            // draws the tile's chrome at the drawn size while it glides and is
            // hidden at rest (see leaf-motion-dom.ts).
            data-hpt-leaf={node.tileId}
          >
            <div data-hpt-leaf-frame="" aria-hidden style={{ display: "none" }} />
            {isStablePaneSlot ? null : renderTile == null ? (
              <DefaultTilingTile {...defaultTileArgs} />
            ) : (
              renderTile(tileArgs)
            )}
            {showMoveAffordance ? (
              <MovePaneAffordance
                isMoveSource={isMoveSource}
                moveTargetPlacement={moveTargetPlacement}
              />
            ) : null}
          </div>
        );
      }

      // Group arm: N leaves share ONE slot as a
      // stacked group with a tab strip across the top — only the active member
      // renders below (the stacking contract). Tabs switch the active member via
      // the `group-tab-jump` command (routed through the same `dispatchCommand`).
      if (node.kind === "group") {
        // A group that holds the maximized pane shows it, whichever tab is
        // active in the layout (the layout is not written).
        const maximizedMemberId: string | null =
          !isLiftedPane && maximizePathIds.has(node.id) ? activeMaximizedLeafId : null;
        // While a drag owns the frame, the tab the lift took the maximize from
        // stays shown.
        const shownMemberId: string | null =
          maximizedMemberId ??
          (dragShownTabLeafId != null &&
          node.members.some((member: TilingLeafNode): boolean => member.id === dragShownTabLeafId)
            ? dragShownTabLeafId
            : null);
        const groupNode: TilingGroupNode =
          shownMemberId != null ? { ...node, activeMemberId: shownMemberId } : node;
        const activeMember: TilingLeafNode =
          groupNode.members.find(
            (member: TilingLeafNode): boolean =>
              member.id === groupNode.activeMemberId,
          ) ?? groupNode.members[0];
        const isGroupMergeTarget: boolean =
          dropState?.action === "group-merge" &&
          findGroupContainingLeaf(layout, dropState.leafId)?.id ===
            groupNode.id;
        const groupTabStrip: ResolvedTilingGroupTabStripOptions =
          interactionCapabilities.grouping.groupTabStrip;
        // The maximized pane keeps its group's strip only where
        // `maximize.keepGroupTabStrip` says so.
        const showStrip: boolean =
          showGroupTabStrip &&
          groupNode.members.length >= 2 &&
          (maximizedMemberId == null || keepGroupTabStrip);
        // Nested tier: this group is painted at viewport size under the pane
        // strip (maximized member of a group). Standalone group strips stay
        // full-height and unindented.
        const isNestedGroupStrip: boolean =
          showPaneTabStrip &&
          keepGroupTabStrip &&
          activeMaximizedLeafId != null &&
          groupNode.members.some(
            (member: TilingLeafNode): boolean => member.id === activeMaximizedLeafId,
          );
        const stripHeightPx: number = showStrip
          ? tabStripRenderedHeight(groupTabStrip.height, isNestedGroupStrip)
          : 0;
        const memberHeightPx: number = Math.max(
          0,
          containerHeightPx - stripHeightPx,
        );
        // The strip a tab sits under at rest: what a tab the maximized one
        // covers keeps, whatever strip the maximized state draws.
        const restStripHeightPx: number =
          showGroupTabStrip && groupNode.members.length >= 2
            ? tabStripRenderedHeight(groupTabStrip.height, false)
            : 0;
        const groupStripPlacement: "top" | "bottom" = groupTabStrip.placement;
        const stripMembers: ReadonlyArray<GroupTabStripMember> =
          groupNode.members.map(
            (member: TilingLeafNode, memberIndex: number): GroupTabStripMember => {
              const memberTile: TilingTile | undefined = resolveTile(
                tiles,
                member.tileId,
              );
              return {
                index: memberIndex,
                id: member.id,
                tileId: member.tileId,
                title: memberTile?.title ?? member.tileId,
                active: member.id === groupNode.activeMemberId,
              };
            },
          );
        // A whole group held elsewhere keeps its slot here as one empty place
        // (strip included), so the group shows only once, where it is held.
        if (
          !isLiftedPane &&
          dragSubject === "group" &&
          heldSlotLeafId != null &&
          groupNode.members.some(
            (member: TilingLeafNode): boolean => member.id === heldSlotLeafId,
          )
        ) {
          return (
            <div
              className="h-full max-h-full min-h-0 w-full min-w-0"
              data-drag-held-slot-leaf={heldSlotLeafId}
              data-drag-held-slot-group={groupNode.id}
            >
              <HeldSlotReservation
                observabilityColors={observabilityColors}
                observabilityColorEnables={observabilityColorEnables}
              />
            </div>
          );
        }
        // Presses on the strip only mean a drag when some member can be
        // rearranged; otherwise the strip is plain (a touch on it still scrolls).
        const isStripDraggable: boolean =
          !isLiftedPane &&
          groupNode.members.some((member: TilingLeafNode): boolean =>
            isLeafRearrangeEligible(member.id),
          );
        const groupStrip: React.ReactElement | null = showStrip ? (
          <GroupTabStrip
            groupId={groupNode.id}
            members={stripMembers}
            options={groupTabStrip}
            renderTabLabel={renderGroupTabLabel}
            isGroupingEnabled={isGroupingEnabled}
            isMergeTarget={isGroupMergeTarget}
            prefersReducedMotion={prefersReducedMotion}
            nested={isNestedGroupStrip}
            setRef={(element: HTMLDivElement | null): void => {
              // A group drawn where the frame doesn't show it (under a
              // maximized pane, an inactive tab) doesn't register.
              if (!isUndrawnPlace(hidden)) setGroupTabStripRef(groupNode.id, element);
            }}
            onActivate={(memberNumber: number): void => {
              dispatchCommandRef.current({
                kind: "group-tab-jump",
                groupId: groupNode.id,
                memberNumber,
              });
            }}
            onEject={(memberId: string): void => {
              dispatchCommandRef.current({
                kind: "remove-from-group",
                groupId: groupNode.id,
                memberId,
              });
            }}
            onUngroup={(): void => {
              dispatchCommandRef.current({
                kind: "ungroup",
                groupId: groupNode.id,
              });
            }}
            stripTouchDrag={isStripDraggable && interactionCapabilities.touchDrag.enable}
            swipe={
              interactionCapabilities.grouping.swipeTabs && !isLiftedPane && !isUndrawnPlace(hidden)
                ? { config: interactionCapabilities.swipe, blocked: dragState.phase === "dragging" || dragState.phase === "settling" }
                : undefined
            }
            onMultiSelectToggle={
              isMultiSelectGroupingEnabled
                ? (): void => {
                    toggleMultiSelect(groupNode.activeMemberId);
                  }
                : undefined
            }
            onStripPointerDown={
              isStripDraggable
                ? (event: React.PointerEvent<HTMLElement>): void => {
                    beginGroupStripPress(event, groupNode, null);
                  }
                : undefined
            }
            // Dragging one tab out of its group breaks the group: only with
            // grouping on. The whole group still drags by its strip.
            onTabPointerDown={
              isStripDraggable && isGroupingEnabled
                ? (event: React.PointerEvent<HTMLElement>, memberId: string): boolean =>
                    beginGroupStripPress(event, groupNode, memberId)
                : undefined
            }
          />
        ) : null;
        return (
          <section
            ref={
              isUndrawnPlace(hidden)
                ? undefined
                : (element: HTMLDivElement | null): void => setSplitContainerRef(groupNode.id, element)
            }
            data-group-id={groupNode.id}
            {...(isLeafMotionOverflowWindow ? { "data-hpt-overflow": "visible" } : {})}
            className={cn(
              "hpt-group relative flex h-full max-h-full min-h-0 w-full min-w-0 flex-col",
              isLeafMotionOverflowWindow
                ? "overflow-visible"
                : LEAF_MOTION_OVERFLOW_CLASS,
              // The theme's group frame: border, radius, background, shadow. Omitted: nothing added.
              theme.group?.frame,
            )}
          >
            {groupStripPlacement === "top" ? groupStrip : null}
            <div
              // A lifted group's pane is translated where the pointer holds
              // it: its content box must not clip it (as a live drag opens
              // every structural box).
              {...(isLiftedPane || isLeafMotionOverflowWindow
                ? { "data-hpt-overflow": "visible" }
                : {})}
              className={cn(
                "hpt-group-active hpt-motion-overflow relative min-h-0 w-full flex-1",
                isLiftedPane || isLeafMotionOverflowWindow ? "overflow-visible" : "overflow-hidden",
              )}
              data-hpt-group-content-box=""
              style={{
                height:
                  stripHeightPx > 0
                    ? `calc(100% - ${stripHeightPx}px)`
                    : "100%",
              }}
            >
              {paneIdentityMode === "stable"
                ? // Stable mode: every member keeps its own place, the inactive
                  // ones hidden by display, so a tab switch moves no pane. The
                  // places keep the order they were first drawn in at the
                  // group's place in the tree, never the tab order: neither a
                  // reorder of the tabs nor a new group id moves a place.
                  membersInFirstDrawnOrder(
                    groupNode,
                    isLiftedPane
                      ? LIFTED_MEMBERS_PLACE
                      : (keptOrderPlaces.get(groupNode.id) ?? `id:${groupNode.id}/members`),
                    keptOrderKeys,
                  ).map((member: TilingLeafNode): React.ReactElement => {
                    const isActiveMember: boolean = member.id === activeMember.id;
                    return (
                      <div
                        key={member.id}
                        data-hpt-group-member={member.id}
                        style={{ display: isActiveMember ? "contents" : "none" }}
                        {...(isActiveMember ? {} : { [UNDRAWN_PLACE_ATTRIBUTE]: "" })}
                      >
                        {/* eslint-disable-next-line react-hooks/immutability -- a recursive call, made when the callback runs, after its declaration */}
                        {renderBranch(
                          paneEntries,
                          member,
                          // A tab the maximized one covers keeps its size at rest.
                          isActiveMember ? containerWidthPx : restWidthPx,
                          isActiveMember ? memberHeightPx : Math.max(0, restHeightPx - restStripHeightPx),
                          isLiftedPane,
                          lookup,
                          isActiveMember ? hidden : "undrawn",
                        )}
                      </div>
                    );
                  })
                : renderBranch(
                    paneEntries,
                    activeMember,
                    containerWidthPx,
                    memberHeightPx,
                    isLiftedPane,
                    lookup,
                    hidden,
                  )}
            </div>
            {groupStripPlacement === "bottom" ? groupStrip : null}
          </section>
        );
      }

      // Master/stack arm: a split set to `layoutMode:
      // "master"` flattens its descendant slots and positions each ABSOLUTELY
      // from the same `resolveMasterStackFootprints` geometry the hit-testing /
      // overlay / focus layers read — so the rendered DOM and the resolved
      // footprints can never diverge. Dwindle (the default) falls through to the
      // recursive flex spine below.
      if (node.layoutMode === "master") {
        const masterSlots: ReadonlyArray<TilingLayoutNode> =
          collectMasterSlots(node);
        const masterParams = resolveMasterParams(node, masterSlots.length);
        const masterFootprints = footprintsByLeafId(
          resolveMasterStackFootprints(
            masterSlots,
            0,
            0,
            // At rest (on the way to a maximized pane, what it covers keeps
            // these sizes; the slot holding it is drawn over the whole box).
            restWidthPx,
            restHeightPx,
            config,
            masterParams,
          ),
        );
        // Not measured yet (server render, hydration): place the slots with
        // CSS calc() at the geometry the px footprints will have, so a
        // prerendered master layout paints right away and does not move once
        // measured. Measured: the px footprints, even for a box of 1 px or
        // less (a master inside a split with no room is laid out at 0).
        const masterCssFootprints = !isViewportMeasured
          ? resolveMasterStackCssFootprints(masterSlots, config, masterParams)
          : null;
        // Stable mode: keys that never make React move a slot (a slot holds a
        // pane, and React's own move reloads its iframes in every browser).
        // Slot mode keeps the slot ids: its panes render inside the slot, so a
        // new element would mount them again. It records them, so the first
        // stable keys are these. (Every node drawn here is in `displayLayout`,
        // so the id fallback is never taken. A slot with no footprint is drawn
        // as nothing yet keeps its key: the elements drawn stay in the
        // record's order, so React moves none.)
        const masterPlace: string = keptOrderPlaces.get(node.id) ?? `id:${node.id}`;
        const masterSlotIds: ReadonlyArray<string> = masterSlots.map(
          (slot: TilingLayoutNode): string => slot.id,
        );
        let slotKeys: ReadonlyArray<KeptOrderKey> | null = null;
        if (paneIdentityMode === "stable") {
          slotKeys = keptOrderKeys.keysFor(
            masterPlace,
            masterSlotIds,
            weightOfMasterSlot(
              masterSlots,
              mountedPoolTilesRef.current,
              // The held slot of a drag (its pane is drawn elsewhere)
              // weighs nothing.
              isLiftedPane ? null : heldSlotLeafId,
            ),
          );
        } else {
          keptOrderKeys.recordIds(masterPlace, masterSlotIds);
        }
        // Holding the maximized pane: its slot takes the whole box, the others
        // are hidden in their places (the same elements, so nothing moves).
        const isOnMaximizePath: boolean = !isLiftedPane && maximizePathIds.has(node.id);
        return (
          <section
            ref={(element: HTMLDivElement | null): void =>
              setSplitContainerRef(node.id, element)
            }
            data-hpt-master=""
            {...(isLeafMotionOverflowWindow ? { "data-hpt-overflow": "visible" } : {})}
            className={cn(
              "relative h-full max-h-full min-h-0 w-full min-w-0",
              isLeafMotionOverflowWindow
                ? "overflow-visible"
                : LEAF_MOTION_OVERFLOW_CLASS,
            )}
          >
            {masterSlots.map(
              (slot: TilingLayoutNode, slotIndex: number): React.ReactElement | null => {
                const slotFootprint = masterFootprints.get(
                  slotRepresentativeLeafId(slot),
                );
                if (slotFootprint == null) {
                  return null;
                }
                const slotCssFootprint = masterCssFootprints?.get(
                  slotRepresentativeLeafId(slot),
                );
                const holdsMaximized: boolean = isOnMaximizePath && maximizePathIds.has(slot.id);
                const isCovered: boolean = isOnMaximizePath && !holdsMaximized;
                const restStyle: React.CSSProperties = slotCssFootprint ?? {
                  left: slotFootprint.left,
                  top: slotFootprint.top,
                  width: slotFootprint.width,
                  height: slotFootprint.height,
                };
                return (
                  <div
                    key={slotKeys?.[slotIndex]?.key ?? slot.id}
                    data-hpt-master-slot=""
                    className="absolute"
                    style={
                      holdsMaximized
                        ? { left: 0, top: 0, width: "100%", height: "100%" }
                        : isCovered
                          ? { ...restStyle, display: "none" }
                          : restStyle
                    }
                    {...(isCovered ? { [UNDRAWN_PLACE_ATTRIBUTE]: "" } : {})}
                  >
                    {isCovered && paneIdentityMode !== "stable"
                      ? // Slot mode keeps nothing hidden: what a maximized
                        // pane covers is not drawn.
                        null
                      : renderBranch(
                          paneEntries,
                          slot,
                          holdsMaximized ? containerWidthPx : slotFootprint.width,
                          holdsMaximized ? containerHeightPx : slotFootprint.height,
                          false,
                          lookup,
                          isCovered ? "undrawn" : hidden,
                          holdsMaximized ? { width: slotFootprint.width, height: slotFootprint.height } : null,
                        )}
                  </div>
                );
              },
            )}
          </section>
        );
      }

      const resolvedGapPx: number = node.gapPx ?? config.gapPx;
      const isHorizontal: boolean = node.axis === "horizontal";
      // Holding the maximized pane (drawn below, once the sides are sized):
      // the sides are sized at rest, for what the maximized pane covers.
      const isOnMaximizePath: boolean = !isLiftedPane && maximizePathIds.has(node.id);
      const axisContainerSizePx: number = isHorizontal
        ? restWidthPx
        : restHeightPx;
      const crossContainerSizePx: number = isHorizontal
        ? restHeightPx
        : restWidthPx;
      // Both-collapsed siblings: both children are LEAVES currently collapsed.
      // Both stay collapsed, each at its title bar, and the room left stays
      // empty (placement's two kept lengths; `normalizeStaticAxisFill`). The
      // divider stays interactive so the void remains escapable (see
      // `expandBothCollapsedVoidSiblings`).
      const bothCollapsedVoidLeafIds: readonly [string, string] | null =
        node.first.kind === "leaf" &&
        node.first.collapsed === true &&
        node.second.kind === "leaf" &&
        node.second.collapsed === true
          ? [node.first.id, node.second.id]
          : null;
      const isBothCollapsedVoid: boolean = bothCollapsedVoidLeafIds != null;
      // A boundary with no divider still reserves the FULL gutter
      // (`gapPx + handleSizePx`) via a transparent spacer, so a pinned side
      // keeps gutter parity with flexible splits (and host chrome shows through
      // — root/viewport themes must not invent a fill).
      const boundaryGutterPx: number = splitBoundaryGutterPx(
        resolvedGapPx,
        config.handleSizePx,
      );

      // A split the fold plan folded: one side open, the other a spine.
      const fold: TilingFold | null = lookup.foldBySplitId?.get(node.id) ?? null;
      if (fold != null && !isOnMaximizePath) {
        return renderFoldedSplit(
          node,
          fold,
          (
            child: TilingLayoutNode,
            widthPx: number,
            heightPx: number,
            isLiftedChild: boolean,
            childLookup: FoldLookup,
            childHidden: PaneHiddenMode,
          ): React.ReactElement =>
            renderBranch(paneEntries, child, widthPx, heightPx, isLiftedChild, childLookup, childHidden),
          isLeafMotionOverflowWindow,
          lookup,
          hidden,
        );
      }

      // The split's decision is placement's (`decideSplit`), made at the box
      // the split is drawn in, from its stored ratio: each side's need, its
      // net and its fixed length (a pin; a collapsed pane's title bar, kept).
      // Where a fold plan applies the sides are the plan's (the needs it
      // counted), so the split is drawn as counted and its divider stops at
      // the plan's floors; elsewhere they are the layout's, as
      // `resolveLayoutGeometry` decides. Before the container is measured
      // (server render, hydration) a split is drawn by its stored ratio alone.
      // While a pane is maximized, a folded split on its way is drawn open at
      // rest, with what its plan folded away: those splits have no kept entry
      // and the layout's sides draw them.
      const kept: TilingKeptSplit | undefined = lookup.keptBySplitId?.get(node.id);
      if (lookup.keptBySplitId != null && kept == null && maximizePathIds.size === 0 && hidden === "shown") {
        reportMissingKeptSplit(node.id);
      }
      const sides: { a: SplitSide; b: SplitSide } = kept ?? splitDecisionSides(node, config, drawnTileSizing);
      // The decision is the layout's (placement's, with `min` and `max`), read where the split is drawn at the box the layout
      // gave it: the plan's for a kept split, else a layout of the tree at the viewport. A split drawn at another box
      // (its sides don't fill it, and it is not a split with no room or two kept lengths) is decided from the sides:
      // `drawnSplitDecision` says why that second path reads no least size, and flags it where it would.
      const laidCandidate: SplitDecision | undefined =
        kept != null
          ? kept.decision
          : isViewportMeasured
            ? layoutSplitDecisions(displayLayout, { x: 0, y: 0, width: viewportSize.width, height: viewportSize.height }, config, drawnTileSizing).get(node.id)
            : undefined;
      const { decision } = drawnSplitDecision({
        splitId: node.id,
        laid: laidCandidate,
        extentPx: axisContainerSizePx,
        gutterPx: boundaryGutterPx,
        storedRatio: node.ratio,
        measured: isViewportMeasured,
        shown: isShownMode(hidden),
        onMaximizePath: isOnMaximizePath,
        a: sides.a,
        b: sides.b,
      });
      const isDividerResizeEnabled: boolean = isResizeAxisEnabled(
        interactionCapabilities.resize,
        node.axis,
      );
      // A divider where no fixed length decides the split (placement's
      // `divider`). The both-collapsed-siblings void stays resizable too
      // (drag/keyboard nudge un-collapses both); every other fixed length hides
      // it (a lone collapsed pane's escape is its expand control, not a drag
      // that has no live geometry effect while pinned).
      const isBoundaryResizable: boolean =
        isBothCollapsedVoid || decision.divider;
      const dividerRenderMode: TilingSplitDividerRenderMode =
        resolveSplitDividerRenderMode({
          isBoundaryResizable,
          resizeHandlesVisible: interactionCapabilities.resizeHandlesVisible,
          isResizeAxisEnabled: isDividerResizeEnabled,
        });
      const renderDivider: boolean =
        dividerRenderMode !== "render-divider-absent";
      // The gutter as drawn: a split under its gutter (placement's no room)
      // lays both sides at no size and its second side at the box's end, so
      // the gutter takes the whole box there.
      const drawnGutterPx: number =
        decision.step === "no-room"
          ? Math.min(boundaryGutterPx, Math.max(0, axisContainerSizePx))
          : boundaryGutterPx;
      const renderStaticGapSpacer: boolean =
        !renderDivider && drawnGutterPx > 0;
      const isRenderedDividerInteractive: boolean =
        dividerRenderMode === "render-divider-enabled-visible" ||
        dividerRenderMode === "render-divider-enabled-hidden";
      const isDividerChromeVisible: boolean =
        dividerRenderMode === "render-divider-enabled-visible" ||
        dividerRenderMode === "render-divider-disabled-visible";
      // An interactive divider belongs to the resize gesture from the first
      // touch: `touch-action: none` keeps the browser from taking the drag for a
      // pan (which cancels our pointer stream), and no selection or callout may
      // start on it (a press-and-hold otherwise selects text across both panes
      // on iOS, which needs the -webkit- spellings, set in the chrome stylesheet
      // with the hit area). Inert dividers keep native touch behaviour.
      const dividerTouchStyle: React.CSSProperties = isRenderedDividerInteractive
        ? ({
            touchAction: "none",
            userSelect: "none",
            [TILING_DIVIDER_HIT_EXTEND_VAR]: `${Math.max(
              0,
              Math.ceil((TILING_DIVIDER_TOUCH_TARGET_MIN_PX - boundaryGutterPx) / 2),
            )}px`,
          } as React.CSSProperties)
        : {};
      // Each side's box along the split, from the decision. Where its ratio
      // decides the split (the ratio step, or a squeeze with no fixed length)
      // both sides take their share of the box less half the gutter, as CSS,
      // so the boundary sits where the ratio puts it before the box is
      // measured too. Where a fixed or kept length decides, that side takes
      // its decided length and the other fills the rest; two kept lengths keep
      // their own and the room left stays empty; with no room both are empty.
      const isRatioDrawn: boolean =
        decision.step === "ratio" ||
        (decision.step === "squeezed" && decision.divider);
      const leadSide: "first" | "second" =
        sides.a.fixed?.keep === true
          ? "first"
          : sides.b.fixed?.keep === true
            ? "second"
            : sides.a.fixed != null
              ? "first"
              : "second";
      const pxBasis = (px: number): React.CSSProperties => ({
        flexGrow: 0,
        flexShrink: 0,
        flexBasis: `${px}px`,
      });
      const mainFlexStyle = (which: "first" | "second"): React.CSSProperties => {
        if (isRatioDrawn) {
          const share: number =
            which === "first" ? decision.ratio : 1 - decision.ratio;
          return {
            flexGrow: 0,
            flexShrink: 0,
            flexBasis: `calc(${share * 100}% - ${boundaryGutterPx / 2}px)`,
          };
        }
        const decidedPx: number = which === "first" ? decision.a : decision.b;
        if (
          decision.step === "no-room" ||
          (decision.step === "kept" &&
            sides.a.fixed?.keep === true &&
            sides.b.fixed?.keep === true) ||
          which === leadSide
        ) {
          return pxBasis(decidedPx);
        }
        return { flexGrow: 1, flexShrink: 1, flexBasis: 0 };
      };
      // A pin across the split: the side keeps it from the start of the cross
      // axis where it is shorter than the box, else the side spans the box
      // (placement's cut across). The pane inside fills its side box.
      const acrossPinPx = (child: TilingLayoutNode): number | null => {
        const pin: number | null = effectiveCrossPinPx(child, crossAxisDimension(node.axis), config);
        return pin != null && pin < crossContainerSizePx ? pin : null;
      };
      const firstAcrossPx: number | null = acrossPinPx(node.first);
      const secondAcrossPx: number | null = acrossPinPx(node.second);
      const acrossStyle = (px: number | null): React.CSSProperties =>
        px == null
          ? {}
          : isHorizontal
            ? { alignSelf: "flex-start", height: px }
            : { alignSelf: "flex-start", width: px };
      const firstCrossPx: number = firstAcrossPx ?? crossContainerSizePx;
      const secondCrossPx: number = secondAcrossPx ?? crossContainerSizePx;
      const firstBranchWidthPx: number = isHorizontal ? decision.a : firstCrossPx;
      const firstBranchHeightPx: number = isHorizontal ? firstCrossPx : decision.a;
      const secondBranchWidthPx: number = isHorizontal ? decision.b : secondCrossPx;
      const secondBranchHeightPx: number = isHorizontal ? secondCrossPx : decision.b;

      // Holding the maximized pane: the side that holds it takes the whole box
      // and the other is hidden in its place, at the size it has at rest. The
      // same three child slots as the split drawn at rest or folded (first,
      // boundary, second), so nothing under it moves; no pin or divider
      // applies. A folded split's sides keep the boxes the fold gives them at
      // rest: the open side its open box, the folded side the box it opens to
      // (its preview), laid out from the preview's plan.
      if (isOnMaximizePath) {
        const maximizedSide: "first" | "second" = maximizePathIds.has(node.first.id) ? "first" : "second";
        const overflowClass: string = isLeafMotionOverflowWindow
          ? "overflow-visible"
          : LEAF_MOTION_OVERFLOW_CLASS;
        const foldPreview = fold == null ? undefined : lookup.previews?.get(node.id);
        const sideRest = (
          which: "first" | "second",
          widthPx: number,
          heightPx: number,
        ): { readonly width: number; readonly height: number; readonly lookup: FoldLookup } => {
          if (fold == null) return { width: widthPx, height: heightPx, lookup };
          if (which === fold.openSide) return { width: fold.openRect.width, height: fold.openRect.height, lookup };
          return foldPreview != null
            ? { width: foldPreview.turned.openRect.width, height: foldPreview.turned.openRect.height, lookup: foldPreview.lookup }
            : { width: fold.rect.width, height: fold.rect.height, lookup };
        };
        const sideBox = (
          which: "first" | "second",
          child: TilingLayoutNode,
          branchWidthPx: number,
          branchHeightPx: number,
        ): React.ReactElement => {
          const holdsMaximized: boolean = which === maximizedSide;
          const rest = sideRest(which, branchWidthPx, branchHeightPx);
          return (
            <div
              data-hpt-split-branch=""
              {...(isLeafMotionOverflowWindow ? { "data-hpt-overflow": "visible" } : {})}
              className={cn("flex min-h-0 min-w-0", overflowClass)}
              style={holdsMaximized ? MAXIMIZE_PATH_FILL_STYLE : { display: "none" }}
              {...(holdsMaximized ? {} : { [UNDRAWN_PLACE_ATTRIBUTE]: "" })}
            >
              {holdsMaximized
                ? renderBranch(paneEntries, child, containerWidthPx, containerHeightPx, false, rest.lookup, hidden, {
                    width: rest.width,
                    height: rest.height,
                  })
                : paneIdentityMode === "stable"
                  ? renderBranch(paneEntries, child, rest.width, rest.height, false, rest.lookup, "undrawn")
                  : // Slot mode keeps nothing hidden: what a maximized pane
                    // covers is not drawn.
                    null}
            </div>
          );
        };
        return (
          <section
            ref={(element: HTMLDivElement | null): void =>
              setSplitContainerRef(node.id, element)
            }
            data-hpt-split={isHorizontal ? "horizontal" : "vertical"}
            {...(isLeafMotionOverflowWindow ? { "data-hpt-overflow": "visible" } : {})}
            className={cn(
              "relative flex h-full max-h-full min-h-0 w-full min-w-0",
              overflowClass,
              isHorizontal ? "flex-row" : "flex-col",
            )}
          >
            {sideBox("first", node.first, firstBranchWidthPx, firstBranchHeightPx)}
            {null}
            {sideBox("second", node.second, secondBranchWidthPx, secondBranchHeightPx)}
          </section>
        );
      }

      return (
        <section
          ref={(element: HTMLDivElement | null): void =>
            setSplitContainerRef(node.id, element)
          }
          data-hpt-split={isHorizontal ? "horizontal" : "vertical"}
          {...(isLeafMotionOverflowWindow ? { "data-hpt-overflow": "visible" } : {})}
          className={cn(
            "relative flex h-full max-h-full min-h-0 w-full min-w-0",
            isLeafMotionOverflowWindow
              ? "overflow-visible"
              : LEAF_MOTION_OVERFLOW_CLASS,
            isHorizontal ? "flex-row" : "flex-col",
          )}
        >
          <div
            data-hpt-split-branch=""
            {...(isLeafMotionOverflowWindow ? { "data-hpt-overflow": "visible" } : {})}
            className={cn(
              "flex min-h-0 min-w-0",
              isLeafMotionOverflowWindow
                ? "overflow-visible"
                : LEAF_MOTION_OVERFLOW_CLASS,
            )}
            style={{
              ...mainFlexStyle("first"),
              ...acrossStyle(firstAcrossPx),
            }}
          >
            {renderBranch(
              paneEntries,
              node.first,
              firstBranchWidthPx,
              firstBranchHeightPx,
              false,
              lookup,
              hidden,
            )}
          </div>

          {renderDivider ? (
            <div
              role="separator"
              data-hpt-divider={isHorizontal ? "col" : "row"}
              // A vertical divider (between SIDE-BY-SIDE panes, split axis
              // "horizontal") is itself oriented vertically; a horizontal
              // divider (between STACKED panes, axis "vertical") is oriented
              // horizontally.
              aria-orientation={isHorizontal ? "vertical" : "horizontal"}
              aria-label={
                isRenderedDividerInteractive
                  ? `resize split ${node.id}`
                  : `split ${node.id} (resize disabled)`
              }
              aria-disabled={!isRenderedDividerInteractive}
              // The split ratio is the FIRST child's fraction; surface it as a
              // 0–100 percentage for assistive tech + keyboard resize.
              aria-valuenow={Math.round(decision.ratio * 100)}
              aria-valuemin={5}
              aria-valuemax={95}
              aria-valuetext={`${Math.round(decision.ratio * 100)}%`}
              data-resize-enabled={isRenderedDividerInteractive}
              // Cursor is supplied by the SDK-shipped chrome stylesheet
              // (`TILING_CHROME_CURSOR_CSS`) keyed off this attribute — NOT by
              // Tailwind `cursor-*` utilities — so the resize affordance resolves
              // even when a consumer's Tailwind build does not scan our dist.
              // interactive → col/row; visible+inert → inherit; hidden+inert →
              // default.
              data-hpt-resize-cursor={
                isRenderedDividerInteractive
                  ? isHorizontal
                    ? ("col" satisfies TilingResizeCursor)
                    : ("row" satisfies TilingResizeCursor)
                  : isDividerChromeVisible
                    ? undefined
                    : ("default" satisfies TilingResizeCursor)
              }
              tabIndex={isRenderedDividerInteractive ? 0 : -1}
              onPointerDown={
                isRenderedDividerInteractive
                  ? (event: React.PointerEvent<HTMLDivElement>): void =>
                      beginResize(
                        event,
                        node,
                        boundaryGutterPx,
                        sides,
                        bothCollapsedVoidLeafIds,
                      )
                  : undefined
              }
              onKeyDown={
                isRenderedDividerInteractive
                  ? (event: React.KeyboardEvent<HTMLDivElement>): void =>
                      handleSeparatorKeyDown(
                        event,
                        node,
                        axisContainerSizePx,
                        boundaryGutterPx,
                        sides,
                        bothCollapsedVoidLeafIds,
                      )
                  : undefined
              }
              className={cn(
                theme.divider.base,
                // Cursor moved to the SDK-shipped stylesheet (see
                // `data-hpt-resize-cursor` above); only sizing + theme paint
                // remain as class strings here.
                isDividerChromeVisible
                  ? cn(
                      isRenderedDividerInteractive
                        ? theme.divider.visibleInteractive
                        : theme.divider.visibleStatic,
                      isHorizontal ? "h-full" : "w-full",
                    )
                  : cn(
                      theme.divider.hidden,
                      isHorizontal ? "h-full" : "w-full",
                    ),
              )}
              style={
                // Full-gutter hit target: outer box = gapPx + handleSizePx so
                // col/row-resize cursor + pointer drag work across the whole
                // inter-pane strip (not only the center handleSizePx paint).
                // Theme `bg-clip-content` keeps chrome painted on the center
                // content box only (padding stays transparent host chrome).
                // Under its gutter the strip is the whole box, its padding cut
                // to fit inside it.
                isHorizontal
                  ? {
                      ...dividerTouchStyle,
                      width: drawnGutterPx,
                      flexShrink: 0,
                      boxSizing: "border-box",
                      paddingLeft: Math.min(resolvedGapPx, drawnGutterPx) / 2,
                      paddingRight: Math.min(resolvedGapPx, drawnGutterPx) / 2,
                    }
                  : {
                      ...dividerTouchStyle,
                      height: drawnGutterPx,
                      flexShrink: 0,
                      boxSizing: "border-box",
                      paddingTop: Math.min(resolvedGapPx, drawnGutterPx) / 2,
                      paddingBottom: Math.min(resolvedGapPx, drawnGutterPx) / 2,
                    }
              }
            />
          ) : renderStaticGapSpacer ? (
            <div
              aria-hidden="true"
              data-static-gap-spacer=""
              className="shrink-0 bg-transparent"
              style={
                isHorizontal
                  ? { width: drawnGutterPx, height: "100%" }
                  : { height: drawnGutterPx, width: "100%" }
              }
            />
          ) : null}

          <div
            data-hpt-split-branch=""
            {...(isLeafMotionOverflowWindow ? { "data-hpt-overflow": "visible" } : {})}
            className={cn(
              "flex min-h-0 min-w-0",
              isLeafMotionOverflowWindow
                ? "overflow-visible"
                : LEAF_MOTION_OVERFLOW_CLASS,
            )}
            style={{
              ...mainFlexStyle("second"),
              ...acrossStyle(secondAcrossPx),
            }}
          >
            {renderBranch(
              paneEntries,
              node.second,
              secondBranchWidthPx,
              secondBranchHeightPx,
              false,
              lookup,
              hidden,
            )}
          </div>
        </section>
      );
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
    ],
  );

  // Swipe to flip (touch, and a trackpad under `folds.wheelSwipe`): a
  // sideways swipe toward a fold's spine opens it, as a tap on the spine
  // does. Each open side is its own swipe, inside the workspace swipe's
  // element, so it is the nearer one that way; any other way goes on to the
  // workspace. Only a pane actually lifted blocks it (a
  // press on a title bar arms a drag first).
  const foldBySplitIdRef = useLatestRef(foldBySplitId);
  const foldWheelSwipe: boolean =
    foldBySplitId != null && interactionCapabilities.folds?.wheelSwipe === true;
  useFoldSwipe({
    rootRef: viewportRef,
    enabled: foldBySplitId != null,
    wheel: foldWheelSwipe,
    workspaceWheeledAt,
    blocked: dragState.phase === "dragging" || dragState.phase === "settling",
    config: interactionCapabilities.swipe,
    // Says at once whether the fold turns: the focus it asks for is the
    // controller's synchronously. A host that controls focus decides itself
    // (the swipe's hand-over timeout is the last resort there).
    onFlip: (splitId: string): boolean => {
      const targetLeafId: string | null =
        foldBySplitIdRef.current?.get(splitId)?.targetLeafId ?? null;
      if (targetLeafId == null || !isFocusSelectionEnabled) {
        return false;
      }
      setFocusedLeaf(targetLeafId);
      return focusedLeafId != null || controller.getState().focus === targetLeafId;
    },
  });

  // Keyboard focus is never left inside a pane a commit hid, and after a fold
  // turns (focus moved across it) DOM focus follows to the focused pane; the
  // slide itself is `FoldFlipCapture`'s. Run by `HiddenFocusKeeper` after each
  // commit, with where focus was before the commit's DOM work.
  const previousFoldOpenSidesRef = React.useRef<Map<string, TilingFoldSide>>(
    new Map<string, TilingFoldSide>(),
  );
  const commitFocus = (focusedBefore: Element | null, moved: boolean): void => {
    if (dragIdentity.pointerType != null) {
      lastDragPointerTypeRef.current = dragIdentity.pointerType;
    }
    // A focus owed to a tab that was never placed is not owed any longer.
    pendingFocusLeafIdRef.current = null;
    const previous: Map<string, TilingFoldSide> =
      previousFoldOpenSidesRef.current;
    const next: Map<string, TilingFoldSide> = new Map<string, TilingFoldSide>();
    let flipped: boolean = false;
    for (const fold of displayFoldPlan?.folds ?? []) {
      next.set(fold.splitId, fold.openSide);
      const before: TilingFoldSide | undefined = previous.get(fold.splitId);
      if (before != null && before !== fold.openSide) {
        flipped = true;
      }
    }
    previousFoldOpenSidesRef.current = next;
    const rootElement: HTMLDivElement | null = rootRef.current;
    if (rootElement == null) {
      return;
    }
    const active: Element | null = document.activeElement;
    const isInHiddenPlace = (element: Element): boolean =>
      element.closest(HIDDEN_PANE_PLACE_SELECTOR) != null;
    // A move took focus: this commit moved the element that had it (the
    // renderer moved its pane, or React moved an ancestor), it is still here
    // and shown, and focus fell to the body because the node was removed and
    // inserted (a browser without the keeping move, or a node React had
    // detached). It gets focus back, without scrolling. A commit that moved
    // nothing never takes focus back (a pane that blurs itself stays blurred).
    // After a touch drag an editable element would open the on-screen
    // keyboard: this renderer's pane root takes focus instead, else the root.
    const afterTouchDrag: boolean = lastDragPointerTypeRef.current === "touch";
    if (dragState.phase === "idle") {
      lastDragPointerTypeRef.current = null;
    }
    if (
      moved &&
      focusedBefore != null &&
      focusedBefore instanceof HTMLElement &&
      focusedBefore.isConnected &&
      rootElement.contains(focusedBefore) &&
      !isInHiddenPlace(focusedBefore) &&
      (active == null || active === document.body)
    ) {
      const editable: boolean =
        focusedBefore.isContentEditable || focusedBefore.matches("input, textarea, select");
      const target: HTMLElement =
        editable && afterTouchDrag
          ? (outermostPaneWithin(rootElement, focusedBefore)?.querySelector<HTMLElement>("[data-leaf-id]") ?? rootElement)
          : focusedBefore;
      restoringFocusRef.current = true;
      try {
        target.focus({ preventScroll: true });
        if (document.activeElement !== target) {
          rootElement.focus({ preventScroll: true });
        }
      } finally {
        restoringFocusRef.current = false;
      }
      return;
    }
    // The element that had focus is still here, and this commit hid it; focus
    // stayed on it, or the browser already dropped it to the body.
    const hidden: boolean =
      focusedBefore != null &&
      focusedBefore.isConnected &&
      rootElement.contains(focusedBefore) &&
      isInHiddenPlace(focusedBefore) &&
      (active == null || active === focusedBefore || active === document.body);
    // A focus command moves DOM focus at once, before the fold has opened, so
    // it can land on a hidden pane (the browser ignores it) and the old pane
    // then hides: focus falls to the body. A tapped spine keeps DOM focus too.
    const lostAcrossFold: boolean =
      flipped &&
      activeFocusedLeafId != null &&
      (active == null ||
        active === document.body ||
        (rootElement.contains(active) &&
          (active.closest('[data-hpt-fold-side="folded"]') != null ||
            active.hasAttribute("data-hpt-fold-spine"))));
    if (!hidden && !lostAcrossFold) {
      return;
    }
    // The pane shown in its place. A hidden pane: the tab now shown in its
    // group, else the maximized pane, else the focused pane. Across a fold:
    // the focused pane. Else the renderer itself.
    const ownPane: Element | null = focusedBefore == null ? null : outermostPaneWithin(rootElement, focusedBefore);
    const shownTabLeafId: string | null =
      hidden && ownPane != null
        ? (ownPane
            .closest("[data-group-id]")
            ?.querySelector(":scope > [data-hpt-group-content-box] > [data-hpt-group-member]:not([data-hpt-undrawn])")
            ?.getAttribute("data-hpt-group-member") ?? null)
        : null;
    const candidateLeafIds: Array<string | null> = hidden
      ? [shownTabLeafId, activeMaximizedLeafId, activeFocusedLeafId]
      : [activeFocusedLeafId];
    for (const leafId of candidateLeafIds) {
      if (leafId == null) continue;
      const paneRoot: HTMLElement | null = findPaneRoot(rootElement, leafId);
      if (paneRoot != null && !isInHiddenPlace(paneRoot)) {
        paneRoot.focus({ preventScroll: true });
        // A custom pane root that can't take focus (no `tabIndex`): the
        // renderer's own root, rather than the page.
        if (document.activeElement !== paneRoot) {
          rootElement.focus({ preventScroll: true });
        }
        return;
      }
      if (leafId === shownTabLeafId) {
        // A tab shown for the first time mounts its pane in the next commit
        // (before paint): focus goes there then.
        pendingFocusLeafIdRef.current = leafId;
        return;
      }
    }
    rootElement.focus({ preventScroll: true });
  };

  // In live mode the displayed tree is the held place's `after(place).tree` (the
  // destination physically reflows to the post-drop result); otherwise the prop
  // layout. The projected landing overlays (S' / T' / successor) are the
  // PREVIEW-mode rendering of the pending result — in live mode the real reflow +
  // the held pane and its drop preview replace them entirely, so they are suppressed (no
  // projection-vs-reflow double-preview). This is the render gate that guarantees
  // zero projection/landing-shadow in live mode.
  const showProjectedLandingOverlays: boolean =
    showDropPreviewOverlays && !liveDragModeEnabled;

  // Tree pass FIRST (it collects the stable-mode pane entries), pool pass
  // second. The entries map is this render's own, so a StrictMode double
  // render or a render React discards never leaks tiles into the pool.
  const drawnPaneEntries: Map<string, StablePaneEntry> = new Map<string, StablePaneEntry>();
  // The fold flip slides the pane that folds out and the one that opens in
  // (`FoldFlipCapture`); it must wrap the tree to capture before the commit.
  // The tree is always rendered, in the same element. A maximized pane is
  // drawn in its own place over the whole box (`maximizePathIds`): what it
  // covers is hidden by display, so no pane moves, the maximized one included.
  const treeElement: React.ReactElement = (
    <FoldFlipCapture
      plan={displayFoldPlan}
      sectionOf={(splitId: string): HTMLElement | undefined =>
        splitContainerRefs.current.get(splitId)
      }
      // Before a switched-to workspace's first paint the flip slides nothing.
      reducedMotion={(): boolean => unpaintedArrival.isOpen() || readPrefersReducedMotion()()}
    >
      <div data-hpt-tree="" style={{ display: "contents" }}>
        {/* eslint-disable-next-line react-hooks/refs -- a commit-time record: the branch reads the pool's set of mounted panes, written after each commit */}
        {renderBranch(
          drawnPaneEntries,
          displayLayout,
          viewportSize.width,
          viewportSize.height,
          false,
          maximizeRestFoldLookup ?? displayFoldLookup,
          "shown",
        )}
      </div>
    </FoldFlipCapture>
  );
  // The lifted pane: the REAL pane (same render path; the same mount when
  // `paneIdentity` is "stable"), out of the tree, in a fixed layer laid out
  // where it was picked up at its lift size (left / top written by
  // `placeLiftedLayer`); the leaf motion draws it where the pointer holds it.
  const liftedSourceLeaf: TilingLeafNode | null =
    isPaneHeld && dragSourceLeafId != null && liftGeometry != null
      ? findLeafById(layout, dragSourceLeafId)
      : null;
  const liftedElement: React.ReactElement | null =
    liftedSourceLeaf != null && liftGeometry != null ? (
      <div
        ref={liftedLayerRef}
        className="pointer-events-none fixed flex"
        data-hpt-lifted=""
        style={{
          pointerEvents: "none",
          position: "fixed",
          display: "flex",
          width: liftGeometry.layoutRect.width,
          height: liftGeometry.layoutRect.height,
          zIndex: RAISED_PANE_Z_INDEX,
        }}
      >
        {/* The held look's scale and fade are written here (`writeHeldLookLayer`). */}
        <div
          ref={heldLookLayerRef}
          data-hpt-lifted-inner=""
          className="flex h-full w-full"
          style={{ display: "flex", width: "100%", height: "100%" }}
          data-hpt-held-look={resolvedHeldLook ?? undefined}
        >
          {/* eslint-disable-next-line react-hooks/refs -- a commit-time record: the branch reads the pool's set of mounted panes, written after each commit */}
          {renderBranch(
            drawnPaneEntries,
            // A dragged group is lifted whole: it renders as a group (strip and
            // active pane), the same members, order and active tab.
            dragSubjectGroup != null
              ? { ...dragSubjectGroup, sizing: undefined }
              : { ...liftedSourceLeaf, sizing: undefined },
            liftGeometry.layoutRect.width,
            liftGeometry.layoutRect.height,
            true,
          )}
        </div>
      </div>
    ) : null;
  // Indicator mode: where the pane will land, drawn above the resting panes
  // and below the dragged one; it jumps between targets (no animation).
  const dropIndicatorElement: React.ReactElement | null =
    dropIndicatorRect != null ? (
      <div
        className={cn("pointer-events-none absolute", dragChrome.dropIndicator)}
        data-hpt-drop-indicator=""
        aria-hidden
        style={{
          left: dropIndicatorRect.x,
          top: dropIndicatorRect.y,
          width: dropIndicatorRect.width,
          height: dropIndicatorRect.height,
          zIndex:
            resolvedHeldLook === "fade"
              ? DROP_INDICATOR_OVER_FADED_PANE_Z_INDEX
              : DROP_INDICATOR_Z_INDEX,
        }}
      />
    ) : null;
  // A held swap, in the indicator: where the partner lands (the pane's old
  // place, reopened) is marked by a tinted wash in the swap colour with ⇄ and
  // the partner's name. No frame, outline or shadow; above the held pane, so
  // no held look hides it.
  const swapWashTitle: string | null =
    swapPreview == null
      ? null
      : (resolveTile(tiles, swapPreview.partnerTileId)?.title ?? swapPreview.partnerTileId);
  const swapWashElement: React.ReactElement | null =
    // Indicator only: snap to slot draws a held swap landed, the partner plainly in the old place.
    isLiveDragging && swapPreview != null && !shownSnap ? (
      <div
        className="pointer-events-none absolute"
        data-hpt-swap-wash=""
        data-hpt-swap-partner={swapPreview.partnerTileId}
        aria-hidden
        style={{
          left: swapPreview.partnerRect.x,
          top: swapPreview.partnerRect.y,
          width: swapPreview.partnerRect.width,
          height: swapPreview.partnerRect.height,
          zIndex: SWAP_WASH_Z_INDEX,
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
          padding: 12,
          border: "none",
          outline: "none",
          boxShadow: "none",
          borderRadius: 8,
          background: `color-mix(in srgb, ${SWAP_COLOR} 26%, transparent)`,
          backdropFilter: "blur(3px)",
          WebkitBackdropFilter: "blur(3px)",
          color: SWAP_COLOR,
          fontWeight: 650,
          fontSize: 14,
          lineHeight: 1.25,
          textAlign: "center",
          overflow: "hidden",
        }}
      >
        <span style={{ fontSize: 18 }}>⇄</span>
        <span style={{ maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {swapWashTitle}
        </span>
      </div>
    ) : null;
  // The pool's entries: the panes this render drew, then those it keeps at
  // rest from their last committed render.
  const stablePaneEntries: Map<string, StablePaneEntry> = new Map<string, StablePaneEntry>(drawnPaneEntries);
  // H6 `inactiveWorkspaces: "keep-mounted"`: a pool tile seated only in an
  // inactive workspace keeps its pane mounted (hidden, parked in the pool)
  // using its last in-tree render props at rest. A tile that has never been
  // shown has no last render and mounts lazily the first time its workspace
  // is active. Tiles neither in the tree nor retained leave the pool.
  if (paneIdentityMode === "stable") {
    // What the last commit drew: this render only reads it. A pane this
    // render drew has its entry already, so it never reads its own.
    const lastEntries: ReadonlyMap<string, StablePaneEntry> = lastStablePaneEntriesRef.current;
    if (retainedPanes != null) {
      for (const retained of retainedPanes) {
        if (stablePaneEntries.has(retained.tileId)) {
          continue;
        }
        // eslint-disable-next-line react-hooks/refs -- a commit-time record: the pane's last committed render, written by the layout effect
        const last: StablePaneEntry | undefined = lastEntries.get(retained.tileId);
        if (last == null) {
          continue;
        }
        stablePaneEntries.set(
          retained.tileId,
          restingRetainedPaneEntry(
            last,
            retained,
            resolveTile(tiles, retained.tileId),
            tileSeatCounts?.get(retained.tileId) ?? 1,
          ),
        );
      }
    }
    // A mounted pane lives as long as its tile is in the layout. One the frame
    // draws no place for (a dragged pane over empty space or a tab, a claimed
    // drop settling before the host's layout lands) waits in the pool.
    // Where it sits is read from its leaf now (a swap or a group edit while it
    // waits); the rest is its last drawn render, at rest.
    for (const seat of leavesOfNode(layout)) {
      const tileId: string = seat.tileId;
      if (stablePaneEntries.has(tileId)) {
        continue;
      }
      // eslint-disable-next-line react-hooks/refs -- a commit-time record: the pane's last committed render, written by the layout effect
      const last: StablePaneEntry | undefined = lastEntries.get(tileId);
      if (last != null) {
        const resting: StablePaneEntry = restingRetainedPaneEntry(
          last,
          { tileId, workspaceId: last.tileArgs.workspaceId },
          resolveTile(tiles, tileId),
          tileSeatCounts?.get(tileId) ?? last.tileArgs.seatCount,
        );
        const where: Partial<TilingRenderTileProps> = {
          leafId: seat.id,
          paneOrdinal: Math.max(1, paneTabLeafIds.indexOf(seat.id) + 1),
          group: groupContextForLeaf(groupContextByActiveLeafId, seat.id, true),
          isCollapsed: seat.collapsed === true,
          collapsedDimension: seat.collapsed === true ? (seat.collapsedDimension ?? null) : null,
        };
        stablePaneEntries.set(tileId, {
          tileId,
          tileArgs: { ...resting.tileArgs, ...where },
          defaultTileArgs: { ...resting.defaultTileArgs, ...where },
          undrawn: true,
        });
      }
    }
  }
  // The pool's panes in the order they were first drawn there (append and
  // remove only, on the kept-order record), so React never moves one.
  const stablePanePoolOrder: ReadonlyArray<string> =
    paneIdentityMode === "stable"
      ? keptOrderKeys.firstDrawnOrder(STABLE_PANE_POOL_PLACE, [...stablePaneEntries.keys()])
      : [];
  // After the commit, from what it committed: the panes the next render may
  // keep hidden, the last render of each pane it drew (not the ones it kept
  // at rest), and the last renders of tiles that left the pool dropped. A
  // render React discards (StrictMode, a transition) changes none of them.
  React.useLayoutEffect((): void => {
    const committed: Set<string> = new Set<string>(stablePanePoolOrder);
    mountedPoolTilesRef.current = committed;
    const lastEntries: Map<string, StablePaneEntry> = lastStablePaneEntriesRef.current;
    for (const [tileId, entry] of drawnPaneEntries) {
      lastEntries.set(tileId, entry);
    }
    for (const tileId of Array.from(lastEntries.keys())) {
      if (!committed.has(tileId)) {
        lastEntries.delete(tileId);
      }
    }
    // Slot ref functions of tiles with neither a slot nor a pane any more.
    for (const tileId of Array.from(stablePaneSlotRefsRef.current.keys())) {
      if (!committed.has(tileId) && !stablePaneSlotRegistryRef.current.has(tileId)) {
        stablePaneSlotRefsRef.current.delete(tileId);
      }
    }
  });

  // The words for a pane that came up short: placed by that pane
  // (`paneShortPlace`) once it is laid out (its layout rect, so a glide in flight never moves
  // them), and gone on the next action (a press or a key anywhere, caught
  // before the renderer's own handlers so the action's own words replace
  // them) or after `TILING_PANE_SHORT_MESSAGE_MS`.
  const [paneShortAt, setPaneShortAt] = React.useState<PaneShortPlace | null>(null);
  React.useLayoutEffect((): void => {
    if (paneShortNote == null) {
      return;
    }
    const viewport: HTMLDivElement | null = viewportRef.current;
    const size = { width: viewport?.clientWidth ?? 0, height: viewport?.clientHeight ?? 0 };
    const wrapper: HTMLElement | undefined = leafWrappersRef.current.get(paneShortNote.tile);
    const rect: Rect | null = viewport != null && wrapper != null ? measureLeafLayoutRect(wrapper, viewport) : null;
    // The pane's title bar, as drawn: the words hang under it, never over its title or controls.
    const barPx: number = wrapper?.querySelector<HTMLElement>("header")?.offsetHeight ?? resolvedCollapsedExtentPx;
    // The pane right below it, under the words' left edge, and its title band as drawn (a header taller than a
    // collapsed bar is cut at the bar): where the words fall under the bar, they cover that band whole.
    let below: { top: number; band: number } | null = null;
    if (viewport != null && rect != null) {
      const bottom: number = rect.y + rect.height;
      const x: number = rect.x + PANE_SHORT_INSET_PX;
      for (const [tile, other] of leafWrappersRef.current) {
        const at: Rect | null = tile === paneShortNote.tile ? null : measureLeafLayoutRect(other, viewport);
        if (at == null || at.y < bottom - 1 || at.y > bottom + PANE_SHORT_LINE_PX || x < at.x || x > at.x + at.width) continue;
        if (below == null || at.y < below.top) {
          below = { top: at.y, band: Math.min(other.querySelector<HTMLElement>("header")?.offsetHeight ?? 0, at.height) };
        }
      }
    }
    setPaneShortAt({ note: paneShortNote, ...paneShortPlace(rect ?? { x: 0, y: 0, width: size.width, height: 0 }, barPx, size, below) });
  }, [paneShortNote, resolvedCollapsedExtentPx]);
  React.useEffect((): (() => void) | undefined => {
    if (paneShortNote == null) {
      return undefined;
    }
    const clear = (): void => {
      setPaneShortNote(null);
    };
    const timer: number = frameLoop.setTimer(clear, TILING_PANE_SHORT_MESSAGE_MS);
    document.addEventListener("pointerdown", clear, true);
    document.addEventListener("keydown", clear, true);
    return (): void => {
      frameLoop.clearTimer(timer);
      document.removeEventListener("pointerdown", clear, true);
      document.removeEventListener("keydown", clear, true);
    };
  }, [frameLoop, paneShortNote]);
  const paneShortShown: PaneShortPlace | null = paneShortNote != null && paneShortAt?.note === paneShortNote ? paneShortAt : null;
  // The host's element for the status line (`statusContainer`), read on every render so one mounted later is used.
  // On the server and in the hydration render (so the markup matches), and where it resolves to `null`, the line is
  // drawn by the pane.
  const statusHost: HTMLElement | null =
    !isClientOnlyRender
      ? null
      : typeof statusContainer === "function"
        ? statusContainer()
        : (statusContainer ?? null);

  return (
    <OverlayPortalContainerContext.Provider value={overlayPortalContainer}>
    <TilingThemeProvider theme={theme}>
      <div
        ref={assignRootElement}
        tabIndex={-1}
        // A trackpad swipe past a fold never reaches the browser's own back
        // and forward swipe, as with the workspace's wheel swipe.
        style={foldWheelSwipe ? { ...rootStyle, overscrollBehaviorX: "contain" } : rootStyle}
        className={cn(
          "hpt-root",
          theme.root.container,
          // Suppress native text selection across panes for the whole drag
          // gesture (`select-none` emits both `-webkit-user-select` and
          // `user-select: none`); the rule cascades to every pane body. Dropped
          // when the FSM is `idle`, so panes are normally selectable at rest.
          // A divider resize is a drag too: a finger sliding over the panes
          // must not start or extend a selection (iOS shows its handles across
          // both panes otherwise).
          isDragGestureActive || resizeState != null ? "select-none" : "",
          // Hide the OS cursor while the custom drag cursor (tier "c") is rendered;
          // `DragCursorOverlay` paints the pointer affordance instead.
          isCustomCursorActive ? "cursor-none" : "",
          className,
        )}
        onPointerEnter={(): void => {
          isPointerWithinRootRef.current = true;
        }}
        onPointerLeave={(): void => {
          isPointerWithinRootRef.current = false;
        }}
      >
        <TilingChromeStyles focusOutline={chromeFocusOutline} />
        {showPaneLabChrome ? (
          <div data-hpt-bar-slot="top" className="mb-1.5 shrink-0">
            <PaneLabChrome
              isPaneContentVisible={isPaneContentVisible}
              showContentToggle={showContentToggle}
              accentPicker={tabStripAccentPicker}
              themePicker={tabStripThemePicker}
              onPaneContentVisibilityChange={setIsPaneContentVisible}
            />
          </div>
        ) : null}
        {showPaneTabStrip && paneTabStripOptions.placement === "top" ? (
          <div data-hpt-bar-slot="top" className="mb-1.5 shrink-0">
            <PaneTabStrip
              tabs={paneStripTabs}
              options={paneTabStripOptions}
              renderTabLabel={renderPaneTabLabel}
              prefersReducedMotion={prefersReducedMotion}
              onSelect={activatePaneTab}
              onTabDoubleClickMaximize={
                tabDoubleClickMaximizeEnabled
                  ? (leafId: string): void => {
                      dispatchCommand(tabDoubleClickMaximizeCommand(leafId));
                    }
                  : null
              }
            />
          </div>
        ) : null}
        <div
          ref={viewportRef}
          data-hpt-viewport=""
          // The place the drag's hit holds now (home, a place, or nothing): for
          // checks and devtools, the same value the frame draws.
          data-hpt-drag-held={dragHeldLabel}
          className={theme.root.viewport}
          // While dragging, the reflowing candidate-tree layer is made inert so
          // native hit-testing / `elementFromPoint` can NEVER re-target to a pane
          // that just slid under the cursor (belt-and-suspenders with the root's
          // pointer capture). The captured pointer routes to `rootRef` (the
          // ancestor), not via descendant hit-testing, so input is unaffected; the
          // lifted pane, the drop indicator and the cursor are
          // `pointer-events-none` too. Restored the instant the FSM leaves `dragging`.
          style={
            dragState.phase === "dragging"
              ? { pointerEvents: "none" }
              : undefined
          }
        >
          {workspaceTransition != null ? (
            // The set-mode wrapper asked for a switch transition. The
            // stage wraps the tree INSIDE the viewport so the frozen outgoing
            // clone and the incoming tree share the viewport's box; the
            // wrapper drives `begin` / `scrub` / `finish` through `stageRef`.
            // Mounted only when the resolved capability is not `"none"` —
            // otherwise the tree is the viewport's direct child exactly as
            // before.
            <TransitionStageOf bridge={workspaceTransition} viewportRef={viewportRef}>
              {treeElement}
            </TransitionStageOf>
          ) : (
            treeElement
          )}
          {showProjectedLandingOverlays ? (
            <ProjectedLandingOverlays
              overlays={projectedLandingOverlays}
              showLabels={showDropIntentDebug}
              observabilityColors={observabilityColors}
              observabilityColorEnables={observabilityColorEnables}
              projectedOverlayBackgroundAlpha={
                projectedOverlayBackgroundAlphaSafe
              }
            />
          ) : null}
          {dropIndicatorElement}
          {liftedElement}
          {swapWashElement}
          {dragCursorEnabled ? (
            <DragCursorOverlay
              frames={frameLoop}
              pointer={dragPointer}
              presentation={dragCursorPresentation}
              prefersReducedMotion={prefersReducedMotion}
            />
          ) : null}
          {showSwitcherOverlay &&
          paneSwitcherState != null &&
          paneTabs.length > 0 ? (
            <PaneSwitcherOverlay
              tabs={paneTabs}
              selectedLeafId={paneSwitcherState.selectedLeafId}
              onSelect={(leafId: string): void => {
                controller.setSwitcher(null);
                activatePaneTab(leafId);
              }}
            />
          ) : null}
          {/* The one status element: the words for a pane that came up short, in the host's `statusContainer` where
              it resolves to an element (unplaced and unstyled), else by that pane (always mounted, so the
              announcement is heard; always visible, so empty means zero size with nothing in it; only the card inside
              comes and goes; never takes focus or a press). */}
          {statusHost != null ? (
            createPortal(
              <div role="status" data-hpt-pane-short={paneShortNote != null ? paneShortNote.tile : undefined}>
                {paneShortNote != null ? <span key={paneShortNote.report}>{paneShortNote.text}</span> : null}
              </div>,
              statusHost,
            )
          ) : (
          <div
            role="status"
            data-hpt-pane-short={paneShortShown != null ? paneShortShown.note.tile : undefined}
            style={{
              position: "absolute",
              left: paneShortShown?.left ?? 0,
              ...(paneShortShown?.bottom != null ? { bottom: paneShortShown.bottom } : { top: paneShortShown?.top ?? 0 }),
              maxWidth: paneShortShown != null ? paneShortShown.maxWidth : undefined,
              zIndex: PANE_SWITCHER_OVERLAY_Z_INDEX,
              pointerEvents: "none",
            }}
          >
            {paneShortShown != null ? (
              <div
                className={theme.topBar.switcherCard}
                // Blurred behind, so what the card lies over (another pane's title) never ghosts through the words.
                style={{
                  position: "relative",
                  padding: "5px 10px",
                  maxWidth: "100%",
                  fontSize: 12,
                  lineHeight: "16px",
                  pointerEvents: "none",
                  boxSizing: "border-box",
                  backdropFilter: "blur(8px)",
                  WebkitBackdropFilter: "blur(8px)",
                  // Over another pane's title band: as tall as the band, the words centred in it.
                  ...(paneShortShown.minHeight != null ? { minHeight: paneShortShown.minHeight, display: "flex", alignItems: "center" } : {}),
                }}
              >
                {paneShortShown.caret !== "none" ? (
                  <div aria-hidden="true" className={theme.topBar.switcherCard} style={paneShortCaretStyle(paneShortShown.caret)} />
                ) : null}
                <span key={paneShortShown.note.report} className="text-slate-100">{paneShortShown.note.text}</span>
              </div>
            ) : null}
          </div>
          )}
        </div>
        {showPaneTabStrip && paneTabStripOptions.placement === "bottom" ? (
          <div data-hpt-bar-slot="bottom" className="mt-1.5 shrink-0">
            <PaneTabStrip
              tabs={paneStripTabs}
              options={paneTabStripOptions}
              renderTabLabel={renderPaneTabLabel}
              prefersReducedMotion={prefersReducedMotion}
              onSelect={activatePaneTab}
              onTabDoubleClickMaximize={
                tabDoubleClickMaximizeEnabled
                  ? (leafId: string): void => {
                      dispatchCommand(tabDoubleClickMaximizeCommand(leafId));
                    }
                  : null
              }
            />
          </div>
        ) : null}
        {paneIdentityMode === "stable" ? (
          // AFTER the viewport (a later sibling): React runs layout work in tree
          // order, so every slot's callback ref has registered before a pane
          // host's relocation effect runs; and INSIDE the root so root-level
          // pointer enter/leave (fiber-tree based) still sees relocated panes.
          <StablePanePool
            entries={stablePaneEntries}
            order={stablePanePoolOrder}
            poolRef={stablePanePoolRef}
            slotRegistry={stablePaneSlotRegistryRef}
            relocatedRef={stablePaneRelocatedRef}
            renderTile={renderTile}
            onPlaced={onStablePanePlaced}
            registerWrapper={registerStablePaneWrapper}
          />
        ) : null}
        {paneIdentityMode === "stable" ? (
          // After the pool: its relocation effects (and the panes' own layout
          // effects) have run when this writes back the scroll offsets a move
          // reset; it reads them before the commit's first DOM op.
          <PaneScrollKeeper
            rootRef={rootRef}
            relocatedRef={stablePaneRelocatedRef}
            moveKey={[
              displayLayout,
              displayFoldPlan,
              activeMaximizedLeafId,
              liftedSourceLeaf?.id ?? null,
              dragSubjectGroup?.id ?? null,
            ]}
          />
        ) : null}
        {/* Last: after every placement of the commit, focus is never left in a hidden pane. */}
        <HiddenFocusKeeper rootRef={rootRef} onCommit={commitFocus} />
      </div>
    </TilingThemeProvider>
    </OverlayPortalContainerContext.Provider>
  );
});

/** The single-layout renderer, typed to also accept the observability props. */
const TilingSingleLayoutRenderer =
  TilingRendererComponent as React.ForwardRefExoticComponent<
    TilingSingleLayoutRendererProps & React.RefAttributes<TilingCommandHandle>
  >;

/**
 * H6 — the set-wide seat census the wrapper hands the inner renderer: the
 * active tree's own (deduplicated, reading-order) tile ids, how many
 * workspaces seat each pool tile, and — under `keep-mounted` — the pool tiles
 * seated ONLY in inactive workspaces (with the first such workspace in tab
 * order). Pure; exported for tests.
 */
export interface TilingWorkspaceSeatCensus {
  /** Tile ids the active tree seats (deduplicated, reading order). */
  readonly activeTileIds: ReadonlyArray<string>;
  /** Seat count per tile id across the whole set (tiles seated ≥ 1 time). */
  readonly seatCounts: ReadonlyMap<string, number>;
  /** Pool tiles seated in no active-tree seat but in ≥ 1 inactive workspace. */
  readonly retainedPanes: ReadonlyArray<TilingRetainedPane>;
}

/** Build the {@link TilingWorkspaceSeatCensus} of `set` against the host tile pool. */
export function resolveWorkspaceSeatCensus(
  set: TilingWorkspaceSet,
  activeId: string,
  poolTileIds: ReadonlyArray<string>,
): TilingWorkspaceSeatCensus {
  const query = queryWorkspaceSet(set);
  const seatCounts: Map<string, number> = new Map<string, number>();
  const activeTileIds: string[] = [];
  const activeSeen: Set<string> = new Set<string>();
  for (const tileId of query.tileIds(activeId)) {
    if (!activeSeen.has(tileId)) {
      activeSeen.add(tileId);
      activeTileIds.push(tileId);
    }
  }
  const pool: Set<string> = new Set<string>(poolTileIds);
  const retained: TilingRetainedPane[] = [];
  const retainedSeen: Set<string> = new Set<string>();
  for (const workspace of set.workspaces) {
    const seenHere: Set<string> = new Set<string>();
    for (const tileId of query.tileIds(workspace.id)) {
      if (seenHere.has(tileId)) {
        continue;
      }
      seenHere.add(tileId);
      seatCounts.set(tileId, (seatCounts.get(tileId) ?? 0) + 1);
      if (
        workspace.id !== activeId &&
        !activeSeen.has(tileId) &&
        pool.has(tileId) &&
        !retainedSeen.has(tileId)
      ) {
        retainedSeen.add(tileId);
        retained.push({ tileId, workspaceId: workspace.id });
      }
    }
  }
  return { activeTileIds, seatCounts, retainedPanes: retained };
}

/** Stable fingerprint of an issue list — equal lists (same order) print the same string. */
export function workspaceSetIssueFingerprint(
  issues: ReadonlyArray<TilingWorkspaceSetIssue>,
): string {
  return issues
    .map(
      (issue: TilingWorkspaceSetIssue): string =>
        `${issue.kind}|${issue.workspaceId ?? ""}|${issue.leafId ?? ""}|${issue.tileId ?? ""}`,
    )
    .join("\n");
}

/** Split ids already reported as drawn without the fold plan's entry. */
const reportedMissingKeptSplits: Set<string> = new Set<string>();

/**
 * Where a fold plan applies, every split drawn with a divider has the plan's entry; one without would be drawn on
 * the layout's floors instead of the plan's, unseen. Development builds say so, once per split id.
 */
function reportMissingKeptSplit(splitId: string): void {
  if (typeof process === "undefined" || process.env == null || process.env.NODE_ENV === "production") {
    return;
  }
  if (reportedMissingKeptSplits.has(splitId)) {
    return;
  }
  reportedMissingKeptSplits.add(splitId);
  // eslint-disable-next-line no-console -- a development check: the fold plan and the drawing must agree
  console.error(`[hypr-tiling] split "${splitId}" is drawn without the fold plan's entry: it is laid out on the layout's floors, not the plan's.`);
}

let warnedWheelSwipeObject: boolean = false;

/** Development only, once: `switch.wheelSwipe` given a config object, the shape from before `interaction.swipe`. */
function warnWheelSwipeObject(interaction: TilingInteractionCapabilities | undefined): void {
  const workspaces = interaction?.workspaces;
  const wheelSwipe: unknown = typeof workspaces === "object" && workspaces != null ? workspaces.switch?.wheelSwipe : undefined;
  if (warnedWheelSwipeObject || typeof wheelSwipe !== "object" || wheelSwipe == null) {
    return;
  }
  if (typeof process === "undefined" || process.env == null || process.env.NODE_ENV === "production") {
    return;
  }
  warnedWheelSwipeObject = true;
  // eslint-disable-next-line no-console -- a one-time warning for a config shape that is no longer read
  console.warn(
    "[hypr-tiling] interaction.workspaces.switch.wheelSwipe takes a boolean; its numbers (and `modifier`) now go in interaction.swipe. The object turns wheel swipe on and its fields are ignored.",
  );
}

/**
 * Workspace-set mode of {@link TilingRenderer}: paints the active workspace's
 * tree through the single-layout renderer and folds every reported tree edit
 * back into the set (`setWorkspaceLayout`). Owns the per-workspace focus /
 * maximize memory for the uncontrolled case and the native workspace-tab drop
 * settle (`moveLeafToWorkspace` on a `kind: "workspace-tab"` hover). Dispatches
 * the workspace commands through the same inner `dispatchCommand` router
 * (empty-workspace fallback applies them locally when no inner renderer is
 * mounted).
 */
/** A switch a command made in set mode: the set it asked for, and the memory of each workspace it left. */
interface RoutedWorkspaceSwitch {
  readonly set: TilingWorkspaceSet;
  readonly left: ReadonlyMap<string, TilingWorkspaceMemoryEntry>;
}

/**
 * A drop on a workspace tab (a release, or a spring load) as the workspace step a command makes: from `current` to
 * `next`, and where it switches, the dragged pane is the focus the destination comes back with, as
 * `move-leaf-to-workspace` with `follow` remembers it.
 */
function workspaceDropStep(current: TilingWorkspaceSet, next: TilingWorkspaceSet, leafId: string): TilingWorkspaceStep {
  return {
    current,
    next,
    cycleDirection: null,
    reveal: false,
    rememberFocus: next.activeId !== current.activeId ? { workspaceId: next.activeId, leafId } : null,
    revealed: null,
  };
}

const TilingWorkspaceSetRendererComponent = React.forwardRef<
  TilingCommandHandle,
  TilingRendererWorkspaceSetProps & TilingRendererObservabilityProps
>(function TilingWorkspaceSetRenderer(
  {
    workspaces,
    onWorkspacesChange,
    onMoveLeaf,
    onWorkspaceSwitch,
    renderEmptyWorkspace,
    focusedLeafId,
    onFocusedLeafChange,
    maximizedLeafId,
    onMaximizedLeafChange,
    onExternalDrop,
    className,
    themeId,
    theme: themeProp,
    orphanTiles = "report",
    mintLeafId,
    onIntegrityIssues,
    inactiveWorkspaces = "unmount",
    workspaceDefaults,
    ...rest
  }: TilingRendererWorkspaceSetProps & TilingRendererObservabilityProps,
  ref: React.ForwardedRef<TilingCommandHandle>,
): React.ReactElement {
  const active: TilingWorkspace | null = activeWorkspace(workspaces);
  const activeId: string = active?.id ?? workspaces.activeId;
  const layout: TilingLayoutNode | null = active?.layout ?? null;
  const frameLoop: TilingFrameLoop = useRendererFrameLoop();

  // H6 — `tiles` is the WHOLE pool. Coverage is judged set-wide here; the
  // inner renderer only heals the tiles the ACTIVE tree seats itself, so a
  // tile seated only in an inactive workspace (or a pool tile no workspace
  // seats) is never pulled into the active tree by the coverage heal.
  const poolTileIds: ReadonlyArray<string> = React.useMemo(
    (): ReadonlyArray<string> => expectedTileIdsFromHostTiles(rest.tiles),
    [rest.tiles],
  );
  const census: TilingWorkspaceSeatCensus = React.useMemo(
    (): TilingWorkspaceSeatCensus =>
      resolveWorkspaceSeatCensus(workspaces, activeId, poolTileIds),
    [workspaces, activeId, poolTileIds],
  );
  const issues: ReadonlyArray<TilingWorkspaceSetIssue> = React.useMemo(
    (): ReadonlyArray<TilingWorkspaceSetIssue> =>
      orphanTiles === "ignore"
        ? []
        : workspaceSetIssues(workspaces, { expectedTileIds: poolTileIds }),
    [orphanTiles, workspaces, poolTileIds],
  );
  const issueFingerprint: string = workspaceSetIssueFingerprint(issues);
  const onIntegrityIssuesRef = useLatestRef(onIntegrityIssues);
  // `"report"` / `"seat-in-active"`: deliver the issue list when it CHANGES
  // (fingerprint), including the transition back to clean. A set that mounts
  // clean fires nothing.
  const reportedFingerprintRef = React.useRef<string>("");
  React.useEffect((): void => {
    if (orphanTiles === "ignore") {
      return;
    }
    if (reportedFingerprintRef.current === issueFingerprint) {
      return;
    }
    reportedFingerprintRef.current = issueFingerprint;
    onIntegrityIssuesRef.current?.(issues);
  }, [onIntegrityIssuesRef, orphanTiles, issueFingerprint, issues]);
  const retainedPanes: ReadonlyArray<TilingRetainedPane> | undefined =
    inactiveWorkspaces === "keep-mounted" ? census.retainedPanes : undefined;

  // A workspace comes back as you left it. The memory holds, per workspace,
  // what it last drew (the inner renderer says so after every commit), and
  // the switch routes write the focus a destination should show (a pane moved
  // or revealed there). Both kinds of host get the same memory: for a kind
  // the host does not control, the wrapper holds the value itself and applies
  // every report, as an echo host does. On arrival the inner renderer replaces
  // an inherited value with the remembered one (its arrival rule).
  const memoryRef = React.useRef<Map<string, TilingWorkspaceMemoryEntry>>(
    new Map<string, TilingWorkspaceMemoryEntry>(),
  );
  const [ownFocusedLeafId, setOwnFocusedLeafId] = React.useState<string | undefined>(undefined);
  const [ownMaximizedLeafId, setOwnMaximizedLeafId] = React.useState<string | null>(null);
  const focusControlledByHost: boolean = focusedLeafId !== undefined;
  const maximizeControlledByHost: boolean = maximizedLeafId !== undefined;
  // `undefined` only before the inner renderer first reports a focus of its own.
  const effectiveFocusedLeafId: string | null | undefined = focusControlledByHost
    ? focusedLeafId
    : ownFocusedLeafId;
  const effectiveMaximizedLeafId: string | null = maximizeControlledByHost
    ? (maximizedLeafId ?? null)
    : ownMaximizedLeafId;

  // An arrival: a render that draws a workspace other than the one last
  // committed (the wrapper stays mounted across an empty workspace, so a visit
  // to one counts). A held value equal to the one in that commit is
  // inherited; one the host changed in this render is its choice for the
  // workspace. The inner renderer reads it once, in its commit.
  const committedRef = React.useRef<TilingWorkspaceCommitRecord | null>(null);
  // The lift of the workspace on screen, mirrored by the inner renderer after
  // each commit (`../engine/maximize-lift`).
  const liftRecordRef = React.useRef<TilingLiftRecord | null>(null);
  // Render reads two commit-time records here on purpose: an arrival is, by
  // definition, this render compared with the last commit (`committedRef`,
  // written after each commit), and it inherits what the workspace last drew
  // (`memoryRef`, written by commits and the switch routes). Held as state,
  // the arrival would outlive its render, and following each focus and
  // maximize would cost a render per change.
  const arrivalAtRender: TilingWorkspaceArrival | undefined = workspaceArrivalFor(
    // eslint-disable-next-line react-hooks/refs -- an arrival compares this render with the commit-time records above
    committedRef.current, memoryRef.current,
    activeId,
    effectiveFocusedLeafId,
    effectiveMaximizedLeafId,
  );
  // The last switch a command made: the set it asked for, and what each
  // workspace it left in that handler comes back with. A render of that very
  // set (the host took the switch) arrives with its reports already made, and
  // its commit keeps that memory. A host that rebuilds the set gets the
  // arrival reported at the commit, and the memory its commits drew.
  const routedSwitchRef = React.useRef<RoutedWorkspaceSwitch | null>(null);
  const workspaceArrival: TilingWorkspaceArrival | undefined =
    // eslint-disable-next-line react-hooks/refs -- the same commit-time record as above: the switch this render draws
    arrivalAtRender != null && routedSwitchRef.current?.set === workspaces
      ? { ...arrivalAtRender, reported: true }
      : arrivalAtRender;
  // The stale focus and maximize a command reported in the workspace on screen, with the set it asked for. A render of
  // that set tells the inner renderer, whose commit then reports them no more.
  const stepStaleRef = React.useRef<{ readonly set: TilingWorkspaceSet; readonly reported: TilingStaleReported } | null>(
    null,
  );
  const staleReported: TilingStaleReported | undefined =
    // eslint-disable-next-line react-hooks/refs -- the same commit-time record as above: the stale reports this render draws
    stepStaleRef.current?.set === workspaces ? stepStaleRef.current.reported : undefined;
  React.useLayoutEffect((): void => {
    committedRef.current = {
      activeId,
      focus: effectiveFocusedLeafId,
      maximize: effectiveMaximizedLeafId,
    };
    if (stepStaleRef.current?.set === workspaces) {
      stepStaleRef.current = null;
    }
    const routed: RoutedWorkspaceSwitch | null = routedSwitchRef.current;
    if (routed != null && routed.set === workspaces) {
      routedSwitchRef.current = null;
      // The workspace on screen keeps what it draws (the inner renderer told
      // the memory first: a child's effects run before its parent's).
      for (const [workspaceId, entry] of routed.left) {
        if (workspaceId !== activeId) {
          memoryRef.current.set(workspaceId, entry);
        }
      }
    }
  });
  // A removed workspace's memory goes with it.
  React.useLayoutEffect((): void => {
    const memory: Map<string, TilingWorkspaceMemoryEntry> = memoryRef.current;
    if (memory.size === 0) {
      return;
    }
    const ids: ReadonlyArray<string> = workspaces.workspaces.map((workspace: TilingWorkspace): string => workspace.id);
    for (const workspaceId of forgottenWorkspaceIds(memory, ids)) {
      memory.delete(workspaceId);
    }
  }, [workspaces]);
  const handleWorkspaceDrawn = React.useCallback(
    (workspaceId: string, focus: string | null, maximize: string | null): void => {
      memoryRef.current.set(workspaceId, drawnMemoryEntry(focus, maximize));
    },
    [],
  );
  /** A switch route sets the focus its destination comes back with. */
  const rememberFocus = React.useCallback((workspaceId: string, leafId: string): void => {
    const memory: Map<string, TilingWorkspaceMemoryEntry> = memoryRef.current;
    memory.set(workspaceId, rememberedFocusEntry(memory.get(workspaceId), leafId));
  }, []);

  const workspacesRef = useLatestRef<TilingWorkspaceSet>(workspaces);
  const workspaceDefaultsRef = useLatestRef<TilingWorkspaceSet | undefined>(workspaceDefaults);
  const onWorkspacesChangeRef = useLatestRef(onWorkspacesChange);
  const onMoveLeafRef = useLatestRef(onMoveLeaf);
  const onWorkspaceSwitchRef = useLatestRef(onWorkspaceSwitch);
  const innerHandleRef = React.useRef<TilingCommandHandle | null>(null);
  // The requested state is the wrapper's: the inner renderer remounts on a
  // switch and is absent on an empty workspace, and the holder outlives both.
  // A commit of either clears it.
  const [requestedState] = React.useState<TilingRequestedState>(
    (): TilingRequestedState => createTilingRequestedState(),
  );
  // The handle's notice is the wrapper's too (the inner renderer asks it, and the wrapper tells last, after its own
  // effects).
  const [commandNotice] = React.useState<TilingCommandNotice>(
    (): TilingCommandNotice => createCommandNotice(),
  );
  // The fit slot is the wrapper's for the same reason, with the workspace reset
  // that waits in it (`heldWorkspaceReset` below).
  const [fitSlot] = React.useState<TilingFitSlot>((): TilingFitSlot => createTilingFitSlot(activeId));
  const heldResetRef = React.useRef<{ readonly command: TilingCommand; readonly step: TilingWorkspaceStep } | null>(null);
  React.useInsertionEffect((): void => {
    requestedState.clear(); // the wrapper's commit clears what was requested
    commandNotice.begin(true); // and opens the commit's one notification
  });
  // A commit that draws another workspace empties the slot, before the inner
  // renderer's layout effects run it: a fit or a reset asked for the workspace
  // left never lands on the one arrived at. One asked for the workspace
  // arrived at (after the switch, in the same handler) stays. The workspace
  // step of a reset goes with the reset.
  React.useInsertionEffect((): void => {
    const slot: FitSlotState = switchFitWorkspace(fitSlot.read(), activeId);
    fitSlot.write(slot);
    if (slot.pendingReset === null) {
      heldResetRef.current = null;
    }
  }, [activeId, fitSlot]);
  const interactionCapabilities: ResolvedTilingInteractionCapabilities =
    resolveInteractionCapabilities(rest.interaction);
  warnWheelSwipeObject(rest.interaction);
  // The workspace and maximize gates, as the inner renderer's command gates
  // have them.
  const wrapperGates: TilingCommandGates = resolveCommandGates(interactionCapabilities, "workspace-set");
  const workspacesEnabled: boolean = wrapperGates.workspacesEnabled;
  const followMovedLeaf: boolean = interactionCapabilities.workspaces.followMovedLeaf;
  const workspacesEnabledRef = useLatestRef<boolean>(workspacesEnabled);
  const maximizeEnabledRef = useLatestRef<boolean>(wrapperGates.maximizeEnabled);
  const followMovedLeafRef = useLatestRef<boolean>(followMovedLeaf);
  const focusedLeafRef = useLatestRef<string | null | undefined>(effectiveFocusedLeafId);
  const maximizedLeafRef = useLatestRef<string | null>(effectiveMaximizedLeafId);

  // The set, the memory, the focus and the maximize as this handler asked for
  // them, else as committed. Every reader that decides a set change reads the
  // set here, and every set change is requested before it is reported
  // (`emitSet`), so commands in one handler build on each other's sets.
  const readSet = React.useCallback(
    (): TilingWorkspaceSet => requestedState.patch().set ?? workspacesRef.current,
    [requestedState, workspacesRef],
  );
  const emitSet = React.useCallback(
    (next: TilingWorkspaceSet): void => {
      if (heldResetRef.current?.step.next === readSet()) {
        // A change built on a reset still held: it carries the reset to the host, so the reset is not reported again.
        heldResetRef.current = null;
        fitSlot.write({ ...fitSlot.read(), pendingReset: null });
      }
      // The layout the inner renderer reads is the set's active one.
      const layoutOfNext: TilingLayoutNode | null = activeWorkspace(next)?.layout ?? null;
      // A change after a command's switch in this handler: the set the commit
      // draws is this one, and the switch's arrival is still reported.
      const routed: RoutedWorkspaceSwitch | null = routedSwitchRef.current;
      if (routed != null && routed.set === readSet()) {
        routedSwitchRef.current = { ...routed, set: next };
      }
      const stale = stepStaleRef.current;
      if (stale != null && stale.set === readSet()) {
        stepStaleRef.current = { ...stale, set: next };
      }
      requestedState.request(layoutOfNext != null ? { set: next, layout: layoutOfNext } : { set: next });
      // A set reports its active layout too: the idle settle compares it with what the host holds.
      if (layoutOfNext != null) {
        requestedState.noteReportedLayout(layoutOfNext);
      }
      onWorkspacesChangeRef.current(next);
    },
    [fitSlot, onWorkspacesChangeRef, readSet, requestedState],
  );
  const readMemory = React.useCallback(
    (): TilingWorkspaceMemory => requestedState.patch().memory ?? memoryRef.current,
    [requestedState],
  );
  /** `undefined`: no focus held yet (uncontrolled, nothing reported). */
  const readFocus = React.useCallback((): string | null | undefined => {
    const held: string | null | undefined = requestedState.patch().focusedLeafId;
    return held !== undefined ? held : focusedLeafRef.current;
  }, [focusedLeafRef, requestedState]);
  const readMaximize = React.useCallback((): string | null => {
    const held: string | null | undefined = requestedState.patch().maximizedLeafId;
    return held !== undefined ? held : maximizedLeafRef.current;
  }, [maximizedLeafRef, requestedState]);

  // H6 `orphanTiles: "seat-in-active"`: repair once per offending set
  // identity — the host applies the emitted set (issues → empty) or ignores
  // it (same identity seen again → no second emission).
  const repairedSetRef = React.useRef<TilingWorkspaceSet | null>(null);
  const mintLeafIdRef = useLatestRef(mintLeafId);
  React.useLayoutEffect((): void => {
    if (orphanTiles !== "seat-in-active" || issues.length === 0) {
      return;
    }
    if (repairedSetRef.current === workspaces) {
      return;
    }
    repairedSetRef.current = workspaces;
    const repaired = repairWorkspaceSet(workspaces, {
      expectedTileIds: poolTileIds,
      orphanPlacement: TILING_DEFAULT_WORKSPACE_PLACEMENT,
      mintLeafId: mintLeafIdRef.current ?? defaultWorkspaceMintLeafId,
    });
    if (repaired.set !== workspaces) {
      emitSet(repaired.set);
    }
  }, [emitSet, mintLeafIdRef, orphanTiles, issues, workspaces, poolTileIds]);

  // N2 — switch transition. The stage lives inside the inner renderer's
  // viewport; the wrapper owns WHEN it begins (before the tree swaps) and
  // settles (after), through the swipe-stage wiring it shares with the page
  // stage (`./workspace-swipe-stage`). Every switch routed through
  // `applyWorkspaceStep`, the tab drop or the spring load calls
  // `emitSwitch` with the exact direction; a host-driven `activeId` change is
  // caught by `WorkspaceSwitchSentinel` (pre-mutation) with the tab-order
  // direction.
  const transitionMode: TilingWorkspaceTransitionMode = workspacesEnabled
    ? interactionCapabilities.workspaces.switch.transition
    : "none";
  const swipeInputs = swipeInputsOf(interactionCapabilities);
  const swipeStore: TilingWorkspaceSwipeStore = useWorkspaceSwipeStore();
  const swipeWrap: boolean = interactionCapabilities.swipe.wrap && workspaces.workspaces.length > 1;
  const swipeStage: WorkspaceSwipeStage = useWorkspaceSwipeStage({
    mode: transitionMode,
    cues: interactionCapabilities.workspaces.switch.cues,
    endLabels: interactionCapabilities.workspaces.switch.endLabels,
    store: swipeStore,
    workspaces,
    cardOf: (workspace: TilingWorkspace): TilingWorkspaceTransitionCard => workspaceCardOf(workspace, rest.tiles),
    swipeEnabled: swipeInputs.wheel || swipeInputs.touch,
    wrap: swipeWrap,
  });
  const workspaceTransition: TilingWorkspaceTransitionBridge | undefined = swipeStage.bridge;
  const emitSwitch = swipeStage.emitSwitch;
  const handleLayoutChange = React.useCallback(
    (nextLayout: TilingLayoutNode): void => {
      const current: TilingWorkspaceSet = readSet(); // the layout edit's set
      const next: TilingWorkspaceSet = setWorkspaceLayout(
        current,
        current.activeId,
        nextLayout,
      );
      if (next !== current) {
        emitSet(next);
      }
    },
    [emitSet, readSet],
  );

  const handleFocusedLeafChange = React.useCallback(
    (leafId: string, reason: TilingControlledChangeReason): void => {
      if (!focusControlledByHost) {
        setOwnFocusedLeafId(leafId);
      }
      onFocusedLeafChange?.(leafId, reason);
    },
    [focusControlledByHost, onFocusedLeafChange],
  );

  const handleMaximizedLeafChange = React.useCallback(
    (leafId: string | null, reason: TilingControlledChangeReason): void => {
      if (!maximizeControlledByHost) {
        setOwnMaximizedLeafId(leafId);
      }
      onMaximizedLeafChange?.(leafId, reason);
    },
    [maximizeControlledByHost, onMaximizedLeafChange],
  );

  // The workspace half of the router's state, read when the router asks. The
  // active workspace's tiles are worked out once per set (`canRun` asks in
  // render).
  const activeTileIdsRef = React.useRef<{
    readonly set: TilingWorkspaceSet;
    readonly tileIds: ReadonlyArray<string>;
  } | null>(null);
  const readWorkspaceCommandState = React.useCallback(
    (): TilingWorkspaceCommandState => {
      const set: TilingWorkspaceSet = readSet(); // the router's set
      if (activeTileIdsRef.current?.set !== set) {
        activeTileIdsRef.current = {
          set,
          tileIds: [...new Set<string>(queryWorkspaceSet(set).tileIds(set.activeId))],
        };
      }
      return {
        set,
        defaults: workspaceDefaultsRef.current,
        followMovedLeaf: followMovedLeafRef.current,
        memory: readMemory(),
        focusHeld: readFocus() !== undefined,
        activeTileIds: activeTileIdsRef.current.tileIds,
      };
    },
    [followMovedLeafRef, readFocus, readMemory, readSet, workspaceDefaultsRef],
  );

  // The workspace effect step: what the router decided, applied against the
  // set this handler asked for. Every value is requested before the first
  // report (the set, the memory, the active layout, the arrival's focus and
  // maximize), so a later command, or one the host dispatches from a report,
  // builds on the whole step. Then the reports, in the order one per commit
  // gives them: the set, the switch, the focus, the maximize. The arrival is
  // the commit's own rule (`workspaceSwitchArrival`), applied here once; the
  // commit of this set reports it no more. A switch made while a held pane's
  // drag lifts the maximize leaves the workspace with what it had (a lift is
  // never remembered). A carried step (`carried`: a spring-loaded tab carries
  // the held pane in) lifts the arrival's maximize in the same step: only the
  // net change is reported, and the lifted pane is returned for the rearm.
  const applyWorkspaceStep = React.useCallback(
    (
      step: TilingWorkspaceStep,
      via: TilingWorkspaceStepVia,
      moved: TilingWorkspaceMovedLeaves | null = null,
      carried: boolean = false,
    ): string | null => {
      const current: TilingWorkspaceSet = step.current;
      const next: TilingWorkspaceSet = step.next;
      const from: string = current.activeId;
      const switched: boolean = next.activeId !== from;
      const switchVia: TilingWorkspaceSwitchVia = step.reveal ? "reveal" : via;
      const maximizeEnabled: boolean = maximizeEnabledRef.current;
      const heldFocus: string | null | undefined = readFocus();
      const focus: string | null = heldFocus ?? null;
      const maximize: string | null = readMaximize();
      const lift: TilingLiftRecord | null = liftRecordRef.current;
      const memory: TilingWorkspaceMemory = workspaceStepMemory({
        memory: readMemory(),
        from,
        fromLayout: activeWorkspace(current)?.layout ?? null,
        switched,
        focus,
        maximize,
        maximizeEnabled,
        rememberFocus: step.rememberFocus,
        revealed: step.revealed,
        workspaceIds: next.workspaces.map((workspace: TilingWorkspace): string => workspace.id),
        liftedMaximize: lift?.workspaceId === from ? lift.leafId : null,
        fromLayoutAfter: next.workspaces.find((workspace: TilingWorkspace): boolean => workspace.id === from)?.layout ?? null,
      });
      let carriedLift: string | null = null;
      const layoutOfNext: TilingLayoutNode | null = activeWorkspace(next)?.layout ?? null;
      let nextFocus: string | null = focus;
      let focusReason: TilingControlledChangeReason = "input";
      let nextMaximize: string | null = maximize;
      let maximizeReason: TilingControlledChangeReason = "input";
      // The stale values this step reports in the workspace on screen (no switch).
      let staleFocus: TilingStaleReported["focus"];
      let staleMaximize: string | undefined;
      if (switched && layoutOfNext != null) {
        const arrival: TilingSwitchArrival = workspaceSwitchArrival({
          from,
          remembered: memory.get(next.activeId),
          layout: layoutOfNext,
          focus,
          focusHeld: heldFocus !== undefined,
          maximize,
          maximizeEnabled,
          carried,
        });
        nextFocus = arrival.focus;
        focusReason = arrival.focusReason ?? focusReason;
        nextMaximize = arrival.maximize;
        maximizeReason = arrival.maximizeReason ?? maximizeReason;
        carriedLift = arrival.lifted ?? null;
      } else if (step.revealed != null) {
        // A reveal in the workspace on screen: the focus moves (no history).
        nextFocus = step.revealed.leafId;
      }
      if (layoutOfNext != null && next !== current) {
        // The commit's stale rules: a pane the set moved away is not focused
        // or maximized there.
        const settled: TilingStaleSettle = settleStaleFocusAndMaximize(
          layoutOfNext,
          nextFocus,
          nextMaximize,
          maximizeEnabled,
        );
        if (settled.maximize !== nextMaximize) {
          if (!switched && nextMaximize != null) {
            staleMaximize = nextMaximize;
          }
          nextMaximize = settled.maximize;
          maximizeReason = "stale";
        }
        if (settled.focus !== nextFocus) {
          if (!switched && nextFocus != null && settled.focus != null) {
            staleFocus = { held: nextFocus, replacement: settled.focus };
          }
          nextFocus = settled.focus;
          focusReason = "stale";
        }
      }
      const focusChanged: boolean = nextFocus != null && nextFocus !== heldFocus;
      requestedState.request({
        memory,
        ...(focusChanged ? { focusedLeafId: nextFocus } : {}),
        ...(nextMaximize !== maximize ? { maximizedLeafId: nextMaximize } : {}),
      });
      if (staleFocus != null || staleMaximize != null) {
        // The commit of this set finds these values stale where the host ignored the reports: reported here, once.
        // (A switch's arrival records its own.)
        const previous = stepStaleRef.current;
        const kept: TilingStaleReported | undefined =
          previous != null && previous.set === current && previous.reported.workspaceId === next.activeId
            ? previous.reported
            : undefined;
        const focusReported = staleFocus ?? kept?.focus;
        const maximizeReported: string | undefined = staleMaximize ?? kept?.maximize;
        stepStaleRef.current = {
          set: next,
          reported: {
            workspaceId: next.activeId,
            ...(focusReported != null ? { focus: focusReported } : {}),
            ...(maximizeReported != null ? { maximize: maximizeReported } : {}),
          },
        };
      }
      if (switched) {
        // The memory of each workspace left in this handler, kept by the
        // commit of this set.
        const previous: RoutedWorkspaceSwitch | null = routedSwitchRef.current;
        const left: Map<string, TilingWorkspaceMemoryEntry> = new Map<string, TilingWorkspaceMemoryEntry>(
          previous != null && previous.set === current ? previous.left : [],
        );
        const leftEntry: TilingWorkspaceMemoryEntry | undefined = memory.get(from);
        if (leftEntry != null) {
          left.set(from, leftEntry);
        }
        routedSwitchRef.current = { set: next, left };
      }
      if (step.rememberFocus != null) {
        // Known: written at command time, kept if the host refuses the move.
        rememberFocus(step.rememberFocus.workspaceId, step.rememberFocus.leafId);
      }
      if (switched) {
        // N2: capture the outgoing tree BEFORE the host applies the switch.
        // A cycle carries its own direction (wrap-around safe); everything
        // else compares tab-order positions.
        emitSwitch(
          next.activeId,
          step.cycleDirection != null
            ? step.cycleDirection === "previous"
              ? "prev"
              : "next"
            : workspaceSwitchDirection(current, from, next.activeId),
        );
      }
      if (next !== current) {
        emitSet(next);
      }
      if (moved != null) {
        // A drop's move: one report per pane that moved (a group's members, in tab order).
        for (const leafId of moved.leafIds) {
          onMoveLeafRef.current?.(leafId, from, moved.to);
        }
      }
      if (switched) {
        onWorkspaceSwitchRef.current?.({ from, to: next.activeId, via: switchVia });
      }
      if (focusChanged && nextFocus != null) {
        handleFocusedLeafChange(nextFocus, focusReason);
      }
      if (nextMaximize !== maximize) {
        handleMaximizedLeafChange(nextMaximize, maximizeReason);
      }
      if (step.revealed != null && switched) {
        // Known: written at command time, as the move's focus is.
        rememberFocus(step.revealed.workspaceId, step.revealed.leafId);
      }
      return carriedLift;
    },
    [
      emitSet,
      emitSwitch,
      handleFocusedLeafChange,
      handleMaximizedLeafChange,
      maximizeEnabledRef,
      onMoveLeafRef,
      onWorkspaceSwitchRef,
      readFocus,
      readMaximize,
      readMemory,
      rememberFocus,
      requestedState,
    ],
  );

  // A workspace reset waiting in the fit slot. The set it asks for is requested
  // at once, with the focus and the maximize its commit would leave, so a
  // command or a `canRun` after it in the handler reads them; it is reported
  // (as the whole step a command makes) when the slot runs. A reset whose set
  // is no longer the host's by then (it waited out a drag) is asked again.
  const heldWorkspaceReset: TilingHeldWorkspaceReset = React.useMemo(
    (): TilingHeldWorkspaceReset => ({
      hold: (command: TilingCommand, step: TilingWorkspaceStep): TilingLayoutNode | null => {
        const layoutOfNext: TilingLayoutNode | null = activeWorkspace(step.next)?.layout ?? null;
        if (layoutOfNext == null || step.next.activeId !== step.current.activeId) {
          return null;
        }
        const settled: TilingStaleSettle = settleStaleFocusAndMaximize(
          layoutOfNext,
          readFocus() ?? null,
          readMaximize(),
          maximizeEnabledRef.current,
        );
        requestedState.request({
          set: step.next,
          layout: layoutOfNext,
          maximizedLeafId: settled.maximize,
          ...(settled.focus != null ? { focusedLeafId: settled.focus } : {}),
        });
        heldResetRef.current = { command, step };
        return layoutOfNext;
      },
      due: (): TilingLayoutNode | null => {
        const held = heldResetRef.current;
        if (held == null || !isWorkspaceNavigationCommand(held.command)) {
          return null;
        }
        if (held.step.current === readSet()) {
          return activeWorkspace(held.step.next)?.layout ?? null;
        }
        const step: TilingWorkspaceStep | null = routeWorkspaceCommand(
          readWorkspaceCommandState(),
          readFocus() ?? null,
          held.command,
          readMaximize(),
        );
        const layoutOfNext: TilingLayoutNode | null =
          step != null && step.next.activeId === step.current.activeId ? (activeWorkspace(step.next)?.layout ?? null) : null;
        heldResetRef.current = step != null && layoutOfNext != null ? { command: held.command, step } : null;
        return layoutOfNext;
      },
      report: (nextLayout: TilingLayoutNode): void => {
        const held = heldResetRef.current;
        heldResetRef.current = null;
        if (held != null) {
          const { step } = held;
          applyWorkspaceStep(
            { ...step, next: setWorkspaceLayout(step.next, step.next.activeId, nextLayout) },
            "command",
          );
        }
      },
    }),
    [applyWorkspaceStep, maximizeEnabledRef, readFocus, readMaximize, readSet, readWorkspaceCommandState, requestedState],
  );

  // Native workspace-tab settle (claim-before-settle): the inner renderer
  // fires this synchronously on release BEFORE the FSM settles `claimed`, so
  // the moved set lands in the same tick and nothing settles home. Any
  // other external hover is the host's to claim through its own callback.
  // A dragged group moves whole: every member, in order, with its active tab.
  // The drop is a workspace step as a command's is: everything it asks for is
  // requested before its first report, its switch arrives at the switch, and
  // a command later in the same handler builds on it.
  const handleExternalDrop: TilingOnExternalDrop = React.useCallback(
    (
      leafId: string,
      targetId: string,
      point: TilingClientPoint,
      hover: TilingExternalDragHover,
      subject: TilingExternalDropSubject,
    ): boolean => {
      if (hover.kind !== "workspace-tab") {
        // Not a tab: the host's claim (absent host callback → decline, i.e.
        // the same cancel single-layout mode does without one).
        return (
          onExternalDrop != null &&
          onExternalDrop(leafId, targetId, point, hover, subject) !== false
        );
      }
      const current: TilingWorkspaceSet = readSet(); // the tab drop's set
      const moved: TilingWorkspaceSet =
        subject.kind === "group"
          ? moveGroupToWorkspace(
              current,
              subject.groupId,
              hover.workspaceId,
              hover.placement,
            )
          : moveLeafToWorkspace(
              current,
              leafId,
              hover.workspaceId,
              hover.placement,
            );
      if (moved === current) {
        // Unknown destination workspace (or a no-op re-seat): decline the
        // claim so the release settles through the ordinary cancel.
        return false;
      }
      // `followMovedLeaf` lands move + switch in ONE `onWorkspacesChange`, the
      // same edge `move-leaf-to-workspace` takes. A host switching afterwards
      // from `onMoveLeaf` would paint an intermediate set with the leaf seated
      // only in an inactive workspace — under `inactiveWorkspaces: "unmount"`
      // that remounts the pane and drops its local state.
      const next: TilingWorkspaceSet = followMovedLeafRef.current
        ? switchWorkspace(moved, hover.workspaceId)
        : moved;
      const dropMoved: TilingWorkspaceMovedLeaves = {
        leafIds: (subject.kind === "group" ? subject.members : [{ id: leafId }]).map(
          (member: { readonly id: string }): string => member.id,
        ),
        to: hover.workspaceId,
      };
      applyWorkspaceStep(workspaceDropStep(current, next, leafId), "tab-drop", dropMoved);
      return true;
    },
    [applyWorkspaceStep, followMovedLeafRef, onExternalDrop, readSet],
  );

  // Without an inner renderer (an empty workspace) and for a swipe, the
  // wrapper asks the router's workspace half itself, behind the same gate.
  const routeOwnWorkspaceCommand = React.useCallback(
    (command: TilingCommand): TilingWorkspaceStep | null =>
      isWorkspaceNavigationCommand(command) && workspacesEnabledRef.current
        ? routeWorkspaceCommand(readWorkspaceCommandState(), readFocus() ?? null, command, readMaximize())
        : null,
    [readFocus, readMaximize, readWorkspaceCommandState, workspacesEnabledRef],
  );
  const runOwnWorkspaceCommand = React.useCallback(
    (command: TilingCommand, via: TilingWorkspaceCommandDispatchVia): void => {
      const step: TilingWorkspaceStep | null = routeOwnWorkspaceCommand(command);
      if (step != null) {
        applyWorkspaceStep(step, via);
      }
    },
    [applyWorkspaceStep, routeOwnWorkspaceCommand],
  );
  // Without an inner renderer: is there a layout to fit all the same (one this handler gave the empty workspace).
  const hasFitToContentRef = useLatestRef<boolean>(rest.fitToContent != null);
  const canFitOnArrival = React.useCallback(
    (): boolean => hasFitToContentRef.current && activeWorkspace(readSet())?.layout != null,
    [hasFitToContentRef, readSet],
  );

  React.useImperativeHandle(
    ref,
    (): TilingCommandHandle => ({
      dispatch: (command: TilingCommand): void => {
        // After a switch to an empty workspace in this handler the inner
        // renderer still draws the one left: the wrapper's own route answers.
        if (innerHandleRef.current != null && activeWorkspace(readSet())?.layout != null) {
          innerHandleRef.current.dispatch(command);
          return;
        }
        if (command.kind === "fit-to-content") {
          // A command in this handler filled an empty workspace: the inner renderer runs the fit once it is mounted.
          if (canFitOnArrival()) {
            fitSlot.write(queueFitRequest(switchFitWorkspace(fitSlot.read(), readSet().activeId), true));
          }
          return;
        }
        runOwnWorkspaceCommand(command, "command");
      },
      canRun: (command: TilingCommand): boolean =>
        innerHandleRef.current != null && activeWorkspace(readSet())?.layout != null
          ? innerHandleRef.current.canRun(command)
          : command.kind === "fit-to-content"
            ? canFitOnArrival()
            : routeOwnWorkspaceCommand(command) != null,
      subscribe: commandNotice.subscribe,
      version: commandNotice.version,
      // The multi-selection of the workspace on screen; none while it is empty.
      multiSelection: (): TilingMultiSelection =>
        innerHandleRef.current != null && activeWorkspace(readSet())?.layout != null
          ? innerHandleRef.current.multiSelection()
          : EMPTY_MULTI_SELECTION_READ,
    }),
    [canFitOnArrival, commandNotice, fitSlot, readSet, routeOwnWorkspaceCommand, runOwnWorkspaceCommand],
  );

  // The handle's listeners are told here, after the handle above is set and after every other layout effect of the
  // wrapper (the memory writes a `canRun` reads): the inner renderer may remount (an empty workspace has none), so
  // the notice is the wrapper's. The inner renderer asks for what it sees; the wrapper adds the set and its seed
  // (by value, a host may pass new equal objects), the capabilities and the follow switch, and tells once for the
  // commit. It runs in every wrapper commit.
  const seenWorkspaceInputsRef = React.useRef<{
    readonly workspaces: TilingWorkspaceSet;
    readonly workspaceDefaults: TilingWorkspaceSet | undefined;
    readonly workspacesEnabled: boolean;
    readonly followMovedLeaf: boolean;
  } | null>(null);
  React.useLayoutEffect((): void => {
    const seen = seenWorkspaceInputsRef.current;
    seenWorkspaceInputsRef.current = { workspaces, workspaceDefaults, workspacesEnabled, followMovedLeaf };
    if (
      seen == null ||
      !workspaceSetEquals(seen.workspaces, workspaces) ||
      (seen.workspaceDefaults === undefined) !== (workspaceDefaults === undefined) ||
      (seen.workspaceDefaults !== undefined &&
        workspaceDefaults !== undefined &&
        !workspaceSetEquals(seen.workspaceDefaults, workspaceDefaults)) ||
      seen.workspacesEnabled !== workspacesEnabled ||
      seen.followMovedLeaf !== followMovedLeaf
    ) {
      commandNotice.ask(true);
    }
    commandNotice.settle();
  });

  // N1 — swipe navigation. The FSM runs over the wheel / touch ports attached
  // to the (inner or empty-shell) `hpt-root`; a committed swipe dispatches its
  // `cycle-workspace` through the router's workspace half (`"swipe"`) so it
  // shares the keymap / handle path (enable gate, `onWorkspaceSwitch`).
  const wheelSwipe: boolean = swipeInputs.wheel;
  const touchSwipe: boolean = swipeInputs.touch;
  const swipeEnabled: boolean = wheelSwipe || touchSwipe;
  const [swipeHostElement, setSwipeHostElement] = React.useState<HTMLDivElement | null>(null);
  const [dragGestureActive, setDragGestureActive] = React.useState<boolean>(false);
  const activeIndex: number = workspaces.workspaces.findIndex(
    (workspace: TilingWorkspace): boolean => workspace.id === activeId,
  );
  const dispatchSwipeCommand = React.useCallback(
    (command: TilingCommand): void => {
      runOwnWorkspaceCommand(command, "swipe");
    },
    [runOwnWorkspaceCommand],
  );
  const workspaceWheeledAt = React.useRef<number | null>(null);
  const noteWheelSwitch = React.useCallback((): void => {
    workspaceWheeledAt.current = frameLoop.now();
  }, [frameLoop]);
  // The band past an end, the settle gate and the stage's scrub are the
  // swipe-stage wiring's (`swipeStage`).
  useWorkspaceSwipeDriver({
    store: swipeStore,
    element: swipeHostElement,
    wheel: wheelSwipe,
    touch: touchSwipe,
    config: interactionCapabilities.swipe,
    hasPrev: activeIndex > 0,
    hasNext: activeIndex >= 0 && activeIndex < workspaces.workspaces.length - 1,
    dragActive: dragGestureActive,
    dispatch: dispatchSwipeCommand,
    onWheelCommit: noteWheelSwitch,
    settleGate: swipeStage.settleGate,
    activeIndex: Math.max(0, activeIndex),
    count: workspaces.workspaces.length,
    wrap: swipeWrap,
    onFrame: swipeStage.onFrame,
  });
  const swipeRootStyle: React.CSSProperties | undefined = swipeEnabled
    ? {
        overscrollBehaviorX: "contain",
        ...(touchSwipe ? { touchAction: "pan-y pinch-zoom" } : {}),
      }
    : undefined;
  // Only observe the root / drag state when a swipe input is on, so the
  // default (swipe off) mounts with the same render count as before N1.
  const observeSwipeHost: ((element: HTMLDivElement | null) => void) | undefined = swipeEnabled
    ? setSwipeHostElement
    : undefined;
  const observeDragGesture: ((active: boolean) => void) | undefined = swipeEnabled
    ? setDragGestureActive
    : undefined;

  // N3 — spring-loaded tab drop. The pure dwell FSM
  // (`engine/workspace-spring-load.ts`) runs here in refs — no render per
  // event — over the external hover the inner renderer resolves and the drag
  // identity it reports; ONE scheduler timer per dwell fires `TICK`. On
  // `fired` the wrapper runs commit-and-rearm in the module doc's order:
  // capture the pointer + last point, move the leaf and switch the set
  // (`emitSwitch` first, like `applyWorkspaceStep`), emit the
  // three callbacks, remember the leaf as the destination's focused leaf, end
  // the live drag as a claimed commit through the inner channel (which keeps
  // pointer capture and queues the `REARM` for the destination tree), then
  // `RESET`. Off by default: with `springLoad` null nothing below subscribes
  // and the inner renderer receives no bridge.
  const springLoadConfig: TilingSpringLoadConfig | null = workspacesEnabled
    ? interactionCapabilities.workspaces.springLoad
    : null;
  const springLoadEnabled: boolean = springLoadConfig != null;
  const springLoadConfigRef = useLatestRef<TilingSpringLoadConfig | null>(springLoadConfig);
  const springLoadStateRef = React.useRef<TilingSpringLoadState>(TILING_SPRING_LOAD_INITIAL_STATE);
  const springLoadTimerRef = React.useRef<number | null>(null);
  const springLoadChannelRef = React.useRef<TilingSpringLoadChannel | null>(null);
  const dragIdentityRef = React.useRef<TilingDragIdentity>(IDLE_DRAG_IDENTITY);
  const springLoadResolvedHoverRef = React.useRef<TilingExternalDragHover | null>(null);
  const externalDragHoverPropRef = useLatestRef<TilingExternalDragHover | null>(
    rest.externalDragHover ?? null,
  );
  const hostOnExternalDragHoverChangeRef = useLatestRef(rest.onExternalDragHoverChange);
  const clearSpringLoadTimer = React.useCallback((): void => {
    if (springLoadTimerRef.current != null) {
      frameLoop.clearTimer(springLoadTimerRef.current);
      springLoadTimerRef.current = null;
    }
  }, [frameLoop]);
  const runSpringLoadCommitRef = React.useRef<(intent: TilingSpringLoadIntent) => void>(
    (): void => {},
  );
  const sendSpringLoad = React.useCallback(
    (event: TilingSpringLoadEvent): void => {
      const config: TilingSpringLoadConfig | null = springLoadConfigRef.current;
      if (config == null && event.type === "HOVER") {
        // Disabled: no dwell ever starts (DRAG_END / RESET still clear one
        // that was in flight when the capability went off).
        return;
      }
      const before: TilingSpringLoadState = springLoadStateRef.current;
      const next: TilingSpringLoadState = springLoadReducer(
        before,
        event,
        config ?? TILING_SPRING_LOAD_DEFAULTS,
      );
      /** Arms the single TICK timer for the time `state`'s dwell still has to run (clearing any other first). */
      const armTick = (state: TilingSpringLoadState): void => {
        clearSpringLoadTimer();
        const fireAt: number | null = springLoadFireAt(state, config ?? TILING_SPRING_LOAD_DEFAULTS);
        const delay: number = Math.max(0, (fireAt ?? 0) - frameLoop.now());
        springLoadTimerRef.current = frameLoop.setTimer((): void => {
          springLoadTimerRef.current = null;
          // eslint-disable-next-line react-hooks/immutability -- the timer fires after the declaration below has run
          sendSpringLoad({ type: "TICK", ts: frameLoop.now() });
        }, delay);
      };
      if (next === before) {
        // A TICK that finds the dwell not yet over by the clock (a timer may
        // fire a fraction of a millisecond early, and a browser may coarsen
        // its clock) arms the timer again for the rest, so a parked drag
        // still springs without another pointer move.
        if (event.type === "TICK" && before.phase === "dwelling") {
          armTick(before);
        }
        return;
      }
      springLoadStateRef.current = next;
      if (next.phase === "dwelling") {
        // Arm (or re-arm on a restarted dwell) the single TICK timer.
        if (
          before.phase !== "dwelling" ||
          before.since !== next.since ||
          before.workspaceId !== next.workspaceId
        ) {
          armTick(next);
        }
        return;
      }
      clearSpringLoadTimer();
      if (next.phase === "fired") {
        runSpringLoadCommitRef.current(next.intent);
      }
    },
    [clearSpringLoadTimer, frameLoop, springLoadConfigRef],
  );
  const runSpringLoadCommit = (intent: TilingSpringLoadIntent): void => {
    const channel: TilingSpringLoadChannel | null = springLoadChannelRef.current;
    const identity: TilingDragIdentity = dragIdentityRef.current;
    const current: TilingWorkspaceSet = readSet(); // the spring load's set
    const from: string = current.activeId;
    const hover: TilingExternalDragHover | null =
      externalDragHoverPropRef.current ?? springLoadResolvedHoverRef.current;
    if (
      channel == null ||
      identity.phase !== "dragging" ||
      identity.pointerId == null ||
      identity.pointerType == null ||
      identity.sourceLeafId !== intent.leafId ||
      intent.workspaceId === from
    ) {
      sendSpringLoad({ type: "RESET" });
      return;
    }
    // A group drag carries the whole group over (as a release on the tab
    // does), and is re-armed as a group on its new seat.
    const activeLayout: TilingLayoutNode | null = activeWorkspace(current)?.layout ?? null;
    const dragGroup: TilingGroupNode | null =
      identity.subject === "group" && activeLayout != null
        ? findGroupContainingLeaf(activeLayout, intent.leafId)
        : null;
    const moved: TilingWorkspaceSet =
      dragGroup != null
        ? moveGroupToWorkspace(current, dragGroup.id, intent.workspaceId, intent.placement)
        : moveLeafToWorkspace(
            current,
            intent.leafId,
            intent.workspaceId,
            intent.placement,
          );
    if (moved === current) {
      // Unknown destination (or a no-op re-seat): nothing to commit; the
      // release then settles through the ordinary path.
      sendSpringLoad({ type: "RESET" });
      return;
    }
    const next: TilingWorkspaceSet = switchWorkspace(moved, intent.workspaceId);
    // (a) the pointer identity + last processed point, before anything
    // settles; the parked pointer may not move again before the rearm.
    const client: DragMachinePoint = channel.lastClientPoint() ??
      (hover != null ? { x: hover.point.x, y: hover.point.y } : { x: 0, y: 0 });
    // (b) move + switch as a workspace step: requested before it is
    // reported, the arrival made at the switch, and the arrival's maximize
    // lifted with it (the held pane is carried in).
    const springMoved: TilingWorkspaceMovedLeaves = {
      leafIds: (dragGroup != null ? dragGroup.members : [{ id: intent.leafId }]).map(
        (member: { readonly id: string }): string => member.id,
      ),
      to: intent.workspaceId,
    };
    const liftedMaximize: string | null = applyWorkspaceStep(
      workspaceDropStep(current, next, intent.leafId),
      "spring-load",
      springMoved,
      true,
    );
    const request: TilingSpringLoadRearmRequest = {
      pointerId: identity.pointerId,
      pointerType: identity.pointerType,
      leafId: intent.leafId,
      groupId: dragGroup?.id ?? null,
      workspaceId: intent.workspaceId,
      fromWorkspaceId: from,
      client,
      liftedMaximize,
      carriedLeafIds: springMoved.leafIds,
    };
    // (c) end the live drag as the claimed external commit; the inner
    // renderer keeps pointer capture and re-arms once the destination tree
    // renders with the leaf.
    channel.commitAndQueueRearm(request);
    // (d) the dwell is spent; a re-armed drag starts a fresh one over a tab.
    sendSpringLoad({ type: "RESET" });
  };
  // Published by each commit (as `useLatestRef` does; `sendSpringLoad`, declared
  // above, reads the ref).
  React.useInsertionEffect((): void => {
    runSpringLoadCommitRef.current = runSpringLoadCommit;
  });
  /** Feed the current external hover (prop over resolved) as a `HOVER` event. */
  const feedSpringLoadHover = React.useCallback((): void => {
    const identity: TilingDragIdentity = dragIdentityRef.current;
    sendSpringLoad({
      type: "HOVER",
      hover: externalDragHoverPropRef.current ?? springLoadResolvedHoverRef.current,
      leafId: identity.phase === "dragging" ? identity.sourceLeafId : null,
      activeWorkspaceId: readSet().activeId,
      ts: frameLoop.now(),
    });
  }, [externalDragHoverPropRef, frameLoop, readSet, sendSpringLoad]);
  const handleDragIdentityChange = React.useCallback(
    (identity: TilingDragIdentity): void => {
      const previous: TilingDragIdentity = dragIdentityRef.current;
      dragIdentityRef.current = identity;
      if (identity.phase === "dragging") {
        if (previous.phase !== "dragging" || previous.pointerId !== identity.pointerId) {
          // A pickup (or a rearm) under a hover that is already a tab starts
          // the dwell without waiting for the next hover change.
          feedSpringLoadHover();
        }
        return;
      }
      if (previous.phase === "dragging") {
        // Step 5: the drag left `dragging` (release, cancel, watchdog,
        // visibility — or the claimed commit of step 3c, after which the
        // machine is already idle so this is a no-op).
        sendSpringLoad({ type: "DRAG_END" });
      }
    },
    [feedSpringLoadHover, sendSpringLoad],
  );
  const handleExternalDragHoverChange = React.useCallback(
    (hover: TilingExternalDragHover | null): void => {
      springLoadResolvedHoverRef.current = hover;
      feedSpringLoadHover();
      hostOnExternalDragHoverChangeRef.current?.(hover);
    },
    [feedSpringLoadHover, hostOnExternalDragHoverChangeRef],
  );
  const externalDragHoverProp: TilingExternalDragHover | null | undefined = rest.externalDragHover;
  React.useEffect((): void => {
    if (!springLoadEnabled) {
      return;
    }
    feedSpringLoadHover();
  }, [springLoadEnabled, externalDragHoverProp, feedSpringLoadHover]);
  React.useEffect((): (() => void) | void => {
    if (springLoadEnabled) {
      return;
    }
    // Capability went off (or was never on): drop any dwell in flight.
    sendSpringLoad({ type: "RESET" });
    clearSpringLoadTimer();
  }, [springLoadEnabled, sendSpringLoad, clearSpringLoadTimer]);
  React.useEffect((): (() => void) => clearSpringLoadTimer, [clearSpringLoadTimer]);
  const springLoadBridge: TilingSpringLoadBridge | undefined = React.useMemo(
    (): TilingSpringLoadBridge | undefined =>
      springLoadEnabled
        ? { onDragIdentityChange: handleDragIdentityChange, channelRef: springLoadChannelRef }
        : undefined,
    [springLoadEnabled, handleDragIdentityChange],
  );

  if (layout == null) {
    const theme: TilingTheme = themeProp ?? resolveTilingTheme(themeId);
    return (
      <TilingThemeProvider theme={theme}>
        <div
          ref={observeSwipeHost}
          tabIndex={-1}
          style={swipeRootStyle}
          className={cn("hpt-root", theme.root.container, className)}
          data-hpt-workspace-id={activeId}
          data-hpt-workspace-empty=""
        >
          <TilingChromeStyles focusOutline={rest.chromeFocusOutline ?? "suppress"} />
          {active != null ? renderEmptyWorkspace?.(active) : null}
        </div>
        {workspaceTransition != null ? (
          <WorkspaceSwitchSentinel
            activeId={activeId}
            onBeforeSwitch={swipeStage.onBeforeSwitch}
            onAfterSwitch={swipeStage.onAfterSwitch}
          />
        ) : null}
      </TilingThemeProvider>
    );
  }
  return (
    <>
      <TilingSingleLayoutRenderer
        {...rest}
        ref={innerHandleRef}
        className={className}
        themeId={themeId}
        theme={themeProp}
        layout={layout}
        onLayoutChange={handleLayoutChange}
        focusedLeafId={effectiveFocusedLeafId}
        onFocusedLeafChange={handleFocusedLeafChange}
        maximizedLeafId={effectiveMaximizedLeafId}
        onMaximizedLeafChange={handleMaximizedLeafChange}
        onExternalDrop={handleExternalDrop}
        workspaceCommandsEnabled
        readWorkspaceCommandState={readWorkspaceCommandState}
        requestedState={requestedState}
        onWorkspaceStep={applyWorkspaceStep}
        fitSlot={fitSlot}
        heldWorkspaceReset={heldWorkspaceReset}
        commandNotice={commandNotice}
        frameLoop={frameLoop}
        onRootElementChange={observeSwipeHost}
        onDragGestureActiveChange={observeDragGesture}
        workspaceWheeledAt={workspaceWheeledAt}
        rootStyle={swipeRootStyle}
        expectedTileIds={census.activeTileIds}
        workspaceId={activeId}
        tileSeatCounts={census.seatCounts}
        retainedPanes={retainedPanes}
        workspaceTransition={workspaceTransition}
        onExternalDragHoverChange={
          springLoadEnabled ? handleExternalDragHoverChange : rest.onExternalDragHoverChange
        }
        springLoad={springLoadBridge}
        workspaceArrival={workspaceArrival}
        // eslint-disable-next-line react-hooks/refs -- the commit-time record read above, passed on as it is
        staleReported={staleReported}
        onWorkspaceDrawn={handleWorkspaceDrawn}
        liftRecordRef={liftRecordRef}
      />
      {workspaceTransition != null ? (
        <WorkspaceSwitchSentinel
          activeId={activeId}
          onBeforeSwitch={swipeStage.onBeforeSwitch}
          onAfterSwitch={swipeStage.onAfterSwitch}
        />
      ) : null}
    </>
  );
});

function isWorkspaceSetProps(
  props: TilingRendererModeProps & TilingRendererObservabilityProps,
): props is TilingRendererWorkspaceSetProps & TilingRendererObservabilityProps {
  return "workspaces" in props && props.workspaces != null;
}

const TilingRendererModeSwitch = React.forwardRef<
  TilingCommandHandle,
  TilingRendererModeProps & TilingRendererObservabilityProps
>(function TilingRenderer(
  props: TilingRendererModeProps & TilingRendererObservabilityProps,
  ref: React.ForwardedRef<TilingCommandHandle>,
): React.ReactElement {
  if (isWorkspaceSetProps(props)) {
    return <TilingWorkspaceSetRendererComponent {...props} ref={ref} />;
  }
  return <TilingSingleLayoutRenderer {...props} ref={ref} />;
});

/**
 * The controlled tiling renderer — the single component a consumer mounts.
 * Accepts either a controlled `layout` ({@link TilingRendererProps}) or a
 * controlled workspace set ({@link TilingRendererWorkspaceSetProps}); the
 * two are discriminated by the presence of `workspaces`. The public prop
 * surface is the curated, debug-free contract. The underlying component also
 * accepts the devtools-tier `TilingRendererObservabilityProps`; that widened
 * view is exported as `TilingRenderer` from `@n-uf/hypr-tiling/devtools` for
 * the observability panel.
 */
export const TilingRenderer =
  TilingRendererModeSwitch as React.ForwardRefExoticComponent<
    TilingRendererModeProps & React.RefAttributes<TilingCommandHandle>
  >;

/**
 * The observability-instrumented view of {@link TilingRenderer}: the SAME
 * component, typed to also accept {@link TilingRendererObservabilityProps} (the
 * drag/drop observability overlays, hit-zone visualizations, and telemetry
 * feeds). Exported through `@n-uf/hypr-tiling/devtools` for the observability
 * panel; consumers use the clean `.` renderer instead.
 */
export const TilingRendererWithObservability =
  TilingRendererModeSwitch as React.ForwardRefExoticComponent<
    TilingRendererModeProps &
      TilingRendererObservabilityProps &
      React.RefAttributes<TilingCommandHandle>
  >;

export function isLeafNode(node: TilingLayoutNode): node is TilingLeafNode {
  return node.kind === "leaf";
}
