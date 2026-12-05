/**
 * The folded layout's adapter (`engine/fold-layout.ts`): placement's `layoutSplitTree` with the fold, mapped back to
 * the fold plan, against the recorded plans of the fold population (`helpers/fold-population.ts`, the inputs of
 * placement's own golden corpus) and every sideways fold's flip preview, case by case: the same open leaves, drawn
 * splits (with the sides and needs a divider decides them by), folds, spines, enclosing folds and folded leaves, to
 * 1e-6 px. The recorded plans hold the floors and pins hypr answers placement with, so the pin rules and the one floor
 * are checked here (`pins and floors`, `collapsed`, and the named pin cases below).
 *
 * `HPT_FOLD_LAYOUT_WRITE=1` records the plans again (`golden/fixtures/fold-layout.json.gz`) from `resolveFoldPlan`.
 */
import { describe, expect, it } from "@jest/globals";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { pushFocusHistory, type FocusHistory } from "../engine/focus-history";
import { foldLayoutKeptSplitsOf, foldLayoutSpinesOf, previewFoldLayoutFlip, resolveFoldLayout } from "../engine/fold-layout";
import { foldKeptSplitsOf, previewFoldFlipFrom, resolveFoldPlan, type TilingFold, type TilingFoldPlan, type TilingKeptSplit } from "../engine/fold-plan";
import type { TilingRect } from "../engine/leaf-geometry";
import type { TilingLayoutConfig, TilingLayoutNode } from "../engine/types";
import { L, S, SITE, SITE_PHONE, TESTS, box, historyOf, population, type Case } from "./helpers/fold-population";

const FILE = join(__dirname, "golden", "fixtures", "fold-layout.json.gz");
const WRITE = process.env.HPT_FOLD_LAYOUT_WRITE === "1";
const TOLERANCE = 1e-6;

type R = [number, number, number, number];
const r4 = (r: TilingRect): R => [r.x, r.y, r.width, r.height];

/** A plan as data: everything the renderer reads from it. */
interface PlanData {
  readonly leaves: [string, R][];
  readonly splits: [string, R, number][];
  /** Each kept split's sides: need, net and fixed length of each. */
  readonly kept: [string, number, boolean, unknown, number, boolean, unknown][] | null;
  readonly folds: [string, string, string, string, R, R, R, string, R, string[], string | null, string | null][];
  readonly leafFolds: [string, string[]][];
  readonly folded: string[];
}

const fixedOf = (side: TilingKeptSplit["a"]): unknown => (side.fixed == null ? null : { length: side.fixed.length, keep: side.fixed.keep });

function dataOf(plan: TilingFoldPlan, kept: ReadonlyMap<string, TilingKeptSplit> | null): PlanData {
  return {
    leaves: [...plan.leaves].map(([leaf, r]) => [leaf, r4(r)]),
    splits: [...plan.splits].map(([id, g]) => [id, r4(g.rect), g.ratio]),
    kept: kept == null ? null : [...kept].map(([id, k]) => [id, k.a.need ?? 0, k.a.net ?? false, fixedOf(k.a), k.b.need ?? 0, k.b.net ?? false, fixedOf(k.b)]),
    folds: plan.folds.map((f: TilingFold) => [
      f.splitId,
      f.axis,
      f.openSide,
      f.spineEdge,
      r4(f.rect),
      r4(f.spineRect),
      r4(f.openRect),
      f.railSplitId,
      r4(f.railRect),
      [...f.leafIds],
      f.targetLeafId,
      f.parentSplitId,
    ]),
    leafFolds: [...plan.leafFolds].map(([leaf, ids]) => [leaf, [...ids]]),
    folded: [...plan.foldedLeafIds].sort(),
  };
}

/** Where `got` differs from `want`, as paths; tables compared by key, numbers to {@link TOLERANCE}. */
function differences(want: unknown, got: unknown, path: string, out: string[]): void {
  if (out.length >= 8) return;
  if (typeof want === "number" && typeof got === "number") {
    if (!(Math.abs(want - got) <= TOLERANCE) && !(Number.isNaN(want) && Number.isNaN(got))) out.push(`${path}: ${want} → ${got}`);
    return;
  }
  if (Array.isArray(want) && Array.isArray(got)) {
    if (want.length !== got.length) out.push(`${path}: length ${want.length} → ${got.length}`);
    for (let i = 0; i < Math.min(want.length, got.length); i++) differences(want[i], got[i], `${path}[${i}]`, out);
    return;
  }
  if (want && got && typeof want === "object" && typeof got === "object") {
    for (const key of new Set([...Object.keys(want), ...Object.keys(got)])) {
      differences((want as Record<string, unknown>)[key], (got as Record<string, unknown>)[key], `${path}.${key}`, out);
    }
    return;
  }
  if (want !== got) out.push(`${path}: ${JSON.stringify(want)} → ${JSON.stringify(got)}`);
}

/** `data` with its keyed tables sorted by key, so two plans compare whatever order they list them in. */
function keyed(data: PlanData): PlanData {
  const byKey = <T extends [string, ...unknown[]]>(rows: readonly T[] | null): T[] | null => (rows == null ? null : [...rows].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)));
  return { ...data, leaves: byKey(data.leaves)!, splits: byKey(data.splits)!, kept: byKey(data.kept), leafFolds: byKey(data.leafFolds)! };
}

/** Each fold's spine as the layout cuts it: the segments of its leaves tile the fold's spine, end to end. */
function spineDifferences(plan: TilingFoldPlan): string[] {
  const spines = foldLayoutSpinesOf(plan);
  const out: string[] = [];
  if (plan.folds.length > 0 && spines == null) return ["no spines"];
  for (const fold of plan.folds) {
    const parts = fold.leafIds.map((leaf) => spines?.get(leaf));
    if (parts.length === 0) continue;
    const along = fold.axis === "horizontal";
    const start = along ? fold.spineRect.y : fold.spineRect.x;
    const end = along ? fold.spineRect.y + fold.spineRect.height : fold.spineRect.x + fold.spineRect.width;
    const first = parts[0];
    const last = parts[parts.length - 1];
    const at = (r: TilingRect, n: 0 | 1): number => (along ? r.y + n * r.height : r.x + n * r.width);
    if (parts.some((r) => r == null) || first == null || last == null || Math.abs(at(first, 0) - start) > TOLERANCE || Math.abs(at(last, 1) - end) > TOLERANCE) {
      out.push(`spines of ${fold.splitId}`);
    }
  }
  return out;
}

/** The family a seeded tree stands for: the first of its features, by how much each changes the count. */
function familyOf(c: Case): string {
  if (c.family !== "seeded") return c.family;
  const has = (test: (n: TilingLayoutNode) => boolean): boolean => {
    const walk = (n: TilingLayoutNode): boolean => test(n) || (n.kind === "split" && (walk(n.first) || walk(n.second)));
    return walk(c.tree);
  };
  if (has((n) => n.kind === "split" && n.layoutMode === "master")) return "master";
  if (has((n) => n.kind === "leaf" && n.collapsed === true)) return "collapsed";
  if (has((n) => n.kind === "group")) return "groups";
  const sized = (n: TilingLayoutNode): boolean =>
    n.sizing != null || (n.kind === "leaf" && n.minBBoxPx != null) || (n.kind === "split" && (n.minPaneSizePx != null || n.gapPx != null));
  if (has(sized)) return "pins and floors";
  return "plain";
}

/** Named cases the population lacks: a pin under 1 px, pins across, a collapsed pane in both its dimensions. */
function namedCases(start: number): Case[] {
  const named = (family: string, tree: TilingLayoutNode, configs: ReadonlyArray<TilingLayoutConfig>): Omit<Case, "index"> => ({
    tree,
    plain: false,
    configs,
    sizes: [box(390, 844), box(844, 390), box(560, 560)],
    family,
  });
  const pinned = (id: string, sizing: object, extra: object = {}): TilingLayoutNode => L(id, { sizing, ...extra });
  const out: Array<Omit<Case, "index">> = [
    // A pin under 1 px counts nothing: the pane folds at its floor, as if unpinned.
    named("pins: under 1 px", S("p", "horizontal", 0.5, pinned("a", { width: "static", widthPx: 0.5 }), S("q", "horizontal", 0.5, L("b"), L("c"))), [SITE, SITE_PHONE]),
    named("pins: under 1 px", S("p", "vertical", 0.5, S("q", "horizontal", 0.5, pinned("a", { height: "static", heightPx: 0.5 }), L("b")), L("c")), [SITE, TESTS]),
    // A pin along, shorter than the floor: the pane counts at its pin.
    named("pins: along", S("p", "horizontal", 0.5, pinned("a", { width: "static", widthPx: 120 }), S("q", "horizontal", 0.5, L("b"), L("c"))), [SITE, SITE_PHONE, TESTS]),
    // A pin across, shorter than the box: the pane is drawn short of the rail.
    named("pins: across", S("p", "horizontal", 0.5, L("a"), S("q", "horizontal", 0.5, pinned("b", { height: "static", heightPx: 200 }), S("t", "horizontal", 0.5, L("c"), L("d")))), [SITE, SITE_PHONE]),
    // A collapsed pane: its title bar is exact along the dimension it collapsed in, an ordinary pin in the other.
    named(
      "collapsed: its dimension",
      S("p", "horizontal", 0.5, pinned("a", { width: "static", widthPx: 40 }, { collapsed: true, collapsedDimension: "width" }), S("q", "horizontal", 0.5, L("b"), L("c"))),
      [SITE, SITE_PHONE, TESTS],
    ),
    named(
      "collapsed: the other dimension",
      S("p", "vertical", 0.5, pinned("a", { width: "static", widthPx: 300, height: "static", heightPx: 40 }, { collapsed: true, collapsedDimension: "height" }), S("q", "horizontal", 0.5, L("b"), L("c"))),
      [SITE, SITE_PHONE, TESTS],
    ),
    // Collapsed in height, pinned wider than its floor: along the width the pin gives way down to the floor.
    named(
      "collapsed: the other dimension",
      S("p", "horizontal", 0.5, pinned("a", { width: "static", widthPx: 320, height: "static", heightPx: 40 }, { collapsed: true, collapsedDimension: "height" }), S("q", "horizontal", 0.5, L("b"), L("c"))),
      [SITE, SITE_PHONE, TESTS],
    ),
    named(
      "collapsed: no dimension recorded",
      S("p", "vertical", 0.5, S("q", "horizontal", 0.5, pinned("a", { width: "static", widthPx: 300 }, { collapsed: true }), L("b")), S("t", "horizontal", 0.5, L("c"), L("d"))),
      [SITE, SITE_PHONE, TESTS],
    ),
  ];
  return out.map((each, n) => ({ ...each, index: start + n }));
}

const CASES: Case[] = (() => {
  const base = population();
  return [...base, ...namedCases(base.length)];
})();

/** The shown leaves of a tree, in reading order: each is the focus once. */
function shownLeaves(node: TilingLayoutNode): string[] {
  if (node.kind === "leaf") return [node.id];
  if (node.kind === "group") return node.members.some((m) => m.id === node.activeMemberId) ? [node.activeMemberId] : [];
  return [...shownLeaves(node.first), ...shownLeaves(node.second)];
}

/** Every planned layout of the population: the case, its config and size, the focus and its history. */
interface Planned {
  readonly key: string;
  readonly family: string;
  readonly tree: TilingLayoutNode;
  readonly area: TilingRect;
  readonly config: TilingLayoutConfig;
  readonly focus: string;
  readonly pushed: FocusHistory;
}

function* planned(): Generator<Planned> {
  for (const c of CASES) {
    const family = familyOf(c);
    for (const [ci, config] of c.configs.entries()) {
      for (const [si, area] of c.sizes.entries()) {
        for (const focus of shownLeaves(c.tree)) {
          yield { key: `${c.index}/${ci}/${si}/${focus}`, family, tree: c.tree, area, config, focus, pushed: pushFocusHistory(historyOf(c.tree, c.index), focus) };
        }
      }
    }
  }
}

const recentOf = (history: FocusHistory): string[] => [...history.entries].reverse();

/** The recorded plans: a table of distinct plans, and each planned layout's plan and flip previews by index. */
interface Recorded {
  readonly plans: PlanData[];
  readonly layouts: Record<string, { plan: number; flips: [number, number][] }>;
}

function record(): Recorded {
  const plans: PlanData[] = [];
  const index = new Map<string, number>();
  const intern = (data: PlanData): number => {
    const text = JSON.stringify(keyed(data));
    let at = index.get(text);
    if (at == null) {
      at = plans.length;
      plans.push(JSON.parse(text) as PlanData);
      index.set(text, at);
    }
    return at;
  };
  const layouts: Recorded["layouts"] = {};
  for (const p of planned()) {
    const plan = resolveFoldPlan(p.tree, p.area, p.config, p.focus, recentOf(p.pushed));
    const flips: [number, number][] = [];
    plan.folds.forEach((fold, i) => {
      if (fold.axis !== "horizontal" || fold.targetLeafId == null) return;
      const turned = previewFoldFlipFrom(plan, p.tree, p.area, p.config, fold, p.pushed);
      if (turned != null) flips.push([i, intern(dataOf(turned, foldKeptSplitsOf(turned)))]);
    });
    layouts[p.key] = { plan: intern(dataOf(plan, foldKeptSplitsOf(plan))), flips };
  }
  return { plans, layouts };
}

const RECORDED: Recorded = WRITE
  ? (() => {
      const recorded = record();
      writeFileSync(FILE, gzipSync(JSON.stringify(recorded), { level: 9 }));
      return recorded;
    })()
  : (JSON.parse(gunzipSync(readFileSync(FILE)).toString()) as Recorded);

/** Lays out every planned layout of `family` (or every flip preview) and returns the totals and what differed. */
function replay(family: (name: string) => boolean, previews: boolean): { compared: number; differ: string[] } {
  let compared = 0;
  const differ: string[] = [];
  const check = (key: string, want: PlanData | undefined, got: TilingFoldPlan): void => {
    compared += 1;
    const out: string[] = [];
    if (want == null) out.push("not recorded");
    else differences(keyed(want), keyed(dataOf(got, foldLayoutKeptSplitsOf(got))), "plan", out);
    out.push(...spineDifferences(got));
    if (out.length > 0) differ.push(`${key}: ${out.join(", ")}`);
  };
  for (const p of planned()) {
    if (!family(p.family)) continue;
    const recorded = RECORDED.layouts[p.key];
    const plan = resolveFoldLayout(p.tree, p.area, p.config, p.focus, recentOf(p.pushed));
    if (!previews) {
      check(p.key, recorded == null ? undefined : RECORDED.plans[recorded.plan], plan);
      continue;
    }
    const flips = new Map(recorded?.flips ?? []);
    plan.folds.forEach((fold, i) => {
      if (fold.axis !== "horizontal" || fold.targetLeafId == null) return;
      const turned = previewFoldLayoutFlip(plan, fold);
      const at = flips.get(i);
      if (turned == null) differ.push(`${p.key} flip ${i}: none`);
      else check(`${p.key} flip ${i}`, at == null ? undefined : RECORDED.plans[at], turned);
    });
    if ((recorded?.flips.length ?? 0) !== plan.folds.filter((f) => f.axis === "horizontal" && f.targetLeafId != null).length) differ.push(`${p.key}: flips`);
  }
  return { compared, differ };
}

/** The first ten differences, enough to read a failure by. */
const firstOf = (differ: ReadonlyArray<string>): string[] => differ.filter((_line, index) => index < 10);

const NAMED: ReadonlySet<string> = new Set(["all-fit", "outer-squeeze", "row-of-three", "one-rail", "two-rows"]);

describe("the folded layout's adapter against the recorded plans", () => {
  it("covers the whole population and every flip preview", () => {
    const layouts = [...planned()];
    const population = layouts.filter((p) => !p.family.includes(":"));
    expect(population.length).toBe(14_221);
    let previews = 0;
    for (const p of population) previews += RECORDED.layouts[p.key]?.flips.length ?? 0;
    expect(previews).toBe(8_755);
    expect(Object.keys(RECORDED.layouts).length).toBe(layouts.length);
  });

  it.each([
    ["plain", (f: string) => f === "plain", 8_000],
    ["pins and floors", (f: string) => f === "pins and floors" || f.startsWith("pins:"), 1_500],
    ["collapsed", (f: string) => f === "collapsed" || f.startsWith("collapsed:"), 800],
    ["groups", (f: string) => f === "groups", 400],
    ["master", (f: string) => f === "master", 300],
    ["the named families", (f: string) => NAMED.has(f), 20],
  ])("%s: 0 differences", (_name, family, least) => {
    const { compared, differ } = replay(family, false);
    expect(compared).toBeGreaterThanOrEqual(least);
    expect(firstOf(differ)).toEqual([]);
  });

  it("flip previews: 0 differences", () => {
    const { compared, differ } = replay(() => true, true);
    expect(compared).toBeGreaterThanOrEqual(8_755);
    expect(firstOf(differ)).toEqual([]);
  });

  it("the drawn plan and the adapter agree, live, on the whole population and every preview", () => {
    let layouts = 0;
    let previews = 0;
    const differ: string[] = [];
    for (const p of planned()) {
      const recent = recentOf(p.pushed);
      const old = resolveFoldPlan(p.tree, p.area, p.config, p.focus, recent);
      const now = resolveFoldLayout(p.tree, p.area, p.config, p.focus, recent);
      const out: string[] = [];
      differences(keyed(dataOf(old, foldKeptSplitsOf(old))), keyed(dataOf(now, foldLayoutKeptSplitsOf(now))), "plan", out);
      layouts += 1;
      old.folds.forEach((fold, i) => {
        if (fold.axis !== "horizontal" || fold.targetLeafId == null) return;
        const a = previewFoldFlipFrom(old, p.tree, p.area, p.config, fold, p.pushed);
        const b = now.folds[i] == null ? null : previewFoldLayoutFlip(now, now.folds[i]!);
        previews += 1;
        if (a == null || b == null) out.push(`flip ${i}: ${a == null ? "old" : "new"} none`);
        else differences(keyed(dataOf(a, foldKeptSplitsOf(a))), keyed(dataOf(b, foldLayoutKeptSplitsOf(b))), `flip ${i}`, out);
      });
      if (out.length > 0) differ.push(`${p.key}: ${out.join(", ")}`);
    }
    // eslint-disable-next-line no-console
    console.log(`fold-layout: ${layouts} layouts, ${previews} previews, ${differ.length} differences`);
    expect(firstOf(differ)).toEqual([]);
  });
});
