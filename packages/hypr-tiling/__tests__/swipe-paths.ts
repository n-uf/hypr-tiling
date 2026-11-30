/**
 * Generated wheel and touch paths for the workspace swipe, in a neutral form, and the trace a machine leaves on them
 * (phase, target and outcome after every input). The swipe-machine parity test replays them through the machine the
 * renderer runs and compares the trace with the one recorded in `fixtures/swipe-machine-paths.json`.
 */

/** One input of a path. Times are ms; `dx` / `dy` are wheel deltas in px; `x` / `y` a finger's client position. */
export type SwipePathInput =
  | { readonly kind: "context"; readonly hasPrev: boolean; readonly hasNext: boolean; readonly size: number }
  | { readonly kind: "wheel"; readonly dx: number; readonly dy: number; readonly t: number; readonly ctrl: boolean; readonly canScrollFurther: boolean; readonly meta?: boolean; readonly alt?: boolean }
  | { readonly kind: "touch-start"; readonly x: number; readonly y: number; readonly t: number }
  | { readonly kind: "touch-move"; readonly x: number; readonly y: number; readonly t: number; readonly canScrollFurther: boolean }
  | { readonly kind: "touch-end"; readonly t: number }
  /** The host stops the swipe (it went away mid-gesture). */
  | { readonly kind: "cancel" }
  /** A pane drag starts or ends. */
  | { readonly kind: "block"; readonly on: boolean };

/** The configs the second fixture runs every path under, in the library's own field names (over the defaults). */
export const SWIPE_PATH_CONFIGS: Readonly<Record<string, { readonly modifier?: "alt"; readonly wrap?: boolean; readonly thresholdPx?: number; readonly commitFraction?: number }>> = {
  default: {},
  alt: { modifier: "alt" },
  wrap: { wrap: true, thresholdPx: 10, commitFraction: 0.5 },
};

/** The trace after one input: its phase, target and (while settling) outcome. */
export interface SwipeTraceStep {
  readonly phase: string;
  readonly target: string | null;
  readonly outcome?: string;
}

/** A machine the runner drives: one input or a timer tick in, the trace step out; `settled` ends a settle. */
export interface SwipePathMachine {
  /** Feed one input; returns the step after it. */
  input(event: SwipePathInput): SwipeTraceStep;
  /** The clock time of the next timer tick the state wants, or null. */
  due(): number | null;
  /** Fire the timer tick at `t`; returns the step after it. */
  tick(t: number): SwipeTraceStep;
  /** Whether it is settling (the runner then sends `settled` at once, as a host with no transition does). */
  settling(): boolean;
  settled(): void;
}

/** Replay `path` through `machine`: due ticks fire (and are traced) before each input and after the last; a settle ends at once. */
export function replaySwipePath(path: readonly SwipePathInput[], machine: SwipePathMachine): SwipeTraceStep[] {
  const trace: SwipeTraceStep[] = [];
  const fireDue = (until: number): void => {
    for (let due = machine.due(); due !== null && due <= until; due = machine.due()) {
      trace.push(machine.tick(due));
      if (machine.settling()) machine.settled();
    }
  };
  let last = 0;
  for (const event of path) {
    if ("t" in event) {
      fireDue(event.t);
      last = event.t;
    }
    trace.push(machine.input(event));
    if (machine.settling()) machine.settled();
  }
  fireDue(last + 10_000);
  return trace;
}

/** A small seeded generator. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Round to a quarter px / ms, so recorded paths replay with no floating-point drift from the generator. */
const q = (value: number): number => Math.round(value * 4) / 4;

/**
 * One generated path: a context, then 1 to 4 gestures, each a wheel run (a trackpad's two-finger scroll, with
 * momentum) or a finger's swipe, with gaps between them that may fall inside a lockout or a wheel run's idle time.
 */
export function generateSwipePath(seed: number): SwipePathInput[] {
  const random = rng(seed);
  const path: SwipePathInput[] = [{ kind: "context", hasPrev: random() < 0.7, hasNext: random() < 0.7, size: 400 + Math.floor(random() * 3) * 200 }];
  let t = 1000;
  const gestures = 1 + Math.floor(random() * 4);
  for (let g = 0; g < gestures; g += 1) {
    if (random() < 0.5) {
      const samples = 2 + Math.floor(random() * 25);
      const dir = random() < 0.5 ? -1 : 1;
      const speed = 2 + random() * 40;
      for (let i = 0; i < samples; i += 1) {
        t = q(t + 4 + random() * 20);
        const decay = Math.max(0.05, 1 - i / samples);
        path.push({ kind: "wheel", dx: q(dir * speed * decay * (0.6 + random() * 0.8)), dy: q((random() - 0.5) * speed * 0.6), t, ctrl: random() < 0.03, canScrollFurther: random() < 0.05 });
      }
    } else {
      let x = q(50 + random() * 300);
      let y = q(100 + random() * 500);
      path.push({ kind: "touch-start", x, y, t });
      const moves = 1 + Math.floor(random() * 15);
      const dir = random() < 0.5 ? -1 : 1;
      // Slow drags and fast flicks alike.
      const reach = 4 + random() * random() * 50;
      for (let i = 0; i < moves; i += 1) {
        t = q(t + 4 + random() * 24);
        x = q(x + dir * random() * reach + (random() - 0.5) * 20);
        y = q(y + (random() - 0.5) * 30);
        path.push({ kind: "touch-move", x, y, t, canScrollFurther: random() < 0.05 });
      }
      t = q(t + (random() < 0.8 ? 2 + random() * 40 : 120 + random() * 100));
      path.push({ kind: "touch-end", t });
    }
    t = q(t + random() * 600);
  }
  return path;
}

/** The number of generated paths the parity fixture holds. */
export const SWIPE_PATH_COUNT = 600;

/**
 * More paths, for the second fixture: slow long drags and wheel runs that travel past the commit share under the
 * flick speed (so a commit by distance is pinned), wheel runs holding Alt or Meta, a host's cancel and a pane drag's
 * block in the middle of a finger's swipe.
 */
export function generateMoreSwipePaths(seed: number): SwipePathInput[] {
  const random = rng(seed * 7919 + 13);
  const size = 400 + Math.floor(random() * 3) * 200;
  const path: SwipePathInput[] = [{ kind: "context", hasPrev: random() < 0.75, hasNext: random() < 0.75, size }];
  let t = 1000;
  const gestures = 1 + Math.floor(random() * 3);
  for (let g = 0; g < gestures; g += 1) {
    const kind = random();
    const dir = random() < 0.5 ? -1 : 1;
    if (kind < 0.35) {
      // A slow wheel run: 2–7 px per 16 ms (well under 0.6 px/ms), far enough to pass the commit share or not.
      const samples = 20 + Math.floor(random() * 80);
      const meta = random() < 0.3;
      const alt = random() < 0.5;
      for (let i = 0; i < samples; i += 1) {
        t = q(t + 16);
        path.push({ kind: "wheel", dx: q(dir * (2 + random() * 5)), dy: q((random() - 0.5) * 2), t, ctrl: false, canScrollFurther: false, meta, alt });
      }
    } else {
      // A slow finger: 2–6 px per 16 ms, sometimes cancelled by the host or blocked by a drag on the way.
      let x = q(dir < 0 ? 350 + random() * 50 : 20 + random() * 50);
      const y = q(200 + random() * 300);
      path.push({ kind: "touch-start", x, y, t });
      const moves = 20 + Math.floor(random() * 70);
      const interrupt = random();
      const at = Math.floor(random() * moves);
      for (let i = 0; i < moves; i += 1) {
        t = q(t + 16);
        x = q(x + dir * (2 + random() * 4));
        path.push({ kind: "touch-move", x, y: q(y + (random() - 0.5) * 4), t, canScrollFurther: false });
        if (i === at && interrupt < 0.15) path.push({ kind: "cancel" });
        if (i === at && interrupt >= 0.15 && interrupt < 0.3) path.push({ kind: "block", on: true });
      }
      t = q(t + 2 + random() * 30);
      path.push({ kind: "touch-end", t });
      if (interrupt >= 0.15 && interrupt < 0.3) path.push({ kind: "block", on: false });
    }
    t = q(t + 200 + random() * 600);
  }
  return path;
}

/** The number of paths of the second fixture, run under each of {@link SWIPE_PATH_CONFIGS}. */
export const MORE_SWIPE_PATH_COUNT = 300;
