import { describe, expect, it } from "@jest/globals";
import { judgeSplitByCount, resolveFoldPlan, resolveFoldPlanWith, type FoldJudgeInput, type TilingFoldPlan } from "../engine/fold-plan";
import type { TilingRect } from "../engine/leaf-geometry";
import { pinPx, resolveAlongAxisFloor } from "../engine/pane-sizing";
import { foldStepRules, subtreeFoldSteps, type FoldRailEdge, type FoldStep, type FoldStepMemo } from "../engine/split-fit";
import type { TilingDimension, TilingFoldConfig, TilingLayoutConfig, TilingLayoutNode, TilingSplitNode } from "../engine/types";
import { randomTree, seeded, tilesOf } from "./golden/cases";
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

const L = (id: string, extra: object = {}): TilingLayoutNode => ({ kind: "leaf", id, tileId: id, ...extra }) as TilingLayoutNode;
const S = (id: string, axis: "horizontal" | "vertical", ratio: number, first: TilingLayoutNode, second: TilingLayoutNode, extra: object = {}): TilingLayoutNode =>
  ({ kind: "split", id, axis, ratio, first, second, ...extra }) as TilingLayoutNode;
const box = (width: number, height: number): TilingRect => ({ x: 0, y: 0, width, height });
const foldedIds = (plan: TilingFoldPlan): string[] => plan.folds.map((fold) => fold.splitId).sort();
const EPSILON = 1e-6;

const SITE: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8, fold: { minPanePx: 180, spineSizePx: 20 } };
const SITE_PHONE: TilingLayoutConfig = { gapPx: 2, minPaneSizePx: 180, handleSizePx: 2, fold: { minPanePx: { width: 240, height: 180 }, spineSizePx: 14 } };
const TESTS: TilingLayoutConfig = { gapPx: 8, handleSizePx: 6, minPaneSizePx: 96, fold: { minPanePx: { width: 220, height: 200 } } };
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

/** Shapes the generator never makes: a pinned split, a group with no active member, a split floor of 0. */
function enrich(r: () => number, node: TilingLayoutNode): TilingLayoutNode {
  if (node.kind === "group") return r() < 0.3 ? { ...node, activeMemberId: "none" } : node;
  if (node.kind !== "split") return node;
  let out: TilingLayoutNode = { ...node, first: enrich(r, node.first), second: enrich(r, node.second) };
  const roll = r();
  if (roll < 0.08) out = { ...out, sizing: node.axis === "horizontal" ? { height: "static", heightPx: Math.round(120 + r() * 300) } : { width: "static", widthPx: Math.round(150 + r() * 400) } } as TilingLayoutNode;
  else if (roll < 0.16) out = { ...out, sizing: node.axis === "horizontal" ? { width: "static", widthPx: Math.round(200 + r() * 400) } : { height: "static", heightPx: Math.round(200 + r() * 300) } } as TilingLayoutNode;
  else if (roll < 0.22) out = { ...out, minPaneSizePx: 0 } as TilingLayoutNode;
  return out;
}

/** The fold suite's seeded trees: every third rich (pins, body floors, master splits), half of those enriched. */
function seededTrees(count: number): TilingLayoutNode[] {
  const out: TilingLayoutNode[] = [];
  for (let seed = 0; seed < count; seed += 1) {
    const r = seeded(92_000 + seed);
    const rich = seed % 3 === 0;
    const tree = randomTree(r, tilesOf(2 + Math.floor(r() * 6)), rich);
    out.push(rich && seed % 2 === 0 ? enrich(r, tree) : tree);
  }
  return out;
}

const SIZES: ReadonlyArray<TilingRect> = [box(390, 844), box(360, 740), box(844, 390), box(740, 360), box(768, 1024), box(1440, 900)];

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
function countedSteps(split: TilingSplitNode, rails: ReadonlySet<FoldRailEdge>, input: FoldJudgeInput): string {
  const memo: FoldStepMemo = new Map();
  const dimension: TilingDimension = split.axis === "horizontal" ? "width" : "height";
  const [firstEdge, secondEdge]: [FoldRailEdge, FoldRailEdge] = split.axis === "horizontal" ? ["left", "right"] : ["top", "bottom"];
  const onEdge = (edge: FoldRailEdge): ReadonlySet<FoldRailEdge> => (rails.has(edge) ? new Set([edge]) : new Set());
  return JSON.stringify([
    subtreeFoldSteps(split.first, dimension, split, onEdge(firstEdge), input.rules, memo),
    subtreeFoldSteps(split.second, dimension, split, onEdge(secondEdge), input.rules, memo),
    subtreeFoldSteps(split, dimension, null, rails, input.rules, memo, "folded"),
  ]);
}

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
    for (const [index, tree] of seededTrees(180).entries()) {
      const focus = leafIdsOf(tree)[0] ?? null;
      for (const config of [SITE, SITE_PHONE, TESTS]) {
        for (const area of SIZES) {
          const judge = (input: FoldJudgeInput): ReturnType<typeof judgeSplitByCount> => {
            if (input.rails.size > 0) {
              const across: TilingDimension = input.split.axis === "horizontal" ? "height" : "width";
              const crossPx = across === "height" ? input.rect.height : input.rect.width;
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
