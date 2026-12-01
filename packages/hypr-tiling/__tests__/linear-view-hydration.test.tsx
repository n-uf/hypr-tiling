/**
 * @jest-environment jsdom
 * @jest-environment-options {"customExportConditions": ["node", "node-addons"]}
 *
 * The linear view has no pane identity to switch: its sections are siblings keyed by tile id, so the server HTML
 * carries every body and hydration keeps it. Hydrating the view's server HTML logs no mismatch and mounts each section
 * exactly once. (Server rendered here in jsdom; `linear-view-ssr.test.tsx` renders with no `window`.)
 */
import { afterEach, beforeAll, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { TilingLinearView } from "../react/workspace-page";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import type { TilingTile } from "../engine/types";

const actFlag = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean };
let root: Root | null = null;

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

afterEach((): void => {
  root?.unmount();
  root = null;
  document.body.innerHTML = "";
});

const SET: TilingWorkspaceSet = {
  activeId: "main",
  workspaces: [
    {
      id: "main",
      name: "Main",
      layout: {
        kind: "split",
        id: "root",
        axis: "horizontal",
        ratio: 0.5,
        first: { kind: "leaf", id: "leaf:b", tileId: "b" },
        second: {
          kind: "group",
          id: "g",
          activeMemberId: "leaf:c",
          members: [
            { kind: "leaf", id: "leaf:c", tileId: "c" },
            { kind: "leaf", id: "leaf:a", tileId: "a" },
          ],
        },
      },
    },
  ],
};

describe("the linear view hydrates", (): void => {
  it("with no mismatch, and mounts each section once", async (): Promise<void> => {
    const mounts: Map<string, number> = new Map();
    function Body({ id }: { id: string }): React.ReactElement {
      React.useEffect((): void => {
        mounts.set(id, (mounts.get(id) ?? 0) + 1);
      }, [id]);
      return React.createElement("p", null, `body ${id}`);
    }
    const tiles: ReadonlyArray<TilingTile> = ["a", "b", "c"].map(
      (id: string): TilingTile => ({ id, title: `tile-${id}`, content: React.createElement(Body, { id }) }),
    );
    const view = (): React.ReactElement =>
      React.createElement(TilingLinearView, {
        workspaces: SET,
        onWorkspacesChange: (): void => {},
        tiles,
        interaction: { workspaces: { switch: { touchSwipe: true, transition: "slide" as const } } },
      });

    const container: HTMLElement = document.createElement("div");
    container.innerHTML = renderToString(view());
    document.body.appendChild(container);
    const sections: string[] = [...container.querySelectorAll("section[aria-label]")].map(
      (section: Element): string => section.getAttribute("aria-label") ?? "",
    );
    expect(sections.length).toBeGreaterThan(0);

    const saved: boolean | undefined = actFlag.IS_REACT_ACT_ENVIRONMENT;
    actFlag.IS_REACT_ACT_ENVIRONMENT = false;
    const errorSpy = jest.spyOn(console, "error").mockImplementation((): void => {});
    try {
      root = hydrateRoot(container, view());
      await new Promise<void>((done: () => void): void => {
        setTimeout(done, 30);
      });
      expect(errorSpy.mock.calls.filter((call: unknown[]): boolean => /hydrat|match/i.test(String(call[0])))).toEqual([]);
    } finally {
      errorSpy.mockRestore();
      actFlag.IS_REACT_ACT_ENVIRONMENT = saved;
    }
    const shown: string[] = sections.map((label: string): string => label.replace("tile-", ""));
    expect(shown.map((id: string): number | undefined => mounts.get(id))).toEqual(shown.map((): number => 1));
  });
});
