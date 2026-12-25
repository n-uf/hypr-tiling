import * as React from "react";
import { createTilingRequestedState, type TilingRequestedState } from "../../../engine/command-chain";
import { createCommandNotice, type TilingCommandNotice } from "../../../engine/command-notice";
import type { TilingWorkspaceStep } from "../../../engine/command-router";
import { type FitSlotState, switchFitWorkspace } from "../../../engine/fit-step";
import type { TilingWorkspaceSet } from "../../../engine/workspace-set";
import type { TilingCommand, TilingCommandHandle } from "../../types";
import { useLatestRef } from "../../use-latest-ref";
import { createTilingFitSlot, type TilingFitSlot } from "../fit-slot";
import type { HeldWorkspaceResetStep, WorkspaceSetRendererProps } from "./set-props";

/** The wrapper's latest props for its handlers, and what outlives the inner renderer: requests, notice and fit slot. */
export interface WorkspaceSetRequests {
  readonly workspacesRef: React.RefObject<TilingWorkspaceSet>;
  readonly workspaceDefaultsRef: React.RefObject<TilingWorkspaceSet | undefined>;
  readonly onWorkspacesChangeRef: React.RefObject<WorkspaceSetRendererProps["onWorkspacesChange"]>;
  readonly onMoveLeafRef: React.RefObject<WorkspaceSetRendererProps["onMoveLeaf"]>;
  readonly onWorkspaceSwitchRef: React.RefObject<WorkspaceSetRendererProps["onWorkspaceSwitch"]>;
  readonly innerHandleRef: React.RefObject<TilingCommandHandle | null>;
  readonly requestedState: TilingRequestedState;
  readonly commandNotice: TilingCommandNotice;
  readonly fitSlot: TilingFitSlot;
  readonly heldResetRef: React.RefObject<HeldWorkspaceResetStep | null>;
}

export function useWorkspaceSetRequests({
  workspaces,
  workspaceDefaults,
  onWorkspacesChange,
  onMoveLeaf,
  onWorkspaceSwitch,
  activeId,
}: Pick<
  WorkspaceSetRendererProps,
  "workspaces" | "workspaceDefaults" | "onWorkspacesChange" | "onMoveLeaf" | "onWorkspaceSwitch"
> & { readonly activeId: string }): WorkspaceSetRequests {
  const workspacesRef = useLatestRef<TilingWorkspaceSet>(workspaces);
  const workspaceDefaultsRef = useLatestRef<TilingWorkspaceSet | undefined>(workspaceDefaults);
  const onWorkspacesChangeRef = useLatestRef(onWorkspacesChange);
  const onMoveLeafRef = useLatestRef(onMoveLeaf);
  const onWorkspaceSwitchRef = useLatestRef(onWorkspaceSwitch);
  const innerHandleRef = React.useRef<TilingCommandHandle | null>(null);
  // The requested state is the wrapper's: the inner renderer remounts on a
  // switch and is absent on an empty workspace, and the holder outlives both.
  // A commit of either clears it.
  const [requestedState] = React.useState<TilingRequestedState>(
    (): TilingRequestedState => createTilingRequestedState(),
  );
  // The handle's notice is the wrapper's too (the inner renderer asks it, and the wrapper tells last, after its own
  // effects).
  const [commandNotice] = React.useState<TilingCommandNotice>(
    (): TilingCommandNotice => createCommandNotice(),
  );
  // The fit slot is the wrapper's for the same reason, with the workspace reset
  // that waits in it (`heldWorkspaceReset` below).
  const [fitSlot] = React.useState<TilingFitSlot>((): TilingFitSlot => createTilingFitSlot(activeId));
  const heldResetRef = React.useRef<{ readonly command: TilingCommand; readonly step: TilingWorkspaceStep } | null>(null);
  React.useInsertionEffect((): void => {
    requestedState.clear(); // the wrapper's commit clears what was requested
    commandNotice.begin(true); // and opens the commit's one notification
  });
  // A commit that draws another workspace empties the slot, before the inner
  // renderer's layout effects run it: a fit or a reset asked for the workspace
  // left never lands on the one arrived at. One asked for the workspace
  // arrived at (after the switch, in the same handler) stays. The workspace
  // step of a reset goes with the reset.
  React.useInsertionEffect((): void => {
    const slot: FitSlotState = switchFitWorkspace(fitSlot.read(), activeId);
    fitSlot.write(slot);
    if (slot.pendingReset === null) {
      heldResetRef.current = null;
    }
  }, [activeId, fitSlot]);
  return {
    workspacesRef,
    workspaceDefaultsRef,
    onWorkspacesChangeRef,
    onMoveLeafRef,
    onWorkspaceSwitchRef,
    innerHandleRef,
    requestedState,
    commandNotice,
    fitSlot,
    heldResetRef,
  };
}
