import * as React from "react";
import {
  canRunTilingCommand,
  routeTilingCommandVerdict,
  type TilingCommandState,
  type TilingCommandVerdict,
} from "../../../../engine/command-router";
import { commitPaneSwitcher, paneNumberOf, readNumberedPaneIds } from "../../../../engine/pane-switching";
import { paneControlCommand } from "../../../../engine/pane-controls";
import type { TilingCommand, TilingPaneSwitcherState } from "../../../types";
import { useTitleBarDoublePress } from "../../../use-title-bar-double-press";
import type { TilingWorkspaceCommandDispatchVia } from "../../inner-renderer-props";
import { type LatestRef, useLatestRef } from "../../../use-latest-ref";
import type { HeldAndMoving } from "../held/use-held-and-moving";
import type { CommandState } from "./use-command-state";
import type { FitRequests } from "./use-fit-requests";

/** The one dispatch every command goes through. */
export interface CommandDispatch {
  readonly canRunCommand: (command: TilingCommand) => boolean;
  readonly dispatchCommand: (command: TilingCommand, via?: TilingWorkspaceCommandDispatchVia) => boolean;
  readonly dispatchCommandRef: LatestRef<(command: TilingCommand, via?: TilingWorkspaceCommandDispatchVia) => boolean>;
  readonly countTitleBarPress: (leafId: string, event: React.PointerEvent<HTMLElement>) => void;
  readonly activatePaneTab: (leafId: string) => void;
  readonly commitPaneSwitcherSelection: () => void;
}

export function useCommandDispatch(stage: HeldAndMoving & {
  readonly state: CommandState;
  readonly flush: FitRequests;
}): CommandDispatch {
  const {
    requests: { requested, fitSlot },
    paneShort: { reportPaneShort },
    switches: { isTitleBarDoubleClickEnabled },
    machine: { controller },
    state: { paneWorkspaceIdRef, readCommandState, applyCommandStep },
    flush: { flushFit, askFit, holdReset },
  } = stage;
  /** Whether `command` would change anything now: exactly when `dispatchCommand` would. */
  const canRunCommand = React.useCallback(
    (command: TilingCommand): boolean => canRunTilingCommand(requested.read(readCommandState()), command),
    [readCommandState, requested],
  );

  // The ONE command path. The keyboard layer, the imperative handle, the tab
  // strip, the Group button and the pane title-bar controls (maximize,
  // collapse, sizing, acquire space) all funnel a `TilingCommand` through here:
  // snapshot, pure router, effect step. Returns `true` exactly when the router
  // returned a step, i.e. when `canRun` said so: the keyboard caller uses it to
  // decide `preventDefault`, so a command that changes nothing leaves its key to
  // the browser. The macOS-switcher held-modifier OVERLAY flow is NOT here: it is
  // a keyboard-only modal interaction kept in `runTilingKeyDown`; a direct
  // `focus-cycle` dispatch always activates immediately.
  const dispatchCommand = React.useCallback(
    (
      command: TilingCommand,
      via: TilingWorkspaceCommandDispatchVia = "command",
    ): boolean => {
      if (command.kind !== "fit-to-content" && fitSlot.read().pendingReset !== null && canRunCommand(command)) {
        // Only a fit joins a held reset: before any other command the reset is reported, and the command reads it.
        flushFit();
      }
      // The state this handler has asked for so far, laid over the commit.
      const state: TilingCommandState = requested.read(readCommandState());
      const verdict: TilingCommandVerdict = routeTilingCommandVerdict(state, command);
      if (!("step" in verdict)) {
        // An expand that stays collapsed for want of room changes nothing, and says so.
        if (verdict.refused === "fit") {
          reportPaneShort([verdict.paneShort]);
        }
        return false;
      }
      // The workspace this handler is on: the one it switched to, else the one drawn.
      const workspaceId: string = state.workspaces?.set.activeId ?? paneWorkspaceIdRef.current;
      if (verdict.step.fitToContent === true) {
        askFit(workspaceId);
        return true;
      }
      if (holdReset(command, verdict.step, workspaceId)) {
        return true;
      }
      applyCommandStep(verdict.step, via);
      if (verdict.step.paneShort !== undefined) {
        reportPaneShort([verdict.step.paneShort]);
      }
      return true;
    },
    [
      applyCommandStep,
      askFit,
      canRunCommand,
      fitSlot,
      flushFit,
      holdReset,
      paneWorkspaceIdRef,
      readCommandState,
      reportPaneShort,
      requested,
    ],
  );
  // The dispatch of the last commit, for the pane title-bar callbacks: a tile
  // may hold a callback across renders (a memoized handler, a timer), and its
  // press must act on the state of now, not of the render that made it.
  const dispatchCommandRef = useLatestRef(dispatchCommand);
  const countTitleBarPress = useTitleBarDoublePress({
    enabled: isTitleBarDoubleClickEnabled,
    isDragging: (): boolean => controller.getState().drag.phase === "dragging",
    onDouble: (leafId: string): void => {
      dispatchCommandRef.current(paneControlCommand(leafId, { kind: "maximize" }));
    },
  });

  // A pane tab, a switcher card and the switcher's commit are one command:
  // `focus-jump` with the pane's number in the state this handler has asked
  // for (a restore or a maximize earlier in the same handler counts). A pane
  // with no number there (its group now stands for another member) does
  // nothing. `focus-jump` focuses the pane and, while a pane is maximized,
  // maximizes it; it never moves document focus, so the strip's arrow keys
  // keep focus on the tab.
  const activatePaneTab = React.useCallback(
    (leafId: string): void => {
      const state: TilingCommandState = requested.read(readCommandState());
      const paneNumber: number | null = paneNumberOf(readNumberedPaneIds(state.layout, state.maximizedLeafId), leafId);
      if (paneNumber != null) {
        dispatchCommandRef.current({ kind: "focus-jump", paneNumber });
      }
    },
    [dispatchCommandRef, readCommandState, requested],
  );

  // Commit the in-flight switcher: activate the highlighted pane and close
  // the overlay. Reads the latest selection off the controller store so the
  // document keyup listener need not re-subscribe on every highlight advance.
  const commitPaneSwitcherSelection = React.useCallback((): void => {
    const switcherState: TilingPaneSwitcherState | null =
      controller.getState().switcher;
    if (switcherState != null) {
      activatePaneTab(commitPaneSwitcher(switcherState));
    }
    controller.setSwitcher(null);
  }, [activatePaneTab, controller]);
  return {
    canRunCommand, dispatchCommand, dispatchCommandRef, countTitleBarPress, activatePaneTab,
    commitPaneSwitcherSelection,
  };
}
