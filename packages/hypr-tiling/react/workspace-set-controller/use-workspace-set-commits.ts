/** How a controller commits: the debounce timer, the fold of the waiting trees and the hand-over to the host. */
import * as React from "react";
import type { TilingLayoutNode } from "../../engine/types";
import { diffWorkspaceTreeLayouts, foldPendingTrees, viewedWorkspaceSet } from "../../engine/workspace-set-controller";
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
  /**
   * Make `next`, a reset, the base at once and hand it to the host with the next commit, before paint. The renderer
   * runs a fit asked for in the same handler in that commit, on the reset trees, so the host gets one set with both.
   */
  readonly emitReset: (next: TilingWorkspaceSet) => void;
  /** Hand a reset still held to the host, with the trees edited since, as `"lifecycle"`. */
  readonly releaseReset: () => void;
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
    heldResetRef,
    mountedRef,
    localActiveIdRef,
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

  /** Make `next` the base, as a set the host is about to get. */
  const adopt = React.useCallback(
    (next: TilingWorkspaceSet): void => {
      clearTimer();
      pendingRef.current = new Map<TilingWorkspaceId, TilingLayoutNode | null>();
      setPending(false);
      setBaseSet(next);
      lastCommittedSetRef.current = next;
      aheadRef.current = true;
      reconcileLocalTrees(next);
    },
    [aheadRef, clearTimer, lastCommittedSetRef, pendingRef, reconcileLocalTrees, setBaseSet, setPending],
  );

  const emit = React.useCallback(
    (next: TilingWorkspaceSet, reason: TilingWorkspaceSetCommitReason): void => {
      if (next === baseSetRef.current) {
        return;
      }
      const joinsReset: boolean = heldResetRef.current != null && reason === "tree";
      if (heldResetRef.current != null && !joinsReset) {
        // Only tree edits join a held reset: before any other change the host gets the reset on its own.
        heldResetRef.current = null;
        onCommitRef.current(baseSetRef.current, "lifecycle");
      }
      heldResetRef.current = null;
      adopt(next);
      onCommitRef.current(next, joinsReset ? "lifecycle" : reason);
    },
    [adopt, baseSetRef, heldResetRef, onCommitRef],
  );

  const emitReset = React.useCallback(
    (next: TilingWorkspaceSet): void => {
      // The newest set asked for: the trees edited since the base included, also one edited in this handler.
      const newest: TilingWorkspaceSet = viewedWorkspaceSet(
        baseSetRef.current,
        localTreesRef.current,
        localActiveIdRef.current,
      );
      // With what a reset before this one, in the same handler, replaced.
      const replaced: Map<TilingWorkspaceId, TilingLayoutNode | null> = new Map<TilingWorkspaceId, TilingLayoutNode | null>(
        heldResetRef.current?.replaced,
      );
      const kept: Map<TilingWorkspaceId, TilingLayoutNode | null> = new Map<TilingWorkspaceId, TilingLayoutNode | null>(
        localTreesRef.current,
      );
      for (const { workspaceId } of diffWorkspaceTreeLayouts(newest, next)) {
        const before: TilingWorkspace | undefined = newest.workspaces.find(
          (workspace: TilingWorkspace): boolean => workspace.id === workspaceId,
        );
        replaced.set(workspaceId, before?.layout ?? null);
        kept.delete(workspaceId);
      }
      if (kept.size !== localTreesRef.current.size) {
        // A tree edited before the reset is replaced by it: left here, it would be drawn over the reset tree.
        replaceLocalTrees(kept);
      }
      if (!mountedRef.current) {
        emit(next, "lifecycle");
        return;
      }
      heldResetRef.current = { replaced };
      adopt(next);
    },
    [adopt, baseSetRef, emit, heldResetRef, localActiveIdRef, localTreesRef, mountedRef, replaceLocalTrees],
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

  const releaseReset = React.useCallback((): void => {
    if (heldResetRef.current == null) {
      return;
    }
    emitFlushedIfChanged(baseSetRef.current, withPendingFlushed());
    if (heldResetRef.current != null) {
      heldResetRef.current = null;
      onCommitRef.current(baseSetRef.current, "lifecycle");
    }
  }, [baseSetRef, emitFlushedIfChanged, heldResetRef, onCommitRef, withPendingFlushed]);

  return { clearTimer, emit, emitReset, releaseReset, withPendingFlushed, emitFlushedIfChanged };
}
