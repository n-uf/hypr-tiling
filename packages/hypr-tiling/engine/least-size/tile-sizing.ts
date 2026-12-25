import type {
  TilingDimension,
  TilingLayoutNode,
  TilingLeafNode,
  TilingMaxBBoxPx,
  TilingMinBBoxPx,
  TilingTileSizingSource,
  TilingTileSpec,
} from "../types";

/** A width and a height, px. @internal */
export interface LeastPx {
  readonly width: number;
  readonly height: number;
}

/** Optional maximum width and/or height cap, px. @internal */
export interface MaxPx {
  readonly width?: number;
  readonly height?: number;
}

/**
 * Normalized, immutable per-tile live sizing snapshot (positive finite
 * `minBBoxPx` and/or `maxBBoxPx`).
 * @internal
 */
export interface FrozenTileSizing {
  readonly minBBoxPx?: TilingMinBBoxPx;
  readonly maxBBoxPx?: TilingMaxBBoxPx;
}

/**
 * Normalized, immutable snapshot of positive live per-tile `minBBoxPx` and
 * `maxBBoxPx` constraints, directly assignable to {@link TilingTileSizingSource}.
 * @internal
 */
export type FrozenTileSizingMap = ReadonlyMap<string, FrozenTileSizing>;

/**
 * Canonical value fingerprint paired with the active-layout normalized live
 * tile sizing map (`key === ""`, `map === undefined`, `hasCaps === false` on
 * the empty fast path).
 * @internal
 */
export interface TileSizingEntry {
  readonly key: string;
  readonly map: FrozenTileSizingMap | undefined;
  readonly hasCaps: boolean;
}

/** Backwards-compatible internal alias for {@link TileSizingEntry}. @internal */
export type TileMinEntry = TileSizingEntry;

const EMPTY_TILE_SIZING: TileSizingEntry = { key: "", map: undefined, hasCaps: false };

function isTileSizingArray(
  tiles: TilingTileSizingSource,
): tiles is ReadonlyArray<Pick<TilingTileSpec, "id" | "minBBoxPx" | "maxBBoxPx">> {
  return Array.isArray(tiles);
}

/** Positive finite CSS px, else `undefined` (0, negative, NaN, and ±Infinity fall through). @internal */
export const positivePx = (px: number | undefined): number | undefined =>
  px != null && Number.isFinite(px) && px > 0 ? px : undefined;

function normalizedPositiveMinBBox(minBBox: TilingMinBBoxPx | undefined): TilingMinBBoxPx | undefined {
  if (minBBox == null) return undefined;
  const widthPx: number | undefined = positivePx(minBBox.widthPx);
  const heightPx: number | undefined = positivePx(minBBox.heightPx);
  if (widthPx == null && heightPx == null) return undefined;
  return {
    ...(widthPx != null ? { widthPx } : {}),
    ...(heightPx != null ? { heightPx } : {}),
  };
}

function normalizedPositiveMaxBBox(maxBBox: TilingMaxBBoxPx | undefined): TilingMaxBBoxPx | undefined {
  if (maxBBox == null) return undefined;
  const widthPx: number | undefined = positivePx(maxBBox.widthPx);
  const heightPx: number | undefined = positivePx(maxBBox.heightPx);
  if (widthPx == null && heightPx == null) return undefined;
  return {
    ...(widthPx != null ? { widthPx } : {}),
    ...(heightPx != null ? { heightPx } : {}),
  };
}

function normalizedTileSizing(
  tile: Pick<TilingTileSpec, "minBBoxPx" | "maxBBoxPx"> | undefined,
): FrozenTileSizing | undefined {
  if (tile == null) return undefined;
  const minBBoxPx: TilingMinBBoxPx | undefined = normalizedPositiveMinBBox(tile.minBBoxPx);
  const maxBBoxPx: TilingMaxBBoxPx | undefined = normalizedPositiveMaxBBox(tile.maxBBoxPx);
  if (minBBoxPx == null && maxBBoxPx == null) return undefined;
  return {
    ...(minBBoxPx != null ? { minBBoxPx } : {}),
    ...(maxBBoxPx != null ? { maxBBoxPx } : {}),
  };
}

function serializeTileSizingMap(map: FrozenTileSizingMap): string {
  const ids: string[] = [...map.keys()].sort();
  return ids
    .map((id: string): string => {
      const entry: FrozenTileSizing = map.get(id)!;
      const minBBox: TilingMinBBoxPx | undefined = entry.minBBoxPx;
      const maxBBox: TilingMaxBBoxPx | undefined = entry.maxBBoxPx;
      return `${id}\u001f${minBBox?.widthPx ?? ""}\u001f${minBBox?.heightPx ?? ""}\u001f${maxBBox?.widthPx ?? ""}\u001f${maxBBox?.heightPx ?? ""}`;
    })
    .join("\u001e");
}

function rawPositiveMapFromSource(
  tiles: TilingTileSizingSource | undefined,
): { readonly map: Map<string, FrozenTileSizing>; readonly hasCaps: boolean } | undefined {
  if (tiles == null) return undefined;
  let out: Map<string, FrozenTileSizing> | undefined;
  let hasCaps: boolean = false;
  if (isTileSizingArray(tiles)) {
    if (tiles.length === 0) return undefined;
    const seen = new Set<string>();
    for (const tile of tiles) {
      if (seen.has(tile.id)) continue;
      seen.add(tile.id);
      const normalized: FrozenTileSizing | undefined = normalizedTileSizing(tile);
      if (normalized == null) continue;
      out ??= new Map();
      out.set(tile.id, normalized);
      if (normalized.maxBBoxPx != null) hasCaps = true;
    }
    return out == null ? undefined : { map: out, hasCaps };
  }
  const map = tiles;
  if (map.size === 0) return undefined;
  for (const [id, tile] of map) {
    const normalized: FrozenTileSizing | undefined = normalizedTileSizing(tile);
    if (normalized == null) continue;
    out ??= new Map();
    out.set(id, normalized);
    if (normalized.maxBBoxPx != null) hasCaps = true;
  }
  return out == null ? undefined : { map: out, hasCaps };
}

/**
 * Walk the leaves of `layout` (including all hidden group members) and build
 * both the canonical value signature (`key`, `""` when no leaf has a positive
 * live `minBBoxPx` or `maxBBoxPx`) and an immutable normalized lookup map
 * scoped to those active-layout leaves.
 * @internal
 */
export function tileSizingEntryForLayout(
  layout: TilingLayoutNode | null,
  tiles: TilingTileSizingSource | undefined,
): TileSizingEntry {
  if (layout == null || tiles == null) return EMPTY_TILE_SIZING;
  let arrayMap: Map<string, FrozenTileSizing> | undefined;
  let sourceMap: ReadonlyMap<string, Pick<TilingTileSpec, "minBBoxPx" | "maxBBoxPx">> | undefined;
  if (isTileSizingArray(tiles)) {
    const raw = rawPositiveMapFromSource(tiles);
    if (raw == null) return EMPTY_TILE_SIZING;
    arrayMap = raw.map;
  } else {
    sourceMap = tiles;
    if (sourceMap.size === 0) return EMPTY_TILE_SIZING;
  }

  let active: Map<string, FrozenTileSizing> | undefined;
  let hasCaps: boolean = false;
  const recordLeaf = (tileId: string): void => {
    if (active?.has(tileId)) return;
    if (arrayMap != null) {
      const entry: FrozenTileSizing | undefined = arrayMap.get(tileId);
      if (entry != null) {
        active ??= new Map();
        active.set(tileId, entry);
        if (entry.maxBBoxPx != null) hasCaps = true;
      }
      return;
    }
    const normalized: FrozenTileSizing | undefined = normalizedTileSizing(sourceMap?.get(tileId));
    if (normalized != null) {
      active ??= new Map();
      active.set(tileId, normalized);
      if (normalized.maxBBoxPx != null) hasCaps = true;
    }
  };

  const walk = (node: TilingLayoutNode): void => {
    if (node.kind === "leaf") {
      recordLeaf(node.tileId);
      return;
    }
    if (node.kind === "group") {
      for (const member of node.members) recordLeaf(member.tileId);
      return;
    }
    walk(node.first);
    walk(node.second);
  };
  walk(layout);

  if (active == null || active.size === 0) return EMPTY_TILE_SIZING;
  return { key: serializeTileSizingMap(active), map: active, hasCaps };
}

/**
 * Normalize all positive sizing entries from `tiles` (when no layout tree is
 * available to scope them). Returns the empty fast path when no tile declares
 * a positive `minBBoxPx` or `maxBBoxPx`.
 * @internal
 */
export function tileSizingEntryForSource(tiles: TilingTileSizingSource | undefined): TileSizingEntry {
  const raw = rawPositiveMapFromSource(tiles);
  if (raw == null || raw.map.size === 0) return EMPTY_TILE_SIZING;
  return { key: serializeTileSizingMap(raw.map), map: raw.map, hasCaps: raw.hasCaps };
}

/**
 * Canonical active-layout fingerprint for live per-tile `minBBoxPx` and
 * `maxBBoxPx` values. Walks `layout`'s leaves (including hidden group members),
 * returns `""` on the empty fast path, and ignores unrelated tile fields,
 * fresh equal `tiles` containers, non-positive/non-finite flips, and
 * inactive-workspace tiles.
 * @internal
 */
export function tileSizingKeyForLayout(
  layout: TilingLayoutNode | null,
  tiles: TilingTileSizingSource | undefined,
): string {
  return tileSizingEntryForLayout(layout, tiles).key;
}

/** Backwards-compatible internal alias for {@link tileSizingEntryForLayout}. @internal */
export const tileMinEntryForLayout = tileSizingEntryForLayout;

/** Backwards-compatible internal alias for {@link tileSizingEntryForSource}. @internal */
export const tileMinEntryForSource = tileSizingEntryForSource;

/** Backwards-compatible internal alias for {@link tileSizingKeyForLayout}. @internal */
export const tileMinKeyForLayout = tileSizingKeyForLayout;

/**
 * Active-layout normalized tile map with `maxBBoxPx` stripped (keeping only
 * `minBBoxPx`), for cap-free ratio repair (`repairRatios`, anti-ratcheting rule).
 * Returns the original normalized map directly when no active leaf carries a cap.
 * @internal
 */
export function tileMinOnlyForLayout(
  layout: TilingLayoutNode | null,
  tiles: TilingTileSizingSource | undefined,
): FrozenTileSizingMap | undefined {
  const entry: TileSizingEntry = tileSizingEntryForLayout(layout, tiles);
  if (entry.map == null) return undefined;
  if (!entry.hasCaps) return entry.map;
  let out: Map<string, FrozenTileSizing> | undefined;
  for (const [id, sizing] of entry.map) {
    if (sizing.minBBoxPx == null) continue;
    out ??= new Map();
    out.set(id, { minBBoxPx: sizing.minBBoxPx });
  }
  return out;
}

/**
 * Resolve one leaf's own `minBBoxPx` along `dimension` with per-dimension
 * precedence `positivePx(leaf.minBBoxPx) > positivePx(tile.minBBoxPx)`.
 * Non-positive and non-finite values fall through independently per dimension.
 * @internal
 */
export function resolveLeafMinBBoxPx(
  leaf: TilingLeafNode,
  dimension: TilingDimension,
  tiles?: TilingTileSizingSource,
): number | undefined {
  const leafPx: number | undefined = positivePx(
    dimension === "width" ? leaf.minBBoxPx?.widthPx : leaf.minBBoxPx?.heightPx,
  );
  if (leafPx != null) return leafPx;
  if (tiles == null) return undefined;
  let tileMinBBox: TilingMinBBoxPx | undefined;
  if (isTileSizingArray(tiles)) {
    const tile = tiles.find((candidate): boolean => candidate.id === leaf.tileId);
    tileMinBBox = tile?.minBBoxPx;
  } else {
    tileMinBBox = tiles.get(leaf.tileId)?.minBBoxPx;
  }
  return positivePx(dimension === "width" ? tileMinBBox?.widthPx : tileMinBBox?.heightPx);
}
