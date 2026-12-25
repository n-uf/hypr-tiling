import * as React from "react";
import {
  createTilingController,
  type TilingController,
  type TilingControllerHost,
  type TilingControllerState,
} from "../../../../engine/controller";
import type { DragMachineState } from "../../../../engine/drag-machine";
import type { TilingDropIntentState as TilingDropState } from "../../../../engine/drop-intent-resolver";
import type { TilingRect } from "../../../../engine/leaf-geometry";
import type { TilingDragPreview } from "../../../types";
import { measureViewportClientFrame, type ViewportClientFrame } from "../../../viewport-frame";
import { type LatestRef, useLatestRef } from "../../../use-latest-ref";
import type { RendererBase } from "../base/use-renderer-base";

/** The interaction controller, the drag state read off it, and the snap preview's seat. */
export interface InteractionMachine {
  readonly controllerHostRef: React.RefObject<TilingControllerHost | null>;
  readonly controller: TilingController;
  readonly controllerState: TilingControllerState;
  readonly dragState: DragMachineState;
  readonly dispatchDrag: (
      event: Parameters<TilingController["dispatch"]>[0],
      
    ) => void;
  readonly dragStateRef: React.RefObject<DragMachineState>;
  readonly dragPreviewRef: LatestRef<TilingDragPreview>;
  readonly snappedRef: React.RefObject<{ readonly target: TilingDropState; readonly slot: TilingRect } | null>;
  readonly viewportClientFrame: () => ViewportClientFrame;
  readonly snappedTarget: TilingDropState | null;
  readonly setSnappedTarget: React.Dispatch<React.SetStateAction<TilingDropState | null>>;
}

export function useInteractionController(stage: RendererBase): InteractionMachine {
  const {
    props: { dragPreview },
    elements: { viewportRef },
  } = stage;
  // SINGLE drag-lifecycle owner (Pointer Events + explicit FSM). Replaces the
  // scattered HTML5-DnD state slots (`dragSourceLeafId` / `dropState` /
  // `dragHoverLeafId` / `dragVisualState` useStates + `didDropSucceedRef` /
  // `stableDropStateRef`). Every terminal pointer event routes
  // `dragging → settling → idle`, so a teardown edge can never be missed.
  // The framework-free interaction controller (`engine/controller.ts`) owns the
  // drag FSM store + the seat/latch input driver. The renderer CONSUMES it: the
  // FSM is read via `useSyncExternalStore`, DOM events are forwarded into
  // `controller.input.*` / `controller.dispatch`. The controller is created
  // ONCE (its in-flight seat/latch must survive the pointer effect's per-drag
  // re-subscribes); its host seam (DOM target resolution, pointer capture, live
  // slot-commitment) is populated below once `resolvePointerTarget` exists, and
  // the driver reads it LAZILY through `controllerHostRef` so creation order is
  // decoupled from the host wiring (the host object is built and published
  // there; the driver calls these only during a drag, long after).
  const controllerHostRef = React.useRef<TilingControllerHost | null>(null);
  const [controller] = React.useState<TilingController>(
    // eslint-disable-next-line react-hooks/refs -- the initializer only builds the host closures; they read the ref during a drag, never in render
    (): TilingController =>
      createTilingController({
        host: {
          resolveTarget: (
            clientX: number,
            clientY: number,
            sourceLeafId: string,
            previousTarget: TilingDropState | null,
          ): TilingDropState | null =>
            controllerHostRef.current?.resolveTarget(
              clientX,
              clientY,
              sourceLeafId,
              previousTarget,
            ) ?? null,
          heldHome: (): boolean => controllerHostRef.current?.heldHome?.() ?? false,
          capturePointer: (pointerId: number): void => {
            controllerHostRef.current?.capturePointer(pointerId);
          },
        },
      }),
  );
  const controllerState: TilingControllerState = React.useSyncExternalStore(
    // eslint-disable-next-line @typescript-eslint/unbound-method -- the controller's methods are closures and never read `this`
    controller.subscribe,
    // eslint-disable-next-line @typescript-eslint/unbound-method -- as above
    controller.getState,
    // eslint-disable-next-line @typescript-eslint/unbound-method -- as above
    controller.getState,
  );
  const dragState: DragMachineState = controllerState.drag;
  const dispatchDrag: (
    event: Parameters<TilingController["dispatch"]>[0],
    // eslint-disable-next-line @typescript-eslint/unbound-method -- the controller's methods are closures and never read `this`
  ) => void = controller.dispatch;
  // Latest FSM state mirrored to a ref so the window-level pointer listeners read
  // the current phase synchronously without re-subscribing on every move.
  const dragStateRef = React.useRef<DragMachineState>(dragState);
  // The drop preview, read by the pointer listeners between renders.
  const dragPreviewRef = useLatestRef<TilingDragPreview>(dragPreview);
  // Snap preview: the drop the lifted pane is snapped into and its landing slot
  // (viewport px), or `null` while the pane follows the pointer. A ref for the
  // pointer listeners (the inset it takes to settle in, the target the resolver
  // keeps while the pointer stays in the slot) and state for the render (the
  // pane sits in the tree at that slot; the others make room).
  const snappedRef = React.useRef<{
    readonly target: TilingDropState;
    readonly slot: TilingRect;
  } | null>(null);
  // Read live, never cached across a drag: a page scroll moves the origin and
  // a scaled ancestor makes a client px differ from a layout px.
  const viewportClientFrame = (): ViewportClientFrame =>
    measureViewportClientFrame(viewportRef.current);
  const [snappedTarget, setSnappedTarget] =
    React.useState<TilingDropState | null>(null);
  return {
    controllerHostRef, controller, controllerState, dragState, dispatchDrag, dragStateRef, dragPreviewRef,
    snappedRef, viewportClientFrame, snappedTarget, setSnappedTarget,
  };
}
