/**
 * @jest-environment jsdom
 *
 * The divider between two collapsed panes opens both (a ratio drag would move nothing while both are pinned to their
 * title bars). That expand is laid out by the engine's one expand (placement's `layOutExpand`): both panes open as the
 * stored layout draws them, nothing taken from the pane above.
 *
 * jsdom has no layout: the viewport's size is `VIEWPORT`.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { resolveLeafRects } from "../engine/leaf-geometry";
import { findLeafById, setLeafCollapsed } from "../engine/state";
import type { TilingLayoutConfig, TilingLayoutNode, TilingLeafNode, TilingTile } from "../engine/types";
import { TilingRenderer } from "../react/tiling-renderer";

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
  originals.push(["getBoundingClientRect", Object.getOwnPropertyDescriptor(HTMLElement.prototype, "getBoundingClientRect")]);
  Object.defineProperty(HTMLElement.prototype, "getBoundingClientRect", {
    configurable: true,
    value: (): DOMRect => new DOMRect(0, 0, VIEWPORT.width, VIEWPORT.height),
  });
  const globalScope = globalThis as unknown as { ResizeObserver?: unknown; PointerEvent?: unknown };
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

const BAR = 28;
const CONFIG: TilingLayoutConfig = { gapPx: 6, handleSizePx: 4, minPaneSizePx: 96, collapsedExtentPx: BAR };
const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: id });
const TILES: ReadonlyArray<TilingTile> = ["B", "X", "Y"].map((id): TilingTile => ({ id, title: id, rows: [`${id} body`] }));

/** B over (X beside Y), X and Y collapsed along the width: the pair is 79 px high, under its 96 px floor. */
const VOID: TilingLayoutNode = setLeafCollapsed(
  setLeafCollapsed(
    { kind: "split", id: "root", axis: "vertical", ratio: 0.9, first: leaf("B"), second: { kind: "split", id: "pair", axis: "horizontal", ratio: 0.5, first: leaf("X"), second: leaf("Y") } },
    "X",
    true,
    BAR,
  ),
  "Y",
  true,
  BAR,
);

const separator = (root: HTMLElement, splitId: string): HTMLElement => {
  const element: HTMLElement | null = root.querySelector<HTMLElement>(`[role="separator"][aria-label*="split ${splitId}"]`);
  if (element == null) throw new Error(`no resize separator for ${splitId}`);
  return element;
};

describe("the divider between two collapsed panes", () => {
  it("opens both through the one expand: both are drawn as the stored layout draws them, and nothing is taken from the pane above", () => {
    const committed: TilingLayoutNode[] = [];
    const { container } = render(
      <TilingRenderer
        layout={VOID}
        tiles={TILES}
        config={CONFIG}
        interaction={{ dragRecovery: { enable: false }, customCursor: false, paneTitleBarControls: { collapse: true } }}
        onLayoutChange={(next: TilingLayoutNode): void => {
          committed.push(next);
        }}
      />,
    );
    act((): void => {
      fireEvent.pointerDown(separator(container, "pair"), { pointerId: 3, pointerType: "mouse", isPrimary: true, clientX: 195, clientY: 800, button: 0 });
    });
    expect(committed.length).toBeGreaterThan(0);
    const next: TilingLayoutNode = committed[committed.length - 1]!;
    expect(findLeafById(next, "X")?.collapsed).not.toBe(true);
    expect(findLeafById(next, "Y")?.collapsed).not.toBe(true);
    const stage = { x: 0, y: 0, ...VIEWPORT };
    const drawn = resolveLeafRects(next, stage, CONFIG);
    // The pair is 79 px high as stored, under its 96 px floor: the pane above keeps its 754.6 (the old expand took 17 from it).
    const stored = resolveLeafRects(setLeafCollapsed(setLeafCollapsed(VOID, "X", false, BAR), "Y", false, BAR), stage, CONFIG);
    expect(next).toEqual(setLeafCollapsed(setLeafCollapsed(VOID, "X", false, BAR), "Y", false, BAR));
    for (const id of ["B", "X", "Y"]) expect(drawn.get(id)).toEqual(stored.get(id));
    expect(drawn.get("X")!.height).toBeCloseTo(79.4, 6);
  });

  it("opens a pane the stored layout gives no more than its bar at its least width: the stage is measured, the exception applies", () => {
    // The pair's divider at 5 %: X's stored width is 17 px, under its 28 px bar. The expand opens it at its least width.
    const narrow: TilingLayoutNode = setLeafCollapsed(
      setLeafCollapsed(
        { kind: "split", id: "root", axis: "vertical", ratio: 0.5, first: leaf("B"), second: { kind: "split", id: "pair", axis: "horizontal", ratio: 0.05, first: leaf("X"), second: leaf("Y") } },
        "X",
        true,
        BAR,
      ),
      "Y",
      true,
      BAR,
    );
    const committed: TilingLayoutNode[] = [];
    const { container } = render(
      <TilingRenderer
        layout={narrow}
        tiles={TILES}
        config={CONFIG}
        interaction={{ dragRecovery: { enable: false }, customCursor: false, paneTitleBarControls: { collapse: true } }}
        onLayoutChange={(next: TilingLayoutNode): void => {
          committed.push(next);
        }}
      />,
    );
    act((): void => {
      fireEvent.pointerDown(separator(container, "pair"), { pointerId: 4, pointerType: "mouse", isPrimary: true, clientX: 20, clientY: 600, button: 0 });
    });
    expect(committed.length).toBeGreaterThan(0);
    const next: TilingLayoutNode = committed[committed.length - 1]!;
    expect(findLeafById(next, "X")?.collapsed).not.toBe(true);
    expect(findLeafById(next, "Y")?.collapsed).not.toBe(true);
    expect(resolveLeafRects(next, { x: 0, y: 0, ...VIEWPORT }, CONFIG).get("X")!.width).toBeGreaterThanOrEqual(96 - 1);
  });
});
