/**
 * The golden classifier (`golden/classify.ts`) on layouts of its own making: each tag matches a change it names and
 * leaves a change that nothing explains untagged, so an empty `unmatched` list at a recording means something.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "@jest/globals";
import { classifyGolden, parseShape, tagFacingBand, tagFocusCase, tagLayoutEntry, tagRatioKept, unitSquareReasons } from "./golden/classify";
import { resolveLayoutGeometry } from "../engine/leaf-geometry";
import type { TilingLayoutConfig, TilingLayoutNode, TilingLeafNode } from "../engine/types";
import { AREAS, CONFIGS, goldenTrees, shape } from "./golden/cases";

const leaf = (id: string, extra: Partial<TilingLeafNode> = {}): TilingLeafNode => ({ kind: "leaf", id, tileId: id, ...extra });
const pair = (a: TilingLayoutNode, b: TilingLayoutNode, ratio: number, axis: "horizontal" | "vertical" = "horizontal"): TilingLayoutNode => ({
  kind: "split",
  id: "s",
  axis,
  ratio,
  first: a,
  second: b,
});
const config = (extra: Partial<TilingLayoutConfig> = {}): TilingLayoutConfig => ({ gapPx: 0, handleSizePx: 0, minPaneSizePx: 100, resizeFloor: "body", ...extra });
const area = (width: number, height: number) => ({ x: 0, y: 0, width, height });
/** An old `layouts` entry: leaves `[id, x, y, w, h]` and the split `[id, x, y, w, h, ratio]`. */
const entry = (leaves: ReadonlyArray<readonly [string, number, number, number, number]>, split: readonly [number, number, number, number, number]) => ({
  leaves: leaves.map((l) => [...l]),
  splits: [["s", ...split]],
});

describe("golden classifier", () => {
  it("squeezed: a split that does not fit, which the old rects halved", () => {
    // A needs 150, B 100, the room is 200. A short room now shares by what each need leaves the other, the stored ratio
    // deciding between those bounds: at 0.3 that is 100/100, the old halves, so the ratio that tells the rules apart is 0.55 (A 110, B 90).
    const tree = pair(leaf("A", { minBBoxPx: { widthPx: 150, heightPx: 0 } }), leaf("B"), 0.55);
    const halved = entry([["A", 0, 0, 100, 100], ["B", 100, 0, 100, 100]], [0, 0, 200, 100, 0.5]);
    expect(tagLayoutEntry(tree, area(200, 100), config(), halved)).toContain("squeezed");
    const kept = entry([["A", 0, 0, 60, 100], ["B", 60, 0, 140, 100]], [0, 0, 200, 100, 0.3]);
    expect(tagLayoutEntry(tree, area(200, 100), config(), kept)).not.toContain("squeezed");
  });

  it("short room by needs: a split that does not fit, whose sides the old rects had in the proportion of the needs", () => {
    // A needs 150, B 100, the room is 200: the stored ratio 0.55 decides within what each need leaves the other (A 110, B 90).
    const tree = pair(leaf("A", { minBBoxPx: { widthPx: 150, heightPx: 0 } }), leaf("B"), 0.55);
    const proportional = entry([["A", 0, 0, 120, 100], ["B", 120, 0, 80, 100]], [0, 0, 200, 100, 0.6]);
    expect(tagLayoutEntry(tree, area(200, 100), config(), proportional)).toContain("short room by needs");
    const same = entry([["A", 0, 0, 110, 100], ["B", 110, 0, 90, 100]], [0, 0, 200, 100, 0.55]);
    expect(tagLayoutEntry(tree, area(200, 100), config(), same)).not.toContain("short room by needs");
    const elsewhere = entry([["A", 0, 0, 140, 100], ["B", 140, 0, 60, 100]], [0, 0, 200, 100, 0.7]);
    expect(tagLayoutEntry(tree, area(200, 100), config(), elsewhere)).not.toContain("short room by needs");
  });

  it("pin cut for sibling: a pin that lands under its length with its sibling above its need, where the old rects had the sibling at its need", () => {
    // golden tree rich-102 in the tall area: the bottom split s4 holds a pin of 138 in a 137 box. The old rects left the
    // pinned pane L-G the box less the sibling's need (87.08, the sibling at 40); it now lands at 63.54, the sibling above its need.
    // The rule: both needs are 40 and both least sizes 96 (the pin is capped at 96); 192 does not fit the 127.08 px room, so the
    // room above the needs (47.08) is shared in proportion to each side's least less its need (56:56): 63.54 each.
    const tree = goldenTrees().find((t) => t.name === "rich-102")!.tree;
    const at = (gHeight: number, eHeight: number) => ({
      leaves: [["L-E", 10, 1162.92, 178, eHeight], ["L-F", 198, 1162.92, 612, eHeight], ["L-G", 10, 1162.92 + eHeight + 10, 800, gHeight]],
      splits: [["s4", 10, 1162.92, 800, 137.08, 0.328], ["s5", 10, 1162.92, 800, eHeight, 0.22875]],
    });
    expect(tagLayoutEntry(tree, AREAS[1]!, CONFIGS.default!, at(87.08, 40))).toContain("pin cut for sibling");
    expect(tagLayoutEntry(tree, AREAS[1]!, CONFIGS.default!, at(63.54, 63.54))).not.toContain("pin cut for sibling");
  });

  it("floor lands: a pane the old rects left under its floor by what the old landing could miss", () => {
    const tree = pair(leaf("A"), leaf("B"), 0.95);
    const under = entry([["A", 0, 0, 895, 100], ["B", 905, 0, 95, 100]], [0, 0, 1000, 100, 0.95]);
    expect(tagLayoutEntry(tree, area(1000, 100), config({ gapPx: 10 }), under)).toContain("floor lands");
    const far = entry([["A", 0, 0, 950, 100], ["B", 960, 0, 40, 100]], [0, 0, 1000, 100, 0.95]);
    expect(tagLayoutEntry(tree, area(1000, 100), config({ gapPx: 10 }), far)).not.toContain("floor lands");
  });

  it("pin yields: a pin that now gives way to its neighbour, which the old rects drew at the pin", () => {
    const tree = pair(leaf("A"), leaf("B", { sizing: { width: "static", widthPx: 300 } }), 0.5);
    const atPin = entry([["A", 0, 0, 50, 100], ["B", 50, 0, 300, 100]], [0, 0, 350, 100, 1 / 7]);
    expect(tagLayoutEntry(tree, area(350, 100), config(), atPin)).toContain("pin yields");
    const elsewhere = entry([["A", 0, 0, 200, 100], ["B", 200, 0, 150, 100]], [0, 0, 350, 100, 0.5]);
    expect(tagLayoutEntry(tree, area(350, 100), config(), elsewhere)).not.toContain("pin yields");
  });

  it("cross cut: a pin across larger than its box, which the old rects let overflow it", () => {
    const tree = pair(leaf("A", { sizing: { width: "static", widthPx: 500 } }), leaf("B"), 0.5, "vertical");
    const overflow = entry([["A", 0, 0, 500, 200], ["B", 0, 200, 300, 200]], [0, 0, 300, 400, 0.5]);
    expect(tagLayoutEntry(tree, area(300, 400), config(), overflow)).toContain("cross cut");
    const cut = entry([["A", 0, 0, 300, 190], ["B", 0, 200, 300, 200]], [0, 0, 300, 400, 0.5]);
    expect(tagLayoutEntry(tree, area(300, 400), config(), cut)).not.toContain("cross cut");
  });

  it("kept exact: a kept pair whose old rects ran past its box", () => {
    const collapsed = (id: string): TilingLeafNode =>
      leaf(id, { collapsed: true, collapsedDimension: "width", sizing: { width: "static", widthPx: 40 } });
    const tree = pair(collapsed("A"), collapsed("B"), 0.5);
    const past = entry([["A", 0, 0, 40, 100], ["B", 40, 0, 40, 100]], [0, 0, 50, 100, 0.5]);
    expect(tagLayoutEntry(tree, area(50, 100), config(), past)).toContain("kept exact");
    const inside = entry([["A", 0, 0, 40, 100], ["B", 40, 0, 10, 100]], [0, 0, 50, 100, 0.5]);
    expect(tagLayoutEntry(tree, area(50, 100), config(), inside)).not.toContain("kept exact");
  });

  it("pin need: a pane pinned under its floor needs only its pin, where the old rects held it at most that much above", () => {
    // A pinned at 60 under its 100 px floor: its need is 60, so the pin holds at 60; the old rects held it at its floor.
    const tree = pair(leaf("A", { sizing: { width: "static", widthPx: 60 } }), leaf("B"), 0.5);
    const atFloor = entry([["A", 0, 0, 100, 100], ["B", 100, 0, 200, 100]], [0, 0, 300, 100, 1 / 3]);
    expect(tagLayoutEntry(tree, area(300, 100), config(), atFloor)).toEqual(["pin need"]);
    const beyond = entry([["A", 0, 0, 150, 100], ["B", 150, 0, 150, 100]], [0, 0, 300, 100, 0.5]);
    expect(tagLayoutEntry(tree, area(300, 100), config(), beyond)).not.toContain("pin need");
  });

  it("1 px guard: a pane with a floor of 0 lands at 1 px, where the old rects had it at 0", () => {
    const tree = pair(leaf("A"), leaf("B", { sizing: { width: "static", widthPx: 138 } }), 0.5);
    const zero = entry([["A", 0, 0, 0, 100], ["B", 0, 0, 100, 100]], [0, 0, 100, 100, 0]);
    expect(tagLayoutEntry(tree, area(100, 100), config({ minPaneSizePx: 0 }), zero)).toContain("1 px guard");
  });

  it("a change nothing explains gets no tag", () => {
    const tree = pair(leaf("A"), leaf("B"), 0.5);
    const odd = entry([["A", 0, 0, 490, 100], ["B", 490, 0, 510, 100]], [0, 0, 1000, 100, 0.49]);
    expect(tagLayoutEntry(tree, area(1000, 100), config(), odd)).toEqual([]);
  });

  describe("unit square: a focus change needs a sized reason that reaches a pane the move involves", () => {
    // s: [t: A over B] beside [u: C over D]. The move: from A, down was nothing and is now B (A and B involved).
    const quad = (t: Partial<TilingLayoutNode> = {}, u: Partial<TilingLayoutNode> = {}, panes: Record<string, Partial<TilingLeafNode>> = {}): TilingLayoutNode => ({
      kind: "split",
      id: "s",
      axis: "horizontal",
      ratio: 0.5,
      first: { kind: "split", id: "t", axis: "vertical", ratio: 0.5, first: leaf("A", panes.A), second: leaf("B", panes.B), ...t } as TilingLayoutNode,
      second: { kind: "split", id: "u", axis: "vertical", ratio: 0.5, first: leaf("C", panes.C), second: leaf("D", panes.D), ...u } as TilingLayoutNode,
    });
    const tagged = (tree: TilingLayoutNode) => tagFocusCase(tree, "A", "- C - -", "- C - B").tags;
    const pinned = { sizing: { height: "static", heightPx: 120 } } as const;

    it("a pin, a gap or a collapsed pane in the split that holds a moved pane explains it", () => {
      expect(tagged(quad({}, {}, { B: pinned }))).toEqual(["unit square"]);
      expect(tagged(quad({}, {}, { A: { sizing: { width: "static", widthPx: 300 } } }))).toEqual(["unit square"]);
      expect(tagged(quad({ gapPx: 8 }))).toEqual(["unit square"]);
      expect(tagged(quad({}, {}, { B: { collapsed: true, collapsedDimension: "height" } }))).toEqual(["unit square"]);
      // A pin in the other column reaches the moved panes when the move's old or new target is there.
      expect(tagFocusCase(quad({}, {}, { D: pinned }), "A", "- C - -", "- D - -").tags).toEqual(["unit square"]);
    });

    it("the same reasons where no moved pane is leave it unmatched", () => {
      expect(tagged(quad({}, {}, { D: pinned }))).toEqual([]);
      expect(tagged(quad({}, { gapPx: 8 }))).toEqual([]);
      expect(tagged(quad({}, {}, { C: { collapsed: true, collapsedDimension: "height" } }))).toEqual([]);
    });

    it("a master split or a pane's minimum box is not a sized reason", () => {
      expect(tagged(quad({ layoutMode: "master", masterCount: 1 } as Partial<TilingLayoutNode>))).toEqual([]);
      expect(tagged(quad({}, {}, { A: { minBBoxPx: { widthPx: 200, heightPx: 150 } }, B: { minBBoxPx: { widthPx: 200, heightPx: 150 } } }))).toEqual([]);
      expect(tagged(quad())).toEqual([]);
      expect(unitSquareReasons(quad({}, { gapPx: 8 }, { D: pinned }), new Set(["C"]))).toEqual(["split gap u", "pin D"]);
    });

    it("on the golden trees: a plain tree stays unmatched, and every focus case the split decision moved is explained", () => {
      const plain = classifyGolden({ focus: { "plain-1/L-C": "L-B L-D L-A -" } }, { focus: { "plain-1/L-C": "L-B L-D - -" } });
      expect(plain.unmatched.map((c) => c.key)).toEqual(["plain-1/L-C"]);
      // The 74 focus cases that moved between the recording at 8a9cd2e and the split decision's, frozen as [old, new].
      const moved = JSON.parse(readFileSync(join(__dirname, "golden/focus-moved.json"), "utf8")) as Record<string, [string, string]>;
      const keys = Object.keys(moved);
      const pick = (at: 0 | 1) => Object.fromEntries(keys.map((k) => [k, moved[k]![at]]));
      const real = classifyGolden({ focus: pick(0) }, { focus: pick(1) });
      expect(keys).toHaveLength(74);
      expect(real.unmatched.map((c) => `${c.key}: ${c.facts}`)).toEqual([]);
      expect(real.byTag["unit square"]).toBe(74);
    });
  });

  describe("facing band: a step now home in the facing band of a run neighbor, the tree's own run as placement reads it", () => {
    const fixture = (name: string) => JSON.parse(readFileSync(join(__dirname, `golden/fixtures/${name}.json`), "utf8")) as Record<string, Record<string, string[]>>;
    /** `answers` with step `i` of `basis` read as `read`. */
    const withStep = (answers: Record<string, string[]>, basis: "lift" | "base", i: number, read: string) => ({
      ...answers,
      [basis]: answers[basis]!.map((s, j) => (j === i ? read : s)),
    });
    const tagsOf = (fx: string, key: string, old: Record<string, string[]>, next: Record<string, string[]>) =>
      classifyGolden({ [fx]: { [key]: old } }, { [fx]: { [key]: next } }).cases.find((c) => c.key === key)?.tags ?? [];

    it("a step in a run neighbor's band is tagged: rich-115's B, gone into C's top end on the lift", () => {
      // rich-115: v(A, B, C, D) at a 13 px gutter. B's "gone" point lies 30 px under its bottom edge, in C's facing band.
      const next = fixture("drag-home-return")["rich-115/L-B"]!;
      expect(next.lift![2]).toBe("gone: home / lift");
      const old = withStep(next, "lift", 2, "gone: swap C / lift");
      expect(tagsOf("drag-home-return", "rich-115/L-B", old, next)).toEqual(["facing band"]);
    });

    it("a step across a master split is not: rich-104's A toward B and rich-125's C toward D, aligned but on the master's two sides", () => {
      // rich-104: A (0, 187.64, 498.68 x 30.56) and B (504.68, same row) are drawn side by side by the master split s2;
      // the point 7 px past A's right edge lies where a rect-only rule puts B's band. rich-125: C and D the same.
      const drag = fixture("drag-home");
      for (const key of ["rich-104/L-A", "rich-125/L-C"]) {
        const old = drag[key]!;
        expect(old.lift![2]).toMatch(/^left of /);
        expect(tagsOf("drag-home", key, old, withStep(old, "lift", 2, "home / lift"))).not.toContain("facing band");
      }
    });

    it("on an aligned 2x2 grid V(H(A,B), H(C,D)): B is A's run neighbor, C (across the vertical split) is not", () => {
      const grid: TilingLayoutNode = {
        kind: "split",
        id: "s",
        axis: "vertical",
        ratio: 0.5,
        first: { kind: "split", id: "t", axis: "horizontal", ratio: 0.5, first: leaf("A"), second: leaf("B") },
        second: { kind: "split", id: "u", axis: "horizontal", ratio: 0.5, first: leaf("C"), second: leaf("D") },
      };
      // drag-home: step 2 is 7 px past A's right edge, in B's left end.
      const home = { lift: ["home / lift", "home / lift", "swap B / lift", "home / lift"], base: ["home / lift", "home / lift", "swap B / -", "home / lift"] };
      expect(tagFacingBand(grid, "A", "drag-home", home, withStep(home, "lift", 2, "home / lift"))).not.toBeNull();
      // drag-home-return: "gone" is 30 px under A's bottom edge, in C's top end, which lines up with A across the grid.
      const steps = ["lift: home / lift", "away: home / lift", "gone: swap C / lift", "back: home / lift", "release: cancel"];
      const ret = { lift: steps, base: steps };
      expect(tagFacingBand(grid, "A", "drag-home-return", ret, withStep(ret, "lift", 2, "gone: home / lift"))).toBeNull();
    });
  });

  describe("group floor: a tab group under body resize floor lifts its side's need to Math.max of member minBBoxPx", () => {
    const treeNamed = (name: string): TilingLayoutNode => goldenTrees().find((t) => t.name === name)!.tree;
    const perturbedEntry = (
      tree: TilingLayoutNode,
      rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
      cfg: TilingLayoutConfig,
      adjust: {
        readonly leafOffsets?: Readonly<Record<string, { readonly dw?: number; readonly dh?: number }>>;
        readonly splitOffsets?: Readonly<Record<string, { readonly dw?: number; readonly dh?: number }>>;
      },
    ) => {
      const g = resolveLayoutGeometry(tree, rect, cfg);
      return {
        leaves: [...g.leaves].map(([id, r]) => {
          const d = adjust.leafOffsets?.[id];
          return [id, r.x, r.y, r.width + (d?.dw ?? 0), r.height + (d?.dh ?? 0)];
        }),
        splits: [...g.splits].map(([id, s]) => {
          const d = adjust.splitOffsets?.[id];
          return [id, s.rect.x, s.rect.y, s.rect.width + (d?.dw ?? 0), s.rect.height + (d?.dh ?? 0), s.ratio];
        }),
      };
    };

    it("tags perturbed old layouts for rich-122/bare/2 and rich-125/body/1 where the group side was shorter", () => {
      // rich-122/bare/2: group G-E (active L-E) on horizontal split s4 grew from 136 to its 139 px member floor.
      const rich122Old = perturbedEntry(treeNamed("rich-122"), AREAS[2]!, CONFIGS.bare!, {
        leafOffsets: { "L-E": { dw: -3 }, "L-F": { dw: 3 }, "L-G": { dw: 3 } },
        splitOffsets: { s5: { dw: 3 } },
      });
      expect(tagLayoutEntry(treeNamed("rich-122"), AREAS[2]!, CONFIGS.bare!, rich122Old)).toContain("group floor");

      // rich-125/body/1: group G-F (active L-Fx) on vertical split s6 grew above the 96 px fallback to its member floor.
      const rich125Now = resolveLayoutGeometry(treeNamed("rich-125"), AREAS[1]!, CONFIGS.body!).leaves.get("L-Fx")!;
      const deltaH = rich125Now.height - 96;
      expect(deltaH).toBeGreaterThan(0);
      const rich125Old = perturbedEntry(treeNamed("rich-125"), AREAS[1]!, CONFIGS.body!, {
        leafOffsets: { "L-Fx": { dh: -deltaH }, "L-G": { dh: deltaH } },
      });
      expect(tagLayoutEntry(treeNamed("rich-125"), AREAS[1]!, CONFIGS.body!, rich125Old)).toContain("group floor");
    });

    it("does not tag a plain tree without a group (plain-1/bare/0) or a chrome-floor layout (rich-122/default/2)", () => {
      const plain1Old = perturbedEntry(treeNamed("plain-1"), AREAS[0]!, CONFIGS.bare!, {
        leafOffsets: { "L-A": { dh: -20 } },
        splitOffsets: { s1: { dh: 20 } },
      });
      expect(tagLayoutEntry(treeNamed("plain-1"), AREAS[0]!, CONFIGS.bare!, plain1Old)).not.toContain("group floor");

      const rich122ChromeOld = perturbedEntry(treeNamed("rich-122"), AREAS[2]!, CONFIGS.default!, {
        leafOffsets: { "L-E": { dw: -20 }, "L-F": { dw: 20 }, "L-G": { dw: 20 } },
        splitOffsets: { s5: { dw: 20 } },
      });
      expect(tagLayoutEntry(treeNamed("rich-122"), AREAS[2]!, CONFIGS.default!, rich122ChromeOld)).not.toContain("group floor");
    });
  });

  describe("ratio kept: strict decision-equivalent split ratio preservation", () => {
    // s0: horizontal split of A (min 200) and B (static width 900) in 1280x800 (default config: gap 6, handle 4, min 96).
    // Because B is pinned at 900 px (fits comfortably alongside A's 370 px), decideSplit uses step "fixed" and draws
    // identical pane rects whether s0's stored ratio is 0.5 or 0.186.
    const fixedTree = (ratio: number): TilingLayoutNode => ({
      kind: "split",
      id: "s0",
      axis: "horizontal",
      ratio,
      first: leaf("L-A", { minBBoxPx: { widthPx: 200, heightPx: 100 }, resizeFloor: "body" }),
      second: leaf("L-B", { sizing: { width: "static", widthPx: 900 } }),
    });
    const freeTree = (ratio: number): TilingLayoutNode => ({
      kind: "split",
      id: "s0",
      axis: "horizontal",
      ratio,
      first: leaf("L-A"),
      second: leaf("L-B"),
    });

    it("parseShape round-trips every golden tree losslessly", () => {
      for (const { tree } of goldenTrees()) {
        const printed = shape(tree);
        const parsed = parseShape(printed);
        expect(parsed).not.toBeNull();
        expect(shape(parsed)).toBe(printed);
      }
    });

    it("tags decision-equivalent ratio differences in drops, edits, drag-home, and drag-home-return", () => {
      const oldShape = shape(fixedTree(0.5));
      const newShape = shape(fixedTree(0.186));
      expect(oldShape).not.toBe(newShape);

      // drops
      const dropOld = { tree: oldShape, landing: [0, 0, 370, 800], valid: [1, 1, 1, 1] };
      const dropNew = { tree: newShape, landing: [0, 0, 370, 800], valid: [1, 1, 1, 1] };
      expect(tagRatioKept("drops", dropOld, dropNew)).toContain("s0");
      const dropClass = classifyGolden({ drops: { k: dropOld } }, { drops: { k: dropNew } });
      expect(dropClass.cases[0]?.tags).toEqual(["ratio kept"]);
      expect(dropClass.cases[0]?.basis).toBe("rects");

      // edits
      expect(tagRatioKept("edits", oldShape, newShape)).toContain("s0");
      expect(classifyGolden({ edits: { "move/rich-1/left": oldShape } }, { edits: { "move/rich-1/left": newShape } }).cases[0]?.tags).toEqual(["ratio kept"]);

      // drag-home & drag-home-return
      const homeOld = { lift: ["home / lift"], base: [`swap B / ${oldShape}`] };
      const homeNew = { lift: ["home / lift"], base: [`swap B / ${newShape}`] };
      expect(tagRatioKept("drag-home", homeOld, homeNew)).toContain("s0");
      expect(classifyGolden({ "drag-home": { k: homeOld } }, { "drag-home": { k: homeNew } }).cases[0]?.tags).toEqual(["ratio kept"]);

      const retOld = { lift: ["lift: home / lift", "release: cancel"], base: [`gone: swap B / ${oldShape}`, `release: commit ${oldShape}`] };
      const retNew = { lift: ["lift: home / lift", "release: cancel"], base: [`gone: swap B / ${newShape}`, `release: commit ${newShape}`] };
      expect(tagRatioKept("drag-home-return", retOld, retNew)).toContain("s0");
      expect(classifyGolden({ "drag-home-return": { k: retOld } }, { "drag-home-return": { k: retNew } }).cases[0]?.tags).toEqual(["ratio kept"]);
    });

    it("rejects ratio differences that move a drawn rect or change verdicts, landings, places, or non-ratio fields", () => {
      // 1. Ratio difference on a free split actually moves drawn rects -> NOT "ratio kept".
      const movedOld = shape(freeTree(0.5));
      const movedNew = shape(freeTree(0.3));
      expect(tagRatioKept("edits", movedOld, movedNew)).toBeNull();
      expect(classifyGolden({ edits: { "move/plain-1/left": movedOld } }, { edits: { "move/plain-1/left": movedNew } }).cases[0]?.tags).not.toContain("ratio kept");

      const equivOld = shape(fixedTree(0.5));
      const equivNew = shape(fixedTree(0.186));

      // 2. Verdict changed in drops -> NOT "ratio kept".
      expect(
        tagRatioKept(
          "drops",
          { tree: equivOld, landing: [0, 0, 370, 800], valid: [1, 0, 1, 1] },
          { tree: equivNew, landing: [0, 0, 370, 800], valid: [1, 1, 1, 1] },
        ),
      ).toBeNull();

      // 3. Landing rect changed in drops (> 1e-9) -> NOT "ratio kept".
      expect(
        tagRatioKept(
          "drops",
          { tree: equivOld, landing: [0, 0, 370, 800], valid: [1, 1, 1, 1] },
          { tree: equivNew, landing: [0, 0, 371, 800], valid: [1, 1, 1, 1] },
        ),
      ).toBeNull();

      // 4. Step place label changed in drag-home-return -> NOT "ratio kept".
      expect(
        tagRatioKept(
          "drag-home-return",
          { lift: ["lift: home / lift"], base: [`gone: swap B / ${equivOld}`] },
          { lift: ["lift: home / lift"], base: [`gone: swap C / ${equivNew}`] },
        ),
      ).toBeNull();

      // 5. Non-ratio field changed on the split (gapPx) -> NOT "ratio kept".
      const withGap = shape({ ...(fixedTree(0.186) as Extract<TilingLayoutNode, { kind: "split" }>), gapPx: 12 });
      expect(tagRatioKept("edits", equivOld, withGap)).toBeNull();
    });
  });
});
