import { describe, expect, it } from "@jest/globals";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  changelogInlinesText,
  parseChangelog,
  releaseLead,
  type ChangelogBlock,
  type ChangelogRelease,
} from "./changelog-reader";

function onlyRelease(markdown: string): ChangelogRelease {
  const { releases } = parseChangelog(markdown);
  expect(releases).toHaveLength(1);
  const [release] = releases;
  if (release === undefined) {
    throw new Error("no release");
  }
  return release;
}

const kinds = (release: ChangelogRelease): ReadonlyArray<string> =>
  release.blocks.map((block: ChangelogBlock): string => block.kind);

describe("the changelog reader", () => {
  it("a table-first entry: the table is a block of its own, the lead is the prose after it", () => {
    const release = onlyRelease(
      [
        "## Unreleased",
        "",
        "| Before | Now |",
        "|---|:---:|",
        "| `wheelSwipe: { …config }` | `wheelSwipe: true` |",
        "| `TilingWorkspaceSwipeOutcome` | removed: `\"commit\" \\| \"cancel\"` |",
        "",
        "Opening a folded pane and changing workspace are one swipe.",
      ].join("\n"),
    );
    expect(kinds(release)).toEqual(["table", "paragraph"]);
    expect(releaseLead(release)).toBe("Opening a folded pane and changing workspace are one swipe.");
    const table = release.blocks[0];
    if (table?.kind !== "table") {
      throw new Error("not a table");
    }
    expect(table.header.map(changelogInlinesText)).toEqual(["Before", "Now"]);
    expect(table.rows.map((row) => row.map(changelogInlinesText))).toEqual([
      ["wheelSwipe: { …config }", "wheelSwipe: true"],
      ["TilingWorkspaceSwipeOutcome", 'removed: "commit" | "cancel"'],
    ]);
  });

  it("an entry with only a table and a list has a list item as its lead, never the table", () => {
    const release = onlyRelease(
      ["## 1.0.0 — 2026-01-01", "", "| a | b |", "|---|---|", "| 1 | 2 |", "", "- **Moved**: the swipe."].join("\n"),
    );
    expect(kinds(release)).toEqual(["table", "list"]);
    expect(releaseLead(release)).toBe("Moved: the swipe.");
  });

  it("fenced code is a block of its own and never the lead", () => {
    const release = onlyRelease(
      ["## Unreleased", "", "```ts", "| not | a table |", "const a = 1;", "```", "", "The lead."].join("\n"),
    );
    expect(kinds(release)).toEqual(["code", "paragraph"]);
    expect(release.blocks[0]).toEqual({ kind: "code", lang: "ts", text: "| not | a table |\nconst a = 1;" });
    expect(releaseLead(release)).toBe("The lead.");
  });

  it("numbered items are a numbered list, not paragraphs", () => {
    const release = onlyRelease(
      ["## Unreleased", "", "1. scroll first;", "2. else the fold;", "- a plain item", "", "The lead."].join("\n"),
    );
    expect(kinds(release)).toEqual(["list", "list", "paragraph"]);
    const [numbered, plain] = release.blocks;
    expect(numbered?.kind === "list" && numbered.ordered).toBe(true);
    expect(plain?.kind === "list" && plain.ordered).toBe(false);
    expect(releaseLead(release)).toBe("The lead.");
  });

  it("a table starts at a row with its leading pipe; cells keep an escaped pipe and may be empty", () => {
    const release = onlyRelease(["## Unreleased", "", "a | b", "|---|---|", "| x \\| | |"].join("\n"));
    expect(kinds(release)).toEqual(["paragraph", "paragraph"]);
    const table = onlyRelease(["## Unreleased", "", "| a | b |", "|---|---|", "| x \\| | |", "| y | z \\|"].join("\n"))
      .blocks[0];
    if (table?.kind !== "table") {
      throw new Error("not a table");
    }
    expect(table.rows.map((row) => row.map(changelogInlinesText))).toEqual([
      ["x |", ""],
      ["y", "z |"],
    ]);
  });

  it("rows starting with a pipe but no delimiter row stay prose", () => {
    const release = onlyRelease(["## Unreleased", "", "| one | two |", "| three |"].join("\n"));
    expect(kinds(release)).toEqual(["paragraph"]);
  });

  it("the package's CHANGELOG: every lead is prose, and Unreleased opens with one", () => {
    const markdown: string = readFileSync(join(__dirname, "../../../packages/hypr-tiling/CHANGELOG.md"), "utf8");
    const { releases } = parseChangelog(markdown);
    expect(releases.length).toBeGreaterThan(1);
    for (const release of releases) {
      const lead: string = releaseLead(release);
      expect(lead).not.toBe("");
      expect(lead).not.toMatch(/^\||\|\s*-{3}|```/);
    }
    const unreleased = releases.find((release: ChangelogRelease): boolean => release.versionLabel === "Unreleased");
    if (unreleased !== undefined) {
      expect(unreleased.blocks[0]?.kind).toBe("paragraph");
    }
  });
});
