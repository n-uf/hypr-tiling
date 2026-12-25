import * as React from "react";
import type { PagedSwipeState } from "@n-uf/motion/gestures";
import { swipePastEnd } from "../../engine/swipe-cues";
import { queryWorkspaceSet, type TilingWorkspaceSet } from "../../engine/workspace-set";
import { type TilingSwipeOutcome, workspaceSwipeOffsetPx } from "../use-workspace-swipe";
import type { WorkspaceTransitionStageHandle } from "../workspace-transition";
import { SWIPE_COMMIT_REFUSED_MS } from "./commit-wait";
import type { WorkspaceSwipeStage, WorkspaceSwipeStageParams } from "./types";
import type { WorkspaceStageProgress } from "./use-stage-progress";
import type { WorkspaceStageRefs } from "./use-stage-refs";
import type { WorkspaceStageSwitches } from "./use-stage-switches";

/** The swipe's half of the stage: the settle gate, the band past an end, and the scrub while the finger tracks. */
export function useWorkspaceStageSwipe(
  params: WorkspaceSwipeStageParams,
  { stageRef, armedForRef, emittedSwitchToRef, settleHoldRef, workspacesRef, modeRef, wrapRef }: WorkspaceStageRefs,
  { releaseSettleHold, begin }: WorkspaceStageSwitches,
  { gapPxRef, strideRef, pulledToRef }: WorkspaceStageProgress,
): Pick<WorkspaceSwipeStage, "settleGate" | "onFrame"> {
  const { mode, store, swipeEnabled } = params;
  /**
   * Immediate when nothing animates this swipe (`"none"`, no stage mounted, or the stage was never armed for it);
   * otherwise `done` is held until the stage settles. A cancel, or a commit whose switch was not emitted (no
   * neighbour, the host declined), finishes the stage back to the outgoing view now; a real commit is finished by the
   * sentinel once the incoming view is in the DOM.
   */
  const settleGate = React.useCallback(
    (outcome: TilingSwipeOutcome, done: () => void): void => {
      const stage: WorkspaceTransitionStageHandle | null = stageRef.current;
      if (modeRef.current === "none" || stage == null || armedForRef.current == null) {
        done();
        return;
      }
      releaseSettleHold();
      settleHoldRef.current = done;
      if (outcome === "cancel" || emittedSwitchToRef.current == null) {
        armedForRef.current = null;
        stage.finish("cancel");
        return;
      }
      // A commit the host doesn't apply: when it still hasn't switched after a last-resort wait, the swipe settles
      // back (the live view is hidden behind the card until a commit hands over).
      const leaving: string = workspacesRef.current.activeId;
      window.setTimeout((): void => {
        if (
          armedForRef.current != null &&
          emittedSwitchToRef.current != null &&
          workspacesRef.current.activeId === leaving
        ) {
          armedForRef.current = null;
          emittedSwitchToRef.current = null;
          stageRef.current?.finish("cancel");
        }
      }, SWIPE_COMMIT_REFUSED_MS);
    },
    [armedForRef, emittedSwitchToRef, modeRef, releaseSettleHold, settleHoldRef, stageRef, workspacesRef],
  );

  // A finger held past the first or last workspace: the stage draws the band (`rubberBand`, the same offset a `draw`
  // host gets) and the end cue, and springs it back when the finger leaves that state. Per sample, without a snapshot.
  const pullingRef = React.useRef<boolean>(false);
  const onFrame = React.useCallback((state: PagedSwipeState, sizePx: number): void => {
    const stage: WorkspaceTransitionStageHandle | null = stageRef.current;
    if (state.phase === "tracking") {
      // An element with no layout measures as 1 px: nothing to keep under the finger.
      const pagePx: number = stage?.widthPx() || sizePx;
      const wayPx: number = pagePx + gapPxRef.current;
      strideRef.current = sizePx > 1 ? wayPx / sizePx : 1;
      pulledToRef.current = sizePx > 1 ? state.travel / wayPx : state.progress;
      // Past the width the swipe's progress stands still and the store tells nobody: the rest of the way is drawn here.
      if (Math.abs(state.progress) >= 1 && armedForRef.current != null) stage?.scrub(pulledToRef.current);
    }
    const pastEnd: "first" | "last" | null = swipePastEnd(state, wrapRef.current);
    if (pastEnd != null && stage?.pull != null) {
      pullingRef.current = true;
      stage.pull(workspaceSwipeOffsetPx(state, sizePx), pastEnd);
      return;
    }
    if (pullingRef.current) {
      pullingRef.current = false;
      stage?.releasePull?.();
    }
  }, [armedForRef, gapPxRef, pulledToRef, stageRef, strideRef, wrapRef]);

  // While a swipe tracks, the stage follows the finger: `begin` at the first tracking sample (the outgoing view is
  // still live; idempotent per target), `scrub` on every sample. An imperative subscription: a 60 Hz wheel stream must
  // not re-render the view. The settle is owned by `settleGate`; the cancel below is the backstop for a gesture that
  // left `tracking` with the stage still armed and no gate having run.
  React.useEffect((): (() => void) | void => {
    if (mode === "none" || !swipeEnabled) {
      return;
    }
    let wasTracking: boolean = false;
    return store.subscribe((): void => {
      const snapshot = store.getSnapshot();
      if (snapshot.phase === "tracking") {
        wasTracking = true;
        if (snapshot.target == null) {
          // The finger came back past where it started, towards a side with no workspace: the stage armed for the
          // other side lets go at once (at its start, so nothing moves), and the band takes over.
          if (armedForRef.current != null) {
            armedForRef.current = null;
            stageRef.current?.scrub(0);
            stageRef.current?.finish("cancel");
          }
          return;
        }
        const current: TilingWorkspaceSet = workspacesRef.current;
        const to: string | null = queryWorkspaceSet(current).neighbour(
          current.activeId,
          snapshot.target === "prev" ? "previous" : "next",
        );
        if (to == null) {
          return;
        }
        begin(to, snapshot.target, true);
        stageRef.current?.scrub(pulledToRef.current);
        return;
      }
      if (snapshot.phase === "settling") {
        // Held by `settleGate` until the stage settles; the commit was emitted before the gate ran.
        return;
      }
      if (!wasTracking) {
        return;
      }
      wasTracking = false;
      if (emittedSwitchToRef.current != null || armedForRef.current == null) {
        return;
      }
      armedForRef.current = null;
      stageRef.current?.finish("cancel");
    });
  }, [armedForRef, begin, emittedSwitchToRef, mode, pulledToRef, stageRef, store, swipeEnabled, workspacesRef]);

  return { settleGate, onFrame };
}
