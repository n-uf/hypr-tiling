/**
 * @jest-environment jsdom
 *
 * The drag in a folded layout, in the renderer. A folded layout (`config.fold`, a phone on its side: 844 × 390) takes
 * a drag: a mouse or pen picks up a pane drawn open, a touch only when it is held (a sideways swipe on a title bar is
 * the fold swipe's gesture); a pane carried in on a spring-loaded tab can be dropped on any pane drawn open. A spine takes no
 * drop. The drop lands where the preview showed: the fold order the drop commits is the preview's, and a later focus
 * change moves the focused pane to the front of that order without flipping any other fold. Escape after a carry
 * opens the carried pane. Keyboard moves stay refused while folded.
 *
 * Four panes in a row (`p | q | r | s`) fold one split at 844 × 390 (three fit at 240 px): which side of the left pair
 * stays open is the fold order's. jsdom has no layout: each leaf wrapper reports the rect the drawn fold layout gives it
 * (`GEOMETRY`), the renderer's box is 844 × 390 at the origin, the workspace tabs a band above it (y < 0). Fake timers
 * drive the frames and the dwell.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render, type RenderResult } from "@testing-library/react";
import { SWIPE_PAGES_ATTRIBUTE } from "@n-uf/motion/browser";
import { paintedSpines, type RailOffset } from "@n-uf/placement/tiling";
import type * as FoldLayoutModule from "../engine/fold-layout";
import type * as FrameLoopModule from "../engine/frame-loop";
import type { TilingFrameLoop } from "../engine/frame-loop";

interface Laid {
  readonly layout: unknown;
  readonly order: ReadonlyArray<string>;
}

/** Each tree the renderer laid out folded and the fold order it used, last one last (a passthrough). */
function laidOrders(): Laid[] {
  const scope = globalThis as unknown as { __laidOrders?: Laid[] };
  scope.__laidOrders ??= [];
  return scope.__laidOrders;
}

jest.mock("../engine/fold-layout", () => {
  const actual: typeof FoldLayoutModule = jest.requireActual<typeof FoldLayoutModule>("../engine/fold-layout");
  return {
    ...actual,
    resolveFoldLayoutInOrder: (...args: Parameters<typeof actual.resolveFoldLayoutInOrder>) => {
      laidOrders().push({ layout: args[0], order: args[3] });
      return actual.resolveFoldLayoutInOrder(...args);
    },
  };
});

/** Each frame loop a renderer made, last one last (a passthrough). */
function frameLoops(): TilingFrameLoop[] {
  const scope = globalThis as unknown as { __frameLoops?: TilingFrameLoop[] };
  scope.__frameLoops ??= [];
  return scope.__frameLoops;
}

jest.mock("../engine/frame-loop", () => {
  const actual: typeof FrameLoopModule = jest.requireActual<typeof FrameLoopModule>("../engine/frame-loop");
  return {
    ...actual,
    createTilingFrameLoop: (...args: Parameters<typeof actual.createTilingFrameLoop>): TilingFrameLoop => {
      const loop: TilingFrameLoop = actual.createTilingFrameLoop(...args);
      frameLoops().push(loop);
      return loop;
    },
  };
});

import { TilingRenderer, railScrollOffsetOf } from "../react/tiling-renderer";
import { TilingDragHandle } from "../react/tiling-pane-primitives";
import { foldLayoutOf, resolveFoldLayoutInOrder } from "../engine/fold-layout";
import { foldOrderToFront } from "../engine/fold-order";
import { createLayoutTilingDrag } from "../engine/tiling-drag-tree";
import { findLeafById, readLeafNodeIds } from "../engine/state";
import { goldenTrees } from "./golden/cases";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import type {
  TilingClientPoint,
  TilingCommandHandle,
  TilingExternalDragHover,
  TilingFoldConfig,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingRenderTileProps,
  TilingTile,
} from "../react/types";

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const CONTAINER: { width: number; height: number } = { width: 844, height: 390 };
const AREA: Box = { x: 0, y: 0, ...CONTAINER };
const PHONE: TilingLayoutConfig = { gapPx: 2, minPaneSizePx: 180, handleSizePx: 2, fold: { minPanePx: { width: 240, height: 180 }, spineSizePx: 14 } };
const GEOMETRY: Map<string, Box> = new Map<string, Box>();
/** Each rail's stubbed scroll offset and lengths, by the split id heading it. */
const RAIL_SCROLL: Map<string, { top: number; left: number }> = new Map();
const DWELL_MS: number = 300;
/** `interaction.touchDrag.longPressMs` by default. */
const LONG_PRESS_MS: number = 220;

function boxOf(element: HTMLElement): Box | null {
  const id: string | null = element.getAttribute("data-hpt-leaf");
  return id == null ? null : (GEOMETRY.get(id) ?? null);
}

function enclosingBox(element: HTMLElement): Box | null {
  const leafElement: HTMLElement | null = element.closest<HTMLElement>("[data-hpt-leaf]");
  return leafElement == null ? null : boxOf(leafElement);
}

const railOf = (element: HTMLElement): string | null => element.getAttribute("data-hpt-fold-rail");

const STUBBED: ReadonlyArray<[keyof HTMLElement, (element: HTMLElement) => unknown]> = [
  ["offsetParent", (element: HTMLElement): unknown => element.parentElement],
  ["offsetLeft", (element: HTMLElement): unknown => boxOf(element)?.x ?? 0],
  ["offsetTop", (element: HTMLElement): unknown => boxOf(element)?.y ?? 0],
  ["offsetWidth", (element: HTMLElement): unknown => enclosingBox(element)?.width ?? CONTAINER.width],
  ["offsetHeight", (element: HTMLElement): unknown => enclosingBox(element)?.height ?? CONTAINER.height],
  ["clientWidth", (): unknown => CONTAINER.width],
  ["clientHeight", (): unknown => CONTAINER.height],
];
const originals: Array<[PropertyKey, PropertyDescriptor | undefined]> = [];
let originalRect: PropertyDescriptor | undefined;

beforeAll((): void => {
  originalRect = Object.getOwnPropertyDescriptor(Element.prototype, "getBoundingClientRect");
  Object.defineProperty(Element.prototype, "getBoundingClientRect", {
    configurable: true,
    value(this: Element): DOMRect {
      const box: Box | null = this instanceof HTMLElement ? enclosingBox(this) : null;
      const { x, y, width, height } = box ?? { x: 0, y: 0, ...CONTAINER };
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
    globalScope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
  if (typeof globalScope.PointerEvent === "undefined") {
    class StubPointerEvent extends MouseEvent {
      readonly pointerId: number;
      readonly pointerType: string;
      readonly isPrimary: boolean;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
        this.isPrimary = init.isPrimary ?? false;
        this.pointerType = init.pointerType ?? "mouse";
      }
    }
    globalScope.PointerEvent = StubPointerEvent as unknown as typeof PointerEvent;
  }
  for (const [name, read] of STUBBED) {
    originals.push([name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)]);
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get(this: HTMLElement): unknown { return read(this); } });
  }
  // A rail's scroll offset is the test's (jsdom does not scroll).
  for (const [name, key] of [["scrollTop", "top"], ["scrollLeft", "left"]] as const) {
    originals.push([name, Object.getOwnPropertyDescriptor(Element.prototype, name)]);
    Object.defineProperty(Element.prototype, name, {
      configurable: true,
      get(this: Element): number {
        const rail: string | null = this instanceof HTMLElement ? railOf(this) : null;
        return rail == null ? 0 : (RAIL_SCROLL.get(rail)?.[key] ?? 0);
      },
      set(this: Element, value: number): void {
        const rail: string | null = this instanceof HTMLElement ? railOf(this) : null;
        if (rail != null) RAIL_SCROLL.set(rail, { top: 0, left: 0, ...RAIL_SCROLL.get(rail), [key]: value });
      },
    });
  }
});

afterAll((): void => {
  if (originalRect != null) Object.defineProperty(Element.prototype, "getBoundingClientRect", originalRect);
  for (const [name, descriptor] of originals) {
    if (descriptor == null) continue;
    Object.defineProperty(name === "scrollTop" || name === "scrollLeft" ? Element.prototype : HTMLElement.prototype, name, descriptor);
  }
});

beforeEach((): void => {
  jest.useFakeTimers();
});

afterEach((): void => {
  cleanup();
  GEOMETRY.clear();
  RAIL_SCROLL.clear();
  jest.useRealTimers();
});

const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: id });
const split = (id: string, ratio: number, first: TilingLayoutNode, second: TilingLayoutNode): TilingLayoutNode =>
  ({ kind: "split", id, axis: "horizontal", ratio, first, second }) as TilingLayoutNode;
/** p | q | r | s: folds one split at 844 × 390. */
const ROW: TilingLayoutNode = split("row", 0.5, split("left", 0.5, leaf("p"), leaf("q")), split("right", 0.5, leaf("r"), leaf("s")));
/** a | b: folds nothing at 844 × 390. */
const PAIR: TilingLayoutNode = split("pair", 0.5, leaf("a"), leaf("b"));

function setOf(two: boolean): TilingWorkspaceSet {
  return {
    workspaces: two
      ? [
          { id: "w1", name: "One", layout: PAIR },
          { id: "w2", name: "Two", layout: ROW },
        ]
      : [{ id: "w2", name: "Two", layout: ROW }],
    activeId: two ? "w1" : "w2",
  };
}

const TAB: Readonly<Record<string, TilingClientPoint>> = { w1: { x: 100, y: -12 }, w2: { x: 400, y: -12 } };

function hoverAt(point: TilingClientPoint): TilingExternalDragHover | null {
  if (point.y >= 0) return null;
  const workspaceId: string = point.x < 300 ? "w1" : "w2";
  return { kind: "workspace-tab", targetId: `tab:${workspaceId}`, workspaceId, point };
}

/** Whether `element` is drawn: not inside a folded side, not the lifted pane. */
const isDrawn = (element: Element): boolean => element.closest('[data-hpt-fold-side="folded"]') == null && element.closest("[data-hpt-lifted]") == null;

/** The panes drawn on a spine, sorted. */
function spines(): string[] {
  return [...document.querySelectorAll<HTMLElement>("[data-hpt-fold-spine-leaf]")]
    .filter(isDrawn)
    .map((element) => element.getAttribute("data-hpt-fold-spine-leaf")!)
    .sort();
}

/** The panes drawn open, sorted. */
function open(): string[] {
  return [...document.querySelectorAll<HTMLElement>("[data-hpt-leaf]")]
    .filter(isDrawn)
    .map((element) => element.getAttribute("data-hpt-leaf")!)
    .sort();
}

interface Run {
  readonly handle: React.RefObject<TilingCommandHandle | null>;
  readonly host: { set: TilingWorkspaceSet; maximized: string | null };
}

function activeLayout(run: Run): TilingLayoutNode {
  return run.host.set.workspaces.find((w) => w.id === run.host.set.activeId)!.layout!;
}

/** Each pane on screen at its drawn rect: the fold layout with the panes drawn open first. */
function layOutDrawn(layout: TilingLayoutNode): void {
  GEOMETRY.clear();
  const plan = resolveFoldLayoutInOrder(layout, AREA, PHONE, open().filter((id) => findLeafById(layout, id) != null));
  for (const [id, rect] of plan.leaves) GEOMETRY.set(id, { ...rect });
}

function Host({
  record,
  handle,
  two,
  config,
  preview,
  hover,
  touchDrag,
  touchSwipe,
}: {
  record: Run["host"];
  handle: Run["handle"];
  two: boolean;
  config: TilingLayoutConfig;
  touchDrag?: { enable: boolean };
  touchSwipe?: boolean;
  preview?: "snap" | "indicator";
  hover?: (point: TilingClientPoint) => TilingExternalDragHover | null;
}): React.ReactElement {
  const [set, setSet] = React.useState<TilingWorkspaceSet>(record.set);
  const [maximized, setMaximized] = React.useState<string | null>(record.maximized);
  // The run's host record, written only in effects (the test reads it between steps).
  const hostRef = React.useRef(record);
  React.useLayoutEffect((): void => {
    hostRef.current.set = set;
    hostRef.current.maximized = maximized;
  }, [set, maximized]);
  const tiles: TilingTile[] = ["a", "b", "p", "q", "r", "s"].map((id) => ({ id, title: id }));
  return (
    <TilingRenderer
      ref={handle}
      workspaces={set}
      tiles={tiles}
      config={config}
      dragPreview={preview}
      onWorkspacesChange={setSet}
      maximizedLeafId={maximized}
      onMaximizedLeafChange={(leafId: string | null): void => setMaximized(leafId)}
      resolveExternalDragHover={two ? (hover ?? hoverAt) : undefined}
      interaction={{
        dragRecovery: { enable: false },
        customCursor: false,
        paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
        workspaces: { springLoad: { dwellMs: DWELL_MS }, switch: { touchSwipe } },
        touchDrag,
      }}
    />
  );
}

function advance(ms: number): void {
  act((): void => {
    jest.advanceTimersByTime(ms);
  });
}

function pointer(target: EventTarget, type: string, point: TilingClientPoint, pointerType: string = "mouse", pointerId: number = 1): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId,
      pointerType,
      isPrimary: pointerId === 1,
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      clientX: point.x,
      clientY: point.y,
    }),
  );
}

function moveTo(point: TilingClientPoint, pointerType: string = "mouse"): void {
  act((): void => pointer(window, "pointermove", point, pointerType));
  advance(40);
}

function mount(
  props: {
    two?: boolean;
    strict?: boolean;
    maximized?: string | null;
    config?: TilingLayoutConfig;
    preview?: "snap" | "indicator";
    hover?: (point: TilingClientPoint) => TilingExternalDragHover | null;
    touchDrag?: { enable: boolean };
    touchSwipe?: boolean;
  } = {},
): Run {
  const run: Run = { handle: React.createRef<TilingCommandHandle | null>(), host: { set: setOf(props.two === true), maximized: props.maximized ?? null } };
  const host: React.ReactElement = (
    <Host record={run.host} handle={run.handle} two={props.two === true} config={props.config ?? PHONE} preview={props.preview} hover={props.hover} touchDrag={props.touchDrag} touchSwipe={props.touchSwipe} />
  );
  render(props.strict === true ? <React.StrictMode>{host}</React.StrictMode> : host);
  advance(40);
  return run;
}

function focus(run: Run, leafId: string): void {
  act((): void => {
    run.handle.current!.dispatch({ kind: "focus-pane", leafId });
  });
  advance(400);
}

/** The focus history the site's visitor made: s, r, q, then p, so the drawn order is p q r s. */
function focusInOrder(run: Run): void {
  for (const id of ["s", "r", "q", "p"]) focus(run, id);
  expect([open(), spines()]).toEqual([["p", "r", "s"], ["q"]]);
}

/** Press `id`'s title bar and drag past the threshold; whether it lifted. */
function lift(run: Run, id: string, pointerType: string = "mouse"): boolean {
  layOutDrawn(activeLayout(run));
  const header: HTMLElement | null = document.querySelector<HTMLElement>(`[data-hpt-leaf="${id}"] article header`);
  if (header == null) throw new Error(`no header for ${id}`);
  const box: Box = GEOMETRY.get(id) ?? AREA;
  const press: TilingClientPoint = { x: box.x + box.width / 2, y: box.y + 10 };
  act((): void => pointer(header, "pointerdown", press, pointerType));
  advance(20);
  // A touch crosses the scroll axis (vertical by default), which picks up with no long press; a vertical touch
  // move would be a scroll.
  const step: TilingClientPoint = pointerType === "touch" ? { x: 30, y: 2 } : { x: 15, y: 30 };
  moveTo({ x: press.x + step.x * 2, y: press.y + step.y * 2 }, pointerType);
  moveTo({ x: press.x + step.x * 3, y: press.y + step.y * 3 }, pointerType);
  return document.querySelector(`[data-hpt-lifted] [data-hpt-leaf="${id}"]`) != null;
}

/** A finger down on `id`'s title bar, still for `ms`; where it is. */
function hold(run: Run, id: string, ms: number): TilingClientPoint {
  layOutDrawn(activeLayout(run));
  const header: HTMLElement = document.querySelector<HTMLElement>(`[data-hpt-leaf="${id}"] article header`)!;
  const box: Box = GEOMETRY.get(id) ?? AREA;
  const press: TilingClientPoint = { x: box.x + box.width / 2, y: box.y + 10 };
  act((): void => pointer(header, "pointerdown", press, "touch"));
  advance(ms);
  return press;
}

function release(point: TilingClientPoint): void {
  moveTo(point);
  act((): void => pointer(window, "pointerup", point));
  advance(800);
}

function escape(): void {
  act((): void => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  advance(800);
}

/** Where a drop of `id` on `at` is: the base's rect of `at` for the snap preview (the renderer's default). */
function dropPoint(layout: TilingLayoutNode, id: string, order: ReadonlyArray<string>, at: string): TilingClientPoint {
  const drag = createLayoutTilingDrag({ layout, sourceLeafId: id, container: CONTAINER, config: PHONE, foldOrder: order })!;
  const r = drag.base.layout.get(at)!;
  const point = { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
  expect(drag.hit("base").placeAt(point)).toBe(`swap:${at}`);
  return point;
}

describe("pickup while folded", (): void => {
  it("a mouse and a pen pick up a pane drawn open; the first frame moves no fold", (): void => {
    for (const pointerType of ["mouse", "pen"]) {
      const run = mount();
      focusInOrder(run);
      expect(lift(run, "r", pointerType)).toBe(true);
      // The lift is the drawn layout: the left pair still shows p, q stays on its spine.
      expect(spines()).toEqual(["q"]);
      escape();
      expect([open(), spines()]).toEqual([["p", "r", "s"], ["q"]]);
      cleanup();
    }
  });

  it("a touch that moves before the hold picks nothing up while folded, however long it stays down after", (): void => {
    const run = mount();
    focusInOrder(run);
    expect(lift(run, "r", "touch")).toBe(false);
    advance(2 * LONG_PRESS_MS);
    expect(document.querySelector("[data-hpt-lifted]")).toBeNull();
    expect([open(), spines()]).toEqual([["p", "r", "s"], ["q"]]);
    cleanup();
    // The same touch where nothing folds picks the pane up at once.
    const wide = mount({ config: { ...PHONE, fold: false } });
    expect(lift(wide, "r", "touch")).toBe(true);
    escape();
  });

  it("a touch that leaves just before the hold is over, its move not drawn yet, picks nothing up while folded", (): void => {
    const run = mount();
    focusInOrder(run);
    const at: TilingClientPoint = hold(run, "r", LONG_PRESS_MS - 4);
    act((): void => pointer(window, "pointermove", { x: at.x - 100, y: at.y }, "touch"));
    advance(4);
    expect(document.querySelector("[data-hpt-lifted]")).toBeNull();
    advance(2 * LONG_PRESS_MS);
    expect(document.querySelector("[data-hpt-lifted]")).toBeNull();
    expect([open(), spines()]).toEqual([["p", "r", "s"], ["q"]]);
    cleanup();
    // A finger that only trembles then is still a hold.
    const still = mount();
    focusInOrder(still);
    const there: TilingClientPoint = hold(still, "r", LONG_PRESS_MS - 4);
    act((): void => pointer(window, "pointermove", { x: there.x - 1, y: there.y }, "touch"));
    advance(4);
    expect(document.querySelector("[data-hpt-lifted]")).not.toBeNull();
    escape();
  });

  it("a touch held on a title bar picks the pane up while folded, not before the hold, and a release drops it", (): void => {
    const run = mount();
    focusInOrder(run);
    const at: TilingClientPoint = hold(run, "r", LONG_PRESS_MS - 1);
    expect(document.querySelector("[data-hpt-lifted]")).toBeNull();
    advance(1);
    expect(document.querySelector('[data-hpt-lifted] [data-hpt-leaf="r"]')).not.toBeNull();
    // The lift is the drawn layout.
    expect(spines()).toEqual(["q"]);
    const onS: TilingClientPoint = dropPoint(activeLayout(run), "r", ["p", "q", "r", "s"], "s");
    moveTo({ x: at.x + 20, y: at.y + 20 }, "touch");
    moveTo(onS, "touch");
    act((): void => pointer(window, "pointerup", onS, "touch"));
    advance(800);
    expect(readLeafNodeIds(activeLayout(run)).map((id) => findLeafById(activeLayout(run), id)!.tileId)).toEqual(["p", "q", "s", "r"]);
  });

  it("a press that may become a hold leaves the workspace its swipe; a pane picked up takes it", (): void => {
    const run = mount({ two: true, touchSwipe: true });
    act((): void => void run.handle.current!.dispatch({ kind: "cycle-workspace", direction: "next" }));
    advance(400);
    focusInOrder(run);
    /** The ways the workspace swipe, the pager that is no fold's, pages now. */
    const ways = (): string | null => document.querySelector(`[${SWIPE_PAGES_ATTRIBUTE}]:not([data-hpt-fold-split])`)!.getAttribute(SWIPE_PAGES_ATTRIBUTE);
    const atRest: string | null = ways();
    expect(atRest).toContain("x-");
    hold(run, "r", LONG_PRESS_MS - 1);
    expect(ways()).toBe(atRest);
    advance(1);
    expect(ways()).toBe("");
    escape();
  });

  it.each([
    ["before the hold", LONG_PRESS_MS - 1],
    ["after it", LONG_PRESS_MS],
  ])("a second finger %s cancels: nothing is picked up, or the pane goes back", (_when: string, ms: number): void => {
    const run = mount();
    focusInOrder(run);
    const before: string = JSON.stringify(activeLayout(run));
    const at: TilingClientPoint = hold(run, "r", ms);
    act((): void => pointer(document.body, "pointerdown", { x: at.x + 60, y: at.y + 60 }, "touch", 2));
    advance(2 * LONG_PRESS_MS + 800);
    expect(document.querySelector("[data-hpt-lifted]")).toBeNull();
    act((): void => pointer(window, "pointerup", at, "touch"));
    advance(800);
    expect(JSON.stringify(activeLayout(run))).toBe(before);
  });

  it("a second finger on another title bar cancels the first one's hold and starts none of its own", (): void => {
    const run = mount();
    focusInOrder(run);
    const at: TilingClientPoint = hold(run, "r", LONG_PRESS_MS - 1);
    const second: HTMLElement = document.querySelector<HTMLElement>('[data-hpt-leaf="p"] article header')!;
    act((): void => pointer(second, "pointerdown", { x: 20, y: 20 }, "touch", 2));
    advance(2 * LONG_PRESS_MS);
    expect(document.querySelector("[data-hpt-lifted]")).toBeNull();
    act((): void => pointer(window, "pointerup", { x: 20, y: 20 }, "touch", 2));
    act((): void => pointer(window, "pointerup", at, "touch"));
    // One finger again: it picks up.
    hold(run, "r", LONG_PRESS_MS);
    expect(document.querySelector("[data-hpt-lifted]")).not.toBeNull();
    escape();
  });

  it("with touchDrag off a held touch picks nothing up", (): void => {
    const run = mount({ touchDrag: { enable: false } });
    focusInOrder(run);
    hold(run, "r", 2 * LONG_PRESS_MS);
    expect(document.querySelector("[data-hpt-lifted]")).toBeNull();
  });

  it("the maximized pane of a workspace that folds once unmaximized can be picked up: the drag draws the whole tree, folded", (): void => {
    const run = mount({ maximized: "q" });
    expect([spines(), run.host.maximized]).toEqual([[], "q"]);
    GEOMETRY.set("q", { ...AREA });
    const header: HTMLElement = document.querySelector<HTMLElement>('[data-hpt-leaf="q"] article header')!;
    act((): void => pointer(header, "pointerdown", { x: 400, y: 10 }));
    advance(20);
    moveTo({ x: 430, y: 70 });
    moveTo({ x: 440, y: 100 });
    // Held: the maximize is lifted for the drag, and the tree is drawn as it folds, q open.
    expect([spines(), run.host.maximized]).toEqual([["p"], null]);
    escape();
    expect(run.host.maximized).toBe("q");
  });

  it("keyboard moves stay refused while folded", (): void => {
    const run = mount();
    focusInOrder(run);
    const swap = { kind: "swap-panes", sourceLeafId: "p", targetLeafId: "r" } as const;
    expect(run.handle.current!.canRun(swap)).toBe(false);
    expect(run.handle.current!.canRun({ kind: "enter-move-mode", leafId: "p" })).toBe(false);
    act((): void => run.handle.current!.dispatch(swap));
    advance(100);
    expect(readLeafNodeIds(activeLayout(run))).toEqual(["p", "q", "r", "s"]);
    expect(findLeafById(activeLayout(run), "p")!.tileId).toBe("p");
    cleanup();
    const wide = mount({ config: { ...PHONE, fold: false } });
    expect(wide.handle.current!.canRun(swap)).toBe(true);
  });

  it("a keyboard move running when the layout comes to fold closes", (): void => {
    // Wide enough that nothing folds: move mode opens.
    CONTAINER.width = 1440;
    CONTAINER.height = 900;
    try {
      const run = mount();
      expect(spines()).toEqual([]);
      act((): void => run.handle.current!.dispatch({ kind: "enter-move-mode", leafId: "p" }));
      advance(100);
      expect(document.body.textContent).toContain("moving ·");
      // The window narrows to a phone on its side: the layout folds, and the move closes.
      CONTAINER.width = 844;
      CONTAINER.height = 390;
      act((): void => {
        window.dispatchEvent(new Event("resize"));
      });
      advance(400);
      expect(spines()).toEqual(["q"]);
      expect(document.body.textContent).not.toContain("moving ·");
    } finally {
      CONTAINER.width = 844;
      CONTAINER.height = 390;
    }
  });

  it.each([true, false])("a custom tile is told whether a touch picks it up while folded (touchDrag.enable: %s), and isRearrangeEnabled stays true", (enable: boolean): void => {
    const seen: Map<string, { rearrange: boolean; touch: boolean | undefined }> = new Map();
    const tiles: TilingTile[] = ["p", "q", "r", "s"].map((id) => ({ id, title: id }));
    CONTAINER.width = 1440;
    CONTAINER.height = 900;
    try {
      render(
        <TilingRenderer
          layout={ROW}
          tiles={tiles}
          config={PHONE}
          interaction={{ dragRecovery: { enable: false }, customCursor: false, touchDrag: { enable } }}
          onLayoutChange={(): void => undefined}
          renderTile={(args: TilingRenderTileProps): React.ReactNode => {
            seen.set(args.tile.id, { rearrange: args.isRearrangeEnabled, touch: args.isTouchRearrangeEnabled });
            return <div data-custom-tile={args.tile.id} />;
          }}
        />,
      );
      advance(40);
      expect(seen.get("p")).toEqual({ rearrange: true, touch: true });
      CONTAINER.width = 844;
      CONTAINER.height = 390;
      act((): void => {
        window.dispatchEvent(new Event("resize"));
      });
      advance(400);
      expect(seen.get("p")).toEqual({ rearrange: true, touch: enable });
    } finally {
      CONTAINER.width = 844;
      CONTAINER.height = 390;
    }
  });
});

describe("the default title bar and the touch flag", (): void => {
  it.each([true, false])("takes no scroll while a touch can pick the pane up, and scrolls while folded without touch drags (touchDrag.enable: %s)", (enable: boolean): void => {
    const tiles: TilingTile[] = ["p", "q", "r", "s"].map((id) => ({ id, title: id }));
    const touchAction = (): string | undefined =>
      document.querySelector<HTMLElement>('[data-hpt-leaf="p"] [data-hpt-tile-header]')?.style.touchAction;
    CONTAINER.width = 1440;
    CONTAINER.height = 900;
    try {
      render(
        <TilingRenderer
          layout={ROW}
          tiles={tiles}
          config={PHONE}
          interaction={{ dragRecovery: { enable: false }, customCursor: false, touchDrag: { enable } }}
          onLayoutChange={(): void => undefined}
        />,
      );
      advance(40);
      // Nothing folds: the title bar keeps a touch from the browser either way.
      expect(touchAction()).toBe("pinch-zoom");
      CONTAINER.width = 844;
      CONTAINER.height = 390;
      act((): void => {
        window.dispatchEvent(new Event("resize"));
      });
      advance(400);
      expect(spines().length).toBeGreaterThan(0);
      expect(touchAction()).toBe(enable ? "pinch-zoom" : "");
    } finally {
      CONTAINER.width = 844;
      CONTAINER.height = 390;
    }
  });
});

describe("TilingDragHandle and the touch flag", (): void => {
  /** The handle's style as rendered. */
  function handleStyle(isTouchRearrangeEnabled: boolean | undefined): { touchAction: string | undefined; color: string } {
    const pane = {
      onHandlePointerDown: (): void => undefined,
      isMultiSelectGroupingEnabled: false,
      onToggleMultiSelect: (): void => undefined,
      ...(isTouchRearrangeEnabled === undefined ? {} : { isTouchRearrangeEnabled }),
    };
    const view: RenderResult = render(<TilingDragHandle pane={pane} style={{ color: "red" }} />);
    const element = view.container.firstElementChild as HTMLElement;
    const style = { touchAction: element.style.touchAction || undefined, color: element.style.color };
    view.unmount();
    return style;
  }

  it("keeps the browser's panning off while a touch can pick up and when the flag is absent; two fingers still zoom", (): void => {
    expect(handleStyle(true)).toEqual({ touchAction: "pinch-zoom", color: "red" });
    expect(handleStyle(undefined)).toEqual({ touchAction: "pinch-zoom", color: "red" });
    expect(handleStyle(false)).toEqual({ touchAction: undefined, color: "red" });
  });
});

describe("a host that keeps its layout through a drop", (): void => {
  /** A controlled single layout whose host never applies a change. */
  function Vetoing({ handle, reported }: { handle: Run["handle"]; reported: TilingLayoutNode[] }): React.ReactElement {
    const tiles: TilingTile[] = ["p", "q", "r", "s"].map((id) => ({ id, title: id }));
    return (
      <TilingRenderer
        ref={handle}
        layout={ROW}
        tiles={tiles}
        config={PHONE}
        onLayoutChange={(next: TilingLayoutNode): void => {
          reported.push(next);
        }}
        interaction={{ dragRecovery: { enable: false }, customCursor: false, paneSwitching: { showTabStrip: false, showSwitcherOverlay: false } }}
      />
    );
  }

  for (const [history, subject, at] of [
    [["s", "r", "q", "p"], "p", "r"],
    [["s", "r", "p", "q"], "r", "s"],
  ] as const) {
    // Both targets are drawn open: a drop on a spine target turns a fold through the focus that follows the drop,
    // which is the focus's doing, not the order's.
    it(`a drop of ${subject} on ${at} (drawn open) the host does not apply stores no order that turns a fold`, (): void => {
      const reported: TilingLayoutNode[] = [];
      const run: Run = { handle: React.createRef<TilingCommandHandle | null>(), host: { set: setOf(false), maximized: null } };
      render(<Vetoing handle={run.handle} reported={reported} />);
      advance(40);
      for (const id of history) focus(run, id);
      const before = [open(), spines()];
      expect(lift(run, subject)).toBe(true);
      const point = dropPoint(ROW, subject, [...history].reverse(), at);
      moveTo(point);
      release({ x: point.x + 1, y: point.y });
      // The drop was reported, and the host kept its layout.
      expect(reported.length).toBe(1);
      expect([open(), spines()]).toEqual(before);
      advance(2000);
      expect([open(), spines()]).toEqual(before);
    });
  }
});

describe("a drop in a folded layout lands where the preview showed", (): void => {
  it("drop p on r: the frame after the drop is the preview's, and focusing another open pane flips no fold", (): void => {
    const run = mount();
    focusInOrder(run);
    const layout = activeLayout(run);
    expect(lift(run, "p")).toBe(true);
    const at = dropPoint(layout, "p", ["p", "q", "r", "s"], "r");
    moveTo(at);
    moveTo({ x: at.x + 1, y: at.y });
    const preview = [open(), spines()];
    release({ x: at.x + 1, y: at.y });
    // The swap committed: pane r took p's place, p r's, each with its own leaf.
    const after = activeLayout(run);
    expect(findLeafById(after, "p")!.tileId).toBe("p");
    expect(readLeafNodeIds(after).indexOf("p")).toBe(readLeafNodeIds(layout).indexOf("r"));
    expect(readLeafNodeIds(after).indexOf("r")).toBe(readLeafNodeIds(layout).indexOf("p"));
    expect([open(), spines()]).toEqual(preview);
    expect(spines()).toEqual(["q"]);
    // The next click: another open pane takes the focus; no fold changes its side.
    for (const id of ["s", "r"]) {
      focus(run, id);
      expect([open(), spines()]).toEqual(preview);
    }
  });

  it("the next click keeps a fold that opens its second side: drop r on s with q open, then focus s and p's slot stays a spine", (): void => {
    const run = mount();
    // Focused s, r, p, then q: the left pair shows q, p on its spine.
    for (const id of ["s", "r", "p", "q"]) focus(run, id);
    expect([open(), spines()]).toEqual([["q", "r", "s"], ["p"]]);
    const layout = activeLayout(run);
    expect(lift(run, "r")).toBe(true);
    const at = dropPoint(layout, "r", ["q", "p", "r", "s"], "s");
    moveTo(at);
    moveTo({ x: at.x + 1, y: at.y });
    const preview = [open(), spines()];
    release({ x: at.x + 1, y: at.y });
    expect(findLeafById(activeLayout(run), "r")!.tileId).toBe("r");
    expect(readLeafNodeIds(activeLayout(run)).indexOf("r")).toBe(readLeafNodeIds(layout).indexOf("s"));
    expect([open(), spines()]).toEqual(preview);
    expect(spines()).toEqual(["p"]);
    for (const id of ["r", "s"]) {
      focus(run, id);
      expect([open(), spines()]).toEqual(preview);
    }
  });

  it("a held pane over a spine holds nothing: the rail reads folded, and a release there puts the layout back", (): void => {
    // The indicator preview draws the lift, so q's spine is drawn while r is held.
    const run = mount({ preview: "indicator" });
    focusInOrder(run);
    const before = activeLayout(run);
    expect(lift(run, "r")).toBe(true);
    // q's segment of the left pair's rail, as drawn.
    const plan = resolveFoldLayoutInOrder(before, AREA, PHONE, ["p", "q", "r", "s"]);
    const rail = plan.folds[0]!.railRect;
    const onSpine: TilingClientPoint = { x: Math.round(rail.x + rail.width / 2), y: 200 };
    moveTo(onSpine);
    moveTo({ x: onSpine.x, y: 201 });
    expect(document.querySelector("[data-hpt-drop-indicator]")).toBeNull();
    // The held look stays: the pane is still lifted.
    expect(document.querySelector('[data-hpt-lifted] [data-hpt-leaf="r"]')).not.toBeNull();
    release({ x: onSpine.x, y: 201 });
    expect(activeLayout(run)).toBe(before);
    expect([open(), spines()]).toEqual([["p", "r", "s"], ["q"]]);
  });

  it("the snap preview too: over the spine painted at home the hold stays home, the strip is read, and a release puts the layout back", (): void => {
    // The snap preview tests the layout with r released, where q is open; the frame on screen at home is the lift, where
    // q is a spine. A strip painted on screen is read as painted and moves nothing.
    const run = mount({ preview: "snap" });
    focusInOrder(run);
    const before = activeLayout(run);
    expect(lift(run, "r")).toBe(true);
    const plan = resolveFoldLayoutInOrder(before, AREA, PHONE, ["p", "q", "r", "s"]);
    const rail = plan.folds[0]!.railRect;
    const onSpine: TilingClientPoint = { x: Math.round(rail.x + rail.width / 2), y: 200 };
    const drag = createLayoutTilingDrag({ layout: before, sourceLeafId: "r", container: CONTAINER, config: PHONE, foldOrder: ["p", "q", "r", "s"] })!;
    // With nothing held that point is a place on q: the base opens it.
    expect(drag.hit("base").placeAt(onSpine)).toMatch(/q$/);
    const viewport: HTMLElement = document.querySelector<HTMLElement>("[data-hpt-viewport]")!;
    moveTo(onSpine);
    moveTo({ x: onSpine.x, y: onSpine.y + 1 });
    expect([viewport.getAttribute("data-hpt-drag-spine"), viewport.getAttribute("data-hpt-drag-held")]).toEqual(["q", "home"]);
    release({ x: onSpine.x, y: onSpine.y + 1 });
    expect(activeLayout(run)).toBe(before);
    expect([open(), spines()]).toEqual([["p", "r", "s"], ["q"]]);
  });

  it("the snap preview, a place held: over the spine its frame paints the hold stays, the strip is read, and a release commits the place as previewed", (): void => {
    const run = mount({ preview: "snap" });
    focusInOrder(run);
    const before = activeLayout(run);
    expect(lift(run, "r")).toBe(true);
    const order = ["p", "q", "r", "s"];
    const drag = createLayoutTilingDrag({ layout: before, sourceLeafId: "r", container: CONTAINER, config: PHONE, foldOrder: order })!;
    const hit = drag.hit("base");
    // r beside p, on its left: the layout it draws then folds p, and p's spine is painted at x = 242..256.
    const take: TilingClientPoint = { x: 24, y: 195 };
    const place = hit.placeAt(take)!;
    expect(place).toBe("beside:left:p");
    const frame = drag.after(hit.heldOf(place)!);
    const strip = paintedSpines(frame).get("p")!;
    const onStrip: TilingClientPoint = { x: Math.round(strip.x + strip.width / 2), y: 195 };
    // With nothing held the strip's point is a place on another pane (the base draws no strip there).
    expect(hit.placeAt(onStrip)).not.toBe(place);
    const viewport: HTMLElement = document.querySelector<HTMLElement>("[data-hpt-viewport]")!;
    moveTo(take);
    moveTo({ x: take.x, y: take.y + 1 });
    expect([viewport.getAttribute("data-hpt-drag-held"), viewport.hasAttribute("data-hpt-drag-spine")]).toEqual(["beside:p:left", false]);
    moveTo(onStrip);
    moveTo({ x: onStrip.x, y: onStrip.y + 1 });
    expect([viewport.getAttribute("data-hpt-drag-held"), viewport.getAttribute("data-hpt-drag-spine")]).toEqual(["beside:p:left", "p"]);
    // The preview paints p as a strip while held; the frame after the release is that preview, with the lifted r
    // (not counted while it is held) drawn open in its new place.
    const [previewOpen, previewSpines] = [open(), spines()];
    expect([previewOpen.includes("r"), previewSpines]).toEqual([false, ["p"]]);
    release({ x: onStrip.x, y: onStrip.y + 1 });
    expect(activeLayout(run)).not.toBe(before);
    expect(readLeafNodeIds(activeLayout(run))).toEqual(["r", "p", "q", "s"]);
    expect([open(), spines()]).toEqual([[...previewOpen, "r"].sort(), previewSpines]);
  });
});

describe("a pane carried into a folded workspace", (): void => {
  for (const variant of ["plain", "maximized", "strict"] as const) {
    it(`takes a drop on a pane drawn open there, and the frame after the drop is the preview (${variant})`, (): void => {
      const run = mount({ two: true, strict: variant === "strict" });
      if (variant === "maximized") {
        act((): void => run.handle.current!.dispatch({ kind: "switch-workspace", workspaceId: "w2" }));
        advance(400);
        act((): void => run.handle.current!.dispatch({ kind: "maximize", leafId: "q" }));
        advance(400);
        act((): void => run.handle.current!.dispatch({ kind: "switch-workspace", workspaceId: "w1" }));
        advance(400);
      }
      GEOMETRY.set("a", { x: 0, y: 0, width: 421, height: 390 });
      GEOMETRY.set("b", { x: 423, y: 0, width: 421, height: 390 });
      expect(lift(run, "a")).toBe(true);
      moveTo(TAB.w2!);
      advance(DWELL_MS + 60);
      advance(60);
      expect(run.host.set.activeId).toBe("w2");
      expect(document.querySelector('[data-hpt-lifted] [data-hpt-leaf="a"]')).not.toBeNull();
      // Over each pane drawn open the drag holds a place.
      const target: string = open().find((id) => id !== "a")!;
      const layout = activeLayout(run);
      const drawnOrder: string[] = [...open(), ...spines()];
      layOutDrawn(layout);
      const box = GEOMETRY.get(target)!;
      const over: TilingClientPoint = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
      moveTo(over);
      moveTo({ x: over.x + 1, y: over.y });
      const preview = [open(), spines()];
      expect(preview[0]).toContain("a");
      release({ x: over.x + 1, y: over.y });
      expect(findLeafById(activeLayout(run), "a")).not.toBeNull();
      expect(activeLayout(run)).not.toBe(layout);
      expect([open(), spines()]).toEqual(preview);
      expect(drawnOrder.length).toBeGreaterThan(0);
      expect(document.querySelector("[data-hpt-lifted]")).toBeNull();
    });
  }

  it("Escape after the carry: the carried pane stays in the workspace it was carried to, open", (): void => {
    const run = mount({ two: true });
    GEOMETRY.set("a", { x: 0, y: 0, width: 421, height: 390 });
    GEOMETRY.set("b", { x: 423, y: 0, width: 421, height: 390 });
    expect(lift(run, "a")).toBe(true);
    moveTo(TAB.w2!);
    advance(DWELL_MS + 60);
    advance(60);
    expect(run.host.set.activeId).toBe("w2");
    act((): void => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    // The settling frame draws the carry's end order; the layout at rest, once the drag is gone, draws the same.
    advance(40);
    const settling = [open(), spines()];
    expect(settling[0]).toContain("a");
    advance(2000);
    expect(document.querySelector("[data-hpt-lifted]")).toBeNull();
    expect(findLeafById(activeLayout(run), "a")).not.toBeNull();
    expect([open(), spines()]).toEqual(settling);
    expect(spines()).not.toContain("a");
  });

  // The workspace carried into was used first: its own focus history puts a pane it drew as a spine ahead of panes it
  // drew open. The end order keeps the open ones ahead, so the layout at rest is the settling frame's.
  for (const history of [
    ["s", "r", "q", "p"],
    ["p", "q", "s", "r"],
    ["r", "s", "p", "q"],
    ["q", "s", "r", "p"],
  ]) {
    it(`Escape after a carry into a workspace focused ${history.join(", ")}: the layout at rest is the settling frame's`, (): void => {
      const run = mount({ two: true });
      act((): void => run.handle.current!.dispatch({ kind: "switch-workspace", workspaceId: "w2" }));
      advance(400);
      for (const id of history) focus(run, id);
      act((): void => run.handle.current!.dispatch({ kind: "switch-workspace", workspaceId: "w1" }));
      advance(400);
      GEOMETRY.set("a", { x: 0, y: 0, width: 421, height: 390 });
      GEOMETRY.set("b", { x: 423, y: 0, width: 421, height: 390 });
      expect(lift(run, "a")).toBe(true);
      moveTo(TAB.w2!);
      advance(DWELL_MS + 60);
      advance(60);
      expect(run.host.set.activeId).toBe("w2");
      act((): void => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
      advance(40);
      const settling = [open(), spines()];
      expect(settling[0]).toContain("a");
      advance(2000);
      expect(document.querySelector("[data-hpt-lifted]")).toBeNull();
      expect([open(), spines()]).toEqual(settling);
      // The order stored is the carry's end order: every pane drawn open ahead of every spine, not the workspace's
      // old history with a spine ahead of an open pane. A focus on another open pane lays the layout out again with
      // that order behind it, and turns no fold.
      laidOrders().length = 0;
      focus(run, settling[0]!.find((id) => id !== "a")!);
      expect([open(), spines()]).toEqual(settling);
      const laid: ReadonlyArray<string> = laidOrders().filter((entry) => entry.layout === activeLayout(run)).at(-1)?.order ?? [];
      expect([...laid].sort()).toEqual([...settling[0]!, ...settling[1]!].sort());
      const firstSpine: number = Math.min(...settling[1]!.map((id) => laid.indexOf(id)));
      for (const id of settling[0]!) expect(laid.indexOf(id)).toBeLessThan(firstSpine);
    });
  }
});

// A pane carried in arrives in mid-drag: its rearm reads at once, at the carry's pointer point, from nothing held. It
// is not primed with home (that is a pickup's start), and it does not wait for the next pointer sample.
describe("a pane carried in on a spring-loaded tab reads at once", (): void => {
  /** The carry's point, over the stage: a tab drawn there takes the held pane to w1 (a | b, then the pane at 488). */
  const AT: TilingClientPoint = { x: 485, y: 200 };
  const tabOverStage = (point: TilingClientPoint): TilingExternalDragHover | null =>
    Math.abs(point.x - AT.x) <= 4 && Math.abs(point.y - AT.y) <= 4
      ? { kind: "workspace-tab", targetId: "tab:w1", workspaceId: "w1", point }
      : hoverAt(point);
  const heldLabel = (): string | null => document.querySelector<HTMLElement>("[data-hpt-viewport]")!.getAttribute("data-hpt-drag-held");

  it("right after the rearm, with no new sample, the read is the hit's own read from nothing held at the carry's point", (): void => {
    const run = mount({ two: true, hover: tabOverStage });
    act((): void => run.handle.current!.dispatch({ kind: "switch-workspace", workspaceId: "w2" }));
    advance(400);
    const pane: string = open()[0]!;
    expect(lift(run, pane)).toBe(true);
    moveTo(AT);
    advance(DWELL_MS + 60);
    advance(60);
    expect(run.host.set.activeId).toBe("w1");
    expect(document.querySelector(`[data-hpt-lifted] [data-hpt-leaf="${pane}"]`)).not.toBeNull();
    // No pointer sample since the carry. The destination folds nothing, so the hit is the plain one on its tree.
    const layout: TilingLayoutNode = activeLayout(run);
    expect(spines()).toEqual([]);
    // The first read at the carry's point: from nothing held, and from home (a pickup's start), on that tree.
    const firstRead = (start?: "home"): unknown => {
      const drag = createLayoutTilingDrag({ layout, sourceLeafId: pane, container: CONTAINER, config: PHONE })!;
      const hit = drag.hit("base", start == null ? {} : { start });
      return hit.read({ shown: hit.targets.find((t) => hit.placeOf(t, AT) !== null) ?? null }, AT).held;
    };
    // Just left of home, inside its edge: the two starts read apart there.
    expect([firstRead(), firstRead("home")]).toEqual([{ kind: "swap", at: "b" }, { kind: "home" }]);
    expect(heldLabel()).toBe("swap:b");
  });
});

describe("the strip: spineSegments scroll", (): void => {
  /** Six panes in a column: on a 360 × 300 screen five fold onto one rail, longer than its box at a 90 px floor. */
  const COLUMN: TilingLayoutNode = ["b", "c", "d", "e", "f"].reduce<TilingLayoutNode>(
    (acc, t, i) => ({ kind: "split", id: `c${i}`, axis: "horizontal", ratio: 1 / (i + 2), first: acc, second: leaf(t) }) as TilingLayoutNode,
    leaf("a"),
  );
  const SCROLL: TilingLayoutConfig = { ...PHONE, fold: { ...(PHONE.fold as object), spineSegments: "scroll", spineSegmentMinPx: 90 } };

  /** The same six panes stacked: on a 360 × 300 screen five fold onto one rail across the top or bottom, scrolling sideways. */
  const STACK: TilingLayoutNode = ["b", "c", "d", "e", "f"].reduce<TilingLayoutNode>(
    (acc, t, i) => ({ kind: "split", id: `v${i}`, axis: "vertical", ratio: 1 / (i + 2), first: acc, second: leaf(t) }) as TilingLayoutNode,
    leaf("a"),
  );
  const STRIP_AREA: Box = { x: 0, y: 0, width: 360, height: 300 };
  /** A sideways fold's rail runs top to bottom (placement's axis "x"); a rail across runs left to right ("y"). */
  const CASES = [
    { name: "a side rail (scrolls top to bottom)", tree: COLUMN, axis: "x" as const },
    { name: "a rail across (scrolls left to right)", tree: STACK, axis: "y" as const },
  ];

  function Column({ config, tree = COLUMN }: { config: TilingLayoutConfig; tree?: TilingLayoutNode }): React.ReactElement {
    const tiles: TilingTile[] = ["a", "b", "c", "d", "e", "f"].map((id) => ({ id, title: `Pane ${id}` }));
    return (
      <TilingRenderer
        layout={tree}
        tiles={tiles}
        config={config}
        dragPreview="indicator"
        onLayoutChange={(): void => undefined}
        interaction={{ dragRecovery: { enable: false }, customCursor: false }}
      />
    );
  }

  /** Renders `tree` on the strip screen under scroll: the drawn rail, its head fold in the drawn layout, and that layout. */
  function strip(tree: TilingLayoutNode): {
    rail: HTMLElement;
    head: number;
    laid: NonNullable<ReturnType<typeof foldLayoutOf>>;
    open0: string;
  } {
    render(<Column config={SCROLL} tree={tree} />);
    advance(40);
    const rail: HTMLElement = [...document.querySelectorAll<HTMLElement>("[data-hpt-fold-rail]")].find(isDrawn)!;
    const splitId: string = rail.getAttribute("data-hpt-fold-rail")!;
    const open0: string = open()[0]!;
    const plan = resolveFoldLayoutInOrder(tree, STRIP_AREA, SCROLL, [open0]);
    for (const [id, rect] of plan.leaves) GEOMETRY.set(id, { ...rect });
    const laid = foldLayoutOf(plan)!;
    const head = laid.folds.findIndex((f, i) => f.railOf === i && f.id === splitId);
    expect(head).toBeGreaterThanOrEqual(0);
    return { rail, head, laid, open0 };
  }

  /** Sets the rail's native scroll offset along its edge. */
  function scrollRail(rail: HTMLElement, axis: "x" | "y", offset: number): void {
    if (axis === "x") rail.scrollTop = offset;
    else rail.scrollLeft = offset;
  }

  function onStripScreen(body: () => void): void {
    CONTAINER.width = STRIP_AREA.width;
    CONTAINER.height = STRIP_AREA.height;
    try {
      body();
    } finally {
      CONTAINER.width = 844;
      CONTAINER.height = 390;
    }
  }

  for (const { name, tree, axis } of CASES) {
    it(`${name}: a scroll container its content length long, its segments where paintedSpines paints them at each offset`, (): void => {
      onStripScreen((): void => {
        const { rail, head, laid } = strip(tree);
        expect(rail.hasAttribute("data-hpt-fold-rail-scroll")).toBe(true);
        expect(rail.className).toContain(axis === "x" ? "overflow-y-auto" : "overflow-x-auto");
        const fold = laid.folds[head]!;
        expect(fold.axis).toBe(axis);
        const along = (r: { x: number; y: number; width: number; height: number }): [number, number] => (axis === "x" ? [r.y, r.height] : [r.x, r.width]);
        const across = (r: { x: number; y: number; width: number; height: number }): [number, number] => (axis === "x" ? [r.x, r.width] : [r.y, r.height]);
        const content: HTMLElement = rail.querySelector<HTMLElement>("[data-hpt-fold-rail-content]")!;
        expect(parseFloat(axis === "x" ? content.style.height : content.style.width)).toBe(fold.railContentLength);
        const [boxStart, boxLength] = along(fold.rail);
        expect(fold.railContentLength).toBeGreaterThan(boxLength);
        for (const offset of [0, 37, fold.railContentLength - boxLength]) {
          scrollRail(rail, axis, offset);
          expect(railScrollOffsetOf(rail, axis)).toBe(offset);
          const painted = paintedSpines(laid, ((_rail, index) => (index === head ? offset : 0)) as RailOffset<string>);
          let checked = 0;
          for (const button of rail.querySelectorAll<HTMLElement>("[data-hpt-fold-spine-leaf]")) {
            const id = button.getAttribute("data-hpt-fold-spine-leaf")!;
            // The DOM rect: the segment's content position in the rail, moved by the scroll offset, cut to the box.
            const start = boxStart + parseFloat(axis === "x" ? button.style.top : button.style.left) - offset;
            const length = parseFloat(axis === "x" ? button.style.height : button.style.width);
            const a0 = Math.max(start, boxStart);
            const a1 = Math.min(start + length, boxStart + boxLength);
            const expected = painted.get(id);
            if (a1 <= a0) {
              expect(expected).toBeUndefined();
              continue;
            }
            expect(expected).toBeDefined();
            const crossStart = across(fold.rail)[0] + parseFloat(axis === "x" ? button.style.left : button.style.top);
            const crossLength = parseFloat(axis === "x" ? button.style.width : button.style.height);
            expect([a0, a1 - a0, crossStart, crossLength]).toEqual([...along(expected!), ...across(expected!)]);
            checked++;
          }
          expect(checked).toBeGreaterThan(0);
        }
      });
    });

    it(`${name}: a held pane over the scrolled rail reads the pane painted there`, (): void => {
      onStripScreen((): void => {
        const { rail, head, laid, open0 } = strip(tree);
        const fold = laid.folds[head]!;
        // A point on the rail, a little way along it: which pane is painted there depends on the offset.
        const point = axis === "x" ? { x: fold.rail.x + fold.rail.width / 2, y: fold.rail.y + 60 } : { x: fold.rail.x + 60, y: fold.rail.y + fold.rail.height / 2 };
        const paneAt = (offset: number): string | undefined => {
          const painted = paintedSpines(laid, ((_rail, index) => (index === head ? offset : 0)) as RailOffset<string>);
          return [...painted].find(([, r]) => point.x >= r.x && point.x <= r.x + r.width && point.y >= r.y && point.y <= r.y + r.height)?.[0];
        };
        const offsets = [0, 45];
        expect(new Set(offsets.map(paneAt)).size).toBe(2);
        const header: HTMLElement = document.querySelector<HTMLElement>(`[data-hpt-leaf="${open0}"] article header`)!;
        const box = GEOMETRY.get(open0)!;
        const press = { x: box.x + box.width / 2, y: box.y + 10 };
        act((): void => pointer(header, "pointerdown", press));
        advance(20);
        moveTo({ x: press.x + 15, y: press.y + 30 });
        moveTo({ x: press.x + 20, y: press.y + 45 });
        expect(document.querySelector(`[data-hpt-lifted] [data-hpt-leaf="${open0}"]`)).not.toBeNull();
        const viewport: HTMLElement = document.querySelector<HTMLElement>("[data-hpt-viewport]")!;
        for (const offset of offsets) {
          scrollRail(rail, axis, offset);
          moveTo(point);
          moveTo({ x: point.x + 0.5, y: point.y + 0.5 });
          expect([offset, viewport.getAttribute("data-hpt-drag-spine")]).toEqual([offset, paneAt(offset)]);
          // A spine takes no drop.
          expect(viewport.getAttribute("data-hpt-drag-held")).toBe("none");
        }
        escape();
        expect(viewport.hasAttribute("data-hpt-drag-spine")).toBe(false);
      });
    });
  }

  it("a scrolling rail across runs left to right, and its labels take their direction from their own text", (): void => {
    onStripScreen((): void => {
      const { rail } = strip(STACK);
      expect(rail.style.direction).toBe("ltr");
      const buttons = [...rail.querySelectorAll<HTMLElement>("[data-hpt-fold-spine-leaf]")];
      expect(buttons.length).toBeGreaterThan(0);
      for (const button of buttons) expect(button.getAttribute("dir")).toBe("auto");
    });
  });

  it("on a right-to-left rail its scrollLeft counts from the right: the offset is converted to one from the left", (): void => {
    const element = document.createElement("div");
    element.style.direction = "rtl";
    document.body.appendChild(element);
    try {
      for (const [name, value] of [["scrollWidth", 600], ["clientWidth", 200], ["scrollLeft", -100]] as const) {
        Object.defineProperty(element, name, { configurable: true, get: (): number => value });
      }
      expect(railScrollOffsetOf(element, "y")).toBe(300);
      element.style.direction = "ltr";
      expect(railScrollOffsetOf(element, "y")).toBe(-100);
    } finally {
      element.remove();
    }
  });

  it("under shrink (the default) the rail never scrolls and has no content element", (): void => {
    CONTAINER.width = 360;
    CONTAINER.height = 300;
    try {
      render(<Column config={PHONE} />);
      advance(40);
      const rail: HTMLElement = [...document.querySelectorAll<HTMLElement>("[data-hpt-fold-rail]")].find(isDrawn)!;
      expect(rail.className).toContain("overflow-hidden");
      expect(rail.querySelector("[data-hpt-fold-rail-content]")).toBeNull();
    } finally {
      CONTAINER.width = 844;
      CONTAINER.height = 390;
    }
  });
});

/**
 * The first hold after an open, recorded (no guard): the place held in the commit that paints the open, whether that
 * frame draws the opened pane open, and whether it leaves the pane under the pointer. `RECORD=1` prints them.
 */
const firstHolds: Array<{ example: string; held: string | null; open: boolean; under: boolean }> = [];

afterAll((): void => {
  if (process.env.RECORD === "1") process.stdout.write(`${JSON.stringify(firstHolds, null, 1)}\n`);
});

/** The held label as placement keys a place (`beside:<at>:<side>` → `beside:<side>:<at>`). */
const placeKeyOf = (label: string): string => {
  const [kind, at, side] = label.split(":");
  return kind === "beside" ? `beside:${side}:${at}` : `${kind}:${at}`;
};

/** After opening `pane`: the frame drawn for the `held` label, whether it draws `pane` open, and with `point` in it. */
function pointUnder(
  layout: TilingLayoutNode,
  config: TilingLayoutConfig,
  liftOrder: ReadonlyArray<string>,
  pane: string,
  point: TilingClientPoint,
  held: string | null,
): { open: boolean; under: boolean } {
  const opened = createLayoutTilingDrag({ layout, sourceLeafId: "intro", container: CONTAINER, config, foldOrder: foldOrderToFront(liftOrder, pane) })!;
  const hit = opened.hit("base");
  const place = held == null || held === "home" || held === "none" || held.startsWith("refused") ? null : hit.heldOf(placeKeyOf(held));
  const frame = held === "home" ? opened.lift : place == null ? opened.base : opened.after(place);
  const r = frame.layout.get(pane);
  return { open: r != null, under: r != null && point.x >= r.x && point.x <= r.x + r.width && point.y >= r.y && point.y <= r.y + r.height };
}

describe("a held pane parked on a spine", (): void => {
  /** The dwell by default. */
  const FIRE: number = 500;
  const viewport = (): HTMLElement => document.querySelector<HTMLElement>("[data-hpt-viewport]")!;
  /** What the drag holds and the strip it reads, as the viewport marks them. */
  const reading = (): [string | null, string | null] => [viewport().getAttribute("data-hpt-drag-held"), viewport().getAttribute("data-hpt-drag-spine")];
  const centre = (r: Box): TilingClientPoint => ({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) });

  /** The strip `pane` is painted at while `subject` is held at home in `layout`, laid out with `order`. */
  function stripAt(layout: TilingLayoutNode, subject: string, order: ReadonlyArray<string>, pane: string, config: TilingLayoutConfig = PHONE): Box {
    const drag = createLayoutTilingDrag({ layout, sourceLeafId: subject, container: CONTAINER, config, foldOrder: order })!;
    const strip: Box | undefined = paintedSpines(drag.lift).get(pane);
    if (strip == null) throw new Error(`${pane} is no strip at the lift`);
    return strip;
  }

  /** One pointer sample at `point`, read on the next frame (the clock stops there: the dwell counts from this read). */
  function sample(point: TilingClientPoint): void {
    act((): void => pointer(window, "pointermove", point));
    act((): void => {
      jest.advanceTimersToNextFrame();
    });
  }

  /** The pointer still at `point` for `ms` after its read. */
  function park(point: TilingClientPoint, ms: number): void {
    sample(point);
    advance(ms);
  }

  /** The order the renderer last laid the active layout out with. */
  const lastOrder = (run: Run): ReadonlyArray<string> => laidOrders().filter((entry) => entry.layout === activeLayout(run)).at(-1)?.order ?? [];

  /** ROW focused s, r, q, p (p q r s drawn: p, r, s open, q a spine), r picked up. */
  function rowWithR(props: Parameters<typeof mount>[0] = {}): { run: Run; before: TilingLayoutNode; onQ: TilingClientPoint } {
    const run = mount(props);
    focusInOrder(run);
    const before = activeLayout(run);
    expect(lift(run, "r")).toBe(true);
    return { run, before, onQ: centre(stripAt(before, "r", ["p", "q", "r", "s"], "q", props.config ?? PHONE)) };
  }

  /** On a phone held upright (390 x 844). */
  function upright(body: () => void): void {
    CONTAINER.width = 390;
    CONTAINER.height = 844;
    try {
      body();
    } finally {
      CONTAINER.width = 844;
      CONTAINER.height = 390;
    }
  }

  it("parking opens the pane at 500 ms, not before, and the held pane's side folds; a drop lands held pane first, opened second", (): void => {
    upright((): void => {
      // The indicator draws the lift for the whole drag, so the open is what is drawn.
      const run = mount({ two: true, preview: "indicator" });
      layOutDrawn(activeLayout(run));
      expect([open(), spines()]).toEqual([["a"], ["b"]]);
      expect(lift(run, "a")).toBe(true);
      const before = activeLayout(run);
      const onB = centre(stripAt(before, "a", ["a", "b"], "b"));
      park(onB, FIRE - 1);
      expect([reading()[1], spines()]).toEqual(["b", ["b"]]);
      advance(1);
      // b is drawn open, and a (held) is a spine on its edge.
      expect([open(), spines()]).toEqual([["b"], ["a"]]);
      // A drop beside b, on its left: the drop's order puts the held pane first, the opened pane second.
      const drag = createLayoutTilingDrag({ layout: before, sourceLeafId: "a", container: CONTAINER, config: PHONE, foldOrder: ["b", "a"] })!;
      // The indicator's hit is on the lift's basis.
      const hit = drag.hit("lift");
      const b = drag.lift.layout.get("b")!;
      let left: TilingClientPoint | null = null;
      for (let x = Math.ceil(b.x); x < b.x + b.width && left == null; x++) {
        const p = { x, y: Math.round(b.y + b.height / 2) };
        if (hit.placeAt(p) === "beside:left:b") left = p;
      }
      expect(left).not.toBeNull();
      sample(left!);
      sample({ x: left!.x, y: left!.y + 1 });
      expect(reading()[0]).toBe("beside:b:left");
      release({ x: left!.x, y: left!.y + 1 });
      expect(readLeafNodeIds(activeLayout(run))).toEqual(["a", "b"]);
      expect(lastOrder(run).slice(0, 2)).toEqual(["a", "b"]);
      expect([open(), spines()]).toEqual([["a"], ["b"]]);
    });
  });

  it("snap: parking opens the pane at 500 ms, not before; b is drawn open and nothing is held while the pointer stays", (): void => {
    upright((): void => {
      const run = mount({ two: true });
      layOutDrawn(activeLayout(run));
      expect(lift(run, "a")).toBe(true);
      const onB = centre(stripAt(activeLayout(run), "a", ["a", "b"], "b"));
      park(onB, FIRE - 1);
      expect([reading(), spines()]).toEqual([["home", "b"], ["b"]]);
      advance(1);
      expect([reading()[0], open(), spines()]).toEqual(["none", ["b"], []]);
    });
  });

  for (const preview of ["snap", "indicator"] as const) {
    it(`the strip painted under the pointer, at home (${preview}): the hold stays, a second read gives the first, and parking opens it`, (): void => {
      const { onQ } = rowWithR({ preview });
      sample(onQ);
      const since: number = performance.now();
      const first = reading();
      expect(first[1]).toBe("q");
      sample({ x: onQ.x, y: onQ.y + 1 });
      expect(reading()).toEqual(first);
      expect(spines()).toEqual(["q"]);
      advance(FIRE - 1 - (performance.now() - since));
      expect(spines()).toEqual(["q"]);
      advance(1);
      expect(spines()).not.toContain("q");
      expect(open()).toContain("q");
    });
  }

  it("a held finger on a phone: the pane picked up by the hold opens the pane whose spine it parks on", (): void => {
    upright((): void => {
      const run = mount({ two: true, preview: "indicator" });
      expect([open(), spines()]).toEqual([["a"], ["b"]]);
      const at = hold(run, "a", LONG_PRESS_MS);
      const onB = centre(stripAt(activeLayout(run), "a", ["a", "b"], "b"));
      moveTo({ x: at.x + 20, y: at.y + 20 }, "touch");
      moveTo(onB, "touch");
      advance(FIRE);
      expect([open(), spines()]).toEqual([["b"], ["a"]]);
      escape();
      expect([open(), spines()]).toEqual([["a"], ["b"]]);
    });
  });

  it("it stays open for the drag; another strip opens its pane and folds the first (one fold); a drop then lands held pane first", (): void => {
    const { run, before, onQ } = rowWithR({ preview: "indicator" });
    park(onQ, FIRE);
    expect([open(), spines()]).toEqual([["q", "s"], ["p"]]);
    // Into s, and wait there: nothing refolds.
    layOutDrawn(before);
    park(centre(GEOMETRY.get("s")!), 600);
    expect([open(), spines()]).toEqual([["q", "s"], ["p"]]);
    // p's strip, in the frame the open drew: p opens and q folds.
    const onP = centre(stripAt(before, "r", ["q", "p", "r", "s"], "p"));
    park(onP, FIRE);
    expect([open(), spines()]).toEqual([["p", "s"], ["q"]]);
    // A release at home stores what was drawn: r first, then the panes drawn open.
    release(centre(GEOMETRY.get("r")!));
    expect(activeLayout(run)).toBe(before);
    expect(lastOrder(run)).toEqual(["r", "p", "s", "q"]);
    expect([open(), spines()]).toEqual([["p", "r", "s"], ["q"]]);
  });

  it("a drop after two opens stores the drop's order: the held pane, the last pane opened, the panes drawn open, then the one folded", (): void => {
    const { run, before, onQ } = rowWithR({ preview: "indicator" });
    park(onQ, FIRE);
    park(centre(stripAt(before, "r", ["q", "p", "r", "s"], "p")), FIRE);
    expect([open(), spines()]).toEqual([["p", "s"], ["q"]]);
    const drag = createLayoutTilingDrag({ layout: before, sourceLeafId: "r", container: CONTAINER, config: PHONE, foldOrder: ["p", "q", "r", "s"] })!;
    const onS = centre(drag.lift.layout.get("s")!);
    expect(drag.hit("lift").placeAt(onS)).toBe("swap:s");
    sample(onS);
    sample({ x: onS.x, y: onS.y + 1 });
    expect(reading()[0]).toBe("swap:s");
    release({ x: onS.x, y: onS.y + 1 });
    const stored = lastOrder(run);
    expect(stored.slice(0, 2)).toEqual(["r", "p"]);
    expect(stored.indexOf("q")).toBeGreaterThan(stored.indexOf("s"));
  });

  it("a release that places nothing after an open keeps what was drawn: at home, and over another strip before it fires", (): void => {
    for (const where of ["home", "strip"] as const) {
      const { run, before, onQ } = rowWithR();
      park(onQ, FIRE);
      expect(open()).toContain("q");
      const home = centre(GEOMETRY.get("r")!);
      sample(home);
      expect(reading()[0]).toBe("home");
      // From home, p's strip in the frame drawn (the lift after the open): the hold stays home.
      const at = where === "home" ? home : centre(stripAt(before, "r", ["q", "p", "r", "s"], "p"));
      sample(at);
      expect(reading()[0]).toBe("home");
      release(at);
      expect(activeLayout(run)).toBe(before);
      expect([where, open(), spines()]).toEqual([where, ["q", "r", "s"], ["p"]]);
      cleanup();
    }
  });

  it("Escape undoes every open: the order at pick-up, byte for byte", (): void => {
    const { run, before, onQ } = rowWithR();
    const pickedUp = lastOrder(run);
    park(onQ, FIRE);
    expect(open()).toContain("q");
    escape();
    expect(activeLayout(run)).toBe(before);
    expect([open(), spines()]).toEqual([["p", "r", "s"], ["q"]]);
    expect(lastOrder(run)).toEqual(pickedUp);
  });

  /** w2 focused s, r, q, p; a carried there from w1 on its tab. */
  function carryA(): Run {
    // The indicator draws the lift for the whole drag, so an open is what is drawn.
    const run = mount({ two: true, preview: "indicator" });
    act((): void => run.handle.current!.dispatch({ kind: "switch-workspace", workspaceId: "w2" }));
    advance(400);
    for (const id of ["s", "r", "q", "p"]) focus(run, id);
    act((): void => run.handle.current!.dispatch({ kind: "switch-workspace", workspaceId: "w1" }));
    advance(400);
    GEOMETRY.set("a", { x: 0, y: 0, width: 421, height: 390 });
    GEOMETRY.set("b", { x: 423, y: 0, width: 421, height: 390 });
    expect(lift(run, "a")).toBe(true);
    moveTo(TAB.w2!);
    advance(DWELL_MS + 60);
    advance(60);
    expect(run.host.set.activeId).toBe("w2");
    return run;
  }

  /** The first point on the line `y` whose read names a strip (other than `not`), scanning left to right. */
  function stripOnLine(y: number, not: ReadonlyArray<string> = []): { point: TilingClientPoint; pane: string } | null {
    for (let x = 1; x < CONTAINER.width; x += 2) {
      sample({ x, y });
      const pane = reading()[1];
      if (pane != null && !not.includes(pane)) return { point: { x, y }, pane };
    }
    return null;
  }

  it("Escape after a carry and an open: the carry's end order on the lift it arrived with, as without the open", (): void => {
    const ends: string[][][] = [];
    for (const withOpen of [false, true]) {
      carryA();
      if (withOpen) {
        const found = stripOnLine(200, ["a"]);
        expect(found).not.toBeNull();
        const drawn = spines();
        park(found!.point, FIRE);
        expect(spines()).not.toEqual(drawn);
      }
      escape();
      advance(2000);
      ends.push([open(), spines()]);
      cleanup();
    }
    expect(ends[1]).toEqual(ends[0]);
  });

  it("switches: springLoad false or null opens nothing and arms no dwell; {} fires at 500 ms; dwellMs 0 and a negative one on the first tick", (): void => {
    // The dwell's timer is the window's (through the renderer's frame loop): none is armed for the dwell's length.
    const timers = jest.spyOn(window, "setTimeout");
    try {
      for (const springLoad of [false, null] as const) {
        timers.mockClear();
        const { onQ } = rowWithR({ config: { ...PHONE, fold: { ...(PHONE.fold as TilingFoldConfig), springLoad } } });
        park(onQ, 2 * FIRE);
        expect([String(springLoad), reading()[1], spines()]).toEqual([String(springLoad), "q", ["q"]]);
        expect(timers.mock.calls.filter((call: unknown[]): boolean => call[1] === FIRE)).toEqual([]);
        cleanup();
      }
      for (const [springLoad, fires] of [
        [{}, FIRE],
        [{ dwellMs: 0 }, 0],
        [{ dwellMs: -40 }, 0],
      ] as const) {
        const { onQ } = rowWithR({ config: { ...PHONE, fold: { ...(PHONE.fold as TilingFoldConfig), springLoad } } });
        sample(onQ);
        if (fires > 0) {
          advance(fires - 1);
          expect(spines()).toEqual(["q"]);
        }
        advance(1);
        expect([JSON.stringify(springLoad), open().includes("q"), spines().includes("q")]).toEqual([JSON.stringify(springLoad), true, false]);
        cleanup();
      }
    } finally {
      timers.mockRestore();
    }
  });

  // After an open, the person sees it. From the fire until the pointer first leaves the box (the segment as painted
  // when the open fired, grown by the margin a held place lets go at): nothing is held, the frame is the one drawn for
  // nothing held: the rebuilt base under snap, the rebuilt lift under the indicator, P is drawn open in every frame, no dwell runs, a release places nothing and stores the end order, and Escape gives
  // back the pickup. The first read after leaving equals the hit's read from nothing held at that point.
  describe("after an open, the person sees it", (): void => {
    // A tree of the golden set on a phone held upright: six panes, A and B open, the rest on strips. Picking up A and
    // parking on E's strip opens E; F's strip then lies under the pointer.
    const TREE: TilingLayoutNode = goldenTrees().find((t) => t.name === "plain-1")!.tree;
    const tileOf = (id: string): string => findLeafById(TREE, id)!.tileId;
    /** Mounted (snap unless named), A picked up and parked on E's strip until it opens: the strip's box and the point parked at. */
    function openE(preview: "snap" | "indicator" = "snap"): { box: Box; at: TilingClientPoint; pickedUp: [string[], string[]] } {
      render(
        <TilingRenderer
          layout={TREE}
          tiles={readLeafNodeIds(TREE).map((id) => ({ id: tileOf(id), title: id }))}
          config={PHONE}
          dragPreview={preview}
          onLayoutChange={(): void => undefined}
          interaction={{ dragRecovery: { enable: false }, customCursor: false }}
        />,
      );
      advance(40);
      const pickedUp: [string[], string[]] = [open(), spines()];
      const drag = createLayoutTilingDrag({ layout: TREE, sourceLeafId: "L-A", container: CONTAINER, config: PHONE })!;
      for (const [id, rect] of resolveFoldLayoutInOrder(TREE, { x: 0, y: 0, ...CONTAINER }, PHONE, drag.lift.order).leaves) GEOMETRY.set(tileOf(id), { ...rect });
      const a = GEOMETRY.get("A")!;
      const header: HTMLElement = document.querySelector<HTMLElement>('[data-hpt-leaf="A"] article header')!;
      act((): void => pointer(header, "pointerdown", { x: a.x + a.width / 2, y: a.y + 10 }));
      advance(20);
      moveTo({ x: a.x + a.width / 2 + 15, y: a.y + 40 });
      moveTo({ x: a.x + a.width / 2 + 20, y: a.y + 55 });
      const box: Box = paintedSpines(drag.lift).get("E")!;
      const at = centre(box);
      park(at, FIRE);
      return { box, at, pickedUp };
    }
    /** The held label of the hit's own read at `p` from nothing held, on the drag laid out with E first. */
    function ordinaryAt(p: TilingClientPoint): string {
      const drag = createLayoutTilingDrag({ layout: TREE, sourceLeafId: "L-A", container: CONTAINER, config: PHONE })!;
      const opened = createLayoutTilingDrag({ layout: TREE, sourceLeafId: "L-A", container: CONTAINER, config: PHONE, foldOrder: foldOrderToFront(drag.lift.order, "E") })!;
      const hit = opened.hit("base");
      hit.read({ shown: null }, { x: -1e5, y: -1e5 });
      const held = hit.read({ shown: hit.targets.find((t) => hit.placeOf(t, p) !== null) ?? null }, p).held;
      if (held == null) return "none";
      if (held.kind === "home") return "home";
      return held.kind === "beside" ? `beside:${held.at}:${held.side}` : `${held.kind}:${held.at}`;
    }
    function upright(body: () => void): void {
      CONTAINER.width = 390;
      CONTAINER.height = 844;
      try {
        body();
      } finally {
        CONTAINER.width = 844;
        CONTAINER.height = 390;
      }
    }

    it("held still, and jittering inside the box, for 2 s: nothing held, E drawn open in every frame, no second open", (): void => {
      upright((): void => {
        const { box, at } = openE();
        const shown: string[] = [];
        for (let t = 0; t < 2000; t += 100) {
          shown.push(`${reading()[0]} ${open().includes("E")} ${spines().includes("E")}`);
          // A hand's jitter inside the segment.
          sample({ x: at.x + (t % 200 === 0 ? 0.5 : -0.5), y: Math.min(box.y + box.height, at.y + (t % 300 === 0 ? 1 : 0)) });
          advance(100 - 16);
        }
        expect(new Set(shown)).toEqual(new Set(["none true false"]));
      });
    });

    it("a host handing back an equal tree as a new object on every frame: the dwell still opens E at 500 ms, and the settle holds nothing", (): void => {
      upright((): void => {
        let dwells = 0;
        for (let run = 0; run < 10; run += 1) {
          const setTree: { current: (tree: TilingLayoutNode) => void } = { current: (): void => undefined };
          function Rerendering(): React.ReactElement {
            const [tree, set] = React.useState<TilingLayoutNode>(TREE);
            React.useLayoutEffect((): void => {
              setTree.current = set;
            }, [set]);
            return (
              <TilingRenderer
                layout={tree}
                tiles={readLeafNodeIds(TREE).map((id) => ({ id: tileOf(id), title: id }))}
                config={PHONE}
                onLayoutChange={(): void => undefined}
                interaction={{ dragRecovery: { enable: false }, customCursor: false }}
              />
            );
          }
          const view = render(<Rerendering />);
          advance(40);
          const equalTree = (): void => act((): void => setTree.current(JSON.parse(JSON.stringify(TREE)) as TilingLayoutNode));
          const drag = createLayoutTilingDrag({ layout: TREE, sourceLeafId: "L-A", container: CONTAINER, config: PHONE })!;
          for (const [id, rect] of resolveFoldLayoutInOrder(TREE, { x: 0, y: 0, ...CONTAINER }, PHONE, drag.lift.order).leaves) GEOMETRY.set(tileOf(id), { ...rect });
          const a = GEOMETRY.get("A")!;
          const header: HTMLElement = document.querySelector<HTMLElement>('[data-hpt-leaf="A"] article header')!;
          act((): void => pointer(header, "pointerdown", { x: a.x + a.width / 2, y: a.y + 10 }));
          advance(20);
          moveTo({ x: a.x + a.width / 2 + 15, y: a.y + 40 });
          moveTo({ x: a.x + a.width / 2 + 20, y: a.y + 55 });
          const box: Box = paintedSpines(drag.lift).get("E")!;
          const at = centre(box);
          // The dwell, with a host re-render before every frame: E is not open before 500 ms, and is at 500 ms.
          sample(at);
          for (let t = 0; t < FIRE - 50; t += 50) {
            equalTree();
            advance(50);
          }
          expect({ run, early: open().includes("E") }).toEqual({ run, early: false });
          equalTree();
          advance(50);
          expect({ run, opened: open().includes("E") }).toEqual({ run, opened: true });
          dwells += 1;
          // The settle, still re-rendered on every frame and jittering inside the box: nothing held, no second open.
          const shown: string[] = [];
          for (let t = 0; t < 1000; t += 100) {
            equalTree();
            shown.push(`${reading()[0]} ${open().includes("E")} ${spines().includes("E")}`);
            sample({ x: at.x + (t % 200 === 0 ? 0.5 : -0.5), y: Math.min(box.y + box.height, at.y + (t % 300 === 0 ? 1 : 0)) });
            advance(100 - 16);
          }
          expect({ run, shown: [...new Set(shown)] }).toEqual({ run, shown: ["none true false"] });
          act((): void => pointer(window, "pointerup", at));
          advance(400);
          view.unmount();
        }
        expect(dwells).toBeGreaterThanOrEqual(10);
      });
    });

    for (const preview of ["snap", "indicator"] as const) {
      it(`${preview}: during the settle the frame drawn is the one for nothing held (${preview === "snap" ? "the rebuilt base" : "the rebuilt lift"})`, (): void => {
        upright((): void => {
          const { box, at } = openE(preview);
          const drag = createLayoutTilingDrag({ layout: TREE, sourceLeafId: "L-A", container: CONTAINER, config: PHONE })!;
          const opened = createLayoutTilingDrag({ layout: TREE, sourceLeafId: "L-A", container: CONTAINER, config: PHONE, foldOrder: foldOrderToFront(drag.lift.order, "E") })!;
          const size = (width: number, height: number): string => `${Math.round(width * 10) / 10} x ${Math.round(height * 10) / 10}`;
          /** Each strip a frame paints, by tile, with its size (the held pane is drawn lifted, not in the frame). */
          const stripsOf = (frame: typeof opened.base): string[] =>
            [...paintedSpines(frame)].filter(([tile]) => tile !== "A").map(([tile, r]) => `${tile} ${size(r.width, r.height)}`).sort();
          /** Each strip drawn, by tile, with its size. */
          const stripsDrawn = (): string[] =>
            [...document.querySelectorAll<HTMLElement>("[data-hpt-fold-spine-leaf]")]
              .filter(isDrawn)
              .map((element) => `${tileOf(element.getAttribute("data-hpt-fold-spine-leaf")!)} ${size(parseFloat(element.style.width), parseFloat(element.style.height))}`)
              .sort();
          // The same strips, at other sizes: the base gives E the whole height, the lift shares it with A.
          expect(stripsOf(opened.base)).not.toEqual(stripsOf(opened.lift));
          const expected: string[] = stripsOf(preview === "snap" ? opened.base : opened.lift);
          for (const point of [at, { x: at.x + 0.5, y: Math.min(box.y + box.height, at.y + 1) }]) {
            sample(point);
            expect([reading()[0], open(), stripsDrawn()]).toEqual(["none", ["E"], expected]);
          }
        });
      });
    }

    it("a release during the settle places nothing and keeps E open; Escape gives back the pick-up", (): void => {
      upright((): void => {
        const { at } = openE();
        release(at);
        expect(document.querySelector("[data-hpt-lifted]")).toBeNull();
        expect([open().includes("E"), spines().includes("E")]).toEqual([true, false]);
        cleanup();
        const second = openE();
        escape();
        expect([open(), spines()]).toEqual(second.pickedUp);
      });
    });

    it("a pointer cancel during the settle is an Escape: the pick-up comes back", (): void => {
      upright((): void => {
        const { at, pickedUp } = openE();
        expect(open()).toContain("E");
        act((): void => pointer(window, "pointercancel", at));
        advance(800);
        expect(document.querySelector("[data-hpt-lifted]")).toBeNull();
        expect([open(), spines()]).toEqual(pickedUp);
      });
    });

    it("the first read after leaving the box is the hit's own read from nothing held there; inside the margin it still settles", (): void => {
      upright((): void => {
        const { box } = openE();
        // The margin across the 14 px segment: the hit's edge measure, at most a quarter of the extent.
        const edge = Math.min(6, box.width / 4);
        const inside = { x: box.x - edge + 0.5, y: box.y + box.height / 2 };
        sample(inside);
        expect(reading()[0]).toBe("none");
        // Past the capped margin, still inside the uncapped one (6 px): left the box.
        const past = { x: box.x - edge - 1, y: box.y + box.height / 2 };
        sample(past);
        expect(reading()[0]).toBe(ordinaryAt(past));
        expect(reading()[0]).not.toBe("none");
        const out = { x: box.x - edge - 40, y: box.y + box.height / 2 };
        sample(out);
        expect(reading()[0]).toBe(ordinaryAt(out));
        expect(reading()[0]).not.toBe("none");
      });
    });

    it("the box is the segment, not the rail: along the rail onto another strip, that strip's own dwell opens it", (): void => {
      upright((): void => {
        const { box } = openE();
        const drag = createLayoutTilingDrag({ layout: TREE, sourceLeafId: "L-A", container: CONTAINER, config: PHONE })!;
        const opened = createLayoutTilingDrag({ layout: TREE, sourceLeafId: "L-A", container: CONTAINER, config: PHONE, foldOrder: foldOrderToFront(drag.lift.order, "E") })!;
        // The rebuilt base draws F's strip along the whole rail E's box lay on: a point of it far from the box.
        const [pane, rect] = [...paintedSpines(opened.base)].find(([, r]) => r.x <= box.x && r.x + r.width >= box.x + box.width && r.height > box.height + 200)!;
        expect(pane).toBe("F");
        sample({ x: rect.x + rect.width / 2, y: box.y > rect.y + 200 ? rect.y + 100 : rect.y + rect.height - 100 });
        expect(reading()[1]).toBe(pane);
        advance(FIRE);
        expect(open()).toContain(pane);
      });
    });

    it("a rebuild for a new stage ends the settle: the next read is the hit's own", (): void => {
      const { onQ } = rowWithR();
      park(onQ, FIRE);
      sample({ x: onQ.x, y: onQ.y + 1 });
      expect(reading()[0]).toBe("none");
      CONTAINER.width = 860;
      try {
        act((): void => {
          window.dispatchEvent(new Event("resize"));
        });
        advance(400);
        sample(onQ);
        expect(reading()[0]).not.toBe("none");
      } finally {
        CONTAINER.width = 844;
      }
    });

    it("a rebuild reads at once at the last pointer point, from nothing held: no new sample, and not primed with home", (): void => {
      const { onQ } = rowWithR();
      park(onQ, FIRE);
      const last: TilingClientPoint = { x: onQ.x, y: onQ.y + 1 };
      sample(last);
      expect(reading()[0]).toBe("none");
      CONTAINER.width = 860;
      try {
        act((): void => {
          window.dispatchEvent(new Event("resize"));
        });
        act((): void => {
          jest.advanceTimersToNextFrame();
        });
        // No pointer sample since the resize. The settle's "none" is the old session's; the rebuilt session read at
        // `last` from nothing held, where the base draws q open: a place on q, not home (home is the pickup's start).
        const [held] = reading();
        expect(held).not.toBe("none");
        expect(held).not.toBe("home");
        expect(held).toMatch(/q/);
      } finally {
        CONTAINER.width = 844;
      }
    });

    it("the settle ends with its drag: the next drag reads the old box as any point", (): void => {
      const { run, onQ } = rowWithR();
      park(onQ, FIRE);
      expect(reading()[0]).toBe("none");
      release(onQ);
      expect(document.querySelector("[data-hpt-lifted]")).toBeNull();
      expect(lift(run, "r")).toBe(true);
      sample(onQ);
      sample({ x: onQ.x, y: onQ.y + 1 });
      expect(reading()[0]).not.toBe("none");
    });

    it("a drag that ends while dwelling leaves no dwell behind: a new drag soon after waits its own full dwell", (): void => {
      const { run, onQ } = rowWithR();
      park(onQ, 200);
      act((): void => pointer(window, "pointerup", onQ));
      advance(20);
      expect(document.querySelector("[data-hpt-lifted]")).toBeNull();
      // Picked up again within the old dwell's last 300 ms: its timer must not open q in this drag.
      expect(lift(run, "r")).toBe(true);
      advance(300);
      expect(spines()).toContain("q");
      park(onQ, FIRE - 1);
      expect(spines()).toContain("q");
      advance(1);
      expect(spines()).not.toContain("q");
    });

    it("a drag that ends 400 ms into a dwell, and a new drag whose first move lands on that strip: no open before the new drag's own full wait", (): void => {
      // The indicator: its first read over a strip of the lift names the strip, so the new drag dwells there at once.
      const { run, onQ } = rowWithR({ preview: "indicator" });
      park(onQ, 400);
      act((): void => pointer(window, "pointerup", onQ));
      advance(20);
      expect(document.querySelector("[data-hpt-lifted]")).toBeNull();
      // r, focused by the first pick-up, now leads the order: q's strip where this lift paints it.
      const onQAgain: TilingClientPoint = centre(stripAt(activeLayout(run), "r", lastOrder(run), "q"));
      layOutDrawn(activeLayout(run));
      const r: Box = GEOMETRY.get("r")!;
      const header: HTMLElement = document.querySelector<HTMLElement>('[data-hpt-leaf="r"] article header')!;
      act((): void => pointer(header, "pointerdown", { x: r.x + r.width / 2, y: r.y + 10 }));
      advance(20);
      sample(onQAgain);
      expect(document.querySelector('[data-hpt-lifted] [data-hpt-leaf="r"]')).not.toBeNull();
      expect(reading()[1]).toBe("q");
      // The old dwell would have fired 100 ms after its drag ended; the new one waits its own 500 ms.
      advance(FIRE - 20);
      expect(spines()).toContain("q");
      advance(40);
      expect(spines()).not.toContain("q");
    });

    it("snap: a drag starts at home; a first move straight onto a strip of the lift holds home, names the strip and opens it after the wait", (): void => {
      const run = mount({ preview: "snap" });
      focusInOrder(run);
      const before = activeLayout(run);
      const onQ: TilingClientPoint = centre(stripAt(before, "r", ["p", "q", "r", "s"], "q"));
      // From nothing held that point is a place on q: the base draws q open there.
      const drag = createLayoutTilingDrag({ layout: before, sourceLeafId: "r", container: CONTAINER, config: PHONE, foldOrder: ["p", "q", "r", "s"] })!;
      expect(drag.hit("base").placeAt(onQ)).toMatch(/q$/);
      layOutDrawn(before);
      const r: Box = GEOMETRY.get("r")!;
      const header: HTMLElement = document.querySelector<HTMLElement>('[data-hpt-leaf="r"] article header')!;
      act((): void => pointer(header, "pointerdown", { x: r.x + r.width / 2, y: r.y + 10 }));
      advance(20);
      // The first move lands on q's strip: the read from home there keeps home, the frame stays the lift.
      sample(onQ);
      expect(document.querySelector('[data-hpt-lifted] [data-hpt-leaf="r"]')).not.toBeNull();
      expect(reading()).toEqual(["home", "q"]);
      expect(spines()).toContain("q");
      advance(FIRE - 20);
      expect([reading(), spines().includes("q")]).toEqual([["home", "q"], true]);
      advance(40);
      expect(spines()).not.toContain("q");
    });

    it("after an open that folds the held pane, parking on the held pane's own strip opens nothing", (): void => {
      upright((): void => {
        // The indicator draws the lift, where the open folds the held pane onto a strip of its own.
        const run = mount({ two: true, preview: "indicator" });
        layOutDrawn(activeLayout(run));
        expect(lift(run, "a")).toBe(true);
        const before = activeLayout(run);
        park(centre(stripAt(before, "a", ["a", "b"], "b")), FIRE);
        expect([open(), spines()]).toEqual([["b"], ["a"]]);
        // a's own strip in the lift after the open (b first): leave the box for it and wait.
        park(centre(stripAt(before, "a", ["b", "a"], "a")), 2 * FIRE);
        expect([reading()[1], open(), spines()]).toEqual(["a", ["b"], ["a"]]);
      });
    });
  });

  it("the open survives a rebuild: a new stage size mid-drag keeps the opened order", (): void => {
    const { onQ } = rowWithR({ preview: "indicator" });
    park(onQ, FIRE);
    expect([open(), spines()]).toEqual([["q", "s"], ["p"]]);
    CONTAINER.width = 860;
    try {
      act((): void => {
        window.dispatchEvent(new Event("resize"));
      });
      advance(400);
      sample({ x: 600, y: 200 });
      expect([open(), spines()]).toEqual([["q", "s"], ["p"]]);
    } finally {
      CONTAINER.width = 844;
    }
  });

  it("the maximized pane: the drag draws the tree folded, parking opens a strip, and the maximize waits for the drag's end", (): void => {
    const run = mount({ maximized: "q", preview: "indicator" });
    GEOMETRY.set("q", { ...AREA });
    const header: HTMLElement = document.querySelector<HTMLElement>('[data-hpt-leaf="q"] article header')!;
    act((): void => pointer(header, "pointerdown", { x: 400, y: 10 }));
    advance(20);
    moveTo({ x: 430, y: 70 });
    moveTo({ x: 440, y: 100 });
    expect([spines(), run.host.maximized]).toEqual([["p"], null]);
    const onP = stripOnLine(200);
    expect(onP?.pane).toBe("p");
    park(onP!.point, FIRE);
    expect([spines(), run.host.maximized]).toEqual([["q"], null]);
    escape();
    expect(run.host.maximized).toBe("q");
  });

  describe("a strip can be reached: the site's first screen at 844 x 390", (): void => {
    // The site's home tree on its wide config; its stage is 820 x 274 at (12, 63) of the viewport, so a viewport point
    // is the stage's plus (12, 63). discoverability's strip is painted at [12, 317, 202.2, 20] there.
    const HOME: TilingLayoutNode = split(
      "home-root",
      0.26,
      {
        kind: "split",
        id: "home-intro-stack",
        axis: "vertical",
        ratio: 0.675,
        first: { kind: "group", id: "hero", activeMemberId: "intro", members: [leaf("intro"), leaf("proof"), leaf("scenarios")] },
        second: leaf("discoverability"),
      } as TilingLayoutNode,
      split("home-features-rest", 0.365, leaf("features"), split("home-install-uses", 0.585, leaf("install"), leaf("usecases"))),
    );
    const WIDE: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8, fold: { minPanePx: 180, spineSizePx: 20 } };
    const STAGE = { x: 12, y: 63 };
    const toStage = (p: TilingClientPoint): TilingClientPoint => ({ x: p.x - STAGE.x, y: p.y - STAGE.y });
    /** Points from `a` through each of `rest` in 1 px steps, every point sampled. */
    const pathOf = (a: TilingClientPoint, ...rest: TilingClientPoint[]): TilingClientPoint[] => {
      const out: TilingClientPoint[] = [a];
      let from = a;
      for (const b of rest) {
        const n = Math.max(1, Math.ceil(Math.hypot(b.x - from.x, b.y - from.y)));
        for (let i = 1; i <= n; i++) out.push({ x: from.x + ((b.x - from.x) * i) / n, y: from.y + ((b.y - from.y) * i) / n });
        from = b;
      }
      return out;
    };

    function Home(): React.ReactElement {
      const [tree, setTree] = React.useState<TilingLayoutNode>(HOME);
      const tiles: TilingTile[] = ["intro", "proof", "scenarios", "discoverability", "features", "install", "usecases"].map((id) => ({ id, title: id }));
      return (
        <TilingRenderer
          layout={tree}
          tiles={tiles}
          config={WIDE}
          dragPreview="snap"
          onLayoutChange={setTree}
          interaction={{ dragRecovery: { enable: false }, customCursor: false, paneSwitching: { showTabStrip: false, showSwitcherOverlay: false } }}
        />
      );
    }

    for (const [name, ...through] of [
      ["straight to the strip", { x: 113, y: 327 }],
      ["to the strip's bottom edge", { x: 113, y: 335 }],
      ["over its own place, then down to the strip", { x: 113, y: 197 }, { x: 113, y: 327 }],
    ] as const) {
      it(`from home ${name} in 1 px steps: no sample changes the hold or moves the strip, the strip is read, and 500 ms there opens it`, (): void => {
        CONTAINER.width = 820;
        CONTAINER.height = 274;
        try {
          render(<Home />);
          advance(40);
          const drawn = createLayoutTilingDrag({ layout: HOME, sourceLeafId: "intro", container: CONTAINER, config: WIDE })!;
          const plan = resolveFoldLayoutInOrder(HOME, { x: 0, y: 0, ...CONTAINER }, WIDE, drawn.lift.order);
          for (const [id, rect] of plan.leaves) GEOMETRY.set(id, { ...rect });
          expect(paintedSpines(drawn.lift).get("discoverability")).toEqual({ x: 0, y: 254, width: expect.closeTo(202.2, 1), height: 20 });
          expect(spines()).toEqual(["discoverability"]);
          const header: HTMLElement = document.querySelector<HTMLElement>('[data-hpt-leaf="intro"] article header')!;
          act((): void => pointer(header, "pointerdown", toStage({ x: 60, y: 80 })));
          advance(20);
          moveTo(toStage({ x: 70, y: 100 }));
          moveTo(toStage({ x: 81.1, y: 118.5 }));
          expect(document.querySelector("[data-hpt-lifted]")).not.toBeNull();
          const path = pathOf({ x: 81.1, y: 118.5 }, ...through).map(toStage);
          const off: string[] = [];
          for (const p of path) {
            sample(p);
            const [held] = reading();
            if ((held !== "home" || !spines().includes("discoverability")) && off.length < 4) off.push(`${JSON.stringify(p)}: ${held}, strips ${spines().join(",")}`);
          }
          expect(off).toEqual([]);
          const end = path.at(-1)!;
          // At the strip's bottom edge, as on the strip: the strip is read.
          sample(toStage({ x: 113, y: 335 }));
          expect(reading()).toEqual(["home", "discoverability"]);
          sample(end);
          expect(reading()).toEqual(["home", "discoverability"]);
          advance(FIRE);
          // The open fired, and it is seen: while the pointer stays on the segment nothing is held and the rebuilt base
          // draws discoverability open.
          expect([reading()[0], open().includes("discoverability"), spines().includes("discoverability")]).toEqual(["none", true, false]);
          firstHolds.push({ example: `row: ${name}`, held: reading()[0], ...pointUnder(HOME, WIDE, drawn.lift.order, "discoverability", end, reading()[0]) });
        } finally {
          CONTAINER.width = 844;
          CONTAINER.height = 390;
        }
      });
    }
  });

  it("a group's strip names its drawn tab, and the open keeps that tab active", (): void => {
    // p | [q, a] (a drawn) on the left, r | s on the right.
    const GROUPED: TilingLayoutNode = split(
      "row",
      0.5,
      split("left", 0.5, leaf("p"), { kind: "group", id: "g", activeMemberId: "a", members: [leaf("q"), leaf("a")] } as TilingLayoutNode),
      split("right", 0.5, leaf("r"), leaf("s")),
    );
    const trees: TilingLayoutNode[] = [];
    function Grouped(): React.ReactElement {
      const [tree, setTree] = React.useState<TilingLayoutNode>(GROUPED);
      const tiles: TilingTile[] = ["a", "p", "q", "r", "s"].map((id) => ({ id, title: id }));
      return (
        <TilingRenderer
          layout={tree}
          tiles={tiles}
          config={PHONE}
          dragPreview="indicator"
          onLayoutChange={(next: TilingLayoutNode): void => {
            trees.push(next);
            setTree(next);
          }}
          interaction={{ dragRecovery: { enable: false }, customCursor: false, paneSwitching: { showTabStrip: false, showSwitcherOverlay: false } }}
        />
      );
    }
    render(<Grouped />);
    advance(40);
    const folded = spines();
    // The group folds; a hidden tab has no strip: the group's strip is named for the tab it draws.
    expect([folded, open()]).toEqual([["a"], ["p", "r", "s"]]);
    const drawnBefore = open();
    layOutDrawn(GROUPED);
    const header: HTMLElement = document.querySelector<HTMLElement>('[data-hpt-leaf="r"] article header')!;
    const box = GEOMETRY.get("r")!;
    act((): void => pointer(header, "pointerdown", { x: box.x + box.width / 2, y: box.y + 10 }));
    advance(20);
    moveTo({ x: box.x + box.width / 2 + 30, y: box.y + 70 });
    moveTo({ x: box.x + box.width / 2 + 45, y: box.y + 100 });
    const found = stripOnLine(200);
    expect(found?.pane).toBe("a");
    park(found!.point, FIRE);
    // The group opens on the tab it drew; q stays hidden.
    expect([open(), spines()]).toEqual([["a", "s"], ["p"]]);
    escape();
    expect(open()).toEqual(drawnBefore);
    // No tree change: the group still draws a.
    expect(trees.every((tree) => JSON.stringify(tree).includes('"activeMemberId":"a"'))).toBe(true);
  });

  describe("on a scrolling side rail (360 x 300)", (): void => {
    /** Six panes side by side: one open, five on one rail down the side, longer than its box at a 90 px floor. */
    const SIDE: TilingLayoutNode = ["b", "c", "d", "e", "f"].reduce<TilingLayoutNode>(
      (acc, t, i) => ({ kind: "split", id: `c${i}`, axis: "horizontal", ratio: 1 / (i + 2), first: acc, second: leaf(t) }) as TilingLayoutNode,
      leaf("a"),
    );
    const SCROLLING: TilingLayoutConfig = { ...PHONE, fold: { ...(PHONE.fold as TilingFoldConfig), spineSegments: "scroll", spineSegmentMinPx: 90 } };
    const SCREEN: Box = { x: 0, y: 0, width: 360, height: 300 };
    let held: string = "";

    function Side({ config, preview }: { config: TilingLayoutConfig; preview: "snap" | "indicator" }): React.ReactElement {
      const [tree, setTree] = React.useState<TilingLayoutNode>(SIDE);
      const tiles: TilingTile[] = ["a", "b", "c", "d", "e", "f"].map((id) => ({ id, title: `Pane ${id}` }));
      return (
        <TilingRenderer
          layout={tree}
          tiles={tiles}
          config={config}
          dragPreview={preview}
          onLayoutChange={setTree}
          interaction={{ dragRecovery: { enable: false }, customCursor: false }}
        />
      );
    }

    /** The same tree in a workspace set, or (`empty`) that set showing a workspace with no tree. */
    function SideInSet({ config, preview, empty = false }: { config: TilingLayoutConfig; preview: "snap" | "indicator"; empty?: boolean }): React.ReactElement {
      return (
        <TilingRenderer
          workspaces={{
            workspaces: [
              { id: "side", name: "Side", layout: SIDE },
              { id: "none", name: "None", layout: null },
            ],
            activeId: empty ? "none" : "side",
          }}
          onWorkspacesChange={(): void => undefined}
          tiles={["a", "b", "c", "d", "e", "f"].map((id): TilingTile => ({ id, title: `Pane ${id}` }))}
          config={config}
          dragPreview={preview}
          interaction={{ dragRecovery: { enable: false }, customCursor: false }}
        />
      );
    }

    /** Renders the side rail, picks up the open pane; the rail element, its fold as the lift draws it, and the painted strips at an offset. */
    function sideRail(preview: "snap" | "indicator" = "indicator", config: TilingLayoutConfig = SCROLLING, inSet: boolean = false) {
      const view: RenderResult = render(inSet ? <SideInSet config={config} preview={preview} /> : <Side config={config} preview={preview} />);
      advance(40);
      const rail: HTMLElement = [...document.querySelectorAll<HTMLElement>("[data-hpt-fold-rail]")].find(isDrawn)!;
      held = open()[0]!;
      const drag = createLayoutTilingDrag({ layout: SIDE, sourceLeafId: held, container: CONTAINER, config, foldOrder: [held] })!;
      for (const [id, rect] of drag.lift.layout) GEOMETRY.set(id, { ...rect });
      const head: number = drag.lift.folds.findIndex((f, i) => f.railOf === i && f.id === rail.getAttribute("data-hpt-fold-rail"));
      const fold = drag.lift.folds[head]!;
      const paintedAt = (offset: number) => paintedSpines(drag.lift, ((_r, index) => (index === head ? offset : 0)) as RailOffset<string>);
      const box = GEOMETRY.get(held)!;
      const header: HTMLElement = document.querySelector<HTMLElement>(`[data-hpt-leaf="${held}"] article header`)!;
      const press = { x: box.x + box.width / 2, y: box.y + 10 };
      act((): void => pointer(header, "pointerdown", press));
      advance(20);
      moveTo({ x: press.x + 15, y: press.y + 30 });
      moveTo({ x: press.x + 20, y: press.y + 45 });
      expect(document.querySelector(`[data-hpt-lifted] [data-hpt-leaf="${held}"]`)).not.toBeNull();
      return { view, rail, drag, fold, paintedAt, max: fold.railContentLength - fold.rail.height };
    }

    function onSide(body: () => void): void {
      CONTAINER.width = SCREEN.width;
      CONTAINER.height = SCREEN.height;
      try {
        body();
      } finally {
        CONTAINER.width = 844;
        CONTAINER.height = 390;
      }
    }

    /** A point inside `r`, `along` px down it, mid across. */
    const downIn = (r: Box, along: number): TilingClientPoint => ({ x: r.x + r.width / 2, y: r.y + along });

    for (const preview of ["snap", "indicator"] as const) {
      it(`at the offset it is painted at (${preview}): the rail scrolled 45 px, the pane opened is the one painted at the pointer`, (): void => {
        onSide((): void => {
          const { rail, fold, paintedAt } = sideRail(preview);
          rail.scrollTop = 45;
          const point = downIn(fold.rail, 60);
          const at45 = [...paintedAt(45)].find(([, r]) => point.y >= r.y && point.y <= r.y + r.height)![0];
          const at0 = [...paintedAt(0)].find(([, r]) => point.y >= r.y && point.y <= r.y + r.height)![0];
          expect(at45).not.toBe(at0);
          park(point, FIRE);
          // The lift the open laid out puts that pane first: it is drawn open, or (snap) the frame's place sits beside it.
          expect(open().includes(at45) || reading()[0]?.includes(at45) === true).toBe(true);
          expect(open()).not.toContain(at0);
        });
      });
    }

    it("another segment restarts the dwell: 300 ms on one, 300 ms on the next fires nothing; 200 ms more there fires it", (): void => {
      onSide((): void => {
        const { fold, paintedAt } = sideRail();
        const [[first, r1], [second, r2]] = [...paintedAt(0)].sort(([, a], [, b]) => a.y - b.y);
        park(centre(r1!), 300);
        park(centre(r2!), 300);
        expect(spines()).toContain(second);
        expect(spines()).toContain(first);
        advance(199);
        expect(spines()).toContain(second);
        advance(1);
        expect(open()).toContain(second);
        expect(fold.rail.height).toBeGreaterThan(0);
      });
    });

    it("a gap stops the dwell, and back on the same segment it starts from 0", (): void => {
      onSide((): void => {
        const { paintedAt } = sideRail();
        const [[first, r1], [, r2]] = [...paintedAt(0)].sort(([, a], [, b]) => a.y - b.y);
        const gap: TilingClientPoint = { x: r1!.x + r1!.width / 2, y: (r1!.y + r1!.height + r2!.y) / 2 };
        expect(r2!.y - (r1!.y + r1!.height)).toBeGreaterThan(0);
        park(centre(r1!), 400);
        sample(gap);
        expect(reading()[1]).toBeNull();
        advance(200);
        expect(spines()).toContain(first);
        park(centre(r1!), FIRE - 1);
        expect(spines()).toContain(first);
        advance(1);
        expect(open()).toContain(first);
      });
    });

    it("a second open starts from the lift after the first: the release at home stores the held pane, the second, then the first", (): void => {
      onSide((): void => {
        const { drag, paintedAt } = sideRail();
        const painted = [...paintedAt(0)].sort(([, a], [, b]) => a.y - b.y);
        // The third segment first: the pick-up order puts other panes between it and the held one.
        const [x, rx] = painted[2]!;
        park(centre(rx), FIRE);
        expect(open()).toContain(x);
        const after = createLayoutTilingDrag({ layout: SIDE, sourceLeafId: held, container: CONTAINER, config: SCROLLING, foldOrder: foldOrderToFront(drag.lift.order, x) })!;
        const [y, ry] = [...paintedSpines(after.lift)].filter(([id]) => id !== held).sort(([, a], [, b]) => a.y - b.y)[0]!;
        park(centre(ry), FIRE);
        expect(open()).toContain(y);
        release(centre(GEOMETRY.get(held)!));
        expect(laidOrders().at(-1)!.order.slice(0, 3)).toEqual([held, y, x]);
      });
    });

    it("a drag that ends 1 ms before the fire leaves nothing behind: the next drag's first read on that strip opens nothing for 500 ms", (): void => {
      onSide((): void => {
        const { paintedAt } = sideRail();
        const [x, rx] = [...paintedAt(0)].sort(([, a], [, b]) => a.y - b.y)[1]!;
        park(centre(rx), FIRE - 1);
        expect(spines()).toContain(x);
        act((): void => pointer(window, "pointerup", centre(rx)));
        advance(800);
        expect(document.querySelector("[data-hpt-lifted]")).toBeNull();
        // The next drag: pressed on the held pane's title bar and flicked straight onto x's strip as the drag draws it
        // with nothing held (the base), so its first read is there.
        const drag = createLayoutTilingDrag({ layout: SIDE, sourceLeafId: held, container: CONTAINER, config: SCROLLING, foldOrder: [held] })!;
        const onX = centre(paintedSpines(drag.base).get(x)!);
        const box = GEOMETRY.get(held)!;
        const header: HTMLElement = document.querySelector<HTMLElement>(`[data-hpt-leaf="${held}"] article header`)!;
        act((): void => pointer(header, "pointerdown", { x: box.x + box.width / 2, y: box.y + 10 }));
        advance(20);
        park(onX, 1);
        expect([reading()[1], spines().includes(x)]).toEqual([x, true]);
        advance(FIRE - 2);
        expect(spines().includes(x)).toBe(true);
        // Its own full dwell opens it: x is read no more as a strip.
        advance(1);
        expect(reading()[1]).not.toBe(x);
      });
    });

    it("an end zone with room scrolls the rail by the ramp, each step within 0.5 px, and the pane read is the one painted there", (): void => {
      onSide((): void => {
        const { rail, fold, paintedAt, max } = sideRail();
        expect(max).toBeGreaterThan(0);
        const zone = Math.min(24, fold.rail.height / 4);
        const point = downIn(fold.rail, fold.rail.height - 10);
        const depth = (point.y - (fold.rail.y + fold.rail.height - zone)) / zone;
        sample(point);
        let last = performance.now();
        let offset = rail.scrollTop;
        let steps = 0;
        while (offset < max && steps < 200) {
          act((): void => {
            jest.advanceTimersToNextFrame();
          });
          const now = performance.now();
          const expected = Math.min(max, offset + (800 * depth * (now - last)) / 1000);
          expect(Math.abs(rail.scrollTop - expected)).toBeLessThanOrEqual(0.5);
          offset = rail.scrollTop;
          last = now;
          steps++;
          const named = [...paintedAt(offset)].find(([, r]) => point.y >= r.y && point.y <= r.y + r.height)?.[0] ?? null;
          expect(reading()[1]).toBe(named);
        }
        expect(steps).toBeGreaterThan(3);
        // At the clamp it stays; the end zone then dwells like a segment.
        expect(rail.scrollTop).toBe(max);
        const named = reading()[1];
        expect(named).not.toBeNull();
        advance(FIRE + 40);
        expect(rail.scrollTop).toBe(max);
        expect(open()).toContain(named);
      });
    });

    // Every timer and frame of the renderer is on its one frame loop. In a workspace set that loop is the wrapper's and
    // outlives the tree's renderer (an empty workspace has none), so what the tree's renderer queued goes with it.
    for (const inSet of [false, true]) {
      it(`an unmount in the middle of a dwell, or of the rail's steps, leaves no dwell timer and no rail step queued (${inSet ? "the tree's renderer alone, for an empty workspace" : "the whole renderer"})`, (): void => {
        onSide((): void => {
          const leave = (view: RenderResult): void => {
            const loop: TilingFrameLoop = frameLoops().at(-1)!;
            expect(loop.hasPending()).toBe(true);
            if (inSet) view.rerender(<SideInSet config={SCROLLING} preview="indicator" empty />);
            else view.unmount();
            expect(document.querySelector("[data-hpt-leaf]")).toBeNull();
            expect(loop.hasPending()).toBe(false);
            cleanup();
          };
          // Mid-dwell: 300 ms on a segment, then the renderer goes.
          const { view, paintedAt } = sideRail("indicator", SCROLLING, inSet);
          const [, first] = [...paintedAt(0)].sort(([, a], [, b]) => a.y - b.y)[0]!;
          park(centre(first), 300);
          leave(view);
          // Mid-steps: the pointer in the rail's end zone, a step a frame, then the renderer goes.
          RAIL_SCROLL.clear();
          const { view: next, fold, max } = sideRail("indicator", SCROLLING, inSet);
          expect(max).toBeGreaterThan(0);
          sample(downIn(fold.rail, fold.rail.height - 6));
          act((): void => {
            jest.advanceTimersToNextFrame();
          });
          leave(next);
        });
      });
    }

    it("nowhere else: the middle of the rail and off the rail leave the offset where it is; a rail that shrinks never scrolls", (): void => {
      onSide((): void => {
        const { rail, fold } = sideRail();
        rail.scrollTop = 20;
        for (const point of [downIn(fold.rail, fold.rail.height / 2), { x: fold.rail.x + fold.rail.width + 40, y: fold.rail.y + fold.rail.height - 6 }]) {
          sample(point);
          for (let i = 0; i < 5; i++) {
            act((): void => {
              jest.advanceTimersToNextFrame();
            });
          }
          expect(rail.scrollTop).toBe(20);
        }
        escape();
        cleanup();
        RAIL_SCROLL.clear();
        const shrink = sideRail("indicator", PHONE);
        expect(shrink.max).toBeLessThanOrEqual(0);
        sample(downIn(shrink.fold.rail, shrink.fold.rail.height - 6));
        advance(100);
        expect(shrink.rail.scrollTop).toBe(0);
      });
    });
  });
});
