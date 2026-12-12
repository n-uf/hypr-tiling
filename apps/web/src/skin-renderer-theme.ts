import type { TilingTheme } from "@n-uf/hypr-tiling";
import { CANVAS_THEME } from "./canvas-theme";
import { EDITORIAL_THEME } from "./editorial-theme";
import type { HomeSkin } from "./page";

/** The library theme each skin's renderer and Read page draw with; none where the bundled one does (`RENDERER_THEME_ID`). */
export const SKIN_RENDERER_THEME: Record<HomeSkin, TilingTheme | undefined> = {
  mosaic: undefined,
  editorial: EDITORIAL_THEME,
  canvas: CANVAS_THEME,
};
