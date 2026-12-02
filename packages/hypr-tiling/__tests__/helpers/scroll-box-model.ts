/**
 * A scroll-offset model for jsdom, which has none (its `scrollTop` is always 0).
 *
 * It does what a browser does with an element's scroll offset, as measured in Chromium:
 * - The offset lives in the element's layout box. An element that is removed from the document (on its own or with
 *   an ancestor) loses its box, so it reads 0 when it comes back, and no `scroll` event says so. That covers
 *   `insertBefore` / `appendChild` of a connected node (a move), `removeChild`, `replaceChild` and
 *   `textContent = …`.
 * - A `display: none` toggle with no move keeps the offset. The element reads 0 while hidden (it has no box) and
 *   drops writes, then reads its offset again once shown.
 * - A write is clamped to the scroll range (`setScrollRange`; 10 000 px each way by default).
 * - A write that changes the offset fires one `scroll` event at the element on a later task (as the next frame
 *   would). `userScroll` stands for a scroll the visitor makes, so its event fires at once.
 * - The same reset for the ChildNode / ParentNode forms: `remove`, `replaceWith`, `before`, `after`, `append`,
 *   `prepend`.
 * - `scrollTo({ top, left, behavior })` writes both axes. `behavior: "smooth"` (or `"auto"` under a scroller's
 *   `scroll-behavior: smooth`) is recorded in `writes` and applied at once; the tests read the behavior.
 *
 * `writes` lists every programmatic write (not `userScroll`), so a test can assert that nothing was written.
 *
 * It patches one window's prototypes (the test's own by default; pass an iframe's `contentWindow` for its document).
 * Its own checks read `nodeType` and `style`, never `instanceof`, so nodes of either realm pass through it.
 */

export interface ScrollOffset {
  readonly top: number;
  readonly left: number;
}

export interface ScrollWrite {
  readonly element: Element;
  readonly top: number;
  readonly left: number;
  /** `"assign"` for `scrollTop =` / `scrollLeft =`, else the `scrollTo` behavior (`"auto"` when none was given). */
  readonly via: "assign" | ScrollBehavior;
}

export interface ScrollBoxModel {
  readonly writes: ScrollWrite[];
  /** The largest offset each axis can take (the content's size minus the box's). */
  setScrollRange(element: Element, range: ScrollOffset): void;
  /** A scroll the visitor makes: sets the offset (clamped) and fires `scroll` at once. */
  userScroll(element: Element, top: number, left?: number): void;
  /** The offset as the page would read it. */
  read(element: Element): ScrollOffset;
  uninstall(): void;
}

const DEFAULT_RANGE: ScrollOffset = { top: 10_000, left: 10_000 };

/** Element node, of any realm. */
const isElement = (node: unknown): node is Element => (node as Node | null)?.nodeType === 1;
/** Any DOM node, of any realm. */
const isNode = (value: unknown): value is Node => typeof (value as Node | null)?.nodeType === "number";

export function installScrollBoxModel(view: Window & typeof globalThis = window): ScrollBoxModel {
  const { Element, Node, Event } = view;
  const offsets: WeakMap<Element, { top: number; left: number }> = new WeakMap();
  const ranges: WeakMap<Element, ScrollOffset> = new WeakMap();
  const writes: ScrollWrite[] = [];
  const restorers: Array<() => void> = [];

  const hidden = (element: Element): boolean => {
    if (!element.isConnected) return true;
    for (let at: Element | null = element; at != null; at = at.parentElement) {
      if ((at as Partial<HTMLElement>).style?.display === "none") return true;
    }
    return false;
  };
  const stored = (element: Element): { top: number; left: number } => {
    let offset = offsets.get(element);
    if (offset == null) {
      offset = { top: 0, left: 0 };
      offsets.set(element, offset);
    }
    return offset;
  };
  const read = (element: Element): ScrollOffset => (hidden(element) ? { top: 0, left: 0 } : { ...stored(element) });
  const clamp = (value: number, max: number): number => Math.min(Math.max(0, value), max);
  /** Sets the offset; true when it changed. Writes to an element with no box are dropped. */
  const set = (element: Element, top: number | undefined, left: number | undefined): boolean => {
    if (hidden(element)) return false;
    const range: ScrollOffset = ranges.get(element) ?? DEFAULT_RANGE;
    const offset = stored(element);
    const nextTop: number = top == null ? offset.top : clamp(top, range.top);
    const nextLeft: number = left == null ? offset.left : clamp(left, range.left);
    const changed: boolean = nextTop !== offset.top || nextLeft !== offset.left;
    offset.top = nextTop;
    offset.left = nextLeft;
    return changed;
  };
  const fireLater = (element: Element): void => {
    setTimeout((): void => {
      element.dispatchEvent(new Event("scroll"));
    }, 0);
  };
  /** The element and everything inside it lose their boxes: their offsets go back to 0. */
  const dropBoxes = (node: Node): void => {
    if (!isElement(node)) return;
    for (const element of [node, ...node.querySelectorAll("*")]) {
      const offset = offsets.get(element);
      if (offset != null) {
        offset.top = 0;
        offset.left = 0;
      }
    }
  };

  const define = (target: object, name: string, descriptor: PropertyDescriptor): void => {
    const original: PropertyDescriptor | undefined = Object.getOwnPropertyDescriptor(target, name);
    Object.defineProperty(target, name, { configurable: true, ...descriptor });
    restorers.push((): void => {
      if (original == null) {
        Reflect.deleteProperty(target, name);
      } else {
        Object.defineProperty(target, name, original);
      }
    });
  };

  define(Element.prototype, "scrollTop", {
    get(this: Element): number {
      return read(this).top;
    },
    set(this: Element, value: number): void {
      writes.push({ element: this, top: value, left: read(this).left, via: "assign" });
      if (set(this, value, undefined)) fireLater(this);
    },
  });
  define(Element.prototype, "scrollLeft", {
    get(this: Element): number {
      return read(this).left;
    },
    set(this: Element, value: number): void {
      writes.push({ element: this, top: read(this).top, left: value, via: "assign" });
      if (set(this, undefined, value)) fireLater(this);
    },
  });
  define(Element.prototype, "scrollTo", {
    writable: true,
    value(this: Element, first?: ScrollToOptions | number, second?: number): void {
      const options: ScrollToOptions =
        typeof first === "number" ? { left: first, top: second } : (first ?? {});
      writes.push({
        element: this,
        top: options.top ?? read(this).top,
        left: options.left ?? read(this).left,
        via: options.behavior ?? "auto",
      });
      if (set(this, options.top, options.left)) fireLater(this);
    },
  });

  const nodeProto = Node.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
  for (const name of ["insertBefore", "appendChild"] as const) {
    const original = nodeProto[name]!;
    define(Node.prototype, name, {
      writable: true,
      value(this: Node, node: Node, ...rest: unknown[]): unknown {
        if (node.isConnected) dropBoxes(node);
        return original.call(this, node, ...rest);
      },
    });
  }
  const originalRemove = nodeProto.removeChild!;
  define(Node.prototype, "removeChild", {
    writable: true,
    value(this: Node, node: Node): unknown {
      if (node.isConnected) dropBoxes(node);
      return originalRemove.call(this, node);
    },
  });
  const originalReplace = nodeProto.replaceChild!;
  define(Node.prototype, "replaceChild", {
    writable: true,
    value(this: Node, node: Node, child: Node): unknown {
      if (child.isConnected) dropBoxes(child);
      if (node.isConnected) dropBoxes(node);
      return originalReplace.call(this, node, child);
    },
  });
  // The ChildNode / ParentNode forms jsdom implements on their own (not through the Node methods above).
  const elementProto = Element.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
  for (const name of ["remove", "replaceWith"] as const) {
    const original = elementProto[name]!;
    define(Element.prototype, name, {
      writable: true,
      value(this: Element, ...rest: unknown[]): unknown {
        if (this.isConnected) dropBoxes(this);
        for (const node of rest) if (isNode(node) && node.isConnected) dropBoxes(node);
        return original.call(this, ...rest);
      },
    });
  }
  for (const name of ["before", "after", "append", "prepend"] as const) {
    const original = elementProto[name]!;
    define(Element.prototype, name, {
      writable: true,
      value(this: Element, ...rest: unknown[]): unknown {
        for (const node of rest) if (isNode(node) && node.isConnected) dropBoxes(node);
        return original.call(this, ...rest);
      },
    });
  }
  const textContent: PropertyDescriptor = Object.getOwnPropertyDescriptor(Node.prototype, "textContent")!;
  define(Node.prototype, "textContent", {
    get(this: Node): string | null {
      return textContent.get!.call(this) as string | null;
    },
    set(this: Node, value: string | null): void {
      if (this.isConnected) for (const child of [...this.childNodes]) dropBoxes(child);
      textContent.set!.call(this, value);
    },
  });

  return {
    writes,
    setScrollRange(element: Element, range: ScrollOffset): void {
      ranges.set(element, range);
    },
    userScroll(element: Element, top: number, left?: number): void {
      set(element, top, left);
      element.dispatchEvent(new Event("scroll"));
    },
    read,
    uninstall(): void {
      for (const restore of restorers.reverse()) restore();
    },
  };
}
