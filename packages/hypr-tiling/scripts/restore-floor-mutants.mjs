#!/usr/bin/env node
// Red controls for "only a pane that opens pops in" (`__tests__/restore-floor.test.tsx`):
// - the old rule (any pane the motion did not know pops in) must fail the restore property (a pane on its floor drawn
//   under it while it scales in from 0.87) and each pin of a pane that was in the layout and comes back into view:
//   a group's inactive tab, a folded side opening again, a pane opened while another was maximized;
// - a set of held panes never read again after the first layout must fail the pin that opens a pane before a
//   maximize;
// - no pop-in at all must fail the positive control: a pane new to the layout still pops in.
// Each test must fail on its mutant, by name.
//
// The list is read by the repo's runner, which applies each mutant, runs the named test and puts the file back:
//   node scripts/mutants.mjs --list-file packages/hypr-tiling/scripts/restore-floor-mutants.mjs   (from the repo root)
// Run this file directly to do the same: `node packages/hypr-tiling/scripts/restore-floor-mutants.mjs [runner flags]`.

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = "packages/hypr-tiling";
const MOTION_SYNC = `${PKG}/react/renderer/single/held/use-leaf-motion-sync.ts`;
const RESTORE_TEST = "__tests__/restore-floor.test.tsx";

export const MUTANTS = [
  {
    name: "a pane the maximize covered pops in on the restore, as if it had opened",
    package: PKG,
    file: MOTION_SYNC,
    find: "          !layoutHeldBefore.has(leafId)\n",
    replace: "          true\n",
    tests: [RESTORE_TEST],
    grep: "never draws a pane under its floor at any frame of a restore",
  },
  {
    name: "a group's inactive tab pops in when it becomes drawn, as if it had opened",
    package: PKG,
    file: MOTION_SYNC,
    find: "          !layoutHeldBefore.has(leafId)\n",
    replace: "          true\n",
    tests: [RESTORE_TEST],
    grep: "a group's inactive tab that becomes drawn does not pop in",
  },
  {
    name: "a folded side pops in when it opens again, as if it had opened",
    package: PKG,
    file: MOTION_SYNC,
    find: "          !layoutHeldBefore.has(leafId)\n",
    replace: "          true\n",
    tests: [RESTORE_TEST],
    grep: "a folded side that opens again does not pop in",
  },
  {
    name: "a pane opened while another is maximized pops in on the restore",
    package: PKG,
    file: MOTION_SYNC,
    find: "          !layoutHeldBefore.has(leafId)\n",
    replace: "          true\n",
    tests: [RESTORE_TEST],
    grep: "a pane opened while another is maximized appears at its place at once on the restore",
  },
  {
    name: "the held panes are read once, from the first layout, and never follow the tree",
    package: PKG,
    file: MOTION_SYNC,
    find: "    if (layoutTileIdsRef.current.layout !== displayLayout) {\n",
    replace: "    if (layoutTileIdsRef.current.layout === null) {\n",
    tests: [RESTORE_TEST],
    grep: "the panes the layout holds follow the tree",
  },
  {
    name: "no pane pops in, not even one that opens",
    package: PKG,
    file: MOTION_SYNC,
    find: "          !layoutHeldBefore.has(leafId)\n",
    replace: "          false\n",
    tests: [RESTORE_TEST],
    grep: "a pane new to the layout still pops in",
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
