#!/usr/bin/env node
// Red controls for live per-tile minimum bounding boxes (`TilingTile.minBBoxPx`):
// M1 in `__tests__/tile-min-bbox.test.ts` and M2-M3 in `__tests__/tile-min-bbox-renderer.test.tsx`.
// Each mutant is one way to violate a finalized rule, and its named test must fail on it.
//
// Run via the repo's runner from the repo root:
//   node scripts/mutants.mjs --list-file packages/hypr-tiling/scripts/tile-min-bbox-mutants.mjs
// Or directly:
//   node packages/hypr-tiling/scripts/tile-min-bbox-mutants.mjs [runner flags]

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = "packages/hypr-tiling";
const LEAST = `${PKG}/engine/least-size/tile-sizing.ts`;
const PANE_SIZING = `${PKG}/engine/pane-sizing.ts`;
const FOLD_LAYOUT = `${PKG}/engine/fold-layout/floors.ts`;
const LEAF_GEOMETRY = `${PKG}/engine/leaf-geometry/split-tree.ts`;
const COMMAND_HANDLE = `${PKG}/react/renderer/single/commands/use-command-handle.ts`;
const IDLE_SETTLE = `${PKG}/react/renderer/single/commands/use-idle-settle.ts`;
const DRAG_SETTLE = `${PKG}/react/renderer/single/input/use-drag-settle.ts`;
const HIT_BUILD = `${PKG}/react/renderer/drag-hit-session.ts`;

const M1_TEST = "__tests__/tile-min-bbox.test.ts";
const M2_M3_TEST = "__tests__/tile-min-bbox-renderer.test.tsx";

export const MUTANTS = [
  {
    name: "M1: ignore tile.minBBoxPx in resolveLeafMinBBoxPx",
    package: PKG,
    file: LEAST,
    find: '  return positivePx(dimension === "width" ? tileMinBBox?.widthPx : tileMinBBox?.heightPx);\n',
    replace: "  return undefined;\n",
    tests: [M1_TEST],
    grep: "M1",
  },
  {
    name: "M1: let tile.minBBoxPx beat leaf.minBBoxPx",
    package: PKG,
    file: LEAST,
    find: [
      "  const leafPx: number | undefined = positivePx(",
      '    dimension === "width" ? leaf.minBBoxPx?.widthPx : leaf.minBBoxPx?.heightPx,',
      "  );",
      "  if (leafPx != null) return leafPx;",
      "  if (tiles == null) return undefined;",
      "  let tileMinBBox: TilingMinBBoxPx | undefined;",
      "  if (isTileSizingArray(tiles)) {",
      "    const tile = tiles.find((candidate): boolean => candidate.id === leaf.tileId);",
      "    tileMinBBox = tile?.minBBoxPx;",
      "  } else {",
      "    tileMinBBox = tiles.get(leaf.tileId)?.minBBoxPx;",
      "  }",
      '  return positivePx(dimension === "width" ? tileMinBBox?.widthPx : tileMinBBox?.heightPx);',
      "",
    ].join("\n"),
    replace: [
      "  const leafPx: number | undefined = positivePx(",
      '    dimension === "width" ? leaf.minBBoxPx?.widthPx : leaf.minBBoxPx?.heightPx,',
      "  );",
      "  if (tiles != null) {",
      "    let tileMinBBox: TilingMinBBoxPx | undefined;",
      "    if (isTileSizingArray(tiles)) {",
      "      const tile = tiles.find((candidate): boolean => candidate.id === leaf.tileId);",
      "      tileMinBBox = tile?.minBBoxPx;",
      "    } else {",
      "      tileMinBBox = tiles.get(leaf.tileId)?.minBBoxPx;",
      "    }",
      '    const tilePx: number | undefined = positivePx(dimension === "width" ? tileMinBBox?.widthPx : tileMinBBox?.heightPx);',
      "    if (tilePx != null) return tilePx;",
      "  }",
      "  return leafPx;",
      "",
    ].join("\n"),
    tests: [M1_TEST],
    grep: "M1",
  },
  {
    name: "M1: let 0 on tile.minBBoxPx opt out instead of falling through",
    package: PKG,
    file: LEAST,
    find: '  return positivePx(dimension === "width" ? tileMinBBox?.widthPx : tileMinBBox?.heightPx);\n',
    replace: [
      '  const raw: number | undefined = dimension === "width" ? tileMinBBox?.widthPx : tileMinBBox?.heightPx;',
      "  return raw != null && Number.isFinite(raw) && raw >= 0 ? raw : undefined;",
      "",
    ].join("\n"),
    tests: [M1_TEST],
    grep: "M1",
  },
  {
    name: "M1: skip direct-child tab-group Math.max aggregation in foldPaneFloorPx",
    package: PKG,
    file: FOLD_LAYOUT,
    find: [
      '  } else if (pane.kind === "group" && pane.members.length > 0) {',
      "    asked = 0;",
      "    for (const member of pane.members) {",
      "      asked = Math.max(asked, resolveLeafMinBBoxPx(member, dimension, tiles) ?? fallbackAsked);",
      "    }",
      "",
    ].join("\n"),
    replace: "",
    tests: [M1_TEST],
    grep: "M1",
  },
  {
    name: "M1: skip direct-child tab-group Math.max aggregation in resolveAlongAxisMinPaneSizePx",
    package: PKG,
    file: PANE_SIZING,
    find: [
      '  if (child.kind === "group" && child.members.length > 0) {',
      "    let maxFloorPx: number = 0;",
      "    for (const member of child.members) {",
      "      maxFloorPx = Math.max(maxFloorPx, resolveLeafMinBBoxPx(member, dimension, tiles) ?? fallbackPx);",
      "    }",
      "    return maxFloorPx;",
      "  }",
      "",
    ].join("\n"),
    replace: "",
    tests: [M1_TEST],
    grep: "M1",
  },
  {
    name: "M1: omit tileMinKey from leaf-geometry memo key",
    package: PKG,
    file: LEAF_GEOMETRY,
    find: "  const configKey: string = tileEntry.key.length === 0 ? baseKey : `${baseKey}|${tileEntry.key}`;\n",
    replace: "  const configKey: string = baseKey;\n",
    tests: [M1_TEST],
    grep: "M1",
  },
  {
    name: "M2: rebuild drag hit session when tiles change mid-drag",
    package: PKG,
    file: HIT_BUILD,
    find: "  if (known.width === inputs.width && known.height === inputs.height && sameConfig && sameLayoutTree(known.layout, inputs.layout)) {\n",
    replace: "  if (known.width === inputs.width && known.height === inputs.height && sameConfig && sameLayoutTree(known.layout, inputs.layout) && known.tiles === inputs.tiles) {\n",
    tests: [M2_M3_TEST],
    grep: "M2",
  },
  {
    name: "M2: read fresh tiles instead of the drag session lift snapshot in deriveDropCommit",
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
    tests: [M2_M3_TEST],
    grep: "M2",
  },
  {
    name: "M3: drop tileSizingKey from seenCommandInputsRef",
    package: PKG,
    file: COMMAND_HANDLE,
    find: "      seen.tileSizingKey !== tileSizingKey ||\n",
    replace: "",
    tests: [M2_M3_TEST],
    grep: "M3",
  },
  {
    name: "M3: compare tiles by identity instead of canonical tileSizingKey in seenCommandInputsRef",
    package: PKG,
    file: COMMAND_HANDLE,
    find: "      seen.tileSizingKey !== tileSizingKey ||\n",
    replace: "      seen.tileSizingKey !== tileSizingKey || seen.expectedTileIds !== expectedTileIds ||\n",
    tests: [M2_M3_TEST],
    grep: "M3",
  },
  {
    name: "M3: fingerprint all pool tiles instead of scoping tileSizingKey to active-layout leaves",
    package: PKG,
    file: LEAST,
    find: "export function tileSizingEntryForLayout(\n  layout: TilingLayoutNode | null,\n  tiles: TilingTileSizingSource | undefined,\n): TileSizingEntry {\n  if (layout == null || tiles == null) return EMPTY_TILE_SIZING;\n",
    replace: "export function tileSizingEntryForLayout(\n  layout: TilingLayoutNode | null,\n  tiles: TilingTileSizingSource | undefined,\n): TileSizingEntry {\n  if (layout == null || tiles == null) return EMPTY_TILE_SIZING;\n  return tileSizingEntryForSource(tiles);\n",
    tests: [M2_M3_TEST],
    grep: "M3",
  },
  {
    name: "M3: trigger rest-time normalizeLayout when tileSizingKey is active",
    package: PKG,
    file: IDLE_SETTLE,
    find: "    if (!tileCoverageBroken && !fillSlackBroken) {\n      return;\n    }\n",
    replace: "    if (!tileCoverageBroken && !fillSlackBroken && stage.size.tileSizingKey.length === 0) {\n      return;\n    }\n",
    tests: [M2_M3_TEST],
    grep: "M3",
  },
];

if (process.argv[1] != null && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const run = spawnSync(
    process.execPath,
    [resolve(root, "scripts/mutants.mjs"), "--list-file", `${PKG}/scripts/tile-min-bbox-mutants.mjs`, ...process.argv.slice(2)],
    { cwd: root, stdio: "inherit" },
  );
  process.exit(run.status ?? 1);
}
