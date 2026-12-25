import { positivePx, resolveLeafMinBBoxPx } from "../least-size";
import { pinnedFloorPx, resolveAlongAxisFloor, splitBoundaryGutterPx } from "../pane-sizing";
import type {
  TilingDimension,
  TilingFoldConfig,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingSplitNode,
  TilingTileSizingSource,
} from "../types";

/** A split's boundary gutter: its own gap (else the config's) plus the handle. */
export function splitGutterPx(split: TilingSplitNode, config: TilingLayoutConfig): number {
  return splitBoundaryGutterPx(split.gapPx ?? config.gapPx, config.handleSizePx);
}

/** The fold config's own floor on `dimension`, if it sets one. */
function foldMinPx(fold: TilingFoldConfig, dimension: TilingDimension): number | undefined {
  const min = fold.minPanePx;
  if (min == null) return undefined;
  return positivePx(typeof min === "number" ? min : dimension === "width" ? min.width : min.height);
}

/**
 * A pane's one floor along `dimension` while folding is on: the larger of what the host asks for before the pane
 * folds and what the pane can be drawn at, and at least 1 px. A request cannot go under what can be drawn.
 * - What the host asks for, most specific first: a leaf's own `minBBoxPx`, the boundary's `minPaneSizePx` (0
 *   included: the split opts out), the fold config's `minPanePx`, the config's `minPaneSizePx`.
 * - What it can be drawn at: its resize floor (placement's, the floor its divider stops at: the title bar,
 *   `collapsedExtentPx`, unless `resizeFloor: "body"`). So a split with `minPaneSizePx: 0` opts its panes out down to
 *   the title bar, not to 0.
 *
 * A pin is a length, not a floor: it is not part of this chain. A pane pinned along `dimension` counts at the smaller
 * of its pin and its floor ({@link pinnedFloorPx}, the rule the geometry's floors share), since placement lets a pin
 * give way down to that need before anything folds; a collapsed leaf's title bar is kept, so it counts exactly.
 * Placement takes this whole floor as the pane's (`SplitFold.floor`) and only raises it to 1 px.
 */
export function foldPaneFloorPx(
  pane: TilingLayoutNode,
  dimension: TilingDimension,
  boundary: TilingSplitNode | null,
  config: TilingLayoutConfig,
  fold: TilingFoldConfig,
  tiles?: TilingTileSizingSource,
): number {
  return pinnedFloorPx(pane, dimension, paneFloorPx(pane, dimension, boundary, config, fold, tiles), config);
}

/** A pane's one floor, its pin aside (see {@link foldPaneFloorPx}). */
function paneFloorPx(
  pane: TilingLayoutNode,
  dimension: TilingDimension,
  boundary: TilingSplitNode | null,
  config: TilingLayoutConfig,
  fold: TilingFoldConfig,
  tiles?: TilingTileSizingSource,
): number {
  const splitFloor: number | undefined =
    boundary?.minPaneSizePx != null && Number.isFinite(boundary.minPaneSizePx) && boundary.minPaneSizePx >= 0
      ? boundary.minPaneSizePx
      : undefined;
  const fallbackAsked: number = splitFloor ?? foldMinPx(fold, dimension) ?? Math.max(0, config.minPaneSizePx || 0);
  let asked: number;
  if (pane.kind === "leaf") {
    asked = resolveLeafMinBBoxPx(pane, dimension, tiles) ?? fallbackAsked;
  } else if (pane.kind === "group" && pane.members.length > 0) {
    asked = 0;
    for (const member of pane.members) {
      asked = Math.max(asked, resolveLeafMinBBoxPx(member, dimension, tiles) ?? fallbackAsked);
    }
  } else {
    asked = fallbackAsked;
  }
  const drawable: number = resolveAlongAxisFloor(
    pane,
    dimension === "width" ? "horizontal" : "vertical",
    boundary?.minPaneSizePx,
    config,
    tiles,
  ).floorPx;
  return Math.max(asked, drawable, 1);
}

/** A spine segment's least length under `spineSegments: "scroll"` when `spineSegmentMinPx` is not set. */
const DEFAULT_SPINE_SEGMENT_MIN_PX: number = 44;

/**
 * The segment floor the fold config asks placement for (`SplitFold.segmentFloor`): under `spineSegments: "scroll"`
 * its `spineSegmentMinPx` (default 44), else 0 (shrink: equal shares, the rail never scrolls).
 * @internal
 */
export function foldSegmentFloorPx(fold: TilingFoldConfig): number {
  if (fold.spineSegments !== "scroll") return 0;
  return positivePx(fold.spineSegmentMinPx) ?? DEFAULT_SPINE_SEGMENT_MIN_PX;
}
