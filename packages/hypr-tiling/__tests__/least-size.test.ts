/**
 * Each pane's least size, and the two rules every move reads it by (placement's `tilingDrag` and `layOutChange`):
 *
 * - **One least size.** A pane's width and height under which it does not work: its `minBBoxPx` in both dimensions,
 *   else the host's floor chain (the nearest split along that dimension's `minPaneSizePx`, then the config's); a
 *   collapsed pane its title bar; a tab group the largest of its members'. The pointer drag, the drop commit and the
 *   keyboard move read this one function.
 * - **A drop breaks no pane.** A pane is owed its least size in the place it lands, or its size now where that is
 *   smaller (the least size is asked for the tree the drop makes, `treeLeastSize`, never the tree it started from). A
 *   place is refused only when the layout it makes leaves some pane under that; a place taken commits a tree whose
 *   drawn layout (hypr-tiling's own geometry) leaves every pane at least what it is owed.
 */
import { describe, expect, it } from "@jest/globals";
import { expandLeafToFit } from "../engine/expand";
import { foldSplitOf, treeLeastSize } from "../engine/fold-layout";
import { paneLeastSize } from "../engine/least-size";
import { resolveLeafRects, type TilingRect } from "../engine/leaf-geometry";
import { findGroupContainingLeaf, findLeafById, readLeafNodeIds, setLeafCollapsed } from "../engine/state";
import { createLayoutTilingDrag, resolveTilingMove } from "../engine/tiling-drag-tree";
import type { TilingLayoutConfig, TilingLayoutNode, TilingLeafNode } from "../engine/types";
import { AREAS, CONFIGS, goldenTrees } from "./golden/cases";

const EPS = 1e-6;
const leaf = (id: string, more: Partial<TilingLeafNode> = {}): TilingLeafNode => ({ kind: "leaf", id, tileId: id, ...more });

describe("one least size", () => {
  const config: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 96, collapsedExtentPx: 30 };

  it("a pane's box in both dimensions, else the floor chain: the nearest split along that dimension, then the config", () => {
    const tree: TilingLayoutNode = {
      kind: "split",
      id: "row",
      axis: "horizontal",
      ratio: 0.5,
      minPaneSizePx: 70,
      first: leaf("boxed", { minBBoxPx: { widthPx: 300, heightPx: 62 } }),
      second: { kind: "split", id: "col", axis: "vertical", ratio: 0.5, first: leaf("half", { minBBoxPx: { heightPx: 50 } }), second: leaf("plain") },
    };
    const least = paneLeastSize(tree, config);
    expect(least("boxed")).toEqual({ width: 300, height: 62 });
    // No width of its own: the row's floor, the split along the width.
    expect(least("half")).toEqual({ width: 70, height: 50 });
    // No height split's floor: the config's.
    expect(least("plain")).toEqual({ width: 70, height: 96 });
    expect(least("absent")).toEqual({ width: 0, height: 0 });
  });

  it("while folding is on, the fold config's floor sits in the chain where the drawn floor reads it: after the split's, before the config's", () => {
    const tree: TilingLayoutNode = {
      kind: "split",
      id: "row",
      axis: "horizontal",
      ratio: 0.5,
      minPaneSizePx: 70,
      first: leaf("left"),
      second: { kind: "split", id: "col", axis: "vertical", ratio: 0.5, first: leaf("top"), second: leaf("bottom", { minBBoxPx: { heightPx: 50 } }) },
    };
    const folding: TilingLayoutConfig = { ...config, fold: { minPanePx: { width: 140, height: 60 } } };
    const least = paneLeastSize(tree, folding);
    // Width: the row's own floor wins. Height: no height split sets one, so the fold's, not the config's 96.
    expect(least("top")).toEqual({ width: 70, height: 60 });
    expect(least("bottom")).toEqual({ width: 70, height: 50 });
    expect(paneLeastSize(tree, { ...folding, fold: false })("top")).toEqual({ width: 70, height: 96 });
    expect(paneLeastSize(tree, { ...config, fold: { minPanePx: 40 } })("left")).toEqual({ width: 70, height: 40 });
  });

  it("a collapsed pane needs its title bar, in both dimensions, whatever its box or restore size", () => {
    const tree = setLeafCollapsed(
      { kind: "split", id: "col", axis: "vertical", ratio: 0.5, first: leaf("bar", { minBBoxPx: { widthPx: 400, heightPx: 300 } }), second: leaf("rest") },
      "bar",
      true,
      30,
    );
    expect(paneLeastSize(tree, config)("bar")).toEqual({ width: 30, height: 30 });
  });

  it("a tab group: the largest of its members' in each dimension; a member, torn off, its own", () => {
    const tree: TilingLayoutNode = {
      kind: "group",
      id: "g",
      activeMemberId: "a",
      members: [leaf("a", { minBBoxPx: { widthPx: 120 } }), leaf("b", { minBBoxPx: { heightPx: 200 } })],
    };
    const least = paneLeastSize(tree, config);
    expect(least("a")).toEqual({ width: 120, height: 200 });
    expect(least("b")).toEqual({ width: 96, height: 200 });
  });

  it("one least size: the keyboard move reads the one function the pointer drag reads", () => {
    // B's box is 950 px wide, as wide as it is now: swapped into the row beside A (owed 96), it would get at most
    // 904. Refused by both.
    const tree: TilingLayoutNode = {
      kind: "split",
      id: "col",
      axis: "vertical",
      ratio: 0.6,
      first: leaf("B", { minBBoxPx: { widthPx: 950 } }),
      second: { kind: "split", id: "row", axis: "horizontal", ratio: 0.5, first: leaf("A"), second: leaf("C") },
    };
    const container = { width: 1000, height: 500 };
    const drag = createLayoutTilingDrag({ layout: tree, sourceLeafId: "A", container, config });
    const pointer = drag!.after({ kind: "beside", at: "C", side: "top" }).refusal;
    const keyboard = resolveTilingMove({ layout: tree, move: { kind: "insert-adjacent", sourceLeafId: "A", targetLeafId: "C", placement: "top" }, container, config }).refusal;
    expect(pointer).toEqual(keyboard);
    const boxed = resolveTilingMove({ layout: tree, move: { kind: "swap-panes", sourceLeafId: "B", targetLeafId: "C" }, container, config });
    expect(boxed.refusal).toEqual(createLayoutTilingDrag({ layout: tree, sourceLeafId: "B", container, config })!.after({ kind: "swap", at: "C" }).refusal);
    expect(boxed.refusal).toMatchObject({ code: "fit", pane: "B", dimension: "width", needs: 950 });
  });
});

/** Each golden tree as it is and with its last leaf collapsed, on two areas under two configs, dragging its first two panes. */
function* drags(): Generator<{ tree: TilingLayoutNode; source: string; area: TilingRect; config: TilingLayoutConfig }> {
  for (const { tree: plain } of goldenTrees()) {
    const ids = readLeafNodeIds(plain);
    const collapsed = setLeafCollapsed(plain, ids[ids.length - 1]!, true, 28);
    for (const tree of collapsed === plain ? [plain] : [plain, collapsed]) {
      for (const config of [CONFIGS.default!, CONFIGS.body!]) {
        for (const a of [AREAS[0]!, AREAS[2]!]) {
          for (const source of ids.slice(0, 2)) yield { tree, source, area: { x: 0, y: 0, width: a.width, height: a.height }, config };
        }
      }
    }
  }
}

/** Each drawn pane's rect by tile, as hypr-tiling's geometry lays `tree` out. */
function rectsByTile(tree: TilingLayoutNode, area: TilingRect, config: TilingLayoutConfig): Map<string, TilingRect> {
  const out = new Map<string, TilingRect>();
  for (const [id, r] of resolveLeafRects(tree, area, config)) {
    const tile = findLeafById(tree, id)?.tileId;
    if (tile != null) out.set(tile, r);
  }
  return out;
}

/** Each pane's size now: its drawn rect, a tab not shown its group's (the place it is in). */
function nowByTile(tree: TilingLayoutNode, area: TilingRect, config: TilingLayoutConfig): Map<string, TilingRect> {
  const out = rectsByTile(tree, area, config);
  for (const [id, r] of resolveLeafRects(tree, area, config)) {
    for (const member of findGroupContainingLeaf(tree, id)?.members ?? []) if (!out.has(member.tileId)) out.set(member.tileId, r);
  }
  return out;
}

describe("a drop breaks no pane, over the golden trees, judged on hypr-tiling's own layout", () => {
  it("a place taken leaves every pane what it is owed; a place refused for fit names a pane the plain change leaves short, with what it is owed", () => {
    let taken = 0;
    let refused = 0;
    for (const { tree, source, area, config } of drags()) {
      const drag = createLayoutTilingDrag({ layout: tree, sourceLeafId: source, container: area, config });
      if (drag == null) continue;
      const plainDrag = createLayoutTilingDrag({ layout: tree, sourceLeafId: source, container: area, config, min: () => ({ width: 0, height: 0 }) })!;
      const now = nowByTile(tree, area, config);
      // A pane is owed its least size in the place it lands (the tree the place makes), or its size now where that is smaller.
      const owedIn = (placed: TilingLayoutNode | null) => (tile: string): { width: number; height: number } => {
        const l = paneLeastSize(placed ?? tree, config)(tile);
        const r = now.get(tile);
        return r == null ? l : { width: Math.min(l.width, r.width), height: Math.min(l.height, r.height) };
      };
      for (const at of drag.base.layout.keys()) {
        for (const place of [{ kind: "swap" as const, at }, { kind: "beside" as const, at, side: "left" as const }, { kind: "beside" as const, at, side: "bottom" as const }]) {
          const after = drag.after(place);
          // A refused place commits nothing (its tree is the lift's): the tree it would have made is the one laid out with no
          // least size asked, whose structure is the change's.
          const owed = owedIn(after.refusal == null ? after.tree.layout : plainDrag.after(place).tree.layout);
          if (after.refusal == null && after.tree.layout != null) {
            for (const [tile, r] of rectsByTile(after.tree.layout, area, config)) {
              const o = owed(tile);
              expect(r.width).toBeGreaterThanOrEqual(o.width - EPS);
              expect(r.height).toBeGreaterThanOrEqual(o.height - EPS);
            }
            taken++;
          } else if (after.refusal?.code === "fit") {
            const { pane, dimension, needs, gets } = after.refusal;
            expect(needs).toBeCloseTo(owed(pane)[dimension], 6);
            expect(gets).toBeLessThan(needs - EPS);
            // The change as plainly laid out (no pane giving way) leaves some pane short of what it is owed, or folds one.
            const plain = plainDrag.after(place).tree.layout;
            if (plain != null) {
              const drawn = rectsByTile(plain, area, config);
              const short = [...drawn].some(([tile, r]) => r.width < owed(tile).width - EPS || r.height < owed(tile).height - EPS);
              expect(short || drawn.size < rectsByTile(tree, area, config).size).toBe(true);
            }
            refused++;
          }
        }
      }
    }
    expect(taken).toBeGreaterThan(5000);
    expect(refused).toBeGreaterThan(200);
  });

  it("a collapsed pane is dragged and dropped under the defaults: it is owed its title bar, not its open box", () => {
    const config: TilingLayoutConfig = { gapPx: 6, handleSizePx: 4, minPaneSizePx: 96 };
    // A 62 px band (its box) over an editor, a collapsed pane beside them.
    const open: TilingLayoutNode = {
      kind: "split",
      id: "row",
      axis: "horizontal",
      ratio: 0.7,
      first: { kind: "split", id: "col", axis: "vertical", ratio: 0.1, first: leaf("band", { minBBoxPx: { heightPx: 62 } }), second: leaf("editor") },
      second: { kind: "split", id: "side", axis: "vertical", ratio: 0.5, first: leaf("notes", { minBBoxPx: { widthPx: 300, heightPx: 400 } }), second: leaf("log") },
    };
    const tree = setLeafCollapsed(open, "notes", true, 28);
    const container = { width: 1200, height: 700 };
    const drag = createLayoutTilingDrag({ layout: tree, sourceLeafId: "notes", container, config })!;
    expect(drag.after({ kind: "swap", at: "band" }).refusal).toBeNull();
    expect(drag.after({ kind: "beside", at: "editor", side: "bottom" }).refusal).toBeNull();
    const band = createLayoutTilingDrag({ layout: tree, sourceLeafId: "band", container, config })!;
    expect(band.after({ kind: "beside", at: "log", side: "top" }).refusal).toBeNull();
  });

  it("a collapsed pane swapped into a narrow place across the axis keeps only its title bar: its box is not read", () => {
    const config: TilingLayoutConfig = { gapPx: 6, handleSizePx: 4, minPaneSizePx: 96 };
    // notes (box 300 wide) collapsed in the wide column; log is 150 px wide. Swapped, notes is collapsed along the width
    // there, 28 px wide: owed its title bar, not its 300 px box.
    const open: TilingLayoutNode = {
      kind: "split",
      id: "row",
      axis: "horizontal",
      ratio: 0.875,
      first: { kind: "split", id: "col", axis: "vertical", ratio: 0.5, first: leaf("notes", { minBBoxPx: { widthPx: 300, heightPx: 200 } }), second: leaf("editor") },
      second: leaf("log"),
    };
    const tree = setLeafCollapsed(open, "notes", true, 28);
    const drag = createLayoutTilingDrag({ layout: tree, sourceLeafId: "notes", container: { width: 1200, height: 700 }, config })!;
    expect(drag.after({ kind: "swap", at: "log" }).refusal).toBeNull();
  });

  it("a swap that re-axes a collapsed pane is taken, and the pane's least size is its title bar in both dimensions, before and after", () => {
    const config: TilingLayoutConfig = { gapPx: 6, handleSizePx: 4, minPaneSizePx: 96 };
    // notes is collapsed in a column (along the height); swapped into the row, it is collapsed along the width.
    const open: TilingLayoutNode = {
      kind: "split",
      id: "row",
      axis: "horizontal",
      ratio: 0.6,
      first: { kind: "split", id: "col", axis: "vertical", ratio: 0.5, first: leaf("notes", { minBBoxPx: { widthPx: 300, heightPx: 200 } }), second: leaf("editor") },
      second: leaf("log"),
    };
    const tree = setLeafCollapsed(open, "notes", true, 28);
    expect(findLeafById(tree, "notes")!.collapsedDimension).toBe("height");
    expect(paneLeastSize(tree, config)("notes")).toEqual({ width: 28, height: 28 });
    const area = { x: 0, y: 0, width: 1200, height: 700 };
    const after = createLayoutTilingDrag({ layout: tree, sourceLeafId: "notes", container: area, config })!.after({ kind: "swap", at: "log" });
    expect(after.refusal).toBeNull();
    const committed = after.tree.layout!;
    const notes = findLeafById(committed, "notes")!;
    expect(notes.collapsed).toBe(true);
    expect(notes.collapsedDimension).toBe("width");
    expect(paneLeastSize(committed, config)("notes")).toEqual({ width: 28, height: 28 });
    const drawn = resolveLeafRects(committed, area, config).get("notes")!;
    expect(drawn.width).toBeCloseTo(28, 6);
    expect(drawn.height).toBeGreaterThan(28);
  });
});

describe("what can fit, does", () => {
  it("what can fit, does: a swap that fits once the panes give way is taken, and the tree it commits draws every pane what it is owed", () => {
    const config: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 96 };
    // B's box is 300 px high, as high as it is now; swapped into the row's place (200 px), the column gives way.
    const tree: TilingLayoutNode = {
      kind: "split",
      id: "col",
      axis: "vertical",
      ratio: 0.6,
      first: leaf("B", { minBBoxPx: { heightPx: 300 } }),
      second: { kind: "split", id: "row", axis: "horizontal", ratio: 0.5, first: leaf("A"), second: leaf("C") },
    };
    const area = { x: 0, y: 0, width: 1000, height: 500 };
    const after = createLayoutTilingDrag({ layout: tree, sourceLeafId: "B", container: area, config })!.after({ kind: "swap", at: "C" });
    expect(after.refusal).toBeNull();
    const drawn = rectsByTile(after.tree.layout!, area, config);
    expect(drawn.get("B")!.height).toBeGreaterThanOrEqual(300 - EPS);
    expect(drawn.get("C")!.height).toBeGreaterThanOrEqual(96 - EPS);
  });
});

describe("min is answered for the tree being laid out, never for a subtree of it", () => {
  const config: TilingLayoutConfig = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 96, collapsedExtentPx: 28 };
  // The row's floor (140 px) reaches A through the column: A owes 140 px of width in the row, and only the config's 96 alone.
  const col: TilingLayoutNode = { kind: "split", id: "col", axis: "vertical", ratio: 0.5, first: leaf("A"), second: leaf("B") };
  const row: TilingLayoutNode = { kind: "split", id: "row", axis: "horizontal", ratio: 0.5, minPaneSizePx: 140, first: leaf("X"), second: col };

  it("a root is answered with the floors of its ancestors; a mapped subtree is refused rather than answered without them", () => {
    const min = treeLeastSize(config);
    expect(min("A", foldSplitOf(row)).width).toBe(140);
    // The control: laid out alone, the same pane owes less, so a quiet answer for the subtree would lose the floor.
    expect(paneLeastSize(col, config)("A").width).toBe(96);
    const mapped = foldSplitOf(row);
    const subtree = "pane" in mapped ? mapped : mapped.b;
    expect(() => min("A", subtree)).toThrow(/subtree/);
  });

  it("an expand asks only for roots: it opens a pane whose least size comes from an ancestor, at that size", () => {
    const collapsed = setLeafCollapsed(row, "A", true, 28);
    const at = { x: 0, y: 0, width: 800, height: 600 };
    const { layout, short } = expandLeafToFit(collapsed, "A", at, config, 28);
    expect(short).toBeNull();
    expect(resolveLeafRects(layout, at, config).get("A")!.width).toBeGreaterThanOrEqual(140 - EPS);
  });
});
