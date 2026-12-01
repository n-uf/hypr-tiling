/**
 * The linear view renders on the server: the sections in reading order, no frame, and no `window` read. Its own file,
 * in the node environment, so `window` is really absent.
 */
import { describe, expect, it } from "@jest/globals";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TilingLinearView, TilingWorkspacePageStage } from "../react/workspace-page";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import type { TilingTile } from "../engine/types";

const TILES: ReadonlyArray<TilingTile> = ["a", "b", "c"].map(
  (id: string): TilingTile => ({ id, title: `tile-${id}`, content: React.createElement("p", null, `body ${id}`) }),
);

const SET: TilingWorkspaceSet = {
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
        second: { kind: "group", id: "g", activeMemberId: "leaf:c", members: [{ kind: "leaf", id: "leaf:c", tileId: "c" }, { kind: "leaf", id: "leaf:a", tileId: "a" }] },
      },
    },
  ],
  activeId: "main",
};

const INTERACTION = { workspaces: { switch: { touchSwipe: true, transition: "slide" as const } } };

describe("server render", () => {
  it("runs with no window", () => {
    expect(typeof window).toBe("undefined");
  });

  it("gives the linear view's sections in reading order, and no frame", () => {
    const markup: string = renderToStaticMarkup(
      React.createElement(TilingLinearView, {
        workspaces: SET,
        onWorkspacesChange: (): void => {},
        tiles: TILES,
        interaction: INTERACTION,
        omitTiles: ["a"],
      }),
    );
    expect([...markup.matchAll(/<section aria-label="([^"]+)"/g)].map((m: RegExpMatchArray): string => m[1] as string)).toEqual([
      "tile-b",
      "tile-c",
    ]);
    expect(markup).toContain("body b");
    expect(markup).not.toContain("body a");
    expect(markup).not.toContain("data-hpt-workspace-transition-viewport");
    expect(markup).not.toContain("data-hpt-workspace-transition-frame");
  });

  it("gives a stage around a host's own page as that page, in one wrapper", () => {
    const markup: string = renderToStaticMarkup(
      React.createElement(
        TilingWorkspacePageStage,
        { workspaces: SET, onWorkspacesChange: (): void => {}, interaction: INTERACTION },
        React.createElement("main", null, "host page"),
      ),
    );
    expect(markup).toContain("<main>host page</main>");
    expect(markup).not.toContain("data-hpt-workspace-transition-viewport");
  });
});
