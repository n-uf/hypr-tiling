/**
 * @jest-environment jsdom
 *
 * A maximize or restore that shows or hides the renderer's own pane tab strip glides. The strip sits in the
 * renderer's root beside the viewport, so the viewport shrinks and (for a strip above it) moves down in the commit
 * that maximizes. That is not a resize the host made: the root keeps its size. Every pane stays where it is on screen
 * for the first frame (its drawn rect is carried by the viewport's move) and glides from there. A resize the host
 * makes (the root and the viewport both change size) still snaps, and a rect no frame showed still never starts a
 * glide.
 *
 * jsdom has no layout: `helpers/offset-geometry.ts` lays out the root, the viewport (less a 34 px band for each pane
 * tab strip drawn beside it) and the leaves (two halves; with a strip, the one drawn pane fills the viewport).
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import type {
  TilingCommandHandle,
  TilingInteractionCapabilities,
  TilingLayoutNode,
  TilingLeafNode,
  TilingTile,
} from "../engine/types";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import { HELD_THUMBNAIL_SCALE } from "../engine/held-look";
import { createOffsetGeometry, type Box, type OffsetGeometry } from "./helpers/offset-geometry";

const geometry: OffsetGeometry = createOffsetGeometry();
/** What `(prefers-reduced-motion: reduce)` answers. */
let REDUCED_MOTION: boolean = false;

beforeAll((): void => {
  window.matchMedia = ((query: string) => ({
    get matches(): boolean {
      return REDUCED_MOTION && query.includes("reduce");
    },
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
  if (typeof window.requestAnimationFrame !== "function") {
    window.requestAnimationFrame = (callback: FrameRequestCallback): number =>
      window.setTimeout((): void => callback(Date.now()), 0) as unknown as number;
    window.cancelAnimationFrame = (handle: number): void => window.clearTimeout(handle);
  }
  geometry.install();
});

afterAll((): void => {
  geometry.restore();
});

afterEach((): void => {
  cleanup();
  geometry.reset();
  REDUCED_MOTION = false;
});

const leaf = (id: string, tileId: string): TilingLeafNode => ({ kind: "leaf", id, tileId });
const TILES: ReadonlyArray<TilingTile> = [
  { id: "a", title: "a" },
  { id: "b", title: "b" },
];
const CONFIG = { gapPx: 0, minPaneSizePx: 40, handleSizePx: 0 };
const LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: leaf("left", "a"),
  second: leaf("right", "b"),
};

function interaction(placement: "top" | "bottom" = "top"): TilingInteractionCapabilities {
  return {
    maximize: { enable: true },
    paneSwitching: { showTabStrip: "maximized", showSwitcherOverlay: false, tabStrip: { placement } },
  };
}

function Renderer({
  maximized,
  placement = "top",
  layout = LAYOUT,
}: {
  maximized: string | null;
  placement?: "top" | "bottom";
  layout?: TilingLayoutNode;
}): React.ReactElement {
  return (
    <TilingRenderer
      layout={layout}
      tiles={TILES}
      config={CONFIG}
      interaction={interaction(placement)}
      maximizedLeafId={maximized}
      onMaximizedLeafChange={(): void => undefined}
      onLayoutChange={(): void => undefined}
    />
  );
}

function wrapperOf(container: HTMLElement, tileId: string): HTMLElement {
  return container.querySelector<HTMLElement>(`[data-hpt-leaf="${tileId}"]`)!;
}

function frameOf(wrapper: HTMLElement): HTMLElement {
  return wrapper.querySelector<HTMLElement>(":scope > [data-hpt-leaf-frame]")!;
}

function viewportOf(container: HTMLElement): HTMLElement {
  return container.querySelector<HTMLElement>("[data-hpt-viewport]")!;
}

/** Whether the pane tab strip is drawn (a tablist outside the viewport). */
function stripShown(container: HTMLElement): boolean {
  return [...container.querySelectorAll('[role="tablist"]')].some((list) => list.closest("[data-hpt-viewport]") == null);
}

function expectAtRest(wrapper: HTMLElement): void {
  expect(wrapper.getAttribute("style") ?? "").toBe("");
  expect(frameOf(wrapper).style.display).toBe("none");
}

/** The first frame draws the pane at `drawn` (viewport px, translated from where it is laid out), at the drawn size. */
function expectDrawnAt(wrapper: HTMLElement, translate: string, size: { width: number; height: number }): void {
  expect(wrapper.style.transform).toBe(translate);
  expect(frameOf(wrapper).style.display).toBe("block");
  expect(frameOf(wrapper).style.width).toBe(`${size.width}px`);
  expect(frameOf(wrapper).style.height).toBe(`${size.height}px`);
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Let a frame of the leaf motion's loop end: the panes' rects so far are on screen. */
async function showOnAFrame(): Promise<void> {
  await act(async (): Promise<void> => {
    await wait(50);
  });
}

async function settle(): Promise<void> {
  await act(async (): Promise<void> => {
    await wait(600);
  });
}

describe("a maximize that shows the renderer's own tab strip", (): void => {
  it("glides from where the pane is on screen: the first frame draws it there, 34 px up in the moved viewport", async () => {
    const view = render(<Renderer maximized={null} />);
    await showOnAFrame();
    expect(stripShown(view.container)).toBe(false);
    act((): void => {
      view.rerender(<Renderer maximized="left" />);
    });
    expect(stripShown(view.container)).toBe(true);
    const a: HTMLElement = wrapperOf(view.container, "a");
    // Laid out at 0,0 1000×566 in a viewport 34 px lower; drawn where it was on screen: 0,0 500×600 there.
    expectDrawnAt(a, "translate(0px, -34px)", { width: 500, height: 600 });
    expect(viewportOf(view.container).hasAttribute("data-hpt-leaf-motion-active")).toBe(true);
    await settle();
    expectAtRest(wrapperOf(view.container, "a"));
  });

  it("the restore glides back, from the maximized rect 34 px lower on screen", async () => {
    const view = render(<Renderer maximized="left" />);
    await showOnAFrame();
    expect(stripShown(view.container)).toBe(true);
    act((): void => {
      view.rerender(<Renderer maximized={null} />);
    });
    expect(stripShown(view.container)).toBe(false);
    expectDrawnAt(wrapperOf(view.container, "a"), "translate(0px, 34px)", { width: 1000, height: 566 });
    await settle();
    expectAtRest(wrapperOf(view.container, "a"));
  });

  it("a strip under the viewport: the viewport only shrinks, so nothing is carried and the pane glides from its rect", async () => {
    const view = render(<Renderer maximized={null} placement="bottom" />);
    await showOnAFrame();
    act((): void => {
      view.rerender(<Renderer maximized="left" placement="bottom" />);
    });
    expect(stripShown(view.container)).toBe(true);
    expect(geometry.viewportOf(viewportOf(view.container))).toEqual({ x: 0, y: 0, width: 1000, height: 566 });
    expectDrawnAt(wrapperOf(view.container, "a"), "translate(0px, 0px)", { width: 500, height: 600 });
  });

  it("right after a snap, before any frame, a maximize still lands at once: no frame showed the snapped rects", async () => {
    const view = render(<Renderer maximized={null} />);
    await showOnAFrame();
    // The host resizes the renderer: root and viewport change size, every pane snaps.
    geometry.root.width = 1400;
    act((): void => {
      view.rerender(<Renderer maximized={null} layout={{ ...LAYOUT }} />);
    });
    expectAtRest(wrapperOf(view.container, "a"));
    act((): void => {
      view.rerender(<Renderer maximized="left" layout={{ ...LAYOUT }} />);
    });
    expectAtRest(wrapperOf(view.container, "a"));
    // Once a frame showed it, the restore glides: the root's new size was kept by the snap.
    await showOnAFrame();
    act((): void => {
      view.rerender(<Renderer maximized={null} layout={{ ...LAYOUT }} />);
    });
    expectDrawnAt(wrapperOf(view.container, "a"), "translate(0px, 34px)", { width: 1400, height: 566 });
  });

  it("a root that grows by the strip (sized by its content) glides as before, now carried by the viewport's move", async () => {
    geometry.rootGrowsWithStrip = true;
    const view = render(<Renderer maximized={null} />);
    await showOnAFrame();
    act((): void => {
      view.rerender(<Renderer maximized="left" />);
    });
    expect(geometry.viewportOf(viewportOf(view.container))).toEqual({ x: 0, y: 34, width: 1000, height: 600 });
    expectDrawnAt(wrapperOf(view.container, "a"), "translate(0px, -34px)", { width: 500, height: 600 });
  });

  it("a host resize in the same commit as the strip snaps", async () => {
    const view = render(<Renderer maximized={null} />);
    await showOnAFrame();
    geometry.root.height = 700;
    act((): void => {
      view.rerender(<Renderer maximized="left" />);
    });
    expectAtRest(wrapperOf(view.container, "a"));
  });

  it("under reduced motion the maximize and the restore snap, as any layout change does", async () => {
    REDUCED_MOTION = true;
    const view = render(<Renderer maximized={null} />);
    await showOnAFrame();
    act((): void => {
      view.rerender(<Renderer maximized="left" />);
    });
    expectAtRest(wrapperOf(view.container, "a"));
    await showOnAFrame();
    act((): void => {
      view.rerender(<Renderer maximized={null} />);
    });
    expectAtRest(wrapperOf(view.container, "a"));
  });

  it("a fold or a host that retargets a frame later carries on from where the pane is drawn", async () => {
    const view = render(<Renderer maximized={null} />);
    await showOnAFrame();
    act((): void => {
      view.rerender(<Renderer maximized="left" />);
    });
    // A second commit (same layout) in the same maximize: no new move of the viewport, nothing carried twice.
    act((): void => {
      view.rerender(<Renderer maximized="left" layout={{ ...LAYOUT }} />);
    });
    expectDrawnAt(wrapperOf(view.container, "a"), "translate(0px, -34px)", { width: 500, height: 600 });
  });
});

describe("a lift cancelled while maximized", (): void => {
  /**
   * A host that holds the maximize and applies every report; the pane is lifted by its header. `later`: it applies a
   * report in a commit of its own, after the one that made it (from an effect).
   */
  function DragHost({ strip, later = false }: { strip: boolean; later?: boolean }): React.ReactElement {
    const [maximized, setMaximized] = React.useState<string | null>("left");
    const [report, setReport] = React.useState<{ leafId: string | null } | null>(null);
    React.useEffect((): void => {
      if (report != null) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- the commit after the report is what this host is for
        setReport(null);
        setMaximized(report.leafId);
      }
    }, [report]);
    return (
      <TilingRenderer
        layout={LAYOUT}
        tiles={TILES}
        config={CONFIG}
        dragPreview="indicator"
        heldLook="thumbnail"
        interaction={{
          dragRecovery: { enable: false },
          customCursor: false,
          maximize: { enable: true },
          paneSwitching: { showTabStrip: strip ? "maximized" : false, showSwitcherOverlay: false },
        }}
        maximizedLeafId={maximized}
        onMaximizedLeafChange={(leafId: string | null): void => {
          if (later) {
            setReport({ leafId });
          } else {
            setMaximized(leafId);
          }
        }}
        onLayoutChange={(): void => undefined}
        renderTile={(args): React.ReactNode => (
          <article data-leaf-id={args.leafId} tabIndex={-1} onFocus={args.onFocus}>
            <header onPointerDown={args.onHandlePointerDown}>{args.tile.title}</header>
          </article>
        )}
      />
    );
  }

  function pointer(target: EventTarget, type: string, x: number, y: number): void {
    const globalScope = globalThis as unknown as { PointerEvent?: typeof PointerEvent };
    const Event = globalScope.PointerEvent ?? MouseEvent;
    const event: MouseEvent = new Event(type, {
      bubbles: true,
      cancelable: true,
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      clientX: x,
      clientY: y,
    });
    Object.defineProperty(event, "pointerId", { value: 1 });
    Object.defineProperty(event, "pointerType", { value: "mouse" });
    target.dispatchEvent(event);
  }

  async function step(ms: number, effect: () => void): Promise<void> {
    await act(async (): Promise<void> => {
      effect();
      await wait(ms);
    });
  }

  const translateOf = (transform: string): { dx: number; dy: number } => {
    const match: RegExpExecArray | null = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(transform);
    return match == null ? { dx: 0, dy: 0 } : { dx: Number(match[1]), dy: Number(match[2]) };
  };
  const scaleOf = (transform: string): number => {
    const match: RegExpExecArray | null = /scale\((-?[\d.]+)\)/.exec(transform);
    return match == null ? 1 : Number(match[1]);
  };

  /** The held look's layer: the thumbnail's scale is written on it. */
  function lookLayer(container: HTMLElement): HTMLElement {
    return container.querySelector<HTMLElement>("[data-hpt-lifted] [data-hpt-held-look]")!;
  }

  /** The top-left the lifted pane is SEEN at (viewport px): moved by the leaf motion, scaled about the grab point. */
  function liftedSeenAt(container: HTMLElement): { x: number; y: number; scale: number } {
    const holder: HTMLElement = container.querySelector<HTMLElement>("[data-hpt-lifted]")!;
    const layer: HTMLElement = lookLayer(container);
    const { dx, dy } = translateOf(holder.querySelector<HTMLElement>('[data-hpt-leaf="a"]')!.style.transform);
    const [originX, originY] = layer.style.transformOrigin.split(" ").map((part: string): number => parseFloat(part));
    const scale: number = scaleOf(layer.style.transform);
    return {
      x: parseFloat(holder.style.left) + originX! + scale * (dx - originX!),
      y: parseFloat(holder.style.top) + originY! + scale * (dy - originY!),
      scale,
    };
  }

  /** Let frames run until the held look is at rest (the thumbnail's full scale), however long that takes here. */
  async function untilLookAtRest(container: HTMLElement): Promise<void> {
    for (let frame: number = 0; frame < 200; frame += 1) {
      if (lookLayer(container).style.transform === `scale(${HELD_THUMBNAIL_SCALE})`) {
        return;
      }
      await showOnAFrame();
    }
    throw new Error("the held look never came to rest");
  }

  interface Landing {
    /** Where the pane was seen just before the release (root px: the viewport sat at the root's top while held). */
    readonly seen: { x: number; y: number; scale: number };
    /** Where the commit that lands it draws it (root px): its layout place in the viewport, moved by its transform. */
    readonly landed: { x: number; y: number; scale: number };
    /** The landing's own offset from the pane's layout place (viewport px). */
    readonly dy: number;
    readonly strip: boolean;
    readonly viewportY: number;
  }

  /**
   * Lift the maximized pane, carry it a little, wait until its held look is at rest, and release it over its own
   * place (a cancel: the maximize comes back). Reads where it was seen just before the release and where the commit
   * that lands it draws it, before any frame of the landing glide runs.
   */
  async function cancelledLanding(strip: boolean, later: boolean = false): Promise<Landing> {
    const view = render(<DragHost strip={strip} later={later} />);
    await showOnAFrame();
    const header: HTMLElement = view.container.querySelector<HTMLElement>('[data-hpt-leaf="a"] header')!;
    const top: number = strip ? 34 : 0;
    await step(5, (): void => pointer(header, "pointerdown", 200, top + 20));
    await step(20, (): void => pointer(window, "pointermove", 240, top + 80));
    expect(view.container.querySelector("[data-hpt-lifted]")).not.toBeNull();
    // While held the maximize is restored: the strip is gone and the viewport is back at the root's top.
    expect(stripShown(view.container)).toBe(false);
    expect(geometry.viewportOf(viewportOf(view.container)).y).toBe(0);
    await step(5, (): void => pointer(window, "pointermove", 220, 120));
    await untilLookAtRest(view.container);
    // The read, the release and the read of the landing run in one task: no frame runs between them.
    const seen = liftedSeenAt(view.container);
    act((): void => {
      pointer(window, "pointerup", 220, 120);
    });
    expect(view.container.querySelector("[data-hpt-lifted]")).toBeNull();
    const a: HTMLElement = wrapperOf(view.container, "a");
    expect(a.style.transform).toMatch(/translate\(/);
    const { dx, dy } = translateOf(a.style.transform);
    const viewport: Box = geometry.viewportOf(viewportOf(view.container));
    const shown: boolean = stripShown(view.container);
    const place: Box = geometry.leafBox("a", viewport, shown)!;
    const result: Landing = {
      seen,
      landed: { x: viewport.x + place.x + dx, y: viewport.y + place.y + dy, scale: scaleOf(a.style.transform) },
      dy,
      strip: shown,
      viewportY: viewport.y,
    };
    cleanup();
    return result;
  }

  function expectSamePlaceOnScreen(plain: Landing, withStrip: Landing): void {
    expect(plain).toMatchObject({ strip: false, viewportY: 0 });
    expect(withStrip).toMatchObject({ strip: true, viewportY: 34 });
    // Each lands where it was seen, at the look's scale.
    for (const landing of [plain, withStrip]) {
      expect(landing.landed.x).toBeCloseTo(landing.seen.x, 3);
      expect(landing.landed.y).toBeCloseTo(landing.seen.y, 3);
      expect(landing.landed.scale).toBeCloseTo(landing.seen.scale, 3);
    }
    // Both were seen at the same place: in the viewport 34 px lower, the one with the strip is drawn 34 px higher.
    expect(withStrip.seen).toEqual(plain.seen);
    expect(withStrip.dy).toBeCloseTo(plain.dy - 34, 3);
  }

  it("lands from its handover, where it was seen: the strip coming back does not move it on screen", async () => {
    expectSamePlaceOnScreen(await cancelledLanding(false), await cancelledLanding(true));
  });

  it("a host that brings the maximize back a commit after the landing: carried once, by the frame's move", async () => {
    expectSamePlaceOnScreen(await cancelledLanding(false, true), await cancelledLanding(true, true));
  });
});

describe("a workspace arrival that shows or hides the strip", (): void => {
  const SET_TILES: ReadonlyArray<TilingTile> = ["a", "b", "c", "d"].map((id: string): TilingTile => ({ id, title: id }));
  const pair = (id: string, first: string, second: string): TilingLayoutNode => ({
    kind: "split",
    id,
    axis: "horizontal",
    ratio: 0.5,
    first: leaf(first, first),
    second: leaf(second, second),
  });

  /** A host that holds the set and the maximize and applies every report. */
  function SetHost({ handle }: { handle: React.RefObject<TilingCommandHandle | null> }): React.ReactElement {
    const [set, setSet] = React.useState<TilingWorkspaceSet>({
      activeId: "B",
      workspaces: [
        { id: "A", name: "A", layout: pair("ra", "a", "b") },
        { id: "B", name: "B", layout: pair("rb", "c", "d") },
      ],
    });
    const [maximized, setMaximized] = React.useState<string | null>("c");
    return (
      <TilingRenderer
        ref={handle}
        workspaces={set}
        onWorkspacesChange={setSet}
        tiles={SET_TILES}
        config={CONFIG}
        interaction={{ ...interaction(), dragRecovery: { enable: false } }}
        maximizedLeafId={maximized}
        onMaximizedLeafChange={(leafId: string | null): void => setMaximized(leafId)}
      />
    );
  }

  it("keeps its jump: a pane moved in with the switch, on screen maximized before, lands at once", async () => {
    const handle: React.RefObject<TilingCommandHandle | null> = React.createRef<TilingCommandHandle | null>();
    const view = render(<SetHost handle={handle} />);
    await showOnAFrame();
    expect(stripShown(view.container)).toBe(true);
    expect(wrapperOf(view.container, "c")).not.toBeNull();
    act((): void => {
      handle.current?.dispatch({ kind: "move-leaf-to-workspace", leafId: "c", workspaceId: "A", follow: true });
    });
    // In A, where nothing is maximized: the strip is gone and the viewport is back at the root's top.
    expect(stripShown(view.container)).toBe(false);
    expect(geometry.viewportOf(viewportOf(view.container)).y).toBe(0);
    expectAtRest(wrapperOf(view.container, "c"));
  });
});
