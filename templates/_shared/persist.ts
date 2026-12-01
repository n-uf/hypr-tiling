import {
  repairWorkspaceSet,
  workspaceSetEquals,
  workspaceSetIssues,
  type TilingLayoutStorage,
  type TilingWorkspaceSet,
} from "@n-uf/hypr-tiling";

/**
 * Saves a workspace set (every workspace's layout and the active one) to
 * `localStorage`, and loads it back healed.
 *
 * `createPersistedTilingLayout` from hypr-tiling does the same for a single
 * layout tree. A set has several trees, so this wires the same idea with the
 * set functions the library exports: `workspaceSetIssues` to check what was
 * stored and `repairWorkspaceSet` to heal it. The storage key, the tile ids you
 * expect and the default set stay yours.
 */
export interface PersistedWorkspaceSet {
  /** The saved set, repaired if a tile was added or removed since; else the defaults. */
  load(): TilingWorkspaceSet;
  save(set: TilingWorkspaceSet): void;
  /** Forgets the saved set. */
  clear(): void;
}

export interface PersistedWorkspaceSetOptions {
  readonly storageKey: string;
  readonly defaults: TilingWorkspaceSet;
  /** Every tile id the app has. A saved set that seats others is repaired. */
  readonly expectedTileIds: ReadonlyArray<string>;
  /** Defaults to `window.localStorage`. */
  readonly storage?: TilingLayoutStorage;
}

/** Bump when the saved shape changes, so an old save is dropped, not misread. */
const FORMAT_VERSION = 1;

function browserStorage(): TilingLayoutStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isSetShape(value: unknown): value is TilingWorkspaceSet {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as { activeId?: unknown; workspaces?: unknown };
  return typeof candidate.activeId === "string" && Array.isArray(candidate.workspaces);
}

export function createPersistedWorkspaceSet(options: PersistedWorkspaceSetOptions): PersistedWorkspaceSet {
  const { storageKey, defaults, expectedTileIds } = options;
  const integrity = { expectedTileIds };

  const storage = (): TilingLayoutStorage | null => options.storage ?? browserStorage();

  return {
    load(): TilingWorkspaceSet {
      try {
        const raw = storage()?.getItem(storageKey);
        if (!raw) return defaults;
        const parsed: unknown = JSON.parse(raw);
        const saved = (parsed as { version?: unknown; set?: unknown } | null)?.set;
        if ((parsed as { version?: unknown } | null)?.version !== FORMAT_VERSION || !isSetShape(saved)) return defaults;
        if (workspaceSetIssues(saved, integrity).length === 0) return saved;
        const { set: repaired } = repairWorkspaceSet(saved, integrity);
        return workspaceSetIssues(repaired, integrity).length === 0 ? repaired : defaults;
      } catch {
        return defaults;
      }
    },

    save(set: TilingWorkspaceSet): void {
      try {
        if (workspaceSetEquals(set, defaults)) {
          storage()?.removeItem(storageKey);
          return;
        }
        storage()?.setItem(storageKey, JSON.stringify({ version: FORMAT_VERSION, set }));
      } catch {
        // Storage is full or blocked: the layout lasts until the page closes.
      }
    },

    clear(): void {
      try {
        storage()?.removeItem(storageKey);
      } catch {
        // Nothing to forget.
      }
    },
  };
}
