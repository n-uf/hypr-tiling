/**
 * A ref object that tells its listeners when its value changes.
 *
 * - React writes it like any ref object (an element's `ref`, `useImperativeHandle`), so a reader can follow what
 *   the ref holds without waiting for its own render: a component remounted below it, a handle rebuilt with new
 *   deps, a handle gone.
 * - A listener is told once for each write of a value other than the one held, at the write (React writes refs in
 *   its commit, before paint). Writing the value already held tells no one; nor is a listener told that an earlier
 *   one took off during the same write.
 * - Reading `current` is the same as reading any ref.
 */
import * as React from "react";

/** A ref object whose `watch` listeners are told each time `current` changes. */
export interface WatchedRef<T> extends React.RefObject<T> {
  /** Listen for changes of `current`; returns the unsubscribe. */
  watch: (listener: () => void) => () => void;
}

/** A watched ref holding `initial`. */
export function createWatchedRef<T>(initial: T): WatchedRef<T> {
  let value: T = initial;
  const listeners: Set<() => void> = new Set<() => void>();
  // `current` is an own property (React checks for one on a ref object).
  return {
    get current(): T {
      return value;
    },
    set current(next: T) {
      if (Object.is(next, value)) {
        return;
      }
      value = next;
      for (const listener of [...listeners]) {
        // One an earlier listener took off in this write is not told.
        if (listeners.has(listener)) {
          listener();
        }
      }
    },
    watch: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
  };
}

/** A watched ref for the life of the component, holding `initial` at first. */
export function useWatchedRef<T>(initial: T): WatchedRef<T> {
  const [ref] = React.useState((): WatchedRef<T> => createWatchedRef(initial));
  return ref;
}
