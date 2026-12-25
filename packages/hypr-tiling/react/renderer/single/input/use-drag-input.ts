import * as React from "react";
import type { DragMachinePoint, DragMachineState } from "../../../../engine/drag-machine";
import { type DragLostCaptureVerdict, resolveLostCapture } from "../../../../engine/drag-recovery";
import { DRAG_SAMPLE_KEY } from "../../motion-settings";
import type { RendererCommands } from "../commands/use-renderer-commands";
import { releaseDrag } from "./release-drag";
import { seatSnapPreview } from "./seat-snap-preview";
import type { DragHost } from "./use-drag-host";

/** The drag's window listeners, for as long as one pointer owns it. */
export function useDragInput(stage: RendererCommands & {
  readonly driver: DragHost;
}): void {
  const {
    props: { onLiveHitLogChange },
    requests: { frameLoop, readLayout },
    paneShort: { reportPaneShort },
    host: { resolvedExternalDragHoverRef, externalDragHoverPropRef, onExternalDropRef, applyResolvedExternalDragHover },
    machine: {
      controller, dispatchDrag, dragStateRef, dragPreviewRef, snappedRef, viewportClientFrame,
      setSnappedTarget,
    },
    gesture: { capturedPointerIdRef, lastDragClientPointRef, watchdogRef, pointerCapturePort },
    slices: { touchLongPressMsRef },
    hit: { dragHitRef },
    held: { placeHeldPane },
    layer: { liftedLayerRef, placeLiftedLayer },
    cursor: { prefersReducedMotionRef },
    driver: { inputDriver, activeDragPointerId },
  } = stage;
  React.useEffect((): (() => void) | void => {
    if (activeDragPointerId == null) {
      return;
    }
    const owningPointerId: number = activeDragPointerId;

    // The per-sample pipeline (promote `armed → dragging` past the pickup
    // threshold, resolve the drop target, apply the slot-commitment re-aim
    // damper, mirror the committable seat + decaying fallback) and the release
    // latch are owned by the framework-free `inputDriver`
    // (`engine/input-driver.ts`). The RELEASE path runs `processPointerSample`
    // SYNCHRONOUSLY from the raw `pointerup` coords (`isReleaseSample`) — a fast
    // flick releases in the same task as its `pointermove`s, before the rAF
    // coalescer flushes, so without a synchronous release-time resolve the FSM
    // would still be `armed` (or hold a stale target) and POINTER_UP would
    // settle as a click/cancel, reverting the pane to its origin.

    const updateSnap = (client: DragMachinePoint): void => {
      seatSnapPreview(
        { controller, dragHitRef, dragPreviewRef, setSnappedTarget, snappedRef, viewportClientFrame },
        client,
      );
    };

    // Raw `pointermove` coords are coalesced on the frame loop: processed at most
    // once per frame (latest wins), decoupling the input frame from the render
    // frame so multiple moves cannot trigger multiple target-resolution +
    // candidate-tree recomputes within one frame. `cancelLatest` on teardown
    // drops a pending sample so it can never run after the drag has settled.
    const scheduleDragSample = (point: DragMachinePoint): void => {
      frameLoop.scheduleLatest(DRAG_SAMPLE_KEY, (): void => {
        inputDriver.processPointerSample(point);
        updateSnap(point);
        const phase: DragMachineState = dragStateRef.current;
        applyResolvedExternalDragHover(
          point,
          phase.phase === "dragging" ? phase.sourceLeafId : null,
        );
      });
    };

    // Touch long-press pickup timer. Armed once when a TOUCH press enters
    // `armed`; the held finger becomes a drag when it fires (mouse/pen never arm
    // it — they pick up immediately on the geometric threshold). A pre-long-press
    // scroll-axis flick reaches the FSM as a POINTER_MOVE → scroll-escape → idle,
    // which clears `activeDragPointerId`, re-runs this effect, and cancels the
    // timer in the cleanup below — so a released gesture never fires a stale
    // pickup. The guard inside re-reads the live phase so a threshold pickup that
    // already promoted to `dragging` (same owning pointer, no re-subscribe) does
    // not double-fire.
    const armedAtSetup: DragMachineState = dragStateRef.current;

    let longPressTimerId: number | null = null;
    if (armedAtSetup.phase === "armed" && armedAtSetup.touchDrag) {
      longPressTimerId = frameLoop.setTimer((): void => {
        longPressTimerId = null;
        // A move still waiting for its frame counts first: a finger that has already left is a swipe, not a hold.
        frameLoop.endTouchLongPress(DRAG_SAMPLE_KEY);
        const held: DragMachineState = controller.getState().drag;
        if (
          held.phase !== "armed" ||
          !held.touchDrag ||
          held.pointerId !== owningPointerId
        ) {
          return;
        }
        // Held finger satisfied the long-press → take capture on the stable root
        // (the finger is still down), promote to dragging, and resolve the first
        // target at the held position (over the source pane → null; the pane
        // is held under the finger until it moves onto another pane).
        if (pointerCapturePort.capture(owningPointerId)) {
          capturedPointerIdRef.current = owningPointerId;
        }
        dispatchDrag({ type: "LONG_PRESS", pointerId: owningPointerId });
        // The first-target resolution + seat capture is the SAME tail the
        // threshold-pickup promotion runs — owned by the input driver.
        inputDriver.captureInitialTarget(
          held.sourceLeafId,
          { x: held.originClient.x, y: held.originClient.y },
          owningPointerId,
        );
      }, touchLongPressMsRef.current);
    }

    // Whether the root took pointer capture back since the last move: a lost
    // capture is taken back at most once between two moves, so a host element
    // that keeps taking the pointer cannot fight the root.
    let captureRetakenSinceMove: boolean = false;
    const handlePointerMove = (event: PointerEvent): void => {
      if (event.pointerId !== owningPointerId) {
        return;
      }
      captureRetakenSinceMove = false;
      // Fix B — input-ground the M3 watchdog: re-arm it from RAW pointer input,
      // not only from the `dragState`-keyed effect re-runs. Under CPU throttling
      // the rAF coalescer can fail to flush for longer than the idle budget while
      // pointermoves still arrive; without this the idle deadline would expire and
      // cancel a LIVE drag. `progress()` is cheap (clear + re-arm one timer) and
      // single-armed, so feeding it every raw move keeps a moving-but-frame-
      // starved drag alive — the watchdog now trips only when input genuinely
      // stops. Cheap no-op before the watchdog effect has armed (ref null).
      watchdogRef.current?.progress();
      lastDragClientPointRef.current = { x: event.clientX, y: event.clientY };
      // The lifted pane follows the pointer in the same task as the event
      // (held 1:1, drawn before the next paint), not on the coalesced frame.
      placeHeldPane({ x: event.clientX, y: event.clientY }, true);
      scheduleDragSample({ x: event.clientX, y: event.clientY });
    };
    const handlePointerUp = (event: PointerEvent): void => {
      if (event.pointerId !== owningPointerId) {
        return;
      }
      releaseDrag(
        {
          frameLoop, readLayout, reportPaneShort, resolvedExternalDragHoverRef, externalDragHoverPropRef,
          onExternalDropRef, applyResolvedExternalDragHover, controller, dispatchDrag, dragStateRef, watchdogRef,
          dragHitRef, liftedLayerRef, prefersReducedMotionRef, inputDriver,
        },
        owningPointerId,
        event,
      );
    };
    const handlePointerCancel = (event: PointerEvent): void => {
      if (event.pointerId !== owningPointerId) {
        return;
      }
      dispatchDrag({ type: "POINTER_CANCEL", pointerId: owningPointerId });
    };
    // A second finger ends a finger's press or drag, whatever it holds: two fingers are another gesture.
    const handlePointerDown = (event: PointerEvent): void => {
      const live: DragMachineState = controller.getState().drag;
      if (
        event.pointerType === "touch" &&
        event.pointerId !== owningPointerId &&
        (live.phase === "armed" || live.phase === "dragging") &&
        live.touchDrag
      ) {
        dispatchDrag({ type: "POINTER_CANCEL", pointerId: owningPointerId });
      }
    };
    // A page or ancestor scroll mid-drag moves the viewport under a pointer
    // that has not moved: the lifted layer follows the viewport, the pane is
    // re-held under the pointer, and the target under it is resolved again.
    const handleScroll = (): void => {
      const pointer: DragMachinePoint | null = lastDragClientPointRef.current;
      if (pointer == null || controller.getState().drag.phase !== "dragging") {
        return;
      }
      placeLiftedLayer();
      placeHeldPane(pointer, true);
      scheduleDragSample(pointer);
    };
    const handleLostPointerCapture = (event: PointerEvent): void => {
      if (event.pointerId !== owningPointerId) {
        return;
      }
      // A lost capture with the button down is not an end of the drag (a host
      // element or a remount took it): the root takes it back, once between
      // two moves (`resolveLostCapture`). If taking it back throws, the pointer
      // is no longer active and no release will come: the drag ends, seated or
      // not, so it never hangs.
      const live: DragMachineState = controller.getState().drag;
      const verdict: DragLostCaptureVerdict = resolveLostCapture({
        buttons: event.buttons,
        live: live.phase === "armed" || live.phase === "dragging",
        latched: inputDriver.releaseCommitLatched != null,
        rootHoldsCapture: pointerCapturePort.has(owningPointerId),
        retakenSinceMove: captureRetakenSinceMove,
      });
      if (verdict === "ignore") {
        return;
      }
      if (verdict === "retake") {
        captureRetakenSinceMove = true;
        if (pointerCapturePort.capture(owningPointerId)) { // lost capture
          capturedPointerIdRef.current = owningPointerId;
          return;
        }
        dispatchDrag({ type: "POINTER_CANCEL", pointerId: owningPointerId }); // pointer gone
        return;
      }
      // Fix A — competing-cancel suppression. A capture loss with the button up
      // (or one the root does not take back) normally cancels, but it
      // must NOT revert a release already in flight or a seated committable drop
      // — those commit. The driver's arbiter dispatches the cancel only in the
      // genuinely-stuck case (no latch AND no committable seat).
      if (!inputDriver.shouldDispatchCompetingCancel()) {
        return;
      }
      dispatchDrag({ type: "POINTER_CANCEL", pointerId: owningPointerId });
    };
    const handleKeyDown = (event: KeyboardEvent): void => {
      // Escape cancels the drag, unless a handler before this one took it or
      // it ends a text composition: one press does one thing. The key path
      // takes no key while the drag is in flight.
      if (event.key === "Escape" && !event.defaultPrevented && !event.isComposing) {
        dispatchDrag({ type: "ESCAPE" });
      }
    };
    const handleBlur = (): void => {
      // A blur that races a release / arrives while a committable seat is seated
      // must not clobber the commit (first-terminal-event-wins). The driver's
      // arbiter suppresses the cancel iff a commit is latched or a committable
      // seat exists; an Escape is a separate, always-honored explicit cancel.
      if (!inputDriver.shouldDispatchCompetingCancel()) {
        return;
      }
      dispatchDrag({ type: "BLUR" });
    };
    const handleVisibilityChange = (): void => {
      if (document.visibilityState === "hidden") {
        // M5 reconcile: a tab hidden mid-drag cancels through the existing edge
        // (the leaves glide back from where they are drawn when the tab is
        // shown again; leaf motion is never stuck). But a hide that races a
        // release / arrives on a seated committable drop must not clobber the
        // commit — the driver's arbiter suppresses the cancel iff a commit is
        // latched or a committable seat exists (the seat's release, even while
        // hidden, still commits).
        if (!inputDriver.shouldDispatchCompetingCancel()) {
          return;
        }
        dispatchDrag({ type: "VISIBILITY_HIDDEN" });
      }
    };

    window.addEventListener("pointerdown", handlePointerDown, { capture: true });
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    window.addEventListener("lostpointercapture", handleLostPointerCapture);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("blur", handleBlur);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    // Capture phase: scroll does not bubble, and any scrolling ancestor counts.
    window.addEventListener("scroll", handleScroll, { capture: true, passive: true });

    return (): void => {
      // Drop any pending long-press timer so a released/scrolled gesture never
      // fires a stale pickup after the FSM has left `armed`.
      if (longPressTimerId != null) {
        frameLoop.clearTimer(longPressTimerId);
        longPressTimerId = null;
      }
      // Drop any sample buffered this drag BEFORE removing listeners, so a
      // coalesced move can never resolve a target after settle/teardown.
      frameLoop.cancelLatest(DRAG_SAMPLE_KEY);
      window.removeEventListener("pointerdown", handlePointerDown, { capture: true });
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
      window.removeEventListener(
        "lostpointercapture",
        handleLostPointerCapture,
      );
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("blur", handleBlur);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("scroll", handleScroll, { capture: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- controller, dispatchDrag, inputDriver and pointerCapturePort are stable for the renderer's life
  }, [
    activeDragPointerId,
    applyResolvedExternalDragHover,
    frameLoop,
    onLiveHitLogChange,
    placeHeldPane,
    placeLiftedLayer,
    reportPaneShort,
  ]);
}
