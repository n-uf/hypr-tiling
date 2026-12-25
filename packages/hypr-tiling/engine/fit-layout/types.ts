import type { TilingDimension, TilingTileSizingSource } from "../types";

/**
 * Which split axes a fit-to-content pass may write ratios for (default `"both"`).
 * `"vertical"` writes only vertical splits (leaving horizontal splits untouched);
 * `"horizontal"` writes only horizontal splits (leaving vertical splits untouched).
 */
export type TilingFitAxes = "both" | "vertical" | "horizontal";

/**
 * What each pane asks for when computing start ratios for a layout tree.
 * Read only while a fit runs.
 */
export interface TilingFitToContent {
  /** A tile's natural size in CSS px, title bar and borders included (same box as its least size). `0` asks for nothing. */
  readonly natural: (tileId: string) => { readonly width: number; readonly height: number };
  /** Whether a tile absorbs spare room along a dimension. Default: no tile grows. */
  readonly grows?: (tileId: string, dimension: TilingDimension) => boolean;
}

/**
 * Additive axis-filtering extension of {@link TilingFitToContent}.
 * Kept separate from the exported `TilingFitToContent` interface until the
 * public API report is widened alongside controller wiring.
 */
export interface TilingFitToContentWithAxes extends TilingFitToContent {
  /** Which split axes to fit. Default: `"both"`. */
  readonly axes?: TilingFitAxes;
}

/**
 * Optional live inputs shared by {@link fitLayoutToContent} and
 * {@link measureLayoutLeastExtent}.
 */
export interface TilingFitLayoutOptions {
  /** Optional live per-tile sizing source (`minBBoxPx` / `maxBBoxPx`) matching the renderer's `tiles`. */
  readonly tiles?: TilingTileSizingSource;
}
