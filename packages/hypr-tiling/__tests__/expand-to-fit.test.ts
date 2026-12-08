/**
 * Expanding a collapsed pane is a change like a drop, laid out by placement's `layOutChange` (`expandLeafToFit`):
 *
 * **An expand breaks no pane and wastes no room.** After an expand, no other pane is under what it was owed; the pane
 * has the smaller of the size it aimed for and the room left when every other pane is at what it is owed; where that
 * is under its least size the report names it with those two numbers; where it is no more than its title bar the pane
 * is still collapsed. Changing a collapsed pane's restore size changes no drop's refusal. The golden sweep checks the
 * first half on every tree; the room used is checked case by case (room beside the pane, up the tree, cramped, and
 * several panes opened as one change), where the room left is known.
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
const CONFIG: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 96 };

const leaf = (id: string, sizing?: TilingPaneSizing): TilingLeafNode => (sizing == null ? { kind: "leaf", id, tileId: id } : { kind: "leaf", id, tileId: id, sizing });
const v = (id: string, ratio: number, first: TilingLayoutNode, second: TilingLayoutNode): TilingLayoutNode => ({ kind: "split", id, axis: "vertical", ratio, first, second });
const area = (height: number): TilingRect => ({ x: 0, y: 0, width: 400, height });

/** A over B over C, a third each, with A collapsed along height. */
const stack = (aSizing?: TilingPaneSizing): TilingLayoutNode => setLeafCollapsed(v("s0", 1 / 3, leaf("A", aSizing), v("s1", 0.5, leaf("B"), leaf("C"))), "A", true, BAR);

const heightOf = (layout: TilingLayoutNode, id: string, height: number): number => resolveLeafRects(layout, area(height), CONFIG).get(id)!.height;

describe("an expand with room opens the pane at the size it aims for", () => {
  it("its place's share, with no report", () => {
    const { layout, short } = expandLeafToFit(stack(), "A", area(800), CONFIG, BAR);
    expect(short).toBeNull();
    expect(findLeafById(layout, "A")?.collapsed).toBeUndefined();
    expect(heightOf(layout, "A", 800)).toBeCloseTo(800 / 3, 6);
  });
});

describe("collapse then expand is home", () => {
  it("with nothing changed between, the layout comes back as it was: a 180 px pane opens at 180, not at its 96 px least size", () => {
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
});

describe("an expand short of room", () => {
  it("opens at what is left once the others are at what they are owed, and reports what it needs and gets", () => {
    // 250 px: B and C are owed 96 each, so A gets 58, under its 96 px least height.
    const { layout, short } = expandLeafToFit(stack(), "A", area(250), CONFIG, BAR);
    expect(findLeafById(layout, "A")?.collapsed).toBeUndefined();
    expect(heightOf(layout, "A", 250)).toBeCloseTo(58, 6);
    expect(heightOf(layout, "B", 250)).toBeGreaterThanOrEqual(96 - 1e-6);
    expect(heightOf(layout, "C", 250)).toBeGreaterThanOrEqual(96 - 1e-6);
    expect(short).toEqual({ code: "fit", pane: "A", dimension: "height", needs: 96, gets: expect.closeTo(58, 6) });
  });

  it("stays collapsed where it would get no more than its title bar, with the same report", () => {
    // 210 px: B and C are 91 px now, owed that; A would get 28, its title bar.
    const before = stack();
    const { layout, short } = expandLeafToFit(before, "A", area(210), CONFIG, BAR);
    expect(layout).toBe(before);
    expect(short).toEqual({ code: "fit", pane: "A", dimension: "height", needs: 96, gets: expect.closeTo(BAR, 6) });
  });

  it("a pinned pane opens at the largest pin that leaves the others what they are owed", () => {
    // Its 200 px pin would leave B and C 50 px each; it opens at about 300 - 2 × 96 = 108.
    const { layout, short } = expandLeafToFit(stack({ height: "static", heightPx: 200 }), "A", area(300), CONFIG, BAR);
    const a = heightOf(layout, "A", 300);
    expect(a).toBeGreaterThan(108 - 0.5 - 1e-6);
    expect(a).toBeLessThanOrEqual(108 + 1e-6);
    expect(heightOf(layout, "B", 300)).toBeGreaterThanOrEqual(96 - 1e-6);
    expect(short).toBeNull();
  });

  it("panes up the tree give way too, not only those beside it", () => {
    // band over (A over log): 400 px, a half each. log's box is 150 high, so beside it A has 50 px left; the band,
    // up the tree, has 104 px past its 96 px least height. A opens at its least size, with no report.
    const log: TilingLeafNode = { kind: "leaf", id: "log", tileId: "log", minBBoxPx: { heightPx: 150 } };
    const before = setLeafCollapsed(v("root", 0.5, leaf("band"), v("pair", 0.5, leaf("A"), log)), "A", true, BAR);
    const { layout, short } = expandLeafToFit(before, "A", area(400), CONFIG, BAR);
    expect(short).toBeNull();
    expect(findLeafById(layout, "A")?.collapsed).toBeUndefined();
    expect(heightOf(layout, "A", 400)).toBeGreaterThanOrEqual(96 - 1e-6);
    expect(heightOf(layout, "log", 400)).toBeGreaterThanOrEqual(150 - 1e-6);
    expect(heightOf(layout, "band", 400)).toBeGreaterThanOrEqual(96 - 1e-6);
  });

  it("short of room, it opens at what is left once the panes up the tree are at what they are owed too", () => {
    // band over (A over log): 400 px, a half each. Both boxes are 170 high: beside it A has 30 px left; with the band
    // giving way its 30 px past its box, A gets about 60, under its 96 px least height, and the report says so.
    const box = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: id, minBBoxPx: { heightPx: 170 } });
    const before = setLeafCollapsed(v("root", 0.5, box("band"), v("pair", 0.5, leaf("A"), box("log"))), "A", true, BAR);
    const { layout, short } = expandLeafToFit(before, "A", area(400), CONFIG, BAR);
    expect(findLeafById(layout, "A")?.collapsed).toBeUndefined();
    const a = heightOf(layout, "A", 400);
    expect(a).toBeGreaterThan(60 - 0.5 - 1e-6);
    expect(a).toBeLessThanOrEqual(60 + 1e-6);
    expect(heightOf(layout, "band", 400)).toBeGreaterThanOrEqual(170 - 1e-6);
    expect(heightOf(layout, "log", 400)).toBeGreaterThanOrEqual(170 - 1e-6);
    expect(short).toEqual({ code: "fit", pane: "A", dimension: "height", needs: 96, gets: expect.closeTo(a, 6) });
  });

  it("two collapsed panes opened as one change are laid out by the one expand: the pane above gives way to both", () => {
    // B over (X beside Y), both collapsed along the width; the pair is 79 px high, under its 96 px floor. Opened
    // together, the pair takes 96 from B (owed its floor, and far above it); opening them by hand leaves 79.
    const config: TilingLayoutConfig = { gapPx: 6, handleSizePx: 4, minPaneSizePx: 96 };
    const at: TilingRect = { x: 0, y: 0, width: 390, height: 844 };
    const pair: TilingLayoutNode = { kind: "split", id: "pair", axis: "horizontal", ratio: 0.5, first: leaf("X"), second: leaf("Y") };
    const both = setLeafCollapsed(setLeafCollapsed(v("root", 0.9, leaf("B"), pair), "X", true, BAR), "Y", true, BAR);
    const { layout, short } = expandLeavesToFit(both, ["X", "Y"], at, config, BAR);
    expect(short).toEqual([]);
    expect(findLeafById(layout, "X")?.collapsed).toBeUndefined();
    expect(findLeafById(layout, "Y")?.collapsed).toBeUndefined();
    const drawn = resolveLeafRects(layout, at, config);
    expect(drawn.get("X")!.height).toBeGreaterThanOrEqual(96 - 1e-6);
    expect(drawn.get("Y")!.height).toBeGreaterThanOrEqual(96 - 1e-6);
    const byHand = setLeafCollapsed(setLeafCollapsed(both, "X", false, BAR), "Y", false, BAR);
    expect(resolveLeafRects(byHand, at, config).get("X")!.height).toBeLessThan(96 - 1);
  });

  it("two panes opened as one change are judged open together: with room for one, both open at the same share", () => {
    // X beside Y, both collapsed along the width, on 124 px: room for one at 96 beside the other's 28 bar. Judged
    // together, each gets 62 and both open (two expands in a row would open X at 96 and leave Y collapsed).
    const pair: TilingLayoutNode = { kind: "split", id: "pair", axis: "horizontal", ratio: 0.5, first: leaf("X"), second: leaf("Y") };
    const both = setLeafCollapsed(setLeafCollapsed(pair, "X", true, BAR), "Y", true, BAR);
    const at: TilingRect = { x: 0, y: 0, width: 124, height: 300 };
    const { layout, short } = expandLeavesToFit(both, ["X", "Y"], at, CONFIG, BAR);
    expect(findLeafById(layout, "X")?.collapsed).toBeUndefined();
    expect(findLeafById(layout, "Y")?.collapsed).toBeUndefined();
    const drawn = resolveLeafRects(layout, at, CONFIG);
    expect(drawn.get("X")!.width).toBeCloseTo(62, 0);
    expect(drawn.get("Y")!.width).toBeCloseTo(62, 0);
    expect(short.map((s) => s.pane).sort()).toEqual(["X", "Y"]);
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

describe("an expand breaks no pane, over the golden trees", () => {
  it("no other pane ends under what it was owed; an open pane gets more than its title bar, and its least size unless the report says what it gets; a pane that stays collapsed is reported", () => {
    let checked = 0;
    let cramped = 0;
    let stayed = 0;
    for (const { before, id, area: at, config } of expands()) {
      const { layout, short } = expandLeafToFit(before, id, at, config, BAR);
      const least = paneLeastSize(before, config);
      const was = resolveLeafRects(before, at, config);
      const now = resolveLeafRects(layout, at, config);
      for (const other of readLeafNodeIds(before)) {
        if (other === id) continue;
        const r0 = was.get(other);
        const r1 = now.get(other);
        if (r0 == null || r1 == null) continue;
        const l = least(findLeafById(before, other)!.tileId);
        expect(r1.width).toBeGreaterThanOrEqual(Math.min(l.width, r0.width) - 1e-6);
        expect(r1.height).toBeGreaterThanOrEqual(Math.min(l.height, r0.height) - 1e-6);
        expect(findLeafById(layout, other)?.collapsed).toBe(findLeafById(before, other)?.collapsed);
      }
      const open = findLeafById(layout, id)?.collapsed !== true;
      if (!open) {
        stayed++;
        expect(layout).toBe(before);
        expect(short).not.toBeNull();
      } else {
        const tile: string = findLeafById(before, id)!.tileId;
        const leafBefore = findLeafById(before, id)!;
        const dimension = leafBefore.collapsedDimension ?? "height";
        const gets: number = now.get(id)![dimension];
        expect(gets).toBeGreaterThan(least(tile)[dimension] + 1e-6);
        if (short != null) {
          cramped++;
          expect(gets).toBeCloseTo(short.gets, 6);
          expect(short.gets).toBeLessThan(short.needs);
        } else {
          expect(gets).toBeGreaterThanOrEqual(paneLeastSize(layout, config)(tile)[dimension] - 1e-6);
        }
      }
      checked++;
    }
    expect(checked).toBeGreaterThan(500);
    expect(cramped).toBeGreaterThan(0);
    expect(stayed).toBeGreaterThan(0);
  });

  it("...also with dividers set anywhere and a pinned pane under its least size before the collapse (the shape placement's 13 bad expands had)", () => {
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
      const leaf = findLeafById(before, id);
      if (leaf?.collapsed !== true) continue;
      const dimension = leaf.collapsedDimension ?? "height";
      for (let k = 0; k < 8; k++) {
        const at: TilingRect = { x: 0, y: 0, width: Math.round(160 + r() * 600), height: Math.round(120 + r() * 450) };
        const { layout, short } = expandLeafToFit(before, id, at, config, BAR);
        const least = paneLeastSize(before, config);
        const was = resolveLeafRects(before, at, config);
        const now = resolveLeafRects(layout, at, config);
        const shut = findLeafById(layout, id)?.collapsed === true;
        const was0 = resolveLeafRects(home, at, config).get(id)![dimension];
        const under = was0 < paneLeastSize(home, config)(leaf.tileId)[dimension] - 1e-6;
        if (under) underLeast++;
        if (under && short != null) underLeastAndShort++;
        for (const other of readLeafNodeIds(before)) {
          if (other === id) continue;
          const r0 = was.get(other);
          const r1 = now.get(other);
          if (r0 == null || r1 == null) continue;
          const l = least(findLeafById(before, other)!.tileId);
          const w = r1.width - Math.min(l.width, r0.width);
          const h = r1.height - Math.min(l.height, r0.height);
          if (w < -1e-6 || h < -1e-6) broken.push(`seed ${seed} ${at.width}x${at.height} ${id}${under ? " (under its least at home)" : ""}${shut ? " (stayed shut)" : ""}: ${other} ends ${Math.min(w, h).toFixed(1)} px under what it was owed`);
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
