import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { DECIDE_PX, HOLD_TO_SELECT_MS, decidePress, startMouseSwipe } from "./phone-view-mouse-swipe";

describe("what a mouse press on the Phone view's panes becomes", (): void => {
  it("waits until the mouse has gone far enough to tell", (): void => {
    expect(decidePress({ dx: DECIDE_PX - 1, dy: 0, heldMs: 50 })).toBe("wait");
    expect(decidePress({ dx: 0, dy: 0, heldMs: HOLD_TO_SELECT_MS * 2 })).toBe("wait");
  });

  it("swipes on a sideways drag, either way", (): void => {
    expect(decidePress({ dx: 20, dy: 4, heldMs: 50 })).toBe("swipe");
    expect(decidePress({ dx: -20, dy: -4, heldMs: 50 })).toBe("swipe");
  });

  it("leaves a vertical or slanting drag to the browser, which selects text", (): void => {
    expect(decidePress({ dx: 2, dy: 20, heldMs: 50 })).toBe("browser");
    expect(decidePress({ dx: 20, dy: 10, heldMs: 50 })).toBe("browser");
  });

  it("leaves a drag after a still hold to the browser, sideways too", (): void => {
    expect(decidePress({ dx: 20, dy: 0, heldMs: HOLD_TO_SELECT_MS })).toBe("browser");
  });
});

// The library (@n-uf/motion's paged swipe) commits a swipe whose peak speed reaches this, however short.
const COMMIT_VELOCITY_PX_PER_MS = 0.6;

type Listener = (event: unknown) => void;

/** An element that records the finger's events it is sent. */
class FakeElement {
  isConnected = true;
  parentElement: FakeElement | null = null;
  scrollWidth = 0;
  clientWidth = 0;
  dataset: Record<string, string> = {};
  touches: Array<{ type: string; at: number; x: number }> = [];
  matches(): boolean {
    return false;
  }
  contains(): boolean {
    return true;
  }
  dispatchEvent(event: { type: string; changedTouches: Array<{ clientX: number }> }): boolean {
    this.touches.push({ type: event.type, at: performance.now(), x: event.changedTouches[0]?.clientX ?? NaN });
    return true;
  }
}

describe("the Phone view's mouse swipe: how fast the pane seems to move", (): void => {
  const listeners = new Map<string, Listener[]>();
  const scope = globalThis as unknown as Record<string, unknown>;

  beforeEach((): void => {
    jest.useFakeTimers();
    listeners.clear();
    scope.Element = FakeElement;
    scope.document = { documentElement: { dataset: {} } };
    scope.window = {
      addEventListener: (type: string, listener: Listener): void => void listeners.set(type, [...(listeners.get(type) ?? []), listener]),
      setTimeout: (fn: () => void, ms: number): number => setTimeout(fn, ms) as unknown as number,
      clearTimeout: (id: number): void => clearTimeout(id),
      matchMedia: () => ({ matches: false }),
      getSelection: () => ({ removeAllRanges: (): void => {} }),
      innerWidth: 1440,
      innerHeight: 900,
      scrollX: 0,
      scrollY: 0,
    };
  });
  afterEach((): void => {
    jest.useRealTimers();
    delete scope.Element;
    delete scope.document;
    delete scope.window;
  });

  const send = (type: string, event: object): void => listeners.get(type)?.forEach((listener) => listener(event));

  it("never moves the pane at a flick's speed because a catch-up step and a mouse step come a millisecond apart", (): void => {
    const pane = new FakeElement();
    const panes = new FakeElement();
    pane.parentElement = panes;
    startMouseSwipe(panes as unknown as HTMLElement);
    const mouse = (x: number): object => ({ pointerType: "mouse", button: 0, buttons: 1, clientX: x, clientY: 100, target: pane, timeStamp: performance.now(), composedPath: () => [pane] });
    send("pointerdown", mouse(0));
    // The mouse goes 10 px at once: the swipe starts, and the pane has 10 px to make up over 80 ms.
    jest.advanceTimersByTime(10);
    send("pointermove", mouse(10));
    // Nothing moves for 40 ms: the catch-up's own step comes (a timer). A mouse step lands 0.8 ms after it, as a busy page lets happen.
    jest.advanceTimersByTime(40);
    jest.advanceTimersByTime(0.8);
    send("pointermove", mouse(11));
    jest.advanceTimersByTime(100);
    send("pointerup", mouse(11));
    const moves = pane.touches.filter((touch) => touch.type === "touchmove").slice(3); // after the start's out-and-back
    const speeds = moves.slice(1).map((move, i) => Math.abs(move.x - moves[i]!.x) / Math.max(move.at - moves[i]!.at, 0.01));
    expect(moves.length).toBeGreaterThan(2);
    expect(Math.max(...speeds)).toBeLessThan(COMMIT_VELOCITY_PX_PER_MS);
  });
});
