/**
 * What a controller holds between commits: the trees edited locally, the set it builds on, the active id viewed
 * locally, and the edits still waiting for the debounce.
 */
import * as React from "react";
import type { TilingLayoutNode } from "../../engine/types";
import { viewedWorkspaceSet } from "../../engine/workspace-set-controller";
import type { TilingWorkspaceId, TilingWorkspaceSet } from "../../engine/workspace-set";
import { useLatestRef, type LatestRef } from "../use-latest-ref";
import { useMirroredState, type MirroredRef } from "../use-mirrored-state";

/** A reset made in this handler, not handed to the host yet. */
export interface HeldReset {
  /** The tree each workspace had before the reset replaced it. */
  readonly replaced: ReadonlyMap<TilingWorkspaceId, TilingLayoutNode | null>;
}

/** The state of one controller. Every ref and setter keeps one identity for the life of the component. */
export interface WorkspaceSetSession {
  /** Trees edited locally, drawn over the base. */
  readonly localTreesRef: MirroredRef<Map<TilingWorkspaceId, TilingLayoutNode | null>>;
  readonly replaceLocalTrees: (next: Map<TilingWorkspaceId, TilingLayoutNode | null>) => void;
  /** The workspace viewed locally; `null` follows the base. */
  readonly localActiveIdRef: MirroredRef<TilingWorkspaceId | null>;
  readonly replaceLocalActiveId: (next: TilingWorkspaceId | null) => void;
  /** The newest set handed to the host or taken from it. */
  readonly baseSetRef: MirroredRef<TilingWorkspaceSet>;
  readonly setBaseSet: (next: TilingWorkspaceSet) => void;
  /** Are trees waiting for a `"tree"` commit. */
  readonly pending: boolean;
  readonly setPending: (next: boolean) => void;
  /** The trees waiting. */
  readonly pendingRef: React.RefObject<Map<TilingWorkspaceId, TilingLayoutNode | null>>;
  /** The set last committed to the host or adopted from it. */
  readonly lastCommittedSetRef: React.RefObject<TilingWorkspaceSet>;
  /** Has a commit gone out that the host has not echoed yet. */
  readonly aheadRef: React.RefObject<boolean>;
  /** The debounce timer. */
  readonly timerRef: React.RefObject<ReturnType<typeof setTimeout> | null>;
  /** The reset the next commit hands to the host, with the fit that followed it; `null` when none waits. */
  readonly heldResetRef: React.RefObject<HeldReset | null>;
  /** Is the controller on the page: only then does a commit come to hand a held reset over. */
  readonly mountedRef: React.RefObject<boolean>;
  /** The base with the local trees and the local active id over it. */
  readonly viewed: TilingWorkspaceSet;
  readonly viewedRef: LatestRef<TilingWorkspaceSet>;
}

/** The session's state, starting at the host's `value`. */
export function useWorkspaceSetSession(value: TilingWorkspaceSet): WorkspaceSetSession {
  // Each mirror holds the newest value asked for: a render that lacks a pending update (a sync render while a
  // transition waits) never puts an older one back.
  const [localTrees, replaceLocalTrees, localTreesRef] = useMirroredState<
    Map<TilingWorkspaceId, TilingLayoutNode | null>
  >(() => new Map<TilingWorkspaceId, TilingLayoutNode | null>());
  const [localActiveId, replaceLocalActiveId, localActiveIdRef] =
    useMirroredState<TilingWorkspaceId | null>(null);
  const [baseSet, setBaseSet, baseSetRef] = useMirroredState<TilingWorkspaceSet>(value);
  const [pending, setPending] = React.useState<boolean>(false);

  const pendingRef = React.useRef<Map<TilingWorkspaceId, TilingLayoutNode | null>>(
    new Map<TilingWorkspaceId, TilingLayoutNode | null>(),
  );
  const lastCommittedSetRef = React.useRef<TilingWorkspaceSet>(value);
  const aheadRef = React.useRef<boolean>(false);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const heldResetRef = React.useRef<HeldReset | null>(null);
  const mountedRef = React.useRef<boolean>(false);

  const viewed: TilingWorkspaceSet = React.useMemo(
    (): TilingWorkspaceSet => viewedWorkspaceSet(baseSet, localTrees, localActiveId),
    [baseSet, localTrees, localActiveId],
  );
  const viewedRef = useLatestRef<TilingWorkspaceSet>(viewed);

  return {
    localTreesRef,
    replaceLocalTrees,
    localActiveIdRef,
    replaceLocalActiveId,
    baseSetRef,
    setBaseSet,
    pending,
    setPending,
    pendingRef,
    lastCommittedSetRef,
    aheadRef,
    timerRef,
    heldResetRef,
    mountedRef,
    viewed,
    viewedRef,
  };
}
