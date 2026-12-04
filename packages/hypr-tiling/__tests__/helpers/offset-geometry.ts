/**
 * Offset geometry for renderer tests in jsdom (which has no layout), keyed on the renderer's own elements:
 *
 * - the root (`.hpt-root`) is `root.width × root.height` at the client origin;
 * - the viewport (`[data-hpt-viewport]`) fills the root, less a band of `stripBand` px for each pane tab strip the
 *   root draws beside it (a direct child of the root holding a `role="tablist"`): above it for a strip before it,
 *   under it for one after it. With `rootGrowsWithStrip`, the root grows by the bands instead and the viewport keeps
 *   the root's base size (a root sized by its content);
 * - each leaf wrapper (`[data-hpt-leaf]`, keyed by tile id) is where `leafBox` puts it, in the viewport; an element
 *   inside a leaf takes the leaf's size;
 * - `offsetParent` is the parent element, so a leaf's offset from the viewport is its own box, as in a browser.
 *
 * `offset*`, `client*` and `getBoundingClientRect` are stubbed on the prototypes between `install()` and `restore()`.
 */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OffsetGeometry {
  /** The root's base size: a host resize changes it. */
  readonly root: { width: number; height: number };
  /** The height a pane tab strip takes beside the viewport (the strip and its margin). */
  stripBand: number;
  /** The root grows by the strip bands; the viewport keeps the base size. */
  rootGrowsWithStrip: boolean;
  /** Where a leaf is laid out in the viewport, given the viewport's box and whether a pane tab strip is drawn. */
  leafBox: (tileId: string, viewport: Box, strip: boolean) => Box | null;
  /** The viewport's box in the root, as now drawn. */
  viewportOf(element: HTMLElement): Box;
  install(): void;
  restore(): void;
  /** Back to a 1000 × 600 root, a 34 px band, no growth, two halves (`a` left, the rest right; full with a strip). */
  reset(): void;
}

const ROOT_SELECTOR: string = ".hpt-root";
const VIEWPORT_SELECTOR: string = "[data-hpt-viewport]";
const LEAF_SELECTOR: string = "[data-hpt-leaf]";

/** Halves: `a` (and `c`) on the left, the others on the right; with a strip, every drawn leaf fills the viewport. */
export function halvesOrFull(tileId: string, viewport: Box, strip: boolean): Box {
  if (strip) {
    return { x: 0, y: 0, width: viewport.width, height: viewport.height };
  }
  const half: number = viewport.width / 2;
  const left: boolean = tileId === "a" || tileId === "c";
  return { x: left ? 0 : half, y: 0, width: half, height: viewport.height };
}

export function createOffsetGeometry(): OffsetGeometry {
  const originals: Array<[object, string, PropertyDescriptor | undefined]> = [];

  const bands = (root: HTMLElement, viewport: HTMLElement): { top: number; bottom: number; strip: boolean } => {
    let top: number = 0;
    let bottom: number = 0;
    let before: boolean = true;
    for (const child of Array.from(root.children)) {
      if (child === viewport) {
        before = false;
        continue;
      }
      if (child.querySelector('[role="tablist"]') != null) {
        if (before) top += geometry.stripBand;
        else bottom += geometry.stripBand;
      }
    }
    return { top, bottom, strip: top + bottom > 0 };
  };

  const rootSizeOf = (root: HTMLElement): { width: number; height: number } => {
    if (!geometry.rootGrowsWithStrip) {
      return geometry.root;
    }
    const viewport: HTMLElement | null = root.querySelector<HTMLElement>(VIEWPORT_SELECTOR);
    const extra = viewport == null ? { top: 0, bottom: 0 } : bands(root, viewport);
    return { width: geometry.root.width, height: geometry.root.height + extra.top + extra.bottom };
  };

  const viewportBox = (viewport: HTMLElement): { box: Box; strip: boolean } => {
    const root: HTMLElement | null = viewport.closest<HTMLElement>(ROOT_SELECTOR);
    if (root == null) {
      return { box: { x: 0, y: 0, ...geometry.root }, strip: false };
    }
    const { top, bottom, strip } = bands(root, viewport);
    const height: number = geometry.rootGrowsWithStrip ? geometry.root.height : geometry.root.height - top - bottom;
    return { box: { x: 0, y: top, width: geometry.root.width, height }, strip };
  };

  /** A leaf wrapper's box in its viewport. */
  const leafOf = (leaf: HTMLElement): Box | null => {
    const id: string | null = leaf.getAttribute("data-hpt-leaf");
    const viewport: HTMLElement | null = leaf.closest<HTMLElement>(VIEWPORT_SELECTOR);
    if (id == null || viewport == null) {
      return null;
    }
    const { box, strip } = viewportBox(viewport);
    return geometry.leafBox(id, box, strip);
  };

  /** What an element measures as: its offset in its parent and its size. */
  const measure = (element: HTMLElement): { x: number; y: number; width: number; height: number } => {
    if (element.matches(LEAF_SELECTOR)) {
      const box: Box | null = leafOf(element);
      if (box != null) return box;
    }
    const leaf: HTMLElement | null = element.closest<HTMLElement>(LEAF_SELECTOR);
    if (leaf != null) {
      const box: Box | null = leafOf(leaf);
      if (box != null) return { x: 0, y: 0, width: box.width, height: box.height };
    }
    if (element.matches(VIEWPORT_SELECTOR)) {
      return viewportBox(element).box;
    }
    const viewport: HTMLElement | null = element.closest<HTMLElement>(VIEWPORT_SELECTOR);
    if (viewport != null) {
      const box: Box = viewportBox(viewport).box;
      return { x: 0, y: 0, width: box.width, height: box.height };
    }
    const root: HTMLElement | null = element.closest<HTMLElement>(ROOT_SELECTOR);
    const size = root == null ? geometry.root : rootSizeOf(root);
    return { x: 0, y: 0, width: size.width, height: size.height };
  };

  /** Client box: the offsets summed up the parent chain (the root sits at the client origin). */
  const clientBox = (element: HTMLElement): Box => {
    const own = measure(element);
    let x: number = 0;
    let y: number = 0;
    let node: HTMLElement | null = element;
    while (node != null) {
      const at = measure(node);
      x += at.x;
      y += at.y;
      node = node.parentElement;
    }
    return { x, y, width: own.width, height: own.height };
  };

  const stub = (target: object, name: string, descriptor: PropertyDescriptor): void => {
    originals.push([target, name, Object.getOwnPropertyDescriptor(target, name)]);
    Object.defineProperty(target, name, { configurable: true, ...descriptor });
  };

  const geometry: OffsetGeometry = {
    root: { width: 1000, height: 600 },
    stripBand: 34,
    rootGrowsWithStrip: false,
    leafBox: halvesOrFull,
    viewportOf: (element: HTMLElement): Box => viewportBox(element).box,
    install(): void {
      const proto: HTMLElement = HTMLElement.prototype;
      stub(proto, "offsetParent", { get(this: HTMLElement): unknown { return this.parentElement; } });
      stub(proto, "offsetLeft", { get(this: HTMLElement): number { return measure(this).x; } });
      stub(proto, "offsetTop", { get(this: HTMLElement): number { return measure(this).y; } });
      stub(proto, "offsetWidth", { get(this: HTMLElement): number { return measure(this).width; } });
      stub(proto, "offsetHeight", { get(this: HTMLElement): number { return measure(this).height; } });
      stub(proto, "clientWidth", { get(this: HTMLElement): number { return measure(this).width; } });
      stub(proto, "clientHeight", { get(this: HTMLElement): number { return measure(this).height; } });
      stub(Element.prototype, "getBoundingClientRect", {
        value(this: Element): DOMRect {
          const box: Box = this instanceof HTMLElement ? clientBox(this) : { x: 0, y: 0, ...geometry.root };
          const { x, y, width, height } = box;
          return { x, y, left: x, top: y, width, height, right: x + width, bottom: y + height, toJSON: (): void => undefined } as DOMRect;
        },
      });
    },
    restore(): void {
      for (const [target, name, descriptor] of originals.reverse()) {
        if (descriptor != null) Object.defineProperty(target, name, descriptor);
        else Reflect.deleteProperty(target, name);
      }
      originals.length = 0;
    },
    reset(): void {
      geometry.root.width = 1000;
      geometry.root.height = 600;
      geometry.stripBand = 34;
      geometry.rootGrowsWithStrip = false;
      geometry.leafBox = halvesOrFull;
    },
  };
  return geometry;
}
