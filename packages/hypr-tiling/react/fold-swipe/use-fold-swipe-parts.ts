/**
 * The parts of `useFoldSwipe` (`../use-fold-swipe`), in the order it calls them: what the swipes share, who is blocked
 * and locked out, and the pagers kept in step with the open sides the renderer marked.
 */
import * as React from "react";
import { prefersReducedMotion, SWIPE_PAGES_ATTRIBUTE } from "@n-uf/motion/browser";
import type { ClockPort } from "@n-uf/motion/clock";
import type { SwipeInput } from "@n-uf/motion/gestures";
import type { ElementRef } from "../../engine/element-ref";
import { FOLD_FLIP_ATTRIBUTE, FOLD_SPLIT_ATTRIBUTE } from "../../engine/fold-swipe";
import type { TilingSwipeConfig } from "../../engine/swipe-config";
import { FOLD_INCOMING_ATTRIBUTE } from "../fold-lookup";
import { isFoldTurnRunningOver, isFoldTurnRunningWithin, onFoldTurnsChange } from "../fold-section-hold";
import type { FoldStrip } from "../fold-strip";
import { createSwipeClock } from "../swipe-clock";
import { type LatestRef, useLatestRef } from "../use-latest-ref";
import { useConfigByValue } from "../use-workspace-swipe";
import { claimRunningWheel, createFoldPager, FOLDED_SIDE_SELECTOR, foldedSideOf, type FoldPager } from "./pager";

/** A trackpad's sideways run either way, as a paged swipe says it pages one (`SWIPE_PAGES_ATTRIBUTE`). */
const WHEEL_PAGES: string = "wx+ wx-";
/** A finger's sideways swipe either way, said the same way. */
const TOUCH_PAGES: string = "x+ x-";

export interface FoldSwipeParams {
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
  scheduler?: ClockPort;
}

/** What every swipe of the layout shares. */
export interface FoldSwipeState {
  readonly config: TilingSwipeConfig;
  /** When the last wheel sample over the layout came (the scheduler's clock), `null` before any. */
  readonly lastWheelAtRef: React.RefObject<number | null>;
  /** Runs from a trackpad swipe's commit for `lockoutMs`, as the workspace swipe's lockout does. */
  readonly lockoutTimerRef: React.RefObject<number | null>;
  /** The trackpad's workspace change whose lockout has started, so each starts one. */
  readonly lockedOutForRef: React.RefObject<number | null>;
  readonly latestRef: LatestRef<FoldSwipeParams>;
  readonly pagersRef: React.RefObject<Map<HTMLElement, FoldPager>>;
  readonly scheduler: ClockPort;
  readonly readReducedMotion: () => boolean;
}

export function useFoldSwipeState(params: FoldSwipeParams): FoldSwipeState {
  const config: TilingSwipeConfig = useConfigByValue(params.config);
  const lastWheelAtRef = React.useRef<number | null>(null);
  const lockoutTimerRef = React.useRef<number | null>(null);
  const lockedOutForRef = React.useRef<number | null>(null);
  const latestRef = useLatestRef(params);
  const pagersRef = React.useRef<Map<HTMLElement, FoldPager>>(new Map());
  const scheduler: ClockPort = React.useMemo(
    (): ClockPort => params.scheduler ?? createSwipeClock(),
    [params.scheduler],
  );
  const readReducedMotion: () => boolean = React.useMemo(() => prefersReducedMotion(), []);
  return { config, lastWheelAtRef, lockoutTimerRef, lockedOutForRef, latestRef, pagersRef, scheduler, readReducedMotion };
}

/** Who may not swipe now, told to every pager and to the layout's root. */
export interface FoldSwipeBlocks {
  readonly disposeAll: () => void;
  readonly sendBlocks: () => void;
  /** A trackpad swipe turned a fold or changed workspace: no fold and no workspace takes the trackpad again for `ms`. */
  readonly startLockout: (ms: number) => void;
}

export function useFoldSwipeBlocks(
  { rootRef, wheel = false }: FoldSwipeParams,
  { config, lastWheelAtRef, lockoutTimerRef, lockedOutForRef, latestRef, pagersRef, scheduler }: FoldSwipeState,
): FoldSwipeBlocks {
  const disposeAll = React.useCallback((): void => {
    for (const pager of pagersRef.current.values()) {
      pager.dispose();
    }
    pagersRef.current.clear();
  }, [pagersRef]);

  const sendBlocks = React.useCallback((): void => {
    const spent: boolean = wheel && lockoutTimerRef.current != null;
    const root: HTMLElement | null = rootRef.current;
    if (root != null) {
      // While a fold turns, the layout says it takes a trackpad's run itself, so the workspace swipe further out
      // leaves that run alone: the turning fold's own swipe is blocked and would let it through. The lockout blocks a
      // finger's swipe of the fold too, so then the layout takes a finger as well.
      if (spent) root.setAttribute(SWIPE_PAGES_ATTRIBUTE, `${WHEEL_PAGES} ${TOUCH_PAGES}`);
      else if (wheel && isFoldTurnRunningWithin(root)) root.setAttribute(SWIPE_PAGES_ATTRIBUTE, WHEEL_PAGES);
      else if (root.hasAttribute(SWIPE_PAGES_ATTRIBUTE)) root.removeAttribute(SWIPE_PAGES_ATTRIBUTE);
    }
    for (const [element, pager] of pagersRef.current) {
      const blocked: boolean = spent || latestRef.current.blocked || isFoldTurnRunningOver(element);
      const opens: boolean = !blocked && pager.on.swipe.peek().context.blocked;
      pager.on.swipe.send({ type: "block", on: blocked });
      if (opens) claimRunningWheel(pager.on, lastWheelAtRef.current, config.wheelIdleMs, scheduler.now());
    }
  }, [latestRef, config, scheduler, rootRef, wheel, lastWheelAtRef, lockoutTimerRef, pagersRef]);

  const startLockout = React.useCallback((ms: number): void => {
    if (lockoutTimerRef.current != null) scheduler.clearTimer(lockoutTimerRef.current);
    lockoutTimerRef.current = scheduler.setTimer((): void => {
      lockoutTimerRef.current = null;
      sendBlocks();
    }, ms);
    sendBlocks();
  }, [scheduler, sendBlocks, lockoutTimerRef]);
  React.useEffect(
    (): (() => void) => (): void => {
      if (lockoutTimerRef.current != null) scheduler.clearTimer(lockoutTimerRef.current);
      lockoutTimerRef.current = null;
      lockedOutForRef.current = null;
    },
    [scheduler, lockoutTimerRef, lockedOutForRef],
  );
  return { disposeAll, sendBlocks, startLockout };
}

/** One pager per open side the renderer marked, made, kept and disposed after each render. */
export function useFoldSwipePagers(
  { rootRef, enabled, wheel = false }: FoldSwipeParams,
  { config, lastWheelAtRef, lockedOutForRef, latestRef, pagersRef, scheduler, readReducedMotion }: FoldSwipeState,
  { disposeAll, sendBlocks, startLockout }: FoldSwipeBlocks,
): void {
  // The numbers, the inputs or the clock changed: every pager is rebuilt on the next pass.
  React.useEffect((): void => disposeAll(), [config, wheel, scheduler, disposeAll]);
  React.useEffect((): (() => void) => disposeAll, [disposeAll]);
  // Notes each wheel sample before any pager reads it (capture), for the pagers that start mid-run.
  React.useEffect((): (() => void) | void => {
    const root: HTMLElement | null = rootRef.current;
    if (!enabled || !wheel || root == null) return;
    const note = (): void => {
      lastWheelAtRef.current = scheduler.now();
    };
    root.addEventListener("wheel", note, { passive: true, capture: true });
    return (): void => root.removeEventListener("wheel", note, { capture: true });
  }, [enabled, wheel, rootRef, scheduler, lastWheelAtRef]);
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
    for (const [element, pager] of pagersRef.current) {
      if (!live.has(element) || element.getAttribute(FOLD_FLIP_ATTRIBUTE) !== pager.token) {
        pager.dispose();
        pagersRef.current.delete(element);
        continue;
      }
      // A rerender that moved the pane coming in (a turned phone, another focus) before the flip took the strip: it
      // stops (a strip the flip has taken ignores this).
      const strip: FoldStrip | null = pager.strip();
      if (strip != null && foldedSideOf(element)?.getAttribute(FOLD_INCOMING_ATTRIBUTE) !== strip.incomingMark) {
        strip.abort();
      }
    }
    const flip = (splitId: string, input: SwipeInput): boolean => {
      const turns: boolean = latestRef.current.onFlip(splitId);
      if (turns && input === "wheel") startLockout(config.lockoutMs);
      return turns;
    };
    for (const element of marked) {
      const token: string | null = element.getAttribute(FOLD_FLIP_ATTRIBUTE);
      if (pagersRef.current.has(element) || (token !== "x+" && token !== "x-")) {
        continue;
      }
      pagersRef.current.set(
        element,
        createFoldPager({ scheduler, config, wheel, lastWheelAt: lastWheelAtRef.current, readReducedMotion, flip }, element, token),
      );
    }
    // A trackpad's swipe brought this workspace in: what is left of its lockout holds here too, so its momentum turns
    // no fold. The run had ended before the switch, so the pagers made above can't tell it is the same swipe.
    const wheeledAt: number | null = latestRef.current.workspaceWheeledAt?.current ?? null;
    if (wheel && wheeledAt != null && wheeledAt !== lockedOutForRef.current) {
      lockedOutForRef.current = wheeledAt;
      const left: number = wheeledAt + config.lockoutMs - scheduler.now();
      if (left > 0) {
        startLockout(left);
        return;
      }
    }
    sendBlocks();
  });
}
