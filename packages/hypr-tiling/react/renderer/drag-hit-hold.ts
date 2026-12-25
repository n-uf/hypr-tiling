/** A drag's hit session kept with what the lift measured. */
import type { TilingPaneFootprint } from "../types";
import type { ViewportClientFrame } from "../viewport-frame";
import type { DragHitSession } from "./drag-hit-types";
import type { TilingClientRectLike } from "./drag-pointer";

/**
 * What the handler that lifted the pane measured, once: the viewport's frame and the rect of the handle the pane was
 * picked up by (client px), or `null` with no handle. A spring-load rearm measures a new one on the new seat.
 */
export interface DragLift {
  /** The drag machine's anchor of this lift (a rearm gives a new one); `null` when built with none known. */
  readonly anchor: TilingPaneFootprint | null;
  readonly frame: ViewportClientFrame;
  readonly handle: TilingClientRectLike | null;
}

/** The drag's hit session with the lift it was built at; a rebuild on a new tree keeps the lift as it is. */
export interface DragHitHold {
  readonly session: DragHitSession;
  readonly lift: DragLift;
}
