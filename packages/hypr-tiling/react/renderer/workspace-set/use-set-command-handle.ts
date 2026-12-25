import * as React from "react";
import type { TilingWorkspaceStep } from "../../../engine/command-router";
import { queueFitRequest, switchFitWorkspace } from "../../../engine/fit-step";
import { EMPTY_MULTI_SELECTION_READ } from "../../../engine/multi-selection";
import { activeWorkspace, type TilingWorkspaceSet, workspaceSetEquals } from "../../../engine/workspace-set";
import type { TilingCommand, TilingCommandHandle, TilingMultiSelection } from "../../types";
import { useLatestRef } from "../../use-latest-ref";
import type { TilingWorkspaceCommandDispatchVia } from "../inner-renderer-props";
import type { WorkspaceSetRendererProps } from "./set-props";
import type { WorkspaceSetState } from "./use-set-reads";

/** What the handle's answers depend on beside the inner renderer's. */
export type WorkspaceSetHandleInputs = Pick<WorkspaceSetRendererProps, "workspaces" | "workspaceDefaults" | "fitToContent"> & {
  readonly workspacesEnabled: boolean;
  readonly followMovedLeaf: boolean;
};

/** The command handle in set mode: the inner renderer's answers, or the wrapper's while a workspace is empty. */
export function useWorkspaceSetCommandHandle(
  { workspaces, workspaceDefaults, fitToContent, workspacesEnabled, followMovedLeaf }: WorkspaceSetHandleInputs,
  ref: React.ForwardedRef<TilingCommandHandle>,
  { requests: { innerHandleRef, commandNotice, fitSlot }, reads: { readSet } }: WorkspaceSetState,
  {
    routeOwnWorkspaceCommand,
    runOwnWorkspaceCommand,
  }: {
    readonly routeOwnWorkspaceCommand: (command: TilingCommand) => TilingWorkspaceStep | null;
    readonly runOwnWorkspaceCommand: (command: TilingCommand, via: TilingWorkspaceCommandDispatchVia) => void;
  },
): void {
  // Without an inner renderer: is there a layout to fit all the same (one this handler gave the empty workspace).
  const hasFitToContentRef = useLatestRef<boolean>(fitToContent != null);
  const canFitOnArrival = React.useCallback(
    (): boolean => hasFitToContentRef.current && activeWorkspace(readSet())?.layout != null,
    [hasFitToContentRef, readSet],
  );

  React.useImperativeHandle(
    ref,
    (): TilingCommandHandle => ({
      dispatch: (command: TilingCommand): void => {
        // After a switch to an empty workspace in this handler the inner
        // renderer still draws the one left: the wrapper's own route answers.
        if (innerHandleRef.current != null && activeWorkspace(readSet())?.layout != null) {
          innerHandleRef.current.dispatch(command);
          return;
        }
        if (command.kind === "fit-to-content") {
          // A command in this handler filled an empty workspace: the inner renderer runs the fit once it is mounted.
          if (canFitOnArrival()) {
            fitSlot.write(queueFitRequest(switchFitWorkspace(fitSlot.read(), readSet().activeId), true));
          }
          return;
        }
        runOwnWorkspaceCommand(command, "command");
      },
      canRun: (command: TilingCommand): boolean =>
        innerHandleRef.current != null && activeWorkspace(readSet())?.layout != null
          ? innerHandleRef.current.canRun(command)
          : command.kind === "fit-to-content"
            ? canFitOnArrival()
            : routeOwnWorkspaceCommand(command) != null,
      subscribe: commandNotice.subscribe,
      version: commandNotice.version,
      // The multi-selection of the workspace on screen; none while it is empty.
      multiSelection: (): TilingMultiSelection =>
        innerHandleRef.current != null && activeWorkspace(readSet())?.layout != null
          ? innerHandleRef.current.multiSelection()
          : EMPTY_MULTI_SELECTION_READ,
    }),
    [canFitOnArrival, commandNotice, fitSlot, innerHandleRef, readSet, routeOwnWorkspaceCommand, runOwnWorkspaceCommand],
  );

  // The handle's listeners are told here, after the handle above is set and after every other layout effect of the
  // wrapper (the memory writes a `canRun` reads): the inner renderer may remount (an empty workspace has none), so
  // the notice is the wrapper's. The inner renderer asks for what it sees; the wrapper adds the set and its seed
  // (by value, a host may pass new equal objects), the capabilities and the follow switch, and tells once for the
  // commit. It runs in every wrapper commit.
  const seenWorkspaceInputsRef = React.useRef<{
    readonly workspaces: TilingWorkspaceSet;
    readonly workspaceDefaults: TilingWorkspaceSet | undefined;
    readonly workspacesEnabled: boolean;
    readonly followMovedLeaf: boolean;
  } | null>(null);
  React.useLayoutEffect((): void => {
    const seen = seenWorkspaceInputsRef.current;
    seenWorkspaceInputsRef.current = { workspaces, workspaceDefaults, workspacesEnabled, followMovedLeaf };
    if (
      seen == null ||
      !workspaceSetEquals(seen.workspaces, workspaces) ||
      (seen.workspaceDefaults === undefined) !== (workspaceDefaults === undefined) ||
      (seen.workspaceDefaults !== undefined &&
        workspaceDefaults !== undefined &&
        !workspaceSetEquals(seen.workspaceDefaults, workspaceDefaults)) ||
      seen.workspacesEnabled !== workspacesEnabled ||
      seen.followMovedLeaf !== followMovedLeaf
    ) {
      commandNotice.ask(true);
    }
    commandNotice.settle();
  });
}
