/**
 * Each pane's least size: the width and height under which it does not work, read the same way by every change a
 * drag or an expand lays out (`@n-uf/placement/tiling`'s `min`). See README, "Each pane's least size".
 */
import type { MaxSize } from "@n-uf/placement/tiling";
import { TILING_DEFAULT_COLLAPSED_EXTENT_PX } from "./types";
import type {
  TilingDimension,
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingMaxBBoxPx,
  TilingMinBBoxPx,
  TilingSplitNode,
  TilingTile,
  TilingTileSizingSource,
} from "./types";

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

/** Backwards-compatible internal alias for {@link FrozenTileSizingMap}. @internal */
export type FrozenTileMinBBoxMap = FrozenTileSizingMap;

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
): tiles is ReadonlyArray<Pick<TilingTile, "id" | "minBBoxPx" | "maxBBoxPx">> {
  return Array.isArray(tiles);
}

/** Positive finite CSS px, else `undefined` (0, negative, NaN, and ±Infinity fall through). @internal */
export const positivePx = (px: number | undefined): number | undefined =>
  px != null && Number.isFinite(px) && px > 0 ? px : undefined;

const capPx = (px: number | undefined): number =>
  px != null && Number.isFinite(px) && px > 0 ? px : Number.POSITIVE_INFINITY;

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
  tile: Pick<TilingTile, "minBBoxPx" | "maxBBoxPx"> | undefined,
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
  let sourceMap: ReadonlyMap<string, Pick<TilingTile, "minBBoxPx" | "maxBBoxPx">> | undefined;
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

/** The dimension a split's axis runs along: a side-by-side split's width, a stacked split's height. */
const alongOf = (split: TilingSplitNode): TilingDimension => (split.axis === "horizontal" ? "width" : "height");

/** The splits nearest a slot along each dimension: the boundaries its floor chain reads. */
interface Boundaries {
  readonly width: TilingSplitNode | null;
  readonly height: TilingSplitNode | null;
}

/** A pane's title bar extent: the config's `collapsedExtentPx`, else the default. */
export function titleBarPx(config: Pick<TilingLayoutConfig, "collapsedExtentPx">): number {
  return positivePx(config.collapsedExtentPx) ?? TILING_DEFAULT_COLLAPSED_EXTENT_PX;
}

/** A collapsed leaf's title bar: the pin it was collapsed to, along the dimension it is collapsed on, else {@link titleBarPx}. */
function collapsedBarPx(leaf: TilingLeafNode, config: TilingLayoutConfig): number {
  const pinned: number | undefined = leaf.collapsedDimension === "width" ? leaf.sizing?.widthPx : leaf.collapsedDimension === "height" ? leaf.sizing?.heightPx : undefined;
  return positivePx(pinned) ?? titleBarPx(config);
}

/** The fold config's own floor along `dimension` while folding is on, if it sets one (`fold.minPanePx`). */
function foldFloorPx(config: TilingLayoutConfig, dimension: TilingDimension): number | undefined {
  const min = config.fold ? config.fold.minPanePx : undefined;
  return min == null ? undefined : positivePx(typeof min === "number" ? min : min[dimension]);
}

/**
 * The host's floor along `dimension` where the pane declares none, as the drawn floor reads it: the boundary split's
 * `minPaneSizePx` (0 included), then while folding is on the fold config's `minPanePx`, then the config's.
 */
function chainPx(boundary: TilingSplitNode | null, config: TilingLayoutConfig, dimension: TilingDimension): number {
  const split: number | undefined = boundary?.minPaneSizePx;
  if (split != null && Number.isFinite(split) && split >= 0) return split;
  return foldFloorPx(config, dimension) ?? Math.max(0, Number.isFinite(config.minPaneSizePx) ? config.minPaneSizePx : 0);
}

/**
 * A leaf's least size in its place: in each dimension `leaf.minBBoxPx` over `tile.minBBoxPx`, else the host's floor
 * chain. A collapsed leaf needs only its title bar, in both dimensions: the axis it is collapsed along follows its
 * place (a collapsed pane moved under a split of the other axis stays collapsed along that split), while the least
 * size is read once per pane, for every place a change may put it.
 */
function leafLeastPx(
  leaf: TilingLeafNode,
  boundaries: Boundaries,
  config: TilingLayoutConfig,
  tileMins?: FrozenTileMinBBoxMap,
): LeastPx {
  if (leaf.collapsed === true) {
    const bar: number = collapsedBarPx(leaf, config);
    return { width: bar, height: bar };
  }
  return {
    width: resolveLeafMinBBoxPx(leaf, "width", tileMins) ?? chainPx(boundaries.width, config, "width"),
    height: resolveLeafMinBBoxPx(leaf, "height", tileMins) ?? chainPx(boundaries.height, config, "height"),
  };
}

/** A tab group's least size: its members stack in one place, so in each dimension the largest of theirs. */
function groupLeastPx(
  group: TilingGroupNode,
  boundaries: Boundaries,
  config: TilingLayoutConfig,
  tileMins?: FrozenTileMinBBoxMap,
): LeastPx {
  let width = 0;
  let height = 0;
  for (const member of group.members) {
    const least: LeastPx = leafLeastPx(member, boundaries, config, tileMins);
    width = Math.max(width, least.width);
    height = Math.max(height, least.height);
  }
  return { width, height };
}

/** The tile a slot is drawn as: a leaf's, a group's active member's (else its first member's). @internal */
export function shownTileOf(slot: TilingLeafNode | TilingGroupNode): string {
  if (slot.kind === "leaf") return slot.tileId;
  return (slot.members.find((member: TilingLeafNode): boolean => member.id === slot.activeMemberId) ?? slot.members[0])?.tileId ?? "";
}

/**
 * Each pane's least size in `layout` under `config`, keyed as the drag keys panes (the tile a slot is drawn as), for
 * `@n-uf/placement/tiling`'s `min`:
 * - per dimension, `leaf.minBBoxPx` over live `tile.minBBoxPx`; where neither declares a positive value in a
 *   dimension, the floor the host already gives, by the chain: the nearest split along that dimension's
 *   `minPaneSizePx`, then while folding is on the fold config's `minPanePx`, then the config's `minPaneSizePx`
 *   (the order the drawn fold floor reads);
 * - a collapsed pane: its title bar (the extent it was collapsed to, else `collapsedExtentPx`);
 * - a tab group: the largest of its members' in each dimension, under the tile it is drawn as; each other member
 *   under its own tile, as a pane of its own once torn off.
 *
 * Under `resizeFloor: "chrome"` too: that mode says how far a person's own resize may take a pane, not what a change
 * may. A split of panes needs the sum of its panes' along it, and the largest across: placement adds those up from
 * the panes. Read once per layout; a pane not in it is owed nothing.
 */
export function paneLeastSize(
  layout: TilingLayoutNode | null,
  config: TilingLayoutConfig,
  tiles?: TilingTileSizingSource,
): (pane: string) => LeastPx {
  const least = new Map<string, LeastPx>();
  const tileMins: FrozenTileSizingMap | undefined = tileSizingEntryForLayout(layout, tiles).map;
  const visit = (node: TilingLayoutNode, boundaries: Boundaries): void => {
    if (node.kind === "split") {
      const inner: Boundaries = { ...boundaries, [alongOf(node)]: node };
      visit(node.first, inner);
      visit(node.second, inner);
      return;
    }
    if (node.kind === "group") {
      // A member torn off is a pane of its own; the tile the group is drawn as stands for the whole group.
      for (const member of node.members) least.set(member.tileId, leafLeastPx(member, boundaries, config, tileMins));
      least.set(shownTileOf(node), groupLeastPx(node, boundaries, config, tileMins));
      return;
    }
    least.set(node.tileId, leafLeastPx(node, boundaries, config, tileMins));
  };
  if (layout != null) visit(layout, { width: null, height: null });
  return (pane: string): LeastPx => least.get(pane) ?? { width: 0, height: 0 };
}

function leafMaxPx(
  leaf: TilingLeafNode,
  tileSizing: FrozenTileSizingMap,
): MaxPx | undefined {
  const maxBBox: TilingMaxBBoxPx | undefined = tileSizing.get(leaf.tileId)?.maxBBoxPx;
  if (maxBBox == null) return undefined;
  const width: number | undefined = positivePx(maxBBox.widthPx);
  const height: number | undefined = positivePx(maxBBox.heightPx);
  if (width == null && height == null) return undefined;
  return {
    ...(width != null ? { width } : {}),
    ...(height != null ? { height } : {}),
  };
}

/**
 * A tab group's maximum cap: `Math.max` per dimension across all members
 * (uncapped = `Infinity`), so if any member is uncapped in a dimension the
 * group is uncapped there, and switching tabs never jumps the layout.
 */
function groupMaxPx(
  group: TilingGroupNode,
  tileSizing: FrozenTileSizingMap,
): MaxPx | undefined {
  if (group.members.length === 0) return undefined;
  let width = 0;
  let height = 0;
  for (const member of group.members) {
    const maxBBox: TilingMaxBBoxPx | undefined = tileSizing.get(member.tileId)?.maxBBoxPx;
    width = Math.max(width, capPx(maxBBox?.widthPx));
    height = Math.max(height, capPx(maxBBox?.heightPx));
  }
  const resolvedWidth: number | undefined = Number.isFinite(width) && width > 0 ? width : undefined;
  const resolvedHeight: number | undefined = Number.isFinite(height) && height > 0 ? height : undefined;
  if (resolvedWidth == null && resolvedHeight == null) return undefined;
  return {
    ...(resolvedWidth != null ? { width: resolvedWidth } : {}),
    ...(resolvedHeight != null ? { height: resolvedHeight } : {}),
  };
}

/**
 * Each pane's live maximum cap in `layout`, keyed by tile id (parallel to
 * {@link paneLeastSize}), for `@n-uf/placement/tiling`'s `max`:
 * - returns `undefined` when no leaf in `layout` has a positive finite
 *   `tile.maxBBoxPx` (zero overhead when uncapped);
 * - a loose leaf uses its own positive finite `maxBBoxPx` components;
 * - a tab group registers each member under its own `member.tileId` (for torn
 *   tabs) and registers `shownTileOf(group)` as `Math.max` per dimension across
 *   all members (uncapped = `Infinity`), so switching tabs never jumps layout.
 * @internal
 */
export function paneMaxSize(
  layout: TilingLayoutNode | null,
  tiles?: TilingTileSizingSource,
): MaxSize<string> | undefined {
  const entry: TileSizingEntry = tileSizingEntryForLayout(layout, tiles);
  if (layout == null || !entry.hasCaps || entry.map == null) return undefined;
  const tileSizing: FrozenTileSizingMap = entry.map;
  const caps = new Map<string, MaxPx>();
  const visit = (node: TilingLayoutNode): void => {
    if (node.kind === "split") {
      visit(node.first);
      visit(node.second);
      return;
    }
    if (node.kind === "group") {
      // A member torn off is a pane of its own; the tile the group is drawn as stands for the whole group.
      for (const member of node.members) {
        const memberMax: MaxPx | undefined = leafMaxPx(member, tileSizing);
        if (memberMax != null) caps.set(member.tileId, memberMax);
      }
      const shown: string = shownTileOf(node);
      const groupMax: MaxPx | undefined = groupMaxPx(node, tileSizing);
      if (groupMax != null) caps.set(shown, groupMax);
      else caps.delete(shown);
      return;
    }
    const leafMax: MaxPx | undefined = leafMaxPx(node, tileSizing);
    if (leafMax != null) caps.set(node.tileId, leafMax);
  };
  visit(layout);
  if (caps.size === 0) return undefined;
  return (pane: string): MaxPx | undefined => caps.get(pane);
}
