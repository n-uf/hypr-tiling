// The Phone view's mouse: a sideways drag over the frame's panes swipes as a finger does on a phone.
//
// The library takes a swipe from touch events and a mouse sends none, so while the Phone view is on this sends
// touchstart, touchmove and touchend to what was pressed, as a browser's device mode does. The library does the
// rest: the same folds, workspaces, thresholds and flicks as under a finger.
//
// A drag in text can also mean "select this", so its first few pixels decide (`decidePress`):
// - mostly sideways: a swipe. Nothing is selected and nothing is clicked at its end.
// - up, down or slantwise, or any way once the press is half a second old: the browser's own drag, which selects text.
// Left alone from the press on: the second press of a double click (it selects words), a press with a key held, and
// a press on a title bar, a divider, a field, code or anything else that scrolls sideways itself.
import * as React from "react";

/** How far the mouse goes before the drag is a swipe or the browser's; the Phone view's panes follow from there too. */
export const DECIDE_PX = 8;
/** A swipe let go nearer its start than this goes back, however fast: where a phone's swipe starts. */
const LEAST_SWIPE_PX = 24;
/** A press this old before it has gone {@link DECIDE_PX} selects text, whichever way it goes. */
export const HOLD_TO_SELECT_MS = 500;

export type PressDecision = "wait" | "swipe" | "browser";

/** What a press has become, from how far the mouse went and how old the press is. */
export function decidePress({ dx, dy, heldMs }: { dx: number; dy: number; heldMs: number }): PressDecision {
  if (Math.hypot(dx, dy) < DECIDE_PX) return "wait";
  if (heldMs >= HOLD_TO_SELECT_MS) return "browser";
  // Mirrors the library's measure of "sideways" (it exports none), so what starts here it takes.
  return Math.abs(dx) > 2 * Math.abs(dy) ? "swipe" : "browser";
}

const OWN_DRAG: string = [
  ".cursor-grab", // a pane's title bar, in every skin
  "[role='separator']",
  "[role='tablist']",
  "input",
  "textarea",
  "select",
  "pre",
  "[contenteditable]",
].join(", ");

function scrollsSideways(element: Element): boolean {
  return element.scrollWidth > element.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(element).overflowX);
}

/** Whether a drag that starts on `target` is already something else's. */
function dragIsTaken(target: Element, panes: Element): boolean {
  for (let node: Element | null = target; node != null && node !== panes; node = node.parentElement) {
    if (node.matches(OWN_DRAG) || scrollsSideways(node)) return true;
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
  /** "spent": its swipe was cancelled and the button is still down, so it still selects and clicks nothing. */
  phase: "undecided" | "swiping" | "spent";
}

/**
 * Sends a finger's event. A plain `Event` with the touch fields, in every browser: desktop Safari and Firefox have no
 * `TouchEvent` to construct, and the library's listeners read only these fields.
 */
function sendTouch(type: TouchType, press: Press, x: number, y: number): void {
  const target: EventTarget | undefined = press.path.find((node) => node instanceof Element && node.isConnected);
  if (target == null) return;
  const point = { identifier: 1, target, clientX: x, clientY: y, pageX: x + window.scrollX, pageY: y + window.scrollY, screenX: x, screenY: y };
  const down = type === "touchstart" || type === "touchmove" ? [point] : [];
  const event: Event = new Event(type, { bubbles: true, cancelable: true, composed: true });
  target.dispatchEvent(Object.assign(event, { touches: down, targetTouches: down, changedTouches: [point] }));
}

/** Turns sideways mouse drags over `panes` into a finger's swipes, until the returned function is called. */
export function startMouseSwipe(panes: HTMLElement): () => void {
  const listeners: AbortController = new AbortController();
  const on = <K extends keyof WindowEventMap>(type: K, listener: (event: WindowEventMap[K]) => void): void =>
    window.addEventListener(type, listener, { capture: true, signal: listeners.signal });

  // On the root, not the panes: a long swipe leaves them, and must not select the words beside the frame.
  const marks: DOMStringMap = document.documentElement.dataset;
  let press: Press | null = null;
  // The click the browser makes of a swipe's press and release.
  let swallowClick: boolean = false;

  /** The swipe goes back; the press selects and clicks nothing more until the button is up. */
  const cancel = (): void => {
    if (press?.phase === "swiping") {
      press.phase = "spent";
      sendTouch("touchcancel", press, press.x, press.y);
    } else if (press?.phase === "undecided") press = null;
  };
  /** The button is up: where, or `null` when that was out of the page's sight. */
  const release = (at: { readonly x: number; readonly y: number } | null): void => {
    const released: Press | null = press;
    if (released?.phase === "swiping" && (at == null || Math.abs(at.x - released.x) < LEAST_SWIPE_PX)) cancel();
    press = null;
    delete marks.mouseSwiping;
    swallowClick = released != null && released.phase !== "undecided";
    if (released?.phase === "swiping" && at != null) sendTouch("touchend", released, at.x, at.y);
  };

  on("pointerdown", (event) => {
    release(null);
    swallowClick = false;
    if (event.pointerType !== "mouse" || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const target: EventTarget | null = event.target;
    if (!(target instanceof Element) || !panes.contains(target) || dragIsTaken(target, panes)) return;
    press = { x: event.clientX, y: event.clientY, at: event.timeStamp, path: event.composedPath(), phase: "undecided" };
  });
  on("mousedown", (event) => {
    if (event.detail > 1) press = null;
  });
  on("pointermove", (event) => {
    if (press == null || event.pointerType !== "mouse") return;
    if ((event.buttons & 1) === 0) {
      release(null);
      return;
    }
    const { clientX: x, clientY: y } = event;
    if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) cancel();
    if (press?.phase === "undecided") {
      const decision: PressDecision = decidePress({ dx: x - press.x, dy: y - press.y, heldMs: event.timeStamp - press.at });
      if (decision === "wait") return;
      if (decision === "browser") {
        press = null;
        return;
      }
      press.phase = "swiping";
      marks.mouseSwiping = "";
      sendTouch("touchstart", press, press.x, press.y);
    }
    if (press == null) return;
    // The browser began to select at the press.
    window.getSelection()?.removeAllRanges();
    if (press.phase === "swiping") sendTouch("touchmove", press, x, y);
  });
  on("pointerup", (event) => {
    if (press != null && event.pointerType === "mouse" && event.button === 0) release({ x: event.clientX, y: event.clientY });
  });
  on("pointercancel", () => release(null));
  on("blur", (event) => {
    if (event.target === window) cancel();
  });
  on("keydown", (event) => {
    if (event.key !== "Escape" || press?.phase !== "swiping") return;
    // This Escape is the swipe's, not the maximized pane's.
    event.preventDefault();
    event.stopImmediatePropagation();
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
    if (press != null && press.phase !== "undecided") event.preventDefault();
  });

  panes.dataset.mouseSwipe = "";
  return (): void => {
    release(null);
    listeners.abort();
    delete panes.dataset.mouseSwipe;
  };
}

/** {@link startMouseSwipe} on the panes while `enabled`. */
export function useMouseSwipe(panesRef: React.RefObject<HTMLElement | null>, enabled: boolean): void {
  React.useEffect((): (() => void) | undefined => {
    const panes: HTMLElement | null = panesRef.current;
    return enabled && panes != null ? startMouseSwipe(panes) : undefined;
  }, [panesRef, enabled]);
}
