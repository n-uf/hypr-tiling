import * as React from "react";
import {
  moveGroupToWorkspace,
  moveLeafToWorkspace,
  switchWorkspace,
  type TilingWorkspaceSet,
} from "../../../engine/workspace-set";
import type {
  TilingClientPoint,
  TilingExternalDragHover,
  TilingExternalDropSubject,
  TilingOnExternalDrop,
} from "../../types";
import type { TilingWorkspaceMovedLeaves } from "../inner-renderer-props";
import { workspaceDropStep, type WorkspaceSetRendererProps } from "./set-props";
import type { ApplyWorkspaceStep } from "./use-apply-workspace-step";
import type { WorkspaceSetState } from "./use-set-reads";

/** A release on a workspace tab: the dragged pane or group moves there, as one workspace step. */
export function useWorkspaceTabDrop(
  onExternalDrop: WorkspaceSetRendererProps["onExternalDrop"],
  state: WorkspaceSetState,
  applyWorkspaceStep: ApplyWorkspaceStep,
): TilingOnExternalDrop {
  const { followMovedLeafRef, readSet } = state.reads;
  // Native workspace-tab settle (claim-before-settle): the inner renderer
  // fires this synchronously on release BEFORE the FSM settles `claimed`, so
  // the moved set lands in the same tick and nothing settles home. Any
  // other external hover is the host's to claim through its own callback.
  // A dragged group moves whole: every member, in order, with its active tab.
  // The drop is a workspace step as a command's is: everything it asks for is
  // requested before its first report, its switch arrives at the switch, and
  // a command later in the same handler builds on it.
  const handleExternalDrop: TilingOnExternalDrop = React.useCallback(
    (
      leafId: string,
      targetId: string,
      point: TilingClientPoint,
      hover: TilingExternalDragHover,
      subject: TilingExternalDropSubject,
    ): boolean => {
      if (hover.kind !== "workspace-tab") {
        // Not a tab: the host's claim (absent host callback → decline, i.e.
        // the same cancel single-layout mode does without one).
        return (
          onExternalDrop != null &&
          onExternalDrop(leafId, targetId, point, hover, subject) !== false
        );
      }
      const current: TilingWorkspaceSet = readSet(); // the tab drop's set
      const moved: TilingWorkspaceSet =
        subject.kind === "group"
          ? moveGroupToWorkspace(
              current,
              subject.groupId,
              hover.workspaceId,
              hover.placement,
            )
          : moveLeafToWorkspace(
              current,
              leafId,
              hover.workspaceId,
              hover.placement,
            );
      if (moved === current) {
        // Unknown destination workspace (or a no-op re-seat): decline the
        // claim so the release settles through the ordinary cancel.
        return false;
      }
      // `followMovedLeaf` lands move + switch in ONE `onWorkspacesChange`, the
      // same edge `move-leaf-to-workspace` takes. A host switching afterwards
      // from `onMoveLeaf` would paint an intermediate set with the leaf seated
      // only in an inactive workspace — under `inactiveWorkspaces: "unmount"`
      // that remounts the pane and drops its local state.
      const next: TilingWorkspaceSet = followMovedLeafRef.current
        ? switchWorkspace(moved, hover.workspaceId)
        : moved;
      const dropMoved: TilingWorkspaceMovedLeaves = {
        leafIds: (subject.kind === "group" ? subject.members : [{ id: leafId }]).map(
          (member: { readonly id: string }): string => member.id,
        ),
        to: hover.workspaceId,
      };
      applyWorkspaceStep(workspaceDropStep(current, next, leafId), "tab-drop", dropMoved);
      return true;
    },
    [applyWorkspaceStep, followMovedLeafRef, onExternalDrop, readSet],
  );
  return handleExternalDrop;
}
