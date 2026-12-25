#!/usr/bin/env node
// Red controls for the `clear-multi-selection` command, the set's own keys and the rule for which keys the layout
// leaves to the page (K1-K4 and the drag row in `__tests__/multi-selection-clear-keys.test.tsx`): each mutant is one
// way to get a rule wrong, and the property named in its `grep` must fail on it, by name.
//
//   node scripts/mutants.mjs --list-file packages/hypr-tiling/scripts/clear-keys-mutants.mjs   (from the repo root)
// or run this file directly. Run it alone: it edits source files while the tests run.

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = "packages/hypr-tiling";
const RENDERER = `${PKG}/react/tiling-renderer.tsx`;
const KEYS = "__tests__/multi-selection-clear-keys.test.tsx";

export const MUTANTS = [
  {
    name: "a key another handler prevented is still taken",
    package: PKG,
    file: `${PKG}/react/key-yield.ts`,
    find: "  if (event.defaultPrevented || event.isComposing === true) {\n",
    replace: "  if (event.isComposing === true) {\n",
    tests: [KEYS],
    grep: "K3",
  },
  {
    name: "clear changes something on an empty set",
    package: PKG,
    file: `${PKG}/engine/command-router/router.ts`,
    find: "  const emptiesSet: boolean = candidate.emptyMultiSelection === true && (state.multiSelection?.length ?? 0) > 0;\n",
    replace: "  const emptiesSet: boolean = candidate.emptyMultiSelection === true;\n",
    tests: [KEYS],
    grep: "K1",
  },
  {
    name: "Escape's clear bypasses the command",
    package: PKG,
    file: RENDERER,
    find: '      if (event.code === "Escape" && dispatchCommand({ kind: "clear-multi-selection" }, "key")) {\n',
    replace: '      if (event.code === "Escape" && controller.getState().multiSelect.length > 0 && (clearMultiSelection(), true)) {\n',
    tests: [KEYS],
    grep: "K2",
  },
  {
    name: "a bare arrow from outside is taken while only the set engages",
    package: PKG,
    file: RENDERER,
    find: '      const isMultiSelectionKey: boolean = event.code === "Escape" || matchKeyChord(event, keymap.toggleGroup);\n',
    replace: "      const isMultiSelectionKey: boolean = true;\n",
    tests: [KEYS],
    grep: "K3",
  },
  {
    name: "one Escape clears the set and cancels the drag",
    package: PKG,
    file: RENDERER,
    find: '      if (controllerSnapshot.drag.phase === "dragging" || controllerSnapshot.drag.phase === "settling") {\n        return;\n      }\n',
    replace: "",
    tests: [KEYS],
    grep: "the drag row",
  },
  {
    name: "the drag's Escape cancels a prevented or composing key",
    package: PKG,
    file: RENDERER,
    find: '      if (event.key === "Escape" && !event.defaultPrevented && !event.isComposing) {\n',
    replace: '      if (event.key === "Escape") {\n',
    tests: [KEYS],
    grep: "the drag's Escape yields",
  },
];

if (process.argv[1] != null && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const run = spawnSync(
    process.execPath,
    [resolve(root, "scripts/mutants.mjs"), "--list-file", `${PKG}/scripts/clear-keys-mutants.mjs`, ...process.argv.slice(2)],
    { cwd: root, stdio: "inherit" },
  );
  process.exit(run.status ?? 1);
}
