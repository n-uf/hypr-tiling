/** What a tab does: the strip's edits of the set, its roving focus and the elements it registers. */
import * as React from "react";
import {
  createWorkspace,
  switchWorkspace,
  type CreateWorkspaceInput,
  type TilingWorkspace,
  type TilingWorkspaceSet,
} from "../../engine/workspace-set";
import { useLatestRef, type LatestRef } from "../use-latest-ref";
import type { UseTilingWorkspaceTabsOptions } from "./types";

/** The strip's actions and what they share. The refs and the actions keep one identity. */
export interface WorkspaceTabActions {
  /** The set of the last commit, for the handlers. */
  readonly workspacesRef: LatestRef<TilingWorkspaceSet>;
  /** The `tab` elements by workspace id. */
  readonly elementsRef: React.RefObject<Map<string, HTMLElement>>;
  /** The tab that holds the roving focus. */
  readonly resolvedFocusedId: string;
  readonly setFocusedWorkspaceId: (workspaceId: string) => void;
  /** Hand `next` to the host; `false` when nothing changed. */
  readonly commit: (next: TilingWorkspaceSet) => boolean;
  readonly focusTab: (workspaceId: string) => void;
  readonly activate: (workspaceId: string) => void;
  readonly create: (input: CreateWorkspaceInput) => boolean;
}

/** The actions over the host's controlled set. */
export function useTabActions({
  workspaces,
  onWorkspacesChange,
}: Pick<UseTilingWorkspaceTabsOptions, "workspaces" | "onWorkspacesChange">): WorkspaceTabActions {
  // Roving focus follows the active workspace until the user moves it.
  const [focusedWorkspaceId, setFocusedWorkspaceId] = React.useState<string | null>(null);
  const elementsRef = React.useRef<Map<string, HTMLElement>>(new Map<string, HTMLElement>());
  // For the handlers; `panelProps` (called in render) reads `workspaces` itself.
  const workspacesRef = useLatestRef<TilingWorkspaceSet>(workspaces);
  const onWorkspacesChangeRef = useLatestRef(onWorkspacesChange);

  const ids: ReadonlyArray<string> = workspaces.workspaces.map(
    (workspace: TilingWorkspace): string => workspace.id,
  );
  const resolvedFocusedId: string =
    focusedWorkspaceId != null && ids.includes(focusedWorkspaceId)
      ? focusedWorkspaceId
      : ids.includes(workspaces.activeId)
        ? workspaces.activeId
        : (ids[0] ?? "");

  const commit = React.useCallback((next: TilingWorkspaceSet): boolean => {
    if (next === workspacesRef.current) {
      return false;
    }
    onWorkspacesChangeRef.current(next);
    return true;
  }, [onWorkspacesChangeRef, workspacesRef]);

  const focusTab = React.useCallback((workspaceId: string): void => {
    setFocusedWorkspaceId(workspaceId);
    elementsRef.current.get(workspaceId)?.focus();
  }, []);

  const activate = React.useCallback(
    (workspaceId: string): void => {
      commit(switchWorkspace(workspacesRef.current, workspaceId));
    },
    [commit, workspacesRef],
  );

  const create = React.useCallback(
    (input: CreateWorkspaceInput): boolean =>
      commit(createWorkspace(workspacesRef.current, input)),
    [commit, workspacesRef],
  );

  return {
    workspacesRef,
    elementsRef,
    resolvedFocusedId,
    setFocusedWorkspaceId,
    commit,
    focusTab,
    activate,
    create,
  };
}
