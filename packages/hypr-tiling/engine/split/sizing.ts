import {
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
import {
  collapseLeafNode,
  demoteSizingAlong,
  expandLeafNode,
  isCollapsedAlong,
} from "./internal-collapse";

function samePaneSizing(
  a: TilingPaneSizing | undefined,
  b: TilingPaneSizing | undefined,
): boolean {
  if (a === b) {
    return true;
  }
  if (a == null || b == null) {
    return false;
  }
  return (
    a.width === b.width &&
    a.widthPx === b.widthPx &&
    a.height === b.height &&
    a.heightPx === b.heightPx
  );
}

function writeLeafSizing(
  node: TilingLayoutNode,
  leafId: string,
  sizing: TilingPaneSizing | undefined,
): TilingLayoutNode {
  if (node.kind === "leaf") {
    if (node.id !== leafId) {
      return node;
    }
    const hasStatic: boolean =
      sizing != null && (sizing.width === "static" || sizing.height === "static");
    const nextSizing: TilingPaneSizing | undefined = hasStatic ? sizing : undefined;
    if (samePaneSizing(node.sizing, nextSizing)) {
      return node;
    }
    return {
      ...node,
      sizing: nextSizing,
    };
  }

  if (node.kind === "group") {
    // A group is a slot; static sizing targeting any of its members pins the
    // GROUP (the slot), mirroring "a group can be static like a leaf".
    const targetsMember: boolean = node.members.some(
      (member: TilingLeafNode): boolean => member.id === leafId,
    );
    if (!targetsMember) {
      return node;
    }
    const hasStatic: boolean =
      sizing != null && (sizing.width === "static" || sizing.height === "static");
    const nextSizing: TilingPaneSizing | undefined = hasStatic ? sizing : undefined;
    if (samePaneSizing(node.sizing, nextSizing)) {
      return node;
    }
    return {
      ...node,
      sizing: nextSizing,
    };
  }

  const nextFirst: TilingLayoutNode = writeLeafSizing(node.first, leafId, sizing);
  const nextSecond: TilingLayoutNode = writeLeafSizing(node.second, leafId, sizing);
  if (nextFirst === node.first && nextSecond === node.second) {
    return node;
  }
  return {
    ...node,
    first: nextFirst,
    second: nextSecond,
  };
}

/**
 * Demote a node's ALONG-the-given-axis static dimension back to flexible while
 * PRESERVING its cross-axis static sizing + px. For a horizontal split the along
 * dimension is `width` (cleared), the cross dimension is `height` (kept); for a
 * vertical split it is the reverse. When the node carries no cross-axis static
 * sizing to preserve it becomes fully flexible (`sizing: undefined`, matching the
 * `setLeafSizing` "no static dims → undefined" convention).
 *
 * A collapsed leaf is demoted only where its collapse cannot be drawn along
 * `axis`. Two paths lead here: the fill rule, for a collapsed leaf with no
 * usable title-bar pin in the dimension it collapsed in (it does not count as
 * collapsed along its split, see {@link normalizeStaticAxisFill}), and the
 * repair's rule for a pin under 1 px (`layout-normalize.ts`). Leaving
 * `collapsed: true` on it would paint a full pane with an emptied body, so it
 * is expanded instead, the way an expand beside a pinned sibling expands
 * ({@link expandLeafNode} yielding along `axis`): its sizing from before the
 * collapse comes back without a pin along `axis`. Exported so
 * `layout-normalize.ts` reuses this one demotion instead of a copy.
 */
export function demoteAlongAxisStatic(
  node: TilingLayoutNode,
  axis: TilingSplitAxis,
): TilingLayoutNode {
  if (node.kind === "leaf" && node.collapsed === true) {
    return expandLeafNode(node, axis);
  }
  if (node.sizing == null) {
    return node;
  }
  return { ...node, sizing: demoteSizingAlong(node.sizing, axis) };
}

/**
 * Re-pin a COLLAPSED leaf's along-axis dimension to the axis of its CURRENT
 * immediate parent split (a collapsed pane's drag). `collapseLeafNode` pins
 * whichever dimension runs ALONG the parent split's axis AT COLLAPSE TIME
 * (`collapsedDimension`) — but a drag re-parent (`insertLeafAdjacent`,
 * `moveLeafToRoot`, `moveLeafToSplitContainer`, or an edge-insert that
 * rewraps the TARGET) always builds its NEW split's axis from the drop
 * placement, independent of the leaf's collapse axis. Left unreconciled, a
 * collapsed leaf dropped into a split with a DIFFERENT axis keeps its STALE
 * pin: `collectLeafFootprints` no longer treats it as along-axis static (the
 * pin is now on the CROSS dimension), so the along axis flexes by ratio while
 * the cross axis still content-sizes to the old chrome extent — a titlebar-
 * sized box floating with dead space below/beside it, instead of a normal
 * collapsed strip. This is the divergence that made collapsed drag behave
 * differently from a flexible pane's drag (which never depends on which axis
 * it lands under).
 *
 * The fix re-collapses the leaf under the new axis, reusing the SAME pinned
 * px (whatever `collapsedExtentPx` was already baked into the stale pin) —
 * expand-then-recollapse is exactly `demoteAlongAxisStatic`'s sibling
 * operation, so collapse truth and geometry stay in sync through every
 * rearrange, not just the initial collapse. A no-op (same reference) when the
 * leaf is not collapsed, is already pinned to the axis-correct dimension, or
 * carries no usable pin to carry over (defensive — unreachable for a leaf
 * `collapseLeafNode` produced).
 * @internal
 */
function reconcileCollapsedLeafAxis(
  leaf: TilingLeafNode,
  parentAxis: TilingSplitAxis,
): TilingLeafNode {
  if (leaf.collapsed !== true) {
    return leaf;
  }
  const expectedDimension: TilingDimension = splitAxisDimension(parentAxis);
  if (leaf.collapsedDimension === expectedDimension) {
    return leaf;
  }
  const currentDimension: TilingDimension = leaf.collapsedDimension ?? expectedDimension;
  const pinPx: number | undefined =
    currentDimension === "width" ? leaf.sizing?.widthPx : leaf.sizing?.heightPx;
  if (pinPx == null || !Number.isFinite(pinPx) || pinPx <= 0) {
    return leaf;
  }
  return collapseLeafNode(expandLeafNode(leaf, null), pinPx, parentAxis);
}

/**
 * Keep every split filling its length, across the whole tree, bottom-up. Two pinned lengths along one axis cannot
 * add up to a container whose size changes, so a split whose two children are both pinned along its axis would open
 * a gap when the container resizes.
 *
 * **A pin is dropped only where two pinned children share a split and neither is a collapsed leaf: the second
 * yields.** It loses its pin along the split and keeps its pin across. A split with a collapsed leaf already fills:
 * the collapsed pane is drawn at its title bar and its sibling takes the rest, pinned or not (a pinned sibling's pin
 * is stored and not drawn, and comes back on expand). So a collapse belongs to its pane, and nothing beside it is
 * demoted. **Two collapsed leaves are the only split that does not fill:** each keeps its title bar and the room
 * left stays empty, a void a press on its divider escapes by expanding both (see `tiling-renderer.tsx`). A leaf
 * counts as collapsed here only along the dimension it collapsed in, after a direct child is re-pinned to the axis
 * it now sits under (`reconcileCollapsedLeafAxis`).
 *
 * Pure and idempotent: a tree that already holds the rule is returned by the same reference. Every writer that can
 * put two pins side by side ends with it: sizing (`setLeafSizing`), collapse (`setLeafCollapsed`), removal and the
 * movers (`removeLeafTile`, `insertLeafAdjacent`, `insertLeafInto`, `moveLeafToRoot`, `moveLeafToSplitContainer`)
 * and the repair.
 */
export function normalizeStaticAxisFill(node: TilingLayoutNode): TilingLayoutNode {
  if (node.kind === "leaf" || node.kind === "group") {
    return node;
  }

  // A collapsed pane's drag: re-pin a DIRECT-CHILD collapsed leaf to the axis it
  // is ACTUALLY under before recursing. A drag re-parent (`insertLeafAdjacent`
  // / `moveLeafTo*`) can land a collapsed leaf under a split whose axis
  // differs from the axis it collapsed under — see `reconcileCollapsedLeafAxis`.
  const reconciledFirst: TilingLayoutNode =
    node.first.kind === "leaf" ? reconcileCollapsedLeafAxis(node.first, node.axis) : node.first;
  const reconciledSecond: TilingLayoutNode =
    node.second.kind === "leaf" ? reconcileCollapsedLeafAxis(node.second, node.axis) : node.second;

  const normalizedFirst: TilingLayoutNode = normalizeStaticAxisFill(reconciledFirst);
  let normalizedSecond: TilingLayoutNode = normalizeStaticAxisFill(reconciledSecond);

  if (
    !isCollapsedAlong(normalizedFirst, node.axis) &&
    !isCollapsedAlong(normalizedSecond, node.axis) &&
    isStaticAlongSplitAxis(normalizedFirst, node.axis) &&
    isStaticAlongSplitAxis(normalizedSecond, node.axis)
  ) {
    normalizedSecond = demoteAlongAxisStatic(normalizedSecond, node.axis);
  }

  if (normalizedFirst === node.first && normalizedSecond === node.second) {
    return node;
  }
  return { ...node, first: normalizedFirst, second: normalizedSecond };
}

/**
 * Immutably set (or clear) the per-dimension `sizing` on a single leaf. Passing
 * `undefined` (or a `sizing` with no static dimensions) leaves the leaf
 * flexible. Used by a per-pane static control. The result is passed
 * through `normalizeStaticAxisFill`: where two pinned children would share a
 * split and neither is collapsed, the second yields its pin along the split
 * (keeping its pin across). Pinning a pane beside a collapsed one keeps the
 * collapse; the pin is stored, and drawn once its neighbour expands.
 */
export function setLeafSizing(
  node: TilingLayoutNode,
  leafId: string,
  sizing: TilingPaneSizing | undefined,
): TilingLayoutNode {
  const written: TilingLayoutNode = writeLeafSizing(node, leafId, sizing);
  return written === node ? node : normalizeStaticAxisFill(written);
}
