import type { TilingLayoutContainerSize, TilingLayoutStorage } from "./persisted-layout";
import {
  createMemoryStorage,
  resolveDefaultContainerSize,
  resolveDefaultStorage,
} from "./persisted-shared";
import type { TilingLayoutConfig, TilingWorkspacePlacement } from "./types";
import {
  parseWorkspaceSet,
  repairWorkspaceSet,
  workspaceSetEquals,
  type TilingWorkspaceId,
  type TilingWorkspaceSet,
  type TilingWorkspaceSetGeometry,
  type TilingWorkspaceSetRepairDetail,
  type TilingWorkspaceSetRepairReason,
  type TilingWorkspaceSetRepairResult,
} from "./workspace-set";

/**
 * The geometry repair of {@link createPersistedTilingWorkspaceSet}: every
 * saved tree's sizes are fitted to this container on load.
 */
export interface PersistedTilingWorkspaceSetGeometry {
  /** Gap, minimum pane and handle sizes, as passed to the renderer. */
  readonly config: TilingLayoutConfig;
  /**
   * The container size to fit to, read on every `load`. Default: the window's
   * inner size (1280×800 without a DOM), as for `createPersistedTilingLayout`.
   * A host whose saved sizes should not follow the visitor's window (a phone
   * would fit a desktop layout to its own width) passes a fixed size.
   */
  readonly resolveContainerSize?: () => TilingLayoutContainerSize;
}

/** Options for {@link createPersistedTilingWorkspaceSet}. */
export interface CreatePersistedTilingWorkspaceSetOptions {
  /** Storage key the set is read from and written to. The host's. */
  readonly storageKey: string;
  /**
   * The host's version of what it stores. A saved value with another version
   * loads as `"outdated"` and gives `defaults`; bump it when an old saved set
   * should not come back.
   */
  readonly version: number;
  /**
   * The host's seed: what `load` returns when nothing usable is saved, and the
   * set `commit` treats as "nothing to save". Returned as given, never
   * repaired or written; it should pass `workspaceSetIssues` with these options.
   */
  readonly defaults: TilingWorkspaceSet;
  /** The host's tiles. Given: a saved seat of another tile is removed on load, and `orphanTiles` applies. */
  readonly expectedTileIds?: ReadonlyArray<string>;
  /**
   * An expected tile no saved workspace shows: `"seat-in-active"` (default)
   * shows it again on load; `"ignore"` keeps it hidden, for a host that lets
   * people close tiles.
   */
  readonly orphanTiles?: "seat-in-active" | "ignore";
  /** Where a tile is shown again under `"seat-in-active"`. Default: the active workspace. */
  readonly orphanWorkspaceId?: TilingWorkspaceId;
  /** How a tile shown again is placed. Default: a new root split, last. */
  readonly orphanPlacement?: TilingWorkspacePlacement;
  /** Leaf id for a tile shown again. Default `` `leaf:${tileId}` ``. */
  readonly mintLeafId?: (tileId: string) => string;
  /** Also fit each saved tree's sizes to a container on load. Omit to repair structure and tiles only. */
  readonly geometry?: PersistedTilingWorkspaceSetGeometry;
  /**
   * Key/value store. Default: `window.localStorage`, looked up on every call
   * (so a helper made during server rendering works once a window exists);
   * an in-memory store without a DOM.
   */
  readonly storage?: TilingLayoutStorage;
  /**
   * Called when a write or remove throws (storage full, blocked, private
   * mode). Storage then still holds what it held before. Default: nothing.
   */
  readonly onError?: (error: unknown, operation: "commit" | "clear") => void;
}

/**
 * What {@link PersistedTilingWorkspaceSet.load} found:
 *
 * - `"absent"`: nothing is saved (or storage can't be read).
 * - `"unreadable"`: what is saved is not a set this library can read: not
 *   JSON, no number `version`, a malformed set.
 * - `"outdated"`: saved with another `version`.
 * - `"sound"`: the saved set needed no repair.
 * - `"repaired"`: the saved set was repaired; `reasons` and `details` say how.
 */
export type PersistedTilingWorkspaceSetStatus = "absent" | "unreadable" | "outdated" | "sound" | "repaired";

/** The result of {@link PersistedTilingWorkspaceSet.load}. */
export interface PersistedTilingWorkspaceSetLoad {
  /** The set to show: the saved one (repaired when needed), or `defaults` by reference for absent, unreadable and outdated. */
  readonly set: TilingWorkspaceSet;
  /** What was found. */
  readonly status: PersistedTilingWorkspaceSetStatus;
  /** The repair's reason codes; empty unless `status` is `"repaired"`. */
  readonly reasons: ReadonlyArray<TilingWorkspaceSetRepairReason>;
  /** One detail per reason, in the same order. */
  readonly details: ReadonlyArray<TilingWorkspaceSetRepairDetail>;
}

/** The helper returned by {@link createPersistedTilingWorkspaceSet}. */
export interface PersistedTilingWorkspaceSet {
  /**
   * Read, check the version, parse and repair the saved set. Never throws and
   * never writes: a repaired set is saved by the next `commit`, so a visit
   * that only looks changes nothing in storage.
   */
  load(): PersistedTilingWorkspaceSetLoad;
  /**
   * Save `set` as given (no repair: the set operations keep a set sound). A
   * set equal to `defaults` removes the key instead. A failed write leaves
   * storage as it was and calls `onError`.
   */
  commit(set: TilingWorkspaceSet): void;
  /** Remove the saved set and return `defaults`. */
  clear(): TilingWorkspaceSet;
}

interface StoredEnvelope {
  readonly version: number;
  readonly set: TilingWorkspaceSet;
}

/**
 * Save and load a workspace set: the set sibling of `createPersistedTilingLayout`.
 * The storage key, version, seed and tiles stay the host's; parsing and repair
 * are the library's. Stores `JSON.stringify({ version, set })`.
 *
 * Several tabs of one app share the key and are not synchronised: the last
 * `commit` wins.
 *
 * @example
 * ```ts
 * const saved = createPersistedTilingWorkspaceSet({
 *   storageKey: "my-app.workspaces",
 *   version: 1,
 *   defaults: SEED,
 *   expectedTileIds: tiles.map((tile) => tile.id),
 *   orphanTiles: "ignore",
 * });
 * // Client-only: load on the first render. Server-rendered: load in an effect.
 * const [set, setSet] = useState(() => saved.load().set);
 * const controller = useTilingWorkspaceSetController({
 *   value: set,
 *   onCommit: (next) => { setSet(next); saved.commit(next); },
 *   nextWorkspaceName: (existing) => `Workspace ${existing.length + 1}`,
 *   defaults: SEED,
 * });
 * ```
 *
 * @param options - {@link CreatePersistedTilingWorkspaceSetOptions}
 */
export function createPersistedTilingWorkspaceSet(
  options: CreatePersistedTilingWorkspaceSetOptions,
): PersistedTilingWorkspaceSet {
  const { storageKey, version, defaults, geometry, onError } = options;
  // Looked up on every call; one memory store per helper when there is no DOM.
  let memory: TilingLayoutStorage | undefined;
  const storage = (): TilingLayoutStorage => {
    if (options.storage != null) {
      return options.storage;
    }
    memory = memory ?? createMemoryStorage();
    return resolveDefaultStorage(memory);
  };

  const fallback = (status: PersistedTilingWorkspaceSetStatus): PersistedTilingWorkspaceSetLoad => ({
    set: defaults,
    status,
    reasons: [],
    details: [],
  });

  function load(): PersistedTilingWorkspaceSetLoad {
    let raw: string | null;
    try {
      raw = storage().getItem(storageKey);
    } catch {
      return fallback("absent");
    }
    if (raw === null) {
      return fallback("absent");
    }
    try {
      const envelope: unknown = JSON.parse(raw);
      if (typeof envelope !== "object" || envelope === null || Array.isArray(envelope)) {
        return fallback("unreadable");
      }
      const stored = envelope as { readonly version?: unknown; readonly set?: unknown };
      if (typeof stored.version !== "number") {
        return fallback("unreadable");
      }
      if (stored.version !== version) {
        return fallback("outdated");
      }
      const parsed: TilingWorkspaceSet | null = parseWorkspaceSet(stored.set);
      if (parsed === null) {
        return fallback("unreadable");
      }
      let fit: TilingWorkspaceSetGeometry | undefined;
      if (geometry != null) {
        const size: TilingLayoutContainerSize = (geometry.resolveContainerSize ?? resolveDefaultContainerSize)();
        fit = { config: geometry.config, ...size };
      }
      const repaired: TilingWorkspaceSetRepairResult = repairWorkspaceSet(parsed, {
        expectedTileIds: options.expectedTileIds,
        orphanTiles: options.orphanTiles,
        orphanWorkspaceId: options.orphanWorkspaceId,
        orphanPlacement: options.orphanPlacement,
        mintLeafId: options.mintLeafId,
        geometry: fit,
      });
      if (repaired.reasons.length === 0) {
        return { set: parsed, status: "sound", reasons: [], details: [] };
      }
      return { set: repaired.set, status: "repaired", reasons: repaired.reasons, details: repaired.details };
    } catch {
      return fallback("unreadable");
    }
  }

  function commit(set: TilingWorkspaceSet): void {
    try {
      if (workspaceSetEquals(set, defaults)) {
        storage().removeItem(storageKey);
        return;
      }
      const envelope: StoredEnvelope = { version, set };
      storage().setItem(storageKey, JSON.stringify(envelope));
    } catch (error: unknown) {
      onError?.(error, "commit");
    }
  }

  function clear(): TilingWorkspaceSet {
    try {
      storage().removeItem(storageKey);
    } catch (error: unknown) {
      onError?.(error, "clear");
    }
    return defaults;
  }

  return { load, commit, clear };
}
