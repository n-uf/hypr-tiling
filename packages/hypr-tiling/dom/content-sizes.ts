/**
 * The sizes a host measures on its tiles' content, kept up to date: `createContentSizes` watches each tile's element,
 * calls the host's `measure` when something may have changed its size, and tells its listeners when the result did.
 * What is measured, and how, is the host's: no selector, class or least size of an app is known here. It writes
 * nothing on the page and changes no layout.
 *
 * A tile is read again when:
 * - its element or the element's parent resizes: at once, and again in the next frame, once the layout has settled;
 * - a watched attribute of the scope (the document's root by default) changes: a theme, a density;
 * - the document's fonts are ready;
 * - `remeasure` is called.
 *
 * A gated tile (paused, or not enabled) is never read and keeps its last value. What it missed is read when
 * `setPaused` or `setEnabled` lifts the gate.
 */

/** Hears a tile's new value; `undefined` once the tile is forgotten. */
export type ContentSizeListener<T> = (id: string, value: T | undefined) => void;

export interface ContentSizesOptions<T> {
  /**
   * Reads one tile. `null` keeps the prior value: return it when the element has no box to measure. Return a new
   * object for a changed value, never the last one mutated. It may change the page to take the reading if it puts
   * everything back, but must not write a watched attribute of the scope: each write would ask for another reading.
   */
  readonly measure: (id: string, element: HTMLElement) => T | null;
  /** The scope's attributes that ask for a new reading. Omitted: every attribute. Empty: none. */
  readonly attributeFilter?: ReadonlyArray<string>;
  /** The element whose attributes are watched. Default: the root element of each tile's document. */
  readonly scope?: Element;
  /** Starts with every tile paused (`setPaused`). */
  readonly paused?: boolean;
  /**
   * The host's own gate, asked before each reading: without an id for all tiles, then with the tile's id for that one.
   * Either `true` holds the reading. Nothing tells when its answer changes, so call `remeasure` when it opens.
   */
  readonly isPaused?: (id?: string) => boolean;
}

export interface ContentSizes<T> {
  /**
   * Watches `element` as the tile `id` and reads it now. A second call with the same id moves the tile to the new
   * element. Returns the release for this element: it stops watching and keeps the value, so a remounted tile starts
   * from its last size.
   */
  observe(id: string, element: HTMLElement): () => void;
  /** Stops watching the tile and drops its value and its `setEnabled` state. */
  forget(id: string): void;
  /** The tile's last value. */
  get(id: string): T | undefined;
  /** Every tile's last value. The same map until a value changes, as `useSyncExternalStore` needs. */
  snapshot(): ReadonlyMap<string, T>;
  /** Reads one tile now, or all of them. A gated tile is read when its gate lifts. */
  remeasure(id?: string): void;
  /** Turns one tile's readings off (collapsed, maximized, grouped, frozen) or on. Kept while the tile is unwatched. */
  setEnabled(id: string, enabled: boolean): void;
  /** Pauses the readings of every tile (a drag) or resumes them. */
  setPaused(paused: boolean): void;
  /** Whether the tile is gated by any of the gates; without an id, whether all tiles are. */
  isPaused(id?: string): boolean;
  /** Calls `listener` after each change of a value. Returns the unsubscribe. */
  subscribe(listener: ContentSizeListener<T>): () => void;
  /**
   * Stops everything for good; the last values stay readable. Not needed once every tile is released: nothing is
   * watched then.
   */
  dispose(): void;
}

interface Watched {
  readonly id: string;
  readonly element: HTMLElement;
  /** The parent being watched; a tile moved to another one is followed at its next reading. */
  parent: Element | null;
  /** A reading was asked for while the tile was gated. */
  missed: boolean;
}

/** An object literal's or a null prototype: its own keys hold all of its value (a `DOMRect` has none of its own). */
function isPlain(value: object): boolean {
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === null || Object.getPrototypeOf(prototype) === null;
}

/** `Object.is`, or two plain objects or arrays whose fields are pairwise `Object.is`. */
function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const arrays: boolean = Array.isArray(a) && Array.isArray(b);
  if (!arrays && !(isPlain(a) && isPlain(b))) return false;
  const keys: ReadonlyArray<string> = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every(
    (key: string): boolean =>
      Object.hasOwn(b, key) && Object.is((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
  );
}

/** Keeps the measured sizes of a set of tiles. Safe to create on a server: the page is first touched by `observe`. */
export function createContentSizes<T>(options: ContentSizesOptions<T>): ContentSizes<T> {
  const { measure, attributeFilter, scope } = options;
  const tiles: Map<string, Watched> = new Map<string, Watched>();
  const disabled: Set<string> = new Set<string>();
  const listeners: Set<ContentSizeListener<T>> = new Set<ContentSizeListener<T>>();
  const documents: Set<Document> = new Set<Document>();
  /** The tiles to read again in the next frame. */
  const settling: Set<Watched> = new Set<Watched>();
  let values: ReadonlyMap<string, T> = new Map<string, T>();
  let paused: boolean = options.paused ?? false;
  let disposed: boolean = false;
  let frame: number | null = null;
  /** Counts the stops, so what an earlier watch still waits for can tell that it is over. */
  let session: number = 0;
  let resizes: ResizeObserver | null = null;
  let attributes: MutationObserver | null = null;

  const isLive = (tile: Watched): boolean => tiles.get(tile.id) === tile;

  function isPaused(id?: string): boolean {
    // The host is asked for all tiles first: its answer for one tile need not repeat that one.
    if (paused || options.isPaused?.()) return true;
    if (id == null) return false;
    return disabled.has(id) || (options.isPaused?.(id) ?? false);
  }

  /** Reads the tiles first and tells the listeners after, so a listener that writes the page costs no extra layout. */
  function read(asked: Iterable<Watched>): void {
    const changed: Array<readonly [string, T]> = [];
    for (const tile of [...asked]) {
      if (!isLive(tile)) continue;
      if (isPaused(tile.id)) {
        tile.missed = true;
        continue;
      }
      tile.missed = false;
      // Out of the page there is no layout to read; coming back resizes it.
      if (!tile.element.isConnected) continue;
      followParent(tile);
      const value: T | null = measure(tile.id, tile.element);
      if (value == null) continue;
      if (values.has(tile.id) && sameValue(values.get(tile.id), value)) continue;
      changed.push([tile.id, value]);
    }
    if (changed.length === 0) return;
    values = new Map<string, T>([...values, ...changed]);
    // A listener can forget or re-read a tile whose turn is still to come: then this value is no longer its last.
    for (const [id, value] of changed) if (Object.is(values.get(id), value)) emit(id, value);
  }

  function emit(id: string, value: T | undefined): void {
    for (const listener of [...listeners]) {
      if (listeners.has(listener)) listener(id, value);
    }
  }

  /** Reads the tiles now and once more in the next frame, where the page has frames. */
  function readAndSettle(asked: ReadonlyArray<Watched>): void {
    if (asked.length === 0) return;
    read(asked);
    if (typeof requestAnimationFrame !== "function") return;
    for (const tile of asked) if (isLive(tile)) settling.add(tile);
    if (settling.size === 0) return;
    frame ??= requestAnimationFrame((): void => {
      frame = null;
      const due: ReadonlyArray<Watched> = [...settling];
      settling.clear();
      read(due);
    });
  }

  /** Reads what the tiles missed, now that a gate has lifted. */
  function resume(): void {
    readAndSettle([...tiles.values()].filter((tile: Watched): boolean => tile.missed && !isPaused(tile.id)));
  }

  function watchResize(target: Element | null): void {
    if (target == null || typeof ResizeObserver === "undefined") return;
    resizes ??= new ResizeObserver((entries: ReadonlyArray<ResizeObserverEntry>): void => {
      const resized: Set<Element> = new Set<Element>(entries.map((entry: ResizeObserverEntry): Element => entry.target));
      readAndSettle(
        [...tiles.values()].filter(
          (tile: Watched): boolean => resized.has(tile.element) || (tile.parent != null && resized.has(tile.parent)),
        ),
      );
    });
    resizes.observe(target);
  }

  /** Stops watching `target` unless another tile still needs it (tiles can share a parent). */
  function unwatchResize(target: Element | null): void {
    if (target == null) return;
    for (const tile of tiles.values()) if (tile.element === target || tile.parent === target) return;
    resizes?.unobserve(target);
  }

  function followParent(tile: Watched): void {
    const before: Element | null = tile.parent;
    const now: Element | null = tile.element.parentElement;
    if (now === before) return;
    tile.parent = now;
    unwatchResize(before);
    watchResize(now);
  }

  /** Watches the attributes and the fonts of a tile's document, once per document. */
  function watchDocument(owner: Document): void {
    if (documents.has(owner)) return;
    documents.add(owner);
    if (attributeFilter?.length !== 0 && typeof MutationObserver !== "undefined") {
      attributes ??= new MutationObserver((): void => read(tiles.values()));
      attributes.observe(scope ?? owner.documentElement, {
        attributes: true,
        ...(attributeFilter == null ? {} : { attributeFilter: [...attributeFilter] }),
      });
    }
    // Some engines and test pages have no `fonts`, or no `ready` on it. The promise can't be cancelled, so one from
    // before a stop is ignored: the next `observe` waits for the fonts itself.
    const current: number = session;
    void owner.fonts?.ready?.then((): void => {
      if (session === current && !disposed) read(tiles.values());
    });
  }

  function drop(tile: Watched): void {
    tiles.delete(tile.id);
    settling.delete(tile);
    unwatchResize(tile.element);
    unwatchResize(tile.parent);
    if (tiles.size === 0) stop();
  }

  /** Leaves nothing behind on the page; the next `observe` starts again. */
  function stop(): void {
    session += 1;
    if (frame !== null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(frame);
    frame = null;
    resizes?.disconnect();
    resizes = null;
    attributes?.disconnect();
    attributes = null;
    documents.clear();
    settling.clear();
  }

  return {
    observe(id: string, element: HTMLElement): () => void {
      if (disposed) return (): void => {};
      const before: Watched | undefined = tiles.get(id);
      const tile: Watched = { id, element, parent: element.parentElement, missed: false };
      tiles.set(id, tile);
      if (before != null) {
        settling.delete(before);
        unwatchResize(before.element);
        unwatchResize(before.parent);
      }
      watchResize(tile.element);
      watchResize(tile.parent);
      watchDocument(element.ownerDocument);
      read([tile]);
      return (): void => {
        if (isLive(tile)) drop(tile);
      };
    },
    forget(id: string): void {
      if (disposed) return;
      const tile: Watched | undefined = tiles.get(id);
      if (tile != null) drop(tile);
      disabled.delete(id);
      if (!values.has(id)) return;
      values = new Map<string, T>([...values].filter(([key]: readonly [string, T]): boolean => key !== id));
      emit(id, undefined);
    },
    get: (id: string): T | undefined => values.get(id),
    snapshot: (): ReadonlyMap<string, T> => values,
    remeasure(id?: string): void {
      if (id == null) {
        read(tiles.values());
        return;
      }
      const tile: Watched | undefined = tiles.get(id);
      if (tile != null) read([tile]);
    },
    setEnabled(id: string, enabled: boolean): void {
      if (disposed || enabled === !disabled.has(id)) return;
      if (enabled) {
        disabled.delete(id);
        resume();
      } else disabled.add(id);
    },
    setPaused(next: boolean): void {
      if (disposed || next === paused) return;
      paused = next;
      if (!next) resume();
    },
    isPaused,
    subscribe(listener: ContentSizeListener<T>): () => void {
      if (disposed) return (): void => {};
      // Its own function, so the same listener given twice is two subscriptions.
      const own: ContentSizeListener<T> = (id: string, value: T | undefined): void => listener(id, value);
      listeners.add(own);
      return (): void => {
        listeners.delete(own);
      };
    },
    dispose(): void {
      disposed = true;
      tiles.clear();
      listeners.clear();
      stop();
    },
  };
}
