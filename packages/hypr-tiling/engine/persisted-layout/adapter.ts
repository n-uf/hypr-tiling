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
import { layoutsEquivalent } from "../layout-equivalence";
import {
  assertLayoutIntegrity,
  fitSavedLayout,
  type LayoutTileIntegrityReport,
} from "../layout-normalize";
import {
  createMemoryStorage,
  readStoredLayoutNode,
  resolveDefaultContainerSize,
  resolveDefaultStorage,
} from "../persisted-shared";
import type {
  TilingLayoutContainerSize,
  TilingLayoutNode,
  TilingLayoutStorage,
  TilingTileSizingSource,
} from "../types";
import { layoutsEqual } from "../workspace-set";
import type {
  CreatePersistedTilingLayoutOptions,
  PersistedTilingLayout,
  PersistedTilingLayoutLoad,
  PersistedTilingLayoutStatus,
  TilingLayoutHealMode,
} from "./types";

/** The browser's `window`, as far as it is read here: the engine compiles without the DOM library. */
declare const window: { readonly innerWidth: number; readonly innerHeight: number } | undefined;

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
