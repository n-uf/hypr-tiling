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
import type {
  TilingClientPoint,
  TilingCommandHandle,
  TilingExternalDragHover,
  TilingLayoutNode,
  TilingLeafNode,
  TilingTile,
  TilingWorkspaceSwitchEvent,
  TilingWorkspaceTabDragHover,
} from "../engine/types";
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

  it("under StrictMode, back from an empty workspace: a maximize the host sets in the switching commit is drawn in place", async () => {
    // An empty workspace mounts no inner renderer, so coming back mounts a new one with the arrival. StrictMode then
    // runs its effects, their cleanups and the effects again: the window must still be open after that.
    function EmptyHost({ activeId }: { activeId: string }): React.ReactElement {
      const [maximized, setMaximized] = React.useState<string | null>(null);
      const shownRef = React.useRef<string>(activeId);
      React.useLayoutEffect((): void => {
        if (shownRef.current !== activeId) {
          shownRef.current = activeId;
          // An explicit value, not a toggle: a doubled effect sets the same thing.
          // eslint-disable-next-line react-hooks/set-state-in-effect -- the case under test: a host that changes its state in the switching commit, before paint
          if (activeId === "A") setMaximized("a");
        }
      }, [activeId]);
      layOut(activeId, maximized);
      return (
        <TilingRenderer
          workspaces={{
            activeId,
            workspaces: [
              { id: "A", name: "A", layout: pair("ra", "a", "b") },
              { id: "E", name: "E", layout: null },
            ],
          }}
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
    const view = render(
      <React.StrictMode>
        <EmptyHost activeId="A" />
      </React.StrictMode>,
    );
    await act(async (): Promise<void> => nextFrames());
    act((): void => {
      view.rerender(
        <React.StrictMode>
          <EmptyHost activeId="E" />
        </React.StrictMode>,
      );
    });
    await act(async (): Promise<void> => nextFrames());
    act((): void => {
      view.rerender(
        <React.StrictMode>
          <EmptyHost activeId="A" />
        </React.StrictMode>,
      );
    });
    const a: HTMLElement = wrapperOf(view.container, "a");
    expect(GEOMETRY.get("a")).toBe(FULL);
    expect(atRest(a)).toBe(true);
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

describe("an echo host never paints a frame it will change", (): void => {
  type Route = "host" | "command" | "reveal";

  /** A host that holds the set and the maximize and applies every report; it lays the panes out as it renders. */
  function RouteHost({
    handle,
    switchRef,
    transition,
  }: {
    handle: React.RefObject<TilingCommandHandle | null>;
    switchRef: { current: ((activeId: string) => void) | null };
    transition: boolean;
  }): React.ReactElement {
    const [set, setSet] = React.useState<TilingWorkspaceSet>(setOf("A"));
    const [maximized, setMaximized] = React.useState<string | null>("a");
    React.useImperativeHandle(
      switchRef as React.RefObject<((activeId: string) => void) | null>,
      (): ((activeId: string) => void) =>
        (activeId: string): void =>
          setSet((current: TilingWorkspaceSet): TilingWorkspaceSet => ({ ...current, activeId })),
      [],
    );
    layOut(set.activeId, maximized);
    return (
      <TilingRenderer
        ref={handle}
        workspaces={set}
        onWorkspacesChange={setSet}
        tiles={TILES}
        config={CONFIG}
        interaction={transition ? { workspaces: { switch: { transition: "slide" } } } : undefined}
        maximizedLeafId={maximized}
        onMaximizedLeafChange={(leafId: string | null): void => {
          setMaximized(leafId);
        }}
      />
    );
  }

  /** What is drawn: each placed pane's wrapper at rest or not, and which pane fills the viewport. */
  function frame(container: HTMLElement): { atRest: boolean; full: string[] } {
    const wrappers: HTMLElement[] = [...container.querySelectorAll<HTMLElement>("[data-hpt-leaf]")].filter(
      (wrapper: HTMLElement): boolean => wrapper.closest("[data-hpt-workspace-transition-clone]") == null,
    );
    return {
      atRest: wrappers.every((wrapper: HTMLElement): boolean => atRest(wrapper)),
      full: wrappers
        .filter((wrapper: HTMLElement): boolean => GEOMETRY.get(wrapper.getAttribute("data-hpt-leaf") ?? "") === FULL)
        .map((wrapper: HTMLElement): string => wrapper.getAttribute("data-hpt-leaf") ?? ""),
    };
  }

  for (const transition of [false, true]) {
    for (const route of ["host", "command", "reveal"] as Route[]) {
      it(`coming back to a maximized workspace (${route}${transition ? ", slide transition" : ""}): the first frame is the last`, async () => {
        const handle: React.RefObject<TilingCommandHandle | null> = React.createRef<TilingCommandHandle | null>();
        const switchRef: { current: ((activeId: string) => void) | null } = { current: null };
        const view = render(<RouteHost handle={handle} switchRef={switchRef} transition={transition} />);
        await act(async (): Promise<void> => nextFrames());
        act((): void => switchRef.current?.("B"));
        await act(async (): Promise<void> => nextFrames());
        let first: { atRest: boolean; full: string[] } | null = null;
        act((): void => {
          if (route === "host") switchRef.current?.("A");
          else if (route === "command") handle.current?.dispatch({ kind: "switch-workspace", workspaceId: "A" });
          else handle.current?.dispatch({ kind: "reveal-tile", tileId: "b" });
        });
        window.requestAnimationFrame((): void => {
          first = frame(view.container);
        });
        await act(async (): Promise<void> => nextFrames());
        expect(first).toEqual({ atRest: true, full: ["a"] });
        expect(frame(view.container)).toEqual({ atRest: true, full: ["a"] });
      });
    }
  }
});

describe("an echo host never paints a frame it will change: routes that move a pane in", (): void => {
  type MoveRoute = "move with follow" | "tab drop" | "spring load";

  /** Every pane of the active workspace, in reading order, gets an equal column; the maximized one fills the viewport. */
  function layOutSet(set: TilingWorkspaceSet, maximized: string | null): void {
    GEOMETRY.clear();
    const tiles: string[] = [];
    const walk = (node: TilingLayoutNode | null | undefined): void => {
      if (node == null) return;
      if (node.kind === "leaf") tiles.push(node.tileId);
      else if (node.kind === "split") {
        walk(node.first);
        walk(node.second);
      }
    };
    walk(set.workspaces.find((workspace): boolean => workspace.id === set.activeId)?.layout);
    const width: number = CONTAINER.width / Math.max(1, tiles.length);
    tiles.forEach((tile: string, index: number): void => {
      GEOMETRY.set(tile, tile === maximized ? FULL : { x: index * width, y: 0, width, height: CONTAINER.height });
    });
  }

  /** The tab strip is the band above the renderer (y < 0, clear of every pane): x < 500 is A's tab, x ≥ 500 is B's. */
  function tabStrip(point: TilingClientPoint): TilingExternalDragHover | null {
    if (point.y >= 0) return null;
    const workspaceId: string = point.x < 500 ? "A" : "B";
    const hover: TilingWorkspaceTabDragHover = { kind: "workspace-tab", targetId: `tab:${workspaceId}`, workspaceId, point };
    return hover;
  }

  /**
   * A host that holds the set and the maximize and applies every report. At the switch back to A it asks for the
   * next animation frame: the first frame painted after the switch.
   */
  function MoveHost({
    handle,
    switchRef,
    route,
    transition,
    onFirstFrame,
  }: {
    handle: React.RefObject<TilingCommandHandle | null>;
    switchRef: { current: ((activeId: string) => void) | null };
    route: MoveRoute;
    transition: boolean;
    onFirstFrame: () => void;
  }): React.ReactElement {
    const hoverRef = lastHover;
    const [set, setSet] = React.useState<TilingWorkspaceSet>(setOf("A"));
    const [maximized, setMaximized] = React.useState<string | null>("a");
    React.useImperativeHandle(
      switchRef as React.RefObject<((activeId: string) => void) | null>,
      (): ((activeId: string) => void) =>
        (activeId: string): void =>
          setSet((current: TilingWorkspaceSet): TilingWorkspaceSet => ({ ...current, activeId })),
      [],
    );
    layOutSet(set, maximized);
    return (
      <TilingRenderer
        ref={handle}
        workspaces={set}
        onWorkspacesChange={setSet}
        onWorkspaceSwitch={(event: TilingWorkspaceSwitchEvent): void => {
          if (event.to === "A") window.requestAnimationFrame(onFirstFrame);
        }}
        tiles={TILES}
        config={CONFIG}
        interaction={{
          dragRecovery: { enable: false },
          paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
          workspaces: {
            ...(transition ? { switch: { transition: "slide" as const } } : {}),
            ...(route === "tab drop" ? { followMovedLeaf: true } : {}),
            ...(route === "spring load" ? { springLoad: { dwellMs: SPRING_DWELL_MS } } : {}),
          },
        }}
        resolveExternalDragHover={tabStrip}
        onExternalDragHoverChange={(hover: TilingExternalDragHover | null): void => {
          hoverRef.current = hover;
        }}
        maximizedLeafId={maximized}
        onMaximizedLeafChange={(leafId: string | null): void => {
          setMaximized(leafId);
        }}
      />
    );
  }

  const SPRING_DWELL_MS: number = 120;
  /** The external hover the renderer last resolved (its drag frames are coalesced, so a move lands a frame later). */
  const lastHover: { current: TilingExternalDragHover | null } = { current: null };
  const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

  function pointer(target: EventTarget, type: string, x: number, y: number): void {
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: "mouse",
        button: 0,
        buttons: type === "pointerup" ? 0 : 1,
        clientX: x,
        clientY: y,
      }),
    );
  }

  /** Waits (in act) until `done()` holds, or fails after `limitMs`. */
  async function until(what: string, done: () => boolean, limitMs: number = 3000): Promise<void> {
    const started: number = Date.now();
    await act(async (): Promise<void> => {
      while (!done()) {
        if (Date.now() - started > limitMs) throw new Error(`timed out waiting for ${what}`);
        await wait(20);
      }
    });
  }

  async function pointerStep(target: EventTarget, type: string, x: number, y: number, ms: number = 40): Promise<void> {
    await act(async (): Promise<void> => {
      pointer(target, type, x, y);
      await wait(ms);
    });
  }

  /** Placed panes (not in a transition clone, not the lifted pane the pointer holds): at rest, and which fills the viewport. */
  function frame(container: HTMLElement): { atRest: boolean; full: string[] } {
    const wrappers: HTMLElement[] = [...container.querySelectorAll<HTMLElement>("[data-hpt-leaf]")].filter(
      (wrapper: HTMLElement): boolean =>
        wrapper.closest("[data-hpt-workspace-transition-clone]") == null && wrapper.closest("[data-hpt-lifted]") == null,
    );
    return {
      atRest: wrappers.every((wrapper: HTMLElement): boolean => atRest(wrapper)),
      full: wrappers
        .filter((wrapper: HTMLElement): boolean => GEOMETRY.get(wrapper.getAttribute("data-hpt-leaf") ?? "") === FULL)
        .map((wrapper: HTMLElement): string => wrapper.getAttribute("data-hpt-leaf") ?? ""),
    };
  }

  // A drag hit-tests rects: every element reports its leaf's box (else the viewport's), as `offset*` do above.
  let originalRect: PropertyDescriptor | undefined;
  beforeAll((): void => {
    originalRect = Object.getOwnPropertyDescriptor(Element.prototype, "getBoundingClientRect");
    Object.defineProperty(Element.prototype, "getBoundingClientRect", {
      configurable: true,
      value(this: Element): DOMRect {
        const box: Box = (this.nodeType === 1 ? sizeOf(this as HTMLElement) : null) ?? CONTAINER;
        const leafBox: Box | null =
          this.nodeType === 1 ? boxOf((this as HTMLElement).closest<HTMLElement>("[data-hpt-leaf]") ?? (this as HTMLElement)) : null;
        const { x, y } = leafBox ?? CONTAINER;
        const { width, height } = box;
        return { x, y, left: x, top: y, width, height, right: x + width, bottom: y + height, toJSON: (): void => undefined } as DOMRect;
      },
    });
    const globalScope = globalThis as unknown as { PointerEvent?: typeof PointerEvent };
    if (typeof globalScope.PointerEvent === "undefined") {
      class StubPointerEvent extends MouseEvent {
        readonly pointerId: number;
        readonly pointerType: string;
        constructor(type: string, init: PointerEventInit = {}) {
          super(type, init);
          this.pointerId = init.pointerId ?? 0;
          this.pointerType = init.pointerType ?? "mouse";
        }
      }
      globalScope.PointerEvent = StubPointerEvent as unknown as typeof PointerEvent;
    }
  });
  afterAll((): void => {
    if (originalRect != null) Object.defineProperty(Element.prototype, "getBoundingClientRect", originalRect);
  });

  for (const transition of [false, true]) {
    for (const route of ["move with follow", "tab drop", "spring load"] as MoveRoute[]) {
      it(`coming back to a maximized workspace with a pane moved in (${route}${transition ? ", slide transition" : ""}): the first frame is the last`, async () => {
        const handle: React.RefObject<TilingCommandHandle | null> = React.createRef<TilingCommandHandle | null>();
        const switchRef: { current: ((activeId: string) => void) | null } = { current: null };
        let first: { atRest: boolean; full: string[] } | null = null;
        const view = render(
          <MoveHost
            handle={handle}
            switchRef={switchRef}
            route={route}
            transition={transition}
            onFirstFrame={(): void => {
              first = frame(view.container);
            }}
          />,
        );
        await act(async (): Promise<void> => nextFrames());
        act((): void => switchRef.current?.("B"));
        // Past the slide into B, so the drag starts on a settled workspace.
        await act(async (): Promise<void> => nextFrames());
        await until(
          "the slide into B to end",
          (): boolean => document.querySelector("[data-hpt-workspace-transition-clone]") == null,
        );
        if (route === "move with follow") {
          act((): void => {
            handle.current?.dispatch({ kind: "move-leaf-to-workspace", leafId: "c", workspaceId: "A", follow: true });
          });
        } else {
          // Lift c by its header, then carry it to A's tab.
          const header: HTMLElement | null = view.container.querySelector<HTMLElement>('article[data-leaf-id="c"] header');
          if (header == null) throw new Error("no header for c");
          await pointerStep(header, "pointerdown", 100, 60);
          await pointerStep(window, "pointermove", 140, 100);
          await until("c to be lifted", (): boolean => document.querySelector("[data-hpt-lifted]") != null);
          lastHover.current = null;
          await pointerStep(window, "pointermove", 200, -12);
          await until("the hover over A's tab", (): boolean => lastHover.current?.kind === "workspace-tab");
          if (route === "tab drop") await pointerStep(window, "pointerup", 200, -12);
          else await until("the spring load into A", (): boolean => first != null, SPRING_DWELL_MS + 3000);
        }
        await act(async (): Promise<void> => nextFrames());
        // A pane carried in on a spring-loaded tab is still held: A's whole tree is drawn, from its first frame.
        const full: string[] = route === "spring load" ? [] : ["a"];
        expect([route, first]).toEqual([route, { atRest: true, full }]);
        expect([route, frame(view.container)]).toEqual([route, { atRest: true, full }]);
        if (route === "spring load") await pointerStep(window, "pointerup", 200, 300);
      });
    }
  }
});
