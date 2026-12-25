import { isWorkspaceNavigationCommand } from "../commands";
import { findLeafByTileId } from "../drag-landing";
import { jumpToPaneIndex, resolveJumpedPaneId } from "../pane-switching";
import { collectSplitNodes, findGroupById, findGroupContainingLeaf, findLeafById } from "../state";
import type { TilingCommand, TilingGroupNode, TilingLayoutNode, TilingSplitNode } from "../types";
import { layoutsEqual, type TilingWorkspaceSet } from "../workspace-set";
import type { Candidate, TilingCommandState } from "./types";

/**
 * The reason of a refusal the command's rules made: `no-target` when the command names something the state does not
 * have, else `reason`. Only names a refusal; it never refuses a command that runs.
 */
export function refusalFor(
  state: TilingCommandState,
  command: TilingCommand,
  reason: "rule" | "no-change",
): "no-target" | "rule" | "no-change" {
  return namesMissingTarget(state, command) ? "no-target" : reason;
}

/** Whether `command` names a pane, split, group, workspace or tile that `state` does not have. */
function namesMissingTarget(state: TilingCommandState, command: TilingCommand): boolean {
  const fields: Readonly<Record<string, unknown>> = command as unknown as Readonly<Record<string, unknown>>;
  const set: TilingWorkspaceSet | null = state.workspaces?.set ?? null;
  if (isWorkspaceNavigationCommand(command)) {
    if (set == null) {
      return false;
    }
    const workspaceId: unknown = fields.workspaceId;
    if (typeof workspaceId === "string" && !set.workspaces.some((workspace): boolean => workspace.id === workspaceId)) {
      return true;
    }
    const index: unknown = fields.index;
    if (typeof index === "number" && set.workspaces[index - 1] == null) {
      return true;
    }
    const leafId: unknown = fields.leafId;
    if (
      typeof leafId === "string" &&
      !set.workspaces.some((workspace): boolean => workspace.layout != null && findLeafById(workspace.layout, leafId) != null)
    ) {
      return true;
    }
    const tileId: unknown = fields.tileId;
    return (
      typeof tileId === "string" &&
      !set.workspaces.some(
        (workspace): boolean => workspace.layout != null && findLeafByTileId(workspace.layout, tileId) != null,
      )
    );
  }
  const layout: TilingLayoutNode = state.layout;
  const leafIds: ReadonlyArray<unknown> = [
    fields.leafId,
    fields.sourceLeafId,
    fields.targetLeafId,
    fields.memberId,
    fields.hostLeafId,
    ...(Array.isArray(fields.leafIds) ? (fields.leafIds as ReadonlyArray<unknown>) : []),
  ];
  if (leafIds.some((id: unknown): boolean => typeof id === "string" && findLeafById(layout, id) == null)) {
    return true;
  }
  const splitId: unknown = fields.splitId;
  if (
    typeof splitId === "string" &&
    !collectSplitNodes(layout).some((split: TilingSplitNode): boolean => split.id === splitId)
  ) {
    return true;
  }
  const groupId: unknown = fields.groupId;
  if (typeof groupId === "string" && findGroupById(layout, groupId) == null) {
    return true;
  }
  // A jump number that is no pane or member: the slots the planner counts (a group is one pane), and the members of
  // the group the command targets (the focused one when it names none). No group to jump in is no missing number.
  if (command.kind === "focus-jump") {
    return resolveJumpedPaneId(layout, state.maximizedLeafId, command.paneNumber) == null;
  }
  if (command.kind === "group-tab-jump") {
    const targetId: string | null = targetGroupId(state, command.groupId);
    const group: TilingGroupNode | null = targetId != null ? findGroupById(layout, targetId) : null;
    return group != null && jumpedGroupMemberId(group, command.memberNumber) == null;
  }
  return false;
}

/** The id of the member that `memberNumber` (1-based) names in `group`, or `null` when it is no member. */
export function jumpedGroupMemberId(group: TilingGroupNode, memberNumber: number): string | null {
  const index: number | null = jumpToPaneIndex(memberNumber, group.members.length);
  return index == null ? null : group.members[index].id;
}

/** Focus a pane and, while a pane is maximized, maximize it instead: how cycle, jump and tabs meet maximize. */
export function activate(state: TilingCommandState, leafId: string): Candidate {
  return state.maximizedLeafId != null ? { focusLeafId: leafId, maximizedLeafId: leafId } : { focusLeafId: leafId };
}

/** `next` when it is a different tree, else `null`: for arms whose follow-up needs a real edit. */
export function changedLayout(state: TilingCommandState, next: TilingLayoutNode): TilingLayoutNode | null {
  return layoutsEqual(next, state.layout) ? null : next;
}

/** The leaf a command targets: its own id, or the focused pane; `null` when that is not a leaf of the layout. */
export function targetLeaf(state: TilingCommandState, leafId: string | undefined): string | null {
  const id: string | null = leafId ?? state.focusedLeafId;
  return id != null && findLeafById(state.layout, id) != null ? id : null;
}

/** The group a group command targets: its own id, or the focused pane's group. */
export function targetGroupId(state: TilingCommandState, groupId: string | undefined): string | null {
  if (groupId != null) {
    return groupId;
  }
  return state.focusedLeafId != null ? (findGroupContainingLeaf(state.layout, state.focusedLeafId)?.id ?? null) : null;
}
