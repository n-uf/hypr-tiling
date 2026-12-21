import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import { SWIPE_MOUSE_EVENT, type SwipeMouseDetail } from "@n-uf/motion/browser";
import { DECIDE_PX, HOLD_TO_SELECT_MS, MIN_COMMIT_PX, decidePress, startMouseSwipe } from "./phone-view-mouse-swipe";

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

type Listener = (event: unknown) => void;

/** An element that records the library's `swipe-mouse` events it is sent. */
class FakeElement {
  isConnected = true;
  parentElement: FakeElement | null = null;
  scrollWidth = 0;
  clientWidth = 0;
  dataset: Record<string, string> = {};
  sent: SwipeMouseDetail[] = [];
  matches(): boolean {
    return false;
  }
  contains(): boolean {
    return true;
  }
  dispatchEvent(event: { type: string; detail: SwipeMouseDetail }): boolean {
    expect(event.type).toBe(SWIPE_MOUSE_EVENT);
    this.sent.push(event.detail);
    return true;
  }
}

describe("the Phone view's mouse swipe tells the library's swipe where the drag goes", (): void => {
  const listeners = new Map<string, Listener[]>();
  const scope = globalThis as unknown as Record<string, unknown>;
  let stop: () => void;
  let pane: FakeElement;
  let clock: number;

  beforeEach((): void => {
    listeners.clear();
    clock = 1000;
    scope.Element = FakeElement;
    scope.document = { documentElement: { dataset: {} } };
    scope.window = {
      addEventListener: (type: string, listener: Listener): void => void listeners.set(type, [...(listeners.get(type) ?? []), listener]),
      getSelection: () => ({ removeAllRanges: (): void => {} }),
      innerWidth: 1440,
      innerHeight: 900,
    };
    pane = new FakeElement();
    const panes = new FakeElement();
    pane.parentElement = panes;
    stop = startMouseSwipe(panes as unknown as HTMLElement);
  });
  afterEach((): void => {
    stop();
    delete scope.Element;
    delete scope.document;
    delete scope.window;
  });

  const send = (type: string, event: object): void => listeners.get(type)?.forEach((listener) => listener(event));
  const mouse = (x: number, y: number = 100, buttons: number = 1): object => ({
    pointerType: "mouse",
    button: 0,
    buttons,
    clientX: x,
    clientY: y,
    target: pane,
    timeStamp: clock,
    composedPath: () => [pane],
  });
  /** Press at `from`, then move to each x (10 ms apart), the pointer going on from there. */
  const drag = (from: number, ...to: number[]): void => {
    send("pointerdown", mouse(from));
    for (const x of to) {
      clock += 10;
      send("pointermove", mouse(x));
    }
  };
  const types = (): string[] => pane.sent.map((detail) => detail.type);

  it("starts at the press, with how old the press is, and then follows the mouse", (): void => {
    drag(500, 495, 480, 450);
    // The drag was 5 px at 10 ms (waiting), then 20 px at 20 ms: sideways, and a swipe.
    expect(pane.sent).toEqual([
      { type: "mouse-start", x: 500, y: 100, elapsed: 20 },
      { type: "mouse-move", x: 480, y: 100 },
      { type: "mouse-move", x: 450, y: 100 },
    ]);
  });

  it("ends the swipe when the button goes up at least 24 px from where it came down", (): void => {
    drag(500, 470, 400);
    clock += 10;
    send("pointerup", mouse(500 - MIN_COMMIT_PX));
    expect(types()).toEqual(["mouse-start", "mouse-move", "mouse-move", "mouse-end"]);
  });

  it("cancels it when the button goes up nearer than 24 px", (): void => {
    drag(500, 480, 490);
    send("pointerup", mouse(500 - MIN_COMMIT_PX + 1));
    expect(types()).toEqual(["mouse-start", "mouse-move", "mouse-move", "cancel"]);
  });

  it("cancels it on Escape, once, and sends nothing more for the rest of the press", (): void => {
    drag(500, 470);
    const escape = { key: "Escape", preventDefault: (): void => {}, stopImmediatePropagation: (): void => {} };
    send("keydown", escape);
    send("pointermove", mouse(300));
    send("pointerup", mouse(300));
    expect(types()).toEqual(["mouse-start", "mouse-move", "cancel"]);
  });

  it("cancels it when the window loses focus", (): void => {
    drag(500, 470);
    send("blur", { target: scope.window });
    expect(types()).toEqual(["mouse-start", "mouse-move", "cancel"]);
  });

  it("cancels it when the mouse leaves the viewport", (): void => {
    drag(500, 470);
    send("pointermove", mouse(-5));
    send("pointerup", mouse(-5));
    expect(types()).toEqual(["mouse-start", "mouse-move", "cancel"]);
  });

  it("cancels it when the mouse button was let go out of the page's sight", (): void => {
    drag(500, 470);
    send("pointermove", mouse(440, 100, 0));
    expect(types()).toEqual(["mouse-start", "mouse-move", "cancel"]);
  });

  it("sends nothing for a double click, a vertical drag or a drag after a still hold", (): void => {
    send("pointerdown", mouse(500));
    send("mousedown", { detail: 2 });
    clock += 10;
    send("pointermove", mouse(400));
    send("pointerup", mouse(400));

    drag(500);
    clock += 10;
    send("pointermove", mouse(502, 140));
    send("pointermove", mouse(300, 140));
    send("pointerup", mouse(300, 140));

    drag(500);
    clock += HOLD_TO_SELECT_MS;
    send("pointermove", mouse(400));
    send("pointerup", mouse(400));
    expect(pane.sent).toEqual([]);
  });

  it("swallows the click a swipe's press and release make, and only that one", (): void => {
    drag(500, 470);
    send("pointerup", mouse(400));
    const click = { detail: 1, preventDefault: jestFn(), stopImmediatePropagation: jestFn() };
    send("click", click);
    expect(click.preventDefault.calls).toBe(1);
    const next = { detail: 1, preventDefault: jestFn(), stopImmediatePropagation: jestFn() };
    send("click", next);
    expect(next.preventDefault.calls).toBe(0);
  });
});

/** A function that counts its calls. */
function jestFn(): { (): void; calls: number } {
  const fn = Object.assign((): void => void (fn.calls += 1), { calls: 0 });
  return fn;
}
