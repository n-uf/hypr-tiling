import type { TilingLayoutConfig } from "@n-uf/hypr-tiling";
import { docsPageByPath } from "./docs-pages";

// The words beside the home's Phone view, and the "On a phone" section of the
// Features pane. One source, three places: the two columns in the gaps either
// side of the phone frame (`phone-view-text.tsx`, shown while the Phone view
// is on), the Features pane's section (shown whenever the columns are not, so
// a phone and a window narrower than the Phone view's switch read the same
// words), and the unit tests. Pure data: no React, so the tests read it
// as it is.
//
// Facts checked against the README, the package README and the docs guide:
// folding is off until `config.fold` is set; the open side is the focused one;
// folds come from the container's size and are never stored in the layout; a
// tap or a swipe opens a spine; past the last fold the same swipe carries on to
// the next workspace; a coarse pointer gets a 32 px divider hit area; a pane's
// vertical overscroll never reaches a page with nothing to scroll.

/** The title of the Features pane's section. */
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
    "You don't build a second layout for phones. When the screen is too narrow for two panes, the one you're using stays open and the others fold into thin strips at the edge. On a wider screen they open again. The layout you save never changes.",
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
 * The gestures that work today, in the order the list shows them. More are
 * being built: add each one here when it ships, and the columns, the Features
 * pane's section and the tests follow.
 */
export const PHONE_GESTURES: ReadonlyArray<PhoneGesture> = [
  {
    id: "swipe-sideways",
    gesture: "Swipe sideways",
    does: "Brings in the folded pane on that side. When none is left, you move to the next workspace.",
  },
  {
    id: "tap-strip",
    gesture: "Tap a strip",
    does: "Opens that pane.",
  },
  {
    id: "drag-divider",
    gesture: "Drag a divider",
    does: "Resizes the two panes beside it. The touch area is wider than the line you see.",
  },
  {
    id: "scroll-pane",
    gesture: "Scroll a pane",
    does: "Each pane scrolls on its own, and the page behind it stays still.",
  },
];

/** The second column: the gestures, and a line for a visitor who tries it here. */
export const PHONE_GESTURES_COPY = {
  heading: "Touch gestures in the phone layout",
  /** Shown beside the Phone view only: it is about the frame on this page, not about a phone. */
  pageNote: "On this page, click a strip to open its pane.",
} as const;

/** Every line of words the columns and the section show, as plain text. */
export function phoneCopyTexts(): ReadonlyArray<string> {
  return [
    PHONE_SECTION_TITLE,
    PHONE_LAYOUT_COPY.heading,
    PHONE_LAYOUT_COPY.paragraph,
    PHONE_LAYOUT_COPY.turnOnHeading,
    PHONE_LAYOUT_COPY.sample,
    PHONE_LAYOUT_COPY.offNote,
    PHONE_LAYOUT_COPY.guideLabel,
    PHONE_GESTURES_COPY.heading,
    PHONE_GESTURES_COPY.pageNote,
    ...PHONE_GESTURES.flatMap((item): ReadonlyArray<string> => [item.gesture, item.does]),
  ];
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
 * The lines of {@link phoneCopyTexts} the built home HTML does not carry. The
 * prerender fails the build on any: the words must be in the HTML of `/`, not
 * made on a click.
 */
export function missingPhoneCopy(html: string): ReadonlyArray<string> {
  return phoneCopyTexts().filter((text): boolean => !html.includes(escapeForHtml(text)));
}
