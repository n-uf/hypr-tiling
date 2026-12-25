import * as React from "react";
import {
  resolveDragChrome,
  resolveTilingTheme,
  type TilingTheme,
  type TilingThemeDragChromeTokens,
} from "../../../theme";
import type { RendererInputs } from "./renderer-props";

/** The active theme and its drag chrome. */
export interface RendererTheme {
  readonly theme: TilingTheme;
  readonly dragChrome: TilingThemeDragChromeTokens;
}

export function useRendererTheme(stage: RendererInputs): RendererTheme {
  const {
    props: { themeId, theme: themeProp },
  } = stage;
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
  return { theme, dragChrome };
}
