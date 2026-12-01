import {
  resolveAlongAxisFloor,
  splitAxisDimension,
  splitBoundaryGutterPx,
  type AlongAxisFloorResolution,
} from "./pane-sizing";
import type {
  TilingDimension,
  TilingFoldConfig,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingSplitAxis,
  TilingSplitNode,
} from "./types";

/**
 * What a split needs: the one model every reader that sizes a split asks (the repair, the fill-slack walk, the
 * geometry's floor callback and so the renderer and the drag preview, the renderer's own split, and the grow reducer;
 * the fold plan reads its fold floor chain, judging each direct child as one pane). Internal: nothing here is
 * exported from an entry.
 *
 * A **need** is the least length a subtree can take along an axis:
 * - a pane (a leaf, a group, or a master split, which placement lays out flat and so counts as one pane): its floor
 *   from the reader's floor source;
 * - a split along the axis: its two children's needs plus its gutter;
 * - a split across the axis: the larger of its children's needs.
 *
 * Under the layout's resize floors a need counts floors and collapse pins, never another static pin (the repair may
 * drop one), so dropping a pin never changes a need: that is what keeps the repair a fixed point.
 *
 * Two terms cancel placement's arithmetic and go when placement's clamp lands a side at its floor (see
 * {@link PLACEMENT_LANDING_SHORTFALL}): the lift of a pane's floor to half its gutter plus 2 px, and the half gutter
 * a nested split adds at its boundary.
 */

/** The axis whose length is `dimension`. */
export function axisOfDimension(dimension: TilingDimension): TilingSplitAxis {
  return dimension === "width" ? "horizontal" : "vertical";
}

/** A split's boundary gutter: its own gap (else the config's) plus the handle. */
export function splitGutterPx(split: TilingSplitNode, config: TilingLayoutConfig): number {
  return splitBoundaryGutterPx(split.gapPx ?? config.gapPx, config.handleSizePx);
}

/**
 * STAND-IN for placement's clamp (placement item "a floor means a landed length"): placement clamps a side reported
 * at F to `F / (extent − gutter)` of the extent and then gives it `ratio × extent − gutter / 2`, so a side lands up to
 * half a gutter under its floor. A pane's resize floor is lifted to half its boundary's gutter plus this many px, so it
 * never lands under 2 px (1 px would sit on the integrity check's zero-area line, where float error crosses it), and
 * a nested split reports half its boundary's gutter on top of its need, so it gets the whole of it.
 * The canary `placement lands a side under its floor` goes red when placement changes; then this goes.
 */
export const PLACEMENT_LANDING_SHORTFALL: { readonly leastLandedPanePx: number; readonly nestedHalfGutter: boolean } = {
  leastLandedPanePx: 2,
  nestedHalfGutter: true,
};

/** A static pin in `dimension` of 1 px or more, or null. */
export function staticPinPx(node: TilingLayoutNode, dimension: TilingDimension): number | null {
  if (node.sizing?.[dimension] !== "static") return null;
  const px: number | undefined = dimension === "width" ? node.sizing?.widthPx : node.sizing?.heightPx;
  return px != null && Number.isFinite(px) && px >= 1 ? px : null;
}

/** Where a pane's floor comes from, and how a reader counts gutters. */
export interface SplitFitRules {
  /** The floor of a pane (a leaf, a group, a master split) along `dimension`, measured at `boundary`'s boundary. */
  readonly paneFloorPx: (pane: TilingLayoutNode, dimension: TilingDimension, boundary: TilingSplitNode | null) => number;
  /** A split's gutter, or 0 for a reader that counts none. */
  readonly gutterPx: (split: TilingSplitNode) => number;
  /** Whether a nested split reports half its boundary's gutter on top of its need (placement's landing). */
  readonly nestedHalfGutter: boolean;
  /**
   * Whether a master split counts as one pane (the layout's view: placement lays its slots out flat). The grow
   * reducer counts through it, as it always has.
   */
  readonly masterIsPane: boolean;
}

/**
 * The least length `node` can take along `dimension`, measured at `boundary` (the nearest enclosing split along
 * `dimension`, whose boundary measures it; `null` at the root).
 */
export function subtreeNeedPx(
  node: TilingLayoutNode,
  dimension: TilingDimension,
  boundary: TilingSplitNode | null,
  rules: SplitFitRules,
): number {
  if (node.kind !== "split" || (node.layoutMode === "master" && rules.masterIsPane)) {
    return rules.paneFloorPx(node, dimension, boundary);
  }
  if (splitAxisDimension(node.axis) !== dimension) {
    return Math.max(subtreeNeedPx(node.first, dimension, boundary, rules), subtreeNeedPx(node.second, dimension, boundary, rules));
  }
  const own: number =
    subtreeNeedPx(node.first, dimension, node, rules) + rules.gutterPx(node) + subtreeNeedPx(node.second, dimension, node, rules);
  return own + (rules.nestedHalfGutter && boundary != null ? rules.gutterPx(boundary) / 2 : 0);
}

/**
 * The layout's resize floors: the `resizeFloor` chain (`resolveAlongAxisFloor`, reading the boundary's
 * `minPaneSizePx`), lifted to half the boundary's gutter plus {@link PLACEMENT_LANDING_SHORTFALL}'s 2 px; a collapsed
 * pane counts its pin along its collapse dimension; any other static pin is left out.
 */
export function resizeRules(config: TilingLayoutConfig): SplitFitRules {
  return layoutRules(config, (pane: TilingLayoutNode, dimension: TilingDimension, boundary: TilingSplitNode | null): number =>
    resolveAlongAxisFloor(pane, axisOfDimension(dimension), boundary?.minPaneSizePx, config).floorPx,
  );
}

/** The least that keeps every pane above zero: each pane at 2 px, lifted like {@link resizeRules}. */
export function zeroFreeRules(config: TilingLayoutConfig): SplitFitRules {
  return layoutRules(config, (): number => 0);
}

function layoutRules(
  config: TilingLayoutConfig,
  baseFloorPx: (pane: TilingLayoutNode, dimension: TilingDimension, boundary: TilingSplitNode | null) => number,
): SplitFitRules {
  const gutterPx = (split: TilingSplitNode): number => splitGutterPx(split, config);
  return {
    gutterPx,
    nestedHalfGutter: PLACEMENT_LANDING_SHORTFALL.nestedHalfGutter,
    masterIsPane: true,
    paneFloorPx: (pane: TilingLayoutNode, dimension: TilingDimension, boundary: TilingSplitNode | null): number => {
      // A floor is a length along a split; where no split measures this dimension the pane spans the container and
      // needs only to stay above zero.
      if (boundary == null) {
        return PLACEMENT_LANDING_SHORTFALL.leastLandedPanePx;
      }
      const halfGutterPx: number = gutterPx(boundary) / 2;
      const floorPx: number = Math.max(baseFloorPx(pane, dimension, boundary), halfGutterPx + PLACEMENT_LANDING_SHORTFALL.leastLandedPanePx);
      // A collapsed pane occupies its title bar; any other pin is left out (the repair may drop it, and a need must
      // not move when it does).
      const pinPx: number | null = staticPinPx(pane, dimension);
      return pane.kind === "leaf" && pane.collapsed === true && pinPx != null ? pinPx : floorPx;
    },
  };
}

/**
 * The grow reducer's floors: every pane `minPaneSizePx`, no gutters, no pins (a grow pushes a sibling to its
 * aggregate minimum; the geometry's clamp then lands it).
 */
export function growRules(minPaneSizePx: number): SplitFitRules {
  return { gutterPx: (): number => 0, nestedHalfGutter: false, masterIsPane: false, paneFloorPx: (): number => minPaneSizePx };
}

const positivePx = (px: number | undefined): number | undefined =>
  px != null && Number.isFinite(px) && px > 0 ? px : undefined;

/** The fold config's own floor on `dimension`, if it sets one. */
function foldMinPx(fold: TilingFoldConfig, dimension: TilingDimension): number | undefined {
  const min = fold.minPanePx;
  if (min == null) return undefined;
  return positivePx(typeof min === "number" ? min : dimension === "width" ? min.width : min.height);
}

/**
 * The fold plan's floor of a pane along `dimension`, most specific first: a static pin (a collapsed leaf's title
 * bar), a leaf's own `minBBoxPx`, the boundary's `minPaneSizePx` (0 included: the split opts out), the fold config's
 * `minPanePx`, the config's `minPaneSizePx`. `resizeFloor` and `collapsedExtentPx` don't enter it.
 */
export function foldPaneFloorPx(
  pane: TilingLayoutNode,
  dimension: TilingDimension,
  boundary: TilingSplitNode | null,
  config: TilingLayoutConfig,
  fold: TilingFoldConfig,
): number {
  const pin: number | null = staticPinPx(pane, dimension);
  if (pin != null) return pin;
  const leafFloor: number | undefined =
    pane.kind === "leaf" ? positivePx(dimension === "width" ? pane.minBBoxPx?.widthPx : pane.minBBoxPx?.heightPx) : undefined;
  const splitFloor: number | undefined =
    boundary?.minPaneSizePx != null && Number.isFinite(boundary.minPaneSizePx) && boundary.minPaneSizePx >= 0
      ? boundary.minPaneSizePx
      : undefined;
  return leafFloor ?? splitFloor ?? foldMinPx(fold, dimension) ?? Math.max(0, config.minPaneSizePx || 0);
}

/** The floor one side of a binary split reports to the clamp, and whether the 5–95 % net is off for it. */
export function sideFloor(child: TilingLayoutNode, split: TilingSplitNode, config: TilingLayoutConfig, rules: SplitFitRules = resizeRules(config)): AlongAxisFloorResolution {
  const nested: boolean = child.kind === "split" && child.layoutMode !== "master";
  return {
    floorPx: subtreeNeedPx(child, splitAxisDimension(split.axis), split, rules),
    // The net is off beside a chrome floor (as before) and beside a nested split's need, which is a real requirement
    // the net must neither raise nor cap.
    isChromeFloor: nested || resolveAlongAxisFloor(child, split.axis, split.minPaneSizePx, config).isChromeFloor,
  };
}

/**
 * Both sides' floors of a binary split under the layout's resize floors: what the renderer's split, the divider
 * drag and nudge, the geometry and the repair all clamp with.
 */
export function resolveSplitSideFloors(
  split: TilingSplitNode,
  config: TilingLayoutConfig,
): { first: AlongAxisFloorResolution; second: AlongAxisFloorResolution } {
  const rules: SplitFitRules = resizeRules(config);
  return { first: sideFloor(split.first, split, config, rules), second: sideFloor(split.second, split, config, rules) };
}
