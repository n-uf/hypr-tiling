import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "@jest/globals";

// One source for the command gates: `resolveCommandGates` (engine/commands.ts) is the only place that writes the
// capability-to-gate mapping. Any other source, in the library or on its site, that builds an object with three or
// more gate keys (a value, a shorthand or a quoted key; a `: boolean` type member or a literal true/false does not
// count) is a copy, and copies drift. The site's generated API reference is scanned too, so a TSDoc recipe counts.

const PACKAGE: string = join(__dirname, "..");
const SITE_SRC: string = join(PACKAGE, "../../apps/web/src");
const HOME: string = join(PACKAGE, "engine/commands.ts");

const GATE_KEYS: ReadonlyArray<string> = [
  "maximizeEnabled",
  "paneSwitchingEnabled",
  "focusEnabled",
  "rearrangeEnabled",
  "sizingEnabled",
  "acquireSpaceEnabled",
  "collapseEnabled",
  "resizeEnabled",
  "layoutEnabled",
  "groupingEnabled",
  "workspacesEnabled",
];

const SKIP_DIRS: ReadonlySet<string> = new Set(["node_modules", "dist", "__tests__", "_agent", "etc", "coverage"]);

function sources(dir: string): string[] {
  if (!existsSync(dir)) {
    return [];
  }
  return readdirSync(dir).flatMap((name: string): string[] => {
    const path: string = join(dir, name);
    if (statSync(path).isDirectory()) {
      return SKIP_DIRS.has(name) ? [] : sources(path);
    }
    return /\.(ts|tsx|md|mdx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** How many times `key` is written as an object key: `key: value`, `"key": value`, or shorthand `{ key,` / `, key }`. */
function keyWrites(text: string, key: string): number {
  const valued = new RegExp(`(?<![.\\w])["']?${key}["']?\\s*:\\s*(?!boolean\\b|true\\b|false\\b)[^\\s]`, "g");
  const shorthand = new RegExp(`[{,]\\s*${key}\\s*(?=[,}])`, "g");
  return (text.match(valued)?.length ?? 0) + (text.match(shorthand)?.length ?? 0);
}

/** The gate keys a file writes as object keys. */
function gateKeysWritten(text: string): ReadonlyArray<string> {
  return GATE_KEYS.filter((key: string): boolean => keyWrites(text, key) > 0);
}

describe("the command gates have one source", (): void => {
  it("the detector sees a copy in every form it can be written", (): void => {
    expect(gateKeysWritten("({ maximizeEnabled: caps.maximize.enable, focusEnabled: caps.focus, layoutEnabled: x })")).toHaveLength(3);
    expect(gateKeysWritten("({ maximizeEnabled, focusEnabled, layoutEnabled })")).toHaveLength(3);
    expect(gateKeysWritten(`{ "maximizeEnabled": a, "focusEnabled": b, "layoutEnabled": c }`)).toHaveLength(3);
    // Not copies: type members, literal guards, reads.
    expect(gateKeysWritten("interface X { maximizeEnabled: boolean; focusEnabled: boolean; layoutEnabled: boolean }")).toHaveLength(0);
    expect(gateKeysWritten("{ maximizeEnabled: false, focusEnabled: true, layoutEnabled: false }")).toHaveLength(0);
    expect(gateKeysWritten("[g.maximizeEnabled, g.focusEnabled, g.layoutEnabled]")).toHaveLength(0);
  });

  it("resolveCommandGates writes every gate once", (): void => {
    const text: string = readFileSync(HOME, "utf8");
    for (const key of GATE_KEYS) {
      expect([key, keyWrites(text, key)]).toEqual([key, 1]);
    }
  });

  it("no other library or site source writes three or more gate keys", (): void => {
    const copies: string[] = [];
    for (const path of [...sources(PACKAGE), ...sources(SITE_SRC)]) {
      if (path === HOME) {
        continue;
      }
      const written: ReadonlyArray<string> = gateKeysWritten(readFileSync(path, "utf8"));
      if (written.length >= 3) {
        copies.push(`${relative(join(PACKAGE, "../.."), path)}: ${written.join(", ")}`);
      }
    }
    expect(copies).toEqual([]);
  });
});
