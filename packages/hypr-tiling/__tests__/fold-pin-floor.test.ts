import { describe, expect, it } from "@jest/globals";
import { judgeSplitByCount, resolveFoldPlan, resolveFoldPlanWith, type FoldJudge, type TilingFoldPlan } from "../engine/fold-plan";
import type { Split } from "@n-uf/placement/tiling";
import { mapLayoutToSplit, sizingSplitOptions, type TilingRect } from "../engine/leaf-geometry";
import { pinPx } from "../engine/pane-sizing";
import { foldPaneFloorPx } from "../engine/split-fit";
import type { TilingDimension, TilingFoldConfig, TilingLayoutConfig, TilingLayoutNode, TilingSplitNode } from "../engine/types";
import { goldenTrees, seeded } from "./golden/cases";

// What a pin does to a pane's fold floor. A pin is a length, not a floor: a pinned pane counts at the smaller of its pin
// and its own floor, and the plan hands placement the needs it counted, so the pin gives way down to that need, and no
// further, before anything folds. So:
// - above the pane's own fold floor, the pin gives way: the floor is the own floor, nothing folds where the own floor
//   and the neighbour fit, and the pane is drawn between its own floor and its pin;
// - below the own fold floor, the pin is the fold floor, and the pane is drawn at its pin;
// - a collapsed pane's title bar is kept, so it counts exactly, larger or smaller than the own floor;
// - where the plan folds nothing, no open pane is drawn under its fold floor beside a pin (the pinned pane's floor
//   being the smaller of its pin and its own floor).
// The properties take the floor reader as a parameter (`FloorReader`) and the mutant arm swaps in readers that count a
// pin another way: each must fail the properties it names, and the real reader fails none. The own floors and the
// neighbour's need are restated here from the fold config, not read from the source.

type FloorReader = typeof foldPaneFloorPx;

const SITE: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8, fold: { minPanePx: 180, spineSizePx: 20 } };
const PHONE: TilingLayoutConfig = { gapPx: 2, minPaneSizePx: 180, handleSizePx: 2, fold: { minPanePx: { width: 240, height: 180 }, spineSizePx: 14 } };
const TESTS: TilingLayoutConfig = { gapPx: 8, handleSizePx: 6, minPaneSizePx: 96, fold: { minPanePx: { width: 220, height: 200 } } };
/** Fold floors smaller than a title bar (but not under the 40 px resize floor), so a collapsed pane's bar is above the own floor. */
const SMALL: TilingLayoutConfig = { gapPx: 8, handleSizePx: 6, minPaneSizePx: 44, fold: { minPanePx: 44, spineSizePx: 14 } };
const CONFIGS: ReadonlyArray<TilingLayoutConfig> = [SITE, PHONE, TESTS, SMALL];

const CROSS_PX = 900;
const EPSILON = 1e-6;
const POPULATION = 240;

const foldConfigOf = (config: TilingLayoutConfig): TilingFoldConfig => config.fold as TilingFoldConfig;
const foldMin = (config: TilingLayoutConfig, dimension: TilingDimension): number => {
  const min = foldConfigOf(config).minPanePx;
  return typeof min === "number" ? min : (min as { width: number; height: number })[dimension];
};
const gutterOf = (config: TilingLayoutConfig): number => config.gapPx + config.handleSizePx;
const alongOf = (axis: "horizontal" | "vertical"): TilingDimension => (axis === "horizontal" ? "width" : "height");

/** What sits beside the pinned pane: a pane, a split across the axis, or a split along it. */
type Kind = "leaf" | "across" | "along";
const KINDS: ReadonlyArray<Kind> = ["leaf", "across", "along"];

const leafNode = (id: string, dimension: TilingDimension, floorPx: number | null, extra: object = {}): TilingLayoutNode =>
  ({
    kind: "leaf",
    id,
    tileId: id,
    ...(floorPx == null ? {} : { minBBoxPx: dimension === "width" ? { widthPx: floorPx } : { heightPx: floorPx } }),
    ...extra,
  }) as TilingLayoutNode;

const pinOn = (dimension: TilingDimension, px: number): object =>
  dimension === "width" ? { sizing: { width: "static", widthPx: px } } : { sizing: { height: "static", heightPx: px } };

const collapsedOn = (dimension: TilingDimension, px: number): object => ({ ...pinOn(dimension, px), collapsed: true, collapsedDimension: dimension });

interface Setup {
  readonly config: TilingLayoutConfig;
  readonly axis: "horizontal" | "vertical";
  readonly dimension: TilingDimension;
  readonly kind: Kind;
  /** The pane's own floor along the axis (its `minBBoxPx` where it has one, else the fold config's), and where it is set. */
  readonly ownPx: number;
  readonly ownLeafPx: number | null;
  /** The neighbour, and the length it needs along the axis. */
  readonly neighbour: TilingLayoutNode;
  readonly neighbourPx: number;
  /** The fold floor of each of the neighbour's leaves along the axis. */
  readonly neighbourFloors: ReadonlyMap<string, number>;
  readonly paneFirst: boolean;
  readonly gutterPx: number;
}

function setupOf(r: () => number, config: TilingLayoutConfig, kind: Kind, ownFloor: "config" | "leaf"): Setup {
  const axis: "horizontal" | "vertical" = r() < 0.5 ? "horizontal" : "vertical";
  const dimension = alongOf(axis);
  const ownLeafPx = ownFloor === "leaf" ? Math.round(60 + r() * 140) : null;
  const leafOf = (id: string): [TilingLayoutNode, number] => {
    const own = r() < 0.4 ? Math.round(60 + r() * 140) : null;
    return [leafNode(id, dimension, own), own ?? foldMin(config, dimension)];
  };
  let neighbour: TilingLayoutNode;
  let neighbourPx: number;
  const neighbourFloors = new Map<string, number>();
  if (kind === "leaf") {
    [neighbour, neighbourPx] = leafOf("Q");
    neighbourFloors.set("Q", neighbourPx);
  } else {
    const [a, floorA] = leafOf("Q1");
    const [b, floorB] = leafOf("Q2");
    const inner: "horizontal" | "vertical" = kind === "along" ? axis : axis === "horizontal" ? "vertical" : "horizontal";
    neighbour = { kind: "split", id: "q", axis: inner, ratio: 0.5, first: a, second: b } as TilingLayoutNode;
    neighbourPx = kind === "along" ? floorA + gutterOf(config) + floorB : Math.max(floorA, floorB);
    neighbourFloors.set("Q1", floorA);
    neighbourFloors.set("Q2", floorB);
  }
  return {
    config,
    axis,
    dimension,
    kind,
    ownPx: ownLeafPx ?? foldMin(config, dimension),
    ownLeafPx,
    neighbour,
    neighbourPx,
    neighbourFloors,
    paneFirst: r() < 0.5,
    gutterPx: gutterOf(config),
  };
}

const paneOf = (setup: Setup, extra: object): TilingLayoutNode => leafNode("P", setup.dimension, setup.ownLeafPx, extra);

const treeOf = (setup: Setup, pane: TilingLayoutNode): TilingSplitNode =>
  ({
    kind: "split",
    id: "root",
    axis: setup.axis,
    ratio: 0.5,
    first: setup.paneFirst ? pane : setup.neighbour,
    second: setup.paneFirst ? setup.neighbour : pane,
  }) as TilingSplitNode;

const areaOf = (setup: Setup, extentPx: number): TilingRect =>
  setup.axis === "horizontal" ? { x: 0, y: 0, width: extentPx, height: CROSS_PX } : { x: 0, y: 0, width: CROSS_PX, height: extentPx };

/** The plan with `reader` as the plan's floor of a pane (the real plan's rules, with that one reader swapped in). */
function planWith(reader: FloorReader, setup: Setup, tree: TilingLayoutNode, extentPx: number): TilingFoldPlan {
  const area = areaOf(setup, extentPx);
  if (reader === foldPaneFloorPx) return resolveFoldPlan(tree, area, setup.config, "P", ["P"]);
  const judge: FoldJudge = (input) =>
    judgeSplitByCount({
      ...input,
      rules: { ...input.rules, paneFloorPx: (pane, dimension, boundary) => reader(pane, dimension, boundary, input.config, input.fold) },
      memo: new Map(),
    });
  return resolveFoldPlanWith(judge, tree, area, setup.config, "P", ["P"]);
}

const foldedIds = (plan: TilingFoldPlan): string[] => plan.folds.map((fold) => fold.splitId);

const lengthOf = (plan: TilingFoldPlan, setup: Setup): number | null => {
  const rect = plan.leaves.get("P");
  return rect == null ? null : setup.dimension === "width" ? rect.width : rect.height;
};

const floorOf = (reader: FloorReader, setup: Setup, tree: TilingSplitNode, pane: TilingLayoutNode): number =>
  reader(pane, setup.dimension, tree, setup.config, foldConfigOf(setup.config));

interface Tally {
  [key: string]: number;
}

/**
 * The open leaves of `plan` drawn under their fold floor along the axis (`P` at the smaller of its pin and its own floor,
 * the neighbour's leaves at the floors restated in the setup).
 */
function underFloor(plan: TilingFoldPlan, setup: Setup, pin: number): string[] {
  const out: string[] = [];
  for (const [id, rect] of plan.leaves) {
    const length = setup.dimension === "width" ? rect.width : rect.height;
    const floor = id === "P" ? Math.min(pin, setup.ownPx) : (setup.neighbourFloors.get(id) ?? 0);
    if (length < floor - 1e-3) out.push(id);
  }
  return out;
}

/** Every case of the properties with `reader` as the floor: what each property counts, and its violations (keys with a colon). */
function measure(reader: FloorReader): Tally {
  const t: Tally = {};
  const add = (key: string): void => {
    t[key] = (t[key] ?? 0) + 1;
  };
  for (let seed = 0; seed < POPULATION; seed += 1) {
    const r = seeded(31_000 + seed);
    const config = CONFIGS[seed % CONFIGS.length]!;
    const kind = KINDS[Math.floor(seed / CONFIGS.length) % KINDS.length]!;

    // A pin above the own floor gives way: where the own floor and the neighbour fit but the pin and the neighbour don't,
    // the split holding it stays open and the pane is drawn between its own floor and its pin.
    {
      const setup = setupOf(r, config, kind, r() < 0.5 ? "leaf" : "config");
      const pin = setup.ownPx + 10 + Math.round(r() * 290);
      const pane = paneOf(setup, pinOn(setup.dimension, pin));
      const tree = treeOf(setup, pane);
      const lo = setup.neighbourPx + setup.gutterPx + setup.ownPx;
      const hi = setup.neighbourPx + setup.gutterPx + pin;
      const plan = planWith(reader, setup, tree, Math.ceil(lo + r() * (hi - lo - 1)));
      add("cases, a pin above the floor");
      if (Math.abs(floorOf(reader, setup, tree, pane) - setup.ownPx) > EPSILON) add("above: the fold floor is not the own floor");
      if (foldedIds(plan).includes("root")) add("above: the split holding the pin folds");
      const drawn = lengthOf(plan, setup);
      if (drawn == null || drawn < setup.ownPx - 1e-3 || drawn > pin + 1e-3) add("above: the pane is not drawn between its own floor and its pin");
    }

    // Where the plan folds nothing, no open pane is drawn under its fold floor beside a pin, above or below the own floor.
    {
      const setup = setupOf(r, config, kind, r() < 0.5 ? "leaf" : "config");
      const pin = r() < 0.5 ? setup.ownPx + 10 + Math.round(r() * 290) : Math.max(20, Math.round(setup.ownPx * (0.3 + r() * 0.6)));
      const tree = treeOf(setup, paneOf(setup, pinOn(setup.dimension, pin)));
      const lo = setup.neighbourPx + setup.gutterPx + Math.min(pin, setup.ownPx);
      const hi = setup.neighbourPx + setup.gutterPx + Math.max(pin, setup.ownPx);
      for (let sample = 0; sample < 3; sample += 1) {
        const plan = planWith(reader, setup, tree, Math.floor(lo - 20 + r() * (hi - lo + 170)));
        if (plan.folds.length > 0) continue;
        add("cases, nothing folds beside a pin");
        if (underFloor(plan, setup, pin).length > 0) add("beside: an open pane is drawn under its fold floor where nothing folds");
      }
    }

    // A pin below the own floor: the fold floor is the pin, and the pane is drawn at it.
    {
      const setup = setupOf(r, config, kind, r() < 0.5 ? "leaf" : "config");
      const pin = Math.max(20, Math.round(setup.ownPx * (0.3 + r() * 0.6)));
      const pane = paneOf(setup, pinOn(setup.dimension, pin));
      const tree = treeOf(setup, pane);
      const lo = setup.neighbourPx + setup.gutterPx + pin;
      const hi = setup.neighbourPx + setup.gutterPx + setup.ownPx;
      const plan = planWith(reader, setup, tree, Math.floor(lo + r() * (hi - lo - 1)));
      add("cases, a pin below the floor");
      if (Math.abs(floorOf(reader, setup, tree, pane) - pin) > EPSILON) add("below: the fold floor is not the pin");
      if (foldedIds(plan).includes("root")) add("below: the split holding the pin folds");
      const drawn = lengthOf(plan, setup);
      if (drawn == null || drawn < pin - EPSILON) add("below: the pane is drawn under its pin");
    }

    // A collapsed pane counts its title bar exactly, here larger than the own floor.
    {
      const setup = setupOf(r, config, kind, "config");
      const barPx = setup.ownPx + 4 + Math.round(r() * 56);
      const collapsed = paneOf(setup, collapsedOn(setup.dimension, barPx));
      const tree = treeOf(setup, collapsed);
      const lo = setup.neighbourPx + setup.gutterPx + setup.ownPx;
      const hi = setup.neighbourPx + setup.gutterPx + barPx;
      add("cases, a collapsed pane");
      if (Math.abs(floorOf(reader, setup, tree, collapsed) - barPx) > EPSILON) add("collapsed: the fold floor is not the title bar");
      // Where the bar does not fit beside the neighbour the split folds (beside a neighbour split along the axis the plan
      // may keep it open and fold inside the neighbour instead, so only the floor above says it).
      const tight = Math.floor(lo + r() * (hi - lo - 1));
      if (kind !== "along" && !foldedIds(planWith(reader, setup, tree, tight)).includes("root")) add("collapsed: the bar does not fold where it does not fit");
      // Where it fits, the pane is drawn at the bar and nothing holding it folds.
      const fits = planWith(reader, setup, tree, Math.ceil(hi + r() * 200));
      if (foldedIds(fits).includes("root")) add("collapsed: the split folds where the bar fits");
      const drawn = lengthOf(fits, setup);
      if (drawn == null || Math.abs(drawn - barPx) > 1e-3) add("collapsed: the bar is not drawn exact");
    }
  }
  return t;
}

const violations = (t: Tally, prefix: string): string[] => Object.keys(t).filter((key) => key.startsWith(prefix) && key.startsWith(prefix + ":")).sort();

/** A pin counts in full, as a floor: the pin where there is one, else the own floor. */
const keepsPinInFull: FloorReader = (pane, dimension, boundary, config, fold) =>
  pinPx(pane, dimension) ?? foldPaneFloorPx({ ...pane, sizing: undefined } as TilingLayoutNode, dimension, boundary, config, fold);

/** Own floor only: no pin counts, a title bar included. */
const dropsPins: FloorReader = (pane, dimension, boundary, config, fold) =>
  foldPaneFloorPx({ ...pane, sizing: undefined } as TilingLayoutNode, dimension, boundary, config, fold);

/** How many case-checks of `named` properties `t` fails. */
const failures = (t: Tally, named: string): number => Object.entries(t).reduce((sum, [key, n]) => sum + (key.startsWith(`${named}:`) ? n : 0), 0);

describe("fold floor of a pinned pane", () => {
  const real = measure(foldPaneFloorPx);

  it("runs every case of each property (not vacuous)", () => {
    expect(real["cases, a pin above the floor"]).toBe(POPULATION);
    expect(real["cases, a pin below the floor"]).toBe(POPULATION);
    expect(real["cases, a collapsed pane"]).toBe(POPULATION);
    expect(real["cases, nothing folds beside a pin"]).toBeGreaterThan(200);
  });

  it("a pin above the own floor gives way: nothing folds where the own floor and the neighbour fit, and the pane is drawn between its own floor and its pin", () => {
    expect(violations(real, "above")).toEqual([]);
  });

  it("a pin below the own floor is the fold floor: nothing folds where the pin and the neighbour fit, and the pane is drawn at its pin", () => {
    expect(violations(real, "below")).toEqual([]);
  });

  it("a collapsed pane's title bar is exact: it folds where the bar does not fit beside a pane, and the bar is drawn exact where it fits", () => {
    expect(violations(real, "collapsed")).toEqual([]);
  });

  it("where the plan folds nothing, no open pane is drawn under its fold floor beside a pin", () => {
    expect(violations(real, "beside")).toEqual([]);
  });

  it.each([
    ["fold chain keeps a pin in full", keepsPinInFull, ["above"]],
    ["fold chain drops pins", dropsPins, ["below", "collapsed"]],
  ] as ReadonlyArray<[string, FloorReader, string[]]>)("the mutant %s fails the properties it names", (_name, reader, named) => {
    const t = measure(reader);
    // Not vacuous: the mutant fails many cases of each property it names, not one.
    for (const property of named) expect([property, failures(t, property) > 30]).toEqual([property, true]);
  });

  describe("hand-written cases", () => {
    const row = (pane: TilingLayoutNode): TilingSplitNode =>
      ({ kind: "split", id: "root", axis: "horizontal", ratio: 0.5, first: pane, second: leafNode("Q", "width", null) }) as TilingSplitNode;
    const plan = (tree: TilingLayoutNode, width: number, config: TilingLayoutConfig): TilingFoldPlan =>
      resolveFoldPlan(tree, { x: 0, y: 0, width, height: 844 }, config, "P", ["P"]);
    const floor = (tree: TilingSplitNode, config: TilingLayoutConfig): number => foldPaneFloorPx(tree.first, "width", tree, config, foldConfigOf(config));

    it("a 226 px pin beside a 180 px pane gives way: 180 + 22 + 180 fit in 390 px, so both show (188 and 180 px); from 428 px the pin is whole; under 382 px the split folds", () => {
      const tree = row(leafNode("P", "width", null, pinOn("width", 226)));
      expect(floor(tree, SITE)).toBe(180);
      const narrow = plan(tree, 390, SITE);
      expect(narrow.folds).toEqual([]);
      expect(narrow.leaves.get("P")?.width).toBeCloseTo(188, 9);
      expect(narrow.leaves.get("Q")?.width).toBeCloseTo(180, 9);
      const open = plan(tree, 428, SITE);
      expect(open.folds).toEqual([]);
      expect(open.leaves.get("P")?.width).toBe(226);
      expect(open.leaves.get("Q")?.width).toBe(180);
      expect(foldedIds(plan(tree, 381, SITE))).toEqual(["root"]);
    });

    it("a 120 px pin below the 180 px floor: the floor is 120, 120 + 22 + 180 fit in 330 px, and the pane is drawn at 120", () => {
      const tree = row(leafNode("P", "width", null, pinOn("width", 120)));
      expect(floor(tree, SITE)).toBe(120);
      const drawn = plan(tree, 330, SITE);
      expect(drawn.folds).toEqual([]);
      expect(drawn.leaves.get("P")?.width).toBe(120);
      expect(drawn.leaves.get("Q")?.width).toBe(188);
      expect(foldedIds(plan(tree, 321, SITE))).toEqual(["root"]);
    });

    it("a collapsed pane with a 56 px title bar beside a 44 px pane needs 56 + 14 + 44 = 114 px: it folds in 108 px, where the same pin uncollapsed gives way (44 + 14 + 44 fit, the pane drawn at 50)", () => {
      const collapsed = row(leafNode("P", "width", null, collapsedOn("width", 56)));
      const pinned = row(leafNode("P", "width", null, pinOn("width", 56)));
      expect(floor(collapsed, SMALL)).toBe(56);
      expect(floor(pinned, SMALL)).toBe(44);
      expect(foldedIds(plan(collapsed, 108, SMALL))).toEqual(["root"]);
      const yielded = plan(pinned, 108, SMALL);
      expect(yielded.folds).toEqual([]);
      expect(yielded.leaves.get("P")?.width).toBeCloseTo(50, 9);
      const fits = plan(collapsed, 114, SMALL);
      expect(fits.folds).toEqual([]);
      expect(fits.leaves.get("P")?.width).toBe(56);
    });
  });
});

describe("one pin rule for the plan's floors and the geometry's", () => {
  // Placement holds a pin no shorter than its side's need, so the floor the geometry hands it for a pinned pane is what
  // the pin may give way to. The plan counts the same: each reports, for a pane pinned along the split that measures it
  // (a pin of at least 1 px), the smaller of its pin and the floor it reports for the same pane unpinned, and a
  // collapsed pane's title bar exactly, in the dimension it collapsed in only. Each pane is measured by its own split
  // and by the same split turned across, so a collapsed pane's pin in its other dimension is read too. Restated here
  // from that sentence, over the golden trees in every config.
  const unpinned = (node: TilingLayoutNode): TilingLayoutNode => ({ ...node, sizing: undefined }) as TilingLayoutNode;
  /** The geometry's floor of `child` along `split`, as the layout options report it. */
  const geometryFloor = (config: TilingLayoutConfig, split: TilingSplitNode, child: TilingLayoutNode): number => {
    const nodes = new Map<Split<string>, TilingLayoutNode>();
    const tree: TilingSplitNode = { ...split, first: child, second: split.second === child ? split.first : split.second } as TilingSplitNode;
    const mapped = mapLayoutToSplit<string>(tree, (slot) => slot.id, (s) => s.id, (m, node) => nodes.set(m, node));
    const options = sizingSplitOptions<string>(config, (m) => nodes.get(m), (m) => (nodes.get(m)?.kind === "split" ? (nodes.get(m) as TilingSplitNode) : undefined));
    const axis = split.axis === "horizontal" ? "x" : "y";
    return options.floor!((mapped as { a: Split<string> }).a, axis, mapped).min;
  };

  it("a pinned pane counts at the smaller of its pin and its unpinned floor, a collapsed one at its title bar in the dimension it collapsed in, in the plan and in the geometry alike", () => {
    let checked = 0;
    let collapsedAcross = 0;
    const wrong: string[] = [];
    const visit = (node: TilingLayoutNode, config: TilingLayoutConfig): void => {
      if (node.kind !== "split" || node.layoutMode === "master") return;
      for (const child of [node.first, node.second]) {
        visit(child, config);
        if (child.kind === "split" && child.layoutMode !== "master") continue;
        const turned: TilingSplitNode = { ...node, axis: node.axis === "horizontal" ? "vertical" : "horizontal" };
        for (const measuring of [node, turned]) {
          const dimension = alongOf(measuring.axis);
          const pin = pinPx(child, dimension);
          if (pin == null || pin < 1) continue;
          const collapsed = child.kind === "leaf" && child.collapsed === true;
          const exact = collapsed && (child.collapsedDimension ?? dimension) === dimension;
          checked += 1;
          if (collapsed && !exact) collapsedAcross += 1;
          const planWant = exact ? pin : Math.min(pin, foldPaneFloorPx(unpinned(child), dimension, measuring, config, foldConfigOf(config)));
          const geometryWant = exact ? pin : Math.min(pin, geometryFloor(config, measuring, unpinned(child)));
          const planGot = foldPaneFloorPx(child, dimension, measuring, config, foldConfigOf(config));
          const geometryGot = geometryFloor(config, measuring, child);
          if (Math.abs(planGot - planWant) > EPSILON) wrong.push(`plan ${child.id} ${dimension}: ${planGot}, want ${planWant}`);
          if (Math.abs(geometryGot - geometryWant) > EPSILON) wrong.push(`geometry ${child.id} ${dimension}: ${geometryGot}, want ${geometryWant}`);
        }
      }
    };
    for (const { tree } of goldenTrees()) for (const config of CONFIGS) visit(tree, config);
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(checked).toBeGreaterThan(100);
    expect(collapsedAcross).toBeGreaterThan(0);
  });
});
