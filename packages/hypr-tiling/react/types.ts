/**
 * The types that name React or the DOM: the tile with its content, the `renderTile` contract, the renderer's props,
 * and the interaction capabilities with their tab label renderers. They live by area in `./types/`; what the engine
 * reads is in `engine/types`.
 */

// A view module takes every type from here: the engine's, and in place of those re-exported below, the React ones.
export * from "../engine/types";

export type {
  TilingGroupMemberView,
  TilingRenderTileGroupContext,
  TilingTile,
} from "./types/tile";
export type {
  ResolvedTilingGroupTabStripOptions,
  ResolvedTilingGroupingCapability,
  ResolvedTilingPaneSwitchingCapability,
  ResolvedTilingPaneTabStripOptions,
  TilingGroupTabStripOptions,
  TilingGroupingCapability,
  TilingPaneSwitchingCapability,
  TilingPaneTabStripOptions,
} from "./types/tab-strips";
export {
  TILING_DASHBOARD_PRESET,
  TILING_INTERACTION_CAPABILITY_DEFAULTS,
  resolveCommandGates,
  resolveInteractionCapabilities,
  type ResolvedTilingInteractionCapabilities,
  type TilingInteractionCapabilities,
} from "./types/capabilities";
export type { TilingRenderTileProps } from "./types/render-tile";
export type { TilingDefaultTileProps } from "./types/default-tile";
export type { TilingChromeFocusOutline, TilingOverlayPortalContainer } from "./types/renderer-chrome";
export type { TilingRendererCommonProps } from "./types/renderer-common";
export type {
  TilingRendererModeProps,
  TilingRendererProps,
  TilingRendererWorkspaceSetProps,
} from "./types/renderer";
