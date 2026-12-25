import { layoutWithMaximizedGroupMember, readLeafNodeIds } from "../state";
import type { TilingLayoutNode } from "../types";
import {
  cycleWorkspace,
  moveLeafToWorkspace,
  queryWorkspaceSet,
  resetWorkspaceLayout,
  resetWorkspaceSet,
  revealTile,
  switchWorkspace,
  type TilingRevealTileResult,
  type TilingWorkspaceSet,
  workspaceSetEquals,
} from "../workspace-set";
import type { TilingWorkspaceCommandState, TilingWorkspaceStep, WorkspaceCommand } from "./types";

/**
 * The workspace half of the router: what a workspace command changes in the set, or `null` when it changes nothing
 * (an unknown workspace, a move the set refuses, no seed for a reset, a reveal of the pane already focused there or
 * of one the workspace on screen does not draw). `maximizedLeafId` is the pane maximized on screen, if any. The
 * capability gate is the caller's.
 * @internal
 */
export function routeWorkspaceCommand(
  state: TilingWorkspaceCommandState,
  focusedLeafId: string | null,
  command: WorkspaceCommand,
  maximizedLeafId: string | null = null,
): TilingWorkspaceStep | null {
  const current: TilingWorkspaceSet = state.set;
  let next: TilingWorkspaceSet = current;
  let rememberFocus: TilingWorkspaceStep["rememberFocus"] = null;
  let revealed: TilingWorkspaceStep["revealed"] = null;
  switch (command.kind) {
    case "switch-workspace": {
      const workspaceId: string | undefined =
        "index" in command ? current.workspaces[command.index - 1]?.id : command.workspaceId;
      if (workspaceId == null) {
        return null;
      }
      next = switchWorkspace(current, workspaceId);
      break;
    }
    case "cycle-workspace": {
      next = cycleWorkspace(current, command.direction);
      break;
    }
    case "move-leaf-to-workspace": {
      const leafId: string | null = command.leafId ?? focusedLeafId;
      if (leafId == null) {
        return null;
      }
      const targetId: string | null =
        "workspaceId" in command
          ? command.workspaceId
          : queryWorkspaceSet(current).neighbour(current.activeId, command.direction);
      if (targetId == null) {
        return null;
      }
      const moved: TilingWorkspaceSet = moveLeafToWorkspace(current, leafId, targetId, command.placement);
      // A move into the workspace that already holds the pane changes nothing.
      if (workspaceSetEquals(moved, current)) {
        return null;
      }
      const follow: boolean = command.follow ?? state.followMovedLeaf;
      next = follow ? switchWorkspace(moved, targetId) : moved;
      if (follow) {
        rememberFocus = { workspaceId: targetId, leafId };
      }
      break;
    }
    case "reveal-tile": {
      // `revealTile` prefers the active workspace when it shows the tile, else the first in tab order; it activates
      // a grouped member's tab.
      const result: TilingRevealTileResult | null = revealTile(current, command.tileId, current.activeId);
      if (result == null) {
        return null;
      }
      next = result.set;
      revealed = { workspaceId: result.workspaceId, leafId: result.leafId };
      break;
    }
    case "reset-workspace": {
      if (state.defaults == null) {
        return null;
      }
      next = resetWorkspaceLayout(current, state.defaults, command.workspaceId ?? current.activeId);
      break;
    }
    case "reset-workspaces": {
      if (state.defaults == null) {
        return null;
      }
      next = resetWorkspaceSet(current, state.defaults);
      break;
    }
  }
  // A reveal in the workspace on screen only moves focus: it moves nothing where focus is there already, or where
  // the pane is not drawn (a group shows its maximized member instead), as focus there is handed straight back.
  const sameWorkspace: boolean = revealed != null && current.activeId === revealed.workspaceId;
  const revealedLayout: TilingLayoutNode | null | undefined = next.workspaces.find(
    (workspace): boolean => workspace.id === next.activeId,
  )?.layout;
  const revealMovesFocus: boolean =
    revealed != null &&
    (!sameWorkspace ||
      (focusedLeafId !== revealed.leafId &&
        revealedLayout != null &&
        readLeafNodeIds(layoutWithMaximizedGroupMember(revealedLayout, maximizedLeafId)).includes(revealed.leafId)));
  // Compared by structure: a set equal to the current one is the current one (no `onWorkspacesChange`).
  const setChanged: boolean = !workspaceSetEquals(next, current);
  if (!setChanged && !revealMovesFocus) {
    return null;
  }
  return {
    current,
    next: setChanged ? next : current,
    cycleDirection: command.kind === "cycle-workspace" ? command.direction : null,
    reveal: command.kind === "reveal-tile",
    rememberFocus,
    revealed,
  };
}
