/** The workspace-set controller, put together from its session, its commits, its edits and its sync with the host. */
import { resetWorkspaceSet } from "../../engine/workspace-set";
import type { TilingWorkspaceSetController, TilingWorkspaceSetControllerOptions } from "./types";
import { useHostSync } from "./use-host-sync";
import { useLatestOptions } from "./use-latest-options";
import { useSetEdits } from "./use-set-edits";
import { useViewEdits } from "./use-view-edits";
import { useWorkspaceSetCommits } from "./use-workspace-set-commits";
import { useWorkspaceSetSession } from "./use-workspace-set-session";

/**
 * Controlled workspace-set session: the host owns the persisted document
 * (`value` / `onCommit`); the controller owns the in-flight tree overlays,
 * the debounce timer, and the read-only local active id.
 *
 * Every mutation first folds pending trees into the base so a lifecycle
 * commit never drops a tree edit made a moment earlier. Same-reference
 * engine results are ignored (no commit). Unmount with pending trees
 * flushes synchronously via `onCommit`, and so does the page being hidden or
 * closed (`pagehide`, or `visibilitychange` to hidden): a host adds no
 * listener of its own.
 *
 * @example
 * ```tsx
 * const ctl = useTilingWorkspaceSetController({
 *   value: persisted,
 *   onCommit: (next, reason) => persist(next, reason),
 *   readOnly,
 *   nextWorkspaceName: (existing) => `Workspace ${existing.length + 1}`,
 * });
 * const tabs = useTilingWorkspaceTabs({
 *   workspaces: ctl.set,
 *   onWorkspacesChange: ctl.onWorkspacesChange,
 * });
 * return (
 *   <TilingRenderer
 *     workspaces={ctl.set}
 *     onWorkspacesChange={ctl.onWorkspacesChange}
 *     tiles={tiles}
 *     {...tabs.rendererProps}
 *   />
 * );
 * ```
 */
export function useTilingWorkspaceSetController(
  options: TilingWorkspaceSetControllerOptions,
): TilingWorkspaceSetController {
  const { value, defaults } = options;
  const session = useWorkspaceSetSession(value);
  const latest = useLatestOptions(options);
  const commits = useWorkspaceSetCommits(session, latest);
  const viewEdits = useViewEdits(session, latest, commits);
  const setEdits = useSetEdits(session, latest, commits);
  const flush = useHostSync(value, session, latest, commits);

  const { viewed, pending } = session;
  const atDefaults: boolean =
    defaults != null && resetWorkspaceSet(viewed, defaults) === viewed;

  return { set: viewed, ...viewEdits, ...setEdits, atDefaults, flush, pending };
}
