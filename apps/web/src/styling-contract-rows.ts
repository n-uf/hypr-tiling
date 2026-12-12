// The docs page's styling-contract table: the same rows as the README's
// "Styling contract" (styling-contract-rows.test.ts compares them), which the
// library's own test ties to the properties its code reads.

export interface StylingVariableRow {
  readonly field: string;
  readonly name: string;
  readonly draws: string;
  readonly when: string;
  readonly fallback: string;
}

export const STYLING_VARIABLE_ROWS: ReadonlyArray<StylingVariableRow> = [
  {
    field: "swapColor",
    name: "--hpt-swap-color",
    draws: "the tint and the ⇄ label over the pane a held pane would swap with",
    when: 'a drag with dragPreview="indicator" (not with "snap")',
    fallback: "rgb(251 146 60)",
  },
  {
    field: "swipeGapColor",
    name: "--hpt-swipe-gap-color",
    draws: "the band between two workspaces",
    when: 'a workspace swipe under transition: "slide", with cues.between "gap" or "label"',
    fallback: "rgb(127 127 127 / 0.18)",
  },
  {
    field: "swipeChipColor",
    name: "--hpt-swipe-chip-color",
    draws: "the fill of the pill in the band that names the incoming workspace",
    when: 'as the band, with cues.between: "label"',
    fallback: "rgb(127 127 127 / 0.36)",
  },
  { field: "swipeChipText", name: "--hpt-swipe-chip-text", draws: "the pill's text", when: "as the pill", fallback: "currentColor" },
  {
    field: "swipeChipBorder",
    name: "--hpt-swipe-chip-border",
    draws: "the pill's border (a CSS border value)",
    when: "as the pill",
    fallback: "none",
  },
  { field: "swipeChipRadius", name: "--hpt-swipe-chip-radius", draws: "the pill's corners", when: "as the pill", fallback: "999px" },
  { field: "swipeChipFont", name: "--hpt-swipe-chip-font", draws: "the pill's font family", when: "as the pill", fallback: "inherit" },
  {
    field: "swipeChipTransform",
    name: "--hpt-swipe-chip-transform",
    draws: "the pill's text-transform",
    when: "as the pill",
    fallback: "none",
  },
  {
    field: "swipeChipTracking",
    name: "--hpt-swipe-chip-tracking",
    draws: "the pill's letter-spacing",
    when: "as the pill",
    fallback: "normal",
  },
  {
    field: "swipeCardSurface",
    name: "--hpt-swipe-card-surface",
    draws: "the background of the card that stands in for the incoming workspace",
    when: 'while a swipe is held, under transition: "slide" or "fade"',
    fallback: "the theme's pane surface",
  },
  {
    field: "swipeCardText",
    name: "--hpt-swipe-card-text",
    draws: "the card's text",
    when: "as the card",
    fallback: "the theme's light text over a built-in pane surface that swipeCardSurface doesn't replace, else the page's text colour",
  },
];
