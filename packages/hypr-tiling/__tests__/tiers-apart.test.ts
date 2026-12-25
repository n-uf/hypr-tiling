/**
 * The tiers stay apart: hypr-tiling's API shows its own words and re-exports nothing of the libraries under it. No
 * name exported by `@n-uf/motion` or `@n-uf/placement` appears as an export, or in a signature, of the API reports.
 */
import { describe, expect, it } from "@jest/globals";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as motion from "@n-uf/motion";
import * as motionBrowser from "@n-uf/motion/browser";
import * as motionGestures from "@n-uf/motion/gestures";
import * as placement from "@n-uf/placement";
import * as placementTiling from "@n-uf/placement/tiling";

const REPORTS: ReadonlyArray<string> = [
  "hypr-tiling.api.md",
  "hypr-tiling.engine.api.md",
  "hypr-tiling.devtools.api.md",
  "hypr-tiling.dom.api.md",
  "hypr-tiling.workspaces.api.md",
  "hypr-tiling.themes.api.md",
];

/**
 * Explicit SPI boundary types referenced by `./engine` (`SpaceDriver` over `@n-uf/placement/solver`,
 * `createTilingController` over `@n-uf/motion/clock`, and the two legacy drag-preview types) and `./dom`
 * (`TilingMountOptions.clock` over `@n-uf/motion/clock`). Every other entry (`.`, `./devtools`, `./workspaces`,
 * `./themes`) names zero `@n-uf/motion` or `@n-uf/placement` imports.
 */
const KNOWN: ReadonlySet<string> = new Set([
  "hypr-tiling.engine.api.md: import { TilingHeld } from '@n-uf/placement/tiling';",
  "hypr-tiling.engine.api.md: import { TilingMark } from '@n-uf/placement/tiling';",
  "hypr-tiling.engine.api.md: import { PlacementLayout } from '@n-uf/placement/solver';",
  "hypr-tiling.engine.api.md: import { PlacementRefusal } from '@n-uf/placement/solver';",
  "hypr-tiling.engine.api.md: import { PlacementSolver } from '@n-uf/placement/solver';",
  "hypr-tiling.engine.api.md: import { PlacementStack } from '@n-uf/placement/solver';",
  "hypr-tiling.engine.api.md: import { ClockPort } from '@n-uf/motion/clock';",
  "hypr-tiling.engine.api.md: import { FrameLoop } from '@n-uf/motion/clock';",
  "hypr-tiling.dom.api.md: import { ClockPort } from '@n-uf/motion/clock';",
]);

describe("hypr-tiling's API and the tiers under it", () => {
  it("names nothing motion or placement exports", () => {
    const lower: ReadonlySet<string> = new Set(
      [motion, motionBrowser, motionGestures, placement, placementTiling].flatMap((entry: object): string[] => Object.keys(entry)),
    );
    expect(lower.size).toBeGreaterThan(50);
    const found: string[] = [];
    for (const report of REPORTS) {
      const text = readFileSync(join(__dirname, "..", "etc", report), "utf8");
      // A signature that names a lower tier's type makes the report import it.
      for (const line of text.match(/^import .* from ['"]@n-uf\/(motion|placement)[^'"]*['"];?$/gm) ?? []) found.push(`${report}: ${line}`);
      // No export of its own shares a name with theirs.
      for (const match of text.matchAll(/^export (?:declare )?(?:abstract )?(?:function|const|let|class|interface|type|enum|namespace) ([A-Za-z_][A-Za-z0-9_]*)/gm)) {
        if (lower.has(match[1])) found.push(`${report}: export ${match[1]}`);
      }
    }
    expect(found.filter((entry: string): boolean => !KNOWN.has(entry))).toEqual([]);
  });
});
