/**
 * @jest-environment jsdom
 *
 * The drag in a folded layout, in the renderer. A folded layout (`config.fold`, a phone on its side: 844 × 390) takes
 * a drag: a mouse or pen picks up a pane drawn open, a touch does not yet (a sideways swipe on a title bar is the fold
 * swipe's gesture); a pane carried in on a spring-loaded tab can be dropped on any pane drawn open. A spine takes no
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
import { act, cleanup, render } from "@testing-library/react";
import { paintedSpines, type RailOffset } from "@n-uf/placement/tiling";
import { TilingRenderer, railScrollOffsetOf } from "../react/tiling-renderer";
import { foldLayoutOf, resolveFoldLayoutInOrder } from "../engine/fold-layout";
import { createLayoutTilingDrag } from "../engine/tiling-drag-tree";
import { findLeafById, readLeafNodeIds } from "../engine/state";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import type {
  TilingClientPoint,
  TilingCommandHandle,
  TilingExternalDragHover,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingTile,
} from "../engine/types";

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
      const { x, y, width, height } = box ?? AREA;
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
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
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
}: {
  record: Run["host"];
  handle: Run["handle"];
  two: boolean;
  config: TilingLayoutConfig;
  preview?: "snap" | "indicator";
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
      resolveExternalDragHover={two ? hoverAt : undefined}
      interaction={{
        dragRecovery: { enable: false },
        customCursor: false,
        paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
        workspaces: { springLoad: { dwellMs: DWELL_MS } },
      }}
    />
  );
}

function advance(ms: number): void {
  act((): void => {
    jest.advanceTimersByTime(ms);
  });
}

function pointer(target: EventTarget, type: string, point: TilingClientPoint, pointerType: string = "mouse"): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType,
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

function mount(props: { two?: boolean; strict?: boolean; maximized?: string | null; config?: TilingLayoutConfig; preview?: "snap" | "indicator" } = {}): Run {
  const run: Run = { handle: React.createRef<TilingCommandHandle | null>(), host: { set: setOf(props.two === true), maximized: props.maximized ?? null } };
  const host: React.ReactElement = <Host record={run.host} handle={run.handle} two={props.two === true} config={props.config ?? PHONE} preview={props.preview} />;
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
  const drag = createLayoutTilingDrag({ layout, sourceLeafId: id, container: CONTAINER, config: PHONE, min: PHONE.minPaneSizePx, foldOrder: order })!;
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

  it("a touch does not pick up a pane while folded", (): void => {
    // (The title bar's `touch-action` is off for touch while folded; jsdom drops that property, so it is not read here.)
    const run = mount();
    focusInOrder(run);
    expect(lift(run, "r", "touch")).toBe(false);
    expect([open(), spines()]).toEqual([["p", "r", "s"], ["q"]]);
    cleanup();
    // The same touch where nothing folds picks the pane up.
    const wide = mount({ config: { ...PHONE, fold: false } });
    expect(lift(wide, "r", "touch")).toBe(true);
    escape();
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
    // The swap committed: tile r took p's slot, p r's.
    const after = activeLayout(run);
    expect(findLeafById(after, "p")!.tileId).toBe("r");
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
    expect(findLeafById(activeLayout(run), "r")!.tileId).toBe("s");
    expect([open(), spines()]).toEqual(preview);
    expect(spines()).toEqual(["p"]);
    for (const id of ["r", "s"]) {
      focus(run, id);
      expect([open(), spines()]).toEqual(preview);
    }
  });

  it("a held pane over a spine holds nothing: the rail reads folded, and a release there puts the layout back", (): void => {
    // The indicator preview draws the lift, so q's spine is drawn while r is held (the snap preview draws the base,
    // where q is open and takes a drop).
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
    escape();
    expect(findLeafById(activeLayout(run), "a")).not.toBeNull();
    expect(open()).toContain("a");
    expect(spines()).not.toContain("a");
  });
});

describe("the strip: spineSegments scroll", (): void => {
  /** Six panes in a column: on a 360 × 300 screen five fold onto one rail, longer than its box at a 90 px floor. */
  const COLUMN: TilingLayoutNode = ["b", "c", "d", "e", "f"].reduce<TilingLayoutNode>(
    (acc, t, i) => ({ kind: "split", id: `c${i}`, axis: "horizontal", ratio: 1 / (i + 2), first: acc, second: leaf(t) }) as TilingLayoutNode,
    leaf("a"),
  );
  const SCROLL: TilingLayoutConfig = { ...PHONE, fold: { ...(PHONE.fold as object), spineSegments: "scroll", spineSegmentMinPx: 90 } };

  function Column({ config }: { config: TilingLayoutConfig }): React.ReactElement {
    const tiles: TilingTile[] = ["a", "b", "c", "d", "e", "f"].map((id) => ({ id, title: `Pane ${id}` }));
    return <TilingRenderer layout={COLUMN} tiles={tiles} config={config} onLayoutChange={(): void => undefined} interaction={{ dragRecovery: { enable: false }, customCursor: false }} />;
  }

  it("the rail is a scroll container its content length long, and its segments are where paintedSpines paints them at each offset", (): void => {
    CONTAINER.width = 360;
    CONTAINER.height = 300;
    try {
      render(<Column config={SCROLL} />);
      advance(40);
      const rail: HTMLElement = [...document.querySelectorAll<HTMLElement>("[data-hpt-fold-rail]")].find(isDrawn)!;
      expect(rail.hasAttribute("data-hpt-fold-rail-scroll")).toBe(true);
      expect(rail.className).toContain("overflow-y-auto");
      const splitId: string = rail.getAttribute("data-hpt-fold-rail")!;
      const area: Box = { x: 0, y: 0, width: 360, height: 300 };
      const open0: string = [...document.querySelectorAll<HTMLElement>("[data-hpt-leaf]")].filter(isDrawn).map((e) => e.getAttribute("data-hpt-leaf")!)[0]!;
      const plan = resolveFoldLayoutInOrder(COLUMN, area, SCROLL, [open0]);
      const laid = foldLayoutOf(plan)!;
      const head = laid.folds.findIndex((f, i) => f.railOf === i && f.id === splitId);
      expect(head).toBeGreaterThanOrEqual(0);
      const content: HTMLElement = rail.querySelector<HTMLElement>("[data-hpt-fold-rail-content]")!;
      expect(parseFloat(content.style.height)).toBe(laid.folds[head]!.railContentLength);
      expect(laid.folds[head]!.railContentLength).toBeGreaterThan(laid.folds[head]!.rail.height);
      const railBox = laid.folds[head]!.rail;
      for (const offset of [0, 37, laid.folds[head]!.railContentLength - railBox.height]) {
        rail.scrollTop = offset;
        expect(railScrollOffsetOf(rail, "x")).toBe(offset);
        const at: RailOffset<string> = (_rail, index) => (index === head ? offset : 0);
        const painted = paintedSpines(laid, at);
        let checked = 0;
        for (const button of rail.querySelectorAll<HTMLElement>("[data-hpt-fold-spine-leaf]")) {
          const id = button.getAttribute("data-hpt-fold-spine-leaf")!;
          // The DOM rect: the segment's content position in the rail, moved by the scroll offset, cut to the box.
          const top = railBox.y + parseFloat(button.style.top) - offset;
          const height = parseFloat(button.style.height);
          const y0 = Math.max(top, railBox.y);
          const y1 = Math.min(top + height, railBox.y + railBox.height);
          const expected = painted.get(id);
          if (y1 <= y0) {
            expect(expected).toBeUndefined();
            continue;
          }
          expect(expected).toBeDefined();
          expect([y0, y1 - y0, railBox.x + parseFloat(button.style.left), parseFloat(button.style.width)]).toEqual([
            expected!.y,
            expected!.height,
            expected!.x,
            expected!.width,
          ]);
          checked++;
        }
        expect(checked).toBeGreaterThan(0);
      }
    } finally {
      CONTAINER.width = 844;
      CONTAINER.height = 390;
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
