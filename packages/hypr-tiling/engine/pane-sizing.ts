import type {
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingSplitAxis,
  TilingDimension,
  TilingPaneSizing,
  TilingPaneSizingMode,
  TilingResizeFloor,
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
 * Safety-net bounds applied to the min-pane ratio clamp on top of the real
 * per-side px requirement (`clampByMinSize`'s `boundedMin` / `boundedMax`):
 * raises a tiny real requirement up to `floor` and caps a huge one down to
 * `ceil`, so a pane never becomes imperceptibly thin (or its sibling
 * imperceptibly thick) purely from a mismatched `minPaneSizePx`/container
 * ratio. This is the "hardcoded 5%" — kept as the DEFAULT for the ordinary
 * body-floor path; a resize-floor "chrome" side (size-out
 * to the titlebar chrome extent) passes {@link RATIO_SAFETY_BOUNDS_UNBOUNDED}
 * instead so a legitimately small chrome floor is not artificially raised.
 */
export interface RatioSafetyBounds {
  floor: number;
  ceil: number;
}

/** Default min-pane ratio safety bounds — the historical hardcoded 5%/95%. */
export const RATIO_SAFETY_BOUNDS_DEFAULT: RatioSafetyBounds = { floor: 0.05, ceil: 0.95 };

/**
 * No artificial safety raise/cap — the ratio clamp reflects ONLY the real
 * per-side px requirement. Used when a "chrome" resize-floor side's true
 * required fraction is legitimately below the default 5% floor.
 */
export const RATIO_SAFETY_BOUNDS_UNBOUNDED: RatioSafetyBounds = { floor: 0, ceil: 1 };

/**
 * Clamp a split ratio so the FIRST side stays at/above `firstMinPaneSizePx`
 * and the SECOND side stays at/above `secondMinPaneSizePx` (each expressed in
 * CSS px, converted to a ratio against the gap-adjusted container extent).
 * `secondMinPaneSizePx` defaults to `firstMinPaneSizePx` for the common
 * symmetric case (both sides share one floor). Returns `0.5` when the two
 * minimums cannot both be satisfied: the ratio a caller stores or resizes to
 * must be a number. {@link clampByMinSizeOrFold} is the same clamp reporting
 * `"fold"` in that case instead, for the layout pass that folds such a split
 * (`resolveFoldPlan`). This is the single min-constraint helper
 * reused by the resize path, projected-layout geometry, and the
 * `growLeafToward` acquire-space reducer (so all three share one constraint
 * math, never reinventing it) — generalized (per-side minimum boxes) so a caller can
 * resolve each side's floor independently (e.g. a leaf-owned
 * {@link TilingLeafNode.minBBoxPx} on one side only) rather than a single
 * split-wide value.
 */
export function clampByMinSize(
  ratio: number,
  containerSizePx: number,
  gapPx: number,
  firstMinPaneSizePx: number,
  secondMinPaneSizePx: number = firstMinPaneSizePx,
  safetyBounds: RatioSafetyBounds = RATIO_SAFETY_BOUNDS_DEFAULT,
): number {
  const clamped: number | "fold" = clampByMinSizeOrFold(
    ratio,
    containerSizePx,
    gapPx,
    firstMinPaneSizePx,
    secondMinPaneSizePx,
    safetyBounds,
  );
  return clamped === "fold" ? 0.5 : clamped;
}

/**
 * {@link clampByMinSize}, reporting `"fold"` instead of the silent `0.5` when
 * the two minimums cannot both be satisfied (after the safety bounds): the
 * split can't give both children their floor, where placement would fall back
 * to 0.5. Whether such a split folds is the fold plan's to decide.
 */
export function clampByMinSizeOrFold(
  ratio: number,
  containerSizePx: number,
  gapPx: number,
  firstMinPaneSizePx: number,
  secondMinPaneSizePx: number = firstMinPaneSizePx,
  safetyBounds: RatioSafetyBounds = RATIO_SAFETY_BOUNDS_DEFAULT,
): number | "fold" {
  const availableSizePx: number = Math.max(containerSizePx - gapPx, 1);
  const maxFromMin: number = 1 - secondMinPaneSizePx / availableSizePx;
  const minFromMin: number = firstMinPaneSizePx / availableSizePx;
  const boundedMin: number = Math.min(Math.max(minFromMin, safetyBounds.floor), safetyBounds.ceil);
  const boundedMax: number = Math.max(Math.min(maxFromMin, safetyBounds.ceil), safetyBounds.floor);

  if (boundedMin > boundedMax) {
    return "fold";
  }

  return Math.min(Math.max(ratio, boundedMin), boundedMax);
}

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
 * A leaf's own `minBBoxPx` floor (CSS px) for `dimension`, or `undefined` when
 * absent or non-positive (a non-positive floor is meaningless and falls
 * through to the next precedence level). @internal
 */
function leafMinBBoxFloorPx(leaf: TilingLeafNode, dimension: TilingDimension): number | undefined {
  const floorPx: number | undefined =
    dimension === "width" ? leaf.minBBoxPx?.widthPx : leaf.minBBoxPx?.heightPx;
  return floorPx != null && Number.isFinite(floorPx) && floorPx > 0 ? floorPx : undefined;
}

/**
 * Resolve the ALONG-AXIS min-pane floor (CSS px) for a split's DIRECT child,
 * by precedence (most specific wins):
 *
 * 1. `child.minBBoxPx[alongDimension]` — a leaf-owned floor that TRAVELS WITH
 *    the pane across rearrange (it lives on the leaf node itself, not the
 *    split boundary), so a leaf dragged into a different split still carries
 *    its own floor.
 * 2. `splitMinPaneSizePx` — the split boundary's own override
 *    ({@link TilingSplitNode.minPaneSizePx}), pinned to THIS boundary only.
 * 3. `configMinPaneSizePx` — the library-wide default
 *    ({@link TilingLayoutConfig.minPaneSizePx}).
 *
 * Only a bare LEAF direct child carries `minBBoxPx` — a nested split/group
 * child has no leaf floor at THIS boundary (its own descendant leaves apply
 * their floor at their own immediate parent boundary instead). This mirrors
 * how a `sizing` static pin is direct-child-only elsewhere in this module
 * (`alongAxisPinPx` in `leaf-geometry.ts` / `layout-normalize.ts`) — no
 * parallel geometry system, same direct-child convention.
 */
export function resolveAlongAxisMinPaneSizePx(
  child: TilingLayoutNode,
  axis: TilingSplitAxis,
  splitMinPaneSizePx: number | undefined,
  configMinPaneSizePx: number,
): number {
  const leafFloorPx: number | undefined =
    child.kind === "leaf" ? leafMinBBoxFloorPx(child, splitAxisDimension(axis)) : undefined;
  return leafFloorPx ?? splitMinPaneSizePx ?? configMinPaneSizePx;
}

/**
 * The resolved along-axis resize floor (CSS px) for a split's direct child,
 * plus whether it came from "chrome" mode (the resize floor) — the caller
 * needs BOTH: the px value feeds `clampByMinSize`, and the chrome flag
 * selects {@link RATIO_SAFETY_BOUNDS_UNBOUNDED} over the default 5%/95% net so
 * a legitimately small chrome floor is reachable instead of being artificially
 * raised.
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
 * `"body"` delegates to `resolveAlongAxisMinPaneSizePx` unchanged (the
 * `minBBoxPx` → `split.minPaneSizePx` → `config.minPaneSizePx` chain).
 */
export function resolveAlongAxisFloor(
  child: TilingLayoutNode,
  axis: TilingSplitAxis,
  splitMinPaneSizePx: number | undefined,
  config: TilingLayoutConfig,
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
    floorPx: resolveAlongAxisMinPaneSizePx(child, axis, splitMinPaneSizePx, config.minPaneSizePx),
    isChromeFloor: false,
  };
}

/**
 * Pick the ratio-clamp safety bounds for a split boundary: the default
 * 5%/95% net UNLESS either side resolved a `"chrome"` (size-out) floor, in
 * which case the net is neutralized ({@link RATIO_SAFETY_BOUNDS_UNBOUNDED}) so
 * a legitimately small chrome floor (e.g. a 40px titlebar in a 2000px
 * viewport, well under 5%) is actually reachable.
 */
export function resolveRatioSafetyBounds(
  first: AlongAxisFloorResolution,
  second: AlongAxisFloorResolution,
): RatioSafetyBounds {
  return first.isChromeFloor || second.isChromeFloor
    ? RATIO_SAFETY_BOUNDS_UNBOUNDED
    : RATIO_SAFETY_BOUNDS_DEFAULT;
}

/**
 * True when the layout tree contains ANY node declared static in either
 * dimension — a generic whole-tree predicate. NOTE: this is no longer the drag
 * gate. The drag/rearrange gate is now PER-SUBTREE (`tiling-drag-tree.ts`
 * `collectStaticGatedLeafIds`) and the footprint geometry is static-aware
 * (`leaf-geometry.ts`), so a pinned static pane no longer freezes the whole
 * tree. Retained as a reusable predicate.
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

/** Inputs deciding whether a split boundary renders a draggable resize divider. */
export interface SplitBoundaryStaticFlags {
  /** Whether divider resize is enabled for this boundary. */
  resizeEnabled: boolean;
  /** Whether the first child is static along the split axis. */
  firstStaticAlongAxis: boolean;
  /** Whether the second child is static along the split axis. */
  secondStaticAlongAxis: boolean;
}

/**
 * A resize divider is placed ONLY between two boundaries that are both flexible
 * along the split axis. If resize is disabled, or either adjacent child is
 * static along the split axis, no draggable handle is rendered there.
 */
export function shouldRenderSplitDivider({
  resizeEnabled,
  firstStaticAlongAxis,
  secondStaticAlongAxis,
}: SplitBoundaryStaticFlags): boolean {
  return resizeEnabled && !firstStaticAlongAxis && !secondStaticAlongAxis;
}

/** One child's ratio + static-along-axis flag, input to ratio renormalization. */
export interface FlexibleRatioChild {
  /** The child's declared split-axis ratio. */
  ratio: number;
  /** Whether the child is static along the split axis (weight 0 in distribution). */
  staticAlongAxis: boolean;
}

/**
 * Renormalize split-axis ratios over the FLEXIBLE children only. Static children
 * receive weight 0 (content-sized, excluded from distribution); flexible children
 * share `1.0` proportionally to their declared ratios. When the flexible ratios
 * sum to zero (or there are no positive ratios), flexible children split evenly.
 */
export function renormalizeFlexibleRatios(
  children: ReadonlyArray<FlexibleRatioChild>,
): number[] {
  const weights: number[] = children.map((): number => 0);
  const flexibleIndices: number[] = children
    .map((child: FlexibleRatioChild, index: number): number =>
      child.staticAlongAxis ? -1 : index,
    )
    .filter((index: number): boolean => index >= 0);

  if (flexibleIndices.length === 0) {
    return weights;
  }

  const positiveRatioSum: number = flexibleIndices.reduce(
    (accumulated: number, index: number): number =>
      accumulated + Math.max(children[index].ratio, 0),
    0,
  );

  if (positiveRatioSum <= 0) {
    const equalShare: number = 1 / flexibleIndices.length;
    for (const index of flexibleIndices) {
      weights[index] = equalShare;
    }
    return weights;
  }

  for (const index of flexibleIndices) {
    weights[index] = Math.max(children[index].ratio, 0) / positiveRatioSum;
  }
  return weights;
}

/**
 * Main-axis sizing instruction for one child of a binary split.
 * @internal
 */
export type SplitChildMainSizing =
  | { kind: "content" }
  | { kind: "fill" }
  | { kind: "ratio"; basisFraction: number };

/** @internal */
export interface BinarySplitDistribution {
  first: SplitChildMainSizing;
  second: SplitChildMainSizing;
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
 * Resolved along-axis extents for a static-along binary split: the pinned child
 * takes exactly `staticPinPx`, a full boundary gutter is reserved, and the
 * flexible sibling fills the remainder. Returns `null` when the pin + gutter
 * cannot fit (caller falls back to ratio distribution).
 * @internal
 */
export function resolveStaticAlongExtents(
  containerPx: number,
  staticPinPx: number,
  staticIsFirst: boolean,
  gapPx: number,
  handleSizePx: number,
): { firstPx: number; secondPx: number; gutterPx: number } | null {
  const gutterPx: number = splitBoundaryGutterPx(gapPx, handleSizePx);
  if (!(staticPinPx > 0 && staticPinPx + gutterPx < containerPx)) {
    return null;
  }
  const flexiblePx: number = Math.max(0, containerPx - staticPinPx - gutterPx);
  return {
    firstPx: staticIsFirst ? staticPinPx : flexiblePx,
    secondPx: staticIsFirst ? flexiblePx : staticPinPx,
    gutterPx,
  };
}

/**
 * Effective static-along flags for a binary split after pin fit-guards.
 *
 * A child declared static-along with a px pin that cannot fit
 * (`pin + gutter >= container`) is treated as flexible for this frame — matching
 * `collectLeafFootprints` ratio fallback — so the renderer never keeps a
 * non-shrinking pin inside a too-small container (overflow / dead-space void).
 * When a pin fits, `staticExtents` carries the resolved along-axis px.
 *
 * `bothCollapsedVoid` (the collapse void) opts into the both-collapsed-
 * siblings arm: when true AND both sides are static-along with a fitting,
 * positive pin, EACH keeps its OWN pin — `staticExtents.secondPx` is the
 * second child's real pin, not "whatever container space the first side left
 * behind." Any leftover container space beyond both pins + the gutter is an
 * intentional split slack void (neither side reclaims it) and is never treated
 * as an unfit failure. Omit (default `false`) for every other caller —
 * `normalizeStaticAxisFill` never lets a non-collapsed both-static-along-axis
 * pair reach this function, so the flag should only ever be set from the
 * renderer's own both-collapsed-leaves check.
 * @internal
 */
export function resolveEffectiveStaticAlong(
  firstStaticAlongAxis: boolean,
  secondStaticAlongAxis: boolean,
  firstPinPx: number | null,
  secondPinPx: number | null,
  containerPx: number,
  gapPx: number,
  handleSizePx: number,
  bothCollapsedVoid: boolean = false,
): {
  firstStaticAlongAxis: boolean;
  secondStaticAlongAxis: boolean;
  staticExtents: { firstPx: number; secondPx: number; gutterPx: number } | null;
} {
  let effectiveFirstStatic: boolean = firstStaticAlongAxis;
  let effectiveSecondStatic: boolean = secondStaticAlongAxis;
  let staticExtents: { firstPx: number; secondPx: number; gutterPx: number } | null =
    null;

  if (
    bothCollapsedVoid &&
    firstStaticAlongAxis &&
    secondStaticAlongAxis &&
    firstPinPx != null &&
    secondPinPx != null &&
    firstPinPx > 0 &&
    secondPinPx > 0
  ) {
    staticExtents = {
      firstPx: firstPinPx,
      secondPx: secondPinPx,
      gutterPx: splitBoundaryGutterPx(gapPx, handleSizePx),
    };
  } else if (firstStaticAlongAxis && firstPinPx != null) {
    staticExtents = resolveStaticAlongExtents(
      containerPx,
      firstPinPx,
      true,
      gapPx,
      handleSizePx,
    );
    if (staticExtents == null) {
      effectiveFirstStatic = false;
    }
  } else if (secondStaticAlongAxis && secondPinPx != null) {
    staticExtents = resolveStaticAlongExtents(
      containerPx,
      secondPinPx,
      false,
      gapPx,
      handleSizePx,
    );
    if (staticExtents == null) {
      effectiveSecondStatic = false;
    }
  }

  return {
    firstStaticAlongAxis: effectiveFirstStatic,
    secondStaticAlongAxis: effectiveSecondStatic,
    staticExtents,
  };
}

/**
 * Resolve how the two children of a binary split are sized ALONG the split axis,
 * given each child's static-along-axis flag and the split ratio:
 *
 * - both static, both-collapsed-siblings (`bothCollapsedVoid`) → BOTH
 *   content-sized, leftover axis space is an intentional split slack void;
 * - both static, otherwise → first content-sized, second FILLS (backstop, see
 *   below);
 * - one static → static child content-sized, flexible sibling fills the rest;
 * - both flexible → distribute the axis by the (renormalized) ratio.
 *
 * BOTH-COLLAPSED-SIBLINGS ARM (the collapse void): a collapsed leaf's pin is
 * the fixed chrome/titlebar extent, not an arbitrary static size that drifts
 * with the container — two of them side by side (or stacked) simply do not
 * fill the split, and forcing the second to FILL would silently re-expand it
 * into a stretched, emptied body (collapse truth diverging from geometry). The
 * locked design prefers both stay collapsed with a void; `bothCollapsedVoid` is
 * true only when the renderer's own leaf-collapse check confirms this is that
 * exact case (never inferred from the static flags alone).
 *
 * BACKSTOP (both-static, non-collapsed arm): two fixed extents along one axis
 * cannot continuously sum to a variable container — `{content, content}` has no
 * flexing child, so any later container-extent change opens a trailing gap
 * (the Round-2 static-gap defect). The reducer-level `normalizeStaticAxisFill`
 * invariant (`state.ts`) prevents a non-collapsed both-static-along-axis split
 * from ever being stored, but this arm is the defense-in-depth view backstop:
 * even if such a tree reaches the renderer by an unnormalized path
 * (hand-authored `INITIAL_LAYOUT`, persistence, a future mutation that forgets
 * to normalize), the `second` child FILLS so the axis still re-absorbs the
 * delta and cannot gap.
 * @internal
 */
export function resolveBinarySplitDistribution(
  firstStaticAlongAxis: boolean,
  secondStaticAlongAxis: boolean,
  ratio: number,
  bothCollapsedVoid: boolean = false,
): BinarySplitDistribution {
  if (firstStaticAlongAxis && secondStaticAlongAxis) {
    return bothCollapsedVoid
      ? { first: { kind: "content" }, second: { kind: "content" } }
      : { first: { kind: "content" }, second: { kind: "fill" } };
  }
  if (firstStaticAlongAxis) {
    return { first: { kind: "content" }, second: { kind: "fill" } };
  }
  if (secondStaticAlongAxis) {
    return { first: { kind: "fill" }, second: { kind: "content" } };
  }

  const weights: number[] = renormalizeFlexibleRatios([
    { ratio, staticAlongAxis: false },
    { ratio: 1 - ratio, staticAlongAxis: false },
  ]);
  return {
    first: { kind: "ratio", basisFraction: weights[0] },
    second: { kind: "ratio", basisFraction: weights[1] },
  };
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
