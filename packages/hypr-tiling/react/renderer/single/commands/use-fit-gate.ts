import * as React from "react";
import type { TilingRequestedPatch } from "../../../../engine/command-chain";
import type { FitGate } from "../../../../engine/fit-step";
import type { TilingLayoutNode } from "../../../types";
import { FIT_HOST_ANSWER_MS } from "../../fit-slot";
import type { HeldAndMoving } from "../held/use-held-and-moving";
import type { CommandState } from "./use-command-state";

/** When a fit may run: what the host has answered and what is drawn. */
export interface FitReadiness {
  readonly renderForFit: () => void;
  readonly heldResetPatchRef: React.RefObject<{ readonly before: TilingRequestedPatch; readonly asked: TilingRequestedPatch } | null>;
  readonly hostAnswerRef: React.RefObject<{ readonly reported: TilingLayoutNode | null; readonly at: number; readonly answered: boolean }>;
  readonly lastDrawnLayoutRef: React.RefObject<TilingLayoutNode | null>;
  readonly lastDrawnWorkspaceIdRef: React.RefObject<string>;
  readonly fitAnswerTimerRef: React.RefObject<number | null>;
  readonly clearFitAnswerTimer: () => void;
  readonly reportedResetRef: React.RefObject<{ readonly from: TilingLayoutNode; readonly to: TilingLayoutNode; readonly at: number } | null>;
  readonly isHostSettled: () => boolean;
  readonly readFitGate: () => FitGate;
}

export function useFitGate(stage: HeldAndMoving & {
  readonly state: CommandState;
}): FitReadiness {
  const {
    props: { workspaceId: paneWorkspaceId },
    requests: { frameLoop, requested, fitSlot },
    size: { measuredSizeRef, isContainerMeasuredRef },
    resize: { resizeStateRef },
    machine: { controller },
    gesture: { pendingSpringLoadRearmRef },
    state: { paneWorkspaceIdRef },
  } = stage;
  // --- Fit to content, and the reset it follows ------------------------------
  // `fit-to-content` only asks: it fills the one slot (`engine/fit-step`) and
  // renders this renderer once. The slot runs in a layout effect of that
  // commit, before paint, so a fit reads the layout the host holds by then: a
  // host that set its own layout in the same handler (a reset it keeps itself)
  // gets that layout fitted, never one built from the layout before it.
  // While the gate is closed (`readFitGate`) the slot waits, and each commit
  // asks again: every term of the gate changes with a commit.
  //
  // A reset waits in the same slot, so a fit after it in the handler makes
  // one change of the two. Only where there is a `fitToContent` to wait for
  // (else it is reported at once, as any command is), and any other command
  // after it reports it first.
  const [, renderForFit] = React.useReducer((count: number): number => count + 1, 0);
  // What this handler had asked for before the held reset, and with it. The
  // reset is asked for at once (a command or a `canRun` after it reads it),
  // and taken back just before it is reported, so it is reported as a change.
  const heldResetPatchRef = React.useRef<{
    readonly before: TilingRequestedPatch;
    readonly asked: TilingRequestedPatch;
  } | null>(null);
  // The host's answer to the last report: a layout of its own, or the one
  // reported. One that keeps its layout has refused it, or has not got to it.
  const hostAnswerRef = React.useRef<{
    readonly reported: TilingLayoutNode | null;
    readonly at: number;
    readonly answered: boolean;
  }>({ reported: null, at: 0, answered: true });
  const lastDrawnLayoutRef = React.useRef<TilingLayoutNode | null>(null);
  const lastDrawnWorkspaceIdRef = React.useRef<string>(paneWorkspaceId);
  const fitAnswerTimerRef = React.useRef<number | null>(null);
  const clearFitAnswerTimer = React.useCallback((): void => {
    if (fitAnswerTimerRef.current != null) {
      frameLoop.clearTimer(fitAnswerTimerRef.current);
      fitAnswerTimerRef.current = null;
    }
  }, [frameLoop]);
  // Development: the last reset reported, to tell a host that puts the old layout back.
  const reportedResetRef = React.useRef<{
    readonly from: TilingLayoutNode;
    readonly to: TilingLayoutNode;
    readonly at: number;
  } | null>(null);

  const isHostSettled = React.useCallback((): boolean => {
    const answer = hostAnswerRef.current;
    if (requested.lastReportedLayout() !== answer.reported) {
      return false; // reported in this very handler
    }
    return answer.answered || frameLoop.now() - answer.at >= FIT_HOST_ANSWER_MS;
  }, [frameLoop, requested]);

  const readFitGate = React.useCallback(
    (): FitGate => ({
      measured:
        isContainerMeasuredRef.current && measuredSizeRef.current.width > 0 && measuredSizeRef.current.height > 0,
      paneDrag: controller.getState().drag.phase !== "idle",
      springLoadRearming: pendingSpringLoadRearmRef.current != null,
      dividerDrag: resizeStateRef.current != null,
      // A fit asked for a workspace the host has not switched to yet waits for it.
      settled: isHostSettled() && fitSlot.read().workspaceId === paneWorkspaceIdRef.current,
    }),
    [
      controller,
      fitSlot,
      isContainerMeasuredRef,
      isHostSettled,
      paneWorkspaceIdRef,
      resizeStateRef,
      measuredSizeRef,
      pendingSpringLoadRearmRef,
    ],
  );
  return {
    renderForFit, heldResetPatchRef, hostAnswerRef, lastDrawnLayoutRef, lastDrawnWorkspaceIdRef,
    fitAnswerTimerRef, clearFitAnswerTimer, reportedResetRef, isHostSettled, readFitGate,
  };
}
