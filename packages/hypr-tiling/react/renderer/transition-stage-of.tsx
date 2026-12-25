"use client";

import * as React from "react";
import type { TilingWorkspaceTransitionBridge } from "../workspace-swipe-stage";
import { WorkspaceTransitionStageView } from "../workspace-transition";

/**
 * The switch transition's stage around the tree, wired from the set-mode wrapper's bridge. The bridge is taken apart
 * here, so its handle ref passes on as a ref and its other fields as plain values.
 */
export function TransitionStageOf({
  bridge: { stageRef, mode, onSettled, cues, endLabels, onProgress },
  viewportRef,
  children,
}: {
  readonly bridge: TilingWorkspaceTransitionBridge;
  readonly viewportRef: React.RefObject<HTMLElement | null>;
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <WorkspaceTransitionStageView
      geometry="box"
      ref={stageRef}
      viewportRef={viewportRef}
      mode={mode}
      onSettled={onSettled}
      cues={cues}
      endLabels={endLabels}
      onProgress={onProgress}
    >
      {children}
    </WorkspaceTransitionStageView>
  );
}
