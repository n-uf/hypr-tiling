/** One open side's swipe: a paged swipe whose one page is the side its rail lies on, and the strip it draws. */
import { pagedSwipeOn, type PagedSwipeOn, type SwipeElement } from "@n-uf/motion/browser";
import type { ClockPort } from "@n-uf/motion/clock";
import type { PagedSwipeState, SwipeInput } from "@n-uf/motion/gestures";
import { FOLD_SPLIT_ATTRIBUTE, foldSwipeFollowPx } from "../../engine/fold-swipe";
import { pagedSwipeConfigOf, type TilingSwipeConfig } from "../../engine/swipe-config";
import { FOLD_INCOMING_ATTRIBUTE, readFoldIncoming, type FoldIncomingBox } from "../fold-lookup";
import { createFoldStrip, type FoldStrip, type FoldStripEnd } from "../fold-strip";

/** A fold's folded side (hidden; its subtree is drawn as it will be open). */
export const FOLDED_SIDE_SELECTOR: string = '[data-hpt-fold-side="folded"]';

/** How long a swipe that doesn't turn the fold takes to slide back (ms), where no strip draws it. */
const FOLD_SWIPE_RETURN_MS: number = 180;

/** The finger's speed at the lift is measured over this much of its last tracked path (ms). */
const RELEASE_SPEED_WINDOW_MS: number = 50;

/**
 * A commit's last resort: a host that controls focus may not take the focus `onFlip` asked for. If the turn hasn't
 * been handed to the flip this long after the lift, the strip settles back.
 */
const COMMIT_HANDOVER_TIMEOUT_MS: number = 500;

export interface FoldPager {
  readonly on: PagedSwipeOn;
  readonly token: string;
  /** The strip of the swipe in progress, from its first tracked frame to its end. */
  readonly strip: () => FoldStrip | null;
  readonly dispose: () => void;
}

/** What a pager is made with: the hook's values as of the render that made it. */
export interface FoldPagerInputs {
  readonly scheduler: ClockPort;
  readonly config: TilingSwipeConfig;
  readonly wheel: boolean;
  /** When the last wheel sample over the layout came (the scheduler's clock), `null` before any. */
  readonly lastWheelAt: number | null;
  readonly readReducedMotion: () => boolean;
  /** Turn the fold: returns whether it turns. */
  readonly flip: (splitId: string, input: SwipeInput) => boolean;
}

/** One tracked frame: the swipe's clock time and the offset drawn. */
interface TrackedFrame {
  readonly t: number;
  readonly d: number;
}

/**
 * The finger's speed at the lift (px/s along x, signed like the offset) from the last tracked frames: over the last
 * {@link RELEASE_SPEED_WINDOW_MS}, and 0 when the finger rested `flickRestMs` before it lifted. The paged swipe's
 * settling state carries no release speed yet; until it does, the pager measures it here.
 */
export function releaseSpeedPxPerS(frames: ReadonlyArray<TrackedFrame>, liftedAt: number, flickRestMs: number): number {
  const last: TrackedFrame | undefined = frames[frames.length - 1];
  if (last == null || liftedAt - last.t > flickRestMs) return 0;
  const recent: TrackedFrame[] = frames.filter((frame: TrackedFrame): boolean => last.t - frame.t <= RELEASE_SPEED_WINDOW_MS);
  const first: TrackedFrame | undefined = recent[0];
  if (first == null || last.t <= first.t) return 0;
  return ((last.d - first.d) / (last.t - first.t)) * 1000;
}

/** Tells a pager that the wheel run going on now (its last sample less than `idleMs` ago) belongs to something else. */
export function claimRunningWheel(on: PagedSwipeOn, lastAt: number | null, idleMs: number, now: number): void {
  if (lastAt == null || now - lastAt >= idleMs) return;
  // A sample with nothing in it, over content that takes it: the machine marks the run claimed until the wheel rests.
  on.swipe.send({
    type: "wheel",
    dx: 0,
    dy: 0,
    t: lastAt,
    modifiers: { ctrl: false, meta: false, alt: false, shift: false },
    canScrollFurther: true,
  });
}

/** The folded side beside an open side, in the same section. */
export function foldedSideOf(openSide: HTMLElement): HTMLElement | null {
  const section: HTMLElement | null = openSide.parentElement;
  return section?.querySelector<HTMLElement>(`:scope > ${FOLDED_SIDE_SELECTOR}`) ?? null;
}

/** The pager of one open side; `token` is the way it turns (`x+`: a finger moving left, towards `next`). */
export function createFoldPager(inputs: FoldPagerInputs, element: HTMLElement, token: "x+" | "x-"): FoldPager {
  const { scheduler, config, wheel, readReducedMotion, flip } = inputs;
  const direction: 1 | -1 = token === "x+" ? 1 : -1;
  const on: PagedSwipeOn = pagedSwipeOn(element as unknown as SwipeElement, {
    clock: scheduler,
    // `wrap` is the workspaces': a fold has one page, so nothing lies the other way round.
    config: { ...pagedSwipeConfigOf(config, { band: false }), wrap: false },
    touch: true,
    wheel,
    edgeZone: config.edgeZonePx,
  });
  claimRunningWheel(on, inputs.lastWheelAt, config.wheelIdleMs, scheduler.now());
  // The one page: the rail's side (`x+`: a finger moving left, towards `next`).
  on.swipe.send({ type: "context", hasPrev: direction === -1, hasNext: direction === 1, size: element.clientWidth });
  let strip: FoldStrip | null = null;
  let frames: TrackedFrame[] = [];
  let disposed: boolean = false;
  let handoverTimer: number | null = null;

  const clearHandoverTimer = (): void => {
    if (handoverTimer != null) scheduler.clearTimer(handoverTimer);
    handoverTimer = null;
  };

  // The strip ended: the machine is told, whatever phase it is in, so it never stays settling.
  const stripEnded = (how: FoldStripEnd): void => {
    strip = null;
    frames = [];
    clearHandoverTimer();
    if (disposed) return;
    if (how === "abort") on.swipe.send({ type: "cancel" });
    if (on.swipe.state.phase === "settling") on.swipe.send({ type: "settled" });
  };

  // The first tracked frame: the folded side, drawn as it will be open, comes in beside the open side.
  const startStrip = (d: number): FoldStrip | null => {
    const section: HTMLElement | null = element.parentElement;
    const incoming: HTMLElement | null = foldedSideOf(element);
    const box: FoldIncomingBox | null = readFoldIncoming(incoming?.getAttribute(FOLD_INCOMING_ATTRIBUTE) ?? null);
    const splitId: string | null = element.getAttribute(FOLD_SPLIT_ATTRIBUTE);
    if (section == null || incoming == null || box == null || splitId == null) return null;
    // `x+`: the rail is on the right, the second side opens and comes in from the right.
    const sign: 1 | -1 = direction === 1 ? 1 : -1;
    return createFoldStrip(
      {
        splitId,
        section,
        outgoing: element,
        incoming,
        box,
        sign,
        opens: sign === 1 ? "second" : "first",
        reducedMotion: readReducedMotion,
        onEnd: stripEnded,
      },
      d,
    );
  };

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
      // The offset at which the turn ends: the incoming pane at its place.
      const endPx: number =
        strip != null
          ? Math.abs(strip.endPx)
          : (readFoldIncoming(foldedSideOf(element)?.getAttribute(FOLD_INCOMING_ATTRIBUTE) ?? null)?.width ?? element.clientWidth);
      const d: number = foldSwipeFollowPx(next.travel, direction, endPx);
      if (previous.phase !== "tracking" && strip == null) {
        strip = startStrip(d);
      }
      if (strip != null) {
        // Back at the start (d = 0) the earlier frames are history: the mouse adapter's synthetic out-and-back of 24 px
        // would otherwise stay for the speed window and make a release just after it look like a backwards flick.
        if (d === 0) frames = [];
        frames.push({ t: next.last, d });
        if (frames.length > 1 && next.last - (frames[1]?.t ?? next.last) > RELEASE_SPEED_WINDOW_MS) frames.shift();
        strip.track(d);
      } else {
        element.style.transform = d === 0 ? "" : `translateX(${d}px)`;
      }
      return;
    }
    if (next.phase !== "settling" || previous.phase === "settling") {
      return;
    }
    const splitId: string | null = element.getAttribute(FOLD_SPLIT_ATTRIBUTE);
    if (strip != null) {
      const speed: number = releaseSpeedPxPerS(frames, next.ended, config.flickRestMs);
      const active: FoldStrip = strip;
      if (next.outcome === "commit" && splitId != null) {
        active.release("commit", speed);
        // Whether the fold turns is known now: a commit that turns nothing settles back at once.
        if (!flip(splitId, next.input)) {
          active.revert();
        } else if (active.phase === "committing") {
          handoverTimer = scheduler.setTimer((): void => {
            handoverTimer = null;
            active.revert();
          }, COMMIT_HANDOVER_TIMEOUT_MS);
        }
      } else {
        active.release("cancel", speed);
      }
      return;
    }
    // No pane drawn coming in: the renderer marks every fold that can turn, so this one turns nothing and the open
    // side, which followed alone, slides back.
    const followed: string = element.style.transform;
    if (next.outcome === "commit" && splitId != null && flip(splitId, next.input)) {
      element.style.transform = "";
    } else {
      slideBack(followed);
    }
    on.swipe.send({ type: "settled" });
  });
  return {
    on,
    token,
    strip: (): FoldStrip | null => strip,
    dispose: (): void => {
      disposed = true;
      clearHandoverTimer();
      strip?.abort();
      unsubscribe();
      on.dispose();
    },
  };
}
