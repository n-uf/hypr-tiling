import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "@jest/globals";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  styleVariableEntries,
  styleVariableRef,
  TILING_CLASS_LITERAL_VARIABLES,
  TILING_LIBRARY_WRITTEN_VARIABLE_PREFIXES,
  TILING_STYLE_VARIABLES,
  type TilingStyleVariableValues,
} from "../engine/style-variables";
import { tilingStyleVariables } from "../react/style-variables";

// The styling contract. The CSS custom properties a host sets are listed once, with their defaults, in
// engine/style-variables.ts, typed by `TilingStyleVariableValues` and written in the README's "Styling contract".
//
// - The scan: the library's code (react/**, engine/** and the three entry files), with comments stripped and the map
//   file left out, spells no `--hpt-` name except the ones the library writes itself. A mapped name spelled anywhere
//   else is a second copy and fails too.
// - Every mapped property is read through the map, and a render test asserts its emitted `var()` (the swap mark in
//   swap-preview-renderer.test.tsx, the band, pill and card in workspace-swipe-cues.test.tsx).
// - The README's table has one row per field, with its property and its default.
// The site's docs page is checked against the README by the site's own test (apps/web/src/styling-contract-rows.test.ts).

const PACKAGE: string = join(__dirname, "..");
const HOME: string = join(PACKAGE, "engine/style-variables.ts");
const README: string = join(PACKAGE, "README.md");
const RENDER_TESTS: ReadonlyArray<string> = [
  join(__dirname, "swap-preview-renderer.test.tsx"),
  join(__dirname, "workspace-swipe-cues.test.tsx"),
];

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path: string = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sources(path));
    else if (/\.tsx?$/.test(name) && !name.endsWith(".d.ts")) out.push(path);
  }
  return out;
}

/** The code of a source file with its comments removed (block and line comments; strings are kept). */
function codeOf(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
}

const KEYS: ReadonlyArray<keyof TilingStyleVariableValues> = Object.keys(TILING_STYLE_VARIABLES) as Array<
  keyof TilingStyleVariableValues
>;
const LIBRARY_SOURCES: ReadonlyArray<string> = [
  ...sources(join(PACKAGE, "react")),
  ...sources(join(PACKAGE, "engine")),
  join(PACKAGE, "index.ts"),
  join(PACKAGE, "engine.ts"),
  join(PACKAGE, "devtools.ts"),
].filter((file) => file !== HOME);
const CODE: string = LIBRARY_SOURCES.map((file) => codeOf(readFileSync(file, "utf8"))).join("\n");

function isLibraryWritten(name: string): boolean {
  // A class-literal variable matches by its exact name; a written one by its prefix.
  return (
    TILING_CLASS_LITERAL_VARIABLES.includes(name as `--hpt-${string}`) ||
    TILING_LIBRARY_WRITTEN_VARIABLE_PREFIXES.some((prefix) => name.startsWith(prefix))
  );
}

describe("styling contract", () => {
  it("the library's code spells no --hpt- name except the ones it writes itself", () => {
    expect(LIBRARY_SOURCES.length).toBeGreaterThan(20);
    const strays: string[] = [];
    let written: number = 0;
    for (const file of LIBRARY_SOURCES) {
      // Full names only: a name ends at a character that cannot continue it.
      for (const match of codeOf(readFileSync(file, "utf8")).matchAll(/--hpt-[a-z0-9-]*[a-z0-9](?![a-z0-9-])/g)) {
        if (isLibraryWritten(match[0])) written += 1;
        else strays.push(`${relative(PACKAGE, file)}: ${match[0]}`);
      }
    }
    expect(strays).toEqual([]);
    // The scan sees the strips' and the dividers' own properties, so it reads real code.
    expect(written).toBeGreaterThanOrEqual(23);
  });

  it("every mapped property is read through the map", () => {
    const unread: string[] = KEYS.filter(
      (key) => !CODE.includes(`styleVariableRef("${key}")`) && !CODE.includes(`TILING_STYLE_VARIABLES.${key}.`),
    );
    expect(unread).toEqual([]);
  });

  it("a render test asserts every mapped property's emitted var()", () => {
    const tests: string = RENDER_TESTS.map((file) => readFileSync(file, "utf8")).join("\n");
    const unasserted: string[] = KEYS.filter((key) => !tests.includes(styleVariableRef(key)));
    expect(unasserted).toEqual([]);
  });

  it("the README's table has a row per field, with its property and its default", () => {
    const readme: string = readFileSync(README, "utf8");
    const start: number = readme.indexOf("\n## Styling contract");
    expect(start).toBeGreaterThan(-1);
    const end: number = readme.indexOf("\n## ", start + 1);
    const rows: string[] = readme
      .slice(start, end === -1 ? undefined : end)
      .split("\n")
      .filter((line) => line.startsWith("| `"));
    expect(rows).toHaveLength(KEYS.length);
    for (const [index, key] of KEYS.entries()) {
      const { name, fallback } = TILING_STYLE_VARIABLES[key];
      const cells: string[] = rows[index]!.split("|").map((cell) => cell.trim());
      expect(cells[1]).toBe(`\`${key}\``);
      expect(cells[2]).toBe(`\`${name}\``);
      // A default in code is quoted as code; a theme fallback is said in words.
      if (fallback != null) expect(cells[5]).toBe(`\`${fallback}\``);
      else expect(cells[5]).toMatch(/^the theme's /);
    }
  });

  it("names are unique and carry the library's prefix", () => {
    const names: Set<string> = new Set(KEYS.map((key) => TILING_STYLE_VARIABLES[key].name));
    expect(names.size).toBe(KEYS.length);
    for (const name of names) {
      expect(name.startsWith("--hpt-")).toBe(true);
      expect(isLibraryWritten(name)).toBe(false);
    }
  });
});

describe("tilingStyleVariables", () => {
  it("sets each given field under its property and leaves unset and empty fields out", () => {
    expect(tilingStyleVariables({ swipeChipColor: "#ecfeff" })).toEqual({ "--hpt-swipe-chip-color": "#ecfeff" });
    expect(tilingStyleVariables({ swipeChipColor: "#ecfeff", swapColor: "red" })).toEqual({
      "--hpt-swipe-chip-color": "#ecfeff",
      "--hpt-swap-color": "red",
    });
    expect(tilingStyleVariables({})).toEqual({});
    expect(styleVariableEntries({ swipeCardText: undefined, swipeCardSurface: "" })).toEqual({});
  });

  it("round-trips every field through an inline style", () => {
    const all: Required<TilingStyleVariableValues> = Object.fromEntries(
      KEYS.map((key, index) => [key, `v${index}`]),
    ) as Required<TilingStyleVariableValues>;
    const html: string = renderToStaticMarkup(React.createElement("div", { style: tilingStyleVariables(all) }));
    for (const [index, key] of KEYS.entries()) {
      expect(html).toContain(`${TILING_STYLE_VARIABLES[key].name}:v${index}`);
    }
  });

  it("a mistyped field is a type error", () => {
    // @ts-expect-error: `swipeChipColour` is not a field (the package's typecheck covers this file).
    const style = tilingStyleVariables({ swipeChipColour: "#ecfeff" });
    expect(style).toEqual({});
  });

  it("reads fall back to the documented default, or to the theme when there is none", () => {
    expect(styleVariableRef("swapColor")).toBe("var(--hpt-swap-color, rgb(251 146 60))");
    expect(styleVariableRef("swipeCardSurface")).toBe("var(--hpt-swipe-card-surface)");
  });
});
