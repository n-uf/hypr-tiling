import type {
  TilingLayoutConfig,
  TilingLayoutContainerSize,
  TilingLayoutNode,
  TilingLayoutStorage,
  TilingTileSizingSource,
} from "../types";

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
