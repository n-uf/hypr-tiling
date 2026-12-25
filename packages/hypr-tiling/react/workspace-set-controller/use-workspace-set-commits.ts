/** How a controller commits: the debounce timer, the fold of the waiting trees and the hand-over to the host. */
import * as React from "react";
import type { TilingLayoutNode } from "../../engine/types";
import { foldPendingTrees } from "../../engine/workspace-set-controller";
import type { TilingWorkspace, TilingWorkspaceId, TilingWorkspaceSet } from "../../engine/workspace-set";
import type { TilingWorkspaceSetCommitReason } from "./types";
import type { LatestControllerOptions } from "./use-latest-options";
import type { WorkspaceSetSession } from "./use-workspace-set-session";

/** The commit steps every edit is made of. */
export interface WorkspaceSetCommits {
  /** Stop the debounce timer. */
  readonly clearTimer: () => void;
  /** Make `next` the base and hand it to the host; nothing when it is the base already. */
  readonly emit: (next: TilingWorkspaceSet, reason: TilingWorkspaceSetCommitReason) => void;
  /** Fold pending trees into the base and clear the debounce; does not commit. */
  readonly withPendingFlushed: () => TilingWorkspaceSet;
  /** Commit `flushed` as `"tree"` when folding changed `original`. */
  readonly emitFlushedIfChanged: (original: TilingWorkspaceSet, flushed: TilingWorkspaceSet) => void;
}

/** The commit steps over one session. */
export function useWorkspaceSetCommits(
  session: WorkspaceSetSession,
  { onCommitRef }: LatestControllerOptions,
): WorkspaceSetCommits {
  const {
    localTreesRef,
    replaceLocalTrees,
    baseSetRef,
    setBaseSet,
    setPending,
    pendingRef,
    lastCommittedSetRef,
    aheadRef,
    timerRef,
  } = session;

  const clearTimer = React.useCallback((): void => {
    if (timerRef.current != null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [timerRef]);

  const reconcileLocalTrees = React.useCallback(
    (committed: TilingWorkspaceSet): void => {
      const current: Map<TilingWorkspaceId, TilingLayoutNode | null> = localTreesRef.current;
      const next: Map<TilingWorkspaceId, TilingLayoutNode | null> = new Map<
        TilingWorkspaceId,
        TilingLayoutNode | null
      >();
      let changed: boolean = false;
      for (const [workspaceId, tree] of current) {
        const seated: TilingWorkspace | undefined = committed.workspaces.find(
          (workspace: TilingWorkspace): boolean => workspace.id === workspaceId,
        );
        if (seated == null || seated.layout === tree) {
          changed = true;
          continue;
        }
        next.set(workspaceId, tree);
      }
      if (changed) {
        replaceLocalTrees(next);
      }
    },
    [localTreesRef, replaceLocalTrees],
  );

  const emit = React.useCallback(
    (next: TilingWorkspaceSet, reason: TilingWorkspaceSetCommitReason): void => {
      if (next === baseSetRef.current) {
        return;
      }
      clearTimer();
      pendingRef.current = new Map<TilingWorkspaceId, TilingLayoutNode | null>();
      setPending(false);
      setBaseSet(next);
      lastCommittedSetRef.current = next;
      aheadRef.current = true;
      reconcileLocalTrees(next);
      onCommitRef.current(next, reason);
    },
    [
      aheadRef,
      baseSetRef,
      clearTimer,
      lastCommittedSetRef,
      onCommitRef,
      pendingRef,
      reconcileLocalTrees,
      setBaseSet,
      setPending,
    ],
  );

  /** Fold pending trees into the base and clear the debounce; does not commit. */
  const withPendingFlushed = React.useCallback((): TilingWorkspaceSet => {
    clearTimer();
    const pendingTrees: Map<TilingWorkspaceId, TilingLayoutNode | null> = pendingRef.current;
    pendingRef.current = new Map<TilingWorkspaceId, TilingLayoutNode | null>();
    if (pendingTrees.size > 0) {
      setPending(false);
    }
    return foldPendingTrees(baseSetRef.current, pendingTrees);
  }, [baseSetRef, clearTimer, pendingRef, setPending]);

  const emitFlushedIfChanged = React.useCallback(
    (original: TilingWorkspaceSet, flushed: TilingWorkspaceSet): void => {
      if (flushed !== original) {
        emit(flushed, "tree");
      }
    },
    [emit],
  );

  return { clearTimer, emit, withPendingFlushed, emitFlushedIfChanged };
}
