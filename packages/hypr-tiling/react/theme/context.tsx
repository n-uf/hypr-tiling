"use client";

import * as React from "react";

import {
  DEFAULT_TILING_THEME_ID,
  TILING_THEME_REGISTRY,
  type TilingTheme,
  type TilingThemeId,
} from "./builtins";

export {
  DEAD_CONTROL_DIM,
  DEFAULT_TILING_THEME_ID,
  TILING_THEMES,
  TILING_THEME_REGISTRY,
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
} from "./builtins";

/**
 * What the library's own labels add to a built-in pane surface (a fold's spines, the swipe's workspace card): a text
 * colour, the same as that theme's body text. The built-in surfaces are dark and name no text colour, so a label would
 * otherwise take the page's, dark on dark on a light page. `clean-flat`'s surface lets most of the page through: it is
 * also painted solid, or the light text would be on a light page.
 *
 * Keyed by the surface and not put in the themes' `fold.spine`, because hosts make a theme by spreading a built-in one:
 * one that brings its own surface keeps it on its spines, where a spread `fold.spine` would replace it.
 */
const BUILT_IN_SURFACE_INK: ReadonlyMap<string, string> = new Map([
  [TILING_THEME_REGISTRY["neon-terminal"].paneShell.surface, "text-slate-200"],
  [TILING_THEME_REGISTRY["clean-flat"].paneShell.surface, "bg-slate-900 text-slate-300"],
  [TILING_THEME_REGISTRY.mosaic.paneShell.surface, "text-stone-300"],
]);

/** The classes a library label adds to the theme's pane surface: none when the theme brings a surface of its own. */
export function resolveSurfaceInk(theme: TilingTheme): string | undefined {
  return BUILT_IN_SURFACE_INK.get(theme.paneShell.surface);
}

/** Resolve a theme id (or the default) to its `TilingTheme`. */
export function resolveTilingTheme(
  themeId: TilingThemeId | undefined,
): TilingTheme {
  return TILING_THEME_REGISTRY[themeId ?? DEFAULT_TILING_THEME_ID];
}

const TilingThemeContext: React.Context<TilingTheme> =
  React.createContext<TilingTheme>(
    TILING_THEME_REGISTRY[DEFAULT_TILING_THEME_ID],
  );

/** Provides the active theme to every renderer subcomponent. */
export function TilingThemeProvider({
  theme,
  children,
}: {
  theme: TilingTheme;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <TilingThemeContext.Provider value={theme}>
      {children}
    </TilingThemeContext.Provider>
  );
}

/** Reads the active theme from context (defaults to the library default). */
export function useTilingTheme(): TilingTheme {
  return React.useContext(TilingThemeContext);
}
