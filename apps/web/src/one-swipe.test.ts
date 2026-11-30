import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "@jest/globals";

// One swipe: the site draws swipes but never runs one of its own. Every sideways swipe on the home (Tiles, Read)
// is the library's, so the site's sources hold no touch listeners and none of the swipe's numbers.

const SRC: string = __dirname;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name: string): string[] => {
    const path = join(dir, name);
    // The API reference is the library's own words, generated from its reports.
    if (statSync(path).isDirectory()) return name === "api-reference" ? [] : sources(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.endsWith(".generated.ts") ? [path] : [];
  });
}

describe("the site runs no swipe of its own", (): void => {
  it("no touch listeners and no swipe numbers in its sources", (): void => {
    const found: string[] = [];
    for (const path of sources(SRC)) {
      const text = readFileSync(path, "utf8");
      for (const word of text.match(/\b(touchstart|touchmove|touchend|touchcancel|commitFraction|commitVelocityPxMs|thresholdPx|lockoutMs|flickRestMs|edgeZonePx|RUBBER_BAND|FLICK_MAX_IDLE_MS)\b/g) ?? []) {
        found.push(`${path.slice(SRC.length + 1)}: ${word}`);
      }
    }
    expect(found).toEqual([]);
  });
});
