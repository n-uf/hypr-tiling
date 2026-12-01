/**
 * Where a page stage draws a swipe: the part of its root that is on screen, between the insets a pinned bar or two
 * cover (`scroll-padding-top` / `-bottom` on the document). Pure; the stage reads the rects and calls these on every
 * drawn frame.
 *
 * @internal
 */

/** A rect as `getBoundingClientRect` gives it (only these fields are read). */
export interface PageRectLike {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
}

/** The frame, relative to the viewport layer it is drawn in. */
export interface PageFrameRect {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
}

/** The px a pinned bar covers at the top and at the bottom of the screen. */
export interface PageInset {
  readonly top: number;
  readonly bottom: number;
}

/**
 * The part of `root` on screen between the insets, relative to `viewport`: the fixed, `inset: 0` layer the frame is
 * drawn in, whose rect is the box fixed elements are laid out in. That is the screen itself, unless an ancestor makes
 * a containing block for fixed elements (a transform, a filter): then it is that ancestor's box, and the frame is kept
 * to the part of it that is on `screen` too. The insets are the screen's (a pinned bar covers the screen). Horizontally
 * the frame is the root's box. Null when no part of the root is on screen between the insets.
 */
export function pageFrame(
  root: PageRectLike,
  viewport: PageRectLike,
  screen: PageRectLike,
  inset: PageInset,
): PageFrameRect | null {
  const top: number = Math.max(root.top, viewport.top, screen.top + Math.max(0, inset.top));
  const bottom: number = Math.min(
    root.top + root.height,
    viewport.top + viewport.height,
    screen.top + screen.height - Math.max(0, inset.bottom),
  );
  if (!(bottom > top) || !(root.width > 0)) {
    return null;
  }
  return { top: top - viewport.top, left: root.left - viewport.left, width: root.width, height: bottom - top };
}

const PX: RegExp = /^(-?(?:\d+\.?\d*|\.\d+))px$/;
const PERCENT: RegExp = /^(-?(?:\d+\.?\d*|\.\d+))%$/;

/**
 * A computed `scroll-padding-top` or `-bottom` in px: `"Npx"` → N; `"N%"` → N% of `viewportHeight` (the screen's); `"auto"` or empty
 * → 0. Anything else (a `calc()` that keeps a percentage) is not read: 0, and `onUnreadable` is told. Never negative.
 */
export function scrollPaddingPx(value: string, viewportHeight: number, onUnreadable?: (value: string) => void): number {
  const text: string = value.trim();
  if (text === "" || text === "auto") {
    return 0;
  }
  const px: RegExpExecArray | null = PX.exec(text);
  if (px != null) {
    return Math.max(0, Number(px[1]));
  }
  const percent: RegExpExecArray | null = PERCENT.exec(text);
  if (percent != null) {
    return Math.max(0, (Number(percent[1]) / 100) * Math.max(0, viewportHeight));
  }
  onUnreadable?.(text);
  return 0;
}
