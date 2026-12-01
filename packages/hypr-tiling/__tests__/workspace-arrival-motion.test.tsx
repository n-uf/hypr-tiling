/**
 * @jest-environment jsdom
 *
 * A change that lands after a workspace switch but before the switched-to workspace's first painted frame does not
 * animate: no frame showed where it would start from. A change one frame later glides as usual.
 *
 * jsdom has no layout, so the offset geometry the leaf motion reads is stubbed: each leaf wrapper (`[data-hpt-leaf]`,
 * keyed by tile id) reports the rect in `GEOMETRY`, which the host below sets as it renders; every other element is a
 * 1000×600 box.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import type { TilingLayoutNode, TilingLeafNode, TilingTile } from "../engine/types";
import type { TilingWorkspaceSet } from "../engine/workspace-set";

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const GEOMETRY: Map<string, Box> = new Map<string, Box>();
const CONTAINER: Box = { x: 0, y: 0, width: 1000, height: 600 };

function boxOf(element: HTMLElement): Box | null {
  const id: string | null = element.getAttribute("data-hpt-leaf");
  return id == null ? null : (GEOMETRY.get(id) ?? null);
}

function sizeOf(element: HTMLElement): Box | null {
  const leafElement: HTMLElement | null = element.closest<HTMLElement>("[data-hpt-leaf]");
  return leafElement == null ? null : boxOf(leafElement);
}

const STUBBED: ReadonlyArray<[keyof HTMLElement, (element: HTMLElement) => unknown]> = [
  ["offsetParent", (element: HTMLElement): unknown => element.parentElement],
  ["offsetLeft", (element: HTMLElement): unknown => boxOf(element)?.x ?? 0],
  ["offsetTop", (element: HTMLElement): unknown => boxOf(element)?.y ?? 0],
  ["offsetWidth", (element: HTMLElement): unknown => sizeOf(element)?.width ?? CONTAINER.width],
  ["offsetHeight", (element: HTMLElement): unknown => sizeOf(element)?.height ?? CONTAINER.height],
];
const originals: Array<[keyof HTMLElement, PropertyDescriptor | undefined]> = [];

beforeAll((): void => {
  if (typeof window.requestAnimationFrame !== "function") {
    window.requestAnimationFrame = (callback: FrameRequestCallback): number =>
      window.setTimeout((): void => callback(Date.now()), 16) as unknown as number;
    window.cancelAnimationFrame = (handle: number): void => window.clearTimeout(handle);
  }
  window.matchMedia =((query: string) => ({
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
  for (const [name, read] of STUBBED) {
    originals.push([name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)]);
    Object.defineProperty(HTMLElement.prototype, name, {
      configurable: true,
      get(this: HTMLElement): unknown {
        return read(this);
      },
    });
  }
});

afterAll((): void => {
  for (const [name, descriptor] of originals) {
    if (descriptor != null) {
      Object.defineProperty(HTMLElement.prototype, name, descriptor);
    }
  }
});

afterEach((): void => {
  cleanup();
  GEOMETRY.clear();
});

const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: id });
const pair = (id: string, first: string, second: string): TilingLayoutNode => ({
  kind: "split",
  id,
  axis: "horizontal",
  ratio: 0.5,
  first: leaf(first),
  second: leaf(second),
});
const TILES: ReadonlyArray<TilingTile> = ["a", "b", "c", "d"].map((id: string): TilingTile => ({ id, title: id }));
const CONFIG = { gapPx: 0, minPaneSizePx: 40, handleSizePx: 0 };

function setOf(activeId: string): TilingWorkspaceSet {
  return {
    activeId,
    workspaces: [
      { id: "A", name: "A", layout: pair("ra", "a", "b") },
      { id: "B", name: "B", layout: pair("rb", "c", "d") },
    ],
  };
}

const HALF_LEFT: Box = { x: 0, y: 0, width: 500, height: 600 };
const HALF_RIGHT: Box = { x: 500, y: 0, width: 500, height: 600 };
const FULL: Box = { x: 0, y: 0, width: 1000, height: 600 };

/** Where each pane is laid out: two halves, or one pane over the whole viewport when maximized. */
function layOut(activeId: string, maximized: string | null): void {
  GEOMETRY.clear();
  const [first, second] = activeId === "A" ? ["a", "b"] : ["c", "d"];
  GEOMETRY.set(first, maximized === first ? FULL : HALF_LEFT);
  GEOMETRY.set(second, maximized === second ? FULL : HALF_RIGHT);
}

/**
 * A host that holds the maximize. With `maximizeOnArrival`, it maximizes `c` from its own layout effect in the commit
 * that switches to B: after the switch, before the browser paints.
 */
function Host({
  activeId,
  maximizeOnArrival = false,
  maximize = null,
}: {
  activeId: string;
  maximizeOnArrival?: boolean;
  maximize?: string | null;
}): React.ReactElement {
  const [maximized, setMaximized] = React.useState<string | null>(maximize);
  const shownRef = React.useRef<string>(activeId);
  React.useLayoutEffect((): void => {
    if (shownRef.current !== activeId) {
      shownRef.current = activeId;
      if (maximizeOnArrival) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- the case under test: a host that changes its state in the switching commit, before paint
        setMaximized("c");
      }
    }
  }, [activeId, maximizeOnArrival]);
  React.useEffect((): void => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a host applying a maximize after paint, as a late store would
    setMaximized(maximize);
  }, [maximize]);
  layOut(activeId, maximized);
  return (
    <TilingRenderer
      workspaces={setOf(activeId)}
      onWorkspacesChange={(): void => undefined}
      tiles={TILES}
      config={CONFIG}
      maximizedLeafId={maximized}
      onMaximizedLeafChange={(leafId: string | null): void => {
        setMaximized(leafId);
      }}
    />
  );
}

function wrapperOf(container: HTMLElement, tileId: string): HTMLElement {
  return container.querySelector<HTMLElement>(`[data-hpt-leaf="${tileId}"]`)!;
}

/** Nothing the leaf motion writes is on the wrapper or its frame layer: the pane is drawn where it is laid out. */
function atRest(wrapper: HTMLElement): boolean {
  const frame: HTMLElement | null = wrapper.querySelector<HTMLElement>(":scope > [data-hpt-leaf-frame]");
  return (wrapper.getAttribute("style") ?? "") === "" && (frame == null || frame.style.display === "none");
}

const nextFrames = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 50));

describe("a change before a switched-to workspace's first paint", (): void => {
  it("does not glide: a maximize the host sets in the switching commit is drawn in place", async () => {
    const view = render(<Host activeId="A" maximizeOnArrival />);
    await act(async (): Promise<void> => nextFrames());
    act((): void => {
      view.rerender(<Host activeId="B" maximizeOnArrival />);
    });
    const c: HTMLElement = wrapperOf(view.container, "c");
    expect(c.closest("[data-hpt-leaf]")).not.toBeNull();
    expect(atRest(c)).toBe(true);
  });

  it("the window closes at the next frame: a maximize applied a frame later glides", async () => {
    const view = render(<Host activeId="A" />);
    await act(async (): Promise<void> => nextFrames());
    act((): void => {
      view.rerender(<Host activeId="B" />);
    });
    await act(async (): Promise<void> => nextFrames());
    act((): void => {
      view.rerender(<Host activeId="B" maximize="c" />);
    });
    expect(atRest(wrapperOf(view.container, "c"))).toBe(false);
  });
});
