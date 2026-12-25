/**
 * `@n-uf/hypr-tiling/themes` — built-in theme definitions, accent palette, and
 * pure theme resolvers.
 *
 * Pure data and pure functions with zero React runtime dependency and no
 * `"use client"` directive. Safe to import from server code, build scripts, or
 * custom theme builders.
 *
 * @packageDocumentation
 */

export {
  accentHue,
  DEFAULT_TILE_ACCENT,
  TILING_ACCENT_HUES,
  TILING_TILE_ACCENTS,
  TILING_TILE_ACCENT_SWATCHES,
  type TilingAccentHue,
} from "./engine/accent-hues";

export { TILING_PANE_TAB_STRIP_THEME_DEFAULTS } from "./engine/interaction-capabilities";

export {
  DEFAULT_TILING_THEME_ID,
  resolveDragChrome,
  resolveTilingTheme,
  resolveWorkspaceTransition,
  TILING_THEME_REGISTRY,
  TILING_THEMES,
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
} from "./react/theme/builtins";

export type {
  ResolvedTilingGroupTabStripTheme,
  TilingGroupTabStripTheme,
  TilingTileAccent,
  TilingTileAccentSwatch,
} from "./engine/types";
