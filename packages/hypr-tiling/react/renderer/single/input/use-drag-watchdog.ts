import * as React from "react";
import type { DragMachineState } from "../../../../engine/drag-machine";
import {
  createDragWatchdog,
  type DragIdleExpiryVerdict,
  type DragWatchdog,
  resolveIdleExpiry,
} from "../../../../engine/drag-recovery";
import { shouldArmIdleWatchdog } from "../../../../engine/input-driver";
import { findLeafById } from "../../../../engine/state";
import type { RendererCommands } from "../commands/use-renderer-commands";
import type { DragHost } from "./use-drag-host";

/** Ends a drag the input has gone quiet on. */
export function useDragWatchdog(stage: RendererCommands & {
  readonly driver: DragHost;
}): void {
  const {
    props: { layout },
    requests: { frameLoop },
    switches: { isDragRecoveryEnabled, dragRecoveryMaxIdleMs },
    machine: { controller, dragState, dispatchDrag },
    gesture: { watchdogRef, pointerCapturePort },
    driver: { inputDriver },
  } = stage;
  // Drag source vanished from the CONTROLLED tree while the gesture is still
  // in flight (`armed` / `dragging`) — the host swapped the tree under the
  // drag (a workspace switch in set mode, an external removal). The live
  // candidate is derived from `layout` + `sourceLeafId`, so carrying on would
  // hold a leaf that no longer exists; cancel through the
  // existing `POINTER_CANCEL` edge instead (drag state is cleared on switch). A claimed / committed settle is
  // untouched: the host's synchronous removal lands while the FSM is already
  // `settling`.
  React.useEffect((): void => {
    if (dragState.phase !== "armed" && dragState.phase !== "dragging") {
      return;
    }
    if (findLeafById(layout, dragState.sourceLeafId) != null) {
      return;
    }
    dispatchDrag({ type: "POINTER_CANCEL" });
  }, [dispatchDrag, dragState, layout]);

  // M3 idle watchdog. While the FSM is `armed` or `dragging`, a monotonic-clock
  // timer is armed for `dragRecoveryMaxIdleMs`; every FSM transition (pickup,
  // each coalesced pointer move, target resolution) re-runs this effect and so
  // re-arms the timer — i.e. progress resets the idle clock. If the drag stalls
  // (hang under CPU throttling, a dropped pointercancel, a wedged compositor)
  // past the idle budget, the watchdog force-reconciles by dispatching
  // `POINTER_CANCEL` — reusing the existing cancel edge (no new FSM phase/event)
  // so the normal `settling(cancel) → idle` teardown releases capture. Gated
  // by the `dragRecovery.enable` capability; the monotonic `now` guard makes the
  // expiry robust to timer coalescing/throttling.
  React.useEffect((): undefined | (() => void) => {
    // Arming policy lifted to core: arm iff drag-recovery is enabled AND the FSM
    // is in a phase a stall could strand (`armed` / `dragging`).
    if (!shouldArmIdleWatchdog(dragState.phase, isDragRecoveryEnabled)) {
      return undefined;
    }
    const watchdog: DragWatchdog = createDragWatchdog({
      maxIdleMs: dragRecoveryMaxIdleMs,
      now: (): number => frameLoop.now(),
      scheduler: frameLoop,
      onExpire: (): void => {
        // A timer is not an end of a drag. While the root still holds pointer
        // capture the button is down (the browser drops capture after any
        // pointerup / pointercancel it sends), so the drag is live: arm again.
        // Without capture the drag may have lost its terminal event: the
        // self-heal cancel runs, unless a drop is seated or latched (the
        // driver's arbiter), whose release still commits; then arm again too,
        // so the drag ends once nothing is seated.
        const live: DragMachineState = controller.getState().drag;
        const verdict: DragIdleExpiryVerdict = resolveIdleExpiry({
          pointerHeld: (live.phase === "armed" || live.phase === "dragging") && pointerCapturePort.has(live.pointerId),
          competingCancelAllowed: inputDriver.shouldDispatchCompetingCancel(),
        });
        if (verdict === "rearm") {
          watchdog.progress();
          return;
        }
        dispatchDrag({ type: "POINTER_CANCEL" });
      },
    });
    // Mirror the live handle so raw pointer input can re-arm it (Fix B,
    // input-grounded) and the release path can cancel it synchronously (Fix A).
    watchdogRef.current = watchdog;
    watchdog.progress();
    return (): void => {
      watchdog.cancel();
      if (watchdogRef.current === watchdog) {
        watchdogRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- controller, dispatchDrag, inputDriver and pointerCapturePort are stable for the renderer's life
  }, [
    dragState,
    frameLoop,
    isDragRecoveryEnabled,
    dragRecoveryMaxIdleMs,
  ]);
}
