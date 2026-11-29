import * as React from "react";
import { flushSync } from "react-dom";
import { captureViewClone, TILING_WORKSPACE_SWIPE_DEFAULTS } from "@n-uf/hypr-tiling";

// Read's workspace swipe: the same gesture as Tiles' (whose driver lives inside
// `TilingRenderer`, which Read doesn't mount), on the same numbers
// (`TILING_WORKSPACE_SWIPE_DEFAULTS`). A sideways swipe over the page follows
// the finger; released past `commitFraction` of the width, or flicked faster
// than `commitVelocityPxMs`, it slides the page out and the next (or previous)
// workspace's page in beside it, edge to edge, as the workspace transition's
// "slide" does. Otherwise the page slides back. Past the first or last
// workspace the page only gives a little (a rubber band). Vertical swipes
// scroll the page as before; a second finger ends the swipe.

export type ReadSwipeDirection = "next" | "prev";

/** The full slide (ms), as the workspace transition's default; a swipe that moved part of the way takes its share. */
const SLIDE_MS: number = 200;
const MIN_SLIDE_MS: number = 120;
const RETURN_MS: number = 180;
const EASING: string = "cubic-bezier(0.2, 0.8, 0.2, 1)";
/** How much of the finger's travel the page follows when there is no workspace that way. */
const RUBBER_BAND: number = 0.25;

interface TrackedSwipe {
  readonly id: number;
  readonly originX: number;
  readonly originY: number;
  axis: "x" | "y" | null;
  dx: number;
  lastX: number;
  lastTs: number;
  velocityPxMs: number;
}

function reducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function touchOf(event: TouchEvent, id: number): Touch | null {
  for (let index = 0; index < event.changedTouches.length; index += 1) {
    const touch: Touch | undefined = event.changedTouches[index];
    if (touch?.identifier === id) return touch;
  }
  return null;
}

export function useReadWorkspaceSwipe(params: {
  /** The page that follows the finger (Read's stack) */
  readonly elementRef: React.RefObject<HTMLElement | null>;
  readonly enabled: boolean;
  readonly hasPrev: boolean;
  readonly hasNext: boolean;
  /** Switch workspace; it must re-render the page (flushed, so the incoming page can slide in). */
  readonly onSwipe: (direction: ReadSwipeDirection) => void;
}): void {
  const latest = React.useRef(params);
  latest.current = params;

  React.useEffect((): (() => void) | void => {
    const element: HTMLElement | null = params.elementRef.current;
    if (!params.enabled || element == null) return;
    const config = TILING_WORKSPACE_SWIPE_DEFAULTS;
    let swipe: TrackedSwipe | null = null;

    const follow = (dx: number): void => {
      element.style.transform = dx === 0 ? "" : `translateX(${dx}px)`;
    };

    const slideBack = (fromDx: number): void => {
      follow(0);
      if (fromDx !== 0 && !reducedMotion()) {
        element.animate([{ transform: `translateX(${fromDx}px)` }, { transform: "none" }], {
          duration: RETURN_MS,
          easing: EASING,
        });
      }
    };

    const commit = (direction: ReadSwipeDirection, fromDx: number): void => {
      const width: number = element.getBoundingClientRect().width || window.innerWidth;
      const sign: number = direction === "next" ? -1 : 1;
      const travelled: number = Math.min(1, Math.abs(fromDx) / Math.max(1, width));
      const duration: number = Math.max(MIN_SLIDE_MS, SLIDE_MS * (1 - travelled));
      const animate: boolean = !reducedMotion() && typeof element.animate === "function";
      // The outgoing page, frozen where it stands on screen; it slides out over
      // the incoming one, which starts at its own top.
      let clone: HTMLElement | null = null;
      if (animate) {
        const box: DOMRect = element.getBoundingClientRect();
        clone = captureViewClone(element).node;
        Object.assign(clone.style, {
          position: "fixed",
          left: `${box.left - fromDx}px`,
          top: `${box.top}px`,
          width: `${box.width}px`,
          height: `${Math.min(box.height, window.innerHeight - box.top)}px`,
          overflow: "hidden",
          margin: "0",
          pointerEvents: "none",
          zIndex: "20",
          transform: `translateX(${fromDx}px)`,
        });
        document.body.appendChild(clone);
      }
      follow(0);
      flushSync((): void => {
        latest.current.onSwipe(direction);
      });
      if (clone == null) return;
      const outgoing: Animation = clone.animate(
        [{ transform: `translateX(${fromDx}px)` }, { transform: `translateX(${sign * width}px)` }],
        { duration, easing: EASING, fill: "forwards" },
      );
      element.animate(
        [{ transform: `translateX(${fromDx - sign * width}px)` }, { transform: "none" }],
        { duration, easing: EASING },
      );
      const done = (): void => clone?.remove();
      outgoing.onfinish = done;
      outgoing.oncancel = done;
    };

    const onStart = (event: TouchEvent): void => {
      if (event.touches.length > 1) {
        if (swipe?.axis === "x") slideBack(swipe.dx);
        swipe = null;
        return;
      }
      const touch: Touch | undefined = event.changedTouches[0];
      if (touch == null) return;
      swipe = {
        id: touch.identifier,
        originX: touch.clientX,
        originY: touch.clientY,
        axis: null,
        dx: 0,
        lastX: touch.clientX,
        lastTs: event.timeStamp,
        velocityPxMs: 0,
      };
    };

    const onMove = (event: TouchEvent): void => {
      const tracked: TrackedSwipe | null = swipe;
      if (tracked == null) return;
      const touch: Touch | null = touchOf(event, tracked.id);
      if (touch == null) return;
      const rawDx: number = touch.clientX - tracked.originX;
      const rawDy: number = touch.clientY - tracked.originY;
      if (tracked.axis == null) {
        if (Math.abs(rawDy) >= config.thresholdPx && Math.abs(rawDy) > Math.abs(rawDx)) {
          tracked.axis = "y";
        } else if (Math.abs(rawDx) >= config.thresholdPx && Math.abs(rawDx) > Math.abs(rawDy)) {
          tracked.axis = "x";
        } else {
          return;
        }
      }
      if (tracked.axis !== "x") return;
      // The page is ours now: no vertical scroll mid-swipe.
      if (event.cancelable) event.preventDefault();
      const elapsed: number = Math.max(1, event.timeStamp - tracked.lastTs);
      tracked.velocityPxMs = (touch.clientX - tracked.lastX) / elapsed;
      tracked.lastX = touch.clientX;
      tracked.lastTs = event.timeStamp;
      const { hasPrev, hasNext } = latest.current;
      const towardNext: boolean = rawDx < 0;
      const open: boolean = towardNext ? hasNext : hasPrev;
      tracked.dx = open ? rawDx : rawDx * RUBBER_BAND;
      follow(tracked.dx);
    };

    const onEnd = (event: TouchEvent): void => {
      const tracked: TrackedSwipe | null = swipe;
      if (tracked == null || touchOf(event, tracked.id) == null) return;
      swipe = null;
      if (tracked.axis !== "x") return;
      const { hasPrev, hasNext } = latest.current;
      const direction: ReadSwipeDirection = tracked.dx < 0 ? "next" : "prev";
      const open: boolean = direction === "next" ? hasNext : hasPrev;
      const width: number = element.getBoundingClientRect().width || window.innerWidth;
      const progress: number = Math.abs(tracked.dx) / Math.max(1, width);
      const towardTarget: number = direction === "next" ? -tracked.velocityPxMs : tracked.velocityPxMs;
      const commits: boolean =
        open && event.type === "touchend" &&
        (progress >= config.commitFraction || towardTarget >= config.commitVelocityPxMs);
      if (commits) {
        commit(direction, tracked.dx);
      } else {
        slideBack(tracked.dx);
      }
    };

    element.addEventListener("touchstart", onStart, { passive: true });
    // Not passive: once the swipe is sideways it cancels the page's scroll.
    element.addEventListener("touchmove", onMove, { passive: false });
    element.addEventListener("touchend", onEnd, { passive: true });
    element.addEventListener("touchcancel", onEnd, { passive: true });
    return (): void => {
      element.removeEventListener("touchstart", onStart);
      element.removeEventListener("touchmove", onMove);
      element.removeEventListener("touchend", onEnd);
      element.removeEventListener("touchcancel", onEnd);
      follow(0);
    };
  }, [params.elementRef, params.enabled]);
}
