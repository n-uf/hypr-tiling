import { assertLayoutIntegrity, fitSavedLayout } from "../layout-normalize";
import {
  findLeafById,
  insertLeafInto,
  isStructurallyValidLayout,
} from "../state";
import type {
  TilingGroupNode,
  TilingLayoutNode,
  TilingLeafNode,
} from "../types";
import { layoutsEqual } from "./equality";
import {
  collectBindings,
  collectLeaves,
  removeLeafFromTree,
  replaceLayoutAt,
  workspaceById,
  type LeafBinding,
} from "./internal";
import {
  defaultWorkspaceMintLeafId,
  type RepairWorkspaceSetOptions,
  type TilingWorkspaceSetGeometry,
  type TilingWorkspaceSetRepairDetail,
  type TilingWorkspaceSetRepairReason,
  type TilingWorkspaceSetRepairResult,
} from "./repair-types";
import {
  TILING_DEFAULT_WORKSPACE_PLACEMENT,
  TILING_MAIN_WORKSPACE_ID,
  TILING_MAIN_WORKSPACE_NAME,
  TILING_WORKSPACE_NAME_MAX_CHARS,
  normalizeWorkspaceName,
  type TilingWorkspace,
  type TilingWorkspaceId,
  type TilingWorkspaceSet,
} from "./types";

/** Rebuild an invalid tree from its distinct leaves in reading order (first occurrence of a leaf id / tile id wins). */
function rebuildTree(tree: TilingLayoutNode): TilingLayoutNode | null {
  const seenLeafIds: Set<string> = new Set<string>();
  const seenTileIds: Set<string> = new Set<string>();
  let rebuilt: TilingLayoutNode | null = null;
  for (const leaf of collectLeaves(tree)) {
    if (
      leaf.id.length === 0 ||
      leaf.tileId.length === 0 ||
      seenLeafIds.has(leaf.id) ||
      seenTileIds.has(leaf.tileId)
    ) {
      continue;
    }
    seenLeafIds.add(leaf.id);
    seenTileIds.add(leaf.tileId);
    rebuilt = insertLeafInto(rebuilt, { kind: "leaf", id: leaf.id, tileId: leaf.tileId });
  }
  return rebuilt;
}

/** Rewrite one leaf's id in place (leaf or group member); the group's active id follows. */
function rebindLeafId(
  tree: TilingLayoutNode,
  fromLeafId: string,
  toLeafId: string,
): TilingLayoutNode {
  if (tree.kind === "leaf") {
    return tree.id === fromLeafId ? { ...tree, id: toLeafId } : tree;
  }
  if (tree.kind === "group") {
    if (!tree.members.some((member: TilingLeafNode): boolean => member.id === fromLeafId)) {
      return tree;
    }
    const group: TilingGroupNode = {
      ...tree,
      members: tree.members.map((member: TilingLeafNode): TilingLeafNode =>
        member.id === fromLeafId ? { ...member, id: toLeafId } : member,
      ),
      activeMemberId: tree.activeMemberId === fromLeafId ? toLeafId : tree.activeMemberId,
    };
    return group;
  }
  const first: TilingLayoutNode = rebindLeafId(tree.first, fromLeafId, toLeafId);
  const second: TilingLayoutNode = rebindLeafId(tree.second, fromLeafId, toLeafId);
  return first === tree.first && second === tree.second ? tree : { ...tree, first, second };
}

/**
 * Deterministically repair a set so {@link workspaceSetIssues} (with the same
 * options) is empty afterwards. Rules run in the order of
 * {@link TilingWorkspaceSetRepairReason}; every fix is reported. A sound set
 * is returned by reference with no reasons. Pure.
 */
export function repairWorkspaceSet(
  set: TilingWorkspaceSet,
  options: RepairWorkspaceSetOptions = {},
): TilingWorkspaceSetRepairResult {
  const reasons: TilingWorkspaceSetRepairReason[] = [];
  const details: TilingWorkspaceSetRepairDetail[] = [];
  const fix = (
    reason: TilingWorkspaceSetRepairReason,
    workspaceId: TilingWorkspaceId,
    leaf?: { readonly leafId: string; readonly tileId: string },
  ): void => {
    reasons.push(reason);
    details.push(leaf == null ? { reason, workspaceId } : { reason, workspaceId, leafId: leaf.leafId, tileId: leaf.tileId });
  };
  let workspaces: TilingWorkspace[] = [...set.workspaces];
  let activeId: TilingWorkspaceId = set.activeId;

  // 1. Empty set → one main workspace.
  if (workspaces.length === 0) {
    workspaces = [{ id: TILING_MAIN_WORKSPACE_ID, name: TILING_MAIN_WORKSPACE_NAME, layout: null }];
    activeId = TILING_MAIN_WORKSPACE_ID;
    fix("workspace-created", TILING_MAIN_WORKSPACE_ID);
  }

  // 2. Empty / duplicate ids → drop, moving leaves shown only there into the kept workspace.
  const kept: TilingWorkspace[] = [];
  const dropped: TilingWorkspace[] = [];
  const seenIds: Set<string> = new Set<string>();
  for (const workspace of workspaces) {
    if (workspace.id.length === 0 || seenIds.has(workspace.id)) {
      dropped.push(workspace);
      continue;
    }
    seenIds.add(workspace.id);
    kept.push(workspace);
  }
  if (dropped.length > 0) {
    if (kept.length === 0) {
      kept.push({ id: TILING_MAIN_WORKSPACE_ID, name: TILING_MAIN_WORKSPACE_NAME, layout: null });
      fix("workspace-created", TILING_MAIN_WORKSPACE_ID);
    }
    for (const workspace of dropped) {
      const sink: TilingWorkspace =
        kept.find((candidate: TilingWorkspace): boolean => candidate.id === workspace.id) ?? kept[0];
      const sinkIndex: number = kept.indexOf(sink);
      let sinkTree: TilingLayoutNode | null = sink.layout;
      for (const leaf of collectLeaves(workspace.layout)) {
        const shownElsewhere: boolean = kept.some(
          (candidate: TilingWorkspace): boolean =>
            candidate !== sink &&
            collectLeaves(candidate.layout).some((seat: TilingLeafNode): boolean => seat.tileId === leaf.tileId),
        );
        const inSink: boolean = collectLeaves(sinkTree).some(
          (seat: TilingLeafNode): boolean => seat.tileId === leaf.tileId || seat.id === leaf.id,
        );
        if (!shownElsewhere && !inSink) {
          sinkTree = insertLeafInto(sinkTree, { kind: "leaf", id: leaf.id, tileId: leaf.tileId });
        }
      }
      kept[sinkIndex] = { ...sink, layout: sinkTree };
      fix("workspace-dropped", workspace.id);
    }
    workspaces = kept;
  }

  // 3. Invalid names.
  workspaces = workspaces.map((workspace: TilingWorkspace, index: number): TilingWorkspace => {
    const normalized: string | null = normalizeWorkspaceName(workspace.name);
    if (normalized === workspace.name) {
      return workspace;
    }
    fix("workspace-renamed", workspace.id);
    const name: string =
      normalized ?? (workspace.name.trim().length === 0
        ? `Workspace ${index + 1}`
        : workspace.name.trim().slice(0, TILING_WORKSPACE_NAME_MAX_CHARS));
    return { ...workspace, name };
  });

  // 4. Structurally invalid trees → rebuilt from their distinct leaves.
  workspaces = workspaces.map((workspace: TilingWorkspace): TilingWorkspace => {
    if (workspace.layout == null || isStructurallyValidLayout(workspace.layout)) {
      return workspace;
    }
    fix("tree-rebuilt", workspace.id);
    return { ...workspace, layout: rebuildTree(workspace.layout) };
  });

  // 5. Leaf ↔ tile binding: canonical = first seat; rebind or remove later disagreeing seats.
  let working: TilingWorkspaceSet = { workspaces, activeId };
  const { byLeaf, byTile } = collectBindings(working);
  for (const workspace of working.workspaces) {
    let tree: TilingLayoutNode | null = workspace.layout;
    for (const leaf of collectLeaves(workspace.layout)) {
      if (tree == null) {
        break;
      }
      const canonical: LeafBinding | undefined = byTile.get(leaf.tileId);
      if (canonical != null && canonical.leafId === leaf.id) {
        continue;
      }
      if (canonical != null && findLeafById(tree, canonical.leafId) == null) {
        tree = rebindLeafId(tree, leaf.id, canonical.leafId);
        fix("leaf-rebound", workspace.id, { leafId: leaf.id, tileId: leaf.tileId });
        continue;
      }
      // The tile's canonical leaf id is already in this tree, or this leaf id
      // is canonically bound to another tile: the seat is a duplicate → remove.
      if (canonical != null || byLeaf.get(leaf.id)?.tileId !== leaf.tileId) {
        tree = removeLeafFromTree(tree, leaf.id);
        fix("leaf-removed", workspace.id, { leafId: leaf.id, tileId: leaf.tileId });
      }
    }
    working = replaceLayoutAt(working, workspace.id, tree);
  }

  // 6. Unknown tiles pruned; 7. orphans seated.
  if (options.expectedTileIds != null) {
    const expected: Set<string> = new Set<string>(options.expectedTileIds);
    for (const workspace of working.workspaces) {
      let tree: TilingLayoutNode | null = workspace.layout;
      for (const leaf of collectLeaves(workspace.layout)) {
        if (!expected.has(leaf.tileId)) {
          tree = removeLeafFromTree(tree, leaf.id);
          fix("unknown-tile-pruned", workspace.id, { leafId: leaf.id, tileId: leaf.tileId });
        }
      }
      working = replaceLayoutAt(working, workspace.id, tree);
    }
    const seated: Map<string, string> = new Map<string, string>();
    const usedLeafIds: Set<string> = new Set<string>();
    for (const workspace of working.workspaces) {
      for (const leaf of collectLeaves(workspace.layout)) {
        seated.set(leaf.tileId, leaf.id);
        usedLeafIds.add(leaf.id);
      }
    }
    const orphanWorkspaceId: TilingWorkspaceId =
      options.orphanWorkspaceId != null && workspaceById(working, options.orphanWorkspaceId) != null
        ? options.orphanWorkspaceId
        : workspaceById(working, working.activeId)?.id ?? working.workspaces[0].id;
    const mint: (tileId: string) => string = options.mintLeafId ?? defaultWorkspaceMintLeafId;
    const orphansToSeat: ReadonlyArray<string> = options.orphanTiles === "ignore" ? [] : options.expectedTileIds;
    for (const tileId of orphansToSeat) {
      if (seated.has(tileId)) {
        continue;
      }
      let leafId: string = mint(tileId);
      let suffix: number = 2;
      while (usedLeafIds.has(leafId) || leafId.length === 0) {
        leafId = `${mint(tileId)}-${suffix}`;
        suffix += 1;
      }
      usedLeafIds.add(leafId);
      seated.set(tileId, leafId);
      const sink: TilingWorkspace | null = workspaceById(working, orphanWorkspaceId);
      working = replaceLayoutAt(
        working,
        orphanWorkspaceId,
        insertLeafInto(
          sink?.layout ?? null,
          { kind: "leaf", id: leafId, tileId },
          options.orphanPlacement ?? TILING_DEFAULT_WORKSPACE_PLACEMENT,
        ),
      );
      fix("orphan-seated", orphanWorkspaceId, { leafId, tileId });
    }
  }

  // 8. Geometry: each tree's sizes fitted to the container (tiles never change).
  const geometry: TilingWorkspaceSetGeometry | undefined = options.geometry;
  if (geometry != null && geometry.containerWidthPx > 1 && geometry.containerHeightPx > 1) {
    const size = {
      config: geometry.config,
      containerWidthPx: geometry.containerWidthPx,
      containerHeightPx: geometry.containerHeightPx,
    };
    for (const workspace of working.workspaces) {
      const tree: TilingLayoutNode | null = workspace.layout;
      if (tree == null) {
        continue;
      }
      // The loader rule every saved-layout helper shares: replaced only by a tree that is `ok` at this size; one that
      // doesn't fit stays as saved (so a second repair finds the same trees and changes nothing).
      const fitted: TilingLayoutNode = fitSavedLayout(tree, size);
      if (fitted === tree || layoutsEqual(fitted, tree)) {
        continue;
      }
      // `fitSavedLayout` hands back the size-free settle of a tree that doesn't fit (a pin dropped beside another pin),
      // which is no fit: only a tree that is `ok` at this size replaces the saved one.
      if (!assertLayoutIntegrity(fitted, size).ok) {
        continue;
      }
      working = replaceLayoutAt(working, workspace.id, fitted);
      fix("geometry-repaired", workspace.id);
    }
  }

  // 9. Dangling active id.
  if (workspaceById(working, working.activeId) == null) {
    working = { ...working, activeId: working.workspaces[0].id };
    fix("active-reset", working.activeId);
  }

  if (reasons.length === 0) {
    return { set, reasons, details };
  }
  return { set: working, reasons, details };
}
