import { describe, expect, it } from "@jest/globals";
import {
  defaultPaneShortLabel,
  formatPaneShortLabel,
  type PaneShortCause,
  type PaneShortLabelEvent,
} from "../engine/pane-short";
import type { TilingPaneShortEvent } from "../engine/types";

const CAUSES: ReadonlyArray<PaneShortCause> = ["expand", "drop", "fit-to-content"];
const APPLIED_VALUES: ReadonlyArray<boolean> = [false, true];
const DIMENSIONS: ReadonlyArray<"width" | "height"> = ["width", "height"];
const TITLES: ReadonlyArray<readonly [string | null, string]> = [
  [null, "this pane"],
  ["", "this pane"],
  ["   ", "this pane"],
  ["\t\n", "this pane"],
  ["Logs", "Logs"],
  [" Console ", " Console "],
];

function expectedSentence(
  cause: PaneShortCause,
  applied: boolean,
  dimension: "width" | "height",
  name: string,
): string {
  switch (cause) {
    case "drop":
      return `Not enough ${dimension} for ${name} here.`;
    case "fit-to-content":
      return `Not enough ${dimension} for ${name}.`;
    case "expand":
      return applied ? `${name} opened smaller than it needs.` : `Not enough ${dimension} to open ${name}.`;
  }
}

describe("pane-short exhaustive sentence formatting", () => {
  it("formats every cause x applied x dimension x title combination cleanly with no pixel numbers", () => {
    let checked = 0;

    for (const cause of CAUSES) {
      for (const applied of APPLIED_VALUES) {
        for (const dimension of DIMENSIONS) {
          for (const [title, expectedName] of TITLES) {
            const event: PaneShortLabelEvent = {
              cause,
              applied,
              short: { dimension },
            };
            const actual: string = formatPaneShortLabel(event, title);
            const expected: string = expectedSentence(cause, applied, dimension, expectedName);

            expect(actual).toBe(expected);
            expect(actual).not.toMatch(/\d/);
            expect(actual).not.toMatch(/\bpx\b/i);

            if (cause === "expand" || cause === "drop") {
              const publicEvent: TilingPaneShortEvent = {
                cause,
                leafId: "l-1",
                applied,
                short: {
                  code: "fit",
                  pane: "tile-1",
                  dimension,
                  needs: 120,
                  gets: 80,
                },
              };
              expect(defaultPaneShortLabel(publicEvent, title)).toBe(expected);
            }

            checked++;
          }
        }
      }
    }

    expect(checked).toBe(CAUSES.length * APPLIED_VALUES.length * DIMENSIONS.length * TITLES.length);
    expect(checked).toBe(72);
  });
});
