import type {
  TilingGroupNode,
  TilingInsertionOptions,
  TilingLayoutNode,
  TilingLeafNode,
  TilingMovePlacement,
  TilingSplitNode,
  TilingWorkspacePlacement,
} from "../types";
import { extractLeafNode, type ExtractedLeafResult } from "./extract";
import { asGroupMember } from "./internal-slot";
import {
  collectLeavesReadingOrder,
  hasSeatBeside,
  insertLeafAroundTarget,
  insertLeafIntoSplitContainer,
  normalizedInsertionOptions,
  replaceNodeById,
  resolveInsertionAxis,
} from "./internal-tree";
import {
  collectSplitNodes,
  findGroupById,
  findGroupContainingLeaf,
  findLeafById,
} from "./queries";
import { normalizeStaticAxisFill } from "./sizing";

function extractLeafWithOptions(
  layout: TilingLayoutNode,
  sourceLeafId: string,
  options?: Partial<TilingInsertionOptions>,
): { readonly extractedLeaf: TilingLeafNode; readonly nextNode: TilingLayoutNode; readonly normalizedOptions: TilingInsertionOptions } | null {
  const normalizedOptions: TilingInsertionOptions = normalizedInsertionOptions(options);
  const extraction: ExtractedLeafResult = extractLeafNode(layout, sourceLeafId);
  if (extraction.extractedLeaf == null || extraction.nextNode == null) {
    return null;
  }
  return { extractedLeaf: extraction.extractedLeaf, nextNode: extraction.nextNode, normalizedOptions };
}

/** Insert an already-extracted node (`leaf` or `group`) beside `targetLeafId` in `remaining`. @internal */
export function insertNodeAroundSeat(
  layout: TilingLayoutNode,
  remaining: TilingLayoutNode,
  nodeToInsert: TilingLeafNode | TilingGroupNode,
  targetLeafId: string,
  splitId: string,
  placement: TilingMovePlacement,
  normalizedOptions: TilingInsertionOptions,
): TilingLayoutNode {
  if (!hasSeatBeside(remaining, targetLeafId)) {
    return layout;
  }
  const axis: "horizontal" | "vertical" = resolveInsertionAxis(
    remaining,
    targetLeafId,
    placement,
    normalizedOptions,
  );
  return normalizeStaticAxisFill(
    insertLeafAroundTarget(
      remaining,
      targetLeafId,
      nodeToInsert,
      splitId,
      axis,
      placement,
      normalizedOptions.splitRatio,
    ),
  );
}

/**
 * Move `sourceLeafId` adjacent to `targetLeafId`, wrapping them in a new split
 * on the resolved axis with the source on the `placement` side. Unchanged when
 * the source and target are the same, the source cannot be extracted, or the
 * target is not a loose leaf or a group's active member once the source is out.
 */
export function insertLeafAdjacent(
  layout: TilingLayoutNode,
  sourceLeafId: string,
  targetLeafId: string,
  placement: TilingMovePlacement,
  options?: Partial<TilingInsertionOptions>,
): TilingLayoutNode {
  if (sourceLeafId === targetLeafId) {
    return layout;
  }
  const extracted = extractLeafWithOptions(layout, sourceLeafId, options);
  if (extracted == null) {
    return layout;
  }
  return insertNodeAroundSeat(
    layout,
    extracted.nextNode,
    extracted.extractedLeaf,
    targetLeafId,
    `split-${sourceLeafId}-${targetLeafId}-${placement}`,
    placement,
    extracted.normalizedOptions,
  );
}

/**
 * Remove a leaf from the tree and collapse its now-single-child parent split so
 * the leaf's former sibling subtree takes the parent's slot and absorbs the
 * released space — the standard tiling gap-close. Returns a NEW tree (the input
 * is never mutated).
 *
 * Removal + parent collapse reuses the same `extractLeafNode` machinery that
 * `insertLeafAdjacent` / `moveLeafTo*` already rely on; this reducer exposes the
 * gap-closed remainder directly (it is `insertLeafAdjacent` minus the re-insert).
 * It is the pickup step of the Hyprland-style "live" drag: the dragged leaf is
 * detached once on pickup and the remaining tree reflows once to close the gap.
 *
 * Returns the layout UNCHANGED when the leaf id is absent, or when it is the
 * root leaf (a root with no parent cannot be removed without emptying the tree).
 */
export function removeLeafTile(
  layout: TilingLayoutNode,
  leafId: string,
): TilingLayoutNode {
  const extraction: ExtractedLeafResult = extractLeafNode(layout, leafId);
  if (extraction.extractedLeaf == null || extraction.nextNode == null) {
    return layout;
  }
  return normalizeStaticAxisFill(extraction.nextNode);
}

/**
 * Move `sourceLeafId` out to a new root-level split, placing it on the
 * `placement` side alongside the remainder of the tree. Unchanged when the
 * source cannot be extracted.
 */
export function moveLeafToRoot(
  layout: TilingLayoutNode,
  sourceLeafId: string,
  placement: "first" | "second",
  options?: Partial<TilingInsertionOptions>,
): TilingLayoutNode {
  const extracted = extractLeafWithOptions(layout, sourceLeafId, options);
  if (extracted == null) {
    return layout;
  }

  return normalizeStaticAxisFill({
    kind: "split",
    id: `root-move-${sourceLeafId}`,
    axis: extracted.nextNode.kind === "split" ? extracted.nextNode.axis : "horizontal",
    ratio: extracted.normalizedOptions.splitRatio,
    first: placement === "first" ? extracted.extractedLeaf : extracted.nextNode,
    second: placement === "first" ? extracted.nextNode : extracted.extractedLeaf,
  });
}

/**
 * Move `sourceLeafId` into the existing split container `targetSplitId` on the
 * `placement` side. Unchanged when the source cannot be extracted.
 */
export function moveLeafToSplitContainer(
  layout: TilingLayoutNode,
  sourceLeafId: string,
  targetSplitId: string,
  placement: "first" | "second",
  options?: Partial<TilingInsertionOptions>,
): TilingLayoutNode {
  const extracted = extractLeafWithOptions(layout, sourceLeafId, options);
  if (extracted == null) {
    return layout;
  }
  // The container may be unknown, or the split the extraction just collapsed.
  if (!collectSplitNodes(extracted.nextNode).some((split: TilingSplitNode): boolean => split.id === targetSplitId)) {
    return layout;
  }

  return normalizeStaticAxisFill(
    insertLeafIntoSplitContainer(
      extracted.nextNode,
      targetSplitId,
      extracted.extractedLeaf,
      placement,
      extracted.normalizedOptions,
    ),
  );
}

/** The fallback placement when a placement's target is absent from the tree. */
const ROOT_SECOND_PLACEMENT: TilingWorkspacePlacement = { kind: "root", side: "second" };

/**
 * Seat an already-extracted `leaf` into `tree` at `placement` — the insert half
 * of the movers, exposed so a cross-tree move (`moveLeafToWorkspace`) can pair
 * {@link extractLeafNode} on one tree with this on another. Reuses the exact
 * insert bodies of `moveLeafToRoot` (`root`), `insertLeafAdjacent`
 * (`adjacent`), `moveLeafToSplitContainer` (`split-container`) and
 * `addLeafToGroup` (`group`), including their split-id minting, so a same-tree
 * extract + insert produces the tree the mover would. `region` resolves to
 * that `adjacent` path: `left` of the reading-order first leaf (`start`) or
 * `right` of the last (`end`); a group-member neighbour seats beside the
 * group (its `activeMemberId`), not inside it.
 *
 * Total: a `null` tree becomes the bare leaf; a placement whose target id is
 * absent falls back to `{ kind: "root", side: "second" }`. The result is passed
 * through {@link normalizeStaticAxisFill}. `leaf.id` must not already be in
 * `tree` (the caller extracted it, or it comes from another tree).
 *
 * `leaf` may also be a whole tab group: it is seated as one slot (members, order
 * and active tab kept), and a `group` placement merges all its members into the
 * target group.
 */
export function insertLeafInto(
  tree: TilingLayoutNode | null,
  leaf: TilingLeafNode | TilingGroupNode,
  placement: TilingWorkspacePlacement = ROOT_SECOND_PLACEMENT,
  options?: Partial<TilingInsertionOptions>,
): TilingLayoutNode {
  if (tree == null) {
    return leaf;
  }
  const normalizedOptions: TilingInsertionOptions = normalizedInsertionOptions(options);
  switch (placement.kind) {
    case "root":
      return normalizeStaticAxisFill({
        kind: "split",
        id: `root-move-${leaf.id}`,
        axis: tree.kind === "split" ? tree.axis : "horizontal",
        ratio: normalizedOptions.splitRatio,
        first: placement.side === "first" ? leaf : tree,
        second: placement.side === "first" ? tree : leaf,
      });
    case "adjacent": {
      const target: TilingLeafNode | null = findLeafById(tree, placement.targetLeafId);
      const targetGroup: TilingGroupNode | null =
        target == null ? null : findGroupContainingLeaf(tree, placement.targetLeafId);
      // `insertLeafAroundTarget` wraps a GROUP only when the target is its
      // active member; any other member id would leave the leaf unseated.
      const resolvable: boolean =
        target != null &&
        (targetGroup == null || targetGroup.activeMemberId === placement.targetLeafId);
      if (!resolvable) {
        return insertLeafInto(tree, leaf, ROOT_SECOND_PLACEMENT, options);
      }
      const axis: "horizontal" | "vertical" = resolveInsertionAxis(
        tree,
        placement.targetLeafId,
        placement.placement,
        normalizedOptions,
      );
      return normalizeStaticAxisFill(
        insertLeafAroundTarget(
          tree,
          placement.targetLeafId,
          leaf,
          `split-${leaf.id}-${placement.targetLeafId}-${placement.placement}`,
          axis,
          placement.placement,
          normalizedOptions.splitRatio,
        ),
      );
    }
    case "split-container": {
      const split: TilingSplitNode | undefined = collectSplitNodes(tree).find(
        (candidate: TilingSplitNode): boolean => candidate.id === placement.splitId,
      );
      if (split == null) {
        return insertLeafInto(tree, leaf, ROOT_SECOND_PLACEMENT, options);
      }
      return normalizeStaticAxisFill(
        insertLeafIntoSplitContainer(tree, placement.splitId, leaf, placement.side, normalizedOptions),
      );
    }
    case "group": {
      const group: TilingGroupNode | null = findGroupById(tree, placement.groupId);
      if (group == null) {
        return insertLeafInto(tree, leaf, ROOT_SECOND_PLACEMENT, options);
      }
      const joining: ReadonlyArray<TilingLeafNode> =
        leaf.kind === "group" ? leaf.members.map(asGroupMember) : [asGroupMember(leaf)];
      const nextGroup: TilingGroupNode = {
        ...group,
        members: [...group.members, ...joining],
        activeMemberId: leaf.kind === "group" ? leaf.activeMemberId : leaf.id,
      };
      return normalizeStaticAxisFill(replaceNodeById(tree, group.id, nextGroup));
    }
    case "region": {
      const leaves: ReadonlyArray<TilingLeafNode> = collectLeavesReadingOrder(tree);
      const neighbour: TilingLeafNode | undefined =
        placement.region === "start" ? leaves[0] : leaves[leaves.length - 1];
      if (neighbour == null) {
        return insertLeafInto(tree, leaf, ROOT_SECOND_PLACEMENT, options);
      }
      const neighbourGroup: TilingGroupNode | null = findGroupContainingLeaf(tree, neighbour.id);
      // Seat beside the group node (its active member is the adjacent target
      // `insertLeafAroundTarget` accepts), not inside the group.
      const targetLeafId: string = neighbourGroup?.activeMemberId ?? neighbour.id;
      return insertLeafInto(
        tree,
        leaf,
        {
          kind: "adjacent",
          targetLeafId,
          placement: placement.region === "start" ? "left" : "right",
        },
        options,
      );
    }
  }
}
