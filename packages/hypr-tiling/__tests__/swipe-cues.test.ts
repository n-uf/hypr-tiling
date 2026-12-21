import { describe, expect, it } from "@jest/globals";
import { PAGED_SWIPE_IDLE, type PagedSwipeState } from "@n-uf/motion/gestures";
import { resolveWorkspaceSwitchCapability } from "../engine/interaction-capabilities";
import {
  TILING_SWIPE_CUES_DEFAULTS,
  resolveSwipeCues,
  swipeBetweenFrame,
  swipeCrossing,
  swipePastEnd,
  swipePosition,
  type TilingSwipeCues,
} from "../engine/swipe-cues";
import { TILING_WORKSPACE_SWIPE_IDLE_SNAPSHOT, workspaceSwipeSnapshotOf } from "../engine/swipe-config";
import { seeded } from "./golden/cases";

// Swipe cues: drawing only, from the swipe's live state by pure functions (engine/swipe-cues.ts).

describe("resolving the cues", () => {
  it("a partial config, null, nothing or an unknown value gives the defaults (label, wall)", () => {
    expect(resolveSwipeCues(undefined)).toEqual({ between: "label", ends: "wall" });
    expect(resolveSwipeCues(null)).toEqual({ between: "label", ends: "wall" });
    expect(resolveSwipeCues({ between: "cards" })).toEqual({ between: "cards", ends: "wall" });
    expect(resolveSwipeCues({ ends: "hatch" })).toEqual({ between: "label", ends: "hatch" });
    expect(resolveSwipeCues({ between: "nope", ends: "off" } as unknown as TilingSwipeCues)).toEqual({ between: "label", ends: "wall" });
  });

  it("property: resolving a resolved value gives the same value, for all twelve combinations", () => {
    for (const between of ["none", "gap", "label", "cards"] as const) {
      for (const ends of ["band", "hatch", "wall"] as const) {
        const once = resolveSwipeCues({ between, ends });
        expect(once).toEqual({ between, ends });
        expect(resolveSwipeCues(once)).toBe(once);
      }
    }
    expect(resolveSwipeCues(TILING_SWIPE_CUES_DEFAULTS)).toBe(TILING_SWIPE_CUES_DEFAULTS);
  });

  it("the switch capability carries them; the wall's words are the host's, none by default", () => {
    const plain = resolveWorkspaceSwitchCapability(undefined);
    expect(plain.cues).toEqual({ between: "label", ends: "wall" });
    expect(plain.endLabels).toEqual({ first: null, last: null });
    const site = resolveWorkspaceSwitchCapability({ transition: "slide", cues: { between: "gap" }, endLabels: { first: "Start", last: "End" } });
    expect(site.cues).toEqual({ between: "gap", ends: "wall" });
    expect(site.endLabels).toEqual({ first: "Start", last: "End" });
    expect(resolveWorkspaceSwitchCapability(site)).toEqual(site);
  });
});

describe("the crossing and the between drawing", () => {
  it("crossing = 4u(1 − u): 0 at rest and at the target, 1 halfway, symmetric", () => {
    expect(swipeCrossing(0)).toBe(0);
    expect(swipeCrossing(1)).toBe(0);
    expect(swipeCrossing(0.5)).toBe(1);
    const r = seeded(62_100);
    for (let i = 0; i < 200; i += 1) {
      const u: number = r();
      expect(swipeCrossing(u)).toBeCloseTo(4 * u * (1 - u), 12);
      expect(swipeCrossing(u)).toBeCloseTo(swipeCrossing(1 - u), 12);
    }
  });

  it("property: under slide each option draws from the crossing; scale stays in [0.9, 1] and is 1 at rest", () => {
    const r = seeded(62_200);
    for (let i = 0; i < 300; i += 1) {
      const u: number = r();
      const c: number = swipeCrossing(u);
      const gap = swipeBetweenFrame(u, "gap", "slide");
      const label = swipeBetweenFrame(u, "label", "slide");
      const cards = swipeBetweenFrame(u, "cards", "slide");
      // `none`: the two pages flush, no cue drawn in any frame.
      expect(swipeBetweenFrame(u, "none", "slide")).toEqual({ gapPx: 0, labelOpacity: 0, scale: 1, frameOpacity: 0 });
      expect(gap).toEqual({ gapPx: 32, labelOpacity: 0, scale: 1, frameOpacity: 0 });
      expect(label.labelOpacity).toBeCloseTo(c, 12);
      expect(label.gapPx).toBeGreaterThan(gap.gapPx);
      expect(cards.scale).toBeGreaterThanOrEqual(0.9);
      expect(cards.scale).toBeLessThanOrEqual(1);
      expect(cards.frameOpacity).toBeCloseTo(c, 12);
    }
    for (const between of ["gap", "label", "cards"] as const) {
      expect(swipeBetweenFrame(0, between, "slide").scale).toBe(1);
      expect(swipeBetweenFrame(1, between, "slide").scale).toBe(1);
      expect(swipeBetweenFrame(0, between, "slide").labelOpacity).toBe(0);
    }
  });

  it("under fade or none, no between cue at all", () => {
    for (const mode of ["fade", "none"]) {
      for (const between of ["none", "gap", "label", "cards"] as const) {
        expect(swipeBetweenFrame(0.5, between, mode)).toEqual({ gapPx: 0, labelOpacity: 0, scale: 1, frameOpacity: 0 });
      }
    }
  });
});

const tracking = (travel: number, target: "prev" | "next" | null, input: "touch" | "mouse" | "wheel" = "touch"): PagedSwipeState =>
  ({ phase: "tracking", input, travel, target, progress: target == null ? 0 : travel / 400 }) as unknown as PagedSwipeState;

describe("past an end", () => {
  it("a finger towards a side with no workspace: past the last going next, past the first going back", () => {
    expect(swipePastEnd(tracking(60, null))).toBe("last");
    expect(swipePastEnd(tracking(-60, null))).toBe("first");
  });

  it("a mouse drag is held past an end just as a finger is", () => {
    expect(swipePastEnd(tracking(60, null, "mouse"))).toBe("last");
    expect(swipePastEnd(tracking(-60, null, "mouse"))).toBe("first");
    expect(swipePastEnd(tracking(60, "next", "mouse"))).toBeNull();
    expect(swipePastEnd(tracking(60, null, "mouse"), true)).toBeNull();
  });

  it("never with a workspace that way, at rest, settling, for a wheel, or under wrap", () => {
    expect(swipePastEnd(tracking(60, "next"))).toBeNull();
    expect(swipePastEnd(PAGED_SWIPE_IDLE)).toBeNull();
    expect(swipePastEnd({ phase: "settling" })).toBeNull();
    expect(swipePastEnd(tracking(60, null, "wheel"))).toBeNull();
    expect(swipePastEnd(tracking(60, null), true)).toBeNull();
    expect(swipePastEnd(tracking(0, null))).toBeNull();
  });
});

describe("the position", () => {
  it("is the start index plus the progress; under wrap a point on the circle", () => {
    expect(swipePosition(1, 0.4, 3)).toBeCloseTo(1.4, 12);
    expect(swipePosition(0, -0.3, 3)).toBeCloseTo(-0.3, 12);
    expect(swipePosition(0, -0.3, 3, true)).toBeCloseTo(2.7, 12);
    expect(swipePosition(2, 0.6, 3, true)).toBeCloseTo(2.6, 12);
    expect(swipePosition(2, 1, 3, true)).toBe(0);
  });
});

describe("the snapshot", () => {
  it("a finger held past an end publishes once: the same snapshot while only the band grows", () => {
    let snapshot = TILING_WORKSPACE_SWIPE_IDLE_SNAPSHOT;
    const published = new Set<object>();
    for (let travel = 25; travel <= 200; travel += 5) {
      const state = tracking(travel, null);
      snapshot = workspaceSwipeSnapshotOf(state, snapshot, { position: 2, pastEnd: swipePastEnd(state) });
      published.add(snapshot);
    }
    expect(published.size).toBe(1);
    expect(snapshot.pastEnd).toBe("last");
    expect(snapshot.position).toBe(2);
  });
});
