/**
 * Both kinds of space keep one contract: placement's own conformance run over each driver's solver, and the seat, storage,
 * resize, fit and focus members a workspace set and a controller rely on.
 */
import { describe, expect, it } from "@jest/globals";
import { placementDrag, type PlacementLayout, type PlacementRefusal } from "@n-uf/placement/solver";
import { placementConformance, type PlacementConformance, type PlacementConformanceOptions } from "@n-uf/placement/testing";
import type { SplitPlacementLayout, TilingRefusal } from "@n-uf/placement/tiling";
import { resolveLeafRects } from "../engine/leaf-geometry";
import { bspSpaceDriver, type BspPlace } from "../engine/spaces/bsp";
import type { AnySpaceDriver, SpaceArrival, SpaceContext, SpaceDriver, SpaceSeat, SpaceSeatTraits } from "../engine/spaces/driver";
import { spaceNeighbor } from "../engine/spaces/focus";
import { createSpaceRegistry } from "../engine/spaces/registry";
import { stripSpaceDriver } from "../engine/spaces/strip";
import { insertInto, soundStrip, type StripModel, type StripSpaceColumn } from "../engine/spaces/strip-model";
import { createLayoutTilingDrag } from "../engine/tiling-drag-tree";
import type { TilingLayoutConfig, TilingLayoutNode, TilingSplitNode } from "../engine/types";

const CONFIG: TilingLayoutConfig = { gapPx: 8, handleSizePx: 4, minPaneSizePx: 60 };
const WIDE = { x: 0, y: 0, width: 1200, height: 800 };
const context = (more: Partial<SpaceContext> = {}): SpaceContext => ({ area: WIDE, config: CONFIG, ...more });

const seat = (tileId: string, traits: SpaceSeatTraits = {}): SpaceSeat => ({ leafId: `leaf:${tileId}`, tileId, traits });
const leaf = (tileId: string): TilingLayoutNode => ({ kind: "leaf", id: `leaf:${tileId}`, tileId });
const split = (id: string, axis: "horizontal" | "vertical", first: TilingLayoutNode, second: TilingLayoutNode, ratio: number = 0.5): TilingSplitNode => ({
  kind: "split", id, axis, ratio, first, second,
});
const tabs = (id: string, ...tileIds: ReadonlyArray<string>): TilingLayoutNode => ({
  kind: "group",
  id,
  members: tileIds.map((tileId) => ({ kind: "leaf", id: `leaf:${tileId}`, tileId })),
  activeMemberId: `leaf:${tileIds[0]}`,
});
const column = (width: number, ...tileIds: ReadonlyArray<string>): StripSpaceColumn => ({
  id: `column:${tileIds[0]}`, width, seats: tileIds.map((tileId) => seat(tileId)), activeTileId: tileIds[0],
});
const strip = (...columns: ReadonlyArray<StripSpaceColumn>): StripModel => ({ columns });
const tilesOf = (driver: AnySpaceDriver, model: unknown): ReadonlyArray<string> => (model == null ? [] : driver.seats(model).map((s) => s.tileId));

const driverTiles = (tree: TilingLayoutNode): ReadonlyArray<string> => tilesOf(bspSpaceDriver as AnySpaceDriver, tree);

const TREES: ReadonlyArray<TilingLayoutNode> = [
  leaf("a"),
  split("r", "horizontal", leaf("a"), leaf("b")),
  split("r", "horizontal", leaf("a"), split("s", "vertical", leaf("b"), tabs("g", "c", "d")), 0.4),
  split("r", "vertical", split("s", "horizontal", leaf("a"), leaf("b")), split("t", "horizontal", leaf("c"), split("u", "horizontal", leaf("d"), leaf("e"))), 0.6),
];
const STRIPS: ReadonlyArray<StripModel> = [
  strip(column(400, "a")),
  strip(column(400, "a"), column(300, "b", "c"), column(500, "d")),
  strip(column(700, "a", "b"), column(600, "c", "d", "e"), column(480, "f"), column(320, "g")),
];

/** The run, with its failures in the assertion's message. */
function passes<S, P, L extends PlacementLayout<string>, R extends PlacementRefusal>(
  states: ReadonlyArray<S>,
  options: PlacementConformanceOptions<S, string, P, L, R>,
): PlacementConformance {
  const run: PlacementConformance = placementConformance(states, options);
  expect(run.failures).toEqual([]);
  expect(run.ok).toBe(true);
  return run;
}

describe("space-conformance: placement's drag rules hold for both kinds", (): void => {
  // Neither run scrolls or closes a pane, so those two properties have nothing to check there.
  const PLAIN = ["home-is-lift", "home-is-the-gap", "home-over-changed", "one-layout", "subject-once", "stack-moves-whole", "nothing-changes", "fixed-map",
    "zone-rule", "stillness", "hold-measures", "one-pass", "existence", "lift-equals-home", "shown-equals-landed", "zones-convex", "zones-on-targets"] as const;

  it("the split tree", (): void => {
    // The tree's own zones are home already where a drop would give the lift back, so no place of its is left to read so.
    passes(TREES, { solver: bspSpaceDriver.solver(context()), area: WIDE, require: PLAIN.filter((name) => name !== "lift-equals-home") });
  });

  it("the split tree under a fold", (): void => {
    const area = { x: 0, y: 0, width: 420, height: 700 };
    const config: TilingLayoutConfig = { ...CONFIG, fold: { minPanePx: 200 } };
    const run = passes(TREES, { solver: bspSpaceDriver.solver({ area, config }), area, require: ["inert-moves-nothing", "one-layout", "home-is-lift"] });
    expect(run.counts["inert-moves-nothing"].checked).toBeGreaterThan(0);
  });

  it("the strip, scrolled and not", (): void => {
    const run = passes(STRIPS, { solver: stripSpaceDriver().solver(context({ area: { ...WIDE, width: 900 } })), area: { ...WIDE, width: 900 } });
    expect(run.counts["scroll-moves-the-content"].checked).toBeGreaterThan(0);
  });

  it("the strip with a zone at its end, on a stage away from the origin", (): void => {
    const area = { x: 40, y: 20, width: 900, height: 500 };
    passes(STRIPS, { solver: stripSpaceDriver({ appendPx: 80 }).solver({ area, config: CONFIG }), area });
  });

  it("the strip without stacks", (): void => {
    const loose = [strip(column(400, "a"), column(300, "b")), strip(column(700, "a"), column(600, "b"), column(500, "c"))];
    passes(loose, { solver: stripSpaceDriver({ stacks: false }).solver(context()), area: WIDE, require: PLAIN.filter((name) => name !== "stack-moves-whole") });
  });

  // Every column is stored narrower than some pane that a join or a swap can bring to it.
  const LEAST: Readonly<Record<string, number>> = { a: 620, b: 340, c: 450, d: 150, e: 560 };
  const withLeast = (model: StripModel): StripModel => ({
    columns: model.columns.map((c) => ({ ...c, seats: c.seats.map((s) => (LEAST[s.tileId] == null ? s : { ...s, traits: { minBBoxPx: { widthPx: LEAST[s.tileId] } } })) })),
  });
  const LIVE = Object.entries(LEAST).map(([id, widthPx]) => ({ id, minBBoxPx: { widthPx } }));

  it.each<[string, ReadonlyArray<StripModel>, SpaceContext]>([
    ["their own", STRIPS.map(withLeast), context()],
    ["live", STRIPS, context({ tiles: LIVE })],
  ])("the strip whose panes have unequal least widths: %s", (_name: string, models: ReadonlyArray<StripModel>, at: SpaceContext): void => {
    const solver = stripSpaceDriver().solver(at);
    passes(models, { solver, area: WIDE });

    const model = models[1];
    const drag = placementDrag(model as StripModel | null, { kind: "pane", pane: "a" }, { solver, area: WIDE });
    const joined = drag.after({ kind: "join", column: "column:b" });
    expect(joined.landing?.width).toBe(620);
    expect(joined.layout.panes.get("a")).toEqual(joined.landing);
    expect(solver.solve(joined.state, WIDE)).toEqual(joined.layout);
    const torn = placementDrag(model as StripModel | null, { kind: "pane", pane: "c" }, { solver, area: WIDE }).after({ kind: "swap", column: "column:a" });
    expect(torn.landing?.width).toBe(450);
    // "a" goes to the hidden place "c" had, and its column is as wide as "a" needs while "b" is drawn.
    expect(torn.layout.panes.get("b")?.width).toBe(620);
    // What is stored are the columns' own widths, never a least width that only held while a pane was there.
    expect(joined.state!.columns.map((c) => c.width)).toEqual([300, 500]);
    expect(torn.state!.columns.map((c) => c.width)).toEqual([400, 300, 500]);
  });
});

const TRAITS: SpaceSeatTraits = {
  sizing: { width: "static", widthPx: 333, height: "static", heightPx: 40 },
  collapsed: true,
  collapsedDimension: "height",
  collapsedRestore: { width: "static", widthPx: 333 },
  minBBoxPx: { widthPx: 210 },
  resizeFloor: "body",
};

describe.each<[string, AnySpaceDriver, ReadonlyArray<unknown>]>([
  ["split", bspSpaceDriver as AnySpaceDriver, TREES],
  ["strip", stripSpaceDriver() as AnySpaceDriver, STRIPS],
])("the pool and storage contract: %s", (_name: string, driver: AnySpaceDriver, models: ReadonlyArray<unknown>): void => {
  const ARRIVALS: ReadonlyArray<SpaceArrival> = [
    { kind: "start" },
    { kind: "end" },
    ...(["left", "right", "top", "bottom"] as const).map((side): SpaceArrival => ({ kind: "beside", tileId: "a", side })),
    { kind: "into", tileId: "a" },
    { kind: "beside", tileId: "nowhere", side: "left" },
    { kind: "into", tileId: "nowhere" },
  ];

  it("takes a pane and a stack at every arrival, adds nothing else, and gives them up again", (): void => {
    for (const model of [null, ...models]) {
      const before = tilesOf(driver, model);
      for (const at of ARRIVALS) {
        const one = driver.insert(model, { kind: "pane", seat: seat("new") }, at);
        expect(driver.sound(one)).toBe(true);
        expect([...tilesOf(driver, one)].sort()).toEqual([...before, "new"].sort());
        expect(tilesOf(driver, driver.remove(one, ["new"]))).toEqual(before);

        const stack = { kind: "stack", id: "moved", seats: [seat("x"), seat("y"), seat("z")], activeTileId: "y" } as const;
        const three = driver.insert(model, stack, at);
        expect(driver.sound(three)).toBe(true);
        expect([...tilesOf(driver, three)].sort()).toEqual([...before, "x", "y", "z"].sort());
        const holding = driver.stacks(three).find((s) => s.members.includes("y"));
        expect(holding?.active).toBe("y");
        expect(holding?.members.filter((id) => ["x", "y", "z"].includes(id))).toEqual(["x", "y", "z"]);
        expect(tilesOf(driver, driver.remove(three, ["x", "y", "z"]))).toEqual(before);
      }
    }
  });

  it("start is first, end is last, a side is that side, and into joins the pane's stack", (): void => {
    const model = driver.build([seat("a"), seat("b")]);
    const arrive = (at: SpaceArrival): unknown => driver.insert(model, { kind: "pane", seat: seat("new") }, at);
    expect(tilesOf(driver, arrive({ kind: "start" }))).toEqual(["new", "a", "b"]);
    expect(tilesOf(driver, arrive({ kind: "end" }))).toEqual(["a", "b", "new"]);
    expect(tilesOf(driver, arrive({ kind: "beside", tileId: "b", side: "left" }))).toEqual(["a", "new", "b"]);
    expect(tilesOf(driver, arrive({ kind: "beside", tileId: "a", side: "bottom" }))).toEqual(["a", "new", "b"]);
    expect(driver.stacks(arrive({ kind: "into", tileId: "a" }))).toMatchObject([{ members: ["a", "new"], active: "new" }]);
  });

  it("removing an absent tile keeps the object, and the last one leaves nothing", (): void => {
    for (const model of models) {
      expect(driver.remove(model, ["nowhere"])).toBe(model);
      expect(driver.remove(model, tilesOf(driver, model))).toBeNull();
    }
  });

  it("writes and reads itself through JSON, every trait included, and nothing of another version", (): void => {
    const pinned = driver.insert(null, { kind: "pane", seat: seat("pinned", TRAITS) }, { kind: "end" });
    expect(driver.seats(pinned)).toEqual([seat("pinned", TRAITS)]);
    for (const model of [...models, pinned]) {
      const read = driver.read(JSON.parse(JSON.stringify(driver.write(model))), driver.version);
      expect(read).toEqual(model);
      expect(driver.same(read, model)).toBe(true);
      expect(driver.read(driver.write(model), driver.version + 1)).toBeNull();
    }
    expect(driver.same(models[0], models[1])).toBe(false);
    for (const garbage of [null, 7, "x", [], {}, { columns: 3 }, { columns: [null] }, { columns: [{ id: "c", width: 9, slot: leaf("a") }] }]) {
      expect(driver.read(garbage, driver.version)).toBeNull();
    }
  });

  it("builds a sound space of any seats, in order", (): void => {
    expect(driver.build([])).toBeNull();
    for (const count of [1, 2, 3, 7, 64]) {
      const seats = Array.from({ length: count }, (_, i) => seat(`t${i}`));
      const built = driver.build(seats);
      expect(driver.sound(built)).toBe(true);
      expect(driver.seats(built)).toEqual(seats);
    }
  });
});

describe("the split tree's driver is the tree's own rules", (): void => {
  it("lays panes out where the renderer does, keyed by tile", (): void => {
    for (const tree of TREES) {
      const { panes } = bspSpaceDriver.solver(context()).solve(tree, WIDE);
      const rects = resolveLeafRects(tree, WIDE, CONFIG);
      expect(Object.fromEntries([...panes].map(([tileId, rect]) => [`leaf:${tileId}`, { ...rect }]))).toEqual(Object.fromEntries(rects));
    }
  });

  it.each<[string, SpaceContext]>([
    ["plain", context()],
    ["folded", { area: { ...WIDE, width: 420 }, config: { ...CONFIG, fold: { minPanePx: 200 } } }],
  ])("a drag commits on every place what the renderer's own drag does: %s", (_name: string, at: SpaceContext): void => {
    const solver = bspSpaceDriver.solver(at);
    const kinds = new Set<string>();
    for (const tree of TREES.slice(1)) {
      for (const subject of solver.subjects(tree)) {
        const tileId = subject.kind === "pane" ? subject.pane : subject.stack.active;
        const drag = placementDrag<TilingLayoutNode | null, string, BspPlace, SplitPlacementLayout<string>, TilingRefusal<string>>(tree, subject, { solver, area: at.area });
        const own = createLayoutTilingDrag({
          layout: tree, sourceLeafId: `leaf:${tileId}`, subject: subject.kind === "stack" ? "group" : "pane", container: at.area, config: at.config,
        })!;
        const others = driverTiles(tree).filter((id) => id !== tileId);
        const places = others.flatMap((id): ReadonlyArray<BspPlace> => [
          { kind: "swap", at: id }, { kind: "join", at: id }, ...(["left", "right", "top", "bottom"] as const).map((side) => ({ kind: "beside", at: id, side }) as const),
        ]);
        for (const place of places) {
          const seen = drag.after(place);
          const expected = own.after(place);
          expect(seen.refusal).toEqual(expected.refusal);
          expect(seen.state).toEqual(expected.tree.layout);
          expect([...seen.layout.panes]).toEqual([...expected.layout]);
          if (seen.refusal == null) {
            kinds.add(place.kind);
            expect([...driverTiles(seen.state!)].sort()).toEqual([...driverTiles(tree)].sort());
          }
        }
      }
    }
    expect([...kinds].sort()).toEqual(["beside", "join", "swap"]);
  });

  it("a pane that left and came back never gives two splits one id", (): void => {
    let tree: TilingLayoutNode | null = split("r", "horizontal", leaf("b"), leaf("c"));
    const arrive = (tileId: string, at: SpaceArrival): void => {
      tree = bspSpaceDriver.insert(tree, { kind: "pane", seat: seat(tileId) }, at);
    };
    arrive("a", { kind: "end" });
    arrive("d", { kind: "beside", tileId: "a", side: "top" });
    tree = bspSpaceDriver.remove(tree, ["a"]);
    arrive("a", { kind: "end" });
    const ids: string[] = [];
    const visit = (node: TilingLayoutNode): void => {
      if (node.kind === "split") {
        ids.push(node.id);
        visit(node.first);
        visit(node.second);
      }
    };
    visit(tree!);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("root-move-leaf:a:2");
  });

  it("a divider moves by the drag's px and stops at the panes' floors", (): void => {
    const tree = split("r", "horizontal", leaf("a"), leaf("b"));
    const at = context({ config: { ...CONFIG, resizeFloor: "body" }, area: { ...WIDE, x: 100 } });
    const layout = bspSpaceDriver.solver(at).solve(tree, at.area);
    const [handle] = bspSpaceDriver.resize!.handles(tree, layout, at);
    expect(handle).toMatchObject({ id: "r", axis: "x" });
    expect(handle.rect.x).toBeCloseTo(layout.panes.get("a")!.x + layout.panes.get("a")!.width);
    const width = (deltaPx: number): number =>
      bspSpaceDriver.solver(at).solve(bspSpaceDriver.resize!.drag(tree, "r", deltaPx, at), at.area).panes.get("a")!.width;
    expect(width(100)).toBeCloseTo(width(0) + 100);
    expect(width(-5000)).toBeCloseTo(60);
    expect(bspSpaceDriver.resize!.drag(tree, "nope", 50, at)).toBe(tree);
    for (const deltaPx of [0, NaN, Infinity, -Infinity]) {
      expect(bspSpaceDriver.resize!.drag(tree, "r", deltaPx, at)).toBe(tree);
    }
  });

  it("focus and fit go through the tree's own", (): void => {
    const tree = TREES[2];
    expect(spaceNeighbor(bspSpaceDriver, tree, "a", "right", context())).toBe("b");
    expect(spaceNeighbor(bspSpaceDriver, tree, "d", "up", context())).toBe("b");
    expect(spaceNeighbor(bspSpaceDriver, tree, "a", "left", context())).toBeNull();
    const { model } = bspSpaceDriver.fit!(split("r", "horizontal", leaf("a"), leaf("b")), { natural: (id) => ({ width: id === "a" ? 300 : 0, height: 0 }), grows: (id) => id === "b" }, context());
    expect(bspSpaceDriver.solver(context()).solve(model, WIDE).panes.get("a")!.width).toBeCloseTo(300);
  });
});

describe("the strip's driver", (): void => {
  const driver = stripSpaceDriver();
  const model = strip(column(400, "a"), column(300, "b", "c"), column(500, "d"));
  const widths = (m: StripModel): ReadonlyArray<number> => m.columns.map((c) => c.width);

  it("lays columns side by side at their own widths and says where the content ends", (): void => {
    const layout = driver.solver(context({ area: { ...WIDE, width: 900 } })).solve(model, { ...WIDE, width: 900 });
    expect([...layout.panes].map(([id, r]) => [id, r.x, r.width, r.height])).toEqual([["a", 0, 400, 800], ["b", 412, 300, 800], ["d", 724, 500, 800]]);
    expect(layout.content?.width).toBe(1224);
  });

  it("a drop commits the panes with everything they own, and a stack's pin stays with it", (): void => {
    const pinned: StripModel = { columns: [{ ...column(400, "a"), seats: [seat("a", TRAITS)] }, { ...model.columns[1], sizing: { width: "static", widthPx: 300 } }, model.columns[2]] };
    const drag = placementDrag(pinned as StripModel | null, { kind: "pane", pane: "a" }, { solver: driver.solver(context()), area: WIDE });
    const { state, refusal } = drag.after({ kind: "insert", column: "column:d", side: "right" });
    expect(refusal).toBeNull();
    expect(state!.columns.map((c) => c.id)).toEqual(["column:b", "column:d", "column:a"]);
    expect(driver.seats(state!)).toContainEqual(seat("a", TRAITS));
    expect(driver.stacks(state!)).toEqual([{ id: "column:b", members: ["b", "c"], active: "b", sizing: { width: "static", widthPx: 300 } }]);
    expect(drag.after({ kind: "swap", column: "gone" })).toMatchObject({ refusal: { code: "missing" }, landing: null });
    expect(drag.after({ kind: "swap", column: "gone" }).state).toBe(pinned);
  });

  it("the last pane lifted leaves an empty strip, and home puts it back", (): void => {
    const alone = strip(column(400, "a"));
    const drag = placementDrag(alone as StripModel | null, { kind: "pane", pane: "a" }, { solver: driver.solver(context()), area: WIDE });
    expect(drag.base.state).toBeNull();
    expect(drag.after(null).state).toBe(alone);
  });

  it("a column's handle changes that column alone, between its panes' least and most", (): void => {
    const tiles = [{ id: "b", minBBoxPx: { widthPx: 250 } }, { id: "c", minBBoxPx: { widthPx: 280 } }, { id: "a", maxBBoxPx: { widthPx: 450 } }];
    const at = context({ tiles });
    const layout = driver.solver(at).solve(model, WIDE);
    expect(driver.resize!.handles(model, layout, at).map(({ id, rect }) => [id, rect.x, rect.width])).toEqual([["column:a", 400, 12], ["column:b", 712, 12], ["column:d", 1212, 12]]);
    expect(widths(driver.resize!.drag(model, "column:b", 70, at))).toEqual([400, 370, 500]);
    expect(widths(driver.resize!.drag(model, "column:b", -999, at))).toEqual([400, 280, 500]);
    expect(widths(driver.resize!.drag(model, "column:a", 999, at))).toEqual([450, 300, 500]);
    expect(driver.resize!.drag(model, "nope", 40, at)).toBe(model);
    for (const deltaPx of [0, NaN, Infinity, -Infinity]) {
      expect(driver.resize!.drag(model, "column:a", deltaPx, at)).toBe(model);
    }
  });

  it("no column is drawn under its panes' live least width, and one a pane leaves goes back to its own", (): void => {
    const at = context({ tiles: [{ id: "c", minBBoxPx: { widthPx: 360 } }] });
    const solver = driver.solver(at);
    expect(solver.solve(model, WIDE).panes.get("b")!.width).toBe(360);
    const released = solver.release(model, { kind: "pane", pane: "c" })!;
    expect(released.columns.map((c) => [c.id, c.width, c.seats.map((s) => s.tileId)])).toEqual([["column:a", 400, ["a"]], ["column:b", 300, ["b"]], ["column:d", 500, ["d"]]]);
    expect(solver.solve(released, WIDE).panes.get("b")!.width).toBe(300);
  });

  it("fits columns to their widest pane; growing ones share the room left; a low stage is reported", (): void => {
    const natural = (id: string): { width: number; height: number } => ({ width: { a: 200, b: 100, c: 260, d: 0 }[id] ?? 0, height: 0 });
    expect(widths(driver.fit!(model, { natural }, context()).model)).toEqual([200, 260, 500]);
    expect(widths(driver.fit!(model, { natural, grows: (id) => id === "a" || id === "d" }, context()).model)).toEqual([308, 260, 608]);
    expect(driver.fit!(model, { natural, axes: "vertical" }, context()).model).toBe(model);
    const low = context({ area: { ...WIDE, height: 100 }, tiles: [{ id: "c", minBBoxPx: { heightPx: 150 } }] });
    expect(driver.fit!(model, { natural }, low).short).toEqual({ code: "fit", pane: "c", dimension: "height", needs: 150, gets: 100 });
    expect(driver.fit!(model, { natural, axes: "horizontal" }, low).short).toBeNull();
  });

  it.each([0, -1, NaN, Infinity, -Infinity])("a stage of %s px fits nothing and asks no pane", (px: number): void => {
    const asked: string[] = [];
    const natural = (id: string): { width: number; height: number } => (asked.push(id), { width: 200, height: 0 });
    const grows = (id: string): boolean => (asked.push(id), true);
    const tiles = [{ id: "c", minBBoxPx: { heightPx: 150 } }];
    for (const area of [{ ...WIDE, width: px }, { ...WIDE, height: px }]) {
      for (const axes of ["both", "horizontal", "vertical"] as const) {
        const fitted = driver.fit!(model, { natural, grows, axes }, context({ area, tiles }));
        expect(fitted.model).toBe(model);
        expect(fitted.short).toBeNull();
      }
    }
    expect(asked).toEqual([]);
  });

  it("a stack that names no pane of its own as shown arrives showing its first", (): void => {
    const cargo = { kind: "stack", id: "g", seats: [seat("x"), seat("y")], activeTileId: "nowhere" } as const;
    const next = insertInto(model, cargo, { kind: "into", tileId: "a" }, { columnPx: 480, stacks: true });
    expect(soundStrip(next)).toBe(true);
    expect(next.columns[0]).toMatchObject({ id: "column:a", activeTileId: cargo.seats[0].tileId });
    expect(next.columns[0].seats.map((s) => s.tileId)).toEqual(["a", "x", "y"]);
  });

  it("focus goes from column to column, past the stage's edge too", (): void => {
    const at = context({ area: { ...WIDE, width: 500 } });
    expect(spaceNeighbor(driver, model, "a", "right", at)).toBe("b");
    expect(spaceNeighbor(driver, model, "b", "right", at)).toBe("d");
    expect(spaceNeighbor(driver, model, "d", "right", at)).toBeNull();
    expect(spaceNeighbor(driver, model, "a", "down", at)).toBeNull();
  });

  it("a pinned pane brings its width, a collapsed one its width from before, and one with neither gets the default", (): void => {
    const arrive = (traits: SpaceSeatTraits): number => driver.insert(null, { kind: "pane", seat: seat("p", traits) }, { kind: "end" }).columns[0].width;
    expect(arrive({ sizing: { width: "static", widthPx: 320 } })).toBe(320);
    expect(arrive({ sizing: { width: "static", widthPx: 40 }, collapsed: true, collapsedDimension: "width", collapsedRestore: { width: "static", widthPx: 350 } })).toBe(350);
    expect(arrive({ minBBoxPx: { widthPx: 700 } })).toBe(700);
    expect(arrive({})).toBe(480);
  });

  it("without stacks a group arrives as loose columns in tab order", (): void => {
    const loose = stripSpaceDriver({ stacks: false });
    const cargo = { kind: "stack", id: "g", seats: [seat("x"), seat("y")], activeTileId: "y" } as const;
    const arrived = loose.insert(strip(column(400, "a"), column(400, "b")), cargo, { kind: "into", tileId: "a" });
    expect(arrived.columns.map((c) => c.seats.map((s) => s.tileId))).toEqual([["a"], ["x"], ["y"], ["b"]]);
  });

  it.each<[string, StripModel]>([
    ["no columns", strip()],
    ["two columns of one id", strip(column(400, "a"), { ...column(400, "b"), id: "column:a" })],
    ["a column without a width", strip(column(0, "a"))],
    ["a drawn pane it does not hold", strip({ ...column(400, "a"), activeTileId: "b" })],
    ["a pane twice", strip(column(400, "a"), { ...column(400, "a"), id: "other" })],
  ])("calls %s unsound", (_label: string, broken: StripModel): void => {
    expect(driver.sound(broken)).toBe(false);
  });
});

describe("the registry", (): void => {
  it("finds each kind, knows no other, and refuses one given twice or without a name", (): void => {
    const stripDriver: SpaceDriver<StripModel, never> = stripSpaceDriver() as SpaceDriver<StripModel, never>;
    const spaces = createSpaceRegistry({ layout: bspSpaceDriver, spaces: [stripDriver as AnySpaceDriver] });
    expect(spaces.kinds).toEqual(["split", "strip"]);
    expect(spaces.get("strip")).toBe(stripDriver);
    expect(spaces.get("grid")).toBeNull();
    expect(() => createSpaceRegistry({ layout: bspSpaceDriver, spaces: [bspSpaceDriver as AnySpaceDriver] })).toThrow("given twice");
    expect(() => createSpaceRegistry({ layout: bspSpaceDriver, spaces: [{ ...stripDriver, kind: "" } as AnySpaceDriver] })).toThrow("empty");
  });
});
