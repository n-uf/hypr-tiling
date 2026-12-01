/**
 * @jest-environment jsdom
 *
 * The renderer's own split (its flex basis and its divider) clamps with each side's need, from the same split model
 * as the geometry and the repair: a nested row next to a squeezed boundary keeps its panes' floors, and a divider
 * nudged toward it stops there.
 *
 * jsdom has no layout: the viewport's client size is `VIEWPORT`.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { clampByMinSize, resolveRatioSafetyBounds, splitBoundaryGutterPx } from "../engine/pane-sizing";
import { resolveSplitSideFloors } from "../engine/split-fit";
import { resolveLayoutGeometry } from "../engine/leaf-geometry";
import type { TilingLayoutConfig, TilingLayoutNode, TilingLeafNode, TilingSplitNode, TilingTile } from "../engine/types";

const VIEWPORT: { width: number; height: number } = { width: 1440, height: 900 };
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
  originals.push(["getBoundingClientRect", Object.getOwnPropertyDescriptor(HTMLElement.prototype, "getBoundingClientRect")]);
  Object.defineProperty(HTMLElement.prototype, "getBoundingClientRect", {
    configurable: true,
    value: (): DOMRect => new DOMRect(0, 0, VIEWPORT.width, VIEWPORT.height),
  });
  const globalScope = globalThis as unknown as { ResizeObserver?: unknown };
  if (typeof globalScope.ResizeObserver === "undefined") {
    globalScope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
});

afterAll((): void => {
  for (const [name, descriptor] of originals) {
    if (descriptor != null) Object.defineProperty(HTMLElement.prototype, name, descriptor);
  }
});

afterEach((): void => {
  cleanup();
});

const CONFIG: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8 };
const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: id });
/** A row of three panes squeezed to the left edge by its parent's ratio, beside one pane. */
const SQUEEZED: TilingSplitNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.005,
  first: { kind: "split", id: "row", axis: "horizontal", ratio: 0.5, first: leaf("a"), second: { kind: "split", id: "pair", axis: "horizontal", ratio: 0.5, first: leaf("b"), second: leaf("c") } },
  second: leaf("d"),
};
const TILES: ReadonlyArray<TilingTile> = ["a", "b", "c", "d"].map((id): TilingTile => ({ id, title: id, rows: [`${id} body`] }));

/** The least ratio the model gives the root: the row's need, landed by placement's clamp. */
function leastRootRatio(): number {
  const floors = resolveSplitSideFloors(SQUEEZED, CONFIG);
  return clampByMinSize(0, VIEWPORT.width, splitBoundaryGutterPx(CONFIG.gapPx, CONFIG.handleSizePx), floors.first.floorPx, floors.second.floorPx, resolveRatioSafetyBounds(floors.first, floors.second));
}

const separator = (root: HTMLElement, splitId: string): HTMLElement => {
  const element: HTMLElement | null = root.querySelector<HTMLElement>(`[role="separator"][aria-label*="split ${splitId}"]`);
  if (element == null) throw new Error(`no resize separator for ${splitId}`);
  return element;
};

describe("the renderer's split reads each side's need", () => {
  it("draws a squeezed nested row at its need, as the geometry does, with every pane above zero", () => {
    const { container } = render(
      <TilingRenderer layout={SQUEEZED} tiles={TILES} config={CONFIG} interaction={{ dragRecovery: { enable: false }, customCursor: false }} onLayoutChange={(): void => undefined} />,
    );
    const least: number = leastRootRatio();
    // The row's need is three title bars and two gutters, not one title bar.
    expect(least).toBeGreaterThan((3 * 40 + 2 * 22) / VIEWPORT.width);
    expect(Number(separator(container, "root").getAttribute("aria-valuenow"))).toBe(Math.round(least * 100));
    const geometry = resolveLayoutGeometry(SQUEEZED, { x: 0, y: 0, width: VIEWPORT.width, height: VIEWPORT.height }, CONFIG);
    expect(geometry.splits.get("root")!.ratio).toBeCloseTo(least, 9);
    for (const rect of geometry.leaves.values()) expect(rect.width).toBeGreaterThanOrEqual(2);
  });

  it("a divider sent toward the nested row (Home) stops at its need", () => {
    let latest: TilingLayoutNode = { ...SQUEEZED, ratio: 0.5 };
    const { container } = render(
      <TilingRenderer
        layout={latest}
        tiles={TILES}
        config={CONFIG}
        interaction={{ dragRecovery: { enable: false }, customCursor: false }}
        onLayoutChange={(next: TilingLayoutNode): void => {
          latest = next;
        }}
      />,
    );
    act((): void => {
      fireEvent.keyDown(separator(container, "root"), { key: "Home", code: "Home" });
    });
    expect((latest as TilingSplitNode).ratio).toBeLessThan(0.5);
    expect((latest as TilingSplitNode).ratio).toBeCloseTo(leastRootRatio(), 9);
  });
});
