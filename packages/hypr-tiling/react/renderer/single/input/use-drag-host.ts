import * as React from "react";
import type { TilingControllerHost } from "../../../../engine/controller";
import type { DragMachinePoint, DragMachineState } from "../../../../engine/drag-machine";
import type { TilingDropIntentState as TilingDropState } from "../../../../engine/drop-intent-resolver";
import type { DragInputDriver } from "../../../../engine/input-driver";
import type { TilingPaneFootprint } from "../../../types";
import { clientToViewportPoint } from "../../../viewport-frame";
import { readDragHit } from "../../drag-hit-read";
import { currentGeometryConfig } from "../../drag-hit-session";
import type { DragHitHold } from "../../drag-hit-hold";
import type { DragHitSession } from "../../drag-hit-types";
import { markDragSpine } from "../../drag-spine-rail";
import type { RendererCommands } from "../commands/use-renderer-commands";
import type { SpineDwell } from "./use-spine-dwell";

/** The controller's host seam, and the drag input driver. */
export interface DragHost {
  readonly inputDriver: DragInputDriver;
  readonly activeDragPointerId: number | null;
}

export function useDragHost(stage: RendererCommands & {
  readonly spine: SpineDwell;
}): DragHost {
  const {
    requests: { frameLoop },
    gates: { interactionCapabilities },
    switches: { isRearrangeEnabled },
    elements: { viewportRef },
    machine: { controllerHostRef, controller, dragState, viewportClientFrame },
    gesture: { capturedPointerIdRef, pointerCapturePort },
    hit: { dragHitRef, ensureDragHit },
    spine: { stopSpineDwell, feedSpineDwell },
  } = stage;
  // Populate the interaction controller's host seam. Published by every
  // commit (reads through live refs / the stable pointer-capture port) so the
  // once-created driver always resolves through the committed inputs without
  // re-creating the driver. The driver only INVOKES these during an active drag.
  const controllerHost: TilingControllerHost = {
    resolveTarget: (
      clientX: number,
      clientY: number,
      sourceLeafId: string,
    ): TilingDropState | null => {
      // A drag that is live keeps its targets, folded or not: the hit reads
      // the layout as drawn, rails included.
      if (!isRearrangeEnabled) {
        // No hit is read, so a refusal kept from an earlier sample no longer applies: the release must not report it.
        if (dragHitRef.current != null) {
          dragHitRef.current.session.refusedFit = null;
        }
        markDragSpine(viewportRef.current, null);
        stopSpineDwell();
        return null;
      }
      const live: DragMachineState = controller.getState().drag;
      const session: DragHitSession | null = ensureDragHit(
        sourceLeafId,
        live.phase === "armed" || live.phase === "dragging" ? live.subject : undefined,
        live.phase === "armed" || live.phase === "dragging" ? live.anchorFootprint : null,
      );
      if (session == null) {
        if (dragHitRef.current != null) {
          dragHitRef.current.session.refusedFit = null;
        }
        markDragSpine(viewportRef.current, null);
        stopSpineDwell();
        return null;
      }
      const point: DragMachinePoint = clientToViewportPoint(viewportClientFrame(), { x: clientX, y: clientY });
      const resolved: TilingDropState | null = readDragHit(
        session,
        point,
        currentGeometryConfig(interactionCapabilities.dropHitZoneGeometry).devicePixelRatio,
        frameLoop.now(),
      );
      markDragSpine(viewportRef.current, session.folded);
      feedSpineDwell(session, point);
      return resolved;
    },
    heldHome: (): boolean => {
      // Only the running lift's own session: where the sample resolved no
      // target (or built no session), the mirror still holds an earlier lift's.
      const live: DragMachineState = controller.getState().drag;
      const anchor: TilingPaneFootprint | null =
        live.phase === "armed" || live.phase === "dragging" ? live.anchorFootprint : null;
      const hold: DragHitHold | null = dragHitRef.current;
      return anchor != null && hold != null && hold.lift.anchor === anchor ? hold.session.atHome : false;
    },
    capturePointer: (pointerId: number): void => {
      // Mirror the captured-id bookkeeping only when the (best-effort) root
      // capture actually ran — the port swallows a thrown/absent capture.
      if (pointerCapturePort.capture(pointerId)) {
        capturedPointerIdRef.current = pointerId;
      }
    },
  };
  // Published by each commit (as `useLatestRef` does; the controller, created
  // above, reads the ref).
  React.useInsertionEffect((): void => {
    controllerHostRef.current = controllerHost;
  });
  // The framework-free FSM input driver (owns the seat/latch cluster + the
  // lifted `processPointerSample` + release-latch pipeline), obtained from the
  // controller.
  const inputDriver: DragInputDriver = controller.input;

  // The drag input layer. Active for the WHOLE armed/dragging lifetime. The
  // captured pointer (on the STABLE root, not a candidate-tree tile that
  // re-derives) guarantees every `pointermove`/`pointerup`/`pointercancel`
  // reaches here — the structural elimination of the missed-teardown edge. The
  // FSM owns commit-vs-cancel; this effect only translates DOM events to FSM
  // events. Declared BEFORE the settle effect so its listener cleanup runs
  // before the settle effect releases capture.
  // The owning pointer id across the armed/dragging union, narrowed to a stable
  // primitive so the input-layer effect can key on it (the `idle`/`settling`
  // variants carry no `pointerId`).
  const activeDragPointerId: number | null =
    dragState.phase === "armed" || dragState.phase === "dragging"
      ? dragState.pointerId
      : null;
  return { inputDriver, activeDragPointerId };
}
