/** When a controller syncs with its host: the page being left, a new `value`, the unmount. */
import * as React from "react";
import {
  adoptIncomingWorkspaceTrees,
  classifyIncomingWorkspaceSet,
  foldPendingTrees,
  workspaceSetLayoutMap,
  type IncomingWorkspaceSetKind,
} from "../../engine/workspace-set-controller";
import type { TilingLayoutNode } from "../../engine/types";
import type { TilingWorkspaceId, TilingWorkspaceSet } from "../../engine/workspace-set";
import { useLatestRef } from "../use-latest-ref";
import type { LatestControllerOptions } from "./use-latest-options";
import type { WorkspaceSetCommits } from "./use-workspace-set-commits";
import type { WorkspaceSetSession } from "./use-workspace-set-session";

/** Runs the effects; returns the controller's `flush`. */
export function useHostSync(
  value: TilingWorkspaceSet,
  session: WorkspaceSetSession,
  { onCommitRef }: LatestControllerOptions,
  { clearTimer, releaseReset, withPendingFlushed, emitFlushedIfChanged }: WorkspaceSetCommits,
): () => void {
  const {
    localTreesRef,
    replaceLocalTrees,
    replaceLocalActiveId,
    baseSetRef,
    setBaseSet,
    setPending,
    pendingRef,
    lastCommittedSetRef,
    aheadRef,
    timerRef,
    heldResetRef,
    mountedRef,
  } = session;

  const flush = React.useCallback((): void => {
    releaseReset();
    const original: TilingWorkspaceSet = baseSetRef.current;
    const next: TilingWorkspaceSet = withPendingFlushed();
    emitFlushedIfChanged(original, next);
  }, [baseSetRef, emitFlushedIfChanged, releaseReset, withPendingFlushed]);
  const flushRef = useLatestRef<() => void>(flush);

  // A reset goes to the host in the commit that draws it. The renderer, a
  // child, ran its layout effects first: a fit asked for with the reset is
  // among the waiting trees by now, and goes with it.
  React.useLayoutEffect((): (() => void) => {
    mountedRef.current = true;
    return (): void => {
      mountedRef.current = false;
    };
  }, [mountedRef]);
  React.useLayoutEffect((): void => {
    releaseReset();
  });

  // Leaving the page commits the edits still waiting for the debounce, so the
  // last one is never lost. `pagehide` covers a close, a reload and a page
  // going into the back-forward cache (the listeners stay, so a restored page
  // keeps saving); `visibilitychange` to hidden covers a phone that ends a
  // background tab without `pagehide`. A flush with nothing pending commits
  // nothing, so an idle tab never overwrites what another tab saved.
  React.useEffect((): (() => void) | undefined => {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return undefined;
    }
    const onPageHide = (): void => {
      flushRef.current();
    };
    const onVisibilityChange = (): void => {
      if (document.visibilityState === "hidden") {
        flushRef.current();
      }
    };
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return (): void => {
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [flushRef]);

  React.useEffect((): void => {
    const lastCommitted: TilingWorkspaceSet = lastCommittedSetRef.current;
    const kind: IncomingWorkspaceSetKind = classifyIncomingWorkspaceSet(
      value,
      lastCommitted,
      aheadRef.current,
    );
    const adopted = adoptIncomingWorkspaceTrees({
      incoming: value,
      localTrees: localTreesRef.current,
      pending: pendingRef.current,
      lastCommitted: workspaceSetLayoutMap(lastCommitted),
      dropMissingWorkspaces: kind !== "stale",
    });
    pendingRef.current = adopted.pending;
    if (adopted.pending.size === 0) {
      clearTimer();
      setPending(false);
    } else {
      setPending(true);
    }
    if (adopted.localTreesChanged) {
      replaceLocalTrees(adopted.localTrees);
    }
    if (kind === "stale") {
      return;
    }
    aheadRef.current = false;
    lastCommittedSetRef.current = value;
    if (kind === "authoritative") {
      setBaseSet(value);
      replaceLocalActiveId(null);
      return;
    }
    // echo — take the host object only when the viewed base is not already aligned
    if (baseSetRef.current !== value) {
      setBaseSet(value);
    }
  }, [
    value,
    aheadRef,
    baseSetRef,
    clearTimer,
    lastCommittedSetRef,
    localTreesRef,
    pendingRef,
    replaceLocalActiveId,
    replaceLocalTrees,
    setBaseSet,
    setPending,
  ]);

  React.useEffect((): (() => void) => {
    return (): void => {
      if (timerRef.current != null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      // A reset whose commit never came (the same handler took the board off the page) goes with the waiting trees.
      const resetHeld: boolean = heldResetRef.current != null;
      heldResetRef.current = null;
      if (pendingRef.current.size === 0 && !resetHeld) {
        return;
      }
      const next: TilingWorkspaceSet = foldPendingTrees(
        baseSetRef.current,
        pendingRef.current,
      );
      pendingRef.current = new Map<TilingWorkspaceId, TilingLayoutNode | null>();
      // eslint-disable-next-line react-hooks/exhaustive-deps -- the newest base asked for, on purpose
      if (resetHeld || next !== baseSetRef.current) {
        // eslint-disable-next-line react-hooks/exhaustive-deps -- the callback of the last commit, on purpose
        onCommitRef.current(next, resetHeld ? "lifecycle" : "tree");
      }
    };
  }, [baseSetRef, heldResetRef, onCommitRef, pendingRef, timerRef]);

  return flush;
}
