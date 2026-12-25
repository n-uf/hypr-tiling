import * as React from "react";
import type { TilingCommandGates } from "../../../engine/commands";
import type { TilingWorkspaceMemory } from "../../../engine/workspace-memory";
import { activeWorkspace, type TilingWorkspaceSet } from "../../../engine/workspace-set";
import type { TilingLayoutNode } from "../../types";
import { useLatestRef } from "../../use-latest-ref";
import type { RoutedWorkspaceSwitch } from "./set-props";
import type { WorkspaceSetMemory } from "./use-set-memory";
import type { WorkspaceSetRequests } from "./use-set-requests";

/** The set, the memory, the focus and the maximize as this handler asked for them, and the one way to change the set. */
export interface WorkspaceSetReads {
  readonly workspacesEnabledRef: React.RefObject<boolean>;
  readonly maximizeEnabledRef: React.RefObject<boolean>;
  readonly followMovedLeafRef: React.RefObject<boolean>;
  readonly readSet: () => TilingWorkspaceSet;
  readonly emitSet: (next: TilingWorkspaceSet) => void;
  readonly readMemory: () => TilingWorkspaceMemory;
  readonly readFocus: () => string | null | undefined;
  readonly readMaximize: () => string | null;
}

/** What the wrapper holds and how its handlers read it: what every hook that changes the set works on. */
export interface WorkspaceSetState {
  readonly memory: WorkspaceSetMemory;
  readonly requests: WorkspaceSetRequests;
  readonly reads: WorkspaceSetReads;
}

export function useWorkspaceSetReads(
  {
    wrapperGates,
    workspacesEnabled,
    followMovedLeaf,
  }: {
    readonly wrapperGates: TilingCommandGates;
    readonly workspacesEnabled: boolean;
    readonly followMovedLeaf: boolean;
  },
  { memoryRef, routedSwitchRef, stepStaleRef, effectiveFocusedLeafId, effectiveMaximizedLeafId }: WorkspaceSetMemory,
  { workspacesRef, onWorkspacesChangeRef, requestedState, fitSlot, heldResetRef }: WorkspaceSetRequests,
): WorkspaceSetReads {
  const workspacesEnabledRef = useLatestRef<boolean>(workspacesEnabled);
  const maximizeEnabledRef = useLatestRef<boolean>(wrapperGates.maximizeEnabled);
  const followMovedLeafRef = useLatestRef<boolean>(followMovedLeaf);
  const focusedLeafRef = useLatestRef<string | null | undefined>(effectiveFocusedLeafId);
  const maximizedLeafRef = useLatestRef<string | null>(effectiveMaximizedLeafId);

  // The set, the memory, the focus and the maximize as this handler asked for
  // them, else as committed. Every reader that decides a set change reads the
  // set here, and every set change is requested before it is reported
  // (`emitSet`), so commands in one handler build on each other's sets.
  const readSet = React.useCallback(
    (): TilingWorkspaceSet => requestedState.patch().set ?? workspacesRef.current,
    [requestedState, workspacesRef],
  );
  const emitSet = React.useCallback(
    (next: TilingWorkspaceSet): void => {
      if (heldResetRef.current?.step.next === readSet()) {
        // A change built on a reset still held: it carries the reset to the host, so the reset is not reported again.
        heldResetRef.current = null;
        fitSlot.write({ ...fitSlot.read(), pendingReset: null });
      }
      // The layout the inner renderer reads is the set's active one.
      const layoutOfNext: TilingLayoutNode | null = activeWorkspace(next)?.layout ?? null;
      // A change after a command's switch in this handler: the set the commit
      // draws is this one, and the switch's arrival is still reported.
      const routed: RoutedWorkspaceSwitch | null = routedSwitchRef.current;
      if (routed != null && routed.set === readSet()) {
        routedSwitchRef.current = { ...routed, set: next };
      }
      const stale = stepStaleRef.current;
      if (stale != null && stale.set === readSet()) {
        stepStaleRef.current = { ...stale, set: next };
      }
      requestedState.request(layoutOfNext != null ? { set: next, layout: layoutOfNext } : { set: next });
      // A set reports its active layout too: the idle settle compares it with what the host holds.
      if (layoutOfNext != null) {
        requestedState.noteReportedLayout(layoutOfNext);
      }
      onWorkspacesChangeRef.current(next);
    },
    [fitSlot, heldResetRef, onWorkspacesChangeRef, readSet, requestedState, routedSwitchRef, stepStaleRef],
  );
  const readMemory = React.useCallback(
    (): TilingWorkspaceMemory => requestedState.patch().memory ?? memoryRef.current,
    [memoryRef, requestedState],
  );
  /** `undefined`: no focus held yet (uncontrolled, nothing reported). */
  const readFocus = React.useCallback((): string | null | undefined => {
    const held: string | null | undefined = requestedState.patch().focusedLeafId;
    return held !== undefined ? held : focusedLeafRef.current;
  }, [focusedLeafRef, requestedState]);
  const readMaximize = React.useCallback((): string | null => {
    const held: string | null | undefined = requestedState.patch().maximizedLeafId;
    return held !== undefined ? held : maximizedLeafRef.current;
  }, [maximizedLeafRef, requestedState]);
  return {
    workspacesEnabledRef,
    maximizeEnabledRef,
    followMovedLeafRef,
    readSet,
    emitSet,
    readMemory,
    readFocus,
    readMaximize,
  };
}
