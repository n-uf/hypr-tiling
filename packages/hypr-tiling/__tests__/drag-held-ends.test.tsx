/**
 * @jest-environment jsdom
 *
 * A held drag ends only on one of its ends: pointerup, pointercancel, Escape, a window blur, a hidden page, or the held
 * pane leaving the layout. Escape and pointercancel always end it; a blur, a hidden page, a lost capture with the
 * button up and an idle stall with no capture end it unless a drop is seated or latched. A timer never ends a drag
 * whose root still holds pointer capture, and a lost capture with the button down is taken back (once between two
 * moves) instead of ending the drag, unless taking it back throws: the pointer is gone, so the drag ends.
 *
 * jsdom has no layout and no pointer capture: every leaf wrapper reports the rect in `GEOMETRY`, and pointer capture is
 * a set of held pointer ids on `HTMLElement.prototype`, released only when the test or the renderer releases it (as a
 * browser holds it until the release). Fake timers drive the clock and frames deterministically so CPU scheduling delays
 * never trip the idle deadline.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import type { TilingLayoutNode, TilingLeafNode, TilingTile } from "../engine/types";

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const GEOMETRY: Map<string, Box> = new Map<string, Box>();
const CONTAINER: { width: number; height: number } = { width: 1000, height: 600 };
const IDLE_MS: number = 100;
/** Comfortably past the idle deadline, a few watchdog rounds. */
const PAST_IDLE_MS: number = 400;

function boxOf(element: HTMLElement): Box | null {
  const id: string | null = element.getAttribute("data-hpt-leaf");
  return id == null ? null : (GEOMETRY.get(id) ?? null);
}

function enclosingBox(element: HTMLElement): Box | null {
  const leafElement: HTMLElement | null = element.closest<HTMLElement>("[data-hpt-leaf]");
  return leafElement == null ? null : boxOf(leafElement);
}

const STUBBED: ReadonlyArray<[keyof HTMLElement, (element: HTMLElement) => unknown]> = [
  ["offsetParent", (element: HTMLElement): unknown => element.parentElement],
  ["offsetLeft", (element: HTMLElement): unknown => boxOf(element)?.x ?? 0],
  ["offsetTop", (element: HTMLElement): unknown => boxOf(element)?.y ?? 0],
  ["offsetWidth", (element: HTMLElement): unknown => enclosingBox(element)?.width ?? CONTAINER.width],
  ["offsetHeight", (element: HTMLElement): unknown => enclosingBox(element)?.height ?? CONTAINER.height],
  ["clientWidth", (): unknown => CONTAINER.width],
  ["clientHeight", (): unknown => CONTAINER.height],
];
const originals: Array<[keyof HTMLElement, PropertyDescriptor | undefined]> = [];
let originalRect: PropertyDescriptor | undefined;

/** The pointer capture the root holds, as a browser keeps it: until a release. */
const CAPTURE: { held: Set<number>; takes: number; throws: boolean } = { held: new Set<number>(), takes: 0, throws: false };
const CAPTURE_PROTO = HTMLElement.prototype as unknown as Record<string, unknown>;

beforeAll((): void => {
  originalRect = Object.getOwnPropertyDescriptor(Element.prototype, "getBoundingClientRect");
  Object.defineProperty(Element.prototype, "getBoundingClientRect", {
    configurable: true,
    value(this: Element): DOMRect {
      const box: Box | null = this instanceof HTMLElement ? enclosingBox(this) : null;
      const x: number = box?.x ?? 0;
      const y: number = box?.y ?? 0;
      const width: number = box?.width ?? CONTAINER.width;
      const height: number = box?.height ?? CONTAINER.height;
      return { x, y, left: x, top: y, width, height, right: x + width, bottom: y + height, toJSON: (): void => undefined } as DOMRect;
    },
  });
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: (): void => undefined,
    removeEventListener: (): void => undefined,
  })) as unknown as typeof window.matchMedia;
  const globalScope = globalThis as unknown as { ResizeObserver?: unknown; PointerEvent?: typeof PointerEvent };
  if (typeof globalScope.ResizeObserver === "undefined") {
    class StubResizeObserver {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    globalScope.ResizeObserver = StubResizeObserver;
  }
  if (typeof globalScope.PointerEvent === "undefined") {
    class StubPointerEvent extends MouseEvent {
      readonly pointerId: number;
      readonly pointerType: string;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
        this.pointerType = init.pointerType ?? "mouse";
      }
    }
    globalScope.PointerEvent = StubPointerEvent as unknown as typeof PointerEvent;
  }
  if (typeof window.requestAnimationFrame !== "function") {
    window.requestAnimationFrame = (callback: FrameRequestCallback): number =>
      window.setTimeout((): void => callback(Date.now()), 0) as unknown as number;
    window.cancelAnimationFrame = (handle: number): void => window.clearTimeout(handle);
  }
  for (const [name, read] of STUBBED) {
    originals.push([name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)]);
    Object.defineProperty(HTMLElement.prototype, name, {
      configurable: true,
      get(this: HTMLElement): unknown {
        return read(this);
      },
    });
  }
  CAPTURE_PROTO.setPointerCapture = (id: number): void => {
    CAPTURE.takes += 1;
    if (CAPTURE.throws) {
      throw new DOMException("No active pointer with the given id is found.", "NotFoundError");
    }
    CAPTURE.held.add(id);
  };
  CAPTURE_PROTO.releasePointerCapture = (id: number): void => {
    CAPTURE.held.delete(id);
  };
  CAPTURE_PROTO.hasPointerCapture = (id: number): boolean => CAPTURE.held.has(id);
});

afterAll((): void => {
  if (originalRect != null) {
    Object.defineProperty(Element.prototype, "getBoundingClientRect", originalRect);
  }
  for (const [name, descriptor] of originals) {
    if (descriptor != null) {
      Object.defineProperty(HTMLElement.prototype, name, descriptor);
    }
  }
  delete CAPTURE_PROTO.setPointerCapture;
  delete CAPTURE_PROTO.releasePointerCapture;
  delete CAPTURE_PROTO.hasPointerCapture;
});

beforeEach((): void => {
  // Fake the clock, timers, and animation frames so wall-clock CPU pauses never advance `performance.now()` or fire the
  // idle watchdog early; keep microtasks and `setImmediate` real for React's async `act(...)` flush.
  jest.useFakeTimers({ doNotFake: ["nextTick", "queueMicrotask", "setImmediate", "clearImmediate"] });
});

afterEach((): void => {
  cleanup();
  GEOMETRY.clear();
  CAPTURE.held.clear();
  CAPTURE.takes = 0;
  CAPTURE.throws = false;
  jest.useRealTimers();
});

const leaf = (id: string, tileId: string): TilingLeafNode => ({ kind: "leaf", id, tileId });
const TILES: ReadonlyArray<TilingTile> = [
  { id: "a", title: "alpha" },
  { id: "b", title: "bravo" },
];
/** a | b */
const LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: leaf("A", "a"),
  second: leaf("B", "b"),
};

const wait = (ms: number): Promise<void> => jest.advanceTimersByTimeAsync(ms);

function Host(): React.ReactElement {
  const [layout, setLayout] = React.useState<TilingLayoutNode>(LAYOUT);
  return (
    <TilingRenderer
      layout={layout}
      tiles={TILES}
      config={{ gapPx: 0, minPaneSizePx: 40, handleSizePx: 0 }}
      paneIdentity="stable"
      dragPreview="indicator"
      heldLook="none"
      interaction={{
        dragRecovery: { enable: true, maxDraggingIdleMs: IDLE_MS },
        // Shorter than the idle deadline, so a held finger is picked up before the watchdog looks at the press.
        touchDrag: { longPressMs: IDLE_MS / 2 },
        customCursor: false,
        paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
      }}
      onLayoutChange={setLayout}
    />
  );
}

function pointer(
  target: EventTarget,
  type: string,
  x: number,
  y: number,
  options: { buttons?: number; pointerType?: string } = {},
): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType: options.pointerType ?? "mouse",
      button: 0,
      buttons: options.buttons ?? (type === "pointerup" ? 0 : 1),
      clientX: x,
      clientY: y,
    }),
  );
}

async function moveTo(x: number, y: number): Promise<void> {
  await act(async (): Promise<void> => {
    pointer(window, "pointermove", x, y);
    await wait(20);
  });
}

async function idle(ms: number): Promise<void> {
  await act(async (): Promise<void> => {
    await wait(ms);
  });
}

/** The root loses capture (a host took it, the root was remounted): the browser fires `lostpointercapture`. */
async function loseCapture(buttons: number): Promise<void> {
  await act(async (): Promise<void> => {
    CAPTURE.held.delete(1);
    pointer(window, "lostpointercapture", 140, 60, { buttons });
    await wait(20);
  });
}

function header(container: HTMLElement, tileId: string): HTMLElement {
  const element: HTMLElement | null = container.querySelector<HTMLElement>(`[data-hpt-leaf="${tileId}"] article header`);
  if (element == null) {
    throw new Error(`no header for ${tileId}`);
  }
  return element;
}

/** Press a's header and drag past the threshold to (140, 60), over a's own place: held, nothing seated. */
async function liftA(container: HTMLElement): Promise<void> {
  GEOMETRY.set("a", { x: 0, y: 0, width: 500, height: 600 });
  GEOMETRY.set("b", { x: 500, y: 0, width: 500, height: 600 });
  await act(async (): Promise<void> => {
    pointer(header(container, "a"), "pointerdown", 100, 20);
    await wait(5);
  });
  GEOMETRY.set("b", { x: 0, y: 0, width: 1000, height: 600 });
  await moveTo(140, 60);
}

/** The place the drag's hit holds while dragging (`data-hpt-drag-held`), or `null` once the drag is over. */
function held(container: HTMLElement): string | null {
  return container.querySelector("[data-hpt-drag-held]")?.getAttribute("data-hpt-drag-held") ?? null;
}

function lifted(container: HTMLElement): boolean {
  return container.querySelector("[data-hpt-lifted]") != null;
}

describe("a held drag outlives the idle watchdog while the root holds the pointer", (): void => {
  it("a pane held still with the button down stays held past the idle deadline, and the release ends it", async (): Promise<void> => {
    const { container } = render(<Host />);
    await liftA(container);
    expect(held(container)).toBe("home");
    expect(CAPTURE.held.has(1)).toBe(true);
    await idle(PAST_IDLE_MS);
    expect(held(container)).toBe("home");
    expect(lifted(container)).toBe(true);
    await act(async (): Promise<void> => {
      pointer(window, "pointerup", 140, 60);
      await wait(20);
    });
    expect(held(container)).toBeNull();
    expect(lifted(container)).toBe(false);
  });

  it("a drag whose root no longer holds the pointer (its release was lost) still ends after the idle deadline", async (): Promise<void> => {
    const { container } = render(<Host />);
    await liftA(container);
    CAPTURE.held.delete(1);
    await idle(PAST_IDLE_MS);
    expect(held(container)).toBeNull();
    expect(lifted(container)).toBe(false);
  });

  it("a seated drop is not reverted by the idle watchdog, and the watchdog still ends the drag once nothing is seated", async (): Promise<void> => {
    const { container } = render(<Host />);
    await liftA(container);
    await moveTo(750, 300);
    const seat: string | null = held(container);
    expect(seat).not.toBeNull();
    expect(seat).not.toBe("home");
    expect(seat).not.toBe("none");
    // The root lost the pointer without an event: only the seat keeps the drag.
    CAPTURE.held.delete(1);
    await idle(PAST_IDLE_MS);
    expect(held(container)).toBe(seat);
    // Back over its own place, nothing is seated: the next expiry ends it.
    await moveTo(140, 60);
    expect(held(container)).toBe("home");
    await idle(PAST_IDLE_MS);
    expect(held(container)).toBeNull();
  });
});

describe("a lost pointer capture with the button down is taken back, not an end", (): void => {
  it("a lost capture with the button down keeps the drag and the root holds the pointer again", async (): Promise<void> => {
    const { container } = render(<Host />);
    await liftA(container);
    await loseCapture(1);
    expect(held(container)).toBe("home");
    expect(lifted(container)).toBe(true);
    expect(CAPTURE.held.has(1)).toBe(true);
  });

  it("a lost capture while the root still holds the pointer is ignored: no end, no second capture", async (): Promise<void> => {
    const { container } = render(<Host />);
    await liftA(container);
    const takes: number = CAPTURE.takes;
    await act(async (): Promise<void> => {
      pointer(window, "lostpointercapture", 140, 60, { buttons: 1 });
      await wait(20);
    });
    expect(held(container)).toBe("home");
    expect(CAPTURE.takes).toBe(takes);
  });

  it("a host that takes the pointer back again before any move: the drag ends on the second loss", async (): Promise<void> => {
    const { container } = render(<Host />);
    await liftA(container);
    await loseCapture(1);
    expect(held(container)).toBe("home");
    await loseCapture(1);
    expect(held(container)).toBeNull();
    expect(lifted(container)).toBe(false);
  });

  it("a move between two losses lets the root take the pointer back each time", async (): Promise<void> => {
    const { container } = render(<Host />);
    await liftA(container);
    await loseCapture(1);
    await moveTo(150, 70);
    await loseCapture(1);
    expect(held(container)).toBe("home");
    expect(CAPTURE.held.has(1)).toBe(true);
  });

  it("taking the pointer back throws (it is no longer active): the drag ends, even over a seated drop", async (): Promise<void> => {
    const { container } = render(<Host />);
    await liftA(container);
    await moveTo(750, 300);
    expect(held(container)).not.toBe("home");
    CAPTURE.throws = true;
    await loseCapture(1);
    expect(held(container)).toBeNull();
    expect(lifted(container)).toBe(false);
  });

  it("a lost capture with the button up and nothing seated ends the drag", async (): Promise<void> => {
    const { container } = render(<Host />);
    await liftA(container);
    await loseCapture(0);
    expect(held(container)).toBeNull();
  });

  it("Escape with the button down ends the drag, and a capture lost in its wake is not taken back", async (): Promise<void> => {
    const { container } = render(<Host />);
    await liftA(container);
    const takes: number = CAPTURE.takes;
    await act(async (): Promise<void> => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      // The settle's release races the input layer's teardown.
      CAPTURE.held.delete(1);
      pointer(window, "lostpointercapture", 140, 60, { buttons: 1 });
      await wait(20);
    });
    await idle(40);
    expect(held(container)).toBeNull();
    expect(CAPTURE.held.has(1)).toBe(false);
    expect(CAPTURE.takes).toBe(takes);
  });
});

describe("touch: a pointercancel stays an end", (): void => {
  it("a touch drag cancelled by the browser (a pan) ends, and the idle watchdog never keeps it alive", async (): Promise<void> => {
    GEOMETRY.set("a", { x: 0, y: 0, width: 500, height: 600 });
    GEOMETRY.set("b", { x: 500, y: 0, width: 500, height: 600 });
    const { container } = render(<Host />);
    await act(async (): Promise<void> => {
      pointer(header(container, "a"), "pointerdown", 100, 20, { pointerType: "touch" });
      await wait(IDLE_MS / 2 + 20);
    });
    expect(held(container)).not.toBeNull();
    expect(CAPTURE.held.has(1)).toBe(true);
    await act(async (): Promise<void> => {
      // The browser keeps nothing after a pointercancel; here the root still claims the pointer, so the watchdog
      // would re-arm if anything kept the drag going.
      pointer(window, "pointercancel", 100, 20, { pointerType: "touch" });
      await wait(20);
    });
    expect(held(container)).toBeNull();
    await idle(PAST_IDLE_MS);
    expect(held(container)).toBeNull();
    expect(lifted(container)).toBe(false);
  });
});
