/**
 * The still panes: a move (a pointer drag, move mode, `swap-panes`, `insert-adjacent`) is refused for a pane only
 * when it is itself statically sized. No split stills the panes under it: the layout lays every split out (a child
 * static along a split without a pixel size is a ratio side), so whatever the layout lays out, a move may take.
 *
 * Over seeded trees with every node feature, where a share of the static pins lose their pixel size and some groups
 * and splits get a static sizing of their own:
 * - P1: `collectStaticGatedLeafIds` equals the rule written here (a leaf by its own sizing, a collapsed leaf by its
 *   cross dimension, a group by its own sizing, marked on its active member; a split never);
 * - P2: every move of a pane that is not still, onto a drawn pane that is not still, commits or is refused by a size
 *   rule, never `still`; moves under a split with an unpinned static-along child commit;
 * - P3: a committed move's drag draws each pane where the layout lays the committed tree out;
 * - P4: every still pane is refused `still`, as a source and as a target.
 */
import { describe, expect, it } from "@jest/globals";
import { findGroupContainingLeaf, findLeafById, readLeafNodeIds } from "../engine/state";
import {
  collectStaticGatedLeafIds,
  createLayoutTilingDrag,
  resolveTilingMove,
  tilingMovePlaceOf,
  type TilingKeyboardMove,
} from "../engine/tiling-drag-tree";
import { resolveLayoutGeometry } from "../engine/leaf-geometry";
import type {
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingMovePlacement,
  TilingPaneSizing,
  TilingSplitAxis,
} from "../engine/types";
import { AREAS, CONFIGS, randomTree, seeded, tilesOf } from "./golden/cases";

const SIDES: readonly TilingMovePlacement[] = ["left", "right", "top", "bottom"];
const STAGES: ReadonlyArray<{ readonly area: { width: number; height: number }; readonly config: TilingLayoutConfig }> = [
  { area: AREAS[0]!, config: CONFIGS.default! },
  { area: AREAS[1]!, config: CONFIGS.wide! },
];
const SIZE_CODES: ReadonlySet<string> = new Set(["fit", "room-along", "room-across"]);

/** A static sizing: along or across, pinned or not. */
function staticSizing(r: () => number): TilingPaneSizing {
  const width: boolean = r() < 0.5;
  const pinned: boolean = r() < 0.4;
  if (width) return pinned ? { width: "static", widthPx: Math.round(80 + r() * 200) } : { width: "static" };
  return pinned ? { height: "static", heightPx: Math.round(60 + r() * 160) } : { height: "static" };
}

/**
 * The golden generator's tree with its static pins' pixel sizes stripped at a share of the leaves (a collapsed leaf
 * keeps its title-bar pin), some unpinned static leaves added, and a static sizing on some groups and splits.
 */
function withUnpinnedStatics(tree: TilingLayoutNode, r: () => number): TilingLayoutNode {
  const walk = (node: TilingLayoutNode): TilingLayoutNode => {
    if (node.kind === "leaf") {
      if (node.collapsed === true) return node;
      if (node.sizing != null && r() < 0.6) {
        const { widthPx: _w, heightPx: _h, ...rest } = node.sizing;
        return { ...node, sizing: rest };
      }
      return node.sizing == null && r() < 0.18 ? { ...node, sizing: staticSizing(r) } : node;
    }
    if (node.kind === "group") {
      return r() < 0.3 ? { ...node, sizing: staticSizing(r) } : node;
    }
    const split = { ...node, first: walk(node.first), second: walk(node.second) };
    return r() < 0.15 ? { ...split, sizing: staticSizing(r) } : split;
  };
  return walk(tree);
}

function trees(): TilingLayoutNode[] {
  const out: TilingLayoutNode[] = [];
  for (let i = 0; i < 40; i++) {
    const r = seeded(41_000 + i);
    out.push(withUnpinnedStatics(randomTree(r, tilesOf(3 + Math.floor(r() * 5)), i % 4 !== 0, `p${i}`), r));
  }
  return out;
}

const isStatic = (node: TilingLayoutNode, dimension: "width" | "height"): boolean => node.sizing?.[dimension] === "static";
const along = (axis: TilingSplitAxis): "width" | "height" => (axis === "horizontal" ? "width" : "height");
const across = (axis: TilingSplitAxis): "width" | "height" => (axis === "horizontal" ? "height" : "width");
const hasPin = (node: TilingLayoutNode, dimension: "width" | "height"): boolean => {
  const px: number | undefined = dimension === "width" ? node.sizing?.widthPx : node.sizing?.heightPx;
  return px != null && Number.isFinite(px) && px > 0;
};

/** The still leaves, by the rule: written from the node's own sizing alone. */
function stillByRule(tree: TilingLayoutNode): Set<string> {
  const still = new Set<string>();
  const walk = (node: TilingLayoutNode, parentAxis: TilingSplitAxis | null): void => {
    if (node.kind === "leaf") {
      const counts: boolean =
        node.collapsed === true && parentAxis != null
          ? isStatic(node, across(parentAxis))
          : isStatic(node, "width") || isStatic(node, "height");
      if (counts) still.add(node.id);
      return;
    }
    if (node.kind === "group") {
      if (isStatic(node, "width") || isStatic(node, "height")) still.add(node.activeMemberId);
      return;
    }
    walk(node.first, node.axis);
    walk(node.second, node.axis);
  };
  walk(tree, null);
  return still;
}

/** The drawn leaves under a split that has a child static along it without a pixel size (what an older gate stilled). */
function underUnpinnedStaticSplit(tree: TilingLayoutNode): Set<string> {
  const under = new Set<string>();
  const walk = (node: TilingLayoutNode, inside: boolean): void => {
    if (node.kind !== "split") {
      if (inside) for (const id of readLeafNodeIds(node)) under.add(id);
      return;
    }
    const unpinned = (child: TilingLayoutNode): boolean =>
      isStatic(child, along(node.axis)) && !hasPin(child, along(node.axis));
    const here: boolean = inside || unpinned(node.first) || unpinned(node.second);
    walk(node.first, here);
    walk(node.second, here);
  };
  walk(tree, false);
  return under;
}

function movesOf(source: string, target: string): TilingKeyboardMove[] {
  return [
    { kind: "swap-panes", sourceLeafId: source, targetLeafId: target },
    ...SIDES.map((placement): TilingKeyboardMove => ({ kind: "insert-adjacent", sourceLeafId: source, targetLeafId: target, placement })),
  ];
}

/** A target placement refuses before it reads `still`: the source itself, or a member of the source's own group. */
function sameSlot(tree: TilingLayoutNode, source: string, target: string): boolean {
  if (source === target) return true;
  const group = findGroupContainingLeaf(tree, source);
  return group != null && group.members.some((member) => member.id === target);
}

describe("still panes: only a statically sized pane is still", () => {
  const all: TilingLayoutNode[] = trees();

  it("the generated trees hold every case: unpinned static leaves along and across, static groups and splits, collapsed leaves", () => {
    const seen = { unpinnedAlong: 0, unpinnedAcross: 0, staticGroup: 0, staticSplit: 0, collapsed: 0, region: 0 };
    for (const tree of all) {
      const walk = (node: TilingLayoutNode): void => {
        if (node.kind === "group" && node.sizing != null) seen.staticGroup += 1;
        if (node.kind === "leaf" && node.collapsed === true) seen.collapsed += 1;
        if (node.kind !== "split") return;
        if (node.sizing != null) seen.staticSplit += 1;
        for (const child of [node.first, node.second]) {
          if (isStatic(child, along(node.axis)) && !hasPin(child, along(node.axis))) seen.unpinnedAlong += 1;
          if (isStatic(child, across(node.axis)) && !hasPin(child, across(node.axis))) seen.unpinnedAcross += 1;
        }
        walk(node.first);
        walk(node.second);
      };
      walk(tree);
      if (underUnpinnedStaticSplit(tree).size > 0) seen.region += 1;
    }
    for (const [name, count] of Object.entries(seen)) {
      expect([name, count > 0]).toEqual([name, true]);
    }
  });

  it("P1: the still leaves are exactly the statically sized panes", () => {
    for (const tree of all) {
      expect([...collectStaticGatedLeafIds(tree)].sort()).toEqual([...stillByRule(tree)].sort());
    }
  });

  it("P2, P3: every move of a pane that is not still onto one that is not still commits or is refused by a size rule; the drag draws what the layout lays out", () => {
    const counts = { committed: 0, sized: 0, underRegionCommitted: 0, drawnChecked: 0 };
    for (const tree of all) {
      const still: Set<string> = stillByRule(tree);
      const region: Set<string> = underUnpinnedStaticSplit(tree);
      const drawn: ReadonlyArray<string> = readLeafNodeIds(tree);
      for (const { area, config } of STAGES) {
        for (const source of drawn) {
          if (still.has(source)) continue;
          for (const target of drawn) {
            if (still.has(target) || sameSlot(tree, source, target)) continue;
            for (const move of movesOf(source, target)) {
              const result = resolveTilingMove({ layout: tree, move, container: area, config });
              if (result.refusal != null) {
                expect([move, SIZE_CODES.has(result.refusal.code)]).toEqual([move, true]);
                counts.sized += 1;
                continue;
              }
              counts.committed += 1;
              if (region.has(source) || region.has(target)) counts.underRegionCommitted += 1;
              // P3: the committed move's drag draws every pane where the layout lays the committed tree out.
              const found = tilingMovePlaceOf(tree, move)!;
              const drag = createLayoutTilingDrag({
                layout: tree,
                sourceLeafId: found.sourceLeafId,
                ...(found.subject != null ? { subject: found.subject } : {}),
                container: area,
                config,
                min: config.minPaneSizePx,
                still: (tile: string): boolean => [...still].some((id) => findLeafById(tree, id)?.tileId === tile),
              })!;
              const after = drag.after(found.place);
              expect(after.tree.layout).toEqual(result.layout);
              // The drag's stage starts at 0, 0, whatever the area's own origin.
              const geometry = resolveLayoutGeometry(result.layout!, { x: 0, y: 0, width: area.width, height: area.height }, config);
              for (const id of readLeafNodeIds(result.layout!)) {
                const tile: string = findLeafById(result.layout!, id)!.tileId;
                const drawnRect = after.layout.get(tile);
                const laid = geometry.leaves.get(id);
                expect([move, id, drawnRect != null, laid != null]).toEqual([move, id, true, true]);
                for (const key of ["x", "y", "width", "height"] as const) {
                  expect([move, id, key, drawnRect![key]]).toEqual([move, id, key, expect.closeTo(laid![key], 6)]);
                }
                counts.drawnChecked += 1;
              }
            }
          }
        }
      }
    }
    expect(counts.committed).toBeGreaterThan(500);
    expect(counts.sized).toBeGreaterThan(20);
    expect(counts.underRegionCommitted).toBeGreaterThan(100);
    expect(counts.drawnChecked).toBeGreaterThan(counts.committed);
  });

  it("P4: a still pane is refused `still`, as the source and as the target", () => {
    let sources = 0;
    let targets = 0;
    for (const tree of all) {
      const still: Set<string> = stillByRule(tree);
      const drawn: ReadonlyArray<string> = readLeafNodeIds(tree);
      const { area, config } = STAGES[0]!;
      for (const id of still) {
        for (const other of drawn) {
          if (sameSlot(tree, id, other)) continue;
          for (const move of movesOf(id, other)) {
            expect([move, resolveTilingMove({ layout: tree, move, container: area, config }).refusal?.code]).toEqual([move, "still"]);
            sources += 1;
          }
          if (still.has(other)) continue;
          for (const move of movesOf(other, id)) {
            expect([move, resolveTilingMove({ layout: tree, move, container: area, config }).refusal?.code]).toEqual([move, "still"]);
            targets += 1;
          }
        }
      }
    }
    expect(sources).toBeGreaterThan(50);
    expect(targets).toBeGreaterThan(50);
  });
});
