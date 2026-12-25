import type { DragMachinePoint, DragMachineState } from "../../../../engine/drag-machine";
import type { TilingDropIntentState as TilingDropState } from "../../../../engine/drop-intent-resolver";
import type { TilingRect } from "../../../../engine/leaf-geometry";
import { clientToViewportPoint } from "../../../viewport-frame";
import { DRAG_SNAP_INSET_PX, dropTargetKey, isInsideRect } from "../../drag-pointer";
import type { DragHit } from "../drawn/use-drag-hit";
import type { InteractionMachine } from "../interaction/use-interaction-controller";

/** What {@link seatSnapPreview} reads and changes of the drag. */
type SnapPreviewInputs = Pick<
    InteractionMachine,
    | "controller" | "dragPreviewRef" | "snappedRef" | "viewportClientFrame" | "setSnappedTarget"
  > &
  Pick<DragHit, "dragHitRef">;

/**
 * Snap preview's seat, after each processed sample: a look of the dragged pane only. The others make room for the held
 * place from the first frame it is held (the render draws `after(held)`); the pane itself settles into its landing once
 * the pointer is well inside it (min(24 px, a quarter of its smaller side)) and stays settled while the pointer is in it
 * and the place is the same. It gates nothing: a release commits the held place.
 */
export function seatSnapPreview(
  { controller, dragPreviewRef, snappedRef, viewportClientFrame, setSnappedTarget, dragHitRef }: SnapPreviewInputs,
  client: DragMachinePoint,
): void {
  const current = snappedRef.current;
  const live: DragMachineState = controller.getState().drag;
  // The drag's preview is the one it was lifted with (the session's), not one switched mid-drag.
  if ((dragHitRef.current?.session.preview ?? dragPreviewRef.current) !== "snap" || live.phase !== "dragging" || live.atHome) {
    if (current != null) {
      snappedRef.current = null;
      setSnappedTarget(null);
    }
    return;
  }
  const { x, y }: DragMachinePoint = clientToViewportPoint(
    viewportClientFrame(),
    client,
  );
  const target: TilingDropState | null = live.resolvedTarget;
  const place = target?.place;
  const slot: TilingRect | null =
    place != null && place.kind !== "home"
      ? (dragHitRef.current?.session.drag.after(place).landing ?? null)
      : null;
  let next: { readonly target: TilingDropState; readonly slot: TilingRect } | null = null;
  if (target != null && slot != null) {
    const same: boolean = current != null && dropTargetKey(current.target) === dropTargetKey(target);
    const inset: number = same ? 0 : Math.min(DRAG_SNAP_INSET_PX, Math.min(slot.width, slot.height) / 4);
    if (isInsideRect(slot, x, y, inset)) {
      next = same && current != null ? current : { target, slot };
    }
  }
  if (next !== current) {
    snappedRef.current = next;
    setSnappedTarget(next?.target ?? null);
  }
}
