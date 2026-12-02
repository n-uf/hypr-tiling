/**
 * @jest-environment jsdom
 *
 * A stable pane keeps the scroll offsets of its scrollers through every move the renderer makes: the live drag's
 * lift, hold and drop, a swap, a master-stack reorder (React moves the keyed slot), maximize and restore, and a
 * keep-mounted workspace round trip (parked in the pool). jsdom has no scroll offsets: the scroll box model
 * (helpers/scroll-box-model.ts) gives them the browser's behaviour (a node that is removed and inserted again comes
 * back at 0, with no `scroll` event), as measured in Chromium. The memory's own properties and their mutant arm are
 * in pane-scroll-memory-properties.test.ts; these cases prove the renderer drives it at the right points.
 *
 * Geometry is stubbed as in held-drag-renderer.test.tsx: every leaf wrapper reports the rect the test puts in
 * `GEOMETRY`, the viewport is 1000×600 at the origin.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import type {
  TilingLayoutNode,
  TilingLeafNode,
  TilingRenderTileProps,
  TilingTile,
} from "../engine/types";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import { installScrollBoxModel, type ScrollBoxModel } from "./helpers/scroll-box-model";

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const GEOMETRY: Map<string, Box> = new Map<string, Box>();
const CONTAINER: { width: number; height: number } = { width: 1000, height: 600 };

function boxOf(element: HTMLElement): Box | null {
  const id: string | null = element.getAttribute("data-hpt-leaf");
  return id == null ? null : (GEOMETRY.get(id) ?? null);
}

function enclosingBox(element: HTMLElement): Box | null {
  const leafElement: HTMLElement | null = element.closest<HTMLElement>("[data-hpt-leaf]");
  return leafElement == null ? null : boxOf(leafElement);
}

const STUBBED: ReadonlyArray<[keyof HTMLElement, (element: HTMLElement) => unknown]> = [
  ["offsetParent", (element: HTMLElement): unknown => element.parentElement],
  ["offsetLeft", (element: HTMLElement): unknown => boxOf(element)?.x ?? 0],
  ["offsetTop", (element: HTMLElement): unknown => boxOf(element)?.y ?? 0],
  ["offsetWidth", (element: HTMLElement): unknown => enclosingBox(element)?.width ?? CONTAINER.width],
  ["offsetHeight", (element: HTMLElement): unknown => enclosingBox(element)?.height ?? CONTAINER.height],
  ["clientWidth", (): unknown => CONTAINER.width],
  ["clientHeight", (): unknown => CONTAINER.height],
];
const originals: Array<[keyof HTMLElement, PropertyDescriptor | undefined]> = [];
let originalRect: PropertyDescriptor | undefined;
let model: ScrollBoxModel;

beforeAll((): void => {
  model = installScrollBoxModel();
  originalRect = Object.getOwnPropertyDescriptor(Element.prototype, "getBoundingClientRect");
  Object.defineProperty(Element.prototype, "getBoundingClientRect", {
    configurable: true,
    value(this: Element): DOMRect {
      // `nodeType`, not `instanceof`: an element of another window's document reads its box too.
      const box: Box | null = this.nodeType === 1 ? enclosingBox(this as HTMLElement) : null;
      const x: number = box?.x ?? 0;
      const y: number = box?.y ?? 0;
      const width: number = box?.width ?? CONTAINER.width;
      const height: number = box?.height ?? CONTAINER.height;
      return { x, y, left: x, top: y, width, height, right: x + width, bottom: y + height, toJSON: (): void => undefined } as DOMRect;
    },
  });
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: (): void => undefined,
    removeEventListener: (): void => undefined,
  })) as unknown as typeof window.matchMedia;
  const globalScope = globalThis as unknown as { ResizeObserver?: unknown; PointerEvent?: typeof PointerEvent };
  if (typeof globalScope.ResizeObserver === "undefined") {
    class StubResizeObserver {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    globalScope.ResizeObserver = StubResizeObserver;
  }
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
  if (typeof window.requestAnimationFrame !== "function") {
    window.requestAnimationFrame = (callback: FrameRequestCallback): number =>
      window.setTimeout((): void => callback(Date.now()), 0) as unknown as number;
    window.cancelAnimationFrame = (handle: number): void => window.clearTimeout(handle);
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
  if (originalRect != null) {
    Object.defineProperty(Element.prototype, "getBoundingClientRect", originalRect);
  }
  for (const [name, descriptor] of originals) {
    if (descriptor != null) {
      Object.defineProperty(HTMLElement.prototype, name, descriptor);
    }
  }
  model.uninstall();
});

afterEach((): void => {
  cleanup();
  GEOMETRY.clear();
});

const leaf = (id: string, tileId: string): TilingLeafNode => ({ kind: "leaf", id, tileId });
const TILES: ReadonlyArray<TilingTile> = [
  { id: "a", title: "alpha" },
  { id: "b", title: "bravo" },
  { id: "c", title: "charlie" },
];
const CONFIG = { gapPx: 0, minPaneSizePx: 40, handleSizePx: 0 };
/** a | b */
const TWO: TilingLayoutNode = { kind: "split", id: "root", axis: "horizontal", ratio: 0.5, first: leaf("A", "a"), second: leaf("B", "b") };
/** b | a: the same leaves with their tiles swapped (each pane moves to the other slot). */
const TWO_SWAPPED: TilingLayoutNode = { ...TWO, first: leaf("A", "b"), second: leaf("B", "a") };
function master(order: ReadonlyArray<string>): TilingLayoutNode {
  const [first, second, third] = order.map((tileId: string): TilingLeafNode => leaf(`L${tileId}`, tileId));
  return {
    kind: "split",
    id: "m",
    axis: "horizontal",
    ratio: 0.6,
    layoutMode: "master",
    first: first!,
    second: { kind: "split", id: "stack", axis: "vertical", ratio: 0.5, first: second!, second: third! },
  };
}

function restGeometry(): void {
  GEOMETRY.set("a", { x: 0, y: 0, width: 500, height: 600 });
  GEOMETRY.set("b", { x: 500, y: 0, width: 500, height: 600 });
}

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

async function moveTo(x: number, y: number): Promise<void> {
  await act(async (): Promise<void> => {
    pointer(window, "pointermove", x, y);
    await wait(20);
  });
}

async function press(container: HTMLElement, tileId: string, x: number, y: number): Promise<void> {
  const header: HTMLElement | null = container.querySelector<HTMLElement>(`[data-hpt-leaf="${tileId}"] article header`);
  if (header == null) throw new Error(`no header for ${tileId}`);
  await act(async (): Promise<void> => {
    pointer(header, "pointerdown", x, y);
    await wait(5);
  });
}

async function release(x: number, y: number): Promise<void> {
  await act(async (): Promise<void> => {
    pointer(window, "pointerup", x, y);
    await wait(20);
  });
}

async function settle(): Promise<void> {
  await act(async (): Promise<void> => {
    await wait(700);
  });
}

/** The pane's root scroller (its article) and a nested one (the article's last element). */
function scrollersOf(container: HTMLElement, tileId: string): { root: HTMLElement; nested: HTMLElement } {
  const root: HTMLElement | null =
    container.querySelector<HTMLElement>(`[data-hpt-pane="${tileId}"] article`) ??
    container.querySelector<HTMLElement>(`[data-hpt-leaf="${tileId}"] article`);
  if (root == null) throw new Error(`no pane ${tileId}`);
  return { root, nested: root.lastElementChild as HTMLElement };
}

/** The visitor scrolls the pane: root 400 down, the nested scroller 300 down and 200 across. */
function scrollPane(container: HTMLElement, tileId: string): { root: HTMLElement; nested: HTMLElement } {
  const scrollers = scrollersOf(container, tileId);
  act((): void => {
    model.userScroll(scrollers.root, 400, 0);
    model.userScroll(scrollers.nested, 300, 200);
  });
  return scrollers;
}

function expectKept(scrollers: { root: HTMLElement; nested: HTMLElement }, when: string): void {
  expect([when, model.read(scrollers.root)]).toEqual([when, { top: 400, left: 0 }]);
  expect([when, model.read(scrollers.nested)]).toEqual([when, { top: 300, left: 200 }]);
}

function DragHost({ paneIdentity = "stable" }: { paneIdentity?: "stable" | "slot" | "auto" }): React.ReactElement {
  const [layout, setLayout] = React.useState<TilingLayoutNode>(TWO);
  return (
    <TilingRenderer
      layout={layout}
      tiles={TILES}
      config={CONFIG}
      paneIdentity={paneIdentity}
      dragPreview="indicator"
      heldLook="none"
      interaction={{
        dragRecovery: { enable: false },
        customCursor: false,
        paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
      }}
      onLayoutChange={setLayout}
    />
  );
}

describe("a stable pane keeps its scroll offsets through the live drag", (): void => {
  for (const paneIdentity of ["stable", "auto"] as const) {
    it(`lift, hold and drop on the other pane (paneIdentity "${paneIdentity}")`, async (): Promise<void> => {
      restGeometry();
      const { container } = render(<DragHost paneIdentity={paneIdentity} />);
      const scrollers = scrollPane(container, "a");
      await press(container, "a", 100, 20);
      GEOMETRY.set("b", { x: 0, y: 0, width: 1000, height: 600 });
      await moveTo(140, 60);
      expect(container.querySelector("[data-hpt-lifted]")).not.toBeNull();
      expectKept(scrollers, "lifted");
      await moveTo(960, 300);
      expectKept(scrollers, "held over b");
      GEOMETRY.set("a", { x: 500, y: 0, width: 500, height: 600 });
      GEOMETRY.set("b", { x: 0, y: 0, width: 500, height: 600 });
      await release(960, 300);
      expect(container.querySelector("[data-hpt-lifted]")).toBeNull();
      expectKept(scrollers, "dropped");
      await settle();
      expectKept(scrollers, "settled");
      // Every write the renderer made was instant.
      for (const write of model.writes) expect(write.via === "assign" ? "assign" : write.via).not.toBe("smooth");
    });
  }

  it("a lift, Escape, and a second lift before the first settled", async (): Promise<void> => {
    restGeometry();
    const { container } = render(<DragHost />);
    const scrollers = scrollPane(container, "a");
    await press(container, "a", 100, 20);
    GEOMETRY.set("b", { x: 0, y: 0, width: 1000, height: 600 });
    await moveTo(140, 60);
    await act(async (): Promise<void> => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await wait(20);
    });
    await release(140, 60);
    restGeometry();
    expectKept(scrollers, "cancelled");
    await press(container, "a", 100, 20);
    GEOMETRY.set("b", { x: 0, y: 0, width: 1000, height: 600 });
    await moveTo(160, 80);
    expectKept(scrollers, "lifted again");
    restGeometry();
    await release(300, 400);
    await settle();
    expectKept(scrollers, "home again");
  });

  it('paneIdentity "slot" writes no offsets (there is nothing to keep: a moved pane remounts)', async (): Promise<void> => {
    restGeometry();
    const { container } = render(<DragHost paneIdentity="slot" />);
    scrollPane(container, "a");
    const before: number = model.writes.length;
    await press(container, "a", 100, 20);
    GEOMETRY.set("b", { x: 0, y: 0, width: 1000, height: 600 });
    await moveTo(140, 60);
    restGeometry();
    await release(300, 400);
    await settle();
    expect(model.writes.length).toBe(before);
  });
});

describe("a stable pane keeps its scroll offsets through layout edits", (): void => {
  function Host({ layout, maximizedLeafId }: { layout: TilingLayoutNode; maximizedLeafId?: string | null }): React.ReactElement {
    return (
      <TilingRenderer
        layout={layout}
        tiles={TILES}
        config={CONFIG}
        paneIdentity="stable"
        maximizedLeafId={maximizedLeafId}
        interaction={{ dragRecovery: { enable: false }, paneSwitching: { showTabStrip: false, showSwitcherOverlay: false } }}
        onLayoutChange={(): void => undefined}
      />
    );
  }

  it("a swap moves each pane to the other slot", (): void => {
    restGeometry();
    const view = render(<Host layout={TWO} />);
    const a = scrollPane(view.container, "a");
    view.rerender(<Host layout={TWO_SWAPPED} />);
    // The same node, now in the other slot.
    expect(view.container.querySelector('[data-hpt-pane-slot="a"]')?.contains(a.root)).toBe(true);
    expectKept(a, "swapped");
    view.rerender(<Host layout={TWO} />);
    expectKept(a, "swapped back");
  });

  it("a scroll a pane makes in its own mount layout effect, before the keeper's first update, counts", (): void => {
    restGeometry();
    // The panes first appear in the renderer's first update (its mount commit measures the box). A pane that puts back
    // a saved offset in its own layout effect scrolls in that commit, before the keeper's componentDidUpdate: a
    // listener first attached there misses it, and the next move resets the pane to 0.
    function ScrollsAtMount({ args }: { args: TilingRenderTileProps }): React.ReactElement {
      const ref = React.useRef<HTMLElement | null>(null);
      React.useLayoutEffect((): void => {
        if (args.tile.id === "a" && ref.current != null) model.userScroll(ref.current, 400, 0);
      }, [args.tile.id]);
      return <article ref={ref} data-scrolls-at-mount={args.tile.id} />;
    }
    function MountHost({ layout }: { layout: TilingLayoutNode }): React.ReactElement {
      return (
        <TilingRenderer
          layout={layout}
          tiles={TILES}
          config={CONFIG}
          paneIdentity="stable"
          renderTile={(args: TilingRenderTileProps): React.ReactNode => <ScrollsAtMount args={args} />}
          interaction={{ dragRecovery: { enable: false }, paneSwitching: { showTabStrip: false, showSwitcherOverlay: false } }}
          onLayoutChange={(): void => undefined}
        />
      );
    }
    const view = render(<MountHost layout={TWO} />);
    const root: HTMLElement | null = view.container.querySelector<HTMLElement>('[data-scrolls-at-mount="a"]');
    if (root == null) throw new Error("no pane a");
    expect(model.read(root).top).toBe(400);
    view.rerender(<MountHost layout={TWO_SWAPPED} />);
    expect(view.container.querySelector('[data-hpt-pane-slot="a"]')?.contains(root)).toBe(true);
    expect(model.read(root).top).toBe(400);
  });

  it("the documented edge: a pane's own scroll to 0 in a layout effect of a moving commit comes back, in useEffect it stays", (): void => {
    restGeometry();
    function ToTop({ args, tick, phase }: { args: TilingRenderTileProps; tick: number; phase: "layout" | "passive" }): React.ReactElement {
      const ref = React.useRef<HTMLElement | null>(null);
      const toTop = (): void => {
        if (args.tile.id === "a" && tick > 0 && ref.current != null) ref.current.scrollTop = 0;
      };
      React.useLayoutEffect((): void => {
        if (phase === "layout") toTop();
      });
      React.useEffect((): void => {
        if (phase === "passive") toTop();
      });
      return <article ref={ref} data-totop={args.tile.id} />;
    }
    for (const phase of ["layout", "passive"] as const) {
      function ToTopHost({ layout, tick }: { layout: TilingLayoutNode; tick: number }): React.ReactElement {
        return (
          <TilingRenderer
            layout={layout}
            tiles={TILES}
            config={CONFIG}
            paneIdentity="stable"
            renderTile={(args: TilingRenderTileProps): React.ReactNode => <ToTop args={args} tick={tick} phase={phase} />}
            interaction={{ dragRecovery: { enable: false }, paneSwitching: { showTabStrip: false, showSwitcherOverlay: false } }}
            onLayoutChange={(): void => undefined}
          />
        );
      }
      const view = render(<ToTopHost layout={TWO} tick={0} />);
      const pane: HTMLElement = view.container.querySelector<HTMLElement>('[data-totop="a"]')!;
      act((): void => model.userScroll(pane, 400, 0));
      // A swap moves pane a, and in the same commit it scrolls itself to the top.
      act((): void => view.rerender(<ToTopHost layout={TWO_SWAPPED} tick={1} />));
      expect([phase, model.read(pane).top]).toEqual([phase, phase === "layout" ? 400 : 0]);
      view.unmount();
    }
  });

  it("a master-stack reorder (React moves the keyed slot, the pool sees no change of parent)", (): void => {
    const view = render(<Host layout={master(["a", "b", "c"])} />);
    const a = scrollPane(view.container, "a");
    const c = scrollersOf(view.container, "c");
    act((): void => model.userScroll(c.root, 250, 0));
    view.rerender(<Host layout={master(["b", "c", "a"])} />);
    expectKept(a, "reordered");
    expect(model.read(c.root).top).toBe(250);
    view.rerender(<Host layout={master(["c", "a", "b"])} />);
    expectKept(a, "reordered again");
    expect(model.read(c.root).top).toBe(250);
  });

  it("the maximized pane keeps its offsets through maximize and restore", (): void => {
    restGeometry();
    const view = render(<Host layout={TWO} maximizedLeafId={null} />);
    const a = scrollPane(view.container, "a");
    view.rerender(<Host layout={TWO} maximizedLeafId="A" />);
    expectKept(a, "maximized");
    view.rerender(<Host layout={TWO} maximizedLeafId={null} />);
    expectKept(a, "restored");
  });

  it("a commit that moves nothing writes nothing, and a pane's own scroll in its layout effect is kept", (): void => {
    restGeometry();
    /** Follows its bottom: scrolls itself to 900 in a layout effect whenever `tick` changes. */
    function Follower({ args, tick }: { args: TilingRenderTileProps; tick: number }): React.ReactElement {
      const ref = React.useRef<HTMLElement | null>(null);
      const follows: boolean = args.tile.id === "a";
      React.useLayoutEffect((): void => {
        if (follows && tick > 0 && ref.current != null) ref.current.scrollTo({ top: 900, behavior: "instant" });
      }, [follows, tick]);
      return (
        <article ref={ref} data-follower={args.tile.id}>
          {args.tile.title}
        </article>
      );
    }
    function SelfHost({ layout, tick }: { layout: TilingLayoutNode; tick: number }): React.ReactElement {
      return (
        <TilingRenderer
          layout={layout}
          tiles={TILES}
          config={CONFIG}
          paneIdentity="stable"
          renderTile={(args: TilingRenderTileProps): React.ReactNode => <Follower args={args} tick={tick} />}
          interaction={{ dragRecovery: { enable: false }, paneSwitching: { showTabStrip: false, showSwitcherOverlay: false } }}
          onLayoutChange={(): void => undefined}
        />
      );
    }
    const view = render(<SelfHost layout={TWO} tick={0} />);
    const follower: HTMLElement = view.container.querySelector<HTMLElement>('[data-follower="a"]')!;
    act((): void => model.userScroll(follower, 400, 0));
    const before: number = model.writes.length;
    // A re-render with nothing moved.
    view.rerender(<SelfHost layout={TWO} tick={0} />);
    expect(model.writes.length).toBe(before);
    // A commit that changes the layout (a new ratio: nothing moves), with the pane scrolling itself in it.
    view.rerender(<SelfHost layout={{ ...TWO, ratio: 0.4 }} tick={1} />);
    expect(model.read(follower).top).toBe(900);
    // The pane's own write is the only one.
    expect(model.writes.length - before).toBe(1);
  });
});

describe("a parked pane keeps its scroll offsets (keep-mounted workspaces)", (): void => {
  const SET = (activeId: string): TilingWorkspaceSet => ({
    workspaces: [
      { id: "main", name: "Main", layout: TWO },
      { id: "ops", name: "Ops", layout: { ...TWO, id: "ops-root", first: leaf("OA", "a"), second: leaf("OC", "c") } },
    ],
    activeId,
  });
  function SetHost({ activeId }: { activeId: string }): React.ReactElement {
    return (
      <TilingRenderer
        workspaces={SET(activeId)}
        onWorkspacesChange={(): void => undefined}
        inactiveWorkspaces="keep-mounted"
        tiles={TILES}
        config={CONFIG}
        paneIdentity="stable"
        interaction={{ dragRecovery: { enable: false }, paneSwitching: { showTabStrip: false, showSwitcherOverlay: false } }}
      />
    );
  }

  it("a round trip: b parks while ops is shown and comes back scrolled", (): void => {
    restGeometry();
    const view = render(<SetHost activeId="main" />);
    const b = scrollPane(view.container, "b");
    view.rerender(<SetHost activeId="ops" />);
    expect(b.root.closest("[data-hpt-pane-pool]")).not.toBeNull();
    view.rerender(<SetHost activeId="main" />);
    expect(b.root.closest("[data-hpt-pane-pool]")).toBeNull();
    expectKept(b, "shown again");
  });

  it("coming back to a maximized workspace: the restore moves b again before paint, and it keeps its offsets", (): void => {
    restGeometry();
    /** Holds the maximize and applies every report: back on main, the remembered maximize is restored in a second commit. */
    function EchoHost({ activeId }: { activeId: string }): React.ReactElement {
      const [maximized, setMaximized] = React.useState<string | null>("B");
      return (
        <TilingRenderer
          workspaces={SET(activeId)}
          onWorkspacesChange={(): void => undefined}
          inactiveWorkspaces="keep-mounted"
          tiles={TILES}
          config={CONFIG}
          paneIdentity="stable"
          interaction={{ dragRecovery: { enable: false }, paneSwitching: { showTabStrip: false, showSwitcherOverlay: false } }}
          maximizedLeafId={maximized}
          onMaximizedLeafChange={setMaximized}
        />
      );
    }
    const shownTiles = (container: HTMLElement): string[] =>
      [...container.querySelectorAll<HTMLElement>("[data-hpt-leaf]")]
        // Shown: not in the pool, and not in a place the frame doesn't draw (behind the maximized pane).
        .filter((wrapper: HTMLElement): boolean => wrapper.closest("[data-hpt-pane-pool], [data-hpt-undrawn]") == null)
        .map((wrapper: HTMLElement): string => wrapper.getAttribute("data-hpt-leaf") ?? "");
    const view = render(<EchoHost activeId="main" />);
    expect(shownTiles(view.container)).toEqual(["b"]);
    const b = scrollPane(view.container, "b");
    view.rerender(<EchoHost activeId="ops" />);
    expect(b.root.closest("[data-hpt-pane-pool]")).not.toBeNull();
    view.rerender(<EchoHost activeId="main" />);
    expect(shownTiles(view.container)).toEqual(["b"]);
    expectKept(b, "shown again, maximized");
  });
});
