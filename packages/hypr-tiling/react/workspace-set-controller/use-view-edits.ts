/** The edits that follow what is on screen: a switch, a report from the renderer, a reveal. */
import * as React from "react";
import type { TilingLayoutNode } from "../../engine/types";
import {
  diffWorkspaceTreeLayouts,
  viewedWorkspaceSet,
  type TilingWorkspaceTreeDiff,
} from "../../engine/workspace-set-controller";
import {
  revealTile,
  switchWorkspace,
  type TilingRevealTileResult,
  type TilingWorkspace,
  type TilingWorkspaceId,
  type TilingWorkspaceSet,
} from "../../engine/workspace-set";
import { isDevelopment } from "../development";
import type { TilingWorkspaceSetController } from "./types";
import type { LatestControllerOptions } from "./use-latest-options";
import type { WorkspaceSetCommits } from "./use-workspace-set-commits";
import type { HeldReset, WorkspaceSetSession } from "./use-workspace-set-session";

/**
 * Development: a tree edit in the handler that reset its workspace, made from the tree drawn before the reset (a stale
 * closure). The edit wins, as every later edit does, so the reset is lost; the warning says so. `newest` is the set asked
 * for by then: where `drawn` has the same tree, the reset is on screen and the edit was made from it.
 */
function warnResetOverwritten(
  held: HeldReset,
  drawn: TilingWorkspaceSet,
  newest: TilingWorkspaceSet,
  diffs: ReadonlyArray<TilingWorkspaceTreeDiff>,
): void {
  if (!isDevelopment()) {
    return;
  }
  const undrawn: ReadonlyArray<TilingWorkspaceTreeDiff> = diffWorkspaceTreeLayouts(drawn, newest);
  const overwritten: TilingWorkspaceTreeDiff | undefined = diffs.find(
    ({ workspaceId }): boolean =>
      held.replaced.get(workspaceId) != null &&
      undrawn.some((diff: TilingWorkspaceTreeDiff): boolean => diff.workspaceId === workspaceId),
  );
  if (overwritten != null) {
    // eslint-disable-next-line no-console -- a development warning: the edit undoes the reset made just before it
    console.warn(
      `[hypr-tiling] the reset of workspace "${overwritten.workspaceId}" was overwritten by a layout made from the one before it (a stale closure). Dispatch the edit through the renderer's handle, or make it after the reset is drawn.`,
    );
  }
}

/** `switch`, `onWorkspacesChange` and `reveal` of the controller: read-only applies them locally. */
export function useViewEdits(
  session: WorkspaceSetSession,
  { readOnlyRef, treeDebounceMsRef }: LatestControllerOptions,
  { clearTimer, emit, withPendingFlushed, emitFlushedIfChanged }: WorkspaceSetCommits,
): Pick<TilingWorkspaceSetController, "switch" | "onWorkspacesChange" | "reveal"> {
  const {
    localTreesRef,
    replaceLocalTrees,
    localActiveIdRef,
    replaceLocalActiveId,
    baseSetRef,
    setPending,
    pendingRef,
    timerRef,
    heldResetRef,
    viewedRef,
  } = session;

  // Reads the newest set asked for, not the last commit: a switch made right after a create (in the same handler,
  // or while a transition holds the create) sees the new workspace and the new active id.
  const switchTo = React.useCallback(
    (id: TilingWorkspaceId): void => {
      const current: TilingWorkspaceSet = viewedWorkspaceSet(
        baseSetRef.current,
        localTreesRef.current,
        localActiveIdRef.current,
      );
      if (current.activeId === id) {
        return;
      }
      if (
        !current.workspaces.some((workspace: TilingWorkspace): boolean => workspace.id === id)
      ) {
        return;
      }
      if (readOnlyRef.current) {
        replaceLocalActiveId(id);
        return;
      }
      const original: TilingWorkspaceSet = baseSetRef.current;
      const base: TilingWorkspaceSet = withPendingFlushed();
      const next: TilingWorkspaceSet = switchWorkspace(base, id);
      if (next === original) {
        return;
      }
      emit(next, next === base ? "tree" : "lifecycle");
      replaceLocalActiveId(id);
    },
    [baseSetRef, emit, localActiveIdRef, localTreesRef, readOnlyRef, replaceLocalActiveId, withPendingFlushed],
  );

  // Diffs against the committed set on purpose: the renderer reports what it drew, so against a newer set a report
  // would read as a switch back (a create still pending) or as a revert of a tree edit still pending.
  const onWorkspacesChange = React.useCallback(
    (next: TilingWorkspaceSet): void => {
      const current: TilingWorkspaceSet = viewedRef.current;
      const diffs: ReadonlyArray<TilingWorkspaceTreeDiff> = diffWorkspaceTreeLayouts(
        current,
        next,
      );
      if (diffs.length > 0) {
        if (heldResetRef.current != null) {
          warnResetOverwritten(
            heldResetRef.current,
            current,
            viewedWorkspaceSet(baseSetRef.current, localTreesRef.current, localActiveIdRef.current),
            diffs,
          );
        }
        const merged: Map<TilingWorkspaceId, TilingLayoutNode | null> = new Map<
          TilingWorkspaceId,
          TilingLayoutNode | null
        >(localTreesRef.current);
        for (const diff of diffs) {
          merged.set(diff.workspaceId, diff.layout);
        }
        replaceLocalTrees(merged);
        if (!readOnlyRef.current) {
          for (const diff of diffs) {
            pendingRef.current.set(diff.workspaceId, diff.layout);
          }
          setPending(true);
          clearTimer();
          const waitMs: number =
            treeDebounceMsRef.current < 0 ? 0 : treeDebounceMsRef.current;
          timerRef.current = setTimeout((): void => {
            timerRef.current = null;
            if (pendingRef.current.size === 0) {
              return;
            }
            const original: TilingWorkspaceSet = baseSetRef.current;
            const flushed: TilingWorkspaceSet = withPendingFlushed();
            if (flushed !== original) {
              emit(flushed, "tree");
            }
          }, waitMs);
        }
      }
      if (next.activeId !== current.activeId) {
        switchTo(next.activeId);
      }
    },
    [
      baseSetRef,
      clearTimer,
      emit,
      heldResetRef,
      localActiveIdRef,
      localTreesRef,
      pendingRef,
      readOnlyRef,
      replaceLocalTrees,
      setPending,
      switchTo,
      timerRef,
      treeDebounceMsRef,
      viewedRef,
      withPendingFlushed,
    ],
  );

  const reveal = React.useCallback(
    (tileId: string): TilingRevealTileResult | null => {
      const original: TilingWorkspaceSet = baseSetRef.current;
      const base: TilingWorkspaceSet = withPendingFlushed();
      const result: TilingRevealTileResult | null = revealTile(base, tileId);
      if (result == null || result.changed === "none") {
        emitFlushedIfChanged(original, base);
        return result;
      }
      if (readOnlyRef.current) {
        const diffs: ReadonlyArray<TilingWorkspaceTreeDiff> = diffWorkspaceTreeLayouts(
          viewedRef.current,
          result.set,
        );
        if (diffs.length > 0) {
          const merged: Map<TilingWorkspaceId, TilingLayoutNode | null> = new Map<
            TilingWorkspaceId,
            TilingLayoutNode | null
          >(localTreesRef.current);
          for (const diff of diffs) {
            merged.set(diff.workspaceId, diff.layout);
          }
          replaceLocalTrees(merged);
        }
        replaceLocalActiveId(result.set.activeId);
        return result;
      }
      emit(result.set, "reveal");
      replaceLocalActiveId(result.set.activeId);
      return result;
    },
    [
      baseSetRef,
      emit,
      emitFlushedIfChanged,
      localTreesRef,
      readOnlyRef,
      replaceLocalActiveId,
      replaceLocalTrees,
      viewedRef,
      withPendingFlushed,
    ],
  );

  return { switch: switchTo, onWorkspacesChange, reveal };
}
