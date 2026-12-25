#!/usr/bin/env node
// Red controls for what a host's `groupDropTargetRef` element claims in its pane (`__tests__/group-drop-target-geometry.test.ts`):
// its own rect, and only a title bar (one shared definition) the whole head row. Each mutant is one way to get the
// rule wrong, and the test files named in `tests` must fail on it.
//
// The list is read by the repo's runner, which applies each mutant, runs the named tests and puts the file back:
//   node scripts/mutants.mjs --list-file packages/hypr-tiling/scripts/group-drop-geometry-mutants.mjs   (from the repo root)
// Run this file directly to do the same: `node packages/hypr-tiling/scripts/group-drop-geometry-mutants.mjs [runner flags]`.

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = "packages/hypr-tiling";
const DRAG_PARTS = `${PKG}/react/renderer/drag-part-geometry.ts`;
const STRIP = `${PKG}/engine/title-bar-strip.ts`;
const PROPERTY = "__tests__/group-drop-target-geometry.test.ts";
const HELD_LOOK = "__tests__/held-look.test.ts";

const BAND_TEST = "        isTitleBarStrip(paneRect, v, leafTop)\n";
const WIDTH_TEST = "  return strip.width >= frame.width * TITLE_BAR_MIN_WIDTH_SHARE;\n";
const TOP_TEST =
  "    (top >= -0.5 && top <= TITLE_BAR_TOP_SLACK_PX) ||\n    (top >= leafTop - 0.5 && top <= leafTop + TITLE_BAR_TOP_SLACK_PX);\n";
const OWN_RECT = "          : { left: v.x - slot.left, top, right: slot.left + slot.width - (v.x + v.width), height: v.height },\n";

export const MUTANTS = [
  {
    name: "the old test: any element whose top lies within its own height of the pane's top is a band",
    package: PKG,
    file: DRAG_PARTS,
    find: BAND_TEST,
    replace: "        top <= v.height\n",
    tests: [PROPERTY],
  },
  {
    name: "every element is a band",
    package: PKG,
    file: DRAG_PARTS,
    find: BAND_TEST,
    replace: "        paneRect != null\n",
    tests: [PROPERTY],
  },
  {
    name: "no width-share test: any element at the top is a title bar",
    package: PKG,
    file: STRIP,
    find: WIDTH_TEST,
    replace: "  return strip.width > 0;\n",
    tests: [PROPERTY],
  },
  {
    name: "no top-slack test: a wide element low in the pane is a title bar",
    package: PKG,
    file: STRIP,
    find: TOP_TEST,
    replace: "    top >= -0.5 || top >= leafTop - 0.5;\n",
    tests: [PROPERTY],
  },
  {
    name: "the own rect starts at the pane's left edge (its inset is lost)",
    package: PKG,
    file: DRAG_PARTS,
    find: OWN_RECT,
    replace: "          : { left: 0, top, right: slot.left + slot.width - (v.x + v.width), height: v.height },\n",
    tests: [PROPERTY],
  },
  {
    name: "the drop path ignores the group's tab strip (a header under it is not a title bar)",
    package: PKG,
    file: DRAG_PARTS,
    find: BAND_TEST,
    replace: "        isTitleBarStrip(paneRect, v)\n",
    tests: [PROPERTY],
  },
  {
    // The one source: the share lives in one place, and both readers must feel it move.
    name: "the width share moves in the one shared place (the held look and the drop part both change)",
    package: PKG,
    file: STRIP,
    find: "export const TITLE_BAR_MIN_WIDTH_SHARE: number = 0.6;\n",
    replace: "export const TITLE_BAR_MIN_WIDTH_SHARE: number = 0.5;\n",
    tests: [HELD_LOOK, PROPERTY],
  },
];

if (process.argv[1] != null && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const run = spawnSync(
    process.execPath,
    [resolve(root, "scripts/mutants.mjs"), "--list-file", `${PKG}/scripts/group-drop-geometry-mutants.mjs`, ...process.argv.slice(2)],
    { cwd: root, stdio: "inherit" },
  );
  process.exit(run.status ?? 1);
}
