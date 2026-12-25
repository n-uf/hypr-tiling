import * as React from "react";
import type { DragMachinePoint } from "../../../../engine/drag-machine";
import { prefersReducedMotion as readPrefersReducedMotion } from "@n-uf/motion/browser";
import { createHeldLookMotion, type HeldLookMotion } from "../../../../engine/held-look";
import { leafMotionFrameLoop } from "../../../leaf-motion-dom";
import { measureViewportClientFrame, placeFixedLayer } from "../../../viewport-frame";
import type { DrawnLayout } from "../drawn/use-drawn-layout";
import type { HeldPane } from "./use-held-pane";

/** The settle of the held look, and the layer the lifted pane is drawn in. */
export interface HeldLookLayer {
  readonly liftedLayerRef: React.RefObject<HTMLDivElement | null>;
  readonly placeLiftedLayer: () => void;
  readonly isLeafMotionOverflowWindow: boolean;
}

export function useHeldLook(stage: DrawnLayout & {
  readonly held: HeldPane;
}): HeldLookLayer {
  const {
    gates: { leafMotionOmega },
    switches: { liveDragModeEnabled },
    elements: { viewportRef },
    machine: { dragState, snappedRef, setSnappedTarget },
    gesture: { raisedTileIdRef, setRaisedTileId, lastDragClientPointRef },
    motion: { leafMotionRef, leafMotionSnapRef },
    hit: { isLiveDragging, dragSourceTileId },
    live: { isPaneHeld },
    lift: { liftGeometry, liftGeometryRef },
    held: { heldLookMotionRef, heldLookHandoverRef, placeHeldPane },
  } = stage;
  // The look's amount: one settle on the leaf motion's frame loop, at its
  // tempo (snapping when the leaves snap); every step re-places the held pane.
  React.useLayoutEffect((): (() => void) => {
    const readReducedMotion: () => boolean = readPrefersReducedMotion();
    const look: HeldLookMotion = createHeldLookMotion({
      loop: leafMotionFrameLoop(),
      omega: leafMotionOmega,
      reducedMotion: (): boolean => leafMotionSnapRef.current || readReducedMotion(),
      onChange: (): void => {
        const pointer: DragMachinePoint | null = lastDragClientPointRef.current;
        if (pointer != null) {
          placeHeldPane(pointer, true, true);
        }
      },
    });
    heldLookMotionRef.current = look;
    return (): void => {
      look.dispose();
      if (heldLookMotionRef.current === look) {
        heldLookMotionRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  React.useLayoutEffect((): void => {
    heldLookMotionRef.current?.configure({ omega: leafMotionOmega });
  }, [leafMotionOmega, heldLookMotionRef]);
  // Every time the pane is lifted into the wrapper (the lift, or leaving a
  // snap slot) it starts in full and glides into its look, then keeps it.
  // Out of the wrapper (it landed, or sits in a snap slot) the leaf motion's
  // handover takes it back to full size.
  const heldLookLiftRef = React.useRef<typeof liftGeometry>(null);
  const heldLookWasHeldRef = React.useRef<boolean>(false);
  React.useLayoutEffect((): void => {
    const look: HeldLookMotion | null = heldLookMotionRef.current;
    if (look == null) {
      return;
    }
    const held: boolean = liftGeometry != null && isPaneHeld;
    const relift: boolean =
      held && (heldLookLiftRef.current !== liftGeometry || !heldLookWasHeldRef.current);
    heldLookLiftRef.current = liftGeometry;
    heldLookWasHeldRef.current = held;
    if (!held) {
      if (liftGeometry == null) {
        look.jumpTo(false);
      }
      return;
    }
    if (relift) {
      look.jumpTo(false);
      heldLookHandoverRef.current.tileId = null;
      // A pane coming back out of a snap slot may still be settling from
      // its handover: the wrapper draws its look from here.
      if (liftGeometry != null) {
        leafMotionRef.current?.endHandover(liftGeometry.tileId);
      }
    }
    look.to(true);
  }, [isPaneHeld, liftGeometry, heldLookHandoverRef, heldLookMotionRef, leafMotionRef]);
  // The lifted wrapper is `position: fixed`, laid out at the pane's place at
  // the lift; the pane in it is drawn inside the viewport (`heldRectAt`), so
  // nothing past the viewport's edge needs it unclipped. Its left / top are
  // written here (not by React): its containing block is measured, and a
  // scroll moves the viewport under it.
  const liftedLayerRef = React.useRef<HTMLDivElement | null>(null);
  const placeLiftedLayer = React.useCallback((): void => {
    const layer: HTMLDivElement | null = liftedLayerRef.current;
    const lift = liftGeometryRef.current;
    if (layer == null || lift == null) {
      return;
    }
    placeFixedLayer(
      layer,
      measureViewportClientFrame(viewportRef.current),
      lift.layoutRect,
    );
  }, [liftGeometryRef, viewportRef]);
  // Raise the dragged pane from the lift; it stays raised until its drop
  // settle ends (cleared by the leaf motion once the pane rests).
  React.useLayoutEffect((): void => {
    if (isLiveDragging && dragSourceTileId != null && raisedTileIdRef.current !== dragSourceTileId) {
      setRaisedTileId(dragSourceTileId);
    }
  }, [isLiveDragging, dragSourceTileId, raisedTileIdRef, setRaisedTileId]);
  // A drag that ends (any outcome) leaves no snap behind.
  React.useEffect((): void => {
    if (!isLiveDragging && snappedRef.current != null) {
      snappedRef.current = null;
      setSnappedTarget(null);
    }
  }, [isLiveDragging, setSnappedTarget, snappedRef]);
  // During a live drag the structural layout containers go `overflow-visible`
  // so reflowing leaves are not clipped by their own slot or an ancestor split.
  // Outside a drag, a glide opens them without a render: the leaf motion sets
  // `LEAF_MOTION_ACTIVE_ATTR` on the viewport and the chrome stylesheet lets
  // `.hpt-motion-overflow` out. Only flips the structural divs — the article
  // keeps its own `overflow-hidden`, so pane content never spills.
  const isLeafMotionOverflowWindow: boolean =
    liveDragModeEnabled && dragState.phase === "dragging";
  return { liftedLayerRef, placeLiftedLayer, isLeafMotionOverflowWindow };
}
