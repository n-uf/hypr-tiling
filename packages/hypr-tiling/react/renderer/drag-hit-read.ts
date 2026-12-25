/** Reading a pointer sample through a drag's hit session, and the debug overlay's zones. */
import type { TilingHitRead, TilingRefusal } from "@n-uf/placement/tiling";
import type { DragMachinePoint } from "../../engine/drag-machine";
import {
  DROP_EDGE_ZONES,
  resolveCenterRatios,
  resolvePaneCenterGeometry,
  type TilingDropIntentHitZoneDiagnostics,
  type TilingDropIntentState as TilingDropState,
  type TilingEdgeZone,
  type TilingZoneGeometryConfig,
} from "../../engine/drop-intent-resolver";
import {
  tilingDropStateOf,
  type TilingPaneCenterZone,
  tilingRefusedDropStateOf,
} from "../../engine/tiling-drag-tree";
import type { TilingLayoutNode } from "../types";
import type { DragHitSession, DragSettle } from "./drag-hit-types";

/**
 * Whether `point` is still in the settle's box: the box grown by the margin a held place lets go at (the hit's edge
 * measure, at most `cap` of the box's extent on each axis, as placement's hold has it). Both come from the session's hit.
 */
function settleKeeps(settle: DragSettle, point: DragMachinePoint, edge: number, cap: number): boolean {
  const { box } = settle;
  const mx: number = Math.min(edge, box.width * cap);
  const my: number = Math.min(edge, box.height * cap);
  return point.x >= box.x - mx && point.x <= box.x + box.width + mx && point.y >= box.y - my && point.y <= box.y + box.height + my;
}

/**
 * One pointer sample (viewport layout px) through the session's intent, read by its hit, as the drop state the drag
 * machine keeps. A refused place keeps its refusal on the session (`refusedFit`) only where it is for want of room.
 * `now` is the renderer's clock at the sample: the intent measures the pointer by it.
 * @internal
 */
export function readDragHit(session: DragHitSession, point: DragMachinePoint, devicePixelRatio: number, now: number): TilingDropState | null {
  // After an open nothing counts until the pointer leaves the segment it parked on: nothing held, the rebuilt
  // basis's frame drawn (the opened pane open: the base under snap, the lift under the indicator). The strip painted
  // there is still named, for the viewport's mark only.
  const settle: DragSettle | null = session.settle;
  if (settle != null) {
    if (settleKeeps(settle, point, session.hit.intent.tuning.band, session.hit.cap)) {
      session.atHome = false;
      session.refusedFit = null;
      session.folded = session.hit.foldedAt(point)?.pane ?? null;
      session.frame = session.basis === "lift" ? session.drag.lift : session.drag.base;
      return null;
    }
    session.settle = null;
  }
  const frame = session.intent.update(point, now, session.hit.targets);
  const read: TilingHitRead<string> = session.hit.read(frame, point);
  session.atHome = read.held?.kind === "home";
  session.folded = read.folded?.pane ?? null;
  session.frame = session.hit.drawn(read);
  const lift: TilingLayoutNode = session.drag.lift.tree.layout ?? session.layout;
  session.refusedFit = null;
  if (read.held != null && read.held.kind !== "home") {
    return tilingDropStateOf(lift, read.held, read.mark, devicePixelRatio);
  }
  if (read.refused != null && read.refused.kind !== "home") {
    const refusal: TilingRefusal<string> | null = session.drag.after(read.refused).refusal;
    // The one hand-over of placement's fit to hypr-tiling's own type: assigned with no cast, so a change in placement's shape fails here.
    session.refusedFit = refusal?.code === "fit" ? refusal : null;
    return tilingRefusedDropStateOf(lift, read.refused, refusal?.code ?? "refused", devicePixelRatio);
  }
  return null;
}

/**
 * The debug overlay's zones of a pane of `paneSize`: the center as the drag's hit has it (`center`, pane-local px: a
 * run neighbor's swap across the run, the sides it has no more given to it), else placement's center by the geometry
 * config; and each region's refusal by the drag's own rule.
 */
export function debugHitZoneDiagnostics(
  paneSize: { width: number; height: number },
  geometryConfig: TilingZoneGeometryConfig,
  refusals: Readonly<Record<"center" | TilingEdgeZone, string | null>> | null,
  center: TilingPaneCenterZone | null = null,
): TilingDropIntentHitZoneDiagnostics {
  const configured = resolvePaneCenterGeometry(paneSize, geometryConfig);
  const geometry =
    center == null || configured.width <= 0 || configured.height <= 0
      ? configured
      : { ...configured, centerLeftPx: center.left, centerTopPx: center.top, centerRightPx: center.right, centerBottomPx: center.bottom };
  const ratios =
    geometry === configured
      ? resolveCenterRatios(geometryConfig)
      : { x: (geometry.centerRightPx - geometry.centerLeftPx) / geometry.width, y: (geometry.centerBottomPx - geometry.centerTopPx) / geometry.height };
  return {
    geometry,
    centerRatio: ratios.x,
    centerRatioX: ratios.x,
    centerRatioY: ratios.y,
    edgeThresholdRatio: (1 - ratios.x) / 2,
    centerRectWidthPx: geometry.centerRightPx - geometry.centerLeftPx,
    centerRectHeightPx: geometry.centerBottomPx - geometry.centerTopPx,
    edgeZones: DROP_EDGE_ZONES.map((zone: TilingEdgeZone) => ({
      zone,
      isValid: refusals == null || refusals[zone] == null,
      rejectionReason: refusals?.[zone] ?? null,
    })),
  };
}
