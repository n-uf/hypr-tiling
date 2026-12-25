#!/usr/bin/env node
// Red controls for the theme tokens of a group's frame and a fold's spine (T1 in
// `__tests__/theme-fold-group-tokens.test.tsx`). The spine's touch area (T2) needs a browser: its red controls are
// `fold-spine-touch-mutants.mjs`.
//
//   node scripts/mutants.mjs --list-file packages/hypr-tiling/scripts/theme-tokens-mutants.mjs   (from the repo root)
// or run this file directly. Run it alone: it edits source files while the tests run.

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = "packages/hypr-tiling";
const FOLDED_SPLIT = `${PKG}/react/renderer/single/branch/use-render-folded-split.tsx`;
const TOKENS = "__tests__/theme-fold-group-tokens.test.tsx";

export const MUTANTS = [
  {
    name: "spineEnabled on a segment that cannot open",
    package: PKG,
    file: FOLDED_SPLIT,
    find: "                        isFocusSelectionEnabled ? theme.fold?.spineEnabled : undefined,\n",
    replace: "                        theme.fold?.spineEnabled,\n",
    tests: [TOKENS],
    grep: "T1",
  },
  {
    name: "fold.spine appended to the pane shell's classes instead of replacing them",
    package: PKG,
    file: FOLDED_SPLIT,
    find: "                        theme.fold?.spine ?? theme.paneShell.surface,\n",
    replace: "                        theme.paneShell.surface,\n                        theme.fold?.spine,\n",
    tests: [TOKENS],
    grep: "T1",
  },
];

if (process.argv[1] != null && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const run = spawnSync(
    process.execPath,
    [resolve(root, "scripts/mutants.mjs"), "--list-file", `${PKG}/scripts/theme-tokens-mutants.mjs`, ...process.argv.slice(2)],
    { cwd: root, stdio: "inherit" },
  );
  process.exit(run.status ?? 1);
}
