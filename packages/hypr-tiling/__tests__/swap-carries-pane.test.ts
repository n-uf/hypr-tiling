/**
 * "What belongs to the pane goes with the pane": a swap, a drop beside and a join move the pane with everything it
 * owns (its leaf id, tile, `minBBoxPx` in both dimensions, `resizeFloor`, `sizing` pin and collapse); what belongs to
 * the place stays (each split's ratio and axis).
 *
 * The swap is checked as five laws over seeded scenes:
 * 1. **Carried.** Each pane's own state (`paneOwnState`: the leaf less what its place derives) is the same after.
 * 2. **Stays.** Every split's ratio is unchanged, and no node other than the two leaves changes.
 * 3. **Twice is home.** Swapping the same two panes twice gives the tree back exactly, across axes too.
 * 4. **Collapse and swap commute, and a double swap returns home, wherever the open pane gets its least size both
 *    ways and no pane enters a group or arrives beside a pane pinned on the same axis.** (Law 3 is the double swap; the
 *    scenes swap no pane into a group and pin no pane beside a swapped one.)
 * 5. **The dimension follows the place.** A collapsed pane is collapsed along its new parent's axis, drawn at
 *    `collapsedExtentPx` along it.
 *
 * Scenes: random dwindle trees of 3 to 8 panes with both axes, random ratios, floors in one and both dimensions,
 * resize floors, collapsed panes on both axes and tab groups. The two swapped panes also carry pins in one and both
 * dimensions; no other pane is pinned, so no swap lands a pin beside a pin (that case has its own test below, as do a
 * swap into a group and the drop beside and join).
 *
 * Red controls: `scripts/mutants.mjs --list-file packages/hypr-tiling/scripts/swap-carries-mutants.mjs`.
 */
import { describe, expect, it } from "@jest/globals";
import { seeded } from "./golden/cases";
import { resolveLayoutGeometry, type TilingRect } from "../engine/leaf-geometry";
import { splitAxisDimension } from "../engine/pane-sizing";
import {
  TILING_GROUP_MEMBER_DROPPED_FIELDS,
  collectSplitNodes,
  extractLeafNode,
  findGroupContainingLeaf,
  findLeafById,
  insertLeafAdjacent,
  mergeDraggedLeafIntoTarget,
  normalizeStaticAxisFill,
  paneOwnState,
  setLeafCollapsed,
  swapLeafTiles,
} from "../engine/state";
import { resolveTilingMove } from "../engine/tiling-drag-tree";
import { resolveDragCommitFocusLeafId } from "../engine/drag-machine";
import type {
  TilingDimension,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingSplitAxis,
  TilingSplitNode,
} from "../engine/types";

const EXTENT = 40;
const CONFIG: TilingLayoutConfig = { gapPx: 6, minPaneSizePx: 96, handleSizePx: 4, collapsedExtentPx: EXTENT };
const ROOMY: TilingRect = { x: 0, y: 0, width: 1600, height: 1000 };
const TIGHT: TilingRect = { x: 0, y: 0, width: 520, height: 360 };

interface Scene {
  readonly name: string;
  readonly tree: TilingLayoutNode;
  /** The two swapped leaves. */
  readonly a: string;
  readonly b: string;
}

const pick = <T>(r: () => number, items: readonly T[]): T => items[Math.floor(r() * items.length)]!;

/** A floor in one or both dimensions, a resize floor, and (for a swapped pane) a pin in one or both. */
function ownState(r: () => number, swapped: boolean): Partial<TilingLeafNode> {
  const own: Partial<TilingLeafNode> = {};
  if (r() < 0.6) {
    const w = Math.round(50 + r() * 150);
    const h = Math.round(30 + r() * 120);
    own.minBBoxPx = pick(r, [{ widthPx: w }, { heightPx: h }, { widthPx: w, heightPx: h }]);
  }
  if (r() < 0.5) {
    own.resizeFloor = pick(r, ["body", "chrome"] as const);
  }
  if (swapped && r() < 0.6) {
    const w = Math.round(60 + r() * 240);
    const h = Math.round(40 + r() * 200);
    own.sizing = pick(r, [
      { width: "static" as const, widthPx: w },
      { height: "static" as const, heightPx: h },
      { width: "static" as const, widthPx: w, height: "static" as const, heightPx: h },
    ]);
  }
  return own;
}

function scene(seed: number): Scene {
  const r = seeded(seed);
  const count = 3 + Math.floor(r() * 6);
  const tiles = Array.from({ length: count }, (_, i) => `t${i}`);
  const a = `L-${pick(r, tiles)}`;
  let b = a;
  while (b === a) b = `L-${pick(r, tiles)}`;
  let splitSeq = 0;
  const build = (ids: readonly string[]): TilingLayoutNode => {
    if (ids.length === 1) {
      const tile = ids[0]!;
      const id = `L-${tile}`;
      const swapped = id === a || id === b;
      if (!swapped && r() < 0.1) {
        return {
          kind: "group",
          id: `G-${tile}`,
          members: [
            { kind: "leaf", id, tileId: tile, ...ownState(r, false) },
            { kind: "leaf", id: `${id}x`, tileId: `${tile}x` },
          ],
          activeMemberId: id,
        };
      }
      return { kind: "leaf", id, tileId: tile, ...ownState(r, swapped) };
    }
    const cut = 1 + Math.floor(r() * (ids.length - 1));
    const split: TilingSplitNode = {
      kind: "split",
      id: `S-${splitSeq++}`,
      axis: r() < 0.5 ? "horizontal" : "vertical",
      ratio: Math.round((0.2 + r() * 0.6) * 1000) / 1000,
      first: build(ids.slice(0, cut)),
      second: build(ids.slice(cut)),
    };
    return split;
  };
  let tree = normalizeStaticAxisFill(build(tiles));
  for (const tile of tiles) {
    const id = `L-${tile}`;
    if (findLeafById(tree, id) == null || isGroupMember(tree, id)) continue;
    if (r() < (id === a || id === b ? 0.35 : 0.2)) tree = setLeafCollapsed(tree, id, true, EXTENT);
  }
  return { name: `seed ${seed}`, tree, a, b };
}

function isGroupMember(tree: TilingLayoutNode, id: string): boolean {
  if (tree.kind === "group") return tree.members.some((m) => m.id === id);
  if (tree.kind === "leaf") return false;
  return isGroupMember(tree.first, id) || isGroupMember(tree.second, id);
}

/** The axis of the split `id` is a direct child of. */
function parentAxisOf(tree: TilingLayoutNode, id: string): TilingSplitAxis | null {
  if (tree.kind !== "split") return null;
  const direct = (child: TilingLayoutNode): boolean => child.kind === "leaf" && child.id === id;
  if (direct(tree.first) || direct(tree.second)) return tree.axis;
  return parentAxisOf(tree.first, id) ?? parentAxisOf(tree.second, id);
}

/** The tree with the leaves `ids` masked: what the places hold, whoever sits in them. */
function places(tree: TilingLayoutNode, ids: ReadonlySet<string>): unknown {
  if (tree.kind === "leaf") return ids.has(tree.id) ? "pane" : tree;
  if (tree.kind === "group") return tree;
  return { ...tree, first: places(tree.first, ids), second: places(tree.second, ids) };
}

const ratios = (tree: TilingLayoutNode): ReadonlyArray<readonly [string, number, TilingSplitAxis]> =>
  collectSplitNodes(tree).map((split) => [split.id, split.ratio, split.axis] as const);

const expand = (tree: TilingLayoutNode, id: string): TilingLayoutNode => setLeafCollapsed(tree, id, false, EXTENT);
const collapse = (tree: TilingLayoutNode, id: string): TilingLayoutNode => setLeafCollapsed(tree, id, true, EXTENT);

/** The open pane's least size in `dim` today: its own floor, else the config's. */
function leastOf(leaf: TilingLeafNode, dim: TilingDimension): number {
  const own = dim === "width" ? leaf.minBBoxPx?.widthPx : leaf.minBBoxPx?.heightPx;
  return own != null && own > 0 ? own : CONFIG.minPaneSizePx;
}

/** Whether the open pane `id` gets its least size in both dimensions in `tree` laid out in `area`. */
function getsLeastSize(tree: TilingLayoutNode, id: string, area: TilingRect): boolean {
  const leaf = findLeafById(tree, id)!;
  const rect = resolveLayoutGeometry(tree, area, CONFIG).leaves.get(id);
  return rect != null && rect.width + 1e-6 >= leastOf(leaf, "width") && rect.height + 1e-6 >= leastOf(leaf, "height");
}

const SCENES: readonly Scene[] = Array.from({ length: 600 }, (_, i) => scene(7001 + i));

describe("a swap carries the pane", () => {
  it("1. carried: each pane's own state is the same after the swap", () => {
    let pinned = 0;
    let floored = 0;
    let collapsedAcross = 0;
    for (const s of SCENES) {
      const after = swapLeafTiles(s.tree, s.a, s.b);
      for (const id of [s.a, s.b]) {
        const before = findLeafById(s.tree, id)!;
        const now = findLeafById(after, id);
        expect({ scene: s.name, id, own: now == null ? null : paneOwnState(now) }).toEqual({ scene: s.name, id, own: paneOwnState(before) });
        if (before.sizing != null && before.collapsed !== true) pinned++;
        if (before.minBBoxPx != null) floored++;
        if (before.collapsed === true && parentAxisOf(s.tree, id) !== parentAxisOf(after, id)) collapsedAcross++;
      }
    }
    expect(pinned).toBeGreaterThan(100);
    expect(floored).toBeGreaterThan(200);
    expect(collapsedAcross).toBeGreaterThan(40);
  });

  it("2. stays: every split keeps its ratio, and no node but the two leaves changes", () => {
    for (const s of SCENES) {
      const after = swapLeafTiles(s.tree, s.a, s.b);
      expect({ scene: s.name, ratios: ratios(after) }).toEqual({ scene: s.name, ratios: ratios(s.tree) });
      const swapped = new Set([s.a, s.b]);
      expect({ scene: s.name, places: places(after, swapped) }).toEqual({ scene: s.name, places: places(s.tree, swapped) });
    }
  });

  it("3. twice is home, across axes too", () => {
    let across = 0;
    for (const s of SCENES) {
      const once = swapLeafTiles(s.tree, s.a, s.b);
      expect({ scene: s.name, twice: swapLeafTiles(once, s.a, s.b) }).toEqual({ scene: s.name, twice: s.tree });
      if (parentAxisOf(s.tree, s.a) !== parentAxisOf(once, s.a)) across++;
    }
    expect(across).toBeGreaterThan(150);
  });

  it("4. collapse and swap commute wherever the open pane gets its least size both ways and no pane enters a group or arrives beside a pane pinned on the same axis", () => {
    let collapseChecked = 0;
    let expandChecked = 0;
    let skipped = 0;
    for (const area of [ROOMY, TIGHT]) {
      for (const s of SCENES) {
        const leaf = findLeafById(s.tree, s.a)!;
        if (leaf.collapsed !== true) {
          // Collapse then swap equals swap then collapse; the open pane is the one before the collapse, both ways.
          if (!getsLeastSize(s.tree, s.a, area) || !getsLeastSize(swapLeafTiles(s.tree, s.a, s.b), s.a, area)) {
            skipped++;
            continue;
          }
          expect({ scene: s.name, tree: swapLeafTiles(collapse(s.tree, s.a), s.a, s.b) }).toEqual({
            scene: s.name,
            tree: collapse(swapLeafTiles(s.tree, s.a, s.b), s.a),
          });
          collapseChecked++;
        } else {
          // Swap then expand equals expand then swap; the open pane is the one after the expand, both ways.
          const swapThenExpand = expand(swapLeafTiles(s.tree, s.a, s.b), s.a);
          const expandThenSwap = swapLeafTiles(expand(s.tree, s.a), s.a, s.b);
          if (!getsLeastSize(swapThenExpand, s.a, area) || !getsLeastSize(expand(s.tree, s.a), s.a, area)) {
            skipped++;
            continue;
          }
          expect({ scene: s.name, tree: swapThenExpand }).toEqual({ scene: s.name, tree: expandThenSwap });
          expandChecked++;
        }
      }
    }
    expect(collapseChecked).toBeGreaterThan(200);
    expect(expandChecked).toBeGreaterThan(100);
    expect(skipped).toBeGreaterThan(20);
  });

  it("5. the dimension follows the place: collapsed along the new parent's axis, drawn at the title bar", () => {
    let checked = 0;
    for (const s of SCENES) {
      const after = swapLeafTiles(s.tree, s.a, s.b);
      const geometry = resolveLayoutGeometry(after, ROOMY, CONFIG);
      for (const id of [s.a, s.b]) {
        const leaf = findLeafById(after, id)!;
        if (leaf.collapsed !== true) continue;
        const dim = splitAxisDimension(parentAxisOf(after, id)!);
        expect({ scene: s.name, id, dimension: leaf.collapsedDimension }).toEqual({ scene: s.name, id, dimension: dim });
        expect({ scene: s.name, id, drawn: geometry.leaves.get(id)![dim] }).toEqual({ scene: s.name, id, drawn: EXTENT });
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(150);
  });
});

// A column (vertical) holding the pane pinned 62 px high, beside a row (horizontal) of two.
const band: TilingLeafNode = {
  kind: "leaf",
  id: "band",
  tileId: "band",
  sizing: { height: "static", heightPx: 62 },
  minBBoxPx: { widthPx: 120, heightPx: 62 },
  resizeFloor: "body",
};
const column: TilingLayoutNode = {
  kind: "split",
  id: "col",
  axis: "vertical",
  ratio: 0.3,
  first: band,
  second: {
    kind: "split",
    id: "row",
    axis: "horizontal",
    ratio: 0.5,
    first: { kind: "leaf", id: "left", tileId: "left" },
    second: { kind: "leaf", id: "right", tileId: "right", minBBoxPx: { widthPx: 200 } },
  },
};

describe("what depends on the place is read again where the pane lands", () => {
  it("a pin is a size in its dimension: along the split it takes that room; across it the pane is drawn at that size, cut to its place", () => {
    const inRow = swapLeafTiles(column, "band", "left");
    const moved = findLeafById(inRow, "band")!;
    expect(moved.sizing).toEqual({ height: "static", heightPx: 62 });
    expect(parentAxisOf(inRow, "band")).toBe("horizontal");
    // Never read as a width: the row divides by its ratio.
    const rowGeometry = resolveLayoutGeometry(inRow, ROOMY, CONFIG);
    const row = rowGeometry.splits.get("row")!;
    expect(rowGeometry.leaves.get("band")!.width).toBeCloseTo((row.rect.width - CONFIG.gapPx - CONFIG.handleSizePx!) / 2, 3);
    // Across the split the pane is drawn at its pinned height, cut to its place.
    expect(rowGeometry.leaves.get("band")!.height).toBeCloseTo(Math.min(62, row.rect.height), 3);
    // In a place shorter than the pin, it is cut to its place.
    const short: TilingRect = { x: 0, y: 0, width: 1600, height: 80 };
    const shortGeometry = resolveLayoutGeometry(inRow, short, CONFIG);
    const shortRow = shortGeometry.splits.get("row")!;
    expect(shortRow.rect.height).toBeLessThan(62);
    expect(shortGeometry.leaves.get("band")!.height).toBeCloseTo(shortRow.rect.height, 3);
    const home = swapLeafTiles(inRow, "band", "left");
    expect(home).toEqual(column);
    expect(resolveLayoutGeometry(home, ROOMY, CONFIG).leaves.get("band")!.height).toBeCloseTo(62, 6);
  });

  it("a collapsed pane swapped across axes expands to what it would have had if swapped open", () => {
    const pinnedAcross: TilingLayoutNode = setLeafCollapsed(column, "band", true, EXTENT);
    const inRow = swapLeafTiles(pinnedAcross, "band", "left");
    const moved = findLeafById(inRow, "band")!;
    expect(moved.collapsed).toBe(true);
    expect(moved.collapsedDimension).toBe("width");
    expect(moved.collapsedRestore).toEqual({ height: "static", heightPx: 62 });
    expect(expand(inRow, "band")).toEqual(swapLeafTiles(column, "band", "left"));
  });

  it("a pane that lands beside a pane pinned along the split gives up that pin; the resident keeps its own", () => {
    const tree: TilingLayoutNode = {
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.5,
      first: {
        kind: "split",
        id: "a",
        axis: "vertical",
        ratio: 0.5,
        first: { kind: "leaf", id: "x", tileId: "x" },
        second: { kind: "leaf", id: "resident", tileId: "resident", sizing: { height: "static", heightPx: 80 } },
      },
      second: {
        kind: "split",
        id: "b",
        axis: "vertical",
        ratio: 0.5,
        first: { kind: "leaf", id: "y", tileId: "y" },
        second: {
          kind: "leaf",
          id: "pinned",
          tileId: "pinned",
          sizing: { height: "static", heightPx: 120, width: "static", widthPx: 300 },
          minBBoxPx: { heightPx: 90 },
        },
      },
    };
    const after = swapLeafTiles(tree, "x", "pinned");
    expect(findLeafById(after, "resident")).toEqual(findLeafById(tree, "resident"));
    expect(findLeafById(after, "pinned")).toEqual({
      kind: "leaf",
      id: "pinned",
      tileId: "pinned",
      sizing: { width: "static", widthPx: 300 },
      minBBoxPx: { heightPx: 90 },
    });
  });

  it("a pane swapped into a tab group keeps its floors there, and the group's place keeps its active member", () => {
    const tree: TilingLayoutNode = {
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.5,
      first: { ...band },
      second: {
        kind: "group",
        id: "g",
        members: [
          { kind: "leaf", id: "m1", tileId: "m1", minBBoxPx: { widthPx: 150 } },
          { kind: "leaf", id: "m2", tileId: "m2" },
        ],
        activeMemberId: "m1",
      },
    };
    const after = swapLeafTiles(tree, "band", "m1");
    expect(after).toEqual({
      ...tree,
      first: { kind: "leaf", id: "m1", tileId: "m1", minBBoxPx: { widthPx: 150 } },
      second: {
        kind: "group",
        id: "g",
        members: [{ kind: "leaf", id: "band", tileId: "band", minBBoxPx: { widthPx: 120, heightPx: 62 }, resizeFloor: "body" }, { kind: "leaf", id: "m2", tileId: "m2" }],
        activeMemberId: "band",
      },
    });
  });
});

describe("a drop beside and a join carry the pane too", () => {
  it("a drop beside moves the pane with its own state; a collapsed pane stays collapsed along its new axis", () => {
    const collapsed = setLeafCollapsed(column, "band", true, EXTENT);
    for (const tree of [column, collapsed]) {
      for (const side of ["left", "right", "top", "bottom"] as const) {
        const after = insertLeafAdjacent(tree, "band", "right", side, { preserveParentSplitAxis: false, splitRatio: 0.5 });
        const moved = findLeafById(after, "band")!;
        expect({ side, own: paneOwnState(moved) }).toEqual({ side, own: paneOwnState(findLeafById(tree, "band")!) });
        if (moved.collapsed === true) {
          expect({ side, dimension: moved.collapsedDimension }).toEqual({ side, dimension: splitAxisDimension(parentAxisOf(after, "band")!) });
        }
      }
    }
  });

  it("a join keeps the pane's floors in the group and gives up only its slot state; torn out, it keeps them", () => {
    const joined = mergeDraggedLeafIntoTarget(column, "band", "right");
    const member = findLeafById(joined, "band")!;
    expect(findGroupContainingLeaf(joined, "band")?.members.map((m) => m.id)).toEqual(["right", "band"]);
    const dropped: ReadonlyArray<string> = TILING_GROUP_MEMBER_DROPPED_FIELDS;
    const expected = Object.fromEntries(Object.entries(band).filter(([key]) => !dropped.includes(key)));
    expect(member).toEqual(expected);
    // The target that became a group's first member keeps its floors too.
    expect(findLeafById(joined, "right")).toEqual({ kind: "leaf", id: "right", tileId: "right", minBBoxPx: { widthPx: 200 } });
    expect(extractLeafNode(joined, "band").extractedLeaf).toEqual(expected);
  });
});

describe("the drag and the move rule swap the same way", () => {
  it("a swap-panes move carries each pane's floors and collapse", () => {
    const tree: TilingLayoutNode = {
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.5,
      first: { kind: "leaf", id: "p", tileId: "p", minBBoxPx: { widthPx: 180, heightPx: 140 }, resizeFloor: "body" },
      second: { kind: "leaf", id: "q", tileId: "q", minBBoxPx: { heightPx: 120 } },
    };
    const moved = resolveTilingMove({
      layout: tree,
      move: { kind: "swap-panes", sourceLeafId: "p", targetLeafId: "q" },
      container: { width: ROOMY.width, height: ROOMY.height },
      config: CONFIG,
    });
    expect(moved.refusal).toBeNull();
    expect(moved.layout).toEqual(swapLeafTiles(tree, "p", "q"));
    expect(moved.layout).toEqual({ ...tree, first: tree.second, second: tree.first });
  });

  it("focus follows the dragged pane, which keeps its own leaf id through a swap", () => {
    expect(
      resolveDragCommitFocusLeafId("p", { leafId: "q", action: "swap", zone: "center", finalEdge: null, selectedSplitZone: null } as never),
    ).toBe("p");
  });
});
