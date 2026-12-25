import { decideSplit } from "@n-uf/placement/tiling";
import { storedRatio } from "../leaf-geometry";
import type {
  TilingGroupNode,
  TilingInsertionOptions,
  TilingLayoutNode,
  TilingLeafNode,
  TilingMovePlacement,
  TilingSplitNode,
} from "../types";

/** Soft structural bounds for master-ratio nudges / insertion defaults. */
const MIN_RATIO: number = 0.05;
const MAX_RATIO: number = 0.95;

const DEFAULT_INSERTION_OPTIONS: TilingInsertionOptions = {
  preserveParentSplitAxis: true,
  splitRatio: 0.5,
};

/** Clamp a ratio to the soft structural bounds `[0.05, 0.95]`; NaN/∞ → 0.5. @internal */
export function clampRatio(value: number): number {
  if (!Number.isFinite(value)) {
    return 0.5;
  }

  return Math.min(Math.max(value, MIN_RATIO), MAX_RATIO);
}

/**
 * Find the split with `splitId` and rewrite it via `rewrite`, returning the SAME
 * reference when nothing changes (so a no-op never re-renders downstream). The
 * shared spine for the master/stack layout-mode reducers — mirrors the
 * find-by-id recursion `updateSplitRatio` / `toggleSplitAxis` use, but factored
 * so each master reducer states only its per-split transform.
 * @internal
 */
export function rewriteSplitById(
  node: TilingLayoutNode,
  splitId: string,
  rewrite: (split: TilingSplitNode) => TilingSplitNode,
): TilingLayoutNode {
  if (node.kind === "leaf" || node.kind === "group") {
    return node;
  }
  if (node.id === splitId) {
    return rewrite(node);
  }
  const first: TilingLayoutNode = rewriteSplitById(node.first, splitId, rewrite);
  const second: TilingLayoutNode = rewriteSplitById(node.second, splitId, rewrite);
  if (first === node.first && second === node.second) {
    return node;
  }
  return { ...node, first, second };
}

/**
 * A ratio toward `target` that keeps both sides at or above `minPaneSizePx`, as placement decides a split whose
 * sides each need that much (the 5 % net on): `decideSplit` in a container of `containerSizePx` with `gapPx` between
 * the sides. Where both minimums don't fit, the room is shared in proportion to them.
 * @internal
 */
export function minClampedRatio(
  target: number,
  containerSizePx: number,
  gapPx: number,
  minPaneSizePx: number,
): number {
  const need: number = Math.max(0, minPaneSizePx);
  return decideSplit(containerSizePx, gapPx, storedRatio(target), { need }, { need }).ratio;
}

/** Immediate parent split of a bare leaf, or `null` for a root / grouped / absent leaf. @internal */
export function parentSplitForLeaf(
  node: TilingLayoutNode,
  leafId: string,
): TilingSplitNode | null {
  if (node.kind === "leaf" || node.kind === "group") {
    return null;
  }

  if (
    (node.first.kind === "leaf" && node.first.id === leafId) ||
    (node.second.kind === "leaf" && node.second.id === leafId)
  ) {
    return node;
  }

  return parentSplitForLeaf(node.first, leafId) ?? parentSplitForLeaf(node.second, leafId);
}

/**
 * Every leaf of a tree in reading order (group members in tab order) — the
 * same flatten `queryWorkspaceSet(set).leafIds` returns. Used by `region`
 * placement to pick the first / last neighbour.
 * @internal
 */
export function collectLeavesReadingOrder(tree: TilingLayoutNode): ReadonlyArray<TilingLeafNode> {
  if (tree.kind === "leaf") {
    return [tree];
  }
  if (tree.kind === "group") {
    return tree.members;
  }
  return [...collectLeavesReadingOrder(tree.first), ...collectLeavesReadingOrder(tree.second)];
}

/** Normalize partial insertion options with defaults and clamped ratio. @internal */
export function normalizedInsertionOptions(
  options?: Partial<TilingInsertionOptions>,
): TilingInsertionOptions {
  const safeRatio: number = clampRatio(options?.splitRatio ?? DEFAULT_INSERTION_OPTIONS.splitRatio);
  return {
    preserveParentSplitAxis:
      options?.preserveParentSplitAxis ?? DEFAULT_INSERTION_OPTIONS.preserveParentSplitAxis,
    splitRatio: safeRatio,
  };
}

function inferredAxisFromPlacement(placement: TilingMovePlacement): "horizontal" | "vertical" {
  if (placement === "left" || placement === "right") {
    return "horizontal";
  }
  return "vertical";
}

/** Resolve the split axis when inserting beside `targetLeafId`. @internal */
export function resolveInsertionAxis(
  layout: TilingLayoutNode,
  targetLeafId: string,
  placement: TilingMovePlacement,
  options: TilingInsertionOptions,
): "horizontal" | "vertical" {
  if (!options.preserveParentSplitAxis) {
    return inferredAxisFromPlacement(placement);
  }

  const parentSplit: TilingSplitNode | null = parentSplitForLeaf(layout, targetLeafId);
  if (parentSplit == null) {
    return inferredAxisFromPlacement(placement);
  }
  return parentSplit.axis;
}

function buildSplitNodeWithPlacement(
  targetNode: TilingLayoutNode,
  insertedLeafNode: TilingLayoutNode,
  splitId: string,
  axis: "horizontal" | "vertical",
  placement: TilingMovePlacement,
  ratio: number,
): TilingSplitNode {
  const placeInsertedFirst: boolean = placement === "left" || placement === "top";
  const firstNode: TilingLayoutNode = placeInsertedFirst ? insertedLeafNode : targetNode;
  const secondNode: TilingLayoutNode = placeInsertedFirst ? targetNode : insertedLeafNode;

  return {
    kind: "split",
    id: splitId,
    axis,
    ratio,
    first: firstNode,
    second: secondNode,
  };
}

/**
 * Whether {@link insertLeafAroundTarget} can seat a node beside `targetLeafId`
 * in `node`: a loose leaf with that id, or a group whose active member it is.
 * A mover checks this on the tree it extracted from, so a target it can't
 * reach leaves the layout as it was instead of losing the moved node.
 * @internal
 */
export function hasSeatBeside(node: TilingLayoutNode, targetLeafId: string): boolean {
  if (node.kind === "leaf") {
    return node.id === targetLeafId;
  }
  if (node.kind === "group") {
    return node.activeMemberId === targetLeafId;
  }
  return hasSeatBeside(node.first, targetLeafId) || hasSeatBeside(node.second, targetLeafId);
}

/** Wrap the loose leaf or active-member group `targetLeafId` in a split with `insertedLeafNode`. @internal */
export function insertLeafAroundTarget(
  node: TilingLayoutNode,
  targetLeafId: string,
  insertedLeafNode: TilingLayoutNode,
  splitId: string,
  axis: "horizontal" | "vertical",
  placement: TilingMovePlacement,
  ratio: number,
): TilingLayoutNode {
  if (node.kind === "leaf") {
    if (node.id !== targetLeafId) {
      return node;
    }
    return buildSplitNodeWithPlacement(
      node,
      insertedLeafNode,
      splitId,
      axis,
      placement,
      ratio,
    );
  }

  if (node.kind === "group") {
    // A group is a slot keyed by its active member; an edge-insert that targets
    // the group (the renderer passes the active member id) wraps the WHOLE group
    // in a split so the inserted leaf lands beside the group, not inside it.
    if (node.activeMemberId !== targetLeafId) {
      return node;
    }
    return buildSplitNodeWithPlacement(
      node,
      insertedLeafNode,
      splitId,
      axis,
      placement,
      ratio,
    );
  }

  return {
    ...node,
    first: insertLeafAroundTarget(
      node.first,
      targetLeafId,
      insertedLeafNode,
      splitId,
      axis,
      placement,
      ratio,
    ),
    second: insertLeafAroundTarget(
      node.second,
      targetLeafId,
      insertedLeafNode,
      splitId,
      axis,
      placement,
      ratio,
    ),
  };
}

/** Insert a leaf or group into a split container's `first` or `second` branch. @internal */
export function insertLeafIntoSplitContainer(
  node: TilingLayoutNode,
  targetSplitId: string,
  insertedLeafNode: TilingLeafNode | TilingGroupNode,
  placement: "first" | "second",
  options: TilingInsertionOptions,
): TilingLayoutNode {
  if (node.kind === "leaf" || node.kind === "group") {
    return node;
  }

  if (node.id === targetSplitId) {
    const existingBranch: TilingLayoutNode = placement === "first" ? node.first : node.second;
    const newBranch: TilingLayoutNode = {
      kind: "split",
      id: `${targetSplitId}-insert-${insertedLeafNode.id}`,
      axis: node.axis,
      ratio: options.splitRatio,
      first: placement === "first" ? insertedLeafNode : existingBranch,
      second: placement === "first" ? existingBranch : insertedLeafNode,
    };

    return {
      ...node,
      first: placement === "first" ? newBranch : node.first,
      second: placement === "first" ? node.second : newBranch,
    };
  }

  return {
    ...node,
    first: insertLeafIntoSplitContainer(node.first, targetSplitId, insertedLeafNode, placement, options),
    second: insertLeafIntoSplitContainer(node.second, targetSplitId, insertedLeafNode, placement, options),
  };
}

/**
 * Replace the node whose `id === targetId` (leaf, split, or group) with
 * `replacement`, returning the SAME reference when the id is absent. The generic
 * by-id node rewrite the group reducers use to swap a slot in place (a leaf →
 * group, a group → split chain, …) without touching the rest of the tree.
 * @internal
 */
export function replaceNodeById(
  node: TilingLayoutNode,
  targetId: string,
  replacement: TilingLayoutNode,
): TilingLayoutNode {
  if (node.id === targetId) {
    return replacement;
  }
  if (node.kind === "leaf" || node.kind === "group") {
    return node;
  }
  const first: TilingLayoutNode = replaceNodeById(node.first, targetId, replacement);
  const second: TilingLayoutNode = replaceNodeById(node.second, targetId, replacement);
  if (first === node.first && second === node.second) {
    return node;
  }
  return { ...node, first, second };
}
