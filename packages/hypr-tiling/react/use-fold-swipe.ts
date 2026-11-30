import * as React from "react";
import { pagedSwipeOn, prefersReducedMotion, type PagedSwipeOn, type SwipeElement } from "@n-uf/motion/browser";
import type { PagedSwipeState } from "@n-uf/motion/gestures";
import type { ElementRef } from "../engine/element-ref";
import { FOLD_FLIP_ATTRIBUTE, FOLD_SPLIT_ATTRIBUTE, foldSwipeFollowPx } from "../engine/fold-swipe";
import type { SchedulerPort } from "../engine/scheduler-port";
import { pagedSwipeConfigOf, type TilingSwipeConfig } from "../engine/swipe-config";
import { useConfigByValue } from "./use-workspace-swipe";
import { createWindowSchedulerPort } from "./window-scheduler-port";

/** A fold's folded side (hidden; its subtree is drawn as it will be open). */
const FOLDED_SIDE_SELECTOR: string = '[data-hpt-fold-side="folded"]';

/** How long a swipe that doesn't turn the fold takes to slide back (ms). */
const FOLD_SWIPE_RETURN_MS: number = 180;

interface FoldPager {
  readonly on: PagedSwipeOn;
  readonly token: string;
  readonly dispose: () => void;
}

/**
 * Swipe to open a folded pane (touch): every sideways fold's open side (marked by the renderer, see
 * `FOLD_FLIP_ATTRIBUTE`) runs a paged swipe whose one page is the side its rail lies on. A swipe towards the rail
 * follows the finger; one that commits calls `onFlip` with the fold's split id, which opens the folded pane. The
 * swipe's rules are the paged swipe's: the nearest thing that way takes the gesture, so content that can still scroll
 * that way goes first, the fold next (it is inside the workspace swipe's element), and any other way goes on to the
 * workspace swipe. Nothing arms while `blocked` (a pane lifted by a drag).
 */
export function useFoldSwipe(params: {
  rootRef: ElementRef<HTMLElement | null>;
  enabled: boolean;
  blocked: boolean;
  config: TilingSwipeConfig;
  onFlip: (splitId: string) => void;
  scheduler?: SchedulerPort;
}): void {
  const { rootRef, enabled, blocked } = params;
  const config: TilingSwipeConfig = useConfigByValue(params.config);
  const latest = React.useRef(params);
  latest.current = params;
  const pagers = React.useRef<Map<HTMLElement, FoldPager>>(new Map());
  const scheduler: SchedulerPort = React.useMemo(
    (): SchedulerPort => params.scheduler ?? createWindowSchedulerPort(),
    [params.scheduler],
  );
  const readReducedMotion: () => boolean = React.useMemo(() => prefersReducedMotion(), []);

  const disposeAll = React.useCallback((): void => {
    for (const pager of pagers.current.values()) {
      pager.dispose();
    }
    pagers.current.clear();
  }, []);

  // The numbers or the clock changed: every pager is rebuilt on the next pass.
  React.useEffect((): void => disposeAll(), [config, scheduler, disposeAll]);
  React.useEffect((): (() => void) => disposeAll, [disposeAll]);

  // After every render: one pager per open side the renderer marked, kept as long as its element is. A folded side's
  // subtree is drawn as it will be open, its own folds marked too: none of those swipe until it opens.
  React.useEffect((): void => {
    const root: HTMLElement | null = rootRef.current;
    const marked: HTMLElement[] =
      enabled && root != null
        ? [...root.querySelectorAll<HTMLElement>(`[${FOLD_FLIP_ATTRIBUTE}][${FOLD_SPLIT_ATTRIBUTE}]`)].filter(
            (element: HTMLElement): boolean => element.parentElement?.closest(FOLDED_SIDE_SELECTOR) == null,
          )
        : [];
    const live: Set<HTMLElement> = new Set(marked);
    for (const [element, pager] of pagers.current) {
      if (!live.has(element) || element.getAttribute(FOLD_FLIP_ATTRIBUTE) !== pager.token) {
        pager.dispose();
        pagers.current.delete(element);
      }
    }
    for (const element of marked) {
      const token: string | null = element.getAttribute(FOLD_FLIP_ATTRIBUTE);
      if (pagers.current.has(element) || (token !== "x+" && token !== "x-")) {
        continue;
      }
      // eslint-disable-next-line react-hooks/immutability -- a function declaration, hoisted; the effect runs after it exists
      pagers.current.set(element, createFoldPager(element, token));
    }
    for (const pager of pagers.current.values()) {
      pager.on.swipe.send({ type: "block", on: blocked });
    }
  });

  function createFoldPager(element: HTMLElement, token: "x+" | "x-"): FoldPager {
    const direction: 1 | -1 = token === "x+" ? 1 : -1;
    const on: PagedSwipeOn = pagedSwipeOn(element as unknown as SwipeElement, {
      clock: scheduler,
      config: pagedSwipeConfigOf(config, { band: false }),
      touch: true,
      wheel: false,
      edgeZone: config.edgeZonePx,
    });
    // The one page: the rail's side (`x+`: a finger moving left, towards `next`).
    on.swipe.send({ type: "context", hasPrev: direction === -1, hasNext: direction === 1, size: element.clientWidth });
    const slideBack = (from: string): void => {
      element.style.transform = "";
      if (from !== "" && !readReducedMotion() && typeof element.animate === "function") {
        element.animate([{ transform: from }, { transform: "none" }], {
          duration: FOLD_SWIPE_RETURN_MS,
          easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
        });
      }
    };
    const unsubscribe: () => void = on.swipe.subscribe((next: PagedSwipeState, previous: PagedSwipeState): void => {
      if (next.phase === "tracking") {
        const followPx: number = foldSwipeFollowPx(next.travel, element.clientWidth, direction, config.commitFraction);
        element.style.transform = followPx === 0 ? "" : `translateX(${followPx}px)`;
        return;
      }
      if (next.phase !== "settling" || previous.phase === "settling") {
        return;
      }
      const followed: string = element.style.transform;
      const splitId: string | null = element.getAttribute(FOLD_SPLIT_ATTRIBUTE);
      if (next.outcome === "commit" && splitId != null) {
        // The follow stays on: the flip's slide captures the pane where the finger left it and clears it. Should the
        // fold not turn, slide it back once the update had its chance.
        latest.current.onFlip(splitId);
        requestAnimationFrame((): void => {
          requestAnimationFrame((): void => {
            if (element.style.transform === followed) {
              slideBack(followed);
            }
          });
        });
      } else {
        slideBack(followed);
      }
      on.swipe.send({ type: "settled" });
    });
    return {
      on,
      token,
      dispose: (): void => {
        unsubscribe();
        on.dispose();
      },
    };
  }
}
