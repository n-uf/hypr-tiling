/**
 * @jest-environment jsdom
 *
 * Swipe cues in the set-mode renderer's stage (`interaction.workspaces.switch.cues`): a held workspace swipe shows
 * the workspace ahead as a card and mounts none of its panes; the commit hands the slot to the live tree without a
 * blank frame; `between` draws the gap, the label or the cards under `slide`; a finger past an end bands and shows
 * the `ends` cue with the host's words. Cues are drawing only: every combination commits the same workspaces.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render, type RenderResult } from "@testing-library/react";
import { rubberBand } from "@n-uf/motion/gestures";
import { TilingRenderer } from "../react/tiling-renderer";
import {
  TilingWorkspaceSwipeScope,
  useTilingWorkspaceSwipe,
  useWorkspaceSwipe,
  type TilingWorkspaceSwipeFrame,
} from "../react/use-workspace-swipe";
import type { TilingWorkspaceSetController } from "../react/use-tiling-workspace-set-controller";
import { WORKSPACE_TRANSITION_CLONE_ATTR } from "../react/dom-view-capture";
import { resolveTilingTheme, type TilingTheme } from "../react/theme";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import { TILING_SWIPE_DEFAULTS } from "../engine/swipe-config";
import type { TilingSwipeCues, TilingSwipeEndLabels } from "../engine/swipe-cues";
import type { TilingWorkspaceSwipeSnapshot } from "../engine/swipe-config";
import type {
  TilingInteractionCapabilities,
  TilingLayoutNode,
  TilingLeafNode,
  TilingRenderTileProps,
  TilingSplitNode,
  TilingTile,
} from "../react/types";

const WIDTH = 800;
/** The page the stage slides: narrower than the root when a theme pads it. */
let pageWidth: number = WIDTH;
const RECT: DOMRect = { x: 0, y: 0, left: 0, top: 0, right: WIDTH, bottom: 600, width: WIDTH, height: 600, toJSON: () => ({}) };

beforeAll((): void => {
  const scope = globalThis as unknown as { ResizeObserver?: unknown };
  if (scope.ResizeObserver === undefined) {
    scope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
  HTMLElement.prototype.getBoundingClientRect = (): DOMRect => RECT;
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get(this: HTMLElement): number {
      return this.hasAttribute("data-hpt-workspace-transition-incoming") ? pageWidth : WIDTH;
    },
  });
});

beforeEach((): void => {
  jest.useFakeTimers();
});

afterEach((): void => {
  cleanup();
  jest.useRealTimers();
  mounts.clear();
  pageWidth = WIDTH;
});

const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id: `leaf:${id}`, tileId: id });
const split = (id: string, first: TilingLayoutNode, second: TilingLayoutNode): TilingSplitNode => ({
  kind: "split",
  id,
  axis: "horizontal",
  ratio: 0.5,
  first,
  second,
});
const TILES: ReadonlyArray<TilingTile> = ["a", "b", "c"].map((id: string): TilingTile => ({ id, title: `tile-${id}`, accent: "amber" }));

// main: a | b      ops: a | c      spare: c
function set(activeId: string = "main"): TilingWorkspaceSet {
  return {
    workspaces: [
      { id: "main", name: "Main", layout: split("main-root", leaf("a"), leaf("b")) },
      { id: "ops", name: "Ops", layout: split("ops-root", leaf("a"), leaf("c")) },
      { id: "spare", name: "Spare", layout: leaf("c") },
    ],
    activeId,
  };
}

/** How many times each tile's pane has mounted. */
const mounts: Map<string, number> = new Map<string, number>();

function Pane({ id, title, leafId }: { id: string; title: string; leafId?: string }): React.ReactElement {
  React.useEffect((): void => {
    mounts.set(id, (mounts.get(id) ?? 0) + 1);
  }, [id]);
  return React.createElement("article", { "data-tile-id": id, "data-leaf-id": leafId, "data-surface": "pane" }, title);
}

function renderTile(args: TilingRenderTileProps): React.ReactNode {
  return React.createElement(Pane, { id: args.tile.id, title: args.tile.title ?? args.tile.id, leafId: args.leafId });
}

const SLOW: TilingTheme = { ...resolveTilingTheme(undefined), workspaceTransition: { durationMs: 200 } };

const seen: TilingWorkspaceSwipeSnapshot[] = [];
function Probe(): null {
  seen.push(useWorkspaceSwipe());
  return null;
}

function Host(props: {
  initial?: TilingWorkspaceSet;
  cues?: TilingSwipeCues;
  endLabels?: TilingSwipeEndLabels;
  transition?: "slide" | "fade" | "none";
  touch?: boolean;
  activeLog?: string[];
}): React.ReactElement {
  const [value, setValue] = React.useState<TilingWorkspaceSet>(props.initial ?? set());
  const interaction: TilingInteractionCapabilities = {
    dragRecovery: { enable: false },
    paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
    workspaces: {
      switch: {
        wheelSwipe: true,
        touchSwipe: props.touch === true,
        transition: props.transition ?? "slide",
        cues: props.cues,
        endLabels: props.endLabels,
      },
    },
  };
  return React.createElement(
    TilingWorkspaceSwipeScope,
    null,
    React.createElement(Probe),
    React.createElement(TilingRenderer, {
      workspaces: value,
      onWorkspacesChange: (next: TilingWorkspaceSet): void => {
        props.activeLog?.push(next.activeId);
        setValue(next);
      },
      tiles: TILES,
      config: { gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 },
      theme: SLOW,
      paneIdentity: "stable",
      interaction,
      renderTile,
    }),
  );
}

const root = (r: RenderResult): HTMLElement => r.container.querySelector<HTMLElement>(".hpt-root") as HTMLElement;
const incoming = (r: RenderResult): HTMLElement =>
  r.container.querySelector<HTMLElement>("[data-hpt-workspace-transition-incoming]") as HTMLElement;
const card = (r: RenderResult): HTMLElement | null => r.container.querySelector<HTMLElement>("[data-hpt-workspace-card]");
/** The shaded strip between the two pages (`gap`, `label`); with `label` it holds the name chip. */
const band = (r: RenderResult): HTMLElement | null => r.container.querySelector<HTMLElement>("[data-hpt-workspace-between]");
const chip = (r: RenderResult): HTMLElement | null => band(r)?.querySelector<HTMLElement>("span") ?? null;
const endArea = (r: RenderResult): HTMLElement | null => r.container.querySelector<HTMLElement>("[data-hpt-workspace-end]");
const cloneOf = (r: RenderResult): HTMLElement | null => r.container.querySelector<HTMLElement>(`[${WORKSPACE_TRANSITION_CLONE_ATTR}]`);

/** How far from its place a `translateX` (a share of the page and the gap's px) puts the page ahead. */
function leftPx(transform: string): number {
  const [, share, px] = /^translateX\(calc\((-?[\d.]+)% \+ (-?[\d.]+)px\)\)/.exec(transform) ?? [];
  return (pageWidth * Number(share)) / 100 + Number(px);
}
const pageLeft = (r: RenderResult): number => leftPx(incoming(r).style.transform);

function wheel(target: EventTarget, deltaX: number, steps: number, gapMs: number = 8): void {
  for (let i = 0; i < steps; i += 1) {
    act((): void => {
      target.dispatchEvent(new WheelEvent("wheel", { deltaX, deltaY: 0, bubbles: true, cancelable: true }));
    });
    act((): void => {
      jest.advanceTimersByTime(gapMs);
    });
  }
}

function idle(ms: number): void {
  act((): void => {
    jest.advanceTimersByTime(ms);
  });
}

/** A held wheel swipe towards the next workspace, short of the commit (4 × 40 px of 800). */
function hold(r: RenderResult): void {
  wheel(root(r), 40, 4, 100);
}

describe("the incoming slot while a swipe is held", () => {
  it("shows the card of the workspace ahead, hides the live tree, and mounts none of its panes", () => {
    const r = render(React.createElement(Host));
    expect(mounts.get("c") ?? 0).toBe(0);
    const before = new Map(mounts);
    hold(r);
    const shown = card(r);
    expect(shown).not.toBeNull();
    expect(shown?.getAttribute("aria-hidden")).toBe("true");
    expect(shown?.hasAttribute("inert")).toBe(true);
    // Its panes' titles, from the set; with `label` the name is the gap's, not the card's.
    expect(shown?.textContent).toBe("tile-atile-c");
    expect(chip(r)?.textContent).toBe("Ops");
    // No pane inside the card; the live tree (still Main) is hidden behind it.
    expect(shown?.querySelector("article")).toBeNull();
    expect(incoming(r).style.visibility).toBe("hidden");
    // A peek mounts nothing, and nothing mounted twice or unmounted.
    expect(mounts.get("c") ?? 0).toBe(0);
    expect(new Map(mounts)).toEqual(before);
    // Released short: it slides back; still nothing of Ops mounted.
    idle(TILING_SWIPE_DEFAULTS.wheelIdleMs + 5);
    idle(400);
    expect(mounts.get("c") ?? 0).toBe(0);
    expect(card(r)).toBeNull();
    expect(cloneOf(r)).toBeNull();
    expect(incoming(r).style.visibility).toBe("");
  });

  it("with `none`, `gap` or `cards` the card shows the name itself, once", () => {
    for (const between of ["none", "gap", "cards"] as const) {
      const r = render(React.createElement(Host, { cues: { between } }));
      hold(r);
      expect(chip(r)).toBeNull();
      expect(card(r)?.textContent).toBe("Opstile-atile-c");
      cleanup();
    }
  });

  it("the card takes the host's pane colours from its custom properties, and keeps the theme's surface without them", () => {
    // A browser resolves the host's properties down to the card; jsdom doesn't inherit custom properties, so the
    // computed style answers as a host stylesheet would.
    const hostColors: Record<string, string> = { "--hpt-swipe-card-surface": "#fbf9f2", "--hpt-swipe-card-text": "#4b4335" };
    const original = window.getComputedStyle.bind(window);
    const spy = jest.spyOn(window, "getComputedStyle").mockImplementation((element: Element, pseudo?: string | null) => {
      const computed: CSSStyleDeclaration = original(element, pseudo);
      return new Proxy(computed, {
        get(target: CSSStyleDeclaration, key: string | symbol): unknown {
          if (key === "getPropertyValue") return (name: string): string => hostColors[name] ?? target.getPropertyValue(name);
          const value: unknown = Reflect.get(target, key);
          return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
        },
      });
    });
    const r = render(React.createElement(Host));
    hold(r);
    spy.mockRestore();
    const shown = card(r) as HTMLElement;
    expect(shown.getAttribute("style") ?? "").toContain("background: var(--hpt-swipe-card-surface)");
    expect(shown.style.color).toBe("var(--hpt-swipe-card-text)");
    // Every line of text takes it, over any colour the theme's title class sets.
    const lines: HTMLElement[] = Array.from(shown.children) as HTMLElement[];
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line.style.color).toBe("var(--hpt-swipe-card-text)");
    // Over the host's surface the built-in theme's light text stays out of it.
    expect(shown.classList.contains("hpt-surface-ink")).toBe(false);
    cleanup();
    // No host colours: the theme's pane surface and the text colour it is read in (classes), nothing inline.
    const plain = render(React.createElement(Host));
    hold(plain);
    expect(card(plain)?.classList.contains("hpt-surface-ink")).toBe(true);
    expect(card(plain)?.style.background).toBe("");
    expect(card(plain)?.style.color).toBe("");
  });

  it("`gap` and `label` shade the strip between the pages with one flat tint; `none` and `cards` draw no strip", () => {
    for (const between of ["gap", "label"] as const) {
      const r = render(React.createElement(Host, { cues: { between } }));
      hold(r);
      const strip = band(r);
      expect(strip).not.toBeNull();
      expect(strip?.getAttribute("aria-hidden")).toBe("true");
      expect(strip?.style.width).toBe(between === "gap" ? "32px" : "44px");
      // The host's colour, with a default; flat: no edge line, shadow or gradient.
      expect(strip?.getAttribute("style") ?? "").toContain("var(--hpt-swipe-gap-color, rgb(127 127 127 / 0.18))");
      expect(strip?.style.border ?? "").toBe("");
      expect(strip?.style.boxShadow ?? "").toBe("");
      expect(strip?.getAttribute("style") ?? "").not.toMatch(/gradient/);
      expect(strip?.textContent).toBe(between === "label" ? "Ops" : "");
      if (between === "label") {
        // The name pill takes the host's tab look from its properties; without them a plain pill, the strip's grey
        // one step stronger, with no outline and the page's text.
        const pillStyle: string = chip(r)?.getAttribute("style") ?? "";
        for (const expected of [
          "var(--hpt-swipe-chip-color, rgb(127 127 127 / 0.36))",
          "var(--hpt-swipe-chip-text, currentColor)",
          "var(--hpt-swipe-chip-border, none)",
          "var(--hpt-swipe-chip-radius, 999px)",
          "var(--hpt-swipe-chip-font, inherit)",
          "var(--hpt-swipe-chip-transform, none)",
          "var(--hpt-swipe-chip-tracking, normal)",
        ]) {
          expect(pillStyle).toContain(expected);
        }
      }
      cleanup();
    }
    for (const between of ["none", "cards"] as const) {
      const r = render(React.createElement(Host, { cues: { between } }));
      hold(r);
      expect(band(r)).toBeNull();
      cleanup();
    }
  });
});

describe("the hand-over at the commit", () => {
  it("from the commit on, every frame has the card or the tree in the slot, never neither; then rest", () => {
    const r = render(React.createElement(Host));
    wheel(root(r), 40, 12);
    idle(TILING_SWIPE_DEFAULTS.wheelIdleMs + 5);
    let frames = 0;
    while (cloneOf(r) != null && frames < 60) {
      const treeShown: boolean = incoming(r).style.visibility !== "hidden" && r.container.querySelector('[data-hpt-workspace-transition-incoming] article[data-tile-id="c"]') != null;
      const cardShown: boolean = card(r) != null && Number(card(r)?.style.opacity ?? "1") > 0;
      expect(treeShown || cardShown).toBe(true);
      idle(16);
      frames += 1;
    }
    expect(frames).toBeGreaterThan(1);
    idle(TILING_SWIPE_DEFAULTS.lockoutMs + 5);
    expect(card(r)).toBeNull();
    expect(cloneOf(r)).toBeNull();
    expect(incoming(r).style.visibility).toBe("");
    expect(seen[seen.length - 1]?.phase).toBe("idle");
    // Ops's own pane mounted once, at the commit; Main's shared pane never remounted.
    expect(mounts.get("c")).toBe(1);
    expect(mounts.get("a")).toBe(1);
  });
});

describe("between", () => {
  it("`none`, `gap`, `label` and `cards` set the gap under slide; `cards` also scales and frames both pages", () => {
    const transformAt = (between: "none" | "gap" | "label" | "cards"): string => {
      const r = render(React.createElement(Host, { cues: { between } }));
      hold(r);
      const transform: string = incoming(r).style.transform;
      if (between === "cards") {
        // While the tree is hidden, the card carries the incoming page's frame (a hidden element paints none).
        expect(incoming(r).style.outline).toBe("");
        expect(card(r)?.style.outline).toMatch(/solid/);
      }
      cleanup();
      return transform;
    };
    // `none`: flush, as before cues (no gap, no label, no scale or frame); the card still stands in the slot.
    const flush = render(React.createElement(Host, { cues: { between: "none" } }));
    hold(flush);
    expect(incoming(flush).style.transform).toBe("translateX(calc(80% + 0px))");
    expect(incoming(flush).style.outline).toBe("");
    expect(chip(flush)).toBeNull();
    expect(card(flush)).not.toBeNull();
    expect(card(flush)?.style.outline ?? "").toBe("");
    cleanup();
    // The page ahead waits a page and the gap away, and has come as far as the finger went (160 px).
    expect(leftPx(transformAt("gap"))).toBeCloseTo(WIDTH + 32 - 160, 2);
    expect(leftPx(transformAt("label"))).toBeCloseTo(WIDTH + 44 - 160, 2);
    const cards: string = transformAt("cards");
    expect(leftPx(cards)).toBeCloseTo(WIDTH + 28 - 160, 2);
    expect(cards).toMatch(/ scale\(0\.9[0-9]*\)$/);
  });

  it("property: the page moves 1 px for every px of the swipe, whatever the gap", () => {
    for (const between of ["none", "gap", "label", "cards"] as const) {
      const r = render(React.createElement(Host, { cues: { between } }));
      let travel: number = 0;
      let first: number | null = null;
      for (const step of [40, 30, 50, 60, 70, 80, -60, -110]) {
        wheel(root(r), step, 1, 60);
        travel += step;
        const left: number = pageLeft(r);
        first ??= left + travel;
        expect(left + travel).toBeCloseTo(first, 2);
      }
      cleanup();
    }
  });

  it("also past a page's width, until the page ahead is in, and back from there", () => {
    const r = render(React.createElement(Host));
    let travel: number = 0;
    for (const step of [...Array<number>(22).fill(40), 100, -100, ...Array<number>(10).fill(-20)]) {
      wheel(root(r), step, 1, 60);
      travel += step;
      expect(pageLeft(r)).toBeCloseTo(Math.max(0, WIDTH + 44 - travel), 2);
    }
    expect(travel).toBeLessThan(WIDTH);
  });

  it("and whatever the theme's padding round the page", () => {
    pageWidth = WIDTH - 48;
    const r = render(React.createElement(Host));
    for (let step = 1; step <= 6; step += 1) {
      wheel(root(r), 40, 1, 60);
      expect(pageLeft(r)).toBeCloseTo(pageWidth + 44 - 40 * step, 2);
    }
  });

  it("under fade there is no between cue, but the card still stands in for the workspace ahead", () => {
    const r = render(React.createElement(Host, { transition: "fade" }));
    hold(r);
    expect(chip(r)).toBeNull();
    expect(incoming(r).style.transform).toBe("none");
    expect(card(r)?.textContent).toContain("tile-c");
  });

  it("with `transition: \"none\"` nothing is drawn at all", () => {
    const r = render(React.createElement(Host, { transition: "none" }));
    hold(r);
    expect(card(r)).toBeNull();
    expect(chip(r)).toBeNull();
    expect(r.container.querySelector("[data-hpt-workspace-transition]")).toBeNull();
  });

  it("property: a cue is drawing only: every one of the twelve combinations commits the same workspaces", () => {
    const outcomes: string[] = [];
    for (const between of ["none", "gap", "label", "cards"] as const) {
      for (const ends of ["band", "hatch", "wall"] as const) {
        const log: string[] = [];
        const r = render(React.createElement(Host, { cues: { between, ends }, activeLog: log }));
        wheel(root(r), 40, 12);
        idle(TILING_SWIPE_DEFAULTS.wheelIdleMs + 5);
        idle(600);
        wheel(root(r), 40, 4, 100);
        idle(TILING_SWIPE_DEFAULTS.wheelIdleMs + 5);
        idle(600);
        outcomes.push(log.join(","));
        cleanup();
      }
    }
    expect(new Set(outcomes)).toEqual(new Set(["ops"]));
  });
});

describe("the position", () => {
  it("is continuous through the commit and the settle, never a whole-index jump, and at the new index after", () => {
    seen.length = 0;
    const r = render(React.createElement(Host));
    wheel(root(r), 40, 12);
    idle(TILING_SWIPE_DEFAULTS.wheelIdleMs + 5);
    for (let i = 0; i < 20; i += 1) idle(16);
    const positions: number[] = seen.map((s) => s.position).filter((p): p is number => p != null);
    expect(positions.length).toBeGreaterThan(3);
    for (let i = 1; i < positions.length; i += 1) {
      expect(Math.abs(positions[i] - positions[i - 1])).toBeLessThan(1);
    }
    expect(positions[positions.length - 1]).toBeCloseTo(1, 2);
    void r;
  });

  it("a commit goes on from where the finger left it and arrives with the page, whatever the gap", () => {
    for (const between of ["none", "label"] as const) {
      seen.length = 0;
      const r = render(React.createElement(Host, { cues: { between } }));
      const at = (): number => seen[seen.length - 1]?.position ?? Number.NaN;
      wheel(root(r), 40, 12);
      const held = { position: at(), left: pageLeft(r) };
      expect(held.position).toBeCloseTo((40 * 12) / WIDTH, 5);
      let settling: number = 0;
      for (let i = 0; i < 40; i += 1) {
        idle(16);
        if (seen[seen.length - 1]?.phase !== "settling" || cloneOf(r) == null) continue;
        settling += 1;
        expect(at()).toBeCloseTo(1 - (1 - held.position) * (pageLeft(r) / held.left), 4);
      }
      expect(settling).toBeGreaterThan(3);
      cleanup();
    }
  });
});

interface FakeTouch {
  identifier: number;
  clientX: number;
  clientY: number;
}
function touch(target: EventTarget, type: string, x: number): void {
  const finger: FakeTouch = { identifier: 3, clientX: x, clientY: 300 };
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "changedTouches", { value: [finger] });
  Object.defineProperty(event, "touches", { value: type === "touchend" ? [] : [finger] });
  act((): void => {
    target.dispatchEvent(event);
  });
}

describe("past an end", () => {
  it("a finger held past the first workspace bands the page by rubberBand(travel, width), with the host's word", () => {
    seen.length = 0;
    const r = render(React.createElement(Host, { touch: true, endLabels: { first: "Anfang", last: "Ende" } }));
    const at = root(r);
    touch(at, "touchstart", 200);
    for (const x of [230, 260, 300, 340]) {
      touch(at, "touchmove", x);
      idle(16);
    }
    const travel: number = -(340 - 200);
    expect(incoming(r).style.transform).toBe(`translateX(${-rubberBand(travel, WIDTH)}px)`);
    const area = endArea(r);
    expect(area?.getAttribute("data-hpt-workspace-end")).toBe("first");
    expect(area?.textContent).toBe("Anfang");
    expect(r.container.textContent).not.toMatch(/Start|End\b/);
    // The snapshot says which end; it changed once for the whole band, not per sample.
    const pastEnds = seen.map((s) => s.pastEnd ?? null);
    expect(pastEnds[pastEnds.length - 1]).toBe("first");
    expect(new Set(seen).size).toBeLessThanOrEqual(4);
  });

  it("a `useTilingWorkspaceSwipe` host's frames carry pastEnd and the same band; none under wrap", () => {
    const run = (wrap: boolean): TilingWorkspaceSwipeFrame[] => {
      const frames: TilingWorkspaceSwipeFrame[] = [];
      function Page(): React.ReactElement {
        const ref = React.useRef<HTMLDivElement | null>(null);
        const controller = { set: set("main"), onWorkspacesChange: (): void => undefined } as unknown as TilingWorkspaceSetController;
        useTilingWorkspaceSwipe(ref, controller, {
          config: { wrap },
          draw: (frame: TilingWorkspaceSwipeFrame): void => {
            frames.push(frame);
          },
        });
        return React.createElement("div", { ref, "data-page": "" });
      }
      const r = render(React.createElement(Page));
      const page = r.container.querySelector("[data-page]") as HTMLElement;
      touch(page, "touchstart", 200);
      for (const x of [240, 300, 340]) touch(page, "touchmove", x);
      cleanup();
      return frames;
    };
    const plain = run(false);
    const tracked = plain.filter((frame) => frame.phase === "tracking");
    const last = tracked[tracked.length - 1];
    expect(last?.pastEnd).toBe("first");
    expect(last?.offsetPx).toBeCloseTo(-rubberBand(-(340 - 200), WIDTH), 9);
    expect(last?.position).toBe(0);
    const wrapped = run(true);
    expect(wrapped.every((frame) => (frame.pastEnd ?? null) === null)).toBe(true);
  });

  it("without the host's words a wall shows none; `band` draws no area; `hatch` draws it without a word", () => {
    for (const ends of ["wall", "band", "hatch"] as const) {
      const r = render(React.createElement(Host, { touch: true, cues: { ends } }));
      const at = root(r);
      touch(at, "touchstart", 200);
      for (const x of [240, 300, 360]) touch(at, "touchmove", x);
      if (ends === "band") {
        expect(endArea(r)).toBeNull();
      } else {
        expect(endArea(r)).not.toBeNull();
        expect(endArea(r)?.textContent).toBe("");
      }
      expect(incoming(r).style.transform).toMatch(/^translateX\(\d/);
      cleanup();
    }
  });
});
