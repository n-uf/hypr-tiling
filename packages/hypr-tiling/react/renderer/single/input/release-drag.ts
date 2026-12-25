import { type DragMachineState, resolveExternalDropSubject } from "../../../../engine/drag-machine";
import type { TilingExternalDragHover, TilingOnExternalDrop, TilingPaneFit } from "../../../types";
import { fadeOutClaimedLayer } from "../../../claim-fade";
import type { DragHitHold } from "../../drag-hit-hold";
import { DRAG_SAMPLE_KEY } from "../../motion-settings";
import type { HostReports } from "../base/use-host-reports";
import type { PaneShortReports } from "../base/use-pane-short-reports";
import type { RequestedLayout } from "../base/use-requested-layout";
import type { DragHit } from "../drawn/use-drag-hit";
import type { DragCursor } from "../held/use-drag-cursor";
import type { HeldLookLayer } from "../held/use-held-look";
import type { DragGesture } from "../interaction/use-drag-gesture";
import type { InteractionMachine } from "../interaction/use-interaction-controller";
import type { DragHost } from "./use-drag-host";

/** What {@link releaseDrag} reads and changes of the drag. */
type DragReleaseInputs = Pick<RequestedLayout, "frameLoop" | "readLayout"> &
  Pick<PaneShortReports, "reportPaneShort"> &
  Pick<
    HostReports,
    | "resolvedExternalDragHoverRef" | "externalDragHoverPropRef" | "onExternalDropRef"
    | "applyResolvedExternalDragHover"
  > &
  Pick<InteractionMachine, "controller" | "dispatchDrag" | "dragStateRef"> &
  Pick<DragGesture, "watchdogRef"> &
  Pick<DragHit, "dragHitRef"> &
  Pick<HeldLookLayer, "liftedLayerRef"> &
  Pick<DragCursor, "prefersReducedMotionRef"> &
  Pick<DragHost, "inputDriver">;

/** A release of the pointer that owns the drag: latches the seat, offers the drop to the host, then ends the drag. */
export function releaseDrag(
  {
    frameLoop, readLayout, reportPaneShort, resolvedExternalDragHoverRef, externalDragHoverPropRef, onExternalDropRef,
    applyResolvedExternalDragHover, controller, dispatchDrag, dragStateRef, watchdogRef, dragHitRef, liftedLayerRef,
    prefersReducedMotionRef, inputDriver,
  }: DragReleaseInputs,
  owningPointerId: number,
  event: PointerEvent,
): void {
  // Fix A — commit latch (core). SYNCHRONOUSLY, before any dispatch /
  // microtask / animation frame can run, disarm BOTH timing sources that
  // could otherwise fire a competing POINTER_CANCEL after we have committed
  // to this release: the coalesced sample (a buffered move that would
  // re-resolve post-settle) and the M3 watchdog (its `onExpire` dispatches a
  // cancel). Cancels first, so nothing races the latch. The sample is dropped,
  // never flushed: a release commits what the last painted frame showed.
  frameLoop.endDragPointerUp(DRAG_SAMPLE_KEY);
  watchdogRef.current?.cancel();
  // Latch the seat the release will commit (the driver folds the final
  // processed sample with the decaying last-committable-seat fallback, so a
  // transient sub-pixel / gap-hit clear on the FINAL move does not null the
  // commit while a genuine leave still cancels). The driver writes the
  // latched seat back into its `committableSeat` (so the release sample
  // dispatches it verbatim) and into `releaseCommitLatched` (so any late
  // cancel no-ops via `shouldSuppressCompetingCancel`).
  inputDriver.latchRelease();
  // Release-time synchronous resolve. A fast drag-release fires its
  // `pointermove`s and this `pointerup` within a single task, before the next
  // frame — so the buffered sample (which both promotes `armed → dragging`
  // AND resolves the drop target) never runs, leaving the FSM in `armed`
  // (or holding a stale target). POINTER_UP would then settle as a
  // click/cancel and the pane snaps back to its origin. Process the RELEASE
  // pointer position inline (the sample is already dropped above) so the
  // reducer queue becomes POINTER_MOVE → TARGET_RESOLVED(latched seat) →
  // POINTER_UP and the drop commits to the latched slot. Touch is exempt: a
  // finger never reaches `dragging` without the long-press timer, so a
  // pre-pickup tap-release must stay a click (no synchronous promote); a
  // touch drag commits from the FSM `resolvedTarget` at POINTER_UP.
  const releaseState: DragMachineState = dragStateRef.current;
  const releaseIsTouch: boolean =
    (releaseState.phase === "armed" || releaseState.phase === "dragging") &&
    releaseState.touchDrag;
  if (!releaseIsTouch) {
    inputDriver.processPointerSample(
      { x: event.clientX, y: event.clientY },
      true,
    );
  }
  // Claim-before-settle: if the host has an external hover AND a
  // claim callback, fire it synchronously then settle `claimed` (the pane
  // leaves this tree; nothing settles home). Absent callback → existing cancel.
  const claimState: DragMachineState = dragStateRef.current;
  applyResolvedExternalDragHover(
    { x: event.clientX, y: event.clientY },
    claimState.phase === "dragging" ? claimState.sourceLeafId : null,
  );
  const hover: TilingExternalDragHover | null =
    externalDragHoverPropRef.current ??
    resolvedExternalDragHoverRef.current;
  const onDrop: TilingOnExternalDrop | undefined =
    onExternalDropRef.current;
  if (
    hover != null &&
    onDrop != null &&
    claimState.phase === "dragging"
  ) {
    // A dragged group is handed over whole: the host gets every member.
    const claimed: boolean =
      onDrop(
        claimState.sourceLeafId,
        hover.targetId,
        hover.point,
        hover,
        resolveExternalDropSubject(
          readLayout(),
          claimState.sourceLeafId,
          claimState.subject,
        ),
      ) !== false;
    if (claimed) {
      // The pane leaves this tree with the claim: it fades where it was
      // drawn instead of popping out.
      fadeOutClaimedLayer(
        liftedLayerRef.current,
        prefersReducedMotionRef.current,
      );
      dispatchDrag({
        type: "POINTER_UP",
        pointerId: owningPointerId,
        claimed: true,
      });
      return;
    }
  }
  // A release, not Escape: a release that places nothing keeps what a park opened.
  const releasedHold: DragHitHold | null = dragHitRef.current;
  if (releasedHold != null) {
    releasedHold.session.released = true;
  }
  dispatchDrag({ type: "POINTER_UP", pointerId: owningPointerId });
  // A release refused for want of room changes nothing, and says so: once, on the release, never per frame.
  const released: DragMachineState = controller.getState().drag;
  const refusedFit: TilingPaneFit | null = releasedHold?.session.refusedFit ?? null;
  if (refusedFit != null && released.phase === "settling" && released.outcome === "cancel") {
    reportPaneShort([{ cause: "drop", leafId: releasedHold!.session.sourceLeafId, applied: false, short: refusedFit }]);
  }
}
