/**
 * Unit tests for `engine/frame-loop.ts` driven deterministically with
 * `@n-uf/motion/clock`'s `createFakeClock`: verifies coalescing, the
 * drag-pointerup no-flush rule vs touch long-press flush, phase ordering,
 * timer tracking, zero leftover frames/timers after `cancelAll()`/`dispose()`,
 * and `SchedulerPort` interoperability.
 */
import { describe, expect, it, jest } from "@jest/globals";
import { createFakeClock, type FakeClock } from "@n-uf/motion/clock";
import {
  createTilingFrameLoop,
  type TilingFrameClock,
  type TilingFrameLoop,
  type TilingFrameLoopOptions,
  type TilingFramePhase,
} from "../engine/frame-loop";
import type { SchedulerPort } from "../engine/scheduler-port";

describe("createTilingFrameLoop", () => {
  it("coalesces bursts per key and delivers only the latest callback on the next frame", () => {
    const clock: FakeClock = createFakeClock({ now: 100, frameInterval: 16 });
    const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
    const seen: string[] = [];

    frameLoop.scheduleLatest("pointer", () => seen.push("p1"));
    frameLoop.scheduleLatest("pointer", () => seen.push("p2"));
    frameLoop.scheduleLatest("pointer", () => seen.push("p3"));
    frameLoop.scheduleLatest("wheel", () => seen.push("w1"));
    frameLoop.scheduleLatest("wheel", () => seen.push("w2"));

    expect(seen).toEqual([]);
    expect(frameLoop.hasPending("pointer")).toBe(true);
    expect(frameLoop.hasPending("wheel")).toBe(true);
    expect(frameLoop.hasPending()).toBe(true);
    expect(clock.pendingFrames).toBe(1);

    clock.frame();

    expect(seen).toEqual(["p3", "w2"]);
    expect(frameLoop.hasPending("pointer")).toBe(false);
    expect(frameLoop.hasPending("wheel")).toBe(false);
    expect(frameLoop.hasPending()).toBe(false);
    expect(clock.pendingFrames).toBe(0);
  });

  it("cancels a single coalesced key without disturbing sibling keys", () => {
    const clock: FakeClock = createFakeClock();
    const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
    const seen: string[] = [];

    frameLoop.scheduleLatest("drag", () => seen.push("drag"));
    frameLoop.scheduleLatest("scroll", () => seen.push("scroll"));
    frameLoop.cancelLatest("drag");

    expect(frameLoop.hasPending("drag")).toBe(false);
    expect(frameLoop.hasPending("scroll")).toBe(true);

    clock.frame();
    expect(seen).toEqual(["scroll"]);
    expect(clock.pendingFrames).toBe(0);
  });

  it("endDragPointerUp cancels pending coalesced work WITHOUT flushing", () => {
    const clock: FakeClock = createFakeClock();
    const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
    const delivered = jest.fn<() => void>();

    frameLoop.scheduleLatest("drag-pointer", delivered);
    expect(clock.pendingFrames).toBe(1);
    expect(frameLoop.hasPending("drag-pointer")).toBe(true);

    frameLoop.endDragPointerUp("drag-pointer");

    expect(delivered).not.toHaveBeenCalled();
    expect(frameLoop.hasPending("drag-pointer")).toBe(false);
    expect(clock.pendingFrames).toBe(0);

    clock.frames(3);
    expect(delivered).not.toHaveBeenCalled();
  });

  it("endDragPointerUp with no key cancels every pending coalesced key without flushing", () => {
    const clock: FakeClock = createFakeClock();
    const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
    const first = jest.fn<() => void>();
    const second = jest.fn<() => void>();

    frameLoop.scheduleLatest("drag-pointer", first);
    frameLoop.scheduleLatest("drag-hover", second);
    expect(clock.pendingFrames).toBe(1);

    frameLoop.endDragPointerUp();

    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    expect(frameLoop.hasPending()).toBe(false);
    expect(clock.pendingFrames).toBe(0);

    clock.frame();
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
  });

  it("endTouchLongPress flushes pending work synchronously and leaves no pending frame", () => {
    const clock: FakeClock = createFakeClock();
    const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
    const seen: string[] = [];

    frameLoop.scheduleLatest("touch-drag", () => seen.push("stale"));
    frameLoop.scheduleLatest("touch-drag", () => seen.push("final"));
    expect(clock.pendingFrames).toBe(1);

    expect(frameLoop.endTouchLongPress("touch-drag")).toBe(true);
    expect(seen).toEqual(["final"]);
    expect(frameLoop.hasPending("touch-drag")).toBe(false);
    expect(clock.pendingFrames).toBe(0);

    // Calling again when idle returns false and does not re-run the callback.
    expect(frameLoop.endTouchLongPress("touch-drag")).toBe(false);
    clock.frame();
    expect(seen).toEqual(["final"]);
  });

  it("endTouchLongPress with no key flushes all pending coalesced keys synchronously", () => {
    const clock: FakeClock = createFakeClock();
    const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
    const seen: string[] = [];

    frameLoop.scheduleLatest("a", () => seen.push("a"));
    frameLoop.scheduleLatest("b", () => seen.push("b"));

    expect(frameLoop.endTouchLongPress()).toBe(true);
    expect(seen).toEqual(["a", "b"]);
    expect(clock.pendingFrames).toBe(0);
    expect(frameLoop.endTouchLongPress()).toBe(false);
  });

  it("flush(key) delivers synchronously only when pending and cancels the underlying frame", () => {
    const clock: FakeClock = createFakeClock();
    const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
    const seen: string[] = [];

    expect(frameLoop.flush("missing")).toBe(false);

    frameLoop.scheduleLatest("touch", () => seen.push("flushed"));
    expect(frameLoop.flush("touch")).toBe(true);
    expect(seen).toEqual(["flushed"]);
    expect(clock.pendingFrames).toBe(0);
    expect(frameLoop.flush("touch")).toBe(false);
  });

  it("runs scheduled frames in phase order (input -> update -> layout -> write) on one frame", () => {
    const clock: FakeClock = createFakeClock();
    const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
    const order: TilingFramePhase[] = [];

    frameLoop.scheduleFrame(() => order.push("write"), "write");
    frameLoop.scheduleFrame(() => order.push("layout"), "layout");
    frameLoop.scheduleFrame(() => order.push("update"), "update");
    frameLoop.scheduleLatest("ptr", () => order.push("input"), "input");

    expect(clock.pendingFrames).toBe(1);
    clock.frame();
    expect(order).toEqual(["input", "update", "layout", "write"]);
    expect(clock.pendingFrames).toBe(0);
  });

  it("supports cancelFrame and releases the clock frame when idle", () => {
    const clock: FakeClock = createFakeClock();
    const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
    const ran = jest.fn<() => void>();

    const handle: number = frameLoop.scheduleFrame(ran);
    expect(clock.pendingFrames).toBe(1);

    frameLoop.cancelFrame(handle);
    frameLoop.cancelFrame(handle);
    expect(clock.pendingFrames).toBe(0);
    expect(frameLoop.hasPending()).toBe(false);

    clock.frame();
    expect(ran).not.toHaveBeenCalled();
  });

  it("cancelAll clears frames, coalesced keys, and timers while keeping the loop usable", () => {
    const clock: FakeClock = createFakeClock({ now: 50 });
    const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
    const ran = jest.fn<() => void>();

    frameLoop.scheduleFrame(ran, "update");
    frameLoop.scheduleLatest("pointer", ran);
    frameLoop.setTimer(ran, 120);

    expect(clock.pendingFrames).toBe(1);
    expect(clock.pendingTimers).toBe(1);
    expect(frameLoop.hasPending()).toBe(true);

    frameLoop.cancelAll();

    expect(clock.pendingFrames).toBe(0);
    expect(clock.pendingTimers).toBe(0);
    expect(frameLoop.hasPending()).toBe(false);

    clock.tick(500);
    clock.frames(2);
    expect(ran).not.toHaveBeenCalled();

    // Still usable after cancelAll().
    const after = jest.fn<() => void>();
    frameLoop.scheduleFrame(after);
    frameLoop.setTimer(after, 25);
    clock.frame(30);
    expect(after).toHaveBeenCalledTimes(2);
    expect(clock.pendingFrames).toBe(0);
    expect(clock.pendingTimers).toBe(0);
  });

  it("dispose cancels everything, is idempotent, and ignores subsequent scheduling", () => {
    const clock: FakeClock = createFakeClock();
    const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
    const ran = jest.fn<() => void>();

    frameLoop.scheduleFrame(ran);
    frameLoop.scheduleLatest("drag", ran);
    frameLoop.setTimer(ran, 50);

    frameLoop.dispose();
    frameLoop.dispose();

    expect(frameLoop.disposed).toBe(true);
    expect(clock.pendingFrames).toBe(0);
    expect(clock.pendingTimers).toBe(0);
    expect(frameLoop.hasPending()).toBe(false);

    // Scheduling after dispose is a safe no-op.
    expect(frameLoop.scheduleFrame(ran)).toBe(0);
    expect(frameLoop.setTimer(ran, 10)).toBe(0);
    frameLoop.scheduleLatest("drag", ran);
    expect(frameLoop.flush("drag")).toBe(false);
    expect(frameLoop.endTouchLongPress()).toBe(false);
    expect(clock.pendingFrames).toBe(0);
    expect(clock.pendingTimers).toBe(0);

    clock.tick(100);
    clock.frame();
    expect(ran).not.toHaveBeenCalled();
  });

  it("interoperates with SchedulerPort as both input clock and exported port", () => {
    const fake: FakeClock = createFakeClock({ now: 200 });
    const inputPort: SchedulerPort = {
      requestFrame: (cb) => fake.requestFrame(cb),
      cancelFrame: (h) => fake.cancelFrame(h),
      setTimer: (cb, ms) => fake.setTimer(cb, ms),
      clearTimer: (h) => fake.clearTimer(h),
      now: () => fake.now(),
    };
    const typedClock: TilingFrameClock = inputPort;
    const frameLoop: TilingFrameLoop = createTilingFrameLoop(typedClock);
    const adapted: SchedulerPort = frameLoop.asSchedulerPort();
    const log: string[] = [];

    expect(adapted.now()).toBe(200);
    expect(frameLoop.now()).toBe(200);

    const f1: number = adapted.requestFrame(() => log.push("f1"));
    adapted.requestFrame(() => log.push("f2"));
    adapted.cancelFrame(f1);

    const t1: number = adapted.setTimer(() => log.push("t1"), 40);
    adapted.setTimer(() => log.push(`t2@${adapted.now()}`), 10);
    adapted.clearTimer(t1);

    fake.frame(16);
    expect(log).toEqual(["t2@210", "f2"]);
    expect(fake.pendingFrames).toBe(0);
    expect(fake.pendingTimers).toBe(0);

    // Work scheduled through asSchedulerPort is cancelled by dispose().
    adapted.requestFrame(() => log.push("leaked-frame"));
    adapted.setTimer(() => log.push("leaked-timer"), 20);
    frameLoop.dispose();
    expect(fake.pendingFrames).toBe(0);
    expect(fake.pendingTimers).toBe(0);
    fake.frame(30);
    expect(log).toEqual(["t2@210", "f2"]);
  });

  it("accepts TilingFrameLoopOptions and forwards onError to the underlying FrameLoop", () => {
    const clock: FakeClock = createFakeClock();
    const errors: Array<{ error: unknown; phase: string }> = [];
    const options: TilingFrameLoopOptions = {
      clock,
      budget: 8,
      frameInterval: 16,
      maxDelta: 48,
      maxRounds: 4,
      onError: (error, phase) => {
        errors.push({ error, phase });
      },
    };
    const frameLoop: TilingFrameLoop = createTilingFrameLoop(options);
    const boom = new Error("frame boom");

    frameLoop.scheduleFrame(() => {
      throw boom;
    }, "layout");
    expect(frameLoop.loop.budget).toBe(8);

    clock.frame();
    expect(errors).toEqual([{ error: boom, phase: "layout" }]);
    expect(clock.pendingFrames).toBe(0);
  });

  it("handles switching phases on an existing coalescer key cleanly", () => {
    const clock: FakeClock = createFakeClock();
    const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
    const seen: string[] = [];

    frameLoop.scheduleLatest("k", () => seen.push("input-phase"), "input");
    frameLoop.scheduleLatest("k", () => seen.push("layout-phase"), "layout");
    frameLoop.scheduleFrame(() => seen.push("update-phase"), "update");

    clock.frame();
    expect(seen).toEqual(["update-phase", "layout-phase"]);
    expect(clock.pendingFrames).toBe(0);
  });
});

describe("createTilingFrameLoop: work requested while a frame runs", () => {
  it("runs a self-rescheduling SchedulerPort frame once per clock frame", () => {
    const clock: FakeClock = createFakeClock();
    const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
    const port: SchedulerPort = frameLoop.asSchedulerPort();
    let runs: number = 0;
    let handle: number = 0;
    const step = (): void => {
      runs += 1;
      handle = port.requestFrame(step);
      // Keeps the loop itself busy, so both frame sources are live in every frame.
      frameLoop.scheduleFrame(() => {}, "write");
    };

    handle = port.requestFrame(step);
    for (let frame: number = 1; frame <= 5; frame += 1) {
      clock.frame();
      expect(runs).toBe(frame);
      expect(frameLoop.hasPending()).toBe(true);
    }

    port.cancelFrame(handle);
    clock.frames(3);
    expect(runs).toBe(5);
    expect(frameLoop.hasPending()).toBe(false);
    expect(clock.pendingFrames).toBe(0);
  });

  it("takes two frames for a nested double requestFrame, from any phase", () => {
    const phases: ReadonlyArray<TilingFramePhase> = ["input", "update", "layout", "write"];
    for (const phase of phases) {
      const clock: FakeClock = createFakeClock();
      const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
      const port: SchedulerPort = frameLoop.asSchedulerPort();
      const inner = jest.fn<() => void>();

      port.requestFrame(() => port.requestFrame(inner));
      clock.frame();
      expect(inner).not.toHaveBeenCalled();
      clock.frame();
      expect(inner).toHaveBeenCalledTimes(1);

      frameLoop.scheduleFrame(() => port.requestFrame(inner), phase);
      clock.frame();
      expect(inner).toHaveBeenCalledTimes(1);
      clock.frame();
      expect(inner).toHaveBeenCalledTimes(2);
      expect(clock.pendingFrames).toBe(0);
    }
  });

  it("covers a deferred frame by cancelAll, dispose, and a cancel from a sibling in the same clock frame", () => {
    const clock: FakeClock = createFakeClock();
    const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
    const port: SchedulerPort = frameLoop.asSchedulerPort();
    const dropped = jest.fn<() => void>();
    const deferOne = (): void => {
      port.requestFrame(() => port.requestFrame(dropped));
      clock.frame();
      expect(frameLoop.hasPending()).toBe(true);
      expect(clock.pendingFrames).toBe(1);
    };

    deferOne();
    frameLoop.cancelAll();
    expect(frameLoop.hasPending()).toBe(false);
    expect(clock.pendingFrames).toBe(0);

    port.requestFrame(() => {
      let sibling: number = 0;
      port.requestFrame(() => port.cancelFrame(sibling));
      sibling = port.requestFrame(dropped);
    });
    clock.frames(3);
    expect(frameLoop.hasPending()).toBe(false);

    deferOne();
    frameLoop.dispose();
    expect(frameLoop.hasPending()).toBe(false);
    expect(clock.pendingFrames).toBe(0);
    clock.frames(2);
    expect(dropped).not.toHaveBeenCalled();
  });

  it("reports a deferred callback's error to onError, and rethrows it without one", () => {
    const boom = new Error("deferred boom");
    const fail = (): void => {
      throw boom;
    };
    const errors: Array<{ error: unknown; phase: string }> = [];
    const clock: FakeClock = createFakeClock();
    const reporting: TilingFrameLoop = createTilingFrameLoop({
      clock,
      onError: (error, phase) => errors.push({ error, phase }),
    });
    reporting.scheduleLatest("k", () => reporting.scheduleLatest("k", fail, "layout"), "layout");
    clock.frames(2);
    expect(errors).toEqual([{ error: boom, phase: "layout" }]);
    expect(reporting.hasPending()).toBe(false);

    const plain: TilingFrameLoop = createTilingFrameLoop(clock);
    const port: SchedulerPort = plain.asSchedulerPort();
    port.requestFrame(() => port.requestFrame(fail));
    clock.frame();
    expect(() => clock.frame()).toThrow(boom);
    expect(plain.hasPending()).toBe(false);

    // The failed frame does not leave the loop deferring work asked for between frames.
    const after = jest.fn<() => void>();
    plain.scheduleLatest("k", after);
    clock.frame();
    expect(after).toHaveBeenCalledTimes(1);
  });

  it("runs a self-rescheduling scheduleLatest once per clock frame, in every phase", () => {
    const phases: ReadonlyArray<TilingFramePhase> = ["input", "update", "layout", "write"];
    for (const phase of phases) {
      const clock: FakeClock = createFakeClock();
      const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
      let runs: number = 0;
      const step = (): void => {
        runs += 1;
        frameLoop.scheduleLatest("anim", step, phase);
        frameLoop.scheduleFrame(() => {}, "write");
      };

      frameLoop.scheduleLatest("anim", step, phase);
      for (let frame: number = 1; frame <= 4; frame += 1) {
        clock.frame();
        expect(runs).toBe(frame);
        expect(frameLoop.hasPending("anim")).toBe(true);
      }
      frameLoop.cancelAll();
      expect(clock.pendingFrames).toBe(0);
    }
  });

  it("defers a key that reschedules itself for a later phase, or that two keys pass back and forth", () => {
    const clock: FakeClock = createFakeClock();
    const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
    const seen: string[] = [];

    frameLoop.scheduleLatest("k", () => {
      seen.push("k:input");
      frameLoop.scheduleLatest("k", () => seen.push("k:write"), "write");
    });
    clock.frame();
    expect(seen).toEqual(["k:input"]);
    clock.frame();
    expect(seen).toEqual(["k:input", "k:write"]);

    let runs: number = 0;
    const ping = (): void => {
      runs += 1;
      frameLoop.scheduleLatest("pong", pong);
    };
    const pong = (): void => {
      runs += 1;
      frameLoop.scheduleLatest("ping", ping);
    };
    frameLoop.scheduleLatest("ping", ping);
    clock.frames(4);
    expect(runs).toBe(4);
    frameLoop.dispose();
  });

  it("still runs another key in the same frame when its phase is ahead", () => {
    const clock: FakeClock = createFakeClock();
    const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
    const seen: string[] = [];

    frameLoop.scheduleLatest("pointer", () => {
      seen.push("pointer");
      frameLoop.scheduleLatest("paint", () => seen.push("paint"), "write");
    });
    clock.frame();
    expect(seen).toEqual(["pointer", "paint"]);
    expect(clock.pendingFrames).toBe(0);
  });

  it("coalesces, cancels, and flushes a deferred key like any other", () => {
    const clock: FakeClock = createFakeClock();
    const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
    const seen: string[] = [];
    const deferKey = (): void => {
      frameLoop.scheduleLatest("drag", () => frameLoop.scheduleLatest("drag", () => seen.push("deferred")));
      clock.frame();
      expect(frameLoop.hasPending("drag")).toBe(true);
      expect(clock.pendingFrames).toBe(1);
    };

    // A later sample, even for another phase, replaces the deferred one and runs once.
    deferKey();
    frameLoop.scheduleLatest("drag", () => seen.push("latest"), "layout");
    clock.frames(2);
    expect(seen).toEqual(["latest"]);

    const cancels: ReadonlyArray<() => void> = [
      () => frameLoop.cancelLatest("drag"),
      () => frameLoop.endDragPointerUp("drag"),
      () => frameLoop.endDragPointerUp(),
      () => frameLoop.cancelAll(),
    ];
    for (const cancel of cancels) {
      deferKey();
      cancel();
      expect(frameLoop.hasPending("drag")).toBe(false);
      expect(clock.pendingFrames).toBe(0);
      clock.frame();
    }
    expect(seen).toEqual(["latest"]);

    deferKey();
    expect(frameLoop.endTouchLongPress("drag")).toBe(true);
    deferKey();
    expect(frameLoop.endTouchLongPress()).toBe(true);
    expect(seen).toEqual(["latest", "deferred", "deferred"]);
    expect(clock.pendingFrames).toBe(0);

    deferKey();
    frameLoop.dispose();
    expect(frameLoop.hasPending("drag")).toBe(false);
    expect(clock.pendingFrames).toBe(0);
  });

  it("drops sibling work when cancelAll or dispose is called inside a running frame", () => {
    const stops: ReadonlyArray<(frameLoop: TilingFrameLoop) => void> = [
      (frameLoop) => frameLoop.cancelAll(),
      (frameLoop) => frameLoop.dispose(),
    ];
    for (const stop of stops) {
      const clock: FakeClock = createFakeClock();
      const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
      const port: SchedulerPort = frameLoop.asSchedulerPort();
      const sibling = jest.fn<() => void>();
      const scheduleSiblings = (): void => {
        frameLoop.scheduleLatest("same-phase", sibling, "update");
        frameLoop.scheduleFrame(sibling, "update");
        frameLoop.scheduleFrame(sibling, "write");
        frameLoop.setTimer(sibling, 100);
        port.requestFrame(sibling);
      };

      frameLoop.scheduleFrame(() => {
        port.requestFrame(sibling);
        stop(frameLoop);
      }, "update");
      scheduleSiblings();
      clock.frame();
      clock.tick(200);
      clock.frames(2);

      expect(sibling).not.toHaveBeenCalled();
      expect(frameLoop.hasPending()).toBe(false);
      expect(clock.pendingFrames).toBe(0);
      expect(clock.pendingTimers).toBe(0);
    }
  });

  it("drops deferred siblings when cancelAll or dispose is called from a deferred frame", () => {
    for (const method of ["cancelAll", "dispose"] as const) {
      const clock: FakeClock = createFakeClock();
      const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
      const port: SchedulerPort = frameLoop.asSchedulerPort();
      const sibling = jest.fn<() => void>();

      port.requestFrame(() => {
        port.requestFrame(() => frameLoop[method]());
        port.requestFrame(sibling);
        frameLoop.scheduleLatest("k", sibling, "update");
      });
      clock.frames(3);

      expect(sibling).not.toHaveBeenCalled();
      expect(frameLoop.hasPending()).toBe(false);
      expect(clock.pendingFrames).toBe(0);
    }
  });
});

describe("createTilingFrameLoop: keyed entries", () => {
  /** The loop's internal map, caught as it stores its first key. */
  function trackedKeys(frameLoop: TilingFrameLoop): Map<unknown, unknown> {
    const probe: string = "probe-key";
    const setSpy = jest.spyOn(Map.prototype, "set");
    try {
      frameLoop.scheduleLatest(probe, () => {});
      const call: number = setSpy.mock.calls.findIndex(([key]) => key === probe);
      expect(call).toBeGreaterThanOrEqual(0);
      return setSpy.mock.contexts[call] as Map<unknown, unknown>;
    } finally {
      setSpy.mockRestore();
      frameLoop.cancelLatest(probe);
    }
  }

  it("forgets a key once it is delivered, flushed, or cancelled", () => {
    const clock: FakeClock = createFakeClock();
    const frameLoop: TilingFrameLoop = createTilingFrameLoop(clock);
    const keys: Map<unknown, unknown> = trackedKeys(frameLoop);
    expect(keys.size).toBe(0);

    const scheduleMany = (): void => {
      for (let pane: number = 0; pane < 20; pane += 1) frameLoop.scheduleLatest(`pane-${pane}`, () => {});
      expect(keys.size).toBe(20);
    };
    const settles: ReadonlyArray<() => void> = [
      () => clock.frame(),
      () => frameLoop.endTouchLongPress(),
      () => frameLoop.endDragPointerUp(),
      () => frameLoop.cancelAll(),
      () => frameLoop.dispose(),
    ];
    for (const settle of settles.slice(0, -1)) {
      scheduleMany();
      settle();
      expect(keys.size).toBe(0);
    }

    scheduleMany();
    for (let pane: number = 0; pane < 20; pane += 1) {
      if (pane % 3 === 0) frameLoop.cancelLatest(`pane-${pane}`);
      else if (pane % 3 === 1) frameLoop.endDragPointerUp(`pane-${pane}`);
      else frameLoop.flush(`pane-${pane}`);
    }
    expect(keys.size).toBe(0);

    scheduleMany();
    settles.at(-1)?.();
    expect(keys.size).toBe(0);
  });
});
