import type { WorkspaceSwipeStage } from "../../workspace-swipe-stage";
import type { WorkspaceSetState } from "./use-set-reads";
import type { WorkspaceSetReports } from "./use-set-reports";

/** What the hooks of a workspace step share: the wrapper's state, its reports and the stage's switch. */
export interface WorkspaceSetWiring extends WorkspaceSetState {
  readonly reports: WorkspaceSetReports;
  readonly emitSwitch: WorkspaceSwipeStage["emitSwitch"];
}
