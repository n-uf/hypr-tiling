/**
 * The drag's hit half on hypr-tiling's own adapter: `@n-uf/placement/tiling`'s seven hit properties
 * (`tilingHitConformance`), on both bases, over layouts with splits, a tab group and pane parts (a group's tab strip
 * with a slot per member, a title bar band on every pane), as the renderer declares them at the lift; and under
 * hypr's fold, with the fold's own properties (a rail takes no drop, the named case is refused).
 */
import { tilingHitConformance, type TilingHitProperty } from "@n-uf/placement/testing";
import type { TilingDragOptions } from "@n-uf/placement/tiling";
import { foldDragLayoutOf } from "../engine/fold-layout";
import {
  createTilingDragOps,
  tilingDragParts,
  tilingDragSplitOptions,
  type TilingDragTree,
} from "../engine/tiling-drag-tree";
import type { TilingLayoutConfig, TilingLayoutNode } from "../engine/types";

const config: TilingLayoutConfig = { gapPx: 6, minPaneSizePx: 96, handleSizePx: 4 };
const L = (id: string, tileId: string): TilingLayoutNode => ({ kind: "leaf", id, tileId }) as TilingLayoutNode;
const split = (id: string, axis: "horizontal" | "vertical", ratio: number, first: TilingLayoutNode, second: TilingLayoutNode): TilingLayoutNode =>
  ({ kind: "split", id, axis, ratio, first, second }) as TilingLayoutNode;
const group = (id: string, members: TilingLayoutNode[], active: string): TilingLayoutNode =>
  ({ kind: "group", id, members, activeMemberId: active }) as TilingLayoutNode;

const three: TilingLayoutNode = split("root", "horizontal", 0.5, L("la", "a"), split("right", "vertical", 0.5, L("lb", "b"), L("lc", "c")));
const grouped: TilingLayoutNode = split("root", "horizontal", 0.5, L("la", "a"), group("g", [L("lb", "b"), L("lc", "c"), L("ld", "d")], "lb"));
const column: TilingLayoutNode = split(
  "root",
  "horizontal",
  0.26,
  split("col", "vertical", 0.66, group("hero", [L("l1", "t1"), L("l2", "t2"), L("l3", "t3")], "l1"), L("l4", "t4")),
  split("rest", "horizontal", 0.5, L("l5", "t5"), split("far", "horizontal", 0.6, L("l6", "t6"), L("l7", "t7"))),
);
const four: TilingLayoutNode = split("root", "vertical", 0.4, split("top", "horizontal", 0.3, L("la", "a"), L("lb", "b")), split("bottom", "horizontal", 0.7, L("lc", "c"), L("ld", "d")));

const tiles: readonly string[] = ["a", "b", "c", "d", "t1", "t2", "t3", "t4", "t5", "t6", "t7"];
const parts = tilingDragParts({
  strip: { top: 0, height: 30, left: 4, gap: 4, widths: new Map(tiles.map((t: string, i: number): [string, number] => [t, 110 + 10 * (i % 3)])) },
  bands: new Map(tiles.map((t: string): [string, ReadonlyArray<{ left: number; top: number; right: number; height: number }>] => [t, [{ left: 0, top: 0, right: 0, height: 37 }]])),
});

const options: TilingDragOptions<TilingDragTree, string> = {
  ...tilingDragSplitOptions(config),
  ops: createTilingDragOps({ parts }),
  area: { x: 0, y: 0, width: 1408, height: 868 },
  min: () => ({ width: config.minPaneSizePx, height: config.minPaneSizePx }),
};

/** The properties checked only under a fold. */
const FOLD_ONLY: ReadonlySet<TilingHitProperty> = new Set<TilingHitProperty>(["spine-no-place", "named-case-refused"]);
/** The property checked only when the adapter withholds places (returns `null`). */
const WITHHELD_ONLY: ReadonlySet<TilingHitProperty> = new Set<TilingHitProperty>(["withheld-refused"]);

describe("the drag's hit on hypr-tiling's adapter: the seven properties", () => {
  it("hold on splits, a tab group and the home column, both bases", () => {
    const run = tilingHitConformance<TilingDragTree, string>([three, grouped, column, four].map((layout) => ({ layout })), options);
    expect(run.failures).toEqual([]);
    for (const [name, c] of Object.entries(run.counts)) {
      if (!FOLD_ONLY.has(name as TilingHitProperty) && !WITHHELD_ONLY.has(name as TilingHitProperty)) {
        expect(c.checked).toBeGreaterThan(0);
      }
    }
    expect(run.ok).toBe(true);
  });

  it("hold under grouping.groupOnDrop: false, with an explicit floor on withheld-refused", () => {
    const strip = { top: 0, height: 30, left: 4, gap: 4, widths: new Map(tiles.map((t: string, i: number): [string, number] => [t, 110 + 10 * (i % 3)])) };
    const noGroupParts = tilingDragParts(
      {
        strips: new Map([["g", strip]]),
        bands: new Map(tiles.map((t: string): [string, ReadonlyArray<{ left: number; top: number; right: number; height: number }>] => [t, [{ left: 0, top: 0, right: 0, height: 37 }]])),
      },
      { groupOnDrop: false, ownGroupId: "g" },
    );
    const run = tilingHitConformance<TilingDragTree, string>([three, grouped, column, four].map((layout) => ({ layout })), {
      ...options,
      ops: createTilingDragOps({ parts: noGroupParts, groupOnDrop: false }),
    });
    expect(run.failures).toEqual([]);
    expect(run.counts["withheld-refused"].checked).toBeGreaterThan(0);
    for (const [name, c] of Object.entries(run.counts)) {
      if (!FOLD_ONLY.has(name as TilingHitProperty)) {
        expect(c.checked).toBeGreaterThan(0);
      }
    }
    expect(run.ok).toBe(true);
  });

  it("hold under hypr's fold, where the home column folds: a rail takes no drop", () => {
    const folding: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8, fold: { minPanePx: { width: 220, height: 200 } } };
    for (const area of [
      { x: 0, y: 0, width: 390, height: 844 },
      { x: 0, y: 0, width: 844, height: 390 },
    ]) {
      const laid = foldDragLayoutOf(column, folding, []);
      expect(laid.fold).toBeDefined();
      const run = tilingHitConformance<TilingDragTree, string>([{ layout: column }], {
        ...laid.options,
        fold: laid.fold!,
        ops: createTilingDragOps({ parts }),
        area,
        min: () => ({ width: 0, height: 0 }),
      });
      expect(run.failures).toEqual([]);
      expect(run.counts["spine-no-place"].checked).toBeGreaterThan(0);
      expect(run.ok).toBe(true);
    }
  });
});
