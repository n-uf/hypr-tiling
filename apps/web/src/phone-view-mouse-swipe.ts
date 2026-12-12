// The Phone view's mouse: a sideways drag in the phone frame swipes as a finger does on a phone.
//
// The library takes a swipe from touch events and a mouse sends none, so while the Phone view is on this sends
// touchstart, touchmove and touchend to what was pressed, as a browser's device mode does. The library does the
// rest: the same folds, workspaces, thresholds and flicks as under a finger.
//
// A drag in text can also mean "select this", so the first few pixels decide (`decidePress`):
// - straight away and mostly sideways: a swipe. Nothing is selected and nothing is clicked at its end.
// - up, down or slantwise, or after holding still for half a second: the browser's own drag, which selects text.
// Left alone from the press on: the second press of a double click (it selects words), a press with a key held, and
// a press on a title bar, a divider, a field or anything that scrolls sideways itself (code).
import * as React from "react";

/** How far the mouse goes before the drag is a swipe or the browser's. */
export const DECIDE_PX = 8;
/** A press held still this long selects text, whichever way it then goes. */
export const HOLD_TO_SELECT_MS = 500;

export type PressDecision = "wait" | "swipe" | "browser";

/** What a press has become, from how far the mouse went and how long it was held before that. */
export function decidePress({ dx, dy, heldMs }: { dx: number; dy: number; heldMs: number }): PressDecision {
  if (Math.hypot(dx, dy) < DECIDE_PX) return "wait";
  if (heldMs >= HOLD_TO_SELECT_MS) return "browser";
  // The library's own measure of "sideways", so what starts here it takes.
  return Math.abs(dx) > 2 * Math.abs(dy) ? "swipe" : "browser";
}

const OWN_DRAG: string = [
  ".cursor-grab", // a pane's title bar, in every skin
  "[role='separator']",
  "[role='tablist']",
  "input",
  "textarea",
  "select",
  "[contenteditable]",
].join(", ");

function scrollsSideways(element: Element): boolean {
  return element.scrollWidth > element.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(element).overflowX);
}

/** Whether a drag that starts on `target` is already something else's. */
function dragIsTaken(target: Element, frame: Element): boolean {
  if (target.closest(OWN_DRAG) != null) return true;
  for (let node: Element | null = target; node != null && node !== frame; node = node.parentElement) {
    if (scrollsSideways(node)) return true;
  }
  return false;
}

type TouchType = "touchstart" | "touchmove" | "touchend" | "touchcancel";

interface Press {
  readonly x: number;
  readonly y: number;
  readonly at: number;
  /** What was pressed and everything around it: where the finger's events go, though the first of them may leave the page. */
  readonly path: ReadonlyArray<EventTarget>;
  swiping: boolean;
}

/**
 * Sends a finger's event. A plain `Event` with the touch fields, in every browser: desktop Safari and Firefox have no
 * `TouchEvent` to construct, and listeners read only these fields.
 */
function sendTouch(type: TouchType, press: Press, x: number, y: number): void {
  const target: EventTarget | undefined = press.path.find((node) => node instanceof Element && node.isConnected);
  if (target == null) return;
  const point = { identifier: 1, target, clientX: x, clientY: y, pageX: x + window.scrollX, pageY: y + window.scrollY, screenX: x, screenY: y };
  const down = type === "touchstart" || type === "touchmove" ? [point] : [];
  const event: Event = new Event(type, { bubbles: true, cancelable: true, composed: true });
  target.dispatchEvent(Object.assign(event, { touches: down, targetTouches: down, changedTouches: [point] }));
}

/** Turns sideways mouse drags in `frame` into a finger's swipes, until the returned function is called. */
export function startMouseSwipe(frame: HTMLElement): () => void {
  const listeners: AbortController = new AbortController();
  const on = <K extends keyof WindowEventMap>(type: K, listener: (event: WindowEventMap[K]) => void): void =>
    window.addEventListener(type, listener, { capture: true, signal: listeners.signal });

  let press: Press | null = null;
  // The click the browser makes of a swipe's press and release.
  let swallowClick: boolean = false;

  const finish = (type: "touchend" | "touchcancel", x: number, y: number): void => {
    const ended: Press | null = press;
    press = null;
    if (ended?.swiping !== true) return;
    delete frame.dataset.mouseSwiping;
    sendTouch(type, ended, x, y);
  };
  const cancel = (): void => {
    if (press != null) finish("touchcancel", press.x, press.y);
  };

  on("pointerdown", (event) => {
    cancel();
    swallowClick = false;
    if (event.pointerType !== "mouse" || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const target: EventTarget | null = event.target;
    if (!(target instanceof Element) || !frame.contains(target) || dragIsTaken(target, frame)) return;
    press = { x: event.clientX, y: event.clientY, at: event.timeStamp, path: event.composedPath(), swiping: false };
  });
  on("mousedown", (event) => {
    if (event.detail > 1) press = null;
  });
  on("pointermove", (event) => {
    if (press == null || event.pointerType !== "mouse") return;
    const { clientX: x, clientY: y } = event;
    const left: boolean = x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight;
    // No button down: it was released where the page couldn't see it.
    if (left || (event.buttons & 1) === 0) {
      // The release may still come as a click on the page.
      swallowClick = press.swiping;
      cancel();
      return;
    }
    if (!press.swiping) {
      const decision: PressDecision = decidePress({ dx: x - press.x, dy: y - press.y, heldMs: event.timeStamp - press.at });
      if (decision === "wait") return;
      if (decision === "browser") {
        press = null;
        return;
      }
      press.swiping = true;
      frame.dataset.mouseSwiping = "";
      // The few letters the browser selected on the way here.
      window.getSelection()?.removeAllRanges();
      sendTouch("touchstart", press, press.x, press.y);
    }
    sendTouch("touchmove", press, x, y);
  });
  on("pointerup", (event) => {
    if (press == null || event.pointerType !== "mouse" || event.button !== 0) return;
    swallowClick = press.swiping;
    finish("touchend", event.clientX, event.clientY);
  });
  on("pointercancel", cancel);
  on("blur", (event) => {
    if (event.target === window) cancel();
  });
  on("keydown", (event) => {
    if (event.key !== "Escape" || press?.swiping !== true) return;
    // This Escape is the swipe's, not the maximized pane's.
    event.preventDefault();
    event.stopImmediatePropagation();
    swallowClick = true;
    cancel();
  });
  on("click", (event) => {
    // A click from the keyboard has no count.
    if (!swallowClick || event.detail === 0) return;
    swallowClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  });
  // A link is dragged to other windows by default, which would take the mouse away from the swipe.
  on("dragstart", (event) => {
    if (press != null) event.preventDefault();
  });
  on("selectstart", (event) => {
    if (press?.swiping === true) event.preventDefault();
  });

  frame.dataset.mouseSwipe = "";
  return (): void => {
    cancel();
    listeners.abort();
    delete frame.dataset.mouseSwipe;
  };
}

/** {@link startMouseSwipe} on the frame while `enabled`. */
export function useMouseSwipe(frameRef: React.RefObject<HTMLElement | null>, enabled: boolean): void {
  React.useEffect((): (() => void) | undefined => {
    const frame: HTMLElement | null = frameRef.current;
    return enabled && frame != null ? startMouseSwipe(frame) : undefined;
  }, [frameRef, enabled]);
}
