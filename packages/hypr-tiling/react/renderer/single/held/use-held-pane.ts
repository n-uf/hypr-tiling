import * as React from "react";
import { clampHeldRectToStage } from "../../../../engine/drag-landing";
import type { DragMachinePoint } from "../../../../engine/drag-machine";
import type { LeafMotion } from "../../../../engine/leaf-motion";
import {
  fullHeldLookFrame,
  type HeldLookFrame,
  heldLookFrame,
  type HeldLookGeometry,
  type HeldLookMotion,
  type ResolvedHeldLook,
  resolveHeldLook,
} from "../../../../engine/held-look";
import type { TilingRect } from "../../../../engine/leaf-geometry";
import type { TilingTile } from "../../../types";
import { clientToViewportPoint, measureViewportClientFrame } from "../../../viewport-frame";
import { useLatestRef } from "../../../use-latest-ref";
import { heldLookGeometryOf, type HeldLookLayerWrite, writeHeldLookLayer } from "../../held-look-layer";
import { resolveTile } from "../../tile-lookup";
import type { DrawnLayout } from "../drawn/use-drawn-layout";

/** The held pane's look and where the pointer holds it. */
export interface HeldPane {
  readonly resolvedHeldLook: ResolvedHeldLook | null;
  readonly heldLookMotionRef: React.RefObject<HeldLookMotion | null>;
  readonly heldLookLayerRef: React.RefObject<HTMLDivElement | null>;
  readonly heldLookHandoverRef: React.RefObject<{ tileId: string | null; readonly rect: { x: number; y: number; width: number; height: number }; scale: number; opacity: number }>;
  readonly placeHeldPane: (client: DragMachinePoint, flush: boolean, samePointer?: boolean) => void;
}

export function useHeldPane(stage: DrawnLayout): HeldPane {
  const {
    props: { tiles, dragPreview, heldLook },
    elements: { viewportRef },
    resize: { viewportSizeRef },
    machine: { dragPreviewRef },
    motion: { leafMotionRef },
    hit: { dragSourceTileId, dragHitRef, liveDragHit },
    lift: { liftGeometry, liftGeometryRef, isPaneHeldRef },
  } = stage;
  // ── The held pane's look ──────────────────────────────────────────────────
  // From the lift the held pane glides into its look (`heldLook`, the tile's
  // own choice first) and keeps it for the whole drag, wherever the pointer
  // goes, so it never hides what it is over. It comes back to full size only
  // as it lands (the leaf motion's handover: into its slot on a drop, home on
  // a cancel), or while the snap preview has it sitting in a slot. The look is
  // one amount (0 full, 1 the look) on the leaf motion's settle; every look
  // keeps the grab point on the pointer. Drawing only: the targets and the
  // drop never read it.
  const dragSourceTile: TilingTile | undefined =
    dragSourceTileId == null ? undefined : resolveTile(tiles, dragSourceTileId);
  const resolvedHeldLook: ResolvedHeldLook | null =
    liftGeometry == null
      ? null
      : resolveHeldLook({
          renderer: heldLook,
          tile: dragSourceTile?.heldLook,
          hasTitleBar: liftGeometry.titleBottom != null,
          // The drag's own preview (fixed at the lift): no fade under snap.
          preview: liveDragHit?.preview ?? dragPreview,
        });
  const resolvedHeldLookRef = useLatestRef<ResolvedHeldLook | null>(resolvedHeldLook);
  const heldLookMotionRef = React.useRef<HeldLookMotion | null>(null);
  // The inner layer of the lifted wrapper the thumbnail scale and the fade are
  // written on (the wrapper's own box is measured to place it, so it carries
  // no transform), and what was last written there.
  const heldLookLayerRef = React.useRef<HTMLDivElement | null>(null);
  const heldLookLayerWriteRef = React.useRef<HeldLookLayerWrite>({
    layer: null,
    transform: "",
    origin: "",
    opacity: "",
  });
  // How the pane leaves the lifted wrapper (a drop, a cancel, a snap into a
  // slot), as last placed: drawn at `rect` (viewport px, before the scale)
  // with the look's scale (about the rect's top-left) and opacity. Its landing
  // starts there and settles back to full size and solid (`LeafMotion.handover`).
  const heldLookHandoverRef = React.useRef<{
    tileId: string | null;
    readonly rect: { x: number; y: number; width: number; height: number };
    scale: number;
    opacity: number;
  }>({ tileId: null, rect: { x: 0, y: 0, width: 0, height: 0 }, scale: 1, opacity: 1 });
  // The pointer as the held pane was last placed (client px) and where that
  // is in the viewport: a step of the look with the pointer where it was
  // re-places the pane without measuring the viewport again.
  const heldPointerRef = React.useRef<{
    clientX: number;
    clientY: number;
    x: number;
    y: number;
  } | null>(null);
  /** What the held look draws now, or `null` with nothing lifted. */
  const currentHeldLookFrame = React.useCallback((): HeldLookFrame | null => {
    const lift = liftGeometryRef.current;
    if (lift == null) {
      return null;
    }
    const geometry: HeldLookGeometry = heldLookGeometryOf(lift);
    const look: ResolvedHeldLook | null = resolvedHeldLookRef.current;
    return look == null
      ? fullHeldLookFrame(geometry)
      : heldLookFrame(look, heldLookMotionRef.current?.amount ?? 0, geometry);
  }, [liftGeometryRef, resolvedHeldLookRef]);
  /**
   * Where the lifted pane is drawn (viewport layout px), from a client point,
   * through the viewport's frame as it is now (scrolled, scaled): where the
   * pointer holds it, in its held look `look`, kept inside the stage
   * (`clampHeldRectToStage`). What is kept inside is what is SEEN (a
   * thumbnail's scaled box), and the frame moves with it. `frame` is the
   * frame's rect before any scale, `origin` the grab point the scale is about.
   * The pointer itself, and the drop it resolves, are not clamped.
   * `samePointer`: the pointer has not moved since the last placement (a step
   * of the look), so its viewport point is reused.
   */
  const heldRectAt = React.useCallback(
    (
      client: DragMachinePoint,
      look: HeldLookFrame,
      samePointer: boolean = false,
    ): { readonly frame: TilingRect; readonly origin: DragMachinePoint } | null => {
      const lift = liftGeometryRef.current;
      if (lift == null) {
        return null;
      }
      const last = heldPointerRef.current;
      let pointX: number;
      let pointY: number;
      if (samePointer && last != null && last.clientX === client.x && last.clientY === client.y) {
        pointX = last.x;
        pointY = last.y;
      } else {
        const point: DragMachinePoint = clientToViewportPoint(
          measureViewportClientFrame(viewportRef.current),
          client,
        );
        pointX = point.x;
        pointY = point.y;
        heldPointerRef.current = { clientX: client.x, clientY: client.y, x: pointX, y: pointY };
      }
      const seen: TilingRect = {
        x: pointX - lift.grab.x * look.scale,
        y: pointY - look.anchorY * look.scale,
        width: lift.layoutRect.width * look.scale,
        height: look.height * look.scale,
      };
      const kept: TilingRect = clampHeldRectToStage(seen, viewportSizeRef.current);
      const dx: number = kept.x - seen.x;
      const dy: number = kept.y - seen.y;
      return {
        frame: {
          x: pointX - lift.grab.x + dx,
          y: pointY - look.anchorY + dy,
          width: lift.layoutRect.width,
          height: look.height,
        },
        origin: { x: pointX + dx, y: pointY + dy },
      };
    },
    [liftGeometryRef, viewportSizeRef, viewportRef],
  );
  /**
   * Put the lifted pane where the pointer is: held 1:1 (indicator) or settling
   * toward it (snap, not snapped), in its held look. Called from the raw
   * pointer listener, so the pane follows within the same task as the event,
   * from the layout sync, and on every step of the look (`samePointer`).
   */
  const placeHeldPane = React.useCallback(
    (client: DragMachinePoint, flush: boolean, samePointer: boolean = false): void => {
      const lift = liftGeometryRef.current;
      const motion: LeafMotion | null = leafMotionRef.current;
      if (lift == null || motion == null || !isPaneHeldRef.current) {
        return;
      }
      // The look, once per placement.
      const look: HeldLookFrame | null = currentHeldLookFrame();
      const held = look == null ? null : heldRectAt(client, look, samePointer);
      if (look == null || held == null) {
        return;
      }
      const frameRect: TilingRect = held.frame;
      const origin: DragMachinePoint = held.origin;
      // The motion moves the (active) pane: held where the frame is, offset
      // by its place in the frame (a group's pane sits beside its strip), at
      // the height its look leaves it (a fold to the title bar).
      const rect: TilingRect = {
        x: frameRect.x + (lift.leafRect.x - lift.layoutRect.x),
        y: frameRect.y + (lift.leafRect.y - lift.layoutRect.y),
        width: lift.leafRect.width,
        height: look.leafHeight,
      };
      if ((dragHitRef.current?.session.preview ?? dragPreviewRef.current) === "snap") {
        motion.target(lift.tileId, rect, lift.leafRect);
      } else {
        motion.hold(lift.tileId, rect, lift.leafRect);
      }
      // The thumbnail scales about the grab point and the fade sits on the
      // whole lifted pane (a group's strip included).
      writeHeldLookLayer(
        heldLookLayerRef.current,
        look,
        origin.x - lift.layoutRect.x,
        origin.y - lift.layoutRect.y,
        heldLookLayerWriteRef.current,
      );
      // How it would leave the wrapper now: the pane's rect at its full scale,
      // placed so that, scaled about its top-left, it is the box seen.
      const handover = heldLookHandoverRef.current;
      handover.tileId = lift.tileId;
      handover.rect.x = origin.x + (rect.x - origin.x) * look.scale;
      handover.rect.y = origin.y + (rect.y - origin.y) * look.scale;
      handover.rect.width = rect.width;
      handover.rect.height = rect.height;
      handover.scale = look.scale;
      handover.opacity = look.opacity;
      if (flush) {
        motion.flush();
      }
    },
    [currentHeldLookFrame, dragHitRef, dragPreviewRef, heldRectAt, isPaneHeldRef, liftGeometryRef, leafMotionRef],
  );
  return { resolvedHeldLook, heldLookMotionRef, heldLookLayerRef, heldLookHandoverRef, placeHeldPane };
}
