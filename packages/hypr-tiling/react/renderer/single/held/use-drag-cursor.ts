import * as React from "react";
import { type DragCursorPresentation, resolveDragCursorPresentation } from "../../../../engine/drag-cursor";
import { activeDragSourceLeafId, activeResolvedTarget, type DragMachinePoint } from "../../../../engine/drag-machine";
import { usePrefersReducedMotion } from "../../motion-settings";
import { type LatestRef, useLatestRef } from "../../../use-latest-ref";
import type { DrawnLayout } from "../drawn/use-drawn-layout";

/** The drag cursor, and the reduced-motion preference. */
export interface DragCursor {
  readonly dragPointer: DragMachinePoint | null;
  readonly dragCursorEnabled: boolean;
  readonly prefersReducedMotion: boolean;
  readonly prefersReducedMotionRef: LatestRef<boolean>;
  readonly dragCursorPresentation: DragCursorPresentation;
  readonly isCustomCursorActive: boolean;
}

export function useDragCursor(stage: DrawnLayout): DragCursor {
  const {
    gates: { interactionCapabilities },
    switches: { liveDragModeEnabled },
    machine: { dragState },
  } = stage;
  // The pointer while a live drag holds a pane (window-client px).
  const dragPointer: DragMachinePoint | null =
    dragState.phase === "dragging"
      ? {
          x: dragState.heldFootprint.left + dragState.pointerAnchorOffset.x,
          y: dragState.heldFootprint.top + dragState.pointerAnchorOffset.y,
        }
      : null;
  // Custom drag cursor (tier "c"): a transform-pinned element that REPLACES the
  // OS cursor during a live drag. Gated on the public-API capability flag + live mode;
  // the presentation is derived from the SAME FSM-resolved target the drop
  // preview reads (no second resolution path), so the cursor's
  // arrow/validity always agrees with the drop the release would commit.
  const dragCursorEnabled: boolean =
    liveDragModeEnabled && interactionCapabilities.customCursor;
  const prefersReducedMotion: boolean = usePrefersReducedMotion();
  const prefersReducedMotionRef = useLatestRef<boolean>(prefersReducedMotion);
  const dragCursorPresentation: DragCursorPresentation = React.useMemo(
    (): DragCursorPresentation =>
      resolveDragCursorPresentation(
        activeResolvedTarget(dragState),
        activeDragSourceLeafId(dragState) ?? "",
      ),
    [dragState],
  );
  const isCustomCursorActive: boolean =
    dragCursorEnabled && dragPointer != null;
  return {
    dragPointer, dragCursorEnabled, prefersReducedMotion, prefersReducedMotionRef, dragCursorPresentation,
    isCustomCursorActive,
  };
}
