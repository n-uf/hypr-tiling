import type { TilingStack } from "@n-uf/placement/tiling";
import type {
  TilingGroupNode,
  TilingLayoutNode,
  TilingLeafNode,
} from "../types";

/** The tile a slot shows: a leaf's, or its group's active member's (the first member's, when none is active). */
export function shownTileOf(slot: TilingLeafNode | TilingGroupNode): string {
  if (slot.kind === "leaf") {
    return slot.tileId;
  }
  return (slot.members.find((member: TilingLeafNode): boolean => member.id === slot.activeMemberId) ?? slot.members[0])?.tileId ?? "";
}

/** The leaf carrying `tileId` in `node` (a loose leaf or a group member), or null. */
export function leafOfTile(node: TilingLayoutNode | null, tileId: string): TilingLeafNode | null {
  if (node == null) {
    return null;
  }
  if (node.kind === "leaf") {
    return node.tileId === tileId ? node : null;
  }
  if (node.kind === "group") {
    return node.members.find((member: TilingLeafNode): boolean => member.tileId === tileId) ?? null;
  }
  return leafOfTile(node.first, tileId) ?? leafOfTile(node.second, tileId);
}

/** The leaf carrying `leafId` in `node` (a loose leaf or a group member), or null. */
export function leafOfLeafId(node: TilingLayoutNode, leafId: string): TilingLeafNode | null {
  if (node.kind === "leaf") {
    return node.id === leafId ? node : null;
  }
  if (node.kind === "group") {
    return node.members.find((member: TilingLeafNode): boolean => member.id === leafId) ?? null;
  }
  return leafOfLeafId(node.first, leafId) ?? leafOfLeafId(node.second, leafId);
}

/** The group that has a member carrying `tileId`, or null. */
export function groupOfTile(node: TilingLayoutNode | null, tileId: string): TilingGroupNode | null {
  if (node == null || node.kind === "leaf") {
    return null;
  }
  if (node.kind === "group") {
    return node.members.some((member: TilingLeafNode): boolean => member.tileId === tileId) ? node : null;
  }
  return groupOfTile(node.first, tileId) ?? groupOfTile(node.second, tileId);
}

/** A group as the drag reads a stack: its id, its members' tiles in tab order, and the tile it is drawn as. */
export function stackOfGroup(group: TilingGroupNode): TilingStack<string> {
  return {
    id: group.id,
    members: group.members.map((member: TilingLeafNode): string => member.tileId),
    active: shownTileOf(group),
  };
}

/** `node` with each split `ratios` names (by split id) given that ratio; untouched subtrees are kept by reference. */
export function withSplitRatios(node: TilingLayoutNode, ratios: ReadonlyMap<string, number>): TilingLayoutNode {
  if (node.kind !== "split") {
    return node;
  }
  const first: TilingLayoutNode = withSplitRatios(node.first, ratios);
  const second: TilingLayoutNode = withSplitRatios(node.second, ratios);
  const ratio: number = ratios.get(node.id) ?? node.ratio;
  return first === node.first && second === node.second && ratio === node.ratio ? node : { ...node, first, second, ratio };
}

/** `layout` with the node `from` (by identity) replaced by `to`; the same object when `from` is not in it. */
export function replaceNode(layout: TilingLayoutNode, from: TilingLayoutNode, to: TilingLayoutNode): TilingLayoutNode {
  if (layout === from) {
    return to;
  }
  if (layout.kind !== "split") {
    return layout;
  }
  const first: TilingLayoutNode = replaceNode(layout.first, from, to);
  const second: TilingLayoutNode = replaceNode(layout.second, from, to);
  return first === layout.first && second === layout.second ? layout : { ...layout, first, second };
}

/** `layout` with every group of one member replaced by that member; the same object when it has none. */
export function collapseGroupsOfOne(layout: TilingLayoutNode): TilingLayoutNode {
  if (layout.kind === "group") {
    return layout.members.length === 1 ? layout.members[0]! : layout;
  }
  if (layout.kind !== "split") {
    return layout;
  }
  const first: TilingLayoutNode = collapseGroupsOfOne(layout.first);
  const second: TilingLayoutNode = collapseGroupsOfOne(layout.second);
  return first === layout.first && second === layout.second ? layout : { ...layout, first, second };
}
