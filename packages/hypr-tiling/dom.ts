/**
 * `@n-uf/hypr-tiling/dom` — framework-free DOM mounting, viewport measurement,
 * content-size observation, and ref-counted style injection.
 *
 * Zero React imports and no `"use client"` directive. Mount a complete tiling
 * layout on plain HTML elements with {@link mountTiling}, or compose your own
 * view over {@link createDomViewPort}, {@link createContentSizes}, and the
 * style helpers ({@link mountStyle}, {@link mountHyprTilingStyles},
 * {@link serverStyleTags}, {@link serverStyleText}).
 *
 * @packageDocumentation
 */

export {
  createContentSizes,
  HYPR_TILING_STYLE_ID,
  HYPR_TILING_STYLES,
  mountHyprTilingStyles,
  mountStyle,
  mountTiling,
  serverStyleTags,
  serverStyleText,
  STYLE_ID_ATTRIBUTE,
  type ContentSizeListener,
  type ContentSizes,
  type ContentSizesOptions,
  type MountStyleOptions,
  type RenderPane,
  type StyleRoot,
  type StyleSheetText,
  type TilingMount,
  type TilingMountOptions,
} from "./dom/index";

export {
  createDomViewPort,
  type DomResizeListener,
  type DomViewPort,
  type DomViewPortOptions,
  type DomViewRect,
  type DomViewSize,
} from "./dom/dom-view-port";

export type { PointerCapturePort } from "./engine/pointer-capture-port";

export type {
  TilingControllerInputs,
  TilingDragView,
  TilingDropView,
  TilingHandle,
  TilingSeat,
  TilingSnapshot,
  TilingSpine,
  TilingViewSize,
} from "./engine/headless/types";

export type { TilingRect } from "./engine/leaf-geometry";
export type { TilingFoldEdge } from "./engine/fold-plan";
export type { TilingSwipeConfig, TilingSwipeModifier } from "./engine/swipe-config";
export type {
  TilingSwipeCues,
  TilingSwipeCuesBetween,
  TilingSwipeCuesEnds,
  TilingSwipeEndLabels,
} from "./engine/swipe-cues";
export type {
  TilingSpringLoadCapability,
  TilingSpringLoadConfig,
} from "./engine/workspace-spring-load";
export type { TilingWorkspaceTransitionMode } from "./engine/workspace-transition";

export type {
  TilingCollapseBodyMode,
  TilingCommand,
  TilingDimension,
  TilingDragMode,
  TilingDragRecoveryCapability,
  TilingDropAction,
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- still exported until a major release removes it
  TilingDropActionSplitContainerInsert,
  TilingDropHitZoneGeometryCapability,
  TilingFitAxes,
  TilingFitToContent,
  TilingFocusDirection,
  TilingFoldConfig,
  TilingFoldMinPanePx,
  TilingFoldsCapability,
  TilingGroupingCapability,
  TilingGroupNode,
  TilingGroupTabStripOptions,
  TilingGroupTabStripTheme,
  TilingHeldLook,
  TilingInteractionCapabilities,
  TilingKeyBinding,
  TilingKeyBindings,
  TilingKeyChord,
  TilingKeyChordModifiers,
  TilingKeymap,
  TilingLayoutConfig,
  TilingLayoutMode,
  TilingLayoutNode,
  TilingLeafNode,
  TilingMasterOrientation,
  TilingMaxBBoxPx,
  TilingMaximizeCapability,
  TilingMinBBoxPx,
  TilingMoveModeState,
  TilingMovePlacement,
  TilingPaneCycleDirection,
  TilingPaneFit,
  TilingPaneShortEvent,
  TilingPaneSizing,
  TilingPaneSizingMode,
  TilingPaneSwitchingCapability,
  TilingPaneTabStripOptions,
  TilingPaneTitleBarControlsCapability,
  TilingResizeCapability,
  TilingResizeFloor,
  TilingSplitAxis,
  TilingSplitNode,
  TilingThemeId,
  TilingTileAccent,
  TilingTileSpec,
  TilingTitleBarSizingMode,
  TilingTouchDragCapability,
  TilingWorkspacePlacement,
  TilingWorkspacesCapability,
  TilingWorkspaceSwitchCapability,
} from "./engine/types";
