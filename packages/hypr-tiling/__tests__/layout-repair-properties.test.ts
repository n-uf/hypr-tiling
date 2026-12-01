/**
 * The layout repair and the split model, as properties over seeded trees and sizes.
 *
 * - **The witness** decides "fits" without the split model: placement's own layout with no floor callback (only the
 *   pin semantics), over a grid of ratios for each binary split, asking that every pane lands inside the container,
 *   overlaps no other and is at least its landing (`max(1, floor − boundary gutter / 2)`, the floor read from the
 *   unchanged `resolveAlongAxisFloor` chain). It is exact up to three binary splits on the grid; a miss is a false
 *   "doesn't fit", the safe direction.
 * - **The need** decides "fits" for the repair (`subtreeNeedPx`): soundness (need fits ⇒ witness fits) and a bounded
 *   gap the other way are properties here, because placement's clamp, which the renderer applies, is stricter than a
 *   purely geometric fit by up to a gutter per split.
 * - Every property takes the repair (or the need) as a parameter, and a mutant arm runs it against stand-ins that
 *   must each fail at least one property: the near misses (no pin drops, no lift, no nested half gutter, the drop
 *   preview on a stub) and the gross ones (identity, always collapse, strip everything, always the default dwindle).
 * - The canaries assert three behaviours of placement that the repair's stand-ins cancel; when placement changes,
 *   they go red and name what to delete.
 */
import { describe, expect, it } from "@jest/globals";
import { dropOnPane, layoutSplitTree, type PaneRegion, type Split } from "@n-uf/placement/tiling";
import { CONFIGS, randomTree, seeded, tilesOf } from "./golden/cases";
import {
  assertLayoutIntegrity,
  buildDefaultDwindleLayout,
  fitSavedLayout,
  repairLayout,
} from "../engine/layout-normalize";
import { collectLeafFootprints, mapLayoutToSplit, resolveLayoutGeometry, sizingSplitOptions } from "../engine/leaf-geometry";
import { createPersistedTilingLayout } from "../engine/persisted-layout";
import { createMemoryStorage } from "../engine/persisted-shared";
import { resolveAlongAxisFloor, splitAxisDimension, splitBoundaryGutterPx } from "../engine/pane-sizing";
import {
  PLACEMENT_LANDING_SHORTFALL,
  resizeRules,
  sideFloor,
  staticPinPx,
  subtreeNeedPx,
  zeroFreeRules,
} from "../engine/split-fit";
import { growLeafToward, setLeafCollapsed, swapLeafTiles, updateSplitRatio } from "../engine/state";
import { repairWorkspaceSet } from "../engine/workspace-set";
import type {
  TilingDimension,
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingSplitNode,
} from "../engine/types";

// ── setup ─────────────────────────────────────────────────────────────────────

const SITE: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8 };
const CONFIG_LIST: ReadonlyArray<readonly [string, TilingLayoutConfig]> = [["site", SITE], ...Object.entries(CONFIGS)];
const SIZES: ReadonlyArray<readonly [number, number]> = [[1440, 900], [800, 1280], [390, 700], [320, 240], [240, 160]];
const SMALL: ReadonlyArray<readonly [number, number]> = [[320, 240], [240, 160]];

type Size = { readonly config: TilingLayoutConfig; readonly containerWidthPx: number; readonly containerHeightPx: number };
type Extra = { readonly expectedTileIds?: ReadonlyArray<string>; readonly fallbackLayout?: TilingLayoutNode };
type Repair = (tree: TilingLayoutNode, size: Size, extra?: Extra) => TilingLayoutNode;
type Need = (tree: TilingLayoutNode, dimension: TilingDimension, config: TilingLayoutConfig) => number;
type Rect = { x: number; y: number; width: number; height: number };

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const deepEqual = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const sizeOf = (config: TilingLayoutConfig, [w, h]: readonly [number, number]): Size => ({ config, containerWidthPx: w, containerHeightPx: h });

const realRepair: Repair = (tree, size, extra) => repairLayout(tree, { ...size, ...extra });
const realNeed: Need = (tree, dimension, config) => subtreeNeedPx(tree, dimension, null, resizeRules(config));
const needFits = (need: Need, tree: TilingLayoutNode, size: Size): boolean =>
  need(tree, "width", size.config) <= size.containerWidthPx && need(tree, "height", size.config) <= size.containerHeightPx;

function leaves(node: TilingLayoutNode): TilingLeafNode[] {
  if (node.kind === "leaf") return [node];
  if (node.kind === "group") return [...node.members];
  return [...leaves(node.first), ...leaves(node.second)];
}
const hasMaster = (node: TilingLayoutNode): boolean =>
  node.kind === "split" && (node.layoutMode === "master" || hasMaster(node.first) || hasMaster(node.second));
const binarySplits = (node: TilingLayoutNode, out: TilingSplitNode[] = []): TilingSplitNode[] => {
  if (node.kind !== "split" || node.layoutMode === "master") return out;
  out.push(node);
  binarySplits(node.first, out);
  binarySplits(node.second, out);
  return out;
};
const tileIdsOf = (node: TilingLayoutNode): string[] => leaves(node).map((leaf) => leaf.tileId);
const collapsedCount = (node: TilingLayoutNode): number => leaves(node).filter((leaf) => leaf.collapsed === true).length;
const pinCount = (node: TilingLayoutNode): number =>
  leaves(node).filter((leaf) => leaf.collapsed !== true && (staticPinPx(leaf, "width") != null || staticPinPx(leaf, "height") != null)).length;

function footprints(tree: TilingLayoutNode, size: Size): Rect[] {
  return collectLeafFootprints(tree, 0, 0, size.containerWidthPx, size.containerHeightPx, size.config).map((f) => ({
    x: f.left,
    y: f.top,
    width: f.width,
    height: f.height,
  }));
}
function overlaps(rects: ReadonlyArray<Rect>): boolean {
  for (let i = 0; i < rects.length; i += 1) {
    for (let j = i + 1; j < rects.length; j += 1) {
      const a = rects[i]!;
      const b = rects[j]!;
      if (a.width < 1 || a.height < 1 || b.width < 1 || b.height < 1) continue;
      const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      if (w > 0.5 && h > 0.5) return true;
    }
  }
  return false;
}
const zeroArea = (tree: TilingLayoutNode, size: Size): boolean => footprints(tree, size).some((r) => r.width < 1 || r.height < 1);

// ── the witness (the one copy) ────────────────────────────────────────────────

/** Placement's layout of `tree` with no floor callback: the pin semantics only. */
function laidWithoutFloors(tree: TilingLayoutNode, w: number, h: number, config: TilingLayoutConfig): Rect[] {
  const nodes = new Map<Split<number>, TilingLayoutNode>();
  const splits = new Map<string, TilingSplitNode>();
  let key = 0;
  let id = 0;
  const mapped = mapLayoutToSplit<number>(
    tree,
    () => key++,
    (split) => {
      const splitId = String(id++);
      splits.set(splitId, split);
      return splitId;
    },
    (m, node) => nodes.set(m, node),
  );
  const { floor: _floor, ...withoutFloors } = sizingSplitOptions<number>(
    config,
    (child) => nodes.get(child),
    (split) => ("pane" in split || split.id === undefined ? undefined : splits.get(split.id)),
  );
  const laid = layoutSplitTree(mapped, { x: 0, y: 0, width: w, height: h }, withoutFloors);
  const rects: Rect[] = [];
  for (const [pane, rect] of laid.panes) rects[pane] = rect;
  return rects;
}

/** Each pane's least width and height: its floor's landing at its boundary, at least 1 px; a pinned side 1 px. */
function landings(tree: TilingLayoutNode, config: TilingLayoutConfig): Array<{ w: number; h: number }> {
  const out: Array<{ w: number; h: number }> = [];
  const least = (pane: TilingLeafNode | TilingGroupNode, dimension: TilingDimension, boundary: TilingSplitNode | null): number => {
    if (pane.sizing?.[dimension] === "static" || boundary == null) return 1;
    const gutter = splitBoundaryGutterPx(boundary.gapPx ?? config.gapPx, config.handleSizePx);
    const floor = resolveAlongAxisFloor(pane, dimension === "width" ? "horizontal" : "vertical", boundary.minPaneSizePx, config).floorPx;
    return Math.max(1, floor - gutter / 2);
  };
  const walk = (node: TilingLayoutNode, bw: TilingSplitNode | null, bh: TilingSplitNode | null, flat: boolean): void => {
    if (node.kind !== "split") {
      out.push({ w: least(node, "width", bw), h: least(node, "height", bh) });
      return;
    }
    if (flat || node.layoutMode === "master") {
      walk(node.first, bw, bh, true);
      walk(node.second, bw, bh, true);
      return;
    }
    walk(node.first, node.axis === "horizontal" ? node : bw, node.axis === "vertical" ? node : bh, false);
    walk(node.second, node.axis === "horizontal" ? node : bw, node.axis === "vertical" ? node : bh, false);
  };
  walk(tree, null, null, false);
  return out;
}

function meets(tree: TilingLayoutNode, size: Size, floors: boolean): boolean {
  const w = size.containerWidthPx;
  const h = size.containerHeightPx;
  const rects = laidWithoutFloors(tree, w, h, size.config);
  const least = landings(tree, size.config);
  for (let i = 0; i < rects.length; i += 1) {
    const r = rects[i]!;
    const q = floors ? least[i]! : { w: 1, h: 1 };
    if (r.width < q.w - 1e-6 || r.height < q.h - 1e-6) return false;
    if (r.x < -1e-6 || r.y < -1e-6 || r.x + r.width > w + 1e-6 || r.y + r.height > h + 1e-6) return false;
  }
  return !overlaps(rects);
}

const GRID: ReadonlyArray<number> = [0.02, ...Array.from({ length: 11 }, (_, i) => (i + 1) / 12), 0.98];

function withRatios(tree: TilingLayoutNode, ratios: ReadonlyArray<number>, at = { i: 0 }): TilingLayoutNode {
  if (tree.kind !== "split" || tree.layoutMode === "master") return tree;
  const ratio = ratios[at.i++]!;
  const first = withRatios(tree.first, ratios, at);
  return { ...tree, ratio, first, second: withRatios(tree.second, ratios, at) };
}

/** Whether some grid of ratios lays `tree` out within `size` (floors, or only 1 px). Trees of up to 3 binary splits. */
function witnessFits(tree: TilingLayoutNode, size: Size, floors: boolean = true): boolean {
  const splits = binarySplits(tree);
  if (splits.length > 3) throw new Error("the witness is exact up to three binary splits");
  const ratios: number[] = splits.map(() => 0.5);
  const search = (i: number): boolean => {
    if (i === splits.length) return meets(withRatios(tree, ratios), size, floors);
    for (const ratio of GRID) {
      ratios[i] = ratio;
      if (search(i + 1)) return true;
    }
    return false;
  };
  return search(0);
}

const stripPins = (node: TilingLayoutNode): TilingLayoutNode => {
  if (node.kind === "leaf") {
    if (node.collapsed === true || node.sizing == null) return node;
    const { sizing: _sizing, ...rest } = node;
    return rest;
  }
  if (node.kind === "group") return node;
  return { ...node, first: stripPins(node.first), second: stripPins(node.second) };
};

// ── inputs ────────────────────────────────────────────────────────────────────

interface Case {
  readonly name: string;
  readonly tree: TilingLayoutNode;
  readonly size: Size;
  readonly extra?: Extra;
}

/** Random trees, 40 % with a collapsed root ratio; with `rebuild`, 30 % also reach the rebuild branches. */
function randomCases(seed: number, trees: number, maxTiles: number, rebuild: boolean, sizes = SIZES): Case[] {
  const r = seeded(seed);
  const out: Case[] = [];
  for (let i = 0; i < trees; i += 1) {
    const tiles = tilesOf(1 + Math.floor(r() * maxTiles));
    let tree = randomTree(r, tiles, r() < 0.6);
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
      for (const wh of sizes) out.push({ name: `${name}@${wh[0]}x${wh[1]}#${i}`, tree, size: sizeOf(config, wh), extra });
    }
  }
  return out;
}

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
const S = (id: string, axis: "horizontal" | "vertical", ratio: number, first: TilingLayoutNode, second: TilingLayoutNode): TilingSplitNode => ({
  kind: "split",
  id,
  axis,
  ratio,
  first,
  second,
});
const collapsedPane = (id: string, axis: "horizontal" | "vertical", restore: TilingLeafNode["sizing"]): TilingLeafNode =>
  axis === "horizontal"
    ? L(id, { sizing: { width: "static", widthPx: 40 }, collapsed: true, collapsedDimension: "width", collapsedRestore: restore })
    : L(id, { sizing: { height: "static", heightPx: 40 }, collapsed: true, collapsedDimension: "height", collapsedRestore: restore });

/** Built so main's repair does not settle: a collapsed pane whose restored pin doesn't fit, in a small window. */
function unsettlingFamily(): Case[] {
  const out: Case[] = [];
  for (const restore of [97, 120, 150]) {
    for (const outer of [0.6, 0.795, 0.85]) {
      const tree = S("s0", "horizontal", outer, S("s1", "vertical", 0.5, L("A"), L("B")), S("s2", "horizontal", 0.5, collapsedPane("C", "horizontal", { width: "static", widthPx: restore }), L("D")));
      for (const wh of SMALL) out.push({ name: `unsettling ${restore}/${outer}@${wh[0]}`, tree, size: sizeOf(SITE, wh) });
    }
  }
  return out;
}

/** A nested column (or row) under a collapsed root ratio: a pane at 0 px unless the clamp honours what it needs. */
function squeezedFamily(): Case[] {
  const out: Case[] = [];
  for (const axis of ["vertical", "horizontal"] as const) {
    for (const ratio of [0.005, 0.995]) {
      const nested = S("s1", axis, 0.5, L("A"), S("s2", axis, 0.5, L("B"), L("C")));
      const tree = ratio < 0.5 ? S("s0", axis, ratio, nested, L("D")) : S("s0", axis, ratio, L("D"), nested);
      for (const [, config] of CONFIG_LIST) for (const wh of [[1440, 900], [800, 1280]] as const) out.push({ name: `squeezed ${axis} ${ratio}`, tree, size: sizeOf(config, wh) });
    }
  }
  return out;
}

/** A pin that starves a nested row: fits only with the pin dropped. */
function starvingFamily(): Case[] {
  const out: Case[] = [];
  for (const pin of [300, 330, 350]) {
    const tree = S("s0", "horizontal", 0.5, L("A", { sizing: { width: "static", widthPx: pin } }), S("s1", "horizontal", 0.5, L("B"), L("C")));
    for (const w of [400, 420]) out.push({ name: `starving ${pin}@${w}`, tree, size: sizeOf(SITE, [w, 700]) });
  }
  // Read 2's regression case (site config, 240 x 160).
  out.push({
    name: "starving 240x160",
    tree: S("s0", "horizontal", 0.995, S("s1", "horizontal", 0.482, L("A"), S("s2", "horizontal", 0.568, L("B"), L("C"))), L("D", { sizing: { width: "static", widthPx: 153 } })),
    size: sizeOf(SITE, [240, 160]),
  });
  return out;
}

/** A pin across its split a few px larger than its box: it reaches into the gutter and harms nothing, so it stays. */
function harmlessCrossPinFamily(): Case[] {
  return [3, 5, 8].map((over): Case => {
    const box = 900 * 0.5 - 11;
    const tree = S("s0", "vertical", 0.5, S("s1", "horizontal", 0.5, L("A", { sizing: { height: "static", heightPx: box + over } }), L("B")), L("C"));
    return { name: `harmless cross pin +${over}`, tree, size: sizeOf(SITE, [1440, 900]) };
  });
}

/**
 * A rebuild for geometry alone: a row of four that doesn't fit a narrow window, with a stacked fallback that does
 * (the repair's own rebuild; a loader never swaps a tree for its size, see L1).
 */
function geometryRebuildFamily(): Case[] {
  const tree: TilingLayoutNode = S("s0", "horizontal", 0.995, S("s1", "horizontal", 0.5, L("A"), S("s2", "horizontal", 0.5, L("B"), L("C"))), L("D"));
  const fallbackLayout: TilingLayoutNode = S("fb0", "vertical", 0.5, S("fb1", "vertical", 0.5, L("A"), L("B")), S("fb2", "vertical", 0.5, L("C"), L("D")));
  return [120, 140, 160].map((w): Case => ({ name: `geometry rebuild @${w}`, tree, size: sizeOf(SITE, [w, 900]), extra: { fallbackLayout } }));
}

const P1_CASES: Case[] = [
  ...randomCases(31, 240, 6, true, SMALL),
  ...randomCases(37, 60, 6, true),
  ...unsettlingFamily(),
  ...geometryRebuildFamily(),
];
const WITNESS_CASES: Case[] = randomCases(32, 24, 4, false);

// ── the properties ────────────────────────────────────────────────────────────

interface Tally {
  judged: number;
  fired: number;
  failed: number;
  sample?: string;
}
const tally = (): Tally => ({ judged: 0, fired: 0, failed: 0 });
const fail = (t: Tally, c: Case, detail = ""): void => {
  t.failed += 1;
  t.sample ??= `${c.name} ${JSON.stringify(c.tree)} ${detail}`;
};

/**
 * P1: repairing a repaired tree changes nothing. `fired` counts the rebuild branches reached: a tile rebuild (a
 * broken tile, an expected list, a fallback), and `geometryRebuilds` a rebuild for geometry alone (tiles sound, the
 * result rooted at the fallback, whose splits are named `fb…`, or the default dwindle's `split-…`).
 */
function p1Settles(repair: Repair, cases: ReadonlyArray<Case> = P1_CASES): Tally & { geometryRebuilds: number } {
  const t = { ...tally(), geometryRebuilds: 0 };
  for (const c of cases) {
    t.judged += 1;
    const once = repair(clone(c.tree), c.size, c.extra);
    const twice = repair(clone(once), c.size, c.extra);
    const tileBroken: boolean = c.extra?.expectedTileIds != null || tileIdsOf(c.tree).some((id, i, all) => id === "" || all.indexOf(id) !== i);
    if (tileBroken || c.extra != null) t.fired += 1;
    if (!tileBroken && once.kind === "split" && (once.id.startsWith("fb") || once.id.startsWith("split-"))) t.geometryRebuilds += 1;
    if (!deepEqual(once, twice)) fail(t, c);
  }
  return t;
}

/** P2: where the tree fits (the need), no pane under 1 px and no overlap, outside master layouts. */
function p2NoZeroWhereFits(repair: Repair, cases: ReadonlyArray<Case>): Tally {
  const t = tally();
  for (const c of cases) {
    if (hasMaster(c.tree) || !needFits(realNeed, c.tree, c.size)) continue;
    t.judged += 1;
    const tree = clone(c.tree);
    const out = repair(tree, c.size);
    if (out !== tree) t.fired += 1;
    if (zeroArea(out, c.size) || overlaps(footprints(out, c.size))) fail(t, c);
  }
  return t;
}

/** P2b: where the tree fits only with its pins dropped (the witness), no pane under 1 px. */
function p2bPinsYield(repair: Repair, cases: ReadonlyArray<Case>): Tally {
  const t = tally();
  for (const c of cases) {
    if (hasMaster(c.tree) || witnessFits(c.tree, c.size) || !witnessFits(stripPins(c.tree), c.size)) continue;
    t.judged += 1;
    if (zeroArea(c.tree, c.size)) t.fired += 1;
    if (zeroArea(repair(clone(c.tree), c.size), c.size)) fail(t, c);
  }
  return t;
}

/** P2c: where the witness fits, how many repaired trees have a pane under its landing, or under 1 px. */
function p2cUndershoot(repair: Repair, cases: ReadonlyArray<Case>): { judged: number; underLanding: number; zero: number } {
  let judged = 0;
  let underLanding = 0;
  let zero = 0;
  for (const c of cases) {
    if (hasMaster(c.tree) || !witnessFits(c.tree, c.size)) continue;
    judged += 1;
    const out = repair(clone(c.tree), c.size);
    const rects = footprints(out, c.size);
    const least = landings(out, c.size.config);
    if (rects.some((r, i) => r.width < least[i]!.w - 1e-6 || r.height < least[i]!.h - 1e-6)) underLanding += 1;
    if (rects.some((r) => r.width < 1 || r.height < 1)) zero += 1;
  }
  return { judged, underLanding, zero };
}

/** P3: `requiresRepair` is the repair's own answer, and a repaired tree that fits is ok. */
function p3CheckIsRepair(repair: Repair, cases: ReadonlyArray<Case>): Tally {
  const t = tally();
  for (const c of cases) {
    t.judged += 1;
    const tree = clone(c.tree);
    const report = assertLayoutIntegrity(tree, c.size);
    if (report.requiresRepair !== (repairLayout(tree, c.size) !== tree)) fail(t, c, "requiresRepair");
    const input = clone(c.tree);
    const out = repair(input, c.size);
    if (!hasMaster(c.tree) && needFits(realNeed, c.tree, c.size)) {
      t.fired += 1;
      if (!assertLayoutIntegrity(out, c.size).ok) fail(t, c, "not ok after repair");
    }
    // Whenever the repair's result deep-equals its input, it is the input.
    if (out !== input && deepEqual(out, input)) fail(t, c, "deep-equal but not the same reference");
  }
  return t;
}

/** P4: one layout. A repaired tree's ratio in effect is its stored ratio for every split laid out by ratio. */
function p4OneLayout(repair: Repair, cases: ReadonlyArray<Case>): Tally {
  const t = tally();
  for (const c of cases) {
    const out = repair(clone(c.tree), c.size);
    const geometry = resolveLayoutGeometry(out, { x: 0, y: 0, width: c.size.containerWidthPx, height: c.size.containerHeightPx }, c.size.config);
    for (const split of binarySplits(out)) {
      const g = geometry.splits.get(split.id);
      const pinned = [split.first, split.second].some((child) => child.sizing?.[splitAxisDimension(split.axis)] === "static");
      if (g == null || pinned) continue;
      t.judged += 1;
      if (Math.abs(g.ratio - split.ratio) > 1e-9) fail(t, c, `${split.id}: ${split.ratio} drawn at ${g.ratio}`);
    }
  }
  return t;
}

/** P4b: a split made by a drop has the floors of the layout it stands for (the preview and the commit agree). */
function p4bDropPreview(floorOf: (options: ReturnType<typeof sizingSplitOptions<number>>, child: Split<number>, axis: "x" | "y", split: Split<number>) => number): Tally {
  const t = tally();
  const r = seeded(41);
  const regions: ReadonlyArray<PaneRegion> = ["left", "right", "top", "bottom"];
  for (let i = 0; i < 200; i += 1) {
    const tree = randomTree(r, tilesOf(3 + Math.floor(r() * 3)), true);
    const nodes = new Map<Split<number>, TilingLayoutNode>();
    const splitNodes = new Map<string, TilingSplitNode>();
    const slots: Array<TilingLeafNode | TilingGroupNode> = [];
    let id = 0;
    const mapped = mapLayoutToSplit<number>(
      tree,
      (slot) => slots.push(slot) - 1,
      (split) => {
        const splitId = String(id++);
        splitNodes.set(splitId, split);
        return splitId;
      },
      (m, node) => nodes.set(m, node),
    );
    if (slots.length < 3) continue;
    const dragged = Math.floor(r() * slots.length);
    const at = (dragged + 1 + Math.floor(r() * (slots.length - 1))) % slots.length;
    const dropped = dropOnPane(mapped, dragged, at, regions[Math.floor(r() * 4)]!);
    const nodeOf = (child: Split<number>): TilingLayoutNode | undefined =>
      "pane" in child ? slots[child.pane] : child.id !== undefined ? splitNodes.get(child.id) : undefined;
    const options = sizingSplitOptions<number>(SITE, nodeOf, (split) => ("pane" in split || split.id === undefined ? undefined : splitNodes.get(split.id)));
    // The layout the dropped tree stands for, built from placement's tree.
    const toLayout = (s: Split<number>): TilingLayoutNode => {
      if ("pane" in s) return slots[s.pane]!;
      const known = s.id !== undefined ? splitNodes.get(s.id) : undefined;
      return { ...(known ?? { kind: "split", id: "", ratio: 0.5 }), kind: "split", axis: s.axis === "y" ? "vertical" : "horizontal", ratio: s.ratio ?? 0.5, first: toLayout(s.a), second: toLayout(s.b) } as TilingSplitNode;
    };
    const visit = (s: Split<number>): void => {
      if ("pane" in s) return;
      const axis = s.axis ?? "x";
      const layout = toLayout(s) as TilingSplitNode;
      for (const [child, childLayout] of [[s.a, layout.first], [s.b, layout.second]] as const) {
        t.judged += 1;
        if (!("pane" in child) && child.id === undefined) t.fired += 1;
        const expected = sideFloor(childLayout, layout, SITE).floorPx;
        if (Math.abs(floorOf(options, child, axis, s) - expected) > 1e-9) fail(t, { name: `drop ${i}`, tree, size: sizeOf(SITE, [1440, 900]) });
      }
      visit(s.a);
      visit(s.b);
    };
    visit(dropped);
  }
  return t;
}

/** P5: a healthy tree is untouched, by reference. */
function healthy(tree: TilingLayoutNode, size: Size): boolean {
  const chrome = size.config.collapsedExtentPx ?? 40;
  const ok = (node: TilingLayoutNode): boolean => {
    if (node.kind === "leaf") {
      if ([node.sizing?.widthPx, node.sizing?.heightPx].some((px) => px != null && px < 1)) return false;
      if (node.collapsed === true) {
        const pin = node.collapsedDimension === "width" ? node.sizing?.widthPx : node.sizing?.heightPx;
        if (pin !== chrome) return false;
      }
      return true;
    }
    if (node.kind === "group") return true;
    if (node.layoutMode === "master") return true;
    if (node.ratio < 0.05 || node.ratio > 0.95) return false;
    const d = splitAxisDimension(node.axis);
    const both = node.first.sizing?.[d] === "static" && node.second.sizing?.[d] === "static";
    const voidPair = node.first.kind === "leaf" && node.first.collapsed === true && node.second.kind === "leaf" && node.second.collapsed === true;
    if (both && !voidPair) return false;
    return ok(node.first) && ok(node.second);
  };
  if (!ok(tree)) return false;
  // Drawn as stored, every pane at its whole floor plus a gutter.
  const w = size.containerWidthPx;
  const h = size.containerHeightPx;
  const rects = laidWithoutFloors(tree, w, h, size.config);
  const least = landings(tree, size.config);
  const margin = splitBoundaryGutterPx(size.config.gapPx, size.config.handleSizePx) * 1.5 + 4;
  for (let i = 0; i < rects.length; i += 1) {
    const r = rects[i]!;
    if (r.x < 0 || r.y < 0 || r.x + r.width > w || r.y + r.height > h) return false;
    if (least[i]!.w > 1 && r.width < least[i]!.w + margin) return false;
    if (least[i]!.h > 1 && r.height < least[i]!.h + margin) return false;
  }
  if (overlaps(rects)) return false;
  const geometry = resolveLayoutGeometry(tree, { x: 0, y: 0, width: w, height: h }, size.config);
  for (const split of binarySplits(tree)) {
    const g = geometry.splits.get(split.id);
    if (g != null && Math.abs(g.ratio - split.ratio) > 1e-9 && !(split.first.sizing ?? split.second.sizing)) return false;
  }
  return true;
}
function p5HealthyUntouched(repair: Repair, cases: ReadonlyArray<Case>): Tally {
  const t = tally();
  for (const c of cases) {
    const tree = clone(c.tree);
    if (!healthy(tree, c.size)) continue;
    t.judged += 1;
    if (repair(tree, c.size) !== tree) fail(t, c);
  }
  return t;
}

/** The split whose child is the leaf `leafId`, and that child's sibling, or null. */
function parentOf(node: TilingLayoutNode, leafId: string): { split: TilingSplitNode; sibling: TilingLayoutNode } | null {
  if (node.kind !== "split") return null;
  if (node.first.kind === "leaf" && node.first.id === leafId) return { split: node, sibling: node.second };
  if (node.second.kind === "leaf" && node.second.id === leafId) return { split: node, sibling: node.first };
  return parentOf(node.first, leafId) ?? parentOf(node.second, leafId);
}

/**
 * Why a pin may go, judged from the tree as drawn (the geometry), not from the repair: its sibling spans less than
 * its need along their split (rule 2), panes overlap or leave the container (rule 3), or the sibling is pinned along
 * the split too (the size-free rule for two pinned siblings).
 */
function pinMayGo(tree: TilingLayoutNode, leaf: TilingLeafNode, size: Size): boolean {
  const rects = footprints(tree, size);
  if (overlaps(rects) || rects.some((r) => r.x < -0.5 || r.y < -0.5 || r.x + r.width > size.containerWidthPx + 0.5 || r.y + r.height > size.containerHeightPx + 0.5)) {
    return true;
  }
  const parent = parentOf(tree, leaf.id);
  if (parent == null || parent.split.layoutMode === "master") return false;
  const d: TilingDimension = splitAxisDimension(parent.split.axis);
  if (parent.sibling.sizing?.[d] === "static") return true;
  const drawn = collectLeafFootprints(tree, 0, 0, size.containerWidthPx, size.containerHeightPx, size.config);
  const ids = new Set(leaves(parent.sibling).map((l) => l.id));
  const spans = drawn.filter((f) => ids.has(f.leafId)).map((f) => (d === "width" ? [f.left, f.left + f.width] : [f.top, f.top + f.height]));
  if (spans.length === 0) return false;
  const extent = Math.max(...spans.map((s) => s[1]!)) - Math.min(...spans.map((s) => s[0]!));
  return extent < subtreeNeedPx(parent.sibling, d, parent.split, resizeRules(size.config)) - 1e-6;
}

/** P6: state that fits survives. No collapse is ever lost; a pin only where, as drawn, it may go (`pinMayGo`). */
function p6StateSurvives(repair: Repair, cases: ReadonlyArray<Case>): Tally {
  const t = tally();
  for (const c of cases) {
    t.judged += 1;
    const out = repair(clone(c.tree), c.size);
    if (collapsedCount(out) < collapsedCount(c.tree)) fail(t, c, "collapse lost");
    const kept = new Set(leaves(out).filter((l) => staticPinPx(l, "width") != null || staticPinPx(l, "height") != null).map((l) => l.id));
    for (const leaf of leaves(c.tree)) {
      const pinned = leaf.collapsed !== true && (staticPinPx(leaf, "width") != null || staticPinPx(leaf, "height") != null);
      if (!pinned || kept.has(leaf.id) || !leaves(out).some((l) => l.id === leaf.id)) continue;
      t.fired += 1;
      if (!pinMayGo(c.tree, leaf, c.size)) fail(t, c, `${leaf.id}: pin lost though, as drawn, nothing asks for it`);
    }
  }
  return t;
}

/** P7: a tree that fits is never replaced by the fallback or the default dwindle. */
const SENTINEL_ID = "fallback-sentinel";
function p7NeverRebuilt(repair: Repair, cases: ReadonlyArray<Case>): Tally {
  const t = tally();
  for (const c of cases) {
    if (hasMaster(c.tree) || !needFits(realNeed, c.tree, c.size)) continue;
    t.judged += 1;
    const tiles = tileIdsOf(c.tree);
    const sentinel = buildDefaultDwindleLayout(tiles);
    const fallbackLayout: TilingLayoutNode = sentinel.kind === "split" ? { ...sentinel, id: SENTINEL_ID } : sentinel;
    const input = clone(c.tree);
    const out = repair(input, c.size, { fallbackLayout });
    // The generators never name a split `split-<tile>`, the default dwindle's ids, nor the sentinel's.
    expect(binarySplits(c.tree).some((s) => s.id === SENTINEL_ID || s.id.startsWith("split-"))).toBe(false);
    const dwindled = out.kind === "split" && (out.id === SENTINEL_ID || out.id.startsWith("split-"));
    if (out !== input) t.fired += 1;
    if (dwindled) fail(t, c);
  }
  return t;
}

/** N1: removing any droppable pin leaves every subtree's need unchanged. */
function n1NeedIgnoresPins(need: Need, cases: ReadonlyArray<Case>): Tally {
  const t = tally();
  for (const c of cases) {
    for (const leaf of leaves(c.tree)) {
      if (leaf.collapsed === true || leaf.sizing == null) continue;
      t.judged += 1;
      const without = replaceLeaf(c.tree, leaf.id, (l) => {
        const { sizing: _sizing, ...rest } = l;
        return rest;
      });
      for (const d of ["width", "height"] as const) {
        if (Math.abs(need(c.tree, d, c.size.config) - need(without, d, c.size.config)) > 1e-9) fail(t, c, `${leaf.id} ${d}`);
      }
    }
  }
  return t;
}
function replaceLeaf(node: TilingLayoutNode, leafId: string, f: (leaf: TilingLeafNode) => TilingLeafNode): TilingLayoutNode {
  if (node.kind === "leaf") return node.id === leafId ? f(node) : node;
  if (node.kind === "group") return node;
  return { ...node, first: replaceLeaf(node.first, leafId, f), second: replaceLeaf(node.second, leafId, f) };
}

/**
 * N2: the need is sound (where it fits, the witness fits: pin-free trees) and its gap to the witness is bounded:
 * where the witness fits at a size, the need fits at that size plus each split's gutter and 3 px a pane (the clamp's
 * slack and the lift), on each axis.
 */
function n2NeedAgreesWithWitness(need: Need, cases: ReadonlyArray<Case>): { sound: Tally; bounded: Tally } {
  const sound = tally();
  const bounded = tally();
  for (const c of cases) {
    const tree = stripPins(c.tree);
    if (hasMaster(tree)) continue;
    const witness = witnessFits(tree, c.size);
    if (needFits(need, tree, c.size)) {
      sound.judged += 1;
      if (!witness) fail(sound, c);
    } else if (witness) {
      bounded.judged += 1;
      bounded.fired += 1;
      const slack = (d: TilingDimension): number =>
        binarySplits(tree).filter((s) => splitAxisDimension(s.axis) === d).reduce((sum, s) => sum + splitBoundaryGutterPx(s.gapPx ?? c.size.config.gapPx, c.size.config.handleSizePx), 0) +
        3 * leaves(tree).length;
      if (need(tree, "width", c.size.config) > c.size.containerWidthPx + slack("width") || need(tree, "height", c.size.config) > c.size.containerHeightPx + slack("height")) {
        fail(bounded, c);
      }
    }
  }
  return { sound, bounded };
}

// ── the stand-ins ─────────────────────────────────────────────────────────────

function withShortfall<T>(change: Partial<{ leastLandedPanePx: number; nestedHalfGutter: boolean }>, run: () => T): T {
  const target = PLACEMENT_LANDING_SHORTFALL as { leastLandedPanePx: number; nestedHalfGutter: boolean };
  const saved = { ...target };
  Object.assign(target, change);
  try {
    return run();
  } finally {
    Object.assign(target, saved);
  }
}
/** Fresh trees for every call: the geometry memoises per tree and config, not per constant. */
const freshly = (repair: Repair): Repair => (tree, size, extra) => repair(clone(tree), size, extra);

const STAND_INS: Record<string, Repair> = {
  identity: (tree) => tree,
  "always collapse": (tree) => leaves(tree).reduce((acc, leaf) => setLeafCollapsed(acc, leaf.id, true, 40), tree),
  "strip everything": (tree) => {
    const strip = (node: TilingLayoutNode): TilingLayoutNode =>
      node.kind === "leaf" ? { kind: "leaf", id: node.id, tileId: node.tileId } : node.kind === "group" ? node : { ...node, ratio: 0.5, first: strip(node.first), second: strip(node.second) };
    return strip(tree);
  },
  "always the default dwindle": (tree) => buildDefaultDwindleLayout(tileIdsOf(tree)),
  // The near misses: one rule of the real repair each.
  "no pin drops": (tree, size, extra) => {
    // The real repair, then every non-collapsed pin of the input put back: rules 2 and 3 undone.
    const out = repairLayout(tree, { ...size, ...extra });
    return leaves(tree).reduce((acc, leaf) => (leaf.collapsed === true || leaf.sizing == null ? acc : replaceLeaf(acc, leaf.id, (l) => ({ ...l, sizing: leaf.sizing }))), out);
  },
  "no lift": freshly((tree, size, extra) => withShortfall({ leastLandedPanePx: -1e9 }, () => repairLayout(tree, { ...size, ...extra }))),
  "no nested half gutter": freshly((tree, size, extra) => withShortfall({ nestedHalfGutter: false }, () => repairLayout(tree, { ...size, ...extra }))),
  "rule 3 unguarded": (tree, size, extra) => {
    // The real repair, then every pin across a split larger than that split's box dropped, harmful or not.
    const out = repairLayout(tree, { ...size, ...extra });
    const splits = resolveLayoutGeometry(out, { x: 0, y: 0, width: size.containerWidthPx, height: size.containerHeightPx }, size.config).splits;
    const visit = (node: TilingLayoutNode): TilingLayoutNode => {
      if (node.kind !== "split" || node.layoutMode === "master") return node;
      const box = splits.get(node.id)?.rect;
      const across: TilingDimension = node.axis === "horizontal" ? "height" : "width";
      const crossPx = box == null ? Infinity : across === "height" ? box.height : box.width;
      const fit = (child: TilingLayoutNode): TilingLayoutNode => {
        if (child.kind !== "leaf" || child.collapsed === true) return child;
        const pin = staticPinPx(child, across);
        if (pin == null || pin <= crossPx + 0.5) return child;
        const { sizing: _sizing, ...rest } = child;
        return rest;
      };
      return { ...node, first: visit(fit(node.first)), second: visit(fit(node.second)) };
    };
    return visit(out);
  },
};

const NEED_STAND_INS: Record<string, Need> = {
  doubled: (tree, d, config) => 2 * realNeed(tree, d, config),
  "without gutters": (tree, d, config) =>
    subtreeNeedPx(tree, d, null, { ...resizeRules({ ...config, gapPx: 0, handleSizePx: 0 }), gutterPx: () => 0 }),
  "direct children only": (tree, d, config) =>
    tree.kind === "split" && splitAxisDimension(tree.axis) === d && tree.layoutMode !== "master"
      ? resolveAlongAxisFloor(tree.first, tree.axis, tree.minPaneSizePx, config).floorPx +
        splitBoundaryGutterPx(tree.gapPx ?? config.gapPx, config.handleSizePx) +
        resolveAlongAxisFloor(tree.second, tree.axis, tree.minPaneSizePx, config).floorPx
      : resolveAlongAxisFloor(tree, d === "width" ? "horizontal" : "vertical", undefined, config).floorPx,
  "with pins kept": (tree, d, config) =>
    subtreeNeedPx(tree, d, null, {
      ...resizeRules(config),
      paneFloorPx: (pane, dimension, boundary) => staticPinPx(pane, dimension) ?? resizeRules(config).paneFloorPx(pane, dimension, boundary),
    }),
};

// ── the suite ─────────────────────────────────────────────────────────────────

/**
 * P2c's counts on its sample (537 trees judged). `MAIN` is the repair before the split model, for information: run
 * `p2cUndershoot(realRepair, WITNESS_CASES)` with `packages/hypr-tiling/engine` and `react` checked out at 06f72c5
 * (`git checkout 06f72c5 -- packages/hypr-tiling/engine packages/hypr-tiling/react`, then back to the branch head).
 * `BOUND` is the split model's measured count (3 under their landing, 0 at zero area) with a margin of one.
 */
const P2C = { MAIN: { underLanding: 48, zero: 0 }, BOUND: { underLanding: 4, zero: 0 } } as const;
const p2cBreaks = (repair: Repair, cases: ReadonlyArray<Case>): number => {
  const counts = p2cUndershoot(repair, cases);
  return Math.max(0, counts.underLanding - P2C.BOUND.underLanding) + Math.max(0, counts.zero - P2C.BOUND.zero);
};

describe("the layout repair (properties)", () => {
  it("P1: repairing a repaired tree changes nothing, rebuild branches included", () => {
    const t = p1Settles(realRepair);
    expect(t.sample).toBeUndefined();
    expect(t.fired).toBeGreaterThan(200);
    expect(t.geometryRebuilds).toBeGreaterThanOrEqual(geometryRebuildFamily().length);
    // The family built to un-settle main's repair settles.
    expect(p1Settles(realRepair, unsettlingFamily()).failed).toBe(0);
  });

  it("P2: where the tree fits, no pane under 1 px and no overlap (outside master layouts)", () => {
    const t = p2NoZeroWhereFits(realRepair, [...WITNESS_CASES, ...squeezedFamily()]);
    expect(t.sample).toBeUndefined();
    expect(t.fired).toBeGreaterThanOrEqual(squeezedFamily().length / 2);
  });

  it("P2b: where the tree fits only with its pins dropped, no pane under 1 px", () => {
    const t = p2bPinsYield(realRepair, starvingFamily());
    expect(t.sample).toBeUndefined();
    expect(t.judged).toBeGreaterThanOrEqual(5);
  });

  it("P2c: where the witness fits, panes under their landing stay at the measured count (main: 48), none under 1 px", () => {
    const counts = p2cUndershoot(realRepair, WITNESS_CASES);
    expect(counts.judged).toBeGreaterThan(400);
    expect(counts.underLanding).toBeLessThanOrEqual(P2C.BOUND.underLanding);
    expect(counts.zero).toBeLessThanOrEqual(P2C.BOUND.zero);
    expect(P2C.BOUND.underLanding).toBeLessThan(P2C.MAIN.underLanding);
  });

  it("P3: requiresRepair is the repair's own answer, and a repaired tree that fits is ok", () => {
    const t = p3CheckIsRepair(realRepair, [...WITNESS_CASES, ...squeezedFamily()]);
    expect(t.sample).toBeUndefined();
    expect(t.fired).toBeGreaterThan(300);
  });

  it("P4: one layout: a repaired tree is drawn at its stored ratios; a drop's split is measured by what it holds", () => {
    const t = p4OneLayout(realRepair, WITNESS_CASES);
    expect(t.sample).toBeUndefined();
    expect(t.judged).toBeGreaterThan(500);
    const drop = p4bDropPreview((options, child, axis, split) => options.floor!(child, axis, split).min);
    expect(drop.sample).toBeUndefined();
    expect(drop.fired).toBeGreaterThan(50);
  });

  it("P5: a healthy tree is left as it is, by reference", () => {
    const t = p5HealthyUntouched(realRepair, WITNESS_CASES);
    expect(t.sample).toBeUndefined();
    expect(t.judged).toBeGreaterThan(200);
  });

  it("P6: no collapse is lost; a pin only where, as drawn, it starves its sibling or puts panes out of place", () => {
    const t = p6StateSurvives(realRepair, [...WITNESS_CASES, ...starvingFamily(), ...harmlessCrossPinFamily()]);
    // The harmless cross pins are kept, by reference.
    for (const c of harmlessCrossPinFamily()) {
      const tree = clone(c.tree);
      expect(repairLayout(tree, c.size)).toBe(tree);
    }
    expect(t.sample).toBeUndefined();
    expect(t.fired).toBeGreaterThanOrEqual(5);
  });

  it("P7: a tree that fits is never replaced by the fallback or the default", () => {
    const t = p7NeverRebuilt(realRepair, [...WITNESS_CASES, ...squeezedFamily()]);
    expect(t.sample).toBeUndefined();
    expect(t.fired).toBeGreaterThanOrEqual(squeezedFamily().length / 2);
  });

  it("M1: a master split's subtree is left as it is, by reference, at every size", () => {
    let judged = 0;
    for (const c of WITNESS_CASES) {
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

describe("the split model (properties)", () => {
  it("N1: removing any droppable pin leaves every need unchanged", () => {
    const t = n1NeedIgnoresPins(realNeed, randomCases(33, 120, 6, false));
    expect(t.sample).toBeUndefined();
    expect(t.judged).toBeGreaterThan(200);
    const zeroFree: Need = (tree, d, config) => subtreeNeedPx(tree, d, null, zeroFreeRules(config));
    expect(n1NeedIgnoresPins(zeroFree, randomCases(33, 60, 6, false)).failed).toBe(0);
  });

  it("N2: the need is sound against the witness, and its gap the other way is bounded", () => {
    const { sound, bounded } = n2NeedAgreesWithWitness(realNeed, [...WITNESS_CASES, ...randomCases(36, 40, 4, false)]);
    expect(sound.sample).toBeUndefined();
    expect(bounded.sample).toBeUndefined();
    expect(sound.judged).toBeGreaterThan(300);
    expect(bounded.judged).toBeGreaterThan(5);
  });
});

describe("edits and loaders land on a settled tree", () => {
  it("E1: a divider at either end or nudged, a collapse toggle, a grow, a swap, then the repair: ok where the tree fits", () => {
    let judged = 0;
    for (const c of randomCases(34, 40, 4, false)) {
      if (hasMaster(c.tree) || !needFits(realNeed, c.tree, c.size)) continue;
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
        if (!needFits(realNeed, edited, c.size)) continue;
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
    for (const c of WITNESS_CASES) {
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

  it("S1: repaired at a small size where it fits, then at a large one: every collapse survives", () => {
    let judged = 0;
    let pinsLost = 0;
    for (const c of randomCases(35, 80, 4, false, [[390, 700]])) {
      if (!needFits(realNeed, c.tree, c.size)) continue;
      judged += 1;
      const small = repairLayout(clone(c.tree), c.size);
      const large = repairLayout(small, sizeOf(c.size.config, [1440, 900]));
      expect(collapsedCount(large)).toBe(collapsedCount(c.tree));
      pinsLost += pinCount(c.tree) - pinCount(large);
    }
    expect(judged).toBeGreaterThan(100);
    // Pins lost to a once-small window, until placement's pin yields in its own layout rule (measured, reported).
    expect(pinsLost).toBeLessThanOrEqual(12);
  });
});

describe("the mutant arm: every stand-in fails at least one property", () => {
  const PROPERTY_SAMPLE: Case[] = [
    ...WITNESS_CASES.filter((_, i) => i % 3 === 0),
    ...squeezedFamily(),
    ...starvingFamily(),
    ...harmlessCrossPinFamily(),
  ];
  const failures = (repair: Repair): Record<string, number> => ({
    P1: p1Settles(repair, P1_CASES.filter((_, i) => i % 5 === 0)).failed,
    P2: p2NoZeroWhereFits(repair, PROPERTY_SAMPLE).failed,
    P2b: p2bPinsYield(repair, starvingFamily()).failed,
    P3: p3CheckIsRepair(repair, PROPERTY_SAMPLE).failed,
    P2c: p2cBreaks(repair, WITNESS_CASES),
    P5: p5HealthyUntouched(repair, PROPERTY_SAMPLE).failed,
    P6: p6StateSurvives(repair, PROPERTY_SAMPLE).failed,
    P7: p7NeverRebuilt(repair, PROPERTY_SAMPLE).failed,
  });

  // Each near miss is caught by the property that owns its rule, not only by P3 (the real repair's fixed point).
  const OWNED_BY: Record<string, string> = {
    "no pin drops": "P2b",
    "no nested half gutter": "P2c",
    "no lift": "P5",
    "rule 3 unguarded": "P6",
  };
  for (const [name, repair] of Object.entries(STAND_INS)) {
    it(`the repair stand-in "${name}" fails${OWNED_BY[name] != null ? ` ${OWNED_BY[name]}` : ""}`, () => {
      const failed = failures(repair);
      expect(Object.values(failed).some((n) => n > 0)).toBe(true);
      const owner = OWNED_BY[name];
      if (owner != null) expect(failed[owner]).toBeGreaterThan(0);
    });
  }

  it("the real repair fails none", () => {
    expect(failures(realRepair)).toEqual({ P1: 0, P2: 0, P2b: 0, P2c: 0, P3: 0, P5: 0, P6: 0, P7: 0 });
  });

  for (const [name, need] of Object.entries(NEED_STAND_INS)) {
    it(`the need stand-in "${name}" fails`, () => {
      const { sound, bounded } = n2NeedAgreesWithWitness(need, WITNESS_CASES.filter((_, i) => i % 2 === 0));
      const n1 = n1NeedIgnoresPins(need, randomCases(33, 40, 6, false));
      expect(sound.failed + bounded.failed + n1.failed).toBeGreaterThan(0);
    });
  }

  it("the drop preview on the stub fails P4b", () => {
    const stub = p4bDropPreview((_options, _child, axis, split) =>
      resolveAlongAxisFloor({ kind: "leaf", id: "", tileId: "" }, axis === "x" ? "horizontal" : "vertical", "pane" in split ? undefined : undefined, SITE).floorPx,
    );
    expect(stub.failed).toBeGreaterThan(0);
  });
});

describe("canaries: placement behaviours the repair's stand-ins cancel", () => {
  const area = { x: 0, y: 0, width: 400, height: 300 };
  const two: Split<string> = { id: "s", a: { pane: "a" }, b: { pane: "b" }, axis: "x", ratio: 0 };

  it("placement lands a side reported at F under F (then PLACEMENT_LANDING_SHORTFALL goes)", () => {
    const laid = layoutSplitTree(two, area, { gap: 20, handle: 0, floor: () => ({ min: 100, net: false }) });
    expect(laid.panes.get("a")!.width).toBeLessThan(100);
  });

  it("placement honours a pin over a starved sibling (then rule 2, yieldStarvingPin, goes)", () => {
    const laid = layoutSplitTree(two, area, {
      gap: 20,
      handle: 0,
      fixed: (child) => ("pane" in child && child.pane === "a" ? { length: 300 } : undefined),
      floor: () => ({ min: 150, net: false }),
    });
    expect(laid.panes.get("a")!.width).toBe(300);
    expect(laid.panes.get("b")!.width).toBeLessThan(150);
  });

  it("placement draws a pin across a split larger than its box (then rule 3, dropHarmfulCrossPins, goes)", () => {
    const laid = layoutSplitTree(two, area, { gap: 20, handle: 0, fixedAcross: (child) => ("pane" in child && child.pane === "a" ? 500 : undefined) });
    expect(laid.panes.get("a")!.height).toBeGreaterThan(area.height);
  });
});
