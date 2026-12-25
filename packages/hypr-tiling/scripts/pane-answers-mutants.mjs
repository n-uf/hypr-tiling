#!/usr/bin/env node
// Red controls for the render args `canToggleCollapse` and `canAcquireSpace` (C1 and C4 in
// `__tests__/pane-answers.test.tsx`; the resize half, C2 and C3, is in `notice-inputs-mutants.mjs`, as it is the
// notice's compare): each mutant is one way to get the answers wrong, and the property named in its `grep` must fail
// on it, by name.
//
//   node scripts/mutants.mjs --list-file packages/hypr-tiling/scripts/pane-answers-mutants.mjs   (from the repo root)
// or run this file directly. Run it alone: it edits source files while the tests run.
//
// Not listed: "the size compared by object identity". The notice compares the size's two numbers, and the size's
// state keeps its object while the numbers are equal, so an identity compare is the same compare: no test can tell
// them apart, and C2's equal-size branch covers the numbers.
// Not listed either: "the answers built from a state without the fold" (and without focus or the maximize). The router
// reads none of the three for `toggle-collapse` or `acquire-space` of a named pane (the fold refuses only move
// commands), so the answers are the same with or without them; C1 checks that on folded and maximized layouts.

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = "packages/hypr-tiling";
const ANSWERS = "__tests__/pane-answers.test.tsx";

export const MUTANTS = [
  {
    name: "a command is refused for room before the first measure",
    package: PKG,
    file: `${PKG}/engine/pane-controls.ts`,
    find: '      canAcquireSpace[direction] = "step" in verdict || (unmeasured && verdict.refused !== "gate");\n',
    replace: '      canAcquireSpace[direction] = "step" in verdict;\n',
    tests: [ANSWERS],
    grep: "C4",
  },
  {
    name: "a group member's answer is forced true, not canRun's",
    package: PKG,
    file: `${PKG}/engine/pane-controls.ts`,
    find: '      canToggleCollapse: "step" in collapseVerdict,\n',
    replace: '      canToggleCollapse: inGroup || "step" in collapseVerdict,\n',
    tests: [ANSWERS],
    grep: "C1",
  },
  {
    name: "the answers are keyed on the config's identity",
    package: PKG,
    file: `${PKG}/react/renderer/single/commands/use-pane-controls.ts`,
    find: "    (): TilingLayoutConfig => config,\n    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the values, so an equal config keeps its object\n    [paneControlsConfigKey],\n",
    replace: "    (): TilingLayoutConfig => config,\n    [config],\n",
    tests: [ANSWERS],
    grep: "C5",
  },
];

if (process.argv[1] != null && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const run = spawnSync(
    process.execPath,
    [resolve(root, "scripts/mutants.mjs"), "--list-file", `${PKG}/scripts/pane-answers-mutants.mjs`, ...process.argv.slice(2)],
    { cwd: root, stdio: "inherit" },
  );
  process.exit(run.status ?? 1);
}
