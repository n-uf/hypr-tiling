/**
 * @jest-environment jsdom
 *
 * Tests for `dom/dom-view-port.ts`: container size measurement (`ResizeObserver`
 * and window-resize fallback), `measurePane` / `getBoundingClientRect` adapter,
 * pointer capture/release safety on detached elements and invalid pointer IDs,
 * style-sheet mounting with `injectStyles: false`, double-`dispose()`, and zero
 * leaked observers, listeners, or frames.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import {
  createDomViewPort,
  type DomResizeListener,
  type DomViewPort,
  type DomViewRect,
  type DomViewSize,
} from "../dom/dom-view-port";
import { STYLE_ID_ATTRIBUTE, type StyleSheetText } from "../dom/style-injector";

class FakeResizeObserver {
  static all: FakeResizeObserver[] = [];
  readonly targets: Set<Element> = new Set<Element>();
  disconnected: boolean = false;

  constructor(
    private readonly callback: (entries: ReadonlyArray<ResizeObserverEntry>) => void,
  ) {
    FakeResizeObserver.all.push(this);
  }

  observe(target: Element): void {
    this.targets.add(target);
  }

  unobserve(target: Element): void {
    this.targets.delete(target);
  }

  disconnect(): void {
    this.disconnected = true;
    this.targets.clear();
  }

  fire(target: Element, contentRect?: { width: number; height: number }): void {
    if (!this.targets.has(target)) {
      return;
    }
    const entry = {
      target,
      contentRect:
        contentRect == null
          ? undefined
          : {
              x: 0,
              y: 0,
              left: 0,
              top: 0,
              right: contentRect.width,
              bottom: contentRect.height,
              width: contentRect.width,
              height: contentRect.height,
              toJSON: () => ({}),
            },
    } as unknown as ResizeObserverEntry;
    this.callback([entry]);
  }
}

function mockRect(
  element: Element,
  rect: { left?: number; top?: number; width: number; height: number },
): void {
  const left: number = rect.left ?? 0;
  const top: number = rect.top ?? 0;
  const full: DOMRect = {
    x: left,
    y: top,
    left,
    top,
    right: left + rect.width,
    bottom: top + rect.height,
    width: rect.width,
    height: rect.height,
    toJSON: () => ({}),
  };
  jest.spyOn(element, "getBoundingClientRect").mockReturnValue(full);
}

const SHEET_A: StyleSheetText = { id: "vp-core", css: ":where(.hpt-root) { display: block; }" };
const SHEET_B: StyleSheetText = { id: "vp-theme", css: ":where(.hpt-root) { color: inherit; }" };

function stylesIn(root: ParentNode = document): HTMLStyleElement[] {
  return [...root.querySelectorAll<HTMLStyleElement>(`style[${STYLE_ID_ATTRIBUTE}]`)];
}

const savedGlobals = {
  ResizeObserver: globalThis.ResizeObserver,
  requestAnimationFrame: globalThis.requestAnimationFrame,
  cancelAnimationFrame: globalThis.cancelAnimationFrame,
};

let pendingRafs: Map<number, () => void>;
let nextRafId: number;

beforeEach(() => {
  FakeResizeObserver.all = [];
  pendingRafs = new Map<number, () => void>();
  nextRafId = 1;
  globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
  globalThis.requestAnimationFrame = (cb: FrameRequestCallback): number => {
    const id: number = nextRafId++;
    pendingRafs.set(id, () => cb(0));
    return id;
  };
  globalThis.cancelAnimationFrame = (id: number): void => {
    pendingRafs.delete(id);
  };
});

afterEach(() => {
  Object.assign(globalThis, savedGlobals);
  document.head.replaceChildren();
  document.body.replaceChildren();
  jest.restoreAllMocks();
});

describe("createDomViewPort: container measurement", () => {
  it("measures initial size and emits deduplicated ResizeObserver updates", () => {
    const container: HTMLDivElement = document.body.appendChild(document.createElement("div"));
    mockRect(container, { left: 10, top: 20, width: 800, height: 600 });

    const sizes: DomViewSize[] = [];
    const onResize: DomResizeListener = (size) => sizes.push(size);
    const port: DomViewPort = createDomViewPort(container, { onResize });

    expect(port.measureContainer()).toEqual({ width: 800, height: 600 });
    const expectedRect: DomViewRect = {
      x: 10,
      y: 20,
      left: 10,
      top: 20,
      right: 810,
      bottom: 620,
      width: 800,
      height: 600,
    };
    expect(port.measureContainerRect()).toEqual(expectedRect);
    expect(FakeResizeObserver.all).toHaveLength(1);
    const observer: FakeResizeObserver = FakeResizeObserver.all[0]!;
    expect(observer.targets.has(container)).toBe(true);

    // Same size does not emit.
    observer.fire(container);
    expect(sizes).toEqual([]);

    // New size notifies both initial and subscribed listeners.
    const extra: DomViewSize[] = [];
    const unsub = port.onResize((s) => extra.push(s));
    mockRect(container, { width: 640, height: 480 });
    observer.fire(container);
    expect(sizes).toEqual([{ width: 640, height: 480 }]);
    expect(extra).toEqual([{ width: 640, height: 480 }]);

    // Unsubscribed listener stops receiving updates.
    unsub();
    mockRect(container, { width: 500, height: 400 });
    observer.fire(container);
    expect(sizes).toEqual([
      { width: 640, height: 480 },
      { width: 500, height: 400 },
    ]);
    expect(extra).toEqual([{ width: 640, height: 480 }]);

    port.dispose();
    expect(observer.disconnected).toBe(true);
    expect(observer.targets.size).toBe(0);
  });

  it("uses ResizeObserverEntry.contentRect when getBoundingClientRect is 0x0", () => {
    const container: HTMLDivElement = document.body.appendChild(document.createElement("div"));
    const sizes: DomViewSize[] = [];
    const port: DomViewPort = createDomViewPort(container, {
      onResize: (size) => sizes.push(size),
    });

    FakeResizeObserver.all[0]!.fire(container, { width: 720, height: 360 });
    expect(sizes).toEqual([{ width: 720, height: 360 }]);

    port.dispose();
  });

  it("falls back to window resize when ResizeObserver is unavailable and cleans up on dispose", () => {
    Reflect.deleteProperty(globalThis, "ResizeObserver");
    const addSpy = jest.spyOn(window, "addEventListener");
    const removeSpy = jest.spyOn(window, "removeEventListener");

    const container: HTMLDivElement = document.body.appendChild(document.createElement("div"));
    mockRect(container, { width: 900, height: 500 });
    const sizes: DomViewSize[] = [];
    const port: DomViewPort = createDomViewPort(container, {
      onResize: (size) => sizes.push(size),
    });

    expect(addSpy).toHaveBeenCalledWith("resize", expect.any(Function), undefined);

    mockRect(container, { width: 420, height: 300 });
    window.dispatchEvent(new Event("resize"));
    expect(sizes).toEqual([{ width: 420, height: 300 }]);

    port.dispose();
    expect(removeSpy).toHaveBeenCalledWith("resize", expect.any(Function), undefined);

    mockRect(container, { width: 1024, height: 768 });
    window.dispatchEvent(new Event("resize"));
    expect(sizes).toEqual([{ width: 420, height: 300 }]);
  });
});

describe("createDomViewPort: pane measurement", () => {
  it("measures registered panes and optional resolver elements without hard-coded selectors", () => {
    const container: HTMLDivElement = document.body.appendChild(document.createElement("div"));
    const paneA: HTMLDivElement = container.appendChild(document.createElement("div"));
    const paneB: HTMLDivElement = container.appendChild(document.createElement("div"));
    const paneA2: HTMLDivElement = container.appendChild(document.createElement("div"));
    mockRect(paneA, { left: 0, top: 0, width: 300, height: 200 });
    mockRect(paneB, { left: 300, top: 0, width: 500, height: 200 });
    mockRect(paneA2, { left: 5, top: 5, width: 290, height: 190 });
    paneA.style.transform = "translate3d(12px, 0px, 0px)";

    const port: DomViewPort = createDomViewPort(container, {
      resolvePaneElement: (id) => (id === "b" ? paneB : null),
    });

    expect(port.measurePane("missing")).toBeNull();
    expect(port.measureElement(null)).toBeNull();
    expect(port.measurePane("b")).toEqual({
      x: 300,
      y: 0,
      left: 300,
      top: 0,
      right: 800,
      bottom: 200,
      width: 500,
      height: 200,
    });

    const unregisterA = port.registerPane("a", paneA);
    expect(port.measurePane("a")?.width).toBe(300);
    expect(port.readComputedTransform("a")).toBe("translate3d(12px, 0px, 0px)");

    // Replacing registration for "a" means the old unregister does not clear the new element.
    const unregisterA2 = port.registerPane("a", paneA2);
    unregisterA();
    expect(port.measurePane("a")?.width).toBe(290);

    unregisterA2();
    expect(port.measurePane("a")).toBeNull();

    port.dispose();
    expect(port.measurePane("b")).toBeNull();
    expect(port.measureContainerRect()).toBeNull();
  });
});

describe("createDomViewPort: pointer capture safety", () => {
  function attachCaptureMocks(element: HTMLElement): {
    held: Set<number>;
    setSpy: jest.Mock<(id: number) => void>;
    releaseSpy: jest.Mock<(id: number) => void>;
    hasSpy: jest.Mock<(id: number) => boolean>;
  } {
    const held: Set<number> = new Set<number>();
    const setSpy = jest.fn<(id: number) => void>((id) => {
      held.add(id);
    });
    const releaseSpy = jest.fn<(id: number) => void>((id) => {
      held.delete(id);
    });
    const hasSpy = jest.fn<(id: number) => boolean>((id) => held.has(id));
    Object.defineProperties(element, {
      setPointerCapture: { configurable: true, value: setSpy },
      releasePointerCapture: { configurable: true, value: releaseSpy },
      hasPointerCapture: { configurable: true, value: hasSpy },
    });
    return { held, setSpy, releaseSpy, hasSpy };
  }

  it("captures and releases valid pointer IDs on connected elements and exposes PointerCapturePort", () => {
    const container: HTMLDivElement = document.body.appendChild(document.createElement("div"));
    const { setSpy, releaseSpy } = attachCaptureMocks(container);
    const port: DomViewPort = createDomViewPort(container);

    expect(port.setPointerCapture(1)).toBe(true);
    expect(port.hasPointerCapture(1)).toBe(true);
    expect(port.pointerCapture.has(1)).toBe(true);
    expect(setSpy).toHaveBeenCalledWith(1);

    expect(port.releasePointerCapture(1)).toBe(true);
    expect(port.hasPointerCapture(1)).toBe(false);
    expect(releaseSpy).toHaveBeenCalledWith(1);

    // Releasing an uncaptured pointer is a safe no-op.
    expect(port.releasePointerCapture(1)).toBe(false);

    // PointerCapturePort interop + auto-release on dispose.
    expect(port.pointerCapture.capture(7)).toBe(true);
    expect(port.hasPointerCapture(7)).toBe(true);
    port.dispose();
    expect(releaseSpy).toHaveBeenCalledWith(7);
  });

  it("guards detached elements, invalid pointer IDs, missing methods, and thrown DOMExceptions", () => {
    const detached: HTMLDivElement = document.createElement("div");
    const { setSpy: detachedSet } = attachCaptureMocks(detached);
    const detachedPort: DomViewPort = createDomViewPort(detached);

    expect(detachedPort.setPointerCapture(1)).toBe(false);
    expect(detachedPort.hasPointerCapture(1)).toBe(false);
    expect(detachedPort.releasePointerCapture(1)).toBe(false);
    expect(detachedSet).not.toHaveBeenCalled();
    detachedPort.dispose();

    // Missing native pointer-capture methods (jsdom default).
    const plain: HTMLDivElement = document.body.appendChild(document.createElement("div"));
    const plainPort: DomViewPort = createDomViewPort(plain);
    expect(plainPort.setPointerCapture(1)).toBe(false);
    expect(plainPort.hasPointerCapture(1)).toBe(false);
    expect(plainPort.releasePointerCapture(1)).toBe(false);
    plainPort.dispose();

    // Invalid pointer IDs and thrown errors.
    const container: HTMLDivElement = document.body.appendChild(document.createElement("div"));
    const throwSet = jest.fn<(id: number) => void>(() => {
      throw new DOMException("No active pointer", "NotFoundError");
    });
    const throwRelease = jest.fn<(id: number) => void>(() => {
      throw new DOMException("Already released", "NotFoundError");
    });
    Object.defineProperties(container, {
      setPointerCapture: { configurable: true, value: throwSet },
      releasePointerCapture: { configurable: true, value: throwRelease },
      hasPointerCapture: { configurable: true, value: () => true },
    });

    const port: DomViewPort = createDomViewPort(container);
    for (const invalid of [-1, Number.NaN, Number.POSITIVE_INFINITY, 1.5]) {
      expect(port.setPointerCapture(invalid)).toBe(false);
      expect(port.hasPointerCapture(invalid)).toBe(false);
      expect(port.releasePointerCapture(invalid)).toBe(false);
    }
    expect(throwSet).not.toHaveBeenCalled();
    expect(throwRelease).not.toHaveBeenCalled();

    expect(port.setPointerCapture(2)).toBe(false);
    expect(port.releasePointerCapture(2)).toBe(false);
    port.dispose();
  });
});

describe("createDomViewPort: styles, frames, listeners, and double-dispose", () => {
  it("mounts styles by default, respects injectStyles: false, and releases cleanly on double-dispose", () => {
    const c1: HTMLDivElement = document.body.appendChild(document.createElement("div"));
    const c2: HTMLDivElement = document.body.appendChild(document.createElement("div"));

    const offPort: DomViewPort = createDomViewPort(c1, {
      styles: [SHEET_A],
      injectStyles: false,
    });
    expect(stylesIn()).toHaveLength(0);
    offPort.mountStyles([SHEET_B]);
    expect(stylesIn()).toHaveLength(0);
    offPort.dispose();
    offPort.dispose();

    const p1: DomViewPort = createDomViewPort(c1, { styles: [SHEET_A] });
    const p2: DomViewPort = createDomViewPort(c2, { styles: [SHEET_A] });
    expect(stylesIn()).toHaveLength(1);

    // Double-dispose on p1 must not decrement the shared ref-count twice.
    p1.dispose();
    p1.dispose();
    expect(p1.disposed).toBe(true);
    expect(stylesIn()).toHaveLength(1);

    p2.dispose();
    p2.dispose();
    expect(stylesIn()).toHaveLength(0);
  });

  it("cancels pending frames and removes tracked DOM listeners on dispose leaving nothing behind", () => {
    const container: HTMLDivElement = document.body.appendChild(document.createElement("div"));
    const port: DomViewPort = createDomViewPort(container);

    const onClick = jest.fn<EventListener>();
    const onFrame = jest.fn<() => void>();

    port.addListener(container, "click", onClick);
    const frameHandle: number = port.requestFrame(onFrame);
    expect(pendingRafs.size).toBe(1);

    container.dispatchEvent(new MouseEvent("click"));
    expect(onClick).toHaveBeenCalledTimes(1);

    port.dispose();
    port.dispose();

    // Frame was cancelled and listener was removed.
    expect(pendingRafs.size).toBe(0);
    port.cancelFrame(frameHandle);
    container.dispatchEvent(new MouseEvent("click"));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onFrame).not.toHaveBeenCalled();

    // Scheduling after dispose is a no-op and leaves zero pending frames/listeners.
    expect(port.requestFrame(onFrame)).toBe(0);
    expect(pendingRafs.size).toBe(0);
    const unsub = port.addListener(container, "click", onClick);
    container.dispatchEvent(new MouseEvent("click"));
    expect(onClick).toHaveBeenCalledTimes(1);
    unsub();
  });
});
