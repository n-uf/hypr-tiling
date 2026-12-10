/**
 * @jest-environment jsdom
 *
 * Renderer end-to-end checks for `grouping.groupOnDrop: false` withheld torn-tab swaps:
 * - Dragging a tab torn off its group over the centre of a pane outside its group shows refused feedback on both
 *   `"snap"` and `"indicator"` previews: `data-hpt-drag-held="refused:withheld"`, `onDropIntentChange` reporting
 *   `{ leafId, zone: "center", action: "none", blockedReason: "withheld" }`, the custom `not-allowed` cursor
 *   (`data-drag-cursor-kind="invalid"`), zero drop indicator and zero swap wash, rest layout in `"snap"` with the
 *   torn tab still detached (not snapped back into its strip), and release restoring the tab without changing layout
 *   or firing `onPaneShort`.
 * - Tight-viewport `onPaneShort` contrast: on the same tight viewport, releasing a withheld torn-tab `swap` over an
 *   outside pane's centre fires `onPaneShort` 0 times, while releasing a `fit`-refused `beside` drop on that same
 *   pane's outer edge fires `onPaneShort` > 0 times.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { TilingRendererWithObservability as TilingRenderer } from "../react/tiling-renderer";
import type {
  TilingDropIntentDebugState,
  TilingGroupNode,
  TilingLayoutNode,
  TilingLeafNode,
  TilingPaneShortEvent,
  TilingTile,
} from "../engine/types";

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const GEOMETRY: Map<string, Box> = new Map<string, Box>();
const CONTAINER: { width: number; height: number } = { width: 1000, height: 600 };
const STRIP_PX: number = 28;
const NONE: Box = { x: 0, y: 0, width: 0, height: 0 };

function boxOf(element: HTMLElement): Box | null {
  const id: string | null = element.getAttribute("data-hpt-leaf");
  return id == null ? null : (GEOMETRY.get(id) ?? null);
}

function enclosingBox(element: HTMLElement): Box | null {
  if (element.closest("[data-hpt-group-tab-placement]") != null) {
    return GEOMETRY.get("strip") ?? NONE;
  }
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

/** Plain layout: a | g[b, c*] */
const PLAIN_GROUP: TilingGroupNode = { kind: "group", id: "g", members: [leaf("B", "b"), leaf("C", "c")], activeMemberId: "C" };
const PLAIN_LAYOUT: TilingLayoutNode = { kind: "split", id: "root", axis: "horizontal", ratio: 0.5, first: leaf("A", "a"), second: PLAIN_GROUP };

/**
 * Tight-viewport layout: a (min 480) | g[b (min 500), c* (floor 40)].
 * Lifting torn tab c leaves a (500) | b (500):
 * - over a's centre: withheld swap (`{ code: "withheld" }`), never fires `onPaneShort`.
 * - over a's left edge: `beside` needs 480 + 500 + 40 = 1020 > 1000, refused `{ code: "fit" }`, fires `onPaneShort` once.
 */
const TIGHT_GROUP: TilingGroupNode = {
  kind: "group",
  id: "g",
  members: [{ ...leaf("B", "b"), minBBoxPx: { widthPx: 500 } }, leaf("C", "c")],
  activeMemberId: "C",
};
const TIGHT_LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: { ...leaf("A", "a"), minBBoxPx: { widthPx: 480 } },
  second: TIGHT_GROUP,
};

function restGeometry(): void {
  GEOMETRY.set("a", { x: 0, y: 0, width: 500, height: 600 });
  GEOMETRY.set("b", { x: 500, y: 0, width: 500, height: 600 });
  GEOMETRY.set("c", { x: 500, y: STRIP_PX, width: 500, height: 600 - STRIP_PX });
  GEOMETRY.set("strip", { x: 500, y: 0, width: 500, height: STRIP_PX });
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

async function pressOn(element: Element | null, x: number, y: number): Promise<void> {
  if (element == null) {
    throw new Error("nothing to press");
  }
  await act(async (): Promise<void> => {
    pointer(element, "pointerdown", x, y);
    await wait(5);
  });
}

async function moveTo(x: number, y: number): Promise<void> {
  await act(async (): Promise<void> => {
    pointer(window, "pointermove", x, y);
    await wait(20);
  });
}

async function releaseAt(x: number, y: number): Promise<void> {
  await act(async (): Promise<void> => {
    pointer(window, "pointerup", x, y);
    await wait(20);
  });
}

function mount(
  layout: TilingLayoutNode,
  dragPreview: "snap" | "indicator",
): {
  container: HTMLElement;
  changes: TilingLayoutNode[];
  shortEvents: TilingPaneShortEvent[];
  intents: Array<TilingDropIntentDebugState | null>;
} {
  const changes: TilingLayoutNode[] = [];
  const shortEvents: TilingPaneShortEvent[] = [];
  const intents: Array<TilingDropIntentDebugState | null> = [];
  const { container } = render(
    <TilingRenderer
      layout={layout}
      tiles={TILES}
      config={CONFIG}
      paneIdentity="stable"
      dragPreview={dragPreview}
      heldLook="none"
      interaction={{
        grouping: { enable: true, groupOnDrop: false },
        dragRecovery: { enable: false },
        customCursor: true,
        paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
      }}
      onLayoutChange={(next: TilingLayoutNode): void => {
        changes.push(next);
      }}
      onPaneShort={(event: TilingPaneShortEvent): void => {
        shortEvents.push(event);
      }}
      onDropIntentChange={(intent: TilingDropIntentDebugState | null): void => {
        intents.push(intent);
      }}
    />,
  );
  return { container, changes, shortEvents, intents };
}

/** Tear tab c off group g[b, c*] and carry it to (x, y). */
async function tearTabCAndMoveTo(container: HTMLElement, x: number, y: number): Promise<void> {
  const tabC: Element | null = container.querySelector('[data-group-id="g"] [data-member-index="1"]');
  await pressOn(tabC, 650, 14);
  // Move past drag threshold and clear home / facing band hysteresis cleanly.
  await moveTo(620, 260);
  await moveTo(x, y);
  await moveTo(x, y);
}

describe("grouping.groupOnDrop: false withheld torn-tab swap feedback in TilingRenderer", () => {
  for (const dragPreview of ["snap", "indicator"] as const) {
    it(`shows withheld refusal, invalid cursor, zero indicator/wash, and restores tab on release (${dragPreview})`, async () => {
      restGeometry();
      const { container, changes, shortEvents, intents } = mount(PLAIN_LAYOUT, dragPreview);

      // Before drag, group g renders its 2-tab strip [b, c].
      expect(container.querySelectorAll('[data-group-id="g"] [role="tab"]')).toHaveLength(2);

      // Drag torn tab c over outside pane a's centre (past the facing band near x=500).
      await tearTabCAndMoveTo(container, 200, 300);

      const viewport = container.querySelector("[data-hpt-viewport]")!;
      expect(viewport.getAttribute("data-hpt-drag-held")).toBe("refused:withheld");

      // Custom drag cursor shows the invalid `not-allowed` badge.
      const cursor = document.body.querySelector("[data-drag-cursor]");
      expect(cursor).not.toBeNull();
      expect(cursor!.getAttribute("data-drag-cursor-kind")).toBe("invalid");

      // Zero drop indicator and zero swap wash.
      expect(container.querySelector("[data-hpt-drop-indicator]")).toBeNull();
      expect(container.querySelector("[data-hpt-swap-wash]")).toBeNull();

      // Latest drop intent reports withheld refusal on pane A's centre.
      const latestIntent = intents[intents.length - 1];
      expect(latestIntent).toMatchObject({
        leafId: "A",
        zone: "center",
        action: "none",
        blockedReason: "withheld",
      });

      if (dragPreview === "snap") {
        // In snap preview, the rest layout (`base`) stays drawn: torn tab c stays detached (not snapped back into g's strip).
        expect(container.querySelectorAll('[data-group-id="g"] [role="tab"]')).toHaveLength(0);
        expect(container.querySelector('[data-hpt-leaf="b"]')).not.toBeNull();
      }

      // Release over the withheld centre puts the tab back into g[b, c], without mutating layout or firing onPaneShort.
      await releaseAt(200, 300);
      expect(changes).toHaveLength(0);
      expect(shortEvents).toHaveLength(0);
      expect(container.querySelectorAll('[data-group-id="g"] [role="tab"]')).toHaveLength(2);
    });
  }

  it("tight-viewport onPaneShort contrast: withheld swap release fires onPaneShort 0 times while fit-refused beside release fires > 0 times", async () => {
    restGeometry();
    const { container, changes, shortEvents } = mount(TIGHT_LAYOUT, "snap");

    // 1. Withheld torn-tab swap over a's centre on the tight viewport -> onPaneShort fires 0 times.
    await tearTabCAndMoveTo(container, 200, 300);
    expect(container.querySelector("[data-hpt-viewport]")!.getAttribute("data-hpt-drag-held")).toBe("refused:withheld");
    await releaseAt(200, 300);
    expect(changes).toHaveLength(0);
    expect(shortEvents).toHaveLength(0);
    expect(container.querySelector('[role="status"]')?.textContent ?? "").toBe("");

    // 2. Fit-refused beside over a's left edge on the exact same tight viewport -> onPaneShort fires > 0 times.
    await tearTabCAndMoveTo(container, 12, 300);
    for (const x of [10, 8, 10, 12]) {
      await moveTo(x, 300);
    }
    expect(container.querySelector("[data-hpt-viewport]")!.getAttribute("data-hpt-drag-held")).toMatch(/fit/);
    await releaseAt(10, 300);
    expect(changes).toHaveLength(0);
    expect(shortEvents.length).toBeGreaterThan(0);
    expect(shortEvents[0]).toMatchObject({
      cause: "drop",
      leafId: "C",
      applied: false,
      short: { code: "fit", pane: "a", dimension: "width", needs: 480 },
    });
    expect(container.querySelector('[role="status"]')?.textContent).toBe("Not enough width for Logs here.");
  });
});
