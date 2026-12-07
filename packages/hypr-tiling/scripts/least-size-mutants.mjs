#!/usr/bin/env node
// Red controls for each pane's least size, "a drop breaks no pane" and "an expand breaks no pane"
// (`__tests__/least-size.test.ts`, `__tests__/expand-to-fit.test.ts`, `__tests__/void-expand-renderer.test.tsx`): each
// mutant is one way to get a rule wrong, and
// the clause named in its `grep` must fail on it, by name.
//
// The list is read by the repo's runner, which applies each mutant, runs the named test and puts the file back:
//   node scripts/mutants.mjs --list-file packages/hypr-tiling/scripts/least-size-mutants.mjs   (from the repo root)
// Run this file directly to do the same: `node packages/hypr-tiling/scripts/least-size-mutants.mjs [runner flags]`.

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = "packages/hypr-tiling";
const LEAST = `${PKG}/engine/least-size.ts`;
const DRAG = `${PKG}/engine/tiling-drag-tree.ts`;
const EXPAND = `${PKG}/engine/expand.ts`;
const RENDERER = `${PKG}/react/tiling-renderer.tsx`;
const LEAST_TEST = "__tests__/least-size.test.ts";
const EXPAND_TEST = "__tests__/expand-to-fit.test.ts";
const VOID_TEST = "__tests__/void-expand-renderer.test.tsx";

const COLLAPSED = "  if (leaf.collapsed === true) {\n    const bar: number = collapsedBarPx(leaf, config);\n    return { width: bar, height: bar };\n  }\n";

export const MUTANTS = [
  {
    name: "judge a collapsed pane by its open box",
    package: PKG,
    file: LEAST,
    find: COLLAPSED,
    replace: "",
    tests: [LEAST_TEST],
    grep: "a collapsed pane swapped into a narrow place across the axis keeps only its title bar",
  },
  {
    name: "owe a collapsed pane its open box in a drop (its restore size)",
    package: PKG,
    file: LEAST,
    find: COLLAPSED,
    replace: [
      "  if (leaf.collapsed === true) {",
      "    return {",
      '      width: positivePx(leaf.collapsedRestore?.widthPx) ?? positivePx(leaf.minBBoxPx?.widthPx) ?? chainPx(boundaries.width, config, "width"),',
      '      height: positivePx(leaf.collapsedRestore?.heightPx) ?? positivePx(leaf.minBBoxPx?.heightPx) ?? chainPx(boundaries.height, config, "height"),',
      "    };",
      "  }",
      "",
    ].join("\n"),
    tests: [EXPAND_TEST],
    grep: "changing a collapsed pane's restore size changes no drop's refusal",
  },
  {
    name: "read the box in one dimension only (its height falls to the floor chain)",
    package: PKG,
    file: LEAST,
    find: '    height: positivePx(leaf.minBBoxPx?.heightPx) ?? chainPx(boundaries.height, config, "height"),\n',
    replace: '    height: chainPx(boundaries.height, config, "height"),\n',
    tests: [LEAST_TEST],
    grep: "a pane's box in both dimensions",
  },
  {
    name: "while folding is on, the least size skips the fold config's floor (the drawn floor reads it)",
    package: PKG,
    file: LEAST,
    find: "  return foldFloorPx(config, dimension) ?? Math.max(0, Number.isFinite(config.minPaneSizePx) ? config.minPaneSizePx : 0);\n",
    replace: "  return Math.max(0, Number.isFinite(config.minPaneSizePx) ? config.minPaneSizePx : 0);\n",
    tests: [LEAST_TEST],
    grep: "while folding is on, the fold config's floor sits in the chain",
  },
  {
    name: "a second copy of the least size, with a different fallback, for the keyboard move",
    package: PKG,
    file: DRAG,
    find: "    still: tilingStillTiles(layout, gated),\n",
    replace: "    still: tilingStillTiles(layout, gated),\n    min: () => ({ width: params.config.minPaneSizePx, height: params.config.minPaneSizePx }),\n",
    tests: [LEAST_TEST],
    grep: "one least size: the keyboard move reads the one function the pointer drag reads",
  },
  {
    // Placement lays the tree the adapter returns out again and judges that, so a tree without its ratios is refused,
    // not committed: what this breaks is "what can fit, does".
    name: "the adapter writes no ratios: nothing gives way",
    package: PKG,
    file: DRAG,
    find: "      const layout: TilingLayoutNode = withSplitRatios(tree.layout, byId);\n",
    replace: "      const layout: TilingLayoutNode = tree.layout;\n",
    tests: [LEAST_TEST],
    grep: "what can fit, does: a swap that fits once the panes give way is taken",
  },
  {
    name: "an expand short of room judges a pinned pane at its whole pin (no share of it is tried)",
    package: PKG,
    file: EXPAND,
    find: "        if (o.pin != null) tree = withPin(tree, o.leafId, o.dimension, length);\n",
    replace: "        if (o.pin != null) tree = withPin(tree, o.leafId, o.dimension, o.pin);\n",
    tests: [EXPAND_TEST],
    grep: "a pinned pane opens at the largest pin that leaves the others what they are owed",
  },
  {
    name: "an expand opens a pane that gets no more than its title bar",
    package: PKG,
    file: EXPAND,
    find: "  const stays: Opening[] = openings.filter((o) => noneFits || getsOf(result, o) <= o.bar + EPS);\n",
    replace: "  const stays: Opening[] = openings.filter((o) => getsOf(result, o) <= 0);\n",
    tests: [EXPAND_TEST],
    grep: "stays collapsed where it would get no more than its title bar",
  },
  {
    name: "an expanding pane is owed only the bar it is drawn at (only the panes beside it give way)",
    package: PKG,
    file: EXPAND,
    find: "  for (const tile of tiles) open.delete(tile);\n",
    replace: "",
    tests: [EXPAND_TEST],
    grep: "panes up the tree give way too, not only those beside it",
  },
  {
    name: "short of room, an expand takes only the room beside the pane (the panes up the tree keep theirs)",
    package: PKG,
    file: EXPAND,
    find: "    while ((hi - lo) * span > PIN_STEP_PX) {\n",
    replace: "    while ((hi - lo) * span > PIN_STEP_PX && span < 0) {\n",
    tests: [EXPAND_TEST],
    grep: "short of room, it opens at what is left once the panes up the tree are at what they are owed too",
  },
  {
    name: "panes opened together are expanded one after another, each judged alone",
    package: PKG,
    file: EXPAND,
    find: "  if (ids.length === 0) return { layout, short: [] };\n",
    replace: [
      "  if (ids.length === 0) return { layout, short: [] };",
      "  if (ids.length > 1) {",
      "    let one: TilingLayoutNode = layout;",
      "    const all: TilingFit<string>[] = [];",
      "    for (const id of ids) {",
      "      const step: TilingExpandMany = expandLeavesToFit(one, [id], area, config, collapsedExtentPx);",
      "      one = step.layout;",
      "      all.push(...step.short);",
      "    }",
      "    return { layout: one, short: all };",
      "  }",
      "",
    ].join("\n"),
    tests: [EXPAND_TEST],
    grep: "two panes opened as one change are judged open together",
  },
  {
    name: "an expand opens a pane at its least size, not where it was (collapse then expand is not home)",
    package: PKG,
    file: EXPAND,
    find: "  let result: TilingChange<TilingDragTree, string> = change(expanded, open);\n",
    replace: "  let result: TilingChange<TilingDragTree, string> = change(openings.reduce((t, o) => withPin(t, o.leafId, o.dimension, o.least), expanded), open);\n",
    tests: [EXPAND_TEST],
    grep: "with nothing changed between, the layout comes back as it was",
  },
  {
    name: "the divider that opens two collapsed panes lays them out by itself again (each simply opened, nothing judged)",
    package: PKG,
    file: RENDERER,
    find: "        { x: 0, y: 0, width: stage.width, height: stage.height },\n",
    replace: "        { x: 0, y: 0, width: 0, height: 0 },\n",
    tests: [VOID_TEST],
    grep: "opens both through the one expand",
  },
];

if (process.argv[1] != null && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const run = spawnSync(
    process.execPath,
    [resolve(root, "scripts/mutants.mjs"), "--list-file", `${PKG}/scripts/least-size-mutants.mjs`, ...process.argv.slice(2)],
    { cwd: root, stdio: "inherit" },
  );
  process.exit(run.status ?? 1);
}
