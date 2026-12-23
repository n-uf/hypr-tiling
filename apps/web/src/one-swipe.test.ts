import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "@jest/globals";

// One swipe: the site draws swipes but never runs one of its own. Every sideways swipe on the home (Tiles, Read)
// is the library's, so the site's sources hold no touch listeners, no touch events and none of the swipe's numbers.
// The Phone view's mouse drag is @n-uf/phone-sim's: its frame decides that a drag is a swipe, and its motion sink hands
// it to the library's swipe.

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
  it("no touch events and no swipe numbers in its sources", (): void => {
    const found: string[] = [];
    for (const path of sources(SRC)) {
      const text = readFileSync(path, "utf8");
      for (const word of text.match(/\b(touchstart|touchmove|touchend|touchcancel|commitFraction|commitVelocityPxMs|thresholdPx|lockoutMs|flickRestMs|edgeZonePx|RUBBER_BAND|FLICK_MAX_IDLE_MS|decidePx|holdToSelectMs|minCommitPx|axisRatio|DECIDE_PX|HOLD_TO_SELECT_MS|MIN_COMMIT_PX)\b/g) ?? []) {
        found.push(`${path.slice(SRC.length + 1)}: ${word}`);
      }
    }
    expect(found).toEqual([]);
  });

  it("the Phone view's mouse drag is the frame's, handed to the library's swipe by its motion sink", (): void => {
    const text = readFileSync(join(SRC, "phone-view-text.tsx"), "utf8");
    expect(text).toMatch(/import \{[^}]*\bPhoneSim\b[^}]*\} from "@n-uf\/phone-sim\/react"/);
    expect(text).toMatch(/import \{[^}]*\bmotionSwipeSink\b[^}]*\} from "@n-uf\/phone-sim\/motion"/);
    expect(text).toMatch(/const SWIPE_SINK: MouseSwipeSink = motionSwipeSink\(\);/);
    expect(text).toMatch(/<PhoneSim\b[^>]*\bsink=\{phoneView \? SWIPE_SINK : null\}/);
  });

  it("no mouse swipe of the site's own beside it", (): void => {
    const paths: string[] = sources(SRC);
    expect(paths.filter((path) => /mouse-swipe/.test(path))).toEqual([]);
    expect(paths.filter((path) => /\bdispatchSwipeMouse\b|\bTouchEvent\b/.test(readFileSync(path, "utf8")))).toEqual([]);
  });
});
