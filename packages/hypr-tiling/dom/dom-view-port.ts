/**
 * Pure DOM viewport adapter shared by framework and vanilla mounts: container
 * measurement (`ResizeObserver` + window-resize fallback), pane rect adapter,
 * guarded pointer capture/release, optional `./style-injector` mounting, and
 * deterministic idempotent `dispose()`. Zero React and zero app CSS selectors.
 */
import type { PointerCapturePort } from "../engine/pointer-capture-port";
import { mountStyle, type StyleRoot, type StyleSheetText } from "./style-injector";

export interface DomViewRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface DomViewSize {
  readonly width: number;
  readonly height: number;
}

export type DomResizeListener = (size: DomViewSize) => void;

export interface DomViewPortOptions {
  readonly onResize?: DomResizeListener;
  readonly resolvePaneElement?: (paneId: string, container: HTMLElement) => HTMLElement | null;
  readonly styles?: ReadonlyArray<StyleSheetText>;
  readonly injectStyles?: boolean;
  readonly styleRoot?: StyleRoot;
}

export interface DomViewPort {
  readonly container: HTMLElement;
  readonly disposed: boolean;
  readonly pointerCapture: PointerCapturePort;
  measureContainer(): DomViewSize;
  measureContainerRect(): DomViewRect | null;
  onResize(listener: DomResizeListener): () => void;
  registerPane(paneId: string, element: HTMLElement): () => void;
  measurePane(paneId: string): DomViewRect | null;
  measureElement(element: Element | null | undefined): DomViewRect | null;
  readComputedTransform(paneId: string): string | null;
  setPointerCapture(pointerId: number, target?: Element | null): boolean;
  releasePointerCapture(pointerId: number, target?: Element | null): boolean;
  hasPointerCapture(pointerId: number, target?: Element | null): boolean;
  requestFrame(callback: () => void): number;
  cancelFrame(handle: number): void;
  addListener(
    target: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ): () => void;
  mountStyles(sheets: ReadonlyArray<StyleSheetText>): () => void;
  dispose(): void;
}

const isValidPointerId = (id: number): boolean => Number.isInteger(id) && id >= 0;

function toViewRect(r: DOMRect | DOMRectReadOnly): DomViewRect {
  return { x: r.x, y: r.y, width: r.width, height: r.height, left: r.left, top: r.top, right: r.right, bottom: r.bottom };
}

const readContainerSize = (container: HTMLElement): DomViewSize => {
  const r: DOMRect = container.getBoundingClientRect();
  return r.width > 0 || r.height > 0 ? { width: r.width, height: r.height } : { width: container.clientWidth, height: container.clientHeight };
};

const ownerWindowOf = (node: Element): Window | null =>
  node.ownerDocument?.defaultView ?? (typeof window !== "undefined" ? window : null);

function resolveStyleRoot(container: HTMLElement, explicit?: StyleRoot): StyleRoot | undefined {
  if (explicit != null) return explicit;
  const rootNode: Node | undefined = typeof container.getRootNode === "function" ? container.getRootNode() : undefined;
  // The container's own window: a shadow root in an iframe is no instance of this realm's `ShadowRoot`.
  // A document with no window falls back to this realm's.
  const WinShadowRoot =
    container.ownerDocument?.defaultView?.ShadowRoot ?? (typeof ShadowRoot !== "undefined" ? ShadowRoot : undefined);
  if (WinShadowRoot != null && rootNode instanceof WinShadowRoot) return rootNode;
  return container.ownerDocument ?? undefined;
}

/** Create a standalone DOM viewport adapter bound to `container`. */
export function createDomViewPort(container: HTMLElement, options: DomViewPortOptions = {}): DomViewPort {
  const injectStyles: boolean = options.injectStyles ?? true;
  const styleRoot: StyleRoot | undefined = resolveStyleRoot(container, options.styleRoot);
  const panes: Map<string, HTMLElement> = new Map<string, HTMLElement>();
  const resizeListeners: Set<DomResizeListener> = new Set<DomResizeListener>();
  const cleanups: Set<() => void> = new Set<() => void>();
  const styleReleases: Set<() => void> = new Set<() => void>();
  const pendingFrames: Map<number, () => void> = new Map<number, () => void>();
  const capturedPointers: Map<number, Element> = new Map<number, Element>();

  let isDisposed: boolean = false;
  let nextFrameId: number = 1;
  let lastSize: DomViewSize = readContainerSize(container);
  let resizeObserver: ResizeObserver | null = null;

  if (options.onResize != null) resizeListeners.add(options.onResize);

  const emitSize = (next: DomViewSize): void => {
    if (isDisposed || (next.width === lastSize.width && next.height === lastSize.height)) return;
    lastSize = next;
    for (const listener of [...resizeListeners]) {
      if (resizeListeners.has(listener)) listener(next);
    }
  };

  const addListener = (
    target: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject,
    listenerOptions?: boolean | AddEventListenerOptions,
  ): (() => void) => {
    if (isDisposed) return (): void => {};
    target.addEventListener(type, listener, listenerOptions);
    let removed: boolean = false;
    const remove = (): void => {
      if (removed) return;
      removed = true;
      cleanups.delete(remove);
      target.removeEventListener(type, listener, listenerOptions);
    };
    cleanups.add(remove);
    return remove;
  };

  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver((entries: ReadonlyArray<ResizeObserverEntry>): void => {
      if (isDisposed) return;
      const measured: DomViewSize = readContainerSize(container);
      if (measured.width > 0 || measured.height > 0) {
        emitSize(measured);
        return;
      }
      const box: DOMRectReadOnly | undefined = entries.find((e) => e.target === container)?.contentRect;
      emitSize(box != null && Number.isFinite(box.width) && Number.isFinite(box.height) ? { width: box.width, height: box.height } : measured);
    });
    resizeObserver.observe(container);
  } else {
    const win: Window | null = ownerWindowOf(container);
    if (win != null) addListener(win, "resize", (): void => emitSize(readContainerSize(container)));
  }

  const mountStyles = (sheets: ReadonlyArray<StyleSheetText>): (() => void) => {
    if (isDisposed || sheets.length === 0) return (): void => {};
    const local: Array<() => void> = sheets.map((sheet) => {
      const release: () => void = mountStyle(sheet, { injectStyles, root: styleRoot });
      styleReleases.add(release);
      return release;
    });
    let released: boolean = false;
    return (): void => {
      if (released) return;
      released = true;
      for (const release of local) {
        styleReleases.delete(release);
        release();
      }
    };
  };

  if (options.styles != null && options.styles.length > 0) mountStyles(options.styles);

  const resolvePane = (paneId: string): HTMLElement | null =>
    isDisposed ? null : (panes.get(paneId) ?? options.resolvePaneElement?.(paneId, container) ?? null);

  const measureElement = (element: Element | null | undefined): DomViewRect | null =>
    isDisposed || element == null ? null : toViewRect(element.getBoundingClientRect());

  const hasPointerCapture = (pointerId: number, target?: Element | null): boolean => {
    const element: Element = target ?? container;
    if (isDisposed || !isValidPointerId(pointerId) || !element.isConnected || typeof element.hasPointerCapture !== "function") return false;
    try { return element.hasPointerCapture(pointerId); } catch { return false; }
  };

  const setPointerCapture = (pointerId: number, target?: Element | null): boolean => {
    const element: Element = target ?? container;
    if (isDisposed || !isValidPointerId(pointerId) || !element.isConnected || typeof element.setPointerCapture !== "function") return false;
    try {
      element.setPointerCapture(pointerId);
      capturedPointers.set(pointerId, element);
      return true;
    } catch { return false; }
  };

  const releaseCaptureOn = (pointerId: number, element: Element): boolean => {
    // Another target keeps the real holder tracked, so dispose() still releases it.
    if (capturedPointers.get(pointerId) === element) capturedPointers.delete(pointerId);
    if (!element.isConnected || typeof element.releasePointerCapture !== "function") return false;
    if (typeof element.hasPointerCapture === "function") {
      try { if (!element.hasPointerCapture(pointerId)) return false; } catch { return false; }
    }
    try { element.releasePointerCapture(pointerId); return true; } catch { return false; }
  };

  const releasePointerCapture = (pointerId: number, target?: Element | null): boolean => {
    // A disposed port holds nothing: a capture on the container now belongs to a newer port.
    if (isDisposed) return false;
    if (!isValidPointerId(pointerId)) return false;
    return releaseCaptureOn(pointerId, target ?? capturedPointers.get(pointerId) ?? container);
  };

  const requestFrame = (callback: () => void): number => {
    if (isDisposed) return 0;
    const win: Window | null = ownerWindowOf(container);
    const raf = typeof win?.requestAnimationFrame === "function" ? win.requestAnimationFrame.bind(win) : typeof requestAnimationFrame === "function" ? requestAnimationFrame : null;
    const caf = typeof win?.cancelAnimationFrame === "function" ? win.cancelAnimationFrame.bind(win) : typeof cancelAnimationFrame === "function" ? cancelAnimationFrame : null;
    const id: number = nextFrameId++;
    const run = (): void => {
      pendingFrames.delete(id);
      if (!isDisposed) callback();
    };
    if (raf != null) {
      const nativeHandle: number = raf(run);
      pendingFrames.set(id, (): void => caf?.(nativeHandle));
      return id;
    }
    const timer: ReturnType<typeof setTimeout> = setTimeout(run, 16);
    pendingFrames.set(id, (): void => clearTimeout(timer));
    return id;
  };

  const cancelFrame = (handle: number): void => {
    const cancel: (() => void) | undefined = pendingFrames.get(handle);
    pendingFrames.delete(handle);
    cancel?.();
  };

  const dispose = (): void => {
    if (isDisposed) return;
    isDisposed = true;
    resizeObserver?.disconnect();
    resizeObserver = null;
    for (const cleanup of [...cleanups]) cleanup();
    cleanups.clear();
    for (const cancel of [...pendingFrames.values()]) cancel();
    pendingFrames.clear();
    for (const [id, element] of [...capturedPointers.entries()]) releaseCaptureOn(id, element);
    capturedPointers.clear();
    for (const release of [...styleReleases]) release();
    styleReleases.clear();
    resizeListeners.clear();
    panes.clear();
  };

  const pointerCapture: PointerCapturePort = {
    capture: (id: number): boolean => setPointerCapture(id),
    release: (id: number): void => {
      releasePointerCapture(id, container);
    },
    has: (id: number): boolean => hasPointerCapture(id),
  };

  return {
    container,
    get disposed(): boolean {
      return isDisposed;
    },
    pointerCapture,
    measureContainer: (): DomViewSize => (isDisposed ? lastSize : readContainerSize(container)),
    measureContainerRect: (): DomViewRect | null => measureElement(container),
    onResize(listener: DomResizeListener): () => void {
      if (isDisposed) return (): void => {};
      const wrapped: DomResizeListener = (size: DomViewSize): void => listener(size);
      resizeListeners.add(wrapped);
      return (): void => {
        resizeListeners.delete(wrapped);
      };
    },
    registerPane(paneId: string, element: HTMLElement): () => void {
      if (isDisposed) return (): void => {};
      panes.set(paneId, element);
      return (): void => {
        if (panes.get(paneId) === element) panes.delete(paneId);
      };
    },
    measurePane: (paneId: string): DomViewRect | null => measureElement(resolvePane(paneId)),
    measureElement,
    readComputedTransform(paneId: string): string | null {
      const element: HTMLElement | null = resolvePane(paneId);
      const win: Window | null = element == null ? null : ownerWindowOf(element);
      return element == null || typeof win?.getComputedStyle !== "function" ? null : win.getComputedStyle(element).transform;
    },
    setPointerCapture,
    releasePointerCapture,
    hasPointerCapture,
    requestFrame,
    cancelFrame,
    addListener,
    mountStyles,
    dispose,
  };
}
