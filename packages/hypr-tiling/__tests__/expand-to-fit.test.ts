/**
 * Expanding a collapsed pane is placement's `layOutExpand` (`expandLeafToFit`); hypr-tiling decides nothing of its own:
 *
 * **An expand draws the stored layout with the pane open.** It takes nothing from another pane and writes nothing,
 * except where the stored layout leaves the pane no more than it holds collapsed. There it opens at its least size as
 * far as the other panes can spare (each keeps its least size, or what the stored layout gives it where that is less)
 * and the ratios that do so are written; where nothing can be spared the expand is refused, all or nothing: the layout
 * comes back as it was and every pane stays collapsed. A pane the drawn layout leaves under its least size is reported
 * in `short`, the refused pane too, with what it needs and gets. A change writes only what placement returns.
 */
import { describe, expect, it } from "@jest/globals";
import { expandLeafToFit, expandLeavesToFit } from "../engine/expand";
import { paneLeastSize } from "../engine/least-size";
import { resolveLeafRects, type TilingRect } from "../engine/leaf-geometry";
import { findLeafById, readLeafNodeIds, setLeafCollapsed } from "../engine/state";
import { createLayoutTilingDrag } from "../engine/tiling-drag-tree";
import type { TilingLayoutConfig, TilingLayoutNode, TilingLeafNode, TilingPaneSizing } from "../engine/types";
import { AREAS, CONFIGS, goldenTrees, randomTree, seeded, tilesOf } from "./golden/cases";

const BAR = 28;
const CONFIG: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 96, collapsedExtentPx: BAR };

const leaf = (id: string, sizing?: TilingPaneSizing): TilingLeafNode => (sizing == null ? { kind: "leaf", id, tileId: id } : { kind: "leaf", id, tileId: id, sizing });
const v = (id: string, ratio: number, first: TilingLayoutNode, second: TilingLayoutNode): TilingLayoutNode => ({ kind: "split", id, axis: "vertical", ratio, first, second });
const h = (id: string, ratio: number, first: TilingLayoutNode, second: TilingLayoutNode): TilingLayoutNode => ({ kind: "split", id, axis: "horizontal", ratio, first, second });
const area = (height: number): TilingRect => ({ x: 0, y: 0, width: 400, height });

/** A over B over C, a third each, with A collapsed along height. */
const stack = (aSizing?: TilingPaneSizing): TilingLayoutNode => setLeafCollapsed(v("s0", 1 / 3, leaf("A", aSizing), v("s1", 0.5, leaf("B"), leaf("C"))), "A", true, BAR);
/** `before` with `id` open, as stored. */
const opened = (before: TilingLayoutNode, id: string): TilingLayoutNode => setLeafCollapsed(before, id, false, BAR);

const heightOf = (layout: TilingLayoutNode, id: string, height: number): number => resolveLeafRects(layout, area(height), CONFIG).get(id)!.height;

describe("an expand draws the stored layout with the pane open", () => {
  it("with room: its place's share, no ratio written, no report", () => {
    const before = stack();
    const { layout, short } = expandLeafToFit(before, "A", area(800), CONFIG, BAR);
    expect(short).toBeNull();
    expect(findLeafById(layout, "A")?.collapsed).toBeUndefined();
    expect(layout).toEqual(opened(before, "A"));
    expect(heightOf(layout, "A", 800)).toBeCloseTo(800 / 3, 6);
  });

  it("collapse then expand is home: with nothing changed between, the layout comes back as it was", () => {
    const at: TilingRect = area(540);
    const byRatio = v("s0", 1 / 3, leaf("A"), v("s1", 0.5, leaf("B"), leaf("C")));
    const pinned = v("s0", 1 / 3, leaf("A", { height: "static", heightPx: 180 }), v("s1", 0.5, leaf("B"), leaf("C")));
    for (const home of [byRatio, pinned]) {
      expect(heightOf(home, "A", 540)).toBeCloseTo(180, 6);
      const { layout, short } = expandLeafToFit(setLeafCollapsed(home, "A", true, BAR), "A", at, CONFIG, BAR);
      expect(short).toBeNull();
      expect(layout).toEqual(home);
      expect(heightOf(layout, "A", 540)).toBeCloseTo(180, 6);
    }
  });

  it("short of room it still takes nothing: the pane opens at its stored share and is reported under its least size", () => {
    // 250 px, a third each: the stored layout gives A 83.3, under its 96 px least height, and B and C keep their 83.3.
    const before = stack();
    const { layout, short } = expandLeafToFit(before, "A", area(250), CONFIG, BAR);
    expect(layout).toEqual(opened(before, "A"));
    expect(heightOf(layout, "A", 250)).toBeCloseTo(250 / 3, 6);
    expect(heightOf(layout, "B", 250)).toBeCloseTo(250 / 3, 6);
    expect(heightOf(layout, "C", 250)).toBeCloseTo(250 / 3, 6);
    expect(short).toEqual({ code: "fit", pane: "A", dimension: "height", needs: 96, gets: expect.closeTo(250 / 3, 6) });
  });

  it("a pinned pane is drawn as the stored layout draws its pin, cut by what its siblings are owed", () => {
    // Its 200 px pin in 300 px: the layout leaves B and C their least size, and A 108.
    const before = stack({ height: "static", heightPx: 200 });
    const { layout, short } = expandLeafToFit(before, "A", area(300), CONFIG, BAR);
    expect(layout).toEqual(opened(before, "A"));
    expect(heightOf(layout, "A", 300)).toBeCloseTo(108, 6);
    expect(short).toBeNull();
  });

  it("panes up the tree are as stored too: the pane is reported, nothing is taken from the band", () => {
    // band over (A over log): 400 px, a half each, band and log asking 170 each: the stored layout gives A 100, and the
    // band keeps its half although it could give way (the old expand took from it).
    const box = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: id, minBBoxPx: { heightPx: 170 } });
    const before = setLeafCollapsed(v("root", 0.5, box("band"), v("pair", 0.5, leaf("A"), box("log"))), "A", true, BAR);
    const { layout } = expandLeafToFit(before, "A", area(400), CONFIG, BAR);
    expect(layout).toEqual(opened(before, "A"));
  });

  it("two collapsed panes opened as one expand: both drawn as stored, the first one under its least size reported", () => {
    // B over (X beside Y), both collapsed along the width: the pair is 79 px high, under its 96 px floor, as stored.
    const config: TilingLayoutConfig = { gapPx: 6, handleSizePx: 4, minPaneSizePx: 96 };
    const at: TilingRect = { x: 0, y: 0, width: 390, height: 844 };
    const pair: TilingLayoutNode = h("pair", 0.5, leaf("X"), leaf("Y"));
    const both = setLeafCollapsed(setLeafCollapsed(v("root", 0.9, leaf("B"), pair), "X", true, BAR), "Y", true, BAR);
    const { layout, short } = expandLeavesToFit(both, ["X", "Y"], at, config, BAR);
    expect(layout).toEqual(opened(opened(both, "X"), "Y"));
    expect(short).toEqual([{ code: "fit", pane: "X", dimension: "height", needs: 96, gets: expect.closeTo(79.4, 6) }]);
  });

  it("on a stage not measured yet, the panes simply open", () => {
    const both = setLeafCollapsed(setLeafCollapsed(stack(), "B", true, BAR), "C", true, BAR);
    const { layout } = expandLeavesToFit(both, ["B", "C"], { x: 0, y: 0, width: 0, height: 0 }, CONFIG, BAR);
    expect(findLeafById(layout, "B")?.collapsed).toBeUndefined();
    expect(findLeafById(layout, "C")?.collapsed).toBeUndefined();
  });

  it("never opens or collapses another pane", () => {
    const two = setLeafCollapsed(stack(), "C", true, BAR);
    const { layout } = expandLeafToFit(two, "A", area(250), CONFIG, BAR);
    expect(findLeafById(layout, "C")?.collapsed).toBe(true);
    expect(heightOf(layout, "C", 250)).toBeCloseTo(BAR, 6);
  });
});

describe("the exception: where the stored layout gives the pane no more than it holds collapsed", () => {
  // A over (B over C) with A's divider at 5 %: at 240 px the stored layout gives A 28 (its bar) and B and C 106 each.
  const squeezed = (): TilingLayoutNode => setLeafCollapsed(v("s0", 0.05, leaf("A"), v("s1", 0.5, leaf("B"), leaf("C"))), "A", true, BAR);

  it("opens it at its least size as far as the other panes can spare, writing the ratios that do so", () => {
    // B and C are owed 96 each (less than the 106 they have): the 20 px they can spare go to A, 28 + 20 = 48, still under
    // its 96 px least size, and reported.
    const before = squeezed();
    expect(heightOf(opened(before, "A"), "A", 240)).toBeLessThanOrEqual(BAR + 1e-6);
    const { layout, short } = expandLeafToFit(before, "A", area(240), CONFIG, BAR);
    expect(findLeafById(layout, "A")?.collapsed).toBeUndefined();
    expect(heightOf(layout, "A", 240)).toBeCloseTo(48, 6);
    expect(heightOf(layout, "B", 240)).toBeCloseTo(96, 6);
    expect(heightOf(layout, "C", 240)).toBeCloseTo(96, 6);
    expect(short).toEqual({ code: "fit", pane: "A", dimension: "height", needs: 96, gets: expect.closeTo(48, 6) });
    expect(layout).not.toEqual(opened(before, "A"));
  });

  it("is refused where nothing can be spared: the layout comes back as it was, the pane stays collapsed, and it is reported", () => {
    // 70 px: A has 14, B and C 28 each, owed what they have.
    const before = squeezed();
    const { layout, short } = expandLeafToFit(before, "A", area(70), CONFIG, BAR);
    expect(layout).toBe(before);
    expect(short).toEqual({ code: "fit", pane: "A", dimension: "height", needs: 96, gets: expect.closeTo(14, 6) });
  });

  it("is all or nothing: one pane refused keeps every pane collapsed, also one that would open alone", () => {
    // X beside Y, 90 px wide, X's divider at 5 %: stored X 28, Y 62. X is refused (Y is owed what it has); Y alone has
    // more than its bar as stored, and still stays collapsed.
    const before = setLeafCollapsed(setLeafCollapsed(h("pair", 0.05, leaf("X"), leaf("Y")), "X", true, BAR), "Y", true, BAR);
    const at: TilingRect = { x: 0, y: 0, width: 90, height: 300 };
    const stored = resolveLeafRects(opened(opened(before, "X"), "Y"), at, CONFIG);
    expect(stored.get("X")!.width).toBeLessThanOrEqual(BAR + 1e-6);
    expect(stored.get("Y")!.width).toBeGreaterThan(BAR);
    const { layout, short } = expandLeavesToFit(before, ["X", "Y"], at, CONFIG, BAR);
    expect(layout).toBe(before);
    expect(findLeafById(layout, "X")?.collapsed).toBe(true);
    expect(findLeafById(layout, "Y")?.collapsed).toBe(true);
    expect(short).toEqual([{ code: "fit", pane: "X", dimension: "width", needs: 96, gets: expect.closeTo(28, 6) }]);
  });
});

/** Every loose leaf of the golden trees, collapsed, then expanded on each area under each config. */
function* expands(): Generator<{ before: TilingLayoutNode; id: string; area: TilingRect; config: TilingLayoutConfig }> {
  for (const { tree } of goldenTrees().slice(0, 40)) {
    for (const id of readLeafNodeIds(tree)) {
      const before = setLeafCollapsed(tree, id, true, BAR);
      if (findLeafById(before, id)?.collapsed !== true) continue;
      for (const config of [CONFIGS.default!, CONFIGS.body!]) {
        for (const a of AREAS.slice(0, 3)) yield { before, id, area: { x: 0, y: 0, width: a.width, height: a.height }, config };
      }
    }
  }
}

/** The dimension a collapsed leaf is collapsed along (`collapsedDimension`, else its title bar pin's). */
const foldOf = (leafNode: TilingLeafNode): "width" | "height" => leafNode.collapsedDimension ?? "height";

describe("an expand draws the stored layout, over the golden trees", () => {
  it("nothing is taken or written outside the exception; inside it, every other pane keeps its least size or what it had; a refused expand changes nothing", () => {
    let checked = 0;
    let asStored = 0;
    let reported = 0;
    let exceptions = 0;
    let refused = 0;
    const broken: string[] = [];
    const cases = new Map<string, number>();
    for (const { before, id, area: at, config } of expands()) {
      const { layout, short } = expandLeafToFit(before, id, at, config, BAR);
      const stored = opened(before, id);
      const storedRects = resolveLeafRects(stored, at, config);
      const leafBefore = findLeafById(before, id)!;
      const dimension = foldOf(leafBefore);
      // What the pane holds collapsed: its bar along its fold, as the layout reads it.
      const bar = paneLeastSize(before, config)(leafBefore.tileId)[dimension];
      const holds = storedRects.get(id)![dimension] <= bar + 1e-6;
      const where = `${cases.size}:${leafBefore.tileId}@${at.width}x${at.height}/${config.minPaneSizePx}`;
      cases.set(where, 1);
      if (!holds) {
        // The stored layout gives the pane more than it holds collapsed: nothing is taken, nothing written.
        if (JSON.stringify(layout) !== JSON.stringify(stored)) broken.push(`${where}: not the stored layout (stored ${storedRects.get(id)![dimension]} > bar ${bar} along ${dimension})`);
        asStored++;
        if (short != null) {
          reported++;
          if (short.pane !== leafBefore.tileId || !(short.gets < short.needs)) broken.push(`${where}: report ${JSON.stringify(short)}`);
        }
      } else if (findLeafById(layout, id)?.collapsed === true) {
        // Nothing can be spared: refused, all or nothing.
        if (layout !== before || short == null || short.pane !== leafBefore.tileId || !(short.gets <= bar + 1e-6)) broken.push(`${where}: refused wrongly ${JSON.stringify(short)}`);
        refused++;
      } else {
        // The exception opened it: more than its bar, every other pane at its least size or what the stored layout gave it.
        const least = paneLeastSize(stored, config);
        const now = resolveLeafRects(layout, at, config);
        if (!(now.get(id)![dimension] > bar + 1e-6)) broken.push(`${where}: opened at ${now.get(id)![dimension]} (bar ${bar})`);
        for (const other of readLeafNodeIds(before)) {
          if (other === id) continue;
          const r0 = storedRects.get(other);
          const r1 = now.get(other);
          if (r0 == null || r1 == null) continue;
          const l = least(findLeafById(before, other)!.tileId);
          const w = r1.width - Math.min(l.width, r0.width);
          const hh = r1.height - Math.min(l.height, r0.height);
          if (w < -1e-6 || hh < -1e-6) broken.push(`${where}: ${other} ends ${Math.min(w, hh).toFixed(2)} px under what it was owed`);
          if (findLeafById(layout, other)?.collapsed !== findLeafById(before, other)?.collapsed) broken.push(`${where}: ${other} changed its collapse`);
        }
        exceptions++;
      }
      checked++;
    }
    expect(broken.slice(0, 8)).toEqual([]);
    expect(checked).toBeGreaterThan(500);
    expect(asStored).toBeGreaterThan(0);
    expect(reported).toBeGreaterThan(0);
    expect(exceptions).toBeGreaterThan(0);
    expect(refused).toBeGreaterThan(0);
  });

  it("...also with dividers set anywhere and a pinned pane under its least size before the collapse", () => {
    // Seeded trees with every divider anywhere in 0.05..0.95; one pane pinned on both dimensions (20..320 px), collapsed
    // to its title bar and expanded, on stages from 160x120 to 760x570 under the default (chrome) floors.
    const anywhere = (r: () => number, node: TilingLayoutNode): TilingLayoutNode =>
      node.kind === "split" ? { ...node, ratio: Math.round((0.05 + r() * 0.9) * 1000) / 1000, first: anywhere(r, node.first), second: anywhere(r, node.second) } : node;
    const config = CONFIGS.default!;
    let checked = 0;
    let underLeast = 0;
    let underLeastAndShort = 0;
    const broken: string[] = [];
    for (let seed = 1; seed <= 150; seed++) {
      const r = seeded(seed * 7919);
      const base = anywhere(r, randomTree(r, tilesOf(2 + Math.floor(r() * 5)), false));
      const ids = readLeafNodeIds(base);
      const id = ids[Math.floor(r() * ids.length)]!;
      const sizing: TilingPaneSizing = { width: "static", widthPx: Math.round(20 + r() * 300), height: "static", heightPx: Math.round(20 + r() * 300) };
      const home = JSON.parse(JSON.stringify(base).replace(`"id":"${id}","tileId"`, `"id":"${id}","sizing":${JSON.stringify(sizing)},"tileId"`)) as TilingLayoutNode;
      const before = setLeafCollapsed(home, id, true, BAR);
      const leafBefore = findLeafById(before, id);
      if (leafBefore?.collapsed !== true) continue;
      const dimension = foldOf(leafBefore);
      for (let k = 0; k < 8; k++) {
        const at: TilingRect = { x: 0, y: 0, width: Math.round(160 + r() * 600), height: Math.round(120 + r() * 450) };
        const { layout, short } = expandLeafToFit(before, id, at, config, BAR);
        const stored = opened(before, id);
        const least = paneLeastSize(stored, config);
        const was = resolveLeafRects(stored, at, config);
        const now = resolveLeafRects(layout, at, config);
        const shut = findLeafById(layout, id)?.collapsed === true;
        if (shut) {
          // A refused expand changes nothing.
          if (layout !== before) broken.push(`seed ${seed} ${at.width}x${at.height} ${id}: refused, but the layout changed`);
          checked++;
          continue;
        }
        const was0 = resolveLeafRects(home, at, config).get(id)![dimension];
        const under = was0 < paneLeastSize(home, config)(leafBefore.tileId)[dimension] - 1e-6;
        if (under) underLeast++;
        if (under && short != null) underLeastAndShort++;
        for (const other of readLeafNodeIds(before)) {
          if (other === id) continue;
          const r0 = was.get(other);
          const r1 = now.get(other);
          if (r0 == null || r1 == null) continue;
          const l = least(findLeafById(before, other)!.tileId);
          const w = r1.width - Math.min(l.width, r0.width);
          const hh = r1.height - Math.min(l.height, r0.height);
          if (w < -1e-6 || hh < -1e-6) broken.push(`seed ${seed} ${at.width}x${at.height} ${id}${under ? " (under its least at home)" : ""}${shut ? " (stayed shut)" : ""}: ${other} ends ${Math.min(w, hh).toFixed(1)} px under what it was owed`);
        }
        checked++;
      }
    }
    // The shape is there: enough cases where the pinned pane was under its least size before the collapse.
    expect(checked).toBeGreaterThan(900);
    expect(underLeast).toBeGreaterThan(200);
    expect(underLeastAndShort).toBeGreaterThan(50);
    expect(broken).toEqual([]);
  });

  it("changing a collapsed pane's restore size changes no drop's refusal", () => {
    let checked = 0;
    for (const { tree } of goldenTrees().slice(0, 30)) {
      const ids = readLeafNodeIds(tree);
      const collapsed = ids[0]!;
      const small = setLeafCollapsed(tree, collapsed, true, BAR);
      const restore = findLeafById(small, collapsed);
      if (restore?.collapsed !== true) continue;
      // A restore size larger than any stage, both ways: the size it would open at, which no drop looks ahead to.
      const huge: TilingPaneSizing = { width: "static", widthPx: 5000, height: "static", heightPx: 5000 };
      const big: TilingLayoutNode = JSON.parse(JSON.stringify(small).replace(`"id":"${collapsed}","tileId"`, `"id":"${collapsed}","collapsedRestore":${JSON.stringify(huge)},"tileId"`)) as TilingLayoutNode;
      expect(findLeafById(big, collapsed)?.collapsedRestore).toBeDefined();
      for (const source of ids.slice(1, 3)) {
        const a = createLayoutTilingDrag({ layout: small, sourceLeafId: source, container: AREAS[2]!, config: CONFIGS.default! });
        const b = createLayoutTilingDrag({ layout: big, sourceLeafId: source, container: AREAS[2]!, config: CONFIGS.default! });
        if (a == null || b == null) continue;
        for (const at of a.base.layout.keys()) {
          for (const place of [{ kind: "swap" as const, at }, { kind: "beside" as const, at, side: "top" as const }, { kind: "beside" as const, at, side: "left" as const }]) {
            expect(b.after(place).refusal).toEqual(a.after(place).refusal);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});
