/**
 * @jest-environment jsdom
 *
 * A pane that comes up short says so, once: the drop's half. A drag held over a place refused for want of room
 * reports nothing while it is held; its release reports once (`cause: "drop"`, never applied), naming the pane that
 * would be squeezed, and the words sit on that pane, not on the one dragged. Escape, an accepted drop and a place
 * refused for another reason report nothing. The expand's half is pane-short-renderer.test.tsx.
 *
 * jsdom has no layout: every leaf wrapper (`[data-hpt-leaf]`, keyed by tile id) reports the rect the test puts in
 * `GEOMETRY` (offsets and client rect alike), the viewport is 1000×600 at the origin.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import type { TilingRefusal } from "@n-uf/placement/tiling";
import type { TilingLayoutNode, TilingLeafNode, TilingPaneShortEvent, TilingTile } from "../react/types";
import { TILING_INTERACTION_CAPABILITY_DEFAULTS } from "../engine/interaction-capabilities";
import { nextDragHitSession, readDragHit, TilingRenderer, type DragHitSession } from "../react/tiling-renderer";

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const GEOMETRY: Map<string, Box> = new Map<string, Box>();
const CONTAINER: { width: number; height: number } = { width: 1000, height: 600 };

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
});

afterEach((): void => {
  cleanup();
  GEOMETRY.clear();
});

const leaf = (id: string, tileId: string): TilingLeafNode => ({ kind: "leaf", id, tileId });
const TILES: ReadonlyArray<TilingTile> = [
  { id: "a", title: "Logs" },
  { id: "b", title: "Editor" },
  { id: "c", title: "Notes" },
];
const CONFIG = { gapPx: 0, minPaneSizePx: 40, handleSizePx: 0 };
/**
 * a | (b / c): a needs 480 px of its 500 of width, b its whole 500 (so the column cannot give way), c the 40 px floor.
 * c dropped beside a takes at least its 40 and leaves a under its 480: a is the pane squeezed, not c.
 */
const LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: { ...leaf("A", "a"), minBBoxPx: { widthPx: 480 } },
  second: {
    kind: "split",
    id: "col",
    axis: "vertical",
    ratio: 0.5,
    first: { ...leaf("B", "b"), minBBoxPx: { widthPx: 500 } },
    second: leaf("C", "c"),
  },
};

function restGeometry(): void {
  GEOMETRY.set("a", { x: 0, y: 0, width: 500, height: 600 });
  GEOMETRY.set("b", { x: 500, y: 0, width: 500, height: 300 });
  GEOMETRY.set("c", { x: 500, y: 300, width: 500, height: 300 });
}

/** c lifted: b alone fills the column (c's own geometry stays its lift rect). */
function liftedGeometry(): void {
  GEOMETRY.set("b", { x: 500, y: 0, width: 500, height: 600 });
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function pointer(target: EventTarget, type: string, x: number, y: number): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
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

async function release(x: number, y: number): Promise<void> {
  await act(async (): Promise<void> => {
    pointer(window, "pointerup", x, y);
    await wait(20);
  });
}

async function escape(): Promise<void> {
  await act(async (): Promise<void> => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
    await wait(20);
  });
}

function mount(): {
  container: HTMLElement;
  events: TilingPaneShortEvent[];
  changes: TilingLayoutNode[];
  setRearrange: (on: boolean) => void;
} {
  const events: TilingPaneShortEvent[] = [];
  const changes: TilingLayoutNode[] = [];
  const tree = (rearrange: boolean): React.ReactElement => (
    <TilingRenderer
      layout={LAYOUT}
      tiles={TILES}
      config={CONFIG}
      paneIdentity="stable"
      dragPreview="indicator"
      heldLook="none"
      interaction={{
        rearrange,
        dragRecovery: { enable: false },
        customCursor: false,
        paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
      }}
      onLayoutChange={(next: TilingLayoutNode): void => {
        changes.push(next);
      }}
      onPaneShort={(event: TilingPaneShortEvent): void => {
        events.push(event);
      }}
    />
  );
  const { container, rerender } = render(tree(true));
  return { container, events, changes, setRearrange: (on: boolean): void => rerender(tree(on)) };
}

/** Press c's header and carry it over a's left edge, frame after frame: a place refused for want of room. */
async function holdCOverAsLeftEdge(container: HTMLElement): Promise<void> {
  const header: HTMLElement | null = container.querySelector<HTMLElement>('[data-hpt-leaf="c"] article header');
  if (header == null) throw new Error("no header for c");
  await act(async (): Promise<void> => {
    pointer(header, "pointerdown", 600, 310);
    await wait(5);
  });
  liftedGeometry();
  await moveTo(400, 300);
  for (const x of [12, 10, 8, 10, 12]) {
    await moveTo(x, 300);
  }
}

const status = (root: HTMLElement): HTMLElement => {
  const elements: HTMLElement[] = Array.from(root.querySelectorAll<HTMLElement>('[role="status"]'));
  expect(elements).toHaveLength(1);
  return elements[0]!;
};

describe("A pane that comes up short says so, once: a drop", () => {
  it("is refused for room while held, and says nothing until the release", async () => {
    restGeometry();
    const { container, events } = mount();
    await holdCOverAsLeftEdge(container);
    expect(container.querySelector("[data-hpt-viewport]")!.getAttribute("data-hpt-drag-held")).toMatch(/fit/);
    expect(events).toHaveLength(0);
    expect(status(container).textContent).toBe("");
  });

  it("its release reports once, naming the pane that would be squeezed, and the words sit on that pane, not the one dragged", async () => {
    restGeometry();
    const { container, events, changes } = mount();
    await holdCOverAsLeftEdge(container);
    await release(10, 300);
    expect(changes).toHaveLength(0);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ cause: "drop", leafId: "C", applied: false, short: { code: "fit", pane: "a", dimension: "width", needs: 480 } });
    expect(events[0]!.short.gets).toBeLessThan(480);
    expect(status(container).textContent).toBe("Not enough width for Logs here.");
    expect(status(container).getAttribute("data-hpt-pane-short")).toBe("a");
  });

  /*
   * Through the renderer no refused place has another code today: static panes and joins with grouping off are never
   * offered, and with a least size per pane the split check never refuses before the fit check does. So the read
   * itself is driven: the hit reads a refused place, and the drag answers it with the refusal under test.
   */
  it("a drop refused for a reason other than room keeps nothing to report on its release", () => {
    const session: DragHitSession | null = nextDragHitSession(
      null,
      {
        layout: LAYOUT,
        config: CONFIG,
        width: 1000,
        height: 600,
        basis: "lift",
        geometry: TILING_INTERACTION_CAPABILITY_DEFAULTS.dropHitZoneGeometry,
        gated: new Set<string>(),
        grouping: false,
        footprints: new Map(),
        foldOrder: [],
      },
      "C",
      undefined,
      () => ({ bands: new Map() }),
    );
    expect(session).not.toBeNull();
    const refusedOf = (refusal: TilingRefusal<string>): DragHitSession => ({
      ...session!,
      hit: {
        ...session!.hit,
        read: () => ({ held: null, refused: { kind: "beside", at: "a", side: "left" }, mark: null, folded: null }),
        drawn: () => session!.drag.lift,
      },
      drag: {
        ...session!.drag,
        after: (held) => ({ ...session!.drag.lift, held, refusal, landing: null, moved: [], opened: [], closed: [] }),
      },
    });
    const still: DragHitSession = refusedOf({ code: "still" });
    readDragHit(still, { x: 10, y: 300 }, 1, 0);
    expect(still.refusedFit).toBeNull();
    // The control: the same read refused for room keeps its refusal, which the release reports.
    const short: TilingRefusal<string> = { code: "fit", pane: "a", dimension: "width", needs: 480, gets: 460 };
    const fit: DragHitSession = refusedOf(short);
    readDragHit(fit, { x: 10, y: 300 }, 1, 0);
    expect(fit.refusedFit).toEqual(short);
  });

  it("rearranging switched off after a refused hover: the release reports nothing, the refusal no longer applies", async () => {
    restGeometry();
    const { container, events, setRearrange } = mount();
    await holdCOverAsLeftEdge(container);
    expect(container.querySelector("[data-hpt-viewport]")!.getAttribute("data-hpt-drag-held")).toMatch(/fit/);
    await act(async (): Promise<void> => {
      setRearrange(false);
      await wait(5);
    });
    await moveTo(12, 300);
    await release(12, 300);
    expect(events).toHaveLength(0);
  });

  it("Escape reports nothing", async () => {
    restGeometry();
    const { container, events } = mount();
    await holdCOverAsLeftEdge(container);
    await escape();
    await release(10, 300);
    expect(events).toHaveLength(0);
  });

  it("an accepted drop reports nothing", async () => {
    restGeometry();
    const { container, events, changes } = mount();
    const header: HTMLElement = container.querySelector<HTMLElement>('[data-hpt-leaf="c"] article header')!;
    await act(async (): Promise<void> => {
      pointer(header, "pointerdown", 600, 310);
      await wait(5);
    });
    liftedGeometry();
    for (const y of [200, 150, 150]) {
      await moveTo(750, y);
    }
    await release(750, 150);
    expect(changes.length).toBeGreaterThan(0);
    expect(events).toHaveLength(0);
  });
});
