import * as React from "react";
import {
  routeWorkspaceCommand,
  type TilingWorkspaceCommandState,
  type TilingWorkspaceStep,
} from "../../../engine/command-router";
import { settleStaleFocusAndMaximize, type TilingStaleSettle } from "../../../engine/command-step";
import { isWorkspaceNavigationCommand } from "../../../engine/commands";
import { activeWorkspace, setWorkspaceLayout } from "../../../engine/workspace-set";
import type { TilingCommand, TilingLayoutNode } from "../../types";
import type { TilingHeldWorkspaceReset } from "../inner-renderer-props";
import type { WorkspaceSetWiring } from "./set-wiring";
import type { ApplyWorkspaceStep } from "./use-apply-workspace-step";

/** The workspace reset that waits in the fit slot for a fit asked for in the same handler. */
export function useHeldWorkspaceReset(
  { requests, reads }: WorkspaceSetWiring,
  applyWorkspaceStep: ApplyWorkspaceStep,
  readWorkspaceCommandState: () => TilingWorkspaceCommandState,
): TilingHeldWorkspaceReset {
  const { requestedState, heldResetRef } = requests;
  const { maximizeEnabledRef, readFocus, readMaximize, readSet } = reads;
  // A workspace reset waiting in the fit slot. The set it asks for is requested
  // at once, with the focus and the maximize its commit would leave, so a
  // command or a `canRun` after it in the handler reads them; it is reported
  // (as the whole step a command makes) when the slot runs. A reset whose set
  // is no longer the host's by then (it waited out a drag) is asked again.
  const heldWorkspaceReset: TilingHeldWorkspaceReset = React.useMemo(
    (): TilingHeldWorkspaceReset => ({
      hold: (command: TilingCommand, step: TilingWorkspaceStep): TilingLayoutNode | null => {
        const layoutOfNext: TilingLayoutNode | null = activeWorkspace(step.next)?.layout ?? null;
        if (layoutOfNext == null || step.next.activeId !== step.current.activeId) {
          return null;
        }
        const settled: TilingStaleSettle = settleStaleFocusAndMaximize(
          layoutOfNext,
          readFocus() ?? null,
          readMaximize(),
          maximizeEnabledRef.current,
        );
        requestedState.request({
          set: step.next,
          layout: layoutOfNext,
          maximizedLeafId: settled.maximize,
          ...(settled.focus != null ? { focusedLeafId: settled.focus } : {}),
        });
        heldResetRef.current = { command, step };
        return layoutOfNext;
      },
      due: (): TilingLayoutNode | null => {
        const held = heldResetRef.current;
        if (held == null || !isWorkspaceNavigationCommand(held.command)) {
          return null;
        }
        if (held.step.current === readSet()) {
          return activeWorkspace(held.step.next)?.layout ?? null;
        }
        const step: TilingWorkspaceStep | null = routeWorkspaceCommand(
          readWorkspaceCommandState(),
          readFocus() ?? null,
          held.command,
          readMaximize(),
        );
        const layoutOfNext: TilingLayoutNode | null =
          step != null && step.next.activeId === step.current.activeId ? (activeWorkspace(step.next)?.layout ?? null) : null;
        heldResetRef.current = step != null && layoutOfNext != null ? { command: held.command, step } : null;
        return layoutOfNext;
      },
      report: (nextLayout: TilingLayoutNode): void => {
        const held = heldResetRef.current;
        heldResetRef.current = null;
        if (held != null) {
          const { step } = held;
          applyWorkspaceStep(
            { ...step, next: setWorkspaceLayout(step.next, step.next.activeId, nextLayout) },
            "command",
          );
        }
      },
    }),
    [
      applyWorkspaceStep,
      heldResetRef,
      maximizeEnabledRef,
      readFocus,
      readMaximize,
      readSet,
      readWorkspaceCommandState,
      requestedState,
    ],
  );
  return heldWorkspaceReset;
}
