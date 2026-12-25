import {
  layoutSplitTree,
  panesOf,
  type LeastSize,
  type MasterOptions,
  type MaxSize,
  type Split,
  type SplitFold,
  type SplitFoldGeometry,
  type SplitLayout,
  type SplitOptions,
} from "@n-uf/placement/tiling";
import type { TilingFold, TilingFoldEdge, TilingFoldPlan, TilingKeptSplit } from "./fold-types";
import {
  resolveLayoutGeometry,
  sizingSplitOptions,
  splitSidesOf,
  storedRatio,
  type TilingLayoutGeometry,
  type TilingRect,
  type TilingSplitGeometry,
} from "./leaf-geometry";
import {
  paneLeastSize,
  paneMaxSize,
  positivePx,
  resolveLeafMinBBoxPx,
  tileSizingEntryForLayout,
  tileSizingEntryForSource,
  type FrozenTileSizingMap,
  type MaxPx,
  type TileSizingEntry,
} from "./least-size";
import { pinnedFloorPx, resolveAlongAxisFloor, splitBoundaryGutterPx } from "./pane-sizing";
import {
  TILING_DEFAULT_FOLD_SPINE_PX,
  type TilingDimension,
  type TilingFoldConfig,
  type TilingGroupNode,
  type TilingLayoutConfig,
  type TilingLayoutNode,
  type TilingLeafNode,
  type TilingMasterOrientation,
  type TilingSplitNode,
  type TilingTileSizingSource,
} from "./types";

/**
 * The folded layout, drawn from placement: `layoutSplitTree(tree, area, { ...options, fold })` lays the tree out, so
 * what the renderer draws and what a drag hits come from one function. This module is the adapter: it maps a layout
 * onto placement's split tree, answers placement's questions (floors, pins, weights, the order) from hypr's config, and
 * maps the result back to the fold plan the renderer reads ({@link TilingFoldPlan}).
 *
 * Three key spaces meet here: leaf ids (the focus and the plan's API), tile ids (placement's pane keys: a slot's shown
 * tile, the drag's keys too) and split ids (a layout split's own id, placement's split id).
 */

// ---------------------------------------------------------------- the floors

/** A split's boundary gutter: its own gap (else the config's) plus the handle. */
export function splitGutterPx(split: TilingSplitNode, config: TilingLayoutConfig): number {
  return splitBoundaryGutterPx(split.gapPx ?? config.gapPx, config.handleSizePx);
}

/** The fold config's own floor on `dimension`, if it sets one. */
function foldMinPx(fold: TilingFoldConfig, dimension: TilingDimension): number | undefined {
  const min = fold.minPanePx;
  if (min == null) return undefined;
  return positivePx(typeof min === "number" ? min : dimension === "width" ? min.width : min.height);
}

/**
 * A pane's one floor along `dimension` while folding is on: the larger of what the host asks for before the pane
 * folds and what the pane can be drawn at, and at least 1 px. A request cannot go under what can be drawn.
 * - What the host asks for, most specific first: a leaf's own `minBBoxPx`, the boundary's `minPaneSizePx` (0
 *   included: the split opts out), the fold config's `minPanePx`, the config's `minPaneSizePx`.
 * - What it can be drawn at: its resize floor (placement's, the floor its divider stops at: the title bar,
 *   `collapsedExtentPx`, unless `resizeFloor: "body"`). So a split with `minPaneSizePx: 0` opts its panes out down to
 *   the title bar, not to 0.
 *
 * A pin is a length, not a floor: it is not part of this chain. A pane pinned along `dimension` counts at the smaller
 * of its pin and its floor ({@link pinnedFloorPx}, the rule the geometry's floors share), since placement lets a pin
 * give way down to that need before anything folds; a collapsed leaf's title bar is kept, so it counts exactly.
 * Placement takes this whole floor as the pane's (`SplitFold.floor`) and only raises it to 1 px.
 */
export function foldPaneFloorPx(
  pane: TilingLayoutNode,
  dimension: TilingDimension,
  boundary: TilingSplitNode | null,
  config: TilingLayoutConfig,
  fold: TilingFoldConfig,
  tiles?: TilingTileSizingSource,
): number {
  return pinnedFloorPx(pane, dimension, paneFloorPx(pane, dimension, boundary, config, fold, tiles), config);
}

/** A pane's one floor, its pin aside (see {@link foldPaneFloorPx}). */
function paneFloorPx(
  pane: TilingLayoutNode,
  dimension: TilingDimension,
  boundary: TilingSplitNode | null,
  config: TilingLayoutConfig,
  fold: TilingFoldConfig,
  tiles?: TilingTileSizingSource,
): number {
  const splitFloor: number | undefined =
    boundary?.minPaneSizePx != null && Number.isFinite(boundary.minPaneSizePx) && boundary.minPaneSizePx >= 0
      ? boundary.minPaneSizePx
      : undefined;
  const fallbackAsked: number = splitFloor ?? foldMinPx(fold, dimension) ?? Math.max(0, config.minPaneSizePx || 0);
  let asked: number;
  if (pane.kind === "leaf") {
    asked = resolveLeafMinBBoxPx(pane, dimension, tiles) ?? fallbackAsked;
  } else if (pane.kind === "group" && pane.members.length > 0) {
    asked = 0;
    for (const member of pane.members) {
      asked = Math.max(asked, resolveLeafMinBBoxPx(member, dimension, tiles) ?? fallbackAsked);
    }
  } else {
    asked = fallbackAsked;
  }
  const drawable: number = resolveAlongAxisFloor(
    pane,
    dimension === "width" ? "horizontal" : "vertical",
    boundary?.minPaneSizePx,
    config,
    tiles,
  ).floorPx;
  return Math.max(asked, drawable, 1);
}

/** The spine's thickness: the fold config's, else the default. */
function spinePxOf(fold: TilingFoldConfig): number {
  return positivePx(fold.spineSizePx) ?? TILING_DEFAULT_FOLD_SPINE_PX;
}

/** A spine segment's least length under `spineSegments: "scroll"` when `spineSegmentMinPx` is not set. */
const DEFAULT_SPINE_SEGMENT_MIN_PX: number = 44;

/**
 * The segment floor the fold config asks placement for (`SplitFold.segmentFloor`): under `spineSegments: "scroll"`
 * its `spineSegmentMinPx` (default 44), else 0 (shrink: equal shares, the rail never scrolls).
 * @internal
 */
export function foldSegmentFloorPx(fold: TilingFoldConfig): number {
  if (fold.spineSegments !== "scroll") return 0;
  return positivePx(fold.spineSegmentMinPx) ?? DEFAULT_SPINE_SEGMENT_MIN_PX;
}

// ---------------------------------------------------------------- the mapping

/**
 * Each layout node mapped onto placement's split tree, kept per node: layouts are immutable and a reducer keeps an
 * untouched subtree by reference, so two trees that share a subtree share its mapped node, and placement's step memo
 * (keyed by mapped node) with it. The mapping reads no config.
 */
const SPLIT_OF_NODE: WeakMap<TilingLayoutNode, Split<string>> = new WeakMap<TilingLayoutNode, Split<string>>();
/** The layout node each mapped node stands for: what the floor, pin and weight callbacks read. */
const NODE_OF_SPLIT: WeakMap<Split<string>, TilingLayoutNode> = new WeakMap<Split<string>, TilingLayoutNode>();

/** The tile a slot shows, its pane key: a leaf's, or its group's active member's (the first member's when none is). */
function shownTileOf(slot: TilingLeafNode | TilingGroupNode): string {
  if (slot.kind === "leaf") return slot.tileId;
  return (slot.members.find((member: TilingLeafNode): boolean => member.id === slot.activeMemberId) ?? slot.members[0])?.tileId ?? "";
}

/** The leaf a slot shows: a leaf itself, a group its active member (null when it has none). */
function shownLeafOf(slot: TilingLeafNode | TilingGroupNode): string | null {
  if (slot.kind === "leaf") return slot.id;
  return slot.members.some((member: TilingLeafNode): boolean => member.id === slot.activeMemberId) ? slot.activeMemberId : null;
}

/**
 * `node` as placement's split tree, keyed by tile id, from the per-node mapping: each split with its own id, axis,
 * ratio (as `storedRatio` reads it; a master split's as stored) and gap, or for a master split its count and side and
 * no gap, as the geometry maps it. What it returns is a root: the tree a layout is laid out from, which {@link
 * treeLeastSize} answers for (the mapped subtrees inside it are not roots).
 * @internal
 */
export function foldSplitOf(node: TilingLayoutNode): Split<string> {
  const mapped: Split<string> = mapNode(node);
  ROOTS.add(mapped);
  return mapped;
}

/** The mapped nodes handed out as roots by {@link foldSplitOf}: the trees a layout is laid out from. */
const ROOTS: WeakSet<Split<string>> = new WeakSet<Split<string>>();

function mapNode(node: TilingLayoutNode): Split<string> {
  const known: Split<string> | undefined = SPLIT_OF_NODE.get(node);
  if (known != null) return known;
  let mapped: Split<string>;
  if (node.kind !== "split") {
    mapped = { pane: shownTileOf(node) };
  } else {
    const master: boolean = node.layoutMode === "master";
    const split: { id: string; a: Split<string>; b: Split<string>; axis: "x" | "y"; ratio: number; gap?: number; master?: MasterOptions } = {
      id: node.id,
      a: mapNode(node.first),
      b: mapNode(node.second),
      axis: node.axis === "horizontal" ? "x" : "y",
      ratio: master ? node.ratio : storedRatio(node.ratio),
    };
    if (master) {
      const options: { count?: number; side?: TilingMasterOrientation } = {};
      if (node.masterCount !== undefined) options.count = node.masterCount;
      if (node.masterOrientation !== undefined) options.side = node.masterOrientation;
      split.master = options;
    } else if (node.gapPx != null) {
      split.gap = node.gapPx;
    }
    mapped = split;
  }
  SPLIT_OF_NODE.set(node, mapped);
  NODE_OF_SPLIT.set(mapped, node);
  return mapped;
}

/** What placement asks of a config: the layout options and the fold's floor, the same objects for every tree. */
interface FoldHost {
  readonly options: SplitOptions<string>;
  readonly floor: SplitFold<string>["floor"];
  readonly spine: number;
  readonly segmentFloor: number;
}

/** The split node a mapped split stands for (undefined for a pane, or a split no layout node stands for). */
function splitNodeOf(split: Split<string>): TilingSplitNode | undefined {
  const node: TilingLayoutNode | undefined = "pane" in split ? undefined : NODE_OF_SPLIT.get(split);
  return node?.kind === "split" ? node : undefined;
}

/** Bounded per-config cache entries keyed by canonical `tileSizingKey`. */
const TILE_SIZING_CACHE_LIMIT: number = 8;

interface TileSizingCacheSlot {
  readonly key: string;
  readonly tileSizing: FrozenTileSizingMap | undefined;
  readonly hasCaps: boolean;
  min?: LeastSize<string>;
  max?: MaxSize<string>;
  options?: SplitOptions<string>;
  hosts?: WeakMap<TilingFoldConfig, FoldHost>;
  least?: WeakMap<TilingLayoutNode, (pane: string) => { readonly width: number; readonly height: number }>;
  caps?: WeakMap<TilingLayoutNode, MaxSize<string> | null>;
}

/** Fast path (`tileSizingKey === ""`): one cache slot per `config`. */
const EMPTY_CACHE: WeakMap<TilingLayoutConfig, TileSizingCacheSlot> = new WeakMap();
/** Non-empty `tileSizingKey`: bounded LRU per `config`. */
const KEYED_CACHE: WeakMap<TilingLayoutConfig, Array<TileSizingCacheSlot>> = new WeakMap();

function cacheSlotOf(config: TilingLayoutConfig, entry: TileSizingEntry): TileSizingCacheSlot {
  if (entry.key.length === 0) {
    let slot: TileSizingCacheSlot | undefined = EMPTY_CACHE.get(config);
    if (slot == null) {
      slot = { key: "", tileSizing: undefined, hasCaps: false };
      EMPTY_CACHE.set(config, slot);
    }
    return slot;
  }
  let list: Array<TileSizingCacheSlot> | undefined = KEYED_CACHE.get(config);
  if (list == null) {
    list = [];
    KEYED_CACHE.set(config, list);
  }
  const index: number = list.findIndex((candidate: TileSizingCacheSlot): boolean => candidate.key === entry.key);
  if (index >= 0) {
    const found: TileSizingCacheSlot = list[index]!;
    if (index > 0) {
      list.splice(index, 1);
      list.unshift(found);
    }
    return found;
  }
  const created: TileSizingCacheSlot = { key: entry.key, tileSizing: entry.map, hasCaps: entry.hasCaps };
  list.unshift(created);
  if (list.length > TILE_SIZING_CACHE_LIMIT) list.pop();
  return created;
}

function minOfSlot(config: TilingLayoutConfig, slot: TileSizingCacheSlot): LeastSize<string> {
  if (slot.min != null) return slot.min;
  const leastByLayout: WeakMap<TilingLayoutNode, (pane: string) => { readonly width: number; readonly height: number }> =
    slot.least ?? new WeakMap();
  slot.least = leastByLayout;
  const min: LeastSize<string> = (pane: string, tree: Split<string>): { readonly width: number; readonly height: number } => {
    const layout: TilingLayoutNode | undefined = NODE_OF_SPLIT.get(tree);
    if (layout == null) throw new Error("hypr-tiling: placement asked a least size for a tree this adapter did not map (foldSplitOf)");
    // A subtree's least sizes lose what its ancestors give a pane (their floors, pins across): only a tree laid out
    // from its root is answered, on every path (the layout, a flip preview, a drag, an expand).
    if (!ROOTS.has(tree)) throw new Error("hypr-tiling: placement asked a least size for a subtree, not for the tree being laid out (a root of foldSplitOf)");
    let least = leastByLayout.get(layout);
    if (least == null) {
      least = paneLeastSize(layout, config, slot.tileSizing);
      leastByLayout.set(layout, least);
    }
    return least(pane);
  };
  slot.min = min;
  return min;
}

function maxOfSlot(slot: TileSizingCacheSlot): MaxSize<string> | undefined {
  if (!slot.hasCaps || slot.tileSizing == null) return undefined;
  if (slot.max != null) return slot.max;
  const capsByLayout: WeakMap<TilingLayoutNode, MaxSize<string> | null> = slot.caps ?? new WeakMap();
  slot.caps = capsByLayout;
  const max: MaxSize<string> = (pane: string, tree: Split<string>): MaxPx | undefined => {
    const layout: TilingLayoutNode | undefined = NODE_OF_SPLIT.get(tree);
    if (layout == null) throw new Error("hypr-tiling: placement asked a max size for a tree this adapter did not map (foldSplitOf)");
    if (!ROOTS.has(tree)) throw new Error("hypr-tiling: placement asked a max size for a subtree, not for the tree being laid out (a root of foldSplitOf)");
    let caps = capsByLayout.get(layout);
    if (caps === undefined) {
      caps = paneMaxSize(layout, slot.tileSizing) ?? null;
      capsByLayout.set(layout, caps);
    }
    return caps == null ? undefined : caps(pane, tree);
  };
  slot.max = max;
  return max;
}

function optionsOfSlot(config: TilingLayoutConfig, slot: TileSizingCacheSlot): SplitOptions<string> {
  if (slot.options != null) return slot.options;
  const options: SplitOptions<string> = sizingSplitOptions<string>(
    config,
    (child: Split<string>): TilingLayoutNode | undefined => NODE_OF_SPLIT.get(child),
    splitNodeOf,
    minOfSlot(config, slot),
    slot.tileSizing,
    maxOfSlot(slot),
  );
  slot.options = options;
  return options;
}

function hostOfSlot(config: TilingLayoutConfig, fold: TilingFoldConfig, slot: TileSizingCacheSlot): FoldHost {
  let byFold: WeakMap<TilingFoldConfig, FoldHost> | undefined = slot.hosts;
  if (byFold == null) {
    byFold = new WeakMap<TilingFoldConfig, FoldHost>();
    slot.hosts = byFold;
  }
  const known: FoldHost | undefined = byFold.get(fold);
  if (known != null) return known;
  const host: FoldHost = {
    options: optionsOfSlot(config, slot),
    floor: (node: Split<string>, axis: "x" | "y", split: Split<string> | null): number => {
      const pane: TilingLayoutNode | undefined = NODE_OF_SPLIT.get(node);
      if (pane == null) return 1;
      return foldPaneFloorPx(pane, axis === "x" ? "width" : "height", split == null ? null : (splitNodeOf(split) ?? null), config, fold, slot.tileSizing);
    },
    spine: spinePxOf(fold),
    segmentFloor: foldSegmentFloorPx(fold),
  };
  byFold.set(fold, host);
  return host;
}

function entryFor(layout: TilingLayoutNode | null | undefined, tiles: TilingTileSizingSource | undefined): TileSizingEntry {
  return layout != null ? tileSizingEntryForLayout(layout, tiles) : tileSizingEntryForSource(tiles);
}

/**
 * Placement's `min` under `config` (and optional active live `tiles`): each pane's least size in the tree being laid
 * out, `paneLeastSize` of the layout `tree` (a root of {@link foldSplitOf}) stands for. A pane is owed its least size
 * where it lands, so the answer is the tree's own, never the tree the change started from. One function per
 * `(config, tileSizingKey)`, so the options stay one object while effective sizing constraints are unchanged.
 * @internal
 */
export function treeLeastSize(
  config: TilingLayoutConfig,
  layout?: TilingLayoutNode | null,
  tiles?: TilingTileSizingSource,
): LeastSize<string> {
  return minOfSlot(config, cacheSlotOf(config, entryFor(layout, tiles)));
}

/**
 * The layout options of every tree mapped by {@link foldSplitOf} under `config` (and optional active live `tiles`):
 * the gap and handle, and each mapped child's fixed lengths, floors, and caps, read off the node it stands for
 * (`sizingSplitOptions`). One object per `(config, tileSizingKey)`, so the renderer's layout, each flip preview and a
 * drag over the same config and live sizing constraints share placement's step memo.
 * @internal
 */
export function foldLayoutSplitOptions(
  config: TilingLayoutConfig,
  layout?: TilingLayoutNode | null,
  tiles?: TilingTileSizingSource,
): SplitOptions<string> {
  return optionsOfSlot(config, cacheSlotOf(config, entryFor(layout, tiles)));
}

/** What the adapter reads off one tree: its slots by key, leaf ids to keys, splits by id. */
interface TreeFacts {
  /** Whether placement can lay it out keyed as it is: split ids and tile keys unique. */
  readonly usable: boolean;
  /** Each leaf's key: a leaf its tile, a group member its group's key. */
  readonly keyOfLeaf: ReadonlyMap<string, string>;
  /** Each tile's key, as {@link keyOfLeaf} has its leaf's. */
  readonly keyOfTile: ReadonlyMap<string, string>;
  /** The tiles shown: a leaf's, a group's active member's. */
  readonly shownTiles: ReadonlySet<string>;
  /** The leaf each key shows, null for a group with no active member. */
  readonly shownOfKey: ReadonlyMap<string, string | null>;
  /** Every shown leaf. */
  readonly shown: ReadonlySet<string>;
  readonly splitById: ReadonlyMap<string, TilingSplitNode>;
  /** A pane's weight where some pane shows nothing (else none: every pane counts 1). */
  readonly weight: ((pane: string) => 0 | 1) | undefined;
}

const FACTS: WeakMap<TilingLayoutNode, TreeFacts> = new WeakMap<TilingLayoutNode, TreeFacts>();

function factsOf(layout: TilingLayoutNode): TreeFacts {
  const known: TreeFacts | undefined = FACTS.get(layout);
  if (known != null) return known;
  const keyOfLeaf: Map<string, string> = new Map<string, string>();
  const keyOfTile: Map<string, string> = new Map<string, string>();
  const shownTiles: Set<string> = new Set<string>();
  const shownOfKey: Map<string, string | null> = new Map<string, string | null>();
  const shown: Set<string> = new Set<string>();
  const splitById: Map<string, TilingSplitNode> = new Map<string, TilingSplitNode>();
  const empty: Set<string> = new Set<string>();
  let usable: boolean = true;
  const walk = (node: TilingLayoutNode): void => {
    if (node.kind === "split") {
      if (splitById.has(node.id)) usable = false;
      splitById.set(node.id, node);
      walk(node.first);
      walk(node.second);
      return;
    }
    const key: string = shownTileOf(node);
    if (shownOfKey.has(key)) usable = false;
    const leaf: string | null = shownLeafOf(node);
    shownOfKey.set(key, leaf);
    if (leaf != null) shown.add(leaf);
    else empty.add(key);
    if (node.kind === "leaf") {
      keyOfLeaf.set(node.id, key);
      keyOfTile.set(node.tileId, key);
      shownTiles.add(node.tileId);
    } else {
      for (const member of node.members) {
        keyOfLeaf.set(member.id, key);
        keyOfTile.set(member.tileId, key);
        if (member.id === leaf) shownTiles.add(member.tileId);
      }
    }
  };
  walk(layout);
  const facts: TreeFacts = {
    usable,
    keyOfLeaf,
    keyOfTile,
    shownTiles,
    shownOfKey,
    shown,
    splitById,
    weight: empty.size === 0 ? undefined : (pane: string): 0 | 1 => (empty.has(pane) ? 0 : 1),
  };
  FACTS.set(layout, facts);
  return facts;
}

// ---------------------------------------------------------------- the layout as a fold plan

/** What a plan was laid out from: a flip preview lays the same tree out again with another order. */
interface PlanInputs {
  readonly layout: TilingLayoutNode;
  readonly container: TilingRect;
  readonly config: TilingLayoutConfig;
  readonly slot: TileSizingCacheSlot;
  readonly laid: SplitLayout<string>;
  readonly order: ReadonlyArray<string>;
  readonly targetOrder: ReadonlyArray<string>;
}

const INPUTS: WeakMap<TilingFoldPlan, PlanInputs> = new WeakMap<TilingFoldPlan, PlanInputs>();
const KEPT: WeakMap<TilingFoldPlan, ReadonlyMap<string, TilingKeptSplit>> = new WeakMap<TilingFoldPlan, ReadonlyMap<string, TilingKeptSplit>>();
const SPINES: WeakMap<TilingFoldPlan, ReadonlyMap<string, TilingRect>> = new WeakMap<TilingFoldPlan, ReadonlyMap<string, TilingRect>>();

const NO_FOLDS: ReadonlyArray<string> = [];

const copy = (r: TilingRect): TilingRect => ({ x: r.x, y: r.y, width: r.width, height: r.height });

/** The layout unfolded: the geometry's, with no fold and no side tables (folding off, or a tree it can't key). */
function unfolded(base: TilingLayoutGeometry): TilingFoldPlan {
  const leafFolds: Map<string, ReadonlyArray<string>> = new Map<string, ReadonlyArray<string>>();
  for (const leafId of base.leaves.keys()) leafFolds.set(leafId, NO_FOLDS);
  return { leaves: base.leaves, splits: base.splits, folds: [], leafFolds, foldedLeafIds: new Set<string>() };
}

/** Every leaf under `node`, group members included, in reading order. */
function allLeafIds(node: TilingLayoutNode, out: Array<string> = []): Array<string> {
  if (node.kind === "leaf") out.push(node.id);
  else if (node.kind === "group") for (const member of node.members) out.push(member.id);
  else {
    allLeafIds(node.first, out);
    allLeafIds(node.second, out);
  }
  return out;
}

/** The slots of a master split, flat, in reading order. */
function masterSlots(node: TilingLayoutNode, out: Array<TilingLeafNode | TilingGroupNode> = []): Array<TilingLeafNode | TilingGroupNode> {
  if (node.kind === "split") {
    masterSlots(node.first, out);
    masterSlots(node.second, out);
  } else out.push(node);
  return out;
}

const toEdge = (side: SplitFoldGeometry<string>["edge"]): TilingFoldEdge => side;

/** Placement's fold for a tree under `fold`: the host's floor and spine, the order, and the segment floor. */
function foldOf(
  config: TilingLayoutConfig,
  fold: TilingFoldConfig,
  slot: TileSizingCacheSlot,
  facts: TreeFacts,
  order: ReadonlyArray<string>,
  targetOrder: ReadonlyArray<string>,
): SplitFold<string> {
  const host: FoldHost = hostOfSlot(config, fold, slot);
  return {
    floor: host.floor,
    spine: host.spine,
    order,
    targetOrder,
    ...(facts.weight != null ? { weight: facts.weight } : {}),
    ...(host.segmentFloor > 0 ? { segmentFloor: host.segmentFloor } : {}),
  };
}

/**
 * `tiles` (tile ids, keep-open first) as `layout`'s pane keys, each once: a group member's tile names its group's key.
 * Tiles not in `layout` are left out. With the keys whose tile shows (`targetOrder`: a hidden member opens no spine).
 */
function keysOfTiles(facts: TreeFacts, tiles: ReadonlyArray<string>): { readonly order: string[]; readonly targetOrder: string[] } {
  const order: string[] = [];
  const targetOrder: string[] = [];
  const seen: Set<string> = new Set<string>();
  const shownSeen: Set<string> = new Set<string>();
  for (const tile of tiles) {
    const key: string | undefined = facts.keyOfTile.get(tile);
    if (key == null) continue;
    if (!seen.has(key)) {
      seen.add(key);
      order.push(key);
    }
    if (facts.shownTiles.has(tile) && !shownSeen.has(key)) {
      shownSeen.add(key);
      targetOrder.push(key);
    }
  }
  return { order, targetOrder };
}

/** `layout` laid out by placement with the fold and `order`, as a fold plan. */
function layOutFolded(
  layout: TilingLayoutNode,
  container: TilingRect,
  config: TilingLayoutConfig,
  fold: TilingFoldConfig,
  cacheSlot: TileSizingCacheSlot,
  facts: TreeFacts,
  order: ReadonlyArray<string>,
  targetOrder: ReadonlyArray<string>,
): TilingFoldPlan {
  const laid: SplitLayout<string> = layoutSplitTree(foldSplitOf(layout), copy(container), {
    ...hostOfSlot(config, fold, cacheSlot).options,
    fold: foldOf(config, fold, cacheSlot, facts, order, targetOrder),
  });
  const shownOf = (key: string): string | null => facts.shownOfKey.get(key) ?? null;
  const idOf = (index: number): string => laid.folds[index]?.id ?? "";
  const folds: Array<TilingFold> = laid.folds.map((each: SplitFoldGeometry<string>): TilingFold => ({
    splitId: each.id ?? "",
    axis: each.axis === "x" ? "horizontal" : "vertical",
    openSide: each.open === "a" ? "first" : "second",
    spineEdge: toEdge(each.edge),
    rect: copy(each.rect),
    spineRect: copy(each.spine),
    openRect: copy(each.openRect),
    railSplitId: idOf(each.railOf),
    railRect: copy(each.rail),
    leafIds: each.panes.map(shownOf).filter((leaf: string | null): leaf is string => leaf != null),
    targetLeafId: each.target == null ? null : shownOf(each.target),
    parentSplitId: each.parent == null ? null : idOf(each.parent),
  }));
  const foldById: Map<string, TilingFold> = new Map<string, TilingFold>(folds.map((each: TilingFold): [string, TilingFold] => [each.splitId, each]));
  // What is open, walked in reading order: each open leaf with its enclosing folds, each drawn split.
  const leaves: Map<string, TilingRect> = new Map<string, TilingRect>();
  const splits: Map<string, TilingSplitGeometry> = new Map<string, TilingSplitGeometry>();
  const leafFolds: Map<string, ReadonlyArray<string>> = new Map<string, ReadonlyArray<string>>();
  const kept: Map<string, TilingKeptSplit> = new Map<string, TilingKeptSplit>();
  const slot = (node: TilingLeafNode | TilingGroupNode, enclosing: ReadonlyArray<string>): void => {
    const leafId: string | null = shownLeafOf(node);
    const rect: TilingRect | undefined = laid.panes.get(shownTileOf(node));
    if (leafId == null || rect == null) return;
    leaves.set(leafId, copy(rect));
    leafFolds.set(leafId, enclosing);
  };
  const walk = (node: TilingLayoutNode, enclosing: ReadonlyArray<string>): void => {
    if (node.kind !== "split") {
      slot(node, enclosing);
      return;
    }
    const folded: TilingFold | undefined = foldById.get(node.id);
    if (folded != null) {
      walk(node[folded.openSide], [...enclosing, node.id]);
      return;
    }
    const geometry = laid.splits.get(node.id);
    if (geometry == null) return;
    splits.set(node.id, { rect: copy(geometry.rect), ratio: geometry.ratio });
    if (node.layoutMode === "master") {
      for (const each of masterSlots(node)) slot(each, enclosing);
      return;
    }
    if (geometry.needs != null) {
      const sides = splitSidesOf(node, config, geometry.needs, cacheSlot.tileSizing, geometry.caps);
      // The decision the layout made: each side's length is its child's box along the split.
      const boxOf = (child: TilingLayoutNode): { readonly width: number; readonly height: number } | undefined =>
        child.kind === "split" ? (laid.splits.get(child.id)?.rect ?? foldById.get(child.id)?.rect) : laid.panes.get(shownTileOf(child));
      const first = boxOf(node.first);
      const second = boxOf(node.second);
      const along = (box: { readonly width: number; readonly height: number }): number => (node.axis === "horizontal" ? box.width : box.height);
      kept.set(node.id, {
        a: sides.a,
        b: sides.b,
        ...(first != null && second != null ? { decision: { a: along(first), b: along(second), ratio: geometry.ratio, step: geometry.step, divider: geometry.divider != null } } : {}),
      });
    }
    walk(node.first, enclosing);
    walk(node.second, enclosing);
  };
  walk(layout, NO_FOLDS);
  const foldedLeafIds: Set<string> = new Set<string>();
  for (const each of folds) {
    const node: TilingSplitNode | undefined = facts.splitById.get(each.splitId);
    if (node != null) for (const leafId of allLeafIds(node[each.openSide === "first" ? "second" : "first"])) foldedLeafIds.add(leafId);
  }
  const spines: Map<string, TilingRect> = new Map<string, TilingRect>();
  for (const [key, rect] of laid.spines) {
    const leafId: string | null = shownOf(key);
    if (leafId != null) spines.set(leafId, copy(rect));
  }
  const plan: TilingFoldPlan = { leaves, splits, folds, leafFolds, foldedLeafIds };
  INPUTS.set(plan, { layout, container: copy(container), config, slot: cacheSlot, laid, order, targetOrder });
  KEPT.set(plan, kept);
  SPINES.set(plan, spines);
  return plan;
}

/**
 * The fold plan of `layout` in `container`: placement's `layoutSplitTree` with the fold, the panes to keep open first
 * being `focusedLeafId`, then `recentLeafIds` (each as its slot: a group member names its group), and a spine opening
 * the first of them it shows. With `config.fold` off, or a tree whose split ids or tiles repeat, the geometry
 * unfolded (`resolveLayoutGeometry`'s own maps).
 * @internal
 */
export function resolveFoldLayout(
  layout: TilingLayoutNode,
  container: TilingRect,
  config: TilingLayoutConfig,
  focusedLeafId: string | null,
  recentLeafIds: ReadonlyArray<string> = [],
  tiles?: TilingTileSizingSource,
): TilingFoldPlan {
  const fold: false | TilingFoldConfig | undefined = config.fold;
  const facts: TreeFacts = factsOf(layout);
  if (!fold || !facts.usable) return unfolded(resolveLayoutGeometry(layout, container, config, tiles));
  const preferred: ReadonlyArray<string> = focusedLeafId == null ? recentLeafIds : [focusedLeafId, ...recentLeafIds];
  const order: Array<string> = [];
  const targetOrder: Array<string> = [];
  for (const leafId of preferred) {
    const key: string | undefined = facts.keyOfLeaf.get(leafId);
    if (key == null) continue;
    order.push(key);
    if (facts.shown.has(leafId)) targetOrder.push(key);
  }
  const slot: TileSizingCacheSlot = cacheSlotOf(config, tileSizingEntryForLayout(layout, tiles));
  return layOutFolded(layout, container, config, fold, slot, facts, order, targetOrder);
}

/**
 * The fold plan of `layout` in `container` with the panes to keep open first named by tile (`tiles`, keep-open first;
 * a group member's tile names its group): the order a drag lays its layouts out with (`TilingLaidOut.order`, keyed by
 * the tile each pane shows), and the order hypr keeps between drags. A spine opens the first of them it shows. As
 * {@link resolveFoldLayout} with `config.fold` off or a tree it can't key.
 * @internal
 */
export function resolveFoldLayoutInOrder(
  layout: TilingLayoutNode,
  container: TilingRect,
  config: TilingLayoutConfig,
  tiles: ReadonlyArray<string>,
  tileSizing?: TilingTileSizingSource,
): TilingFoldPlan {
  const fold: false | TilingFoldConfig | undefined = config.fold;
  const facts: TreeFacts = factsOf(layout);
  if (!fold || !facts.usable) return unfolded(resolveLayoutGeometry(layout, container, config, tileSizing));
  const { order, targetOrder } = keysOfTiles(facts, tiles);
  const slot: TileSizingCacheSlot = cacheSlotOf(config, tileSizingEntryForLayout(layout, tileSizing));
  return layOutFolded(layout, container, config, fold, slot, facts, order, targetOrder);
}

/**
 * What a drag over `layout` under `config` lays its layouts out with, so they are the layouts the renderer draws: the
 * same mapped tree ({@link foldSplitOf}), the same options ({@link foldLayoutSplitOptions}) and, with `config.fold`
 * on, the same fold with `tiles` (keep-open first, by tile) as the lift's order. `fold` is absent with folding off or
 * a tree the fold can't key (placement then lays it out unfolded, as the renderer draws it).
 * @internal
 */
export function foldDragLayoutOf(
  layout: TilingLayoutNode,
  config: TilingLayoutConfig,
  tiles: ReadonlyArray<string>,
  tileSizing?: TilingTileSizingSource,
): { readonly options: SplitOptions<string>; readonly fold?: SplitFold<string>; readonly min: LeastSize<string> } {
  const slot: TileSizingCacheSlot = cacheSlotOf(config, tileSizingEntryForLayout(layout, tileSizing));
  const options: SplitOptions<string> = optionsOfSlot(config, slot);
  const min: LeastSize<string> = minOfSlot(config, slot);
  const fold: false | TilingFoldConfig | undefined = config.fold;
  const facts: TreeFacts = factsOf(layout);
  if (!fold || !facts.usable) return { options, min };
  const { order, targetOrder } = keysOfTiles(facts, tiles);
  return { options, fold: foldOf(config, fold, slot, facts, order, targetOrder), min };
}

/**
 * The keys a folded `plan` was laid out with, keep-open first (a pane's key is the tile it shows); `null` where the
 * plan is not a folded layout.
 * @internal
 */
export function foldLayoutOrderOf(plan: TilingFoldPlan): ReadonlyArray<string> | null {
  return INPUTS.get(plan)?.order ?? null;
}

/**
 * Placement's layout a folded `plan` was drawn from (keyed by tile: `spines` are content positions, `folds` with each
 * rail's content length), for placement's `paintedSpines` and the rails; `null` where the plan is not a folded layout.
 * @internal
 */
export function foldLayoutOf(plan: TilingFoldPlan): SplitLayout<string> | null {
  return INPUTS.get(plan)?.laid ?? null;
}

/**
 * The plan once `fold` (one of `plan`'s folds) has turned: the same tree laid out with its target first, then every
 * pane open in `plan`, then `plan`'s own order. What folds never depends on the order, and the target lies on the
 * open side of every fold around it, so only the turned split changes; inside the side it opens, `plan`'s order picks
 * the sides where no pane was open. `null` when the fold has no pane to open or `plan` is not a folded layout.
 * @internal
 */
export function previewFoldLayoutFlip(plan: TilingFoldPlan, fold: TilingFold): TilingFoldPlan | null {
  const target: string | null = fold.targetLeafId;
  const inputs: PlanInputs | undefined = INPUTS.get(plan);
  if (target == null || inputs == null || !inputs.config.fold) return null;
  const facts: TreeFacts = factsOf(inputs.layout);
  const key: string | undefined = facts.keyOfLeaf.get(target);
  if (key == null) return null;
  const open: Array<string> = panesOf(foldSplitOf(inputs.layout)).filter((pane: string): boolean => inputs.laid.panes.has(pane));
  return layOutFolded(inputs.layout, inputs.container, inputs.config, inputs.config.fold, inputs.slot, facts, [key, ...open, ...inputs.order], [key, ...inputs.targetOrder]);
}

/**
 * The kept splits of a folded `plan`, by split id: each split drawn with a divider (master splits aside), its sides as
 * placement's `decideSplit` reads them, with the needs the fold chose. `null` where the plan is not a folded layout.
 * @internal
 */
export function foldLayoutKeptSplitsOf(plan: TilingFoldPlan): ReadonlyMap<string, TilingKeptSplit> | null {
  return KEPT.get(plan) ?? null;
}

/**
 * Each folded leaf's segment of its spine, by leaf id: the layout's own rect, the one a pointer over the spine hits. A
 * leaf a group hides has none. `null` where the plan is not a folded layout.
 * @internal
 */
export function foldLayoutSpinesOf(plan: TilingFoldPlan): ReadonlyMap<string, TilingRect> | null {
  return SPINES.get(plan) ?? null;
}
