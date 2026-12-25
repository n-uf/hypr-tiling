import {
  decideSplit,
  layoutSplitTree,
  masterCount,
  masterRatio,
  masterStack,
  type FixedLength,
  type LeastSize,
  type MasterOptions,
  type MaxSize,
  type MinLength,
  type Split,
  type SplitGeometry,
  type SplitLayout,
  type SplitOptions,
  type SplitDecision,
  type SplitSide,
} from "@n-uf/placement/tiling";
import {
  paneLeastSize,
  paneMaxSize,
  shownTileOf,
  tileSizingEntryForLayout,
  type FrozenTileSizingMap,
} from "./least-size";
import {
  bareCollapsedPinPx,
  crossAxisDimension,
  effectiveCrossPinPx,
  pinPx,
  pinnedFloorPx,
  resolveAlongAxisFloor,
  splitAxisDimension,
} from "./pane-sizing";
import type {
  TilingDimension,
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingMasterOrientation,
  TilingPaneFootprint,
  TilingSplitAxis,
  TilingSplitNode,
  TilingTileSizingSource,
} from "./types";

/** Host globals the development check reads: the engine compiles without the libraries that declare them. */
declare const console: { error(message: string): void };
declare const process: { readonly env?: { readonly NODE_ENV?: string } } | undefined;

/**
 * Canonical single-source leaf geometry — the ONE pass that resolves where every
 * pane sits, for rendering, hit-testing, footprints, overlays, candidate
 * derivation and directional focus.
 *
 * The arithmetic is `@n-uf/placement/tiling`'s split tree (`layoutSplitTree`,
 * `masterStack`). This module is the adapter: it maps a `TilingLayoutNode` onto
 * placement's `Split` and answers placement's per-split questions from the
 * tree's own data.
 *
 * - A pane is a slot (a leaf, or a group shown by its active member), keyed by
 *   its place in reading order, so a tree that repeats a leaf id keeps every
 *   occurrence. A split carries an id (its place in reading order, mapped back
 *   to its own id in the results), its axis (`horizontal` → `"x"`), ratio and
 *   own gap. A master split carries its count and side and NO gap: the master
 *   arrangement reads the layout's gap only.
 * - `fixed`: a child's px pin along the split (`pinPx`), kept for a collapsed
 *   leaf (its title bar). Placement decides what it gets: a kept length is
 *   exact, a pin gives way as far as its sibling needs. A static child with no
 *   usable pin reports none, so the split is decided by its ratio.
 * - `fixedAcross`: a child's px pin across the split; placement cuts it to the
 *   cross extent.
 * - `floor`: each node's own floor. A pane (a leaf, a group, a master split):
 *   its resize floor by `resolveAlongAxisFloor`'s precedence, at least 1 px; a
 *   "chrome" floor takes the 5–95% net off. A split: none, with the net off:
 *   placement adds the need of what it holds.
 *
 * Callbacks answer by pane key and split id, never by object identity: a drop
 * judged by placement copies nodes and makes splits with no id (a new split has
 * no sizing and no floors of its own).
 */

/** @internal */
export interface TilingLeafFootprint extends TilingPaneFootprint {
  leafId: string;
}

// ============================================================================
// The mapping onto placement's split tree
// ============================================================================

/** A pane of the mapped split tree: its slot's place in reading order. @internal */
export type TilingPaneKey = number;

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
    const id: string = splitIdOf(node);
    const master: boolean = node.layoutMode === "master";
    const split: { id: string; a: Split<K>; b: Split<K>; axis: "x" | "y"; ratio: number; gap?: number; master?: MasterOptions } = {
      id,
      a: map(node.first),
      b: map(node.second),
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
function layOut(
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
function footprintsOf(mapped: TilingSplitTree, laid: SplitLayout<TilingPaneKey>): Array<TilingLeafFootprint> {
  const footprints: Array<TilingLeafFootprint> = [];
  for (const [key, rect] of laid.panes) {
    const leafId: string | null = mapped.shown[key] ?? null;
    if (leafId != null) {
      footprints.push({ leafId, left: rect.x, top: rect.y, width: rect.width, height: rect.height });
    }
  }
  return footprints;
}

// ============================================================================
// Master / stack
// ============================================================================

/** Resolved master/stack parameters for a `layoutMode: "master"` split. @internal */
export interface MasterStackParams {
  /** Number of slots in the master area, clamped to `[1, slotCount]`. */
  count: number;
  orientation: TilingMasterOrientation;
  /** Master-area fraction along the orientation's primary axis, clamped `[0.05, 0.95]`. */
  ratio: number;
}

/**
 * The ordered list of master/stack SLOTS under a subtree — the descendant
 * non-split nodes (leaves and groups) in reading order. Nested split structure
 * is flattened: a `layoutMode: "master"` split lays its descendant slots out as
 * a FLAT list (the Hyprland master layout is a flat window list, not a tree).
 * The binary structure still defines slot membership + order + identity and the
 * reducers still operate on it.
 * @internal
 */
export function collectMasterSlots(node: TilingLayoutNode): ReadonlyArray<TilingLayoutNode> {
  if (node.kind === "leaf" || node.kind === "group") {
    return [node];
  }
  return [...collectMasterSlots(node.first), ...collectMasterSlots(node.second)];
}

/**
 * The representative leaf id of a slot — the id its single footprint is keyed by
 * (and the id the renderer focuses / hit-tests). A leaf is itself; a group
 * resolves to its active member id; a split slot (never produced: slots are
 * flattened to non-splits) falls back to its first descendant leaf.
 * @internal
 */
export function slotRepresentativeLeafId(node: TilingLayoutNode): string {
  if (node.kind === "leaf") {
    return node.id;
  }
  if (node.kind === "group") {
    return node.activeMemberId;
  }
  return slotRepresentativeLeafId(node.first);
}

/**
 * Resolve a master split's parameters by placement's own master clamps: the
 * count rounded and kept within `[1, slotCount]` (NaN is 1, `masterCount`), the
 * ratio clamped to `[0.05, 0.95]` (not finite: 0.5, `masterRatio`), so the
 * params agree with the master layout `layoutSplitTree` draws. @internal
 */
export function resolveMasterParams(node: TilingSplitNode, slotCount: number): MasterStackParams {
  return {
    count: masterCount(node.masterCount, slotCount),
    orientation: node.masterOrientation ?? "left",
    ratio: masterRatio(node.ratio),
  };
}

/**
 * Master/stack geometry: placement's `masterStack`
 * over the ordered `slots` — `params.count` master tiles in a master area of
 * `params.ratio` of the extent less one gap (`config.gapPx`, never the handle),
 * the rest in a stack, each area divided equally with gaps. Left and right make
 * the areas columns, top and bottom rows; right and bottom put the stack first.
 * With no stack all slots fill the container. Each slot then resolves its own
 * footprint (a group shows its active member). `masterStack` re-normalises
 * `params` itself: the count is rounded and kept within `[1, slotCount]` (NaN
 * is 1) and the ratio clamped to `[0.05, 0.95]` (not finite: 0.5), so params
 * from `resolveMasterParams` pass through unchanged.
 * @internal
 */
export function resolveMasterStackFootprints(
  slots: ReadonlyArray<TilingLayoutNode>,
  left: number,
  top: number,
  width: number,
  height: number,
  config: TilingLayoutConfig,
  params: MasterStackParams,
): ReadonlyArray<TilingLeafFootprint> {
  const rects = masterStack(
    slots.map((_slot: TilingLayoutNode, index: number): number => index),
    { x: left, y: top, width, height },
    { gap: config.gapPx, ratio: params.ratio, count: params.count, side: params.orientation },
  );
  return [...rects].flatMap(([index, rect]): ReadonlyArray<TilingLeafFootprint> =>
    collectLeafFootprints(slots[index] as TilingLayoutNode, rect.x, rect.y, rect.width, rect.height, config),
  );
}

/**
 * A slot box as CSS lengths: `left` / `width` resolve against the container's
 * width, `top` / `height` against its height. @internal
 */
export interface TilingCssFootprint {
  left: string;
  top: string;
  width: string;
  height: string;
}

// Probe sizes for `resolveMasterStackCssFootprints`: large enough that no
// `Math.max(0, …)` clamp in the resolver is reached.
const CSS_PROBE_BASE_PX: number = 10_000;
const CSS_PROBE_STEP_PX: number = 10_000;
const CSS_PROBE_CHECK_PX: number = 37_000;

function cssLength(perPx: number, offsetPx: number): string {
  const percent: number = Math.round(perPx * 100 * 1e4) / 1e4;
  const px: number = Math.round(offsetPx * 1e3) / 1e3;
  if (percent === 0) {
    return `${px}px`;
  }
  if (px === 0) {
    return `${percent}%`;
  }
  return `calc(${percent}% ${px < 0 ? "-" : "+"} ${Math.abs(px)}px)`;
}

/**
 * Master/stack slot boxes as CSS lengths, for a container that has no measured
 * size yet (server render, hydration). Each edge `resolveMasterStackFootprints`
 * returns is linear in one container dimension (`a * size + b`), so
 * `calc(a * 100% + b px)` lands on the same box once the container has a size:
 * a prerendered master layout paints at its real geometry and does not move
 * when it is measured. Keyed by slot representative leaf id, like the px
 * footprints. Null when a box is not linear in the container size (the
 * resolver has no such case today; this keeps a future floor from producing
 * wrong CSS).
 * @internal
 */
export function resolveMasterStackCssFootprints(
  slots: ReadonlyArray<TilingLayoutNode>,
  config: TilingLayoutConfig,
  params: MasterStackParams,
): ReadonlyMap<string, TilingCssFootprint> | null {
  const resolveAt = (widthPx: number, heightPx: number): ReadonlyMap<string, TilingPaneFootprint> =>
    footprintsByLeafId(resolveMasterStackFootprints(slots, 0, 0, widthPx, heightPx, config, params));
  const base: number = CSS_PROBE_BASE_PX;
  const step: number = CSS_PROBE_STEP_PX;
  const check: number = CSS_PROBE_CHECK_PX;
  const atBase = resolveAt(base, base);
  const wider = resolveAt(base + step, base);
  const taller = resolveAt(base, base + step);
  const atCheck = resolveAt(check, check);
  const result: Map<string, TilingCssFootprint> = new Map<string, TilingCssFootprint>();
  for (const [leafId, box] of atBase) {
    const boxWider: TilingPaneFootprint | undefined = wider.get(leafId);
    const boxTaller: TilingPaneFootprint | undefined = taller.get(leafId);
    const boxCheck: TilingPaneFootprint | undefined = atCheck.get(leafId);
    if (boxWider == null || boxTaller == null || boxCheck == null) {
      return null;
    }
    const edge = (key: keyof TilingPaneFootprint, alongWidth: boolean): string | null => {
      const grown: TilingPaneFootprint = alongWidth ? boxWider : boxTaller;
      const crossGrown: TilingPaneFootprint = alongWidth ? boxTaller : boxWider;
      if (Math.abs(crossGrown[key] - box[key]) > 0.001) {
        return null; // depends on the other dimension
      }
      const slope: number = (grown[key] - box[key]) / step;
      const offset: number = box[key] - slope * base;
      if (Math.abs(slope * check + offset - boxCheck[key]) > 0.001) {
        return null; // not linear
      }
      return cssLength(slope, offset);
    };
    const left: string | null = edge("left", true);
    const width: string | null = edge("width", true);
    const top: string | null = edge("top", false);
    const height: string | null = edge("height", false);
    if (left == null || width == null || top == null || height == null) {
      return null;
    }
    result.set(leafId, { left, top, width, height });
  }
  return result;
}

/**
 * Every shown leaf's footprint in the box `left`/`top`/`width`/`height`, in
 * reading order (placement's `layoutSplitTree` over the mapped tree): a binary
 * split puts the middle of its gutter (gap + handle) at `ratio` of its extent,
 * after its floors, unless a static child's pin decides; a master split lays its
 * slots out as master and stack; a group shows its active member only (inactive
 * members have no footprint, so they are never hit-tested / overlaid).
 * @internal
 */
export function collectLeafFootprints(
  node: TilingLayoutNode,
  left: number,
  top: number,
  width: number,
  height: number,
  config: TilingLayoutConfig,
  tiles?: TilingTileSizingSource,
): ReadonlyArray<TilingLeafFootprint> {
  const { mapped, laid } = layOut(node, left, top, width, height, config, tiles);
  return footprintsOf(mapped, laid);
}

// ============================================================================
// Public (engine entry): the layout's geometry in px, by the renderer's own math
// ============================================================================

/**
 * A rect in CSS px: `x` / `y` are its top-left corner in the container's coordinates.
 */
export interface TilingRect {
  /** Left edge, CSS px */
  x: number;
  /** Top edge, CSS px */
  y: number;
  /** CSS px, never negative */
  width: number;
  /** CSS px, never negative */
  height: number;
}

/** A split as laid out: its box and the ratio in effect (see {@link resolveLayoutGeometry}). */
export interface TilingSplitGeometry {
  /** The box the split divides */
  rect: TilingRect;
  /**
   * The ratio in effect: where a binary split's boundary sits (the middle of the gutter) as a share of its extent, as
   * placement decided it (the stored ratio within its sides' needs, a squeeze in proportion to them, or where a pinned
   * or kept side puts it); a master split's master-area share of its extent less one gap
   */
  ratio: number;
}

/** The px geometry of a layout tree in a container (see {@link resolveLayoutGeometry}). */
export interface TilingLayoutGeometry {
  /** Each shown leaf's rect, keyed by leaf id (a group: its active member's), in reading order */
  leaves: ReadonlyMap<string, TilingRect>;
  /** Each laid-out split's box and the ratio in effect, keyed by split id (unique ids: a repeated id keeps the last) */
  splits: ReadonlyMap<string, TilingSplitGeometry>;
}

const toRect = (box: TilingPaneFootprint): TilingRect => ({ x: box.left, y: box.top, width: box.width, height: box.height });

/**
 * Where every pane of `layout` sits in `container`, in CSS px: the renderer's own leaf geometry (the one pass that
 * also drives hit-testing, overlays and directional focus), so a host that places windows by it lands exactly where
 * the renderer would.
 *
 * - A binary split is decided by placement (`decideSplit`): its first child gets `ratio` of the extent less half the
 *   gutter (`gapPx` + `handleSizePx`, a split's own `gapPx` first) and its second child the rest less the other half,
 *   with the stored ratio moved as far as each side needs. A side's need is its floor, or for a nested split the needs
 *   of what it holds plus its gutters. Where both needs fit, each side gets at least its need exactly; where they
 *   don't, both are squeezed in proportion to them. Under the default `resizeFloor: "chrome"` a pane's floor is the
 *   collapsed title bar (`collapsedExtentPx`) and the 5–95% net is off; for a minimum pane size pass
 *   `resizeFloor: "body"` with `minPaneSizePx` (a leaf's `minBBoxPx` and a split's `minPaneSizePx` win over it), and
 *   the 5–95% net applies. A pane's floor is at least 1 px.
 * - A child pinned along the split (`sizing` with a px size) takes its pin, giving way only as far as its sibling
 *   needs; a collapsed child keeps its title bar exactly (two collapsed siblings leave the room between them empty). A
 *   child pinned across the split takes its pin, cut to the split's box.
 * - A `layoutMode: "master"` split lays its descendants out as a flat list: `masterCount` tiles in a master area of
 *   `ratio` (clamped 0.05–0.95) of the extent less one gap, the rest in a stack, each area divided equally with
 *   gaps. Its nested splits are not reported.
 * - A group shows its active member in the whole slot.
 * - Nothing is rounded: rects are fractional px, as the renderer lays them out. A split box narrower than its gutter
 *   gives both sides zero size (never negative), inside the box.
 *
 * `splits` reports each laid-out split once, with its box and the ratio in effect (a static child's boundary as a
 * ratio of the extent).
 */
export function resolveLayoutGeometry(
  layout: TilingLayoutNode,
  container: TilingRect,
  config: TilingLayoutConfig,
  tiles?: TilingTileSizingSource,
): TilingLayoutGeometry {
  const { mapped, laid } = layOut(layout, container.x, container.y, container.width, container.height, config, tiles);
  const leaves: Map<string, TilingRect> = new Map<string, TilingRect>(
    footprintsOf(mapped, laid).map((footprint: TilingLeafFootprint): [string, TilingRect] => [footprint.leafId, toRect(footprint)]),
  );
  const splits: Map<string, TilingSplitGeometry> = new Map<string, TilingSplitGeometry>();
  for (const [mappedId, geometry] of laid.splits) {
    const split: TilingSplitNode | undefined = mapped.splits.get(mappedId);
    if (split != null) {
      splits.set(split.id, { rect: { ...geometry.rect }, ratio: geometry.ratio });
    }
  }
  return { leaves, splits };
}

/**
 * One binary split of a layout as placement decided it: its geometry (box, ratio in effect, step, needs) and its two
 * sides as `decideSplit` reads them. @internal
 */
export interface TilingSplitDecisionInputs {
  readonly split: TilingSplitNode;
  readonly geometry: SplitGeometry;
  readonly a: SplitSide;
  readonly b: SplitSide;
}

/**
 * Every binary split of `layout` in `container` (master splits aside), keyed by split id, from one placement layout:
 * the split's geometry and its two sides, each with its need as the layout measured it (`SplitGeometry.needs`), its
 * net and its fixed length ({@link splitSidesOf}). A host that decides a split at a candidate ratio (a divider drag)
 * calls placement's `decideSplit` with these sides: a need is the subtree's and does not depend on the box. A split as
 * the layout drew it is {@link layoutSplitDecisions}'. A repeated split id keeps the one laid out last.
 * @internal
 */
export function layoutDecisions(
  layout: TilingLayoutNode,
  container: TilingRect,
  config: TilingLayoutConfig,
  tiles?: TilingTileSizingSource,
): ReadonlyMap<string, TilingSplitDecisionInputs> {
  const { mapped, laid } = layOut(layout, container.x, container.y, container.width, container.height, config, tiles);
  const out: Map<string, TilingSplitDecisionInputs> = new Map<string, TilingSplitDecisionInputs>();
  for (const [mappedId, geometry] of laid.splits) {
    const split: TilingSplitNode | undefined = mapped.splits.get(mappedId);
    if (split == null || split.layoutMode === "master" || geometry.needs == null) continue;
    const sides = splitSidesOf(split, config, geometry.needs, tiles, geometry.caps);
    out.set(split.id, { split, geometry, a: sides.a, b: sides.b });
  }
  return out;
}

/**
 * A binary split's two sides with their needs and caps, as `decideSplit` reads them for this split wherever it is drawn:
 * a need and cap are the subtree's own (they do not depend on the box or on what lies above the split), so the split is
 * laid out alone in an empty box, from the memo after the first call. The renderer decides each split it draws with these.
 * @internal
 */
export function splitDecisionSides(
  split: TilingSplitNode,
  config: TilingLayoutConfig,
  tiles?: TilingTileSizingSource,
): { a: SplitSide; b: SplitSide } {
  if (split.layoutMode === "master") return splitSidesOf(split, config, undefined, tiles);
  // The root split is mapped first: its id is "0", whatever ids the splits under it repeat.
  const geometry: SplitGeometry | undefined = layOut(split, 0, 0, 0, 0, config, tiles).laid.splits.get("0");
  return splitSidesOf(split, config, geometry?.needs ?? undefined, tiles, geometry?.caps);
}

/**
 * Every binary split of `layout` in `container` as placement's layout decided it (with `min` and `max`), keyed by split
 * id: the lengths of its two sides (the extent of each child's box along the split), the ratio in effect, the step and
 * whether it has a divider. No `decideSplit` of our own: what is drawn is what the layout laid out. Master splits are left out.
 * @internal
 */
export function layoutSplitDecisions(
  layout: TilingLayoutNode,
  container: TilingRect,
  config: TilingLayoutConfig,
  tiles?: TilingTileSizingSource,
): ReadonlyMap<string, SplitDecision> {
  const { mapped, laid } = layOut(layout, container.x, container.y, container.width, container.height, config, tiles);
  const idOf: Map<TilingLayoutNode, string> = new Map<TilingLayoutNode, string>();
  for (const [mappedId, node] of mapped.splits) idOf.set(node, mappedId);
  const keyOf: Map<TilingLayoutNode, TilingPaneKey> = new Map<TilingLayoutNode, TilingPaneKey>();
  mapped.slots.forEach((slot: TilingLeafNode | TilingGroupNode, key: number): void => void keyOf.set(slot, key));
  const boxOf = (node: TilingLayoutNode): { readonly width: number; readonly height: number } | undefined => {
    if (node.kind !== "split") {
      const key: TilingPaneKey | undefined = keyOf.get(node);
      return key == null ? undefined : laid.panes.get(key);
    }
    const id: string | undefined = idOf.get(node);
    return id == null ? undefined : laid.splits.get(id)?.rect;
  };
  const out: Map<string, SplitDecision> = new Map<string, SplitDecision>();
  for (const [mappedId, geometry] of laid.splits) {
    const split: TilingSplitNode | undefined = mapped.splits.get(mappedId);
    if (split == null || split.layoutMode === "master") continue;
    const first = boxOf(split.first);
    const second = boxOf(split.second);
    if (first == null || second == null) continue;
    const along = (box: { readonly width: number; readonly height: number }): number => (split.axis === "horizontal" ? box.width : box.height);
    out.set(split.id, { a: along(first), b: along(second), ratio: geometry.ratio, step: geometry.step, divider: geometry.divider != null });
  }
  return out;
}

/** How often a drawn split was decided alone from its sides, by the step that decided it (development only; see {@link drawnSplitDecision}). */
const ALONE: Map<string, number> = new Map<string, number>();

/** The ids of the splits behind each count of {@link ALONE}, by the same key (development only). */
const ALONE_IDS: Map<string, Set<string>> = new Map<string, Set<string>>();

/** The splits decided alone since the last reset, by step. @internal */
export function drawnSplitsDecidedAlone(): Readonly<Record<string, number>> {
  return Object.fromEntries(ALONE);
}

/** The ids of the splits decided alone since the last reset, sorted, by the same keys as {@link drawnSplitsDecidedAlone}. @internal */
export function drawnSplitIdsDecidedAlone(): Readonly<Record<string, ReadonlyArray<string>>> {
  return Object.fromEntries([...ALONE_IDS].map(([key, ids]: [string, Set<string>]): [string, string[]] => [key, [...ids].sort()]));
}

/** Forget the counts of {@link drawnSplitsDecidedAlone} and the ids of {@link drawnSplitIdsDecidedAlone}. @internal */
export function resetDrawnSplitsDecidedAlone(): void {
  ALONE.clear();
  ALONE_IDS.clear();
}

/**
 * The decision a split is drawn with: the layout's (placement's, with `min`), read where the split is drawn at the box
 * the layout gave it (`laid`: the fold plan's for a kept split, else a layout of the tree at the viewport), or else
 * placement's `decideSplit` of the split alone, from its stored ratio and its sides.
 *
 * **A split that is seen and measured is drawn from the layout's decision. The renderer decides alone only before the
 * viewport is measured, for a split that is not seen, or for a split on the way to a maximized pane, which draws no
 * sides of its own.**
 *
 * **The layout's is used** where its two sides and the gutter fill the box the split is drawn in, and for a split with
 * no room or with two kept lengths whatever the box (they do not depend on it). Anything else is **decided alone**.
 *
 * **What puts a split that is seen and measured on this path.** Over the suites, 218 splits were decided alone while
 * seen and measured; every one is on the way to a maximized pane (`onMaximizePath`), none has a fold plan entry
 * (`kept`), and all but a handful are on the ratio step. The renderer draws such a split's sides at the *rest* box the
 * parent passes down (what the node had before the maximize; under a fold config, the fold plan's open box or preview),
 * not at the box the layout gave the split, so the layout's sides never fill it. The split draws nothing of its own
 * there: the side holding the maximized pane takes the whole box and the other is hidden; its decision only sizes the
 * rest boxes of what the maximized pane covers. Routing those splits through the layout's decision whatever the box was
 * tried and breaks "a maximize moves no pane widths: ... a folded layout", because under a fold the rest widths are the
 * fold plan's, which has no entry for a split on that path; so they stay on this path and are counted apart
 * (`maximize path <step>`), not checked as seen.
 *
 * **What a split decided alone reads, and why it is not a second path for the least size.** Placement reads a pane's
 * least size (`SplitSide.least`) in exactly one step of `decideSplit`: a fixed length that is *not kept* decides the
 * split (step `fixed`: the length is honoured only after the sibling has its least size). The other steps (no room, a
 * kept length, the ratio, a squeeze) never read it. The sides here carry no `least`, so a split decided alone is the
 * layout's wherever it stays off the `fixed` step. Where it lands on `fixed` it would read no least size where the
 * layout reads one: `readsLeast` is true, and development builds say so (once per split id) for a split that is seen
 * and not on the way to a maximized pane. A split in a subtree that is not seen (`shown` false: a fold's folded side, a
 * group's inactive tab, what a maximized pane covers) draws nothing anyone sees, so its decision is not checked
 * (counted apart, `hidden <step>`); nor is one drawn before the viewport is measured (`measured` false: the sides are
 * empty, nothing to read, `unmeasured <step>`). The suites count every split decided alone by kind and step and
 * require none seen, measured and off that path (`split-drawn.test.tsx`), and `drawn-split-decision.test.ts` shows the
 * other steps read no `least` and that this one does.
 * @internal
 */
export function drawnSplitDecision(input: {
  readonly splitId: string;
  readonly laid: SplitDecision | undefined;
  readonly extentPx: number;
  readonly gutterPx: number;
  readonly storedRatio: unknown;
  readonly measured: boolean;
  /** False where the subtree the split is in is not seen. */
  readonly shown: boolean;
  /** True for a split on the way to the maximized pane: it draws no sides of its own; its sides are sized at rest, not in the box it is drawn in. */
  readonly onMaximizePath: boolean;
  readonly a: SplitSide;
  readonly b: SplitSide;
}): { readonly decision: SplitDecision; readonly source: "layout" | "alone"; readonly readsLeast: boolean } {
  const { laid } = input;
  if (laid != null && (laid.step === "no-room" || laid.step === "kept" || Math.abs(laid.a + laid.b + input.gutterPx - input.extentPx) < 0.01)) {
    return { decision: laid, source: "layout", readsLeast: false };
  }
  const decision: SplitDecision = decideSplit(input.extentPx, input.gutterPx, storedRatio(input.storedRatio), input.measured ? input.a : {}, input.measured ? input.b : {});
  const readsLeast: boolean = decision.step === "fixed";
  if (typeof process !== "undefined" && process.env != null && process.env.NODE_ENV !== "production") {
    const key: string = `${input.shown ? "" : "hidden "}${input.onMaximizePath ? "maximize path " : ""}${input.measured ? "" : "unmeasured "}${decision.step}`;
    ALONE.set(key, (ALONE.get(key) ?? 0) + 1);
    const ids: Set<string> = ALONE_IDS.get(key) ?? new Set<string>();
    ids.add(input.splitId);
    ALONE_IDS.set(key, ids);
    if (readsLeast && input.shown && !input.onMaximizePath && !REPORTED_ALONE.has(input.splitId)) {
      REPORTED_ALONE.add(input.splitId);
      // A development check: a split seen must not be decided alone where the layout would read a least size.
      console.error(
        `[hypr-tiling] split "${input.splitId}" is decided alone on a fixed length: the layout reads a least size there, this does not ` +
          `(layout: ${laid == null ? "none" : `${laid.step} ${laid.a} + ${laid.b}`}; box ${input.extentPx} less gutter ${input.gutterPx}; alone: ${decision.a} + ${decision.b}).`,
      );
    }
  }
  return { decision, source: "alone", readsLeast };
}

/** The split ids already reported by {@link drawnSplitDecision}. */
const REPORTED_ALONE: Set<string> = new Set<string>();

/** Each shown leaf's rect in `container`, in CSS px, keyed by leaf id: {@link resolveLayoutGeometry}'s `leaves`. */
export function resolveLeafRects(
  layout: TilingLayoutNode,
  container: TilingRect,
  config: TilingLayoutConfig,
  tiles?: TilingTileSizingSource,
): ReadonlyMap<string, TilingRect> {
  return resolveLayoutGeometry(layout, container, config, tiles).leaves;
}

const UNIT_SQUARE_MEMO: WeakMap<TilingLayoutNode, ReadonlyArray<TilingLeafFootprint>> = new WeakMap();

/**
 * The layout in a unit square, for topological directional-neighbor search
 * (`findLeafByDirection`), in reading order: the tree's halves. Every binary
 * split is laid out at 0.5 with no gap, no floor and no fixed length; a master
 * split keeps its stored master ratio (placement's master clamp). Directional
 * focus is purely positional (centers + axis overlap), so it reads the tree's
 * shape, not any size: px floors and pins mean nothing in a 1-unit box.
 * @internal
 */
export function collectNormalizedLeafFootprints(node: TilingLayoutNode): ReadonlyArray<TilingLeafFootprint> {
  const known: ReadonlyArray<TilingLeafFootprint> | undefined = UNIT_SQUARE_MEMO.get(node);
  if (known != null) return known;
  const shown: Array<string | null> = [];
  const keyOf = (slot: TilingLeafNode | TilingGroupNode): TilingPaneKey => {
    shown.push(
      slot.kind === "leaf"
        ? slot.id
        : slot.members.some((member: TilingLeafNode): boolean => member.id === slot.activeMemberId)
          ? slot.activeMemberId
          : null,
    );
    return shown.length - 1;
  };
  let splitCount: number = 0;
  const halves = (split: Split<TilingPaneKey>): Split<TilingPaneKey> => {
    if ("pane" in split) return split;
    const { gap: _gap, ...rest } = split;
    return { ...rest, a: halves(split.a), b: halves(split.b), ratio: split.master == null ? 0.5 : split.ratio };
  };
  const tree: Split<TilingPaneKey> = halves(mapLayoutToSplit<TilingPaneKey>(node, keyOf, (): string => String(splitCount++)));
  const laid: SplitLayout<TilingPaneKey> = layoutSplitTree(tree, { x: 0, y: 0, width: 1, height: 1 });
  const footprints: Array<TilingLeafFootprint> = [];
  for (const [key, rect] of laid.panes) {
    const leafId: string | null = shown[key] ?? null;
    if (leafId != null) footprints.push({ leafId, left: rect.x, top: rect.y, width: rect.width, height: rect.height });
  }
  UNIT_SQUARE_MEMO.set(node, footprints);
  return footprints;
}

/** @internal */
export function footprintsByLeafId(
  footprints: ReadonlyArray<TilingLeafFootprint>,
): ReadonlyMap<string, TilingPaneFootprint> {
  return new Map<string, TilingPaneFootprint>(
    footprints.map((footprint: TilingLeafFootprint): [string, TilingPaneFootprint] => [
      footprint.leafId,
      {
        left: footprint.left,
        top: footprint.top,
        width: footprint.width,
        height: footprint.height,
      },
    ]),
  );
}

const FOOTPRINT_DELTA_EPSILON_PX: number = 0.5;

/** @internal */
export function isFootprintChanged(previous: TilingPaneFootprint, next: TilingPaneFootprint): boolean {
  return (
    Math.abs(previous.left - next.left) > FOOTPRINT_DELTA_EPSILON_PX ||
    Math.abs(previous.top - next.top) > FOOTPRINT_DELTA_EPSILON_PX ||
    Math.abs(previous.width - next.width) > FOOTPRINT_DELTA_EPSILON_PX ||
    Math.abs(previous.height - next.height) > FOOTPRINT_DELTA_EPSILON_PX
  );
}
