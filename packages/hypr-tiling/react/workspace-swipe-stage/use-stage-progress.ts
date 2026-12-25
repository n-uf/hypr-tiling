import * as React from "react";
import type { TilingWorkspaceSwipeSnapshot } from "../../engine/swipe-config";
import { swipeBetweenFrame, swipePosition } from "../../engine/swipe-cues";
import { useLatestRef } from "../use-latest-ref";
import type { TilingWorkspaceTransitionBridge, WorkspaceSwipeStageParams } from "./types";
import type { WorkspaceStageRefs } from "./use-stage-refs";

/** The stage's progress against the swipe's: how a px of the finger maps onto the page, and the stage's bridge. */
export interface WorkspaceStageProgress {
  readonly gapPxRef: React.RefObject<number>;
  readonly strideRef: React.RefObject<number>;
  readonly pulledToRef: React.RefObject<number>;
  readonly bridge: TilingWorkspaceTransitionBridge | undefined;
}

/** The swipe's position through the settle, and what the stage is mounted with. */
export function useWorkspaceStageProgress(
  params: WorkspaceSwipeStageParams,
  { stageRef, workspacesRef, wrapRef }: WorkspaceStageRefs,
  onSettled: TilingWorkspaceTransitionBridge["onSettled"],
): WorkspaceStageProgress {
  const { mode, cues, endLabels, store } = params;
  // The swipe's progress is over the width of the element it runs on, the stage's over its own page (narrower when the
  // theme pads the root) and the gap the cue leaves. `stride` is the stage's way in the swipe's.
  const gapPxRef = useLatestRef<number>(cues == null ? 0 : swipeBetweenFrame(0, cues.between, mode).gapPx);
  const strideRef = React.useRef<number>(1);
  // How far along its way the finger has the stage (signed like the travel): a px of the finger is a px of the page.
  // From the travel, not the swipe's progress, which ends at the width with the gap still to go.
  const pulledToRef = React.useRef<number>(0);

  // Through the commit and the settle the position follows the stage's own settle: the index the swipe started at
  // plus how far the stage has gone. It goes on from where the finger left it and arrives when the stage does.
  const settleFrameRef = React.useRef<{ readonly start: number; readonly sign: number } | null>(null);
  // The stage's progress at the finger's last sample.
  const heldUnitRef = React.useRef<number>(0);
  const onProgress = React.useCallback(
    (unitProgress: number): void => {
      const snapshot: TilingWorkspaceSwipeSnapshot = store.getSnapshot();
      if (snapshot.phase !== "settling" || snapshot.target == null || snapshot.position == null) {
        settleFrameRef.current = null;
        heldUnitRef.current = unitProgress;
        return;
      }
      const sign: number = snapshot.target === "next" ? 1 : -1;
      const frame = settleFrameRef.current ?? { start: snapshot.position - snapshot.progress, sign };
      settleFrameRef.current = frame;
      const held: number = heldUnitRef.current;
      const heldAt: number = Math.min(1, held * strideRef.current);
      const gone: number =
        unitProgress > held && held < 1
          ? heldAt + (1 - heldAt) * ((unitProgress - held) / (1 - held))
          : Math.min(1, unitProgress * strideRef.current);
      const position: number = swipePosition(
        frame.start + frame.sign * gone,
        0,
        workspacesRef.current.workspaces.length,
        wrapRef.current,
      );
      if (position !== snapshot.position) {
        store.publish({ ...snapshot, position });
      }
    },
    [store, workspacesRef, wrapRef],
  );

  const bridge: TilingWorkspaceTransitionBridge | undefined = React.useMemo(
    (): TilingWorkspaceTransitionBridge | undefined =>
      mode === "none" ? undefined : { mode, stageRef, onSettled, cues, endLabels, onProgress },
    [mode, stageRef, onSettled, cues, endLabels, onProgress],
  );
  return { gapPxRef, strideRef, pulledToRef, bridge };
}
