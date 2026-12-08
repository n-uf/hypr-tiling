/**
 * The layout repair and the split model, as properties over seeded trees and sizes.
 *
 * - **The oracle** is a split's need, written here in plain arithmetic from the rules, not from placement's code:
 *   a pane's need is its resize floor (the `resolveAlongAxisFloor` chain, as the nearest split along the axis
 *   measures it), at least 1 px; a pane no split along the axis measures needs nothing; a split along the axis needs
 *   its two sides and its gutter (its own `gapPx`, else the config's, plus `handleSizePx`); a split across needs the
 *   larger of its sides; a collapsed pane's kept length is its need beside its own split; the 5 % net, where it
 *   applies, raises a split's need (see {@link oracleAlongParts}). "Fits" is then an equality: a split whose ratio
 *   decides it is laid out by its ratio exactly when its box is at least its need, and squeezed under it.
 * - Every property takes the code under test as a parameter ({@link Impl}: the repair, the drawn layout with each
 *   split's decision and sides, the ratio reader, and a split's sides laid out alone). A mutant arm runs the
 *   properties against stand-ins, each of which must fail at least one; the real code fails none, asserted last.
 * - Each property counts how often its interesting branch ran (fitting trees, squeezed splits, pins that give way,
 *   a box under its gutter...), and the suite asserts a floor on the ones that matter.
 */
import { afterAll, describe, expect, it } from "@jest/globals";
import {
  decideSplit,
  dropOnPane,
  layoutSplitTree,
  splitNeed,
  type LeastSize,
  type MinLength,
  type PaneRegion,
  type Split,
  type SplitDecision,
  type SplitOptions,
  type SplitSide,
  type SplitStep,
} from "@n-uf/placement/tiling";
import { CONFIGS, randomTree, seeded, tilesOf } from "./golden/cases";
import {
  assertLayoutIntegrity,
  buildDefaultDwindleLayout,
  fitSavedLayout,
  measureLayoutFillSlackPx,
  repairLayout,
  repairRatios,
  splitDepth,
} from "../engine/layout-normalize";
import { splitGutterPx } from "../engine/fold-layout";
import {
  collectLeafFootprints,
  layoutDecisions,
  mapLayoutToSplit,
  resolveLayoutGeometry,
  sizingSplitOptions,
  layoutSplitDecisions,
  splitDecisionSides,
  splitSidesOf,
  storedRatio,
} from "../engine/leaf-geometry";
import { paneLeastSize, shownTileOf } from "../engine/least-size";
import { createPersistedTilingLayout } from "../engine/persisted-layout";
import { createMemoryStorage } from "../engine/persisted-shared";
import { resolveAlongAxisFloor } from "../engine/pane-sizing";
import { growLeafToward, setLeafCollapsed, swapLeafTiles, updateSplitRatio } from "../engine/state";
import { repairWorkspaceSet } from "../engine/workspace-set";
import type {
  TilingDimension,
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingSplitAxis,
  TilingSplitNode,
} from "../engine/types";

// ── setup ─────────────────────────────────────────────────────────────────────

const SITE: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8 };
const CONFIG_LIST: ReadonlyArray<readonly [string, TilingLayoutConfig]> = [["site", SITE], ...Object.entries(CONFIGS)];
const SIZES: ReadonlyArray<readonly [number, number]> = [[1440, 900], [800, 1280], [390, 700], [320, 240], [240, 160]];
const SMALL: ReadonlyArray<readonly [number, number]> = [[320, 240], [240, 160]];
/** Sizes down to under every config's gutter (the site's is 22 px). */
const TINY: ReadonlyArray<readonly [number, number]> = [[97.5, 61.3], [30, 20], [12, 9], [4, 3], [0.5, 0.5]];
const LARGE: readonly [number, number] = [1440, 900];
/** The id a test fallback's root carries, so a swap to it shows. */
const SENTINEL_ID = "fallback-sentinel";

type Size = { readonly config: TilingLayoutConfig; readonly containerWidthPx: number; readonly containerHeightPx: number };
type Extra = { readonly expectedTileIds?: ReadonlyArray<string>; readonly fallbackLayout?: TilingLayoutNode };
type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
type Pane = TilingLeafNode | TilingGroupNode;

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const deepEqual = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const sizeOf = (config: TilingLayoutConfig, [w, h]: readonly [number, number]): Size => ({ config, containerWidthPx: w, containerHeightPx: h });
const boxOf = (size: Size): Rect => ({ x: 0, y: 0, width: size.containerWidthPx, height: size.containerHeightPx });
const TOL = 1e-6;

function leaves(node: TilingLayoutNode): TilingLeafNode[] {
  if (node.kind === "leaf") return [node];
  if (node.kind === "group") return [...node.members];
  return [...leaves(node.first), ...leaves(node.second)];
}
const hasMaster = (node: TilingLayoutNode): boolean =>
  node.kind === "split" && (node.layoutMode === "master" || hasMaster(node.first) || hasMaster(node.second));
const isBinary = (node: TilingLayoutNode): node is TilingSplitNode => node.kind === "split" && node.layoutMode !== "master";
/** The binary splits placement decides: every one not under a master split. */
const binarySplits = (node: TilingLayoutNode, out: TilingSplitNode[] = []): TilingSplitNode[] => {
  if (!isBinary(node)) return out;
  out.push(node);
  binarySplits(node.first, out);
  binarySplits(node.second, out);
  return out;
};
const tileIdsOf = (node: TilingLayoutNode): string[] => leaves(node).map((leaf) => leaf.tileId);
const collapsedCount = (node: TilingLayoutNode): number => leaves(node).filter((leaf) => leaf.collapsed === true).length;
const dimOf = (axis: TilingSplitAxis): TilingDimension => (axis === "horizontal" ? "width" : "height");
const axisOf = (dimension: TilingDimension): TilingSplitAxis => (dimension === "width" ? "horizontal" : "vertical");
const DIMS: ReadonlyArray<TilingDimension> = ["width", "height"];
const shownOf = (pane: Pane): string | null =>
  pane.kind === "leaf" ? pane.id : pane.members.some((member) => member.id === pane.activeMemberId) ? pane.activeMemberId : null;

/** A node's pin in `dimension`: static there with a finite px above 0, else null (read here, not through the engine). */
function pinOf(node: TilingLayoutNode, dimension: TilingDimension): number | null {
  if (node.sizing?.[dimension] !== "static") return null;
  const px = dimension === "width" ? node.sizing.widthPx : node.sizing.heightPx;
  return px != null && Number.isFinite(px) && px > 0 ? px : null;
}
/** A split's gutter: its own gap, else the config's, plus the handle. */
const gutterOf = (split: TilingSplitNode, config: TilingLayoutConfig): number =>
  Math.max(0, split.gapPx ?? config.gapPx) + Math.max(0, config.handleSizePx);

function mapSplits(node: TilingLayoutNode, f: (split: TilingSplitNode) => TilingSplitNode): TilingLayoutNode {
  if (node.kind !== "split") return node;
  return f({ ...node, first: mapSplits(node.first, f), second: mapSplits(node.second, f) });
}
function replaceLeaf(node: TilingLayoutNode, leafId: string, f: (leaf: TilingLeafNode) => TilingLeafNode): TilingLayoutNode {
  if (node.kind === "leaf") return node.id === leafId ? f(node) : node;
  if (node.kind === "group") return node;
  return { ...node, first: replaceLeaf(node.first, leafId, f), second: replaceLeaf(node.second, leafId, f) };
}
const withoutPin = (node: TilingLayoutNode, dimension: TilingDimension): TilingLayoutNode => {
  const { width, widthPx, height, heightPx } = node.sizing ?? {};
  const sizing = dimension === "width" ? { height, heightPx } : { width, widthPx };
  return { ...node, sizing: JSON.parse(JSON.stringify(sizing)) as TilingLeafNode["sizing"] } as TilingLayoutNode;
};

// ── the oracle ────────────────────────────────────────────────────────────────

const NET_SHARE = 0.05;

/**
 * A pane's own floor along `axis` as `split` measures it: its resize floor, at least 1 px, and for a pane pinned along
 * `axis` (a pin of at least 1 px) the smaller of that and its pin, its pin exactly where it is collapsed (placement
 * holds a pin no shorter than its side's need, so a pin under the floor is honoured only through the floor); and
 * whether its net is on.
 */
function paneFloorOf(pane: TilingLayoutNode, axis: TilingSplitAxis, split: TilingSplitNode, config: TilingLayoutConfig): { px: number; net: boolean } {
  const floor = resolveAlongAxisFloor(pane, axis, split.minPaneSizePx, config);
  const px = Math.max(floor.floorPx, 1);
  const pin = pinOf(pane, dimOf(axis));
  const counted = pin != null && pin >= 1 ? pin : null;
  // A collapsed pane's title bar is exact in the dimension it collapsed in; its pin in the other one is an ordinary pin.
  const collapsed = pane.kind === "leaf" && pane.collapsed === true && (pane.collapsedDimension ?? dimOf(axis)) === dimOf(axis);
  return { px: counted == null ? px : collapsed ? counted : Math.min(counted, px), net: !floor.isChromeFloor };
}

/** The need of `node` along `dimension`, measured by `measuring` (the nearest split above it along that axis, or none). */
function oracleNeed(node: TilingLayoutNode, dimension: TilingDimension, measuring: TilingSplitNode | null, config: TilingLayoutConfig): number {
  if (!isBinary(node)) return measuring == null ? 0 : paneFloorOf(node, axisOf(dimension), measuring, config).px;
  if (dimOf(node.axis) === dimension) return oracleAlongParts(node, config).need;
  return Math.max(oracleNeed(node.first, dimension, measuring, config), oracleNeed(node.second, dimension, measuring, config));
}
/** A collapsed leaf's kept length beside `split`: its pin along the split. */
const keptOf = (child: TilingLayoutNode, split: TilingSplitNode): number | null =>
  child.kind === "leaf" && child.collapsed === true ? pinOf(child, dimOf(split.axis)) : null;

/** One side of `split` as the rules read it: its need, its net, its fixed length. */
function oracleSide(child: TilingLayoutNode, split: TilingSplitNode, config: TilingLayoutConfig): SplitSide {
  const kept = keptOf(child, split);
  const need = kept ?? oracleNeed(child, dimOf(split.axis), split, config);
  // A kept side keeps the net on; a nested split takes it off; a pane keeps it unless its floor is the chrome floor.
  const net = kept != null ? true : isBinary(child) ? false : paneFloorOf(child, split.axis, split, config).net;
  const pin = pinOf(child, dimOf(split.axis));
  return pin == null ? { need, net } : { need, net, fixed: { length: pin, keep: child.kind === "leaf" && child.collapsed === true } };
}

/**
 * A split's need along its own axis. `plain` is its two sides' needs and its gutter. The 5 % net applies only where
 * no fixed or kept length leads the split (no side has a pin along it), both sides keep their net on (no chrome-floor
 * pane, no nested split), and 5 % of `plain`, less half the gutter, is above the smaller side's need: the need is then
 * the least extent where the larger side and the net's 5 % both fit, `(larger + g/2) / 0.95`.
 */
function oracleAlongParts(split: TilingSplitNode, config: TilingLayoutConfig): { a: SplitSide; b: SplitSide; g: number; led: boolean; plain: number; need: number; raised: boolean } {
  const a = oracleSide(split.first, split, config);
  const b = oracleSide(split.second, split, config);
  const g = gutterOf(split, config);
  const led = a.fixed != null || b.fixed != null;
  const lower = Math.min(a.need!, b.need!);
  const upper = Math.max(a.need!, b.need!);
  const plain = lower + upper + g;
  const raised = !led && a.net === true && b.net === true && NET_SHARE * plain - g / 2 > lower;
  return { a, b, g, led, plain, need: raised ? (upper + g / 2) / (1 - NET_SHARE) : plain, raised };
}
const oracleRoot = (tree: TilingLayoutNode, dimension: TilingDimension, config: TilingLayoutConfig): number => oracleNeed(tree, dimension, null, config);

/**
 * Every split pinned across its parent (not the root, not under a master split) whose pin is under its need in that
 * dimension: its panes are drawn in a box narrower than they need (a pin across is taken as it is; one along the parent
 * is held no shorter than the need). Returns the ids of those splits and of every split under them.
 */
function shortPinnedSplits(tree: TilingLayoutNode, config: TilingLayoutConfig): Set<string> {
  const out = new Set<string>();
  const visit = (node: TilingLayoutNode, measuring: Record<TilingDimension, TilingSplitNode | null>, short: boolean, parentAlong: TilingDimension | null): void => {
    if (!isBinary(node)) return;
    let inside = short;
    if (parentAlong != null) {
      for (const d of DIMS) {
        if (d === parentAlong) continue;
        const pin = pinOf(node, d);
        if (pin != null && pin < oracleNeed(node, d, measuring[d], config) - TOL) inside = true;
      }
    }
    if (inside) out.add(node.id);
    const next = { ...measuring, [dimOf(node.axis)]: node };
    visit(node.first, next, inside, dimOf(node.axis));
    visit(node.second, next, inside, dimOf(node.axis));
  };
  visit(tree, { width: null, height: null }, false, null);
  return out;
}
/** The tree's need fits the container on both axes. */
const fitsAtRoot = (tree: TilingLayoutNode, size: Size): boolean =>
  oracleRoot(tree, "width", size.config) <= size.containerWidthPx + 1e-9 && oracleRoot(tree, "height", size.config) <= size.containerHeightPx + 1e-9;
/** Every split fits: the root's need fits, and no split pinned across its parent is narrower than its need. */
const fitsEverywhere = (tree: TilingLayoutNode, size: Size): boolean =>
  fitsAtRoot(tree, size) && shortPinnedSplits(tree, size.config).size === 0;

// ── the layouts under test ────────────────────────────────────────────────────

/** A binary split as drawn: its box, the ratio in effect, the step that decided it, and the sides it was decided with. */
interface SplitRead {
  readonly node: TilingSplitNode;
  readonly rect: Rect;
  readonly ratio: number;
  readonly step: SplitStep;
  readonly divider: boolean;
  readonly a: SplitSide;
  readonly b: SplitSide;
}
interface Drawn {
  /** Each shown leaf's rect, by leaf id. */
  readonly leaves: ReadonlyMap<string, Rect>;
  /** Each binary split placement decides, by split id. */
  readonly splits: ReadonlyMap<string, SplitRead>;
  /** Every laid-out split's box (master splits too), by split id. */
  readonly boxes: ReadonlyMap<string, Rect>;
}
type Draw = (tree: TilingLayoutNode, size: Size) => Drawn;
type Repair = (tree: TilingLayoutNode, size: Size, extra?: Extra) => TilingLayoutNode;

/** The code under test. */
interface Impl {
  readonly repair: Repair;
  readonly draw: Draw;
  /** How a stored ratio is read for `decideSplit`. */
  readonly ratioOf: (raw: unknown) => number;
  /** A split's sides, laid out alone (the renderer's reader). */
  readonly sidesAlone: (split: TilingSplitNode, config: TilingLayoutConfig) => { a: SplitSide; b: SplitSide };
}

const realRepair: Repair = (tree, size, extra) => repairLayout(tree, { ...size, ...extra });
/** The engine's own layout: `resolveLayoutGeometry`'s rects and `layoutDecisions`' splits. */
const realDraw: Draw = (tree, size) => {
  const box = boxOf(size);
  const geometry = resolveLayoutGeometry(tree, box, size.config);
  const splits = new Map<string, SplitRead>();
  for (const [id, d] of layoutDecisions(tree, box, size.config)) {
    splits.set(id, { node: d.split, rect: d.geometry.rect, ratio: d.geometry.ratio, step: d.geometry.step, divider: d.geometry.divider != null, a: d.a, b: d.b });
  }
  return { leaves: geometry.leaves, splits, boxes: new Map([...geometry.splits].map(([id, s]) => [id, s.rect])) };
};
const REAL: Impl = { repair: realRepair, draw: realDraw, ratioOf: storedRatio, sidesAlone: splitDecisionSides };

type Tweak = (
  base: SplitOptions<number>,
  nodeOf: (child: Split<number>) => TilingLayoutNode | undefined,
  splitNodeOf: (split: Split<number>) => TilingSplitNode | undefined,
  config: TilingLayoutConfig,
) => SplitOptions<number>;

/** Placement's layout of the mapped tree, straight from `layoutSplitTree`, with the floor callback optionally changed. */
function laidWith(tree: TilingLayoutNode, size: Size, tweak?: Tweak): Drawn & { mapped: Split<number>; options: SplitOptions<number> } {
  const slots: Pane[] = [];
  const splitNodes = new Map<string, TilingSplitNode>();
  const mapped = mapLayoutToSplit<number>(
    tree,
    (slot) => slots.push(slot) - 1,
    (split) => {
      const id = String(splitNodes.size);
      splitNodes.set(id, split);
      return id;
    },
  );
  const nodeOf = (child: Split<number>): TilingLayoutNode | undefined =>
    "pane" in child ? slots[child.pane] : child.id !== undefined ? splitNodes.get(child.id) : undefined;
  const splitNodeOf = (split: Split<number>): TilingSplitNode | undefined => ("pane" in split || split.id === undefined ? undefined : splitNodes.get(split.id));
  // The oracle reads each pane's least size as the engine does (`min`): a pin that is not kept decides a split only up
  // to what its sibling's least size leaves.
  const least = paneLeastSize(tree, size.config);
  const min: LeastSize<number> = (key) => least(shownTileOf(slots[key]!));
  const base = sizingSplitOptions<number>(size.config, nodeOf, splitNodeOf, min);
  const options = tweak == null ? base : tweak(base, nodeOf, splitNodeOf, size.config);
  const laid = layoutSplitTree(mapped, boxOf(size), options);
  const leafRects = new Map<string, Rect>();
  for (const [key, rect] of laid.panes) {
    const shown = shownOf(slots[key]!);
    if (shown != null) leafRects.set(shown, rect);
  }
  const splits = new Map<string, SplitRead>();
  const boxes = new Map<string, Rect>();
  for (const [id, geometry] of laid.splits) {
    const node = splitNodes.get(id)!;
    boxes.set(node.id, geometry.rect);
    if (!isBinary(node) || geometry.needs == null) continue;
    const sides = splitSidesOf(node, size.config);
    splits.set(node.id, {
      node,
      rect: geometry.rect,
      ratio: geometry.ratio,
      step: geometry.step,
      divider: geometry.divider != null,
      a: { ...sides.a, need: geometry.needs[0] },
      b: { ...sides.b, need: geometry.needs[1] },
    });
  }
  return { leaves: leafRects, splits, boxes, mapped, options };
}

/**
 * How a walk draws one split: its decision, where its second side starts with no room, and a pin across. A split's
 * decision is the layout's (`laid`, from `layoutSplitDecisions`) where the walk's box has the layout's extent: a pin
 * that decides it reads the siblings' least sizes, which only the layout call has. Where the extent is another one (a
 * stand-in that changed a box above), it is decided again from the sides with `decideSplit`.
 */
interface WalkRules {
  readonly decide: (extent: number, gutter: number, ratio: number, a: SplitSide, b: SplitSide, laid: SplitDecision | undefined) => SplitDecision;
  readonly noRoomStart: (origin: number, extent: number, gutter: number) => number;
  readonly across: (pin: number | null, cross: number) => number;
}
const PLACEMENT_RULES: WalkRules = {
  decide: (extent, gutter, ratio, a, b, laid) => laid ?? decideSplit(extent, gutter, ratio, a, b),
  noRoomStart: (origin, extent) => origin + Math.max(0, extent),
  across: (pin, cross) => (pin != null && pin < cross ? pin : cross),
};

/** A split's two child boxes from its decision, as placement places them. */
function childBoxes(split: TilingSplitNode, rect: Rect, d: SplitDecision, gutter: number, rules: WalkRules): [Rect, Rect] {
  const x = split.axis === "horizontal";
  const extent = x ? rect.width : rect.height;
  const origin = x ? rect.x : rect.y;
  const cross = x ? rect.height : rect.width;
  const crossDim: TilingDimension = x ? "height" : "width";
  const acrossA = rules.across(pinOf(split.first, crossDim), cross);
  const acrossB = rules.across(pinOf(split.second, crossDim), cross);
  const startB = d.step === "no-room" ? rules.noRoomStart(origin, extent, gutter) : d.step === "ratio" ? origin + extent * d.ratio + gutter / 2 : origin + d.a + gutter;
  return x
    ? [{ x: rect.x, y: rect.y, width: d.a, height: acrossA }, { x: startB, y: rect.y, width: d.b, height: acrossB }]
    : [{ x: rect.x, y: rect.y, width: acrossA, height: d.a }, { x: rect.x, y: startB, width: acrossB, height: d.b }];
}

/**
 * A walk that draws the tree split by split, each decided again from the sides `layoutDecisions` gives (a master
 * split as the engine lays it out). With placement's rules it draws `resolveLayoutGeometry`'s rects (asserted in X);
 * the stand-ins change one rule.
 */
function walkWith(rules: WalkRules): Draw {
  return (tree, size) => {
    const sides = layoutDecisions(tree, boxOf(size), size.config);
    const decided = layoutSplitDecisions(tree, boxOf(size), size.config);
    const leafRects = new Map<string, Rect>();
    const splits = new Map<string, SplitRead>();
    const boxes = new Map<string, Rect>();
    const visit = (node: TilingLayoutNode, rect: Rect): void => {
      if (node.kind !== "split") {
        const shown = shownOf(node);
        if (shown != null) leafRects.set(shown, rect);
        return;
      }
      boxes.set(node.id, rect);
      if (node.layoutMode === "master") {
        for (const f of collectLeafFootprints(node, rect.x, rect.y, rect.width, rect.height, size.config)) {
          leafRects.set(f.leafId, { x: f.left, y: f.top, width: f.width, height: f.height });
        }
        return;
      }
      const s = sides.get(node.id)!;
      const extent = node.axis === "horizontal" ? rect.width : rect.height;
      const gutter = gutterOf(node, size.config);
      const laidExtent = node.axis === "horizontal" ? s.geometry.rect.width : s.geometry.rect.height;
      const d = rules.decide(extent, gutter, storedRatio(node.ratio), s.a, s.b, Math.abs(laidExtent - extent) <= 1e-9 ? decided.get(node.id) : undefined);
      splits.set(node.id, { node, rect, ratio: d.ratio, step: d.step, divider: d.divider, a: s.a, b: s.b });
      const [first, second] = childBoxes(node, rect, d, gutter, rules);
      visit(node.first, first);
      visit(node.second, second);
    };
    visit(tree, boxOf(size));
    return { leaves: leafRects, splits, boxes };
  };
}

// ── inputs ────────────────────────────────────────────────────────────────────

interface Case {
  readonly name: string;
  readonly tree: TilingLayoutNode;
  readonly size: Size;
  readonly extra?: Extra;
}
interface TreeCase {
  readonly name: string;
  readonly tree: TilingLayoutNode;
  readonly config: TilingLayoutConfig;
}

const ODD_RATIOS: ReadonlyArray<unknown> = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, null, true, "0.3", "0.9", 1.4, -0.2];

/**
 * More of what the split rules read, on a random tree: pins along and across, below and above their floors (on
 * leaves and on splits), collapsed pairs (two kept lengths), leaves with tiny floors beside large ones (the net),
 * per-split gaps, and stored ratios that are not plain numbers.
 */
function enrich(r: () => number, tree: TilingLayoutNode): TilingLayoutNode {
  const visit = (node: TilingLayoutNode, root: boolean): TilingLayoutNode => {
    if (node.kind === "group") return node;
    if (node.kind === "leaf") {
      if (node.collapsed === true) return node;
      const roll = r();
      if (roll < 0.07) return { ...node, sizing: { ...node.sizing, width: "static", widthPx: Math.round(10 + r() * 600) } };
      if (roll < 0.13) return { ...node, sizing: { ...node.sizing, height: "static", heightPx: Math.round(10 + r() * 400) } };
      if (roll < 0.21) return { ...node, minBBoxPx: { widthPx: Math.round(2 + r() * 10), heightPx: Math.round(2 + r() * 10) }, resizeFloor: "body" };
      if (roll < 0.27) return { ...node, minBBoxPx: { widthPx: Math.round(200 + r() * 300), heightPx: Math.round(150 + r() * 200) }, resizeFloor: "body" };
      return node;
    }
    let split: TilingSplitNode = { ...node, first: visit(node.first, false), second: visit(node.second, false) };
    if (split.layoutMode === "master") return split;
    const roll = r();
    if (roll < 0.06) split = { ...split, ratio: ODD_RATIOS[Math.floor(r() * ODD_RATIOS.length)] as number };
    else if (roll < 0.1) split = { ...split, gapPx: Math.round(r() * 30) };
    if (!root && r() < 0.06) {
      const d: TilingDimension = r() < 0.5 ? "width" : "height";
      split = { ...split, sizing: d === "width" ? { width: "static", widthPx: Math.round(20 + r() * 600) } : { height: "static", heightPx: Math.round(20 + r() * 500) } };
    }
    if (split.first.kind === "leaf" && split.second.kind === "leaf" && r() < 0.08) {
      const ids = [split.first.id, split.second.id];
      const pair: TilingLayoutNode = ids.reduce<TilingLayoutNode>((acc, id) => setLeafCollapsed(acc, id, true, 40), { ...split, sizing: undefined });
      return pair;
    }
    return split;
  };
  return visit(tree, true);
}

/** Random trees, 40 % with a collapsed root ratio; with `rebuild`, 30 % also reach the rebuild branches. */
function randomCases(seed: number, trees: number, maxTiles: number, rebuild: boolean, sizes = SIZES, enriched = false): Case[] {
  const r = seeded(seed);
  const out: Case[] = [];
  for (let i = 0; i < trees; i += 1) {
    const tiles = tilesOf(1 + Math.floor(r() * maxTiles));
    let tree = randomTree(r, tiles, r() < 0.6);
    if (enriched) tree = enrich(r, tree);
    if (tree.kind === "split" && r() < 0.4) tree = { ...tree, ratio: r() < 0.5 ? 0.005 : 0.995 };
    let extra: Extra | undefined;
    if (rebuild) {
      const roll = r();
      if (roll < 0.1 && tiles.length > 1) {
        const [keep] = leaves(tree);
        tree = renameFirstOtherTile(tree, keep!.tileId);
      } else if (roll < 0.2) {
        tree = renameFirstOtherTile(tree, "");
      } else if (roll < 0.3) {
        extra = { expectedTileIds: r() < 0.5 ? [...tiles, "Z"] : tiles.slice(1) };
      }
      if (r() < 0.3) extra = { ...extra, fallbackLayout: randomTree(r, tiles, r() < 0.5, "fb") };
    }
    for (const [name, config] of CONFIG_LIST) {
      for (const wh of sizes) out.push({ name: `${name}@${wh[0]}x${wh[1]}#${seed}.${i}`, tree, size: sizeOf(config, wh), extra });
    }
  }
  return out;
}
const treeCasesOf = (cases: ReadonlyArray<Case>): TreeCase[] => {
  const seen = new Set<string>();
  const out: TreeCase[] = [];
  for (const c of cases) {
    const key = `${c.name.split("@")[0]}#${c.name.split("#")[1]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name: key, tree: c.tree, config: c.size.config });
  }
  return out;
};

function renameFirstOtherTile(tree: TilingLayoutNode, tileId: string): TilingLayoutNode {
  let done = false;
  const visit = (node: TilingLayoutNode): TilingLayoutNode => {
    if (node.kind === "leaf") {
      if (done || node.tileId === tileId) return node;
      done = true;
      return { ...node, tileId };
    }
    if (node.kind === "group") return node;
    return { ...node, first: visit(node.first), second: visit(node.second) };
  };
  return visit(tree);
}

const L = (id: string, extra: Partial<TilingLeafNode> = {}): TilingLeafNode => ({ kind: "leaf", id: `L-${id}`, tileId: id, ...extra });
const S = (id: string, axis: TilingSplitAxis, ratio: number, first: TilingLayoutNode, second: TilingLayoutNode, extra: Partial<TilingSplitNode> = {}): TilingSplitNode => ({
  kind: "split",
  id,
  axis,
  ratio,
  first,
  second,
  ...extra,
});
const widthPin = (px: number): TilingLeafNode["sizing"] => ({ width: "static", widthPx: px });
const heightPin = (px: number): TilingLeafNode["sizing"] => ({ height: "static", heightPx: px });
const collapsedPane = (id: string, axis: TilingSplitAxis, restore: TilingLeafNode["sizing"]): TilingLeafNode =>
  axis === "horizontal"
    ? L(id, { sizing: { width: "static", widthPx: 40 }, collapsed: true, collapsedDimension: "width", collapsedRestore: restore })
    : L(id, { sizing: { height: "static", heightPx: 40 }, collapsed: true, collapsedDimension: "height", collapsedRestore: restore });

/** A collapsed pane whose restored pin doesn't fit, in a small window: built to un-settle an older repair. */
function unsettlingFamily(): Case[] {
  const out: Case[] = [];
  for (const restore of [97, 120, 150]) {
    for (const outer of [0.6, 0.795, 0.85]) {
      const tree = S("s0", "horizontal", outer, S("s1", "vertical", 0.5, L("A"), L("B")), S("s2", "horizontal", 0.5, collapsedPane("C", "horizontal", widthPin(restore)), L("D")));
      for (const wh of SMALL) out.push({ name: `unsettling ${restore}/${outer}@${wh[0]}`, tree, size: sizeOf(SITE, wh) });
    }
  }
  return out;
}

/** A nested column (or row) under a collapsed root ratio: the clamp lands it at its need. */
function squeezedFamily(): Case[] {
  const out: Case[] = [];
  for (const axis of ["vertical", "horizontal"] as const) {
    for (const ratio of [0.005, 0.995]) {
      const nested = S("s1", axis, 0.5, L("A"), S("s2", axis, 0.5, L("B"), L("C")));
      const tree = ratio < 0.5 ? S("s0", axis, ratio, nested, L("D")) : S("s0", axis, ratio, L("D"), nested);
      for (const [name, config] of CONFIG_LIST) for (const wh of [[1440, 900], [800, 1280]] as const) out.push({ name: `squeezed ${axis} ${ratio} ${name}@${wh[0]}`, tree, size: sizeOf(config, wh) });
    }
  }
  return out;
}

/** A pin beside a nested row that needs more than the pin leaves it: the pin gives way. */
function starvingFamily(): Case[] {
  const out: Case[] = [];
  for (const pin of [300, 330, 350]) {
    const tree = S("s0", "horizontal", 0.5, L("A", { sizing: widthPin(pin) }), S("s1", "horizontal", 0.5, L("B"), L("C")));
    for (const w of [400, 420]) out.push({ name: `starving ${pin}@${w}`, tree, size: sizeOf(SITE, [w, 700]) });
  }
  out.push({
    name: "starving 240x160",
    tree: S("s0", "horizontal", 0.995, S("s1", "horizontal", 0.482, L("A"), S("s2", "horizontal", 0.568, L("B"), L("C"))), L("D", { sizing: widthPin(153) })),
    size: sizeOf(SITE, [240, 160]),
  });
  return out;
}

/** A pin across its split larger than its box: drawn cut to the box, and kept on the tree. */
function crossPinFamily(): Case[] {
  return [3, 5, 8, 300].map((over): Case => {
    const box = 900 * 0.5 - 11;
    const tree = S("s0", "vertical", 0.5, S("s1", "horizontal", 0.5, L("A", { sizing: heightPin(box + over) }), L("B")), L("C"));
    return { name: `cross pin +${over}`, tree, size: sizeOf(SITE, [1440, 900]) };
  });
}

/** Floors of 0 (`bare`) beside a pin at least as long as its box: the 1 px guard leaves the neighbour 1 px. */
function barePinFamily(): Case[] {
  const bare = CONFIGS.bare!;
  return [
    { name: "bare pin 500 in 300", tree: S("s0", "horizontal", 0.5, L("A", { sizing: widthPin(500) }), L("B")), size: sizeOf(bare, [300, 200]) },
    { name: "bare pin 300 in 300", tree: S("s0", "horizontal", 0.5, L("B"), L("A", { sizing: widthPin(300) })), size: sizeOf(bare, [300, 200]) },
    { name: "bare pin 400 beside a column", tree: S("s0", "horizontal", 0.3, L("A", { sizing: widthPin(400) }), S("s1", "vertical", 0.5, L("B"), L("C"))), size: sizeOf(bare, [320, 240]) },
    { name: "bare pin 260 tall in 240", tree: S("s0", "vertical", 0.5, L("A", { sizing: heightPin(260) }), S("s1", "horizontal", 0.5, L("B"), L("C"))), size: sizeOf(bare, [320, 240]) },
  ];
}

/**
 * A row of four that doesn't fit a window narrower than its gutters (panes at 0 px), with a stacked fallback that
 * does. The repair keeps the row: a tree is never swapped for another one for its size (K, P1).
 */
function geometryRebuildFamily(): Case[] {
  const tree: TilingLayoutNode = S("s0", "horizontal", 0.995, S("s1", "horizontal", 0.5, L("A"), S("s2", "horizontal", 0.5, L("B"), L("C"))), L("D"));
  const fallbackLayout: TilingLayoutNode = S("fb0", "vertical", 0.5, S("fb1", "vertical", 0.5, L("A"), L("B")), S("fb2", "vertical", 0.5, L("C"), L("D")));
  return [40, 50, 60].map((w): Case => ({ name: `geometry rebuild @${w}`, tree, size: sizeOf(SITE, [w, 900]), extra: { fallbackLayout } }));
}

/**
 * Stacks laid out across the short side of a long window, on the site's config: a pane comes out under 1 px while the
 * default row (across the long side) would fit. A collapsed pane, a pin and a tab group ride along, and some cases
 * carry a host fallback that fits.
 */
function longSideFamily(): Case[] {
  const out: Case[] = [];
  const group: TilingGroupNode = { kind: "group", id: "G-hero", activeMemberId: "L-H", members: [L("H"), L("P"), L("Q")] };
  const stack = S("s0", "vertical", 0.7, S("s1", "vertical", 0.5, L("A"), S("s2", "vertical", 0.5, L("B"), L("C"))), collapsedPane("D", "vertical", { height: "flexible" }));
  const row = S("r0", "horizontal", 0.5, L("A", { sizing: widthPin(300) }), S("r1", "horizontal", 0.5, group, collapsedPane("C", "horizontal", { width: "flexible" })));
  const home = S("h0", "horizontal", 0.26, S("h1", "vertical", 0.675, group, L("E")), S("h2", "horizontal", 0.305, L("F"), S("h3", "horizontal", 0.585, L("I"), L("U"))));
  const fallbackOf = (tree: TilingLayoutNode): TilingLayoutNode => {
    const dwindle = buildDefaultDwindleLayout(tileIdsOf(tree));
    return dwindle.kind === "split" ? { ...dwindle, id: SENTINEL_ID } : dwindle;
  };
  const sized: ReadonlyArray<readonly [string, TilingLayoutNode, ReadonlyArray<readonly [number, number]>]> = [
    ["stack", stack, [[1440, 60], [1440, 40], [1440, 19], [1440, 900]]],
    ["row", row, [[60, 900], [40, 900], [19, 900], [1440, 900]]],
    ["home", home, [[1256, 19], [1256, 10], [1256, 30], [1256, 776]]],
  ];
  for (const [name, tree, sizes] of sized) {
    for (const wh of sizes) {
      out.push({ name: `long side ${name}@${wh[0]}x${wh[1]}`, tree, size: sizeOf(SITE, wh) });
      out.push({ name: `long side ${name} with a fallback@${wh[0]}x${wh[1]}`, tree, size: sizeOf(SITE, wh), extra: { fallbackLayout: fallbackOf(tree) } });
    }
  }
  return out;
}

/** Two panes where the 5 % net raises the need: a tiny floor beside a large one, and each in a nested row. */
function netFamily(): TreeCase[] {
  const tiny = (id: string, px: number): TilingLeafNode => L(id, { minBBoxPx: { widthPx: px, heightPx: px }, resizeFloor: "body" });
  const out: TreeCase[] = [];
  for (const [name, config] of CONFIG_LIST) {
    out.push({ name: `net pair ${name}`, tree: S("s0", "horizontal", 0.5, tiny("A", 4), tiny("B", 400)), config });
    out.push({ name: `net nested ${name}`, tree: S("s0", "vertical", 0.5, S("s1", "horizontal", 0.2, tiny("A", 3), tiny("B", 300)), tiny("C", 200)), config });
    out.push({ name: `net beside a pin ${name}`, tree: S("s0", "horizontal", 0.5, tiny("A", 4), L("B", { minBBoxPx: { widthPx: 400, heightPx: 50 }, resizeFloor: "body", sizing: widthPin(100) })), config });
  }
  return out;
}

const MAIN_CASES: Case[] = [...randomCases(32, 30, 5, false), ...randomCases(38, 50, 7, false, SIZES, true)];
const TINY_CASES: Case[] = [...randomCases(39, 20, 6, false, TINY), ...randomCases(40, 30, 6, false, TINY, true)];
const MAIN_TREES: TreeCase[] = [...treeCasesOf(MAIN_CASES), ...netFamily()];
const P1_CASES: Case[] = [
  ...randomCases(31, 240, 6, true, SMALL),
  ...randomCases(37, 60, 6, true),
  ...randomCases(41, 40, 6, true, SIZES, true),
  ...unsettlingFamily(),
  ...geometryRebuildFamily(),
  ...longSideFamily(),
];
/** K's and R's inputs: every sample above (the tile-broken ones are skipped by K), the long side included. */
const K_CASES: Case[] = [...MAIN_CASES, ...TINY_CASES, ...P1_CASES];

// ── tallies ───────────────────────────────────────────────────────────────────

interface Tally {
  judged: number;
  failed: number;
  sample?: string;
  [count: string]: number | string | undefined;
}
const tally = (): Tally => ({ judged: 0, failed: 0 });
const fail = (t: Tally, name: string, tree: unknown, detail = ""): void => {
  t.failed += 1;
  t.sample ??= `${name} ${detail} ${JSON.stringify(tree)}`;
};
const bump = (t: Tally, key: string, by = 1): void => {
  t[key] = ((t[key] as number | undefined) ?? 0) + by;
};
const counted = (t: Tally, key: string): number => (t[key] as number | undefined) ?? 0;
/** Every property's counts on its full sample, printed once at the end. */
const REPORT: Record<string, Tally> = {};
afterAll(() => {
  const lines = Object.entries(REPORT).map(([name, t]) => {
    const { sample: _sample, ...counts } = t;
    return `${name}: ${JSON.stringify(counts)}`;
  });
  console.log(`non-vacuity counts\n${lines.join("\n")}`);
});

const rectsClose = (a: Rect | undefined, b: Rect | undefined, tol = 1e-9): boolean =>
  a != null && b != null && Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol && Math.abs(a.width - b.width) <= tol && Math.abs(a.height - b.height) <= tol;
const sidesEqual = (got: SplitSide, want: SplitSide): boolean =>
  Math.abs((got.need ?? Number.NaN) - (want.need ?? Number.NaN)) <= TOL &&
  (got.net !== false) === (want.net !== false) &&
  (got.fixed?.length ?? null) === (want.fixed?.length ?? null) &&
  (got.fixed?.keep === true) === (want.fixed?.keep === true);
const extentOf = (split: TilingSplitNode, rect: Rect): number => (split.axis === "horizontal" ? rect.width : rect.height);
function overlapping(rects: ReadonlyArray<Rect>): boolean {
  for (let i = 0; i < rects.length; i += 1) {
    for (let j = i + 1; j < rects.length; j += 1) {
      const a = rects[i]!;
      const b = rects[j]!;
      const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      if (w > TOL && h > TOL) return true;
    }
  }
  return false;
}
/** The rect of a split's child as drawn (a group with no active member has none). */
function childRect(child: TilingLayoutNode, drawn: Drawn): Rect | undefined {
  if (child.kind === "split") return drawn.boxes.get(child.id);
  const shown = shownOf(child);
  return shown == null ? undefined : drawn.leaves.get(shown);
}

// ── the properties ────────────────────────────────────────────────────────────

/**
 * F: fits is an equality, against the oracle.
 * (a) Every split's two needs, as the code reads them, equal the oracle's.
 * (b) At the tree's need (the oracle's, on both axes) every split fits and none is squeezed, except inside a split
 *     pinned across its parent narrower than its need.
 * (c) One px under the need on an axis, some split no longer fits.
 * (d) At every size, a split no fixed or kept length leads is laid out by its ratio exactly when its box is at least
 *     its need, and squeezed (or, under its gutter, given no room) otherwise; a kept length never squeezes; a fixed
 *     length squeezes exactly when its side's need plus the other side's need exceeds the room, whatever the length.
 */
function fFits(impl: Impl, cases: ReadonlyArray<TreeCase>, sizes: ReadonlyArray<readonly [number, number]>, quick = false): Tally {
  const t = tally();
  const along = (split: TilingSplitNode, config: TilingLayoutConfig) => oracleAlongParts(split, config);
  const judgeSteps = (c: TreeCase, drawn: Drawn, where: string): void => {
    for (const read of drawn.splits.values()) {
      const parts = along(read.node, c.config);
      const extent = extentOf(read.node, read.rect);
      if (Math.abs(extent - parts.need) <= TOL || Math.abs(extent - parts.g) <= TOL) continue;
      bump(t, "stepsJudged");
      if (!parts.led) {
        const fits = extent >= parts.need;
        if (fits ? read.step !== "ratio" : read.step !== "squeezed" && read.step !== "no-room") fail(t, c.name, c.tree, `${where} ${read.node.id}: ${read.step} at ${extent} with need ${parts.need}`);
        if (!fits && read.step === "squeezed") bump(t, "squeezedByRatio");
        continue;
      }
      if (extent < parts.g || !(extent > 0)) continue;
      const lead = parts.a.fixed?.keep ? "a" : parts.b.fixed?.keep ? "b" : parts.a.fixed != null ? "a" : "b";
      const own = lead === "a" ? parts.a : parts.b;
      const other = lead === "a" ? parts.b : parts.a;
      if (own.fixed!.keep) {
        bump(t, "keptSteps");
        if (read.step !== "kept") fail(t, c.name, c.tree, `${where} ${read.node.id}: a kept length gave ${read.step}`);
        continue;
      }
      const sum = own.need! + other.need!;
      const room = extent - parts.g;
      if (Math.abs(sum - room) <= TOL) continue;
      bump(t, sum > room ? "fixedSqueezed" : "fixedFits");
      if ((read.step === "squeezed") !== sum > room) fail(t, c.name, c.tree, `${where} ${read.node.id}: a fixed length gave ${read.step} with ${sum} in ${room}`);
    }
  };
  for (const c of cases) {
    if (quick && t.failed > 0) break;
    t.judged += 1;
    const short = shortPinnedSplits(c.tree, c.config);
    const W = oracleRoot(c.tree, "width", c.config);
    const H = oracleRoot(c.tree, "height", c.config);
    const atNeed = impl.draw(c.tree, sizeOf(c.config, [W > 0 ? W : 100, H > 0 ? H : 100]));
    // (a)
    for (const split of binarySplits(c.tree)) {
      const read = atNeed.splits.get(split.id);
      const parts = along(split, c.config);
      if (parts.raised) bump(t, "netRaised");
      if (parts.a.fixed?.keep && parts.b.fixed?.keep) bump(t, "keptPairs");
      if (read == null) fail(t, c.name, c.tree, `${split.id}: not drawn`);
      else if (Math.abs(read.a.need! - parts.a.need!) > TOL || Math.abs(read.b.need! - parts.b.need!) > TOL)
        fail(t, c.name, c.tree, `${split.id}: needs ${read.a.need}/${read.b.need}, oracle ${parts.a.need}/${parts.b.need}`);
    }
    // (b)
    for (const read of atNeed.splits.values()) {
      if (short.has(read.node.id)) {
        bump(t, "shortPinnedSkipped");
        continue;
      }
      const extent = extentOf(read.node, read.rect);
      if (extent < along(read.node, c.config).need - TOL || read.step === "squeezed" || read.step === "no-room")
        fail(t, c.name, c.tree, `${read.node.id}: ${read.step} at the tree's need (${extent})`);
    }
    // (c)
    for (const [d, need] of [["width", W], ["height", H]] as const) {
      if (need < 1) continue;
      const under = impl.draw(c.tree, sizeOf(c.config, d === "width" ? [need - 1, H > 0 ? H : 100] : [W > 0 ? W : 100, need - 1]));
      bump(t, "underJudged");
      const short = [...under.splits.values()].filter((read) => extentOf(read.node, read.rect) < along(read.node, c.config).need - 1e-9);
      if (short.length === 0) fail(t, c.name, c.tree, `1 px under the ${d} need, every split fits`);
      if (short.some((read) => read.step === "squeezed")) bump(t, "underSqueezed");
    }
    // (d)
    judgeSteps(c, atNeed, "at need");
    for (const wh of sizes) judgeSteps(c, impl.draw(c.tree, sizeOf(c.config, wh)), `${wh[0]}x${wh[1]}`);
  }
  return t;
}

/**
 * X: the export is the layout. The oracle is placement's own layout of the mapped tree (`layoutSplitTree`, with the
 * panes' least sizes as `min`). For every binary split the drawn decision equals it: the step, the ratio in effect and
 * the split's box; the drawn leaves are placement's. The exported sides equal the oracle's (need, net, fixed length),
 * and so do a split's sides laid out alone. Where no pin that is not kept decides the split, `decideSplit` at its box,
 * with its gutter, the ratio reader's reading of its stored ratio and the exported sides also equals the layout (the
 * step, the ratio and both children's rects); a pin that decides reads its sibling's least size, which only the layout
 * call has, so there the drawn decision is checked against the layout's alone.
 */
function xExport(impl: Impl, cases: ReadonlyArray<Case>, quick = false): Tally {
  const t = tally();
  for (const c of cases) {
    if (quick && t.failed > 0) break;
    t.judged += 1;
    const truth = laidWith(c.tree, c.size);
    const read = impl.draw(c.tree, c.size);
    for (const [id, rect] of truth.leaves) if (!rectsClose(read.leaves.get(id), rect)) fail(t, c.name, c.tree, `leaf ${id} drawn elsewhere`);
    for (const [id, want] of truth.splits) {
      bump(t, "splits");
      const got = read.splits.get(id);
      if (got == null) {
        fail(t, c.name, c.tree, `${id}: no decision`);
        continue;
      }
      const oracle = { a: oracleSide(want.node.first, want.node, c.size.config), b: oracleSide(want.node.second, want.node, c.size.config) };
      if (!sidesEqual(got.a, oracle.a) || !sidesEqual(got.b, oracle.b)) fail(t, c.name, c.tree, `${id}: sides ${JSON.stringify([got.a, got.b])}, oracle ${JSON.stringify(oracle)}`);
      const alone = impl.sidesAlone(want.node, c.size.config);
      if (!sidesEqual(alone.a, oracle.a) || !sidesEqual(alone.b, oracle.b)) fail(t, c.name, c.tree, `${id}: sides alone ${JSON.stringify(alone)}`);
      if (typeof want.node.ratio !== "number" || !Number.isFinite(want.node.ratio)) bump(t, "oddRatios");
      if (got.a.fixed?.keep || got.b.fixed?.keep) bump(t, "kept");
      else if (got.a.fixed != null || got.b.fixed != null) bump(t, "fixed");
      // What is drawn is what the layout decided: the step, the ratio in effect and the split's box.
      if (got.step !== want.step || !(Math.abs(got.ratio - want.ratio) <= 1e-9) || !rectsClose(got.rect, want.rect)) {
        fail(t, c.name, c.tree, `${id}: drawn ${got.step} ${got.ratio} in ${JSON.stringify(got.rect)}, laid out ${want.step} ${want.ratio} in ${JSON.stringify(want.rect)}`);
      }
      // Where a pin that is not kept decides the split, the decision reads the siblings' least sizes, which `decideSplit` of the
      // exported sides cannot: the layout's own step, ratio and box above are the whole check there. Elsewhere the exported
      // sides decide it as the layout does.
      if ([got.a, got.b].some((side) => side.fixed != null && side.fixed.keep !== true)) {
        bump(t, "pinDecides");
        continue;
      }
      const gutter = gutterOf(want.node, c.size.config);
      const d = decideSplit(extentOf(want.node, want.rect), gutter, impl.ratioOf(want.node.ratio), got.a, got.b);
      if (d.step !== want.step || !(Math.abs(d.ratio - want.ratio) <= 1e-9)) fail(t, c.name, c.tree, `${id}: decided ${d.step} ${d.ratio}, laid out ${want.step} ${want.ratio}`);
      const [first, second] = childBoxes(want.node, want.rect, d, gutter, PLACEMENT_RULES);
      const wantFirst = childRect(want.node.first, truth);
      const wantSecond = childRect(want.node.second, truth);
      if ((wantFirst != null && !rectsClose(first, wantFirst)) || (wantSecond != null && !rectsClose(second, wantSecond))) fail(t, c.name, c.tree, `${id}: children placed elsewhere`);
    }
  }
  return t;
}

/** P2: where every split fits, no pane under 1 px and no two overlap (outside master layouts). */
function p2NoSliverWhereFits(impl: Impl, cases: ReadonlyArray<Case>, quick = false): Tally {
  const t = tally();
  for (const c of cases) {
    if (quick && t.failed > 0) break;
    if (hasMaster(c.tree) || c.size.containerWidthPx < 1 || c.size.containerHeightPx < 1 || !fitsEverywhere(c.tree, c.size)) continue;
    t.judged += 1;
    const out = impl.repair(clone(c.tree), c.size);
    const rects = [...impl.draw(out, c.size).leaves.values()];
    if (rects.some((r) => Math.min(r.width, r.height) < 2)) bump(t, "nearOnePx");
    if (rects.some((r) => r.width < 1 - TOL || r.height < 1 - TOL) || overlapping(rects)) fail(t, c.name, c.tree);
  }
  return t;
}

/**
 * Each pane with, for each axis, the split that measures it along that axis and whether a split pinned across its
 * parent, shorter than its need, holds it (a pin along the parent is held no shorter than the need, so it never is).
 */
function panesInContext(tree: TilingLayoutNode, config: TilingLayoutConfig): Array<{ pane: Pane; measuring: Record<TilingDimension, TilingSplitNode | null>; short: Record<TilingDimension, boolean> }> {
  const out: Array<{ pane: Pane; measuring: Record<TilingDimension, TilingSplitNode | null>; short: Record<TilingDimension, boolean> }> = [];
  const visit = (node: TilingLayoutNode, measuring: Record<TilingDimension, TilingSplitNode | null>, short: Record<TilingDimension, boolean>, parentAlong: TilingDimension | null): void => {
    if (node.kind === "split" && node.layoutMode === "master") return;
    const own = { ...short };
    if (parentAlong != null) {
      for (const d of DIMS) {
        if (d === parentAlong) continue;
        const pin = isBinary(node) ? pinOf(node, d) : null;
        if (pin != null && pin < oracleNeed(node, d, measuring[d], config) - TOL) own[d] = true;
      }
    }
    if (node.kind !== "split") {
      out.push({ pane: node, measuring, short: own });
      return;
    }
    const next = { ...measuring, [dimOf(node.axis)]: node };
    visit(node.first, next, own, dimOf(node.axis));
    visit(node.second, next, own, dimOf(node.axis));
  };
  visit(tree, { width: null, height: null }, { width: false, height: false }, null);
  return out;
}

/**
 * L: floors land. Where the tree's need fits, every drawn pane is at or above its resize floor along every axis a split
 * runs along, except a pane pinned below its floor (drawn at its pin, a collapsed pane's title bar included), a pane at
 * a pinned length across, and the panes of a split pinned across its parent narrower than its need (outside master
 * layouts).
 */
function lFloorsLand(impl: Impl, cases: ReadonlyArray<Case>, quick = false): Tally {
  const t = tally();
  for (const c of cases) {
    if (quick && t.failed > 0) break;
    if (!fitsAtRoot(c.tree, c.size)) continue;
    t.judged += 1;
    const out = impl.repair(clone(c.tree), c.size);
    const drawn = impl.draw(out, c.size);
    for (const { pane, measuring, short } of panesInContext(out, c.size.config)) {
      const shown = shownOf(pane);
      const rect = shown == null ? undefined : drawn.leaves.get(shown);
      if (rect == null) continue;
      for (const d of DIMS) {
        const split = measuring[d];
        if (split == null) continue;
        const floor = resolveAlongAxisFloor(pane, axisOf(d), split.minPaneSizePx, c.size.config).floorPx;
        const pin = pinOf(pane, d);
        if (pin != null && pin < floor) {
          bump(t, "pinnedBelowFloor");
          continue;
        }
        if (short[d]) {
          bump(t, "insideShortPinned");
          continue;
        }
        bump(t, "panesJudged");
        const landed = d === "width" ? rect.width : rect.height;
        if (landed < floor + 0.5) bump(t, "atFloor");
        if (landed < floor - TOL) fail(t, c.name, c.tree, `${shown} ${d} ${landed} under ${floor}`);
      }
    }
  }
  return t;
}

/** Sound: at every size, fitting or not, down to under the gutter: every pane inside the container, none overlap. */
function soundEverywhere(impl: Impl, cases: ReadonlyArray<Case>, quick = false): Tally {
  const t = tally();
  for (const c of cases) {
    if (quick && t.failed > 0) break;
    if (hasMaster(c.tree)) continue;
    for (const tree of [c.tree, impl.repair(clone(c.tree), c.size)]) {
      t.judged += 1;
      const drawn = impl.draw(tree, c.size);
      const W = c.size.containerWidthPx;
      const H = c.size.containerHeightPx;
      if ([...drawn.splits.values()].some((s) => s.step === "no-room")) bump(t, "noRoom");
      if (!fitsAtRoot(tree, c.size)) bump(t, "notFitting");
      const rects = [...drawn.leaves.values()];
      const outside = rects.some((r) => r.width < 0 || r.height < 0 || r.x < -TOL || r.y < -TOL || r.x + r.width > W + TOL || r.y + r.height > H + TOL);
      if (outside || overlapping(rects)) fail(t, c.name, tree, outside ? "outside" : "overlap");
    }
  }
  return t;
}

/** The pins (of 1 px or more) and collapses of a tree, by tile. */
function stateByTile(tree: TilingLayoutNode): Map<string, { width: number | null; height: number | null; collapsed: boolean }> {
  const out = new Map<string, { width: number | null; height: number | null; collapsed: boolean }>();
  for (const leaf of leaves(tree)) {
    const w = pinOf(leaf, "width");
    const h = pinOf(leaf, "height");
    out.set(leaf.tileId, { width: w != null && w >= 1 ? w : null, height: h != null && h >= 1 ? h : null, collapsed: leaf.collapsed === true });
  }
  return out;
}
/** Where two trees differ: only in the ratios of the splits listed, or (`structure`) in anything else. */
function ratioDifferences(a: TilingLayoutNode, b: TilingLayoutNode): { structure: boolean; ids: string[] } {
  const ids: string[] = [];
  let structure = false;
  const visit = (x: TilingLayoutNode, y: TilingLayoutNode): void => {
    if (x.kind !== "split" || y.kind !== "split") {
      if (!deepEqual(x, y)) structure = true;
      return;
    }
    const { ratio: rx, first: fx, second: sx, ...restX } = x;
    const { ratio: ry, first: fy, second: sy, ...restY } = y;
    if (!deepEqual(restX, restY)) structure = true;
    if (!Object.is(rx, ry)) ids.push(x.id);
    visit(fx, fy);
    visit(sx, sy);
  };
  visit(a, b);
  return { structure, ids };
}

interface SCase {
  readonly name: string;
  readonly tree: TilingLayoutNode;
  readonly config: TilingLayoutConfig;
  readonly small: readonly [number, number];
  /** An edit made between the two sizes (the same edit on the original, for the direct repair). */
  readonly between?: (tree: TilingLayoutNode) => TilingLayoutNode;
}

/**
 * S: no pin or collapse is lost to a size. Repair at a small size, then at the large one: every pin of 1 px or more
 * and every collapse of the size-free settle is still there, on the same tiles. The result differs from repairing the
 * original at the large size only in the ratios of splits whose ratio decided them at the small size (the ratio step,
 * or a squeeze with a divider): the repair stores the ratio in effect there. A split a pin decides keeps its ratio,
 * wherever its box is the same in the two trees; where a split above it differs its box lies elsewhere, and the ratio
 * it stores (the ratio in effect in its box, P4) follows the box.
 */
function sNoStateLostToASize(impl: Impl, cases: ReadonlyArray<SCase>, quick = false): Tally {
  const t = tally();
  for (const c of cases) {
    if (quick && t.failed > 0) break;
    const between = c.between ?? ((tree: TilingLayoutNode) => tree);
    const small = sizeOf(c.config, c.small);
    const large = sizeOf(c.config, LARGE);
    t.judged += 1;
    if (assertLayoutIntegrity(clone(c.tree), small).hasZeroAreaLeaf) bump(t, "zeroAreaAtSmall");
    const reference = stateByTile(between(realRepair(clone(c.tree), sizeOf(c.config, [0, 0]))));
    const atSmall = impl.repair(clone(c.tree), small);
    const steps = impl.draw(atSmall, small).splits;
    if ([...steps.values()].some((s) => s.step === "fixed")) bump(t, "pinDecided");
    if ([...steps.values()].some((s) => s.step === "squeezed" && !s.divider)) bump(t, "pinSqueezed");
    if ([...steps.values()].some((s) => s.step === "squeezed" && s.divider)) bump(t, "ratioSqueezed");
    const twoStep = impl.repair(clone(between(atSmall)), large);
    const direct = impl.repair(clone(between(c.tree)), large);
    const got = stateByTile(twoStep);
    const problems: string[] = [];
    for (const [tile, want] of reference) {
      const have = got.get(tile);
      if (want.width != null || want.height != null) bump(t, "pinsJudged");
      if (have == null || (want.collapsed && !have.collapsed) || (want.width != null && have.width !== want.width) || (want.height != null && have.height !== want.height)) {
        problems.push(`${tile}: ${JSON.stringify(want)} became ${JSON.stringify(have)}`);
      }
    }
    const diff = ratioDifferences(twoStep, direct);
    if (diff.structure) problems.push("the trees differ in more than ratios");
    const boxesTwoStep = impl.draw(twoStep, large).boxes;
    const boxesDirect = impl.draw(direct, large).boxes;
    for (const id of diff.ids) {
      bump(t, "ratiosStored");
      const step = steps.get(id);
      if (step != null && (step.step === "ratio" || (step.step === "squeezed" && step.divider))) continue;
      // A ratio a split's ratio decides is stored as it is in effect in its box (P4), so where the box lies elsewhere in
      // the two trees (a split above it differs, by the rule above), its stored ratio follows. A split whose box is the
      // same in both, and which no ratio decided at the small size, keeps its ratio.
      const a = boxesTwoStep.get(id);
      const b = boxesDirect.get(id);
      if (a != null && b != null && (Math.abs(a.x - b.x) > TOL || Math.abs(a.y - b.y) > TOL || Math.abs(a.width - b.width) > TOL || Math.abs(a.height - b.height) > TOL)) {
        bump(t, "ratiosFollowingABox");
        continue;
      }
      problems.push(`${id}: ratio changed under the ${step?.step ?? "missing"} step, in the same box`);
    }
    if (problems.length > 0) fail(t, c.name, c.tree, problems.join("; "));
  }
  return t;
}

/**
 * P4: one layout. A repaired tree is drawn at its stored ratios wherever its ratio decides a split (at a container of
 * more than 1 px on both axes: under that the repair has no size and leaves ratios alone).
 */
function p4OneLayout(impl: Impl, cases: ReadonlyArray<Case>, quick = false): Tally {
  const t = tally();
  for (const c of cases) {
    if (quick && t.failed > 0) break;
    if (c.size.containerWidthPx <= 1 || c.size.containerHeightPx <= 1) continue;
    const out = impl.repair(clone(c.tree), c.size);
    for (const read of impl.draw(out, c.size).splits.values()) {
      if (!(read.step === "ratio" || (read.step === "squeezed" && read.divider))) continue;
      t.judged += 1;
      if (read.step === "squeezed") bump(t, "squeezed");
      if (!(Math.abs(read.ratio - Number(read.node.ratio)) <= 1e-9)) fail(t, c.name, c.tree, `${read.node.id}: ${String(read.node.ratio)} drawn at ${read.ratio}`);
    }
  }
  return t;
}

/**
 * E: the exception is exact. After a repair, every ratio of a binary split is either the stored one to the bit, or the
 * ratio in effect of the stored one in the box the repaired tree draws that split in (placement's `decideSplit` on that
 * box and the sides the layout read, the yardstick). The repair starts every pass from the stored ratio, so a repeated
 * pass cannot ratchet: a ratio is never the effect of an effect. A split id that repeats in the tree is not judged.
 */
function eStoredOrInEffect(impl: Impl, cases: ReadonlyArray<Case>, quick = false): Tally {
  const t = tally();
  const keptOf = (raw: unknown): number => {
    const r = impl.ratioOf(raw);
    return Number.isNaN(r) ? 0.5 : r;
  };
  for (const c of cases) {
    if (quick && t.failed > 0) break;
    if (c.size.containerWidthPx <= 1 || c.size.containerHeightPx <= 1) continue;
    const stored = new Map<string, TilingSplitNode | null>();
    for (const split of binarySplits(c.tree)) stored.set(split.id, stored.has(split.id) ? null : split);
    const out = impl.repair(clone(c.tree), c.size);
    for (const [id, read] of impl.draw(out, c.size).splits) {
      const was = stored.get(id);
      if (was == null) continue;
      t.judged += 1;
      const ratio = Number(read.node.ratio);
      const kept = keptOf(was.ratio);
      if (Object.is(ratio, kept)) {
        bump(t, "storedToTheBit");
        continue;
      }
      const extent = read.node.axis === "horizontal" ? read.rect.width : read.rect.height;
      const inEffect = decideSplit(extent, splitGutterPx(read.node, c.size.config), kept, read.a, read.b).ratio;
      if (Math.abs(ratio - inEffect) <= 1e-9) {
        bump(t, "inEffectOfTheStored");
        if (Math.abs(inEffect - kept) > 1e-9) bump(t, "moved");
      } else {
        fail(t, c.name, c.tree, `${id}: stored ${kept}, repaired to ${ratio}; the stored ratio in its box is in effect at ${inEffect}`);
      }
    }
  }
  return t;
}

/**
 * P1: repairing a repaired tree changes nothing. `rebuilds` counts the tile rebuild branches reached (a broken tile,
 * an expected list, a fallback), and `geometryRebuilds` a rebuild for geometry alone (tiles sound, the result rooted at
 * the fallback, whose splits are named `fb…`, or the default dwindle's `split-…`).
 */
function p1Settles(impl: Impl, cases: ReadonlyArray<Case>, quick = false): Tally {
  const t = tally();
  for (const c of cases) {
    if (quick && t.failed > 0) break;
    t.judged += 1;
    const once = impl.repair(clone(c.tree), c.size, c.extra);
    const twice = impl.repair(clone(once), c.size, c.extra);
    const tileBroken: boolean = c.extra?.expectedTileIds != null || tileIdsOf(c.tree).some((id, i, all) => id === "" || all.indexOf(id) !== i);
    if (tileBroken || c.extra != null) bump(t, "rebuilds");
    if (!tileBroken && once.kind === "split" && (once.id.startsWith("fb") || once.id.startsWith("split-"))) bump(t, "geometryRebuilds");
    if (!deepEqual(once, twice)) fail(t, c.name, c.tree);
  }
  return t;
}

/**
 * P3: `requiresRepair` is the repair's own answer (with a size above 1 px on both axes, the check's own domain: under
 * it the check reads no size), and a repaired tree where every split fits is ok.
 */
function p3CheckIsRepair(impl: Impl, cases: ReadonlyArray<Case>, quick = false): Tally {
  const t = tally();
  for (const c of cases) {
    if (quick && t.failed > 0) break;
    t.judged += 1;
    const tree = clone(c.tree);
    const sized = c.size.containerWidthPx > 1 && c.size.containerHeightPx > 1;
    if (sized && assertLayoutIntegrity(tree, c.size).requiresRepair !== (repairLayout(tree, c.size) !== tree)) fail(t, c.name, c.tree, "requiresRepair");
    const input = clone(c.tree);
    const out = impl.repair(input, c.size);
    if (!hasMaster(c.tree) && fitsEverywhere(c.tree, c.size)) {
      bump(t, "fitting");
      if (out.kind === "split" && out.id.startsWith("split-")) bump(t, "fittingRebuilt");
      if (!assertLayoutIntegrity(out, c.size).ok) fail(t, c.name, c.tree, "not ok after repair");
    }
    if (out !== input && deepEqual(out, input)) fail(t, c.name, c.tree, "deep-equal but not the same reference");
  }
  return t;
}

/**
 * A healthy tree, judged by the real layout: tiles sound, nothing for the size-free settle to do, every split fits,
 * every split its ratio decides is drawn at its stored ratio, and every other ratio is a number in 0..1.
 */
function healthy(tree: TilingLayoutNode, size: Size): boolean {
  const ids = tileIdsOf(tree);
  if (ids.some((id, i) => id === "" || ids.indexOf(id) !== i)) return false;
  if (realRepair(tree, sizeOf(size.config, [0, 0])) !== tree) return false;
  if (!fitsEverywhere(tree, size)) return false;
  const unit = (ratio: unknown): boolean => typeof ratio === "number" && ratio >= 0 && ratio <= 1;
  const masters = (node: TilingLayoutNode): boolean => node.kind !== "split" || ((node.layoutMode !== "master" || unit(node.ratio)) && masters(node.first) && masters(node.second));
  if (!masters(tree)) return false;
  for (const read of realDraw(tree, size).splits.values()) {
    const byRatio = read.step === "ratio" || (read.step === "squeezed" && read.divider);
    if (byRatio ? read.ratio !== read.node.ratio : !unit(read.node.ratio)) return false;
  }
  return true;
}
/** P5: a healthy tree is left as it is, by reference. */
function p5HealthyUntouched(impl: Impl, cases: ReadonlyArray<Case>, quick = false): Tally {
  const t = tally();
  for (const c of cases) {
    if (quick && t.failed > 0) break;
    const tree = clone(c.tree);
    const repaired = realRepair(clone(c.tree), c.size);
    for (const candidate of [tree, repaired]) {
      if (!healthy(candidate, c.size)) continue;
      t.judged += 1;
      if (candidate === repaired) bump(t, "repairedHealthy");
      if (impl.repair(candidate, c.size) !== candidate) fail(t, c.name, candidate);
    }
  }
  return t;
}

/** Deep equality that tells `Infinity`, `NaN`, `null` and `-0` apart (the JSON one doesn't); an `undefined` field is no field. */
function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false;
  const keysOf = (o: object): string[] => Object.keys(o).filter((k) => (o as Record<string, unknown>)[k] !== undefined);
  const ka = keysOf(a);
  const kb = keysOf(b);
  return ka.length === kb.length && ka.every((k) => kb.includes(k) && sameValue((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** Tiles sound: no empty or repeated tile id, and an expected list (when given) is exactly the tree's tiles. */
function tilesSound(c: Case): boolean {
  const ids = tileIdsOf(c.tree);
  if (ids.some((id, i) => id === "" || ids.indexOf(id) !== i)) return false;
  const expected = c.extra?.expectedTileIds;
  return expected == null || (expected.length === ids.length && expected.every((id) => ids.includes(id)));
}

/** The collapsed panes of a tree with the dimension each collapses on and is pinned on, for a readable failure. */
const collapsesOf = (tree: TilingLayoutNode): string =>
  leaves(tree)
    .filter((leaf) => leaf.collapsed === true)
    .map((leaf) => `${leaf.tileId}:${leaf.collapsedDimension ?? "?"}/${leaf.sizing?.width === "static" ? "w" : ""}${leaf.sizing?.height === "static" ? "h" : ""}`)
    .join(",");

/**
 * K: a tree with sound tiles keeps its shape at any size. With `Z` the size-free repair of the same input, the repair
 * at a size differs from `Z` only in split ratios: the same nodes in the same places, every pin and collapse on the
 * same tile and dimension, a group still a group, whatever the fallback. And where the size-free settles have nothing
 * to do (`Z` is the input), every subtree the repair leaves equal to the input's is the input's own object: nothing is
 * copied that has nothing to write, the whole tree by reference where no ratio changes.
 */
function kKeepsTree(impl: Impl, cases: ReadonlyArray<Case>, quick = false): Tally {
  const t = tally();
  for (const c of cases) {
    if (quick && t.failed > 0) break;
    if (!tilesSound(c)) continue;
    t.judged += 1;
    const input = clone(c.tree);
    const z = realRepair(input, sizeOf(c.size.config, [0, 0]), c.extra);
    const out = impl.repair(input, c.size, c.extra);
    const sized = c.size.containerWidthPx > 1 && c.size.containerHeightPx > 1;
    if (sized) {
      const report = assertLayoutIntegrity(input, c.size);
      if (report.hasZeroAreaLeaf) {
        bump(t, "zeroArea");
        if (!assertLayoutIntegrity(buildDefaultDwindleLayout(tileIdsOf(input)), c.size).hasZeroAreaLeaf) bump(t, "defaultWouldFit");
        if (out === input) bump(t, "zeroAreaSameReference");
        if (collapsedCount(input) > 0) bump(t, "zeroAreaCollapsed");
      }
      if (out === input) bump(t, "sameReference");
    }
    if (ratioDifferences(out, z).structure) {
      fail(t, c.name, c.tree, `the shape changed: root ${z.id} became ${out.id}, collapses ${collapsesOf(z)} became ${collapsesOf(out)}`);
      continue;
    }
    if (z !== input) continue;
    bump(t, "settled");
    let copied = "";
    let shared = false;
    const walk = (o: TilingLayoutNode, i: TilingLayoutNode): void => {
      if (copied !== "") return;
      if (o === i) {
        if (out !== input) shared = true;
        return;
      }
      if (sameValue(o, i)) {
        copied = o.id;
        return;
      }
      if (o.kind === "split" && i.kind === "split") {
        walk(o.first, i.first);
        walk(o.second, i.second);
      }
    };
    walk(out, input);
    if (shared) bump(t, "subtreeShared");
    if (copied !== "") fail(t, c.name, c.tree, `${copied}: equal to the input's but a copy`);
  }
  return t;
}

/**
 * R: the report's rebuild flag is the tile check. With a container size, `requiresRebuild` is what it is without one
 * (the repair rebuilds only broken tiles), and a zero-area or overlapping pane makes `ok` false. `zeroAreaUntouched`
 * counts zero-area trees the repair leaves as they are (where `requiresRepair` alone doesn't already make `ok` false).
 */
function rReport(cases: ReadonlyArray<Case>): Tally {
  const t = tally();
  for (const c of cases) {
    if (!(c.size.containerWidthPx > 1 && c.size.containerHeightPx > 1)) continue;
    t.judged += 1;
    const tree = clone(c.tree);
    const expectedTileIds = c.extra?.expectedTileIds;
    const report = assertLayoutIntegrity(tree, { ...c.size, expectedTileIds });
    const bare = assertLayoutIntegrity(tree, { expectedTileIds });
    const problems: string[] = [];
    if (report.requiresRebuild !== bare.requiresRebuild) problems.push(`requiresRebuild ${report.requiresRebuild} with a size, ${bare.requiresRebuild} without`);
    if ((report.hasZeroAreaLeaf || report.hasOverlappingLeaves) && report.ok) problems.push("ok with a zero-area or overlapping pane");
    if (report.hasZeroAreaLeaf) {
      bump(t, "zeroArea");
      if (!report.requiresRepair) bump(t, "zeroAreaUntouched");
    }
    if (problems.length > 0) fail(t, c.name, c.tree, problems.join("; "));
  }
  return t;
}

/** P7: a tree where every split fits is never replaced by the fallback or the default dwindle. */
function p7NeverRebuilt(impl: Impl, cases: ReadonlyArray<Case>, quick = false): Tally {
  const t = tally();
  for (const c of cases) {
    if (quick && t.failed > 0) break;
    if (hasMaster(c.tree) || !fitsEverywhere(c.tree, c.size)) continue;
    t.judged += 1;
    const sentinel = buildDefaultDwindleLayout(tileIdsOf(c.tree));
    const fallbackLayout: TilingLayoutNode = sentinel.kind === "split" ? { ...sentinel, id: SENTINEL_ID } : sentinel;
    const input = clone(c.tree);
    const out = impl.repair(input, c.size, { fallbackLayout });
    if (out !== input) bump(t, "changed");
    if (out.kind === "split" && (out.id === SENTINEL_ID || out.id.startsWith("split-"))) fail(t, c.name, c.tree);
  }
  return t;
}

/**
 * D1: a split made by a drop is measured as the layout it stands for: the floor callback's answer for each child of
 * the dropped tree is the child's own floor (a pane's resize floor, at least 1 px, with its net; a split none, net
 * off), read from the layout node the child stands for, as its parent split measures it.
 */
function d1DropFloors(floorOf: (options: SplitOptions<number>, child: Split<number>, axis: "x" | "y", split: Split<number>) => MinLength): Tally {
  const t = tally();
  const r = seeded(41);
  const regions: ReadonlyArray<PaneRegion> = ["left", "right", "top", "bottom"];
  for (let i = 0; i < 200; i += 1) {
    const tree = randomTree(r, tilesOf(3 + Math.floor(r() * 3)), true);
    const splitNodes = new Map<string, TilingSplitNode>();
    const slots: Pane[] = [];
    const mapped = mapLayoutToSplit<number>(
      tree,
      (slot) => slots.push(slot) - 1,
      (split) => {
        const splitId = String(splitNodes.size);
        splitNodes.set(splitId, split);
        return splitId;
      },
    );
    if (slots.length < 3) continue;
    const dragged = Math.floor(r() * slots.length);
    const at = (dragged + 1 + Math.floor(r() * (slots.length - 1))) % slots.length;
    const dropped = dropOnPane(mapped, dragged, at, regions[Math.floor(r() * 4)]!);
    const nodeOf = (child: Split<number>): TilingLayoutNode | undefined =>
      "pane" in child ? slots[child.pane] : child.id !== undefined ? splitNodes.get(child.id) : undefined;
    const options = sizingSplitOptions<number>(SITE, nodeOf, (split) => ("pane" in split || split.id === undefined ? undefined : splitNodes.get(split.id)));
    const toLayout = (s: Split<number>): TilingLayoutNode => {
      if ("pane" in s) return slots[s.pane]!;
      const known = s.id !== undefined ? splitNodes.get(s.id) : undefined;
      return { ...(known ?? { kind: "split", id: "", ratio: 0.5 }), kind: "split", axis: s.axis === "y" ? "vertical" : "horizontal", ratio: s.ratio ?? 0.5, first: toLayout(s.a), second: toLayout(s.b) } as TilingSplitNode;
    };
    const visit = (s: Split<number>): void => {
      if ("pane" in s) return;
      const layout = toLayout(s) as TilingSplitNode;
      for (const [child, childLayout] of [[s.a, layout.first], [s.b, layout.second]] as const) {
        t.judged += 1;
        if (!("pane" in child) && child.id === undefined) bump(t, "dropMadeSplits");
        const expected: MinLength = isBinary(childLayout) ? { min: 0, net: false } : (({ px, net }) => ({ min: px, net }))(paneFloorOf(childLayout, layout.axis, layout, SITE));
        const got = floorOf(options, child, s.axis ?? "x", s);
        if (Math.abs(got.min - expected.min) > 1e-9 || (got.net !== false) !== (expected.net !== false)) fail(t, `drop ${i}`, tree, `${JSON.stringify(got)} for ${JSON.stringify(expected)}`);
      }
      visit(s.a);
      visit(s.b);
    };
    visit(dropped);
  }
  return t;
}

// ── the stand-ins ─────────────────────────────────────────────────────────────

/** The real repair, then `f` over each binary split as the real layout decides it at that size. */
const afterRepair =
  (f: (tree: TilingLayoutNode, splits: ReadonlyMap<string, SplitRead>, size: Size) => TilingLayoutNode): Repair =>
  (tree, size, extra) => {
    const out = repairLayout(tree, { ...size, ...extra });
    if (size.containerWidthPx <= 1 || size.containerHeightPx <= 1) return out;
    const next = f(out, realDraw(out, size).splits, size);
    return deepEqual(next, out) ? out : next;
  };
const gutterOfMapped = (split: Split<number>, config: TilingLayoutConfig): number =>
  ("pane" in split ? 0 : Math.max(0, split.gap ?? config.gapPx)) + Math.max(0, config.handleSizePx);
const laidDraw = (tweak: Tweak): Draw => (tree, size) => laidWith(tree, size, tweak);
const unitOf = (ratio: number): number => (Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0.5);

const REPAIR_STAND_INS: Record<string, Repair> = {
  identity: (tree) => tree,
  "always collapse": (tree) => leaves(tree).reduce((acc, leaf) => setLeafCollapsed(acc, leaf.id, true, 40), tree),
  "strip everything": (tree) => {
    const strip = (node: TilingLayoutNode): TilingLayoutNode =>
      node.kind === "leaf" ? { kind: "leaf", id: node.id, tileId: node.tileId } : node.kind === "group" ? node : { ...node, ratio: 0.5, first: strip(node.first), second: strip(node.second) };
    return strip(tree);
  },
  "always the default dwindle": (tree) => buildDefaultDwindleLayout(tileIdsOf(tree)),
  "repair stores 0.5 where placement squeezes": afterRepair((tree, splits) =>
    mapSplits(tree, (split) => (splits.get(split.id)?.step === "squeezed" && splits.get(split.id)?.divider ? { ...split, ratio: 0.5 } : split)),
  ),
  "repair writes a ratio under a fixed lead": afterRepair((tree, splits) =>
    mapSplits(tree, (split) => {
      const read = splits.get(split.id);
      return read != null && read.step === "squeezed" && !read.divider ? { ...split, ratio: read.ratio } : split;
    }),
  ),
  // At a size where a pane is under 1 px, every collapsed pane collapses along the other axis, as a rebuild under a
  // parent of the other axis used to leave it.
  "a collapse turns to the other axis": afterRepair((tree, _splits, size) => {
    if (!assertLayoutIntegrity(tree, size).hasZeroAreaLeaf) return tree;
    let out = tree;
    for (const leaf of leaves(tree)) {
      if (leaf.collapsed !== true) continue;
      const from: TilingDimension = leaf.collapsedDimension ?? "width";
      const to: TilingDimension = from === "width" ? "height" : "width";
      const px = pinOf(leaf, from) ?? 40;
      out = replaceLeaf(out, leaf.id, (l) => ({
        ...l,
        collapsedDimension: to,
        sizing: to === "width" ? { width: "static", widthPx: px } : { height: "static", heightPx: px },
      }));
    }
    return out;
  }),
  // Where the repair changed something, every subtree it left alone comes back as a fresh copy.
  "a fresh copy of what the repair left alone": (tree, size, extra) => {
    const out = repairLayout(tree, { ...size, ...extra });
    if (out === tree) return out;
    const copy = (o: TilingLayoutNode, i: TilingLayoutNode): TilingLayoutNode => {
      if (o === i) return structuredClone(o);
      return o.kind === "split" && i.kind === "split" ? { ...o, first: copy(o.first, i.first), second: copy(o.second, i.second) } : o;
    };
    return copy(out, tree);
  },
  // A repair at 0.6 of the size first, whose ratios the host stores, then the repair at the size: a ratio stored at
  // another size is drawn at this one (an effect of an effect). This is the host's repeat, not the repair's own passes
  // (`repairRatios` starts each pass from the stored ratio; the source mutant that starts from what the last pass wrote
  // is recorded in scripts/mutants.list.mjs as equivalent on the measured population, not listed.)
  "a ratio stored at another size is repaired again at this one": (tree, size, extra) =>
    repairLayout(repairLayout(tree, { ...size, containerWidthPx: size.containerWidthPx * 0.6, containerHeightPx: size.containerHeightPx * 0.6, ...extra }), { ...size, ...extra }),
  // The repair's old size-driven rules, put back after the real repair.
  "keep rule 2": afterRepair((tree, splits, size) =>
    mapSplits(tree, (split) => {
      // A pin that gives way (its side lands under it) would starve its sibling at its own length: drop it.
      const read = splits.get(split.id);
      if (read == null || read.a.fixed?.keep || read.b.fixed?.keep) return split;
      const d = decideSplit(extentOf(split, read.rect), gutterOf(split, size.config), storedRatio(split.ratio), read.a, read.b);
      if (read.a.fixed != null && d.a < read.a.fixed.length - TOL) return { ...split, first: withoutPin(split.first, dimOf(split.axis)) };
      if (read.a.fixed == null && read.b.fixed != null && d.b < read.b.fixed.length - TOL) return { ...split, second: withoutPin(split.second, dimOf(split.axis)) };
      return split;
    }),
  ),
  "keep rule 3": afterRepair((tree, splits) =>
    mapSplits(tree, (split) => {
      // A pin across its split larger than the split's box: drop it.
      const read = splits.get(split.id);
      if (read == null) return split;
      const across: TilingDimension = split.axis === "horizontal" ? "height" : "width";
      const cross = across === "height" ? read.rect.height : read.rect.width;
      const cut = (child: TilingLayoutNode): TilingLayoutNode => {
        if (child.kind !== "leaf" || child.collapsed === true) return child;
        const pin = pinOf(child, across);
        return pin != null && pin > cross + 0.5 ? withoutPin(child, across) : child;
      };
      return { ...split, first: cut(split.first), second: cut(split.second) };
    }),
  ),
};
const DRAW_STAND_INS: Record<string, Draw> = {
  // The 1 px guard gone: a pane reports its resize floor as it is, 0 under `bare`.
  "no 1 px guard": laidDraw((base, nodeOf, splitNodeOf, config) => ({
    ...base,
    floor: (child, axis, split) => {
      const own = base.floor!(child, axis, split);
      const node = nodeOf(child);
      if (node == null || isBinary(node)) return own;
      return { ...own, min: resolveAlongAxisFloor(node, axis === "x" ? "horizontal" : "vertical", splitNodeOf(split)?.minPaneSizePx, config).floorPx };
    },
  })),
  // A pane's floor lifted by half its split's gutter and 2 px, as the floor callback once reported it.
  "floor callback still lifts": laidDraw((base, nodeOf, _splitNodeOf, config) => ({
    ...base,
    floor: (child, axis, split) => {
      const own = base.floor!(child, axis, split);
      const node = nodeOf(child);
      return node == null || isBinary(node) ? own : { ...own, min: own.min + gutterOfMapped(split, config) / 2 + 2 };
    },
  })),
  // A nested split reporting its need plus half its parent's gutter, which placement then takes over the sum.
  "nested half gutter kept": laidDraw((base, _nodeOf, _splitNodeOf, config) => ({
    ...base,
    floor: (child, axis, split) => {
      if ("pane" in child || child.master != null || child.axis !== axis) return base.floor!(child, axis, split);
      return { min: splitNeed(child, axis, base) + gutterOfMapped(split, config) / 2, net: false };
    },
  })),
  // The ratio clamp before placement: each side's need against the extent less the gutter, 0.5 where both don't fit.
  "old ratio bound": walkWith({
    ...PLACEMENT_RULES,
    decide: (E, g, ratio, a, b, laid) => {
      const d = laid ?? decideSplit(E, g, ratio, a, b);
      if (!d.divider || d.step === "no-room" || !(E - g > 0)) return d;
      if (d.step === "squeezed") return { ...d, ratio: 0.5, a: Math.max(0, E / 2 - g / 2), b: Math.max(0, E / 2 - g / 2) };
      const net = a.net !== false && b.net !== false ? Math.max(0, NET_SHARE * E - g / 2) : 0;
      const lo = Math.max(a.need ?? 0, net) / (E - g);
      const hi = Math.max(lo, 1 - Math.max(b.need ?? 0, net) / (E - g));
      const r = Math.min(Math.max(unitOf(ratio), lo), hi);
      return { ...d, ratio: r, a: Math.max(0, E * r - g / 2), b: Math.max(0, E * (1 - r) - g / 2) };
    },
  }),
  "cross pin uncut": walkWith({ ...PLACEMENT_RULES, across: (pin, cross) => pin ?? cross }),
  "divider a full gutter under the gutter": walkWith({ ...PLACEMENT_RULES, noRoomStart: (origin, _extent, gutter) => origin + gutter }),
  // The exported sides with a kept side's net read from its floor, as for any pane.
  "kept side without net true": (tree, size) => {
    const drawn = realDraw(tree, size);
    const fix = (side: SplitSide, child: TilingLayoutNode, split: TilingSplitNode): SplitSide =>
      side.fixed?.keep ? { ...side, net: paneFloorOf(child, split.axis, split, size.config).net } : side;
    return { ...drawn, splits: new Map([...drawn.splits].map(([id, s]) => [id, { ...s, a: fix(s.a, s.node.first, s.node), b: fix(s.b, s.node.second, s.node) }])) };
  },
  // Each side's need as its own children summed with their gutters, without placement's net.
  "need from the split's own children summed without placement's net": (tree, size) => {
    const drawn = realDraw(tree, size);
    const summed = (node: TilingLayoutNode, d: TilingDimension, measuring: TilingSplitNode | null): number => {
      if (!isBinary(node)) return measuring == null ? 0 : paneFloorOf(node, axisOf(d), measuring, size.config).px;
      if (dimOf(node.axis) !== d) return Math.max(summed(node.first, d, measuring), summed(node.second, d, measuring));
      const side = (child: TilingLayoutNode): number => keptOf(child, node) ?? summed(child, d, node);
      return side(node.first) + side(node.second) + gutterOf(node, size.config);
    };
    const need = (child: TilingLayoutNode, split: TilingSplitNode): number => keptOf(child, split) ?? summed(child, dimOf(split.axis), split);
    return { ...drawn, splits: new Map([...drawn.splits].map(([id, s]) => [id, { ...s, a: { ...s.a, need: need(s.node.first, s.node) }, b: { ...s.b, need: need(s.node.second, s.node) } }])) };
  },
};

const MUTANTS: Record<string, { readonly impl: Impl; readonly owner: string }> = {
  identity: { impl: { ...REAL, repair: REPAIR_STAND_INS.identity! }, owner: "P4" },
  "always collapse": { impl: { ...REAL, repair: REPAIR_STAND_INS["always collapse"]! }, owner: "S" },
  "strip everything": { impl: { ...REAL, repair: REPAIR_STAND_INS["strip everything"]! }, owner: "S" },
  "always the default dwindle": { impl: { ...REAL, repair: REPAIR_STAND_INS["always the default dwindle"]! }, owner: "P7" },
  "repair stores 0.5 where placement squeezes": { impl: { ...REAL, repair: REPAIR_STAND_INS["repair stores 0.5 where placement squeezes"]! }, owner: "P4" },
  "repair writes a ratio under a fixed lead": { impl: { ...REAL, repair: REPAIR_STAND_INS["repair writes a ratio under a fixed lead"]! }, owner: "S" },
  "a ratio stored at another size is repaired again at this one": { impl: { ...REAL, repair: REPAIR_STAND_INS["a ratio stored at another size is repaired again at this one"]! }, owner: "E" },
  "keep rule 2": { impl: { ...REAL, repair: REPAIR_STAND_INS["keep rule 2"]! }, owner: "S" },
  "keep rule 3": { impl: { ...REAL, repair: REPAIR_STAND_INS["keep rule 3"]! }, owner: "S" },
  "a collapse turns to the other axis": { impl: { ...REAL, repair: REPAIR_STAND_INS["a collapse turns to the other axis"]! }, owner: "K" },
  "a fresh copy of what the repair left alone": { impl: { ...REAL, repair: REPAIR_STAND_INS["a fresh copy of what the repair left alone"]! }, owner: "K" },
  "no 1 px guard": { impl: { ...REAL, draw: DRAW_STAND_INS["no 1 px guard"]! }, owner: "P2" },
  "floor callback still lifts": { impl: { ...REAL, draw: DRAW_STAND_INS["floor callback still lifts"]! }, owner: "F" },
  "nested half gutter kept": { impl: { ...REAL, draw: DRAW_STAND_INS["nested half gutter kept"]! }, owner: "F" },
  "old ratio bound": { impl: { ...REAL, draw: DRAW_STAND_INS["old ratio bound"]! }, owner: "L" },
  "cross pin uncut": { impl: { ...REAL, draw: DRAW_STAND_INS["cross pin uncut"]! }, owner: "Sound" },
  "divider a full gutter under the gutter": { impl: { ...REAL, draw: DRAW_STAND_INS["divider a full gutter under the gutter"]! }, owner: "Sound" },
  "kept side without net true": { impl: { ...REAL, draw: DRAW_STAND_INS["kept side without net true"]! }, owner: "X" },
  "need from the split's own children summed without placement's net": {
    impl: { ...REAL, draw: DRAW_STAND_INS["need from the split's own children summed without placement's net"]! },
    owner: "F",
  },
  "raw ratio, not storedRatio": { impl: { ...REAL, ratioOf: (raw) => raw as number }, owner: "X" },
};

// ── the suite ─────────────────────────────────────────────────────────────────

/** S's inputs: random trees at the small sizes, the starving and cross-pin families, and a pin squeezed then unpinned. */
function sCases(seed: number, trees: number): SCase[] {
  const out: SCase[] = [];
  for (const c of randomCases(seed, trees, 6, false, SMALL, true)) out.push({ name: c.name, tree: c.tree, config: c.size.config, small: [c.size.containerWidthPx, c.size.containerHeightPx] });
  for (const c of [...starvingFamily(), ...crossPinFamily()]) out.push({ name: c.name, tree: c.tree, config: c.size.config, small: [240, 160] });
  // A pinned split squeezed at the small size (the pin and its sibling's need don't fit), unpinned later.
  const body = CONFIGS.body!;
  for (const [pin, ratio, w] of [[300, 0.3, 150], [260, 0.7, 180], [500, 0.2, 200]] as const) {
    const tree = S("s0", "horizontal", ratio, L("A", { sizing: widthPin(pin) }), S("s1", "vertical", 0.5, L("B"), L("C")));
    out.push({ name: `pinned split squeezed ${pin}@${w}, unpinned later`, tree, config: body, small: [w, 400], between: (t) => replaceLeaf(t, "L-A", (leaf) => withoutPin(leaf, "width") as TilingLeafNode) });
  }
  return out;
}

const record = (name: string, t: Tally): Tally => {
  REPORT[name] = t;
  return t;
};

describe("the split model (properties)", () => {
  it("the oracle is placement's own need of the mapped tree, at the root on both axes", () => {
    let judged = 0;
    for (const c of MAIN_TREES) {
      const { mapped, options } = laidWith(c.tree, sizeOf(c.config, [1000, 1000]));
      for (const [d, axis] of [["width", "x"], ["height", "y"]] as const) {
        judged += 1;
        expect(oracleRoot(c.tree, d, c.config)).toBeCloseTo(splitNeed(mapped, axis, options), 6);
      }
    }
    expect(judged).toBeGreaterThan(400);
  });

  it("F: fits is an equality: needs equal the oracle; at the need nothing is squeezed, 1 px under something no longer fits", () => {
    const t = record("F", fFits(REAL, MAIN_TREES, [...SIZES, ...TINY]));
    expect(t.sample).toBeUndefined();
    expect(t.judged).toBeGreaterThan(380);
    expect(counted(t, "netRaised")).toBeGreaterThanOrEqual(15);
    expect(counted(t, "keptPairs")).toBeGreaterThanOrEqual(10);
    expect(counted(t, "underSqueezed")).toBeGreaterThan(400);
    expect(counted(t, "squeezedByRatio")).toBeGreaterThan(1500);
    expect(counted(t, "fixedSqueezed")).toBeGreaterThan(200);
    expect(counted(t, "keptSteps")).toBeGreaterThan(300);
    expect(counted(t, "shortPinnedSkipped")).toBeGreaterThanOrEqual(5);
  });

  it("X: the export is the layout: what is drawn is placement's layout split by split, and where no pin decides, decideSplit of the exported sides is too", () => {
    const t = record("X", xExport(REAL, [...MAIN_CASES, ...TINY_CASES]));
    expect(t.sample).toBeUndefined();
    expect(counted(t, "splits")).toBeGreaterThan(7000);
    expect(counted(t, "oddRatios")).toBeGreaterThan(200);
    expect(counted(t, "kept")).toBeGreaterThan(450);
    expect(counted(t, "fixed")).toBeGreaterThan(700);
    expect(counted(t, "pinDecides")).toBeGreaterThan(700);
    // The walk the drawing stand-ins change one rule of draws placement's layout with placement's rules.
    const walk = walkWith(PLACEMENT_RULES);
    for (const c of [...MAIN_CASES, ...TINY_CASES].filter((_, i) => i % 3 === 0)) {
      const truth = realDraw(c.tree, c.size);
      const walked = walk(c.tree, c.size);
      for (const [id, rect] of truth.leaves) expect(rectsClose(walked.leaves.get(id), rect)).toBe(true);
    }
  });

  it("D1: a split made by a drop is measured as the layout it stands for", () => {
    const t = record("D1", d1DropFloors((options, child, axis, split) => options.floor!(child, axis, split)));
    expect(t.sample).toBeUndefined();
    expect(counted(t, "dropMadeSplits")).toBeGreaterThan(150);
    // A stub that reads every pane as a default leaf fails.
    const stub = d1DropFloors(() => ({ min: Math.max(resolveAlongAxisFloor(L("stub"), "horizontal", undefined, SITE).floorPx, 1), net: false }));
    expect(stub.failed).toBeGreaterThan(0);
  });
});

describe("the layout repair (properties)", () => {
  it("P1: repairing a repaired tree changes nothing, rebuild branches included", () => {
    const t = record("P1", p1Settles(REAL, P1_CASES));
    expect(t.sample).toBeUndefined();
    expect(counted(t, "rebuilds")).toBeGreaterThan(2000);
    // A tree with sound tiles is never swapped for the fallback or the default for its size (K has the cases).
    expect(counted(t, "geometryRebuilds")).toBe(0);
    expect(p1Settles(REAL, unsettlingFamily()).failed).toBe(0);
  });

  it("P2: where every split fits, no pane under 1 px and no overlap, a 0 floor beside a long pin included", () => {
    const t = record("P2", p2NoSliverWhereFits(REAL, [...MAIN_CASES, ...squeezedFamily(), ...barePinFamily()]));
    expect(t.sample).toBeUndefined();
    expect(t.judged).toBeGreaterThan(1400);
    expect(counted(t, "nearOnePx")).toBeGreaterThan(60);
  });

  it("L: where the tree fits, every pane lands at or above its floor, with the three stated exceptions", () => {
    const t = record("L", lFloorsLand(REAL, [...MAIN_CASES, ...squeezedFamily(), ...starvingFamily(), ...crossPinFamily()]));
    expect(t.sample).toBeUndefined();
    expect(t.judged).toBeGreaterThan(1500);
    expect(counted(t, "atFloor")).toBeGreaterThan(1400);
    expect(counted(t, "pinnedBelowFloor")).toBeGreaterThan(120);
    expect(counted(t, "insideShortPinned")).toBeGreaterThan(25);
  });

  it("Sound: at every size, down to under the gutter, every pane is inside the container and none overlap", () => {
    const t = record("Sound", soundEverywhere(REAL, [...MAIN_CASES, ...TINY_CASES, ...crossPinFamily()]));
    expect(t.sample).toBeUndefined();
    expect(counted(t, "noRoom")).toBeGreaterThan(1000);
    expect(counted(t, "notFitting")).toBeGreaterThan(1800);
  });

  it("S: repaired at a small size, then at a large one: no pin or collapse is lost, ratios differ only where a ratio decided", () => {
    const t = record("S", sNoStateLostToASize(REAL, sCases(35, 80)));
    expect(t.sample).toBeUndefined();
    // A pane under 1 px at the small size: the repair keeps the tree there, so it comes back at the large one.
    expect(counted(t, "zeroAreaAtSmall")).toBeGreaterThanOrEqual(20);
    expect(counted(t, "pinsJudged")).toBeGreaterThan(650);
    expect(counted(t, "pinSqueezed")).toBeGreaterThan(60);
    expect(counted(t, "pinDecided")).toBeGreaterThan(150);
    expect(counted(t, "ratiosStored")).toBeGreaterThan(750);
    // Measured: 1 of 794 stored ratios follows a box that lies elsewhere in the two trees (the other 793 keep the box).
    expect(counted(t, "ratiosFollowingABox")).toBeGreaterThanOrEqual(1);
  });

  it("P3: requiresRepair is the repair's own answer, and a repaired tree where every split fits is ok", () => {
    const t = record("P3", p3CheckIsRepair(REAL, [...MAIN_CASES, ...TINY_CASES, ...squeezedFamily(), ...starvingFamily(), ...crossPinFamily(), ...barePinFamily()]));
    expect(t.sample).toBeUndefined();
    expect(counted(t, "fitting")).toBeGreaterThan(1400);
  });

  it("P4: one layout: a repaired tree is drawn at its stored ratios where its ratio decides", () => {
    const t = record("P4", p4OneLayout(REAL, [...MAIN_CASES, ...TINY_CASES]));
    expect(t.sample).toBeUndefined();
    expect(t.judged).toBeGreaterThan(4500);
    expect(counted(t, "squeezed")).toBeGreaterThan(1100);
  });

  it("E: every repaired ratio is the stored one to the bit, or the stored one's ratio in effect in the box the repaired tree draws it in", () => {
    const t = record("E", eStoredOrInEffect(REAL, [...MAIN_CASES, ...TINY_CASES, ...squeezedFamily(), ...starvingFamily(), ...crossPinFamily(), ...barePinFamily()]));
    expect(t.sample).toBeUndefined();
    // Measured: 7359 splits judged, 4878 stored to the bit, 2481 in effect of the stored one (2466 of them moved).
    expect(t.judged).toBeGreaterThan(3600);
    expect(counted(t, "storedToTheBit")).toBeGreaterThan(2400);
    expect(counted(t, "inEffectOfTheStored")).toBeGreaterThan(1200);
    expect(counted(t, "moved")).toBeGreaterThan(1200);
  });

  it("boxes: at the size the repair ran, storing the ratios in effect moves no box, in one pass, in the repair's passes, or for every split", () => {
    // Placement's own property (storing every ratio in effect gives the same boxes), held by the repair's ratios at the
    // same size. What moves a box is a ratio stored at one size and drawn at another (S's `ratiosFollowingABox`).
    const same = (a: Rect | undefined, b: Rect): boolean => a != null && Math.abs(a.x - b.x) <= TOL && Math.abs(a.y - b.y) <= TOL && Math.abs(a.width - b.width) <= TOL && Math.abs(a.height - b.height) <= TOL;
    const moved = (before: Drawn, after: Drawn): boolean =>
      [...before.boxes].some(([id, r]) => !same(after.boxes.get(id), r)) || [...before.leaves].some(([id, r]) => !same(after.leaves.get(id), r));
    const counts = { cases: 0, onePassMoves: 0, fullMoves: 0, everyInEffectMoves: 0 };
    for (const c of [...MAIN_CASES, ...TINY_CASES, ...squeezedFamily(), ...starvingFamily(), ...crossPinFamily(), ...barePinFamily()]) {
      if (c.size.containerWidthPx <= 1 || c.size.containerHeightPx <= 1) continue;
      counts.cases++;
      const base = realDraw(c.tree, c.size);
      const w = c.size.containerWidthPx;
      const h = c.size.containerHeightPx;
      const one = repairRatios(c.tree, w, h, c.size.config, 1).tree;
      const full = repairRatios(c.tree, w, h, c.size.config).tree;
      const every = mapSplits(c.tree, (s) => (base.splits.has(s.id) ? { ...s, ratio: base.splits.get(s.id)!.ratio } : s));
      if (moved(base, realDraw(one, c.size))) counts.onePassMoves++;
      if (moved(base, realDraw(full, c.size))) counts.fullMoves++;
      if (moved(base, realDraw(every, c.size))) counts.everyInEffectMoves++;
    }
    // Measured: 3055 cases.
    expect(counts.cases).toBeGreaterThan(1500);
    expect(counts).toEqual({ cases: counts.cases, onePassMoves: 0, fullMoves: 0, everyInEffectMoves: 0 });
  });

  it("the passes: a repair settles within the tree's depth, and a bound larger than the depth finds the same tree", () => {
    let checked = 0;
    let deepest = 0;
    let atTheBound = 0;
    for (const c of [...MAIN_CASES, ...squeezedFamily(), ...starvingFamily(), ...crossPinFamily(), ...barePinFamily()]) {
      if (c.size.containerWidthPx <= 1 || c.size.containerHeightPx <= 1) continue;
      const depth = splitDepth(c.tree);
      const bounded = repairRatios(c.tree, c.size.containerWidthPx, c.size.containerHeightPx, c.size.config);
      const free = repairRatios(c.tree, c.size.containerWidthPx, c.size.containerHeightPx, c.size.config, depth + 5);
      // One pass more than the bound finds nothing to move: the passes that moved a ratio are at most the depth.
      expect(free.passes).toBeLessThanOrEqual(depth + 1);
      // (`bounded.passes <= depth` is the loop's own bound and cannot fail; the free run above is the claim.)
      expect(free.tree).toEqual(bounded.tree);
      deepest = Math.max(deepest, depth);
      if (bounded.passes === depth && depth > 0) atTheBound++;
      checked++;
    }
    // Measured: 2055 trees, the deepest 5 levels, 386 that use every pass up to the bound.
    expect(checked).toBeGreaterThan(1000);
    expect(deepest).toBeGreaterThanOrEqual(4);
    expect(atTheBound).toBeGreaterThan(190);
  });

  it("P5: a healthy tree is left as it is, by reference", () => {
    const t = record("P5", p5HealthyUntouched(REAL, MAIN_CASES));
    expect(t.sample).toBeUndefined();
    expect(t.judged).toBeGreaterThan(2200);
    expect(counted(t, "repairedHealthy")).toBeGreaterThan(1400);
  });

  it("P7: a tree where every split fits is never replaced by the fallback or the default", () => {
    const t = record("P7", p7NeverRebuilt(REAL, [...MAIN_CASES, ...squeezedFamily()]));
    expect(t.sample).toBeUndefined();
    expect(counted(t, "changed")).toBeGreaterThanOrEqual(squeezedFamily().length / 2);
  });

  it("K: a tree with sound tiles keeps its shape at any size, and what the repair leaves alone by reference", () => {
    const t = record("K", kKeepsTree(REAL, K_CASES));
    expect(t.sample).toBeUndefined();
    expect(t.judged).toBeGreaterThan(5000);
    expect(counted(t, "zeroArea")).toBeGreaterThan(550);
    // The cases the repair used to swap: a pane under 1 px, and the default row would have none.
    expect(counted(t, "defaultWouldFit")).toBeGreaterThan(150);
    expect(counted(t, "zeroAreaCollapsed")).toBeGreaterThan(150);
    expect(counted(t, "zeroAreaSameReference")).toBeGreaterThan(200);
    expect(counted(t, "subtreeShared")).toBeGreaterThan(2500);
  });

  it("R: requiresRebuild is the tile check at any size; a zero-area pane is never ok", () => {
    const t = record("R", rReport(K_CASES));
    expect(t.sample).toBeUndefined();
    expect(counted(t, "zeroArea")).toBeGreaterThan(550);
    expect(counted(t, "zeroAreaUntouched")).toBeGreaterThan(200);
  });

  it("fill slack is placement's: only a split box narrower than its gutter (two kept lengths aside), by that shortfall", () => {
    const t = tally();
    for (const c of [...MAIN_CASES, ...TINY_CASES]) {
      const W = c.size.containerWidthPx;
      const H = c.size.containerHeightPx;
      if (W <= 1 || H <= 1) continue;
      t.judged += 1;
      let want = 0;
      for (const read of realDraw(c.tree, c.size).splits.values()) {
        if (read.a.fixed?.keep && read.b.fixed?.keep) continue;
        const extent = extentOf(read.node, read.rect);
        const g = gutterOf(read.node, c.size.config);
        if (extent < g * (1 - 1e-9)) want = Math.max(want, g - extent);
      }
      if (want > 0) bump(t, "underGutter");
      const got = measureLayoutFillSlackPx(c.tree, c.size);
      if (Math.abs(got - want) > 1e-9) fail(t, c.name, c.tree, `slack ${got}, boxes under their gutter by ${want}`);
    }
    record("fill slack", t);
    expect(t.sample).toBeUndefined();
    expect(counted(t, "underGutter")).toBeGreaterThan(350);
  });

  it("M1: a master split's subtree is left as it is, by reference, at every size", () => {
    let judged = 0;
    for (const c of randomCases(32, 24, 4, false)) {
      const tree = clone(c.tree);
      const out = repairLayout(tree, c.size);
      const masters = (node: TilingLayoutNode, path: string[] = []): string[][] =>
        node.kind !== "split" ? [] : node.layoutMode === "master" ? [path] : [...masters(node.first, [...path, "first"]), ...masters(node.second, [...path, "second"])];
      for (const path of masters(tree)) {
        const at = (node: TilingLayoutNode): TilingLayoutNode => path.reduce((n, key) => (n as TilingSplitNode)[key as "first"], node);
        if (out.kind === "split" && out.id.startsWith("split-")) continue;
        judged += 1;
        const before = at(tree) as TilingSplitNode;
        const after = at(out) as TilingSplitNode;
        expect(after.first).toBe(before.first);
        expect(after.second).toBe(before.second);
      }
    }
    expect(judged).toBeGreaterThan(20);
  });
});

describe("edits and loaders land on a settled tree", () => {
  it("E1: a divider at either end or nudged, a collapse toggle, a grow, a swap, then the repair: ok where every split fits", () => {
    let judged = 0;
    for (const c of randomCases(34, 40, 4, false)) {
      if (hasMaster(c.tree) || !fitsEverywhere(c.tree, c.size)) continue;
      const edits: TilingLayoutNode[] = [];
      for (const split of binarySplits(c.tree)) {
        edits.push(updateSplitRatio(c.tree, split.id, 0), updateSplitRatio(c.tree, split.id, 1));
        edits.push(updateSplitRatio(c.tree, split.id, split.ratio - 0.02), updateSplitRatio(c.tree, split.id, split.ratio + 0.02));
      }
      const ids = leaves(c.tree).map((leaf) => leaf.id);
      if (ids.length >= 2) edits.push(swapLeafTiles(c.tree, ids[0]!, ids[ids.length - 1]!));
      for (const leaf of leaves(c.tree)) {
        edits.push(setLeafCollapsed(c.tree, leaf.id, leaf.collapsed !== true, c.size.config.collapsedExtentPx ?? 40));
        edits.push(growLeafToward(c.tree, leaf.id, "right", { containerSizePx: c.size.containerWidthPx, gapPx: c.size.config.gapPx, minPaneSizePx: c.size.config.minPaneSizePx }));
      }
      for (const edited of edits) {
        if (!fitsEverywhere(edited, c.size)) continue;
        judged += 1;
        const out = repairLayout(clone(edited), c.size);
        expect(assertLayoutIntegrity(out, c.size).ok).toBe(true);
      }
    }
    expect(judged).toBeGreaterThan(300);
  });

  it("L1: a loader returns the saved tree or an ok tree; loading twice is loading once; one rule for both loaders", () => {
    let replaced = 0;
    let kept = 0;
    for (const c of randomCases(32, 24, 4, false)) {
      const saved = clone(c.tree);
      const once = fitSavedLayout(saved, c.size);
      if (once === saved) kept += 1;
      else {
        replaced += 1;
        expect(assertLayoutIntegrity(once, c.size).ok).toBe(true);
      }
      expect(fitSavedLayout(once, c.size)).toBe(once);
      // The set helper and the single-tree helper give the same tree, with a host fallback that is another tree
      // (a stacked dwindle under a sentinel id): it never comes back for the size alone, on load or on commit.
      const set = repairWorkspaceSet({ activeId: "a", workspaces: [{ id: "a", name: "A", layout: clone(c.tree) }] }, { geometry: c.size });
      const storage = createMemoryStorage();
      storage.setItem("k", JSON.stringify(c.tree));
      const dwindle = buildDefaultDwindleLayout(tileIdsOf(c.tree), "vertical");
      const fallbackLayout: TilingLayoutNode = dwindle.kind === "split" ? { ...dwindle, id: SENTINEL_ID } : dwindle;
      const persisted = createPersistedTilingLayout({
        storageKey: "k",
        expectedTileIds: tileIdsOf(c.tree),
        fallbackLayout,
        config: c.size.config,
        storage,
        resolveContainerSize: () => c.size,
      });
      const single = persisted.load();
      expect(set.set.workspaces[0]!.layout).toEqual(single);
      expect(single.kind === "split" && single.id === SENTINEL_ID && !(c.tree.kind === "split" && c.tree.id === SENTINEL_ID)).toBe(false);
      const committed = persisted.commit(clone(c.tree));
      expect(committed).toEqual(single);
      expect(JSON.parse(storage.getItem("k") as string)).toEqual(single);
    }
    expect(replaced).toBeGreaterThan(50);
    expect(kept).toBeGreaterThan(50);
  });

  it("a collapse survives a small window, by S on its own sample", () => {
    const cases = randomCases(36, 80, 4, false, [[390, 700]], true).filter((c) => collapsedCount(c.tree) > 0);
    const t = sNoStateLostToASize(REAL, cases.map((c) => ({ name: c.name, tree: c.tree, config: c.size.config, small: [390, 700] as const })));
    expect(t.sample).toBeUndefined();
    expect(t.judged).toBeGreaterThan(20);
  });
});

describe("the mutant arm: every stand-in fails at least one property", () => {
  const ARM_CASES: Case[] = [
    ...MAIN_CASES.filter((_, i) => i % 4 === 0),
    ...TINY_CASES.filter((_, i) => i % 4 === 0),
    ...squeezedFamily(),
    ...starvingFamily(),
    ...crossPinFamily(),
    ...barePinFamily(),
  ];
  const ARM_TREES: TreeCase[] = [...MAIN_TREES.filter((_, i) => i % 3 === 0), ...netFamily()];
  const ARM_S: SCase[] = sCases(35, 20);
  const ARM_P1: Case[] = P1_CASES.filter((_, i) => i % 10 === 0);
  const ARM_K: Case[] = [...longSideFamily(), ...MAIN_CASES.filter((_, i) => i % 4 === 0)];
  /**
   * A property over its arm sample. A stand-in is judged only on the cases the real code passes, so a kill is the
   * stand-in's own and never a case the real code fails too; "the real code fails none" judges every case.
   */
  const armProperty = <C,>(cases: ReadonlyArray<C>, run: (impl: Impl, cases: ReadonlyArray<C>, quick: boolean) => Tally) => {
    let passing: ReadonlyArray<C> | null = null;
    return {
      all: (impl: Impl): number => run(impl, cases, false).failed,
      onPassing: (impl: Impl): number => {
        passing ??= cases.filter((c) => run(REAL, [c], false).failed === 0);
        return run(impl, passing, true).failed;
      },
    };
  };
  const ARM = {
    F: armProperty(ARM_TREES, (impl, cs, quick) => fFits(impl, cs, [[320, 240], [30, 20]], quick)),
    X: armProperty(ARM_CASES, xExport),
    P1: armProperty(ARM_P1, p1Settles),
    P2: armProperty(ARM_CASES, p2NoSliverWhereFits),
    L: armProperty(ARM_CASES, lFloorsLand),
    Sound: armProperty(ARM_CASES, soundEverywhere),
    S: armProperty(ARM_S, sNoStateLostToASize),
    P3: armProperty(ARM_CASES, p3CheckIsRepair),
    P4: armProperty(ARM_CASES, p4OneLayout),
    E: armProperty(ARM_CASES, eStoredOrInEffect),
    P5: armProperty(ARM_CASES, p5HealthyUntouched),
    P7: armProperty(ARM_CASES, p7NeverRebuilt),
    K: armProperty(ARM_K, kKeepsTree),
  };
  const KILLS: Record<string, string[]> = {};
  afterAll(() => console.log(`mutant kills\n${Object.entries(KILLS).map(([name, by]) => `${name}: ${by.join(" ")}`).join("\n")}`));

  for (const [name, { impl, owner }] of Object.entries(MUTANTS)) {
    it(`the stand-in "${name}" fails ${owner}`, () => {
      const failed = Object.fromEntries(Object.entries(ARM).map(([property, p]) => [property, p.onPassing(impl)]));
      KILLS[name] = Object.entries(failed).filter(([, n]) => n > 0).map(([property]) => property);
      expect(failed[owner]).toBeGreaterThan(0);
    });
  }

  it("the real code fails none", () => {
    const failed = Object.fromEntries(Object.entries(ARM).map(([property, p]) => [property, p.all(REAL)]));
    expect(failed).toEqual({ F: 0, X: 0, P1: 0, P2: 0, L: 0, Sound: 0, S: 0, P3: 0, P4: 0, E: 0, P5: 0, P7: 0, K: 0 });
  });
});
