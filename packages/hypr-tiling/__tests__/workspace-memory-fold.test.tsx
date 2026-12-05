/**
 * @jest-environment jsdom
 *
 * Set mode at a phone width with folding on: coming back to a workspace with a stale focus, the fold plan drawn on
 * arrival equals the plan once the report is applied, and equals the uncontrolled renderer's. The fold plan takes one
 * focus input (the held pane if on screen, else the replacement), so this holds whatever the fold rule is: the test
 * runs under today's plan and under a stand-in whose plan ignores the focus. It asserts plans are equal, never which
 * pane is open.
 *
 * jsdom has no layout: the viewport's client size is `VIEWPORT`.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import type * as FoldLayoutModule from "../engine/fold-layout";
import type { TilingFoldPlan } from "../engine/fold-plan";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import type { TilingLayoutConfig, TilingLayoutNode, TilingLeafNode, TilingSplitNode, TilingTile } from "../engine/types";

interface FoldMock {
  /** Plan as if no pane were focused and none recently: a fold rule that ignores the focus. */
  standIn: boolean;
  /**
   * Each plan the renderer drew: the tree, the focus input and the plan's shape. (The renderer also asks, with no
   * focus and no history, only whether anything folds; that probe is not a drawn plan and is left out.)
   */
  calls: Array<{ layout: TilingLayoutNode; focus: string | null; shape: string; tiles: ReadonlyArray<string> }>;
}

function foldMock(): FoldMock {
  const scope = globalThis as unknown as { __foldMock?: FoldMock };
  scope.__foldMock ??= { standIn: false, calls: [] };
  return scope.__foldMock;
}

/** Which splits fold, to which side, and which panes are open. */
function shapeOf(plan: TilingFoldPlan): string {
  return JSON.stringify({
    folds: plan.folds.map((fold) => [fold.splitId, fold.openSide]),
    open: [...plan.leaves.keys()],
  });
}

jest.mock("../engine/fold-layout", () => {
  const actual: typeof FoldLayoutModule = jest.requireActual<typeof FoldLayoutModule>("../engine/fold-layout");
  return {
    ...actual,
    resolveFoldLayoutInOrder: (...args: Parameters<typeof actual.resolveFoldLayoutInOrder>): TilingFoldPlan => {
      const mock: FoldMock = foldMock();
      const [layout, container, config, tiles] = args;
      const plan: TilingFoldPlan = actual.resolveFoldLayoutInOrder(layout, container, config, mock.standIn ? [] : tiles);
      mock.calls.push({ layout, focus: tiles[0] ?? null, shape: shapeOf(plan), tiles });
      return plan;
    },
  };
});

// Imported after the mock is declared (jest hoists it either way).
import { TilingRenderer } from "../react/tiling-renderer";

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
  const scope = globalThis as unknown as { ResizeObserver?: unknown };
  if (typeof scope.ResizeObserver === "undefined") {
    scope.ResizeObserver = class {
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
  foldMock().calls = [];
  foldMock().standIn = false;
});

const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: id });
const split = (id: string, axis: "horizontal" | "vertical", ratio: number, first: TilingLayoutNode, second: TilingLayoutNode): TilingSplitNode => ({
  kind: "split",
  id,
  axis,
  ratio,
  first,
  second,
});
// The site's home tree: at 390 × 844 the root folds, and the focus picks the open side.
const HOME: TilingLayoutNode = split(
  "home-root",
  "horizontal",
  0.26,
  split("home-intro-stack", "vertical", 0.675, leaf("intro"), leaf("discoverability")),
  split("home-features-rest", "horizontal", 0.365, leaf("features"), split("home-install-uses", "horizontal", 0.585, leaf("install"), leaf("usecases"))),
);
const SET: TilingWorkspaceSet = {
  activeId: "A",
  workspaces: [
    { id: "A", name: "A", layout: HOME },
    { id: "B", name: "B", layout: split("rb", "vertical", 0.5, leaf("b1"), leaf("b2")) },
  ],
};
const TILES: TilingTile[] = ["intro", "discoverability", "features", "install", "usecases", "b1", "b2"].map(
  (id: string): TilingTile => ({ id, title: id }),
);
const FOLD: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8, fold: { minPanePx: { width: 220, height: 200 } } };

/** A host that applies every report; `controlled: false` leaves focus to the renderer. */
function Host({
  controlled,
  switchRef,
}: {
  controlled: boolean;
  switchRef: { current: ((activeId: string) => void) | null };
}): React.ReactElement {
  const [set, setSet] = React.useState<TilingWorkspaceSet>(SET);
  const [focused, setFocused] = React.useState<string | null>("install");
  React.useImperativeHandle(
    switchRef as React.RefObject<((activeId: string) => void) | null>,
    (): ((activeId: string) => void) =>
      (activeId: string): void =>
        setSet((current: TilingWorkspaceSet): TilingWorkspaceSet => ({ ...current, activeId })),
    [],
  );
  return (
    <TilingRenderer
      workspaces={set}
      onWorkspacesChange={setSet}
      tiles={TILES}
      config={FOLD}
      interaction={{ dragRecovery: { enable: false }, customCursor: false }}
      focusedLeafId={controlled ? focused : undefined}
      onFocusedLeafChange={(leafId: string): void => {
        setFocused(leafId);
      }}
    />
  );
}

/** The shapes of the plans drawn for A's tree since the last reset. */
function shapesForHome(): string[] {
  return foldMock()
    .calls.filter((call): boolean => call.layout === HOME)
    .map((call): string => call.shape);
}

async function roundTrip(controlled: boolean): Promise<{ arrival: string[]; final: string }> {
  const switchRef: { current: ((activeId: string) => void) | null } = { current: null };
  render(<Host controlled={controlled} switchRef={switchRef} />);
  await act(async (): Promise<void> => undefined);
  if (!controlled) {
    // The renderer's own focus starts on the first pane: move it to Install as the controlled host has it.
    const install: HTMLElement | null = document.querySelector('[data-hpt-fold-spine-leaf="install"]');
    await act(async (): Promise<void> => {
      install?.click();
    });
  }
  await act(async (): Promise<void> => switchRef.current?.("B"));
  foldMock().calls = [];
  // Back to A holding B's pane (stale in A): A remembers Install.
  await act(async (): Promise<void> => switchRef.current?.("A"));
  const arrival: string[] = shapesForHome();
  foldMock().calls = [];
  // A later render with the report applied draws this plan.
  await act(async (): Promise<void> => switchRef.current?.("A"));
  const settled: string[] = shapesForHome();
  cleanup();
  return { arrival, final: settled[settled.length - 1] ?? arrival[arrival.length - 1] ?? "" };
}

describe("a stale focus on arriving at a folded workspace does not move the layout", (): void => {
  for (const standIn of [false, true]) {
    it(`every plan drawn from the arrival on is one plan, the uncontrolled renderer's (${standIn ? "a fold rule that ignores the focus" : "today's fold rule"})`, async () => {
      foldMock().standIn = standIn;
      const echo = await roundTrip(true);
      const uncontrolled = await roundTrip(false);
      expect(echo.arrival.length).toBeGreaterThan(0);
      expect(new Set(echo.arrival).size).toBe(1);
      expect(echo.arrival[0]).toBe(echo.final);
      expect(echo.final).toBe(uncontrolled.final);
    });
  }
});

describe("a focus change lays the folded layout out once", (): void => {
  it("every plan drawn after a spine tap is laid out with one order object: the order stored is the one drawn", async () => {
    const switchRef: { current: ((activeId: string) => void) | null } = { current: null };
    render(<Host controlled={false} switchRef={switchRef} />);
    await act(async (): Promise<void> => undefined);
    foldMock().calls = [];
    const install: HTMLElement | null = document.querySelector('[data-hpt-fold-spine-leaf="install"]');
    expect(install).not.toBeNull();
    await act(async (): Promise<void> => {
      install?.click();
    });
    await act(async (): Promise<void> => undefined);
    const drawn = foldMock().calls.filter((call): boolean => call.layout === HOME);
    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn[drawn.length - 1]!.focus).toBe("install");
    // One order object for the new focus: a second one with the same contents would lay the layout out again.
    const orders = new Set(drawn.filter((call): boolean => call.focus === "install").map((call) => call.tiles));
    expect(orders.size).toBe(1);
  });
});
