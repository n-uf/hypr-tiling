/**
 * A pane's vertical overscroll never reaches a page that has nothing to scroll; a page that scrolls keeps getting it.
 *
 * Scrolling past the end of a pane's body chains to the next scroll container up. Where nothing up there can scroll,
 * the only thing the chain can do is bounce the page or pull to refresh, which is never what a drag in a pane meant.
 * Where something can (the document of a long page, a host's own scrolling `<main>`), the chain is the scroll the
 * user asked for, so it stays open.
 *
 * The decision is made when a gesture starts, on the renderer root: `pointerover` (it comes before a wheel) and a
 * passive `touchstart` (a value written there holds for the touch it starts). It writes or clears
 * `overscroll-behavior-y` on the root only, which works because the root is a scroll container (`overflow: hidden`
 * in every built-in theme). It stays out of the way:
 *
 * - the host's own `overscroll-behavior-y` on the root wins: nothing is written over a value the library did not
 *   write;
 * - inside a frame nothing is contained: scrolling chains from a frame into its parent page, which owns
 *   pull-to-refresh;
 * - `overscroll-behavior-x` is untouched (the back gesture stays the host's).
 *
 * Nothing is rendered: the server's markup and the hydration render are unchanged.
 */

const PROPERTY: string = "overscroll-behavior-y";
const SCROLLING_OVERFLOW: ReadonlySet<string> = new Set<string>(["auto", "scroll", "overlay"]);
const CLOSED_OVERFLOW: ReadonlySet<string> = new Set<string>(["hidden", "clip"]);

/** The element's vertical overflow, from the shorthand's last value where the longhand is not given. */
function overflowYOf(element: Element, view: Window): string {
  const style: CSSStyleDeclaration = view.getComputedStyle(element);
  return style.overflowY !== "" ? style.overflowY : (style.overflow.split(" ").at(-1) ?? "");
}

/** Whether `element` is a scroll container that can scroll vertically now. */
function scrollsY(element: Element, view: Window): boolean {
  return SCROLLING_OVERFLOW.has(overflowYOf(element, view)) && element.scrollHeight > element.clientHeight;
}

/** `visible`, or nothing computed (an engine without layout): the box hands its overflow on. */
function isVisible(overflow: string): boolean {
  return overflow === "" || overflow === "visible";
}

/**
 * Whether the document can scroll vertically: the viewport, or a body that scrolls on its own. The viewport takes
 * html's overflow, or body's while html's is `visible` (CSS overflow propagation); once html's is not `visible`,
 * body is a box of its own and may be the page's real scroller (`html { overflow: hidden } body { overflow: auto }`).
 */
function documentScrollsY(doc: Document, view: Window): boolean {
  const html: HTMLElement = doc.documentElement;
  const body: HTMLElement | null = doc.body;
  const htmlY: string = overflowYOf(html, view);
  const bodyReachesViewport: boolean = isVisible(htmlY);
  if (body != null && !bodyReachesViewport && scrollsY(body, view)) {
    return true;
  }
  const viewportY: string = bodyReachesViewport && body != null ? overflowYOf(body, view) : htmlY;
  if (CLOSED_OVERFLOW.has(viewportY)) {
    return false;
  }
  const scroller: Element = doc.scrollingElement ?? html;
  return scroller.scrollHeight > Math.max(scroller.clientHeight, view.innerHeight);
}

/** The next box up the scroll chain (the flat tree): a light child's slot, the parent, or a shadow root's host. */
function boxAbove(node: Element): Element | null {
  if (node.assignedSlot != null) {
    return node.assignedSlot;
  }
  if (node.parentElement != null) {
    return node.parentElement;
  }
  const top: Node = node.getRootNode();
  return top !== node.ownerDocument && "host" in top ? (top as ShadowRoot).host : null;
}

function inFrame(view: Window): boolean {
  try {
    return view.top !== view.self;
  } catch {
    // A cross-origin parent: a frame all the same.
    return true;
  }
}

/**
 * Whether the root should contain vertical overscroll now: not in a frame, and no scroll container between the root
 * and the top (its ancestors, then the document) can scroll vertically.
 */
export function shouldContainPaneOverscroll(root: HTMLElement): boolean {
  const doc: Document = root.ownerDocument;
  const view: Window | null = doc.defaultView;
  if (view == null || inFrame(view)) {
    return false;
  }
  for (let node: Element | null = boxAbove(root); node != null; node = boxAbove(node)) {
    if (node === doc.documentElement || node === doc.body) {
      break;
    }
    if (scrollsY(node, view)) {
      return false;
    }
  }
  return !documentScrollsY(doc, view);
}

/** Listen on `root` for gesture starts and keep its `overscroll-behavior-y` by the rule above. Returns the cleanup. */
export function attachPaneOverscroll(root: HTMLElement): () => void {
  const view: Window | null = root.ownerDocument.defaultView;
  if (view == null) {
    return (): void => undefined;
  }
  let written: boolean = false;
  const update = (): void => {
    if (!written) {
      const own: string = view.getComputedStyle(root).getPropertyValue(PROPERTY);
      if (own !== "" && own !== "auto") {
        // The host set its own value (a class, a stylesheet or an inline style): it wins.
        return;
      }
    }
    if (shouldContainPaneOverscroll(root)) {
      if (!written) {
        root.style.setProperty(PROPERTY, "contain");
        written = true;
      }
    } else if (written) {
      root.style.removeProperty(PROPERTY);
      written = false;
    }
  };
  root.addEventListener("pointerover", update);
  root.addEventListener("touchstart", update, { passive: true });
  return (): void => {
    root.removeEventListener("pointerover", update);
    root.removeEventListener("touchstart", update);
    if (written) {
      root.style.removeProperty(PROPERTY);
    }
  };
}
