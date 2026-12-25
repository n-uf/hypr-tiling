/**
 * The latest value of a prop or state, for handlers and effects that read it later.
 *
 * - No render writes the ref: the value is published when its render commits, before any other effect of that
 *   commit (an insertion effect runs ahead of every layout effect, callback ref and imperative handle).
 * - A render React throws away (an interrupted transition, a render that suspends) publishes nothing: a handler
 *   reads what was last committed.
 * - On the server nothing is published: the ref holds the value of the first render.
 * - The ref is for reading after the commit. A render that reads it sees the last commit's value, not its own.
 *
 * The site's own copy of the library's internal hook of the same name (the library does not export it).
 */
import { useInsertionEffect, useRef, type RefObject } from "react";

// Intentional site-local copy of the library's `useLatestRef` hook; drop once the package exports it.
/** The ref holding `value` as of the last commit. */
export function useLatestRef<T>(value: T): { readonly current: T } {
  const latest: RefObject<T> = useRef(value);
  useInsertionEffect(() => {
    latest.current = value;
  });
  return latest;
}
