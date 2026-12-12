import * as React from "react";
import { createGripPress, type GripPress } from "@n-uf/motion/drag";
import { isInteractiveControlTarget } from "../engine/interactive-controls";
import { isSecondFinger } from "./second-finger";
import { useLatestRef } from "./use-latest-ref";

/** How far apart the two taps of a finger may land, px: a fingertip is less exact than a mouse (motion's 5 px). */
const DOUBLE_TAP_PX: number = 24;

/** How long after a tap its click and double-click may still come, ms. */
const TAP_CLICK_MS: number = 500;

/**
 * A double press on a pane's title bar, by mouse, pen or finger: `onDouble` runs as the second press is released. The
 * first one is a press like any other, done when it is released, so nothing waits to see whether a second one comes.
 * A press that moves, is taken over by a drag, a scroll or a second finger, or lands on a control of the title bar
 * counts for nothing, and the two must be on the same pane.
 *
 * Returns what the title bar's `pointerdown` calls.
 */
export function useTitleBarDoublePress(params: {
  enabled: boolean;
  /** Whether a pane is being dragged: a press that picked one up by a hold never moved, and is no click. */
  isDragging: () => boolean;
  onDouble: (leafId: string) => void;
}): (leafId: string, event: React.PointerEvent<HTMLElement>) => void {
  const latest = useLatestRef(params);
  const counter = React.useRef<{ leafId: string; touch: boolean; press: GripPress } | null>(null);
  const stopListening = React.useRef<(() => void) | null>(null);

  React.useEffect((): (() => void) => (): void => stopListening.current?.(), []);

  return React.useCallback(
    (leafId: string, event: React.PointerEvent<HTMLElement>): void => {
      stopListening.current?.();
      // A second finger, on this title bar or another, has ended the first one's press and is no tap itself.
      if (!latest.current.enabled || event.button !== 0 || isSecondFinger(event) || isInteractiveControlTarget(event.target)) {
        counter.current = null;
        return;
      }
      const touch: boolean = event.pointerType === "touch";
      if (counter.current?.leafId !== leafId || counter.current.touch !== touch) {
        counter.current = { leafId, touch, press: createGripPress(touch ? { double: { px: DOUBLE_TAP_PX } } : {}) };
      }
      const { press } = counter.current;
      const pointerId: number = event.pointerId;
      const listeners: AbortController = new AbortController();
      const stop = (): void => {
        listeners.abort();
        stopListening.current = null;
      };
      stopListening.current = stop;
      const on = (type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel", listener: (event: PointerEvent) => void): void =>
        window.addEventListener(type, listener, { capture: true, signal: listeners.signal });
      const forget = (): void => {
        press.cancel();
        stop();
      };
      press.down({ x: event.clientX, y: event.clientY }, event.timeStamp, { touch });
      on("pointerdown", (other: PointerEvent): void => {
        if (other.pointerId !== pointerId) forget();
      });
      on("pointermove", (move: PointerEvent): void => {
        if (move.pointerId === pointerId) press.move({ x: move.clientX, y: move.clientY }, move.timeStamp);
      });
      on("pointercancel", (cancelled: PointerEvent): void => {
        if (cancelled.pointerId === pointerId) forget();
      });
      on("pointerup", (up: PointerEvent): void => {
        if (up.pointerId !== pointerId) return;
        stop();
        if (latest.current.isDragging()) {
          press.cancel();
          return;
        }
        if (press.up({ x: up.clientX, y: up.clientY }, up.timeStamp) !== "doubleActivate") return;
        if (touch) swallowTapClick();
        latest.current.onDouble(leafId);
      });
    },
    [latest],
  );
}

/**
 * A tap's mouse events, click and double-click come after its `pointerup`, to whatever is under the finger by then. The
 * layout has just changed, and where nothing glides (reduced motion) that is already another pane: its link, its title
 * bar, a field its `mousedown` would focus. So those of the tap that did it reach nothing, until the next press or for
 * `TAP_CLICK_MS` (how many of them come differs by browser). A click from code or the keyboard (`detail` 0) isn't a tap's.
 */
function swallowTapClick(): void {
  const listeners: AbortController = new AbortController();
  const stop = (): void => {
    listeners.abort();
    window.clearTimeout(timer);
  };
  const timer: number = window.setTimeout(stop, TAP_CLICK_MS);
  const options: AddEventListenerOptions = { capture: true, signal: listeners.signal };
  const swallow = (event: MouseEvent): void => {
    if (event.detail === 0) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  window.addEventListener("pointerdown", stop, options);
  for (const type of ["mousedown", "mouseup", "click", "dblclick"] as const) {
    window.addEventListener(type, swallow, options);
  }
}
