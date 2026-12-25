/**
 * Built-in `@layer base` CSS custom-property theme and chrome stylesheet loader.
 *
 * Wraps the standalone `styles/hypr-tiling.css` sheet (its text in three parts, `./theme-css/*`) in a `StyleSheetText`
 * backed by `./style-injector` so hosts can inject it once per `Document` or `ShadowRoot` with
 * ref-counted lifecycle (`mountHyprTilingStyles`) or emit it during SSR via
 * `serverStyleText([HYPR_TILING_STYLES])` / `serverStyleTags([HYPR_TILING_STYLES])`.
 * Plain DOM only: zero React, zero Node built-ins.
 */

import { mountStyle, type MountStyleOptions, type StyleSheetText } from "./style-injector";
import { HYPR_TILING_CHROME_CSS } from "./theme-css/chrome";
import { HYPR_TILING_PRIMITIVES_CSS } from "./theme-css/primitives";
import { HYPR_TILING_TOKENS_CSS } from "./theme-css/tokens";

/** Sheet id stamped onto the `<style data-hpt-style-id="...">` element. */
export const HYPR_TILING_STYLE_ID: string = "hypr-tiling";

/** Structured stylesheet descriptor matching `styles/hypr-tiling.css` byte-for-byte. */
export const HYPR_TILING_STYLES: StyleSheetText = {
  id: HYPR_TILING_STYLE_ID,
  css: HYPR_TILING_TOKENS_CSS + HYPR_TILING_PRIMITIVES_CSS + HYPR_TILING_CHROME_CSS,
};

/**
 * Mounts the built-in `@layer base` chrome and theme stylesheet into a `Document` or `ShadowRoot`
 * using ref-counted injection. Returns an idempotent release function.
 */
export function mountHyprTilingStyles(options?: MountStyleOptions): () => void {
  return mountStyle(HYPR_TILING_STYLES, options);
}
