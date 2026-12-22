import { resolveLeafMinBBoxPx, titleBarPx } from "./least-size";
import type {
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingSplitAxis,
  TilingDimension,
  TilingPaneSizing,
  TilingPaneSizingMode,
  TilingResizeFloor,
  TilingTileSizingSource,
  TilingTitleBarSizingMode,
} from "./types";
import { TILING_DEFAULT_COLLAPSED_EXTENT_PX } from "./types";

/**
 * Pure (DOM-free) layout helpers for the static-vs-flexible pane model.
 *
 * Split axis → dimension convention (the divider/ratio math keys off this):
 * - A `"horizontal"` split is a `flex-row` container whose children sit
 *   SIDE-BY-SIDE; its main/split axis is **width**, cross axis is **height**.
 * - A `"vertical"` split is a `flex-col` container whose children are STACKED;
 *   its main/split axis is **height**, cross axis is **width**.
 *
 * A node static in the dimension that runs ALONG the split axis is content-sized
 * along that axis, excluded from ratio distribution, and gets no resize divider
 * on that boundary. A node static only on the CROSS axis content-sizes on the
 * cross axis (no stretch) but still participates in the split-axis ratio.
 */

/**
 * Dimension that runs ALONG a split's main axis (the dimension the ratio distributes).
 * @internal
 */
export function splitAxisDimension(axis: TilingSplitAxis): TilingDimension {
  return axis === "horizontal" ? "width" : "height";
}

/**
 * Dimension perpendicular to a split's main axis.
 * @internal
 */
export function crossAxisDimension(axis: TilingSplitAxis): TilingDimension {
  return axis === "horizontal" ? "height" : "width";
}

/** Resolve the sizing mode for a single dimension; undefined defaults to flexible. */
export function resolveSizingMode(
  sizing: TilingPaneSizing | undefined,
  dimension: TilingDimension,
): TilingPaneSizingMode {
  if (sizing == null) {
    return "flexible";
  }
  return sizing[dimension] ?? "flexible";
}

/** True when the node is content-sized (static) in the given dimension. */
export function isStaticInDimension(
  node: TilingLayoutNode,
  dimension: TilingDimension,
): boolean {
  return resolveSizingMode(node.sizing, dimension) === "static";
}

/**
 * The px pin of `node` in `dimension`: its `widthPx` / `heightPx` where it is static in that dimension and the pin is
 * finite and above 0 (placement's "usable" length), else null. The one pin reader: the geometry's fixed lengths, the
 * renderer, the repair and the fold chain all read a pin through it. A pin between 0 and 1 px is usable here; the
 * repair drops it (a pin under 1 px), so only a tree that was never repaired can draw a pane under 1 px by its pin.
 * @internal
 */
export function pinPx(node: TilingLayoutNode, dimension: TilingDimension): number | null {
  if (!isStaticInDimension(node, dimension)) return null;
  const px: number | undefined = dimension === "width" ? node.sizing?.widthPx : node.sizing?.heightPx;
  return px != null && Number.isFinite(px) && px > 0 ? px : null;
}

/**
 * A pin that counts against a floor: {@link pinPx} of at least 1 px. A pin under 1 px carries nothing (the repair drops
 * it), so it neither lowers a floor nor, in the fold plan, stops a rail.
 * @internal
 */
export function countedPinPx(node: TilingLayoutNode, dimension: TilingDimension): number | null {
  const pin: number | null = pinPx(node, dimension);
  return pin != null && pin >= 1 ? pin : null;
}

/**
 * The title bar length of an authored bare collapsed leaf that carries no usable explicit pin in `dimension`:
 * - `collapsedDimension` set: returns {@link titleBarPx} only when `collapsedDimension === dimension`.
 * - `collapsedDimension` unset: returns {@link titleBarPx} only when no usable explicit pin exists in the other
 *   dimension either (so legacy collapsed leaves carrying an explicit static pin on one axis do not synthesize a pin
 *   on the other axis).
 * @internal
 */
export function bareCollapsedPinPx(
  node: TilingLayoutNode,
  dimension: TilingDimension,
  config: Pick<TilingLayoutConfig, "collapsedExtentPx">,
): number | null {
  if (node.kind !== "leaf" || node.collapsed !== true) return null;
  if (pinPx(node, dimension) != null) return null;
  if (node.collapsedDimension != null) {
    return node.collapsedDimension === dimension ? titleBarPx(config) : null;
  }
  const other: TilingDimension = dimension === "width" ? "height" : "width";
  if (pinPx(node, other) != null) return null;
  return titleBarPx(config);
}

/**
 * A child's effective cross-axis pin: an explicit {@link pinPx}, or {@link titleBarPx} when the child is a collapsed
 * leaf whose `collapsedDimension` explicitly names `dimension`. A bare `{ collapsed: true }` without
 * `collapsedDimension` collapses along its immediate split axis and stretches across.
 * @internal
 */
export function effectiveCrossPinPx(
  node: TilingLayoutNode,
  dimension: TilingDimension,
  config: Pick<TilingLayoutConfig, "collapsedExtentPx">,
): number | null {
  const pinned: number | null = pinPx(node, dimension);
  if (pinned != null) return pinned;
  if (node.kind === "leaf" && node.collapsed === true && node.collapsedDimension === dimension) {
    return titleBarPx(config);
  }
  return null;
}

/**
 * A pane's floor along `dimension` with its pin there: the one pin rule the fold plan's floors and the geometry's
 * floors share. Placement holds a pin no shorter than its side's need, so a pane pinned in the floor's own dimension
 * (whatever its parent split's axis, {@link countedPinPx}) reports the smaller of its pin and `floorPx`: it gives way
 * down to that and no further. A collapsed leaf's pin in the dimension it collapsed in (`collapsedDimension`, or any
 * where none is recorded) is its title bar, kept exactly; its pin in the other dimension is an ordinary pin. When
 * `config` is provided and no explicit pin exists in `dimension`, an authored bare collapsed leaf uses
 * {@link bareCollapsedPinPx} (at least 1 px).
 * @internal
 */
export function pinnedFloorPx(
  node: TilingLayoutNode,
  dimension: TilingDimension,
  floorPx: number,
  config?: Pick<TilingLayoutConfig, "collapsedExtentPx">,
): number {
  const pin: number | null = countedPinPx(node, dimension);
  if (pin != null) {
    if (node.kind === "leaf" && node.collapsed === true && (node.collapsedDimension ?? dimension) === dimension) return pin;
    return Math.min(pin, floorPx);
  }
  if (config != null) {
    const bare: number | null = bareCollapsedPinPx(node, dimension, config);
    if (bare != null && bare >= 1) return bare;
  }
  return floorPx;
}

/**
 * True when the node is static ALONG the split's main axis → it is content-sized
 * along that axis, excluded from the split's ratio, and removes the divider on
 * that boundary.
 */
export function isStaticAlongSplitAxis(
  node: TilingLayoutNode,
  axis: TilingSplitAxis,
): boolean {
  return isStaticInDimension(node, splitAxisDimension(axis));
}

/**
 * True when the node is static on the split's CROSS axis → it content-sizes on
 * the cross axis (no stretch) but still participates in the split-axis ratio.
 */
export function isStaticOnCrossAxis(
  node: TilingLayoutNode,
  axis: TilingSplitAxis,
): boolean {
  return isStaticInDimension(node, crossAxisDimension(axis));
}

/**
 * Resolve the ALONG-AXIS min-pane floor (CSS px) for a split's DIRECT child,
 * by precedence (most specific wins):
 *
 * 1. `leaf.minBBoxPx[alongDimension]` — a leaf-owned floor that TRAVELS WITH
 *    the pane across rearrange (it lives on the leaf node itself, not the
 *    split boundary), so a leaf dragged into a different split still carries
 *    its own floor.
 * 2. `tile.minBBoxPx[alongDimension]` — live per-tile floor read off `tiles`
 *    without writing into the layout tree.
 * 3. `splitMinPaneSizePx` — the split boundary's own override
 *    ({@link TilingSplitNode.minPaneSizePx}, finite `>= 0`; `0` opts out),
 *    pinned to THIS boundary only.
 * 4. `configMinPaneSizePx` — the library-wide default
 *    ({@link TilingLayoutConfig.minPaneSizePx}).
 *
 * A direct-child `group` resolves each member's floor through the same chain
 * and takes `Math.max` across all members (an empty group falls back to the
 * boundary/config floor). A nested split child has no leaf floor at THIS
 * boundary (its own descendant slots apply their floor at their own immediate
 * parent boundary instead).
 */
export function resolveAlongAxisMinPaneSizePx(
  child: TilingLayoutNode,
  axis: TilingSplitAxis,
  splitMinPaneSizePx: number | undefined,
  configMinPaneSizePx: number,
  tiles?: TilingTileSizingSource,
): number {
  const dimension: TilingDimension = splitAxisDimension(axis);
  const splitFloorPx: number | undefined =
    splitMinPaneSizePx != null && Number.isFinite(splitMinPaneSizePx) && splitMinPaneSizePx >= 0
      ? splitMinPaneSizePx
      : undefined;
  const fallbackPx: number = splitFloorPx ?? configMinPaneSizePx;
  if (child.kind === "leaf") {
    return resolveLeafMinBBoxPx(child, dimension, tiles) ?? fallbackPx;
  }
  if (child.kind === "group" && child.members.length > 0) {
    let maxFloorPx: number = 0;
    for (const member of child.members) {
      maxFloorPx = Math.max(maxFloorPx, resolveLeafMinBBoxPx(member, dimension, tiles) ?? fallbackPx);
    }
    return maxFloorPx;
  }
  return fallbackPx;
}

/**
 * The resolved along-axis resize floor (CSS px) for a split's direct child,
 * plus whether it came from "chrome" mode (the resize floor). The geometry
 * reports both to placement: the px value as the pane's floor, and a chrome
 * floor turns the 5 % net off for its split (`net: false`), so a legitimately
 * small chrome floor is reachable instead of being raised.
 */
export interface AlongAxisFloorResolution {
  floorPx: number;
  isChromeFloor: boolean;
}

/**
 * Resolve a split's direct child's along-axis resize floor by
 * {@link TilingResizeFloor} mode, by precedence (most specific wins):
 *
 * 1. `child.resizeFloor` (a bare leaf only) — per-leaf override.
 * 2. `config.resizeFloor` — library-wide default.
 * 3. `"chrome"` — the LIBRARY default. `"body"`
 *    remains available as an explicit opt-in via either precedence level
 *    above, for consumers that want the old content-floor behavior.
 *
 * `"chrome"` REPLACES the body floor with `config.collapsedExtentPx` (→
 * {@link TILING_DEFAULT_COLLAPSED_EXTENT_PX}) — the size-out floor is the
 * library default, not layered on top of {@link resolveAlongAxisMinPaneSizePx}.
 * `"body"` delegates to `resolveAlongAxisMinPaneSizePx` (the
 * `leaf.minBBoxPx` → `tile.minBBoxPx` → `split.minPaneSizePx` →
 * `config.minPaneSizePx` chain, with `Math.max` across tab-group members).
 */
export function resolveAlongAxisFloor(
  child: TilingLayoutNode,
  axis: TilingSplitAxis,
  splitMinPaneSizePx: number | undefined,
  config: TilingLayoutConfig,
  tiles?: TilingTileSizingSource,
): AlongAxisFloorResolution {
  const resizeFloor: TilingResizeFloor =
    (child.kind === "leaf" ? child.resizeFloor : undefined) ?? config.resizeFloor ?? "chrome";

  if (resizeFloor === "chrome") {
    return {
      floorPx: config.collapsedExtentPx ?? TILING_DEFAULT_COLLAPSED_EXTENT_PX,
      isChromeFloor: true,
    };
  }

  return {
    floorPx: resolveAlongAxisMinPaneSizePx(child, axis, splitMinPaneSizePx, config.minPaneSizePx, tiles),
    isChromeFloor: false,
  };
}

/**
 * True when the layout tree contains ANY node declared static in either
 * dimension — a generic whole-tree predicate. NOTE: this is not the drag gate.
 * The drag/rearrange gate is per pane (`tiling-drag-tree.ts`
 * `collectStaticGatedLeafIds`: only a statically sized pane is still) and the
 * footprint geometry is static-aware (`leaf-geometry.ts`), so a static pane
 * never freezes the rest of the tree. Retained as a reusable predicate.
 */
export function layoutContainsStaticPane(node: TilingLayoutNode): boolean {
  const selfStatic: boolean =
    node.sizing != null && (node.sizing.width === "static" || node.sizing.height === "static");
  if (node.kind === "leaf") {
    return selfStatic;
  }
  if (node.kind === "group") {
    return (
      selfStatic ||
      node.members.some((member: TilingLeafNode): boolean => layoutContainsStaticPane(member))
    );
  }
  return selfStatic || layoutContainsStaticPane(node.first) || layoutContainsStaticPane(node.second);
}

/**
 * Total along-axis px reserved between two sibling panes at a binary split
 * boundary. Flexible boundaries render a handle of `handleSizePx` flanked by
 * `gapPx / 2` margins; static-along boundaries omit the handle but reserve the
 * SAME total via a transparent spacer so W• / H• locks keep gutter parity with
 * unlocked neighbors (and so multi-static composites don't accumulate a
 * per-boundary shortfall of `handleSizePx`).
 * @internal
 */
export function splitBoundaryGutterPx(gapPx: number, handleSizePx: number): number {
  return Math.max(0, gapPx) + Math.max(0, handleSizePx);
}

/**
 * Pure title-bar sizing decision: given the title-bar action and the pane's
 * MEASURED bounding box (px), produce the `TilingPaneSizing` to store on the
 * leaf — or `undefined` for FLEX (clear). This is the DOM-free core of the
 * "STATIC captures the actual current bbox" behavior: the renderer measures the
 * pane via `getBoundingClientRect` at click time and feeds the px here; this
 * function pins the chosen dimension(s) to that exact value. FLEX returns
 * `undefined` so `setLeafSizing` clears the leaf back to ratio distribution.
 *
 * The measured px is captured ONLY for the static dimension(s) the action
 * selects (STATIC H pins height, STATIC W pins width, BOTH pins both); the
 * non-selected dimension is left flexible.
 */
export function measuredStaticSizing(
  mode: TilingTitleBarSizingMode,
  measuredWidthPx: number,
  measuredHeightPx: number,
): TilingPaneSizing | undefined {
  if (mode === "flexible") {
    return undefined;
  }
  // Defense-in-depth against the zero-pin collapse: a non-positive measured px
  // must never become a static pin (a `*Px:0` pin + `flexShrink:0` collapses the
  // pane and opens a dead-space gap). Drop the static pin for any dimension that
  // measured ≤ 0 — leaving it flexible — and return `undefined` when no positive
  // static dimension remains for the requested mode.
  const pinWidth: boolean =
    (mode === "static-width" || mode === "static-both") && measuredWidthPx > 0;
  const pinHeight: boolean =
    (mode === "static-height" || mode === "static-both") && measuredHeightPx > 0;
  if (!pinWidth && !pinHeight) {
    return undefined;
  }
  const sizing: TilingPaneSizing = {};
  if (pinWidth) {
    sizing.width = "static";
    sizing.widthPx = measuredWidthPx;
  }
  if (pinHeight) {
    sizing.height = "static";
    sizing.heightPx = measuredHeightPx;
  }
  return sizing;
}

/**
 * Map a pane's resolved per-dimension sizing modes onto the active title-bar
 * sizing action id (drives which segmented button reads as pressed).
 */
export function titleBarSizingModeId(
  width: TilingPaneSizingMode,
  height: TilingPaneSizingMode,
): TilingTitleBarSizingMode {
  if (width === "static" && height === "static") {
    return "static-both";
  }
  if (width === "static") {
    return "static-width";
  }
  if (height === "static") {
    return "static-height";
  }
  return "flexible";
}
