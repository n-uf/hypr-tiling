#!/usr/bin/env node
// Red controls for the SDK-shipped structural CSS (`__tests__/structural-css.test.tsx`):
// verifies that dropping the structural stylesheet, dropping `@layer base`, dropping portaled
// inline `pointerEvents: "none"`, dropping `.hpt-group`/`.hpt-tab-strip` rules, or dropping the
// divider structural hook each turns the structural CSS test suite red.
//
//   node scripts/mutants.mjs --list-file packages/hypr-tiling/scripts/structural-css-mutants.mjs
// or run this file directly. Run it alone: it edits source files while the tests run.

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = "packages/hypr-tiling";
const DRAW_DIVIDER = `${PKG}/react/renderer/single/branch/draw-split-divider.tsx`;
const CHROME_STYLES = `${PKG}/react/renderer/chrome-styles.tsx`;
const STRUCTURE_CSS = `${PKG}/react/renderer/chrome-structure-css.ts`;
const DRAG_CURSOR = `${PKG}/react/renderer/drag-cursor-overlay.tsx`;
const TESTS = ["__tests__/structural-css.test.tsx"];

export const MUTANTS = [
  {
    name: "drop the structural <style> tag from TilingChromeStyles",
    package: PKG,
    file: CHROME_STYLES,
    find: [
      '      <style href={TILING_CHROME_STRUCTURE_STYLE_HREF} precedence="default">\n',
      "        {TILING_CHROME_STRUCTURE_CSS}\n",
      "      </style>\n",
    ].join(""),
    replace: "",
    tests: TESTS,
  },
  {
    name: "drop @layer base wrapper from TILING_CHROME_STRUCTURE_CSS",
    package: PKG,
    file: STRUCTURE_CSS,
    find: "const TILING_CHROME_STRUCTURE_CSS: string = `@layer base {\n",
    replace: "const TILING_CHROME_STRUCTURE_CSS: string = `@media all {\n",
    tests: TESTS,
  },
  {
    name: 'drop inline pointerEvents: "none" from portaled DragCursorOverlay',
    package: PKG,
    file: DRAG_CURSOR,
    find: [
      "        style={{\n",
      '          pointerEvents: "none",\n',
      '          position: "fixed",\n',
      "          left: 0,\n",
      "          top: 0,\n",
    ].join(""),
    replace: [
      "        style={{\n",
      '          position: "fixed",\n',
      "          left: 0,\n",
      "          top: 0,\n",
    ].join(""),
    tests: TESTS,
  },
  {
    name: "drop .hpt-group and .hpt-tab-strip rules from TILING_CHROME_STRUCTURE_CSS",
    package: PKG,
    file: STRUCTURE_CSS,
    find: [
      "  .hpt-root .hpt-group {\n",
      "    box-sizing: border-box;\n",
      "    position: relative;\n",
      "    display: flex;\n",
      "    flex-direction: column;\n",
      "    width: 100%;\n",
      "    height: 100%;\n",
      "    max-height: 100%;\n",
      "    min-width: 0;\n",
      "    min-height: 0;\n",
      "    overflow: hidden;\n",
      "  }\n",
    ].join(""),
    replace: "",
    tests: TESTS,
  },
  {
    name: "drop data-hpt-divider hook from rendered split separator",
    package: PKG,
    file: DRAW_DIVIDER,
    find: '      data-hpt-divider={isHorizontal ? "col" : "row"}\n',
    replace: "",
    tests: TESTS,
  },
];

if (process.argv[1] != null && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const run = spawnSync(
    process.execPath,
    [resolve(root, "scripts/mutants.mjs"), "--list-file", `${PKG}/scripts/structural-css-mutants.mjs`, ...process.argv.slice(2)],
    { cwd: root, stdio: "inherit" },
  );
  process.exit(run.status ?? 1);
}
