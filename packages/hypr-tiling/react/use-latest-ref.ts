/**
 * The latest value of a prop or state, for handlers and effects that read it later.
 *
 * - No render writes the ref: the value is published when its render commits, before any other effect of that
 *   commit (an insertion effect runs ahead of every layout effect, callback ref and imperative handle). A child's
 *   layout effect reading a parent's latest ref sees the value of the commit it runs in.
 * - A render React throws away (an interrupted transition, a render that suspends) publishes nothing: a handler
 *   reads what was last committed.
 * - On the server nothing is published: the ref holds the value of the first render.
 * - The ref is for reading after the commit. A render that reads it sees the last commit's value, not its own.
 *
 * Not `useEffectEvent`: React 19.0 and 19.1, inside the peer range, lack it.
 *
 * Internal: no entry exports this module.
 */
import * as React from "react";

/** A ref that holds the latest committed value; only `useLatestRef` writes it. */
export interface LatestRef<T> {
  readonly current: T;
}

/** The ref holding `value` as of the last commit. */
export function useLatestRef<T>(value: T): LatestRef<T> {
  const ref: React.RefObject<T> = React.useRef<T>(value);
  React.useInsertionEffect((): void => {
    ref.current = value;
  });
  return ref;
}
