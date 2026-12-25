"use client";

/**
 * `@n-uf/hypr-tiling` — the public API for the dynamic tiling renderer.
 *
 * This is the ONE entry point a consumer imports. It is a small, hand-authored
 * facade: an explicit, curated keep-list of the renderer, its theming API, the
 * configuration/interaction presets, a handful of consumer-grade helpers, and
 * the type surface reachable through their signatures. Everything below the
 * renderer — the layout reducers, the drag/FLIP state machine, geometry math,
 * keymap resolution — is engine-grade and lives behind the separate
 * `@n-uf/hypr-tiling/engine` escape hatch (`@beta`, no stability guarantees).
 * The developer/observability panel lives behind `@n-uf/hypr-tiling/devtools`.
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
export {
  DEFAULT_TILE_ACCENT,
  TILING_TILE_ACCENTS,
  TILING_TILE_ACCENT_SWATCHES,
  TILING_ACCENT_HUES,
  type TilingAccentHue,
} from "./engine/accent-hues";
export {
  DEFAULT_TILING_THEME_ID,
  TILING_THEMES,
  TILING_THEME_REGISTRY,
  TilingThemeProvider,
  resolveDragChrome,
  resolveTilingTheme,
  resolveWorkspaceTransition,
  useTilingTheme,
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
// Also exported on `./engine` (server-safe alias, same symbols) — covered by
// the `.` stability contract whichever entry imports them.
export {
  TILING_DEFAULT_WORKSPACE_PLACEMENT,
  TILING_MAIN_WORKSPACE_ID,
  TILING_MAIN_WORKSPACE_NAME,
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
// H5 — tile-keyed set ops, region placement, revealTile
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
// H7 — workspace set controller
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
export {
  layoutsEquivalent,
  type TilingLayoutEquivalenceOptions,
} from "./engine/layout-equivalence";
// The workspace-set sibling: load, repair and save a whole set.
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

// H8 — workspace commands, gate, keymap fragment
export { isWorkspaceNavigationCommand } from "./engine/commands";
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

// N2 — workspace transition stage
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
export {
  TilingLinearView,
  TilingWorkspacePageStage,
  type TilingLinearViewProps,
  type TilingLinearViewSection,
  type TilingWorkspacePageStageProps,
} from "./react/workspace-page";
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
// H6 — pool-aware set renderer
// Set mode takes the WHOLE tile pool in `tiles`; the wrapper seats / reports
// tiles no workspace shows (`orphanTiles`), keeps inactive workspaces' panes
// mounted on request (`inactiveWorkspaces`), and stamps `workspaceId` /
// `seatCount` on every `renderTile` call.
export type {
  TilingInactiveWorkspacesMode,
  TilingOrphanTilePolicy,
} from "./engine/types";

// N3 — spring-loaded tab drop
// Consumer-facing config surface of the dwell FSM behind
// `interaction.workspaces.springLoad` (the reducer, its state / event /
// intent types and the drag `REARM` edge live on `./engine`; the set-mode
// renderer runs the FSM and the commit → rearm itself).
export {
  TILING_SPRING_LOAD_DEFAULTS,
  type TilingSpringLoadCapability,
  type TilingSpringLoadConfig,
} from "./engine/workspace-spring-load";
