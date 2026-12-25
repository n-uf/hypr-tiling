#!/usr/bin/env node
// Red controls for `onDragActiveChange` and the render arg `isDragActive` (D1, D2, D4 in
// `__tests__/drag-active-change.test.tsx`, the carry in `__tests__/spring-load-maximized.test.tsx`, the equal tree under
// a spine's open in `__tests__/fold-drag-renderer.test.tsx`): each mutant is one
// way to get the drag's edges wrong, and the property named in its `grep` must fail on it, by name.
//
//   node scripts/mutants.mjs --list-file packages/hypr-tiling/scripts/drag-active-mutants.mjs   (from the repo root)
// or run this file directly. Run it alone: it edits source files while the tests run.

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = "packages/hypr-tiling";
const DRAG_ACTIVITY = `${PKG}/react/renderer/single/interaction/use-drag-activity.ts`;
const HIT_BUILD = `${PKG}/react/renderer/drag-hit-session.ts`;
const DRAG = "__tests__/drag-active-change.test.tsx";
const CARRY = "__tests__/spring-load-maximized.test.tsx";
const FOLD = "__tests__/fold-drag-renderer.test.tsx";
const ACTIVE = '    dragState.phase === "dragging" || dragState.phase === "settling" || pendingSpringLoadRearm != null;\n';

export const MUTANTS = [
  {
    name: "false at the start of settling, before the drop's callbacks",
    package: PKG,
    file: DRAG_ACTIVITY,
    find: ACTIVE,
    replace: '    dragState.phase === "dragging" || pendingSpringLoadRearm != null;\n',
    tests: [DRAG],
    grep: "D1",
  },
  {
    name: "false and true again across a spring-load carry",
    package: PKG,
    file: DRAG_ACTIVITY,
    find: ACTIVE,
    replace: '    dragState.phase === "dragging" || dragState.phase === "settling";\n',
    tests: [CARRY],
    grep: "onDragActiveChange across a spring-load carry",
  },
  {
    name: "the drag's hit compares layouts by identity",
    package: PKG,
    file: HIT_BUILD,
    find: "sameLayoutTree(known.layout, inputs.layout)",
    replace: "known.layout === inputs.layout",
    // A rebuilt hit gives the same places (D4's drops pass on it); what it loses is the open's settle, so this is
    // killed where a spine opens under per-frame re-renders of an equal tree.
    tests: [FOLD],
    grep: "an equal tree as a new object on every frame",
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
