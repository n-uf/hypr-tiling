import { describe, expect, it } from "@jest/globals";
import { docsPageByPath } from "./docs-pages";
import {
  PHONE_FOLD_CONFIG,
  PHONE_GESTURES,
  PHONE_GESTURES_COPY,
  PHONE_GUIDE_HREF,
  PHONE_LAYOUT_COPY,
  PHONE_SECTION_TITLE,
  phoneCopyTexts,
  phoneSectionText,
} from "./phone-view-copy";
import { paneContentMetrics } from "./pane-metrics";
import { phoneSectionExtraText } from "./phone-view-text";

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
    expect(PHONE_GESTURES_COPY.pageNote).toBe("Try it here: drag sideways with the mouse, or swipe with two fingers on a trackpad.");
  });

  it("keeps the claims to what the library does (workspace swipes are opt-in, the page stays still only when nothing scrolls, folding leaves the saved layout alone)", (): void => {
    const does = (id: string): string => PHONE_GESTURES.find((item) => item.id === id)?.does ?? "";
    expect(does("swipe-sideways")).toBe(
      "Brings in the folded pane on that side. With workspace swipes turned on, swiping past the last one changes workspace.",
    );
    expect(does("scroll-pane")).toBe(
      "Each pane scrolls on its own. When the page itself has nothing to scroll, it stays still.",
    );
    expect(PHONE_LAYOUT_COPY.paragraph).toBe(
      "You don't build a second layout for phones. When panes don't fit side by side, the ones you're using stay open and the others fold into thin strips at the edge. On a wider screen they open again. Folding never changes the layout you save.",
    );
  });

  // Add a finger gesture's name here when it is added to PHONE_GESTURES.
  it("lists the seven gestures that work today, each with a bold name and what it does", (): void => {
    expect(PHONE_GESTURES.map((item) => item.gesture)).toEqual([
      "Swipe sideways",
      "Tap a strip",
      "Hold a title bar",
      "Double-tap a title bar",
      "Swipe along the tabs",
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

describe("what each home copy and each pane footer counts", (): void => {
  it("the mobile copy has every line but the columns' click line", (): void => {
    const desktop: ReadonlyArray<string> = phoneCopyTexts("desktop");
    const mobile: ReadonlyArray<string> = phoneCopyTexts("mobile");
    expect(desktop.filter((text) => !mobile.includes(text))).toEqual([PHONE_GESTURES_COPY.pageNote]);
    expect(mobile.filter((text) => !desktop.includes(text))).toEqual([]);
  });

  it("the section's words for a footer leave out the click line", (): void => {
    const text: string = phoneSectionText();
    expect(text).not.toContain(PHONE_GESTURES_COPY.pageNote);
    expect(text).toContain(PHONE_LAYOUT_COPY.paragraph);
    expect(text).toContain(PHONE_GESTURES_COPY.heading);
  });

  it("a footer count grows by the section's words, and only where extra text is given", (): void => {
    const plain = paneContentMetrics("features");
    const extra = paneContentMetrics("features", phoneSectionText());
    expect(plain).not.toBeNull();
    expect(extra).not.toBeNull();
    expect(extra?.words).toBeGreaterThan((plain?.words ?? 0) + 60);
    // The count reads the words with runs of white space (the sample's indents) as one space.
    const added: number = phoneSectionText().replace(/\s+/g, " ").trim().length + 1;
    expect(extra?.chars).toBe((plain?.chars ?? 0) + added);
    expect(paneContentMetrics("features", "")).toEqual(plain);
    // No pane, no footer, extra words or not.
    expect(paneContentMetrics("no-such-pane", phoneSectionText())).toBeNull();
  });

  it("only the pane that shows the section counts it: Intro on a phone, Features on the desktop with the view off, none with it on", (): void => {
    expect(phoneSectionExtraText({ isMobile: true, phoneView: false })).toEqual({ intro: phoneSectionText() });
    expect(phoneSectionExtraText({ isMobile: false, phoneView: false })).toEqual({ features: phoneSectionText() });
    expect(phoneSectionExtraText({ isMobile: false, phoneView: true })).toEqual({});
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
