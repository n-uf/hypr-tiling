import type { TilingLayoutConfig } from "@n-uf/hypr-tiling";
import { docsPageByPath } from "./docs-pages";

// The words beside the home's Phone view, and the "On a phone" section. One
// source, three places: the two columns in the gaps either side of the phone
// frame (`phone-view-text.tsx`, shown while the Phone view is on), the section
// (the Intro pane on a phone, the Features pane on the desktop home with the
// view off, so every screen reads the same words once), and the unit tests.
// Pure data: no React, so the tests read it as it is.
//
// Facts checked against the README, the package README and the docs guide:
// folding is off until `config.fold` is set; the open side is the focused one;
// folds come from the container's size and are never stored in the layout; a
// tap or a swipe opens a spine; past the last fold the same swipe carries on to
// the next workspace; a coarse pointer gets a 32 px divider hit area; a pane's
// vertical overscroll never reaches a page with nothing to scroll.

/** The title of the "On a phone" section. */
export const PHONE_SECTION_TITLE: string = "On a phone";

/** The guide the section links to: found in the docs registry, so a renamed or removed guide fails the build. */
export const PHONE_GUIDE_SLUG: string = "phone-screens";

function phoneGuidePath(): string {
  const page = docsPageByPath(`/docs/${PHONE_GUIDE_SLUG}`);
  if (page === undefined) {
    throw new Error(`phone-view-copy: the docs guide /docs/${PHONE_GUIDE_SLUG} is not in docs-pages.ts`);
  }
  return page.path;
}

/** The guide's path in the form every home link uses: site-relative, no trailing slash. */
export const PHONE_GUIDE_HREF: string = phoneGuidePath();

/**
 * The config the sample shows, as a value: the type check holds it to
 * `TilingLayoutConfig`, and the test holds the sample's text to it.
 */
export const PHONE_FOLD_CONFIG: TilingLayoutConfig = {
  gapPx: 8,
  minPaneSizePx: 120,
  handleSizePx: 6,
  fold: { minPanePx: 240 },
};

/** The first column: what the layout does, and how to turn it on. */
export const PHONE_LAYOUT_COPY = {
  heading: "A React mobile layout from the same tree",
  paragraph:
    "You don't build a second layout for phones. When panes don't fit side by side, the ones you're using stay open and the others fold into thin strips at the edge. On a wider screen they open again. Folding never changes the layout you save.",
  turnOnHeading: "Turn it on",
  // At most 6 lines; `PHONE_FOLD_CONFIG` is the same object.
  sample: [
    "config={{",
    "  gapPx: 8,",
    "  minPaneSizePx: 120,",
    "  handleSizePx: 6,",
    "  fold: { minPanePx: 240 },",
    "}}",
  ].join("\n"),
  offNote: "Folding is off until you set it.",
  guideLabel: "Fit a React layout on a phone screen",
  guideHref: PHONE_GUIDE_HREF,
} as const;

/** One touch gesture the phone layout answers today. */
export interface PhoneGesture {
  readonly id: string;
  /** What the visitor does, shown in bold. */
  readonly gesture: string;
  /** What it does. */
  readonly does: string;
}

/**
 * The gestures that work today, in the order the list shows them. Finger
 * gestures only: this list also shows on a phone. Add each one here when it
 * ships, and its name to the list in `phone-view-copy.test.ts`. What a mouse or
 * trackpad does in the Phone view goes in `PHONE_GESTURES_COPY.pageNote`.
 */
export const PHONE_GESTURES: ReadonlyArray<PhoneGesture> = [
  {
    id: "swipe-sideways",
    gesture: "Swipe sideways",
    does: "Brings in the folded pane on that side. With workspace swipes turned on, swiping past the last one changes workspace.",
  },
  {
    id: "tap-strip",
    gesture: "Tap a strip",
    does: "Opens that pane.",
  },
  {
    id: "hold-title-bar",
    gesture: "Hold a title bar",
    does: "Picks the pane up, so you can move it. Hold it over a strip to open that pane.",
  },
  {
    id: "double-tap-title-bar",
    gesture: "Double-tap a title bar",
    does: "Fills the layout with that pane, if you turn it on. Again to go back.",
  },
  {
    id: "swipe-tabs",
    gesture: "Swipe along the tabs",
    does: "Switches between grouped panes, if you turn it on.",
  },
  {
    id: "drag-divider",
    gesture: "Drag a divider",
    does: "Resizes the two panes beside it. The touch area is wider than the line you see.",
  },
  {
    id: "scroll-pane",
    gesture: "Scroll a pane",
    does: "Each pane scrolls on its own. When the page itself has nothing to scroll, it stays still.",
  },
];

/** The second column: the gestures, and a line for a visitor who tries it here. */
export const PHONE_GESTURES_COPY = {
  heading: "Touch gestures in the phone layout",
  /** Shown beside the Phone view only: it is about the mouse on this page, not about a phone. */
  pageNote: "Try it here: drag sideways with the mouse, or swipe with two fingers on a trackpad.",
} as const;

/** The home copy a line of words is checked in: the desktop home, or the phone's. */
export type PhoneCopyHome = "desktop" | "mobile";

/**
 * Every line of words one home copy carries, as plain text. The desktop copy
 * has all of them; the mobile copy has no columns, so it lacks `pageNote` and
 * nothing else.
 */
export function phoneCopyTexts(home: PhoneCopyHome = "desktop"): ReadonlyArray<string> {
  return [
    PHONE_SECTION_TITLE,
    PHONE_LAYOUT_COPY.heading,
    PHONE_LAYOUT_COPY.paragraph,
    PHONE_LAYOUT_COPY.turnOnHeading,
    PHONE_LAYOUT_COPY.sample,
    PHONE_LAYOUT_COPY.offNote,
    PHONE_LAYOUT_COPY.guideLabel,
    PHONE_GESTURES_COPY.heading,
    ...(home === "desktop" ? [PHONE_GESTURES_COPY.pageNote] : []),
    ...PHONE_GESTURES.flatMap((item): ReadonlyArray<string> => [item.gesture, item.does]),
  ];
}

/**
 * The words of the "On a phone" section, for a pane footer's read-time and
 * word count: all of them except `pageNote`, which only the columns show.
 */
export function phoneSectionText(): string {
  return phoneCopyTexts("mobile").join(" ");
}

/** Text as React writes it into server HTML. */
export function escapeForHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

/**
 * The lines of {@link phoneCopyTexts} one home copy's HTML does not carry (the
 * desktop copy by default).
 */
export function missingPhoneCopy(html: string, home: PhoneCopyHome = "desktop"): ReadonlyArray<string> {
  return phoneCopyTexts(home).filter((text): boolean => !html.includes(escapeForHtml(text)));
}

const COPY_MARK: string = 'data-home-first-paint="';

/**
 * What is wrong with the built HTML of `/`, one line each; none when it is
 * sound. Each home copy is checked on its own (the prerender joins the desktop
 * copy and the mobile copy, each `<main>` marked `data-home-first-paint`): the
 * desktop copy carries every line, the Phone view's two columns and the
 * section once (in Features); the mobile copy carries every line but the
 * columns' `pageNote`, no column and the section once (in Intro); neither
 * carries the frame's status bar, which is decoration. The prerender fails the
 * build on any.
 */
export function phoneCopyProblems(html: string): ReadonlyArray<string> {
  const copies: ReadonlyArray<string> = html.split(COPY_MARK).slice(1);
  const found: Record<string, string> = {};
  for (const copy of copies) {
    found[copy.slice(0, copy.indexOf('"'))] = copy;
  }
  const problems: Array<string> = [];
  for (const home of ["desktop", "mobile"] as const) {
    const copy: string | undefined = found[home];
    if (copy === undefined) {
      problems.push(`the ${home} home copy is missing`);
      continue;
    }
    for (const text of missingPhoneCopy(copy, home)) {
      problems.push(`the ${home} home copy lacks: ${text}`);
    }
    const columns: number = copy.split("data-phone-view-column=").length - 1;
    const wantColumns: number = home === "desktop" ? 2 : 0;
    if (columns !== wantColumns) {
      problems.push(`the ${home} home copy has ${columns} Phone view column(s), not ${wantColumns}`);
    }
    const sections: number = copy.split("data-phone-section=").length - 1;
    if (sections !== 1) {
      problems.push(`the ${home} home copy has ${sections} "On a phone" section(s), not 1`);
    }
    if (copy.includes("data-phone-status-bar")) {
      problems.push(`the ${home} home copy has the phone frame's status bar`);
    }
  }
  return problems;
}
