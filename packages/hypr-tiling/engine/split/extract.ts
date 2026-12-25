import type {
  TilingLayoutNode,
  TilingLeafNode,
} from "../types";

/**
 * The result of {@link extractLeafNode}: the gap-closed remainder (`null` when
 * the extracted leaf was the whole tree) and the leaf that was pulled out
 * (`null` when `leafId` was absent — then `nextNode` is the input by reference).
 */
export interface ExtractedLeafResult {
  nextNode: TilingLayoutNode | null;
  extractedLeaf: TilingLeafNode | null;
}

/**
 * Pull `leafId` out of the tree and collapse its parent (the sibling branch
 * takes the parent's slot). A group member is pulled from its group, which
 * collapses to its bare leaf at one member. The extract half every mover
 * (`insertLeafAdjacent`, `moveLeafTo*`, `removeLeafTile`, `addLeafToGroup`)
 * and the workspace-set ops share. Pure; does NOT run
 * {@link normalizeStaticAxisFill} — the caller does once it has re-seated.
 */
export function extractLeafNode(node: TilingLayoutNode, leafId: string): ExtractedLeafResult {
  if (node.kind === "leaf") {
    if (node.id !== leafId) {
      return { nextNode: node, extractedLeaf: null };
    }
    return { nextNode: null, extractedLeaf: node };
  }

  if (node.kind === "group") {
    const index: number = node.members.findIndex(
      (member: TilingLeafNode): boolean => member.id === leafId,
    );
    if (index === -1) {
      return { nextNode: node, extractedLeaf: null };
    }
    const extractedLeaf: TilingLeafNode = node.members[index];
    const remaining: ReadonlyArray<TilingLeafNode> = node.members.filter(
      (_member: TilingLeafNode, memberIndex: number): boolean => memberIndex !== index,
    );
    // Sole member extracted → the group empties; the caller collapses the parent
    // split exactly as it would for a removed root leaf.
    if (remaining.length === 0) {
      return { nextNode: null, extractedLeaf };
    }
    // One member left → a group of one is degenerate; collapse to the bare leaf.
    if (remaining.length === 1) {
      return { nextNode: remaining[0], extractedLeaf };
    }
    const activeMemberId: string =
      node.activeMemberId === leafId
        ? remaining[Math.min(index, remaining.length - 1)].id
        : node.activeMemberId;
    return { nextNode: { ...node, members: remaining, activeMemberId }, extractedLeaf };
  }

  const firstExtraction: ExtractedLeafResult = extractLeafNode(node.first, leafId);
  if (firstExtraction.extractedLeaf != null) {
    if (firstExtraction.nextNode == null) {
      return {
        nextNode: node.second,
        extractedLeaf: firstExtraction.extractedLeaf,
      };
    }

    return {
      nextNode: {
        ...node,
        first: firstExtraction.nextNode,
      },
      extractedLeaf: firstExtraction.extractedLeaf,
    };
  }

  const secondExtraction: ExtractedLeafResult = extractLeafNode(node.second, leafId);
  if (secondExtraction.extractedLeaf != null) {
    if (secondExtraction.nextNode == null) {
      return {
        nextNode: node.first,
        extractedLeaf: secondExtraction.extractedLeaf,
      };
    }

    return {
      nextNode: {
        ...node,
        second: secondExtraction.nextNode,
      },
      extractedLeaf: secondExtraction.extractedLeaf,
    };
  }

  return { nextNode: node, extractedLeaf: null };
}
