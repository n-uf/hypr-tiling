/**
 * @jest-environment jsdom
 *
 * A restore from maximize never draws a pane below its floor, at any frame.
 *
 * The panes a maximize covered were in the layout all along: on the restore they come back at their place, at their
 * size, at once. Only a pane that opened (one the layout did not hold before) pops in. The restored pane glides from
 * the whole viewport back to its place and never passes it, so it is never drawn under its place either.
 *
 * The property runs seeded layouts (mulberry32): a random split tree of 2 to 6 panes, each with its own floor (least
 * width and height), laid out in a 1000 × 600 viewport so that many panes sit exactly on a floor. Per case one pane is
 * maximized, the maximize settles, the pane is restored, and every frame of the restore is sampled until the motion
 * rests: no pane's drawn width or height (its frame layer's size, or its layout size at rest, times any scale on the
 * wrapper) is under its floor. The frames are stepped by hand: `requestAnimationFrame` queues and `performance.now`
 * advances one 60 Hz frame per step.
 *
 * jsdom has no layout: `helpers/offset-geometry.ts` lays out the leaves where the case puts them (the maximized pane
 * fills the viewport while it is maximized).
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import type { TilingLayoutConfig, TilingLayoutNode, TilingLeafNode, TilingTile } from "../engine/types";
import { createOffsetGeometry, type Box, type OffsetGeometry } from "./helpers/offset-geometry";

const geometry: OffsetGeometry = createOffsetGeometry();

// ── Frames by hand ─────────────────────────────────────────────────────────

const FRAME_MS: number = 1000 / 60;
let now: number = 1000;
let nextHandle: number = 1;
const queued: Map<number, FrameRequestCallback> = new Map<number, FrameRequestCallback>();
let originalNow: PropertyDescriptor | undefined;

/** Run one frame: every callback queued so far, at the next 60 Hz time. */
function stepFrame(): void {
  now += FRAME_MS;
  const due: Array<FrameRequestCallback> = [...queued.values()];
  queued.clear();
  act((): void => {
    for (const callback of due) {
      callback(now);
    }
  });
}

beforeAll((): void => {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: (): void => undefined,
    removeEventListener: (): void => undefined,
  })) as unknown as typeof window.matchMedia;
  const globalScope = globalThis as unknown as { ResizeObserver?: unknown };
  if (typeof globalScope.ResizeObserver === "undefined") {
    globalScope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
  window.requestAnimationFrame = (callback: FrameRequestCallback): number => {
    const handle: number = nextHandle;
    nextHandle += 1;
    queued.set(handle, callback);
    return handle;
  };
  window.cancelAnimationFrame = (handle: number): void => {
    queued.delete(handle);
  };
  originalNow = Object.getOwnPropertyDescriptor(performance, "now");
  Object.defineProperty(performance, "now", { configurable: true, value: (): number => now });
  geometry.install();
});

afterAll((): void => {
  geometry.restore();
  if (originalNow != null) {
    Object.defineProperty(performance, "now", originalNow);
  } else {
    Reflect.deleteProperty(performance, "now");
  }
});

afterEach((): void => {
  cleanup();
  geometry.reset();
  queued.clear();
});

// ── Seeded layouts with floors ─────────────────────────────────────────────

function mulberry32(seed: number): () => number {
  let state: number = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t: number = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Floor {
  readonly width: number;
  readonly height: number;
}

interface Case {
  readonly layout: TilingLayoutNode;
  readonly tiles: ReadonlyArray<TilingTile>;
  /** Each pane's settled rect in the viewport, by tile id. */
  readonly rects: ReadonlyMap<string, Box>;
  /** Each pane's floor, by tile id. */
  readonly floors: ReadonlyMap<string, Floor>;
  /** The tile maximized, then restored. */
  readonly maximized: string;
  /** The leaf id of that tile. */
  readonly maximizedLeafId: string;
}

const VIEWPORT: { width: number; height: number } = { width: 1000, height: 600 };

function buildCase(seed: number): Case {
  const random: () => number = mulberry32(seed);
  const int = (low: number, high: number): number => low + Math.floor(random() * (high - low + 1));
  const count: number = int(2, 6);
  const tileIds: ReadonlyArray<string> = Array.from({ length: count }, (_: unknown, index: number): string => `t${index}`);
  const floors: Map<string, Floor> = new Map<string, Floor>();
  for (const id of tileIds) {
    // Six stacked at most: 6 × 90 ≤ 600 high, 6 × 160 ≤ 1000 wide, so every tree fits.
    floors.set(id, { width: int(40, 160), height: int(30, 90) });
  }
  const leafOf = (id: string): TilingLeafNode => ({ kind: "leaf", id: `leaf-${id}`, tileId: id });
  let splitCount: number = 0;
  const build = (ids: ReadonlyArray<string>): TilingLayoutNode => {
    if (ids.length === 1) {
      return leafOf(ids[0]!);
    }
    const cut: number = int(1, ids.length - 1);
    splitCount += 1;
    return {
      kind: "split",
      id: `s${splitCount}`,
      axis: random() < 0.5 ? "horizontal" : "vertical",
      ratio: 0.5,
      first: build(ids.slice(0, cut)),
      second: build(ids.slice(cut)),
    };
  };
  const least = (node: TilingLayoutNode, horizontal: boolean): number => {
    if (node.kind === "leaf") {
      const floor: Floor = floors.get(node.tileId)!;
      return horizontal ? floor.width : floor.height;
    }
    if (node.kind !== "split") {
      throw new Error("only leaves and splits here");
    }
    const first: number = least(node.first, horizontal);
    const second: number = least(node.second, horizontal);
    return (node.axis === "horizontal") === horizontal ? first + second : Math.max(first, second);
  };
  const rects: Map<string, Box> = new Map<string, Box>();
  /** Lay `node` out in `box`; a split's cut sits on a floor two times in three. Returns the node with its ratio. */
  const place = (node: TilingLayoutNode, box: Box): TilingLayoutNode => {
    if (node.kind === "leaf") {
      rects.set(node.tileId, box);
      return node;
    }
    if (node.kind !== "split") {
      throw new Error("only leaves and splits here");
    }
    const horizontal: boolean = node.axis === "horizontal";
    const extent: number = horizontal ? box.width : box.height;
    const low: number = least(node.first, horizontal);
    const high: number = extent - least(node.second, horizontal);
    const pick: number = random();
    const first: number = pick < 1 / 3 ? low : pick < 2 / 3 ? high : int(low, high);
    const firstBox: Box = horizontal
      ? { x: box.x, y: box.y, width: first, height: box.height }
      : { x: box.x, y: box.y, width: box.width, height: first };
    const secondBox: Box = horizontal
      ? { x: box.x + first, y: box.y, width: box.width - first, height: box.height }
      : { x: box.x, y: box.y + first, width: box.width, height: box.height - first };
    return { ...node, ratio: first / extent, first: place(node.first, firstBox), second: place(node.second, secondBox) };
  };
  const layout: TilingLayoutNode = place(build(tileIds), { x: 0, y: 0, ...VIEWPORT });
  const maximized: string = tileIds[int(0, count - 1)]!;
  return {
    layout,
    tiles: tileIds.map((id: string): TilingTile => ({ id, title: id })),
    rects,
    floors,
    maximized,
    maximizedLeafId: `leaf-${maximized}`,
  };
}

// ── What is drawn ──────────────────────────────────────────────────────────

const CONFIG = { gapPx: 0, minPaneSizePx: 30, handleSizePx: 0 };

function Renderer({ testCase, maximized }: { testCase: Case; maximized: string | null }): React.ReactElement {
  return (
    <TilingRenderer
      layout={testCase.layout}
      tiles={testCase.tiles}
      config={CONFIG}
      interaction={{
        maximize: { enable: true },
        paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
      }}
      maximizedLeafId={maximized}
      onMaximizedLeafChange={(): void => undefined}
      onLayoutChange={(): void => undefined}
    />
  );
}

const scaleOf = (transform: string): number => {
  const match: RegExpExecArray | null = /scale\((-?[\d.]+)\)/.exec(transform);
  return match == null ? 1 : Number(match[1]);
};

/** Every drawn pane's drawn size: its frame layer while it moves (else its layout size), times its wrapper's scale. */
function drawnSizes(container: HTMLElement, testCase: Case, maximized: string | null): Map<string, { width: number; height: number }> {
  const sizes: Map<string, { width: number; height: number }> = new Map<string, { width: number; height: number }>();
  for (const wrapper of Array.from(container.querySelectorAll<HTMLElement>("[data-hpt-leaf]"))) {
    if (wrapper.closest("[data-hpt-undrawn]") != null) {
      continue;
    }
    const id: string = wrapper.getAttribute("data-hpt-leaf")!;
    const layout: Box =
      id === maximized ? { x: 0, y: 0, ...VIEWPORT } : testCase.rects.get(id)!;
    const layer: HTMLElement | null = wrapper.querySelector<HTMLElement>(":scope > [data-hpt-leaf-frame]");
    const moving: HTMLElement | null = layer != null && layer.style.display === "block" ? layer : null;
    const width: number = moving != null ? parseFloat(moving.style.width) : layout.width;
    const height: number = moving != null ? parseFloat(moving.style.height) : layout.height;
    const scale: number = scaleOf(wrapper.style.transform);
    sizes.set(id, { width: width * scale, height: height * scale });
  }
  return sizes;
}

function motionActive(container: HTMLElement): boolean {
  return container.querySelector("[data-hpt-viewport]")?.hasAttribute("data-hpt-leaf-motion-active") === true;
}

interface Deficit {
  readonly seed: number;
  readonly frame: number;
  readonly pane: string;
  readonly drawn: { width: number; height: number };
  readonly floor: Floor;
}

interface RestoreRun {
  /** Frames sampled, the commit's own included. */
  readonly frames: number;
  /** Drawn sizes under a floor. */
  readonly deficits: ReadonlyArray<Deficit>;
  /** Panes other than the restored one, sampled at each frame. */
  readonly samples: number;
  /** The worst deficit under a floor, px (0: none). */
  readonly worst: number;
}

/** Maximize, settle, restore, and sample every frame of the restore. */
function runRestore(seed: number, testCase: Case): RestoreRun {
  let maximizedNow: string | null = null;
  geometry.leafBox = (tileId: string, viewport: Box): Box | null =>
    tileId === maximizedNow ? { x: 0, y: 0, width: viewport.width, height: viewport.height } : (testCase.rects.get(tileId) ?? null);
  const view = render(<Renderer testCase={testCase} maximized={null} />);
  stepFrame();
  maximizedNow = testCase.maximized;
  act((): void => {
    view.rerender(<Renderer testCase={testCase} maximized={testCase.maximizedLeafId} />);
  });
  for (let frame: number = 0; frame < 120 && motionActive(view.container); frame += 1) {
    stepFrame();
  }
  stepFrame();
  maximizedNow = null;
  act((): void => {
    view.rerender(<Renderer testCase={testCase} maximized={null} />);
  });
  const deficits: Array<Deficit> = [];
  let samples: number = 0;
  let worst: number = 0;
  let frames: number = 0;
  const sample = (): void => {
    for (const [pane, drawn] of drawnSizes(view.container, testCase, null)) {
      const floor: Floor = testCase.floors.get(pane)!;
      const short: number = Math.max(floor.width - drawn.width, floor.height - drawn.height);
      if (pane !== testCase.maximized) {
        samples += 1;
      }
      if (short > 1e-6) {
        worst = Math.max(worst, short);
        deficits.push({ seed, frame: frames, pane, drawn, floor });
      }
    }
    frames += 1;
  };
  sample();
  for (let frame: number = 0; frame < 120; frame += 1) {
    const active: boolean = motionActive(view.container);
    stepFrame();
    sample();
    if (!active) {
      break;
    }
  }
  view.unmount();
  return { frames, deficits, samples, worst };
}

// ── The property ───────────────────────────────────────────────────────────

/** Seeded cases: one restore each. */
const SEEDS: number = 120;

describe("a restore from maximize and the panes' floors", (): void => {
  it("the fixture lays every pane out at or above its floor, many of them exactly on it", (): void => {
    let onFloor: number = 0;
    for (let seed: number = 1; seed <= SEEDS; seed += 1) {
      const testCase: Case = buildCase(seed);
      for (const [id, rect] of testCase.rects) {
        const floor: Floor = testCase.floors.get(id)!;
        expect(rect.width).toBeGreaterThanOrEqual(floor.width);
        expect(rect.height).toBeGreaterThanOrEqual(floor.height);
        if (rect.width === floor.width || rect.height === floor.height) {
          onFloor += 1;
        }
      }
    }
    expect(onFloor).toBeGreaterThanOrEqual(100);
  });

  it("never draws a pane under its floor at any frame of a restore, over seeded layouts", (): void => {
    const deficits: Array<Deficit> = [];
    let floorBoundPanes: number = 0;
    let floorBoundSamples: number = 0;
    let framesSeen: number = 0;
    for (let seed: number = 1; seed <= SEEDS; seed += 1) {
      const testCase: Case = buildCase(seed);
      const run: RestoreRun = runRestore(seed, testCase);
      deficits.push(...run.deficits);
      framesSeen += run.frames;
      for (const [id, rect] of testCase.rects) {
        const floor: Floor = testCase.floors.get(id)!;
        if (id !== testCase.maximized && (rect.width === floor.width || rect.height === floor.height)) {
          floorBoundPanes += 1;
          floorBoundSamples += run.frames;
        }
      }
    }
    // The property has teeth: at least 100 floor-bound panes came back from behind a maximize, each sampled on every
    // frame of its restore.
    expect(floorBoundPanes).toBeGreaterThanOrEqual(100);
    expect(floorBoundSamples).toBeGreaterThan(floorBoundPanes);
    expect(framesSeen).toBeGreaterThan(SEEDS);
    expect(deficits.slice(0, 5)).toEqual([]);
  });

  it("the panes the maximize covered come back at their place and size in the restore's first frame", (): void => {
    const testCase: Case = buildCase(7);
    let maximizedNow: string | null = null;
    geometry.leafBox = (tileId: string, viewport: Box): Box | null =>
      tileId === maximizedNow ? { x: 0, y: 0, width: viewport.width, height: viewport.height } : (testCase.rects.get(tileId) ?? null);
    const view = render(<Renderer testCase={testCase} maximized={null} />);
    stepFrame();
    maximizedNow = testCase.maximized;
    act((): void => {
      view.rerender(<Renderer testCase={testCase} maximized={testCase.maximizedLeafId} />);
    });
    for (let frame: number = 0; frame < 120 && motionActive(view.container); frame += 1) {
      stepFrame();
    }
    maximizedNow = null;
    act((): void => {
      view.rerender(<Renderer testCase={testCase} maximized={null} />);
    });
    const others: ReadonlyArray<HTMLElement> = Array.from(
      view.container.querySelectorAll<HTMLElement>("[data-hpt-leaf]"),
    ).filter((wrapper: HTMLElement): boolean => wrapper.getAttribute("data-hpt-leaf") !== testCase.maximized);
    expect(others.length).toBe(testCase.tiles.length - 1);
    for (const wrapper of others) {
      expect(wrapper.style.transform).toBe("");
      expect(wrapper.style.opacity).toBe("");
    }
  });
});

describe("only a pane that opens pops in", (): void => {
  const HALVES: ReadonlyMap<string, Box> = new Map<string, Box>([
    ["a", { x: 0, y: 0, width: 500, height: 600 }],
    ["b", { x: 500, y: 0, width: 500, height: 600 }],
    ["c", { x: 500, y: 300, width: 500, height: 300 }],
  ]);
  const TILES_ABC: ReadonlyArray<TilingTile> = ["a", "b", "c"].map((id: string): TilingTile => ({ id, title: id }));
  const leafNode = (id: string): TilingLeafNode => ({ kind: "leaf", id: `leaf-${id}`, tileId: id });

  function Plain({
    layout,
    maximized = null,
    config = CONFIG,
  }: {
    layout: TilingLayoutNode;
    maximized?: string | null;
    config?: TilingLayoutConfig;
  }): React.ReactElement {
    return (
      <TilingRenderer
        layout={layout}
        tiles={TILES_ABC}
        config={config}
        interaction={{ maximize: { enable: true }, paneSwitching: { showTabStrip: false, showSwitcherOverlay: false } }}
        maximizedLeafId={maximized}
        onMaximizedLeafChange={(): void => undefined}
        onLayoutChange={(): void => undefined}
      />
    );
  }

  const AB: TilingLayoutNode = { kind: "split", id: "root", axis: "horizontal", ratio: 0.5, first: leafNode("a"), second: leafNode("b") };
  /** `AB` with `c` opened under `b`. */
  const ABC: TilingLayoutNode = {
    ...AB,
    second: { kind: "split", id: "right", axis: "vertical", ratio: 0.5, first: leafNode("b"), second: leafNode("c") },
  };

  /** Let every frame run until the motion rests. */
  function settleFrames(container: HTMLElement): void {
    stepFrame();
    for (let frame: number = 0; frame < 120 && motionActive(container); frame += 1) {
      stepFrame();
    }
  }

  /** The tile maximized now: it fills the viewport; every other pane is where `boxes` puts it. */
  let maximizedTile: string | null = null;
  const placeLeaves = (boxes: ReadonlyMap<string, Box>): void => {
    maximizedTile = null;
    geometry.leafBox = (id: string, viewport: Box): Box | null =>
      id === maximizedTile ? { x: 0, y: 0, width: viewport.width, height: viewport.height } : (boxes.get(id) ?? null);
  };
  const ABC_BOXES: ReadonlyMap<string, Box> = new Map<string, Box>([
    ["a", { x: 0, y: 0, width: 500, height: 600 }],
    ["b", { x: 500, y: 0, width: 500, height: 300 }],
    ["c", { x: 500, y: 300, width: 500, height: 300 }],
  ]);

  const expectDrawnAtOnce = (wrapper: HTMLElement): void => {
    expect(wrapper.closest("[data-hpt-undrawn]")).toBeNull();
    expect(wrapper.style.transform).toBe("");
    expect(wrapper.style.opacity).toBe("");
  };

  const wrapperOf = (container: HTMLElement, id: string): HTMLElement =>
    container.querySelector<HTMLElement>(`[data-hpt-leaf="${id}"]`)!;

  it("a pane new to the layout still pops in: scaled and faded in the commit that opens it", (): void => {
    geometry.leafBox = (tileId: string): Box | null => HALVES.get(tileId) ?? null;
    const before: TilingLayoutNode = { kind: "split", id: "root", axis: "horizontal", ratio: 0.5, first: leafNode("a"), second: leafNode("b") };
    const view = render(<Plain layout={before} />);
    stepFrame();
    const after: TilingLayoutNode = {
      ...before,
      second: { kind: "split", id: "right", axis: "vertical", ratio: 0.5, first: leafNode("b"), second: leafNode("c") },
    };
    act((): void => {
      view.rerender(<Plain layout={after} />);
    });
    const opened: HTMLElement = wrapperOf(view.container, "c");
    expect(opened.style.transform).toContain("scale(");
    expect(scaleOf(opened.style.transform)).toBeLessThan(1);
    expect(opened.style.opacity).not.toBe("");
  });

  it("a group's inactive tab that becomes drawn does not pop in: it is drawn at its place at once", (): void => {
    geometry.leafBox = (tileId: string): Box | null => (tileId === "c" ? HALVES.get("b")! : (HALVES.get(tileId) ?? null));
    const tabs = (active: string): TilingLayoutNode => ({
      kind: "split",
      id: "root",
      axis: "horizontal",
      ratio: 0.5,
      first: leafNode("a"),
      second: { kind: "group", id: "g", members: [leafNode("b"), leafNode("c")], activeMemberId: `leaf-${active}` },
    });
    const view = render(<Plain layout={tabs("b")} />);
    stepFrame();
    act((): void => {
      view.rerender(<Plain layout={tabs("c")} />);
    });
    expectDrawnAtOnce(wrapperOf(view.container, "c"));
  });

  it("the panes the layout holds follow the tree: a pane opened, then covered by a maximize, does not pop in on the restore", (): void => {
    placeLeaves(ABC_BOXES);
    const view = render(<Plain layout={AB} />);
    stepFrame();
    act((): void => {
      view.rerender(<Plain layout={ABC} />);
    });
    settleFrames(view.container);
    maximizedTile = "a";
    act((): void => {
      view.rerender(<Plain layout={ABC} maximized="leaf-a" />);
    });
    settleFrames(view.container);
    maximizedTile = null;
    act((): void => {
      view.rerender(<Plain layout={ABC} maximized={null} />);
    });
    expectDrawnAtOnce(wrapperOf(view.container, "b"));
    expectDrawnAtOnce(wrapperOf(view.container, "c"));
  });

  it("a pane opened while another is maximized appears at its place at once on the restore", (): void => {
    placeLeaves(ABC_BOXES);
    const view = render(<Plain layout={AB} />);
    stepFrame();
    maximizedTile = "a";
    act((): void => {
      view.rerender(<Plain layout={AB} maximized="leaf-a" />);
    });
    settleFrames(view.container);
    act((): void => {
      view.rerender(<Plain layout={ABC} maximized="leaf-a" />);
    });
    settleFrames(view.container);
    // Covered by the maximize: not drawn (slot identity doesn't even mount it).
    const covered: HTMLElement | null = view.container.querySelector<HTMLElement>('[data-hpt-leaf="c"]');
    expect(covered == null || covered.closest("[data-hpt-undrawn]") != null).toBe(true);
    maximizedTile = null;
    act((): void => {
      view.rerender(<Plain layout={ABC} maximized={null} />);
    });
    expectDrawnAtOnce(wrapperOf(view.container, "c"));
  });

  it("a folded side that opens again does not pop in: it is drawn at its place at once", (): void => {
    // A browser gives an element under `display: none` no offset parent: the folded side's pane is not measured, so
    // the leaf motion lets it go while it is folded.
    const parentDescriptor: PropertyDescriptor | undefined = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetParent");
    Object.defineProperty(HTMLElement.prototype, "offsetParent", {
      configurable: true,
      get(this: HTMLElement): unknown {
        for (let node: HTMLElement | null = this; node != null; node = node.parentElement) {
          if (node.style.display === "none") return null;
        }
        return this.parentElement;
      },
    });
    try {
      // Each side of the 1000 px viewport gets 500 px: a fold at 600 px folds the split, one at 400 px opens it again.
      const foldAt = (width: number): TilingLayoutConfig => ({ ...CONFIG, fold: { minPanePx: { width, height: 100 } } });
      let open: boolean = false;
      geometry.leafBox = (id: string, viewport: Box): Box | null =>
        open
          ? { x: id === "a" ? 0 : viewport.width / 2, y: 0, width: viewport.width / 2, height: viewport.height }
          : { x: 0, y: 0, width: viewport.width, height: viewport.height };
      const view = render(<Plain layout={AB} config={foldAt(600)} />);
      stepFrame();
      const folded: HTMLElement | null = view.container.querySelector<HTMLElement>('[data-hpt-fold-side="folded"] [data-hpt-leaf]');
      expect(folded).not.toBeNull();
      const foldedId: string = folded!.getAttribute("data-hpt-leaf")!;
      open = true;
      act((): void => {
        view.rerender(<Plain layout={AB} config={foldAt(400)} />);
      });
      expect(view.container.querySelector('[data-hpt-fold-side="folded"]')).toBeNull();
      expectDrawnAtOnce(wrapperOf(view.container, foldedId));
    } finally {
      if (parentDescriptor != null) Object.defineProperty(HTMLElement.prototype, "offsetParent", parentDescriptor);
    }
  });
});
