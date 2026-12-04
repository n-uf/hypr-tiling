/**
 * State with a mirror ref that holds the newest value asked for, for handlers that must build on it before the next
 * commit (two actions in one handler, an action while a transition holds an earlier one).
 *
 * - The setter writes the mirror, then sets the state. No render writes the mirror, so a render that lacks a pending
 *   update (a sync render while a transition waits, a render React discards) never puts an older value back.
 * - The setter keeps one identity for the life of the component, like a state setter.
 * - The initial value may be lazy, as with `useState`; the mirror starts at the first state.
 * - The setter takes a value, never an updater function: an updater runs against the state of the render that
 *   applies it, which a newest-wins mirror cannot follow. Read the mirror and pass the next value instead.
 * - Render reads the state, never the mirror: the mirror may hold a value no render has drawn yet.
 *
 * Internal: no entry exports this module.
 */
import * as React from "react";

/** The mirror of a {@link useMirroredState}: only its setter writes it. */
export interface MirroredRef<T> {
  readonly current: T;
}

/** `[state, set, mirror]`: `set` writes `mirror` with the value, then sets the state. */
export function useMirroredState<T>(
  initial: T | (() => T),
): [T, (next: T) => void, MirroredRef<T>] {
  const [state, setState] = React.useState<T>(initial);
  const mirror: React.RefObject<T> = React.useRef<T>(state);
  const set = React.useCallback((next: T): void => {
    mirror.current = next;
    // As an updater, so a value that is itself a function is stored, not called.
    setState((): T => next);
  }, []);
  return [state, set, mirror];
}
