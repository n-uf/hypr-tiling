"use client";

/**
 * `@n-uf/hypr-tiling` — the public React entry point for the dynamic tiling
 * renderer.
 *
 * Imports `TilingRenderer`, pane helper primitives, theme context, and
 * curated consumer types. Focused subpath entries also ship alongside `.`:
 * - `@n-uf/hypr-tiling/engine` — pure, React-free layout, workspace-set,
 *   extensible spaces, and headless controller APIs;
 * - `@n-uf/hypr-tiling/dom` — framework-free DOM mounting (`mountTiling`),
 *   viewport, content-size observation, and style injection;
 * - `@n-uf/hypr-tiling/workspaces` — React workspace tabs, controller hook,
 *   swipe, linear view, and transition components;
 * - `@n-uf/hypr-tiling/themes` — built-in theme definitions, accent palette,
 *   and pure theme resolvers;
 * - `@n-uf/hypr-tiling/devtools` — developer observability panel;
 * - `@n-uf/hypr-tiling/styles.css` — built-in CSS stylesheet.
 *
 * @packageDocumentation
 */

// ── Renderer ────────────────────────────────────────────────────────────────
export { TilingRenderer } from "./react/tiling-renderer";

// ── Custom-pane helper primitives (optional; layered over `renderTile`) ───────
// Unstyled conveniences that encode the pane wiring rules a custom `renderTile`
// can otherwise get wrong (data-leaf-id root, drag handle + touch-action, action
// buttons that stop propagation, titlebar middle-slot wrapper, body render-mode
// gate). Use them for the easy path; the raw `renderTile` args stay the full
// escape hatch.
export {
  TilingPaneRoot,
  TilingDragHandle,
  TilingPaneAction,
  TilingPaneTitleBarContent,
  TilingPaneBody,
  type TilingPaneRootProps,
  type TilingDragHandleProps,
  type TilingPaneActionProps,
  type TilingPaneTitleBarContentProps,
  type TilingPaneBodyProps,
} from "./react/tiling-pane-primitives";

// ── Configuration & drag-animation tuning defaults ───────────────────────────
// Reference values for the corresponding `TilingRendererProps` knobs
// (`survivorReflowSpeedPercent`).
export {
  DEFAULT_DRAG_ANIMATION_SPEED_PERCENT,
  DRAG_ANIMATION_SPEED_MAX_PERCENT,
  DRAG_ANIMATION_SPEED_MIN_PERCENT,
  DEFAULT_TILING_LAYOUT_CONFIG,
} from "./react/tiling-renderer";
export { TILING_DEFAULT_COLLAPSED_EXTENT_PX, TILING_DEFAULT_FOLD_SPINE_PX } from "./engine/types";

// ── Theming ──────────────────────────────────────────────────────────────────
export { TilingThemeProvider, useTilingTheme } from "./react/theme";
/** @deprecated Import accent palette exports from `@n-uf/hypr-tiling/themes` instead. */
export {
  DEFAULT_TILE_ACCENT,
  TILING_TILE_ACCENTS,
  TILING_TILE_ACCENT_SWATCHES,
  TILING_ACCENT_HUES,
  type TilingAccentHue,
} from "./engine/accent-hues";
/** @deprecated Import built-in themes and pure theme resolvers from `@n-uf/hypr-tiling/themes` instead. */
export {
  DEFAULT_TILING_THEME_ID,
  TILING_THEMES,
  TILING_THEME_REGISTRY,
  resolveDragChrome,
  resolveTilingTheme,
  resolveWorkspaceTransition,
  type TilingTheme,
  type TilingThemeDividerTokens,
  type TilingThemeDragChromeTokens,
  type TilingThemeFoldTokens,
  type TilingThemeGroupTokens,
  type TilingThemeId,
  type TilingThemePaneHeaderTokens,
  type TilingThemePaneShellTokens,
  type TilingThemeRootTokens,
  type TilingThemeTopBarTokens,
  type TilingThemeWorkspaceTransitionTokens,
} from "./react/theme";

// ── Interaction capabilities ─────────────────────────────────────────────────
/** @deprecated Import `TILING_PANE_TAB_STRIP_THEME_DEFAULTS` from `@n-uf/hypr-tiling/themes` instead. */
export { TILING_PANE_TAB_STRIP_THEME_DEFAULTS } from "./engine/interaction-capabilities";
export {
  TILING_DASHBOARD_PRESET,
  TILING_INTERACTION_CAPABILITY_DEFAULTS,
  resolveInteractionCapabilities,
} from "./react/types";

// ── Consumer-grade helpers ───────────────────────────────────────────────────
// Small pure helpers an app needs to drive layout-aware UI on top of the
// renderer (a host's command bar or shortcut chips, pane counters,
// directional focus, multi-select).
export { isCommandEnabled, type TilingCommandGates } from "./engine/commands";
export { resolveCommandGates, type TilingRendererMode } from "./react/types";
export { readNumberedPaneIds, resolveJumpedPaneId } from "./engine/pane-switching";
export {
  isMultiSelectModifierActive,
  type MultiSelectModifierState,
} from "./engine/multi-selection";
export { queryTilingLayout, type TilingLayoutQuery } from "./engine/state";
/** @deprecated Import `fitLayoutToContent` and `measureLayoutLeastExtent` from `@n-uf/hypr-tiling/engine` instead. */
export {
  fitLayoutToContent,
  measureLayoutLeastExtent,
  type TilingFitLayoutOptions,
} from "./engine/fit-layout";
export type { TilingFitAxes, TilingFitToContent } from "./engine/types";

// ── Workspace set ────────────────────────────────────────────────────────────
// Several layout trees over one tile pool, one active (`TilingWorkspaceSet`).
// Pure ops a host drives from its own chrome (tabs, menus, chat tools) and
// feeds back through `TilingRendererProps.workspaces` / `onWorkspacesChange`.
// Canonical home for the pure set ops is `@n-uf/hypr-tiling/engine`; React
// workspace chrome and hooks live on `@n-uf/hypr-tiling/workspaces`.
/** @deprecated Import pure workspace-set operations from `@n-uf/hypr-tiling/engine` instead. */
export {
  TILING_DEFAULT_WORKSPACE_PLACEMENT,
  TILING_MAIN_WORKSPACE_ID,
  TILING_MAIN_WORKSPACE_NAME,
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- kept until the next breaking release
  TILING_WORKSPACES_MAX,
  TILING_WORKSPACE_NAME_MAX_CHARS,
  activeWorkspace,
  createWorkspace,
  cycleWorkspace,
  deleteWorkspace,
  findWorkspaceById,
  hideFromWorkspace,
  moveGroupToWorkspace,
  moveLeafToWorkspace,
  normalizeWorkspaceName,
  parseWorkspaceSet,
  queryWorkspaceSet,
  renameWorkspace,
  repairWorkspaceSet,
  resetWorkspaceLayout,
  resetWorkspaceSet,
  setWorkspaceLayout,
  showInWorkspace,
  switchWorkspace,
  workspaceSetEquals,
  workspaceSetIssues,
  workspaceSetOfLayout,
  type CreateWorkspaceInput,
  type RepairWorkspaceSetOptions,
  type TilingDeleteWorkspaceResult,
  type TilingWorkspace,
  type TilingWorkspaceId,
  type TilingWorkspaceSet,
  type TilingWorkspaceSetIssue,
  type TilingWorkspaceSetIssueKind,
  type TilingWorkspaceSetGeometry,
  type TilingWorkspaceSetQuery,
  type TilingWorkspaceSetRepairDetail,
  type TilingWorkspaceSetRepairReason,
  type TilingWorkspaceSetRepairResult,
  type WorkspaceSetIntegrityOptions,
} from "./engine/workspace-set";
/** @deprecated Import tile-keyed workspace-set operations from `@n-uf/hypr-tiling/engine` instead. */
export {
  hideTileFromWorkspace,
  moveTileToWorkspace,
  removeTile,
  revealTile,
  showTileInWorkspace,
  type MoveTileToWorkspaceOptions,
  type TilingHideTileResult,
  type TilingRevealTileChanged,
  type TilingRevealTileResult,
} from "./engine/workspace-set";
/** @deprecated Import workspace tab helpers from `@n-uf/hypr-tiling/workspaces` or `@n-uf/hypr-tiling/engine` instead. */
export {
  clientRectContains,
  resolveWorkspaceTabHover,
  resolveWorkspaceTabKey,
  type TilingClientRect,
  type TilingWorkspaceTabKeyAction,
  type TilingWorkspaceTabTarget,
  type TilingWorkspaceTabsOrientation,
} from "./engine/workspace-tabs";
// Headless workspace tab strip: `tablist` / `tab` semantics, roving focus,
// keyboard model, rename / close affordances, native drop-target wiring.
/** @deprecated Import `TilingWorkspaceTabs` and `useTilingWorkspaceTabs` from `@n-uf/hypr-tiling/workspaces` instead. */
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
/** @deprecated Import pure workspace-set controller helpers from `@n-uf/hypr-tiling/engine` instead. */
export {
  adoptIncomingWorkspaceTrees,
  classifyIncomingWorkspaceSet,
  diffWorkspaceTreeLayouts,
  foldPendingTrees,
  viewedWorkspaceSet,
  workspaceSetLayoutMap,
  workspaceSetsAlign,
  type AdoptIncomingWorkspaceTreesInput,
  type AdoptIncomingWorkspaceTreesResult,
  type IncomingWorkspaceSetKind,
  type TilingWorkspaceTreeDiff,
  type TilingWorkspaceTreeMap,
} from "./engine/workspace-set-controller";
/** @deprecated Import `useTilingWorkspaceSetController` from `@n-uf/hypr-tiling/workspaces` instead. */
export {
  useTilingWorkspaceSetController,
  type TilingWorkspaceSetCommitReason,
  type TilingWorkspaceSetController,
  type TilingWorkspaceSetControllerOptions,
} from "./react/use-tiling-workspace-set-controller";

// ── Persisted-layout adapter ─────────────────────────────────────────────────
// Optional glue that persists ONLY the layout tree (localStorage by default)
// and delegates every heal to the engine's first-class `assertLayoutIntegrity`
// / `repairLayout`. Repair stays an engine trait; this is thin persistence.
/** @deprecated Import `createPersistedTilingLayout` from `@n-uf/hypr-tiling/engine` instead. */
export {
  createPersistedTilingLayout,
  type CreatePersistedTilingLayoutOptions,
  type PersistedTilingLayout,
  type PersistedTilingLayoutErrorOperation,
  type PersistedTilingLayoutLoad,
  type PersistedTilingLayoutOmitDefaultOptions,
  type PersistedTilingLayoutStatus,
  type TilingLayoutContainerSize,
  type TilingLayoutHealMode,
  type TilingLayoutStorage,
} from "./engine/persisted-layout";
/** @deprecated Import `layoutsEquivalent` from `@n-uf/hypr-tiling/engine` instead. */
export {
  layoutsEquivalent,
  type TilingLayoutEquivalenceOptions,
} from "./engine/layout-equivalence";
// The workspace-set sibling: load, repair and save a whole set.
/** @deprecated Import `createPersistedTilingWorkspaceSet` from `@n-uf/hypr-tiling/engine` instead. */
export {
  createPersistedTilingWorkspaceSet,
  type CreatePersistedTilingWorkspaceSetOptions,
  type PersistedTilingWorkspaceSet,
  type PersistedTilingWorkspaceSetGeometry,
  type PersistedTilingWorkspaceSetLoad,
  type PersistedTilingWorkspaceSetStatus,
} from "./engine/persisted-workspace-set";

// ── Public type surface ──────────────────────────────────────────────────────
// The transitive type closure of the runtime symbols above (renderer props/ref,
// theming, capabilities, layout query, command/modifier helpers). API Extractor
// enforces completeness: `ae-forgotten-export=error` fails the build if any type
// reachable through a public signature is missing here.
export type {
  // Layout tree
  TilingCollapseBodyMode,
  TilingFoldConfig,
  TilingFoldMinPanePx,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingMaxBBoxPx,
  TilingMinBBoxPx,
  TilingResizeFloor,
  TilingSplitNode,
  TilingGroupNode,
  TilingPaneSizing,
  TilingPaneSizingMode,
  TilingSplitAxis,
  TilingDimension,
  TilingLayoutMode,
  TilingMasterOrientation,
  TilingTitleBarSizingMode,
  TilingMovePlacement,
  TilingFocusDirection,
  TilingPaneCycleDirection,
  TilingWorkspacePlacement,
  // Tiles & accents
  TilingTile,
  TilingTileSpec,
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- kept until the next breaking release
  TilingTileMinBBoxSource,
  TilingTileSizingSource,
  TilingTileAccent,
  TilingTileAccentSwatch,
  // Interaction capabilities (input + resolved)
  TilingInteractionCapabilities,
  TilingDragMode,
  TilingDragRecoveryCapability,
  TilingDropHitZoneGeometryCapability,
  TilingGroupingCapability,
  TilingGroupTabMember,
  TilingGroupTabStripOptions,
  TilingGroupTabStripTheme,
  ResolvedTilingGroupTabStripOptions,
  ResolvedTilingGroupTabStripTheme,
  TilingPaneTab,
  TilingPaneTabStripOptions,
  ResolvedTilingPaneTabStripOptions,
  TilingKeyBindings,
  TilingKeyBinding,
  TilingKeyChord,
  TilingKeyChordModifiers,
  TilingKeymap,
  TilingMaximizeCapability,
  TilingPaneSwitchingCapability,
  TilingPaneTitleBarControlsCapability,
  TilingResizeCapability,
  TilingTouchDragCapability,
  ResolvedTilingInteractionCapabilities,
  ResolvedTilingDragRecoveryCapability,
  ResolvedTilingDropHitZoneGeometryCapability,
  ResolvedTilingGroupingCapability,
  ResolvedTilingKeyBindings,
  ResolvedTilingKeymap,
  ResolvedTilingKeyChord,
  ResolvedTilingKeyChordModifiers,
  ResolvedTilingMaximizeCapability,
  ResolvedTilingPaneSwitchingCapability,
  ResolvedTilingPaneTitleBarControlsCapability,
  ResolvedTilingTouchDragCapability,
  // Commands
  TilingCommand,
  TilingCommandHandle,
  // Multi-selection
  MultiSelectionAction,
  TilingMultiSelection,
  TilingMultiSelectionEntry,
  // Renderer props / render-tile contract
  TilingRendererProps,
  TilingRendererCommonProps,
  TilingRendererWorkspaceSetProps,
  TilingRendererModeProps,
  TilingDragPreview,
  TilingHeldLook,
  TilingClientPoint,
  TilingExternalDragHover,
  TilingExternalDropHover,
  TilingWorkspaceTabDragHover,
  TilingOnExternalDrop,
  TilingExternalDropSubject,
  TilingExternalDragHoverResolver,
  TilingPaneCollapsedChangeEvent,
  TilingPaneShortEvent,
  TilingPaneFit,
  TilingChromeFocusOutline,
  TilingOverlayPortalContainer,
  TilingPaneIdentityMode,
  TilingRenderTileProps,
  TilingGroupMemberView,
  TilingRenderTileGroupContext,
  TilingPaneBodyRenderMode,
  // Drop zones / previews
  TilingLeafDropZone,
  TilingLeafDropPreview,
  TilingLeafPreviewMode,
  TilingLeafPreviewRole,
  TilingDropAction,
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- still exported until a major release removes it
  TilingDropActionSplitContainerInsert,
} from "./react/types";

// The default words for a pane that comes up short (where `paneShortLabel` is omitted).
export { defaultPaneShortLabel } from "./engine/pane-short";

/** @deprecated Import workspace command helpers from `@n-uf/hypr-tiling/engine` instead. */
export { isWorkspaceNavigationCommand } from "./engine/commands";
/** @deprecated Import `WORKSPACE_KEY_BINDINGS` from `@n-uf/hypr-tiling/engine` instead. */
export { WORKSPACE_KEY_BINDINGS } from "./engine/keybindings";
export type {
  ResolvedTilingFoldsCapability,
  ResolvedTilingWorkspacesCapability,
  TilingControlledChangeReason,
  TilingFoldsCapability,
  TilingWorkspacesCapability,
  TilingWorkspaceSwitchEvent,
  TilingWorkspaceSwitchVia,
} from "./engine/types";

/** @deprecated Import workspace transition helpers from `@n-uf/hypr-tiling/workspaces` or `@n-uf/hypr-tiling/engine` instead. */
export {
  DEFAULT_WORKSPACE_TRANSITION_CONFIG,
  DEFAULT_WORKSPACE_TRANSITION_DURATION_MS,
  DEFAULT_WORKSPACE_TRANSITION_EASING,
  clampUnitProgress,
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
/** @deprecated Import `WorkspaceTransitionStage` and `useWorkspaceTransition` from `@n-uf/hypr-tiling/workspaces` instead. */
export {
  WorkspaceTransitionStage,
  useWorkspaceTransition,
  type TilingWorkspaceTransitionCard,
  type UseWorkspaceTransitionOptions,
  type UseWorkspaceTransitionResult,
  type WorkspaceTransitionPhase,
  type WorkspaceTransitionSettleKind,
  type WorkspaceTransitionStageProps,
} from "./react/workspace-transition";
// Swiping: between workspaces (the set-mode renderer, or any element) and to
// open a folded pane, on one config.
/** @deprecated Import workspace swipe hooks and `TilingWorkspaceSwipeScope` from `@n-uf/hypr-tiling/workspaces` instead. */
export {
  TILING_KEEP_SWIPE_ATTRIBUTE,
  TilingWorkspaceSwipeScope,
  useTilingWorkspaceSwipe,
  useWorkspaceSwipe,
  type TilingWorkspaceSwipeFrame,
  type TilingWorkspaceSwipeOptions,
} from "./react/use-workspace-swipe";
// A page of the host's own that swipes between workspaces as the renderer does,
// and the active workspace's panes as one such page.
/** @deprecated Import `TilingLinearView` and `TilingWorkspacePageStage` from `@n-uf/hypr-tiling/workspaces` instead. */
export {
  TilingLinearView,
  TilingWorkspacePageStage,
  type TilingLinearViewProps,
  type TilingLinearViewSection,
  type TilingWorkspacePageStageProps,
} from "./react/workspace-page";
/** @deprecated Import `TILING_SWIPE_DEFAULTS` from `@n-uf/hypr-tiling/workspaces` or `@n-uf/hypr-tiling/engine` instead. */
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
export { heldLookForPreview } from "./engine/held-look";
// The CSS custom properties a host sets, typed (the README's "Styling contract").
export type { TilingStyleVariableValues } from "./engine/style-variables";
export { tilingStyleVariables } from "./react/style-variables";
export type {
  ResolvedTilingWorkspaceSwitchCapability,
  TilingWorkspaceSwitchCapability,
} from "./engine/types";
// Pool-aware workspace-set renderer
// Set mode takes the WHOLE tile pool in `tiles`; the wrapper seats / reports
// tiles no workspace shows (`orphanTiles`), keeps inactive workspaces' panes
// mounted on request (`inactiveWorkspaces`), and stamps `workspaceId` /
// `seatCount` on every `renderTile` call.
export type {
  TilingInactiveWorkspacesMode,
  TilingOrphanTilePolicy,
} from "./engine/types";

/** @deprecated Import `TILING_SPRING_LOAD_DEFAULTS` from `@n-uf/hypr-tiling/workspaces` or `@n-uf/hypr-tiling/engine` instead. */
export {
  TILING_SPRING_LOAD_DEFAULTS,
  type TilingSpringLoadCapability,
  type TilingSpringLoadConfig,
} from "./engine/workspace-spring-load";
export type {
  TilingAnyWorkspace,
  TilingSpaceWorkspace,
} from "./engine/workspace-set";
