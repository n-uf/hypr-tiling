import { findLeafById } from "../state";
import type { TilingLeafNode, TilingPaneCycleDirection } from "../types";
import { collectLeaves, workspaceById, workspaceIndex } from "./internal";
import type {
  TilingWorkspace,
  TilingWorkspaceId,
  TilingWorkspaceSet,
} from "./types";

/** Read-only view over a set — the set-level analogue of `queryTilingLayout`. */
export interface TilingWorkspaceSetQuery {
  /** The active workspace (the first one when `activeId` is dangling). */
  readonly active: TilingWorkspace;
  /** Look a workspace up by id. */
  readonly workspace: (id: TilingWorkspaceId) => TilingWorkspace | null;
  /** Ids of the workspaces showing `leafId`, in tab order. */
  readonly workspacesOfLeaf: (leafId: string) => ReadonlyArray<TilingWorkspaceId>;
  /** Ids of the workspaces showing `tileId`, in tab order. */
  readonly workspacesOfTile: (tileId: string) => ReadonlyArray<TilingWorkspaceId>;
  /** Every leaf id of one workspace in reading order (group members in tab order). */
  readonly leafIds: (workspaceId: TilingWorkspaceId) => ReadonlyArray<string>;
  /** Every tile id of one workspace in reading order. */
  readonly tileIds: (workspaceId: TilingWorkspaceId) => ReadonlyArray<string>;
  /** Number of leaves a workspace shows (`0` for an empty one). */
  readonly leafCount: (workspaceId: TilingWorkspaceId) => number;
  /** The workspace after / before `workspaceId` in tab order (wraps); `null` with one workspace. */
  readonly neighbour: (
    workspaceId: TilingWorkspaceId,
    direction: TilingPaneCycleDirection,
  ) => TilingWorkspaceId | null;
}

/** Build a read-only {@link TilingWorkspaceSetQuery} over `set`. */
export function queryWorkspaceSet(set: TilingWorkspaceSet): TilingWorkspaceSetQuery {
  const leavesOf = (workspaceId: TilingWorkspaceId): ReadonlyArray<TilingLeafNode> =>
    collectLeaves(workspaceById(set, workspaceId)?.layout ?? null);
  return {
    active: workspaceById(set, set.activeId) ?? set.workspaces[0],
    workspace: (id: TilingWorkspaceId): TilingWorkspace | null => workspaceById(set, id),
    workspacesOfLeaf: (leafId: string): ReadonlyArray<TilingWorkspaceId> =>
      set.workspaces
        .filter(
          (workspace: TilingWorkspace): boolean =>
            workspace.layout != null && findLeafById(workspace.layout, leafId) != null,
        )
        .map((workspace: TilingWorkspace): TilingWorkspaceId => workspace.id),
    workspacesOfTile: (tileId: string): ReadonlyArray<TilingWorkspaceId> =>
      set.workspaces
        .filter((workspace: TilingWorkspace): boolean =>
          collectLeaves(workspace.layout).some((leaf: TilingLeafNode): boolean => leaf.tileId === tileId),
        )
        .map((workspace: TilingWorkspace): TilingWorkspaceId => workspace.id),
    leafIds: (workspaceId: TilingWorkspaceId): ReadonlyArray<string> =>
      leavesOf(workspaceId).map((leaf: TilingLeafNode): string => leaf.id),
    tileIds: (workspaceId: TilingWorkspaceId): ReadonlyArray<string> =>
      leavesOf(workspaceId).map((leaf: TilingLeafNode): string => leaf.tileId),
    leafCount: (workspaceId: TilingWorkspaceId): number => leavesOf(workspaceId).length,
    neighbour: (
      workspaceId: TilingWorkspaceId,
      direction: TilingPaneCycleDirection,
    ): TilingWorkspaceId | null => {
      const count: number = set.workspaces.length;
      const index: number = workspaceIndex(set, workspaceId);
      if (count < 2 || index === -1) {
        return null;
      }
      const step: number = direction === "next" ? 1 : -1;
      return set.workspaces[(index + step + count) % count].id;
    },
  };
}
