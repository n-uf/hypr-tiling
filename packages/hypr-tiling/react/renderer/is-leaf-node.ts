import type { TilingLayoutNode, TilingLeafNode } from "../types";

export function isLeafNode(node: TilingLayoutNode): node is TilingLeafNode {
  return node.kind === "leaf";
}
