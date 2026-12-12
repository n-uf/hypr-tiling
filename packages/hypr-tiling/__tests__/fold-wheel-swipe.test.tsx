/**
 * @jest-environment jsdom
 *
 * `interaction.folds.wheelSwipe`: a trackpad's sideways run opens a folded pane as a finger's swipe does, under the
 * same rule (the nearest thing that way) and the same `interaction.swipe`, and one run turns one fold.
 *
 * One fake clock for the whole file: the panes' motion shares one frame loop, which keeps the frame function it was
 * made with, so a clock swapped between tests would leave later turns waiting for a frame that never comes.
 *
 * jsdom has no layout: every element's client size is `VIEWPORT`.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { SWIPE_PAGES_ATTRIBUTE } from "@n-uf/motion/browser";
import { WORKSPACE_KEY_BINDINGS } from "../engine/keybindings";
import type { TilingSwipeConfig } from "../engine/swipe-config";
import type { TilingLayoutConfig, TilingLayoutNode, TilingLeafNode, TilingTile } from "../engine/types";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import { TilingRenderer } from "../react/tiling-renderer";
import { TilingWorkspaceTabs } from "../react/workspace-tabs";

const VIEWPORT = { width: 390, height: 844 };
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
  jest.useFakeTimers();
});

afterEach((): void => {
  cleanup();
  jest.restoreAllMocks();
});

afterAll((): void => {
  jest.useRealTimers();
  for (const [name, descriptor] of originals) {
    if (descriptor != null) Object.defineProperty(HTMLElement.prototype, name, descriptor);
  }
});

const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: id });
/** `a | b | c | d` in a row: one fits at 390 px, the others fold beside it. */
const ROW: TilingLayoutNode = {
  kind: "split",
  id: "c1",
  axis: "horizontal",
  ratio: 0.5,
  first: leaf("a"),
  second: {
    kind: "split",
    id: "c2",
    axis: "horizontal",
    ratio: 0.5,
    first: leaf("b"),
    second: { kind: "split", id: "c3", axis: "horizontal", ratio: 0.5, first: leaf("c"), second: leaf("d") },
  },
};
/** A second workspace that folds too: `e` open, `f` folded on its right. */
const FOLDED_PAIR: TilingLayoutNode = { kind: "split", id: "p1", axis: "horizontal", ratio: 0.5, first: leaf("e"), second: leaf("f") };
const TILES: ReadonlyArray<TilingTile> = ["a", "b", "c", "d", "e", "f", "solo"].map((id: string): TilingTile => ({ id, title: id, rows: [`${id} body`] }));
const CONFIG: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8, fold: { minPanePx: { width: 220, height: 200 } } };

/** Between two samples of a run, as a trackpad sends them. */
const STEP_MS: number = 8;
/** Past a run's end, the turn and the lockout. */
const SETTLED_MS: number = 2000;

interface Scene {
  readonly container: HTMLElement;
  /** Where the host is: the focused pane, and every workspace switched to. */
  readonly at: () => { focus: string | null; switched: string[] };
  /** A trackpad run over the pane open now. */
  readonly run: (samples: number, deltaX: number, init?: WheelEventInit) => void;
  readonly rest: (ms?: number) => void;
}

/** A workspace set whose first workspace is {@link ROW}, `a` focused, its trackpad swipes on; `second` is the other workspace. */
async function renderSet(
  folds: { wheelSwipe?: boolean } | undefined,
  swipe: Partial<TilingSwipeConfig> = {},
  second: TilingLayoutNode = leaf("solo"),
): Promise<Scene> {
  const switched: string[] = [];
  let focused: string | null = "a";
  function Host(): React.ReactElement {
    const [set, setSet] = React.useState<TilingWorkspaceSet>({
      workspaces: [
        { id: "one", name: "one", layout: ROW },
        { id: "two", name: "two", layout: second },
      ],
      activeId: "one",
    });
    const [focus, setFocus] = React.useState<string | null>("a");
    focused = focus;
    const change = (next: TilingWorkspaceSet): void => {
      if (next.activeId !== set.activeId) switched.push(next.activeId);
      setSet(next);
    };
    return (
      <>
        <TilingWorkspaceTabs workspaces={set} onWorkspacesChange={change}>
          {({ tabs, tablistProps }) => (
            <div {...tablistProps}>
              {tabs.map((tab) => (
                <button key={tab.workspace.id} {...tab.tabProps}>
                  {tab.workspace.name}
                </button>
              ))}
            </div>
          )}
        </TilingWorkspaceTabs>
        <TilingRenderer
          tiles={TILES}
          config={CONFIG}
          focusedLeafId={focus}
          onFocusedLeafChange={setFocus}
          workspaces={set}
          onWorkspacesChange={change}
          interaction={{
            dragRecovery: { enable: false },
            customCursor: false,
            swipe,
            folds,
            keyBindings: { bindings: WORKSPACE_KEY_BINDINGS },
            workspaces: { switch: { wheelSwipe: true, touchSwipe: true } },
          }}
        />
      </>
    );
  }
  const { container } = render(<Host />);
  await act(async (): Promise<void> => undefined);
  const rest = (ms: number = SETTLED_MS): void => {
    act((): void => {
      jest.advanceTimersByTime(ms);
    });
  };
  return {
    container,
    at: () => ({ focus: focused, switched: [...switched] }),
    rest,
    run: (samples: number, deltaX: number, init: WheelEventInit = {}): void => {
      for (let i = 0; i < samples; i += 1) {
        const pane = container.querySelector(`[data-hpt-leaf="${focused}"]`) as Element;
        act((): void => {
          pane.dispatchEvent(new WheelEvent("wheel", { deltaX, bubbles: true, cancelable: true, ...init }));
        });
        rest(STEP_MS);
      }
    },
  };
}

const pagesOf = (element: Element | null | undefined): string[] => element?.getAttribute(SWIPE_PAGES_ATTRIBUTE)?.split(" ") ?? [];
const rootStyleOf = (container: HTMLElement): CSSStyleDeclaration | undefined => container.querySelector<HTMLElement>(".hpt-root")?.style;

describe("folds.wheelSwipe", () => {
  it("opens the fold that way, then the next, and past the last one changes workspace", async () => {
    const scene = await renderSet({ wheelSwipe: true });
    expect(pagesOf(scene.container.querySelector("[data-hpt-fold-flip]"))).toEqual(["x+", "wx+"]);
    const visited: Array<string | null> = [];
    for (let i = 0; i < 3; i += 1) {
      scene.run(12, 40);
      scene.rest();
      visited.push(scene.at().focus);
    }
    expect({ visited, switched: scene.at().switched }).toEqual({ visited: ["b", "c", "d"], switched: [] });
    scene.run(12, 40);
    scene.rest();
    expect(scene.at().switched).toEqual(["two"]);
  });

  it("off by default: the fold pages a finger only, and the trackpad goes on to the workspace", async () => {
    const scene = await renderSet(undefined);
    expect(pagesOf(scene.container.querySelector("[data-hpt-fold-flip]"))).toEqual(["x+"]);
    scene.run(12, 40);
    scene.rest();
    expect(scene.at().switched).toEqual(["two"]);
  });

  it("turns one fold per swipe: the same run's late momentum opens nothing and changes no workspace", async () => {
    const scene = await renderSet({ wheelSwipe: true });
    scene.run(12, 40);
    // The trackpad pauses just past the run's idle end (the fold turns), then its tail goes on through the turn.
    scene.rest(140);
    scene.run(120, 20);
    scene.rest();
    expect(scene.at()).toEqual({ focus: "b", switched: [] });
    // At rest nothing holds the trackpad, and the next swipe is a new one.
    expect(scene.container.querySelector("[data-hpt-viewport]")?.hasAttribute(SWIPE_PAGES_ATTRIBUTE)).toBe(false);
    scene.run(12, 40);
    scene.rest();
    expect(scene.at()).toEqual({ focus: "c", switched: [] });
  });

  it("a swipe that changed workspace turns no fold there: its late momentum is spent, and the next swipe is a new one", async () => {
    const scene = await renderSet({ wheelSwipe: true }, {}, FOLDED_PAIR);
    for (let i = 0; i < 3; i += 1) {
      scene.run(12, 40);
      scene.rest();
    }
    expect(scene.at()).toEqual({ focus: "d", switched: [] });
    scene.run(12, 40);
    // Past the run's idle end: the workspace changes, then the trackpad's tail goes on over the new one.
    scene.rest(140);
    expect(scene.at()).toEqual({ focus: "e", switched: ["two"] });
    scene.run(120, 20);
    scene.rest();
    expect(scene.at()).toEqual({ focus: "e", switched: ["two"] });
    expect(scene.container.querySelector("[data-hpt-viewport]")?.hasAttribute(SWIPE_PAGES_ATTRIBUTE)).toBe(false);
    scene.run(12, 40);
    scene.rest();
    expect(scene.at()).toEqual({ focus: "f", switched: ["two"] });
  });

  describe("a workspace changed by anything but the trackpad leaves its folds free at once", () => {
    /** One finger moving right from the middle of `a`: past the first workspace's start, which wraps round to the other. */
    const swipeByFinger = (container: HTMLElement): void => {
      const pane = container.querySelector('[data-hpt-leaf="a"]') as Element;
      for (const [type, clientX] of [["touchstart", 120], ["touchmove", 160], ["touchmove", 240], ["touchmove", 330], ["touchend", 330]] as const) {
        const finger = { identifier: 1, clientX, clientY: 300 };
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(event, "changedTouches", { value: [finger] });
        Object.defineProperty(event, "touches", { value: type === "touchend" ? [] : [finger] });
        act((): void => {
          pane.dispatchEvent(event);
          jest.advanceTimersByTime(STEP_MS);
        });
      }
    };
    /** Alt+2, with the focus in the layout (elsewhere its keys are the page's). */
    const pressKey = (container: HTMLElement): void => {
      const root = container.querySelector(".hpt-root") as HTMLElement;
      act((): void => root.focus());
      fireEvent.keyDown(root, { altKey: true, code: "Digit2", key: "2" });
    };
    it.each([
      ["a key", pressKey],
      ["its tab", (container: HTMLElement): void => void fireEvent.click(container.querySelectorAll('[role="tab"]')[1] as Element)],
      ["a finger's swipe", swipeByFinger],
    ])("by %s", async (_how: string, change: (container: HTMLElement) => void) => {
      const scene = await renderSet({ wheelSwipe: true }, { wrap: true }, FOLDED_PAIR);
      change(scene.container);
      // A finger's swipe commits a moment after the lift. Still well inside the lockout a trackpad's change starts.
      scene.rest(100);
      expect(scene.at()).toEqual({ focus: "e", switched: ["two"] });
      expect(scene.container.querySelector("[data-hpt-viewport]")?.hasAttribute(SWIPE_PAGES_ATTRIBUTE)).toBe(false);
      scene.run(12, 40);
      scene.rest();
      expect(scene.at()).toEqual({ focus: "f", switched: ["two"] });
    });
  });

  it("`swipe.wrap` wraps the workspaces only: a swipe away from the folded pane doesn't open it", async () => {
    const scene = await renderSet({ wheelSwipe: true }, { wrap: true });
    expect(pagesOf(scene.container.querySelector("[data-hpt-fold-flip]"))).toEqual(["x+", "wx+"]);
    scene.run(12, -40);
    scene.rest();
    expect(scene.at().switched).toEqual(["two"]);
  });

  it("under `swipe.wrap`, with a pane folded on each side, a swipe opens the one on its own side", async () => {
    const scene = await renderSet({ wheelSwipe: true }, { wrap: true });
    const visited: Array<string | null> = [];
    for (const deltaX of [40, -40, 40, 40, -40]) {
      scene.run(12, deltaX);
      scene.rest();
      visited.push(scene.at().focus);
    }
    // From `b`, `a` is folded on the left and `c`, `d` on the right.
    expect({ visited, switched: scene.at().switched }).toEqual({ visited: ["b", "a", "b", "c", "b"], switched: [] });
  });

  it("needs the swipe's modifier held, as the workspace's wheel swipe does", async () => {
    const scene = await renderSet({ wheelSwipe: true }, { modifier: "meta" });
    scene.run(12, 40);
    scene.rest();
    expect(scene.at()).toEqual({ focus: "a", switched: [] });
    scene.run(12, 40, { metaKey: true });
    scene.rest();
    expect(scene.at()).toEqual({ focus: "b", switched: [] });
  });

  it("a mostly vertical run, and a short slow one, open nothing", async () => {
    const scene = await renderSet({ wheelSwipe: true });
    scene.run(12, 20, { deltaY: 40 });
    scene.rest();
    scene.run(12, 3);
    scene.rest();
    expect(scene.at()).toEqual({ focus: "a", switched: [] });
  });

  describe("while a trackpad turn's lockout runs", () => {
    /** Longer than any turn, so the lockout alone is what is left. */
    const LOCKOUT_MS: number = 5000;

    function Layout({ layout, wheelSwipe }: { layout: TilingLayoutNode; wheelSwipe: boolean }): React.ReactElement {
      const [focus, setFocus] = React.useState<string | null>("a");
      return (
        <TilingRenderer
          layout={layout}
          tiles={TILES}
          config={CONFIG}
          focusedLeafId={focus}
          onFocusedLeafChange={setFocus}
          onLayoutChange={(): void => undefined}
          interaction={{ dragRecovery: { enable: false }, customCursor: false, swipe: { lockoutMs: LOCKOUT_MS }, folds: { wheelSwipe } }}
        />
      );
    }
    const viewportOf = (container: HTMLElement): HTMLElement => container.querySelector("[data-hpt-viewport]") as HTMLElement;
    const advance = (ms: number): void => act((): void => void jest.advanceTimersByTime(ms));
    /** A trackpad swipe that turned `a`'s fold: the turn is over, the lockout isn't. */
    async function turned(strict: boolean = false): Promise<ReturnType<typeof render>> {
      const view = render(<Layout layout={ROW} wheelSwipe />, strict ? { wrapper: React.StrictMode } : {});
      await act(async (): Promise<void> => undefined);
      for (let i = 0; i < 12; i += 1) {
        const pane = view.container.querySelector('[data-hpt-leaf="a"]') as Element;
        act((): void => void pane.dispatchEvent(new WheelEvent("wheel", { deltaX: 40, bubbles: true, cancelable: true })));
        advance(STEP_MS);
      }
      advance(SETTLED_MS);
      expect(pagesOf(viewportOf(view.container))).toEqual(["wx+", "wx-", "x+", "x-"]);
      return view;
    }

    it.each([false, true])("the layout takes every swipe until it ends (StrictMode: %s)", async (strict: boolean) => {
      const { container } = await turned(strict);
      advance(LOCKOUT_MS);
      expect(viewportOf(container).hasAttribute(SWIPE_PAGES_ATTRIBUTE)).toBe(false);
    });

    it.each([
      ["the option goes off", { layout: ROW, wheelSwipe: false }],
      ["the layout unfolds", { layout: leaf("a"), wheelSwipe: true }],
    ])("lets go when %s", async (_what: string, next: { layout: TilingLayoutNode; wheelSwipe: boolean }) => {
      const { container, rerender } = await turned();
      const viewport: HTMLElement = viewportOf(container);
      rerender(<Layout {...next} />);
      expect(viewportOf(container)).toBe(viewport);
      expect(viewport.hasAttribute(SWIPE_PAGES_ATTRIBUTE)).toBe(false);
      advance(LOCKOUT_MS);
      expect(viewportOf(container).hasAttribute(SWIPE_PAGES_ATTRIBUTE)).toBe(false);
    });

    it("unmounting clears its timer", async () => {
      const set = jest.spyOn(window, "setTimeout");
      const clear = jest.spyOn(window, "clearTimeout");
      const { unmount } = await turned();
      const lockouts: unknown[] = set.mock.results.filter((_, i: number): boolean => set.mock.calls[i][1] === LOCKOUT_MS).map((result): unknown => result.value);
      expect(lockouts.length).toBeGreaterThan(0);
      const cleared = (): unknown[] => clear.mock.calls.map(([handle]): unknown => handle);
      expect(cleared()).not.toContain(lockouts.at(-1));
      unmount();
      expect(cleared()).toContain(lockouts.at(-1));
    });
  });

  it("keeps the browser's back swipe out of a folded layout, only while it is on", () => {
    const layoutOnly = (folds: { wheelSwipe?: boolean } | undefined): HTMLElement =>
      render(<TilingRenderer layout={ROW} tiles={TILES} config={CONFIG} interaction={{ folds }} onLayoutChange={(): void => undefined} />).container;
    expect(rootStyleOf(layoutOnly({ wheelSwipe: true }))?.overscrollBehaviorX).toBe("contain");
    cleanup();
    expect(rootStyleOf(layoutOnly(undefined))?.overscrollBehaviorX ?? "").toBe("");
  });
});
