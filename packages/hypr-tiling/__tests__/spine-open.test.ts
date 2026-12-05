/**
 * Parking a held pane on a spine opens it (`engine/spine-open.ts`), without the renderer:
 * - the switch: `fold.springLoad` absent → on at 500 ms; `{}` → 500 ms; `false` or `null` → off; `dwellMs` 0 fires on
 *   the first tick; a negative `dwellMs` reads 0; no fold → off;
 * - the key: the pane the read names under the pointer, never one the drag holds, never in an end zone with room;
 * - the dwell: 499 ms on one pane fires nothing, 500 ms fires it; another pane restarts it; a gap (no pane) stops it,
 *   and back on the same pane it starts from 0;
 * - the open lays the drag out as a click on the segment would: over the golden trees, both phone configs and five
 *   stages, the lift after the open is the fold layout of the tree with `foldOrderToFront(lift.order, P)`, every pane
 *   rect and every spine segment (the held pane's slot included), and P is drawn open; the open calls the click's
 *   order function;
 * - a release that places nothing after an open keeps what was drawn: the held pane first, then the panes drawn open.
 */
import { describe, expect, it } from "@jest/globals";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Rect } from "@n-uf/placement/tiling";
import { foldLayoutSpinesOf, resolveFoldLayoutInOrder } from "../engine/fold-layout";
import { carriedEndOrder, foldOrderToFront } from "../engine/fold-order";
import {
  SPINE_DWELL_IDLE,
  parkEndOrder,
  resolveFoldSpringLoad,
  spineDwellFireAt,
  spineDwellHover,
  spineDwellTick,
  spineOpenOrder,
  spineParkKey,
  type SpineDwellState,
} from "../engine/spine-open";
import { readLeafNodeIds } from "../engine/state";
import { createLayoutTilingDrag } from "../engine/tiling-drag-tree";
import type { TilingFoldConfig, TilingLayoutConfig, TilingLayoutNode, TilingLeafNode } from "../engine/types";
import { goldenTrees } from "./golden/cases";

const FOLD: TilingFoldConfig = { minPanePx: { width: 240, height: 180 }, spineSizePx: 14 };
const PHONE: TilingLayoutConfig = { gapPx: 2, minPaneSizePx: 180, handleSizePx: 2, fold: FOLD };
const DESKTOP: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8, fold: { minPanePx: 180, spineSizePx: 20 } };
const ON = resolveFoldSpringLoad(FOLD)!;

describe("the switch: fold.springLoad", () => {
  it("absent: on at 500 ms; {} and nullish fields: 500 ms; false and null: off; dwellMs 0 stays 0, a negative one reads 0; no fold: off", () => {
    expect(resolveFoldSpringLoad(FOLD)).toEqual({ dwellMs: 500 });
    expect(resolveFoldSpringLoad({ ...FOLD, springLoad: {} })).toEqual({ dwellMs: 500 });
    expect(resolveFoldSpringLoad({ ...FOLD, springLoad: { dwellMs: undefined } })).toEqual({ dwellMs: 500 });
    expect(resolveFoldSpringLoad({ ...FOLD, springLoad: { dwellMs: 250 } })).toEqual({ dwellMs: 250 });
    expect(resolveFoldSpringLoad({ ...FOLD, springLoad: false })).toBeNull();
    expect(resolveFoldSpringLoad({ ...FOLD, springLoad: null })).toBeNull();
    expect(resolveFoldSpringLoad({ ...FOLD, springLoad: { dwellMs: 0 } })).toEqual({ dwellMs: 0 });
    expect(resolveFoldSpringLoad({ ...FOLD, springLoad: { dwellMs: -40 } })).toEqual({ dwellMs: 0 });
    expect(resolveFoldSpringLoad(false)).toBeNull();
    expect(resolveFoldSpringLoad(undefined)).toBeNull();
  });

  it("dwellMs 0 fires on the first tick after the park begins", () => {
    const zero = resolveFoldSpringLoad({ ...FOLD, springLoad: { dwellMs: 0 } })!;
    const parked = spineDwellHover(SPINE_DWELL_IDLE, "q", 100, zero);
    expect(spineDwellFireAt(parked, zero)).toBe(100);
    expect(spineDwellTick(parked, 100, zero)).toMatchObject({ phase: "fired", key: "q" });
  });
});

describe("the key: the pane the read names", () => {
  it("names the strip's pane; never a pane the drag holds; never in an end zone with room; nothing off every strip", () => {
    const held = new Set(["r"]);
    expect(spineParkKey("q", held, false)).toBe("q");
    expect(spineParkKey("r", held, false)).toBeNull();
    expect(spineParkKey("q", held, true)).toBeNull();
    expect(spineParkKey(null, held, false)).toBeNull();
    // A carried stack: each of its members is held.
    expect(spineParkKey("b", new Set(["a", "b"]), false)).toBeNull();
  });
});

describe("the dwell", () => {
  /** The dwell after reads at the given (time, key) pairs, then ticks at `t`. */
  function after(reads: ReadonlyArray<readonly [number, string | null]>, t: number): SpineDwellState {
    let s: SpineDwellState = SPINE_DWELL_IDLE;
    for (const [at, key] of reads) s = spineDwellHover(s, key, at, ON);
    return spineDwellTick(s, t, ON);
  }

  it("499 ms on one pane fires nothing; 500 ms fires it, once", () => {
    expect(after([[0, "b"], [200, "b"], [499, "b"]], 499).phase).toBe("dwelling");
    expect(after([[0, "b"], [499, "b"]], 500)).toMatchObject({ phase: "fired", key: "b" });
    expect(spineDwellFireAt(spineDwellHover(SPINE_DWELL_IDLE, "b", 40, ON), ON)).toBe(540);
  });

  it("another pane restarts it: 300 ms on b, then 300 ms on c fires nothing; 200 ms more on c fires c", () => {
    expect(after([[0, "b"], [300, "c"]], 600).phase).toBe("dwelling");
    expect(after([[0, "b"], [300, "c"]], 800)).toMatchObject({ phase: "fired", key: "c" });
  });

  it("a gap stops it, and back on the same pane it starts from 0", () => {
    const gap = after([[0, "b"], [300, null]], 300);
    expect(gap).toBe(SPINE_DWELL_IDLE);
    expect(after([[0, "b"], [300, null], [310, "b"]], 800).phase).toBe("dwelling");
    expect(after([[0, "b"], [300, null], [310, "b"]], 810)).toMatchObject({ phase: "fired", key: "b" });
  });
});

/** Every leaf of `node`, group members included. */
function leavesOf(node: TilingLayoutNode): TilingLeafNode[] {
  if (node.kind === "leaf") return [node];
  if (node.kind === "group") return [...node.members];
  return [...leavesOf(node.first), ...leavesOf(node.second)];
}

/** What the renderer draws for `layout` with `order` (by tile): its open panes' rects and its spine segments. */
function drawnOf(layout: TilingLayoutNode, area: Rect, config: TilingLayoutConfig, order: ReadonlyArray<string>): { panes: Map<string, Rect>; spines: Map<string, Rect> } {
  const tileOf = new Map(leavesOf(layout).map((l) => [l.id, l.tileId]));
  const plan = resolveFoldLayoutInOrder(layout, area, config, order);
  const panes = new Map<string, Rect>();
  for (const [leafId, rect] of plan.leaves) panes.set(tileOf.get(leafId)!, rect);
  const spines = new Map<string, Rect>();
  for (const [leafId, rect] of foldLayoutSpinesOf(plan) ?? new Map<string, Rect>()) spines.set(tileOf.get(leafId)!, rect);
  return { panes, spines };
}

/** The largest difference of any edge between two rect maps, px; Infinity where their keys differ. */
function diffOf(a: ReadonlyMap<string, Rect>, b: ReadonlyMap<string, Rect>): number {
  if (a.size !== b.size || [...a.keys()].some((k) => !b.has(k))) return Infinity;
  let worst = 0;
  for (const [k, r] of a) {
    const s = b.get(k)!;
    worst = Math.max(worst, Math.abs(r.x - s.x), Math.abs(r.y - s.y), Math.abs(r.x + r.width - s.x - s.width), Math.abs(r.y + r.height - s.y - s.height));
  }
  return worst < 1e-9 ? 0 : worst;
}

describe("the open is the click's", () => {
  it("over the golden trees: the lift after an open is the click's layout, every pane rect and spine segment, and the pane is drawn open", () => {
    const sizes = [
      { width: 390, height: 844 },
      { width: 360, height: 740 },
      { width: 844, height: 390 },
      { width: 740, height: 360 },
      { width: 820, height: 274 },
    ];
    let opens = 0;
    const off: string[] = [];
    for (const config of [PHONE, DESKTOP]) {
      for (const { name, tree } of goldenTrees()) {
        for (const container of sizes) {
          const area: Rect = { x: 0, y: 0, ...container };
          for (const leafId of readLeafNodeIds(tree).slice(0, 3)) {
            const drag = createLayoutTilingDrag({ layout: tree, sourceLeafId: leafId, container, config, min: 180 });
            if (drag == null) continue;
            for (const pane of drag.lift.spines.keys()) {
              const order = spineOpenOrder(drag.lift.order, pane);
              const opened = createLayoutTilingDrag({ layout: tree, sourceLeafId: leafId, container, config, min: 180, foldOrder: order })!;
              const click = drawnOf(tree, area, config, foldOrderToFront(drag.lift.order, pane));
              const worst = Math.max(diffOf(opened.lift.layout, click.panes), diffOf(opened.lift.spines, click.spines));
              opens++;
              if ((worst > 0 || !opened.lift.layout.has(pane)) && off.length < 8) {
                off.push(`${name} ${container.width}x${container.height} ${leafId} opens ${pane}: off by ${worst}, open ${opened.lift.layout.has(pane)}`);
              }
            }
          }
        }
      }
    }
    expect(opens).toBeGreaterThan(500);
    expect(off).toEqual([]);
  });

  it("the open's order is the click's own function, called on the lift's order", () => {
    // The open could build the same list another way and still pass the equality above; it must not.
    const engine = readFileSync(join(__dirname, "../engine/spine-open.ts"), "utf8");
    const renderer = readFileSync(join(__dirname, "../react/tiling-renderer.tsx"), "utf8");
    expect(engine).toMatch(/export function spineOpenOrder\([^)]*\)[^{]*\{\s*return foldOrderToFront\(liftOrder, pane\);\s*\}/);
    expect(renderer).toContain("foldOrder: spineOpenOrder(known.drag.lift.order, pane),");
  });
});

describe("the end orders", () => {
  it("a release that places nothing after an open: the held pane first, then the panes drawn open in the lift's order, then the rest", () => {
    const lift = { order: ["q", "p", "r", "s"], open: new Set(["q", "r", "s"]) };
    expect(parkEndOrder("r", lift)).toEqual(["r", "q", "s", "p"]);
    expect(parkEndOrder("r", lift)).toEqual(carriedEndOrder("r", lift));
  });
});
