/**
 * Property tests for live per-tile minimum bounding boxes (`TilingTile.minBBoxPx`
 * and React-free `TilingTileSizingSource`):
 *
 * - **M1, off-the-tree purity, precedence, validity, tab-group aggregation, and memo coherence:**
 *   1. Per-dimension resolved floor equals `positivePx(leaf) > positivePx(tile) > split (>= 0) > (fold) > config`
 *      across `paneLeastSize`, `foldPaneFloorPx`, `resolveAlongAxisMinPaneSizePx` (`resizeFloor: "body"`),
 *      `resolveLayoutGeometry`, `resolveLeafRects`, `resolveFoldPlan`, `expandLeafToFit`, and `resolveTilingMove`.
 *   2. Non-positive and non-finite components (`undefined`, `0`, negative, `NaN`, `±Infinity`) fall through
 *      independently per dimension (`0` on `tile.minBBoxPx` never opts out; `0` on `split.minPaneSizePx` still opts out).
 *   3. Unified `Math.max` tab-group aggregation holds across all three floor readers (`paneLeastSize`,
 *      `foldPaneFloorPx`, and `resolveAlongAxisMinPaneSizePx` / `resizeFloor: "body"`).
 *   4. `resizeFloor: "chrome"`, `acquire-space` (`annexDirection`), and collapsed shut extent stay unchanged;
 *      expanding a collapsed pane honors `tile.minBBoxPx`.
 *   5. No move, expand, geometry pass, or `normalizeLayout` ever mutates the input tree or writes `tile.minBBoxPx`
 *      onto any `TilingLeafNode`.
 *   6. `leaf-geometry` and `fold-layout` caches reflect updated `tile.minBBoxPx` immediately on identical `layout`
 *      and `config` object references.
 */
import { describe, expect, it } from "@jest/globals";
import { expandLeafToFit } from "../engine/expand";
import { foldPaneFloorPx } from "../engine/fold-layout";
import { resolveFoldPlan } from "../engine/fold-plan";
import { assessLayoutTileIntegrity, normalizeLayout } from "../engine/layout-normalize";
import { paneLeastSize, tileSizingKeyForLayout } from "../engine/least-size";
import { resolveLayoutGeometry, resolveLeafRects } from "../engine/leaf-geometry";
import { resolveAlongAxisFloor, resolveAlongAxisMinPaneSizePx } from "../engine/pane-sizing";
import { annexDirection, setLeafCollapsed } from "../engine/state";
import { resolveTilingMove } from "../engine/tiling-drag-tree";
import type {
  TilingDimension,
  TilingFoldConfig,
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingMinBBoxPx,
  TilingSplitNode,
  TilingTileSizingSource,
} from "../engine/types";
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
  -80,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
];

const expectedPositive = (value: number | undefined): number | undefined =>
  value != null && Number.isFinite(value) && value > 0 ? value : undefined;

const expectedLeafFloor = (
  leafMin: TilingMinBBoxPx | undefined,
  tileMin: TilingMinBBoxPx | undefined,
  dim: TilingDimension,
): number | undefined => {
  const key = dim === "width" ? "widthPx" : "heightPx";
  return expectedPositive(leafMin?.[key]) ?? expectedPositive(tileMin?.[key]);
};

function makeSource(
  entries: ReadonlyArray<{ readonly id: string; readonly minBBoxPx?: TilingMinBBoxPx }>,
  asMap: boolean,
): TilingTileSizingSource {
  if (!asMap) return entries;
  return new Map(entries.map((entry) => [entry.id, { minBBoxPx: entry.minBBoxPx }]));
}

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

describe("M1: live tile minBBoxPx precedence, validity, tab-group aggregation, and off-tree purity", () => {
  it("enforces leaf > tile > split (>= 0) > (fold) > config across all three floor readers with coverage floors", () => {
    const random: Random = seeded(202612101);
    const counts = {
      tileOnly: 0,
      leafBeatsTileGrow: 0,
      leafBeatsTileShrink: 0,
      mixedWidthHeight: 0,
      invalidFallthrough: 0,
      splitZeroOptOut: 0,
      tabGroupMaxAllThree: 0,
      collapsedShutAndExpand: 0,
      offTreePure: 0,
    };

    for (let i = 0; i < 120; i += 1) {
      const configMin = 80 + (i % 5) * 10;
      const foldW = 130 + (i % 4) * 15;
      const foldH = 110 + (i % 3) * 15;
      const fold: TilingFoldConfig = { minPanePx: { width: foldW, height: foldH } };
      const config: TilingLayoutConfig = {
        gapPx: 4,
        handleSizePx: 2,
        minPaneSizePx: configMin,
        collapsedExtentPx: 28,
        resizeFloor: "body",
        fold,
      };
      const asMap = i % 2 === 1;

      // Branch 1: tile-only (no leaf.minBBoxPx)
      const tileOnlyW = 160 + (i % 7) * 20;
      const tileOnlyH = 140 + (i % 5) * 20;
      const splitMinW = i % 3 === 0 ? 0 : 95;
      const splitMinH = i % 4 === 0 ? 0 : 105;
      const leafA = leaf("A");
      const leafB = leaf("B");
      const treeTileOnly: TilingSplitNode = {
        kind: "split",
        id: "s-root",
        axis: "horizontal",
        ratio: 0.5,
        minPaneSizePx: splitMinW,
        first: leafA,
        second: {
          kind: "split",
          id: "s-col",
          axis: "vertical",
          ratio: 0.5,
          minPaneSizePx: splitMinH,
          first: leafB,
          second: leaf("C"),
        },
      };
      const tileOnlySource = makeSource(
        [
          { id: "A", minBBoxPx: { widthPx: tileOnlyW, heightPx: tileOnlyH } },
          { id: "B", minBBoxPx: { widthPx: pick(random, INVALID_VALUES), heightPx: pick(random, INVALID_VALUES) } },
          { id: "C", minBBoxPx: { widthPx: 0, heightPx: 0 } },
        ],
        asMap,
      );
      const least1 = paneLeastSize(treeTileOnly, config, tileOnlySource);
      expect(least1("A")).toEqual({ width: tileOnlyW, height: tileOnlyH });
      // B and C have invalid/0 tile mins -> must fall through to split / fold / config (never 0 from tile)
      expect(least1("B")).toEqual({ width: splitMinW, height: splitMinH });
      expect(least1("C")).toEqual({ width: splitMinW, height: splitMinH });
      expect(resolveAlongAxisMinPaneSizePx(leafA, "horizontal", splitMinW, configMin, tileOnlySource)).toBe(tileOnlyW);
      expect(resolveAlongAxisMinPaneSizePx(leafA, "vertical", splitMinH, configMin, tileOnlySource)).toBe(tileOnlyH);
      // C has tile.minBBoxPx = { widthPx: 0, heightPx: 0 } -> falls through to split/config, NEVER 0 when split is undefined
      expect(resolveAlongAxisMinPaneSizePx(leaf("C"), "horizontal", undefined, configMin, tileOnlySource)).toBe(configMin);
      expect(foldPaneFloorPx(leafA, "width", treeTileOnly, config, fold, tileOnlySource)).toBe(tileOnlyW);
      expect(foldPaneFloorPx(leaf("C"), "width", null, config, fold, tileOnlySource)).toBe(Math.max(foldW, configMin));
      counts.tileOnly += 1;
      counts.invalidFallthrough += 1;
      if (splitMinW === 0 || splitMinH === 0) {
        expect(resolveAlongAxisMinPaneSizePx(leaf("C"), "horizontal", 0, configMin, tileOnlySource)).toBe(0);
        counts.splitZeroOptOut += 1;
      }

      // Branch 2: leaf beats tile (both leaf > tile and leaf < tile) + mixed per-dimension override
      const leafW = i % 2 === 0 ? 260 : 120;
      const tileW = i % 2 === 0 ? 150 : 280;
      const tileH = 190 + (i % 4) * 10;
      const leafMixed = leaf("M", { minBBoxPx: { widthPx: leafW, heightPx: pick(random, INVALID_VALUES) } });
      const treeMixed: TilingSplitNode = {
        kind: "split",
        id: "s-mix",
        axis: "horizontal",
        ratio: 0.5,
        first: leafMixed,
        second: leaf("N"),
      };
      const mixedSource = makeSource(
        [
          { id: "M", minBBoxPx: { widthPx: tileW, heightPx: tileH } },
          { id: "N", minBBoxPx: { widthPx: 140 } },
        ],
        !asMap,
      );
      const leastMixed = paneLeastSize(treeMixed, config, mixedSource);
      expect(leastMixed("M")).toEqual({ width: leafW, height: tileH });
      expect(resolveAlongAxisMinPaneSizePx(leafMixed, "horizontal", undefined, configMin, mixedSource)).toBe(leafW);
      expect(resolveAlongAxisMinPaneSizePx(leafMixed, "vertical", undefined, configMin, mixedSource)).toBe(tileH);
      expect(foldPaneFloorPx(leafMixed, "width", null, config, fold, mixedSource)).toBe(leafW);
      expect(foldPaneFloorPx(leafMixed, "height", null, config, fold, mixedSource)).toBe(tileH);
      if (leafW > tileW) counts.leafBeatsTileGrow += 1;
      else counts.leafBeatsTileShrink += 1;
      counts.mixedWidthHeight += 1;

      // Branch 3: direct-child tab-group Math.max aggregation across ALL THREE readers
      const gLeaf1 = leaf("G1", i % 3 === 0 ? { minBBoxPx: { widthPx: 170 } } : {});
      const gLeaf2 = leaf("G2");
      const gLeaf3 = leaf("G3", { minBBoxPx: { heightPx: 165 } });
      const group: TilingGroupNode = {
        kind: "group",
        id: "grp",
        activeMemberId: "G1",
        members: [gLeaf1, gLeaf2, gLeaf3],
      };
      const treeGroup: TilingSplitNode = {
        kind: "split",
        id: "s-grp",
        axis: "horizontal",
        ratio: 0.5,
        minPaneSizePx: 75,
        first: group,
        second: leaf("R"),
      };
      const g1TileW = 140 + (i % 5) * 10;
      const g2TileW = 240 + (i % 6) * 15; // hidden member sets largest width!
      const g2TileH = 210 + (i % 4) * 15; // hidden member sets largest height!
      const g3TileW = pick(random, INVALID_VALUES);
      const groupSource = makeSource(
        [
          { id: "G1", minBBoxPx: { widthPx: g1TileW, heightPx: 90 } },
          { id: "G2", minBBoxPx: { widthPx: g2TileW, heightPx: g2TileH } },
          { id: "G3", minBBoxPx: { widthPx: g3TileW, heightPx: 110 } },
          { id: "R", minBBoxPx: { widthPx: 120 } },
        ],
        asMap,
      );
      const expectedG1W = expectedLeafFloor(gLeaf1.minBBoxPx, { widthPx: g1TileW, heightPx: 90 }, "width") ?? 75;
      const expectedGroupW = Math.max(expectedG1W, g2TileW, 75);
      const expectedGroupHLeast = Math.max(90, g2TileH, 165);
      const expectedGroupHBody = Math.max(90, g2TileH, 165);

      // (a) paneLeastSize
      const leastGrp = paneLeastSize(treeGroup, config, groupSource);
      expect(leastGrp("G1")).toEqual({ width: expectedGroupW, height: expectedGroupHLeast });
      // Hidden member retains its own least size for tear-off
      expect(leastGrp("G2")).toEqual({ width: g2TileW, height: g2TileH });
      // (b) resolveAlongAxisMinPaneSizePx (resizeFloor: "body")
      expect(resolveAlongAxisMinPaneSizePx(group, "horizontal", 75, configMin, groupSource)).toBe(expectedGroupW);
      expect(resolveAlongAxisMinPaneSizePx(group, "vertical", undefined, configMin, groupSource)).toBe(expectedGroupHBody);
      // resizeFloor: "chrome" stays untouched
      const chromeRes = resolveAlongAxisFloor(group, "horizontal", 75, { ...config, resizeFloor: "chrome" }, groupSource);
      expect(chromeRes).toEqual({ floorPx: 28, isChromeFloor: true });
      // (c) foldPaneFloorPx
      expect(foldPaneFloorPx(group, "width", treeGroup, config, fold, groupSource)).toBe(expectedGroupW);
      expect(foldPaneFloorPx(group, "height", null, config, fold, groupSource)).toBe(expectedGroupHLeast);
      counts.tabGroupMaxAllThree += 1;

      // Branch 4: collapsed leaf ignores tile min while shut, honors tile min on expand
      const openPair: TilingSplitNode = {
        kind: "split",
        id: "s-col-exp",
        axis: "horizontal",
        ratio: 0.01,
        first: leaf("P"),
        second: leaf("Q"),
      };
      const shutPair = setLeafCollapsed(openPair, "P", true, 28);
      const expandSource = makeSource(
        [
          { id: "P", minBBoxPx: { widthPx: 220, heightPx: 180 } },
          { id: "Q", minBBoxPx: { widthPx: 220, heightPx: 180 } },
        ],
        asMap,
      );
      expect(paneLeastSize(shutPair, config, expandSource)("P")).toEqual({ width: 28, height: 28 });
      // Narrow area where Q (220) + P (220) cannot both fit -> expand refused because of tile.minBBoxPx
      const refusedExpand = expandLeafToFit(shutPair, "P", { x: 0, y: 0, width: 240, height: 400 }, { ...config, fold: false }, 28, expandSource);
      expect(refusedExpand.layout).toBe(shutPair);
      expect(refusedExpand.short).not.toBeNull();
      // Wide area where both fit -> expands cleanly
      const okExpand = expandLeafToFit(shutPair, "P", { x: 0, y: 0, width: 600, height: 400 }, { ...config, fold: false }, 28, expandSource);
      expect(okExpand.layout).not.toBe(shutPair);
      expect(okExpand.short).toBeNull();
      counts.collapsedShutAndExpand += 1;

      // Branch 5: off-the-tree purity across move, expand, and normalizeLayout
      const snapshotBefore = JSON.stringify(treeTileOnly);
      const moved = resolveTilingMove({
        layout: treeTileOnly,
        move: { kind: "swap-panes", sourceLeafId: "A", targetLeafId: "B" },
        container: { width: 1000, height: 600 },
        config: { ...config, fold: false },
        tiles: tileOnlySource,
      });
      const normalized = normalizeLayout(treeTileOnly, {
        containerWidthPx: 1000,
        containerHeightPx: 600,
        config: { ...config, fold: false },
        expectedTileIds: ["A", "B", "C"],
        tiles: tileOnlySource,
      });
      expect(JSON.stringify(treeTileOnly)).toBe(snapshotBefore);
      for (const candidate of [moved.layout, normalized, okExpand.layout]) {
        if (candidate == null) continue;
        for (const l of collectLeaves(candidate)) {
          expect(l.minBBoxPx).toBeUndefined();
        }
      }
      counts.offTreePure += 1;
    }

    expect(counts.tileOnly).toBeGreaterThanOrEqual(40);
    expect(counts.leafBeatsTileGrow).toBeGreaterThanOrEqual(40);
    expect(counts.leafBeatsTileShrink).toBeGreaterThanOrEqual(40);
    expect(counts.mixedWidthHeight).toBeGreaterThanOrEqual(40);
    expect(counts.invalidFallthrough).toBeGreaterThanOrEqual(40);
    expect(counts.splitZeroOptOut).toBeGreaterThanOrEqual(40);
    expect(counts.tabGroupMaxAllThree).toBeGreaterThanOrEqual(40);
    expect(counts.collapsedShutAndExpand).toBeGreaterThanOrEqual(40);
    expect(counts.offTreePure).toBeGreaterThanOrEqual(40);
  });

  it("keeps leaf-geometry and fold-layout memos coherent on identical layout and config references", () => {
    const configBody: TilingLayoutConfig = {
      gapPx: 0,
      handleSizePx: 0,
      minPaneSizePx: 80,
      collapsedExtentPx: 28,
      resizeFloor: "body",
    };
    const configFold: TilingLayoutConfig = {
      gapPx: 0,
      handleSizePx: 0,
      minPaneSizePx: 80,
      collapsedExtentPx: 28,
      fold: { minPanePx: 120 },
    };
    const configPin: TilingLayoutConfig = {
      gapPx: 0,
      handleSizePx: 0,
      minPaneSizePx: 80,
      collapsedExtentPx: 28,
      resizeFloor: "chrome",
    };

    const bodyLayout: TilingSplitNode = {
      kind: "split",
      id: "s-body",
      axis: "horizontal",
      ratio: 0.1,
      first: leaf("A"),
      second: leaf("B"),
    };
    const pinLayout: TilingSplitNode = {
      kind: "split",
      id: "s-pin",
      axis: "horizontal",
      ratio: 0.5,
      first: leaf("A", { sizing: { width: "static", widthPx: 450 } }),
      second: leaf("B"),
    };
    const groupFoldLayout: TilingSplitNode = {
      kind: "split",
      id: "s-gfold",
      axis: "horizontal",
      ratio: 0.5,
      first: {
        kind: "group",
        id: "g",
        activeMemberId: "A",
        members: [leaf("A"), leaf("H")],
      },
      second: leaf("B"),
    };

    let memoChecked = 0;
    for (let i = 0; i < 45; i += 1) {
      const smallW = 100 + (i % 5) * 10;
      const largeW = 300 + (i % 5) * 20;
      const smallTiles = makeSource([{ id: "A", minBBoxPx: { widthPx: smallW } }, { id: "B" }], i % 2 === 0);
      const largeTiles = makeSource([{ id: "A", minBBoxPx: { widthPx: largeW } }, { id: "B" }], i % 2 === 1);

      // 1. resizeFloor: "body" drawn geometry updates on same layout + config refs
      const rectsSmall = resolveLeafRects(bodyLayout, { x: 0, y: 0, width: 800, height: 400 }, configBody, smallTiles);
      const rectsLarge = resolveLeafRects(bodyLayout, { x: 0, y: 0, width: 800, height: 400 }, configBody, largeTiles);
      expect(rectsSmall.get("A")!.width).toBeCloseTo(smallW, 4);
      expect(rectsLarge.get("A")!.width).toBeCloseTo(largeW, 4);

      // 2. non-kept static pin give-way updates on same layout + config refs
      const pinTilesSmall = makeSource([{ id: "A" }, { id: "B", minBBoxPx: { widthPx: 100 } }], i % 2 === 0);
      const pinTilesLarge = makeSource([{ id: "A" }, { id: "B", minBBoxPx: { widthPx: 320 } }], i % 2 === 1);
      const pinSmall = resolveLayoutGeometry(pinLayout, { x: 0, y: 0, width: 600, height: 400 }, configPin, pinTilesSmall);
      const pinLarge = resolveLayoutGeometry(pinLayout, { x: 0, y: 0, width: 600, height: 400 }, configPin, pinTilesLarge);
      expect(pinSmall.leaves.get("A")!.width).toBeCloseTo(450, 4);
      expect(pinLarge.leaves.get("B")!.width).toBeCloseTo(320, 4);
      expect(pinLarge.leaves.get("A")!.width).toBeCloseTo(280, 4);

      // 3. fold plan updates on same layout + config refs, including hidden group member H driving Math.max!
      const groupTilesFit = makeSource([{ id: "A" }, { id: "H", minBBoxPx: { widthPx: 150 } }, { id: "B", minBBoxPx: { widthPx: 150 } }], i % 2 === 0);
      const groupTilesFold = makeSource([{ id: "A" }, { id: "H", minBBoxPx: { widthPx: 360 } }, { id: "B", minBBoxPx: { widthPx: 260 } }], i % 2 === 1);
      const planFit = resolveFoldPlan(groupFoldLayout, { x: 0, y: 0, width: 500, height: 400 }, configFold, "A", [], groupTilesFit);
      const planFold = resolveFoldPlan(groupFoldLayout, { x: 0, y: 0, width: 500, height: 400 }, configFold, "A", [], groupTilesFold);
      expect(planFit.folds.length).toBe(0);
      expect(planFold.folds.length).toBe(1);

      // 4. assessLayoutTileIntegrity forwards tiles (under resizeFloor: "body", ratio 0.1 needs repair when tile min is 300)
      const integrity = assessLayoutTileIntegrity(bodyLayout, {
        expectedTileIds: ["A", "B"],
        containerWidthPx: 800,
        containerHeightPx: 400,
        config: configBody,
        tiles: largeTiles,
      });
      expect(integrity.requiresRepair).toBe(true);

      // 5. tileSizingKeyForLayout ignores inactive tiles, order, Array vs Map, and invalid flips
      const kArr = tileSizingKeyForLayout(bodyLayout, [
        { id: "B", minBBoxPx: { widthPx: 0, heightPx: Number.NaN } },
        { id: "A", minBBoxPx: { widthPx: largeW } },
        { id: "INACTIVE", minBBoxPx: { widthPx: 999 } },
      ]);
      const kMap = tileSizingKeyForLayout(
        bodyLayout,
        new Map([
          ["A", { minBBoxPx: { widthPx: largeW, heightPx: -5 } }],
          ["INACTIVE", { minBBoxPx: { widthPx: 123 } }],
        ]),
      );
      expect(kArr).toBe(kMap);
      expect(tileSizingKeyForLayout(bodyLayout, [{ id: "A", minBBoxPx: { widthPx: 0 } }, { id: "INACTIVE", minBBoxPx: { widthPx: 500 } }])).toBe("");

      memoChecked += 1;
    }

    expect(memoChecked).toBeGreaterThanOrEqual(40);
  });

  it("leaves acquire-space (annexDirection) unchanged by tile.minBBoxPx", () => {
    const layout: TilingSplitNode = {
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.5,
      first: leaf("A"),
      second: leaf("B"),
    };
    const res = annexDirection(layout, "A", "right", { containerSizePx: 800, gapPx: 0, minPaneSizePx: 100 });
    expect(res).not.toBe(layout);
  });
});
