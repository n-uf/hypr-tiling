import type {
  TilingFocusDirection,
  TilingLayoutNode,
  TilingSplitAxis,
  TilingSplitNode,
} from "../types";
import { clampRatio, minClampedRatio, rewriteSplitById } from "./internal-tree";
import { findLeafById } from "./queries";

/**
 * Unit-interval clamp for ratios a caller already floor-constrained (placement's `decideSplit`, which applies the
 * 5 % net only where neither side turns it off). The net must NOT live here: it would raise a chrome-floor size-out
 * (the resize floor) above the title bar's extent.
 */
const MIN_STORED_RATIO: number = 0;
const MAX_STORED_RATIO: number = 1;

/** Persist a split ratio on the unit interval; NaN/∞ → 0.5. */
function clampStoredSplitRatio(value: number): number {
  if (!Number.isFinite(value)) {
    return 0.5;
  }

  return Math.min(Math.max(value, MIN_STORED_RATIO), MAX_STORED_RATIO);
}

/**
 * Return a copy of the tree with split node `splitId`'s divider `ratio` set
 * (clamped to the unit interval). Per-side body/chrome floors are the
 * caller's job (placement's `decideSplit`) — this reducer must not re-impose
 * the soft 5%/95% net (the unit clamp and the resize floor). Unchanged when
 * no split with that id exists.
 */
export function updateSplitRatio(
  node: TilingLayoutNode,
  splitId: string,
  ratio: number,
): TilingLayoutNode {
  if (node.kind === "leaf") {
    return node;
  }

  if (node.kind === "group") {
    return node;
  }

  if (node.id === splitId) {
    return {
      ...node,
      ratio: clampStoredSplitRatio(ratio),
    };
  }

  return {
    ...node,
    first: updateSplitRatio(node.first, splitId, ratio),
    second: updateSplitRatio(node.second, splitId, ratio),
  };
}

/**
 * Return a copy of the tree with split node `splitId`'s axis flipped
 * (horizontal ↔ vertical). Unchanged when no split with that id exists.
 */
export function toggleSplitAxis(
  node: TilingLayoutNode,
  splitId: string,
): TilingLayoutNode {
  if (node.kind === "leaf" || node.kind === "group") {
    return node;
  }

  if (node.id === splitId) {
    return {
      ...node,
      axis: node.axis === "horizontal" ? "vertical" : "horizontal",
    };
  }

  return {
    ...node,
    first: toggleSplitAxis(node.first, splitId),
    second: toggleSplitAxis(node.second, splitId),
  };
}

/**
 * Nudge a split's `ratio` by `delta` (clamped to `[0.05, 0.95]`). In master mode
 * `ratio` is the master-area fraction; in dwindle mode it is the binary split
 * fraction — the same reducer serves both (the absolute `set-split-ratio` /
 * `updateSplitRatio` is the absolute counterpart).
 */
export function adjustSplitRatio(
  layout: TilingLayoutNode,
  splitId: string,
  delta: number,
): TilingLayoutNode {
  return rewriteSplitById(layout, splitId, (split: TilingSplitNode): TilingSplitNode => {
    const next: number = clampRatio(split.ratio + delta);
    return next === split.ratio ? split : { ...split, ratio: next };
  });
}

/**
 * Min-pane constraints for `growLeafToward`. The acquire-space reducer is pure
 * (no DOM), so the caller supplies the container extent ALONG the grow axis plus
 * the gap + per-pane minimum; the reducer decides each pushed divider with
 * placement's `decideSplit` (the decision the layout and the divider drag make)
 * so the shrinking sibling never collapses below its minimum.
 *
 * `containerSizePx` is the extent of the whole tiling viewport along the grow
 * axis (width for left/right, height for up/down). The same value is applied to
 * every matching-axis ancestor on the chain; deeper ancestors occupy less than
 * the full viewport, so this is a deliberate upper-bound approximation that
 * keeps the reducer DOM-free while still guaranteeing a non-zero sibling floor.
 */
export interface TilingGrowConstraints {
  containerSizePx: number;
  gapPx: number;
  minPaneSizePx: number;
  /**
   * Extent (CSS px) of the viewport along the axis PERPENDICULAR to the grow /
   * annex axis (height for left/right, width for up/down). Consumed only by the
   * directional-annex off-axis re-seed (`reseedEvicted`) to size the perpendicular
   * re-accommodation band + decide min-size feasibility (the L3 spill trigger).
   * Undefined → falls back to `containerSizePx` (the square-container upper-bound
   * approximation `growLeafToward` already documents). `growLeafToward` ignores
   * this field.
   */
  crossSizePx?: number;
}

/**
 * Number of leaves that stack ALONG `axis` within a subtree — i.e. how many
 * per-pane minimums must fit side-by-side along that axis. A split on the SAME
 * axis lays its children out along the axis → the counts SUM; a split on the
 * CROSS axis stacks children perpendicular to the axis (each spans the full axis
 * extent) → the count is the MAX of the children. A leaf is `1`.
 *
 * This is the leaf-count factor behind "bounded by the sum of sibling
 * minimums": the sibling subtree's minimum axis extent is
 * `axisStackedLeafCount(sibling, axis) * minPaneSizePx` (every pane at its
 * minimum, no gutters). A group counts as one pane; a master split counts
 * through its slots.
 */
export function axisStackedLeafCount(node: TilingLayoutNode, axis: TilingSplitAxis): number {
  if (node.kind !== "split") {
    return 1;
  }
  const first: number = axisStackedLeafCount(node.first, axis);
  const second: number = axisStackedLeafCount(node.second, axis);
  return node.axis === axis ? first + second : Math.max(first, second);
}

interface GrowRewriteResult {
  node: TilingLayoutNode;
  containsLeaf: boolean;
}

/**
 * Grow `leafId` to claim the MAXIMUM available space toward `direction`.
 *
 * Walks the ancestor split chain from the leaf to the root. For every ancestor
 * split whose `axis` matches the direction (horizontal for left/right, vertical
 * for up/down) AND where growing in `direction` means enlarging the side the
 * pane sits on, the split's `ratio` is pushed toward the limit so the pane
 * absorbs space, with the shrinking sibling subtree held at its minimum
 * (sibling minimum = its along-axis leaf count × minPaneSizePx)
 * — siblings shrink to minimum, never collapse to zero. Cascading across ALL
 * matching-axis ancestors grows the pane to the layout edge in that direction
 * (bounded by the sum of sibling minimums).
 *
 * Side-to-direction mapping (ratio is the FIRST child's fraction):
 * - `"right"` / `"down"` → the FIRST side grows (push ratio → bounded max).
 * - `"left"` / `"up"` → the SECOND side grows (push ratio → bounded min).
 *
 * Non-matching-axis ancestors are untouched. Unknown id, or no matching-axis
 * ancestor with room, returns the layout unchanged (pure; input never mutated).
 */
export function growLeafToward(
  layout: TilingLayoutNode,
  leafId: string,
  direction: TilingFocusDirection,
  minConstraints: TilingGrowConstraints,
): TilingLayoutNode {
  if (findLeafById(layout, leafId) == null) {
    return layout;
  }

  const matchingAxis: TilingSplitAxis =
    direction === "left" || direction === "right" ? "horizontal" : "vertical";
  const firstSideGrows: boolean = direction === "right" || direction === "down";
  const availableSizePx: number = Math.max(minConstraints.containerSizePx - minConstraints.gapPx, 1);

  // Target ratio for "sibling pinned at its aggregate minimum, growing side takes
  // the rest", then placement's decision with the single-pane minimum on both
  // sides ({@link minClampedRatio}) keeps BOTH the growing pane and its immediate
  // neighbor at/above `minPaneSizePx` and inside the 5 % net.
  const pushedRatio = (siblingSubtree: TilingLayoutNode, growingSideIsFirst: boolean): number => {
    // The sibling's need under the grow reducer's own floors (every pane `minPaneSizePx`, no gutters).
    const siblingMinPx: number = axisStackedLeafCount(siblingSubtree, matchingAxis) * minConstraints.minPaneSizePx;
    const siblingFraction: number = siblingMinPx / availableSizePx;
    const targetRatio: number = growingSideIsFirst ? 1 - siblingFraction : siblingFraction;
    return minClampedRatio(
      targetRatio,
      minConstraints.containerSizePx,
      minConstraints.gapPx,
      minConstraints.minPaneSizePx,
    );
  };

  const rewrite = (node: TilingLayoutNode): GrowRewriteResult => {
    if (node.kind === "leaf") {
      return { node, containsLeaf: node.id === leafId };
    }

    if (node.kind === "group") {
      // A group is one slot keyed by its active member; it has no internal split
      // ratio to push, so it is a terminal of the grow walk like a leaf.
      return { node, containsLeaf: node.activeMemberId === leafId };
    }

    const firstResult: GrowRewriteResult = rewrite(node.first);
    if (firstResult.containsLeaf) {
      let next: TilingSplitNode = { ...node, first: firstResult.node };
      if (node.axis === matchingAxis && firstSideGrows) {
        next = { ...next, ratio: pushedRatio(node.second, true) };
      }
      return { node: next, containsLeaf: true };
    }

    const secondResult: GrowRewriteResult = rewrite(node.second);
    if (secondResult.containsLeaf) {
      let next: TilingSplitNode = { ...node, second: secondResult.node };
      if (node.axis === matchingAxis && !firstSideGrows) {
        next = { ...next, ratio: pushedRatio(node.first, false) };
      }
      return { node: next, containsLeaf: true };
    }

    return { node, containsLeaf: false };
  };

  return rewrite(layout).node;
}
