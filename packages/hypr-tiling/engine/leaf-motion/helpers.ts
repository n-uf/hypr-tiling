import type { DrawFrame, Drawable, Rect, Settle } from "@n-uf/motion";

/** Every host has it; the engine compiles without the library that declares it. */
declare const queueMicrotask: (run: () => void) => void;

/** What the layout motion doesn't keep of a leaf: where it is headed or held, and where it is laid out. */
export interface LeafState {
  /** Where the leaf is headed (or held). */
  goal: Rect;
  /** Where the element is laid out (the frame's `target`); usually `goal`. */
  layout: Rect;
  /** It was opened and its pop-in hasn't finished. */
  opening: boolean;
  /** The look it lands from, settling to full and solid, or `null`. */
  look: { readonly scale: Settle<number>; readonly opacity: Settle<number> } | null;
}

/** A look's scale and opacity have arrived within this much of full and solid. */
export const LOOK_REST_DELTA: number = 0.0005;

export function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

export function copyRect(rect: Rect): Rect {
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}

/** The leaves draw through `onWrite`, in one batch per write: an item's own drawable has nothing to do. */
export const WRITTEN_IN_BATCHES: Drawable = { layOut: (): void => {}, draw: (_frame: DrawFrame): void => {} };

/**
 * Run a host callback (`onWrite`, `onActiveChange`) so that a throw never reaches the frame loop: the loop stops a
 * repeating task that throws, which would freeze every leaf. The error is rethrown on its own, outside the frame.
 */
export function hostCallback(fn: () => void): void {
  try {
    fn();
  } catch (error: unknown) {
    queueMicrotask((): never => {
      throw error;
    });
  }
}

/**
 * The tempo for a reflow duration in ms: the ω whose settle is 90 % of the way
 * in 40 % of `durationMs` (`ln(10) / (0.4 · duration)`), so the move reads as
 * done by the end of the duration. For hosts that think in durations.
 */
export function settleOmegaForDurationMs(durationMs: number): number {
  return Math.log(10) / (0.4 * Math.max(1, durationMs) / 1000);
}
