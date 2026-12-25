import * as React from "react";
import type { DragMachinePoint } from "../../../../engine/drag-machine";
import type { DragWatchdog } from "../../../../engine/drag-recovery";
import type { TilingLiftRecord } from "../../../../engine/maximize-lift";
import type { PointerCapturePort } from "../../../../engine/pointer-capture-port";
import { createDomPointerCapturePort } from "../../../dom-pointer-capture-port";
import type { TilingSpringLoadRearmRequest } from "../../drag-identity";
import type { TilingClientRectLike } from "../../drag-pointer";
import { type MirroredRef, useMirroredState } from "../../../use-mirrored-state";
import type { RendererBase } from "../base/use-renderer-base";

/** What one drag gesture carries between events: the raised pane, the press, the rearm and the lift. */
export interface DragGesture {
  readonly raisedTileId: string | null;
  readonly setRaisedTileId: (next: string | null) => void;
  readonly raisedTileIdRef: MirroredRef<string | null>;
  readonly capturedPointerIdRef: React.RefObject<number | null>;
  readonly lastDragClientPointRef: React.RefObject<DragMachinePoint | null>;
  readonly pressHandleRef: React.RefObject<{ readonly element: HTMLElement; readonly rect: TilingClientRectLike } | null>;
  readonly pendingSpringLoadRearm: TilingSpringLoadRearmRequest | null;
  readonly setPendingSpringLoadRearm: React.Dispatch<React.SetStateAction<TilingSpringLoadRearmRequest | null>>;
  readonly pendingSpringLoadRearmRef: React.RefObject<TilingSpringLoadRearmRequest | null>;
  readonly liftRecord: TilingLiftRecord | null;
  readonly setLiftRecord: React.Dispatch<React.SetStateAction<TilingLiftRecord | null>>;
  readonly liftEndedRef: React.RefObject<boolean>;
  readonly carryClaimWorkspaceId: string | null;
  readonly setCarryClaimWorkspaceId: React.Dispatch<React.SetStateAction<string | null>>;
  readonly watchdogRef: React.RefObject<DragWatchdog | null>;
  readonly pointerCapturePort: PointerCapturePort;
}

export function useDragGesture(stage: RendererBase): DragGesture {
  const {
    root: { rootRef },
  } = stage;
  // The pane being dragged, raised above every other pane (and the drop
  // indicator) from the lift until its drop settle ends. Keyed by TILE id.
  // The mirror holds the newest value asked for.
  const [raisedTileId, setRaisedTileId, raisedTileIdRef] = useMirroredState<string | null>(null);
  // The pointerId the drag captured on the stable root element, for release on settle.
  const capturedPointerIdRef = React.useRef<number | null>(null);
  // N3 — the last window-client point the drag's input layer saw (press
  // origin, then every raw `pointermove`). The spring-load rearm starts the
  // continuation drag from here: the pointer is parked over a tab and may not
  // move again before the dwell fires.
  const lastDragClientPointRef = React.useRef<DragMachinePoint | null>(null);
  // The drag handle the last press picked a pane up by, and its rect
  // (window-client px) measured at the press, or again at a spring-load rearm:
  // the one source of whether the held pane draws a title bar
  // (`measureHeldTitleBar`).
  const pressHandleRef = React.useRef<{
    readonly element: HTMLElement;
    readonly rect: TilingClientRectLike;
  } | null>(null);
  // N3 — a spring-load rearm waiting for the destination tree. Set when the
  // wrapper ends the live drag as a claimed commit (step 3c); consumed by the
  // rearm layout effect once the machine is `idle` again and the destination
  // workspace's tree carries the leaf (step 4). State (not only a ref) so the
  // rearm effect and the pending-release guard key on it.
  const [pendingSpringLoadRearm, setPendingSpringLoadRearm] =
    React.useState<TilingSpringLoadRearmRequest | null>(null);
  const pendingSpringLoadRearmRef = React.useRef<TilingSpringLoadRearmRequest | null>(null);
  // The lift: the maximize a held pane's drag lifted in the workspace on
  // screen (see `../engine/maximize-lift`). One record (its workspace is
  // checked as a guard); a pickup of the maximized pane sets it in the lift effect, a
  // carry into a maximized workspace in the claim that starts the rearm.
  // `liftEndedRef`: what the drag's end gives back is decided once.
  const [liftRecord, setLiftRecord] = React.useState<TilingLiftRecord | null>(null);
  const liftEndedRef = React.useRef<boolean>(false);
  // The workspace a carry's own claim settles in, until the drag is re-armed
  // or goes idle: that claim takes no pane away.
  const [carryClaimWorkspaceId, setCarryClaimWorkspaceId] = React.useState<string | null>(null);
  // The seat/latch cluster (seat anchor, the single authoritative committable
  // seat, the decaying last-committable-seat fallback, and the synchronously
  // latched release commit) is OWNED by the framework-free drag input driver
  // (`engine/input-driver.ts`), created below once `resolvePointerTarget` exists.
  // The renderer reads `inputDriver.committableSeat` / `.releaseCommitLatched`
  // for competing-cancel suppression and calls `inputDriver.reset()` at settle.
  // The live M3 idle-watchdog handle, mirrored into a ref so `handlePointerMove`
  // can input-GROUND it (re-arm on raw pointer input, not only on effect re-runs)
  // and `handlePointerUp` can cancel it SYNCHRONOUSLY outside the effect cleanup,
  // before any competing cancel can fire. Owned by the watchdog effect; null when
  // no drag is in flight.
  const watchdogRef = React.useRef<DragWatchdog | null>(null);
  // The root-bound pointer-capture seam. Ref-backed and stable — created once.
  const pointerCapturePort: PointerCapturePort = React.useMemo(
    (): PointerCapturePort => createDomPointerCapturePort(rootRef),
    [rootRef],
  );
  return {
    raisedTileId, setRaisedTileId, raisedTileIdRef, capturedPointerIdRef, lastDragClientPointRef,
    pressHandleRef, pendingSpringLoadRearm, setPendingSpringLoadRearm, pendingSpringLoadRearmRef, liftRecord,
    setLiftRecord, liftEndedRef, carryClaimWorkspaceId, setCarryClaimWorkspaceId, watchdogRef,
    pointerCapturePort,
  };
}
