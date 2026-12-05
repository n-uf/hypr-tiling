/**
 * A collapse belongs to its pane. Beside a collapsed pane the sibling takes the rest, pinned or not; its pin is stored
 * and not drawn. A collapse or an expand writes nothing but its own pane.
 *
 * The fill rule (`normalizeStaticAxisFill`) drops a pin only where two pinned children share a split and neither is a
 * collapsed leaf: the second yields. These tests hold every writer to that: collapse and expand in either order and on
 * either axis, sizing beside a collapsed pane, removal, insertion and the workspace move, a drag drop, the repair, and
 * what is drawn. A property over generated layouts closes it.
 */
import { describe, expect, it } from "@jest/globals";
import {
  findGroupContainingLeaf,
  findLeafById,
  insertLeafInto,
  normalizeStaticAxisFill,
  readLeafNodeIds,
  removeLeafTile,
  setLeafCollapsed,
  setLeafSizing,
} from "../engine/state";
import { repairLayout } from "../engine/layout-normalize";
import { resolveFoldPlan } from "../engine/fold-plan";
import { resolveLayoutGeometry, type TilingRect } from "../engine/leaf-geometry";
import { createLayoutTilingDrag } from "../engine/tiling-drag-tree";
import {
  createWorkspace,
  moveLeafToWorkspace,
  workspaceSetOfLayout,
  type TilingWorkspace,
  type TilingWorkspaceSet,
} from "../engine/workspace-set";
import type {
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingPaneSizing,
  TilingSplitAxis,
  TilingSplitNode,
} from "../engine/types";
import { CONFIGS, randomTree, seeded, tilesOf } from "./golden/cases";

const BAR = 28;
const CONFIG: TilingLayoutConfig = { gapPx: 6, handleSizePx: 0, minPaneSizePx: 96 };
const BOX: TilingRect = { x: 0, y: 0, width: 1000, height: 600 };

const leaf = (id: string, sizing?: TilingPaneSizing): TilingLeafNode =>
  sizing == null ? { kind: "leaf", id, tileId: id } : { kind: "leaf", id, tileId: id, sizing };
const H = (id: string, first: TilingLayoutNode, second: TilingLayoutNode, extra: Partial<TilingSplitNode> = {}): TilingSplitNode => ({
  kind: "split",
  id,
  axis: "horizontal",
  ratio: 0.5,
  first,
  second,
  ...extra,
});
const V = (id: string, first: TilingLayoutNode, second: TilingLayoutNode, extra: Partial<TilingSplitNode> = {}): TilingSplitNode => ({
  ...H(id, first, second, extra),
  axis: "vertical",
});
const w = (px: number): TilingPaneSizing => ({ width: "static", widthPx: px });
const h = (px: number): TilingPaneSizing => ({ height: "static", heightPx: px });
const collapsedLeaf = (id: string, along: "width" | "height", restore?: TilingPaneSizing): TilingLeafNode => ({
  ...leaf(id, along === "width" ? { ...restore, ...w(BAR) } : { ...restore, ...h(BAR) }),
  collapsed: true,
  collapsedDimension: along,
  ...(restore != null ? { collapsedRestore: restore } : {}),
});
const collapse = (tree: TilingLayoutNode, id: string): TilingLayoutNode => setLeafCollapsed(tree, id, true, BAR);
const expand = (tree: TilingLayoutNode, id: string): TilingLayoutNode => setLeafCollapsed(tree, id, false, BAR);
const sizingOf = (tree: TilingLayoutNode, id: string): TilingPaneSizing | undefined => findLeafById(tree, id)?.sizing;
const rectOf = (tree: TilingLayoutNode, id: string): TilingRect => resolveLayoutGeometry(tree, BOX, CONFIG).leaves.get(id)!;

describe("collapse and expand beside a pinned pane, both orders, both axes", () => {
  const cases: ReadonlyArray<{ name: string; input: TilingLayoutNode; pane: string; collapsed: TilingLayoutNode }> = [
    {
      name: "horizontal, collapsing pane second",
      input: H("s", leaf("B", w(190)), leaf("C")),
      pane: "C",
      collapsed: H("s", leaf("B", w(190)), collapsedLeaf("C", "width")),
    },
    {
      name: "horizontal, collapsing pane first",
      input: H("s", leaf("C"), leaf("B", w(190))),
      pane: "C",
      collapsed: H("s", collapsedLeaf("C", "width"), leaf("B", w(190))),
    },
    {
      name: "vertical, collapsing pane second",
      input: V("s", leaf("B", h(150)), leaf("C")),
      pane: "C",
      collapsed: V("s", leaf("B", h(150)), collapsedLeaf("C", "height")),
    },
    {
      name: "vertical, collapsing pane first",
      input: V("s", leaf("C"), leaf("B", h(150))),
      pane: "C",
      collapsed: V("s", collapsedLeaf("C", "height"), leaf("B", h(150))),
    },
    {
      name: "the pane's own pin comes back through its restore",
      input: H("s", leaf("A"), leaf("B", w(190))),
      pane: "B",
      collapsed: H("s", leaf("A"), collapsedLeaf("B", "width", w(190))),
    },
    {
      name: "nested: an inner split beside a pinned pane, the outer split untouched",
      input: H("o", H("i", leaf("A", w(190)), leaf("B")), leaf("C"), { ratio: 0.3 }),
      pane: "B",
      collapsed: H("o", H("i", leaf("A", w(190)), collapsedLeaf("B", "width")), leaf("C"), { ratio: 0.3 }),
    },
    {
      name: "beside a pinned split",
      input: H("s", V("in", leaf("A"), leaf("D"), { sizing: w(300) }), leaf("C")),
      pane: "C",
      collapsed: H("s", V("in", leaf("A"), leaf("D"), { sizing: w(300) }), collapsedLeaf("C", "width")),
    },
    {
      name: "beside a pinned group",
      input: H("s", { kind: "group", id: "G", activeMemberId: "X", members: [leaf("X"), leaf("Y")], sizing: w(190) }, leaf("C")),
      pane: "C",
      collapsed: H("s", { kind: "group", id: "G", activeMemberId: "X", members: [leaf("X"), leaf("Y")], sizing: w(190) }, collapsedLeaf("C", "width")),
    },
  ];
  for (const c of cases) {
    it(`${c.name}: the collapse is taken, nothing else changes, and expand gives back the input`, () => {
      const collapsed: TilingLayoutNode = collapse(c.input, c.pane);
      expect(collapsed).toEqual(c.collapsed);
      expect(expand(collapsed, c.pane)).toEqual(c.input);
    });
  }
});

describe("drawn: beside a collapsed pane the sibling takes the rest", () => {
  it("a pinned pane, a pinned split and a pinned group take 1000 − 6 − 28 = 966; the collapsed pane keeps its 28", () => {
    const pinnedLeaf: TilingLayoutNode = H("s", leaf("B", w(190)), collapsedLeaf("C", "width"));
    expect(rectOf(pinnedLeaf, "B")).toEqual({ x: 0, y: 0, width: 966, height: 600 });
    expect(rectOf(pinnedLeaf, "C")).toEqual({ x: 972, y: 0, width: 28, height: 600 });
    const mirrored: TilingLayoutNode = H("s", collapsedLeaf("C", "width"), leaf("B", w(190)));
    expect(rectOf(mirrored, "C")).toEqual({ x: 0, y: 0, width: 28, height: 600 });
    expect(rectOf(mirrored, "B")).toEqual({ x: 34, y: 0, width: 966, height: 600 });
    const pinnedSplit: TilingLayoutNode = H("s", V("in", leaf("A"), leaf("D"), { sizing: w(300) }), collapsedLeaf("C", "width"));
    expect(rectOf(pinnedSplit, "A").width).toBe(966);
    expect(rectOf(pinnedSplit, "D").width).toBe(966);
    expect(rectOf(pinnedSplit, "C").width).toBe(28);
    const pinnedGroup: TilingLayoutNode = H(
      "s",
      { kind: "group", id: "G", activeMemberId: "X", members: [leaf("X"), leaf("Y")], sizing: w(190) },
      collapsedLeaf("C", "width"),
    );
    expect(rectOf(pinnedGroup, "X").width).toBe(966);
    expect(rectOf(pinnedGroup, "C").width).toBe(28);
  });

  it("stacked: 600 − 6 − 28 = 566", () => {
    const stacked: TilingLayoutNode = V("s", leaf("B", h(150)), collapsedLeaf("C", "height"));
    expect(rectOf(stacked, "B").height).toBe(566);
    expect(rectOf(stacked, "C").height).toBe(28);
  });

  it("folding counts the pinned pane at its pin, under its floor: 230 px holds 190 + 28 and nothing folds", () => {
    const tree: TilingLayoutNode = H("s", leaf("B", w(190)), collapsedLeaf("C", "width"));
    const config: TilingLayoutConfig = { gapPx: 0, minPaneSizePx: 0, handleSizePx: 0, fold: { minPanePx: 300 } };
    const plan = resolveFoldPlan(tree, { x: 0, y: 0, width: 230, height: 400 }, config, "B");
    expect(plan.folds).toEqual([]);
    expect(plan.leaves.get("B")?.width).toBe(202);
    expect(plan.leaves.get("C")?.width).toBe(28);
  });
});

describe("sizing beside a collapsed pane, both orders", () => {
  it("pinning the first child beside a collapsed second keeps the collapse", () => {
    const tree: TilingLayoutNode = H("s", leaf("A"), collapsedLeaf("C", "width"));
    expect(setLeafSizing(tree, "A", w(300))).toEqual(H("s", leaf("A", w(300)), collapsedLeaf("C", "width")));
  });

  it("pinning the second child beside a collapsed first is taken, and the collapse stays", () => {
    const tree: TilingLayoutNode = H("s", collapsedLeaf("C", "width"), leaf("A"));
    expect(setLeafSizing(tree, "A", w(300))).toEqual(H("s", collapsedLeaf("C", "width"), leaf("A", w(300))));
  });

  it("two pinned panes, neither collapsed: the second still yields its pin along, and keeps its pin across", () => {
    const tree: TilingLayoutNode = H("s", leaf("A", w(300)), leaf("B"));
    expect(setLeafSizing(tree, "B", { ...w(200), ...h(120) })).toEqual(H("s", leaf("A", w(300)), leaf("B", h(120))));
  });
});

describe("an expand beside a pinned sibling yields: the expanding pane comes back without its pin along", () => {
  it("collapsing pane first", () => {
    const tree: TilingLayoutNode = H("s", collapsedLeaf("C", "width", { ...w(300), ...h(120) }), leaf("A", w(200)));
    expect(expand(tree, "C")).toEqual(H("s", leaf("C", h(120)), leaf("A", w(200))));
  });

  it("collapsing pane second", () => {
    const tree: TilingLayoutNode = H("s", leaf("A", w(200)), collapsedLeaf("C", "width", w(300)));
    expect(expand(tree, "C")).toEqual(H("s", leaf("A", w(200)), { ...leaf("C"), sizing: undefined }));
  });

  it("beside a collapsed sibling nothing yields: two collapsed panes expand one at a time, each to its own pin", () => {
    const tree: TilingLayoutNode = H("s", collapsedLeaf("A", "width", w(300)), collapsedLeaf("C", "width"));
    expect(expand(tree, "A")).toEqual(H("s", leaf("A", w(300)), collapsedLeaf("C", "width")));
  });
});

describe("every other writer keeps the pair", () => {
  it("removal: a removal that leaves a collapsed pane beside a pinned one keeps both", () => {
    const tree: TilingLayoutNode = H("o", H("i", collapsedLeaf("C", "width"), leaf("X")), leaf("B", w(190)));
    expect(removeLeafTile(tree, "X")).toEqual(H("o", collapsedLeaf("C", "width"), leaf("B", w(190))));
  });

  it("insertion: a collapsed pane seated beside a pinned root stays collapsed", () => {
    const next: TilingLayoutNode = insertLeafInto(leaf("B", w(190)), collapsedLeaf("C", "width"));
    expect(next.kind).toBe("split");
    const split = next as TilingSplitNode;
    expect([split.axis, split.first, split.second]).toEqual(["horizontal", leaf("B", w(190)), collapsedLeaf("C", "width")]);
  });

  it("a workspace move: a collapsed pane moved beside a pinned pane keeps its collapse, and the pin stays", () => {
    const from: TilingLayoutNode = H("s", collapsedLeaf("C", "width"), leaf("Z"));
    let set: TilingWorkspaceSet = createWorkspace(workspaceSetOfLayout(from), { id: "other", name: "Other" });
    set = {
      ...set,
      workspaces: set.workspaces.map((ws: TilingWorkspace): TilingWorkspace => (ws.id === "other" ? { ...ws, layout: leaf("B", w(190)) } : ws)),
    };
    const moved: TilingWorkspaceSet = moveLeafToWorkspace(set, "C", "other");
    const target: TilingLayoutNode | null = moved.workspaces.find((ws: TilingWorkspace): boolean => ws.id === "other")!.layout;
    expect(findLeafById(target!, "C")).toEqual(collapsedLeaf("C", "width"));
    expect(sizingOf(target!, "B")).toEqual(w(190));
  });

  it("a drop: a collapsed pane dropped below a pane pinned in height is collapsed along height, beside the pin", () => {
    const layout: TilingLayoutNode = H("r", H("top", collapsedLeaf("C", "width"), leaf("M")), leaf("B", h(150)));
    const drag = createLayoutTilingDrag({ layout, sourceLeafId: "C", container: { width: 1000, height: 800 }, config: CONFIG });
    const after = drag?.after({ kind: "beside", at: "B", side: "bottom" });
    expect(after?.refusal).toBeNull();
    const dropped: TilingLayoutNode = after!.tree.layout!;
    expect(findLeafById(dropped, "C")).toMatchObject({ collapsed: true, collapsedDimension: "height", sizing: h(BAR) });
    expect(sizingOf(dropped, "B")).toEqual(h(150));
  });

  it("the repair keeps a saved pair", () => {
    const saved: TilingLayoutNode = H("s", leaf("B", w(190)), collapsedLeaf("C", "width"));
    const repaired: TilingLayoutNode = repairLayout(saved, {
      containerWidthPx: 1000,
      containerHeightPx: 600,
      config: { ...CONFIG, collapsedExtentPx: BAR },
      expectedTileIds: ["B", "C"],
    });
    expect(findLeafById(repaired, "C")).toMatchObject({ collapsed: true });
    expect(sizingOf(repaired, "B")).toEqual(w(190));
  });
});

describe("what still yields", () => {
  it("a leaf collapsed across its split, with no usable title-bar pin to move, does not count: it is expanded beside a pin", () => {
    // Collapsed in width, but its width pin is gone, so it cannot be re-pinned to this stacked split; its height pin
    // (from before the collapse) is along the split, beside a pane pinned in height.
    const stray: TilingLeafNode = {
      ...leaf("C", { width: "static", height: "static", heightPx: 90 }),
      collapsed: true,
      collapsedDimension: "width",
      collapsedRestore: h(90),
    };
    const next: TilingLayoutNode = normalizeStaticAxisFill(V("s", leaf("B", h(150)), stray));
    expect(findLeafById(next, "C")).toEqual({ ...leaf("C"), sizing: undefined });
    expect(sizingOf(next, "B")).toEqual(h(150));
  });

  it("a group carrying a stray collapse flag is not a collapsed leaf: the second pin still yields", () => {
    const group = { kind: "group", id: "G", activeMemberId: "X", members: [leaf("X")], sizing: w(190), collapsed: true } as unknown as TilingGroupNode;
    const next: TilingLayoutNode = normalizeStaticAxisFill(H("s", group, leaf("D", w(120))));
    expect(sizingOf(next, "D")).toBeUndefined();
  });

  it("a pinned split that merely holds a collapsed leaf is not one: beside a pinned pane, the second still yields", () => {
    const inner: TilingSplitNode = V("in", collapsedLeaf("A", "height"), leaf("E"), { sizing: w(300) });
    const next = normalizeStaticAxisFill(H("s", inner, leaf("D", w(120))));
    expect(sizingOf(next, "D")).toBeUndefined();
    expect((next as TilingSplitNode).first).toBe(inner);
  });

  it("the repair's under-1 px rule still expands a collapsed pane whose title bar is under 1 px, yielding its pin along", () => {
    const tiny: TilingLeafNode = { ...leaf("C", w(0.5)), collapsed: true, collapsedDimension: "width", collapsedRestore: { ...w(300), ...h(120) } };
    const repaired: TilingLayoutNode = repairLayout(H("s", leaf("B"), tiny), {
      containerWidthPx: 1000,
      containerHeightPx: 600,
      config: { ...CONFIG, collapsedExtentPx: 0.5 },
      expectedTileIds: ["B", "C"],
    });
    expect(findLeafById(repaired, "C")).toEqual(leaf("C", h(120)));
  });
});

// ---------------------------------------------------------------- the property

/** The tree with every split's children swapped and its ratio mirrored. */
function mirror(node: TilingLayoutNode): TilingLayoutNode {
  return node.kind === "split" ? { ...node, ratio: 1 - node.ratio, first: mirror(node.second), second: mirror(node.first) } : node;
}

const dimensionOf = (axis: TilingSplitAxis): "width" | "height" => (axis === "horizontal" ? "width" : "height");
const isPinnedAlong = (node: TilingLayoutNode, axis: TilingSplitAxis): boolean => {
  const dim = dimensionOf(axis);
  const px = dim === "width" ? node.sizing?.widthPx : node.sizing?.heightPx;
  return node.sizing?.[dim] === "static" && px != null && Number.isFinite(px) && px > 0;
};
const isCollapsedAlong = (node: TilingLayoutNode, axis: TilingSplitAxis): boolean =>
  node.kind === "leaf" && node.collapsed === true && node.collapsedDimension === dimensionOf(axis);

/** Every split of the tree, with the master split above it if there is one. */
function splitsOf(node: TilingLayoutNode, underMaster = false, out: Array<{ split: TilingSplitNode; underMaster: boolean }> = []) {
  if (node.kind !== "split") return out;
  out.push({ split: node, underMaster });
  const below = underMaster || node.layoutMode === "master";
  splitsOf(node.first, below, out);
  splitsOf(node.second, below, out);
  return out;
}

const looseLeaves = (tree: TilingLayoutNode): ReadonlyArray<string> =>
  readLeafNodeIds(tree).filter((id: string): boolean => findGroupContainingLeaf(tree, id) == null);

/** Clause 2: `after` equals `before` everywhere but on `leafId`, where only its sizing and collapse fields differ. */
function expectOnlyLeafChanged(before: TilingLayoutNode, after: TilingLayoutNode, leafId: string, label: string): void {
  if (before.kind === "leaf" && before.id === leafId) {
    const strip = (node: TilingLayoutNode): object => {
      const { sizing: _s, collapsed: _c, collapsedRestore: _r, collapsedDimension: _d, ...rest } = node as TilingLeafNode;
      return rest;
    };
    expect([label, strip(after)]).toEqual([label, strip(before)]);
    return;
  }
  if (before.kind !== "split" || after.kind !== "split") {
    expect([label, after]).toEqual([label, before]);
    return;
  }
  const { first: _bf, second: _bs, ...beforeOwn } = before;
  const { first: _af, second: _as, ...afterOwn } = after;
  expect([label, afterOwn]).toEqual([label, beforeOwn]);
  expectOnlyLeafChanged(before.first, after.first, leafId, label);
  expectOnlyLeafChanged(before.second, after.second, leafId, label);
}

/** Clause 6: in every drawn split with one collapsed leaf, it keeps its title bar at its edge and the sibling has the rest. */
function expectDrawnRest(tree: TilingLayoutNode, config: TilingLayoutConfig, box: TilingRect, label: string): number {
  const geometry = resolveLayoutGeometry(tree, box, config);
  let checked = 0;
  for (const { split, underMaster } of splitsOf(tree)) {
    if (underMaster || split.layoutMode === "master") continue;
    const firstCollapsed = isCollapsedAlong(split.first, split.axis);
    const secondCollapsed = isCollapsedAlong(split.second, split.axis);
    if (firstCollapsed === secondCollapsed) continue;
    const drawn = geometry.splits.get(split.id);
    if (drawn == null) continue;
    const pane = (firstCollapsed ? split.first : split.second) as TilingLeafNode;
    const paneRect = geometry.leaves.get(pane.id);
    if (paneRect == null) continue;
    const along = split.axis === "horizontal" ? "width" : "height";
    const start = split.axis === "horizontal" ? "x" : "y";
    const gutter = (split.gapPx ?? config.gapPx) + config.handleSizePx;
    const extent = drawn.rect[along];
    const room = extent - gutter;
    if (room <= 0) continue;
    const bar = Math.min(along === "width" ? pane.sizing!.widthPx! : pane.sizing!.heightPx!, room);
    expect([label, split.id, paneRect[along]]).toEqual([label, split.id, expect.closeTo(bar, 6)]);
    // The collapsed pane sits at its own edge, so the sibling's box is the rest: the extent less the gutter and the bar.
    const edge = firstCollapsed ? paneRect[start] - drawn.rect[start] : drawn.rect[start] + extent - (paneRect[start] + paneRect[along]);
    expect([label, split.id, edge]).toEqual([label, split.id, expect.closeTo(0, 6)]);
    const sibling = firstCollapsed ? split.second : split.first;
    if (sibling.kind === "leaf" && geometry.leaves.has(sibling.id)) {
      expect([label, split.id, geometry.leaves.get(sibling.id)![along]]).toEqual([label, split.id, expect.closeTo(room - bar, 6)]);
    }
    checked++;
  }
  return checked;
}

describe("property: a collapse belongs to its pane", () => {
  type State = { tree: TilingLayoutNode; label: string };
  const states: State[] = [];
  /** Pairs made, by axis, by the collapsing pane's order and by the pinned sibling's kind. */
  const pairs: Record<string, number> = {};
  let yields = 0;

  const pinAlong = (node: TilingLayoutNode, axis: TilingSplitAxis, px: number): TilingLayoutNode => {
    const dim = dimensionOf(axis);
    const sizing: TilingPaneSizing = dim === "width" ? { ...node.sizing, width: "static", widthPx: px } : { ...node.sizing, height: "static", heightPx: px };
    return { ...node, sizing } as TilingLayoutNode;
  };
  const replaceChild = (tree: TilingLayoutNode, splitId: string, side: "first" | "second", child: TilingLayoutNode): TilingLayoutNode =>
    tree.kind !== "split"
      ? tree
      : tree.id === splitId
        ? { ...tree, [side]: child }
        : { ...tree, first: replaceChild(tree.first, splitId, side, child), second: replaceChild(tree.second, splitId, side, child) };

  for (let seed = 1; seed <= 40; seed++) {
    for (let n = 2; n <= 7; n++) {
      const base: TilingLayoutNode = normalizeStaticAxisFill(randomTree(seeded(seed * 7919), tilesOf(n), true));
      states.push({ tree: base, label: `seed ${seed} n ${n}` });
      for (const { split } of splitsOf(base)) {
        for (const side of ["first", "second"] as const) {
          const pane = split[side];
          const other = side === "first" ? split.second : split.first;
          const otherSide = side === "first" ? "second" : "first";
          if (pane.kind !== "leaf" || pane.collapsed === true || isPinnedAlong(pane, split.axis) || isCollapsedAlong(other, split.axis)) continue;
          // The sibling pinned along the split (a leaf, a nested split or a group): a pair once the pane collapses.
          const pinned = replaceChild(base, split.id, otherSide, isPinnedAlong(other, split.axis) ? other : pinAlong(other, split.axis, 150));
          expect(normalizeStaticAxisFill(pinned)).toBe(pinned);
          states.push({ tree: pinned, label: `seed ${seed} n ${n} ${other.id} pinned beside ${pane.id}` });
          const kind = `${split.axis} ${side} ${other.kind}`;
          pairs[kind] = (pairs[kind] ?? 0) + 1;
          // The expand that yields: the pane pinned along before its collapse, the sibling pinned while it was collapsed.
          if (other.kind === "leaf" && findGroupContainingLeaf(base, other.id) == null && other.collapsed !== true) {
            const ownPin = replaceChild(base, split.id, side, pinAlong(pane, split.axis, 240));
            const unpinnedSibling = replaceChild(ownPin, split.id, otherSide, { ...other, sizing: undefined });
            const collapsedFirst = setLeafSizing(collapse(normalizeStaticAxisFill(unpinnedSibling), pane.id), other.id, pinAlong(other, split.axis, 150).sizing);
            if (findLeafById(collapsedFirst, pane.id)?.collapsed === true && isPinnedAlong(findLeafById(collapsedFirst, other.id)!, split.axis)) {
              states.push({ tree: collapsedFirst, label: `seed ${seed} n ${n} ${pane.id} expands beside pinned ${other.id}` });
              yields++;
            }
          }
        }
      }
    }
  }

  it("the generator makes enough pairs: each axis, each order, beside a leaf, a split and a group, and expands that yield", () => {
    for (const axis of ["horizontal", "vertical"]) {
      for (const side of ["first", "second"]) {
        expect(pairs[`${axis} ${side} leaf`] ?? 0).toBeGreaterThanOrEqual(20);
        expect(pairs[`${axis} ${side} split`] ?? 0).toBeGreaterThanOrEqual(20);
        expect(pairs[`${axis} ${side} group`] ?? 0).toBeGreaterThanOrEqual(2);
      }
    }
    expect(yields).toBeGreaterThanOrEqual(40);
  });

  it("every loose pane collapses or expands; only it changes; collapse then expand is the identity; every result is the normalizer's fixed point; mirroring commutes; the sibling is drawn the rest", () => {
    let drawnChecked = 0;
    for (const { tree, label } of states) {
      for (const id of looseLeaves(tree)) {
        const wasCollapsed: boolean = findLeafById(tree, id)?.collapsed === true;
        const next: TilingLayoutNode = setLeafCollapsed(tree, id, !wasCollapsed, BAR);
        const name = `${label}: ${wasCollapsed ? "expand" : "collapse"} ${id}`;
        // 1. It runs.
        expect([name, next === tree]).toEqual([name, false]);
        expect([name, findLeafById(next, id)?.collapsed === true]).toEqual([name, !wasCollapsed]);
        // 2. It writes nothing but its own pane.
        expectOnlyLeafChanged(tree, next, id, name);
        // 3. Collapse then expand is the identity.
        if (!wasCollapsed) expect([name, expand(next, id)]).toEqual([name, tree]);
        // 4. A fixed point of the fill rule (with 2, an expand beside a pin yields).
        expect([name, normalizeStaticAxisFill(next) === next]).toEqual([name, true]);
        // 5. Mirroring commutes.
        expect([name, setLeafCollapsed(mirror(tree), id, !wasCollapsed, BAR)]).toEqual([name, mirror(next)]);
        // 6. Drawn: the sibling takes the rest.
        drawnChecked += expectDrawnRest(next, CONFIGS.default!, { x: 0, y: 0, width: 1280, height: 800 }, name);
      }
    }
    expect(drawnChecked).toBeGreaterThanOrEqual(200);
  });
});
