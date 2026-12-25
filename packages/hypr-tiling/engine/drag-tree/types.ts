import type {
  TilingGroupNode,
  TilingLayoutNode,
  TilingLeafNode,
} from "../types";

/**
 * hypr-tiling's tree as `@n-uf/placement/tiling`'s drag reads and changes it: the layout tree and its own reducers,
 * behind the library's `TilingTree` adapter. The library owns the drag's rules (what is released, which tree each
 * change takes, home, the refusals, the one layout per held place); this module only answers in hypr-tiling's terms.
 *
 * - **Keys are tile ids.** A pane is the tile a slot shows: a leaf's tile, or a group's active member's. A swap
 *   trades the two leaves whole (`swapLeafTiles`): each pane goes with its leaf id, floors, pin and collapse, the
 *   partner lands in the subject's old slot, and every split keeps its ratio. A stack is a group, its members their
 *   tiles.
 * - **The tree carries what a release took out.** `release` takes the subject's node out of the layout and keeps it
 *   as `loose`, so `beside` and `join` can place that same node (its leaf ids, sizing, the group whole) with the
 *   existing reducers. A lift tree has nothing loose. A subject that is the whole layout leaves `layout: null`.
 * - **Geometry is the renderer's.** `split` is the mapping the renderer lays out (`foldSplitOf`, one per layout node,
 *   shared with the renderer's), {@link tilingDragSplitOptions} the same sizing and floors, read off the node each
 *   mapped child stands for, and with `config.fold` on the drag lays every layout out with the renderer's fold
 *   ({@link createLayoutTilingDrag}): what the drag hits and judges is what is drawn, folded or not.
 *
 * @internal
 */
export interface TilingDragTree {
  /** The layout tree, or null when a release took its only slot. */
  readonly layout: TilingLayoutNode | null;
  /** The node a release took out and nothing has placed yet: the subject's leaf, or its whole group. */
  readonly loose?: TilingLeafNode | TilingGroupNode;
}

/**
 * Whether two layout trees are the same tree: the same object, or equal node for node (a host may hand back an equal
 * tree as a new object). Compared by value only when the objects differ.
 * @internal
 */
export function sameLayoutTree(a: TilingLayoutNode, b: TilingLayoutNode): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}
