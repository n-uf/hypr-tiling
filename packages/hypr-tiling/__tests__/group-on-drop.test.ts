/**
 * `grouping.groupOnDrop: false`, read through the renderer's drag hit session (`nextDragHitSession`) over seeded
 * layouts, every pane and group subject, and a grid of pointer points, with every group's tab strip and a host drop
 * element on every pane measured:
 *
 * - P2: no pane that was outside a group before a drop is a member of one after it, and no pane is a member of
 *   another group than before. Outside the dragged tab's own strip the hit reads every point as the same drag with no
 *   strip and no drop element would (a point over a strip is over that pane); over its own strip a tab still reorders.
 *   Over a group's drawn member a loose pane's swap trades its slot with the whole group; a tab torn off its group has
 *   no such swap over a pane outside it, so that place is withheld (`{ code: "withheld" }`) and shows refused feedback
 *   (rest layout in `snap`, invalid custom cursor, no indicator or swap wash, no `onPaneShort`, release restores lift).
 *   Floors on the points over other
 *   strips, over drop elements, over drawn members, on the reorders, the whole-group swaps and the withheld swaps; the
 *   `true` twin over the same points joins and swaps panes into groups, with floors, so the sampling reaches both.
 * - P2, the swaps that stay allowed (positive oracle, by slot): two loose panes each take the other's slot; a loose
 *   pane and a whole group each take the other's slot, the group's members as they were; two tabs of one group trade
 *   places in it. On drags and at the adapter, with a floor on each.
 * - With grouping off the option is ignored: every drop commits what it commits with the option on.
 * - P4: a member dragged out of its group still leaves it with the option off, as it does with it on. A floor on
 *   those releases.
 *
 * Red controls (`scripts/multi-selection-mutants.mjs`): a join place offered with `groupOnDrop: false`; a swap puts a
 * loose pane in a group, a torn tab swaps out of its group, two loose panes no longer swap, a loose pane's swap with a
 * whole group does nothing, two tabs of one group no longer swap, all with the option off.
 */
import { describe, expect, it } from "@jest/globals";
import type { TilingBasis, TilingHeld } from "@n-uf/placement/tiling";
import { resolveDragCursorPresentation } from "../engine/drag-cursor";
import { TILING_INTERACTION_CAPABILITY_DEFAULTS, resolveInteractionCapabilities } from "../engine/interaction-capabilities";
import { collectGroups, findGroupContainingLeaf } from "../engine/state";
import {
  createTilingDragOps,
  deriveDropCommit,
  resolveTilingSwapPreview,
  tilingDragZoneRefusals,
  type TilingDragPartGeometry,
  type TilingDragStripGeometry,
} from "../engine/tiling-drag-tree";
import type { TilingLayoutConfig, TilingLayoutNode } from "../engine/types";
import { nextDragHitSession, readDragHit, type DragHitInputs, type DragHitSession } from "../react/tiling-renderer";
import { seeded } from "./golden/cases";
import { allLeafIds, allTileIds, pick, randomLayout, type Random } from "./multi-selection-fixture";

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

/**
 * The first pane that is a member of a group after the drop and was outside a group before it, or in another group:
 * by who is in a group, not by how many. A pane that left its group (dragged out) is not one.
 */
function regrouped(before: TilingLayoutNode, after: TilingLayoutNode): string | null {
  for (const leafId of allLeafIds(after)) {
    const now = findGroupContainingLeaf(after, leafId);
    if (now != null && findGroupContainingLeaf(before, leafId)?.id !== now.id) return leafId;
  }
  return null;
}

/** Where the slot `id` (a loose leaf or a whole group) sits, as the split sides down to it ("" for the root), or null. */
function pathOf(node: TilingLayoutNode, id: string, at: string = ""): string | null {
  if (node.id === id) return at;
  if (node.kind !== "split") return null;
  return pathOf(node.first, id, `${at}a`) ?? pathOf(node.second, id, `${at}b`);
}

/** The tile a leaf shows (a member's own), or null. */
function leafTile(node: TilingLayoutNode, leafId: string): string | null {
  if (node.kind === "leaf") return node.id === leafId ? node.tileId : null;
  if (node.kind === "group") return node.members.find((m) => m.id === leafId)?.tileId ?? null;
  return leafTile(node.first, leafId) ?? leafTile(node.second, leafId);
}

/** The group whose member is drawn as `tile` on the lift, or null for a loose pane. */
const groupOfTile = (layout: TilingLayoutNode, tile: string) =>
  collectGroups(layout).find((g) => g.members.some((m) => m.tileId === tile)) ?? null;

interface Rects {
  readonly strips: Array<{ groupId: string; x: number; y: number; width: number; height: number }>;
  readonly bands: Array<{ x: number; y: number; width: number; height: number }>;
  /** Each drawn pane's body on the lift, by tile. */
  readonly bodies: Array<{ tile: string; x: number; y: number; width: number; height: number }>;
}

/** Where the strips, drop elements and pane bodies sit on the lift, as the hit lays them. */
function rectsOf(session: DragHitSession, layout: TilingLayoutNode): Rects {
  const strips: Rects["strips"] = [];
  const bands: Rects["bands"] = [];
  const bodies: Rects["bodies"] = [];
  for (const [tile, r] of session.drag.lift.layout) {
    const group = groupOfTile(layout, tile);
    if (group != null) strips.push({ groupId: group.id, x: r.x, y: r.y, width: r.width, height: Math.min(STRIP_H, r.height) });
    bands.push({ x: r.x + 12, y: r.y + STRIP_H + 10, width: r.width - 24, height: 24 });
    bodies.push({ tile, x: r.x, y: r.y, width: r.width, height: r.height });
  }
  return { strips, bands, bodies };
}

const inside = (p: { x: number; y: number }, r: { x: number; y: number; width: number; height: number }): boolean =>
  p.x > r.x + 1 && p.x < r.x + r.width - 1 && p.y > r.y + 1 && p.y < r.y + r.height - 1;

const near = (p: { x: number; y: number }, r: { x: number; y: number; width: number; height: number }, eps: number): boolean =>
  p.x > r.x - eps && p.x < r.x + r.width + eps && p.y > r.y - eps && p.y < r.y + r.height + eps;

describe("P2 and P4: grouping.groupOnDrop false", (): void => {
  it("P2: no pane enters a group or changes group; off the own strip the hit is the bare one; swaps trade whole groups or are withheld", (): void => {
    const random: Random = seeded(2153);
    const seen = { otherStrip: 0, band: 0, reorder: 0, twinJoins: 0, points: 0, overMember: 0, unitSwap: 0, looseSwap: 0, withheld: 0, twinSwapIn: 0 };
    const failures: string[] = [];
    for (let run = 0; run < 90; run += 1) {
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
          const moved: string | null = tree != null ? regrouped(layout, tree) : null;
          if (moved != null) failures.push(`run ${run} ${x},${y}: ${placeOff} puts ${moved} in a group it was not in`);
          // Over a group's drawn member, in its body (off its strip and drop element).
          const body = rects.bodies.find((b) => inside(p, b));
          const target = body != null ? groupOfTile(layout, body.tile) : null;
          const inBody: boolean = body != null && strip == null && !rects.bands.some((b) => near(p, b, 2));
          if (inBody && target != null && target.id !== ownGroup?.id && subject !== "group") {
            seen.overMember += 1;
            const heldOff = placeOff != null ? off.hit.heldOf(placeOff) : null;
            if (heldOff?.kind === "swap" && tree != null && ownGroup == null) {
              // A loose pane trades its slot with the whole group: the group keeps its members, the pane stays loose,
              // the pane sits in the group's old slot and the group in the pane's.
              seen.unitSwap += 1;
              const after = collectGroups(tree).find((g) => g.id === target.id);
              if (after == null || after.members.map((m) => m.id).join() !== target.members.map((m) => m.id).join()) {
                failures.push(`run ${run} ${x},${y}: the swap did not keep ${target.id} whole`);
              }
              if (pathOf(tree, source) !== pathOf(layout, target.id) || pathOf(tree, target.id) !== pathOf(layout, source)) {
                failures.push(`run ${run} ${x},${y}: ${source} and ${target.id} did not trade slots`);
              }
            }
            const heldOn = on.hit.placeAt(p);
            const treeOnHere = commitAt(on, heldOn);
            if (on.hit.heldOf(heldOn ?? "")?.kind === "swap" && treeOnHere != null && regrouped(layout, treeOnHere) != null) seen.twinSwapIn += 1;
          }
          // Two loose panes swap with the option off: each sits in the other's slot.
          if (inBody && target == null && ownGroup == null && subject !== "group" && body != null) {
            const heldOff = placeOff != null ? off.hit.heldOf(placeOff) : null;
            const other = allLeafIds(layout).find((id) => leafTile(layout, id) === body.tile);
            if (heldOff?.kind === "swap" && tree != null && other != null) {
              seen.looseSwap += 1;
              if (pathOf(tree, source) !== pathOf(layout, other) || pathOf(tree, other) !== pathOf(layout, source)) {
                failures.push(`run ${run} ${x},${y}: the loose panes ${source} and ${other} did not trade slots`);
              }
            }
          }
          // A tab torn off its group, over the body of a pane outside it (loose, or another group's): no swap keeps the
          // groups, so the place is withheld (`{ code: "withheld" }`) rather than reading as home.
          if (inBody && subject !== "group" && ownGroup != null && target?.id !== ownGroup.id) {
            const heldOff = placeOff != null ? off.hit.heldOf(placeOff) : null;
            if (heldOff?.kind === "swap") failures.push(`run ${run} ${x},${y}: a torn tab holds ${placeOff}`);
            const readOff = off.hit.read({ shown: null }, p);
            if (readOff.refused?.kind === "swap") {
              seen.withheld += 1;
              if (placeOff !== null) failures.push(`run ${run} ${x},${y}: withheld swap returned placeAt ${placeOff}, expected null`);
              const refusal = off.drag.after(readOff.refused).refusal;
              if (refusal?.code !== "withheld") {
                failures.push(`run ${run} ${x},${y}: withheld swap refusal was ${refusal?.code ?? "null"}, expected withheld`);
              }
            }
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
          if (treeOn != null && regrouped(layout, treeOn) != null && !onOwnStrip) seen.twinJoins += 1;
        }
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
    expect(seen.otherStrip).toBeGreaterThanOrEqual(300);
    expect(seen.band).toBeGreaterThanOrEqual(300);
    expect(seen.reorder).toBeGreaterThanOrEqual(30);
    expect(seen.twinJoins).toBeGreaterThanOrEqual(300);
    // Drops over drawn members: a loose pane's swap trades with the whole group; a torn tab's swap is withheld.
    expect(seen.overMember).toBeGreaterThanOrEqual(1000);
    expect(seen.unitSwap).toBeGreaterThanOrEqual(200);
    expect(seen.looseSwap).toBeGreaterThanOrEqual(200);
    expect(seen.withheld).toBeGreaterThanOrEqual(200);
    // With the option on, a swap over a member does put a pane in a group there: the sampling reaches the case.
    expect(seen.twinSwapIn).toBeGreaterThanOrEqual(200);
  });

  it("P2: the swaps that stay allowed, at the adapter: loose with loose, a loose pane with a whole group, two tabs of one group", (): void => {
    const random: Random = seeded(2253);
    const ops = createTilingDragOps({ groupOnDrop: false });
    const seen = { loose: 0, whole: 0, sameGroup: 0, withheld: 0 };
    const failures: string[] = [];
    for (let run = 0; run < 1500; run += 1) {
      const layout: TilingLayoutNode = randomLayout(random, 6, 0.5);
      const ids: string[] = allLeafIds(layout);
      const a: string = pick(random, ids);
      const b: string = pick(random, ids.filter((id) => id !== a).length > 0 ? ids.filter((id) => id !== a) : ids);
      if (a === b) continue;
      const from = findGroupContainingLeaf(layout, a);
      const to = findGroupContainingLeaf(layout, b);
      const raw = ops.swap({ layout }, { kind: "pane", pane: leafTile(layout, a)! }, leafTile(layout, b)!);
      if (from != null && (to == null || to.id !== from.id)) {
        seen.withheld += 1;
        if (raw !== null) failures.push(`run ${run}: a torn tab's swap with ${b} was not withheld (expected null)`);
        continue;
      }
      const out = raw?.layout;
      if (out == null) {
        failures.push(`run ${run}: the swap emptied the tree`);
        continue;
      }
      if (from == null && to == null) {
        seen.loose += 1;
        if (pathOf(out, a) !== pathOf(layout, b) || pathOf(out, b) !== pathOf(layout, a)) failures.push(`run ${run}: ${a} and ${b} did not trade slots`);
      } else if (from == null && to != null) {
        seen.whole += 1;
        const kept = collectGroups(out).find((g) => g.id === to.id);
        if (kept == null || kept.members.map((m) => m.id).join() !== to.members.map((m) => m.id).join()) failures.push(`run ${run}: ${to.id} did not stay whole`);
        if (pathOf(out, a) !== pathOf(layout, to.id) || pathOf(out, to.id) !== pathOf(layout, a)) failures.push(`run ${run}: ${a} and ${to.id} did not trade slots`);
      } else if (from != null && to != null && from.id === to.id) {
        seen.sameGroup += 1;
        const before = from.members.map((m) => m.id);
        const expected = before.map((id) => (id === a ? b : id === b ? a : id));
        const after = collectGroups(out).find((g) => g.id === from.id)?.members.map((m) => m.id);
        if (after?.join() !== expected.join()) failures.push(`run ${run}: the tabs ${a} and ${b} did not trade places in ${from.id}`);
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
    expect(seen.loose).toBeGreaterThanOrEqual(100);
    expect(seen.whole).toBeGreaterThanOrEqual(100);
    expect(seen.sameGroup).toBeGreaterThanOrEqual(50);
    expect(seen.withheld).toBeGreaterThanOrEqual(100);
  });

  it("P2: withheld torn-tab swaps show refused feedback on both bases (snap rest layout, invalid cursor, no indicator or wash, release restores lift without refusedFit)", (): void => {
    const random: Random = seeded(2299);
    const seen = { liftLoose: 0, liftGroup: 0, baseLoose: 0, baseGroup: 0 };
    const failures: string[] = [];
    for (const basis of ["lift", "base"] as const satisfies ReadonlyArray<TilingBasis>) {
      for (let run = 0; run < 45; run += 1) {
        const layout: TilingLayoutNode = randomLayout(random, 5, 0.55);
        const members: string[] = collectGroups(layout).flatMap((g) => g.members.map((m) => m.id));
        if (members.length === 0) continue;
        const source: string = pick(random, members);
        const ownGroup = findGroupContainingLeaf(layout, source)!;
        const geometry: TilingDragPartGeometry = geometryOf(layout);
        const baseInputs: DragHitInputs = { ...inputsOf(layout, false), basis, carried: [leafTile(layout, source)!] };
        const session = nextDragHitSession(null, baseInputs, source, undefined, () => geometry);
        if (session == null) continue;
        const rects: Rects = rectsOf(session, layout);
        for (const body of rects.bodies) {
          const targetGroup = groupOfTile(layout, body.tile);
          if (targetGroup?.id === ownGroup.id) continue;
          const targetLeafId = allLeafIds(layout).find((id) => leafTile(layout, id) === body.tile);
          if (targetLeafId == null) continue;
          const p = { x: body.x + body.width / 2, y: body.y + body.height / 2 };
          const read = session.hit.read({ shown: null }, p);
          if (read.refused?.kind !== "swap" || read.refused.at !== body.tile) continue;
          if (basis === "lift") {
            if (targetGroup == null) seen.liftLoose += 1;
            else seen.liftGroup += 1;
          } else {
            if (targetGroup == null) seen.baseLoose += 1;
            else seen.baseGroup += 1;
          }
          if (session.hit.placeAt(p) !== null) {
            failures.push(`${basis} run ${run} ${body.tile}: placeAt returned ${session.hit.placeAt(p)}, expected null`);
          }
          if (read.held !== null || read.mark !== null) {
            failures.push(`${basis} run ${run} ${body.tile}: expected held=null and mark=null`);
          }
          const after = session.drag.after(read.refused);
          if (
            after.refusal?.code !== "withheld" ||
            after.tree !== session.drag.lift.tree ||
            after.landing !== null ||
            after.moved.length !== 0
          ) {
            failures.push(`${basis} run ${run} ${body.tile}: unexpected after(refused) ${JSON.stringify(after.refusal)}`);
          }
          const expectedFrame = basis === "base" ? session.drag.base : session.drag.lift;
          if (session.hit.drawn(read) !== expectedFrame) {
            failures.push(`${basis} run ${run} ${body.tile}: drawn(read) did not return ${basis} frame`);
          }
          if (session.hit.release(read).tree !== session.drag.lift.tree) {
            failures.push(`${basis} run ${run} ${body.tile}: release(read) did not restore lift tree`);
          }
          // Drive readDragHit on a fresh clean session to verify the renderer's full refusal pipeline.
          const probe = nextDragHitSession(null, baseInputs, source, undefined, () => geometry)!;
          const dropState = readDragHit(probe, p, 1, 0);
          if (
            dropState == null ||
            dropState.action !== "none" ||
            dropState.zone !== "center" ||
            dropState.blockedReason !== "withheld" ||
            dropState.mark != null
          ) {
            failures.push(`${basis} run ${run} ${body.tile}: unexpected dropState ${JSON.stringify(dropState)}`);
          }
          if (probe.atHome !== false) {
            failures.push(`${basis} run ${run} ${body.tile}: expected atHome=false`);
          }
          if (probe.refusedFit !== null) {
            failures.push(`${basis} run ${run} ${body.tile}: withheld swap recorded refusedFit`);
          }
          if (probe.frame !== (basis === "base" ? probe.drag.base : probe.drag.lift)) {
            failures.push(`${basis} run ${run} ${body.tile}: probe.frame did not stay on ${basis} rest layout`);
          }
          const cursor = resolveDragCursorPresentation(dropState, source);
          if (cursor.kind !== "invalid" || cursor.tone !== "invalid") {
            failures.push(`${basis} run ${run} ${body.tile}: expected invalid cursor, got ${JSON.stringify(cursor)}`);
          }
          if (resolveTilingSwapPreview(probe.drag, targetLeafId) !== null) {
            failures.push(`${basis} run ${run} ${body.tile}: expected no swap wash preview`);
          }
          const commit = deriveDropCommit({
            layout,
            sourceLeafId: source,
            target: dropState,
            container: { width: WIDTH, height: HEIGHT },
            config,
            drag: probe.drag,
            groupOnDrop: false,
          });
          if (commit !== null) {
            failures.push(`${basis} run ${run} ${body.tile}: deriveDropCommit committed a withheld swap`);
          }
          if (tilingDragZoneRefusals(probe.drag, targetLeafId)?.center !== "withheld") {
            failures.push(`${basis} run ${run} ${body.tile}: zone refusals center was not withheld`);
          }
        }
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
    expect(seen.liftLoose).toBeGreaterThanOrEqual(40);
    expect(seen.liftGroup).toBeGreaterThanOrEqual(20);
    expect(seen.baseLoose).toBeGreaterThanOrEqual(40);
    expect(seen.baseGroup).toBeGreaterThanOrEqual(20);
  });

  it("with grouping off the option is ignored: every drop commits what it commits with the option on", (): void => {
    const random: Random = seeded(2353);
    const resolved = resolveInteractionCapabilities({ grouping: { enable: false, groupOnDrop: false } });
    let compared = 0;
    let swapsIntoGroups = 0;
    const failures: string[] = [];
    for (let run = 0; run < 30; run += 1) {
      const layout: TilingLayoutNode = randomLayout(random, 5, 0.5);
      const source: string = pick(random, allLeafIds(layout));
      // The raw option, not the resolved one: the drag session itself ignores it while grouping is off.
      const off = nextDragHitSession(null, { ...inputsOf(layout, false), grouping: false }, source, undefined, () => ({}));
      const on = nextDragHitSession(null, { ...inputsOf(layout, true), grouping: false }, source, undefined, () => ({}));
      if (off == null || on == null) continue;
      for (let x = 7; x < WIDTH; x += 37) {
        for (let y = 5; y < HEIGHT; y += 19) {
          const p = { x, y };
          const a = commitAt(off, off.hit.placeAt(p));
          const b = commitAt(on, on.hit.placeAt(p));
          compared += 1;
          if (JSON.stringify(a) !== JSON.stringify(b)) failures.push(`run ${run} ${x},${y}: the drop differs`);
          if (b != null && regrouped(layout, b) != null) swapsIntoGroups += 1;
        }
      }
    }
    expect(resolved.grouping.groupOnDrop).toBe(true);
    expect(failures.slice(0, 10)).toEqual([]);
    expect(compared).toBeGreaterThanOrEqual(10000);
    // The old swap, which trades a pane into a group's tab, is still reached.
    expect(swapsIntoGroups).toBeGreaterThanOrEqual(50);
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
