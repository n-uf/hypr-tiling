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

// ── Interaction capabilities ─────────────────────────────────────────────────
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
export type { TilingFitAxes, TilingFitToContent } from "./engine/types";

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
} from "./react/types";

// The default words for a pane that comes up short (where `paneShortLabel` is omitted).
export { defaultPaneShortLabel } from "./engine/pane-short";

export type {
  ResolvedTilingFoldsCapability,
  ResolvedTilingWorkspacesCapability,
  TilingControlledChangeReason,
  TilingFoldsCapability,
  TilingWorkspacesCapability,
  TilingWorkspaceSwitchEvent,
  TilingWorkspaceSwitchVia,
} from "./engine/types";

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

export type {
  TilingAnyWorkspace,
  TilingSpaceWorkspace,
  TilingWorkspace,
  TilingWorkspaceId,
  TilingWorkspaceSet,
  TilingWorkspaceSetIssue,
  TilingWorkspaceSetIssueKind,
} from "./engine/workspace-set";
export type {
  TilingSwipeConfig,
  TilingSwipeModifier,
} from "./engine/swipe-config";
export type {
  TilingSpringLoadCapability,
  TilingSpringLoadConfig,
} from "./engine/workspace-spring-load";
export type { TilingWorkspaceTransitionMode } from "./engine/workspace-transition";
