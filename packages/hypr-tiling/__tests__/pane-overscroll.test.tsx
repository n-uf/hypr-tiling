/**
 * @jest-environment jsdom
 *
 * A pane's vertical overscroll never reaches a page that has nothing to scroll; a page that scrolls keeps getting it.
 * The renderer root carries `overscroll-behavior-y: contain` from a gesture's start (pointerover, touchstart) while no
 * scroll container above it (its ancestors, then the document) can scroll, and nothing otherwise. The scroll chain
 * itself is the browser's (measured in Chromium); here jsdom checks the decision and where it is written.
 *
 * jsdom has no layout: each element's `scrollHeight` / `clientHeight` are what the test sets in `SIZES`.
 */
import { afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { renderToString } from "react-dom/server";
import { createRoot, type Root } from "react-dom/client";
import { act, cleanup, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import type { TilingLayoutConfig, TilingLayoutNode, TilingTile } from "../engine/types";
import type { TilingWorkspaceSet } from "../engine/workspace-set";

/** Scroll and client heights by element; an element not listed is 0 / 0 (it cannot scroll). */
const SIZES: Map<Element, { scroll: number; client: number }> = new Map();

beforeAll((): void => {
  Object.defineProperty(Element.prototype, "scrollHeight", {
    configurable: true,
    get(this: Element): number {
      return SIZES.get(this)?.scroll ?? 0;
    },
  });
  Object.defineProperty(Element.prototype, "clientHeight", {
    configurable: true,
    get(this: Element): number {
      return SIZES.get(this)?.client ?? 0;
    },
  });
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: (): void => undefined,
    removeEventListener: (): void => undefined,
    addListener: (): void => undefined,
    removeListener: (): void => undefined,
  })) as unknown as typeof window.matchMedia;
  const scope = globalThis as unknown as { ResizeObserver?: unknown };
  if (scope.ResizeObserver === undefined) {
    scope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
});

afterEach((): void => {
  cleanup();
  SIZES.clear();
  document.documentElement.removeAttribute("style");
  document.body.removeAttribute("style");
  document.head.querySelectorAll("style[data-test]").forEach((element: Element): void => element.remove());
});

const CONFIG: TilingLayoutConfig = { gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 };
const TILES: TilingTile[] = [{ id: "a", title: "a" }];
const LAYOUT: TilingLayoutNode = { kind: "leaf", id: "leaf:a", tileId: "a" };
const PAGE_HEIGHT: number = window.innerHeight;

function renderer(): React.ReactElement {
  return (
    <TilingRenderer
      tiles={TILES}
      config={CONFIG}
      layout={LAYOUT}
      onLayoutChange={(): void => undefined}
      interaction={{ dragRecovery: { enable: false } }}
      renderTile={(): React.ReactNode => <div data-pane-body="">a</div>}
    />
  );
}

/** Render the renderer inside `host` (or the body); returns its root. */
function mount(host?: (child: React.ReactElement) => React.ReactElement): { root: HTMLElement; rerender: () => void } {
  const view = (): React.ReactElement => (host == null ? renderer() : host(renderer()));
  const result = render(view());
  const root: HTMLElement | null = result.container.querySelector<HTMLElement>(".hpt-root");
  if (root == null) {
    throw new Error("no renderer root");
  }
  return { root, rerender: (): void => result.rerender(view()) };
}

/** The document can scroll (taller than the window) or not. */
function documentHeight(px: number): void {
  SIZES.set(document.documentElement, { scroll: px, client: PAGE_HEIGHT });
}

function gesture(root: HTMLElement, type: "touchstart" | "pointerover" | "wheel" = "touchstart"): void {
  act((): void => {
    root.querySelector("[data-pane-body]")?.dispatchEvent(new Event(type, { bubbles: true }));
  });
}

const contained = (root: HTMLElement): string => root.style.getPropertyValue("overscroll-behavior-y");

describe("a pane's overscroll never reaches a page with nothing to scroll", () => {
  it("a page that can't scroll: contained from the gesture's start", () => {
    documentHeight(PAGE_HEIGHT);
    const { root } = mount();
    expect(contained(root)).toBe("");
    gesture(root);
    expect(contained(root)).toBe("contain");
  });

  it("a page that scrolls: nothing contained, the page under a pane still scrolls", () => {
    documentHeight(PAGE_HEIGHT * 3);
    const { root } = mount();
    gesture(root);
    expect(contained(root)).toBe("");
  });

  it("a tall page pinned by overflow: hidden on html can't scroll: contained", () => {
    documentHeight(PAGE_HEIGHT * 3);
    document.documentElement.style.overflow = "hidden";
    const { root } = mount();
    gesture(root);
    expect(contained(root)).toBe("contain");
  });

  it("a body that scrolls on its own under a closed html: nothing contained", () => {
    documentHeight(PAGE_HEIGHT);
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflowY = "auto";
    SIZES.set(document.body, { scroll: PAGE_HEIGHT * 3, client: PAGE_HEIGHT });
    const { root } = mount();
    gesture(root);
    expect(contained(root)).toBe("");
  });

  it("a hidden body doesn't close a viewport that html opens: a tall page gets nothing", () => {
    documentHeight(PAGE_HEIGHT * 3);
    document.documentElement.style.overflowY = "scroll";
    document.body.style.overflow = "hidden";
    const { root } = mount();
    gesture(root);
    expect(contained(root)).toBe("");
  });

  it("the page grows between two gestures: contained, then not", () => {
    documentHeight(PAGE_HEIGHT);
    const { root } = mount();
    gesture(root);
    expect(contained(root)).toBe("contain");
    documentHeight(PAGE_HEIGHT * 3);
    gesture(root);
    expect(contained(root)).toBe("");
  });

  it("the server's markup carries no rule (and a swipe keeps its sideways one)", () => {
    const html: string = renderToString(renderer());
    expect(html).not.toContain("overscroll-behavior-y");
    const set: TilingWorkspaceSet = { workspaces: [{ id: "m", name: "m", layout: LAYOUT }, { id: "o", name: "o", layout: LAYOUT }], activeId: "m" };
    documentHeight(PAGE_HEIGHT);
    const { container } = render(
      <TilingRenderer
        tiles={TILES}
        config={CONFIG}
        workspaces={set}
        onWorkspacesChange={(): void => undefined}
        interaction={{ dragRecovery: { enable: false }, workspaces: { switch: { wheelSwipe: true } } }}
        renderTile={(): React.ReactNode => <div data-pane-body="">a</div>}
      />,
    );
    const root = container.querySelector<HTMLElement>(".hpt-root") as HTMLElement;
    gesture(root);
    expect(root.style.getPropertyValue("overscroll-behavior-x")).toBe("contain");
    expect(contained(root)).toBe("contain");
  });

  it("a host's own scroller above that can scroll: nothing contained", () => {
    documentHeight(PAGE_HEIGHT);
    let main: HTMLElement | null = null;
    const { root } = mount((child: React.ReactElement): React.ReactElement => (
      <main ref={(element: HTMLElement | null): void => { main = element; }} style={{ overflowY: "auto" }}>{child}</main>
    ));
    SIZES.set(main as unknown as HTMLElement, { scroll: 2000, client: 500 });
    gesture(root);
    expect(contained(root)).toBe("");
  });

  it("a host's scroller above with nothing to scroll: contained", () => {
    documentHeight(PAGE_HEIGHT);
    let main: HTMLElement | null = null;
    const { root } = mount((child: React.ReactElement): React.ReactElement => (
      <main ref={(element: HTMLElement | null): void => { main = element; }} style={{ overflowY: "auto" }}>{child}</main>
    ));
    SIZES.set(main as unknown as HTMLElement, { scroll: 500, client: 500 });
    gesture(root);
    expect(contained(root)).toBe("contain");
  });

  it("inside a shadow root, a scroller above its host still counts: nothing contained", () => {
    documentHeight(PAGE_HEIGHT);
    const main: HTMLElement = document.createElement("main");
    main.style.overflowY = "auto";
    SIZES.set(main, { scroll: 2000, client: 500 });
    const host: HTMLElement = document.createElement("div");
    main.appendChild(host);
    document.body.appendChild(main);
    const mountPoint: HTMLElement = document.createElement("div");
    host.attachShadow({ mode: "open" }).appendChild(mountPoint);
    const reactRoot: Root = createRoot(mountPoint);
    try {
      act((): void => {
        reactRoot.render(renderer());
      });
      const root = mountPoint.querySelector<HTMLElement>(".hpt-root") as HTMLElement;
      gesture(root);
      expect(contained(root)).toBe("");
    } finally {
      act((): void => {
        reactRoot.unmount();
      });
      main.remove();
    }
  });

  it("inside a frame: nothing contained (the parent page owns pull-to-refresh)", () => {
    const frame: HTMLIFrameElement = document.createElement("iframe");
    document.body.appendChild(frame);
    const frameDocument: Document = frame.contentDocument as Document;
    SIZES.set(frameDocument.documentElement, { scroll: 0, client: 0 });
    const reactRoot: Root = createRoot(frameDocument.body);
    try {
      act((): void => {
        reactRoot.render(renderer());
      });
      const root = frameDocument.querySelector<HTMLElement>(".hpt-root") as HTMLElement;
      expect(frame.contentWindow?.top).not.toBe(frame.contentWindow);
      gesture(root);
      expect(contained(root)).toBe("");
    } finally {
      act((): void => {
        reactRoot.unmount();
      });
      frame.remove();
    }
  });

  it("the host's own overscroll-behavior-y on the root wins", () => {
    documentHeight(PAGE_HEIGHT);
    const style: HTMLStyleElement = document.createElement("style");
    style.setAttribute("data-test", "");
    style.textContent = ".hpt-root { overscroll-behavior-y: none; }";
    document.head.appendChild(style);
    const { root } = mount();
    gesture(root);
    expect(contained(root)).toBe("");
  });

  it("a pointer decides on pointerover, before its first wheel", () => {
    documentHeight(PAGE_HEIGHT);
    const { root } = mount();
    gesture(root, "pointerover");
    expect(contained(root)).toBe("contain");
  });

  it("a re-render keeps the value written at the last gesture", () => {
    documentHeight(PAGE_HEIGHT);
    const { root, rerender } = mount();
    gesture(root);
    act((): void => {
      rerender();
    });
    expect(contained(root)).toBe("contain");
  });
});
