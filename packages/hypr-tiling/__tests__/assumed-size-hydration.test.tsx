/**
 * @jest-environment jsdom
 * @jest-environment-options {"customExportConditions": ["node", "node-addons"]}
 *
 * `assumedSize` on a server-rendered page: the HTML is laid out at the assumed size, hydration matches it without a
 * warning, and the measured size then takes over. The page is rendered to a string here (the `node` export condition
 * gives the Node build of `react-dom/server`), then hydrated with `hydrateRoot`, outside `act`, as
 * `pane-identity-hydration.test.tsx` does.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import * as hypr from "../index";
import type { TilingLayoutConfig, TilingLayoutNode, TilingWorkspaceSet } from "../index";

const leaf = (id: string): TilingLayoutNode => ({ kind: "leaf", id, tileId: id });
const split = (id: string, ratio: number, first: TilingLayoutNode, second: TilingLayoutNode): TilingLayoutNode =>
  ({ kind: "split", id, axis: "horizontal", ratio, first, second }) as TilingLayoutNode;

// Three columns; a column needs 240 px before it stays open.
const ROW: TilingLayoutNode = split("s1", 1 / 3, leaf("a"), split("s2", 0.5, leaf("b"), leaf("c")));
const CONFIG: TilingLayoutConfig = { gapPx: 2, minPaneSizePx: 180, handleSizePx: 2, fold: { minPanePx: { width: 240, height: 180 }, spineSizePx: 14 } };
const PHONE = { width: 386, height: 808 } as const;

/** The size the renderer measures on the client. */
let measured: { width: number; height: number } = { width: 390, height: 700 };
const errors: string[] = [];
const actFlag = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean };

beforeAll((): void => {
  const scope = globalThis as unknown as { ResizeObserver?: unknown };
  scope.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get(this: HTMLElement): number {
      return this.hasAttribute("data-hpt-viewport") ? measured.width : 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", {
    configurable: true,
    get(this: HTMLElement): number {
      return this.hasAttribute("data-hpt-viewport") ? measured.height : 0;
    },
  });
});

beforeEach((): void => {
  actFlag.IS_REACT_ACT_ENVIRONMENT = false;
  errors.length = 0;
  jest.spyOn(console, "error").mockImplementation((...args: unknown[]): void => {
    errors.push(String(args[0]));
  });
});

afterEach((): void => {
  jest.restoreAllMocks();
  document.body.innerHTML = "";
});

const settle = (): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, 60));

function Single(): React.ReactElement {
  return React.createElement(hypr.TilingRenderer, {
    layout: ROW,
    tiles: ["a", "b", "c"].map((id: string) => ({ id, title: `title ${id}` })),
    config: CONFIG,
    assumedSize: PHONE,
    focusedLeafId: "a",
    onLayoutChange: (): void => {},
    renderTile: (args: { tile: { id: string } }) => React.createElement("p", { "data-body": args.tile.id }, `body of ${args.tile.id}`),
  });
}

function Set(): React.ReactElement {
  const [set, setSet] = React.useState<TilingWorkspaceSet>({
    activeId: "one",
    workspaces: [
      { id: "one", name: "one", layout: ROW },
      { id: "two", name: "two", layout: split("t1", 0.5, leaf("d"), leaf("e")) },
    ],
  } as TilingWorkspaceSet);
  return React.createElement(hypr.TilingRenderer, {
    workspaces: set,
    onWorkspacesChange: setSet,
    inactiveWorkspaces: "keep-mounted",
    tiles: ["a", "b", "c", "d", "e"].map((id: string) => ({ id, title: `title ${id}` })),
    config: CONFIG,
    assumedSize: PHONE,
    renderTile: (args: { tile: { id: string } }) => React.createElement("p", { "data-body": args.tile.id }, `body of ${args.tile.id}`),
  });
}

const spines = (root: ParentNode): number => root.querySelectorAll("[data-hpt-fold-spine]").length;
const openBodies = (root: ParentNode): string[] =>
  [...root.querySelectorAll<HTMLElement>("[data-body]")]
    .filter((body: HTMLElement): boolean => body.closest('[data-hpt-fold-side="folded"]') == null)
    .map((body: HTMLElement): string => body.getAttribute("data-body") ?? "");

async function hydrate(element: React.ReactElement): Promise<{ container: HTMLElement; root: Root; server: { spines: number; open: string[] } }> {
  const container: HTMLElement = document.createElement("div");
  container.innerHTML = renderToString(element);
  const server = { spines: spines(container), open: openBodies(container) };
  document.body.appendChild(container);
  const root: Root = hydrateRoot(container, element);
  await settle();
  return { container, root, server };
}

describe("assumedSize through hydration", (): void => {
  for (const [name, element] of [
    ["one layout", (): React.ReactElement => React.createElement(Single)],
    ["a workspace set with its other workspaces kept mounted", (): React.ReactElement => React.createElement(Set)],
  ] as const) {
    it(`${name}: the HTML is folded with the focused pane open, and a phone of another size hydrates it as it is`, async (): Promise<void> => {
      measured = { width: 390, height: 700 };
      const { container, root, server } = await hydrate(element());
      expect(server.spines).toBeGreaterThan(0);
      expect(server.open).toEqual(["a"]);
      expect(spines(container)).toBe(server.spines);
      expect(openBodies(container)).toEqual(["a"]);
      expect(errors).toEqual([]);
      root.unmount();
    });
  }

  it("the measured size takes over: a wide screen unfolds what the HTML drew folded", async (): Promise<void> => {
    measured = { width: 1440, height: 900 };
    const { container, root, server } = await hydrate(React.createElement(Single));
    expect(server.spines).toBeGreaterThan(0);
    expect(spines(container)).toBe(0);
    expect(openBodies(container).sort()).toEqual(["a", "b", "c"]);
    expect(errors).toEqual([]);
    root.unmount();
  });
});
