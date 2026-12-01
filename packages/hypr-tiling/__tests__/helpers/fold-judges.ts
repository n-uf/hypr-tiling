/**
 * The fold plan's other rules, as judges for `resolveFoldPlanWith`: the property suite's mutant arm. Each must fail at
 * least one property the plan's own rule (`judgeSplitByCount`) passes.
 */
import { refitFoldRatio, type FoldJudge, type FoldJudgeInput } from "../../engine/fold-plan";
import { splitAxisDimension } from "../../engine/pane-sizing";
import { foldPaneFloorPx, splitGutterPx, subtreeFoldSteps, subtreeNeedPx, type FoldRailEdge, type FoldStep } from "../../engine/split-fit";
import type { TilingDimension, TilingLayoutNode, TilingSplitNode } from "../../engine/types";
import { leafIdsOf } from "./fold-witness";

const EPSILON_PX = 1e-6;

function frame(input: FoldJudgeInput): { extentPx: number; gutterPx: number; dimension: TilingDimension; room: number } {
  const extentPx = Math.max(0, input.split.axis === "horizontal" ? input.rect.width : input.rect.height);
  const gutterPx = splitGutterPx(input.split, input.config);
  return { extentPx, gutterPx, dimension: splitAxisDimension(input.split.axis), room: Math.max(0, extentPx - gutterPx) + EPSILON_PX };
}

const onEdge = (rails: ReadonlySet<FoldRailEdge>, edge: FoldRailEdge): ReadonlySet<FoldRailEdge> => (rails.has(edge) ? new Set([edge]) : new Set());

function sideSteps(input: FoldJudgeInput): [ReadonlyArray<FoldStep>, ReadonlyArray<FoldStep>] {
  const { split, rails, rules, memo } = input;
  const dimension = splitAxisDimension(split.axis);
  const [a, b]: [FoldRailEdge, FoldRailEdge] = split.axis === "horizontal" ? ["left", "right"] : ["top", "bottom"];
  return [
    subtreeFoldSteps(split.first, dimension, split, onEdge(rails, a), rules, memo),
    subtreeFoldSteps(split.second, dimension, split, onEdge(rails, b), rules, memo),
  ];
}

/** Today's rule (before this change): each direct child's fold floor, a nested split read as one pane. */
export const judgeToday: FoldJudge = (input) => {
  const { split, config, fold } = input;
  const { extentPx, gutterPx, dimension, room } = frame(input);
  const first = foldPaneFloorPx(split.first, dimension, split, config, fold);
  const second = foldPaneFloorPx(split.second, dimension, split, config, fold);
  if (first + second > room && first + second > 0) return "fold";
  return refitFoldRatio(split, extentPx, gutterPx, Number(split.ratio), first, second);
};

/** Outer first: fold on the all-open need (every pane open), else move for it. */
export const judgeOuterFirst: FoldJudge = (input) => {
  const { split, rules } = input;
  const { extentPx, gutterPx, dimension, room } = frame(input);
  const first = subtreeNeedPx(split.first, dimension, split, rules);
  const second = subtreeNeedPx(split.second, dimension, split, rules);
  if (first + second > room && first + second > 0) return "fold";
  return refitFoldRatio(split, extentPx, gutterPx, input.drawnRatio, first, second);
};

/** Fit-based: stay open whenever any kept pair fits, and keep the most panes; never weigh folding against keeping. */
export const judgeFitBased: FoldJudge = (input) => {
  const { extentPx, gutterPx, room } = frame(input);
  const [s1, s2] = sideSteps(input);
  const drawnFirst = Math.min(1, Math.max(0, input.drawnRatio)) * extentPx - gutterPx / 2;
  let best: { panes: number; move: number; a: number; b: number } | null = null;
  for (const a of s1) {
    for (const b of s2) {
      if (a.lengthPx + b.lengthPx > room && a.lengthPx + b.lengthPx > 0) continue;
      const hi = extentPx - gutterPx - b.lengthPx;
      const move = drawnFirst < a.lengthPx ? a.lengthPx - drawnFirst : drawnFirst > hi ? drawnFirst - hi : 0;
      const panes = a.panes + b.panes;
      if (best == null || panes > best.panes || (panes === best.panes && move < best.move - EPSILON_PX)) best = { panes, move, a: a.lengthPx, b: b.lengthPx };
    }
  }
  if (best == null) return "fold";
  return refitFoldRatio(input.split, extentPx, gutterPx, input.drawnRatio, best.a, best.b);
};

/** No all-open step: only the least each side can take (everything inside folded), the boundary moved for that. */
export const judgeLeastOnly: FoldJudge = (input) => {
  const { extentPx, gutterPx, room } = frame(input);
  const [s1, s2] = sideSteps(input);
  const first = s1[0]?.lengthPx ?? 0;
  const second = s2[0]?.lengthPx ?? 0;
  if (first + second > room && first + second > 0) return "fold";
  return refitFoldRatio(input.split, extentPx, gutterPx, input.drawnRatio, first, second);
};

/**
 * Focus side: the council's first formula read with the focus, the smaller of "both sides open" and "the side the
 * focus opens, plus the spine", each side's need the same, recursively. The plan's rule takes no focus; this one does.
 */
export function judgeFocusSide(preferred: readonly string[]): FoldJudge {
  const openSide = (split: TilingSplitNode): "first" | "second" => {
    const first = new Set(leafIdsOf(split.first));
    const second = new Set(leafIdsOf(split.second));
    for (const id of preferred) {
      if (first.has(id)) return "first";
      if (second.has(id)) return "second";
    }
    return "first";
  };
  return (input) => {
    const { split, rules, rails } = input;
    const { extentPx, gutterPx, dimension, room } = frame(input);
    const need = (node: TilingLayoutNode, boundary: TilingSplitNode | null, edges: ReadonlySet<FoldRailEdge>, least: boolean): number => {
      if (node.kind !== "split" || node.layoutMode === "master") return rules.paneFloorPx(node, dimension, boundary);
      if (splitAxisDimension(node.axis) !== dimension) return Math.max(need(node.first, boundary, new Set(), least), need(node.second, boundary, new Set(), least));
      const [e1, e2]: [FoldRailEdge, FoldRailEdge] = node.axis === "horizontal" ? ["left", "right"] : ["top", "bottom"];
      const both = need(node.first, node, onEdge(edges, e1), least) + rules.gutterPx(node) + need(node.second, node, onEdge(edges, e2), least);
      if (!least) return both;
      const side = openSide(node);
      const spineEdge = side === "first" ? e2 : e1;
      const cost = edges.has(spineEdge) ? 0 : rules.spineCostPx(node);
      const opened = new Set<FoldRailEdge>([...onEdge(edges, side === "first" ? e1 : e2), spineEdge]);
      return Math.min(both, need(node[side], node, opened, true) + cost);
    };
    const [a, b]: [FoldRailEdge, FoldRailEdge] = split.axis === "horizontal" ? ["left", "right"] : ["top", "bottom"];
    let first = need(split.first, split, onEdge(rails, a), false);
    let second = need(split.second, split, onEdge(rails, b), false);
    if (first + second > room && first + second > 0) {
      first = need(split.first, split, onEdge(rails, a), true);
      second = need(split.second, split, onEdge(rails, b), true);
      if (first + second > room && first + second > 0) return "fold";
    }
    return refitFoldRatio(split, extentPx, gutterPx, input.drawnRatio, first, second);
  };
}
