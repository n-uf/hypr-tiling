import { describe, expect, it } from "@jest/globals";
import { DECIDE_PX, HOLD_TO_SELECT_MS, decidePress } from "./phone-view-mouse-swipe";

describe("what a mouse press on the Phone view's panes becomes", (): void => {
  it("waits until the mouse has gone far enough to tell", (): void => {
    expect(decidePress({ dx: DECIDE_PX - 1, dy: 0, heldMs: 50 })).toBe("wait");
    expect(decidePress({ dx: 0, dy: 0, heldMs: HOLD_TO_SELECT_MS * 2 })).toBe("wait");
  });

  it("swipes on a sideways drag, either way", (): void => {
    expect(decidePress({ dx: 20, dy: 4, heldMs: 50 })).toBe("swipe");
    expect(decidePress({ dx: -20, dy: -4, heldMs: 50 })).toBe("swipe");
  });

  it("leaves a vertical or slanting drag to the browser, which selects text", (): void => {
    expect(decidePress({ dx: 2, dy: 20, heldMs: 50 })).toBe("browser");
    expect(decidePress({ dx: 20, dy: 10, heldMs: 50 })).toBe("browser");
  });

  it("leaves a drag after a still hold to the browser, sideways too", (): void => {
    expect(decidePress({ dx: 20, dy: 0, heldMs: HOLD_TO_SELECT_MS })).toBe("browser");
  });
});
