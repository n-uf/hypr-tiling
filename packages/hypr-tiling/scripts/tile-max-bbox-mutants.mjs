#!/usr/bin/env node
// Red controls for live per-tile maximum bounding boxes (`TilingTile.maxBBoxPx`):
// H-C1 and engine H-C2 in `__tests__/tile-max-bbox.test.ts`,
// renderer H-C2 and H-C3 in `__tests__/tile-max-bbox-renderer.test.tsx`.
// Each mutant is one way to violate a finalized rule, and its named test must fail on it.
//
// Run via the repo's runner from the repo root:
//   node scripts/mutants.mjs --list-file packages/hypr-tiling/scripts/tile-max-bbox-mutants.mjs
// Or directly:
//   node packages/hypr-tiling/scripts/tile-max-bbox-mutants.mjs [runner flags]

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = "packages/hypr-tiling";
const LEAST = `${PKG}/engine/least-size/bounds.ts`;
const TILE_SIZING = `${PKG}/engine/least-size/tile-sizing.ts`;
const LEAF_GEOMETRY = `${PKG}/engine/leaf-geometry/split-tree.ts`;
const NORMALIZE = `${PKG}/engine/normalize/geometry.ts`;
const DIVIDER = `${PKG}/react/renderer/single/commands/use-divider-handlers.ts`;
const IDLE_SETTLE = `${PKG}/react/renderer/single/commands/use-idle-settle.ts`;
const DRAG_SETTLE = `${PKG}/react/renderer/single/input/use-drag-settle.ts`;
const SPLIT_DIVIDER = `${PKG}/react/renderer/split-divider.ts`;
const HIT_BUILD = `${PKG}/react/renderer/drag-hit-session.ts`;

const ENGINE_TEST = "__tests__/tile-max-bbox.test.ts";
const RENDERER_TEST = "__tests__/tile-max-bbox-renderer.test.tsx";

export const MUTANTS = [
  {
    name: "H-C1: use active-member-only maxBBoxPx on tab groups instead of all members",
    package: PKG,
    file: LEAST,
    find: [
      "function groupMaxPx(",
      "  group: TilingGroupNode,",
      "  tileSizing: FrozenTileSizingMap,",
      "): MaxPx | undefined {",
      "  if (group.members.length === 0) return undefined;",
      "  let width = 0;",
      "  let height = 0;",
      "  for (const member of group.members) {",
      "    const maxBBox: TilingMaxBBoxPx | undefined = tileSizing.get(member.tileId)?.maxBBoxPx;",
      "    width = Math.max(width, capPx(maxBBox?.widthPx));",
      "    height = Math.max(height, capPx(maxBBox?.heightPx));",
      "  }",
      "",
    ].join("\n"),
    replace: [
      "function groupMaxPx(",
      "  group: TilingGroupNode,",
      "  tileSizing: FrozenTileSizingMap,",
      "): MaxPx | undefined {",
      "  if (group.members.length === 0) return undefined;",
      "  const active = group.members.find((m) => m.id === group.activeMemberId) ?? group.members[0]!;",
      "  const activeMax = tileSizing.get(active.tileId)?.maxBBoxPx;",
      "  const width = capPx(activeMax?.widthPx);",
      "  const height = capPx(activeMax?.heightPx);",
      "",
    ].join("\n"),
    tests: [ENGINE_TEST],
    grep: "H-C1",
  },
  {
    name: "H-C1: aggregate tab-group maxBBoxPx with Math.min instead of Math.max",
    package: PKG,
    file: LEAST,
    find: [
      "  let width = 0;",
      "  let height = 0;",
      "  for (const member of group.members) {",
      "    const maxBBox: TilingMaxBBoxPx | undefined = tileSizing.get(member.tileId)?.maxBBoxPx;",
      "    width = Math.max(width, capPx(maxBBox?.widthPx));",
      "    height = Math.max(height, capPx(maxBBox?.heightPx));",
      "  }",
      "",
    ].join("\n"),
    replace: [
      "  let width = Number.POSITIVE_INFINITY;",
      "  let height = Number.POSITIVE_INFINITY;",
      "  for (const member of group.members) {",
      "    const maxBBox: TilingMaxBBoxPx | undefined = tileSizing.get(member.tileId)?.maxBBoxPx;",
      "    width = Math.min(width, capPx(maxBBox?.widthPx));",
      "    height = Math.min(height, capPx(maxBBox?.heightPx));",
      "  }",
      "",
    ].join("\n"),
    tests: [ENGINE_TEST],
    grep: "H-C1",
  },
  {
    name: "H-C1: omit geometry.caps in splitSidesOf",
    package: PKG,
    file: LEAF_GEOMETRY,
    find: "    const cap: number | undefined = caps?.[index];\n",
    replace: "    const cap: number | undefined = undefined;\n",
    tests: [ENGINE_TEST],
    grep: "H-C1",
  },
  {
    name: "H-C2: omit max in dividerRatio",
    package: PKG,
    file: SPLIT_DIVIDER,
    find: [
      "    { need: first.need, net: first.net, ...(first.max != null ? { max: first.max } : {}) },",
      "    { need: second.need, net: second.net, ...(second.max != null ? { max: second.max } : {}) },",
      "",
    ].join("\n"),
    replace: [
      "    { need: first.need, net: first.net },",
      "    { need: second.need, net: second.net },",
      "",
    ].join("\n"),
    tests: [RENDERER_TEST],
    grep: "H-C2",
  },
  {
    name: "H-C2: pass max into repairRatios (violating anti-ratcheting rule)",
    package: PKG,
    file: NORMALIZE,
    find: "  const capFreeTiles: TilingTileSizingSource | undefined = tileMinOnlyForLayout(node, tiles);\n",
    replace: "  const capFreeTiles: TilingTileSizingSource | undefined = tiles;\n",
    tests: [ENGINE_TEST],
    grep: "H-C2",
  },
  {
    name: "H-C2: step keyboard nudge from raw node.ratio instead of drawn dividerRatio",
    package: PKG,
    file: DIVIDER,
    find: [
      "      const drawnRatio: number = dividerRatio(",
      "        node.ratio,",
      "        containerSizePx,",
      "        gutterPx,",
      "        sides.a,",
      "        sides.b,",
      "      );",
      "",
    ].join("\n"),
    replace: "      const drawnRatio: number = node.ratio;\n",
    tests: [RENDERER_TEST],
    grep: "H-C2",
  },
  {
    name: "H-C3: omit maxBBoxPx from tileSizingKeyForLayout serialization",
    package: PKG,
    file: TILE_SIZING,
    find: '      return `${id}\\u001f${minBBox?.widthPx ?? ""}\\u001f${minBBox?.heightPx ?? ""}\\u001f${maxBBox?.widthPx ?? ""}\\u001f${maxBBox?.heightPx ?? ""}`;\n',
    replace: '      return `${id}\\u001f${minBBox?.widthPx ?? ""}\\u001f${minBBox?.heightPx ?? ""}`;\n',
    tests: [RENDERER_TEST],
    grep: "H-C3",
  },
  {
    name: "H-C3: rebuild nextDragHitSession when tileSizingKey / tiles change mid-drag",
    package: PKG,
    file: HIT_BUILD,
    find: "  if (known.width === inputs.width && known.height === inputs.height && sameConfig && sameLayoutTree(known.layout, inputs.layout)) {\n",
    replace: "  if (known.width === inputs.width && known.height === inputs.height && sameConfig && sameLayoutTree(known.layout, inputs.layout) && known.tiles === inputs.tiles) {\n",
    tests: [RENDERER_TEST],
    grep: "H-C3",
  },
  {
    name: "H-C3: read live tiles instead of frozen lift snapshot in deriveDropCommit",
    package: PKG,
    file: DRAG_SETTLE,
    find: [
      "    const commitTileSizing: FrozenTileSizingMap | undefined =",
      "      dragHitRef.current != null ? dragHitRef.current.session.tiles : activeTileSizingRef.current;",
      "    const committed: TilingAfter<TilingDragTree, string> | null =",
      '      dragState.outcome === "commit" && dragState.resolvedTarget != null',
      "        ? deriveDropCommit({",
      "            layout,",
      "            sourceLeafId: dragState.sourceLeafId,",
      "            target: dragState.resolvedTarget,",
      "            subject: dragState.subject,",
      "            container: viewportSizeRef.current,",
      "            config: configRef.current,",
      "            tiles: commitTileSizing,",
      "            drag: dragHitRef.current?.session.drag ?? null,",
      "",
    ].join("\n"),
    replace: [
      "    const commitTileSizing: FrozenTileSizingMap | undefined = activeTileSizingRef.current;",
      "    const committed: TilingAfter<TilingDragTree, string> | null =",
      '      dragState.outcome === "commit" && dragState.resolvedTarget != null',
      "        ? deriveDropCommit({",
      "            layout,",
      "            sourceLeafId: dragState.sourceLeafId,",
      "            target: dragState.resolvedTarget,",
      "            subject: dragState.subject,",
      "            container: viewportSizeRef.current,",
      "            config: configRef.current,",
      "            tiles: activeTileSizingRef.current,",
      "            drag: null,",
      "",
    ].join("\n"),
    tests: [RENDERER_TEST],
    grep: "H-C3",
  },
  {
    name: "H-C3: trigger rest-time normalizeLayout on maxBBoxPx change",
    package: PKG,
    file: IDLE_SETTLE,
    find: "    if (!tileCoverageBroken && !fillSlackBroken) {\n      return;\n    }\n",
    replace: "    if (!tileCoverageBroken && !fillSlackBroken && stage.size.tileSizingKey.length === 0) {\n      return;\n    }\n",
    tests: [RENDERER_TEST],
    grep: "H-C3",
  },
];

if (process.argv[1] != null && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const run = spawnSync(
    process.execPath,
    [resolve(root, "scripts/mutants.mjs"), "--list-file", `${PKG}/scripts/tile-max-bbox-mutants.mjs`, ...process.argv.slice(2)],
    { cwd: root, stdio: "inherit" },
  );
  process.exit(run.status ?? 1);
}
