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
import { decideSplit } from "@n-uf/placement/tiling";
import { foldLayoutKeptSplitsOf } from "../engine/fold-layout";
import { resolveFoldPlan } from "../engine/fold-plan";
import { drawnSplitsDecidedAlone, resetDrawnSplitsDecidedAlone } from "../engine/leaf-geometry";
import { isFoldTurnRunningWithin } from "../react/fold-section-hold";
import { foldStripsWithin } from "../react/fold-strip";
import { TilingRenderer } from "../react/tiling-renderer";
import type {
  TilingGroupNode,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingLeafNode,
  TilingRenderTileProps,
  TilingSplitNode,
  TilingTile,
} from "../react/types";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import { classDeclaration } from "./helpers/css-cascade";
import { withoutLayoutWrappers } from "./helpers/layout-wrappers";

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
    // Each segment is drawn at the layout's own rect, so what is painted is what
    // is hit: the rail is cut by the panes each fold hides (the root's two, then
    // one each), 2 px apart, from its top to its bottom, and never scrolls.
    const spans = segments.map((segment) => [parseFloat(segment.style.top), parseFloat(segment.style.height)] as const);
    expect(spans[0]?.[0]).toBe(0);
    const [lastTop, lastHeight] = spans[spans.length - 1]!;
    expect(lastTop + lastHeight).toBeCloseTo(VIEWPORT.height, 6);
    for (let i = 1; i < spans.length; i += 1) expect(spans[i]![0] - (spans[i - 1]![0] + spans[i - 1]![1])).toBeCloseTo(2, 6);
    // The root's share is two panes' worth, cut in two for its two panes.
    expect(spans[0]![1]).toBeCloseTo(spans[1]![1], 6);
    expect(spans[2]![1]).toBeCloseTo(spans[3]![1], 6);
    expect(spans[0]![1] + 2 + spans[1]![1]).toBeCloseTo(2 * spans[2]![1], 6);
    expect(rail.className).not.toMatch(/overflow-(y|x)-auto/);
    // A label longer than its segment ends in an ellipsis; the whole title is
    // the segment's tooltip and name. A side rail's segment runs vertically.
    for (const segment of segments) {
      expect(segment.style.position).toBe("absolute");
      expect(segment.style.left).toBe("0px");
      expect(segment.style.width).toBe("30px");
      expect(segment.style.writingMode).toBe("vertical-rl");
      expect(segment.querySelector("span")?.classList.contains("hpt-fold-spine-label")).toBe(true);
      expect([classDeclaration("hpt-fold-spine-label", "text-overflow"), classDeclaration("hpt-fold-spine-label", "overflow")]).toEqual([
        "ellipsis",
        "hidden",
      ]);
      expect(segment.getAttribute("aria-label")).toBe(`Show ${segment.getAttribute("title")}`);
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

  it("a maximize decides alone only the splits on its way (they draw no sides of their own), counted apart; every other seen, measured split is the layout's", async () => {
    resetDrawnSplitsDecidedAlone();
    const { container } = renderHome(SITE_FOLD, [], { maximizedLeafId: "features" });
    await act(async (): Promise<void> => undefined);
    expect(container.querySelector("[data-hpt-fold-spine]")).toBeNull();
    const alone = drawnSplitsDecidedAlone();
    expect(Object.keys(alone).filter((key: string): boolean => !/^(hidden |maximize path |unmeasured )/.test(key))).toEqual([]);
    // The control: the splits on the way to the maximized pane are among them, so a split counted as seen would show.
    expect(alone["maximize path ratio"] ?? 0).toBeGreaterThan(0);
    // The counter row "maximize path, fixed": none here; held at one case in `maximize-path-fixed.test.tsx`.
    expect(alone["maximize path fixed"] ?? 0).toBe(0);
    // Nor is one hidden on the way (a maximize path split not seen): the same row, hidden.
    expect(alone["hidden maximize path fixed"] ?? 0).toBe(0);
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
 * The kept path of the renderer's second source of a split: a split the fold plan keeps is drawn from the plan's decision
 * (`kept.decision`, made by the layout with `min`), not decided again from its sides, which carry no least size. The flex
 * model of `split-drawn.test.tsx` cannot compare a folded drawing, so this is the control: a tree where the two differ.
 *
 * The root pins `D` at 172 px high under a column of `A`, a collapsed `B` and `C`: at 844 × 390 the column is owed its
 * least size first, so the plan gives the pin 40 px; decided again from the sides (the column's need only), it would be
 * 154 px.
 */
describe("a split the fold plan keeps is drawn from the plan's decision", () => {
  const KEPT_TREE: TilingLayoutNode = {
    kind: "split",
    id: "s0",
    axis: "vertical",
    ratio: 0.711,
    minPaneSizePx: 0,
    first: {
      kind: "split",
      id: "s1",
      axis: "vertical",
      ratio: 0.343,
      sizing: { width: "static", widthPx: 338 },
      first: { ...leaf("A"), sizing: { width: "static", widthPx: 87 } },
      second: {
        kind: "split",
        id: "s2",
        axis: "horizontal",
        ratio: 0.631,
        first: { ...leaf("B"), sizing: { width: "static", widthPx: 40 }, collapsed: true, collapsedDimension: "width" },
        second: leaf("C"),
      },
    },
    second: { ...leaf("D"), sizing: { height: "static", heightPx: 172 } },
  } as TilingSplitNode;
  const KEPT_CONFIG: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8, fold: { minPanePx: 180, spineSizePx: 20 } };

  it("844 × 390: the pin's side is drawn at the plan's length, not at the length its sides alone decide", async () => {
    VIEWPORT.width = 844;
    VIEWPORT.height = 390;
    const plan = resolveFoldPlan(KEPT_TREE, { x: 0, y: 0, width: 844, height: 390 }, KEPT_CONFIG, "A", []);
    const kept = foldLayoutKeptSplitsOf(plan)?.get("s0");
    const decision = kept?.decision;
    expect(decision?.step).toBe("fixed");
    // The control's premise: deciding again from the sides lands elsewhere.
    const again = decideSplit(decision!.a + decision!.b + 22, 22, 0.711, kept!.a, kept!.b);
    expect(again.b).not.toBeCloseTo(decision!.b, 3);
    const { container } = render(
      <TilingRenderer
        layout={KEPT_TREE}
        tiles={["A", "B", "C", "D"].map((id: string): TilingTile => ({ id, title: id, rows: [`${id} body`] }))}
        config={KEPT_CONFIG}
        interaction={{ dragRecovery: { enable: false }, customCursor: false }}
        focusedLeafId="A"
        onLayoutChange={(): void => undefined}
      />,
    );
    await act(async (): Promise<void> => undefined);
    const bases: string[] = [...container.querySelectorAll<HTMLElement>("section > div")].map((each: HTMLElement): string => each.style.flexBasis);
    expect(bases).toContain(`${decision!.b}px`);
    expect(bases).not.toContain(`${again.b}px`);
  });
});

/**
 * The markup as drawn: every element with an inline `display: none` (a fold's folded side) is a bare `<hidden>`, its
 * attributes and subtree left out. What a person sees and what assistive tech reads come from this part only.
 */
function visibleMarkup(root: Element): string {
  // The recording predates the tree's and a stable group's `display: contents` wrappers (see the helper).
  const copy: Element = withoutLayoutWrappers(root);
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

  it.each([
    [390, 844],
    [844, 390],
  ])(
    "%i × %i: swipe after swipe, each pane that comes in is drawn as it was while hidden (the real focus history each time)",
    async (width: number, height: number) => {
      VIEWPORT.width = width;
      VIEWPORT.height = height;
      const { container } = renderHome(SITE_FOLD);
      await act(async (): Promise<void> => undefined);
      let turns: number = 0;
      for (let step = 0; step < 6; step += 1) {
        // The innermost visible sideways fold: its open side outside every hidden side.
        const opens = [...container.querySelectorAll<HTMLElement>("[data-hpt-fold-flip][data-hpt-fold-split]")].filter(
          (open) => open.parentElement?.closest('[data-hpt-fold-side="folded"]') == null,
        );
        const open = opens[opens.length - 1];
        if (open == null) break;
        const folded = open.parentElement?.querySelector<HTMLElement>(':scope > [data-hpt-fold-side="folded"]') ?? null;
        if (folded?.getAttribute("data-hpt-fold-incoming") == null) break;
        const before: string[] = structureOf(folded);
        const from = open.querySelector("[data-hpt-leaf]") ?? open;
        await swipe(from, open.getAttribute("data-hpt-fold-flip") === "x+" ? -200 : 200);
        await turnsDone(container);
        expect(folded.getAttribute("data-hpt-fold-side")).toBe("open");
        expect(structureOf(folded)).toEqual(before);
        turns += 1;
      }
      expect(turns).toBeGreaterThan(1);
    },
  );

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

/** A turn settles after the lift, and no swipe starts until it is done: wait for every one in `root` to end. */
async function turnsDone(root: HTMLElement): Promise<void> {
  for (let waited = 0; waited < 3000; waited += 20) {
    if (foldStripsWithin(root).length === 0 && !isFoldTurnRunningWithin(root)) return;
    await act(async (): Promise<void> => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  }
  throw new Error("a fold turn never ended");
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
    // Features is open; once the turn has settled, a swipe right turns back to the hero column
    await turnsDone(container);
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
    await turnsDone(container);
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
    await turnsDone(container);
    await flick(leafElement(container, "intro"), 0);
    expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("left");
  });

  it("a release just after the finger crossed back through its start carries no speed from before", async () => {
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    const pane = leafElement(container, "intro");
    const speeds: number[] = [];
    const step = async (x: number): Promise<void> => {
      // Each move in its own task and a few ms apart, so the frames have times inside the speed's 50 ms window.
      await act(async (): Promise<void> => {
        await new Promise((resolve) => setTimeout(resolve, 3));
        touch(pane, "touchmove", finger(x, 400));
      });
    };
    await act(async (): Promise<void> => {
      touch(pane, "touchstart", finger(200, 400));
    });
    // Out to the left (the fold's way), then back through the start to its other side.
    await step(170);
    await step(140);
    const strip = foldStripsWithin(container)[0];
    expect(strip).toBeDefined();
    const release = strip?.release.bind(strip);
    if (strip != null && release != null) {
      strip.release = (outcome: "commit" | "cancel", velocityPxPerS: number): void => {
        speeds.push(velocityPxPerS);
        release(outcome, velocityPxPerS);
      };
    }
    await step(180);
    await step(210);
    await act(async (): Promise<void> => {
      touch(pane, "touchend", finger(210, 400));
    });
    await liftJudged();
    await turnsDone(container);
    // The way back to the start is not the finger's speed at the lift: without the reset, this reads the whole way back
    // (over +1000 px/s, against the way out).
    expect(speeds).toEqual([0]);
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
    await turnsDone(container);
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

/** A finger down on `pane` and moved to each x in its own task, not lifted. */
async function hold(pane: Element, xs: ReadonlyArray<number>): Promise<void> {
  await act(async (): Promise<void> => {
    touch(pane, "touchstart", finger(300, 400));
  });
  for (const x of xs) {
    await act(async (): Promise<void> => {
      touch(pane, "touchmove", finger(x, 400));
    });
  }
}

async function lift(pane: Element, x: number): Promise<void> {
  await act(async (): Promise<void> => {
    touch(pane, "touchend", finger(x, 400));
  });
  await liftJudged();
}

const rootSection = (root: HTMLElement): HTMLElement =>
  root.querySelector('[data-hpt-fold-split="home-root"]')?.parentElement as HTMLElement;
const sideOf = (section: HTMLElement, which: "open" | "folded"): HTMLElement =>
  section.querySelector<HTMLElement>(`:scope > [data-hpt-fold-side="${which}"]`) as HTMLElement;
const translatePx = (element: HTMLElement): number =>
  element.style.transform === "" ? 0 : Number(/translateX\((-?[\d.e+-]+)px\)/.exec(element.style.transform)?.[1]);

/** Nothing a swipe drew is left on the fold: its sides and its section are as the renderer drew them. */
function expectNoLeftovers(section: HTMLElement): void {
  expect(sideOf(section, "folded").style.cssText).toBe("display: none;");
  expect(sideOf(section, "folded").hasAttribute("inert")).toBe(false);
  expect(sideOf(section, "open").style.transform).toBe("");
  expect(sideOf(section, "open").style.position).toBe("");
  expect(sideOf(section, "open").hasAttribute("inert")).toBe(false);
  expect(section.style.overflow).toBe("");
}

/** The `isHidden` each pane's last render received, by tile id. */
function renderHomeRecordingHidden(seen: Map<string, boolean | undefined>): ReturnType<typeof render> {
  return renderHome(SITE_FOLD, [], {
    renderTile: (args: TilingRenderTileProps): React.ReactNode => {
      seen.set(args.tile.id, args.isHidden);
      return (
        <article data-leaf-id={args.leafId} data-tile-id={args.tile.id}>
          <header>{args.tile.title}</header>
        </article>
      );
    },
  });
}

/** Each pane by tile id: whether it sits in a folded side. */
function foldedByTile(root: HTMLElement): Map<string, boolean> {
  return new Map(
    [...root.querySelectorAll<HTMLElement>("article[data-tile-id]")].map((article): [string, boolean] => [
      article.getAttribute("data-tile-id") ?? "",
      article.closest('[data-hpt-fold-side="folded"]') != null,
    ]),
  );
}

describe("isHidden on a folded side", () => {
  it("a pane on a folded side gets isHidden, one on an open side doesn't", async () => {
    const seen: Map<string, boolean | undefined> = new Map();
    const { container } = renderHomeRecordingHidden(seen);
    await act(async (): Promise<void> => undefined);
    const folded: Map<string, boolean> = foldedByTile(container);
    expect([...folded.values()]).toContain(true);
    expect([...folded.values()]).toContain(false);
    for (const [tileId, isFolded] of folded) {
      expect({ tileId, isHidden: seen.get(tileId) === true }).toEqual({ tileId, isHidden: isFolded });
    }
  });

  it("while a swipe pulls a folded pane in it stays hidden (a preview); the commit that opens it shows it", async () => {
    const seen: Map<string, boolean | undefined> = new Map();
    const { container } = renderHomeRecordingHidden(seen);
    await act(async (): Promise<void> => undefined);
    const before: Map<string, boolean> = foldedByTile(container);
    await hold(leafElement(container, "intro"), [290, 270, 240, 200]);
    // Drawn beside the open side, inert: still hidden as far as the pane knows.
    for (const [tileId, isFolded] of before) {
      expect({ tileId, isHidden: seen.get(tileId) === true }).toEqual({ tileId, isHidden: isFolded });
    }
    await lift(leafElement(container, "intro"), 80);
    await turnsDone(container);
    const after: Map<string, boolean> = foldedByTile(container);
    expect(after).not.toEqual(before);
    for (const [tileId, isFolded] of after) {
      expect({ tileId, isHidden: seen.get(tileId) === true }).toEqual({ tileId, isHidden: isFolded });
    }
  });
});

describe("a swipe pulls the folded pane in", () => {
  it("from the first tracked frame, the folded pane is drawn beside the open side, one pane-width along, inert", async () => {
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    const section = rootSection(container);
    const incoming = sideOf(section, "folded");
    const width: number = Number(incoming.getAttribute("data-hpt-fold-incoming")?.split(" ")[2]);
    expect(width).toBeGreaterThan(200);
    await hold(leafElement(container, "intro"), [290, 270, 240, 200]);
    expect(incoming.style.position).toBe("absolute");
    expect(incoming.style.width).toBe(`${width}px`);
    expect(incoming.hasAttribute("inert")).toBe(true);
    expect(incoming.getAttribute("aria-hidden")).toBe("true");
    const outgoing = sideOf(section, "open");
    expect(translatePx(outgoing)).toBeCloseTo(-100, 6);
    // The same strip as the flip's first frame at that offset: one pane-width apart.
    expect(translatePx(incoming) - translatePx(outgoing)).toBeCloseTo(width, 6);
    await lift(leafElement(container, "intro"), 200);
    await turnsDone(container);
    expectNoLeftovers(section);
  });

  it("a swipe that never tracks draws nothing: a tap, a move under the start, a vertical drag", async () => {
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    const incoming = sideOf(rootSection(container), "folded");
    const writes: MutationRecord[] = [];
    const observer = new MutationObserver((records) => writes.push(...records));
    observer.observe(incoming, { attributes: true });
    const pane = leafElement(container, "intro");
    await hold(pane, []);
    await lift(pane, 300);
    await hold(pane, [290, 285]);
    await lift(pane, 285);
    await swipe(pane, -5, -300);
    observer.disconnect();
    expect(writes).toEqual([]);
  });

  it("a commit settles and leaves nothing; a second swipe doesn't start until the turn is done", async () => {
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    await swipe(leafElement(container, "intro"), -200);
    expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("left");
    // Right away, during the settle: this swipe back doesn't arm.
    await swipe(leafElement(container, "features"), 200);
    expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("left");
    await turnsDone(container);
    expectNoLeftovers(rootSection(container));
    await swipe(leafElement(container, "features"), 200);
    expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("right");
  });

  it("no swipe starts while a tapped spine's slide runs", async () => {
    const running: Array<{ finish: () => void }> = [];
    const proto = HTMLElement.prototype as unknown as { animate?: unknown; getBoundingClientRect: unknown };
    const saved = proto.animate;
    const savedRect = proto.getBoundingClientRect;
    // jsdom has no layout: every box is the viewport, enough for the slide to run.
    proto.getBoundingClientRect = (): DOMRect => ({ x: 0, y: 0, left: 0, top: 0, right: 390, bottom: 844, width: 390, height: 844, toJSON: () => ({}) }) as DOMRect;
    proto.animate = function (): unknown {
      const animation = {
        onfinish: null as null | (() => void),
        oncancel: null as null | (() => void),
        cancel(): void {
          animation.oncancel?.();
        },
        finish(): void {
          animation.onfinish?.();
        },
      };
      running.push(animation);
      return animation;
    };
    try {
      const { container } = renderHome(SITE_FOLD);
      await act(async (): Promise<void> => undefined);
      await act(async (): Promise<void> => {
        fireEvent.click(spine(container, "home-root") as HTMLButtonElement);
      });
      expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("left");
      expect(running.length).toBeGreaterThan(0);
      await swipe(leafElement(container, "features"), 200);
      expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("left");
      await act(async (): Promise<void> => {
        for (const animation of running.splice(0)) animation.finish();
      });
      await swipe(leafElement(container, "features"), 200);
      expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("right");
    } finally {
      proto.animate = saved;
      proto.getBoundingClientRect = savedRect;
    }
  });

  it("a commit that turns nothing settles back at once, with no wait for a hand-over", async () => {
    const { container } = renderHome(SITE_FOLD, [], {}, { focus: false });
    await act(async (): Promise<void> => undefined);
    const pane = leafElement(container, "intro");
    await hold(pane, [280, 240, 200, 160, 120]);
    await lift(pane, 120);
    // Right after the lift no strip waits for a hand-over: the swipe knew at once that nothing turns.
    expect(foldStripsWithin(container).map((strip) => strip.phase)).not.toContain("committing");
    await turnsDone(container);
    expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("right");
    expectNoLeftovers(rootSection(container));
  });

  it("a commit is handed to the flip: its clone stands in the strip where the open side was", async () => {
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    const section = rootSection(container);
    const pane = leafElement(container, "intro");
    await hold(pane, [280, 240, 200, 160, 120]);
    await lift(pane, 120);
    const [strip] = foldStripsWithin(container);
    expect(strip?.phase).toBe("adopted");
    const clone = section.querySelector<HTMLElement>(":scope > [data-hpt-fold-flip-clone]");
    expect(clone).not.toBeNull();
    expect(translatePx(clone as HTMLElement)).toBeCloseTo(strip?.offset ?? NaN, 6);
    await turnsDone(container);
    expect(section.querySelector("[data-hpt-fold-flip-clone]")).toBeNull();
    expectNoLeftovers(section);
  });

  it("a host that controls focus and doesn't take it: the strip holds, then settles back, and nothing stays stuck", async () => {
    const { container } = renderHome(SITE_FOLD, [], { focusedLeafId: "intro" });
    await act(async (): Promise<void> => undefined);
    const pane = leafElement(container, "intro");
    await hold(pane, [280, 240, 200, 160, 120]);
    await lift(pane, 120);
    expect(foldStripsWithin(container).map((strip) => strip.phase)).toEqual(["committing"]);
    await turnsDone(container);
    expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("right");
    expectNoLeftovers(rootSection(container));
    // The swipe is free again: a fresh swipe arms and draws its strip.
    await hold(pane, [280, 250]);
    expect(foldStripsWithin(container).length).toBe(1);
    await lift(pane, 250);
    await turnsDone(container);
  });

  it("under reduced motion a commit hands over at once: the old pane never shows again", async () => {
    const saved: unknown = Reflect.get(window, "matchMedia");
    window.matchMedia = ((query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      addEventListener: (): void => undefined,
      removeEventListener: (): void => undefined,
      addListener: (): void => undefined,
      removeListener: (): void => undefined,
    })) as unknown as typeof window.matchMedia;
    try {
      const { container } = renderHome(SITE_FOLD);
      await act(async (): Promise<void> => undefined);
      await swipe(leafElement(container, "intro"), -200);
      expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("left");
      expect(foldStripsWithin(container)).toEqual([]);
      expectNoLeftovers(rootSection(container));
    } finally {
      Reflect.set(window, "matchMedia", saved);
    }
  });

  it("a tap on the spine while the finger tracks: the tap turns it, the strip stops, and the swipe is free again", async () => {
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    const pane = leafElement(container, "intro");
    await hold(pane, [290, 260, 230]);
    expect(foldStripsWithin(container).length).toBe(1);
    await act(async (): Promise<void> => {
      fireEvent.click(spine(container, "home-root") as HTMLButtonElement);
    });
    expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("left");
    expect(foldStripsWithin(container)).toEqual([]);
    await lift(pane, 230);
    await turnsDone(container);
    expectNoLeftovers(rootSection(container));
    await swipe(leafElement(container, "features"), 200);
    expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("right");
  });

  it("a tap on the spine while a cancel settles: the strip stops, the tap turns it, nothing is left", async () => {
    const { container } = renderHome(SITE_FOLD);
    await act(async (): Promise<void> => undefined);
    const pane = leafElement(container, "intro");
    await hold(pane, [290, 270, 255]);
    // A rest before the lift: no flick, so a short swipe cancels.
    await act(async (): Promise<void> => {
      await new Promise((resolve) => setTimeout(resolve, 160));
    });
    await act(async (): Promise<void> => {
      touch(pane, "touchend", finger(255, 400));
    });
    await liftJudged();
    expect(foldStripsWithin(container).map((strip) => strip.phase)).toEqual(["cancelling"]);
    await act(async (): Promise<void> => {
      fireEvent.click(spine(container, "home-root") as HTMLButtonElement);
    });
    expect(spine(container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("left");
    await turnsDone(container);
    expectNoLeftovers(rootSection(container));
  });
});

describe("a fold turned before a switched-to workspace's first paint", () => {
  const OTHER: TilingTile = { id: "other", title: "Other", rows: ["Other body text"] };
  const setOf = (activeId: string): TilingWorkspaceSet => ({
    activeId,
    workspaces: [
      { id: "A", name: "A", layout: HOME },
      { id: "B", name: "B", layout: leaf("other") },
    ],
  });
  const nextFrames = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 50));

  it("does not slide: a focus the host sets in the switching commit turns the fold in place", async () => {
    if (typeof window.requestAnimationFrame !== "function") {
      window.requestAnimationFrame = (callback: FrameRequestCallback): number =>
        window.setTimeout((): void => callback(Date.now()), 16) as unknown as number;
      window.cancelAnimationFrame = (handle: number): void => window.clearTimeout(handle);
    }
    let slides: number = 0;
    const proto = HTMLElement.prototype as unknown as { animate?: unknown; getBoundingClientRect: unknown };
    const saved = proto.animate;
    const savedRect = proto.getBoundingClientRect;
    proto.getBoundingClientRect = (): DOMRect => ({ x: 0, y: 0, left: 0, top: 0, right: 390, bottom: 844, width: 390, height: 844, toJSON: () => ({}) }) as DOMRect;
    proto.animate = function (): unknown {
      slides += 1;
      const animation = { onfinish: null as null | (() => void), oncancel: null as null | (() => void), cancel(): void {}, finish(): void {} };
      return animation;
    };
    // On coming back to A, the host focuses Features (on the folded side) from its own layout effect.
    function Host({ activeId }: { activeId: string }): React.ReactElement {
      const [focused, setFocused] = React.useState<string>("intro");
      const shownRef = React.useRef<string>(activeId);
      React.useLayoutEffect((): void => {
        if (shownRef.current !== activeId) {
          shownRef.current = activeId;
          if (activeId === "A") setFocused("features");
        }
      }, [activeId]);
      return (
        <TilingRenderer
          workspaces={setOf(activeId)}
          onWorkspacesChange={(): void => undefined}
          tiles={[...TILES, OTHER]}
          config={SITE_FOLD}
          interaction={{ dragRecovery: { enable: false }, customCursor: false }}
          focusedLeafId={focused}
          onFocusedLeafChange={setFocused}
        />
      );
    }
    try {
      const view = render(<Host activeId="A" />);
      await act(async (): Promise<void> => nextFrames());
      expect(spine(view.container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("right");
      await act(async (): Promise<void> => {
        view.rerender(<Host activeId="B" />);
      });
      await act(async (): Promise<void> => nextFrames());
      act((): void => {
        view.rerender(<Host activeId="A" />);
      });
      // Features is open: the root's spine moved to the left, with no slide and no clone of the old side.
      expect(spine(view.container, "home-root")?.getAttribute("data-hpt-spine-edge")).toBe("left");
      expect(view.container.querySelector("[data-hpt-fold-flip-clone]")).toBeNull();
      expect(slides).toBe(0);
    } finally {
      proto.animate = saved;
      proto.getBoundingClientRect = savedRect;
    }
  });
});
