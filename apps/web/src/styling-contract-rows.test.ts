import { describe, expect, it } from "@jest/globals";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { STYLING_VARIABLE_ROWS, type StylingVariableRow } from "./styling-contract-rows";

// The docs page's styling-contract table says what the README's says: the same
// fields, custom properties and defaults, in the same order. The library's own
// test (packages/hypr-tiling/__tests__/styling-contract.test.ts) ties the README
// to the properties its code reads, so this closes the chain to the site.

const README: string = readFileSync(join(__dirname, "../../../packages/hypr-tiling/README.md"), "utf8");

/** The README's contract table rows, every cell without Markdown code ticks. */
function readmeRows(): ReadonlyArray<ReadonlyArray<string>> {
  const start: number = README.indexOf("\n## Styling contract");
  expect(start).toBeGreaterThan(-1);
  const end: number = README.indexOf("\n## ", start + 1);
  const section: string = README.slice(start, end === -1 ? undefined : end);
  const rows: Array<ReadonlyArray<string>> = [];
  for (const line of section.split("\n")) {
    // | field | property | draws | when | default |
    const cells: string[] = line.split("|").map((cell: string): string => cell.trim().replaceAll("`", ""));
    if (cells.length === 7 && cells[2]?.startsWith("--hpt-")) rows.push(cells.slice(1, 6));
  }
  return rows;
}

describe("the docs page's styling contract", () => {
  it("lists the README's rows, cell for cell: field, property, what draws, when it shows, default", () => {
    const fromReadme = readmeRows();
    expect(fromReadme.length).toBeGreaterThanOrEqual(11);
    expect(
      STYLING_VARIABLE_ROWS.map((row: StylingVariableRow): ReadonlyArray<string> => [
        row.field,
        row.name,
        row.draws,
        row.when,
        row.fallback,
      ]),
    ).toEqual(fromReadme);
  });
});
