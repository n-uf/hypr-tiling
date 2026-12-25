/**
 * Each pane's least size: the width and height under which it does not work, read the same way by every change a
 * drag or an expand lays out (`@n-uf/placement/tiling`'s `min`). See README, "Each pane's least size".
 */
import type { MaxSize } from "@n-uf/placement/tiling";
import { TILING_DEFAULT_COLLAPSED_EXTENT_PX } from "../types";
import type {
  TilingDimension,
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingMaxBBoxPx,
  TilingSplitNode,
  TilingTileSizingSource,
} from "../types";
import {
  positivePx,
  resolveLeafMinBBoxPx,
  tileSizingEntryForLayout,
  type FrozenTileSizingMap,
  type LeastPx,
  type MaxPx,
  type TileSizingEntry,
} from "./tile-sizing";

const capPx = (px: number | undefined): number =>
  px != null && Number.isFinite(px) && px > 0 ? px : Number.POSITIVE_INFINITY;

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
  tileMins?: FrozenTileSizingMap,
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
  tileMins?: FrozenTileSizingMap,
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
