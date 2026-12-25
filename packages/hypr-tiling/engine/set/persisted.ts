import { createMemoryStorage, resolveDefaultStorage } from "../persisted-shared";
import type { SpaceRegistry } from "../spaces/driver";
import type { TilingAnyWorkspace, TilingWorkspaceSet } from "../spaces/workspace";
import type { TilingLayoutStorage } from "../types";
import { openSpace, type OpenSpace } from "./access";
import type { SpaceSetRepair, SpaceSetRepairDetail } from "./repair";
import { readSpaceSet, writeSpaceSet } from "./storage";

/** Options of {@link createPersistedSpaceSet}. */
export interface PersistedSpaceSetOptions {
  readonly spaces: SpaceRegistry;
  readonly storageKey: string;
  /** The host's version of what it stores. A set saved with another loads as `"outdated"`. */
  readonly version: number;
  /** What `load` gives when nothing usable is saved, and what `commit` treats as nothing to save. */
  readonly defaults: TilingWorkspaceSet<TilingAnyWorkspace>;
  /** Default: `window.localStorage`, or memory without a DOM. */
  readonly storage?: TilingLayoutStorage;
  /** A write or a remove threw: storage still holds what it held. */
  readonly onError?: (error: unknown, operation: "commit" | "clear") => void;
}

/** What {@link PersistedSpaceSet.load} found. */
export interface PersistedSpaceSetLoad {
  /** The saved set, repaired when needed, or `defaults` by reference. */
  readonly set: TilingWorkspaceSet<TilingAnyWorkspace>;
  /** As `PersistedTilingWorkspaceSetStatus`. */
  readonly status: "absent" | "unreadable" | "outdated" | "sound" | "repaired";
  /** One per fix; empty unless `"repaired"`. */
  readonly details: ReadonlyArray<SpaceSetRepairDetail>;
}

export interface PersistedSpaceSet {
  /** Never throws and never writes: a repaired set is saved by the next `commit`, so an older build that only looks changes nothing. */
  load(): PersistedSpaceSetLoad;
  /** Save `set`, or remove the key for a set equal to `defaults`. */
  commit(set: TilingWorkspaceSet<TilingAnyWorkspace>): void;
  /** Remove the saved set. */
  clear(): TilingWorkspaceSet<TilingAnyWorkspace>;
}

/** Whether two sets show the same: tab order, names, active workspace, and each model as its own driver compares it. */
export function sameSpaceSet(
  spaces: SpaceRegistry,
  a: TilingWorkspaceSet<TilingAnyWorkspace>,
  b: TilingWorkspaceSet<TilingAnyWorkspace>,
): boolean {
  return (
    a.activeId === b.activeId &&
    a.workspaces.length === b.workspaces.length &&
    a.workspaces.every((left: TilingAnyWorkspace, index: number): boolean => {
      const right: TilingAnyWorkspace = b.workspaces[index];
      const [mine, theirs]: ReadonlyArray<OpenSpace | null> = [openSpace(spaces, left), openSpace(spaces, right)];
      if (left.id !== right.id || left.name !== right.name || "space" in left !== "space" in right || mine == null || mine.driver !== theirs?.driver) {
        return false;
      }
      return mine.model == null || theirs.model == null ? mine.model === theirs.model : mine.driver.same(mine.model, theirs.model);
    })
  );
}

/** Save and load a set of any kinds: the sibling of `createPersistedTilingWorkspaceSet` for a host with a registry. */
export function createPersistedSpaceSet(options: PersistedSpaceSetOptions): PersistedSpaceSet {
  const { spaces, storageKey, version, defaults, onError } = options;
  const memory: TilingLayoutStorage = createMemoryStorage();
  const storage = (): TilingLayoutStorage => options.storage ?? resolveDefaultStorage(memory);
  const given = (status: PersistedSpaceSetLoad["status"]): PersistedSpaceSetLoad => ({ set: defaults, status, details: [] });
  const attempt = (operation: "commit" | "clear", run: () => void): void => {
    try {
      run();
    } catch (error: unknown) {
      onError?.(error, operation);
    }
  };

  /** The saved text; `null` when there is none, or storage is blocked. */
  const saved = (): string | null => {
    try {
      return storage().getItem(storageKey);
    } catch {
      return null;
    }
  };

  return {
    load(): PersistedSpaceSetLoad {
      const text: string | null = saved();
      if (text == null) {
        return given("absent");
      }
      let stored: { readonly version?: unknown; readonly set?: unknown } | null;
      try {
        stored = JSON.parse(text) as typeof stored;
      } catch {
        return given("unreadable");
      }
      if (typeof stored?.version !== "number") {
        return given("unreadable");
      }
      if (stored.version !== version) {
        return given("outdated");
      }
      const read: SpaceSetRepair | null = readSpaceSet(spaces, stored.set);
      return read == null ? given("unreadable") : { ...read, status: read.details.length > 0 ? "repaired" : "sound" };
    },
    commit(set: TilingWorkspaceSet<TilingAnyWorkspace>): void {
      attempt("commit", (): void => {
        if (sameSpaceSet(spaces, set, defaults)) {
          storage().removeItem(storageKey);
        } else {
          storage().setItem(storageKey, JSON.stringify({ version, set: writeSpaceSet(spaces, set) }));
        }
      });
    },
    clear(): TilingWorkspaceSet<TilingAnyWorkspace> {
      attempt("clear", (): void => storage().removeItem(storageKey));
      return defaults;
    },
  };
}
