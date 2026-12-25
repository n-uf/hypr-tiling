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
  readonly loop: FrameLoop;
  readonly disposed: boolean;
  now(): number;
  scheduleFrame(callback: () => void, phase?: TilingFramePhase): number;
  cancelFrame(handle: number): void;
  setTimer(callback: () => void, ms: number): number;
  clearTimer(handle: number): void;
  scheduleLatest(key: string, fn: () => void, phase?: TilingFramePhase): void;
  cancelLatest(key: string): void;
  /** Synchronously flush a pending coalesced key (touch long-press ONLY). */
  flush(key: string): boolean;
  /** Drag pointerup: cancel pending coalesced frame(s) WITHOUT flushing. */
  endDragPointerUp(key?: string): void;
  /** Touch long-press: flush pending coalesced frame(s) synchronously before end. */
  endTouchLongPress(key?: string): boolean;
  hasPending(key?: string): boolean;
  cancelAll(): void;
  dispose(): void;
  asSchedulerPort(): SchedulerPort;
}

interface KeyedCoalescer {
  readonly phase: TilingFramePhase;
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
  const pendingFrames: Map<number, () => void> = new Map<number, () => void>();
  const pendingTimers: Set<number> = new Set<number>();
  const coalescers: Map<string, KeyedCoalescer> = new Map<string, KeyedCoalescer>();

  const getCoalescer = (key: string, phase: TilingFramePhase): FrameCoalescer<() => void> => {
    const existing: KeyedCoalescer | undefined = coalescers.get(key);
    if (existing != null && existing.phase === phase) return existing.coalescer;
    existing?.coalescer.cancel();
    const created: FrameCoalescer<() => void> = createFrameCoalescer<() => void>(
      (run: () => void): void => run(),
      phaseSources[phase],
    );
    coalescers.set(key, { phase, coalescer: created });
    return created;
  };

  const scheduleFrame = (callback: () => void, phase: TilingFramePhase = "update"): number => {
    if (isDisposed) return 0;
    const handle: number = nextFrameHandle++;
    const source: FrameSource = phaseSources[phase];
    const sourceHandle: number = source.requestFrame((): void => {
      pendingFrames.delete(handle);
      callback();
    });
    pendingFrames.set(handle, (): void => source.cancelFrame(sourceHandle));
    return handle;
  };

  const cancelFrame = (handle: number): void => {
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
  };

  const flush = (key: string): boolean =>
    isDisposed ? false : (coalescers.get(key)?.coalescer.flush() ?? false);

  const endDragPointerUp = (key?: string): void => {
    if (key !== undefined) {
      cancelLatest(key);
      return;
    }
    for (const entry of coalescers.values()) entry.coalescer.cancel();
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

  const hasPending = (key?: string): boolean => {
    if (key !== undefined) return coalescers.get(key)?.coalescer.pending ?? false;
    if (pendingFrames.size > 0 || pendingTimers.size > 0) return true;
    for (const entry of coalescers.values()) {
      if (entry.coalescer.pending) return true;
    }
    return false;
  };

  const cancelAll = (): void => {
    for (const entry of coalescers.values()) entry.coalescer.cancel();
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
    coalescers.clear();
    loop.dispose();
  };

  const asSchedulerPort = (): SchedulerPort => ({
    requestFrame: (callback: () => void): number => scheduleFrame(callback, "update"),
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
