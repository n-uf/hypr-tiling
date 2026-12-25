import * as React from "react";
import type { TilingWorkspaceCommandState } from "../../../engine/command-router";
import { queryWorkspaceSet, type TilingWorkspaceSet } from "../../../engine/workspace-set";
import type { TilingHeldWorkspaceReset } from "../inner-renderer-props";
import type { WorkspaceSetWiring } from "./set-wiring";
import { type ApplyWorkspaceStep, useApplyWorkspaceStep } from "./use-apply-workspace-step";
import { useHeldWorkspaceReset } from "./use-held-workspace-reset";

/** The router's workspace half: the state it reads, and the steps it returns applied to the set. */
export interface WorkspaceSetSteps {
  readonly readWorkspaceCommandState: () => TilingWorkspaceCommandState;
  readonly applyWorkspaceStep: ApplyWorkspaceStep;
  readonly heldWorkspaceReset: TilingHeldWorkspaceReset;
}

export function useWorkspaceSetSteps(wiring: WorkspaceSetWiring): WorkspaceSetSteps {
  const { workspaceDefaultsRef } = wiring.requests;
  const { followMovedLeafRef, readFocus, readMemory, readSet } = wiring.reads;
  // The workspace half of the router's state, read when the router asks. The
  // active workspace's tiles are worked out once per set (`canRun` asks in
  // render).
  const activeTileIdsRef = React.useRef<{
    readonly set: TilingWorkspaceSet;
    readonly tileIds: ReadonlyArray<string>;
  } | null>(null);
  const readWorkspaceCommandState = React.useCallback(
    (): TilingWorkspaceCommandState => {
      const set: TilingWorkspaceSet = readSet(); // the router's set
      if (activeTileIdsRef.current?.set !== set) {
        activeTileIdsRef.current = {
          set,
          tileIds: [...new Set<string>(queryWorkspaceSet(set).tileIds(set.activeId))],
        };
      }
      return {
        set,
        defaults: workspaceDefaultsRef.current,
        followMovedLeaf: followMovedLeafRef.current,
        memory: readMemory(),
        focusHeld: readFocus() !== undefined,
        activeTileIds: activeTileIdsRef.current.tileIds,
      };
    },
    [followMovedLeafRef, readFocus, readMemory, readSet, workspaceDefaultsRef],
  );
  const applyWorkspaceStep: ApplyWorkspaceStep = useApplyWorkspaceStep(wiring);
  const heldWorkspaceReset: TilingHeldWorkspaceReset = useHeldWorkspaceReset(wiring, applyWorkspaceStep, readWorkspaceCommandState);
  return { readWorkspaceCommandState, applyWorkspaceStep, heldWorkspaceReset };
}
