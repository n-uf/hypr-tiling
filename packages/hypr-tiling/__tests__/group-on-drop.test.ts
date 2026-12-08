/**
 * `grouping.groupOnDrop: false`, read through the renderer's drag hit session (`nextDragHitSession`) over seeded
 * layouts, every pane and group subject, and a grid of pointer points, with every group's tab strip and a host drop
 * element on every pane measured:
 *
 * - P2: no release makes a group gain a member and none forms a group; outside the dragged tab's own strip the hit
 *   reads every point as the same drag with no strip and no drop element would (a point over a strip is over that
 *   pane); over its own strip a tab still reorders. Floors on the points over other strips, over drop elements, and on
 *   the reorders; the `true` twin over the same points does join, with a floor, so the sampling reaches the joins.
 * - P4: a member dragged out of its group still leaves it with the option off, as it does with it on. A floor on
 *   those releases.
 *
 * Red control (`scripts/multi-selection-mutants.mjs`): a join place offered with `groupOnDrop: false`.
 */
import { describe, expect, it } from "@jest/globals";
import type { TilingHeld } from "@n-uf/placement/tiling";
import { TILING_INTERACTION_CAPABILITY_DEFAULTS } from "../engine/interaction-capabilities";
import { collectGroups, findGroupContainingLeaf } from "../engine/state";
import type { TilingDragPartGeometry, TilingDragStripGeometry } from "../engine/tiling-drag-tree";
import type { TilingLayoutConfig, TilingLayoutNode } from "../engine/types";
import { nextDragHitSession, type DragHitInputs, type DragHitSession } from "../react/tiling-renderer";
import { seeded } from "./golden/cases";
import { allLeafIds, allTileIds, groupedLeafCount, pick, randomLayout, type Random } from "./multi-selection-fixture";

const WIDTH = 1200;
const HEIGHT = 800;
const STRIP_H = 28;
const config: TilingLayoutConfig = { gapPx: 6, minPaneSizePx: 60, handleSizePx: 0 };

const inputsOf = (layout: TilingLayoutNode, groupOnDrop: boolean | undefined): DragHitInputs => ({
  layout,
  config,
  width: WIDTH,
  height: HEIGHT,
  basis: "lift",
  geometry: TILING_INTERACTION_CAPABILITY_DEFAULTS.dropHitZoneGeometry,
  gated: new Set<string>(),
  grouping: true,
  ...(groupOnDrop !== undefined ? { groupOnDrop } : {}),
  footprints: new Map(),
  foldOrder: [],
});

/** Every group's tab strip across its slot's top, and a host drop element (a band under the strip) on every pane. */
function geometryOf(layout: TilingLayoutNode): TilingDragPartGeometry {
  const strips = new Map<string, TilingDragStripGeometry>();
  for (const group of collectGroups(layout)) {
    strips.set(group.id, { top: 0, height: STRIP_H, left: 0, gap: 2, widths: new Map(group.members.map((m) => [m.tileId, 90])) });
  }
  const bands = new Map(allTileIds(layout).map((tile) => [tile, [{ left: 12, top: STRIP_H + 10, right: 12, height: 24 }]]));
  return { strips, bands };
}

/** What a release at a place commits, or null (home, refused, nothing). */
function commitAt(session: DragHitSession, place: string | null): TilingLayoutNode | null {
  if (place == null) return null;
  const held: TilingHeld<string> | null = session.hit.heldOf(place);
  if (held == null || held.kind === "home") return null;
  const after = session.drag.after(held);
  return after.refusal == null ? (after.tree.layout ?? null) : null;
}

const groupIds = (layout: TilingLayoutNode): Set<string> => new Set(collectGroups(layout).map((g) => g.id));

/**
 * A group gained a member or a group was formed. A swap that trades a member for a loose pane (the pane takes the
 * member's tab, the member its slot) gains nothing: the group's size and the grouped panes' count stay.
 */
function grouped(before: TilingLayoutNode, after: TilingLayoutNode): boolean {
  const known: Set<string> = groupIds(before);
  if ([...groupIds(after)].some((id) => !known.has(id))) return true;
  for (const group of collectGroups(after)) {
    const was = collectGroups(before).find((g) => g.id === group.id)!;
    if (group.members.length > was.members.length) return true;
  }
  return groupedLeafCount(after) > groupedLeafCount(before);
}

const sameMembers = (a: TilingLayoutNode, b: TilingLayoutNode, groupId: string): boolean => {
  const ids = (l: TilingLayoutNode): string =>
    [...(collectGroups(l).find((g) => g.id === groupId)?.members.map((m) => m.id) ?? [])].sort().join(",");
  return ids(a) === ids(b);
};

interface Rects {
  readonly strips: Array<{ groupId: string; x: number; y: number; width: number; height: number }>;
  readonly bands: Array<{ x: number; y: number; width: number; height: number }>;
}

/** Where the strips and drop elements sit on the lift, as the hit lays them. */
function rectsOf(session: DragHitSession, layout: TilingLayoutNode): Rects {
  const strips: Rects["strips"] = [];
  const bands: Rects["bands"] = [];
  for (const [tile, r] of session.drag.lift.layout) {
    const group = collectGroups(layout).find((g) => g.members.some((m) => m.tileId === tile));
    if (group != null) strips.push({ groupId: group.id, x: r.x, y: r.y, width: r.width, height: Math.min(STRIP_H, r.height) });
    bands.push({ x: r.x + 12, y: r.y + STRIP_H + 10, width: r.width - 24, height: 24 });
  }
  return { strips, bands };
}

const inside = (p: { x: number; y: number }, r: { x: number; y: number; width: number; height: number }): boolean =>
  p.x > r.x + 1 && p.x < r.x + r.width - 1 && p.y > r.y + 1 && p.y < r.y + r.height - 1;

const near = (p: { x: number; y: number }, r: { x: number; y: number; width: number; height: number }, eps: number): boolean =>
  p.x > r.x - eps && p.x < r.x + r.width + eps && p.y > r.y - eps && p.y < r.y + r.height + eps;

describe("P2 and P4: grouping.groupOnDrop false", (): void => {
  it("P2: no release groups; off the own strip the hit is the bare one; the own strip reorders; the true twin joins", (): void => {
    const random: Random = seeded(2153);
    const seen = { otherStrip: 0, band: 0, reorder: 0, twinJoins: 0, points: 0 };
    const failures: string[] = [];
    for (let run = 0; run < 70; run += 1) {
      const layout: TilingLayoutNode = randomLayout(random, 5, 0.5);
      const source: string = pick(random, allLeafIds(layout));
      const ownGroup = findGroupContainingLeaf(layout, source);
      const subject: "group" | undefined = ownGroup != null && random() < 0.4 ? "group" : undefined;
      const geometry: TilingDragPartGeometry = geometryOf(layout);
      const off = nextDragHitSession(null, inputsOf(layout, false), source, subject, () => geometry);
      const on = nextDragHitSession(null, inputsOf(layout, undefined), source, subject, () => geometry);
      const bare = nextDragHitSession(null, inputsOf(layout, false), source, subject, () => ({}));
      if (off == null || on == null || bare == null) continue;
      const rects: Rects = rectsOf(off, layout);
      const ownStripGroup: string | null = subject === "group" ? null : (ownGroup?.id ?? null);
      for (let x = 7; x < WIDTH; x += 23) {
        for (let y = 5; y < HEIGHT; y += 11) {
          const p = { x, y };
          seen.points += 1;
          const placeOff: string | null = off.hit.placeAt(p);
          const tree: TilingLayoutNode | null = commitAt(off, placeOff);
          const strip = rects.strips.find((s) => inside(p, s));
          // The own strip with a margin: its edge is the hit model's own tie-break.
          const onOwnStrip: boolean = rects.strips.some((s) => s.groupId === ownStripGroup && near(p, s, 3));
          if (tree != null && grouped(layout, tree)) {
            const isReorder: boolean = onOwnStrip && ownStripGroup != null && sameMembers(layout, tree, ownStripGroup) && groupedLeafCount(tree) === groupedLeafCount(layout);
            if (!isReorder) failures.push(`run ${run} ${x},${y}: ${placeOff} groups with groupOnDrop false`);
          }
          if (onOwnStrip) {
            if (placeOff != null && off.hit.heldOf(placeOff)?.kind === "join") seen.reorder += 1;
          } else {
            const placeBare: string | null = bare.hit.placeAt(p);
            if (placeOff !== placeBare) failures.push(`run ${run} ${x},${y}: reads ${placeOff}, the bare hit ${placeBare}`);
            if (strip != null) seen.otherStrip += 1;
            else if (rects.bands.some((b) => inside(p, b))) seen.band += 1;
          }
          const treeOn: TilingLayoutNode | null = commitAt(on, on.hit.placeAt(p));
          if (treeOn != null && grouped(layout, treeOn) && !onOwnStrip) seen.twinJoins += 1;
        }
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
    expect(seen.otherStrip).toBeGreaterThanOrEqual(300);
    expect(seen.band).toBeGreaterThanOrEqual(300);
    expect(seen.reorder).toBeGreaterThanOrEqual(30);
    expect(seen.twinJoins).toBeGreaterThanOrEqual(300);
  });

  it("P4: a member dragged out of its group leaves it with the option off, as with it on", (): void => {
    const random: Random = seeded(4153);
    let out = 0;
    const failures: string[] = [];
    for (let run = 0; run < 60; run += 1) {
      const layout: TilingLayoutNode = randomLayout(random, 5, 0.6);
      const members: string[] = collectGroups(layout).flatMap((g) => g.members.map((m) => m.id));
      if (members.length === 0) continue;
      const source: string = pick(random, members);
      const group = findGroupContainingLeaf(layout, source)!;
      const geometry: TilingDragPartGeometry = geometryOf(layout);
      const off = nextDragHitSession(null, inputsOf(layout, false), source, undefined, () => geometry);
      const on = nextDragHitSession(null, inputsOf(layout, true), source, undefined, () => geometry);
      if (off == null || on == null) continue;
      for (let x = 7; x < WIDTH; x += 29) {
        for (let y = 5; y < HEIGHT; y += 17) {
          const p = { x, y };
          const placeOff: string | null = off.hit.placeAt(p);
          const tree: TilingLayoutNode | null = commitAt(off, placeOff);
          if (tree == null) continue;
          const left: boolean = findGroupContainingLeaf(tree, source)?.id !== group.id;
          if (!left) continue;
          out += 1;
          // The same place with the option on commits the same tree: drag-out is not a join, and stays as it was.
          const placeOn: string | null = on.hit.placeAt(p);
          if (placeOn === placeOff) {
            const treeOn: TilingLayoutNode | null = commitAt(on, placeOn);
            if (treeOn == null || JSON.stringify(treeOn) !== JSON.stringify(tree)) failures.push(`run ${run} ${x},${y}: ${placeOff} commits differently with the option on`);
          }
        }
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
    expect(out).toBeGreaterThanOrEqual(500);
  });
});
