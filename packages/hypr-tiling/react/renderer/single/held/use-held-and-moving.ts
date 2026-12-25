import type { DrawnLayout } from "../drawn/use-drawn-layout";
import { useArrivalReports } from "./use-arrival-reports";
import { type DragCursor, useDragCursor } from "./use-drag-cursor";
import { type DragTelemetry, useDragTelemetry } from "./use-drag-telemetry";
import { type HeldLookLayer, useHeldLook } from "./use-held-look";
import { type HeldPane, useHeldPane } from "./use-held-pane";
import { useLeafMotionSync } from "./use-leaf-motion-sync";
import { useViewportMeasure, type ViewportMeasure } from "./use-viewport-measure";

/** The held pane, the panes' motion, and what the host is told of what is drawn. */
export interface HeldAndMoving extends DrawnLayout {
  readonly held: HeldPane;
  readonly layer: HeldLookLayer;
  readonly cursor: DragCursor;
  readonly telemetry: DragTelemetry;
  readonly refs: ViewportMeasure;
}

export function useHeldAndMoving(stage: DrawnLayout): HeldAndMoving {
  const held: HeldPane = useHeldPane(stage);
  const layer: HeldLookLayer = useHeldLook({ ...stage, held });
  const cursor: DragCursor = useDragCursor(stage);
  useLeafMotionSync({ ...stage, held, layer });
  const telemetry: DragTelemetry = useDragTelemetry(stage);
  useArrivalReports(stage);
  const refs: ViewportMeasure = useViewportMeasure(stage);
  return { ...stage, held, layer, cursor, telemetry, refs };
}
