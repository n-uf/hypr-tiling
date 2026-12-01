/**
 * One copy of the swipe's drawing. The hatch an end cue draws is written once, in the library; the site draws no
 * workspace swipe of its own (no easing curve, no Web Animations, no sideways transform except its tab strip's tick,
 * which is its own drawing).
 */
import { describe, expect, it } from "@jest/globals";
import * as fs from "node:fs";
import * as path from "node:path";

const PACKAGE: string = path.resolve(__dirname, "..");
const SITE_SOURCE: string = path.resolve(__dirname, "../../../apps/web/src");

/** Source files under `dir`, generated files left out. */
function sources(dir: string): string[] {
  const found: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full: string = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "__tests__" || entry.name === "dist") continue;
      found.push(...sources(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) && !/generated/.test(entry.name)) {
      found.push(full);
    }
  }
  return found;
}

function filesContaining(files: ReadonlyArray<string>, needle: string): string[] {
  return files
    .filter((file: string): boolean => fs.readFileSync(file, "utf8").includes(needle))
    .map((file: string): string => path.relative(path.resolve(__dirname, "../../.."), file));
}

const HATCH: string = "repeating-linear-gradient(135deg";

describe("one copy of the swipe's drawing", () => {
  const library: string[] = [...sources(path.join(PACKAGE, "react")), ...sources(path.join(PACKAGE, "engine"))];
  const site: string[] = fs.existsSync(SITE_SOURCE) ? sources(SITE_SOURCE) : [];

  it("the end cue's hatch is written once, in the library", () => {
    const count: number = library.reduce(
      (sum: number, file: string): number => sum + fs.readFileSync(file, "utf8").split(HATCH).length - 1,
      0,
    );
    expect(count).toBe(1);
  });

  it("the site draws no swipe of its own", () => {
    expect(site.length).toBeGreaterThan(0);
    expect(filesContaining(site, HATCH)).toEqual([]);
    expect(filesContaining(site, "cubic-bezier(")).toEqual([]);
    expect(filesContaining(site, ".animate(")).toEqual([]);
    // The tab strip's position tick is the site's own drawing (a host setting, not the swipe).
    expect(filesContaining(site, "translateX(")).toEqual(["apps/web/src/home-workspace-tabs.tsx"]);
  });
});
