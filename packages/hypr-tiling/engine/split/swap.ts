import { isStaticAlongSplitAxis } from "../pane-sizing";
import type {
  TilingLayoutNode,
  TilingLeafNode,
  TilingSplitAxis,
} from "../types";
import { asGroupMember } from "./internal-slot";
import { findLeafById } from "./queries";
import { demoteAlongAxisStatic, normalizeStaticAxisFill } from "./sizing";

/**
 * The tree with each leaf named in `arriving` (by the id of the leaf it replaces) put in that leaf's place whole: in a
 * split, as it is; in a group, as a member ({@link asGroupMember}), and the group's active member stays the one in
 * the active member's place.
 */
function tradeLeaves(node: TilingLayoutNode, arriving: ReadonlyMap<string, TilingLeafNode>): TilingLayoutNode {
  if (node.kind === "leaf") {
    return arriving.get(node.id) ?? node;
  }
  if (node.kind === "group") {
    if (!node.members.some((member: TilingLeafNode): boolean => arriving.has(member.id))) {
      return node;
    }
    const members: ReadonlyArray<TilingLeafNode> = node.members.map((member: TilingLeafNode): TilingLeafNode => {
      const pane: TilingLeafNode | undefined = arriving.get(member.id);
      return pane == null ? member : asGroupMember(pane);
    });
    return { ...node, members, activeMemberId: arriving.get(node.activeMemberId)?.id ?? node.activeMemberId };
  }
  return { ...node, first: tradeLeaves(node.first, arriving), second: tradeLeaves(node.second, arriving) };
}

/**
 * A pane that arrives in a split beside a neighbour pinned along it gives up its own pin along the split (its pin
 * across stays), as a pane that expands beside one does: the two pins cannot both hold, and the neighbour was there
 * first. A collapsed pane on either side lets both pins rest (see {@link normalizeStaticAxisFill}).
 */
function arriveBeside(
  child: TilingLayoutNode,
  sibling: TilingLayoutNode,
  axis: TilingSplitAxis,
  arrived: ReadonlySet<string>,
): TilingLayoutNode {
  if (child.kind !== "leaf" || !arrived.has(child.id) || child.collapsed === true) {
    return child;
  }
  if (sibling.kind === "leaf" && sibling.collapsed === true) {
    return child;
  }
  return isStaticAlongSplitAxis(child, axis) && isStaticAlongSplitAxis(sibling, axis)
    ? demoteAlongAxisStatic(child, axis)
    : child;
}

/** {@link arriveBeside} at every split of `node`, bottom-up. */
function settleArrivedPins(node: TilingLayoutNode, arrived: ReadonlySet<string>): TilingLayoutNode {
  if (node.kind !== "split") {
    return node;
  }
  const first: TilingLayoutNode = settleArrivedPins(node.first, arrived);
  const second: TilingLayoutNode = settleArrivedPins(node.second, arrived);
  const settledFirst: TilingLayoutNode = arriveBeside(first, second, node.axis, arrived);
  const settledSecond: TilingLayoutNode = arriveBeside(second, settledFirst, node.axis, arrived);
  if (settledFirst === node.first && settledSecond === node.second) {
    return node;
  }
  return { ...node, first: settledFirst, second: settledSecond };
}

/**
 * Swap two panes: each leaf goes to the other's place whole, so everything the pane owns goes with it (its leaf id,
 * tile, `minBBoxPx`, `resizeFloor`, `sizing` pin and collapse, and any field added later), and everything the place
 * owns stays (each split keeps its ratio, axis, gap and floor). Unchanged when the ids are equal or either leaf is
 * missing.
 *
 * What depends on the place is worked out again where each pane lands:
 * - **A collapsed pane stays collapsed**, along its new parent's axis (`collapsedDimension` is read from the new
 *   parent), and keeps what it expands to (`collapsedRestore`).
 * - **A pin is a size in a dimension.** It is read along the split it lies along; under a split of the other axis it
 *   waits, and applies again when the pane is swapped back.
 * - **A pane that lands in a tab group** gives up its slot state there (its sizing and collapse: the group is the
 *   slot) and keeps the rest; the group's active member stays the one in that place.
 * - **A pane that lands beside a pane pinned along the same split** gives up its pin along the split (its pin across
 *   stays), as an expand beside one does.
 *
 * So swapping the same two panes twice gives the tree back, across axes too, except where one of these last two
 * took a pin or a collapse.
 */
export function swapLeafTiles(
  node: TilingLayoutNode,
  firstLeafId: string,
  secondLeafId: string,
): TilingLayoutNode {
  if (firstLeafId === secondLeafId) {
    return node;
  }

  const firstLeaf: TilingLeafNode | null = findLeafById(node, firstLeafId);
  const secondLeaf: TilingLeafNode | null = findLeafById(node, secondLeafId);

  if (firstLeaf == null || secondLeaf == null) {
    return node;
  }

  const traded: TilingLayoutNode = tradeLeaves(
    node,
    new Map<string, TilingLeafNode>([
      [firstLeafId, secondLeaf],
      [secondLeafId, firstLeaf],
    ]),
  );
  return normalizeStaticAxisFill(settleArrivedPins(traded, new Set<string>([firstLeafId, secondLeafId])));
}
