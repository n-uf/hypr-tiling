/**
 * @jest-environment jsdom
 *
 * Swipe cues at the edges of a gesture: the band's spring back to rest; a finger that comes back past where it
 * started; a trackpad's momentum while the stage settles; `wrap`; a host that doesn't apply the commit; focus while
 * the live tree is hidden; a capture taken mid-flight. (Its own file: the band's spring runs on the shared frame
 * loop, made once per test file, with this file's timers.)
 */
import { afterEach, beforeAll, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render, type RenderResult } from "@testing-library/react";
import { TilingRenderer } from "../react/tiling-renderer";
import { TilingWorkspaceSwipeScope, useWorkspaceSwipe } from "../react/use-workspace-swipe";
import { removeTransitionLayers } from "../react/dom-view-capture";
import { resolveTilingTheme, type TilingTheme } from "../react/theme";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import { TILING_SWIPE_DEFAULTS, type TilingWorkspaceSwipeSnapshot } from "../engine/swipe-config";
import type { TilingLayoutNode, TilingLeafNode, TilingRenderTileProps, TilingSplitNode, TilingTile } from "../engine/types";

const WIDTH = 800;
const RECT: DOMRect = { x: 0, y: 0, left: 0, top: 0, right: WIDTH, bottom: 600, width: WIDTH, height: 600, toJSON: () => ({}) };

beforeAll((): void => {
  const scope = globalThis as unknown as { ResizeObserver?: unknown };
  if (scope.ResizeObserver === undefined) {
    scope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
  HTMLElement.prototype.getBoundingClientRect = (): DOMRect => RECT;
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: (): number => WIDTH });
});

afterEach((): void => {
  cleanup();
  jest.useRealTimers();
});

const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id: `leaf:${id}`, tileId: id });
const split = (id: string, first: TilingLayoutNode, second: TilingLayoutNode): TilingSplitNode => ({
  kind: "split",
  id,
  axis: "horizontal",
  ratio: 0.5,
  first,
  second,
});
const TILES: ReadonlyArray<TilingTile> = ["a", "b", "c"].map((id: string): TilingTile => ({ id, title: `tile-${id}` }));
function set(activeId: string = "main"): TilingWorkspaceSet {
  return {
    workspaces: [
      { id: "main", name: "Main", layout: split("main-root", leaf("a"), leaf("b")) },
      { id: "ops", name: "Ops", layout: split("ops-root", leaf("a"), leaf("c")) },
      { id: "spare", name: "Spare", layout: leaf("c") },
    ],
    activeId,
  };
}
const SLOW: TilingTheme = { ...resolveTilingTheme(undefined), workspaceTransition: { durationMs: 200 } };

const seen: TilingWorkspaceSwipeSnapshot[] = [];
function Probe(): null {
  seen.push(useWorkspaceSwipe());
  return null;
}

function Host(props: { initial?: TilingWorkspaceSet; wrap?: boolean; refuse?: boolean }): React.ReactElement {
  const [value, setValue] = React.useState<TilingWorkspaceSet>(props.initial ?? set());
  return React.createElement(
    TilingWorkspaceSwipeScope,
    null,
    React.createElement(Probe),
    React.createElement(TilingRenderer, {
      workspaces: value,
      onWorkspacesChange: (next: TilingWorkspaceSet): void => {
        if (props.refuse !== true) setValue(next);
      },
      tiles: TILES,
      config: { gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 },
      theme: SLOW,
      paneIdentity: "stable",
      interaction: {
        dragRecovery: { enable: false },
        paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
        swipe: { wrap: props.wrap === true },
        workspaces: { switch: { wheelSwipe: true, touchSwipe: true, transition: "slide" } },
      },
      renderTile: (args: TilingRenderTileProps): React.ReactNode =>
        React.createElement("article", { "data-tile-id": args.tile.id, "data-leaf-id": args.leafId, tabIndex: -1 }, args.tile.title),
    }),
  );
}

const root = (r: RenderResult): HTMLElement => r.container.querySelector<HTMLElement>(".hpt-root") as HTMLElement;
const incoming = (r: RenderResult): HTMLElement =>
  r.container.querySelector<HTMLElement>("[data-hpt-workspace-transition-incoming]") as HTMLElement;
const card = (r: RenderResult): HTMLElement | null => r.container.querySelector<HTMLElement>("[data-hpt-workspace-card]");
const endArea = (r: RenderResult): HTMLElement | null => r.container.querySelector<HTMLElement>("[data-hpt-workspace-end]");

function touch(target: EventTarget, type: string, x: number): void {
  const finger = { identifier: 3, clientX: x, clientY: 300 };
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "changedTouches", { value: [finger] });
  Object.defineProperty(event, "touches", { value: type === "touchend" ? [] : [finger] });
  act((): void => {
    target.dispatchEvent(event);
  });
}

function wheel(target: EventTarget, deltaX: number, steps: number, gapMs: number = 8): void {
  for (let i = 0; i < steps; i += 1) {
    act((): void => {
      target.dispatchEvent(new WheelEvent("wheel", { deltaX, deltaY: 0, bubbles: true, cancelable: true }));
    });
    act((): void => {
      jest.advanceTimersByTime(gapMs);
    });
  }
}

function idle(ms: number): void {
  act((): void => {
    jest.advanceTimersByTime(ms);
  });
}

async function realWait(until: () => boolean, maxMs: number = 2000): Promise<void> {
  for (let waited = 0; waited < maxMs && !until(); waited += 20) {
    await act(async (): Promise<void> => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  }
}

describe("the band", () => {
  it("on release springs back and the end cue goes: nothing is left", async () => {
    seen.length = 0;
    const r = render(React.createElement(Host));
    const at = root(r);
    touch(at, "touchstart", 200);
    for (const x of [240, 300, 360]) touch(at, "touchmove", x);
    expect(endArea(r)).not.toBeNull();
    touch(at, "touchend", 360);
    await realWait((): boolean => endArea(r) == null && incoming(r).style.transform === "none");
    expect(endArea(r)).toBeNull();
    expect(incoming(r).style.transform).toBe("none");
    expect(seen[seen.length - 1]?.pastEnd ?? null).toBeNull();
  });

  it("a finger that comes back past where it started (towards the end) lets go of the stage: the band, not a card", () => {
    jest.useFakeTimers();
    const r = render(React.createElement(Host));
    const at = root(r);
    touch(at, "touchstart", 300);
    // Towards the next workspace: the stage arms and shows its card.
    for (const x of [270, 240]) touch(at, "touchmove", x);
    expect(card(r)).not.toBeNull();
    // Back past the start, towards the first's end.
    for (const x of [300, 360, 420]) touch(at, "touchmove", x);
    expect(card(r)).toBeNull();
    expect(incoming(r).style.visibility).toBe("");
    expect(incoming(r).style.transform).toMatch(/^translateX\(\d+(\.\d+)?px\)$/);
    expect(endArea(r)?.getAttribute("data-hpt-workspace-end")).toBe("first");
  });
});

describe("the position", () => {
  it("a trackpad's momentum while the stage settles doesn't send it back: it never moves away from the target", () => {
    jest.useFakeTimers();
    seen.length = 0;
    const r = render(React.createElement(Host));
    wheel(root(r), 40, 12);
    idle(TILING_SWIPE_DEFAULTS.wheelIdleMs + 5);
    // Momentum during the settle.
    wheel(root(r), 20, 6, 16);
    for (let i = 0; i < 20; i += 1) idle(16);
    const positions: number[] = seen.filter((s) => s.phase === "settling").map((s) => s.position ?? NaN);
    expect(positions.length).toBeGreaterThan(2);
    for (let i = 1; i < positions.length; i += 1) {
      expect(positions[i]).toBeGreaterThanOrEqual(positions[i - 1] - 1e-9);
    }
  });

  it("under wrap, from the last workspace to the first, it is a point on the circle: never a jump by the set", () => {
    jest.useFakeTimers();
    seen.length = 0;
    const r = render(React.createElement(Host, { initial: set("spare"), wrap: true }));
    wheel(root(r), 40, 12);
    idle(TILING_SWIPE_DEFAULTS.wheelIdleMs + 5);
    for (let i = 0; i < 20; i += 1) idle(16);
    const positions: number[] = seen.map((s) => s.position).filter((p): p is number => p != null);
    expect(positions.length).toBeGreaterThan(2);
    for (const p of positions) {
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThan(3);
    }
    for (let i = 1; i < positions.length; i += 1) {
      const step: number = Math.abs(positions[i] - positions[i - 1]);
      expect(Math.min(step, 3 - step)).toBeLessThan(1);
    }
  });
});

describe("the live tree behind the card", () => {
  it("a host that doesn't apply the commit: the swipe settles back and the tree shows again", () => {
    jest.useFakeTimers();
    const r = render(React.createElement(Host, { refuse: true }));
    wheel(root(r), 40, 12);
    idle(TILING_SWIPE_DEFAULTS.wheelIdleMs + 5);
    // The last-resort wait (500 ms), then the slide back (200 ms).
    idle(600);
    idle(400);
    expect(card(r)).toBeNull();
    expect(incoming(r).style.visibility).toBe("");
    expect(seen[seen.length - 1]?.phase === "idle" || seen[seen.length - 1]?.phase === "lockout").toBe(true);
  });

  it("a swipe held and let go gives focus back to the pane that had it", () => {
    jest.useFakeTimers();
    const r = render(React.createElement(Host));
    const pane = r.container.querySelector<HTMLElement>('[data-hpt-workspace-transition-incoming] article[data-tile-id="b"]') as HTMLElement;
    act((): void => {
      pane.focus();
    });
    expect(document.activeElement).toBe(pane);
    wheel(root(r), 40, 4, 100);
    expect(card(r)).not.toBeNull();
    // A browser blurs what becomes hidden; jsdom doesn't, so blur as it would.
    act((): void => {
      pane.blur();
    });
    idle(TILING_SWIPE_DEFAULTS.wheelIdleMs + 5);
    idle(600);
    expect(card(r)).toBeNull();
    expect(document.activeElement).toBe(pane);
  });
});

describe("a capture taken mid-flight", () => {
  it("leaves out the card, the label and the end area, and the live tree where it rests", () => {
    const stage = document.createElement("div");
    stage.innerHTML =
      '<div data-hpt-workspace-transition-incoming="" style="position: relative; transform: translateX(95%); visibility: hidden; outline: 1px solid red;"><article>live</article><div data-hpt-workspace-card="">Ops</div></div>' +
      '<div data-hpt-workspace-between="">Ops</div><div data-hpt-workspace-end="first">Start</div>';
    removeTransitionLayers(stage);
    expect(stage.querySelector("[data-hpt-workspace-card], [data-hpt-workspace-between], [data-hpt-workspace-end]")).toBeNull();
    const layer = stage.querySelector<HTMLElement>("[data-hpt-workspace-transition-incoming]") as HTMLElement;
    expect(layer.style.transform).toBe("");
    expect(layer.style.visibility).toBe("");
    expect(layer.style.outline).toBe("");
    expect(layer.textContent).toBe("live");
  });
});
