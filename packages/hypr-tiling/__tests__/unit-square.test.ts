import { describe, expect, it } from "@jest/globals";
import { masterStack } from "@n-uf/placement/tiling";
import { collectLeafFootprints, collectNormalizedLeafFootprints, type TilingLeafFootprint } from "../engine/leaf-geometry";
import type { TilingLayoutNode, TilingSplitNode } from "../engine/types";
import { randomTree, seeded, tilesOf } from "./golden/cases";

// Directional focus reads the tree's shape, not any size: the layout laid out in a unit square is the tree's halves.
// Every binary split cuts its box in half along its axis, with no gap, no floor and no fixed length (a pin, a collapsed
// pane or a minimum size means nothing in a 1-unit box), a master split is laid out by placement's master layout at its
// own stored ratio, and a group shows its active member (none, if it has none). The halves are computed here from the
// tree alone and compared with `collectNormalizedLeafFootprints`, over seeded trees with pins, minimum sizes, collapsed
// panes, masters and groups. The property takes the reader as a parameter; the mutant arm swaps in the layout the unit
// square used to take (with the px floors and pins in play), which must differ on some of them.

type UnitSquare = (tree: TilingLayoutNode) => ReadonlyArray<TilingLeafFootprint>;

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The slots of a master split, flattened in reading order (its descendant leaves and groups). */
const slotsOf = (node: TilingLayoutNode): TilingLayoutNode[] => (node.kind === "split" ? [...slotsOf(node.first), ...slotsOf(node.second)] : [node]);

/** The halves layout, from the tree alone. */
function halves(node: TilingLayoutNode, box: Box, out: Map<string, Box>): void {
  if (node.kind === "leaf") {
    out.set(node.id, box);
    return;
  }
  if (node.kind === "group") {
    if (node.members.some((member) => member.id === node.activeMemberId)) out.set(node.activeMemberId, box);
    return;
  }
  if (node.layoutMode === "master") {
    const slots = slotsOf(node);
    const rects = masterStack(
      slots.map((_slot, index) => index),
      { x: box.left, y: box.top, width: box.width, height: box.height },
      { gap: 0, ratio: node.ratio, ...(node.masterCount === undefined ? {} : { count: node.masterCount }), ...(node.masterOrientation === undefined ? {} : { side: node.masterOrientation }) },
    );
    for (const [index, rect] of rects) halves(slots[index] as TilingLayoutNode, { left: rect.x, top: rect.y, width: rect.width, height: rect.height }, out);
    return;
  }
  if (node.axis === "horizontal") {
    const width = box.width / 2;
    halves(node.first, { ...box, width }, out);
    halves(node.second, { ...box, left: box.left + width, width }, out);
  } else {
    const height = box.height / 2;
    halves(node.first, { ...box, height }, out);
    halves(node.second, { ...box, top: box.top + height, height }, out);
  }
}

const halvesOf = (tree: TilingLayoutNode): Map<string, Box> => {
  const out = new Map<string, Box>();
  halves(tree, { left: 0, top: 0, width: 1, height: 1 }, out);
  return out;
};

/** Whether `reader`'s unit square is the halves layout: the same panes, each in the same box. */
function equalsHalves(reader: UnitSquare, tree: TilingLayoutNode): boolean {
  const expected = halvesOf(tree);
  const found = reader(tree);
  if (found.length !== expected.size) return false;
  return found.every((footprint) => {
    const box = expected.get(footprint.leafId);
    return (
      box != null &&
      Math.abs(box.left - footprint.left) < 1e-9 &&
      Math.abs(box.top - footprint.top) < 1e-9 &&
      Math.abs(box.width - footprint.width) < 1e-9 &&
      Math.abs(box.height - footprint.height) < 1e-9
    );
  });
}

const ODD_RATIOS: ReadonlyArray<number> = [0, 1, -2, 7, Number.POSITIVE_INFINITY, Number.NaN, 0.05, 0.93];

/** Seeded trees as the layout generator makes them (pins, minimum sizes, collapsed panes, masters, groups), with odd ratios, pinned splits and groups with no active member added. */
function treeOf(seed: number): TilingLayoutNode {
  const r = seeded(54_000 + seed);
  const tree = randomTree(r, tilesOf(2 + Math.floor(r() * 7)), true);
  const add = (node: TilingLayoutNode): TilingLayoutNode => {
    if (node.kind === "group") return r() < 0.25 ? { ...node, activeMemberId: "none" } : node;
    if (node.kind !== "split") return node;
    let out: TilingSplitNode = { ...node, first: add(node.first), second: add(node.second) };
    if (node.layoutMode !== "master" && r() < 0.2) out = { ...out, ratio: ODD_RATIOS[Math.floor(r() * ODD_RATIOS.length)] as number };
    if (r() < 0.12) {
      out = { ...out, sizing: node.axis === "horizontal" ? { width: "static", widthPx: Math.round(120 + r() * 300) } : { height: "static", heightPx: Math.round(120 + r() * 300) } } as TilingSplitNode;
    }
    return out;
  };
  return add(tree);
}

const POPULATION: ReadonlyArray<TilingLayoutNode> = Array.from({ length: 300 }, (_, seed) => treeOf(seed));

/** What the layout generator and the additions put in a tree, by what the property must see through. */
const has = {
  pin: (tree: TilingLayoutNode): boolean => JSON.stringify(tree).includes('"static"'),
  collapsed: (tree: TilingLayoutNode): boolean => JSON.stringify(tree).includes('"collapsed":true'),
  floor: (tree: TilingLayoutNode): boolean => JSON.stringify(tree).includes('"minBBoxPx"') || JSON.stringify(tree).includes('"minPaneSizePx"'),
  master: (tree: TilingLayoutNode): boolean => JSON.stringify(tree).includes('"layoutMode":"master"'),
  group: (tree: TilingLayoutNode): boolean => JSON.stringify(tree).includes('"kind":"group"'),
  deadGroup: (tree: TilingLayoutNode): boolean => JSON.stringify(tree).includes('"activeMemberId":"none"'),
};

/** The layout the unit square used to take: the tree laid out in 1 × 1 with no gap but with the px floors and pins. */
const withFloors: UnitSquare = (tree) => collectLeafFootprints(tree, 0, 0, 1, 1, { gapPx: 0, minPaneSizePx: 0, handleSizePx: 0 });

describe("unit square: the tree's halves", () => {
  it("runs over trees with pins, minimum sizes, collapsed panes, masters and groups (not vacuous)", () => {
    const count = (pick: (tree: TilingLayoutNode) => boolean): number => POPULATION.filter(pick).length;
    expect(POPULATION).toHaveLength(300);
    expect(count(has.pin)).toBeGreaterThan(100);
    expect(count(has.collapsed)).toBeGreaterThan(20);
    expect(count(has.floor)).toBeGreaterThan(100);
    expect(count(has.master)).toBeGreaterThan(30);
    expect(count(has.group)).toBeGreaterThan(20);
    expect(count(has.deadGroup)).toBeGreaterThan(10);
  });

  it("equals the halves layout for every tree, every pane in its own box", () => {
    expect(POPULATION.filter((tree) => !equalsHalves(collectNormalizedLeafFootprints, tree)).length).toBe(0);
  });

  it("the mutant that lays the unit square out with the floors differs from the halves on many trees", () => {
    // Placement squeezes a split that cannot fit its floors in proportion to what each side needs, so a nested side
    // takes more than half of a 1-unit box even with no pin; the halves never do.
    const differing = POPULATION.filter((tree) => !equalsHalves(withFloors, tree));
    expect(differing.length).toBeGreaterThan(100);
    expect(differing.filter((tree) => !has.pin(tree) && !has.floor(tree) && !has.collapsed(tree)).length).toBeGreaterThan(5);
    expect(differing.filter((tree) => has.pin(tree) || has.collapsed(tree)).length).toBeGreaterThan(50);
  });

  describe("hand-written cases", () => {
    const L = (id: string, extra: object = {}): TilingLayoutNode => ({ kind: "leaf", id, tileId: id, ...extra }) as TilingLayoutNode;
    const S = (axis: "horizontal" | "vertical", ratio: number, first: TilingLayoutNode, second: TilingLayoutNode, extra: object = {}): TilingLayoutNode =>
      ({ kind: "split", id: `${first.id}-${second.id}`, axis, ratio, first, second, ...extra }) as TilingLayoutNode;
    const boxes = (tree: TilingLayoutNode): Record<string, number[]> =>
      Object.fromEntries(collectNormalizedLeafFootprints(tree).map((f) => [f.leafId, [f.left, f.top, f.width, f.height]]));

    it("a pinned, collapsed and floored row in a column is quarters and halves", () => {
      const tree = S(
        "vertical",
        0.9,
        S("horizontal", 0.2, L("A", { sizing: { width: "static", widthPx: 300 } }), L("B", { minBBoxPx: { widthPx: 400, heightPx: 400 }, resizeFloor: "body" })),
        S("horizontal", 0.7, L("C", { collapsed: true, collapsedDimension: "width", sizing: { width: "static", widthPx: 40 } }), L("D")),
      );
      expect(boxes(tree)).toEqual({ A: [0, 0, 0.5, 0.5], B: [0.5, 0, 0.5, 0.5], C: [0, 0.5, 0.5, 0.5], D: [0.5, 0.5, 0.5, 0.5] });
      expect(withFloors(tree).find((f) => f.leafId === "C")?.width).not.toBe(0.5);
    });

    it("a master split keeps its own ratio: 0.3 of the width for the master pane, the stack in halves", () => {
      const tree = S("horizontal", 0.3, L("A"), S("horizontal", 0.5, L("B"), L("C")), { layoutMode: "master", masterCount: 1, masterOrientation: "left" });
      const found = boxes(tree);
      expect(found.A).toEqual([0, 0, 0.3, 1]);
      expect(found.B?.map((v) => Math.round(v * 1e9) / 1e9)).toEqual([0.3, 0, 0.7, 0.5]);
      expect(found.C?.map((v) => Math.round(v * 1e9) / 1e9)).toEqual([0.3, 0.5, 0.7, 0.5]);
    });

    it("a group shows its active member, and one with no active member shows nothing", () => {
      const group = (active: string): TilingLayoutNode => ({ kind: "group", id: "G", members: [L("m1"), L("m2")], activeMemberId: active }) as TilingLayoutNode;
      expect(boxes(S("horizontal", 0.5, L("A"), group("m2")))).toEqual({ A: [0, 0, 0.5, 1], m2: [0.5, 0, 0.5, 1] });
      expect(boxes(S("horizontal", 0.5, L("A"), group("none")))).toEqual({ A: [0, 0, 0.5, 1] });
    });
  });
});
