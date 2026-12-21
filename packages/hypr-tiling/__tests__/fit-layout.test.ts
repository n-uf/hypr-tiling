import { describe, expect, it } from "@jest/globals";
import * as rootEntry from "../index";
import * as engineEntry from "../engine";
import {
  TILING_DEFAULT_COLLAPSED_EXTENT_PX,
  fitLayoutToContent,
  measureLayoutLeastExtent,
  type TilingFitToContent,
  type TilingGroupNode,
  type TilingLayoutConfig,
  type TilingLayoutNode,
  type TilingLeafNode,
  type TilingSplitNode,
  type TilingTile,
} from "../index";
import {
  isStaticAlongSplitAxis,
  resolveLayoutGeometry,
  setLeafCollapsed,
} from "../engine";
import { resolveFoldLayout } from "../engine/fold-layout";

const leaf = (
  id: string,
  tileId: string,
  extra: Partial<TilingLeafNode> = {},
): TilingLeafNode => ({
  kind: "leaf",
  id,
  tileId,
  ...extra,
});

const split = (
  id: string,
  axis: "horizontal" | "vertical",
  first: TilingLayoutNode,
  second: TilingLayoutNode,
  ratio = 0.5,
  extra: Partial<TilingSplitNode> = {},
): TilingSplitNode => ({
  kind: "split",
  id,
  axis,
  ratio,
  first,
  second,
  ...extra,
});

const group = (
  id: string,
  members: ReadonlyArray<TilingLeafNode>,
  activeMemberId: string,
  extra: Partial<TilingGroupNode> = {},
): TilingGroupNode => ({
  kind: "group",
  id,
  members,
  activeMemberId,
  ...extra,
});

const near = (actual: number, expected: number, eps = 1e-4): void => {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(eps);
};

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return (): number => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function collectSplitsById(node: TilingLayoutNode, out = new Map<string, TilingSplitNode>()): Map<string, TilingSplitNode> {
  if (node.kind === "split") {
    out.set(node.id, node);
    collectSplitsById(node.first, out);
    collectSplitsById(node.second, out);
  }
  return out;
}

function workedBoard(tailHeight: number): TilingLayoutNode {
  return split(
    "s-root",
    "vertical",
    leaf("l-top", "top", { minBBoxPx: { heightPx: 40 } }),
    split(
      "s-a",
      "vertical",
      leaf("l-summary", "summary", { minBBoxPx: { heightPx: 150 } }),
      split(
        "s-b",
        "vertical",
        split(
          "s-mid",
          "horizontal",
          split(
            "s-left",
            "vertical",
            leaf("l-list-a", "list-a", { minBBoxPx: { heightPx: 84 } }),
            leaf("l-list-b", "list-b", { minBBoxPx: { heightPx: 84 } }),
            0.5,
          ),
          split(
            "s-right",
            "vertical",
            leaf("l-chart", "chart", { minBBoxPx: { heightPx: 150 } }),
            leaf("l-next", "next", { minBBoxPx: { heightPx: tailHeight } }),
            0.5,
          ),
          0.5495,
        ),
        leaf("l-tail", "tail", { minBBoxPx: { heightPx: tailHeight } }),
        0.5,
      ),
      0.5,
    ),
    0.5,
  );
}

const workedConfig: TilingLayoutConfig = {
  gapPx: 8,
  handleSizePx: 0,
  minPaneSizePx: 60,
  resizeFloor: "body",
  fold: { spineSizePx: 28, minPanePx: 180 },
};

const workedFit: TilingFitToContent = {
  natural: (tileId) => {
    const heights: Record<string, number> = {
      top: 46,
      summary: 155,
      "list-a": 142,
      "list-b": 94,
      next: 70,
      tail: 70,
      chart: 0,
    };
    return { width: 0, height: heights[tileId] ?? 0 };
  },
  grows: (tileId, dim) => dim === "height" && (tileId === "chart" || tileId === "list-b"),
};

describe("fit-first-user: worked board and short-room squeeze", () => {
  it("computes the exact five vertical ratios and drawn heights, leaving horizontal ratio intact", () => {
    const board = workedBoard(70);
    const result = fitLayoutToContent(board, { width: 1400, height: 781 }, workedConfig, workedFit);
    expect(result.short).toBeNull();

    const byId = collectSplitsById(result.layout);
    near(byId.get("s-root")!.ratio, 0.06402, 1e-6);
    near(byId.get("s-a")!.ratio, 0.218707, 1e-6);
    near(byId.get("s-b")!.ratio, 0.868794, 1e-6);
    near(byId.get("s-left")!.ratio, 0.300412, 1e-6);
    near(byId.get("s-right")!.ratio, 0.847737, 1e-6);
    expect(byId.get("s-mid")!.ratio).toBe(0.5495);

    const geom = resolveLayoutGeometry(result.layout, { x: 0, y: 0, width: 1400, height: 781 }, workedConfig);
    near(geom.leaves.get("l-top")!.height, 46, 1e-3);
    near(geom.leaves.get("l-summary")!.height, 155, 1e-3);
    near(geom.leaves.get("l-list-a")!.height, 142, 1e-3);
    near(geom.leaves.get("l-list-b")!.height, 336, 1e-3);
    near(geom.leaves.get("l-chart")!.height, 408, 1e-3);
    near(geom.leaves.get("l-next")!.height, 70, 1e-3);
    near(geom.leaves.get("l-tail")!.height, 70, 1e-3);
  });

  it("lets least sizes win over smaller natural sizes", () => {
    const board = workedBoard(84);
    const result = fitLayoutToContent(board, { width: 1400, height: 781 }, workedConfig, workedFit);
    expect(result.short).toBeNull();
    const geom = resolveLayoutGeometry(result.layout, { x: 0, y: 0, width: 1400, height: 781 }, workedConfig);
    near(geom.leaves.get("l-next")!.height, 84, 1e-3);
    near(geom.leaves.get("l-tail")!.height, 84, 1e-3);
    near(geom.leaves.get("l-chart")!.height, 380, 1e-3);
    near(geom.leaves.get("l-list-b")!.height, 322, 1e-3);
  });

  it("squeezes by needs and reports the first short pane in tree order when cramped", () => {
    const board = workedBoard(70);
    const config: TilingLayoutConfig = { gapPx: 8, handleSizePx: 0, minPaneSizePx: 60, resizeFloor: "body" };
    const result = fitLayoutToContent(board, { width: 1400, height: 480 }, config, workedFit);
    const byId = collectSplitsById(result.layout);
    near(byId.get("s-root")!.ratio, 0.086376, 1e-5);
    near(byId.get("s-a")!.ratio, 0.332096, 1e-5);
    near(byId.get("s-b")!.ratio, 0.757691, 1e-5);
    near(byId.get("s-left")!.ratio, 0.561137, 1e-5);
    near(byId.get("s-right")!.ratio, 0.674985, 1e-5);
    expect(byId.get("s-mid")!.ratio).toBe(0.5495);

    expect(result.short).not.toBeNull();
    expect(result.short!.code).toBe("fit");
    expect(result.short!.pane).toBe("top");
    expect(result.short!.dimension).toBe("height");
    near(result.short!.needs, 40, 1e-6);
    near(result.short!.gets, (472 * 40) / 504, 1e-3);
  });
});

describe("fit-collapsed-natural: collapsed leaves and default extent", () => {
  it("defaults collapsed extent to TILING_DEFAULT_COLLAPSED_EXTENT_PX (40) vs custom 28", () => {
    const bareTree = split("s-root", "vertical", leaf("l-a", "a", { collapsed: true }), leaf("l-b", "b"), 0.42);
    const outerTree = split("s-outer", "vertical", bareTree, leaf("l-c", "c"), 0.42);
    const baseCfg: TilingLayoutConfig = { gapPx: 8, handleSizePx: 0, minPaneSizePx: 60, resizeFloor: "body" };
    const customCfg: TilingLayoutConfig = { ...baseCfg, collapsedExtentPx: 28 };

    expect(TILING_DEFAULT_COLLAPSED_EXTENT_PX).toBe(40);
    expect(measureLayoutLeastExtent(bareTree, "vertical", baseCfg)).toBe(40 + 8 + 60);
    expect(measureLayoutLeastExtent(bareTree, "vertical", customCfg)).toBe(28 + 8 + 60);

    const fit: TilingFitToContent = {
      natural: (id) => ({ width: 0, height: id === "b" ? 100 : 120 }),
    };
    const defaultFit = fitLayoutToContent(outerTree, { width: 400, height: 600 }, baseCfg, fit);
    const customFit = fitLayoutToContent(outerTree, { width: 400, height: 600 }, customCfg, fit);
    const defaultSplits = collectSplitsById(defaultFit.layout);
    const customSplits = collectSplitsById(customFit.layout);

    expect(defaultSplits.get("s-root")!.ratio).toBe(0.42);
    expect(customSplits.get("s-root")!.ratio).toBe(0.42);
    expect(defaultSplits.get("s-outer")!.ratio).not.toBeCloseTo(customSplits.get("s-outer")!.ratio, 3);
  });

  it("never calls natural or grows on collapsed leaves (pinned or bare, vertical or horizontal)", () => {
    for (const axis of ["vertical", "horizontal"] as const) {
      const base = split("s-inner", axis, leaf("l-a", "a"), leaf("l-b", "b"), 0.37);
      const pinned = setLeafCollapsed(base, "l-a", true, 32);
      const bare = split("s-inner", axis, leaf("l-a", "a", { collapsed: true }), leaf("l-b", "b"), 0.37);
      const bareExplicit = split(
        "s-inner",
        axis,
        leaf("l-a", "a", { collapsed: true, collapsedDimension: axis === "horizontal" ? "width" : "height" }),
        leaf("l-b", "b"),
        0.37,
      );
      for (const tree of [pinned, bare, bareExplicit]) {
        for (const outerAxis of [axis, axis === "vertical" ? "horizontal" : "vertical"] as const) {
          const seenNatural: string[] = [];
          const seenGrows: string[] = [];
          const wrapped = split("s-outer", outerAxis, tree, leaf("l-c", "c"), 0.5);
          const result = fitLayoutToContent(
            wrapped,
            { width: 600, height: 600 },
            { gapPx: 8, handleSizePx: 0, minPaneSizePx: 50, collapsedExtentPx: 32, resizeFloor: "body" },
            {
              natural: (id) => {
                seenNatural.push(id);
                return id === "a" ? { width: 999, height: 999 } : { width: 120, height: 120 };
              },
              grows: (id) => {
                seenGrows.push(id);
                return id === "a";
              },
            },
          );
          expect(seenNatural).not.toContain("a");
          expect(seenGrows).not.toContain("a");
          expect(collectSplitsById(result.layout).get("s-inner")!.ratio).toBe(0.37);
        }
      }
    }
  });

  it("handles both-collapsed and nested all-collapsed subtrees without stretching them", () => {
    const bothCollapsed = split(
      "s-both",
      "vertical",
      leaf("l-a", "a", { collapsed: true }),
      leaf("l-b", "b", { collapsed: true }),
      0.33,
    );
    const tree = split("s-outer", "vertical", bothCollapsed, leaf("l-c", "c"), 0.5);
    const config: TilingLayoutConfig = { gapPx: 8, handleSizePx: 0, minPaneSizePx: 60, collapsedExtentPx: 30, resizeFloor: "body" };
    const result = fitLayoutToContent(tree, { width: 400, height: 500 }, config, {
      natural: (id) => ({ width: 0, height: id === "c" ? 120 : 900 }),
      grows: (id) => id === "a",
    });
    const byId = collectSplitsById(result.layout);
    expect(byId.get("s-both")!.ratio).toBe(0.33);
    // Outer keeps s-both at exact 30 + 8 + 30 = 68 px; c absorbs all remaining height.
    near(byId.get("s-outer")!.ratio, (68 + 4) / 500, 1e-6);
  });
});

describe("fit-group-natural: tab-group aggregation", () => {
  it("aggregates Math.max for natural/min/max and some uncollapsed for grows across all members", () => {
    const config: TilingLayoutConfig = { gapPx: 8, handleSizePx: 0, minPaneSizePx: 40, resizeFloor: "body" };
    const tiles: TilingTile[] = [
      { id: "m1", title: "M1", minBBoxPx: { heightPx: 60 }, maxBBoxPx: { heightPx: 140 } },
      { id: "m2", title: "M2", minBBoxPx: { heightPx: 110 }, maxBBoxPx: { heightPx: 260 } },
      { id: "m3", title: "M3", minBBoxPx: { heightPx: 50 }, maxBBoxPx: { heightPx: 100 } },
      { id: "other", title: "Other", minBBoxPx: { heightPx: 50 } },
    ];
    const fit: TilingFitToContent = {
      natural: (id) => {
        const heights: Record<string, number> = { m1: 90, m2: 200, m3: 999, other: 120 };
        return { width: 0, height: heights[id] ?? 0 };
      },
      grows: (id, dim) => dim === "height" && id === "m2",
    };

    const members = [
      leaf("l1", "m1"),
      leaf("l2", "m2"),
      leaf("l3", "m3", { collapsed: true }),
    ];
    const ratiosByActive = new Set<number>();
    const heightsByActive = new Set<number>();
    for (const active of ["l1", "l2", "l3"]) {
      const tree = split("s-root", "vertical", group("g", members, active), leaf("l-other", "other"), 0.5);
      const res = fitLayoutToContent(tree, { width: 400, height: 600 }, config, fit, { tiles });
      const ratio = collectSplitsById(res.layout).get("s-root")!.ratio;
      ratiosByActive.add(ratio);
      heightsByActive.add(measureLayoutLeastExtent(tree, "vertical", config, { tiles }));
    }
    expect(ratiosByActive.size).toBe(1);
    expect(heightsByActive.size).toBe(1);
    const [onlyRatio] = [...ratiosByActive];
    // m2 (natural 200, capped at 260, grows) absorbs spare up to 260; collapsed m3 is ignored.
    near(onlyRatio!, (260 + 4) / 600, 1e-6);
    expect([...heightsByActive][0]).toBe(110 + 8 + 50);
  });

  it("stays invariant to activeMemberId across 35 seeded group layouts", () => {
    const rnd = seeded(710);
    for (let i = 0; i < 35; i++) {
      const nat = [20 + rnd() * 140, 20 + rnd() * 140, 20 + rnd() * 140];
      const grows = [rnd() < 0.4, rnd() < 0.4, rnd() < 0.4];
      const mins = [30 + rnd() * 60, 30 + rnd() * 60, 30 + rnd() * 60];
      const otherGrows = rnd() < 0.5;
      const tiles: TilingTile[] = [0, 1, 2].map((k) => ({
        id: `m${k}`,
        title: `M${k}`,
        minBBoxPx: { heightPx: mins[k] },
        maxBBoxPx: { heightPx: mins[k]! + 40 + rnd() * 200 },
      }));
      const members = [0, 1, 2].map((k) => leaf(`l${k}`, `m${k}`));
      const config: TilingLayoutConfig = { gapPx: 8, handleSizePx: 0, minPaneSizePx: 40, resizeFloor: "body" };
      const fit: TilingFitToContent = {
        natural: (id) => ({ width: 0, height: id.startsWith("m") ? nat[Number(id.slice(1))]! : 100 }),
        grows: (id, dim) => dim === "height" && (id.startsWith("m") ? grows[Number(id.slice(1))]! : otherGrows),
      };
      const seen = [0, 1, 2].map((active) => {
        const tree = split("s0", "vertical", group("g", members, `l${active}`), leaf("lo", "other"), 0.5);
        return collectSplitsById(fitLayoutToContent(tree, { width: 400, height: 650 }, config, fit, { tiles }).layout).get("s0")!.ratio;
      });
      near(seen[0]!, seen[1]!, 1e-12);
      near(seen[1]!, seen[2]!, 1e-12);
    }
  });
});

describe("fit-live-tile-sizing: options.tiles and measureLayoutLeastExtent", () => {
  it("honors live minBBoxPx and maxBBoxPx passed via Array or Map", () => {
    const tree = split("s-root", "vertical", leaf("l-a", "a"), leaf("l-b", "b"), 0.5);
    const config: TilingLayoutConfig = { gapPx: 6, handleSizePx: 2, minPaneSizePx: 50, resizeFloor: "body" };
    const tilesArray: TilingTile[] = [
      { id: "a", title: "A", minBBoxPx: { heightPx: 100 }, maxBBoxPx: { heightPx: 160 } },
      { id: "b", title: "B", minBBoxPx: { heightPx: 80 } },
    ];
    const tilesMap = new Map(tilesArray.map((tile) => [tile.id, tile]));
    const fit: TilingFitToContent = {
      natural: () => ({ width: 0, height: 120 }),
      grows: (_, dim) => dim === "height",
    };

    const byArray = fitLayoutToContent(tree, { width: 400, height: 500 }, config, fit, { tiles: tilesArray });
    const byMap = fitLayoutToContent(tree, { width: 400, height: 500 }, config, fit, { tiles: tilesMap });
    near(collectSplitsById(byArray.layout).get("s-root")!.ratio, (160 + 4) / 500, 1e-6);
    expect(collectSplitsById(byMap.layout).get("s-root")!.ratio).toBe(collectSplitsById(byArray.layout).get("s-root")!.ratio);

    expect(measureLayoutLeastExtent(tree, "vertical", config, { tiles: tilesArray })).toBe(100 + 8 + 80);
    expect(measureLayoutLeastExtent(tree, "vertical", config, { tiles: tilesMap })).toBe(100 + 8 + 80);
  });

  it("measures per-split gapPx, handleSizePx, fold.minPanePx, pins yielding to min, and single root leaf", () => {
    const config: TilingLayoutConfig = {
      gapPx: 4,
      handleSizePx: 2,
      minPaneSizePx: 50,
      collapsedExtentPx: 28,
      fold: { spineSizePx: 16, minPanePx: 120 },
    };
    const rootLeaf = leaf("l-only", "only");
    expect(measureLayoutLeastExtent(rootLeaf, "vertical", config)).toBe(120);
    expect(measureLayoutLeastExtent(leaf("l-only", "only", { minBBoxPx: { widthPx: 90 } }), "horizontal", config)).toBe(90);

    const pinned = split(
      "s0",
      "vertical",
      leaf("l-a", "a", { sizing: { height: "static", heightPx: 300 }, minBBoxPx: { heightPx: 80 } }),
      leaf("l-b", "b", { collapsed: true }),
      0.5,
      { gapPx: 10 },
    );
    // Non-kept pin yields to min (80); collapsed leaf stays at 28; gutter = 10 + 2 = 12.
    expect(measureLayoutLeastExtent(pinned, "vertical", config)).toBe(80 + 12 + 28);
  });
});

describe("fit-drawn-as-solved: solved ratios draw identically", () => {
  it("matches resolveLayoutGeometry and resolveFoldLayout across 60 seeded trees", () => {
    const rnd = seeded(909);
    const makeTree = (depth: number, counter: { n: number }): TilingLayoutNode => {
      if (depth <= 0 || (depth < 3 && rnd() < 0.35)) {
        const id = counter.n++;
        return leaf(`l-${id}`, `t-${id}`, {
          minBBoxPx: { widthPx: 30 + rnd() * 40, heightPx: 30 + rnd() * 40 },
          ...(rnd() < 0.12 ? { collapsed: true } : {}),
        });
      }
      const axis = rnd() < 0.5 ? "horizontal" : "vertical";
      const id = `s-${counter.n++}`;
      const first = makeTree(depth - 1, counter);
      const second = makeTree(depth - 1, counter);
      return split(id, axis, first, second, 0.2 + rnd() * 0.6);
    };

    let checked = 0;
    for (let i = 0; i < 60; i++) {
      const counter = { n: 0 };
      let tree = makeTree(3, counter);
      if (tree.kind !== "split") continue;
      // Materialize collapsed leaves via setLeafCollapsed so fixedAlong and fixedAlongForFit match.
      const collapsedIds: string[] = [];
      const collectCollapsed = (node: TilingLayoutNode): void => {
        if (node.kind === "leaf" && node.collapsed === true) collapsedIds.push(node.id);
        else if (node.kind === "split") {
          collectCollapsed(node.first);
          collectCollapsed(node.second);
        }
      };
      const stripCollapsed = (node: TilingLayoutNode): TilingLayoutNode => {
        if (node.kind === "leaf" && node.collapsed === true) return { ...node, collapsed: false };
        if (node.kind === "split") return { ...node, first: stripCollapsed(node.first), second: stripCollapsed(node.second) };
        return node;
      };
      collectCollapsed(tree);
      tree = stripCollapsed(tree);
      for (const id of collapsedIds) tree = setLeafCollapsed(tree, id, true, 32);
      const useFold = i % 3 === 0;
      const config: TilingLayoutConfig = {
        gapPx: Math.floor(rnd() * 10),
        handleSizePx: rnd() < 0.5 ? 2 : 0,
        minPaneSizePx: 40,
        collapsedExtentPx: 32,
        resizeFloor: rnd() < 0.5 ? "body" : "chrome",
        ...(useFold ? { fold: { spineSizePx: 20, minPanePx: 140 } } : {}),
      };
      const tiles: TilingTile[] = Array.from({ length: counter.n }, (_, k) => ({
        id: `t-${k}`,
        title: `T${k}`,
        ...(rnd() < 0.3 ? { maxBBoxPx: { widthPx: 140 + rnd() * 200, heightPx: 140 + rnd() * 200 } } : {}),
      }));
      const fit: TilingFitToContent = {
        natural: () => ({ width: rnd() < 0.2 ? 0 : 40 + rnd() * 180, height: rnd() < 0.2 ? 0 : 40 + rnd() * 180 }),
        grows: () => rnd() < 0.4,
      };
      const container = { width: 500 + rnd() * 500, height: 400 + rnd() * 400 };
      const solved = fitLayoutToContent(tree, container, config, fit, { tiles });
      const rect = { x: 0, y: 0, ...container };
      const canCheck = (sp: TilingSplitNode): boolean =>
        !isStaticAlongSplitAxis(sp.first, sp.axis) && !isStaticAlongSplitAxis(sp.second, sp.axis);
      if (useFold) {
        const plan = resolveFoldLayout(solved.layout, rect, config, null, [], tiles);
        for (const [id, sp] of collectSplitsById(solved.layout)) {
          const drawn = plan.splits.get(id);
          if (drawn && !plan.folds.some((f) => f.splitId === id) && canCheck(sp)) {
            near(drawn.ratio, sp.ratio, 1e-6);
            checked++;
          }
        }
      } else {
        const geom = resolveLayoutGeometry(solved.layout, rect, config, tiles);
        for (const [id, sp] of collectSplitsById(solved.layout)) {
          const drawn = geom.splits.get(id);
          if (drawn && canCheck(sp)) {
            near(drawn.ratio, sp.ratio, 1e-6);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});

describe("fit-partial-and-idempotent: partial dimensions, identity, and entry boundary", () => {
  it("skips the zero axis and returns short: null for partial containers; skips reading fit at 0x0", () => {
    const tree = split("s-h", "horizontal", split("s-v", "vertical", leaf("l-a", "a"), leaf("l-b", "b"), 0.5), leaf("l-c", "c"), 0.37);
    const config: TilingLayoutConfig = { gapPx: 8, handleSizePx: 0, minPaneSizePx: 120, resizeFloor: "body", fold: { spineSizePx: 20, minPanePx: 150 } };
    let calls = 0;
    const fit: TilingFitToContent = {
      natural: () => {
        calls++;
        return { width: 100, height: 80 };
      },
      grows: () => true,
    };

    const zero = fitLayoutToContent(tree, { width: 0, height: 0 }, config, fit);
    expect(zero.layout).toBe(tree);
    expect(zero.short).toBeNull();
    expect(calls).toBe(0);

    const verticalOnly = fitLayoutToContent(tree, { width: 0, height: 200 }, config, fit);
    expect(verticalOnly.short).toBeNull();
    const byId = collectSplitsById(verticalOnly.layout);
    expect(byId.get("s-h")!.ratio).toBe(0.37);
    expect(byId.get("s-v")!.ratio).toBe(0.5);

    const verticalGrow = fitLayoutToContent(
      tree,
      { width: 0, height: 400 },
      { ...config, minPaneSizePx: 40 },
      { natural: (id) => ({ width: 500, height: id === "a" ? 160 : 232 }) },
    );
    expect(verticalGrow.short).toBeNull();
    expect(collectSplitsById(verticalGrow.layout).get("s-h")!.ratio).toBe(0.37);
    near(collectSplitsById(verticalGrow.layout).get("s-v")!.ratio, (160 + 4) / 400, 1e-6);
  });

  it("returns the original layout reference when unchanged and never mutates input", () => {
    const tree = split("s-root", "vertical", leaf("l-a", "a"), leaf("l-b", "b"), 0.5);
    const config: TilingLayoutConfig = { gapPx: 8, handleSizePx: 0, minPaneSizePx: 40, resizeFloor: "body" };
    const fit: TilingFitToContent = { natural: (id) => ({ width: 0, height: id === "a" ? 120 : 280 }) };

    const first = fitLayoutToContent(tree, { width: 400, height: 500 }, config, fit);
    expect(first.layout).not.toBe(tree);
    expect(tree.ratio).toBe(0.5);

    const second = fitLayoutToContent(first.layout, { width: 400, height: 500 }, config, fit);
    expect(second.layout).toBe(first.layout);
  });

  it("exports the unified surface on both . and ./engine with zero @n-uf/placement re-exports", () => {
    expect(rootEntry.fitLayoutToContent).toBe(fitLayoutToContent);
    expect(engineEntry.fitLayoutToContent).toBe(fitLayoutToContent);
    expect(rootEntry.measureLayoutLeastExtent).toBe(measureLayoutLeastExtent);
    expect(engineEntry.measureLayoutLeastExtent).toBe(measureLayoutLeastExtent);
    for (const forbidden of ["solveStartRatios", "naturalRatios", "splitLeast", "layoutSplitTree", "TilingFit"]) {
      expect(Object.prototype.hasOwnProperty.call(rootEntry, forbidden)).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(engineEntry, forbidden)).toBe(false);
    }
  });
});
