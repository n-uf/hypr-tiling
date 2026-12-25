/** Where a workspace swipe publishes its snapshot, and how host chrome reads it. */
import * as React from "react";
import {
  TILING_WORKSPACE_SWIPE_IDLE_SNAPSHOT,
  type TilingWorkspaceSwipeSnapshot,
} from "../../engine/swipe-config";

/** The external store a workspace swipe publishes its snapshot through. */
export interface TilingWorkspaceSwipeStore {
  /** The swipe now (`useSyncExternalStore` snapshot; the idle snapshot is a stable constant). */
  getSnapshot(): TilingWorkspaceSwipeSnapshot;
  /** Publish a new snapshot; subscribers hear of it when it differs. */
  publish(snapshot: TilingWorkspaceSwipeSnapshot): void;
  /** Subscribe to changes; returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
}

/** Create a {@link TilingWorkspaceSwipeStore} at rest. */
export function createWorkspaceSwipeStore(): TilingWorkspaceSwipeStore {
  let snapshot: TilingWorkspaceSwipeSnapshot = TILING_WORKSPACE_SWIPE_IDLE_SNAPSHOT;
  const listeners: Set<() => void> = new Set<() => void>();
  return {
    getSnapshot: (): TilingWorkspaceSwipeSnapshot => snapshot,
    publish: (next: TilingWorkspaceSwipeSnapshot): void => {
      if (next === snapshot) {
        return;
      }
      snapshot = next;
      for (const listener of listeners) {
        listener();
      }
    },
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
  };
}

const WorkspaceSwipeStoreContext: React.Context<TilingWorkspaceSwipeStore | null> =
  React.createContext<TilingWorkspaceSwipeStore | null>(null);

/**
 * Shares one swipe store between a workspace swipe (a set-mode `TilingRenderer`, or an element under
 * {@link useTilingWorkspaceSwipe}) and host chrome (a tab strip), so {@link useWorkspaceSwipe} follows the gesture.
 * Optional: without it each swipe keeps a private store.
 */
export function TilingWorkspaceSwipeScope({
  children,
}: {
  children?: React.ReactNode;
}): React.ReactElement {
  const store: TilingWorkspaceSwipeStore = React.useMemo(createWorkspaceSwipeStore, []);
  return React.createElement(WorkspaceSwipeStoreContext.Provider, { value: store }, children);
}

/** The store a swipe publishes on: the enclosing {@link TilingWorkspaceSwipeScope}'s, else a private one. */
export function useWorkspaceSwipeStore(): TilingWorkspaceSwipeStore {
  const scoped: TilingWorkspaceSwipeStore | null = React.useContext(WorkspaceSwipeStoreContext);
  const privateStore: TilingWorkspaceSwipeStore = React.useMemo(createWorkspaceSwipeStore, []);
  return scoped ?? privateStore;
}

function subscribeToNothing(): () => void {
  return (): void => {};
}

/** The snapshot of no swipe: what the server and a reader outside a scope see. */
export function readIdleSnapshot(): TilingWorkspaceSwipeSnapshot {
  return TILING_WORKSPACE_SWIPE_IDLE_SNAPSHOT;
}

/**
 * Headless read of the workspace swipe in progress: `{ progress, position, pastEnd, target, phase }`. `progress` is
 * `-1..1` (negative = towards the previous workspace), `position` where the swipe is across the set (the start index
 * plus the progress, continuous through the commit), `pastEnd` `"first"` or `"last"` while a finger is held past an
 * end (else `null`), `target` the side the swipe heads to. Live only under a
 * {@link TilingWorkspaceSwipeScope} that also holds the swipe; elsewhere it is the idle snapshot. Use it to move a tab
 * indicator in step with the gesture.
 */
export function useWorkspaceSwipe(): TilingWorkspaceSwipeSnapshot {
  const store: TilingWorkspaceSwipeStore | null = React.useContext(WorkspaceSwipeStoreContext);
  return React.useSyncExternalStore(
    // eslint-disable-next-line @typescript-eslint/unbound-method -- the store's methods are arrow functions
    store == null ? subscribeToNothing : store.subscribe,
    // eslint-disable-next-line @typescript-eslint/unbound-method -- as above
    store == null ? readIdleSnapshot : store.getSnapshot,
    readIdleSnapshot,
  );
}
