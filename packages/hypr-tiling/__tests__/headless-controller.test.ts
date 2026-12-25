/**
 * The headless controller (`engine/headless/controller.ts`) with no DOM: a scripted view, motion's fake clock, and
 * points for a pointer. One clock drives it, a snapshot keeps its unchanged parts, every end of a gesture leaves it idle
 * with no frame or timer behind, a release commits what the last frame showed, and commands, fits and resets report.
 */
import { describe, expect, it, jest } from "@jest/globals";
import { createFakeClock, type FakeClock } from "@n-uf/motion/clock";
import { createTilingFrameLoop } from "../engine/frame-loop";
import { createTilingController } from "../engine/headless/controller";
import type {
  TilingController,
  TilingControllerInputs,
  TilingHandle,
  TilingInterruption,
  TilingPointerInput,
  TilingSeat,
  TilingSnapshot,
  TilingViewPort,
  TilingViewSize,
} from "../engine/headless/types";
import type { TilingKeyboardEventLike, TilingLayoutNode, TilingLeafNode, TilingPaneShortEvent, TilingSplitNode } from "../engine/types";

const CONFIG = { gapPx: 6, minPaneSizePx: 60, handleSizePx: 4 };
const SIZE: TilingViewSize = { width: 1000, height: 600 };
/** Where the viewport lies on the page: pointer input is given in page points. */
const ORIGIN = { x: 40, y: 20 };

const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: `tile-${id}` });
const split = (id: string, axis: "horizontal" | "vertical", first: TilingLayoutNode, second: TilingLayoutNode, ratio = 0.5): TilingSplitNode => ({
  kind: "split",
  id,
  axis,
  ratio,
  first,
  second,
});
/** a | (b over c) */
const LAYOUT: TilingSplitNode = split("root", "horizontal", leaf("a"), split("right", "vertical", leaf("b"), leaf("c")));
const TILES = ["a", "b", "c"].map((id) => ({ id: `tile-${id}`, title: id.toUpperCase() }));

interface Harness {
  readonly clock: FakeClock;
  readonly controller: TilingController;
  readonly port: jest.Mocked<TilingViewPort>;
  readonly layouts: TilingLayoutNode[];
  readonly shorts: TilingPaneShortEvent[];
  readonly dragActive: boolean[];
  /** The view draws every snapshot as it comes (off: the test says when). */
  drawing: boolean;
  snapshot(): TilingSnapshot;
  seat(id: string): TilingSeat;
  handle(id: string): TilingHandle;
  /** A mouse point over the middle of a pane, moved by (dx, dy). */
  over(id: string, dx?: number, dy?: number): TilingPointerInput;
}

function harness(inputs: Partial<TilingControllerInputs> = {}, size: TilingViewSize | null = SIZE): Harness {
  const clock: FakeClock = createFakeClock({ now: 1000 });
  const held: Set<number> = new Set<number>();
  const layouts: TilingLayoutNode[] = [];
  const shorts: TilingPaneShortEvent[] = [];
  const dragActive: boolean[] = [];
  const controller: TilingController = createTilingController({
    clock,
    inputs: {
      layout: LAYOUT,
      tiles: TILES,
      config: CONFIG,
      onLayoutChange: (next) => layouts.push(next),
      onPaneShort: (event) => shorts.push(event),
      onDragActiveChange: (active) => dragActive.push(active),
      ...inputs,
    },
  });
  const port: jest.Mocked<TilingViewPort> = {
    measure: jest.fn(() => size),
    origin: jest.fn(() => ORIGIN),
    pixelRatio: jest.fn(() => 1),
    capturePointer: jest.fn((id: number) => void held.add(id)),
    releasePointer: jest.fn((id: number) => void held.delete(id)),
    holdsPointer: jest.fn((id: number) => held.has(id)),
    focusedPane: jest.fn(() => null),
    focusPane: jest.fn(),
  };
  const h: Harness = {
    clock,
    controller,
    port,
    layouts,
    shorts,
    dragActive,
    drawing: true,
    snapshot: controller.getSnapshot,
    seat: (id) => controller.getSnapshot().seats.get(id)!,
    handle: (id) => controller.getSnapshot().handles.find((entry) => entry.id === id)!,
    over(id, dx = 0, dy = 0) {
      const rect = h.seat(id).rect!;
      return { pointerId: 1, pointerType: "mouse", x: ORIGIN.x + rect.x + rect.width / 2 + dx, y: ORIGIN.y + rect.y + rect.height / 2 + dy };
    },
  };
  controller.subscribe(() => {
    if (h.drawing) controller.committed(controller.getSnapshot().revision);
  });
  controller.attach(port);
  controller.committed(controller.getSnapshot().revision);
  return h;
}

/** Press a pane's grip and carry it over another pane, one frame per move. */
function dragOver(h: Harness, from: string, to: string): TilingPointerInput {
  h.controller.pointerDownPane(from, h.over(from));
  h.controller.pointerMove(h.over(from, 20, 10));
  h.clock.frame();
  const target: TilingPointerInput = h.over(to);
  h.controller.pointerMove(target);
  h.clock.frame();
  return target;
}

const pressHandle = (h: Harness, id: string): TilingPointerInput => {
  const { rect } = h.handle(id);
  const at: TilingPointerInput = { pointerId: 1, pointerType: "mouse", x: ORIGIN.x + rect.x + rect.width / 2, y: ORIGIN.y + rect.y + rect.height / 2 };
  h.controller.pointerDownHandle(id, at);
  return at;
};

const key = (code: string, modifiers: Partial<TilingKeyboardEventLike> = {}): TilingKeyboardEventLike => ({
  code,
  key: code,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  ...modifiers,
});

const expectIdle = (h: Harness): void => {
  expect(h.controller.isGestureLive()).toBe(false);
  expect(h.snapshot().drag).toBeNull();
  expect(h.snapshot().drop).toBeNull();
  expect(h.snapshot().resizingHandleId).toBeNull();
  expect(h.clock.pendingFrames).toBe(0);
  expect(h.clock.pendingTimers).toBe(0);
  expect(h.port.holdsPointer(1)).toBe(false);
};

describe("the snapshot", () => {
  it("lays every leaf and divider out in the viewport", () => {
    const h = harness();
    expect([...h.snapshot().seats.keys()]).toEqual(["a", "b", "c"]);
    expect(h.seat("a").rect).toEqual({ x: 0, y: 0, width: 495, height: 600 });
    expect(h.seat("b").rect).toEqual({ x: 505, y: 0, width: 495, height: 295 });
    expect(h.handle("root")).toMatchObject({ axis: "horizontal", interactive: true, rect: { x: 495, y: 0, width: 10, height: 600 } });
    expect(h.snapshot().handles.map(({ id }) => id)).toEqual(["root", "right"]);
  });

  it("has no places before the first measure, and keeps the last ones while the view is hidden", () => {
    const h = harness({}, null);
    expect(h.snapshot().size).toBeNull();
    expect(h.seat("a").rect).toBeNull();
    h.controller.resized(SIZE);
    const drawn = h.snapshot();
    h.controller.resized({ width: 0, height: 0 });
    expect(h.snapshot()).toBe(drawn);
  });

  it("snapshot-keeps-equal-parts: what did not change is the same object, and nothing changed is the same snapshot", () => {
    const h = harness();
    const before = h.snapshot();
    h.controller.setInputs({ config: { ...CONFIG }, tiles: TILES.map((tile) => ({ ...tile })) });
    expect(h.snapshot()).toBe(before);

    h.controller.dispatch({ kind: "focus-pane", leafId: "b" });
    const focused = h.snapshot();
    expect(focused.revision).toBe(before.revision + 1);
    expect(focused.seats).not.toBe(before.seats);
    expect(focused.seats.get("a")).toBe(before.seats.get("a"));
    expect(focused.seats.get("b")).not.toBe(before.seats.get("b"));
    expect(focused.handles).toBe(before.handles);
    expect(focused.layout).toBe(LAYOUT);

    // The right split's own divider moves only b and c, and leaves the other divider as it was.
    h.controller.dispatch({ kind: "set-split-ratio", splitId: "right", ratio: 0.3 });
    expect(h.seat("a")).toBe(before.seats.get("a"));
    expect(h.handle("root")).toBe(before.handles[0]);
    expect(h.handle("right")).not.toBe(before.handles[1]);
  });

  it("tells a seat's listeners only of that seat, and nobody once they leave", () => {
    const h = harness();
    const [any, a, b] = [jest.fn(), jest.fn(), jest.fn()];
    const leave = h.controller.subscribe(any);
    h.controller.subscribeSeat("a", a);
    const leaveB = h.controller.subscribeSeat("b", b);
    h.controller.dispatch({ kind: "focus-pane", leafId: "b" });
    expect([any, a, b].map((listener) => listener.mock.calls.length)).toEqual([1, 0, 1]);
    leave();
    leaveB();
    h.controller.dispatch({ kind: "focus-pane", leafId: "a" });
    expect([any, a, b].map((listener) => listener.mock.calls.length)).toEqual([1, 1, 1]);
  });

  it("hides what a maximize covers and a group's inactive members", () => {
    const grouped: TilingLayoutNode = split("root", "horizontal", leaf("a"), { kind: "group", id: "g", members: [leaf("b"), leaf("c")], activeMemberId: "b" });
    const h = harness({ layout: grouped });
    expect(h.seat("c")).toMatchObject({ hidden: true, groupId: "g", rect: h.seat("b").rect });
    h.controller.dispatch({ kind: "maximize", leafId: "a" });
    expect(h.seat("a")).toMatchObject({ maximized: true, hidden: false, rect: { x: 0, y: 0, ...SIZE } });
    expect(h.seat("b").hidden).toBe(true);
    expect(h.snapshot().handles).toEqual([]);
    expect(h.controller.keyDown(key("Escape"))).toBe(true);
    expect(h.snapshot().maximizedLeafId).toBeNull();
  });

  it("folds what does not fit into spines that open on focus", () => {
    const h = harness({ config: { ...CONFIG, fold: { minPanePx: 400, spineSegments: "scroll" } } }, { width: 500, height: 900 });
    h.controller.dispatch({ kind: "focus-pane", leafId: "a" });
    expect(h.seat("a").hidden).toBe(false);
    expect(h.snapshot().spines.map(({ leafId }) => leafId)).toContain("b");
    expect(h.seat("b")).toMatchObject({ hidden: true, rect: null });
    h.controller.dispatch({ kind: "focus-pane", leafId: "b" });
    expect(h.seat("b").hidden).toBe(false);
    expect(h.snapshot().spines.map(({ leafId }) => leafId)).toContain("a");
  });
});

describe("one-clock", () => {
  it("asks only the injected clock, for frames and timers alike", () => {
    const raf = jest.fn();
    const timeout = jest.spyOn(globalThis, "setTimeout");
    (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame = raf;
    try {
      const h = harness();
      h.controller.pointerDownPane("a", { ...h.over("a"), pointerType: "touch" });
      // The long press and the idle watchdog.
      expect(h.clock.pendingTimers).toBe(2);
      h.controller.pointerMove({ ...h.over("a", 1), pointerType: "touch" });
      h.controller.pointerMove({ ...h.over("a", 2), pointerType: "touch" });
      expect(h.clock.pendingFrames).toBe(1);
      h.clock.tick(400);
      expect(h.snapshot().drag?.sourceLeafId).toBe("a");
      h.controller.pointerUp(h.over("a"));
      expectIdle(h);
      expect(raf).not.toHaveBeenCalled();
      expect(timeout).not.toHaveBeenCalled();
    } finally {
      delete (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame;
      timeout.mockRestore();
    }
  });

  it("runs on its host's loop and leaves it to the host", () => {
    const clock = createFakeClock();
    const loop = createTilingFrameLoop(clock);
    const controller = createTilingController({ loop, inputs: { layout: LAYOUT, tiles: TILES, config: CONFIG } });
    controller.resized(SIZE);
    controller.pointerDownPane("a", { pointerId: 1, pointerType: "mouse", x: 10, y: 10 });
    controller.pointerMove({ pointerId: 1, pointerType: "mouse", x: 60, y: 10 });
    expect(loop.hasPending()).toBe(true);
    controller.dispose();
    expect(loop.hasPending()).toBe(false);
    expect(loop.disposed).toBe(false);
  });
});

describe("a pane drag", () => {
  it("holds the pane at the pointer, marks the place, and commits it on the release", () => {
    const h = harness();
    const target = dragOver(h, "a", "b");
    const { drag, drop } = h.snapshot();
    expect(drag).toMatchObject({ sourceLeafId: "a", refused: false });
    expect(h.seat("a").held).toBe(true);
    expect(drop).toMatchObject({ leafId: "b", action: "swap", side: null });
    expect(h.port.capturePointer).toHaveBeenCalledWith(1);
    expect(h.layouts).toEqual([]);

    h.controller.pointerUp(target);
    expect(h.layouts).toHaveLength(1);
    expect(h.snapshot().layout).toBe(h.layouts[0]);
    expect(h.seat("a").rect).toEqual({ x: 505, y: 0, width: 495, height: 295 });
    expect(h.seat("b").rect).toEqual({ x: 0, y: 0, width: 495, height: 600 });
    expect(h.snapshot().focusedLeafId).toBe("a");
    expect(h.dragActive).toEqual([true, false]);
    expectIdle(h);
  });

  it("splits a pane when it lands on its side", () => {
    const h = harness();
    dragOver(h, "c", "a");
    h.controller.pointerMove(h.over("a", -235));
    h.clock.frame();
    expect(h.snapshot().drop).toMatchObject({ leafId: "a", action: "edge-insert", side: "left" });
    h.controller.pointerUp(h.over("a", -235));
    expect(h.seat("c").rect!.x).toBe(0);
    expect(h.seat("a").rect!.x).toBeGreaterThan(h.seat("c").rect!.width);
    expect(h.seat("b").rect!.height).toBe(600);
  });

  it("never flushes a waiting move on the release: it commits what the last frame showed", () => {
    const h = harness();
    dragOver(h, "a", "b");
    expect(h.snapshot().drop?.leafId).toBe("b");
    // Over c, but no frame has shown it.
    h.controller.pointerMove(h.over("c"));
    h.controller.pointerUp(h.over("c"));
    expect(h.seat("a").rect!.y).toBe(0);
    expect(h.seat("c").rect).toEqual({ x: 505, y: 305, width: 495, height: 295 });
    expectIdle(h);
  });

  it("is a click when the press is released before any frame", () => {
    const h = harness();
    h.controller.pointerDownPane("a", h.over("a"));
    h.controller.pointerMove(h.over("b"));
    h.controller.pointerUp(h.over("b"));
    expect(h.layouts).toEqual([]);
    expect(h.snapshot().focusedLeafId).toBe("a");
    expectIdle(h);
  });

  it("puts the layout back when it comes home", () => {
    const h = harness();
    dragOver(h, "a", "b");
    h.controller.pointerMove(h.over("a"));
    h.clock.frame();
    expect(h.snapshot().drop).toBeNull();
    h.controller.pointerUp(h.over("a"));
    expect(h.layouts).toEqual([]);
    expect(h.snapshot().layout).toBe(LAYOUT);
  });

  it("refuses a drop with no room and says so once, on the release", () => {
    const h = harness({ tiles: TILES.map((tile) => (tile.id === "tile-a" ? { ...tile, minBBoxPx: { widthPx: 400, heightPx: 580 } } : tile)) });
    const target = dragOver(h, "a", "b");
    expect(h.snapshot().drag?.refused).toBe(true);
    expect(h.shorts).toEqual([]);
    h.controller.pointerUp(target);
    expect(h.layouts).toEqual([]);
    expect(h.shorts).toHaveLength(1);
    expect(h.shorts[0]).toMatchObject({ cause: "drop", leafId: "a", applied: false, short: { pane: "tile-a", dimension: "height" } });
  });

  it("moves a whole group by its member's grip", () => {
    const grouped: TilingLayoutNode = split("root", "horizontal", leaf("a"), { kind: "group", id: "g", members: [leaf("b"), leaf("c")], activeMemberId: "b" });
    const h = harness({ layout: grouped });
    h.controller.pointerUp(dragOver(h, "b", "a"));
    expect(h.seat("b").rect!.x).toBe(0);
    expect(h.seat("c")).toMatchObject({ groupId: "g", hidden: true });
    expect(h.seat("a").rect!.x).toBe(505);
  });

  it("reads the pointer's place again when the layout changes under it, and ends when its pane is gone", () => {
    const h = harness();
    dragOver(h, "a", "b");
    h.controller.setInputs({ layout: split("root", "horizontal", leaf("a"), split("right", "vertical", leaf("c"), leaf("b"))) });
    expect(h.snapshot().drop?.leafId).toBe("c");
    h.controller.setInputs({ layout: split("right", "vertical", leaf("b"), leaf("c")), tiles: TILES.slice(1) });
    expectIdle(h);
    expect(h.layouts).toEqual([]);
  });

  it("ends an armed press when its pane is gone, and keeps it through any other layout", () => {
    for (const pointerType of ["mouse", "touch"] as const) {
      const h = harness();
      h.controller.pointerDownPane("a", { ...h.over("a"), pointerType });
      h.controller.setInputs({ layout: split("root", "horizontal", leaf("b"), split("right", "vertical", leaf("a"), leaf("c"))) });
      expect(h.controller.isGestureLive()).toBe(true);
      h.controller.setInputs({ layout: split("right", "vertical", leaf("b"), leaf("c")), tiles: TILES.slice(1) });
      expectIdle(h);
      expect(h.dragActive).toEqual([]);
    }
  });

  it("ends, armed or lifted, when a pane is maximized", () => {
    const starts: ReadonlyArray<(h: Harness) => void> = [
      (h) => h.controller.pointerDownPane("a", h.over("a")),
      (h) => void dragOver(h, "a", "b"),
    ];
    const maximizes: ReadonlyArray<(h: Harness) => void> = [
      (h) => h.controller.dispatch({ kind: "maximize", leafId: "b" }),
      (h) => h.controller.setInputs({ maximizedLeafId: "b" }),
    ];
    for (const start of starts) {
      for (const maximize of maximizes) {
        const h = harness();
        start(h);
        maximize(h);
        expect(h.snapshot().maximizedLeafId).toBe("b");
        expectIdle(h);
        expect(h.layouts).toEqual([]);
      }
    }
  });

  it("lifts no pane with rearrange off, none while one is maximized, and no pinned one", () => {
    const pinned: TilingLayoutNode = split("root", "horizontal", { ...leaf("a"), sizing: { width: "static", widthPx: 300 } }, leaf("b"));
    for (const inputs of [
      { interaction: { rearrange: false } },
      { maximizedLeafId: "a" },
      { layout: pinned, tiles: TILES.slice(0, 2) },
    ]) {
      const h = harness(inputs);
      h.controller.pointerDownPane("a", h.over("a"));
      expect(h.snapshot().focusedLeafId).toBe("a");
      expectIdle(h);
    }
  });

  it("lets a finger scroll away, and ends its drag at a second finger", () => {
    const h = harness();
    const finger = (dx: number, dy: number, pointerId = 1): TilingPointerInput => ({ ...h.over("a", dx, dy), pointerType: "touch", pointerId });
    h.controller.pointerDownPane("a", finger(0, 0));
    h.controller.pointerMove(finger(1, 40));
    h.clock.frame();
    expectIdle(h);

    h.controller.pointerDownPane("a", finger(0, 0));
    h.clock.tick(300);
    expect(h.snapshot().drag).not.toBeNull();
    h.controller.pointerDownPane("b", finger(0, 0, 2));
    expectIdle(h);
    expect(h.layouts).toEqual([]);
  });
});

describe("a divider drag", () => {
  it("moves the divider once per frame and stops at each side's bounds", () => {
    const h = harness({ config: { ...CONFIG, resizeFloor: "body", minPaneSizePx: 200 } });
    const at = pressHandle(h, "root");
    expect(h.snapshot().resizingHandleId).toBe("root");
    h.controller.pointerMove({ ...at, x: at.x + 50 });
    h.controller.pointerMove({ ...at, x: at.x + 100 });
    expect(h.layouts).toEqual([]);
    h.clock.frame();
    expect(h.layouts).toHaveLength(1);
    expect(h.seat("a").rect!.width).toBeCloseTo(595);
    h.controller.pointerMove({ ...at, x: at.x + 900 });
    h.clock.frame();
    expect(h.seat("b").rect!.width).toBeCloseTo(200);
    h.controller.pointerUp({ ...at, x: at.x + 900 });
    expect(h.seat("b").rect!.width).toBeCloseTo(200);
    expectIdle(h);
  });

  it("drops a waiting move on the release", () => {
    const h = harness();
    const at = pressHandle(h, "root");
    h.controller.pointerMove({ ...at, x: at.x + 40 });
    h.clock.frame();
    h.controller.pointerMove({ ...at, x: at.x + 300 });
    h.controller.pointerUp({ ...at, x: at.x + 300 });
    expect(h.seat("a").rect!.width).toBeCloseTo(535);
    expectIdle(h);
  });

  it("stores nothing for a press that never moves, and takes no press on a divider that is off", () => {
    const h = harness({ interaction: { resize: "vertical" } });
    const at = pressHandle(h, "right");
    h.controller.pointerMove(at);
    h.clock.frame();
    h.controller.pointerUp(at);
    pressHandle(h, "root");
    expectIdle(h);
    expect(h.layouts).toEqual([]);
    expect(h.controller.setHandleRatio("root", 0.7)).toBe(false);
    expect(h.controller.setHandleRatio("right", 0.7)).toBe(true);
    expect(h.handle("right").ratio).toBeCloseTo(0.7);
    expect(h.controller.setHandleRatio("right", 0.7)).toBe(false);
  });

  it("ends when its divider leaves the layout, and stays while it is there", () => {
    const h = harness();
    const at = pressHandle(h, "right");
    h.controller.setInputs({ layout: split("other", "horizontal", leaf("a"), split("right", "vertical", leaf("c"), leaf("b"))) });
    expect(h.snapshot().resizingHandleId).toBe("right");
    h.controller.pointerMove({ ...at, y: at.y + 40 });
    h.controller.setInputs({ layout: split("root", "horizontal", leaf("a"), leaf("b")), tiles: TILES.slice(0, 2) });
    expectIdle(h);
    expect(h.layouts).toEqual([]);
  });

  it("mends a layout that comes without its divider and without a tile", () => {
    const h = harness();
    pressHandle(h, "right");
    h.controller.setInputs({ layout: split("root", "horizontal", leaf("a"), leaf("b")) });
    expectIdle(h);
    expect(h.layouts).toHaveLength(1);
    expect([...h.snapshot().seats.values()].map(({ tileId }) => tileId).sort()).toEqual(["tile-a", "tile-b", "tile-c"]);
  });

  it("ends when its divider folds away, by a new size or by the config", () => {
    const fold = { minPanePx: 400 };
    const resized = harness({ config: { ...CONFIG, fold } });
    pressHandle(resized, "root");
    resized.controller.resized({ width: 500, height: 900 });
    expect(resized.snapshot().spines).not.toEqual([]);
    expectIdle(resized);

    const configured = harness({}, { width: 500, height: 900 });
    pressHandle(configured, "root");
    configured.controller.setInputs({ config: { ...CONFIG, fold } });
    expect(configured.snapshot().spines).not.toEqual([]);
    expectIdle(configured);
  });

  it("ends when a pane is maximized, and keeps the ratio the last frame showed", () => {
    const h = harness();
    const at = pressHandle(h, "root");
    h.controller.pointerMove({ ...at, x: at.x + 40 });
    h.clock.frame();
    h.controller.dispatch({ kind: "maximize", leafId: "b" });
    expectIdle(h);
    h.controller.dispatch({ kind: "restore" });
    expect(h.seat("a").rect!.width).toBeCloseTo(535);
  });
});

describe("idle-after-any-end, no-leftover-frame", () => {
  const ends: Readonly<Record<string, (h: Harness, at: TilingPointerInput) => void>> = {
    pointerup: (h, at) => h.controller.pointerUp(at),
    pointercancel: (h, at) => h.controller.pointerCancel(at),
    ...Object.fromEntries(
      (["cancel", "lostcapture", "visibility", "blur", "escape"] satisfies TilingInterruption[]).map((reason) => [
        `interrupted: ${reason}`,
        (h: Harness): void => h.controller.interrupted(reason),
      ]),
    ),
    "the Escape key": (h) => void h.controller.keyDown(key("Escape")),
    dispose: (h) => h.controller.dispose(),
  };
  for (const [name, end] of Object.entries(ends)) {
    it(`${name} ends an armed press, a pane drag and a divider drag with nothing left`, () => {
      const gestures: ReadonlyArray<(h: Harness) => TilingPointerInput> = [
        (h) => {
          h.controller.pointerDownPane("a", h.over("a"));
          return h.over("a");
        },
        (h) => dragOver(h, "a", "b"),
        (h) => pressHandle(h, "root"),
      ];
      for (const start of gestures) {
        const h = harness();
        const at = start(h);
        // A move no frame has shown yet: it goes with the gesture.
        h.controller.pointerMove({ ...at, x: at.x + 30 });
        expect(h.controller.isGestureLive()).toBe(true);
        end(h, at);
        expectIdle(h);
        const drawn = h.snapshot();
        h.controller.pointerMove(h.over("c"));
        h.controller.pointerUp(h.over("c"));
        h.clock.tick(10_000);
        h.clock.runUntilIdle();
        expect(h.snapshot()).toBe(drawn);
      }
    });
  }

  it("only a release drops the pane: any other end keeps the layout", () => {
    for (const reason of ["cancel", "lostcapture", "visibility", "blur", "escape"] satisfies TilingInterruption[]) {
      const h = harness();
      dragOver(h, "a", "b");
      h.controller.interrupted(reason);
      expect(h.layouts).toEqual([]);
    }
  });

  it("another pointer neither moves nor ends the gesture", () => {
    const h = harness();
    const at = dragOver(h, "a", "b");
    const before = h.snapshot();
    const other: TilingPointerInput = { ...h.over("c"), pointerId: 7 };
    h.controller.pointerMove(other);
    h.controller.pointerUp(other);
    h.controller.pointerCancel(other);
    h.clock.runUntilIdle();
    expect(h.snapshot()).toBe(before);
    h.controller.pointerUp(at);
    expect(h.layouts).toHaveLength(1);
  });

  it("a press of the same pointer whose release was lost starts afresh", () => {
    const h = harness();
    dragOver(h, "a", "b");
    h.controller.pointerDownPane("c", h.over("c"));
    expect(h.layouts).toEqual([]);
    expect(h.snapshot()).toMatchObject({ drag: null, focusedLeafId: "c" });
    expect(h.controller.isGestureLive()).toBe(true);
    h.controller.pointerUp(h.over("c"));
    expectIdle(h);
  });

  it("the watchdog ends a drag whose pointer is lost, and never one still held", () => {
    const h = harness({ interaction: { dragRecovery: { maxDraggingIdleMs: 1000 } } });
    h.controller.pointerDownPane("a", h.over("a"));
    h.controller.pointerMove(h.over("a", 20));
    h.clock.frame();
    h.clock.tick(5000);
    expect(h.controller.isGestureLive()).toBe(true);
    h.port.holdsPointer.mockReturnValue(false);
    h.clock.tick(1000);
    expectIdle(h);
  });

  it("does nothing once disposed, twice over", () => {
    const h = harness({ fitToContent: { natural: () => ({ width: 100, height: 100 }) } });
    const heard = jest.fn();
    h.controller.subscribe(heard);
    h.controller.dispose();
    h.controller.dispose();
    const drawn = h.snapshot();
    h.controller.dispatch({ kind: "swap-panes", sourceLeafId: "a", targetLeafId: "b" });
    h.controller.setInputs({ layout: leaf("a") });
    h.controller.resized({ width: 10, height: 10 });
    h.controller.pointerDownPane("a", h.over("a"));
    h.controller.focused("b");
    expect(h.controller.canRun({ kind: "fit-to-content" })).toBe(false);
    expect(h.controller.keyDown(key("Enter", { altKey: true }))).toBe(false);
    expect(h.snapshot()).toBe(drawn);
    expect(heard).not.toHaveBeenCalled();
    expect(h.layouts).toEqual([]);
    expect(h.clock.pendingFrames + h.clock.pendingTimers).toBe(0);
  });
});

describe("commands", () => {
  it("runs what canRun says it would, and reports each change once", () => {
    const h = harness({ interaction: { paneTitleBarControls: { collapse: true } } });
    const onFocus = jest.fn();
    const onMaximize = jest.fn();
    h.controller.setInputs({ onFocusedLeafChange: onFocus, onMaximizedLeafChange: onMaximize });
    expect(h.controller.canRun({ kind: "focus-direction", direction: "right" })).toBe(false);
    h.controller.dispatch({ kind: "focus-pane", leafId: "a" });
    expect(h.port.focusPane).toHaveBeenCalledWith("a");
    expect(h.controller.canRun({ kind: "focus-direction", direction: "right" })).toBe(true);
    h.controller.dispatch({ kind: "focus-direction", direction: "right" });
    expect(h.snapshot().focusedLeafId).toBe("b");
    expect(onFocus.mock.calls).toEqual([["a"], ["b"]]);

    h.controller.dispatch({ kind: "swap-panes", sourceLeafId: "a", targetLeafId: "c" });
    h.controller.dispatch({ kind: "insert-adjacent", sourceLeafId: "a", targetLeafId: "b", placement: "left" });
    h.controller.dispatch({ kind: "toggle-collapse", leafId: "b" });
    expect(h.layouts).toHaveLength(3);
    expect(h.seat("b").collapsed).toBe("width");
    expect(h.seat("b").rect!.width).toBe(40);

    h.controller.dispatch({ kind: "toggle-maximize" });
    expect(onMaximize.mock.calls).toEqual([["a"]]);
    expect(h.controller.canRun({ kind: "swap-panes", sourceLeafId: "a", targetLeafId: "nowhere" })).toBe(false);
    expect(h.controller.canRun({ kind: "fit-to-content" })).toBe(false);
    expect(h.controller.canRun({ kind: "reset-layout" })).toBe(false);
  });

  it("maps keys to commands, host bindings first, and takes only keys that do something", () => {
    const h = harness({ focusedLeafId: "a", interaction: { keyBindings: { bindings: [{ chord: { code: "KeyS" }, command: { kind: "swap-panes", sourceLeafId: "a", targetLeafId: "b" } }] } } });
    expect(h.controller.keyDown(key("ArrowRight"))).toBe(true);
    expect(h.snapshot().focusedLeafId).toBe("b");
    expect(h.controller.keyDown(key("KeyS"))).toBe(true);
    expect(h.layouts).toHaveLength(1);
    expect(h.controller.keyDown(key("KeyQ"))).toBe(false);
    expect(h.controller.keyDown(key("Escape"))).toBe(false);
  });

  it("moves a pane by keyboard: aim, then Enter or Escape", () => {
    const h = harness();
    h.controller.dispatch({ kind: "enter-move-mode", leafId: "a" });
    expect(h.controller.keyDown(key("ArrowRight"))).toBe(true);
    expect(h.snapshot().drop).toMatchObject({ leafId: "b", side: "right", rect: { x: 752.5, width: 247.5 } });
    expect(h.controller.keyDown(key("Escape"))).toBe(true);
    expect(h.snapshot().moveMode).toBeNull();
    h.controller.dispatch({ kind: "enter-move-mode", leafId: "a" });
    h.controller.keyDown(key("ArrowRight"));
    expect(h.controller.keyDown(key("Enter"))).toBe(true);
    expect(h.layouts).toHaveLength(1);
    expect(h.snapshot().moveMode).toBeNull();
  });

  it("follows inputs by identity: an echo changes nothing, another value is taken up without a report", () => {
    const h = harness();
    h.controller.dispatch({ kind: "swap-panes", sourceLeafId: "a", targetLeafId: "b" });
    const swapped = h.snapshot();
    h.controller.setInputs({ layout: h.layouts[0] });
    expect(h.snapshot()).toBe(swapped);
    // The value given last, again: the controller keeps what it has reported since.
    h.controller.dispatch({ kind: "swap-panes", sourceLeafId: "a", targetLeafId: "b" });
    h.controller.setInputs({ layout: h.layouts[0] });
    expect(h.snapshot().layout).toBe(h.layouts[1]);
    // A host that refuses gives its own as a new object.
    h.controller.setInputs({ layout: { ...LAYOUT }, focusedLeafId: "c" });
    expect(h.seat("a").rect!.x).toBe(0);
    expect(h.snapshot().focusedLeafId).toBe("c");
    expect(h.layouts).toHaveLength(2);
    // A pane there is not covers nothing.
    h.controller.setInputs({ maximizedLeafId: "nowhere" });
    expect(h.seat("a").hidden).toBe(false);
    h.controller.setInputs({ maximizedLeafId: "a" });
    expect(h.seat("b").hidden).toBe(true);
  });

  it("seats every tile there is, and lets go of panes that left", () => {
    const mended = harness();
    mended.controller.setInputs({ tiles: [...TILES, { id: "tile-d", title: "D" }] });
    expect([...mended.snapshot().seats.values()].map(({ tileId }) => tileId).sort()).toEqual(["tile-a", "tile-b", "tile-c", "tile-d"]);
    expect(mended.layouts).toHaveLength(1);
    const onFocus = jest.fn();
    const h = harness({ focusedLeafId: "c" });
    h.controller.setInputs({ onFocusedLeafChange: onFocus, tiles: TILES.slice(0, 2), layout: split("root", "horizontal", leaf("a"), leaf("b")) });
    expect(h.snapshot().focusedLeafId).toBeNull();
    expect(onFocus.mock.calls).toEqual([[null]]);
  });

  it("joins what a report asks for to the same change: one snapshot, the reports in order", () => {
    const h = harness();
    const heard = jest.fn();
    const order: string[] = [];
    h.controller.subscribe(heard);
    h.controller.setInputs({
      onLayoutChange: () => {
        order.push("layout");
        h.controller.dispatch({ kind: "maximize", leafId: "a" });
      },
      onMaximizedLeafChange: () => order.push("maximize"),
    });
    h.controller.dispatch({ kind: "swap-panes", sourceLeafId: "a", targetLeafId: "b" });
    expect(order).toEqual(["layout", "maximize"]);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(h.snapshot().maximizedLeafId).toBe("a");
  });

  it("a report that cancels the drag is followed by the report of its end", () => {
    const lifted = harness();
    lifted.controller.setInputs({
      onDragActiveChange: (active) => {
        lifted.dragActive.push(active);
        if (active) lifted.controller.interrupted("cancel");
      },
    });
    lifted.controller.pointerDownPane("a", lifted.over("a"));
    lifted.controller.pointerMove(lifted.over("a", 20));
    lifted.clock.frame();
    expect(lifted.dragActive).toEqual([true, false]);
    expectIdle(lifted);

    const focused = harness({ onFocusedLeafChange: (id) => id === "c" && focused.controller.interrupted("cancel") });
    dragOver(focused, "a", "b");
    focused.controller.dispatch({ kind: "focus-pane", leafId: "c" });
    expect(focused.dragActive).toEqual([true, false]);
    expectIdle(focused);
  });
});

describe("fit-to-content and reset-layout", () => {
  const WIDTHS: Readonly<Record<string, number>> = { "tile-a": 200, "tile-b": 300, "tile-c": 700 };
  const fitToContent = { natural: (tileId: string) => ({ width: WIDTHS[tileId], height: 100 }) };

  it("fits, resets, and reports a pane that comes up short", () => {
    const h = harness({ fitToContent, defaultLayout: LAYOUT });
    expect(h.controller.canRun({ kind: "reset-layout" })).toBe(false);
    h.controller.dispatch({ kind: "fit-to-content" });
    expect(h.layouts).toHaveLength(1);
    expect(h.seat("a").rect!.width).toBeLessThan(300);
    // Fitted already: the same ratios, nothing to say.
    h.controller.dispatch({ kind: "fit-to-content" });
    expect(h.layouts).toHaveLength(1);
    h.controller.dispatch({ kind: "reset-layout" });
    expect(h.snapshot().layout).toBe(LAYOUT);
    expect(h.shorts).toEqual([]);

    const tight = harness({ fitToContent, tiles: TILES.map((tile) => ({ ...tile, minBBoxPx: { widthPx: tile.id === "tile-a" ? 400 : 800, heightPx: 60 } })) });
    tight.controller.dispatch({ kind: "fit-to-content" });
    expect(tight.shorts).toHaveLength(1);
    expect(tight.shorts[0]).toMatchObject({ cause: "fit-to-content", applied: true, short: { pane: "tile-a", dimension: "width", needs: 400 } });
  });

  it("holds one fit until the viewport is measured, without asking what the panes want", () => {
    const natural = jest.fn(fitToContent.natural);
    const h = harness({ fitToContent: { natural } }, null);
    expect(h.controller.canRun({ kind: "fit-to-content" })).toBe(true);
    h.controller.dispatch({ kind: "fit-to-content" });
    h.controller.dispatch({ kind: "fit-to-content" });
    expect(natural).not.toHaveBeenCalled();
    h.controller.resized(SIZE);
    expect(h.layouts).toHaveLength(1);
  });

  it("holds a fit through a gesture and runs it on what the gesture left", () => {
    const h = harness({ fitToContent });
    const target = dragOver(h, "a", "b");
    h.controller.dispatch({ kind: "fit-to-content" });
    expect(h.layouts).toEqual([]);
    h.controller.pointerUp(target);
    // The drop, then, once the view has drawn it, the fit.
    expect(h.layouts).toHaveLength(2);
    expect(h.seat("b").rect!.x).toBe(0);

    const resizing = harness({ fitToContent });
    pressHandle(resizing, "root");
    resizing.controller.dispatch({ kind: "fit-to-content" });
    expect(resizing.layouts).toEqual([]);
    resizing.controller.interrupted("lostcapture");
    expect(resizing.layouts).toHaveLength(1);
  });

  it("holds a fit through a press that has not lifted yet, until the gesture ends", () => {
    const ends: ReadonlyArray<(h: Harness, at: TilingPointerInput) => void> = [
      (h, at) => h.controller.pointerUp(at),
      (h) => h.controller.interrupted("cancel"),
    ];
    for (const pointerType of ["mouse", "touch"] as const) {
      for (const end of ends) {
        const h = harness({ fitToContent });
        const at: TilingPointerInput = { ...h.over("a"), pointerType };
        h.controller.pointerDownPane("a", at);
        h.controller.dispatch({ kind: "fit-to-content" });
        expect(h.snapshot().drag).toBeNull();
        expect(h.layouts).toEqual([]);
        end(h, at);
        expect(h.layouts).toHaveLength(1);
        expect(h.seat("a").rect!.width).toBeLessThan(300);
        expectIdle(h);
      }
    }

    // Lifted after the fit was asked for, it still waits.
    const lifted = harness({ fitToContent });
    const at: TilingPointerInput = { ...lifted.over("a"), pointerType: "touch" };
    lifted.controller.pointerDownPane("a", at);
    lifted.controller.dispatch({ kind: "fit-to-content" });
    lifted.clock.tick(300);
    expect(lifted.snapshot().drag).not.toBeNull();
    expect(lifted.layouts).toEqual([]);
    lifted.controller.pointerUp(at);
    expect(lifted.layouts).toHaveLength(1);
  });

  it("a reset asked for in a report lands with the change that was reported", () => {
    const h = harness({ defaultLayout: LAYOUT });
    const heard = jest.fn();
    h.controller.subscribe(heard);
    h.controller.setInputs({ onMaximizedLeafChange: () => h.controller.dispatch({ kind: "reset-layout" }) });
    h.controller.dispatch({ kind: "swap-panes", sourceLeafId: "a", targetLeafId: "b" });
    heard.mockClear();
    h.controller.dispatch({ kind: "maximize", leafId: "a" });
    expect(h.snapshot().layout).toBe(LAYOUT);
    expect(h.layouts).toHaveLength(2);
    expect(h.layouts[1]).toBe(LAYOUT);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("a fit asked for in the report of a pane with no room runs at once where no view is attached", () => {
    const layouts: TilingLayoutNode[] = [];
    const shorts: TilingPaneShortEvent[] = [];
    const controller = createTilingController({
      clock: createFakeClock(),
      inputs: {
        layout: split("root", "vertical", { ...leaf("a"), collapsed: true }, split("row", "horizontal", leaf("b"), leaf("c"))),
        tiles: TILES,
        config: CONFIG,
        interaction: { paneTitleBarControls: { collapse: true } },
        fitToContent,
        onLayoutChange: (next) => layouts.push(next),
        onPaneShort: (event) => {
          shorts.push(event);
          if (event.cause === "expand") controller.dispatch({ kind: "fit-to-content" });
        },
      },
    });
    controller.resized({ width: 1000, height: 70 });
    controller.dispatch({ kind: "set-collapsed", leafId: "a", collapsed: false });
    expect(shorts[0]).toMatchObject({ cause: "expand", leafId: "a", applied: false, short: { pane: "tile-a", dimension: "height" } });
    expect(layouts).toHaveLength(1);
    expect(controller.getSnapshot().layout).toBe(layouts[0]);
    expect(controller.getSnapshot().seats.get("b")!.rect!.width).toBeLessThan(400);
  });

  it("waits for the view to draw a new layout before it fits it", () => {
    const h = harness({ fitToContent });
    h.drawing = false;
    h.controller.dispatch({ kind: "swap-panes", sourceLeafId: "a", targetLeafId: "b" });
    h.controller.dispatch({ kind: "fit-to-content" });
    expect(h.layouts).toHaveLength(1);
    h.controller.committed(h.snapshot().revision - 1);
    expect(h.layouts).toHaveLength(1);
    h.controller.committed(h.snapshot().revision);
    expect(h.layouts).toHaveLength(2);
  });

  it("a reset and a fit asked for in one report land as one layout", () => {
    const h = harness({ fitToContent, defaultLayout: LAYOUT });
    let asked = false;
    h.controller.setInputs({
      onLayoutChange: (next) => {
        h.layouts.push(next);
        if (asked) return;
        asked = true;
        h.controller.dispatch({ kind: "reset-layout" });
        h.controller.dispatch({ kind: "fit-to-content" });
      },
    });
    h.controller.dispatch({ kind: "swap-panes", sourceLeafId: "a", targetLeafId: "c" });
    expect(h.layouts).toHaveLength(2);
    expect(h.snapshot().layout).toBe(h.layouts[1]);
    expect(h.seat("a").rect!.x).toBe(0);
    expect(h.seat("a").rect!.width).toBeLessThan(300);
  });
});
