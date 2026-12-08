/**
 * The second path of the renderer: a split drawn at another box than the layout's, or before the viewport is
 * measured, is decided alone by placement's `decideSplit` from its stored ratio and its sides
 * (`drawnSplitDecision`). The sides it passes carry no `least`. Placement reads `least` in exactly one step, the fixed
 * length that is not kept; every other step (no room, kept, ratio, squeezed) never does. So the second path reads no
 * least size by nature wherever it lands off the fixed step, and this file proves it, and that the one step that does
 * read it would differ (so the claim is not vacuous).
 */
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { decideSplit, type SplitDecision, type SplitSide } from "@n-uf/placement/tiling";
import { drawnSplitDecision, drawnSplitsDecidedAlone, resetDrawnSplitsDecidedAlone } from "../engine/leaf-geometry";

/** A small seeded generator (mulberry32), so every run draws the same sides. */
function seeded(seed: number): () => number {
  let state: number = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t: number = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Case {
  readonly extent: number;
  readonly gutter: number;
  readonly ratio: number | undefined;
  readonly a: SplitSide;
  readonly b: SplitSide;
}

/** Splits over every shape of side: needs or none, a net or not, fixed lengths kept or not, any extent from none to wide. */
function* cases(count: number): Generator<Case> {
  const r: () => number = seeded(2718);
  const side = (): SplitSide => {
    const out: { need?: number; net?: boolean; fixed?: { length: number; keep?: boolean } } = {};
    if (r() < 0.8) out.need = r() < 0.1 ? 0 : Math.round(r() * 300);
    if (r() < 0.2) out.net = false;
    if (r() < 0.45) out.fixed = { length: Math.round(20 + r() * 400), ...(r() < 0.4 ? { keep: true } : {}) };
    return out;
  };
  for (let index = 0; index < count; index += 1) {
    yield {
      extent: r() < 0.05 ? Math.round(r() * 10) : Math.round(r() * 1000),
      gutter: [0, 2, 8, 14, 22][Math.floor(r() * 5)]!,
      ratio: r() < 0.1 ? undefined : r(),
      a: side(),
      b: side(),
    };
  }
}

/** The same side as the layout would give it: with the least size it reads (at least the need). */
const withLeast = (side: SplitSide, extra: number): SplitSide => ({ ...side, least: (side.need ?? 0) + extra });

const same = (x: SplitDecision, y: SplitDecision): boolean =>
  x.step === y.step && x.divider === y.divider && Math.abs(x.a - y.a) < 1e-9 && Math.abs(x.b - y.b) < 1e-9 && Math.abs(x.ratio - y.ratio) < 1e-9;

describe("a split decided alone reads no least size, except on the fixed step", () => {
  it("every step but fixed is the same decision with or without the sides' least sizes; the fixed step is not", () => {
    const r: () => number = seeded(99);
    const seen: Record<string, number> = { "no-room": 0, kept: 0, fixed: 0, ratio: 0, squeezed: 0 };
    let fixedThatDiffers = 0;
    let checked = 0;
    for (const c of cases(6000)) {
      const alone: SplitDecision = decideSplit(c.extent, c.gutter, c.ratio, c.a, c.b);
      const withLeasts: SplitDecision = decideSplit(c.extent, c.gutter, c.ratio, withLeast(c.a, Math.round(r() * 250)), withLeast(c.b, Math.round(r() * 250)));
      seen[alone.step] = (seen[alone.step] ?? 0) + 1;
      checked++;
      // The step never depends on a least size.
      expect(withLeasts.step).toBe(alone.step);
      if (alone.step === "fixed") {
        if (!same(alone, withLeasts)) fixedThatDiffers++;
      } else {
        expect(same(alone, withLeasts)).toBe(true);
      }
    }
    // Every step is met, and on the fixed step the least size does change the decision (the control: a read that matters).
    expect(checked).toBe(6000);
    for (const step of ["no-room", "kept", "ratio", "squeezed"]) expect(seen[step]).toBeGreaterThan(30);
    expect(seen.fixed).toBeGreaterThan(500);
    expect(fixedThatDiffers).toBeGreaterThan(100);
  });

  it("a least size only the fixed step reads: one case, by hand", () => {
    // A 400 px pane pinned at 300, its sibling needing 50 and holding at least 150: the pin yields to the sibling's least.
    const a: SplitSide = { need: 50, fixed: { length: 300 } };
    const b: SplitSide = { need: 50 };
    const alone: SplitDecision = decideSplit(400, 0, 0.5, a, b);
    const read: SplitDecision = decideSplit(400, 0, 0.5, a, { ...b, least: 150 });
    expect(alone.step).toBe("fixed");
    expect(alone.a).toBe(300);
    expect(read.a).toBe(250);
  });
});

describe("drawnSplitDecision", () => {
  let errors: jest.SpiedFunction<typeof console.error>;
  beforeEach((): void => {
    resetDrawnSplitsDecidedAlone();
    errors = jest.spyOn(console, "error").mockImplementation((): void => undefined);
  });
  afterEach((): void => {
    errors.mockRestore();
  });

  const fixedSplit = {
    extentPx: 400,
    gutterPx: 0,
    storedRatio: 0.5,
    measured: true,
    shown: true,
    onMaximizePath: false,
    a: { need: 50, fixed: { length: 300 } },
    b: { need: 50 },
  } as const;

  it("takes the layout's decision where it fills the box, with no second decision", () => {
    const laid: SplitDecision = { a: 250, b: 150, ratio: 0.625, step: "fixed", divider: false };
    const out = drawnSplitDecision({ ...fixedSplit, splitId: "t-layout", laid });
    expect(out).toEqual({ decision: laid, source: "layout", readsLeast: false });
    expect(drawnSplitsDecidedAlone()).toEqual({});
  });

  it("counts a split on the way to the maximized pane apart and does not flag it: it draws no sides of its own, its sides are sized at rest", () => {
    // A pinned split whose layout box (250 + 150 and a gutter of 22: 422) is not the rest box it is sized in (500).
    const laid: SplitDecision = { a: 250, b: 150, ratio: 0.625, step: "fixed", divider: false };
    const onPath = drawnSplitDecision({ ...fixedSplit, splitId: "t-path", laid, extentPx: 500, gutterPx: 22, onMaximizePath: true });
    expect(onPath.source).toBe("alone");
    expect(errors).not.toHaveBeenCalled();
    // The same split not on that path is seen: flagged.
    drawnSplitDecision({ ...fixedSplit, splitId: "t-path-off", laid, extentPx: 500, gutterPx: 22 });
    expect(errors).toHaveBeenCalledTimes(1);
    expect(drawnSplitsDecidedAlone()).toEqual({ "maximize path fixed": 1, fixed: 1 });
  });

  it("takes a layout's decision with no room or two kept lengths at any box: they do not depend on it", () => {
    for (const step of ["no-room", "kept"] as const) {
      const laid: SplitDecision = { a: 10, b: 10, ratio: 0.5, step, divider: false };
      expect(drawnSplitDecision({ ...fixedSplit, splitId: `t-${step}`, laid }).source).toBe("layout");
    }
  });

  it("decides a split alone where the layout's box is not this one, and says so for one that is seen on a fixed length", () => {
    const laid: SplitDecision = { a: 100, b: 100, ratio: 0.5, step: "fixed", divider: false };
    const out = drawnSplitDecision({ ...fixedSplit, splitId: "t-seen", laid });
    expect(out.source).toBe("alone");
    expect(out.decision).toEqual(decideSplit(400, 0, 0.5, fixedSplit.a, fixedSplit.b));
    expect(out.readsLeast).toBe(true);
    expect(errors).toHaveBeenCalledTimes(1);
    expect(String(errors.mock.calls[0]?.[0])).toContain('split "t-seen" is decided alone on a fixed length');
    // Once per split.
    drawnSplitDecision({ ...fixedSplit, splitId: "t-seen", laid });
    expect(errors).toHaveBeenCalledTimes(1);
    expect(drawnSplitsDecidedAlone()).toEqual({ fixed: 2 });
  });

  it("counts a split in a subtree that is not seen, or before the viewport is measured, apart and does not flag it", () => {
    drawnSplitDecision({ ...fixedSplit, splitId: "t-hidden", laid: undefined, shown: false });
    const unmeasured = drawnSplitDecision({ ...fixedSplit, splitId: "t-unmeasured", laid: undefined, measured: false });
    expect(unmeasured.decision.step).toBe("ratio");
    expect(unmeasured.readsLeast).toBe(false);
    expect(errors).not.toHaveBeenCalled();
    expect(drawnSplitsDecidedAlone()).toEqual({ "hidden fixed": 1, "unmeasured ratio": 1 });
  });

  it("a split decided alone off the fixed step reads no least size and is not flagged", () => {
    const squeezed = drawnSplitDecision({ ...fixedSplit, splitId: "t-squeezed", laid: undefined, extentPx: 60 });
    expect(squeezed.decision.step).toBe("squeezed");
    const kept = drawnSplitDecision({ ...fixedSplit, splitId: "t-kept", laid: undefined, a: { fixed: { length: 100, keep: true } }, b: { fixed: { length: 100, keep: true } } });
    expect(kept.decision.step).toBe("kept");
    const ratio = drawnSplitDecision({ ...fixedSplit, splitId: "t-ratio", laid: undefined, a: { need: 50 }, b: { need: 50 } });
    expect(ratio.decision.step).toBe("ratio");
    const noRoom = drawnSplitDecision({ ...fixedSplit, splitId: "t-no-room", laid: undefined, extentPx: 4, gutterPx: 8 });
    expect(noRoom.decision.step).toBe("no-room");
    for (const out of [squeezed, kept, ratio, noRoom]) expect(out.readsLeast).toBe(false);
    expect(errors).not.toHaveBeenCalled();
    expect(drawnSplitsDecidedAlone()).toEqual({ squeezed: 1, kept: 1, ratio: 1, "no-room": 1 });
  });
});
