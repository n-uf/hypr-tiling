/** The edits of the set itself: create, rename, remove, move a tile, reset. All of them refuse when read-only. */
import * as React from "react";
import type { TilingWorkspacePlacement } from "../../engine/types";
import {
  createWorkspace,
  deleteWorkspace,
  moveTileToWorkspace,
  renameWorkspace,
  resetWorkspaceLayout,
  resetWorkspaceSet,
  switchWorkspace,
  type TilingDeleteWorkspaceResult,
  type TilingWorkspaceId,
  type TilingWorkspaceSet,
} from "../../engine/workspace-set";
import type { TilingWorkspaceSetController } from "./types";
import type { LatestControllerOptions } from "./use-latest-options";
import type { WorkspaceSetCommits } from "./use-workspace-set-commits";
import type { WorkspaceSetSession } from "./use-workspace-set-session";

/** `create`, `rename`, `remove`, `moveTile` and `reset` of the controller. */
export function useSetEdits(
  { baseSetRef, replaceLocalActiveId }: WorkspaceSetSession,
  { readOnlyRef, mintWorkspaceIdRef, nextWorkspaceNameRef, maxWorkspacesRef, defaultsRef }: LatestControllerOptions,
  { emit, emitReset, withPendingFlushed, emitFlushedIfChanged }: WorkspaceSetCommits,
): Pick<TilingWorkspaceSetController, "create" | "rename" | "remove" | "moveTile" | "reset"> {
  const create = React.useCallback((): TilingWorkspaceId | null => {
    if (readOnlyRef.current) {
      return null;
    }
    const original: TilingWorkspaceSet = baseSetRef.current;
    const base: TilingWorkspaceSet = withPendingFlushed();
    if (base.workspaces.length >= maxWorkspacesRef.current) {
      emitFlushedIfChanged(original, base);
      return null;
    }
    const id: TilingWorkspaceId = mintWorkspaceIdRef.current();
    const name: string = nextWorkspaceNameRef.current(base.workspaces);
    const created: TilingWorkspaceSet = createWorkspace(base, { id, name, activate: true });
    if (created === base) {
      emitFlushedIfChanged(original, base);
      return null;
    }
    const switched: TilingWorkspaceSet = switchWorkspace(created, id);
    emit(switched, "lifecycle");
    replaceLocalActiveId(id);
    return id;
  }, [
    baseSetRef,
    emit,
    emitFlushedIfChanged,
    maxWorkspacesRef,
    mintWorkspaceIdRef,
    nextWorkspaceNameRef,
    readOnlyRef,
    replaceLocalActiveId,
    withPendingFlushed,
  ]);

  const rename = React.useCallback(
    (id: TilingWorkspaceId, name: string): void => {
      if (readOnlyRef.current) {
        return;
      }
      const original: TilingWorkspaceSet = baseSetRef.current;
      const base: TilingWorkspaceSet = withPendingFlushed();
      const next: TilingWorkspaceSet = renameWorkspace(base, id, name);
      if (next === base) {
        emitFlushedIfChanged(original, base);
        return;
      }
      emit(next, "lifecycle");
    },
    [baseSetRef, emit, emitFlushedIfChanged, readOnlyRef, withPendingFlushed],
  );

  const remove = React.useCallback(
    (id: TilingWorkspaceId): ReadonlyArray<string> => {
      if (readOnlyRef.current) {
        return [];
      }
      const original: TilingWorkspaceSet = baseSetRef.current;
      const base: TilingWorkspaceSet = withPendingFlushed();
      const result: TilingDeleteWorkspaceResult = deleteWorkspace(base, id);
      if (result.set === base) {
        emitFlushedIfChanged(original, base);
        return result.removedTileIds;
      }
      emit(result.set, "lifecycle");
      replaceLocalActiveId(result.set.activeId);
      return result.removedTileIds;
    },
    [baseSetRef, emit, emitFlushedIfChanged, readOnlyRef, replaceLocalActiveId, withPendingFlushed],
  );

  const moveTile = React.useCallback(
    (tileId: string, to: TilingWorkspaceId, placement?: TilingWorkspacePlacement): void => {
      if (readOnlyRef.current) {
        return;
      }
      const original: TilingWorkspaceSet = baseSetRef.current;
      const base: TilingWorkspaceSet = withPendingFlushed();
      const moved: TilingWorkspaceSet = moveTileToWorkspace(base, tileId, to, placement);
      if (moved === base) {
        emitFlushedIfChanged(original, base);
        return;
      }
      const switched: TilingWorkspaceSet = switchWorkspace(moved, to);
      emit(switched, "move");
      replaceLocalActiveId(to);
    },
    [baseSetRef, emit, emitFlushedIfChanged, readOnlyRef, replaceLocalActiveId, withPendingFlushed],
  );

  const reset = React.useCallback(
    (scope: "workspace" | "all", workspaceId?: string): boolean => {
      if (readOnlyRef.current) {
        return false;
      }
      const seed: TilingWorkspaceSet | undefined = defaultsRef.current;
      if (seed == null) {
        return false;
      }
      const original: TilingWorkspaceSet = baseSetRef.current;
      const base: TilingWorkspaceSet = withPendingFlushed();
      const next: TilingWorkspaceSet =
        scope === "all"
          ? resetWorkspaceSet(base, seed)
          : resetWorkspaceLayout(base, seed, workspaceId ?? base.activeId);
      if (next === base) {
        emitFlushedIfChanged(original, base);
        return false;
      }
      emitReset(next);
      return true;
    },
    [baseSetRef, defaultsRef, emitFlushedIfChanged, emitReset, readOnlyRef, withPendingFlushed],
  );

  return { create, rename, remove, moveTile, reset };
}
