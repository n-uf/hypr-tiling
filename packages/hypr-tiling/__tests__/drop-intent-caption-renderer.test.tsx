/**
 * @jest-environment jsdom
 *
 * The drop-intent diagnostic caption ("drop intent: … | action: … | axis path: …") is a devtools overlay: a plain
 * `TilingRenderer` draws none during a drag, and it shows only when `showDropIntentDebug` is passed (an
 * observability prop, typed on the `TilingRenderer` that `@n-uf/hypr-tiling/devtools` exports).
 *
 * jsdom has no layout: every leaf wrapper (`[data-hpt-leaf]`, keyed by tile id) reports the rect in `GEOMETRY`; the
 * viewport is 1000×600. Columns: 01 above 02 on the left, 03 on the right; 02 is held over 03.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { TilingRenderer, TilingRendererWithObservability } from "../react/tiling-renderer";
import type { TilingLayoutNode, TilingLeafNode, TilingTile } from "../engine/types";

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
  { id: "one", title: "hypr-tiling" },
  { id: "two", title: "Features" },
  { id: "three", title: "Install" },
];
const CONFIG = { gapPx: 0, minPaneSizePx: 40, handleSizePx: 0 };
/** 01 above 02 on the left, 03 on the right. */
const LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: { kind: "split", id: "col", axis: "vertical", ratio: 0.5, first: leaf("L1", "one"), second: leaf("L2", "two") },
  second: leaf("L3", "three"),
};

const INTERACTION = {
  dragRecovery: { enable: false },
  customCursor: false,
  paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
} as const;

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

/** Press 02's title bar, lift it, and hold it over 03, first near its left edge, then in its middle. */
async function holdTwoOverThree(element: React.ReactElement): Promise<{ container: HTMLElement; captions: string[] }> {
  GEOMETRY.set("one", { x: 0, y: 0, width: 500, height: 300 });
  GEOMETRY.set("two", { x: 0, y: 300, width: 500, height: 300 });
  GEOMETRY.set("three", { x: 500, y: 0, width: 500, height: 600 });
  const view = render(element);
  const grip: Element | null = view.container.querySelector('[data-hpt-leaf="two"] article header');
  expect(grip).not.toBeNull();
  await act(async (): Promise<void> => {
    pointer(grip!, "pointerdown", 100, 320);
    await wait(5);
  });
  // 02 lifted: 01 grew into its place.
  GEOMETRY.set("one", { x: 0, y: 0, width: 500, height: 600 });
  const captions: string[] = [];
  await moveTo(300, 400);
  for (const [x, y] of [
    [520, 300],
    [750, 300],
  ] as const) {
    await moveTo(x, y);
    captions.push(...captionsIn(view.container));
  }
  return { container: view.container, captions };
}

/** The diagnostic captions drawn anywhere in the renderer. */
function captionsIn(container: HTMLElement): string[] {
  return [...container.querySelectorAll<HTMLElement>("div")]
    .filter((element) => element.childElementCount === 0 && /drop intent:|axis path:/i.test(element.textContent ?? ""))
    .map((element) => element.textContent ?? "");
}

describe("the drop-intent diagnostic caption", (): void => {
  it("a plain renderer draws no caption during a drag", async (): Promise<void> => {
    const { container, captions } = await holdTwoOverThree(
      <TilingRenderer
        layout={LAYOUT}
        tiles={TILES}
        config={CONFIG}
        dragPreview="indicator"
        interaction={INTERACTION}
        onLayoutChange={(): void => undefined}
      />,
    );
    // The drag is really held: 02's pane is lifted.
    expect(container.querySelector("[data-hpt-lifted]")).not.toBeNull();
    expect(captions).toEqual([]);
  });

  it("showDropIntentDebug turns it on", async (): Promise<void> => {
    const { captions } = await holdTwoOverThree(
      <TilingRendererWithObservability
        layout={LAYOUT}
        tiles={TILES}
        config={CONFIG}
        interaction={INTERACTION}
        onLayoutChange={(): void => undefined}
        showDropIntentDebug
      />,
    );
    expect(captions.length).toBeGreaterThan(0);
    expect(captions.every((caption: string): boolean => /drop intent:/i.test(caption))).toBe(true);
  });
});
