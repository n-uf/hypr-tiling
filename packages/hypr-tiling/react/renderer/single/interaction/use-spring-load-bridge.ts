import * as React from "react";
import type { DragMachinePoint, DragMachineState, DragPointerType } from "../../../../engine/drag-machine";
import { useLatestRef } from "../../../use-latest-ref";
import { dragIdentityOf, type TilingDragIdentity, type TilingSpringLoadRearmRequest } from "../../drag-identity";
import type { RendererBase } from "../base/use-renderer-base";
import type { DragGesture } from "./use-drag-gesture";
import type { InteractionMachine } from "./use-interaction-controller";

/** The spring-loaded tab's bridge to the set-mode wrapper. */
export interface SpringLoadBridge {
  readonly dragIdentity: TilingDragIdentity;
  readonly lastDragPointerTypeRef: React.RefObject<DragPointerType | null>;
  readonly restoringFocusRef: React.RefObject<boolean>;
}

export function useSpringLoadBridge(stage: RendererBase & {
  readonly machine: InteractionMachine;
  readonly gesture: DragGesture;
}): SpringLoadBridge {
  const {
    props: { springLoad },
    machine: { controller, dragState, dispatchDrag },
    gesture: {
      lastDragClientPointRef, setPendingSpringLoadRearm, pendingSpringLoadRearmRef, setLiftRecord,
      liftEndedRef, setCarryClaimWorkspaceId,
    },
  } = stage;
  // N3 — spring-load bridge (set-mode wrapper, `interaction.workspaces.
  // springLoad`). The wrapper's dwell FSM keys on the drag IDENTITY (phase +
  // pointer + source leaf), reported here only when one of those primitives
  // changes — a 60 Hz `POINTER_MOVE` stream re-renders nothing in the
  // wrapper. Absent bridge (spring-load off / single-layout mode) → the effect
  // is a no-op and the channel ref is never written.
  const dragIdentity: TilingDragIdentity = dragIdentityOf(dragState);
  // The pointer of the last drag (kept past its drop): a focus put back after
  // a touch drag avoids opening the on-screen keyboard. Written by each
  // commit (`commitFocus`), never by a render.
  const lastDragPointerTypeRef = React.useRef<DragPointerType | null>(null);
  // Set while the renderer puts focus back after a move, so the pane's
  // `onFocus` (which takes focus as the user's choice: it sets the focused
  // leaf and clears a multi-selection) leaves both alone.
  const restoringFocusRef = React.useRef<boolean>(false);
  const onDragIdentityChangeRef = useLatestRef<
    ((identity: TilingDragIdentity) => void) | undefined
    // eslint-disable-next-line react-hooks/refs -- the bridge is a plain prop: only the channel it carries is a ref, written below
  >(springLoad?.onDragIdentityChange);
  // eslint-disable-next-line react-hooks/refs -- the bridge is a plain prop: only the channel it carries is a ref, written below
  const springLoadBridgeActive: boolean = springLoad != null;
  React.useEffect((): void => {
    if (!springLoadBridgeActive) {
      return;
    }
    onDragIdentityChangeRef.current?.({
      phase: dragIdentity.phase,
      pointerId: dragIdentity.pointerId,
      pointerType: dragIdentity.pointerType,
      sourceLeafId: dragIdentity.sourceLeafId,
      subject: dragIdentity.subject,
    });
  }, [
    onDragIdentityChangeRef,
    springLoadBridgeActive,
    dragIdentity.phase,
    dragIdentity.pointerId,
    dragIdentity.pointerType,
    dragIdentity.sourceLeafId,
    dragIdentity.subject,
  ]);
  /**
   * Step 3c of the spring-load contract: end the live drag as the claimed
   * external commit (the edge `handleExternalDrop` takes on release) and
   * queue the rearm. The settle effect keeps pointer capture while a rearm is
   * pending; the rearm effect below consumes the request.
   */
  const commitAndQueueSpringLoadRearm = React.useCallback(
    (request: TilingSpringLoadRearmRequest): boolean => {
      // The store's state, not the post-commit ref mirror: the wrapper calls
      // this from a timer, possibly between a dispatch and its commit.
      const live: DragMachineState = controller.getState().drag;
      if (live.phase !== "dragging" || live.pointerId !== request.pointerId) {
        return false;
      }
      pendingSpringLoadRearmRef.current = request;
      setPendingSpringLoadRearm(request);
      // The destination's lift, from its first frame: the wrapper's step lifted
      // its maximize with the arrival.
      liftEndedRef.current = false;
      setLiftRecord(
        request.liftedMaximize != null
          ? { workspaceId: request.workspaceId, leafId: request.liftedMaximize, carriedLeafIds: request.carriedLeafIds }
          : null,
      );
      setCarryClaimWorkspaceId(request.workspaceId);
      dispatchDrag({ type: "POINTER_UP", pointerId: request.pointerId, claimed: true });
      return true;
    },
    [
      controller,
      dispatchDrag,
      liftEndedRef,
      pendingSpringLoadRearmRef,
      setCarryClaimWorkspaceId,
      setLiftRecord,
      setPendingSpringLoadRearm,
    ],
  );
  // eslint-disable-next-line react-hooks/refs -- as above
  if (springLoad != null) {
    // eslint-disable-next-line react-hooks/immutability -- the spring-load bridge reads this channel between renders, so each render writes the current callbacks to it
    springLoad.channelRef.current = {
      lastClientPoint: (): DragMachinePoint | null => lastDragClientPointRef.current,
      commitAndQueueRearm: commitAndQueueSpringLoadRearm,
    };
  }
  return { dragIdentity, lastDragPointerTypeRef, restoringFocusRef };
}
