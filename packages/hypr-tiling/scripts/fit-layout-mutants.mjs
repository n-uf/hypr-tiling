#!/usr/bin/env node
// Red controls for start-ratio fitting (`fitLayoutToContent` and `measureLayoutLeastExtent`).
// Run via the repo's runner from the repo root:
//   node scripts/mutants.mjs --list-file packages/hypr-tiling/scripts/fit-layout-mutants.mjs

const PKG = "packages/hypr-tiling";
const FIT = `${PKG}/engine/fit-layout.ts`;
const LEAST = `${PKG}/engine/least-size.ts`;
const TEST = "__tests__/fit-layout.test.ts";

export const MUTANTS = [
  {
    name: "fit-collapsed-natural: default collapsed extent to 28 instead of 40",
    package: PKG,
    file: LEAST,
    find: "  return positivePx(config.collapsedExtentPx) ?? TILING_DEFAULT_COLLAPSED_EXTENT_PX;\n",
    replace: "  return positivePx(config.collapsedExtentPx) ?? 28;\n",
    tests: [TEST],
    grep: "fit-collapsed-natural",
  },
  {
    name: "fit-group-natural: read only activeMemberId for group natural size",
    package: PKG,
    file: FIT,
    find: [
      "    for (const member of slot.members) {",
      "      if (member.collapsed === true) {",
      "        continue;",
      "      }",
      "      const size = askNatural(member.tileId);",
      "      maxWidth = Math.max(maxWidth, size.width);",
      "      maxHeight = Math.max(maxHeight, size.height);",
      "    }",
      "",
    ].join("\n"),
    replace: [
      "    const active = slot.members.find((m) => m.id === slot.activeMemberId) ?? slot.members[0];",
      "    if (active && active.collapsed !== true) {",
      "      const size = askNatural(active.tileId);",
      "      maxWidth = size.width;",
      "      maxHeight = size.height;",
      "    }",
      "",
    ].join("\n"),
    tests: [TEST],
    grep: "fit-group-natural",
  },
  {
    name: "fit-live-tile-sizing: ignore options.tiles in fitLayoutToContent",
    package: PKG,
    file: FIT,
    find: "  const mapped = mapUnfoldedForFit(layout, config, options?.tiles);\n",
    replace: "  const mapped = mapUnfoldedForFit(layout, config, undefined);\n",
    tests: [TEST],
    grep: "fit-live-tile-sizing",
  },
  {
    name: "fit-collapsed-natural: ignore bare collapsed leaf without sizing",
    package: PKG,
    file: FIT,
    find: "  if (node.kind === \"leaf\" && node.collapsed === true && (node.collapsedDimension ?? dimension) === dimension) {\n    return { length: titleBarPx(config), keep: true };\n  }\n",
    replace: "",
    tests: [TEST],
    grep: "fit-collapsed-natural",
  },
  {
    name: "fit-collapsed-natural: read natural size on collapsed leaf",
    package: PKG,
    file: FIT,
    find: "      return slot.collapsed === true ? { width: 0, height: 0 } : askNatural(slot.tileId);\n",
    replace: "      return askNatural(slot.tileId);\n",
    tests: [TEST],
    grep: "fit-collapsed-natural",
  },
  {
    name: "fit-partial-and-idempotent: return new split object even when ratio is unchanged",
    package: PKG,
    file: FIT,
    find: "  if (first === node.first && second === node.second && ratio === node.ratio) {\n    return node;\n  }\n",
    replace: "",
    tests: [TEST],
    grep: "fit-partial-and-idempotent",
  },
  {
    name: "fit-partial-and-idempotent: compute short report even when one dimension is 0",
    package: PKG,
    file: FIT,
    find: "  if (!bothMeasured) {\n    return { layout: next, short: null };\n  }\n",
    replace: "",
    tests: [TEST],
    grep: "fit-partial-and-idempotent",
  },
];
