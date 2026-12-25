import type { WorkspaceSwipeStage, WorkspaceSwipeStageParams } from "./types";
import { useWorkspaceStageProgress, type WorkspaceStageProgress } from "./use-stage-progress";
import { useWorkspaceStageRefs, type WorkspaceStageRefs } from "./use-stage-refs";
import { useWorkspaceStageSwipe } from "./use-stage-swipe";
import { useWorkspaceStageSwitches, type WorkspaceStageSwitches } from "./use-stage-switches";

/**
 * The swipe-to-stage wiring. The stage begins before the active workspace changes (on the swipe's first tracking
 * sample, at `emitSwitch`, or in the sentinel for a host's own switch), follows the finger, and settles after the
 * change is in the DOM; the swipe's settle is held until then.
 */
export function useWorkspaceSwipeStage(params: WorkspaceSwipeStageParams): WorkspaceSwipeStage {
  const refs: WorkspaceStageRefs = useWorkspaceStageRefs(params);
  const switches: WorkspaceStageSwitches = useWorkspaceStageSwitches(params.workspaces, refs);
  const progress: WorkspaceStageProgress = useWorkspaceStageProgress(params, refs, switches.onSettled);
  const { settleGate, onFrame } = useWorkspaceStageSwipe(params, refs, switches, progress);
  const { emitSwitch, onBeforeSwitch, onAfterSwitch } = switches;
  return { bridge: progress.bridge, emitSwitch, onBeforeSwitch, onAfterSwitch, settleGate, onFrame };
}
