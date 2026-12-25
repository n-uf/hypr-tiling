#!/usr/bin/env node
// Red controls for "a swap carries the pane" (`__tests__/swap-carries-pane.test.ts`): each mutant is one way to get
// the rule wrong, and the law named in its `grep` must fail on it, by name.
//
// The list is read by the repo's runner, which applies each mutant, runs the named test and puts the file back:
//   node scripts/mutants.mjs --list-file packages/hypr-tiling/scripts/swap-carries-mutants.mjs   (from the repo root)
// Run this file directly to do the same: `node packages/hypr-tiling/scripts/swap-carries-mutants.mjs [runner flags]`.

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = "packages/hypr-tiling";
const SWAP = `${PKG}/engine/split/swap.ts`;
const SIZING = `${PKG}/engine/split/sizing.ts`;
const INTERNAL_SLOT = `${PKG}/engine/split/internal-slot.ts`;
const TEST = "__tests__/swap-carries-pane.test.ts";

const CARRIED = "1. carried";
const STAYS = "2. stays";
const COMMUTE = "4. collapse and swap commute";
const PLACE = "5. the dimension follows the place";
const YIELDS = "a pane that lands beside a pane pinned along the split";
const JOIN = "a join keeps the pane's floors";

/** The arriving leaf, as the trade puts it in a leaf's place (the line every field mutant changes). */
const TRADE_LEAF = "    return arriving.get(node.id) ?? node;\n";

/** A field mutant: the arriving pane takes `fields` from the leaf whose place it takes (the place keeps them). */
const keepsInPlace = (name, fields) => ({
  name: `the place keeps the pane's ${name}`,
  package: PKG,
  file: SWAP,
  find: TRADE_LEAF,
  replace: [
    "    const pane: TilingLeafNode | undefined = arriving.get(node.id);",
    `    return pane == null ? node : { ...pane, ${fields.map((f) => `${f}: node.${f}`).join(", ")} };`,
    "",
  ].join("\n"),
  tests: [TEST],
  grep: CARRIED,
});

export const MUTANTS = [
  {
    name: "trade the tiles only (the swap before this rule)",
    package: PKG,
    file: SWAP,
    find: "      [firstLeafId, secondLeaf],\n      [secondLeafId, firstLeaf],\n",
    replace: "      [firstLeafId, { ...firstLeaf, tileId: secondLeaf.tileId }],\n      [secondLeafId, { ...secondLeaf, tileId: firstLeaf.tileId }],\n",
    tests: [TEST],
    grep: CARRIED,
  },
  keepsInPlace("leaf id", ["id"]),
  keepsInPlace("floor (minBBoxPx)", ["minBBoxPx"]),
  keepsInPlace("resize floor", ["resizeFloor"]),
  keepsInPlace("pin (sizing)", ["sizing"]),
  keepsInPlace("collapse", ["collapsed", "collapsedRestore", "collapsedDimension"]),
  {
    name: "the box goes in one dimension only (width)",
    package: PKG,
    file: SWAP,
    find: TRADE_LEAF,
    replace: [
      "    const pane: TilingLeafNode | undefined = arriving.get(node.id);",
      "    return pane == null ? node : pane.minBBoxPx == null ? pane : { ...pane, minBBoxPx: { widthPx: pane.minBBoxPx.widthPx } };",
      "",
    ].join("\n"),
    tests: [TEST],
    grep: CARRIED,
  },
  {
    name: "the restore is read from the place, not carried with the pane",
    package: PKG,
    file: SWAP,
    find: TRADE_LEAF,
    replace: [
      "    const pane: TilingLeafNode | undefined = arriving.get(node.id);",
      "    return pane == null ? node : pane.collapsed === true ? { ...pane, collapsedRestore: node.collapsedRestore } : pane;",
      "",
    ].join("\n"),
    tests: [TEST],
    grep: COMMUTE,
  },
  {
    name: "the ratios go with the panes too",
    package: PKG,
    file: SWAP,
    find: "  return normalizeStaticAxisFill(settleArrivedPins(traded, new Set<string>([firstLeafId, secondLeafId])));\n",
    replace: [
      "  const shareOf = (tree: TilingLayoutNode, id: string): number | undefined => {",
      '    if (tree.kind !== "split") return undefined;',
      '    if (tree.first.kind === "leaf" && tree.first.id === id) return tree.ratio;',
      '    if (tree.second.kind === "leaf" && tree.second.id === id) return 1 - tree.ratio;',
      "    return shareOf(tree.first, id) ?? shareOf(tree.second, id);",
      "  };",
      "  const own = (child: TilingLayoutNode): number | undefined =>",
      '    child.kind === "leaf" && (child.id === firstLeafId || child.id === secondLeafId) ? shareOf(node, child.id) : undefined;',
      "  const carry = (tree: TilingLayoutNode): TilingLayoutNode => {",
      '    if (tree.kind !== "split") return tree;',
      "    const firstShare: number | undefined = own(tree.first);",
      "    const secondShare: number | undefined = own(tree.second);",
      "    const ratio: number = firstShare ?? (secondShare == null ? tree.ratio : 1 - secondShare);",
      "    return { ...tree, ratio, first: carry(tree.first), second: carry(tree.second) };",
      "  };",
      "  return normalizeStaticAxisFill(settleArrivedPins(carry(traded), new Set<string>([firstLeafId, secondLeafId])));",
      "",
    ].join("\n"),
    tests: [TEST],
    grep: STAYS,
  },
  {
    name: "collapsedDimension goes unchanged across axes",
    package: PKG,
    file: SIZING,
    find: "  if (leaf.collapsedDimension === expectedDimension) {\n    return leaf;\n  }\n",
    replace: "  if (leaf.collapsedDimension != null) {\n    return leaf;\n  }\n",
    tests: [TEST],
    grep: PLACE,
  },
  {
    name: "a swap across axes expands the collapsed pane",
    package: PKG,
    file: SIZING,
    find: "  return collapseLeafNode(expandLeafNode(leaf, null), pinPx, parentAxis);\n",
    replace: "  return expandLeafNode(leaf, null);\n",
    tests: [TEST],
    grep: CARRIED,
  },
  {
    name: "a pin is applied across axes (a height read as a width)",
    package: PKG,
    file: SWAP,
    find: '  if (child.kind !== "leaf" || !arrived.has(child.id) || child.collapsed === true) {\n',
    replace: [
      '  if (child.kind === "leaf" && arrived.has(child.id) && child.collapsed !== true && child.sizing != null) {',
      // Spelled out: the file imports neither `splitAxisDimension` nor its type, and a mutant must fail by its test.
      '    const along: "width" | "height" = axis === "horizontal" ? "width" : "height";',
      '    const crossStatic: boolean = (along === "width" ? child.sizing.height : child.sizing.width) === "static";',
      '    const crossPx: number | undefined = along === "width" ? child.sizing.heightPx : child.sizing.widthPx;',
      '    if (crossStatic && child.sizing[along] !== "static" && crossPx != null) {',
      '      return { ...child, sizing: along === "width" ? { width: "static", widthPx: crossPx } : { height: "static", heightPx: crossPx } };',
      "    }",
      "  }",
      '  if (child.kind !== "leaf" || !arrived.has(child.id) || child.collapsed === true) {',
      "",
    ].join("\n"),
    tests: [TEST],
    grep: CARRIED,
  },
  {
    name: "the arriving pane keeps its pin beside a pin and the resident gives up its own",
    package: PKG,
    file: SWAP,
    find: "    ? demoteAlongAxisStatic(child, axis)\n    : child;\n",
    replace: "    ? child\n    : child;\n",
    tests: [TEST],
    grep: YIELDS,
  },
  {
    name: "a join drops the pane's floors with its pin (group entry as before)",
    package: PKG,
    file: INTERNAL_SLOT,
    find: "  return withoutFields(leaf, TILING_GROUP_MEMBER_DROPPED_FIELDS);\n",
    replace: '  return leaf.sizing == null ? leaf : { id: leaf.id, kind: "leaf", tileId: leaf.tileId };\n',
    tests: [TEST],
    grep: JOIN,
  },
  {
    name: "a rebuilt layout leaves one field the pane owns out (resizeFloor)",
    package: PKG,
    file: `${PKG}/engine/normalize/integrity-internal.ts`,
    find: "  const owned: Partial<TilingLeafNode> = paneOwnedFields(prior);\n",
    replace: "  const { resizeFloor: _left, ...owned }: Partial<TilingLeafNode> = paneOwnedFields(prior);\n",
    tests: ["__tests__/layout-normalize.test.ts"],
    grep: "a rebuilt layout keeps every field the pane owns",
  },
];

if (process.argv[1] != null && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const run = spawnSync(
    process.execPath,
    [resolve(root, "scripts/mutants.mjs"), "--list-file", `${PKG}/scripts/swap-carries-mutants.mjs`, ...process.argv.slice(2)],
    { cwd: root, stdio: "inherit" },
  );
  process.exit(run.status ?? 1);
}
