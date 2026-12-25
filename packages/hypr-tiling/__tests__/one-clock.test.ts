/**
 * @jest-environment jsdom
 *
 * One clock: every frame and timer the renderer runs comes from the one `ClockPort` its frame loop is made on. Motion's
 * `createBrowserClock` is replaced by a fake clock here, and the window's `requestAnimationFrame` and `setTimeout` are
 * watched: the drag's coalesced samples, the long press, the spring-load dwell, the idle watchdog and the unpainted
 * arrival all run when the fake clock moves, only then, and never ask the window for anything.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render, type RenderResult } from "@testing-library/react";
import type * as MotionBrowser from "@n-uf/motion/browser";
import { createFakeClock, type FakeClock } from "@n-uf/motion/clock";
import type * as FrameLoopModule from "../engine/frame-loop";

/** One clock for the file: the leaf motion's loop is made once and shared by every renderer. */
const mockClock: FakeClock = createFakeClock({ now: 1000 });

jest.mock("@n-uf/motion/browser", () => ({
  ...jest.requireActual<typeof MotionBrowser>("@n-uf/motion/browser"),
  createBrowserClock: (): FakeClock => mockClock,
}));

/** How many frame loops were made (a passthrough). */
const mockMade: { loops: number } = { loops: 0 };

jest.mock("../engine/frame-loop", () => {
  const actual: typeof FrameLoopModule = jest.requireActual<typeof FrameLoopModule>("../engine/frame-loop");
  return {
    ...actual,
    createTilingFrameLoop: (...args: Parameters<typeof actual.createTilingFrameLoop>): TilingFrameLoop => {
      mockMade.loops += 1;
      return actual.createTilingFrameLoop(...args);
    },
  };
});

import { createTilingFrameLoop, type TilingFrameLoop } from "../engine/frame-loop";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import { TilingRenderer } from "../react/tiling-renderer";
import type {
  TilingClientPoint,
  TilingExternalDragHover,
  TilingInteractionCapabilities,
  TilingLeafNode,
  TilingTile,
} from "../react/types";
import { createUnpaintedArrival, type UnpaintedArrival } from "../react/unpainted-arrival";

const DWELL_MS: number = 300;
const LONG_PRESS_MS: number = 220;
const IDLE_MS: number = 1000;

const TILES: ReadonlyArray<TilingTile> = ["a", "b", "c"].map((id): TilingTile => ({ id, title: id }));
const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id: `leaf:${id}`, tileId: id });
/** main: a | b      ops: c */
const SET: TilingWorkspaceSet = {
  workspaces: [
    { id: "main", name: "Main", layout: { kind: "split", id: "root", axis: "horizontal", ratio: 0.5, first: leaf("a"), second: leaf("b") } },
    { id: "ops", name: "Ops", layout: leaf("c") },
  ],
  activeId: "main",
};

/** The `ops` tab, above the panes (y <= 30). */
const OPS_TAB: TilingClientPoint = { x: 320, y: 24 };
const hoverAt = (point: TilingClientPoint): TilingExternalDragHover | null =>
  point.y <= 30 ? { kind: "workspace-tab", targetId: "tab:ops", workspaceId: "ops", point } : null;

/** What the renderer asked the window for since the test began. */
const strays: string[] = [];
/** The points the drag's samples were read at: the renderer resolves the external hover once per sample it reads. */
const read: TilingClientPoint[] = [];

beforeAll((): void => {
  const scope = globalThis as unknown as { ResizeObserver?: unknown; PointerEvent?: typeof PointerEvent };
  scope.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  if (typeof scope.PointerEvent === "undefined") {
    class StubPointerEvent extends MouseEvent {
      readonly pointerId: number;
      readonly pointerType: string;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
        this.pointerType = init.pointerType ?? "mouse";
      }
    }
    scope.PointerEvent = StubPointerEvent as unknown as typeof PointerEvent;
  }
  HTMLElement.prototype.getBoundingClientRect = (): DOMRect => new DOMRect(10, 40, 200, 150);
});

beforeEach((): void => {
  strays.length = 0;
  read.length = 0;
  jest.spyOn(window, "requestAnimationFrame").mockImplementation((): number => strays.push("requestAnimationFrame"));
  jest.spyOn(window, "setTimeout").mockImplementation(((): number => strays.push("setTimeout")) as unknown as typeof window.setTimeout);
});

afterEach((): void => {
  cleanup();
  jest.restoreAllMocks();
  // Nothing of a renderer outlives it on the clock either.
  expect([mockClock.pendingFrames, mockClock.pendingTimers]).toEqual([0, 0]);
  expect(strays).toEqual([]);
});

function Host({ interaction }: { readonly interaction?: TilingInteractionCapabilities }): React.ReactElement {
  const [set, setSet] = React.useState<TilingWorkspaceSet>(SET);
  return React.createElement(
    "div",
    { "data-active": set.activeId },
    React.createElement(TilingRenderer, {
      workspaces: set,
      onWorkspacesChange: setSet,
      tiles: TILES,
      config: { gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 },
      interaction: { dragRecovery: { enable: false }, touchDrag: { longPressMs: LONG_PRESS_MS }, ...interaction },
      resolveExternalDragHover: (point: TilingClientPoint): TilingExternalDragHover | null => {
        read.push({ x: point.x, y: point.y });
        return hoverAt(point);
      },
    }),
  );
}

function mount(interaction?: TilingInteractionCapabilities, strict: boolean = false): RenderResult {
  const host: React.ReactElement = React.createElement(Host, { interaction });
  const view: RenderResult = render(strict ? React.createElement(React.StrictMode, null, host) : host);
  frames(2);
  return view;
}

function frames(count: number = 1): void {
  act((): void => void mockClock.frames(count));
}

function tick(ms: number): void {
  act((): void => mockClock.tick(ms));
}

function pointer(type: string, at: TilingClientPoint, pointerType: string = "mouse", target: EventTarget = window): void {
  act((): void => {
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType,
        button: 0,
        buttons: type === "pointerup" ? 0 : 1,
        clientX: at.x,
        clientY: at.y,
      }),
    );
  });
}

function press(view: RenderResult, pointerType: string = "mouse"): void {
  pointer("pointerdown", { x: 20, y: 60 }, pointerType, view.container.querySelector('article[data-leaf-id="leaf:a"] header')!);
}

/** Presses pane a's title bar and drags it past the pickup threshold. */
function lift(view: RenderResult): void {
  press(view);
  pointer("pointermove", { x: 60, y: 100 });
  frames(2);
  expect(isHeld()).toBe(true);
  read.length = 0;
}

const isHeld = (): boolean => document.querySelector("[data-hpt-lifted] [data-hpt-leaf]") != null;
const activeId = (view: RenderResult): string | null => view.container.querySelector("[data-active]")!.getAttribute("data-active");

describe("the renderer runs on the one injected clock", (): void => {
  it("a workspace set and the tree in it share one frame loop", (): void => {
    mockMade.loops = 0;
    mount();
    expect(mockMade.loops).toBe(1);
  });

  for (const strict of [false, true]) {
    it(`a burst of moves is read once, at the latest point, when the clock's frame runs${strict ? " (StrictMode)" : ""}`, (): void => {
      const view = mount(undefined, strict);
      lift(view);
      for (let x = 61; x <= 65; x++) pointer("pointermove", { x, y: 100 });
      tick(500);
      expect(read).toEqual([]);
      frames();
      expect(read).toEqual([{ x: 65, y: 100 }]);
      frames(3);
      expect(read).toHaveLength(1);
    });
  }

  it("a release drops the move still waiting for its frame: only the release's own point is read", (): void => {
    const view = mount();
    lift(view);
    pointer("pointermove", { x: 90, y: 110 });
    pointer("pointerup", { x: 70, y: 105 });
    frames(3);
    expect(read).toEqual([{ x: 70, y: 105 }]);
  });

  it("a long press picks the pane up when the clock has run its time, not before, and spends the move waiting for its frame", (): void => {
    const view = mount();
    press(view, "touch");
    tick(LONG_PRESS_MS - 1);
    pointer("pointermove", { x: 21, y: 61 }, "touch");
    expect(isHeld()).toBe(false);
    tick(1);
    expect(isHeld()).toBe(true);
    // The move was read with the press: no later frame reads it again.
    read.length = 0;
    frames(3);
    expect(read).toEqual([]);
  });

  it("a long press reads the move still waiting for its frame first: a finger that has left is a scroll, not a hold", (): void => {
    const view = mount();
    press(view, "touch");
    tick(LONG_PRESS_MS - 1);
    pointer("pointermove", { x: 20, y: 120 }, "touch");
    tick(1);
    frames(3);
    expect(isHeld()).toBe(false);
  });

  it("a held pane parked on a workspace tab springs there when the clock has run the dwell, not before", (): void => {
    const view = mount({ workspaces: { springLoad: { dwellMs: DWELL_MS } } });
    lift(view);
    pointer("pointermove", OPS_TAB);
    frames(1);
    tick(DWELL_MS - 1);
    expect(activeId(view)).toBe("main");
    tick(1);
    expect(activeId(view)).toBe("ops");
  });

  it("the watchdog ends a drag that lost its pointer when the clock has run the idle time, not before", (): void => {
    const view = mount({ dragRecovery: { enable: true, maxDraggingIdleMs: IDLE_MS } });
    lift(view);
    // Off the panes, so no drop is seated.
    pointer("pointermove", OPS_TAB);
    frames(1);
    tick(IDLE_MS - 1);
    expect(isHeld()).toBe(true);
    tick(1);
    expect(isHeld()).toBe(false);
  });

  it("an unmount in mid-drag leaves nothing on the clock", (): void => {
    const view = mount({ dragRecovery: { enable: true, maxDraggingIdleMs: IDLE_MS }, workspaces: { springLoad: { dwellMs: DWELL_MS } } });
    lift(view);
    pointer("pointermove", OPS_TAB);
    frames(1);
    pointer("pointermove", { x: OPS_TAB.x + 1, y: OPS_TAB.y });
    expect(mockClock.pendingFrames).toBeGreaterThan(0);
    // The dwell and the watchdog.
    expect(mockClock.pendingTimers).toBeGreaterThanOrEqual(2);
    view.unmount();
    expect([mockClock.pendingFrames, mockClock.pendingTimers]).toEqual([0, 0]);
  });
});

describe("the unpainted arrival on the frame loop", (): void => {
  const make = (): { loop: TilingFrameLoop; arrival: UnpaintedArrival } => {
    const loop: TilingFrameLoop = createTilingFrameLoop(mockClock);
    return { loop, arrival: createUnpaintedArrival(loop) };
  };

  it("opens at the arrival, and closes at the clock's next frame", (): void => {
    const { arrival } = make();
    expect(arrival.isOpen()).toBe(false);
    arrival.begin();
    arrival.begin();
    expect([arrival.isOpen(), mockClock.pendingFrames]).toEqual([true, 1]);
    mockClock.tick(500);
    expect(arrival.isOpen()).toBe(true);
    mockClock.frame();
    expect(arrival.isOpen()).toBe(false);
  });

  it("begun inside a frame of the loop, it stays open through that frame", (): void => {
    const { loop, arrival } = make();
    loop.requestFrame((): void => arrival.begin());
    mockClock.frame();
    expect(arrival.isOpen()).toBe(true);
    mockClock.frame();
    expect(arrival.isOpen()).toBe(false);
  });

  it("disposed, it is closed and its frame is given back", (): void => {
    const { arrival } = make();
    arrival.begin();
    arrival.dispose();
    expect([arrival.isOpen(), mockClock.pendingFrames]).toEqual([false, 0]);
  });
});
