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
