import { afterAll, describe, expect, it, jest } from "@jest/globals";
import {
  judgeSplitByCount,
  previewFoldFlip,
  previewFoldFlipFrom,
  resolveFoldPlan,
  resolveFoldPlanWith,
  type FoldJudge,
  type TilingFold,
  type TilingFoldPlan,
} from "../engine/fold-plan";
import { EMPTY_FOCUS_HISTORY, pushFocusHistory, type FocusHistory } from "../engine/focus-history";
import * as leafGeometry from "../engine/leaf-geometry";
import type { TilingRect } from "../engine/leaf-geometry";
import { foldStepMemoFor, foldStepRules, subtreeFoldSteps, subtreeNeedPx } from "../engine/split-fit";
import type { TilingFoldConfig, TilingLayoutConfig, TilingLayoutNode, TilingSplitNode } from "../engine/types";
import { foldPreviewsOf } from "../react/fold-lookup";
import { randomTree, seeded, tilesOf } from "./golden/cases";
import { judgeFitBased, judgeFocusSide, judgeLeastOnly, judgeOuterFirst, judgeToday } from "./helpers/fold-judges";
import {
  allOpenFits,
  clampedByResizeFloors,
  decisionsOf,
  findSplit,
  foldableSplits,
  geometryHealthy,
  guaranteed,
  hasPin,
  insideOf,
  insidePinnedSplit,
  leafIdsOf,
  optimum,
  planText,
  railsAgree,
  soundPlan,
  squeezedPanes,
} from "./helpers/fold-witness";

// The fold plan keeps open the most panes it can guarantee, whichever pane is focused: a split folds only when that
// shows more panes than keeping it, and on a tie it stays open. Every property runs against an independent witness
// (helpers/fold-witness.ts) that shares only the fold floor chain with the plan, and the other rules
// (helpers/fold-judges.ts) must each fail at least one of them.

const SITE: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8, fold: { minPanePx: 180, spineSizePx: 20 } };
const SITE_PHONE: TilingLayoutConfig = { gapPx: 2, minPaneSizePx: 180, handleSizePx: 2, fold: { minPanePx: { width: 240, height: 180 }, spineSizePx: 14 } };
const TESTS: TilingLayoutConfig = { gapPx: 8, handleSizePx: 6, minPaneSizePx: 96, fold: { minPanePx: { width: 220, height: 200 } } };
const CONFIGS: ReadonlyArray<TilingLayoutConfig> = [SITE, SITE_PHONE, TESTS];
const box = (width: number, height: number): TilingRect => ({ x: 0, y: 0, width, height });
const SIZES: ReadonlyArray<TilingRect> = [box(390, 844), box(360, 740), box(844, 390), box(740, 360), box(768, 1024), box(1440, 900)];

const L = (id: string, extra: object = {}): TilingLayoutNode => ({ kind: "leaf", id, tileId: id, ...extra }) as TilingLayoutNode;
const S = (id: string, axis: "horizontal" | "vertical", ratio: number, first: TilingLayoutNode, second: TilingLayoutNode, extra: object = {}): TilingLayoutNode =>
  ({ kind: "split", id, axis, ratio, first, second, ...extra }) as TilingLayoutNode;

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

const READ_CONFIG: TilingLayoutConfig = { gapPx: 10, handleSizePx: 0, minPaneSizePx: 10, fold: { minPanePx: 10, spineSizePx: 20 } };
const twoRowsSide = (a: string, b: string, c: string, id: string): TilingLayoutNode =>
  S(`${id}0`, "horizontal", 0.5, L(a, { minBBoxPx: { widthPx: 100 } }), S(`${id}1`, "horizontal", 0.5, L(b, { minBBoxPx: { widthPx: 100 } }), L(c, { minBBoxPx: { widthPx: 50 } })));
/** Two rows of three: at 350 px folding the root shows three panes where keeping it shows two. */
const TWO_ROWS: TilingLayoutNode = S("root", "horizontal", 0.5, twoRowsSide("a", "b", "c", "x"), twoRowsSide("d", "e", "f", "y"));

interface Case {
  readonly tree: TilingLayoutNode;
  readonly plain: boolean;
  readonly configs: ReadonlyArray<TilingLayoutConfig>;
  readonly sizes: ReadonlyArray<TilingRect>;
  readonly family: string;
}

/** 180 seeded trees (2 to 7 panes; every third with pins, body floors, master splits; half of those enriched) and the fired families. */
function population(): Case[] {
  const out: Case[] = [];
  for (let seed = 0; seed < 180; seed += 1) {
    const r = seeded(92_000 + seed);
    const rich = seed % 3 === 0;
    const tree = randomTree(r, tilesOf(2 + Math.floor(r() * 6)), rich);
    out.push({ tree: rich && seed % 2 === 0 ? enrich(r, tree) : tree, plain: !rich, configs: CONFIGS, sizes: SIZES, family: "seeded" });
  }
  const row3 = (ratio: number): TilingLayoutNode => S("r", "horizontal", ratio, L("A"), S("s", "horizontal", 0.5, L("B"), L("C")));
  // A row of three at three floors and two gutters, ratio 0.5: every pane fits once the boundary moves (LF1).
  out.push({ tree: row3(0.5), plain: true, configs: [SITE], sizes: [box(3 * 180 + 2 * 22, 800)], family: "all-fit" });
  // The outer split that moves its boundary for one floor and squeezes the folded inner split today (LF2).
  out.push({ tree: row3(0.2), plain: true, configs: [SITE], sizes: [box(2 * 180 + 22 + 60, 800), box(500, 800)], family: "outer-squeeze" });
  // The council's row of three at the two-pane width, both orientations (LF3, one objective).
  out.push({ tree: row3(0.5), plain: true, configs: [SITE], sizes: [box(2 * 180 + 22 + 50, 800)], family: "row-of-three" });
  out.push({ tree: S("r", "horizontal", 0.5, S("s", "horizontal", 0.5, L("A"), L("B")), L("C")), plain: true, configs: [SITE], sizes: [box(2 * 180 + 22 + 50, 800)], family: "row-of-three" });
  // Nested folds on one edge: rails joined (flip locality, rails).
  out.push({ tree: S("r", "horizontal", 0.5, L("A"), S("s", "horizontal", 0.5, L("B"), S("t", "horizontal", 0.5, L("C"), L("D")))), plain: true, configs: [SITE, SITE_PHONE], sizes: [box(390, 844), box(844, 390)], family: "one-rail" });
  // Read 1's two rows: count-based folds the root, fit-based keeps it (the mutant arm).
  out.push({ tree: TWO_ROWS, plain: false, configs: [READ_CONFIG], sizes: [box(330, 400), box(350, 400), box(400, 400), box(410, 400)], family: "two-rows" });
  return out;
}

const POPULATION: ReadonlyArray<Case> = population();

function historyOf(tree: TilingLayoutNode, seed: number): FocusHistory {
  const r = seeded(7_000 + seed);
  const ids = leafIdsOf(tree);
  let history: FocusHistory = EMPTY_FOCUS_HISTORY;
  for (let i = 0; i < 4; i += 1) history = pushFocusHistory(history, ids[Math.floor(r() * ids.length)]!);
  return history;
}

type Planner = (tree: TilingLayoutNode, area: TilingRect, config: TilingLayoutConfig, focus: string | null, recent: ReadonlyArray<string>) => TilingFoldPlan;

const withJudge = (judge: FoldJudge): Planner => (tree, area, config, focus, recent) => resolveFoldPlanWith(judge, tree, area, config, focus, recent);

/** A rule that reads the focus (the plan's own never does). */
const withFocusJudge = (judgeFor: (preferred: readonly string[]) => FoldJudge): Planner => (tree, area, config, focus, recent) =>
  resolveFoldPlanWith(judgeFor(focus == null ? recent : [focus, ...recent]), tree, area, config, focus, recent);

const flipOf = (planner: Planner, tree: TilingLayoutNode, area: TilingRect, config: TilingLayoutConfig, fold: TilingFold, history: FocusHistory): TilingFoldPlan | null => {
  if (fold.targetLeafId == null) return null;
  const recent = [...pushFocusHistory(history, fold.targetLeafId).entries].reverse();
  return planner(tree, area, config, fold.targetLeafId, recent);
};

/** Whether split `id` sits under no fold in `plan`: no rail reaches its box. */
const outermost = (plan: TilingFoldPlan, tree: TilingLayoutNode, id: string): boolean => {
  const leaves = leafIdsOf(findSplit(tree, id) as TilingSplitNode);
  return leaves.every((leaf) => (plan.leafFolds.get(leaf) ?? []).every((foldId) => insideOf(tree, id).has(foldId)));
};

/** Whether a split with a static pin sits inside `split` (the plan honours the pin; a pin yields only with i686). */
const holdsPinnedSplit = (split: TilingSplitNode): boolean =>
  foldableSplits(split).some((inner) => inner.id !== split.id && (inner.sizing?.width === "static" || inner.sizing?.height === "static"));

/** Whether a split across `split`'s axis sits inside it (the step list counts such a split as unfolded). */
const holdsSplitAcross = (split: TilingSplitNode): boolean => foldableSplits(split).some((inner) => inner.axis !== split.axis);

interface Tally {
  [key: string]: number;
}

/** What every property counts for one rule over the population. */
function measure(planner: Planner, cases: ReadonlyArray<Case>, options: { witness3: boolean; flips: boolean } = { witness3: true, flips: true }): Tally {
  const t: Tally = {};
  const add = (key: string, n = 1): void => {
    t[key] = (t[key] ?? 0) + n;
  };
  cases.forEach(({ tree, plain, configs, sizes }, index) => {
    const history = historyOf(tree, index);
    const focus = history.entries[history.entries.length - 1] ?? null;
    const recent = [...history.entries].reverse();
    const preferred = focus == null ? recent : [focus, ...recent];
    const ids = leafIdsOf(tree);
    for (const config of configs) {
      for (const area of sizes) {
        const plan = planner(tree, area, config, focus, recent);
        const today = resolveFoldPlanWith(judgeToday, tree, area, config, focus, recent);
        add("cases");
        // S1: sound at every size, fitting or not.
        if (!soundPlan(plan, area)) add(hasPin(tree) ? "unsound, a pin across drawn larger than its box" : "unsound, unexplained");
        // R1: the drawn rails are the rails the need counts.
        if (!railsAgree(tree, plan)) add("rails disagree");
        // D1: the drag gate (pane drag is off whenever anything folds).
        if (today.folds.length > 0 && plan.folds.length === 0) add("drag back");
        if (today.folds.length === 0 && plan.folds.length > 0) add("drag lost");
        // LF4: what folds never depends on focus; the drag gate asks with none.
        for (const other of [null, ...ids.slice(0, 2)]) {
          const h2 = other == null ? history : pushFocusHistory(history, other);
          const p2 = planner(tree, area, config, other, other == null ? [] : [...h2.entries].reverse());
          const a = decisionsOf(plan);
          const b = decisionsOf(p2);
          for (const [id, d] of a) {
            const e = b.get(id);
            if (e != null && (e === "kept") !== (d === "kept")) {
              add("LF4 focus decides a fold");
              break;
            }
          }
          if ((plan.folds.length > 0) !== (p2.folds.length > 0)) add("LF4 drag gate depends on focus");
        }
        // LF5: a flip changes the plan only inside the split it turns.
        if (options.flips) {
          for (const fold of plan.folds) {
            const turned = flipOf(planner, tree, area, config, fold, history);
            if (turned == null) continue;
            add("flips");
            const within = insideOf(tree, fold.splitId);
            const a = decisionsOf(plan);
            const b = decisionsOf(turned);
            let local = b.get(fold.splitId) === `fold/${fold.openSide === "first" ? "second" : "first"}`;
            for (const [id, d] of a) if (id !== fold.splitId && !within.has(id) && b.get(id) !== d) local = false;
            for (const [id, d] of b) if (id !== fold.splitId && !within.has(id) && a.get(id) !== d) local = false;
            for (const [id, rect] of plan.leaves) {
              if (within.has(id)) continue;
              const q = turned.leaves.get(id);
              if (q == null || Math.abs(q.x - rect.x) + Math.abs(q.y - rect.y) + Math.abs(q.width - rect.width) + Math.abs(q.height - rect.height) > 0.01) local = false;
            }
            if (!local) add("LF5 a flip changes something outside its split");
          }
        }
        // H1: a healthy layout is the plain geometry.
        if (geometryHealthy(tree, area, config) && (plan.folds.length > 0 || plan.fittedRatios.size > 0)) {
          add(JSON.stringify(tree).includes('"activeMemberId":"none"') ? "healthy moved, a group with no active member" : "healthy moved, unexplained");
        }
        const best = optimum(tree, area, config, preferred);
        if (Number.isNaN(best) || best < 0) continue;
        add("fitting");
        const squeezed = squeezedPanes(tree, plan, config);
        const clamped = clampedByResizeFloors(tree, plan);
        // LF2: no squeeze where the layout fits, but for named causes.
        if (squeezed.length > 0) {
          if (clamped) add("squeezed, the resize clamp");
          else if (squeezed.some((id) => insidePinnedSplit(tree, id))) add("squeezed, inside a pinned split");
          else add(plain ? "squeezed, plain, unexplained" : "squeezed, unexplained");
        }
        // LF1: nothing folds where every pane can be given its floor.
        if (allOpenFits(tree, area, config) && plan.folds.length > 0) add(clamped ? "LF1 folds where all fits, the resize clamp" : "LF1 folds where all fits, unexplained");
        // LF6: fewest folds, against the witness and against today.
        if (plan.leaves.size < best) {
          add("below the optimum");
          add("below the optimum, panes", best - plan.leaves.size);
        }
        if (plan.leaves.size < today.leaves.size) {
          const lost = Math.min(4, today.leaves.size - plan.leaves.size);
          add(`fewer than today by ${lost === 4 ? "4+" : lost}, today ${squeezedPanes(tree, today, config).length > 0 ? "squeezed" : "fine"}`);
        }
        if (plan.leaves.size > today.leaves.size) add("more than today");
        // LF3 and one objective, on splits no rail reaches, with up to 4 splits inside.
        if (options.witness3) {
          for (const fold of plan.folds) {
            const split = findSplit(tree, fold.splitId);
            if (fold.parentSplitId != null || split == null || foldableSplits(split).length > 5) continue;
            const kept = guaranteed(split, fold.rect.width, fold.rect.height, config, false);
            const folded = guaranteed(split, fold.rect.width, fold.rect.height, config, true);
            add("LF3 checked");
            if (kept >= 0 && kept >= folded) add(holdsSplitAcross(split) ? "LF3 fold without a gain, a split across inside" : "LF3 fold without a gain, unexplained");
          }
          for (const [id, geometry] of plan.splits) {
            const split = findSplit(tree, id);
            if (split == null || split.layoutMode === "master" || !outermost(plan, tree, id) || foldableSplits(split).length > 5) continue;
            const kept = guaranteed(split, geometry.rect.width, geometry.rect.height, config, false);
            const folded = guaranteed(split, geometry.rect.width, geometry.rect.height, config, true);
            add("one objective checked");
            // The step list counts a split across the axis as unfolded; where one inside folds, it counted too many.
            const acrossFolds = plan.folds.some((fold) => fold.axis !== split.axis && insideOf(tree, id).has(fold.splitId));
            if (folded > kept) {
              add(
                acrossFolds
                  ? "kept although folding gains, a split across inside folds"
                  : holdsPinnedSplit(split)
                    ? "kept although folding gains, a pinned split inside"
                    : "kept although folding gains, unexplained",
              );
            }
          }
        }
      }
    }
  });
  return t;
}

/** Growing the container: a sweep of widths at a fixed height, the real focus and every focus. */
function growth(planner: Planner, cases: ReadonlyArray<Case>): Tally {
  const t: Tally = {};
  const add = (key: string): void => {
    t[key] = (t[key] ?? 0) + 1;
  };
  cases.forEach(({ tree, plain }, index) => {
    const history = historyOf(tree, index);
    const focus = history.entries[history.entries.length - 1] ?? null;
    const recent = [...history.entries].reverse();
    const ids = leafIdsOf(tree);
    for (const config of [SITE, SITE_PHONE]) {
      let prev: Set<string> | null = null;
      let prevLeast = -1;
      for (let w = 280; w <= 1700; w += 40) {
        const area = box(w, 820);
        const open = new Set(planner(tree, area, config, focus, recent).leaves.keys());
        let least = Infinity;
        for (const id of ids) least = Math.min(least, planner(tree, area, config, id, [id]).leaves.size);
        if (prev != null) {
          add("steps");
          if ([...prev].some((id) => !open.has(id))) add("a pane closes");
          if (open.size < prev.size) add("the count drops");
          if (least < prevLeast) add(plain ? "the guaranteed count drops, plain" : "the guaranteed count drops, pins");
        }
        prev = open;
        prevLeast = least;
      }
    }
  });
  return t;
}

const PLAN: Planner = (tree, area, config, focus, recent) => resolveFoldPlan(tree, area, config, focus, recent);

/**
 * The recorded bounds, each exact: a bound with a named cause counts only cases of that cause and names the item that
 * removes it; when that item lands the count drops and the test goes red, so the bound is lowered, never left behind.
 */
const BOUNDS: ReadonlyArray<{ key: string; recorded: number; why: string }> = [
  { key: "unsound, a pin across drawn larger than its box", recorded: 11, why: "placement draws a pin across larger than its box; goes to 0 when hypr-tiling takes placement's floor rules (i686)" },
  { key: "squeezed, the resize clamp", recorded: 27, why: "resize floors re-clamp a moved boundary; goes to 0 with one floor per pane (i751)" },
  { key: "squeezed, inside a pinned split", recorded: 20, why: "a split pinned smaller than what it holds; goes when a pin yields before a fold (i686)" },
  { key: "LF1 folds where all fits, the resize clamp", recorded: 0, why: "goes to 0 with one floor per pane (i751); none in this population (8 in the full harness)" },
  { key: "LF3 fold without a gain, a split across inside", recorded: 1, why: "a split across the axis is counted as unfolded (stated limit)" },
  { key: "kept although folding gains, a split across inside folds", recorded: 14, why: "a split across the axis is counted as unfolded (stated limit)" },
  { key: "kept although folding gains, a pinned split inside", recorded: 13, why: "a split pinned smaller than what it holds is honoured; goes when a pin yields before a fold (i686)" },
  { key: "healthy moved, a group with no active member", recorded: 0, why: "a group with no active member keeps its floor (accepted, in the TSDoc of minPanePx); none in this population (4 in the full harness)" },
  { key: "below the optimum", recorded: 72, why: "split by split from the root, for the larger side of every fold (accepted)" },
  { key: "fewer than today by 1, today fine", recorded: 7, why: "the price of stable folds" },
  { key: "fewer than today by 2, today fine", recorded: 2, why: "the price of stable folds" },
  { key: "fewer than today by 3, today fine", recorded: 0, why: "the price of stable folds" },
  { key: "fewer than today by 4+, today fine", recorded: 0, why: "the price of stable folds" },
  { key: "drag back", recorded: 408, why: "drag is on where nothing folds (the gain)" },
  { key: "drag lost", recorded: 2, why: "the stricter test for staying open" },
];

const NEVER: ReadonlyArray<string> = [
  "unsound, unexplained",
  "rails disagree",
  "LF4 focus decides a fold",
  "LF4 drag gate depends on focus",
  "LF5 a flip changes something outside its split",
  "healthy moved, unexplained",
  "squeezed, plain, unexplained",
  "squeezed, unexplained",
  "LF1 folds where all fits, unexplained",
  "LF3 fold without a gain, unexplained",
  "kept although folding gains, unexplained",
];

const GROWTH_BOUNDS: ReadonlyArray<{ key: string; recorded: number; why: string }> = [
  { key: "a pane closes", recorded: 12, why: "the guarantee is for every focus; the real focus can show more (accepted)" },
  { key: "the count drops", recorded: 0, why: "accepted" },
  { key: "the guaranteed count drops, plain", recorded: 0, why: "growth keeps the guarantee in plain trees" },
  { key: "the guaranteed count drops, pins", recorded: 0, why: "recorded" },
];

describe("fold plan: the layout keeps open the most panes it can guarantee", () => {
  const tally: Tally = measure(PLAN, POPULATION);

  it("measures enough cases (the families fire)", () => {
    expect(tally.cases).toBeGreaterThan(3_000);
    expect(tally.fitting).toBeGreaterThan(3_000);
    expect(tally.flips).toBeGreaterThan(2_500);
    expect(tally["LF3 checked"]).toBeGreaterThan(1_500);
    expect(tally["one objective checked"]).toBeGreaterThan(4_000);
  });

  it("never: unexplained squeezes, focus-led folds, flips that reach outside, rails that disagree, unsound plans without pins", () => {
    for (const key of NEVER) expect([key, tally[key] ?? 0]).toEqual([key, 0]);
  });

  it("every bound is exact, asserts its cause case by case, and names what removes it (a bound expires)", () => {
    expect(BOUNDS.map(({ key, why }) => ({ key, why, count: tally[key] ?? 0 }))).toEqual(BOUNDS.map(({ key, why, recorded }) => ({ key, why, count: recorded })));
  });

  it("growing keeps the guarantee: plain trees never lose a guaranteed pane; closes and drops are recorded", () => {
    const t = growth(PLAN, POPULATION.filter((_, i) => i % 6 === 0));
    expect(GROWTH_BOUNDS.map(({ key, why }) => ({ key, why, count: t[key] ?? 0 }))).toEqual(GROWTH_BOUNDS.map(({ key, why, recorded }) => ({ key, why, count: recorded })));
  });

  it("the families: all-fit folds nothing; the outer split no longer squeezes; the row of three keeps two of three; two rows fold to three", () => {
    const allFit = resolveFoldPlan(S("r", "horizontal", 0.5, L("A"), S("s", "horizontal", 0.5, L("B"), L("C"))), box(3 * 180 + 2 * 22, 800), SITE, "A", []);
    expect(allFit.folds).toEqual([]);
    expect([...allFit.leaves.values()].every((r) => r.width >= 180 - 1e-6)).toBe(true);
    const row = resolveFoldPlan(S("r", "horizontal", 0.5, L("A"), S("s", "horizontal", 0.5, L("B"), L("C"))), box(2 * 180 + 22 + 50, 800), SITE, "A", []);
    expect(row.folds.map((f) => f.splitId)).toEqual(["s"]);
    expect([...row.leaves.keys()]).toEqual(["A", "B"]);
    const rows = resolveFoldPlan(TWO_ROWS, box(350, 400), READ_CONFIG, "a", []);
    expect(rows.folds.map((f) => f.splitId)).toEqual(["root"]);
    expect([...rows.leaves.keys()]).toEqual(["a", "b", "c"]);
    expect(resolveFoldPlanWith(judgeFitBased, TWO_ROWS, box(350, 400), READ_CONFIG, "a", []).leaves.size).toBe(2);
  });
});

describe("fold plan: a preview is the drawn plan with one split planned again", () => {
  it("previewFoldFlipFrom equals the whole plan once the fold has turned, every map in order", () => {
    let checked = 0;
    POPULATION.forEach(({ tree, configs, sizes }, index) => {
      const history = historyOf(tree, index);
      const focus = history.entries[history.entries.length - 1] ?? null;
      const recent = [...history.entries].reverse();
      for (const config of configs) {
        for (const area of sizes) {
          const plan = resolveFoldPlan(tree, area, config, focus, recent);
          for (const fold of plan.folds) {
            const full = previewFoldFlip(tree, area, config, fold, history);
            const fast = previewFoldFlipFrom(plan, tree, area, config, fold, history);
            if (full == null) {
              expect(fast).toBeNull();
              continue;
            }
            checked += 1;
            expect(fast == null ? null : planText(fast)).toBe(planText(full));
          }
        }
      }
    });
    expect(checked).toBeGreaterThan(1_500);
  });
});

describe("fold plan: the step list", () => {
  it("is a frontier, and its all-open step is the shared need with the fold rules", () => {
    let checked = 0;
    for (const { tree } of POPULATION) {
      for (const config of CONFIGS) {
        const rules = foldStepRules(config, config.fold as TilingFoldConfig);
        const memo = foldStepMemoFor(tree, config);
        for (const dimension of ["width", "height"] as const) {
          const steps = subtreeFoldSteps(tree, dimension, null, new Set(), rules, memo);
          for (let i = 1; i < steps.length; i += 1) {
            expect(steps[i]!.lengthPx).toBeGreaterThan(steps[i - 1]!.lengthPx);
            expect(steps[i]!.panes).toBeGreaterThan(steps[i - 1]!.panes);
          }
          if (hasPin(tree)) continue;
          checked += 1;
          expect(steps[steps.length - 1]!.lengthPx).toBeCloseTo(subtreeNeedPx(tree, dimension, null, rules), 6);
        }
      }
    }
    expect(checked).toBeGreaterThan(800);
  });
});

describe("fold plan: the other rules each fail a property", () => {
  const subset: ReadonlyArray<Case> = POPULATION.filter((c, i) => i % 3 === 0 || c.family !== "seeded");
  const own: Tally = measure(PLAN, subset);
  // A rule fails where it breaks a "never", has more of a bounded case than the plan's rule, or is further below the
  // optimum.
  const failures = (t: Tally): string[] => [
    ...NEVER.filter((key) => (t[key] ?? 0) > 0),
    ...BOUNDS.filter(({ key }) => key.startsWith("squeezed") || key.startsWith("LF")).filter(({ key }) => (t[key] ?? 0) > (own[key] ?? 0)).map(({ key }) => key),
    ...((t["below the optimum"] ?? 0) > (own["below the optimum"] ?? 0) ? ["below the optimum"] : []),
  ];
  const rules: ReadonlyArray<[string, Planner]> = [
    ["today", withJudge(judgeToday)],
    ["outer first", withJudge(judgeOuterFirst)],
    ["focus side", withFocusJudge(judgeFocusSide)],
    ["no all-open step", withJudge(judgeLeastOnly)],
    ["fit-based", withJudge(judgeFitBased)],
  ];
  it.each(rules)("%s", (_name, planner) => {
    expect(failures(measure(planner, subset)).length).toBeGreaterThan(0);
  });
  it("the plan's own rule passes the same check", () => {
    expect(failures(measure(withJudge(judgeSplitByCount), subset))).toEqual([]);
  });
});

describe("fold plan: cost, counted", () => {
  const spy = jest.spyOn(leafGeometry, "resolveLayoutGeometry");
  afterAll(() => spy.mockRestore());
  const chain = (n: number, alternate: boolean): TilingLayoutNode => {
    const build = (i: number): TilingLayoutNode =>
      i === n - 1 ? L(`c${i}`) : S(`k${i}`, alternate && i % 2 === 1 ? "vertical" : "horizontal", 0.5, L(`c${i}`), build(i + 1));
    return build(0);
  };
  const lines: string[] = [];
  afterAll(() => {
    // The render path's times, printed beside the previous rule's, never asserted.
    console.log(lines.join("\n"));
  });
  it.each([8, 12, 24])("a %i-pane row and chain, focus at the far end: step lists and geometry passes stay within their counts", (panes) => {
    for (const [kind, tree] of [["row", chain(panes, false)], ["chain", chain(panes, true)]] as const) {
      for (const [area, config] of [[box(390, 844), SITE_PHONE], [box(1440, 900), SITE]] as const) {
        const last = `c${panes - 1}`;
        spy.mockClear();
        const plan = resolveFoldPlan(tree, area, config, last, [last]);
        const planPasses = spy.mock.calls.length;
        for (const fold of plan.folds) {
          spy.mockClear();
          previewFoldFlipFrom(plan, tree, area, config, fold, EMPTY_FOCUS_HISTORY);
          // A preview plans one split again: at most one geometry pass per split inside it, and one for its box.
          expect(spy.mock.calls.length).toBeLessThanOrEqual(foldableSplits(findSplit(tree, fold.splitId) as TilingSplitNode).length + 1);
        }
        spy.mockClear();
        foldPreviewsOf(plan, tree, area, config, EMPTY_FOCUS_HISTORY);
        const memo = foldStepMemoFor(tree, config);
        const lists = [...memo.values()].reduce((sum, byKey) => sum + byKey.size, 0);
        expect(lists).toBeLessThanOrEqual(10 * panes);
        const time = (run: () => void): number => {
          run();
          const t0 = performance.now();
          for (let i = 0; i < 10; i += 1) run();
          return (performance.now() - t0) / 10;
        };
        const now = time(() => foldPreviewsOf(resolveFoldPlan(tree, area, config, last, [last]), tree, area, config, EMPTY_FOCUS_HISTORY));
        const before = time(() => {
          const old = resolveFoldPlanWith(judgeToday, tree, area, config, last, [last]);
          for (const fold of old.folds) if (fold.axis === "horizontal" && fold.targetLeafId != null) resolveFoldPlanWith(judgeToday, tree, area, config, fold.targetLeafId, [fold.targetLeafId, last]);
        });
        lines.push(`${panes} panes, ${kind}, ${area.width}x${area.height}: render path ${now.toFixed(2)} ms (before this change ${before.toFixed(2)} ms); plan ${planPasses} geometry passes, ${plan.folds.length} folds, ${lists} step lists`);
      }
    }
  });
});
