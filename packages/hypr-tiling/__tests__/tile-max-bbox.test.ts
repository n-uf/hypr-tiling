/**
 * Property tests for live per-tile maximum bounding boxes (`TilingTile.maxBBoxPx`
 * and unified `TilingTileSizingSource`):
 *
 * - **H-C1, live `TilingTile.maxBBoxPx`, tab groups, off-tree purity, and `layoutsEquivalent`:**
 *   1. `resolveLayoutGeometry`, `resolveLeafRects`, `resolveFoldPlan`, `layoutSplitDecisions`,
 *      `expandLeafToFit`, and `createLayoutTilingDrag` enforce `TilingTile.maxBBoxPx` along
 *      splits without mutating `TilingLayoutNode` or writing `maxBBoxPx` onto any leaf.
 *   2. User sizes smaller than the cap are preserved; growing the container stops a capped pane
 *      at its cap and routes surplus to flexible siblings; both-sides capped splits with surplus
 *      keep zero holes and give both panes `>= cap`.
 *   3. Tab groups aggregate `maxBBoxPx` by `Math.max` per dimension across all members
 *      (uncapped = `Infinity`), remaining invariant to `activeMemberId` tab switches, while
 *      still registering each member's own cap under `member.tileId` for torn tabs.
 *   4. Minimums (`minBBoxPx`, split/fold/config floors) and explicit static/collapsed pins
 *      always win over `maxBBoxPx` under both `resizeFloor: "chrome"` and `"body"`.
 *   5. Invalid values (`undefined`, `0`, negative, `NaN`, `±Infinity`) read as uncapped.
 *   6. `TilingTileSizingSource` accepts `{ id, minBBoxPx }`, `{ id, maxBBoxPx }`, `TilingTile[]`,
 *      and `Map<string, TilingTile>` identically (with `TilingTileMinBBoxSource` as alias).
 *   7. `layoutsEquivalent` with live `tiles` (`maxBBoxPx`) distinguishes two different stored
 *      ratios clamped identically by `maxBBoxPx` (`false`), while a clean default tree with
 *      `maxBBoxPx` matches itself (`true`).
 *   Floors: >= 100 generated layouts, >= 25 tab-group switches, >= 25 `maxBBoxPx < minBBoxPx`
 *   under `"chrome"` and `"body"`, >= 25 invalid values, >= 20 `layoutsEquivalent` pairs.
 *
 * - **H-C2 (engine), anti-ratcheting `normalizeLayout` / `repairRatios` & fill slack:**
 *   1. `normalizeLayout` / `repairRatios` on a clean `{ ratio: 0.5 }` tree with capped tile(s)
 *      returns the exact same tree reference (`===`) and `assertLayoutIntegrity(...).ok === true`.
 *   2. Wide -> narrow -> wide resize cycles with unrelated divider commits and `normalizeLayout`
 *      never ratchet untouched capped splits' stored ratios.
 *   3. `measureLayoutFillSlackPx` stays `0` even when both sides of a split are capped with
 *      surplus (`capA + capB < room`).
 *   Floors: >= 30 wide->narrow->wide resize cycles with unrelated divider commits, >= 20
 *   both-capped splits checked by `measureLayoutFillSlackPx`.
 */
import { describe, expect, it } from "@jest/globals";
import { expandLeafToFit } from "../engine/expand";
import { foldLayoutKeptSplitsOf } from "../engine/fold-layout";
import { resolveFoldPlan } from "../engine/fold-plan";
import { layoutsEquivalent } from "../engine/layout-equivalence";
import {
  assertLayoutIntegrity,
  measureLayoutFillSlackPx,
  normalizeLayout,
  repairRatios,
} from "../engine/layout-normalize";
import {
  layoutSplitDecisions,
  resolveLayoutGeometry,
  resolveLeafRects,
  splitDecisionSides,
} from "../engine/leaf-geometry";
import { paneMaxSize, tileSizingKeyForLayout } from "../engine/least-size";
import { setLeafCollapsed, updateSplitRatio } from "../engine/state";
import { createLayoutTilingDrag } from "../engine/tiling-drag-tree";
import type {
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingSplitAxis,
  TilingSplitNode,
  TilingTile,
  TilingTileMinBBoxSource,
  TilingTileSizingSource,
} from "../react/types";
import { seeded } from "./golden/cases";

type Random = () => number;

const pick = <T,>(random: Random, values: ReadonlyArray<T>): T =>
  values[Math.floor(random() * values.length)]!;

const leaf = (id: string, more: Partial<TilingLeafNode> = {}): TilingLeafNode => ({
  kind: "leaf",
  id,
  tileId: id,
  ...more,
});

const INVALID_VALUES: ReadonlyArray<number | undefined> = [
  undefined,
  0,
  -1,
  -120,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
];

function collectLeaves(node: TilingLayoutNode, out: TilingLeafNode[] = []): TilingLeafNode[] {
  if (node.kind === "leaf") {
    out.push(node);
  } else if (node.kind === "group") {
    for (const member of node.members) out.push(member);
  } else {
    collectLeaves(node.first, out);
    collectLeaves(node.second, out);
  }
  return out;
}

function cloneWithPrefix(node: TilingLayoutNode, prefix: string): TilingLayoutNode {
  if (node.kind === "leaf") {
    return { ...node, id: `${prefix}-${node.id}` };
  }
  if (node.kind === "group") {
    return {
      ...node,
      id: `${prefix}-${node.id}`,
      activeMemberId: `${prefix}-${node.activeMemberId}`,
      members: node.members.map((member) => ({ ...member, id: `${prefix}-${member.id}` })),
    };
  }
  return {
    ...node,
    id: `${prefix}-${node.id}`,
    first: cloneWithPrefix(node.first, prefix),
    second: cloneWithPrefix(node.second, prefix),
  };
}

function findSplitById(node: TilingLayoutNode, splitId: string): TilingSplitNode | null {
  if (node.kind !== "split") return null;
  if (node.id === splitId) return node;
  return findSplitById(node.first, splitId) ?? findSplitById(node.second, splitId);
}

describe("H-C1: live TilingTile.maxBBoxPx, tab groups, off-tree purity, and layoutsEquivalent", () => {
  it("enforces maxBBoxPx across generated layouts, folds, pins, minimums, and invalid values with coverage floors", () => {
    const random: Random = seeded(202612107);
    const counts = {
      layouts: 0,
      singleCapActive: 0,
      userSmallerPreserved: 0,
      bothCappedSurplus: 0,
      maxBelowMinChrome: 0,
      maxBelowMinBody: 0,
      invalidValues: 0,
      staticPinWins: 0,
      foldedWithCap: 0,
      sourceEquivalence: 0,
    };

    for (let i = 0; i < 120; i += 1) {
      counts.layouts += 1;
      const axis: TilingSplitAxis = i % 2 === 0 ? "horizontal" : "vertical";
      const dim = axis === "horizontal" ? "width" : "height";
      const key = axis === "horizontal" ? "widthPx" : "heightPx";
      const gap = (i % 3) * 4;
      const handle = (i % 2) * 2;
      const gutter = gap + handle;
      const containerW = 1000 + (i % 5) * 100;
      const containerH = 800 + (i % 4) * 100;
      const container = { x: 0, y: 0, width: containerW, height: containerH };
      const extent = axis === "horizontal" ? containerW : containerH;
      const room = extent - gutter;

      const config: TilingLayoutConfig = {
        gapPx: gap,
        handleSizePx: handle,
        minPaneSizePx: 80,
        collapsedExtentPx: 36,
        resizeFloor: i % 2 === 0 ? "chrome" : "body",
      };

      const capA = 140 + Math.floor(random() * 140);
      const tree: TilingSplitNode = {
        kind: "split",
        id: `root-${i}`,
        axis,
        ratio: i % 5 === 0 ? 0.1 : 0.5,
        first: leaf("A"),
        second: leaf("B"),
      };
      const snapshotBefore = JSON.stringify(tree);

      const tilesArray: TilingTile[] = [
        { id: "A", title: "A", maxBBoxPx: { [key]: capA } },
        { id: "B", title: "B" },
      ];
      const tilesMap = new Map<string, TilingTile>(tilesArray.map((tile) => [tile.id, tile]));
      const structuralArray: TilingTileSizingSource = [{ id: "A", maxBBoxPx: { [key]: capA } }, { id: "B" }];
      // eslint-disable-next-line @typescript-eslint/no-deprecated -- intentionally tests the backwards-compatible alias
      const aliasSource: TilingTileMinBBoxSource = structuralArray;

      const geomArr = resolveLayoutGeometry(tree, container, config, tilesArray);
      const geomMap = resolveLayoutGeometry(tree, container, config, tilesMap);
      const rectsStruct = resolveLeafRects(tree, container, config, aliasSource);
      const decisions = layoutSplitDecisions(tree, container, config, tilesArray);
      const sides = splitDecisionSides(tree, config, tilesArray);

      // Off-tree purity: never mutates input tree or attaches maxBBoxPx to any leaf.
      expect(JSON.stringify(tree)).toBe(snapshotBefore);
      for (const l of collectLeaves(tree)) {
        expect("maxBBoxPx" in l).toBe(false);
      }

      // Source shape equivalence: TilingTile[], Map<string, TilingTile>, TilingTileSizingSource, TilingTileMinBBoxSource.
      expect(geomArr.leaves.get("A")).toEqual(geomMap.leaves.get("A"));
      expect(geomArr.leaves.get("B")).toEqual(geomMap.leaves.get("B"));
      expect(rectsStruct.get("A")).toEqual(geomArr.leaves.get("A"));
      expect(rectsStruct.get("B")).toEqual(geomArr.leaves.get("B"));
      counts.sourceEquivalence += 1;

      const rectA = geomArr.leaves.get("A")!;
      const rectB = geomArr.leaves.get("B")!;
      const sizeA = rectA[dim];
      const sizeB = rectB[dim];

      // Zero hole invariant.
      expect(Math.abs(sizeA + sizeB + gutter - extent)).toBeLessThan(1e-6);
      expect(sides.a.max).toBe(capA);
      expect(sides.b.max).toBeUndefined();
      expect(decisions.get(tree.id)?.divider).toBe(true);

      if (tree.ratio === 0.1 && extent * 0.1 - gutter / 2 < capA) {
        // User ratio smaller than cap is preserved untouched (above floor).
        const uncapped = resolveLeafRects(tree, container, config);
        expect(Math.abs(sizeA - uncapped.get("A")![dim])).toBeLessThan(1e-6);
        counts.userSmallerPreserved += 1;
      } else {
        // Cap stops A at capA and routes surplus to B.
        expect(Math.abs(sizeA - capA)).toBeLessThan(1e-6);
        expect(Math.abs(sizeB - (room - capA))).toBeLessThan(1e-6);
        counts.singleCapActive += 1;
      }

      // Both-sides capped with surplus: zero holes, both >= cap, divider usable.
      if (i % 4 === 0) {
        const capB = 160 + Math.floor(random() * 100);
        const bothTiles: TilingTileSizingSource = [
          { id: "A", maxBBoxPx: { [key]: capA } },
          { id: "B", maxBBoxPx: { [key]: capB } },
        ];
        const bothRects = resolveLeafRects(tree, container, config, bothTiles);
        const aLen = bothRects.get("A")![dim];
        const bLen = bothRects.get("B")![dim];
        expect(aLen).toBeGreaterThanOrEqual(capA - 1e-6);
        expect(bLen).toBeGreaterThanOrEqual(capB - 1e-6);
        expect(Math.abs(aLen + bLen + gutter - extent)).toBeLessThan(1e-6);
        expect(measureLayoutFillSlackPx(tree, { containerWidthPx: containerW, containerHeightPx: containerH, config, tiles: bothTiles })).toBeLessThan(1e-6);
        counts.bothCappedSurplus += 1;
      }

      // maxBBoxPx < minBBoxPx: floor / least always wins under both "chrome" and "body".
      if (i % 3 === 0) {
        const minPx = 220 + (i % 4) * 20;
        const smallerCapPx = 110 + (i % 3) * 10;
        const conflictTiles: TilingTileSizingSource = [
          { id: "A", minBBoxPx: { [key]: minPx }, maxBBoxPx: { [key]: smallerCapPx } },
          { id: "B" },
        ];
        for (const resizeFloor of ["chrome", "body"] as const) {
          const rfConfig: TilingLayoutConfig = { ...config, resizeFloor };
          const r = resolveLeafRects({ ...tree, ratio: 0.5 }, container, rfConfig, conflictTiles);
          expect(r.get("A")![dim]).toBeGreaterThanOrEqual(minPx - 1e-6);
          if (resizeFloor === "chrome") counts.maxBelowMinChrome += 1;
          else counts.maxBelowMinBody += 1;
        }
      }

      // Invalid values read identically to uncapped.
      if (i % 3 === 1) {
        const badW = pick(random, INVALID_VALUES);
        const badH = pick(random, INVALID_VALUES);
        const invalidTiles: TilingTileSizingSource = [
          { id: "A", maxBBoxPx: { widthPx: badW, heightPx: badH } },
          { id: "B", maxBBoxPx: { widthPx: pick(random, INVALID_VALUES), heightPx: pick(random, INVALID_VALUES) } },
        ];
        expect(paneMaxSize(tree, invalidTiles)).toBeUndefined();
        expect(tileSizingKeyForLayout(tree, invalidTiles)).toBe("");
        expect(resolveLeafRects(tree, container, config, invalidTiles)).toEqual(resolveLeafRects(tree, container, config));
        counts.invalidValues += 1;
      }

      // Static pin wins over maxBBoxPx inside its own split; pinned child routes surplus outward.
      if (i % 5 === 1) {
        const pinPx = 320;
        const smallCap = 140;
        const pinnedTree: TilingSplitNode = {
          kind: "split",
          id: `pin-root-${i}`,
          axis,
          ratio: 0.5,
          first: leaf("A", { sizing: { [dim]: "static", [key]: pinPx } }),
          second: leaf("B"),
        };
        const pinTiles: TilingTileSizingSource = [{ id: "A", maxBBoxPx: { [key]: smallCap } }, { id: "B" }];
        const pinRects = resolveLeafRects(pinnedTree, container, config, pinTiles);
        expect(Math.abs(pinRects.get("A")![dim] - pinPx)).toBeLessThan(1e-6);
        counts.staticPinWins += 1;
      }

      // Folding with maxBBoxPx: never increases folds, kept splits obey max and forward caps into TilingKeptSplit.
      if (i % 4 === 2) {
        const foldMinPx = 140;
        const foldConfig: TilingLayoutConfig = {
          ...config,
          fold: { minPanePx: foldMinPx, spineSizePx: 36 },
        };
        const planUncapped = resolveFoldPlan(tree, container, foldConfig, "A");
        const planCapped = resolveFoldPlan(tree, container, foldConfig, "A", [], tilesArray);
        expect(planCapped.folds.length).toBeLessThanOrEqual(planUncapped.folds.length);
        expect(planCapped.leaves.size).toBeGreaterThanOrEqual(planUncapped.leaves.size);
        if (planCapped.folds.length === 0) {
          expect(planCapped.leaves.get("A")![dim]).toBeCloseTo(Math.max(sizeA, foldMinPx), 5);
          const kept = foldLayoutKeptSplitsOf(planCapped);
          expect(kept?.get(tree.id)?.a.max).toBe(capA);
        }
        counts.foldedWithCap += 1;
      }
    }

    expect(counts.layouts).toBeGreaterThanOrEqual(100);
    expect(counts.singleCapActive).toBeGreaterThanOrEqual(40);
    expect(counts.userSmallerPreserved).toBeGreaterThanOrEqual(10);
    expect(counts.bothCappedSurplus).toBeGreaterThanOrEqual(20);
    expect(counts.maxBelowMinChrome).toBeGreaterThanOrEqual(25);
    expect(counts.maxBelowMinBody).toBeGreaterThanOrEqual(25);
    expect(counts.invalidValues).toBeGreaterThanOrEqual(25);
    expect(counts.staticPinWins).toBeGreaterThanOrEqual(20);
    expect(counts.foldedWithCap).toBeGreaterThanOrEqual(20);
    expect(counts.sourceEquivalence).toBeGreaterThanOrEqual(100);
  });

  it("aggregates tab-group maxBBoxPx via Math.max across all members (uncapped = Infinity) and stays invariant to tab switches", () => {
    const random: Random = seeded(202612108);
    const config: TilingLayoutConfig = { gapPx: 6, handleSizePx: 4, minPaneSizePx: 80, collapsedExtentPx: 36 };
    const container = { x: 0, y: 0, width: 1000, height: 800 };
    let switchCount = 0;
    let mixedGroupCount = 0;
    let allCappedGroupCount = 0;

    for (let i = 0; i < 40; i += 1) {
      const axis: TilingSplitAxis = i % 2 === 0 ? "horizontal" : "vertical";
      const dim = axis === "horizontal" ? "width" : "height";
      const key = axis === "horizontal" ? "widthPx" : "heightPx";
      const mixed = i % 2 === 0;
      const cap1 = 150 + Math.floor(random() * 80);
      const cap2 = 240 + Math.floor(random() * 90);
      const cap3 = 180 + Math.floor(random() * 70);

      const m1 = leaf("m1");
      const m2 = leaf("m2");
      const m3 = leaf("m3");
      const tiles: TilingTileSizingSource = mixed
        ? [
            { id: "m1", maxBBoxPx: { [key]: cap1 } },
            { id: "m2" }, // uncapped -> Infinity!
            { id: "m3", maxBBoxPx: { [key]: cap3 } },
            { id: "B" },
          ]
        : [
            { id: "m1", maxBBoxPx: { [key]: cap1 } },
            { id: "m2", maxBBoxPx: { [key]: cap2 } },
            { id: "m3", maxBBoxPx: { [key]: cap3 } },
            { id: "B" },
          ];

      const makeLayout = (activeMemberId: string): TilingSplitNode => ({
        kind: "split",
        id: "root",
        axis,
        ratio: 0.5,
        first: {
          kind: "group",
          id: "g1",
          activeMemberId,
          members: [m1, m2, m3],
        } satisfies TilingGroupNode,
        second: leaf("B"),
      });

      const layouts = ["m1", "m2", "m3"].map(makeLayout);
      const rects = layouts.map((l) => resolveLeafRects(l, container, config, tiles));
      const bSizes = rects.map((r) => r.get("B")![dim]);
      const groupSizes = [
        rects[0]!.get("m1")![dim],
        rects[1]!.get("m2")![dim],
        rects[2]!.get("m3")![dim],
      ];

      // Switching active tab NEVER jumps the split boundary!
      expect(groupSizes[0]).toBeCloseTo(groupSizes[1]!, 6);
      expect(groupSizes[1]).toBeCloseTo(groupSizes[2]!, 6);
      expect(bSizes[0]).toBeCloseTo(bSizes[1]!, 6);
      expect(bSizes[1]).toBeCloseTo(bSizes[2]!, 6);
      switchCount += 2;

      const maxFn = paneMaxSize(layouts[0]!, tiles);
      if (mixed) {
        // Mixed capped + uncapped group is uncapped (Math.max(..., Infinity) = Infinity).
        const uncappedRects = resolveLeafRects(layouts[0]!, container, config);
        expect(groupSizes[0]).toBeCloseTo(uncappedRects.get("m1")![dim], 6);
        expect(maxFn?.("m1", { pane: "m1" })).toBeUndefined();
        // Hidden capped member m3 still registers its own cap for torn tabs.
        expect(maxFn?.("m3", { pane: "m3" })?.[dim]).toBe(cap3);
        mixedGroupCount += 1;
      } else {
        // All-capped group uses Math.max across all members.
        const expectedMax = Math.max(cap1, cap2, cap3);
        expect(groupSizes[0]).toBeCloseTo(expectedMax, 6);
        expect(maxFn?.("m1", { pane: "m1" })?.[dim]).toBe(expectedMax);
        // Inactive members keep their individual caps for torn tabs.
        expect(maxFn?.("m2", { pane: "m2" })?.[dim]).toBe(cap2);
        expect(maxFn?.("m3", { pane: "m3" })?.[dim]).toBe(cap3);
        allCappedGroupCount += 1;
      }
    }

    expect(switchCount).toBeGreaterThanOrEqual(25);
    expect(mixedGroupCount).toBeGreaterThanOrEqual(15);
    expect(allCappedGroupCount).toBeGreaterThanOrEqual(15);
  });

  it("distinguishes differently stored ratios clamped identically by maxBBoxPx in layoutsEquivalent while matching clean trees against themselves", () => {
    const config: TilingLayoutConfig = { gapPx: 6, handleSizePx: 4, minPaneSizePx: 80, collapsedExtentPx: 36 };
    const container = { width: 1000, height: 800 };
    let distinguishedCount = 0;
    let selfMatchCount = 0;

    for (let i = 0; i < 25; i += 1) {
      const axis: TilingSplitAxis = i % 2 === 0 ? "horizontal" : "vertical";
      const key = axis === "horizontal" ? "widthPx" : "heightPx";
      const cap = 140 + (i % 5) * 15;
      const tiles: TilingTileSizingSource = [
        { id: "A", maxBBoxPx: { [key]: cap } },
        { id: "B" },
      ];
      const r1 = 0.4 + (i % 3) * 0.05;
      const r2 = 0.7 + (i % 3) * 0.05;
      const tree1: TilingSplitNode = { kind: "split", id: "s1", axis, ratio: r1, first: leaf("A"), second: leaf("B") };
      const tree2: TilingSplitNode = { kind: "split", id: "s2", axis, ratio: r2, first: leaf("A"), second: leaf("B") };

      // Both trees draw the exact same rects because both r1 and r2 exceed cap!
      const drawn1 = resolveLeafRects(tree1, { x: 0, y: 0, ...container }, config, tiles);
      const drawn2 = resolveLeafRects(tree2, { x: 0, y: 0, ...container }, config, tiles);
      expect(drawn1.get("A")).toEqual(drawn2.get("A"));
      expect(drawn1.get("B")).toEqual(drawn2.get("B"));

      // Yet layoutsEquivalent MUST distinguish them because their stored ratios differ!
      expect(layoutsEquivalent(tree1, tree2, { container, config, tiles })).toBe(false);
      distinguishedCount += 1;

      // Meanwhile, a clean default tree with maxBBoxPx matches a fresh clone with different node ids.
      const defaultTree: TilingSplitNode = { kind: "split", id: "def", axis, ratio: 0.5, first: leaf("A"), second: leaf("B") };
      const clonedDefault = cloneWithPrefix(defaultTree, "copy");
      expect(layoutsEquivalent(defaultTree, clonedDefault, { container, config, tiles })).toBe(true);
      selfMatchCount += 1;
    }

    expect(distinguishedCount).toBeGreaterThanOrEqual(20);
    expect(selfMatchCount).toBeGreaterThanOrEqual(20);
  });

  it("wires maxBBoxPx through expandLeafToFit and createLayoutTilingDrag without writing caps onto leaves", () => {
    const config: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 60, collapsedExtentPx: 36 };
    const base: TilingSplitNode = {
      kind: "split",
      id: "root",
      axis: "vertical",
      ratio: 0.5,
      first: leaf("A"),
      second: leaf("B"),
    };
    const tiles: TilingTileSizingSource = [
      { id: "A", maxBBoxPx: { heightPx: 140 } },
      { id: "B" },
    ];

    // Collapsed A expands under maxBBoxPx without throwing or ratcheting root.ratio.
    const collapsed = setLeafCollapsed(base, "A", true, 36);
    const expanded = expandLeafToFit(collapsed, "A", { x: 0, y: 0, width: 1000, height: 800 }, config, 36, tiles);
    expect(expanded.short).toBeNull();
    expect(findSplitById(expanded.layout, "root")?.ratio).toBe(0.5);
    const rects = resolveLeafRects(expanded.layout, { x: 0, y: 0, width: 1000, height: 800 }, config, tiles);
    expect(rects.get("A")?.height).toBeCloseTo(140, 5);
    expect(rects.get("B")?.height).toBeCloseTo(660, 5);

    // Drag honors maxBBoxPx in its lift and landing layout.
    const drag = createLayoutTilingDrag({
      layout: base,
      sourceLeafId: "B",
      container: { width: 1000, height: 800 },
      config,
      tiles,
    });
    expect(drag).not.toBeNull();
    expect(drag!.lift.layout.get("A")?.height).toBeCloseTo(140, 5);
    expect(drag!.lift.layout.get("B")?.height).toBeCloseTo(660, 5);
  });
});

describe("H-C2 (engine): anti-ratcheting normalizeLayout / repairRatios and zero fill slack", () => {
  it("keeps repairRatios cap-free across wide -> narrow -> wide cycles with unrelated commits and keeps clean 0.5 trees integrity-ok", () => {
    const random: Random = seeded(202612109);
    const config: TilingLayoutConfig = { gapPx: 6, handleSizePx: 4, minPaneSizePx: 80, collapsedExtentPx: 36 };
    let cycles = 0;

    for (let i = 0; i < 36; i += 1) {
      const capH = 120 + Math.floor(random() * 60);
      const wideH = 1200 + Math.floor(random() * 400);
      const narrowH = 360 + Math.floor(random() * 120);
      const width = 1000;

      // Top KPI bar (capped height) above bottom horizontal split (left | right).
      const cleanTree: TilingSplitNode = {
        kind: "split",
        id: "root",
        axis: "vertical",
        ratio: 0.5,
        first: leaf("kpi"),
        second: {
          kind: "split",
          id: "bottom",
          axis: "horizontal",
          ratio: 0.5,
          first: leaf("chart"),
          second: leaf("table"),
        },
      };
      const tiles: TilingTileSizingSource = [
        { id: "kpi", maxBBoxPx: { heightPx: capH } },
        { id: "chart" },
        { id: "table" },
      ];

      // 1. Clean default { ratio: 0.5 } tree with capped tile is integrity-ok and returns same reference.
      const reportWide = assertLayoutIntegrity(cleanTree, {
        containerWidthPx: width,
        containerHeightPx: wideH,
        config,
        expectedTileIds: ["kpi", "chart", "table"],
        tiles,
      });
      expect(reportWide.ok).toBe(true);
      expect(reportWide.requiresRepair).toBe(false);
      expect(
        normalizeLayout(cleanTree, {
          containerWidthPx: width,
          containerHeightPx: wideH,
          config,
          expectedTileIds: ["kpi", "chart", "table"],
          tiles,
        }),
      ).toBe(cleanTree);
      expect(repairRatios(cleanTree, width, wideH, config, undefined, tiles).tree).toBe(cleanTree);

      // 2. Unrelated divider edit on bottom split + normalizeLayout at wide desktop size.
      const editedRatio = 0.35 + (i % 5) * 0.05;
      const afterUnrelatedEdit = updateSplitRatio(cleanTree, "bottom", editedRatio);
      const afterWideNorm = normalizeLayout(afterUnrelatedEdit, {
        containerWidthPx: width,
        containerHeightPx: wideH,
        config,
        expectedTileIds: ["kpi", "chart", "table"],
        tiles,
      });
      // Untouched capped root split MUST NOT ratchet from 0.5 down to capH / wideH!
      expect(findSplitById(afterWideNorm, "root")?.ratio).toBe(0.5);

      // 3. Shrink viewport to narrow -> normalize -> grow back to wide.
      const afterNarrowNorm = normalizeLayout(afterWideNorm, {
        containerWidthPx: width,
        containerHeightPx: narrowH,
        config,
        expectedTileIds: ["kpi", "chart", "table"],
        tiles,
      });
      expect(findSplitById(afterNarrowNorm, "root")?.ratio).toBe(0.5);
      // At narrowH (~360..480), kpi must NOT be crushed to ~35px (which ratcheting would cause):
      // it gets min(capH, 0.5 * narrowH - gutter/2) = capH!
      const narrowRects = resolveLeafRects(afterNarrowNorm, { x: 0, y: 0, width, height: narrowH }, config, tiles);
      expect(narrowRects.get("kpi")!.height).toBeCloseTo(Math.min(capH, (narrowH - 10) * 0.5), 5);

      const afterBackToWide = normalizeLayout(afterNarrowNorm, {
        containerWidthPx: width,
        containerHeightPx: wideH,
        config,
        expectedTileIds: ["kpi", "chart", "table"],
        tiles,
      });
      expect(findSplitById(afterBackToWide, "root")?.ratio).toBe(0.5);
      const wideRects = resolveLeafRects(afterBackToWide, { x: 0, y: 0, width, height: wideH }, config, tiles);
      expect(wideRects.get("kpi")!.height).toBeCloseTo(capH, 5);
      cycles += 1;
    }

    expect(cycles).toBeGreaterThanOrEqual(30);
  });

  it("reports zero fill slack on both-sides capped splits with surplus", () => {
    const random: Random = seeded(202612110);
    const config: TilingLayoutConfig = { gapPx: 6, handleSizePx: 4, minPaneSizePx: 60, collapsedExtentPx: 36 };
    let checked = 0;

    for (let i = 0; i < 24; i += 1) {
      const axis: TilingSplitAxis = i % 2 === 0 ? "horizontal" : "vertical";
      const key = axis === "horizontal" ? "widthPx" : "heightPx";
      const capA = 100 + Math.floor(random() * 120);
      const capB = 100 + Math.floor(random() * 120);
      const ratio = 0.1 + random() * 0.8;
      const tree: TilingSplitNode = {
        kind: "split",
        id: `both-${i}`,
        axis,
        ratio,
        first: leaf("A"),
        second: leaf("B"),
      };
      const tiles: TilingTileSizingSource = [
        { id: "A", maxBBoxPx: { [key]: capA } },
        { id: "B", maxBBoxPx: { [key]: capB } },
      ];
      const slack = measureLayoutFillSlackPx(tree, {
        containerWidthPx: 1200,
        containerHeightPx: 900,
        config,
        tiles,
      });
      expect(slack).toBeLessThan(1e-6);
      checked += 1;
    }

    expect(checked).toBeGreaterThanOrEqual(20);
  });
});
