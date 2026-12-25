#!/usr/bin/env node
// Red controls for withheld torn-tab swaps under `grouping.groupOnDrop: false` (`__tests__/group-on-drop.test.ts`,
// `__tests__/group-on-drop-renderer.test.tsx`, `__tests__/tiling-hit-conformance.test.ts`): each mutant is one way
// to get the rule wrong, and every listed test must fail on it.
//
// The list is read by the repo's runner, which applies each mutant, runs each named test and puts the file back:
//   node scripts/mutants.mjs --list-file packages/hypr-tiling/scripts/withheld-drag-mutants.mjs   (from the repo root)
// Run this file directly to do the same: `node packages/hypr-tiling/scripts/withheld-drag-mutants.mjs [runner flags]`.

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = "packages/hypr-tiling";
const DRAG_TREE = `${PKG}/engine/drag-tree/ops.ts`;
const HIT_READ = `${PKG}/react/renderer/drag-hit-read.ts`;

const DROP = "__tests__/group-on-drop.test.ts";
const DROP_RENDERER = "__tests__/group-on-drop-renderer.test.tsx";
const HIT_CONFORMANCE = "__tests__/tiling-hit-conformance.test.ts";

export const MUTANTS = [
  {
    name: "ops.swap returns lift tree unchanged instead of null under groupOnDrop: false",
    package: PKG,
    file: DRAG_TREE,
    find: "        return kept == null ? null : { layout: kept };\n",
    replace: "        return kept == null ? tree : { layout: kept };\n",
    tests: [DROP, DROP_RENDERER, HIT_CONFORMANCE],
  },
  {
    name: "readDragHit records withheld refusal in session.refusedFit so onPaneShort fires on withheld swaps",
    package: PKG,
    file: HIT_READ,
    find: '    session.refusedFit = refusal?.code === "fit" ? refusal : null;\n',
    replace:
      '    session.refusedFit = refusal?.code === "fit" ? refusal : refusal?.code === "withheld" ? { code: "fit", pane: read.refused.at, dimension: "width", needs: 1, gets: 0 } : null;\n',
    tests: [DROP, DROP_RENDERER],
  },
];

if (process.argv[1] != null && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const run = spawnSync(
    process.execPath,
    [resolve(root, "scripts/mutants.mjs"), "--list-file", `${PKG}/scripts/withheld-drag-mutants.mjs`, ...process.argv.slice(2)],
    { cwd: root, stdio: "inherit" },
  );
  process.exit(run.status ?? 1);
}
