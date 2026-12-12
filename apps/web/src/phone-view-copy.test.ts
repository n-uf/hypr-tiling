import { describe, expect, it } from "@jest/globals";
import { docsPageByPath } from "./docs-pages";
import {
  PHONE_FOLD_CONFIG,
  PHONE_GESTURES,
  PHONE_GESTURES_COPY,
  PHONE_GUIDE_HREF,
  PHONE_LAYOUT_COPY,
  PHONE_SECTION_TITLE,
} from "./phone-view-copy";

// The words beside the Phone view are data: these hold the data to what the
// brief and the library say, so a later edit can't drift from either.

const ALL_TEXT: ReadonlyArray<string> = [
  PHONE_SECTION_TITLE,
  PHONE_LAYOUT_COPY.heading,
  PHONE_LAYOUT_COPY.paragraph,
  PHONE_LAYOUT_COPY.turnOnHeading,
  PHONE_LAYOUT_COPY.offNote,
  PHONE_LAYOUT_COPY.guideLabel,
  PHONE_GESTURES_COPY.heading,
  PHONE_GESTURES_COPY.pageNote,
  ...PHONE_GESTURES.flatMap((item) => [item.gesture, item.does]),
];

describe("the phone layout copy", (): void => {
  it("says what the brief says, in the brief's headings", (): void => {
    expect(PHONE_LAYOUT_COPY.heading).toBe("A React mobile layout from the same tree");
    expect(PHONE_LAYOUT_COPY.turnOnHeading).toBe("Turn it on");
    expect(PHONE_LAYOUT_COPY.offNote).toBe("Folding is off until you set it.");
    expect(PHONE_GESTURES_COPY.heading).toBe("Touch gestures in the phone layout");
    expect(PHONE_GESTURES_COPY.pageNote).toBe("On this page, click a strip to open its pane.");
  });

  it("lists the four gestures that work today, each with a bold name and what it does", (): void => {
    expect(PHONE_GESTURES.map((item) => item.gesture)).toEqual([
      "Swipe sideways",
      "Tap a strip",
      "Drag a divider",
      "Scroll a pane",
    ]);
    expect(new Set(PHONE_GESTURES.map((item) => item.id)).size).toBe(PHONE_GESTURES.length);
    for (const item of PHONE_GESTURES) {
      expect(item.does.length).toBeGreaterThan(0);
    }
  });

  it("never says 'operator' or calls the library open source", (): void => {
    for (const text of ALL_TEXT) {
      expect(text).not.toMatch(/operator/i);
      expect(text).not.toMatch(/open[- ]source/i);
    }
  });
});

describe("the config sample", (): void => {
  it("is at most 6 lines and is the config prop with fold", (): void => {
    const lines: ReadonlyArray<string> = PHONE_LAYOUT_COPY.sample.split("\n");
    expect(lines.length).toBeLessThanOrEqual(6);
    expect(lines[0]).toBe("config={{");
    expect(lines[lines.length - 1]).toBe("}}");
    expect(PHONE_LAYOUT_COPY.sample).toContain("fold:");
  });

  it("is the typed config object it stands for (the type check holds that one to TilingLayoutConfig)", (): void => {
    const inner: string = PHONE_LAYOUT_COPY.sample.slice("config={".length, -1);
    // The sample is a plain object literal: quote its keys, drop trailing commas, read it as JSON.
    const asJson: string = inner.replace(/([A-Za-z]\w*):/g, '"$1":').replace(/,(\s*\})/g, "$1");
    expect(JSON.parse(asJson)).toEqual(PHONE_FOLD_CONFIG);
    expect(PHONE_FOLD_CONFIG.fold).toBeDefined();
  });
});

describe("the guide link", (): void => {
  it("goes to the phone-screens guide, in the site-relative form the home's links use", (): void => {
    expect(PHONE_GUIDE_HREF).toBe("/docs/phone-screens");
    expect(PHONE_LAYOUT_COPY.guideHref).toBe(PHONE_GUIDE_HREF);
    expect(docsPageByPath(PHONE_GUIDE_HREF)?.path).toBe(PHONE_GUIDE_HREF);
    expect(PHONE_LAYOUT_COPY.guideLabel).toBe("Fit a React layout on a phone screen");
  });
});
