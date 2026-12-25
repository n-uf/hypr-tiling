/** Building and rebuilding the hit session of a drag. */
import { createDragIntent } from "@n-uf/motion/drag";
import type { PaneRegionOptions, TilingDrag, TilingHit, TilingHitTarget } from "@n-uf/placement/tiling";
import { detachDragSubject, type DragSubject } from "../../engine/drag-machine";
import type { TilingZoneGeometryConfig } from "../../engine/drop-intent-resolver";
import { resolveFoldLayoutInOrder } from "../../engine/fold-layout";
import { carriedEndOrder, foldOrderOf } from "../../engine/fold-order";
import type { TilingFoldPlan } from "../../engine/fold-plan";
import { type FrozenTileSizingMap, tileSizingEntryForLayout } from "../../engine/least-size";
import { parkEndOrder } from "../../engine/spine-open";
import { findGroupContainingLeaf, findLeafById } from "../../engine/state";
import {
  createLayoutTilingDrag,
  sameLayoutTree,
  type TilingDragPartGeometry,
  tilingDragParts,
  type TilingDragTree,
  tilingStillTiles,
} from "../../engine/tiling-drag-tree";
import type { ResolvedTilingDropHitZoneGeometryCapability, TilingLayoutNode } from "../types";
import type { DragHitHold } from "./drag-hit-hold";
import type { DragHitInputs, DragHitSession } from "./drag-hit-types";

/**
 * Build the per-resolve zone-geometry config from the resolved interaction
 * capability (the adjustable center swap fraction and center floor) plus the
 * live `devicePixelRatio`. The capability defaults equal
 * `TILING_DROP_INTENT_CONFIG`, so an unconfigured renderer keeps today's
 * behavior; `resolvePaneCenterGeometry` clamps `centerRatio` and floors the px
 * knobs, so this stays a thin pass-through.
 */
export function currentGeometryConfig(
  geometry: ResolvedTilingDropHitZoneGeometryCapability,
): TilingZoneGeometryConfig {
  const devicePixelRatio: number =
    typeof window === "undefined" ? 1 : window.devicePixelRatio;
  return {
    centerRatio: geometry.centerRatio,
    centerRatioX: geometry.centerRatioX,
    centerRatioY: geometry.centerRatioY,
    centerMinPx: geometry.centerMinPx,
    devicePixelRatio: devicePixelRatio > 0 ? devicePixelRatio : 1,
  };
}

/**
 * The fold order a drag that commits no tree ends with, under a fold (`null`: none is stored, the order at pick-up
 * stands):
 * - a release that places nothing (home, a refused place, nothing held) after a park opened a spine, or of a pane
 *   carried in: {@link parkEndOrder} on the lift after the last open, so what was drawn stays drawn;
 * - any other cancel (Escape, a lost pointer) undoes every open: nothing for a pickup, and for a pane carried in its
 *   end order on the lift it arrived with ({@link carriedEndOrder}), never a carry undone.
 */
export function cancelledEndOrderOf(hold: DragHitHold | null): ReadonlyArray<string> | null {
  if (hold == null || !hold.session.config.fold) {
    return null;
  }
  const { session } = hold;
  const { lift, subject } = session.drag;
  const own: string = subject.kind === "pane" ? subject.pane : subject.stack.active;
  if (session.released && (session.opens > 0 || session.carried != null)) {
    return parkEndOrder(own, { order: lift.order, open: new Set<string>(lift.layout.keys()) });
  }
  return session.carried == null ? null : carriedEndOrder(own, session.arrival);
}

/**
 * The lift order of a pane carried in (Open first): the panes the workspace drew open before the arrival, in the order
 * it drew them with, then that order, then the carried tiles. So every fold keeps the side it showed before the
 * pane came, and the carried pane may be held on a spine; at the end it opens (a drop's `after.order`, or
 * {@link carriedEndOrder} when the carry is cancelled).
 */
export function carriedArrivalFoldOrder(
  inputs: DragHitInputs,
  sourceLeafId: string,
  subject: DragSubject | undefined,
  carried: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const drawn: ReadonlyArray<string> = inputs.foldOrder.filter((tile: string): boolean => !carried.includes(tile));
  const before: TilingLayoutNode = detachDragSubject(inputs.layout, sourceLeafId, subject);
  const plan: TilingFoldPlan = resolveFoldLayoutInOrder(
    before,
    { x: 0, y: 0, width: inputs.width, height: inputs.height },
    inputs.config,
    drawn,
    inputs.tiles,
  );
  const open: string[] = [];
  for (const leafId of plan.leaves.keys()) {
    const tile: string | undefined = findLeafById(before, leafId)?.tileId;
    if (tile != null) open.push(tile);
  }
  return foldOrderOf([...drawn.filter((tile: string): boolean => open.includes(tile)), ...open, ...drawn, ...carried]);
}

/** The hit's region options from the drop hit-zone geometry capability. */
export function dragHitOptions(geometry: ResolvedTilingDropHitZoneGeometryCapability): { regions: PaneRegionOptions } {
  const g = currentGeometryConfig(geometry);
  return { regions: { centerX: g.centerRatioX ?? g.centerRatio, centerY: g.centerRatioY ?? g.centerRatio, centerMin: g.centerMinPx, pixelRatio: g.devicePixelRatio } };
}

export function createDragHitSession(
  inputs: DragHitInputs,
  sourceLeafId: string,
  subject: DragSubject | undefined,
  parts: TilingDragPartGeometry,
): DragHitSession | null {
  // `groupOnDrop` is ignored while grouping is off, as the resolved capability has it: a swap stays as it is.
  const groupsOnDrop: boolean = !inputs.grouping || inputs.groupOnDrop !== false;
  // Freeze lift-time normalized tile minimums and maximum caps so mid-drag updates keep the drag and its hold intact.
  const frozenTiles: FrozenTileSizingMap | undefined = tileSizingEntryForLayout(inputs.layout, inputs.tiles).map;
  const drag: TilingDrag<TilingDragTree, string> | null = createLayoutTilingDrag({
    layout: inputs.layout,
    sourceLeafId,
    subject,
    container: { width: inputs.width, height: inputs.height },
    config: inputs.config,
    ...(frozenTiles != null ? { tiles: frozenTiles } : {}),
    still: tilingStillTiles(inputs.layout, inputs.gated),
    parts: tilingDragParts(parts, {
      groupOnDrop: groupsOnDrop,
      // A tab torn off its group may still go back along its own strip; a whole group has no own strip to go back to.
      ownGroupId: subject === "group" ? null : (findGroupContainingLeaf(inputs.layout, sourceLeafId)?.id ?? null),
    }),
    groupOnDrop: groupsOnDrop,
    foldOrder: inputs.foldOrder,
    ...(inputs.railOffset != null ? { railOffset: inputs.railOffset } : {}),
  });
  if (drag == null) {
    return null;
  }
  const hit: TilingHit<TilingDragTree, string> = drag.hit(inputs.basis, {
    ...dragHitOptions(inputs.geometry),
    ...(inputs.start != null ? { start: inputs.start } : {}),
  });
  return {
    layout: inputs.layout,
    config: inputs.config,
    tiles: frozenTiles,
    sourceLeafId,
    subject,
    basis: inputs.basis,
    foldOrder: inputs.foldOrder,
    railOffset: inputs.railOffset,
    carried: inputs.carried ?? null,
    preview: inputs.preview ?? "snap",
    width: inputs.width,
    height: inputs.height,
    parts,
    drag,
    hit,
    intent: createDragIntent<TilingHitTarget<string>>({ ...hit.intent }),
    atHome: false,
    folded: null,
    frame: null,
    opens: inputs.opens ?? 0,
    arrival: inputs.arrival ?? { order: drag.lift.order, open: new Set<string>(drag.lift.layout.keys()) },
    released: false,
    refusedFit: null,
    settle: inputs.settle ?? null,
  };
}

/**
 * The drag's hit session for a sample or a render (`known`, the one in use, or null).
 * - A new drag (another source leaf or subject, or none yet) builds one: its parts are measured now (`measure`), once.
 * - The same drag keeps it, whatever else changes: a new `layout` or `config` object with the same tree or values, a
 *   preview switched between snap and indicator (the basis is fixed at the lift), a re-render.
 * - The tree or the stage itself changed under the drag (another tree, a new viewport size, a config with other
 *   values): the hit is rebuilt on them, on the same basis, from the lift's part measures (no DOM is read),
 *   since the drag's places are the new tree's. Its hold starts afresh.
 * @internal
 */
export function nextDragHitSession(
  known: DragHitSession | null,
  inputs: DragHitInputs,
  sourceLeafId: string,
  given: DragSubject | undefined,
  measure: () => TilingDragPartGeometry,
): DragHitSession | null {
  // One key for "the pane": the machine leaves it out, the render names it.
  const subject: DragSubject | undefined = given === "group" ? "group" : undefined;
  if (known == null || known.sourceLeafId !== sourceLeafId || known.subject !== subject) {
    // A new lift. A pickup starts at home (the lift is on screen); a pane carried in arrives in mid-drag and starts
    // from nothing held.
    return createDragHitSession(inputs.carried == null ? { ...inputs, start: "home" } : inputs, sourceLeafId, subject, measure());
  }
  const sameConfig: boolean = known.config === inputs.config || JSON.stringify(known.config) === JSON.stringify(inputs.config);
  // The same tree handed back as a new object is the same layout: the drag keeps its hit, and its hold.
  if (known.width === inputs.width && known.height === inputs.height && sameConfig && sameLayoutTree(known.layout, inputs.layout)) {
    return known;
  }
  // The order the drag was laid out with is kept, a spine's open included; so are the opens and the lift before them.
  return createDragHitSession(
    {
      ...inputs,
      basis: known.basis,
      preview: known.preview,
      foldOrder: known.foldOrder,
      railOffset: known.railOffset,
      carried: known.carried,
      opens: known.opens,
      ...(known.opens > 0 ? { arrival: known.arrival } : {}),
    },
    sourceLeafId,
    subject,
    known.parts,
  );
}
