/**
 * Scroll offsets across DOM moves.
 *
 * A browser keeps an element's scroll offset in its layout box. An element that is removed from the document and
 * inserted again (an `insertBefore` / `appendChild` of a connected node, the removal of an ancestor, a trip through a
 * `display: none` parent) comes back at 0, and no `scroll` event says so. A `display: none` toggle with no move keeps
 * it (measured in Chromium).
 *
 * Only scrollers that have fired a `scroll` event are known. A scroller scrolled by code in the same frame as the move
 * (its event not delivered yet), or hidden under a `display: none` ancestor of its own when the move happens, is not
 * kept.
 *
 * Two users:
 * - the fold flip draws a clone of the pane that folds out: `scrollOffsetsWithin` / `restoreScrollOffsetsWithin` copy
 *   the offsets onto the clone, by document-order index;
 * - the stable pane pool moves a pane's node between slots: `createPaneScrollMemory` reads the offsets of the pane's
 *   scrollers before a commit's DOM work and writes back, after it, the ones the browser reset.
 *
 * Writes go through `scrollTo({ behavior: "instant" })`, so a scroller styled `scroll-behavior: smooth` lands at once,
 * before paint, instead of animating from 0.
 */

/** A scroll offset in CSS px. */
export interface ScrollOffset {
  readonly top: number;
  readonly left: number;
}

/** Offsets closer than this are the same offset (fractional offsets on high-DPI screens). */
export const SCROLL_OFFSET_TOLERANCE_PX: number = 1;

const ZERO: ScrollOffset = { top: 0, left: 0 };

export function readScrollOffset(element: Element): ScrollOffset {
  return { top: element.scrollTop, left: element.scrollLeft };
}

/** Scrolls `element` to `offset` at once (never smoothly). */
export function writeScrollOffset(element: Element, offset: ScrollOffset): void {
  if (typeof element.scrollTo === "function") {
    element.scrollTo({ top: offset.top, left: offset.left, behavior: "instant" });
  } else {
    element.scrollTop = offset.top;
    element.scrollLeft = offset.left;
  }
}

function isZero(offset: ScrollOffset): boolean {
  return Math.abs(offset.top) < SCROLL_OFFSET_TOLERANCE_PX && Math.abs(offset.left) < SCROLL_OFFSET_TOLERANCE_PX;
}

function near(a: ScrollOffset, b: ScrollOffset): boolean {
  return (
    Math.abs(a.top - b.top) < SCROLL_OFFSET_TOLERANCE_PX && Math.abs(a.left - b.left) < SCROLL_OFFSET_TOLERANCE_PX
  );
}

/** The scrolled elements in `root` (itself included), by document-order index. */
export function scrollOffsetsWithin(root: Element): Array<readonly [number, number, number]> {
  const offsets: Array<readonly [number, number, number]> = [];
  const all: Element[] = [root, ...root.querySelectorAll("*")];
  all.forEach((element: Element, index: number): void => {
    const offset: ScrollOffset = readScrollOffset(element);
    if (offset.top !== 0 || offset.left !== 0) {
      offsets.push([index, offset.top, offset.left]);
    }
  });
  return offsets;
}

/** Writes offsets from `scrollOffsetsWithin` onto the same-index elements of `root` (a clone of the original). */
export function restoreScrollOffsetsWithin(
  root: Element,
  offsets: ReadonlyArray<readonly [number, number, number]>,
): void {
  if (offsets.length === 0) return;
  const all: Element[] = [root, ...root.querySelectorAll("*")];
  for (const [index, top, left] of offsets) {
    const element: Element | undefined = all[index];
    if (element != null) writeScrollOffset(element, { top, left });
  }
}

/** What `PaneScrollMemory.capture` read before a commit's DOM work. */
export type PaneScrollCapture = ReadonlyArray<readonly [Element, ScrollOffset]>;

/**
 * Keeps the scroll offsets of elements that move. Driven in three places:
 * - `noteScroll(target)` from a `scroll` listener: the element is a scroller to watch. No offset is stored.
 * - `capture()` before a commit's DOM work (React's `getSnapshotBeforeUpdate`): the live offset of every known
 *   scroller.
 * - `restore(capture, mayHaveMoved)` after it (after the moves): per scroller and axis, an offset that was ≥ 1 px
 *   before and reads < 1 px now was reset by the browser, and is written back. Nothing else is written, so a scroll
 *   the page made itself (to a non-zero offset), a smooth scroll in flight, or a browser that kept the offset, is left
 *   alone. `mayHaveMoved` is a cheap precondition (a commit that moved nothing writes nothing).
 *
 * A write the scroller can't take in full (its content is shorter now) stays pending: the full offset is written at
 * the next move, unless the scroller is scrolled to somewhere else first. So does the offset of a scroller that is
 * parked (`isParked`: it has no box, like a pane in the stable pool), written once it is shown again.
 */
export interface PaneScrollMemory {
  readonly noteScroll: (element: Element) => void;
  readonly capture: () => PaneScrollCapture;
  /** Returns how many scrollers were written. */
  readonly restore: (capture: PaneScrollCapture, mayHaveMoved: (element: Element) => boolean) => number;
  /** Known scrollers and pending offsets, for tests. */
  readonly size: () => { readonly scrollers: number; readonly pending: number };
}

interface Pending {
  /** The offset to come back to. */
  readonly target: ScrollOffset;
  /** What the element took when it was last written (or 0 while parked). */
  readonly written: ScrollOffset;
}

export function createPaneScrollMemory(options: { readonly isParked: (element: Element) => boolean }): PaneScrollMemory {
  const { isParked } = options;
  const scrollers: Set<Element> = new Set<Element>();
  const pending: Map<Element, Pending> = new Map<Element, Pending>();

  const forget = (element: Element): void => {
    scrollers.delete(element);
    pending.delete(element);
  };

  return {
    noteScroll(element: Element): void {
      if (!element.isConnected) return;
      scrollers.add(element);
      const waiting: Pending | undefined = pending.get(element);
      // The echo of a short write reads what was written; any other offset is a scroll of its own.
      if (waiting != null && !near(readScrollOffset(element), waiting.written)) pending.delete(element);
    },

    capture(): PaneScrollCapture {
      const captured: Array<readonly [Element, ScrollOffset]> = [];
      for (const element of scrollers) {
        if (!element.isConnected) {
          forget(element);
          continue;
        }
        const live: ScrollOffset = readScrollOffset(element);
        const waiting: Pending | undefined = pending.get(element);
        let offset: ScrollOffset = live;
        if (waiting != null) {
          if (isParked(element) || near(live, waiting.written)) {
            offset = waiting.target;
          } else {
            pending.delete(element);
          }
        }
        if (isZero(offset)) {
          scrollers.delete(element);
          continue;
        }
        captured.push([element, offset]);
      }
      return captured;
    },

    restore(capture: PaneScrollCapture, mayHaveMoved: (element: Element) => boolean): number {
      let written: number = 0;
      for (const [element, before] of capture) {
        if (!element.isConnected) {
          forget(element);
          continue;
        }
        if (isParked(element)) {
          // No box to scroll: keep the offset for when it is shown.
          pending.set(element, { target: before, written: ZERO });
          continue;
        }
        if (!mayHaveMoved(element)) continue;
        const live: ScrollOffset = readScrollOffset(element);
        const topReset: boolean = before.top >= SCROLL_OFFSET_TOLERANCE_PX && Math.abs(live.top) < SCROLL_OFFSET_TOLERANCE_PX;
        const leftReset: boolean =
          before.left >= SCROLL_OFFSET_TOLERANCE_PX && Math.abs(live.left) < SCROLL_OFFSET_TOLERANCE_PX;
        if (!topReset && !leftReset) {
          const waiting: Pending | undefined = pending.get(element);
          if (waiting != null && near(live, waiting.target)) pending.delete(element);
          continue;
        }
        const target: ScrollOffset = { top: topReset ? before.top : live.top, left: leftReset ? before.left : live.left };
        writeScrollOffset(element, target);
        written += 1;
        const landed: ScrollOffset = readScrollOffset(element);
        if (near(landed, target)) {
          pending.delete(element);
        } else {
          pending.set(element, { target, written: landed });
        }
      }
      return written;
    },

    size(): { readonly scrollers: number; readonly pending: number } {
      return { scrollers: scrollers.size, pending: pending.size };
    },
  };
}
