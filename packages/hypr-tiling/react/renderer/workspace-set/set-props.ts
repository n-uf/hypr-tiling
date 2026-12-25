import type { TilingWorkspaceStep } from "../../../engine/command-router";
import type { TilingWorkspaceMemoryEntry } from "../../../engine/workspace-memory";
import type { TilingWorkspaceSet } from "../../../engine/workspace-set";
import type {
  TilingCommand,
  TilingRendererModeProps,
  TilingRendererObservabilityProps,
  TilingRendererWorkspaceSetProps,
} from "../../types";
import type { TilingStaleReported } from "../inner-renderer-props";

/** The set-mode renderer's props: the public ones and the observability ones. */
export type WorkspaceSetRendererProps = TilingRendererWorkspaceSetProps & TilingRendererObservabilityProps;

export function isWorkspaceSetProps(
  props: TilingRendererModeProps & TilingRendererObservabilityProps,
): props is TilingRendererWorkspaceSetProps & TilingRendererObservabilityProps {
  return "workspaces" in props && props.workspaces != null;
}

/** A switch a command made in set mode: the set it asked for, and the memory of each workspace it left. */
export interface RoutedWorkspaceSwitch {
  readonly set: TilingWorkspaceSet;
  readonly left: ReadonlyMap<string, TilingWorkspaceMemoryEntry>;
}

/** The stale focus and maximize a command reported in the workspace on screen, with the set it asked for. */
export interface StepStaleRecord {
  readonly set: TilingWorkspaceSet;
  readonly reported: TilingStaleReported;
}

/** A workspace reset waiting for a fit: the command that asked for it, and the step it makes. */
export interface HeldWorkspaceResetStep {
  readonly command: TilingCommand;
  readonly step: TilingWorkspaceStep;
}

/**
 * A drop on a workspace tab (a release, or a spring load) as the workspace step a command makes: from `current` to
 * `next`, and where it switches, the dragged pane is the focus the destination comes back with, as
 * `move-leaf-to-workspace` with `follow` remembers it.
 */
export function workspaceDropStep(current: TilingWorkspaceSet, next: TilingWorkspaceSet, leafId: string): TilingWorkspaceStep {
  return {
    current,
    next,
    cycleDirection: null,
    reveal: false,
    rememberFocus: next.activeId !== current.activeId ? { workspaceId: next.activeId, leafId } : null,
    revealed: null,
  };
}
