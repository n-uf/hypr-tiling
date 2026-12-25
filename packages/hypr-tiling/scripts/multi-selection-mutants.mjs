#!/usr/bin/env node
// Red controls for the multi-selection and `grouping.groupOnDrop` (P1-P7 in `__tests__/multi-selection-properties.test.ts`,
// `__tests__/group-on-drop.test.ts` and `__tests__/multi-selection-keys.test.tsx`): each mutant is one way to get a
// rule wrong, and the property named in its `grep` must fail on it, by name.
//
// The list is read by the repo's runner, which applies each mutant, runs the named test and puts the file back:
//   node scripts/mutants.mjs --list-file packages/hypr-tiling/scripts/multi-selection-mutants.mjs   (from the repo root)
// Run this file directly to do the same: `node packages/hypr-tiling/scripts/multi-selection-mutants.mjs [runner flags]`.

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = "packages/hypr-tiling";
const SELECTION = `${PKG}/engine/multi-selection.ts`;
const PANE_CONTROLS = `${PKG}/react/renderer/single/commands/use-pane-controls.ts`;
const COMMAND_HANDLE = `${PKG}/react/renderer/single/commands/use-command-handle.ts`;
const KEY_DOWN = `${PKG}/react/renderer/single/input/use-key-down.ts`;
const HIT_BUILD = `${PKG}/react/renderer/drag-hit-session.ts`;
const DRAG_HIT = `${PKG}/engine/drag-tree/hit.ts`;
const DRAG_OPS = `${PKG}/engine/drag-tree/ops.ts`;
const ROUTER = `${PKG}/engine/command-router/router.ts`;

const PROPERTIES = "__tests__/multi-selection-properties.test.ts";
const DROP = "__tests__/group-on-drop.test.ts";
const KEYS = "__tests__/multi-selection-keys.test.tsx";

export const MUTANTS = [
  {
    name: "the drag session reads groupOnDrop false while grouping is off",
    package: PKG,
    file: HIT_BUILD,
    find: "  const groupsOnDrop: boolean = !inputs.grouping || inputs.groupOnDrop !== false;\n",
    replace: "  const groupsOnDrop: boolean = inputs.grouping && inputs.groupOnDrop !== false;\n",
    tests: [DROP],
    grep: "with grouping off the option is ignored",
  },
  {
    name: "a join place is offered with groupOnDrop false",
    package: PKG,
    file: DRAG_HIT,
    find: "  const joins: boolean = options.groupOnDrop !== false;\n",
    replace: "  const joins: boolean = true;\n",
    tests: [DROP],
    grep: "P2",
  },
  {
    name: "a swap puts a loose pane in a group with the option off",
    package: PKG,
    file: DRAG_OPS,
    find: "    return to == null ? swapLeafTiles(layout, leaf.id, target.id) : swapGroupWithSlot(layout, to.id, leaf.id);\n",
    replace: "    return swapLeafTiles(layout, leaf.id, target.id);\n",
    tests: [DROP],
    grep: "P2",
  },
  {
    name: "a torn tab swaps with a pane outside its group with the option off",
    package: PKG,
    file: DRAG_OPS,
    find: "  return to != null && to.id === from.id ? swapLeafTiles(layout, leaf.id, target.id) : null;\n",
    replace: "  return swapLeafTiles(layout, leaf.id, target.id);\n",
    tests: [DROP],
    grep: "P2",
  },
  {
    name: "two loose panes no longer swap with the option off",
    package: PKG,
    file: DRAG_OPS,
    find: "    return to == null ? swapLeafTiles(layout, leaf.id, target.id) : swapGroupWithSlot(layout, to.id, leaf.id);\n",
    replace: "    return to == null ? null : swapGroupWithSlot(layout, to.id, leaf.id);\n",
    tests: [DROP],
    grep: "P2",
  },
  {
    name: "a loose pane's swap with a whole group does nothing with the option off",
    package: PKG,
    file: DRAG_OPS,
    find: "    return to == null ? swapLeafTiles(layout, leaf.id, target.id) : swapGroupWithSlot(layout, to.id, leaf.id);\n",
    replace: "    return to == null ? swapLeafTiles(layout, leaf.id, target.id) : layout;\n",
    tests: [DROP],
    grep: "P2",
  },
  {
    name: "two tabs of one group no longer swap with the option off",
    package: PKG,
    file: DRAG_OPS,
    find: "  return to != null && to.id === from.id ? swapLeafTiles(layout, leaf.id, target.id) : null;\n",
    replace: "  return null;\n",
    tests: [DROP],
    grep: "P2",
  },
  {
    name: "focus moves to a pane that is not drawn (the active tab, under a maximize)",
    package: PKG,
    file: ROUTER,
    find: "    candidate.focusLeafId !== state.focusedLeafId &&\n    drawnAfter.includes(candidate.focusLeafId)\n",
    replace: "    candidate.focusLeafId !== state.focusedLeafId &&\n    (drawnAfter.includes(candidate.focusLeafId) || true)\n",
    tests: [PROPERTIES],
    grep: "under a maximize, focus stays",
  },
  {
    name: "a tree change that drops an entry tells subscribers twice",
    package: PKG,
    file: PANE_CONTROLS,
    find: "    [multiSelectionKey],\n",
    replace: "    [multiSelection, multiSelectionActionNow],\n",
    tests: [KEYS],
    grep: "drops an entry",
  },
  {
    name: "the set is cleared on a no-op",
    package: PKG,
    file: ROUTER,
    find: "  const clearMultiSelection: boolean = candidate.clearMultiSelection === true && layout !== undefined;\n",
    replace: "  const clearMultiSelection: boolean = candidate.clearMultiSelection === true;\n",
    tests: [PROPERTIES],
    grep: "P1",
  },
  {
    name: "Alt+G falls back to toggle-group with one entry",
    package: PKG,
    file: KEY_DOWN,
    find: "liveMultiSelection(controller.getState().multiSelect, layout, isMultiSelectGroupingEnabled).length > 0",
    replace: "liveMultiSelection(controller.getState().multiSelect, layout, isMultiSelectGroupingEnabled).length > 1",
    tests: [KEYS],
    grep: "P3",
  },
  {
    name: "a member enters the set",
    package: PKG,
    file: SELECTION,
    find: '  return group != null ? { kind: "group", id: group.id } : { kind: "pane", id: leafId };\n',
    replace: '  return group != null ? { kind: "pane", id: leafId } : { kind: "pane", id: leafId };\n',
    tests: [PROPERTIES, KEYS],
    grep: "P6",
  },
  {
    name: "an entry outlives its pane (a pane that joined a group stays in)",
    package: PKG,
    file: SELECTION,
    find: "  return findLeafById(layout, entry.id) != null && findGroupContainingLeaf(layout, entry.id) == null;\n",
    replace: "  return findLeafById(layout, entry.id) != null;\n",
    tests: [PROPERTIES],
    grep: "P6",
  },
  {
    name: "an entry outlives its group (a dissolved or merged group stays in)",
    package: PKG,
    file: SELECTION,
    find: "    return findGroupById(layout, entry.id) != null;\n",
    replace: "    return true;\n",
    tests: [PROPERTIES],
    grep: "P6",
  },
  {
    name: "the set change is not told to subscribers",
    package: PKG,
    file: COMMAND_HANDLE,
    find: "      seen.multiSelection !== multiSelectionRead ||\n",
    replace: "",
    tests: [KEYS],
    grep: "P7",
  },
];

if (process.argv[1] != null && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const run = spawnSync(
    process.execPath,
    [resolve(root, "scripts/mutants.mjs"), "--list-file", `${PKG}/scripts/multi-selection-mutants.mjs`, ...process.argv.slice(2)],
    { cwd: root, stdio: "inherit" },
  );
  process.exit(run.status ?? 1);
}
