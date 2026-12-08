/**
 * @jest-environment jsdom
 *
 * A pinned split on the way to a maximized pane, where the pin gives way to its sibling's least size, built by hand.
 *
 * A split on the way to the maximized pane draws no sides of its own: one side fills the box, the other is hidden, and
 * the split's decision only sizes the hidden panes' rest boxes. The renderer decides that split alone (it has no entry
 * in the fold plan), from its sides, which carry no least size; on a fixed length placement would read one. So the one
 * place the second path could differ from the layout is while the panes are hidden. This file holds what a person sees:
 *
 * - while the pane is maximized it fills its box, and nothing else is shown (the other panes are not drawn, no spine);
 * - once the maximize ends, every pane is drawn exactly as it was before it (the markup, tag by tag, attribute by
 *   attribute, is the rest render's), at the layout's size: the open pane fills the rect the fold plan gives it, each
 *   spine is the plan's, and none is under what it is owed (the open pane its least size, a spine its size).
 *
 * What differs while hidden is recorded as a pending row at its count (`PENDING_HIDDEN`): at rest the two folded panes
 * sit in `display: none` sides of their folds; while the pane is maximized they sit in undrawn wrappers instead, and no
 * wrapper carries a size from the split decided alone (a hidden wrapper has `display: none` and nothing else). The
 * counter row "maximize path, fixed" is held at this one case (`MAXIMIZE_PATH_FIXED`); the other renderer suites hold it
 * at 0 (`fold-renderer.test.tsx`, `split-drawn.test.tsx`). Removing the pending row is the card that routes the maximize
 * path through the layout (fold plan entries for those splits, or a rest box the layout hands down).
 *
 * jsdom has no layout: the viewport's client size is `VIEWPORT`.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { resolveFoldPlan } from "../engine/fold-plan";
import { drawnSplitIdsDecidedAlone, drawnSplitsDecidedAlone, layoutSplitDecisions, resetDrawnSplitsDecidedAlone } from "../engine/leaf-geometry";
import { paneLeastSize } from "../engine/least-size";
import type { TilingLayoutConfig, TilingLayoutNode, TilingRenderTileProps, TilingTile } from "../engine/types";

/** The counter row: splits decided alone, seen, on the way to a maximized pane, on a fixed length, in this case. */
const MAXIMIZE_PATH_FIXED = 1;
/** The pending row: hidden wrappers drawn while the pane is maximized that the rest render has no equal of, in this case. */
const PENDING_HIDDEN = 2;

const VIEWPORT: { width: number; height: number } = { width: 844, height: 390 };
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
  const globalScope = globalThis as unknown as { ResizeObserver?: unknown };
  if (typeof globalScope.ResizeObserver === "undefined") {
    globalScope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
});

afterEach((): void => {
  cleanup();
});

afterAll((): void => {
  for (const [name, descriptor] of originals) {
    if (descriptor != null) Object.defineProperty(HTMLElement.prototype, name, descriptor);
  }
});

const SPINE_PX = 20;
const CONFIG: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8, fold: { minPanePx: 180, spineSizePx: SPINE_PX } };

/**
 * A tab group `A`/`Ax` over `B`, pinned 183 px high, over `C`; the root is pinned 322 px. At 844 x 390 the pin on `B`
 * gives way: the group above it keeps its least size and `B` gets less than 183.
 */
const TREE: TilingLayoutNode = {
  kind: "split",
  id: "s0",
  axis: "vertical",
  ratio: 0.404,
  sizing: { height: "static", heightPx: 322 },
  first: {
    kind: "split",
    id: "s1",
    axis: "vertical",
    ratio: 0.867,
    first: {
      kind: "group",
      id: "G-A",
      activeMemberId: "L-Ax",
      members: [
        { kind: "leaf", id: "L-A", tileId: "A" },
        { kind: "leaf", id: "L-Ax", tileId: "Ax" },
      ],
    },
    second: { kind: "leaf", id: "L-B", tileId: "B", sizing: { height: "static", heightPx: 183 } },
  },
  second: { kind: "leaf", id: "L-C", tileId: "C" },
};
const TILES: ReadonlyArray<TilingTile> = ["A", "Ax", "B", "C"].map((id: string): TilingTile => ({ id, title: id, rows: [`${id} body`] }));
const AREA = { x: 0, y: 0, width: 844, height: 390 };

interface Drawn {
  readonly container: HTMLElement;
  readonly widths: Map<string, number>;
  readonly rerender: (maximized: string | null) => void;
}

function draw(maximized: string | null): Drawn {
  const widths: Map<string, number> = new Map<string, number>();
  const view = (maximizedLeafId: string | null): React.ReactElement => (
    <TilingRenderer
      layout={TREE}
      tiles={TILES}
      config={CONFIG}
      paneIdentity="stable"
      maximizedLeafId={maximizedLeafId}
      onMaximizedLeafChange={(): void => undefined}
      onLayoutChange={(): void => undefined}
      interaction={{ dragRecovery: { enable: false }, customCursor: false }}
      renderTile={(args: TilingRenderTileProps): React.ReactNode => {
        widths.set(args.tile.id, args.paneWidthPx);
        return <article key={args.tile.id} data-tile-id={args.tile.id} />;
      }}
    />
  );
  const result = render(view(maximized));
  return {
    container: result.container,
    widths,
    rerender: (next: string | null): void => {
      act((): void => {
        result.rerender(view(next));
      });
    },
  };
}

const articleOf = (container: HTMLElement, tile: string): HTMLElement => container.querySelector<HTMLElement>(`[data-tile-id="${tile}"]`)!;

/** Whether a pane is seen: it is drawn at all, and none of its ancestors is `display: none`. */
function isSeen(element: HTMLElement | null): boolean {
  if (element == null) return false;
  for (let node: HTMLElement | null = element; node != null; node = node.parentElement) {
    if (node.style.display === "none") return false;
  }
  return true;
}

/** An element's attributes, the style one as sorted declarations (the order jsdom writes them in is no difference). */
function attributesOf(element: Element): string {
  return [...element.attributes]
    .map((attribute: Attr): string =>
      attribute.name === "style"
        ? `style=${attribute.value.split(";").map((declaration: string): string => declaration.trim()).filter(Boolean).sort().join(";")}`
        : `${attribute.name}=${attribute.value}`,
    )
    .sort()
    .join(" ");
}

/** An element and everything under it, tag by tag, attribute by attribute. */
function signatureOf(element: Element): string {
  return `<${element.tagName.toLowerCase()} ${attributesOf(element)}>${[...element.children].map(signatureOf).join("")}</>`;
}

/** The wrappers drawn `display: none` (not the panes' frames and the pool, which no maximize changes), each by itself. */
function hiddenWrappers(container: HTMLElement): string[] {
  return [...container.querySelectorAll<HTMLElement>("*")]
    .filter((element: HTMLElement): boolean => element.style.display === "none" && !element.hasAttribute("data-hpt-leaf-frame") && !element.hasAttribute("data-hpt-pane-pool"))
    .map((element: HTMLElement): string => `<${element.tagName.toLowerCase()} ${attributesOf(element)}>`);
}

describe("a pinned split on the way to a maximized pane, the pin giving way to its sibling's least size", () => {
  it("the case is what it says: the layout decides the split on a fixed length, the pin giving way; both folds keep only the group open", () => {
    const decisions = layoutSplitDecisions(TREE, AREA, CONFIG);
    const s1 = decisions.get("s1");
    expect(s1?.step).toBe("fixed");
    // B holds 183 px high; the layout gives it less.
    expect(s1!.b).toBeLessThan(183 - 1);
    const plan = resolveFoldPlan(TREE, AREA, CONFIG, "L-Ax", []);
    expect(plan.folds.map((fold): string => fold.splitId)).toEqual(["s0", "s1"]);
    expect([...plan.leaves.keys()]).toEqual(["L-Ax"]);
  });

  it("while maximized the pane fills its box and nothing else is shown; after it ends every pane is drawn as before, at the layout's size", () => {
    VIEWPORT.width = AREA.width;
    VIEWPORT.height = AREA.height;
    const drawn = draw(null);
    const restSignature: string = signatureOf(drawn.container);
    const restHidden: string[] = hiddenWrappers(drawn.container);
    const restWidths: Map<string, number> = new Map(drawn.widths);
    const plan = resolveFoldPlan(TREE, AREA, CONFIG, "L-Ax", []);

    resetDrawnSplitsDecidedAlone();
    drawn.rerender("L-Ax");
    // The counter row: the one split on a fixed length decided alone on the way, held at this one case.
    expect(drawnSplitsDecidedAlone()["maximize path fixed"] ?? 0).toBe(MAXIMIZE_PATH_FIXED);
    // It is `s1` that was counted: the split whose pin gives way (`s0` is pinned too, and is drawn from the layout's decision).
    expect(drawnSplitIdsDecidedAlone()["maximize path fixed"]).toEqual(["s1"]);
    // Nothing else was decided alone while it was hidden or seen, on the way or off it.
    expect(Object.keys(drawnSplitsDecidedAlone()).filter((key: string): boolean => /fixed$/.test(key))).toEqual(["maximize path fixed"]);

    // What a person sees while maximized: the pane gets the whole viewport; no other pane and no spine is shown.
    expect(drawn.widths.get("Ax")).toBe(AREA.width);
    expect(isSeen(articleOf(drawn.container, "Ax"))).toBe(true);
    for (const hidden of ["A", "B", "C"]) expect({ hidden, seen: isSeen(drawn.container.querySelector<HTMLElement>(`[data-tile-id="${hidden}"]`)) }).toEqual({ hidden, seen: false });
    expect(drawn.container.querySelectorAll("[data-hpt-fold-spine]").length).toBe(0);

    // What differs while hidden (the pending row): wrappers drawn hidden that the rest render has no equal of.
    const hiddenNow: string[] = hiddenWrappers(drawn.container);
    const unmatched: string[] = [...hiddenNow];
    for (const wrapper of restHidden) {
      const at: number = unmatched.indexOf(wrapper);
      if (at >= 0) unmatched.splice(at, 1);
    }
    expect(unmatched.length).toBe(PENDING_HIDDEN);
    // None of them carries a size: a hidden wrapper is `display: none` and nothing sized.
    for (const wrapper of hiddenNow) expect(wrapper).not.toMatch(/width|height|flex-basis/);

    // After the maximize ends: the rest render again, tag by tag, and the layout's own sizes.
    drawn.rerender(null);
    expect(signatureOf(drawn.container)).toBe(restSignature);
    for (const [tile, width] of restWidths) expect({ tile, width: drawn.widths.get(tile) }).toEqual({ tile, width });
    // The open pane fills the rect the plan gives it, and is not under its least size.
    const open = plan.leaves.get("L-Ax")!;
    const least = paneLeastSize(TREE, CONFIG)("Ax");
    expect(drawn.widths.get("Ax")).toBe(open.width);
    expect(open.width).toBeGreaterThanOrEqual(least.width - 1e-6);
    expect(open.height).toBeGreaterThanOrEqual(least.height - 1e-6);
    // Each folded pane is its spine, at the plan's rect and the size it is owed.
    for (const fold of plan.folds) {
      const spine = drawn.container.querySelector<HTMLElement>(`[data-hpt-fold-spine="${fold.splitId}"]`)!;
      expect({ fold: fold.splitId, width: spine.style.width, height: spine.style.height }).toEqual({
        fold: fold.splitId,
        width: `${fold.spineRect.width}px`,
        height: `${SPINE_PX}px`,
      });
      expect(fold.spineRect.height).toBe(SPINE_PX);
    }
  });
});
