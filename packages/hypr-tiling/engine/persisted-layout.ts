import { layoutsEquivalent } from "./layout-equivalence";
import {
  assertLayoutIntegrity,
  fitSavedLayout,
  type LayoutTileIntegrityReport,
} from "./layout-normalize";
import {
  createMemoryStorage,
  readStoredLayoutNode,
  resolveDefaultContainerSize,
  resolveDefaultStorage,
} from "./persisted-shared";
import type {
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingTileSizingSource,
} from "./types";
import { layoutsEqual } from "./workspace-set";

/**
 * Thin persistence adapter around the engine's first-class integrity APIs.
 *
 * This helper OWNS one thing only: reading/writing the serialized
 * {@link TilingLayoutNode} tree (splits, ratios, tileId leaves) to a
 * key/value store. It does NOT own repair — layout self-healing is an engine
 * trait, and this adapter delegates every heal to the existing
 * `assertLayoutIntegrity` / `repairLayout` exports (the same ones a
 * host calls at a renderer commit gate). Persistence is optional glue; the
 * integrity APIs remain first-class and usable with or without it (a cold load
 * outside the renderer lifecycle is exactly why a host passes `expectedTileIds`
 * here).
 *
 * Only the layout tree is persisted — never tile React content, theme, or
 * interaction config; those stay owned by the host.
 */

/**
 * Minimal synchronous key/value store, structurally compatible with the Web
 * `Storage` API (`window.localStorage` / `sessionStorage`). Supply a custom
 * implementation for tests, SSR, or a non-`localStorage` backend.
 */
export interface TilingLayoutStorage {
  /** Read the serialized layout tree stored under `key`, or `null` if absent. */
  getItem(key: string): string | null;
  /** Write the serialized layout tree `value` under `key`. */
  setItem(key: string, value: string): void;
  /** Remove any serialized layout tree stored under `key`. */
  removeItem(key: string): void;
}

/** Container geometry for the integrity/repair pass performed on load/commit. */
export interface TilingLayoutContainerSize {
  /** Root container width in CSS pixels. */
  containerWidthPx: number;
  /** Root container height in CSS pixels. */
  containerHeightPx: number;
}

/**
 * How {@link createPersistedTilingLayout} heals a tree on `load`,
 * `loadWithStatus`, and `commit`:
 * - `"structure+size"` (default): validates tiles and tree structure, then
 *   fits split ratios to the container size when a non-degenerate container is
 *   available (kept only when sound at that size).
 * - `"structure"`: validates tiles and tree structure only; never queries
 *   `resolveContainerSize` for healing and leaves stored split ratios untouched.
 */
export type TilingLayoutHealMode = "structure" | "structure+size";

/**
 * What {@link PersistedTilingLayout.loadWithStatus} found in storage:
 * - `"absent"`: nothing stored under `storageKey` (or reading storage threw);
 *   returned the resolved `fallbackLayout`.
 * - `"unreadable"`: stored value is not valid JSON or not a well-formed layout
 *   tree; returned the resolved `fallbackLayout`.
 * - `"incompatible"`: stored tree failed hard tile integrity (missing,
 *   duplicate, unknown, or empty tile ids); returned the resolved
 *   `fallbackLayout`.
 * - `"sound"`: stored tree passed validation and needed no repair.
 * - `"repaired"`: stored tree passed tile integrity and was repaired
 *   (structure and/or split ratios).
 */
export type PersistedTilingLayoutStatus =
  | "absent"
  | "unreadable"
  | "incompatible"
  | "sound"
  | "repaired";

/** Result of {@link PersistedTilingLayout.loadWithStatus}. */
export interface PersistedTilingLayoutLoad {
  /**
   * The layout tree to render: the saved one (repaired when needed), or the
   * resolved `fallbackLayout` for `"absent"`, `"unreadable"`, and
   * `"incompatible"`.
   */
  readonly layout: TilingLayoutNode;
  /**
   * `true` when `layout` came from a usable saved entry (`"sound"` or
   * `"repaired"`); `false` when the fallback was used. Always agrees with
   * {@link PersistedTilingLayout.has}.
   */
  readonly saved: boolean;
  /** What was found in storage. */
  readonly status: PersistedTilingLayoutStatus;
}

/**
 * Persistence operation reported to
 * {@link CreatePersistedTilingLayoutOptions.onError} when a storage read,
 * write, or remove throws.
 */
export type PersistedTilingLayoutErrorOperation = "load" | "commit" | "clear" | "reset";

/**
 * Options for omitting storage writes when {@link PersistedTilingLayout.commit}
 * matches the resolved `fallbackLayout`. Uses the adapter's top-level
 * {@link CreatePersistedTilingLayoutOptions.tiles} when comparing drawn rects.
 */
export interface PersistedTilingLayoutOmitDefaultOptions {
  /**
   * Maximum allowed difference in CSS px per edge and static pin when
   * comparing with {@link layoutsEquivalent}. Values `<= 0` require exact
   * match. Default: `2`.
   */
  readonly tolerancePx?: number;
}

/** Options for {@link createPersistedTilingLayout}. */
export interface CreatePersistedTilingLayoutOptions {
  /** Storage key the serialized layout tree is read from / written to. */
  storageKey: string;
  /**
   * Host tile ids that must appear exactly once across the persisted tree.
   * Forwarded verbatim to `assertLayoutIntegrity` / `repairLayout`;
   * a persisted tree that is missing/duplicating/adding tiles falls back to
   * {@link CreatePersistedTilingLayoutOptions.fallbackLayout}.
   */
  expectedTileIds: ReadonlyArray<string>;
  /**
   * Host-authored default tree, or a getter returning the current default.
   * Evaluated lazily only when the default is needed (`"absent"`,
   * `"unreadable"`, `"incompatible"`, `clear()`, `reset()`, or `commit()`
   * fallback / `omitDefault` comparison); never called by `has()` or on
   * `"sound"` / `"repaired"` loads. Stays app-owned; the adapter never invents
   * a layout.
   */
  fallbackLayout: TilingLayoutNode | (() => TilingLayoutNode);
  /** Gap / min-pane / handle geometry, forwarded to repair and equivalence. */
  config: TilingLayoutConfig;
  /**
   * Key/value store to persist into. Defaults to `window.localStorage`, looked
   * up lazily on every call (so an adapter created during server rendering uses
   * `localStorage` once a DOM exists), falling back to one per-adapter
   * in-memory store when no DOM is present.
   */
  storage?: TilingLayoutStorage;
  /**
   * Resolves the current container geometry for `"structure+size"` healing (and
   * for drawn-rect comparison when `omitDefault` is enabled). Never called for
   * healing under `heal: "structure"`. When supplied and returning degenerate
   * (`<= 1` or non-finite) dimensions, degrades cleanly to structure-only
   * healing and never fabricates `1280×800`. When omitted under
   * `heal: "structure+size"`, healing reads `window.innerWidth` / `innerHeight`
   * (falling back to `1280×800` without a DOM or for a degenerate window).
   */
  resolveContainerSize?: () => TilingLayoutContainerSize;
  /**
   * How `load`, `loadWithStatus`, and `commit` heal a tree.
   * Default: `"structure+size"`.
   */
  heal?: TilingLayoutHealMode;
  /**
   * Optional live per-tile minimum/maximum bounding boxes (static or getter
   * evaluated per call), forwarded to `"structure+size"` healing and to
   * `omitDefault` equivalence checks.
   */
  tiles?: TilingTileSizingSource | (() => TilingTileSizingSource);
  /**
   * When enabled, `commit(layout)` removes `storageKey` (writing nothing) and
   * returns the healed tree whenever it is equivalent to the resolved
   * `fallbackLayout` via {@link layoutsEquivalent}. On hard integrity failure
   * under `omitDefault`, `commit()` removes `storageKey` and returns the
   * resolved fallback. Default: `false` (always writes on `commit`).
   */
  omitDefault?: boolean | PersistedTilingLayoutOmitDefaultOptions;
  /**
   * Called when a storage read, write, or remove throws (storage full,
   * blocked, private mode). `"load"` covers read throws in `load()`,
   * `loadWithStatus()`, and `has()`. Methods never throw.
   */
  onError?: (error: unknown, operation: PersistedTilingLayoutErrorOperation) => void;
}

/**
 * Persisted-layout adapter returned by {@link createPersistedTilingLayout}.
 * Every tree-returning method returns the tree the host should render.
 */
export interface PersistedTilingLayout {
  /**
   * Read + validate + heal the persisted tree without writing to storage or
   * throwing. Equivalent to `loadWithStatus().layout`.
   */
  load(): TilingLayoutNode;
  /**
   * Read + validate + heal the persisted tree and report whether a usable
   * saved entry was loaded and why. Never writes to storage and never throws.
   */
  loadWithStatus(): PersistedTilingLayoutLoad;
  /**
   * Whether storage currently holds a usable saved layout (valid JSON, valid
   * tree shape, and passing hard tile integrity against `expectedTileIds`).
   * Always agrees with `loadWithStatus().saved`. Never writes, never throws,
   * and never invokes `fallbackLayout` or `resolveContainerSize`.
   */
  has(): boolean;
  /**
   * Validate + heal `layout`, persist the healed tree, and return it. When
   * `omitDefault` is enabled and the healed tree is equivalent to the resolved
   * `fallbackLayout`, removes `storageKey` instead of writing and returns the
   * healed tree (preserving live node ids and focus). On hard integrity
   * failure, removes `storageKey` (under `omitDefault`) or writes the resolved
   * fallback (otherwise) and returns the resolved fallback. Never throws.
   */
  commit(layout: TilingLayoutNode): TilingLayoutNode;
  /**
   * Remove `storageKey` from storage (writing nothing) and return the resolved
   * `fallbackLayout`. Never throws.
   */
  clear(): TilingLayoutNode;
  /**
   * Explicitly serialize and persist the resolved `fallbackLayout`, returning
   * it. Prefer {@link PersistedTilingLayout.clear} when an uncustomized app
   * should keep following a derived default. Never throws.
   */
  reset(): TilingLayoutNode;
}

type StoredReadResult =
  | { readonly status: "absent" }
  | { readonly status: "unreadable" }
  | { readonly status: "incompatible" }
  | { readonly status: "usable"; readonly parsed: TilingLayoutNode };

function isValidContainerSize(size: TilingLayoutContainerSize): boolean {
  return (
    Number.isFinite(size.containerWidthPx) &&
    Number.isFinite(size.containerHeightPx) &&
    size.containerWidthPx > 1 &&
    size.containerHeightPx > 1
  );
}

/**
 * Build a {@link PersistedTilingLayout} — a thin persist adapter over the
 * engine's `assertLayoutIntegrity` / `repairLayout`. The storage key, expected
 * tile ids, and fallback tree stay host-owned; repair stays engine-owned.
 *
 * @example
 * ```ts
 * const persisted = createPersistedTilingLayout({
 *   storageKey: "annotate.tilingLayout",
 *   expectedTileIds: ["cases", "document", "review"],
 *   fallbackLayout: () => buildDefaultLayout(),
 *   config: TILING_CONFIG,
 *   omitDefault: true,
 * });
 * const [layout, setLayout] = useState(() => persisted.load());
 * // onLayoutChange: setLayout(persisted.commit(next));
 * ```
 *
 * @param options - {@link CreatePersistedTilingLayoutOptions}
 */
export function createPersistedTilingLayout(
  options: CreatePersistedTilingLayoutOptions,
): PersistedTilingLayout {
  const {
    storageKey,
    expectedTileIds,
    fallbackLayout,
    config,
    storage: storageOption,
    resolveContainerSize,
    heal: healOption,
    tiles: tilesOption,
    omitDefault: omitDefaultOption,
    onError,
  } = options;

  const healMode: TilingLayoutHealMode = healOption ?? "structure+size";
  const omitDefaultEnabled: boolean =
    omitDefaultOption === true || (typeof omitDefaultOption === "object" && omitDefaultOption !== null);
  const omitDefaultTolerancePx: number | undefined =
    typeof omitDefaultOption === "object" && omitDefaultOption !== null
      ? omitDefaultOption.tolerancePx
      : undefined;

  // Looked up on every call; one memory store per adapter when there is no DOM.
  let memory: TilingLayoutStorage | undefined;
  const storage = (): TilingLayoutStorage => {
    if (storageOption != null) {
      return storageOption;
    }
    memory = memory ?? createMemoryStorage();
    return resolveDefaultStorage(memory);
  };

  const readFallback = (): TilingLayoutNode =>
    typeof fallbackLayout === "function" ? fallbackLayout() : fallbackLayout;

  const readTiles = (): TilingTileSizingSource | undefined =>
    typeof tilesOption === "function" ? tilesOption() : tilesOption;

  function healNode(
    node: TilingLayoutNode,
    liveTiles: TilingTileSizingSource | undefined,
    callerSize?: TilingLayoutContainerSize,
  ): TilingLayoutNode {
    if (healMode === "structure") {
      return fitSavedLayout(
        node,
        { config, containerWidthPx: 0, containerHeightPx: 0 },
        { expectedTileIds },
      );
    }
    let containerWidthPx: number = 0;
    let containerHeightPx: number = 0;
    if (resolveContainerSize != null) {
      const size: TilingLayoutContainerSize = callerSize ?? resolveContainerSize();
      if (isValidContainerSize(size)) {
        containerWidthPx = size.containerWidthPx;
        containerHeightPx = size.containerHeightPx;
      }
    } else {
      const size: TilingLayoutContainerSize = resolveDefaultContainerSize();
      containerWidthPx = size.containerWidthPx;
      containerHeightPx = size.containerHeightPx;
    }
    return fitSavedLayout(
      node,
      {
        config,
        containerWidthPx,
        containerHeightPx,
        ...(liveTiles != null ? { tiles: liveTiles } : {}),
      },
      { expectedTileIds },
    );
  }

  function resolveOmitDefaultContainer(
    callerSize: TilingLayoutContainerSize | undefined,
  ): { readonly width: number; readonly height: number } | undefined {
    if (resolveContainerSize != null) {
      return callerSize != null && isValidContainerSize(callerSize)
        ? { width: callerSize.containerWidthPx, height: callerSize.containerHeightPx }
        : undefined;
    }
    if (healMode === "structure+size" && typeof window !== "undefined") {
      const width: number = window.innerWidth;
      const height: number = window.innerHeight;
      if (Number.isFinite(width) && Number.isFinite(height) && width > 1 && height > 1) {
        return { width, height };
      }
    }
    return undefined;
  }

  function readStored(): StoredReadResult {
    let raw: string | null;
    try {
      raw = storage().getItem(storageKey);
    } catch (error: unknown) {
      onError?.(error, "load");
      return { status: "absent" };
    }
    if (raw === null) {
      return { status: "absent" };
    }
    let decoded: unknown;
    try {
      decoded = JSON.parse(raw);
    } catch {
      return { status: "unreadable" };
    }
    const parsed: TilingLayoutNode | null = readStoredLayoutNode(decoded);
    if (parsed === null) {
      return { status: "unreadable" };
    }
    const integrity: LayoutTileIntegrityReport = assertLayoutIntegrity(parsed, {
      expectedTileIds,
    });
    if (integrity.requiresRebuild) {
      return { status: "incompatible" };
    }
    return { status: "usable", parsed };
  }

  function clear(): TilingLayoutNode {
    try {
      storage().removeItem(storageKey);
    } catch (error: unknown) {
      onError?.(error, "clear");
    }
    return readFallback();
  }

  function reset(): TilingLayoutNode {
    const fallback: TilingLayoutNode = readFallback();
    try {
      storage().setItem(storageKey, JSON.stringify(fallback));
    } catch (error: unknown) {
      onError?.(error, "reset");
    }
    return fallback;
  }

  function failCommit(): TilingLayoutNode {
    const fallback: TilingLayoutNode = readFallback();
    try {
      if (omitDefaultEnabled) {
        storage().removeItem(storageKey);
      } else {
        storage().setItem(storageKey, JSON.stringify(fallback));
      }
    } catch (error: unknown) {
      onError?.(error, "commit");
    }
    return fallback;
  }

  function commit(layout: TilingLayoutNode): TilingLayoutNode {
    if (readStoredLayoutNode(layout) === null) {
      return failCommit();
    }
    const integrity: LayoutTileIntegrityReport = assertLayoutIntegrity(layout, {
      expectedTileIds,
    });
    if (integrity.requiresRebuild) {
      return failCommit();
    }
    const liveTiles: TilingTileSizingSource | undefined =
      healMode === "structure+size" || omitDefaultEnabled ? readTiles() : undefined;
    const callerSize: TilingLayoutContainerSize | undefined =
      resolveContainerSize != null && (healMode === "structure+size" || omitDefaultEnabled)
        ? resolveContainerSize()
        : undefined;
    const healed: TilingLayoutNode = healNode(layout, liveTiles, callerSize);
    const healedIntegrity: LayoutTileIntegrityReport = assertLayoutIntegrity(
      healed,
      { expectedTileIds },
    );
    if (healedIntegrity.requiresRebuild || readStoredLayoutNode(healed) === null) {
      return failCommit();
    }
    if (omitDefaultEnabled) {
      const fallback: TilingLayoutNode = readFallback();
      const container = resolveOmitDefaultContainer(callerSize);
      const matches: boolean = layoutsEquivalent(healed, fallback, {
        ...(container != null ? { container } : {}),
        config,
        ...(omitDefaultTolerancePx !== undefined ? { tolerancePx: omitDefaultTolerancePx } : {}),
        ...(liveTiles != null ? { tiles: liveTiles } : {}),
      });
      if (matches) {
        try {
          storage().removeItem(storageKey);
        } catch (error: unknown) {
          onError?.(error, "commit");
        }
        return healed;
      }
    }
    try {
      storage().setItem(storageKey, JSON.stringify(healed));
    } catch (error: unknown) {
      onError?.(error, "commit");
    }
    return healed;
  }

  function has(): boolean {
    return readStored().status === "usable";
  }

  function loadWithStatus(): PersistedTilingLayoutLoad {
    const stored: StoredReadResult = readStored();
    if (stored.status !== "usable") {
      return {
        layout: readFallback(),
        saved: false,
        status: stored.status,
      };
    }
    const liveTiles: TilingTileSizingSource | undefined =
      healMode === "structure+size" ? readTiles() : undefined;
    const healed: TilingLayoutNode = healNode(stored.parsed, liveTiles);
    const status: PersistedTilingLayoutStatus =
      healed === stored.parsed || layoutsEqual(healed, stored.parsed)
        ? "sound"
        : "repaired";
    return {
      layout: healed,
      saved: true,
      status,
    };
  }

  function load(): TilingLayoutNode {
    return loadWithStatus().layout;
  }

  return { load, loadWithStatus, has, commit, clear, reset };
}
