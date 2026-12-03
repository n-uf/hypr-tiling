/**
 * The fold plan's independent witness and the readers its properties use. For a set of folded splits and a choice of
 * the side each shows, the witness computes the exact length the tree needs with free ratios, with its own copy of the
 * rail rule. It shares with the plan the fold floor chain (`foldPaneFloorPx`), the gutter (`splitGutterPx`) and the
 * axis helper, never the need or the step list; `geometryHealthy` reads the drawn geometry (`resolveLayoutGeometry`).
 */
import { resolveLayoutGeometry, type TilingRect } from "../../engine/leaf-geometry";
import type { TilingFoldPlan } from "../../engine/fold-plan";
import { splitAxisDimension } from "../../engine/pane-sizing";
import { foldPaneFloorPx, splitGutterPx } from "../../engine/split-fit";
import {
  TILING_DEFAULT_FOLD_SPINE_PX,
  type TilingDimension,
  type TilingFoldConfig,
  type TilingLayoutConfig,
  type TilingLayoutNode,
  type TilingSplitNode,
} from "../../engine/types";

export type Edge = "left" | "right" | "top" | "bottom";
export type Side = "first" | "second";

export const sideEdges = (split: TilingSplitNode): [Edge, Edge] => (split.axis === "horizontal" ? ["left", "right"] : ["top", "bottom"]);

export function leafIdsOf(node: TilingLayoutNode): string[] {
  if (node.kind === "leaf") return [node.id];
  if (node.kind === "group") return node.members.map((member) => member.id);
  return [...leafIdsOf(node.first), ...leafIdsOf(node.second)];
}

export function shownOf(node: TilingLayoutNode): string[] {
  if (node.kind === "leaf") return [node.id];
  if (node.kind === "group") return node.members.some((member) => member.id === node.activeMemberId) ? [node.activeMemberId] : [];
  return [...shownOf(node.first), ...shownOf(node.second)];
}

/** Splits the plan may fold: not a master split, nothing under one. */
export function foldableSplits(node: TilingLayoutNode, out: TilingSplitNode[] = []): TilingSplitNode[] {
  if (node.kind !== "split" || node.layoutMode === "master") return out;
  out.push(node);
  foldableSplits(node.first, out);
  foldableSplits(node.second, out);
  return out;
}

export function findSplit(node: TilingLayoutNode, id: string): TilingSplitNode | null {
  if (node.kind !== "split") return null;
  if (node.id === id) return node;
  return findSplit(node.first, id) ?? findSplit(node.second, id);
}

export function openSideFor(split: TilingSplitNode, preferred: readonly string[]): Side {
  const first = new Set(leafIdsOf(split.first));
  const second = new Set(leafIdsOf(split.second));
  for (const id of preferred) {
    if (first.has(id)) return "first";
    if (second.has(id)) return "second";
  }
  return "first";
}

export const pinOf = (node: TilingLayoutNode, dimension: TilingDimension): number | null => {
  if (node.sizing?.[dimension] !== "static") return null;
  const px = dimension === "width" ? node.sizing?.widthPx : node.sizing?.heightPx;
  return px != null && Number.isFinite(px) && px >= 1 ? px : null;
};

export const spineOf = (config: TilingLayoutConfig): number => (config.fold as TilingFoldConfig).spineSizePx ?? TILING_DEFAULT_FOLD_SPINE_PX;

/**
 * The exact length `node` needs along `dimension` with the folds in `folded`, each showing `side(split)`, at free
 * ratios. A pinned node gives way down to what it holds needs, so it fits where that fits inside its pin, or, pinned
 * shorter than the least it can be drawn at, at that least; a fold's
 * open side is laid out afresh in the open box, its own pins aside (`asRoot`).
 */
export function forcedNeed(
  node: TilingLayoutNode,
  dimension: TilingDimension,
  boundary: TilingSplitNode | null,
  rails: Set<Edge>,
  folded: Set<string>,
  side: (split: TilingSplitNode) => Side,
  config: TilingLayoutConfig,
  asRoot = false,
): number {
  const fold = config.fold as TilingFoldConfig;
  if (node.kind !== "split" || node.layoutMode === "master") return foldPaneFloorPx(node, dimension, boundary, config, fold);
  if (!asRoot && pinOf(node, dimension === "width" ? "height" : "width") != null) rails = new Set();
  const inner = (): number => {
    const along = splitAxisDimension(node.axis) === dimension;
    const [e1, e2] = sideEdges(node);
    if (folded.has(node.id)) {
      const s = side(node);
      if (!along) return forcedNeed(node[s], dimension, boundary, new Set(), folded, side, config, true);
      const openEdge = s === "first" ? e1 : e2;
      const spineEdge = s === "first" ? e2 : e1;
      const openRails = new Set<Edge>([spineEdge]);
      if (rails.has(openEdge)) openRails.add(openEdge);
      const cost = rails.has(spineEdge) ? 0 : spineOf(config) + Math.max(0, node.gapPx ?? config.gapPx);
      return forcedNeed(node[s], dimension, node, openRails, folded, side, config, true) + cost;
    }
    if (!along) {
      return Math.max(
        forcedNeed(node.first, dimension, boundary, new Set(), folded, side, config),
        forcedNeed(node.second, dimension, boundary, new Set(), folded, side, config),
      );
    }
    return (
      forcedNeed(node.first, dimension, node, new Set(rails.has(e1) ? [e1] : []), folded, side, config) +
      splitGutterPx(node, config) +
      forcedNeed(node.second, dimension, node, new Set(rails.has(e2) ? [e2] : []), folded, side, config)
    );
  };
  // A pin gives way down to what the split holds needs: a fold set that fits inside the pin is drawn at its need. One
  // pinned shorter than the least it can be drawn at is drawn at that least, so only the fold sets that need no more.
  const pin = asRoot ? null : pinOf(node, dimension);
  const need = inner();
  if (pin == null || need <= pin + 1e-6) return need;
  const least = leastNeed(node, dimension, boundary, rails, config);
  return pin < least - 1e-6 && need <= least + 1e-6 ? need : Infinity;
}

const LEAST: WeakMap<TilingLayoutNode, Map<string, number>> = new WeakMap();

/**
 * The least length `node` can be drawn at along `dimension`, its own pin aside: over every fold set, the worst of its
 * side choices, and the least of those. The witness's own exhaustive search, memoized per node and context.
 */
function leastNeed(node: TilingSplitNode, dimension: TilingDimension, boundary: TilingSplitNode | null, rails: Set<Edge>, config: TilingLayoutConfig): number {
  const key = `${dimension}|${boundary?.id ?? ""}|${[...rails].sort().join(",")}|${JSON.stringify(config)}`;
  let byKey = LEAST.get(node);
  const known = byKey?.get(key);
  if (known != null) return known;
  const splits = foldableSplits(node);
  let least = Infinity;
  for (let mask = 0; mask < 1 << splits.length; mask += 1) {
    const set = new Set(splits.filter((_, i) => (mask >> i) & 1).map((split) => split.id));
    const folds = [...set];
    let worst = 0;
    for (let sides = 0; sides < 1 << folds.length; sides += 1) {
      const choice = new Map(folds.map((id, i): [string, Side] => [id, ((sides >> i) & 1) === 1 ? "second" : "first"]));
      worst = Math.max(worst, forcedNeed(node, dimension, boundary, new Set(rails), set, (split) => choice.get(split.id) ?? "first", config, true));
    }
    least = Math.min(least, worst);
  }
  if (byKey == null) {
    byKey = new Map();
    LEAST.set(node, byKey);
  }
  byKey.set(key, least);
  return least;
}

export function openCount(node: TilingLayoutNode, folded: Set<string>, side: (split: TilingSplitNode) => Side): number {
  if (node.kind !== "split" || node.layoutMode === "master") return shownOf(node).length;
  if (folded.has(node.id)) return openCount(node[side(node)], folded, side);
  return openCount(node.first, folded, side) + openCount(node.second, folded, side);
}

const fitsIn = (node: TilingLayoutNode, w: number, h: number, folded: Set<string>, side: (split: TilingSplitNode) => Side, config: TilingLayoutConfig): boolean =>
  forcedNeed(node, "width", null, new Set(), folded, side, config) <= w + 1e-6 && forcedNeed(node, "height", null, new Set(), folded, side, config) <= h + 1e-6;

/** The most panes any fold set keeps open for this focus; -1 where none fits; NaN past 7 foldable splits. */
export function optimum(tree: TilingLayoutNode, area: TilingRect, config: TilingLayoutConfig, preferred: readonly string[]): number {
  const splits = foldableSplits(tree);
  if (splits.length > 7) return Number.NaN;
  const side = (split: TilingSplitNode): Side => openSideFor(split, preferred);
  let best = -1;
  for (let mask = 0; mask < 1 << splits.length; mask += 1) {
    const set = new Set(splits.filter((_, i) => (mask >> i) & 1).map((split) => split.id));
    if (fitsIn(tree, area.width, area.height, set, side, config)) best = Math.max(best, openCount(tree, set, side));
  }
  return best;
}

/** Whether every pane can be given its fold floor with nothing folded. */
export const allOpenFits = (tree: TilingLayoutNode, area: TilingRect, config: TilingLayoutConfig): boolean =>
  fitsIn(tree, area.width, area.height, new Set(), () => "first", config);

/**
 * The most panes a fold set inside `split` guarantees in `w × h` (the least over every choice of shown sides), with
 * `split` itself kept or folded; -1 where none fits for every choice. Inside its own box a pinned split's pin is spent.
 */
export function guaranteed(pinned: TilingSplitNode, w: number, h: number, config: TilingLayoutConfig, rootFolded: boolean): number {
  const node: TilingSplitNode = { ...pinned, sizing: undefined };
  const inner = foldableSplits(node).filter((split) => split.id !== node.id);
  let best = -1;
  for (let mask = 0; mask < 1 << inner.length; mask += 1) {
    const set = new Set(inner.filter((_, i) => (mask >> i) & 1).map((split) => split.id));
    if (rootFolded) set.add(node.id);
    const folds = [...set];
    let worst = Infinity;
    for (let sides = 0; sides < 1 << folds.length && worst >= 0; sides += 1) {
      const choice = new Map(folds.map((id, i): [string, Side] => [id, ((sides >> i) & 1) === 1 ? "second" : "first"]));
      const side = (split: TilingSplitNode): Side => choice.get(split.id) ?? "first";
      worst = fitsIn(node, w, h, set, side, config) ? Math.min(worst, openCount(node, set, side)) : -1;
    }
    best = Math.max(best, worst);
  }
  return best;
}

interface Bounds {
  width: TilingSplitNode | null;
  height: TilingSplitNode | null;
  master: boolean;
}

function boundariesOf(node: TilingLayoutNode, out: Map<string, Bounds>, w: TilingSplitNode | null = null, h: TilingSplitNode | null = null): void {
  if (node.kind !== "split" || node.layoutMode === "master") {
    for (const id of leafIdsOf(node)) out.set(id, { width: w, height: h, master: node.kind === "split" });
    return;
  }
  const along = node.axis === "horizontal";
  boundariesOf(node.first, out, along ? node : w, along ? h : node);
  boundariesOf(node.second, out, along ? node : w, along ? h : node);
}

function paneOf(node: TilingLayoutNode, id: string): TilingLayoutNode | null {
  if (node.kind === "leaf") return node.id === id ? node : null;
  if (node.kind === "group") return node.members.some((member) => member.id === id) ? node : null;
  return paneOf(node.first, id) ?? paneOf(node.second, id);
}

function underFloor(tree: TilingLayoutNode, leaves: ReadonlyMap<string, TilingRect>, config: TilingLayoutConfig, slackPx: number): string[] {
  const fold = config.fold as TilingFoldConfig;
  const bounds = new Map<string, Bounds>();
  boundariesOf(tree, bounds);
  const out: string[] = [];
  for (const [id, rect] of leaves) {
    const b = bounds.get(id);
    const pane = paneOf(tree, id);
    if (b == null || pane == null || b.master) continue;
    const fw = b.width ? foldPaneFloorPx(pane, "width", b.width, config, fold) : 0;
    const fh = b.height ? foldPaneFloorPx(pane, "height", b.height, config, fold) : 0;
    if (rect.width < fw - slackPx || rect.height < fh - slackPx) out.push(id);
  }
  return out;
}

/** Open panes drawn more than 0.5 px under their fold floor (panes under a master split are left out). */
export const squeezedPanes = (tree: TilingLayoutNode, plan: TilingFoldPlan, config: TilingLayoutConfig): string[] =>
  underFloor(tree, plan.leaves, config, 0.5);

/** Whether the drawn geometry, unfolded, already gives every pane its fold floor (no master split). */
export function geometryHealthy(tree: TilingLayoutNode, area: TilingRect, config: TilingLayoutConfig): boolean {
  const bounds = new Map<string, Bounds>();
  boundariesOf(tree, bounds);
  if ([...bounds.values()].some((b) => b.master)) return false;
  return underFloor(tree, resolveLayoutGeometry(tree, area, config).leaves, config, 1e-6).length === 0;
}

/** Whether the plan draws an open pane elsewhere than the layout with folding off does (more than 1e-6 px). */
export function movedFromGeometry(tree: TilingLayoutNode, area: TilingRect, config: TilingLayoutConfig, plan: TilingFoldPlan): boolean {
  const off = resolveLayoutGeometry(tree, area, config).leaves;
  for (const [id, rect] of plan.leaves) {
    const o = off.get(id);
    if (o == null || Math.abs(o.x - rect.x) > 1e-6 || Math.abs(o.y - rect.y) > 1e-6 || Math.abs(o.width - rect.width) > 1e-6 || Math.abs(o.height - rect.height) > 1e-6) return true;
  }
  return false;
}

/** Cause: leaf `id` sits inside a split with a static pin. */
export function insidePinnedSplit(node: TilingLayoutNode, id: string, pinned = false): boolean {
  if (node.kind !== "split") return pinned && leafIdsOf(node).includes(id);
  const here = pinned || node.sizing?.width === "static" || node.sizing?.height === "static";
  return insidePinnedSplit(node.first, id, here) || insidePinnedSplit(node.second, id, here);
}

export const hasPin = (tree: TilingLayoutNode): boolean => JSON.stringify(tree).includes('"static"');

/** Every open pane and spine inside the box, none overlapping. */
export function soundPlan(plan: TilingFoldPlan, area: TilingRect): boolean {
  const rects: TilingRect[] = [...plan.leaves.values(), ...plan.folds.map((fold) => fold.spineRect)];
  const e = 0.5;
  for (const r of rects) {
    if (r.x < area.x - e || r.y < area.y - e || r.x + r.width > area.x + area.width + e || r.y + r.height > area.y + area.height + e) return false;
  }
  for (let i = 0; i < rects.length; i += 1) {
    for (let j = i + 1; j < rects.length; j += 1) {
      const a = rects[i]!;
      const b = rects[j]!;
      if (Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > e && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > e) return false;
    }
  }
  return true;
}

/** Whether every fold's spine is joined in the drawing exactly where the witness's rail rule says it is. */
export function railsAgree(tree: TilingLayoutNode, plan: TilingFoldPlan): boolean {
  const folds = new Map(plan.folds.map((fold) => [fold.splitId, fold]));
  let ok = true;
  // A split drawn short of the box it sits in, across a rail's length, is out of that rail's reach (a pin across
  // shorter than the box); one that spans the box keeps it.
  const walk = (node: TilingLayoutNode, rails: Set<Edge>, outer: TilingRect | null): void => {
    if (node.kind !== "split" || node.layoutMode === "master") return;
    const fold = folds.get(node.id);
    const rect = fold?.rect ?? plan.splits.get(node.id)?.rect;
    if (rect == null) return;
    if (outer != null && rect.height < outer.height - 0.5) rails = new Set([...rails].filter((e) => e === "top" || e === "bottom"));
    if (outer != null && rect.width < outer.width - 0.5) rails = new Set([...rails].filter((e) => e === "left" || e === "right"));
    const [e1, e2] = sideEdges(node);
    if (fold != null) {
      const spineEdge = fold.spineEdge as Edge;
      if ((fold.railSplitId !== fold.splitId) !== rails.has(spineEdge)) ok = false;
      const openEdge = fold.openSide === "first" ? e1 : e2;
      const next = new Set<Edge>([spineEdge]);
      if (rails.has(openEdge)) next.add(openEdge);
      walk(node[fold.openSide], next, fold.openRect);
      return;
    }
    walk(node.first, new Set(rails.has(e1) ? [e1] : []), rect);
    walk(node.second, new Set(rails.has(e2) ? [e2] : []), rect);
  };
  walk(tree, new Set(), null);
  return ok;
}

/** Each visited split's decision: `kept`, or `fold/<open side>`. */
export function decisionsOf(plan: TilingFoldPlan): Map<string, string> {
  const out = new Map<string, string>();
  for (const id of plan.splits.keys()) out.set(id, "kept");
  for (const fold of plan.folds) out.set(fold.splitId, `fold/${fold.openSide}`);
  return out;
}

/** Every split id and leaf id inside split `id`, itself included. */
export function insideOf(tree: TilingLayoutNode, id: string): Set<string> {
  const out = new Set<string>();
  const walk = (node: TilingLayoutNode): void => {
    if (node.kind !== "split") {
      for (const leaf of leafIdsOf(node)) out.add(leaf);
      return;
    }
    out.add(node.id);
    walk(node.first);
    walk(node.second);
  };
  const split = findSplit(tree, id);
  if (split) walk(split);
  return out;
}

/** A plan as comparable text: every map in its order. */
export const planText = (plan: TilingFoldPlan): string =>
  JSON.stringify({
    leaves: [...plan.leaves],
    splits: [...plan.splits],
    folds: plan.folds,
    leafFolds: [...plan.leafFolds],
    folded: [...plan.foldedLeafIds].sort(),
  });
