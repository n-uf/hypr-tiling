import * as React from "react";
import type { TilingWorkspaceSet } from "../../engine/workspace-set";
import type { TilingWorkspaceTransitionMode } from "../../engine/workspace-transition";
import { useLatestRef } from "../use-latest-ref";
import type { WorkspaceTransitionStageHandle } from "../workspace-transition";
import type { WorkspaceSwipeStageParams } from "./types";

/** The refs the stage's handlers share: the stage, what it is armed for, the held settle, and the latest inputs. */
export interface WorkspaceStageRefs {
  readonly stageRef: React.RefObject<WorkspaceTransitionStageHandle | null>;
  readonly armedForRef: React.RefObject<string | null>;
  readonly emittedSwitchToRef: React.RefObject<string | null>;
  readonly settleHoldRef: React.RefObject<(() => void) | null>;
  readonly workspacesRef: React.RefObject<TilingWorkspaceSet>;
  readonly cardOfRef: React.RefObject<WorkspaceSwipeStageParams["cardOf"]>;
  readonly modeRef: React.RefObject<TilingWorkspaceTransitionMode>;
  readonly wrapRef: React.RefObject<boolean>;
}

/** The first refs of `useWorkspaceSwipeStage`, made once per mounted caller. */
export function useWorkspaceStageRefs(params: WorkspaceSwipeStageParams): WorkspaceStageRefs {
  const { mode, workspaces } = params;
  const stageRef = React.useRef<WorkspaceTransitionStageHandle | null>(null);
  // `begin` is idempotent per target: a swipe that captured the outgoing view at its first tracking sample is not
  // re-captured (and its scrub progress not reset) when it commits.
  const armedForRef = React.useRef<string | null>(null);
  // The switch the caller handed the host, until the set changes: a swipe's commit the host never applies settles back.
  const emittedSwitchToRef = React.useRef<string | null>(null);
  // The swipe machine's settle waits for the stage: `done` is held until the stage reports settled, or released at
  // once when no transition is in flight for this swipe. At most one hold at a time.
  const settleHoldRef = React.useRef<(() => void) | null>(null);
  // For the handlers and effects; `onBeforeSwitch` (run before insertion effects) reads `workspaces` itself.
  const workspacesRef = useLatestRef<TilingWorkspaceSet>(workspaces);
  const cardOfRef = useLatestRef(params.cardOf);
  const modeRef = useLatestRef<TilingWorkspaceTransitionMode>(mode);
  const wrapRef = useLatestRef<boolean>(params.wrap);
  return { stageRef, armedForRef, emittedSwitchToRef, settleHoldRef, workspacesRef, cardOfRef, modeRef, wrapRef };
}
