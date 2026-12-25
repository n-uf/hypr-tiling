import * as React from "react";
import type { TilingCommandStep } from "../../../../engine/command-router";
import type { TilingRequestedPatch } from "../../../../engine/command-chain";
import {
  firstShortLeafId,
  type FitFlushResult,
  type FitGate,
  type FitSlotState,
  fitStep,
  flushFitSlot,
  queueFitRequest,
  queueResetForFit,
  switchFitWorkspace,
} from "../../../../engine/fit-step";
import { fitLayoutToContent } from "../../../../engine/fit-layout";
import type { TilingCommand, TilingFitToContent, TilingLayoutNode } from "../../../types";
import { FIT_HOST_ANSWER_MS } from "../../fit-slot";
import type { HeldAndMoving } from "../held/use-held-and-moving";
import type { CommandState } from "./use-command-state";
import type { FitReadiness } from "./use-fit-gate";

/** Runs the waiting fit and reset. */
export interface FitRequests {
  readonly flushFit: () => void;
  readonly askFit: (workspaceId: string) => void;
  readonly holdReset: (command: TilingCommand, step: TilingCommandStep, workspaceId: string) => boolean;
}

export function useFitRequests(stage: HeldAndMoving & {
  readonly state: CommandState;
  readonly fit: FitReadiness;
}): FitRequests {
  const {
    props: { heldWorkspaceReset },
    requests: { frameLoop, requested, readLayout, fitSlot },
    paneShort: { reportPaneShort },
    host: { commitLayoutChange },
    size: { measuredSizeRef, tilesRef },
    resize: { configRef },
    state: { fitToContentRef },
    fit: {
      renderForFit, heldResetPatchRef, hostAnswerRef, fitAnswerTimerRef, clearFitAnswerTimer, reportedResetRef,
      isHostSettled, readFitGate,
    },
  } = stage;
  /** Run what waits in the slot, if the gate lets it: at most one layout change, and one report of a short pane. */
  const flushFit = React.useCallback((): void => {
    const slot: FitSlotState = fitSlot.read();
    if (!slot.held && slot.pendingReset === null) {
      clearFitAnswerTimer();
      return;
    }
    const fit: TilingFitToContent | undefined = fitToContentRef.current;
    const gate: FitGate = readFitGate();
    if (fitStep(slot.held, gate, fit != null).held) {
      if (isHostSettled()) {
        clearFitAnswerTimer(); // what still closes the gate opens it with a commit
      } else if (fitAnswerTimerRef.current == null) {
        // No commit comes from a host that refused the last report: ask again once its time is up. A layout reported in
        // this very handler has waited for nothing yet: the commit after it notes when it was reported.
        const answer = hostAnswerRef.current;
        const waited: number = requested.lastReportedLayout() !== answer.reported ? 0 : frameLoop.now() - answer.at;
        fitAnswerTimerRef.current = frameLoop.setTimer((): void => {
          fitAnswerTimerRef.current = null;
          renderForFit();
        }, Math.max(0, FIT_HOST_ANSWER_MS - waited));
      }
      return;
    }
    clearFitAnswerTimer();
    const patch = heldResetPatchRef.current;
    heldResetPatchRef.current = null;
    if (slot.pendingReset !== null && patch != null && requested.patch() === patch.asked) {
      requested.clear();
      requested.request(patch.before);
    }
    const ready: FitSlotState =
      slot.pendingReset !== null && heldWorkspaceReset != null
        ? { ...slot, pendingReset: heldWorkspaceReset.due() }
        : slot;
    const current: TilingLayoutNode = readLayout();
    const result: FitFlushResult = flushFitSlot(ready, current, gate, fit != null, (base: TilingLayoutNode) =>
      fit != null
        ? fitLayoutToContent(base, measuredSizeRef.current, configRef.current, fit, { tiles: tilesRef.current })
        : { layout: base, short: null },
    );
    fitSlot.write(result.state);
    if (ready.pendingReset !== null) {
      reportedResetRef.current = result.commit ? { from: current, to: result.layout, at: frameLoop.now() } : null;
    }
    if (ready.pendingReset !== null && heldWorkspaceReset != null) {
      // Also where the active layout stays as it is: the reset may change another workspace, or a name.
      heldWorkspaceReset.report(result.layout);
    } else if (result.commit) {
      commitLayoutChange(result.layout);
    }
    const leafId: string | null = result.short != null ? firstShortLeafId(result.layout, result.short) : null;
    if (result.short != null && leafId != null) {
      reportPaneShort([{ cause: "fit-to-content", leafId, applied: true, short: result.short }]);
    }
  }, [
    clearFitAnswerTimer,
    commitLayoutChange,
    configRef,
    fitSlot,
    fitToContentRef,
    frameLoop,
    heldWorkspaceReset,
    isHostSettled,
    readFitGate,
    readLayout,
    reportPaneShort,
    requested,
    tilesRef,
    fitAnswerTimerRef,
    heldResetPatchRef,
    hostAnswerRef,
    measuredSizeRef,
    renderForFit,
    reportedResetRef,
  ]);

  /** Fill the slot with a fit of the workspace this handler is on. */
  const askFit = React.useCallback(
    (workspaceId: string): void => {
      fitSlot.write(queueFitRequest(switchFitWorkspace(fitSlot.read(), workspaceId), true));
      renderForFit();
    },
    [fitSlot, renderForFit],
  );

  /** Hold the reset `step` makes for a fit after it. `false`: nothing to wait for, the caller applies the step. */
  const holdReset = React.useCallback(
    (command: TilingCommand, step: TilingCommandStep, workspaceId: string): boolean => {
      if (fitToContentRef.current == null) {
        return false;
      }
      const before: TilingRequestedPatch = requested.patch();
      let layoutOfReset: TilingLayoutNode | null = null;
      if (command.kind === "reset-layout" && step.layout !== undefined) {
        layoutOfReset = step.layout;
        requested.request({ layout: layoutOfReset });
      } else if (
        (command.kind === "reset-workspace" || command.kind === "reset-workspaces") &&
        step.workspaces !== undefined
      ) {
        layoutOfReset = heldWorkspaceReset?.hold(command, step.workspaces) ?? null;
      }
      if (layoutOfReset == null) {
        return false;
      }
      heldResetPatchRef.current = { before, asked: requested.patch() };
      fitSlot.write(queueResetForFit(switchFitWorkspace(fitSlot.read(), workspaceId), layoutOfReset));
      renderForFit();
      return true;
    },
    [fitSlot, fitToContentRef, heldWorkspaceReset, requested, heldResetPatchRef, renderForFit],
  );
  return { flushFit, askFit, holdReset };
}
