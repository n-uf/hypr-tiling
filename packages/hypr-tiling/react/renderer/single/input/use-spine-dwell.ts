import * as React from "react";
import type { DragMachinePoint, DragMachineState } from "../../../../engine/drag-machine";
import { edgeScrollStep } from "@n-uf/motion/drag";
import { paintedSpines } from "@n-uf/placement/tiling";
import type { TilingRect } from "../../../../engine/leaf-geometry";
import {
  resolveFoldSpringLoad,
  SPINE_DWELL_IDLE,
  spineDwellFireAt,
  spineDwellHover,
  type SpineDwellState,
  spineDwellTick,
  spineParkKey,
} from "../../../../engine/spine-open";
import { clientToViewportPoint } from "../../../viewport-frame";
import { useLatestRef } from "../../../use-latest-ref";
import type { DragHitHold } from "../../drag-hit-hold";
import type { DragHitInputs, DragHitSession, DragSettle } from "../../drag-hit-types";
import { type SpineEdgeZone, spineEdgeZoneAt, writeRailScrollOffset } from "../../drag-spine-rail";
import { openSpineInDragHitSession } from "../../drag-spine-open";
import type { RendererCommands } from "../commands/use-renderer-commands";

/** Opens the spine a held pane is parked on, and scrolls a rail from its end zones. */
export interface SpineDwell {
  readonly stopSpineDwell: () => void;
  readonly feedSpineDwell: (session: DragHitSession, point: DragMachinePoint) => void;
}

export function useSpineDwell(stage: RendererCommands): SpineDwell {
  const {
    requests: { frameLoop },
    elements: { viewportRef },
    machine: { controller, viewportClientFrame },
    gesture: { lastDragClientPointRef },
    hit: { dragHitInputs, dragHitRef, setDragHit, readSpineAgain },
  } = stage;
  // Pointer-capture target resolution: the drag's hit. With `setPointerCapture`,
  // pointer events route to the captured root regardless of what element is
  // under the cursor, so the pointer (client px, through the viewport's frame
  // into layout px) goes to the hit built at the lift (`ensureDragHit`) through
  // motion's drag intent, and the hit reads what it holds: a drop (its place and
  // the indicator's mark), home, a refused place, or nothing. The hit's zones
  // are fixed for the drag, so nothing the frame draws can move a zone under
  // the cursor.
  //
  // Parking a held pane on a spine opens it (`config.fold.springLoad`, on by
  // default, `engine/spine-open.ts`). Each read names the pane painted under
  // the pointer (placement's `read(state).folded`); motion's dwell keys on that
  // pane, and one scheduler timer fires it. The open rebuilds the drag on the
  // same tree with the pane at the front of the lift's fold order, as a click
  // on its segment would, then reads the new hit at the pointer, so the open
  // and its first hold are drawn in one commit. A scrolling rail moves while
  // the held pointer is in one of its end zones with room (motion's
  // `edgeScrollStep`, one step per frame), and the hit is read again after
  // each step. Nothing here runs without a fold or with the switch off.
  const spineDwellRef = React.useRef<SpineDwellState>(SPINE_DWELL_IDLE);
  const spineDwellTimerRef = React.useRef<number | null>(null);
  const spineScrollRef = React.useRef<{ readonly handle: number; readonly last: number } | null>(null);
  const dragHitInputsRef = useLatestRef<DragHitInputs>(dragHitInputs);
  const stopSpineScroll = (): void => {
    const running = spineScrollRef.current;
    if (running != null) {
      frameLoop.cancelFrame(running.handle);
      spineScrollRef.current = null;
    }
  };
  const stopSpineDwell = (): void => {
    spineDwellRef.current = SPINE_DWELL_IDLE;
    if (spineDwellTimerRef.current != null) {
      frameLoop.clearTimer(spineDwellTimerRef.current);
      spineDwellTimerRef.current = null;
    }
    stopSpineScroll();
  };
  // On unmount no dwell timer or rail step outlives the renderer (as the tab spring-load's timer).
  React.useEffect((): (() => void) => {
    const timer = spineDwellTimerRef;
    const scroll = spineScrollRef;
    return (): void => {
      if (timer.current != null) {
        frameLoop.clearTimer(timer.current);
        timer.current = null;
      }
      if (scroll.current != null) {
        frameLoop.cancelFrame(scroll.current.handle);
        scroll.current = null;
      }
    };
  }, [frameLoop]);
  /** The running drag's session (its lift's own), else null. */
  const liveSpineSession = (): DragHitHold | null => {
    const live: DragMachineState = controller.getState().drag;
    const hold: DragHitHold | null = dragHitRef.current;
    return live.phase === "dragging" && hold != null && hold.lift.anchor === live.anchorFootprint ? hold : null;
  };
  /** Opens `pane` in the running drag; false when no drag runs or placement builds none. */
  const openParkedSpine = (pane: string): boolean => {
    const hold: DragHitHold | null = liveSpineSession();
    if (hold == null) {
      return false;
    }
    // The box the settle keeps: the segment as painted now, at the rails' offsets.
    const box: TilingRect | null = paintedSpines(hold.session.frame ?? hold.session.drag.lift, hold.session.railOffset).get(pane) ?? null;
    const next: DragHitSession | null = openSpineInDragHitSession(hold.session, dragHitInputsRef.current, pane, box);
    if (next == null) {
      return false;
    }
    setDragHit({ session: next, lift: hold.lift });
    readSpineAgain();
    return true;
  };
  const armSpineDwellTimer = (state: SpineDwellState): void => {
    if (spineDwellTimerRef.current != null) {
      frameLoop.clearTimer(spineDwellTimerRef.current);
      spineDwellTimerRef.current = null;
    }
    const hold: DragHitHold | null = dragHitRef.current;
    const config = hold == null ? null : resolveFoldSpringLoad(hold.session.config.fold);
    const fireAt: number | null = config == null ? null : spineDwellFireAt(state, config);
    if (config == null || fireAt == null) {
      return;
    }
    spineDwellTimerRef.current = frameLoop.setTimer((): void => {
      spineDwellTimerRef.current = null;
      const fired: SpineDwellState = spineDwellTick(spineDwellRef.current, frameLoop.now(), config);
      if (fired.phase !== "fired") {
        spineDwellRef.current = fired;
        armSpineDwellTimer(fired);
        return;
      }
      // Fired once: the dwell stays spent through the settle (the fired key is reported there), and the next segment
      // after it needs its own full dwell.
      spineDwellRef.current = fired;
      if (!openParkedSpine(fired.key)) {
        spineDwellRef.current = SPINE_DWELL_IDLE;
      }
    }, Math.max(0, fireAt - frameLoop.now()));
  };
  const stepSpineScroll = (): void => {
    const running = spineScrollRef.current;
    spineScrollRef.current = null;
    const hold: DragHitHold | null = liveSpineSession();
    const client: DragMachinePoint | null = lastDragClientPointRef.current;
    if (hold == null || client == null || running == null) {
      return;
    }
    const point: DragMachinePoint = clientToViewportPoint(viewportClientFrame(), client);
    const zone: SpineEdgeZone | null = spineEdgeZoneAt(viewportRef.current, hold.session.frame ?? hold.session.drag.lift, point);
    if (zone == null || !zone.room) {
      return;
    }
    const now: number = frameLoop.now();
    const offset: number = edgeScrollStep(zone.fold.rail, zone.along, point, zone.offset, zone.max, now - running.last);
    writeRailScrollOffset(zone.element, zone.fold.axis, offset);
    // The next frame first: the read below may stop it (a zone with no room left).
    spineScrollRef.current = { handle: frameLoop.requestFrame(stepSpineScroll), last: now };
    readSpineAgain();
  };
  /** After each read: the dwell on the spine painted under the pointer, and the rail's end zones. */
  const feedSpineDwell = (session: DragHitSession, point: DragMachinePoint): void => {
    const config = resolveFoldSpringLoad(session.config.fold);
    if (config == null) {
      stopSpineDwell();
      return;
    }
    const zone: SpineEdgeZone | null = spineEdgeZoneAt(viewportRef.current, session.frame ?? session.drag.lift, point);
    const subject = session.drag.subject;
    const held: ReadonlySet<string> = new Set<string>(subject.kind === "pane" ? [subject.pane] : subject.stack.members);
    // Settling: the fired key is reported, so the spent dwell stays spent and nothing runs.
    const settling: DragSettle | null = session.settle;
    const key: string | null = settling != null ? settling.key : spineParkKey(session.folded, held, zone?.room === true);
    const spent: SpineDwellState = spineDwellRef.current;
    // The settle is over: a dwell may start again.
    const before: SpineDwellState = settling == null && spent.phase === "fired" ? SPINE_DWELL_IDLE : spent;
    const next: SpineDwellState = spineDwellHover(before, key, frameLoop.now(), config);
    spineDwellRef.current = next;
    if (next !== spent) {
      armSpineDwellTimer(next);
    }
    if (settling == null && zone?.room === true) {
      if (spineScrollRef.current == null) {
        spineScrollRef.current = { handle: frameLoop.requestFrame(stepSpineScroll), last: frameLoop.now() };
      }
    } else {
      stopSpineScroll();
    }
  };
  return { stopSpineDwell, feedSpineDwell };
}
