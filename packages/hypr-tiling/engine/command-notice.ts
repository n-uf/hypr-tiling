/**
 * The command handle's notice: the one place that tells `TilingCommandHandle.subscribe` listeners that the answers of
 * `canRun` may have changed, once for each commit. No React: the renderers call it from their effects.
 *
 * Two components can see a commit that changes what a listener reads: the renderer that draws the layout (the inner
 * one) and, in a workspace set, the wrapper around it. Each asks; the notice tells once.
 *
 * - `begin(outer)` runs in each committing component's insertion effect. Insertion effects of one commit run before
 *   any layout effect, child before parent, so by the time anyone asks, `outerInCommit` says whether the wrapper takes
 *   part in this commit. A further layer that asks must call `begin(false)` from an insertion effect declared before
 *   its layout effects.
 * - `ask(false)`, from the inner renderer's layout effect: told at once when the wrapper is not in this commit
 *   (a single layout, or a commit of the inner renderer alone), else left for the wrapper.
 * - `ask(true)`, from the wrapper's layout effects, and `settle()`, from the last of them (it runs in every wrapper
 *   commit, an empty workspace included): the wrapper's own effects, and every effect of the inner renderer, have run
 *   by then, so a listener reads the whole commit.
 * - `tell()` copies the listeners, moves the version, remembers the commit it told and drops the pending ask. A commit
 *   is told once however often its effects run (StrictMode runs them twice on mount).
 *
 * @internal No entry exports this module.
 */

/** The notice of one command handle. @internal */
export interface TilingCommandNotice {
  /** A component's commit starts (its insertion effect). `outer`: the wrapper, which tells last. */
  begin: (outer: boolean) => void;
  /** A layout effect saw a change a listener reads. */
  ask: (fromOuter: boolean) => void;
  /** The wrapper's last layout effect: tells when an ask is pending. */
  settle: () => void;
  /** The `subscribe` of the handle. */
  subscribe: (listener: () => void) => () => void;
  /** The `version` of the handle: moves once for each notification. */
  version: () => number;
}

/** A notice with no listeners and no commit yet. @internal */
export function createCommandNotice(): TilingCommandNotice {
  const listeners: Set<() => void> = new Set<() => void>();
  let version: number = 0;
  let token: number = 0;
  let toldFor: number = -1;
  let pending: boolean = false;
  let outerInCommit: boolean = false;
  const tell = (): void => {
    pending = false;
    if (toldFor === token) {
      return;
    }
    toldFor = token;
    version += 1;
    for (const listener of [...listeners]) {
      listener();
    }
  };
  return {
    begin: (outer: boolean): void => {
      token += 1;
      pending = false;
      outerInCommit = outer;
    },
    ask: (fromOuter: boolean): void => {
      if (fromOuter || outerInCommit) {
        pending = true;
        return;
      }
      tell();
    },
    settle: (): void => {
      if (pending) {
        tell();
      }
    },
    subscribe: (listener: () => void): (() => void) => subscribeListener(listeners, listener),
    version: (): number => version,
  };
}

/** Subscribe a callback to a listener set and return its unsubscribe handle. @internal */
export function subscribeListener(listeners: Set<() => void>, listener: () => void): () => void {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
}

/**
 * Whether two plain values hold the same data: primitives, arrays and plain objects, compared by value. For a
 * layout config and a list of tile ids, which a host often passes as a new literal on every render.
 * @internal
 */
export function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true;
  }
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item: unknown, index: number): boolean => sameData(item, b[index]))
    );
  }
  const left: Record<string, unknown> = a as Record<string, unknown>;
  const right: Record<string, unknown> = b as Record<string, unknown>;
  const keys: ReadonlyArray<string> = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key: string): boolean => Object.prototype.hasOwnProperty.call(right, key) && sameData(left[key], right[key]))
  );
}
