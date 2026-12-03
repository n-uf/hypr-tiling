/**
 * Cause switches for the fold suite's bounds: each is a plan with one of this rule's choices turned back the way the
 * previous release made it, built on the judge parameter of `resolveFoldPlanWith` (the engine has no switch). A
 * bounded case belongs to a cause when turning that cause back removes it, case by case.
 */
import { judgeSplitByCount, resolveFoldPlanWith, type FoldJudge, type FoldJudgeInput, type TilingFoldPlan } from "../../engine/fold-plan";
import { resolveLayoutGeometry, storedRatio, type TilingRect } from "../../engine/leaf-geometry";
import { pinPx, splitAxisDimension } from "../../engine/pane-sizing";
import { foldPaneFloorPx, splitGutterPx, subtreeFoldSteps, type FoldRailEdge, type FoldStepMemo, type FoldStepRules } from "../../engine/split-fit";
import type { TilingDimension, TilingFoldConfig, TilingLayoutConfig, TilingLayoutNode, TilingSplitNode } from "../../engine/types";

const EPSILON_PX = 1e-6;

export type Planner = (tree: TilingLayoutNode, area: TilingRect, config: TilingLayoutConfig, focus: string | null, recent: ReadonlyArray<string>) => TilingFoldPlan;

/** The plan's own rule. */
export const OWN: Planner = (tree, area, config, focus, recent) => resolveFoldPlanWith(judgeSplitByCount, tree, area, config, focus, recent);

/** `judge`, counting with other pane floors; step lists are kept apart from the plan's own, one table per plan. */
function withPaneFloor(judge: FoldJudge, floorPx: (pane: TilingLayoutNode, dimension: TilingDimension, boundary: TilingSplitNode | null, input: FoldJudgeInput) => number): FoldJudge {
  const memos = new WeakMap<FoldStepMemo, FoldStepMemo>();
  return (input) => {
    let memo = memos.get(input.memo);
    if (memo == null) {
      memo = new Map();
      memos.set(input.memo, memo);
    }
    const rules: FoldStepRules = { ...input.rules, paneFloorPx: (pane, dimension, boundary) => floorPx(pane, dimension, boundary, input) };
    return judge({ ...input, rules, memo });
  };
}

/** What the host asks a pane's floor to be, most specific first (the previous release's fold floor, its pin aside). */
function askedFloorPx(pane: TilingLayoutNode, dimension: TilingDimension, boundary: TilingSplitNode | null, config: TilingLayoutConfig, fold: TilingFoldConfig): number {
  const own = pane.kind === "leaf" ? (dimension === "width" ? pane.minBBoxPx?.widthPx : pane.minBBoxPx?.heightPx) : undefined;
  if (own != null && Number.isFinite(own) && own > 0) return own;
  if (boundary?.minPaneSizePx != null && Number.isFinite(boundary.minPaneSizePx) && boundary.minPaneSizePx >= 0) return boundary.minPaneSizePx;
  const min = fold.minPanePx;
  const foldMin = min == null ? undefined : typeof min === "number" ? min : dimension === "width" ? min.width : min.height;
  if (foldMin != null && Number.isFinite(foldMin) && foldMin > 0) return foldMin;
  return Math.max(0, config.minPaneSizePx || 0);
}

const countedPin = (pane: TilingLayoutNode, dimension: TilingDimension): number | null => {
  const pin = pinPx(pane, dimension);
  return pin != null && pin >= 1 ? pin : null;
};

/** Two floors again: a pane counted at what the host asks, never lifted to what it can be drawn at. */
export const TWO_FLOORS: Planner = (tree, area, config, focus, recent) =>
  resolveFoldPlanWith(
    withPaneFloor(judgeSplitByCount, (pane, dimension, boundary, input) => {
      const pin = countedPin(pane, dimension);
      const asked = askedFloorPx(pane, dimension, boundary, input.config, input.fold);
      if (pin != null && pane.kind === "leaf" && pane.collapsed === true && (pane.collapsedDimension ?? dimension) === dimension) return pin;
      return pin == null ? asked : Math.min(pin, asked);
    }),
    tree,
    area,
    config,
    focus,
    recent,
  );

/** A pin counted in full again: a pinned pane counted at its pin, not at the smaller of its pin and its floor. */
export const FULL_PIN: Planner = (tree, area, config, focus, recent) =>
  resolveFoldPlanWith(
    withPaneFloor(judgeSplitByCount, (pane, dimension, boundary, input) => countedPin(pane, dimension) ?? foldPaneFloorPx(pane, dimension, boundary, input.config, input.fold)),
    tree,
    area,
    config,
    focus,
    recent,
  );

/** Each split's box as `plan` draws it, by split id (a folded split's box included). */
function drawnBoxes(plan: TilingFoldPlan): Map<string, TilingRect> {
  const out = new Map<string, TilingRect>();
  for (const [id, geometry] of plan.splits) out.set(id, geometry.rect);
  for (const fold of plan.folds) out.set(fold.splitId, fold.rect);
  return out;
}

const sameBoxes = (a: ReadonlyMap<string, TilingRect>, b: ReadonlyMap<string, TilingRect>): boolean =>
  a.size === b.size && [...a].every(([id, r]) => {
    const q = b.get(id);
    return q != null && Math.abs(q.width - r.width) <= EPSILON_PX && Math.abs(q.height - r.height) <= EPSILON_PX;
  });

/**
 * Judged at the drawn box again, as the previous release judged: each split at the box its parent's stored ratio
 * leaves it, not at the length its parent counted for it. The boxes come from the plan itself, so it is planned again
 * until they hold (a fixed point, at most six rounds).
 */
export function atDrawnBox(judge: FoldJudge = judgeSplitByCount): Planner {
  return (tree, area, config, focus, recent) => {
    let boxes = new Map<string, TilingRect>();
    let plan = resolveFoldPlanWith(judge, tree, area, config, focus, recent);
    for (let round = 0; round < 6; round += 1) {
      const next = drawnBoxes(plan);
      if (round > 0 && sameBoxes(next, boxes)) break;
      boxes = next;
      const at = boxes;
      plan = resolveFoldPlanWith((input) => judge({ ...input, rect: at.get(input.split.id) ?? input.rect }), tree, area, config, focus, recent);
    }
    return plan;
  };
}

/**
 * The plan's rule with the tie between kept pairs broken at the drawn boundary (the stored ratio), as the previous
 * release broke it, instead of at the split's middle.
 */
export const judgeTieAtStoredRatio: FoldJudge = (input) => {
  const { split, rect, rails, config, rules, memo } = input;
  const extentPx = Math.max(0, split.axis === "horizontal" ? rect.width : rect.height);
  const gutterPx = splitGutterPx(split, config);
  const dimension = splitAxisDimension(split.axis);
  const [firstEdge, secondEdge]: [FoldRailEdge, FoldRailEdge] = split.axis === "horizontal" ? ["left", "right"] : ["top", "bottom"];
  const onEdge = (edge: FoldRailEdge): ReadonlySet<FoldRailEdge> => (rails.has(edge) ? new Set([edge]) : new Set());
  const crossPx = Math.max(0, input.crossMaxPx);
  const firstSteps = subtreeFoldSteps(split.first, dimension, split, onEdge(firstEdge), rules, memo, "any", crossPx);
  const secondSteps = subtreeFoldSteps(split.second, dimension, split, onEdge(secondEdge), rules, memo, "any", crossPx);
  const roomPx = Math.max(0, extentPx - gutterPx) + EPSILON_PX;
  const boundaryPx = storedRatio(split.ratio) * Math.max(0, extentPx - gutterPx);
  let best: { panes: number; movePx: number; firstPx: number; secondPx: number } | null = null;
  for (const a of firstSteps) {
    for (const b of secondSteps) {
      if (a.lengthPx + b.lengthPx > roomPx && a.lengthPx + b.lengthPx > 0) continue;
      const highPx = extentPx - gutterPx - b.lengthPx;
      const movePx = boundaryPx < a.lengthPx ? a.lengthPx - boundaryPx : boundaryPx > highPx ? boundaryPx - highPx : 0;
      const panes = a.panes + b.panes;
      if (best == null || panes > best.panes || (panes === best.panes && movePx < best.movePx - EPSILON_PX)) best = { panes, movePx, firstPx: a.lengthPx, secondPx: b.lengthPx };
    }
  }
  if (best == null) return "fold";
  let foldedPanes = -1;
  for (const step of subtreeFoldSteps(split, dimension, null, rails, rules, memo, "folded", crossPx)) {
    if (step.lengthPx <= extentPx + EPSILON_PX) foldedPanes = Math.max(foldedPanes, step.panes);
  }
  if (foldedPanes > best.panes) return "fold";
  return { firstPx: best.firstPx, secondPx: best.secondPx };
};

/** The tie broken at the stored ratio again. */
export const TIE_AT_STORED_RATIO: Planner = (tree, area, config, focus, recent) => resolveFoldPlanWith(judgeTieAtStoredRatio, tree, area, config, focus, recent);

/** Judged at the drawn box, the tie broken at the stored ratio: both judging choices turned back. */
export const JUDGED_AS_BEFORE: Planner = atDrawnBox(judgeTieAtStoredRatio);

/** `node` with each split's stored ratio set to the ratio in `ratios`, where it has one. */
function withRatios(node: TilingLayoutNode, ratios: ReadonlyMap<string, number>): TilingLayoutNode {
  if (node.kind !== "split") return node;
  const ratio = ratios.get(node.id);
  return { ...node, ...(ratio == null ? {} : { ratio }), first: withRatios(node.first, ratios), second: withRatios(node.second, ratios) };
}

/**
 * `planner` started where folding off draws each split, as the previous release started a kept split, instead of
 * from its stored ratio: each split's stored ratio is set to the ratio the layout draws it at with folding off.
 */
export function fromFoldingOff(planner: Planner): Planner {
  return (tree, area, config, focus, recent) => {
    const off = resolveLayoutGeometry(tree, area, config);
    const ratios = new Map<string, number>([...off.splits].map(([id, geometry]) => [id, geometry.ratio]));
    return planner(withRatios(tree, ratios), area, config, focus, recent);
  };
}
