/** The drag as the set-mode wrapper sees it, and the channel a spring-loaded tab re-arms it through. */
import type * as React from "react";
import type { DragMachinePoint, DragMachineState, DragPointerType, DragSubject } from "../../engine/drag-machine";

/**
 * The drag FSM narrowed to what the set-mode wrapper's dwell FSM keys on:
 * phase plus the pointer / source identity of the live gesture. Reported
 * only when one of these fields changes — never per pointer-move frame.
 */
export interface TilingDragIdentity {
  readonly phase: DragMachineState["phase"];
  readonly pointerId: number | null;
  readonly pointerType: DragPointerType | null;
  readonly sourceLeafId: string | null;
  /** What the gesture moves: the one pane, or the whole tab group of `sourceLeafId`. */
  readonly subject: DragSubject;
}

export const IDLE_DRAG_IDENTITY: TilingDragIdentity = {
  phase: "idle",
  pointerId: null,
  pointerType: null,
  sourceLeafId: null,
  subject: "pane",
};

export function dragIdentityOf(state: DragMachineState): TilingDragIdentity {
  if (state.phase === "armed" || state.phase === "dragging") {
    return {
      phase: state.phase,
      pointerId: state.pointerId,
      pointerType: state.pointerType,
      sourceLeafId: state.sourceLeafId,
      subject: state.subject ?? "pane",
    };
  }
  return state.phase === "idle"
    ? IDLE_DRAG_IDENTITY
    : {
        phase: state.phase,
        pointerId: null,
        pointerType: null,
        sourceLeafId: state.sourceLeafId,
        subject: state.subject ?? "pane",
      };
}

/**
 * What the wrapper asks the inner renderer to do when the dwell fires
 * (`engine/workspace-spring-load.ts` wiring contract, steps 3c–4): end the
 * live drag as a claimed external commit now, and once the destination
 * tree renders with `leafId` in it, `REARM` the drag on that seat under the
 * still-held pointer.
 */
export interface TilingSpringLoadRearmRequest {
  /** The pointer that is still held (the claimed drag's pointer). */
  readonly pointerId: number;
  readonly pointerType: DragPointerType;
  /** The moved leaf — the source of the re-armed drag. */
  readonly leafId: string;
  /**
   * The id of the tab group that moved whole (re-armed as a group drag while
   * it is still that group), or `null` for one pane.
   */
  readonly groupId: string | null;
  /** The destination workspace whose tree must render before the rearm. */
  readonly workspaceId: string;
  /** The workspace the drag started in (still active until the host applies the switch). */
  readonly fromWorkspaceId: string;
  /** The last window-client point the input layer saw — the re-armed drag's first sample. */
  readonly client: DragMachinePoint;
  /** The destination's maximize the carry lifted (`null`: none). Drawn lifted from the destination's first frame. */
  readonly liftedMaximize: string | null;
  /** The panes the carry moved into the destination (a group's members, or the one pane). */
  readonly carriedLeafIds: ReadonlyArray<string>;
}

/** The imperative rearm channel the inner renderer publishes for the wrapper. */
export interface TilingSpringLoadChannel {
  /** The last window-client point the live drag's input layer processed (`null` before any). */
  readonly lastClientPoint: () => DragMachinePoint | null;
  /**
   * Step 3c: dispatch `POINTER_UP { claimed: true }` for the live drag and
   * queue the rearm. Pointer capture is kept while the rearm is pending.
   * Returns `false` (nothing dispatched) when no drag on `pointerId` is live.
   */
  readonly commitAndQueueRearm: (request: TilingSpringLoadRearmRequest) => boolean;
}

/**
 * Internal spring-load bridge (N3): the wrapper hands the inner renderer a
 * callback for drag-identity changes and a ref the inner renderer fills
 * with its rearm channel. Not on the public renderer prop surface.
 */
export interface TilingSpringLoadBridge {
  /** Inner → wrapper: the drag FSM's identity changed (phase / pointer / source leaf). */
  readonly onDragIdentityChange: (identity: TilingDragIdentity) => void;
  /** Inner → wrapper: the rearm channel, populated on every render of the inner renderer. */
  readonly channelRef: React.RefObject<TilingSpringLoadChannel | null>;
}
