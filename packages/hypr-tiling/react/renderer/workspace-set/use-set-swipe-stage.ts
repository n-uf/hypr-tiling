import type { TilingWorkspace } from "../../../engine/workspace-set";
import type { TilingWorkspaceTransitionMode } from "../../../engine/workspace-transition";
import type { ResolvedTilingInteractionCapabilities } from "../../types";
import { type TilingWorkspaceSwipeStore, useWorkspaceSwipeStore } from "../../use-workspace-swipe";
import {
  swipeInputsOf,
  useWorkspaceSwipeStage,
  workspaceCardOf,
  type WorkspaceSwipeStage,
} from "../../workspace-swipe-stage";
import type { TilingWorkspaceTransitionCard } from "../../workspace-transition";
import type { WorkspaceSetRendererProps } from "./set-props";

/** The switch transition's stage and the store a swipe publishes on. */
export interface WorkspaceSetSwipeStage {
  readonly swipeInputs: ReturnType<typeof swipeInputsOf>;
  readonly swipeStore: TilingWorkspaceSwipeStore;
  readonly swipeWrap: boolean;
  readonly swipeStage: WorkspaceSwipeStage;
}

export function useWorkspaceSetSwipeStage({
  workspaces,
  tiles,
  workspacesEnabled,
  interactionCapabilities,
}: Pick<WorkspaceSetRendererProps, "workspaces" | "tiles"> & {
  readonly workspacesEnabled: boolean;
  readonly interactionCapabilities: ResolvedTilingInteractionCapabilities;
}): WorkspaceSetSwipeStage {
  // N2 — switch transition. The stage lives inside the inner renderer's
  // viewport; the wrapper owns WHEN it begins (before the tree swaps) and
  // settles (after), through the swipe-stage wiring it shares with the page
  // stage (`./workspace-swipe-stage`). Every switch routed through
  // `applyWorkspaceStep`, the tab drop or the spring load calls
  // `emitSwitch` with the exact direction; a host-driven `activeId` change is
  // caught by `WorkspaceSwitchSentinel` (pre-mutation) with the tab-order
  // direction.
  const transitionMode: TilingWorkspaceTransitionMode = workspacesEnabled
    ? interactionCapabilities.workspaces.switch.transition
    : "none";
  const swipeInputs = swipeInputsOf(interactionCapabilities);
  const swipeStore: TilingWorkspaceSwipeStore = useWorkspaceSwipeStore();
  const swipeWrap: boolean = interactionCapabilities.swipe.wrap && workspaces.workspaces.length > 1;
  const swipeStage: WorkspaceSwipeStage = useWorkspaceSwipeStage({
    mode: transitionMode,
    cues: interactionCapabilities.workspaces.switch.cues,
    endLabels: interactionCapabilities.workspaces.switch.endLabels,
    store: swipeStore,
    workspaces,
    cardOf: (workspace: TilingWorkspace): TilingWorkspaceTransitionCard => workspaceCardOf(workspace, tiles),
    swipeEnabled: swipeInputs.wheel || swipeInputs.touch,
    wrap: swipeWrap,
  });
  return { swipeInputs, swipeStore, swipeWrap, swipeStage };
}
