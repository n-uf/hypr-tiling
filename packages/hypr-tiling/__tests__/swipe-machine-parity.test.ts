/**
 * The machine is one: generated wheel and touch paths, replayed through the machine the swipe runs on (`@n-uf/motion`'s
 * paged swipe) with this library's numbers, leave the same trace (phase, target, outcome after every input and timer
 * tick) as the one recorded in `fixtures/swipe-machine-paths.json` from the workspace swipe's own machine before it was
 * replaced. The two finger rules that machine didn't have are off here: no rest-before-lift (`flickRestMs`) and no
 * rubber band; the paths hold no claimed starts, scrolls or cancels. `RECORD_SWIPE_PATHS=1` rewrites the fixture.
 */
import { describe, expect, it } from "@jest/globals";
import * as fs from "node:fs";
import * as path from "node:path";
import { NO_MODIFIERS, pagedSwipeDeadline, pagedSwipeReducer, PAGED_SWIPE_IDLE, type PagedSwipeInput, type PagedSwipeState } from "@n-uf/motion/gestures";
import { pagedSwipeConfigOf, TILING_SWIPE_DEFAULTS } from "../engine/swipe-config";
import { generateSwipePath, replaySwipePath, SWIPE_PATH_COUNT, type SwipePathInput, type SwipePathMachine, type SwipeTraceStep } from "./swipe-paths";

const FIXTURE: string = path.join(__dirname, "fixtures", "swipe-machine-paths.json");

function machineUnderTest(): SwipePathMachine {
  const config = pagedSwipeConfigOf({ ...TILING_SWIPE_DEFAULTS, flickRestMs: Number.POSITIVE_INFINITY }, { band: false });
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
        return { type: "wheel", dx: event.dx, dy: event.dy, t: event.t, modifiers: { ...NO_MODIFIERS, ctrl: event.ctrl }, canScrollFurther: event.canScrollFurther };
      case "touch-start":
        return { type: "touch-start", x: event.x, y: event.y, t: event.t };
      case "touch-move":
        return { type: "touch-move", x: event.x, y: event.y, t: event.t, canScrollFurther: event.canScrollFurther };
      case "touch-end":
        return { type: "touch-end", t: event.t };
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

/** A trace as one short string: per step the phase's initial, the target's (or `-`), and a settle's outcome's. */
const encode = (trace: readonly SwipeTraceStep[]): string =>
  trace.map((s) => `${s.phase[0]}${s.target === null ? "-" : s.target[0]}${s.outcome === undefined ? "" : s.outcome[0]}`).join(" ");

describe("the workspace swipe's machine on generated paths", () => {
  const traces: SwipeTraceStep[][] = [];
  for (let seed = 1; seed <= SWIPE_PATH_COUNT; seed += 1) traces.push(replaySwipePath(generateSwipePath(seed), machineUnderTest()));

  if (process.env.RECORD_SWIPE_PATHS === "1") {
    fs.mkdirSync(path.dirname(FIXTURE), { recursive: true });
    fs.writeFileSync(FIXTURE, `${JSON.stringify(traces.map(encode), null, 0).replace(/","/g, '",\n"')}\n`);
  }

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
