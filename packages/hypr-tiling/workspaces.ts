"use client";

/**
 * `@n-uf/hypr-tiling/workspaces` — React workspace chrome, tabs, controller,
 * swipe, and transition components, hooks, and helpers.
 *
 * @packageDocumentation
 */

// ── Headless workspace tab strip ─────────────────────────────────────────────
export {
  TilingWorkspaceTabs,
  useTilingWorkspaceTabs,
  type TilingWorkspacePanelElementProps,
  type TilingWorkspaceTab,
  type TilingWorkspaceTabElementProps,
  type TilingWorkspaceTablistElementProps,
  type TilingWorkspaceTabsProps,
  type UseTilingWorkspaceTabsOptions,
  type UseTilingWorkspaceTabsResult,
} from "./react/workspace-tabs";

// ── Workspace-set controller hook ────────────────────────────────────────────
export {
  useTilingWorkspaceSetController,
  type TilingWorkspaceSetCommitReason,
  type TilingWorkspaceSetController,
  type TilingWorkspaceSetControllerOptions,
} from "./react/use-tiling-workspace-set-controller";

// ── Workspace page & linear view ─────────────────────────────────────────────
export {
  TilingLinearView,
  TilingWorkspacePageStage,
  type TilingLinearViewProps,
  type TilingLinearViewSection,
  type TilingWorkspacePageStageProps,
} from "./react/workspace-page";

// ── Workspace transition stage ───────────────────────────────────────────────
export {
  useWorkspaceTransition,
  WorkspaceTransitionStage,
  type TilingWorkspaceTransitionCard,
  type UseWorkspaceTransitionOptions,
  type UseWorkspaceTransitionResult,
  type WorkspaceTransitionPhase,
  type WorkspaceTransitionSettleKind,
  type WorkspaceTransitionStageProps,
} from "./react/workspace-transition";

// ── Workspace swipe hooks & scope ────────────────────────────────────────────
export {
  TILING_KEEP_SWIPE_ATTRIBUTE,
  TilingWorkspaceSwipeScope,
  useTilingWorkspaceSwipe,
  useWorkspaceSwipe,
  type TilingWorkspaceSwipeFrame,
  type TilingWorkspaceSwipeOptions,
} from "./react/use-workspace-swipe";

// ── Pure tab, swipe, spring-load, and transition helpers & types ─────────────
export {
  clientRectContains,
  resolveWorkspaceTabHover,
  resolveWorkspaceTabKey,
  type TilingClientRect,
  type TilingWorkspaceTabKeyAction,
  type TilingWorkspaceTabTarget,
  type TilingWorkspaceTabsOrientation,
} from "./engine/workspace-tabs";

export {
  clampUnitProgress,
  DEFAULT_WORKSPACE_TRANSITION_CONFIG,
  DEFAULT_WORKSPACE_TRANSITION_DURATION_MS,
  DEFAULT_WORKSPACE_TRANSITION_EASING,
  resolveTransitionMode,
  sampleTransitionEase,
  transitionTransform,
  unitProgressFromSigned,
  type ResolveTransitionModeFlags,
  type TilingWorkspaceTransitionConfig,
  type TilingWorkspaceTransitionDirection,
  type TilingWorkspaceTransitionLayerStyle,
  type TilingWorkspaceTransitionMode,
  type TilingWorkspaceTransitionTransform,
} from "./engine/workspace-transition";

export {
  TILING_SWIPE_DEFAULTS,
  type TilingSwipeConfig,
  type TilingSwipeModifier,
  type TilingWorkspaceSwipePhase,
  type TilingWorkspaceSwipeSnapshot,
  type TilingWorkspaceSwipeTarget,
} from "./engine/swipe-config";

export type {
  ResolvedTilingSwipeCues,
  TilingSwipeCues,
  TilingSwipeCuesBetween,
  TilingSwipeCuesEnds,
  TilingSwipeEndLabels,
  TilingSwipePastEnd,
} from "./engine/swipe-cues";

export {
  TILING_SPRING_LOAD_DEFAULTS,
  type TilingSpringLoadCapability,
  type TilingSpringLoadConfig,
} from "./engine/workspace-spring-load";

export type {
  CreateWorkspaceInput,
  TilingAnyWorkspace,
  TilingDeleteWorkspaceResult,
  TilingRevealTileChanged,
  TilingRevealTileResult,
  TilingSpaceWorkspace,
  TilingWorkspace,
  TilingWorkspaceId,
  TilingWorkspaceSet,
} from "./engine/workspace-set";

export type {
  ResolvedTilingWorkspacesCapability,
  ResolvedTilingWorkspaceSwitchCapability,
  TilingClientPoint,
  TilingCommand,
  TilingDimension,
  TilingDragMode,
  TilingDragRecoveryCapability,
  TilingDropHitZoneGeometryCapability,
  TilingExternalDragHover,
  TilingExternalDragHoverResolver,
  TilingExternalDropHover,
  TilingFocusDirection,
  TilingFoldsCapability,
  TilingGroupNode,
  TilingGroupTabMember,
  TilingGroupTabStripTheme,
  TilingHeldLook,
  TilingInactiveWorkspacesMode,
  TilingKeyBinding,
  TilingKeyBindings,
  TilingKeyChord,
  TilingKeyChordModifiers,
  TilingKeymap,
  TilingLayoutMode,
  TilingLayoutNode,
  TilingLeafNode,
  TilingMasterOrientation,
  TilingMaxBBoxPx,
  TilingMaximizeCapability,
  TilingMinBBoxPx,
  TilingMovePlacement,
  TilingOrphanTilePolicy,
  TilingPaneCycleDirection,
  TilingPaneSizing,
  TilingPaneSizingMode,
  TilingPaneTab,
  TilingPaneTitleBarControlsCapability,
  TilingResizeCapability,
  TilingResizeFloor,
  TilingSplitAxis,
  TilingSplitNode,
  TilingTileAccent,
  TilingTileSpec,
  TilingTitleBarSizingMode,
  TilingTouchDragCapability,
  TilingWorkspacePlacement,
  TilingWorkspacesCapability,
  TilingWorkspaceSwitchCapability,
  TilingWorkspaceSwitchEvent,
  TilingWorkspaceSwitchVia,
  TilingWorkspaceTabDragHover,
} from "./engine/types";

export type {
  TilingGroupingCapability,
  TilingGroupTabStripOptions,
  TilingInteractionCapabilities,
  TilingPaneSwitchingCapability,
  TilingPaneTabStripOptions,
  TilingTile,
} from "./react/types";

export type {
  TilingTheme,
  TilingThemeDividerTokens,
  TilingThemeDragChromeTokens,
  TilingThemeFoldTokens,
  TilingThemeGroupTokens,
  TilingThemeId,
  TilingThemePaneHeaderTokens,
  TilingThemePaneShellTokens,
  TilingThemeRootTokens,
  TilingThemeTopBarTokens,
  TilingThemeWorkspaceTransitionTokens,
} from "./react/theme";
