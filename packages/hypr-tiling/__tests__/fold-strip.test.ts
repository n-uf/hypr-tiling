/**
 * @jest-environment jsdom
 *
 * The fold strip (`react/fold-strip.ts`): a fold's turn while a finger drives it, the open side and the pane coming
 * in drawn from one settle value, handed to the flip on a commit. Driven here on plain elements with a fake clock, one
 * frame at a time.
 */
import { describe, expect, it } from "@jest/globals";
import { createFakeClock, createFrameLoop, createSettle, SETTLE_TEMPO, type FakeClock, type FrameLoop } from "@n-uf/motion";
import { checkMonotonic, checkNoOvershoot } from "@n-uf/motion/testing";
import { foldStripOffsets } from "../engine/fold-swipe";
import type { TilingFold } from "../engine/fold-plan";
import { flipSlideFrames, stripTaking } from "../react/fold-flip-capture";
import { isFoldTurnRunningOver } from "../react/fold-section-hold";
import { createFoldStrip, foldStripOf, stripReleaseVelocity, type FoldStrip, type FoldStripEnd } from "../react/fold-strip";
import { releaseSpeedPxPerS } from "../react/use-fold-swipe";
import { seeded } from "./golden/cases";

const BOX = { left: 36, top: 0, width: 319, height: 800 };

interface Stage {
  readonly section: HTMLElement;
  readonly outgoing: HTMLElement;
  readonly incoming: HTMLElement;
  readonly clock: FakeClock;
  readonly loop: FrameLoop;
  readonly ends: FoldStripEnd[];
  strip: FoldStrip;
}

function stage(startPx: number, reduced: boolean = false): Stage {
  const section = document.createElement("section");
  const outgoing = document.createElement("div");
  const incoming = document.createElement("div");
  incoming.style.display = "none";
  incoming.setAttribute("data-hpt-fold-incoming", "36 0 319 800");
  section.append(outgoing, incoming);
  document.body.append(section);
  const clock: FakeClock = createFakeClock();
  const loop: FrameLoop = createFrameLoop({ clock });
  const ends: FoldStripEnd[] = [];
  const strip: FoldStrip = createFoldStrip(
    {
      splitId: "root",
      section,
      outgoing,
      incoming,
      box: BOX,
      sign: 1,
      opens: "second",
      reducedMotion: (): boolean => reduced,
      onEnd: (how: FoldStripEnd): void => {
        ends.push(how);
      },
      loop,
    },
    startPx,
  );
  return { section, outgoing, incoming, clock, loop, ends, strip };
}

const px = (transform: string): number => (transform === "" ? 0 : Number(/translateX\((-?[\d.e+-]+)px\)/.exec(transform)?.[1]));

/** What the strip leaves on the page: every inline style and attribute it may write. */
function leftovers(s: Stage): string[] {
  return [
    s.incoming.style.cssText,
    s.outgoing.style.cssText,
    s.section.style.cssText,
    String(s.incoming.hasAttribute("inert")),
    String(s.incoming.getAttribute("aria-hidden")),
  ];
}
const CLEAN: string[] = ["display: none;", "", "", "false", "null"];

describe("the fold strip", () => {
  it("draws both panes from one offset, the incoming one at its open place and on top", () => {
    const s = stage(-24);
    expect(s.incoming.style.position).toBe("absolute");
    expect(s.incoming.style.left).toBe("36px");
    expect(s.incoming.style.width).toBe("319px");
    expect(s.incoming.style.zIndex).toBe("1");
    expect(s.incoming.hasAttribute("inert")).toBe(true);
    expect(s.incoming.getAttribute("aria-hidden")).toBe("true");
    expect(s.section.style.overflow).toBe("hidden");
    const r = seeded(59_100);
    for (let i = 0; i < 100; i += 1) {
      const d: number = -r() * 319;
      s.strip.track(d);
      const expected = foldStripOffsets(d, 1, 319);
      expect(px(s.outgoing.style.transform)).toBeCloseTo(expected.outgoingPx, 6);
      expect(px(s.incoming.style.transform)).toBeCloseTo(expected.incomingPx, 6);
    }
  });

  it("a commit settles to the end without passing it, then holds there until the flip takes it", () => {
    const s = stage(-120);
    s.strip.release("commit", -900);
    expect(isFoldTurnRunningOver(s.outgoing)).toBe(true);
    const samples: number[] = [-120];
    for (let i = 0; i < 60; i += 1) {
      s.clock.frame();
      samples.push(px(s.outgoing.style.transform));
    }
    const rect = (x: number) => ({ x, y: 0, width: 319, height: 800 });
    const drawn = samples.map((value, index) => ({ t: index * 16, rect: rect(value) }));
    expect(checkNoOvershoot(drawn, rect(-120), rect(-319)).failures).toEqual([]);
    expect(checkMonotonic(drawn, rect(-319)).failures).toEqual([]);
    for (const value of samples) {
      expect(value).toBeGreaterThanOrEqual(-319 - 1e-6);
      expect(value).toBeLessThanOrEqual(0);
    }
    // At rest at the end, not handed over yet: nothing is given back (no flash of the old pane).
    expect(s.ends).toEqual([]);
    expect(s.strip.phase).toBe("committing");
    expect(s.incoming.style.position).toBe("absolute");
    expect(px(s.incoming.style.transform)).toBeCloseTo(0, 1);
    // The flip takes it: the incoming pane is in the flow, the clone stands in for the open side.
    s.incoming.style.display = "";
    const clone = document.createElement("div");
    let removed = 0;
    expect(s.strip.adopt(clone, (): void => {
      removed += 1;
    })).toBe(true);
    expect(s.ends).toEqual(["commit"]);
    expect(removed).toBe(1);
    expect(s.incoming.style.cssText).toBe("");
    expect(s.outgoing.style.cssText).toBe("");
    expect(s.section.style.cssText).toBe("");
    expect(s.incoming.hasAttribute("inert")).toBe(false);
    expect(isFoldTurnRunningOver(s.outgoing)).toBe(false);
    expect(foldStripOf(s.section)).toBeUndefined();
  });

  it("handed over mid-settle, it draws the clone from the same value, no jump, and ends at rest", () => {
    const s = stage(-100);
    s.strip.release("commit", -400);
    s.clock.frames(2);
    const before: number = px(s.outgoing.style.transform);
    const beforeIncoming: number = px(s.incoming.style.transform);
    s.incoming.style.display = "";
    const clone = document.createElement("div");
    expect(s.strip.adopt(clone, (): void => undefined)).toBe(true);
    expect(px(clone.style.transform)).toBeCloseTo(before, 6);
    expect(px(s.incoming.style.transform)).toBeCloseTo(beforeIncoming, 6);
    expect(s.outgoing.style.transform).toBe("");
    s.clock.runUntilIdle();
    expect(s.ends).toEqual(["commit"]);
    expect(s.incoming.style.cssText).toBe("");
  });

  it("under reduced motion a commit is at the end at once and holds it until the flip takes it", () => {
    const s = stage(-80, true);
    s.strip.release("commit", -2000);
    expect(px(s.outgoing.style.transform)).toBeCloseTo(-319, 6);
    expect(px(s.incoming.style.transform)).toBeCloseTo(0, 6);
    expect(s.ends).toEqual([]);
    s.incoming.style.display = "";
    expect(s.strip.adopt(null, (): void => undefined)).toBe(true);
    expect(s.ends).toEqual(["commit"]);
    expect(s.incoming.style.cssText).toBe("");
    expect(s.outgoing.style.cssText).toBe("");
  });

  it("a cancel settles back to 0 and gives everything back; the folded side is hidden again", () => {
    const s = stage(-90);
    s.strip.release("cancel", 300);
    s.clock.runUntilIdle();
    expect(s.ends).toEqual(["cancel"]);
    expect(leftovers(s)).toEqual(CLEAN);
  });

  it("a commit that turns nothing settles back from where it is", () => {
    const s = stage(-150);
    s.strip.release("commit", -800);
    s.clock.frames(2);
    s.strip.revert();
    expect(s.strip.phase).toBe("cancelling");
    s.clock.runUntilIdle();
    expect(s.ends).toEqual(["cancel"]);
    expect(leftovers(s)).toEqual(CLEAN);
  });

  it("an abort gives everything back at once, in each phase before the hand-over; after it, it does nothing", () => {
    for (const before of ["tracking", "committing", "cancelling"] as const) {
      const s = stage(-60);
      if (before === "committing") s.strip.release("commit", 0);
      if (before === "cancelling") s.strip.release("cancel", 0);
      s.strip.abort();
      expect(s.ends).toEqual(["abort"]);
      expect(leftovers(s)).toEqual(CLEAN);
      expect(isFoldTurnRunningOver(s.outgoing)).toBe(false);
    }
    const s = stage(-60);
    s.strip.release("commit", 0);
    s.clock.frames(1);
    s.incoming.style.display = "";
    s.strip.adopt(document.createElement("div"), (): void => undefined);
    s.strip.abort();
    expect(s.strip.phase).toBe("adopted");
  });

  it("gives back a transform the browser reads back normalised (as a browser rounds a fractional px)", () => {
    // jsdom keeps strings as written; a browser does not. Make the panes' transforms read back rounded.
    const normalising = (element: HTMLElement): void => {
      let held: string = "";
      Object.defineProperty(element.style, "transform", {
        configurable: true,
        get: (): string => held,
        set: (value: string): void => {
          held = value.replace(/-?\d+\.\d+/g, (n: string): string => String(Math.round(Number(n) * 1000) / 1000));
        },
      });
    };
    for (const end of ["commit", "cancel"] as const) {
      const section = document.createElement("section");
      const outgoing = document.createElement("div");
      const incoming = document.createElement("div");
      incoming.style.display = "none";
      normalising(outgoing);
      normalising(incoming);
      section.append(outgoing, incoming);
      document.body.append(section);
      const clock: FakeClock = createFakeClock();
      const strip = createFoldStrip(
        {
          splitId: "root",
          section,
          outgoing,
          incoming,
          box: BOX,
          sign: 1,
          opens: "second",
          reducedMotion: (): boolean => false,
          onEnd: (): void => undefined,
          loop: createFrameLoop({ clock }),
        },
        -24,
      );
      strip.track(-159.54123456);
      expect(outgoing.style.transform).toBe("translateX(-159.541px)");
      strip.release(end, -300);
      clock.frames(2);
      if (end === "commit") {
        incoming.style.display = "";
        strip.adopt(document.createElement("div"), (): void => undefined);
      }
      clock.runUntilIdle();
      expect(outgoing.style.transform).toBe("");
      expect(incoming.style.transform).toBe("");
    }
  });

  it("only a committing strip is handed over", () => {
    const s = stage(-60);
    expect(s.strip.adopt(null, (): void => undefined)).toBe(false);
    s.strip.release("cancel", 0);
    expect(s.strip.adopt(null, (): void => undefined)).toBe(false);
  });
});

describe("the release", () => {
  it("the finger's speed is px/s over its last 50 ms, and 0 after a rest", () => {
    const frames = [
      { t: 0, d: 0 },
      { t: 60, d: -30 },
      { t: 80, d: -50 },
      { t: 100, d: -70 },
    ];
    expect(releaseSpeedPxPerS(frames, 104, 100)).toBeCloseTo(-1000, 6);
    expect(releaseSpeedPxPerS(frames, 260, 100)).toBe(0);
    expect(releaseSpeedPxPerS([], 10, 100)).toBe(0);
  });

  it("property: a settle started at the released speed never leaves the two ends of the turn", () => {
    const r = seeded(59_200);
    const omega: number = SETTLE_TEMPO.default;
    for (let i = 0; i < 300; i += 1) {
      const end: number = -(100 + r() * 900);
      const d: number = end * r();
      const target: number = r() < 0.5 ? 0 : end;
      const finger: number = (r() * 2 - 1) * 20_000;
      const v: number = stripReleaseVelocity(d, target, finger, end, 0, omega);
      const settle = createSettle<number>(d, { omega, restDelta: 0.5 });
      settle.setTarget(target);
      settle.setVelocity(v);
      for (let step = 0; step < 400 && settle.step(4); step += 1) {
        expect(settle.value).toBeGreaterThanOrEqual(end - 0.5);
        expect(settle.value).toBeLessThanOrEqual(0.5);
      }
      // Towards the target, the finger's speed is what the settle starts from (up to its own launch speed).
      if (Math.sign(finger) === Math.sign(target - d)) expect(v).toBe(finger);
    }
  });
});

describe("a tap's slide and a swipe's strip", () => {
  it("property: from any offset, the slide starts where the strip is and ends with the incoming pane at its place", () => {
    const r = seeded(59_300);
    for (let i = 0; i < 300; i += 1) {
      const sign: 1 | -1 = r() < 0.5 ? 1 : -1;
      const incoming: number = 100 + r() * 900;
      const outgoing: number = incoming + r() * 60;
      const d: number = i % 3 === 0 ? 0 : -sign * r() * incoming;
      const frames = flipSlideFrames(d, sign, incoming, outgoing);
      // The two panes one incoming-width apart, as the strip draws them at that offset.
      expect(frames.outgoingFrom).toBe(d);
      expect(frames.incomingFrom - frames.outgoingFrom).toBeCloseTo(sign * incoming, 9);
      expect(frames.incomingFrom).toBe(foldStripOffsets(d, sign, incoming).incomingPx);
      expect(frames.incomingTo).toBe(0);
      expect(frames.outgoingTo).toBe(-sign * outgoing);
    }
  });
});

describe("the hand-over", () => {
  const fold = (splitId: string, openSide: "first" | "second") => ({ splitId, openSide }) as unknown as TilingFold;

  it("only the strip of the fold that turned, committing, to the side it predicted, is handed the commit", () => {
    const s = stage(-120);
    expect(stripTaking(s.section, fold("root", "second"))).toBeNull();
    s.strip.release("commit", 0);
    expect(stripTaking(s.section, fold("root", "second"))).toBe(s.strip);
    expect(stripTaking(s.section, fold("root", "first"))).toBeNull();
    expect(stripTaking(s.section, fold("other", "second"))).toBeNull();
    s.strip.revert();
    expect(stripTaking(s.section, fold("root", "second"))).toBeNull();
    s.strip.abort();
  });
});
