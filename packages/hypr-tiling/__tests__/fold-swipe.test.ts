import { describe, expect, it } from "@jest/globals";
import { foldFlipToken, foldStripEndPx, foldStripOffsets, foldSwipeFollowPx } from "../engine/fold-swipe";
import { TILING_SWIPE_DEFAULTS } from "../engine/swipe-config";
import { seeded } from "./golden/cases";

// Swipe to open a folded pane: the marks and the drawing (the rules are the paged swipe's).

describe("fold flip tokens", () => {
  it("a fold turns toward its rail: a finger moving left brings in a rail on the right", () => {
    expect(foldFlipToken("right")).toBe("x+");
    expect(foldFlipToken("left")).toBe("x-");
    expect(foldFlipToken("bottom")).toBe("y+");
    expect(foldFlipToken("top")).toBe("y-");
  });
});

describe("foldSwipeFollowPx", () => {
  const commit: number = TILING_SWIPE_DEFAULTS.commitFraction;

  // The paged swipe's travel: positive towards `next`, a finger moving left.
  it("stays under the finger up to the commit point", () => {
    expect(foldSwipeFollowPx(24, 400, 1, commit)).toBeCloseTo(-24, 9);
    expect(foldSwipeFollowPx(140, 400, 1, commit)).toBeCloseTo(-140, 9);
    expect(foldSwipeFollowPx(-100, 400, -1, commit)).toBeCloseTo(100, 9);
  });

  it("past the commit point it gives ever more slowly and stays inside the side", () => {
    const at = (travel: number): number => -foldSwipeFollowPx(travel, 400, 1, commit);
    expect(at(141)).toBeGreaterThan(140);
    expect(at(141) - at(140)).toBeLessThan(1);
    expect(at(240) - at(140)).toBeLessThan(100);
    expect(at(240) - at(140)).toBeGreaterThan(at(340) - at(240));
    expect(at(100_000)).toBeLessThan(400);
  });

  it("not away from it: a finger back past its start leaves the side in place", () => {
    expect(foldSwipeFollowPx(-80, 400, 1, commit)).toBe(0);
    expect(foldSwipeFollowPx(80, 400, -1, commit)).toBe(0);
  });

  it("edges: a commit share of 0 or 1, a side with no extent, numbers that are not finite", () => {
    expect(-foldSwipeFollowPx(100, 400, 1, 0)).toBeGreaterThan(0);
    expect(-foldSwipeFollowPx(100, 400, 1, 0)).toBeLessThan(100);
    expect(foldSwipeFollowPx(399, 400, 1, 1)).toBeCloseTo(-399, 9);
    expect(-foldSwipeFollowPx(10_000, 400, 1, 1)).toBeLessThanOrEqual(400);
    expect(foldSwipeFollowPx(100, 0, 1, commit)).toBe(0);
    expect(foldSwipeFollowPx(100, 400, 1, Number.NaN)).not.toBeNaN();
    expect(foldSwipeFollowPx(Number.NaN, 400, 1, commit)).toBe(0);
  });

  it("property: towards the rail, before the commit point, the follow equals the travel", () => {
    const r = seeded(58_100);
    for (let i = 0; i < 500; i += 1) {
      const extent: number = 120 + r() * 1200;
      const fraction: number = 0.05 + r() * 0.9;
      const direction: 1 | -1 = r() < 0.5 ? 1 : -1;
      const travel: number = r() * extent * fraction;
      expect(foldSwipeFollowPx(direction * travel, extent, direction, fraction)).toBeCloseTo(-direction * travel, 9);
    }
  });

  it("property: the follow never turns back and never leaves the side", () => {
    const r = seeded(58_200);
    for (let i = 0; i < 200; i += 1) {
      const extent: number = 120 + r() * 1200;
      const fraction: number = r();
      let last: number = 0;
      for (let travel = 0; travel <= extent * 3; travel += 7) {
        const drawn: number = -foldSwipeFollowPx(travel, extent, 1, fraction);
        expect(drawn).toBeGreaterThanOrEqual(last);
        expect(drawn).toBeLessThanOrEqual(extent);
        last = drawn;
      }
    }
  });

  it("property: with a cap (the turn's end), the follow never passes it and never turns back", () => {
    const r = seeded(58_300);
    for (let i = 0; i < 200; i += 1) {
      const extent: number = 120 + r() * 1200;
      const cap: number = extent * (0.6 + r() * 0.4);
      const fraction: number = 0.05 + r() * 0.9;
      const direction: 1 | -1 = r() < 0.5 ? 1 : -1;
      let last: number = 0;
      for (let travel = 0; travel <= extent * 3; travel += 9) {
        const drawn: number = -direction * foldSwipeFollowPx(direction * travel, extent, direction, fraction, cap);
        expect(drawn).toBeGreaterThanOrEqual(last);
        expect(drawn).toBeLessThanOrEqual(cap + 1e-9);
        if (travel <= Math.min(cap, extent * fraction)) expect(drawn).toBeCloseTo(travel, 9);
        last = drawn;
      }
    }
  });
});

describe("the fold strip", () => {
  it("property: the incoming pane keeps its distance from the outgoing one at every offset, and lands at the end", () => {
    const r = seeded(58_400);
    for (let i = 0; i < 500; i += 1) {
      const sign: 1 | -1 = r() < 0.5 ? 1 : -1;
      const incoming: number = 100 + r() * 900;
      const d: number = (r() * 2 - 1) * incoming;
      const strip = foldStripOffsets(d, sign, incoming);
      expect(strip.outgoingPx).toBe(d);
      expect(strip.incomingPx - strip.outgoingPx).toBeCloseTo(sign * incoming, 9);
    }
    expect(foldStripOffsets(foldStripEndPx(1, 319), 1, 319).incomingPx).toBe(0);
    expect(foldStripOffsets(foldStripEndPx(-1, 319), -1, 319).incomingPx).toBe(0);
    // A tap's turn starts from d = 0: the incoming pane one pane-length past its place, on the side it comes from.
    expect(foldStripOffsets(0, 1, 319)).toEqual({ outgoingPx: 0, incomingPx: 319 });
  });
});
