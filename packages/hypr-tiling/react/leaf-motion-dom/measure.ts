/** Where a leaf and the leaves' container are laid out, from offset geometry. */
import type { Rect } from "@n-uf/motion";

/** Offset of `element`'s border box from the document, ignoring transforms. */
function offsetFromDocument(element: HTMLElement): { x: number; y: number } {
  let x: number = 0;
  let y: number = 0;
  let node: HTMLElement | null = element;
  while (node != null) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return { x, y };
}

/**
 * The leaf's LAYOUT rect relative to `container`, from offset geometry, so a
 * transform on the leaf (a glide in flight) never leaks into its target.
 * `null` when the leaf is not laid out (display: none, detached).
 */
export function measureLeafLayoutRect(leaf: HTMLElement, container: HTMLElement): Rect | null {
  if (!leaf.isConnected || leaf.offsetParent == null) {
    return null;
  }
  const width: number = leaf.offsetWidth;
  const height: number = leaf.offsetHeight;
  if (width <= 0 || height <= 0) {
    return null;
  }
  const at: { x: number; y: number } = offsetFromDocument(leaf);
  const origin: { x: number; y: number } = offsetFromDocument(container);
  return { x: at.x - origin.x, y: at.y - origin.y, width, height };
}

/**
 * The leaves' container (the frame every leaf rect is measured in) as placed
 * in the renderer's root, and the root's size: offset geometry, so a transform
 * or a scroll both share never counts.
 */
export interface LeafFrameGeometry {
  /** The container's offset within the root. */
  readonly x: number;
  readonly y: number;
  /** The container's size. */
  readonly width: number;
  readonly height: number;
  /** The root's size. */
  readonly rootWidth: number;
  readonly rootHeight: number;
}

/** Measure `container` within `root` (without a root, the container is its own root). */
export function measureLeafFrame(container: HTMLElement, root: HTMLElement | null): LeafFrameGeometry {
  const width: number = container.offsetWidth;
  const height: number = container.offsetHeight;
  if (root == null || root === container) {
    return { x: 0, y: 0, width, height, rootWidth: width, rootHeight: height };
  }
  const at: { x: number; y: number } = offsetFromDocument(container);
  const origin: { x: number; y: number } = offsetFromDocument(root);
  return { x: at.x - origin.x, y: at.y - origin.y, width, height, rootWidth: root.offsetWidth, rootHeight: root.offsetHeight };
}

/** What a commit does with the leaves' frame ({@link leafFrameChange}). */
export interface LeafFrameChange {
  /** Every leaf lands at once: the host resized the renderer. */
  readonly snap: boolean;
  /** How far the container moved on screen within the root since the last sync. */
  readonly moveX: number;
  readonly moveY: number;
}

/**
 * Two rules, apart. Snap only when the container's size and the root's size
 * both changed (the host resized the renderer); a container resized inside a
 * steady root is the renderer's own chrome (a tab strip shown or hidden with a
 * maximize or a restore) and glides, except while an arrival is unpainted
 * (`arriving`), which keeps its jump. Carry whenever the container moved within
 * the root, resized or not: the leaves stay where they are on screen.
 */
export function leafFrameChange(
  previous: LeafFrameGeometry | null,
  next: LeafFrameGeometry,
  arriving: boolean,
): LeafFrameChange {
  if (previous == null) {
    return { snap: false, moveX: 0, moveY: 0 };
  }
  const resized: boolean = previous.width !== next.width || previous.height !== next.height;
  const rootResized: boolean = previous.rootWidth !== next.rootWidth || previous.rootHeight !== next.rootHeight;
  return {
    snap: resized && (rootResized || arriving),
    moveX: next.x - previous.x,
    moveY: next.y - previous.y,
  };
}
