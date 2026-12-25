import type { TilingFitToContent, TilingTileSizingSource } from "../types";

export type { TilingFitAxes, TilingFitToContent } from "../types";

/** The same type as {@link TilingFitToContent}, which has `axes` itself. */
export type TilingFitToContentWithAxes = TilingFitToContent;

/**
 * Optional live inputs shared by {@link fitLayoutToContent} and
 * {@link measureLayoutLeastExtent}.
 */
export interface TilingFitLayoutOptions {
  /** Optional live per-tile sizing source (`minBBoxPx` / `maxBBoxPx`) matching the renderer's `tiles`. */
  readonly tiles?: TilingTileSizingSource;
}
