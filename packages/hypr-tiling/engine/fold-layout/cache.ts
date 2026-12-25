import type {
  LeastSize,
  MasterOptions,
  MaxSize,
  Split,
  SplitFold,
  SplitOptions,
} from "@n-uf/placement/tiling";
import { sizingSplitOptions, storedRatio } from "../leaf-geometry";
import {
  paneLeastSize,
  paneMaxSize,
  positivePx,
  tileSizingEntryForLayout,
  tileSizingEntryForSource,
  type FrozenTileSizingMap,
  type MaxPx,
  type TileSizingEntry,
} from "../least-size";
import {
  TILING_DEFAULT_FOLD_SPINE_PX,
  type TilingFoldConfig,
  type TilingGroupNode,
  type TilingLayoutConfig,
  type TilingLayoutNode,
  type TilingLeafNode,
  type TilingMasterOrientation,
  type TilingSplitNode,
  type TilingTileSizingSource,
} from "../types";
import { foldPaneFloorPx, foldSegmentFloorPx } from "./floors";

/**
 * Each layout node mapped onto placement's split tree, kept per node: layouts are immutable and a reducer keeps an
 * untouched subtree by reference, so two trees that share a subtree share its mapped node, and placement's step memo
 * (keyed by mapped node) with it. The mapping reads no config.
 */
const SPLIT_OF_NODE: WeakMap<TilingLayoutNode, Split<string>> = new WeakMap<TilingLayoutNode, Split<string>>();
/** The layout node each mapped node stands for: what the floor, pin and weight callbacks read. */
const NODE_OF_SPLIT: WeakMap<Split<string>, TilingLayoutNode> = new WeakMap<Split<string>, TilingLayoutNode>();
/** The mapped nodes handed out as roots by `foldSplitOf`: the trees a layout is laid out from. */
export const ROOTS: WeakSet<Split<string>> = new WeakSet<Split<string>>();

/** The tile a slot shows, its pane key: a leaf's, or its group's active member's (the first member's when none is). */
export function shownTileOf(slot: TilingLeafNode | TilingGroupNode): string {
  if (slot.kind === "leaf") return slot.tileId;
  return (slot.members.find((member: TilingLeafNode): boolean => member.id === slot.activeMemberId) ?? slot.members[0])?.tileId ?? "";
}

/** The leaf a slot shows: a leaf itself, a group its active member (null when it has none). */
export function shownLeafOf(slot: TilingLeafNode | TilingGroupNode): string | null {
  if (slot.kind === "leaf") return slot.id;
  return slot.members.some((member: TilingLeafNode): boolean => member.id === slot.activeMemberId) ? slot.activeMemberId : null;
}

export function mapNode(node: TilingLayoutNode): Split<string> {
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
export interface FoldHost {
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

export interface TileSizingCacheSlot {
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

export function cacheSlotOf(config: TilingLayoutConfig, entry: TileSizingEntry): TileSizingCacheSlot {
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

export function minOfSlot(config: TilingLayoutConfig, slot: TileSizingCacheSlot): LeastSize<string> {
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

export function optionsOfSlot(config: TilingLayoutConfig, slot: TileSizingCacheSlot): SplitOptions<string> {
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

export function hostOfSlot(config: TilingLayoutConfig, fold: TilingFoldConfig, slot: TileSizingCacheSlot): FoldHost {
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
    spine: positivePx(fold.spineSizePx) ?? TILING_DEFAULT_FOLD_SPINE_PX,
    segmentFloor: foldSegmentFloorPx(fold),
  };
  byFold.set(fold, host);
  return host;
}

export function entryFor(layout: TilingLayoutNode | null | undefined, tiles: TilingTileSizingSource | undefined): TileSizingEntry {
  return layout != null ? tileSizingEntryForLayout(layout, tiles) : tileSizingEntryForSource(tiles);
}

/** What the adapter reads off one tree: its slots by key, leaf ids to keys, splits by id. */
export interface TreeFacts {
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

export function factsOf(layout: TilingLayoutNode): TreeFacts {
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
