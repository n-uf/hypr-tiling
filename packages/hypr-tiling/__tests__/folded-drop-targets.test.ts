/**
 * The drag over a folded layout (`createLayoutTilingDrag` with `config.fold`): what the drag hit-tests and judges is the
 * layout the renderer draws.
 * - Every layout of a drag (the lift, the base, and the `after` of every accepted place) is the fold layout the renderer
 *   draws for its tree with its order (`resolveFoldLayoutInOrder(tree, area, config, laid.order)`): its open panes'
 *   rects and its spine segments, by tile. The renderer draws the lift with `lift.order`, the base with `base.order` and
 *   a held place with `after.order` (and commits `after.order` with `after.tree`), so this is every frame.
 * - The site's Home tree on its phone config at 844 × 390: x = 700 is `install` as drawn, and a drop there swaps with it;
 *   the spine takes no drop and reads `folded`; a pane the base folds is refused `folded`.
 * - Without `config.fold` the drag is what it was, byte for byte; with a fold configured and nothing folded, its rects
 *   are the drawn ones.
 */
import { describe, expect, it } from "@jest/globals";
import { paintedSpines, tilingDrag, type Rect, type TilingAfter, type TilingDragOptions, type TilingHeld, type TilingLaidOut } from "@n-uf/placement/tiling";
import { foldLayoutSpinesOf, resolveFoldLayoutInOrder } from "../engine/fold-layout";
import { readLeafNodeIds } from "../engine/state";
import { createLayoutTilingDrag, createTilingDragOps, tilingDragSplitOptions, type TilingDragTree } from "../engine/tiling-drag-tree";
import type { TilingLayoutConfig, TilingLayoutNode, TilingLeafNode, TilingSplitNode } from "../engine/types";
import { goldenTrees } from "./golden/cases";

const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: id });
const split = (id: string, axis: "horizontal" | "vertical", ratio: number, first: TilingLayoutNode, second: TilingLayoutNode): TilingSplitNode => ({
  kind: "split",
  id,
  axis,
  ratio,
  first,
  second,
});

/** The site's Home tree. */
const HOME: TilingLayoutNode = split(
  "home-root",
  "horizontal",
  0.26,
  split("home-intro-stack", "vertical", 0.675, leaf("intro"), leaf("discoverability")),
  split("home-features-rest", "horizontal", 0.365, leaf("features"), split("home-install-uses", "horizontal", 0.585, leaf("install"), leaf("usecases"))),
);
/** The site's phone config. */
const PHONE: TilingLayoutConfig = { gapPx: 2, minPaneSizePx: 180, handleSizePx: 2, fold: { minPanePx: { width: 240, height: 180 }, spineSizePx: 14 } };
/** The site's desktop config. */
const DESKTOP: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8, fold: { minPanePx: 180, spineSizePx: 20 } };
const SIDEWAYS: Rect = { x: 0, y: 0, width: 844, height: 390 };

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

/**
 * The largest difference of any edge between two rect maps, px; Infinity where their keys differ. Under 1e-9 reads 0:
 * an edge summed in another order differs in its last bits.
 */
function diffOf(a: ReadonlyMap<string, Rect>, b: ReadonlyMap<string, Rect>): number {
  if (a.size !== b.size || [...a.keys()].some((k) => !b.has(k))) return Infinity;
  let worst = 0;
  for (const [k, r] of a) {
    const s = b.get(k)!;
    worst = Math.max(worst, Math.abs(r.x - s.x), Math.abs(r.y - s.y), Math.abs(r.x + r.width - s.x - s.width), Math.abs(r.y + r.height - s.y - s.height));
  }
  return worst < 1e-9 ? 0 : worst;
}

/** How far `laid` is from what the renderer draws for its tree with its order (0: the same). */
function offDrawn(laid: TilingLaidOut<TilingDragTree, string>, area: Rect, config: TilingLayoutConfig): number {
  if (laid.tree.layout == null) return 0;
  const drawn = drawnOf(laid.tree.layout, area, config, laid.order);
  return Math.max(diffOf(laid.layout, drawn.panes), diffOf(laid.spines, drawn.spines));
}

/** Every place a drag could hold on its base. */
function placesOf(base: ReadonlyMap<string, Rect>, spines: ReadonlyMap<string, Rect>): TilingHeld<string>[] {
  return [{ kind: "home" }, ...[...base.keys(), ...spines.keys()].flatMap((at): TilingHeld<string>[] => [
    { kind: "swap", at },
    { kind: "beside", at, side: "left" },
    { kind: "beside", at, side: "right" },
    { kind: "beside", at, side: "top" },
    { kind: "beside", at, side: "bottom" },
    { kind: "join", at },
  ])];
}

const SIZES: readonly Rect[] = [
  { x: 0, y: 0, width: 390, height: 844 },
  { x: 0, y: 0, width: 360, height: 740 },
  SIDEWAYS,
  { x: 0, y: 0, width: 740, height: 360 },
];

describe("every rect the drag hit-tests is the rect drawn, every frame", () => {
  it("the lift, the base and every accepted after, over the golden trees at phone sizes, in the drawn order and others", () => {
    let frames = 0;
    let folded = 0;
    for (const config of [PHONE, { ...PHONE, fold: { ...(PHONE.fold as object), spineSegments: "scroll" as const, spineSegmentMinPx: 60 } }]) {
      for (const { tree } of goldenTrees().filter((_, i) => i % 3 === 0)) {
        const tiles = leavesOf(tree).map((l) => l.tileId);
        for (const area of SIZES) {
          for (const order of [[], tiles, [...tiles].reverse()]) {
            for (const leafId of readLeafNodeIds(tree).slice(0, 2)) {
              const drag = createLayoutTilingDrag({ layout: tree, sourceLeafId: leafId, container: area, config, min: config.minPaneSizePx, foldOrder: order });
              if (drag == null) continue;
              expect([leafId, offDrawn(drag.lift, area, config)]).toEqual([leafId, 0]);
              expect(offDrawn(drag.base, area, config)).toBe(0);
              frames += 2;
              if (drag.lift.folds.length > 0) folded++;
              for (const held of placesOf(drag.base.layout, drag.base.spines)) {
                const after: TilingAfter<TilingDragTree, string> = drag.after(held);
                if (after.refusal != null) continue;
                expect(offDrawn(after, area, config)).toBe(0);
                frames++;
              }
            }
          }
        }
      }
    }
    expect(frames).toBeGreaterThan(2000);
    expect(folded).toBeGreaterThan(100);
  });

  it("the drawn-versus-hit difference: the drag without the fold is off by tens of px at 844 × 390; with it, 0", () => {
    const tiles = leavesOf(HOME).map((l) => l.tileId);
    const unfolded = createLayoutTilingDrag({ layout: HOME, sourceLeafId: "features", container: SIDEWAYS, config: { ...PHONE, fold: false } })!;
    const drawn = drawnOf(HOME, SIDEWAYS, PHONE, tiles);
    // The drag that ignores the fold hit-tests a usecases pane that is drawn as a spine.
    expect(diffOf(unfolded.lift.layout, drawn.panes)).toBe(Infinity);
    const common = new Map([...unfolded.lift.layout].filter(([k]) => drawn.panes.has(k)));
    expect(diffOf(common, new Map([...drawn.panes].filter(([k]) => common.has(k))))).toBeGreaterThan(20);
    const folded = createLayoutTilingDrag({ layout: HOME, sourceLeafId: "features", container: SIDEWAYS, config: PHONE, foldOrder: tiles })!;
    expect(diffOf(folded.lift.layout, drawn.panes)).toBe(0);
    expect(diffOf(folded.lift.spines, drawn.spines)).toBe(0);
  });
});

describe("Home on the phone config at 844 × 390", () => {
  const order = leavesOf(HOME).map((l) => l.tileId);
  const drag = (): NonNullable<ReturnType<typeof createLayoutTilingDrag>> =>
    createLayoutTilingDrag({ layout: HOME, sourceLeafId: "features", container: SIDEWAYS, config: PHONE, min: PHONE.minPaneSizePx, foldOrder: order })!;

  it("the drag's rects are the drawn ones, x = 700 is install as drawn, and its after is the drawn layout of its tree", () => {
    const d = drag();
    const drawn = drawnOf(HOME, SIDEWAYS, PHONE, order);
    expect(diffOf(d.lift.layout, drawn.panes)).toBe(0);
    expect(diffOf(d.lift.spines, drawn.spines)).toBe(0);
    expect(d.lift.layout.has("usecases")).toBe(false);
    // On the lift (the indicator's basis), x = 700 is install, as drawn; unfolded it would be usecases.
    const hit = d.hit("lift");
    expect(hit.placeAt({ x: 700, y: 195 })).toBe("swap:install");
    const after = d.after({ kind: "swap", at: "install" });
    expect(after.refusal).toBeNull();
    expect(offDrawn(after, SIDEWAYS, PHONE)).toBe(0);
    // The pane dropped lands open, where the preview showed it.
    expect(after.layout.has("features")).toBe(true);
  });

  it("over the lift's spine: no place, and the rail reads folded; on the base, where that pane is open, it is a target", () => {
    const d = drag();
    const lift = d.hit("lift");
    expect(lift.placeAt({ x: 836, y: 195 })).toBeNull();
    expect(lift.hold(null, { x: 836, y: 195 })).toBeNull();
    expect(lift.foldedAt({ x: 836, y: 195 })?.pane).toBe("usecases");
    const read = lift.read({ shown: null } as never, { x: 836, y: 195 });
    expect([read.held, read.refused, read.folded?.pane]).toEqual([null, null, "usecases"]);
    // Releasing features opens usecases in the base: a pane folded at the lift but open in the base takes a drop there.
    expect(d.base.layout.has("usecases")).toBe(true);
    expect(d.hit("base").placeAt({ x: 836, y: 195 })).toMatch(/usecases$/);
    expect(d.after({ kind: "swap", at: "usecases" }).refusal).toBeNull();
  });
});

describe("the named case: a pane open at the lift that the base folds", () => {
  it("is refused folded, and keeps its target on the lift basis", () => {
    const tree = goldenTrees().find((g) => g.name === "rich-104")!.tree;
    const area: Rect = { x: 0, y: 0, width: 740, height: 360 };
    const d = createLayoutTilingDrag({ layout: tree, sourceLeafId: "L-G", container: area, config: PHONE, min: PHONE.minPaneSizePx })!;
    const named = [...d.lift.layout.keys()].filter((k) => d.base.spines.has(k));
    expect(named).toEqual(["H"]);
    expect(d.after({ kind: "swap", at: "H" }).refusal?.code).toBe("folded");
    expect(d.hit("lift").targets.some((t) => t.id === "pane:H")).toBe(true);
    const r = d.lift.layout.get("H")!;
    expect(d.hit("lift").placeAt({ x: r.x + r.width / 2, y: r.y + r.height / 2 })).toBeNull();
  });
});

describe("guards: the drag where nothing folds", () => {
  const AREA: Rect = { x: 0, y: 0, width: 1280, height: 800 };
  const options = (config: TilingLayoutConfig): TilingDragOptions<TilingDragTree, string> => ({
    ...tilingDragSplitOptions(config),
    ops: createTilingDragOps(),
    area: AREA,
    min: config.minPaneSizePx,
  });
  /** Every place and its after, as one string. */
  const print = (d: ReturnType<typeof tilingDrag<TilingDragTree, string>>, points: ReadonlyArray<{ x: number; y: number }>): string =>
    JSON.stringify({
      lift: [...d.lift.layout],
      base: [...d.base.layout],
      places: points.map((p) => d.hit("base").placeAt(p)),
      afters: placesOf(d.base.layout, d.base.spines).map((held) => {
        const a = d.after(held);
        return [a.refusal?.code ?? null, [...a.layout], JSON.stringify(a.tree.layout)];
      }),
    });
  const grid: Array<{ x: number; y: number }> = [];
  for (let x = 5; x < AREA.width; x += 50) for (let y = 5; y < AREA.height; y += 50) grid.push({ x, y });

  it("config.fold absent: every place over a grid and every after is the drag without a fold, byte for byte, whatever fold order is passed", () => {
    const config: TilingLayoutConfig = { gapPx: 6, minPaneSizePx: 96, handleSizePx: 4 };
    let checked = 0;
    for (const { tree } of goldenTrees().filter((_, i) => i % 4 === 0)) {
      const leafId = readLeafNodeIds(tree)[0]!;
      const ours = createLayoutTilingDrag({ layout: tree, sourceLeafId: leafId, container: AREA, config, min: config.minPaneSizePx, foldOrder: ["x", ...leavesOf(tree).map((l) => l.tileId)] })!;
      const plain = tilingDrag<TilingDragTree, string>({ layout: tree }, ours.subject, options(config));
      expect(ours.lift.folds).toEqual([]);
      expect(print(ours, grid)).toBe(print(plain, grid));
      checked++;
    }
    expect(checked).toBeGreaterThan(10);
  });

  it("fold configured, nothing folded (the desktop config at 1440 × 900): the drag's rects are the drawn rects", () => {
    const wide: Rect = { x: 0, y: 0, width: 1440, height: 900 };
    let checked = 0;
    for (const { tree } of goldenTrees()) {
      const tiles = leavesOf(tree).map((l) => l.tileId);
      const drawn = drawnOf(tree, wide, DESKTOP, tiles);
      if (drawn.spines.size > 0) continue;
      const d = createLayoutTilingDrag({ layout: tree, sourceLeafId: readLeafNodeIds(tree)[0]!, container: wide, config: DESKTOP, foldOrder: tiles })!;
      expect(diffOf(d.lift.layout, drawn.panes)).toBe(0);
      expect(offDrawn(d.base, wide, DESKTOP)).toBe(0);
      checked++;
    }
    expect(checked).toBeGreaterThan(20);
  });
});

describe("the strip: a rail longer than its box", () => {
  it("the drag reads the rail where it is painted at the host's offset", () => {
    // Six panes in a column on a 360 px phone: under scroll with a 90 px floor the rail runs past its box.
    const tiles = ["a", "b", "c", "d", "e", "f"];
    const column = tiles.slice(1).reduce<TilingLayoutNode>((acc, t, i) => split(`s${i}`, "horizontal", 1 / (i + 2), acc, leaf(t)), leaf("a"));
    const config: TilingLayoutConfig = { ...PHONE, fold: { ...(PHONE.fold as object), spineSegments: "scroll", spineSegmentMinPx: 90 } };
    const area: Rect = { x: 0, y: 0, width: 360, height: 300 };
    let offset = 0;
    const d = createLayoutTilingDrag({ layout: column, sourceLeafId: "a", container: area, config, foldOrder: tiles, railOffset: () => offset })!;
    const rail = d.lift.folds.find((f, i) => f.railOf === i)!;
    expect(rail.railContentLength).toBeGreaterThan(rail.rail.height);
    for (offset of [0, 45, rail.railContentLength - rail.rail.height]) {
      const painted = paintedSpines(d.lift, () => offset);
      for (const [pane, r] of painted) {
        const mid = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        expect(d.hit("lift").foldedAt(mid)?.pane).toBe(pane);
      }
    }
  });
});
