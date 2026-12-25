/** The pane motion's speed, the frame loop a mounted renderer runs on, and the reduced-motion read. */
import * as React from "react";
import { SETTLE_TEMPO } from "@n-uf/motion";
import { createBrowserClock } from "@n-uf/motion/browser";
import { createTilingFrameLoop, type TilingFrameLoop } from "../../engine/frame-loop";

/** Default drag animation speed percent (`100` = the baseline duration). */
export const DEFAULT_DRAG_ANIMATION_SPEED_PERCENT: number = 100;

/** Slowest (floor) drag animation speed percent the slider + clamp allow. */
export const DRAG_ANIMATION_SPEED_MIN_PERCENT: number = 10;
/** Fastest (ceiling) drag animation speed percent the slider + clamp allow. */
export const DRAG_ANIMATION_SPEED_MAX_PERCENT: number = 400;

/** The key of a drag's pointer samples on the frame loop: a burst of moves is read once per frame, the latest one. */
export const DRAG_SAMPLE_KEY: string = "drag-sample";

/**
 * The one frame loop a mounted renderer runs every frame, timer and clock read of its own on, over the browser's
 * clock. The outermost renderer owns it: the set-mode wrapper hands its loop to the inner renderer (`shared`, the same
 * one for the inner renderer's life), and a single layout makes its own. Made per mount, so it takes the page's
 * animation frames, not a server's.
 *
 * The owner's unmount cancels whatever is still queued. It does not call `dispose()`: StrictMode and a renderer
 * hidden and shown again run the effects a second time on the same loop, and a disposed one would run nothing.
 */
export function useRendererFrameLoop(shared?: TilingFrameLoop): TilingFrameLoop {
  const [frameLoop] = React.useState<TilingFrameLoop>(
    (): TilingFrameLoop => shared ?? createTilingFrameLoop(createBrowserClock()),
  );
  const isOwner: boolean = shared == null;
  React.useEffect((): (() => void) | undefined => {
    if (!isOwner) {
      return undefined;
    }
    return (): void => frameLoop.cancelAll();
  }, [frameLoop, isOwner]);
  return frameLoop;
}

/**
 * The leaf-motion tempo (ω, 1/s) for a `survivorReflowSpeedPercent`: `100` is
 * `SETTLE_TEMPO.default` (25: 90 % of a move in 92 ms), lower is slower, higher
 * is faster, in proportion. Clamped like every drag animation speed percent to
 * `[DRAG_ANIMATION_SPEED_MIN_PERCENT, DRAG_ANIMATION_SPEED_MAX_PERCENT]`.
 */
export function resolveLeafMotionOmega(speedPercent: number): number {
  const clampedPercent: number = Math.min(
    Math.max(speedPercent, DRAG_ANIMATION_SPEED_MIN_PERCENT),
    DRAG_ANIMATION_SPEED_MAX_PERCENT,
  );
  return (SETTLE_TEMPO.default * clampedPercent) / 100;
}

/**
 * Tracks `(prefers-reduced-motion: reduce)`. The custom drag cursor reads this
 * to drop its scale/opacity pickup transition (keeping the static semantic
 * indicator) per the reduced-motion accessibility contract. SSR-safe: starts
 * `false` and reconciles on mount via `matchMedia`.
 */
export function usePrefersReducedMotion(): boolean {
  const [prefersReducedMotion, setPrefersReducedMotion] =
    React.useState<boolean>(false);
  React.useEffect((): (() => void) | void => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const query: MediaQueryList = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    );
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the media query after mount so the server render and hydration agree
    setPrefersReducedMotion(query.matches);
    const handleChange = (event: MediaQueryListEvent): void => {
      setPrefersReducedMotion(event.matches);
    };
    query.addEventListener("change", handleChange);
    return (): void => {
      query.removeEventListener("change", handleChange);
    };
  }, []);
  return prefersReducedMotion;
}
