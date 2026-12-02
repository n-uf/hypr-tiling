import { describe, expect, it } from "@jest/globals";
import { decideSplit } from "@n-uf/placement/tiling";
import {
  foldKeptSplitsOf,
  judgeSplitByCount,
  resolveFoldPlan,
  resolveFoldPlanWith,
  type FoldJudgeInput,
  type TilingFoldPlan,
  type TilingKeptSplit,
} from "../engine/fold-plan";
import { storedRatio, type TilingRect } from "../engine/leaf-geometry";
import { normalizeLayout } from "../engine/layout-normalize";
import { pinPx, resolveAlongAxisFloor } from "../engine/pane-sizing";
import { foldPaneFloorPx, foldStepRules, splitGutterPx, subtreeFoldSteps, type FoldRailEdge, type FoldStep, type FoldStepMemo } from "../engine/split-fit";
import type { TilingDimension, TilingFoldConfig, TilingLayoutConfig, TilingLayoutNode, TilingSplitNode } from "../engine/types";
import { randomTree, seeded, tilesOf } from "./golden/cases";
import { L, S, SITE, SITE_PHONE, SIZES, TESTS, box, seededTrees } from "./helpers/fold-population";
import { leafIdsOf, squeezedPanes } from "./helpers/fold-witness";

// With folding on, a pane has one floor, and a split the plan keeps open is drawn as the plan decided it:
// - one floor: a pane folds at the larger of its fold floor and its resize floor, so no open pane is drawn under its
//   title bar where the layout fits;
// - drawn as decided: a kept split is drawn on the needs of the forms the plan chose for its sides, so a side sized for
//   its folded form is not measured again with every pane open, and its neighbour keeps its fold floor;
// - a pin gives way: a pinned pane counts at most its floor, as placement draws it, so the split holding it stays open
//   where the floor and the neighbour fit;
// - rails as drawn: the fold count uses the rails the drawing joins; a pin across no shorter than the box it sits in
//   changes no count, because placement cuts such a pin to the box.

const foldedIds = (plan: TilingFoldPlan): string[] => plan.folds.map((fold) => fold.splitId).sort();
const EPSILON = 1e-6;

/** A host with body resize floors (a pane's own minimum), folding at the site's phone sizes. */
const BODY_PHONE: TilingLayoutConfig = { gapPx: 2, handleSizePx: 2, minPaneSizePx: 180, resizeFloor: "body", fold: { minPanePx: { width: 240, height: 180 }, spineSizePx: 14 } };
/** Fold floors just above the 40 px title bar. */
const SMALL: TilingLayoutConfig = { gapPx: 8, handleSizePx: 6, minPaneSizePx: 44, fold: { minPanePx: 44, spineSizePx: 14 } };

describe("a kept split is drawn as the plan decided it", () => {
  it("a row of three with body floors, the inner pair folded: the outer pane keeps its 240 px fold floor", () => {
    const tree = S("r", "horizontal", 0.3, L("A"), S("s", "horizontal", 0.5, L("B"), L("C")));
    const plan = resolveFoldPlan(tree, box(600, 360), BODY_PHONE, "B", ["B"]);
    expect(foldedIds(plan)).toEqual(["s"]);
    expect(plan.leaves.get("A")!.width).toBeGreaterThanOrEqual(240 - EPSILON);
    expect(squeezedPanes(tree, plan, BODY_PHONE)).toEqual([]);
  });

  it("four stacked panes with body floors, the lower pair folded: the two above keep their 180 px fold floor", () => {
    const tree = S("r", "vertical", 0.25, L("A"), S("s", "vertical", 0.5, L("B"), S("t", "vertical", 0.5, L("C"), L("D"))));
    const plan = resolveFoldPlan(tree, box(390, 700), BODY_PHONE, "A", ["A"]);
    expect(foldedIds(plan)).toEqual(["t"]);
    expect(plan.leaves.get("A")!.height).toBeGreaterThanOrEqual(180 - EPSILON);
    expect(plan.leaves.get("B")!.height).toBeGreaterThanOrEqual(180 - EPSILON);
    expect(squeezedPanes(tree, plan, BODY_PHONE)).toEqual([]);
  });
});

/** Open panes drawn under their resize floor along a split they sit in (a title bar cut), by more than 0.5 px. Pinned panes are drawn at their pin and left out. */
function underResizeFloor(tree: TilingLayoutNode, plan: TilingFoldPlan, config: TilingLayoutConfig): string[] {
  const out: string[] = [];
  const walk = (node: TilingLayoutNode, across: TilingSplitNode | null, down: TilingSplitNode | null): void => {
    if (node.kind === "split") {
      if (node.layoutMode === "master") return;
      walk(node.first, node.axis === "horizontal" ? node : across, node.axis === "vertical" ? node : down);
      walk(node.second, node.axis === "horizontal" ? node : across, node.axis === "vertical" ? node : down);
      return;
    }
    const id = node.kind === "leaf" ? node.id : node.activeMemberId;
    const rect = id == null ? undefined : plan.leaves.get(id);
    if (rect == null || node.sizing?.width === "static" || node.sizing?.height === "static") return;
    const width = across == null ? 0 : resolveAlongAxisFloor(node, "horizontal", across.minPaneSizePx, config).floorPx;
    const height = down == null ? 0 : resolveAlongAxisFloor(node, "vertical", down.minPaneSizePx, config).floorPx;
    if (rect.width < width - 0.5 || rect.height < height - 0.5) out.push(id!);
  };
  walk(tree, null, null);
  return out;
}

describe("a pane has one floor while folding is on", () => {
  it("no open pane is drawn under its title bar: a row of four on a phone, the pane beside a pinned one", () => {
    // A seeded tree from the fold suite's population (seed 567, the site config at 360 × 740): B used to be drawn 38 px
    // wide, under its 40 px title bar.
    const tree = S(
      "s0",
      "horizontal",
      0.361,
      L("L-A"),
      S(
        "s1",
        "horizontal",
        0.273,
        S("s2", "horizontal", 0.361, L("L-B"), S("s3", "horizontal", 0.701, L("L-C", { resizeFloor: "body" }), L("L-D", { sizing: { width: "static", widthPx: 167 } })), { minPaneSizePx: 45 }),
        S("s4", "vertical", 0.497, L("L-E", { sizing: { width: "static", widthPx: 202 } }), S("s5", "vertical", 0.875, L("L-F", { sizing: { height: "static", heightPx: 40 }, collapsed: true, collapsedDimension: "height" }), L("L-G"), { gapPx: 13 })),
      ),
    );
    const plan = resolveFoldPlan(tree, box(360, 740), SITE, "L-B", ["L-B"]);
    expect(underResizeFloor(tree, plan, SITE)).toEqual([]);
  });
});

describe("a pin gives way to its neighbour before the split folds", () => {
  const row = (pane: TilingLayoutNode, neighbour: TilingLayoutNode = L("Q")): TilingLayoutNode => S("root", "horizontal", 0.5, pane, neighbour);

  it("a 226 px pin beside a plain pane in 390 px: 180 + 22 + 180 fits, so both show (188 and 180 px)", () => {
    const tree = row(L("P", { sizing: { width: "static", widthPx: 226 } }));
    const plan = resolveFoldPlan(tree, box(390, 844), SITE, "P", ["P"]);
    expect(plan.folds).toEqual([]);
    expect(plan.leaves.get("P")!.width).toBeCloseTo(188, 6);
    expect(plan.leaves.get("Q")!.width).toBeCloseTo(180, 6);
  });

  it("a 56 px pin beside a 44 px pane in 108 px: 44 + 14 + 44 fits, so both show; collapsed, the 56 px title bar is exact and the split folds", () => {
    const pinned = resolveFoldPlan(row(L("P", { sizing: { width: "static", widthPx: 56 } })), box(108, 844), SMALL, "P", ["P"]);
    expect(pinned.folds).toEqual([]);
    expect(pinned.leaves.get("Q")!.width).toBeGreaterThanOrEqual(44 - EPSILON);
    const collapsed = row(L("P", { sizing: { width: "static", widthPx: 56 }, collapsed: true, collapsedDimension: "width" }));
    expect(foldedIds(resolveFoldPlan(collapsed, box(108, 844), SMALL, "P", ["P"]))).toEqual(["root"]);
    const fits = resolveFoldPlan(collapsed, box(114, 844), SMALL, "P", ["P"]);
    expect(fits.folds).toEqual([]);
    expect(fits.leaves.get("P")!.width).toBe(56);
  });
});

/** The fold suite's seeded trees. */
const SEEDED: ReadonlyArray<TilingLayoutNode> = seededTrees(180).map(({ tree }) => tree);

/** `node` with the pin across `dimension` taken off the splits for which `drop` holds. */
function withoutPinsAcross(node: TilingLayoutNode, across: TilingDimension, drop: (split: TilingSplitNode, pin: number) => boolean): TilingLayoutNode {
  if (node.kind !== "split") return node;
  const pin = pinPx(node, across);
  let sizing = node.sizing;
  if (pin != null && drop(node, pin) && sizing != null) {
    const { [across]: _mode, [`${across}Px` as "widthPx"]: _px, ...rest } = sizing as Record<string, unknown>;
    sizing = Object.keys(rest).length > 0 ? (rest as typeof sizing) : undefined;
  }
  const first = withoutPinsAcross(node.first, across, drop);
  const second = withoutPinsAcross(node.second, across, drop);
  return { ...node, sizing, first, second } as TilingLayoutNode;
}

/** The three step lists the count weighs at a judged split: each side's, on its rail edge, and its own folded ones. */
function countedSteps(split: TilingSplitNode, rails: ReadonlySet<FoldRailEdge>, input: FoldJudgeInput, memo: FoldStepMemo = new Map()): string {
  const dimension: TilingDimension = split.axis === "horizontal" ? "width" : "height";
  const [firstEdge, secondEdge]: [FoldRailEdge, FoldRailEdge] = split.axis === "horizontal" ? ["left", "right"] : ["top", "bottom"];
  const onEdge = (edge: FoldRailEdge): ReadonlySet<FoldRailEdge> => (rails.has(edge) ? new Set([edge]) : new Set());
  return JSON.stringify([
    subtreeFoldSteps(split.first, dimension, split, onEdge(firstEdge), input.rules, memo, "any", input.crossMaxPx),
    subtreeFoldSteps(split.second, dimension, split, onEdge(secondEdge), input.rules, memo, "any", input.crossMaxPx),
    subtreeFoldSteps(split, dimension, null, rails, input.rules, memo, "folded", input.crossMaxPx),
  ]);
}

/** Plain trees with pins across their splits, some longer and some shorter than the boxes they are drawn in. */
function pinnedAcrossTrees(count: number): TilingLayoutNode[] {
  const pinAcross = (r: () => number, node: TilingLayoutNode): TilingLayoutNode => {
    if (node.kind === "leaf") {
      if (r() >= 0.4) return node;
      const px = Math.round(100 + r() * 900);
      return { ...node, sizing: r() < 0.5 ? { height: "static", heightPx: px } : { width: "static", widthPx: px } } as TilingLayoutNode;
    }
    if (node.kind !== "split") return node;
    const out = { ...node, first: pinAcross(r, node.first), second: pinAcross(r, node.second) } as TilingSplitNode;
    if (r() >= 0.6) return out;
    const px = Math.round(100 + r() * 900);
    return { ...out, sizing: out.axis === "horizontal" ? { height: "static", heightPx: px } : { width: "static", widthPx: px } } as TilingLayoutNode;
  };
  const out: TilingLayoutNode[] = [];
  for (let seed = 0; seed < count; seed += 1) {
    const r = seeded(93_000 + seed);
    out.push(pinAcross(r, randomTree(r, tilesOf(4 + Math.floor(r() * 6)), false)));
  }
  return out;
}

/** A node's box as the plan draws it, or null where it is folded away. */
function drawnRect(plan: TilingFoldPlan, node: TilingLayoutNode): TilingRect | null {
  if (node.kind === "split") return plan.splits.get(node.id)?.rect ?? plan.folds.find((fold) => fold.splitId === node.id)?.rect ?? null;
  const leafId = leafIdsOf(node)[0];
  return leafId == null ? null : plan.leaves.get(leafId) ?? null;
}

interface RailReach {
  readonly node: TilingLayoutNode;
  readonly pinPx: number;
  readonly counted: boolean;
}

/**
 * The nodes pinned across on a rail's way into the judged split, as the plan drew it, and whether the count lets the
 * rail reach each. The way runs along the rail's edge: into the side on it of a kept split, whose sides are cut to
 * their pins across, and into a folded split's open side when it lies on the edge, laid out afresh in the open box,
 * so its own pin across is not cut. It stops at a split across, at a side folded away and at the first pin the count
 * stops at.
 */
function railReaches(input: FoldJudgeInput, plan: TilingFoldPlan): RailReach[] {
  const { split } = input;
  const across: TilingDimension = split.axis === "horizontal" ? "height" : "width";
  const folds = new Map(plan.folds.map((fold) => [fold.splitId, fold]));
  const out: RailReach[] = [];
  const sideOn = (node: TilingSplitNode, edge: FoldRailEdge): "first" | "second" => ((node.axis === "horizontal" ? "left" : "top") === edge ? "first" : "second");
  const inside = (node: TilingSplitNode, edge: FoldRailEdge): void => {
    const side = sideOn(node, edge);
    const fold = folds.get(node.id);
    if (fold == null) walk(node[side], edge, true);
    else if (fold.openSide === side) walk(node[side], edge, false);
  };
  const walk = (node: TilingLayoutNode, edge: FoldRailEdge, cut: boolean): void => {
    const pin = cut ? pinPx(node, across) : null;
    if (pin != null) {
      const counted = pin >= input.crossMaxPx - EPSILON;
      out.push({ node, pinPx: pin, counted });
      if (!counted) return;
    }
    if (node.kind !== "split" || node.layoutMode === "master" || node.axis !== split.axis) return;
    inside(node, edge);
  };
  const alongEdges: ReadonlyArray<FoldRailEdge> = split.axis === "horizontal" ? ["left", "right"] : ["top", "bottom"];
  for (const edge of input.rails) if (alongEdges.includes(edge)) inside(split, edge);
  return out;
}

describe("rails are counted as drawn", () => {
  it("over trees pinned across, longer and shorter than their boxes: a spine counted on a rail is drawn on it; one counted off it is drawn off it, save a pin between the box and the most the box can measure", () => {
    const freeDrawnCostly: string[] = [];
    const outsideWindow: string[] = [];
    const boundUnder: string[] = [];
    let counted = 0;
    let notCounted = 0;
    let longerThanBox = 0;
    let shorterThanBox = 0;
    for (const [index, tree] of pinnedAcrossTrees(240).entries()) {
      // Focus on each pane in turn, so each side a rail runs along is drawn open in some plan.
      const ids = leafIdsOf(tree);
      for (const [config, area, focus] of [SITE, SITE_PHONE, TESTS].flatMap((config) =>
        SIZES.flatMap((area) => ids.map((focus) => [config, area, focus] as const)),
      )) {
        {
          const calls: FoldJudgeInput[] = [];
          const judge = (input: FoldJudgeInput): ReturnType<typeof judgeSplitByCount> => {
            if (input.rails.size > 0) calls.push(input);
            return judgeSplitByCount(input);
          };
          const plan = resolveFoldPlanWith(judge, tree, area, { ...config }, focus, [focus]);
          for (const input of calls) {
            const reaches = railReaches(input, plan);
            const boxRect = drawnRect(plan, input.split);
            if (boxRect == null) continue;
            const acrossKey = input.split.axis === "horizontal" ? "height" : "width";
            const boxPx = boxRect[acrossKey];
            const where = `tree ${index} ${area.width}x${area.height} split ${input.split.id}`;
            if (input.crossMaxPx < boxPx - 0.5) boundUnder.push(`${where}: most ${input.crossMaxPx} < box ${boxPx}`);
            for (const reach of reaches) {
              const rect = drawnRect(plan, reach.node);
              if (rect == null) continue;
              const spans = rect[acrossKey] >= boxPx - 0.5;
              if (reach.pinPx >= boxPx - 0.5) longerThanBox += 1;
              else shorterThanBox += 1;
              if (reach.counted) {
                counted += 1;
                if (!spans) freeDrawnCostly.push(`${where} node ${reach.node.id}: pin ${reach.pinPx}, drawn ${rect[acrossKey]} of ${boxPx}`);
              } else {
                notCounted += 1;
                if (spans && reach.pinPx < boxPx - 0.5) outsideWindow.push(`${where} node ${reach.node.id}: pin ${reach.pinPx} drawn spanning ${boxPx}`);
              }
            }
          }
        }
      }
    }
    expect(boundUnder).toEqual([]);
    expect(freeDrawnCostly).toEqual([]);
    expect(outsideWindow).toEqual([]);
    expect(counted).toBeGreaterThan(0);
    expect(notCounted).toBeGreaterThan(0);
    expect(longerThanBox).toBeGreaterThan(0);
    expect(shorterThanBox).toBeGreaterThan(0);
  });

  it("over trees pinned across: at every judged split against a rail, a side pinned across shorter than the most its box can measure counts as if no rail reached it", () => {
    let checked = 0;
    let railMatters = 0;
    const off: string[] = [];
    for (const [index, tree] of pinnedAcrossTrees(120).entries()) {
      for (const focus of leafIdsOf(tree).slice(0, 3)) {
        for (const config of [SITE, SITE_PHONE, TESTS]) {
          for (const area of SIZES) {
            const judge = (input: FoldJudgeInput): ReturnType<typeof judgeSplitByCount> => {
              const { split, rails } = input;
              const dimension: TilingDimension = split.axis === "horizontal" ? "width" : "height";
              const across: TilingDimension = split.axis === "horizontal" ? "height" : "width";
              const edges: [FoldRailEdge, FoldRailEdge] = split.axis === "horizontal" ? ["left", "right"] : ["top", "bottom"];
              for (const [side, edge] of [[split.first, edges[0]], [split.second, edges[1]]] as const) {
                const pin = pinPx(side, across);
                if (!rails.has(edge) || pin == null || pin >= input.crossMaxPx - EPSILON) continue;
                const steps = (onRail: ReadonlySet<FoldRailEdge>): string =>
                  JSON.stringify(subtreeFoldSteps(side, dimension, split, onRail, input.rules, new Map(), "any", input.crossMaxPx));
                const counted = steps(new Set([edge]));
                const offRail = steps(new Set());
                checked += 1;
                // Not vacuous: the rail would change this side's count if it reached it.
                if (JSON.stringify(subtreeFoldSteps(side, dimension, split, new Set([edge]), input.rules, new Map(), "any", pin)) !== offRail) {
                  railMatters += 1;
                }
                if (counted !== offRail) off.push(`tree ${index} ${area.width}x${area.height} split ${split.id} side ${side.id}: pin ${pin} under ${input.crossMaxPx}`);
              }
              return judgeSplitByCount(input);
            };
            resolveFoldPlanWith(judge, tree, area, { ...config }, focus, [focus]);
          }
        }
      }
    }
    expect(off).toEqual([]);
    expect(checked).toBeGreaterThan(200);
    expect(railMatters).toBeGreaterThan(20);
  });

  it("over trees pinned across, a count is the same whatever was counted before it: at size after size, shrinking then growing, every judged split's counts from the steps its layout and config share equal counts made afresh, and so does the plan", () => {
    let judged = 0;
    let plans = 0;
    const off: string[] = [];
    for (const [index, tree] of pinnedAcrossTrees(120).entries()) {
      const focus = leafIdsOf(tree)[0] ?? null;
      const history = focus == null ? [] : [focus];
      for (const config of [SITE, SITE_PHONE, TESTS]) {
        // One layout and config object for the whole walk, so every plan shares their steps.
        const shared: TilingLayoutConfig = { ...config };
        const sizes = [...SIZES].sort((a, b) => b.width * b.height - a.width * a.height);
        for (const area of [...sizes, ...[...sizes].reverse()]) {
          const where = `tree ${index} ${area.width}x${area.height}`;
          const judge = (input: FoldJudgeInput): ReturnType<typeof judgeSplitByCount> => {
            judged += 1;
            if (countedSteps(input.split, input.rails, input, input.memo) !== countedSteps(input.split, input.rails, input)) {
              off.push(`${where} split ${input.split.id}: the shared steps differ from fresh ones`);
            }
            return judgeSplitByCount(input);
          };
          const plan = resolveFoldPlanWith(judge, tree, area, shared, focus, history);
          const fresh = resolveFoldPlan(structuredClone(tree), area, { ...config }, focus, history);
          plans += 1;
          if (decisions(plan) !== decisions(fresh)) off.push(`${where}: the plan differs from a fresh one`);
        }
      }
    }
    expect(off).toEqual([]);
    expect(plans).toBeGreaterThan(4_000);
    expect(judged).toBeGreaterThan(10_000);
  });

  it("over trees pinned across, a divider moved anywhere folds or unfolds nothing: the rails a pin lets through do not depend on the dividers around it", () => {
    const r = seeded(95_000);
    let moved = 0;
    let bounds = 0;
    const off: string[] = [];
    // Each judged split's bound across, the most its box can measure, as the plan of `tree` passes it.
    const boundsOf = (tree: TilingLayoutNode, area: TilingRect, config: TilingLayoutConfig, focus: string | null): { decided: string; across: Map<string, number> } => {
      const across = new Map<string, number>();
      const judge = (input: FoldJudgeInput): ReturnType<typeof judgeSplitByCount> => {
        if (input.rails.size > 0) across.set(input.split.id, input.crossMaxPx);
        return judgeSplitByCount(input);
      };
      const plan = resolveFoldPlanWith(judge, tree, area, { ...config }, focus, focus == null ? [] : [focus]);
      return { decided: decisions(plan), across };
    };
    for (const [index, tree] of pinnedAcrossTrees(120).entries()) {
      const focus = leafIdsOf(tree)[0] ?? null;
      for (const config of [SITE, SITE_PHONE, TESTS]) {
        for (const area of SIZES) {
          const before = boundsOf(tree, area, config, focus);
          for (const split of splitsOf(tree)) {
            const anywhere = Math.round((0.02 + r() * 0.96) * 1000) / 1000;
            const after = boundsOf(withRatio(tree, split.id, anywhere), area, config, focus);
            const where = `tree ${index} ${area.width}x${area.height} split ${split.id} at ${anywhere}`;
            moved += 1;
            if (after.decided !== before.decided) off.push(`${where}: the plan's decisions changed`);
            for (const [id, px] of before.across) {
              const now = after.across.get(id);
              if (now == null) continue;
              bounds += 1;
              if (Math.abs(now - px) > EPSILON) off.push(`${where}: split ${id}'s bound across moved from ${px} to ${now}`);
            }
          }
        }
      }
    }
    expect(off).toEqual([]);
    expect(moved).toBeGreaterThan(5_000);
    expect(bounds).toBeGreaterThan(1_000);
  });
});

describe("the fold count uses the rails the drawing joins", () => {
  it("a split pinned across, no shorter than its box, against a left rail: folded, its spine joins the rail (20 + 14 + 180 = 214 px), as without the pin", () => {
    const rules = foldStepRules(SITE, SITE.fold as TilingFoldConfig);
    const split = (pinned: boolean): TilingLayoutNode =>
      S("S", "horizontal", 0.5, L("A"), S("T", "horizontal", 0.5, L("B"), L("C")), pinned ? { sizing: { height: "static", heightPx: 900 } } : {});
    const folded = (node: TilingLayoutNode): ReadonlyArray<FoldStep> => subtreeFoldSteps(node, "width", null, new Set<FoldRailEdge>(["left"]), rules, new Map(), "folded");
    expect(folded(split(false))).toEqual([{ lengthPx: 214, panes: 1 }]);
    expect(folded(split(true))).toEqual(folded(split(false)));
  });

  it("at every judged split against a rail, a pin across no shorter than its box, and the judged split's own pin across, change no count", () => {
    let checked = 0;
    const differ: string[] = [];
    for (const [index, tree] of SEEDED.entries()) {
      const focus = leafIdsOf(tree)[0] ?? null;
      for (const config of [SITE, SITE_PHONE, TESTS]) {
        for (const area of SIZES) {
          const judge = (input: FoldJudgeInput): ReturnType<typeof judgeSplitByCount> => {
            if (input.rails.size > 0) {
              const across: TilingDimension = input.split.axis === "horizontal" ? "height" : "width";
              const crossPx = input.crossMaxPx;
              const stripped = withoutPinsAcross(input.split, across, (split, pin) => split === input.split || pin >= crossPx - EPSILON) as TilingSplitNode;
              if (stripped !== input.split && JSON.stringify(stripped) !== JSON.stringify(input.split)) {
                checked += 1;
                if (countedSteps(input.split, input.rails, input) !== countedSteps(stripped, input.rails, input)) {
                  differ.push(`tree ${index} ${area.width}x${area.height} split ${input.split.id}`);
                }
              }
            }
            return judgeSplitByCount(input);
          };
          resolveFoldPlanWith(judge, tree, area, { ...config }, focus, focus == null ? [] : [focus]);
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
    expect(differ).toEqual([]);
  });
});

// ---------------------------------------------------------------- the property rows, over the seeded population

interface Drawn {
  readonly tree: TilingLayoutNode;
  readonly config: TilingLayoutConfig;
  readonly area: TilingRect;
  readonly focus: string | null;
  readonly plan: TilingFoldPlan;
  readonly kept: ReadonlyMap<string, TilingKeptSplit>;
}

/** Every seeded tree at every size and config, planned with its first pane focused. */
function drawnPopulation(): Drawn[] {
  const out: Drawn[] = [];
  for (const tree of SEEDED) {
    const focus = leafIdsOf(tree)[0] ?? null;
    for (const config of [SITE, SITE_PHONE, TESTS]) {
      for (const area of SIZES) {
        const plan = resolveFoldPlan(tree, area, config, focus, focus == null ? [] : [focus]);
        const kept = foldKeptSplitsOf(plan);
        if (kept == null) throw new Error("folding is on, so a plan applies");
        out.push({ tree, config, area, focus, plan, kept });
      }
    }
  }
  return out;
}

const DRAWN: ReadonlyArray<Drawn> = drawnPopulation();

/** Every split under `node`, itself included. */
function splitsOf(node: TilingLayoutNode): TilingSplitNode[] {
  return node.kind !== "split" ? [] : [node, ...splitsOf(node.first), ...splitsOf(node.second)];
}

const extentOf = (split: TilingSplitNode, rect: TilingRect): number => (split.axis === "horizontal" ? rect.width : rect.height);

/** Each side's least length where a ratio decides the split: its need, or the 5 % net where both sides keep it. */
function sideFloors(kept: TilingKeptSplit, extentPx: number, gutterPx: number): [number, number] {
  const net = kept.a.net === false || kept.b.net === false ? 0 : Math.max(0, 0.05 * extentPx - gutterPx / 2);
  return [Math.max(kept.a.need ?? 0, net), Math.max(kept.b.need ?? 0, net)];
}

/** `tree` with split `id` at `ratio`. */
function withRatio(node: TilingLayoutNode, id: string, ratio: number): TilingLayoutNode {
  if (node.kind !== "split") return node;
  if (node.id === id) return { ...node, ratio };
  return { ...node, first: withRatio(node.first, id, ratio), second: withRatio(node.second, id, ratio) };
}

/** What a plan decided, ratio-free: each fold with its open side, and each kept split's needs. */
const decisions = (plan: TilingFoldPlan): string =>
  JSON.stringify({
    folds: plan.folds.map((fold) => `${fold.splitId}/${fold.openSide}`).sort(),
    needs: [...(foldKeptSplitsOf(plan) ?? new Map<string, TilingKeptSplit>())].map(([id, kept]) => `${id}:${kept.a.need ?? "-"}/${kept.b.need ?? "-"}`).sort(),
  });

describe("the property rows: one floor, one decision, the user's start, drags, dividers and pins", () => {
  it("one floor: the need a kept split's divider stops a plain pane at is the pane's one floor, never under what it can be drawn at", () => {
    let checked = 0;
    const off: string[] = [];
    for (const { tree, config, kept } of DRAWN) {
      const fold = config.fold as TilingFoldConfig;
      for (const split of splitsOf(tree)) {
        const entry = kept.get(split.id);
        if (entry == null) continue;
        const dimension: TilingDimension = split.axis === "horizontal" ? "width" : "height";
        for (const [pane, side] of [[split.first, entry.a], [split.second, entry.b]] as const) {
          if (pane.kind === "split" || pinPx(pane, dimension) != null) continue;
          const floor = foldPaneFloorPx(pane, dimension, split, config, fold);
          const drawable = resolveAlongAxisFloor(pane, split.axis, split.minPaneSizePx, config).floorPx;
          checked += 1;
          if (side.need == null || Math.abs(side.need - floor) > EPSILON || side.need < drawable - EPSILON) off.push(`split ${split.id}: need ${side.need}, one floor ${floor}, drawable ${drawable}`);
        }
      }
    }
    expect(checked).toBeGreaterThan(2_000);
    expect(off).toEqual([]);
  });

  it("one decision: every split drawn with a divider has the plan's entry, and placement's decision on it is the plan's ratio", () => {
    let checked = 0;
    const off: string[] = [];
    for (const { tree, config, plan, kept } of DRAWN) {
      for (const [id, geometry] of plan.splits) {
        const split = splitsOf(tree).find((each) => each.id === id);
        if (split == null || split.layoutMode === "master") continue;
        const entry = kept.get(id);
        checked += 1;
        if (entry == null) {
          off.push(`split ${id}: no entry`);
          continue;
        }
        const decided = decideSplit(extentOf(split, geometry.rect), splitGutterPx(split, config), storedRatio(split.ratio), entry.a, entry.b);
        if (Math.abs(decided.ratio - geometry.ratio) > 1e-9) off.push(`split ${id}: decided ${decided.ratio}, drawn ${geometry.ratio}`);
      }
    }
    expect(checked).toBeGreaterThan(5_000);
    expect(off).toEqual([]);
  });

  it("the start is the user's: a stored ratio inside both sides' floors is drawn as stored; outside, at the nearer floor", () => {
    let inside = 0;
    let outside = 0;
    const off: string[] = [];
    for (const { tree, config, plan, kept } of DRAWN) {
      for (const [id, geometry] of plan.splits) {
        const split = splitsOf(tree).find((each) => each.id === id);
        const entry = kept.get(id);
        if (split == null || split.layoutMode === "master" || entry == null || entry.a.fixed != null || entry.b.fixed != null) continue;
        const extentPx = extentOf(split, geometry.rect);
        const gutterPx = splitGutterPx(split, config);
        const [floorA, floorB] = sideFloors(entry, extentPx, gutterPx);
        if (floorA + floorB > extentPx - gutterPx + EPSILON) continue;
        const ratio = storedRatio(split.ratio);
        const firstPx = extentPx * ratio - gutterPx / 2;
        const drawnFirstPx = extentPx * geometry.ratio - gutterPx / 2;
        if (firstPx >= floorA - EPSILON && extentPx - gutterPx - firstPx >= floorB - EPSILON) {
          inside += 1;
          if (Math.abs(geometry.ratio - ratio) > 1e-9) off.push(`split ${id}: stored ${ratio} inside its floors, drawn at ${geometry.ratio}`);
        } else {
          outside += 1;
          const expected = firstPx < floorA ? floorA : extentPx - gutterPx - floorB;
          if (Math.abs(drawnFirstPx - expected) > 1e-6) off.push(`split ${id}: stored ${ratio} outside its floors, first side drawn ${drawnFirstPx}, the nearer floor puts it at ${expected}`);
        }
      }
    }
    expect(inside).toBeGreaterThan(1_500);
    expect(outside).toBeGreaterThan(200);
    expect(off).toEqual([]);
  });

  it("a drag lands where released, and a divider never folds or unfolds anything: any ratio within a kept split's stops is drawn as set; any ratio anywhere leaves every fold and need the same", () => {
    const r = seeded(94_000);
    let landed = 0;
    let moved = 0;
    const off: string[] = [];
    for (const [index, { tree, config, area, focus, plan, kept }] of DRAWN.entries()) {
      if (index % 3 !== 0) continue;
      const before = decisions(plan);
      for (const split of splitsOf(tree)) {
        if (split.layoutMode === "master") continue;
        // Anywhere: the same folds, the same kept needs.
        const anywhere = Math.round((0.02 + r() * 0.96) * 1000) / 1000;
        const elsewhere = resolveFoldPlan(withRatio(tree, split.id, anywhere), area, config, focus, focus == null ? [] : [focus]);
        moved += 1;
        if (decisions(elsewhere) !== before) off.push(`split ${split.id} at ${anywhere}: the plan's decisions changed`);
        // Within the stops: drawn where released.
        const geometry = plan.splits.get(split.id);
        const entry = kept.get(split.id);
        if (geometry == null || entry == null || entry.a.fixed != null || entry.b.fixed != null) continue;
        const extentPx = extentOf(split, geometry.rect);
        const gutterPx = splitGutterPx(split, config);
        const [floorA, floorB] = sideFloors(entry, extentPx, gutterPx);
        const roomPx = extentPx - gutterPx - floorA - floorB;
        if (roomPx <= 1 || extentPx <= 0) continue;
        const released = (floorA + 0.5 + r() * (roomPx - 1) + gutterPx / 2) / extentPx;
        const at = resolveFoldPlan(withRatio(tree, split.id, released), area, config, focus, focus == null ? [] : [focus]).splits.get(split.id);
        landed += 1;
        if (at == null || Math.abs(at.ratio - released) > 1e-9) off.push(`split ${split.id}: released at ${released}, drawn at ${at?.ratio}`);
      }
    }
    expect(moved).toBeGreaterThan(3_000);
    expect(landed).toBeGreaterThan(700);
    expect(off).toEqual([]);
  });

  it("a pin counted as drawn: a pinned pane is counted at the smaller of its pin and its floor, drawn at its pin where its neighbour's need leaves room; shrinking and growing the window gives every pin back", () => {
    let counted = 0;
    let atPin = 0;
    const off: string[] = [];
    for (const { tree, config, plan, kept } of DRAWN) {
      const fold = config.fold as TilingFoldConfig;
      for (const [id, geometry] of plan.splits) {
        const split = splitsOf(tree).find((each) => each.id === id);
        const entry = kept.get(id);
        if (split == null || split.layoutMode === "master" || entry == null) continue;
        const dimension: TilingDimension = split.axis === "horizontal" ? "width" : "height";
        const extentPx = extentOf(split, geometry.rect);
        const gutterPx = splitGutterPx(split, config);
        for (const [pane, side, other, first] of [[split.first, entry.a, entry.b, true], [split.second, entry.b, entry.a, false]] as const) {
          const pin = pane.kind === "leaf" && pane.collapsed !== true ? pinPx(pane, dimension) : null;
          if (pin == null || pin < 1) continue;
          const floor = Math.max(1, foldPaneFloorPx({ ...pane, sizing: undefined }, dimension, split, config, fold));
          counted += 1;
          if (side.need == null || Math.abs(side.need - Math.min(pin, floor)) > EPSILON) off.push(`split ${id}: pinned ${pin}, floor ${floor}, counted ${side.need}`);
          const drawnPx = first ? extentPx * geometry.ratio - gutterPx / 2 : extentPx - gutterPx - (extentPx * geometry.ratio - gutterPx / 2);
          if (extentPx - gutterPx - pin >= (other.need ?? 0) + EPSILON && (other.fixed == null || first)) {
            atPin += 1;
            if (Math.abs(drawnPx - pin) > 1e-6) off.push(`split ${id}: pinned ${pin} with room, drawn ${drawnPx}`);
          }
        }
      }
    }
    expect(counted).toBeGreaterThan(120);
    expect(atPin).toBeGreaterThan(30);
    expect(off).toEqual([]);
    // Shrink to a phone, then grow back: the repair writes no yielded length into a pin.
    const pinsOf = (node: TilingLayoutNode): string[] =>
      node.kind === "split" ? [...pinsOf(node.first), ...pinsOf(node.second), `${node.id}:${node.sizing?.widthPx}/${node.sizing?.heightPx}`] : node.kind === "leaf" ? [`${node.id}:${node.sizing?.widthPx}/${node.sizing?.heightPx}`] : [];
    let trees = 0;
    for (const tree of SEEDED.filter((each) => JSON.stringify(each).includes('"static"'))) {
      for (const config of [SITE, SITE_PHONE]) {
        const small = normalizeLayout(tree, { containerWidthPx: 360, containerHeightPx: 740, config });
        const grown = normalizeLayout(small, { containerWidthPx: 1440, containerHeightPx: 900, config });
        trees += 1;
        expect(pinsOf(grown)).toEqual(pinsOf(tree));
      }
    }
    expect(trees).toBeGreaterThan(40);
  });
});
