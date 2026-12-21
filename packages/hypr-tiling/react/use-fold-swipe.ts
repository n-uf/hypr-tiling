import * as React from "react";
import { pagedSwipeOn, prefersReducedMotion, SWIPE_PAGES_ATTRIBUTE, type PagedSwipeOn, type SwipeElement } from "@n-uf/motion/browser";
import type { PagedSwipeState, SwipeInput } from "@n-uf/motion/gestures";
import type { ElementRef } from "../engine/element-ref";
import { FOLD_FLIP_ATTRIBUTE, FOLD_SPLIT_ATTRIBUTE, foldSwipeFollowPx } from "../engine/fold-swipe";
import type { SchedulerPort } from "../engine/scheduler-port";
import { pagedSwipeConfigOf, type TilingSwipeConfig } from "../engine/swipe-config";
import { FOLD_INCOMING_ATTRIBUTE, readFoldIncoming, type FoldIncomingBox } from "./fold-lookup";
import { isFoldTurnRunningOver, isFoldTurnRunningWithin, onFoldTurnsChange } from "./fold-section-hold";
import { createFoldStrip, type FoldStrip, type FoldStripEnd } from "./fold-strip";
import { createSwipeClock } from "./swipe-clock";
import { useLatestRef } from "./use-latest-ref";
import { useConfigByValue } from "./use-workspace-swipe";

/** A fold's folded side (hidden; its subtree is drawn as it will be open). */
const FOLDED_SIDE_SELECTOR: string = '[data-hpt-fold-side="folded"]';

/** A trackpad's sideways run either way, as a paged swipe says it pages one (`SWIPE_PAGES_ATTRIBUTE`). */
const WHEEL_PAGES: string = "wx+ wx-";
/** A finger's sideways swipe either way, said the same way. */
const TOUCH_PAGES: string = "x+ x-";

/** How long a swipe that doesn't turn the fold takes to slide back (ms), where no strip draws it. */
const FOLD_SWIPE_RETURN_MS: number = 180;

/** The finger's speed at the lift is measured over this much of its last tracked path (ms). */
const RELEASE_SPEED_WINDOW_MS: number = 50;

/**
 * A commit's last resort: a host that controls focus may not take the focus `onFlip` asked for. If the turn hasn't
 * been handed to the flip this long after the lift, the strip settles back.
 */
const COMMIT_HANDOVER_TIMEOUT_MS: number = 500;

interface FoldPager {
  readonly on: PagedSwipeOn;
  readonly token: string;
  /** The strip of the swipe in progress, from its first tracked frame to its end. */
  readonly strip: () => FoldStrip | null;
  readonly dispose: () => void;
}

/** One tracked frame: the swipe's clock time and the offset drawn. */
interface TrackedFrame {
  readonly t: number;
  readonly d: number;
}

/**
 * The finger's speed at the lift (px/s along x, signed like the offset) from the last tracked frames: over the last
 * {@link RELEASE_SPEED_WINDOW_MS}, and 0 when the finger rested `flickRestMs` before it lifted. The paged swipe's
 * settling state carries no release speed yet; until it does, the hook measures it here.
 */
export function releaseSpeedPxPerS(frames: ReadonlyArray<TrackedFrame>, liftedAt: number, flickRestMs: number): number {
  const last: TrackedFrame | undefined = frames[frames.length - 1];
  if (last == null || liftedAt - last.t > flickRestMs) return 0;
  const recent: TrackedFrame[] = frames.filter((frame: TrackedFrame): boolean => last.t - frame.t <= RELEASE_SPEED_WINDOW_MS);
  const first: TrackedFrame | undefined = recent[0];
  if (first == null || last.t <= first.t) return 0;
  return ((last.d - first.d) / (last.t - first.t)) * 1000;
}

/**
 * Swipe to open a folded pane: every sideways fold's open side (marked by the renderer, see
 * `FOLD_FLIP_ATTRIBUTE`) runs a paged swipe whose one page is the side its rail lies on. The swipe's rules are the
 * paged swipe's: the nearest thing that way takes the gesture, so content that can still scroll that way goes first,
 * the fold next (it is inside the workspace swipe's element), and any other way goes on to the workspace swipe.
 *
 * From its first tracked frame a swipe towards the rail pulls the folded pane in beside the open side, as one strip
 * (`fold-strip.ts`): the folded side is drawn as it will be open (the renderer marks where it stands, see
 * `FOLD_INCOMING_ATTRIBUTE`). On the lift the strip settles from where the finger left it, at the finger's speed: to
 * the end on a commit, which calls `onFlip` (it says whether the fold turns; one that doesn't settles back at once),
 * or back to 0. The machine is told `settled` only when the strip has ended, and nothing arms while a fold turns in
 * the section (`isFoldTurnRunningOver`), nor while `blocked` (a pane lifted by a drag).
 *
 * With `wheel` a trackpad's sideways run swipes the same way. Two things keep a swipe's momentum from doing a second
 * one: while any fold turns the layout takes the trackpad and does nothing with it, and for `lockoutMs` after a
 * trackpad turned a fold or changed workspace (`workspaceWheeledAt`) it takes the trackpad and a finger. Momentum still
 * running then stays taken until the trackpad rests `wheelIdleMs`; what comes after that is a new swipe. A turn hands
 * the open side to another element, whose new pager never saw the run, so every pager that starts (or stops being
 * blocked) mid-run is told the run is taken.
 */
export function useFoldSwipe(params: {
  rootRef: ElementRef<HTMLElement | null>;
  enabled: boolean;
  /** A trackpad's sideways run swipes too (default: a finger only). */
  wheel?: boolean;
  /** When a trackpad's swipe last changed workspace (the window's clock), `null` before any: read after each render. */
  workspaceWheeledAt?: { readonly current: number | null };
  blocked: boolean;
  config: TilingSwipeConfig;
  /** Turn the fold: returns whether it turns (false when nothing would open). */
  onFlip: (splitId: string) => boolean;
  scheduler?: SchedulerPort;
}): void {
  const { rootRef, enabled, wheel = false } = params;
  const config: TilingSwipeConfig = useConfigByValue(params.config);
  /** When the last wheel sample over the layout came (the scheduler's clock), `null` before any. */
  const lastWheelAt = React.useRef<number | null>(null);
  /** Runs from a trackpad swipe's commit for `lockoutMs`, as the workspace swipe's lockout does. */
  const lockoutTimer = React.useRef<number | null>(null);
  /** The trackpad's workspace change whose lockout has started, so each starts one. */
  const lockedOutFor = React.useRef<number | null>(null);
  const latest = useLatestRef(params);
  const pagers = React.useRef<Map<HTMLElement, FoldPager>>(new Map());
  const scheduler: SchedulerPort = React.useMemo(
    (): SchedulerPort => params.scheduler ?? createSwipeClock(),
    [params.scheduler],
  );
  const readReducedMotion: () => boolean = React.useMemo(() => prefersReducedMotion(), []);

  const disposeAll = React.useCallback((): void => {
    for (const pager of pagers.current.values()) {
      pager.dispose();
    }
    pagers.current.clear();
  }, []);

  const sendBlocks = React.useCallback((): void => {
    const spent: boolean = wheel && lockoutTimer.current != null;
    const root: HTMLElement | null = rootRef.current;
    if (root != null) {
      // While a fold turns, the layout says it takes a trackpad's run itself, so the workspace swipe further out
      // leaves that run alone: the turning fold's own swipe is blocked and would let it through. The lockout blocks a
      // finger's swipe of the fold too, so then the layout takes a finger as well.
      if (spent) root.setAttribute(SWIPE_PAGES_ATTRIBUTE, `${WHEEL_PAGES} ${TOUCH_PAGES}`);
      else if (wheel && isFoldTurnRunningWithin(root)) root.setAttribute(SWIPE_PAGES_ATTRIBUTE, WHEEL_PAGES);
      else if (root.hasAttribute(SWIPE_PAGES_ATTRIBUTE)) root.removeAttribute(SWIPE_PAGES_ATTRIBUTE);
    }
    for (const [element, pager] of pagers.current) {
      const blocked: boolean = spent || latest.current.blocked || isFoldTurnRunningOver(element);
      const opens: boolean = !blocked && pager.on.swipe.peek().context.blocked;
      pager.on.swipe.send({ type: "block", on: blocked });
      if (opens) claimRunningWheel(pager.on, lastWheelAt.current, config.wheelIdleMs, scheduler.now());
    }
  }, [latest, config, scheduler, rootRef, wheel]);

  /** A trackpad swipe turned a fold or changed workspace: no fold and no workspace takes the trackpad again for `ms`. */
  const startLockout = React.useCallback((ms: number): void => {
    if (lockoutTimer.current != null) scheduler.clearTimer(lockoutTimer.current);
    lockoutTimer.current = scheduler.setTimer((): void => {
      lockoutTimer.current = null;
      sendBlocks();
    }, ms);
    sendBlocks();
  }, [scheduler, sendBlocks]);
  React.useEffect(
    (): (() => void) => (): void => {
      if (lockoutTimer.current != null) scheduler.clearTimer(lockoutTimer.current);
      lockoutTimer.current = null;
      lockedOutFor.current = null;
    },
    [scheduler],
  );

  // The numbers, the inputs or the clock changed: every pager is rebuilt on the next pass.
  React.useEffect((): void => disposeAll(), [config, wheel, scheduler, disposeAll]);
  React.useEffect((): (() => void) => disposeAll, [disposeAll]);
  // Notes each wheel sample before any pager reads it (capture), for the pagers that start mid-run.
  React.useEffect((): (() => void) | void => {
    const root: HTMLElement | null = rootRef.current;
    if (!enabled || !wheel || root == null) return;
    const note = (): void => {
      lastWheelAt.current = scheduler.now();
    };
    root.addEventListener("wheel", note, { passive: true, capture: true });
    return (): void => root.removeEventListener("wheel", note, { capture: true });
  }, [enabled, wheel, rootRef, scheduler]);
  // A turn starting or ending anywhere: each pager is blocked while one runs over it.
  React.useEffect((): (() => void) => onFoldTurnsChange(sendBlocks), [sendBlocks]);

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
        continue;
      }
      // A rerender that moved the pane coming in (a turned phone, another focus) before the flip took the strip: it
      // stops (a strip the flip has taken ignores this).
      const strip: FoldStrip | null = pager.strip();
      if (strip != null && foldedSideOf(element)?.getAttribute(FOLD_INCOMING_ATTRIBUTE) !== strip.incomingMark) {
        strip.abort();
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
    // A trackpad's swipe brought this workspace in: what is left of its lockout holds here too, so its momentum turns
    // no fold. The run had ended before the switch, so the pagers made above can't tell it is the same swipe.
    const wheeledAt: number | null = latest.current.workspaceWheeledAt?.current ?? null;
    if (wheel && wheeledAt != null && wheeledAt !== lockedOutFor.current) {
      lockedOutFor.current = wheeledAt;
      const left: number = wheeledAt + config.lockoutMs - scheduler.now();
      if (left > 0) {
        startLockout(left);
        return;
      }
    }
    sendBlocks();
  });

  function flip(splitId: string, input: SwipeInput): boolean {
    const turns: boolean = latest.current.onFlip(splitId);
    if (turns && input === "wheel") startLockout(config.lockoutMs);
    return turns;
  }

  function createFoldPager(element: HTMLElement, token: "x+" | "x-"): FoldPager {
    const direction: 1 | -1 = token === "x+" ? 1 : -1;
    const on: PagedSwipeOn = pagedSwipeOn(element as unknown as SwipeElement, {
      clock: scheduler,
      // `wrap` is the workspaces': a fold has one page, so nothing lies the other way round.
      config: { ...pagedSwipeConfigOf(config, { band: false }), wrap: false },
      touch: true,
      wheel,
      edgeZone: config.edgeZonePx,
    });
    claimRunningWheel(on, lastWheelAt.current, config.wheelIdleMs, scheduler.now());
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
}

/** Tells a pager that the wheel run going on now (its last sample less than `idleMs` ago) belongs to something else. */
function claimRunningWheel(on: PagedSwipeOn, lastAt: number | null, idleMs: number, now: number): void {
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
function foldedSideOf(openSide: HTMLElement): HTMLElement | null {
  const section: HTMLElement | null = openSide.parentElement;
  return section?.querySelector<HTMLElement>(`:scope > ${FOLDED_SIDE_SELECTOR}`) ?? null;
}
