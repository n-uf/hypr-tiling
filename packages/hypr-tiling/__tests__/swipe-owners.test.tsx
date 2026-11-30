/**
 * @jest-environment jsdom
 *
 * Who takes a sideways swipe in a folded layout, and where it lands. Each sideways fold's open side is its own paged
 * swipe (`@n-uf/motion`'s `pagedSwipeOn`) announcing the way its rail lies on its element; the nearest one with a page
 * that way takes a swipe. So, for every focused pane and both ways:
 *
 * - the nearest thing that way: the first element out from the pane that pages that way is the fold `findFoldToward`
 *   names, and none when it names none (the workspace swipe, further out, then takes it);
 * - every swipe has a twin: a committed swipe on that fold lands on the state a tap on its rail segment lands on.
 *
 * jsdom has no layout: every element's client size is `VIEWPORT`.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { SWIPE_LIFT_WAIT_MS, SWIPE_PAGES_ATTRIBUTE } from "@n-uf/motion/browser";
import { findFoldToward, resolveFoldPlan, type TilingFoldPlan } from "../engine/fold-plan";
import { TilingRenderer } from "../react/tiling-renderer";
import type { TilingGroupNode, TilingLayoutConfig, TilingLayoutNode, TilingLeafNode, TilingSplitNode, TilingTile } from "../engine/types";
import type { TilingWorkspaceSet } from "../engine/workspace-set";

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
  const globalScope = globalThis as unknown as { ResizeObserver?: unknown; PointerEvent?: unknown };
  if (typeof globalScope.ResizeObserver === "undefined") {
    globalScope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
  if (typeof globalScope.PointerEvent === "undefined") {
    globalScope.PointerEvent = class extends MouseEvent {
      readonly pointerId: number = 0;
      readonly pointerType: string = "mouse";
      readonly isPrimary: boolean = true;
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
const split = (id: string, axis: "horizontal" | "vertical", ratio: number, first: TilingLayoutNode, second: TilingLayoutNode): TilingSplitNode => ({ kind: "split", id, axis, ratio, first, second });
const HERO: TilingGroupNode = { kind: "group", id: "hero", activeMemberId: "intro", members: [leaf("intro"), leaf("proof")] };
/** Layouts that fold at 390 × 844: the site's Home, a deep chain to the right, and one with folds on both sides. */
const LAYOUTS: Readonly<Record<string, TilingLayoutNode>> = {
  home: split("root", "horizontal", 0.26, split("stack", "vertical", 0.675, HERO, leaf("seo")), split("rest", "horizontal", 0.365, leaf("features"), split("tail", "horizontal", 0.585, leaf("install"), leaf("uses")))),
  chain: split("c1", "horizontal", 0.5, leaf("a"), split("c2", "horizontal", 0.5, leaf("b"), split("c3", "horizontal", 0.5, leaf("c"), leaf("d")))),
  both: split("b1", "horizontal", 0.5, split("b2", "horizontal", 0.5, leaf("p"), leaf("q")), split("b3", "vertical", 0.5, leaf("r"), split("b4", "horizontal", 0.5, leaf("s"), leaf("t")))),
};
const CONFIG: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8, fold: { minPanePx: { width: 220, height: 200 } } };
const BOX = { x: 0, y: 0, width: VIEWPORT.width, height: VIEWPORT.height };

function leafIdsOf(node: TilingLayoutNode): string[] {
  if (node.kind === "leaf") return [node.id];
  if (node.kind === "group") return [node.activeMemberId ?? node.members[0].id];
  return [...leafIdsOf(node.first), ...leafIdsOf(node.second)];
}

function tilesOf(layout: TilingLayoutNode): TilingTile[] {
  const ids: string[] = [];
  const walk = (node: TilingLayoutNode): void => {
    if (node.kind === "leaf") ids.push(node.tileId);
    else if (node.kind === "group") node.members.forEach(walk);
    else {
      walk(node.first);
      walk(node.second);
    }
  };
  walk(layout);
  return ids.map((id: string): TilingTile => ({ id, title: id, rows: [`${id} body`] }));
}

function renderFocused(layout: TilingLayoutNode, focused: string): { container: HTMLElement; focus: () => string | null } {
  let current: string | null = focused;
  function Host(): React.ReactElement {
    const [focus, setFocus] = React.useState<string | null>(focused);
    current = focus;
    return (
      <TilingRenderer
        layout={layout}
        tiles={tilesOf(layout)}
        config={CONFIG}
        focusedLeafId={focus}
        onFocusedLeafChange={setFocus}
        interaction={{ dragRecovery: { enable: false }, customCursor: false }}
        onLayoutChange={(): void => undefined}
      />
    );
  }
  const { container } = render(<Host />);
  return { container, focus: (): string | null => current };
}

/** The first element from `start` outward that pages `token` (`x+`: a finger moving left), the way motion's walk reads it. */
function nearestPager(start: Element, token: string): HTMLElement | null {
  for (let node: Element | null = start; node != null; node = node.parentElement) {
    const pages = node.getAttribute(SWIPE_PAGES_ATTRIBUTE);
    if (pages != null && pages.split(" ").includes(token)) return node as HTMLElement;
  }
  return null;
}

/** A touch event with the shape the driver reads. */
function touch(target: Element, type: string, x: number, y: number): void {
  const point = { identifier: 1, clientX: x, clientY: y };
  const event = Object.assign(new Event(type, { bubbles: true }), { touches: type === "touchend" ? [] : [point], changedTouches: [point] });
  target.dispatchEvent(event);
}

function swipe(target: Element, fromX: number, toX: number): void {
  act((): void => {
    touch(target, "touchstart", fromX, 400);
    for (let i = 1; i <= 10; i += 1) touch(target, "touchmove", fromX + ((toX - fromX) * i) / 10, 400);
    touch(target, "touchend", toX, 400);
  });
}

/** How many fold pagers the walk met, and how many swipes opened a folded pane: the properties above are not vacuous. */
const seen = { pagers: 0, flips: 0, none: 0 };

const cases: Array<[string, string]> = Object.entries(LAYOUTS).flatMap(([name, layout]): Array<[string, string]> => leafIdsOf(layout).map((id: string): [string, string] => [name, id]));

describe("a sideways swipe in a folded layout", () => {
  it.each(cases)("%s, %s focused: the nearest thing each way is the fold findFoldToward names, else none", async (name: string, focused: string) => {
    const layout = LAYOUTS[name];
    const { container } = renderFocused(layout, focused);
    await act(async (): Promise<void> => undefined);
    const plan: TilingFoldPlan = resolveFoldPlan(layout, BOX, CONFIG, focused);
    const pane = container.querySelector(`[data-hpt-leaf="${focused}"]`);
    expect(pane).not.toBeNull();
    for (const [direction, token] of [
      ["right", "x+"],
      ["left", "x-"],
    ] as const) {
      const expected = findFoldToward(plan, focused, direction);
      const pager = nearestPager(pane as Element, token);
      if (pager == null) seen.none += 1;
      else seen.pagers += 1;
      expect({ direction, split: pager?.getAttribute("data-hpt-fold-split") ?? null }).toEqual({ direction, split: expected?.splitId ?? null });
    }
  });

  it.each(cases)("%s, %s focused: a committed swipe on a fold lands where a tap on its rail segment does", async (name: string, focused: string) => {
    const layout = LAYOUTS[name];
    const plan: TilingFoldPlan = resolveFoldPlan(layout, BOX, CONFIG, focused);
    for (const direction of ["right", "left"] as const) {
      const fold = findFoldToward(plan, focused, direction);
      if (fold == null || fold.targetLeafId == null) continue;
      const bySwipe = renderFocused(layout, focused);
      await act(async (): Promise<void> => undefined);
      const pane = bySwipe.container.querySelector(`[data-hpt-leaf="${focused}"]`) as Element;
      // A finger moving left brings in a rail on the right; the lift is judged a little later.
      swipe(pane, direction === "right" ? 300 : 90, direction === "right" ? 90 : 300);
      await act(async (): Promise<void> => {
        await new Promise((resolve) => setTimeout(resolve, SWIPE_LIFT_WAIT_MS + 5));
      });
      const swiped = bySwipe.focus();
      cleanup();

      const byTap = renderFocused(layout, focused);
      await act(async (): Promise<void> => undefined);
      const segment = byTap.container.querySelector(`[data-hpt-fold-spine="${fold.splitId}"][data-hpt-fold-spine-leaf="${fold.targetLeafId}"]`) ?? byTap.container.querySelector(`[data-hpt-fold-spine="${fold.splitId}"]`);
      expect(segment).not.toBeNull();
      act((): void => {
        fireEvent.click(segment as Element);
      });
      await act(async (): Promise<void> => undefined);
      expect({ direction, focus: swiped }).toEqual({ direction, focus: byTap.focus() });
      expect(swiped).not.toBe(focused);
      seen.flips += 1;
      cleanup();
    }
  });

  it("a wheel run over a fold's open side still swipes the workspace: the fold pages a finger only", async () => {
    const layout = LAYOUTS.home;
    const switched: string[] = [];
    function Host(): React.ReactElement {
      const [set, setSet] = React.useState<TilingWorkspaceSet>({ workspaces: [{ id: "one", name: "one", layout }, { id: "two", name: "two", layout: leaf("solo") }], activeId: "one" });
      return (
        <TilingRenderer
          tiles={[...tilesOf(layout), { id: "solo", title: "solo", rows: ["solo body"] }]}
          config={CONFIG}
          workspaces={set}
          onWorkspacesChange={(next: TilingWorkspaceSet): void => {
            switched.push(next.activeId);
            setSet(next);
          }}
          interaction={{ dragRecovery: { enable: false }, customCursor: false, workspaces: { switch: { wheelSwipe: true, touchSwipe: true } } }}
        />
      );
    }
    // The wheel run's timing on a clock of its own, so a loaded machine can't stretch it past the run's idle end.
    jest.useFakeTimers();
    try {
      const { container } = render(<Host />);
      await act(async (): Promise<void> => undefined);
      const open = container.querySelector<HTMLElement>("[data-hpt-fold-flip]");
      expect(open?.getAttribute(SWIPE_PAGES_ATTRIBUTE)).toBe("x+");
      const pane = open?.querySelector("[data-hpt-leaf]") as Element;
      for (let i = 0; i < 12; i += 1) {
        act((): void => {
          pane.dispatchEvent(new WheelEvent("wheel", { deltaX: 60, bubbles: true, cancelable: true }));
        });
        act((): void => {
          jest.advanceTimersByTime(8);
        });
      }
      act((): void => {
        jest.advanceTimersByTime(200);
      });
      expect(switched).toEqual(["two"]);
    } finally {
      jest.useRealTimers();
    }
  });

  it("met fold pagers, ways with none, and swipes that opened a folded pane", () => {
    expect(seen.pagers).toBeGreaterThan(3);
    expect(seen.none).toBeGreaterThan(3);
    expect(seen.flips).toBeGreaterThan(3);
  });
});
