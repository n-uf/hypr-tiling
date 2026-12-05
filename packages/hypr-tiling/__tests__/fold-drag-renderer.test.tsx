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
import type * as FoldLayoutModule from "../engine/fold-layout";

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

import { TilingRenderer, railScrollOffsetOf } from "../react/tiling-renderer";
import { TilingDragHandle } from "../react/tiling-pane-primitives";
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
  TilingRenderTileProps,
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

  it("a custom tile is told a touch picks it up only where nothing folds, and isRearrangeEnabled stays true while folded", (): void => {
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
          interaction={{ dragRecovery: { enable: false }, customCursor: false }}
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
      expect(seen.get("p")).toEqual({ rearrange: true, touch: false });
    } finally {
      CONTAINER.width = 844;
      CONTAINER.height = 390;
    }
  });
});

describe("TilingDragHandle and the touch flag", (): void => {
  /** The handle's style (the handle is a plain function of its props: no hooks). */
  function handleStyle(isTouchRearrangeEnabled: boolean | undefined): React.CSSProperties | undefined {
    const pane = {
      onHandlePointerDown: (): void => undefined,
      isMultiSelectGroupingEnabled: false,
      onToggleMultiSelect: (): void => undefined,
      ...(isTouchRearrangeEnabled === undefined ? {} : { isTouchRearrangeEnabled }),
    };
    const element = TilingDragHandle({ pane, style: { color: "red" } }) as React.ReactElement<{ style?: React.CSSProperties }>;
    return element.props.style;
  }

  it("sets touch-action: none while a touch picks up and when the flag is absent; while folded the touch is the fold swipe's", (): void => {
    expect(handleStyle(true)).toEqual({ touchAction: "none", color: "red" });
    expect(handleStyle(undefined)).toEqual({ touchAction: "none", color: "red" });
    expect(handleStyle(false)).toEqual({ color: "red" });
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
    const drag = createLayoutTilingDrag({ layout: before, sourceLeafId: "r", container: CONTAINER, config: PHONE, min: PHONE.minPaneSizePx, foldOrder: ["p", "q", "r", "s"] })!;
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
    const drag = createLayoutTilingDrag({ layout: before, sourceLeafId: "r", container: CONTAINER, config: PHONE, min: PHONE.minPaneSizePx, foldOrder: order })!;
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
