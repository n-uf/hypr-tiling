import {
  crossAxisDimension,
  isStaticAlongSplitAxis,
  splitAxisDimension,
} from "../pane-sizing";
import type {
  TilingDimension,
  TilingLayoutNode,
  TilingLeafNode,
  TilingPaneSizing,
  TilingSplitAxis,
} from "../types";

/**
 * `sizing` with its pin along a split on `axis` taken off and its pin across kept: `undefined` where nothing across
 * is pinned (the `setLeafSizing` "no static dimension → undefined" convention).
 * @internal
 */
export function demoteSizingAlong(sizing: TilingPaneSizing, axis: TilingSplitAxis): TilingPaneSizing | undefined {
  const crossDimension: TilingDimension = crossAxisDimension(axis);
  if (sizing[crossDimension] !== "static") {
    return undefined;
  }
  return crossDimension === "width"
    ? { width: "static", widthPx: sizing.widthPx }
    : { height: "static", heightPx: sizing.heightPx };
}

/**
 * Collapse a leaf to titlebar-only (axis-aware): pin the
 * dimension that runs ALONG `parentAxis` — the immediate parent split's axis —
 * STATIC to `collapsedExtentPx` (the chrome/header extent), so the flexible
 * sibling reclaims exactly the space the collapse frees:
 *
 * - parent `vertical` (stacked) → pins `height` (matches the pre-axis-aware
 *   behavior for the common stacked case).
 * - parent `horizontal` (side-by-side) → pins `width`, so the neighbor's `fill`
 *   arm reclaims WIDTH, not a cross-axis height nobody was fighting over.
 *
 * Any pre-existing sizing on the CROSS dimension is preserved (only the
 * along-axis dimension is overwritten). Idempotent: a leaf already collapsed is
 * returned unchanged, so re-collapsing never clobbers the restore snapshot with
 * the collapsed pin.
 * @internal
 */
export function collapseLeafNode(
  leaf: TilingLeafNode,
  collapsedExtentPx: number,
  parentAxis: TilingSplitAxis,
): TilingLeafNode {
  if (leaf.collapsed === true) {
    return leaf;
  }
  const alongDimension: TilingDimension = splitAxisDimension(parentAxis);
  const collapsedSizing: TilingPaneSizing =
    alongDimension === "width"
      ? { ...leaf.sizing, width: "static", widthPx: collapsedExtentPx }
      : { ...leaf.sizing, height: "static", heightPx: collapsedExtentPx };
  const next: TilingLeafNode = {
    ...leaf,
    sizing: collapsedSizing,
    collapsed: true,
    collapsedDimension: alongDimension,
  };
  if (leaf.sizing != null) {
    next.collapsedRestore = leaf.sizing;
  }
  return next;
}

/**
 * Expand a collapsed leaf: the one way a leaf stops being collapsed. It gets back its `collapsedRestore` sizing
 * snapshot (undefined → fully flexible) and loses the `collapsed` / `collapsedRestore` / `collapsedDimension`
 * markers. With `yieldAlong`, the pane yields: a pin along a split on that axis in the snapshot is not restored (its
 * pin across is), because an expand writes nothing but its own pane, and its sibling's pin there stays. Idempotent:
 * an already-expanded leaf is returned unchanged.
 * @internal
 */
export function expandLeafNode(leaf: TilingLeafNode, yieldAlong: TilingSplitAxis | null): TilingLeafNode {
  if (leaf.collapsed !== true) {
    return leaf;
  }
  // Omit the collapse markers via rest-destructure (no `delete` on a typed node).
  const {
    collapsed: _collapsed,
    collapsedRestore,
    collapsedDimension: _collapsedDimension,
    ...rest
  } = leaf;
  if (yieldAlong != null && collapsedRestore != null && collapsedRestore[splitAxisDimension(yieldAlong)] === "static") {
    return { ...rest, sizing: demoteSizingAlong(collapsedRestore, yieldAlong) };
  }
  return { ...rest, sizing: collapsedRestore };
}

/**
 * Whether `node` is a leaf collapsed along a split on `axis`: collapsed, in the dimension that runs along the split.
 * A collapsed leaf left in the other dimension (one with no usable title-bar pin, which
 * `reconcileCollapsedLeafAxis` cannot move) does not count.
 * @internal
 */
export function isCollapsedAlong(node: TilingLayoutNode, axis: TilingSplitAxis): boolean {
  return node.kind === "leaf" && node.collapsed === true && node.collapsedDimension === splitAxisDimension(axis);
}

/**
 * Whether a pane that stops being collapsed beside `sibling`, in a split on `axis`, gives up its own pin along the
 * split: where `sibling` is pinned along it and is not itself collapsed along it, so the two pins cannot both hold.
 * @internal
 */
export function yieldsBeside(sibling: TilingLayoutNode, axis: TilingSplitAxis): boolean {
  return isStaticAlongSplitAxis(sibling, axis) && !isCollapsedAlong(sibling, axis);
}

/** `leaf` without `fields`. @internal */
export function withoutFields(leaf: TilingLeafNode, fields: ReadonlyArray<keyof TilingLeafNode>): TilingLeafNode {
  return Object.fromEntries(
    Object.entries(leaf).filter(([key]): boolean => !fields.includes(key as keyof TilingLeafNode)),
  ) as unknown as TilingLeafNode;
}
