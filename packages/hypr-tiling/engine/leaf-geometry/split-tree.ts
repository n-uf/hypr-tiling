import {
  layoutSplitTree,
  type FixedLength,
  type LeastSize,
  type MasterOptions,
  type MaxSize,
  type MinLength,
  type Split,
  type SplitLayout,
  type SplitOptions,
  type SplitSide,
} from "@n-uf/placement/tiling";
import {
  paneLeastSize,
  paneMaxSize,
  shownTileOf,
  tileSizingEntryForLayout,
  type FrozenTileSizingMap,
} from "../least-size";
import {
  bareCollapsedPinPx,
  crossAxisDimension,
  effectiveCrossPinPx,
  pinPx,
  pinnedFloorPx,
  resolveAlongAxisFloor,
  splitAxisDimension,
} from "../pane-sizing";
import type {
  TilingDimension,
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingMasterOrientation,
  TilingSplitAxis,
  TilingSplitNode,
  TilingTileSizingSource,
} from "../types";
import type { TilingLeafFootprint, TilingPaneKey } from "./types";

// ============================================================================
// The mapping onto placement's split tree
// ============================================================================

/** A layout as placement's split tree, and what its callbacks read. */
interface TilingSplitTree {
  readonly tree: Split<TilingPaneKey>;
  /** Each pane's slot (a leaf, or a group), by pane key. */
  readonly slots: ReadonlyArray<TilingLeafNode | TilingGroupNode>;
  /** The leaf each pane shows (a group: its active member), by pane key; null for a group with no active member. */
  readonly shown: ReadonlyArray<string | null>;
  /** Each split, by the id the mapping gave it. */
  readonly splits: ReadonlyMap<string, TilingSplitNode>;
  /** The layout options: the config's gap and handle, and the tree's fixed lengths and floors. */
  readonly options: SplitOptions<TilingPaneKey>;
}

const engineAxis = (axis: "x" | "y"): TilingSplitAxis => (axis === "x" ? "horizontal" : "vertical");

/**
 * A binary split's stored ratio as hypr-tiling has always read it: as a number (`null` is 0, `true` 1, a numeric
 * string its number) clamped to 0..1, so ±Infinity lands on the floor bound as before; NaN stays NaN, which placement
 * lays out at 0.5. Every `decideSplit` call passes its ratio through this, never the raw one (placement sends any
 * non-number to 0.5). A master split's ratio goes through as stored: placement's master clamp reads it as the engine's
 * did (anything not a finite number is 0.5).
 * @internal
 */
export function storedRatio(raw: unknown): number {
  const ratio: number = Number(raw);
  return Number.isNaN(ratio) ? ratio : Math.min(1, Math.max(0, ratio));
}

/**
 * The config fields the geometry reads (the gutter, and the floors `resolveAlongAxisFloor` resolves), copied: a mapped
 * tree is memoised, so its callbacks must not read a caller's config object that may change in place later.
 */
function geometryConfigOf(config: TilingLayoutConfig): TilingLayoutConfig {
  return {
    gapPx: config.gapPx,
    handleSizePx: config.handleSizePx,
    minPaneSizePx: config.minPaneSizePx,
    collapsedExtentPx: config.collapsedExtentPx,
    resizeFloor: config.resizeFloor,
  };
}

/**
 * `layout` as placement's split tree, each slot (a leaf, or a group) keyed by `keyOf`. Each split carries the id
 * `splitIdOf` gives it (asked before its children are mapped), its axis, its ratio (as {@link storedRatio} reads it; a
 * master split's as stored) and its own gap, or for a master split its count and side and no gap. `seen` is told every
 * mapped node and the layout node it stands for, so a host can answer placement's per-child callbacks from it.
 * @internal
 */
/** Build a placement `Split` node for one `TilingSplitNode` with its mapped children `a` and `b`. @internal */
export function buildPlacementSplit<K>(
  node: TilingSplitNode,
  id: string,
  a: Split<K>,
  b: Split<K>,
): Split<K> {
  const master: boolean = node.layoutMode === "master";
  const split: { id: string; a: Split<K>; b: Split<K>; axis: "x" | "y"; ratio: number; gap?: number; master?: MasterOptions } = {
    id,
    a,
    b,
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
  return split;
}

export function mapLayoutToSplit<K>(
  layout: TilingLayoutNode,
  keyOf: (slot: TilingLeafNode | TilingGroupNode) => K,
  splitIdOf: (split: TilingSplitNode) => string,
  seen?: (mapped: Split<K>, node: TilingLayoutNode) => void,
): Split<K> {
  const map = (node: TilingLayoutNode): Split<K> => {
    if (node.kind !== "split") {
      const pane: Split<K> = { pane: keyOf(node) };
      seen?.(pane, node);
      return pane;
    }
    const split: Split<K> = buildPlacementSplit(node, splitIdOf(node), map(node.first), map(node.second));
    seen?.(split, node);
    return split;
  };
  return map(layout);
}

/**
 * The layout options of a mapped tree under `liveConfig` (a snapshot of the fields the geometry reads, taken here):
 * the config's gap and handle, and the fixed lengths and floors of each child, read off the layout node `nodeOf`
 * says it stands for (a split a drop made, which no node stands for, has no sizing and no floors). `splitNodeOf`
 * gives the split node a floor's split stands for, for its own `minPaneSizePx`. `min`, where given, is each pane's
 * least size (`paneLeastSize`, keyed as the caller keys its panes): placement draws a pin only after its sibling has it.
 * @internal
 */
export function sizingSplitOptions<K>(
  liveConfig: TilingLayoutConfig,
  nodeOf: (child: Split<K>) => TilingLayoutNode | undefined,
  splitNodeOf: (split: Split<K>) => TilingSplitNode | undefined,
  min?: LeastSize<K>,
  tiles?: TilingTileSizingSource,
  max?: MaxSize<K>,
): SplitOptions<K> {
  const config: TilingLayoutConfig = geometryConfigOf(liveConfig);
  const fixed = (child: Split<K>, axis: "x" | "y"): FixedLength | undefined => {
    const node: TilingLayoutNode | undefined = nodeOf(child);
    return node == null ? undefined : fixedAlong(node, engineAxis(axis), config);
  };
  const fixedAcross = (child: Split<K>, axis: "x" | "y"): number | undefined => {
    const node: TilingLayoutNode | undefined = nodeOf(child);
    return node == null ? undefined : (effectiveCrossPinPx(node, crossAxisDimension(engineAxis(axis)), config) ?? undefined);
  };
  // Each node's own floor: placement adds a nested split's need itself, so a split (not master) reports none and
  // takes the net off, and a split a drop made (no node stands for it) is a split too.
  const floor = (child: Split<K>, axis: "x" | "y", split: Split<K>): MinLength => {
    if (!("pane" in child) && child.master == null) {
      return SPLIT_OWN_FLOOR;
    }
    const node: TilingLayoutNode | undefined = nodeOf(child);
    if (node == null) {
      return { min: LEAST_PANE_PX, net: true };
    }
    return paneFloor(node, engineAxis(axis), splitNodeOf(split)?.minPaneSizePx, config, tiles);
  };
  return {
    gap: config.gapPx,
    handle: config.handleSizePx,
    fixed,
    fixedAcross,
    floor,
    ...(min != null ? { min } : {}),
    ...(max != null ? { max } : {}),
  };
}

/**
 * The least length a pane lands at where its layout fits: hypr-tiling's promise of no pane under 1 px there. A
 * size-free guard, not a landing lift: placement lands a need exactly, so a pane whose resize floor is 0 still gets
 * 1 px beside a long pin instead of none.
 */
const LEAST_PANE_PX: number = 1;

/** A split's own floor: none (placement adds what it holds), with the net off, as a nested need is a real one. */
const SPLIT_OWN_FLOOR: MinLength = { min: 0, net: false };

/**
 * A pane's own floor along `axis` (a leaf, a group, or a master split, which placement lays out flat): its resize
 * floor by `resolveAlongAxisFloor`'s chain, measured by the split whose `minPaneSizePx` is `splitMinPaneSizePx`, and at
 * least {@link LEAST_PANE_PX}; a pane pinned along `axis` reports the smaller of its pin and that floor
 * ({@link pinnedFloorPx}, the fold plan's own pin rule), since placement holds a pin no shorter than its side's need.
 * A chrome floor takes the 5–95 % net off.
 */
function paneFloor(
  node: TilingLayoutNode,
  axis: TilingSplitAxis,
  splitMinPaneSizePx: number | undefined,
  config: TilingLayoutConfig,
  tiles?: TilingTileSizingSource,
): MinLength {
  const resolved = resolveAlongAxisFloor(node, axis, splitMinPaneSizePx, config, tiles);
  const floor: number = Math.max(resolved.floorPx, LEAST_PANE_PX);
  return { min: pinnedFloorPx(node, splitAxisDimension(axis), floor, config), net: !resolved.isChromeFloor };
}

/**
 * A node's fixed length along a split on `axis`: its pin along the axis ({@link pinPx}), kept where it is a collapsed
 * leaf (its title bar), or {@link bareCollapsedPinPx} (kept) for an authored bare collapsed leaf without `sizing`.
 * @internal
 */
export function fixedAlong(
  node: TilingLayoutNode,
  axis: TilingSplitAxis,
  config: Pick<TilingLayoutConfig, "collapsedExtentPx">,
): FixedLength | undefined {
  const dimension: TilingDimension = splitAxisDimension(axis);
  const length: number | null = pinPx(node, dimension);
  if (length != null) {
    return { length, keep: node.kind === "leaf" && node.collapsed === true };
  }
  const bare: number | null = bareCollapsedPinPx(node, dimension, config);
  return bare == null ? undefined : { length: bare, keep: true };
}

/**
 * Both sides of a binary split as placement's decision reads them, from the tree alone: each side's fixed length
 * (its pin along the split, kept for a collapsed leaf) and its net (a pane's chrome floor and a nested split take
 * it off; a kept side keeps it on, as placement reads it). The needs are the layout's (`SplitGeometry.needs`): see
 * {@link layoutDecisions}; given `needs`, the sides carry them. A split is decided by placement's layout (with `min`,
 * see {@link layoutSplitDecisions}): these sides are for a decision at a candidate ratio (a divider), where no pin
 * decides the split and no least size is read.
 * @internal
 */
export function splitSidesOf(
  split: TilingSplitNode,
  config: TilingLayoutConfig,
  needs?: readonly [number, number],
  tiles?: TilingTileSizingSource,
  caps?: readonly [number, number] | null,
): { a: SplitSide; b: SplitSide } {
  const sideOf = (child: TilingLayoutNode, index: 0 | 1): SplitSide => {
    const fixed: FixedLength | undefined = fixedAlong(child, split.axis, config);
    const kept: boolean = fixed?.keep === true;
    const nested: boolean = child.kind === "split" && child.layoutMode !== "master";
    const net: boolean = kept || (!nested && paneFloor(child, split.axis, split.minPaneSizePx, config, tiles).net !== false);
    const need: number | undefined = needs?.[index];
    const cap: number | undefined = caps?.[index];
    const max: number | undefined = cap != null && Number.isFinite(cap) && cap > 0 ? cap : undefined;
    return {
      net,
      ...(fixed == null ? {} : { fixed }),
      ...(need == null ? {} : { need }),
      ...(max == null ? {} : { max }),
    };
  };
  return { a: sideOf(split.first, 0), b: sideOf(split.second, 1) };
}

/**
 * `layout` as placement's split tree, with the options that read its sizing and floors under `config` (a snapshot of
 * the fields it reads, taken here).
 */
function toSplitTree(
  layout: TilingLayoutNode,
  liveConfig: TilingLayoutConfig,
  tileSizing?: FrozenTileSizingMap,
): TilingSplitTree {
  const slots: Array<TilingLeafNode | TilingGroupNode> = [];
  const shown: Array<string | null> = [];
  const splits: Map<string, TilingSplitNode> = new Map<string, TilingSplitNode>();

  const tree: Split<TilingPaneKey> = mapLayoutToSplit<TilingPaneKey>(
    layout,
    (node: TilingLeafNode | TilingGroupNode): TilingPaneKey => {
      const key: TilingPaneKey = slots.length;
      slots.push(node);
      shown.push(
        node.kind === "leaf"
          ? node.id
          : node.members.some((member: TilingLeafNode): boolean => member.id === node.activeMemberId)
            ? node.activeMemberId
            : null,
      );
      return key;
    },
    (node: TilingSplitNode): string => {
      const id: string = String(splits.size);
      splits.set(id, node);
      return id;
    },
  );

  const nodeOf = (child: Split<TilingPaneKey>): TilingLayoutNode | undefined =>
    "pane" in child ? slots[child.pane] : child.id !== undefined ? splits.get(child.id) : undefined;
  const splitNodeOf = (split: Split<TilingPaneKey>): TilingSplitNode | undefined =>
    "pane" in split || split.id === undefined ? undefined : splits.get(split.id);

  // Each pane's least size and live max cap, read once per tree under the config and active tile sizing (the memo's key), keyed by slot.
  const least = paneLeastSize(layout, geometryConfigOf(liveConfig), tileSizing);
  const min: LeastSize<TilingPaneKey> = (key: TilingPaneKey) => least(shownTileOf(slots[key]!));
  const maxByTile: MaxSize<string> | undefined = paneMaxSize(layout, tileSizing);
  const max: MaxSize<TilingPaneKey> | undefined =
    maxByTile == null
      ? undefined
      : (key: TilingPaneKey, splitTree: Split<TilingPaneKey>) =>
          maxByTile(shownTileOf(slots[key]!), splitTree as unknown as Split<string>);

  return {
    tree,
    slots,
    shown,
    splits,
    options: sizingSplitOptions(liveConfig, nodeOf, splitNodeOf, min, tileSizing, max),
  };
}

// ============================================================================
// Memo: layout trees are immutable (every reducer returns a new tree), so the
// mapped tree and its layout in a box are kept per root node, config and box.
// ============================================================================

/** A tree mapped under one config, and its layout in the last few boxes. */
interface MemoEntry {
  readonly configKey: string;
  readonly mapped: TilingSplitTree;
  readonly boxes: Array<{ readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly laid: SplitLayout<TilingPaneKey> }>;
}

const MEMO: WeakMap<TilingLayoutNode, Array<MemoEntry>> = new WeakMap<TilingLayoutNode, Array<MemoEntry>>();
/** Configs and boxes kept per tree: a drag reads one or two of each. */
const MEMO_CONFIGS: number = 4;
const MEMO_BOXES: number = 4;

/** Every config field the geometry reads (the gutter, and the floors `resolveAlongAxisFloor` resolves). */
const configKeyOf = (config: TilingLayoutConfig): string =>
  `${config.gapPx}|${config.handleSizePx}|${config.minPaneSizePx}|${config.collapsedExtentPx}|${config.resizeFloor}`;

/** `layout` mapped under `config` and active `tiles` and laid out in the box, from the memo when it has them. */
export function layOut(
  layout: TilingLayoutNode,
  x: number,
  y: number,
  width: number,
  height: number,
  config: TilingLayoutConfig,
  tiles?: TilingTileSizingSource,
): { mapped: TilingSplitTree; laid: SplitLayout<TilingPaneKey> } {
  const tileEntry = tileSizingEntryForLayout(layout, tiles);
  const baseKey: string = configKeyOf(config);
  const configKey: string = tileEntry.key.length === 0 ? baseKey : `${baseKey}|${tileEntry.key}`;
  let entries: Array<MemoEntry> | undefined = MEMO.get(layout);
  if (entries == null) {
    entries = [];
    MEMO.set(layout, entries);
  }
  let entry: MemoEntry | undefined = entries.find((candidate: MemoEntry): boolean => candidate.configKey === configKey);
  if (entry == null) {
    entry = { configKey, mapped: toSplitTree(layout, config, tileEntry.map), boxes: [] };
    entries.unshift(entry);
    if (entries.length > MEMO_CONFIGS) entries.pop();
  }
  let box = entry.boxes.find((candidate): boolean => Object.is(candidate.x, x) && Object.is(candidate.y, y) && Object.is(candidate.width, width) && Object.is(candidate.height, height));
  if (box == null) {
    box = { x, y, width, height, laid: layoutSplitTree(entry.mapped.tree, { x, y, width, height }, entry.mapped.options) };
    entry.boxes.unshift(box);
    if (entry.boxes.length > MEMO_BOXES) entry.boxes.pop();
  }
  return { mapped: entry.mapped, laid: box.laid };
}

/** The footprints of a laid-out mapped tree, in reading order; a group with no active member shows nothing. */
export function footprintsOf(mapped: TilingSplitTree, laid: SplitLayout<TilingPaneKey>): Array<TilingLeafFootprint> {
  const footprints: Array<TilingLeafFootprint> = [];
  for (const [key, rect] of laid.panes) {
    const leafId: string | null = mapped.shown[key] ?? null;
    if (leafId != null) {
      footprints.push({ leafId, left: rect.x, top: rect.y, width: rect.width, height: rect.height });
    }
  }
  return footprints;
}
