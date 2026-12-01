/**
 * @jest-environment jsdom
 * @jest-environment-options {"customExportConditions": ["node", "node-addons"]}
 *
 * `paneIdentity: "auto"` on a server-rendered page: slot mode on the server and in the hydration render, stable from
 * inside the hydration commit. The page is rendered to a string here (the `node` export condition gives the Node
 * build of `react-dom/server`, which jsdom alone cannot load), then hydrated with `hydrateRoot`, outside `act`, so the
 * tests see React's own scheduling: the switch must be done before the first microtask after the hydration commit,
 * which is earlier than any input event (an input event is a task of its own).
 *
 * Limit: this "server" has `window` (jsdom), so the renderer's `typeof window` branches run as on a client. The
 * server-only rows are in `pane-identity-server.test.tsx` (node environment), and the built package is hydrated from
 * a real server render in `dist-hydration.test.tsx`.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { flushSync } from "react-dom";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import * as hypr from "../index";
import { insertLeafAdjacent, swapLeafTiles } from "../engine/state";
import type { TilingLayoutNode, TilingPaneIdentityMode } from "../engine/types";
import { seeded } from "./golden/cases";

// eslint-disable-next-line @typescript-eslint/no-require-imports -- the scene is plain CommonJS, shared with a child process
const { scene, defaultLayout } = require("./fixtures/hydration-scene.cjs") as {
  scene: (react: typeof React, lib: typeof hypr, options?: SceneOptions) => React.ReactElement;
  defaultLayout: () => TilingLayoutNode;
};

interface Observation {
  mounts: number;
  token: object | null;
}

interface SceneOptions {
  layout?: TilingLayoutNode;
  paneIdentity?: TilingPaneIdentityMode;
  observations?: Map<string, Observation>;
  after?: React.ReactNode;
  root?: "article" | "div" | "primitive";
}

/** The tiles a's, b's and c's panes are drawn; d is a hidden group member. */
const VISIBLE: ReadonlyArray<string> = ["a", "b", "c"];

const actFlag = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean };
let savedActFlag: boolean | undefined;
let roots: Root[] = [];
let errorSpy: jest.SpiedFunction<typeof console.error>;

beforeAll((): void => {
  const scope = globalThis as unknown as { ResizeObserver?: unknown };
  if (typeof scope.ResizeObserver === "undefined") {
    scope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
});

beforeEach((): void => {
  savedActFlag = actFlag.IS_REACT_ACT_ENVIRONMENT;
  actFlag.IS_REACT_ACT_ENVIRONMENT = false;
  errorSpy = jest.spyOn(console, "error").mockImplementation((): void => {});
});

afterEach((): void => {
  for (const root of roots) {
    root.unmount();
  }
  roots = [];
  document.body.innerHTML = "";
  errorSpy.mockRestore();
  actFlag.IS_REACT_ACT_ENVIRONMENT = savedActFlag;
});

function settle(): Promise<void> {
  return new Promise((resolve: () => void): void => {
    setTimeout(resolve, 30);
  });
}

function serverContainer(element: React.ReactElement): HTMLElement {
  const container: HTMLElement = document.createElement("div");
  container.innerHTML = renderToString(element);
  document.body.appendChild(container);
  return container;
}

function hydrate(container: HTMLElement, element: React.ReactElement): Root {
  const root: Root = hydrateRoot(container, element);
  roots.push(root);
  return root;
}

function observationsFor(): Map<string, Observation> {
  return new Map<string, Observation>();
}

function inStableSlot(container: HTMLElement, tileId: string): boolean {
  const article: Element | null = container.querySelector(`article[data-tile-id="${tileId}"]`);
  return article?.closest(`[data-hpt-pane-slot="${tileId}"]`) != null;
}

function emptyStableSlots(container: HTMLElement): number {
  return Array.from(container.querySelectorAll("[data-hpt-pane-slot]")).filter(
    (slot: Element): boolean => slot.querySelector("article") == null,
  ).length;
}

/**
 * The tree's shape: each element's tag with its pane and slot attributes, in document order. Hoisted `<style>` tags
 * (React moves them to `head` on a client render) and inline style text (the server and the client write it in two
 * spellings) are not part of it.
 */
function structure(container: HTMLElement): string[] {
  const keep: ReadonlyArray<string> = [
    "data-hpt-leaf",
    "data-hpt-pane-slot",
    "data-hpt-pane",
    "data-hpt-pane-pool",
    "data-leaf-id",
    "data-tile-id",
    "data-body",
    "data-group-id",
  ];
  return Array.from(container.querySelectorAll("*"))
    .filter((element: Element): boolean => element.closest("style") == null && element.tagName !== "STYLE")
    .map((element: Element): string =>
      [
        element.tagName.toLowerCase(),
        ...keep.filter((name: string): boolean => element.hasAttribute(name)).map(
          (name: string): string => `${name}=${element.getAttribute(name) ?? ""}`,
        ),
      ].join(" "),
    );
}

/** Hydration and mismatch reports React writes to `console.error`. */
function hydrationErrors(): unknown[][] {
  return errorSpy.mock.calls.filter((call: unknown[]): boolean => /hydrat|match/i.test(String(call[0])));
}

describe("paneIdentity \"auto\" on a server-rendered page", (): void => {
  it("is stable by the first microtask after the hydration commit, earlier than any input", async (): Promise<void> => {
    let probe: { stable: boolean[]; empty: number; mounts: number[] } | null = null;
    const observations: Map<string, Observation> = observationsFor();
    function Probe(): null {
      React.useLayoutEffect((): void => {
        const container: HTMLElement | null = document.querySelector<HTMLElement>("[data-scene]");
        queueMicrotask((): void => {
          if (container == null || probe != null) {
            return;
          }
          probe = {
            stable: VISIBLE.map((tileId: string): boolean => inStableSlot(container, tileId)),
            empty: emptyStableSlots(container),
            mounts: VISIBLE.map((tileId: string): number => observations.get(tileId)?.mounts ?? 0),
          };
          // A press at this point, as a first input event would be: it meets the stable panes.
          const header: Element | null = container.querySelector('[data-hpt-pane-slot="b"] header');
          const PressEvent: typeof MouseEvent =
            (window as unknown as { PointerEvent?: typeof MouseEvent }).PointerEvent ?? MouseEvent;
          header?.dispatchEvent(new PressEvent("pointerdown", { bubbles: true, button: 0, clientX: 10, clientY: 10 }));
          header?.dispatchEvent(new PressEvent("pointerup", { bubbles: true, button: 0, clientX: 10, clientY: 10 }));
        });
      }, []);
      return null;
    }
    const after: React.ReactElement = React.createElement(Probe);
    const container: HTMLElement = serverContainer(scene(React, hypr, { after }));
    expect(probe).toBeNull();
    hydrate(container, scene(React, hypr, { after, observations }));
    await settle();
    expect(probe).toEqual({ stable: [true, true, true], empty: 0, mounts: [2, 2, 2] });
    // The press remounted nothing and threw nothing.
    expect(VISIBLE.map((tileId: string): number | undefined => observations.get(tileId)?.mounts)).toEqual([2, 2, 2]);
    expect(errorSpy.mock.calls).toEqual([]);
  });

  it("mounts each pane exactly twice, then keeps every instance through random tree edits", async (): Promise<void> => {
    const r: () => number = seeded(71);
    for (let round: number = 0; round < 6; round += 1) {
      const observations: Map<string, Observation> = observationsFor();
      const container: HTMLElement = serverContainer(scene(React, hypr));
      const root: Root = hydrate(container, scene(React, hypr, { observations }));
      await settle();
      expect(VISIBLE.map((id: string): number | undefined => observations.get(id)?.mounts)).toEqual([2, 2, 2]);
      const tokens: Array<object | null | undefined> = VISIBLE.map((id: string) => observations.get(id)?.token);

      let layout: TilingLayoutNode = defaultLayout();
      for (let step: number = 0; step < 5; step += 1) {
        layout =
          r() < 0.5
            ? swapLeafTiles(layout, "a", "b")
            : insertLeafAdjacent(layout, r() < 0.5 ? "a" : "b", "c", r() < 0.5 ? "bottom" : "right");
        const next: TilingLayoutNode = layout;
        flushSync((): void => {
          root.render(scene(React, hypr, { observations, layout: next }));
        });
        await settle();
      }
      expect(VISIBLE.map((id: string): number | undefined => observations.get(id)?.mounts)).toEqual([2, 2, 2]);
      expect(VISIBLE.map((id: string) => observations.get(id)?.token)).toEqual(tokens);
      for (const [index, id] of VISIBLE.entries()) {
        expect(observations.get(id)?.token).toBe(tokens[index]);
      }
      root.unmount();
      roots = roots.filter((each: Root): boolean => each !== root);
      container.remove();
    }
  });

  it("leaves one copy of each body, as a client-only mount does, and logs no hydration error", async (): Promise<void> => {
    const container: HTMLElement = serverContainer(scene(React, hypr));
    hydrate(container, scene(React, hypr));
    await settle();
    for (const id of VISIBLE) {
      expect(container.querySelectorAll(`[data-body="${id}"]`)).toHaveLength(1);
    }
    expect(emptyStableSlots(container)).toBe(0);

    const clientContainer: HTMLElement = document.createElement("div");
    document.body.appendChild(clientContainer);
    const clientRoot: Root = createRoot(clientContainer);
    roots.push(clientRoot);
    flushSync((): void => {
      clientRoot.render(scene(React, hypr));
    });
    await settle();
    expect(structure(container)).toEqual(structure(clientContainer));
    expect(hydrationErrors()).toEqual([]);
  });

  for (const root of ["div", "primitive"] as const) {
    it(`keeps keyboard focus inside a pane across the switch, on its new root (${root === "div" ? "a raw <div tabindex>" : "TilingPaneRoot"})`, async (): Promise<void> => {
      const container: HTMLElement = serverContainer(scene(React, hypr, { root }));
      const field: HTMLInputElement | null = container.querySelector<HTMLInputElement>('[data-input="b"]');
      field?.focus();
      expect(document.activeElement).toBe(field);
      hydrate(container, scene(React, hypr, { root }));
      await settle();
      const paneRoot: Element | null = container.querySelector('[data-hpt-pane-slot="b"] [data-leaf-id="b"]');
      expect(paneRoot).not.toBeNull();
      expect(field?.isConnected).toBe(false);
      expect(document.activeElement).toBe(paneRoot);
    });
  }

  it("moves the focus within its own renderer only, when two renderers share tile ids", async (): Promise<void> => {
    const page = (): React.ReactElement =>
      React.createElement(
        "div",
        null,
        React.createElement("div", { id: "one" }, scene(React, hypr)),
        React.createElement("div", { id: "two" }, scene(React, hypr)),
      );
    const container: HTMLElement = serverContainer(page());
    container.querySelector<HTMLInputElement>('#one [data-input="b"]')?.focus();
    hydrate(container, page());
    await settle();
    const inOne: Element | null = container.querySelector('#one [data-hpt-pane-slot="b"] [data-leaf-id="b"]');
    expect(inOne).not.toBeNull();
    expect(document.activeElement).toBe(inOne);
  });

  it("with a renderer nested in a pane, keeps the focus on the outer pane's new root", async (): Promise<void> => {
    // Pane "a" of the outer renderer holds a whole inner renderer (same tile ids).
    const page = (): React.ReactElement =>
      React.createElement(hypr.TilingRenderer, {
        layout: defaultLayout(),
        tiles: ["a", "b", "c", "d"].map((id: string) => ({ id, title: `outer ${id}` })),
        config: { gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 },
        onLayoutChange: (): void => {},
        renderTile: (args: { leafId: string; tile: { id: string } }): React.ReactNode =>
          React.createElement(
            "article",
            { "data-leaf-id": args.leafId, "data-outer-pane": args.tile.id, tabIndex: -1 },
            args.tile.id === "a" ? scene(React, hypr) : `outer body ${args.tile.id}`,
          ),
      });
    const container: HTMLElement = serverContainer(page());
    const innerField: HTMLInputElement | null = container.querySelector<HTMLInputElement>(
      '[data-outer-pane="a"] [data-input="b"]',
    );
    innerField?.focus();
    expect(document.activeElement).toBe(innerField);
    hydrate(container, page());
    await settle();
    expect(document.activeElement).toBe(container.querySelector('article[data-outer-pane="a"]'));
  });

  it("does not take the focus later: an explicit \"slot\" changed to \"stable\" leaves it where it is", async (): Promise<void> => {
    const outside: HTMLButtonElement = document.createElement("button");
    document.body.appendChild(outside);
    const container: HTMLElement = serverContainer(scene(React, hypr, { paneIdentity: "slot" }));
    container.querySelector<HTMLInputElement>('[data-input="b"]')?.focus();
    const root: Root = hydrate(container, scene(React, hypr, { paneIdentity: "slot" }));
    await settle();
    outside.focus();
    flushSync((): void => {
      root.render(scene(React, hypr, { paneIdentity: "stable" }));
    });
    await settle();
    expect(document.activeElement).toBe(outside);
  });

  it("keeps an explicit \"slot\" in slot mode through hydration: one mount each", async (): Promise<void> => {
    const observations: Map<string, Observation> = observationsFor();
    const container: HTMLElement = serverContainer(scene(React, hypr, { paneIdentity: "slot" }));
    hydrate(container, scene(React, hypr, { paneIdentity: "slot", observations }));
    await settle();
    expect(VISIBLE.map((id: string): number | undefined => observations.get(id)?.mounts)).toEqual([1, 1, 1]);
    expect(container.querySelector("[data-hpt-pane-pool]")).toBeNull();
    expect(hydrationErrors()).toEqual([]);
  });

  it("mounts each pane once on a client-only page", async (): Promise<void> => {
    const observations: Map<string, Observation> = observationsFor();
    const container: HTMLElement = document.createElement("div");
    document.body.appendChild(container);
    const root: Root = createRoot(container);
    roots.push(root);
    flushSync((): void => {
      root.render(scene(React, hypr, { observations }));
    });
    await settle();
    expect(VISIBLE.map((id: string): number | undefined => observations.get(id)?.mounts)).toEqual([1, 1, 1]);
  });

  it("treats a renderer mounted after hydration as a client mount: stable at once, one mount each", async (): Promise<void> => {
    const late: Map<string, Observation> = observationsFor();
    function Page({ showLate }: { showLate: boolean }): React.ReactElement {
      return React.createElement(
        "div",
        null,
        React.createElement("p", null, "page"),
        showLate ? scene(React, hypr, { observations: late }) : null,
      );
    }
    const container: HTMLElement = serverContainer(React.createElement(Page, { showLate: false }));
    const root: Root = hydrate(container, React.createElement(Page, { showLate: false }));
    await settle();
    flushSync((): void => {
      root.render(React.createElement(Page, { showLate: true }));
    });
    await settle();
    expect(VISIBLE.map((id: string): number | undefined => late.get(id)?.mounts)).toEqual([1, 1, 1]);
    for (const id of VISIBLE) {
      expect(inStableSlot(container, id)).toBe(true);
    }
  });

  it("honours a change of paneIdentity at run time: one remount, then the instances stay", async (): Promise<void> => {
    const observations: Map<string, Observation> = observationsFor();
    const container: HTMLElement = document.createElement("div");
    document.body.appendChild(container);
    const root: Root = createRoot(container);
    roots.push(root);
    flushSync((): void => {
      root.render(scene(React, hypr, { observations, paneIdentity: "slot" }));
    });
    await settle();
    flushSync((): void => {
      root.render(scene(React, hypr, { observations, paneIdentity: "stable" }));
    });
    await settle();
    expect(VISIBLE.map((id: string): number | undefined => observations.get(id)?.mounts)).toEqual([2, 2, 2]);
    const swapped: TilingLayoutNode = swapLeafTiles(defaultLayout(), "a", "b");
    flushSync((): void => {
      root.render(scene(React, hypr, { observations, paneIdentity: "stable", layout: swapped }));
    });
    await settle();
    expect(VISIBLE.map((id: string): number | undefined => observations.get(id)?.mounts)).toEqual([2, 2, 2]);
  });
});
