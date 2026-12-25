import { isStructurallyValidLayout } from "../state";
import type {
  TilingLayoutNode,
  TilingLeafNode,
  TilingPaneCycleDirection,
} from "../types";
import {
  collectLeaves,
  removeLeafFromTree,
  replaceLayoutAt,
  workspaceById,
  workspaceIndex,
} from "./internal";
import {
  TILING_MAIN_WORKSPACE_ID,
  TILING_MAIN_WORKSPACE_NAME,
  TILING_WORKSPACES_MAX,
  normalizeWorkspaceName,
  type TilingWorkspace,
  type TilingWorkspaceId,
  type TilingWorkspaceSet,
} from "./types";

/**
 * Single-tree sugar: the one-workspace set a `layout` / `onLayoutChange` host
 * is projected onto (`{ workspaces: [{ id, name, layout }], activeId: id }`).
 */
export function workspaceSetOfLayout(
  layout: TilingLayoutNode | null,
  id: TilingWorkspaceId = TILING_MAIN_WORKSPACE_ID,
  name: string = TILING_MAIN_WORKSPACE_NAME,
): TilingWorkspaceSet {
  return { workspaces: [{ id, name, layout }], activeId: id };
}

/** The workspace `set.activeId` names, or `null` when it names none (an integrity issue). */
export function activeWorkspace(set: TilingWorkspaceSet): TilingWorkspace | null {
  return workspaceById(set, set.activeId);
}

/** The workspace with `id`, or `null` when absent. */
export function findWorkspaceById(
  set: TilingWorkspaceSet,
  id: TilingWorkspaceId,
): TilingWorkspace | null {
  return workspaceById(set, id);
}

/** Input to {@link createWorkspace}. */
export interface CreateWorkspaceInput {
  /** Unique within the set. Refused (unchanged set) when empty or already present. */
  readonly id: TilingWorkspaceId;
  /** Display name; refused when it normalises to `null` (see {@link normalizeWorkspaceName}). */
  readonly name: string;
  /**
   * Initial tree. Default `null` (empty). A leaf already seated in another
   * workspace is MOVED here (replace wins) so no tree ends up with a stale
   * second seat the host did not ask for; use {@link showInWorkspace} to share.
   */
  readonly layout?: TilingLayoutNode | null;
  /** Insertion index in tab order. Default: append. Clamped to `[0, length]`. */
  readonly at?: number;
  /** Make the new workspace active. Default `false`. */
  readonly activate?: boolean;
}

/**
 * Append (or insert at `at`) a workspace. Unchanged when the id is empty or
 * taken, the name is invalid, or the set already holds
 * {@link TILING_WORKSPACES_MAX} workspaces.
 */
export function createWorkspace(
  set: TilingWorkspaceSet,
  input: CreateWorkspaceInput,
): TilingWorkspaceSet {
  const name: string | null = normalizeWorkspaceName(input.name);
  if (
    input.id.length === 0 ||
    name == null ||
    workspaceById(set, input.id) != null ||
    set.workspaces.length >= TILING_WORKSPACES_MAX
  ) {
    return set;
  }
  const layout: TilingLayoutNode | null = input.layout ?? null;
  // Replace wins: leaves the new tree seats leave their other seats.
  let stripped: TilingWorkspaceSet = set;
  if (layout != null) {
    if (!isStructurallyValidLayout(layout)) {
      return set;
    }
    for (const leaf of collectLeaves(layout)) {
      for (const workspace of stripped.workspaces) {
        stripped = replaceLayoutAt(stripped, workspace.id, removeLeafFromTree(workspace.layout, leaf.id));
      }
    }
  }
  const at: number = Math.min(
    Math.max(input.at ?? stripped.workspaces.length, 0),
    stripped.workspaces.length,
  );
  const workspaces: TilingWorkspace[] = [...stripped.workspaces];
  workspaces.splice(at, 0, { id: input.id, name, layout });
  return {
    workspaces,
    activeId: input.activate === true ? input.id : stripped.activeId,
  };
}

/** Rename a workspace. Unchanged when the id is unknown, the name is invalid, or already equal. */
export function renameWorkspace(
  set: TilingWorkspaceSet,
  id: TilingWorkspaceId,
  name: string,
): TilingWorkspaceSet {
  const normalized: string | null = normalizeWorkspaceName(name);
  const index: number = workspaceIndex(set, id);
  if (normalized == null || index === -1 || set.workspaces[index].name === normalized) {
    return set;
  }
  const workspaces: TilingWorkspace[] = [...set.workspaces];
  workspaces[index] = { ...workspaces[index], name: normalized };
  return { ...set, workspaces };
}

/** The result of {@link deleteWorkspace}. */
export interface TilingDeleteWorkspaceResult {
  /** The set without the workspace (the input by reference when refused). */
  readonly set: TilingWorkspaceSet;
  /**
   * Tile ids that were shown ONLY in the deleted workspace, in that tree's
   * reading order — they are now seated nowhere, so a host with a tile
   * registry reconciles it (for example, drops the tiles shown nowhere). Empty
   * when refused.
   */
  readonly removedTileIds: ReadonlyArray<string>;
}

/**
 * Delete a workspace. The LAST workspace is never deleted (refused, unchanged
 * set). Leaves shown only there leave the set (reported as `removedTileIds`);
 * leaves also shown elsewhere keep their other seats. When the deleted
 * workspace was active, the previous one in tab order becomes active, else
 * the next.
 */
export function deleteWorkspace(
  set: TilingWorkspaceSet,
  id: TilingWorkspaceId,
): TilingDeleteWorkspaceResult {
  const index: number = workspaceIndex(set, id);
  if (index === -1 || set.workspaces.length <= 1) {
    return { set, removedTileIds: [] };
  }
  const removed: TilingWorkspace = set.workspaces[index];
  const remaining: ReadonlyArray<TilingWorkspace> = set.workspaces.filter(
    (workspace: TilingWorkspace): boolean => workspace.id !== id,
  );
  const shownElsewhere: Set<string> = new Set<string>(
    remaining.flatMap((workspace: TilingWorkspace): ReadonlyArray<string> =>
      collectLeaves(workspace.layout).map((leaf: TilingLeafNode): string => leaf.tileId),
    ),
  );
  const removedTileIds: ReadonlyArray<string> = collectLeaves(removed.layout)
    .map((leaf: TilingLeafNode): string => leaf.tileId)
    .filter((tileId: string): boolean => !shownElsewhere.has(tileId));
  const nextActiveId: TilingWorkspaceId =
    set.activeId === id
      ? (remaining[Math.max(index - 1, 0)]?.id ?? remaining[0].id)
      : set.activeId;
  return {
    set: { workspaces: remaining, activeId: nextActiveId },
    removedTileIds,
  };
}

/** Make `id` the active workspace. Unchanged when unknown or already active. */
export function switchWorkspace(
  set: TilingWorkspaceSet,
  id: TilingWorkspaceId,
): TilingWorkspaceSet {
  if (set.activeId === id || workspaceById(set, id) == null) {
    return set;
  }
  return { ...set, activeId: id };
}

/** Activate the next / previous workspace in tab order (wraps). Unchanged with one workspace. */
export function cycleWorkspace(
  set: TilingWorkspaceSet,
  direction: TilingPaneCycleDirection,
): TilingWorkspaceSet {
  const count: number = set.workspaces.length;
  if (count < 2) {
    return set;
  }
  const index: number = Math.max(workspaceIndex(set, set.activeId), 0);
  const step: number = direction === "next" ? 1 : -1;
  return switchWorkspace(set, set.workspaces[(index + step + count) % count].id);
}

/**
 * Replace ONE workspace's tree — the in-tree commit path the renderer uses in
 * set mode (a drag / resize / collapse edit of the active tree). Only that
 * workspace changes; other seats are untouched (a cross-tree move is
 * {@link moveLeafToWorkspace}). Unchanged when the id is unknown, the tree is
 * the same reference, or a non-null tree fails `isStructurallyValidLayout`.
 */
export function setWorkspaceLayout(
  set: TilingWorkspaceSet,
  id: TilingWorkspaceId,
  layout: TilingLayoutNode | null,
): TilingWorkspaceSet {
  if (layout != null && !isStructurallyValidLayout(layout)) {
    return set;
  }
  return replaceLayoutAt(set, id, layout);
}
