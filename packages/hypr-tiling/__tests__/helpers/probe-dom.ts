/**
 * jsdom stand-ins for what the renderer reads from a browser, for the suites that drive it as a host would (pointer
 * drags, keys, resizes) and read what it tells:
 *
 * - layout: every leaf wrapper (`data-hpt-leaf`, its tile id) and what it holds reports the rect in `GEOMETRY` (a
 *   `<header>` in it the top 24 px, a tile's title bar); anything else reports
 *   the container, whose size `CONTAINER` holds and `resizeContainer` changes (with the window `resize` event the
 *   renderer listens to, so the new size is measured as a browser's would be);
 * - pointer capture, held until released, as a browser holds it;
 * - `PointerEvent`, `ResizeObserver`, `requestAnimationFrame` and `matchMedia` where jsdom has none.
 *
 * Call `installProbeDom()` once at the top of a suite: it registers its own `beforeAll`/`afterAll`/`afterEach`.
 */
import { afterAll, afterEach, beforeAll } from "@jest/globals";
import { act, cleanup } from "@testing-library/react";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The rect of each leaf wrapper, by tile id. */
export const GEOMETRY: Map<string, Box> = new Map<string, Box>();
/** The container's size; the leaf wrappers without a rect report it too. */
export const CONTAINER: { width: number; height: number } = { width: 1000, height: 600 };
/** The pointer ids the root holds. */
export const CAPTURE: { held: Set<number> } = { held: new Set<number>() };

function boxOf(element: HTMLElement): Box | null {
  const id: string | null = element.getAttribute("data-hpt-leaf");
  return id == null ? null : (GEOMETRY.get(id) ?? null);
}

function enclosingBox(element: HTMLElement): Box | null {
  const leafElement: HTMLElement | null = element.closest<HTMLElement>("[data-hpt-leaf]");
  return leafElement == null ? null : boxOf(leafElement);
}

export function installProbeDom(): void {
  const stubbed: ReadonlyArray<[keyof HTMLElement, (element: HTMLElement) => unknown]> = [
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
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;

  beforeAll((): void => {
    originalRect = Object.getOwnPropertyDescriptor(Element.prototype, "getBoundingClientRect");
    Object.defineProperty(Element.prototype, "getBoundingClientRect", {
      configurable: true,
      value(this: Element): DOMRect {
        const box: Box | null = this instanceof HTMLElement ? enclosingBox(this) : null;
        const x: number = box?.x ?? 0;
        const y: number = box?.y ?? 0;
        const width: number = box?.width ?? CONTAINER.width;
        // A tile's `<header>` is its title bar: the top 24 px of its pane.
        const height: number = box != null && this.tagName === "HEADER" ? Math.min(24, box.height) : (box?.height ?? CONTAINER.height);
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
    for (const [name, read] of stubbed) {
      originals.push([name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)]);
      Object.defineProperty(HTMLElement.prototype, name, {
        configurable: true,
        get(this: HTMLElement): unknown {
          return read(this);
        },
      });
    }
    proto.setPointerCapture = (id: number): void => {
      CAPTURE.held.add(id);
    };
    proto.releasePointerCapture = (id: number): void => {
      CAPTURE.held.delete(id);
    };
    proto.hasPointerCapture = (id: number): boolean => CAPTURE.held.has(id);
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
    delete proto.setPointerCapture;
    delete proto.releasePointerCapture;
    delete proto.hasPointerCapture;
  });

  afterEach((): void => {
    cleanup();
    GEOMETRY.clear();
    CAPTURE.held.clear();
    CONTAINER.width = 1000;
    CONTAINER.height = 600;
  });
}

export const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Change the container's size and fire the window `resize` the renderer measures on. */
export function resizeContainer(width: number, height: number): void {
  act((): void => {
    CONTAINER.width = width;
    CONTAINER.height = height;
    window.dispatchEvent(new Event("resize"));
  });
}

export function pointer(
  target: EventTarget,
  type: string,
  x: number,
  y: number,
  options: { buttons?: number; pointerType?: string; pointerId?: number } = {},
): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: options.pointerId ?? 1,
      pointerType: options.pointerType ?? "mouse",
      isPrimary: (options.pointerId ?? 1) === 1,
      button: 0,
      buttons: options.buttons ?? (type === "pointerup" ? 0 : 1),
      clientX: x,
      clientY: y,
    }),
  );
}
