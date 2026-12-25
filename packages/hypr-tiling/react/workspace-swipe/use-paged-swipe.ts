/** `@n-uf/motion`'s paged swipe on an element, kept in step with React: the swipe under every other one here. */
import * as React from "react";
import { pagedSwipeOn, type PagedSwipeOn, type SwipeElement } from "@n-uf/motion/browser";
import { PAGED_SWIPE_IDLE, type PagedSwipeState, type SwipeInput } from "@n-uf/motion/gestures";
import type { SchedulerPort } from "../../engine/scheduler-port";
import {
  pagedSwipeConfigOf,
  type TilingSwipeConfig,
  type TilingWorkspaceSwipeTarget,
} from "../../engine/swipe-config";
import { createSwipeClock } from "../swipe-clock";
import { useLatestRef } from "../use-latest-ref";

/** How a swipe ended. */
export type TilingSwipeOutcome = "commit" | "cancel";

/** Parameters of {@link usePagedSwipe} (internal). */
interface UsePagedSwipeParams {
  readonly element: HTMLElement | null;
  readonly wheel: boolean;
  readonly touch: boolean;
  /** A finger may follow towards a side with nothing (the rubber band). */
  readonly band: boolean;
  readonly config: TilingSwipeConfig;
  readonly hasPrev: boolean;
  readonly hasNext: boolean;
  /** Something else owns the pointer (a pane drag): nothing arms, and a swipe in progress gives way. */
  readonly blocked: boolean;
  /** Every change of the machine's state (after the commit callback, when one runs). */
  readonly onState: (state: PagedSwipeState, sizePx: number) => void;
  /** A committed swipe (by a trackpad or a finger): switch the page. */
  readonly onCommit: (target: TilingWorkspaceSwipeTarget, input: SwipeInput) => void;
  /** Holds the settle until the host's transition is done; without one it ends at once. A stale `done` is inert. */
  readonly settleGate?: (outcome: TilingSwipeOutcome, done: () => void) => void;
  readonly scheduler?: SchedulerPort;
}

/**
 * The same config object for as long as its numbers stay the same. A host's `interaction` is resolved anew on every
 * render; a swipe rebuilt for each would drop its listeners mid-gesture and lose its lockout.
 *
 * The held object is state, so it changes only with a render that commits: a render React discards (a transition
 * interrupted or suspended) leaves the committed one in place, and the next render with the same numbers keeps it.
 */
export function useConfigByValue(config: TilingSwipeConfig): TilingSwipeConfig {
  const key: string = JSON.stringify(config);
  const [held, setHeld] = React.useState<{ key: string; config: TilingSwipeConfig }>(
    (): { key: string; config: TilingSwipeConfig } => ({ key, config }),
  );
  if (held.key !== key) {
    setHeld({ key, config });
    return config;
  }
  return held.config;
}

/** A paged swipe on `element`, its context, block and settle kept in step with React (internal). */
export function usePagedSwipe(params: UsePagedSwipeParams): void {
  const { element, wheel, touch, band, hasPrev, hasNext, blocked } = params;
  const config: TilingSwipeConfig = useConfigByValue(params.config);
  const latest = useLatestRef<UsePagedSwipeParams>(params);
  const onRef = React.useRef<PagedSwipeOn | null>(null);
  const scheduler: SchedulerPort = React.useMemo(
    (): SchedulerPort => params.scheduler ?? createSwipeClock(),
    [params.scheduler],
  );
  const enabled: boolean = element != null && (wheel || touch);

  React.useEffect((): (() => void) | void => {
    if (!enabled || element == null) {
      return;
    }
    const on: PagedSwipeOn = pagedSwipeOn(element as unknown as SwipeElement, {
      clock: scheduler,
      config: pagedSwipeConfigOf(config, { band }),
      touch,
      wheel,
      edgeZone: config.edgeZonePx,
    });
    onRef.current = on;
    const { swipe } = on;
    swipe.send({ type: "context", hasPrev: latest.current.hasPrev, hasNext: latest.current.hasNext });
    swipe.send({ type: "block", on: latest.current.blocked });
    // Each settle is numbered, so a `done` released after disposal or a later gesture is inert.
    let serial: number = 0;
    let disposed: boolean = false;
    const unsubscribe: () => void = swipe.subscribe((next: PagedSwipeState, previous: PagedSwipeState): void => {
      const sizePx: number = Math.max(1, element.clientWidth);
      if (next.phase === "settling" && previous.phase !== "settling") {
        if (next.outcome === "commit" && next.target != null) {
          latest.current.onCommit(next.target, next.input);
        }
        latest.current.onState(next, sizePx);
        const mine: number = ++serial;
        const gate = latest.current.settleGate;
        const done = (): void => {
          if (disposed || mine !== serial || swipe.peek().phase !== "settling") {
            return;
          }
          swipe.send({ type: "settled" });
        };
        if (gate == null) {
          done();
        } else {
          gate(next.outcome, done);
        }
        return;
      }
      latest.current.onState(next, sizePx);
    });
    return (): void => {
      disposed = true;
      serial += 1;
      unsubscribe();
      onRef.current = null;
      on.dispose();
      // eslint-disable-next-line react-hooks/exhaustive-deps -- the callback of the last commit, on purpose
      latest.current.onState(PAGED_SWIPE_IDLE, 1);
    };
    // The machine is rebuilt only when its element, inputs or numbers change; pages and blocking are sent below.
  }, [enabled, element, wheel, touch, band, config, scheduler, latest]);

  React.useEffect((): void => {
    onRef.current?.swipe.send({ type: "context", hasPrev, hasNext });
  }, [hasPrev, hasNext]);

  React.useEffect((): void => {
    onRef.current?.swipe.send({ type: "block", on: blocked });
  }, [blocked]);
}
