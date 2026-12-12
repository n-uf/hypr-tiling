import type { SchedulerPort } from "../engine/scheduler-port";
import { createWindowSchedulerPort } from "./window-scheduler-port";

/** Parts of a millisecond the clock reads in: a power of two, so adding and subtracting times is exact. */
const PARTS_PER_MS: number = 16;

/**
 * The clock a swipe runs on: a timer set for `ms` never fires while `now()` still reads less than `ms` later.
 *
 * A trackpad's run ends by a timer alone, and motion's swipe machine asks its clock again when the timer fires: told
 * it is too early, it stays where it is and sets no other timer, so the swipe hangs half way until the next sample.
 * The window's own timers do fire early by that clock: `setTimeout` drops the fraction of a delay, and
 * `performance.now()` is rounded, with fractions that don't add up exactly. So this clock reads in exact parts of a
 * millisecond, rounds a delay up, and waits on when a timer still comes early.
 */
export function createSwipeClock(): SchedulerPort {
  const host: SchedulerPort = createWindowSchedulerPort();
  /** The window's current timer for a handle given out, where it isn't that handle any more (a timer that waited on). */
  const moved: Map<number, number> = new Map<number, number>();
  const now = (): number => Math.floor(host.now() * PARTS_PER_MS) / PARTS_PER_MS;
  return {
    requestFrame: (callback: () => void): number => host.requestFrame(callback),
    cancelFrame: (handle: number): void => host.cancelFrame(handle),
    now,
    setTimer: (callback: () => void, ms: number): number => {
      const due: number = now() + ms;
      const fire = (): void => {
        const left: number = due - now();
        if (left > 0) {
          moved.set(handle, host.setTimer(fire, Math.ceil(left)));
          return;
        }
        moved.delete(handle);
        callback();
      };
      const handle: number = host.setTimer(fire, Math.ceil(ms));
      return handle;
    },
    clearTimer: (handle: number): void => {
      host.clearTimer(moved.get(handle) ?? handle);
      moved.delete(handle);
    },
  };
}
