/**
 * The machine is one: generated wheel and touch paths, replayed through the machine the swipe runs on (`@n-uf/motion`'s
 * paged swipe) with this library's numbers, leave the same trace (phase, target, outcome after every input and timer
 * tick) as the ones recorded from the workspace swipe's own machine before it was replaced:
 *
 * - `fixtures/swipe-machine-paths.json`: wheel runs with momentum and fingers fast and slow, on the defaults;
 * - `fixtures/swipe-machine-paths-more.json`: slow long drags and wheel runs that pass the commit share under the
 *   flick speed (commit by distance), wheel runs holding a modifier, a host's cancel and a drag's block mid-swipe, each
 *   under the defaults, an Alt modifier, and wrap with its own threshold and commit share.
 *
 * The finger rules that machine didn't have are off here: no rest-before-lift (`flickRestMs`) and no rubber band; the
 * paths hold no claimed starts or scrolls. The fixtures are the old machine's answers and are not rewritten from this one.
 */
import { describe, expect, it } from "@jest/globals";
import * as fs from "node:fs";
import * as path from "node:path";
import { NO_MODIFIERS, pagedSwipeDeadline, pagedSwipeReducer, PAGED_SWIPE_IDLE, type PagedSwipeInput, type PagedSwipeState } from "@n-uf/motion/gestures";
import { pagedSwipeConfigOf, TILING_SWIPE_DEFAULTS, type TilingSwipeConfig } from "../engine/swipe-config";
import {
  generateMoreSwipePaths,
  generateSwipePath,
  MORE_SWIPE_PATH_COUNT,
  replaySwipePath,
  SWIPE_PATH_CONFIGS,
  SWIPE_PATH_COUNT,
  type SwipePathInput,
  type SwipePathMachine,
  type SwipeTraceStep,
} from "./swipe-paths";

const FIXTURE: string = path.join(__dirname, "fixtures", "swipe-machine-paths.json");
const MORE_FIXTURE: string = path.join(__dirname, "fixtures", "swipe-machine-paths-more.json");

function machineUnderTest(overrides: Partial<TilingSwipeConfig> = {}): SwipePathMachine {
  const config = pagedSwipeConfigOf({ ...TILING_SWIPE_DEFAULTS, ...overrides, flickRestMs: Number.POSITIVE_INFINITY }, { band: false });
  let state: PagedSwipeState = PAGED_SWIPE_IDLE;
  const send = (event: PagedSwipeInput): void => {
    state = pagedSwipeReducer(state, event, config);
  };
  const step = (): SwipeTraceStep =>
    state.phase === "settling" ? { phase: state.phase, target: state.target, outcome: state.outcome } : { phase: state.phase, target: state.target };
  const toEvent = (event: SwipePathInput): PagedSwipeInput => {
    switch (event.kind) {
      case "context":
        return { type: "context", hasPrev: event.hasPrev, hasNext: event.hasNext, size: event.size };
      case "wheel":
        return { type: "wheel", dx: event.dx, dy: event.dy, t: event.t, modifiers: { ...NO_MODIFIERS, ctrl: event.ctrl, meta: event.meta === true, alt: event.alt === true }, canScrollFurther: event.canScrollFurther };
      case "touch-start":
        return { type: "touch-start", x: event.x, y: event.y, t: event.t };
      case "touch-move":
        return { type: "touch-move", x: event.x, y: event.y, t: event.t, canScrollFurther: event.canScrollFurther };
      case "touch-end":
        return { type: "touch-end", t: event.t };
      case "cancel":
        return { type: "cancel" };
      case "block":
        return { type: "block", on: event.on };
    }
  };
  return {
    input: (event: SwipePathInput): SwipeTraceStep => {
      send(toEvent(event));
      return step();
    },
    due: (): number | null => pagedSwipeDeadline(state, config)?.at ?? null,
    tick: (t: number): SwipeTraceStep => {
      send({ type: "tick", t });
      return step();
    },
    settling: (): boolean => state.phase === "settling",
    settled: (): void => send({ type: "settled" }),
  };
}

const token = (s: SwipeTraceStep): string => `${s.phase[0]}${s.target === null ? "-" : s.target[0]}${s.outcome === undefined ? "" : s.outcome[0]}`;

/** A trace as one short string: per step the phase's initial, the target's (or `-`), and a settle's outcome's. */
const encode = (trace: readonly SwipeTraceStep[]): string => trace.map(token).join(" ");

/** The same, with a run of one step written once with its count (`tn*12`), as the second fixture stores it. */
const encodeRuns = (trace: readonly SwipeTraceStep[]): string => {
  const tokens = trace.map(token);
  const runs: string[] = [];
  for (let i = 0; i < tokens.length; ) {
    let j = i;
    while (j < tokens.length && tokens[j] === tokens[i]) j += 1;
    runs.push(j - i > 1 ? `${tokens[i]}*${j - i}` : tokens[i]);
    i = j;
  }
  return runs.join(" ");
};

describe("the workspace swipe's machine on generated paths", () => {
  const traces: SwipeTraceStep[][] = [];
  for (let seed = 1; seed <= SWIPE_PATH_COUNT; seed += 1) traces.push(replaySwipePath(generateSwipePath(seed), machineUnderTest()));

  it("leaves the recorded trace on every path", () => {
    const recorded = JSON.parse(fs.readFileSync(FIXTURE, "utf8")) as string[];
    expect(recorded).toHaveLength(SWIPE_PATH_COUNT);
    for (let index = 0; index < SWIPE_PATH_COUNT; index += 1) expect({ seed: index + 1, trace: encode(traces[index]) }).toEqual({ seed: index + 1, trace: recorded[index] });
  });

  it("the paths reach every phase, both targets and both outcomes", () => {
    const steps = traces.flat();
    for (const phase of ["idle", "armed", "tracking", "settling", "lockout"]) expect(steps.some((s) => s.phase === phase)).toBe(true);
    for (const target of ["prev", "next"]) expect(steps.some((s) => s.target === target)).toBe(true);
    for (const outcome of ["commit", "cancel"]) expect(steps.some((s) => s.outcome === outcome)).toBe(true);
  });
});

describe("the workspace swipe's machine on slow paths, modifiers, cancels and blocks, under three configs", () => {
  const recorded = JSON.parse(fs.readFileSync(MORE_FIXTURE, "utf8")) as Record<string, string[]>;
  const runAll = (overrides: Partial<TilingSwipeConfig>): string[] =>
    Array.from({ length: MORE_SWIPE_PATH_COUNT }, (_unused: unknown, index: number): string => encodeRuns(replaySwipePath(generateMoreSwipePaths(index + 1), machineUnderTest(overrides))));

  it.each(Object.keys(SWIPE_PATH_CONFIGS))("%s: leaves the recorded trace on every path", (name: string) => {
    const traces = runAll(SWIPE_PATH_CONFIGS[name]);
    expect(recorded[name]).toHaveLength(MORE_SWIPE_PATH_COUNT);
    for (let index = 0; index < MORE_SWIPE_PATH_COUNT; index += 1) expect({ seed: index + 1, trace: traces[index] }).toEqual({ seed: index + 1, trace: recorded[name][index] });
  });

  it("pins a commit by distance: another commit share leaves other traces", () => {
    for (const commitFraction of [0.2, 0.3, 0.4, 0.6, 0.99]) {
      const traces = runAll({ commitFraction });
      const differing = traces.filter((trace: string, index: number): boolean => trace !== recorded.default[index]).length;
      expect({ commitFraction, differing: differing > 0 }).toEqual({ commitFraction, differing: true });
    }
  });
});
