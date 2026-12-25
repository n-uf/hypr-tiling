#!/usr/bin/env node
// Red controls for each pane's least size, "a drop breaks no pane" and "an expand draws the stored layout"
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
const LEAST = `${PKG}/engine/least-size/bounds.ts`;
const DRAG_OPS = `${PKG}/engine/drag-tree/ops.ts`;
const DRAG_MOVES = `${PKG}/engine/drag-tree/moves.ts`;
const EXPAND = `${PKG}/engine/expand.ts`;
const DIVIDER = `${PKG}/react/renderer/single/commands/use-divider-handlers.ts`;
const SPLIT_BOX = `${PKG}/react/renderer/single/branch/split-box.ts`;
const FOLD_CACHE = `${PKG}/engine/fold-layout/cache.ts`;
const LEAF_GEOMETRY = `${PKG}/engine/leaf-geometry/resolve.ts`;
const FOLD_RENDERER_TEST = "__tests__/fold-renderer.test.tsx";
const DRAWN_DECISION_TEST = "__tests__/drawn-split-decision.test.ts";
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
    find: '    height: resolveLeafMinBBoxPx(leaf, "height", tileMins) ?? chainPx(boundaries.height, config, "height"),\n',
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
    file: DRAG_MOVES,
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
    file: DRAG_OPS,
    find: "      const layout: TilingLayoutNode = withSplitRatios(tree.layout, byId);\n",
    replace: "      const layout: TilingLayoutNode = tree.layout;\n",
    tests: [LEAST_TEST],
    grep: "what can fit, does: a swap that fits once the panes give way is taken",
  },
  {
    // `min` answered from the tree the drag started with (the lift's), not the tree being laid out: a pane is then owed
    // the least size of the place it left.
    name: "min is read from the before tree, not the tree being laid out",
    package: PKG,
    file: DRAG_OPS,
    find: "    min: params.min ?? laid.min,\n",
    replace: "    min: params.min ?? ((pane: string): { width: number; height: number } => laid.min(pane, foldSplitOf(params.layout))),\n",
    tests: [LEAST_TEST],
    grep: "a place taken leaves every pane what it is owed",
  },
  // An expand: placement's `layOutExpand` (the law is the stored layout with the pane open; the exception is placement's).
  {
    name: "an expand goes through layOutChange",
    package: PKG,
    file: EXPAND,
    find: 'import { layOutExpand, type Rect, type TilingCollapsed, type TilingExpand as PlacementExpand } from "@n-uf/placement/tiling";\n',
    replace: [
      'import { layOutChange, type Rect, type TilingCollapsed, type TilingExpand as PlacementExpand } from "@n-uf/placement/tiling";',
      "// The old path: the openers as `first` of a change, so each is owed its least size where the stored layout gives it more.",
      "const layOutExpand = <T, K>(tree: T, collapsed: ReadonlyMap<K, TilingCollapsed>, options: Parameters<typeof layOutChange<T, K>>[2]): PlacementExpand<T, K> => ({",
      "  ...layOutChange<T, K>(tree, new Map(), options, { first: [...collapsed.keys()] }),",
      "  refused: null,",
      "});",
      "",
    ].join("\n"),
    tests: [EXPAND_TEST],
    grep: "an expand draws the stored layout with the pane open",
  },
  {
    name: "an expand is told its panes hold nothing collapsed (every opener is taken for held at its bar)",
    package: PKG,
    file: EXPAND,
    find: "length: leastShut(leaf.tileId)[dimension] });\n",
    replace: "length: Number.POSITIVE_INFINITY });\n",
    tests: [EXPAND_TEST],
    grep: "an expand draws the stored layout with the pane open",
  },
  {
    name: "a refused expand opens the panes (the layout comes back opened, not as it was)",
    package: PKG,
    file: EXPAND,
    find: "if (result.refused != null) return { layout, short:",
    replace: "if (result.refused != null) return { layout: expanded, short:",
    tests: [EXPAND_TEST],
    grep: "is refused where nothing can be spared",
  },
  {
    name: "a refused expand opens the panes that can open (one refused does not keep the others shut)",
    package: PKG,
    file: EXPAND,
    find: "if (result.refused != null) return { layout, short:",
    replace: "if (result.refused != null) return { layout: setLeafCollapsed(layout, ids.find((id) => findLeafById(layout, id)?.tileId !== result.refused!.pane) ?? ids[0]!, false, collapsedExtentPx), short:",
    tests: [EXPAND_TEST],
    grep: "is all or nothing",
  },
  {
    name: "the divider that opens two collapsed panes lays them out by itself again (each simply opened, nothing judged)",
    package: PKG,
    file: DIVIDER,
    find: "        { x: 0, y: 0, width: stage.width, height: stage.height },\n",
    replace: "        { x: 0, y: 0, width: 0, height: 0 },\n",
    tests: [VOID_TEST],
    grep: "the stage is measured, the exception applies",
  },
  // `min` is answered for the tree being laid out (a root), on every path: a subtree would lose its ancestors' floors.
  {
    name: "min answers a subtree like a root (no guard on the tree it is asked for)",
    package: PKG,
    file: FOLD_CACHE,
    find: 'if (!ROOTS.has(tree)) throw new Error("hypr-tiling: placement asked a least size for a subtree',
    replace: 'if (ROOTS.has(tree) && false) throw new Error("hypr-tiling: placement asked a least size for a subtree',
    tests: [LEAST_TEST],
    grep: "a mapped subtree is refused",
  },
  // The renderer draws a kept split from the plan's decision, which the layout made with `min`.
  {
    name: "renderer: a kept split decided again from its sides instead of drawn from the plan's decision",
    package: PKG,
    file: SPLIT_BOX,
    find: "      ? kept.decision\n",
    replace: "      ? undefined\n",
    tests: [FOLD_RENDERER_TEST],
    grep: "drawn from the plan's decision",
  },
  // A split on the way to the maximized pane draws no sides of its own: it is counted apart, so a seen split decided
  // alone shows as a count of its own kind.
  {
    name: "renderer: a split on the way to a maximized pane counted as an ordinary split decided alone",
    package: PKG,
    file: LEAF_GEOMETRY,
    find: '${input.onMaximizePath ? "maximize path " : ""}',
    replace: "",
    tests: [FOLD_RENDERER_TEST, DRAWN_DECISION_TEST],
  },
  // A split decided alone on a fixed length is the one second-path split that would read a least size.
  {
    name: "a split decided alone on a fixed length is not flagged",
    package: PKG,
    file: LEAF_GEOMETRY,
    find: 'const readsLeast: boolean = decision.step === "fixed";',
    replace: "const readsLeast: boolean = false;",
    tests: [DRAWN_DECISION_TEST],
    grep: "says so for one that is seen",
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
