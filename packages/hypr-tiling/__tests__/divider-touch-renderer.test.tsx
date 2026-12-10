/**
 * @jest-environment jsdom
 *
 * A resize divider on a touch screen: the drag that starts on it must reach us
 * as pointer events and resize, never turn into a pan or a text selection. So an
 * interactive divider carries `touch-action: none`, the no-selection and
 * no-callout styles (with the -webkit- spellings iOS needs) and a hit area that
 * grows to a finger's size on coarse pointers only. An inert divider keeps the
 * browser's native touch behaviour.
 *
 * jsdom has no layout: the viewport's client size is `VIEWPORT`.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import type { TilingLayoutConfig, TilingLayoutNode, TilingLeafNode, TilingSplitNode, TilingTile } from "../engine/types";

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

const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: id });
const STACK: TilingSplitNode = { kind: "split", id: "stack", axis: "vertical", ratio: 0.5, first: leaf("a"), second: leaf("b") };
const SIDE: TilingSplitNode = { kind: "split", id: "side", axis: "horizontal", ratio: 0.5, first: leaf("a"), second: leaf("b") };
const TILES: ReadonlyArray<TilingTile> = ["a", "b"].map((id): TilingTile => ({ id, title: id, rows: [`${id} body`] }));

function renderTiles(
  layout: TilingLayoutNode,
  config: TilingLayoutConfig,
  interaction: Record<string, unknown> = {},
): ReturnType<typeof render> {
  return render(
    <TilingRenderer
      layout={layout}
      tiles={TILES}
      config={config}
      interaction={{ dragRecovery: { enable: false }, customCursor: false, ...interaction }}
      onLayoutChange={(): void => undefined}
    />,
  );
}

const separator = (root: HTMLElement, splitId: string): HTMLElement => {
  const element: HTMLElement | null = root.querySelector<HTMLElement>(`[role="separator"][aria-label*="split ${splitId}"]`);
  if (element == null) throw new Error(`no resize separator for ${splitId}`);
  return element;
};

describe("resize divider on touch", () => {
  it("an interactive divider takes the drag from the browser: touch-action none and no selection", () => {
    const { container } = renderTiles(STACK, { gapPx: 14, minPaneSizePx: 80, handleSizePx: 8 });
    const divider: HTMLElement = separator(container, "stack");
    expect(divider.style.touchAction).toBe("none");
    expect(divider.style.userSelect).toBe("none");
  });

  it("the -webkit- no-selection and no-callout rules reach both divider kinds through the chrome stylesheet", () => {
    renderTiles(STACK, { gapPx: 14, minPaneSizePx: 80, handleSizePx: 8 });
    const css: string = Array.from(document.querySelectorAll("style")).map((style): string => style.textContent ?? "").join("\n");
    const rule: string = css.slice(css.indexOf('[data-hpt-resize-cursor="col"],'));
    expect(rule).toContain('[data-hpt-resize-cursor="row"]');
    expect(rule).toContain("-webkit-user-select: none");
    expect(rule).toContain("-webkit-touch-callout: none");
  });

  it("the same for a side-by-side split", () => {
    const { container } = renderTiles(SIDE, { gapPx: 14, minPaneSizePx: 80, handleSizePx: 8 });
    expect(separator(container, "side").style.touchAction).toBe("none");
  });

  it("a narrow gutter reaches its touch target through --hpt-divider-hit-extend; a wide one needs none", () => {
    const narrow = renderTiles(STACK, { gapPx: 14, minPaneSizePx: 80, handleSizePx: 8 });
    // gutter 22 px → 5 px past each edge makes 32 px
    expect(separator(narrow.container, "stack").style.getPropertyValue("--hpt-divider-hit-extend")).toBe("5px");
    cleanup();
    const wide = renderTiles(STACK, { gapPx: 30, minPaneSizePx: 80, handleSizePx: 10 });
    expect(separator(wide.container, "stack").style.getPropertyValue("--hpt-divider-hit-extend")).toBe("0px");
  });

  it("the hit area exists for coarse pointers only; the drawn gutter and the mouse are untouched", () => {
    renderTiles(STACK, { gapPx: 14, minPaneSizePx: 80, handleSizePx: 8 });
    const css: string = Array.from(document.querySelectorAll("style")).map((style): string => style.textContent ?? "").join("\n");
    const coarse: number = css.indexOf("@media (pointer: coarse)");
    expect(coarse).toBeGreaterThan(-1);
    const afterMedia: string = css.slice(coarse);
    expect(afterMedia).toContain('[data-hpt-resize-cursor="row"]::before');
    expect(afterMedia).toContain('[data-hpt-resize-cursor="col"]::before');
    expect(afterMedia).toContain("var(--hpt-divider-hit-extend");
    // nothing about the hit area outside the coarse-pointer block
    expect(css.slice(0, coarse)).not.toContain("::before");
  });

  it("built-in title-bar controls stack above a divider's extended touch area on coarse pointers only", () => {
    renderTiles(STACK, { gapPx: 14, minPaneSizePx: 80, handleSizePx: 8 });
    const css: string = Array.from(document.querySelectorAll("style")).map((style): string => style.textContent ?? "").join("\n");
    const coarse: number = css.indexOf("@media (pointer: coarse)");
    expect(coarse).toBeGreaterThan(-1);
    const afterMedia: string = css.slice(coarse);
    expect(afterMedia).toContain('[data-hpt-leaf] [data-leaf-id] { backdrop-filter: none;');
    expect(afterMedia).toContain('[data-hpt-leaf] header :is(button, [role="button"], [role="group"]) { position: relative; z-index: 2; }');
    expect(css.slice(0, coarse)).not.toContain("z-index: 2");
  });

  it("an inert divider (resize off) keeps native touch behaviour", () => {
    const { container } = renderTiles(STACK, { gapPx: 14, minPaneSizePx: 80, handleSizePx: 8 }, { resize: "none" });
    const divider: HTMLElement = separator(container, "stack");
    expect(divider.getAttribute("aria-disabled")).toBe("true");
    expect(divider.style.touchAction).toBeFalsy();
    expect(divider.style.userSelect).toBeFalsy();
    expect(divider.style.getPropertyValue("--hpt-divider-hit-extend")).toBe("");
  });
});

describe("a divider resize by touch", () => {
  const press = (divider: HTMLElement, clientY: number): void => {
    fireEvent.pointerDown(divider, { pointerId: 7, pointerType: "touch", isPrimary: true, clientX: 195, clientY, button: 0 });
  };
  const root = (container: HTMLElement): HTMLElement => {
    const element: HTMLElement | null = container.querySelector<HTMLElement>(".hpt-root");
    if (element == null) throw new Error("no .hpt-root");
    return element;
  };

  it("no text selection while it lasts: the root is select-none from the press to the release", () => {
    const { container } = renderTiles(STACK, { gapPx: 14, minPaneSizePx: 80, handleSizePx: 8 });
    expect(root(container).className).not.toContain("select-none");
    press(separator(container, "stack"), 400);
    expect(root(container).className).toContain("select-none");
    act((): void => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 7, pointerType: "touch" }));
    });
    expect(root(container).className).not.toContain("select-none");
  });

  it("a selection left over from before the press is cleared", () => {
    const { container } = renderTiles(STACK, { gapPx: 14, minPaneSizePx: 80, handleSizePx: 8 });
    const text: HTMLElement | null = container.querySelector<HTMLElement>("[data-leaf-id]");
    if (text == null) throw new Error("no pane");
    window.getSelection()?.selectAllChildren(text);
    expect(window.getSelection()?.rangeCount).toBe(1);
    press(separator(container, "stack"), 400);
    expect(window.getSelection()?.rangeCount).toBe(0);
  });

  it("a touch move is cancelled while it lasts (no scroll), and left alone after the release", () => {
    const { container } = renderTiles(STACK, { gapPx: 14, minPaneSizePx: 80, handleSizePx: 8 });
    const move = (): boolean => {
      const event: Event = new Event("touchmove", { bubbles: true, cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(move()).toBe(false);
    press(separator(container, "stack"), 400);
    expect(move()).toBe(true);
    act((): void => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 7, pointerType: "touch" }));
    });
    expect(move()).toBe(false);
  });

  it("the pointer drag moves the boundary and a release hands the new ratio to the host", () => {
    const reported: Array<TilingLayoutNode> = [];
    const { container } = render(
      <TilingRenderer
        layout={STACK}
        tiles={TILES}
        config={{ gapPx: 14, minPaneSizePx: 80, handleSizePx: 8 }}
        interaction={{ dragRecovery: { enable: false }, customCursor: false }}
        onLayoutChange={(next: TilingLayoutNode): void => {
          reported.push(next);
        }}
      />,
    );
    press(separator(container, "stack"), 422);
    act((): void => {
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 7, pointerType: "touch", clientX: 195, clientY: 522 }));
    });
    act((): void => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 7, pointerType: "touch" }));
    });
    const last: TilingLayoutNode | undefined = reported[reported.length - 1];
    expect(last?.kind).toBe("split");
    expect(last != null && last.kind === "split" ? last.ratio : 0).toBeGreaterThan(0.5);
  });
});
