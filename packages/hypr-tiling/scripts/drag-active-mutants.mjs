#!/usr/bin/env node
// Red controls for `onDragActiveChange` and the render arg `isDragActive` (D1, D2, D4 in
// `__tests__/drag-active-change.test.tsx`, the carry in `__tests__/spring-load-maximized.test.tsx`): each mutant is one
// way to get the drag's edges wrong, and the property named in its `grep` must fail on it, by name.
//
//   node scripts/mutants.mjs --list-file packages/hypr-tiling/scripts/drag-active-mutants.mjs   (from the repo root)
// or run this file directly. Run it alone: it edits source files while the tests run.

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = "packages/hypr-tiling";
const RENDERER = `${PKG}/react/tiling-renderer.tsx`;
const DRAG = "__tests__/drag-active-change.test.tsx";
const CARRY = "__tests__/spring-load-maximized.test.tsx";
const ACTIVE = '    dragState.phase === "dragging" || dragState.phase === "settling" || pendingSpringLoadRearm != null;\n';

export const MUTANTS = [
  {
    name: "false at the start of settling, before the drop's callbacks",
    package: PKG,
    file: RENDERER,
    find: ACTIVE,
    replace: '    dragState.phase === "dragging" || pendingSpringLoadRearm != null;\n',
    tests: [DRAG],
    grep: "D1",
  },
  {
    name: "false and true again across a spring-load carry",
    package: PKG,
    file: RENDERER,
    find: ACTIVE,
    replace: '    dragState.phase === "dragging" || dragState.phase === "settling";\n',
    tests: [CARRY],
    grep: "onDragActiveChange across a spring-load carry",
  },
  {
    name: "the drag's hit compares layouts by identity",
    package: PKG,
    file: RENDERER,
    find: "sameLayoutTree(known.layout, inputs.layout)",
    replace: "known.layout === inputs.layout",
    tests: [DRAG],
    grep: "D4",
  },
];

if (process.argv[1] != null && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const run = spawnSync(
    process.execPath,
    [resolve(root, "scripts/mutants.mjs"), "--list-file", `${PKG}/scripts/drag-active-mutants.mjs`, ...process.argv.slice(2)],
    { cwd: root, stdio: "inherit" },
  );
  process.exit(run.status ?? 1);
}
