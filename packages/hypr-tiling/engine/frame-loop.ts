import {
  createFrameCoalescer,
  createFrameLoop,
  type ClockPort,
  type FrameCoalescer,
  type FrameLoop,
  type FrameLoopOptions,
  type FrameSource,
} from "@n-uf/motion/clock";
import type { SchedulerPort } from "./scheduler-port";

/** Ordered phases of a single frame, matching `@n-uf/motion/clock`. */
export type TilingFramePhase = "input" | "update" | "layout" | "write";

/** Clock capability accepted by {@link createTilingFrameLoop}. */
export type TilingFrameClock = ClockPort | SchedulerPort;

/** Configuration for {@link createTilingFrameLoop}. */
export interface TilingFrameLoopOptions {
  readonly clock: TilingFrameClock;
  readonly budget?: FrameLoopOptions["budget"];
  readonly frameInterval?: FrameLoopOptions["frameInterval"];
  readonly maxDelta?: FrameLoopOptions["maxDelta"];
  readonly maxRounds?: FrameLoopOptions["maxRounds"];
  readonly onError?: FrameLoopOptions["onError"];
}

/**
 * Unified frame, timer, and keyed coalescer backed by one `@n-uf/motion/clock`
 * {@link FrameLoop}. `endDragPointerUp()` cancels pending coalesced frames
 * without flushing (so release commits what the last painted frame showed);
 * `endTouchLongPress()` / `flush()` flushes synchronously for touch long-press only.
 */
export interface TilingFrameLoop {
  /**
   * The underlying loop. Work scheduled directly on it is not tracked here:
   * `hasPending()` does not report it and `cancelAll()` leaves it queued; only
   * `dispose()` drops it.
   */
  readonly loop: FrameLoop;
  readonly disposed: boolean;
  now(): number;
  /**
   * Run `callback` once in `phase`. Called during a frame, it joins that frame
   * while `phase` is running or still ahead; use
   * {@link TilingFrameLoop.asSchedulerPort} for work that must wait for the next.
   */
  scheduleFrame(callback: () => void, phase?: TilingFramePhase): number;
  cancelFrame(handle: number): void;
  setTimer(callback: () => void, ms: number): number;
  clearTimer(handle: number): void;
  /**
   * Run the latest `fn` given for `key` once in `phase`. A key scheduled again
   * from its own delivery, or for the phase that is running, waits for the next
   * clock frame and runs at its start, ahead of the loop's phases.
   */
  scheduleLatest(key: string, fn: () => void, phase?: TilingFramePhase): void;
  cancelLatest(key: string): void;
  /** Synchronously flush a pending coalesced key (touch long-press ONLY). */
  flush(key: string): boolean;
  /** Drag pointerup: cancel pending coalesced frame(s) WITHOUT flushing. */
  endDragPointerUp(key?: string): void;
  /** Touch long-press: flush pending coalesced frame(s) synchronously before end. */
  endTouchLongPress(key?: string): boolean;
  hasPending(key?: string): boolean;
  /**
   * Cancel every frame, timer and coalesced key scheduled through this object,
   * and keep it usable. Work scheduled directly on {@link TilingFrameLoop.loop}
   * is not tracked, so it stays queued; only `dispose()` drops it.
   */
  cancelAll(): void;
  dispose(): void;
  /**
   * This loop as a {@link SchedulerPort}. As with `requestAnimationFrame`, a
   * callback requested during a frame runs on the next one, at its start.
   */
  asSchedulerPort(): SchedulerPort;
}

/** A key waiting for delivery; the entry goes away once it is delivered or cancelled. */
interface KeyedCoalescer {
  readonly phase: TilingFramePhase;
  /** Waiting on its own clock frame instead of a phase of the loop. */
  readonly deferred: boolean;
  readonly coalescer: FrameCoalescer<() => void>;
}

function isLoopOptions(
  input: TilingFrameClock | TilingFrameLoopOptions,
): input is TilingFrameLoopOptions {
  return "clock" in input;
}

/** Create a unified {@link TilingFrameLoop} on `@n-uf/motion/clock`. */
export function createTilingFrameLoop(
  clockOrOptions: TilingFrameClock | TilingFrameLoopOptions,
): TilingFrameLoop {
  const options: TilingFrameLoopOptions = isLoopOptions(clockOrOptions)
    ? clockOrOptions
    : { clock: clockOrOptions };
  const clock: ClockPort = options.clock;
  const loop: FrameLoop = createFrameLoop({
    clock,
    budget: options.budget,
    frameInterval: options.frameInterval,
    maxDelta: options.maxDelta,
    maxRounds: options.maxRounds,
    onError: options.onError,
  });

  const phaseSources: Record<TilingFramePhase, FrameSource> = {
    input: loop.frames("input"),
    update: loop.frames("update"),
    layout: loop.frames("layout"),
    write: loop.frames("write"),
  };

  let nextFrameHandle: number = 1;
  let isDisposed: boolean = false;
  let isRunningDeferred: boolean = false;
  const pendingFrames: Map<number, () => void> = new Map<number, () => void>();
  const pendingTimers: Set<number> = new Set<number>();
  const deferredHandles: Set<number> = new Set<number>();
  const coalescers: Map<string, KeyedCoalescer> = new Map<string, KeyedCoalescer>();
  const deliveringKeys: Set<string> = new Set<string>();

  /**
   * Frames taken straight from the clock, for work requested while a frame runs:
   * the loop would drain it again within that same frame. `phase` only labels a
   * thrown error for `onError`.
   */
  const deferredSource = (phase: TilingFramePhase): FrameSource => ({
    requestFrame: (callback: () => void): number => {
      const handle: number = clock.requestFrame((): void => {
        // Cancelled by an earlier callback of this same clock frame.
        if (!deferredHandles.delete(handle)) return;
        isRunningDeferred = true;
        try {
          callback();
        } catch (error) {
          if (options.onError == null) throw error;
          options.onError(error, phase);
        } finally {
          isRunningDeferred = false;
        }
      });
      deferredHandles.add(handle);
      return handle;
    },
    cancelFrame: (handle: number): void => {
      if (deferredHandles.delete(handle)) clock.cancelFrame(handle);
    },
  });

  const deliverLatest = (key: string, run: () => void): void => {
    coalescers.delete(key);
    const isNested: boolean = deliveringKeys.has(key);
    deliveringKeys.add(key);
    try {
      run();
    } finally {
      if (!isNested) deliveringKeys.delete(key);
    }
  };

  /** Whether the loop could run `key` a second time in the frame that is running. */
  const wouldRepeatInFrame = (key: string, phase: TilingFramePhase): boolean =>
    isRunningDeferred || (loop.phase !== null && (loop.phase === phase || deliveringKeys.has(key)));

  const getCoalescer = (key: string, phase: TilingFramePhase): FrameCoalescer<() => void> => {
    const existing: KeyedCoalescer | undefined = coalescers.get(key);
    // A deferred key keeps its clock frame whatever the phase: moving it back to the loop could run it in this frame.
    if (existing != null && (existing.deferred || existing.phase === phase)) return existing.coalescer;
    existing?.coalescer.cancel();
    const deferred: boolean = wouldRepeatInFrame(key, phase);
    const created: FrameCoalescer<() => void> = createFrameCoalescer<() => void>(
      (run: () => void): void => deliverLatest(key, run),
      deferred ? deferredSource(phase) : phaseSources[phase],
    );
    coalescers.set(key, { phase, deferred, coalescer: created });
    return created;
  };

  const requestTracked = (callback: () => void, source: FrameSource): number => {
    if (isDisposed) return 0;
    const handle: number = nextFrameHandle++;
    const sourceHandle: number = source.requestFrame((): void => {
      pendingFrames.delete(handle);
      callback();
    });
    pendingFrames.set(handle, (): void => source.cancelFrame(sourceHandle));
    return handle;
  };

  const scheduleFrame = (callback: () => void, phase: TilingFramePhase = "update"): number =>
    requestTracked(callback, phaseSources[phase]);

  const requestNextFrame = (callback: () => void): number =>
    requestTracked(
      callback,
      loop.phase !== null || isRunningDeferred ? deferredSource("update") : phaseSources.update,
    );

  const cancelFrame =(handle: number): void => {
    const cancel: (() => void) | undefined = pendingFrames.get(handle);
    if (cancel == null) return;
    pendingFrames.delete(handle);
    cancel();
  };

  const setTimer = (callback: () => void, ms: number): number => {
    if (isDisposed) return 0;
    let handle: number = 0;
    handle = clock.setTimer((): void => {
      pendingTimers.delete(handle);
      callback();
    }, ms);
    pendingTimers.add(handle);
    return handle;
  };

  const clearTimer = (handle: number): void => {
    if (pendingTimers.delete(handle)) clock.clearTimer(handle);
  };

  const scheduleLatest = (key: string, fn: () => void, phase: TilingFramePhase = "input"): void => {
    if (!isDisposed) getCoalescer(key, phase).schedule(fn);
  };

  const cancelLatest = (key: string): void => {
    coalescers.get(key)?.coalescer.cancel();
    coalescers.delete(key);
  };

  const cancelEveryLatest = (): void => {
    for (const entry of coalescers.values()) entry.coalescer.cancel();
    coalescers.clear();
  };

  const flush = (key: string): boolean =>
    isDisposed ? false : (coalescers.get(key)?.coalescer.flush() ?? false);

  const endDragPointerUp = (key?: string): void => {
    if (key !== undefined) cancelLatest(key);
    else cancelEveryLatest();
  };

  const endTouchLongPress = (key?: string): boolean => {
    if (isDisposed) return false;
    if (key !== undefined) return flush(key);
    let flushed: boolean = false;
    for (const entry of [...coalescers.values()]) {
      if (entry.coalescer.flush()) flushed = true;
    }
    return flushed;
  };

  const hasPending = (key?: string): boolean =>
    key !== undefined
      ? coalescers.has(key)
      : pendingFrames.size > 0 || pendingTimers.size > 0 || coalescers.size > 0;

  const cancelAll = (): void => {
    cancelEveryLatest();
    const frameCancels: ReadonlyArray<() => void> = [...pendingFrames.values()];
    pendingFrames.clear();
    for (const cancel of frameCancels) cancel();
    const timerHandles: ReadonlyArray<number> = [...pendingTimers];
    pendingTimers.clear();
    for (const handle of timerHandles) clock.clearTimer(handle);
  };

  const dispose = (): void => {
    if (isDisposed) return;
    isDisposed = true;
    cancelAll();
    loop.dispose();
  };

  const asSchedulerPort = (): SchedulerPort => ({
    requestFrame: requestNextFrame,
    cancelFrame,
    setTimer,
    clearTimer,
    now: (): number => clock.now(),
  });

  return {
    loop,
    get disposed(): boolean {
      return isDisposed;
    },
    now: (): number => clock.now(),
    scheduleFrame,
    cancelFrame,
    setTimer,
    clearTimer,
    scheduleLatest,
    cancelLatest,
    flush,
    endDragPointerUp,
    endTouchLongPress,
    hasPending,
    cancelAll,
    dispose,
    asSchedulerPort,
  };
}
