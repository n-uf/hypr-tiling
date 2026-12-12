/**
 * @jest-environment jsdom
 *
 * The swipe's clock never fires a timer early by its own reading, whatever the window's timers do. Motion's swipe
 * machine depends on it: a run that a trackpad ends has nothing but that timer to end it.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { createPagedSwipe } from "@n-uf/motion/gestures";
import { createSwipeClock } from "../react/swipe-clock";

/** A window whose timers drop the fraction of a delay, as browsers do, and fire as soon as they may. */
let time: number = 0;
let timers: Array<{ id: number; at: number; run: () => void }> = [];
let nextId: number = 1;

function advance(ms: number): void {
  const end: number = time + ms;
  for (;;) {
    const due = timers.filter((timer) => timer.at <= end).sort((a, b) => a.at - b.at)[0];
    if (due == null) break;
    timers = timers.filter((timer) => timer !== due);
    time = Math.max(time, due.at);
    due.run();
  }
  time = end;
}

beforeEach((): void => {
  time = 1000.3;
  timers = [];
  nextId = 1;
  jest.spyOn(performance, "now").mockImplementation((): number => time);
  jest.spyOn(window, "setTimeout").mockImplementation(((run: () => void, ms: number): number => {
    const id: number = nextId++;
    timers.push({ id, at: time + Math.trunc(ms), run });
    return id;
  }) as unknown as typeof window.setTimeout);
  jest.spyOn(window, "clearTimeout").mockImplementation(((id: number): void => {
    timers = timers.filter((timer) => timer.id !== id);
  }) as unknown as typeof window.clearTimeout);
});

afterEach((): void => {
  jest.restoreAllMocks();
});

describe("createSwipeClock", () => {
  it.each([120, 119.7, 0.4, 350.9999])("a timer for %s ms fires no earlier by the clock, and within 2 ms of it", (ms: number) => {
    const clock = createSwipeClock();
    const from: number = clock.now();
    let firedAt: number | null = null;
    clock.setTimer((): void => {
      firedAt = clock.now();
    }, ms);
    advance(ms + 5);
    expect(firedAt).not.toBeNull();
    expect((firedAt ?? 0) - from).toBeGreaterThanOrEqual(ms);
    expect((firedAt ?? 0) - from).toBeLessThan(ms + 2);
  });

  it("a timer the window fires early waits on, and can still be cleared", () => {
    const clock = createSwipeClock();
    const fired: string[] = [];
    const handle: number = clock.setTimer((): void => void fired.push("cleared"), 50);
    // The window fires it 10 ms early.
    timers[0].at -= 10;
    advance(41);
    expect(fired).toEqual([]);
    clock.clearTimer(handle);
    advance(100);
    expect({ fired, left: timers.length }).toEqual({ fired: [], left: 0 });
  });

  it("every trackpad run ends, whatever fraction of a millisecond its last sample came at", () => {
    const stuck: number[] = [];
    for (let i = 0; i < 200; i += 1) {
      time = 5000 + i * 1000 + i * 0.0137;
      const clock = createSwipeClock();
      const swipe = createPagedSwipe({ clock, config: { idle: 120 } });
      swipe.send({ type: "context", hasPrev: false, hasNext: true, size: 390 });
      for (let sample = 0; sample < 3; sample += 1) {
        const at: number = clock.now();
        // The sample takes a moment to handle: the timer is set a fraction after the time it carries.
        time += 0.21;
        swipe.send({ type: "wheel", dx: 30, dy: 0, t: at, modifiers: { ctrl: false, meta: false, alt: false, shift: false }, size: 390 });
        advance(8);
      }
      expect(swipe.peek().phase).toBe("tracking");
      advance(130);
      if (swipe.peek().phase === "tracking") stuck.push(i);
      swipe.dispose();
    }
    expect(stuck).toEqual([]);
  });
});
