/**
 * @jest-environment jsdom
 */
import { afterEach, describe, expect, it } from "@jest/globals";
import {
  DEFAULT_SWIPE_CUE_SETTINGS,
  readStoredSwipeCueSettings,
  writeStoredSwipeCueSettings,
} from "./swipe-cue-settings";

const KEY = "hypr-tiling-web.home-swipe-cues";

afterEach((): void => {
  window.localStorage.clear();
});

describe("the phone home's swipe cue settings", () => {
  it("default to the operator's choice: label between workspaces, a wall at the ends, no dots", () => {
    expect(DEFAULT_SWIPE_CUE_SETTINGS).toEqual({ between: "label", ends: "wall", dots: false });
    expect(readStoredSwipeCueSettings()).toEqual(DEFAULT_SWIPE_CUE_SETTINGS);
  });

  it("come back as stored, and an unknown or broken value falls back to its default", () => {
    writeStoredSwipeCueSettings({ between: "cards", ends: "hatch", dots: true });
    expect(readStoredSwipeCueSettings()).toEqual({ between: "cards", ends: "hatch", dots: true });
    window.localStorage.setItem(KEY, JSON.stringify({ between: "gutter", ends: "off", dots: "yes" }));
    expect(readStoredSwipeCueSettings()).toEqual(DEFAULT_SWIPE_CUE_SETTINGS);
    window.localStorage.setItem(KEY, "{not json");
    expect(readStoredSwipeCueSettings()).toEqual(DEFAULT_SWIPE_CUE_SETTINGS);
  });
});
