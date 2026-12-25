import * as React from "react";
import { setWorkspaceLayout, type TilingWorkspaceSet } from "../../../engine/workspace-set";
import type { TilingControlledChangeReason, TilingLayoutNode } from "../../types";
import type { WorkspaceSetRendererProps } from "./set-props";
import type { WorkspaceSetState } from "./use-set-reads";

/** What the inner renderer reports, folded back into the set and the wrapper's own focus and maximize. */
export interface WorkspaceSetReports {
  readonly handleLayoutChange: (nextLayout: TilingLayoutNode) => void;
  readonly handleFocusedLeafChange: (leafId: string, reason: TilingControlledChangeReason) => void;
  readonly handleMaximizedLeafChange: (leafId: string | null, reason: TilingControlledChangeReason) => void;
}

export function useWorkspaceSetReports(
  { onFocusedLeafChange, onMaximizedLeafChange }: Pick<WorkspaceSetRendererProps, "onFocusedLeafChange" | "onMaximizedLeafChange">,
  state: WorkspaceSetState,
): WorkspaceSetReports {
  const { focusControlledByHost, maximizeControlledByHost, setOwnFocusedLeafId, setOwnMaximizedLeafId } = state.memory;
  const { emitSet, readSet } = state.reads;
  const handleLayoutChange = React.useCallback(
    (nextLayout: TilingLayoutNode): void => {
      const current: TilingWorkspaceSet = readSet(); // the layout edit's set
      const next: TilingWorkspaceSet = setWorkspaceLayout(
        current,
        current.activeId,
        nextLayout,
      );
      if (next !== current) {
        emitSet(next);
      }
    },
    [emitSet, readSet],
  );

  const handleFocusedLeafChange = React.useCallback(
    (leafId: string, reason: TilingControlledChangeReason): void => {
      if (!focusControlledByHost) {
        setOwnFocusedLeafId(leafId);
      }
      onFocusedLeafChange?.(leafId, reason);
    },
    [focusControlledByHost, onFocusedLeafChange, setOwnFocusedLeafId],
  );

  const handleMaximizedLeafChange = React.useCallback(
    (leafId: string | null, reason: TilingControlledChangeReason): void => {
      if (!maximizeControlledByHost) {
        setOwnMaximizedLeafId(leafId);
      }
      onMaximizedLeafChange?.(leafId, reason);
    },
    [maximizeControlledByHost, onMaximizedLeafChange, setOwnMaximizedLeafId],
  );
  return { handleLayoutChange, handleFocusedLeafChange, handleMaximizedLeafChange };
}
