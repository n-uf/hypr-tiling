import {
  extractLeafNode,
  findLeafById,
  normalizeStaticAxisFill,
  type ExtractedLeafResult,
} from "../state";
import type { TilingLayoutNode, TilingLeafNode } from "../types";
import type {
  TilingWorkspace,
  TilingWorkspaceId,
  TilingWorkspaceSet,
} from "./types";

export function workspaceIndex(set: TilingWorkspaceSet, id: TilingWorkspaceId): number {
  return set.workspaces.findIndex((workspace: TilingWorkspace): boolean => workspace.id === id);
}

export function workspaceById(set: TilingWorkspaceSet, id: TilingWorkspaceId): TilingWorkspace | null {
  return set.workspaces.find((workspace: TilingWorkspace): boolean => workspace.id === id) ?? null;
}

/** Every leaf of a tree in reading order (group members in tab order); `[]` for `null`. */
export function collectLeaves(tree: TilingLayoutNode | null): ReadonlyArray<TilingLeafNode> {
  if (tree == null) {
    return [];
  }
  if (tree.kind === "leaf") {
    return [tree];
  }
  if (tree.kind === "group") {
    return tree.members;
  }
  return [...collectLeaves(tree.first), ...collectLeaves(tree.second)];
}

/** Remove `leafId` from a nullable tree and gap-close; the root leaf → `null`. Same ref when absent. */
export function removeLeafFromTree(
  tree: TilingLayoutNode | null,
  leafId: string,
): TilingLayoutNode | null {
  if (tree == null) {
    return null;
  }
  const extraction: ExtractedLeafResult = extractLeafNode(tree, leafId);
  if (extraction.extractedLeaf == null) {
    return tree;
  }
  return extraction.nextNode == null ? null : normalizeStaticAxisFill(extraction.nextNode);
}

export function replaceLayoutAt(
  set: TilingWorkspaceSet,
  id: TilingWorkspaceId,
  layout: TilingLayoutNode | null,
): TilingWorkspaceSet {
  const index: number = workspaceIndex(set, id);
  if (index === -1 || set.workspaces[index].layout === layout) {
    return set;
  }
  const workspaces: TilingWorkspace[] = [...set.workspaces];
  workspaces[index] = { ...workspaces[index], layout };
  return { ...set, workspaces };
}

export interface LeafSeat {
  readonly workspaceId: TilingWorkspaceId;
  readonly leaf: TilingLeafNode;
}

/** The seat of `leafId` to read node payload from: the active workspace's when it has one, else the first in order. */
export function primarySeat(set: TilingWorkspaceSet, leafId: string): LeafSeat | null {
  const active: TilingWorkspace | null = workspaceById(set, set.activeId);
  const activeLeaf: TilingLeafNode | null =
    active?.layout == null ? null : findLeafById(active.layout, leafId);
  if (active != null && activeLeaf != null) {
    return { workspaceId: active.id, leaf: activeLeaf };
  }
  for (const workspace of set.workspaces) {
    const leaf: TilingLeafNode | null =
      workspace.layout == null ? null : findLeafById(workspace.layout, leafId);
    if (leaf != null) {
      return { workspaceId: workspace.id, leaf };
    }
  }
  return null;
}

/** Canonical leaf-id ↔ tile-id binding: the first seat in tab / reading order wins. */
export interface LeafBinding {
  readonly leafId: string;
  readonly tileId: string;
}

export function collectBindings(set: TilingWorkspaceSet): {
  byLeaf: Map<string, LeafBinding>;
  byTile: Map<string, LeafBinding>;
} {
  const byLeaf: Map<string, LeafBinding> = new Map<string, LeafBinding>();
  const byTile: Map<string, LeafBinding> = new Map<string, LeafBinding>();
  for (const workspace of set.workspaces) {
    for (const leaf of collectLeaves(workspace.layout)) {
      if (!byLeaf.has(leaf.id) && !byTile.has(leaf.tileId)) {
        const binding: LeafBinding = { leafId: leaf.id, tileId: leaf.tileId };
        byLeaf.set(leaf.id, binding);
        byTile.set(leaf.tileId, binding);
      }
    }
  }
  return { byLeaf, byTile };
}
