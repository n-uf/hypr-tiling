import * as React from "react";
import { routeWorkspaceCommand, type TilingWorkspaceStep } from "../../../engine/command-router";
import { isWorkspaceNavigationCommand } from "../../../engine/commands";
import type { TilingCommand, TilingCommandHandle, TilingOnExternalDrop } from "../../types";
import type { TilingWorkspaceCommandDispatchVia } from "../inner-renderer-props";
import type { WorkspaceSetRendererProps } from "./set-props";
import { useWorkspaceSetCommandHandle, type WorkspaceSetHandleInputs } from "./use-set-command-handle";
import type { WorkspaceSetState } from "./use-set-reads";
import type { WorkspaceSetSteps } from "./use-set-steps";
import { useWorkspaceTabDrop } from "./use-workspace-tab-drop";

/** The wrapper's own command routes and the handle the host gets. */
export interface WorkspaceSetCommands {
  readonly handleExternalDrop: TilingOnExternalDrop;
  readonly runOwnWorkspaceCommand: (command: TilingCommand, via: TilingWorkspaceCommandDispatchVia) => void;
}

export function useWorkspaceSetCommands(
  props: Pick<WorkspaceSetRendererProps, "onExternalDrop"> & WorkspaceSetHandleInputs,
  ref: React.ForwardedRef<TilingCommandHandle>,
  state: WorkspaceSetState,
  { readWorkspaceCommandState, applyWorkspaceStep }: WorkspaceSetSteps,
): WorkspaceSetCommands {
  const { workspacesEnabledRef, readFocus, readMaximize } = state.reads;
  const handleExternalDrop: TilingOnExternalDrop = useWorkspaceTabDrop(props.onExternalDrop, state, applyWorkspaceStep);

  // Without an inner renderer (an empty workspace) and for a swipe, the
  // wrapper asks the router's workspace half itself, behind the same gate.
  const routeOwnWorkspaceCommand = React.useCallback(
    (command: TilingCommand): TilingWorkspaceStep | null =>
      isWorkspaceNavigationCommand(command) && workspacesEnabledRef.current
        ? routeWorkspaceCommand(readWorkspaceCommandState(), readFocus() ?? null, command, readMaximize())
        : null,
    [readFocus, readMaximize, readWorkspaceCommandState, workspacesEnabledRef],
  );
  const runOwnWorkspaceCommand = React.useCallback(
    (command: TilingCommand, via: TilingWorkspaceCommandDispatchVia): void => {
      const step: TilingWorkspaceStep | null = routeOwnWorkspaceCommand(command);
      if (step != null) {
        applyWorkspaceStep(step, via);
      }
    },
    [applyWorkspaceStep, routeOwnWorkspaceCommand],
  );
  useWorkspaceSetCommandHandle(props, ref, state, { routeOwnWorkspaceCommand, runOwnWorkspaceCommand });
  return { handleExternalDrop, runOwnWorkspaceCommand };
}
