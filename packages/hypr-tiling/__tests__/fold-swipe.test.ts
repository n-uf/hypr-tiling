import { describe, expect, it } from "@jest/globals";
import { foldFlipToken, foldStripEndPx, foldStripOffsets, foldSwipeFollowPx } from "../engine/fold-swipe";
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
  // The paged swipe's travel: positive towards `next`, a finger moving left.
  it("stays under the finger all the way, also past the commit point, and stops at the turn's end", () => {
    expect(foldSwipeFollowPx(24, 1, 400)).toBe(-24);
    expect(foldSwipeFollowPx(-100, -1, 400)).toBe(100);
    expect(foldSwipeFollowPx(240, 1, 400)).toBe(-240);
    expect(foldSwipeFollowPx(399, 1, 400)).toBe(-399);
    expect(foldSwipeFollowPx(10_000, 1, 400)).toBe(-400);
  });

  it("not away from it: a finger back past its start leaves the side in place", () => {
    expect(foldSwipeFollowPx(-80, 1, 400)).toBe(0);
    expect(foldSwipeFollowPx(80, -1, 400)).toBe(0);
  });

  it("edges: a turn with no length, numbers that are not finite", () => {
    expect(foldSwipeFollowPx(100, 1, 0)).toBe(0);
    expect(foldSwipeFollowPx(100, 1, Number.NaN)).toBe(0);
    expect(foldSwipeFollowPx(Number.NaN, 1, 400)).toBe(0);
  });

  it("property: the follow equals the travel, held between 0 and the turn's end, either way", () => {
    const r = seeded(58_100);
    for (let i = 0; i < 500; i += 1) {
      const end: number = 120 + r() * 1200;
      const direction: 1 | -1 = r() < 0.5 ? 1 : -1;
      const travel: number = (r() * 4 - 1) * end;
      expect(-direction * foldSwipeFollowPx(direction * travel, direction, end)).toBeCloseTo(Math.max(0, Math.min(end, travel)), 9);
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
