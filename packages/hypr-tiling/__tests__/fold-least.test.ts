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
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { EMPTY_FOCUS_HISTORY, FOCUS_HISTORY_DEFAULT_LIMIT, pushFocusHistory, type FocusHistory } from "../engine/focus-history";
import * as leafGeometry from "../engine/leaf-geometry";
import { pinPx } from "../engine/pane-sizing";
import type { TilingRect } from "../engine/leaf-geometry";
import { foldStepMemoFor, foldStepRules, subtreeFoldSteps, subtreeNeedPx } from "../engine/split-fit";
import type { TilingFoldConfig, TilingLayoutConfig, TilingLayoutNode, TilingSplitNode } from "../engine/types";
import { foldPreviewsOf } from "../react/fold-lookup";
import { FULL_PIN, JUDGED_AS_BEFORE, TIE_AT_STORED_RATIO, TWO_FLOORS, atDrawnBox, fromFoldingOff, type Planner } from "./helpers/fold-causes";
import { judgeFitBased, judgeFocusSide, judgeLeastOnly, judgeOuterFirst, judgeToday } from "./helpers/fold-judges";
import {
  CONFIGS,
  PHONE_SIZES,
  SITE,
  SITE_PHONE,
  TWO_ROWS,
  TWO_ROWS_CONFIG,
  box,
  caseKey,
  historyOf,
  L,
  population,
  S,
  type Case,
} from "./helpers/fold-population";
import {
  allOpenFits,
  decisionsOf,
  findSplit,
  foldableSplits,
  geometryHealthy,
  guaranteed,
  hasPin,
  insideOf,
  leafIdsOf,
  movedFromGeometry,
  optimum,
  planText,
  railsAgree,
  soundPlan,
  squeezedPanes,
} from "./helpers/fold-witness";

// The fold plan keeps open the most panes it can guarantee, whichever pane is focused: a split folds only when that
// shows more panes than keeping it, and on a tie it stays open. Every property runs against an independent witness
// (helpers/fold-witness.ts: an exhaustive search over fold sets, which shares the fold floor chain and the gutter with
// the plan but not its need), and the other rules (helpers/fold-judges.ts) must each fail at least one of them.
//
// The properties, as the tally names them:
// - sound: every open pane and spine inside the box, none overlapping;
// - rails: a spine joins a rail in the drawing exactly where the need counts it free;
// - drag gate: pane drag is off whenever anything folds, so a fold where all fits costs the drag;
// - focus: what folds never depends on focus, and the drag gate asks with none;
// - flip: a flip changes the plan only inside the split it turns;
// - healthy: a layout already drawn with every pane on its floor is the plain geometry;
// - squeeze: no open pane under its fold floor where the layout fits;
// - all fits: nothing folds where every pane can be given its floor;
// - fewest folds: panes below the witness's optimum, and fewer panes than the previous rule;
// - fold gain: a fold guarantees strictly more panes than keeping the split; one objective: a kept split guarantees at
//   least as many as folding it.

const POPULATION: ReadonlyArray<Case> = population();

/**
 * The plans the version before this change drew over the same population, case by case: its open panes, whether it
 * drew a pane under its floor (measured with this change's floors) and whether it folded anything. Recorded once from
 * that version's engine; the price of this change is counted against it.
 */
const BEFORE = JSON.parse(readFileSync(join(__dirname, "golden", "fold-before.json"), "utf8")) as {
  readonly version: string;
  readonly plans: Readonly<Record<string, readonly [number, number, number]>>;
};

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

/** Whether a split across `split`'s axis sits inside it (the step list counts such a split as unfolded). */
const holdsSplitAcross = (split: TilingSplitNode): boolean => foldableSplits(split).some((inner) => inner.axis !== split.axis);

/** `node`'s pin across `split`'s axis, if any. */
const pinAcrossPx = (node: TilingLayoutNode, split: TilingSplitNode): number | null => pinPx(node, split.axis === "horizontal" ? "height" : "width");

interface Tally {
  [key: string]: number;
}

interface MeasureOptions {
  readonly witness3: boolean;
  readonly flips: boolean;
  /** Whether to find each bounded case's cause by turning it back (meaningful for the plan's own rule only). */
  readonly causes: boolean;
  /** Each price case's key, filled when given. */
  readonly priceKeys?: Set<string>;
  /** Each lost drag's key, filled when given. */
  readonly dragLostKeys?: Set<string>;
}

/** What every property counts for one rule over the population. */
function measure(planner: Planner, cases: ReadonlyArray<Case>, options: MeasureOptions = { witness3: true, flips: true, causes: false }): Tally {
  const t: Tally = {};
  const add = (key: string, n = 1): void => {
    t[key] = (t[key] ?? 0) + n;
  };
  cases.forEach(({ index, tree, plain, configs, sizes }) => {
    const history = historyOf(tree, index);
    const focus = history.entries[history.entries.length - 1] ?? null;
    const recent = [...history.entries].reverse();
    const preferred = focus == null ? recent : [focus, ...recent];
    const ids = leafIdsOf(tree);
    configs.forEach((config, configIndex) => {
      sizes.forEach((area, sizeIndex) => {
        const plan = planner(tree, area, config, focus, recent);
        const key = caseKey(index, configIndex, sizeIndex);
        const phone = PHONE_SIZES.includes(area);
        // A bounded case at a phone size is counted twice: in its key and in the key's phone count.
        const addSized = (bound: string): void => {
          add(bound);
          if (phone) add(`${bound}, phone sizes`);
        };
        const turnedBack = (cause: Planner): TilingFoldPlan => cause(tree, area, config, focus, recent);
        add("cases");
        // The price: fewer open panes than the version before this change, where it drew every pane on its floor.
        const before = BEFORE.plans[key];
        if (before == null) throw new Error(`no recorded plan before this change for case ${key}`);
        const [beforeOpen, beforeSqueezed, beforeFolded] = before;
        const price = plan.leaves.size < beforeOpen && beforeSqueezed === 0;
        if (price) {
          options.priceKeys?.add(key);
          addSized(`price: ${options.causes ? priceCause(plan, beforeOpen, tree, turnedBack) : "not classified"}`);
        }
        // Drag gate: pane drag is off whenever anything folds.
        if (beforeFolded === 1 && plan.folds.length === 0) add("drag back");
        if (beforeFolded === 0 && plan.folds.length > 0) {
          options.dragLostKeys?.add(key);
          addSized(beforeSqueezed === 1 ? "drag lost, a squeeze removed" : price ? "drag lost, counted in the price" : "drag lost, unexplained");
        }
        // Sound: at every size, fitting or not.
        if (!soundPlan(plan, area)) add(hasPin(tree) ? "unsound, a pin across drawn larger than its box" : "unsound, unexplained");
        // Rails: the drawn rails are the rails the need counts.
        if (!railsAgree(tree, plan)) add("rails disagree");
        // Focus: what folds never depends on focus; the drag gate asks with none.
        for (const other of [null, ...ids.slice(0, 2)]) {
          const h2 = other == null ? history : pushFocusHistory(history, other);
          const p2 = planner(tree, area, config, other, other == null ? [] : [...h2.entries].reverse());
          const a = decisionsOf(plan);
          const b = decisionsOf(p2);
          for (const [id, d] of a) {
            const e = b.get(id);
            if (e != null && (e === "kept") !== (d === "kept")) {
              add("focus decides a fold");
              break;
            }
          }
          if ((plan.folds.length > 0) !== (p2.folds.length > 0)) add("the drag gate depends on focus");
        }
        // Flip: a flip changes the plan only inside the split it turns.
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
            if (!local) add("a flip changes something outside its split");
          }
        }
        // Healthy: a layout already drawn with every pane on its floor is the plain geometry.
        if (geometryHealthy(tree, area, config) && (plan.folds.length > 0 || movedFromGeometry(tree, area, config, plan))) {
          add(JSON.stringify(tree).includes('"activeMemberId":"none"') ? "healthy moved, a group with no active member" : "healthy moved, unexplained");
        }
        const best = optimum(tree, area, config, preferred);
        if (Number.isNaN(best) || best < 0) return;
        add("fitting");
        const squeezed = squeezedPanes(tree, plan, config);
        // Squeeze: none where the layout fits.
        if (squeezed.length > 0) add(plain ? "squeezed, plain, unexplained" : "squeezed, unexplained");
        // All fits: nothing folds where every pane can be given its floor.
        if (allOpenFits(tree, area, config) && plan.folds.length > 0) add("folds where all fits, unexplained");
        // Fewest folds: against the witness's optimum and against the previous rule.
        if (plan.leaves.size < best) {
          add("below the optimum");
          add("below the optimum, panes", best - plan.leaves.size);
        }
        // Fold gain and one objective, on splits no rail reaches, with up to 4 splits inside.
        if (options.witness3) {
          for (const fold of plan.folds) {
            const split = findSplit(tree, fold.splitId);
            if (fold.parentSplitId != null || split == null || foldableSplits(split).length > 5) continue;
            const kept = guaranteed(split, fold.rect.width, fold.rect.height, config, false);
            const folded = guaranteed(split, fold.rect.width, fold.rect.height, config, true);
            add("fold gain checked");
            if (kept >= 0 && kept >= folded) {
              // The price's third form: judged at the length its parent counted, the split folds where keeping it at
              // its box keeps as many panes; judged at the box, it stays open.
              if (holdsSplitAcross(split)) add("fold without a gain, a split across inside");
              else if (options.causes && !turnedBack(AT_DRAWN_BOX).folds.some((each) => each.splitId === fold.splitId)) addSized("fold without a gain, judged at the counted length");
              else add("fold without a gain, unexplained");
            }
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
              if (acrossFolds) add("kept although folding gains, a split across inside folds");
              else if (options.causes && turnedBack(AT_DRAWN_BOX).folds.some((each) => each.splitId === id)) {
                // Judged at the length its parent counted, the split stays open where its box would fold it.
                addSized("kept although folding gains, judged at the counted length");
              } else add("kept although folding gains, unexplained");
            }
          }
        }
      });
    });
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

const AT_DRAWN_BOX: Planner = atDrawnBox();

/**
 * The price's causes, each with the plan that turns it back the way the version before this change made it, in the
 * order they are tried: a price case belongs to the first whose plan keeps at least the panes that version kept.
 */
const PRICE_CAUSES: ReadonlyArray<readonly [string, Planner]> = [
  ["one floor", TWO_FLOORS],
  ["a pin gives way", FULL_PIN],
  ["the tie at the middle", TIE_AT_STORED_RATIO],
  ["judged at the counted length", AT_DRAWN_BOX],
  ["drawn from the stored ratio", fromFoldingOff(PLAN)],
  ["drawn from the stored ratio, judged at the counted length", fromFoldingOff(JUDGED_AS_BEFORE)],
];

/** A price case's cause: the first in {@link PRICE_CAUSES} that removes it, with the split-across limit named apart. */
function priceCause(plan: TilingFoldPlan, beforeOpen: number, tree: TilingLayoutNode, turnedBack: (cause: Planner) => TilingFoldPlan): string {
  for (const [name, cause] of PRICE_CAUSES) {
    const back = turnedBack(cause);
    if (back.leaves.size < beforeOpen) continue;
    if (cause !== AT_DRAWN_BOX) return name;
    // Judged at the box, a fold goes; where the split it was holds a split across, the step list's limit is why.
    const gone = plan.folds.filter((fold) => !back.folds.some((each) => each.splitId === fold.splitId));
    const across = gone.some((fold) => holdsSplitAcross(findSplit(tree, fold.splitId) as TilingSplitNode));
    return across ? `${name}, a split across inside` : name;
  }
  return "unexplained";
}

/**
 * The recorded bounds, each exact: a bound with a named cause counts only cases of that cause and says what removes
 * it; when that lands the count drops and the test goes red, so the bound is lowered, never left behind. `phones` is
 * the part of `recorded` at the phone sizes.
 */
const BOUNDS: ReadonlyArray<{ key: string; recorded: number; phones?: number; why: string }> = [
  { key: "below the optimum", recorded: 94, why: "split by split from the root, for the larger side of every fold (accepted)" },
  // The price of "a divider never folds anything", against the version before this change, where it drew every pane
  // on its floor: each case belongs to the first cause whose turning back removes it (PRICE_CAUSES).
  { key: "price: the tie at the middle", recorded: 5, phones: 2, why: "two kept pairs guarantee the same panes; the pair nearest the middle is kept, and no divider chooses the pair (no expiry)" },
  { key: "price: one floor", recorded: 0, phones: 0, why: "a pane is never counted under the floor it can be drawn at: where the version before drew one under it, a split folds (the fix)" },
  { key: "price: a pin gives way", recorded: 0, phones: 0, why: "a pin gives way down to its pane's floor and no further (the fix)" },
  { key: "price: drawn from the stored ratio", recorded: 0, phones: 0, why: "a kept split starts from its stored ratio, not from where folding off draws it: the start is the user's" },
  { key: "drag back", recorded: 17, why: "drag is on where the version before folded and this plan keeps every pane open (the gain)" },
  { key: "drag lost, a squeeze removed", recorded: 6, phones: 2, why: "the version before kept drag on by drawing a pane under its floor; this plan folds instead (the fix)" },
  { key: "drag lost, counted in the price", recorded: 0, phones: 0, why: "the same cases as the price, asserted case by case" },
];

const NEVER: ReadonlyArray<string> = [
  "unsound, unexplained",
  "unsound, a pin across drawn larger than its box",
  "rails disagree",
  "focus decides a fold",
  "the drag gate depends on focus",
  "a flip changes something outside its split",
  "healthy moved, unexplained",
  "squeezed, plain, unexplained",
  "squeezed, unexplained",
  "folds where all fits, unexplained",
  "fold without a gain, unexplained",
  "kept although folding gains, unexplained",
  "price: unexplained",
  "drag lost, unexplained",
  // Every case of this key held a split pinned shorter than its need. Such a split is now drawn at that need, and the
  // step list counts it at its least step, as drawn, so none is left.
  "kept although folding gains, a split across inside folds",
  // A kept split's sides are counted one after the other, each at what the other's chosen forms leave, so no side is
  // judged short of room its neighbour does not use: none is left.
  "price: judged at the counted length",
  "price: drawn from the stored ratio, judged at the counted length",
  "fold without a gain, judged at the counted length",
  "kept although folding gains, judged at the counted length",
  // A split across the axis is counted in the form its own judge gives it at the length it is counted at across, so
  // no fold claims panes a stacked side cannot show: none is left.
  "fold without a gain, a split across inside",
  "price: judged at the counted length, a split across inside",
  // None in this population; a resize floor larger than the fold floor can cause either (one floor per pane removes
  // that), and a group with no active member keeps its floor (in the TSDoc of `minPanePx`).
  "folds where all fits, the resize clamp",
  "healthy moved, a group with no active member",
];

const GROWTH_BOUNDS: ReadonlyArray<{ key: string; recorded: number; why: string }> = [
  { key: "a pane closes", recorded: 15, why: "the guarantee is for every focus; the real focus can show more (accepted)" },
  { key: "the count drops", recorded: 0, why: "accepted" },
  { key: "the guaranteed count drops, plain", recorded: 0, why: "growth keeps the guarantee in plain trees" },
  { key: "the guaranteed count drops, pins", recorded: 0, why: "recorded" },
];

describe("fold plan: the layout keeps open the most panes it can guarantee", () => {
  const priceKeys = new Set<string>();
  const dragLostKeys = new Set<string>();
  const tally: Tally = measure(PLAN, POPULATION, { witness3: true, flips: true, causes: true, priceKeys, dragLostKeys });

  it("measures enough cases (the families fire)", () => {
    expect(tally.cases).toBeGreaterThan(3_000);
    expect(tally.fitting).toBeGreaterThan(3_000);
    expect(tally.flips).toBeGreaterThan(2_500);
    expect(tally["fold gain checked"]).toBeGreaterThan(1_500);
    expect(tally["one objective checked"]).toBeGreaterThan(4_000);
  });

  it("never: unexplained squeezes, focus-led folds, flips that reach outside, rails that disagree, unsound plans without pins", () => {
    expect(NEVER.map((key) => [key, tally[key] ?? 0])).toEqual(NEVER.map((key) => [key, 0]));
  });

  it("every bound is exact, asserts its cause case by case, and names what removes it (a bound expires)", () => {
    const counted = (key: string, phones: boolean): number | undefined => (phones ? tally[`${key}, phone sizes`] ?? 0 : undefined);
    expect(BOUNDS.map(({ key, why, phones }) => ({ key, why, count: tally[key] ?? 0, phones: counted(key, phones != null) }))).toEqual(
      BOUNDS.map(({ key, why, recorded, phones }) => ({ key, why, count: recorded, phones })),
    );
  });

  it("a drag lost against the version before is a squeeze removed or a case of the price, case by case", () => {
    expect(BEFORE.version).toMatch(/^\d+\.\d+\.\d+$/);
    const squeezedBefore = (key: string): boolean => BEFORE.plans[key]?.[1] === 1;
    expect([...dragLostKeys].filter((key) => !squeezedBefore(key) && !priceKeys.has(key))).toEqual([]);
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
    const rows = resolveFoldPlan(TWO_ROWS, box(350, 400), TWO_ROWS_CONFIG, "a", []);
    expect(rows.folds.map((f) => f.splitId)).toEqual(["root"]);
    expect([...rows.leaves.keys()]).toEqual(["a", "b", "c"]);
    expect(resolveFoldPlanWith(judgeFitBased, TWO_ROWS, box(350, 400), TWO_ROWS_CONFIG, "a", []).leaves.size).toBe(2);
  });
});

describe("fold plan: a preview is the drawn plan with one split planned again", () => {
  // Every map compared in order, except the set of folded leaves, which is compared sorted (`planText`).
  it("where the drawn plan's focus is the latest focus of the history, previewFoldFlipFrom equals the whole plan once the fold has turned", () => {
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

  it("elsewhere (a focus the history doesn't end with, or a full history) it equals the whole plan inside the turned split and the drawn plan outside it", () => {
    // Two rows of two side by side, stacked: the other row's fold is outside the turned split.
    const row = (a: string, b: string, id: string): TilingLayoutNode => S(id, "horizontal", 0.5, L(a), L(b));
    const tree = S("v", "vertical", 0.5, row("A", "B", "top"), row("C", "D", "bottom"));
    const area = box(390, 844);
    const outside = (plan: TilingFoldPlan): string => JSON.stringify(plan.folds.filter((f) => f.splitId !== "top").map((f) => [f.splitId, f.openSide]));
    const inside = (plan: TilingFoldPlan): string => JSON.stringify([...plan.leaves].filter(([id]) => id === "A" || id === "B"));
    // The drawn plan shows D, but the history ends with C (as when the renderer draws a stale focus's replacement).
    const history: FocusHistory = pushFocusHistory(pushFocusHistory(EMPTY_FOCUS_HISTORY, "D"), "C");
    const drawn = resolveFoldPlan(tree, area, SITE_PHONE, "D", ["D", "C"]);
    const top = drawn.folds.find((f) => f.splitId === "top") as TilingFold;
    const fast = previewFoldFlipFrom(drawn, tree, area, SITE_PHONE, top, history) as TilingFoldPlan;
    const full = previewFoldFlip(tree, area, SITE_PHONE, top, history) as TilingFoldPlan;
    expect(inside(fast)).toBe(inside(full));
    expect(outside(fast)).toBe(outside(drawn));
    // A full history whose oldest entry is the drawn focus D: the flip's push drops D, so the whole plan opens the
    // other row's first side while the preview keeps D, as drawn.
    let crowded: FocusHistory = pushFocusHistory(EMPTY_FOCUS_HISTORY, "D");
    for (let i = 0; crowded.entries.length < FOCUS_HISTORY_DEFAULT_LIMIT; i += 1) crowded = pushFocusHistory(crowded, `x${i}`);
    expect(crowded.entries[0]).toBe("D");
    const replanned = previewFoldFlip(tree, area, SITE_PHONE, top, crowded) as TilingFoldPlan;
    expect(outside(replanned)).not.toBe(outside(drawn));
    const fastFull = previewFoldFlipFrom(drawn, tree, area, SITE_PHONE, top, crowded) as TilingFoldPlan;
    expect(inside(fastFull)).toBe(inside(replanned));
    expect(outside(fastFull)).toBe(outside(drawn));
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
  const own: Tally = measure(PLAN, subset, { witness3: true, flips: true, causes: true });
  // A rule fails where it breaks a "never", has more of a bounded case than the plan's rule, or is further below the
  // optimum.
  const failures = (t: Tally): string[] => [
    ...NEVER.filter((key) => (t[key] ?? 0) > 0),
    ...BOUNDS.filter(({ key }) => key.startsWith("squeezed") || key.startsWith("fold without") || key.startsWith("kept although"))
      .filter(({ key }) => (t[key] ?? 0) > (own[key] ?? 0))
      .map(({ key }) => key),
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
    expect(failures(measure(withJudge(judgeSplitByCount), subset, { witness3: true, flips: true, causes: true }))).toEqual([]);
  });
});

describe("fold plan: a kept split's sides are counted again", () => {
  // The judge keeps a pair of steps; the plan then counts the first side at what the second needs to keep its step's
  // panes leaves, and the second at what the first's chosen forms leave. Neither side may show fewer panes than the
  // step the judge kept for it, whatever the other took. Read from the judge's own inputs (a spy) and the drawn plan.
  // A side whose split across holds a split back along the axis is left out: inside that split's own judgement such a
  // split is counted kept (depth one), so the plan can show fewer than the step with or without the second pass.
  it("the second pass never loses: each side of every drawn kept split shows at least the panes of the step kept for it", () => {
    let sides = 0;
    let gained = 0;
    let across = 0;
    const lost: string[] = [];
    POPULATION.forEach(({ tree }, index) => {
      const history = historyOf(tree, index);
      const focus = history.entries[history.entries.length - 1] ?? null;
      const recent = [...history.entries].reverse();
      CONFIGS.forEach((config, ci) => {
        PHONE_SIZES.forEach((area, si) => {
          const judged = new Map<string, { input: Parameters<FoldJudge>[0]; pair: { firstPx: number; secondPx: number } }>();
          const spy: FoldJudge = (input) => {
            const out = judgeSplitByCount(input);
            if (out !== "fold") judged.set(input.split.id, { input, pair: out });
            return out;
          };
          const plan = resolveFoldPlanWith(spy, tree, area, config, focus, recent);
          for (const [id, { input, pair }] of judged) {
            if (!plan.splits.has(id)) continue;
            const split = input.split;
            const dimension = split.axis === "horizontal" ? "width" : "height";
            const edges = split.axis === "horizontal" ? (["left", "right"] as const) : (["top", "bottom"] as const);
            (["first", "second"] as const).forEach((side, i) => {
              const deeper = foldableSplits(split[side]).some(
                (inner) => inner.axis !== split.axis && foldableSplits(inner).some((back) => back.axis === split.axis),
              );
              if (deeper) {
                across += 1;
                return;
              }
              const rails = new Set(input.rails.has(edges[i]) ? [edges[i]] : []);
              const acrossPx = split.axis === "horizontal" ? input.rect.height : input.rect.width;
              const pin = pinAcrossPx(split[side], split);
              const sideAcrossPx = pin == null ? acrossPx : Math.min(pin, acrossPx);
              const steps = subtreeFoldSteps(split[side], dimension, split, rails, input.rules, input.memo, "any", Math.max(0, input.crossMaxPx), sideAcrossPx);
              const keptPx = side === "first" ? pair.firstPx : pair.secondPx;
              const kept = Math.max(0, ...steps.filter((step) => step.lengthPx <= keptPx + 1e-6).map((step) => step.panes));
              const open = leafIdsOf(split[side]).filter((leaf) => plan.leaves.has(leaf)).length;
              sides += 1;
              if (open > kept) gained += 1;
              if (open < kept) lost.push(`${caseKey(index, ci, si)} ${id}.${side}: ${open} open, the step kept ${kept}`);
            });
          }
        });
      });
    });
    expect(lost.slice(0, 5)).toEqual([]);
    expect(sides).toBeGreaterThan(1000);
    expect(gained).toBeGreaterThan(0);
    expect(across).toBeGreaterThan(0);
  });

  // The first side is served first and may grow past the step the judge kept for it; the second is then counted at
  // what is really left, not at the judge's share. Two stacked groups of four panes in a column: at each of these
  // heights the first group takes more than its share, and the second, counted at the share, would be squeezed.
  it("the second side is counted at what the first actually took: two stacked groups of four squeeze nothing", () => {
    const group = (p: string): TilingLayoutNode =>
      S(`${p}0`, "vertical", 0.366, S(`${p}1`, "vertical", 0.626, L(`${p}A`), L(`${p}B`)), S(`${p}2`, "vertical", 0.765, L(`${p}C`), L(`${p}D`)));
    const tree = S("r", "vertical", 0.5, group("a"), group("b"));
    const cases: ReadonlyArray<readonly [TilingLayoutConfig, number]> = [
      [CONFIGS[0]!, 900],
      [CONFIGS[1]!, 780],
      [CONFIGS[2]!, 960],
    ];
    for (const [config, height] of cases) {
      const plan = resolveFoldPlan(tree, box(360, height), config, null, []);
      expect(plan.splits.has("r")).toBe(true);
      expect(leafIdsOf(tree).filter((leaf) => plan.leaves.has(leaf))).toHaveLength(4);
      expect(squeezedPanes(tree, plan, config)).toEqual([]);
    }
  });
});

describe("fold plan: a split across is counted in the form its own judge gives it", () => {
  // A split's step list counts each split across its axis in the form that split's own judge gives it at the length it
  // is counted at across. At every drawn split the plan judges, read along the axis across it (the step list its
  // parent's judge counted it in) at the lengths the plan counted for it: kept, it shows at most the panes its step
  // counts; over two panes, kept or folded, exactly that. Depth one: a split whose sides hold a split back along the
  // read axis is counted, not asserted (its own steps count such a split kept). Read from the judge's own inputs (a spy).
  const turned = (node: TilingLayoutNode): TilingLayoutNode =>
    node.kind === "split" ? { ...node, axis: node.axis === "horizontal" ? "vertical" : "horizontal", first: turned(node.first), second: turned(node.second) } : node;
  /** The nearest split along `dimension` holding `split`: the boundary its parent's step list measures it at. */
  const nearestAlong = (tree: TilingLayoutNode, split: TilingSplitNode, dimension: "width" | "height"): TilingSplitNode | null => {
    const axis = dimension === "width" ? "horizontal" : "vertical";
    const walk = (node: TilingLayoutNode, near: TilingSplitNode | null): { near: TilingSplitNode | null } | undefined => {
      if (node.kind !== "split") return undefined;
      if (node.id === split.id) return { near };
      const next = node.axis === axis ? node : near;
      return walk(node.first, next) ?? walk(node.second, next);
    };
    return walk(tree, null)?.near ?? null;
  };
  const pairsAround = (): Array<{ tree: TilingLayoutNode; area: TilingRect; config: TilingLayoutConfig }> => {
    // Stacked pairs beside panes in a row, at heights around two floors and a gutter, so a pair keeps both panes or one.
    const out: Array<{ tree: TilingLayoutNode; area: TilingRect; config: TilingLayoutConfig }> = [];
    const pair = (id: string): TilingLayoutNode => S(id, "vertical", 0.5, L(`${id}-a`), L(`${id}-b`));
    const rows: ReadonlyArray<TilingLayoutNode> = [
      S("r", "horizontal", 0.5, pair("p"), L("x")),
      S("r", "horizontal", 0.5, S("q", "horizontal", 0.5, pair("p"), L("x")), S("t", "horizontal", 0.5, pair("u"), L("y"))),
      S("r", "horizontal", 0.4, pair("p"), S("t", "horizontal", 0.5, L("x"), pair("u"))),
    ];
    for (const config of CONFIGS) {
      const min = (config.fold as TilingFoldConfig).minPanePx;
      const floorOf = (dimension: "width" | "height"): number => (typeof min === "number" ? min : (min?.[dimension] ?? config.minPaneSizePx));
      const twoPx = (dimension: "width" | "height"): number => 2 * floorOf(dimension) + config.gapPx + config.handleSizePx;
      for (const tree of rows) {
        for (const d of [-24, -6, -1, 0, 1, 6, 24]) {
          for (const length of [360, 560, 740, 980]) {
            out.push({ tree, area: box(length, twoPx("height") + d), config });
            out.push({ tree: turned(tree), area: box(twoPx("width") + d, length), config });
          }
        }
      }
    }
    return out;
  };

  it("steps agree with the judge across: the plan shows at most what the step counts, exactly that over two panes", () => {
    let asserted = 0;
    let exact = 0;
    let foldedAcross = 0;
    let deeper = 0;
    const off: string[] = [];
    const cases: Array<{ tree: TilingLayoutNode; area: TilingRect; config: TilingLayoutConfig; label: string }> = [
      ...POPULATION.flatMap(({ tree }, index) =>
        CONFIGS.flatMap((config, ci) => PHONE_SIZES.map((area, si) => ({ tree, area, config, label: caseKey(index, ci, si) }))),
      ),
      ...pairsAround().map((c, i) => ({ ...c, label: `pairs ${i} ${c.area.width}x${c.area.height}` })),
    ];
    for (const { tree, area, config, label } of cases) {
      const inputs = new Map<string, Parameters<FoldJudge>[0]>();
      const spy: FoldJudge = (input) => {
        inputs.set(input.split.id, input);
        return judgeSplitByCount(input);
      };
      const plan = resolveFoldPlanWith(spy, tree, area, config, null, []);
      for (const [id, input] of inputs) {
        const split = input.split;
        const own = split.axis === "horizontal" ? "width" : "height";
        const read = own === "width" ? "height" : "width";
        if (foldableSplits(split).some((inner) => inner.axis !== split.axis)) {
          deeper += 1;
          continue;
        }
        // Drawn only: a split inside a folded side that is not shown is judged, but shows nothing.
        if (hasPin(split) || !(plan.splits.has(id) || plan.folds.some((fold) => fold.splitId === id))) continue;
        const boundary = nearestAlong(tree, split, read);
        const steps = subtreeFoldSteps(split, read, boundary, input.rails, input.rules, input.memo, "any", Number.POSITIVE_INFINITY, input.rect[own]);
        const counted = Math.max(0, ...steps.filter((step) => step.lengthPx <= input.rect[read] + 1e-6).map((step) => step.panes));
        const shown = leafIdsOf(split).filter((leaf) => plan.leaves.has(leaf)).length;
        const onePane = (side: TilingLayoutNode): boolean =>
          side.kind === "leaf" || (side.kind === "group" && side.members.some((member) => member.id === side.activeMemberId));
        const panesOnly = onePane(split.first) && onePane(split.second);
        const kept = plan.splits.has(id);
        asserted += 1;
        if (!kept) foldedAcross += 1;
        if (panesOnly) exact += 1;
        // A fold shows its open side, which may hold more than the count it guarantees whichever side is open.
        if ((kept && shown > counted) || (panesOnly && shown !== counted)) off.push(`${label} ${id}: shows ${shown}, its step counts ${counted}`);
      }
    }
    expect(off.slice(0, 5)).toEqual([]);
    expect(asserted).toBeGreaterThan(1000);
    expect(exact).toBeGreaterThan(200);
    expect(foldedAcross).toBeGreaterThan(50);
    expect(deeper).toBeGreaterThan(0);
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
  it("each split is judged at most once per plan, a chain where every split stays kept, 20 deep, included", () => {
    const judgedOnce = (tree: TilingLayoutNode, area: TilingRect, config: TilingLayoutConfig, focus: string): { calls: number; splits: number; folds: number } => {
      let calls = 0;
      const plan = resolveFoldPlanWith((input) => ((calls += 1), judgeSplitByCount(input)), tree, area, config, focus, [focus]);
      return { calls, splits: foldableSplits(tree).length, folds: plan.folds.length };
    };
    const kept = judgedOnce(chain(21, false), box(21 * 202, 900), SITE, "c20");
    expect(kept.folds).toBe(0);
    expect(kept.splits).toBe(20);
    expect(kept.calls).toBeLessThanOrEqual(kept.splits);
    for (const panes of [8, 12, 24]) {
      for (const tree of [chain(panes, false), chain(panes, true)]) {
        for (const [area, config] of [[box(390, 844), SITE_PHONE], [box(1440, 900), SITE]] as const) {
          const { calls, splits } = judgedOnce(tree, area, config, `c${panes - 1}`);
          expect(calls).toBeLessThanOrEqual(splits);
        }
      }
    }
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
