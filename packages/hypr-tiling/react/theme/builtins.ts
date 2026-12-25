import {
  resolveAccentFocusClass,
  resolveAccentSurfaceClass,
  resolveAccentTabClass,
  resolveAccentTextClass,
  type TilingTheme,
  type TilingThemeId,
} from "./accents";
import { THEME_BASE } from "./root";

export {
  DEAD_CONTROL_DIM,
  resolveControlDisabled,
  resolveDragChrome,
  resolvePaneDropAffordanceClasses,
  resolveWorkspaceTransition,
  type PaneDropAffordanceFlags,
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
} from "./accents";

/**
 * What the built-in themes have in common: every token names a class of the library's style sheet
 * (`styles/hypr-tiling.css`), whose rules read the `--hpt-*` values the root's theme sets. The themes differ only in
 * those values, their drag marks (`resolveDragChrome`'s defaults) included.
 */
const BUILT_IN_TOKENS: Omit<TilingTheme, "id" | "label"> = {
  root: { container: "hpt-root-surface", viewport: "hpt-viewport" },
  paneShell: {
    surface: "hpt-pane",
    bodyText: "hpt-pane-body",
    subtitleText: "hpt-pane-subtitle",
    invalidDropRing: "hpt-pane-invalid",
  },
  paneHeader: {
    base: "hpt-pane-header",
    focused: "hpt-pane-header-focused",
    titleText: "hpt-pane-title",
    controlIdle: "hpt-pane-control",
    controlFocus: "hpt-pane-control-focus",
    controlIdleEnabled: "hpt-pane-control-live",
    controlActive: "hpt-pane-control hpt-pane-control-active",
    controlDisabled: "hpt-pane-control-refused",
    selected: "hpt-pane-header-selected",
    selectedBadge: "hpt-pane-selected-badge",
  },
  divider: {
    base: "hpt-divider",
    visibleInteractive: "hpt-divider-live",
    visibleStatic: "hpt-divider-static",
    hidden: "hpt-divider-hidden",
  },
  topBar: {
    container: "hpt-top-bar",
    titleText: "hpt-top-bar-title",
    pickerGroup: "hpt-top-bar-group",
    controlGroup: "hpt-top-bar-group",
    tabBase: "hpt-tab",
    tabInactive: "hpt-tab-inactive",
    switcherCard: "hpt-switcher-card",
    switcherCardInactive: "hpt-switcher-item",
  },
  resolvePaneAccentSurface: resolveAccentSurfaceClass,
  resolveAccentText: resolveAccentTextClass,
  resolveFocusFrame: resolveAccentFocusClass,
  resolveTabActive: resolveAccentTabClass,
};

function builtInTheme(id: TilingThemeId, label: string): TilingTheme {
  const theme = { id, label, ...BUILT_IN_TOKENS, [THEME_BASE]: id };
  return theme;
}

/**
 * Built-in theme registry, keyed by the closed `TilingThemeId` union. Adding a
 * member to `TilingThemeId` forces a new entry here (the `Record` fails to
 * compile until filled in).
 */
export const TILING_THEME_REGISTRY: Record<TilingThemeId, TilingTheme> = {
  /** NEON-TERMINAL (default library theme): dark translucent surfaces, an accent glow on focus. */
  "neon-terminal": builtInTheme("neon-terminal", "neon terminal"),
  /** CLEAN-FLAT: calm, neutral, flat surfaces with transparent gutters. */
  "clean-flat": builtInTheme("clean-flat", "clean flat"),
  /** MOSAIC: warm graphite matte surfaces with a single gold accent. */
  mosaic: builtInTheme("mosaic", "mosaic"),
};

/** Default library theme id (preserves the prior look at the round-1 checkpoint). */
export const DEFAULT_TILING_THEME_ID: TilingThemeId = "neon-terminal";

/** Ordered, enumerable theme list — the generic capability a theme switcher iterates. */
export const TILING_THEMES: readonly TilingTheme[] = [
  TILING_THEME_REGISTRY["neon-terminal"],
  TILING_THEME_REGISTRY["clean-flat"],
  TILING_THEME_REGISTRY["mosaic"],
];

/** Resolve a theme id (or the default) to its `TilingTheme`. */
export function resolveTilingTheme(
  themeId: TilingThemeId | undefined,
): TilingTheme {
  return TILING_THEME_REGISTRY[themeId ?? DEFAULT_TILING_THEME_ID];
}
