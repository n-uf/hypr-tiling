import { describe, expect, it } from "@jest/globals";
import { isTitleBarStrip } from "../engine/title-bar-strip";

const frame = { x: 100, y: 50, width: 400, height: 300 };

describe("isTitleBarStrip: the one definition of a title bar", (): void => {
  it("a strip that starts within 4 px of the frame's top and spans 60 % of its width is one", (): void => {
    expect(isTitleBarStrip(frame, { x: 100, y: 50, width: 400, height: 40 })).toBe(true);
    expect(isTitleBarStrip(frame, { x: 100, y: 54, width: 240, height: 40 })).toBe(true);
  });

  it("the width share is 60 %: 239 px of 400 is not, 240 is", (): void => {
    expect(isTitleBarStrip(frame, { x: 100, y: 50, width: 239, height: 40 })).toBe(false);
    expect(isTitleBarStrip(frame, { x: 100, y: 50, width: 240, height: 40 })).toBe(true);
  });

  it("the top slack is 4 px: a strip 5 px below the top is not one", (): void => {
    expect(isTitleBarStrip(frame, { x: 100, y: 55, width: 400, height: 40 })).toBe(false);
  });

  it("the pane's own top inside the frame counts too (leafTop): a pane under a group's tab strip", (): void => {
    expect(isTitleBarStrip(frame, { x: 100, y: 80, width: 400, height: 40 }, 30)).toBe(true);
    expect(isTitleBarStrip(frame, { x: 100, y: 85, width: 400, height: 40 }, 30)).toBe(false);
  });

  it("a strip that ends at or above the frame's top, or has no size, is not one", (): void => {
    expect(isTitleBarStrip(frame, { x: 100, y: 0, width: 400, height: 50 })).toBe(false);
    expect(isTitleBarStrip(frame, { x: 100, y: 50, width: 0, height: 40 })).toBe(false);
    expect(isTitleBarStrip({ ...frame, height: 0 }, { x: 100, y: 50, width: 400, height: 40 })).toBe(false);
  });

  it("it adds no clause about where the strip ends: a tall strip is one (the held look adds its own)", (): void => {
    expect(isTitleBarStrip(frame, { x: 100, y: 50, width: 400, height: 280 })).toBe(true);
  });
});
