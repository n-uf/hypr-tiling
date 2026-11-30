/**
 * @jest-environment jsdom
 *
 * Folding in the renderer (`config.fold`): a split the fold plan folds renders
 * its open side and a spine on the edge where the folded side sits; the folded
 * side stays mounted (hidden), so the DOM keeps every pane's text. A tap on a
 * spine focuses the pane it targets, which opens it. Folds are derived only:
 * the layout the host gets back never changes because of one. Where nothing
 * folds the markup is the same as with folding off.
 *
 * jsdom has no layout: the viewport's client size is `VIEWPORT`.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { SWIPE_LIFT_WAIT_MS } from "@n-uf/motion/browser";
import { TilingRenderer } from "../react/tiling-renderer";
import type { TilingGroupNode, TilingLayoutConfig, TilingLayoutNode, TilingLeafNode, TilingSplitNode, TilingTile } from "../engine/types";

const VIEWPORT: { width: number; height: number } = { width: 390, height: 844 };
const originals: Array<[string, PropertyDescriptor | undefined]> = [];

beforeAll((): void => {
  for (const [name, read] of [
    ["clientWidth", (): number => VIEWPORT.width],
    ["clientHeight", (): number => VIEWPORT.height],
  ] as const) {
    originals.push([name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)]);
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: read });
  }
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: (): void => undefined,
    removeEventListener: (): void => undefined,
    addListener: (): void => undefined,
    removeListener: (): void => undefined,
  })) as unknown as typeof window.matchMedia;
  const globalScope = globalThis as unknown as { ResizeObserver?: unknown; PointerEvent?: unknown };
  if (typeof globalScope.ResizeObserver === "undefined") {
    globalScope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
  if (typeof globalScope.PointerEvent === "undefined") {
    class StubPointerEvent extends MouseEvent {
      readonly pointerId: number;
      readonly pointerType: string;
      readonly isPrimary: boolean;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
        this.pointerType = init.pointerType ?? "mouse";
        this.isPrimary = init.isPrimary ?? true;
      }
    }
    globalScope.PointerEvent = StubPointerEvent;
  }
});

afterAll((): void => {
  for (const [name, descriptor] of originals) {
    if (descriptor != null) Object.defineProperty(HTMLElement.prototype, name, descriptor);
  }
});

afterEach((): void => {
  cleanup();
  VIEWPORT.width = 390;
  VIEWPORT.height = 844;
});

const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: id });
const split = (id: string, axis: "horizontal" | "vertical", ratio: number, first: TilingLayoutNode, second: TilingLayoutNode): TilingSplitNode => ({
  kind: "split",
  id,
  axis,
  ratio,
  first,
  second,
});
const HERO: TilingGroupNode = { kind: "group", id: "home-hero", activeMemberId: "intro", members: [leaf("intro"), leaf("proof"), leaf("scenarios")] };
/** hypr-tiling.n-uf.com's Home tree */
const HOME: TilingLayoutNode = split(
  "home-root",
  "horizontal",
  0.26,
  split("home-intro-stack", "vertical", 0.675, HERO, leaf("discoverability")),
  split("home-features-rest", "horizontal", 0.365, leaf("features"), split("home-install-uses", "horizontal", 0.585, leaf("install"), leaf("usecases"))),
);
const TITLES: Record<string, string> = {
  intro: "hypr-tiling",
  proof: "Proof",
  scenarios: "Scenarios",
  discoverability: "SEO + LLM",
  features: "Features",
  install: "Install",
  usecases: "Use cases",
};
const TILES: ReadonlyArray<TilingTile> = Object.entries(TITLES).map(([id, title]): TilingTile => ({ id, title, rows: [`${title} body text`] }));
const SITE: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8 };
const SITE_FOLD: TilingLayoutConfig = { ...SITE, fold: { minPanePx: { width: 220, height: 200 } } };

function renderHome(
  config: TilingLayoutConfig,
  reported: Array<TilingLayoutNode> = [],
  extra: Partial<React.ComponentProps<typeof TilingRenderer>> = {},
  interaction: Record<string, unknown> = {},
): ReturnType<typeof render> {
  function Host(): React.ReactElement {
    const [layout, setLayout] = React.useState<TilingLayoutNode>(HOME);
    return (
      <TilingRenderer
        {...extra}
        layout={layout}
        tiles={TILES}
        config={config}
        interaction={{ dragRecovery: { enable: false }, customCursor: false, ...interaction }}
        onLayoutChange={(next: TilingLayoutNode): void => {
          reported.push(next);
          setLayout(next);
        }}
      />
    );
  }
  return render(<Host />);
}

const spine = (root: HTMLElement, splitId: string): HTMLButtonElement | null =>
  root.querySelector<HTMLButtonElement>(`[data-hpt-fold-spine="${splitId}"]`);

describe("folding in the renderer", () => {
  it("390 × 844: the root folds into a spine on the right; the folded panes stay in the DOM, hidden", async () => {
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    const root = spine(container, "home-root");
    expect(root).not.toBeNull();
    expect(root?.getAttribute("data-hpt-spine-edge")).toBe("right");
    // one segment per folded pane
    const rootSegments = [...container.querySelectorAll<HTMLButtonElement>('[data-hpt-fold-spine="home-root"]')];
    expect(rootSegments.map((segment) => segment.getAttribute("aria-label"))).toEqual(["Show Features", "Show Install", "Show Use cases"]);
    expect(rootSegments.map((segment) => segment.getAttribute("data-hpt-fold-spine-leaf"))).toEqual(["features", "install", "usecases"]);
    const folded = container.querySelector<HTMLElement>('[data-hpt-folded] > [data-hpt-fold-side="folded"]');
    expect(folded?.style.display).toBe("none");
    for (const title of ["Features", "Install", "Use cases"]) {
      expect(folded?.textContent).toContain(`${title} body text`);
    }
    const open = container.querySelector<HTMLElement>('[data-hpt-folded] > [data-hpt-fold-side="open"]');
    expect(open?.textContent).toContain("hypr-tiling body text");
    // every pane's text is in the DOM
    for (const title of Object.values(TITLES).filter((title) => title !== "Proof" && title !== "Scenarios")) {
      expect(container.textContent).toContain(`${title} body text`);
    }
  });

  it("a tap on a spine opens it; the layout the host gets back never carries a fold", async () => {
    const reported: Array<TilingLayoutNode> = [];
    const { container } = renderHome(SITE_FOLD, reported);
    await act(async (): Promise<void> => undefined);
    await act(async (): Promise<void> => {
      fireEvent.click(spine(container, "home-root") as HTMLButtonElement);
    });
    // Features is open: the root's spine moved to the left, and Install · Use cases folded beside Features
    expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("left");
    expect(spine(container, "home-root")?.getAttribute("aria-label")).toBe("Show hypr-tiling");
    expect(spine(container, "home-features-rest")?.getAttribute("data-hpt-spine-edge")).toBe("right");
    for (const layout of reported) {
      expect(layout).toEqual(HOME);
    }
  });

  it("a pane's own segment opens that pane, even deep in the folded side", async () => {
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    await act(async (): Promise<void> => {
      fireEvent.click(container.querySelector('[data-hpt-fold-spine-leaf="usecases"]') as HTMLButtonElement);
    });
    // Use cases is open in one tap; everything else is a segment on the left rail
    const opened = [...container.querySelectorAll<HTMLElement>('[data-hpt-fold-side="open"]')].pop();
    expect(opened?.textContent).toContain("Use cases body text");
    const rails = container.querySelectorAll<HTMLElement>("[data-hpt-fold-rail]");
    expect(rails).toHaveLength(1);
    expect(rails[0].getAttribute("data-hpt-spine-edge")).toBe("left");
  });

  it("nested folds on one edge share one rail: one segment per pane, each opens its own pane", async () => {
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    for (const splitId of ["home-root", "home-features-rest", "home-install-uses"]) {
      await act(async (): Promise<void> => {
        fireEvent.click(spine(container, splitId) as HTMLButtonElement);
      });
    }
    // Use cases is open; the three folds to its left are three segments of the root's rail
    const rails = container.querySelectorAll<HTMLElement>("[data-hpt-fold-rail]");
    expect(rails).toHaveLength(1);
    const rail = rails[0];
    expect(rail.getAttribute("data-hpt-fold-rail")).toBe("home-root");
    expect(rail.getAttribute("data-hpt-spine-edge")).toBe("left");
    expect(rail.style.width).toBe("30px");
    const segments = [...rail.querySelectorAll<HTMLButtonElement>("[data-hpt-fold-spine]")];
    expect(segments.map((segment) => segment.getAttribute("data-hpt-fold-spine"))).toEqual(["home-root", "home-root", "home-features-rest", "home-install-uses"]);
    expect(segments.map((segment) => segment.getAttribute("aria-label"))).toEqual(["Show hypr-tiling", "Show SEO + LLM", "Show Features", "Show Install"]);
    expect(segments.map((segment) => segment.style.flexGrow)).toEqual(["1", "1", "1", "1"]);
    // a label is never cut: the segment keeps its content's minimum size, runs
    // vertically on a side rail, and its label isn't clipped
    for (const segment of segments) {
      expect(segment.className).not.toMatch(/\b(min-h-0|min-w-0|overflow-hidden)\b/);
      expect(segment.style.writingMode).toBe("vertical-rl");
      expect(segment.querySelector("span")?.className).toMatch(/!overflow-visible/);
    }
    // the joined folds draw no rail or gap of their own
    expect(container.querySelectorAll("[data-hpt-fold-rail-joined]")).toHaveLength(2);
    // a segment opens its own fold's side: Features, two folds out
    await act(async (): Promise<void> => {
      fireEvent.click(spine(container, "home-features-rest") as HTMLButtonElement);
    });
    expect(container.querySelector('[data-hpt-folded] [data-hpt-fold-side="open"]')?.textContent).toContain("Features body text");
    expect(spine(container, "home-features-rest")?.getAttribute("data-hpt-spine-edge")).toBe("right");
    expect(container.querySelectorAll("[data-hpt-fold-rail]")).toHaveLength(2);
  });

  it("844 × 390: three columns, the hero's stack and Use cases folded", async () => {
    VIEWPORT.width = 844;
    VIEWPORT.height = 390;
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    expect(spine(container, "home-root")).toBeNull();
    expect(spine(container, "home-intro-stack")?.getAttribute("data-hpt-spine-edge")).toBe("bottom");
    expect(spine(container, "home-install-uses")?.getAttribute("data-hpt-spine-edge")).toBe("right");
  });

  it("1440 × 900: nothing folds, and the markup is the same as with folding off", async () => {
    VIEWPORT.width = 1440;
    VIEWPORT.height = 900;
    const off = renderHome(SITE);
    await act(async (): Promise<void> => undefined);
    const offMarkup: string = off.container.innerHTML;
    cleanup();
    const on = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    expect(on.container.querySelector("[data-hpt-fold-spine]")).toBeNull();
    expect(on.container.innerHTML).toBe(offMarkup);
  });

  it("no pane remounts when a fold turns, there and back", async () => {
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    const panes = (): Map<string, Element> =>
      new Map([...container.querySelectorAll("[data-leaf-id]")].map((element): [string, Element] => [element.getAttribute("data-leaf-id") ?? "", element]));
    const before = panes();
    expect(before.size).toBe(5);
    for (const splitId of ["home-root", "home-root"]) {
      await act(async (): Promise<void> => {
        fireEvent.click(spine(container, splitId) as HTMLButtonElement);
      });
      const after = panes();
      expect(after.size).toBe(5);
      for (const [leafId, element] of after) expect(element).toBe(before.get(leafId));
    }
  });

  it("a tapped spine hands DOM focus to the pane it opened", async () => {
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    const root = spine(container, "home-root") as HTMLButtonElement;
    root.focus();
    await act(async (): Promise<void> => {
      fireEvent.click(root);
    });
    expect(document.activeElement?.closest("[data-leaf-id]")?.getAttribute("data-leaf-id")).toBe("features");
  });

  it("844 × 390: a split drawn at its fitted ratio (the hero column on its 220 px floor)", async () => {
    VIEWPORT.width = 844;
    VIEWPORT.height = 390;
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    const rootFirst = container.querySelector<HTMLElement>("section > div");
    const percent = Number(/calc\(([\d.]+)% - 11px\)/.exec(rootFirst?.style.flexBasis ?? "")?.[1]);
    expect(percent).toBeCloseTo((231 / 844) * 100, 3);
  });

  it("no fold while a pane is maximized", async () => {
    const { container } = renderHome(SITE_FOLD, [], { maximizedLeafId: "features" });
    await act(async (): Promise<void> => undefined);
    expect(container.querySelector("[data-hpt-fold-spine]")).toBeNull();
  });

  it("with focus selection off a spine can't open anything: it is disabled", async () => {
    const { container } = renderHome(SITE_FOLD, [], {}, { focus: false });
    await act(async (): Promise<void> => undefined);
    const segments = [...container.querySelectorAll<HTMLButtonElement>("[data-hpt-fold-spine]")];
    expect(segments.length).toBeGreaterThan(1);
    for (const segment of segments) {
      expect(segment.disabled).toBe(true);
    }
  });

  it("folding off: no spine at a phone width (the old layout, unchanged)", async () => {
    const { container } = renderHome(SITE);
    await act(async (): Promise<void> => undefined);
    expect(container.querySelector("[data-hpt-fold-spine]")).toBeNull();
    expect(container.querySelector("[data-hpt-folded]")).toBeNull();
  });
});

/**
 * The markup as drawn: every element with an inline `display: none` (a fold's folded side) is a bare `<hidden>`, its
 * attributes and subtree left out. What a person sees and what assistive tech reads come from this part only.
 */
function visibleMarkup(root: Element): string {
  const copy: Element = root.cloneNode(true) as Element;
  for (const hidden of [...copy.querySelectorAll<HTMLElement>("*")].filter((element) => element.style.display === "none")) {
    if (copy.contains(hidden)) hidden.replaceWith(document.createElement("hidden"));
  }
  return copy.innerHTML;
}

/**
 * The structure of a subtree as drawn: per element, its fold and leaf marks and its inline sizes. A folded side inside
 * it stays hidden through a turn of the fold around it, so its contents are left out (the next turn draws them).
 */
function structureOf(root: Element): string[] {
  const marks = ["data-hpt-fold-side", "data-hpt-folded", "data-hpt-fold-spine", "data-hpt-spine-edge", "data-hpt-fold-split", "data-hpt-fold-flip", "data-leaf-id"];
  const hiddenInside = (element: HTMLElement): boolean => {
    for (let up: HTMLElement | null = element.parentElement; up != null && up !== root; up = up.parentElement) {
      if (up.style.display === "none") return true;
    }
    return false;
  };
  const drawn = [...root.querySelectorAll<HTMLElement>("*")].filter((element) => !hiddenInside(element));
  return drawn.map((element): string =>
    [
      element.tagName,
      ...marks.map((name) => element.getAttribute(name) ?? ""),
      element.style.width,
      element.style.height,
      element.style.flexBasis,
      element.style.display,
    ].join("|"),
  );
}

describe("a fold's folded side is drawn as it will be open", () => {
  const VISIBLE = JSON.parse(
    readFileSync(join(__dirname, "golden", "fixtures", "fold-visible-dom.json"), "utf8"),
  ) as Record<string, string>;

  it.each([
    [390, 844],
    [844, 390],
    [1440, 900],
  ])("%i × %i: what is drawn is the same as before folded sides were drawn open (recorded at the earlier renderer)", async (width: number, height: number) => {
    VIEWPORT.width = width;
    VIEWPORT.height = height;
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    const markup: string = visibleMarkup(container);
    if (process.env.RECORD_FOLD_VISIBLE === "1") {
      VISIBLE[`${width}x${height}`] = markup;
      writeFileSync(join(__dirname, "golden", "fixtures", "fold-visible-dom.json"), `${JSON.stringify(VISIBLE, null, 1)}\n`);
    }
    expect(markup).toBe(VISIBLE[`${width}x${height}`]);
  });

  it("the folded side before a turn has the structure the open side has after it (nested folds, sizes)", async () => {
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    const section = container.querySelector('[data-hpt-fold-split="home-root"]')?.parentElement as HTMLElement;
    const folded = section.querySelector<HTMLElement>(':scope > [data-hpt-fold-side="folded"]') as HTMLElement;
    const before: string[] = structureOf(folded);
    // Drawn as it will be open: Features beside Install and Use cases folds again at this width.
    expect(folded.querySelector('[data-hpt-fold-side="open"]')).not.toBeNull();
    expect(folded.getAttribute("data-hpt-fold-incoming")).toMatch(/^\d+(\.\d+)? 0 \d+(\.\d+)? (\d+(\.\d+)?|auto)$/);
    await act(async (): Promise<void> => {
      fireEvent.click(spine(container, "home-root") as HTMLButtonElement);
    });
    expect(folded.getAttribute("data-hpt-fold-side")).toBe("open");
    expect(structureOf(folded)).toEqual(before);
  });

  it("a folded side's own folds get no swipe while it is hidden", async () => {
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    const hiddenOpen = container.querySelector<HTMLElement>('[data-hpt-fold-side="folded"] [data-hpt-fold-flip]');
    expect(hiddenOpen).not.toBeNull();
    // A swipe on the visible open side still turns the outer fold (the hidden inner one never took it).
    await swipe(leafElement(container, "intro"), -200);
    expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("left");
  });
});

interface FakeTouch {
  identifier: number;
  clientX: number;
  clientY: number;
}

/**
 * A touch event as a browser sends it: to the element the touch started on, with `touches` (the fingers down) and
 * `changedTouches` (the ones this event is about). jsdom has no `Touch` constructor, so the lists are plain arrays.
 */
function touch(target: EventTarget, type: string, changed: FakeTouch, down: ReadonlyArray<FakeTouch> = type === "touchend" || type === "touchcancel" ? [] : [changed]): void {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "changedTouches", { value: [changed] });
  Object.defineProperty(event, "touches", { value: down });
  target.dispatchEvent(event);
}

const finger = (x: number, y: number, identifier: number = 7): FakeTouch => ({ identifier, clientX: x, clientY: y });

/** A swipe as a browser delivers it: each event in its own task, React committing between them. */
async function swipe(from: Element, dx: number, dy: number = 0, end: "touchend" | "touchcancel" = "touchend"): Promise<void> {
  await act(async (): Promise<void> => {
    touch(from, "touchstart", finger(200, 400));
  });
  for (let step = 1; step <= 5; step += 1) {
    await act(async (): Promise<void> => {
      touch(from, "touchmove", finger(200 + (dx * step) / 5, 400 + (dy * step) / 5));
    });
  }
  await act(async (): Promise<void> => {
    touch(from, end, finger(200 + dx, 400 + dy));
  });
  await liftJudged();
}

/** A lift ends the swipe a little later (its last frame's scrolls still count): wait for it. */
async function liftJudged(): Promise<void> {
  await act(async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, SWIPE_LIFT_WAIT_MS + 5));
  });
}

const openSide = (root: HTMLElement): HTMLElement | null =>
  root.querySelector<HTMLElement>('[data-hpt-folded] > [data-hpt-fold-side="open"]');

const leafElement = (root: HTMLElement, leafId: string): Element => {
  const element = root.querySelector(`[data-hpt-leaf="${leafId}"]`) ?? root.querySelector(`[data-hpt-leaf]`);
  if (element == null) throw new Error(`no leaf ${leafId}`);
  return element;
};

describe("folds on touch and keys", () => {
  it("the open side of a sideways fold is marked with the way it turns", async () => {
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    const open = container.querySelector<HTMLElement>('[data-hpt-folded] > [data-hpt-fold-side="open"]');
    expect(open?.getAttribute("data-hpt-fold-flip")).toBe("x+");
    expect(open?.getAttribute("data-hpt-fold-split")).toBe("home-root");
    expect(open?.style.touchAction).toBe("pan-y pinch-zoom");
  });

  it("a swipe left over the open side turns the fold toward its spine on the right", async () => {
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    await swipe(leafElement(container, "intro"), -200);
    expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("left");
    // Features is open; a swipe right turns back to the hero column
    await swipe(leafElement(container, "features"), 200);
    expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("right");
  });

  it("a swipe from a pane's title bar turns it too", async () => {
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    const header = openSide(container)?.querySelector("header");
    expect(header).not.toBeNull();
    await swipe(header as Element, -200);
    expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("left");
  });

  it("a cancelled touch doesn't turn it and leaves no transform", async () => {
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    await swipe(leafElement(container, "intro"), -200, 0, "touchcancel");
    expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("right");
    expect(openSide(container)?.style.transform).toBe("");
  });

  it("a short flick turns it; the same flick with a rest before the finger lifts doesn't", async () => {
    const flick = async (pane: Element, restMs: number): Promise<void> => {
      // The moves in one task: a fast flick (40 px, under a quarter of the pane, so only its speed can turn it).
      await act(async (): Promise<void> => {
        touch(pane, "touchstart", finger(200, 400));
        for (const x of [185, 170, 160]) touch(pane, "touchmove", finger(x, 400));
        if (restMs === 0) touch(pane, "touchend", finger(160, 400));
      });
      if (restMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, restMs));
        await act(async (): Promise<void> => {
          touch(pane, "touchend", finger(160, 400));
        });
      }
      await liftJudged();
    };
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    await flick(leafElement(container, "intro"), 160);
    expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("right");
    await flick(leafElement(container, "intro"), 0);
    expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("left");
  });

  it("a second finger (a pinch) ends the swipe", async () => {
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    const pane = leafElement(container, "intro");
    await act(async (): Promise<void> => {
      touch(pane, "touchstart", finger(200, 400));
    });
    await act(async (): Promise<void> => {
      touch(pane, "touchmove", finger(150, 400));
    });
    await act(async (): Promise<void> => {
      touch(pane, "touchstart", finger(300, 500, 8), [finger(150, 400), finger(300, 500, 8)]);
    });
    await act(async (): Promise<void> => {
      touch(pane, "touchmove", finger(0, 400), [finger(0, 400), finger(300, 500, 8)]);
      touch(pane, "touchend", finger(0, 400), [finger(300, 500, 8)]);
    });
    expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("right");
    expect(openSide(container)?.style.transform).toBe("");
  });

  it("unmounting mid-swipe leaves no listener behind", async () => {
    const { container, unmount } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    const removed: Array<string> = [];
    // eslint-disable-next-line @typescript-eslint/unbound-method -- saved to be restored onto the prototype, then called with its receiver
    const original = EventTarget.prototype.removeEventListener;
    EventTarget.prototype.removeEventListener = function (
      this: EventTarget,
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | EventListenerOptions,
    ): void {
      removed.push(type);
      original.call(this, type, listener, options);
    };
    try {
      await act(async (): Promise<void> => {
        touch(leafElement(container, "intro"), "touchstart", finger(200, 400));
      });
      unmount();
      expect(removed).toEqual(expect.arrayContaining(["touchstart", "touchmove", "touchend", "touchcancel"]));
    } finally {
      EventTarget.prototype.removeEventListener = original;
    }
  });

  it("a short, slow or backward swipe, or a vertical one, doesn't turn it", async () => {
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    await swipe(leafElement(container, "intro"), 40);
    await swipe(leafElement(container, "intro"), -5, -300);
    expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("right");
  });

  it("the arrows move focus by where panes really are, and unfold as they go", async () => {
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    (spine(container, "home-root") as HTMLButtonElement).focus();
    await act(async (): Promise<void> => {
      document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", code: "ArrowRight", bubbles: true }));
    });
    expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("left");
    expect(spine(container, "home-features-rest")).not.toBeNull();
    await act(async (): Promise<void> => {
      (spine(container, "home-root") as HTMLButtonElement).focus();
      document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", code: "ArrowRight", bubbles: true }));
    });
    // Install, on the inner spine, opens next
    expect(spine(container, "home-features-rest")?.getAttribute("data-hpt-spine-edge")).toBe("left");
  });
});
