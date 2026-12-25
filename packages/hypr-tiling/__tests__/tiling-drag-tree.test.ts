/**
 * hypr-tiling's `TilingTree` adapter (`engine/tiling-drag-tree.ts`) under `@n-uf/placement/tiling`'s drag:
 * - the library's conformance properties hold on it, over the golden trees (plain, and with every node feature);
 * - every held place's layout is what the renderer lays out for that tree (`resolveLeafRects`), so a frame that draws
 *   `after(held).layout` draws the renderer's own geometry, also where the pane lands under another floor (a split
 *   floor crossed by a drop, a join into a group with a larger box): a pane is owed its least size in the place it
 *   lands (`treeLeastSize`, asked for the tree being laid out), or its size now where that is smaller;
 * - a swap's tree is the tree the swap reducers make (`swapLeafTiles`, `swapGroupWithSlot`), for a pane and a whole group;
 * - the case of a held swap: a swap reopens the subject's old place and the partner lands there.
 */
import { describe, expect, it } from "@jest/globals";
import { tilingConformance } from "@n-uf/placement/testing";
import { splitTreeOps, tilingDrag, type Rect, type TilingDragOptions } from "@n-uf/placement/tiling";
import type { DragResolvedTarget, DragSubject } from "../engine/drag-machine";
import { resolveLeafRects } from "../engine/leaf-geometry";
import { paneLeastSize } from "../engine/least-size";
import { normalizeLayout } from "../engine/layout-normalize";
import { findGroupContainingLeaf, readLeafNodeIds, swapGroupWithSlot, swapLeafTiles } from "../engine/state";
import {
  createLayoutTilingDrag,
  createTilingDragOps,
  deriveDropCommitTree,
  deriveDropPreviewTree,
  resolveTilingSwapPreview,
  tilingDragParts,
  tilingDragSplitOptions,
  tilingHitPaneCenter,
  tilingDragSubjectOf,
  type TilingDragTree,
} from "../engine/tiling-drag-tree";
import type { TilingLayoutConfig, TilingLayoutNode, TilingLeafNode } from "../engine/types";
import { AREAS, CONFIGS, goldenTrees } from "./golden/cases";

const AREA: Rect = AREAS[0]!;
const CONFIG: TilingLayoutConfig = CONFIGS.default!;

/**
 * Whether `layout`'s panes overlap as the renderer lays it out. A few rich golden trees do at the lift (a pane pinned
 * static across a split is taller than its room, so it runs over its neighbour): there a pane's old place lies over a
 * pane the release did not move, which the library's `home-over-changed` rightly reports. That is the tree's own
 * geometry, not the adapter's, so conformance runs on the trees that tile.
 */
function overlaps(layout: TilingLayoutNode, area: Rect, config: TilingLayoutConfig): boolean {
  const rects = [...resolveLeafRects(layout, area, config).values()];
  return rects.some((a, i) =>
    rects.some((b, j) => j > i && Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1e-6 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1e-6),
  );
}

const treesFor = (config: TilingLayoutConfig): TilingDragTree[] =>
  goldenTrees()
    .filter(({ tree }) => !overlaps(tree, AREA, config))
    .map(({ tree }) => ({ layout: tree }));

/** The swap reducers' tree for a swap of `source` onto `target`: the whole group's slot swap for a group subject. */
function reducerSwap(tree: TilingLayoutNode, source: string, target: string, subject: DragSubject): TilingLayoutNode {
  const group = subject === "group" ? findGroupContainingLeaf(tree, source) : null;
  return group == null ? swapLeafTiles(tree, source, target) : swapGroupWithSlot(tree, group.id, target);
}

/** Every leaf of `node` with its tile. */
function leavesOf(node: TilingLayoutNode): TilingLeafNode[] {
  if (node.kind === "leaf") return [node];
  if (node.kind === "group") return [...node.members];
  return [...leavesOf(node.first), ...leavesOf(node.second)];
}

/** The renderer's rects of `layout`, by the tile each shown leaf carries. */
function rendererRectsByTile(layout: TilingLayoutNode, area: Rect, config: TilingLayoutConfig): Map<string, Rect> {
  const tileOf = new Map(leavesOf(layout).map((leaf) => [leaf.id, leaf.tileId]));
  const out = new Map<string, Rect>();
  for (const [leafId, rect] of resolveLeafRects(layout, area, config)) out.set(tileOf.get(leafId)!, rect);
  return out;
}

const near = (a: Rect | undefined, b: Rect | undefined, by = 1e-6): boolean =>
  !!a && !!b && Math.abs(a.x - b.x) <= by && Math.abs(a.y - b.y) <= by && Math.abs(a.width - b.width) <= by && Math.abs(a.height - b.height) <= by;

/** No pane has a least size: nothing is refused for fit. */
const NO_LEAST = (): { width: number; height: number } => ({ width: 0, height: 0 });

describe("the adapter conforms to the library's tiling drag", () => {
  for (const [name, config] of Object.entries(CONFIGS)) {
    it(`holds every property over the golden trees (${name}, the renderer's sizing and floors)`, () => {
      const options: TilingDragOptions<TilingDragTree, string> = {
        ...tilingDragSplitOptions(config),
        ops: createTilingDragOps(),
        area: AREA,
        min: () => ({ width: config.minPaneSizePx, height: config.minPaneSizePx }),
      };
      const trees = treesFor(config);
      expect(trees.length).toBeGreaterThan(50);
      const run = tilingConformance(trees, options, 10);
      expect(run.failures).toEqual([]);
      expect(run.ok).toBe(true);
      for (const property of ["subject-once", "swap-trades-slots", "swap-keeps-stack-mates", "release-first", "stack-moves-whole", "one-layout"] as const) {
        expect(run.counts[property].checked).toBeGreaterThan(0);
      }
    });
  }

  it("holds every property with no per-child callbacks, so the swap's exchange of rects is checked too", () => {
    const plain: TilingDragTree[] = goldenTrees()
      .filter(({ name }) => name.startsWith("plain-"))
      .map(({ tree }) => ({ layout: tree }));
    const run = tilingConformance(plain, { gap: CONFIG.gapPx, handle: CONFIG.handleSizePx, ops: createTilingDragOps(), area: AREA, min: NO_LEAST }, 10);
expect(run.failures).toEqual([]);
    expect(run.counts["swap-exchanges"].checked).toBeGreaterThan(0);
  });

  it("holds every property with the renderer's commit-time reconciliation as normalize", () => {
    const normalize = (layout: TilingLayoutNode): TilingLayoutNode =>
      normalizeLayout(layout, { containerWidthPx: AREA.width, containerHeightPx: AREA.height, config: CONFIG });
    // Conformance takes its trees as committed ones: reconciled already.
    const committed: TilingDragTree[] = goldenTrees()
      .filter(({ name }) => name.startsWith("plain-"))
      .map(({ tree }) => ({ layout: normalize(tree) }));
    const run = tilingConformance(committed, { ...tilingDragSplitOptions(CONFIG), ops: createTilingDragOps({ normalize }), area: AREA, min: NO_LEAST }, 10);
expect(run.failures).toEqual([]);
  });
});

describe("a held place's layout is the renderer's geometry of its tree", () => {
  it("for home, every swap, every side and every join of every subject of every golden tree", () => {
    const ops = createTilingDragOps();
    let checked = 0;
    for (const { tree } of goldenTrees()) {
      for (const leafId of readLeafNodeIds(tree)) {
        for (const subject of ["pane", "group"] as const) {
          const drag = createLayoutTilingDrag({ layout: tree, sourceLeafId: leafId, subject, container: AREA, config: CONFIG });
          expect(drag).not.toBeNull();
          const places = [{ kind: "home" as const }, ...[...drag!.base.layout.keys()].flatMap((at) => [
            { kind: "swap" as const, at },
            { kind: "beside" as const, at, side: "left" as const },
            { kind: "beside" as const, at, side: "bottom" as const },
            { kind: "join" as const, at },
          ])];
          for (const held of places) {
            const after = drag!.after(held);
            if (after.refusal != null || after.tree.layout == null) continue;
            const drawn = rendererRectsByTile(after.tree.layout, AREA, CONFIG);
            const laid = new Map([...after.layout].map(([tile, rect]) => [ops.stackOf!(after.tree, tile)?.active ?? tile, rect]));
            expect([...laid.keys()].sort()).toEqual([...drawn.keys()].sort());
            for (const [tile, rect] of laid) expect(near(rect, drawn.get(tile))).toBe(true);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it("also where the pane lands under another floor: a split floor crossed by a drop, a join into a group with a larger box; each leaves every pane what it is owed", () => {
    const ops = createTilingDragOps();
    let checked = 0;
    let splitFloorCrossed = 0;
    let joinedLargerBox = 0;
    for (const { tree } of goldenTrees()) {
      const leastBefore = paneLeastSize(tree, CONFIG);
      // Each pane's size now by tile: its drawn rect, a tab not shown its group's.
      const now = rendererRectsByTile(tree, AREA, CONFIG);
      for (const [leafId, rect] of resolveLeafRects(tree, AREA, CONFIG)) {
        for (const member of findGroupContainingLeaf(tree, leafId)?.members ?? []) if (!now.has(member.tileId)) now.set(member.tileId, rect);
      }
      for (const leaf of leavesOf(tree)) {
        const drag = createLayoutTilingDrag({ layout: tree, sourceLeafId: leaf.id, container: AREA, config: CONFIG });
        if (drag == null) continue;
        const lb = leastBefore(leaf.tileId);
        for (const at of drag.base.layout.keys()) {
          for (const held of [{ kind: "swap" as const, at }, { kind: "beside" as const, at, side: "left" as const }, { kind: "beside" as const, at, side: "bottom" as const }, { kind: "join" as const, at }]) {
            const after = drag.after(held);
            if (after.refusal != null || after.tree.layout == null) continue;
            const leastAfter = paneLeastSize(after.tree.layout, CONFIG);
            const drawn = rendererRectsByTile(after.tree.layout, AREA, CONFIG);
            // Drawn is laid out, and every pane drawn has what it is owed in the tree it is drawn in.
            const laid = new Map([...after.layout].map(([tile, rect]) => [ops.stackOf!(after.tree, tile)?.active ?? tile, rect]));
            for (const [tile, rect] of laid) {
              expect(near(rect, drawn.get(tile))).toBe(true);
              const l = leastAfter(tile);
              const was = now.get(tile);
              const owedWidth = was == null ? l.width : Math.min(l.width, was.width);
              const owedHeight = was == null ? l.height : Math.min(l.height, was.height);
              expect(rect.width).toBeGreaterThanOrEqual(owedWidth - 1e-6);
              expect(rect.height).toBeGreaterThanOrEqual(owedHeight - 1e-6);
            }
            const la = leastAfter(ops.stackOf!(after.tree, leaf.tileId)?.active ?? leaf.tileId);
            if (held.kind === "join") {
              if (la.width > lb.width + 1e-6 || la.height > lb.height + 1e-6) joinedLargerBox++;
            } else if (Math.abs(la.width - lb.width) > 1e-6 || Math.abs(la.height - lb.height) > 1e-6) {
              splitFloorCrossed++;
            }
            checked++;
          }
        }
      }
    }
    // Measured: 6365 places taken, 418 under another split's floor, 219 joined into a group with a larger box.
    expect(checked).toBeGreaterThan(3000);
    expect(splitFloorCrossed).toBeGreaterThan(200);
    expect(joinedLargerBox).toBeGreaterThan(100);
  });
});

describe("a swap commits the tree the swap reducers make", () => {
  it("after(swap).tree is the swap reducers' tree, for a pane and a whole group, onto every drawn pane, apart from the ratios its panes gave way to", () => {
    /** `node` with every split's ratio left out: what the change may write (`layOutChange`) aside. */
    const apartFromRatios = (node: TilingLayoutNode | null): unknown =>
      node == null || node.kind !== "split" ? node : { ...node, ratio: undefined, first: apartFromRatios(node.first), second: apartFromRatios(node.second) };
    let checked = 0;
    let gaveWay = 0;
    for (const { tree } of goldenTrees()) {
      for (const source of readLeafNodeIds(tree)) {
        for (const subject of ["pane", "group"] as const) {
          const drag = createLayoutTilingDrag({ layout: tree, sourceLeafId: source, subject, container: AREA, config: CONFIG });
          for (const target of resolveLeafRects(tree, AREA, CONFIG).keys()) {
            if (target === source) continue;
            const preview = resolveTilingSwapPreview(drag, target);
            if (preview == null) continue;
            const reducer = reducerSwap(tree, source, target, subject);
            expect(apartFromRatios(preview.layout)).toEqual(apartFromRatios(reducer));
            if (JSON.stringify(preview.layout) !== JSON.stringify(reducer)) gaveWay++;
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(500);
    // Most swaps fit as the reducers lay them out; a few have their panes give way.
    expect(gaveWay).toBeGreaterThan(0);
    expect(gaveWay).toBeLessThan(checked / 2);
  });

  it("the swap is refused (null) only where the library says the place is the subject's own", () => {
    const layout: TilingLayoutNode = {
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.5,
      first: {
        kind: "group",
        id: "g",
        members: [
          { kind: "leaf", id: "A", tileId: "a" },
          { kind: "leaf", id: "B", tileId: "b" },
          { kind: "leaf", id: "C", tileId: "c" },
        ],
        activeMemberId: "A",
      },
      second: { kind: "leaf", id: "D", tileId: "d" },
    };
    // A tab torn off its group, held over the group it left: its own place.
    const torn = createLayoutTilingDrag({ layout, sourceLeafId: "C", container: AREA, config: CONFIG });
    expect(resolveTilingSwapPreview(torn, "A")).toBeNull();
    expect(torn!.after({ kind: "swap", at: "a" }).refusal).toEqual({ code: "self" });
    // The same tab held over D: D takes its place in the group, at its index, and lands behind the group's active
    // tab, so its landing is the group's slot.
    const ontoD = resolveTilingSwapPreview(torn, "D");
    expect(ontoD).not.toBeNull();
    expect(findGroupContainingLeaf(ontoD!.layout, "D")!.members.map((m) => m.tileId)).toEqual(["a", "b", "d"]);
    expect(findGroupContainingLeaf(ontoD!.layout, "C")).toBeNull();
    expect(ontoD!.partnerRect).toEqual(torn!.lift.layout.get("a"));
  });

  it("names the subject as the library takes it: a pane by its tile, a group whole", () => {
    const layout: TilingLayoutNode = {
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.5,
      first: { kind: "group", id: "g", members: [{ kind: "leaf", id: "A", tileId: "a" }, { kind: "leaf", id: "B", tileId: "b" }], activeMemberId: "B" },
      second: { kind: "leaf", id: "D", tileId: "d" },
    };
    expect(tilingDragSubjectOf(layout, "A")).toEqual({ kind: "pane", pane: "a" });
    expect(tilingDragSubjectOf(layout, "B", "group")).toEqual({ kind: "stack", stack: { id: "g", members: ["a", "b"], active: "b" } });
    expect(tilingDragSubjectOf(layout, "D", "group")).toEqual({ kind: "pane", pane: "d" });
    expect(tilingDragSubjectOf(layout, "nope")).toBeNull();
  });
});

describe("the reported case: 02 held over 03 Install", () => {
  // The site's columns: 01 above 02 in the first column, then 03, 04, 05.
  const layout: TilingLayoutNode = {
    kind: "split",
    id: "s0",
    axis: "horizontal",
    ratio: 0.25,
    first: {
      kind: "split",
      id: "col1",
      axis: "vertical",
      ratio: 0.5,
      first: { kind: "leaf", id: "leaf-01", tileId: "hypr-tiling" },
      second: { kind: "leaf", id: "leaf-02", tileId: "features" },
    },
    second: {
      kind: "split",
      id: "s1",
      axis: "horizontal",
      ratio: 1 / 3,
      first: { kind: "leaf", id: "leaf-03", tileId: "install" },
      second: {
        kind: "split",
        id: "s2",
        axis: "horizontal",
        ratio: 0.5,
        first: { kind: "leaf", id: "leaf-04", tileId: "use-cases" },
        second: { kind: "leaf", id: "leaf-05", tileId: "seo" },
      },
    },
  };
  const area: Rect = { x: 0, y: 0, width: 1600, height: 900 };
  const drag = createLayoutTilingDrag({ layout, sourceLeafId: "leaf-02", container: area, config: CONFIG })!;
  const lift = drag.lift.layout;

  it("closes the gap at rest: 01 grows into 02's place", () => {
    expect(drag.home).toEqual(lift.get("features"));
    expect(drag.base.layout.get("hypr-tiling")!.height).toBeGreaterThan(lift.get("hypr-tiling")!.height);
  });

  it("over 03 the old place reopens: 01 gives the room back and 03 lands where 02 was", () => {
    const preview = resolveTilingSwapPreview(drag, "leaf-03")!;
    expect(preview).not.toBeNull();
    expect(preview.partnerTileId).toBe("install");
    expect(near(preview.partnerRect, lift.get("features"))).toBe(true);
    expect(near(preview.landing, lift.get("install"))).toBe(true);
    expect(near(preview.after.layout.get("hypr-tiling"), lift.get("hypr-tiling"))).toBe(true);
    // Only the partner moves from where it was drawn at the lift.
    expect(preview.after.moved.map((m) => m.pane)).toEqual(["install"]);
  });

  it("the release commits exactly what was shown", () => {
    const preview = resolveTilingSwapPreview(drag, "leaf-03")!;
    const committed = swapLeafTiles(layout, "leaf-02", "leaf-03");
    expect(preview.layout).toEqual(committed);
    const drawn = rendererRectsByTile(committed, area, CONFIG);
    for (const [tile, rect] of preview.after.layout) expect(near(rect, drawn.get(tile))).toBe(true);
  });

  it("is the reference adapter's answer on the same split (the library's own rule, not hypr's)", () => {
    const ops = createTilingDragOps();
    const split = ops.split({ layout })!;
    const reference = tilingDrag({ split }, { kind: "pane", pane: "features" }, { ...tilingDragSplitOptions(CONFIG), ops: splitTreeOps<string>(), area, min: NO_LEAST });
    const ours = drag.after({ kind: "swap", at: "install" });
    const theirs = reference.after({ kind: "swap", at: "install" });
    expect([...ours.layout.keys()].sort()).toEqual([...theirs.layout.keys()].sort());
    for (const [tile, rect] of theirs.layout) expect(near(ours.layout.get(tile), rect)).toBe(true);
  });
});

describe("deriveDropCommitTree: a release commits what the frame drew", () => {
  it("from the shown drag itself, its min and parts included, and else from a drag on the same min", () => {
    for (const { tree } of goldenTrees().slice(0, 6)) {
      const leaves = readLeafNodeIds(tree);
      if (leaves.length < 2) continue;
      const [source, other] = [leaves[0]!, leaves[1]!];
      const shown = createLayoutTilingDrag({ layout: tree, sourceLeafId: source, container: AREA, config: CONFIG });
      const tile = (findLeafByIdIn(tree, other) as TilingLeafNode).tileId;
      const after = shown!.after({ kind: "swap", at: tile });
      if (after.refusal || !after.tree.layout) continue;
      const target = { leafId: other, place: { kind: "swap", at: tile } } as unknown as DragResolvedTarget;
      const base = { layout: tree, sourceLeafId: source, target, container: AREA, config: CONFIG };
      expect(deriveDropCommitTree({ ...base, drag: shown })).toBe(after.tree.layout);
      expect(deriveDropCommitTree(base)).toEqual(after.tree.layout);
    }
  });

  it("a shown drag with parts and still panes is the one used, the same tree as a new object included; without it the still panes still refuse", () => {
    const leaf = (id: string, tileId: string): TilingLeafNode => ({ kind: "leaf", id, tileId }) as TilingLeafNode;
    const tree = { kind: "split", id: "r", axis: "horizontal", ratio: 0.5, first: leaf("A", "ta"), second: { kind: "split", id: "s", axis: "vertical", ratio: 0.5, first: leaf("B", "tb"), second: leaf("C", "tc") } } as TilingLayoutNode;
    const still = (tile: string): boolean => tile === "tc";
    const parts = tilingDragParts({ bands: new Map([["tb", [{ left: 0, top: 0, right: 0, height: 30 }]]]) });
    const shown = createLayoutTilingDrag({ layout: tree, sourceLeafId: "A", container: AREA, config: CONFIG, still, parts })!;
    const after = shown.after({ kind: "swap", at: "tb" });
    expect(after.refusal).toBeNull();
    const onB = { leafId: "B", place: { kind: "swap", at: "tb" } } as unknown as DragResolvedTarget;
    const base = { layout: tree, sourceLeafId: "A", container: AREA, config: CONFIG };
    expect(deriveDropCommitTree({ ...base, target: onB, drag: shown })).toBe(after.tree.layout);
    expect(deriveDropCommitTree({ ...base, layout: JSON.parse(JSON.stringify(tree)) as TilingLayoutNode, target: onB, drag: shown })).toBe(after.tree.layout);
    // A place on a still pane: the frame's drag refuses it, and so does a drag made here with the same still panes.
    expect(shown.after({ kind: "swap", at: "tc" }).refusal).not.toBeNull();
    const onC = { leafId: "C", place: { kind: "swap", at: "tc" } } as unknown as DragResolvedTarget;
    const free = createLayoutTilingDrag({ layout: tree, sourceLeafId: "A", container: AREA, config: CONFIG })!.after({ kind: "swap", at: "tc" });
    expect(deriveDropCommitTree({ ...base, target: onC })).toEqual(free.tree.layout);
    expect(deriveDropCommitTree({ ...base, target: onC, still })).toBeNull();
  });

  it("commits nothing (null) without a held place, at home, on the pane itself, or on a refused place: no fallback", () => {
    const leaf = (id: string, tileId: string): TilingLeafNode => ({ kind: "leaf", id, tileId }) as TilingLeafNode;
    const tree = { kind: "split", id: "r", axis: "horizontal", ratio: 0.5, first: leaf("A", "ta"), second: leaf("B", "tb") } as TilingLayoutNode;
    const base = { layout: tree, sourceLeafId: "A", container: AREA, config: CONFIG };
    const classified = { leafId: "B", action: "edge-insert", finalEdge: "left", selectedSplitZone: "left" } as unknown as DragResolvedTarget;
    expect(deriveDropCommitTree({ ...base, target: null })).toBeNull();
    expect(deriveDropCommitTree({ ...base, target: classified })).toBeNull();
    expect(deriveDropCommitTree({ ...base, target: { ...classified, place: { kind: "home" } } as DragResolvedTarget })).toBeNull();
    expect(deriveDropCommitTree({ ...base, target: { ...classified, leafId: "A", place: { kind: "swap", at: "ta" } } as DragResolvedTarget })).toBeNull();
    // A drop on B's top halves both panes' height, under the 700 px least height they both have now: refused.
    const tight = { ...base, config: { ...CONFIG, minPaneSizePx: 700 } };
    const side = { ...classified, place: { kind: "beside", at: "tb", side: "top" } } as DragResolvedTarget;
    expect(createLayoutTilingDrag(tight)!.after(side.place!).refusal).not.toBeNull();
    expect(deriveDropCommitTree({ ...tight, target: side })).toBeNull();
  });
});

describe("deriveDropPreviewTree: dragMode preview draws the tree a release commits", () => {
  it("is after(place).tree, from the shown drag, for every held swap and beside", () => {
    let checked = 0;
    for (const { tree } of goldenTrees()) {
      const leaves = readLeafNodeIds(tree);
      if (leaves.length < 2) continue;
      const source = leaves[0]!;
      const shown = createLayoutTilingDrag({ layout: tree, sourceLeafId: source, container: AREA, config: CONFIG });
      if (shown == null) continue;
      for (const other of leaves.slice(1)) {
        const tile = (findLeafByIdIn(tree, other) as TilingLeafNode).tileId;
        const places = [
          { place: { kind: "swap", at: tile }, action: "swap", finalEdge: null },
          ...(["left", "right", "top", "bottom"] as const).map((side) => ({ place: { kind: "beside" as const, at: tile, side }, action: "edge-insert", finalEdge: side })),
        ] as const;
        for (const { place, action, finalEdge } of places) {
          const after = shown.after(place);
          if (after.refusal != null || after.tree.layout == null) continue;
          const target = { leafId: other, zone: finalEdge ?? "center", action, finalEdge, selectedSplitZone: null, blockedReason: null, place } as unknown as DragResolvedTarget;
          const params = { layout: tree, sourceLeafId: source, target, container: AREA, config: CONFIG, drag: shown };
          expect(deriveDropPreviewTree(params)).toBe(deriveDropCommitTree(params));
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
});

describe("tilingHitPaneCenter: the debug overlay's center is the hit's", () => {
  const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: `t${id}` }) as TilingLeafNode;
  const regions = { regions: { centerX: 0.34, centerY: 0.34 } };

  it("a run neighbor's swap spans the run's share across it, reaches its far edge, and leaves the facing quarter to home", () => {
    const layout = { kind: "split", id: "r", axis: "horizontal", ratio: 0.5, first: leaf("A"), second: leaf("B") } as TilingLayoutNode;
    const hit = createLayoutTilingDrag({ layout, sourceLeafId: "A", container: AREA, config: CONFIG })!.hit("lift", regions);
    const rects = resolveLeafRects(layout, AREA, CONFIG);
    const rect = rects.get("B")!;
    const center = tilingHitPaneCenter(hit, rect)!;
    const spans = [(center.right - center.left) / rect.width, (center.bottom - center.top) / rect.height].sort((a, b) => a - b);
    // Along the run: from the far edge to the home band at the edge facing A, a quarter of the pane deep.
    expect(spans[1]).toBeCloseTo(0.75, 2);
    expect(spans[0]).toBeCloseTo(0.56, 1);
    const alongX = rect.x > rects.get("A")!.x;
    const [facing, far] = alongX ? [center.left, rect.width - center.right] : [center.top, rect.height - center.bottom];
    expect(far).toBe(0);
    expect(facing).toBeCloseTo((alongX ? rect.width : rect.height) * 0.25, 0);
  });

  it("a pane that is no run neighbor keeps the configured center, and home has none", () => {
    const layout = {
      kind: "split",
      id: "r",
      axis: "horizontal",
      ratio: 0.5,
      first: leaf("A"),
      second: { kind: "split", id: "s", axis: "vertical", ratio: 0.5, first: leaf("B"), second: { kind: "split", id: "u", axis: "horizontal", ratio: 0.5, first: leaf("C"), second: leaf("D") } },
    } as TilingLayoutNode;
    const hit = createLayoutTilingDrag({ layout, sourceLeafId: "C", container: AREA, config: CONFIG })!.hit("lift", regions);
    const rects = resolveLeafRects(layout, AREA, CONFIG);
    const a = rects.get("A")!;
    const center = tilingHitPaneCenter(hit, a)!;
    expect((center.right - center.left) / a.width).toBeCloseTo(0.34, 1);
    expect((center.bottom - center.top) / a.height).toBeCloseTo(0.34, 1);
    expect(tilingHitPaneCenter(hit, rects.get("C")!)).toBeNull();
  });
});

describe("tilingDragParts: each group its own strip; a group's title bar for whichever member it draws", () => {
  const leaf = (id: string, tileId: string): TilingLeafNode => ({ kind: "leaf", id, tileId }) as TilingLeafNode;
  const group = (id: string, members: TilingLeafNode[], active: string): TilingLayoutNode => ({ kind: "group", id, members, activeMemberId: active }) as TilingLayoutNode;
  const layout: TilingLayoutNode = { kind: "split", id: "r", axis: "horizontal", ratio: 0.5, first: group("g1", [leaf("a", "ta"), leaf("b", "tb")], "a"), second: group("g2", [leaf("c", "tc"), leaf("d", "td")], "c") } as TilingLayoutNode;
  const rect: Rect = { x: 0, y: 0, width: 400, height: 300 };
  const strip = (top: number, height: number) => ({ top, height, left: 4, gap: 4, widths: new Map([["ta", 100], ["tb", 100], ["tc", 100], ["td", 100]]) });
  const parts = tilingDragParts({
    strip: strip(0, 30),
    strips: new Map([["g1", strip(0, 30)], ["g2", strip(10, 44)]]),
    bands: new Map([["g1", [{ left: 0, top: 0, right: 0, height: 60 }]]]),
  });

  it("measures per group", () => {
    expect(parts(layout, "ta", rect).find((p) => p.key === "strip")!.rect.height).toBe(30);
    expect(parts(layout, "tc", rect).find((p) => p.key === "strip")!.rect).toEqual({ x: 0, y: 10, width: 400, height: 44 });
  });

  it("a group drawn as another member (after a torn tab) keeps its title bar", () => {
    const torn: TilingLayoutNode = { ...(layout as Extract<TilingLayoutNode, { kind: "split" }>), first: group("g1", [leaf("b", "tb"), leaf("e", "te")], "b") } as TilingLayoutNode;
    expect(parts(torn, "tb", rect).some((p) => p.key === "band")).toBe(true);
  });
});

function findLeafByIdIn(node: TilingLayoutNode, id: string): TilingLeafNode | null {
  if (node.kind === "leaf") return node.id === id ? node : null;
  if (node.kind === "group") return node.members.find((m) => m.id === id) ?? null;
  return findLeafByIdIn(node.first, id) ?? findLeafByIdIn(node.second, id);
}
