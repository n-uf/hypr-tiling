#!/usr/bin/env node
// Red control for "a restore from maximize never draws a pane below its floor" (`__tests__/restore-floor.test.tsx`):
// the mutant brings back the old restore, where every pane a maximize covered popped in again (a uniform scale from
// 0.87 up to 1) as if it had just opened, so a pane on its floor is drawn under it for the first frames. The property
// must fail on it, by name.
//
// The list is read by the repo's runner, which applies each mutant, runs the named test and puts the file back:
//   node scripts/mutants.mjs --list-file packages/hypr-tiling/scripts/restore-floor-mutants.mjs   (from the repo root)
// Run this file directly to do the same: `node packages/hypr-tiling/scripts/restore-floor-mutants.mjs [runner flags]`.

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = "packages/hypr-tiling";
const RENDERER = `${PKG}/react/tiling-renderer.tsx`;
const RESTORE_TEST = "__tests__/restore-floor.test.tsx";

export const MUTANTS = [
  {
    name: "a pane the maximize covered pops in on the restore, as if it had opened",
    package: PKG,
    file: RENDERER,
    find: "          !layoutHeldBefore.has(leafId)\n",
    replace: "          true\n",
    tests: [RESTORE_TEST],
    grep: "never draws a pane under its floor at any frame of a restore",
  },
  {
    name: "a group's inactive tab pops in when it becomes drawn, as if it had opened",
    package: PKG,
    file: RENDERER,
    find: "          !layoutHeldBefore.has(leafId)\n",
    replace: "          true\n",
    tests: [RESTORE_TEST],
    grep: "a group's inactive tab that becomes drawn does not pop in",
  },
];

if (process.argv[1] != null && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const run = spawnSync(
    process.execPath,
    [resolve(root, "scripts/mutants.mjs"), "--list-file", `${PKG}/scripts/restore-floor-mutants.mjs`, ...process.argv.slice(2)],
    { cwd: root, stdio: "inherit" },
  );
  process.exit(run.status ?? 1);
}
