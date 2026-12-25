import type { TilingLeafNode } from "../types";
import { withoutFields } from "./internal-collapse";

/**
 * What a leaf's place decides rather than the pane: the dimension a collapsed pane is collapsed in, which is the one
 * along its parent split. A swap, a drop beside and a join move every other field of a leaf with its pane (its id,
 * tile, `minBBoxPx`, `resizeFloor`, pin and collapse, and any field added later), and work this one out again where
 * the pane lands.
 * @internal
 */
export const TILING_LEAF_PLACE_FIELDS = ["collapsedDimension"] as const;

/**
 * The slot state a pane gives up while it is a member of a tab group: the group is the slot, so the group's sizing is
 * the one drawn and a member is never collapsed on its own. Every other field of the leaf (its id, tile, `minBBoxPx`,
 * `resizeFloor`) goes into the group with it and comes out with it.
 * @internal
 */
export const TILING_GROUP_MEMBER_DROPPED_FIELDS = ["sizing", "collapsed", "collapsedRestore", "collapsedDimension"] as const;

/**
 * A pane's own state as it goes from place to place: the leaf without {@link TILING_LEAF_PLACE_FIELDS}, and, for a
 * collapsed pane, with its own sizing (`collapsedRestore`) in place of the title-bar pin its place gives it. Two
 * leaves with the same own state are the same pane wherever each sits.
 * @internal
 */
export function paneOwnState(leaf: TilingLeafNode): TilingLeafNode {
  const own: TilingLeafNode = withoutFields(leaf, TILING_LEAF_PLACE_FIELDS);
  if (leaf.collapsed !== true) {
    return own;
  }
  const { sizing: _placePin, ...rest } = own;
  return leaf.collapsedRestore != null ? { ...rest, sizing: leaf.collapsedRestore } : rest;
}

/**
 * The fields that name a leaf rather than belong to its pane. Every other field of a leaf is the pane's own
 * ({@link paneOwnedFields}) and goes where the pane goes: a swap, a join, and a layout that normalize rebuilds.
 * @internal
 */
export const TILING_LEAF_IDENTITY_FIELDS = ["kind", "id", "tileId"] as const;

/** The pane-owned fields `leaf` sets: every field but {@link TILING_LEAF_IDENTITY_FIELDS}. @internal */
export function paneOwnedFields(leaf: TilingLeafNode): Partial<TilingLeafNode> {
  return withoutFields(leaf, TILING_LEAF_IDENTITY_FIELDS);
}
