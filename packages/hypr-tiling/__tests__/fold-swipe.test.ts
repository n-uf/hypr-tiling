import { describe, expect, it } from "@jest/globals";
import { foldFlipToken, foldSwipeFollowPx } from "../engine/fold-swipe";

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
  it("follows the finger toward the rail at 0.6, up to 40 % of the extent", () => {
    expect(foldSwipeFollowPx(100, 400, 1)).toBeCloseTo(-60, 9);
    expect(foldSwipeFollowPx(1000, 400, 1)).toBeCloseTo(-160, 9);
    expect(foldSwipeFollowPx(-100, 400, -1)).toBeCloseTo(60, 9);
  });

  it("not away from it: a finger back past its start leaves the side in place", () => {
    expect(foldSwipeFollowPx(-80, 400, 1)).toBe(0);
    expect(foldSwipeFollowPx(80, 400, -1)).toBe(0);
  });
});
