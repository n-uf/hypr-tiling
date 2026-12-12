/**
 * @jest-environment jsdom
 *
 * `interaction.grouping.swipeTabs`: a finger swiping along a group's tab strip switches its tabs. It is the nearest
 * swipe there; past the first or last tab it isn't one, so the workspace (or the fold) takes the swipe.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { SWIPE_LIFT_WAIT_MS, SWIPE_PAGES_ATTRIBUTE } from "@n-uf/motion/browser";
import { TilingRenderer } from "../react/tiling-renderer";
import type { TilingLayoutNode, TilingLeafNode, TilingTile } from "../engine/types";
import type { TilingWorkspaceSet } from "../engine/workspace-set";

beforeAll((): void => {
  for (const [name, value] of [["clientWidth", 390], ["clientHeight", 700]] as const) {
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: (): number => value });
  }
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: (): void => undefined,
    removeEventListener: (): void => undefined,
    addListener: (): void => undefined,
    removeListener: (): void => undefined,
  })) as unknown as typeof window.matchMedia;
  const scope = globalThis as unknown as { ResizeObserver?: unknown; PointerEvent?: unknown };
  scope.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  scope.PointerEvent ??= class extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.pointerType = init.pointerType ?? "mouse";
    }
  };
});

beforeEach((): void => {
  jest.useFakeTimers();
});

afterEach((): void => {
  cleanup();
  jest.useRealTimers();
});

const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: id });
const grouped = (active: string): TilingLayoutNode => ({ kind: "group", id: "g", activeMemberId: active, members: [leaf("a"), leaf("b"), leaf("c")] });
const TILES: TilingTile[] = ["a", "b", "c", "z"].map((id: string): TilingTile => ({ id, title: id, rows: [id] }));
const LONG_PRESS_MS: number = 220;

interface Run {
  tab: () => string | null;
  workspace: () => string;
}

function mount(active: string, grouping: { swipeTabs?: boolean; enable?: boolean } = { swipeTabs: true }, wrap: boolean = false): Run {
  let current: TilingWorkspaceSet = { activeId: "w1", workspaces: [{ id: "w1", name: "One", layout: grouped(active) }, { id: "w2", name: "Two", layout: leaf("z") }] };
  function Host(): React.ReactElement {
    const [set, setSet] = React.useState<TilingWorkspaceSet>(current);
    React.useEffect((): void => {
      current = set;
    }, [set]);
    return (
      <TilingRenderer
        workspaces={set}
        onWorkspacesChange={setSet}
        tiles={TILES}
        config={{ gapPx: 8, minPaneSizePx: 120, handleSizePx: 8 }}
        interaction={{ dragRecovery: { enable: false }, customCursor: false, grouping, swipe: { wrap }, workspaces: { switch: { touchSwipe: true } } }}
      />
    );
  }
  render(<Host />);
  advance(50);
  return {
    tab: (): string | null => document.querySelector('.hpt-group-tab-strip [role="tab"][aria-selected="true"]')?.textContent ?? null,
    workspace: (): string => current.activeId,
  };
}

function advance(ms: number): void {
  act((): void => void jest.advanceTimersByTime(ms));
}

function finger(target: Element, type: "start" | "move" | "end", x: number): void {
  const point = { identifier: 1, target, clientX: x, clientY: 20 };
  const touches = type === "end" ? [] : [point];
  act((): void => {
    target.dispatchEvent(
      new PointerEvent(`pointer${{ start: "down", move: "move", end: "up" }[type]}`, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: "touch",
        button: 0,
        buttons: type === "end" ? 0 : 1,
        clientX: x,
        clientY: 20,
      }),
    );
    target.dispatchEvent(Object.assign(new Event(`touch${type}`, { bubbles: true, cancelable: true }), { touches, targetTouches: touches, changedTouches: [point] }));
  });
}

const strip = (): HTMLElement => document.querySelector<HTMLElement>(".hpt-group-tab-strip")!;
const firstTab = (): Element => strip().querySelector('[role="tab"]')!;

/** A finger that goes down on `target`, rests `restMs`, and travels `dx`. */
function swipe(target: Element, dx: number, restMs: number = 0): void {
  finger(target, "start", 200);
  advance(restMs);
  for (let i = 1; i <= 10; i += 1) {
    finger(target, "move", 200 + (dx * i) / 10);
    advance(16);
  }
  finger(target, "end", 200 + dx);
  advance(SWIPE_LIFT_WAIT_MS + 1000);
}

describe("grouping.swipeTabs", (): void => {
  it.each([
    ["on a tab", firstTab],
    ["beside the tabs", strip],
  ])("a swipe %s switches tabs: left for the next one, right for the one before", (_where: string, target: () => Element): void => {
    const run = mount("a");
    swipe(target(), -170);
    expect(run.tab()).toBe("b");
    swipe(target(), -170);
    expect(run.tab()).toBe("c");
    swipe(target(), 170);
    expect([run.tab(), run.workspace()]).toEqual(["b", "w1"]);
  });

  it.each([false, true])("past the last tab the swipe is the workspace's (`swipe.wrap`: %s)", (wrap: boolean): void => {
    const run = mount("c", { swipeTabs: true }, wrap);
    expect(strip().getAttribute(SWIPE_PAGES_ATTRIBUTE)).toBe("x-");
    swipe(strip(), -170);
    expect(run.workspace()).toBe("w2");
  });

  it("a short swipe switches nothing", (): void => {
    const run = mount("a");
    finger(strip(), "start", 200);
    finger(strip(), "move", 170);
    advance(400);
    finger(strip(), "end", 170);
    advance(1000);
    expect([run.tab(), run.workspace()]).toEqual(["a", "w1"]);
  });

  it("works with grouping off, where a group is only read", (): void => {
    const run = mount("a", { swipeTabs: true, enable: false });
    swipe(firstTab(), -170);
    expect(run.tab()).toBe("b");
  });

  it("a held finger drags and switches no tab; a swipe drags nothing", (): void => {
    const run = mount("a");
    finger(strip(), "start", 200);
    finger(strip(), "move", 150);
    expect(document.querySelector("[data-hpt-lifted]")).toBeNull();
    finger(strip(), "end", 150);
    advance(1000);
    const before: string | null = run.tab();
    finger(strip(), "start", 200);
    advance(LONG_PRESS_MS + 20);
    expect(document.querySelector("[data-hpt-lifted]")).not.toBeNull();
    expect(strip().getAttribute(SWIPE_PAGES_ATTRIBUTE) ?? "").toBe("");
    for (let x = 190; x >= 20; x -= 20) finger(window.document.body, "move", x);
    act((): void => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    advance(1000);
    expect([run.tab(), run.workspace()]).toEqual([before, "w1"]);
  });

  it("is off by default: the strip is no swipe of its own", (): void => {
    const run = mount("a", {});
    expect(strip().hasAttribute(SWIPE_PAGES_ATTRIBUTE)).toBe(false);
    expect(run.tab()).toBe("a");
  });
});
