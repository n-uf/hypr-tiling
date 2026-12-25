import * as React from "react";
import type { TilingLiftRecord } from "../../../engine/maximize-lift";
import {
  drawnMemoryEntry,
  forgottenWorkspaceIds,
  rememberedFocusEntry,
  type TilingWorkspaceArrival,
  type TilingWorkspaceCommitRecord,
  type TilingWorkspaceMemoryEntry,
  workspaceArrivalFor,
} from "../../../engine/workspace-memory";
import type { TilingWorkspace, TilingWorkspaceSet } from "../../../engine/workspace-set";
import type { TilingStaleReported } from "../inner-renderer-props";
import type { RoutedWorkspaceSwitch, StepStaleRecord, WorkspaceSetRendererProps } from "./set-props";

/** What each workspace comes back with, and the focus and maximize the wrapper holds for a host that does not. */
export interface WorkspaceSetMemory {
  readonly memoryRef: React.RefObject<Map<string, TilingWorkspaceMemoryEntry>>;
  readonly liftRecordRef: React.RefObject<TilingLiftRecord | null>;
  readonly routedSwitchRef: React.RefObject<RoutedWorkspaceSwitch | null>;
  readonly stepStaleRef: React.RefObject<StepStaleRecord | null>;
  readonly setOwnFocusedLeafId: (leafId: string) => void;
  readonly setOwnMaximizedLeafId: (leafId: string | null) => void;
  readonly focusControlledByHost: boolean;
  readonly maximizeControlledByHost: boolean;
  readonly effectiveFocusedLeafId: string | null | undefined;
  readonly effectiveMaximizedLeafId: string | null;
  readonly workspaceArrival: TilingWorkspaceArrival | undefined;
  readonly staleReported: TilingStaleReported | undefined;
  readonly handleWorkspaceDrawn: (workspaceId: string, focus: string | null, maximize: string | null) => void;
  readonly rememberFocus: (workspaceId: string, leafId: string) => void;
}

export function useWorkspaceSetMemory({
  workspaces,
  activeId,
  focusedLeafId,
  maximizedLeafId,
}: Pick<WorkspaceSetRendererProps, "workspaces" | "focusedLeafId" | "maximizedLeafId"> & {
  readonly activeId: string;
}): WorkspaceSetMemory {
  // A workspace comes back as you left it. The memory holds, per workspace,
  // what it last drew (the inner renderer says so after every commit), and
  // the switch routes write the focus a destination should show (a pane moved
  // or revealed there). Both kinds of host get the same memory: for a kind
  // the host does not control, the wrapper holds the value itself and applies
  // every report, as an echo host does. On arrival the inner renderer replaces
  // an inherited value with the remembered one (its arrival rule).
  const memoryRef = React.useRef<Map<string, TilingWorkspaceMemoryEntry>>(
    new Map<string, TilingWorkspaceMemoryEntry>(),
  );
  const [ownFocusedLeafId, setOwnFocusedLeafId] = React.useState<string | undefined>(undefined);
  const [ownMaximizedLeafId, setOwnMaximizedLeafId] = React.useState<string | null>(null);
  const focusControlledByHost: boolean = focusedLeafId !== undefined;
  const maximizeControlledByHost: boolean = maximizedLeafId !== undefined;
  // `undefined` only before the inner renderer first reports a focus of its own.
  const effectiveFocusedLeafId: string | null | undefined = focusControlledByHost
    ? focusedLeafId
    : ownFocusedLeafId;
  const effectiveMaximizedLeafId: string | null = maximizeControlledByHost
    ? (maximizedLeafId ?? null)
    : ownMaximizedLeafId;

  // An arrival: a render that draws a workspace other than the one last
  // committed (the wrapper stays mounted across an empty workspace, so a visit
  // to one counts). A held value equal to the one in that commit is
  // inherited; one the host changed in this render is its choice for the
  // workspace. The inner renderer reads it once, in its commit.
  const committedRef = React.useRef<TilingWorkspaceCommitRecord | null>(null);
  // The lift of the workspace on screen, mirrored by the inner renderer after
  // each commit (`../engine/maximize-lift`).
  const liftRecordRef = React.useRef<TilingLiftRecord | null>(null);
  // Render reads two commit-time records here on purpose: an arrival is, by
  // definition, this render compared with the last commit (`committedRef`,
  // written after each commit), and it inherits what the workspace last drew
  // (`memoryRef`, written by commits and the switch routes). Held as state,
  // the arrival would outlive its render, and following each focus and
  // maximize would cost a render per change.
  const arrivalAtRender: TilingWorkspaceArrival | undefined = workspaceArrivalFor(
    // eslint-disable-next-line react-hooks/refs -- an arrival compares this render with the commit-time records above
    committedRef.current, memoryRef.current,
    activeId,
    effectiveFocusedLeafId,
    effectiveMaximizedLeafId,
  );
  // The last switch a command made: the set it asked for, and what each
  // workspace it left in that handler comes back with. A render of that very
  // set (the host took the switch) arrives with its reports already made, and
  // its commit keeps that memory. A host that rebuilds the set gets the
  // arrival reported at the commit, and the memory its commits drew.
  const routedSwitchRef = React.useRef<RoutedWorkspaceSwitch | null>(null);
  const workspaceArrival: TilingWorkspaceArrival | undefined =
    // eslint-disable-next-line react-hooks/refs -- the same commit-time record as above: the switch this render draws
    arrivalAtRender != null && routedSwitchRef.current?.set === workspaces
      ? { ...arrivalAtRender, reported: true }
      : arrivalAtRender;
  // The stale focus and maximize a command reported in the workspace on screen, with the set it asked for. A render of
  // that set tells the inner renderer, whose commit then reports them no more.
  const stepStaleRef = React.useRef<{ readonly set: TilingWorkspaceSet; readonly reported: TilingStaleReported } | null>(
    null,
  );
  const staleReported: TilingStaleReported | undefined =
    // eslint-disable-next-line react-hooks/refs -- the same commit-time record as above: the stale reports this render draws
    stepStaleRef.current?.set === workspaces ? stepStaleRef.current.reported : undefined;
  React.useLayoutEffect((): void => {
    committedRef.current = {
      activeId,
      focus: effectiveFocusedLeafId,
      maximize: effectiveMaximizedLeafId,
    };
    if (stepStaleRef.current?.set === workspaces) {
      stepStaleRef.current = null;
    }
    const routed: RoutedWorkspaceSwitch | null = routedSwitchRef.current;
    if (routed != null && routed.set === workspaces) {
      routedSwitchRef.current = null;
      // The workspace on screen keeps what it draws (the inner renderer told
      // the memory first: a child's effects run before its parent's).
      for (const [workspaceId, entry] of routed.left) {
        if (workspaceId !== activeId) {
          memoryRef.current.set(workspaceId, entry);
        }
      }
    }
  });
  // A removed workspace's memory goes with it.
  React.useLayoutEffect((): void => {
    const memory: Map<string, TilingWorkspaceMemoryEntry> = memoryRef.current;
    if (memory.size === 0) {
      return;
    }
    const ids: ReadonlyArray<string> = workspaces.workspaces.map((workspace: TilingWorkspace): string => workspace.id);
    for (const workspaceId of forgottenWorkspaceIds(memory, ids)) {
      memory.delete(workspaceId);
    }
  }, [workspaces]);
  const handleWorkspaceDrawn = React.useCallback(
    (workspaceId: string, focus: string | null, maximize: string | null): void => {
      memoryRef.current.set(workspaceId, drawnMemoryEntry(focus, maximize));
    },
    [],
  );
  /** A switch route sets the focus its destination comes back with. */
  const rememberFocus = React.useCallback((workspaceId: string, leafId: string): void => {
    const memory: Map<string, TilingWorkspaceMemoryEntry> = memoryRef.current;
    memory.set(workspaceId, rememberedFocusEntry(memory.get(workspaceId), leafId));
  }, []);
  // eslint-disable-next-line react-hooks/refs -- the commit-time records read above (the arrival, the stale reports), passed on as they are
  return {
    memoryRef,
    liftRecordRef,
    routedSwitchRef,
    stepStaleRef,
    setOwnFocusedLeafId,
    setOwnMaximizedLeafId,
    focusControlledByHost,
    maximizeControlledByHost,
    effectiveFocusedLeafId,
    effectiveMaximizedLeafId,
    workspaceArrival,
    // eslint-disable-next-line react-hooks/refs -- the commit-time record read above, passed on as it is
    staleReported,
    handleWorkspaceDrawn,
    rememberFocus,
  };
}
