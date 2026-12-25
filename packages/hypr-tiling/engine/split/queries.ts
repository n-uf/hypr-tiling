import { neighbor } from "@n-uf/placement/tiling";
import { collectNormalizedLeafFootprints, type TilingLeafFootprint, type TilingRect } from "../leaf-geometry";
import type {
  TilingFocusDirection,
  TilingGroupNode,
  TilingLayoutNode,
  TilingLeafNode,
  TilingSplitNode,
} from "../types";
import { parentSplitForLeaf } from "./internal-tree";

/** Find the leaf with id `leafId` anywhere in the tree (including inside a group), or `null`. */
export function findLeafById(
  node: TilingLayoutNode,
  leafId: string,
): TilingLeafNode | null {
  if (node.kind === "leaf") {
    return node.id === leafId ? node : null;
  }

  if (node.kind === "group") {
    return node.members.find((member: TilingLeafNode): boolean => member.id === leafId) ?? null;
  }

  return findLeafById(node.first, leafId) ?? findLeafById(node.second, leafId);
}

/** Every split node in the tree (depth-first, reading order). */
export function collectSplitNodes(node: TilingLayoutNode): ReadonlyArray<TilingSplitNode> {
  if (node.kind === "leaf" || node.kind === "group") {
    return [];
  }

  return [node, ...collectSplitNodes(node.first), ...collectSplitNodes(node.second)];
}

/**
 * The leaf ids the OUTER layout sees: a leaf contributes its id; a group
 * contributes ONLY its active member id (the group presents as one pane to the
 * outer layout — pane-cycle / jump / directional focus see the active member).
 * Use `readGroupMemberIds` / `collectGroups` to enumerate ALL members for tab UI.
 */
export function readLeafNodeIds(node: TilingLayoutNode): ReadonlyArray<string> {
  if (node.kind === "leaf") {
    return [node.id];
  }

  if (node.kind === "group") {
    return [node.activeMemberId];
  }

  return [...readLeafNodeIds(node.first), ...readLeafNodeIds(node.second)];
}

/** Every group in the tree (depth-first, reading order) — the tab-strip source. */
export function collectGroups(node: TilingLayoutNode): ReadonlyArray<TilingGroupNode> {
  if (node.kind === "leaf") {
    return [];
  }

  if (node.kind === "group") {
    return [node];
  }

  return [...collectGroups(node.first), ...collectGroups(node.second)];
}

/** All member ids of every group (for whole-tree member enumeration). */
export function readGroupMemberIds(node: TilingLayoutNode): ReadonlyArray<string> {
  return collectGroups(node).flatMap((group: TilingGroupNode): ReadonlyArray<string> =>
    group.members.map((member: TilingLeafNode): string => member.id),
  );
}

/**
 * Flatten a layout tree to the tile ids it renders, in reading order (group
 * members reported in tab order). Handy for driving tile-order-dependent UI
 * (e.g. a tab strip or an external index).
 */
export function tileOrderByLeafId(node: TilingLayoutNode): ReadonlyArray<string> {
  if (node.kind === "leaf") {
    return [node.tileId];
  }

  if (node.kind === "group") {
    // Every grouped tile still exists in the layout (the group only changes how
    // they share a slot), so all member tiles are reported in tab order.
    return node.members.map((member: TilingLeafNode): string => member.tileId);
  }

  return [...tileOrderByLeafId(node.first), ...tileOrderByLeafId(node.second)];
}

/**
 * A read-only structural view of a {@link TilingLayoutNode} tree, aggregating
 * the queries an app typically needs to drive layout-aware UI (shortcut chips,
 * pane counters, directional focus) without walking the tree by hand or
 * reaching for the low-level `./engine` walkers.
 *
 * @public
 */
export interface TilingLayoutQuery {
  /**
   * The leaf ids the OUTER layout sees, in reading order — a leaf contributes
   * its id; a group contributes ONLY its active member id (the group presents
   * as one pane to the outer layout).
   *
   * Not the pane numbering: it reads the layout alone, so a group gives its
   * shown tab even while another of its members is maximized. Number panes
   * with `readNumberedPaneIds(layout, maximizedLeafId)`.
   */
  readonly leafIds: ReadonlyArray<string>;
  /**
   * The tile ids the tree renders, in reading order (group members reported in
   * tab order). Drives tile-order-dependent UI such as a tab strip.
   */
  readonly tileOrder: ReadonlyArray<string>;
  /** Every group in the tree (depth-first, reading order) — the tab-strip source. */
  readonly groups: ReadonlyArray<TilingGroupNode>;
  /** Every split node in the tree (depth-first, reading order). */
  readonly splits: ReadonlyArray<TilingSplitNode>;
  /** Whether any split node is in `"master"` layout mode. */
  readonly hasMasterSplit: boolean;
  /**
   * The leaf id reached from `fromLeafId` in the given `direction` (spatial
   * neighbor by pane geometry), or `null` when there is no pane that way.
   */
  readonly neighborLeafId: (
    fromLeafId: string,
    direction: TilingFocusDirection,
  ) => string | null;
}

/**
 * Build a read-only {@link TilingLayoutQuery} over `layout`. The single
 * higher-level layout-inspection helper on the public API: it composes the
 * low-level tree walkers (which stay on the `./engine` escape hatch) into the
 * leaf/tile/group/split views and directional-neighbor lookup an app needs to
 * render layout-aware controls.
 *
 * @example
 * Inspect the tree you own in state — count panes, list groups, or find a
 * directional neighbor — without walking it by hand:
 *
 * ```ts
 * import { queryTilingLayout, type TilingLayoutNode } from "@n-uf/hypr-tiling";
 *
 * function paneCount(layout: TilingLayoutNode): number {
 *   return queryTilingLayout(layout).leafIds.length;
 * }
 *
 * const query = queryTilingLayout(layout);
 * const rightOfFocus = query.neighborLeafId(focusedLeafId, "right");
 * ```
 *
 * @public
 */
export function queryTilingLayout(layout: TilingLayoutNode): TilingLayoutQuery {
  const splits: ReadonlyArray<TilingSplitNode> = collectSplitNodes(layout);
  return {
    leafIds: readLeafNodeIds(layout),
    tileOrder: tileOrderByLeafId(layout),
    groups: collectGroups(layout),
    splits,
    hasMasterSplit: splits.some(
      (split: TilingSplitNode): boolean => split.layoutMode === "master",
    ),
    neighborLeafId: (
      fromLeafId: string,
      direction: TilingFocusDirection,
    ): string | null => findLeafByDirection(layout, fromLeafId, direction),
  };
}

/** The group that contains `leafId` as a member, or `null`. */
export function findGroupContainingLeaf(
  node: TilingLayoutNode,
  leafId: string,
): TilingGroupNode | null {
  return (
    collectGroups(node).find((group: TilingGroupNode): boolean =>
      group.members.some((member: TilingLeafNode): boolean => member.id === leafId),
    ) ?? null
  );
}

/** Find a group node by its id. */
export function findGroupById(
  node: TilingLayoutNode,
  groupId: string,
): TilingGroupNode | null {
  return collectGroups(node).find((group: TilingGroupNode): boolean => group.id === groupId) ?? null;
}

/** The slot node carrying `leafId`: its group when it is a group member, else the leaf. */
export function slotNodeOfLeaf(
  layout: TilingLayoutNode,
  leafId: string,
): TilingLeafNode | TilingGroupNode | null {
  return findGroupContainingLeaf(layout, leafId) ?? findLeafById(layout, leafId);
}

/**
 * Structural validity check for a layout tree — the commit-time backstop that
 * guarantees a drag never persists a corrupt tree (orphaned / duplicated /
 * empty-id leaf, missing split child, NaN ratio). Pure + recursive:
 *
 * - every leaf has a non-empty `id` and `tileId`;
 * - every split has BOTH children present and individually valid, with a finite
 *   `ratio` in the closed interval `[0, 1]` (what `updateSplitRatio` stores);
 * - NO leaf id appears more than once across the whole tree (the single-instance
 *   invariant at the data layer — a duplicated dragged leaf is exactly the
 *   class of bug this rejects);
 * - NO `tileId` appears more than once (at most one tile per slot — two leaves
 *   claiming the same host tile leaves another tile unplaced / void).
 *
 * The renderer calls this on the derived candidate BEFORE `onLayoutChange`; an
 * invalid tree is refused (the drag falls back to cancel) so a broken commit can
 * never reach consumer state.
 */
export function isStructurallyValidLayout(node: TilingLayoutNode): boolean {
  const seenLeafIds = new Set<string>();
  const seenTileIds = new Set<string>();

  function walk(current: TilingLayoutNode): boolean {
    if (current.kind === "leaf") {
      if (current.id.length === 0 || current.tileId.length === 0) {
        return false;
      }
      if (seenLeafIds.has(current.id) || seenTileIds.has(current.tileId)) {
        return false;
      }
      seenLeafIds.add(current.id);
      seenTileIds.add(current.tileId);
      return true;
    }
    if (current.kind === "group") {
      // A group needs ≥1 member, a non-empty id, every member a valid leaf with a
      // unique id, and `activeMemberId` present among the members.
      if (current.id.length === 0 || current.members.length === 0) {
        return false;
      }
      const memberIds = new Set<string>();
      for (const member of current.members) {
        if (!walk(member)) {
          return false;
        }
        memberIds.add(member.id);
      }
      return memberIds.has(current.activeMemberId);
    }
    if (current.first == null || current.second == null) {
      return false;
    }
    // The closed unit interval `updateSplitRatio` stores (a size-out drag can store 0 or 1).
    if (!Number.isFinite(current.ratio) || current.ratio < 0 || current.ratio > 1) {
      return false;
    }
    return walk(current.first) && walk(current.second);
  }

  return walk(node);
}

/**
 * The subtree that gets promoted into a leaf's vacated cell when that leaf is
 * extracted by `insertLeafAdjacent` / `moveLeafTo*`.
 *
 * When a leaf is removed from its parent split, `extractLeafNode` collapses the
 * parent and the leaf's former sibling branch takes the parent's slot, absorbing
 * the released space. That sibling branch is the "successor" of the extracted
 * leaf. Returns `null` for a root leaf (no parent) or an unknown id.
 */
export function siblingSubtreeForLeaf(
  node: TilingLayoutNode,
  leafId: string,
): TilingLayoutNode | null {
  const parentSplit: TilingSplitNode | null = parentSplitForLeaf(node, leafId);
  if (parentSplit == null) {
    return null;
  }
  const firstIsLeaf: boolean = parentSplit.first.kind === "leaf" && parentSplit.first.id === leafId;
  return firstIsLeaf ? parentSplit.second : parentSplit.first;
}

/**
 * Id of the nearest focusable leaf from `fromLeafId` in the given spatial
 * `direction` (geometric nearest-neighbour over the laid-out rectangles), or
 * `null` when no leaf lies that way. Powers directional keyboard focus.
 *
 * Placement's `neighbor` over the layout in a unit square
 * (`collectNormalizedLeafFootprints`): a candidate's center must lie strictly
 * on the asked side; the score is the center distance along the direction plus
 * a quarter of the distance across it, plus 100 with no overlap across; the
 * lowest wins, ties to the first in reading order. In the unit square the px
 * floors cannot fit, so every split lays out at 0.5 and stored ratios do not
 * steer focus. Panes are keyed by their place in reading order, so a tree that
 * repeats a leaf id searches from its first occurrence and never lands on
 * another occurrence of it.
 */
export function findLeafByDirection(
  layout: TilingLayoutNode,
  fromLeafId: string,
  direction: TilingFocusDirection,
): string | null {
  const footprints: ReadonlyArray<TilingLeafFootprint> = collectNormalizedLeafFootprints(layout);
  const from: number = footprints.findIndex((footprint: TilingLeafFootprint): boolean => footprint.leafId === fromLeafId);
  if (from < 0) {
    return null;
  }
  const rects: Map<number, TilingRect> = new Map<number, TilingRect>();
  footprints.forEach((footprint: TilingLeafFootprint, index: number): void => {
    if (index === from || footprint.leafId !== fromLeafId) {
      rects.set(index, { x: footprint.left, y: footprint.top, width: footprint.width, height: footprint.height });
    }
  });
  const nearest: number | null = neighbor(rects, from, direction);
  return nearest == null ? null : (footprints[nearest]?.leafId ?? null);
}
