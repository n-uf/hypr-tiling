/**
 * A drag over a folding layout keeps its hold over a painted strip.
 *
 * A drag on the base basis (the snap preview) tests the open panes against the base, the layout with the held pane
 * released, while the frame on screen follows the hold: the lift at home, `after(held)` for a held place, the base
 * with nothing held. A spine strip painted in that frame is read as painted and moves nothing: over it the hold stays
 * what it was (home stays home, a held place stays held, nothing stays nothing) and the read names the pane whose
 * strip it is. Every check here reads the strip with `hit.read(...).folded` for the held state, never `foldedAt`, which
 * answers with nothing held.
 *
 * - The site's Home tree on its desktop config in the page's 820 × 274 stage (an 844 × 390 viewport): the intro pane
 *   or its tab group is lifted, and the discoverability strip is painted under it at home. Over that strip the hold
 *   stays home, the strip is read, and a release commits nothing.
 * - A second read, at a point 0.5 px further along the strip, after the frame for the first read's hold is drawn,
 *   gives the first read again: the hold does not change from one sample to the next.
 * - The same over the golden trees: from home and from each place the candidate grid takes, over the centre of every strip painted in the
 *   frame drawn for that state.
 */
import { describe, expect, it } from "@jest/globals";
import {
  paintedSpines,
  type Rect,
  type TilingHeld,
  type TilingHit,
  type TilingHitRead,
  type TilingHitTarget,
  type TilingHold,
  type TilingLaidOut,
} from "@n-uf/placement/tiling";
import { readLeafNodeIds } from "../engine/state";
import { createLayoutTilingDrag, type TilingDragTree } from "../engine/tiling-drag-tree";
import type { TilingLayoutConfig, TilingLayoutNode } from "../engine/types";
import { goldenTrees } from "./golden/cases";

type Point = { readonly x: number; readonly y: number };
type Drag = NonNullable<ReturnType<typeof createLayoutTilingDrag>>;
type Hit = TilingHit<TilingDragTree, string>;
type Target = TilingHitTarget<string>;

const leaf = (id: string): TilingLayoutNode => ({ kind: "leaf", id, tileId: id });

/** The site's Home tree, with intro a three-tab group or a plain pane. */
const homeTree = (introGroup: boolean): TilingLayoutNode => ({
  kind: "split",
  id: "home-root",
  axis: "horizontal",
  ratio: 0.26,
  first: {
    kind: "split",
    id: "home-intro-stack",
    axis: "vertical",
    ratio: 0.675,
    first: introGroup
      ? { kind: "group", id: "home-hero", activeMemberId: "intro", members: [leaf("intro"), leaf("proof"), leaf("scenarios")] as never }
      : leaf("intro"),
    second: leaf("discoverability"),
  },
  second: {
    kind: "split",
    id: "home-features-rest",
    axis: "horizontal",
    ratio: 0.365,
    first: leaf("features"),
    second: { kind: "split", id: "home-install-uses", axis: "horizontal", ratio: 0.585, first: leaf("install"), second: leaf("usecases") },
  },
});

/** The site's desktop config. */
const DESKTOP: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8, fold: { minPanePx: 180, spineSizePx: 20 } };
/** The site's phone config. */
const PHONE: TilingLayoutConfig = { gapPx: 2, minPaneSizePx: 180, handleSizePx: 2, fold: { minPanePx: { width: 240, height: 180 }, spineSizePx: 14 } };
/** The page's tiling stage at an 844 × 390 viewport. */
const HOME_STAGE = { width: 820, height: 274 };
const ORDER = ["intro", "proof", "scenarios", "features", "install", "usecases", "discoverability"];
const FAR: Point = { x: -1e5, y: -1e5 };

const mid = (r: Rect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
/** A point 0.5 px further along a strip (along its long side). */
const stepAlong = (r: Rect, p: Point): Point => (r.width >= r.height ? { x: p.x + 0.5, y: p.y } : { x: p.x, y: p.y + 0.5 });

/** The frame drawn for a hold on the base basis: the lift at home, `after(held)` for a place, the base with nothing held. */
function frameOf(drag: Drag, hit: Hit, state: TilingHold | null): TilingLaidOut<TilingDragTree, string> {
  if (state === null) return drag.base;
  if (state.place === "home") return drag.lift;
  return drag.after(hit.heldOf(state.place)!);
}

/** A hold to start from, and the target the drag's intent shows while it is held. */
interface Start {
  readonly state: TilingHold;
  readonly shown: Target;
}

/** What the hold is, as the read gives it. */
const heldOf = (hit: Hit, start: Start): TilingHeld<string> | null => (start.state.place === "home" ? { kind: "home" } : hit.heldOf(start.state.place));

/** Puts the drag's hold on `start`: the pointer goes away, then takes the place at the point it was first taken. */
function holdAt(hit: Hit, start: Start): boolean {
  hit.read({ shown: null }, FAR);
  const read = hit.read({ shown: start.shown }, start.state.from);
  return JSON.stringify(read.held) === JSON.stringify(heldOf(hit, start));
}

/** Points to try in a rect to take a place at: the centre first, then a grid (a strip of the base takes no place). */
function candidates(r: Rect): Point[] {
  const grid: Point[] = [];
  for (const fy of [0.5, 0.2, 0.8, 0.35, 0.65]) for (const fx of [0.5, 0.2, 0.8, 0.35, 0.65]) grid.push({ x: r.x + r.width * fx, y: r.y + r.height * fy });
  return grid;
}

/** Home, and each place the base basis can hold, each with a point where a pointer coming from afar takes it. */
function startsOf(drag: Drag, hit: Hit): Start[] {
  const starts: Start[] = [];
  const seen = new Set<string>();
  const take = (rect: Rect, shown: Target): void => {
    for (const from of candidates(rect)) {
      const place = hit.placeAt(from);
      if (place == null || seen.has(place)) continue;
      const start: Start = { state: { place, from }, shown };
      // A second read at the very point the place was taken answers as the first did; the strips are read at other points.
      const atStripCentre = [...paintedSpines(frameOf(drag, hit, start.state)).values()].some((r) => mid(r).x === from.x && mid(r).y === from.y);
      if (!atStripCentre && holdAt(hit, start)) {
        seen.add(place);
        starts.push(start);
      }
    }
  };
  const home = hit.targets.find((t) => t.home === true);
  if (drag.home != null && home != null) take(drag.home, home);
  for (const t of hit.targets) if (t.home !== true) take(t.hit, t);
  return starts;
}

/**
 * The two-step read from `start` over a strip painted in its frame: read at `p`, draw the frame for the hold that
 * gave, read again 0.5 px further along. Both reads are the start's hold, name the strip, and the frame is the same.
 */
function twoStep(drag: Drag, hit: Hit, start: Start, pane: string, strip: Rect): { first: TilingHitRead<string>; second: TilingHitRead<string>; kept: boolean } {
  const p = mid(strip);
  expect(holdAt(hit, start)).toBe(true);
  const first = hit.read({ shown: start.shown }, p);
  const drawn = hit.drawn(first);
  const second = hit.read({ shown: start.shown }, stepAlong(strip, p));
  const same = (a: TilingHitRead<string>, b: TilingHitRead<string>): boolean => JSON.stringify([a.held, a.refused, a.folded?.pane]) === JSON.stringify([b.held, b.refused, b.folded?.pane]);
  const kept =
    JSON.stringify(first.held) === JSON.stringify(heldOf(hit, start)) &&
    first.refused === null &&
    first.folded?.pane === pane &&
    drawn === frameOf(drag, hit, start.state) &&
    same(first, second);
  return { first, second, kept };
}

describe("Home on the desktop config in its 820 × 274 stage: the intro lifted, the discoverability strip painted at home", () => {
  for (const [label, introGroup, subject] of [
    ["the intro group lifted", true, "group"],
    ["a plain intro pane lifted", false, "pane"],
  ] as const) {
    it(`${label}: over the strip the hold stays home, the strip is read, and a release commits nothing`, () => {
      const drag = createLayoutTilingDrag({ layout: homeTree(introGroup), sourceLeafId: "intro", subject, container: HOME_STAGE, config: DESKTOP, min: 180, foldOrder: ORDER })!;
      // Painted at home: the lift, with discoverability on a strip under intro.
      const strip = drag.lift.spines.get("discoverability")!;
      expect(strip).toEqual({ x: 0, y: 254, width: expect.closeTo(202.2, 1), height: 20 });
      // Released, intro's column is discoverability's alone: the base opens it over the whole column and has no rail there.
      expect(drag.base.layout.get("discoverability")).toMatchObject({ x: 0, y: 0, height: 274 });
      expect(drag.base.folds).toEqual([]);
      const hit = drag.hit("base");
      const home = startsOf(drag, hit).find((s) => s.state.place === "home")!;
      expect(hit.drawn({ held: { kind: "home" }, refused: null, mark: null, folded: null })).toBe(drag.lift);
      for (const p of [{ x: 101, y: 264 }, { x: 101, y: 256 }, { x: 101, y: 272 }]) {
        // The point is on the strip painted at home, and in the base's zone for discoverability, below home.
        expect(paintedSpines(drag.lift).get("discoverability")).toBeDefined();
        expect(p.y).toBeGreaterThanOrEqual(strip.y);
        expect(p.y).toBeLessThanOrEqual(strip.y + strip.height);
        expect(hit.placeAt(p)).toMatch(/discoverability$/);
        // The hold rule, pure.
        expect(hit.hold(home.state, p)).toEqual(home.state);
        // The read at the held state.
        expect(holdAt(hit, home)).toBe(true);
        const read = hit.read({ shown: home.shown }, p);
        expect([read.held, read.refused, read.folded?.pane]).toEqual([{ kind: "home" }, null, "discoverability"]);
        // A release commits nothing: the layout is the lift's, the tree unchanged.
        const release = hit.release(read);
        expect(release.refusal).toBeNull();
        expect(release.tree).toBe(drag.after({ kind: "home" }).tree);
        expect(release.tree).toBe(drag.lift.tree);
        expect(release.layout).toEqual(drag.lift.layout);
      }
    });

    it(`${label}: a second read 0.5 px along the strip, after the frame for the first read's hold is drawn, equals the first`, () => {
      const drag = createLayoutTilingDrag({ layout: homeTree(introGroup), sourceLeafId: "intro", subject, container: HOME_STAGE, config: DESKTOP, min: 180, foldOrder: ORDER })!;
      const hit = drag.hit("base");
      const strip = drag.lift.spines.get("discoverability")!;
      const starts = startsOf(drag, hit);
      expect(starts.length).toBeGreaterThan(1);
      for (const start of starts) {
        // From home, and from each place the candidate grid takes whose frame paints the strip somewhere.
        for (const [pane, painted] of paintedSpines(frameOf(drag, hit, start.state))) {
          const result = twoStep(drag, hit, start, pane, painted);
          expect([start.state.place, pane, result.kept]).toEqual([start.state.place, pane, true]);
        }
      }
      // The strip itself, from home, at the point stepped from (101, 264).
      const home = starts.find((s) => s.state.place === "home")!;
      expect(holdAt(hit, home)).toBe(true);
      const first = hit.read({ shown: home.shown }, { x: 101, y: 264 });
      const second = hit.read({ shown: home.shown }, { x: 101.5, y: 264 });
      expect([second.held, second.folded?.pane]).toEqual([first.held, first.folded?.pane]);
      expect(strip.y).toBe(254);
    });
  }

  it("with another pane lifted (features), the same strip is read from home too: the base keeps it folded", () => {
    const drag = createLayoutTilingDrag({ layout: homeTree(true), sourceLeafId: "features", container: HOME_STAGE, config: DESKTOP, min: 180, foldOrder: ORDER })!;
    const hit = drag.hit("base");
    expect(drag.base.spines.has("discoverability")).toBe(true);
    const home = startsOf(drag, hit).find((s) => s.state.place === "home")!;
    expect(holdAt(hit, home)).toBe(true);
    const read = hit.read({ shown: home.shown }, { x: 101, y: 264 });
    expect([read.held, read.folded?.pane]).toEqual([{ kind: "home" }, "discoverability"]);
  });

  it("at 390 × 844 every strip painted at home is read from home, on the phone and the desktop config", () => {
    for (const config of [PHONE, DESKTOP]) {
      const drag = createLayoutTilingDrag({ layout: homeTree(true), sourceLeafId: "intro", subject: "group", container: { width: 390, height: 844 }, config, min: 180, foldOrder: ORDER })!;
      const hit = drag.hit("base");
      const home = startsOf(drag, hit).find((s) => s.state.place === "home")!;
      expect(drag.lift.spines.size).toBeGreaterThan(0);
      for (const [pane, strip] of paintedSpines(drag.lift)) {
        const result = twoStep(drag, hit, home, pane, strip);
        expect([pane, result.kept]).toEqual([pane, true]);
      }
    }
  });
});

describe("the golden trees: over a painted strip the hold stays, read twice", () => {
  it("from home and from each place the candidate grid takes, over the centre of each strip painted in its frame, the second read gives the first", () => {
    const sizes: readonly { width: number; height: number }[] = [
      { width: 390, height: 844 },
      { width: 360, height: 740 },
      { width: 844, height: 390 },
      { width: 740, height: 360 },
      HOME_STAGE,
    ];
    let sequences = 0;
    let fromHome = 0;
    let fromPlace = 0;
    const changed: string[] = [];
    for (const config of [PHONE, DESKTOP]) {
      for (const { name, tree } of goldenTrees()) {
        for (const container of sizes) {
          for (const leafId of readLeafNodeIds(tree).slice(0, 3)) {
            const drag = createLayoutTilingDrag({ layout: tree, sourceLeafId: leafId, container, config, min: 180 });
            if (drag == null || (drag.lift.folds.length === 0 && drag.base.folds.length === 0)) continue;
            const hit = drag.hit("base");
            for (const start of startsOf(drag, hit)) {
              for (const [pane, strip] of paintedSpines(frameOf(drag, hit, start.state))) {
                sequences++;
                if (start.state.place === "home") fromHome++;
                else fromPlace++;
                const result = twoStep(drag, hit, start, pane, strip);
                if (!result.kept && changed.length < 8) {
                  const read = (r: TilingHitRead<string>): string => `${JSON.stringify(r.held)} strip ${r.folded?.pane ?? "none"}`;
                  changed.push(
                    `${name} ${container.width}x${container.height} ${leafId}, from ${start.state.place} taken at ${JSON.stringify(start.state.from)}: over ${pane}'s strip at ${JSON.stringify(mid(strip))}: first ${read(result.first)}, second ${read(result.second)}`,
                  );
                }
              }
            }
          }
        }
      }
    }
    // Enough sequences that a layout family cannot be missing from the count.
    expect(fromHome).toBeGreaterThan(2000);
    expect(fromPlace).toBeGreaterThan(20000);
    expect(sequences).toBe(fromHome + fromPlace);
    expect(changed).toEqual([]);
  });
});
