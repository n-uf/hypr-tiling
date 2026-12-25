import * as React from "react";
import type { TilingWorkspace, TilingWorkspaceSet } from "../../engine/workspace-set";
import type { TilingWorkspaceTransitionDirection } from "../../engine/workspace-transition";
import type { WorkspaceTransitionSettleKind, WorkspaceTransitionStageHandle } from "../workspace-transition";
import { workspaceSwitchDirection } from "./cards";
import type { TilingWorkspaceTransitionBridge, WorkspaceSwipeStage } from "./types";
import type { WorkspaceStageRefs } from "./use-stage-refs";

/** Arming the stage for a switch and settling it once the switch is in the DOM. */
export interface WorkspaceStageSwitches {
  readonly releaseSettleHold: () => void;
  readonly begin: (to: string, direction: TilingWorkspaceTransitionDirection, swipe: boolean) => void;
  readonly emitSwitch: WorkspaceSwipeStage["emitSwitch"];
  readonly onBeforeSwitch: WorkspaceSwipeStage["onBeforeSwitch"];
  readonly onAfterSwitch: WorkspaceSwipeStage["onAfterSwitch"];
  readonly onSettled: TilingWorkspaceTransitionBridge["onSettled"];
}

/** The switch handlers of `useWorkspaceSwipeStage`: `begin` before the tree changes, `finish` after. */
export function useWorkspaceStageSwitches(workspaces: TilingWorkspaceSet, refs: WorkspaceStageRefs): WorkspaceStageSwitches {
  const { stageRef, armedForRef, emittedSwitchToRef, settleHoldRef, workspacesRef, cardOfRef } = refs;

  const releaseSettleHold = React.useCallback((): void => {
    const done: (() => void) | null = settleHoldRef.current;
    if (done == null) {
      return;
    }
    settleHoldRef.current = null;
    done();
  }, [settleHoldRef]);

  const begin = React.useCallback(
    (to: string, direction: TilingWorkspaceTransitionDirection, swipe: boolean): void => {
      const stage: WorkspaceTransitionStageHandle | null = stageRef.current;
      if (stage == null || armedForRef.current === to) {
        return;
      }
      // `begin` for another target drops the in-flight clone without a settle: a swipe settle held on that clone
      // would never be released.
      releaseSettleHold();
      armedForRef.current = to;
      // A swipe held towards a workspace shows its card in the incoming slot: the live tree is still the workspace
      // being left, and a peek mounts no pane of the one ahead.
      const target: TilingWorkspace | undefined = swipe
        ? workspacesRef.current.workspaces.find((workspace: TilingWorkspace): boolean => workspace.id === to)
        : undefined;
      stage.begin(target == null ? { direction } : { direction, card: cardOfRef.current(target) });
    },
    [armedForRef, cardOfRef, releaseSettleHold, stageRef, workspacesRef],
  );

  const emitSwitch = React.useCallback(
    (to: string, direction: TilingWorkspaceTransitionDirection): void => {
      emittedSwitchToRef.current = to;
      begin(to, direction, false);
    },
    [begin, emittedSwitchToRef],
  );

  // Called by the sentinel's `getSnapshotBeforeUpdate`, which runs before this commit's insertion effects: the set it
  // switches in is this render's, not the last commit's.
  const onBeforeSwitch = React.useCallback(
    (from: string, to: string): void => {
      begin(to, workspaceSwitchDirection(workspaces, from, to), false);
    },
    [begin, workspaces],
  );

  const onAfterSwitch = React.useCallback((): void => {
    emittedSwitchToRef.current = null;
    if (armedForRef.current == null) {
      return;
    }
    armedForRef.current = null;
    const stage: WorkspaceTransitionStageHandle | null = stageRef.current;
    if (stage == null) {
      // Switched into a view with no stage mounted (an empty workspace in the renderer): nothing would report
      // settled, so a held swipe settle is released here.
      releaseSettleHold();
      return;
    }
    stage.finish("commit");
  }, [armedForRef, emittedSwitchToRef, releaseSettleHold, stageRef]);

  const onSettled = React.useCallback(
    (_kind: WorkspaceTransitionSettleKind): void => {
      releaseSettleHold();
    },
    [releaseSettleHold],
  );

  // A switch the host never applied (or one into or out of a view with no stage) must not leave a stale mark.
  const activeId: string = workspaces.activeId;
  React.useEffect((): void => {
    emittedSwitchToRef.current = null;
  }, [activeId, emittedSwitchToRef, workspaces]);

  return { releaseSettleHold, begin, emitSwitch, onBeforeSwitch, onAfterSwitch, onSettled };
}
