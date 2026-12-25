import type { SpaceRegistry, SpaceSeat } from "../spaces/driver";
import { freeId } from "../spaces/seat";
import type { TilingAnyWorkspace, TilingWorkspaceSet } from "../spaces/workspace";
import { TILING_WORKSPACE_NAME_MAX_CHARS, normalizeWorkspaceName, type TilingWorkspaceId } from "../workspaces/types";
import { mapWorkspaces, openSpace, withModel, type OpenSpace } from "./access";

/**
 * What a repair of a stored set did:
 *
 * - `space-rebuilt`: a workspace's space could not be read, or was malformed, and was built anew from its panes.
 * - `workspace-id-minted`: a workspace with an empty or taken id got a new one.
 * - `workspace-renamed`: an invalid name was replaced.
 * - `leaf-rebound`: a tile had another leaf id than in an earlier workspace; its workspace was built anew with the right one.
 * - `active-reset`: a dangling `activeId` now names the first workspace.
 */
export type SpaceSetRepairReason = "space-rebuilt" | "workspace-id-minted" | "workspace-renamed" | "leaf-rebound" | "active-reset";

export interface SpaceSetRepairDetail {
  readonly reason: SpaceSetRepairReason;
  /** The workspace as the repaired set names it. */
  readonly workspaceId: TilingWorkspaceId;
}

export interface SpaceSetRepair {
  /** The input by reference when nothing was wrong. */
  readonly set: TilingWorkspaceSet<TilingAnyWorkspace>;
  /** One per fix, in the order made. */
  readonly details: ReadonlyArray<SpaceSetRepairDetail>;
}

/**
 * `set` made sound, keeping every tile: no workspace and no pane is dropped. It needs every kind in `set` to be known (a
 * read makes it so); a workspace of another kind is left as it is.
 */
export function repairSpaceSet(spaces: SpaceRegistry, set: TilingWorkspaceSet<TilingAnyWorkspace>): SpaceSetRepair {
  const details: SpaceSetRepairDetail[] = [];
  const fix = (reason: SpaceSetRepairReason, workspaceId: TilingWorkspaceId): void => void details.push({ reason, workspaceId });

  // The ids as given are all taken from the start, so a new one never collides with a later workspace's own.
  const given: ReadonlySet<string> = new Set<string>(set.workspaces.map((workspace: TilingAnyWorkspace): string => workspace.id));
  const ids: Set<string> = new Set<string>();
  const named = mapWorkspaces(set, (workspace: TilingAnyWorkspace): TilingAnyWorkspace => {
    const free: boolean = workspace.id.length > 0 && !ids.has(workspace.id);
    const id: string = free ? workspace.id : freeId(workspace.id || "workspace", new Set<string>([...given, ...ids]));
    ids.add(id);
    const name: string =
      normalizeWorkspaceName(workspace.name) ??
      normalizeWorkspaceName(workspace.name.trim().slice(0, TILING_WORKSPACE_NAME_MAX_CHARS)) ??
      `Workspace ${ids.size}`;
    if (!free) {
      fix("workspace-id-minted", id);
    }
    if (name !== workspace.name) {
      fix("workspace-renamed", id);
    }
    return free && name === workspace.name ? workspace : { ...workspace, id, name };
  });

  // The first seat of a tile, in tab and reading order, says its leaf id everywhere.
  const leafOf: Map<string, string> = new Map<string, string>();
  const leafIds: Set<string> = new Set<string>();
  const seated = mapWorkspaces(named, (workspace: TilingAnyWorkspace): TilingAnyWorkspace => {
    const open: OpenSpace | null = openSpace(spaces, workspace);
    if (open?.model == null) {
      return workspace;
    }
    const kept: Map<string, SpaceSeat> = new Map<string, SpaceSeat>();
    let rebound: boolean = false;
    for (const seat of open.driver.seats(open.model)) {
      if (seat.tileId.length === 0 || kept.has(seat.tileId)) {
        continue;
      }
      const known: string | undefined = leafOf.get(seat.tileId);
      const leafId: string = known ?? freeId(seat.leafId || `leaf:${seat.tileId}`, leafIds);
      leafOf.set(seat.tileId, leafId);
      leafIds.add(leafId);
      rebound = rebound || leafId !== seat.leafId;
      kept.set(seat.tileId, leafId === seat.leafId ? seat : { ...seat, leafId });
    }
    const sound: boolean = open.driver.sound(open.model);
    if (sound && !rebound) {
      return workspace;
    }
    fix(sound ? "leaf-rebound" : "space-rebuilt", workspace.id);
    return withModel(workspace, open.driver.build([...kept.values()]));
  });

  if (ids.has(seated.activeId)) {
    return { set: seated, details };
  }
  const activeId: TilingWorkspaceId = seated.workspaces[0].id;
  fix("active-reset", activeId);
  return { set: { ...seated, activeId }, details };
}
