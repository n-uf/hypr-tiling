import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "@jest/globals";

// One swipe: the site draws swipes but never runs one of its own. Every sideways swipe on the home (Tiles, Read)
// is the library's, so the site's sources hold no touch listeners and none of the swipe's numbers. One file names the
// touch events to send them: the Phone view's mouse drag, which the library then takes as a finger's. It listens for
// none of them, and the swipe's numbers are the library's there too.

const SRC: string = __dirname;
const SENDS_TOUCHES: string = "phone-view-mouse-swipe.ts";
const TOUCH_EVENT: RegExp = /^touch(start|move|end|cancel)$/;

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
        const name: string = path.slice(SRC.length + 1);
        if (name === SENDS_TOUCHES && TOUCH_EVENT.test(word)) continue;
        found.push(`${name}: ${word}`);
      }
    }
    expect(found).toEqual([]);
  });

  it("the Phone view's mouse drag sends touches and listens for none", (): void => {
    const text = readFileSync(join(SRC, SENDS_TOUCHES), "utf8");
    expect(text).toMatch(/sendTouch\("touchstart"/);
    // All its touch words: comments, the events' type, the calls that send them and the look at which one is sent.
    const rest: string = text
      .replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")
      .replace(/^type TouchType = .*$/m, "")
      .replace(/sendTouch\("touch\w+"/g, "")
      .replace(/type === "touch\w+"/g, "");
    expect(rest).not.toMatch(/touch(start|move|end|cancel)/i);
  });
});
